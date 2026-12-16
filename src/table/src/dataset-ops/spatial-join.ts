// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  cellToParent,
  getCentroid,
  generateHashId,
  h3IsValid,
  idToPolygonGeo
} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES, GEOARROW_EXTENSIONS, GEOARROW_METADATA_KEY} from '@kepler.gl/constants';
import {Field, ProtoDataset} from '@kepler.gl/types';
import {isInPolygon, timeToUnixMilli} from '@kepler.gl/utils';
import {booleanCrosses} from '@turf/boolean-crosses';
import {booleanEqual} from '@turf/boolean-equal';
import {booleanIntersects} from '@turf/boolean-intersects';
import {booleanOverlap} from '@turf/boolean-overlap';
import {booleanTouches} from '@turf/boolean-touches';
import {difference} from '@turf/difference';
import {union} from '@turf/union';
import type {Feature, Geometry, MultiPolygon, Polygon} from 'geojson';

import {aggregateValues, resultFieldType} from './aggregations';
import {
  getCentroidLngLat,
  getLngLat,
  h3ContainsH3,
  h3ContainsPoint,
  isPolygonFeature,
  mergeGeometries,
  parseGeometry,
  polygonContainsPoint
} from './geometry';
import {copyFieldAs, makeResultProtoDataset, uniqueColumnName} from './proto-dataset';
import {findFieldByName, rowCount, rowValue} from './table-helpers';
import {
  DATASET_OPS_AGGREGATIONS,
  DatasetOpsTable,
  SpatialGeoSource,
  SpatialJoinDatasetConfig,
  SpatialJoinPredicate,
  SPATIAL_JOIN_PREDICATES,
  fieldNamesForGeoSource
} from './types';

const MAX_WITHIN_PARENTS = 1024;

type Bounds = [west: number, south: number, east: number, north: number];
type BoundaryBlock = {ring: number[][]; start: number; end: number; bounds: Bounds};
type PolygonValue = {
  kind: 'polygon';
  feature: Feature;
  bounds?: Bounds;
  withinBoundaryBlocks?: BoundaryBlock[];
  withinParents?: Map<string, boolean | null>;
  withinParentLimit?: number;
};
type H3Value = {
  kind: 'h3';
  index: string;
  polygon?: PolygonValue | null;
  parentKey?: string;
  parentBox?: Bounds | null;
  cellBox?: Bounds | null;
};

export type ParsedSpatialValue =
  | PolygonValue
  | {kind: 'point'; lngLat: [number, number]}
  | H3Value
  | null;

export function suggestSpatialGeo(fields: Field[]): SpatialGeoSource | null {
  const geojson = fields.find(field => field.type === ALL_FIELD_TYPES.geojson);
  if (geojson) {
    return {kind: 'geojson', fieldName: geojson.name};
  }
  const h3 = fields.find(field => field.type === ALL_FIELD_TYPES.h3);
  if (h3) {
    return {kind: 'h3', fieldName: h3.name};
  }
  const lat = fields.find(
    field =>
      /lat/i.test(field.name) &&
      (field.type === ALL_FIELD_TYPES.real || field.type === ALL_FIELD_TYPES.integer)
  );
  const lng = fields.find(
    field =>
      /(lng|lon|long)/i.test(field.name) &&
      (field.type === ALL_FIELD_TYPES.real || field.type === ALL_FIELD_TYPES.integer)
  );
  if (lat && lng) {
    return {kind: 'latlng', latField: lat.name, lngField: lng.name};
  }
  const geometry = fields.find(
    field =>
      field.type === ALL_FIELD_TYPES.point ||
      (field.type === ALL_FIELD_TYPES.geoarrow &&
        field.metadata?.get?.(GEOARROW_METADATA_KEY) === GEOARROW_EXTENSIONS.WKB)
  );
  return geometry ? {kind: 'geojson', fieldName: geometry.name} : null;
}

function hasPolygonCoordinates(feature: Feature): boolean {
  const geometry = feature.geometry;
  const polygons =
    geometry.type === 'MultiPolygon'
      ? geometry.coordinates
      : geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : [];
  return (
    Array.isArray(polygons) &&
    polygons.length > 0 &&
    polygons.every(
      polygon =>
        Array.isArray(polygon) &&
        polygon.length > 0 &&
        polygon.every(
          ring =>
            Array.isArray(ring) &&
            ring.length >= 4 &&
            ring.every(
              position =>
                Array.isArray(position) &&
                Number.isFinite(position[0]) &&
                Number.isFinite(position[1])
            ) &&
            ring[0][0] === ring[ring.length - 1][0] &&
            ring[0][1] === ring[ring.length - 1][1]
        )
    )
  );
}

/**
 * A MultiPolygon with overlapping shells (including nested shells or shared
 * edges) is not valid. Dissolve ordinary XY polygons from Spatial Join so the
 * result is still a Polygon or MultiPolygon that can be joined and exported.
 * Other operations keep their geometry-collection semantics.
 */
function dissolveSpatialJoinPolygons(feature: Feature | null): Feature | null {
  const geometry = feature?.geometry;
  if (!feature || !geometry) {
    return feature;
  }
  const geometries =
    geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates)
      ? geometry.coordinates.map((coordinates): Polygon => ({type: 'Polygon', coordinates}))
      : geometry.type === 'GeometryCollection'
      ? geometry.geometries
      : [];
  if (
    geometries.length < 2 ||
    !geometries.every(
      (item): item is Polygon | MultiPolygon =>
        item.type === 'Polygon' || item.type === 'MultiPolygon'
    )
  ) {
    return feature;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let mayOverlap = false;
  // This cheap conservative check can avoid clipping separate polygons. Once
  // boxes overlap, still inspect the remaining positions before overlaying.
  for (const item of geometries) {
    const polygons = item.type === 'Polygon' ? [item.coordinates] : item.coordinates;
    if (!Array.isArray(polygons) || !polygons.length) {
      return feature;
    }
    for (const polygon of polygons) {
      if (!Array.isArray(polygon) || !polygon.length) {
        return feature;
      }
      let west = Infinity;
      let south = Infinity;
      let east = -Infinity;
      let north = -Infinity;
      for (const ring of polygon) {
        if (!Array.isArray(ring) || ring.length < 4) {
          return feature;
        }
        let previous: number[] | undefined;
        for (const position of ring) {
          // The overlay is XY only and doesn't wrap longitude.
          if (
            !Array.isArray(position) ||
            position.length !== 2 ||
            !Number.isFinite(position[0]) ||
            !Number.isFinite(position[1]) ||
            Math.abs(position[0]) > 180 ||
            Math.abs(position[1]) > 90 ||
            (previous && Math.abs(position[0] - previous[0]) > 180)
          ) {
            return feature;
          }
          west = Math.min(west, position[0]);
          south = Math.min(south, position[1]);
          east = Math.max(east, position[0]);
          north = Math.max(north, position[1]);
          previous = position;
        }
        if (previous?.[0] !== ring[0][0] || previous[1] !== ring[0][1]) {
          return feature;
        }
      }
      mayOverlap ||= west <= maxX && east >= minX && south <= maxY && north >= minY;
      minX = Math.min(minX, west);
      minY = Math.min(minY, south);
      maxX = Math.max(maxX, east);
      maxY = Math.max(maxY, north);
    }
  }
  if (!mayOverlap) {
    if (geometry.type === 'MultiPolygon') {
      return feature;
    }
    // A mix of Polygon and MultiPolygon arrives as a GeometryCollection. Even
    // without clipping, emit polygon geometry so a later join can use it.
    const coordinates = geometries.flatMap(item =>
      item.type === 'Polygon' ? [item.coordinates] : item.coordinates
    );
    return {...feature, geometry: {type: 'MultiPolygon', coordinates}};
  }
  try {
    const features = geometries.map(geometry => ({
      type: 'Feature' as const,
      geometry,
      properties: {}
    }));
    return union({type: 'FeatureCollection', features}) ?? feature;
  } catch {
    // Do not make the whole join fail if the input cannot be overlaid.
    return feature;
  }
}

type JoinSpatialValue = ParsedSpatialValue | {kind: 'retained'; features: Feature[]};
type IntersectionBounds = [west: number, south: number, east: number, north: number];
type BoundedFeature = {
  feature: Feature;
  bounds: IntersectionBounds;
  lineStart: [number, number] | null;
  isPolygon: boolean;
};
type IntersectionCache = WeakMap<NonNullable<JoinSpatialValue>, BoundedFeature[]>;

function isPosition(value: unknown): boolean {
  return Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1]);
}

function isPath(value: unknown): boolean {
  return Array.isArray(value) && value.length >= 2 && value.every(isPosition);
}

function getIntersectionFeatures(feature: Feature): Feature[] {
  if (feature.geometry.type === 'LineString') {
    return isPath(feature.geometry.coordinates) ? [feature] : [];
  }
  const features: Feature[] = [];
  const pending: Geometry[] = [feature.geometry];
  const visited = new Set<Geometry>();
  while (pending.length) {
    const geometry = pending.pop();
    if (!geometry || typeof geometry !== 'object' || visited.has(geometry)) {
      continue;
    }
    visited.add(geometry);
    if (geometry.type === 'GeometryCollection') {
      if (Array.isArray(geometry.geometries)) {
        for (const child of geometry.geometries) {
          pending.push(child);
        }
      }
      continue;
    }
    if (geometry.type === 'MultiLineString') {
      if (Array.isArray(geometry.coordinates)) {
        for (const coordinates of geometry.coordinates) {
          if (isPath(coordinates)) {
            features.push({
              type: 'Feature',
              geometry: {type: 'LineString', coordinates},
              properties: {}
            });
          }
        }
      }
      continue;
    }
    const part: Feature = {type: 'Feature', geometry, properties: {}};
    if (
      (geometry.type === 'Point' && isPosition(geometry.coordinates)) ||
      (geometry.type === 'MultiPoint' &&
        Array.isArray(geometry.coordinates) &&
        geometry.coordinates.length > 0 &&
        geometry.coordinates.every(isPosition)) ||
      (geometry.type === 'LineString' && isPath(geometry.coordinates)) ||
      (isPolygonFeature(part) && hasPolygonCoordinates(part))
    ) {
      features.push(part);
    }
  }
  return features;
}

function expandBounds(positions: unknown[], bounds: IntersectionBounds): void {
  if (typeof positions[0] === 'number' && typeof positions[1] === 'number') {
    const x = positions[0];
    const y = positions[1];
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  } else {
    for (const child of positions) {
      if (Array.isArray(child)) {
        expandBounds(child, bounds);
      }
    }
  }
}

function getBoundedFeatures(
  value: NonNullable<JoinSpatialValue>,
  cache: IntersectionCache
): BoundedFeature[] {
  const cached = cache.get(value);
  if (cached) {
    return cached;
  }
  const feature = value.kind === 'retained' ? null : toFeature(value);
  const features = value.kind === 'retained' ? value.features : feature ? [feature] : [];
  const result = features.map(item => {
    const bounds: IntersectionBounds = [Infinity, Infinity, -Infinity, -Infinity];
    const geometry = item.geometry;
    if (geometry.type !== 'GeometryCollection') {
      expandBounds(geometry.coordinates, bounds);
    }
    const first = geometry.type === 'LineString' ? geometry.coordinates[0] : null;
    return {
      feature: item,
      bounds,
      lineStart: first ? [first[0], first[1]] : null,
      isPolygon: isPolygonFeature(item)
    } satisfies BoundedFeature;
  });
  cache.set(value, result);
  return result;
}

function retainedGeometryIntersects(
  left: JoinSpatialValue,
  right: JoinSpatialValue,
  cache: IntersectionCache
): boolean {
  if (!left || !right) {
    return false;
  }
  const leftFeatures = getBoundedFeatures(left, cache);
  const rightFeatures = getBoundedFeatures(right, cache);
  for (const a of leftFeatures) {
    for (const b of rightFeatures) {
      if (
        a.bounds[0] <= b.bounds[2] &&
        a.bounds[1] <= b.bounds[3] &&
        a.bounds[2] >= b.bounds[0] &&
        a.bounds[3] >= b.bounds[1]
      ) {
        try {
          if (
            (a.isPolygon && b.lineStart && polygonContainsPoint(a.feature, b.lineStart)) ||
            (b.isPolygon && a.lineStart && polygonContainsPoint(b.feature, a.lineStart)) ||
            booleanIntersects(a.feature, b.feature)
          ) {
            return true;
          }
        } catch {
          // Ignore a malformed member without dropping other valid matches.
        }
      }
    }
  }
  return false;
}

// Coerce numeric strings, but not missing cells, booleans or containers to zero.
function readCoordinate(value: unknown): number {
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN;
}

function readSpatialValue(
  dataset: DatasetOpsTable,
  rowIndex: number,
  geo: SpatialGeoSource,
  predicate: SpatialJoinPredicate
): JoinSpatialValue {
  if (geo.kind === 'latlng') {
    const latField = findFieldByName(dataset.fields, geo.latField);
    const lngField = findFieldByName(dataset.fields, geo.lngField);
    if (!latField || !lngField) {
      return null;
    }
    const lat = readCoordinate(rowValue(dataset, rowIndex, latField));
    const lng = readCoordinate(rowValue(dataset, rowIndex, lngField));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }
    return {kind: 'point', lngLat: [lng, lat]};
  }

  const field = findFieldByName(dataset.fields, geo.fieldName);
  if (!field) {
    return null;
  }
  const raw = rowValue(dataset, rowIndex, field);
  if (geo.kind === 'h3') {
    return h3IsValid(String(raw)) ? {kind: 'h3', index: String(raw)} : null;
  }

  const intersects = predicate === SPATIAL_JOIN_PREDICATES.intersects;
  const feature = parseGeometry(raw, intersects);
  if (!feature) {
    return null;
  }
  if (isPolygonFeature(feature)) {
    // Turf predicates may return true for malformed coordinates instead of throwing.
    return hasPolygonCoordinates(feature) ? {kind: 'polygon', feature} : null;
  }
  const type = feature.geometry.type;
  if (
    intersects &&
    (type === 'MultiPoint' ||
      type === 'LineString' ||
      type === 'MultiLineString' ||
      type === 'GeometryCollection')
  ) {
    const features = getIntersectionFeatures(feature);
    return features.length ? {kind: 'retained', features} : null;
  }
  const lngLat = getLngLat(feature);
  return lngLat ? {kind: 'point', lngLat} : null;
}

export function leftContainsRight(left: ParsedSpatialValue, right: ParsedSpatialValue): boolean {
  if (!left || !right) {
    return false;
  }
  if (left.kind === 'polygon' && right.kind === 'point') {
    return polygonContainsPoint(left.feature, right.lngLat);
  }
  if (left.kind === 'polygon' && right.kind === 'polygon') {
    return turfMatch(
      (container, target) => {
        // Test the entire area, including holes and every MultiPolygon component.
        // Equal polygons and contained polygons sharing an edge are within; a
        // boundary-only contact is not. Intersects also rejects empty geometries.
        return (
          booleanIntersects(container, target) &&
          difference({
            type: 'FeatureCollection',
            features: [target, container] as Feature<Polygon | MultiPolygon>[]
          }) === null
        );
      },
      left,
      right
    );
  }
  if (left.kind === 'polygon' && right.kind === 'h3') {
    const centroid = getCentroid({id: right.index});
    return Boolean(centroid && polygonContainsPoint(left.feature, centroid));
  }
  if (left.kind === 'h3' && right.kind === 'point') {
    return h3ContainsPoint(left.index, right.lngLat);
  }
  if (left.kind === 'h3' && right.kind === 'h3') {
    return h3ContainsH3(left.index, right.index);
  }
  if (left.kind === 'h3' && right.kind === 'polygon') {
    const centroid = getCentroidLngLat(right.feature);
    return Boolean(centroid && h3ContainsPoint(left.index, centroid));
  }
  return false;
}

function pointFeature(lngLat: [number, number]): Feature {
  return {
    type: 'Feature',
    geometry: {type: 'Point', coordinates: lngLat},
    properties: {}
  };
}

function h3ToPolygonFeature(index: string): Feature | null {
  const feature = idToPolygonGeo({id: index}, {isClosed: true}) as Feature | null;
  const ring = feature?.geometry?.type === 'Polygon' ? feature.geometry.coordinates[0] : null;
  if (!feature || !ring?.length) {
    return null;
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push(first);
  }
  return feature;
}

function getPolygonBounds(value: PolygonValue): Bounds {
  if (!value.bounds) {
    const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
    const geometry = value.feature.geometry as Polygon | MultiPolygon;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) {
      for (const point of polygon[0]) {
        bounds[0] = Math.min(bounds[0], point[0]);
        bounds[1] = Math.min(bounds[1], point[1]);
        bounds[2] = Math.max(bounds[2], point[0]);
        bounds[3] = Math.max(bounds[3], point[1]);
      }
    }
    value.bounds = bounds;
  }
  return value.bounds;
}

// Only indexed by H3 Within. Group nearby edges so interior cells can usually
// skip whole sections of a complex boundary, including the boundaries of holes.
function getWithinBoundaryBlocks(polygon: PolygonValue): BoundaryBlock[] {
  if (!polygon.withinBoundaryBlocks) {
    const geometry = polygon.feature.geometry as Polygon | MultiPolygon;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const blocks: BoundaryBlock[] = [];
    for (const rings of polygons) {
      for (const ring of rings) {
        for (let start = 0; start < ring.length - 1; start += 16) {
          const end = Math.min(start + 16, ring.length - 1);
          const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
          for (let i = start; i <= end; i++) {
            const [x, y] = ring[i];
            bounds[0] = Math.min(bounds[0], x);
            bounds[1] = Math.min(bounds[1], y);
            bounds[2] = Math.max(bounds[2], x);
            bounds[3] = Math.max(bounds[3], y);
          }
          blocks.push({ring, start, end, bounds});
        }
      }
    }
    polygon.withinBoundaryBlocks = blocks;
  }
  return polygon.withinBoundaryBlocks;
}

// All vertices strictly on one side of an edge's supporting line exclude that
// edge. Treat near-collinear cases as possible contact and let clipping decide.
function boundaryMayReachFootprint(
  polygon: PolygonValue,
  [west, south, east, north]: Bounds,
  vertices: number[][]
): boolean {
  for (const {ring, start, end, bounds} of getWithinBoundaryBlocks(polygon)) {
    if (west > bounds[2] || south > bounds[3] || east < bounds[0] || north < bounds[1]) {
      continue;
    }
    for (let i = start + 1; i <= end; i++) {
      const [ax, ay] = ring[i - 1];
      const [bx, by] = ring[i];
      if (
        west > Math.max(ax, bx) ||
        south > Math.max(ay, by) ||
        east < Math.min(ax, bx) ||
        north < Math.min(ay, by)
      ) {
        continue;
      }
      let min = Infinity;
      let max = -Infinity;
      for (const [x, y] of vertices) {
        const side = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
        min = Math.min(min, side);
        max = Math.max(max, side);
      }
      if (min <= 1e-12 && max >= -1e-12) {
        return true;
      }
    }
  }
  return false;
}

// For resolutions 1–15 this rounds up H3's child-covering box half-height
// (MAX_EDGE_LENGTH_RADS * CHILD_SCALE_FACTOR, converted to degrees).
// https://github.com/uber/h3/blob/v4.4.1/src/h3lib/lib/polyfill.c#L202-L252
const childLatitudeRadius = Array.from({length: 16}, (_, res) => 20 / Math.sqrt(7) ** res);

function getCellBox(index: string, res: number): Bounds | null {
  const [x, y] = getCentroid({id: index});
  const dy = childLatitudeRadius[res];
  const dx = dy / Math.cos((y * Math.PI) / 180);
  // Let the actual H3 boundary handle polar regions and longitude wrapping.
  if (Math.abs(y) + dy >= 85 || Math.abs(x) + dx >= 180) {
    return null;
  }
  return [x - dx, y - dy, x + dx, y + dy];
}

function containsFootprintPoint(polygon: PolygonValue, point: number[]): boolean {
  // GeoJSON bbox metadata may contain six values for XYZ. The join uses XY.
  const {type, coordinates} = polygon.feature.geometry as Polygon | MultiPolygon;
  return isInPolygon(point, {type, coordinates});
}

function classifyCellBox(bounds: Bounds | null, polygon: PolygonValue): boolean | null {
  if (!bounds) {
    return null;
  }
  const [west, south, east, north] = bounds;
  const outer = getPolygonBounds(polygon);
  if (west > outer[2] || south > outer[3] || east < outer[0] || north < outer[1]) {
    return false;
  }
  const corners = [
    [west, south],
    [west, north],
    [east, north],
    [east, south]
  ];
  return boundaryMayReachFootprint(polygon, bounds, corners)
    ? null
    : containsFootprintPoint(polygon, corners[0]);
}

function h3WithinPolygon(cell: H3Value, polygon: PolygonValue): boolean {
  // An H3 cell has 15 three-bit digits. A canonical index prefix up to the
  // parent digits identifies cells with the same ancestor. Rounding up to a
  // whole hex digit can split an ancestor across keys, but never combines two.
  const res = Number.parseInt(cell.index[1], 16);
  if (cell.index.length === 15 && cell.index[0] === '8' && res > 2) {
    const parentRes = res - 2;
    const suffixDigits = Math.floor(((15 - parentRes) * 3) / 4);
    const key = (cell.parentKey ??= cell.index.slice(0, 15 - suffixDigits));
    const parents = (polygon.withinParents ??= new Map());
    let match = parents.get(key);
    if (match === undefined) {
      if (cell.parentBox === undefined) {
        cell.parentBox = getCellBox(cellToParent(cell.index, parentRes), parentRes);
      }
      match = classifyCellBox(cell.parentBox, polygon);
      if (parents.size >= (polygon.withinParentLimit ?? MAX_WITHIN_PARENTS)) {
        parents.clear();
      }
      parents.set(key, match);
    }
    if (match === null) {
      if (cell.cellBox === undefined) {
        cell.cellBox = getCellBox(cell.index, res);
      }
      match = classifyCellBox(cell.cellBox, polygon);
    }
    if (match !== null) {
      return match;
    }
  }
  if (cell.polygon === undefined) {
    const feature = h3ToPolygonFeature(cell.index);
    cell.polygon = feature ? {kind: 'polygon', feature} : null;
  }
  if (!cell.polygon) {
    return false;
  }
  const bounds = getPolygonBounds(cell.polygon);
  const [west, south, east, north] = bounds;
  if (east - west > 180) {
    return leftContainsRight(polygon, cell);
  }
  const outer = getPolygonBounds(polygon);
  if (west < outer[0] || south < outer[1] || east > outer[2] || north > outer[3]) {
    return false;
  }
  const vertices = (cell.polygon.feature.geometry as Polygon).coordinates[0];
  if (!boundaryMayReachFootprint(polygon, bounds, vertices)) {
    return containsFootprintPoint(polygon, vertices[0]);
  }
  // Boundary vertices count as inside. A hole or notch can still enter the
  // cell between its vertices, so an inconclusive result needs the area test.
  if (vertices.some(vertex => !containsFootprintPoint(polygon, vertex))) {
    return false;
  }
  return turfMatch(
    (target, container) =>
      difference({
        type: 'FeatureCollection',
        features: [target, container] as Feature<Polygon | MultiPolygon>[]
      }) === null,
    cell.polygon,
    polygon
  );
}

function h3IntersectsPolygon(cell: H3Value, polygon: PolygonValue): boolean | undefined {
  if (cell.polygon === undefined) {
    const feature = h3ToPolygonFeature(cell.index);
    cell.polygon = feature ? {kind: 'polygon', feature} : null;
  }
  if (!cell.polygon) {
    return false;
  }
  const c = getPolygonBounds(cell.polygon);
  if (c[2] - c[0] > 180) {
    // An unsplit H3 boundary can cross the antimeridian. Keep the previous
    // predicate there rather than introduce a different planar approximation.
    return undefined;
  }
  const p = getPolygonBounds(polygon);
  return (
    c[0] <= p[2] &&
    c[1] <= p[3] &&
    c[2] >= p[0] &&
    c[3] >= p[1] &&
    turfMatch(booleanIntersects, cell.polygon, polygon)
  );
}

function toFeature(value: ParsedSpatialValue): Feature | null {
  if (!value) {
    return null;
  }
  if (value.kind === 'polygon') {
    return value.feature;
  }
  if (value.kind === 'point') {
    return pointFeature(value.lngLat);
  }
  return h3ToPolygonFeature(value.index);
}

function turfMatch(
  fn: (a: Feature, b: Feature) => boolean,
  left: ParsedSpatialValue,
  right: ParsedSpatialValue
): boolean {
  const leftFeature = toFeature(left);
  const rightFeature = toFeature(right);
  if (!leftFeature || !rightFeature) {
    return false;
  }
  try {
    return Boolean(fn(leftFeature, rightFeature));
  } catch {
    return false;
  }
}

function equalGeometries(left: Feature, right: Feature): boolean {
  return booleanEqual(left.geometry, right.geometry);
}

export function geometriesMatchPredicate(
  left: ParsedSpatialValue,
  right: ParsedSpatialValue,
  predicate: SpatialJoinPredicate = SPATIAL_JOIN_PREDICATES.intersects
): boolean {
  switch (predicate) {
    case SPATIAL_JOIN_PREDICATES.within:
      return left?.kind === 'h3' && right?.kind === 'polygon'
        ? h3WithinPolygon(left, right)
        : leftContainsRight(right, left);
    case SPATIAL_JOIN_PREDICATES.equals:
      if (left?.kind === 'h3' && right?.kind === 'h3') {
        return left.index === right.index;
      }
      if (left?.kind === 'point' && right?.kind === 'point') {
        return left.lngLat[0] === right.lngLat[0] && left.lngLat[1] === right.lngLat[1];
      }
      return turfMatch(equalGeometries, left, right);
    case SPATIAL_JOIN_PREDICATES.crosses:
      return turfMatch(booleanCrosses, left, right);
    case SPATIAL_JOIN_PREDICATES.overlaps:
      return turfMatch(booleanOverlap, left, right);
    case SPATIAL_JOIN_PREDICATES.touches:
      return turfMatch(booleanTouches, left, right);
    case SPATIAL_JOIN_PREDICATES.intersects:
    default: {
      const h3PolygonMatch =
        left?.kind === 'h3' && right?.kind === 'polygon'
          ? h3IntersectsPolygon(left, right)
          : left?.kind === 'polygon' && right?.kind === 'h3'
          ? h3IntersectsPolygon(right, left)
          : undefined;
      if (h3PolygonMatch !== undefined) {
        return h3PolygonMatch;
      }
      if (left?.kind === 'polygon' && right?.kind === 'polygon') {
        return turfMatch(booleanIntersects, left, right);
      }
      return (
        leftContainsRight(left, right) ||
        leftContainsRight(right, left) ||
        turfMatch(booleanIntersects, left, right)
      );
    }
  }
}

export function spatialJoinDatasets(
  left: DatasetOpsTable,
  right: DatasetOpsTable,
  config: SpatialJoinDatasetConfig
): ProtoDataset {
  const nLeft = rowCount(left);
  const nRight = rowCount(right);
  const predicate = config.predicate || SPATIAL_JOIN_PREDICATES.intersects;
  // Share the cache budget across join rows so sparse inputs with many
  // polygons retain at most one entry per polygon or MAX_WITHIN_PARENTS total.
  const withinParentLimit = Math.max(1, Math.floor(MAX_WITHIN_PARENTS / Math.max(1, nRight)));
  const rightValues = Array.from({length: nRight}, (_, i) => {
    const value = readSpatialValue(right, i, config.rightGeo, predicate);
    if (predicate === SPATIAL_JOIN_PREDICATES.within && value?.kind === 'polygon') {
      value.withinParentLimit = withinParentLimit;
    }
    return value;
  });
  const intersectionCache: IntersectionCache = new WeakMap();

  const usedNames = new Set<string>();
  const geoNames = new Set(fieldNamesForGeoSource(config.leftGeo));
  const includedLeft =
    config.leftColumns === undefined
      ? left.fields
      : left.fields.filter(
          field => geoNames.has(field.name) || config.leftColumns?.includes(field.name)
        );
  const leftFields = includedLeft.map(field =>
    copyFieldAs(field, uniqueColumnName(field.name, usedNames))
  );
  const aggregationEntries = Object.entries(config.aggregations);
  const aggMeta = aggregationEntries.map(([fieldName, technique]) => {
    const sourceField = findFieldByName(right.fields, fieldName);
    if (!sourceField) {
      throw new Error(`Spatial join aggregation field "${fieldName}" was not found`);
    }
    const name = uniqueColumnName(`${fieldName}_${technique}`, usedNames);
    const isTimeExtremum =
      (technique === 'minimum' || technique === 'maximum') &&
      (sourceField.type === ALL_FIELD_TYPES.timestamp || sourceField.type === ALL_FIELD_TYPES.date);
    return {
      sourceField,
      technique,
      name,
      isTimeExtremum,
      lastMerge: undefined as {matched: number[]; value: Feature | null} | undefined
    };
  });

  const fields = [
    ...leftFields,
    {
      name: uniqueColumnName('count', usedNames),
      type: ALL_FIELD_TYPES.integer,
      analyzerType: ALL_FIELD_TYPES.integer
    },
    ...aggMeta.map(({name, technique, sourceField, isTimeExtremum}) => ({
      name,
      ...(isTimeExtremum ? {format: sourceField.format} : {}),
      type: resultFieldType(technique, sourceField.type),
      analyzerType: sourceField.analyzerType || sourceField.type
    }))
  ];

  const rows = Array.from({length: nLeft}, (_, leftIndex) => {
    const leftValue = readSpatialValue(left, leftIndex, config.leftGeo, predicate);
    const matched: number[] = [];
    for (let rightIndex = 0; rightIndex < nRight; rightIndex++) {
      const rightValue = rightValues[rightIndex];
      const matches =
        leftValue?.kind === 'retained' || rightValue?.kind === 'retained'
          ? retainedGeometryIntersects(leftValue, rightValue, intersectionCache)
          : geometriesMatchPredicate(leftValue, rightValue, predicate);
      if (matches) {
        matched.push(rightIndex);
      }
    }
    const row: unknown[] = includedLeft.map(field => rowValue(left, leftIndex, field));
    row.push(matched.length);
    for (const aggregation of aggMeta) {
      const {sourceField, technique, isTimeExtremum, lastMerge} = aggregation;
      if (isTimeExtremum) {
        let selectedValue: unknown = null;
        let selectedTime: number | null = null;
        for (const index of matched) {
          const value = rowValue(right, index, sourceField);
          const time = timeToUnixMilli(value as string | number | Date, sourceField.format || '');
          if (
            time !== null &&
            Number.isFinite(time) &&
            (selectedTime === null ||
              (technique === 'minimum' ? time < selectedTime : time > selectedTime))
          ) {
            // Compare instants but keep the original representation, including ties.
            selectedValue = value;
            selectedTime = time;
          }
        }
        row.push(selectedValue);
        continue;
      }
      if (technique === DATASET_OPS_AGGREGATIONS.merge && matched.length > 1) {
        // Neighboring left rows often match the same polygons. Limit the cache
        // to one match set per field rather than keeping every result alive.
        if (
          lastMerge &&
          lastMerge.matched.length === matched.length &&
          matched.every((index, i) => index === lastMerge.matched[i])
        ) {
          row.push(lastMerge.value);
        } else {
          const values = matched.map(index => rowValue(right, index, sourceField));
          const value = dissolveSpatialJoinPolygons(mergeGeometries(values));
          aggregation.lastMerge = {matched, value};
          row.push(value);
        }
        continue;
      }
      const values = matched.map(index => rowValue(right, index, sourceField));
      row.push(aggregateValues(values, technique));
    }
    return row;
  });

  return makeResultProtoDataset({
    source: left,
    extraSources: [right],
    type: 'spatialJoin',
    operationId: config.operationId || generateHashId(6),
    label: config.label || `spatial-join-${config.resultId || generateHashId(6)}`,
    resultId: config.resultId,
    fields,
    rows,
    normalizeBigInts: true
  });
}
