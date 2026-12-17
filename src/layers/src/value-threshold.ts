// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {bisectLeft} from 'd3-array';

/** Prepare once per data/filter change. A pick's original row index survives filtering. */
export function prepareThreshold<T extends {index: number}>(rows: T[], read: (row: T) => unknown) {
  const data: T[] = [];
  const values = new Map<number, number>();
  for (const row of rows) {
    const value = read(row);
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    data.push(row);
    values.set(row.index, value);
  }
  // deck.gl uploads float32 attributes. Rank distinct values before upload so
  // a fractional water level cannot round onto the adjacent elevation.
  const sorted = Array.from(new Set(values.values())).sort((a, b) => a - b);
  const ranks = new Map(sorted.map((value, index) => [value, index]));
  return {
    rank: (row: T) => ranks.get(values.get(row.index)!)!,
    range: (minimum: number): [number, number] => [bisectLeft(sorted, minimum), sorted.length],
    data,
    getFilterValue: (row: T) => values.get(row.index)!,
    includes: (row: {index: number}, minimum: number) => {
      const value = values.get(row.index);
      return value !== undefined && value >= minimum;
    }
  };
}
