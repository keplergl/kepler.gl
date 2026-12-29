// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import cloneDeep from 'lodash/cloneDeep';
import {applyMiddleware, createStore, Store} from 'redux';

import {
  addDataToMap,
  confirmReplaceDataset,
  globeConfigChange,
  layerConfigChange,
  layerTextLabelChange,
  layerTypeChange,
  mapStyleChange,
  replaceDataInMap,
  setMapSplitMode,
  setMapViewMode
} from '@kepler.gl/actions';
import {MapSplitMode, MapViewMode, NO_MAP_ID, OVERLAY_BLENDINGS} from '@kepler.gl/constants';
import {DEFAULT_BASEMAP_COLOR} from '@kepler.gl/deckgl-layers';
import {createPointCountLabelField} from '@kepler.gl/layers';
import {processCsvData} from '@kepler.gl/processors';
import {KeplerTable} from '@kepler.gl/table';
import {drainTasksForTesting, taskMiddleware} from '@kepler.gl/tasks';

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
      const dataset = (id: string, rows: number[]) => ({
        info: {id, label: id},
        data: processCsvData(
          [
            'city,latitude,longitude,value',
            ...rows.map((value, i) => `city ${value},${37 + i},${-122 - i},${value}`)
          ].join('\n')
        ) as any
      });

      /** A map with a point layer for each of m1 and m2, colored by value. */
      const createMap = async () => {
        const store: Store<KeplerGlState> = createStore(
          coreReducerFactory() as any,
          applyMiddleware(taskMiddleware as any)
        ) as any;
        const visState = () => store.getState().visState;
        const settle = async (done: () => boolean) => {
          for (let i = 0; i < 100 && !done(); i++) {
            await new Promise(resolve => setTimeout(resolve, 10));
          }
          expect(done()).toBe(true);
        };
        store.dispatch(addDataToMap({datasets: [dataset('m1', [1, 2, 3]), dataset('m2', [4, 5])]}));
        await settle(() => visState().layers.length === 2);
        const targetLayer = () => visState().layers.find(({config}) => config.dataId === 'm2')!;
        const replace = async (rows: number[]) => {
          store.dispatch(
            replaceDataInMap({datasetToReplaceId: 'm1', datasetToUse: dataset('m2', rows)})
          );
          await settle(() => !visState().datasets.m1);
        };
        return {store, visState, targetLayer, replace};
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
    });
  });
});
