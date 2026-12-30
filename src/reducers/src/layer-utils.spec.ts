/** @jest-environment node */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerManager, MapView} from '@deck.gl/core';
import type {Layer as DeckLayer} from '@deck.gl/core';
import {ScatterplotLayer} from '@deck.gl/layers';
import {device} from '@deck.gl/test-utils';
import {VisStateActions} from '@kepler.gl/actions';
import {CUSTOM_SCENEGRAPH_MODEL_ID} from '@kepler.gl/constants';
import {processArrowBatches} from '@kepler.gl/processors';
import type {VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import {validateInputData} from '@kepler.gl/utils';
import * as arrow from 'apache-arrow';
import {computeDeckLayers, findDefaultLayer} from './layer-utils';
import {INITIAL_MAP_STATE} from './map-state-updaters';
import visStateReducer from './vis-state';
import {INITIAL_VIS_STATE} from './vis-state-updaters';

const reduce = visStateReducer as (state: VisState, action: unknown) => VisState;

test('returns deck.gl layers in the custom render order', () => {
  const bottom = new ScatterplotLayer({id: 'bottom'});
  const top = new ScatterplotLayer({id: 'top'});
  const layers: DeckLayer[] = computeDeckLayers(
    {visState: INITIAL_VIS_STATE},
    {primaryMap: true},
    undefined,
    {layers: [bottom], topLayers: () => [top]}
  );
  expect(layers).toEqual([bottom, top]);
  expect(layers[0].props.id).toBe('bottom');
  expect(layers[1].props.id).toBe('top');
});

test('finds the default layer of a GeoArrow table with an all-null timestamp column', () => {
  const point = new Uint8Array(21);
  point.set([1, 1]); // little-endian WKB point at [0, 0]
  const {batches} = new arrow.Table({
    geometry: arrow.vectorFromArray([point], new arrow.Binary()),
    time: arrow.vectorFromArray([null], new arrow.TimestampMillisecond())
  });
  const schema = new arrow.Schema([
    new arrow.Field(
      'geometry',
      new arrow.Binary(),
      true,
      new Map([['ARROW:extension:name', 'geoarrow.wkb']])
    ),
    new arrow.Field('time', new arrow.TimestampMillisecond(), true)
  ]);
  const processed = processArrowBatches(
    batches.map(batch => new arrow.RecordBatch(schema, batch.data))
  );
  const data = processed && validateInputData(processed);
  if (!data) throw new Error('Invalid Arrow fixture');
  const table = new KeplerTable({info: {id: 'geoarrow'}, color: [0, 0, 0]}).updateSchema(data);

  const layers = findDefaultLayer(table, INITIAL_VIS_STATE.layerClasses);
  expect(layers.map(({type}) => type)).toEqual(['geojson']);
});

describe('resetting a 3D layer whose model failed to load', () => {
  const MODEL_URL = 'https://example.com/model.gltf';
  const MODEL = {asset: {version: '2.0'}, scenes: [{nodes: []}], scene: 0};
  let layerManager: LayerManager;

  afterEach(() => {
    layerManager.finalize();
    jest.restoreAllMocks();
  });

  function setup() {
    const fetchModel = jest.spyOn(globalThis, 'fetch');
    const table = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'lat', type: 'real'},
        {name: 'lng', type: 'real'}
      ],
      rows: [[1, 2]]
    });
    let visState = reduce(
      {...INITIAL_VIS_STATE, datasets: {points: table}},
      VisStateActions.addLayer({
        id: 'model',
        type: '3D',
        config: {
          dataId: 'points',
          columns: {lat: 'lat', lng: 'lng'},
          isVisible: true,
          visConfig: {
            scenegraph: CUSTOM_SCENEGRAPH_MODEL_ID,
            scenegraphCustomModelUrl: MODEL_URL
          }
        }
      })
    );

    const viewport =
      new MapView({}).makeViewport({
        width: 100,
        height: 100,
        viewState: {longitude: 0, latitude: 0, zoom: 1}
      }) ?? undefined;
    layerManager = new LayerManager(device, {viewport});
    const onError = jest.fn();
    layerManager.setProps({onError});

    const render = () =>
      layerManager.setLayers(computeDeckLayers({visState, mapState: INITIAL_MAP_STATE}));
    const setIsValid = (isValid: boolean) => {
      visState = reduce(visState, VisStateActions.layerSetIsValid(visState.layers[0], isValid));
      render();
    };
    return {fetchModel, onError, render, setIsValid, getLayer: () => visState.layers[0]};
  }

  const settle = () => new Promise(resolve => setTimeout(resolve, 20));

  test('requests the model again, and reports a second failure or draws the model', async () => {
    const {fetchModel, onError, render, setIsValid, getLayer} = setup();
    fetchModel.mockRejectedValue(new Error('not a model'));
    render();
    await settle();
    expect(fetchModel).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);

    setIsValid(false);
    // Rendering the disabled layer again must not request the model.
    render();
    await settle();
    expect(fetchModel).toHaveBeenCalledTimes(1);

    setIsValid(true);
    await settle();
    expect(getLayer()).toMatchObject({isValid: true, config: {isVisible: true}});
    expect(fetchModel).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(2);

    setIsValid(false);
    fetchModel.mockResolvedValue(new Response(JSON.stringify(MODEL), {status: 200}));
    setIsValid(true);
    await settle();
    expect(fetchModel).toHaveBeenCalledTimes(3);
    expect(onError).toHaveBeenCalledTimes(2);
    expect(layerManager.getLayers()[0].props).toMatchObject({
      visible: true,
      scenegraph: {scenes: [{nodes: []}]}
    });
  });

  test('keeps a layer that the user hid, so showing it does not request the model again', async () => {
    const {fetchModel, render, getLayer} = setup();
    fetchModel.mockRejectedValue(new Error('not a model'));
    getLayer().updateLayerConfig({isVisible: false});
    render();
    expect(layerManager.getLayers()).toHaveLength(1);
    await settle();
    expect(fetchModel).toHaveBeenCalledTimes(1);
    getLayer().updateLayerConfig({isVisible: true});
    render();
    await settle();
    expect(fetchModel).toHaveBeenCalledTimes(1);
  });
});
