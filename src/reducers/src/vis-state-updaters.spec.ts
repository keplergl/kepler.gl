// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {VisStateActions} from '@kepler.gl/actions';
import {
  DISTANCE_FOG_TYPE,
  FILTER_TYPES,
  LIGHT_AND_SHADOW_EFFECT,
  SURFACE_FOG_TYPE
} from '@kepler.gl/constants';
import {processCsvData} from '@kepler.gl/processors';
import type {VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import {drainTasksForTesting} from '@kepler.gl/tasks';
import type {Feature} from '@kepler.gl/types';
import {getFilterIdInFeature} from '@kepler.gl/utils';

import visStateReducer from './vis-state';
import {serializeLayer} from './vis-state-merger';
import {INITIAL_VIS_STATE} from './vis-state-updaters';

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

/** Two point layers over one dataset. `b` is drawn above `a`. */
function createState(): VisState {
  const data = processCsvData(CSV);
  if (!data) throw new Error('Expected parsed CSV');
  const table = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]}).updateSchema(data);
  return ['a', 'b'].reduce((state, id) => reduce(state, VisStateActions.addLayer(pointLayer(id))), {
    ...INITIAL_VIS_STATE,
    datasets: {points: table}
  } as VisState);
}

function withFilter(state: VisState, field: string): VisState {
  const added = reduce(state, VisStateActions.addFilter('points'));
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
