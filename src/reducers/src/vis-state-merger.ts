// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import uniq from 'es-toolkit/compat/uniq';
import pick from 'es-toolkit/compat/pick';
import flattenDeep from 'es-toolkit/compat/flattenDeep';
import deepmerge from 'deepmerge';
import {
  arrayInsert,
  normalizeAdditionalAttributions,
  normalizeCameraBookmarks,
  normalizeAnnotationViewport,
  normalizeAnnotationReadout,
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
  combineSplitMapsByIndex,
  getInitialMapLayersForSplitMap,
  applyFiltersToDatasets,
  validateFiltersUpdateDatasets,
  findById,
  aggregate,
  isPlainObject,
  normalizeLayerPropertyTransitions
} from '@kepler.gl/utils';

import {
  AGGREGATION_COUNT_LAYER_TYPES,
  Layer,
  createPointCountLabelField,
  isPointCountLabel,
  migrateLegacyScenegraphVisConfig,
  POINT_COUNT_FIELD_NAME
} from '@kepler.gl/layers';
import {createEffect} from '@kepler.gl/effects';
import {notNullorUndefined} from '@kepler.gl/common-utils';
import {
  AGGREGATION_TYPES,
  LAYER_TYPES,
  DEFAULT_TEXT_LABEL,
  LAYER_BLENDINGS,
  OVERLAY_BLENDINGS,
  AnnotationKind,
  isAnnotationKind,
  INITIAL_ANNOTATION_LINE_COLOR,
  INITIAL_ANNOTATION_LINE_WIDTH,
  COMPARE_TYPES
} from '@kepler.gl/constants';
import {CURRENT_VERSION, VisState, VisStateMergers, KeplerGLSchemaClass} from '@kepler.gl/schemas';
import {updateFilterPlotsAfterFiltering} from './filter-plots';

import {
  ParsedLayer,
  ParsedVisState,
  SavedInteractionConfig,
  TooltipInfo,
  SavedEditor,
  ParsedConfig,
  Field,
  Filter,
  Effect as EffectType,
  ParsedEffect,
  LayerColumns,
  LayerColumn,
  LayerTextLabel,
  ParsedFilter,
  TimeRangeFilter,
  NestedPartial,
  SavedAnimationConfig,
  LayerOrder,
  LayerOrderGroup,
  ChartConfig,
  Annotation
} from '@kepler.gl/types';
import {KeplerTable, Datasets, assignGpuChannels, resetFilterGpuMode} from '@kepler.gl/table';

import {useCpuForBarRange} from './chart-cross-filter';
import {getFlatLayerOrder, getLayerOrderFromLayers} from './layer-utils';
import {combineZoomOpacityControllers} from './interaction-utils';

/**
 * Merge loaded filters with current state, if no fields or data are loaded
 * save it for later
 *
 */
export function mergeFilters<S extends VisState>(
  state: S,
  filtersToMerge: NonNullable<ParsedConfig['visState']>['filters'],
  fromConfig?: boolean
): S {
  const preserveFilterOrder = fromConfig
    ? filtersToMerge?.map(l => l.id)
    : state.preserveFilterOrder;

  if (!Array.isArray(filtersToMerge) || !filtersToMerge.length) {
    return state;
  }

  const {validated, failed, updatedDatasets} = validateFiltersUpdateDatasets(state, filtersToMerge);
  let updatedFilters = insertItemBasedOnPreservedOrder(
    state.filters,
    validated.map(filter => useCpuForBarRange(filter, state.charts)),
    preserveFilterOrder
  );

  // merge filter with existing
  updatedFilters = resetFilterGpuMode(updatedFilters);
  updatedFilters = assignGpuChannels(updatedFilters);
  // filter data
  const datasetsToFilter = uniq(flattenDeep(validated.map(f => f.dataId)));

  const filtered = applyFiltersToDatasets(
    datasetsToFilter,
    updatedDatasets,
    updatedFilters,
    state.layers
  );

  return updateFilterPlotsAfterFiltering(
    {
      ...state,
      filters: updatedFilters,
      datasets: filtered,
      preserveFilterOrder,
      filterToBeMerged: [...state.filterToBeMerged, ...failed]
    },
    datasetsToFilter
  );
}

function removeDatasetFromSavedFilter(filter: Filter, dataId: string): Filter {
  const withoutDataset = <T>(values: T): T =>
    Array.isArray(values) ? (values.filter((_, i) => filter.dataId[i] !== dataId) as T) : values;
  const {endName} = filter as TimeRangeFilter;
  return {
    ...filter,
    dataId: withoutDataset(filter.dataId),
    name: withoutDataset(filter.name),
    ...(endName ? {endName: withoutDataset(endName)} : {})
  } as Filter;
}

// replace dataId in saved Filter
export function replaceFilterDatasetIds(
  savedFilter: Filter[],
  dataId: string,
  dataIdToUse: string
) {
  const replaced: Filter[] = [];
  savedFilter.forEach(savedItem => {
    if (savedItem.dataId.includes(dataId)) {
      // A synced filter can already filter the other dataset. Keep the column it uses there.
      const filter =
        dataId !== dataIdToUse && savedItem.dataId.includes(dataIdToUse)
          ? removeDatasetFromSavedFilter(savedItem, dataId)
          : savedItem;
      const newDataId = filter.dataId.map(d => (d === dataId ? dataIdToUse : d));
      let plotType;
      // TODO: more generic approach to save plotType.colorsByDataId
      if (filter.plotType?.colorsByDataId?.[dataId]) {
        // replace colorByDataId in filter.plotType
        const {[dataId]: color, ...rest} = filter.plotType?.colorsByDataId || {};
        plotType = {
          ...filter.plotType,
          colorsByDataId: {
            ...rest,
            [dataIdToUse]: color
          }
        };
      }
      replaced.push({
        ...filter,
        dataId: newDataId,
        ...(plotType ? {plotType} : {})
      });
    }
  });
  return replaced.length ? replaced : null;
}

export function isSavedLayerConfigV1(layerConfig: any): boolean {
  // exported layer configuration contains visualChannels property
  return layerConfig?.visualChannels;
}

export function parseLayerConfig(
  schema: KeplerGLSchemaClass,
  layerConfig: any
): ParsedLayer | undefined {
  // assume the layer config is current version
  const savedConfig = {
    version: CURRENT_VERSION,
    config: {
      visState: {layers: [layerConfig], layerOrder: [layerConfig.id]}
    }
  };

  return schema.parseSavedConfig(savedConfig)?.visState?.layers?.[0];
}

function insertItemBasedOnPreservedOrder<T extends {id: string}>(
  currentItems: T[],
  items: T[],
  preservedOrder: any[] = [],
  defaultStart?: boolean
) {
  let newItems = [...currentItems];

  for (const item of items) {
    const expectedIdx = preservedOrder.indexOf(item.id);
    // insertAt the end by default
    let insertAt = defaultStart ? 0 : newItems.length;
    if (expectedIdx > 0) {
      // look for layer to insert after
      let i = expectedIdx + 1;
      let preceedIdx = -1;
      while (i-- > 0 && preceedIdx < 0) {
        // keep looking for preceed layer that is already loaded
        const preceedItemId = preservedOrder[i - 1];
        preceedIdx = newItems.findIndex(d => d.id === preceedItemId);
      }
      if (preceedIdx > -1) {
        // if found
        insertAt = preceedIdx + 1;
      }
    }
    newItems = arrayInsert(newItems, insertAt, item);
  }
  return newItems;
}

export function createLayerFromConfig(state: VisState, layerConfig: any): Layer | null {
  // check if the layer config is parsed
  const savedLayerConfig = isSavedLayerConfigV1(layerConfig);
  const parsedLayerConfig = savedLayerConfig
    ? parseLayerConfig(state.schema, layerConfig)
    : layerConfig;

  if (!parsedLayerConfig) {
    return null;
  }
  // first validate config against dataset
  const {validated, failed} = validateLayersByDatasets(
    state.datasets,
    state.layerClasses,
    [parsedLayerConfig],
    {allowEmptyColumn: true, keepUnlabeledAggregationTextLabel: savedLayerConfig}
  );

  if (failed?.length || !validated.length) {
    // failed
    return null;
  }

  const newLayer = validated[0];
  newLayer.updateLayerDomain(state.datasets);
  return newLayer;
}

/**
 * Get loaded filter from state
 */
export function serializeFilter(
  newFilter: Filter,
  schema: KeplerGLSchemaClass
): ParsedFilter | undefined {
  const serializedVisState = serializeVisState({filters: [newFilter]}, schema);
  return serializedVisState?.filters?.[0];
}

/**
 * Get loaded layer from state
 */
export function serializeLayer(
  newLayer: Layer,
  schema: KeplerGLSchemaClass
): ParsedLayer | undefined {
  const serializedVisState = serializeVisState(
    {layers: [newLayer], layerOrder: [newLayer.id]},
    schema
  );
  return serializedVisState?.layers?.[0];
}

/**
 * Get loaded effect from state
 */
export function serializeEffect(
  newEffect: EffectType,
  schema: KeplerGLSchemaClass
): ParsedEffect | undefined {
  const serializedVisState = serializeVisState(
    {effects: [newEffect], effectOrder: [newEffect.id]},
    schema
  );
  return serializedVisState?.effects?.[0];
}

/**
 * Get vis state config
 */
export function serializeVisState(
  visState: Partial<VisState>,
  schema: KeplerGLSchemaClass
): ParsedVisState | undefined {
  // The result goes back into the open map, where the geocoder pin keeps its place in the order.
  const savedState = schema.getConfigToSave({visState}, {keepGeocoderPin: true});
  return savedState ? schema.parseSavedConfig(savedState)?.visState : undefined;
}
/**
 * Merge layers from de-serialized state, if no fields or data are loaded
 * save it for later
 *
 */
export function mergeLayers<S extends VisState>(
  state: S,
  layersToMerge: NonNullable<ParsedConfig['visState']>['layers'] = [],
  fromConfig?: boolean
): S {
  const preserveLayerOrder = fromConfig
    ? getLayerOrderFromLayers(layersToMerge)
    : state.preserveLayerOrder;
  if (!Array.isArray(layersToMerge) || !layersToMerge.length) {
    return state;
  }
  // don't merge layer if dataset is being merged
  const unmerged: ParsedLayer[] = [];
  const toMerge: ParsedLayer[] = [];
  layersToMerge.forEach((l: ParsedLayer) => {
    if (l?.config?.dataId && state.isMergingDatasets[l.config.dataId]) {
      unmerged.push(l);
    } else {
      toMerge.push(l);
    }
  });

  const {validated: mergedLayer, failed} = validateLayersByDatasets(
    state.datasets,
    state.layerClasses,
    toMerge,
    {keepUnlabeledAggregationTextLabel: true}
  );
  unmerged.push(...failed);
  // put new layers in front of current layers
  const {newLayerOrder, newLayers} = insertLayerAtRightOrder(
    state.layers,
    mergedLayer,
    state.layerOrder,
    preserveLayerOrder
  );

  const mergedState: S = {
    ...state,
    layers: newLayers,
    layerOrder: newLayerOrder,
    preserveLayerOrder,
    layerToBeMerged: [...state.layerToBeMerged, ...unmerged]
  };

  // Apply the pending layerOrder only when a layer it lists has just arrived.
  // Otherwise it would undo the changes made to the groups since the map was loaded.
  const pendingOrder = mergedState.layerOrderToBeMerged;
  if (pendingOrder) {
    const pendingIds = new Set(getFlatLayerOrder(pendingOrder));
    // Layers of a replaced dataset keep their place in layerOrder while they are merged back
    getFlatLayerOrder(state.layerOrder).forEach(id => pendingIds.delete(id));
    if (mergedLayer.some(l => pendingIds.has(l.id))) {
      return mergeLayerOrder(mergedState, pendingOrder);
    }
  }

  return mergedState;
}

export function insertLayerAtRightOrder(
  currentLayers,
  layersToInsert,
  currentOrder,
  preservedOrder: string[] = []
) {
  if (!layersToInsert?.length) {
    return {newLayers: currentLayers, newLayerOrder: currentOrder};
  }

  const currentLayerQueue = currentOrder
    .filter(entry => typeof entry === 'string')
    .map(id => findById(id)(currentLayers))
    .filter(layer => Boolean(layer));
  const newLayers = currentLayers.concat(layersToInsert);
  const newLayerOrderQueue = insertItemBasedOnPreservedOrder(
    currentLayerQueue,
    layersToInsert,
    preservedOrder,
    true
  );

  const newFlatLayerOrder = getLayerOrderFromLayers(newLayerOrderQueue);

  // If no groups exist in current order, just use the new flat order
  const hasGroups = currentOrder.some(entry => isPlainObject(entry));
  if (!hasGroups) {
    return {
      newLayerOrder: newFlatLayerOrder,
      newLayers
    };
  }

  // Rebuild layerOrder preserving groups in their relative positions.
  // Replace each string entry with its updated position from newFlatLayerOrder,
  // and keep groups as-is.
  const existingFlatIds = new Set(
    currentOrder.filter(entry => typeof entry === 'string') as string[]
  );
  // A layer that is merged again, e.g. when its dataset is replaced, keeps its place in its group.
  const allExistingIds = new Set(getFlatLayerOrder(currentOrder));
  const newInsertedIds = newFlatLayerOrder.filter(id => !allExistingIds.has(id));

  // Rebuild: walk through currentOrder, replace string entries with their
  // new position equivalents from newFlatLayerOrder, then append any newly inserted layers
  const result: LayerOrder = [];
  const flatQueue = [...newFlatLayerOrder.filter(id => existingFlatIds.has(id))];
  let flatIdx = 0;

  for (const entry of currentOrder) {
    if (isPlainObject(entry)) {
      result.push(entry as LayerOrderGroup);
    } else {
      // Replace with corresponding entry from reordered flat list
      if (flatIdx < flatQueue.length) {
        result.push(flatQueue[flatIdx]);
        flatIdx++;
      }
    }
  }

  // Append any newly inserted layers at the front (they are new)
  return {
    newLayerOrder: [...newInsertedIds, ...result],
    newLayers
  };
}

/**
 * Get the part of the current layerOrder that a saved one doesn't list.
 * Unlisted layers of a group that the saved order also has move out of that group.
 */
function getUnlistedLayerOrder(currentOrder: LayerOrder, savedOrder: LayerOrder): LayerOrder {
  const savedIds = new Set<string>();
  const collectSavedIds = (order: LayerOrder) =>
    order.forEach(entry => {
      savedIds.add(typeof entry === 'string' ? entry : entry.id);
      if (typeof entry !== 'string') collectSavedIds(entry.layerOrder);
    });
  collectSavedIds(savedOrder);

  const getUnlisted = (order: LayerOrder): LayerOrder =>
    order.flatMap(entry => {
      if (typeof entry === 'string') return savedIds.has(entry) ? [] : [entry];
      const layerOrder = getUnlisted(entry.layerOrder);
      return savedIds.has(entry.id) ? layerOrder : [{...entry, layerOrder}];
    });
  return getUnlisted(currentOrder);
}

/**
 * Merge saved layerOrder with current state to restore layer groups.
 * Called after layers have been merged. If the saved config contains a layerOrder
 * with groups, this replaces the flat layerOrder with the saved hierarchical one,
 * filtering out any layer IDs that don't exist in the current state.
 * The saved order stays pending while layers it lists wait for their dataset.
 */
export function mergeLayerOrder<S extends VisState>(
  state: S,
  savedLayerOrder?: any[],
  fromConfig?: boolean
): S {
  if (!savedLayerOrder || !Array.isArray(savedLayerOrder) || savedLayerOrder.length === 0) {
    return state;
  }

  // Check if the saved layerOrder contains any groups
  const hasGroups = savedLayerOrder.some(entry => isPlainObject(entry));
  if (!hasGroups) {
    // No groups - the layer merger already handled ordering via preserveLayerOrder
    return state;
  }

  // Put a loaded config in front of the layers and groups already on the map
  if (fromConfig) {
    savedLayerOrder = [
      ...savedLayerOrder,
      ...getUnlistedLayerOrder(state.layerOrder, savedLayerOrder)
    ];
  }

  // If layers haven't been merged yet, store for later
  if (state.layers.length === 0) {
    return {
      ...state,
      layerOrderToBeMerged: savedLayerOrder
    };
  }

  // Build a set of valid layer IDs from current state
  const validLayerIds = new Set(state.layers.map(l => l.id));

  // Recursively filter the saved layerOrder to only include valid layers
  function filterLayerOrder(order: any[]): LayerOrder {
    const result: LayerOrder = [];
    for (const entry of order) {
      if (isPlainObject(entry)) {
        const group = entry as LayerOrderGroup;
        const filteredGroupOrder = filterLayerOrder(group.layerOrder);
        // Keep the group even if empty (user may want the empty group)
        result.push({
          ...group,
          layerOrder: filteredGroupOrder
        });
      } else if (typeof entry === 'string' && validLayerIds.has(entry)) {
        result.push(entry);
      }
    }
    return result;
  }

  const restoredLayerOrder = filterLayerOrder(savedLayerOrder);

  // Find any layers in the current state that aren't in the restored order
  // (could happen if layers were added between save and load)
  const layerIdsInRestored = new Set<string>();
  function collectIds(order: any[]) {
    for (const entry of order) {
      if (isPlainObject(entry)) {
        collectIds((entry as LayerOrderGroup).layerOrder);
      } else if (typeof entry === 'string') {
        layerIdsInRestored.add(entry);
      }
    }
  }
  collectIds(restoredLayerOrder);

  // Add any missing layers at the top
  const missingLayers = state.layers.filter(l => !layerIdsInRestored.has(l.id)).map(l => l.id);

  const savedLayerIds = new Set(getFlatLayerOrder(savedLayerOrder));
  const isWaitingForLayers = state.layerToBeMerged?.some(l => savedLayerIds.has(l.id));

  return {
    ...state,
    layerOrder: [...missingLayers, ...restoredLayerOrder],
    layerOrderToBeMerged: isWaitingForLayers ? savedLayerOrder : null
  };
}

function isCompareType(value: unknown): value is TooltipInfo['config']['compareType'] {
  return Object.values(COMPARE_TYPES).includes(value as string);
}

/**
 * Merge interactions with saved config
 *
 */
export function mergeInteractions<S extends VisState>(
  state: S,
  interactionToBeMerged: Partial<SavedInteractionConfig> | undefined
): S {
  const merged: NestedPartial<SavedInteractionConfig> = {};
  const unmerged: Partial<SavedInteractionConfig> = {};

  if (interactionToBeMerged) {
    (Object.keys(interactionToBeMerged) as Array<keyof SavedInteractionConfig>).forEach(key => {
      if (!state.interactionConfig[key]) {
        return;
      }

      const currentConfig =
        key === 'tooltip' ||
        key === 'brush' ||
        key === 'geocoder' ||
        key === 'legend' ||
        key === 'zoomOpacity'
          ? state.interactionConfig[key].config
          : null;

      const {enabled, ...configSaved} = interactionToBeMerged[key] || {};

      let configToMerge = configSaved;

      if (key === 'tooltip') {
        const savedTooltipConfig = configSaved as SavedInteractionConfig['tooltip'];
        const {mergedTooltip, unmergedTooltip} = mergeInteractionTooltipConfig(
          state,
          savedTooltipConfig
        );

        // merge new dataset tooltips with original dataset tooltips
        configToMerge = {
          fieldsToShow: {
            ...(currentConfig as TooltipInfo['config']).fieldsToShow,
            ...mergedTooltip
          },
          ...(savedTooltipConfig.timezone !== undefined
            ? {timezone: savedTooltipConfig.timezone}
            : {}),
          // saved maps write the compare settings with the tooltip; an older config may omit them
          ...(typeof savedTooltipConfig.compareMode === 'boolean'
            ? {compareMode: savedTooltipConfig.compareMode}
            : {}),
          ...(isCompareType(savedTooltipConfig.compareType)
            ? {compareType: savedTooltipConfig.compareType}
            : {})
        };

        if (Object.keys(unmergedTooltip).length) {
          // @ts-expect-error
          unmerged.tooltip = {fieldsToShow: unmergedTooltip, enabled: Boolean(enabled)};
        }
      }

      merged[key] = {
        ...state.interactionConfig[key],
        enabled: Boolean(enabled),
        ...(currentConfig
          ? {
              config: pick(
                {
                  ...currentConfig,
                  ...configToMerge
                },
                // These optional settings may be absent from legacy/default configs.
                [
                  ...Object.keys(currentConfig),
                  ...(key === 'geocoder' ? ['focusMode', 'showLocationInfo'] : []),
                  ...(key === 'brush' ? ['endpoint', 'showBrush'] : [])
                ]
              )
            }
          : {})
      };
    });
  }

  const nextState = {
    ...state,
    interactionConfig: {
      ...state.interactionConfig,
      ...merged
    },
    interactionToBeMerged: savedUnmergedInteraction(state, unmerged)
  };
  return nextState;
}

function combineInteractionConfigs(configs: SavedInteractionConfig[]): SavedInteractionConfig {
  const combined = {...configs[0]};
  // `legend` is optional on older saved maps; seed it so a later config is not dropped.
  if (!combined.legend) {
    const withLegend = configs.find(c => c.legend);
    if (withLegend?.legend) {
      combined.legend = withLegend.legend;
    }
  }
  // Same for fade-on-zoom: an older config in front must not drop controllers from a later one.
  if (!combined.zoomOpacity) {
    const withZoomOpacity = configs.find(c => c.zoomOpacity);
    if (withZoomOpacity?.zoomOpacity) {
      combined.zoomOpacity = withZoomOpacity.zoomOpacity;
    }
  }
  // handle each property key of an `InteractionConfig`, e.g. tooltip, geocoder, brush, coordinate
  // by combining values for each among all passed in configs

  for (const key in combined) {
    const toBeCombinedProps = configs.map(c => c[key]);

    // all of these have an enabled boolean
    combined[key] = {
      // are any of the configs' enabled values true?
      enabled: toBeCombinedProps.some(p => p?.enabled)
    };

    if (key === 'tooltip') {
      // are any of the configs' compareMode values true?
      combined[key].compareMode = toBeCombinedProps.some(p => p?.compareMode);

      // return the compare type mode, it will be either absolute or relative
      combined[key].compareType = getValueWithHighestOccurrence(
        toBeCombinedProps.map(p => p.compareType)
      );

      const hasTimezone = toBeCombinedProps.some(p => p?.timezone !== undefined);
      if (hasTimezone) {
        combined[key].timezone = getValueWithHighestOccurrence(
          toBeCombinedProps.map(p => p?.timezone)
        );
      }

      // combine fieldsToShow among all dataset ids
      combined[key].fieldsToShow = toBeCombinedProps
        .map(p => p.fieldsToShow)
        .reduce((acc, nextFieldsToShow) => {
          for (const nextDataIdKey in nextFieldsToShow) {
            const nextTooltipFields = nextFieldsToShow[nextDataIdKey];
            if (!acc[nextDataIdKey]) {
              // if the dataset id is not present in the accumulator
              // then add it with its tooltip fields
              acc[nextDataIdKey] = nextTooltipFields;
            } else {
              // otherwise the dataset id is already present in the accumulator
              // so only add the next tooltip fields for this dataset's array if they are not already present,
              // using the tooltipField.name property for uniqueness
              nextTooltipFields.forEach(nextTF => {
                if (!acc[nextDataIdKey].find(({name}) => nextTF.name === name)) {
                  acc[nextDataIdKey].push(nextTF);
                }
              });
            }
          }
          return acc;
        }, {});
    }

    if (key === 'brush') {
      // keep the biggest brush size
      combined[key].size =
        aggregate(toBeCombinedProps, AGGREGATION_TYPES.maximum, p => p.size) ?? null;
      const endpoint = toBeCombinedProps.find(p => p?.endpoint !== undefined)?.endpoint;
      if (endpoint !== undefined) {
        combined[key].endpoint = endpoint;
      }
    }

    if (key === 'geocoder') {
      combined[key].limitSearch = toBeCombinedProps.some(p => p?.limitSearch);
      const focusMode = toBeCombinedProps.find(p => p?.focusMode)?.focusMode;
      if (focusMode) {
        combined[key].focusMode = focusMode;
      }
      if (toBeCombinedProps.some(p => p?.showLocationInfo)) {
        combined[key].showLocationInfo = true;
      }
      const color = toBeCombinedProps.find(p => p?.color)?.color;
      if (color) {
        combined[key].color = color;
      }
    }

    if (key === 'legend') {
      combined[key].hideInvisibleLayers = toBeCombinedProps.some(p => p?.hideInvisibleLayers);
      for (const setting of ['highlightRanges', 'fadeOtherLayers'] as const) {
        if (toBeCombinedProps.some(p => p?.[setting] !== undefined)) {
          combined[key][setting] = toBeCombinedProps.some(p => p?.[setting]);
        }
      }
    }

    if (key === 'zoomOpacity' && combined.zoomOpacity) {
      combined.zoomOpacity.controllers = combineZoomOpacityControllers(toBeCombinedProps);
    }
  }

  return combined;
}

function savedUnmergedInteraction<S extends VisState>(
  state: S,
  unmerged: Partial<SavedInteractionConfig>
) {
  if (!unmerged?.tooltip?.fieldsToShow) {
    return state.interactionToBeMerged;
  }
  return {
    tooltip: {
      ...state.interactionToBeMerged.tooltip,
      ...(typeof unmerged?.tooltip?.enabled === 'boolean'
        ? {enabled: unmerged.tooltip.enabled}
        : {}),
      fieldsToShow: {
        ...state.interactionToBeMerged?.tooltip?.fieldsToShow,
        ...unmerged?.tooltip?.fieldsToShow
      }
    }
  };
}

function replaceInteractionDatasetIds(interactionConfig, dataId: string, dataIdToReplace: string) {
  if (interactionConfig?.tooltip?.fieldsToShow[dataId]) {
    return {
      ...interactionConfig,
      tooltip: {
        ...interactionConfig.tooltip,
        fieldsToShow: {
          [dataIdToReplace]: interactionConfig?.tooltip?.fieldsToShow[dataId]
        }
      }
    };
  }
  return null;
}

/**
 * Merge splitMaps config with current visStete.
 * Panels are matched by index: index i of `splitMaps`, `state.splitMaps` and
 * `state.splitMapsToBeMerged` is the same map panel.
 * 1. if current map is split, but splitMap DOESNOT contain maps
 *    : don't merge anything
 * 2. if current map is NOT split, but splitMaps contain maps
 *    : add to splitMaps, and add current layers to splitMaps.
 *      Panels are created once one of them can be merged: it has no layers, or one of its layers exists
 * 3. layers that don't exist yet
 *    : save to splitMapsToBeMerged, in the panel at the same index
 * A layer listed in splitMaps only shows in the panels that list it.
 */
export function mergeSplitMaps<S extends VisState>(
  state: S,
  splitMaps: NonNullable<ParsedConfig['visState']>['splitMaps'] = []
): S {
  const layerExists = (id: string) => state.layers.some(l => l.id === id);
  const createPanels =
    state.splitMaps.length > 0 ||
    splitMaps.some(sm => {
      const ids = Object.keys(sm.layers);
      return !ids.length || ids.some(layerExists);
    });
  const currentLayers = getInitialMapLayersForSplitMap(
    state.layers.filter(l => !splitMaps.some(sm => l.id in sm.layers))
  );

  const merged = [...state.splitMaps];
  const unmerged: typeof splitMaps = [];
  splitMaps.forEach((sm, i) => {
    const entries = Object.entries(sm.layers);
    if (createPanels) {
      // create map panel if current map is not split, keep id
      const panel = merged[i] || {...sm, layers: currentLayers};
      merged[i] = {
        ...panel,
        layers: {...panel.layers, ...Object.fromEntries(entries.filter(([id]) => layerExists(id)))}
      };
    }
    unmerged[i] = {...sm, layers: Object.fromEntries(entries.filter(([id]) => !layerExists(id)))};
  });

  return {
    ...state,
    splitMaps: merged,
    splitMapsToBeMerged: unmerged.some(sm => Object.keys(sm.layers).length)
      ? combineSplitMapsByIndex(state.splitMapsToBeMerged, unmerged)
      : state.splitMapsToBeMerged
  };
}

/**
 * Merge charts with saved config. Charts whose dataset is not loaded yet are
 * parked on `chartsToBeMerged` (same as filters) so dataset replace can remap
 * `dataId` and restore them after the new table lands.
 */
export function mergeCharts<S extends VisState>(
  state: S,
  charts: ChartConfig[] | undefined,
  fromConfig?: boolean
): S {
  if (!Array.isArray(charts) || !charts.length) {
    return state;
  }
  const incomingIds = new Set(
    charts.map(chart => chart?.id).filter((id): id is string => Boolean(id))
  );
  const existingIds = new Set((state.charts || []).map(chart => chart.id));
  const nextCharts: ChartConfig[] = [];
  const failed: ChartConfig[] = [];
  charts.forEach(chart => {
    if (!chart || !chart.id || existingIds.has(chart.id)) {
      return;
    }
    const normalized: ChartConfig = fromConfig
      ? {
          ...chart,
          // Older configs omit `pinned`; keep charts visible like the legend.
          pinned: chart.pinned !== false,
          display: {
            ...chart.display,
            isConfigActive: false,
            isJsonEditorActive: false
          }
        }
      : chart;
    if (
      normalized.dataId &&
      (!state.datasets[normalized.dataId] || state.isMergingDatasets[normalized.dataId])
    ) {
      failed.push(normalized);
      return;
    }
    existingIds.add(normalized.id);
    nextCharts.push(normalized);
  });
  if (!nextCharts.length && !failed.length) {
    return state;
  }
  return {
    ...state,
    charts: nextCharts.length ? [...(state.charts || []), ...nextCharts] : state.charts,
    chartsToBeMerged: [
      ...(state.chartsToBeMerged || []).filter(chart => !incomingIds.has(chart.id)),
      ...failed
    ]
  };
}

export function replaceChartDatasetIds(
  savedCharts: ChartConfig[] | undefined,
  dataId: string,
  dataIdToUse: string
): ChartConfig[] | null {
  if (!Array.isArray(savedCharts) || !savedCharts.length) {
    return null;
  }
  const replaced = savedCharts
    .filter(chart => chart?.dataId === dataId)
    .map(chart => ({...chart, dataId: dataIdToUse}));
  return replaced.length ? replaced : null;
}
export function mergeEffects<S extends VisState>(
  state: S,
  effects: NonNullable<ParsedConfig['visState']>['effects'],
  fromConfig?: boolean
): S {
  const newEffects = [
    ...state.effects,
    ...(effects || [])
      .map(effect => {
        return fromConfig
          ? createEffect(
              deepmerge.all([
                effect,
                {
                  // collapse all panels when loading effects
                  isConfigActive: false
                }
              ])
            )
          : (effect as EffectType);
      })
      .filter(effect => {
        return Boolean(effect && effect.isValidToSave());
      })
  ];
  return {
    ...state,
    effects: newEffects,
    effectOrder: newEffects.map(effect => effect.id)
  };
}

function replaceAnnotationDatasetIds(
  annotations: Annotation[] | undefined,
  dataId: string,
  dataIdToUse: string
): Annotation[] | null {
  const replaced = annotations?.flatMap(annotation => {
    const {readout} = annotation;
    const replaceReadout =
      (readout?.type === 'count' || readout?.type === 'aggregate') && readout.dataId === dataId
        ? {...readout, dataId: dataIdToUse}
        : undefined;
    const elevation = annotation.kind === AnnotationKind.POINT ? annotation.elevation : undefined;
    const field = elevation?.field;
    if (!replaceReadout && field?.dataId !== dataId) return [];
    return [
      {
        ...annotation,
        ...(replaceReadout ? {readout: replaceReadout} : {}),
        ...(elevation && field?.dataId === dataId
          ? {elevation: {...elevation, field: {...field, dataId: dataIdToUse}}}
          : {})
      }
    ];
  });
  return replaced?.length ? replaced : null;
}

/**
 * Merge annotations with saved config
 */
export function mergeAnnotations<S extends VisState>(state: S, annotations: any[]): S {
  if (!annotations || !annotations.length) {
    return state;
  }
  const existingIds = new Set(state.annotations.map(a => a.id));
  const validAnnotations = annotations
    .filter(
      a =>
        a &&
        a.id &&
        !existingIds.has(a.id) &&
        isAnnotationKind(a.kind) &&
        (a.viewport == null ||
          (a.kind === AnnotationKind.TEXT && normalizeAnnotationViewport(a.viewport))) &&
        (a.readout == null || normalizeAnnotationReadout(a.readout)) &&
        ((a.viewport && a.anchorPoint == null) ||
          (Array.isArray(a.anchorPoint) &&
            (a.anchorPoint.length === 2 || a.anchorPoint.length === 3) &&
            a.anchorPoint.every(value => Number.isFinite(value)))) &&
        (a.kind !== AnnotationKind.RULER ||
          (Array.isArray(a.endPoint) &&
            (a.endPoint.length === 2 || a.endPoint.length === 3) &&
            a.endPoint.every(value => Number.isFinite(value))))
    )
    .map(a => {
      const annotation = {
        isVisible: true,
        autoSize: true,
        autoSizeY: true,
        label: '',
        lineColor: INITIAL_ANNOTATION_LINE_COLOR,
        lineWidth: INITIAL_ANNOTATION_LINE_WIDTH,
        textWidth: 0,
        textHeight: 0,
        ...a,
        ...(a.kind === AnnotationKind.RULER
          ? {
              showCustomText: a.showCustomText ?? true,
              showDistance: a.showDistance ?? true
            }
          : {})
      };
      delete annotation.labelBackground;
      const background = normalizeAnnotationLabelBackground(a.labelBackground);
      if (background) annotation.labelBackground = background;
      delete annotation.elevation;
      const elevation =
        a.kind === AnnotationKind.POINT && normalizeAnnotationElevation(a.elevation, a.anchorPoint);
      if (elevation) annotation.elevation = elevation;
      delete annotation.verticalScale;
      const verticalScale =
        a.kind === AnnotationKind.POINT && normalizeAnnotationVerticalScale(a.verticalScale);
      if (verticalScale) annotation.verticalScale = verticalScale;
      delete annotation.rulerStyle;
      const style = a.kind === AnnotationKind.RULER && normalizeRulerStyle(a.rulerStyle);
      if (style) annotation.rulerStyle = style;
      delete annotation.lineStyle;
      const lineStyle =
        a.kind === AnnotationKind.RULER && normalizeAnnotationLineStyle(a.lineStyle);
      if (lineStyle) annotation.lineStyle = lineStyle;
      delete annotation.waypoints;
      const waypoints = a.kind === AnnotationKind.RULER && normalizeRulerWaypoints(a.waypoints);
      if (waypoints) annotation.waypoints = waypoints;
      delete annotation.smoothing;
      const smoothing = a.kind === AnnotationKind.RULER && normalizeRulerSmoothing(a.smoothing);
      if (smoothing) annotation.smoothing = smoothing;
      delete annotation.segmentCurvature;
      const segmentCurvature =
        a.kind === AnnotationKind.RULER &&
        normalizeRulerSegmentCurvature(a.segmentCurvature, (waypoints || []).length + 1);
      if (segmentCurvature) annotation.segmentCurvature = segmentCurvature;
      annotation.anchorPoint = a.anchorPoint ?? [0, 0];
      delete annotation.viewport;
      delete annotation.readout;
      Object.assign(annotation, normalizeAnnotationCaption(a));
      const propertyTransitions = normalizeLayerPropertyTransitions(a.propertyTransitions);
      if (propertyTransitions === undefined) delete annotation.propertyTransitions;
      else annotation.propertyTransitions = propertyTransitions;
      return annotation;
    });
  if (!validAnnotations.length) {
    return state;
  }
  return {
    ...state,
    annotations: validAnnotations.reduce(
      (merged, annotation) =>
        insertItemBasedOnPreservedOrder(
          merged,
          [annotation],
          state.preserveAnnotationOrder,
          state.preserveAnnotationOrder?.includes(annotation.id)
        ),
      state.annotations
    )
  };
}

/**
 * Merge interactionConfig.tooltip with saved config,
 * validate fieldsToShow
 *
 * @param state
 * @param tooltipConfig
 * @return - {mergedTooltip: {}, unmergedTooltip: {}}
 */
export function mergeInteractionTooltipConfig(
  state: VisState,
  tooltipConfig: Pick<TooltipInfo['config'], 'fieldsToShow'> | null = null
) {
  const unmergedTooltip: TooltipInfo['config']['fieldsToShow'] = {};
  const mergedTooltip: TooltipInfo['config']['fieldsToShow'] = {};

  if (
    !tooltipConfig ||
    !tooltipConfig.fieldsToShow ||
    !Object.keys(tooltipConfig.fieldsToShow).length
  ) {
    return {mergedTooltip, unmergedTooltip};
  }

  for (const dataId in tooltipConfig.fieldsToShow) {
    if (!state.datasets[dataId] || state.isMergingDatasets[dataId]) {
      // is not yet loaded
      unmergedTooltip[dataId] = tooltipConfig.fieldsToShow[dataId];
    } else {
      // if dataset is loaded
      const allFields = state.datasets[dataId].fields.map(d => d.name);
      const foundFieldsToShow = tooltipConfig.fieldsToShow[dataId].filter(field =>
        allFields.includes(field.name)
      );

      mergedTooltip[dataId] = foundFieldsToShow;
    }
  }

  return {mergedTooltip, unmergedTooltip};
}
/**
 * Merge layerBlending with saved
 *
 */
export function mergeLayerBlending<S extends VisState>(
  state: S,
  layerBlending: NonNullable<ParsedConfig['visState']>['layerBlending']
): S {
  if (layerBlending && LAYER_BLENDINGS[layerBlending]) {
    return {
      ...state,
      layerBlending
    };
  }

  return state;
}

/**
 * Combines multiple layer blending configs into a single string
 * by returning the one with the highest occurrence
 */
function combineLayerBlendingConfigs(configs: string[]): string | null {
  // return the mode of the layer blending type
  return getValueWithHighestOccurrence(configs);
}

/**
 * Merge overlayBlending with saved
 */
export function mergeOverlayBlending<S extends VisState>(
  state: S,
  overlayBlending: NonNullable<ParsedConfig['visState']>['overlayBlending']
): S {
  if (overlayBlending && OVERLAY_BLENDINGS[overlayBlending]) {
    return {
      ...state,
      overlayBlending
    };
  }

  return state;
}

/**
 * Combines multiple overlay blending configs into a single string
 * by returning the one with the highest occurrence
 **/
function combineOverlayBlendingConfigs(configs: string[]): string | null {
  // return the mode of the overlay blending type
  return getValueWithHighestOccurrence(configs);
}

/**
 * Merge animation config
 */
export function mergeAnimationConfig<S extends VisState>(
  state: S,
  animation: NonNullable<ParsedConfig['visState']>['animationConfig']
): S {
  if (animation && (animation.currentTime != null || animation.propertyTransitions)) {
    return {
      ...state,
      animationConfig: {
        ...state.animationConfig,
        ...animation,
        domain: null
      }
    };
  }

  return state;
}

function combineAnimationConfigs(configs: SavedAnimationConfig[]): SavedAnimationConfig {
  const propertyTransitions = configs.find(
    config => config.propertyTransitions?.dataTime?.length
  )?.propertyTransitions;
  // get the smallest values of currentTime and speed among all configs
  return {
    ...(propertyTransitions && {propertyTransitions}),
    currentTime: aggregate(configs, AGGREGATION_TYPES.minimum, c => c.currentTime) ?? null,
    speed: aggregate(configs, AGGREGATION_TYPES.minimum, c => c.speed) ?? null,
    // and the most common time format and timezone among the configs that set one
    timeFormat: getValueWithHighestOccurrence(configs.map(c => c.timeFormat)),
    timezone: getValueWithHighestOccurrence(configs.map(c => c.timezone))
  };
}

/**
 * Validate saved layer columns with new data,
 * update fieldIdx based on new fields
 *
 * @param fields
 * @param savedCols
 * @param emptyCols
 * @param options
 * @return - validated columns or null
 */

export function validateSavedLayerColumns(
  fields: KeplerTable['fields'],
  savedCols: {
    [key: string]: string;
  } = {},
  emptyCols: LayerColumns,
  options: {throwOnError?: boolean} = {}
) {
  // Prepare columns for the validator
  const columns: typeof emptyCols = {};
  for (const key of Object.keys(emptyCols)) {
    columns[key] = {...emptyCols[key]};

    const saved = savedCols[key];
    if (saved) {
      const fieldIdx = fields.findIndex(({name}) => name === saved);

      if (fieldIdx > -1) {
        // update found columns
        columns[key].fieldIdx = fieldIdx;
        columns[key].value = saved;
      }
    }
  }

  // find actual column fieldIdx, in case it has changed
  const allColFound = Object.keys(columns).every(key =>
    validateColumn(columns[key], columns, fields)
  );

  const rv = allColFound ? columns : null;
  if (options.throwOnError) {
    const requiredColumns = Object.keys(emptyCols).filter(k => !emptyCols[k].optional);
    const missingColumns = requiredColumns.filter(k => !columns?.[k].value);
    if (missingColumns.length) {
      throw new Error(`Layer has missing or invalid columns: ${missingColumns.join(', ')}`);
    }
    const configColumns = Object.keys(savedCols);
    const invalidColumns = configColumns.filter(k => !columns?.[k]?.value);
    if (invalidColumns.length) {
      throw new Error(`Layer has invalid columns: ${invalidColumns.join(', ')}`);
    }
  }

  return rv;
}

/**
 * Validate layer column
 */
export function validateColumn(
  column: LayerColumn & {validator?: typeof validateColumn},
  columns: LayerColumns,
  allFields: KeplerTable['fields']
): boolean {
  if (column.optional || column.value) {
    return true;
  }
  if (column.validator) {
    return column.validator(column, columns, allFields);
  }
  return false;
}

/**
 * Restore a label that shows several fields. Fields missing from the dataset are left out.
 */
function validateSavedTextLabelGroup(
  fields: Field[],
  savedEntries: any[],
  {throwOnError}: {throwOnError?: boolean}
): LayerTextLabel['field'] {
  const entries = savedEntries.flatMap(entry => {
    // Older maps can list the fields themselves, without a label format.
    const {field: saved, format} = entry?.field ? entry : {field: entry};
    const field =
      saved?.name &&
      fields.find(({name, type}) => name === saved.name && (!saved.type || type === saved.type));
    if (!field && throwOnError) {
      throw new Error(`Layer has invalid text label field: ${JSON.stringify(saved)}`);
    }
    return field ? [{field, format}] : [];
  });

  if (!entries.length) return null;
  // One field without its own format is an ordinary label.
  return entries.length === 1 && !entries[0].format ? entries[0].field : entries;
}

/**
 * Validate saved text label config with new data
 * refer to vis-state-schema.js TextLabelSchemaV1
 *
 * @param {Array<Object>} fields
 * @param {Object} savedTextLabel
 * @param {Object} options
 * @return {Object} - validated textlabel
 */
export function validateSavedTextLabel(
  fields,
  layerTextLabels: any[],
  savedTextLabel,
  options: {throwOnError?: boolean; layerType?: string | null} = {}
): any[] {
  const layerTextLabel = layerTextLabels[0];
  const savedTextLabels = Array.isArray(savedTextLabel) ? savedTextLabel : [savedTextLabel];
  const countLabelLayer = Boolean(
    options.layerType && AGGREGATION_COUNT_LAYER_TYPES.has(options.layerType)
  );

  // validate field
  const labels = savedTextLabels.map(textLabel => {
    let field: LayerTextLabel['field'] | undefined = null;
    if (Array.isArray(textLabel.field)) {
      field = validateSavedTextLabelGroup(fields, textLabel.field, options);
    } else if (textLabel.field) {
      // Cluster, hexbin, and grid persist a synthetic point-count field that
      // is not one of the dataset columns.
      field =
        countLabelLayer && textLabel.field.name === POINT_COUNT_FIELD_NAME
          ? createPointCountLabelField()
          : fields.find(fd =>
              Object.keys(textLabel.field).every(key => textLabel.field[key] === fd[key])
            );
    }

    if (field === undefined && options.throwOnError) {
      throw new Error(`Layer has invalid text label field: ${JSON.stringify(textLabel.field)}`);
    }

    return Object.keys(layerTextLabel).reduce<Partial<LayerTextLabel>>(
      (accu, key) => ({
        ...accu,
        // Keep explicit false / 0. `||` would replace a saved collisionEnabled
        // of false with the aggregation default of true.
        [key]: key === 'field' ? field : textLabel[key] ?? layerTextLabel[key]
      }),
      options.layerType === LAYER_TYPES.point &&
        typeof textLabel.angleField === 'string' &&
        textLabel.angleField
        ? {angleField: textLabel.angleField}
        : {}
    );
  });

  // Older conversions copied dataset labels and their empty slots into aggregate layers.
  if (
    countLabelLayer &&
    savedTextLabels.some(({field}) => field && field.name !== POINT_COUNT_FIELD_NAME)
  ) {
    return labels.filter(isPointCountLabel);
  }
  return labels;
}

/**
 * Maps saved before count labels omit `textLabel`. Those cluster, hexbin, and
 * grid layers stay unlabeled. New layers still get the point-count default
 * from `getDefaultLayerConfig`.
 */
export function fallbackTextLabelForLoadedLayer(
  layerType: string | null | undefined,
  newLayerTextLabel: any[]
): any[] {
  if (layerType && AGGREGATION_COUNT_LAYER_TYPES.has(layerType)) {
    return [{...DEFAULT_TEXT_LABEL}];
  }
  return newLayerTextLabel;
}

/**
 * Saved visual channel field/scale may live in any of:
 * - `config[key]` after schema parse (VisualChannelSchemaV1 folds channels into config)
 * - `visualChannels[key]` as a sibling of `config` (unparsed addDataToMap payload)
 * - `config.visualChannels[key]` (common mistake of nesting visualChannels inside config)
 *
 * Without this lookup, programmatic GeoJSON strokeColorField never binds and
 * strokeColorDomain stays at the default `[0, 1]` (kepler.gl #3061).
 */
function getSavedVisualChannelValue(savedLayer: ParsedLayer, key: string): any {
  const config = savedLayer.config as Record<string, any> | undefined;
  if (config && config[key] !== undefined) {
    return config[key];
  }
  const channels =
    (savedLayer as {visualChannels?: Record<string, any>}).visualChannels ||
    (config && config.visualChannels);
  if (channels && typeof channels === 'object' && channels[key] !== undefined) {
    return channels[key];
  }
  return undefined;
}

/**
 * Validate saved visual channels config with new data,
 * refer to vis-state-schema.js VisualChannelSchemaV1
 */
export function validateSavedVisualChannels(
  fields: KeplerTable['fields'],
  newLayer: Layer,
  savedLayer: ParsedLayer,
  options: {throwOnError?: boolean} = {}
): null | Layer {
  Object.values(newLayer.visualChannels).forEach(({field, scale, key}) => {
    const savedField = getSavedVisualChannelValue(savedLayer, field);
    const savedScale = getSavedVisualChannelValue(savedLayer, scale);
    let foundField;
    if (savedField?.name) {
      foundField = fields.find(fd => fd.name === savedField.name);
    }

    const foundChannel = {
      ...(foundField ? {[field]: foundField} : {}),
      ...(savedScale ? {[scale]: savedScale} : {})
    };
    if (Object.keys(foundChannel).length) {
      newLayer.updateLayerConfig(foundChannel);
    }

    newLayer.validateVisualChannel(key);
    if (options.throwOnError) {
      const fieldName = savedField?.name;
      if (fieldName && fieldName !== newLayer.config[field]?.name) {
        throw new Error(`Layer has invalid visual channel field: ${field}`);
      }
    }
  });
  return newLayer;
}

type ValidateLayerOption = {
  allowEmptyColumn?: boolean;
  throwOnError?: boolean;
  // Saved maps that omit textLabel predate count labels and stay unlabeled.
  // A new layer config omits it too, and should keep the layer default.
  keepUnlabeledAggregationTextLabel?: boolean;
};

export function validateLayersByDatasets(
  datasets: Datasets,
  layerClasses: VisState['layerClasses'],
  layers: NonNullable<ParsedConfig['visState']>['layers'] = [],
  options?: ValidateLayerOption
) {
  const validated: Layer[] = [];
  const failed: NonNullable<ParsedConfig['visState']>['layers'] = [];

  layers.forEach(layer => {
    let validateLayer: Layer | null = null;

    if (layer?.config?.dataId) {
      if (datasets[layer.config.dataId]) {
        // datasets are already loaded
        validateLayer = validateLayerWithData(
          datasets[layer.config.dataId],
          layer,
          layerClasses,
          options
        );
      }
    }

    if (validateLayer) {
      validated.push(validateLayer);
    } else {
      // datasets not yet loaded
      failed.push(layer);
    }
  });

  return {validated, failed};
}

/**
 * Get required columns for validation based on column mode
 */
function _getColumnConfigForValidation(newLayer) {
  // find column fieldIdx
  let columnConfig = newLayer.getLayerColumns();
  // if columnMode is defined, find column mode config
  const colModeConfig = newLayer.config.columnMode
    ? (newLayer.supportedColumnModes || []).find(
        colMode => colMode.key === newLayer.config.columnMode
      )
    : null;

  if (colModeConfig) {
    // only validate columns in column mode (including tabbed columnGroups)
    const groupColumns = (colModeConfig.columnGroups || []).flatMap(group => group.columns || []);
    const requiredKeys = new Set(colModeConfig.requiredColumns || []);
    columnConfig = [
      ...(colModeConfig.requiredColumns || []),
      ...(colModeConfig.optionalColumns || []),
      ...groupColumns
    ].reduce((accu, key) => {
      const col = columnConfig[key];
      if (!col) {
        return accu;
      }
      // Optionality must follow the active mode: a field optional in another mode
      // (e.g. altitude in UV) is still required when this mode lists it in requiredColumns.
      if (requiredKeys.has(key)) {
        const {optional: _optional, ...requiredCol} = col;
        return {...accu, [key]: requiredCol};
      }
      return {...accu, [key]: {...col, optional: true}};
    }, {});
  }

  return columnConfig;
}

/**
 * Validate saved layer config with new data,
 * update fieldIdx based on new fields
 */
// eslint-disable-next-line complexity
export function validateLayerWithData(
  dataset: KeplerTable,
  savedLayer: ParsedLayer,
  layerClasses: VisState['layerClasses'],
  options: ValidateLayerOption = {}
): Layer | null {
  const {fields, id: dataId} = dataset;
  const {type} = savedLayer;
  const {throwOnError} = options;
  // layer doesnt have a valid type
  if (!type || !Object.prototype.hasOwnProperty.call(layerClasses, type) || !savedLayer.config) {
    if (throwOnError) {
      throw new Error(`Layer has invalid type "${type}" or config is missing`);
    }
    return null;
  }

  let newLayer = new layerClasses[type]({
    id: savedLayer.id,
    dataId,
    label: savedLayer.config.label,
    color: savedLayer.config.color,
    isVisible: savedLayer.config.isVisible,
    hidden: savedLayer.config.hidden,
    isIncludedInLegend: savedLayer.config.isIncludedInLegend,
    propertyTransitions: savedLayer.config.propertyTransitions,
    columnMode: savedLayer.config.columnMode,
    highlightColor: savedLayer.config.highlightColor
  });

  const columnConfig = _getColumnConfigForValidation(newLayer);

  if (Object.keys(columnConfig)) {
    const columns = validateSavedLayerColumns(
      fields,
      savedLayer.config.columns,
      columnConfig,
      options
    );
    if (columns) {
      if (
        type === LAYER_TYPES.contour &&
        savedLayer.config.columns?.value &&
        !columns.value?.value
      ) {
        // Retain unresolved weights so contour validation reports them instead of using density.
        columns.value = {...columns.value, value: savedLayer.config.columns.value, fieldIdx: -1};
      }
      newLayer.updateLayerConfig({
        columns: {
          ...newLayer.config.columns,
          ...columns
        }
      });
    } else if (!options.allowEmptyColumn) {
      return null;
    }
  }

  const textLabel =
    savedLayer.config.textLabel && newLayer.config.textLabel
      ? validateSavedTextLabel(fields, newLayer.config.textLabel, savedLayer.config.textLabel, {
          ...options,
          layerType: savedLayer.type
        })
      : options.keepUnlabeledAggregationTextLabel
      ? fallbackTextLabelForLoadedLayer(savedLayer.type, newLayer.config.textLabel)
      : newLayer.config.textLabel;

  // copy visConfig over to emptyLayer to make sure it has all the props
  const savedVisConfig =
    savedLayer.type === '3D'
      ? migrateLegacyScenegraphVisConfig(savedLayer.config.visConfig)
      : savedLayer.config.visConfig;
  const copiedVisConfig = newLayer.copyLayerConfig(
    newLayer.config.visConfig,
    savedVisConfig || {},
    {
      shallowCopy: ['colorRange', 'strokeColorRange']
    }
  );

  // call layer methods to validate visConfig when switching dataset
  const visConfig = newLayer.validateVisConfig
    ? newLayer.validateVisConfig(dataset, copiedVisConfig)
    : copiedVisConfig;

  const savedTooltipFields = savedLayer.config.tooltipFields;
  const tooltipFields = Array.isArray(savedTooltipFields)
    ? [...new Set(savedTooltipFields)].filter(name => fields.some(field => field.name === name))
    : undefined;

  newLayer.updateLayerConfig({
    visConfig,
    textLabel,
    ...(tooltipFields ? {tooltipFields} : {}),
    // Tile properties may be absent from dataset metadata; retain the saved name.
    ...(type === LAYER_TYPES.vectorTile &&
    'uniqueIdField' in savedLayer.config &&
    typeof savedLayer.config.uniqueIdField === 'string'
      ? {uniqueIdField: savedLayer.config.uniqueIdField}
      : {})
  });

  // visual channel field is saved to be {name, type}
  // find visual channel field by matching both name and type
  // refer to vis-state-schema.js VisualChannelSchemaV1
  newLayer = validateSavedVisualChannels(fields, newLayer, savedLayer, options);

  if (throwOnError) {
    if (!newLayer.isValidToSave()) {
      throw new Error(`Layer is not valid to save: ${newLayer.id}`);
    }
  }

  return newLayer;
}

export function mergeEditor<S extends VisState>(state: S, savedEditor: SavedEditor) {
  if (!savedEditor) {
    return state;
  }
  return {
    ...state,
    editor: {
      ...state.editor,
      features: [...state.editor.features, ...(savedEditor.features || [])],
      // if savedEditor.visible is undefined keep state.editor.visible
      visible: savedEditor.visible ?? state.editor.visible
    }
  };
}

function combineEditorConfigs(configs: SavedEditor[]): SavedEditor {
  return configs.reduce(
    (acc, nextConfig) => {
      return {
        ...acc,
        features: [...acc.features, ...(nextConfig.features || [])]
      };
    },
    {
      // start with:
      // - empty array for features accumulation
      // - and are any of the configs' visible values true?
      features: [],
      visible: configs.some(c => c?.visible)
    }
  );
}

/**
 * Validate saved layer config with new data,
 * update fieldIdx based on new fields
 */
export function mergeDatasetsByOrder(state: VisState, newDataEntries: Datasets): Datasets {
  const merged = {
    ...state.datasets,
    ...newDataEntries
  };

  if (Array.isArray(state.preserveDatasetOrder)) {
    // preserveDatasetOrder  might not include the  new datasets
    const newDatasetIds = Object.keys(merged).filter(
      id => !state.preserveDatasetOrder?.includes(id)
    );
    return [...state.preserveDatasetOrder, ...newDatasetIds].reduce(
      (accu, dataId) => ({
        ...accu,
        ...(merged[dataId] ? {[dataId]: merged[dataId]} : {})
      }),
      {}
    );
  }

  return merged;
}

/**
 * Simliar purpose to aggregation utils `getMode` function,
 * but returns the mode in the same value type without coercing to a string.
 * It ignores `undefined` or `null` values, but returns `null` if no mode could be calculated.
 */
function getValueWithHighestOccurrence<T>(arr: T[]): T | null {
  const tallys = new Map();
  arr.forEach(value => {
    if (notNullorUndefined(value)) {
      if (!tallys.has(value)) {
        tallys.set(value, 1);
      } else {
        tallys.set(value, tallys.get(value) + 1);
      }
    }
  });
  // return the value with the highest total occurrence count
  if (tallys.size === 0) {
    return null;
  }
  return [...tallys.entries()]?.reduce((acc, next) => (next[1] > acc[1] ? next : acc))[0];
}

export const VIS_STATE_MERGERS: VisStateMergers<any> = [
  {
    prop: 'additionalAttributions',
    merge: (state, credits) => ({
      ...state,
      additionalAttributions: normalizeAdditionalAttributions([
        ...(state.additionalAttributions || []),
        ...normalizeAdditionalAttributions(credits)
      ])
    })
  },
  {
    prop: 'cameraTour',
    merge: (state, tour) =>
      state.cameraTour ? state : {...state, cameraTour: normalizeCameraTour(tour)}
  },
  {
    prop: 'cameraBookmarks',
    merge: (state, bookmarks) => ({
      ...state,
      cameraBookmarks: normalizeCameraBookmarks([
        ...(state.cameraBookmarks || []),
        ...normalizeCameraBookmarks(bookmarks)
      ])
    })
  },
  {
    merge: mergeLayers,
    prop: 'layers',
    toMergeProp: 'layerToBeMerged',
    preserveOrder: 'preserveLayerOrder'
  },
  {
    merge: mergeLayerOrder,
    prop: 'layerOrder'
  },
  // Chart ownership determines how a restored numeric bar range is evaluated.
  {
    merge: mergeCharts,
    prop: 'charts',
    toMergeProp: 'chartsToBeMerged',
    replaceParentDatasetIds: replaceChartDatasetIds
  },
  {
    merge: mergeFilters,
    prop: 'filters',
    toMergeProp: 'filterToBeMerged',
    preserveOrder: 'preserveFilterOrder',
    replaceParentDatasetIds: replaceFilterDatasetIds
  },
  {
    merge: mergeEffects,
    prop: 'effects'
  },
  {
    merge: mergeAnnotations,
    prop: 'annotations',
    toMergeProp: 'annotationsToBeMerged',
    preserveOrder: 'preserveAnnotationOrder',
    replaceParentDatasetIds: replaceAnnotationDatasetIds
  },
  {
    merge: mergeInteractions,
    prop: 'interactionConfig',
    toMergeProp: 'interactionToBeMerged',
    replaceParentDatasetIds: replaceInteractionDatasetIds,
    saveUnmerged: savedUnmergedInteraction,
    combineConfigs: combineInteractionConfigs
  },
  {merge: mergeLayerBlending, prop: 'layerBlending', combineConfigs: combineLayerBlendingConfigs},
  {
    merge: mergeOverlayBlending,
    prop: 'overlayBlending',
    combineConfigs: combineOverlayBlendingConfigs
  },
  {merge: mergeSplitMaps, prop: 'splitMaps', toMergeProp: 'splitMapsToBeMerged'},
  {merge: mergeAnimationConfig, prop: 'animationConfig', combineConfigs: combineAnimationConfigs},
  {merge: mergeEditor, prop: 'editor', combineConfigs: combineEditorConfigs}
];
