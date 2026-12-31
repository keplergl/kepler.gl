// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import moment from 'moment';
import {
  ALL_FIELD_TYPES,
  ANIMATION_WINDOW,
  MAX_GPU_FILTERS,
  FILTER_TYPES
} from '@kepler.gl/constants';
import {Field, Filter, TimeRangeFilter} from '@kepler.gl/types';
import {
  set,
  DataContainerInterface,
  isNumericIntervalFilter,
  isTimeIntervalFilter
} from '@kepler.gl/utils';
import {toArray, notNullorUndefined} from '@kepler.gl/common-utils';

import {GpuFilter} from './kepler-table';

// A filter can keep its subtype and host metadata when GPU allocation changes.
// Widen only the fields the allocation is allowed to rewrite.
type GpuFilterField = 'gpu' | 'gpuChannel' | 'gpuEndChannel';
// `0 extends 1 & F` is only true for `any`, which would otherwise lose the required Filter fields.
type UpdatedGpuFilter<F extends Filter, K extends GpuFilterField = GpuFilterField> = 0 extends 1 & F
  ? Filter
  : F extends Filter
  ? Omit<F, K> & Pick<Filter, K>
  : never;

/**
 * Interval time filters occupy two GPU channels (start <= windowEnd AND end >= windowStart).
 * All other GPU filters still occupy one.
 */
function getFilterGpuChannelCount(filter: Filter, datasetIdx = 0): number {
  return isTimeIntervalFilter(filter, datasetIdx) ? 2 : 1;
}

function channelOccupiedByFilter(f: Filter, dataId: string, channel: number): boolean {
  const dataIdx = toArray(f.dataId).indexOf(dataId);
  if (dataIdx < 0 || !f.gpu) {
    return false;
  }
  return (
    toArray(f.gpuChannel)[dataIdx] === channel || toArray(f.gpuEndChannel)[dataIdx] === channel
  );
}

/**
 * Set gpu mode based on current number of gpu filters exists
 */
export function setFilterGpuMode(filter: Filter, filters: Filter[]) {
  // filter can be applied to multiple datasets, hence gpu filter mode should also be
  // an array, however, to keep us sane, for now, we only check if there is available channel for every dataId,
  // if all of them has, we set gpu mode to true
  // TODO: refactor filter so we don't keep an array of everything

  filter.dataId.forEach(dataId => {
    const gpuFilters = filters.filter(f => f.dataId.includes(dataId) && f.gpu);

    if (filter.gpu && gpuFilters.length === MAX_GPU_FILTERS) {
      set(['gpu'], false, filter);
    }
  });

  return filter;
}

/**
 * Scan though all filters and assign gpu chanel to gpu filter
 */
export function assignGpuChannels<F extends Filter>(allFilters: F[]): UpdatedGpuFilter<F>[];
export function assignGpuChannels(allFilters: Filter[]) {
  return allFilters.reduce((accu, f, index) => {
    let filters = accu;

    // if gpu is true assign and validate gpu Channel
    if (f.gpu) {
      f = assignGpuChannel(f, accu);
      filters = set([index], f, accu);
    }

    return filters;
  }, allFilters);
}
/**
 * Assign a new gpu filter a channel based on first availability
 */
export function assignGpuChannel<F extends Filter>(
  filter: F,
  filters: Filter[]
): UpdatedGpuFilter<F>;
export function assignGpuChannel(filter: Filter, filters: Filter[]) {
  // find first available channel
  if (!filter.gpu) {
    return filter;
  }

  const gpuChannel = [...(filter.gpuChannel || [])];

  filter.dataId.forEach((dataId, datasetIdx) => {
    const findGpuChannel = channel => f =>
      f.id !== filter.id && channelOccupiedByFilter(f, dataId, channel);

    if (
      Number.isFinite(gpuChannel[datasetIdx]) &&
      !filters.find(findGpuChannel(gpuChannel[datasetIdx]))
    ) {
      // if value is already assigned and valid
      return;
    }

    let i = 0;

    while (i < MAX_GPU_FILTERS) {
      if (!filters.find(findGpuChannel(i))) {
        gpuChannel[datasetIdx] = i;
        return;
      }
      i++;
    }

    gpuChannel[datasetIdx] = undefined as unknown as number;
  });

  // if cannot find channel for all dataid, set gpu back to false
  // TODO: refactor filter to handle same filter different gpu mode
  if (!gpuChannel.length || !filter.dataId.every((_, idx) => Number.isFinite(gpuChannel[idx]))) {
    return {
      ...filter,
      gpu: false
    };
  }

  const next: Filter = {
    ...filter,
    gpuChannel
  };

  if (!filter.dataId.some((_, idx) => isTimeIntervalFilter(filter, idx))) {
    delete next.gpuEndChannel;
    return next;
  }

  const withEnd = assignGpuEndChannel(next, filters);
  if (!withEnd.gpu) {
    return {
      ...filter,
      gpu: false
    };
  }
  return withEnd;
}

/**
 * Reserve a second GPU channel for the end timestamp of an interval time filter.
 */
function assignGpuEndChannel(filter: Filter, filters: Filter[]): Filter {
  const gpuEndChannel = [...(filter.gpuEndChannel || [])];

  filter.dataId.forEach((dataId, datasetIdx) => {
    if (!isTimeIntervalFilter(filter, datasetIdx)) {
      return;
    }

    const startChannel = toArray(filter.gpuChannel)[datasetIdx];
    const findGpuChannel = channel => f =>
      f.id !== filter.id && channelOccupiedByFilter(f, dataId, channel);

    if (
      Number.isFinite(gpuEndChannel[datasetIdx]) &&
      gpuEndChannel[datasetIdx] !== startChannel &&
      !filters.find(findGpuChannel(gpuEndChannel[datasetIdx]))
    ) {
      return;
    }

    let i = 0;
    while (i < MAX_GPU_FILTERS) {
      if (i !== startChannel && !filters.find(findGpuChannel(i))) {
        gpuEndChannel[datasetIdx] = i;
        return;
      }
      i++;
    }

    gpuEndChannel[datasetIdx] = undefined as unknown as number;
  });

  const assignedAll = filter.dataId.every(
    (_, idx) => !isTimeIntervalFilter(filter, idx) || Number.isFinite(gpuEndChannel[idx])
  );

  if (!assignedAll) {
    return {
      ...filter,
      gpu: false
    };
  }

  return {
    ...filter,
    gpuEndChannel
  };
}

/**
 * Edit filter.gpu to ensure that only
 * X number of gpu filers can coexist.
 */
export function resetFilterGpuMode<F extends Filter>(filters: F[]): UpdatedGpuFilter<F, 'gpu'>[];
export function resetFilterGpuMode(filters: Filter[]): Filter[] {
  const gpuPerDataset = {};

  return filters.map(f => {
    if (f.gpu) {
      let gpu = true;
      toArray(f.dataId).forEach((dataId, datasetIdx) => {
        const count = gpuPerDataset[dataId];
        const needed = getFilterGpuChannelCount(f, datasetIdx);

        if ((count || 0) + needed > MAX_GPU_FILTERS) {
          gpu = false;
        } else {
          gpuPerDataset[dataId] = (count || 0) + needed;
        }
      });

      if (!gpu) {
        return set(['gpu'], false, f);
      }
    }

    return f;
  });
}

/**
 * Initial filter uniform
 */
function getEmptyFilterRange() {
  return new Array(MAX_GPU_FILTERS).fill(0).map(() => [0, 0]);
}

/**
 * Returns index of the data element.
 * @param {any} d Data element with row index info.
 * @returns number
 */
const defaultGetIndex = d => d.index;

function isEndGpuChannel(filter: Filter, dataId: string, channelIndex: number): boolean {
  const datasetIdx = toArray(filter.dataId).indexOf(dataId);
  return datasetIdx > -1 && toArray(filter.gpuEndChannel)[datasetIdx] === channelIndex;
}

// A finite float32 that deck.gl can upload for missing or unrepresentable values.
const NO_EXACT_MATCH = Math.fround(Number.MIN_SAFE_INTEGER);

// Null end timestamps mean "still active". This float32 value does not depend on the filter domain,
// so uploaded attributes stay valid when a synced dataset or layer timeline extends the timeline.
const OPEN_INTERVAL_END = Math.fround(Number.MAX_SAFE_INTEGER);

function getExactOffset(value: number, origin: number): number {
  if (!Number.isFinite(value)) return NO_EXACT_MATCH;
  const offset = Math.fround(value - origin);
  // A selectable offset must recover exactly one source value. Some GPUs flush subnormals to zero.
  const normalOrZero = offset === 0 || Math.abs(offset) >= 2 ** -126;
  return normalOrZero && origin + offset === value ? offset : NO_EXACT_MATCH;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const float32View = new Float32Array(1);
const float32Bits = new Int32Array(float32View.buffer);

/** Largest float32 that is not greater than the value. */
function floorToFloat32(value: number): number {
  float32View[0] = value;
  if (float32View[0] > value) {
    // Stepping the bits moves to the neighboring float32. Negative values grow in magnitude.
    float32Bits[0] += value > 0 ? -1 : 1;
  }
  return float32View[0];
}

/**
 * "Step by interval" selects whole time bins as [binStart, nextBinStart - 1]. Rounded to the nearest
 * float32, the last millisecond of a bin can become the start of the next bin, which then passes the
 * filter too. Timestamps rounded down stay in their own bin, as long as both bin edges are exact.
 * Returns an origin that makes the edges exact, or undefined when the filter does not need one.
 */
function getBinOrigin(filter: Filter | undefined, uploadedOrigin?: number): number | undefined {
  if (
    filter?.type !== FILTER_TYPES.timeRange ||
    (filter as TimeRangeFilter).animationWindow !== ANIMATION_WINDOW.interval
  ) {
    return undefined;
  }
  const binStart = filter.value[0];
  const nextBinStart = filter.value[1] + 1;
  const binLength = nextBinStart - binStart;
  // Whole days from the bin start keep the edges of a year exact, and often those of the next one.
  const midDay = binStart + Math.floor(binLength / 2 / DAY_MS) * DAY_MS;
  // Works for any length, such as 5 years. The next bin starts at a float32 offset, and the bin
  // start is off by only the few seconds that the length loses in float32.
  const nearStart = nextBinStart - floorToFloat32(binLength);
  // Prefer the uploaded origin, so that playback mostly updates a uniform and not the attributes.
  return [uploadedOrigin, filter.domain?.[0], midDay, nearStart].find(
    origin =>
      Number.isFinite(origin) &&
      [binStart, nextBinStart].every(edge => Math.fround(edge - origin) === edge - origin)
  );
}

type GpuChannel = {filter: Filter | undefined; exactOrigin?: number; binOrigin?: number};

const getFilterValueAccessor =
  (channels: GpuChannel[], dataId: string, fields: any[]) =>
  (dc: DataContainerInterface) =>
  (
    getIndex = defaultGetIndex,
    getData?: (dc: DataContainerInterface, d: any, fieldIndex: number) => any
  ) => {
    // The returned accessor runs for every row, so resolve what the rows share only once.
    const rowChannels = channels.map(({filter, exactOrigin, binOrigin}, channelIndex) => {
      if (!filter) {
        return null;
      }
      const useEndField = isEndGpuChannel(filter, dataId, channelIndex);
      const domainStart = filter.domain?.[0];
      let toOffset = v => v - domainStart;
      if (exactOrigin !== undefined) {
        toOffset = v => getExactOffset(v, exactOrigin);
      } else if (binOrigin !== undefined) {
        toOffset = v => floorToFloat32(v - binOrigin);
      }
      return {
        fieldIndex: useEndField
          ? getDatasetEndFieldIndexForFilter(dataId, filter)
          : getDatasetFieldIndexForFilter(dataId, filter),
        isTimeRange: filter.type === FILTER_TYPES.timeRange,
        isExact: exactOrigin !== undefined,
        emptyValue: useEndField ? OPEN_INTERVAL_END : Number.MIN_SAFE_INTEGER,
        toOffset
      };
    });

    return (d, objectInfo?: {index: number}) => {
      let arrChannel: any[] | undefined;
      const channelValues = rowChannels.map(channel => {
        // for empty channel, value is 0 and min max would be [0, 0]
        if (!channel) {
          return 0;
        }
        const {fieldIndex, isTimeRange, isExact, emptyValue, toOffset} = channel;
        const field = fields[fieldIndex];
        const mappedValue = isTimeRange ? field.filterProps?.mappedValue : null;

        let value;
        if (!getData && Array.isArray(mappedValue)) {
          // Parsed timestamps don't need the raw value of the row.
          value = mappedValue[getIndex(d)];
        } else {
          // d can be undefined when called from attribute updater from deck,
          // when data is an ArrowTable, so use objectInfo instead.
          const datum = d || objectInfo;
          // field.valueAccessor is Number() for Int64 columns; valueAt stays raw BigInt.
          const data = getData ? getData(dc, datum, fieldIndex) : field.valueAccessor(datum);
          if (typeof data === 'function') {
            value = data(field);
          } else if (isTimeRange) {
            value = Array.isArray(mappedValue)
              ? mappedValue[getIndex(d)]
              : moment.utc(data).valueOf();
          } else {
            value = data;
          }
        }

        if (!isExact && !notNullorUndefined(value)) {
          return emptyValue;
        }
        if (Array.isArray(value)) {
          arrChannel = arrChannel || value;
          return value.map(toOffset);
        }
        return toOffset(value);
      });

      // TODO: can we refactor the above to avoid the transformation below?
      if (arrChannel) {
        // Convert info form supported by DataFilterExtension (relevant for TripLayer)
        const vals: number[][] = [];
        // if there are multiple arrays, they should have the same length
        for (let i = 0; i < arrChannel.length; i++) {
          vals.push(channelValues.map(v => (Array.isArray(v) ? v[i] : v)));
        }
        return vals;
      }

      return channelValues;
    };
  };

function isFilterTriggerEqual(a, b) {
  return (
    a === b ||
    (a?.name === b?.name &&
      a?.domain0 === b?.domain0 &&
      a?.exact === b?.exact &&
      a?.binned === b?.binned)
  );
}

function findFilterOnGpuChannel(
  filters: Filter[],
  dataId: string,
  channel: number
): Filter | undefined {
  return filters.find(
    f =>
      f.gpu &&
      f.enabled !== false &&
      !isNumericIntervalFilter(f) &&
      f.dataId.includes(dataId) &&
      f.gpuChannel &&
      f.gpuChannel[f.dataId.indexOf(dataId)] === channel
  );
}

function findFilterOnGpuEndChannel(
  filters: Filter[],
  dataId: string,
  channel: number
): Filter | undefined {
  return filters.find(
    f =>
      f.gpu &&
      f.enabled !== false &&
      !isNumericIntervalFilter(f) &&
      f.dataId.includes(dataId) &&
      f.gpuEndChannel &&
      f.gpuEndChannel[f.dataId.indexOf(dataId)] === channel
  );
}

/**
 * Get filter properties for gpu filtering
 */
export function getGpuFilterProps(
  filters: Filter[],
  dataId: string,
  fields: Field[],
  oldGpuFilter?: GpuFilter
): GpuFilter {
  const filterRange = getEmptyFilterRange();
  const triggers: GpuFilter['filterValueUpdateTriggers'] = {};

  const channels: GpuChannel[] = [];

  for (let i = 0; i < MAX_GPU_FILTERS; i++) {
    const filter = findFilterOnGpuChannel(filters, dataId, i);
    const endFilter = filter ? undefined : findFilterOnGpuEndChannel(filters, dataId, i);
    const assigned = filter || endFilter;
    const datasetIdx = assigned ? assigned.dataId.indexOf(dataId) : -1;
    const isIntervalStart = Boolean(
      filter && datasetIdx > -1 && isTimeIntervalFilter(filter, datasetIdx)
    );

    const oldFilterTrigger = oldGpuFilter?.filterValueUpdateTriggers?.[`gpuFilter_${i}`] || null;
    let exactOrigin: number | undefined;
    let binOrigin = getBinOrigin(assigned, oldFilterTrigger?.domain0);
    const toOffset = (value: number) =>
      binOrigin === undefined ? value - assigned?.domain?.[0] : floorToFloat32(value - binOrigin);

    if (endFilter) {
      // end >= windowStart
      filterRange[i][0] = toOffset(endFilter.value[0]);
      filterRange[i][1] = OPEN_INTERVAL_END;
    } else if (isIntervalStart && filter) {
      // start <= windowEnd
      filterRange[i][0] = toOffset(filter.domain?.[0]);
      filterRange[i][1] = toOffset(filter.value[1]);
    } else if (
      filter &&
      filter.fieldType !== ALL_FIELD_TYPES.boolean &&
      filter.value[0] === filter.value[1] &&
      Number.isFinite(filter.value[0])
    ) {
      const selected = filter.value[0];
      const origin = oldFilterTrigger?.domain0 ?? filter.domain?.[0] ?? selected;
      // Keep the uploaded attribute while playback can select the next value with just a uniform.
      const offset = getExactOffset(selected, origin);
      const rebase = offset === NO_EXACT_MATCH;
      exactOrigin = rebase ? selected : origin;
      binOrigin = undefined;
      filterRange[i] = rebase ? [0, 0] : [offset, offset];
    } else {
      filterRange[i][0] = filter ? toOffset(filter.value[0]) : 0;
      filterRange[i][1] = filter ? toOffset(filter.value[1]) : 0;
    }

    const triggerName = endFilter
      ? toArray((endFilter as TimeRangeFilter).endName)[datasetIdx]
      : assigned?.name[datasetIdx];
    const trigger = assigned
      ? {
          name: triggerName || assigned.name[datasetIdx],
          domain0: exactOrigin ?? binOrigin ?? assigned.domain?.[0],
          ...(exactOrigin !== undefined && {exact: true}),
          ...(binOrigin !== undefined && {binned: true})
        }
      : null;
    // don't create a new object, cause deck.gl use shallow compare
    triggers[`gpuFilter_${i}`] = isFilterTriggerEqual(trigger, oldFilterTrigger)
      ? oldFilterTrigger
      : trigger;
    channels.push({filter: assigned, exactOrigin, binOrigin});
  }

  const filterValueAccessor = getFilterValueAccessor(channels, dataId, fields);

  return {
    filterRange,
    filterValueUpdateTriggers: triggers,
    filterValueAccessor
  };
}

/**
 * Return dataset field index from filter.fieldIdx
 * The index matches the same dataset index for filter.dataId
 */
export function getDatasetFieldIndexForFilter(dataId: string, filter: Filter): number {
  const datasetIndex = toArray(filter.dataId).indexOf(dataId);
  if (datasetIndex < 0) {
    return -1;
  }

  const fieldIndex = filter.fieldIdx[datasetIndex];

  return notNullorUndefined(fieldIndex) ? fieldIndex : -1;
}

/**
 * Return dataset field index from filter.endFieldIdx for interval time filters.
 */
export function getDatasetEndFieldIndexForFilter(dataId: string, filter: Filter): number {
  const datasetIndex = toArray(filter.dataId).indexOf(dataId);
  if (datasetIndex < 0) {
    return -1;
  }

  const fieldIndex = toArray((filter as TimeRangeFilter).endFieldIdx)[datasetIndex];

  return notNullorUndefined(fieldIndex) ? fieldIndex : -1;
}
