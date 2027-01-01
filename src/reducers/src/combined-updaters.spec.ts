// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import cloneDeep from 'lodash/cloneDeep';
import {applyMiddleware, createStore, Store} from 'redux';

import {
  addDataToMap,
  addFilter,
  clearStagedLoadedFiles,
  confirmReplaceDataset,
  createOrUpdateFilter,
  globeConfigChange,
  layerConfigChange,
  layerTextLabelChange,
  layerTypeChange,
  loadFiles,
  loadFilesSuccess,
  mapStyleChange,
  reorderLayer,
  replaceDataInMap,
  setFilter,
  setFilterPlot,
  setMapSplitMode,
  setMapViewMode,
  setPolygonFilterLayer,
  stageLoadedFiles,
  syncTimeFilterWithLayerTimeline,
  toggleModal
} from '@kepler.gl/actions';
import {MapSplitMode, MapViewMode, NO_MAP_ID, OVERLAY_BLENDINGS} from '@kepler.gl/constants';
import {DEFAULT_BASEMAP_COLOR} from '@kepler.gl/deckgl-layers';
import {createPointCountLabelField} from '@kepler.gl/layers';
import {processCsvData, processGeojson} from '@kepler.gl/processors';
import {KeplerTable} from '@kepler.gl/table';
import {drainTasksForTesting, succeedTaskInTest, taskMiddleware} from '@kepler.gl/tasks';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';

import {
  combinedLayerTypeChangeUpdater,
  combinedMapStyleChangeUpdater,
  combinedSetMapViewModeUpdater,
  confirmReplaceDatasetUpdater,
  replaceDataInMapUpdater,
  setMapSplitModeUpdater,
  syncGlobeConfigColorsToStyle
} from './combined-updaters';
import type {KeplerGlState} from './combined-updaters';
import {coreReducerFactory} from './core';
import {INITIAL_MAP_STATE, globeConfigChangeUpdater} from './map-state-updaters';
import {INITIAL_MAP_STYLE} from './map-style-updaters';
import {INITIAL_PROVIDER_STATE} from './provider-state-updaters';
import {INITIAL_UI_STATE} from './ui-state-updaters';
import {INITIAL_VIS_STATE, addLayerUpdater} from './vis-state-updaters';

const DARK = 'test-dark';
const LIGHT = 'test-light';
const NEUTRAL = 'test-neutral';

const styleJson = (background: string) => ({
  version: 8,
  sources: {},
  layers: [{id: 'background', type: 'background', paint: {'background-color': background}}]
});

const baseMapStyle = (id: string, colorMode: string, background: string) => ({
  id,
  label: id,
  url: '',
  icon: '',
  layerGroups: [],
  colorMode,
  style: styleJson(background)
});

function csvData() {
  const data = processCsvData('lat,lng,count\n37.1,-122.1,1\n37.2,-122.2,2');
  if (!data) throw new Error('Expected parsed CSV');
  return data;
}

function createState({styleType = DARK}: {styleType?: string} = {}): KeplerGlState {
  const table = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]}).updateSchema(csvData());
  const visState = addLayerUpdater({...INITIAL_VIS_STATE, datasets: {points: table}} as any, {
    config: {
      id: 'points-layer',
      type: 'point',
      config: {
        dataId: 'points',
        label: 'points',
        columns: {lat: 'lat', lng: 'lng'},
        isVisible: true
      }
    } as any
  });

  return {
    visState,
    mapState: cloneDeep(INITIAL_MAP_STATE),
    mapStyle: {
      ...INITIAL_MAP_STYLE,
      styleType,
      mapStyles: {
        ...INITIAL_MAP_STYLE.mapStyles,
        [DARK]: baseMapStyle(DARK, 'DARK', '#010203'),
        [LIGHT]: baseMapStyle(LIGHT, 'LIGHT', '#fafbfc'),
        [NEUTRAL]: baseMapStyle(NEUTRAL, 'NONE', '#808080')
      }
    } as any,
    uiState: INITIAL_UI_STATE,
    providerState: INITIAL_PROVIDER_STATE
  } as KeplerGlState;
}

const enterGlobe = (state: KeplerGlState) =>
  combinedSetMapViewModeUpdater(state, setMapViewMode(MapViewMode.MODE_GLOBE));

const changeLayerType = (state: KeplerGlState, type: string) =>
  combinedLayerTypeChangeUpdater(state, layerTypeChange(state.visState.layers[0], type));

const isDarkLayer = (state: KeplerGlState) =>
  (state.visState.layers[0].config.visConfig as any).darkBaseMapEnabled;

describe('combined updaters', () => {
  beforeEach(() => {
    drainTasksForTesting();
  });
  afterEach(() => {
    drainTasksForTesting();
  });

  describe('combinedMapStyleChangeUpdater', () => {
    const withBlending = (state: KeplerGlState, overlayBlending: string) => ({
      ...state,
      visState: {...state.visState, overlayBlending}
    });

    test.each([
      [DARK, LIGHT, OVERLAY_BLENDINGS.screen.value, OVERLAY_BLENDINGS.darken.value],
      [LIGHT, DARK, OVERLAY_BLENDINGS.darken.value, OVERLAY_BLENDINGS.screen.value]
    ])('switches overlay blending from %s to %s', (from, to, before, after) => {
      const state = withBlending(createState({styleType: from}), before);
      const next = combinedMapStyleChangeUpdater(state, mapStyleChange(to));

      expect(next.mapStyle.styleType).toBe(to);
      expect(next.visState.overlayBlending).toBe(after);
    });

    test('keeps normal overlay blending', () => {
      const state = withBlending(createState(), OVERLAY_BLENDINGS.normal.value);
      const next = combinedMapStyleChangeUpdater(state, mapStyleChange(LIGHT));

      expect(next.visState.overlayBlending).toBe(OVERLAY_BLENDINGS.normal.value);
    });

    test('keeps overlay blending for a base map without a color mode', () => {
      const state = withBlending(createState(), OVERLAY_BLENDINGS.screen.value);
      const next = combinedMapStyleChangeUpdater(state, mapStyleChange(NEUTRAL));

      expect(next.mapStyle.styleType).toBe(NEUTRAL);
      expect(next.visState).toBe(state.visState);
    });

    test('updates only layers that depend on the base map brightness', () => {
      const pointState = createState();
      const pointNext = combinedMapStyleChangeUpdater(pointState, mapStyleChange(LIGHT));
      expect(pointNext.visState.layers[0]).toBe(pointState.visState.layers[0]);

      const flowState = changeLayerType(createState(), 'flow');
      expect(isDarkLayer(flowState)).toBe(true);
      const light = combinedMapStyleChangeUpdater(flowState, mapStyleChange(LIGHT));
      expect(isDarkLayer(light)).toBe(false);
      const dark = combinedMapStyleChangeUpdater(light, mapStyleChange(DARK));
      expect(isDarkLayer(dark)).toBe(true);
    });

    test('leaves the globe config alone on a flat map', () => {
      const state = createState();
      const next = combinedMapStyleChangeUpdater(state, mapStyleChange(LIGHT));

      expect(next.mapState).toBe(state.mapState);
    });

    test('recolors the globe and keeps its hidden base map parts hidden', () => {
      const globe = enterGlobe(createState());
      const state = {
        ...globe,
        mapState: globeConfigChangeUpdater(globe.mapState, globeConfigChange({labels: false}))
      };
      const next = combinedMapStyleChangeUpdater(state, mapStyleChange(LIGHT));

      expect(next.mapState.globe?.config.surfaceColor).toEqual([250, 251, 252]);
      expect(next.mapState.globe?.config.labels).toBe(false);
    });

    test('hides the globe base map for No Basemap and restores it afterwards', () => {
      const none = combinedMapStyleChangeUpdater(
        enterGlobe(createState()),
        mapStyleChange(NO_MAP_ID)
      );
      expect(none.mapState.globe?.config).toMatchObject({
        basemap: false,
        labels: false,
        adminLines: false,
        water: false,
        surfaceColor: DEFAULT_BASEMAP_COLOR.backgroundFillColor
      });

      const restored = combinedMapStyleChangeUpdater(none, mapStyleChange(LIGHT));
      expect(restored.mapState.globe?.config).toMatchObject({
        basemap: true,
        labels: true,
        adminLines: true,
        water: true,
        surfaceColor: [250, 251, 252]
      });
    });
  });

  describe('combinedSetMapViewModeUpdater', () => {
    test('colors the globe from the current map style', () => {
      const next = enterGlobe(createState());

      expect(next.mapState.globe?.enabled).toBe(true);
      expect(next.mapState.globe?.config.surfaceColor).toEqual([1, 2, 3]);
    });

    test('does not recolor the globe config when entering 3D', () => {
      const state = createState();
      const next = combinedSetMapViewModeUpdater(state, setMapViewMode(MapViewMode.MODE_3D));

      expect(next.mapState.mapViewMode).toBe(MapViewMode.MODE_3D);
      expect(next.mapState.globe?.config).toEqual(state.mapState.globe?.config);
    });
  });

  describe('syncGlobeConfigColorsToStyle', () => {
    test('returns the same map state when the globe is off', () => {
      const {mapState, mapStyle} = createState();
      expect(syncGlobeConfigColorsToStyle(mapState, mapStyle, LIGHT)).toBe(mapState);
    });

    test('uses preset colors for a known style that is not loaded', () => {
      const {mapState, mapStyle} = enterGlobe(createState());
      const unloaded = {...mapStyle, mapStyles: {}};
      const colorOf = (styleType: string) =>
        syncGlobeConfigColorsToStyle(mapState, unloaded, styleType).globe?.config.surfaceColor;

      expect(colorOf('unknown-style')).toEqual(DEFAULT_BASEMAP_COLOR.backgroundFillColor);
      expect(colorOf('positron')).not.toEqual(colorOf('unknown-style'));
    });
  });

  describe('combinedLayerTypeChangeUpdater', () => {
    test.each([
      [DARK, true],
      [LIGHT, false]
    ])('matches a new flow layer to the %s base map', (styleType, expected) => {
      const next = changeLayerType(createState({styleType}), 'flow');

      expect(next.visState.layers[0].type).toBe('flow');
      expect(isDarkLayer(next)).toBe(expected);
    });

    test('keeps the layer default when the base map has no color mode', () => {
      const next = changeLayerType(createState({styleType: NEUTRAL}), 'flow');
      const [layer] = next.visState.layers;

      expect(isDarkLayer(next)).toBe(
        (layer.visConfigSettings as any).darkBaseMapEnabled.defaultValue
      );
    });

    test('does not add the setting to layers that do not support it', () => {
      const next = changeLayerType(createState(), 'heatmap');

      expect(next.visState.layers[0].type).toBe('heatmap');
      expect(next.visState.layers[0].config.visConfig).not.toHaveProperty('darkBaseMapEnabled');
    });
  });

  describe('setMapSplitModeUpdater', () => {
    test('returns the same state when the mode does not change', () => {
      const state = createState();
      expect(
        setMapSplitModeUpdater(state, setMapSplitMode({mapSplitMode: MapSplitMode.SINGLE_MAP}))
      ).toBe(state);
    });

    test('creates split maps when entering and removes them when leaving', () => {
      const dual = setMapSplitModeUpdater(
        createState(),
        setMapSplitMode({mapSplitMode: MapSplitMode.DUAL_MAP})
      );
      expect(dual.visState.splitMaps).toHaveLength(2);
      expect(dual.uiState.mapControls.mapLegend?.active).toBe(true);

      // Switching between split modes keeps the layer visibility of each map.
      const swipe = setMapSplitModeUpdater(
        dual,
        setMapSplitMode({mapSplitMode: MapSplitMode.SWIPE_COMPARE})
      );
      expect(swipe.visState.splitMaps).toBe(dual.visState.splitMaps);

      const single = setMapSplitModeUpdater(
        swipe,
        setMapSplitMode({mapSplitMode: MapSplitMode.SINGLE_MAP})
      );
      expect(single.visState.splitMaps).toEqual([]);
      expect(single.mapState.mapSplitMode).toBe(MapSplitMode.SINGLE_MAP);
    });
  });

  describe('an Arrow file shown while it loads', () => {
    const {useArrowProgressiveLoading} = getApplicationConfig();
    const reducer = coreReducerFactory() as any;
    const gen = {next: () => Promise.resolve()};
    const batch = (rows: number) => ({
      done: false,
      value: {fileName: 'one.arrow', data: Array(rows).fill(1)}
    });
    const table = [{info: {id: 'one', label: 'one', format: 'arrow'}, data: csvData()}];

    beforeEach(() => {
      drainTasksForTesting();
      initApplicationConfig({useArrowProgressiveLoading: true});
    });
    afterEach(() => {
      drainTasksForTesting();
      initApplicationConfig({useArrowProgressiveLoading});
    });

    // Read one batch, which can be shown while the next one is read.
    const readFirstBatch = () => {
      let state = reducer(createState(), loadFiles([new File(['a'], 'one.arrow')]));
      const [loadTask] = drainTasksForTesting();
      state = reducer(state, succeedTaskInTest(loadTask, gen));
      const [readTask] = drainTasksForTesting();
      state = reducer(state, succeedTaskInTest(readTask, batch(1)));
      const [showTask, nextReadTask] = drainTasksForTesting();
      return {
        state,
        show: succeedTaskInTest(showTask, table),
        nextBatch: succeedTaskInTest(nextReadTask, batch(2))
      };
    };
    const expectIgnored = (state: KeplerGlState, action: unknown) => {
      expect(reducer(state, action) === state).toBe(true);
      expect(drainTasksForTesting()).toHaveLength(0);
    };
    const expectTableCreated = () =>
      expect(drainTasksForTesting().map(task => String(task.label))).toContainEqual(
        expect.stringContaining('CREATE_TABLE_TASK')
      );

    test('keeps showing batches after the first one is on the map', () => {
      const {state, show, nextBatch} = readFirstBatch();
      const shown = reducer(state, show);
      expectTableCreated();

      const reading = reducer(shown, nextBatch);
      const [showTask, ...rest] = drainTasksForTesting();
      expect(rest).toHaveLength(1);
      reducer(reading, succeedTaskInTest(showTask, table));
      expectTableCreated();
    });

    test('shows nothing from a load that was canceled', () => {
      const {state, show, nextBatch} = readFirstBatch();
      const canceled = reducer(state, clearStagedLoadedFiles());
      expectIgnored(canceled, show);
      expectIgnored(canceled, nextBatch);
    });

    test('stops when another load replaces it before the first batch is shown', () => {
      const {state, show, nextBatch} = readFirstBatch();
      const replaced = reducer(state, loadFiles([new File(['a'], 'one.arrow')]));
      drainTasksForTesting();
      expectIgnored(replaced, show);
      expectIgnored(replaced, nextBatch);
    });

    // The rest of the file still reaches the map, and nothing else in `state` changes.
    const expectFinishes = (state: KeplerGlState, nextBatch: unknown) => {
      const reading = reducer(state, nextBatch);
      const [showTask, ...rest] = drainTasksForTesting();
      expect(rest).toHaveLength(1);
      const shown = reducer(reading, succeedTaskInTest(showTask, table));
      expectTableCreated();
      expect(shown.uiState.currentModal).toBe(state.uiState.currentModal);
      ['fileLoading', 'fileLoadingProgress', 'stagedToAdd'].forEach(key =>
        expect(shown.visState[key]).toEqual(state.visState[key])
      );
    };

    test('finishes when Add Data is closed after the first batch', () => {
      const {state, show, nextBatch} = readFirstBatch();
      const closed = reducer(reducer(state, show), clearStagedLoadedFiles());
      drainTasksForTesting();
      expectFinishes(closed, nextBatch);
    });

    test.each([
      ['staged', {deferAddToMap: true}],
      ['added to the map', undefined]
    ])('finishes while a file with the same name is %s', (_, options) => {
      const {state, show, nextBatch} = readFirstBatch();
      const open = reducer(reducer(state, show), toggleModal('addData'));
      const loading = reducer(
        open,
        loadFiles([new File(['a'], 'one.arrow')], undefined, options as any)
      );
      drainTasksForTesting();
      expectFinishes(loading, nextBatch);

      const {loadId} = loading.visState.fileLoading;
      const staged = reducer(loading, {...stageLoadedFiles(table as any), loadId});
      expect(staged.visState.stagedToAdd).toHaveLength(1);
      expectFinishes(staged, nextBatch);
    });

    test('is not canceled by data added from elsewhere before the first batch', () => {
      const {state, show, nextBatch} = readFirstBatch();
      const added = reducer(state, loadFilesSuccess([]));
      const shown = reducer(added, show);
      expectTableCreated();
      expectFinishes(shown, nextBatch);
    });
  });

  describe('dataset replacement', () => {
    const replacement = (id?: string) => ({info: {id, label: 'new'}, data: csvData()});

    test.each([
      ['the original dataset is missing', 'missing', 'new'],
      ['the new dataset has no id', 'points', undefined]
    ])('does nothing when %s', (_reason, datasetToReplaceId, id) => {
      const state = createState();
      const next = replaceDataInMapUpdater(state, {
        payload: {datasetToReplaceId, datasetToUse: replacement(id)} as any
      });

      expect(next).toBe(state);
      expect(drainTasksForTesting()).toHaveLength(0);
    });

    const confirm = (state: KeplerGlState, datasetToReplaceId: string, ids: string[]) =>
      confirmReplaceDatasetUpdater(
        state,
        confirmReplaceDataset({
          datasetToReplaceId,
          deleteOriginalDataset: true,
          result: ids.map(id => ({data: csvData(), info: {id, label: id, format: 'csv'}}))
        } as any)
      );

    const createdTableIds = () =>
      drainTasksForTesting()
        .filter(task => String(task.label).includes('CREATE_TABLE_TASK'))
        .flatMap(task => (Array.isArray(task.payload) ? task.payload : [task.payload]))
        .map(payload => payload.info.id);

    test('adds the other uploaded tables next to the replacement', () => {
      const next = confirm(createState(), 'points', ['first', 'second']);

      expect(createdTableIds().sort()).toEqual(['first', 'second']);
      // The original stays until the replacement has been created.
      expect(next.visState.datasets).toHaveProperty('points');
    });

    test('adds the upload as new data when the original dataset is gone', () => {
      const state = createState();
      const next = confirm(state, 'missing', ['first']);

      expect(createdTableIds()).toEqual(['first']);
      expect(next.visState.stagedToAdd).toBeNull();
      expect(next.visState.layers).toEqual(state.visState.layers);
    });

    describe('with another loaded dataset', () => {
      const HEADER = 'city,latitude,longitude,value';
      const dataset = (id: string, rows: number[], header = HEADER) => ({
        info: {id, label: id},
        data: processCsvData(
          [
            header,
            ...rows.map((value, i) => {
              const cells = {
                city: `city ${value}`,
                latitude: 37 + i,
                longitude: -122 - i,
                time: `2026-01-01T0${i}:00:00Z`
              };
              return header.split(',').map(name => cells[name] ?? value);
            })
          ].join('\n')
        ) as any
      });

      /** A map with a point layer for each of m1 and m2, colored by value. */
      const createMap = (targetRows = [4, 5], targetHeader?: string) =>
        createMapOf(dataset('m2', targetRows, targetHeader));

      const createMapStore = (): Store<KeplerGlState> =>
        createStore(coreReducerFactory() as any, applyMiddleware(taskMiddleware as any)) as any;

      const settle = async (done: () => boolean) => {
        for (let i = 0; i < 100 && !done(); i++) {
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        expect(done()).toBe(true);
      };

      const createMapOf = async (target: ReturnType<typeof dataset>) => {
        const store = createMapStore();
        const visState = () => store.getState().visState;
        store.dispatch(addDataToMap({datasets: [dataset('m1', [1, 2, 3]), target]}));
        await settle(() => visState().layers.length === 2);
        const targetLayer = () => visState().layers.find(({config}) => config.dataId === 'm2')!;
        const replaceWith = async (datasetToUse: ReturnType<typeof dataset>) => {
          const original = visState().datasets.m1;
          store.dispatch(replaceDataInMap({datasetToReplaceId: 'm1', datasetToUse}));
          await settle(() => visState().datasets.m1 !== original);
        };
        const replace = (rows: number[], header?: string) =>
          replaceWith(dataset('m2', rows, header));
        const add = async (added: ReturnType<typeof dataset>) => {
          store.dispatch(addDataToMap({datasets: added}));
          await settle(() => visState().layers.some(l => l.config.dataId === added.info.id));
        };
        const addDataset = (id: string, rows: number[]) => add(dataset(id, rows));
        return {store, visState, targetLayer, replace, replaceWith, add, addDataset};
      };

      test.each([
        ['more', [10, 20, 30]],
        ['the same number of', [10, 20]],
        ['fewer', [10]]
      ])('uses the new rows when there are %s rows', async (_rows, values) => {
        const {store, visState, targetLayer, replace} = await createMap();
        const targetId = targetLayer().id;
        store.dispatch(
          layerTextLabelChange(targetLayer(), 0, 'field', visState().datasets.m2.fields[0])
        );

        await replace(values);

        const {datasets, layers, layerData} = visState();
        expect(Object.keys(datasets)).toEqual(['m2']);
        expect(datasets.m2.allIndexes.map(i => datasets.m2.getValue('value', i))).toEqual(values);
        expect(layers.map(({config}) => config.dataId)).toEqual(['m2', 'm2']);
        layers.forEach(({config}, i) => {
          expect(config.colorField?.name).toBe('value');
          expect(config.colorDomain).toEqual(values);
          expect((layerData[i] as any).data).toHaveLength(values.length);
        });
        const {getText} = (layerData[layers.findIndex(({id}) => id === targetId)] as any)
          .textLabels[0];
        expect(values.map((_, index) => getText({index}))).toEqual(values.map(v => `city ${v}`));
      });

      test.each([
        ['the same id', 'm1'],
        ['a new id', 'm4'],
        ['the id of another dataset', 'm2']
      ])('keeps a grouped layer in its group with %s', async (_id, newId) => {
        const {store, visState, addDataset, replaceWith} = await createMap();
        await addDataset('m3', [6, 7]);
        const layerOf = (dataId: string) =>
          visState().layers.find(({config}) => config.dataId === dataId)!.id;
        const [grouped, neighbor, ungrouped] = ['m1', 'm2', 'm3'].map(layerOf);
        const group = (id: string, layerOrder: any[]) => ({
          id,
          label: id,
          isVisible: true,
          isIncludedInLegend: true,
          layerOrder
        });
        const layerOrder = [group('outer', [group('inner', [neighbor, grouped])]), ungrouped];
        store.dispatch(reorderLayer(layerOrder));

        await replaceWith(dataset(newId, [10, 20]));

        expect(visState().layerOrder).toEqual(layerOrder);
        expect(visState().layers.find(({id}) => id === grouped)?.config.dataId).toBe(newId);

        const {schema} = visState();
        const reloaded = createMapStore();
        reloaded.dispatch(addDataToMap(schema.load(schema.save(store.getState() as any)) as any));
        await settle(() => reloaded.getState().visState.layers.length > 0);

        expect(reloaded.getState().visState.layerOrder).toEqual(layerOrder);
        expect(
          reloaded
            .getState()
            .visState.layers.map(({id}) => id)
            .sort()
        ).toEqual([grouped, neighbor, ungrouped].sort());
      });

      test('uses the new rows in a layer that is missing a column', async () => {
        const {store, visState, targetLayer, replace} = await createMap();
        const {columns} = targetLayer().config;
        const targetId = targetLayer().id;
        const setColumns = (newColumns: typeof columns) =>
          store.dispatch(layerConfigChange(targetLayer(), {columns: newColumns} as any));
        const [city, , , value] = visState().datasets.m2.fields;
        store.dispatch(layerTextLabelChange(targetLayer(), 0, 'field', city));
        store.dispatch(
          layerTextLabelChange(targetLayer(), 1, 'field', [{field: city}, {field: value}])
        );
        // The count label of aggregation layers is not a column of the dataset.
        const countField = createPointCountLabelField();
        store.dispatch(layerTextLabelChange(targetLayer(), 2, 'field', countField));
        setColumns({...columns, lat: {...columns.lat, value: null as any, fieldIdx: -1}});

        await replace([10, 20, 30]);

        const index = visState().layers.findIndex(({id}) => id === targetId);
        const {colorDomain, textLabel} = visState().layers[index].config;
        expect(colorDomain).toEqual([10, 20, 30]);
        const {fields} = visState().datasets.m2;
        expect(textLabel.map(({field}) => field)).toEqual([
          fields[0],
          [{field: fields[0]}, {field: fields[3]}],
          countField
        ]);

        setColumns(columns);
        const {getText} = (visState().layerData[index] as any).textLabels[0];
        expect([0, 1, 2].map(row => getText({index: row}))).toEqual([
          'city 10',
          'city 20',
          'city 30'
        ]);
      });

      describe('filters of the target dataset', () => {
        const NO_RANGE = [0, 0];
        /** The values that pass the filters, and the range the GPU compares them with. */
        const filtered = ({datasets}: KeplerGlState['visState'], id = 'm2') => ({
          values: datasets[id].filteredIndexForDomain.map(i => datasets[id].getValue('value', i)),
          gpuRange: datasets[id].gpuFilter.filterRange[0]
        });
        /** A map with m2 filtered to the values between 10 and 50. */
        const createFilteredMap = async () => {
          const map = await createMap([4, 50]);
          map.store.dispatch(createOrUpdateFilter('target', 'm2', 'value', [10, 50]));
          expect(filtered(map.visState())).toEqual({values: [50], gpuRange: [6, 46]});
          return map;
        };

        test('keeps filtering new rows with the same columns', async () => {
          const {visState, replace} = await createFilteredMap();
          await replace([4, 20, 50]);

          const {filters, layers, layerData} = visState();
          expect(filters).toHaveLength(1);
          expect(filters[0]).toMatchObject({id: 'target', dataId: ['m2'], value: [10, 50]});
          expect(filtered(visState())).toEqual({values: [20, 50], gpuRange: [6, 46]});
          layers.forEach(({config}, i) => {
            expect(config.colorDomain).toEqual([20, 50]);
            const {getFilterValue, data} = layerData[i] as any;
            expect(data.map(d => getFilterValue(d)[0])).toEqual([0, 16, 46]);
          });
        });

        test('uses the domain of the new rows', async () => {
          const {visState, replace} = await createFilteredMap();
          await replace([0, 40, 100]);

          expect(visState().filters[0]).toMatchObject({domain: [0, 100], value: [10, 50]});
          expect(filtered(visState())).toEqual({values: [40], gpuRange: [10, 50]});
        });

        test('follows the column when the new rows have other columns', async () => {
          const {visState, replace} = await createFilteredMap();
          await replace([4, 20, 50], 'value,latitude,longitude,city');

          expect(visState().filters).toHaveLength(1);
          expect(visState().filters[0]).toMatchObject({fieldIdx: [0], value: [10, 50]});
          expect(filtered(visState())).toEqual({values: [20, 50], gpuRange: [6, 46]});
        });

        test('filters together with the filters of the replaced dataset', async () => {
          const {store, visState, replace} = await createFilteredMap();
          store.dispatch(createOrUpdateFilter('replaced', 'm1', 'latitude', [38, 39]));
          await replace([20, 50, 4], 'value,latitude,longitude,city');

          expect(visState().filters.map(({id}) => id)).toEqual(['target', 'replaced']);
          expect(filtered(visState()).values).toEqual([50]);
        });

        test('keeps a filter that has no column yet', async () => {
          const {store, visState, replace, addDataset} = await createFilteredMap();
          await addDataset('m3', [4, 20, 50]);
          store.dispatch(addFilter('m2', 'unfinished'));
          store.dispatch(createOrUpdateFilter('other', 'm3', 'value', [10, 50]));
          await replace([4, 20, 50], 'value,latitude,longitude,city');

          expect(visState().filters.map(({id}) => id)).toEqual(['target', 'unfinished', 'other']);
          // It would wait forever, since it has no column to find.
          expect(visState().filterToBeMerged).toEqual([]);
          expect(filtered(visState())).toEqual({values: [20, 50], gpuRange: [6, 46]});
        });

        test.each([
          ['follows its column', 'value,latitude,longitude,city', 'value', [20, 50]],
          ['clears its missing column', 'other,latitude,longitude,city', '', undefined]
        ])(
          'keeps a filter that has no column in a synced dataset yet and %s',
          async (_name, header, column, values) => {
            const {store, visState, replace, addDataset} = await createFilteredMap();
            await addDataset('m3', [4, 20, 50]);
            store.dispatch(setFilter(0, 'dataId', 'm3', 1));
            await replace([4, 20, 50], header);

            const {filters, filterToBeMerged, datasets} = visState();
            expect(filters).toHaveLength(1);
            expect(filters[0]).toMatchObject({id: 'target', dataId: ['m2', 'm3']});
            expect(filters[0].name[0]).toBe(column);
            expect(filterToBeMerged).toEqual([]);
            if (values) {
              expect(filtered(visState()).values).toEqual(values);
            } else {
              expect(datasets.m2.filteredIndexForDomain).toEqual([0, 1, 2]);
            }
          }
        );

        test.each(['city,latitude,longitude,time', 'time,latitude,longitude,city'])(
          'keeps a time filter when the new columns are %s',
          async header => {
            const {store, visState, replace} = await createMap(
              [4, 50],
              'city,latitude,longitude,time'
            );
            const [start, end] = [Date.UTC(2026, 0, 1, 0, 30), Date.UTC(2026, 0, 1, 1)];
            store.dispatch(createOrUpdateFilter('time', 'm2', 'time', [start, end]));
            await replace([4, 20, 50], header);

            const {filters, datasets, layerData} = visState();
            expect(filters).toHaveLength(1);
            expect(filters[0]).toMatchObject({
              type: 'timeRange',
              domain: [Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 1, 2)],
              value: [start, end]
            });
            // A time filter does not change the layer domains, so check what the GPU compares.
            const [min, max] = datasets.m2.gpuFilter.filterRange[0];
            const {getFilterValue, data} = layerData[0] as any;
            const passes = data.map(d => getFilterValue(d)[0]).map(v => v >= min && v <= max);
            expect(passes).toEqual([false, true, false]);
          }
        );

        describe('with a time interval', () => {
          const at = (hour: number, minute = 0) => Date.UTC(2026, 0, 1, hour, minute);
          const iso = (time: number) => new Date(time).toISOString();
          const events = (rows: number[][], columns = ['latitude', 'start', 'end', 'value']) => ({
            info: {id: 'm2', label: 'm2'},
            data: processCsvData(
              [
                [...columns, 'longitude'].join(','),
                ...rows.map(([start, end, value], i) => {
                  const cells = {latitude: 37 + i, start: iso(start), end: iso(end), value};
                  return [...columns.map(name => cells[name]), -122].join(',');
                })
              ].join('\n')
            ) as any
          });
          const OLD = [
            [at(0), at(0, 10), 1],
            [at(1), at(6), 2]
          ];
          const NEW = [
            [at(0), at(5), 10],
            [at(1), at(1, 10), 20],
            [at(6), at(6, 10), 30]
          ];
          const COLUMNS = [
            ['the same', ['latitude', 'start', 'end', 'value']],
            ['reordered', ['value', 'end', 'latitude', 'start']]
          ] as [string, string[]][];

          test.each(COLUMNS)('uses the new end times with %s columns', async (_name, columns) => {
            const {store, visState, replaceWith} = await createMapOf(events(OLD));
            store.dispatch(createOrUpdateFilter('time', 'm2', 'start'));
            store.dispatch(setFilter(0, 'endName', 'end', 0));
            store.dispatch(setFilter(0, 'value', [at(2), at(3)]));
            await replaceWith(events(NEW, columns));

            const {filters, datasets, layers, layerData} = visState();
            expect(filters[0]).toMatchObject({
              name: ['start'],
              endName: ['end'],
              domain: [at(0), at(6, 10)],
              value: [at(2), at(3)],
              gpu: true
            });
            const {filterRange} = datasets.m2.gpuFilter;
            const {getFilterValue, data} = layerData[0] as any;
            const passes = data.map(d =>
              getFilterValue(d).every((v, i) => v >= filterRange[i][0] && v <= filterRange[i][1])
            );
            expect(passes).toEqual([true, false, false]);
            // The data table and exports filter on the CPU.
            expect(datasets.m2.filterTableCPU(filters, layers).filteredIdxCPU).toEqual([0]);

            store.dispatch(setFilter(0, 'inverted', true));
            expect(visState().datasets.m2.filteredIndex).toEqual([1, 2]);
          });

          test.each(COLUMNS)('plots the new values with %s columns', async (_name, columns) => {
            const {store, visState, replaceWith} = await createMapOf(events(OLD));
            store.dispatch(createOrUpdateFilter('time', 'm2', 'start'));
            const yAxis = visState().datasets.m2.fields.find(({name}) => name === 'value');
            store.dispatch(setFilterPlot(0, {yAxis} as any));
            const plotted = () => (visState().filters[0] as any).lineChart.yDomain;
            expect(plotted()).toEqual([1, 2]);
            // The same times, so only the values can tell the plots apart.
            await replaceWith(
              events(
                [
                  [at(0), at(5), 10],
                  [at(1), at(6), 20]
                ],
                columns
              )
            );

            expect(plotted()).toEqual([10, 20]);
          });

          test.each(COLUMNS)('stays on the layer timeline with %s columns', async (_n, columns) => {
            const {store, visState, replaceWith, add} = await createMapOf(events(OLD));
            const trip = [0, 4, 8].map(h => [-122 + h / 100, 37, 0, at(h) / 1000]);
            await add({
              info: {id: 'm3', label: 'm3'},
              data: processGeojson({
                type: 'FeatureCollection',
                features: [
                  {
                    type: 'Feature',
                    properties: {},
                    geometry: {type: 'LineString', coordinates: trip}
                  }
                ]
              }) as any
            });
            store.dispatch(createOrUpdateFilter('time', 'm2', 'start'));
            store.dispatch(syncTimeFilterWithLayerTimeline(0, true));
            store.dispatch(setFilter(0, 'value', [at(3), at(7)]));
            expect(visState().animationConfig.currentTime).toBe(at(7));
            await replaceWith(events(NEW, columns));

            const {filters, datasets, animationConfig} = visState();
            expect(filters[0]).toMatchObject({
              syncedWithLayerTimeline: true,
              domain: [at(0), at(6)],
              value: [at(3), at(7)]
            });
            expect(animationConfig).toMatchObject({domain: [at(0), at(8)], currentTime: at(7)});
            expect(datasets.m2.gpuFilter.filterRange[0]).toEqual([at(3) - at(0), at(7) - at(0)]);
          });
        });

        test.each([
          ['the same', {value: 1}],
          ['other', {added: 'a', value: 1}]
        ])(
          'moves with the features of a polygon filter with %s columns',
          async (_n, properties) => {
            const squares = (longitudes: number[], props: object) => ({
              info: {id: 'm2', label: 'm2'},
              data: processGeojson({
                type: 'FeatureCollection',
                features: longitudes.map(x => ({
                  type: 'Feature',
                  properties: props,
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [x, 0],
                        [x + 1, 0],
                        [x + 1, 1],
                        [x, 1],
                        [x, 0]
                      ]
                    ]
                  }
                }))
              }) as any
            });
            const {store, visState, targetLayer, replaceWith} = await createMapOf(
              squares([0, 10], {value: 1})
            );
            const area = squares([-1, 4], {}).data.rows[0][0];
            area.geometry.coordinates = [
              [
                [-1, -1],
                [5, -1],
                [5, 5],
                [-1, 5],
                [-1, -1]
              ]
            ];
            store.dispatch(setPolygonFilterLayer(targetLayer(), {...area, id: 'area'}));
            const {id} = targetLayer();
            expect(visState().datasets.m2.filteredIndexByLayer[id]).toEqual([0]);
            await replaceWith(squares([10, 0, 2], properties));

            const {filters, datasets, layers, layerData} = visState();
            expect(filters).toHaveLength(1);
            expect(datasets.m2.filteredIndexByLayer[id]).toEqual([1, 2]);
            const {data} = layerData[layers.findIndex(l => l.id === id)] as any;
            expect(data.map(({properties}) => properties.index)).toEqual([1, 2]);
          }
        );

        test('drops a filter whose column is missing in the new rows', async () => {
          const {store, visState, replace, addDataset} = await createFilteredMap();
          await addDataset('m3', [4, 20, 50]);
          store.dispatch(
            createOrUpdateFilter('target', ['m2', 'm3'], ['value', 'value'], [10, 50])
          );
          store.dispatch(createOrUpdateFilter('kept', 'm2', 'latitude', [37.5, 39]));
          expect(filtered(visState(), 'm3').values).toEqual([20, 50]);
          await replace([4, 20, 50], 'city,latitude,longitude,other');

          const {filters, datasets} = visState();
          expect(filters.map(({id}) => id)).toEqual(['kept']);
          expect(datasets.m2.filteredIndexForDomain).toEqual([1, 2]);
          // A dataset that shared the filter must not stay filtered by it.
          expect(filtered(visState(), 'm3')).toEqual({values: [4, 20, 50], gpuRange: NO_RANGE});
          const index = visState().layers.findIndex(({config}) => config.dataId === 'm3');
          expect(visState().layers[index].config.colorDomain).toEqual([4, 20, 50]);
        });

        test.each([[['m1', 'm2']], [['m2', 'm1']]])(
          'keeps a filter synced across %j on the column of the target',
          async dataIds => {
            const header = 'city,latitude,longitude,amount';
            const {store, visState, replace} = await createMap([4, 50], header);
            const names = dataIds.map(id => (id === 'm2' ? 'amount' : 'value'));
            store.dispatch(createOrUpdateFilter('synced', dataIds, names, [10, 50]));
            await replace([4, 20, 50], header);

            const {filters, datasets} = visState();
            expect(filters).toHaveLength(1);
            expect(filters[0]).toMatchObject({
              id: 'synced',
              dataId: ['m2'],
              name: ['amount'],
              domain: [4, 50],
              value: [10, 50]
            });
            expect(datasets.m2.filteredIndexForDomain).toEqual([1, 2]);
            expect(datasets.m2.gpuFilter.filterRange[0]).toEqual([6, 46]);
          }
        );
      });
    });
  });
});
