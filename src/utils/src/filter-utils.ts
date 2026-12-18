// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import keyMirror from 'keymirror';
import * as arrow from 'apache-arrow';
import get from 'es-toolkit/compat/get';
import isEqual from 'es-toolkit/compat/isEqual';
import {ascending, extent} from 'd3-array';

import {booleanPointInPolygon} from '@turf/boolean-point-in-polygon';
import {point as turfPoint} from '@turf/helpers';
import {Decimal} from 'decimal.js';
import {
  ALL_FIELD_TYPES,
  DatasetType,
  FILTER_TYPES,
  ANIMATION_WINDOW,
  PLOT_TYPES,
  LAYER_TYPES,
  FILTER_VIEW_TYPES,
  GEOARROW_EXTENSIONS,
  GEOARROW_METADATA_KEY
} from '@kepler.gl/constants';
// import {VisState} from '@kepler.gl/schemas';
import * as ScaleUtils from './data-scale-utils';
import {isValidCell} from 'h3-js';

import {
  Entries,
  Field,
  ParsedFilter,
  Filter,
  FilterBase,
  PolygonFilter,
  FieldDomain,
  TimeRangeFieldDomain,
  Feature,
  FeatureValue,
  LineChart,
  RangeFilter,
  TimeRangeFilter,
  RangeFieldDomain,
  FilterDatasetOpt,
  FilterRecord,
  AnimationConfig
} from '@kepler.gl/types';

import {generateHashId, toArray, notNullorUndefined, getCentroid} from '@kepler.gl/common-utils';
import {DataContainerInterface} from './data-container-interface';
import {getApplicationConfig} from './application-config';
import {set} from './utils';
import {int64ToNumber, timeToUnixMilli, unique} from './data-utils';
import {
  mergePolygonLayerIndexes,
  updateTimeFilterPlotType,
  updateRangeFilterPlotType
} from './plot';
import {KeplerTableModel} from './types';

export const durationSecond = 1000;
export const durationMinute = durationSecond * 60;
export const durationHour = durationMinute * 60;
export const durationDay = durationHour * 24;
export const durationWeek = durationDay * 7;
export const durationYear = durationDay * 365;

// TODO isolate types - depends on @kepler.gl/schemas
type VisState = any;

export type FilterResult = {
  filteredIndexForDomain?: number[];
  filteredIndex?: number[];
};

export type FilterChanged = {
  // eslint-disable-next-line no-unused-vars
  [key in keyof FilterRecord]: {
    [key: string]:
      | 'added'
      | 'deleted'
      | 'name_changed'
      | 'value_changed'
      | 'dataId_changed'
      | 'inverted_changed';
  } | null;
};

export type dataValueAccessor = (data: {index: number}) => number | null;

export const TimestampStepMap = [
  {max: 1, step: 0.05},
  {max: 10, step: 0.1},
  {max: 100, step: 1},
  {max: 500, step: 5},
  {max: 1000, step: 10},
  {max: 5000, step: 50},
  {max: Number.POSITIVE_INFINITY, step: 1000}
];

export const FILTER_UPDATER_PROPS = keyMirror({
  dataId: null,
  name: null,
  layerId: null,
  endName: null
});

export const FILTER_COMPONENTS = {
  [FILTER_TYPES.select]: 'SingleSelectFilter',
  [FILTER_TYPES.multiSelect]: 'MultiSelectFilter',
  [FILTER_TYPES.timeRange]: 'TimeRangeFilter',
  [FILTER_TYPES.range]: 'RangeFilter',
  [FILTER_TYPES.polygon]: 'PolygonFilter'
};

export const DEFAULT_FILTER_STRUCTURE = {
  dataId: [], // [string]
  id: null,
  enabled: true,

  // time range filter specific
  fixedDomain: false,
  view: FILTER_VIEW_TYPES.side,
  isAnimating: false,
  animationWindow: ANIMATION_WINDOW.free,
  speed: 1,

  // field specific
  name: [], // string
  type: null,
  fieldIdx: [], // [integer]
  domain: null,
  value: null,

  // plot
  plotType: {
    type: PLOT_TYPES.histogram
  },
  yAxis: null,

  // mode
  gpu: false
};

export const FILTER_ID_LENGTH = 4;

export const LAYER_FILTERS = [FILTER_TYPES.polygon];

/**
 * True when a timeRange filter has an end timestamp field for the given dataset.
 * Features stay visible while the playback window overlaps [start, end].
 */
export function isTimeIntervalFilter(filter: Filter, datasetIdx = 0): boolean {
  return Boolean(
    filter?.type === FILTER_TYPES.timeRange &&
      toArray((filter as TimeRangeFilter).endName)[datasetIdx]
  );
}

/**
 * Numeric interval playback uses half-open histogram bins. GPU range filters
 * are inclusive and use Float32 precision, so exact bin membership must use
 * the CPU path while this mode is active.
 */
export function isNumericIntervalFilter(filter: Filter): boolean {
  return (
    filter?.type === FILTER_TYPES.range && filter.animationWindow === ANIMATION_WINDOW.interval
  );
}

function isFullTimeDomainValue(filter: TimeRangeFilter): boolean {
  return (
    Array.isArray(filter.value) &&
    Array.isArray(filter.domain) &&
    filter.value[0] === filter.domain[0] &&
    filter.value[1] === filter.domain[1]
  );
}

/**
 * Interval overlap: feature [start, end] intersects window [w0, w1].
 * A null/undefined end means the feature is still active (open-ended).
 * Inverted intervals (end < start) are treated as invalid and hidden.
 */
export function timeWindowOverlapsInterval(
  start: number | null | undefined,
  end: number | null | undefined,
  window: [number, number]
): boolean {
  if (!notNullorUndefined(start) || Number.isNaN(start)) {
    return false;
  }
  const featureEnd = notNullorUndefined(end) && !Number.isNaN(end) ? end : Number.POSITIVE_INFINITY;
  if (featureEnd < start) {
    return false;
  }
  return start <= window[1] && featureEnd >= window[0];
}

function omitTimeIntervalFields<T extends Filter>(filter: T): T {
  const {
    endName: _endName,
    endFieldIdx: _endFieldIdx,
    endMappedValue: _endMappedValue,
    gpuEndChannel: _gpuEndChannel,
    ...rest
  } = filter as T & {
    endName?: unknown;
    endFieldIdx?: unknown;
    endMappedValue?: unknown;
    gpuEndChannel?: unknown;
  };
  return rest as T;
}

function clearTimeFilterEndFieldAtIndex(
  filter: TimeRangeFilter,
  filterDatasetIndex: number
): TimeRangeFilter {
  const endName = [...toArray(filter.endName)];
  const endFieldIdx = [...toArray(filter.endFieldIdx)];
  const endMappedValue = [...toArray(filter.endMappedValue)];
  const gpuEndChannel: number[] = [...(filter.gpuEndChannel || [])];

  endName[filterDatasetIndex] = null;
  endFieldIdx[filterDatasetIndex] = null;
  endMappedValue[filterDatasetIndex] = null;
  gpuEndChannel[filterDatasetIndex] = undefined as unknown as number;

  const hasAnyEnd = endName.some(Boolean);
  if (!hasAnyEnd) {
    return omitTimeIntervalFields(filter);
  }

  return {
    ...filter,
    endName,
    endFieldIdx,
    endMappedValue,
    gpuEndChannel
  };
}

/**
 * Generates a filter with a dataset id as dataId
 */
export function getDefaultFilter({
  dataId,
  id
}: {
  dataId?: string | null | string[];
  id?: string;
} = {}): FilterBase<LineChart> {
  return {
    ...DEFAULT_FILTER_STRUCTURE,
    // store it as dataId and it could be one or many
    dataId: dataId ? toArray(dataId) : [],
    id: id || generateHashId(FILTER_ID_LENGTH)
  };
}

/**
 * Check if a filter is valid based on the given dataId
 * @param  filter to validate
 * @param  datasetId id to validate filter against
 * @return true if a filter is valid, false otherwise
 */
export function shouldApplyFilter(filter: Filter, datasetId: string): boolean {
  const dataIds = toArray(filter.dataId);
  const datasetIndex = dataIds.indexOf(datasetId);
  const hasSelectedField =
    filter.type === FILTER_TYPES.polygon || Boolean(toArray(filter.name)[datasetIndex]);
  return datasetIndex >= 0 && hasSelectedField && filter.value !== null;
}

/**
 * Validates and modifies polygon filter structure
 * @param dataset
 * @param filter
 * @param layers
 * @return - {filter, dataset}
 */
export function validatePolygonFilter<K extends KeplerTableModel<K, L>, L extends {id: string}>(
  dataset: K,
  filter: PolygonFilter,
  layers: L[]
): {filter: PolygonFilter | null; dataset: K} {
  const failed = {dataset, filter: null};
  const {value, layerId, type, dataId} = filter;

  if (!layerId || !isValidFilterValue(type, value)) {
    return failed;
  }

  const isValidDataset = dataId.includes(dataset.id);

  if (!isValidDataset) {
    return failed;
  }

  const layer = layers.find(l => layerId.includes(l.id));

  if (!layer) {
    return failed;
  }

  return {
    filter: {
      ...filter,
      fieldIdx: []
    },
    dataset
  };
}

/**
 * Custom filter validators
 */
const filterValidators = {
  [FILTER_TYPES.polygon]: validatePolygonFilter
};

/**
 * Default validate filter function
 * @param datasets
 * @param datasetId
 * @param filter
 * @return - {filter, dataset}
 */
export function validateFilter<K extends KeplerTableModel<K, L>, L>(
  datasets: Record<string, K>,
  datasetId: string,
  filter: ParsedFilter
): {filter: Filter | null; dataset: K} {
  const dataset = datasets[datasetId];
  // match filter.dataId
  const failed = {dataset, filter: null};
  const filterDataId = toArray(filter.dataId);

  const filterDatasetIndex = filterDataId.indexOf(dataset.id);
  if (filterDatasetIndex < 0 || !toArray(filter.name)[filterDatasetIndex]) {
    // the current filter is not mapped against the current dataset
    return failed;
  }

  const initializeFilter: Filter = {
    ...getDefaultFilter({dataId: filter.dataId}),
    ...filter,
    dataId: filterDataId,
    name: toArray(filter.name)
  };

  const fieldName = initializeFilter.name[filterDatasetIndex];
  let {filter: updatedFilter, dataset: updatedDataset} = applyFilterFieldName(
    initializeFilter,
    datasets,
    datasetId,
    fieldName,
    filterDatasetIndex,
    {mergeDomain: true}
  );

  if (!updatedFilter) {
    return failed;
  }

  const endName = toArray((filter as TimeRangeFilter).endName)[filterDatasetIndex];
  if (updatedFilter.type === FILTER_TYPES.timeRange && endName) {
    const appliedEnd = applyTimeFilterEndFieldName(
      updatedFilter,
      {
        ...datasets,
        [datasetId]: updatedDataset
      },
      datasetId,
      endName,
      filterDatasetIndex
    );
    if (appliedEnd.filter) {
      updatedFilter = appliedEnd.filter;
      updatedDataset = appliedEnd.dataset;
    } else {
      updatedFilter = clearTimeFilterEndFieldAtIndex(
        updatedFilter as TimeRangeFilter,
        filterDatasetIndex
      );
    }
  }

  // don't adjust value yet before all datasets are loaded
  updatedFilter.view = filter.view ?? updatedFilter.view;

  if (updatedFilter.value === null) {
    // cannot adjust saved value to filter
    return failed;
  }

  return {
    filter: validateFilterYAxis(updatedFilter, updatedDataset),
    dataset: updatedDataset
  };
}

const SECONDS_PER_DAY = 86400;

/**
 * Arrow TimeSecond columns used to be read as epoch milliseconds, so time
 * filters saved on them hold seconds since midnight: 12:00 was saved as 43200.
 * They now read as milliseconds since midnight. Scale saved bounds by 1000 when
 * both are within a day in seconds and the scaled range overlaps the domain.
 * Bounds within the domain still count: data near midnight puts small values
 * there. A millisecond filter spanning only 00:00:00-00:01:26.4 is ambiguous
 * and is scaled too.
 * @param value The saved filter value.
 * @param filter The validated filter.
 * @param domain The filter domain the value will be adjusted to.
 * @param dataset The filter's only dataset.
 */
function convertLegacyArrowTimeSecondFilterValue<K extends KeplerTableModel<K, L>, L>(
  value: Filter['value'],
  filter: Filter,
  domain: unknown,
  dataset: K | undefined
): Filter['value'] {
  // A synced filter's domain also spans other datasets' fields.
  if (
    filter.type !== FILTER_TYPES.timeRange ||
    filter.fieldIdx.length !== 1 ||
    !dataset ||
    !Array.isArray(value) ||
    value.length !== 2 ||
    !Array.isArray(domain)
  ) {
    return value;
  }
  const column = dataset.dataContainer.getColumn?.(filter.fieldIdx[0]) as
    | {type?: unknown}
    | undefined;
  // Match by type id: the column may come from a separate Arrow module instance.
  const type = column?.type as arrow.DataType | undefined;
  if (
    !type ||
    typeof type !== 'object' ||
    !arrow.DataType.isTime(type) ||
    type.unit !== arrow.TimeUnit.SECOND
  ) {
    return value;
  }
  const isLegacy =
    value.every(d => Number.isFinite(d) && d >= 0 && d <= SECONDS_PER_DAY) &&
    value[0] * 1000 <= domain[1] &&
    value[1] * 1000 >= domain[0];
  return isLegacy ? [value[0] * 1000, value[1] * 1000] : value;
}

/**
 * Validate saved filter config with new data
 *
 * @param datasets
 * @param datasetId
 * @param filter - filter to be validate
 * @param layers - layers
 * @return validated filter
 */
export function validateFilterWithData<K extends KeplerTableModel<K, L>, L>(
  datasets: Record<string, K>,
  datasetId: string,
  filter: ParsedFilter,
  layers: L[]
): {filter: Filter; dataset: K} {
  const validated =
    filter.type && Object.prototype.hasOwnProperty.call(filterValidators, filter.type)
      ? filterValidators[filter.type](datasets[datasetId], filter, layers)
      : validateFilter(datasets, datasetId, filter);

  if (validated.filter?.inverted && validated.dataset.disableDataOperation) {
    return {
      ...validated,
      filter: {
        ...validated.filter,
        inverted: false,
        ...(filterTypeUsesGpu(validated.filter.type) ? {gpu: true} : {})
      }
    };
  }

  return validated;
}

/**
 * Validate YAxis
 * @param filter
 * @param dataset
 * @return {*}
 */
function validateFilterYAxis(filter, dataset) {
  // TODO: validate yAxis against other datasets

  const {fields} = dataset;
  const {yAxis} = filter;
  // TODO: validate yAxis against other datasets
  if (yAxis) {
    const matchedAxis = fields.find(({name, type}) => name === yAxis.name && type === yAxis.type);

    filter = matchedAxis
      ? {
          ...filter,
          yAxis: matchedAxis
        }
      : filter;
  }

  return filter;
}

/**
 * Get default filter prop based on field type
 *
 * @param field
 * @param fieldDomain
 * @returns default filter
 */
export function getFilterProps(
  field: Field,
  fieldDomain: FieldDomain
): Partial<Filter> & {fieldType: string} {
  const filterProps = {
    ...fieldDomain,
    fieldType: field.type,
    view: FILTER_VIEW_TYPES.side
  };

  switch (field.type) {
    case ALL_FIELD_TYPES.real:
    case ALL_FIELD_TYPES.integer:
      return {
        ...filterProps,
        value: fieldDomain.domain,
        type: FILTER_TYPES.range,
        // @ts-expect-error
        typeOptions: [FILTER_TYPES.range],
        gpu: true
      };

    case ALL_FIELD_TYPES.boolean:
      // @ts-expect-error
      return {
        ...filterProps,
        type: FILTER_TYPES.select,
        value: true,
        gpu: false
      };

    case ALL_FIELD_TYPES.string:
    case ALL_FIELD_TYPES.h3:
    case ALL_FIELD_TYPES.date:
      // @ts-expect-error
      return {
        ...filterProps,
        type: FILTER_TYPES.multiSelect,
        value: [],
        gpu: false
      };

    case ALL_FIELD_TYPES.timestamp:
      // @ts-expect-error
      return {
        ...filterProps,
        type: FILTER_TYPES.timeRange,
        view: FILTER_VIEW_TYPES.enlarged,
        fixedDomain: true,
        value: filterProps.domain,
        gpu: true,
        plotType: {}
      };

    default:
      // @ts-expect-error
      return {};
  }
}

/**
 * Returns whether two field types can share the same filter value and domain.
 */
export function areFilterFieldTypesCompatible(
  fieldType?: string | null,
  candidateFieldType?: string | null
): boolean {
  if (!fieldType || !candidateFieldType) {
    return false;
  }

  if (fieldType === candidateFieldType) {
    return true;
  }

  const numericFieldTypes: string[] = [ALL_FIELD_TYPES.integer, ALL_FIELD_TYPES.real];
  return numericFieldTypes.includes(fieldType) && numericFieldTypes.includes(candidateFieldType);
}

function hasFiniteLngLat(pos: unknown): pos is number[] {
  if (pos == null || !(Array.isArray(pos) || ArrayBuffer.isView(pos))) {
    return false;
  }
  const values = pos as ArrayLike<unknown>;
  // Do not coerce with Number(): Number(null/''/false) is 0 and would pass.
  return (
    values.length >= 2 &&
    typeof values[0] === 'number' &&
    Number.isFinite(values[0]) &&
    typeof values[1] === 'number' &&
    Number.isFinite(values[1])
  );
}

export const getPolygonFilterFunctor = (layer, filter, dataContainer) => {
  if (
    (layer.type === LAYER_TYPES.flow || getApplicationConfig().enablePolygonFilteredLayerDomains) &&
    layer.hasAllColumns?.() === false
  ) {
    return () => false;
  }
  const getPosition = layer.getPositionAccessor(dataContainer);

  switch (layer.type) {
    case LAYER_TYPES.point:
    case LAYER_TYPES.donut:
    case LAYER_TYPES.icon:
    case LAYER_TYPES.voronoi:
      if (
        layer.config?.columnMode === 'geoarrow' &&
        dataContainer
          .getField?.(layer.config.columns.geoarrow.fieldIdx)
          ?.metadata?.get(GEOARROW_METADATA_KEY) === GEOARROW_EXTENSIONS.MULTIPOINT
      ) {
        return data => {
          const points = dataContainer.valueAt(data.index, layer.config.columns.geoarrow.fieldIdx);
          // Match GeoJSON MultiPoint semantics: any valid point retains the whole feature.
          for (const point of points ?? []) {
            const coord =
              typeof point?.get === 'function'
                ? [point.get(0), point.get(1)]
                : [point?.x, point?.y];
            if (hasFiniteLngLat(coord) && isInPolygon(coord, filter.value)) return true;
          }
          return false;
        };
      }
      if (layer.config?.columnMode === 'geojson' && layer.dataToFeature?.length) {
        return data => {
          const coordinates = layer.dataToFeature[data.index];
          if (!coordinates) return false;
          if (Array.isArray(coordinates[0])) {
            return (coordinates as number[][]).some(
              coord => hasFiniteLngLat(coord) && isInPolygon(coord, filter.value)
            );
          }
          return hasFiniteLngLat(coordinates) && isInPolygon(coordinates, filter.value);
        };
      }
      return data => {
        const pos = getPosition(data);
        return hasFiniteLngLat(pos) && isInPolygon(pos, filter.value);
      };
    case LAYER_TYPES.grid:
    case LAYER_TYPES.hexagon:
    case LAYER_TYPES.cluster:
      // Aggregation layers store parsed GeoJSON Features (not coordinate arrays)
      // in dataToFeature, but precompute per-row centroids for both column modes.
      if (layer.centroids?.length) {
        return data => {
          const centroid = layer.centroids[data.index];
          return centroid && isInPolygon(centroid, filter.value);
        };
      }
      return data => {
        const pos = getPosition(data);
        return hasFiniteLngLat(pos) && isInPolygon(pos, filter.value);
      };
    case LAYER_TYPES.flow:
    case LAYER_TYPES.arc:
    case LAYER_TYPES.line:
      if (layer.config?.columnMode === 'neighbors') {
        // Neighbor links are expanded from retained source rows, like other row filters.
        // Their position accessor returns only the source, not a second endpoint.
        return data => {
          const pos = getPosition(data);
          return hasFiniteLngLat(pos) && isInPolygon(pos, filter.value);
        };
      }
      return data => {
        const pos = getPosition(data);
        return (
          hasFiniteLngLat(pos) &&
          hasFiniteLngLat([pos[3], pos[4]]) &&
          [
            [pos[0], pos[1]],
            [pos[3], pos[4]]
          ].every(point => isInPolygon(point, filter.value))
        );
      };
    case LAYER_TYPES.hexagonId:
      if (layer.dataToFeature && layer.dataToFeature.centroids) {
        return data => {
          // null or getCentroid({id})
          const centroid = layer.dataToFeature.centroids[data.index];
          return centroid && isInPolygon(centroid, filter.value);
        };
      }
      return data => {
        const id = getPosition(data);
        if (!isValidCell(id)) {
          return false;
        }
        const pos = getCentroid({id});
        return hasFiniteLngLat(pos) && isInPolygon(pos, filter.value);
      };
    case LAYER_TYPES.geojson:
      return data => {
        return layer.isInPolygon(data, data.index, filter.value);
      };
    case LAYER_TYPES.s2:
    case LAYER_TYPES.a5:
    case LAYER_TYPES.geohash:
      return layer.hasAllColumns?.() === false
        ? () => false
        : data => layer.isInPolygon(dataContainer, data.index, filter.value);
    case LAYER_TYPES['3D']:
      if (layer.hasAllColumns?.() === false) {
        return () => false;
      }
      return data => {
        const position =
          layer.config.columnMode === 'geojson' ? layer.centroids[data.index] : getPosition(data);
        return (
          hasFiniteLngLat(position) &&
          position.every(Number.isFinite) &&
          isInPolygon(position, filter.value)
        );
      };
    case LAYER_TYPES.flowField:
    case LAYER_TYPES.heatmap:
    case LAYER_TYPES.contour:
      if (layer.centroids?.length) {
        return data => {
          const centroid = layer.centroids[data.index];
          return centroid && isInPolygon(centroid, filter.value);
        };
      }
      return data => {
        const pos = getPosition(data);
        return hasFiniteLngLat(pos) && isInPolygon(pos, filter.value);
      };
    default:
      return () => true;
  }
};

/**
 * Compute the polygon-filtered indexes for each layer on a dataset. Keeping this
 * independent of KeplerTable lets filter plots work with custom table classes.
 */
export function computePolygonFilteredIndexByLayer(
  filters: Filter[],
  layers: any[],
  dataId: string,
  dataContainer: DataContainerInterface,
  baseFilteredIndex: number[]
): Record<string, number[]> {
  const polygonFilters = filters.filter(
    filter =>
      filter.type === FILTER_TYPES.polygon &&
      filter.dataId.includes(dataId) &&
      filter.enabled !== false &&
      isValidFilterValue(filter.type, filter.value)
  );

  if (!polygonFilters.length) {
    return {};
  }

  const result: Record<string, number[]> = {};
  for (const layer of layers.filter(candidate => candidate.config?.dataId === dataId)) {
    const matchesPolygon = matchLayerPolygons(layer, polygonFilters, dataContainer);
    if (!matchesPolygon) {
      continue;
    }
    const filterContext = {index: -1};

    result[layer.id] = baseFilteredIndex.filter(index => {
      filterContext.index = index;
      return matchesPolygon(filterContext);
    });
  }

  return result;
}

/** @internal Build the combined predicate from this dataset's polygon filters. */
export function getLayerPolygonFilter(
  layer: {id: string},
  filters: Filter[],
  dataContainer: DataContainerInterface
): filterFunction | undefined {
  const polygons = filters.filter(
    filter => filter.type === FILTER_TYPES.polygon && filter.enabled !== false
  );
  return matchLayerPolygons(layer, polygons, dataContainer);
}

function matchLayerPolygons(
  layer: {id: string},
  polygons: Filter[],
  dataContainer: DataContainerInterface
): filterFunction | undefined {
  const predicates = polygons
    .filter(filter => filter.layerId && filter.layerId.includes(layer.id))
    .map(filter => {
      const matches = getPolygonFilterFunctor(layer, filter, dataContainer);
      return filter.inverted ? (row: {index: number}) => !matches(row) : matches;
    });
  return predicates.length ? row => predicates.every(matches => matches(row)) : undefined;
}

/**
 * Check if a GeoJSON feature filter can be applied to a layer
 */
export function canApplyFeatureFilter(feature: Feature | null): boolean {
  return Boolean(feature?.geometry && ['Polygon', 'MultiPolygon'].includes(feature.geometry.type));
}

/**
 * @param param An object that represents a row record.
 * @param param.index Index of the row in data container.
 * @returns Returns true to keep the element, or false otherwise.
 */
type filterFunction = (data: {index: number}) => boolean;

/**
 * @param field dataset Field
 * @param dataId Dataset id
 * @param filter Filter object
 * @param layers list of layers to filter upon
 * @param dataContainer Data container
 * @return filterFunction
 */
/* eslint-disable complexity */
export function getFilterFunction<L extends {config: {dataId: string | null}; id: string}>(
  field: Field | null,
  dataId: string,
  filter: Filter,
  layers: L[],
  dataContainer: DataContainerInterface
): filterFunction {
  // field could be null in polygon filter
  const valueAccessor = field ? field.valueAccessor : () => null;
  const defaultFunc = () => true;

  if (filter.enabled === false) {
    return defaultFunc;
  }

  const matches = getFilterPredicate(field, dataId, filter, layers, dataContainer, valueAccessor);
  if (!matches) {
    return defaultFunc;
  }
  // Filter out: hide rows the predicate would have kept.
  return filter.inverted ? data => !matches(data) : matches;
}

function getFilterPredicate<L extends {config: {dataId: string | null}; id: string}>(
  field: Field | null,
  dataId: string,
  filter: Filter,
  layers: L[],
  dataContainer: DataContainerInterface,
  valueAccessor: (data: {index: number}) => any
): filterFunction | null {
  switch (filter.type) {
    case FILTER_TYPES.range:
      return data => isInRange(int64ToNumber(valueAccessor(data)), filter.value);
    case FILTER_TYPES.multiSelect:
      return data => filter.value.includes(valueAccessor(data));
    case FILTER_TYPES.select:
      return data => valueAccessor(data) === filter.value;
    case FILTER_TYPES.timeRange: {
      if (!field) {
        return null;
      }
      const mappedValue = get(field, ['filterProps', 'mappedValue']);
      const accessor = Array.isArray(mappedValue)
        ? data => mappedValue[data.index]
        : data => timeToUnixMilli(valueAccessor(data), field.format);

      const datasetIdx = toArray(filter.dataId).indexOf(dataId);
      const endMapped = (filter as TimeRangeFilter).endMappedValue?.[datasetIdx];
      if (isTimeIntervalFilter(filter, datasetIdx) && Array.isArray(endMapped)) {
        return data =>
          timeWindowOverlapsInterval(accessor(data), endMapped[data.index], filter.value);
      }

      return data => isInRange(accessor(data), filter.value);
    }
    case FILTER_TYPES.polygon: {
      if (!layers || !layers.length || !filter.layerId) {
        return null;
      }
      const layerFilterFunctions = filter.layerId
        .map(id => layers.find(l => l.id === id))
        .filter(l => l && l.config.dataId === dataId)
        .map(layer => getPolygonFilterFunctor(layer, filter, dataContainer));

      return data => layerFilterFunctions.every(filterFunc => filterFunc(data));
    }
    default:
      return null;
  }
}

/**
 * Range and time filters normally run on the GPU, which can only keep values
 * inside a range. An inverted filter has to run on the CPU instead.
 */
export function filterTypeUsesGpu(type: Filter['type']): boolean {
  return type === FILTER_TYPES.range || type === FILTER_TYPES.timeRange;
}

export function disableGpuIfInverted<T extends Filter>(filter: T): T {
  if (!filter?.inverted || (!filter.gpu && !filter.gpuChannel && !filter.gpuEndChannel)) {
    return filter;
  }
  const {gpuChannel: _gpuChannel, gpuEndChannel: _gpuEndChannel, ...rest} = filter;
  return {...rest, gpu: false} as T;
}

export function updateFilterDataId(dataId: string | string[]): FilterBase<LineChart> {
  return getDefaultFilter({dataId});
}

export function filterDataByFilterTypes(
  {
    dynamicDomainFilters,
    cpuFilters,
    filterFuncs
  }: {
    dynamicDomainFilters: Filter[] | null;
    cpuFilters: Filter[] | null;
    filterFuncs: {
      [key: string]: filterFunction;
    };
  },
  dataContainer: DataContainerInterface
): FilterResult {
  const filteredIndexForDomain: number[] = [];
  const filteredIndex: number[] = [];

  const filterContext = {index: -1, dataContainer};
  const filterFuncCaller = (filter: Filter) => filterFuncs[filter.id](filterContext);

  const numRows = dataContainer.numRows();
  for (let i = 0; i < numRows; ++i) {
    filterContext.index = i;

    const matchForDomain = dynamicDomainFilters && dynamicDomainFilters.every(filterFuncCaller);
    if (matchForDomain) {
      filteredIndexForDomain.push(filterContext.index);
    }

    const matchForRender = cpuFilters && cpuFilters.every(filterFuncCaller);
    if (matchForRender) {
      filteredIndex.push(filterContext.index);
    }
  }

  return {
    ...(dynamicDomainFilters ? {filteredIndexForDomain} : {}),
    ...(cpuFilters ? {filteredIndex} : {})
  };
}

/**
 * Histogram bins must not include the filter being plotted. GPU filters are
 * already absent from filteredIndex. An inverted filter is on the CPU, so
 * rebuild the index from the other CPU filters.
 */
export function getPlotBaseIndexByDataId(
  datasets: {[id: string]: any},
  filter: Filter,
  layers: any[] = []
): Record<string, number[]> | undefined {
  if (!filter?.id) {
    return undefined;
  }

  const result: Record<string, number[]> = {};
  toArray(filter.dataId).forEach(dataId => {
    const dataset = datasets[dataId];
    const base = dataset ? plotBaseIndexExcludingFilter(dataset, filter) : undefined;
    if (base) {
      const filteredIndexByLayer = computePolygonFilteredIndexByLayer(
        dataset.filterRecord?.fixedDomain || [],
        layers,
        dataset.id,
        dataset.dataContainer,
        base
      );
      result[dataId] = mergePolygonLayerIndexes(base, filteredIndexByLayer);
    }
  });

  return Object.keys(result).length ? result : undefined;
}

function plotBaseIndexExcludingFilter(dataset: any, filter: Filter): number[] | undefined {
  const cpuFilters = dataset.filterRecord?.cpu;
  if (!cpuFilters?.some(f => f.id === filter.id)) {
    return undefined;
  }

  const others = cpuFilters.filter(f => f.id !== filter.id);
  if (!others.length) {
    return dataset.allIndexes || dataset.filteredIndex || [];
  }

  const filterFuncs = others.reduce((acc: {[id: string]: filterFunction}, f) => {
    const datasetIndex = toArray(f.dataId).indexOf(dataset.id);
    const fieldIdx = toArray(f.fieldIdx)[datasetIndex];
    const field = notNullorUndefined(fieldIdx) ? dataset.fields[fieldIdx] : null;
    acc[f.id] = getFilterFunction(field, dataset.id, f, [], dataset.dataContainer);
    return acc;
  }, {});

  return filterDataByFilterTypes(
    {dynamicDomainFilters: null, cpuFilters: others, filterFuncs},
    dataset.dataContainer
  ).filteredIndex;
}

/**
 * Get a record of filters based on domain type and gpu / cpu
 */
export function getFilterRecord(
  dataId: string,
  filters: Filter[],
  opt: FilterDatasetOpt = {}
): FilterRecord {
  const filterRecord: FilterRecord = {
    dynamicDomain: [],
    fixedDomain: [],
    cpu: [],
    gpu: []
  };

  filters.forEach(f => {
    if (isValidFilterValue(f.type, f.value) && toArray(f.dataId).includes(dataId)) {
      // Polygon filters are layer-specific and handled per-layer, not at the dataset level
      if (f.type === FILTER_TYPES.polygon) {
        filterRecord.fixedDomain.push(f);
        return;
      }

      (f.fixedDomain || opt.ignoreDomain
        ? filterRecord.fixedDomain
        : filterRecord.dynamicDomain
      ).push(f);

      (f.gpu && !opt.cpuOnly && !isNumericIntervalFilter(f)
        ? filterRecord.gpu
        : filterRecord.cpu
      ).push(f);
    }
  });

  return filterRecord;
}

/**
 * Compare filter records to get what has changed
 */
export function diffFilters(
  filterRecord: FilterRecord,
  oldFilterRecord: FilterRecord | Record<string, never> = {}
): FilterChanged {
  let filterChanged: Partial<FilterChanged> = {};

  (Object.entries(filterRecord) as Entries<FilterRecord>).forEach(([record, items]) => {
    items.forEach(filter => {
      const oldFilter: Filter | undefined = (oldFilterRecord[record] || []).find(
        (f: Filter) => f.id === filter.id
      );

      if (!oldFilter) {
        // added
        filterChanged = set([record, filter.id], 'added', filterChanged);
      } else {
        // check  what has changed
        ['name', 'endName', 'value', 'dataId', 'inverted', 'enabled'].forEach(prop => {
          if (filter[prop] !== oldFilter[prop]) {
            filterChanged = set([record, filter.id], `${prop}_changed`, filterChanged);
          }
        });
      }
    });

    (oldFilterRecord[record] || []).forEach((oldFilter: Filter) => {
      // deleted
      if (!items.find(f => f.id === oldFilter.id)) {
        filterChanged = set([record, oldFilter.id], 'deleted', filterChanged);
      }
    });
  });

  return {...{dynamicDomain: null, fixedDomain: null, cpu: null, gpu: null}, ...filterChanged};
}

/**
 * Adjust a saved filter value to the current domain. Preserve explicit boolean
 * predicates even when their value is absent from the domain, so restoring or
 * updating a dataset does not select the opposite rows.
 *
 * @returns value - adjusted value to match filter or null to remove filter
 */
// eslint-disable-next-line complexity
export function adjustValueToFilterDomain(value: Filter['value'], {domain, type}) {
  if (!type) {
    return false;
  }
  // if the current filter is a polygon it will not have any domain
  // all other filter types require domain
  if (type !== FILTER_TYPES.polygon && !domain) {
    return false;
  }

  switch (type) {
    case FILTER_TYPES.range:
    case FILTER_TYPES.timeRange:
      if (!Array.isArray(value) || value.length !== 2) {
        return domain.map(d => d);
      }

      return value.map((d, i) => (notNullorUndefined(d) && isInRange(d, domain) ? d : domain[i]));

    case FILTER_TYPES.multiSelect: {
      if (!Array.isArray(value)) {
        return [];
      }
      const filteredValue = value.filter(d => domain.includes(d));
      // An empty selection disables filtering. Keep an unmatched predicate instead
      // of turning a saved selection into an unfiltered dataset.
      return filteredValue.length ? filteredValue : value.slice();
    }
    case FILTER_TYPES.select:
      return typeof value === 'boolean' || domain.includes(value) ? value : true;
    case FILTER_TYPES.polygon:
      return value;

    default:
      return null;
  }
}

/**
 * Calculate numeric domain and suitable step
 */
export function getNumericFieldDomain(
  dataContainer: DataContainerInterface,
  valueAccessor: dataValueAccessor
): RangeFieldDomain {
  let domain: [number, number] = [0, 1];
  let step = 0.1;

  const mappedValue = dataContainer.mapIndex(d => int64ToNumber(valueAccessor(d)));

  if (dataContainer.numRows() > 0) {
    domain = ScaleUtils.getLinearDomain(mappedValue);
    const diff = domain[1] - domain[0];

    // in case equal domain, [96, 96], which will break quantize scale
    if (!diff) {
      domain[1] = domain[0] + 1;
    }

    step = getNumericStepSize(diff) || step;
    domain[0] = formatNumberByStep(domain[0], step, 'floor');
    domain[1] = formatNumberByStep(domain[1], step, 'ceil');
  }

  return {domain, step};
}

/**
 * Calculate step size for range and timerange filter
 */
export function getNumericStepSize(diff: number): number {
  diff = Math.abs(diff);

  if (diff > 100) {
    return 1;
  } else if (diff > 3) {
    return 0.01;
  } else if (diff > 1) {
    return 0.001;
  }
  // Try to get at least 1000 steps - and keep the step size below that of
  // the (diff > 1) case.
  const x = diff / 1000;
  // Find the exponent and truncate to 10 to the power of that exponent

  const exponentialForm = x.toExponential();
  const exponent = parseFloat(exponentialForm.split('e')[1]);

  // Getting ready for node 12
  // this is why we need decimal.js
  // Math.pow(10, -5) = 0.000009999999999999999
  // the above result shows in browser and node 10
  // node 12 behaves correctly
  return new Decimal(10).pow(exponent).toNumber();
}

/**
 * Calculate timestamp domain and suitable step
 */
export function getTimestampFieldDomain(
  dataContainer: DataContainerInterface,
  valueAccessor: dataValueAccessor
): TimeRangeFieldDomain {
  // to avoid converting string format time to epoch
  // every time we compare we store a value mapped to int in filter domain
  const mappedValue = dataContainer.mapIndex(valueAccessor);

  const domain = ScaleUtils.getLinearDomain(mappedValue);
  const defaultTimeFormat = getTimeWidgetTitleFormatter(domain);

  let step = 0.01;

  const diff = domain[1] - domain[0];
  // in case equal timestamp add 1 second padding to prevent break
  if (!diff) {
    domain[1] = domain[0] + 1000;
  }
  const entry = TimestampStepMap.find(f => f.max >= diff);
  if (entry) {
    step = entry.step;
  }

  return {
    domain,
    step,
    mappedValue,
    defaultTimeFormat
  };
}

/**
 * round number based on step
 *
 * @param {Number} val
 * @param {Number} step
 * @param {string} bound
 * @returns {Number} rounded number
 */
export function formatNumberByStep(val: number, step: number, bound: 'floor' | 'ceil'): number {
  if (!Number.isFinite(val) || !(step > 0)) {
    return val;
  }
  // Round in decimal: with binary floats, 0.07 * 100 is 7.000000000000001 and
  // 1 / 0.00001 is 99999.99999999999, which moves a bound that is already on a step
  return new Decimal(val)
    .toNearest(step, bound === 'floor' ? Decimal.ROUND_FLOOR : Decimal.ROUND_CEIL)
    .toNumber();
}

export function isInRange(val: any, domain: number[]): boolean {
  if (!Array.isArray(domain)) {
    return false;
  }

  if (Array.isArray(val)) {
    return (
      val.length >= 2 &&
      Number.isFinite(val[0]) &&
      Number.isFinite(val[1]) &&
      domain[0] <= val[0] &&
      val[1] <= domain[1]
    );
  }

  return Number.isFinite(val) && val >= domain[0] && val <= domain[1];
}

/**
 * Determines whether a point is inside or on the boundary of the provided polygon
 *
 * @param point as input search [lng, lat]
 * @param polygon Points must be within these (Multi)Polygon(s)
 * @return {boolean}
 */
export function isInPolygon(point: number[], polygon: any): boolean {
  // turfPoint requires a plain array; Arrow accessors can return typed arrays
  const lngLat = Array.isArray(point) ? point : [Number(point[0]), Number(point[1])];
  return booleanPointInPolygon(turfPoint(lngLat), polygon, {ignoreBoundary: false});
}
export function getTimeWidgetTitleFormatter(domain: [number, number]): string | null {
  if (!isValidTimeDomain(domain)) {
    return null;
  }

  const diff = domain[1] - domain[0];

  // Local aware formats
  // https://momentjs.com/docs/#/parsing/string-format
  return diff > durationYear ? 'L' : diff > durationDay ? 'L LT' : 'L LTS';
}

/**
 * Sanity check on filters to prepare for save
 * @type {typeof import('./filter-utils').isFilterValidToSave}
 */
export function isFilterValidToSave(filter: any): boolean {
  return (
    filter?.type && Array.isArray(filter?.name) && (filter?.name.length || filter?.layerId.length)
  );
}

/**
 * Sanity check on filters to prepare for save
 * @type {typeof import('./filter-utils').isValidFilterValue}
 */
/* eslint-disable complexity */
export function isValidFilterValue(type: string | null, value: any): boolean {
  if (!type) {
    return false;
  }
  switch (type) {
    case FILTER_TYPES.select:
      return value === true || value === false;

    case FILTER_TYPES.range:
    case FILTER_TYPES.timeRange:
      return Array.isArray(value) && value.every(v => v !== null && !isNaN(v));

    case FILTER_TYPES.multiSelect:
      return Array.isArray(value) && Boolean(value.length);

    case FILTER_TYPES.input:
      return Boolean(value.length);

    case FILTER_TYPES.polygon: {
      const coordinates = get(value, ['geometry', 'coordinates']);
      return Boolean(value && value.id && coordinates);
    }
    default:
      return true;
  }
}

export function getColumnFilterProps<K extends KeplerTableModel<K, L>, L>(
  filter: Filter,
  dataset: K
): {lineChart: LineChart; yAxs: Field} | Record<string, any> {
  if (filter.plotType?.type === PLOT_TYPES.histogram || !filter.yAxis) {
    // histogram should be calculated when create filter
    return {};
  }

  const {mappedValue = []} = filter;
  const {yAxis} = filter;
  const fieldIdx = dataset.getColumnFieldIdx(yAxis.name);
  if (fieldIdx < 0) {
    // Console.warn(`yAxis ${yAxis.name} does not exist in dataset`);
    return {lineChart: {}, yAxis};
  }

  const yAccessor = dataset.fields[fieldIdx].valueAccessor;
  const series = dataset.dataContainer
    .map(
      (_row, rowIndex) => ({
        x: mappedValue[rowIndex],
        y: yAccessor({index: rowIndex})
      }),
      true
    )
    .filter(({x, y}) => Number.isFinite(x) && Number.isFinite(y))
    .sort((a, b) => ascending(a.x, b.x));

  const yDomain = extent(series, d => d.y) as [number, number];
  const xDomain = [series[0].x, series[series.length - 1].x] as [number, number];

  return {lineChart: {series, yDomain, xDomain}, yAxis};
}

export function updateFilterPlot<K extends KeplerTableModel<K, any>>(
  datasets: {[id: string]: K},
  filter: Filter,
  dataId: string | undefined = undefined,
  layers: any[] = []
) {
  if (dataId) {
    filter = removeFilterPlot(filter, dataId);
  }

  const plotBaseIndexByDataId = getPlotBaseIndexByDataId(datasets, filter, layers);

  if (filter.type === FILTER_TYPES.timeRange) {
    return updateTimeFilterPlotType(
      filter as TimeRangeFilter,
      filter.plotType,
      datasets,
      dataId,
      plotBaseIndexByDataId
    );
  } else if (filter.type === FILTER_TYPES.range) {
    return updateRangeFilterPlotType(
      filter as RangeFilter,
      filter.plotType,
      datasets,
      dataId,
      plotBaseIndexByDataId
    );
  }
  return filter;
}

/**
 *
 * @param datasetIds list of dataset ids to be filtered
 * @param datasets all datasets
 * @param filters all filters to be applied to datasets
 * @return datasets - new updated datasets
 */
export function applyFiltersToDatasets<
  K extends KeplerTableModel<K, L>,
  L extends {config: {dataId: string | null}}
>(
  datasetIds: string[],
  datasets: {[id: string]: K},
  filters: Filter[],
  layers?: L[]
): {[id: string]: K} {
  const dataIds = toArray(datasetIds);
  return dataIds.reduce((acc, dataId) => {
    const layersToFilter = (layers || []).filter(l => l.config.dataId === dataId);
    const appliedFilters = filters.filter(d => shouldApplyFilter(d, dataId));
    const table = datasets[dataId];

    return {
      ...acc,
      [dataId]: table.filterTable(appliedFilters, layersToFilter, {})
    };
  }, datasets);
}

/**
 * Applies a new field name value to filter and update both filter and dataset
 * @param filter - to be applied the new field name on
 * @param datasets - All datasets
 * @param datasetId - Id of the dataset the field belongs to
 * @param fieldName - field.name
 * @param filterDatasetIndex - field.name
 * @param option
 * @return - {filter, datasets}
 */
export function applyFilterFieldName<K extends KeplerTableModel<K, L>, L>(
  filter: Filter,
  datasets: Record<string, K>,
  datasetId: string,
  fieldName: string,
  filterDatasetIndex = 0,
  option?: {mergeDomain: boolean}
): {
  filter: Filter | null;
  dataset: K;
} {
  // using filterDatasetIndex we can filter only the specified dataset
  const mergeDomain =
    option && Object.prototype.hasOwnProperty.call(option, 'mergeDomain')
      ? option.mergeDomain
      : false;

  const dataset = datasets[datasetId];
  const fieldIndex = dataset?.getColumnFieldIdx(fieldName);
  // if no field with same name is found, move to the next datasets
  if (!dataset || fieldIndex === -1) {
    // throw new Error(`fieldIndex not found. Dataset must contain a property with name: ${fieldName}`);
    return {filter: null, dataset};
  }

  // TODO: validate field type
  const filterProps = dataset.getColumnFilterProps(fieldName);

  let newFilter = {
    ...filter,
    ...filterProps,
    ...(filterDatasetIndex > 0 && filter.fieldType ? {fieldType: filter.fieldType} : {}),
    name: Object.assign([...toArray(filter.name)], {[filterDatasetIndex]: fieldName}),
    fieldIdx: Object.assign([...toArray(filter.fieldIdx)], {
      [filterDatasetIndex]: fieldIndex
    }),
    // Make sure plotType is not overwritten by the default empty plotType
    ...(filter.plotType ? {plotType: filter.plotType} : {})
  };

  if (
    filter.type === newFilter.type &&
    (filter.type === FILTER_TYPES.range || filter.type === FILTER_TYPES.multiSelect)
  ) {
    newFilter = {...newFilter, view: filter.view};
  }

  if (filter.type === FILTER_TYPES.timeRange && newFilter.type === FILTER_TYPES.range) {
    const {
      timeBins: _timeBins,
      timezone: _timezone,
      timeFormat: _timeFormat,
      defaultTimeFormat: _defaultTimeFormat,
      syncedWithLayerTimeline: _syncedWithLayerTimeline,
      syncTimelineMode: _syncTimelineMode,
      ...numericFilter
    } = newFilter as TimeRangeFilter;
    const {
      interval: _interval,
      defaultTimeFormat: _plotTimeFormat,
      ...numericPlotType
    } = numericFilter.plotType || {};
    newFilter = {
      ...numericFilter,
      isAnimating: false,
      animationWindow: ANIMATION_WINDOW.free,
      plotType: numericPlotType,
      lineChart: undefined
    };
  } else if (filter.type === FILTER_TYPES.range && newFilter.type === FILTER_TYPES.timeRange) {
    const {numericInterval: _numericInterval, ...timePlotType} = newFilter.plotType || {};
    newFilter = {
      ...newFilter,
      bins: undefined,
      plotType: timePlotType,
      lineChart: undefined
    };
  }

  if (newFilter.type !== FILTER_TYPES.timeRange) {
    newFilter = omitTimeIntervalFields(newFilter);
  } else if (toArray(newFilter.endName)[filterDatasetIndex] === fieldName) {
    newFilter = clearTimeFilterEndFieldAtIndex(newFilter as TimeRangeFilter, filterDatasetIndex);
  }

  if (mergeDomain || isTimeIntervalFilter(newFilter, filterDatasetIndex)) {
    const domainSteps: (Filter & {step?: number}) | null = mergeFilterDomain(newFilter, {
      ...datasets,
      [datasetId]: dataset
    });
    if (domainSteps) {
      const {domain, step} = domainSteps;
      newFilter.domain = domain;
      if (newFilter.step !== step) {
        newFilter.step = step;
      }
    }
  }

  // TODO: if we don't set filter value in filterProps, we don't need to do this
  if (filterDatasetIndex > 0) {
    // don't reset the filter value if we are just adding a synced dataset
    newFilter = {
      ...newFilter,
      value: filter.value
    };
  } else if (
    newFilter.type === FILTER_TYPES.timeRange &&
    toArray(newFilter.endName).some(Boolean) &&
    newFilter.domain
  ) {
    // Selecting a new start field resets the window to the merged start/end domain
    newFilter = {
      ...newFilter,
      value: newFilter.domain
    };
  }

  return {
    filter: disableGpuIfInverted(newFilter),
    dataset
  };
}

/**
 * Set or clear the optional end timestamp field on a timeRange filter.
 * When set, animation uses interval overlap instead of a single timestamp.
 */
export function applyTimeFilterEndFieldName<K extends KeplerTableModel<K, L>, L>(
  filter: Filter,
  datasets: Record<string, K>,
  datasetId: string,
  fieldName: string | null | undefined,
  filterDatasetIndex = 0
): {
  filter: Filter | null;
  dataset: K;
} {
  const dataset = datasets[datasetId];
  if (!dataset || filter.type !== FILTER_TYPES.timeRange) {
    return {filter: null, dataset};
  }

  const timeFilter = filter as TimeRangeFilter;

  if (!fieldName) {
    const cleared = clearTimeFilterEndFieldAtIndex(timeFilter, filterDatasetIndex);
    const merged = mergeFilterDomain(cleared, datasets);
    if (merged?.domain) {
      const wasFullDomain = isFullTimeDomainValue(timeFilter);
      return {
        filter: {
          ...cleared,
          domain: merged.domain,
          step: merged.step ?? cleared.step,
          value: wasFullDomain
            ? merged.domain
            : adjustValueToFilterDomain(timeFilter.value, {
                ...cleared,
                domain: merged.domain
              })
        },
        dataset
      };
    }
    return {filter: cleared, dataset};
  }

  const fieldIndex = dataset.getColumnFieldIdx(fieldName);
  if (fieldIndex === -1) {
    return {filter: null, dataset};
  }

  const field = dataset.fields[fieldIndex];
  if (field?.type !== ALL_FIELD_TYPES.timestamp) {
    return {filter: null, dataset};
  }

  if (toArray(timeFilter.name)[filterDatasetIndex] === fieldName) {
    return {filter: null, dataset};
  }

  const filterProps = dataset.getColumnFilterProps(fieldName);
  if (!filterProps || !('mappedValue' in filterProps)) {
    return {filter: null, dataset};
  }

  const wasFullDomain = isFullTimeDomainValue(timeFilter);
  let newFilter: TimeRangeFilter = {
    ...timeFilter,
    endName: Object.assign([...toArray(timeFilter.endName)], {
      [filterDatasetIndex]: fieldName
    }),
    endFieldIdx: Object.assign([...toArray(timeFilter.endFieldIdx)], {
      [filterDatasetIndex]: fieldIndex
    }),
    endMappedValue: Object.assign([...toArray(timeFilter.endMappedValue)], {
      [filterDatasetIndex]: (filterProps as TimeRangeFieldDomain).mappedValue
    })
  };

  const merged = mergeFilterDomain(newFilter, {
    ...datasets,
    [datasetId]: dataset
  });
  if (merged?.domain) {
    newFilter = {
      ...newFilter,
      domain: merged.domain as [number, number],
      step: merged.step ?? newFilter.step,
      value: (wasFullDomain
        ? merged.domain
        : adjustValueToFilterDomain(timeFilter.value, {
            ...newFilter,
            domain: merged.domain
          })) as [number, number]
    };
  }

  return {filter: newFilter, dataset};
}

/**
 * Merge the domains of a filter in case it applies to multiple datasets
 */
export function mergeFilterDomain(
  filter: Filter,
  datasets: Record<string, KeplerTableModel<any, any>>
): (Filter & {step?: number}) | null {
  let domainSteps: (Filter & {step?: number}) | null = null;
  if (!filter?.dataId?.length) {
    return filter;
  }
  filter.dataId.forEach((filterDataId, idx) => {
    const dataset = datasets[filterDataId];
    const fieldName = filter.name[idx];
    if (fieldName) {
      const filterProps = dataset.getColumnFilterProps(fieldName);
      domainSteps = mergeFilterDomainStep(domainSteps ?? ({} as Filter), filterProps);
    }
    const endName = toArray((filter as TimeRangeFilter).endName)[idx];
    if (endName) {
      const endProps = dataset.getColumnFilterProps(endName);
      // All-null ends are open intervals. Their synthetic timestamp domain
      // does not represent an observation and must not extend the timeline.
      if (
        endProps &&
        'mappedValue' in endProps &&
        Array.isArray(endProps.mappedValue) &&
        endProps.mappedValue.some(Number.isFinite)
      ) {
        domainSteps = mergeFilterDomainStep(domainSteps ?? ({} as Filter), endProps);
      }
    }
  });
  return domainSteps;
}

/**
 * Merge one filter with other filter prop domain
 */
/* eslint-disable complexity */
export function mergeFilterDomainStep(
  filter: Filter | null,
  filterProps?: Partial<Filter>
): (Filter & {step?: number}) | null {
  if (!filter) {
    return null;
  }

  if (!filterProps) {
    return filter;
  }

  if (
    (filter.fieldType && !areFilterFieldTypesCompatible(filter.fieldType, filterProps.fieldType)) ||
    !filterProps.domain
  ) {
    return filter;
  }

  const sortedDomain = !filter.domain
    ? filterProps.domain
    : [...(filter.domain || []), ...(filterProps.domain || [])].sort((a, b) => a - b);

  const newFilter = {
    ...filter,
    ...filterProps,
    ...(filter.fieldType ? {fieldType: filter.fieldType} : {}),
    // use min max as default domain
    domain: [sortedDomain[0], sortedDomain[sortedDomain.length - 1]]
  };

  switch (filterProps.fieldType) {
    case ALL_FIELD_TYPES.string:
    case ALL_FIELD_TYPES.h3:
    case ALL_FIELD_TYPES.date:
      return {
        ...newFilter,
        domain: unique(sortedDomain)
      };

    case ALL_FIELD_TYPES.timestamp: {
      const step =
        (filter as TimeRangeFilter).step < (filterProps as TimeRangeFieldDomain).step
          ? (filter as TimeRangeFilter).step
          : (filterProps as TimeRangeFieldDomain).step;

      return {
        ...newFilter,
        step
      };
    }
    case ALL_FIELD_TYPES.real:
    case ALL_FIELD_TYPES.integer: {
      const steps = [
        'step' in filter ? filter.step : undefined,
        'step' in filterProps ? filterProps.step : undefined
      ].filter((step): step is number => typeof step === 'number');
      return steps.length ? {...newFilter, step: Math.min(...steps)} : newFilter;
    }
    default:
      return newFilter;
  }
}
/* eslint-enable complexity */

/**
 * Generates polygon filter
 */
export const featureToFilterValue = (
  feature: Feature,
  filterId: string,
  properties?: Record<string, any>
): FeatureValue => ({
  ...feature,
  id: feature.id,
  properties: {
    ...feature.properties,
    ...properties,
    filterId
  }
});

export const getFilterIdInFeature = (f: FeatureValue): string => get(f, ['properties', 'filterId']);

/**
 * Generates polygon filter
 */
export function generatePolygonFilter<
  L extends {config: {dataId: string | null; label: string}; id: string}
>(layers: L[], feature: Feature): PolygonFilter {
  const dataId = layers.map(l => l.config.dataId).filter(notNullorUndefined);
  const layerId = layers.map(l => l.id);
  const name = layers.map(l => l.config.label);
  const filter = getDefaultFilter({dataId});
  return {
    ...filter,
    fixedDomain: true,
    type: FILTER_TYPES.polygon,
    name,
    layerId,
    value: featureToFilterValue(feature, filter.id, {isVisible: true})
  };
}

/**
 * Run filter entirely on CPU
 */
interface StateType<K extends KeplerTableModel<K, L>, L> {
  layers: L[];
  filters: Filter[];
  datasets: {[id: string]: K};
}

export function filterDatasetCPU<T extends StateType<K, L>, K extends KeplerTableModel<K, L>, L>(
  state: T,
  dataId: string
): T {
  const datasetFilters = state.filters.filter(f => f.dataId.includes(dataId));
  const dataset = state.datasets[dataId];

  if (!dataset) {
    return state;
  }

  const cpuFilteredDataset = dataset.filterTableCPU(datasetFilters, state.layers);

  return set(['datasets', dataId], cpuFilteredDataset, state);
}

/**
 * Validate parsed filters with datasets and add filterProps to field
 */
type MinVisStateForFilter = Pick<VisState, 'layers' | 'datasets' | 'isMergingDatasets'>;
export function validateFiltersUpdateDatasets<
  S extends MinVisStateForFilter,
  K extends KeplerTableModel<K, L>,
  L extends {config: {dataId: string | null; label: string}; id: string}
>(
  state: S,
  filtersToValidate: ParsedFilter[] = []
): {
  validated: Filter[];
  failed: Filter[];
  updatedDatasets: S['datasets'];
} {
  // TODO Better Typings here
  const validated: any[] = [];
  const failed: any[] = [];
  const {datasets, layers} = state;
  let updatedDatasets = datasets;

  // merge filters
  filtersToValidate.forEach(filterToValidate => {
    // we can only look for datasets define in the filter dataId
    const datasetIds = toArray(filterToValidate.dataId);

    // we can merge a filter only if all datasets in filter.dataId are loaded
    if (datasetIds.every(d => datasets[d] && !state.isMergingDatasets[d])) {
      // all datasetIds in filter must be present the state datasets
      const {validatedFilter, applyToDatasets, augmentedDatasets} = datasetIds.reduce<{
        validatedFilter: Filter | null;
        applyToDatasets: string[];
        augmentedDatasets: {[datasetId: string]: any};
      }>(
        (acc, datasetId) => {
          const dataset = updatedDatasets[datasetId];
          const datasetLayers = layers.filter(l => l.config.dataId === dataset.id);
          const toValidate = acc.validatedFilter || filterToValidate;

          const {filter: updatedFilter, dataset: updatedDataset} = validateFilterWithData(
            {
              ...updatedDatasets,
              ...acc.augmentedDatasets,
              [datasetId]: acc.augmentedDatasets[datasetId] || dataset
            },
            datasetId,
            toValidate,
            datasetLayers
          );

          if (updatedFilter) {
            // merge filter domain step
            return {
              validatedFilter: updatedFilter,

              applyToDatasets: [...acc.applyToDatasets, datasetId],

              augmentedDatasets: {
                ...acc.augmentedDatasets,
                [datasetId]: updatedDataset
              }
            };
          }

          return acc;
        },
        {
          validatedFilter: null,
          applyToDatasets: [],
          augmentedDatasets: {}
        }
      );

      if (validatedFilter && isEqual(datasetIds, applyToDatasets)) {
        let domain = validatedFilter.domain;
        if ((validatedFilter as TimeRangeFilter).syncedWithLayerTimeline) {
          const animatableLayers = getAnimatableVisibleLayers(layers);
          domain = mergeTimeDomains([
            ...animatableLayers.map(l => l.config.animation.domain || [0, 0]),
            validatedFilter.domain
          ]);
        }

        // Keep saved endpoints when an empty sample supplied the slider's fallback range.
        const saved = filterToValidate.value;
        if (
          validatedFilter.type === FILTER_TYPES.range &&
          domain &&
          Array.isArray(saved) &&
          saved.length === 2 &&
          saved.every(Number.isFinite) &&
          saved[0] <= saved[1] &&
          datasetIds.some(
            (id, i) =>
              datasets[id]?.type === DatasetType.VECTOR_TILE &&
              datasets[id].fields[validatedFilter.fieldIdx[i]]?.metadata?.emptyTileSample
          )
        ) {
          domain = [Math.min(domain[0], saved[0]), Math.max(domain[1], saved[1])];
          validatedFilter.domain = domain;
        }

        // Tile metadata only lists suggestions, not every value present in remote tiles.
        // Preserve explicit string selections without scanning or downloading tile data.
        if (
          validatedFilter.type === FILTER_TYPES.multiSelect &&
          datasetIds.some(id => datasets[id]?.type === DatasetType.VECTOR_TILE) &&
          Array.isArray(filterToValidate.value)
        ) {
          domain = unique([
            ...(domain || []),
            ...filterToValidate.value.filter(value => typeof value === 'string')
          ]);
          validatedFilter.domain = domain;
        }

        const savedValue = convertLegacyArrowTimeSecondFilterValue(
          filterToValidate.value,
          validatedFilter,
          domain,
          augmentedDatasets[datasetIds[0]]
        );
        validatedFilter.value = adjustValueToFilterDomain(savedValue, {
          ...validatedFilter,
          domain
        });

        validated.push(updateFilterPlot(datasets, validatedFilter, undefined, layers));
        updatedDatasets = {
          ...updatedDatasets,
          ...augmentedDatasets
        };
      } else {
        failed.push(filterToValidate);
      }
    } else {
      failed.push(filterToValidate);
    }
  });

  return {validated, failed, updatedDatasets};
}

export function removeFilterPlot(filter: Filter, dataId: string) {
  let nextFilter = filter;

  const rangeFilter = filter as RangeFilter;
  if (rangeFilter.bins && rangeFilter.bins[dataId]) {
    const {[dataId]: _delete, ...nextBins} = rangeFilter.bins;
    nextFilter = {
      ...rangeFilter,
      bins: nextBins
    };
  }

  const timeFilter = filter as TimeRangeFilter;
  if (timeFilter.timeBins && timeFilter.timeBins[dataId]) {
    const {[dataId]: __delete, ...nextTimeBins} = timeFilter.timeBins;
    nextFilter = {
      ...nextFilter,
      timeBins: nextTimeBins
    } as Filter;
  }

  return nextFilter;
}

export function isValidTimeDomain(domain) {
  return Array.isArray(domain) && domain.every(Number.isFinite);
}

export function getTimeWidgetHintFormatter(domain: [number, number]): string | undefined {
  if (!isValidTimeDomain(domain)) {
    return undefined;
  }

  const diff = domain[1] - domain[0];
  return diff > durationWeek
    ? 'L'
    : diff > durationDay
    ? 'L LT'
    : diff > durationHour
    ? 'LT'
    : 'LTS';
}

export function isSideFilter(filter: Filter): boolean {
  return filter.view === FILTER_VIEW_TYPES.side;
}

export function mergeTimeDomains(domains: ([number, number] | null)[]): [number, number] {
  return domains.reduce(
    (acc: [number, number], domain) => [
      Math.min(acc[0], domain?.[0] ?? Infinity),
      Math.max(acc[1], domain?.[1] ?? -Infinity)
    ],
    [Number(Infinity), -Infinity]
  ) as [number, number];
}

/**
 * @param {Layer} layer
 */
export function isLayerAnimatable(layer: any): boolean {
  return layer.config.animation?.enabled && Array.isArray(layer.config.animation.domain);
}

/**
 * @param {Layer[]} layers
 * @returns {Layer[]}
 */
export function getAnimatableVisibleLayers(layers: any[]): any[] {
  return layers.filter(l => isLayerAnimatable(l) && l.config.isVisible);
}

/**
 * @param {Layer[]} layers
 * @param {string} type
 * @returns {Layer[]}
 */
export function getAnimatableVisibleLayersByType(layers: any[], type: string): any[] {
  return getAnimatableVisibleLayers(layers).filter(l => l.type === type);
}

/**
 * @param {Layer[]} layers
 * @returns {Layer[]}
 */
export function getIntervalBasedAnimationLayers(layers: any[]): any[] {
  // @ts-ignore
  return getAnimatableVisibleLayers(layers).filter(l => l.config.animation?.timeSteps);
}

export function mergeFilterWithTimeline(
  filter: TimeRangeFilter,
  animationConfig: AnimationConfig
): {filter: TimeRangeFilter; animationConfig: AnimationConfig} {
  if (
    filter?.type === FILTER_TYPES.timeRange &&
    filter.syncedWithLayerTimeline &&
    animationConfig &&
    Array.isArray(animationConfig.domain)
  ) {
    const domain = mergeTimeDomains([filter.domain, animationConfig.domain as [number, number]]);
    return {
      filter: {
        ...filter,
        domain
      },
      animationConfig: {
        ...animationConfig,
        domain
      }
    };
  }
  return {filter, animationConfig};
}

export function scaleSourceDomainToDestination(
  sourceDomain: [number, number],
  destinationDomain: [number, number]
): [number, number] {
  // 0 -> 100: merged domains t1 - t0 === 100% filter may already have this info which is good
  const sourceDomainSize = sourceDomain[1] - sourceDomain[0];
  // 10 -> 20: animationConfig domain d1 - d0 === animationConfig size
  const destinationDomainSize = destinationDomain[1] - destinationDomain[0];
  // scale animationConfig size using domain size
  const scaledSourceDomainSize = (sourceDomainSize / destinationDomainSize) * 100;
  // scale d0 - t0 using domain size to find starting point
  const offset = sourceDomain[0] - destinationDomain[0];
  const scaledOffset = (offset / destinationDomainSize) * 100;
  return [scaledOffset, scaledSourceDomainSize + scaledOffset];
}

export function getFilterScaledTimeline(filter, animationConfig): [number, number] | [] {
  if (!(filter.syncedWithLayerTimeline && animationConfig?.domain)) {
    return [];
  }

  return scaleSourceDomainToDestination(animationConfig.domain, filter.domain);
}
