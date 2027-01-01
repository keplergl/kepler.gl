// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  ActionTypes,
  layerColorUIChange,
  layerConfigChange,
  layerVisConfigChange,
  layerVisualChannelConfigChange,
  mapConfigChange,
  mapStyleChange,
  set3dBuildingColor,
  setBackgroundColor,
  setFilter,
  updateDatasetRows,
  updateLayerBlending,
  updateOverlayBlending
} from '@kepler.gl/actions';
import type {VisStateActions} from '@kepler.gl/actions';
import {toArray} from '@kepler.gl/common-utils';
import {FILTER_TYPES, SCALE_TYPES} from '@kepler.gl/constants';
import {getApplicationConfig} from '@kepler.gl/utils';
import type {VisState} from '@kepler.gl/schemas';
import cloneDeep from 'es-toolkit/compat/cloneDeep';
import isEqual from 'es-toolkit/compat/isEqual';
import type {AnyAction} from 'redux';
import type {KeplerGlState} from './core';

type Layer = VisState['layers'][number];
type DatasetRowUpdate = VisStateActions.DatasetRowUpdate;
type Values = Record<string, any>;
type EditKind = 'config' | 'visConfig' | 'channel' | 'filter' | 'visState' | 'mapStyle' | 'cells';
// What an edit changed. `id` is the layer, filter or dataset, and `keys` are its properties.
// A channel edit has the channel name as its only key. Cell edits use `cellKey`.
type Edit = {kind: EditKind; id?: string; keys: string[]};
// State that an edit changes along with its own value.
type SideEffects = {
  // Palette settings by color range property.
  palettes?: Record<string, Values>;
  mapStyle?: Values;
  overlayBlending?: VisState['overlayBlending'];
};
type Entry = {
  edit: Edit;
  before: Values;
  after: Values;
  sideEffects: {before: SideEffects; after: SideEffects};
  group?: string;
};
type LayerEditHistory = {past: Entry[]; future: Entry[]};
type HistoryVisState = VisState & {layerEditHistory?: LayerEditHistory};

const limit = 50;
const emptyHistory: LayerEditHistory = {past: [], future: []};

const configKeys = new Set(['label', 'color', 'isVisible']);

// Properties the user sets directly. Values that layers write back themselves, playback
// frames and on-map editing modes must stay out of this list.
const visConfigKeys = new Set([
  'strokeColor',
  'targetColor',
  'colorRange',
  'strokeColorRange',
  'opacity',
  'strokeOpacity',
  'sourceOpacity',
  'targetOpacity',
  'radius',
  'fixedRadius',
  'radiusRange',
  'clusterRadius',
  'thickness',
  'sizeRange',
  'sizeScale',
  'stroked',
  'filled',
  'outline',
  'enable3d',
  'wireframe',
  'fixedHeight',
  'heightRange',
  'elevationScale',
  'enableElevationZoomFactor',
  'coverage',
  'coverageRange',
  'worldUnitSize',
  'percentile',
  'elevationPercentile',
  'colorAggregation',
  'sizeAggregation',
  'intensity',
  'weight',
  'trailLength',
  'fadeTrail'
]);

const filterTypes = new Set<unknown>([
  FILTER_TYPES.range,
  FILTER_TYPES.select,
  FILTER_TYPES.multiSelect
]);

// Custom scales keep their breaks in the palette editor as well as in the layer.
const customScales = new Set<unknown>([SCALE_TYPES.custom, SCALE_TYPES.customOrdinal]);

function trackedKeys(patch: Values | undefined, allowed: Set<string>): string[] | undefined {
  const keys = Object.keys(patch ?? {}).sort();
  return keys.length && keys.every(key => allowed.has(key)) ? keys : undefined;
}

function layerEdit(kind: EditKind, action: AnyAction, keys?: string[]): Edit | undefined {
  return keys && action.oldLayer ? {kind, id: action.oldLayer.id, keys} : undefined;
}

const cellKey = (index: number, field: string) => `${index}:${field}`;
const parseCellKey = (key: string) => {
  const separator = key.indexOf(':');
  return {index: Number(key.slice(0, separator)), field: key.slice(separator + 1)};
};

const mapStyleEdit = (...keys: string[]): Edit => ({kind: 'mapStyle', keys});

// Per-map visibility lives in splitMaps, which a global toggle cannot restore.
const canTrackVisibility = (state: KeplerGlState) => !state.visState.splitMaps?.length;

const trackedActions: Record<
  string,
  (action: AnyAction, state: KeplerGlState) => Edit | undefined
> = {
  [ActionTypes.LAYER_CONFIG_CHANGE]: (action, state) => {
    const keys = trackedKeys(action.newConfig, configKeys);
    if (keys?.includes('isVisible') && !canTrackVisibility(state)) return;
    return layerEdit('config', action, keys);
  },
  [ActionTypes.LAYER_TOGGLE_VISIBILITY]: (action, state) =>
    canTrackVisibility(state)
      ? {kind: 'config', id: action.layerId, keys: ['isVisible']}
      : undefined,
  [ActionTypes.LAYER_TEXT_LABEL_CHANGE]: action => layerEdit('config', action, ['textLabel']),
  [ActionTypes.LAYER_VIS_CONFIG_CHANGE]: action =>
    layerEdit('visConfig', action, trackedKeys(action.newVisConfig, visConfigKeys)),
  // Reversing a palette or changing its steps writes the color range through the palette UI.
  [ActionTypes.LAYER_COLOR_UI_CHANGE]: action =>
    layerEdit('visConfig', action, visConfigKeys.has(action.prop) ? [action.prop] : undefined),
  [ActionTypes.LAYER_VISUAL_CHANNEL_CHANGE]: action =>
    layerEdit('channel', action, [action.channel]),
  [ActionTypes.SET_FILTER]: (action, state) => {
    const filter = state.visState.filters[action.idx];
    return filter && action.prop === 'value' && filterTypes.has(filter.type)
      ? {kind: 'filter', id: filter.id, keys: ['value']}
      : undefined;
  },
  [ActionTypes.UPDATE_DATASET_ROWS]: action => ({
    kind: 'cells',
    id: action.dataId,
    keys: toArray(action.updates as DatasetRowUpdate | DatasetRowUpdate[])
      .flatMap(({index, values}) => Object.keys(values).map(field => cellKey(index, field)))
      .sort()
  }),
  [ActionTypes.UPDATE_LAYER_BLENDING]: () => ({kind: 'visState', keys: ['layerBlending']}),
  [ActionTypes.UPDATE_OVERLAY_BLENDING]: () => ({kind: 'visState', keys: ['overlayBlending']}),
  [ActionTypes.MAP_STYLE_CHANGE]: () => mapStyleEdit('styleType'),
  [ActionTypes.MAP_CONFIG_CHANGE]: action => {
    const keys = trackedKeys(action.payload, new Set(['visibleLayerGroups', 'topLayerGroups']));
    return keys && mapStyleEdit(...keys);
  },
  [ActionTypes.SET_BACKGROUND_COLOR]: () => mapStyleEdit('backgroundColor'),
  [ActionTypes.SET_3D_BUILDING_COLOR]: () => mapStyleEdit('threeDBuildingColor')
};

// Switching the base map drops layer groups the new style lacks, and picking a building
// color stops it from following the style.
const paletteSettings = ['type', 'steps', 'reversed', 'colorBlindSafe'];
const mapStyleSideEffects: Record<string, string[]> = {
  styleType: ['visibleLayerGroups', 'backgroundColor'],
  threeDBuildingColor: ['custom3DBuildingColor']
};

// Keeps absent properties as undefined, so that undo can unset an optional property.
const pick = (source: Values, keys: string[]): Values =>
  Object.fromEntries(keys.map(key => [key, source[key]]));

const findLayer = (state: KeplerGlState, id?: string): Layer | undefined =>
  state.visState.layers.find(layer => layer.id === id);

function readChannel(layer: Layer, name: string): Values | undefined {
  const channel = layer.visualChannels[name];
  const config: Values = layer.config;
  if (!channel || (channel.scale && customScales.has(config[channel.scale]))) return;
  const field = config[channel.field];
  return {
    config: {
      // The updater looks the field up in the dataset by name.
      [channel.field]: field ? {name: field.name} : null,
      ...pick(config, channel.scale ? [channel.scale] : [])
    },
    visConfig: pick(
      layer.config.visConfig,
      [channel.range, channel.aggregation].filter((key): key is string => Boolean(key))
    )
  };
}

function readCells(dataset: VisState['datasets'][string], keys: string[]): Values | undefined {
  const values: Values = {};
  for (const key of keys) {
    const {index, field} = parseCellKey(key);
    const columnIndex = dataset.getColumnFieldIdx(field);
    if (columnIndex < 0 || !Number.isInteger(index) || index < 0 || index >= dataset.length) return;
    values[key] = dataset.dataContainer.valueAt(index, columnIndex) ?? null;
  }
  return values;
}

function readEdit(state: KeplerGlState, {kind, id, keys}: Edit): Values | undefined {
  if (kind === 'cells') {
    const dataset = id && state.visState.datasets[id];
    return dataset ? readCells(dataset, keys) : undefined;
  }
  let source: Values | undefined;
  if (kind === 'visState') source = state.visState;
  else if (kind === 'mapStyle') source = state.mapStyle;
  else if (kind === 'filter') source = state.visState.filters.find(filter => filter.id === id);
  else {
    const layer = findLayer(state, id);
    if (layer && kind === 'channel') return cloneDeep(readChannel(layer, keys[0]));
    source = kind === 'config' ? layer?.config : layer?.config.visConfig;
  }
  return source && cloneDeep(pick(source, keys));
}

function readSideEffects(state: KeplerGlState, {kind, id, keys}: Edit): SideEffects {
  if (kind === 'mapStyle' && mapStyleSideEffects[keys[0]]) {
    return {
      mapStyle: cloneDeep(pick(state.mapStyle, mapStyleSideEffects[keys[0]])),
      // A switch between light and dark styles picks a matching overlay blending.
      ...(keys[0] === 'styleType' ? {overlayBlending: state.visState.overlayBlending} : {})
    };
  }
  if (kind !== 'visConfig') return {};
  const config = findLayer(state, id)?.config;
  const palettes: Record<string, Values> = {};
  for (const key of keys) {
    const settings = config?.colorUI?.[key]?.colorRangeConfig;
    if (settings && config?.visConfig[key]?.colors) {
      palettes[key] = pick(settings, paletteSettings);
    }
  }
  return {palettes};
}

// Undo and redo replay ordinary actions, so every derived value goes through its own updater.
function restoreAction(state: KeplerGlState, edit: Edit, saved: Values): AnyAction | undefined {
  const {kind, id, keys} = edit;
  const values = cloneDeep(saved);
  const [key] = keys;
  if (kind === 'cells') {
    return id
      ? updateDatasetRows(
          id,
          keys.map(cell => {
            const {index, field} = parseCellKey(cell);
            return {index, values: {[field]: values[cell]}};
          })
        )
      : undefined;
  }
  if (kind === 'filter') {
    const idx = state.visState.filters.findIndex(filter => filter.id === id);
    return idx < 0 ? undefined : setFilter(idx, 'value', values.value);
  }
  if (kind === 'visState') {
    return key === 'layerBlending'
      ? updateLayerBlending(values.layerBlending)
      : updateOverlayBlending(values.overlayBlending);
  }
  if (kind === 'mapStyle') {
    if (key === 'styleType') return mapStyleChange(values.styleType);
    if (key === 'backgroundColor') return setBackgroundColor(values.backgroundColor);
    if (key === 'threeDBuildingColor') return set3dBuildingColor(values.threeDBuildingColor);
    return mapConfigChange(values);
  }
  const layer = findLayer(state, id);
  if (!layer) return;
  if (kind === 'config') return layerConfigChange(layer, values);
  if (kind === 'visConfig') return layerVisConfigChange(layer, values);
  return layerVisualChannelConfigChange(layer, values.config, key, values.visConfig);
}

// Only the map's bound UI actions pass through here; embedder dispatches stay independent.
export function groupLayerEdit<T extends AnyAction>(
  action: T,
  groups: {pointer?: string; rename?: string}
): T {
  if (
    (!groups.pointer && !groups.rename) ||
    !Object.prototype.hasOwnProperty.call(trackedActions, action.type)
  )
    return action;
  const isRename = action.newConfig?.label !== undefined;
  const group = isRename ? groups.rename : groups.pointer ?? groups.rename;
  return group ? {...action, meta: {...action.meta, layerEditGroup: group}} : action;
}

export function canApplyLayerEdit(visState: VisState, direction: 'undo' | 'redo'): boolean {
  const state: HistoryVisState = visState;
  const stack = direction === 'undo' ? 'past' : 'future';
  return Boolean(state.layerEditHistory?.[stack].length);
}

// An untracked edit can change what an older value means, such as a palette after a switch
// to a custom scale or a filter value after a switch to another field.
function isInvalidatedBy(action: AnyAction, previous: VisState, {kind, id}: Edit): boolean {
  if (action.type === ActionTypes.LAYER_VISUAL_CHANNEL_CHANGE) {
    return (kind === 'channel' || kind === 'visConfig') && id === action.oldLayer?.id;
  }
  if (action.type === ActionTypes.SET_FILTER) {
    return kind === 'filter' && id === previous.filters[action.idx]?.id;
  }
  if (action.type === ActionTypes.APPLY_FILTER_CONFIG) {
    return kind === 'filter' && id === action.filterId;
  }
  if (action.type === ActionTypes.CREATE_OR_UPDATE_FILTER) {
    return kind === 'filter' && id === action.id;
  }
  return false;
}

// Deleting or upserting rows moves or rewrites the cells that older edits point at.
function rewritesCells(action: AnyAction, {kind, id}: Edit): boolean {
  return (
    kind === 'cells' &&
    id === action.dataId &&
    (action.type === ActionTypes.REMOVE_FROM_DATASET ||
      (action.type === ActionTypes.ADD_TO_DATASET && Boolean(action.options?.upsertBy)))
  );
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

// Aggregation layers report their color domain after rendering, including after an undo.
const passiveConfigKeys = new Set(['isConfigActive', 'colorDomain', 'aggregatedBins']);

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
    if (!getApplicationConfig().enableUndoRedo) {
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
      const restore = restoreAction(state, entry.edit, redo ? entry.after : entry.before);
      // An embedder or an untracked compound edit may have changed this target.
      if (!restore || !isEqual(readEdit(state, entry.edit), redo ? entry.before : entry.after)) {
        return setHistory(state, emptyHistory);
      }
      const {before: effectsBefore, after: effectsAfter} = entry.sideEffects;
      let restored = state;
      // Palette settings regenerate the color range, so the saved range has to come after them.
      const {palettes = {}} = redo ? effectsAfter : effectsBefore;
      for (const [key, colorRangeConfig] of Object.entries(palettes)) {
        const layer = findLayer(restored, entry.edit.id);
        if (layer) {
          restored = reduce(restored, layerColorUIChange(layer, key, {colorRangeConfig}));
        }
      }
      restored = reduce(restored, restore);
      if (entry.edit.kind === 'channel') {
        // The channel updater picks its own aggregation for the restored field.
        const layer = findLayer(restored, entry.edit.id);
        const {visConfig} = redo ? entry.after : entry.before;
        if (layer && !isEqual(readEdit(restored, entry.edit)?.visConfig, visConfig)) {
          restored = reduce(restored, layerVisConfigChange(layer, cloneDeep(visConfig)));
        }
      }
      // Redo switches the base map again, which reproduces its side effects.
      if (!redo && effectsBefore.mapStyle) {
        restored = reduce(restored, mapConfigChange(cloneDeep(effectsBefore.mapStyle)));
      }
      if (!redo && effectsBefore.overlayBlending) {
        restored = reduce(
          restored,
          updateOverlayBlending(
            effectsBefore.overlayBlending as Parameters<typeof updateOverlayBlending>[0]
          )
        );
      }
      return setHistory(
        restored,
        redo
          ? {past: [...history.past, entry], future: source.slice(0, -1)}
          : {past: source.slice(0, -1), future: [...history.future, entry]}
      );
    }

    // Layer instances are mutable. Read the value before the real updater runs.
    const edit = trackedActions[action.type]?.(action, state);
    const before = edit && readEdit(state, edit);
    const effectsBefore = edit ? readSideEffects(state, edit) : {};
    const next: KeplerGlState = reduce(state, action);
    const after = before && readEdit(next, edit);
    if (before && after) {
      if (isEqual(before, after)) return next;
      const last = history.past.at(-1);
      const group: string | undefined = action.meta?.layerEditGroup;
      const merge =
        group &&
        last &&
        group === last.group &&
        isEqual(edit, last.edit) &&
        isEqual(before, last.after);
      const past = merge ? history.past.slice(0, -1) : history.past.slice(1 - limit);
      const start = merge ? last : {before, sideEffects: {before: effectsBefore}};
      if (!isEqual(start.before, after)) {
        past.push({
          edit,
          before: start.before,
          after,
          sideEffects: {before: start.sideEffects.before, after: readSideEffects(next, edit)},
          group
        });
      }
      return setHistory(next, {past, future: []});
    }
    if (next === state || (!history.past.length && !history.future.length)) return next;
    if (resetActions.has(action.type) || didCommitReplacement(action, vis, next.visState)) {
      return setHistory(next, emptyHistory);
    }
    const isKept = ({edit: recorded}: Entry) => !rewritesCells(action, recorded);
    if (!history.past.every(isKept) || !history.future.every(isKept)) {
      return setHistory(next, {
        past: history.past.filter(isKept),
        future: history.future.filter(isKept)
      });
    }
    const changedOrder =
      vis.layerOrder !== next.visState.layerOrder &&
      !isEqual(vis.layerOrder, next.visState.layerOrder);
    const changedDatasetColor =
      (action.type === ActionTypes.UPDATE_TABLE_COLOR ||
        action.type === ActionTypes.UPDATE_DATASET_PROPS) &&
      !isEqual(vis.datasets[action.dataId]?.color, next.visState.datasets[action.dataId]?.color);
    const changedLayer =
      action.type === ActionTypes.LAYER_VIS_CONFIG_CHANGE ||
      (action.type === ActionTypes.LAYER_CONFIG_CHANGE &&
        Object.keys(action.newConfig).some(key => !passiveConfigKeys.has(key)));
    if (changedOrder || changedLayer || changedDatasetColor || otherEdits.has(action.type)) {
      // A new branch keeps the older edits that still apply to surviving layers and filters.
      const past = history.past.filter(
        entry => readEdit(next, entry.edit) && !isInvalidatedBy(action, vis, entry.edit)
      );
      return setHistory(next, {past, future: []});
    }
    return next;
  };
}
