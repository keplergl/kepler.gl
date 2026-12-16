// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import stableStringify from 'fast-json-stable-stringify';

/**
 * Generate a hash string based on number of character
 * @param {number} count
 * @returns {string} hash string
 */
export function generateHashId(count = 6): string {
  return Math.random().toString(36).substr(count);
}

// Keep structured keys distinct from scalar text containing the same JSON.
export const CHART_STRUCTURED_PREFIX = '\0';

export function chartCategoryKey(value: unknown): string {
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
        return CHART_STRUCTURED_PREFIX + stableStringify(value);
      } catch {
        // Keep the existing scalar conversion for non-JSON data, such as cyclic objects.
      }
    }
  }
  const scalar = String(value);
  return scalar.startsWith(CHART_STRUCTURED_PREFIX) ? CHART_STRUCTURED_PREFIX + scalar : scalar;
}
