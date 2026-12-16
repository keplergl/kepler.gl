// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {parseGeoJsonRawFeature, getGeojsonFeatureTypes} from '../geojson-layer/geojson-utils';
import {DataContainerInterface, getSampleContainerData, timeToUnixMilli} from '@kepler.gl/utils';
import {notNullorUndefined} from '@kepler.gl/common-utils';
import {getTripTimestampFormat, normalizeTripTimestamp} from './trip-timestamp';
import {Field} from '@kepler.gl/types';
import type {Feature, LineString} from 'geojson';
import {cutPolylineByMercatorBounds} from '@math.gl/polygon';
import {weakMapMemoize} from 'reselect';
import {bisector} from 'd3-array';
import {partition} from 'es-toolkit';

const crossesAntimeridian = weakMapMemoize(
  (points: number[][]) =>
    points.some((p, i) => Math.abs(p?.[0] - points[i - 1]?.[0]) > 180) &&
    // Preserve explicitly unwrapped routes.
    points.every(p => Math.abs(p?.[0]) <= 180 && Math.abs(p?.[1]) <= 90)
);

export function tripLongitudeOffset(points: number[][], index: number) {
  const delta = points[index]?.[0] - points[index - 1]?.[0];
  return Math.abs(delta) > 180 && crossesAntimeridian(points) ? -Math.sign(delta) * 360 : 0;
}

const cutTripPath = weakMapMemoize((points: number[][]) => {
  // Cut the source vertex index along with XYZ so new vertices can interpolate trip time.
  // Unwrap before cutting so a 180° leg keeps its authored direction in every world copy.
  let offset = 0;
  const xyzi = points.flatMap(([x, y, z], i) => {
    offset += tripLongitudeOffset(points, i);
    return [x + offset, y, z ?? 0, i];
  });
  return cutPolylineByMercatorBounds(xyzi, {size: 4}).flatMap(part => {
    const path = Array.from({length: part.length / 4}, (_, i) => part.slice(i * 4, i * 4 + 4));
    if (path.length < 2) return [];
    // Trips play in time order even when a return crossing closes a path at the seam.
    const atStart = p => p[0] === path[0][0] && p[1] === path[0][1] && p[2] === path[0][2];
    if (atStart(path[path.length - 1])) {
      const pivot = path.findIndex(p => !atStart(p));
      if (pivot > 0) return [path.slice(0, pivot + 1), path.slice(pivot)];
    }
    return [path];
  });
});

const pathByStart = bisector((path: number[][]) => path[0][3]);
const pointByVertex = bisector((point: number[]) => point[3]);

// Interpolate longitude on the same side of the cut as the rendered trail.
export function getTripLongitude(points: number[][], vertex: number, longitude: number) {
  if (!crossesAntimeridian(points)) return longitude;
  const paths = cutTripPath(points);
  const path = paths[pathByStart.right(paths, vertex) - 1];
  const end = pointByVertex.left(path, vertex, 1, path.length - 1);
  const from = path[end - 1];
  const to = path[end];
  // A seam point extremely close to an endpoint can round to the same source index.
  if (from[3] === to[3]) return to[0];
  const fraction = (vertex - from[3]) / (to[3] - from[3]);
  return from[0] + fraction * (to[0] - from[0]);
}

// A saved GeoJSON feature can have its own __source member.
export const TRIP_SEGMENT = Symbol('tripSegment');

// deck.gl sets longitude wrapping per layer. Cut trips need to keep +180 on the trail's edge.
export const getTripModelGroups = weakMapMemoize((features: Feature<LineString>[]) => {
  const [cut, uncut] = partition(features, f => crossesAntimeridian(f.geometry.coordinates));
  if (!cut.length || !uncut.length) return [{data: features, wrapLongitude: !cut.length}];
  return [
    {data: uncut, wrapLongitude: true},
    {data: cut, wrapLongitude: false}
  ];
});

export const getTripTrails = weakMapMemoize((features: Feature<LineString>[]) => {
  if (!features.some(f => crossesAntimeridian(f.geometry.coordinates))) return features;
  return features.flatMap((object, index) => {
    const points = object.geometry.coordinates;
    const paths = crossesAntimeridian(points) ? cutTripPath(points) : [null];
    // deck.gl uses __source.index to pick and count the original trip across all its parts.
    return paths.map(path => {
      const source = {object, index, path};
      return {...object, __source: source, [TRIP_SEGMENT]: source};
    });
  });
});

// Stroke attributes may be nested by vertex or packed with deck.gl's attribute size.
export function getTripVertexAccessor(accessor, packedSize?: number) {
  if (typeof accessor !== 'function') return accessor;
  const getSourceValues = weakMapMemoize(accessor);
  return (d, info) => {
    const segment = d[TRIP_SEGMENT];
    if (!segment?.path) return accessor(segment?.object ?? d, info);
    const values = getSourceValues(segment.object);
    if (Array.isArray(values?.[0])) {
      return segment.path.map(([, , , vertex]) => values[Math.floor(vertex)]);
    }
    if (packedSize && values?.length > packedSize) {
      const packed: number[] = [];
      for (const [, , , vertex] of segment.path) {
        const start = Math.floor(vertex) * packedSize;
        for (let i = 0; i < packedSize; i++) packed.push(values[start + i]);
      }
      return packed;
    }
    return values;
  };
}

/**
 * Parse geojson from string
 * @param {array} samples feature object values
 * @returns whether the geometry coordinates has length of 4
 */
export function coordHasLength4(samples): boolean {
  let hasLength4 = true;
  for (let i = 0; i < samples.length; i += 1) {
    hasLength4 =
      Array.isArray(samples[i]?.geometry?.coordinates) &&
      !samples[i].geometry.coordinates.find(c => c.length < 4);

    if (!hasLength4) {
      break;
    }
  }
  return hasLength4;
}

/**
 * Check if geojson features are trip layer animatable by meeting 3 conditions
 * @param dataContainer geojson feature objects container
 * @param {object} field array of geojson feature objects
 * @returns whether it is trip layer animatable
 */
export function isTripGeoJsonField(dataContainer: DataContainerInterface, field: Field): boolean {
  if (dataContainer.numRows() < 1) {
    return false;
  }

  const maxCount = 10000;
  const sampleRawFeatures =
    dataContainer.numRows() > maxCount
      ? getSampleContainerData(dataContainer, maxCount)
      : dataContainer;

  const features = sampleRawFeatures
    .mapIndex(field.valueAccessor)
    .map(rawFeature => parseGeoJsonRawFeature(rawFeature))
    .filter((feature): feature is Feature => feature?.geometry != null);
  const featureTypes = getGeojsonFeatureTypes(features);

  // condition 1: contain line string
  if (!featureTypes.line) {
    return false;
  }

  // condition 2:sample line strings contain 4 coordinates
  if (!coordHasLength4(features)) {
    return false;
  }

  const geom = features[0].geometry;
  if (!geom || geom.type === 'GeometryCollection' || !('coordinates' in geom)) {
    return false;
  }
  return Boolean(getTripTimestampFormat([geom.coordinates as number[][]]));
}

/**
 * Get unix timestamp from animatable geojson for deck.gl trip layer
 * @param dataToFeature array of geojson feature objects, can be null
 * @returns
 */
export function parseTripGeoJsonTimestamp(dataToFeature: any[]): {
  dataToTimeStamp: number[][];
  animationDomain: [number, number] | null;
} {
  const empty: {dataToTimeStamp: number[][]; animationDomain: null} = {
    dataToTimeStamp: [],
    animationDomain: null
  };
  const paths = dataToFeature
    .map(f => f?.geometry?.coordinates)
    .filter(path => path?.[0]?.length > 3);
  const analyzedType = getTripTimestampFormat(paths);
  if (!analyzedType) {
    return empty;
  }

  const {format} = analyzedType;
  const getTimeValue = coord =>
    coord && notNullorUndefined(coord[3])
      ? timeToUnixMilli(normalizeTripTimestamp(coord[3]), format)
      : null;

  const dataToTimeStamp: number[][] = dataToFeature.map(f =>
    f && f.geometry && Array.isArray(f.geometry.coordinates)
      ? f.geometry.coordinates.map(getTimeValue)
      : null
  );

  const animationDomain = getAnimationDomainFromTimestamps(dataToTimeStamp);

  return {dataToTimeStamp, animationDomain};
}

function findMinFromSorted(list: number[]) {
  // check if list is null since the default value [] will only be applied when the param is undefined
  return list?.find(d => notNullorUndefined(d) && Number.isFinite(d)) ?? null;
}

function findMaxFromSorted(list: number[] | null = []) {
  // Default [] only applies for undefined. Invalid trips are passed as null.
  if (!list) {
    return null;
  }
  let i = list.length - 1;
  while (i >= 0) {
    if (notNullorUndefined(list[i]) && Number.isFinite(list[i])) {
      return list[i];
    }
    i--;
  }
  return null;
}

export function getAnimationDomainFromTimestamps(dataToTimeStamp: number[][] = []) {
  return dataToTimeStamp.reduce(
    (accu: [number, number], tss) => {
      const tsMin = findMinFromSorted(tss);
      const tsMax = findMaxFromSorted(tss);
      if (
        notNullorUndefined(tsMin) &&
        notNullorUndefined(tsMax) &&
        Number.isFinite(tsMin) &&
        Number.isFinite(tsMax)
      ) {
        accu[0] = Math.min(accu[0], tsMin);
        accu[1] = Math.max(accu[1], tsMax);
      }
      return accu;
    },
    [Infinity, -Infinity]
  );
}
