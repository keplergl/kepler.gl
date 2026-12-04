// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {addDataToMap, registerEntry, wrapTo} from '@kepler.gl/actions';
import {tableFromArrays, tableToIPC} from 'apache-arrow';
import {KeplerGlWidget} from './widget';
import {KEPLER_ID} from './store';
import type {DatasetPayload, WidgetModel} from './types';

// Geometry codecs are unused by DataFrame payloads and fail to load in Jest.
jest.mock('@math.gl/wkb', () => ({}), {virtual: true});
jest.mock('ol/format/GeoJSON.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKB.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKT.js', () => ({}), {virtual: true});

jest.mock('./components/App', () => ({
  App: () => null
}));

type DatasetRows = Record<string, unknown[][]>;

function dataframe(id: string, rows: unknown[][]): DatasetPayload {
  return {
    id,
    format: 'df',
    data: {columns: ['lat', 'lng', 'value'], data: rows}
  };
}

function createModel(data: Record<string, DatasetPayload>): WidgetModel & {
  state: {data: Record<string, DatasetPayload>};
} {
  const state = {data, config: {}, height: 400};
  const model = {
    state,
    get: (key: string) => state[key as keyof typeof state],
    set: (key: string, value: unknown) => {
      state[key as keyof typeof state] = value as never;
    },
    save_changes: () => {},
    on: () => {},
    off: () => {}
  };
  return model as unknown as WidgetModel & {state: {data: Record<string, DatasetPayload>}};
}

function datasetRows(widget: KeplerGlWidget): DatasetRows {
  const datasets = widget['store'].getState().keplerGl[KEPLER_ID]?.visState.datasets ?? {};
  return Object.fromEntries(
    Object.entries(datasets).map(([name, table]) => [name, table.dataContainer.flattenData()])
  );
}

describe('notebook widget dataset sync', () => {
  const widgets: KeplerGlWidget[] = [];
  afterEach(() => {
    widgets.splice(0).forEach(widget => widget.unmount());
  });

  function startWidget(data: Record<string, DatasetPayload>, config = {}) {
    const model = createModel(data);
    model.set('config', config);
    const widget = new KeplerGlWidget(model, document.createElement('div'));
    widgets.push(widget);
    widget.mount();
    const store = widget['store'];
    store.dispatch(registerEntry({id: KEPLER_ID}));
    function replaceData(next: Record<string, DatasetPayload>) {
      model.state.data = next;
      widget.onDataChange();
    }
    return {widget, store, replaceData};
  }

  test('restores quantile fill colors for a GeoDataFrame with an Int64 color field', async () => {
    const table = tableFromArrays({
      geometry: [
        {x: 0, y: 0},
        {x: 1, y: 1}
      ],
      value_air: new BigInt64Array([9007199254740992n, 9007199254740993n])
    });
    table.schema.fields[0].metadata.set('ARROW:extension:name', 'geoarrow.point');
    const layerConfig = {
      id: 'saved-air-quality',
      type: 'geojson',
      config: {
        dataId: 'data_1',
        columns: {geojson: 'geometry'},
        visConfig: {colorRange: {colors: ['#112233', '#445566']}}
      },
      visualChannels: {colorField: {name: 'value_air', type: 'integer'}, colorScale: 'quantile'}
    };
    const {widget, store} = startWidget(
      {
        data_1: {
          id: 'data_1',
          format: 'geoarrow',
          data: Buffer.from(tableToIPC(table)).toString('base64')
        }
      },
      {version: 'v1', config: {visState: {layers: [layerConfig]}}}
    );
    await widget['dataLoad'];
    const {layers, datasets} = store.getState().keplerGl[KEPLER_ID].visState;
    expect(layers.map(layer => layer.id)).toEqual(['saved-air-quality']);
    const {getFillColor} = layers[0].getAttributeAccessors({
      dataContainer: datasets.data_1.dataContainer
    });
    expect([getFillColor({index: 0}), getFillColor({index: 1})]).toEqual([
      [17, 34, 51],
      [68, 85, 102]
    ]);
  });

  test('removes a dataset when Python replaces data with an empty dict', async () => {
    const {widget, store, replaceData} = startWidget({
      cities: dataframe('cities', [[37.8, -122.4, 1]])
    });
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({cities: [[37.8, -122.4, 1]]});
    expect(store.getState().keplerGl[KEPLER_ID].visState.layers.length).toBeGreaterThan(0);

    replaceData({});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({});
    expect(store.getState().keplerGl[KEPLER_ID].visState.layers).toEqual([]);
  });

  test('removes only the datasets missing from the replacement dict', async () => {
    const parks = dataframe('parks', [[40.7, -74.0, 2]]);
    const {widget, store, replaceData} = startWidget({
      cities: dataframe('cities', [[37.8, -122.4, 1]]),
      parks
    });
    await widget['dataLoad'];
    const original = store.getState().keplerGl[KEPLER_ID].visState.datasets.parks;

    replaceData({parks});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({parks: [[40.7, -74.0, 2]]});
    expect(store.getState().keplerGl[KEPLER_ID].visState.datasets.parks).toBe(original);
  });

  test('loads a dataset again after it was removed', async () => {
    const {widget, replaceData} = startWidget({cities: dataframe('cities', [[37.8, -122.4, 1]])});
    await widget['dataLoad'];
    replaceData({});
    replaceData({cities: dataframe('cities', [[37.8, -122.4, 3]])});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({cities: [[37.8, -122.4, 3]]});
  });

  test('clearing data during initial processing keeps the map empty', async () => {
    const {widget, replaceData} = startWidget({cities: dataframe('cities', [[37.8, -122.4, 1]])});
    replaceData({});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({});
  });

  test('clearing a replacement startup batch waits for Redux to create its tables', async () => {
    const {widget, store, replaceData} = startWidget({cities: dataframe('cities', [[1, 2, 3]])});
    replaceData({parks: dataframe('parks', [[4, 5, 6]])});

    await new Promise<void>(resolve => {
      const unsubscribe = store.subscribe(() => {
        if (store.getState().keplerGl[KEPLER_ID].visState.loadingIndicatorValue) {
          unsubscribe();
          resolve();
        }
      });
    });
    replaceData({});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({});
  });

  test('clearing data while Redux is creating a table keeps it removed', async () => {
    const {widget, store, replaceData} = startWidget({});
    await widget['dataLoad'];
    const adding = new Promise<void>(resolve => {
      const unsubscribe = store.subscribe(() => {
        if (store.getState().keplerGl[KEPLER_ID].visState.loadingIndicatorValue) {
          unsubscribe();
          resolve();
        }
      });
    });
    replaceData({cities: dataframe('cities', [[37.8, -122.4, 1]])});
    await adding;
    replaceData({});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({});
  });

  function addLocalTable(store: KeplerGlWidget['store']) {
    return store.dispatch(
      wrapTo(
        KEPLER_ID,
        addDataToMap({
          datasets: {
            info: {id: 'local'},
            data: {fields: [{name: 'value', type: 'integer'}], rows: [[42]]}
          }
        })
      )
    );
  }

  test('a skipped Python payload does not own a table added separately to the map', async () => {
    const {widget, store, replaceData} = startWidget({
      cities: dataframe('cities', [[37.8, -122.4, 1]]),
      local: {id: 'local', format: 'json', data: {}}
    });
    await widget['dataLoad'];
    await addLocalTable(store);
    expect(datasetRows(widget).local).toEqual([[42]]);

    replaceData({});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({local: [[42]]});
  });

  test('clearing Python data removes a pre-existing map table only after a successful update', async () => {
    const {widget, store, replaceData} = startWidget({});
    await widget['dataLoad'];
    await addLocalTable(store);

    replaceData({local: {id: 'local', format: 'df', data: {columns: ['value'], data: 'invalid'}}});
    await widget['dataLoad'];
    replaceData({});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({local: [[42]]});

    replaceData({local: dataframe('local', [[1, 2, 3]])});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({local: [[1, 2, 3]]});
    replaceData({});
    await widget['dataLoad'];
    expect(datasetRows(widget)).toEqual({});
  });
});
