// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {bbox} from '@turf/bbox';
import type {AllGeoJSON} from '@turf/helpers';
import copy from 'copy-to-clipboard';
import deepmerge from 'deepmerge';
import {console as Console} from 'global/window';
import cloneDeep from 'es-toolkit/compat/cloneDeep';
import get from 'es-toolkit/compat/get';
import isEqual from 'es-toolkit/compat/isEqual';
import pick from 'es-toolkit/compat/pick';
import partition from 'es-toolkit/compat/partition';
import uniq from 'es-toolkit/compat/uniq';
import xor from 'es-toolkit/compat/xor';
import Task, {disableStackCapturing, withTask} from '@kepler.gl/tasks';
import type {TaskDescriptor} from '@kepler.gl/tasks';
// Tasks
import {
  DELAY_TASK,
  ACTION_TASK,
  EXPAND_ZIP_TASK,
  LOAD_FILE_TASK,
  REPARSE_FILE_TASK,
  PROCESS_FILE_DATA,
  UNWRAP_TASK
} from '@kepler.gl/tasks';
// Actions
import {
  addNotification,
  ActionTypes,
  CreateNewDatasetSuccessPayload,
  MapStateActions,
  ReceiveMapConfigPayload,
  ReplaceDataInMapPayload,
  VisStateActions,
  applyLayerConfig,
  changeStagedColumnTypesError,
  changeStagedColumnTypesSuccess,
  createNewDatasetSuccess,
  layerConfigChange,
  layerTypeChange,
  layerVisConfigChange,
  layerVisualChannelConfigChange,
  loadFileStepSuccess,
  loadFilesErr,
  loadFilesSuccess,
  loadNextFile,
  expandZipArchiveSuccess,
  nextFileBatch,
  setFilter,
  processFileContent,
  fitBounds as fitMapBounds,
  toggleLayerForMap,
  applyFilterConfig,
  SetLoadingIndicatorPayload,
  loadColumnStatsSuccess,
  loadColumnStatsError,
  refreshDatasetSuccess,
  refreshDatasetError,
  refreshDatasetProgress,
  setLoadingProgress
} from '@kepler.gl/actions';

// Utils
import {
  FILTER_UPDATER_PROPS,
  normalizeAdditionalAttributions,
  normalizeCameraBookmarks,
  normalizeAnnotationCaption,
  normalizeAnnotationLabelBackground,
  normalizeAnnotationElevation,
  normalizeAnnotationVerticalScale,
  normalizeRulerStyle,
  normalizeRulerWaypoints,
  normalizeRulerSmoothing,
  normalizeRulerSegmentCurvature,
  normalizeAnnotationLineStyle,
  normalizeCameraTour,
  getLayerPropertyTransitions,
  VISIBILITY_PROPERTY,
  addNewLayersToSplitMap,
  snapToMarks,
  applyFilterFieldName,
  applyTimeFilterEndFieldName,
  applyFiltersToDatasets,
  arrayInsert,
  combineSplitMapsByIndex,
  colorMaybeToRGB,
  computeSplitMapLayers,
  adjustValueToFilterDomain,
  areFilterFieldTypesCompatible,
  disableGpuIfInverted,
  filterTypeUsesGpu,
  getPlotBaseIndexByDataId,
  createNotification,
  errorNotification,
  successNotification,
  editorFeaturesToFeatureCollection,
  extractRowsInsideFeature,
  isRasterTileExtractLayer,
  isTile3DExtractLayer,
  isVectorTileExtractLayer,
  isWMSExtractLayer,
  mergeUserFeatureProperties,
  toSketchFeature,
  featureToFilterValue,
  filterDatasetCPU,
  generatePolygonFilter,
  getDefaultFilter,
  getFilterIdInFeature,
  getTimeWidgetTitleFormatter,
  isInRange,
  isObject,
  isPlainObject,
  isRgbColor,
  parseFieldValue,
  removeLayerFromSplitMaps,
  set,
  updateFilterPlot,
  removeFilterPlot,
  isLayerAnimatable,
  isSideFilter,
  getApplicationConfig,
  getError,
  validateFiltersUpdateDatasets,
  normalizeLayerPropertyTransitions
} from '@kepler.gl/utils';
import {generateHashId, toArray, arrayMove} from '@kepler.gl/common-utils';
// Mergers
import {
  ALL_FIELD_TYPES,
  ANIMATION_WINDOW,
  BASE_SPEED,
  COMPARE_TYPES,
  DEFAULT_TEXT_LABEL,
  EDITOR_MODES,
  FILTER_TYPES,
  FILTER_VIEW_TYPES,
  LAYER_TYPES,
  FPS,
  LIGHT_AND_SHADOW_EFFECT,
  DISTANCE_FOG_TYPE,
  SURFACE_FOG_TYPE,
  MAX_DEFAULT_TOOLTIPS,
  PLOT_TYPES,
  SORT_ORDER,
  SYNC_TIMELINE_MODES,
  CHANNEL_SCALES,
  SCALE_TYPES,
  INITIAL_ANNOTATION_KIND,
  INITIAL_ANNOTATION_ANGLE,
  INITIAL_ANNOTATION_ARM_LENGTH,
  INITIAL_ANNOTATION_TEXT_WIDTH,
  INITIAL_ANNOTATION_TEXT_HEIGHT,
  INITIAL_ANNOTATION_LINE_WIDTH,
  INITIAL_ANNOTATION_LINE_COLOR,
  INITIAL_ANNOTATION_RULER_LENGTH_METERS,
  INITIAL_ANNOTATION_TEXT_SIDE,
  INITIAL_ANNOTATION_TEXT_VERTICAL_POSITION,
  ANNOTATION_ANGLE_BY_PLACEMENT,
  textPlacementFromAngle,
  AnnotationKind,
  DatasetType,
  getRemoteSourceFormat,
  GEOCODER_DATASET_NAME,
  GEOCODER_ICON_COLOR,
  GEOCODER_LAYER_ID,
  LASSO_SHAPE
} from '@kepler.gl/constants';
import {
  AGGREGATION_COUNT_LAYER_TYPES,
  getTextLabelFields,
  isPointCountLabel,
  LAYER_ID_LENGTH,
  Layer,
  LayerClasses,
  mapTextLabelField
} from '@kepler.gl/layers';
import {
  apply_,
  compose_,
  filterOutById,
  if_,
  merge_,
  payload_,
  pick_,
  removeElementAtIndex,
  swap_
} from './composer-helpers';
import {updateFilterPlotsAfterFiltering} from './filter-plots';
import {isValidMerger, mergeStateFromMergers} from './merger-handler';
import {
  VIS_STATE_MERGERS,
  createLayerFromConfig,
  isSavedLayerConfigV1,
  mergeFilters,
  parseLayerConfig,
  serializeFilter,
  serializeLayer,
  serializeVisState,
  validateLayerWithData
} from './vis-state-merger';

import KeplerGLSchema, {Merger, PostMergerPayload, VisState} from '@kepler.gl/schemas';
import {
  getFilesToParse,
  hydrateExternallyHostedDataset,
  isZipFileName,
  loadExternallyHostedDataset,
  loadRemoteZipDatasets,
  needsExternallyHostedHydrate,
  processConvertedGeojson,
  type FileCacheItem,
  type RemoteLoadProgress,
  ZipArchiveExpansion
} from '@kepler.gl/processors';

import {
  Filter,
  Feature,
  InteractionConfig,
  AnimationConfig,
  ColorRange,
  Editor,
  Field,
  LayerTextLabel,
  LayerVisConfig,
  RangeFilter,
  TimeRangeFilter,
  Annotation,
  AnnotationPropsPartial,
  RulerAnnotation,
  ProtoDataset,
  ChartConfig,
  LayerChartConfig,
  LayerOrderGroup
} from '@kepler.gl/types';
import {Loader} from '@loaders.gl/loader-utils';
import {addMetersToLngLat} from '@math.gl/web-mercator';

import {
  Datasets,
  KeplerTable,
  FilterProps,
  buildChangeColumnTypeData,
  formatColumnTypeConversionError,
  assignGpuChannel,
  buildDeleteColumnData,
  buildRenameColumnData,
  canMutateDatasetSchema,
  copyTableAndUpdate,
  createNewDataEntry,
  getFieldValueAccessor,
  pinTableColumns,
  showAllTableColumns,
  toggleHiddenTableColumn,
  setFilterGpuMode,
  sortDatasetByColumn
} from '@kepler.gl/table';
import {getPickedLayer, isPickFromLayer, rememberPickedLayer} from './tooltip-picking';
import {remapChartsForDataset} from './column-edit-reconcile';
import * as chartFilters from './chart-cross-filter';
import {
  findFieldsToShow,
  getZoomOpacityAnnotationTargetId,
  removeLayerFromZoomOpacity
} from './interaction-utils';
import {
  calculateLayerData,
  findDefaultLayer,
  getLayerOrderFromLayers,
  mergeLayerVisConfigForNewDatasets,
  getNewLayerGroup,
  addLayerOrGroupToLayerOrder,
  removeElementFromLayerOrder,
  getLayerGroupFromLayerOrder,
  findParentGroupForLayer,
  getIndexFromLayerEntryId,
  updateLayerGroupInLayerOrder,
  getFlatLayerOrder,
  replaceLayerEntryInLayerOrder
} from './layer-utils';
import {getPropValueToMerger, hasPropsToMerge} from './merger-handler';
import {mergeDatasetsByOrder} from './vis-state-merger';
import {
  addCentroidsUpdater,
  addGroupByUpdater,
  addJoinUpdater,
  addSpatialJoinUpdater,
  addSuitabilityUpdater,
  executeCentroids,
  executeGroupBy,
  executeJoin,
  executeSpatialJoin,
  executeSuitability,
  removeDatasetOpUpdater,
  removeOpsForDatasets,
  setCentroidsConfigUpdater,
  setGroupByConfigUpdater,
  setJoinConfigUpdater,
  setSpatialJoinConfigUpdater,
  setSuitabilityConfigUpdater
} from './dataset-ops-updaters';
import {
  fixEffectOrder,
  getAnimatableVisibleLayers,
  getIntervalBasedAnimationLayers,
  mergeTimeDomains,
  adjustValueToAnimationWindow,
  updateTimeFilterPlotType,
  mergePlotGroupBy,
  getDefaultTimeFormat,
  LayerToFilterTimeInterval,
  TIME_INTERVALS_ORDERED,
  mergeFilterDomain,
  initCustomPaletteByCustomScale,
  collectColumnValues,
  getColumnStatistics,
  optionalMapText
} from '@kepler.gl/utils';
import {createEffect} from '@kepler.gl/effects';
import {PayloadAction} from '@reduxjs/toolkit';

import {findMapBounds} from './data-utils';

// disable stack capture for withTask calls that happen outside strict reducer context
disableStackCapturing();

/**
 * Updaters for `visState` reducer. Can be used in your root reducer to directly modify kepler.gl's state.
 * Read more about [Using updaters](../advanced-usages/using-updaters.md)
 *
 * @public
 * @example
 *
 * import keplerGlReducer, {visStateUpdaters} from '@kepler.gl/reducers';
 * // Root Reducer
 * const reducers = combineReducers({
 *  keplerGl: keplerGlReducer,
 *  app: appReducer
 * });
 *
 * const composedReducer = (state, action) => {
 *  switch (action.type) {
 *    case 'CLICK_BUTTON':
 *      return {
 *        ...state,
 *        keplerGl: {
 *          ...state.keplerGl,
 *          foo: {
 *             ...state.keplerGl.foo,
 *             visState: visStateUpdaters.removeFilterUpdater(
 *               state.keplerGl.foo.visState,
 *               {idx: 0}
 *             )
 *          }
 *        }
 *      };
 *  }
 *  return reducers(state, action);
 * };
 *
 * export default composedReducer;
 */
/* eslint-disable @typescript-eslint/no-unused-vars */
// @ts-ignore
const visStateUpdaters = null;
/* eslint-enable @typescript-eslint/no-unused-vars */

export const defaultInteractionConfig: InteractionConfig = {
  tooltip: {
    id: 'tooltip',
    label: 'interactions.tooltip',
    enabled: true,
    config: {
      fieldsToShow: {},
      timezone: null,
      compareMode: false,
      compareType: COMPARE_TYPES.ABSOLUTE
    }
  },
  legend: {
    id: 'legend',
    label: 'interactions.legend',
    enabled: false,
    config: {
      hideInvisibleLayers: false,
      highlightRanges: false,
      fadeOtherLayers: false
    }
  },
  geocoder: {
    id: 'geocoder',
    label: 'interactions.geocoder',
    enabled: false,
    position: null,
    config: {
      limitSearch: false,
      color: GEOCODER_ICON_COLOR
    }
  },
  brush: {
    id: 'brush',
    label: 'interactions.brush',
    enabled: false,
    config: {
      // size is in km
      size: 2.5
    }
  },
  coordinate: {
    id: 'coordinate',
    label: 'interactions.coordinate',
    enabled: false,
    position: null
  },
  annotation: {
    id: 'annotation',
    label: 'interactions.annotation',
    enabled: false
  },
  zoomOpacity: {
    id: 'zoomOpacity',
    label: 'interactions.fadeOnZoom',
    enabled: false,
    config: {
      controllers: []
    }
  }
};

export const DEFAULT_ANIMATION_CONFIG: AnimationConfig = {
  domain: null,
  currentTime: null,
  speed: 1,
  isAnimating: false,
  timeSteps: null,
  timeFormat: null,
  timezone: null,
  defaultTimeFormat: null,
  hideControl: false,
  duration: null
};

export const DEFAULT_EDITOR: Editor = {
  mode: EDITOR_MODES.DRAW_POLYGON,
  features: [],
  selectedFeature: null,
  visible: true
};

/**
 * Default initial `visState`
 * @memberof visStateUpdaters
 * @constant
 * @property {Object} mapInfo title and description of the map
 * @property {Array} layers
 * @property {Array} layerData
 * @property {Array} layerToBeMerged
 * @property {Array} layerOrder ids of the layers, and layer groups
 * @property {Array} filters
 * @property {Array} filterToBeMerged
 * @property {Object} datasets datasets by id
 * @property {string} editingDataset
 * @property {Array} effects
 * @property {Array} effectOrder
 * @property {Array} charts
 * @property {Array} annotations
 * @property {Array} cameraBookmarks
 * @property {Object|null} cameraTour
 * @property {Object} interactionConfig
 * @property {Object} interactionToBeMerged
 * @property {string} layerBlending Default: `'normal'`
 * @property {string} overlayBlending Default: `'normal'`
 * @property {Object} hoverInfo
 * @property {Object} clicked
 * @property {Object} mousePos
 * @property {Array} splitMaps a list of objects of layer availabilities and visibilities for each map
 * @property {Object} layerClasses
 * @property {Object} animationConfig
 * @property {Object} editor
 * @public
 */
export const INITIAL_VIS_STATE: VisState = {
  // map info
  mapInfo: {
    title: undefined,
    description: undefined
  },
  // layers
  layers: [],
  layerData: [],
  layerToBeMerged: [],
  layerOrder: [],
  layerOrderToBeMerged: null,

  // filters
  filters: [],
  filterToBeMerged: [],

  // a collection of multiple dataset
  datasets: {},
  editingDataset: undefined,
  groupBys: [],
  joins: [],
  suitabilities: [],
  centroids: [],

  // effects
  effects: [],
  effectOrder: [],

  // charts (enabled by default; gated by enableChartsPanel)
  charts: [],
  chartsToBeMerged: [],

  additionalAttributions: [],

  // camera bookmarks
  cameraBookmarks: [],
  cameraTour: null,

  // annotations
  annotations: [],
  annotationsToBeMerged: [],
  selectedAnnotationId: null,
  isEditingAnnotationText: false,

  interactionConfig: defaultInteractionConfig,
  interactionToBeMerged: {},

  layerBlending: 'normal',
  overlayBlending: 'normal',
  hoverInfo: undefined,
  clicked: undefined,
  mousePos: {},
  maxDefaultTooltips: MAX_DEFAULT_TOOLTIPS,

  // this is used when user split maps
  splitMaps: [
    // this will contain a list of objects to
    // describe the state of layer availability and visibility for each map
    // [
    //   {
    //      layers: {layer_id: true | false}
    //   }
    // ]
  ],
  splitMapsToBeMerged: [],
  isMergingDatasets: {},
  // defaults layer classes
  layerClasses: LayerClasses,

  // default animation
  // time in unix timestamp (milliseconds) (the number of seconds since the Unix Epoch)
  animationConfig: DEFAULT_ANIMATION_CONFIG,

  editor: DEFAULT_EDITOR,

  fileLoading: false,
  fileLoadingProgress: {},
  stagedToAdd: null,
  // for loading datasets
  loadingIndicatorValue: 0,
  loadingProgress: {},
  loadingProcessing: {},

  loaders: [],
  loadOptions: {},

  // visStateMergers
  mergers: VIS_STATE_MERGERS,

  // kepler schemas
  schema: KeplerGLSchema
};

export const ACTION_TASK_FIT_BOUNDS = Task.fromCallback(
  (_, cb) => cb(),

  'ACTION_TASK_FIT_BOUNDS'
);

export const ACTION_TASK_ADD_NOTIFICATION = Task.fromCallback(
  (_, cb) => cb(),

  'ACTION_TASK_ADD_NOTIFICATION'
);

type UpdateStateWithLayerAndDataType = {
  layers: Layer[];
  layerData: any[];
};

/**
 * Update state with updated layer and layerData
 *
 */
export function updateStateWithLayerAndData<S extends UpdateStateWithLayerAndDataType>(
  state: S,
  {layerData, layer, idx}: {layerData?: any; layer: Layer; idx: number}
): S {
  return {
    ...state,
    layers: state.layers.map((lyr, i) => (i === idx ? layer : lyr)),
    layerData: layerData
      ? state.layerData.map((d, i) => (i === idx ? layerData : d))
      : state.layerData
  };
}

export function updateStateOnLayerVisibilityChange<S extends VisState>(state: S, layer: Layer): S {
  let newState = state;
  if (state.splitMaps.length) {
    newState = {
      ...state,
      splitMaps: layer.config.isVisible
        ? addNewLayersToSplitMap(state.splitMaps, layer)
        : removeLayerFromSplitMaps(state.splitMaps, layer)
    };
  }

  if (layer.config.animation.enabled) {
    newState = updateAnimationDomain(newState);
  }

  return newState;
}

/**
 * Compares two objects (or arrays) and returns a new object with only the
 * properties that have changed between the two objects.
 */
function pickChangedProps<T>(prev: T, next: T): Partial<T> {
  const changedProps: Partial<T> = {};
  const pickPropsOf = obj => {
    Object.keys(obj).forEach(key => {
      if (
        !Object.prototype.hasOwnProperty.call(changedProps, key) &&
        !isEqual(prev[key], next[key])
      ) {
        changedProps[key] = next[key];
      }
    });
  };
  pickPropsOf(prev);
  pickPropsOf(next);
  return changedProps;
}

const VISUAL_CHANNEL_PROP_TYPES = ['field', 'scale', 'domain', 'aggregation'];

/**
 * Apply a saved layer config to an existing layer
 * @memberof visStateUpdaters
 * @returns nextState
 * @public
 */
// eslint-disable-next-line complexity, max-statements
export function applyLayerConfigUpdater(
  state: VisState,
  action: VisStateActions.ApplyLayerConfigUpdaterAction
): VisState {
  const {oldLayerId, newLayerConfig, layerIndex} = action;
  // Saved configs have a visualChannels sibling; parsed/editor JSON folds those
  // fields into config. Re-parsing the latter drops colorField and resets the scale.
  const savedLayerConfig = isSavedLayerConfigV1(newLayerConfig);
  const newParsedLayer = savedLayerConfig
    ? parseLayerConfig(state.schema, newLayerConfig)
    : newLayerConfig;
  const oldLayer = state.layers.find(l => l.id === oldLayerId);
  if (!oldLayer || !newParsedLayer) {
    return state;
  }
  if (layerIndex !== null && layerIndex !== undefined && state.layers[layerIndex] !== oldLayer) {
    // layerIndex is provided, but it doesn't match the oldLayer
    return state;
  }
  const dataset = state.datasets[newParsedLayer.config.dataId];
  if (!dataset) {
    return state;
  }
  // Make sure the layer is valid and convert it to Layer
  const newLayer = validateLayerWithData(dataset, newParsedLayer, state.layerClasses, {
    keepUnlabeledAggregationTextLabel: savedLayerConfig
  });
  if (!newLayer) {
    return state;
  }

  let nextState = state;

  if (newLayer.type && newLayer.type !== oldLayer.type) {
    const oldLayerIndex = state.layers.findIndex(l => l.id === oldLayerId);
    if (oldLayerIndex >= 0) {
      nextState = layerTypeChangeUpdater(nextState, layerTypeChange(oldLayer, newLayer.type));
      // layerTypeChangeUpdater changes the id of the layer, so we need to obtain the new id
      // but first make sure that the layer was not removed
      if (nextState.layers.length === state.layers.length) {
        const newLayerId = nextState.layers[oldLayerIndex].id;
        nextState = applyLayerConfigUpdater(
          nextState,
          applyLayerConfig(newLayerId, {...newLayerConfig, id: newLayerId})
        );
      }
    }
    return nextState;
  }

  // serializeLayer() might return null if the old layer is not valid,
  // we should still apply the changes in that case
  const serializedOldLayer = serializeLayer(oldLayer, state.schema) ?? {config: {}};
  const serializedNewLayer = serializeLayer(newLayer, state.schema);
  if (!serializedNewLayer) {
    return state;
  }
  if (!isEqual(serializedOldLayer, serializedNewLayer)) {
    const changed = pickChangedProps(serializedOldLayer.config, serializedNewLayer.config);
    // Compare before the updates below, which may change the old layer in place.
    const changedRanges = Object.values(oldLayer.visualChannels)
      .map(({range}) => range)
      .filter(
        range => !isEqual(oldLayer.config.visConfig[range], newLayer.config.visConfig[range])
      );

    if ('visConfig' in changed) {
      if (changed.visConfig) {
        nextState = layerVisConfigChangeUpdater(
          nextState,
          layerVisConfigChange(oldLayer, changed.visConfig)
        );
      }
      delete changed.visConfig;
    }

    Object.keys(oldLayer.visualChannels).forEach(channelName => {
      const channel = oldLayer.visualChannels[channelName];
      const channelPropNames = VISUAL_CHANNEL_PROP_TYPES.map(prop => channel[prop]);
      if (channelPropNames.some(prop => prop in changed)) {
        // A color range edited together with the field already describes the new field's values.
        const hasNewColorRange =
          channel.channelScaleType === CHANNEL_SCALES.color &&
          channel.field in changed &&
          changedRanges.includes(channel.range);
        nextState = layerVisualChannelChangeUpdater(
          nextState,
          layerVisualChannelConfigChange(
            oldLayer,
            pick(newLayer.config, channelPropNames),
            channelName,
            hasNewColorRange ? pick(newLayer.config.visConfig, [channel.range]) : undefined
          )
        );
        for (const prop of channelPropNames) {
          delete changed[prop];
        }
      }
    });

    if (Object.keys(changed).length > 0) {
      nextState = layerConfigChangeUpdater(
        nextState,
        layerConfigChange(oldLayer, pick(newLayer.config, Object.keys(changed)))
      );
    }
  }

  return nextState;
}

function updatelayerVisibilty(state: VisState, newLayer: Layer, isVisible?: boolean): VisState {
  let newState = updateStateOnLayerVisibilityChange(state, newLayer);
  const filterIndex = filterSyncedWithTimeline(state);
  if (isLayerAnimatable(newLayer) && filterIndex !== -1) {
    // if layer is going to be visible we sync with filter otherwise we need to check whether other animatable layers exists and are visible
    newState = syncTimeFilterWithLayerTimelineUpdater(newState, {
      idx: filterIndex,
      enable: isVisible ? isVisible : getAnimatableVisibleLayers(state.layers).length > 0
    });
  }
  return newState;
}

/**
 * Update layer base config: dataId, label, column, isVisible
 * @memberof visStateUpdaters
 * @returns nextState
 * @public
 */
// eslint-disable-next-line complexity
export function layerConfigChangeUpdater(
  state: VisState,
  action: VisStateActions.LayerConfigChangeUpdaterAction
): VisState {
  const {oldLayer} = action;
  const idx = state.layers.findIndex(l => l.id === oldLayer.id);
  const props = Object.keys(action.newConfig);
  if (
    typeof action.newConfig.dataId === 'string' &&
    action.newConfig.dataId !== oldLayer.config.dataId
  ) {
    const {dataId, ...restConfig} = action.newConfig;
    const stateWithDataId = layerDataIdChangeUpdater(state, {
      oldLayer,
      newConfig: {dataId}
    });
    const nextLayer = stateWithDataId.layers.find(l => l.id === oldLayer.id);
    return nextLayer && Object.keys(restConfig).length
      ? layerConfigChangeUpdater(stateWithDataId, {oldLayer: nextLayer, newConfig: restConfig})
      : stateWithDataId;
  }

  let newLayer = oldLayer.updateLayerConfig(action.newConfig);
  let newState = state;
  const {dataId} = newLayer.config;
  const polygon =
    dataId &&
    (getApplicationConfig().enablePolygonFilteredLayerDomains ||
      isPolygonFilterWithoutMatches(state, newLayer)) &&
    (props.includes('columns') || props.includes('columnMode')) &&
    state.filters.find(
      filter =>
        filter.type === FILTER_TYPES.polygon &&
        filter.enabled !== false &&
        filter.dataId.includes(dataId) &&
        filter.layerId?.includes(newLayer.id)
    );
  if (dataId && polygon) {
    const dataset = state.datasets[dataId];
    // These polygon predicates read parsed geometry or cached centroids from the layer.
    if (
      newLayer.hasAllColumns() &&
      (polygonFilterDependsOnLayerMeta(newLayer) ||
        newLayer.type === LAYER_TYPES.hexagonId ||
        props.includes('columnMode'))
    ) {
      newLayer.updateLayerMeta(
        dataset,
        newLayer.getPositionAccessor(dataset.dataContainer, dataset)
      );
    }
    const layers = state.layers.map((layer, i) => (i === idx ? newLayer : layer));
    const datasets = applyFiltersToDatasets([dataId], state.datasets, state.filters, layers);
    newState = updateFilterPlotsAfterFiltering({...state, layers, datasets}, [dataId]);
    if (getApplicationConfig().enablePolygonFilteredLayerDomains) {
      newLayer = newLayer.updateLayerDomain(datasets, polygon);
    }
  }

  let layerData;
  if (newLayer.shouldCalculateLayerData(props)) {
    const oldLayerData = state.layerData[idx];

    const updateLayerDataResult = calculateLayerData(newLayer, newState, oldLayerData);
    newLayer = updateLayerDataResult.layer;
    layerData = updateLayerDataResult.layerData;
  }

  if ('isVisible' in action.newConfig) {
    newState = updatelayerVisibilty(newState, newLayer, action.newConfig.isVisible);
  }

  if (
    (props.includes('columns') || props.includes('columnMode')) &&
    newLayer.config.animation.enabled
  ) {
    // TODO: Shan, make the animation config function more robust
    newState = updateAnimationDomain(newState);
  }

  return updateStateWithLayerAndData(newState, {
    layer: newLayer,
    layerData,
    idx
  });
}

/**
 * Update the animation config of a layer
 * @memberof visStateUpdaters
 * @public
 */
export function layerAnimationChangeUpdater<S extends VisState>(state: S, action): S {
  const {oldLayer, prop, value} = action;
  const idx = state.layers.findIndex(l => l.id === oldLayer.id);

  const newLayer = oldLayer.updateLayerConfig({
    animation: {
      ...oldLayer.config.animation,
      [prop]: value
    }
  });

  const {layerData, layer} = calculateLayerData(newLayer, state, state.layerData[idx]);

  return updateStateWithLayerAndData(state, {layerData, layer, idx});
}

/**
 * Update layerId, isVisible, splitMapId
 * handles two cases:
 * 1) toggle the visibility of local SplitMap layer (visState.splitMap.layers)
 * 2) toggle the visibility of global layer (visState.layers)
 * @memberof visStateUpdaters
 * @returns nextState
 * @public
 */
export function layerToggleVisibilityUpdater(
  state: VisState,
  action: VisStateActions.LayerToggleVisibilityUpdaterAction
): VisState {
  const {layerId, isVisible, splitMapId} = action;
  const layer = state.layers.find(d => d.id === layerId);

  if (!layer) {
    return state;
  }

  let newState = state;

  if (splitMapId) {
    // [case 1]: toggle local layer visibility for each SplitMap
    const mapIndex = newState.splitMaps.findIndex(sm => sm.id === splitMapId);
    if (isVisible) {
      // 1) if the layer is invisible globally
      // -> set global visibility to true
      newState = layerConfigChangeUpdater(newState, layerConfigChange(layer, {isVisible: true}));

      // -> set local visibility to true and the local visibilities of all other SplitMaps to false
      return {
        ...newState,
        splitMaps: newState.splitMaps.map(sm =>
          sm.id !== splitMapId
            ? {
                ...sm,
                layers: {
                  ...sm.layers,
                  [layerId]: false
                }
              }
            : {
                ...sm,
                layers: {
                  ...sm.layers,
                  [layerId]: true
                }
              }
        )
      };
    }
    // 2) else when the layer is visible globally
    return toggleLayerForMapUpdater(newState, toggleLayerForMap(mapIndex, layerId));
  } else {
    // [case 2]: toggle global layer visibility
    const newLayer = layer.updateLayerConfig({isVisible});
    const idx = newState.layers.findIndex(l => l.id === layerId);

    newState = updatelayerVisibilty(newState, newLayer, isVisible);
    return updateStateWithLayerAndData(newState, {
      layer: newLayer,
      idx
    });
  }
}

/**
 *
 * @param state
 * @returns index of the filter synced to timeline or -1
 */
function filterSyncedWithTimeline(state: VisState): number {
  return state.filters.findIndex(f => (f as TimeRangeFilter).syncedWithLayerTimeline);
}

/**
 * Updates isValid flag of a layer.
 * Updates isVisible based on the value of isValid.
 * Triggers update of data for the layer in order to get errors again during next update iteration.
 * @memberof visStateUpdaters
 * @returns nextState
 */
export function layerSetIsValidUpdater(
  state: VisState,
  action: VisStateActions.LayerSetIsValidUpdaterAction
): VisState {
  const {oldLayer, isValid} = action;

  const idx = state.layers.findIndex(l => l.id === oldLayer.id);
  const layerToUpdate = state.layers[idx];
  if (layerToUpdate) {
    let newLayer;
    let newData = null;

    if (isValid) {
      // Trigger data update in order to show errors again if present.
      const {layer, layerData} = calculateLayerData(layerToUpdate, state, undefined);
      newLayer = layer;
      newData = layerData;
    } else {
      newLayer = layerToUpdate.updateLayerConfig({
        isVisible: false
      });
      newLayer.isValid = false;
    }

    return updateStateWithLayerAndData(state, {idx, layer: newLayer, layerData: newData});
  }

  return state;
}

// Prefer the layer's default (or the cleared slot's placement), then fill
// that column before moving to the other side of the marker.
function placeNewTextLabels(existing: LayerTextLabel[], fields: Field[], template: LayerTextLabel) {
  const anchors = Array.from(new Set([template.anchor, 'start', 'end', 'middle']));
  const alignments = Array.from(new Set([template.alignment, 'center', 'bottom', 'top']));
  const positions = anchors.flatMap(anchor =>
    alignments.map(alignment => ({
      anchor,
      alignment,
      count: existing.filter(
        label => label.field && label.anchor === anchor && label.alignment === alignment
      ).length
    }))
  );

  return fields.map(field => {
    // Choose the first free position, or the least used once all nine are occupied.
    const position = positions.reduce((best, next) => (next.count < best.count ? next : best));
    position.count++;
    return {...template, field, anchor: position.anchor, alignment: position.alignment};
  });
}

function addOrRemoveTextLabels(newFields, textLabel, defaultTextLabel = DEFAULT_TEXT_LABEL) {
  // A grouped label stays only while all of its fields are selected.
  const kept = textLabel.filter(tl => {
    const labelFields = getTextLabelFields(tl.field);
    return (
      labelFields.length && labelFields.every(({name}) => newFields.some(f => f?.name === name))
    );
  });
  const currentFields = kept.flatMap(tl => getTextLabelFields(tl.field).map(({name}) => name));

  const addFields = newFields.filter(
    (field, index) =>
      field &&
      field.name &&
      !currentFields.includes(field.name) &&
      newFields.findIndex(other => other && other.name === field.name) === index
  );
  const added = placeNewTextLabels(kept, addFields, {
    ...defaultTextLabel,
    collisionEnabled: Boolean(
      textLabel.find(tl => tl.collisionEnabled)?.collisionEnabled ??
        defaultTextLabel.collisionEnabled
    )
  });
  return [...kept, ...added];
}

function updateTextLabelPropAndValue(idx, prop, value, textLabel, allowMissingProp = false) {
  if (
    !textLabel[idx] ||
    (!allowMissingProp && !Object.prototype.hasOwnProperty.call(textLabel[idx], prop))
  ) {
    return textLabel;
  }

  let newTextLabel = textLabel.slice();

  if (prop === 'field' && value === null && textLabel.length > 1) {
    // remove label when field value is set to null
    newTextLabel.splice(idx, 1);
  } else if (prop === 'field' && value && !textLabel[idx].field) {
    newTextLabel[idx] = placeNewTextLabels(textLabel, [value], textLabel[idx])[0];
  } else if (prop) {
    newTextLabel = textLabel.map((tl, i) => (i === idx ? {...tl, [prop]: value} : tl));
  }

  return newTextLabel;
}

/**
 * Update the text label config of a layer
 * @memberof visStateUpdaters
 * @returns nextState
 * @public
 */
export function layerTextLabelChangeUpdater(
  state: VisState,
  action: VisStateActions.LayerTextLabelChangeUpdaterAction
): VisState {
  const {oldLayer, idx, prop, value} = action;
  const {textLabel} = oldLayer.config;

  // when adding a new empty text label,
  // rely on the layer's default config, or use the constant DEFAULT_TEXT_LABEL
  const defaultTextLabel =
    oldLayer.getDefaultLayerConfig({dataId: ''})?.textLabel?.[0] ?? DEFAULT_TEXT_LABEL;

  let newTextLabel = textLabel.slice();
  if (!textLabel[idx] && idx === textLabel.length) {
    // if idx is set to length, add empty text label
    newTextLabel = [
      ...textLabel,
      {
        ...defaultTextLabel,
        // The slot is empty until a field is picked. Aggregation defaults already
        // carry Point Count, and copying that field would add a second label.
        field: null,
        collisionEnabled: Boolean(textLabel[0]?.collisionEnabled)
      }
    ];
  }

  if (idx === 'all' && prop === 'fields') {
    newTextLabel = addOrRemoveTextLabels(value, textLabel, defaultTextLabel);
  } else if (idx === 'all' && prop) {
    newTextLabel = textLabel.map(tl => ({...tl, [prop]: value}));
  } else {
    // Older and converted Point labels can lack the optional angle field.
    const allowMissingProp = oldLayer.type === LAYER_TYPES.point && prop === 'angleField';
    newTextLabel = updateTextLabelPropAndValue(idx, prop, value, newTextLabel, allowMissingProp);
  }
  // update text label prop and value
  return layerConfigChangeUpdater(state, {
    oldLayer,
    newConfig: {textLabel: newTextLabel}
  });
}

function validateExistingLayerWithData(dataset, layerClasses, layer, schema) {
  const loadedLayer = serializeLayer(layer, schema);
  return loadedLayer
    ? validateLayerWithData(dataset, loadedLayer, layerClasses, {
        allowEmptyColumn: true
      })
    : null;
}

/**
 * A layer that is not valid to save (e.g. missing columns) cannot be validated with data, but its
 * visual channel and text label fields still need to be remapped to the new dataset to avoid stale
 * field references that point to rows beyond the new dataset's length
 */
function remapLayerFields(layer: Layer, fields: Field[]): Layer {
  let newLayer = layer;
  const remappedFields: Record<string, any> = {};
  Object.values(newLayer.visualChannels).forEach(({field: fieldKey}) => {
    const currentField = newLayer.config[fieldKey];
    if (currentField) {
      const matched = fields.find(f => f.name === currentField.name);
      remappedFields[fieldKey] = matched || null;
    }
  });
  if (newLayer.config.textLabel?.length) {
    remappedFields.textLabel = newLayer.config.textLabel.map(label =>
      // The point count is not a column of the dataset.
      isPointCountLabel(label)
        ? label
        : {
            ...label,
            field:
              mapTextLabelField(label.field, ({name}) => fields.find(f => f.name === name)) ?? null
          }
    );
  }
  if (Object.keys(remappedFields).length) {
    newLayer = newLayer.updateLayerConfig(remappedFields);
  }
  // Validate field type compatibility — clears fields whose type is incompatible
  // with the channel's supported field types (e.g. string field for a numeric scale)
  Object.values(newLayer.visualChannels).forEach(({key}) => {
    newLayer.validateVisualChannel(key);
  });
  return newLayer;
}

/**
 * Update layer config dataId
 * @memberof visStateUpdaters
 * @returns nextState
 * @public
 */
export function layerDataIdChangeUpdater(
  state: VisState,
  action: {
    oldLayer: Layer;
    newConfig: {
      dataId: string;
    };
  }
): VisState {
  const {oldLayer, newConfig} = action;
  const {dataId} = newConfig;

  if (!oldLayer || !state.datasets[dataId]) {
    return state;
  }
  const idx = state.layers.findIndex(l => l.id === oldLayer.id);

  // A different data source should start with its own dataset tooltip settings.
  let newLayer = oldLayer.updateLayerConfig({dataId, tooltipFields: undefined});

  // this may happen when a layer is new (type: null and no columns) but it's not ready to be saved
  if (newLayer.isValidToSave()) {
    const validated = validateExistingLayerWithData(
      state.datasets[dataId],
      state.layerClasses,
      newLayer,
      state.schema
    );
    // if cant validate it with data create a new one
    if (!validated) {
      const oldLayerType = oldLayer.type;
      if (oldLayerType) {
        newLayer = new state.layerClasses[oldLayerType]({dataId, id: oldLayer.id});
      }
    } else {
      newLayer = validated;
    }
  } else {
    newLayer = remapLayerFields(newLayer, state.datasets[dataId].fields);
  }

  newLayer = newLayer.updateLayerConfig({
    isVisible: oldLayer.config.isVisible,
    isConfigActive: true
  });

  newLayer.updateLayerDomain(state.datasets);
  const {layerData, layer} = calculateLayerData(newLayer, state, undefined);

  return updateStateWithLayerAndData(state, {layerData, layer, idx});
}

export function setInitialLayerConfig(layer, datasets, layerClasses): Layer {
  let newLayer = layer;
  if (!Object.keys(datasets).length) {
    // no data is loaded
    return layer;
  }
  if (!layer.config.dataId) {
    // set layer dataId
    newLayer = layer.updateLayerConfig({dataId: Object.keys(datasets)[0]});
  }
  const dataset = datasets[newLayer.config.dataId];
  if (!dataset) {
    return layer;
  }

  // find defaut layer props
  const result =
    typeof layerClasses[newLayer.type].findDefaultLayerProps === 'function'
      ? layerClasses[newLayer.type].findDefaultLayerProps(dataset, [])
      : {props: []};

  // an array of possible props, use 1st one
  const props = Array.isArray(result) ? result : result.props || [];

  if (props.length) {
    newLayer = new layerClasses[layer.type]({
      ...props[0],
      label: newLayer.config.label,
      dataId: newLayer.config.dataId,
      isConfigActive: newLayer.config.isConfigActive,
      isVisible: newLayer.config.isVisible
    });
  }
  return typeof newLayer.setInitialLayerConfig === 'function'
    ? newLayer.setInitialLayerConfig(dataset)
    : newLayer;
}
/**
 * Fit the map when the layer type dropdown gives an empty layer its first
 * type and that layer already points at a dataset. Later type changes,
 * programmatic `layerTypeChange`, and saved-config applies leave the camera
 * alone. Gated by `enableFitBoundsOnManualLayer`.
 */
function maybeFitManualLayerBounds(
  state: VisState,
  oldLayer: Layer,
  layer: Layer,
  fitBounds?: boolean
): VisState {
  if (
    !fitBounds ||
    oldLayer.type ||
    !layer.config.dataId ||
    !getApplicationConfig().enableFitBoundsOnManualLayer
  ) {
    return state;
  }
  const bounds = findMapBounds([layer]);
  if (!bounds) {
    return state;
  }
  return withTask(
    state,
    ACTION_TASK_FIT_BOUNDS().map(() => fitMapBounds(bounds))
  );
}

/**
 * Whether the polygons that filter a layer match none of its rows. This is so while a layer
 * still needs columns, for example after a type change. `hasAllColumns` cannot tell: arcs and
 * lines accept a latitude alone, because it can hold H3 cells.
 */
function isPolygonFilterWithoutMatches(state: VisState, layer: Layer): boolean {
  const dataset = layer.config.dataId ? state.datasets[layer.config.dataId] : undefined;
  const rows = dataset?.filteredIndexByLayer?.[layer.id];
  if (!dataset || !rows?.length) {
    return true;
  }
  // Without a match, inverted filters keep every row.
  return (
    rows.length === dataset.filteredIndex.length &&
    state.filters.every(
      filter =>
        filter.type !== FILTER_TYPES.polygon ||
        filter.enabled === false ||
        !filter.layerId?.includes(layer.id) ||
        filter.inverted
    )
  );
}

/**
 * Polygon filters target layers by id. Point them at the layer that replaces `state.layers[idx]`,
 * and filter its dataset again: which rows are inside depends on the layer type.
 */
function movePolygonFiltersToLayer(state: VisState, idx: number, newLayer: Layer): VisState {
  const oldId = state.layers[idx]?.id;
  const isTargeted = (filter: Filter) =>
    filter.type === FILTER_TYPES.polygon && filter.layerId?.includes(oldId);
  const {dataId} = newLayer.config;
  const dataset = dataId ? state.datasets[dataId] : undefined;
  if (!oldId || !dataId || !dataset || !state.filters.some(isTargeted)) {
    return state;
  }

  // These polygon predicates read parsed geometry or cached centroids from the layer.
  if (
    newLayer.hasAllColumns() &&
    (polygonFilterDependsOnLayerMeta(newLayer) || newLayer.type === LAYER_TYPES.hexagonId)
  ) {
    newLayer.updateLayerMeta(dataset, newLayer.getPositionAccessor(dataset.dataContainer, dataset));
  }

  const layers = state.layers.map((layer, i) => (i === idx ? newLayer : layer));
  const filters = state.filters.map(filter =>
    isTargeted(filter)
      ? {...filter, layerId: filter.layerId?.map(id => (id === oldId ? newLayer.id : id))}
      : filter
  );
  const datasets = applyFiltersToDatasets([dataId], state.datasets, filters, layers);
  const {filters: filtersWithPlots} = updateFilterPlotsAfterFiltering(
    {...state, layers, filters, datasets},
    [dataId]
  );
  return {...state, filters: filtersWithPlots, datasets};
}

/**
 * Update layer type. Previous layer config will be copied if applicable.
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.oldLayer layer to be updated
 * @param {string} action.newType new type
 * @public
 */
export function layerTypeChangeUpdater(
  state: VisState,
  action: VisStateActions.LayerTypeChangeUpdaterAction
): VisState {
  const {oldLayer, newType} = action;
  if (!oldLayer) {
    return state;
  }
  const oldId = oldLayer.id;
  const idx = state.layers.findIndex(l => l.id === oldId);

  if (!state.layerClasses[newType]) {
    Console.error(`${newType} is not a valid layer type`);
    return state;
  }
  let stateWithFilters = state;
  let newLayer = new state.layerClasses[newType]({
    // keep old layer lable and isConfigActive
    label: oldLayer.config.label,
    isConfigActive: oldLayer.config.isConfigActive,
    dataId: oldLayer.config.dataId
  });

  if (!oldLayer.type) {
    // if setting layer type on an empty layer
    newLayer = setInitialLayerConfig(newLayer, state.datasets, state.layerClasses);
  } else {
    // get a mint layer, with new id and type
    // because deck.gl uses id to match between new and old layer.
    // If type has changed but id is the same, it will break

    const defaultLayerProps =
      typeof state.layerClasses[newType].findDefaultLayerProps === 'function'
        ? state.layerClasses[newType].findDefaultLayerProps(state.datasets[newLayer.config.dataId])
        : null;

    const configToCopy = {...oldLayer.config};
    const fromCountLayer = AGGREGATION_COUNT_LAYER_TYPES.has(oldLayer.type);
    if (AGGREGATION_COUNT_LAYER_TYPES.has(newType) && !fromCountLayer) {
      // Aggregate bins can display Point Count. Dataset label fields and styles belong to the source.
      const hadLabels = oldLayer.config.textLabel.some(label => label.field);
      configToCopy.textLabel = newLayer.config.textLabel.map(label =>
        hadLabels ? label : {...label, field: null}
      );
    }
    newLayer.assignConfigToLayer(
      configToCopy,
      oldLayer.visConfigSettings,
      state.datasets,
      defaultLayerProps
    );

    // Use Contour's palette when the source still has its default; retain customized palettes.
    if (
      newType === LAYER_TYPES.contour &&
      oldLayer.type !== LAYER_TYPES.contour &&
      isEqual(
        oldLayer.config.visConfig.colorRange,
        oldLayer.visConfigSettings.colorRange?.defaultValue
      )
    ) {
      newLayer.updateLayerVisConfig({
        colorRange: newLayer.visConfigSettings.colorRange.defaultValue
      });
    }

    // Contour uses scalar thresholds as legend-label keys. When leaving Contour,
    // retain only color-keyed labels while preserving the palette.
    const colorRange = newLayer.config.visConfig.colorRange;
    if (
      oldLayer.type === LAYER_TYPES.contour &&
      newType !== LAYER_TYPES.contour &&
      colorRange?.colorLegends
    ) {
      newLayer.updateLayerVisConfig({
        colorRange: {
          ...colorRange,
          colorLegends: Object.fromEntries(
            Object.entries(colorRange.colorLegends).filter(([color]) => colorMaybeToRGB(color))
          )
        }
      });
    }

    if (!AGGREGATION_COUNT_LAYER_TYPES.has(newType)) {
      // An empty count slot still carries the aggregate's styling.
      const textLabel = newLayer.config.textLabel.filter(label =>
        label.field ? !isPointCountLabel(label) : !fromCountLayer
      );
      if (textLabel.length !== newLayer.config.textLabel.length) {
        newLayer.updateLayerConfig({
          textLabel: textLabel.length ? textLabel : [{...DEFAULT_TEXT_LABEL}]
        });
      }
    }
    stateWithFilters = movePolygonFiltersToLayer(state, idx, newLayer);
    newLayer.updateLayerDomain(stateWithFilters.datasets);
  }

  const {clicked, hoverInfo} = state;

  let newState = {
    ...stateWithFilters,
    clicked: isPickFromLayer(oldLayer, clicked) ? undefined : clicked,
    hoverInfo: isPickFromLayer(oldLayer, hoverInfo) ? undefined : hoverInfo
  };

  const {layerData, layer} = calculateLayerData(newLayer, newState);
  newState = updateStateWithLayerAndData(newState, {layerData, layer, idx});

  if (layer.config.animation.enabled || oldLayer.config.animation.enabled) {
    newState = updateAnimationDomain(newState);
  }

  // update splitMap layer id
  if (state.splitMaps.length) {
    newState = {
      ...newState,
      splitMaps: newState.splitMaps.map(settings => {
        const {[oldId]: oldLayerMap, ...otherLayers} = settings.layers;
        return oldId in settings.layers
          ? {
              ...settings,
              layers: {
                ...otherLayers,
                [layer.id]: oldLayerMap
              }
            }
          : settings;
      })
    };
  }

  // update layerOrder with new id
  newState = {
    ...newState,
    layerOrder: replaceLayerEntryInLayerOrder(newState.layerOrder, oldLayer.id, newLayer.id)
  };

  return maybeFitManualLayerBounds(newState, oldLayer, layer, action.fitBounds);
}

/**
 * Bind visual channel fields to the dataset field of the same name.
 * `addDataToMap` and `layerVisualChannelConfigChange` often pass `{name, type}`
 * or processor fields whose valueAccessor is not bound to the KeplerTable, which
 * leaves strokeColorDomain at `[0, 1]` (kepler.gl #3061).
 */
function resolveVisualChannelFieldFromDataset(
  newConfig: VisStateActions.LayerVisualChannelConfigChangeUpdaterAction['newConfig'],
  dataset: KeplerTable | undefined,
  visualChannel: Layer['visualChannels'][string] | undefined
) {
  if (!dataset || !visualChannel) {
    return newConfig;
  }
  const incoming = newConfig[visualChannel.field];
  if (!incoming || typeof incoming !== 'object' || !incoming.name) {
    return newConfig;
  }
  const found = dataset.fields.find(fd => fd.name === incoming.name);
  if (!found) {
    return newConfig;
  }
  return {
    ...newConfig,
    [visualChannel.field]: found
  };
}

/**
 * Update layer visual channel
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.oldLayer layer to be updated
 * @param {Object} action.newConfig new visual channel config
 * @param {string} action.channel channel to be updated
 * @param {Object} action.newVisConfig (optional) visConfig to update along with it
 * @returns {Object} nextState
 * @public
 */
export function layerVisualChannelChangeUpdater(
  state: VisState,
  action: VisStateActions.LayerVisualChannelConfigChangeUpdaterAction
): VisState {
  const {oldLayer, newVisConfig, channel} = action;
  if (!oldLayer.config.dataId) {
    return state;
  }

  const dataset = state.datasets[oldLayer.config.dataId];
  const newConfig = resolveVisualChannelFieldFromDataset(
    action.newConfig,
    dataset,
    oldLayer.visualChannels[channel]
  );

  const idx = state.layers.findIndex(l => l.id === oldLayer.id);
  const visualChannel = oldLayer.visualChannels[channel];
  // Read the old field before updateLayerConfig, which may change the layer in place.
  const fieldChanged =
    Boolean(visualChannel) &&
    !newVisConfig &&
    Object.prototype.hasOwnProperty.call(newConfig, visualChannel.field) &&
    newConfig[visualChannel.field]?.name !== oldLayer.config[visualChannel.field]?.name;
  const patternFieldChanged =
    fieldChanged && visualChannel.channelScaleType === CHANNEL_SCALES.pattern;
  let newLayer = oldLayer.updateLayerConfig(newConfig);
  if (newVisConfig) newLayer = newLayer.updateLayerVisConfig(newVisConfig);
  if (patternFieldChanged) {
    // Pattern assignments name the old field's values: start the new field automatic again.
    const {scale, range} = visualChannel;
    if (newLayer.config[scale] === SCALE_TYPES.customOrdinal) {
      newLayer = newLayer.updateLayerConfig({[scale]: SCALE_TYPES.ordinal});
    }
    newLayer = newLayer.updateLayerVisConfig({
      [range]: {...newLayer.config.visConfig[range], patternMap: null}
    });
  }

  if (fieldChanged && visualChannel.channelScaleType === CHANNEL_SCALES.model) {
    // Model assignments name the old field's values too.
    newLayer = newLayer.updateLayerVisConfig({[visualChannel.range]: {modelMap: []}});
  }

  if (
    fieldChanged &&
    newLayer.config[visualChannel.field]?.type === ALL_FIELD_TYPES.real &&
    newLayer.config[visualChannel.scale] === SCALE_TYPES.customOrdinal
  ) {
    // Real fields only keep custom groups that were saved for them: let validation pick a scale.
    newLayer = newLayer.updateLayerConfig({[visualChannel.scale]: null});
  }

  newLayer.updateLayerVisualChannel(dataset, channel);

  // A custom ordinal colorMap names the old field's values, and values without a color are
  // transparent: assign the same colors to the new field's values.
  let customPalette: ColorRange | undefined;
  if (fieldChanged && visualChannel.channelScaleType === CHANNEL_SCALES.color) {
    const {field, scale, domain, range} = visualChannel;
    const colorRange = newLayer.config.visConfig[range];
    if (
      newLayer.config[field] &&
      newLayer.config[scale] === SCALE_TYPES.customOrdinal &&
      colorRange?.colorMap
    ) {
      customPalette = initCustomPaletteByCustomScale({
        scale: SCALE_TYPES.customOrdinal,
        field: newLayer.config[field],
        ordinalDomain: newLayer.config[domain],
        range: {...colorRange, colorMap: undefined},
        colorBreaks: null
      });
      newLayer = newLayer.updateLayerVisConfig({[range]: customPalette});
    }
  }

  // calling update animation domain first to merge all layer animation domain
  let updatedState = updateAnimationDomain(state);

  if (visualChannel?.channelScaleType === CHANNEL_SCALES.color && newConfig[visualChannel.field]) {
    // if color field changed, set customBreaks to false
    newLayer.updateLayerColorUI(visualChannel.range, {
      colorRangeConfig: {
        ...newLayer.config.colorUI[visualChannel.range].colorRangeConfig,
        customBreaks: false
      },
      // colorUI merges customPalette into the previous draft: clear the old field's metadata
      ...(customPalette
        ? {customPalette: {colorLegends: undefined, reversed: undefined, ...customPalette}}
        : {})
    });

    updatedState = {
      ...updatedState,
      layers: updatedState.layers.map(l => (l.id === oldLayer.id ? newLayer : l))
    };
  }

  const oldLayerData = updatedState.layerData[idx];
  const {layerData, layer} = calculateLayerData(newLayer, updatedState, oldLayerData);

  if (
    visualChannel?.channelScaleType === CHANNEL_SCALES.color &&
    newConfig[visualChannel?.scale] === SCALE_TYPES.customOrdinal &&
    !newVisConfig
  ) {
    // when switching to customOrdinal scale, create a customPalette in colorUI with updated colorDomain
    const customPalette = initCustomPaletteByCustomScale({
      scale: SCALE_TYPES.customOrdinal,
      field: layer.config[visualChannel.field],
      ordinalDomain: layer.config[layer.visualChannels[channel].domain],
      range: layer.config.visConfig[visualChannel.range],
      colorBreaks: null
    });
    // update colorRange with new customPalette
    layer.updateLayerColorUI(visualChannel.range, {
      showColorChart: true,
      colorRangeConfig: {
        ...layer.config.colorUI[visualChannel.range].colorRangeConfig,
        customBreaks: true
      },
      customPalette
    });
  }
  return updateStateWithLayerAndData(updatedState, {layerData, layer, idx});
}

function updateJenksDomainsForVisConfig(
  state: VisState,
  layer: Layer,
  dataId: Layer['config']['dataId'],
  newVisConfig: VisStateActions.LayerVisConfigChangeUpdaterAction['newVisConfig']
): void {
  // Jenks breaks depend on the number of colors. Recalculate the domain when
  // the color range of a Jenks channel changes.
  if (dataId) {
    const dataset = state.datasets[dataId];
    if (dataset) {
      Object.keys(layer.visualChannels).forEach(channelKey => {
        const channel = layer.visualChannels[channelKey];
        if (
          channel?.scale &&
          layer.config[channel.scale] === SCALE_TYPES.jenks &&
          channel.range &&
          Object.prototype.hasOwnProperty.call(newVisConfig, channel.range)
        ) {
          layer.updateLayerVisualChannel(dataset, channelKey);
        }
      });
    }
  }
}

function updateBitmapEditingForVisConfig(
  state: VisState,
  layer: Layer,
  idx: number,
  newVisConfig: VisStateActions.LayerVisConfigChangeUpdaterAction['newVisConfig']
): VisState {
  if (
    layer.type === 'bitmap' &&
    (newVisConfig.editWarp || newVisConfig.editBounds || newVisConfig.alignMode)
  ) {
    return {
      ...state,
      layers: state.layers.map((other, i) => {
        const {editWarp, editBounds, alignMode} = other.config.visConfig;
        if (i !== idx && other.type === 'bitmap' && (editWarp || editBounds || alignMode)) {
          return other.updateLayerVisConfig({editWarp: false, editBounds: false, alignMode: false});
        }
        return other;
      })
    };
  }

  return state;
}

function clearChangedDonutInteractions(
  state: VisState,
  layer: Layer,
  layerType: Layer['type'],
  dataChanged: boolean
): VisState {
  // Donut picks cache aggregate values in category order. Retain them for
  // label/color-only edits, but discard them when composition data changes.
  if (layerType !== 'donut' || !dataChanged) return state;
  return {
    ...state,
    clicked: isPickFromLayer(layer, state.clicked) ? undefined : state.clicked,
    hoverInfo: isPickFromLayer(layer, state.hoverInfo) ? undefined : state.hoverInfo
  };
}

function updateZarrAnimationForVisConfig(state: VisState, layer: Layer, props: string[]): VisState {
  return layer.type === 'zarr' && props.some(p => p === 'zarrAxis' || p === 'zarrVariable')
    ? updateAnimationDomain(state)
    : state;
}

/**
 * Update layer `visConfig`
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.oldLayer layer to be updated
 * @param {Object} action.newVisConfig new visConfig as a key value map: e.g. `{opacity: 0.8}`
 * @public
 */
export function layerVisConfigChangeUpdater(
  state: VisState,
  action: VisStateActions.LayerVisConfigChangeUpdaterAction
): VisState {
  const {oldLayer} = action;
  const idx = state.layers.findIndex(l => l.id === oldLayer.id);
  const props = Object.keys(action.newVisConfig);

  const newLayer =
    oldLayer.type === 'bitmap'
      ? oldLayer.updateLayerVisConfig(action.newVisConfig)
      : oldLayer.updateLayerConfig({
          visConfig: {...oldLayer.config.visConfig, ...action.newVisConfig}
        });

  updateJenksDomainsForVisConfig(state, newLayer, oldLayer.config.dataId, action.newVisConfig);
  const nextState = updateBitmapEditingForVisConfig(state, newLayer, idx, action.newVisConfig);

  if (newLayer.shouldCalculateLayerData(props)) {
    const oldLayerData = nextState.layerData[idx];
    const {layerData, layer} = calculateLayerData(newLayer, nextState, oldLayerData);
    const interactionState = clearChangedDonutInteractions(
      nextState,
      layer,
      newLayer.type,
      oldLayerData?.data !== layerData?.data
    );
    const updatedState = updateStateWithLayerAndData(interactionState, {layerData, layer, idx});
    return updateZarrAnimationForVisConfig(updatedState, newLayer, props);
  }

  return updateStateWithLayerAndData(nextState, {layer: newLayer, idx});
}

/**
 * Reset animation config current time to a specified value
 * @memberof visStateUpdaters
 * @public
 *
 */
export const setLayerAnimationTimeUpdater = <S extends VisState>(
  state: S,
  {value}: VisStateActions.SetLayerAnimationTimeUpdaterAction
): S => {
  const currentTime = Array.isArray(value) ? value[0] : value;
  const nextState = {
    ...state,
    animationConfig: {
      ...state.animationConfig,
      currentTime
    }
  };
  // update animation config for each layer
  return state.layers.reduce((accu, l) => {
    if (l.config.animation.enabled && l.type !== 'trip') {
      return layerAnimationChangeUpdater(accu, {oldLayer: l, prop: 'currentTime', currentTime});
    }
    return accu;
  }, nextState);
};

/**
 * Update filter property
 * @memberof visStateUpdaters
 * @public
 */
export function setFilterAnimationTimeUpdater(
  state: VisState,
  action: VisStateActions.SetFilterAnimationTimeUpdaterAction
): VisState {
  return setFilterUpdater(state, action);
}

/**
 * Update filter animation window
 * @memberof visStateUpdaters
 * @public
 */
export function setFilterAnimationWindowUpdater<S extends VisState>(
  state: S,
  {id, animationWindow}: VisStateActions.SetFilterAnimationWindowUpdaterAction
): S {
  const filter = state.filters.find(f => f.id === id);

  if (!filter) {
    return state;
  }

  const previousWindow = (filter as TimeRangeFilter).animationWindow;
  let nextFilter = {...filter, animationWindow} as Filter;

  // Entering or leaving interval playback snaps the window onto histogram bins.
  if (
    (filter.type === FILTER_TYPES.timeRange || filter.type === FILTER_TYPES.range) &&
    (previousWindow === ANIMATION_WINDOW.interval || animationWindow === ANIMATION_WINDOW.interval)
  ) {
    const adjusted = adjustValueToAnimationWindow(
      state,
      nextFilter as TimeRangeFilter | RangeFilter,
      getPlotBaseIndexByDataId(state.datasets, nextFilter, state.layers)
    );
    if (Array.isArray(adjusted.value) && adjusted.value.every(v => Number.isFinite(v))) {
      nextFilter = adjusted;
    }
  }

  const filterIndex = state.filters.indexOf(filter);
  if (filter.type === FILTER_TYPES.range) {
    return setFilterUpdater(
      state,
      setFilter(filterIndex, ['animationWindow', 'value'], [animationWindow, nextFilter.value])
    );
  }

  if (filter.type === FILTER_TYPES.timeRange && nextFilter.value !== filter.value) {
    // The window was snapped to a bin, so the filter's datasets have to be filtered again.
    // This also moves a linked layer timeline to the new window.
    const {plotType, value} = nextFilter;
    const syncTimelineMode = getSyncAnimationMode(nextFilter as TimeRangeFilter);
    return setFilterUpdater(
      state,
      setFilter(
        filterIndex,
        ['animationWindow', 'plotType', 'syncTimelineMode', 'value'],
        [animationWindow, plotType, syncTimelineMode, value]
      )
    );
  }

  const newState = {
    ...state,
    filters: swap_<Filter>(nextFilter)(state.filters)
  };

  if (filter.type !== FILTER_TYPES.timeRange) {
    return newState;
  }

  const newSyncTimelineMode = getSyncAnimationMode(nextFilter as TimeRangeFilter);
  return setTimeFilterTimelineModeUpdater(newState, {id, mode: newSyncTimelineMode});
}

/**
 * Apply a saved filter config to an existing filter
 * @memberof visStateUpdaters
 * @public
 */
export function applyFilterConfigUpdater(
  state: VisState,
  action: VisStateActions.ApplyFilterConfigUpdaterAction
): VisState {
  const {filterId, newFilter} = action;
  const oldFilter = state.filters.find(f => f.id === filterId);
  if (!oldFilter) {
    return state;
  }

  // Serialize the filters to only compare the saved properties
  const serializedOldFilter = serializeFilter(oldFilter, state.schema) ?? {config: {}};
  const serializedNewFilter = serializeFilter(newFilter, state.schema);
  if (!serializedNewFilter || isEqual(serializedOldFilter, serializedNewFilter)) {
    return state;
  }

  // If there are any changes to the filter, apply them
  const changed = pickChangedProps(serializedOldFilter, serializedNewFilter);
  delete changed['id']; // id should not be changed

  const filterIndex = state.filters.findIndex(f => f.id === filterId);
  if (filterIndex < 0) {
    return state;
  }
  return setFilterUpdater(
    state,
    setFilter(filterIndex, Object.keys(changed), Object.values(changed))
  );
}

/**
 * Update a filter property. See the [saved filter schema](../schemas/README.md#saved-filters-v1)
 * for field names and examples; the updater operates on live filter state.
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.idx `idx` of filter to be updated
 * @param {string|Array<string>} action.prop `prop` of filter, e.g. `dataId`, `name`, `value`
 * @param {any} action.value new value
 * @param {number} action.valueIndex (optional) index of the dataset, when updating a prop (`dataId`, `name`) that can be linked to multiple datasets
 * @public
 */
export function setFilterUpdater<S extends VisState>(
  state: S,
  action: VisStateActions.SetFilterUpdaterAction
): S {
  const {idx, valueIndex = 0} = action;
  const oldFilter = state.filters[idx];
  if (!oldFilter) {
    Console.error(`filters.${idx} is undefined`);
    return state;
  }
  if (
    Array.isArray(action.prop) &&
    (!Array.isArray(action.value) || action.prop.length !== action.value.length)
  ) {
    Console.error('Expecting value to be an array of the same length, since prop is an array');
    return state;
  }
  // convert prop and value to array
  const props = toArray(action.prop);
  const values = Array.isArray(action.prop) ? toArray(action.value) : [action.value];

  let newFilter = oldFilter;
  let newState = state;

  let datasetIdsToFilter: string[] = [];
  for (let i = 0; i < props.length; i++) {
    const prop = props[i];
    const value = values[i];
    // We currently do not support passing in name as an array into _updateFilterProp, so we call it multiple times with each name
    // See the comment in there as to what should be addressed
    let res;
    if (prop === 'name' && Array.isArray(value)) {
      // eslint-disable-next-line no-loop-func
      res = value.reduce((accu, v) => {
        return _updateFilterProp(accu, newFilter, prop, v, valueIndex);
      }, newState);
    } else {
      res = _updateFilterProp(newState, newFilter, prop, value, valueIndex);
    }
    newFilter = res.filter;
    newState = res.state;
    datasetIdsToFilter = datasetIdsToFilter.concat(res.datasetIdsToFilter);
  }

  newFilter = chartFilters.useCpuForBarRange(newFilter, newState.charts);
  const enlargedFilter = state.filters.find(f => f.view === FILTER_VIEW_TYPES.enlarged);

  if (enlargedFilter && enlargedFilter.id !== newFilter.id) {
    // there should be only one enlarged filter
    newFilter.view = FILTER_VIEW_TYPES.side;
  }

  // save new filters to newState
  newState = set(['filters', idx], newFilter, newState);

  // filter data
  const affectedDatasetIds = uniq(datasetIdsToFilter);
  const filteredDatasets = applyFiltersToDatasets(
    affectedDatasetIds,
    newState.datasets,
    newState.filters,
    newState.layers
  );

  newState = set(['datasets'], filteredDatasets, newState);

  // Update plots after filtering so they use the latest filtered indexes.
  // Other time filters need their cached bins invalidated for shared datasets.
  newState = updateFilterPlotsAfterFiltering(newState, affectedDatasetIds, idx);

  // dataId is an array
  // pass only the dataset we need to update
  const polygonLayerIds =
    getApplicationConfig().enablePolygonFilteredLayerDomains &&
    oldFilter.type === FILTER_TYPES.polygon &&
    newFilter.type === FILTER_TYPES.polygon
      ? new Set(
          props.every(prop => prop === FILTER_UPDATER_PROPS.layerId)
            ? xor(oldFilter.layerId ?? [], newFilter.layerId ?? [])
            : [...(oldFilter.layerId ?? []), ...(newFilter.layerId ?? [])]
        )
      : undefined;
  newState = updateLayerDomainData(
    newState,
    affectedDatasetIds,
    newFilter,
    polygonLayerIds,
    oldFilter
  );

  // If time range filter value was updated, adjust animation config
  if (
    newFilter.type === FILTER_TYPES.timeRange &&
    (props.includes('value') || props.includes(FILTER_UPDATER_PROPS.endName))
  ) {
    newState = adjustAnimationConfigWithFilter(newState, action.idx);
  }

  return newState;
}

/**
 * An end field changes the filter's own domain. While the filter is linked to the layer timeline,
 * its window can also cover the layers' time span, so fit the window to the merged domain.
 */
function _keepLayerTimelineWindow(
  previousFilter: TimeRangeFilter,
  filter: TimeRangeFilter,
  layerDomain: [number, number] | null
): TimeRangeFilter {
  const previousDomain = mergeTimeDomains([previousFilter.domain, layerDomain]);
  const domain = mergeTimeDomains([filter.domain, layerDomain]);
  return {
    ...filter,
    value: isEqual(previousFilter.value, previousDomain)
      ? domain
      : adjustValueToFilterDomain(previousFilter.value, {...filter, domain})
  };
}

function _updateFilterDataIdAtValueIndex(filter, valueIndex, value, datasets, filters) {
  const currentDataId = filter.dataId[valueIndex];
  if (currentDataId && value && filter.dataId.length > 1) {
    const fieldName = filter.name[valueIndex];
    const endFieldName = toArray(filter.endName)[valueIndex];
    const previousValue = filter.value;
    const nextDataIds = filter.dataId.slice();
    nextDataIds[valueIndex] = value;

    let nextFilter = removeFilterPlot(filter, currentDataId);
    nextFilter = set(['dataId'], nextDataIds, nextFilter);

    for (const prop of ['gpuChannel', 'gpuEndChannel']) {
      if (Array.isArray(nextFilter[prop])) {
        const nextChannels = nextFilter[prop].slice();
        nextChannels[valueIndex] = undefined;
        nextFilter = set([prop], nextChannels, nextFilter);
      }
    }

    const dataset = datasets[value];
    const field = dataset?.fields.find(candidate => candidate.name === fieldName);
    const canRebindField =
      field && (!filter.fieldType || areFilterFieldTypesCompatible(filter.fieldType, field.type));
    const {filter: reboundFilter} = canRebindField
      ? applyFilterFieldName(nextFilter, datasets, value, fieldName, valueIndex, {
          mergeDomain: true
        })
      : {filter: null};

    if (reboundFilter) {
      nextFilter = reboundFilter;
    } else {
      const nextNames = nextFilter.name.slice();
      const nextFieldIdx = nextFilter.fieldIdx.slice();
      nextNames[valueIndex] = '';
      nextFieldIdx[valueIndex] = -1;
      nextFilter = {
        ...nextFilter,
        name: nextNames,
        fieldIdx: nextFieldIdx,
        gpu: false
      };
    }

    if (endFieldName && nextFilter.type === FILTER_TYPES.timeRange) {
      const {filter: reboundEndFilter} = applyTimeFilterEndFieldName(
        nextFilter,
        datasets,
        value,
        endFieldName,
        valueIndex
      );
      if (reboundEndFilter) {
        nextFilter = reboundEndFilter;
      } else {
        const {filter: clearedEndFilter} = applyTimeFilterEndFieldName(
          nextFilter,
          datasets,
          value,
          null,
          valueIndex
        );
        nextFilter = clearedEndFilter || nextFilter;
      }
    }

    const domainSteps = mergeFilterDomain(nextFilter, datasets);
    nextFilter = {
      ...nextFilter,
      ...(domainSteps ? {domain: domainSteps.domain, step: domainSteps.step} : {})
    };

    if (nextFilter.gpu) {
      nextFilter = assignGpuChannel(setFilterGpuMode(nextFilter, filters), filters);
    }

    return {
      ...nextFilter,
      value: adjustValueToFilterDomain(previousValue, nextFilter)
    };
  }

  let newFilter = filter;
  if (currentDataId) {
    // if dataId already exist
    newFilter = _removeFilterDataIdAtValueIndex(filter, valueIndex, datasets);
  }
  if (value) {
    const nextValue = newFilter.dataId.slice();
    nextValue[valueIndex] = value;
    newFilter = set(['dataId'], nextValue, newFilter);
  }
  return newFilter;
}

function _removeFilterDataIdAtValueIndex(filter, valueIndex, datasets) {
  const dataId = filter.dataId[valueIndex];

  if (filter.dataId.length === 1 && valueIndex === 0) {
    // if remove the only dataId, create an empty filter instead;
    return getDefaultFilter({id: filter.id});
  }

  if (dataId) {
    filter = removeFilterPlot(filter, dataId);
  }

  for (const prop of [
    'dataId',
    'name',
    'fieldIdx',
    'gpuChannel',
    'endName',
    'endFieldIdx',
    'endMappedValue',
    'gpuEndChannel'
  ]) {
    if (Array.isArray(filter[prop])) {
      const nextVal = filter[prop].slice();
      nextVal.splice(valueIndex, 1);
      filter = set([prop], nextVal, filter);
    }
  }

  // mergeFieldDomain for the remaining fields
  const domainSteps = mergeFilterDomain(filter, datasets);

  const nextFilter = {
    ...filter,
    // value: nextValue,
    ...(domainSteps ? {domain: domainSteps?.domain, step: domainSteps?.step} : {})
  };

  const nextValue = adjustValueToFilterDomain(nextFilter.value, nextFilter);
  return {
    ...nextFilter,
    value: nextValue
  };
}

/** *
 * Updates a single property of a filter
 */
function _updateFilterProp(state, filter, prop, value, valueIndex, datasetIds?) {
  let datasetIdsToFilter: string[] = [];
  switch (prop) {
    // TODO: Next PR for UI if we update filterDataId, we need to consider two cases:
    // 1. dataId is empty: create a default filter
    // 2. Add a new dataset id
    case FILTER_UPDATER_PROPS.dataId: {
      const oldDataId = [...filter.dataId];
      filter = _updateFilterDataIdAtValueIndex(
        filter,
        valueIndex,
        value,
        state.datasets,
        state.filters
      );
      datasetIdsToFilter = uniq([...oldDataId, ...filter.dataId]);
      break;
    }
    case FILTER_UPDATER_PROPS.name: {
      // we are supporting the current functionality
      // TODO: Next PR for UI filter name will only update filter name but it won't have side effects
      // we are gonna use pair of datasets and fieldIdx to update the filter
      const datasetId = filter.dataId[valueIndex];
      const {filter: updatedFilter, dataset: newDataset} = applyFilterFieldName(
        filter,
        state.datasets,
        datasetId,
        value,
        valueIndex,
        {mergeDomain: filter.dataId.length > 1}
      );
      if (updatedFilter) {
        filter = updatedFilter;
        if (filter.gpu) {
          filter = setFilterGpuMode(filter, state.filters);
          filter = assignGpuChannel(filter, state.filters);
        }
        state = set(['datasets', datasetId], newDataset, state);
        // remove filter Plot at datasetId, so it will be recalculated
        filter = removeFilterPlot(filter, datasetId);

        datasetIdsToFilter = updatedFilter.dataId;
      }
      // only filter the current dataset
      break;
    }

    case FILTER_UPDATER_PROPS.endName: {
      const datasetId = filter.dataId[valueIndex];
      const {filter: updatedFilter, dataset: newDataset} = applyTimeFilterEndFieldName(
        filter,
        state.datasets,
        datasetId,
        value,
        valueIndex
      );
      if (updatedFilter) {
        filter = filter.syncedWithLayerTimeline
          ? _keepLayerTimelineWindow(
              filter,
              updatedFilter as TimeRangeFilter,
              state.animationConfig.domain
            )
          : updatedFilter;
        filter = setFilterGpuMode(filter, state.filters);
        filter = filter.gpu
          ? assignGpuChannel(filter, state.filters)
          : {...filter, gpuChannel: undefined, gpuEndChannel: undefined};
        state = set(['datasets', datasetId], newDataset, state);
        filter = removeFilterPlot(filter, datasetId);
        datasetIdsToFilter = updatedFilter.dataId;
      }
      break;
    }

    case 'inverted': {
      const supportsInversion = filter.dataId.every(
        datasetId => !state.datasets[datasetId]?.disableDataOperation
      );
      filter = {
        ...filter,
        inverted: supportsInversion && Boolean(value)
      };
      if (filter.inverted) {
        // GPU range tests can only keep values inside the window.
        filter = disableGpuIfInverted(filter);
      } else if (filterTypeUsesGpu(filter.type)) {
        filter = assignGpuChannel(
          setFilterGpuMode({...filter, gpu: true}, state.filters),
          state.filters
        );
      }
      datasetIdsToFilter = [...filter.dataId];
      break;
    }

    case FILTER_UPDATER_PROPS.layerId: {
      // We need to update only datasetId/s if we have added/removed layers
      // - check for layerId changes (XOR works because of string values)
      // if no differences between layerIds, don't do any filtering
      // @ts-ignore
      const layerIdDifference = xor(value, filter.layerId);

      const layerDataIds = uniq<string>(
        layerIdDifference
          .map(lid =>
            get(
              state.layers.find(l => l.id === lid),
              ['config', 'dataId']
            )
          )
          .filter(d => d) as string[]
      );

      // only filter datasetsIds
      datasetIdsToFilter = layerDataIds;

      // Update newFilter dataIds
      const newDataIds = uniq<string>(
        value
          ?.map(lid =>
            get(
              state.layers.find(l => l.id === lid),
              ['config', 'dataId']
            )
          )
          .filter(d => d) as string[]
      );

      filter = {
        ...filter,
        layerId: value,
        dataId: newDataIds
      };
      break;
    }

    default:
      filter = set([prop], value, filter);
      datasetIdsToFilter = [...filter.dataId];
      break;
  }

  return {filter, datasetIds, datasetIdsToFilter, state};
}
/* eslint-enable max-statements */

/**
 * Set the property of a filter plot
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.idx index of filter to be updated
 * @param {Object} action.newProp key value mapping of new prop `{yAxis: 'histogram'}`
 * @param {number} action.valueIndex (optional) index of the dataset, when the filter has several
 * @public
 */
export const setFilterPlotUpdater = (
  state: VisState,
  {idx, newProp}: VisStateActions.SetFilterPlotUpdaterAction
): VisState => {
  if (!state.filters[idx]) {
    Console.error(`filters[${idx}] is undefined`);
    return state;
  }
  let newFilter = state.filters[idx];
  const previousNumericInterval = newFilter.plotType?.numericInterval;

  for (const prop in newProp) {
    if (prop === 'plotType') {
      let plotTypeUpdate = newProp.plotType;
      if (plotTypeUpdate && Object.prototype.hasOwnProperty.call(plotTypeUpdate, 'groupBy')) {
        plotTypeUpdate = {
          ...plotTypeUpdate,
          groupBy: mergePlotGroupBy(newFilter.plotType?.groupBy, plotTypeUpdate.groupBy)
        };
      }
      newFilter = pick_('plotType')(merge_(plotTypeUpdate))(newFilter);
    } else if (prop === 'yAxis') {
      const chartType = newProp.yAxis ? PLOT_TYPES.lineChart : PLOT_TYPES.histogram;

      newFilter = pick_('plotType')(merge_({type: chartType}))(merge_(newProp)(newFilter));
    }
  }

  const numericIntervalChanged =
    newFilter.type === FILTER_TYPES.range &&
    newFilter.plotType?.numericInterval !== previousNumericInterval;
  if (numericIntervalChanged) {
    newFilter = {...(newFilter as RangeFilter), bins: undefined, lineChart: undefined};
  }

  newFilter = updateFilterPlot(state.datasets, newFilter, undefined, state.layers);

  const newState = {
    ...state,
    filters: state.filters.map((f, i) => (i === idx ? newFilter : f))
  };

  if (
    numericIntervalChanged &&
    newFilter.type === FILTER_TYPES.range &&
    newFilter.animationWindow === ANIMATION_WINDOW.interval
  ) {
    const adjusted = adjustValueToAnimationWindow(
      newState,
      newFilter as RangeFilter,
      getPlotBaseIndexByDataId(newState.datasets, newFilter, newState.layers)
    );
    if (Array.isArray(adjusted.value) && adjusted.value.every(Number.isFinite)) {
      return setFilterUpdater(newState, {idx, prop: 'value', value: adjusted.value});
    }
  }

  return newState;
};

/**
 * Add a new filter
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string|Array<string>} action.dataId dataset `id` this new filter is associated with
 * @param {string} action.id (optional) id of the new filter
 * @public
 */
export const addFilterUpdater = (
  state: VisState,
  action: VisStateActions.AddFilterUpdaterAction
): VisState =>
  !action.dataId
    ? state
    : {
        ...state,
        filters: [...state.filters, getDefaultFilter({dataId: action.dataId, id: action.id})]
      };

/**
 * Create or update a filter
 * @memberof visStateUpdaters
 * @public
 */
export const createOrUpdateFilterUpdater = (
  state: VisState,
  action: VisStateActions.CreateOrUpdateFilterUpdaterAction
): VisState => {
  const {id, dataId, field, value} = action;

  let newState = state;
  const originalIndex = newState.filters.findIndex(f => f.id === id);
  let filterIndex = originalIndex;
  if (!id && !dataId) {
    return newState;
  }
  if (originalIndex < 0 && dataId) {
    newState = addFilterUpdater(newState, {dataId});
    if (newState.filters.length !== state.filters.length + 1) {
      // No new filter was added
      return state;
    }
    // Here we are assuming that the filter was added at the end
    filterIndex = newState.filters.length - 1;
    newState.filters[filterIndex] = {
      ...newState.filters[filterIndex],
      ...(id ? {id} : null)
    };
  }

  // No need to update this if it's a newly created filter
  // First we make sure all the dataIds that fields refer to are updated
  if (originalIndex >= 0 && dataId) {
    // If the dataId is an array, we need to update each one individually as they need a correct valueIndex passed
    newState = (Array.isArray(dataId) ? dataId : [dataId]).reduce((accu, d, index) => {
      return setFilterUpdater(accu, {
        idx: filterIndex,
        prop: 'dataId',
        value: d,
        valueIndex: index
      });
    }, newState);
  }
  // Then we update the fields
  if (field) {
    // If the field is an array, we need to update each field individually as they need a correct valueIndex passed
    newState = (Array.isArray(field) ? field : [field]).reduce((accu, f, index) => {
      return setFilterUpdater(accu, {
        idx: filterIndex,
        prop: 'name',
        value: f,
        valueIndex: index
      });
    }, newState);
  }
  // Then we update the value separately
  if (value !== null && typeof value !== 'undefined') {
    newState = setFilterUpdater(newState, {idx: filterIndex, prop: 'value', value});
  }

  return newState;
};

/**
 * Set layer color palette ui state
 * @memberof visStateUpdaters
 * @public
 */
export const layerColorUIChangeUpdater = (
  state: VisState,
  {oldLayer, prop, newConfig}: VisStateActions.LayerColorUIChangeUpdaterAction
): VisState => {
  const oldVixConfig = oldLayer.config.visConfig[prop];
  const newLayer = oldLayer.updateLayerColorUI(prop, newConfig);
  const newVisConfig = newLayer.config.visConfig[prop];
  if (oldVixConfig !== newVisConfig) {
    return layerVisConfigChangeUpdater(state, {
      oldLayer,
      newVisConfig: {
        [prop]: newVisConfig
      }
    });
  }
  return {
    ...state,
    layers: state.layers.map(l => (l.id === oldLayer.id ? newLayer : l))
  };
};

/**
 * Start and end filter animation
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.idx idx of filter
 * @public
 */
export const toggleFilterAnimationUpdater = (
  state: VisState,
  action: VisStateActions.ToggleFilterAnimationUpdaterAction
): VisState => ({
  ...state,
  filters: state.filters.map((f, i) => (i === action.idx ? {...f, isAnimating: !f.isAnimating} : f))
});

export function isFilterAnimationConfig(
  config: VisStateActions.AnimationConfigUpdate
): config is VisStateActions.FilterAnimationConfigUpdate {
  return config.dataId !== undefined && config.animationWindow !== undefined;
}

/**
 * Set animation config: works with both layer animation and filter animation
 * @memberof visStateUpdaters
 * @public
 */
export function setAnimationConfigUpdater(
  state: VisState,
  action: VisStateActions.SetAnimationConfigUpdaterAction
): VisState {
  const {config} = action;
  if (isFilterAnimationConfig(config)) {
    // Find filter used for animation
    // Assuming there's only one filter used for animation, see setFilterViewUpdater
    const filter = state.filters.find(f => !isSideFilter(f));
    if (!filter) {
      return state;
    }
    const newFilter = {...filter, ...config};
    // Ignore updates meant for a filter on other datasets
    const configDataIds = toArray(newFilter.dataId);
    if (!toArray(filter.dataId).some(dataId => configDataIds.includes(dataId))) {
      return state;
    }
    // An animation update must not reassign the datasets the filter applies to
    newFilter.dataId = filter.dataId;
    return applyFilterConfigUpdater(state, applyFilterConfig(filter.id, newFilter));
  } else {
    return {
      ...state,
      animationConfig: {
        ...state.animationConfig,
        ...config
      }
    };
  }
}

/**
 * Start or pause layer animation
 * @memberof visStateUpdaters
 * @public
 */
export const toggleLayerAnimationUpdater = (
  state: VisState,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  action: VisStateActions.ToggleLayerAnimationUpdaterAction
): VisState => ({
  ...state,
  animationConfig: {
    ...state.animationConfig,
    isAnimating: !state.animationConfig.isAnimating
  }
});

/**
 * Hide and show layer animation control
 * @memberof visStateUpdaters
 * @public
 */
export const toggleLayerAnimationControlUpdater = (state: VisState): VisState => ({
  ...state,
  animationConfig: {
    ...state.animationConfig,
    hideControl: !state.animationConfig.hideControl
  }
});

/**
 * Change filter animation speed
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.idx `idx` of filter
 * @param {number} action.speed `speed` to change it to. `speed` is a multiplier
 * @public
 */
export const updateFilterAnimationSpeedUpdater = (
  state: VisState,
  action: VisStateActions.UpdateFilterAnimationSpeedUpdaterAction
): VisState => ({
  ...state,
  filters: state.filters.map((f, i) => (i === action.idx ? {...f, speed: action.speed} : f))
});

/**
 * Update animation speed with the vertical speed slider
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.speed the updated speed of the animation
 * @public
 */
export const updateLayerAnimationSpeedUpdater = (
  state: VisState,
  {speed}: VisStateActions.UpdateLayerAnimationSpeedUpdaterAction
): VisState => {
  return {
    ...state,
    animationConfig: {
      ...state.animationConfig,
      speed
    }
  };
};

/**
 * Move a filter between the sidebar and the floating widget.
 * @memberof visStateUpdaters
 * @public
 */
export const setFilterViewUpdater = (
  state: VisState,
  action: VisStateActions.SetFilterViewUpdaterAction
) => {
  const {view, idx} = action;
  const shouldResetOtherFiltersView = view === FILTER_VIEW_TYPES.enlarged;
  const shouldPauseOtherFilters =
    shouldResetOtherFiltersView && state.filters[idx]?.type === FILTER_TYPES.multiSelect;
  const filters = state.filters.map((f, i) =>
    i === idx
      ? {
          ...f,
          view
        }
      : shouldResetOtherFiltersView
      ? {
          ...f,
          view: FILTER_VIEW_TYPES.side,
          // A floating category replaces the timeline and its playback controls.
          ...(shouldPauseOtherFilters && f.isAnimating ? {isAnimating: false} : {})
        }
      : f
  );

  const openedFilter = filters[idx];
  if (view === FILTER_VIEW_TYPES.enlarged && openedFilter?.type === FILTER_TYPES.range) {
    const invalidatedFilter = toArray(openedFilter.dataId).reduce(removeFilterPlot, openedFilter);
    filters[idx] = updateFilterPlot(state.datasets, invalidatedFilter, undefined, state.layers);
  }

  return {
    ...state,
    filters
  };
};

/**
 * Toggles filter feature visibility
 * @memberof visStateUpdaters
 * @public
 */
export const toggleFilterFeatureUpdater = (
  state: VisState,
  action: VisStateActions.ToggleFilterFeatureUpdaterAction
): VisState => {
  const filter = state.filters[action.idx];
  const isVisible = get(filter, ['value', 'properties', 'isVisible']);

  let newState = setFilterUpdater(state, {
    idx: action.idx,
    prop: 'enabled',
    value: !isVisible
  });

  newState = setFilterUpdater(newState, {
    idx: action.idx,
    prop: 'value',
    value: featureToFilterValue(filter.value, filter.id, {
      isVisible: !isVisible
    })
  });

  return newState;
};

/**
 * Remove a filter
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.idx index of filter to be removed
 * @public
 */
export const removeFilterUpdater = (
  state: VisState,
  {idx}: VisStateActions.RemoveFilterUpdaterAction
): VisState => refreshAfterFilterRemoval(chartFilters.removeFilterSelection(state, idx));

function removePolygonFilterToSketch(
  state: VisState,
  idx: number,
  feature: Feature,
  selectSketch: boolean
): VisState {
  const nextState = removeFilterUpdater(state, {idx});
  if (!feature?.geometry) {
    return nextState;
  }

  const sketch = toSketchFeature(feature);
  return {
    ...nextState,
    editor: {
      ...nextState.editor,
      features: [...nextState.editor.features, sketch],
      selectedFeature: selectSketch ? sketch : nextState.editor.selectedFeature
    }
  };
}

function refreshAfterFilterRemoval<S extends VisState>(change: chartFilters.FilterRemoval<S>): S {
  const {state, removed, newFilters} = change;
  if (!removed.length) {
    return state;
  }
  const dataId =
    removed.length === 1 ? removed[0].dataId : uniq(removed.flatMap(filter => filter.dataId));
  const filteredDatasets = applyFiltersToDatasets(dataId, state.datasets, newFilters, state.layers);
  const selectedFilterId = getFilterIdInFeature(state.editor.selectedFeature);
  const newEditor = removed.some(filter => filter.id === selectedFilterId)
    ? {...state.editor, selectedFeature: null}
    : state.editor;

  let newState = set(['filters'], newFilters, state);
  newState = set(['datasets'], filteredDatasets, newState);
  newState = updateFilterPlotsAfterFiltering(newState, dataId);
  newState = set(['editor'], newEditor, newState);

  if (
    getApplicationConfig().enablePolygonFilteredLayerDomains &&
    removed.every(filter => filter.type === FILTER_TYPES.polygon)
  ) {
    const layerIds = new Set(removed.flatMap(filter => filter.layerId ?? []));
    return updateLayerDomainData(newState, dataId, removed[0], layerIds);
  }
  return updateAllLayerDomainData(newState, dataId);
}

/**
 * Add a new layer
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.config new layer config
 * @param {string} action.datasetId (optional) dataset id used for creating an empty layer
 * @public
 */
export const addLayerUpdater = (
  state: VisState,
  action: VisStateActions.AddLayerUpdaterAction
): VisState => {
  let newLayer;
  let newLayerData;
  if (action.config) {
    newLayer = createLayerFromConfig(state, action.config);
    if (!newLayer) {
      Console.warn(
        'Failed to create layer from config, it usually means the config is not be in correct format',
        action.config
      );
      return state;
    }

    const result = calculateLayerData(newLayer, state);
    newLayer = result.layer;
    newLayerData = result.layerData;
  } else {
    // create an empty layer with a specific dataset or a default one
    const defaultDataset = action.datasetId ?? Object.keys(state.datasets)[0];
    newLayer = new Layer({
      isVisible: true,
      isConfigActive: true,
      dataId: defaultDataset
    });
    newLayerData = {};
  }

  let newState = {
    ...state,
    layers: [...state.layers, newLayer],
    layerData: [...state.layerData, newLayerData],
    // add new layer at the top
    layerOrder: [newLayer.id, ...state.layerOrder],
    splitMaps: addNewLayersToSplitMap(state.splitMaps, newLayer)
  };

  if (newLayer.config.animation.enabled) {
    newState = updateAnimationDomain(newState);
  }

  return newState;
};

/**
 * remove layer
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.id id of layer to be removed
 * @public
 */
export function removeLayerUpdater<T extends VisState>(
  state: T,
  {id}: VisStateActions.RemoveLayerUpdaterAction
): T {
  const idx = Number.isFinite(id)
    ? // support older API, remove layer by idx
      Number(id)
    : state.layers.findIndex(l => l.id === id);
  if (idx < 0 || idx >= state.layers.length) {
    // invalid index
    Console.warn(`can not remove layer with invalid id|idx ${id}`);
    return state;
  }

  const {layers, layerData, layerOrder, clicked, hoverInfo} = state;
  const layerToRemove = layers[idx];
  const interactionConfig = state.interactionConfig
    ? removeLayerFromZoomOpacity(state.interactionConfig, layerToRemove.id)
    : state.interactionConfig;
  const newState = {
    ...state,
    layers: filterOutById(layerToRemove.id)(layers),
    layerData: removeElementAtIndex(idx)(layerData),
    layerOrder: removeElementFromLayerOrder(layerOrder, layerToRemove.id),
    clicked: isPickFromLayer(layerToRemove, clicked) ? undefined : clicked,
    hoverInfo: isPickFromLayer(layerToRemove, hoverInfo) ? undefined : hoverInfo,
    splitMaps: removeLayerFromSplitMaps(state.splitMaps, layerToRemove),
    // Only replace interactionConfig when a controller actually listed this layer.
    // Partial test states omit it, and adding the key would change that shape.
    ...(interactionConfig !== state.interactionConfig ? {interactionConfig} : {})
  };

  return updateAnimationDomain(
    removeChartsAndFilters(
      newState,
      chart => isLayerChartConfig(chart) && chart.layerId === layerToRemove.id
    )
  );
}

/**
 * Permanently remove a layer from the map, and drop it from the polygon filters that target it
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.id id of layer to be removed
 * @public
 */
// Reconcile polygon targets while the layer is still present so the existing filter updater can refilter its dataset.
// Internal layer parking uses removeLayerUpdater directly to preserve bindings.
export function removeLayerFromMapUpdater(
  state: VisState,
  action: VisStateActions.RemoveLayerUpdaterAction
): VisState {
  const layerId = Number.isFinite(action.id) ? state.layers[Number(action.id)]?.id : action.id;
  let nextState = state;
  if (typeof layerId === 'string' && state.filters) {
    for (let idx = state.filters.length - 1; idx >= 0; idx--) {
      const filter = state.filters[idx];
      if (filter.type !== FILTER_TYPES.polygon || !filter.layerId?.includes(layerId)) {
        continue;
      }
      const layerIds = filter.layerId.filter(id => id !== layerId);
      if (layerIds.length) {
        nextState = setFilterUpdater(nextState, {
          idx,
          prop: FILTER_UPDATER_PROPS.layerId,
          value: layerIds
        });
      } else {
        const isSelected = getFilterIdInFeature(nextState.editor.selectedFeature) === filter.id;
        nextState = removePolygonFilterToSketch(nextState, idx, filter.value, isSelected);
      }
    }
  }
  return removeLayerUpdater(nextState, action);
}

/**
 * Reorder layer
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Array<string>} action.order an array of layer ids and layer groups, the first one is at the bottom
 * @public
 */
export const reorderLayerUpdater = (
  state: VisState,
  {order}: VisStateActions.ReorderLayerUpdaterAction
): VisState => ({
  ...state,
  layerOrder: order
});

/**
 * Add a new layer group
 * @memberof visStateUpdaters
 * @public
 */
export const addLayerGroupUpdater = (
  state: VisState,
  action: VisStateActions.AddLayerGroupUpdaterAction
): VisState => {
  const layerGroup = getNewLayerGroup(action);
  let newLayerOrder = [...state.layerOrder];

  if (action.layerOrder) {
    action.layerOrder.forEach(layerId => {
      newLayerOrder = removeElementFromLayerOrder(newLayerOrder, layerId as string);
    });
  }

  return {
    ...state,
    layerOrder: addLayerOrGroupToLayerOrder(newLayerOrder, layerGroup)
  };
};

/**
 * Remove a layer group and all layers within it
 * @memberof visStateUpdaters
 * @public
 */
export const removeLayerGroupUpdater = (
  state: VisState,
  action: VisStateActions.RemoveLayerGroupUpdaterAction
): VisState => {
  const {id} = action;
  const layerGroupToRemove = getLayerGroupFromLayerOrder(state.layerOrder, id);
  if (!layerGroupToRemove) {
    return state;
  }

  const layerIdsToRemove = getFlatLayerOrder(layerGroupToRemove.layerOrder);
  let newState = {...state};

  layerIdsToRemove.forEach(layerId => {
    const idx = newState.layers.findIndex(l => l.id === layerId);
    if (idx >= 0) {
      newState = removeLayerFromMapUpdater(newState, {id: layerId});
    }
  });

  const newLayerOrder = removeElementFromLayerOrder(newState.layerOrder, layerGroupToRemove);
  return {
    ...newState,
    layerOrder: newLayerOrder
  };
};

// Keep the pre-toggle choices on the live group only. Saved maps keep their existing format.
const hiddenBeforeGroupToggle = Symbol('hiddenBeforeGroupToggle');

function hidesGroupMembers(group: LayerOrderGroup): boolean {
  // Animated groups mask the map at render time. Keep each child's own visibility
  // in its config so it can be restored on a show frame and survive saving.
  return (
    !group.isVisible &&
    !getLayerPropertyTransitions(group, VISIBILITY_PROPERTY.name, VISIBILITY_PROPERTY).length
  );
}

/**
 * Update a layer group (label, visibility, layer membership)
 * @memberof visStateUpdaters
 * @public
 */
export const updateLayerGroupUpdater = (
  state: VisState,
  action: VisStateActions.UpdateLayerGroupUpdaterAction
): VisState => {
  const {id, options} = action;
  const layerGroup = getLayerGroupFromLayerOrder(state.layerOrder, id);
  if (!layerGroup) {
    return state;
  }

  let newState = {...state};

  if (options.layerOrder) {
    newState.layerOrder = [...layerGroup.layerOrder, ...newState.layerOrder];
    options.layerOrder.forEach(layerId => {
      newState.layerOrder = removeElementFromLayerOrder(newState.layerOrder, layerId as string);
    });
  }

  const newLayerGroup: typeof layerGroup & {[hiddenBeforeGroupToggle]?: string[]} = {
    ...layerGroup,
    ...options
  };

  const wasHidingMembers = hidesGroupMembers(layerGroup);
  const hideMembers = hidesGroupMembers(newLayerGroup);
  const restoreMembers =
    wasHidingMembers &&
    !hideMembers &&
    (newLayerGroup.isVisible || newLayerGroup[hiddenBeforeGroupToggle] !== undefined);

  if ((hideMembers && !wasHidingMembers) || restoreMembers) {
    const layerIds = new Set(getFlatLayerOrder(newLayerGroup.layerOrder));
    if (restoreMembers) {
      for (const id of newLayerGroup[hiddenBeforeGroupToggle] ?? []) {
        layerIds.delete(id);
      }
      delete newLayerGroup[hiddenBeforeGroupToggle];
    } else {
      newLayerGroup[hiddenBeforeGroupToggle] = state.layers
        .filter(layer => layerIds.has(layer.id) && !layer.config.isVisible)
        .map(layer => layer.id);
    }

    newState = newState.layers.reduce((acc, layer) => {
      if (!layerIds.has(layer.id)) return acc;
      const next = layerConfigChangeUpdater(acc, {
        oldLayer: layer,
        newConfig: {isVisible: restoreMembers}
      });
      // A group toggle does not reassign an existing member to another map pane.
      return acc.splitMaps.some(map => layer.id in map.layers)
        ? {...next, splitMaps: acc.splitMaps}
        : next;
    }, newState);
  }

  const newLayerOrder = updateLayerGroupInLayerOrder(newState.layerOrder, newLayerGroup);
  return {
    ...newState,
    layerOrder: newLayerOrder
  };
};

/**
 * Add a layer to a layer group
 * @memberof visStateUpdaters
 * @public
 */
export const addLayerToLayerGroupUpdater = (
  state: VisState,
  action: VisStateActions.AddLayerToLayerGroupUpdaterAction
): VisState => {
  const {layerGroupId, layerId} = action;
  const layerGroup = getLayerGroupFromLayerOrder(state.layerOrder, layerGroupId);
  const layer = state.layers.find(l => l.id === layerId);
  if (!layerGroup || !layer) {
    return state;
  }

  if (layerGroup.layerOrder.find(entry => entry === layerId)) {
    return state;
  }

  const newGroupLayerOrder = addLayerOrGroupToLayerOrder(layerGroup.layerOrder, layerId);
  return updateLayerGroupUpdater(state, {
    id: layerGroupId,
    options: {layerOrder: newGroupLayerOrder}
  });
};

/**
 * Remove a layer from a layer group
 * @memberof visStateUpdaters
 * @public
 */
export const removeLayerFromLayerGroupUpdater = (
  state: VisState,
  action: VisStateActions.RemoveLayerFromLayerGroupUpdaterAction
): VisState => {
  const {layerGroupId, layerId} = action;
  const layerGroup = getLayerGroupFromLayerOrder(state.layerOrder, layerGroupId);
  if (!layerGroup) {
    return state;
  }

  const newLayerGroupOrder = removeElementFromLayerOrder(layerGroup.layerOrder, layerId);
  return updateLayerGroupUpdater(state, {
    id: layerGroupId,
    options: {layerOrder: newLayerGroupOrder}
  });
};

/**
 * Swap layer order entries between root and groups
 * @memberof visStateUpdaters
 * @public
 */
// eslint-disable-next-line complexity
export const swapLayerOrderEntriesUpdater = (
  state: VisState,
  action: VisStateActions.SwapLayerOrderEntriesUpdaterAction
): VisState => {
  const {originLayerId, destinationLayerId, originLayerGroupId, destinationLayerGroupId} = action;

  if (!originLayerGroupId && !destinationLayerGroupId) {
    const originIndex = state.layerOrder.findIndex(entry =>
      typeof entry === 'string' ? entry === originLayerId : entry.id === originLayerId
    );
    if (destinationLayerId && originIndex !== -1) {
      const destinationIndex = state.layerOrder.findIndex(entry =>
        typeof entry === 'string' ? entry === destinationLayerId : entry.id === destinationLayerId
      );
      if (destinationIndex !== -1) {
        const newLayerOrder = arrayMove(state.layerOrder, originIndex, destinationIndex);
        return {...state, layerOrder: newLayerOrder};
      }
    }
  }

  if (originLayerGroupId && !destinationLayerGroupId) {
    let newLayerOrder = removeElementFromLayerOrder(state.layerOrder, originLayerId);
    if (destinationLayerId) {
      const destinationIndex = newLayerOrder.findIndex(entry =>
        typeof entry === 'string' ? entry === destinationLayerId : false
      );
      newLayerOrder.splice(destinationIndex === -1 ? 0 : destinationIndex, 0, originLayerId);
    } else {
      newLayerOrder = [...newLayerOrder, originLayerId];
    }
    return {...state, layerOrder: newLayerOrder};
  }

  if (originLayerGroupId && destinationLayerGroupId) {
    if (originLayerGroupId === destinationLayerGroupId) {
      const layerGroup = getLayerGroupFromLayerOrder(state.layerOrder, originLayerGroupId);
      if (!layerGroup) return state;
      const originIndex = layerGroup.layerOrder.findIndex(entry =>
        typeof entry === 'string' ? entry === originLayerId : entry.id === originLayerId
      );
      if (originIndex === -1) return state;
      if (destinationLayerId) {
        const destIndex = layerGroup.layerOrder.findIndex(entry =>
          typeof entry === 'string' ? entry === destinationLayerId : entry.id === destinationLayerId
        );
        if (destIndex === -1) return state;
        const newGroupLayerOrder = arrayMove(layerGroup.layerOrder, originIndex, destIndex);
        const newLayerOrder = updateLayerGroupInLayerOrder(state.layerOrder, {
          ...layerGroup,
          layerOrder: newGroupLayerOrder
        });
        return {...state, layerOrder: newLayerOrder};
      }
      return state;
    }

    // Cross-group move: remove from origin, then add to destination
    const layerOrder = removeElementFromLayerOrder(state.layerOrder, originLayerId);
    let newState = addLayerToLayerGroupUpdater(
      {...state, layerOrder},
      {layerId: originLayerId, layerGroupId: destinationLayerGroupId}
    );

    if (destinationLayerId) {
      const layerGroup = getLayerGroupFromLayerOrder(newState.layerOrder, destinationLayerGroupId);
      if (!layerGroup) return state;
      const originIndex = layerGroup.layerOrder.findIndex(entry => entry === originLayerId);
      const destIndex = layerGroup.layerOrder.findIndex(entry => entry === destinationLayerId);
      if (originIndex !== -1 && destIndex !== -1) {
        const newGroupLayerOrder = arrayMove(layerGroup.layerOrder, originIndex, destIndex);
        newState = {
          ...newState,
          layerOrder: updateLayerGroupInLayerOrder(newState.layerOrder, {
            ...layerGroup,
            layerOrder: newGroupLayerOrder
          })
        };
      }
    }
    return newState;
  }

  if (!originLayerGroupId && destinationLayerGroupId) {
    const layerOrder = removeElementFromLayerOrder(state.layerOrder, originLayerId);
    return addLayerToLayerGroupUpdater(
      {...state, layerOrder},
      {layerId: originLayerId, layerGroupId: destinationLayerGroupId}
    );
  }

  return state;
};

/**
 * duplicate layer
 * @memberof visStateUpdaters
 * @public
 */
export const duplicateLayerUpdater = (
  state: VisState,
  {id}: VisStateActions.DuplicateLayerUpdaterAction
): VisState => {
  const idx = Number.isFinite(id)
    ? // support older API, remove layer by idx
      Number(id)
    : state.layers.findIndex(l => l.id === id);
  if (idx < 0 || !state.layers[idx]) {
    Console.warn(`layer ${idx} not found in layerOrder`);
    return state;
  }

  const {layers} = state;
  const original = layers[idx];

  const originalLayerOrderIdx = getIndexFromLayerEntryId(state.layerOrder, original.id);
  let newLabel = `Copy of ${original.config.label}`;
  let postfix = 0;
  // eslint-disable-next-line no-loop-func
  while (layers.find(l => l.config.label === newLabel)) {
    newLabel = `Copy of ${original.config.label} ${++postfix}`;
  }

  // collect layer config from original
  const loadedLayer = serializeLayer(original, state.schema);

  // assign new id and label to copied layer
  if (!loadedLayer?.config) {
    return state;
  }
  loadedLayer.config.label = newLabel;
  loadedLayer.id = generateHashId(LAYER_ID_LENGTH);

  // add layer to state
  let nextState = addLayerUpdater(state, {config: loadedLayer});
  // retrieve newly created layer
  const newLayer = nextState.layers[nextState.layers.length - 1];

  // Check if the original layer is inside a group
  const parentGroup = findParentGroupForLayer(state.layerOrder, original.id);

  if (parentGroup) {
    // Layer is inside a group - remove the prepended id from root and insert into the group
    const layerOrderWithoutPrepended = nextState.layerOrder.slice(1);
    const idxInGroup = parentGroup.layerOrder.findIndex(e => e === original.id);
    const newGroupLayerOrder = arrayInsert(parentGroup.layerOrder, idxInGroup, newLayer.id);
    const updatedGroup = {...parentGroup, layerOrder: newGroupLayerOrder};
    const newLayerOrder = updateLayerGroupInLayerOrder(layerOrderWithoutPrepended, updatedGroup);
    nextState = reorderLayerUpdater(nextState, {order: newLayerOrder});
  } else {
    // Layer is at root level - use original index-based insertion
    const newLayerOrder = arrayInsert(
      nextState.layerOrder.slice(1, nextState.layerOrder.length),
      originalLayerOrderIdx,
      newLayer.id
    );
    nextState = reorderLayerUpdater(nextState, {order: newLayerOrder});
  }

  // Polygon filters are scoped to layer ids, so a copy must explicitly inherit
  // the original's targets. Reuse the normal filter updater to rebuild its data.
  for (const [filterIdx, filter] of state.filters.entries()) {
    if (filter.type === FILTER_TYPES.polygon && filter.layerId?.includes(original.id)) {
      nextState = setFilterUpdater(nextState, {
        idx: filterIdx,
        prop: FILTER_UPDATER_PROPS.layerId,
        value: [...filter.layerId, newLayer.id]
      });
    }
  }

  return updateAnimationDomain(nextState);
};

/**
 * Add a new effect
 * @memberof visStateUpdaters
 * @public
 */
export const addEffectUpdater = (
  state: VisState,
  action: VisStateActions.AddEffectUpdaterAction
): VisState => {
  if (
    action.config?.type === LIGHT_AND_SHADOW_EFFECT.type &&
    state.effects.some(effect => effect.type === LIGHT_AND_SHADOW_EFFECT.type)
  ) {
    Console.warn(`Can't add more than one ${LIGHT_AND_SHADOW_EFFECT.name} effect`);
    return state;
  }

  if (
    action.config?.type === DISTANCE_FOG_TYPE &&
    state.effects.some(
      effect => effect.type === DISTANCE_FOG_TYPE || effect.type === SURFACE_FOG_TYPE
    )
  ) {
    Console.warn("Can't add more than one fog effect");
    return state;
  }

  if (
    action.config?.type === SURFACE_FOG_TYPE &&
    state.effects.some(
      effect => effect.type === SURFACE_FOG_TYPE || effect.type === DISTANCE_FOG_TYPE
    )
  ) {
    Console.warn("Can't add more than one fog effect");
    return state;
  }

  const newEffect = createEffect(action.config);

  // collapse configurators for other effects
  state.effects.forEach(effect => effect.setProps({isConfigActive: false}));

  const effects = [...state.effects, newEffect];
  const effectOrder = fixEffectOrder(effects, [newEffect.id, ...state.effectOrder]);

  return {
    ...state,
    effects,
    effectOrder
  };
};

/**
 * remove effect
 * @memberof visStateUpdaters
 * @public
 */
export const removeEffectUpdater = (
  state: VisState,
  {id}: VisStateActions.RemoveEffectUpdaterAction
): VisState => {
  const idx = state.effects.findIndex(l => l.id === id);
  if (idx < 0 || idx >= state.effects.length) {
    Console.warn(`can not remove effect with invalid id ${id}`);
    return state;
  }

  const {effects, effectOrder} = state;
  const effectToRemove = effects[idx];
  return {
    ...state,
    // @ts-expect-error fixed in ts
    effects: filterOutById(effectToRemove.id)(effects),
    effectOrder: effectOrder.filter(effectId => effectId !== effectToRemove.id)
  };
};

/**
 * Reorder effect
 * @memberof visStateUpdaters
 * @public
 */
export const reorderEffectUpdater = (
  state: VisState,
  {order}: VisStateActions.ReorderEffectUpdaterAction
): VisState => ({
  ...state,
  effectOrder: fixEffectOrder(state.effects, [...order])
});

/**
 * Update effect
 * @memberof visStateUpdaters
 * @public
 */
export const updateEffectUpdater = (
  state: VisState,
  {id, props}: VisStateActions.UpdateEffectUpdaterAction
): VisState => {
  const idx = state.effects.findIndex(l => l.id === id);
  if (idx < 0 || idx >= state.effects.length) {
    Console.warn(`can not update effect with invalid id ${id}`);
    return state;
  }

  let effectOrder = state.effectOrder;
  if (props.id !== undefined && props.id !== id) {
    const idx2 = state.effects.findIndex(l => l.id === props.id);
    if (idx2 >= 0) {
      Console.warn(`can not update effect with existing effect id ${id}`);
      return state;
    }

    effectOrder = effectOrder.map(effectOrderId =>
      effectOrderId === id ? (props.id as string) : effectOrderId
    );
  }

  const effect = state.effects[idx];
  const nextParams = props.parameters;
  // A timestamp-only no-op still used to allocate a new visState (setProps
  // mutates in place). That retriggered nested react-redux connect subscribers
  // while dragging the Light & Shadow day-time slider until React threw
  // "Maximum update depth exceeded".
  if (
    nextParams &&
    Object.keys(props).length === 1 &&
    Object.keys(nextParams).length === 1 &&
    nextParams.timestamp != null &&
    nextParams.timestamp === effect.parameters.timestamp
  ) {
    return state;
  }

  const newEffects = [...state.effects];
  newEffects[idx].setProps(props);

  return {
    ...state,
    effects: newEffects,
    effectOrder
  };
};

function isLayerChartConfig(chart: ChartConfig): chart is LayerChartConfig {
  return chart.type === 'layerChart';
}

function mergeChartConfig(chart: ChartConfig, props: Partial<ChartConfig>): ChartConfig {
  return {
    ...chart,
    ...props,
    display: {
      ...chart.display,
      ...(props.display || {})
    },
    chartDisplay: {
      ...chart.chartDisplay,
      ...((props as ChartConfig).chartDisplay || {})
    }
  } as ChartConfig;
}

function axisFieldIfPresent<T extends {field?: {name: string} | null; title?: string | null}>(
  axis: T | undefined,
  fieldNames: Set<string>
): T | undefined {
  if (!axis?.field?.name || fieldNames.has(axis.field.name)) {
    return axis;
  }
  return {...axis, field: null, title: null};
}

function dropMissingChartFields(
  chart: ChartConfig,
  dataset: {fields?: {name: string}[]} | undefined
): ChartConfig {
  const fieldNames = new Set((dataset?.fields || []).map(field => field.name));
  const next = chart as ChartConfig & {
    xAxis?: {field?: {name: string} | null};
    yAxis?: {field?: {name: string} | null};
    axis?: {field?: {name: string} | null};
    groupBy?: {field?: {name: string} | null};
    value?: {field?: {name: string} | null};
  };
  return mergeChartConfig(chart, {
    xAxis: axisFieldIfPresent(next.xAxis, fieldNames),
    yAxis: axisFieldIfPresent(next.yAxis, fieldNames),
    axis: axisFieldIfPresent(next.axis, fieldNames),
    groupBy: axisFieldIfPresent(next.groupBy, fieldNames),
    value: axisFieldIfPresent(next.value, fieldNames)
  } as Partial<ChartConfig>);
}

function removeChartsAndFilters<T extends VisState>(
  state: T,
  shouldRemove: (chart: ChartConfig) => boolean
): T {
  const charts = state.charts || [];
  const removed = charts.filter(shouldRemove);
  if (!removed.length) {
    return state;
  }
  const removedIds = new Set(removed.map(chart => chart.id));
  const nextState = {
    ...state,
    charts: charts.filter(chart => !removedIds.has(chart.id))
  };
  return refreshAfterFilterRemoval(chartFilters.removeChartFilters(nextState, removed));
}

/**
 * Add a chart
 * @memberof visStateUpdaters
 * @public
 */
export const addChartUpdater = (
  state: VisState,
  {chart}: VisStateActions.AddChartUpdaterAction
): VisState => {
  if (!chart?.id) {
    return state;
  }
  if ((state.charts || []).some(existing => existing.id === chart.id)) {
    return state;
  }
  return {
    ...state,
    charts: [
      ...(state.charts || []).map(existing => ({
        ...existing,
        display: {
          ...existing.display,
          isConfigActive: false,
          isJsonEditorActive: false
        }
      })),
      {
        ...chart,
        display: {
          ...chart.display,
          isConfigActive: chart.display?.isConfigActive ?? false
        }
      }
    ]
  };
};

/**
 * Update a chart
 * @memberof visStateUpdaters
 * @public
 */
export const updateChartUpdater = (
  state: VisState,
  {id, props}: VisStateActions.UpdateChartUpdaterAction
): VisState => {
  const idx = (state.charts || []).findIndex(chart => chart.id === id);
  if (idx < 0) {
    return state;
  }
  const prev = state.charts[idx];
  const dataIdChanged = props.dataId !== undefined && props.dataId !== prev.dataId;
  const layerIdChanged =
    isLayerChartConfig(prev) &&
    typeof (props as LayerChartConfig).layerId === 'string' &&
    (props as LayerChartConfig).layerId !== prev.layerId;
  let next = mergeChartConfig(prev, props);
  if (dataIdChanged || layerIdChanged) {
    const dataId = next.dataId || undefined;
    next = dropMissingChartFields(next, dataId ? state.datasets[dataId] : undefined);
    if (next.crossFilter?.enabled) {
      next = mergeChartConfig(next, {
        crossFilter: {...next.crossFilter, enabled: false, value: {}, fieldNames: {}}
      });
    }
  }
  return refreshAfterFilterRemoval(chartFilters.updateChartSelection(state, idx, next));
};

/**
 * Remove a chart and any cross-filter it owns
 * @memberof visStateUpdaters
 * @public
 */
export const removeChartUpdater = (
  state: VisState,
  {id}: VisStateActions.RemoveChartUpdaterAction
): VisState => removeChartsAndFilters(state, chart => chart.id === id);

// ANNOTATION UPDATERS

function makeNewAnnotation(config?: AnnotationPropsPartial): Annotation {
  const labelBackground = normalizeAnnotationLabelBackground(config?.labelBackground);
  const propertyTransitions = normalizeLayerPropertyTransitions(config?.propertyTransitions);
  const kind = config?.kind ?? INITIAL_ANNOTATION_KIND;
  const providedAngle = Number.isFinite((config as any)?.angle) ? (config as any).angle : undefined;
  const derivedFromAngle =
    providedAngle != null ? textPlacementFromAngle(providedAngle) : undefined;
  const textSide =
    config?.textSide ??
    derivedFromAngle?.side ??
    (kind === AnnotationKind.TEXT || kind === AnnotationKind.RULER
      ? undefined
      : INITIAL_ANNOTATION_TEXT_SIDE);
  const textVerticalPosition =
    config?.textVerticalPosition ??
    derivedFromAngle?.vertical ??
    (kind === AnnotationKind.TEXT || kind === AnnotationKind.RULER
      ? undefined
      : INITIAL_ANNOTATION_TEXT_VERTICAL_POSITION);
  const elevation =
    kind === AnnotationKind.POINT
      ? normalizeAnnotationElevation((config as any)?.elevation, config?.anchorPoint ?? [0, 0])
      : undefined;
  const verticalScale =
    kind === AnnotationKind.POINT
      ? normalizeAnnotationVerticalScale((config as any)?.verticalScale)
      : undefined;
  const base = {
    ...(verticalScale ? {verticalScale} : {}),
    ...(elevation ? {elevation} : {}),
    id: config?.id ?? generateHashId(6),
    kind,
    ...normalizeAnnotationCaption({...config, kind}),
    isVisible: config?.isVisible ?? true,
    ...(propertyTransitions !== undefined ? {propertyTransitions} : {}),
    autoSize: config?.autoSize ?? true,
    autoSizeY: config?.autoSizeY ?? true,
    anchorPoint: config?.anchorPoint ?? ([0, 0] as [number, number]),
    label: config?.label ?? 'New Annotation',
    ...(labelBackground ? {labelBackground} : {}),
    ...(config?.editorState ? {editorState: config.editorState} : {}),
    lineColor: config?.lineColor ?? INITIAL_ANNOTATION_LINE_COLOR,
    lineWidth: config?.lineWidth ?? INITIAL_ANNOTATION_LINE_WIDTH,
    textWidth: config?.textWidth ?? INITIAL_ANNOTATION_TEXT_WIDTH,
    textHeight: config?.textHeight ?? INITIAL_ANNOTATION_TEXT_HEIGHT,
    textVerticalAlign: config?.textVerticalAlign ?? ('bottom' as const),
    ...(textSide ? {textSide} : {}),
    ...(textVerticalPosition ? {textVerticalPosition} : {}),
    mapIndex: config?.showOnBothMaps ? 0 : config?.mapIndex,
    ...(config?.showOnBothMaps && {showOnBothMaps: true})
  };

  const defaultAngle =
    textSide && textVerticalPosition
      ? ANNOTATION_ANGLE_BY_PLACEMENT[`${textSide}-${textVerticalPosition}`]
      : INITIAL_ANNOTATION_ANGLE;

  switch (kind) {
    case AnnotationKind.POINT:
      return {
        ...base,
        kind: AnnotationKind.POINT,
        armLength: (config as any)?.armLength ?? INITIAL_ANNOTATION_ARM_LENGTH,
        angle: providedAngle ?? defaultAngle
      };
    case AnnotationKind.ARROW:
      return {
        ...base,
        kind: AnnotationKind.ARROW,
        armLength: (config as any)?.armLength ?? INITIAL_ANNOTATION_ARM_LENGTH,
        angle: providedAngle ?? defaultAngle
      };
    case AnnotationKind.CIRCLE:
      return {
        ...base,
        kind: AnnotationKind.CIRCLE,
        armLength: (config as any)?.armLength ?? INITIAL_ANNOTATION_ARM_LENGTH,
        angle: providedAngle ?? defaultAngle,
        radiusInMeters: (config as any)?.radiusInMeters ?? 1000
      };
    case AnnotationKind.RULER: {
      const rulerStyle = normalizeRulerStyle((config as Partial<RulerAnnotation>)?.rulerStyle);
      const lineStyle = normalizeAnnotationLineStyle(
        (config as Partial<RulerAnnotation>)?.lineStyle
      );
      const waypoints = normalizeRulerWaypoints((config as Partial<RulerAnnotation>)?.waypoints);
      const smoothing = normalizeRulerSmoothing((config as Partial<RulerAnnotation>)?.smoothing);
      const segmentCurvature = normalizeRulerSegmentCurvature(
        (config as Partial<RulerAnnotation>)?.segmentCurvature,
        (waypoints?.length ?? 0) + 1
      );
      const anchorPoint = base.anchorPoint;
      const shifted = addMetersToLngLat(anchorPoint, [
        INITIAL_ANNOTATION_RULER_LENGTH_METERS,
        0,
        0
      ]);
      const altitude = anchorPoint[2];
      const defaultEndPoint =
        altitude !== undefined && Number.isFinite(altitude)
          ? ([shifted[0], shifted[1], altitude] as [number, number, number])
          : ([shifted[0], shifted[1]] as [number, number]);
      return {
        ...base,
        kind: AnnotationKind.RULER,
        endPoint: (config as any)?.endPoint ?? defaultEndPoint,
        ...(waypoints ? {waypoints} : {}),
        ...(smoothing ? {smoothing} : {}),
        ...(segmentCurvature ? {segmentCurvature} : {}),
        showCustomText: (config as any)?.showCustomText ?? true,
        showDistance: (config as any)?.showDistance ?? true,
        ...(rulerStyle ? {rulerStyle} : {}),
        ...(lineStyle ? {lineStyle} : {})
      };
    }
    case AnnotationKind.TEXT:
    default:
      return {
        ...base,
        kind: AnnotationKind.TEXT
      };
  }
}

/**
 * Add a new annotation
 * @memberof visStateUpdaters
 * @public
 */
export const addAnnotationUpdater = (
  state: VisState,
  action: VisStateActions.AddAnnotationUpdaterAction
): VisState => {
  const newAnnotation = makeNewAnnotation(action.config);
  return {
    ...state,
    annotations: [newAnnotation, ...state.annotations],
    selectedAnnotationId: newAnnotation.id,
    isEditingAnnotationText: true
  };
};

/**
 * Remove an annotation
 * @memberof visStateUpdaters
 * @public
 */
export const removeAnnotationUpdater = (
  state: VisState,
  {id}: VisStateActions.RemoveAnnotationUpdaterAction
): VisState => {
  return {
    ...state,
    annotations: state.annotations.filter(a => a.id !== id),
    interactionConfig: removeLayerFromZoomOpacity(
      state.interactionConfig,
      getZoomOpacityAnnotationTargetId(id)
    ),
    selectedAnnotationId: state.selectedAnnotationId === id ? null : state.selectedAnnotationId,
    isEditingAnnotationText:
      state.selectedAnnotationId === id ? false : state.isEditingAnnotationText
  };
};

/**
 * Update an annotation
 * @memberof visStateUpdaters
 * @public
 */
export const updateAnnotationUpdater = (
  state: VisState,
  {id, config}: VisStateActions.UpdateAnnotationUpdaterAction
): VisState => {
  const idx = state.annotations.findIndex(a => a.id === id);
  if (idx < 0) {
    Console.warn(`can not update annotation with invalid id ${id}`);
    return state;
  }
  const prev = state.annotations[idx];
  let nextAnnotation = {...prev, ...config} as Annotation;
  if (config.showOnBothMaps === true) {
    nextAnnotation.mapIndex = 0;
  } else if (config.mapIndex !== undefined || config.showOnBothMaps === false) {
    delete nextAnnotation.showOnBothMaps;
  }
  if (config.kind && config.kind !== prev.kind) {
    nextAnnotation = makeNewAnnotation(nextAnnotation);
  }
  if (Object.prototype.hasOwnProperty.call(config, 'propertyTransitions')) {
    const propertyTransitions = normalizeLayerPropertyTransitions(config.propertyTransitions);
    if (propertyTransitions === undefined) delete nextAnnotation.propertyTransitions;
    else nextAnnotation.propertyTransitions = propertyTransitions;
  }

  const background = normalizeAnnotationLabelBackground(nextAnnotation.labelBackground);
  if (background) nextAnnotation.labelBackground = background;
  else delete nextAnnotation.labelBackground;
  if (nextAnnotation.kind === AnnotationKind.RULER) {
    const style = normalizeRulerStyle(nextAnnotation.rulerStyle);
    if (style) nextAnnotation.rulerStyle = style;
    else delete nextAnnotation.rulerStyle;
    const lineStyle = normalizeAnnotationLineStyle(nextAnnotation.lineStyle);
    if (lineStyle) nextAnnotation.lineStyle = lineStyle;
    else delete nextAnnotation.lineStyle;
    const waypoints = normalizeRulerWaypoints(nextAnnotation.waypoints);
    if (waypoints) nextAnnotation.waypoints = waypoints;
    else delete nextAnnotation.waypoints;
    const smoothing = normalizeRulerSmoothing(nextAnnotation.smoothing);
    if (smoothing) nextAnnotation.smoothing = smoothing;
    else delete nextAnnotation.smoothing;
    const segmentCurvature = normalizeRulerSegmentCurvature(
      nextAnnotation.segmentCurvature,
      (nextAnnotation.waypoints?.length ?? 0) + 1
    );
    if (segmentCurvature) nextAnnotation.segmentCurvature = segmentCurvature;
    else delete nextAnnotation.segmentCurvature;
  }
  const elevation =
    nextAnnotation.kind === AnnotationKind.POINT
      ? normalizeAnnotationElevation(nextAnnotation.elevation, nextAnnotation.anchorPoint)
      : undefined;
  delete (nextAnnotation as any).elevation;
  if (elevation && nextAnnotation.kind === AnnotationKind.POINT)
    nextAnnotation.elevation = elevation;
  const verticalScale =
    nextAnnotation.kind === AnnotationKind.POINT
      ? normalizeAnnotationVerticalScale(nextAnnotation.verticalScale)
      : undefined;
  delete (nextAnnotation as any).verticalScale;
  if (verticalScale && nextAnnotation.kind === AnnotationKind.POINT)
    nextAnnotation.verticalScale = verticalScale;
  const caption = normalizeAnnotationCaption(nextAnnotation);
  delete nextAnnotation.viewport;
  delete nextAnnotation.readout;
  Object.assign(nextAnnotation, caption);

  const newAnnotations = [...state.annotations];
  newAnnotations[idx] = nextAnnotation;
  return {
    ...state,
    annotations: newAnnotations
  };
};

/**
 * Duplicate an annotation
 * @memberof visStateUpdaters
 * @public
 */
export const duplicateAnnotationUpdater = (
  state: VisState,
  {id}: VisStateActions.DuplicateAnnotationUpdaterAction
): VisState => {
  const original = state.annotations.find(a => a.id === id);
  if (!original) {
    Console.warn(`can not duplicate annotation with invalid id ${id}`);
    return state;
  }
  const newAnnotation = {
    ...cloneDeep(original),
    id: generateHashId(6),
    label: `Copy of ${original.label}`
  };
  return {
    ...state,
    annotations: [newAnnotation, ...state.annotations],
    selectedAnnotationId: newAnnotation.id,
    isEditingAnnotationText: false
  };
};

/**
 * Set selected annotation
 * @memberof visStateUpdaters
 * @public
 */
export const setSelectedAnnotationUpdater = (
  state: VisState,
  {id, isEditingText}: VisStateActions.SetSelectedAnnotationUpdaterAction
): VisState => {
  if (
    id === state.selectedAnnotationId &&
    (isEditingText ?? false) === state.isEditingAnnotationText
  ) {
    return state;
  }
  return {
    ...state,
    selectedAnnotationId: id,
    isEditingAnnotationText: isEditingText ?? false
  };
};

/**
 * Remove a dataset and all layers, filters, tooltip configs that based on it
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.dataId dataset id
 * @public
 */
export function removeDatasetUpdater<T extends VisState>(
  state: T,
  action: VisStateActions.RemoveDatasetUpdaterAction
): T {
  const {dataId: datasetKey} = action;
  const {datasets} = state;

  if (!datasets[datasetKey]) {
    return state;
  }

  // Derived tables are snapshots: keep them when a source dataset is deleted.
  // Only drop in-progress group-by / join drafts that referenced this dataset.
  const nextState = removeOpsForDatasets(state, [datasetKey]) as T;
  return removeSingleDatasetUpdater(nextState, datasetKey);
}

const DISPOSE_DATASETS_TASK = Task.fromPromise(
  (datasets: KeplerTable[]) => Promise.allSettled(datasets.map(async d => d.dispose?.())),
  'DISPOSE_DATASETS_TASK'
);

/** Let tables that left the map free what they keep outside of the state. */
function disposeDatasets<T extends VisState>(state: T, datasets: KeplerTable[]): T {
  const disposable = datasets.filter(d => typeof d?.dispose === 'function');
  return disposable.length
    ? withTask(
        state,
        // The task middleware needs an action to dispatch. No reducer handles this one.
        DISPOSE_DATASETS_TASK(disposable).map(() => ({type: '@@kepler.gl/DATASETS_DISPOSED'}))
      )
    : state;
}

function removeSingleDatasetUpdater<T extends VisState>(state: T, datasetKey: string): T {
  const {datasets} = state;
  if (!datasets[datasetKey]) {
    return state;
  }

  const {
    layers,
    datasets: {[datasetKey]: removedDataset, ...newDatasets}
  } = state;

  const layersToRemove = layers.filter(l => l.config.dataId === datasetKey).map(l => l.id);

  const pendingDatasetReplacements = {...state.pendingDatasetReplacements};
  delete pendingDatasetReplacements[datasetKey];
  let newState = layersToRemove.reduce((accu, id) => removeLayerUpdater(accu, {id}), {
    ...disposeDatasets(state, [removedDataset]),
    datasets: newDatasets,
    ...(state.pendingDatasetReplacements ? {pendingDatasetReplacements} : {})
  });

  const filters: Filter[] = [];
  const detachedFilters: Filter[] = [];
  for (const filter of newState.filters) {
    if (!filter.dataId.includes(datasetKey)) {
      filters.push(filter);
    } else if (filter.dataId.some(id => id !== datasetKey)) {
      // A malformed filter can list the same dataset more than once.
      const nextFilter = filter.dataId.reduceRight(
        (accu, id, valueIndex) =>
          id === datasetKey ? _removeFilterDataIdAtValueIndex(accu, valueIndex, datasets) : accu,
        filter
      );
      filters.push(nextFilter);
      detachedFilters.push(nextFilter);
    }
  }

  newState = {...newState, filters};

  // Detaching a dataset can change the domain and value of a synced filter,
  // so apply it again to the datasets that still use it.
  const affectedDatasetIds = uniq(detachedFilters.flatMap(filter => filter.dataId));
  if (affectedDatasetIds.length) {
    newState = {
      ...newState,
      datasets: applyFiltersToDatasets(
        affectedDatasetIds,
        newState.datasets,
        filters,
        newState.layers
      )
    };
    newState = updateFilterPlotsAfterFiltering(newState, affectedDatasetIds);
    for (const filter of detachedFilters) {
      newState = updateAllLayerDomainData(newState, filter.dataId, filter);
    }
  }

  return removeChartsAndFilters(
    removeDatasetFromInteractionConfig(newState, {dataId: datasetKey}),
    chart => {
      if (chart.dataId === datasetKey) {
        return true;
      }
      if (isLayerChartConfig(chart)) {
        return layersToRemove.includes(chart.layerId);
      }
      return false;
    }
  );
}

function removeDatasetFromInteractionConfig(state, {dataId}) {
  let {interactionConfig} = state;
  const {tooltip} = interactionConfig;
  if (tooltip) {
    const {config} = tooltip;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const {[dataId]: fields, ...fieldsToShow} = config.fieldsToShow;
    interactionConfig = {
      ...interactionConfig,
      tooltip: {...tooltip, config: {...config, fieldsToShow}}
    };
  }

  return {...state, interactionConfig};
}
/**
 * update layer blending mode
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.mode one of `additive`, `normal` and `subtractive`
 * @public
 */
export const updateLayerBlendingUpdater = (
  state: VisState,
  action: VisStateActions.UpdateLayerBlendingUpdaterAction
): VisState => ({
  ...state,
  layerBlending: action.mode
});

/**
 * update overlay blending mode
 * @memberof visStateUpdaters
 * @public
 */
export const updateOverlayBlendingUpdater = (
  state: VisState,
  action: VisStateActions.UpdateOverlayBlendingUpdaterAction
): VisState => ({
  ...state,
  overlayBlending: action.mode
});

/**
 * Display dataset table in a modal
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.dataId dataset id to show in table
 * @public
 */
export const showDatasetTableUpdater = (
  state: VisState,
  action: VisStateActions.ShowDatasetTableUpdaterAction
): VisState => {
  return {
    ...state,
    editingDataset: action.dataId
  };
};

/**
 * Add custom color for datasets and layers
 * @memberof visStateUpdaters
 * @public
 */
export const updateTableColorUpdater = (
  state: VisState,
  action: VisStateActions.UpdateDatasetColorUpdater
): VisState => {
  return updateDatasetPropsUpdater(state, {dataId: action.dataId, props: {color: action.newColor}});
};

/**
 * reset visState to initial State
 * @memberof visStateUpdaters
 * @public
 */
export const resetMapConfigUpdater = (state: VisState): VisState =>
  disposeDatasets(
    {
      ...INITIAL_VIS_STATE,
      ...state.initialState,
      initialState: state.initialState
    },
    Object.values(state.datasets || {})
  );

/**
 * Replace the credits authored for this map
 * @memberof visStateUpdaters
 * @public
 */
export const setAdditionalAttributionsUpdater = (
  state: VisState,
  action: ReturnType<typeof VisStateActions.setAdditionalAttributions>
): VisState => ({
  ...state,
  additionalAttributions: normalizeAdditionalAttributions(action.payload)
});

/**
 * Replace the ordered collection of saved camera bookmarks
 * @memberof visStateUpdaters
 * @public
 */
export const setCameraBookmarksUpdater = (
  state: VisState,
  action: ReturnType<typeof VisStateActions.setCameraBookmarks>
): VisState => ({...state, cameraBookmarks: normalizeCameraBookmarks(action.payload)});

/**
 * Replace the single authored camera tour; null removes it
 * @memberof visStateUpdaters
 * @public
 */
export const setCameraTourUpdater = (
  state: VisState,
  action: ReturnType<typeof VisStateActions.setCameraTour>
): VisState => ({...state, cameraTour: normalizeCameraTour(action.payload)});

/**
 * Propagate `visState` reducer with a new configuration. Current config will be override.
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.payload map config to be propagated
 * @param {Object} action.payload.config saved config `{visState, mapState, mapStyle}`
 * @param {Object} action.payload.options `{keepExistingConfig: true | false}`
 * @public
 */
export const receiveMapConfigUpdater = (
  state: VisState,
  {
    payload: {config = {}, options = {}}
  }: {
    type?: typeof ActionTypes.RECEIVE_MAP_CONFIG;
    payload: ReceiveMapConfigPayload;
  }
): VisState => {
  if (!config.visState) {
    return state;
  }

  const {keepExistingConfig} = options;

  // reset config if keepExistingConfig is falsy
  let mergedState = !keepExistingConfig
    ? {
        ...resetMapConfigUpdater(state),
        additionalAttributions: [],
        cameraBookmarks: [],
        cameraTour: null
      }
    : state;
  for (const merger of state.mergers) {
    if (isValidMerger(merger) && hasPropsToMerge(config.visState, merger.prop)) {
      mergedState = merger.merge(
        mergedState,
        getPropValueToMerger(config.visState, merger.prop, merger.toMergeProp),
        // fromConfig
        true
      );
    }
  }

  return mergedState;
};

/**
 * Trigger layer hover event with hovered object
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.info Object hovered, returned by deck.gl
 * @param {number} action.mapIndex (optional) index of the split map
 * @public
 */
export const layerHoverUpdater = (
  state: VisState,
  action: VisStateActions.OnLayerHoverUpdaterAction
): VisState => ({
  ...state,
  hoverInfo: {
    // deck.gl info is mutable
    ...rememberPickedLayer(state.layers, action.info),
    ...(Number.isFinite(action.mapIndex) ? {mapIndex: action.mapIndex} : {})
  }
});

/* eslint-enable max-statements */

/**
 * Update `interactionConfig`
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.config the changed interaction, e.g. `{id: 'tooltip', enabled: true, config}`
 * @public
 */
export function interactionConfigChangeUpdater(
  state: VisState,
  action: VisStateActions.InteractionConfigChangeUpdaterAction
): VisState {
  const {config} = action;

  const interactionConfig = {
    ...state.interactionConfig,
    ...{[config.id]: config}
  };

  // Don't enable tooltip and brush at the same time
  // but coordinates can be shown at all time
  const contradict = ['brush', 'tooltip'];

  if (
    contradict.includes(config.id) &&
    config.enabled &&
    !state.interactionConfig[config.id].enabled
  ) {
    // only enable one interaction at a time
    contradict.forEach(k => {
      if (k !== config.id) {
        interactionConfig[k] = {...interactionConfig[k], enabled: false};
      }
    });
  }

  const newState = {
    ...state,
    interactionConfig
  };

  if (config.id === 'geocoder' && !config.enabled) {
    return removeDatasetUpdater(newState, {dataId: GEOCODER_DATASET_NAME});
  }

  if (config.id === 'geocoder') {
    const geocoderLayer = newState.layers.find(layer => layer.id === GEOCODER_LAYER_ID);
    if (geocoderLayer) {
      return layerConfigChangeUpdater(newState, {
        oldLayer: geocoderLayer,
        newConfig: {color: config.config.color ?? GEOCODER_ICON_COLOR}
      });
    }
  }

  return newState;
}

/**
 * Trigger layer click event with clicked object
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.info Object clicked, returned by deck.gl
 * @public
 */
export const layerClickUpdater = (
  state: VisState,
  action: VisStateActions.OnLayerClickUpdaterAction
): VisState => ({
  ...state,
  mousePos: state.interactionConfig.coordinate.enabled
    ? {
        ...state.mousePos,
        pinned: state.mousePos.pinned ? null : cloneDeep(state.mousePos)
      }
    : state.mousePos,
  clicked: action.info?.picked ? rememberPickedLayer(state.layers, action.info) : null
});

/**
 * Trigger map click event, unselect clicked object
 * @memberof visStateUpdaters
 * @public
 */
export const mapClickUpdater = (
  state: VisState,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  action: VisStateActions.OnMapClickUpdaterAction
): VisState => {
  return {
    ...state,
    clicked: null
  };
};

/**
 * Trigger map move event
 * @memberof visStateUpdaters
 * @public
 */
export const mouseMoveUpdater = (
  state: VisState,
  {evt}: VisStateActions.OnMouseMoveUpdaterAction
): VisState => {
  if (Object.values(state.interactionConfig).some(config => config.enabled)) {
    return {
      ...state,
      mousePos: {
        ...state.mousePos,
        ...(Array.isArray(evt.point) ? {mousePosition: [...evt.point]} : {}),
        ...(Array.isArray(evt.lngLat) ? {coordinate: [...evt.lngLat]} : {})
      }
    };
  }

  return state;
};
/**
 * Toggle visibility of a layer for a split map
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.payload index of the split map to close
 * @public
 */
export const toggleSplitMapUpdater = (
  state: VisState,
  action: MapStateActions.ToggleSplitMapUpdaterAction
): VisState =>
  state.splitMaps && state.splitMaps.length === 0
    ? {
        ...state,
        // maybe we should use an array to store state for a single map as well
        // if current maps length is equal to 0 it means that we are about to split the view
        splitMaps: computeSplitMapLayers(state.layers, {duplicate: false})
      }
    : closeSpecificMapAtIndex(state, action);

/**
 * Toggle visibility of a layer in a split map
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {number} action.mapIndex index of the split map
 * @param {string} action.layerId id of the layer
 * @public
 */
export const toggleLayerForMapUpdater = (
  state: VisState,
  {mapIndex, layerId}: VisStateActions.ToggleLayerForMapUpdaterAction
): VisState => {
  const {splitMaps} = state;

  return {
    ...state,
    splitMaps: splitMaps.map((sm, i) =>
      i === mapIndex
        ? {
            ...splitMaps[i],
            layers: {
              ...splitMaps[i].layers,
              // if layerId not in layers, set it to visible
              [layerId]: !splitMaps[i].layers[layerId]
            }
          }
        : sm
    )
  };
};

const HYDRATE_EXTERNALLY_HOSTED_DATASET_TASK = Task.fromPromiseWithProgress(
  ({arg, onProgress}: {arg: ProtoDataset; onProgress: (progress: RemoteLoadProgress) => void}) =>
    hydrateExternallyHostedDataset(arg, {onProgress}),
  'HYDRATE_EXTERNALLY_HOSTED_DATASET_TASK'
);

const FAIL_CREATE_DATASET_TASK = Task.fromPromise(async (message: string) => {
  throw new Error(message);
}, 'FAIL_CREATE_DATASET_TASK');

const LOAD_REMOTE_ZIP_TASK = Task.fromPromiseWithProgress(
  ({arg, onProgress}) =>
    loadRemoteZipDatasets(arg.dataset, onProgress, arg.loaders, arg.loadOptions, arg.hasDataset),
  'LOAD_REMOTE_ZIP_TASK'
);

function getDatasetProgressId(dataset: ProtoDataset, index = 0): string {
  if (typeof dataset.info?.id === 'string' && dataset.info.id) {
    return dataset.info.id;
  }
  if (typeof dataset.metadata?.source === 'string' && dataset.metadata.source) {
    return dataset.metadata.source;
  }
  return `dataset-${index}`;
}

function createNewDataEntryTask(
  dataset: ProtoDataset,
  datasets: Datasets,
  progressId: string,
  state: VisState
) {
  if (!needsExternallyHostedHydrate(dataset)) {
    return createNewDataEntry(dataset, datasets);
  }
  const onProgress = (progress: RemoteLoadProgress) =>
    setLoadingProgress(
      progressId,
      Math.round((progress?.percent ?? 0) * 100),
      progress?.phase === 'processing' ? 'processing' : undefined
    );
  if (dataset.metadata?.expandArchive) {
    return LOAD_REMOTE_ZIP_TASK({
      arg: {
        dataset,
        loaders: state.loaders,
        loadOptions: state.loadOptions,
        hasDataset: (id: string) => Boolean(state.datasets[id])
      },
      onProgress
    }).chain((members: Array<FileCacheItem | Error>) =>
      Task.allSettled(
        members.map(member =>
          member instanceof Error
            ? FAIL_CREATE_DATASET_TASK(member.message)
            : createNewDataEntry(member, datasets)?.bimap(
                table => table,
                error => new Error(`${member.info.label}: ${error.message || error}`)
              ) || FAIL_CREATE_DATASET_TASK(`Invalid dataset: ${member.info.label}`)
        )
      )
    );
  }
  return HYDRATE_EXTERNALLY_HOSTED_DATASET_TASK({arg: dataset, onProgress}).chain(hydrated => {
    const task = createNewDataEntry(hydrated, datasets);
    return (
      task ||
      FAIL_CREATE_DATASET_TASK('Failed to create a new dataset due to data verification errors')
    );
  });
}

function clearLoadingProgress(state: VisState, ids?: string[]): VisState {
  const current = state.loadingProgress || {};
  const processing = state.loadingProcessing || {};
  if (!Object.keys(current).length && !Object.keys(processing).length) {
    return state;
  }
  if ((state.loadingIndicatorValue || 0) <= 0) {
    return {...state, loadingProgress: {}, loadingProcessing: {}};
  }
  if (!ids?.length) {
    return state;
  }
  const next = {...current};
  const nextProcessing = {...processing};
  ids.forEach(id => {
    delete next[id];
    delete nextProcessing[id];
  });
  return {...state, loadingProgress: next, loadingProcessing: nextProcessing};
}

function patchDatasetMetadata(dataset: Datasets[string], patch: Record<string, unknown>) {
  return copyTableAndUpdate(dataset, {
    metadata: {
      ...dataset.metadata,
      ...patch
    }
  });
}

async function refreshExternallyHostedTable({
  arg: metadata,
  onProgress
}: {
  arg: {
    source: string;
    format?: string;
    size?: number;
    etag?: string;
    lastModified?: string;
    csvHeader?: string[];
  };
  onProgress: (progress: {loaded: number; total?: number; percent: number}) => void;
}) {
  // Fetch only. Do not mutate the Redux table here: progress events copy it, and
  // the success updater applies the snapshot to whatever instance is in the store.
  return loadExternallyHostedDataset({...metadata, onProgress, bypassCache: true});
}

const REFRESH_EXTERNALLY_HOSTED_DATASET_TASK = Task.fromPromiseWithProgress(
  refreshExternallyHostedTable,
  'REFRESH_EXTERNALLY_HOSTED_DATASET_TASK'
);

function isDatasetBeingReplaced(state: VisState, dataId: string): boolean {
  return Object.entries(state.pendingDatasetReplacements || {}).some(
    ([originalId, {targetId}]) => originalId === dataId || targetId === dataId
  );
}

/**
 * Re-fetch an externally hosted dataset and replace its table contents in place.
 * Layers and filters are kept when field names match.
 * @memberof visStateUpdaters
 * @public
 */
export function refreshDatasetUpdater(
  state: VisState,
  {dataId}: VisStateActions.RefreshDatasetUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (
    !dataset ||
    dataset.type !== DatasetType.EXTERNALLY_HOSTED ||
    typeof dataset.metadata?.source !== 'string'
  ) {
    return state;
  }
  if (dataset.metadata?.refreshStatus === 'loading' || isDatasetBeingReplaced(state, dataId)) {
    return state;
  }

  const nextDataset = patchDatasetMetadata(dataset, {
    refreshStatus: 'loading',
    refreshError: undefined,
    refreshProgress: undefined
  });

  return withTask(
    {
      ...state,
      datasets: {
        ...state.datasets,
        [dataId]: nextDataset
      }
    },
    REFRESH_EXTERNALLY_HOSTED_DATASET_TASK({
      arg: {
        source: nextDataset.metadata.source as string,
        format: getRemoteSourceFormat(nextDataset.metadata),
        csvHeader: nextDataset.fields.map(field => field.name),
        size: typeof nextDataset.metadata.size === 'number' ? nextDataset.metadata.size : undefined,
        etag: typeof nextDataset.metadata.etag === 'string' ? nextDataset.metadata.etag : undefined,
        lastModified:
          typeof nextDataset.metadata.lastModified === 'string'
            ? nextDataset.metadata.lastModified
            : undefined
      },
      onProgress: progress =>
        refreshDatasetProgress(dataId, Math.round((progress?.percent ?? 0) * 100))
    }).bimap(
      result => refreshDatasetSuccess(dataId, result),
      (error: Error) => refreshDatasetError(dataId, error)
    )
  );
}

/**
 * Record download progress for an in-flight remote dataset refresh.
 * @memberof visStateUpdaters
 * @public
 */
export function refreshDatasetProgressUpdater(
  state: VisState,
  {dataId, percent}: VisStateActions.RefreshDatasetProgressUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset || dataset.metadata?.refreshStatus !== 'loading') {
    return state;
  }
  const nextPercent = Number.isFinite(percent)
    ? Math.max(0, Math.min(100, Math.round(percent)))
    : 0;
  if (dataset.metadata?.refreshProgress === nextPercent) {
    return state;
  }
  return {
    ...state,
    datasets: {
      ...state.datasets,
      [dataId]: patchDatasetMetadata(dataset, {refreshProgress: nextPercent})
    }
  };
}

function fieldNamesEqual(current: {name: string}[], incoming?: {name: string}[] | null): boolean {
  if (!incoming?.length) {
    return true;
  }
  if (current.length !== incoming.length) {
    return false;
  }
  return current.every((field, i) => field.name === incoming[i].name);
}

/**
 * A feed can briefly omit fields. Reject only snapshots that would break a
 * filter or field encoding; unrelated changes still use the existing rebind path.
 */
function getMissingRefreshBindings(
  state: VisState,
  dataId: string,
  incoming: {name: string}[]
): string[] {
  const current = new Set(state.datasets[dataId].fields.map(field => field.name));
  const next = new Set(incoming.map(field => field.name));
  const missing = new Set<string>();
  const check = (name: string | null | undefined) => {
    if (name && current.has(name) && !next.has(name)) missing.add(name);
  };
  for (const filter of state.filters) {
    const index = filter.dataId.indexOf(dataId);
    if (index >= 0 && filter.type !== FILTER_TYPES.polygon) {
      check(filter.name[index]);
      if (filter.type === FILTER_TYPES.timeRange) {
        check(toArray(filter.endName)[index]);
        if (index === 0) {
          check(filter.yAxis?.name);
          check(filter.plotType?.groupBy?.fieldName);
        }
      }
    }
  }
  for (const layer of state.layers) {
    if (layer.config.dataId !== dataId) continue;
    Object.values(layer.config.columns).forEach(column => check(column.value));
    if (layer.type === 'point') {
      check(layer.config.visConfig.fillOpacityField);
      if (layer.config.visConfig.drawOrderEnabled) check(layer.config.visConfig.drawOrderField);
    }
    Object.values(layer.visualChannels).forEach(({field}) => check(layer.config[field]?.name));
    layer.config.textLabel?.forEach(label =>
      getTextLabelFields(label.field).forEach(({name}) => check(name))
    );
  }
  return [...missing];
}

/**
 * When a remote snapshot changes column names, old layer fieldIdx / filter names
 * can point at the wrong column. Re-bind by name and drop configs that no longer fit.
 */
function rebindLayersAndFiltersAfterSchemaChange(
  state: VisState,
  dataId: string,
  datasets: VisState['datasets']
): VisState {
  const dataset = datasets[dataId];
  const nextLayers: Layer[] = [];
  const droppedLayers: Layer[] = [];

  state.layers.forEach(layer => {
    if (layer.config.dataId !== dataId) {
      nextLayers.push(layer);
      return;
    }
    const rebound = validateExistingLayerWithData(dataset, state.layerClasses, layer, state.schema);
    if (rebound?.isValidToSave()) {
      nextLayers.push(rebound);
    } else {
      droppedLayers.push(layer);
    }
  });

  let nextLayerOrder = state.layerOrder;
  let nextSplitMaps = state.splitMaps;
  droppedLayers.forEach(layer => {
    nextLayerOrder = removeElementFromLayerOrder(nextLayerOrder, layer.id);
    nextSplitMaps = removeLayerFromSplitMaps(nextSplitMaps, layer);
  });

  const nextLayerData = nextLayers.map(layer => {
    const oldIdx = state.layers.findIndex(oldLayer => oldLayer.id === layer.id);
    return oldIdx >= 0 ? state.layerData[oldIdx] : {};
  });

  const filtersForDataset = state.filters.filter(filter => toArray(filter.dataId).includes(dataId));
  const otherFilters = state.filters.filter(filter => !toArray(filter.dataId).includes(dataId));

  const {validated, updatedDatasets} = validateFiltersUpdateDatasets(
    {...state, datasets, layers: nextLayers},
    filtersForDataset
  );

  const nextFilters = [...otherFilters, ...validated];
  const filteredDatasets = applyFiltersToDatasets(
    [dataId],
    updatedDatasets,
    nextFilters,
    nextLayers
  );

  let nextState: VisState = {
    ...state,
    datasets: filteredDatasets,
    layers: nextLayers,
    layerData: nextLayerData,
    layerOrder: nextLayerOrder,
    splitMaps: nextSplitMaps,
    filters: nextFilters
  };
  nextState = updateAllLayerDomainData(nextState, [dataId], undefined);
  return updateAnimationDomain(nextState);
}

/**
 * Apply a finished remote refresh: keep layers, re-run filters and layer data.
 * @memberof visStateUpdaters
 * @public
 */
export function refreshDatasetSuccessUpdater(
  state: VisState,
  {dataId, result}: VisStateActions.RefreshDatasetSuccessUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }

  // A poll started before replacement must settle without invalidating it.
  // Keep the old validators because this response's rows are not committed.
  if (isDatasetBeingReplaced(state, dataId)) {
    return {
      ...state,
      datasets: {
        ...state.datasets,
        [dataId]: patchDatasetMetadata(dataset, {refreshStatus: 'idle', refreshProgress: undefined})
      }
    };
  }

  const metadataPatch = {
    refreshStatus: 'idle',
    refreshError: undefined,
    refreshProgress: undefined,
    lastFetchedAt: Date.now(),
    // Always write validators. A 200 that omits them must not keep the previous
    // ETag or a later 304 can skip a body we no longer have.
    etag: result.etag,
    lastModified: result.lastModified,
    ...(typeof result.size === 'number' ? {size: result.size} : {})
  };

  const incomingFields = result.data?.fields;
  const schemaUnchanged = fieldNamesEqual(dataset.fields, incomingFields);

  if (!schemaUnchanged && !result.notModified && incomingFields) {
    const missing = getMissingRefreshBindings(state, dataId, incomingFields);
    if (missing.length) {
      return refreshDatasetErrorUpdater(state, {
        dataId,
        error: new Error(
          `Refresh skipped: missing columns used by this map: ${missing.join(
            ', '
          )}. Existing data and settings were kept.`
        )
      });
    }
  }

  // Apply the snapshot to the table currently in the store. Progress may have
  // copied it off the object that started the fetch; the task never mutates it.
  if (!result.notModified && result.data) {
    // KeplerTable.update is async so DuckDB can await Arrow conversion. The
    // CSV/GeoJSON path (and KeplerTable.importData) run synchronously before
    // the first await, so the store table is updated before we copy it below.
    void dataset.update(result.data);
  }

  const refreshed = patchDatasetMetadata(dataset, metadataPatch);
  const datasets = {
    ...state.datasets,
    [dataId]: refreshed
  };

  if (result.notModified || !result.data) {
    return {
      ...state,
      datasets
    };
  }

  // Picks identify rows by index, which a full refresh can reorder. Without
  // stable feature IDs, release only picks that refer to the replaced data.
  const isRefreshedPick = (info: VisState['clicked'] | VisState['hoverInfo']) =>
    getPickedLayer(state.layers, info)?.config.dataId === dataId;
  const nextPickingState = {
    ...state,
    clicked: isRefreshedPick(state.clicked) ? null : state.clicked,
    hoverInfo: isRefreshedPick(state.hoverInfo) ? clearHoverPick(state.hoverInfo) : state.hoverInfo
  };
  if (!schemaUnchanged) {
    return rebindLayersAndFiltersAfterSchemaChange(nextPickingState, dataId, datasets);
  }

  return reapplyFiltersToNewRows({...nextPickingState, datasets}, dataId);
}

/** A time filter keeps the end time of every row, so it has to read them again from new rows. */
function getNewEndTimes(filter: Filter, dataset: KeplerTable): Partial<TimeRangeFilter> {
  const {endName, endMappedValue} = filter as TimeRangeFilter;
  const index = filter.dataId.indexOf(dataset.id);
  const endField = toArray(endName)[index];
  if (!endField) {
    return {};
  }
  const nextEndMappedValue = [...toArray(endMappedValue)];
  const endTimes = getMappedValue(dataset.getColumnFilterProps(endField));
  nextEndMappedValue[index] = endTimes as (number | null)[] | undefined;
  return {endMappedValue: nextEndMappedValue};
}

/**
 * Rebuild filter domains from all datasets in a synced filter, keeping its selection
 * and settings. Revalidating a saved filter would reset its GPU mode.
 */
function refreshFilterDomains(state: VisState, dataId: string): Filter[] {
  return state.filters.map(filter => {
    if (!filter.dataId.includes(dataId) || filter.type === FILTER_TYPES.polygon) {
      return filter;
    }
    const domainSteps = mergeFilterDomain(filter, state.datasets);
    return domainSteps ? {...filter, domain: domainSteps.domain, step: domainSteps.step} : filter;
  });
}

/** Apply the filters of a dataset to its new rows, which can have another domain. */
function reapplyFiltersToNewRows(state: VisState, dataId: string): VisState {
  return reapplyFiltersToEditedRows(
    {...state, filters: refreshFilterDomains(state, dataId)},
    dataId
  );
}

/** Widen the domain of a range filter to its selection, so the slider can show both handles. */
function includeSelectionInDomain(filter: Filter): Filter {
  if (filter.type !== FILTER_TYPES.range && filter.type !== FILTER_TYPES.timeRange) {
    return filter;
  }
  const {domain, value} = filter;
  if (!Array.isArray(domain) || !Array.isArray(value)) {
    return filter;
  }
  const min = Math.min(domain[0], value[0]);
  const max = Math.max(domain[1], value[1]);
  return min === domain[0] && max === domain[1]
    ? filter
    : ({...filter, domain: [min, max]} as Filter);
}

/** Apply the filters of a dataset to its current rows and redraw their plots, keeping domains. */
function reapplyFiltersToEditedRows(state: VisState, dataId: string): VisState {
  const filters = state.filters.map(filter => {
    if (!filter.dataId.includes(dataId)) {
      return filter;
    }
    const changes = {
      ...getNewEndTimes(filter, state.datasets[dataId]),
      // A line chart is reused while its bins are the same, even if the values changed.
      ...(filter.lineChart ? {lineChart: undefined} : {})
    };
    return Object.keys(changes).length ? {...filter, ...changes} : filter;
  });
  const nextState = reapplyFiltersAndLayerData({...state, filters}, dataId);
  return {
    ...nextState,
    filters: nextState.filters.map(filter =>
      filter.dataId.includes(dataId)
        ? updateFilterPlot(
            nextState.datasets,
            filter.dataId.reduce(removeFilterPlot, filter),
            undefined,
            nextState.layers
          )
        : filter
    )
  };
}

/**
 * Apply the filters of a loaded dataset to the table that took its place.
 * Filters are matched to their columns by name. One that no longer fits waits to be merged,
 * the same as a filter of the dataset being replaced. A filter the user has not finished, with
 * no column in one of its datasets, stays in the list: it would never find a column to merge.
 */
function rebindFiltersToReplacedTable(
  state: VisState,
  dataId: string,
  schemaUnchanged: boolean
): VisState {
  const filters = state.filters.filter(filter => filter.dataId.includes(dataId));
  if (!filters.length) {
    return state;
  }
  if (schemaUnchanged) {
    return reapplyFiltersToNewRows(state, dataId);
  }

  const [unfinished, finished] = partition(
    filters,
    filter =>
      filter.type !== FILTER_TYPES.polygon && filter.dataId.some((_, index) => !filter.name[index])
  );
  const reboundUnfinished = unfinished.map(filter => {
    const index = filter.dataId.indexOf(dataId);
    return filter.name[index]
      ? _updateFilterDataIdAtValueIndex(filter, index, dataId, state.datasets, state.filters)
      : filter;
  });
  const merged = mergeFilters(
    {
      ...state,
      filters: state.filters.flatMap(filter =>
        finished.includes(filter)
          ? []
          : [reboundUnfinished.find(({id}) => id === filter.id) ?? filter]
      )
    },
    finished as Parameters<typeof mergeFilters>[1]
  );
  // mergeFilters only applies the filters it accepts. Update the datasets that shared the others.
  const dropped = finished.filter(({id}) => !merged.filters.some(filter => filter.id === id));
  const affectedIds = [...unfinished, ...dropped]
    .flatMap(filter => filter.dataId)
    .filter(id => merged.datasets[id]);
  return uniq([dataId, ...affectedIds]).reduce(reapplyFiltersToNewRows, {
    ...merged,
    filters: state.filters.flatMap(({id}) => merged.filters.find(filter => filter.id === id) ?? [])
  });
}

function reapplyFiltersAndLayerData(state: VisState, dataId: string): VisState {
  // Polygon filters read cached geometry. Refresh it before filtering so a
  // moved feature is tested at its new position, including same-length updates.
  const needsGeometry = state.layers.some(
    layer =>
      layer.config.dataId === dataId &&
      polygonFilterDependsOnLayerMeta(layer) &&
      state.filters.some(
        filter =>
          filter.type === FILTER_TYPES.polygon &&
          filter.enabled !== false &&
          filter.layerId?.includes(layer.id)
      )
  );
  if (needsGeometry) {
    state = updateAllLayerDomainData(state, [dataId], undefined);
  }
  const filteredDatasets = applyFiltersToDatasets(
    [dataId],
    state.datasets,
    state.filters,
    state.layers
  );
  let nextState: VisState = {
    ...state,
    datasets: filteredDatasets
  };
  nextState = updateAllLayerDomainData(nextState, [dataId], undefined);
  return updateAnimationDomain(nextState);
}

function isDatasetRowList(
  rows: VisStateActions.DatasetRow | VisStateActions.DatasetRow[]
): rows is VisStateActions.DatasetRow[] {
  if (!Array.isArray(rows) || !rows.length) {
    return Array.isArray(rows);
  }
  // A single column-ordered row is an array of primitives; a list of rows is
  // an array of arrays or an array of field-name records.
  return Array.isArray(rows[0]) || isPlainObject(rows[0]);
}

function toArrayRow(row: VisStateActions.DatasetRow, fields: Field[]): any[] | null {
  if (Array.isArray(row)) {
    return row.length === fields.length ? row : null;
  }
  if (isPlainObject(row)) {
    const record = row as Record<string, unknown>;
    return fields.map(field =>
      Object.prototype.hasOwnProperty.call(record, field.name) ? record[field.name] : null
    );
  }
  return null;
}

function normalizeDatasetRows(
  rows: VisStateActions.DatasetRow | VisStateActions.DatasetRow[],
  fields: Field[]
): any[][] | null {
  if (!fields.length) {
    return null;
  }
  const list = isDatasetRowList(rows) ? rows : [rows];
  if (!list.length) {
    return null;
  }
  const normalized: any[][] = [];
  for (let i = 0; i < list.length; i++) {
    const arrayRow = toArrayRow(list[i], fields);
    if (!arrayRow) {
      return null;
    }
    normalized.push(arrayRow);
  }
  return normalized;
}

/**
 * Append or upsert rows on an existing in-memory row or Arrow dataset. Keeps layers and re-runs filters.
 * DuckDB tables warn and are left unchanged (INSERT not implemented). Nested, binary, and geoarrow Arrow columns are rejected.
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.dataId dataset id
 * @param {Array} action.rows rows to append or upsert
 * @param {Object} action.options (optional)
 * @param {string} action.options.upsertBy unique key field
 * @public
 */
export function addToDatasetUpdater(
  state: VisState,
  {dataId, rows, options}: VisStateActions.AddToDatasetUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }

  const normalized = normalizeDatasetRows(rows, dataset.fields);
  if (!normalized) {
    return state;
  }

  const applied = options?.upsertBy
    ? dataset.upsertRows(normalized, options.upsertBy)
    : dataset.appendRows(normalized);
  if (!applied) {
    return state;
  }

  const datasets = {
    ...state.datasets,
    [dataId]: copyTableAndUpdate(dataset, {})
  };
  return reapplyFiltersToEditedRows({...state, datasets}, dataId);
}

/**
 * Change values of existing rows in an in-memory row or Arrow dataset. Keeps layers and re-runs filters.
 * DuckDB tables warn and are left unchanged.
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.dataId dataset id
 * @param {Array<Object>|Object} action.updates one `{index, values}` update or an array of them
 * @public
 */
export function updateDatasetRowsUpdater(
  state: VisState,
  {dataId, updates}: VisStateActions.UpdateDatasetRowsUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }

  const cells = toArray(updates).flatMap(({index, values}) =>
    Object.entries(values).map(([name, value]) => ({
      rowIndex: index,
      columnIndex: dataset.getColumnFieldIdx(name),
      value
    }))
  );
  if (!dataset.updateCells(cells)) {
    return state;
  }

  const datasets = {
    ...state.datasets,
    [dataId]: copyTableAndUpdate(dataset, {})
  };
  const nextState = {...state, datasets};
  // Lowering the highest value must not leave the current selection outside the slider.
  const filters = refreshFilterDomains(nextState, dataId).map(filter =>
    filter.dataId.includes(dataId) ? includeSelectionInDomain(filter) : filter
  );
  return reapplyFiltersToEditedRows({...nextState, filters}, dataId);
}

/**
 * Delete rows by index or by field values from an existing in-memory row or Arrow dataset.
 * Keeps layers. DuckDB tables warn and are left unchanged.
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.dataId dataset id
 * @param {number|Array<number>} action.rowIndexes row indexes (optional)
 * @param {Object} action.byField `{field, values}` matcher (optional)
 * @public
 */
export function removeFromDatasetUpdater(
  state: VisState,
  {dataId, rowIndexes, byField}: VisStateActions.RemoveFromDatasetUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }

  const indexes = byField
    ? dataset.findRowIndexesByFieldValues(byField.field, toArray(byField.values))
    : toArray(rowIndexes ?? []);
  if (!indexes.length) {
    return state;
  }
  if (!dataset.removeRows(indexes)) {
    return state;
  }

  const datasets = {
    ...state.datasets,
    [dataId]: copyTableAndUpdate(dataset, {})
  };
  return reapplyFiltersToEditedRows({...state, datasets}, dataId);
}

/**
 * Record a failed remote dataset refresh without dropping existing rows.
 * @memberof visStateUpdaters
 * @public
 */
export function refreshDatasetErrorUpdater(
  state: VisState,
  {dataId, error}: VisStateActions.RefreshDatasetErrorUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }

  const nextState = {
    ...state,
    datasets: {
      ...state.datasets,
      [dataId]: patchDatasetMetadata(dataset, {
        refreshStatus: 'error',
        refreshError: error?.message || String(error),
        refreshProgress: undefined
      })
    }
  };

  return nextState;
}

type ProgressiveLoadContinuation = ReturnType<typeof loadFilesSuccess> & {
  progressiveSteps: FileCacheItem[][];
};

export type DatasetReplacementOptions = Pick<
  ReplaceDataInMapPayload,
  'datasetToReplaceId' | 'onSuccess'
> & {deleteOriginalDataset: boolean};

type ProgressiveUpdateVisDataUpdaterAction = VisStateActions.UpdateVisDataUpdaterAction & {
  onFinish?: ProgressiveLoadContinuation;
  replacement?: DatasetReplacementOptions;
};

type PendingDatasetReplacement = DatasetReplacementOptions & {
  requestId: string;
  tables: Record<string, {data: Datasets[string]['dataContainer']; revision: number}>;
};

type ProgressiveCreateNewDatasetSuccessPayload = CreateNewDatasetSuccessPayload & {
  onFinish?: ProgressiveLoadContinuation;
  replacement?: PendingDatasetReplacement;
  /** Datasets on the map when the add started. It updates these, and creates the others. */
  loadedIds?: string[];
};

// eslint-disable-next-line complexity
/**
 * Add new dataset to `visState`, with option to load a map config along with the datasets
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Array<Object>|Object} action.datasets ***required** datasets can be a dataset or an array of datasets
Each dataset object needs to have `info` and `data` property.
 * @param {Object} action.datasets.info info of a dataset
 * @param {string} action.datasets.info.id id of this dataset. If config is defined, `id` should match the `dataId` in config.
 * @param {string} action.datasets.info.label A display name of this dataset
 * @param {Object} action.datasets.data ***required** The data object, in a tabular format with 2 properties `fields` and `rows`
 * @param {Array<Object>} action.datasets.data.fields ***required** Array of fields
 * @param {string} action.datasets.data.fields.name ***required** Name of the field
 * @param {Array<Array>} action.datasets.data.rows ***required** Array of rows, in a tabular format with `fields` and `rows`
 * @param {Object} action.options option object `{centerMap: true, keepExistingConfig: false}`
 * @param {Object} action.config map config
 * @public
 */
export const updateVisDataUpdater = (
  state: VisState,
  action: VisStateActions.UpdateVisDataUpdaterAction
): VisState => {
  // datasets can be a single data entries or an array of multiple data entries
  const {config, options} = action;

  // apply config if passed from action
  // TODO: we don't handle async mergers here yet
  let updatedState = config
    ? receiveMapConfigUpdater(state, {
        payload: {config, options}
      })
    : state;

  const datasets = toArray(action.datasets);
  if (!datasets.length) {
    return updatedState;
  }

  const replacementOptions = (action as ProgressiveUpdateVisDataUpdaterAction).replacement;
  const replacement = replacementOptions
    ? {
        ...replacementOptions,
        requestId: generateHashId(),
        // A ZIP's target IDs become known only after it downloads.
        tables: Object.fromEntries(
          Object.entries(
            datasets[0]?.metadata?.expandArchive
              ? state.datasets
              : pick(state.datasets, [
                  replacementOptions.datasetToReplaceId,
                  datasets[0]?.info?.id || ''
                ])
          ).map(([id, table]) => [id, {data: table.dataContainer, revision: table.dataRevision}])
        )
      }
    : undefined;

  const loadedIds = Object.keys(state.datasets);
  const readyTasks: TaskDescriptor[] = [];
  const remoteTasks: TaskDescriptor[] = [];
  const notificationTasks: TaskDescriptor[] = [];
  const hydrateProgress: Record<string, number> = {};

  datasets.forEach(({info = {}, ...rest}, datasetIndex) => {
    const proto = {info, ...rest};
    const remote = needsExternallyHostedHydrate(proto);
    const progressId = replacement
      ? `replacement-${replacement.requestId}`
      : getDatasetProgressId(proto, datasetIndex);
    if (remote) {
      hydrateProgress[progressId] = 0;
    }
    // A replacement must build a fresh table, even when the ID is unchanged.
    // Updating the existing table inside an async task would mutate live state.
    const sourceDatasets =
      replacement && proto.metadata?.expandArchive
        ? {}
        : replacement
        ? {...state.datasets}
        : state.datasets;
    if (replacement && info.id) delete sourceDatasets[info.id];
    const task = createNewDataEntryTask(proto, sourceDatasets, progressId, state);
    if (task) {
      (remote ? remoteTasks : readyTasks).push(task);
    } else {
      notificationTasks.push(
        ACTION_TASK_ADD_NOTIFICATION().map(() =>
          addNotification(
            errorNotification({
              message: `Failed to create a new dataset due to data verification errors`,
              id: `dataset-failed-${datasetIndex}`
            })
          )
        )
      );
    }
  });

  // Parsed datasets are committed on their own. A remote download in the same
  // add must not hold them until the URL finishes.
  const progressIds = Object.keys(hydrateProgress);
  const batches: Array<{tasks: TaskDescriptor[]; progressIds: string[]}> = [];
  if (readyTasks.length) {
    batches.push({tasks: readyTasks, progressIds: []});
  }
  if (remoteTasks.length) {
    batches.push({tasks: remoteTasks, progressIds});
  }

  if (batches.length) {
    updatedState = setLoadingIndicatorUpdater(
      updatedState,
      payload_({change: batches.length, type: ''})
    );
    if (replacement) {
      updatedState = {
        ...updatedState,
        pendingDatasetReplacements: {
          ...updatedState.pendingDatasetReplacements,
          [replacement.datasetToReplaceId]: {
            requestId: replacement.requestId,
            targetId: datasets[0].info.id
          }
        }
      };
    }
    if (progressIds.length) {
      updatedState = {
        ...updatedState,
        loadingProgress: {
          ...updatedState.loadingProgress,
          ...hydrateProgress
        }
      };
    }
  }

  return withTask(updatedState, [
    ...batches.map((batch, batchIndex) =>
      Task.allSettled(batch.tasks).map(results => {
        const onFinish = (action as ProgressiveUpdateVisDataUpdaterAction).onFinish;
        const payload: ProgressiveCreateNewDatasetSuccessPayload = {
          results: results.flatMap(result =>
            result.status === 'fulfilled' && Array.isArray(result.value) ? result.value : [result]
          ),
          addToMapOptions: options,
          progressIds: batch.progressIds,
          ...(replacement ? {replacement} : {loadedIds}),
          ...(onFinish && batchIndex === batches.length - 1 ? {onFinish} : {})
        };
        return createNewDatasetSuccess(payload);
      })
    ),
    ...notificationTasks
  ]);
};

export const createNewDatasetSuccessUpdater = (
  state: VisState,
  action: PayloadAction<CreateNewDatasetSuccessPayload>
): VisState => {
  const {results, addToMapOptions, progressIds, onFinish, replacement, loadedIds} =
    action.payload as ProgressiveCreateNewDatasetSuccessPayload;
  const notificationTasks: TaskDescriptor[] = [];

  const replacementResult = replacement && results[0];
  const unchanged = (id: string) =>
    state.datasets[id]?.dataContainer === replacement?.tables[id]?.data &&
    state.datasets[id]?.dataRevision === replacement?.tables[id]?.revision;
  if (replacement) {
    const {datasetToReplaceId, requestId} = replacement;
    const currentRequest = state.pendingDatasetReplacements?.[datasetToReplaceId]?.requestId;
    const isCurrent =
      currentRequest === requestId &&
      unchanged(datasetToReplaceId) &&
      (replacementResult?.status !== 'fulfilled' || unchanged(replacementResult.value.id));
    if (currentRequest === requestId) {
      const pendingDatasetReplacements = {...state.pendingDatasetReplacements};
      delete pendingDatasetReplacements[datasetToReplaceId];
      state = {...state, pendingDatasetReplacements};
    }
    if (!isCurrent) {
      // No rollback: a newer request, edit or removal owns the current state.
      return disposeDatasets(
        clearLoadingProgress(
          setLoadingIndicatorUpdater(state, payload_({change: -1})),
          progressIds
        ),
        results.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []))
      );
    }
  }

  // Loaded datasets that got a new table, and whether its columns are the same.
  const replacedTargets: Record<string, boolean> = {};
  const newDataEntries = results.reduce((accu, result, idx) => {
    if (result.status === 'fulfilled') {
      let dataset = result.value;
      if (
        replacement &&
        result !== replacementResult &&
        (dataset.id === replacement.datasetToReplaceId || !unchanged(dataset.id))
      ) {
        // A sibling must not overwrite the original or a newer edit to its own table.
        state = disposeDatasets(state, [dataset]);
        return accu;
      }
      if (replacement) {
        const target = state.datasets[dataset.id];
        if (target && target.id !== replacement.datasetToReplaceId) {
          // Replacing into another loaded table used to update its rows while
          // retaining its settings. Read them at commit to preserve newer edits.
          const schemaUnchanged = fieldNamesEqual(target.fields, dataset.fields);
          replacedTargets[dataset.id] = schemaUnchanged;
          dataset = copyTableAndUpdate(dataset, {
            ...pick(target, [
              'label',
              'type',
              'color',
              'metadata',
              'supportedFilterTypes',
              'disableDataOperation',
              'pinnedColumns',
              'hiddenColumns',
              'getFileProcessor'
            ]),
            fields: schemaUnchanged
              ? target.fields.map(({filterProps: _filterProps, ...field}, index) => ({
                  ...field,
                  valueAccessor: getFieldValueAccessor(field, index, dataset.dataContainer)
                }))
              : dataset.fields,
            dataRevision: target.dataRevision + 1
          });
          // The new table takes the target's place without a removal.
          state = disposeDatasets(state, [target]);
          const [column, mode] = Object.entries(target.sortColumn || {})[0] || [];
          if (column && mode && dataset.fields.some(field => field.name === column)) {
            sortDatasetByColumn(dataset, column, mode);
          }
          // The target's own layers hold fields that read the rows of the replaced table.
          state = {
            ...state,
            layers: state.layers.map(layer =>
              layer.config.dataId === dataset.id
                ? (
                    validateExistingLayerWithData(
                      dataset,
                      state.layerClasses,
                      layer,
                      state.schema
                    ) ?? remapLayerFields(layer, dataset.fields)
                  ).updateLayerConfig({isConfigActive: layer.config.isConfigActive})
                : layer
            )
          };
        }
        if (result === replacementResult) {
          state = prepareStateForDatasetReplace(state, replacement.datasetToReplaceId, dataset.id, {
            deleteOriginalDataset: replacement.deleteOriginalDataset
          });
        }
      }
      if (loadedIds && !loadedIds.includes(dataset.id)) {
        // The same dataset was added more than once before the first import finished.
        const superseded = accu[dataset.id] ?? state.datasets[dataset.id];
        if (superseded) state = disposeDatasets(state, [superseded]);
      }
      return {...accu, [dataset.id]: dataset};
    } else {
      // show error notification on UI
      notificationTasks.push(
        ACTION_TASK().map(() =>
          addNotification(
            errorNotification({
              message: `Dataset error: Failed to create a new dataset:
              ${result.reason || (result as any).value}`,
              id: `dataset-create-failed-${idx}`
            })
          )
        )
      );
      return accu;
    }
  }, {} as Datasets);
  const newDataIds = Object.keys(newDataEntries);
  let updatedState = state;
  // A replacement that accepts no datasets must leave the existing map and pending config alone.
  if (!replacement || newDataIds.length) {
    const mergedState = Object.entries(replacedTargets).reduce(
      (accu, [id, schemaUnchanged]) => rebindFiltersToReplacedTable(accu, id, schemaUnchanged),
      {...state, datasets: mergeDatasetsByOrder(state, newDataEntries)}
    );
    const layerMergers = state.mergers.filter(m => m.waitForLayerData);
    const datasetMergers = state.mergers.filter(m => !layerMergers.includes(m));

    updatedState = applyMergersUpdater(mergedState, {
      mergers: datasetMergers,
      postMergerPayload: {newDataIds, options: addToMapOptions, layerMergers}
    });
  }

  const onReplacementSuccess =
    replacementResult?.status === 'fulfilled' ? replacement?.onSuccess : undefined;
  return withTask(
    clearLoadingProgress(
      setLoadingIndicatorUpdater(updatedState, payload_({change: -1})),
      progressIds
    ),
    [
      ...notificationTasks,
      ...(onReplacementSuccess ? [ACTION_TASK().map(() => onReplacementSuccess)] : []),
      // Match the original Arrow batching cadence: cross an event-loop turn so
      // React/deck.gl can paint this snapshot before the next table update.
      ...(onFinish ? [DELAY_TASK(10).map(() => onFinish)] : [])
    ]
  );
};

/**
 * Run the given mergers, in order, against `visState`
 */
export function applyMergersUpdater(
  state: VisState,
  action: {
    mergers: Merger<any>[];
    postMergerPayload: PostMergerPayload;
  }
): VisState {
  const {mergers, postMergerPayload} = action;

  // merge state with config to be merged
  const mergeStateResult = mergeStateFromMergers(
    state,
    {
      ...INITIAL_VIS_STATE,
      ...state.initialState
    },
    mergers,
    // newDataIds,
    postMergerPayload
  );

  // if all merged, kickup post merge process
  // if not wait
  return mergeStateResult.allMerged
    ? postMergeUpdater(mergeStateResult.mergedState, postMergerPayload)
    : mergeStateResult.mergedState;
}

/** Reads `options.layerVisConfig` from add-data-to-map (see `AddDataToMapOptions`). */
function layerVisConfigFromAddDataOptions(
  options: PostMergerPayload['options'] | undefined
): Partial<LayerVisConfig> | undefined {
  if (!options || !('layerVisConfig' in options)) {
    return undefined;
  }
  const patch = (options as {layerVisConfig?: unknown}).layerVisConfig;
  if (patch == null || typeof patch !== 'object' || Array.isArray(patch)) {
    return undefined;
  }
  return patch as Partial<LayerVisConfig>;
}

/**
 * Polygon filters for these layers use centroids / dataToFeature from
 * calculateLayerData. Other types (lat/lng points, H3, arcs) can filter
 * from columns on the first pass and must not be recalculated here.
 */
function polygonFilterDependsOnLayerMeta(layer: Layer): boolean {
  return layer.type === LAYER_TYPES.geojson || layer.config?.columnMode === 'geojson';
}

/**
 * Add new dataset to `visState`, with option to load a map config along with the datasets
 */
function postMergeUpdater(mergedState: VisState, postMergerPayload: PostMergerPayload): VisState {
  const {newDataIds, options, layerMergers} = postMergerPayload;
  const newFilters = mergedState.filters.filter(f =>
    f.dataId.find(fDataId => newDataIds.includes(fDataId))
  );
  const datasetFiltered: string[] = uniq(
    newFilters.reduce((accu, f) => [...accu, ...f.dataId], [] as string[])
  );
  const dataEmpty = newDataIds.length < 1;

  let newLayers = !dataEmpty
    ? mergedState.layers.filter(l => l.config.dataId && newDataIds.includes(l.config.dataId))
    : [];

  const newDataEntries = newDataIds.reduce(
    (accu, id) => ({
      ...accu,
      [id]: mergedState.datasets[id]
    }),
    {}
  );

  if (!newLayers.length && (options || {}).autoCreateLayers !== false) {
    // no layer merged, find defaults
    const result = addDefaultLayers(mergedState, newDataEntries);
    mergedState = result.state;
    newLayers = result.newLayers;
  }

  if (mergedState.splitMaps.length) {
    // if map is split, add new layers to splitMaps
    newLayers = mergedState.layers.filter(
      l => l.config.dataId && newDataIds.includes(l.config.dataId)
    );
    // a layer already in a panel was merged from split maps, which decide the panels showing it
    const layersNotInSplitMaps = newLayers.filter(
      l => !mergedState.splitMaps.some(sm => l.id in sm.layers)
    );
    mergedState = {
      ...mergedState,
      splitMaps: addNewLayersToSplitMap(mergedState.splitMaps, layersNotInSplitMaps)
    };
  }

  mergedState = mergeLayerVisConfigForNewDatasets(
    mergedState,
    layerVisConfigFromAddDataOptions(options),
    newDataIds
  );

  // if no tooltips merged add default tooltips
  newDataIds.forEach(dataId => {
    const tooltipFields = mergedState.interactionConfig.tooltip.config.fieldsToShow[dataId];
    // loading dataset: autoCreateTooltips is false and we don't want to run addDefaultTooltips when tooltipFields is empty
    if (
      options?.autoCreateTooltips !== false &&
      (!Array.isArray(tooltipFields) || !tooltipFields.length)
    ) {
      // adding dataset: autoCreateTooltips is true
      mergedState = addDefaultTooltips(mergedState, newDataEntries[dataId]);
    }
  });

  const updatedDatasets = dataEmpty
    ? Object.keys(mergedState.datasets)
    : uniq(Object.keys(newDataEntries).concat(datasetFiltered));

  let updatedState = updateAllLayerDomainData(mergedState, updatedDatasets, undefined);

  // Polygon per-layer indexes need centroids / dataToFeature, which are only
  // populated by the layer-data pass above. Skip datasets whose targeted layers
  // already filtered from columns (e.g. lat/lng points).
  const polygonFilters = updatedState.filters.filter(
    f => f.type === FILTER_TYPES.polygon && f.enabled !== false
  );
  const polygonMetaDataIds = uniq(
    updatedState.layers
      .filter(
        layer =>
          polygonFilterDependsOnLayerMeta(layer) &&
          polygonFilters.some(f => f.layerId?.includes(layer.id))
      )
      .map(layer => layer.config.dataId)
      .filter((id): id is string => Boolean(id) && updatedDatasets.includes(id))
  );
  if (polygonMetaDataIds.length) {
    updatedState = updateAllLayerDomainData(
      {
        ...updatedState,
        datasets: applyFiltersToDatasets(
          polygonMetaDataIds,
          updatedState.datasets,
          updatedState.filters,
          updatedState.layers
        )
      },
      polygonMetaDataIds
    );
  }

  // register layer animation domain,
  // need to be called after layer data is calculated
  updatedState = updateAnimationDomain(updatedState);

  // try to process layerMergers after dataset+datasetMergers
  updatedState =
    layerMergers && layerMergers.length > 0
      ? applyMergersUpdater(updatedState, {
          mergers: layerMergers,
          postMergerPayload: {...postMergerPayload, layerMergers: []}
        })
      : updatedState;

  // center the map once the dataset is created
  if (newLayers.length && (options || {}).centerMap) {
    const bounds = findMapBounds(newLayers);
    if (bounds) {
      const padding = options?.padding;
      const fitBoundsTask = ACTION_TASK_FIT_BOUNDS().map(() => {
        return fitMapBounds(bounds, padding);
      });
      updatedState = withTask(updatedState, fitBoundsTask);
    }
  }

  // need to center map here if we have new layers
  return updatedState;
}

/**
 * Rename an existing dataset in `visState`
 * @memberof visStateUpdaters
 * @public
 */
export function renameDatasetUpdater(
  state: VisState,
  action: VisStateActions.RenameDatasetUpdaterAction
): VisState {
  return updateDatasetPropsUpdater(state, {dataId: action.dataId, props: {label: action.label}});
}

const ALLOWED_UPDATE_DATASET_PROPS = ['label', 'color', 'metadata'];

/**
 * Validates properties before updating the dataset.
 * Makes sure each property is in the allowed list
 * Makes sure color value is RGB
 * Performs deep merge when updating metadata
 */
const validateDatasetUpdateProps = (props, dataset) => {
  const validatedProps = Object.entries(props).reduce((acc, entry) => {
    const [key, value] = entry;
    // is it allowed ?
    if (!ALLOWED_UPDATE_DATASET_PROPS.includes(key)) {
      return acc;
    }

    // if we are adding a color but it is not RGB we don't accept the value
    // in the future as we add more props we should change this if into a switch
    if (key === 'color' && !isRgbColor(value)) {
      return acc;
    }

    // do we need deep merge ?
    return {...acc, [key]: isPlainObject(value) ? deepmerge(dataset[key] || {}, value) : value};
  }, {});

  return validatedProps;
};

/**
 * Update Dataset props (label, color, meta). Do not use to update data or any related properties
 * @memberof visStateUpdaters
 * @public
 */
export function updateDatasetPropsUpdater(
  state: VisState,
  action: VisStateActions.UpdateDatasetPropsUpdaterAction
): VisState {
  const {dataId, props} = action;
  const {datasets} = state;
  const existing = datasets[dataId];

  if (existing) {
    const validatedProps = validateDatasetUpdateProps(props, existing);
    //  validate props: just color for now
    //  we only allow label, color and meta to be updated
    // const newTable = copyTableAndUpdate(existing, validatedProps);
    const nextState = {
      ...state,
      datasets: {
        ...datasets,
        [dataId]: copyTableAndUpdate(existing, validatedProps)
      }
    };
    // A tileset access token is read while formatting layer data. Refresh
    // only when that field changes so other metadata edits (e.g. refresh
    // interval) do not rebuild every layer on the dataset.
    if (props.metadata && 'tile3dAccessToken' in props.metadata) {
      return updateAllLayerDomainData(nextState, dataId);
    }
    return nextState;
  }

  return state;
}

/**
 * Re-validate a live layer against a table whose schema just changed.
 *
 * The layer's columns / visual-channel fields / text-label fields are first
 * remapped to their new names (via `renames`) so the layer follows a rename
 * instead of treating the old column as removed, then re-validated with
 * `validateExistingLayerWithData` — the same serialize + validate path used
 * when a saved config is loaded against new data. Returns `null` when a
 * required column is gone (the layer can no longer be built).
 */
function reconcileLayerWithNewSchema(
  layer: Layer,
  renames: Record<string, string>,
  newTable: KeplerTable,
  state: VisState
): Layer | null {
  const configPatch: Record<string, any> = {};

  // follow renamed columns
  const columnsPatch: Record<string, {value: string | null; fieldIdx: number}> = {};
  let columnsChanged = false;
  Object.entries(layer.config.columns || {}).forEach(([ckey, col]) => {
    if (col?.value && renames[col.value]) {
      columnsPatch[ckey] = {...col, value: renames[col.value]};
      columnsChanged = true;
    }
  });
  if (columnsChanged) {
    configPatch.columns = {...layer.config.columns, ...columnsPatch};
  }

  if (layer.config.tooltipFields) {
    configPatch.tooltipFields = layer.config.tooltipFields.map(name =>
      Object.prototype.hasOwnProperty.call(renames, name) ? renames[name] : name
    );
  }

  if (layer.type === LAYER_TYPES.point) {
    for (const key of ['pulseTimeField', 'fillOpacityField', 'drawOrderField']) {
      const field = layer.config.visConfig[key];
      if (field && Object.prototype.hasOwnProperty.call(renames, field)) {
        configPatch.visConfig ??= {...layer.config.visConfig};
        configPatch.visConfig[key] = renames[field];
      }
    }
  }

  const ageStyle = layer.config.visConfig.ageStyle;
  if (
    typeof ageStyle?.timeField === 'string' &&
    Object.prototype.hasOwnProperty.call(renames, ageStyle.timeField)
  ) {
    configPatch.visConfig ??= {...layer.config.visConfig};
    configPatch.visConfig.ageStyle = {...ageStyle, timeField: renames[ageStyle.timeField]};
  }

  // follow renamed visual-channel fields (colorField, sizeField, ...)
  Object.values(layer.visualChannels).forEach(({field}) => {
    const fieldConfig = layer.config[field];
    if (fieldConfig?.name && renames[fieldConfig.name]) {
      configPatch[field] = {...fieldConfig, name: renames[fieldConfig.name]};
    }
  });

  // follow renamed or re-typed text-label fields
  if (layer.config.textLabel?.length) {
    configPatch.textLabel = layer.config.textLabel.map(tl => {
      const field = mapTextLabelField(tl.field, labelField => {
        const {name, type} = labelField;
        const updated = newTable.fields.find(
          candidate => candidate.name === (renames[name] ?? name)
        );
        return updated && (updated.name !== name || updated.type !== type) ? updated : labelField;
      });
      return field === tl.field ? tl : {...tl, field: field ?? null};
    });
  }

  // shallow-copy the layer so we never mutate redux state; the copy keeps the
  // prototype methods (`visualChannels` getter, `isValidToSave`) so it
  // serializes exactly like a live layer.
  const layerCopy = Object.assign(Object.create(Object.getPrototypeOf(layer)), layer);
  if (Object.keys(configPatch).length) {
    layerCopy.config = {...layer.config, ...configPatch};
  }

  const validated = validateExistingLayerWithData(
    newTable,
    state.layerClasses,
    layerCopy,
    state.schema
  );

  return validated && validated.hasAllColumns() ? validated : null;
}

const FILTER_PLOT_Y_AXIS_TYPES = new Set<string>([ALL_FIELD_TYPES.integer, ALL_FIELD_TYPES.real]);

function clearTimelineFilterState(filter: Filter): Filter {
  const {
    syncedWithLayerTimeline: _syncedWithLayerTimeline,
    syncTimelineMode: _syncTimelineMode,
    timeBins: _timeBins,
    lineChart: _lineChart,
    timezone: _timezone,
    invertTrendColor: _invertTrendColor,
    showTimeDisplay: _showTimeDisplay,
    ...rest
  } = filter as TimeRangeFilter;

  return {
    ...rest,
    fixedDomain: false,
    isAnimating: false,
    animationWindow: ANIMATION_WINDOW.free,
    yAxis: null,
    plotType: {type: PLOT_TYPES.histogram}
  } as Filter;
}

function reconcileTimelinePlotAfterPrimaryRemoval(
  filter: Filter,
  datasets: VisState['datasets']
): Filter {
  if (filter.type !== FILTER_TYPES.timeRange) {
    return filter;
  }

  const primaryDataset = datasets[filter.dataId[0]];
  const yAxis = filter.yAxis?.name
    ? primaryDataset?.fields.find(
        field => field.name === filter.yAxis?.name && FILTER_PLOT_Y_AXIS_TYPES.has(field.type)
      ) ?? null
    : null;
  const groupByFieldName = filter.plotType?.groupBy?.fieldName;
  const hasGroupByField = groupByFieldName
    ? primaryDataset?.fields.some(field => field.name === groupByFieldName)
    : true;
  const plotType = {
    ...filter.plotType,
    ...(filter.yAxis && !yAxis ? {type: PLOT_TYPES.histogram} : {}),
    ...(!hasGroupByField ? {groupBy: null} : {})
  };

  return {...filter, yAxis, plotType, lineChart: undefined};
}

/**
 * Update an existing dataset's schema (columns/fields) in place and reconcile
 * everything that referenced the old columns: filters, layers, tooltip fields,
 * pinned columns and sort state. The dataset keeps its id/label/color/metadata.
 *
 * `action.data` is the same shape `KeplerTable.importData` accepts (`{cols,
 * fields, arrowTable}` when replacing columns). `action.renames` is an optional
 * old → new column-name map so layers/filters/tooltips follow a rename instead
 * of treating the old column as removed.
 *
 * Reconciliation is name-based — the same way kepler.gl loads a saved config
 * against changed data. A layer whose required column is gone is removed; a
 * filter on a gone column is dropped (or the dataset is spliced out of a synced
 * filter); tooltip fields are remapped / dropped.
 *
 * @memberof visStateUpdaters
 * @public
 */
export function updateDatasetUpdater(
  state: VisState,
  action: VisStateActions.UpdateDatasetUpdaterAction
): VisState {
  const {dataId, data, renames = {}} = action;
  const existing = state.datasets[dataId];
  if (!existing) {
    return state;
  }

  // 1. rebuild the table schema in place (same id/label/color/metadata)
  const newTable = copyTableAndUpdate(existing, {});
  const [sortedColumn, sortMode] = Object.entries(existing.sortColumn || {})[0] || [];
  newTable.updateSchema(data);
  newTable.dataRevision = existing.dataRevision + 1;

  // The data container is rebuilt unsorted and unfiltered; reset the table's
  // view state that indexes into the old container.
  newTable.filteredIdxCPU = newTable.allIndexes;
  newTable.filterRecordCPU = undefined;
  newTable.sortColumn = undefined;
  newTable.sortOrder = null;
  const newFieldsByName = new Map(newTable.fields.map(field => [field.name, field]));
  newTable.pinnedColumns = (existing.pinnedColumns || [])
    .map(name => renames[name] ?? name)
    .filter(name => newFieldsByName.has(name));
  newTable.hiddenColumns = (existing.hiddenColumns || [])
    .map(name => renames[name] ?? name)
    .filter(name => newFieldsByName.has(name));
  const nextSortedColumn = sortedColumn ? renames[sortedColumn] ?? sortedColumn : null;
  if (nextSortedColumn && sortMode && newFieldsByName.has(nextSortedColumn)) {
    sortDatasetByColumn(newTable, nextSortedColumn, sortMode);
  }

  const newDatasets = {...state.datasets, [dataId]: newTable};
  const datasetIdsToRefilter = new Set<string>([dataId]);

  // 2. reconcile filters
  const resetRangeIds = new Set<string>();
  let warnRangeReset = false;
  let newFilters = state.filters
    .map(filter => {
      const vi = filter.dataId.indexOf(dataId);
      if (vi === -1) {
        return filter;
      }

      // Polygon filters target layers rather than dataset fields, so a column
      // type change should not reconcile them against the field list.
      if (filter.type === FILTER_TYPES.polygon) {
        return filter;
      }

      const oldName = filter.name[vi];
      const newName = renames[oldName] ?? oldName;
      const fieldIdx = newTable.getColumnFieldIdx(newName);
      const nextFilterType = fieldIdx === -1 ? null : newTable.getColumnFilterProps(newName)?.type;

      if (
        fieldIdx === -1 ||
        (filter.dataId.length > 1 && nextFilterType && nextFilterType !== filter.type)
      ) {
        // Drop a missing field or detach an incompatible synced member.
        if (filter.dataId.length === 1) {
          return null;
        }
        filter.dataId.forEach(id => datasetIdsToRefilter.add(id));
        const detachedFilter = _removeFilterDataIdAtValueIndex(filter, vi, newDatasets);
        return vi === 0
          ? reconcileTimelinePlotAfterPrimaryRemoval(detachedFilter, newDatasets)
          : detachedFilter;
      }

      // column present (possibly renamed): re-resolve name/fieldIdx/domain
      let {filter: updated} = applyFilterFieldName(filter, newDatasets, dataId, newName, vi, {
        mergeDomain: vi > 0
      });
      if (!updated) {
        return null;
      }
      const leavingTimeFilter =
        filter.type === FILTER_TYPES.timeRange && updated.type !== FILTER_TYPES.timeRange;

      const oldEndName = toArray((filter as TimeRangeFilter).endName)[vi];
      if (updated.type === FILTER_TYPES.timeRange && oldEndName) {
        const endName = renames[oldEndName] ?? oldEndName;
        updated =
          applyTimeFilterEndFieldName(updated, newDatasets, dataId, endName, vi).filter ??
          applyTimeFilterEndFieldName(updated, newDatasets, dataId, null, vi).filter ??
          updated;
      }

      // Time plots only accept numeric y-axis fields. Re-resolve the complete
      // field so type and fieldIdx also follow a schema change.
      let yAxis = updated.yAxis;
      if (vi === 0 && updated.yAxis?.name) {
        const yAxisName = renames[updated.yAxis.name] ?? updated.yAxis.name;
        const yAxisField = newFieldsByName.get(yAxisName);
        yAxis = yAxisField && FILTER_PLOT_Y_AXIS_TYPES.has(yAxisField.type) ? yAxisField : null;
      }

      // Numeric intervals are not categorical selections. Do not copy their
      // endpoints or create a category chip for every distinct matching value.
      const rangeBecameString =
        filter.type === FILTER_TYPES.range &&
        updated.type === FILTER_TYPES.multiSelect &&
        newFieldsByName.get(newName)?.type === ALL_FIELD_TYPES.string;
      if (rangeBecameString) {
        resetRangeIds.add(filter.id);
        warnRangeReset ||= filter.enabled !== false;
      }

      let nextFilter = {
        ...updated,
        yAxis,
        ...(updated.yAxis && !yAxis
          ? {plotType: {...updated.plotType, type: PLOT_TYPES.histogram}}
          : {}),
        // clamp the user's previous selection into the new domain instead of
        // resetting it to the full range
        ...(rangeBecameString
          ? {value: [], inverted: false}
          : {value: adjustValueToFilterDomain(filter.value, updated)})
      };
      if (leavingTimeFilter) {
        nextFilter = clearTimelineFilterState(nextFilter);
      } else if (vi === 0 && nextFilter.type === FILTER_TYPES.timeRange) {
        const groupBy = nextFilter.plotType.groupBy;
        if (groupBy && renames[groupBy.fieldName]) {
          nextFilter.plotType = {
            ...nextFilter.plotType,
            groupBy: {...groupBy, fieldName: renames[groupBy.fieldName]}
          };
        }
        // Timeline bins can remain identical while y-axis or group-by values
        // change, so do not reuse the old series cache after a data rebuild.
        nextFilter = {...nextFilter, lineChart: undefined};
      }
      // Keep existing plots; time plots are rebuilt after filtering below.
      return filter.type === nextFilter.type || nextFilter.type === FILTER_TYPES.timeRange
        ? nextFilter
        : updateFilterPlot(newDatasets, nextFilter, dataId, state.layers);
    })
    .filter(Boolean) as Filter[];

  let charts = remapChartsForDataset(state.charts, dataId, renames, newFieldsByName);
  if (resetRangeIds.size) {
    const owners = charts.filter(chart =>
      chartFilters.chartFilterIds(chart).some(id => resetRangeIds.has(id))
    );
    if (owners.length) {
      const removal = chartFilters.removeChartFilters({...state, filters: newFilters}, owners);
      newFilters = removal.newFilters;
      removal.removed.forEach(filter => filter.dataId.forEach(id => datasetIdsToRefilter.add(id)));
      charts = charts.map(chart =>
        chart.crossFilter && owners.includes(chart)
          ? {...chart, crossFilter: {...chart.crossFilter, value: {}}}
          : chart
      );
    }
  }

  // 3. reconcile layers
  const layersToRemove: string[] = [];
  const newLayers = state.layers.map(layer => {
    if (layer.config.dataId !== dataId) {
      return layer;
    }
    const reconciled = reconcileLayerWithNewSchema(layer, renames, newTable, state);
    if (reconciled) {
      return reconciled;
    }
    layersToRemove.push(layer.id);
    return layer; // placeholder, dropped via removeLayerUpdater below
  });

  // Polygon filters reference layers, not fields. Preserve them for schema
  // edits that keep their target layers, but remove invalid targets before
  // rebuilding filter records when a required layer column was deleted.
  const removedLayerIds = new Set(layersToRemove);
  if (removedLayerIds.size) {
    newFilters = newFilters.flatMap(filter => {
      if (
        filter.type !== FILTER_TYPES.polygon ||
        !filter.layerId?.some(id => removedLayerIds.has(id))
      ) {
        return [filter];
      }
      filter.dataId.forEach(id => datasetIdsToRefilter.add(id));
      const layerId = filter.layerId.filter(id => !removedLayerIds.has(id));
      return layerId.length ? [{...filter, layerId}] : [];
    });
  }

  // Reassign GPU channels now that the filter list is settled.
  newFilters = newFilters.map(filter => {
    const next = chartFilters.useCpuForBarRange(filter, charts);
    return next.gpu ? assignGpuChannel(setFilterGpuMode(next, newFilters), newFilters) : next;
  });

  // 4. rebuild the table's filter state using only layers that will survive
  const survivingLayers = newLayers.filter(layer => !removedLayerIds.has(layer.id));
  const filteredDatasets = applyFiltersToDatasets(
    Array.from(datasetIdsToRefilter),
    newDatasets,
    newFilters,
    survivingLayers
  );

  // 5. reconcile tooltip fieldsToShow
  let interactionConfig = state.interactionConfig;
  const tooltip = interactionConfig?.tooltip;
  const fieldsToShow = tooltip?.config?.fieldsToShow?.[dataId];
  if (fieldsToShow) {
    const nextFieldsToShow = fieldsToShow.flatMap(f => {
      const name = renames[f.name] ?? f.name;
      return newFieldsByName.has(name) ? [{...f, name}] : [];
    });
    interactionConfig = {
      ...interactionConfig,
      tooltip: {
        ...tooltip,
        config: {
          ...tooltip.config,
          fieldsToShow: {...tooltip.config.fieldsToShow, [dataId]: nextFieldsToShow}
        }
      }
    };
  }

  const annotations = Object.keys(renames).length
    ? state.annotations.map(original => {
        const {readout} = original;
        const annotation =
          readout?.type === 'aggregate' &&
          readout.dataId === dataId &&
          Object.prototype.hasOwnProperty.call(renames, readout.field)
            ? {...original, readout: {...readout, field: renames[readout.field]}}
            : original;
        // A point can use both an aggregate readout and a measured elevation.
        if (annotation.kind !== AnnotationKind.POINT) return annotation;
        const elevation = annotation.elevation;
        const field = elevation?.field;
        return elevation &&
          field?.dataId === dataId &&
          Object.prototype.hasOwnProperty.call(renames, field.name)
          ? {...annotation, elevation: {...elevation, field: {...field, name: renames[field.name]}}}
          : annotation;
      })
    : state.annotations;

  let nextState = {
    ...state,
    datasets: filteredDatasets,
    filters: newFilters,
    layers: newLayers,
    interactionConfig,
    charts,
    annotations
  };

  // 6. drop layers that lost their required columns
  nextState = layersToRemove.reduce((accu, id) => removeLayerUpdater(accu, {id}), nextState);

  // Filtering and polygon-layer removal can change the rows behind timeline
  // plots, so rebuild their cached bins/series from the reconciled state.
  nextState = updateFilterPlotsAfterFiltering(nextState, Array.from(datasetIdsToRefilter));

  // 7. recompute layer domains + data for the updated dataset
  nextState = updateAllLayerDomainData(nextState, dataId);

  if (warnRangeReset) {
    return withTask(
      nextState,
      ACTION_TASK_ADD_NOTIFICATION().map(() =>
        addNotification(
          createNotification({
            id: `numeric-range-reset-${dataId}`,
            type: 'warning',
            message:
              'Changing a column to text reset its numeric range filter. Select text values to filter the column again.'
          })
        )
      )
    );
  }

  return nextState;
}

/**
 * Rename a column's stored identity (`field.name`) and every layer, filter,
 * tooltip, and chart reference that used the old name.
 * @memberof visStateUpdaters
 * @public
 */
export function renameTableColumnUpdater(
  state: VisState,
  action: VisStateActions.RenameTableColumnUpdaterAction
): VisState {
  const {dataId, fieldName, newName} = action;
  const dataset = state.datasets[dataId];
  if (!dataset || !canMutateDatasetSchema(dataset)) {
    return state;
  }
  const payload = buildRenameColumnData(dataset, fieldName, newName);
  if (!payload) {
    return state;
  }
  return updateDatasetUpdater(state, {
    dataId,
    data: payload.data,
    renames: payload.renames
  });
}

/**
 * Convert a complete column before committing its new type. A failed value
 * leaves the table and every reference unchanged.
 * @memberof visStateUpdaters
 * @public
 */
export function changeTableColumnTypeUpdater(
  state: VisState,
  action: VisStateActions.ChangeTableColumnTypeUpdaterAction
): VisState {
  const {dataId, fieldName, newType} = action;
  const dataset = state.datasets[dataId];
  if (!dataset || !canMutateDatasetSchema(dataset)) {
    return state;
  }
  const result = buildChangeColumnTypeData(dataset, fieldName, newType);
  if (!result) {
    return state;
  }
  if (result.error) {
    return withTask(
      state,
      ACTION_TASK_ADD_NOTIFICATION().map(() =>
        addNotification(
          errorNotification({
            id: `column-type-${dataId}-${fieldName}`,
            message: `Cannot change “${fieldName}” to ${newType}: ${formatColumnTypeConversionError(
              result.error
            )}. No values were changed.`
          })
        )
      )
    );
  }
  return updateDatasetUpdater(state, {
    dataId,
    data: result.payload.data,
    renames: result.payload.renames
  });
}

/**
 * Drop a column and the layers, filters, and other references that required it.
 * The last remaining column is kept.
 * @memberof visStateUpdaters
 * @public
 */
export function deleteTableColumnUpdater(
  state: VisState,
  action: VisStateActions.DeleteTableColumnUpdaterAction
): VisState {
  const {dataId, fieldName} = action;
  const dataset = state.datasets[dataId];
  if (!dataset || !canMutateDatasetSchema(dataset)) {
    return state;
  }
  const payload = buildDeleteColumnData(dataset, fieldName);
  if (!payload) {
    return state;
  }
  return updateDatasetUpdater(state, {
    dataId,
    data: payload.data,
    renames: payload.renames
  });
}

/**
 * When a user clicks on the specific map closing icon
 * the application will close the selected map
 * and will merge the remaining one with the global state
 * TODO: i think in the future this action should be called merge map layers with global settings
 * @param {Object} state `visState`
 * @param {Object} action action
 * @returns {Object} nextState
 */
export function closeSpecificMapAtIndex<S extends VisState>(
  state: S,
  action: MapStateActions.ToggleSplitMapUpdaterAction
): S {
  // retrieve layers meta data from the remaining map that we need to keep
  const indexToRetrieve = 1 - action.payload;
  const mapLayers = state.splitMaps[indexToRetrieve]?.layers;
  const {layers} = state;

  // update layer visibility
  const newLayers = layers.map(layer =>
    mapLayers && !mapLayers[layer.id] && layer.config.isVisible
      ? layer.updateLayerConfig({
          // if layer.id is not in mapLayers, it should be inVisible
          isVisible: false
        })
      : layer
  );

  // delete map
  return {
    ...state,
    layers: newLayers,
    splitMaps: []
  };
}

let nextFileLoadId = 1;

function createFileLoadId(): number {
  const loadId = nextFileLoadId;
  nextFileLoadId += 1;
  return loadId;
}

/** An action without a load id belongs to whatever load is current. */
export function isCurrentFileLoad({fileLoading}: VisState, loadId?: number): boolean {
  return loadId == null || Boolean(fileLoading && fileLoading.loadId === loadId);
}

/**
 * Showing the first Arrow batch clears `fileLoading` while the file is still being read.
 * That load is no longer current, but its later batches are wanted, so cancels are tracked apart.
 */
export function isCanceledFileLoad({canceledLoadIds}: VisState, loadId?: number): boolean {
  return loadId != null && Boolean(canceledLoadIds?.includes(loadId));
}

function cancelCurrentFileLoad({fileLoading, canceledLoadIds}: VisState): number[] | undefined {
  return fileLoading ? [...(canceledLoadIds || []), fileLoading.loadId] : canceledLoadIds;
}

function finishFileLoad(
  onFinish: (payload: any, options?: VisStateActions.LoadFilesOptions) => any,
  fileCache: any[],
  options: VisStateActions.LoadFilesOptions | undefined,
  loadId?: number
) {
  const action = options ? onFinish(fileCache, options) : onFinish(fileCache);
  return {...action, loadId};
}

/**
 * Trigger file loading dispatch `addDataToMap` if succeed, or `loadFilesErr` if failed
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Array<File>} action.files files to load
 * @param {Object} action.options (optional) options forwarded to `addDataToMap`
 * @public
 */
export const loadFilesUpdater = (
  state: VisState,
  action: VisStateActions.LoadFilesUpdaterAction
): VisState => {
  const {files, onFinish = loadFilesSuccess, options} = action;
  if (!files.length) {
    return state;
  }

  const companionFiles = Array.from(files);
  const filesToLoad = getFilesToParse(companionFiles);

  // Another drop while a deferred parse is running must join that load.
  // Replacing `fileLoading` makes the in-flight file finish against the new
  // cache and drop the files that were already being parsed.
  if (state.fileLoading && state.fileLoading.options?.deferAddToMap && options?.deferAddToMap) {
    return appendDeferredFileLoad(state, {filesToLoad, companionFiles});
  }

  if (!filesToLoad.length) {
    return state;
  }

  // A deferred load is another batch for the same Add Data click. Keep files
  // already staged, and keep their error cards, instead of starting over.
  const previousErrors =
    options?.deferAddToMap && state.fileLoadingProgress
      ? Object.fromEntries(
          Object.entries(state.fileLoadingProgress).filter(([, value]) => value?.error)
        )
      : {};

  const fileLoadingProgress = filesToLoad.reduce(
    (accu, f, i) => merge_(initialFileLoadingProgress(f, i))(accu),
    previousErrors
  );

  const fileLoading = {
    loadId: createFileLoadId(),
    fileCache: [],
    filesToLoad,
    companionFiles,
    onFinish,
    ...(options ? {options} : {})
  };

  const nextState = merge_({
    fileLoadingProgress,
    fileLoading,
    canceledLoadIds: cancelCurrentFileLoad(state),
    ...(options?.deferAddToMap ? {} : {stagedToAdd: null})
  })(state);

  return loadNextFileUpdater(nextState);
};

/**
 * Add a drop to the deferred load that is already parsing.
 * The current file keeps its cache; the new files run after it.
 */
function appendDeferredFileLoad(
  state: VisState,
  {
    filesToLoad,
    companionFiles
  }: {
    filesToLoad: File[];
    companionFiles: File[];
  }
): VisState {
  const loading = state.fileLoading;
  if (!loading || (!filesToLoad.length && !companionFiles.length)) {
    return state;
  }

  const fileLoadingProgress = filesToLoad.reduce(
    (accu, file, index) => merge_(initialFileLoadingProgress(file, index))(accu),
    state.fileLoadingProgress
  );

  return {
    ...state,
    fileLoadingProgress,
    fileLoading: {
      ...loading,
      filesToLoad: [...Array.from(loading.filesToLoad), ...filesToLoad],
      companionFiles: [...(loading.companionFiles || []), ...companionFiles]
    }
  };
}

/**
 * Sucessfully loaded one file, move on to the next one
 * @memberof visStateUpdaters
 * @public
 */
export function loadFileStepSuccessUpdater(
  state: VisState,
  action: VisStateActions.LoadFileStepSuccessAction
): VisState {
  if (!state.fileLoading || !isCurrentFileLoad(state, action.loadId)) {
    return state;
  }
  const {fileName, fileCache} = action;
  const loadId = state.fileLoading.loadId;
  const stateWithProgress = updateFileLoadingProgressUpdater(state, {
    fileName,
    progress: {percent: 1, message: 'Done'}
  });

  // save processed file to fileCache
  const stateWithCache = pick_('fileLoading')(merge_({fileCache}))(stateWithProgress);

  // Decide after the pause, and only for this load. A drop during these
  // 200ms joins the queue; cancel or a newer load makes this continuation stale.
  return withTask(
    stateWithCache,
    DELAY_TASK(200).map(() => loadNextFile(loadId))
  );
}

// withTask<T>(state: T, task: any): T

/**
 * Load the next file in the queue, or finish loading when the queue is empty
 * @memberof visStateUpdaters
 * @public
 */
export function loadNextFileUpdater(state: VisState, action?: {loadId?: number}): VisState {
  const loadId = action?.loadId;
  if (!state.fileLoading || !isCurrentFileLoad(state, loadId)) {
    return state;
  }
  const {filesToLoad, onFinish, fileCache, options, loadId: currentLoadId} = state.fileLoading;
  if (!filesToLoad.length) {
    return withTask(
      state,
      ACTION_TASK().map(() => finishFileLoad(onFinish, fileCache, options, currentLoadId))
    );
  }
  const [file, ...remainingFilesToLoad] = filesToLoad;

  // save filesToLoad to state
  const nextState = pick_('fileLoading')(merge_({filesToLoad: remainingFilesToLoad}))(state);

  const stateWithProgress = updateFileLoadingProgressUpdater(nextState, {
    fileName: file.name,
    progress: {percent: 0, message: 'loading...'}
  });

  const {loaders, loadOptions} = state;
  if (isZipFileName(file.name)) {
    return withTask(
      stateWithProgress,
      EXPAND_ZIP_TASK({file, extensions: datasetExtensionsFromLoaders(loaders)}).bimap(
        expansion =>
          expandZipArchiveSuccess({
            loadId: currentLoadId,
            archiveName: file.name,
            expansion
          }),
        err => loadFilesErr(file.name, err, currentLoadId)
      )
    );
  }
  return withTask(
    stateWithProgress,
    makeLoadFileTask(
      file,
      nextState.fileLoading && nextState.fileLoading.fileCache,
      loaders,
      loadOptions,
      nextState.fileLoading ? nextState.fileLoading.companionFiles : undefined,
      options,
      undefined,
      currentLoadId
    )
  );
}

function datasetExtensionsFromLoaders(
  loaders: Array<{extensions?: readonly string[]}> = []
): string[] {
  const extensions: string[] = [];
  const seen = new Set<string>();
  for (const loader of loaders) {
    for (const extension of loader?.extensions || []) {
      const ext = String(extension).replace(/^\./, '').trim().toLowerCase();
      if (!ext || ext === 'zip' || seen.has(ext)) {
        continue;
      }
      seen.add(ext);
      extensions.push(ext);
    }
  }
  return extensions;
}

function companionFilesForArchive(expansion: ZipArchiveExpansion, existing?: File[]): File[] {
  const extracted =
    expansion.kind === 'shapefile'
      ? [expansion.shapefile, ...expansion.companions]
      : [...expansion.datasets, ...expansion.companions];
  return [...extracted, ...(existing || [])];
}

function withoutFileLoadingProgressEntry(
  progress: VisState['fileLoadingProgress'],
  fileName: string
): VisState['fileLoadingProgress'] {
  if (!progress || !Object.prototype.hasOwnProperty.call(progress, fileName)) {
    return progress;
  }
  const next = {...progress};
  delete next[fileName];
  return next;
}

/**
 * Apply an unpacked zip. One shapefile keeps the archive name. Any other
 * mix is queued as one dataset per supported member.
 */
export function expandZipArchiveSuccessUpdater(
  state: VisState,
  action: VisStateActions.ExpandZipArchiveSuccessAction
): VisState {
  const loading = state.fileLoading;
  if (!loading || loading.loadId !== action.loadId) {
    return state;
  }
  const {archiveName, expansion} = action;
  const companionFiles = companionFilesForArchive(expansion, loading.companionFiles);

  if (expansion.kind === 'shapefile') {
    const nextState = pick_('fileLoading')(merge_({companionFiles}))(state);
    const {loaders, loadOptions} = state;
    return withTask(
      nextState,
      makeLoadFileTask(
        expansion.shapefile,
        nextState.fileLoading && nextState.fileLoading.fileCache,
        loaders,
        loadOptions,
        companionFiles,
        loading.options,
        archiveName,
        loading.loadId
      )
    );
  }

  const datasets = expansion.datasets;
  const filesToLoad = [...datasets, ...Array.from(loading.filesToLoad)];
  const fileLoadingProgress = datasets.reduce(
    (accu, file, index) => merge_(initialFileLoadingProgress(file, index))(accu),
    withoutFileLoadingProgressEntry(state.fileLoadingProgress, archiveName)
  );
  const nextState = {
    ...state,
    fileLoadingProgress,
    fileLoading: {
      ...loading,
      filesToLoad,
      companionFiles
    }
  };
  return loadNextFileUpdater(nextState, {loadId: action.loadId});
}

export function makeLoadFileTask(
  file,
  fileCache,
  loaders: Loader[] = [],
  loadOptions = {},
  companionFiles?: File[],
  addDataOptions?: VisStateActions.LoadFilesOptions,
  fileName?: string,
  loadId?: number
) {
  const displayName = fileName || file.name;
  return LOAD_FILE_TASK({
    file,
    fileCache,
    loaders,
    loadOptions,
    companionFiles,
    ...(fileName ? {fileName} : {})
  }).bimap(
    // prettier ignore
    // success
    gen =>
      nextFileBatch({
        gen,
        fileName: displayName,
        onFinish: result =>
          processFileContent({
            content: {
              ...result,
              ...(addDataOptions?.deferAddToMap && getApplicationConfig().useArrowProgressiveLoading
                ? {prepareProgressiveReplay: true}
                : {}),
              ...(addDataOptions?.deferAddToMap && getApplicationConfig().enableColumnTypeSelection
                ? {sourceFile: {file, companionFiles, fileName}}
                : {})
            },
            fileCache,
            loadId
          }),
        ...(addDataOptions ? {options: addDataOptions} : {}),
        loadId
      }),

    // error
    err => loadFilesErr(displayName, err, loadId)
  );
}

/**
 *
 * @memberof visStateUpdaters
 * @public
 */
export function processFileContentUpdater(
  state: VisState,
  action: VisStateActions.ProcessFileContentUpdaterAction
): VisState {
  const {content, fileCache, loadId} = action.payload;
  if (isCanceledFileLoad(state, loadId)) {
    return state;
  }

  const stateWithProgress = isCurrentFileLoad(state, loadId)
    ? updateFileLoadingProgressUpdater(state, {
        fileName: content.fileName,
        progress: {percent: 1, message: 'processing...'}
      })
    : state;

  return withTask(
    stateWithProgress,
    PROCESS_FILE_DATA({content, fileCache}).bimap(
      result => loadFileStepSuccess({fileName: content.fileName, fileCache: result, loadId}),
      err => loadFilesErr(content.fileName, err, loadId)
    )
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function parseProgress(prevProgress = {}, progress) {
  // This happens when receiving query metadata or other cases we don't
  // have an update for the user.
  if (!progress || !progress.percent) {
    return {};
  }

  return {
    percent: progress.percent
  };
}

/**
 * gets called with payload = AsyncGenerator<???>
 * @memberof visStateUpdaters
 * @public
 */
export const nextFileBatchUpdater = (
  state: VisState,
  {
    payload: {gen, fileName, progress, accumulated, onFinish, options, loadId}
  }: VisStateActions.NextFileBatchUpdaterAction
): VisState => {
  if (isCanceledFileLoad(state, loadId)) {
    return state;
  }
  const stateWithProgress = isCurrentFileLoad(state, loadId)
    ? updateFileLoadingProgressUpdater(state, {
        fileName,
        progress: parseProgress(state.fileLoadingProgress[fileName], progress)
      })
    : state;

  const deferAddToMap = Boolean(options?.deferAddToMap);

  return withTask(stateWithProgress, [
    ...(getApplicationConfig().useArrowProgressiveLoading &&
    !deferAddToMap &&
    fileName.endsWith('arrow') &&
    accumulated?.data?.length > 0
      ? [
          // Skip compaction while batches are still arriving. The completed
          // file is compacted once in processFileContent.
          PROCESS_FILE_DATA({
            content: {...accumulated, skipArrowCompact: true},
            fileCache: []
          }).bimap(
            result => ({
              ...finishFileLoad(loadFilesSuccess, result, options, loadId),
              partial: true
            }),
            err => loadFilesErr(fileName, err, loadId)
          )
        ]
      : []),
    UNWRAP_TASK(gen.next()).bimap(
      ({value, done}) => {
        return done
          ? onFinish(accumulated)
          : nextFileBatch({
              gen,
              fileName,
              progress: value.progress,
              accumulated: value,
              onFinish,
              ...(options ? {options} : {}),
              loadId
            });
      },
      err => loadFilesErr(fileName, err, loadId)
    )
  ]);
};

/**
 * Drop files waiting on the Add Data button and abort an in-progress modal load.
 * @memberof visStateUpdaters
 * @public
 */
export const clearStagedLoadedFilesUpdater = (state: VisState): VisState => ({
  ...state,
  fileLoading: false,
  fileLoadingProgress: {},
  canceledLoadIds: cancelCurrentFileLoad(state),
  stagedToAdd: null
});

let nextColumnTypesRequestId = 1;

function updateStagedColumnTypes(
  state: VisState,
  requestId: number,
  update: (item: FileCacheItem) => FileCacheItem
): VisState {
  // The dataset is gone when the modal was closed or a newer request replaced this one.
  if (!state.stagedToAdd?.some(item => item.columnTypes?.requestId === requestId)) {
    return state;
  }
  return {
    ...state,
    stagedToAdd: state.stagedToAdd.map(item =>
      item.columnTypes?.requestId === requestId ? update(item) : item
    )
  };
}

/**
 * Parse a staged file again with the column types the user chose.
 * @memberof visStateUpdaters
 * @public
 */
export const changeStagedColumnTypesUpdater = (
  state: VisState,
  {datasetId, fieldTypes}: VisStateActions.ChangeStagedColumnTypesUpdaterAction
): VisState => {
  // Adding several files with the same name keeps the newest one.
  const item: FileCacheItem | undefined = state.stagedToAdd
    ?.filter(staged => staged.info?.id === datasetId && staged.columnTypes)
    .pop();
  if (!item?.columnTypes) {
    return state;
  }
  const requestId = nextColumnTypesRequestId++;
  const pending = {...item, columnTypes: {...item.columnTypes, requestId, error: undefined}};
  const {loaders, loadOptions} = state;
  return withTask(
    {
      ...state,
      stagedToAdd: (state.stagedToAdd || []).map(staged => (staged === item ? pending : staged))
    },
    REPARSE_FILE_TASK({item, fieldTypes, loaders, loadOptions}).bimap(
      result => changeStagedColumnTypesSuccess(requestId, result),
      error => changeStagedColumnTypesError(requestId, error)
    )
  );
};

/**
 * @memberof visStateUpdaters
 * @public
 */
export const changeStagedColumnTypesSuccessUpdater = (
  state: VisState,
  {requestId, result}: VisStateActions.ChangeStagedColumnTypesSuccessUpdaterAction
): VisState => updateStagedColumnTypes(state, requestId, () => result);

/**
 * @memberof visStateUpdaters
 * @public
 */
export const changeStagedColumnTypesErrorUpdater = (
  state: VisState,
  {requestId, error}: VisStateActions.ChangeStagedColumnTypesErrorUpdaterAction
): VisState => {
  Console.warn(error);
  return updateStagedColumnTypes(state, requestId, ({columnTypes, ...item}) => ({
    ...item,
    ...(columnTypes
      ? {columnTypes: {...columnTypes, requestId: undefined, error: getError(error)}}
      : {})
  }));
};

/**
 * Trigger loading file error
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.fileName name of the file that failed
 * @param {any} action.error
 * @public
 */
export const loadFilesErrUpdater = (
  state: VisState,
  {error, fileName, loadId: errorLoadId}: VisStateActions.LoadFilesErrUpdaterAction
): VisState => {
  if (!state.fileLoading || !isCurrentFileLoad(state, errorLoadId)) {
    return state;
  }
  // update ui with error message
  Console.warn(error);
  const loadId = state.fileLoading.loadId;

  const nextState = updateFileLoadingProgressUpdater(state, {
    fileName,
    progress: {error}
  });

  // Same pause as a successful file. Re-check this load's queue when it ends.
  return withTask(
    nextState,
    DELAY_TASK(200).map(() => loadNextFile(loadId))
  );
};

/**
 * When select dataset for export, apply cpu filter to selected dataset
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string|Array<string>} action.dataId dataset id
 * @public
 */
export const applyCPUFilterUpdater = (
  state: VisState,
  {dataId}: VisStateActions.ApplyCPUFilterUpdaterAction
): VisState => {
  // apply cpuFilter
  const dataIds = toArray(dataId);

  return dataIds.reduce((accu, id) => filterDatasetCPU(accu, id), state);
};

/**
 * User input to update the info of the map
 * @memberof visStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.info map info, e.g. `{title: 'hello'}`
 * @public
 */
export const setMapInfoUpdater = (
  state: VisState,
  action: VisStateActions.SetMapInfoUpdaterAction
): VisState => {
  const next = {...state.mapInfo, ...action.info};
  return {
    ...state,
    mapInfo: {
      title: optionalMapText(next.title),
      description: optionalMapText(next.description)
    }
  };
};
/** Remove automatic Points duplicated by specialized layers using the same lat/lng fields. */
function deduplicateAutoLayers(layers: Layer[]) {
  return layers.filter(
    point =>
      Object.getPrototypeOf(point) !== LayerClasses.point.prototype ||
      !layers.some(
        specialized =>
          (Object.getPrototypeOf(specialized) === LayerClasses.icon.prototype ||
            Object.getPrototypeOf(specialized) === LayerClasses.flowField.prototype) &&
          specialized.config.dataId === point.config.dataId &&
          ['lat', 'lng'].every(
            column =>
              specialized.config.columns[column]?.fieldIdx >= 0 &&
              specialized.config.columns[column]?.fieldIdx ===
                point.config.columns[column]?.fieldIdx
          )
      )
  );
}

/**
 * Helper function to update All layer domain and layer data of state
 */
export function addDefaultLayers(
  state: VisState,
  datasets: Datasets
): {state: VisState; newLayers: Layer[]} {
  const empty: Layer[] = [];
  const defaultLayers = Object.values(datasets).reduce((accu: Layer[], dataset) => {
    const foundLayers = findDefaultLayer(dataset, state.layerClasses);
    return accu.concat(deduplicateAutoLayers(foundLayers));
  }, empty);

  return {
    state: {
      ...state,
      layers: [...state.layers, ...defaultLayers],
      layerOrder: [
        // put new layers on top of old ones in reverse
        ...getLayerOrderFromLayers(defaultLayers),
        ...state.layerOrder
      ]
    },
    newLayers: defaultLayers
  };
}

/**
 * helper function to find default tooltips
 * @param {Object} state
 * @param {Object} dataset
 * @returns {Object} nextState
 */
export function addDefaultTooltips(state, dataset) {
  const tooltipFields = findFieldsToShow({
    ...dataset,
    maxDefaultTooltips: state.maxDefaultTooltips
  });
  const merged = {
    ...state.interactionConfig.tooltip.config.fieldsToShow,
    ...tooltipFields
  };

  return set(['interactionConfig', 'tooltip', 'config', 'fieldsToShow'], merged, state);
}

export function initialFileLoadingProgress(file, index) {
  const fileName = file.name || `Untitled File ${index}`;
  return {
    [fileName]: {
      // percent of current file
      percent: 0,
      message: '',
      fileName,
      error: null
    }
  };
}

export function updateFileLoadingProgressUpdater(state, {fileName, progress}) {
  // @ts-expect-error
  return pick_('fileLoadingProgress')(pick_(fileName)(merge_(progress)))(state);
}

function clearHoverPick(hoverInfo: VisState['hoverInfo']): VisState['hoverInfo'] {
  // The map popover still needs the pointer's map index and coordinate.
  return {...hoverInfo, picked: false, object: null, index: -1, layer: null};
}

type BinInputs = {data?: unknown; _filterData?: unknown};

function clearStaleBinPicks(
  picks: Pick<VisState, 'clicked' | 'hoverInfo'>,
  layer: Layer,
  previousData: BinInputs | undefined,
  nextData: BinInputs | undefined
): Pick<VisState, 'clicked' | 'hoverInfo'> {
  if (
    (layer.type !== 'grid' && layer.type !== 'hexagon') ||
    (previousData?.data === nextData?.data && previousData?._filterData === nextData?._filterData)
  ) {
    return picks;
  }

  const {clicked, hoverInfo} = picks;
  return {
    clicked: isPickFromLayer(layer, clicked) ? null : clicked,
    hoverInfo: isPickFromLayer(layer, hoverInfo) ? clearHoverPick(hoverInfo) : hoverInfo
  };
}

/**
 * Helper function to update layer domains for an array of datasets
 */
export function updateAllLayerDomainData<S extends VisState>(
  state: S,
  dataId: string | string[],
  updatedFilter?: Filter
): S {
  return updateLayerDomainData(state, dataId, updatedFilter);
}

function updateLayerDomainData<S extends VisState>(
  state: S,
  dataId: string | string[],
  updatedFilter?: Filter,
  affectedLayerIds?: ReadonlySet<string>,
  previousFilter?: Filter
): S {
  const dataIds = typeof dataId === 'string' ? [dataId] : dataId;
  const newLayers: Layer[] = [];
  const newLayerData: any[] = [];
  let picks = {clicked: state.clicked, hoverInfo: state.hoverInfo};

  state.layers.forEach((oldLayer, i) => {
    if (
      oldLayer.config.dataId &&
      dataIds.includes(oldLayer.config.dataId) &&
      (!affectedLayerIds || affectedLayerIds.has(oldLayer.id))
    ) {
      // Releasing a dynamic filter changes the domain of every layer sharing its dataset.
      const keepDomain =
        updatedFilter?.fixedDomain &&
        !(
          getApplicationConfig().enablePolygonFilteredLayerDomains &&
          (updatedFilter.type === FILTER_TYPES.polygon ||
            (previousFilter && !previousFilter.fixedDomain))
        );
      const newLayer = keepDomain
        ? oldLayer
        : oldLayer.updateLayerDomain(state.datasets, updatedFilter);

      const previousData = state.layerData[i];
      const {layerData, layer} = calculateLayerData(newLayer, state, previousData);

      picks = clearStaleBinPicks(picks, oldLayer, previousData, layerData);

      newLayers.push(layer);
      newLayerData.push(layerData);
    } else {
      newLayers.push(oldLayer);
      newLayerData.push(state.layerData[i]);
    }
  });

  return {...state, layers: newLayers, layerData: newLayerData, ...picks};
}

export function updateAnimationDomain<S extends VisState>(state: S): S {
  // merge all animatable layer domain and update global config
  const animatableLayers = getAnimatableVisibleLayers(state.layers);

  if (!animatableLayers.length) {
    return {
      ...state,
      animationConfig: {
        ...state.animationConfig,
        domain: null,
        isAnimating: false,
        timeSteps: null,
        defaultTimeFormat: null
      }
    };
  }

  const layerDomains = animatableLayers.map(l => l.config.animation.domain || []);
  // @ts-ignore
  const mergedDomain = mergeTimeDomains(layerDomains);
  const defaultTimeFormat = getTimeWidgetTitleFormatter(mergedDomain);

  // merge timeSteps
  let mergedTimeSteps: number[] | null = uniq<number>(
    animatableLayers.reduce((accu, layer) => {
      accu.push(...(layer.config.animation.timeSteps || []));
      return accu;
    }, [])
  ).sort((a, b) => a - b);

  mergedTimeSteps = mergedTimeSteps.length ? mergedTimeSteps : null;

  // TODO: better handling of duration calculation
  const duration = mergedTimeSteps
    ? (BASE_SPEED * (1000 / FPS)) / mergedTimeSteps.length / (state.animationConfig.speed || 1)
    : null;

  const nextState = {
    ...state,
    animationConfig: {
      ...state.animationConfig,
      domain: mergedDomain,
      defaultTimeFormat,
      duration,
      timeSteps: mergedTimeSteps
    }
  };

  // reset currentTime based on new domain
  const syncedFilter = state.filters?.find(f => (f as TimeRangeFilter).syncedWithLayerTimeline) as
    | TimeRangeFilter
    | undefined;

  // if synced filter exist wee need to merge animationConfig and filter domains
  // and validate the current time against the new merged domain
  const newAnimationDomain = syncedFilter
    ? mergeTimeDomains([mergedDomain, syncedFilter.domain])
    : mergedDomain;
  const currentTime = isInRange(state.animationConfig.currentTime, newAnimationDomain)
    ? state.animationConfig.currentTime
    : newAnimationDomain[0];

  if (currentTime !== state.animationConfig.currentTime) {
    // if currentTime changed, need to call animationTimeUpdater to re call formatLayerData
    return setLayerAnimationTimeUpdater(nextState, {value: currentTime});
  }

  return nextState;
}

/**
 * Update the status of the editor
 * @memberof visStateUpdaters
 * @public
 */
export const setEditorModeUpdater = (
  state: VisState,
  {mode}: VisStateActions.SetEditorModeUpdaterAction
): VisState => {
  const sketchesEnabled = getApplicationConfig().enableDrawOnMapSketches;
  if (
    !sketchesEnabled &&
    (mode === EDITOR_MODES.DRAW_POINT || mode === EDITOR_MODES.DRAW_LINESTRING)
  ) {
    return state;
  }

  return {
    ...state,
    editor: {
      ...state.editor,
      mode,
      selectedFeature: null
    }
  };
};

// const featureToFilterValue = (feature) => ({...feature, id: feature.id});
/**
 * Update editor features
 * @memberof visStateUpdaters
 * @public
 */
export function setFeaturesUpdater(
  state: VisState,
  {features = []}: VisStateActions.SetFeaturesUpdaterAction
): VisState {
  const lastFeature = features.length && features[features.length - 1];

  const newState = {
    ...state,
    editor: {
      ...state.editor,
      // only save none filter features to editor
      features: features.filter(f => !getFilterIdInFeature(f)),
      mode:
        lastFeature && lastFeature.properties?.isClosed
          ? // Rectangles and lassos apply their filter right away; that updater sets the mode.
            ['Rectangle', LASSO_SHAPE].includes(lastFeature.properties?.shape)
            ? state.editor.mode
            : EDITOR_MODES.EDIT
          : state.editor.mode
    }
  };

  // Retrieve existing feature
  const {selectedFeature} = state.editor;

  // If no feature is selected we can simply return since no operations
  if (!selectedFeature) {
    return newState;
  }

  // TODO: check if the feature has changed
  const feature = features.find(f => f.id === selectedFeature.id);

  // if feature is part of a filter
  const filterId = feature && getFilterIdInFeature(feature);
  if (filterId && feature) {
    // add bbox for polygon filter to speed up filtering
    if (feature.properties) feature.properties.bbox = bbox(feature as unknown as AllGeoJSON);
    const featureValue = featureToFilterValue(feature, filterId);
    const filterIdx = state.filters.findIndex(fil => fil.id === filterId);
    // @ts-ignore
    return setFilterUpdater(newState, {
      idx: filterIdx,
      prop: 'value',
      value: featureValue
    });
  }

  return newState;
}

function findEditorFeature(state: VisState, feature?: Feature | null): Feature | null {
  if (!feature?.id) {
    return feature || null;
  }
  if (state.editor.selectedFeature?.id === feature.id) {
    return state.editor.selectedFeature;
  }
  const fromEditor = state.editor.features.find(item => item.id === feature.id);
  if (fromEditor) {
    return fromEditor;
  }
  const filterId = getFilterIdInFeature(feature);
  if (filterId) {
    const filter = state.filters.find(item => item.id === filterId);
    if (filter?.value) {
      return filter.value;
    }
  }
  return feature;
}

/**
 * Set user-facing GeoJSON properties on a sketch or polygon-filter feature.
 * @memberof visStateUpdaters
 * @public
 */
export function setEditorFeaturePropertiesUpdater(
  state: VisState,
  {feature, properties}: VisStateActions.SetEditorFeaturePropertiesUpdaterAction
): VisState {
  if (!getApplicationConfig().enableDrawOnMapSketches) {
    return state;
  }

  const source = findEditorFeature(state, feature);
  if (!source?.id) {
    return state;
  }

  const nextFeature = mergeUserFeatureProperties(source, properties);
  const filterId = getFilterIdInFeature(nextFeature);
  const nextEditor = {
    ...state.editor,
    features: filterId
      ? state.editor.features
      : state.editor.features.map(item => (item.id === nextFeature.id ? nextFeature : item)),
    selectedFeature:
      state.editor.selectedFeature?.id === nextFeature.id
        ? nextFeature
        : state.editor.selectedFeature
  };

  const nextState = {
    ...state,
    editor: nextEditor
  };

  if (!filterId) {
    return nextState;
  }

  const filterIdx = state.filters.findIndex(item => item.id === filterId);
  if (filterIdx < 0) {
    return nextState;
  }

  return setFilterUpdater(nextState, {
    idx: filterIdx,
    prop: 'value',
    value: featureToFilterValue(nextFeature, filterId)
  });
}

/**
 * Set the current selected feature
 * @memberof visStateUpdaters
 * @public
 */
export const setSelectedFeatureUpdater = (
  state: VisState,
  {feature, selectionContext}: VisStateActions.SetSelectedFeatureUpdaterAction
): VisState => {
  // add bbox for polygon filter to speed up filtering
  let selectedFeature = feature;
  if (feature?.properties) {
    selectedFeature = {
      ...feature,
      properties: {
        ...feature.properties,
        bbox: bbox(feature as unknown as AllGeoJSON)
      }
    };
  }
  return {
    ...state,
    editor: {
      ...state.editor,
      selectedFeature,
      selectionContext
    }
  };
};

/**
 * Delete existing feature from filters
 * @memberof visStateUpdaters
 * @public
 */
export function deleteFeatureUpdater(
  state: VisState,
  {feature}: VisStateActions.DeleteFeatureUpdaterAction
): VisState {
  if (!feature) {
    return state;
  }

  const newState = {
    ...state,
    editor: {
      ...state.editor,
      selectedFeature: null
    }
  };

  if (getFilterIdInFeature(feature)) {
    const filterIdx = newState.filters.findIndex(f => f.id === getFilterIdInFeature(feature));

    return filterIdx > -1 ? removeFilterUpdater(newState, {idx: filterIdx}) : newState;
  }

  // modify editor object
  const newEditor = {
    ...state.editor,
    features: state.editor.features.filter(f => f.id !== feature.id),
    selectedFeature: null
  };

  return {
    ...state,
    editor: newEditor
  };
}

/**
 * Toggle feature as layer filter
 * @memberof visStateUpdaters
 * @public
 */
export function setPolygonFilterLayerUpdater(
  state: VisState,
  payload: VisStateActions.SetPolygonFilterLayerUpdaterAction
): VisState {
  const {layer, feature} = payload;
  const filterId = getFilterIdInFeature(feature);

  // let newFilter = null;
  let filterIdx;
  let newLayerId = [layer.id];
  let newState = state;
  // If polygon filter already exists, we need to find out if the current layer is already included
  if (filterId) {
    filterIdx = state.filters.findIndex(f => f.id === filterId);

    if (!state.filters[filterIdx]) {
      // what if filter doesn't exist?... not possible.
      // because features in the editor is passed in from filters and editors.
      // but we will move this feature back to editor just in case
      const noneFilterFeature = {
        ...feature,
        properties: {
          ...feature.properties,
          filterId: null
        }
      };

      return {
        ...state,
        editor: {
          ...state.editor,
          features: [...state.editor.features, noneFilterFeature],
          selectedFeature: noneFilterFeature
        }
      };
    }
    const filter = state.filters[filterIdx];
    const {layerId = []} = filter;
    const isLayerIncluded = layerId.includes(layer.id);

    newLayerId = isLayerIncluded
      ? // if layer is included, remove it
        layerId.filter(l => l !== layer.id)
      : [...layerId, layer.id];

    // Last layer removed: turn the filter polygon back into a sketch
    if (!newLayerId.length) {
      return removePolygonFilterToSketch(newState, filterIdx, feature, true);
    }
  } else {
    // if we haven't create the polygon filter, create it
    const newFilter = generatePolygonFilter([], feature);
    filterIdx = state.filters.length;

    // add feature, remove feature from eidtor
    newState = {
      ...state,
      filters: [...state.filters, newFilter],
      editor: {
        ...state.editor,
        features: state.editor.features.filter(f => f.id !== feature.id),
        selectedFeature: newFilter.value
      }
    };
  }

  return setFilterUpdater(newState, {
    idx: filterIdx,
    prop: 'layerId',
    value: newLayerId
  });
}

/**
 * Apply polygon filter to all visible layers
 * @memberof visStateUpdaters
 * @public
 */
export function setPolygonFilterAllLayersUpdater(
  state: VisState,
  payload: VisStateActions.SetPolygonFilterAllLayersUpdaterAction
): VisState {
  const {feature} = payload;

  const newFilter = generatePolygonFilter([], feature);
  const filterIdx = state.filters.length;

  const newState: VisState = {
    ...state,
    filters: [...state.filters, newFilter],
    editor: {
      ...state.editor,
      features: state.editor.features.filter(f => f.id !== feature.id),
      selectedFeature: newFilter.value,
      mode: EDITOR_MODES.EDIT
    }
  };

  const visibleLayerIds = get(payload, 'visibleLayerIds');
  const allLayerIds = Array.isArray(visibleLayerIds)
    ? visibleLayerIds
    : state.layers.filter(l => l.config.isVisible).map(l => l.id);

  return setFilterUpdater(newState, {
    idx: filterIdx,
    prop: 'layerId',
    value: allLayerIds
  });
}

/**
 * Sort the data table by a column. Without `mode`, it switches between ascending and descending.
 * @memberof visStateUpdaters
 * @public
 */
export function sortTableColumnUpdater(
  state: VisState,
  {dataId, column, mode}: VisStateActions.SortTableColumnUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }
  let sortMode = mode;
  if (!sortMode) {
    const currentMode = get(dataset, ['sortColumn', column]);
    // @ts-ignore - should be fixable in a TS file
    sortMode = currentMode
      ? Object.keys(SORT_ORDER).find(m => m !== currentMode)
      : SORT_ORDER.ASCENDING;
  }

  const sorted = sortDatasetByColumn(dataset, column, sortMode);
  return set(['datasets', dataId], sorted, state);
}

/**
 * Pin or unpin a column in the data table
 * @memberof visStateUpdaters
 * @public
 */
export function pinTableColumnUpdater(
  state: VisState,
  {dataId, column}: VisStateActions.PinTableColumnUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }
  const newDataset = pinTableColumns(dataset, column);

  return set(['datasets', dataId], newDataset, state);
}

/**
 * Show or hide a column in the data table
 * @memberof visStateUpdaters
 * @public
 */
export function toggleTableColumnHiddenUpdater(
  state: VisState,
  {dataId, column}: VisStateActions.ToggleTableColumnHiddenUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }
  return set(['datasets', dataId], toggleHiddenTableColumn(dataset, column), state);
}

/**
 * Show every hidden column in the data table
 * @memberof visStateUpdaters
 * @public
 */
export function showAllTableColumnsUpdater(
  state: VisState,
  {dataId}: VisStateActions.ShowAllTableColumnsUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }
  return set(['datasets', dataId], showAllTableColumns(dataset), state);
}

/**
 * Copy column content as strings
 * @memberof visStateUpdaters
 * @public
 */
export function copyTableColumnUpdater(
  state: VisState,
  {dataId, column}: VisStateActions.CopyTableColumnUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }
  const fieldIdx = dataset.fields.findIndex(f => f.name === column);
  if (fieldIdx < 0) {
    return state;
  }
  const {type} = dataset.fields[fieldIdx];
  const text = dataset.dataContainer
    .map(row => parseFieldValue(row.valueAt(fieldIdx), type), true)
    .join('\n');

  copy(text);

  return state;
}

/**
 * Set display format from columns from user selection
 * @memberof visStateUpdaters
 * @public
 */
export function setColumnDisplayFormatUpdater(
  state: VisState,
  {dataId, formats}: VisStateActions.SetColumnDisplayFormatUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  if (!dataset) {
    return state;
  }
  let newFields = dataset.fields;
  Object.keys(formats).forEach(column => {
    const fieldIdx = dataset.fields.findIndex(f => f.name === column);
    if (fieldIdx >= 0) {
      const displayFormat = formats[column];
      const field = newFields[fieldIdx];
      newFields = swap_(merge_({displayFormat})(field) as {id: string})(
        newFields as {id: string}[]
      ) as Field[];
    }
  });

  const newDataset = copyTableAndUpdate(dataset, {fields: newFields as Field[]});
  let newState = pick_('datasets')(merge_({[dataId]: newDataset}))(state);
  const textLabelLayerIndexes: number[] = [];

  // Layer configs retain their own field objects, so keep those copies in sync
  // with the display format stored on the dataset field.
  newState = {
    ...newState,
    layers: newState.layers.map((layer, layerIndex) => {
      // Column names are not unique across datasets. Only update layers that
      // belong to the dataset targeted by this action.
      if (layer.config.dataId !== dataId) {
        return layer;
      }

      const colorField = layer.config?.colorField;
      const updatedColorField =
        colorField?.name && colorField.name in formats
          ? {...colorField, displayFormat: formats[colorField.name]}
          : null;
      // Text labels also keep field copies instead of reading dataset.fields at render time.
      const textLabel = layer.config.textLabel.map(label => {
        const field = mapTextLabelField(label.field, labelField =>
          labelField.name in formats
            ? {...labelField, displayFormat: formats[labelField.name]}
            : labelField
        );
        return field === label.field ? label : {...label, field: field ?? null};
      });
      const updateTextLabel = textLabel.some(
        (label, index) => label !== layer.config.textLabel[index]
      );
      if (updateTextLabel) {
        textLabelLayerIndexes.push(layerIndex);
      }

      return updatedColorField || updateTextLabel
        ? layer.updateLayerConfig({
            ...(updatedColorField ? {colorField: updatedColorField} : {}),
            ...(updateTextLabel ? {textLabel} : {})
          })
        : layer;
    })
  };

  if (textLabelLayerIndexes.length) {
    // Label accessors and character sets are cached in layerData. Rebuild them
    // immediately so the new format appears without removing and re-adding the label field.
    const layers = newState.layers.slice();
    const layerData = newState.layerData.slice();
    textLabelLayerIndexes.forEach(layerIndex => {
      const result = calculateLayerData(layers[layerIndex], newState, layerData[layerIndex]);
      layers[layerIndex] = result.layer;
      layerData[layerIndex] = result.layerData;
    });
    newState = {...newState, layers, layerData};
  }

  return newState;
}

type LoadColumnStatsTaskPayload = {
  dataset: VisState['datasets'][string];
  field: Field;
};

function getMappedValue(filterProps?: FilterProps | null): unknown[] | undefined {
  if (filterProps && 'mappedValue' in filterProps && Array.isArray(filterProps.mappedValue)) {
    return filterProps.mappedValue;
  }
  return undefined;
}

function yieldForPaint(): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, 0);
  });
}

async function requestDatasetColumnStatistics({dataset, field}: LoadColumnStatsTaskPayload) {
  // Yield so the data table and per-column loading spinners can paint first.
  await yieldForPaint();
  const filterProps = field.filterProps || dataset.getColumnFilterProps(field.name);
  const mappedValue = getMappedValue(filterProps);
  const values = mappedValue ?? collectColumnValues(dataset.dataContainer, field.fieldIdx);
  const result = await getColumnStatistics({
    values,
    fieldType: field.type
  });

  return {result, filterProps};
}

const LOAD_COLUMN_STATS_TASK = Task.fromPromise(
  requestDatasetColumnStatistics,
  'LOAD_COLUMN_STATS_TASK'
);

/**
 * Start loading column statistics for one or more fields.
 * @memberof visStateUpdaters
 * @public
 */
export function loadColumnStatsUpdater(
  state: VisState,
  {dataId, fieldName}: VisStateActions.LoadColumnStatsUpdaterAction
): VisState {
  const fieldNamesToLoad = toArray(fieldName);
  const dataset = state.datasets[dataId];
  const fieldsToLoad = dataset?.fields.filter(f => fieldNamesToLoad.includes(f.name));
  if (!dataset || !fieldsToLoad.length) {
    return state;
  }

  const newFields = dataset.fields.map(field =>
    fieldNamesToLoad.includes(field.name) ? {...field, isLoadingStats: true} : field
  );
  const newDataset = copyTableAndUpdate(dataset, {fields: newFields});

  const tasks = fieldsToLoad.map(f =>
    LOAD_COLUMN_STATS_TASK({dataset: newDataset, field: f}).bimap(
      ({result, filterProps}) =>
        loadColumnStatsSuccess(newDataset.id, f.name, result, filterProps, {
          fieldType: f.type
        }),
      (error: Error) =>
        loadColumnStatsError(newDataset.id, f.name, error, {
          fieldType: f.type
        })
    )
  );
  const nextState = pick_('datasets')(merge_({[dataId]: newDataset}))(state);

  return withTask(nextState, tasks);
}

/**
 * Persist loaded column statistics on the field.
 * @memberof visStateUpdaters
 * @public
 */
export function loadColumnStatsSuccessUpdater(
  state: VisState,
  {
    result,
    filterProps,
    dataId,
    fieldName,
    fieldType
  }: VisStateActions.LoadColumnStatsSuccessUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  const field = (dataset?.fields || []).find(f => f.name === fieldName);
  if (!dataset || !field || (fieldType !== undefined && field.type !== fieldType)) {
    return state;
  }

  const newFilterProps = {
    ...filterProps,
    columnStats: result
  };
  const newFields = dataset.fields.map(f =>
    f.name === fieldName ? {...f, filterProps: newFilterProps, isLoadingStats: false} : f
  );
  const newDataset = copyTableAndUpdate(dataset, {fields: newFields});
  return pick_('datasets')(merge_({[dataId]: newDataset}))(state);
}

/**
 * Clear loading flag when column statistics fail.
 * @memberof visStateUpdaters
 * @public
 */
export function loadColumnStatsErrorUpdater(
  state: VisState,
  {error, dataId, fieldName, fieldType}: VisStateActions.LoadColumnStatsErrorUpdaterAction
): VisState {
  const dataset = state.datasets[dataId];
  const field = (dataset?.fields || []).find(f => f.name === fieldName);
  if (!dataset || !field || (fieldType !== undefined && field.type !== fieldType)) {
    return state;
  }
  Console.error(error);
  const newFields = dataset.fields.map(f =>
    f.name === fieldName ? {...f, isLoadingStats: false} : f
  );
  const newDataset = copyTableAndUpdate(dataset, {fields: newFields});
  return pick_('datasets')(merge_({[dataId]: newDataset}))(state);
}

/**
 * Show or hide the sketches drawn on the map
 * @memberof visStateUpdaters
 * @public
 */
export function toggleEditorVisibilityUpdater(
  state: VisState,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  action: VisStateActions.ToggleEditorVisibilityUpdaterAction
): VisState {
  return {
    ...state,
    editor: {
      ...state.editor,
      visible: !state.editor.visible
    }
  };
}

/**
 * Convert editor sketch features into a GeoJSON dataset/layer and clear the sketches.
 * @memberof visStateUpdaters
 * @public
 */
export function convertEditorFeaturesToLayerUpdater(
  state: VisState,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _action: VisStateActions.ConvertEditorFeaturesToLayerUpdaterAction
): VisState {
  if (!getApplicationConfig().enableDrawOnMapSketches) {
    return state;
  }

  const features = state.editor.features;
  if (!features.length) {
    return state;
  }

  let data;
  try {
    data = processConvertedGeojson(editorFeaturesToFeatureCollection(features));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return withTask(
      state,
      ACTION_TASK_ADD_NOTIFICATION().map(() =>
        addNotification(
          errorNotification({
            message: `Failed to convert drawn geometry to a layer: ${message}`,
            id: 'convert-editor-features'
          })
        )
      )
    );
  }

  const clearedState: VisState = {
    ...state,
    editor: {
      ...state.editor,
      features: [],
      selectedFeature: null,
      mode: EDITOR_MODES.EDIT
    }
  };

  const labelId = Math.floor(Math.random() * 90) + 10;

  return updateVisDataUpdater(clearedState, {
    datasets: {
      info: {
        id: `drawn-geometry-${generateHashId(6)}`,
        label: `Drawn Geometry ${labelId}`
      },
      data
    },
    options: {
      keepExistingConfig: true,
      centerMap: false,
      autoCreateLayers: true
    }
  });
}

/**
 * Copy in-memory rows (or loaded vector-tile features, or loaded 3D tile point
 * cloud points) inside the selected Draw on Map polygon into a new dataset.
 * Raster tiles download a PNG clip and a GeoJSON sidecar (bbox rectangle + stats)
 * instead of creating a dataset. WMS layers download a GetMap PNG of the
 * drawing's bbox and a GeoJSON sidecar.
 * @memberof visStateUpdaters
 * @public
 */
export function extractDataFromFeatureUpdater(
  state: VisState,
  {layerId}: VisStateActions.ExtractDataFromFeatureUpdaterAction
): VisState {
  const feature = state.editor.selectedFeature;
  const layer = state.layers.find(l => l.id === layerId);
  const dataId = layer?.config.dataId;
  let dataset = dataId ? state.datasets[dataId] : null;

  if (!layer || !dataset || !dataId) {
    return state;
  }

  const isTiledExtract =
    isVectorTileExtractLayer(layer) ||
    isRasterTileExtractLayer(layer) ||
    isWMSExtractLayer(layer) ||
    isTile3DExtractLayer(layer);

  // GPU range/time filters are not reflected in filteredIndex; evaluate them on CPU
  // the same way export data does, then clip the result to the drawing.
  if (!isTiledExtract) {
    state = filterDatasetCPU(state, dataId);
    dataset = state.datasets[dataId];
    if (!dataset) {
      return state;
    }
  }

  let extracted;
  try {
    extracted = extractRowsInsideFeature({layer, dataset, feature});
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return withTask(
      state,
      ACTION_TASK_ADD_NOTIFICATION().map(() =>
        addNotification(
          errorNotification({
            message: `Failed to extract data: ${message}`,
            id: 'extract-data-from-feature'
          })
        )
      )
    );
  }

  if (!extracted) {
    return state;
  }

  if (!extracted.rowCount) {
    return withTask(
      state,
      ACTION_TASK_ADD_NOTIFICATION().map(() =>
        addNotification(
          errorNotification({
            message: isRasterTileExtractLayer(layer)
              ? 'No loaded raster pixels found inside the selected drawing'
              : isWMSExtractLayer(layer)
              ? 'Select a WMS layer with a service URL before extracting an image clip'
              : isTile3DExtractLayer(layer)
              ? 'No loaded point cloud points found inside the selected drawing. Only point cloud 3D tiles can be extracted.'
              : isVectorTileExtractLayer(layer)
              ? 'No loaded vector tile features found inside the selected drawing'
              : 'No rows found inside the selected drawing',
            id: 'extract-data-from-feature-empty'
          })
        )
      )
    );
  }

  if (isRasterTileExtractLayer(layer)) {
    const polygon = feature;
    const download =
      typeof (layer as any).downloadClip === 'function'
        ? Promise.resolve((layer as any).downloadClip(polygon))
        : Promise.resolve({png: false, json: false});
    return withTask(
      state,
      UNWRAP_TASK(download).bimap(
        (result: {png?: boolean} | null) =>
          addNotification(
            result?.png
              ? successNotification({
                  message: 'Downloaded raster clip image and stats file',
                  id: 'extract-raster-clip'
                })
              : errorNotification({
                  message: 'Failed to download raster clip image',
                  id: 'extract-raster-clip'
                })
          ),
        err =>
          addNotification(
            errorNotification({
              message: `Failed to download raster clip: ${
                err instanceof Error ? err.message : String(err)
              }`,
              id: 'extract-raster-clip'
            })
          )
      )
    );
  }

  if (isWMSExtractLayer(layer)) {
    const download =
      typeof (layer as any).downloadClip === 'function'
        ? Promise.resolve((layer as any).downloadClip(feature))
        : Promise.resolve({png: false, json: false});
    return withTask(
      state,
      UNWRAP_TASK(download).bimap(
        (result: {png?: boolean} | null) =>
          addNotification(
            result?.png
              ? // WMS images come from third-party services with their own terms;
                // the user has to check that copying them is allowed.
                createNotification({
                  type: 'warning',
                  message:
                    "Downloaded WMS clip image and request file. Check the WMS provider's terms of use before using or sharing this image.",
                  id: 'extract-wms-clip'
                })
              : errorNotification({
                  message: 'Failed to download WMS clip image: the server did not return an image',
                  id: 'extract-wms-clip'
                })
          ),
        err =>
          addNotification(
            errorNotification({
              message: `Failed to download WMS clip: ${
                err instanceof Error ? err.message : String(err)
              }`,
              id: 'extract-wms-clip'
            })
          )
      )
    );
  }

  let data;
  try {
    data =
      extracted.kind === 'geojson'
        ? processConvertedGeojson({
            type: 'FeatureCollection',
            features: extracted.features
          })
        : {fields: extracted.fields, rows: extracted.rows};
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return withTask(
      state,
      ACTION_TASK_ADD_NOTIFICATION().map(() =>
        addNotification(
          errorNotification({
            message: `Failed to extract data: ${message}`,
            id: 'extract-data-from-feature'
          })
        )
      )
    );
  }

  const nextState = updateVisDataUpdater(state, {
    datasets: {
      info: {
        id: `extract-${generateHashId(6)}`,
        label: `Extracted ${dataset.label}`
      },
      data
    },
    options: {
      keepExistingConfig: true,
      centerMap: false,
      autoCreateLayers: true
    }
  });

  if (!isTile3DExtractLayer(layer)) {
    return nextState;
  }

  // 3D tiles come from third-party services with their own terms. Google
  // Photorealistic 3D Tiles are never extracted; for any other source the
  // user has to check that copying the data is allowed.
  const truncatedMessage =
    extracted.kind === 'table' && extracted.truncated
      ? ` Only the first ${extracted.rowCount.toLocaleString()} points were copied.`
      : '';
  return withTask(
    nextState,
    ACTION_TASK_ADD_NOTIFICATION().map(() =>
      addNotification(
        createNotification({
          type: 'warning',
          message: `Extracted ${extracted.rowCount.toLocaleString()} points from loaded 3D tiles.${truncatedMessage} Check the 3D tiles provider's terms of use before using or sharing this data.`,
          id: 'extract-tile3d-data-policy'
        })
      )
    )
  );
}

/**
 * Set the time format and timezone of a time filter
 * @memberof visStateUpdaters
 * @public
 */
export function setFilterAnimationTimeConfigUpdater(
  state: VisState,
  {idx, config}: VisStateActions.SetFilterAnimationTimeConfigAction
): VisState {
  const oldFilter = state.filters[idx];
  if (!oldFilter) {
    Console.error(`filters.${idx} is undefined`);
    return state;
  }
  if (oldFilter.type !== FILTER_TYPES.timeRange) {
    Console.error(
      `setFilterAnimationTimeConfig can only be called to update a time filter. check filter.type === 'timeRange'`
    );
    return state;
  }

  const updates = checkTimeConfigArgs(config);

  return pick_('filters')(swap_(merge_(updates)(oldFilter)))(state);
}

function checkTimeConfigArgs(config) {
  const allowed = ['timeFormat', 'timezone'];
  return Object.keys(config).reduce((accu, prop) => {
    if (!allowed.includes(prop)) {
      Console.error(
        `setLayerAnimationTimeConfig takes timeFormat and/or timezone as options, found ${prop}`
      );
      return accu;
    }

    // here we are NOT checking if timezone or timeFormat input is valid
    accu[prop] = config[prop];
    return accu;
  }, {});
}

/**
 * Set the time format and timezone of layer animation
 * @memberof visStateUpdaters
 * @public
 */
export function setLayerAnimationTimeConfigUpdater(
  state: VisState,
  {config}: VisStateActions.SetLayerAnimationTimeConfigAction
): VisState {
  if (!config) {
    return state;
  }
  const updates = checkTimeConfigArgs(config);
  return pick_('animationConfig')(merge_(updates))(state);
}

/**
 * Update editor
 */
export function layerFilteredItemsChangeUpdater<S extends VisState>(
  state: S,
  action: VisStateActions.LayerFilteredItemsChangeAction
): S {
  const {event, layer} = action;
  const {id: deckglLayerId, count} = event;
  if (!layer) {
    Console.warn(`layerFilteredItems layer doesnt exists`);
    return state;
  }
  if (layer.filteredItemCount?.[deckglLayerId] === count) {
    return state;
  }

  layer.filteredItemCount = {
    ...layer.filteredItemCount,
    [deckglLayerId]: count
  };

  return {
    ...state,
    layers: swap_(layer)(state.layers)
  };
}

/**
 * Update WMS feature info and pin tooltip
 */
export function wmsFeatureInfoUpdater<S extends VisState>(
  state: S,
  action: VisStateActions.WMSFeatureInfoAction
): S {
  const {layer, featureInfo, coordinate} = action;
  if (!layer) {
    console.warn(`WMS feature info layer doesn't exist`);
    return state;
  }

  // Create a clicked object similar to layerClickUpdater to pin the tooltip
  const clicked = featureInfo
    ? {
        picked: true,
        object: {
          wmsFeatureInfo: featureInfo
        },
        coordinate: coordinate || [0, 0],
        layer: {
          props: {
            idx: state.layers.findIndex(l => l.id === layer.id),
            id: layer.id
          }
        }
      }
    : null;

  return {
    ...state,
    clicked
  };
}

// eslint-disable-next-line max-statements
/**
 * Sync a time filter with the layer timeline, or stop syncing it
 * @memberof visStateUpdaters
 * @public
 */
export function syncTimeFilterWithLayerTimelineUpdater<S extends VisState>(
  state: S,
  action: VisStateActions.SyncTimeFilterWithLayerTimelineAction
): S {
  const {idx: filterIdx, enable = false} = action;

  const filter = state.filters[filterIdx] as TimeRangeFilter;

  let newState = state;
  let newFilter = filter;

  // if we enable sync we are going to merge filter and animationConfig domains and store into filter.domain
  if (enable) {
    const animatableLayers = getAnimatableVisibleLayers(newState.layers);
    // if no animatableLayers are present we simply return
    if (!animatableLayers.length) {
      return newState;
    }

    const intervalBasedAnimationLayers = getIntervalBasedAnimationLayers(animatableLayers);
    const hasIntervalBasedAnimationLayer = Boolean(intervalBasedAnimationLayers.length);

    const newFilterDomain = mergeTimeDomains([filter.domain, newState.animationConfig.domain]);

    // we only update animationWindow if we have interval based animation layers with defined intervals and the current filter animation window is not interval
    if (hasIntervalBasedAnimationLayer) {
      if (filter.animationWindow !== ANIMATION_WINDOW.interval) {
        newState = setFilterAnimationWindowUpdater(newState, {
          id: filter.id,
          animationWindow: ANIMATION_WINDOW.interval
        });
      }

      newFilter = newState.filters[filterIdx] as TimeRangeFilter;

      // adjust time filter interval
      newFilter = adjustTimeFilterInterval(newState, newFilter);

      // replace filter in state with newFilter
      newState = {
        ...newState,
        filters: swap_<Filter>(newFilter)(newState.filters)
      };
    }

    newFilter = newState.filters[filterIdx] as TimeRangeFilter;

    // adjust value based on new domain
    const newFilterValue = adjustValueToFilterDomain(
      newFilter.animationWindow === ANIMATION_WINDOW.interval
        ? [newFilterDomain[0], newFilterDomain[0]]
        : newFilterDomain,
      {...newFilter, domain: newFilterDomain}
    );

    newState = setFilterUpdater(newState, {
      idx: filterIdx,
      prop: 'value',
      value: newFilterValue
    });

    newFilter = {
      ...(newState.filters[filterIdx] as TimeRangeFilter),
      syncedWithLayerTimeline: true
    };

    // replace filter in state with newFilter
    newState = {
      ...newState,
      filters: swap_<Filter>(newFilter)(newState.filters)
    };

    newState = setTimeFilterTimelineModeUpdater(newState, {
      id: newFilter.id,
      mode: getSyncAnimationMode(newFilter)
    });

    newFilter = newState.filters[filterIdx] as TimeRangeFilter;

    // set the animation config value to match filter value
    return setLayerAnimationTimeUpdater(newState, {
      value: getTimelineValueFromFilter(newFilter)
    });
  }

  // set domain and step
  newFilter = {
    ...filter,
    syncedWithLayerTimeline: false
  };

  // replace filter in state with newFilter
  newState = {
    ...newState,
    filters: swap_<Filter>(newFilter)(newState.filters)
  };

  // reset sync timeline mode
  newState = setTimeFilterTimelineModeUpdater(newState, {
    id: newFilter.id,
    mode: SYNC_TIMELINE_MODES.end
  });

  newFilter = newState.filters[filterIdx] as TimeRangeFilter;

  // reset filter value
  const newFilterValue = adjustValueToFilterDomain(newFilter.domain, newFilter);

  newState = setFilterUpdater(newState, {
    idx: filterIdx,
    prop: 'value',
    value: newFilterValue
  });

  newState = setTimeFilterTimelineModeUpdater(newState, {
    id: newFilter.id,
    mode: getSyncAnimationMode(newFilter)
  });

  // reset animation config current time to
  return setLayerAnimationTimeUpdater(newState, {
    value: newState.animationConfig.domain?.[0] ?? null
  });
}

/**
 * Set whether the layer timeline follows the start or the end of a synced time filter
 * @memberof visStateUpdaters
 * @public
 */
export function setTimeFilterTimelineModeUpdater<S extends VisState>(
  state: S,
  action: VisStateActions.setTimeFilterSyncTimelineModeAction
) {
  const {id: filterId, mode: syncTimelineMode} = action;

  const filterIdx = state.filters.findIndex(f => f.id === filterId);
  if (filterIdx === -1) {
    return state;
  }

  const filter = state.filters[filterIdx] as TimeRangeFilter;

  if (!validateSyncAnimationMode(filter, syncTimelineMode)) {
    return state;
  }

  const newFilter = {
    ...filter,
    syncTimelineMode
  };

  const newState = {
    ...state,
    filters: swap_<Filter>(newFilter)(state.filters)
  };

  return adjustAnimationConfigWithFilter(newState, filterIdx);
}

/**
 * Update state of the loading indicator.
 * @memberof visStateUpdaters
 * @param state visState
 * @param action
 * @param action.payload Payload with change of number of active loading actions.
 * @returns nextState
 * @public
 */
export const setLoadingIndicatorUpdater = (
  state: VisState,
  {payload: {change}}: {payload: SetLoadingIndicatorPayload}
): VisState => {
  let {loadingIndicatorValue} = state;
  if (!loadingIndicatorValue) {
    loadingIndicatorValue = 0;
  }

  const nextValue = Math.max(loadingIndicatorValue + change, 0);
  return {
    ...state,
    loadingIndicatorValue: nextValue,
    ...(nextValue === 0 &&
    (Object.keys(state.loadingProgress || {}).length ||
      Object.keys(state.loadingProcessing || {}).length)
      ? {loadingProgress: {}, loadingProcessing: {}}
      : {})
  };
};

/**
 * Record download progress for an in-flight remote dataset hydrate.
 * @memberof visStateUpdaters
 * @public
 */
export function setLoadingProgressUpdater(
  state: VisState,
  {id, percent, phase}: VisStateActions.SetLoadingProgressUpdaterAction
): VisState {
  if ((state.loadingIndicatorValue || 0) <= 0) {
    return state;
  }
  const nextPercent = Number.isFinite(percent)
    ? Math.max(0, Math.min(100, Math.round(percent)))
    : 0;
  const processing = phase === 'processing';
  if (
    state.loadingProgress?.[id] === nextPercent &&
    Boolean(state.loadingProcessing?.[id]) === processing
  ) {
    return state;
  }
  return {
    ...state,
    loadingProgress: {
      ...state.loadingProgress,
      [id]: nextPercent
    },
    ...(processing
      ? {
          loadingProcessing: {
            ...state.loadingProcessing,
            [id]: true
          }
        }
      : {})
  };
}

function adjustAnimationConfigWithFilter<S extends VisState>(state: S, filterIdx: number): S {
  const filter = state.filters[filterIdx];
  if ((filter as TimeRangeFilter).syncedWithLayerTimeline) {
    const timelineValue = getTimelineValueFromFilter(filter);
    const value = state.animationConfig.timeSteps
      ? snapToMarks(timelineValue, state.animationConfig.timeSteps)
      : timelineValue;
    return setLayerAnimationTimeUpdater(state, {value});
  }
  return state;
}

function getTimelineValueFromFilter(filter) {
  return filter.value[filter.syncTimelineMode];
}

function getSyncAnimationMode(filter: TimeRangeFilter) {
  if (filter.animationWindow === ANIMATION_WINDOW.free) {
    return filter.syncTimelineMode ?? SYNC_TIMELINE_MODES.end;
  }

  return SYNC_TIMELINE_MODES.end;
}

function validateSyncAnimationMode(filter: TimeRangeFilter, newMode: number) {
  return !(
    filter.animationWindow !== ANIMATION_WINDOW.free && newMode === SYNC_TIMELINE_MODES.start
  );
}

function adjustTimeFilterInterval(state, filter) {
  const intervalBasedAnimationLayers = getIntervalBasedAnimationLayers(state.layers);

  let interval: string | null = null;
  if (intervalBasedAnimationLayers.length > 0) {
    // @ts-ignore
    const intervalIndex = intervalBasedAnimationLayers.reduce((currentIndex, l) => {
      if (l.meta.targetTimeInterval) {
        const newIndex = TIME_INTERVALS_ORDERED.findIndex(i => i === l.meta.targetTimeInterval);
        return newIndex > -1 && newIndex < currentIndex ? newIndex : currentIndex;
      }
    }, TIME_INTERVALS_ORDERED.length - 1);
    // @ts-ignore
    const layerTimeInterval = TIME_INTERVALS_ORDERED[intervalIndex];
    interval = LayerToFilterTimeInterval[layerTimeInterval];
  }

  if (!interval) {
    return filter;
  }

  // adjust filter
  const timeFormat = getDefaultTimeFormat(interval);
  const updatedPlotType = {...filter.plotType, interval, timeFormat};
  const plotBaseIndexByDataId = getPlotBaseIndexByDataId(state.datasets, filter, state.layers);
  const newFilter = updateTimeFilterPlotType(
    filter,
    updatedPlotType,
    state.datasets,
    undefined,
    plotBaseIndexByDataId
  );
  return adjustValueToAnimationWindow(state, newFilter, plotBaseIndexByDataId);
}

// Find dataId from a saved visState property:
// layers, filters, interactions, layerBlending, overlayBlending, splitMaps, animationConfig, editor
// replace it with another dataId
function defaultReplaceParentDatasetIds(value: any, dataId: string, dataIdToReplace: string) {
  if (value == null) {
    return null;
  }
  if (Array.isArray(value)) {
    // for layers, filters, call defaultReplaceParentDatasetIds on each item in array
    const replaced = value
      .map(v => defaultReplaceParentDatasetIds(v, dataId, dataIdToReplace))
      .filter(d => d);
    return replaced.length ? replaced : null;
  }
  if (typeof value.dataId === 'string' && value.dataId === dataId) {
    // others
    return {
      ...value,
      dataId: dataIdToReplace
    };
  } else if (Array.isArray(value.dataId) && value.dataId.includes(dataId)) {
    // filter
    return {
      ...value,
      dataId: value.dataId.map(d => (d === dataId ? dataIdToReplace : d))
    };
  } else if (value.config?.dataId && value.config?.dataId === dataId) {
    // layer
    return {
      ...value,
      config: {
        ...value.config,
        dataId: dataIdToReplace
      }
    };
  } else if (isObject(value) && Object.prototype.hasOwnProperty.call(value, dataId)) {
    // for value saved as {[dataId]: {...}}
    return {[dataIdToReplace]: value[dataId]};
  }

  return null;
}

// Find datasetIds derived a saved visState Property;
function findChildDatasetIds(value) {
  if (Array.isArray(value)) {
    const childDataIds = value.map(findChildDatasetIds).filter(d => d);
    return childDataIds.length ? childDataIds : null;
  }

  return value?.newDataset?.info.id || null;
}

// moved unmerged layers, filters, interactions
/**
 * Remove the layers of a dataset being replaced, to be merged back with the new data.
 * They come back under the same ids, so the zoom opacity controllers keep listing them:
 * removeLayerUpdater would drop them, and nothing would add them back.
 */
function parkLayers(state, layers) {
  const stateRemoved = layers.reduce(
    (accu, layer) => removeLayerUpdater(accu, {id: layer.id}),
    state
  );
  return stateRemoved.interactionConfig !== state.interactionConfig
    ? {...stateRemoved, interactionConfig: state.interactionConfig}
    : stateRemoved;
}

function moveValueToBeMerged(state, propValues, {prop, toMergeProp, saveUnmerged}) {
  // remove prop value from state
  // TODO: should we add remove updater to merger as well?
  if (!propValues) {
    return state;
  }
  const stateRemoved =
    prop === 'layers'
      ? parkLayers(state, propValues)
      : Array.isArray(state[prop])
      ? {
          ...state,
          [prop]: state[prop].filter(p => !propValues.find(propValue => p.id === propValue.id))
        }
      : // if not array, we won't remove it, remove dataset should handle it
        state;

  // move to stateToBeMerged
  const toBeMerged = {
    [toMergeProp]: saveUnmerged
      ? // call merge saveUnmerged method
        saveUnmerged(stateRemoved, propValues)
      : // if toMergeProp is araay, append to it
      Array.isArray(stateRemoved[toMergeProp])
      ? [...stateRemoved[toMergeProp], ...propValues]
      : // save propValues to toMerge
      isObject(stateRemoved[toMergeProp])
      ? {
          ...stateRemoved[toMergeProp],
          ...propValues
        }
      : stateRemoved[toMergeProp]
  };

  return {
    ...stateRemoved,
    ...toBeMerged
  };
}

function replaceDatasetAndDeps<T extends VisState>(
  state: T,
  dataId: string,
  dataIdToUse: string,
  options: {deleteOriginalDataset?: boolean} = {}
): T {
  // The same id means the new table occupies the old slot, so the previous rows have to go.
  const deleteOriginalDataset = options.deleteOriginalDataset !== false || dataId === dataIdToUse;
  return compose_<T>([
    apply_(replaceDatasetDepsInState, {dataId, dataIdToUse}),
    if_(deleteOriginalDataset, apply_(removeDatasetUpdater, {dataId}))
  ])(state);
}

export function prepareStateForDatasetReplace<T extends VisState>(
  state: T,
  dataId: string,
  dataIdToUse: string,
  options: {deleteOriginalDataset?: boolean} = {}
): T {
  const serializedState = serializeVisState(state, state.schema);
  const deleteOriginalDataset = options.deleteOriginalDataset !== false || dataId === dataIdToUse;
  const nextState = replaceDatasetAndDeps(state, dataId, dataIdToUse, {deleteOriginalDataset});
  // make a copy of layerOrder, because layer id will be removed from it by calling removeLayerUpdater
  const preserveLayerOrder = [...state.layerOrder];

  // When the original table stays, the replacement takes its place and the original follows it.
  nextState.preserveDatasetOrder = Object.keys(state.datasets).flatMap(d => {
    if (d !== dataId) {
      return [d];
    }
    return deleteOriginalDataset ? [dataIdToUse] : [dataIdToUse, d];
  });

  // preserveLayerOrder
  if (nextState.layerToBeMerged?.length) {
    // copy split maps to be merged, because it will be reset in remove layer.
    // Keep the ones of a dataset replaced a moment earlier and not merged back yet:
    // its layers are no longer in the current split maps.
    nextState.splitMapsToBeMerged = combineSplitMapsByIndex(
      state.splitMapsToBeMerged,
      serializedState?.splitMaps ?? []
    );
    nextState.layerOrder = [...preserveLayerOrder];
  }

  return nextState;
}

/**
 * The order to preserve for the items that will be merged back.
 *
 * `ids` comes from the serialized state, so it lists everything but the items
 * another dataset's replacement parked a moment ago: an app refreshing several
 * datasets in a row prepares the second replacement before the first one's
 * items have merged back. Writing `ids` as it is would drop those, and
 * `insertItemBasedOnPreservedOrder` puts an item it cannot place at the front —
 * so they would come back reversed. Where they belong is what the order written
 * when they were parked already says, so that order is kept for them.
 */
export function preservedOrderWithParked(
  previousOrder: string[] = [],
  ids: string[],
  parked: {id?: string}[]
): string[] {
  const parkedIds = parked
    .map(item => item?.id)
    .filter((id): id is string => Boolean(id) && !ids.includes(id as string));

  if (!parkedIds.length) {
    return ids;
  }

  const known = new Set([...ids, ...parkedIds]);
  const ordered = (previousOrder || []).filter(id => known.has(id));
  const rest = [...ids, ...parkedIds].filter(id => !ordered.includes(id));

  return [...ordered, ...rest];
}

export function replaceDatasetDepsInState<T extends VisState>(
  state: T,
  {dataId, dataIdToUse}: {dataId: string; dataIdToUse: string}
): T {
  const serializedState = serializeVisState(state, state.schema);

  const nextState = state.mergers.reduce(
    (
      accuState,
      {prop, toMergeProp, replaceParentDatasetIds, getChildDatasetIds, saveUnmerged, preserveOrder}
    ) => {
      // get dataset ids that are depends on this dataset
      const props = toArray(prop);
      const toMergeProps = toArray(toMergeProp);
      const savedProps = serializedState ? props.map(p => serializedState[p]) : [];

      let replacedState = accuState;
      savedProps.forEach((propValue, i) => {
        // Map-wide credits and camera snapshots never reference datasets.
        if (
          propValue == null ||
          props[i] === 'cameraBookmarks' ||
          props[i] === 'additionalAttributions'
        ) {
          return;
        }
        const mergerOptions = {
          prop: props[i],
          toMergeProp: toMergeProps[i],
          getChildDatasetIds,
          saveUnmerged
        };

        // What another dataset's replacement parked a moment ago and has not
        // merged back yet, read before this one parks anything of its own.
        const parkedElsewhere =
          mergerOptions.toMergeProp !== undefined
            ? toArray(replacedState[mergerOptions.toMergeProp] ?? [])
            : [];

        // An annotation can reference one dataset for its count and another for
        // its elevation. Update both even if the first replacement parked it.
        if (props[i] === 'annotations' && replaceParentDatasetIds && parkedElsewhere.length) {
          const replacements = replaceParentDatasetIds(parkedElsewhere, dataId, dataIdToUse);
          if (replacements?.length) {
            const byId = new Map(replacements.map(annotation => [annotation.id, annotation]));
            replacedState = {
              ...replacedState,
              annotationsToBeMerged: parkedElsewhere.map(
                annotation => byId.get(annotation.id) ?? annotation
              )
            };
          }
        }

        const replacedItem =
          replaceParentDatasetIds?.(propValue, dataId, dataIdToUse) ||
          defaultReplaceParentDatasetIds(propValue, dataId, dataIdToUse);
        replacedState = replacedItem
          ? replacePropValueInState(replacedState, replacedItem, mergerOptions)
          : replacedState;

        // Only when this dataset had items of its own to park. The toBeMerged list
        // can still hold another dataset's items, replaced a moment earlier and
        // not merged back yet; overwriting the order they were parked with would
        // merge them back in reverse.
        if (
          replacedItem &&
          mergerOptions.toMergeProp !== undefined &&
          replacedState[mergerOptions.toMergeProp]?.length &&
          preserveOrder
        ) {
          replacedState[preserveOrder] = preservedOrderWithParked(
            replacedState[preserveOrder],
            propValue.map(item => item.id),
            parkedElsewhere
          );
        }
      });

      return replacedState;
    },
    state
  );

  return nextState;
}

function replacePropValueInState(
  state,
  replacedItem,
  {prop, toMergeProp, getChildDatasetIds, saveUnmerged}
) {
  // prop is depends on the dataset to be replaced
  // remove prop from state, and move it to toBeMerged
  let nextState = moveValueToBeMerged(state, replacedItem, {prop, toMergeProp, saveUnmerged});
  const childDataIds = getChildDatasetIds?.(replacedItem) || findChildDatasetIds(replacedItem);

  if (childDataIds) {
    nextState = toArray(childDataIds).reduce((accu, childDataId) => {
      // shouldn't need to change child dataset id,
      // but still need to move out of state and merge back in
      return replaceDatasetAndDeps(accu, childDataId, childDataId);
    }, nextState);
  }
  return nextState;
}

const DATASET_OP_ADD_OPTIONS = {
  autoCreateLayers: true,
  centerMap: false,
  keepExistingConfig: true
};

function applyDerivedProtoDataset(state: VisState, proto: ProtoDataset): VisState {
  const resultId = proto.info.id;
  if (!resultId) {
    return state;
  }
  if (state.datasets[resultId]) {
    const nextState = updateDatasetUpdater(state, {dataId: resultId, data: proto.data});
    const existing = nextState.datasets[resultId];
    if (!existing) {
      return nextState;
    }
    existing.metadata = {
      ...existing.metadata,
      ...proto.metadata
    };
    existing.label = proto.info.label || existing.label;
    return nextState;
  }
  return updateVisDataUpdater(state, {
    datasets: proto,
    options: DATASET_OP_ADD_OPTIONS
  });
}

export function runGroupByUpdater(
  state: VisState,
  action: VisStateActions.RunGroupByUpdaterAction
): VisState {
  const {state: nextState, proto} = executeGroupBy(state, action);
  return proto ? applyDerivedProtoDataset(nextState, proto) : nextState;
}

export function runJoinUpdater(
  state: VisState,
  action: VisStateActions.RunJoinUpdaterAction
): VisState {
  const {state: nextState, proto} = executeJoin(state, action);
  return proto ? applyDerivedProtoDataset(nextState, proto) : nextState;
}

export function runSpatialJoinUpdater(
  state: VisState,
  action: VisStateActions.RunSpatialJoinUpdaterAction
): VisState {
  const {state: nextState, proto} = executeSpatialJoin(state, action);
  return proto ? applyDerivedProtoDataset(nextState, proto) : nextState;
}

export function runSuitabilityUpdater(
  state: VisState,
  action: VisStateActions.RunSuitabilityUpdaterAction
): VisState {
  const {state: nextState, proto} = executeSuitability(state, action);
  return proto ? applyDerivedProtoDataset(nextState, proto) : nextState;
}

export function runCentroidsUpdater(
  state: VisState,
  action: VisStateActions.RunCentroidsUpdaterAction
): VisState {
  const {state: nextState, proto} = executeCentroids(state, action);
  return proto ? applyDerivedProtoDataset(nextState, proto) : nextState;
}

export {
  addCentroidsUpdater,
  addGroupByUpdater,
  addJoinUpdater,
  addSpatialJoinUpdater,
  addSuitabilityUpdater,
  removeDatasetOpUpdater,
  setCentroidsConfigUpdater,
  setGroupByConfigUpdater,
  setJoinConfigUpdater,
  setSpatialJoinConfigUpdater,
  setSuitabilityConfigUpdater
};
