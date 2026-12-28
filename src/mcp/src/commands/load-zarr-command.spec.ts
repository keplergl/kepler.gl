// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {createStore, applyMiddleware} from 'redux';
import {registerEntry, wrapTo} from '@kepler.gl/actions';
import {DatasetType} from '@kepler.gl/constants';
import {keplerGlReducer} from '@kepler.gl/reducers';
import {KeplerTable, getZarrMetadata} from '@kepler.gl/table';
import {taskMiddleware} from '@kepler.gl/tasks';
import {getAddLayerCommand} from './layer-creation-command';
import {getLoadZarrCommand} from './load-zarr-command';
import type {KeplerContext, RoomCommandResult, VisState} from './types';

jest.mock('@kepler.gl/table', () => ({
  ...jest.requireActual('@kepler.gl/table'),
  getZarrMetadata: jest.fn()
}));

const metadata = {
  url: 'https://example.com/data.zarr',
  variables: [
    {
      path: 'temperature',
      displayName: 'temperature',
      nonSpatialDims: [{name: 'time', size: 10, kind: 'time'}],
      dataRange: [250, 310]
    }
  ]
};
function setup() {
  const datasets = {};
  const dispatch = jest.fn(async action => {
    for (const dataset of action.payload.datasets) datasets[dataset.info.id] = dataset;
  });
  const command = getLoadZarrCommand({
    dispatch,
    getVisState: () => ({datasets})
  } as unknown as KeplerContext);
  return {
    dispatch,
    execute: async (input: unknown, signal?: AbortSignal) =>
      (await command.execute({signal} as any, input)) as RoomCommandResult<any>
  };
}
const input = {url: metadata.url, datasetName: 'Forecast'};

describe('map.load-zarr', () => {
  beforeEach(() => {
    (getZarrMetadata as jest.Mock).mockReset().mockResolvedValue(metadata);
  });

  it('imports tileset metadata without tabular parsing or auto-created layers', async () => {
    const {dispatch, execute} = setup();
    const signal = new AbortController().signal;
    const result = await execute({...input, variable: 'temperature'}, signal);
    expect(result.success).toBe(true);
    expect(getZarrMetadata).toHaveBeenCalledWith(input.url, {variable: 'temperature', signal});
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0].payload).toMatchObject({
      datasets: [
        {
          info: {id: result.data.datasetId, label: 'Forecast', type: DatasetType.ZARR},
          data: {fields: [], rows: []},
          metadata,
          disableDataOperation: true
        }
      ],
      options: {autoCreateLayers: false}
    });
    expect(result.data.variables).toEqual([
      {
        path: 'temperature',
        name: 'temperature',
        dimensions: [{name: 'time', size: 10, kind: 'time'}],
        dataRange: [250, 310]
      }
    ]);
  });

  it.each([
    {...input, url: 'file:///tmp/data.zarr'},
    {...input, url: ''},
    {...input, datasetName: ''},
    {}
  ])('rejects invalid imports without fetching: %j', async args => {
    const {dispatch, execute} = setup();
    expect((await execute(args)).success).toBe(false);
    expect(getZarrMetadata).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('does not import after cancellation during metadata loading', async () => {
    const {dispatch, execute} = setup();
    const controller = new AbortController();
    (getZarrMetadata as jest.Mock).mockImplementation(async () => {
      controller.abort();
      return metadata;
    });
    expect((await execute(input, controller.signal)).success).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('reports metadata failures without creating a dataset', async () => {
    const {dispatch, execute} = setup();
    (getZarrMetadata as jest.Mock).mockRejectedValue(new Error('Store unavailable'));
    expect(await execute(input)).toMatchObject({success: false, error: 'Store unavailable'});
    expect(dispatch).not.toHaveBeenCalled();
  });

  describe('with the map reducer', () => {
    function setupReducer() {
      const store = createStore(keplerGlReducer, applyMiddleware(taskMiddleware));
      store.dispatch(registerEntry({id: 'map'}));
      const ctx = {
        getVisState: () => (store.getState() as {map: {visState: VisState}}).map.visState,
        dispatch: action => store.dispatch(wrapTo('map', action))
      } as unknown as KeplerContext;
      return {
        ctx,
        load: async (signal?: AbortSignal) =>
          (await getLoadZarrCommand(ctx).execute({signal} as any, input)) as RoomCommandResult<any>
      };
    }

    it('returns only after the dataset is ready for map.add-layer', async () => {
      const {ctx, load} = setupReducer();
      const result = await load();
      expect(result.success).toBe(true);
      expect(ctx.getVisState().datasets[result.data.datasetId]?.type).toBe(DatasetType.ZARR);
      expect(
        await getAddLayerCommand(ctx).execute({} as any, {
          datasetName: result.data.datasetId,
          layerType: 'zarr'
        })
      ).toMatchObject({success: true});
    });

    it('reports a dataset that could not be created', async () => {
      const {load} = setupReducer();
      const importData = jest
        .spyOn(KeplerTable.prototype, 'importData')
        .mockRejectedValueOnce(new Error('Table creation failed'));
      const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        expect(await load()).toMatchObject({
          success: false,
          error: expect.stringContaining('Dataset registration failed')
        });
      } finally {
        importData.mockRestore();
        log.mockRestore();
      }
    });
  });
});
