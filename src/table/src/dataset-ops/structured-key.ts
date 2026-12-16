// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {Field} from '@kepler.gl/types';
import {timeToUnixMilli} from '@kepler.gl/utils';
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
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const FRACTIONAL_SECONDS = /(:\d{1,2}[.,]\d{3})(\d+)/;

function timestampKey(value: unknown, format: string): number | string | null {
  if (typeof value !== 'string') {
    const time = timeToUnixMilli(value as number | Date, format);
    return Number.isFinite(time) ? time : null;
  }

  // CSV inference can omit the offset and precision present in later ISO rows.
  const iso = (!format || ISO_FIELD_FORMAT.test(format)) && ISO_DATE_TIME.test(value);
  if (!iso && !format) return null;

  // Moment stores milliseconds. Keep the remaining digits as text so even long
  // fractions compare exactly across offsets and insignificant trailing zeros.
  const hasFractionalFormat = /:ss?[.,]S{4,}/.test(format);
  if (!iso && /S{4,}/.test(format) && !hasFractionalFormat) return null;
  const fraction = iso || hasFractionalFormat ? FRACTIONAL_SECONDS.exec(value) : null;
  const input = fraction ? value.replace(FRACTIONAL_SECONDS, '$1') : value;
  const parsed = moment.utc(input, iso ? moment.ISO_8601 : format, true);
  if (!parsed.isValid()) return null;

  const remainder = fraction?.[2].replace(/0+$/, '');
  if (remainder) {
    // ISO allows 24:00 only at exact midnight.
    if (parsed.parsingFlags().parsedDateParts[3] === 24) return null;
    return `${STRUCTURED_PREFIX}time:${parsed.valueOf()}:${remainder}`;
  }
  return parsed.valueOf();
}

export type DatasetMapKey = string | number | object;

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
