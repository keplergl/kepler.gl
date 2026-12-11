// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  ActionTypes,
  layerConfigChange,
  layerVisConfigChange,
  reorderLayer
} from '@kepler.gl/actions';
import {getApplicationConfig} from '@kepler.gl/utils';
import type {VisState} from '@kepler.gl/schemas';
import type {LayerOrder} from '@kepler.gl/types';
import cloneDeep from 'es-toolkit/compat/cloneDeep';
import isEqual from 'es-toolkit/compat/isEqual';
import type {AnyAction} from 'redux';
import type {KeplerGlState} from './core';

type Layer = VisState['layers'][number];
const tracked = {
  [ActionTypes.LAYER_CONFIG_CHANGE]: {
    patch: 'newConfig',
    properties: new Set(['label', 'color']),
    read: (layer: Layer): Record<string, unknown> => layer.config,
    apply: layerConfigChange
  },
  [ActionTypes.LAYER_VIS_CONFIG_CHANGE]: {
    patch: 'newVisConfig',
    properties: new Set([
      'strokeColor',
      'targetColor',
      'opacity',
      'strokeOpacity',
      'sourceOpacity',
      'targetOpacity'
    ]),
    read: (layer: Layer) => layer.config.visConfig,
    apply: layerVisConfigChange
  }
};

type LayerEditSnapshot =
  | {order: LayerOrder}
  | {layerId: string; type: keyof typeof tracked; patch: Record<string, unknown>};
type Entry = {before: LayerEditSnapshot; after: LayerEditSnapshot; group?: string};
type LayerEditHistory = {past: Entry[]; future: Entry[]};
type HistoryVisState = VisState & {layerEditHistory?: LayerEditHistory};

const limit = 50;
const emptyHistory: LayerEditHistory = {past: [], future: []};

function isTrackedLayerAction(type: string): type is keyof typeof tracked {
  return Object.prototype.hasOwnProperty.call(tracked, type);
}

// Only the map's bound UI actions pass through here; embedder dispatches stay independent.
export function groupLayerEdit<T extends AnyAction>(
  action: T,
  groups: {pointer?: string; rename?: string}
): T {
  if ((!groups.pointer && !groups.rename) || !isTrackedLayerAction(action.type)) return action;
  const group = action.newConfig?.label !== undefined ? groups.rename : groups.pointer;
  return group ? {...action, meta: {...action.meta, layerEditGroup: group}} : action;
}

export function canApplyLayerEdit(visState: VisState, direction: 'undo' | 'redo'): boolean {
  const state: HistoryVisState = visState;
  const stack = direction === 'undo' ? 'past' : 'future';
  return Boolean(state.layerEditHistory?.[stack].length);
}

function snapshot(state: VisState, action: AnyAction): LayerEditSnapshot | undefined {
  if (
    action.type === ActionTypes.REORDER_LAYER ||
    action.type === ActionTypes.SWAP_LAYER_ORDER_ENTRIES
  ) {
    return {order: cloneDeep(state.layerOrder)};
  }
  const {type} = action;
  if (!isTrackedLayerAction(type)) return;
  const edit = tracked[type];
  const keys = Object.keys(action[edit.patch] ?? {});
  if (keys.length !== 1 || !edit.properties.has(keys[0])) return;
  const [property] = keys;
  const layer = state.layers.find(item => item.id === action.oldLayer?.id);
  if (!layer) return;
  return {layerId: layer.id, type, patch: {[property]: cloneDeep(edit.read(layer)[property])}};
}

function restoreAction(state: VisState, saved: LayerEditSnapshot) {
  if ('order' in saved) return reorderLayer(cloneDeep(saved.order));
  const layer = state.layers.find(item => item.id === saved.layerId);
  if (!layer) return;
  return tracked[saved.type].apply(layer, cloneDeep(saved.patch));
}

function setHistory(state: KeplerGlState, layerEditHistory: LayerEditHistory) {
  return {...state, visState: {...state.visState, layerEditHistory}};
}

function didCommitReplacement(action: AnyAction, previous: VisState, next: VisState): boolean {
  if (action.type !== ActionTypes.CREATE_NEW_DATASET_SUCCESS || !action.payload.replacement) {
    return false;
  }
  const [target] = action.payload.results;
  // A committed replacement installs a fresh table, even when it reuses the dataset ID.
  return (
    target?.status === 'fulfilled' &&
    previous.datasets[target.value.id] !== next.datasets[target.value.id]
  );
}

const resetActions = new Set<string>([
  ActionTypes.RECEIVE_MAP_CONFIG,
  ActionTypes.RESET_MAP_CONFIG,
  ActionTypes.ADD_DATA_TO_MAP,
  ActionTypes.REPLACE_DATA_IN_MAP,
  ActionTypes.CONFIRM_REPLACE_DATASET,
  ActionTypes.REMOVE_DATASET,
  ActionTypes.REFRESH_DATASET_SUCCESS,
  ActionTypes.UPDATE_DATASET,
  ActionTypes.UPDATE_VIS_DATA,
  ActionTypes.RENAME_TABLE_COLUMN,
  ActionTypes.DELETE_TABLE_COLUMN,
  ActionTypes.CHANGE_TABLE_COLUMN_TYPE,
  ActionTypes.APPLY_LAYER_CONFIG,
  ActionTypes.LAYER_TYPE_CHANGE
]);

// Untracked authoring operations start a new branch after an undo. Navigation,
// selection, playback, panel state and asynchronous progress leave redo available.
const otherEdits = new Set<string>([
  ActionTypes.ADD_FILTER,
  ActionTypes.SET_FILTER,
  ActionTypes.REMOVE_FILTER,
  ActionTypes.APPLY_FILTER_CONFIG,
  ActionTypes.CREATE_OR_UPDATE_FILTER,
  ActionTypes.LAYER_TOGGLE_VISIBILITY,
  ActionTypes.TOGGLE_LAYER_FOR_MAP,
  ActionTypes.LAYER_VISUAL_CHANNEL_CHANGE,
  ActionTypes.LAYER_TEXT_LABEL_CHANGE,
  ActionTypes.INTERACTION_CONFIG_CHANGE,
  ActionTypes.MAP_STYLE_CHANGE,
  ActionTypes.MAP_CONFIG_CHANGE,
  ActionTypes.SET_BACKGROUND_COLOR,
  ActionTypes.SET_3D_BUILDING_COLOR,
  ActionTypes.ADD_ANNOTATION,
  ActionTypes.REMOVE_ANNOTATION,
  ActionTypes.UPDATE_ANNOTATION,
  ActionTypes.DUPLICATE_ANNOTATION,
  ActionTypes.SET_CAMERA_BOOKMARKS,
  ActionTypes.SET_CAMERA_TOUR,
  ActionTypes.ADD_CHART,
  ActionTypes.UPDATE_CHART,
  ActionTypes.REMOVE_CHART,
  ActionTypes.ADD_EFFECT,
  ActionTypes.UPDATE_EFFECT,
  ActionTypes.REMOVE_EFFECT,
  ActionTypes.REORDER_EFFECT,
  ActionTypes.SET_FEATURES,
  ActionTypes.DELETE_FEATURE,
  ActionTypes.SET_EDITOR_FEATURE_PROPERTIES,
  ActionTypes.SET_MAP_INFO,
  ActionTypes.UPDATE_LAYER_BLENDING,
  ActionTypes.UPDATE_OVERLAY_BLENDING
]);

// The public core reducer accepts partial preload state and embedder-defined slices.
type InstanceReducer = (state: any, action: any) => any;

export function withLayerEditHistory(reduce: InstanceReducer): InstanceReducer {
  return (state, action) => {
    if (!getApplicationConfig().enableLayerEditHistory) {
      const next = reduce(state, action);
      if (!next.visState?.layerEditHistory) return next;
      // Discard history recorded before the host disabled the feature.
      const {layerEditHistory: _history, ...visState} = next.visState;
      return {...next, visState};
    }
    if (!state?.visState) return reduce(state, action);
    const vis: HistoryVisState = state.visState;
    const history = vis.layerEditHistory ?? emptyHistory;
    const redo = action.type === ActionTypes.REDO_LAYER_EDIT;
    if (redo || action.type === ActionTypes.UNDO_LAYER_EDIT) {
      const source = redo ? history.future : history.past;
      const entry = source.at(-1);
      if (!entry) return state;
      const restore = restoreAction(vis, redo ? entry.after : entry.before);
      // An embedder or an untracked compound edit may have changed this target.
      if (!restore || !isEqual(snapshot(vis, restore), redo ? entry.before : entry.after)) {
        return setHistory(state, emptyHistory);
      }
      return setHistory(
        reduce(state, restore),
        redo
          ? {past: [...history.past, entry], future: source.slice(0, -1)}
          : {past: source.slice(0, -1), future: [...history.future, entry]}
      );
    }

    // Layer instances are mutable. Read the value before the real updater runs.
    const before = snapshot(vis, action);
    const next: KeplerGlState = reduce(state, action);
    if (before) {
      const after = snapshot(next.visState, action);
      if (!after || isEqual(before, after)) return next;
      const last = history.past.at(-1);
      const group: string | undefined = action.meta?.layerEditGroup;
      const merge = group && group === last?.group && isEqual(before, last.after);
      const past = merge ? history.past.slice(0, -1) : history.past.slice(1 - limit);
      const start = merge ? last.before : before;
      if (!isEqual(start, after)) past.push({before: start, after, group});
      return setHistory(next, {past, future: []});
    }
    if (next === state || (!history.past.length && !history.future.length)) return next;
    if (resetActions.has(action.type) || didCommitReplacement(action, vis, next.visState)) {
      return setHistory(next, emptyHistory);
    }
    // An older order could reintroduce a removed group or hide a newly added layer.
    // Independent property edits still apply to layers that survived.
    if (vis.layerOrder !== next.visState.layerOrder) {
      const ids = new Set(next.visState.layers.map(layer => layer.id));
      return setHistory(next, {
        past: history.past.filter(({before}) => 'layerId' in before && ids.has(before.layerId)),
        future: []
      });
    }
    if (!history.future.length) return next;
    const changedDatasetColor =
      (action.type === ActionTypes.UPDATE_TABLE_COLOR ||
        action.type === ActionTypes.UPDATE_DATASET_PROPS) &&
      !isEqual(vis.datasets[action.dataId]?.color, next.visState.datasets[action.dataId]?.color);
    const changedLayer =
      action.type === ActionTypes.LAYER_VIS_CONFIG_CHANGE ||
      (action.type === ActionTypes.LAYER_CONFIG_CHANGE &&
        Object.keys(action.newConfig).some(key => key !== 'isConfigActive'));
    if (changedLayer || changedDatasetColor || otherEdits.has(action.type)) {
      return setHistory(next, {past: history.past, future: []});
    }
    return next;
  };
}
