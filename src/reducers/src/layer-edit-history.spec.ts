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
  addLayer,
  layerConfigChange,
  layerVisConfigChange,
  receiveMapConfig,
  redoLayerEdit,
  reorderLayer,
  swapLayerOrderEntries,
  replaceDataInMap,
  undoLayerEdit,
  updateDatasetProps,
  updateMap,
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
