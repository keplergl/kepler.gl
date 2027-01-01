// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {KeplerGlLayers} from '@kepler.gl/layers';
import {drainTasksForTesting, errorTaskInTest, succeedTaskInTest} from '@kepler.gl/tasks';
import {KeplerTable} from '@kepler.gl/table';
import type {RGBColor} from '@kepler.gl/types';
import {
  exportMapToHTML,
  getApplicationConfig,
  getMapJSON,
  initApplicationConfig
} from '@kepler.gl/utils';
import {
  addFilter,
  addToDataset,
  addLayer,
  applyFilterConfig,
  createOrUpdateFilter,
  layerColorUIChange,
  layerConfigChange,
  layerTextLabelChange,
  layerToggleVisibility,
  layerVisConfigChange,
  layerVisualChannelConfigChange,
  mapConfigChange,
  mapStyleChange,
  receiveMapConfig,
  redoLayerEdit,
  removeFilter,
  removeFromDataset,
  reorderLayer,
  swapLayerOrderEntries,
  replaceDataInMap,
  set3dBuildingColor,
  setBackgroundColor,
  setFilter,
  toggleSplitMap,
  undoLayerEdit,
  updateDatasetProps,
  updateDatasetRows,
  updateLayerBlending,
  updateMap,
  updateOverlayBlending,
  updateTableColor,
  wrapTo
} from '@kepler.gl/actions';
import rootReducer from './root';
import core from './core';
import {groupLayerEdit} from './layer-edit-history';

function mapState() {
  const initial = core(undefined, {type: 'init'});
  const layer = new KeplerGlLayers.PointLayer({id: 'points', label: 'Points', dataId: 'places'});
  layer.updateLayerVisConfig({opacity: 0.8});
  return {
    ...initial,
    visState: {...initial.visState, layers: [layer], layerOrder: [layer.id], layerData: [{}]}
  };
}

test('undo and redo a completed drag on the addressed map after a viewport change', () => {
  let state = {first: mapState(), second: mapState()};
  const dispatch = (id: string, action: Parameters<ReturnType<typeof wrapTo>>[0]) => {
    state = rootReducer(state, wrapTo(id, action)) as typeof state;
  };
  const first = state.first.visState.layers[0];
  const second = state.second.visState.layers[0];
  dispatch('second', layerVisConfigChange(second, {opacity: 0.7}));
  for (const opacity of [0.65, 0.5, 0.3]) {
    dispatch('first', groupLayerEdit(layerVisConfigChange(first, {opacity}), {pointer: 'drag-1'}));
  }
  dispatch('first', updateMap({longitude: 42}));
  dispatch('first', undoLayerEdit());
  expect(first.config.visConfig.opacity).toBe(0.8);
  expect(second.config.visConfig.opacity).toBe(0.7);
  dispatch('first', updateMap({longitude: 64}));
  dispatch('first', redoLayerEdit());
  expect(first.config.visConfig.opacity).toBe(0.3);
  expect(state.first.mapState.longitude).toBe(64);
  dispatch('first', undoLayerEdit());
  dispatch('first', layerConfigChange(first, {label: 'Stations'}));
  dispatch('first', redoLayerEdit());
  expect(first.config.visConfig.opacity).toBe(0.8);
  expect(first.config.label).toBe('Stations');
});

test('restores layer color values and each completed rename independently', () => {
  let state = mapState();
  const layer = state.visState.layers[0];
  const original = [...layer.config.color];
  state = core(state, layerConfigChange(layer, {color: [1, 2, 3]}));
  state = core(state, groupLayerEdit(layerConfigChange(layer, {label: 'C'}), {rename: 'rename'}));
  state = core(
    state,
    groupLayerEdit(layerConfigChange(layer, {label: 'Cities'}), {rename: 'rename'})
  );
  state = core(
    state,
    groupLayerEdit(layerConfigChange(layer, {label: 'Towns'}), {rename: 'next-rename'})
  );
  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Cities');
  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Points');
  state = core(state, undoLayerEdit());
  expect(layer.config.color).toEqual(original);
  core(state, redoLayerEdit());
  expect(layer.config.color).toEqual([1, 2, 3]);
});

test('JSON and HTML exports save the current layer label and omit undo and redo history', async () => {
  let state = mapState();
  const layer = state.visState.layers[0];
  const dataset = new KeplerTable({info: {id: 'places', label: 'Places'}, color: [0, 0, 0]});
  const fields = ['lat', 'lng'].map(name => ({name, type: 'real'}));
  await dataset.importData({data: {fields, rows: [[40, -70]]}});
  state.visState.datasets = {[dataset.id]: dataset};
  layer.updateLayerConfig({
    columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
  });

  for (const label of ['Past layer name', 'Published layer name', 'Future layer name']) {
    state = core(state, layerConfigChange(layer, {label}));
  }
  state = core(state, undoLayerEdit());

  const config = getMapJSON(state, {hasData: false});
  const map = getMapJSON(state, {hasData: true});
  for (const output of [JSON.stringify(config), JSON.stringify(map), exportMapToHTML(map)]) {
    expect(output).toContain('Published layer name');
    expect(output).not.toContain('layerEditHistory');
    expect(output).not.toContain('Past layer name');
    expect(output).not.toContain('Future layer name');
  }

  state = core(state, redoLayerEdit());
  expect(layer.config.label).toBe('Future layer name');
  state = core(state, undoLayerEdit());
  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Past layer name');
});

test('undo and redo affect layer properties across reorders and group changes', () => {
  let state = core(mapState(), addLayer(undefined, 'places'));
  const second = state.visState.layers[1].id;
  const layer = state.visState.layers[0];
  state = core(state, layerConfigChange(layer, {label: 'Stations'}));
  const swapped = [...state.visState.layerOrder].reverse();
  state = core(state, swapLayerOrderEntries({originLayerId: second, destinationLayerId: layer.id}));
  expect(state.visState.layerOrder).toEqual(swapped);
  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Points');
  expect(state.visState.layerOrder).toEqual(swapped);
  state = core(state, redoLayerEdit());
  expect(layer.config.label).toBe('Stations');
  const order = [
    {
      id: 'group',
      label: 'Group',
      isVisible: true,
      isIncludedInLegend: true,
      layerOrder: ['points', second]
    }
  ];
  state = core(state, reorderLayer(order));
  state = core(state, undoLayerEdit());
  expect(state.visState.layerOrder).toEqual(order);
  expect(layer.config.label).toBe('Points');
  state = core(state, redoLayerEdit());
  expect(state.visState.layerOrder).toEqual(order);
  expect(layer.config.label).toBe('Stations');
  state = core(state, addLayer(undefined, 'places'));
  const withNewLayer = state.visState.layerOrder;
  state = core(state, undoLayerEdit());
  expect(state.visState.layerOrder).toEqual(withNewLayer);
  expect(layer.config.label).toBe('Points');
});

test('only a changed order clears redo, and reordering adds no undo step', () => {
  let state = core(mapState(), addLayer(undefined, 'places'));
  const layer = state.visState.layers[0];
  state = core(state, layerConfigChange(layer, {label: 'Stations'}));
  state = core(state, undoLayerEdit());
  state = core(state, reorderLayer([...state.visState.layerOrder]));
  state = core(state, redoLayerEdit());
  expect(layer.config.label).toBe('Stations');

  state = core(state, undoLayerEdit());
  const order = [...state.visState.layerOrder].reverse();
  state = core(state, reorderLayer(order));
  state = core(state, redoLayerEdit());
  expect(layer.config.label).toBe('Points');
  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Points');
  expect(state.visState.layerOrder).toEqual(order);
});

test('a no-op preserves redo and loading another configuration clears it', () => {
  let state = mapState();
  const layer = state.visState.layers[0];
  state = core(state, layerVisConfigChange(layer, {opacity: 0.3}));
  state = core(state, undoLayerEdit());
  state = core(state, layerVisConfigChange(layer, {opacity: 0.8}));
  state = core(state, redoLayerEdit());
  expect(layer.config.visConfig.opacity).toBe(0.3);
  state = core(state, undoLayerEdit());
  state = core(state, receiveMapConfig({visState: {}}, {keepExistingConfig: true}));
  core(state, redoLayerEdit());
  expect(layer.config.visConfig.opacity).toBe(0.8);
});

test.each([
  ['dataset color picker', updateTableColor],
  ['dataset properties', (id: string, color: RGBColor) => updateDatasetProps(id, {color})]
] as const)('%s clears redo only when the dataset color changes', (_source, changeColor) => {
  const dataset = new KeplerTable({info: {id: 'places', label: 'Places'}, color: [1, 2, 3]});
  let state = mapState();
  state.visState.datasets = {[dataset.id]: dataset};
  const layer = state.visState.layers[0];
  state = core(state, layerConfigChange(layer, {label: 'Stations'}));
  state = core(state, layerVisConfigChange(layer, {opacity: 0.3}));
  state = core(state, undoLayerEdit());

  state = core(state, changeColor(dataset.id, [1, 2, 3]));
  state = core(state, redoLayerEdit());
  expect(layer.config.visConfig.opacity).toBe(0.3);
  state = core(state, undoLayerEdit());

  state = core(state, changeColor(dataset.id, [4, 5, 6]));
  expect(state.visState.layerEditHistory?.future).toHaveLength(0);
  state = core(state, redoLayerEdit());
  expect(layer.config.visConfig.opacity).toBe(0.8);
  expect(state.visState.datasets[dataset.id].color).toEqual([4, 5, 6]);

  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Points');
  expect(state.visState.datasets[dataset.id].color).toEqual([4, 5, 6]);
});

describe('edits made while replacing a dataset', () => {
  beforeEach(() => {
    drainTasksForTesting();
  });
  afterEach(() => {
    drainTasksForTesting();
  });

  test('a failed replacement leaves existing layers and pending map configuration untouched', async () => {
    const info = {id: 'places', label: 'Places'};
    const data = {fields: ['lat', 'lng'].map(name => ({name, type: 'real'})), rows: [[40, -70]]};
    const original = new KeplerTable({info, color: [1, 2, 3]});
    await original.importData({data});

    let state = mapState();
    state.visState.datasets = {[info.id]: original};
    state = core(
      state,
      layerConfigChange(state.visState.layers[0], {
        columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
      })
    );
    state = core(
      state,
      receiveMapConfig(
        {
          visState: {
            layers: [
              {
                id: 'pending-points',
                type: 'point',
                config: {
                  dataId: 'not-loaded',
                  label: 'Pending points',
                  columns: {lat: 'lat', lng: 'lng'}
                }
              }
            ]
          }
        },
        {keepExistingConfig: true}
      )
    );
    expect(state.visState.layerToBeMerged.map(layer => layer.id)).toEqual(['pending-points']);

    state = core(
      state,
      replaceDataInMap({datasetToReplaceId: info.id, datasetToUse: {info, data}})
    );
    const [task] = drainTasksForTesting();
    const before = state.visState;
    const failed = core(state, errorTaskInTest(task, new Error('replacement failed'))).visState;

    expect(failed.datasets).toBe(before.datasets);
    expect(failed.layers).toBe(before.layers);
    expect(failed.layerData).toBe(before.layerData);
    expect(failed.layerToBeMerged).toBe(before.layerToBeMerged);
    expect(failed.layerOrder).toBe(before.layerOrder);
    expect(failed.pendingDatasetReplacements?.[info.id]).toBeUndefined();
    expect(failed.loadingIndicatorValue).toBe(0);
  });

  test.each(['committed', 'failed', 'superseded'])('%s replacement', async outcome => {
    const id = 'places';
    const info = {id, label: 'Places'};
    const fields = ['lat', 'lng'].map(name => ({name, type: 'real'}));
    const data = {fields, rows: [[40, -70]]};
    const newData = {fields, rows: [[41, -71]]};
    const original = new KeplerTable({info, color: [1, 2, 3]});
    const replacement = new KeplerTable({info, color: [1, 2, 3]});
    await original.importData({data});
    await replacement.importData({data: newData});
    let state = mapState();
    const layer = state.visState.layers[0];
    layer.updateLayerConfig({
      columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
    });
    state.visState.datasets = {[id]: original};
    const request = replaceDataInMap({datasetToReplaceId: id, datasetToUse: {info, data: newData}});
    state = core(state, request);
    const [task] = drainTasksForTesting();
    if (outcome === 'superseded') state = core(state, request);

    state = core(state, layerConfigChange(layer, {label: 'Stations'}));
    state = core(state, layerVisConfigChange(layer, {opacity: 0.3}));
    state = core(state, undoLayerEdit());
    const completion =
      outcome === 'failed'
        ? errorTaskInTest(task, new Error('replacement failed'))
        : succeedTaskInTest(task, replacement);
    state = core(state, completion);

    const committed = outcome === 'committed';
    expect(state.visState.datasets[id]).toBe(committed ? replacement : original);
    const currentLayer = state.visState.layers.find(item => item.id === layer.id);
    expect(currentLayer?.config.label).toBe('Stations');
    state = core(state, redoLayerEdit());
    expect(currentLayer?.config.visConfig.opacity).toBe(committed ? 0.8 : 0.3);
    state = core(state, undoLayerEdit());
    state = core(state, undoLayerEdit());
    expect(currentLayer?.config.label).toBe(committed ? 'Stations' : 'Points');
  });
});

test('disabling history bypasses undo and redo and starts fresh when re-enabled', () => {
  const previous = getApplicationConfig().enableUndoRedo;
  try {
    expect(previous).toBe(true);
    let state = mapState();
    const layer = state.visState.layers[0];
    state = core(state, layerConfigChange(layer, {label: 'Stations'}));
    state = core(state, layerVisConfigChange(layer, {opacity: 0.3}));
    state = core(state, undoLayerEdit());
    initApplicationConfig({enableUndoRedo: false});
    state = core(state, redoLayerEdit());
    expect(layer.config.visConfig.opacity).toBe(0.8);
    state = core(state, undoLayerEdit());
    expect(layer.config.label).toBe('Stations');
    state = core(state, layerConfigChange(layer, {label: 'Towns'}));
    expect(state.visState.layerEditHistory).toBeUndefined();

    initApplicationConfig({enableUndoRedo: true});
    state = core(state, undoLayerEdit());
    expect(layer.config.label).toBe('Towns');
    state = core(state, layerConfigChange(layer, {label: 'Cities'}));
    core(state, undoLayerEdit());
    expect(layer.config.label).toBe('Towns');
  } finally {
    initApplicationConfig({enableUndoRedo: previous});
  }
});

async function mapStateWithData() {
  const state = mapState();
  const layer = state.visState.layers[0];
  const dataset = new KeplerTable({info: {id: 'places', label: 'Places'}, color: [0, 0, 0]});
  const fields = [
    {name: 'lat', type: 'real'},
    {name: 'lng', type: 'real'},
    {name: 'size', type: 'real'},
    {name: 'kind', type: 'string'}
  ];
  await dataset.importData({
    data: {
      fields,
      rows: [
        [40, -70, 1, 'a'],
        [41, -71, 5, 'b'],
        [42, -72, 9, 'c']
      ]
    }
  });
  state.visState.datasets = {[dataset.id]: dataset};
  layer.updateLayerConfig({
    columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
  });
  return state;
}

type MapInstance = ReturnType<typeof mapState>;

test.each<
  [string, (state: MapInstance) => Parameters<typeof core>[1], (state: MapInstance) => unknown]
>([
  [
    'radius',
    s => layerVisConfigChange(s.visState.layers[0], {radius: 42}),
    s => s.visState.layers[0].config.visConfig.radius
  ],
  [
    'several properties at once',
    s => layerVisConfigChange(s.visState.layers[0], {stroked: true, filled: false}),
    s => {
      const {stroked, filled} = s.visState.layers[0].config.visConfig;
      return {stroked, filled};
    }
  ],
  [
    'a reversed palette',
    s =>
      layerColorUIChange(s.visState.layers[0], 'colorRange', {colorRangeConfig: {reversed: true}}),
    s => s.visState.layers[0].config.visConfig.colorRange.colors
  ],
  [
    'layer visibility',
    () => layerToggleVisibility('points', false),
    s => s.visState.layers[0].config.isVisible
  ],
  [
    'text label field',
    s =>
      layerTextLabelChange(s.visState.layers[0], 0, 'field', s.visState.datasets.places.fields[3]),
    s => s.visState.layers[0].config.textLabel[0].field?.name
  ],
  ['layer blending', () => updateLayerBlending('additive'), s => s.visState.layerBlending],
  ['overlay blending', () => updateOverlayBlending('screen'), s => s.visState.overlayBlending],
  ['background color', () => setBackgroundColor([1, 2, 3]), s => s.mapStyle.backgroundColor],
  [
    'base map layer groups',
    s => mapConfigChange({visibleLayerGroups: {...s.mapStyle.visibleLayerGroups, label: false}}),
    s => s.mapStyle.visibleLayerGroups
  ]
])('undoes and redoes %s', async (_name, change, read) => {
  let state = await mapStateWithData();
  const before = read(state);
  state = core(state, change(state));
  const after = read(state);
  expect(after).not.toEqual(before);
  state = core(state, undoLayerEdit());
  expect(read(state)).toEqual(before);
  state = core(state, redoLayerEdit());
  expect(read(state)).toEqual(after);
});

test('undoes a field change together with its scale and domain', async () => {
  let state = await mapStateWithData();
  const layer = state.visState.layers[0];
  const channel = () => {
    const {colorField, colorScale, colorDomain} = layer.config;
    return {field: colorField?.name, colorScale, colorDomain};
  };
  const [, , size, kind] = state.visState.datasets.places.fields;
  const initial = channel();
  state = core(state, layerVisualChannelConfigChange(layer, {colorField: size} as any, 'color'));
  const numeric = channel();
  state = core(state, layerVisualChannelConfigChange(layer, {colorField: kind} as any, 'color'));
  const categorical = channel();
  expect(categorical).toEqual({
    field: 'kind',
    colorScale: 'ordinal',
    colorDomain: ['a', 'b', 'c']
  });
  state = core(state, undoLayerEdit());
  expect(channel()).toEqual(numeric);
  expect(layer.config.colorField).toBe(size);
  state = core(state, undoLayerEdit());
  expect(channel()).toEqual(initial);
  state = core(state, redoLayerEdit());
  state = core(state, redoLayerEdit());
  expect(channel()).toEqual(categorical);
});

test('switching to a custom scale drops older palette edits and keeps the label edit', async () => {
  let state = await mapStateWithData();
  const layer = state.visState.layers[0];
  const [, , size] = state.visState.datasets.places.fields;
  state = core(state, layerConfigChange(layer, {label: 'Stations'}));
  state = core(state, layerVisualChannelConfigChange(layer, {colorField: size} as any, 'color'));
  state = core(state, layerVisConfigChange(layer, {radius: 42}));
  state = core(
    state,
    layerVisualChannelConfigChange(layer, {colorScale: 'custom'} as any, 'color')
  );
  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Points');
  expect(layer.config.colorScale).toBe('custom');
  expect(layer.config.visConfig.radius).toBe(42);
});

test('a color domain reported by an aggregation layer keeps redo available', () => {
  let state = mapState();
  const layer = state.visState.layers[0];
  state = core(state, layerVisConfigChange(layer, {radius: 42}));
  state = core(state, undoLayerEdit());
  state = core(state, layerConfigChange(layer, {colorDomain: [0, 9], aggregatedBins: {}} as any));
  core(state, redoLayerEdit());
  expect(layer.config.visConfig.radius).toBe(42);
});

test('visibility changes are not recorded while the map is split', () => {
  let state = mapState();
  const layer = state.visState.layers[0];
  state = core(state, layerConfigChange(layer, {label: 'Stations'}));
  state = core(state, toggleSplitMap(0));
  expect(state.visState.splitMaps).toHaveLength(2);
  state = core(state, layerToggleVisibility(layer.id, false));
  state = core(state, undoLayerEdit());
  expect(layer.config.isVisible).toBe(false);
  expect(layer.config.label).toBe('Points');
});

test('undo filters the data again and follows the filter when its position changes', async () => {
  let state = await mapStateWithData();
  const layer = state.visState.layers[0];
  const count = () => state.visState.datasets.places.filteredIndex.length;
  state = core(state, layerConfigChange(layer, {label: 'Stations'}));
  state = core(state, addFilter('places'));
  state = core(state, addFilter('places'));
  state = core(state, setFilter(1, 'name', 'kind'));
  const {id} = state.visState.filters[1];
  const value = () => state.visState.filters.find(filter => filter.id === id)?.value;
  state = core(state, setFilter(1, 'value', ['a']));
  expect(count()).toBe(1);
  state = core(state, setFilter(1, 'value', ['a', 'b']));
  expect(count()).toBe(2);
  state = core(state, removeFilter(0));
  state = core(state, undoLayerEdit());
  expect(value()).toEqual(['a']);
  expect(count()).toBe(1);
  state = core(state, redoLayerEdit());
  expect(value()).toEqual(['a', 'b']);
  expect(count()).toBe(2);

  state = core(state, removeFilter(0));
  state = core(state, undoLayerEdit());
  expect(layer.config.label).toBe('Points');
});

test('undoing a base map switch restores the layer groups the new style lacks', () => {
  let state = mapState();
  const group = (slug: string) => ({slug, filter: () => true, defaultVisibility: true});
  const style = (id: string, slugs: string[]) => ({
    id,
    label: id,
    url: '',
    icon: '',
    style: {version: 8, sources: {}, layers: []},
    layerGroups: slugs.map(group)
  });
  state.mapStyle = {
    ...state.mapStyle,
    styleType: 'streets',
    visibleLayerGroups: {label: true, road: true},
    mapStyles: {
      streets: style('streets', ['label', 'road']),
      plain: style('plain', ['road'])
    } as any
  };
  state = core(state, mapConfigChange({visibleLayerGroups: {label: false, road: true}}));
  state = core(state, mapStyleChange('plain'));
  expect(state.mapStyle.visibleLayerGroups).toEqual({road: true});
  state = core(state, undoLayerEdit());
  expect(state.mapStyle.styleType).toBe('streets');
  expect(state.mapStyle.visibleLayerGroups).toEqual({label: false, road: true});
  state = core(state, undoLayerEdit());
  expect(state.mapStyle.visibleLayerGroups).toEqual({label: true, road: true});
  state = core(state, redoLayerEdit());
  state = core(state, redoLayerEdit());
  expect(state.mapStyle.styleType).toBe('plain');
  expect(state.mapStyle.visibleLayerGroups).toEqual({road: true});
});

test('undoing the first 3D building color lets the color follow the base map again', () => {
  let state = mapState();
  const original = state.mapStyle.threeDBuildingColor;
  state = core(state, set3dBuildingColor([1, 2, 3]));
  state = core(state, undoLayerEdit());
  expect(state.mapStyle.threeDBuildingColor).toEqual(original);
  expect(state.mapStyle.custom3DBuildingColor).toBe(false);
  state = core(state, redoLayerEdit());
  expect(state.mapStyle.threeDBuildingColor).toEqual([1, 2, 3]);
  expect(state.mapStyle.custom3DBuildingColor).toBe(true);
});

test('typing a legend label is one undo step', () => {
  let state = mapState();
  const layer = state.visState.layers[0];
  const {colorRange} = layer.config.visConfig;
  for (const label of ['L', 'Lo', 'Low']) {
    const edit = layerVisConfigChange(layer, {
      colorRange: {...colorRange, colorLegends: {[colorRange.colors[0]]: label}}
    });
    state = core(state, groupLayerEdit(edit, {rename: 'legend-focus'}));
  }
  core(state, undoLayerEdit());
  expect(layer.config.visConfig.colorRange).toEqual(colorRange);
});

test('undo and redo keep palette settings in step with the colors', () => {
  let state = mapState();
  const layer = state.visState.layers[0];
  const read = () => {
    const {steps, reversed} = layer.config.colorUI.colorRange.colorRangeConfig;
    return {steps, reversed, colors: layer.config.visConfig.colorRange.colors};
  };
  const change = (colorRangeConfig: {steps?: number; reversed?: boolean}) => {
    state = core(state, layerColorUIChange(layer, 'colorRange', {colorRangeConfig}));
    return read();
  };
  const initial = read();
  const reversed = change({reversed: true});
  const shorter = change({steps: 4});
  expect(shorter.colors).toHaveLength(4);
  state = core(state, undoLayerEdit());
  expect(read()).toEqual(reversed);
  state = core(state, undoLayerEdit());
  expect(read()).toEqual(initial);
  state = core(state, redoLayerEdit());
  expect(read()).toEqual(reversed);
  state = core(state, redoLayerEdit());
  expect(read()).toEqual(shorter);
  state = core(state, undoLayerEdit());
  state = core(state, undoLayerEdit());
  expect(change({reversed: true})).toEqual(reversed);
});

test('undoing a base map switch restores overlay blending and the edit before it', () => {
  let state = mapState();
  const style = (id: string, colorMode: string) => ({
    id,
    label: id,
    url: '',
    icon: '',
    colorMode,
    style: {version: 8, sources: {}, layers: []},
    layerGroups: []
  });
  state.visState.overlayBlending = 'screen';
  state.mapStyle = {
    ...state.mapStyle,
    styleType: 'night',
    mapStyles: {night: style('night', 'DARK'), day: style('day', 'LIGHT')} as any
  };
  state = core(state, updateOverlayBlending('darken'));
  state = core(state, mapStyleChange('day'));
  state = core(state, undoLayerEdit());
  expect(state.mapStyle.styleType).toBe('night');
  expect(state.visState.overlayBlending).toBe('darken');
  state = core(state, undoLayerEdit());
  expect(state.visState.overlayBlending).toBe('screen');
});

test.each(['applyFilterConfig', 'createOrUpdateFilter'])(
  '%s drops older steps of its filter and keeps the other steps',
  async source => {
    let state = await mapStateWithData();
    const layer = state.visState.layers[0];
    state = core(state, layerConfigChange(layer, {label: 'Stations'}));
    state = core(state, addFilter('places'));
    state = core(state, setFilter(0, 'name', 'size'));
    state = core(state, setFilter(0, 'value', [2, 6]));
    const [filter] = state.visState.filters;
    state = core(
      state,
      source === 'applyFilterConfig'
        ? applyFilterConfig(filter.id, {...filter, value: [3, 6]} as any)
        : createOrUpdateFilter(filter.id, 'places', 'size', [3, 6])
    );
    expect(state.visState.filters[0].value).toEqual([3, 6]);
    state = core(state, undoLayerEdit());
    expect(state.visState.filters[0].value).toEqual([3, 6]);
    expect(layer.config.label).toBe('Points');
  }
);

test.each(['color', 'size'])(
  'undo and redo restore the aggregation of a hexbin %s field',
  async channel => {
    let state = await mapStateWithData();
    const layer = new KeplerGlLayers.HexagonLayer({id: 'bins', label: 'Bins', dataId: 'places'});
    layer.updateLayerConfig({columns: state.visState.layers[0].config.columns});
    state.visState.layers = [layer];
    state.visState.layerOrder = [layer.id];
    const [lat, , size] = state.visState.datasets.places.fields;
    const aggregation = `${channel}Aggregation`;
    const read = () => [layer.config[`${channel}Field`]?.name, layer.config.visConfig[aggregation]];
    const pickField = (field: typeof size) =>
      layerVisualChannelConfigChange(layer, {[`${channel}Field`]: field} as any, channel);

    const steps = [read()];
    for (const edit of [
      () => pickField(size),
      () => layerVisConfigChange(layer, {[aggregation]: 'count'}),
      () => pickField(lat)
    ]) {
      state = core(state, edit());
      steps.push(read());
    }
    expect(steps[2]).toEqual(['size', 'count']);
    for (const expected of steps.slice(0, -1).reverse()) {
      state = core(state, undoLayerEdit());
      expect(read()).toEqual(expected);
    }
    for (const expected of steps.slice(1)) {
      state = core(state, redoLayerEdit());
      expect(read()).toEqual(expected);
    }
  }
);

describe('value edits', () => {
  const kinds = (state: any) => {
    const {dataContainer, filteredIndex} = state.visState.datasets.places;
    return {
      values: dataContainer.flattenData().map((row: unknown[]) => row[3]),
      visible: [...filteredIndex]
    };
  };
  async function filteredState() {
    let state = await mapStateWithData();
    state = core(state, addFilter('places'));
    state = core(state, setFilter(0, 'name', 'kind'));
    return core(state, setFilter(0, 'value', ['a']));
  }

  test('undo and redo restore the value and filter the row again', async () => {
    let state = await filteredState();
    const before = kinds(state);
    expect(before).toEqual({values: ['a', 'b', 'c'], visible: [0]});
    state = core(state, updateDatasetRows('places', {index: 1, values: {kind: 'a'}}));
    const after = kinds(state);
    expect(after).toEqual({values: ['a', 'a', 'c'], visible: [0, 1]});
    state = core(state, undoLayerEdit());
    expect(kinds(state)).toEqual(before);
    state = core(state, redoLayerEdit());
    expect(kinds(state)).toEqual(after);
  });

  test('filters offer the new values and keep their selection', async () => {
    let state = await filteredState();
    state = core(state, addFilter('places'));
    state = core(state, setFilter(1, 'name', 'size'));
    const selection = state.visState.filters[1].value;
    const filters = () => state.visState.filters.map(({domain, value}: any) => ({domain, value}));
    const before = filters();
    state = core(state, updateDatasetRows('places', {index: 1, values: {kind: 'new', size: 500}}));
    const [kind, size] = filters();
    expect(kind).toEqual({domain: ['a', 'c', 'new'], value: ['a']});
    expect(size.domain[1]).toBe(500);
    expect(size.value).toEqual(selection);
    state = core(state, undoLayerEdit());
    expect(filters()).toEqual(before);
  });

  test.each([
    ['the full range', [1, 9], [1, 9]],
    ['a lower part', [1, 3], [1, 5]]
  ])(
    'lowering the highest value keeps a selection of %s inside the domain',
    async (_, value, domain) => {
      let state = await mapStateWithData();
      state = core(state, addFilter('places'));
      state = core(state, setFilter(0, 'name', 'size'));
      state = core(state, setFilter(0, 'value', value));
      const before = state.visState.filters[0];
      expect(before.domain).toEqual([1, 9]);

      state = core(state, updateDatasetRows('places', {index: 2, values: {size: 2}}));
      expect(state.visState.filters[0]).toMatchObject({domain, value});
      state = core(state, undoLayerEdit());
      expect(state.visState.filters[0]).toMatchObject({domain: before.domain, value});
    }
  );

  test.each([7, -1, 0.5])('an update of row %s is rejected and adds no undo step', async index => {
    let state = await filteredState();
    const {layerEditHistory, datasets} = state.visState;
    state = core(state, updateDatasetRows('places', {index, values: {kind: 'a'}}));
    expect(state.visState.layerEditHistory).toBe(layerEditHistory);
    expect(state.visState.datasets).toBe(datasets);
  });

  test.each([
    ['deleting rows', () => removeFromDataset('places', 0)],
    ['upserting rows', () => addToDataset('places', [[40, -70, 1, 'z']], {upsertBy: 'kind'})]
  ])('%s drops value edits and keeps the other edits', async (_name, change) => {
    let state = await filteredState();
    state = core(state, updateDatasetRows('places', {index: 1, values: {kind: 'x'}}));
    state = core(state, change());
    const {values} = kinds(state);
    state = core(state, undoLayerEdit());
    expect(kinds(state).values).toEqual(values);
    expect(state.visState.filters[0].value).not.toEqual(['a']);
  });

  test('appending rows keeps value edits', async () => {
    let state = await filteredState();
    state = core(state, updateDatasetRows('places', {index: 1, values: {kind: 'x'}}));
    state = core(state, addToDataset('places', [[40, -70, 1, 'z']]));
    state = core(state, undoLayerEdit());
    expect(kinds(state).values).toEqual(['a', 'b', 'c', 'z']);
  });
});
