// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  cellToParent,
  h3GetResolution,
  h3IsValid,
  isCompleteWkb,
  latLngToCell
} from '@kepler.gl/common-utils';
import {booleanWithin} from '@turf/boolean-within';
import {parseSync} from '@loaders.gl/core';
import {WKBLoader, WKTLoader} from '@loaders.gl/wkt';
import type {Feature, Geometry, Position} from 'geojson';

import {toOrdinate} from './centroid-geometry';

const WKT_PREFIX_RE =
  /^\s*(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\s*[(ZME]/i;

function isLngLat(pos: unknown): pos is Position {
  return (
    Array.isArray(pos) &&
    pos.length >= 2 &&
    // Number() alone would read null and blank ordinates as 0.
    Number.isFinite(toOrdinate(pos[0])) &&
    Number.isFinite(toOrdinate(pos[1]))
  );
}

function collectPositions(node: unknown, out: number[][]): void {
  if (isLngLat(node)) {
    out.push([Number(node[0]), Number(node[1])]);
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectPositions(child, out);
    }
  }
}

/** Keep the existing decoder for ordinary WKB; decode collection envelopes here. */
function parseWkbGeometry(buffer: ArrayBuffer): Geometry | null {
  try {
    return WKBLoader.parseSync(buffer);
  } catch {
    // loaders.gl does not yet decode WKB GeometryCollection (type 7).
  }
  const view = new DataView(buffer);
  const header = (offset: number) => {
    const order = view.getUint8(offset);
    if (order !== 0 && order !== 1) throw new Error('Invalid WKB byte order');
    const littleEndian = order === 1;
    const rawType = view.getUint32(offset + 1, littleEndian);
    const type = rawType & 0x1fffffff;
    const kind = type % 1000;
    if (kind < 1 || kind > 7 || type >= 4000) throw new Error('Unsupported WKB type');
    const dimensions =
      2 +
      Number(Boolean(rawType & 0x80000000) || [1, 3].includes(Math.floor(type / 1000))) +
      Number(Boolean(rawType & 0x40000000) || [2, 3].includes(Math.floor(type / 1000)));
    return {kind, littleEndian, dimensions, start: offset + 5 + (rawType & 0x20000000 ? 4 : 0)};
  };
  const endOfGeometry = (offset: number, depth: number): number => {
    if (depth > 32) throw new Error('WKB nesting limit exceeded');
    const {kind, start, dimensions, littleEndian} = header(offset);
    let cursor = start;
    if (kind === 1) cursor += dimensions * 8;
    else {
      const count = view.getUint32(cursor, littleEndian);
      cursor += 4;
      if (kind === 2) cursor += count * dimensions * 8;
      else {
        if (count > (buffer.byteLength - cursor) / (kind === 3 ? 4 : 5))
          throw new Error('Truncated WKB');
        for (let i = 0; i < count; i++) {
          if (kind === 3) {
            const points = view.getUint32(cursor, littleEndian);
            cursor += 4 + points * dimensions * 8;
          } else cursor = endOfGeometry(cursor, depth + 1);
        }
      }
    }
    if (cursor > buffer.byteLength) throw new Error('Truncated WKB');
    return cursor;
  };
  const readGeometry = (offset: number, depth: number): {geometry: Geometry; end: number} => {
    if (depth > 32) throw new Error('WKB nesting limit exceeded');
    const {kind, start, littleEndian} = header(offset);
    if (kind !== 7) {
      const end = endOfGeometry(offset, depth);
      return {geometry: WKBLoader.parseSync(buffer.slice(offset, end)), end};
    }
    const count = view.getUint32(start, littleEndian);
    let cursor = start + 4;
    if (count > (buffer.byteLength - cursor) / 5) throw new Error('Truncated WKB');
    const geometries: Geometry[] = [];
    for (let i = 0; i < count; i++) {
      const child = readGeometry(cursor, depth + 1);
      geometries.push(child.geometry);
      cursor = child.end;
    }
    return {geometry: {type: 'GeometryCollection', geometries}, end: cursor};
  };
  try {
    if (header(0).kind !== 7) return null;
    const {geometry, end} = readGeometry(0, 0);
    return end === buffer.byteLength ? geometry : null;
  } catch {
    return null;
  }
}

export function parseGeometry(raw: unknown, allowBareCollection = false): Feature | null {
  if (raw == null) {
    return null;
  }
  if (
    raw instanceof ArrayBuffer ||
    (ArrayBuffer.isView(raw) && (raw as Uint8Array).BYTES_PER_ELEMENT === 1)
  ) {
    const buffer =
      raw instanceof ArrayBuffer
        ? raw
        : (raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
    return parseGeometry(parseWkbGeometry(buffer), allowBareCollection);
  }
  if (typeof raw === 'string') {
    // Embedded GeoParquet geometry is saved as hex WKB in map JSON.
    if (isCompleteWkb(raw)) {
      const bytes = new Uint8Array(raw.length / 2);
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(raw.slice(i * 2, i * 2 + 2), 16);
      }
      return parseGeometry(parseWkbGeometry(bytes.buffer), allowBareCollection);
    }
    try {
      return parseGeometry(
        WKT_PREFIX_RE.test(raw) ? parseSync(raw, WKTLoader) : JSON.parse(raw),
        allowBareCollection
      );
    } catch {
      return null;
    }
  }
  if (isLngLat(raw)) {
    return {
      type: 'Feature',
      geometry: {type: 'Point', coordinates: [Number(raw[0]), Number(raw[1])]},
      properties: {}
    };
  }
  if (typeof raw !== 'object') {
    return null;
  }
  const value = raw as {
    type?: string;
    geometry?: Geometry;
    coordinates?: unknown;
    geometries?: unknown;
  };
  if (value.type === 'Feature' && value.geometry) {
    return raw as Feature;
  }
  if (
    (value.type && value.coordinates) ||
    (allowBareCollection && value.type === 'GeometryCollection' && Array.isArray(value.geometries))
  ) {
    return {type: 'Feature', geometry: raw as Geometry, properties: {}};
  }
  return null;
}

export function getLngLat(feature: Feature | null): [number, number] | null {
  if (!feature?.geometry) {
    return null;
  }
  if (feature.geometry.type === 'Point' && isLngLat(feature.geometry.coordinates)) {
    return [Number(feature.geometry.coordinates[0]), Number(feature.geometry.coordinates[1])];
  }
  return getCentroidLngLat(feature);
}

function asFeature(geometry: Geometry): Feature {
  return {type: 'Feature', geometry, properties: {}};
}

function flattenGeometry(geometry: Geometry): Geometry[] {
  if (geometry.type === 'GeometryCollection') {
    return geometry.geometries.flatMap(flattenGeometry);
  }
  return [geometry];
}

/**
 * Combine geometries in a group into one GeoJSON Feature so the result stays mappable.
 * Same-type inputs become Multi* geometries; mixed types become a GeometryCollection.
 */
export function mergeGeometries(values: unknown[]): Feature | null {
  const geometries = values
    .map(value => parseGeometry(value)?.geometry)
    .filter((geometry): geometry is Geometry => Boolean(geometry))
    .flatMap(flattenGeometry);
  if (!geometries.length) {
    return null;
  }
  if (geometries.length === 1) {
    return asFeature(geometries[0]);
  }

  const type = geometries[0].type;
  const sameType = geometries.every(geometry => geometry.type === type);
  if (sameType && type === 'Polygon') {
    return asFeature({
      type: 'MultiPolygon',
      coordinates: geometries.map(
        geometry => (geometry as Geometry & {type: 'Polygon'}).coordinates
      )
    });
  }
  if (sameType && type === 'MultiPolygon') {
    return asFeature({
      type: 'MultiPolygon',
      coordinates: geometries.flatMap(
        geometry => (geometry as Geometry & {type: 'MultiPolygon'}).coordinates
      )
    });
  }
  if (sameType && type === 'Point') {
    return asFeature({
      type: 'MultiPoint',
      coordinates: geometries.map(geometry => (geometry as Geometry & {type: 'Point'}).coordinates)
    });
  }
  if (sameType && type === 'MultiPoint') {
    return asFeature({
      type: 'MultiPoint',
      coordinates: geometries.flatMap(
        geometry => (geometry as Geometry & {type: 'MultiPoint'}).coordinates
      )
    });
  }
  if (sameType && type === 'LineString') {
    return asFeature({
      type: 'MultiLineString',
      coordinates: geometries.map(
        geometry => (geometry as Geometry & {type: 'LineString'}).coordinates
      )
    });
  }
  if (sameType && type === 'MultiLineString') {
    return asFeature({
      type: 'MultiLineString',
      coordinates: geometries.flatMap(
        geometry => (geometry as Geometry & {type: 'MultiLineString'}).coordinates
      )
    });
  }
  return asFeature({type: 'GeometryCollection', geometries});
}

export function getCentroidLngLat(feature: Feature | null): [number, number] | null {
  const geometry = feature?.geometry;
  if (!geometry || geometry.type === 'GeometryCollection') {
    return null;
  }
  const positions: number[][] = [];
  collectPositions((geometry as {coordinates: unknown}).coordinates, positions);
  if (!positions.length) {
    return null;
  }
  let sumLng = 0;
  let sumLat = 0;
  for (const pos of positions) {
    sumLng += pos[0];
    sumLat += pos[1];
  }
  return [sumLng / positions.length, sumLat / positions.length];
}

export function isPolygonFeature(feature: Feature | null): boolean {
  const type = feature?.geometry?.type;
  return type === 'Polygon' || type === 'MultiPolygon';
}

export function polygonContainsPoint(polygon: Feature, lngLat: [number, number]): boolean {
  // Spatial joins use strict within semantics, unlike inclusive polygon filters.
  return booleanWithin({type: 'Point', coordinates: lngLat}, polygon);
}

export function h3ContainsPoint(h3Index: unknown, lngLat: [number, number]): boolean {
  if (!h3IsValid(String(h3Index))) {
    return false;
  }
  const cell = String(h3Index);
  const resolution = h3GetResolution(cell);
  return latLngToCell(lngLat[1], lngLat[0], resolution) === cell;
}

export function h3ContainsH3(leftIndex: unknown, rightIndex: unknown): boolean {
  const left = String(leftIndex);
  const right = String(rightIndex);
  if (!h3IsValid(left) || !h3IsValid(right)) {
    return false;
  }
  if (left === right) {
    return true;
  }
  const leftRes = h3GetResolution(left);
  const rightRes = h3GetResolution(right);
  if (rightRes <= leftRes) {
    return false;
  }
  return cellToParent(right, leftRes) === left;
}
