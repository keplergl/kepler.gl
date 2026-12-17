// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {PickingInfo} from '@deck.gl/core';
import type {ZarrAxisConfig, ZarrDimensionInfo, ZarrVariableInfo} from '@kepler.gl/constants';
import type {Slice} from 'zarrita';
import {formatZarrCoordinate, type ZarrAxis} from '@kepler.gl/table';
import type {ZarrRuntime} from './zarr-runtime';

type RenderedLayer = InstanceType<ZarrRuntime['DeckZarrLayer']>;
type TimePoint = {x: number; y: number | null};

export type ZarrTimeSeries = {
  variable: string;
  fixedDimensions: string[];
  read: (signal: AbortSignal) => Promise<TimePoint[]>;
};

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
  if (!time || !(forecast ? axis?.frames.length : time.values?.length)) return undefined;

  return (info: PickingInfo) => {
    if (!info.coordinate || !info.layer) return;
    let times = time.values;
    if (forecast && axis) {
      // Forecast frames can be sorted or ordinal. Match each valid time back
      // to its native lead index, with the selected reference time held fixed.
      times = [];
      for (const frame of axis.frames) {
        times[frame.selection[time.name]] = Date.parse(frame.label);
      }
    }
    const rendered = info.layer as RenderedLayer;
    if (!times || !rendered.state) return;
    const query = getPointTimeSeries(rendered.state, info.coordinate, time.name, times, options);
    if (query) info.object = {zarrTimeSeries: query};
  };
}

/** Resolve the point on the finest native grid, independently of map zoom. */
function getPointTimeSeries(
  state: RenderedLayer['state'],
  coordinate: number[],
  timeName: string,
  times: NonNullable<ZarrDimensionInfo['values']>,
  {variable, selection, nodataValue, get}: SeriesOptions
): ZarrTimeSeries | null {
  const array = state.arrays?.[0];
  const descriptor = state.tilesetDescriptor;
  const spatial = state.spatialDims;
  if (!array || !descriptor || !spatial) return null;
  const names = array.dimensionNames;
  if (!names?.every((name): name is string => typeof name === 'string')) return null;
  const t = names.indexOf(timeName);
  const x = names.indexOf(spatial[1]);
  const y = names.indexOf(spatial[0]);
  if (t < 0 || x < 0 || y < 0 || !times.length) return null;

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
  const fixedDimensions = variable.nonSpatialDims
    .filter(dim => dim.name !== timeName)
    .map(dim => `${dim.name} = ${formatZarrCoordinate(dim, selection[dim.name])}`);

  return {
    variable: variable.displayName || variable.name,
    fixedDimensions,
    async read(signal) {
      const points: TimePoint[] = [];
      // Zarrita starts all intersecting chunk reads immediately. Bound parallel
      // downloads and decoded memory without losing samples on long time axes.
      const batch = 4 * array.chunks[t];
      const length = Math.min(times.length, array.shape[t]);
      for (let start = 0; start < length; start += batch) {
        signal.throwIfAborted();
        const stop = Math.min(start + batch, length);
        const slice: (number | Slice)[] = indexes.map((index, i) =>
          i === t ? {start, stop, step: 1} : index
        );
        const {data} = await get(array, slice, {signal});
        signal.throwIfAborted();
        for (let i = start; i < stop; i++) {
          const time = times[i];
          if (typeof time !== 'number' || !Number.isFinite(new Date(time).getTime())) continue;
          const value = Number('get' in data ? data.get(i - start) : data[i - start]);
          points.push({x: time, y: Number.isFinite(value) && value !== nodataValue ? value : null});
        }
      }
      return points.sort((a, b) => a.x - b.x);
    }
  };
}
