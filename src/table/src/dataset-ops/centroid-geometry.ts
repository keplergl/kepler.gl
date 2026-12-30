// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Geometry} from 'geojson';

type LngLat = [number, number];
type GeometryParts = {polygons: LngLat[][][]; lines: LngLat[][]; points: LngLat[]};
type WeightedSum = {weight: number; x: number; y: number};

// An area this small relative to the bounding box is rounding noise from a collapsed polygon.
const MIN_RELATIVE_AREA = 1e-12;

/** GeoJSON layers also draw numeric strings, so accept them here. Null and blanks are missing. */
function toOrdinate(value: unknown): number {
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
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length; i++) {
    // Wrapping to the first position also closes unclosed rings.
    const next = ring[(i + 1) % ring.length];
    const x0 = ring[i][0] - originX;
    const y0 = ring[i][1] - originY;
    const x1 = next[0] - originX;
    const y1 = next[1] - originY;
    const cross = x0 * y1 - x1 * y0;
    area += cross / 2;
    x += ((x0 + x1) * cross) / 6;
    y += ((y0 + y1) * cross) / 6;
  }
  // Exports do not follow a consistent winding order, so orient every ring the same way.
  const sign = area < 0 ? -1 : 1;
  return {weight: area * sign, x: x * sign, y: y * sign};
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

/**
 * Planar centroid of a GeoJSON geometry in degrees. Like PostGIS `ST_Centroid`, only the parts
 * with the highest dimension count: polygons are weighted by area, then lines by length, then
 * points equally. Collapsed polygons fall back to their outline.
 */
export function getGeometryCentroid(geometry: Geometry | null | undefined): LngLat | null {
  const parts: GeometryParts = {polygons: [], lines: [], points: []};
  collectParts(geometry, parts);

  const rings = parts.polygons.flat();
  const positions = [...rings.flat(), ...parts.lines.flat(), ...parts.points];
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
  const minArea = getExtent(positions, 0) * getExtent(positions, 1) * MIN_RELATIVE_AREA;
  let sum = getAreaSum(parts.polygons, origin);
  if (!(sum.weight > minArea)) {
    sum = getLengthSum([...rings, ...parts.lines], origin);
  }
  if (!(sum.weight > 0)) {
    sum = {weight: positions.length, x: 0, y: 0};
    for (const [lng, lat] of positions) {
      sum.x += lng - origin[0];
      sum.y += lat - origin[1];
    }
  }

  const lng = origin[0] + sum.x / sum.weight;
  const lat = origin[1] + sum.y / sum.weight;
  return [lng > 180 ? lng - 360 : lng < -180 ? lng + 360 : lng, lat];
}
