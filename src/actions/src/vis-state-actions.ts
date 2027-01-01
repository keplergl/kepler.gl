// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// vis-state-reducer
import {default as ActionTypes} from './action-types';
import {FileCacheItem, ZipArchiveExpansion} from '@kepler.gl/processors';
import {Layer, LayerBaseConfig} from '@kepler.gl/layers';
import {CentroidsOp, GroupByOp, JoinOp, KeplerTable, SuitabilityOp} from '@kepler.gl/table';
import {
  AddDataToMapOptions,
  AddDataToMapPayload,
  ViewportPadding,
  ValueOf,
  Merge,
  PickInfo,
  RGBColor,
  NestedPartial,
  LayerVisConfig,
  ColorUI,
  Feature,
  FeatureSelectionContext,
  InteractionConfig,
  Filter,
  ParsedConfig,
  ParsedLayer,
  EffectPropsPartial,
  AnnotationPropsPartial,
  SyncTimelineMode,
  AnimationConfig,
  FilterAnimationConfig,
  LayerOrder,
  LayerOrderGroup,
  ProtoDataset,
  ChartConfig,
  DatasetAttribution,
  CameraBookmark,
  CameraTour
} from '@kepler.gl/types';
import {createAction} from '@reduxjs/toolkit';

// TODO - import LoaderObject type from @loaders.gl/core when supported
// TODO - import LoadOptions type from @loaders.gl/core when supported

/**
 * Undo the last layer edit
 * @memberof visStateActions
 * @returns action
 * @public
 */
export const undoLayerEdit = createAction(ActionTypes.UNDO_LAYER_EDIT);
/**
 * Redo the last undone layer edit
 * @memberof visStateActions
 * @returns action
 * @public
 */
export const redoLayerEdit = createAction(ActionTypes.REDO_LAYER_EDIT);

export type ApplyLayerConfigUpdaterAction = {
  oldLayerId: string;
  newLayerConfig: ParsedLayer;
  layerIndex?: number;
};

/**
 * Update layer base config: dataId, label, column, isVisible
 * @param oldLayerId - layer id to be updated
 * @param newLayerConfig - new layer config
 * @param layerIndex - (Optional) Index of the layer to be updated (can be useful in some cases, because
 *                     the layer id might change during update, e.g. when the type of the layer changes)
 * @returns action
 * @public
 */
export function applyLayerConfig(
  oldLayerId: string,
  newLayerConfig: ParsedLayer,
  layerIndex?: number
): Merge<ApplyLayerConfigUpdaterAction, {type: typeof ActionTypes.APPLY_LAYER_CONFIG}> {
  return {
    type: ActionTypes.APPLY_LAYER_CONFIG,
    oldLayerId,
    newLayerConfig,
    layerIndex
  };
}

export type LayerConfigChangeUpdaterAction = {
  oldLayer: Layer;
  newConfig: Partial<Layer['config']>;
};
/**
 * Update layer base config: dataId, label, column, isVisible
 * @param oldLayer - layer to be updated
 * @param newConfig - new config to be merged with old config
 * @returns action
 * @public
 */
export function layerConfigChange(
  oldLayer: Layer,
  newConfig: Partial<LayerBaseConfig>
): Merge<LayerConfigChangeUpdaterAction, {type: typeof ActionTypes.LAYER_CONFIG_CHANGE}> {
  return {
    type: ActionTypes.LAYER_CONFIG_CHANGE,
    oldLayer,
    newConfig
  };
}

export type LayerToggleVisibilityUpdaterAction = {
  layerId: string;
  isVisible: boolean;
  splitMapId?: string;
};

/**
 * Update layer visibility depends on splitMap single or dual
 * @param layerId - layerId to be updated
 * @param isVisible - whether this layer is visible globally
 * @param splitMapId - id for this splitMap
 * @returns action
 * @public
 */
export function layerToggleVisibility(
  layerId: string,
  isVisible: boolean,
  splitMapId?: string
): Merge<LayerToggleVisibilityUpdaterAction, {type: typeof ActionTypes.LAYER_TOGGLE_VISIBILITY}> {
  return {
    type: ActionTypes.LAYER_TOGGLE_VISIBILITY,
    layerId,
    isVisible,
    splitMapId
  };
}

export type LayerTextLabelChangeUpdaterAction = {
  oldLayer: Layer;
  idx: number | 'all';
  prop: string;
  value: any;
};

/**
 * Update layer text label
 * @param oldLayer - layer to be updated
 * @param idx -`idx` of text label to be updated
 * @param prop - `prop` of text label, e,g, `anchor`, `alignment`, `color`, `size`, `field`, `outlineWidth`, `outlineColor`
 * @param value - new value
 * @returns action
 * @public
 */
export function layerTextLabelChange(
  oldLayer: Layer,
  idx: number | 'all',
  prop: string,
  value: any
): Merge<LayerTextLabelChangeUpdaterAction, {type: typeof ActionTypes.LAYER_TEXT_LABEL_CHANGE}> {
  return {
    type: ActionTypes.LAYER_TEXT_LABEL_CHANGE,
    oldLayer,
    idx,
    prop,
    value
  };
}

export type LayerSetIsValidUpdaterAction = {
  oldLayer: Layer;
  isValid: boolean;
};

/**
 * Changes value of isValid flag for a layer.
 * The action also updates visibility of the layer based on isValid.
 * @param oldLayer - layer to be updated
 * @param isValid - new value for isValid flag
 * @returns action
 * @public
 */
export function layerSetIsValid(
  oldLayer: Layer,
  isValid: boolean
): Merge<LayerSetIsValidUpdaterAction, {type: typeof ActionTypes.LAYER_SET_IS_VALID}> {
  return {
    type: ActionTypes.LAYER_SET_IS_VALID,
    oldLayer,
    isValid
  };
}

export type LayerTypeChangeUpdaterAction = {
  oldLayer: Layer;
  newType: string;
  /**
   * Fit the map when this is the layer type dropdown assigning a type to an
   * empty layer. Omitted for programmatic calls and saved-config applies.
   */
  fitBounds?: boolean;
};
/**
 * Update layer type. Previous layer config will be copied if applicable.
 * @memberof visStateActions
 * @param oldLayer - layer to be updated
 * @param newType - new type
 * @param options.fitBounds fit the map when the layer type dropdown gives an empty layer its first type
 * @returns action
 * @public
 */
export function layerTypeChange(
  oldLayer: Layer,
  newType: string,
  options?: {fitBounds?: boolean}
): Merge<LayerTypeChangeUpdaterAction, {type: typeof ActionTypes.LAYER_TYPE_CHANGE}> {
  return {
    type: ActionTypes.LAYER_TYPE_CHANGE,
    oldLayer,
    newType,
    ...(options?.fitBounds ? {fitBounds: true} : {})
  };
}
export type LayerVisualChannelConfigChangeUpdaterAction = {
  oldLayer: Layer;
  newConfig: Partial<Layer['config']>;
  channel: string;
  newVisConfig?: Partial<LayerVisConfig>;
};
/**
 * Update layer visual channel
 * @memberof visStateActions
 * @param oldLayer - layer to be updated
 * @param newConfig - new visual channel config
 * @param channel - channel to be updated
 * @returns action
 * @public
 */
export function layerVisualChannelConfigChange(
  oldLayer: Layer,
  newConfig: Partial<Layer['config']>,
  channel: string,
  newVisConfig?: Partial<LayerVisConfig>
): Merge<
  LayerVisualChannelConfigChangeUpdaterAction,
  {type: typeof ActionTypes.LAYER_VISUAL_CHANNEL_CHANGE}
> {
  return {
    type: ActionTypes.LAYER_VISUAL_CHANNEL_CHANGE,
    oldLayer,
    newConfig,
    channel,
    newVisConfig
  };
}
export type LayerVisConfigChangeUpdaterAction = {
  oldLayer: Layer;
  newVisConfig: Partial<LayerVisConfig>;
};
/**
 * Update layer `visConfig`
 * @memberof visStateActions
 * @param oldLayer - layer to be updated
 * @param newVisConfig - new visConfig as a key value map: e.g. `{opacity: 0.8}`
 * @returns action
 * @public
 */
export function layerVisConfigChange(
  oldLayer: Layer,
  newVisConfig: Partial<LayerVisConfig>
): Merge<LayerVisConfigChangeUpdaterAction, {type: typeof ActionTypes.LAYER_VIS_CONFIG_CHANGE}> {
  return {
    type: ActionTypes.LAYER_VIS_CONFIG_CHANGE,
    oldLayer,
    newVisConfig
  };
}
export type LayerColorUIChangeUpdaterAction = {
  oldLayer: Layer;
  prop: string;
  newConfig: NestedPartial<ColorUI>;
};

/**
 * Set the color palette ui for layer color
 * @memberof visStateActions
 * @param oldLayer - layer to be updated
 * @param prop - which color prop
 * @param newConfig - to be merged
 * @returns action
 * @public
 */
export function layerColorUIChange(
  oldLayer: Layer,
  prop: string,
  newConfig: NestedPartial<ColorUI>
): Merge<LayerColorUIChangeUpdaterAction, {type: typeof ActionTypes.LAYER_COLOR_UI_CHANGE}> {
  return {
    type: ActionTypes.LAYER_COLOR_UI_CHANGE,
    oldLayer,
    prop,
    newConfig
  };
}

export type UpdateLayerBlendingUpdaterAction = {
  mode: 'additive' | 'normal' | 'subtractive';
};
/**
 * Update layer blending mode
 * @memberof visStateActions
 * @param mode one of `additive`, `normal` and `subtractive`
 * @returns action
 * @public
 */
export function updateLayerBlending(
  mode: 'additive' | 'normal' | 'subtractive'
): Merge<UpdateLayerBlendingUpdaterAction, {type: typeof ActionTypes.UPDATE_LAYER_BLENDING}> {
  return {
    type: ActionTypes.UPDATE_LAYER_BLENDING,
    mode
  };
}

export type UpdateOverlayBlendingUpdaterAction = {
  mode: 'screen' | 'normal' | 'darken';
};

/**
 * Update overlay blending mode
 * @memberof visStateActions
 * @param mode one of `screen`, `normal` and `darken`
 * @returns action
 * @public
 */
export function updateOverlayBlending(
  mode: 'screen' | 'normal' | 'darken'
): Merge<UpdateOverlayBlendingUpdaterAction, {type: typeof ActionTypes.UPDATE_OVERLAY_BLENDING}> {
  return {
    type: ActionTypes.UPDATE_OVERLAY_BLENDING,
    mode
  };
}

export type InteractionConfigChangeUpdaterAction = {
  config: ValueOf<InteractionConfig>;
};
/**
 * Update `interactionConfig`
 * @memberof visStateActions
 * @param config - new config as key value map: `{tooltip: {enabled: true}}`
 * @returns action
 * @public
 */
export function interactionConfigChange(
  config: ValueOf<InteractionConfig>
): Merge<
  InteractionConfigChangeUpdaterAction,
  {type: typeof ActionTypes.INTERACTION_CONFIG_CHANGE}
> {
  return {
    type: ActionTypes.INTERACTION_CONFIG_CHANGE,
    config
  };
}

export type ApplyFilterConfigUpdaterAction = {
  filterId: string;
  newFilter: Filter;
};

/**
 * Update filter config
 * @param filterId - id of the filter to be updated
 * @param newFilter - new filter config
 * @returns action
 * @public
 */
export function applyFilterConfig(
  filterId: string,
  newFilter: Filter
): Merge<ApplyFilterConfigUpdaterAction, {type: typeof ActionTypes.APPLY_FILTER_CONFIG}> {
  return {
    type: ActionTypes.APPLY_FILTER_CONFIG,
    filterId,
    newFilter
  };
}

export type SetFilterUpdaterAction = {
  idx: number;
  prop: string | string[];
  value: any;
  valueIndex?: number;
};
/**
 * Update filter property
 * @memberof visStateActions
 * @param idx -`idx` of filter to be updated
 * @param prop - `prop` of filter, e,g, `dataId`, `name`, `value`
 *                or an array e.g. ['idx', 'name']. in that case the value
 *                should also be an array of the corresponding values (by index)
 * @param value - new value
 * @param valueIndex - dataId index
 * @returns action
 * @public
 */
export function setFilter(
  idx: number,
  prop: string | string[],
  value: any,
  valueIndex?: number
): Merge<SetFilterUpdaterAction, {type: typeof ActionTypes.SET_FILTER}> {
  return {
    type: ActionTypes.SET_FILTER,
    idx,
    prop,
    value,
    valueIndex
  };
}

export type SetFilterAnimationTimeUpdaterAction = {
  idx: number;
  prop: string;
  value: any;
  valueIndex?: number;
};
/**
 * Same as Update filter
 * @memberof visStateActions
 * @param idx -`idx` of filter to be updated
 * @param prop - `prop` of filter, e,g, `dataId`, `name`, `value`
 * @param value - new value
 * @param valueIndex - dataId index
 * @returns action
 * @public
 */
export function setFilterAnimationTime(
  idx: number,
  prop: string,
  value: any,
  valueIndex?: number
): Merge<
  SetFilterAnimationTimeUpdaterAction,
  {type: typeof ActionTypes.SET_FILTER_ANIMATION_TIME}
> {
  return {
    type: ActionTypes.SET_FILTER_ANIMATION_TIME,
    idx,
    prop,
    value,
    valueIndex
  };
}

export type SetFilterAnimationWindowUpdaterAction = {
  id: string;
  animationWindow: string;
};
/**
 * Same as Update filter
 * @memberof visStateActions
 * @public
 */
export function setFilterAnimationWindow({
  id,
  animationWindow
}: SetFilterAnimationWindowUpdaterAction): Merge<
  SetFilterAnimationWindowUpdaterAction,
  {type: typeof ActionTypes.SET_FILTER_ANIMATION_WINDOW}
> {
  return {
    type: ActionTypes.SET_FILTER_ANIMATION_WINDOW,
    id,
    animationWindow
  };
}

export type AddFilterUpdaterAction = {
  dataId?: string | string[] | null;
  id?: string;
};
/**
 * Add a new filter
 * @memberof visStateActions
 * @param dataId - dataset `id` this new filter is associated with
 * @param id - `id` for the new filter
 * @returns action
 * @public
 */
export function addFilter(
  dataId: string | null,
  id?: string
): Merge<AddFilterUpdaterAction, {type: typeof ActionTypes.ADD_FILTER}> {
  return {
    type: ActionTypes.ADD_FILTER,
    dataId,
    id
  };
}

export type CreateOrUpdateFilterUpdaterAction = {
  id?: string;
  dataId?: string | string[];
  field?: string | string[];
  value?: any;
};

/**
 * Create or updates a filter
 * @memberof visStateActions
 * @param dataId - dataset `id` this new filter is associated with
 * @returns action
 * @public
 */
export function createOrUpdateFilter(
  id?: string,
  dataId?: string | string[],
  field?: string | string[],
  value?: any
): Merge<CreateOrUpdateFilterUpdaterAction, {type: typeof ActionTypes.CREATE_OR_UPDATE_FILTER}> {
  return {
    type: ActionTypes.CREATE_OR_UPDATE_FILTER,
    id,
    dataId,
    field,
    value
  };
}

export type AddLayerUpdaterAction = {
  config?: object;
  datasetId?: string;
};
/**
 * Add a new layer
 * @memberof visStateActions
 * @param config - new layer config
 * @param datasetId - dataset id used for creating an empty layer
 * @returns action
 * @public
 */
export function addLayer(
  config?: object,
  datasetId?: string
): Merge<AddLayerUpdaterAction, {type: typeof ActionTypes.ADD_LAYER}> {
  return {
    type: ActionTypes.ADD_LAYER,
    config,
    datasetId
  };
}

export type ReorderLayerUpdaterAction = {
  order: LayerOrder;
};
/**
 * Reorder layer, order is an array of layer ids and layer groups, the first one will be on top
 * @memberof visStateActions
 * @param order an array of layer ids and layer groups
 * @returns action
 * @public
 * @example
 *
 * // bring `layers[1]` above `layers[0]`
 * // `1` will be on top, `3` will be at the bottom.
 * this.props.dispatch(reorderLayer([layers[1].id, layers[0].id, layers[2].id, layers[3].id]));
 */
export function reorderLayer(
  order: LayerOrder
): Merge<ReorderLayerUpdaterAction, {type: typeof ActionTypes.REORDER_LAYER}> {
  return {
    type: ActionTypes.REORDER_LAYER,
    order
  };
}

export type AddLayerGroupUpdaterAction = {
  id?: string;
  label?: string;
  isVisible?: boolean;
  layerOrder?: string[];
  isIncludedInLegend?: boolean;
};

/**
 * Add a layer group
 * @memberof visStateActions
 * @param payload - `{id, label, isVisible, layerOrder, isIncludedInLegend}`, all optional. `layerOrder` lists the ids of the layers in the group
 * @returns action
 * @public
 */
export function addLayerGroup(
  payload: AddLayerGroupUpdaterAction
): Merge<AddLayerGroupUpdaterAction, {type: typeof ActionTypes.ADD_LAYER_GROUP}> {
  return {
    type: ActionTypes.ADD_LAYER_GROUP,
    ...payload
  };
}

export type RemoveLayerGroupUpdaterAction = {
  id: string;
};

/**
 * Remove a layer group and the layers in it
 * @memberof visStateActions
 * @param payload - `{id}` of the group
 * @returns action
 * @public
 */
export function removeLayerGroup(
  payload: RemoveLayerGroupUpdaterAction
): Merge<RemoveLayerGroupUpdaterAction, {type: typeof ActionTypes.REMOVE_LAYER_GROUP}> {
  return {
    type: ActionTypes.REMOVE_LAYER_GROUP,
    ...payload
  };
}

export type UpdateLayerGroupUpdaterAction = {
  id: string;
  options: Partial<Omit<LayerOrderGroup, 'id'>>;
};

/**
 * Update a layer group
 * @memberof visStateActions
 * @param payload - `{id, options}`, where `options` holds the changed properties, e.g. `{label: 'Roads'}`
 * @returns action
 * @public
 */
export function updateLayerGroup(
  payload: UpdateLayerGroupUpdaterAction
): Merge<UpdateLayerGroupUpdaterAction, {type: typeof ActionTypes.UPDATE_LAYER_GROUP}> {
  return {
    type: ActionTypes.UPDATE_LAYER_GROUP,
    ...payload
  };
}

export type AddLayerToLayerGroupUpdaterAction = {
  layerGroupId: string;
  layerId: string;
};

/**
 * Move a layer into a layer group
 * @memberof visStateActions
 * @param payload - `{layerGroupId, layerId}`
 * @returns action
 * @public
 */
export function addLayerToLayerGroup(
  payload: AddLayerToLayerGroupUpdaterAction
): Merge<AddLayerToLayerGroupUpdaterAction, {type: typeof ActionTypes.ADD_LAYER_TO_LAYER_GROUP}> {
  return {
    type: ActionTypes.ADD_LAYER_TO_LAYER_GROUP,
    ...payload
  };
}

export type RemoveLayerFromLayerGroupUpdaterAction = {
  layerGroupId: string;
  layerId: string;
};

/**
 * Take a layer out of its layer group
 * @memberof visStateActions
 * @param payload - `{layerGroupId, layerId}`
 * @returns action
 * @public
 */
export function removeLayerFromLayerGroup(
  payload: RemoveLayerFromLayerGroupUpdaterAction
): Merge<
  RemoveLayerFromLayerGroupUpdaterAction,
  {type: typeof ActionTypes.REMOVE_LAYER_FROM_LAYER_GROUP}
> {
  return {
    type: ActionTypes.REMOVE_LAYER_FROM_LAYER_GROUP,
    ...payload
  };
}

export type SwapLayerOrderEntriesUpdaterAction = {
  originLayerId: string;
  destinationLayerId?: string;
  originLayerGroupId?: string;
  destinationLayerGroupId?: string;
};

/**
 * Move a layer or a layer group to the position of another one
 * @memberof visStateActions
 * @param payload - `{originLayerId, destinationLayerId, originLayerGroupId, destinationLayerGroupId}`
 * @returns action
 * @public
 */
export function swapLayerOrderEntries(
  payload: SwapLayerOrderEntriesUpdaterAction
): Merge<SwapLayerOrderEntriesUpdaterAction, {type: typeof ActionTypes.SWAP_LAYER_ORDER_ENTRIES}> {
  return {
    type: ActionTypes.SWAP_LAYER_ORDER_ENTRIES,
    ...payload
  };
}

export type RemoveFilterUpdaterAction = {
  idx: number;
};
/**
 * Remove a filter from `visState.filters`, once a filter is removed, data will be re-filtered and layer will be updated
 * @memberof visStateActions
 * @param idx idx of filter to be removed
 * @returns action
 * @public
 */
export function removeFilter(
  idx: number
): Merge<RemoveFilterUpdaterAction, {type: typeof ActionTypes.REMOVE_FILTER}> {
  return {
    type: ActionTypes.REMOVE_FILTER,
    idx
  };
}

export type RemoveLayerUpdaterAction = {
  id: string;
};
/**
 * Remove a layer
 * @memberof visStateActions
 * @param id id of layer to be removed
 * @returns action
 * @public
 */
export function removeLayer(
  id: string
): Merge<RemoveLayerUpdaterAction, {type: typeof ActionTypes.REMOVE_LAYER}> {
  return {
    type: ActionTypes.REMOVE_LAYER,
    id
  };
}

export type DuplicateLayerUpdaterAction = {
  id: string;
};
/**
 * Duplicate a layer
 * @memberof visStateActions
 * @param id id of layer to be duplicated
 * @returns action
 * @public
 */
export function duplicateLayer(
  id: string
): Merge<DuplicateLayerUpdaterAction, {type: typeof ActionTypes.DUPLICATE_LAYER}> {
  return {
    type: ActionTypes.DUPLICATE_LAYER,
    id
  };
}

export type AddEffectUpdaterAction = {
  config: EffectPropsPartial;
};

/**
 * Add a new effect
 * @memberof visStateActions
 * @param config - new effect config
 * @returns action
 * @public
 */
export function addEffect(
  config: EffectPropsPartial
): Merge<AddEffectUpdaterAction, {type: typeof ActionTypes.ADD_EFFECT}> {
  return {
    type: ActionTypes.ADD_EFFECT,
    config
  };
}

export type ReorderEffectUpdaterAction = {
  order: string[];
};

/**
 * Reorder effects
 * @memberof visStateActions
 * @param order an array of effect ids
 * @returns action
 * @public
 */
export function reorderEffect(
  order: string[]
): Merge<ReorderEffectUpdaterAction, {type: typeof ActionTypes.REORDER_EFFECT}> {
  return {
    type: ActionTypes.REORDER_EFFECT,
    order
  };
}

export type RemoveEffectUpdaterAction = {
  id: string;
};

/**
 * Remove an effect
 * @memberof visStateActions
 * @param id idx of the effect to be removed
 * @returns action
 * @public
 */
export function removeEffect(
  id: string
): Merge<RemoveEffectUpdaterAction, {type: typeof ActionTypes.REMOVE_EFFECT}> {
  return {
    type: ActionTypes.REMOVE_EFFECT,
    id
  };
}

export type UpdateEffectUpdaterAction = {
  id: string;
  props: EffectPropsPartial;
};

/**
 * Update an effect
 * @memberof visStateActions
 * @param props idx of the effect to be updated with specified props
 * @returns action
 * @public
 */
export function updateEffect(
  id: string,
  props: EffectPropsPartial
): Merge<UpdateEffectUpdaterAction, {type: typeof ActionTypes.UPDATE_EFFECT}> {
  return {
    type: ActionTypes.UPDATE_EFFECT,
    id,
    props
  };
}

// Chart Actions

export type AddChartUpdaterAction = {
  chart: ChartConfig;
};

/**
 * Add a chart to the charts panel
 * @memberof visStateActions
 * @param chart - chart config
 * @returns action
 * @public
 */
export function addChart(
  chart: ChartConfig
): Merge<AddChartUpdaterAction, {type: typeof ActionTypes.ADD_CHART}> {
  return {
    type: ActionTypes.ADD_CHART,
    chart
  };
}

export type UpdateChartUpdaterAction = {
  id: string;
  props: Partial<ChartConfig>;
};

/**
 * Update a chart
 * @memberof visStateActions
 * @param id - chart id
 * @param props - partial chart config
 * @returns action
 * @public
 */
export function updateChart(
  id: string,
  props: Partial<ChartConfig>
): Merge<UpdateChartUpdaterAction, {type: typeof ActionTypes.UPDATE_CHART}> {
  return {
    type: ActionTypes.UPDATE_CHART,
    id,
    props
  };
}

export type RemoveChartUpdaterAction = {
  id: string;
};

/**
 * Remove a chart
 * @memberof visStateActions
 * @param id - chart id
 * @returns action
 * @public
 */
export function removeChart(
  id: string
): Merge<RemoveChartUpdaterAction, {type: typeof ActionTypes.REMOVE_CHART}> {
  return {
    type: ActionTypes.REMOVE_CHART,
    id
  };
}

/**
 * Replace the credits authored for this map.
 * @memberof visStateActions
 * @returns action
 * @public
 */
export const setAdditionalAttributions = createAction<DatasetAttribution[]>(
  ActionTypes.SET_ADDITIONAL_ATTRIBUTIONS
);

/**
 * Replace the ordered collection of saved camera bookmarks.
 * @memberof visStateActions
 * @returns action
 * @public
 */
export const setCameraBookmarks = createAction<CameraBookmark[]>(ActionTypes.SET_CAMERA_BOOKMARKS);

/**
 * Replace the single authored camera tour; null removes it.
 * @memberof visStateActions
 * @returns action
 * @public
 */
export const setCameraTour = createAction<CameraTour | null>(ActionTypes.SET_CAMERA_TOUR);

// Annotation Actions

export type AddAnnotationUpdaterAction = {
  config?: AnnotationPropsPartial;
};

/**
 * Add a new annotation
 * @memberof visStateActions
 * @param config - new annotation config
 * @returns action
 * @public
 */
export function addAnnotation(
  config?: AnnotationPropsPartial
): Merge<AddAnnotationUpdaterAction, {type: typeof ActionTypes.ADD_ANNOTATION}> {
  return {
    type: ActionTypes.ADD_ANNOTATION,
    config
  };
}

export type RemoveAnnotationUpdaterAction = {
  id: string;
};

/**
 * Remove an annotation
 * @memberof visStateActions
 * @param id id of the annotation to be removed
 * @returns action
 * @public
 */
export function removeAnnotation(
  id: string
): Merge<RemoveAnnotationUpdaterAction, {type: typeof ActionTypes.REMOVE_ANNOTATION}> {
  return {
    type: ActionTypes.REMOVE_ANNOTATION,
    id
  };
}

export type UpdateAnnotationUpdaterAction = {
  id: string;
  config: AnnotationPropsPartial;
};

/**
 * Update an annotation
 * @memberof visStateActions
 * @param id id of the annotation to be updated
 * @param config partial annotation config to merge
 * @returns action
 * @public
 */
export function updateAnnotation(
  id: string,
  config: AnnotationPropsPartial
): Merge<UpdateAnnotationUpdaterAction, {type: typeof ActionTypes.UPDATE_ANNOTATION}> {
  return {
    type: ActionTypes.UPDATE_ANNOTATION,
    id,
    config
  };
}

export type DuplicateAnnotationUpdaterAction = {
  id: string;
};

/**
 * Duplicate an annotation
 * @memberof visStateActions
 * @param id id of the annotation to be duplicated
 * @returns action
 * @public
 */
export function duplicateAnnotation(
  id: string
): Merge<DuplicateAnnotationUpdaterAction, {type: typeof ActionTypes.DUPLICATE_ANNOTATION}> {
  return {
    type: ActionTypes.DUPLICATE_ANNOTATION,
    id
  };
}

export type SetSelectedAnnotationUpdaterAction = {
  id: string | null;
  isEditingText?: boolean;
};

/**
 * Set the selected annotation
 * @memberof visStateActions
 * @param id id of annotation to select, or null to deselect
 * @param isEditingText whether the text of the annotation is being edited
 * @returns action
 * @public
 */
export function setSelectedAnnotation(
  id: string | null,
  isEditingText?: boolean
): Merge<SetSelectedAnnotationUpdaterAction, {type: typeof ActionTypes.SET_SELECTED_ANNOTATION}> {
  return {
    type: ActionTypes.SET_SELECTED_ANNOTATION,
    id,
    isEditingText
  };
}

export type RemoveDatasetUpdaterAction = {
  dataId: string;
};
/**
 * Remove a dataset and all layers, filters, tooltip configs that based on it
 * @memberof visStateActions
 * @param dataId dataset id
 * @returns action
 * @public
 */
export function removeDataset(
  dataId: string
): Merge<RemoveDatasetUpdaterAction, {type: typeof ActionTypes.REMOVE_DATASET}> {
  return {
    type: ActionTypes.REMOVE_DATASET,
    dataId
  };
}

export type ShowDatasetTableUpdaterAction = {
  dataId: string;
};
/**
 * Display dataset table in a modal
 * @memberof visStateActions
 * @param dataId dataset id to show in table
 * @returns action
 * @public
 */
export function showDatasetTable(
  dataId: string
): Merge<ShowDatasetTableUpdaterAction, {type: typeof ActionTypes.SHOW_DATASET_TABLE}> {
  return {
    type: ActionTypes.SHOW_DATASET_TABLE,
    dataId
  };
}

export type UpdateDatasetColorUpdater = {
  dataId: string;
  newColor: RGBColor;
};
/**
 * Update dataset color to custom by means of color picker
 * @memberof visStateActions
 * @param dataId dataset `id` this custom color is associated with
 * @param newColor custom color in RGBformat
 * @returns action
 * @public
 */
export function updateTableColor(
  dataId: string,
  newColor: RGBColor
): Merge<UpdateDatasetColorUpdater, {type: typeof ActionTypes.UPDATE_TABLE_COLOR}> {
  return {
    type: ActionTypes.UPDATE_TABLE_COLOR,
    dataId,
    newColor
  };
}

export type RefreshDatasetUpdaterAction = {
  dataId: string;
};
/**
 * Re-fetch an externally hosted dataset from its source URL.
 * @memberof visStateActions
 * @param dataId dataset id
 * @returns action
 * @public
 */
export function refreshDataset(
  dataId: string
): Merge<RefreshDatasetUpdaterAction, {type: typeof ActionTypes.REFRESH_DATASET}> {
  return {
    type: ActionTypes.REFRESH_DATASET,
    dataId
  };
}

export type RefreshDatasetSuccessUpdaterAction = {
  dataId: string;
  result: {
    data: ProtoDataset['data'] | null;
    notModified: boolean;
    etag?: string;
    lastModified?: string;
    size?: number;
  };
};
/**
 * Apply a successful remote dataset refresh.
 * @memberof visStateActions
 * @returns action
 */
export function refreshDatasetSuccess(
  dataId: string,
  result: RefreshDatasetSuccessUpdaterAction['result']
): Merge<RefreshDatasetSuccessUpdaterAction, {type: typeof ActionTypes.REFRESH_DATASET_SUCCESS}> {
  return {
    type: ActionTypes.REFRESH_DATASET_SUCCESS,
    dataId,
    result
  };
}

export type RefreshDatasetErrorUpdaterAction = {
  dataId: string;
  error: Error;
};
/**
 * Record a failed remote dataset refresh.
 * @memberof visStateActions
 * @returns action
 */
export function refreshDatasetError(
  dataId: string,
  error: Error
): Merge<RefreshDatasetErrorUpdaterAction, {type: typeof ActionTypes.REFRESH_DATASET_ERROR}> {
  return {
    type: ActionTypes.REFRESH_DATASET_ERROR,
    dataId,
    error
  };
}

export type RefreshDatasetProgressUpdaterAction = {
  dataId: string;
  percent: number;
};
/**
 * Update download progress for an in-flight remote dataset refresh (0–100).
 * @memberof visStateActions
 * @returns action
 */
export function refreshDatasetProgress(
  dataId: string,
  percent: number
): Merge<RefreshDatasetProgressUpdaterAction, {type: typeof ActionTypes.REFRESH_DATASET_PROGRESS}> {
  return {
    type: ActionTypes.REFRESH_DATASET_PROGRESS,
    dataId,
    percent
  };
}

/**
 * One dataset row: a column-ordered array (same as `ProtoDataset.data.rows`)
 * or a field-name record. Missing keys become `null`.
 */
export type DatasetRow = any[] | Record<string, unknown>;

export type AddToDatasetOptions = {
  /**
   * Field name used as a unique key. Matching rows are replaced in place;
   * keys that are not in the table are appended. Last incoming row wins when
   * the same key appears twice. DuckDB tables no-op with a warning. Nested, binary, and
   * geoarrow Arrow columns also no-op (primitive Arrow columns concat in place).
   */
  upsertBy?: string;
};

export type AddToDatasetUpdaterAction = {
  dataId: string;
  rows: DatasetRow | DatasetRow[];
  options?: AddToDatasetOptions;
};
/**
 * Append or upsert rows on an existing in-memory row or Arrow dataset without `addDataToMap`.
 * Keeps layer identity and style. Pass `options.upsertBy` to replace rows that
 * share that key and append the rest.
 *
 * DuckDB tables (no INSERT yet) warn and leave the table unchanged. Arrow
 * tables support primitive columns; nested, binary, and geoarrow columns are
 * rejected. Encoding failures and dictionary index overflow reject the whole
 * edit batch. Use `addDataToMap` with `keepExistingConfig` for a full replace.
 * @memberof visStateActions
 * @param dataId dataset id
 * @param rows one row or an array of rows (arrays in field order, or objects keyed by field name)
 * @param options optional `{upsertBy}` field name
 * @returns action
 * @public
 */
export function addToDataset(
  dataId: string,
  rows: DatasetRow | DatasetRow[],
  options?: AddToDatasetOptions
): Merge<AddToDatasetUpdaterAction, {type: typeof ActionTypes.ADD_TO_DATASET}> {
  return {
    type: ActionTypes.ADD_TO_DATASET,
    dataId,
    rows,
    options
  };
}

export type DatasetRowUpdate = {
  /** Row index in the dataset, the same index that `removeFromDataset` takes. */
  index: number;
  /** New values by field name. Fields that are left out keep their values. */
  values: Record<string, unknown>;
};

export type UpdateDatasetRowsUpdaterAction = {
  dataId: string;
  updates: DatasetRowUpdate | DatasetRowUpdate[];
};
/**
 * Change some values of existing rows in an in-memory row or Arrow dataset. Fields that
 * are left out keep their values, and no key field is needed. Layers keep their identity
 * and style, filters run again, and the change can be undone. The source file or database
 * is not changed.
 *
 * An unknown field, an out-of-range index or a value that does not fit an Arrow column
 * rejects the whole action. Arrow tables, including GeoArrow ones, accept values for
 * string, number and boolean columns. DuckDB tables warn and are left unchanged.
 * @memberof visStateActions
 * @param dataId dataset id
 * @param updates one `{index, values}` update or an array of them, where `values` is keyed by field name
 * @returns action
 * @public
 * @example
 *
 * dispatch(updateDatasetRows('buildings', {index: 42, values: {height: 18}}));
 */
export function updateDatasetRows(
  dataId: string,
  updates: DatasetRowUpdate | DatasetRowUpdate[]
): Merge<UpdateDatasetRowsUpdaterAction, {type: typeof ActionTypes.UPDATE_DATASET_ROWS}> {
  return {
    type: ActionTypes.UPDATE_DATASET_ROWS,
    dataId,
    updates
  };
}

export type RemoveFromDatasetByField = {
  field: string;
  values: unknown | unknown[];
};

export type RemoveFromDatasetUpdaterAction = {
  dataId: string;
  rowIndexes?: number | number[];
  byField?: RemoveFromDatasetByField;
};
/**
 * Delete rows from an existing in-memory row or Arrow dataset without restyling layers.
 * The second argument is either row indexes or `{field, values}` to match a
 * column (e.g. an id). Out-of-range indexes are a no-op for the whole action.
 *
 * DuckDB tables warn and leave the table unchanged. Arrow tables compact the
 * retained rows while preserving nested values, exact timestamp storage, and
 * shared dictionaries. For a full table replace use `addDataToMap` with
 * `keepExistingConfig`.
 * @memberof visStateActions
 * @param dataId dataset id
 * @param rowIndexesOrMatcher one index, an array of indexes, or `{field, values}`
 * @returns action
 * @public
 */
export function removeFromDataset(
  dataId: string,
  rowIndexesOrMatcher: number | number[] | RemoveFromDatasetByField
): Merge<RemoveFromDatasetUpdaterAction, {type: typeof ActionTypes.REMOVE_FROM_DATASET}> {
  if (
    rowIndexesOrMatcher &&
    typeof rowIndexesOrMatcher === 'object' &&
    !Array.isArray(rowIndexesOrMatcher) &&
    'field' in rowIndexesOrMatcher
  ) {
    return {
      type: ActionTypes.REMOVE_FROM_DATASET,
      dataId,
      byField: rowIndexesOrMatcher
    };
  }
  return {
    type: ActionTypes.REMOVE_FROM_DATASET,
    dataId,
    rowIndexes: rowIndexesOrMatcher
  };
}

export type SortTableColumnUpdaterAction = {
  dataId: string;
  column: string;
  mode?: string;
};
/**
 * Sort dataset column, for table display
 * @memberof visStateActions
 * @param dataId
 * @param column
 * @param mode
 * @returns action
 * @public
 */
export function sortTableColumn(
  dataId: string,
  column: string,
  mode?: string
): Merge<SortTableColumnUpdaterAction, {type: typeof ActionTypes.SORT_TABLE_COLUMN}> {
  return {
    type: ActionTypes.SORT_TABLE_COLUMN,
    dataId,
    column,
    mode
  };
}

export type PinTableColumnUpdaterAction = {
  dataId: string;
  column: string;
};
/**
 * Pin dataset column, for table display
 * @param dataId
 * @param column
 * @returns action
 * @public
 */
export function pinTableColumn(
  dataId: string,
  column: string
): Merge<PinTableColumnUpdaterAction, {type: typeof ActionTypes.PIN_TABLE_COLUMN}> {
  return {
    type: ActionTypes.PIN_TABLE_COLUMN,
    dataId,
    column
  };
}

export type ToggleTableColumnHiddenUpdaterAction = {
  dataId: string;
  column: string;
};
/**
 * Hide or show a dataset column in the attribute table and in data export.
 * @param dataId
 * @param column
 * @returns action
 * @public
 */
export function toggleTableColumnHidden(
  dataId: string,
  column: string
): Merge<
  ToggleTableColumnHiddenUpdaterAction,
  {type: typeof ActionTypes.TOGGLE_TABLE_COLUMN_HIDDEN}
> {
  return {
    type: ActionTypes.TOGGLE_TABLE_COLUMN_HIDDEN,
    dataId,
    column
  };
}

export type ShowAllTableColumnsUpdaterAction = {
  dataId: string;
};
/**
 * Show every attribute-table column that was hidden.
 * @param dataId
 * @returns action
 * @public
 */
export function showAllTableColumns(
  dataId: string
): Merge<ShowAllTableColumnsUpdaterAction, {type: typeof ActionTypes.SHOW_ALL_TABLE_COLUMNS}> {
  return {
    type: ActionTypes.SHOW_ALL_TABLE_COLUMNS,
    dataId
  };
}

export type CopyTableColumnUpdaterAction = {
  dataId: string;
  column: string;
};
/**
 * Copy column, for table display
 * @param dataId
 * @param column
 * @returns action
 * @public
 */
export function copyTableColumn(
  dataId: string,
  column: string
): Merge<CopyTableColumnUpdaterAction, {type: typeof ActionTypes.COPY_TABLE_COLUMN}> {
  return {
    type: ActionTypes.COPY_TABLE_COLUMN,
    dataId,
    column
  };
}

export type SetColumnDisplayFormatUpdaterAction = {
  dataId: string;
  formats: {
    [key: string]: string;
  };
};

/**
 * Set column display format
 * @param dataId
 * @param formats
 * @returns action
 * @public
 */
export function setColumnDisplayFormat(
  dataId: SetColumnDisplayFormatUpdaterAction['dataId'],
  formats: SetColumnDisplayFormatUpdaterAction['formats']
): Merge<
  SetColumnDisplayFormatUpdaterAction,
  {type: typeof ActionTypes.SET_COLUMN_DISPLAY_FORMAT}
> {
  return {
    type: ActionTypes.SET_COLUMN_DISPLAY_FORMAT,
    dataId,
    formats
  };
}

export type LoadColumnStatsUpdaterAction = {
  dataId: string;
  fieldName: string | string[];
};

/**
 * Lazily compute column statistics for the data table header.
 * @memberof visStateActions
 * @param dataId
 * @param fieldName one or more field names
 * @returns action
 * @public
 */
export function loadColumnStats(
  dataId: string,
  fieldName: string | string[]
): Merge<LoadColumnStatsUpdaterAction, {type: typeof ActionTypes.LOAD_COLUMN_STATS}> {
  return {
    type: ActionTypes.LOAD_COLUMN_STATS,
    dataId,
    fieldName
  };
}

export type LoadColumnStatsSuccessUpdaterAction = {
  dataId: string;
  fieldName: string;
  result: any;
  filterProps?: any;
  fieldType?: string;
};

/**
 * Column statistics finished loading
 * @returns action
 */
export function loadColumnStatsSuccess(
  dataId: string,
  fieldName: string,
  result: any,
  filterProps?: any,
  request?: {fieldType: string}
): Merge<
  LoadColumnStatsSuccessUpdaterAction,
  {type: typeof ActionTypes.LOAD_COLUMN_STATS_SUCCESS}
> {
  return {
    type: ActionTypes.LOAD_COLUMN_STATS_SUCCESS,
    dataId,
    fieldName,
    result,
    filterProps,
    ...request
  };
}

export type LoadColumnStatsErrorUpdaterAction = {
  dataId: string;
  fieldName: string;
  error: Error;
  fieldType?: string;
};

/**
 * Column statistics failed to load
 * @returns action
 */
export function loadColumnStatsError(
  dataId: string,
  fieldName: string,
  error: Error,
  request?: {fieldType: string}
): Merge<LoadColumnStatsErrorUpdaterAction, {type: typeof ActionTypes.LOAD_COLUMN_STATS_ERROR}> {
  return {
    type: ActionTypes.LOAD_COLUMN_STATS_ERROR,
    dataId,
    fieldName,
    error,
    ...request
  };
}

export type AddDataToMapUpdaterOptions = {
  centerMap?: boolean;
  padding?: ViewportPadding;
  readOnly?: boolean;
  keepExistingConfig?: boolean;
};

export type UpdateVisDataUpdaterAction = {
  datasets: AddDataToMapPayload['datasets'];
  options: AddDataToMapPayload['options'];
  config?: ParsedConfig;
};
/**
 * Add new dataset to `visState`, with option to load a map config along with the datasets
 * @memberof visStateActions
 * @param {Array<Object>|Object} datasets - ***required** datasets can be a dataset or an array of datasets
 * Each dataset object needs to have `info` and `data` property.
 * @param {Object} datasets.info - info of a dataset
 * @param {string} datasets.info.id - id of this dataset. If config is defined, `id` should match the `dataId` in config.
 * @param {string} datasets.info.label - A display name of this dataset
 * @param {Object} datasets.data - ***required** The data object, in a tabular format with 2 properties `fields` and `rows`
 * @param {Array<Object>} datasets.data.fields - ***required** Array of fields
 * @param {string} datasets.data.fields.name - ***required** Name of the field
 * @param {Array<Array>} datasets.data.rows - ***required** Array of rows, in a tabular format with `fields` and `rows`
 * @param {object} options
 * @param options.centerMap `default: true` if `centerMap` is set to `true` kepler.gl will
 * place the map view within the data points boundaries
 * @param options.padding padding in pixels applied when `centerMap` is true so data is not hidden
 * under the side panel or other UI. Can be a number or `{top, bottom, left, right}`.
 * @param options.readOnly `default: false` if `readOnly` is set to `true`
 * the left setting panel will be hidden
 * @param config this object will contain the full kepler.gl instance configuration {mapState, mapStyle, visState}
 * @returns action
 * @public
 */
export function updateVisData(
  datasets: AddDataToMapPayload['datasets'],
  options: AddDataToMapPayload['options'],
  config?: ParsedConfig
): Merge<UpdateVisDataUpdaterAction, {type: typeof ActionTypes.UPDATE_VIS_DATA}> {
  return {
    type: ActionTypes.UPDATE_VIS_DATA,
    datasets,
    options,
    config
  };
}

export type RenameDatasetUpdaterAction = {
  dataId: string;
  label: string;
};
/**
 * Rename an existing dataset in `visState`
 * @memberof visStateActions
 * @param dataId - ***required** Id of the dataset to update
 * @param label - ***required** New name for the dataset
 * @returns action
 * @public
 */
export function renameDataset(
  dataId: string,
  label: string
): Merge<RenameDatasetUpdaterAction, {type: typeof ActionTypes.RENAME_DATASET}> {
  return {
    type: ActionTypes.RENAME_DATASET,
    dataId,
    label
  };
}

export type UpdateDatasetPropsUpdaterAction = {
  dataId: string;
  props: {
    label?: string;
    color?: RGBColor;
    metadata?: Record<string, unknown>;
  };
};
/**
 * Update an existing dataset props in `visState`
 * @memberof visStateActions
 * @param dataId - ***required** Id of the dataset to update
 * @param props - ***required** New props to update
 * @returns action
 * @public
 */
export function updateDatasetProps(
  dataId: string,
  props: {
    label?: string;
    color?: RGBColor;
    metadata?: Record<string, unknown>;
  }
): Merge<UpdateDatasetPropsUpdaterAction, {type: typeof ActionTypes.UPDATE_DATASET_PROPS}> {
  return {
    type: ActionTypes.UPDATE_DATASET_PROPS,
    dataId,
    props
  };
}

export type UpdateDatasetUpdaterAction = {
  dataId: string;
  /** New column data + field descriptors, e.g. `{cols, fields, arrowTable}` (same shape `KeplerTable.importData` accepts). */
  data: ProtoDataset['data'];
  /**
   * Optional old → new column-name map, used to carry layers/filters/tooltips
   * across a rename (name-based reconciliation alone would treat a renamed
   * column as removed).
   */
  renames?: Record<string, string>;
};
/**
 * Update an existing dataset's schema (columns + fields) in place.
 * Unlike `addDataToMap`, this keeps the dataset `id`/`label`/`color`/`metadata`
 * and reconciles layers, filters and tooltip config that referenced the old
 * columns. Used by the AI assistant's `map.add-column` command.
 * @memberof visStateActions
 * @param dataId - ***required** Id of the dataset to update
 * @param data - ***required** New column data + field descriptors
 * @param renames - (Optional) old column name → new column name, so layers/filters follow a rename
 * @returns action
 * @public
 */
export function updateDataset(
  dataId: string,
  data: ProtoDataset['data'],
  renames?: Record<string, string>
): Merge<UpdateDatasetUpdaterAction, {type: typeof ActionTypes.UPDATE_DATASET}> {
  return {
    type: ActionTypes.UPDATE_DATASET,
    dataId,
    data,
    renames
  };
}

export type RenameTableColumnUpdaterAction = {
  dataId: string;
  fieldName: string;
  newName: string;
};
/**
 * Rename a dataset column. The new name becomes the field identity stored in
 * layers, filters, charts, dataset operations, and saved maps.
 * @param dataId - dataset id
 * @param fieldName - current column name
 * @param newName - next column name
 * @returns action
 * @public
 */
export function renameTableColumn(
  dataId: string,
  fieldName: string,
  newName: string
): Merge<RenameTableColumnUpdaterAction, {type: typeof ActionTypes.RENAME_TABLE_COLUMN}> {
  return {
    type: ActionTypes.RENAME_TABLE_COLUMN,
    dataId,
    fieldName,
    newName
  };
}

export type ChangeTableColumnTypeUpdaterAction = {
  dataId: string;
  fieldName: string;
  newType: string;
};
/**
 * Convert every value in a dataset column and update its field type atomically.
 * Invalid values leave the dataset unchanged and produce an error notification.
 * @param dataId - dataset id
 * @param fieldName - column name
 * @param newType - target kepler.gl field type
 * @returns action
 * @public
 */
export function changeTableColumnType(
  dataId: string,
  fieldName: string,
  newType: string
): Merge<ChangeTableColumnTypeUpdaterAction, {type: typeof ActionTypes.CHANGE_TABLE_COLUMN_TYPE}> {
  return {
    type: ActionTypes.CHANGE_TABLE_COLUMN_TYPE,
    dataId,
    fieldName,
    newType
  };
}

export type DeleteTableColumnUpdaterAction = {
  dataId: string;
  fieldName: string;
};
/**
 * Delete a dataset column and drop references that required it.
 * @param dataId - dataset id
 * @param fieldName - column name
 * @returns action
 * @public
 */
export function deleteTableColumn(
  dataId: string,
  fieldName: string
): Merge<DeleteTableColumnUpdaterAction, {type: typeof ActionTypes.DELETE_TABLE_COLUMN}> {
  return {
    type: ActionTypes.DELETE_TABLE_COLUMN,
    dataId,
    fieldName
  };
}

export type ToggleFilterAnimationUpdaterAction = {
  idx: number;
};
/**
 * Start and end filter animation
 * @memberof visStateActions
 * @param {number} idx idx of filter
 * @returns action
 * @public
 */
export function toggleFilterAnimation(
  idx: number
): Merge<ToggleFilterAnimationUpdaterAction, {type: typeof ActionTypes.TOGGLE_FILTER_ANIMATION}> {
  return {
    type: ActionTypes.TOGGLE_FILTER_ANIMATION,
    idx
  };
}

export type UpdateFilterAnimationSpeedUpdaterAction = {
  idx: number;
  speed: number;
};
/**
 * Change filter animation speed
 * @memberof visStateActions
 * @param idx -  `idx` of filter
 * @param speed - `speed` to change it to. `speed` is a multiplier
 * @returns action
 * @public
 */
export function updateFilterAnimationSpeed(
  idx: number,
  speed: number
): Merge<
  UpdateFilterAnimationSpeedUpdaterAction,
  {type: typeof ActionTypes.UPDATE_FILTER_ANIMATION_SPEED}
> {
  return {
    type: ActionTypes.UPDATE_FILTER_ANIMATION_SPEED,
    idx,
    speed
  };
}

/** Layer animation accepts partial updates; filter animation also needs its identifying fields. */
export type FilterAnimationConfigUpdate = Partial<FilterAnimationConfig> &
  Pick<FilterAnimationConfig, 'dataId' | 'animationWindow'>;
export type AnimationConfigUpdate =
  | (Partial<AnimationConfig> & {dataId?: never; animationWindow?: never})
  | FilterAnimationConfigUpdate;

export type SetAnimationConfigUpdaterAction = {
  config: AnimationConfigUpdate;
};
/**
 * Set animation config: works with both layer animation and filter animation
 * @memberof visStateActions
 * @param config
 * @returns action
 * @public
 */
export function setAnimationConfig(
  config: AnimationConfigUpdate
): Merge<SetAnimationConfigUpdaterAction, {type: typeof ActionTypes.SET_ANIMATION_CONFIG}> {
  return {
    type: ActionTypes.SET_ANIMATION_CONFIG,
    config
  };
}

export type SetLayerAnimationTimeUpdaterAction = {
  value: number | null;
};
/**
 * Reset animation
 * @memberof visStateActions
 * @param value -  Current value of the slider
 * @returns action
 * @public
 */
export function setLayerAnimationTime(
  value: number
): Merge<SetLayerAnimationTimeUpdaterAction, {type: typeof ActionTypes.SET_LAYER_ANIMATION_TIME}> {
  return {
    type: ActionTypes.SET_LAYER_ANIMATION_TIME,
    value
  };
}

export type UpdateLayerAnimationSpeedUpdaterAction = {
  speed: number;
};
/**
 * update trip layer animation speed
 * @memberof visStateActions
 * @param speed - `speed` to change it to. `speed` is a multiplier
 * @returns action
 * @public
 */
export function updateLayerAnimationSpeed(
  speed: number
): Merge<
  UpdateLayerAnimationSpeedUpdaterAction,
  {type: typeof ActionTypes.UPDATE_LAYER_ANIMATION_SPEED}
> {
  return {
    type: ActionTypes.UPDATE_LAYER_ANIMATION_SPEED,
    speed
  };
}
export type ToggleLayerAnimationUpdaterAction = void;
/**
 * start end end layer animation
 * @memberof visStateActions
 * @returns action
 * @public
 */
export function toggleLayerAnimation(): Merge<
  ToggleLayerAnimationUpdaterAction,
  {type: typeof ActionTypes.TOGGLE_LAYER_ANIMATION}
> {
  return {
    type: ActionTypes.TOGGLE_LAYER_ANIMATION
  };
}

export type ToggleLayerAnimationControlUpdaterAction = void;
/**
 * hide and show layer animation control
 * @memberof visStateActions
 * @returns action
 * @public
 */
export function toggleLayerAnimationControl(): Merge<
  ToggleLayerAnimationControlUpdaterAction,
  {type: typeof ActionTypes.TOGGLE_LAYER_ANIMATION_CONTROL}
> {
  return {
    type: ActionTypes.TOGGLE_LAYER_ANIMATION_CONTROL
  };
}

export type SetFilterViewUpdaterAction = {
  idx: number;
  view: Filter['view'];
};
/**
 * Show larger time filter at bottom for time playback (apply to time filter only)
 * @memberof visStateActions
 * @param idx - index of filter to enlarge
 * @param view - type of filter view
 * @returns action
 * @public
 */
export function setFilterView(
  idx: number,
  view: Filter['view']
): Merge<SetFilterViewUpdaterAction, {type: typeof ActionTypes.SET_FILTER_VIEW}> {
  return {
    type: ActionTypes.SET_FILTER_VIEW,
    idx,
    view
  };
}

export type ToggleFilterFeatureUpdaterAction = {
  idx: number;
};
/**
 * Show/hide filter feature on map
 * @memberof visStateActions
 * @param idx - index of filter feature to show/hide
 * @returns action
 * @public
 */
export function toggleFilterFeature(
  idx: number
): Merge<ToggleFilterFeatureUpdaterAction, {type: typeof ActionTypes.TOGGLE_FILTER_FEATURE}> {
  return {
    type: ActionTypes.TOGGLE_FILTER_FEATURE,
    idx
  };
}

export type OnLayerHoverUpdaterAction = {
  info: PickInfo | null;
  mapIndex?: number;
};
/**
 * Trigger layer hover event with hovered object
 * @memberof visStateActions
 * @param info - Object hovered, returned by deck.gl.
 * @param mapIndex - Optional property for limiting the display of the `<MapPopover>` to the `<MapContainer>` the user is interacting with.
 * @returns action
 * @public
 */
export function onLayerHover(
  info: PickInfo | null,
  mapIndex?: number
): Merge<OnLayerHoverUpdaterAction, {type: typeof ActionTypes.LAYER_HOVER}> {
  return {
    type: ActionTypes.LAYER_HOVER,
    info,
    mapIndex
  };
}

export type OnLayerClickUpdaterAction = {
  info: PickInfo | null;
};
/**
 * Trigger layer click event with clicked object
 * @memberof visStateActions
 * @param info - Object clicked, returned by deck.gl
 * @returns action
 * @public
 */
export function onLayerClick(
  info: PickInfo | null
): Merge<OnLayerClickUpdaterAction, {type: typeof ActionTypes.LAYER_CLICK}> {
  return {
    type: ActionTypes.LAYER_CLICK,
    info
  };
}

export type OnMapClickUpdaterAction = void;
/**
 * Trigger map click event, unselect clicked object
 * @memberof visStateActions
 * @returns action
 * @public
 */
export function onMapClick(): Merge<OnMapClickUpdaterAction, {type: typeof ActionTypes.MAP_CLICK}> {
  return {
    type: ActionTypes.MAP_CLICK
  };
}

export type OnMouseMoveUpdaterAction = {
  evt;
};
/**
 * Trigger map mouse move event, payload would be
 * React-map-gl MapLayerMouseEvent
 * https://visgl.github.io/react-map-gl/docs/api-reference/mapbox/types#maplayermouseevent
 *
 * @memberof visStateActions
 * @param evt - MapLayerMouseEvent
 * @returns action
 * @public
 */
export function onMouseMove(
  evt
): Merge<OnMouseMoveUpdaterAction, {type: typeof ActionTypes.MOUSE_MOVE}> {
  return {
    type: ActionTypes.MOUSE_MOVE,
    evt
  };
}

export type ToggleLayerForMapUpdaterAction = {
  mapIndex: number;
  layerId: string;
};
/**
 * Toggle visibility of a layer in a split map
 * @memberof visStateActions
 * @param mapIndex - index of the split map
 * @param layerId - id of the layer
 * @returns action
 * @public
 */
export function toggleLayerForMap(
  mapIndex: number,
  layerId: string
): Merge<ToggleLayerForMapUpdaterAction, {type: typeof ActionTypes.TOGGLE_LAYER_FOR_MAP}> {
  return {
    type: ActionTypes.TOGGLE_LAYER_FOR_MAP,
    mapIndex,
    layerId
  };
}

type FilterPlotNewProp = {
  yAxis?: null | Record<string, any>;
  plotType?: {
    type?: string;
    [key: string]: any;
  };
};
export type SetFilterPlotUpdaterAction = {
  idx: number;
  newProp: FilterPlotNewProp;
  valueIndex?: number;
};
/**
 * Set the property of a filter plot
 * @memberof visStateActions
 * @param idx
 * @param newProp changed properties, e.g. `{yAxis: null}` for a histogram, or a field as `yAxis` for a line chart
 * @param valueIndex dataId index
 * @returns action
 * @public
 */
export function setFilterPlot(
  idx: number,
  newProp: FilterPlotNewProp,
  valueIndex?: number
): Merge<SetFilterPlotUpdaterAction, {type: typeof ActionTypes.SET_FILTER_PLOT}> {
  return {
    type: ActionTypes.SET_FILTER_PLOT,
    idx,
    newProp,
    valueIndex
  };
}

export type SetMapInfoUpdaterAction = {
  info: any;
};
/**
 * Set map info such as title and description
 * @memberof visStateActions
 * @param info - map info object, e.g. `{title: 'My Map', description: 'My map description'}`
 * @returns action
 * @public
 */
export function setMapInfo(
  info: any
): Merge<SetMapInfoUpdaterAction, {type: typeof ActionTypes.SET_MAP_INFO}> {
  return {
    type: ActionTypes.SET_MAP_INFO,
    info
  };
}

export type LoadFilesOptions = AddDataToMapOptions & {
  /** Parse the files, then wait for an explicit add instead of calling `addDataToMap`. */
  deferAddToMap?: boolean;
};

export type LoadFilesUpdaterAction = {
  files: File[];
  onFinish?(result: any, options?: LoadFilesOptions): any;
  /** Forwarded to `addDataToMap` when loading finishes. Omitted options keep their defaults. */
  options?: LoadFilesOptions;
};
/**
 * Trigger file loading dispatch `addDataToMap` if succeed, or `loadFilesErr` if failed
 * @memberof visStateActions
 * @param files array of fileblob
 * @param onFinish called with the processed file cache. Defaults to `loadFilesSuccess`
 * @param options forwarded to `addDataToMap`. `autoCreateLayers` defaults to true when omitted
 * @returns action
 * @public
 */
export function loadFiles(
  files: File[],
  onFinish?: (result: any, options?: LoadFilesOptions) => any,
  options?: LoadFilesOptions
): Merge<LoadFilesUpdaterAction, {type: typeof ActionTypes.LOAD_FILES}> {
  return {
    type: ActionTypes.LOAD_FILES,
    files,
    onFinish,
    ...(options ? {options} : {})
  };
}

/**
 * Called with next file to load
 * @memberof visStateActions
 * @returns action
 * @public
 */
export function loadNextFile(loadId?: number): {
  type: typeof ActionTypes.LOAD_NEXT_FILE;
  loadId?: number;
} {
  return {
    type: ActionTypes.LOAD_NEXT_FILE,
    ...(loadId == null ? {} : {loadId})
  };
}

export type ExpandZipArchiveSuccessAction = {
  loadId: number;
  archiveName: string;
  expansion: ZipArchiveExpansion;
};
/**
 * A zip in the load queue has been unpacked. The updater either parses a
 * single shapefile archive or enqueues one dataset per supported member.
 * @memberof visStateActions
 */
export function expandZipArchiveSuccess(
  payload: ExpandZipArchiveSuccessAction
): Merge<ExpandZipArchiveSuccessAction, {type: typeof ActionTypes.EXPAND_ZIP_ARCHIVE_SUCCESS}> {
  return {
    type: ActionTypes.EXPAND_ZIP_ARCHIVE_SUCCESS,
    ...payload
  };
}

export type loadFilesSuccessUpdaterAction = {
  result: FileCacheItem[];
  options?: AddDataToMapOptions;
  /** Set when a file-load pause finishes, so a canceled load can be ignored. */
  loadId?: number;
};
/**
 * called when all files are processed and loaded
 * @memberof visStateActions
 * @param result
 * @param options forwarded to `addDataToMap`
 * @returns action
 */
export function loadFilesSuccess(
  result: FileCacheItem[],
  options?: AddDataToMapOptions
): Merge<loadFilesSuccessUpdaterAction, {type: typeof ActionTypes.LOAD_FILES_SUCCESS}> {
  return {
    type: ActionTypes.LOAD_FILES_SUCCESS,
    result,
    ...(options ? {options} : {})
  };
}

export type ConfirmReplaceDatasetUpdaterAction = {
  result: FileCacheItem[];
  datasetToReplaceId: string;
  deleteOriginalDataset?: boolean;
};
/**
 * Confirm a staged upload as a replacement for one dataset.
 * The first dataset remaps that dataset's layers and filters. Further datasets are added.
 * @memberof visStateActions
 * @param payload.result staged file cache the user left checked
 * @param payload.datasetToReplaceId dataset the menu action selected
 * @param payload.deleteOriginalDataset drop the original table. Defaults to true
 * @public
 */
export function confirmReplaceDataset(payload: {
  result: FileCacheItem[];
  datasetToReplaceId: string;
  deleteOriginalDataset?: boolean;
}): Merge<ConfirmReplaceDatasetUpdaterAction, {type: typeof ActionTypes.CONFIRM_REPLACE_DATASET}> {
  return {
    type: ActionTypes.CONFIRM_REPLACE_DATASET,
    result: payload.result,
    datasetToReplaceId: payload.datasetToReplaceId,
    deleteOriginalDataset: payload.deleteOriginalDataset
  };
}

export type StageLoadedFilesUpdaterAction = {
  result: FileCacheItem[];
  /** Set when a file-load pause finishes, so a canceled load can be ignored. */
  loadId?: number;
};
/**
 * Store processed files without adding them to the map or closing the modal.
 * @memberof visStateActions
 * @param result processed file cache
 * @returns action
 * @public
 */
export function stageLoadedFiles(
  result: FileCacheItem[]
): Merge<StageLoadedFilesUpdaterAction, {type: typeof ActionTypes.STAGE_LOADED_FILES}> {
  return {
    type: ActionTypes.STAGE_LOADED_FILES,
    result
  };
}

/**
 * Add already-parsed or remote datasets to the Add Data list without starting a file load.
 * @memberof visStateActions
 * @param result datasets to keep until Add Data
 * @returns action
 * @public
 */
export function appendStagedLoadedFiles(
  result: FileCacheItem[]
): Merge<StageLoadedFilesUpdaterAction, {type: typeof ActionTypes.APPEND_STAGED_LOADED_FILES}> {
  return {
    type: ActionTypes.APPEND_STAGED_LOADED_FILES,
    result
  };
}

export type ChangeStagedColumnTypesUpdaterAction = {
  datasetId: string;
  fieldTypes: Record<string, string>;
};
/**
 * Parse a staged file again with the given column types, before it is added to the map.
 * Values that do not fit a chosen type become empty.
 * @memberof visStateActions
 * @param datasetId id of the staged dataset
 * @param fieldTypes types by column name. Columns left out use their detected type
 * @returns action
 * @public
 */
export function changeStagedColumnTypes(
  datasetId: string,
  fieldTypes: Record<string, string>
): Merge<
  ChangeStagedColumnTypesUpdaterAction,
  {type: typeof ActionTypes.CHANGE_STAGED_COLUMN_TYPES}
> {
  return {
    type: ActionTypes.CHANGE_STAGED_COLUMN_TYPES,
    datasetId,
    fieldTypes
  };
}

export type ChangeStagedColumnTypesSuccessUpdaterAction = {
  requestId: number;
  result: FileCacheItem;
};
/**
 * Replace a staged dataset once its file has been parsed with the chosen column types.
 * @memberof visStateActions
 * @returns action
 */
export function changeStagedColumnTypesSuccess(
  requestId: number,
  result: FileCacheItem
): Merge<
  ChangeStagedColumnTypesSuccessUpdaterAction,
  {type: typeof ActionTypes.CHANGE_STAGED_COLUMN_TYPES_SUCCESS}
> {
  return {
    type: ActionTypes.CHANGE_STAGED_COLUMN_TYPES_SUCCESS,
    requestId,
    result
  };
}

export type ChangeStagedColumnTypesErrorUpdaterAction = {
  requestId: number;
  error: Error;
};
/**
 * Keep a staged dataset as it was when its file could not be parsed again.
 * @memberof visStateActions
 * @returns action
 */
export function changeStagedColumnTypesError(
  requestId: number,
  error: Error
): Merge<
  ChangeStagedColumnTypesErrorUpdaterAction,
  {type: typeof ActionTypes.CHANGE_STAGED_COLUMN_TYPES_ERROR}
> {
  return {
    type: ActionTypes.CHANGE_STAGED_COLUMN_TYPES_ERROR,
    requestId,
    error
  };
}

/**
 * Drop files staged for the Add Data button and stop an in-progress modal load.
 * @memberof visStateActions
 * @returns action
 * @public
 */
export function clearStagedLoadedFiles(): {type: typeof ActionTypes.CLEAR_STAGED_LOADED_FILES} {
  return {
    type: ActionTypes.CLEAR_STAGED_LOADED_FILES
  };
}

export type LoadFileStepSuccessAction = {
  fileName: string;
  fileCache: FileCacheItem[];
  /** Set when the result belongs to one load, so a newer load can ignore it. */
  loadId?: number;
};
/**
 * called when successfully loaded one file, ready to move on to the next one
 * @memberof visStateActions
 * @param result
 * @returns action
 */
export function loadFileStepSuccess({
  fileName,
  fileCache,
  loadId
}: LoadFileStepSuccessAction): Merge<
  LoadFileStepSuccessAction,
  {type: typeof ActionTypes.LOAD_FILE_STEP_SUCCESS}
> {
  return {
    type: ActionTypes.LOAD_FILE_STEP_SUCCESS,
    fileName,
    fileCache,
    ...(loadId == null ? {} : {loadId})
  };
}

export type LoadFilesErrUpdaterAction = {
  fileName: string;
  error: any;
  /** Set when the failure belongs to one load, so a newer load can ignore it. */
  loadId?: number;
};
/**
 * Trigger loading file error
 * @memberof visStateActions
 * @param  error
 * @returns action
 * @public
 */

export function loadFilesErr(
  fileName: string,
  error: any,
  loadId?: number
): Merge<LoadFilesErrUpdaterAction, {type: typeof ActionTypes.LOAD_FILES_ERR}> {
  return {
    type: ActionTypes.LOAD_FILES_ERR,
    fileName,
    error,
    ...(loadId == null ? {} : {loadId})
  };
}

export type SetFeaturesUpdaterAction = {
  features: Feature[];
};

export type SetEditorFeaturePropertiesUpdaterAction = {
  feature: Feature;
  properties: Record<string, unknown>;
};
/**
 * Set user-facing GeoJSON properties on a Draw on Map sketch.
 * Editor-only keys such as `filterId` and `isClosed` are preserved.
 * @memberof visStateActions
 * @param feature
 * @param properties
 * @returns action
 * @public
 */
export function setEditorFeatureProperties(
  feature: Feature,
  properties: Record<string, unknown>
): Merge<
  SetEditorFeaturePropertiesUpdaterAction,
  {type: typeof ActionTypes.SET_EDITOR_FEATURE_PROPERTIES}
> {
  return {
    type: ActionTypes.SET_EDITOR_FEATURE_PROPERTIES,
    feature,
    properties
  };
}
/**
 * Store features to state
 * @memberof visStateActions
 * @param features
 * @returns action
 * @public
 */
export function setFeatures(
  features: Feature[]
): Merge<SetFeaturesUpdaterAction, {type: typeof ActionTypes.SET_FEATURES}> {
  return {
    type: ActionTypes.SET_FEATURES,
    features
  };
}

export type SetPolygonFilterLayerUpdaterAction = {
  layer: Layer;
  feature: Feature;
};
/**
 * It will apply the provide feature as filter to the given layer.
 * If the given feature is already applied as filter to the layer, it will remove the layer from the filter
 * @memberof visStateActions
 * @param layer
 * @param feature
 * @returns action
 * @public
 */
export function setPolygonFilterLayer(
  layer: Layer,
  feature: Feature
): Merge<SetPolygonFilterLayerUpdaterAction, {type: typeof ActionTypes.SET_POLYGON_FILTER_LAYER}> {
  return {
    type: ActionTypes.SET_POLYGON_FILTER_LAYER,
    layer,
    feature
  };
}

export type SetPolygonFilterAllLayersUpdaterAction = {
  feature: Feature;
};
/**
 * Apply the provided feature as a polygon filter to all layers.
 * @memberof visStateActions
 * @param feature
 * @returns action
 * @public
 */
export function setPolygonFilterAllLayers(
  feature: Feature
): Merge<
  SetPolygonFilterAllLayersUpdaterAction,
  {type: typeof ActionTypes.SET_POLYGON_FILTER_ALL_LAYERS}
> {
  return {
    type: ActionTypes.SET_POLYGON_FILTER_ALL_LAYERS,
    feature
  };
}

export type SetSelectedFeatureUpdaterAction = {
  feature: Feature | null;
  selectionContext?: FeatureSelectionContext;
};

/**
 * Set the current feature to be edited/deleted,
 * and the context of how the feature was selected.
 * @memberof visStateActions
 * @param feature
 * @param selectionContext
 * @returns action
 * @public
 */
export function setSelectedFeature(
  feature: Feature | null,
  selectionContext?: FeatureSelectionContext
): Merge<SetSelectedFeatureUpdaterAction, {type: typeof ActionTypes.SET_SELECTED_FEATURE}> {
  return {
    type: ActionTypes.SET_SELECTED_FEATURE,
    feature,
    selectionContext
  };
}

export type DeleteFeatureUpdaterAction = {
  feature: Feature;
};
/**
 * Delete the given feature
 * @memberof visStateActions
 * @param feature
 * @returns action
 * @public
 */
export function deleteFeature(
  feature: Feature
): Merge<DeleteFeatureUpdaterAction, {type: typeof ActionTypes.DELETE_FEATURE}> {
  return {
    type: ActionTypes.DELETE_FEATURE,
    feature
  };
}

export type SetEditorModeUpdaterAction = {
  mode: string;
};
/** Set the Draw on Map editor mode.
 * @memberof visStateActions
 * @param mode one of `EDITOR_MODES`: `EDIT`, `DRAW_POINT`, `DRAW_LINESTRING`, `DRAW_POLYGON`, `DRAW_RECTANGLE`, `DRAW_CIRCLE`
 * @returns action
 * @public
 * @example
 * import {setEditorMode} from '@kepler.gl/actions';
 * import {EDITOR_MODES} from '@kepler.gl/constants';
 *
 * this.props.dispatch(setEditorMode(EDITOR_MODES.DRAW_LINESTRING));
 */
export function setEditorMode(
  mode: string
): Merge<SetEditorModeUpdaterAction, {type: typeof ActionTypes.SET_EDITOR_MODE}> {
  return {
    type: ActionTypes.SET_EDITOR_MODE,
    mode
  };
}

export type ApplyCPUFilterUpdaterAction = {
  dataId: string | string[];
};
/**
 * Trigger CPU filter of selected dataset
 * @memberof visStateActions
 * @param dataId - single dataId or an array of dataIds
 * @returns action
 * @public
 */
export function applyCPUFilter(
  dataId: string | string[]
): Merge<ApplyCPUFilterUpdaterAction, {type: typeof ActionTypes.APPLY_CPU_FILTER}> {
  return {
    type: ActionTypes.APPLY_CPU_FILTER,
    dataId
  };
}

export type ToggleEditorVisibilityUpdaterAction = void;
/**
 * Toggle editor layer visibility
 * @memberof visStateActions
 * @returns action
 * @public
 */
export function toggleEditorVisibility(): Merge<
  ToggleEditorVisibilityUpdaterAction,
  {type: typeof ActionTypes.TOGGLE_EDITOR_VISIBILITY}
> {
  return {
    type: ActionTypes.TOGGLE_EDITOR_VISIBILITY
  };
}

export type ConvertEditorFeaturesToLayerUpdaterAction = void;
/**
 * Convert editor sketch features into a GeoJSON dataset and layer, then clear the sketches.
 * The new dataset/layer is labeled `Drawn Geometry` plus a two-digit number.
 * No-ops when `enableDrawOnMapSketches` is false in application config.
 * @memberof visStateActions
 * @return action
 * @public
 * @example
 * import {convertEditorFeaturesToLayer} from '@kepler.gl/actions';
 *
 * this.props.dispatch(convertEditorFeaturesToLayer());
 */
export function convertEditorFeaturesToLayer(): Merge<
  ConvertEditorFeaturesToLayerUpdaterAction,
  {type: typeof ActionTypes.CONVERT_EDITOR_FEATURES_TO_LAYER}
> {
  return {
    type: ActionTypes.CONVERT_EDITOR_FEATURES_TO_LAYER
  };
}

export type ExtractDataFromFeatureUpdaterAction = {
  layerId: string;
};
/**
 * Copy in-memory rows that fall inside the currently selected Draw on Map polygon
 * into a new local dataset. Vector tile layers extract a snapshot of features
 * already loaded in the current view. 3D tile layers extract the loaded point cloud
 * points, except for Google Photorealistic 3D Tiles. Raster tile layers download a PNG
 * clip and a GeoJSON file with the export rectangle and zonal stats, and WMS layers
 * download a PNG clip and a GeoJSON file. No-ops for unsupported layer types and
 * non-polygon drawings.
 * @memberof visStateActions
 * @param layerId Layer whose dataset should be extracted
 * @return action
 * @public
 * @example
 * import {extractDataFromFeature} from '@kepler.gl/actions';
 *
 * this.props.dispatch(extractDataFromFeature({layerId: 'point-layer-id'}));
 */
export function extractDataFromFeature({
  layerId
}: ExtractDataFromFeatureUpdaterAction): Merge<
  ExtractDataFromFeatureUpdaterAction,
  {type: typeof ActionTypes.EXTRACT_DATA_FROM_FEATURE}
> {
  return {
    type: ActionTypes.EXTRACT_DATA_FROM_FEATURE,
    layerId
  };
}

type FileContent = {
  fileName: string;
  header: string[];
  data: any;
  prepareProgressiveReplay?: boolean;
};
export type NextFileBatchUpdaterAction = {
  payload: {
    /* eslint-disable no-undef */
    gen: AsyncGenerator<FileContent>;
    fileName: string;
    progress?: any;
    accumulated?: any;
    onFinish: (result: any) => any;
    /** Carried across batches so progressive loads keep the original add-data options. */
    options?: LoadFilesOptions;
    /** Set when the batch belongs to one load, so a canceled load can be ignored. */
    loadId?: number;
  };
};
/**
 * Process the next file batch
 * @memberof visStateActions
 * @param payload - batch payload
 * @return action
 */
export function nextFileBatch(
  payload: NextFileBatchUpdaterAction['payload']
): Merge<NextFileBatchUpdaterAction, {type: typeof ActionTypes.NEXT_FILE_BATCH}> {
  return {
    type: ActionTypes.NEXT_FILE_BATCH,
    payload
  };
}

export type ProcessFileContentUpdaterAction = {
  payload: {
    content: FileContent;
    fileCache: FileCacheItem[];
    /** Set when the content belongs to one load, so a canceled load can be ignored. */
    loadId?: number;
  };
};
/**
 * Process the file content
 * @memberof visStateActions
 * @param payload - the file content
 * @return action
 */
export function processFileContent(
  payload: ProcessFileContentUpdaterAction['payload']
): Merge<ProcessFileContentUpdaterAction, {type: typeof ActionTypes.PROCESS_FILE_CONTENT}> {
  return {
    type: ActionTypes.PROCESS_FILE_CONTENT,
    payload
  };
}

export type SetLayerAnimationTimeConfigAction = {
  config: {
    timezone?: string;
    timeFormat?: string;
  };
};
/**
 * Set layer animation time format and timezone
 * @memberof visStateActions
 * @param config - {timeFormat: string, timezone: string}
 * @returns action
 * @public
 */
export function setLayerAnimationTimeConfig(
  config: SetLayerAnimationTimeConfigAction['config']
): Merge<
  SetLayerAnimationTimeConfigAction,
  {type: typeof ActionTypes.SET_LAYER_ANIMATION_TIME_CONFIG}
> {
  return {
    type: ActionTypes.SET_LAYER_ANIMATION_TIME_CONFIG,
    config
  };
}

export type SetFilterAnimationTimeConfigAction = {
  idx: number;
  config: {
    timezone?: string;
    timeFormat?: string;
  };
};
/**
 * Set Filter animation time format and timezone
 * @memberof visStateActions
 * @param idx
 * @param config
 * @returns action
 * @public
 */
export function setFilterAnimationTimeConfig(
  idx: SetFilterAnimationTimeConfigAction['idx'],
  config: SetFilterAnimationTimeConfigAction['config']
): Merge<
  SetFilterAnimationTimeConfigAction,
  {type: typeof ActionTypes.SET_FILTER_ANIMATION_TIME_CONFIG}
> {
  return {
    type: ActionTypes.SET_FILTER_ANIMATION_TIME_CONFIG,
    idx,
    config
  };
}

export type LayerFilteredItemsChangeAction = {
  event: {
    id: string;
    count: number;
  };
  layer: Layer;
};

/**
 * deck.gl layer gpu filter callback
 * @memberof visStateActions
 * @param layer
 * @param event
 * @return action
 */
export function layerFilteredItemsChange(
  layer: LayerFilteredItemsChangeAction['layer'],
  event: LayerFilteredItemsChangeAction['event']
): Merge<LayerFilteredItemsChangeAction, {type: typeof ActionTypes.LAYER_FILTERED_ITEMS_CHANGE}> {
  return {
    type: ActionTypes.LAYER_FILTERED_ITEMS_CHANGE,
    layer,
    event
  };
}

export type WMSFeatureInfoAction = {
  layer: Layer;
  featureInfo: Array<{name: string; value: string}> | string | null;
  coordinate?: [number, number] | null;
};

/**
 * WMS layer feature info callback
 * @memberof visStateActions
 * @param layer
 * @param featureInfo
 * @param coordinate
 * @return action
 */
export function wmsFeatureInfo(
  layer: WMSFeatureInfoAction['layer'],
  featureInfo: WMSFeatureInfoAction['featureInfo'],
  coordinate?: WMSFeatureInfoAction['coordinate']
): Merge<WMSFeatureInfoAction, {type: typeof ActionTypes.WMS_FEATURE_INFO}> {
  return {
    type: ActionTypes.WMS_FEATURE_INFO,
    layer,
    featureInfo,
    coordinate
  };
}

export type SyncTimeFilterWithLayerTimelineAction = {
  idx: number;
  enable: boolean;
};

/**
 * Sync time filter with layer timeline
 * @memberof visStateActions
 * @param idx
 * @param enable
 * @returns action
 * @public
 */
export function syncTimeFilterWithLayerTimeline(
  idx: SyncTimeFilterWithLayerTimelineAction['idx'],
  enable: SyncTimeFilterWithLayerTimelineAction['enable']
): Merge<
  SyncTimeFilterWithLayerTimelineAction,
  {type: typeof ActionTypes.SYNC_TIME_FILTER_WITH_LAYER_TIMELINE}
> {
  return {
    type: ActionTypes.SYNC_TIME_FILTER_WITH_LAYER_TIMELINE,
    idx,
    enable
  };
}

export type setTimeFilterSyncTimelineModeAction = {
  id: string;
  mode: SyncTimelineMode;
};

/**
 * Set time filter sync timeline mode
 * @memberof visStateActions
 * @param id
 * @param mode
 * @returns action
 * @public
 */
export function setTimeFilterSyncTimelineMode({
  id,
  mode
}: setTimeFilterSyncTimelineModeAction): Merge<
  setTimeFilterSyncTimelineModeAction,
  {type: typeof ActionTypes.SYNC_TIME_FILTER_TIMELINE_MODE}
> {
  return {
    type: ActionTypes.SYNC_TIME_FILTER_TIMELINE_MODE,
    id,
    mode
  };
}

export type CreateNewDatasetSuccessPayload = {
  results: (PromiseFulfilledResult<KeplerTable> | PromiseRejectedResult)[];
  addToMapOptions: AddDataToMapPayload['options'];
  /** Dataset ids whose hydrate download progress should be cleared. */
  progressIds?: string[];
};

export type AddGroupByUpdaterAction = {
  dataId: string;
};

/**
 * Add a group by operation to a dataset
 * @memberof visStateActions
 * @param dataId - id of the source dataset
 * @returns action
 * @public
 */
export function addGroupBy(
  dataId: string
): Merge<AddGroupByUpdaterAction, {type: typeof ActionTypes.ADD_GROUP_BY}> {
  return {
    type: ActionTypes.ADD_GROUP_BY,
    dataId
  };
}

export type SetGroupByConfigUpdaterAction = {
  id: string;
  config: Partial<GroupByOp>;
};

/**
 * Update the config of a group by operation
 * @memberof visStateActions
 * @param id - operation id
 * @param config - changed properties
 * @returns action
 * @public
 */
export function setGroupByConfig(
  id: string,
  config: Partial<GroupByOp>
): Merge<SetGroupByConfigUpdaterAction, {type: typeof ActionTypes.SET_GROUP_BY_CONFIG}> {
  return {
    type: ActionTypes.SET_GROUP_BY_CONFIG,
    id,
    config
  };
}

export type RunGroupByUpdaterAction = {
  id: string;
};

/**
 * Run a group by operation and add the result to the map as a dataset
 * @memberof visStateActions
 * @param id - operation id
 * @returns action
 * @public
 */
export function runGroupBy(
  id: string
): Merge<RunGroupByUpdaterAction, {type: typeof ActionTypes.RUN_GROUP_BY}> {
  return {
    type: ActionTypes.RUN_GROUP_BY,
    id
  };
}

export type AddJoinUpdaterAction = {
  dataId: string;
  implementation?: JoinOp['implementation'];
};

/**
 * Add a join operation to a dataset
 * @memberof visStateActions
 * @param dataId - id of the source dataset
 * @param implementation - `'simple'` for a join on a shared key, or `'spatial'`
 * @returns action
 * @public
 */
export function addJoin(
  dataId: string,
  implementation: JoinOp['implementation'] = 'simple'
): Merge<AddJoinUpdaterAction, {type: typeof ActionTypes.ADD_JOIN}> {
  return {
    type: ActionTypes.ADD_JOIN,
    dataId,
    implementation
  };
}

export type SetJoinConfigUpdaterAction = {
  id: string;
  config: Partial<JoinOp>;
};

/**
 * Update the config of a join operation
 * @memberof visStateActions
 * @param id - operation id
 * @param config - changed properties
 * @returns action
 * @public
 */
export function setJoinConfig(
  id: string,
  config: Partial<JoinOp>
): Merge<SetJoinConfigUpdaterAction, {type: typeof ActionTypes.SET_JOIN_CONFIG}> {
  return {
    type: ActionTypes.SET_JOIN_CONFIG,
    id,
    config
  };
}

export type RunJoinUpdaterAction = {
  id: string;
};

/**
 * Run a join operation and add the result to the map as a dataset
 * @memberof visStateActions
 * @param id - operation id
 * @returns action
 * @public
 */
export function runJoin(
  id: string
): Merge<RunJoinUpdaterAction, {type: typeof ActionTypes.RUN_JOIN}> {
  return {
    type: ActionTypes.RUN_JOIN,
    id
  };
}

export type AddSpatialJoinUpdaterAction = {
  dataId: string;
};

/**
 * Add a spatial join operation to a dataset
 * @memberof visStateActions
 * @param dataId - id of the source dataset
 * @returns action
 * @public
 */
export function addSpatialJoin(
  dataId: string
): Merge<AddSpatialJoinUpdaterAction, {type: typeof ActionTypes.ADD_SPATIAL_JOIN}> {
  return {
    type: ActionTypes.ADD_SPATIAL_JOIN,
    dataId
  };
}

export type SetSpatialJoinConfigUpdaterAction = {
  id: string;
  config: Partial<JoinOp>;
};

/**
 * Update the config of a spatial join operation
 * @memberof visStateActions
 * @param id - operation id
 * @param config - changed properties
 * @returns action
 * @public
 */
export function setSpatialJoinConfig(
  id: string,
  config: Partial<JoinOp>
): Merge<SetSpatialJoinConfigUpdaterAction, {type: typeof ActionTypes.SET_SPATIAL_JOIN_CONFIG}> {
  return {
    type: ActionTypes.SET_SPATIAL_JOIN_CONFIG,
    id,
    config
  };
}

export type RunSpatialJoinUpdaterAction = {
  id: string;
};

/**
 * Run a spatial join operation and add the result to the map as a dataset
 * @memberof visStateActions
 * @param id - operation id
 * @returns action
 * @public
 */
export function runSpatialJoin(
  id: string
): Merge<RunSpatialJoinUpdaterAction, {type: typeof ActionTypes.RUN_SPATIAL_JOIN}> {
  return {
    type: ActionTypes.RUN_SPATIAL_JOIN,
    id
  };
}

export type AddSuitabilityUpdaterAction = {
  dataId: string;
};

/**
 * Add a suitability analysis operation to a dataset
 * @memberof visStateActions
 * @param dataId - id of the source dataset
 * @returns action
 * @public
 */
export function addSuitability(
  dataId: string
): Merge<AddSuitabilityUpdaterAction, {type: typeof ActionTypes.ADD_SUITABILITY}> {
  return {
    type: ActionTypes.ADD_SUITABILITY,
    dataId
  };
}

export type SetSuitabilityConfigUpdaterAction = {
  id: string;
  config: Partial<SuitabilityOp>;
};

/**
 * Update the config of a suitability analysis operation
 * @memberof visStateActions
 * @param id - operation id
 * @param config - changed properties
 * @returns action
 * @public
 */
export function setSuitabilityConfig(
  id: string,
  config: Partial<SuitabilityOp>
): Merge<SetSuitabilityConfigUpdaterAction, {type: typeof ActionTypes.SET_SUITABILITY_CONFIG}> {
  return {
    type: ActionTypes.SET_SUITABILITY_CONFIG,
    id,
    config
  };
}

export type RunSuitabilityUpdaterAction = {
  id: string;
};

/**
 * Run a suitability analysis operation and add the result to the map as a dataset
 * @memberof visStateActions
 * @param id - operation id
 * @returns action
 * @public
 */
export function runSuitability(
  id: string
): Merge<RunSuitabilityUpdaterAction, {type: typeof ActionTypes.RUN_SUITABILITY}> {
  return {
    type: ActionTypes.RUN_SUITABILITY,
    id
  };
}

export type AddCentroidsUpdaterAction = {
  dataId: string;
};

/**
 * Add a centroids operation to a dataset
 * @memberof visStateActions
 * @param dataId - id of the source dataset
 * @returns action
 * @public
 */
export function addCentroids(
  dataId: string
): Merge<AddCentroidsUpdaterAction, {type: typeof ActionTypes.ADD_CENTROIDS}> {
  return {
    type: ActionTypes.ADD_CENTROIDS,
    dataId
  };
}

export type SetCentroidsConfigUpdaterAction = {
  id: string;
  config: Partial<CentroidsOp>;
};

/**
 * Update the config of a centroids operation
 * @memberof visStateActions
 * @param id - operation id
 * @param config - changed properties
 * @returns action
 * @public
 */
export function setCentroidsConfig(
  id: string,
  config: Partial<CentroidsOp>
): Merge<SetCentroidsConfigUpdaterAction, {type: typeof ActionTypes.SET_CENTROIDS_CONFIG}> {
  return {
    type: ActionTypes.SET_CENTROIDS_CONFIG,
    id,
    config
  };
}

export type RunCentroidsUpdaterAction = {
  id: string;
};

/**
 * Run a centroids operation and add the result to the map as a dataset
 * @memberof visStateActions
 * @param id - operation id
 * @returns action
 * @public
 */
export function runCentroids(
  id: string
): Merge<RunCentroidsUpdaterAction, {type: typeof ActionTypes.RUN_CENTROIDS}> {
  return {
    type: ActionTypes.RUN_CENTROIDS,
    id
  };
}

export type RemoveDatasetOpUpdaterAction = {
  id: string;
};

/**
 * Remove a dataset operation
 * @memberof visStateActions
 * @param id - operation id
 * @returns action
 * @public
 */
export function removeDatasetOp(
  id: string
): Merge<RemoveDatasetOpUpdaterAction, {type: typeof ActionTypes.REMOVE_DATASET_OP}> {
  return {
    type: ActionTypes.REMOVE_DATASET_OP,
    id
  };
}

export const createNewDatasetSuccess = createAction<CreateNewDatasetSuccessPayload>(
  ActionTypes.CREATE_NEW_DATASET_SUCCESS
);

export type SetLoadingIndicatorPayload = {
  change: number;
};

/**
 * Change of number of active loading items, used to render loading indicator.
 * @memberof visStateActions
 * @param payload
 * @param payload.change Change of number of active loading actions.
 * @public
 */
export const setLoadingIndicator = createAction<SetLoadingIndicatorPayload>(
  ActionTypes.SET_LOADING_INDICATOR
);

export type SetLoadingProgressUpdaterAction = {
  id: string;
  percent: number;
  /** Download is finished and the file is being parsed into a dataset. */
  phase?: 'processing';
};

/**
 * Update download progress for an in-flight dataset load shown on the map
 * loading indicator (0–100).
 * @memberof visStateActions
 * @returns action
 */
export function setLoadingProgress(
  id: string,
  percent: number,
  phase?: 'processing'
): Merge<SetLoadingProgressUpdaterAction, {type: typeof ActionTypes.SET_LOADING_PROGRESS}> {
  return {
    type: ActionTypes.SET_LOADING_PROGRESS,
    id,
    percent,
    ...(phase ? {phase} : {})
  };
}

/**
 * This declaration is needed to group actions in docs
 */
/**
 * Actions handled mostly by `visState` reducer.
 * They manage how data is processed, filtered and displayed on the map by operates on layers,
 * filters and interaction settings.
 *
 * @public
 */
/* eslint-disable @typescript-eslint/no-unused-vars */
// @ts-ignore
const visStateActions = null;
/* eslint-enable @typescript-eslint/no-unused-vars */
