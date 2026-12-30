// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Geometry} from 'geojson';

type LngLat = [number, number];
type GeometryParts = {polygons: LngLat[][][]; lines: LngLat[][]; points: LngLat[]};
type WeightedSum = {weight: number; x: number; y: number};

// An area this small relative to the bounding box is rounding noise from a collapsed polygon.
const MIN_RELATIVE_AREA = 1e-12;

/** GeoJSON layers also draw numeric strings, so accept them here. Null and blanks are missing. */
export function toOrdinate(value: unknown): number {
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN;
}

function toLngLat(position: unknown): LngLat | null {
  if (!Array.isArray(position)) {
    return null;
  }
  const lng = toOrdinate(position[0]);
  const lat = toOrdinate(position[1]);
  return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
}

function toPath(positions: unknown): LngLat[] {
  return Array.isArray(positions)
    ? positions.map(toLngLat).filter((position): position is LngLat => position !== null)
    : [];
}

function toArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function collectParts(geometry: Geometry | null | undefined, parts: GeometryParts): void {
  switch (geometry?.type) {
    case 'Point':
      parts.points.push(...toPath([geometry.coordinates]));
      break;
    case 'MultiPoint':
      toPath(geometry.coordinates).forEach(point => parts.points.push(point));
      break;
    case 'LineString':
      parts.lines.push(toPath(geometry.coordinates));
      break;
    case 'MultiLineString':
      toArray(geometry.coordinates).forEach(line => parts.lines.push(toPath(line)));
      break;
    case 'Polygon':
      parts.polygons.push(toArray(geometry.coordinates).map(toPath));
      break;
    case 'MultiPolygon':
      toArray(geometry.coordinates).forEach(polygon =>
        parts.polygons.push(toArray(polygon).map(toPath))
      );
      break;
    case 'GeometryCollection':
      toArray(geometry.geometries).forEach(child => collectParts(child as Geometry, parts));
      break;
    default:
      break;
  }
}

function getExtent(positions: LngLat[], axis: 0 | 1, map = (value: number) => value) {
  let min = Infinity;
  let max = -Infinity;
  for (const position of positions) {
    const value = map(position[axis]);
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return max - min;
}

const toEastLongitude = (lng: number) => (lng < 0 ? lng + 360 : lng);

/**
 * Longitudes on both sides of the antimeridian are far apart as numbers. When measuring them
 * eastward from Greenwich gives a narrower shape, the shape crosses the antimeridian.
 */
function crossesAntimeridian(positions: LngLat[]): boolean {
  const width = getExtent(positions, 0);
  if (width <= 180) {
    return false;
  }
  const eastWidth = getExtent(positions, 0, toEastLongitude);
  // A world-wide box from -180 to 180 collapses to zero width, but does not cross.
  return eastWidth > 0 && eastWidth < width;
}

function getRingSum(ring: LngLat[], [originX, originY]: LngLat): WeightedSum {
  if (!ring.length) {
    return {weight: 0, x: 0, y: 0};
  }
  // Measure from the ring's own first position. A distant origin loses the area of a small ring.
  const [ringX, ringY] = ring[0];
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length; i++) {
    // Wrapping to the first position also closes unclosed rings.
    const next = ring[(i + 1) % ring.length];
    const x0 = ring[i][0] - ringX;
    const y0 = ring[i][1] - ringY;
    const x1 = next[0] - ringX;
    const y1 = next[1] - ringY;
    const cross = x0 * y1 - x1 * y0;
    area += cross / 2;
    x += ((x0 + x1) * cross) / 6;
    y += ((y0 + y1) * cross) / 6;
  }
  // Exports do not follow a consistent winding order, so orient every ring the same way.
  const sign = area < 0 ? -1 : 1;
  return {
    weight: area * sign,
    x: (x + (ringX - originX) * area) * sign,
    y: (y + (ringY - originY) * area) * sign
  };
}

function getAreaSum(polygons: LngLat[][][], origin: LngLat): WeightedSum {
  const total = {weight: 0, x: 0, y: 0};
  for (const rings of polygons) {
    rings.forEach((ring, index) => {
      const sum = getRingSum(ring, origin);
      const sign = index === 0 ? 1 : -1;
      total.weight += sum.weight * sign;
      total.x += sum.x * sign;
      total.y += sum.y * sign;
    });
  }
  return total;
}

/** Compare the area with the polygon's own bounds, so distant parts do not affect the result. */
function hasArea(rings: LngLat[][]): boolean {
  const shell = rings[0];
  if (!shell?.length) {
    return false;
  }
  const boundsArea = getExtent(shell, 0) * getExtent(shell, 1);
  return getAreaSum([rings], shell[0]).weight > boundsArea * MIN_RELATIVE_AREA;
}

function hasLength(line: LngLat[]): boolean {
  return line.some(([lng, lat]) => lng !== line[0][0] || lat !== line[0][1]);
}

function getLengthSum(lines: LngLat[][], [originX, originY]: LngLat): WeightedSum {
  const total = {weight: 0, x: 0, y: 0};
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1];
      const [x1, y1] = line[i];
      const length = Math.hypot(x1 - x0, y1 - y0);
      total.weight += length;
      total.x += ((x0 + x1) / 2 - originX) * length;
      total.y += ((y0 + y1) / 2 - originY) * length;
    }
  }
  return total;
}

function getPointSum(points: LngLat[], [originX, originY]: LngLat): WeightedSum {
  const total = {weight: points.length, x: 0, y: 0};
  for (const [x, y] of points) {
    total.x += x - originX;
    total.y += y - originY;
  }
  return total;
}

function getWeightedCentroid(
  positions: LngLat[],
  getSum: (origin: LngLat) => WeightedSum
): LngLat | null {
  if (!positions.length) {
    return null;
  }
  if (crossesAntimeridian(positions)) {
    // Positions are copies, so the source geometry is not changed.
    for (const position of positions) {
      position[0] = toEastLongitude(position[0]);
    }
  }
  // Sum relative to a nearby origin to keep precision for small shapes.
  const origin: LngLat = [positions[0][0], positions[0][1]];
  const {weight, x, y} = getSum(origin);
  const lng = origin[0] + x / weight;
  const lat = origin[1] + y / weight;
  return [lng > 180 ? lng - 360 : lng < -180 ? lng + 360 : lng, lat];
}

/**
 * Planar centroid of a GeoJSON geometry in degrees. Like PostGIS `ST_Centroid`, only the parts
 * with the highest dimension count: polygons are weighted by area, then lines by length, then
 * points equally. Collapsed polygons count as their outline. Ignored parts do not affect the
 * antimeridian check either.
 */
export function getGeometryCentroid(geometry: Geometry | null | undefined): LngLat | null {
  const parts: GeometryParts = {polygons: [], lines: [], points: []};
  collectParts(geometry, parts);

  const polygons = parts.polygons.filter(hasArea);
  if (polygons.length) {
    return getWeightedCentroid(polygons.flat(2), origin => getAreaSum(polygons, origin));
  }
  const outlines = [...parts.polygons.flat(), ...parts.lines];
  const lines = outlines.filter(hasLength);
  if (lines.length) {
    return getWeightedCentroid(lines.flat(), origin => getLengthSum(lines, origin));
  }
  const points = [...outlines.flat(), ...parts.points];
  return getWeightedCentroid(points, origin => getPointSum(points, origin));
}
