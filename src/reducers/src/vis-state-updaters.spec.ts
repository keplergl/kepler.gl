// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import copy from 'copy-to-clipboard';

import {receiveMapConfig, VisStateActions} from '@kepler.gl/actions';
import {createBarChart, createLayerChart, LayerChartType} from '@kepler.gl/charts';
import {
  ANIMATION_WINDOW,
  DISTANCE_FOG_TYPE,
  FILTER_TYPES,
  DatasetType,
  GEOCODER_DATASET_NAME,
  GEOCODER_ICON_COLOR,
  GEOCODER_LAYER_ID,
  LIGHT_AND_SHADOW_EFFECT,
  PLOT_TYPES,
  SURFACE_FOG_TYPE,
  SYNC_TIMELINE_MODES
} from '@kepler.gl/constants';
import {processCsvData, processGeojson} from '@kepler.gl/processors';
import type {VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import {drainTasksForTesting, errorTaskInTest, succeedTaskInTest} from '@kepler.gl/tasks';
import type {Feature, LayerOrderGroup, SyncTimelineMode, TimeRangeFilter} from '@kepler.gl/types';
import {getApplicationConfig, getFilterIdInFeature, initApplicationConfig} from '@kepler.gl/utils';

import visStateReducer from './vis-state';
import {serializeLayer} from './vis-state-merger';
import {INITIAL_VIS_STATE} from './vis-state-updaters';

jest.mock('copy-to-clipboard', () => jest.fn());

const reduce = visStateReducer as (state: VisState, action: unknown) => VisState;

const CSV = `lat,lng,count,time
37.1,-122.1,1,2024-01-01 00:00:00
37.2,-122.2,2,2024-01-02 00:00:00
38.5,-123.5,3,2024-01-03 00:00:00`;

const pointLayer = (id: string) => ({
  id,
  type: 'point',
  config: {
    dataId: 'points',
    label: id,
    columns: {lat: 'lat', lng: 'lng'},
    isVisible: true
  }
});

function createTable(id: string, data: ReturnType<typeof processCsvData>) {
  if (!data) throw new Error('Expected parsed data');
  return new KeplerTable({info: {id, label: id}, color: [0, 0, 0]}).updateSchema(data);
}

const withDataset = (state: VisState, id: string, csv: string): VisState => ({
  ...state,
  datasets: {...state.datasets, [id]: createTable(id, processCsvData(csv))}
});

/** Two point layers over one dataset. `b` is drawn above `a`. */
function createState(): VisState {
  const table = createTable('points', processCsvData(CSV));
  return ['a', 'b'].reduce((state, id) => reduce(state, VisStateActions.addLayer(pointLayer(id))), {
    ...INITIAL_VIS_STATE,
    datasets: {points: table}
  } as VisState);
}

function withFilter(state: VisState, field: string, dataId = 'points'): VisState {
  const added = reduce(state, VisStateActions.addFilter(dataId));
  return reduce(added, VisStateActions.setFilter(added.filters.length - 1, 'name', field));
}

const polygon = (id: string, maxLat = 38, properties = {}): Feature =>
  ({
    type: 'Feature',
    id,
    properties: {shape: 'Polygon', isClosed: true, ...properties},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-123, 37],
          [-122, 37],
          [-122, maxLat],
          [-123, maxLat],
          [-123, 37]
        ]
      ]
    }
  } as any);

/** A drawn polygon that filters layer `a`. */
function withPolygonFilter() {
  const sketch = polygon('area');
  let state = reduce(createState(), VisStateActions.setFeatures([sketch]));
  state = reduce(state, VisStateActions.setPolygonFilterLayer(state.layers[0], sketch));
  return {state, feature: state.filters[0].value as Feature};
}

/** Polygon filters hide rows per layer, so only layer `a` has an entry. */
const filteredRows = (state: VisState) => state.datasets.points.filteredIndexByLayer;

describe('vis state updaters', () => {
  beforeEach(() => {
    drainTasksForTesting();
    // Rejected input is reported on the console.
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    drainTasksForTesting();
  });

  describe('layer type change', () => {
    test.each(['heatmap', 'hexagon', 'grid', 'cluster'])(
      'keeps the polygon filter when a point layer becomes a %s',
      newType => {
        const {state} = withPolygonFilter();
        expect(filteredRows(state)).toEqual({a: [0, 1]});

        const next = reduce(state, VisStateActions.layerTypeChange(state.layers[0], newType));

        const [changed, other] = next.layers;
        expect(changed.type).toBe(newType);
        expect(next.filters[0].layerId).toEqual([changed.id]);
        expect(filteredRows(next)).toEqual({[changed.id]: [0, 1]});
        expect(other).toBe(state.layers[1]);
      }
    );

    describe('to a type that needs more columns', () => {
      /** A filtered point layer. The last row starts inside the polygon and ends outside of it. */
      function withFilteredRoutes(inverted: boolean) {
        const extra = [
          'lat2,lng2,trip',
          '37.1,-122.1,x',
          '37.2,-122.2,x',
          '37.3,-122.3,x',
          '10,10,x'
        ];
        const csv = `${CSV}\n37.4,-122.4,4,2024-01-04 00:00:00`
          .split('\n')
          .map((row, i) => `${row},${extra[i]}`);
        let state = withDataset(createState(), 'points', csv.join('\n'));
        const sketch = polygon('area');
        state = reduce(state, VisStateActions.setFeatures([sketch]));
        state = reduce(state, VisStateActions.setPolygonFilterLayer(state.layers[0], sketch));
        state = reduce(state, VisStateActions.setFilter(0, 'inverted', inverted));
        expect(filteredRows(state)).toEqual({a: inverted ? [2] : [0, 1, 3]});
        return state;
      }

      /** Picks columns of the first layer, all in one action or one action for each. */
      function pickColumns(state: VisState, picks: Record<string, string>, atOnce = false) {
        const columns = Object.entries(picks).map(([key, name]) => ({
          [key]: {value: name, fieldIdx: state.datasets.points.getColumnFieldIdx(name)}
        }));
        return (atOnce ? [Object.assign({}, ...columns)] : columns).reduce(
          (accu: VisState, picked) =>
            reduce(
              accu,
              VisStateActions.layerConfigChange(accu.layers[0], {
                columns: {...accu.layers[0].config.columns, ...picked}
              })
            ),
          state
        );
      }

      const ENDS = {lat0: 'lat', lng0: 'lng', lat1: 'lat2', lng1: 'lng2'};

      test.each([
        ['line', 'together', false, [0, 1]],
        ['line', 'together', true, [2, 3]],
        ['line', 'one at a time', false, [0, 1]],
        ['line', 'one at a time', true, [2, 3]],
        ['arc', 'one at a time', false, [0, 1]],
        ['arc', 'one at a time', true, [2, 3]]
      ])(
        'filters a %s by both ends when its columns are picked %s (inverted: %s)',
        (type, how, inverted, rows) => {
          let state = withFilteredRoutes(inverted);
          state = reduce(state, VisStateActions.layerTypeChange(state.layers[0], type));
          const next = pickColumns(state, ENDS, how === 'together');

          const [layer] = next.layers;
          expect(layer.hasAllColumns()).toBe(true);
          expect(filteredRows(next)).toEqual({[layer.id]: rows});
          expect(next.layerData[0].data).toHaveLength(rows.length);
        }
      );

      test.each([false, true])(
        'shows a trip, which polygons cannot filter (inverted: %s)',
        inverted => {
          let state = withFilteredRoutes(inverted);
          state = reduce(state, VisStateActions.layerTypeChange(state.layers[0], 'trip'));
          state = reduce(
            state,
            VisStateActions.layerConfigChange(state.layers[0], {columnMode: 'table'})
          );
          const next = pickColumns(state, {id: 'trip', lat: 'lat', lng: 'lng', timestamp: 'time'});

          expect(next.layers[0].hasAllColumns()).toBe(true);
          expect(next.layerData[0].data).toHaveLength(1);
        }
      );
    });
  });

  describe('layer validity', () => {
    test('hides an invalid layer and computes its data again when it is revalidated', () => {
      const state = createState();
      const invalid = reduce(state, VisStateActions.layerSetIsValid(state.layers[0], false));

      expect(invalid.layers[0]).toMatchObject({isValid: false, config: {isVisible: false}});
      expect(invalid.layers[1]).toBe(state.layers[1]);

      const valid = reduce(invalid, VisStateActions.layerSetIsValid(invalid.layers[0], true));
      expect(valid.layers[0].isValid).toBe(true);
      expect(valid.layerData[0].data).toHaveLength(3);
    });

    test('ignores a layer that was removed', () => {
      const state = createState();
      const removed = reduce(state, VisStateActions.removeLayer('a'));

      expect(reduce(removed, VisStateActions.layerSetIsValid(state.layers[0], false))).toBe(
        removed
      );
    });
  });

  describe('layer visibility in split maps', () => {
    const splitState = () => ({
      ...createState(),
      splitMaps: [
        {id: 'left', layers: {a: true, b: true}},
        {id: 'right', layers: {a: true, b: true}}
      ]
    });

    test('shows a hidden layer only in the requested map', () => {
      const hidden = reduce(splitState(), VisStateActions.layerToggleVisibility('a', false));
      const shown = reduce(hidden, VisStateActions.layerToggleVisibility('a', true, 'right'));

      expect(shown.layers[0].config.isVisible).toBe(true);
      expect(shown.splitMaps.map(({layers}) => layers.a)).toEqual([false, true]);
      expect(shown.splitMaps.map(({layers}) => layers.b)).toEqual([true, true]);
    });

    test('hides a layer in one map and keeps it in the other', () => {
      const next = reduce(splitState(), VisStateActions.layerToggleVisibility('a', false, 'left'));

      expect(next.layers[0].config.isVisible).toBe(true);
      expect(next.splitMaps.map(({layers}) => layers.a)).toEqual([false, true]);
    });

    test('ignores an unknown layer', () => {
      const state = splitState();
      expect(reduce(state, VisStateActions.layerToggleVisibility('nope', true, 'left'))).toBe(
        state
      );
    });
  });

  describe('applying a layer config', () => {
    test.each([
      ['the layer does not exist', 'nope', undefined, 'points'],
      ['the index belongs to another layer', 'a', 1, 'points'],
      ['the dataset does not exist', 'a', 0, 'nope']
    ])('does nothing when %s', (_reason, layerId, index, dataId) => {
      const state = createState();
      const config: any = serializeLayer(state.layers[0], state.schema);
      config.config = {...config.config, dataId, label: 'renamed'};

      expect(reduce(state, VisStateActions.applyLayerConfig(layerId, config, index))).toBe(state);
    });

    test('does nothing for the same config or for columns the dataset does not have', () => {
      const state = createState();
      const config: any = serializeLayer(state.layers[0], state.schema);
      expect(reduce(state, VisStateActions.applyLayerConfig('a', config))).toBe(state);

      config.config = {...config.config, columns: {lat: 'nope', lng: 'lng'}};
      expect(reduce(state, VisStateActions.applyLayerConfig('a', config))).toBe(state);
    });
  });

  describe('moving a layer to another dataset', () => {
    const move = (state: VisState, dataId: string) =>
      reduce(state, VisStateActions.layerConfigChange(state.layers[0], {dataId}));

    test('starts with empty columns when the new dataset has none that fit', () => {
      const next = move(withDataset(createState(), 'names', 'name\nx\ny'), 'names');

      expect(next.layers[0]).toMatchObject({
        id: 'a',
        type: 'point',
        config: {
          dataId: 'names',
          label: 'a',
          isVisible: true,
          columns: {lat: {value: null, fieldIdx: -1}, lng: {value: null, fieldIdx: -1}}
        }
      });
      expect(next.layers[1].config.dataId).toBe('points');
    });

    test('ignores an unknown dataset', () => {
      const state = createState();
      expect(move(state, 'nope')).toBe(state);
    });
  });

  describe('changing the type of a layer', () => {
    test('a new layer gets a type before there is any data for it', () => {
      for (const from of [INITIAL_VIS_STATE as VisState, createState()]) {
        const state = reduce(from, VisStateActions.addLayer(undefined, 'nope'));
        const added = state.layers[state.layers.length - 1];
        const next = reduce(state, VisStateActions.layerTypeChange(added, 'point'));
        const typed = next.layers[next.layers.length - 1];

        expect(typed.type).toBe('point');
        expect(typed.config.columns.lat.value).toBeNull();
        expect(next.layerOrder[0]).toBe(typed.id);
      }
    });

    test('keeps the map in place when a new layer has nothing to show', () => {
      const names = withDataset(createState(), 'names', 'name\nx\ny');
      const state = reduce(names, VisStateActions.addLayer(undefined, 'names'));
      const next = reduce(
        state,
        VisStateActions.layerTypeChange(state.layers[2], 'point', {fitBounds: true})
      );

      expect(next.layers[2]).toMatchObject({type: 'point', config: {dataId: 'names'}});
      expect(next.layers[2].config.columns.lat.value).toBeNull();
      expect(drainTasksForTesting()).toHaveLength(0);
    });

    test('keeps the column mode in use when an unused mode has columns too', () => {
      const geometry = '"{""type"":""Point"",""coordinates"":[-122,37]}"';
      let state = withDataset(createState(), 'places', `lat,lng,shape\n1,2,${geometry}`);
      state = reduce(
        state,
        VisStateActions.addLayer({
          id: 'places',
          type: 'point',
          config: {dataId: 'places', columns: {lat: 'lat', lng: 'lng'}, isVisible: true}
        })
      );
      const layer = state.layers[2];
      const shape = state.datasets.places.fields[2];
      state = reduce(
        state,
        VisStateActions.layerConfigChange(layer, {
          columnMode: 'geojson',
          columns: layer.assignColumn('geojson', shape)
        })
      );
      state = reduce(state, VisStateActions.layerTypeChange(state.layers[2], 'heatmap'));

      expect(state.layers[2].config.columnMode).toBe('geojson');
      expect(state.layers[2].config.columns.geojson.value).toBe('shape');
    });

    test('uses the Contour palette only when the layer still has its default one', () => {
      const state = createState();
      const toContour = (from: VisState) =>
        reduce(from, VisStateActions.layerTypeChange(from.layers[0], 'contour')).layers[0];

      const contour = toContour(state);
      expect(contour.type).toBe('contour');
      expect(contour.config.visConfig.colorRange).toEqual(
        contour.visConfigSettings.colorRange.defaultValue
      );
      expect(contour.config.visConfig.colorRange).not.toEqual(
        state.layers[0].config.visConfig.colorRange
      );

      const colorRange = {name: 'Mine', type: 'custom', category: 'Custom', colors: ['#010203']};
      const customized = reduce(
        state,
        VisStateActions.layerVisConfigChange(state.layers[0], {colorRange})
      );
      expect(toContour(customized).config.visConfig.colorRange).toEqual(colorRange);
    });

    test('drops Contour threshold labels and keeps color labels when leaving Contour', () => {
      let state = createState();
      state = reduce(state, VisStateActions.layerTypeChange(state.layers[0], 'contour'));
      const {colorRange} = state.layers[0].config.visConfig;
      state = reduce(
        state,
        VisStateActions.layerVisConfigChange(state.layers[0], {
          colorRange: {...colorRange, colorLegends: {'#FF0000': 'High', '5': 'Threshold'}}
        })
      );
      state = reduce(state, VisStateActions.layerTypeChange(state.layers[0], 'point'));

      expect(state.layers[0].config.visConfig.colorRange).toEqual({
        ...colorRange,
        colorLegends: {'#FF0000': 'High'}
      });
    });
  });

  describe('changing layer settings', () => {
    test('computes Jenks breaks again for a palette of another size', () => {
      const rows = [1, 2, 3, 50, 51, 52, 100, 101, 102].map(value => `37,-122,${value}`);
      let state = withDataset(createState(), 'values', ['lat,lng,value', ...rows].join('\n'));
      state = reduce(
        state,
        VisStateActions.addLayer({
          id: 'values',
          type: 'point',
          config: {dataId: 'values', columns: {lat: 'lat', lng: 'lng'}, isVisible: true}
        })
      );
      const layer = () => state.layers[2];
      const setChannel = (config: any) => {
        state = reduce(
          state,
          VisStateActions.layerVisualChannelConfigChange(layer(), config, 'color')
        );
      };
      const setColors = (...colors: string[]) => {
        const colorRange = {name: 'x', type: 'custom', category: 'Custom', colors};
        state = reduce(state, VisStateActions.layerVisConfigChange(layer(), {colorRange}));
      };
      setChannel({colorField: state.datasets.values.fields[2]});
      setChannel({colorScale: 'jenks'});

      setColors('#000000', '#ffffff');
      expect(layer().config.colorDomain).toHaveLength(1);
      setColors('#000000', '#888888', '#ffffff');
      expect(layer().config.colorDomain).toEqual([50, 100]);
    });

    test('edits one image on the map at a time', () => {
      const state = createState();
      const image = (id: string) => new state.layerClasses.bitmap({id, dataId: 'points'});
      let next: VisState = {
        ...state,
        layers: [image('one'), image('two'), state.layers[0]],
        layerData: [{}, {}, {}]
      };
      const editing = () =>
        next.layers
          .slice(0, 2)
          .map(({config: {visConfig}}) =>
            ['editBounds', 'editWarp', 'alignMode'].filter(mode => visConfig[mode])
          );

      next = reduce(next, VisStateActions.layerVisConfigChange(next.layers[0], {editBounds: true}));
      expect(editing()).toEqual([['editBounds'], []]);
      next = reduce(next, VisStateActions.layerVisConfigChange(next.layers[1], {alignMode: true}));
      expect(editing()).toEqual([[], ['alignMode']]);
      next = reduce(next, VisStateActions.layerVisConfigChange(next.layers[0], {opacity: 0.5}));
      expect(editing()).toEqual([[], ['alignMode']]);
    });
  });

  describe('layer order and groups', () => {
    const group = (id: string, layerOrder: VisState['layerOrder']): LayerOrderGroup => ({
      id,
      label: id,
      isVisible: true,
      isIncludedInLegend: true,
      layerOrder
    });
    const grouped = (...layerOrder: VisState['layerOrder']): VisState => ({
      ...createState(),
      layerOrder
    });
    /** Layer order with groups written as `id[layers]`. */
    const order = ({layerOrder}: VisState) =>
      layerOrder.map(entry =>
        typeof entry === 'string' ? entry : `${entry.id}[${entry.layerOrder.join()}]`
      );

    test('moves a whole group past a layer, and a layer past a group', () => {
      const state = grouped('a', group('g', ['b']));

      for (const [originLayerId, destinationLayerId] of [
        ['g', 'a'],
        ['a', 'g']
      ]) {
        const next = reduce(
          state,
          VisStateActions.swapLayerOrderEntries({originLayerId, destinationLayerId})
        );
        expect(order(next)).toEqual(['g[b]', 'a']);
      }
    });

    test('hiding and showing a group keeps its layers on their own map', () => {
      const state: VisState = {
        ...grouped(group('g', ['a']), 'b'),
        splitMaps: [
          {id: 'left', layers: {a: true, b: true}},
          {id: 'right', layers: {a: false, b: true}}
        ]
      };
      const toggle = (from: VisState, isVisible: boolean) =>
        reduce(from, VisStateActions.updateLayerGroup({id: 'g', options: {isVisible}}));

      const hidden = toggle(state, false);
      expect(hidden.layers.map(({config}) => config.isVisible)).toEqual([false, true]);
      const shown = toggle(hidden, true);
      expect(shown.layers.map(({config}) => config.isVisible)).toEqual([true, true]);
      expect(shown.splitMaps).toEqual(state.splitMaps);
    });

    test('puts a layer on top when its destination outside the group is unknown', () => {
      const next = reduce(
        grouped('a', group('g', ['b'])),
        VisStateActions.swapLayerOrderEntries({
          originLayerId: 'b',
          originLayerGroupId: 'g',
          destinationLayerId: 'nope'
        })
      );
      expect(order(next)).toEqual(['b', 'a', 'g[]']);
    });

    describe('deleting a group', () => {
      /** Layers inside `layerOrder` groups, with one polygon filter on `targets`. */
      const withGroupedFilter = (targets: string[], ...layerOrder: VisState['layerOrder']) => {
        const sketch = polygon('area');
        let state = reduce(grouped(...layerOrder), VisStateActions.setFeatures([sketch]));
        for (const id of targets) {
          state = reduce(
            state,
            VisStateActions.setPolygonFilterLayer(
              state.layers.find(layer => layer.id === id) as VisState['layers'][0],
              state.filters[0]?.value ?? sketch
            )
          );
        }
        expect(state.filters.map(({layerId}) => layerId)).toEqual([targets]);
        return state;
      };
      const removeGroup = (state: VisState) =>
        reduce(state, VisStateActions.removeLayerGroup({id: 'g'}));
      const saveAndReload = (state: VisState) => {
        const {schema} = state;
        const saved = JSON.parse(JSON.stringify(schema.getConfigToSave({visState: state})));
        // A config that replaces the map would also drop the datasets loaded here.
        return reduce(
          {...INITIAL_VIS_STATE, datasets: createState().datasets} as VisState,
          receiveMapConfig(schema.parseSavedConfig(saved) as any, {keepExistingConfig: true})
        );
      };

      test('keeps the polygon of a filter on its layer as a sketch that can be saved', () => {
        const next = removeGroup(withGroupedFilter(['a'], group('g', ['a']), 'b'));

        expect(order(next)).toEqual(['b']);
        expect(next.layers.map(({id}) => id)).toEqual(['b']);
        const reloaded = saveAndReload(next);
        expect(reloaded.layers.map(({id}) => id)).toEqual(['b']);
        for (const state of [next, reloaded]) {
          expect(state.filters).toEqual([]);
          expect(state.editor.features).toHaveLength(1);
          expect(state.editor.features[0]).toMatchObject({
            id: 'area',
            geometry: polygon('area').geometry
          });
          expect(getFilterIdInFeature(state.editor.features[0] as any)).toBeFalsy();
        }
      });

      test('keeps a shared filter on the layer outside the group', () => {
        const state = withGroupedFilter(['a', 'b'], group('g', ['a']), 'b');
        expect(filteredRows(state)).toEqual({a: [0, 1], b: [0, 1]});

        const next = removeGroup(state);
        expect(order(next)).toEqual(['b']);
        expect(next.filters.map(({layerId}) => layerId)).toEqual([['b']]);
        expect(filteredRows(next)).toEqual({b: [0, 1]});
        expect(next.editor.features).toEqual([]);
      });

      test('turns a filter on several of its layers into one sketch', () => {
        const next = removeGroup(
          withGroupedFilter(['a', 'b'], group('g', ['a', group('nested', ['b'])]))
        );

        expect(next.layerOrder).toEqual([]);
        expect(next.layers).toEqual([]);
        expect(next.filters).toEqual([]);
        expect(next.editor.features.map(({id}) => id)).toEqual(['area']);
      });

      test('removes only the group when nothing is filtered', () => {
        const state = grouped('b', group('outer', [group('g', ['a'])]));
        const next = removeGroup(state);

        expect(order(next)).toEqual(['b', 'outer[]']);
        expect(next.layers).toEqual([state.layers[1]]);
        expect(next.datasets).toBe(state.datasets);
        expect(next.filters).toBe(state.filters);
        expect(next.editor).toBe(state.editor);
      });
    });

    test.each([
      [
        'moving a layer next to an unknown one',
        VisStateActions.swapLayerOrderEntries({originLayerId: 'a', destinationLayerId: 'nope'})
      ],
      [
        'moving an unknown layer',
        VisStateActions.swapLayerOrderEntries({originLayerId: 'nope', destinationLayerId: 'a'})
      ],
      [
        'moving a layer inside an unknown group',
        VisStateActions.swapLayerOrderEntries({
          originLayerId: 'b',
          destinationLayerId: 'a',
          originLayerGroupId: 'nope',
          destinationLayerGroupId: 'nope'
        })
      ],
      [
        'taking a layer out of an unknown group',
        VisStateActions.removeLayerFromLayerGroup({layerGroupId: 'nope', layerId: 'b'})
      ]
    ])('%s changes nothing', (_case, action) => {
      const state = grouped('a', group('g', ['b']));
      expect(reduce(state, action)).toBe(state);
    });
  });

  describe('charts', () => {
    const chart = (id: string, isConfigActive = false) =>
      createBarChart({
        id,
        dataId: 'points',
        display: {isConfigActive, isJsonEditorActive: isConfigActive}
      });

    test('adding a chart closes the settings of the others', () => {
      let state = reduce(createState(), VisStateActions.addChart(chart('one', true)));
      state = reduce(state, VisStateActions.addChart(chart('two', true)));

      expect(state.charts.map(({id, display}) => [id, display?.isConfigActive])).toEqual([
        ['one', false],
        ['two', true]
      ]);
      expect(state.charts[0].display?.isJsonEditorActive).toBe(false);
    });

    test('ignores a chart without an id and updates for an unknown chart', () => {
      const state = reduce(createState(), VisStateActions.addChart(chart('one')));

      expect(reduce(state, VisStateActions.addChart({...chart('two'), id: ''}))).toBe(state);
      expect(reduce(state, VisStateActions.updateChart('nope', {title: 'New'}))).toBe(state);
    });

    test('moving a layer chart to another layer drops fields that layer does not have', () => {
      let state = withDataset(createState(), 'more', 'lat,lng,time\n37,-122,2024-01-01 00:00:00');
      const layerChart: any = {
        ...createLayerChart('a', LayerChartType.TIME_SERIES, {dataId: 'points'}),
        id: 'chart'
      };
      const field = (name: string) => ({field: {name, type: 'real'}});
      state = reduce(
        state,
        VisStateActions.addChart({...layerChart, xAxis: field('time'), yAxis: field('count')})
      );

      const next = reduce(
        state,
        VisStateActions.updateChart('chart', {layerId: 'c', dataId: 'more'} as any)
      );
      expect(next.charts[0]).toMatchObject({
        layerId: 'c',
        dataId: 'more',
        xAxis: field('time'),
        yAxis: {field: null}
      });
    });

    test('removing a layer removes only its own charts', () => {
      let state = createState();
      for (const layerId of ['a', 'b']) {
        const layerChart = {
          ...createLayerChart(layerId, LayerChartType.BREAKDOWN_BY_CATEGORY),
          id: `chart-${layerId}`
        };
        state = reduce(state, VisStateActions.addChart(layerChart));
      }
      state = reduce(state, VisStateActions.removeLayer('a'));

      expect(state.charts.map(({id}) => id)).toEqual(['chart-b']);
    });
  });

  describe('map interactions', () => {
    test('turning the geocoder off removes its result from the map', () => {
      let state = withDataset(createState(), GEOCODER_DATASET_NAME, 'lat,lng\n37,-122');
      state = reduce(
        state,
        VisStateActions.addLayer({
          ...pointLayer(GEOCODER_LAYER_ID),
          config: {...pointLayer(GEOCODER_LAYER_ID).config, dataId: GEOCODER_DATASET_NAME}
        })
      );
      const {geocoder} = state.interactionConfig;
      const setGeocoder = (config: any) =>
        reduce(state, VisStateActions.interactionConfigChange({...geocoder, ...config}));

      const recolored = setGeocoder({enabled: true, config: {color: [1, 2, 3]}});
      expect(recolored.layers[2].config.color).toEqual([1, 2, 3]);

      const uncolored = setGeocoder({enabled: true, config: {color: null}});
      expect(uncolored.layers[2].config.color).toEqual(GEOCODER_ICON_COLOR);

      const off = setGeocoder({enabled: false});
      expect(Object.keys(off.datasets)).toEqual(['points']);
      expect(off.layers.map(({id}) => id)).toEqual(['a', 'b']);
      expect(off.interactionConfig.geocoder.enabled).toBe(false);
    });

    test('clicks pin and release the coordinate, and an empty click clears the selection', () => {
      const state = createState();
      const {coordinate} = state.interactionConfig;
      const enabled = reduce(
        {...state, mousePos: {mousePosition: [1, 2], coordinate: [3, 4], pinned: null}},
        VisStateActions.interactionConfigChange({...coordinate, enabled: true})
      );

      const pinned = reduce(
        enabled,
        VisStateActions.onLayerClick({picked: true, layer: {props: {idx: 0}}} as any)
      );
      expect(pinned.mousePos.pinned).toMatchObject({mousePosition: [1, 2], coordinate: [3, 4]});
      expect(pinned.clicked).toMatchObject({picked: true});

      const released = reduce(pinned, VisStateActions.onLayerClick(null));
      expect(released.mousePos.pinned).toBeNull();
      expect(released.clicked).toBeNull();
    });

    test('pins WMS feature info on its layer and clears it when nothing was found', () => {
      const state = createState();
      const info = [{name: 'depth', value: '5'}];

      const shown = reduce(state, VisStateActions.wmsFeatureInfo(state.layers[1], info, [3, 4]));
      expect(shown.clicked).toEqual({
        picked: true,
        object: {wmsFeatureInfo: info},
        coordinate: [3, 4],
        layer: {props: {id: 'b', idx: 1}}
      });
      expect(
        reduce(shown, VisStateActions.wmsFeatureInfo(state.layers[1], null)).clicked
      ).toBeNull();
      expect(reduce(shown, VisStateActions.wmsFeatureInfo(null as any, info))).toBe(shown);
    });
  });

  describe('adding, copying and removing layers', () => {
    test('gives every copy of a layer its own label', () => {
      let state = createState();
      state = reduce(state, VisStateActions.duplicateLayer('a'));
      state = reduce(state, VisStateActions.duplicateLayer('a'));

      expect(state.layers.map(({config}) => config.label)).toEqual([
        'a',
        'b',
        'Copy of a',
        'Copy of a 1'
      ]);
      expect(new Set(state.layers.map(({id}) => id)).size).toBe(4);
    });

    test.each([
      ['copying an unknown layer', VisStateActions.duplicateLayer('nope')],
      ['removing an unknown layer', VisStateActions.removeLayer('nope')],
      [
        'adding a layer for an unknown dataset',
        VisStateActions.addLayer({type: 'point', config: {dataId: 'nope'}})
      ]
    ])('%s changes nothing', (_case, action) => {
      const state = createState();
      expect(reduce(state, action)).toBe(state);
    });
  });

  describe('effects that cannot be combined', () => {
    test.each([
      [LIGHT_AND_SHADOW_EFFECT.type, LIGHT_AND_SHADOW_EFFECT.type],
      [DISTANCE_FOG_TYPE, SURFACE_FOG_TYPE],
      [SURFACE_FOG_TYPE, DISTANCE_FOG_TYPE]
    ])('rejects a second effect: %s, then %s', (first, second) => {
      const state = reduce(createState(), VisStateActions.addEffect({type: first}));
      expect(state.effects).toHaveLength(1);

      expect(reduce(state, VisStateActions.addEffect({type: second}))).toBe(state);
    });
  });

  describe('filters', () => {
    test('rejects updates for a filter that does not exist', () => {
      const state = createState();

      expect(reduce(state, VisStateActions.setFilter(3, 'value', [1, 2]))).toBe(state);
      expect(reduce(state, VisStateActions.setFilterPlot(3, {yAxis: null} as any))).toBe(state);
      expect(
        reduce(state, VisStateActions.setFilterAnimationTimeConfig(3, {timezone: 'UTC'}))
      ).toBe(state);
      expect(reduce(state, VisStateActions.applyFilterConfig('nope', {} as any))).toBe(state);
      expect(reduce(state, VisStateActions.createOrUpdateFilter())).toBe(state);
    });

    test('rejects several props whose values do not line up', () => {
      const state = withFilter(createState(), 'count');

      expect(reduce(state, VisStateActions.setFilter(0, ['value', 'enabled'], [[1, 2]]))).toBe(
        state
      );
      expect(reduce(state, VisStateActions.setFilter(0, ['value', 'enabled'], true))).toBe(state);
    });

    test('applies an edited config and skips an unchanged one', () => {
      const state = withFilter(createState(), 'count');
      const [filter] = state.filters;

      expect(reduce(state, VisStateActions.applyFilterConfig(filter.id, {...filter}))).toBe(state);

      const next = reduce(
        state,
        VisStateActions.applyFilterConfig(filter.id, {...filter, value: [2, 3]} as any)
      );
      expect(next.filters[0].id).toBe(filter.id);
      expect(next.filters[0].value).toEqual([2, 3]);
    });

    test('sets the time format of time filters only', () => {
      const config = {timezone: 'America/New_York', timeFormat: 'L'};
      const range = withFilter(createState(), 'count');
      expect(reduce(range, VisStateActions.setFilterAnimationTimeConfig(0, config))).toBe(range);

      const time = withFilter(createState(), 'time');
      expect(time.filters[0].type).toBe(FILTER_TYPES.timeRange);
      const next = reduce(
        time,
        VisStateActions.setFilterAnimationTimeConfig(0, {...config, speed: 5} as any)
      );
      expect(next.filters[0]).toMatchObject(config);
      expect(next.filters[0].speed).toBe(time.filters[0].speed);
    });

    test('creates a filter in one step, then extends it to a second dataset', () => {
      let state = withDataset(createState(), 'more', CSV);
      state = reduce(state, VisStateActions.createOrUpdateFilter('f', 'points', 'count', [1, 2]));
      expect(state.filters).toHaveLength(1);
      expect(state.filters[0]).toMatchObject({id: 'f', dataId: ['points'], value: [1, 2]});

      const both = ['points', 'more'];
      state = reduce(
        state,
        VisStateActions.createOrUpdateFilter('f', both, ['count', 'count'], [2, 3])
      );
      expect(state.filters).toHaveLength(1);
      expect(state.filters[0]).toMatchObject({
        id: 'f',
        dataId: both,
        name: ['count', 'count'],
        value: [2, 3]
      });
    });

    test('sets the animation window of a filter without a timeline', () => {
      const names = withDataset(createState(), 'names', 'name\nx\ny\nx');
      const state = withFilter(names, 'name', 'names');
      const {id, type, value} = state.filters[0];
      expect(type).toBe(FILTER_TYPES.multiSelect);
      const animationWindow = ANIMATION_WINDOW.incremental;

      const next = reduce(state, VisStateActions.setFilterAnimationWindow({id, animationWindow}));
      expect(next.filters[0]).toMatchObject({animationWindow, value});
      expect(next.animationConfig).toBe(state.animationConfig);
      expect(
        reduce(state, VisStateActions.setFilterAnimationWindow({id: 'nope', animationWindow}))
      ).toBe(state);
    });

    test('ignores a filter animation when no filter is open on the timeline', () => {
      const state = withFilter(createState(), 'count');
      const config = {dataId: ['points'], animationWindow: ANIMATION_WINDOW.incremental};

      expect(reduce(state, VisStateActions.setAnimationConfig(config))).toBe(state);
    });

    test('ignores an empty layer animation time config', () => {
      const state = createState();
      expect(reduce(state, VisStateActions.setLayerAnimationTimeConfig(null as any))).toBe(state);
    });
  });

  describe('drawn features', () => {
    test('editing a filter polygon filters the data again', () => {
      const {state, feature} = withPolygonFilter();
      expect(filteredRows(state)).toEqual({a: [0, 1]});

      const selected = reduce(state, VisStateActions.setSelectedFeature(feature));
      const smaller = {...polygon('area', 37.15), properties: {...feature.properties}} as Feature;
      const next = reduce(selected, VisStateActions.setFeatures([smaller]));

      expect(filteredRows(next)).toEqual({a: [0]});
      expect(next.editor.features).toEqual([]);
    });

    test('sets user properties on the matching sketch', () => {
      const state = reduce(
        createState(),
        VisStateActions.setFeatures([polygon('one'), polygon('two')])
      );
      const next = reduce(
        state,
        VisStateActions.setEditorFeatureProperties(polygon('one'), {
          name: 'Park',
          shape: 'overwritten'
        })
      );

      // Properties the editor relies on cannot be overwritten.
      expect(next.editor.features[0].properties).toMatchObject({name: 'Park', shape: 'Polygon'});
      expect(next.editor.features[1]).toBe(state.editor.features[1]);
    });

    test('keeps the selected sketch in step with its properties', () => {
      let state = reduce(createState(), VisStateActions.setFeatures([polygon('one')]));
      state = reduce(state, VisStateActions.setSelectedFeature(polygon('one')));
      const next = reduce(
        state,
        VisStateActions.setEditorFeatureProperties(polygon('one'), {name: 'Park'})
      );

      expect(next.editor.selectedFeature?.properties?.name).toBe('Park');
      expect(next.editor.features[0].properties?.name).toBe('Park');
    });

    test('sets user properties on a filter polygon and keeps it filtering', () => {
      const filtered = withPolygonFilter();
      const state = reduce(filtered.state, VisStateActions.setSelectedFeature(null));
      const next = reduce(
        state,
        VisStateActions.setEditorFeatureProperties(filtered.feature, {name: 'Park'})
      );

      expect(next.filters[0].value.properties).toMatchObject({
        name: 'Park',
        filterId: next.filters[0].id
      });
      expect(filteredRows(next)).toEqual({a: [0, 1]});
      expect(next.editor.features).toEqual([]);
    });

    test('ignores properties for a feature without an id', () => {
      const state = createState();
      const feature = {...polygon('one'), id: undefined} as any;

      expect(reduce(state, VisStateActions.setEditorFeatureProperties(feature, {a: 1}))).toBe(
        state
      );
      expect(reduce(state, VisStateActions.deleteFeature(null as any))).toBe(state);
    });

    test('keeps properties of a selected polygon whose filter is gone', () => {
      const orphan = polygon('one', 38, {filterId: 'gone'});
      const state = reduce(createState(), VisStateActions.setSelectedFeature(orphan));
      const next = reduce(
        state,
        VisStateActions.setEditorFeatureProperties(orphan, {name: 'Park'})
      );

      expect(next.editor.selectedFeature?.properties?.name).toBe('Park');
      expect(next.filters).toEqual([]);
    });

    test('reports when a drawing has no rows to extract', () => {
      const far = polygon('far', 37.05);
      const state = reduce(createState(), VisStateActions.setSelectedFeature(far));
      const next = reduce(state, VisStateActions.extractDataFromFeature({layerId: 'a'}));

      expect(Object.keys(next.datasets)).toEqual(['points']);
      const [task] = drainTasksForTesting();
      expect(succeedTaskInTest(task).payload).toMatchObject({
        type: 'error',
        message: 'No rows found inside the selected drawing'
      });
    });

    test.each([
      ['rasterTile', 'No loaded raster pixels found inside the selected drawing'],
      ['vectorTile', 'No loaded vector tile features found inside the selected drawing']
    ])('explains why nothing was extracted from a %s layer', (type, message) => {
      const state = reduce(createState(), VisStateActions.setSelectedFeature(polygon('area')));
      const extractInsideFeature = () => ({kind: 'geojson', features: [], rowCount: 0});
      const layer: any = {id: 'tiles', type, config: {dataId: 'points'}, extractInsideFeature};
      reduce(
        {...state, layers: [layer]},
        VisStateActions.extractDataFromFeature({layerId: 'tiles'})
      );

      const [task] = drainTasksForTesting();
      expect(succeedTaskInTest(task).payload).toMatchObject({type: 'error', message});
    });

    test('reports a raster clip that failed to download', () => {
      const state = reduce(createState(), VisStateActions.setSelectedFeature(polygon('area')));
      const layer: any = {
        id: 'tiles',
        type: 'rasterTile',
        config: {dataId: 'points'},
        extractInsideFeature: () => ({kind: 'geojson', features: [{}], rowCount: 1}),
        downloadClip: () => Promise.resolve({png: true})
      };
      reduce(
        {...state, layers: [layer]},
        VisStateActions.extractDataFromFeature({layerId: 'tiles'})
      );

      const [task] = drainTasksForTesting();
      expect(errorTaskInTest(task, new Error('no network')).payload).toMatchObject({
        type: 'error',
        message: 'Failed to download raster clip: no network'
      });
    });

    test('deletes a sketch, or the filter of a filter polygon', () => {
      const sketches = reduce(
        createState(),
        VisStateActions.setFeatures([polygon('one'), polygon('two')])
      );
      const next = reduce(sketches, VisStateActions.deleteFeature(polygon('one')));
      expect(next.editor.features.map(({id}) => id)).toEqual(['two']);

      const {state, feature} = withPolygonFilter();
      const unfiltered = reduce(state, VisStateActions.deleteFeature(feature));
      expect(unfiltered.filters).toEqual([]);
      expect(filteredRows(unfiltered)).toEqual({});
    });

    test('turns a polygon back into a sketch when its filter is gone', () => {
      const state = createState();
      const orphan = polygon('one', 38, {filterId: 'gone'});
      const next = reduce(state, VisStateActions.setPolygonFilterLayer(state.layers[0], orphan));

      expect(next.filters).toEqual([]);
      expect(next.editor.features.map(({id}) => id)).toEqual(['one']);
      expect(getFilterIdInFeature(next.editor.features[0] as any)).toBeNull();
      expect(next.editor.selectedFeature).toBe(next.editor.features[0]);
    });
  });

  describe('column statistics', () => {
    const runTask = (task: any): Promise<any> =>
      new Promise((resolve, reject) => {
        task.run(
          (effect: any, onSuccess: any, onError: any) => effect(onSuccess, onError),
          resolve,
          reject
        );
      });

    test('loads statistics for the requested column', async () => {
      const loading = reduce(createState(), VisStateActions.loadColumnStats('points', 'count'));
      const isLoading = (state: VisState) =>
        state.datasets.points.fields.filter(f => f.isLoadingStats).map(f => f.name);
      expect(isLoading(loading)).toEqual(['count']);

      const [task] = drainTasksForTesting();
      const loaded = reduce(loading, await runTask(task));

      expect(isLoading(loaded)).toEqual([]);
      const field = loaded.datasets.points.fields.find(f => f.name === 'count');
      expect(field?.filterProps?.columnStats).toBeTruthy();
    });

    test('does nothing for an unknown dataset or column', () => {
      const state = createState();

      expect(reduce(state, VisStateActions.loadColumnStats('nope', 'count'))).toBe(state);
      expect(reduce(state, VisStateActions.loadColumnStats('points', 'nope'))).toBe(state);
      expect(
        reduce(state, VisStateActions.loadColumnStatsError('points', 'nope', new Error('failed')))
      ).toBe(state);
      expect(drainTasksForTesting()).toHaveLength(0);
    });
  });

  describe('timeline shared by a time filter and layers', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const START = Date.UTC(2024, 0, 1);

    /** A time filter over three days, and trip layers that cover the same days. */
    function withTrips(...ids: string[]) {
      const trips = processGeojson({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [0, 1, 2].map(day => [-122 + day, 37, 0, (START + day * DAY) / 1000])
            }
          }
        ]
      });
      let state = createState();
      state = {...state, datasets: {...state.datasets, trips: createTable('trips', trips)}};
      for (const id of ids) {
        const config = {dataId: 'trips', label: id, columns: {geojson: '_geojson'}};
        state = reduce(
          state,
          VisStateActions.addLayer({id, type: 'trip', config: {...config, isVisible: true}})
        );
      }
      return withFilter(state, 'time');
    }
    const sync = (state: VisState) =>
      reduce(state, VisStateActions.syncTimeFilterWithLayerTimeline(0, true));
    const isSynced = (state: VisState) =>
      (state.filters[0] as TimeRangeFilter).syncedWithLayerTimeline;

    test('stays synced until the last animated layer is hidden', () => {
      const state = sync(withTrips('one', 'two'));
      expect(isSynced(state)).toBe(true);
      expect(state.animationConfig.currentTime).toBe(START + 2 * DAY);
      const hide = (from: VisState, index: number) =>
        reduce(from, VisStateActions.layerConfigChange(from.layers[index], {isVisible: false}));

      const one = hide(state, 2);
      expect(isSynced(one)).toBe(true);
      expect(isSynced(hide(one, 3))).toBe(false);
    });

    test('follows the trips when the column mode changes', () => {
      const paths = [0, 1].map(i => {
        const path = {
          type: 'LineString',
          coordinates: [
            [i, 1, 0, START / 1000],
            [i + 1, 2, 0, START / 1000 + 600]
          ]
        };
        return `"${JSON.stringify(path).replace(/"/g, '""')}",t,${i},${i},2024-02-0${
          i + 1
        } 00:00:00`;
      });
      const csv = ['path,id,lat,lng,time', ...paths].join('\n');
      const config = {
        dataId: 'paths',
        label: 'paths',
        columnMode: 'geojson',
        columns: {geojson: 'path'},
        isVisible: true
      };
      let state = reduce(
        withDataset(INITIAL_VIS_STATE as VisState, 'paths', csv),
        VisStateActions.addLayer({id: 'paths', type: 'trip', config})
      );
      const change = (newConfig: Record<string, unknown>) =>
        reduce(state, VisStateActions.layerConfigChange(state.layers[0], newConfig));
      const pathDomain = [START, START + 600 * 1000];
      const tableDomain = [START + 31 * DAY, START + 32 * DAY];
      expect(state.animationConfig.domain).toEqual(pathDomain);

      const columns = {
        ...state.layers[0].config.columns,
        id: {value: 'id', fieldIdx: 1},
        lat: {value: 'lat', fieldIdx: 2},
        lng: {value: 'lng', fieldIdx: 3},
        timestamp: {value: 'time', fieldIdx: 4}
      };
      state = change({columnMode: 'table', columns});
      expect(state.animationConfig.domain).toEqual(tableDomain);
      state = change({columnMode: 'geojson'});
      expect(state.animationConfig.domain).toEqual(pathDomain);
      expect(state.animationConfig.currentTime).toBe(START);
      state = change({columnMode: 'table'});
      expect(state.animationConfig.domain).toEqual(tableDomain);
    });

    test('cannot sync without a visible animated layer', () => {
      const state = withTrips();
      expect(sync(state)).toBe(state);
    });

    test('follows the chosen end of the filter, at the nearest time step', () => {
      let state = sync(withTrips('one'));
      state = {
        ...state,
        animationConfig: {
          ...state.animationConfig,
          timeSteps: [START, START + DAY, START + 2 * DAY]
        }
      };
      state = reduce(
        state,
        VisStateActions.setFilter(0, 'value', [START + 0.9 * DAY, START + 1.8 * DAY])
      );
      const {id} = state.filters[0];
      const setMode = (from: VisState, mode: SyncTimelineMode) =>
        reduce(from, VisStateActions.setTimeFilterSyncTimelineMode({id, mode}));

      expect(setMode(state, SYNC_TIMELINE_MODES.start).animationConfig.currentTime).toBe(
        START + DAY
      );
      expect(setMode(state, SYNC_TIMELINE_MODES.end).animationConfig.currentTime).toBe(
        START + 2 * DAY
      );
    });

    test('rejects the start mode for a growing window, and an unknown filter', () => {
      const state = withTrips('one');
      const {id} = state.filters[0];
      const mode = SYNC_TIMELINE_MODES.start;
      const growing = reduce(
        state,
        VisStateActions.setFilterAnimationWindow({
          id,
          animationWindow: ANIMATION_WINDOW.incremental
        })
      );

      expect(reduce(growing, VisStateActions.setTimeFilterSyncTimelineMode({id, mode}))).toBe(
        growing
      );
      expect(reduce(state, VisStateActions.setTimeFilterSyncTimelineMode({id: 'nope', mode}))).toBe(
        state
      );
    });
  });

  describe('changing the data behind layers and filters', () => {
    /** Layers and filters over `points`, plus one of each over `more`. */
    function withTwoDatasets() {
      let state = withDataset(createState(), 'more', CSV);
      const layer = pointLayer('c');
      state = reduce(
        state,
        VisStateActions.addLayer({...layer, config: {...layer.config, dataId: 'more'}})
      );
      return withFilter(withFilter(state, 'count'), 'count', 'more');
    }

    test('a refresh with a new first column keeps layers and filters on their columns', () => {
      const state = withTwoDatasets();
      const rows = CSV.split('\n').map((row, i) => `${i ? `r${i}` : 'id'},${row}`);
      const data = processCsvData(rows.join('\n'));
      const next = reduce(state, VisStateActions.refreshDatasetSuccess('points', {data} as any));

      expect(next.layers.map(({id}) => id)).toEqual(['a', 'b', 'c']);
      expect(next.layers.map(({config}) => config.columns.lat)).toEqual([
        expect.objectContaining({value: 'lat', fieldIdx: 1}),
        expect.objectContaining({value: 'lat', fieldIdx: 1}),
        expect.objectContaining({value: 'lat', fieldIdx: 0})
      ]);
      const fieldIdx = Object.fromEntries(next.filters.map(f => [f.dataId[0], f.fieldIdx]));
      expect(fieldIdx).toEqual({points: [3], more: [2]});
      expect(next.datasets.points.metadata.refreshStatus).toBe('idle');
    });

    test('refuses a refresh without a column that a shared filter needs', () => {
      const both = ['points', 'more'];
      let state = withDataset(createState(), 'more', CSV);
      state = reduce(state, VisStateActions.createOrUpdateFilter('f', 'points', 'time'));
      state = reduce(state, VisStateActions.createOrUpdateFilter('f', both, ['time', 'time']));
      const data = processCsvData('lat,lng,count\n1,2,3');
      const next = reduce(state, VisStateActions.refreshDatasetSuccess('more', {data} as any));

      expect(next.datasets.more.metadata.refreshStatus).toBe('error');
      expect(next.datasets.more.metadata.refreshError).toContain('used by this map: time.');
      expect(next.datasets.more.dataContainer.numRows()).toBe(3);
      expect(next.filters).toBe(state.filters);
    });

    test('records why a refresh failed and keeps the rows', () => {
      const state = createState();
      const next = reduce(state, VisStateActions.refreshDatasetError('points', 'offline' as any));

      expect(next.datasets.points.metadata).toMatchObject({
        refreshStatus: 'error',
        refreshError: 'offline'
      });
      expect(next.datasets.points.dataContainer.numRows()).toBe(3);
    });

    test('a renamed column is followed by layers and pinned columns of that dataset only', () => {
      let state = withTwoDatasets();
      state = reduce(state, VisStateActions.pinTableColumn('points', 'lat'));
      state = reduce(state, VisStateActions.pinTableColumn('points', 'count'));
      const next = reduce(state, VisStateActions.renameTableColumn('points', 'lat', 'latitude'));

      expect(next.layers.map(({config}) => config.columns.lat.value)).toEqual([
        'latitude',
        'latitude',
        'lat'
      ]);
      expect(next.datasets.points.pinnedColumns).toEqual(['latitude', 'count']);
      expect(next.layers[2]).toBe(state.layers[2]);
      expect(next.filters[1]).toMatchObject({dataId: ['more'], name: ['count']});
    });

    test('deleting a layer column removes the layer from its polygon filter', () => {
      const csv = CSV.split('\n').map((row, i) => `${row},${i ? '37.1,-122.1' : 'lat2,lng2'}`);
      const layer = pointLayer('b');
      let state = withDataset(createState(), 'points', csv.join('\n'));
      state = reduce(state, VisStateActions.removeLayer('b'));
      state = reduce(
        state,
        VisStateActions.addLayer({
          ...layer,
          config: {...layer.config, columns: {lat: 'lat2', lng: 'lng2'}}
        })
      );
      const sketch = polygon('area');
      state = reduce(state, VisStateActions.setFeatures([sketch]));
      state = reduce(state, VisStateActions.setPolygonFilterLayer(state.layers[0], sketch));
      state = reduce(
        state,
        VisStateActions.setPolygonFilterLayer(state.layers[1], state.filters[0].value)
      );
      expect(filteredRows(state)).toEqual({a: [0, 1], b: [0, 1, 2]});

      const next = reduce(state, VisStateActions.deleteTableColumn('points', 'lat2'));
      expect(next.layers.map(({id}) => id)).toEqual(['a']);
      expect(next.filters.map(({layerId}) => layerId)).toEqual([['a']]);
      expect(filteredRows(next)).toEqual({a: [0, 1]});
    });

    test('a shared filter continues on the dataset that still has its column', () => {
      const both = ['points', 'more'];
      let state = withDataset(createState(), 'more', CSV);
      state = reduce(
        state,
        VisStateActions.createOrUpdateFilter('f', 'points', 'count', undefined)
      );
      state = reduce(
        state,
        VisStateActions.createOrUpdateFilter('f', both, ['count', 'count'], [2, 3])
      );
      const next = reduce(state, VisStateActions.deleteTableColumn('points', 'count'));

      expect(next.filters).toHaveLength(1);
      expect(next.filters[0]).toMatchObject({dataId: ['more'], name: ['count'], value: [2, 3]});
    });

    test('a time plot goes back to a histogram when its other columns are gone', () => {
      const both = ['points', 'more'];
      let state = withDataset(
        createState(),
        'more',
        'id,time\n1,2024-01-01 00:00:00\n2,2024-01-05 00:00:00'
      );
      state = reduce(state, VisStateActions.createOrUpdateFilter('f', 'points', 'time'));
      state = reduce(state, VisStateActions.createOrUpdateFilter('f', both, ['time', 'time']));
      const yAxis = state.datasets.points.fields[2];
      state = reduce(state, VisStateActions.setFilterPlot(0, {yAxis}));
      state = reduce(
        state,
        VisStateActions.setFilterPlot(0, {plotType: {groupBy: {fieldName: 'count'}}} as any)
      );
      expect(state.filters[0]).toMatchObject({
        yAxis: {name: 'count'},
        plotType: {type: PLOT_TYPES.lineChart, groupBy: {fieldName: 'count'}}
      });

      const next = reduce(state, VisStateActions.deleteTableColumn('points', 'time'));
      expect(next.filters[0]).toMatchObject({
        dataId: ['more'],
        yAxis: null,
        plotType: {type: PLOT_TYPES.histogram, groupBy: null}
      });
    });

    test('updates only supported dataset properties with valid values', () => {
      let state = createState();
      state = reduce(state, VisStateActions.updateDatasetProps('points', {metadata: {a: 1}}));
      const next = reduce(
        state,
        VisStateActions.updateDatasetProps('points', {
          label: 'Cities',
          color: 'red',
          id: 'other',
          metadata: {b: 2}
        } as any)
      );

      expect(next.datasets.points).toMatchObject({
        id: 'points',
        label: 'Cities',
        color: [0, 0, 0],
        metadata: {a: 1, b: 2}
      });
    });

    test.each([
      ['refresh result', VisStateActions.refreshDatasetSuccess('nope', {} as any)],
      ['refresh error', VisStateActions.refreshDatasetError('nope', new Error('failed'))],
      ['property update', VisStateActions.updateDatasetProps('nope', {label: 'New'})],
      ['schema update', VisStateActions.updateDataset('nope', {fields: [], rows: []})],
      ['column format', VisStateActions.setColumnDisplayFormat('nope', {count: '.2f'})],
      ['request to show all columns', VisStateActions.showAllTableColumns('nope')],
      [
        'type change of a missing column',
        VisStateActions.changeTableColumnType('points', 'nope', 'string')
      ],
      ['row of the wrong kind', VisStateActions.addToDataset('points', 5 as any)]
    ])('ignores a %s for a dataset that cannot take it', (_case, action) => {
      const state = createState();
      expect(reduce(state, action)).toBe(state);
    });
  });

  describe('data table', () => {
    test('copies the values of a column', () => {
      const state = createState();
      reduce(state, VisStateActions.copyTableColumn('points', 'nope'));
      reduce(state, VisStateActions.copyTableColumn('nope', 'count'));
      expect(copy).not.toHaveBeenCalled();

      reduce(state, VisStateActions.copyTableColumn('points', 'count'));
      expect(copy).toHaveBeenCalledWith('1\n2\n3');
    });

    test('a column format is used by the labels and colors that show the column', () => {
      let state = createState();
      const [lat, , count] = state.datasets.points.fields;
      const setLabel = (index: number, field: typeof count) => {
        const layer = state.layers[index];
        const textLabel = [{...layer.config.textLabel[0], field}];
        state = reduce(state, VisStateActions.layerConfigChange(layer, {textLabel}));
      };
      setLabel(0, count);
      setLabel(1, lat);
      state = reduce(
        state,
        VisStateActions.layerVisualChannelConfigChange(
          state.layers[1],
          {colorField: count} as any,
          'color'
        )
      );
      const next = reduce(
        state,
        VisStateActions.setColumnDisplayFormat('points', {count: '.2f', nope: '.1f'})
      );

      expect(next.datasets.points.fields.map(f => f.displayFormat)).toEqual(
        state.datasets.points.fields.map(f => (f.name === 'count' ? '.2f' : f.displayFormat))
      );
      const label = (index: number) => next.layers[index].config.textLabel[0].field;
      expect(label(0)).toMatchObject({name: 'count', displayFormat: '.2f'});
      expect(label(1)).toBe(state.layers[1].config.textLabel[0].field);
      expect((next.layers[1].config as any).colorField).toMatchObject({displayFormat: '.2f'});
    });
  });

  describe('loading files', () => {
    const file = (name: string) => new File(['a'], name);
    const load = (state: VisState, names: string[], options?: any) =>
      reduce(state, VisStateActions.loadFiles(names.map(file), undefined, options));

    test('another batch for the same Add Data click keeps the files that failed', () => {
      const error = new Error('broken');
      const state: VisState = {
        ...createState(),
        fileLoadingProgress: {
          'bad.csv': {percent: 0, message: '', fileName: 'bad.csv', error},
          'done.csv': {percent: 1, message: 'Done', fileName: 'done.csv', error: null}
        }
      };

      const deferred = load(state, ['next.csv'], {deferAddToMap: true});
      expect(Object.keys(deferred.fileLoadingProgress)).toEqual(['bad.csv', 'next.csv']);
      expect(deferred.fileLoadingProgress['bad.csv'].error).toBe(error);

      const separate = load(state, ['next.csv']);
      expect(Object.keys(separate.fileLoadingProgress)).toEqual(['next.csv']);
    });

    test('ignores an empty drop and results of a canceled load', () => {
      const state = createState();
      expect(load(state, [])).toBe(state);

      const loading = load(state, ['one.csv']);
      const canceled = reduce(loading, VisStateActions.clearStagedLoadedFiles());
      const {loadId} = loading.fileLoading as any;
      expect(
        reduce(canceled, VisStateActions.loadFileStepSuccess({fileName: 'one.csv', fileCache: []}))
      ).toBe(canceled);
      expect(
        reduce(
          canceled,
          VisStateActions.expandZipArchiveSuccess({
            loadId,
            archiveName: 'one.zip',
            expansion: {kind: 'files', datasets: [file('a.csv')], companions: []} as any
          })
        )
      ).toBe(canceled);
    });

    describe('results that arrive after the load was canceled', () => {
      const deferred = {deferAddToMap: true};
      const content = (fileName: string) => ({fileName, header: [], data: [fileName]});
      const cached = (label: string) => [{info: {id: label, label}, data: {fields: [], rows: []}}];
      const labels = (state: VisState) =>
        state.fileLoading && state.fileLoading.fileCache.map(item => item.info.label);
      const nextTask = () => {
        const tasks = drainTasksForTesting();
        expect(tasks).toHaveLength(1);
        return tasks[0];
      };
      const expectIgnored = (state: VisState, action: unknown) => {
        expect(reduce(state, action) === state).toBe(true);
        expect(drainTasksForTesting()).toHaveLength(0);
      };

      beforeEach(() => {
        drainTasksForTesting();
      });

      // The action each step of reading `name` ends with, and the error it can end with.
      const readSlowly = (name: string) => {
        const loading = load(createState(), [name], deferred);
        const gen = {next: () => Promise.resolve()};
        const error = new Error('broken');

        const loadTask = nextTask();
        const batch = succeedTaskInTest(loadTask, gen);
        reduce(loading, batch);
        const batchTask = nextTask();
        const process = succeedTaskInTest(batchTask, {value: undefined, done: true});
        process.payload.content = content(name);
        reduce(loading, process);
        const processTask = nextTask();
        return {
          loading,
          results: {
            batch,
            process,
            step: succeedTaskInTest(processTask, cached(`stale ${name}`)),
            'load error': errorTaskInTest(loadTask, error),
            'batch error': errorTaskInTest(batchTask, error),
            'process error': errorTaskInTest(processTask, error)
          }
        };
      };

      const cancelThenLoad = (loading: VisState, name: string) => {
        const canceled = reduce(loading, VisStateActions.clearStagedLoadedFiles());
        const current = reduce(
          canceled,
          VisStateActions.loadFiles([file(name)], undefined, deferred)
        );
        drainTasksForTesting();
        return current;
      };

      test.each(['right.csv', 'wrong.csv'])('do not change a new load of %s', name => {
        const {loading, results} = readSlowly('wrong.csv');
        const current = cancelThenLoad(loading, name);

        Object.values(results).forEach(action => {
          expectIgnored(current, action);
        });
      });

      test('the new load finishes with its own file', () => {
        const {loading, results} = readSlowly('wrong.csv');
        let state = cancelThenLoad(loading, 'right.csv');
        const {loadId} = state.fileLoading as any;

        state = reduce(state, results.step);
        expect(labels(state)).toEqual([]);
        state = reduce(
          state,
          VisStateActions.loadFileStepSuccess({
            fileName: 'right.csv',
            fileCache: cached('right.csv') as any,
            loadId
          })
        );
        state = reduce(state, succeedTaskInTest(nextTask(), undefined));
        const finish = succeedTaskInTest(nextTask(), undefined);
        expect(finish).toMatchObject({loadId, result: [{info: {id: 'right.csv'}}]});
      });

      test('do nothing when no other load started', () => {
        const {loading, results} = readSlowly('wrong.csv');
        const canceled = reduce(loading, VisStateActions.clearStagedLoadedFiles());

        Object.values(results).forEach(action => {
          expectIgnored(canceled, action);
        });
      });

      test('a single shapefile from a zip is ignored too', () => {
        const loading = load(createState(), ['places.zip'], deferred);
        const expand = succeedTaskInTest(nextTask(), {
          kind: 'shapefile',
          shapefile: file('places.shp'),
          companions: []
        });
        reduce(loading, expand);
        const loadTask = nextTask();
        const current = cancelThenLoad(loading, 'places.zip');

        const batch = succeedTaskInTest(loadTask, {next: () => Promise.resolve()});
        expectIgnored(current, batch);
        expectIgnored(current, errorTaskInTest(loadTask, new Error('broken')));
      });

      test('files appended to a deferred load keep the result that was in flight', () => {
        const {loading, results} = readSlowly('one.csv');
        const appended = reduce(
          loading,
          VisStateActions.loadFiles([file('two.csv')], undefined, deferred)
        );

        const next = reduce(appended, results.step);
        expect(labels(next)).toEqual(['stale one.csv']);
        expect(Array.from((next.fileLoading as any).filesToLoad)).toHaveLength(1);
        expect(next.fileLoadingProgress['one.csv'].message).toBe('Done');
      });

      test('an action without a load id still applies to the current load', () => {
        const current = load(createState(), ['one.csv'], deferred);
        drainTasksForTesting();

        const stepped = reduce(
          current,
          VisStateActions.loadFileStepSuccess({
            fileName: 'one.csv',
            fileCache: cached('one.csv') as any
          })
        );
        expect(labels(stepped)).toEqual(['one.csv']);

        const processing = reduce(
          current,
          VisStateActions.processFileContent({content: content('one.csv'), fileCache: []})
        );
        expect(processing.fileLoadingProgress['one.csv'].message).toBe('processing...');

        const error = new Error('broken');
        const failed = reduce(current, VisStateActions.loadFilesErr('one.csv', error));
        expect(failed.fileLoadingProgress['one.csv'].error).toBe(error);
      });
    });

    test.each([
      ['reading', VisStateActions.nextFileBatch],
      ['processing', VisStateActions.processFileContent]
    ])('shows an error on the file when %s it fails', (step, createAction: any) => {
      const loading = load(createState(), ['one.csv']);
      drainTasksForTesting();
      const payload =
        step === 'reading'
          ? {fileName: 'one.csv', gen: {next: () => Promise.resolve()}, onFinish: jest.fn()}
          : {content: {fileName: 'one.csv'}, fileCache: []};
      const running = reduce(loading, createAction(payload));
      const [task] = drainTasksForTesting();

      const error = new Error('broken');
      const next = reduce(running, errorTaskInTest(task, error));
      expect(next.fileLoadingProgress['one.csv'].error).toBe(error);
    });

    describe('Arrow files shown while they load', () => {
      const {useArrowProgressiveLoading} = getApplicationConfig();
      beforeEach(() => initApplicationConfig({useArrowProgressiveLoading: true}));
      afterEach(() => initApplicationConfig({useArrowProgressiveLoading}));

      const batch = (fileName: string, options?: any) => {
        const loading = load(createState(), [fileName], options);
        drainTasksForTesting();
        const accumulated = {fileName, data: [1]};
        const gen = {next: () => Promise.resolve()};
        reduce(
          loading,
          VisStateActions.nextFileBatch({
            gen,
            fileName,
            accumulated,
            onFinish: jest.fn(),
            ...(options ? {options} : {})
          } as any)
        );
        return drainTasksForTesting();
      };

      test('adds the batches read so far to the map', () => {
        const cache = [{data: {fields: [], rows: []}, info: {id: 'one'}}];
        const options = {centerMap: false};
        const [showTask] = batch('one.arrow', options);

        expect(succeedTaskInTest(showTask, cache)).toMatchObject({result: cache, options});
        const error = new Error('broken');
        expect(errorTaskInTest(showTask, error)).toMatchObject({fileName: 'one.arrow', error});
      });

      test('waits for the whole file for other formats and for deferred files', () => {
        expect(batch('one.arrow')).toHaveLength(2);
        expect(batch('one.csv')).toHaveLength(1);
        expect(batch('one.arrow', {deferAddToMap: true})).toHaveLength(1);
      });
    });

    test('passes the options of a load on to every batch', () => {
      const options = {deferAddToMap: true};
      const loading = load(createState(), ['one.csv'], options);
      const [loadTask] = drainTasksForTesting();
      const gen = {next: () => Promise.resolve()};
      const first = succeedTaskInTest(loadTask, gen);
      expect(first.payload).toMatchObject({fileName: 'one.csv', options});

      reduce(loading, first);
      const [batchTask] = drainTasksForTesting();
      const value = {fileName: 'one.csv', data: [1], progress: {percent: 0.5}};
      const second = succeedTaskInTest(batchTask, {value, done: false});
      expect(second.payload).toMatchObject({accumulated: value, options});

      reduce(loading, second);
      const [lastTask] = drainTasksForTesting();
      const finished = succeedTaskInTest(lastTask, {value: undefined, done: true});
      expect(finished.payload.content).toEqual(value);
    });

    test('unpacks only the file types that the loaders can read', () => {
      const loaders = [{extensions: ['.CSV', 'csv', 'zip']}, {}, {extensions: ['gpx', '']}];
      load({...createState(), loaders} as any, ['data.zip']);
      const [task] = drainTasksForTesting();

      expect(task.payload.extensions).toEqual(['csv', 'gpx']);
    });

    test('tracks a remote dataset without an id by its URL', () => {
      const source = 'https://example.com/data.csv';
      const state = reduce(
        createState(),
        VisStateActions.updateVisData(
          {info: {type: DatasetType.EXTERNALLY_HOSTED}, metadata: {source}, data: null} as any,
          {}
        )
      );
      expect(state.loadingProgress).toEqual({[source]: 0});
    });
  });

  test('counts the filtered items of each deck.gl layer', () => {
    const state = createState();
    const change = (from: VisState, id: string, count: number) =>
      reduce(from, VisStateActions.layerFilteredItemsChange(from.layers[0], {id, count}));

    const next = change(change(state, 'a-fill', 2), 'a-stroke', 1);
    expect(next.layers[0].filteredItemCount).toEqual({'a-fill': 2, 'a-stroke': 1});

    // The same count does not trigger another render.
    expect(change(next, 'a-fill', 2)).toBe(next);
    expect(
      reduce(next, VisStateActions.layerFilteredItemsChange(undefined as any, {id: 'x', count: 1}))
    ).toBe(next);
  });
});
