// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Buffer} from 'buffer';
import {Feature, Geometry, Position, BBox} from 'geojson';
import normalize from '@mapbox/geojson-normalize';
import {ascending} from 'd3-array';
import {parseSync} from '@loaders.gl/core';
import {WKTLoader} from '@loaders.gl/wkt';
import {convertWKBToGeometry, convertGeoArrowGeometryToGeoJSON} from '@loaders.gl/gis';
import {BinaryFeatureCollection} from '@loaders.gl/schema';
import {DataContainerInterface, getSampleData, timeToUnixMilli} from '@kepler.gl/utils';
import {getTripTimestampFormat} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {LayerColumns, ProtoDatasetField} from '@kepler.gl/types';
import {KeplerTable} from '@kepler.gl/table';

import {GeojsonLayerMetaProps, assignPointPairToLayerColumn} from '../layer-utils';
import {LayerBaseConfig} from '../base-layer';
import type GeoJsonLayer from './geojson-layer';
import {applyDefaultColorField} from '../layer-color-utils';

export type GetFeature = (d: any) => Feature;
export type GeojsonDataMaps = (Feature | BinaryFeatureCollection | null)[];
export type GeojsonPointDataMaps = (number[] | number[][] | null)[];

/**
 * Count polygon outline positions in already-parsed geometry, stopping at the
 * budget. Ring lengths include holes and closing positions. No coordinate
 * values are visited, and no sampling can miss a single detailed outlier.
 */
export function getPolygonPositionCount(features: GeojsonDataMaps, limit = Infinity): number {
  let count = 0;
  const addPolygon = (rings: Position[][]) => {
    if (!Array.isArray(rings)) return;
    for (const ring of rings) {
      count += Array.isArray(ring) ? ring.length : 0;
      if (count >= limit) break;
    }
  };
  const addGeometry = (geometry: Geometry | null) => {
    if (!geometry || count >= limit) return;
    if (geometry.type === 'Polygon') {
      addPolygon(geometry.coordinates);
    } else if (geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates)) {
      for (const polygon of geometry.coordinates) {
        addPolygon(polygon);
        if (count >= limit) break;
      }
    } else if (geometry.type === 'GeometryCollection' && Array.isArray(geometry.geometries)) {
      for (const child of geometry.geometries) {
        addGeometry(child);
        if (count >= limit) break;
      }
    }
  };
  for (const feature of features) {
    if (!feature) continue;
    if ('geometry' in feature) {
      addGeometry(feature.geometry);
    } else if ('polygons' in feature && feature.polygons) {
      // GeoArrow/WKB chunks already contain packed positions; size is 2 or 3.
      const positions = feature.polygons.positions;
      count += positions.value.length / positions.size;
    }
    if (count >= limit) break;
  }
  return count;
}

export const COLUMN_MODE_GEOJSON = 'geojson';

/* eslint-disable */
// TODO: Re-enable eslint when we upgrade to handle enums and type maps
export enum FeatureTypes {
  Point = 'Point',
  MultiPoint = 'MultiPoint',
  LineString = 'LineString',
  MultiLineString = 'MultiLineString',
  Polygon = 'Polygon',
  MultiPolygon = 'MultiPolygon'
}

// @ts-expect-error return type of getGeojsonFeatureTypes ?
type FeatureTypeMap = {
  [key in FeatureTypes]: boolean;
};

/* eslint-enable */

/**
 * Returns true if the field has geoarrow extension.
 * @param geoField A field to test.
 * @returns
 */
export function fieldIsGeoArrow(geoField?: ProtoDatasetField | null): boolean {
  return Boolean(geoField?.metadata?.get('ARROW:extension:name'));
}

/** Apply automatic color settings without preventing normal layer initialization. */
export function applyDefaultGeojsonColorField(layer: GeoJsonLayer, dataset: KeplerTable): void {
  const previousConfig = layer.config;
  try {
    const {featureTypes} = layer.meta;
    const colorChannel =
      featureTypes?.polygon || featureTypes?.point
        ? 'color'
        : featureTypes?.line
        ? 'strokeColor'
        : null;
    const embeddedColorField =
      colorChannel === 'color' ? 'fillColor' : colorChannel === 'strokeColor' ? 'lineColor' : null;
    const hasEmbeddedColor = Boolean(
      embeddedColorField &&
        layer.dataToFeature.some(
          feature => feature && 'properties' in feature && feature.properties?.[embeddedColorField]
        )
    );
    if (!colorChannel || hasEmbeddedColor) {
      return;
    }

    applyDefaultColorField(layer, dataset, colorChannel);
  } catch {
    // Automatic coloring is optional; discard partially applied settings on failure.
    layer.config = previousConfig;
  }
}

function toArrayBuffer(
  rawFeature: ArrayBuffer | {buffer: ArrayBufferLike; byteOffset: number; byteLength: number}
): ArrayBuffer {
  if (rawFeature instanceof ArrayBuffer) {
    return rawFeature;
  }
  return rawFeature.buffer.slice(
    rawFeature.byteOffset,
    rawFeature.byteOffset + rawFeature.byteLength
  ) as ArrayBuffer;
}

function isBinaryGeometry(value: unknown): value is Uint8Array | ArrayBuffer {
  if (value instanceof ArrayBuffer) {
    return true;
  }
  // Uint8Array, Buffer, and other byte views (Arrow Binary .get())
  return ArrayBuffer.isView(value) && (value as Uint8Array).BYTES_PER_ELEMENT === 1;
}

/** Keep the existing decoder for ordinary WKB; decode collection envelopes here. */
function parseWkbGeometry(buffer: ArrayBuffer): Geometry | null {
  try {
    return convertWKBToGeometry(buffer);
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
      return {geometry: convertWKBToGeometry(buffer.slice(offset, end)), end};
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

function isFiniteOrdinate(value: unknown): boolean {
  return typeof value === 'number'
    ? Number.isFinite(value)
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
}

function isLngLat(pos: unknown): pos is Position {
  if (!Array.isArray(pos) && !ArrayBuffer.isView(pos)) return false;
  const values = pos as ArrayLike<unknown>;
  return isFiniteOrdinate(values[0]) && isFiniteOrdinate(values[1]);
}

// Levels of nesting above a single position in each coordinate-bearing geometry.
const positionDepth = {
  Point: 0,
  MultiPoint: 1,
  LineString: 1,
  MultiLineString: 2,
  Polygon: 2,
  MultiPolygon: 3
} as const;

/**
 * Extract all vertex [lng, lat] coordinates from a GeoJSON geometry.
 * Recurses through any nesting so Point, LineString, Polygon, and multi-
 * variants all yield a flat list of positions.
 */
export function getAllPositions(geometry: any): number[][] {
  if (!geometry) return [];
  if (geometry.type === 'GeometryCollection') {
    return (geometry.geometries || []).flatMap(getAllPositions);
  }
  const positions: number[][] = [];
  visitPositions(geometry.coordinates, positionDepth[geometry.type], (lng, lat) =>
    positions.push([lng, lat])
  );
  return positions;
}

function visitPositions(
  node: unknown,
  depth: number,
  visit: (lng: number, lat: number) => void
): void {
  if (depth === 0) {
    if (isLngLat(node)) visit(Number(node[0]), Number(node[1]));
  } else if (depth > 0 && Array.isArray(node)) {
    for (const child of node) {
      visitPositions(child, depth - 1, visit);
    }
  }
}

/**
 * Compute the centroid [lng, lat] of a GeoJSON geometry.
 * For Point returns the coordinate directly; for complex geometries
 * averages all vertex positions into a single representative point.
 */
export function getCentroidFromGeometry(geometry: any): number[] | null {
  if (!geometry) return null;
  const positions = getAllPositions(geometry);
  if (positions.length === 0) return null;
  if (positions.length === 1) return positions[0];

  let sumLng = 0;
  let sumLat = 0;
  let count = 0;
  for (const pos of positions) {
    sumLng += pos[0];
    sumLat += pos[1];
    count++;
  }
  return count > 0 ? [sumLng / count, sumLat / count] : null;
}

function featureFromGeometry(parsedGeo: unknown, properties: null): Feature | null {
  const normalized = normalize(parsedGeo);
  if (!normalized || !Array.isArray(normalized.features) || !normalized.features.length) {
    return null;
  }
  return {properties, ...normalized.features[0]};
}

/** deck.gl accepts one collection level; keep one feature per source row. */
function flattenGeometryCollection(geometry: Geometry): Geometry {
  if (geometry?.type !== 'GeometryCollection' || !Array.isArray(geometry.geometries)) {
    return geometry;
  }
  return {
    ...geometry,
    geometries: geometry.geometries.flatMap(child => {
      const flattened = flattenGeometryCollection(child);
      return flattened?.type === 'GeometryCollection' && Array.isArray(flattened.geometries)
        ? flattened.geometries
        : [flattened];
    })
  };
}

/**
 * Convert a hovered feature to outline-only geometry for the hover overlay.
 * The overlay is stroked and not filled, so polygon tessellation (earcut) is wasted
 * work — and for high-vertex polygons it is expensive enough to stall pan/zoom
 * if it runs again on every redraw.
 */
export function featureToHoverOutline(feature: Feature): Feature {
  const {geometry} = feature;
  if (!geometry) {
    return feature;
  }
  if (geometry.type === 'Polygon') {
    return {
      ...feature,
      geometry: {
        type: 'MultiLineString',
        coordinates: geometry.coordinates
      }
    };
  }
  if (geometry.type === 'MultiPolygon') {
    return {
      ...feature,
      geometry: {
        type: 'MultiLineString',
        coordinates: geometry.coordinates.flat()
      }
    };
  }
  if (geometry.type === 'GeometryCollection') {
    return {...feature, geometry: flattenGeometryCollection(geometry)};
  }
  return feature;
}

/**
 * Parse a raw cell value into a GeoJSON Feature.
 * @param rawFeature Feature / geometry object, WKT/GeoJSON string, WKB bytes, or coordinate array
 * @param geoArrowEncoding Optional ARROW:extension:name (e.g. geoarrow.wkb, geoarrow.point)
 */
export function parseGeoJsonRawFeature(
  rawFeature: unknown,
  geoArrowEncoding?: string | null
): Feature | null {
  const properties = null; // help ensure that properties is present on the returned geojson feature

  if (rawFeature == null) {
    return null;
  }

  // GeoArrow / GeoParquet cell (WKB, WKT, or native point/linestring/polygon)
  if (geoArrowEncoding) {
    try {
      const geometry = convertGeoArrowGeometryToGeoJSON(
        rawFeature,
        geoArrowEncoding as Parameters<typeof convertGeoArrowGeometryToGeoJSON>[1]
      );
      if (geometry) {
        return {type: 'Feature', geometry, properties};
      }
    } catch (e) {
      // fall through to generic parsers
    }
  }

  // Support WKB geometry provided as binary (e.g., from Parquet/GeoParquet/DuckDB)
  if (isBinaryGeometry(rawFeature)) {
    try {
      const parsedGeo = parseWkbGeometry(toArrayBuffer(rawFeature));
      return parsedGeo ? featureFromGeometry(parsedGeo, properties) : null;
    } catch (e) {
      return null;
    }
  }

  // Coordinate arrays: Point [lng, lat] or LineString [[lat, lng], ...]
  // Must run before `typeof === 'object'` because arrays are objects.
  if (Array.isArray(rawFeature)) {
    if (isLngLat(rawFeature)) {
      return {
        type: 'Feature',
        geometry: {type: 'Point', coordinates: rawFeature},
        properties
      };
    }
    if (Array.isArray(rawFeature[0])) {
      // Support GeoJson LineString as an array of points stored as [lat, lng]
      return {
        type: 'Feature',
        geometry: {
          coordinates: rawFeature.map((pts: number[]) => [pts[1], pts[0]]),
          type: 'LineString'
        },
        properties
      };
    }
    return null;
  }

  if (typeof rawFeature === 'object') {
    // Support GeoJson feature or geometry as object
    return featureFromGeometry(rawFeature, properties);
  }

  if (typeof rawFeature === 'string') {
    const parsedGeometry = parseGeometryFromString(rawFeature);
    if (!parsedGeometry) return null;
    // @ts-expect-error verify whether parsedGeometry always contains properties
    return {properties, ...parsedGeometry};
  }

  return null;
}

export function getGeojsonLayerMeta({
  dataContainer,
  getFeature,
  config
}: {
  dataContainer: DataContainerInterface;
  getFeature: GetFeature;
  config: LayerBaseConfig;
}): GeojsonLayerMetaProps {
  const dataToFeature =
    config.columnMode === COLUMN_MODE_GEOJSON
      ? getGeojsonDataMaps(dataContainer, getFeature)
      : // COLUMN_MODE_TABLE
        groupColumnsAsGeoJson(dataContainer, config.columns, 'sortBy');

  // get bounds from features
  const bounds = getGeojsonBounds(dataToFeature);
  // Explicit feature radii, including zero, are in fixed map units.
  const fixedRadius = Boolean(
    dataToFeature.find(d => d && 'properties' in d && d.properties?.radius != null)
  );

  // keep a record of what type of geometry the collection has
  const featureTypes = getGeojsonFeatureTypes(dataToFeature);

  // Consumers use source-row indexes, including table mode's grouped features.
  const meanCenters: Array<number[] | null> = new Array(dataContainer.numRows()).fill(null);
  for (let i = 0; i < dataToFeature.length; i++) {
    const feature = dataToFeature[i];
    if (!feature) continue;

    const centroid = 'geometry' in feature ? getFeatureCenter(feature) : null;

    if (config.columnMode === COLUMN_MODE_GEOJSON) {
      meanCenters[i] = centroid;
    } else if ('geometry' in feature && feature.geometry?.type === 'LineString') {
      // Compute once per group and share the center with its valid source rows.
      for (const coordinate of feature.geometry.coordinates as CoordsType[]) {
        meanCenters[coordinate.datumIndex] = centroid;
      }
    }
  }

  return {
    dataToFeature,
    bounds,
    fixedRadius,
    featureTypes,
    centroids: meanCenters
  };
}

/**
 * Parse raw data to GeoJson feature
 */
export function getGeojsonDataMaps(
  dataContainer: DataContainerInterface,
  getFeature: GetFeature
): GeojsonDataMaps {
  const acceptableTypes = [
    'Point',
    'MultiPoint',
    'LineString',
    'MultiLineString',
    'Polygon',
    'MultiPolygon',
    'GeometryCollection'
  ];

  const dataToFeature: GeojsonDataMaps = [];

  for (let index = 0; index < dataContainer.numRows(); index++) {
    const feature = parseGeoJsonRawFeature(getFeature({index}));

    if (feature && feature.geometry && acceptableTypes.includes(feature.geometry.type)) {
      const cleaned = Object.assign({}, feature);
      cleaned.geometry = flattenGeometryCollection(feature.geometry);
      // store index of the data in feature properties
      cleaned.properties = Object.assign({}, feature.properties ?? {}, {index});

      dataToFeature[index] = cleaned;
    } else {
      dataToFeature[index] = null;
    }
  }

  return dataToFeature;
}

/**
 * Parse raw data to GeoJson point feature coordinates
 */
export function getGeojsonPointDataMaps(
  dataContainer: DataContainerInterface,
  getFeature: GetFeature
): GeojsonPointDataMaps {
  const acceptableTypes = ['Point', 'MultiPoint', 'GeometryCollection'];

  const dataToFeature: GeojsonPointDataMaps = [];

  for (let index = 0; index < dataContainer.numRows(); index++) {
    const feature = parseGeoJsonRawFeature(getFeature(dataContainer.rowAsArray(index)));

    if (feature && feature.geometry && acceptableTypes.includes(feature.geometry.type)) {
      dataToFeature[index] =
        feature.geometry.type === 'Point' || feature.geometry.type === 'MultiPoint'
          ? feature.geometry.coordinates
          : // @ts-expect-error Property 'geometries' does not exist on type 'LineString'
            (feature.geometry.geometries || []).reduce((accu, f) => {
              if (f.type === 'Point') {
                accu.push(f.coordinates);
              } else if (f.type === 'MultiPoint') {
                accu.push(...f.coordinates);
              }

              return accu;
            }, []);
    } else {
      dataToFeature[index] = null;
    }
  }

  return dataToFeature;
}

/**
 * Parse geojson from string
 * @param {String} geoString
 * @returns {null | Object} geojson object or null if failed
 */
const WKT_PREFIX_RE =
  /^\s*(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\s*[(ZME]/i;

function parseGeometryFromString(geoString: string): Feature | null {
  let parsedGeo;

  if (WKT_PREFIX_RE.test(geoString)) {
    // WKT: starts with a geometry keyword (POINT, POLYGON, …)
    try {
      parsedGeo = parseSync(geoString, WKTLoader);
    } catch (e) {
      return null;
    }
  } else {
    const firstChar = geoString.charAt(geoString.search(/\S/));
    if (firstChar === '{' || firstChar === '[') {
      // GeoJSON as a JSON string
      try {
        parsedGeo = JSON.parse(geoString);
      } catch (e) {
        return null;
      }
    } else if (firstChar) {
      // try parse as WKB hex string
      try {
        const buffer = Buffer.from(geoString, 'hex');
        parsedGeo = parseWkbGeometry(toArrayBuffer(buffer));
      } catch (e) {
        return null;
      }
    } else {
      return null;
    }
  }

  if (!parsedGeo) {
    return null;
  }

  const normalized = normalize(parsedGeo);

  if (!normalized || !Array.isArray(normalized.features)) {
    // fail to normalize geojson
    return null;
  }

  return normalized.features[0];
}

type Bounds2D = [number, number, number, number];

function getGeometryBounds(geometry: Geometry | null): Bounds2D | null {
  const bounds: Bounds2D = [Infinity, Infinity, -Infinity, -Infinity];
  const addPosition = (lng: number, lat: number) => {
    bounds[0] = Math.min(bounds[0], lng);
    bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lng);
    bounds[3] = Math.max(bounds[3], lat);
  };
  const addGeometry = (geom: Geometry | null): boolean => {
    if (geom?.type === 'GeometryCollection') {
      // A malformed member invalidates the collection, including any positions visited so far.
      return Array.isArray(geom.geometries) && geom.geometries.every(addGeometry);
    }
    if (!geom?.coordinates?.length || typeof positionDepth[geom.type] !== 'number') return false;
    visitPositions(geom.coordinates, positionDepth[geom.type], addPosition);
    return true;
  };
  return addGeometry(geometry) && Number.isFinite(bounds[0]) ? bounds : null;
}

function getFeatureCenter(feature: Feature): number[] | null {
  const bounds = getGeometryBounds(feature.geometry);
  if (!bounds) return null;
  // Retain explicit feature bounds for label placement, including 3D bounding boxes.
  const {bbox} = feature;
  const extent =
    Array.isArray(bbox) && (bbox.length === 4 || bbox.length === 6) && bbox.every(Number.isFinite)
      ? bbox
      : bounds;
  const dimensions = extent.length / 2;
  return [extent[0] / 2 + extent[dimensions] / 2, extent[1] / 2 + extent[dimensions + 1] / 2];
}

/** Get layer bounds from sampled features. */
export function getGeojsonBounds(features: GeojsonDataMaps = []): BBox | null {
  const maxCount = 10000;
  const samples = features.length > maxCount ? getSampleData(features, maxCount) : features;
  const bounds: Bounds2D = [Infinity, Infinity, -Infinity, -Infinity];
  for (const feature of samples) {
    const extent = feature && 'geometry' in feature && getGeometryBounds(feature.geometry);
    if (!extent) continue;
    bounds[0] = Math.min(bounds[0], extent[0]);
    bounds[1] = Math.min(bounds[1], extent[1]);
    bounds[2] = Math.max(bounds[2], extent[2]);
    bounds[3] = Math.max(bounds[3], extent[3]);
  }
  return Number.isFinite(bounds[0]) ? bounds : null;
}

export const featureToDeckGlGeoType = {
  Point: 'point',
  MultiPoint: 'point',
  LineString: 'line',
  MultiLineString: 'line',
  Polygon: 'polygon',
  MultiPolygon: 'polygon'
};

export type DeckGlGeoTypes = {
  point: boolean;
  line: boolean;
  polygon: boolean;
};

/**
 * Parse geojson from string
 */
export function getGeojsonFeatureTypes(allFeatures: GeojsonDataMaps): DeckGlGeoTypes {
  // @ts-expect-error some test cases only have 1 geotype
  const featureTypes: DeckGlGeoTypes = {};
  const addGeometry = geometry => {
    if (geometry?.type === 'GeometryCollection') {
      if (Array.isArray(geometry.geometries)) geometry.geometries.forEach(addGeometry);
    } else {
      const geoType = featureToDeckGlGeoType[geometry?.type];
      if (geoType) featureTypes[geoType] = true;
    }
  };
  for (let f = 0; f < allFeatures.length; f++) {
    const feature = allFeatures[f];
    if (feature && 'geometry' in feature) {
      addGeometry(feature.geometry);
    }
  }

  return featureTypes;
}

type CoordsType = [number, number, number, number | null] & {
  datumIndex: number;
  datum: number[];
};

export function groupColumnsAsGeoJson(
  dataContainer: DataContainerInterface,
  columns: LayerColumns,
  sortByColumn = 'timestamp',
  // Optional output for table-mode Trip animation, aligned with the returned features.
  dataToTimeStamp?: number[][]
): Feature[] {
  const groupedById: {[key: string]: CoordsType[]} = Object.create(null);
  const sortByFieldIdx = columns[sortByColumn].fieldIdx;
  const sortByRequired = !columns[sortByColumn].optional;
  for (let index = 0; index < dataContainer.numRows(); index++) {
    // note: can materialize the row
    const datum = dataContainer.rowAsArray(index);
    // Convert id to string to ensure consistent object key behavior
    // (numeric keys are sorted differently than string keys in Object.entries)
    const rawId = datum[columns.id.fieldIdx];
    if (rawId == null) {
      // Skip rows with missing IDs to avoid grouping them under "null"/"undefined"
      continue;
    }
    const id = String(rawId);
    const lat = datum[columns.lat.fieldIdx];
    const lon = datum[columns.lng.fieldIdx];
    const altitude = columns.altitude ? datum[columns.altitude.fieldIdx] : 0;
    const sortBy = sortByFieldIdx > -1 ? datum[sortByFieldIdx] : null;
    // @ts-expect-error
    const coords: CoordsType = [lon, lat, altitude, sortBy];
    // Adding references to the original data to the coordinates array
    coords.datumIndex = index;
    coords.datum = datum;
    if (!groupedById[id]) groupedById[id] = [];

    if (
      Number.isFinite(lon) &&
      Number.isFinite(lat) &&
      (!sortByRequired || sortBy || sortBy === 0)
    ) {
      // only push points if lat,lng,and sortby exist
      groupedById[id].push(coords);
    }
  }

  const groups = Object.values(groupedById);
  // Match Trip's timestamp parser: prefer a trip that can identify the time format.
  const sampleTrip =
    sortByColumn === 'timestamp' &&
    (groups.find(items => items.some(item => item[3] !== 0)) || groups.find(items => items.length));
  // Zero is valid in both Unix units but cannot identify either format for the analyzer.
  const sampleTimes = sampleTrip ? sampleTrip.map(item => item[3]).filter(time => time !== 0) : [];
  const timeFormat = sampleTimes.length
    ? getTripTimestampFormat(sampleTimes)?.format
    : sampleTrip
    ? 'X'
    : null;

  const result: Feature[] = groups.map((items, index) => {
    if (sortByFieldIdx > -1) {
      if (!timeFormat || items.every(item => typeof item[3] === 'number')) {
        // Numeric timestamps already sort chronologically, without parsing or a sort cache.
        items.sort((a, b) => ascending(a[3] as any, b[3] as any));
        if (timeFormat && dataToTimeStamp) {
          dataToTimeStamp[index] = items.map(
            item => timeToUnixMilli(item[3] as number, timeFormat)!
          );
        }
      } else {
        // Parse once, then retain the sorted timestamps for Trip animation.
        const sorted = items
          .map(item => ({item, time: timeToUnixMilli(item[3] as number, timeFormat)!}))
          .sort((a, b) => ascending(a.time, b.time));
        sorted.forEach(({item}, i) => {
          items[i] = item;
        });
        if (dataToTimeStamp) {
          dataToTimeStamp[index] = sorted.map(({time}) => time);
        }
      }
    }
    return {
      type: 'Feature' as const,
      geometry: {
        type: 'LineString' as const,
        coordinates: items as Position[]
      },
      properties: {
        index,
        // values are used for valueAccessor in TripLayer.formatLayerData()
        // Note: this can cause row materialization in case of non-row based containers
        values: items.map(item => dataContainer.rowAsArray(item.datumIndex))
      }
    };
  });
  return result;
}

/**
 * Find id / ts / lat / lng columns from a table and assign it to layer columns
 */
export function detectTableColumns(
  dataset: KeplerTable,
  layerColumns: LayerColumns,
  sortBy = 'timestamp'
) {
  const {fields, fieldPairs} = dataset;
  if (!fieldPairs.length || !fields.length) {
    return null;
  }
  // find sort by field
  const sortByFieldIdx = fields.findIndex(f => f.type === ALL_FIELD_TYPES.timestamp);
  // find id column: support id, uuid, xxx_id and xxx_uuid columns
  const idFieldIdx = fields.findIndex(f => f.name?.toLowerCase().match(/^(id|uuid|._id|._uuid)$/g));

  if (sortByFieldIdx > -1 && idFieldIdx > -1) {
    const pointColumns = assignPointPairToLayerColumn(fieldPairs[0], true);
    return {
      columns: {
        ...Object.keys(layerColumns).reduce(
          (accu, col) => ({
            ...accu,
            [col]: pointColumns[col] ?? layerColumns[col]
          }),
          {}
        ),
        geojson: {
          value: null,
          fieldIdx: -1
          // optional: true
        },
        id: {
          value: fields[idFieldIdx].name,
          fieldIdx: idFieldIdx
          // optional: false
        },
        [sortBy]: {
          value: fields[sortByFieldIdx].name,
          fieldIdx: sortByFieldIdx
          // optional: false
        }
      },
      label: fieldPairs[0].defaultName
    };
  }

  return null;
}

export function applyFiltersToTableColumns(
  dataset: KeplerTable,
  dataToFeature: GeojsonDataMaps
): GeojsonDataMaps {
  const {dataContainer, filteredIndex} = dataset;
  if (filteredIndex.length === dataContainer.numRows()) {
    // Only apply the filtering when something is to be filtered out
    return dataToFeature;
  }

  const filteredIndexSet = new Set(filteredIndex);
  const filteredFeatures: GeojsonDataMaps = [];
  for (const feature of dataToFeature) {
    // @ts-expect-error geometry.coordinates not available for BinaryFeatureCollection
    if (!feature || !feature.geometry || !feature.geometry.coordinates) {
      continue;
    }
    // @ts-expect-error geometry.coordinates not available for GeometryCollection
    const filteredCoords = feature.geometry.coordinates.filter(c =>
      filteredIndexSet.has(c.datumIndex)
    );
    if (filteredCoords.length > 0) {
      filteredFeatures.push({
        ...feature,
        geometry: {
          // @ts-expect-error BinaryFeatureCollection
          ...feature.geometry,
          coordinates: filteredCoords
        },
        properties: {
          // @ts-expect-error BinaryFeatureCollection
          ...feature.properties,
          values: filteredCoords.map(c => dataContainer.rowAsArray(c.datumIndex))
        }
      });
    }
  }
  return filteredFeatures;
}
