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
  // A quantile domain holds every value of the column, which can be more arguments than
  // Math.min(...values) accepts, so find the bounds in one pass instead.
  let min = values[0];
  let max = values[0];
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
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

/** A class of a color legend: its field values (categories) or value range (numbers). */
export type LegendClass = {values: unknown[]} | {extent: [number, number]};

/** Share of the distance to white used for the background behind a fill pattern. */
const FILL_PATTERN_BACKGROUND_LIGHTEN = 0.6;

/** Background color drawn behind a fill pattern of the given color. */
export function lightenFillPatternColor(color: number[]): number[] {
  const [r, g, b, a = 255] = color;
  return [...[r, g, b].map(c => Math.round(c + (255 - c) * FILL_PATTERN_BACKGROUND_LIGHTEN)), a];
}

function getPatternOfValue(
  value: unknown,
  patternClasses: PatternClass[],
  otherPattern: string
): string {
  const match = patternClasses.find(({values, extent}, index) => {
    if (values) {
      return values.includes(value as string | number);
    }
    if (!extent || typeof value !== 'number') {
      return false;
    }
    // Numeric classes own their lower bound; the last one also owns the upper bound.
    const isLast = index === patternClasses.length - 1;
    return value >= extent[0] && (value < extent[1] || (isLast && value === extent[1]));
  });
  return match?.pattern ?? otherPattern;
}

/**
 * Fill pattern of each color legend class when color and pattern classify the same field,
 * so one legend can show both. Returns null when a color class spans more than one
 * pattern: then the color and pattern legends must be shown apart.
 */
export function getPatternsOfLegendClasses(
  legendClasses: LegendClass[],
  patternClasses: PatternClass[],
  otherPattern: string
): string[] | null {
  // Class bounds come from separate scales; allow for floating-point roundoff where they
  // meet, measured at the size of the values being classified.
  const magnitude = Math.max(
    0,
    ...[...legendClasses, ...patternClasses]
      .flatMap(item => ('extent' in item && item.extent) || [])
      .filter(Number.isFinite)
      .map(Math.abs)
  );
  const tolerance = magnitude * Number.EPSILON * 16;
  const patterns: string[] = [];
  for (const legendClass of legendClasses) {
    if ('values' in legendClass) {
      const rowPatterns = new Set(
        legendClass.values.map(value => getPatternOfValue(value, patternClasses, otherPattern))
      );
      if (rowPatterns.size > 1) {
        return null;
      }
      patterns.push(rowPatterns.size ? [...rowPatterns][0] : otherPattern);
      continue;
    }
    const [min, max] = legendClass.extent;
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return null;
    }
    if (max - min <= tolerance) {
      // A class with no width, from repeated quantile thresholds or a constant field, holds
      // only its bound, which may belong to a later pattern class than one ending there.
      patterns.push(getPatternOfValue(max, patternClasses, otherPattern));
      continue;
    }
    const match = patternClasses.find(
      ({extent}) => extent && extent[0] <= min + tolerance && max <= extent[1] + tolerance
    );
    if (!match) {
      return null;
    }
    patterns.push(match.pattern);
  }
  return patterns;
}
