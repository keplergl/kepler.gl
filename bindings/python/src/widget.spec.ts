// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {addDataToMap, registerEntry, updateMap, wrapTo} from '@kepler.gl/actions';
import KeplerGlSchema from '@kepler.gl/schemas';
import {Int64, Table, tableFromArrays, tableToIPC, vectorFromArray} from 'apache-arrow';
import {processDataset} from './utils/data';
import {ConfigSync} from './utils/config-sync';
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
  const state = {
    data,
    config: {},
    height: 400,
    _config_revision: 0
  };
  const model = {
    state,
    get: (key: string) => state[key as keyof typeof state],
    set: (key: string, value: unknown) => {
      state[key as keyof typeof state] = value as never;
    },
    save_changes: jest.fn(),
    send: jest.fn(),
    on: jest.fn(),
    off: jest.fn()
  };
  return model as unknown as WidgetModel & {state: {data: Record<string, DatasetPayload>}};
}

function datasetRows(widget: KeplerGlWidget): DatasetRows {
  const datasets = widget['store'].getState().keplerGl[KEPLER_ID]?.visState.datasets ?? {};
  return Object.fromEntries(
    Object.entries(datasets).map(([name, table]) => [name, table.dataContainer.flattenData()])
  );
}

describe('notebook widget', () => {
  const widgets: KeplerGlWidget[] = [];
  afterEach(() => {
    widgets.splice(0).forEach(widget => widget.unmount());
  });

  function startWidget(data: Record<string, DatasetPayload>, config = {}) {
    const model = createModel(data);
    model.set('config', config);
    const widget = new KeplerGlWidget(model, document.createElement('div'), new ConfigSync(model));
    widgets.push(widget);
    widget.mount();
    const store = widget['store'];
    store.dispatch(registerEntry({id: KEPLER_ID}));
    function replaceData(next: Record<string, DatasetPayload>) {
      model.state.data = next;
      widget.onDataChange();
    }
    return {model, widget, store, replaceData};
  }

  test('restores quantile fill colors for a GeoDataFrame with safe Int64 values', async () => {
    const table = tableFromArrays({
      geometry: [
        {x: 0, y: 0},
        {x: 1, y: 1}
      ],
      value_air: new BigInt64Array([4294967296n, 4294967297n])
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

  test('checks all record batches before converting each Int64 column', async () => {
    const max = BigInt(Number.MAX_SAFE_INTEGER);
    const min = BigInt(Number.MIN_SAFE_INTEGER);
    const int64 = (values: (bigint | null)[]) => vectorFromArray(values, new Int64());
    const table = new Table({
      safe: int64([max, null]),
      aboveLimit: int64([1n, null]),
      belowLimit: int64([2n, null])
    }).concat(
      new Table({
        safe: int64([min]),
        aboveLimit: int64([max + 1n]),
        belowLimit: int64([min - 1n])
      })
    );
    const data = await processDataset({
      id: 'limits',
      format: 'arrow',
      data: Buffer.from(tableToIPC(table)).toString('base64')
    });
    expect(data?.rows).toEqual([
      [Number.MAX_SAFE_INTEGER, 1n, 2n],
      [null, null, null],
      [Number.MIN_SAFE_INTEGER, max + 1n, min - 1n]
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

  describe('assigning a config to a displayed map', () => {
    const cities = dataframe('cities', [
      [37.8, -122.4, 1],
      [37.7, -122.5, 9]
    ]);

    async function displayMap(data: Record<string, DatasetPayload> = {cities}) {
      const {model, widget, store, replaceData} = startWidget(data);
      await widget['dataLoad'];
      const instance = () => store.getState().keplerGl[KEPLER_ID];
      return {
        model,
        replaceData,
        visState: () => instance().visState,
        mapState: () => instance().mapState,
        loaded: () => widget['dataLoad'],
        savedConfig: () => JSON.parse(JSON.stringify(KeplerGlSchema.getConfigToSave(instance()))),
        zoomTo: (zoom: number) => {
          store.dispatch(wrapTo(KEPLER_ID, updateMap({...instance().mapState, zoom})));
        },
        assignConfig: (config: object) => {
          model.set('config', config);
          widget.onConfigChange();
        }
      };
    }

    const layerIds = (visState: {layers: {id: string}[]}) => visState.layers.map(({id}) => id);
    // A layer without layer data is listed in the panel but draws nothing.
    const renderedRows = (visState: {layerData: {data?: unknown[]}[]}) =>
      visState.layerData.map(layerData => layerData?.data?.length);
    const pointLayer = (id: string) => ({
      id,
      type: 'point',
      config: {dataId: 'cities', label: id, columns: {lat: 'lat', lng: 'lng'}, isVisible: true}
    });
    const valueFilter = {
      id: 'by-value',
      dataId: ['cities'],
      name: ['value'],
      type: 'range',
      value: [5, 9]
    };

    test('applies an edit to its own config without duplicating layers', async () => {
      const map = await displayMap();
      const ids = layerIds(map.visState());
      expect(ids).toHaveLength(1);

      const config = map.savedConfig();
      config.config.visState.layers[0].config.visConfig.opacity = 0.2;
      map.assignConfig(config);

      expect(layerIds(map.visState())).toEqual(ids);
      expect(map.visState().layerOrder).toEqual(ids);
      expect(map.visState().layers[0].config.visConfig.opacity).toBe(0.2);
      expect(renderedRows(map.visState())).toEqual([2]);
      expect(Object.keys(map.visState().datasets)).toEqual(['cities']);
    });

    test('replaces the layers created automatically for the data', async () => {
      const map = await displayMap();
      map.assignConfig({version: 'v1', config: {visState: {layers: [pointLayer('mine')]}}});
      expect(layerIds(map.visState())).toEqual(['mine']);
      expect(renderedRows(map.visState())).toEqual([2]);

      map.assignConfig({version: 'v1', config: {visState: {layers: []}}});
      expect(layerIds(map.visState())).toEqual([]);
    });

    test('keeps the parts of the map that the config leaves out', async () => {
      const map = await displayMap();
      const ids = layerIds(map.visState());
      map.assignConfig({version: 'v1', config: {visState: {filters: [valueFilter]}}});
      map.assignConfig({
        version: 'v1',
        config: {mapState: {latitude: 1, longitude: 2, zoom: 3}}
      });

      expect(map.mapState()).toMatchObject({latitude: 1, longitude: 2, zoom: 3});
      expect(layerIds(map.visState())).toEqual(ids);
      expect(map.visState().filters.map(({id}) => id)).toEqual(['by-value']);
    });

    test('shows replaced layers in both panels of a split map', async () => {
      const map = await displayMap();
      const [id] = layerIds(map.visState());
      const panel = {layers: {[id]: true}};
      map.assignConfig({
        version: 'v1',
        config: {mapState: {isSplit: true}, visState: {splitMaps: [panel, panel]}}
      });
      map.assignConfig({version: 'v1', config: {visState: {layers: [pointLayer('mine')]}}});
      expect(map.visState().splitMaps.map(({layers}) => layers)).toEqual([
        {mine: true},
        {mine: true}
      ]);
    });

    test('replaces filters and shows the rows a removed filter had hidden', async () => {
      const map = await displayMap();
      // A CPU filter is visible in the filtered rows of the table.
      const cpuFilter = {...valueFilter, name: ['lat'], id: 'by-lat', value: [37.75, 37.8]};
      const withFilters = map.savedConfig();
      withFilters.config.visState.filters = [valueFilter, cpuFilter];
      map.assignConfig(withFilters);
      map.assignConfig(withFilters);
      expect(map.visState().filters.map(({id}) => id)).toEqual(['by-value', 'by-lat']);

      const cleared = map.savedConfig();
      cleared.config.visState.filters = [];
      map.assignConfig(cleared);
      expect(map.visState().filters).toEqual([]);
      const {filteredIndex, gpuFilter} = map.visState().datasets.cities;
      expect(filteredIndex).toEqual([0, 1]);
      expect(Object.values(gpuFilter.filterValueUpdateTriggers).filter(Boolean)).toEqual([]);
      expect(map.visState().layers).toHaveLength(1);
    });

    describe('with charts and layer settings', () => {
      const range = (id: string, name: string, value: number[]) => ({
        ...valueFilter,
        id,
        name: [name],
        value
      });
      const chart = (id: string, filterId: string, props = {}) => ({
        id,
        type: 'barChart',
        title: id,
        dataId: 'cities',
        xAxis: {field: {name: 'value', type: 'integer'}},
        crossFilter: {enabled: true, filterId, fieldNames: {x: 'value'}, value: {x: [5, 9]}},
        ...props
      });
      const heatmap = chart('heatmap', 'cells', {
        type: 'heatmapChart',
        yAxis: {field: {name: 'lat', type: 'real'}}
      });
      const assignVisState = (map: Awaited<ReturnType<typeof displayMap>>, visState: object) =>
        map.assignConfig({version: 'v1', config: {visState}});
      const filterIds = (map: Awaited<ReturnType<typeof displayMap>>) =>
        map.visState().filters.map(({id}) => id);
      const selections = (map: Awaited<ReturnType<typeof displayMap>>) =>
        map.visState().charts.map(({crossFilter}) => crossFilter?.value);

      test('replaces the two filters that a heatmap selection owns', async () => {
        const map = await displayMap();
        const cells = [range('cells-x', 'value', [5, 9]), range('cells-y', 'lat', [37, 38])];
        assignVisState(map, {charts: [heatmap], filters: [valueFilter, ...cells]});
        expect(filterIds(map)).toEqual(['by-value', 'cells-x', 'cells-y']);

        assignVisState(map, {filters: cells});
        expect(filterIds(map)).toEqual(['cells-x', 'cells-y']);
        expect(selections(map)).toEqual([{x: [5, 9]}]);

        assignVisState(map, {filters: []});
        expect(filterIds(map)).toEqual([]);
        expect(selections(map)).toEqual([{}]);
      });

      test('removes the filters of removed charts and keeps the others', async () => {
        const map = await displayMap();
        const kept = chart('kept', 'kept-filter');
        assignVisState(map, {
          charts: [kept, chart('gone', 'gone-filter')],
          filters: [
            valueFilter,
            range('kept-filter', 'value', [5, 9]),
            range('gone-filter', 'lat', [37.75, 38])
          ]
        });
        assignVisState(map, {charts: [{...kept, title: 'Renamed'}]});
        expect(map.visState().charts.map(({title}) => title)).toEqual(['Renamed']);
        expect(filterIds(map)).toEqual(['by-value', 'kept-filter']);
        expect(selections(map)).toEqual([{x: [5, 9]}]);

        assignVisState(map, {charts: [{...kept, crossFilter: undefined}]});
        expect(filterIds(map)).toEqual(['by-value']);
      });

      test('keeps the settings of layers that come back under the same id', async () => {
        const map = await displayMap();
        const layerChart = (id: string, layerId: string) =>
          chart(id, `${id}-filter`, {type: 'layerChart', layerId, crossFilter: undefined});
        assignVisState(map, {
          layers: [pointLayer('stays'), pointLayer('goes')],
          splitMaps: [{layers: {stays: true, goes: true}}, {layers: {stays: false, goes: true}}],
          charts: [layerChart('stays-chart', 'stays'), layerChart('goes-chart', 'goes')],
          interactionConfig: {
            zoomOpacity: {
              enabled: true,
              controllers: [
                {
                  id: 'fade',
                  layerIds: ['stays', 'goes'],
                  stops: [
                    [1, 0],
                    [9, 1]
                  ]
                }
              ]
            }
          }
        });
        assignVisState(map, {layers: [pointLayer('stays'), pointLayer('new')]});

        const {splitMaps, charts, interactionConfig} = map.visState();
        expect(splitMaps.map(({layers}) => layers)).toEqual([
          {stays: true, new: true},
          {stays: false, new: true}
        ]);
        expect(charts.map(({id}) => id)).toEqual(['stays-chart']);
        const {controllers} = interactionConfig.zoomOpacity.config;
        expect(controllers.map(({layerIds}) => layerIds)).toEqual([['stays']]);
        expect(renderedRows(map.visState())).toEqual([2, 2]);
      });
    });

    test('does not duplicate annotations, drawings, effects or bookmarks', async () => {
      const map = await displayMap();
      const camera = {longitude: 0, latitude: 0, zoom: 1, bearing: 0, pitch: 0};
      const polygon = {
        type: 'Feature',
        id: 'sketch',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 0]
            ]
          ]
        }
      };
      const config = {
        version: 'v1',
        config: {
          visState: {
            annotations: [{id: 'note', kind: 'POINT', label: 'Note', anchorPoint: [0, 0]}],
            editor: {features: [polygon], visible: true},
            effects: [{id: 'ink', type: 'ink', config: {isEnabled: true, params: {}}}],
            cameraBookmarks: [{id: 'home', name: 'Home', camera}]
          }
        }
      };
      map.assignConfig(config);
      const edited = JSON.parse(JSON.stringify(config));
      edited.config.visState.annotations[0].label = 'Edited';
      map.assignConfig(edited);

      const {annotations, editor, effects, effectOrder, cameraBookmarks} = map.visState();
      expect(annotations.map(({id, label}) => [id, label])).toEqual([['note', 'Edited']]);
      expect(editor.features.map(({id}) => id)).toEqual(['sketch']);
      expect(effects.map(({id}) => id)).toEqual(['ink']);
      expect(effectOrder).toEqual(['ink']);
      expect(cameraBookmarks.map(({id}) => id)).toEqual(['home']);
    });

    test('drops layers of an earlier config that were still waiting for data', async () => {
      const map = await displayMap({});
      map.assignConfig({version: 'v1', config: {visState: {layers: [pointLayer('first')]}}});
      map.assignConfig({version: 'v1', config: {visState: {layers: [pointLayer('second')]}}});
      expect(map.model.get('config')).toMatchObject({
        config: {visState: {layers: [{id: 'second'}]}}
      });
      map.replaceData({cities});
      await map.loaded();
      expect(layerIds(map.visState())).toEqual(['second']);
    });

    test('shares map changes, but does not answer an assigned config', async () => {
      const push = jest.spyOn(ConfigSync.prototype, 'push');
      const map = await displayMap();
      push.mockClear();
      map.assignConfig(map.savedConfig());
      expect(push).not.toHaveBeenCalled();
      map.zoomTo(6);
      await Promise.resolve();
      expect(push).toHaveBeenCalledTimes(1);
      expect(push.mock.calls[0][0].config?.mapState?.zoom).toBe(6);
      push.mockRestore();
    });

    test('ignores a config it cannot read', async () => {
      const map = await displayMap();
      const ids = layerIds(map.visState());
      map.assignConfig({config: {visState: {layers: [pointLayer('no-version')]}}});
      expect(layerIds(map.visState())).toEqual(ids);
    });
  });

  describe('displaying the same widget more than once', () => {
    const cities = dataframe('cities', [
      [37.8, -122.4, 1],
      [37.7, -122.5, 9]
    ]);
    const settle = () => new Promise(resolve => setTimeout(resolve, 100));

    /** All views of a widget share one model, which tells each of them about a change. */
    function createSharedModel(data: Record<string, DatasetPayload>) {
      const model = createModel(data);
      const views: KeplerGlWidget[] = [];
      const configs: string[] = [];
      const {set} = model;
      model.set = ((key: 'config', value: never) => {
        const changed = JSON.stringify(model.get(key)) !== JSON.stringify(value);
        set(key, value);
        if (key === 'config' && changed) {
          configs.push(JSON.stringify(value));
          if (configs.length > 50) throw new Error('The views keep updating each other');
          views.forEach(view => view.onConfigChange());
        }
      }) as typeof model.set;
      const configSync = new ConfigSync(model);

      function display() {
        const view = new KeplerGlWidget(model, document.createElement('div'), configSync);
        views.push(view);
        widgets.push(view);
        view.mount();
        const store = view['store'];
        store.dispatch(registerEntry({id: KEPLER_ID}));
        const instance = () => store.getState().keplerGl[KEPLER_ID];
        const zoomTo = (zoom: number) =>
          store.dispatch(wrapTo(KEPLER_ID, updateMap({...instance().mapState, zoom})));
        // The map component updates the store several times while it mounts.
        zoomTo(4);
        zoomTo(5);
        return {
          view,
          zoomTo,
          visState: () => instance().visState,
          mapState: () => instance().mapState
        };
      }
      return {model, display, configs};
    }

    const layerIds = (map: {visState: () => {layers: {id: string}[]}}) =>
      map.visState().layers.map(({id}) => id);
    const savedLayerIds = (model: WidgetModel) =>
      (model.get('config').config?.visState?.layers as {id: string}[]).map(({id}) => id);

    test('loads the data in a second view and keeps the layers of the first', async () => {
      const {model, display} = createSharedModel({cities});
      const first = display();
      await settle();
      const ids = layerIds(first);
      expect(ids).toHaveLength(1);

      const second = display();
      await settle();
      expect(datasetRows(second.view)).toEqual(datasetRows(first.view));
      expect(layerIds(second)).toEqual(ids);
      expect(layerIds(first)).toEqual(ids);
      expect(savedLayerIds(model)).toEqual(ids);
    });

    test('shows the same layers in views that are displayed at the same time', async () => {
      const {model, display} = createSharedModel({cities});
      const first = display();
      const second = display();
      await settle();
      expect(datasetRows(second.view)).toEqual(datasetRows(first.view));
      expect(layerIds(first)).toHaveLength(1);
      expect(layerIds(second)).toEqual(layerIds(first));
      expect(savedLayerIds(model)).toEqual(layerIds(first));
    });

    test('follows a change in either view without updating back and forth', async () => {
      const {model, display, configs} = createSharedModel({cities});
      const first = display();
      await settle();
      const second = display();
      await settle();

      configs.length = 0;
      second.zoomTo(7);
      await settle();
      expect(first.mapState().zoom).toBe(7);
      first.zoomTo(8);
      await settle();
      expect(second.mapState().zoom).toBe(8);
      expect(model.get('config').config?.mapState?.zoom).toBe(8);
      expect(configs.length).toBeLessThanOrEqual(4);
      expect(layerIds(first)).toHaveLength(1);
      expect(layerIds(second)).toEqual(layerIds(first));
    });
  });
});
