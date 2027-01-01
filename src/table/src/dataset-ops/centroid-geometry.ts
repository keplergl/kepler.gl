// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Geometry} from 'geojson';

type LngLat = [number, number];
type GeometryParts = {polygons: LngLat[][][]; lines: LngLat[][]; points: LngLat[]};
type WeightedSum = {weight: number; x: number; y: number};
/** A polygon, line or point reduced to its centroid, weight and longitude range. */
type Part = {weight: number; lng: number; lat: number; west: number; east: number};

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

function getRange(positions: LngLat[], axis: 0 | 1): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const position of positions) {
    const value = position[axis];
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return [min, max];
}

function getExtent(positions: LngLat[], axis: 0 | 1): number {
  const [min, max] = getRange(positions, axis);
  return max - min;
}

/** Whether continuous longitudes continue on both sides of 180, or of 180 plus full turns. */
function extendsAcrossAntimeridian(positions: LngLat[]): boolean {
  const [west, east] = getRange(positions, 0);
  return Math.ceil((east + 180) / 360) - Math.floor((west + 180) / 360) > 1;
}

/**
 * Longitudes jump by about 360 where a path crosses the antimeridian. Make them continuous, so
 * the path can extend past 180. An edge longer than 180 is taken as a crossing.
 */
function unwrapPath(path: LngLat[], isRing: boolean): LngLat[] {
  if (path.length < 2 || getExtent(path, 0) <= 180) {
    return path;
  }
  const unwrap = (isFullTurnCrossing: boolean): LngLat[] | null => {
    let turns = 0;
    const getTurn = (from: LngLat, to: LngLat) => {
      const jump = to[0] - from[0];
      const isCrossing = Math.abs(jump) > 180 && (isFullTurnCrossing || Math.abs(jump) !== 360);
      return isCrossing ? -Math.sign(jump) : 0;
    };
    const unwrapped = path.map((position, index): LngLat => {
      turns += index ? getTurn(path[index - 1], position) : 0;
      return [position[0] + turns * 360, position[1]];
    });
    const isClosed = !isRing || turns + getTurn(path[path.length - 1], path[0]) === 0;
    return isClosed && getExtent(unwrapped, 0) > 0 ? unwrapped : null;
  };
  // An edge of exactly 360 either crosses, or runs around the world like the edge of a polar cap
  // along the pole. A ring that stays on one side of the antimeridian has no reason to cross it.
  const crossing = unwrap(true);
  if (crossing && (!isRing || extendsAcrossAntimeridian(crossing))) {
    return crossing;
  }
  return unwrap(false) ?? crossing ?? path;
}

/** Unwrap the shell, then move each hole by full turns to where the shell is. */
function unwrapPolygon(rings: LngLat[][]): LngLat[][] {
  const [shell = [], ...holes] = rings.map(ring => unwrapPath(ring, true));
  const getCenter = (ring: LngLat[]) => {
    const [west, east] = getRange(ring, 0);
    return (west + east) / 2;
  };
  return [
    shell,
    ...holes.map(hole => {
      const turns = hole.length ? Math.round((getCenter(shell) - getCenter(hole)) / 360) : 0;
      return turns ? hole.map(([lng, lat]): LngLat => [lng + turns * 360, lat]) : hole;
    })
  ];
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

function getAreaSum(rings: LngLat[][], origin: LngLat): WeightedSum {
  const total = {weight: 0, x: 0, y: 0};
  rings.forEach((ring, index) => {
    const sum = getRingSum(ring, origin);
    const sign = index === 0 ? 1 : -1;
    total.weight += sum.weight * sign;
    total.x += sum.x * sign;
    total.y += sum.y * sign;
  });
  return total;
}

function getLengthSum(line: LngLat[], [originX, originY]: LngLat): WeightedSum {
  const total = {weight: 0, x: 0, y: 0};
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1];
    const [x1, y1] = line[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    total.weight += length;
    total.x += ((x0 + x1) / 2 - originX) * length;
    total.y += ((y0 + y1) / 2 - originY) * length;
  }
  return total;
}

function toPart(positions: LngLat[], {weight, x, y}: WeightedSum): Part {
  const [west, east] = getRange(positions, 0);
  // Sums are relative to the first position to keep precision for small shapes.
  const [originX, originY] = positions[0];
  return {weight, lng: originX + x / weight, lat: originY + y / weight, west, east};
}

/** Returns no part for a polygon without area. */
function getPolygonParts(polygon: LngLat[][]): Part[] {
  const rings = unwrapPolygon(polygon);
  const shell = rings[0];
  if (!shell.length) {
    return [];
  }
  const sum = getAreaSum(rings, shell[0]);
  // Compare with the polygon's own bounds, so distant parts do not affect the result.
  const boundsArea = getExtent(shell, 0) * getExtent(shell, 1);
  return sum.weight > boundsArea * MIN_RELATIVE_AREA ? [toPart(shell, sum)] : [];
}

/** Returns no part for a line without length. */
function getLineParts(line: LngLat[]): Part[] {
  if (!line.length) {
    return [];
  }
  const sum = getLengthSum(line, line[0]);
  return sum.weight > 0 ? [toPart(line, sum)] : [];
}

function normalizeLongitude(lng: number): number {
  return Math.abs(lng) > 180 ? lng - 360 * Math.round(lng / 360) : lng;
}

/**
 * Move whole parts by full turns so that parts on both sides of the antimeridian are next to each
 * other. This applies when parts meet at the antimeridian, or when all parts then fit within half
 * of the globe. Otherwise distant parts, like overseas territories, stay between -180 and 180.
 */
function arrangeParts(parts: Part[]): Part[] {
  if (parts.length < 2) {
    return parts;
  }
  const moveBy = (part: Part, offset: number): Part => ({
    ...part,
    lng: part.lng + offset,
    west: part.west + offset,
    east: part.east + offset
  });
  const sorted = parts
    .map(part => moveBy(part, -360 * Math.floor((part.west + 180) / 360)))
    .sort((a, b) => a.west - b.west);
  const east = sorted.reduce((max, part) => Math.max(max, part.east), -Infinity);

  // Start with the gap across the antimeridian, which needs no change and wins a tie.
  let covered = east - 360;
  let widestGap = sorted[0].west - covered;
  let first = 0;
  const isMeeting = east > 180 || widestGap <= 0;
  sorted.forEach((part, index) => {
    const gap = part.west - covered;
    if (gap > widestGap) {
      widestGap = gap;
      first = index;
    }
    covered = Math.max(covered, part.east);
  });
  if (widestGap >= 180 || (isMeeting && widestGap > 0)) {
    return sorted.map((part, index) => (index < first ? moveBy(part, 360) : part));
  }
  return parts.map(part => moveBy(part, normalizeLongitude(part.lng) - part.lng));
}

function getWeightedCentroid(parts: Part[]): LngLat {
  const arranged = arrangeParts(parts);
  const origin = arranged[0];
  let weight = 0;
  let x = 0;
  let y = 0;
  for (const part of arranged) {
    weight += part.weight;
    x += (part.lng - origin.lng) * part.weight;
    y += (part.lat - origin.lat) * part.weight;
  }
  const lng = origin.lng + x / weight;
  return [normalizeLongitude(lng), origin.lat + y / weight];
}

/**
 * Planar centroid of a GeoJSON geometry in degrees. Like PostGIS `ST_Centroid`, only the parts
 * with the highest dimension count: polygons are weighted by area, then lines by length, then
 * points equally. Collapsed polygons count as their outline. Ignored parts do not affect the
 * antimeridian handling either.
 */
export function getGeometryCentroid(geometry: Geometry | null | undefined): LngLat | null {
  const {polygons, lines, points}: GeometryParts = {polygons: [], lines: [], points: []};
  collectParts(geometry, {polygons, lines, points});

  const polygonParts = polygons.flatMap(getPolygonParts);
  if (polygonParts.length) {
    return getWeightedCentroid(polygonParts);
  }
  const outlines = polygons.flat();
  const lineParts = [
    ...outlines.map(ring => unwrapPath(ring, true)),
    ...lines.map(line => unwrapPath(line, false))
  ].flatMap(getLineParts);
  if (lineParts.length) {
    return getWeightedCentroid(lineParts);
  }
  const pointParts = [...outlines.flat(), ...lines.flat(), ...points].map(
    ([lng, lat]): Part => ({weight: 1, lng, lat, west: lng, east: lng})
  );
  return pointParts.length ? getWeightedCentroid(pointParts) : null;
}
