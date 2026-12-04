// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {bisectLeft, quantileSorted as d3Quantile, extent} from 'd3-array';
import uniq from 'es-toolkit/compat/uniq';
import moment from 'moment';

import {notNullorUndefined, toArray} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES, SCALE_FUNC, SCALE_TYPES, NO_VALUE_COLOR} from '@kepler.gl/constants';
// import {FilterProps, KeplerTable} from '@kepler.gl/layers';
import {
  AggregatedBin,
  ColorMap,
  ColorRange,
  HexColor,
  KeplerLayer as Layer,
  MapState,
  VisualChannel,
  VisualChannelDomain,
  RGBColor,
  RGBAColor,
  ColorUI,
  Field
} from '@kepler.gl/types';

import {isRgbColor, rgbToHex, hexToRgb} from './color-utils';
import {DataContainerInterface} from './data-container-interface';
import {
  compareNumeric,
  formatNumber,
  isNumber,
  numberSort,
  reverseFormatNumber,
  unique
} from './data-utils';
import {getTimeWidgetHintFormatter} from './filter-utils';
import naturalBreaks from './jenks';
import {isPlainObject} from './utils';

export type ColorBreak = {
  data: HexColor;
  label: string;
  range: number[];
  inputs: number[];
};
export type ColorBreakOrdinal = {
  data: HexColor;
  label: string | number | string[] | number[] | null;
};

export type D3ScaleFunction = Record<string, any> & ((x: any) => any);

// TODO isolate types - depends on @kepler.gl/layers
type FilterProps = any;
type KeplerTable = any;

export type LabelFormat = (n: number, type?: string) => string;
type dataValueAccessor = <T>(param: T) => T;
type dataContainerValueAccessor = (d: {index: number}, dc: DataContainerInterface) => any;
type sort = (a: any, b: any) => any;
/**
 * return quantile domain for an array of data
 */
export function getQuantileDomain(
  data: any[],
  valueAccessor?: dataValueAccessor,
  sortFunc?: sort
): number[] {
  const values = typeof valueAccessor === 'function' ? data.map(valueAccessor) : data;

  return values.filter(notNullorUndefined).sort(sortFunc);
}

/**
 * Return Jenks natural-break thresholds for an array of data.
 * `k` is the number of color classes (range length).
 */
export function getJenksDomain(
  data: any[],
  valueAccessor: dataValueAccessor | undefined,
  k: number
): number[] {
  const values =
    typeof valueAccessor === 'function'
      ? data.map(valueAccessor).filter(isNumber)
      : data.filter(isNumber);

  return naturalBreaks(values, k);
}

// Preserve lexical ordering for strings and mixed domains, but do not stringify
// numeric categories before assigning sequential palette positions.
function sortOrdinalValues<T>(values: T[]): T[] {
  return values.every(value => typeof value === 'number' && !Number.isNaN(value))
    ? values.sort((a, b) => Number(a) - Number(b))
    : values.sort();
}

/**
 * return ordinal domain for a data container
 */
export function getOrdinalDomain(
  dataContainer: DataContainerInterface,
  valueAccessor: dataContainerValueAccessor
): string[] {
  const values = dataContainer.mapIndex(valueAccessor);

  return sortOrdinalValues(unique(values).filter(notNullorUndefined));
}

/**
 * return linear domain for an array of data
 */
export function getLinearDomain(
  data: number[],
  valueAccessor?: dataValueAccessor
): [number, number] {
  const range = typeof valueAccessor === 'function' ? extent(data, valueAccessor) : extent(data);
  return range.map((d: undefined | number, i: number) => (d === undefined ? i : d)) as [
    number,
    number
  ];
}

/**
 * return linear domain for an array of data. A log scale domain cannot contain 0
 */
export function getLogDomain(data: any[], valueAccessor: dataValueAccessor): [number, number] {
  const [d0, d1] = getLinearDomain(data, valueAccessor);
  return [d0 === 0 ? 1e-5 : d0, d1];
}

export type DomainStops = {
  stops: number[];
  z: number[];
};

/**
 * whether field domain is stops
 */
export function isDomainStops(domain: unknown): domain is DomainStops {
  return isPlainObject(domain) && Array.isArray(domain.stops) && Array.isArray(domain.z);
}

export type DomainQuantiles = {
  quantiles: number[];
  z: number[];
};

/**
 * whether field domain is quantiles
 */
export function isDomainQuantile(domain: any): domain is DomainQuantiles {
  return isPlainObject(domain) && Array.isArray(domain.quantiles) && Array.isArray(domain.z);
}

/**
 * get the domain at zoom
 */
export function getThresholdsFromQuantiles(
  quantiles: number[],
  buckets: number
): (number | undefined)[] {
  const thresholds = [];
  if (!Number.isFinite(buckets) || buckets < 1) {
    return [quantiles[0], quantiles[quantiles.length - 1]];
  }
  for (let i = 1; i < buckets; i++) {
    // position in sorted array
    const position = i / buckets;
    // @ts-ignore
    thresholds.push(d3Quantile(quantiles, position));
  }

  return thresholds;
}

/**
 * get the domain at zoom
 */
export function getDomainStepsbyZoom(domain: any[], steps: number[], z: number): any {
  const i = bisectLeft(steps, z);

  if (steps[i] === z) {
    // If z is an integer value exactly matching a step, return the corresponding domain
    return domain[i];
  }
  // Otherwise, return the next coarsest domain
  return domain[Math.max(i - 1, 0)];
}

type NumericValue = number | bigint;

type QuantileThreshold =
  | {kind: 'value'; value: NumericValue}
  | {kind: 'fraction'; lo: bigint; hi: bigint; numer: bigint; denom: bigint};

function asExactInteger(value: NumericValue): bigint | null {
  if (typeof value === 'bigint') return value;
  if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
  return BigInt(value);
}

function safeNumber(value: NumericValue): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const asNumber = Number(value);
  return Number.isSafeInteger(asNumber) && BigInt(asNumber) === value ? asNumber : null;
}

/** Exact rational for a binary64 fraction in (0, 1). */
function floatToRatio(value: number): {numer: bigint; denom: bigint} {
  const bytes = new DataView(new ArrayBuffer(8));
  bytes.setFloat64(0, value);
  const bits = bytes.getBigUint64(0);
  const exponent = Number((bits >> 52n) & 0x7ffn);
  const mantissa = bits & 0xfffffffffffffn;
  if (exponent === 0) return {numer: mantissa, denom: 1n << 1074n};
  const significand = (1n << 52n) | mantissa;
  const shift = exponent - 1023 - 52;
  if (shift >= 0) return {numer: significand << BigInt(shift), denom: 1n};
  return {numer: significand, denom: 1n << BigInt(-shift)};
}

/**
 * d3 quantile thresholds use numeric coercion, which throws on BigInt and collapses
 * adjacent integers above the safe-integer limit. Match d3 for safe values and compare
 * the rest against the exact interpolated threshold.
 */
function quantileThreshold(sorted: NumericValue[], p: number): QuantileThreshold | undefined {
  const n = sorted.length;
  if (!n) return undefined;
  if (!(p > 0) || n < 2) return {kind: 'value', value: sorted[0]};
  if (p >= 1) return {kind: 'value', value: sorted[n - 1]};
  const index = (n - 1) * p;
  const lowerIndex = Math.floor(index);
  const fraction = index - lowerIndex;
  const lower = sorted[lowerIndex];
  const upper = sorted[lowerIndex + 1];
  if (fraction === 0) return {kind: 'value', value: lower};
  const lowerNumber = safeNumber(lower);
  const upperNumber = safeNumber(upper);
  if (lowerNumber !== null && upperNumber !== null) {
    return {kind: 'value', value: lowerNumber + (upperNumber - lowerNumber) * fraction};
  }
  const lo = asExactInteger(lower);
  const hi = asExactInteger(upper);
  if (lo !== null && hi !== null && lo === hi) return {kind: 'value', value: lower};
  if (lo === null || hi === null) {
    return {
      kind: 'value',
      value: Number(lower) + (Number(upper) - Number(lower)) * fraction
    };
  }
  const ratio = floatToRatio(fraction);
  return {kind: 'fraction', lo, hi, numer: ratio.numer, denom: ratio.denom};
}

function thresholdGreaterThan(
  threshold: QuantileThreshold | undefined,
  value: NumericValue
): boolean {
  if (!threshold) return false;
  if (threshold.kind === 'value') return compareNumeric(threshold.value, value) > 0;
  const exact = asExactInteger(value);
  if (exact === null) {
    const fraction = Number(threshold.numer) / Number(threshold.denom);
    return (
      Number(threshold.lo) + Number(threshold.hi - threshold.lo) * fraction > (value as number)
    );
  }
  // threshold = lo + (hi - lo) * numer / denom is above value when this holds.
  return (threshold.hi - threshold.lo) * threshold.numer > (exact - threshold.lo) * threshold.denom;
}

function bisectThresholds(thresholds: QuantileThreshold[], value: NumericValue): number {
  let lower = 0;
  let upper = thresholds.length;
  while (lower < upper) {
    const mid = (lower + upper) >>> 1;
    if (thresholdGreaterThan(thresholds[mid], value)) upper = mid;
    else lower = mid + 1;
  }
  return lower;
}

function acceptQuantileValue(value: unknown): value is NumericValue {
  if (typeof value === 'bigint') return true;
  return typeof value === 'number' && !Number.isNaN(value);
}

function quantileTick(threshold: QuantileThreshold | undefined): NumericValue | undefined {
  if (!threshold) return undefined;
  if (threshold.kind === 'value') return threshold.value;
  const asNumber =
    Number(threshold.lo) +
    Number(threshold.hi - threshold.lo) * (Number(threshold.numer) / Number(threshold.denom));
  return Number.isFinite(asNumber) ? asNumber : threshold.lo;
}

/**
 * Quantile scale that accepts Arrow/GeoDataFrame Int64 values.
 * Safe integers follow d3-scale's interpolation. Larger integers stay exact.
 */
function createBigIntQuantileScale(
  values: readonly unknown[],
  colors: readonly unknown[] | Iterable<unknown>
): D3ScaleFunction {
  let domain: NumericValue[] = [];
  let range: unknown[] = [];
  let thresholds: QuantileThreshold[] = [];
  let unknown: unknown;

  function rescale() {
    const buckets = Math.max(1, range.length);
    thresholds = [];
    for (let bucket = 1; bucket < buckets; bucket++) {
      const threshold = quantileThreshold(domain, bucket / buckets);
      if (threshold) thresholds.push(threshold);
    }
    return scale;
  }

  const scale = ((value: unknown) => {
    if (value == null || !domain.length) return unknown;
    let numeric: NumericValue;
    if (typeof value === 'bigint') numeric = value;
    else if (typeof value === 'number') {
      if (Number.isNaN(value)) return unknown;
      numeric = value;
    } else {
      const coerced = Number(value);
      if (!Number.isFinite(coerced)) return unknown;
      numeric = coerced;
    }
    return range[bisectThresholds(thresholds, numeric)];
  }) as D3ScaleFunction;

  scale.domain = (...args: unknown[]) => {
    if (!args.length) return domain.slice();
    domain = [];
    const next = args[0] as Iterable<unknown> | undefined;
    if (next) {
      for (const value of next) {
        if (acceptQuantileValue(value)) domain.push(value);
      }
    }
    domain.sort(numberSort);
    return rescale();
  };

  scale.range = (...args: unknown[]) => {
    if (!args.length) return range.slice();
    range = Array.from((args[0] as Iterable<unknown>) || []);
    return rescale();
  };

  scale.invertExtent = (color: unknown) => {
    const index = range.indexOf(color);
    if (index < 0) return [NaN, NaN];
    return [
      index > 0 ? quantileTick(thresholds[index - 1]) : domain[0],
      index < thresholds.length ? quantileTick(thresholds[index]) : domain[domain.length - 1]
    ];
  };

  scale.unknown = (...args: unknown[]) => {
    if (!args.length) return unknown;
    unknown = args[0];
    return scale;
  };

  scale.quantiles = () => thresholds.map(quantileTick);
  scale.copy = () => createBigIntQuantileScale(domain, range).unknown(unknown);

  scale.domain(values);
  scale.range(colors);
  return scale;
}

/**
 * Get d3 scale function
 */
export function getScaleFunction(
  scale: string,
  range: any[] | IterableIterator<any>,
  domain: (number | undefined)[] | string[] | IterableIterator<any>,
  fixed?: boolean
): D3ScaleFunction {
  const domainValues = Array.isArray(domain) ? (domain as unknown[]) : null;
  if (
    !fixed &&
    scale === SCALE_TYPES.quantile &&
    domainValues?.some(value => typeof value === 'bigint')
  ) {
    const scaleFunction = createBigIntQuantileScale(domainValues, range);
    scaleFunction.scaleType = scale;
    return scaleFunction;
  }

  const scaleFunction = SCALE_FUNC[fixed ? 'linear' : scale]()
    .domain(domain)
    .range(fixed ? domain : range);
  scaleFunction.scaleType = fixed ? 'linear' : scale;
  return scaleFunction;
}

/**
 * Get threshold scale color labels
 */
function getThresholdLabels(
  scale: D3ScaleFunction,
  labelFormat: LabelFormat
): Omit<ColorBreak, 'data'>[] {
  const genLength = scale.range().length;
  return scale.range().map((d, i) => {
    const invert = scale.invertExtent(d);
    const inputs = [
      i === 0 ? null : reverseFormatNumber(labelFormat(invert[0])),
      i === genLength - 1 ? null : reverseFormatNumber(labelFormat(invert[1]))
    ];
    return {
      // raw value
      range: invert,
      // formatted value
      inputs,
      label:
        i === 0
          ? `Less than ${labelFormat(invert[1])}`
          : i === genLength - 1
          ? `${labelFormat(invert[0])} or more`
          : `${labelFormat(invert[0])} to ${labelFormat(invert[1])}`
    };
  });
}

/**
 * Get linear / quant scale color labels
 */
function getScaleLabels(
  scale: D3ScaleFunction,
  labelFormat: LabelFormat
): Omit<ColorBreak, 'data'>[] {
  return scale.range().map(d => {
    // @ts-ignore
    const invert = scale.invertExtent(d);
    const inputs = [
      reverseFormatNumber(labelFormat(invert[0])),
      reverseFormatNumber(labelFormat(invert[1]))
    ];

    return {
      label: `${labelFormat(invert[0])} to ${labelFormat(invert[1])}`,
      // raw value
      range: invert,
      // formatted value
      inputs
    };
  });
}

const customScaleLabelFormat = n => (n || n === 0 ? formatNumber(n, 'real') : 'no value');
/**
 * Get linear / quant scale color breaks
 */
export function getQuantLegends(scale: D3ScaleFunction, labelFormat: LabelFormat): ColorBreak[] {
  if (typeof scale.invertExtent !== 'function') {
    return [];
  }
  const thresholdLabelFormat = (n, type) =>
    n || n === 0 ? (labelFormat ? labelFormat(n) : formatNumber(n, type)) : 'no value';
  const labels =
    scale.scaleType === 'threshold' || scale.scaleType === SCALE_TYPES.jenks
      ? getThresholdLabels(scale, thresholdLabelFormat)
      : scale.scaleType === 'custom'
      ? getThresholdLabels(scale, customScaleLabelFormat)
      : getScaleLabels(scale, labelFormat);

  const data = scale.range();

  return labels.map((label, index) => ({
    data: Array.isArray(data[index]) ? rgbToHex(data[index] as RGBColor) : data[index],
    ...label
  }));
}

/**
 * Get ordinal color scale legends
 */
export function getOrdinalLegends(scale: D3ScaleFunction): ColorBreakOrdinal[] {
  const domain = scale.domain();
  const labels = scale.domain();
  const data = domain.map(scale);

  return data.map((datum, index) => ({
    data: isRgbColor(datum) ? rgbToHex(datum) : datum,
    label: labels[index]
  }));
}

const defaultFormat = d => d;

const getTimeLabelFormat = domain => {
  const formatter = getTimeWidgetHintFormatter(domain);
  return val => moment.utc(val).format(formatter);
};

function formatQuantileTick(value: unknown, fieldType?: string): string {
  if (typeof value === 'bigint') {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) && BigInt(asNumber) === value
      ? formatNumber(asNumber, fieldType)
      : value.toString();
  }
  return isNumber(value) ? formatNumber(value, fieldType) : 'no value';
}

export function getQuantLabelFormat(domain, fieldType) {
  // quant scale can only be assigned to linear Fields: real, timestamp, integer
  return fieldType === ALL_FIELD_TYPES.timestamp
    ? getTimeLabelFormat(domain)
    : !fieldType
    ? defaultFormat
    : n => formatQuantileTick(n, fieldType);
}

/**
 * Get legends for scale
 */
export function getLegendOfScale({
  scale,
  scaleType,
  labelFormat,
  fieldType
}: {
  scale?: D3ScaleFunction | null;
  scaleType: string;
  labelFormat?: LabelFormat;
  fieldType: string | null | undefined;
}): ColorBreak[] | ColorBreakOrdinal[] {
  if (!scale || scale.byZoom) {
    return [];
  }
  if (
    scaleType === SCALE_TYPES.ordinal ||
    scaleType === SCALE_TYPES.customOrdinal ||
    fieldType === ALL_FIELD_TYPES.string
  ) {
    return getOrdinalLegends(scale);
  }

  const formatLabel = labelFormat || getQuantLabelFormat(scale.domain(), fieldType);
  if (scaleType === SCALE_TYPES.jenks) {
    scale.scaleType = SCALE_TYPES.jenks;
  }

  return getQuantLegends(scale, formatLabel);
}

/**
 * Get color scale function
 */
export function getLayerColorScale({
  range,
  domain,
  scaleType,
  layer
}: {
  range: ColorRange | null | undefined;
  domain: VisualChannelDomain;
  scaleType: string;
  layer: Layer;
  isFixed?: boolean;
}): D3ScaleFunction | null {
  if (range && domain && scaleType) {
    return layer.getColorScale(scaleType, domain, range);
  }
  return null;
}

/**
 * Convert colorRange.colorMap into color breaks UI input
 */
export function initializeLayerColorMap(layer: Layer, visualChannel: VisualChannel): ColorMap {
  const domain = layer.config[visualChannel.domain];
  const range = layer.config.visConfig[visualChannel.range];
  const scaleType = layer.config[visualChannel.scale];
  const field = layer.config[visualChannel.field];

  const scale = getLayerColorScale({
    range,
    domain,
    scaleType,
    layer
  });

  const colorBreaks = getLegendOfScale({
    scale: scale?.byZoom ? scale(0) : scale,
    scaleType,
    fieldType: field.type
  });
  return colorBreaksToColorMap(colorBreaks);
}

/**
 * Get visual chanel scale function if it's based on zoom
 */
export function getVisualChannelScaleByZoom({
  scale,
  layer,
  mapState
}: {
  scale: D3ScaleFunction | null;
  layer: Layer;
  mapState?: MapState;
}): D3ScaleFunction | null {
  if (scale?.byZoom) {
    const z = layer.meta?.getZoom ? layer.meta.getZoom(mapState) : mapState?.zoom;
    scale = Number.isFinite(z) ? scale(z) : null;
  }
  return scale;
}

/**
 * Get categorical colorMap from colors and domain (unique values)
 */
export function getCategoricalColorMap(
  colors: string[],
  domain: (string | number | string[] | number[] | null)[]
): any {
  const uniqueValues = sortOrdinalValues(unique(domain));
  const colorMap = colors.map(color => [null, color]);

  if (colors.length === 0 || uniqueValues.length === 0) {
    return colorMap;
  }

  const lastIndex = colors.length - 1;
  const assignCount = Math.min(lastIndex, uniqueValues.length);

  // Assign first values one-to-one up to the penultimate color (if any)
  for (let i = 0; i < assignCount; i++) {
    // @ts-ignore tuple
    colorMap[i][0] = uniqueValues[i];
  }

  if (uniqueValues.length > colors.length) {
    // Aggregate the rest (including the value that would have gone to last color)
    // Build aggregated array incrementally to match legacy behavior
    const aggregatedValues: any[] = [];
    for (let i = lastIndex; i < uniqueValues.length; i++) {
      const value = uniqueValues[i];
      if (Array.isArray(value)) {
        // Spread array elements to match legacy flattening behavior
        aggregatedValues.push(...(value as any[]));
      } else {
        aggregatedValues.push(value);
      }
    }
    // @ts-ignore tuple
    colorMap[lastIndex][0] = aggregatedValues;
  } else if (uniqueValues.length === colors.length) {
    // Exactly one per color
    // @ts-ignore tuple
    colorMap[lastIndex][0] = uniqueValues[lastIndex];
  }

  // @ts-ignore tuple
  return colorMap;
}

/**
 * Get categorical colorBreaks from colorMap
 */
export function colorMapToCategoricalColorBreaks(
  colorMap?: ColorMap | null
): ColorBreakOrdinal[] | null {
  if (!colorMap) {
    return null;
  }
  const colorBreaks = colorMap.map(([value, color]) => {
    return {
      data: color,
      label: value
    };
  });

  return colorBreaks;
}

/**
 * create categorical colorMap from colorBreaks
 */
export function colorBreaksToCategoricalColorMap(colorBreaks: ColorBreakOrdinal[]): ColorMap {
  // colorMap: [string | string[], hexstring]
  const colors = uniq(colorBreaks.map(cb => cb.data));
  const values = uniq(colorBreaks.map(cb => cb.label));

  return getCategoricalColorMap(colors, values);
}

/**
 * Convert color breaks UI input into colorRange.colorMap
 */
export function colorBreaksToColorMap(colorBreaks: ColorBreak[] | ColorBreakOrdinal[]): ColorMap {
  const colorMap = colorBreaks.map((colorBreak, i) => {
    // [value, hex]
    return [
      colorBreak.inputs
        ? i === colorBreaks.length - 1
          ? null // last
          : colorBreak.inputs[1]
        : colorBreak.label,
      colorBreak.data
    ];
  });

  // @ts-ignore tuple
  return colorMap;
}

/**
 * Convert colorRange.colorMap into color breaks UI input
 */
export function colorMapToColorBreaks(colorMap?: ColorMap | null): ColorBreak[] | null {
  if (!colorMap) {
    return null;
  }
  const colorBreaks = colorMap.map(([value, color], i) => {
    const range =
      i === 0
        ? // first
          [-Infinity, value]
        : // last
        i === colorMap.length - 1
        ? [colorMap[i - 1][0], Infinity]
        : // else
          [colorMap[i - 1][0], value];
    return {
      data: color,
      range,
      inputs: range,
      label:
        // first
        i === 0
          ? `Less than ${value}`
          : // last
          i === colorMap.length - 1
          ? `${colorMap[i - 1][0]} or more`
          : `${colorMap[i - 1][0]} to ${value}`
    };
  });

  // @ts-ignore implement conversion for ordinal
  return colorBreaks;
}

/**
 * Whether color breaks is for numeric field
 */
export function isNumericColorBreaks(colorBreaks: unknown): colorBreaks is ColorBreak[] {
  return Boolean(Array.isArray(colorBreaks) && colorBreaks.length && colorBreaks[0].inputs);
}

// return domainMin, domainMax, histogramMean
export function getHistogramDomain({
  aggregatedBins,
  columnStats,
  dataset,
  fieldValueAccessor
}: {
  aggregatedBins?: Record<number, AggregatedBin>;
  columnStats?: FilterProps['columnStats'];
  dataset?: KeplerTable;
  fieldValueAccessor: (idx: unknown) => number;
}) {
  let domainMin = Number.POSITIVE_INFINITY;
  let domainMax = Number.NEGATIVE_INFINITY;
  let nValid = 0;
  let domainSum = 0;

  if (aggregatedBins) {
    Object.values(aggregatedBins).forEach(bin => {
      const val = bin.value;
      if (isNumber(val)) {
        if (val < domainMin) domainMin = val;
        if (val > domainMax) domainMax = val;
        domainSum += val;
        nValid += 1;
      }
    });
  } else {
    if (columnStats && columnStats.quantiles && columnStats.mean) {
      // no need to recalcuate min/max/mean if its already in columnStats
      return [
        columnStats.quantiles[0].value,
        columnStats.quantiles[columnStats.quantiles.length - 1].value,
        columnStats.mean
      ];
    }
    if (dataset && fieldValueAccessor) {
      dataset.allIndexes.forEach(x => {
        const val = fieldValueAccessor(x);
        if (isNumber(val)) {
          if (val < domainMin) domainMin = val;
          if (val > domainMax) domainMax = val;
          domainSum += val;
          nValid += 1;
        }
      });
    }
  }
  const histogramMean = nValid > 0 ? domainSum / nValid : 0;
  return [nValid > 0 ? domainMin : 0, nValid > 0 ? domainMax : 0, histogramMean];
}

export function resetCategoricalColorMapByIndex(colorMap: ColorMap, index: number): any {
  if (!colorMap) {
    return colorMap;
  }
  const newColorMap = colorMap.map((cm, i) => {
    if (i === index) {
      return [null, cm[1]];
    }
    return cm;
  });
  return newColorMap;
}

/**
 * select rest categorical values for a colorMap by its index
 */
export function selectRestCategoricalColorMapByIndex(
  colorMap: ColorMap | null,
  index: number,
  uniqueValues?: number[] | string[]
): ColorMap | undefined | null {
  if (!colorMap || !uniqueValues) {
    return colorMap;
  }

  // find unique values that has not been used in current colorMap
  const uniqValueDict = Object.fromEntries(uniqueValues.map(val => [val, false]));
  colorMap.forEach(cm => {
    toArray(cm[0]).forEach(v => {
      if (notNullorUndefined(v)) uniqValueDict[v] = true;
    });
  });
  const rest = Object.keys(uniqValueDict).filter(v => !uniqValueDict[v]);

  // use the not used unique values in the selected color map
  const newColorMap = colorMap.map((cm, i) => {
    if (i === index) {
      return [[...rest, ...toArray(cm[0])], cm[1]];
    }
    return cm;
  }) as ColorMap;

  return newColorMap;
}

/**
 * remove a categorical value from a colorMap by its index
 */
export function removeCategoricalValueFromColorMap(
  colorMap: ColorMap | null | undefined,
  item: number | string,
  index: number
): ColorMap | null | undefined {
  if (!colorMap) {
    return colorMap;
  }
  const newColorMap = colorMap.map((cm, i) => {
    if (i === index) {
      if (!notNullorUndefined(cm[0])) {
        return [null, cm[1]];
      }
      const currentUniqueValues = toArray(cm[0]);
      const updatedUniqueValues = currentUniqueValues.filter(v => v !== item);
      return [updatedUniqueValues, cm[1]];
    }
    return cm;
  }) as ColorMap;

  return newColorMap;
}

/**
 * add categorical values (from multisel dropdown) to a colorMap by its index
 */
export function addCategoricalValuesToColorMap(
  colorMap: ColorMap,
  items: (string | number)[],
  index: number
): ColorMap {
  if (!colorMap) {
    return colorMap;
  }

  const newColorMap = colorMap.map((cm, i) => {
    if (i === index) {
      if (!notNullorUndefined(cm[0])) {
        return [items, cm[1]];
      }
      const currentUniqueValues = toArray(cm[0]);
      const updatedUniqueValues = uniq(currentUniqueValues.concat(items));
      return [updatedUniqueValues, cm[1]];
    }
    // remove value from other colorMap
    const currentUniqueValues = cm[0];
    if (Array.isArray(currentUniqueValues)) {
      const updatedUniqueValues: string[] | number[] = (currentUniqueValues as any[]).filter(
        v => !items.includes(v)
      );
      return [updatedUniqueValues, cm[1]];
    } else if (notNullorUndefined(currentUniqueValues) && items.includes(currentUniqueValues)) {
      return [null, cm[1]];
    }

    return cm;
  }) as ColorMap;

  return newColorMap;
}

/**
 * get a color scale func for categorical (custom ordinal) scale
 */
export function getCategoricalColorScale(
  colorDomain: number[] | string[],
  colorRange: ColorRange,
  useRgb = true
): (categoryValue: string | number) => RGBColor | RGBAColor {
  const cMap = colorRange.colorMap
    ? colorRange.colorMap
    : getCategoricalColorMap(colorRange.colors, colorDomain);

  const range: number[][] = [];
  const domain: string[] = [];
  cMap.forEach(cm => {
    if (Array.isArray(cm[0])) {
      cm[0].forEach(val => {
        domain.push(val);
        range.push(useRgb ? hexToRgb(cm[1]) : cm[1]);
      });
    } else {
      domain.push(cm[0]);
      range.push(useRgb ? hexToRgb(cm[1]) : cm[1]);
    }
  });

  const scale = getScaleFunction(SCALE_TYPES.customOrdinal, range, domain, false);
  scale.unknown(NO_VALUE_COLOR);
  return scale as any;
}

/**
 * initialize customPalette by custom scale or customOrdinal scale
 */
export function initCustomPaletteByCustomScale({
  scale,
  field,
  ordinalDomain,
  range,
  colorBreaks
}: {
  scale: string;
  field?: Field;
  ordinalDomain?: number[] | string[];
  range: ColorRange;
  colorBreaks: ColorBreakOrdinal[] | null;
}): ColorUI['customPalette'] {
  const customPaletteName = `color.customPalette.${scale}.${field?.name || 'point-count'}`;
  // reuse range.colorMap if the field and scale not changed
  const reuseColorMap = range.colorMap && range.name === customPaletteName && range.type === scale;
  const colorMap = reuseColorMap
    ? range.colorMap
    : scale === SCALE_TYPES.customOrdinal && ordinalDomain
    ? getCategoricalColorMap(range.colors, ordinalDomain)
    : colorBreaks && isNumericColorBreaks(colorBreaks)
    ? colorBreaksToColorMap(colorBreaks)
    : null;
  const colors = reuseColorMap ? range.colors : colorMap ? colorMap.map(cm => cm[1]) : range.colors;

  // update custom breaks
  const customPalette: ColorUI['customPalette'] = {
    category: 'Custom',
    name: customPaletteName,
    type: scale,
    colorMap,
    colors: colors || []
  };

  return customPalette;
}
