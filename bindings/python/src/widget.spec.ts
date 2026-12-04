// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  addDataToMap,
  registerEntry,
  setFeatures,
  setPolygonFilterAllLayers,
  wrapTo
} from '@kepler.gl/actions';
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

  function startWidget(data: Record<string, DatasetPayload>) {
    const model = createModel(data);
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

  test('syncs drawn rectangle bounds, enclosed points, and saved geometry', async () => {
    const {widget, store} = startWidget({});
    await widget['dataLoad'];
    await store.dispatch(
      wrapTo(
        KEPLER_ID,
        addDataToMap({
          datasets: {
            info: {id: 'cities', label: 'cities'},
            data: {
              fields: [
                {name: 'lat', type: 'real'},
                {name: 'lng', type: 'real'}
              ],
              rows: [
                [37.8, -122.4],
                [40.7, -74.0]
              ]
            }
          }
        })
      )
    );
    store.dispatch(
      wrapTo(
        KEPLER_ID,
        setPolygonFilterAllLayers({
          type: 'Feature',
          id: 'rect-1',
          properties: {shape: 'Rectangle', isClosed: true},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-122.6, 37.6],
                [-122.2, 37.6],
                [-122.2, 38.0],
                [-122.6, 38.0],
                [-122.6, 37.6]
              ]
            ]
          }
        })
      )
    );
    store.dispatch(
      wrapTo(
        KEPLER_ID,
        setFeatures([
          {
            type: 'Feature',
            id: 'sketch-1',
            properties: {isClosed: true},
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [-74.1, 40.6],
                  [-73.9, 40.6],
                  [-73.9, 40.8],
                  [-74.1, 40.8],
                  [-74.1, 40.6]
                ]
              ]
            }
          }
        ])
      )
    );

    widget['initialLoadPending'] = false;
    widget['mapUpdateCounter'] = 3;
    widget['syncConfigToPython'](store.getState().keplerGl[KEPLER_ID]);

    const drawings = widget['model'].get('drawings');
    const rectangle = drawings.features.find(feature => feature.id === 'rect-1');
    const sketch = drawings.features.find(feature => feature.id === 'sketch-1');
    expect(rectangle.bbox).toEqual([-122.6, 37.6, -122.2, 38.0]);
    expect(rectangle.properties.shape).toBe('Rectangle');
    expect(rectangle.properties.pointCounts.cities).toBe(1);
    expect(rectangle.properties.pointCount).toBe(1);
    expect(sketch.properties.pointCount).toBe(1);

    const visState = widget['model'].get('config').config.visState;
    const savedIds = [
      ...(visState.editor?.features || []).map(feature => feature.id),
      ...(visState.filters || [])
        .filter(filter => filter.type === 'polygon')
        .map(filter => filter.value.id)
    ].sort();
    expect(savedIds).toEqual(['rect-1', 'sketch-1']);
  });
});
