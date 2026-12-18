// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {SCALE_TYPES} from '@kepler.gl/constants';
import type {PatternMap, PatternRange} from '@kepler.gl/types';
import {getScaleFunction} from '@kepler.gl/utils';

/**
 * Field values grouped by fill pattern. Returns the saved assignment when there is one;
 * otherwise deals the domain's values out over the pattern list in turn, as the
 * automatic ordinal scale does.
 */
export function getPatternMap(domain: unknown, range: PatternRange | undefined): PatternMap {
  if (range?.patternMap) {
    return range.patternMap;
  }
  const patterns = range?.patterns ?? [];
  if (!patterns.length || !Array.isArray(domain)) {
    return [];
  }
  const groups: PatternMap = patterns.map(pattern => [[], pattern]);
  domain
    .filter(value => value !== null && value !== undefined)
    .forEach((value, index) => groups[index % patterns.length][0].push(value));
  return groups.filter(([values]) => values.length > 0);
}

/** One legend or editor row of a pattern channel. */
export type PatternClass = {
  pattern: string;
  /** Field values that use the pattern (categorical scales). */
  values?: (string | number)[];
  /** Lower and upper bound of the class (numeric scales). */
  extent?: [number, number];
};

/**
 * Rows of a pattern channel: value groups for categorical scales, value ranges for
 * numeric ones. Values outside every row use the layer's own pattern.
 */
export function getPatternClasses(
  scaleType: string,
  domain: unknown,
  range: PatternRange | undefined
): PatternClass[] {
  if (scaleType === SCALE_TYPES.ordinal || scaleType === SCALE_TYPES.customOrdinal) {
    const patternMap =
      scaleType === SCALE_TYPES.ordinal
        ? getPatternMap(domain, range && {...range, patternMap: null})
        : getPatternMap(domain, range);
    return patternMap.map(([values, pattern]) => ({pattern, values}));
  }
  const patterns = range?.patterns ?? [];
  const values = Array.isArray(domain)
    ? (domain as unknown[]).filter((value): value is number => Number.isFinite(value))
    : [];
  if (!patterns.length || !values.length) {
    return [];
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const scale = getScaleFunction(
    scaleType,
    patterns,
    scaleType === SCALE_TYPES.quantize ? [min, max] : values,
    false
  );
  const thresholds: number[] =
    scaleType === SCALE_TYPES.quantize ? scale.thresholds() : scale.quantiles();
  return patterns.map((pattern, index) => ({
    pattern,
    extent: [index === 0 ? min : thresholds[index - 1], thresholds[index] ?? max]
  }));
}
