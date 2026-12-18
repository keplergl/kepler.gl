// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {PickingInfo} from '@deck.gl/core';
import type {ZarrAxisConfig, ZarrDimensionInfo, ZarrVariableInfo} from '@kepler.gl/constants';
import type {Slice} from 'zarrita';
import {formatZarrCoordinate, type ZarrAxis} from '@kepler.gl/table';
import type {ZarrRuntime} from './zarr-runtime';

type RenderedLayer = InstanceType<ZarrRuntime['DeckZarrLayer']>;
type SeriesPoint = {x: number; y: number | null};

/** Values at one grid cell along one dimension, with every other dimension fixed. */
export type ZarrSeries = {
  variable: string;
  /** `time` charts epoch ms on x; `profile` charts a numeric vertical coordinate. */
  kind: 'time' | 'profile';
  dimension: string;
  units?: string;
  fixedDimensions: string[];
  /** Steps the read covers, and how many the dimension has in total. */
  window: {count: number; total: number};
  read: (signal: AbortSignal) => Promise<SeriesPoint[]>;
};
export type ZarrTimeSeries = ZarrSeries;

/** Pinned-tooltip queries a Zarr click can attach; each is optional. */
export type ZarrPointCharts = {zarrTimeSeries?: ZarrSeries; zarrProfile?: ZarrSeries};

const VERTICAL_STANDARD_NAMES = new Set([
  'depth',
  'height',
  'altitude',
  'air_pressure',
  'geopotential_height',
  'model_level_number',
  'atmosphere_hybrid_sigma_pressure_coordinate',
  'ocean_sigma_coordinate',
  'ocean_s_coordinate',
  'ocean_s_coordinate_g1',
  'ocean_s_coordinate_g2'
]);
const VERTICAL_NAMES =
  /^(depth[tuvw]?|z|zlev|lev|level|levels?|height|altitude|plev|pressure|isobaric\w*|nav_lev|st_ocean|sw_ocean|bottom_top)$/i;

/** The non-time dimension that holds vertical levels, from CF names or common conventions. */
export function findVerticalDimension(
  variable: ZarrVariableInfo,
  exclude?: string
): ZarrDimensionInfo | undefined {
  return variable.nonSpatialDims.find(
    dim =>
      dim.name !== exclude &&
      dim.size > 1 &&
      (dim.kind === undefined || dim.kind === 'number') &&
      (VERTICAL_STANDARD_NAMES.has(dim.standardName ?? '') || VERTICAL_NAMES.test(dim.name))
  );
}

/** Most samples a pin reads, so very long axes stay responsive. */
export const MAX_TIME_SERIES_POINTS = 2048;
/** Most time chunks a pin reads; each one downloads a whole spatial chunk. */
export const MAX_TIME_SERIES_CHUNKS = 128;

/**
 * Pick a contiguous run of at most `max` time steps, centred on the
 * displayed one when the axis is longer than that. With a time `chunk` size,
 * the run starts on a chunk boundary, so a window of N chunks' worth of steps
 * reads N chunks rather than straddling N + 1.
 */
export function getTimeWindow(
  length: number,
  current: number | undefined,
  max: number,
  chunk = 1
): {start: number; stop: number} {
  if (length <= max) return {start: 0, stop: length};
  const center = Number.isInteger(current)
    ? Math.min(Math.max(current as number, 0), length - 1)
    : 0;
  const start = Math.min(Math.max(center - Math.floor(max / 2), 0), length - max);
  // Moving the start forward by less than a chunk keeps the displayed step,
  // at least half a window in, inside a window of two chunks or more.
  const aligned = max >= 2 * chunk ? Math.ceil(start / chunk) * chunk : start;
  return {start: aligned, stop: start + max};
}

type SeriesOptions = {
  variable: ZarrVariableInfo;
  selection: Record<string, number>;
  nodataValue?: number;
  get: ZarrRuntime['get'];
};

/** Attach a query to the normal deck click so only mounting a pin starts the read. */
export function getTimeSeriesClickHandler(
  options: SeriesOptions,
  axisConfig: ZarrAxisConfig | undefined,
  axis: ZarrAxis | undefined
) {
  const {variable} = options;
  const forecast = axisConfig?.kind === 'forecast';
  const configured =
    axisConfig?.kind === 'dimension'
      ? variable.nonSpatialDims.find(
          dim => dim.name === axisConfig.dimension && dim.kind === 'time'
        )
      : undefined;
  const time = forecast
    ? variable.nonSpatialDims.find(dim => dim.name === axisConfig.leadTime)
    : configured ?? variable.timeDimension;
  const hasTime = Boolean(time && (forecast ? axis?.frames.length : time.values?.length));
  const vertical = findVerticalDimension(variable, time?.name);
  if (!hasTime && !vertical) return undefined;

  return (info: PickingInfo) => {
    if (!info.coordinate || !info.layer) return;
    const rendered = info.layer as RenderedLayer;
    if (!rendered.state) return;
    const charts: ZarrPointCharts = {};
    const profile =
      vertical &&
      getPointSeries(rendered.state, info.coordinate, options, {
        kind: 'profile',
        dimension: vertical,
        positions: vertical.values ?? Array.from({length: vertical.size}, (_, i) => i)
      });
    if (profile) charts.zarrProfile = profile;
    let times = hasTime && time ? time.values : undefined;
    if (time && hasTime && forecast && axis) {
      // Forecast frames can be sorted or ordinal. Match each valid time back
      // to its native lead index, with the selected reference time held fixed.
      times = [];
      for (const frame of axis.frames) {
        times[frame.selection[time.name]] = Date.parse(frame.label);
      }
    }
    const series =
      time &&
      times &&
      getPointSeries(rendered.state, info.coordinate, options, {
        kind: 'time',
        dimension: time,
        positions: times
      });
    if (series) charts.zarrTimeSeries = series;
    if (charts.zarrTimeSeries || charts.zarrProfile) info.object = charts;
  };
}

/** Resolve the point on the finest native grid, independently of map zoom. */
function getPointSeries(
  state: RenderedLayer['state'],
  coordinate: number[],
  {variable, selection, nodataValue, get}: SeriesOptions,
  {
    kind,
    dimension,
    positions
  }: {
    kind: ZarrSeries['kind'];
    dimension: ZarrDimensionInfo;
    positions: NonNullable<ZarrDimensionInfo['values']>;
  }
): ZarrSeries | null {
  const array = state.arrays?.[0];
  const descriptor = state.tilesetDescriptor;
  const spatial = state.spatialDims;
  if (!array || !descriptor || !spatial) return null;
  const names = array.dimensionNames;
  if (!names?.every((name): name is string => typeof name === 'string')) return null;
  const t = names.indexOf(dimension.name);
  const x = names.indexOf(spatial[1]);
  const y = names.indexOf(spatial[0]);
  if (t < 0 || x < 0 || y < 0 || !positions.length) return null;

  // Descriptor levels are coarsest first, while opened arrays are finest first.
  const level = descriptor.levels[descriptor.levels.length - 1];
  const {inverseTransform} = level.tileTransform(0, 0);
  const [lng, lat] = coordinate;
  let cell: number[] | undefined;
  // A geographic array may use 0..360 or be displayed in a wrapped world.
  for (const longitude of [lng, lng + 360, lng - 360]) {
    const [col, row] = inverseTransform(...descriptor.projectFrom4326(longitude, lat)).map(
      Math.floor
    );
    if (col >= 0 && row >= 0 && col < array.shape[x] && row < array.shape[y]) {
      cell = [col, row];
      break;
    }
  }
  if (!cell) return null;
  const indexes = names.map(name => selection[name]);
  indexes[x] = cell[0];
  indexes[y] = cell[1];
  if (indexes.some((index, i) => i !== t && !Number.isInteger(index))) return null;
  const length = Math.min(positions.length, array.shape[t]);
  const chunk = array.chunks[t];
  const range = getTimeWindow(
    length,
    selection[dimension.name],
    Math.min(MAX_TIME_SERIES_POINTS, MAX_TIME_SERIES_CHUNKS * chunk),
    chunk
  );
  const fixedDimensions = variable.nonSpatialDims
    .filter(dim => dim.name !== dimension.name)
    .map(dim => `${dim.name} = ${formatZarrCoordinate(dim, selection[dim.name])}`);

  return {
    variable: variable.displayName || variable.name,
    kind,
    dimension: dimension.name,
    ...(dimension.units && {units: dimension.units}),
    fixedDimensions,
    window: {count: range.stop - range.start, total: length},
    async read(signal) {
      const points: SeriesPoint[] = [];
      // Zarrita starts all intersecting chunk reads immediately. Bound parallel
      // downloads and decoded memory without losing samples on long axes.
      // Batches end on the chunk grid, so no read downloads a chunk twice.
      const batch = 4 * chunk;
      for (let start = range.start; start < range.stop; ) {
        signal.throwIfAborted();
        const stop = Math.min((Math.floor(start / batch) + 1) * batch, range.stop);
        const slice: (number | Slice)[] = indexes.map((index, i) =>
          i === t ? {start, stop, step: 1} : index
        );
        const {data} = await get(array, slice, {signal});
        signal.throwIfAborted();
        for (let i = start; i < stop; i++) {
          const position = positions[i];
          if (typeof position !== 'number' || !Number.isFinite(position)) continue;
          const value = Number('get' in data ? data.get(i - start) : data[i - start]);
          points.push({
            x: position,
            y: Number.isFinite(value) && value !== nodataValue ? value : null
          });
        }
        start = stop;
      }
      return points.sort((a, b) => a.x - b.x);
    }
  };
}
