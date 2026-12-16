// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  deviation,
  histogram,
  max as d3Max,
  mean,
  median,
  min as d3Min,
  quantile,
  sum,
  variance as d3Variance
} from 'd3-array';
import {utcDay, utcHour, utcMonth, utcWeek, utcYear} from 'd3-time';
import stableStringify from 'fast-json-stable-stringify';

import {
  CHART_COLORS,
  DEFAULT_NUM_GROUPS,
  MAX_CHART_POINTS,
  OTHERS_KEY,
  TIME_FIELD_TYPES
} from './constants';
import {BinType, SortType} from './constants';
import {
  ChartableDataset,
  ChartAggregation,
  ChartBin,
  ChartAxis,
  HeatmapCell,
  PivotTableResult
} from './types';

const PERCENTILE_AGGREGATIONS: Partial<Record<ChartAggregation, number>> = {
  p05: 0.05,
  p25: 0.25,
  p50: 0.5,
  p75: 0.75,
  p95: 0.95
};

/**
 * Format chart values for display. Prefer compact SI suffixes for large
 * magnitudes so Big Number (and other chart labels) never fall back to
 * scientific notation like `7.67e+5`.
 */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) {
    return '0';
  }

  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';

  const compact = (value: number, suffix: string, digits: number): string => {
    const scaled =
      value / (suffix === 'k' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'G' ? 1e9 : 1e12);
    const rounded = Number(scaled.toFixed(digits));
    return `${sign}${rounded}${suffix}`;
  };

  if (abs >= 1e12) {
    return compact(abs, 'T', 2);
  }
  if (abs >= 1e9) {
    return compact(abs, 'G', 2);
  }
  if (abs >= 1e6) {
    return compact(abs, 'M', 2);
  }
  if (abs >= 10000) {
    return compact(abs, 'k', 1);
  }
  if (abs >= 1000) {
    return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
  }
  if (Number.isInteger(n)) {
    return String(n);
  }
  return Number(n.toPrecision(4)).toString();
}

class ModeCounter<T> {
  private counts = new Map<T, number>();
  private maxCount = 0;

  constructor(public value: T) {}

  add(value: T): void {
    const count = (this.counts.get(value) ?? 0) + 1;
    this.counts.set(value, count);
    if (count > this.maxCount) {
      this.value = value;
      this.maxCount = count;
    }
  }
}

function categoricalMode(indexes: number[], dataset: ChartableDataset, field: string) {
  // Preserve category spelling for display and numeric coercion for API callers.
  const labelMode = new ModeCounter<string | undefined>(undefined);
  const numericMode = new ModeCounter(0);
  for (const idx of indexes) {
    const value = dataset.getValue(field, idx);
    const label = toKey(value);
    if (label !== '') {
      labelMode.add(label);
    }
    const number = toNumber(value);
    if (number !== null) {
      numericMode.add(number);
    }
  }
  return {
    value: numericMode.value,
    formattedValue: labelMode.value === undefined ? undefined : categoryLabel(labelMode.value)
  };
}

function aggregateValues(values: number[], technique: ChartAggregation | null | undefined): number {
  if (!values.length) {
    return 0;
  }
  switch (technique) {
    case 'sum':
      return sum(values) ?? 0;
    case 'average':
      return mean(values) ?? 0;
    case 'maximum':
      return d3Max(values) ?? 0;
    case 'minimum':
      return d3Min(values) ?? 0;
    case 'median':
      return median(values) ?? 0;
    case 'stdev':
      return deviation(values) ?? 0;
    case 'variance':
      return d3Variance(values) ?? 0;
    case 'p05':
    case 'p25':
    case 'p50':
    case 'p75':
    case 'p95':
      return quantile(values, PERCENTILE_AGGREGATIONS[technique] as number) ?? 0;
    case 'mode': {
      const mode = new ModeCounter(0);
      for (const value of values) {
        mode.add(value);
      }
      return mode.value;
    }
    case 'countUnique':
      return new Set(values).size;
    case 'count':
    default:
      return values.length;
  }
}

export function getChartIndexes(dataset: ChartableDataset, applyFilters: boolean): number[] {
  return applyFilters ? dataset.filteredIndex : dataset.allIndexes;
}

export function colorAt(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length];
}

export function rgbToCss(rgb?: [number, number, number]): string {
  if (!rgb) {
    return CHART_COLORS[0];
  }
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

// Keep structured keys distinct from scalar text containing the same JSON.
const STRUCTURED_PREFIX = '\0';

function categoryLabel(key: string): string {
  return key.startsWith(STRUCTURED_PREFIX) ? key.slice(1) : key;
}

function toKey(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  }
  if (typeof value === 'object') {
    const prototype = Object.getPrototypeOf(value);
    if (Array.isArray(value) || prototype === Object.prototype || prototype === null) {
      try {
        return STRUCTURED_PREFIX + stableStringify(value);
      } catch {
        // Keep the existing scalar conversion for non-JSON data, such as cyclic objects.
      }
    }
  }
  const scalar = String(value);
  return scalar.startsWith(STRUCTURED_PREFIX) ? STRUCTURED_PREFIX + scalar : scalar;
}

function aggregateIndexes(
  indexes: number[],
  dataset: ChartableDataset,
  valueField: string | undefined,
  aggregation: ChartAggregation | null | undefined
): number {
  if (!indexes.length) {
    return 0;
  }
  const technique = aggregation || 'count';
  if (technique === 'count' || !valueField) {
    return indexes.length;
  }
  // Count unique / mode should consider raw field values (incl. categorical),
  // not only values that coerce to numbers.
  if (technique === 'countUnique') {
    const keys = new Set<string>();
    for (const idx of indexes) {
      const key = toKey(dataset.getValue(valueField, idx));
      if (key) {
        keys.add(key);
      }
    }
    return keys.size;
  }
  const values = indexes
    .map(idx => toNumber(dataset.getValue(valueField, idx)))
    .filter((v): v is number => v !== null);
  if (!values.length) {
    return 0;
  }
  return aggregateValues(values, technique);
}

function sortBins(bins: ChartBin[], sort?: SortType): ChartBin[] {
  const next = [...bins];
  switch (sort) {
    case SortType.ascending:
      next.sort((a, b) => a.value - b.value);
      break;
    case SortType.descending:
      next.sort((a, b) => b.value - a.value);
      break;
    case SortType.alphaAsc:
      next.sort((a, b) => String(a.key).localeCompare(String(b.key)));
      break;
    case SortType.alphaDesc:
      next.sort((a, b) => String(b.key).localeCompare(String(a.key)));
      break;
    default:
      break;
  }
  return next;
}

function truncateBins(
  bins: ChartBin[],
  numGroups: number,
  groupOthers: boolean,
  groups: Map<string, number[]>,
  aggregateOther?: (indexes: number[]) => number
): ChartBin[] {
  if (numGroups <= 0 || bins.length <= numGroups) {
    return bins;
  }
  const head = bins.slice(0, numGroups);
  if (!groupOthers) {
    return head;
  }
  const rest = bins.slice(numGroups);
  // Keep the synthetic bucket distinct from a retained category named "Other".
  let key = OTHERS_KEY;
  while (groups.has(key)) {
    key += ' (grouped)';
  }
  const other: ChartBin = {
    key,
    value: aggregateOther
      ? aggregateOther(rest.flatMap(bin => groups.get(String(bin.key)) ?? []))
      : rest.reduce((sum, bin) => sum + bin.value, 0),
    filterValue: rest.flatMap(bin => bin.filterValue ?? []),
    count: rest.reduce((sum, bin) => sum + bin.count, 0),
    color: colorAt(numGroups)
  };
  return [...head, other];
}

function uniqueGroupMap(
  indexes: number[],
  dataset: ChartableDataset,
  fieldName: string
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  for (const idx of indexes) {
    const key = toKey(dataset.getValue(fieldName, idx));
    if (!key) {
      continue;
    }
    const list = groups.get(key);
    if (list) {
      list.push(idx);
    } else {
      groups.set(key, [idx]);
    }
  }
  return groups;
}

/**
 * Build interior thresholds for exactly `numBins` equal-width bins over [min, max].
 * d3.bin treats a numeric thresholds() argument as a *hint* (nice ticks), which can
 * yield fewer/more bins than requested — pass an explicit array instead.
 */
function exactBinThresholds(min: number, max: number, numBins: number): number[] {
  const n = Math.max(2, numBins);
  if (!(Number.isFinite(min) && Number.isFinite(max)) || !(max > min)) {
    return [];
  }
  const step = (max - min) / n;
  const thresholds: number[] = [];
  for (let i = 1; i < n; i++) {
    thresholds.push(min + step * i);
  }
  return thresholds;
}

/** Separates lossless numeric-bin identity (`x0`, `x1`) from compact display labels. */
const NUMERIC_BIN_KEY_SEP = '\u001f';
const TIME_BIN_KEY_PREFIX = `time${NUMERIC_BIN_KEY_SEP}`;

function numericBinKey(x0: number, x1: number): string {
  return `${x0}${NUMERIC_BIN_KEY_SEP}${x1}`;
}

/** Display label for a bin key; histogram identities decode to readable ranges. */
export function displayBinKey(key: string): string {
  const original = String(key);
  if (original.startsWith(STRUCTURED_PREFIX)) {
    return categoryLabel(original);
  }
  const isTimeBin = original.startsWith(TIME_BIN_KEY_PREFIX);
  const text = isTimeBin ? original.slice(TIME_BIN_KEY_PREFIX.length) : original;
  const sep = text.indexOf(NUMERIC_BIN_KEY_SEP);
  if (sep < 0) {
    return original;
  }
  const x0 = Number(text.slice(0, sep));
  const x1 = Number(text.slice(sep + 1));
  if (Number.isFinite(x0) && Number.isFinite(x1)) {
    return isTimeBin ? formatTimeBinRange(x0, x1) : `${formatNumber(x0)} – ${formatNumber(x1)}`;
  }
  return original;
}

function numericGroupMap(
  indexes: number[],
  dataset: ChartableDataset,
  fieldName: string,
  numBins: number
): {
  groups: Map<string, number[]>;
  filterValues: Map<string, Array<string | number | boolean>>;
  exclusiveUpperKeys?: Set<string>;
} {
  const values = indexes
    .map(idx => ({idx, value: toNumber(dataset.getValue(fieldName, idx))}))
    .filter((d): d is {idx: number; value: number} => d.value !== null);
  if (!values.length) {
    return {groups: new Map(), filterValues: new Map()};
  }
  const min = d3Min(values, d => d.value);
  const max = d3Max(values, d => d.value);
  if (min === undefined || max === undefined) {
    return {groups: new Map(), filterValues: new Map()};
  }
  const binCount = Math.max(2, numBins > 0 ? numBins : DEFAULT_NUM_GROUPS);
  const hist = histogram<{idx: number; value: number}, number>()
    .value(d => d.value)
    .domain([min, max])
    .thresholds(exactBinThresholds(min, max, binCount));
  const bins = hist(values);
  const groups = new Map<string, number[]>();
  const filterValues = new Map<string, Array<string | number | boolean>>();
  const exclusiveUpperKeys = new Set<string>();
  bins.forEach((bin, index) => {
    const x0 = bin.x0 ?? 0;
    const x1 = bin.x1 ?? x0;
    const key = numericBinKey(x0, x1);
    groups.set(
      key,
      bin.map(d => d.idx)
    );
    filterValues.set(key, [x0, x1]);
    if (index < bins.length - 1) exclusiveUpperKeys.add(key);
  });
  return {groups, filterValues, exclusiveUpperKeys};
}

function getTimeFloor(interval?: string) {
  switch (interval) {
    case 'year':
      return utcYear.floor;
    case 'month':
      return utcMonth.floor;
    case 'week':
      return utcWeek.floor;
    case 'hour':
      return utcHour.floor;
    case 'day':
    default:
      return utcDay.floor;
  }
}

function getTimeOffset(interval: string | undefined, startDate: Date): Date {
  switch (interval) {
    case 'year':
      return utcYear.offset(startDate, 1);
    case 'month':
      return utcMonth.offset(startDate, 1);
    case 'week':
      return utcWeek.offset(startDate, 1);
    case 'hour':
      return utcHour.offset(startDate, 1);
    case 'day':
    default:
      return utcDay.offset(startDate, 1);
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;
const YEAR_MS = 365 * DAY_MS;
/** Soft target for auto period selection; hard cap is MAX_CHART_POINTS. */
const TARGET_TIME_BUCKETS = 200;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUtcDate(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function formatUtcDateTime(ms: number): string {
  const date = new Date(ms);
  return `${formatUtcDate(ms)} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;
}

/** Label a time bin; omit clock time when the bin spans a day or more. */
function formatTimeBinRange(x0: number, x1: number): string {
  const span = Math.max(0, x1 - x0);
  const crossesDay = formatUtcDate(x0) !== formatUtcDate(x1);
  if (span >= DAY_MS || crossesDay) {
    return `${formatUtcDate(x0)} – ${formatUtcDate(x1)}`;
  }
  return `${formatUtcDateTime(x0)} – ${formatUtcDateTime(x1)}`;
}

function formatTimePeriodLabel(ms: number, interval?: string): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) {
    return String(ms);
  }
  switch (interval) {
    case 'year':
      return String(date.getUTCFullYear());
    case 'month':
      return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`;
    case 'week':
      return `Week of ${formatUtcDate(ms)}`;
    case 'day':
      return formatUtcDate(ms);
    case 'hour':
    default:
      return formatUtcDateTime(ms);
  }
}

/**
 * Pick a time period so the [min, max] span yields about `targetBuckets` buckets.
 */
function chooseTimeInterval(spanMs: number, targetBuckets = TARGET_TIME_BUCKETS): string {
  if (!(spanMs > 0)) {
    return 'day';
  }
  const candidates: Array<[string, number]> = [
    ['hour', HOUR_MS],
    ['day', DAY_MS],
    ['week', WEEK_MS],
    ['month', MONTH_MS],
    ['year', YEAR_MS]
  ];
  for (const [name, size] of candidates) {
    if (spanMs / size <= targetBuckets) {
      return name;
    }
  }
  return 'year';
}

function equalWidthTimeBins(
  points: Array<{idx: number; t: number}>,
  min: number,
  max: number,
  binCount: number
): {groups: Map<string, number[]>; filterValues: Map<string, Array<string | number | boolean>>} {
  const hist = histogram<{idx: number; t: number}, number>()
    .value(d => d.t)
    .domain([min, max])
    .thresholds(exactBinThresholds(min, max, binCount));
  const bins = hist(points);
  const groups = new Map<string, number[]>();
  const filterValues = new Map<string, Array<string | number | boolean>>();
  const lastBinForLabel = new Map<string, number>();
  const labels = bins.map((bin, index) => {
    const label = formatTimeBinRange(bin.x0 ?? min, bin.x1 ?? max);
    lastBinForLabel.set(label, index);
    return label;
  });
  bins.forEach((bin, index) => {
    const x0 = bin.x0 ?? min;
    const x1 = bin.x1 ?? max;
    const label = labels[index];
    // Display labels can collide below minute/day precision. Keep the old key on
    // the last bin (the one previously retained) so saved cross-filters still
    // select that same range; give the other bins lossless range identities.
    const key =
      lastBinForLabel.get(label) === index
        ? label
        : `${TIME_BIN_KEY_PREFIX}${numericBinKey(x0, x1)}`;
    groups.set(
      key,
      bin.map(d => d.idx)
    );
    filterValues.set(key, [x0, x1]);
  });
  return {groups, filterValues};
}

// Date-only strings describe calendar days, not local-midnight instants.
// Parse numeric dates and zone-less year-first timestamps in UTC, like time filters.
// Explicit offsets, Date objects and epoch numbers retain their instant.
function chartTimeValue(raw: unknown, format?: string): number {
  if (raw === null || raw === undefined || raw === '') {
    return NaN;
  }
  if (typeof raw === 'string') {
    const value = raw.trim();
    const timestamp =
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d+))?)?$/.exec(
        value
      );
    if (timestamp) {
      const [, y, m, d, h, min, sec = '0', fraction = '0'] = timestamp;
      const year = Number(y);
      const month = Number(m) - 1;
      const day = Number(d);
      const hour = Number(h);
      const minute = Number(min);
      const second = Number(sec);
      const millisecond = Number(fraction.slice(0, 3).padEnd(3, '0'));
      const date = new Date(0);
      date.setUTCFullYear(year, month, day);
      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month ||
        date.getUTCDate() !== day ||
        hour > 24 ||
        minute > 59 ||
        second > 59 ||
        (hour === 24 && (minute !== 0 || second !== 0 || Number(fraction) !== 0))
      ) {
        return NaN;
      }
      // ISO 24:00 denotes the following midnight. Fractions retain millisecond precision.
      date.setUTCHours(hour, minute, second, millisecond);
      return date.getTime();
    }
    const yearFirst = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value);
    const slashDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    const parts = yearFirst || slashDate;
    if (parts) {
      const year = Number(parts[yearFirst ? 1 : 3]);
      const dayFirst = format === 'D/M/YYYY' || format === 'DD/MM/YYYY';
      const month = Number(parts[yearFirst || dayFirst ? 2 : 1]) - 1;
      const day = Number(parts[yearFirst ? 3 : dayFirst ? 1 : 2]);
      const date = new Date(0);
      date.setUTCFullYear(year, month, day);
      return date.getUTCFullYear() === year &&
        date.getUTCMonth() === month &&
        date.getUTCDate() === day
        ? date.getTime()
        : NaN;
    }
  }
  return raw instanceof Date ? raw.getTime() : new Date(raw as string | number).getTime();
}

function timeGroupMap(
  indexes: number[],
  dataset: ChartableDataset,
  fieldName: string,
  interval?: string,
  numBins = 0
): {groups: Map<string, number[]>; filterValues: Map<string, Array<string | number | boolean>>} {
  const format = dataset.fields.find(field => field.name === fieldName)?.format;
  const points = indexes
    .map(idx => {
      const raw = dataset.getValue(fieldName, idx);
      const t = chartTimeValue(raw, format);
      return Number.isNaN(t) ? null : {idx, t};
    })
    .filter((d): d is {idx: number; t: number} => d !== null);

  if (!points.length) {
    return {groups: new Map(), filterValues: new Map()};
  }

  const min = d3Min(points, d => d.t);
  const max = d3Max(points, d => d.t);
  if (min === undefined || max === undefined) {
    return {groups: new Map(), filterValues: new Map()};
  }

  // Bar charts: split the full [min, max] domain into exactly numBins equal ranges.
  if (numBins > 0) {
    return equalWidthTimeBins(points, min, max, Math.max(2, numBins));
  }

  // Line / full series: period-group by interval (auto-chosen from span when unset).
  // When Auto, coarsen hour → day → week → month → year until under the point cap.
  const INTERVAL_ORDER = ['hour', 'day', 'week', 'month', 'year'];
  const autoInterval = !interval;
  let resolvedInterval = interval || chooseTimeInterval(max - min, TARGET_TIME_BUCKETS);
  let groups = new Map<string, number[]>();
  let keyStarts = new Map<string, number>();

  const buildPeriodGroups = (period: string) => {
    const floor = getTimeFloor(period);
    const nextGroups = new Map<string, number[]>();
    const nextStarts = new Map<string, number>();
    for (const point of points) {
      const start = floor(new Date(point.t)).getTime();
      const key = formatTimePeriodLabel(start, period);
      const list = nextGroups.get(key);
      if (list) {
        list.push(point.idx);
      } else {
        nextGroups.set(key, [point.idx]);
        nextStarts.set(key, start);
      }
    }
    return {nextGroups, nextStarts};
  };

  for (;;) {
    const built = buildPeriodGroups(resolvedInterval);
    groups = built.nextGroups;
    keyStarts = built.nextStarts;
    if (groups.size <= MAX_CHART_POINTS) {
      break;
    }
    // Too dense for this period: coarsen when Auto, otherwise equal-width cap.
    if (!autoInterval) {
      return equalWidthTimeBins(points, min, max, MAX_CHART_POINTS);
    }
    const idx = INTERVAL_ORDER.indexOf(resolvedInterval);
    if (idx < 0 || idx >= INTERVAL_ORDER.length - 1) {
      return equalWidthTimeBins(points, min, max, MAX_CHART_POINTS);
    }
    resolvedInterval = INTERVAL_ORDER[idx + 1];
  }

  const filterValues = new Map<string, Array<string | number | boolean>>();
  const ordered = new Map<string, number[]>();
  Array.from(groups.keys())
    .sort(
      (a, b) =>
        (keyStarts.get(a) || 0) - (keyStarts.get(b) || 0) || String(a).localeCompare(String(b))
    )
    .forEach(key => {
      const floored = keyStarts.get(key) || 0;
      ordered.set(key, groups.get(key) || []);
      filterValues.set(key, [
        floored,
        getTimeOffset(resolvedInterval, new Date(floored)).getTime()
      ]);
    });
  return {groups: ordered, filterValues};
}

function uniqueGroupFilterValues(
  groups: Map<string, number[]>,
  fieldType?: string
): Map<string, Array<string | number | boolean>> {
  const filterValues = new Map<string, Array<string | number | boolean>>();
  const numeric = fieldType === 'real' || fieldType === 'integer';
  groups.forEach((_, key) => {
    if (numeric) {
      const n = Number(key);
      filterValues.set(key, Number.isFinite(n) ? [n, n] : [key]);
    } else if (fieldType === 'boolean') {
      // Kepler boolean filters are select filters with a scalar boolean value.
      filterValues.set(key, [key === 'true']);
    } else {
      // Filters compare scalar values directly. Unescape literal text only.
      const scalar = key.startsWith(STRUCTURED_PREFIX + STRUCTURED_PREFIX) ? key.slice(1) : key;
      filterValues.set(key, [scalar]);
    }
  });
  return filterValues;
}

function datasetHasField(dataset: ChartableDataset, fieldName?: string | null): boolean {
  return Boolean(fieldName && dataset.fields.some(field => field.name === fieldName));
}

function presentFieldName(
  dataset: ChartableDataset,
  fieldName?: string | null
): string | undefined {
  return datasetHasField(dataset, fieldName) ? fieldName || undefined : undefined;
}

export function groupIndexes(
  indexes: number[],
  dataset: ChartableDataset,
  axis: ChartAxis | undefined,
  numBins = DEFAULT_NUM_GROUPS
): {
  groups: Map<string, number[]>;
  filterValues: Map<string, Array<string | number | boolean>>;
  exclusiveUpperKeys?: Set<string>;
} {
  const fieldName = axis?.field?.name;
  if (!fieldName) {
    return {
      groups: new Map([['All', indexes]]),
      filterValues: new Map([['All', ['All']]])
    };
  }
  if (!datasetHasField(dataset, fieldName)) {
    return {groups: new Map(), filterValues: new Map()};
  }
  const fieldType = axis.field?.type;
  const aggregation = axis.aggregation;

  // Time fields → time bins (unless explicitly forced to unique categories)
  if (
    (aggregation === BinType.timeBin || TIME_FIELD_TYPES.includes(fieldType || '')) &&
    aggregation !== BinType.uniqueBin &&
    aggregation !== BinType.numericBin
  ) {
    return timeGroupMap(indexes, dataset, fieldName, axis.interval || undefined, numBins);
  }

  // Continuous reals (and explicit numericBin) → histogram across the full domain.
  // uniqueBin on floats only shows a few clustered values after top-N truncation.
  if (aggregation === BinType.numericBin || fieldType === 'real') {
    return numericGroupMap(indexes, dataset, fieldName, numBins);
  }

  // Integers: prefer unique categories, but fall back to a histogram when cardinality
  // exceeds the chart's group budget.
  if (fieldType === 'integer') {
    if (aggregation === BinType.numericBin) {
      return numericGroupMap(indexes, dataset, fieldName, numBins);
    }
    const uniques = uniqueGroupMap(indexes, dataset, fieldName);
    if (numBins > 0 && uniques.size > numBins) {
      return numericGroupMap(indexes, dataset, fieldName, numBins);
    }
    return {groups: uniques, filterValues: uniqueGroupFilterValues(uniques, fieldType)};
  }

  const groups = uniqueGroupMap(indexes, dataset, fieldName);
  return {groups, filterValues: uniqueGroupFilterValues(groups, fieldType)};
}

export function buildGroupedBins({
  dataset,
  applyFilters,
  indexes: indexesOverride,
  binAxis,
  valueAxis,
  groupByAxis,
  numGroups = DEFAULT_NUM_GROUPS,
  groupOthers = false,
  sort,
  color,
  colors,
  truncate = true
}: {
  dataset: ChartableDataset;
  applyFilters: boolean;
  indexes?: number[];
  binAxis?: ChartAxis;
  valueAxis?: ChartAxis;
  groupByAxis?: ChartAxis;
  numGroups?: number;
  groupOthers?: boolean;
  sort?: SortType;
  /** Single color applied to every bin. */
  color?: string;
  /** Palette used to color bins by category when `color` is not set. */
  colors?: string[];
  /** When false, keep every bin (used for numeric/time domain bins). */
  truncate?: boolean;
}): ChartBin[] {
  const indexes = indexesOverride || getChartIndexes(dataset, applyFilters);
  const {groups, filterValues, exclusiveUpperKeys} = groupIndexes(
    indexes,
    dataset,
    binAxis,
    numGroups
  );
  const valueField = datasetHasField(dataset, valueAxis?.field?.name)
    ? valueAxis?.field?.name
    : undefined;
  const aggregation = (valueAxis?.aggregation as ChartAggregation) || 'count';
  const groupByField = datasetHasField(dataset, groupByAxis?.field?.name)
    ? groupByAxis?.field?.name
    : undefined;

  const aggregateBin = (binIndexes: number[]) => {
    const series = groupByField
      ? Array.from(uniqueGroupMap(binIndexes, dataset, groupByField).entries()).map(
          ([seriesKey, seriesIndexes], seriesIdx) => ({
            key: seriesKey,
            value: aggregateIndexes(seriesIndexes, dataset, valueField, aggregation),
            count: seriesIndexes.length,
            color: colors?.length ? colors[seriesIdx % colors.length] : colorAt(seriesIdx)
          })
        )
      : undefined;
    return {
      series,
      value: series
        ? series.reduce((sum, item) => sum + item.value, 0)
        : aggregateIndexes(binIndexes, dataset, valueField, aggregation)
    };
  };

  let bins: ChartBin[] = [];
  let colorIndex = 0;
  groups.forEach((groupIndexesList, key) => {
    bins.push({
      key,
      ...aggregateBin(groupIndexesList),
      count: groupIndexesList.length,
      color:
        color ||
        (colors?.length ? colors[colorIndex % colors.length] : undefined) ||
        colorAt(colorIndex),
      filterValue: filterValues.get(key) || [key],
      ...(exclusiveUpperKeys?.has(key) ? {exclusiveUpper: true} : {})
    });
    colorIndex += 1;
  });

  bins = sortBins(bins, sort);
  if (!truncate || numGroups <= 0) {
    // Line charts pass numGroups=0 (no categorical top-N); still hard-cap points.
    return bins.length > MAX_CHART_POINTS ? bins.slice(0, MAX_CHART_POINTS) : bins;
  }
  const additive = !valueField || aggregation === 'sum' || aggregation === 'count';
  return truncateBins(
    bins,
    numGroups,
    groupOthers,
    groups,
    additive ? undefined : binIndexes => aggregateBin(binIndexes).value
  );
}

function averageIndexes(
  indexes: number[],
  dataset: ChartableDataset,
  valueField: string
): number | undefined {
  return mean(indexes, idx => toNumber(dataset.getValue(valueField, idx)) ?? undefined);
}

/** Numeric callers keep `value`; use `formattedValue` for non-numeric display results. */
export function buildBigNumber({
  dataset,
  applyFilters,
  axis
}: {
  dataset: ChartableDataset;
  applyFilters: boolean;
  axis?: ChartAxis;
}): {value: number; count: number; formattedValue?: string} {
  const indexes = getChartIndexes(dataset, applyFilters);
  const count = indexes.length;
  const aggregation = (axis?.aggregation as ChartAggregation) || 'count';
  if (aggregation === 'count' || !axis?.field?.name) {
    return {value: count, count};
  }
  const field = dataset.fields.find(({name}) => name === axis.field?.name);
  if (!field) {
    return {value: count, count};
  }
  if (aggregation === 'average') {
    const value = averageIndexes(indexes, dataset, field.name);
    return value === undefined ? {value: 0, count, formattedValue: '—'} : {value, count};
  }
  if (aggregation === 'mode' && field.type === 'string') {
    const {value, formattedValue} = categoricalMode(indexes, dataset, field.name);
    return {value, count, formattedValue: formattedValue ?? '—'};
  }
  return {value: aggregateIndexes(indexes, dataset, field.name, aggregation), count};
}

/**
 * Numeric/time: keep domain order from groupIndexes.
 * Categories: take the top-N by frequency, then sort labels A→Z.
 */
function pickAxisEntries(
  groups: Map<string, number[]>,
  filterValues: Map<string, Array<string | number | boolean>>,
  axis: ChartAxis | undefined,
  limit: number
): Array<[string, number[]]> {
  const entries = Array.from(groups.entries());
  if (isOrderedAxis(axis)) {
    // Prefer sorting by numeric filter range start when available (histogram order).
    return entries
      .sort((a, b) => {
        const a0 = filterValues.get(a[0])?.[0];
        const b0 = filterValues.get(b[0])?.[0];
        if (typeof a0 === 'number' && typeof b0 === 'number') {
          return a0 - b0;
        }
        return String(a[0]).localeCompare(String(b[0]));
      })
      .slice(0, limit);
  }
  return entries
    .sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit)
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
}

function aggregateMatrixCell(
  indexes: number[],
  dataset: ChartableDataset,
  field: string | undefined,
  aggregation: ChartAggregation
): number | undefined {
  return aggregation === 'average' && field
    ? averageIndexes(indexes, dataset, field)
    : aggregateIndexes(indexes, dataset, field, aggregation);
}

export function buildHeatmapCells({
  dataset,
  applyFilters,
  xAxis,
  yAxis,
  valueAxis,
  numGroups = DEFAULT_NUM_GROUPS
}: {
  dataset: ChartableDataset;
  applyFilters: boolean;
  xAxis?: ChartAxis;
  yAxis?: ChartAxis;
  valueAxis?: ChartAxis;
  numGroups?: number;
}): HeatmapCell[] {
  const indexes = getChartIndexes(dataset, applyFilters);
  if (!xAxis?.field?.name || !yAxis?.field?.name) {
    return [];
  }
  // Cap both axes at 10×10 for a labeled table.
  const limit = Math.min(
    Math.max(1, numGroups > 0 ? numGroups : DEFAULT_NUM_GROUPS),
    DEFAULT_NUM_GROUPS
  );

  const xResult = groupIndexes(indexes, dataset, xAxis, limit);
  const yResult = groupIndexes(indexes, dataset, yAxis, limit);

  const xEntries = pickAxisEntries(xResult.groups, xResult.filterValues, xAxis, limit);
  const yEntries = pickAxisEntries(yResult.groups, yResult.filterValues, yAxis, limit);
  const yKeys = yEntries.map(([key]) => key);

  // Index → set for O(1) membership when intersecting X and Y buckets.
  const ySets = new Map<string, Set<number>>();
  yEntries.forEach(([key, idxs]) => {
    ySets.set(key, new Set(idxs));
  });

  const valueField = presentFieldName(dataset, valueAxis?.field?.name);
  const aggregation = (valueAxis?.aggregation as ChartAggregation) || 'count';
  const cells: HeatmapCell[] = [];

  // Keep every combination in the grid, even when an average is undefined.
  xEntries.forEach(([x, xIdxs]) => {
    yKeys.forEach(y => {
      const ySet = ySets.get(y);
      const intersected = ySet ? xIdxs.filter(idx => ySet.has(idx)) : [];
      const value = aggregateMatrixCell(intersected, dataset, valueField, aggregation);
      cells.push({
        x,
        y,
        value: value ?? 0,
        ...(value === undefined ? {isMissing: true} : {}),
        filterValueX: xResult.filterValues.get(x) || [x],
        filterValueY: yResult.filterValues.get(y) || [y]
      });
    });
  });
  return cells;
}

/** True when axis bins are a continuous domain (should stay in min→max order). */
function isOrderedAxis(axis?: ChartAxis): boolean {
  if (!axis?.field) {
    return false;
  }
  const fieldType = axis.field.type;
  return (
    axis.aggregation === BinType.numericBin ||
    axis.aggregation === BinType.timeBin ||
    fieldType === 'real' ||
    fieldType === 'integer' ||
    TIME_FIELD_TYPES.includes(fieldType || '')
  );
}

export function buildPivotTable({
  dataset,
  applyFilters,
  xAxis,
  yAxis,
  valueAxis,
  numGroups = DEFAULT_NUM_GROUPS
}: {
  dataset: ChartableDataset;
  applyFilters: boolean;
  xAxis?: ChartAxis;
  yAxis?: ChartAxis;
  valueAxis?: ChartAxis;
  numGroups?: number;
}): PivotTableResult {
  const empty: PivotTableResult = {rowKeys: [], columnKeys: [], values: {}};
  if (!xAxis?.field?.name || !yAxis?.field?.name) {
    return empty;
  }
  const indexes = getChartIndexes(dataset, applyFilters);
  // Same 10×10 cap and binning as heatmap (numeric histogram, category top-N).
  const limit = Math.min(
    Math.max(1, numGroups > 0 ? numGroups : DEFAULT_NUM_GROUPS),
    DEFAULT_NUM_GROUPS
  );

  const xResult = groupIndexes(indexes, dataset, xAxis, limit);
  const yResult = groupIndexes(indexes, dataset, yAxis, limit);
  const columnEntries = pickAxisEntries(xResult.groups, xResult.filterValues, xAxis, limit);
  const rowEntries = pickAxisEntries(yResult.groups, yResult.filterValues, yAxis, limit);
  const columnKeys = columnEntries.map(([key]) => key);
  const rowKeys = rowEntries.map(([key]) => key);

  const rowSets = new Map<string, Set<number>>();
  rowEntries.forEach(([key, idxs]) => {
    rowSets.set(key, new Set(idxs));
  });

  const valueField = presentFieldName(dataset, valueAxis?.field?.name);
  const aggregation = (valueAxis?.aggregation as ChartAggregation) || 'count';
  const values: PivotTableResult['values'] = {};
  let missingValues: PivotTableResult['missingValues'];
  let formattedValues: PivotTableResult['formattedValues'];
  const modeField =
    aggregation === 'mode' &&
    dataset.fields.find(({name}) => name === valueField)?.type === 'string'
      ? valueField
      : undefined;
  const needsRecords = valueField && (aggregation === 'maximum' || aggregation === 'median');

  rowKeys.forEach(row => {
    values[row] = {};
    const rowSet = rowSets.get(row);
    columnEntries.forEach(([col, colIdxs]) => {
      const intersected = rowSet ? colIdxs.filter(idx => rowSet.has(idx)) : [];
      let value: number | undefined;
      if (modeField) {
        const mode = categoricalMode(intersected, dataset, modeField);
        if (mode.formattedValue !== undefined) {
          value = mode.value;
          formattedValues ??= Object.create(null) as NonNullable<
            PivotTableResult['formattedValues']
          >;
          formattedValues[row] ??= Object.create(null);
          formattedValues[row][col] = mode.formattedValue;
        }
      } else if (!needsRecords || intersected.length) {
        value = aggregateMatrixCell(intersected, dataset, valueField, aggregation);
      }
      values[row][col] = value ?? 0;
      if (value === undefined) {
        missingValues ??= Object.create(null) as NonNullable<PivotTableResult['missingValues']>;
        missingValues[row] ??= Object.create(null);
        missingValues[row][col] = true;
      }
    });
  });

  return {
    rowKeys,
    columnKeys,
    values,
    ...(missingValues ? {missingValues} : {}),
    ...(formattedValues ? {formattedValues} : {})
  };
}

export function buildTimeSeries({
  dataset,
  indexes,
  xAxis,
  yAxis,
  interval
}: {
  dataset: ChartableDataset;
  indexes: number[];
  xAxis?: ChartAxis;
  yAxis?: ChartAxis;
  interval?: string;
}): ChartBin[] {
  if (!presentFieldName(dataset, xAxis?.field?.name) || !xAxis?.field?.name) {
    return [];
  }
  const {groups, filterValues} = timeGroupMap(indexes, dataset, xAxis.field.name, interval);
  const bins: ChartBin[] = [];
  groups.forEach((groupIndexes, key) => {
    bins.push({
      key,
      value: aggregateIndexes(
        groupIndexes,
        dataset,
        presentFieldName(dataset, yAxis?.field?.name),
        (yAxis?.aggregation as ChartAggregation) || 'count'
      ),
      count: groupIndexes.length,
      color: CHART_COLORS[0],
      filterValue: filterValues.get(key) || [key]
    });
  });
  // Preserve chronological order from timeGroupMap (period labels are not ISO strings).
  return bins;
}

export {toKey};
