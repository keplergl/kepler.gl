// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {h3IsValid, idToPolygonGeo} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {parseGeoJsonRawFeature} from '@kepler.gl/layers';
import {parseGeometry} from '@kepler.gl/table';
import {Field, FieldPair} from '@kepler.gl/types';
import {DataContainerInterface, parseFieldValue} from '@kepler.gl/utils';
import type {Feature, FeatureCollection, Geometry, Position} from 'geojson';

type FeatureCollectionOptions = {hiddenColumns?: string[]; fieldPairs?: FieldPair[]};
type ExportMode = 'flat' | 'geojson' | 'geojson-flat';

type GeometryPlan =
  | {kind: 'geo'; fieldIndex: number}
  | {kind: 'latlng'; pair: FieldPair}
  | {kind: 'h3'; fieldIndex: number}
  | {kind: 'none'};

function geometryPlan(fields: Field[], fieldPairs: FieldPair[] = []): GeometryPlan {
  const geoIndex = fields.findIndex(
    field =>
      field.type === ALL_FIELD_TYPES.geojson ||
      field.type === ALL_FIELD_TYPES.geoarrow ||
      field.type === ALL_FIELD_TYPES.point
  );
  if (geoIndex >= 0) {
    return {kind: 'geo', fieldIndex: geoIndex};
  }
  if (fieldPairs[0]) {
    return {kind: 'latlng', pair: fieldPairs[0]};
  }
  const h3Index = fields.findIndex(field => field.type === ALL_FIELD_TYPES.h3);
  if (h3Index >= 0) {
    return {kind: 'h3', fieldIndex: h3Index};
  }
  return {kind: 'none'};
}

function attributeValue(value: unknown, field: Field, preserveStructure: boolean): unknown {
  if (value == null) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (preserveStructure && typeof value === 'object') {
    if (Array.isArray(value)) {
      return value;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      return value;
    }
  }
  const formatted = parseFieldValue(value, field.type, field);
  return formatted === '' ? null : formatted;
}

function pointGeometry(
  data: DataContainerInterface,
  rowIndex: number,
  pair: FieldPair
): Geometry | null {
  const latValue = data.valueAt(rowIndex, pair.pair.lat.fieldIdx);
  const lngValue = data.valueAt(rowIndex, pair.pair.lng.fieldIdx);
  if (
    ![latValue, lngValue].every(
      value => typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    )
  ) {
    return null;
  }
  const lat = Number(latValue);
  const lng = Number(lngValue);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  const altitudeIndex = pair.pair.altitude?.fieldIdx;
  const altitudeValue =
    altitudeIndex === undefined ? undefined : data.valueAt(rowIndex, altitudeIndex);
  const altitude =
    altitudeValue == null || altitudeValue === '' ? undefined : Number(altitudeValue);
  const coordinates: Position =
    altitude !== undefined && Number.isFinite(altitude) ? [lng, lat, altitude] : [lng, lat];
  return {type: 'Point', coordinates};
}

/**
 * Turn dataset rows into a FeatureCollection.
 * Columns listed in `hiddenColumns` are left out of feature properties.
 * A geometry column is still used to build the feature geometry.
 */
export function datasetToFeatureCollection(
  data: DataContainerInterface,
  fields: Field[],
  options: FeatureCollectionOptions = {}
): FeatureCollection {
  return buildFeatureCollection(data, fields, options, 'flat');
}

/** Serialize JSON-native feature data without using desktop/table display formatting. */
export function encodeGeoJson(
  data: DataContainerInterface,
  fields: Field[],
  options: FeatureCollectionOptions
): string {
  const collection = buildFeatureCollection(data, fields, options, 'geojson');
  try {
    return JSON.stringify(collection);
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    // Programmatic datasets can contain non-JSON values, such as cyclic objects
    // or nested BigInt. Keep their previous export formatting as a fallback.
    return JSON.stringify(buildFeatureCollection(data, fields, options, 'geojson-flat'));
  }
}

function buildFeatureCollection(
  data: DataContainerInterface,
  fields: Field[],
  options: FeatureCollectionOptions,
  mode: ExportMode
): FeatureCollection {
  const hidden = new Set(options.hiddenColumns ?? []);
  const plan = geometryPlan(fields, options.fieldPairs);
  const geometryFieldIndex = plan.kind === 'geo' || plan.kind === 'h3' ? plan.fieldIndex : -1;
  const features: Feature[] = [];
  // A column named __proto__ is data, not a prototype setter.
  const useDictionary = mode !== 'flat' && fields.some(field => field.name === '__proto__');
  const preserveStructure = mode === 'geojson';

  for (let rowIndex = 0; rowIndex < data.numRows(); rowIndex++) {
    const properties: Record<string, unknown> = useDictionary ? Object.create(null) : {};
    fields.forEach((field, fieldIndex) => {
      if (hidden.has(field.name) || fieldIndex === geometryFieldIndex) {
        return;
      }
      const value = data.valueAt(rowIndex, fieldIndex);
      properties[field.name] = attributeValue(value, field, preserveStructure);
    });

    let geometry: Geometry | null = null;
    let sourceFeature: Feature | null = null;
    if (plan.kind === 'geo') {
      const raw = data.valueAt(rowIndex, plan.fieldIndex);
      const encoding = fields[plan.fieldIndex].metadata?.get?.('ARROW:extension:name');
      // Unannotated WKB may use any buffer view; native GeoArrow views contain coordinates.
      const geometryValue =
        !encoding && ArrayBuffer.isView(raw)
          ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
          : raw;
      sourceFeature = parseGeometry(raw) ?? parseGeoJsonRawFeature(geometryValue, encoding);
      geometry = sourceFeature?.geometry ?? null;
    } else if (plan.kind === 'latlng') {
      geometry = pointGeometry(data, rowIndex, plan.pair);
    } else if (plan.kind === 'h3') {
      const index = String(data.valueAt(rowIndex, plan.fieldIndex) ?? '');
      geometry =
        (h3IsValid(index)
          ? (idToPolygonGeo({id: index}, {isClosed: true})?.geometry as Geometry | undefined)
          : null) ?? null;
    }

    const feature: Feature = {type: 'Feature', geometry: geometry as Geometry, properties};
    if (mode !== 'flat' && sourceFeature) {
      const {id, bbox} = sourceFeature;
      if (typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id))) {
        feature.id = id;
      }
      if (
        Array.isArray(bbox) &&
        (bbox.length === 4 || bbox.length === 6) &&
        bbox.every(Number.isFinite)
      ) {
        feature.bbox = bbox;
      }
    }
    features.push(feature);
  }

  return {type: 'FeatureCollection', features};
}
