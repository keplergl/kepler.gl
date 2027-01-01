// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import type {Field} from '@kepler.gl/types';
import {timeToUnixMilli} from '@kepler.gl/utils';
import {isPlainObject, memoize} from 'es-toolkit';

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

function datasetMapKey(value: unknown): string | object {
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

const ISO_FIELD_FORMAT = /^YYYY-MM?-DD?(?:[T ]|\[T\])HH?:mm?(?::ss?(?:\.S+)?)?Z{0,2}$/;
const ZONED_ISO =
  /^(\d{4}-\d{2}-\d{2}[T ](?:[01]\d|2[0-3]):\d{2}:\d{2})(?:\.(\d+))?(Z|[+-](?:(?:0\d|1[0-3]):?[0-5]\d|14:?00))$/;

export function getDatasetMapKey(...fields: Field[]) {
  if (
    !fields.every(
      f => f.type === ALL_FIELD_TYPES.timestamp && (!f.format || ISO_FIELD_FORMAT.test(f.format))
    )
  ) {
    return datasetMapKey;
  }
  const stringKey = memoize((value: string) => {
    const iso = ZONED_ISO.exec(value);
    if (iso) {
      // Normalize the whole second with the same UTC conversion as time statistics.
      // Keep fractional digits exact, including precision beyond milliseconds.
      const [, second, fraction = '', zone] = iso;
      const time = timeToUnixMilli(second + zone, 'YYYY-MM-DDTHH:mm:ssZ');
      if (Number.isFinite(time))
        return `${STRUCTURED_PREFIX}time:${time}:${fraction.replace(/0+$/, '')}`;
    }
    return datasetMapKey(value);
  });
  return (value: unknown) => (typeof value === 'string' ? stringKey(value) : datasetMapKey(value));
}
