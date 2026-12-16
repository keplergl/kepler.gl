// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {Field} from '@kepler.gl/types';
import {isPlainObject} from 'es-toolkit';
import moment from 'moment';

const STRUCTURED_PREFIX = '\0';

function orderJsonKeys(_key: string, value: unknown): unknown {
  if (isPlainObject(value)) {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map(key => [key, record[key]])
    );
  }
  return value;
}

const ISO_FIELD_FORMAT = /^YYYY-MM?-DD?(?:[T ]|\[T\])HH?:mm?(?::ss?(?:[.,]S+)?)?Z{0,2}$/;
const ISO_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?$/;
const FRACTIONAL_SECONDS = /(:\d{1,2}[.,]\d{3})(\d+)/;

// Express milliseconds as a significant integer and a decimal exponent. Shifting
// the exponent converts units without rounding a number or a long text fraction.
function epochKey(value: string, shift = 0): string | null {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match || (!match[2] && !match[3])) return null;

  const [, sign, whole, fraction = '', exponent = '0'] = match;
  const digits = (whole + fraction).replace(/^0+/, '');
  if (!digits) return STRUCTURED_PREFIX + 'time:0';
  const significant = digits.replace(/0+$/, '');
  const power =
    BigInt(exponent) + BigInt(shift - fraction.length + digits.length - significant.length);
  return `${STRUCTURED_PREFIX}time:${sign === '-' ? '-' : ''}${significant}e${power}`;
}

// The CSV analyzer uses M/D/YYYY H:m:s for both padded and unpadded cells.
// Match each token to its input width while keeping Moment's strict validation.
function calendarFormat(format: string, input: string): string {
  const separator = /([\s/:.,T-]+)/;
  const parts = input.split(separator);
  return format
    .split(separator)
    .map((token, i) =>
      /^[MDHhms]$/.test(token) && /^\d{2}$/.test(parts[i]) ? token + token : token
    )
    .join('');
}

function timestampKey(value: unknown, format: string): string | null {
  if (value instanceof Date) return epochKey(String(value.valueOf()));
  if (
    typeof value === 'number' ||
    (typeof value === 'string' && (format === 'x' || format === 'X'))
  ) {
    return epochKey(String(value), format === 'x' ? 3 : 0);
  }
  if (typeof value !== 'string') return null;

  // CSV inference can omit the offset and precision present in later ISO rows.
  const iso = (!format || ISO_FIELD_FORMAT.test(format)) && ISO_DATE_TIME.test(value);
  if (!iso && !format) return null;

  // Moment stores milliseconds. Keep the remaining digits as text so even long
  // fractions compare exactly across offsets and insignificant trailing zeros.
  const hasFractionalFormat = /:ss?[.,]S{4,}/.test(format);
  if (!iso && /S{4,}/.test(format) && !hasFractionalFormat) return null;
  const fraction = iso || hasFractionalFormat ? FRACTIONAL_SECONDS.exec(value) : null;
  const input = fraction ? value.replace(FRACTIONAL_SECONDS, '$1') : value;
  const parsed = moment.utc(input, iso ? moment.ISO_8601 : calendarFormat(format, input), true);
  const parts = parsed.parsingFlags().parsedDateParts;
  // With no year Moment supplies today's date for a clock-only value.
  if (!parsed.isValid() || parts[0] == null) return null;

  const remainder = fraction?.[2].replace(/0+$/, '');
  if (!remainder) return epochKey(String(parsed.valueOf()));
  if (parts[3] === 24) return null; // 24:00 is valid only at exact midnight.

  // The parsed millisecond is the floor even before 1970, so add the remainder.
  const scaledMillis = BigInt(String(parsed.valueOf()) + '0'.repeat(remainder.length));
  return epochKey(String(scaledMillis + BigInt(remainder)), -remainder.length);
}

export type DatasetMapKey = string | object;

export function datasetMapKey(value: unknown, field?: Field): DatasetMapKey {
  if (field?.type === ALL_FIELD_TYPES.timestamp) {
    const key = timestampKey(value, field.format || '');
    if (key !== null) return key;
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    (Array.isArray(value) || isPlainObject(value))
  ) {
    try {
      const json = JSON.stringify(value, orderJsonKeys);
      if (json !== undefined) {
        return STRUCTURED_PREFIX + json;
      }
    } catch {
      // Structured values supplied by embedders may not be valid JSON. Avoid
      // grouping unrelated values together when they cannot be serialized.
    }
    return value;
  }
  // Preserve scalar coercion, including number-to-string joins, without
  // allowing scalar text to impersonate a structured key.
  const scalar = typeof value === 'string' ? value : String(value);
  return scalar.startsWith(STRUCTURED_PREFIX) ? STRUCTURED_PREFIX + scalar : scalar;
}
