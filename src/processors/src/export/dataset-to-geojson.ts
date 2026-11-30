// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {h3IsValid, idToPolygonGeo} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES, EXPORT_DATA_TYPE, GEOARROW_EXTENSIONS} from '@kepler.gl/constants';
import {parseGeoJsonRawFeature} from '@kepler.gl/layers';
import {parseGeometry} from '@kepler.gl/table';
import {Field, FieldPair} from '@kepler.gl/types';
import {DataContainerInterface, isArrowVector, parseFieldValue} from '@kepler.gl/utils';
import type {Feature, FeatureCollection, Geometry, Position} from 'geojson';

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

function attributeValue(value: unknown, field: Field): string | number | boolean | null {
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

/** The WKB decoder flattens XYZ and XYM to the same three-element position. */
function wkbHasMeasureOnly(raw: unknown): boolean {
  let bytes: Uint8Array;
  if (ArrayBuffer.isView(raw)) {
    bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  } else if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else if (typeof raw === 'string' && /^(00|01)[0-9a-f]{8}/i.test(raw)) {
    // Hex WKB needs only its five-byte header decoded here.
    bytes = Uint8Array.from({length: 5}, (_, i) => parseInt(raw.slice(2 * i, 2 * i + 2), 16));
  } else {
    return false;
  }
  if (bytes.byteLength < 5 || bytes[0] > 1) return false;
  const type = new DataView(bytes.buffer, bytes.byteOffset, 5).getUint32(1, bytes[0] === 1);
  // ISO WKB uses the 2000 range for XYM. EWKB sets the M bit without the Z bit.
  return (type >= 2000 && type < 3000) || (type & 0xc0000000) === 0x40000000;
}

type CollectionOptions = {hiddenColumns?: string[]; fieldPairs?: FieldPair[]};

/**
 * Turn dataset rows into a FeatureCollection.
 * Columns listed in `hiddenColumns` are left out of feature properties.
 * A geometry column is still used to build the feature geometry.
 */
export function datasetToFeatureCollection(
  data: DataContainerInterface,
  fields: Field[],
  options: CollectionOptions = {}
): FeatureCollection {
  return buildExportFeatureCollection({...options, data, fields});
}

export function buildExportFeatureCollection({
  data,
  fields,
  hiddenColumns,
  fieldPairs,
  dataType
}: CollectionOptions & {
  data: DataContainerInterface;
  fields: Field[];
  dataType?: string;
}): FeatureCollection {
  const hidden = new Set(hiddenColumns ?? []);
  const plan = geometryPlan(fields, fieldPairs);
  const geometryFieldIndex = plan.kind === 'geo' || plan.kind === 'h3' ? plan.fieldIndex : -1;
  const encoding = fields[geometryFieldIndex]?.metadata?.get?.('ARROW:extension:name');
  const shapefile = dataType === EXPORT_DATA_TYPE.SHAPEFILE;
  const checkWkbMeasure = !encoding || encoding === GEOARROW_EXTENSIONS.WKB;
  let nativePointIsXYM = false;
  if (shapefile && encoding === GEOARROW_EXTENSIONS.POINT) {
    // A filtered container maps the row back to the source Arrow column.
    const [column] = data.mapIndex((_, source) => source.getColumn?.(geometryFieldIndex), {end: 1});
    nativePointIsXYM = isArrowVector(column) && column.type.children?.[0]?.name === 'xym';
  }
  const features: Feature[] = [];

  for (let rowIndex = 0; rowIndex < data.numRows(); rowIndex++) {
    const properties: Record<string, string | number | boolean | null> = {};
    fields.forEach((field, fieldIndex) => {
      if (hidden.has(field.name) || fieldIndex === geometryFieldIndex) {
        return;
      }
      properties[field.name] = attributeValue(data.valueAt(rowIndex, fieldIndex), field);
    });

    let geometry: Geometry | null = null;
    if (plan.kind === 'geo') {
      const raw = data.valueAt(rowIndex, plan.fieldIndex);
      // Unannotated WKB may use any buffer view; native GeoArrow views contain coordinates.
      const geometryValue =
        !encoding && ArrayBuffer.isView(raw)
          ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
          : raw;
      geometry =
        parseGeometry(raw)?.geometry ??
        parseGeoJsonRawFeature(geometryValue, encoding)?.geometry ??
        null;
      if (
        shapefile &&
        geometry?.type === 'Point' &&
        geometry.coordinates?.length === 3 &&
        (nativePointIsXYM || (checkWkbMeasure && wkbHasMeasureOnly(raw)))
      ) {
        geometry = {type: 'Point', coordinates: geometry.coordinates.slice(0, 2)};
      }
    } else if (plan.kind === 'latlng') {
      geometry = pointGeometry(data, rowIndex, plan.pair);
    } else if (plan.kind === 'h3') {
      const index = String(data.valueAt(rowIndex, plan.fieldIndex) ?? '');
      geometry =
        (h3IsValid(index)
          ? (idToPolygonGeo({id: index}, {isClosed: true})?.geometry as Geometry | undefined)
          : null) ?? null;
    }

    features.push({type: 'Feature', geometry: geometry as Geometry, properties});
  }

  return {type: 'FeatureCollection', features};
}
