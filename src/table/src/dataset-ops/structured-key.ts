// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {Field} from '@kepler.gl/types';
import {timeToUnixMilli} from '@kepler.gl/utils';
import {isPlainObject} from 'es-toolkit';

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

export type DatasetMapKey = string | number | object;

export function datasetMapKey(value: unknown, field?: Field): DatasetMapKey {
  if (field?.type === ALL_FIELD_TYPES.timestamp) {
    const time = timeToUnixMilli(value as string | number | Date, field.format || '');
    if (time !== null && Number.isFinite(time)) {
      return time;
    }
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
