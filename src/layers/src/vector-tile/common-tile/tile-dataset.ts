// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Field as KeplerField} from '@kepler.gl/types';
import {quickInsertionSort} from '@kepler.gl/utils';

import IterableTileSet, {RowCountAccessor} from './iterable-tile-set';
import {pruneQuantiles} from './tile-utils';

export type Datum = number | string | null;

type RowValueAccessor<T> = (
  field: KeplerField,
  row: T extends Iterable<infer V> ? V : never
) => Datum;
type RowValueAccessorFactory<T> = (
  field?: KeplerField,
  indexKey?: number | null
) => RowValueAccessor<T>;

type TileAccessors<T, I extends Iterable<any> & object> = {
  getIterable: (tile: T) => I;
  getRowCount: RowCountAccessor<I>;
  getRowValue: RowValueAccessorFactory<I>;
};

/**
 * Per-tile stats, for caching
 */
type TileFieldStats = {
  extent?: [number, number];
  uniqueValues?: Set<Datum>;
};

/**
 * Stateful class offering dataset-style functions for the set of tiles.
 */
export default class TileDataset<
  T,
  I extends Iterable<any> & object = T extends Iterable<any> & object ? T : never
> {
  private accessors: TileAccessors<T, I>;
  private tiles: readonly T[];
  private tileSet: IterableTileSet<I>;
  private tileRows: readonly I[] = [];

  // Tile headers and coordinates can outlive a reload. Cache by decoded rows so
  // replacement content gets fresh statistics and evicted content can be collected.
  private tileStats = new WeakMap<I, Map<string, TileFieldStats>>();

  constructor(accessors: TileAccessors<T, I>, tiles?: readonly T[]) {
    this.accessors = accessors;
    this.tiles = [];
    this.tileSet = new IterableTileSet([], accessors.getRowCount);
    if (tiles) {
      this.updateTiles(tiles);
    }
  }

  /**
   * Update the set of tiles in the viewport
   */
  updateTiles(tiles: readonly T[]): void {
    const {getIterable, getRowCount} = this.accessors;
    this.tiles = tiles;
    this.tileRows = tiles.map(getIterable);
    this.tileSet = new IterableTileSet(this.tileRows, getRowCount);
  }

  /**
   * Return current tiles
   */
  getTiles(): readonly T[] {
    return this.tiles;
  }

  /**
   * Get the min/max domain of a field
   */
  getExtent(field: KeplerField, indexKey?: number | null): [number, number] {
    const accessor = this.accessors.getRowValue(field, indexKey);
    let min = Infinity;
    let max = -Infinity;

    for (const rows of this.tileRows) {
      const stats = this.getTileFieldStats(rows, field, indexKey);
      if (!('extent' in stats)) {
        stats.extent = getTileExtent(rows, field, accessor);
      }
      const {extent} = stats;
      if (extent) {
        if (extent[0] < min) min = extent[0];
        if (extent[1] > max) max = extent[1];
      }
    }
    return Number.isFinite(min) && Number.isFinite(max) ? [min, max] : [0, 0];
  }

  /**
   * Get a sample of field values to use in estimating quantiles
   */
  getQuantileSample(field: KeplerField, minRowCount = 1000, indexKey?: number | null): number[] {
    // TODO: There should be reasonable per-tile caching possible here
    const set = this.tileSet;
    const accessor = this.accessors.getRowValue(field, indexKey);
    const sample: number[] = [];
    const sampleStep = Math.max(Math.floor(set.rowCount / minRowCount), 1);
    let i = 0;
    for (const row of set) {
      if (++i === sampleStep) {
        const val = getNumericValue(accessor(field, row));
        if (val !== undefined) sample.push(val);
        i = 0;
      }
    }
    quickInsertionSort(sample);
    pruneQuantiles(sample);
    return sample;
  }

  /**
   * Get a set of unique values for a field
   */
  getUniqueValues(field: KeplerField, indexKey?: number | null): Datum[] {
    const accessor = this.accessors.getRowValue(field, indexKey);
    const uniques = new Set<Datum>();

    for (const rows of this.tileRows) {
      const stats = this.getTileFieldStats(rows, field, indexKey);
      stats.uniqueValues ??= getTileUniqueValues(rows, field, accessor);
      for (const val of stats.uniqueValues) {
        uniques.add(val);
      }
    }
    return [...uniques];
  }

  private getTileFieldStats(rows: I, field: KeplerField, indexKey?: number | null): TileFieldStats {
    let fields = this.tileStats.get(rows);
    if (!fields) {
      fields = new Map();
      this.tileStats.set(rows, fields);
    }
    const fieldKey = `${field.name}\0${indexKey ?? ''}`;
    let stats = fields.get(fieldKey);
    if (!stats) {
      stats = {};
      fields.set(fieldKey, stats);
    }
    return stats;
  }
}

// Inferred numeric fields may still contain strings in decoded tile features.
function getNumericValue(value: Datum): number | undefined {
  const numeric = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof numeric === 'number' && Number.isFinite(numeric) ? numeric : undefined;
}

/**
 * Get the min/max domain of a field in a given tile
 */
function getTileExtent<I extends Iterable<any>>(
  iterable: I,
  field: KeplerField,
  accessor: RowValueAccessor<I>
): [number, number] | undefined {
  let min = Infinity;
  let max = -Infinity;
  for (const row of iterable) {
    const val = getNumericValue(accessor(field, row));
    if (val === undefined) continue;
    if (val < min) min = val;
    if (val > max) max = val;
  }
  return Number.isFinite(min) && Number.isFinite(max) ? [min, max] : undefined;
}

/**
 * Get unique values for a field in a given tile
 */
function getTileUniqueValues<I extends Iterable<any>>(
  iterable: I,
  field: KeplerField,
  accessor: RowValueAccessor<I>,
  maxUniques = 20
): Set<Datum> {
  const uniques = new Set<Datum>();
  for (const row of iterable) {
    if (uniques.size >= maxUniques) return uniques;
    uniques.add(accessor(field, row));
  }
  return uniques;
}
