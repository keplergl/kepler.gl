// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import assert from 'assert';
import {format as d3Format} from 'd3-format';
import moment from 'moment-timezone';
import {StructRow} from 'apache-arrow';

import {convertGeoArrowGeometryToGeoJSON} from '@loaders.gl/gis';

import {
  ALL_FIELD_TYPES,
  TOOLTIP_FORMATS,
  TOOLTIP_FORMAT_TYPES,
  TOOLTIP_KEY,
  TooltipFormat
} from '@kepler.gl/constants';
import {notNullorUndefined} from '@kepler.gl/common-utils';
import {Field, Millisecond, ProtoDatasetField} from '@kepler.gl/types';

import {snapToMarks} from './plot';
import {isPlainObject} from './utils';
import {isArrowVector} from './arrow-data-container';

export type FieldFormatter = (value: any, field?: ProtoDatasetField) => string;

// We need threat latitude differently otherwise mercator project view throws
// a projection matrix error
// Uncaught Error: Pixel project matrix not invertible
// at WebMercatorViewport16.Viewport6 (viewport.js:81:13)
export const MAX_LATITUDE = 89.9;
export const MIN_LATITUDE = -89.9;
export const MAX_LONGITUDE = 180;
export const MIN_LONGITUDE = -180;

/**
 * Validates a latitude value.
 * Ensures that the latitude is within the defined minimum and maximum latitude bounds.
 * If the value is out of bounds, it returns the nearest bound value.
 * @param latitude - The latitude value to validate.
 * @returns The validated latitude value.
 */
export function validateLatitude(latitude: number | undefined): number {
  return validateCoordinate(latitude ?? 0, MIN_LATITUDE, MAX_LATITUDE);
}

/**
 * Validates a longitude value.
 * Ensures that the longitude is within the defined minimum and maximum longitude bounds.
 * If the value is out of bounds, it returns the nearest bound value.
 * @param longitude - The longitude value to validate.
 * @returns The validated longitude value.
 */
export function validateLongitude(longitude: number | undefined): number {
  return validateCoordinate(longitude ?? 0, MIN_LONGITUDE, MAX_LONGITUDE);
}

/**
 * Validates a coordinate value.
 * Ensures that the value is within the specified minimum and maximum bounds.
 * If the value is out of bounds, it returns the nearest bound value.
 * @param value - The coordinate value to validate.
 * @param minValue - The minimum bound for the value.
 * @param maxValue - The maximum bound for the value.
 * @returns The validated coordinate value.
 */
export function validateCoordinate(value: number, minValue: number, maxValue: number): number {
  if (value <= minValue) {
    return minValue;
  }
  if (value >= maxValue) {
    return maxValue;
  }

  return value;
}

/**
 * simple getting unique values of an array
 * Note: filters out null and undefined values
 *
 * @param values
 * @returns unique values
 */
export function unique<T>(values: T[]) {
  const results: T[] = [];
  const uniqueSet = new Set(values);
  uniqueSet.forEach(v => {
    if (notNullorUndefined(v)) {
      results.push(v);
    }
  });
  return results;
}

export function getLatLngBounds(
  points: number[][],
  idx: number,
  limit: [number, number]
): [number, number] | null {
  const lats = points
    .map(d => Number(Array.isArray(d)) && d[idx])
    .filter(Number.isFinite)
    .sort(numberSort);

  if (!lats.length) {
    return null;
  }

  // clamp to limit
  return [Math.max(lats[0], limit[0]), Math.min(lats[lats.length - 1], limit[1])];
}

export function clamp([min, max]: [number, number], val = 0): number {
  return val <= min ? min : val >= max ? max : val;
}

export function getSampleData(data, sampleSize = 500, getValue = d => d) {
  const sampleStep = Math.max(Math.floor(data.length / sampleSize), 1);
  const output: any[] = [];
  for (let i = 0; i < data.length; i += sampleStep) {
    output.push(getValue(data[i]));
  }

  return output;
}

// CSV inference takes the format from one row. Other ISO timestamps in the
// column can specify a different precision or zone.
const ISO_DATE_TIME_FORMAT = /^YYYY-MM?-DD?(?:[T ]|\[T\])HH?:mm?(?::ss?(?:\.S+)?)?Z{0,2}$/;
const ISO_ZONED_TIMESTAMP =
  /^\d{4}-\d{2}-(\d{2})([T ])\d{2}:\d{2}(?::\d{2}(?:\.(\d+))?)?(Z|[+-](?:[01]\d|2[0-3])(?::?[0-5]\d)?)$/;

/**
 * Convert different time format to unix milliseconds
 */
export function timeToUnixMilli(value: string | number | Date, format: string): Millisecond | null {
  if (notNullorUndefined(value)) {
    if (typeof value === 'string') {
      const timestamp = ISO_ZONED_TIMESTAMP.exec(value);
      if (timestamp && ISO_DATE_TIME_FORMAT.test(format)) {
        const [, day, separator, fraction, zone] = timestamp;
        // Date.parse accepts this standard form but can roll invalid month-end
        // dates forward. Validate those and other ISO variants with Moment.
        if (
          day <= '28' &&
          separator === 'T' &&
          (!fraction || fraction.length === 3) &&
          (zone === 'Z' || zone.includes(':'))
        ) {
          return Date.parse(value);
        }
        return moment.utc(value, moment.ISO_8601, true).valueOf();
      }
      return moment.utc(value, format).valueOf();
    }
    if (typeof value === 'number') {
      return format === 'x' ? value * 1000 : value;
    }
    if (value instanceof Date) {
      return value.valueOf();
    }
  }
  return null;
}

/**
 * Whether d is a number, this filtered out NaN as well
 */
export function isNumber(d: unknown): d is number {
  return Number.isFinite(d);
}

/** Project a live or JSON-encoded Int64 to Number for numeric operations. */
export function int64ToNumber(value: unknown): unknown {
  if (typeof value === 'bigint') return Number(value);
  // Saved maps encode only unsafe Int64/Uint64 values as decimal strings.
  if (typeof value === 'string' && /^-?[1-9]\d{15,19}$/.test(value)) {
    const integer = BigInt(value);
    const number = Number(integer);
    if (!Number.isSafeInteger(number) && integer >= -(1n << 63n) && integer < 1n << 64n) {
      return number;
    }
  }
  return value;
}

/**
 * whether object has property
 * @param {string} prop
 * @returns {boolean} - yes or no
 */
export function hasOwnProperty<X extends object, Y extends PropertyKey>(
  obj: X,
  prop: Y
): obj is X & Record<Y, unknown> {
  return Object.prototype.hasOwnProperty.call(obj, prop);
}

export function numberSort(a: number, b: number): number {
  return a - b;
}

export function getSortingFunction(fieldType: string): typeof numberSort | undefined {
  switch (fieldType) {
    case ALL_FIELD_TYPES.real:
    case ALL_FIELD_TYPES.integer:
    case ALL_FIELD_TYPES.timestamp:
      return numberSort;
    default:
      return undefined;
  }
}

/**
 * round number with exact number of decimals
 * return as a string
 */
export function preciseRound(num: number, decimals: number): string {
  // Coerce as the previous num * 10^decimals did: null -> '0.0', undefined -> 'NaN', '1.24' -> '1.2'
  const value = Number(num);
  if (!Number.isFinite(value)) {
    return value.toFixed(decimals);
  }
  // Shift the decimal point through the exponent instead of multiplying by 10^decimals, so
  // 1.005 rounds to 1.01 (1.005 * 100 is 100.49999999999999) without adding a bias term.
  // A bias of 10 / 100^decimals moved 1.24 up to 1.3 at one decimal.
  const sign = Math.sign(value);
  const [mantissa, exponent = '0'] = String(Math.abs(value)).split('e');
  const shifted = Number(`${mantissa}e${Number(exponent) + decimals}`);
  // Halves round away from zero with decimals (-1.25 -> -1.3). Whole numbers keep Math.round,
  // which rounds halves up (-2.5 -> -2), as before.
  const rounded = decimals > 0 ? sign * Math.round(shifted) : Math.round(sign * shifted);
  const [roundedMantissa, roundedExponent = '0'] = String(rounded).split('e');
  return Number(`${roundedMantissa}e${Number(roundedExponent) - decimals}`).toFixed(decimals);
}

/**
 * round a giving number at most 4 decimal places
 * e.g. 10 -> 10, 1.12345 -> 1.2345, 2.0 -> 2
 */
export function roundToFour(num: number): number {
  if (!Number.isFinite(num)) {
    return num;
  }
  // Shift the decimal point by changing the exponent, which avoids float noise from num * 1e4.
  // String(num) is in exponent form below 1e-6 and from 1e21 (e.g. 1e-7), so add to its exponent
  // instead of appending a second one
  const [mantissa, exponent = '0'] = String(num).split('e');
  const rounded = Math.round(Number(`${mantissa}e${Number(exponent) + 4}`));
  const [roundedMantissa, roundedExponent = '0'] = String(rounded).split('e');
  return Number(`${roundedMantissa}e${Number(roundedExponent) - 4}`);
}
/**
 * get number of decimals to round to for slider from step
 * @param step
 * @returns- number of decimal
 */
export function getRoundingDecimalFromStep(step: number): number {
  if (isNaN(step)) {
    assert('step is not a number');
    assert(step);
  }

  const stepStr = step.toString();

  // in case the step is a very small number e.g. 1e-7, return decimal e.g. 7 directly
  const splitExponential = stepStr.split('e-');
  if (splitExponential.length === 2) {
    const coeffZero = splitExponential[0].split('.');
    const coeffDecimal = coeffZero.length === 1 ? 0 : coeffZero[1].length;
    return parseInt(splitExponential[1], 10) + coeffDecimal;
  }

  const splitZero = stepStr.split('.');
  if (splitZero.length === 1) {
    return 0;
  }
  return splitZero[1].length;
}

/**
 * If marks is provided, snap to marks, if not normalize to step
 * @param val
 * @param minValue
 * @param step
 * @param marks
 */
export function normalizeSliderValue(
  val: number,
  minValue: number | undefined,
  step: number,
  marks?: number[] | null
): number {
  if (marks && marks.length) {
    // Use in slider, given a number and an array of numbers, return the nears number from the array
    return snapToMarks(val, marks);
  }

  return roundValToStep(minValue, step, val);
}

/**
 * round the value to step for the slider
 * @param minValue
 * @param step
 * @param val
 * @returns - rounded number
 */
export function roundValToStep(minValue: number | undefined, step: number, val: number): number {
  if (!isNumber(step) || !isNumber(minValue)) {
    return val;
  }

  const decimal = getRoundingDecimalFromStep(step);
  const steps = Math.floor((val - minValue) / step);
  let remain = val - (steps * step + minValue);

  // has to round because javascript turns 0.1 into 0.9999999999999987
  remain = Number(preciseRound(remain, 8));

  let closest: number;
  if (remain === 0) {
    closest = val;
  } else if (remain < step / 2) {
    closest = steps * step + minValue;
  } else {
    closest = (steps + 1) * step + minValue;
  }

  // precise round return a string rounded to the defined decimal
  const rounded = preciseRound(closest, decimal);

  return Number(rounded);
}

/**
 * Get the value format based on field and format options
 * Used in render tooltip value
 */
export const defaultFormatter: FieldFormatter = v => (notNullorUndefined(v) ? String(v) : '');

export const floatFormatter = v => (isNumber(v) ? String(roundToFour(v)) : '');

/**
 * Transforms a WKB in Uint8Array form into a hex WKB string.
 * @param uint8Array WKB in Uint8Array form.
 * @returns hex WKB string.
 */
export function uint8ArrayToHex(data: Uint8Array): string {
  return Array.from(data)
    .map(byte => (byte as any).toString(16).padStart(2, '0'))
    .join('');
}

export const FIELD_DISPLAY_FORMAT: {
  [key: string]: FieldFormatter;
} = {
  [ALL_FIELD_TYPES.string]: defaultFormatter,
  [ALL_FIELD_TYPES.timestamp]: defaultFormatter,
  [ALL_FIELD_TYPES.integer]: defaultFormatter,
  [ALL_FIELD_TYPES.real]: defaultFormatter,
  [ALL_FIELD_TYPES.boolean]: defaultFormatter,
  [ALL_FIELD_TYPES.date]: defaultFormatter,
  [ALL_FIELD_TYPES.geojson]: d =>
    typeof d === 'string'
      ? d
      : isPlainObject(d)
      ? JSON.stringify(d)
      : Array.isArray(d)
      ? `[${String(d)}]`
      : '',
  [ALL_FIELD_TYPES.geoarrow]: (data, field) => {
    if (
      data instanceof StructRow &&
      field?.metadata?.get('ARROW:extension:name') === 'geoarrow.point'
    ) {
      const {x, y, z} = data.toJSON();
      const coordinates = [x, y];
      if (z != null) coordinates.push(z);
      return JSON.stringify({type: 'Point', coordinates});
    }
    if (isArrowVector(data)) {
      try {
        const encoding = field?.metadata?.get('ARROW:extension:name');
        if (encoding) {
          const geometry = convertGeoArrowGeometryToGeoJSON(data, encoding);
          return JSON.stringify(geometry);
        }
      } catch (error) {
        // ignore for now
      }
    } else if (data instanceof Uint8Array) {
      return uint8ArrayToHex(data);
    }
    return data;
  },
  [ALL_FIELD_TYPES.object]: (value: any) => {
    try {
      return JSON.stringify(value);
    } catch (e) {
      return String(value);
    }
  },
  [ALL_FIELD_TYPES.array]: d => JSON.stringify(d),
  [ALL_FIELD_TYPES.h3]: defaultFormatter
};

/**
 * Parse field value and type and return a string representation
 */
export const parseFieldValue = (value: any, type: string, field?: Field): string => {
  if (!notNullorUndefined(value)) {
    return '';
  }
  // BigInt values cannot be serialized with JSON.stringify() directly
  // We need to explicitly convert them to strings using .toString()
  // See: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt#use_within_json
  if (typeof value === 'bigint') {
    return value.toString();
  }
  return FIELD_DISPLAY_FORMAT[type] ? FIELD_DISPLAY_FORMAT[type](value, field) : String(value);
};

/**
 * Get the value format based on field and format options
 * Used in render tooltip value
 * @param format
 * @param field
 */
export function getFormatter(
  format?: string | Record<string, string> | null,
  field?: Field,
  timezone?: string | null
): FieldFormatter {
  if (!format) {
    return defaultFormatter;
  }
  const tooltipFormat = Object.values(TOOLTIP_FORMATS).find(f => f[TOOLTIP_KEY] === format);

  if (tooltipFormat) {
    return applyDefaultFormat(tooltipFormat as TooltipFormat, timezone);
  } else if (typeof format === 'string' && field) {
    return applyCustomFormat(format, field, timezone);
  }

  return defaultFormatter;
}

export function getColumnFormatter(
  field: Pick<Field, 'type'> & Partial<Pick<Field, 'format' | 'displayFormat'>>
): FieldFormatter {
  const {format, displayFormat} = field;

  if (!format && !displayFormat) {
    return FIELD_DISPLAY_FORMAT[field.type];
  }
  const tooltipFormat = Object.values(TOOLTIP_FORMATS).find(f => f[TOOLTIP_KEY] === displayFormat);

  if (tooltipFormat) {
    return applyDefaultFormat(tooltipFormat);
  } else if (typeof displayFormat === 'string' && field) {
    return applyCustomFormat(displayFormat, field);
  } else if (typeof displayFormat === 'object') {
    return applyValueMap(displayFormat);
  }

  return defaultFormatter;
}

export function applyValueMap(format) {
  return v => format[v];
}

export function applyDefaultFormat(
  tooltipFormat: TooltipFormat,
  timezone?: string | null
): (v: any) => string {
  if (!tooltipFormat || !tooltipFormat.format) {
    return defaultFormatter;
  }

  switch (tooltipFormat.type) {
    case TOOLTIP_FORMAT_TYPES.DECIMAL:
      return formatNumeric(tooltipFormat.format);
    case TOOLTIP_FORMAT_TYPES.DATE:
    case TOOLTIP_FORMAT_TYPES.DATE_TIME:
      return datetimeFormatter(timezone)(tooltipFormat.format);
    case TOOLTIP_FORMAT_TYPES.PERCENTAGE: {
      const format = formatNumeric(TOOLTIP_FORMATS.DECIMAL_DECIMAL_FIXED_2.format);
      return v => `${format(v)}%`;
    }
    case TOOLTIP_FORMAT_TYPES.BOOLEAN:
      return getBooleanFormatter(tooltipFormat.format);
    default:
      return defaultFormatter;
  }
}

export function getBooleanFormatter(format: string): FieldFormatter {
  switch (format) {
    case '01':
      return (v: boolean) => (v ? '1' : '0');
    case 'yn':
      return (v: boolean) => (v ? 'yes' : 'no');
    default:
      return defaultFormatter;
  }
}
// Allow user to specify custom tooltip format via config
export function applyCustomFormat(
  format,
  field: {type?: string},
  timezone?: string | null
): FieldFormatter {
  switch (field.type) {
    case ALL_FIELD_TYPES.real:
    case ALL_FIELD_TYPES.integer:
      return formatNumeric(format);
    case ALL_FIELD_TYPES.date:
    case ALL_FIELD_TYPES.timestamp:
      return datetimeFormatter(timezone)(format);
    default:
      return v => v;
  }
}

/** d3-format cannot take BigInt; Int64 table cells are still raw bigint from valueAt. */
function formatNumeric(spec: string): FieldFormatter {
  const format = d3Format(spec);
  return v => format(Number(v));
}

function formatLargeNumber(n) {
  // SI-prefix with 4 significant digits
  return d3Format('.4~s')(n);
}

export function formatNumber(n: number, type?: string): string {
  switch (type) {
    case ALL_FIELD_TYPES.integer:
      if (n < 0) {
        return `-${formatNumber(-n, 'integer')}`;
      }
      if (n < 1000) {
        return `${Math.round(n)}`;
      }
      if (n < 10 * 1000) {
        return d3Format(',')(Math.round(n));
      }
      return formatLargeNumber(n);
    case ALL_FIELD_TYPES.real:
      if (n < 0) {
        return `-${formatNumber(-n, 'number')}`;
      }
      if (n < 1000) {
        return d3Format('.4~r')(n);
      }
      if (n < 10 * 1000) {
        return d3Format(',.2~f')(n);
      }
      return formatLargeNumber(n);

    default:
      return formatNumber(n, 'real');
  }
}

// SI prefix -> power of ten
const transformation = {
  Y: 24,
  Z: 21,
  E: 18,
  P: 15,
  T: 12,
  G: 9,
  M: 6,
  k: 3,
  h: 2,
  da: 1,
  d: -1,
  c: -2,
  m: -3,
  // d3-format writes micro as 'µ' (U+00B5), not the Greek letter 'μ' (U+03BC)
  µ: -6,
  μ: -6,
  n: -9,
  p: -12,
  f: -15,
  a: -18,
  z: -21,
  y: -24
};

/**
 * Multiply by 10^exponent by shifting the decimal exponent, so that '1.001k' gives 1001
 * (1.001 * 1000 is 1000.9999999999999)
 */
function shiftDecimal(value: number, exponent: number): number {
  if (!Number.isFinite(value)) {
    return value * Math.pow(10, exponent);
  }
  const [mantissa, valueExponent] = value.toExponential().split('e');
  return Number(`${mantissa}e${Number(valueExponent) + exponent}`);
}

/**
 * Convert a formatted number from string back to number
 */
export function reverseFormatNumber(str: string): number {
  let returnValue: number | null = null;
  // d3-format writes negative numbers with the minus sign U+2212 ('−1.5k'), which parseFloat rejects
  const strNum = str
    .trim()
    .replace(/,/g, '')
    .replace(/\u2212/g, '-');
  Object.entries(transformation).forEach(d => {
    if (strNum.includes(d[0])) {
      returnValue = shiftDecimal(parseFloat(strNum), d[1]);
      return true;
    }
    return false;
  });

  // if no transformer found, convert to nuber regardless
  return returnValue === null ? Number(strNum) : returnValue;
}

/**
 * Format epoch milliseconds with a format string
 * @type timezone
 */
export function datetimeFormatter(
  timezone?: string | null
): (format?: string) => (ts: number) => string {
  // return empty string for missing values, while preserving Unix epoch zero
  return format => ts =>
    ts || ts === 0
      ? timezone
        ? moment.utc(ts).tz(timezone).format(format)
        : moment.utc(ts).format(format)
      : '';
}
