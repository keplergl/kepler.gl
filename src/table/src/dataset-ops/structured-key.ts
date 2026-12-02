// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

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

export function datasetMapKey(value: unknown): string | object {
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
