// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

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
  return {
    data,
    getFilterValue: (row: T) => values.get(row.index)!,
    includes: (row: {index: number}, minimum: number) => {
      const value = values.get(row.index);
      return value !== undefined && value >= minimum;
    }
  };
}
