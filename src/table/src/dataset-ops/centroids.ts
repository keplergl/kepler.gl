// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {generateHashId} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {Field, ProtoDataset, ProtoDatasetField} from '@kepler.gl/types';
import {FIELD_DISPLAY_FORMAT} from '@kepler.gl/utils';

import {getGeometryCentroid} from './centroid-geometry';
import {parseGeometry} from './geometry';
import {copyFieldAs, makeResultProtoDataset} from './proto-dataset';
import {findFieldByName, needsGeometryConversion, rowCount, rowValue} from './table-helpers';
import {CentroidsDatasetConfig, DatasetOpsTable} from './types';

const GEOMETRY_FIELD_TYPES = new Set<string>([
  ALL_FIELD_TYPES.geojson,
  ALL_FIELD_TYPES.geoarrow,
  ALL_FIELD_TYPES.point
]);

export function isCentroidGeometryField(field: {type?: string}): boolean {
  return Boolean(field.type && GEOMETRY_FIELD_TYPES.has(field.type));
}

/** Source columns kept in the result: all but the converted geometry, unless chosen explicitly. */
export function getCentroidsColumns(
  fields: Field[],
  {fieldName, columns}: {fieldName: string | null; columns?: string[]}
): string[] {
  return fields
    .map(field => field.name)
    .filter(name => (columns ? columns.includes(name) : name !== fieldName));
}

/** Read a cell in a form that is still a readable geometry outside its Arrow container. */
function readValue(dataset: DatasetOpsTable, rowIndex: number, field: Field): unknown {
  const value = rowValue(dataset, rowIndex, field);
  return value != null && needsGeometryConversion(field)
    ? FIELD_DISPLAY_FORMAT[ALL_FIELD_TYPES.geoarrow](value, field)
    : value;
}

function copyField(field: Field): ProtoDatasetField {
  return needsGeometryConversion(field)
    ? {name: field.name, type: ALL_FIELD_TYPES.geojson, analyzerType: 'GEOMETRY_FROM_STRING'}
    : copyFieldAs(field, field.name);
}

/** Keep the names ending in _lat and _lng, so the pair is recognized as a point. */
function getCoordinateNames(usedNames: string[]): [string, string] {
  const used = new Set(usedNames.map(name => name.toLowerCase()));
  for (let i = 0; ; i++) {
    const prefix = i ? `centroid_${i}` : 'centroid';
    if (!used.has(`${prefix}_lat`) && !used.has(`${prefix}_lng`)) {
      return [`${prefix}_lat`, `${prefix}_lng`];
    }
  }
}

/**
 * Converts every row's geometry to its centroid and returns a point dataset with latitude and
 * longitude columns. Rows without a usable geometry are kept with empty coordinates.
 */
export function centroidsDataset(
  dataset: DatasetOpsTable,
  config: CentroidsDatasetConfig
): ProtoDataset {
  const geometryField = findFieldByName(dataset.fields, config.fieldName);
  if (!geometryField) {
    throw new Error(`Geometry column "${config.fieldName}" was not found`);
  }
  if (!isCentroidGeometryField(geometryField)) {
    throw new Error(`Column "${config.fieldName}" does not contain geometry`);
  }

  const columns = new Set(getCentroidsColumns(dataset.fields, config));
  const includedFields = dataset.fields.filter(field => columns.has(field.name));
  const [latName, lngName] = getCoordinateNames(includedFields.map(field => field.name));

  const n = rowCount(dataset);
  let hasCentroid = false;
  const rows = Array.from({length: n}, (_, row) => {
    const feature = parseGeometry(readValue(dataset, row, geometryField), true);
    const centroid = getGeometryCentroid(feature?.geometry);
    hasCentroid = hasCentroid || Boolean(centroid);
    return [
      centroid ? centroid[1] : null,
      centroid ? centroid[0] : null,
      ...includedFields.map(field => readValue(dataset, row, field))
    ];
  });
  if (n > 0 && !hasCentroid) {
    throw new Error(`Column "${config.fieldName}" has no valid geometry`);
  }

  return makeResultProtoDataset({
    source: dataset,
    type: 'centroids',
    operationId: config.operationId || generateHashId(6),
    label: config.label || `centroids-${config.resultId || generateHashId(6)}`,
    resultId: config.resultId,
    // Coordinates come first so automatic layers prefer them when the source also has its own
    // latitude and longitude columns.
    fields: [
      {name: latName, type: ALL_FIELD_TYPES.real, analyzerType: 'FLOAT'},
      {name: lngName, type: ALL_FIELD_TYPES.real, analyzerType: 'FLOAT'},
      ...includedFields.map(copyField)
    ],
    rows,
    normalizeBigInts: true
  });
}
