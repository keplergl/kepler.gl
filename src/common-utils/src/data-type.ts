// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Analyzer, DATA_TYPES as AnalyzerDATA_TYPES} from 'type-analyzer';
import {ArrowTableInterface, ApacheVectorInterface, RowData, Field} from '@kepler.gl/types';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {console as globalConsole} from 'global/window';
import {range} from 'd3-array';
import {isHexWkb, notNullorUndefined} from './data';
import {h3IsValid} from './h3-utils';

const H3_ANALYZER_TYPE = 'H3';

// a plain decimal number, optionally in scientific notation: 12, -0.5, .5, 1.5e+10, 2E-4
const DECIMAL_NUMBER_REGEX = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const INTEGER_REGEX = /^[+-]?\d+$/;

/**
 * type-analyzer reports NUMBER for values that pass `!isNaN` but match neither its INT nor
 * its FLOAT regex, which in practice is mostly scientific notation such as `1.5e+10`. Such a
 * value is safe to read as a real number unless it is a non decimal literal (`0x1A`, also hex
 * hashes and addresses) or an integer beyond the safe range (64-bit ids), both of which
 * parseFloat would misread or round.
 */
function isRealNumberSample(value: unknown): boolean {
  if (!notNullorUndefined(value) || value === '') {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value !== 'string' || !DECIMAL_NUMBER_REGEX.test(value)) {
    return false;
  }
  const asNumber = Number(value);
  return (
    Number.isFinite(asNumber) && (!INTEGER_REGEX.test(value) || Number.isSafeInteger(asNumber))
  );
}

/**
 * type-analyzer uses `isNaN(value)`, which throws on BigInt
 * ("Cannot convert a BigInt value to a number"). Arrow/Parquet Int64
 * columns yield BigInt in JS, so stringify those samples first.
 */
function toTypeAnalyzerValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  return value;
}

function isGeoJsonGeometry(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== 'object' || depth > 32) return false;
  const geometry = value as Record<string, unknown>;
  if (geometry.type === 'Feature') return isGeoJsonGeometry(geometry.geometry, depth + 1);
  if (geometry.type === 'GeometryCollection') {
    return (
      Array.isArray(geometry.geometries) &&
      geometry.geometries.every(child => isGeoJsonGeometry(child, depth + 1))
    );
  }
  const position = (coordinates: unknown): coordinates is number[] =>
    Array.isArray(coordinates) &&
    coordinates.length >= 2 &&
    coordinates.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate));
  const positions = (coordinates: unknown, minimum: number): coordinates is number[][] =>
    Array.isArray(coordinates) &&
    (coordinates.length === 0 || coordinates.length >= minimum) &&
    coordinates.every(position);
  const ring = (coordinates: unknown): boolean =>
    positions(coordinates, 4) &&
    (coordinates.length === 0 ||
      (coordinates[0].length === coordinates[coordinates.length - 1].length &&
        coordinates[0].every(
          (coordinate, index) => coordinate === coordinates[coordinates.length - 1][index]
        )));
  const polygon = (coordinates: unknown): boolean =>
    Array.isArray(coordinates) && coordinates.every(ring);
  switch (geometry.type) {
    case 'Point':
      return position(geometry.coordinates);
    case 'MultiPoint':
      return positions(geometry.coordinates, 1);
    case 'LineString':
      return positions(geometry.coordinates, 2);
    case 'MultiLineString':
      return (
        Array.isArray(geometry.coordinates) &&
        geometry.coordinates.every(line => positions(line, 2))
      );
    case 'Polygon':
      return polygon(geometry.coordinates);
    case 'MultiPolygon':
      return Array.isArray(geometry.coordinates) && geometry.coordinates.every(polygon);
    default:
      return false;
  }
}

/** Validate the complete WKT collection before changing a text column's type. */
function isWktGeometryCollection(value: string): boolean {
  let cursor = 0;
  const consume = (pattern: RegExp): string | undefined => {
    const match = pattern.exec(value.slice(cursor));
    if (!match) return undefined;
    cursor += match[0].length;
    // Captures exclude leading whitespace; punctuation only needs a truthy result.
    return match[1] ?? match[0];
  };
  const number = DECIMAL_NUMBER_REGEX.source.slice(1, -1);
  const positionPattern = new RegExp(`^\\s*(${number})\\s+(${number})((?:\\s+${number})*)`, 'i');
  const group = (read: () => unknown): unknown[] | null => {
    if (!consume(/^\s*\(/)) return null;
    const items: unknown[] = [];
    do {
      const item = read();
      if (item == null) return null;
      items.push(item);
    } while (consume(/^\s*,/));
    return consume(/^\s*\)/) ? items : null;
  };
  const readGeometry = (depth: number, inheritedDimensions?: number): unknown => {
    if (depth > 32) return null;
    const type = consume(
      /^\s*(GEOMETRYCOLLECTION|MULTIPOLYGON|MULTILINESTRING|MULTIPOINT|POLYGON|LINESTRING|POINT)\b/i
    )?.toUpperCase();
    if (!type) return null;
    const dimension = consume(/^\s+(ZM|Z|M)\b/i)?.toUpperCase();
    const dimensions = dimension ? (dimension === 'ZM' ? 4 : 3) : inheritedDimensions;
    if (consume(/^\s*EMPTY\b/i)) return {};
    if (type === 'GEOMETRYCOLLECTION') {
      return group(() => readGeometry(depth + 1, dimensions));
    }
    const readCoordinates = (level: number): unknown => {
      if (level > 3) return null;
      if (/^\s*\(/.test(value.slice(cursor))) return group(() => readCoordinates(level + 1));
      const match = positionPattern.exec(value.slice(cursor));
      if (!match) return null;
      cursor += match[0].length;
      // Capture common XY positions directly, without splitting/trimming each tuple.
      const coordinates = [+match[1], +match[2]];
      for (const coordinate of match[3].match(/\S+/g) || []) coordinates.push(+coordinate);
      return coordinates.every(Number.isFinite) &&
        (!dimensions || coordinates.length === dimensions)
        ? coordinates
        : null;
    };
    let coordinates = group(() => readCoordinates(0));
    if (!coordinates) return null;
    if (type === 'POINT') {
      if (coordinates.length !== 1) return null;
      coordinates = coordinates[0] as unknown[];
    } else if (
      type === 'MULTIPOINT' &&
      coordinates.every(point => Array.isArray(point) && point.length === 1)
    ) {
      coordinates = coordinates.map(point => (point as unknown[])[0]);
    }
    const types = {
      POINT: 'Point',
      MULTIPOINT: 'MultiPoint',
      LINESTRING: 'LineString',
      MULTILINESTRING: 'MultiLineString',
      POLYGON: 'Polygon',
      MULTIPOLYGON: 'MultiPolygon'
    };
    return isGeoJsonGeometry({type: types[type], coordinates}) ? {} : null;
  };
  return readGeometry(0) != null && value.slice(cursor).trim() === '';
}

function isAdditionalGeometry(value: unknown): boolean {
  if (typeof value !== 'string') return isGeoJsonGeometry(value);
  if (/^GEOMETRYCOLLECTION\b/i.test(value)) return isWktGeometryCollection(value);
  if (!value.startsWith('{')) return false;
  try {
    return isGeoJsonGeometry(JSON.parse(value));
  } catch {
    return false;
  }
}

/** @internal Distinguish complete WKB from numeric lookalikes during import. */
export function isCompleteWkb(value: unknown): boolean {
  if (typeof value !== 'string' || !isHexWkb(value)) return false;
  const length = value.length / 2;
  const uint32 = (offset: number, littleEndian: boolean): number => {
    if (offset + 4 > length) throw new Error('Truncated WKB');
    let number = 0;
    for (let i = 0; i < 4; i++) {
      const byte = parseInt(value.slice((offset + i) * 2, (offset + i + 1) * 2), 16);
      number += byte * 256 ** (littleEndian ? i : 3 - i);
    }
    return number;
  };
  const endOfGeometry = (offset: number, depth: number): number => {
    if (depth > 32 || offset + 5 > length) throw new Error('Invalid WKB');
    const order = value.slice(offset * 2, offset * 2 + 2);
    if (order !== '00' && order !== '01') throw new Error('Invalid WKB byte order');
    const littleEndian = order === '01';
    const rawType = uint32(offset + 1, littleEndian);
    const type = rawType & 0x1fffffff;
    const dimensions =
      2 +
      Number(Boolean(rawType & 0x80000000) || [1, 3].includes(Math.floor(type / 1000))) +
      Number(Boolean(rawType & 0x40000000) || [2, 3].includes(Math.floor(type / 1000)));
    const baseType = type % 1000;
    if (baseType < 1 || baseType > 7 || type >= 4000) throw new Error('Invalid WKB type');
    let cursor = offset + 5 + (rawType & 0x20000000 ? 4 : 0);
    if (baseType === 1) return cursor + dimensions * 8;
    const count = uint32(cursor, littleEndian);
    cursor += 4;
    if (baseType === 2) return cursor + count * dimensions * 8;
    if (count > (length - cursor) / (baseType === 3 ? 4 : 5)) throw new Error('Truncated WKB');
    for (let i = 0; i < count; i++) {
      if (baseType === 3) {
        const points = uint32(cursor, littleEndian);
        cursor += 4 + points * dimensions * 8;
      } else {
        cursor = endOfGeometry(cursor, depth + 1);
      }
      if (cursor > length) throw new Error('Truncated WKB');
    }
    return cursor;
  };
  try {
    return endOfGeometry(0, 0) === length;
  } catch {
    return false;
  }
}

/**
 * type-analyzer's unanchored year-first regex matches a prefix of slash dates
 * (e.g. 09/17/20 in 09/17/2016), and it has no day-first formats. Correct only complete
 * date samples. Keep the month-first default unless every sample is a valid day-first date
 * and at least one day exceeds 12; ambiguous or conflicting samples cannot decide.
 */
function correctSlashDateFormat(format: string, samples: unknown[], hasTime: boolean): string {
  const [dateFormat] = format.match(/^(?:YYYY\/M\/D|M\/D\/YYYY)/) || [];
  const dates = samples.map(value =>
    typeof value === 'string' ? (hasTime ? value.split(/[ T]/)[0] : value) : ''
  );
  if (!dateFormat || !dates.length || !dates.every(d => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(d))) {
    return format;
  }

  let hasDayFirstEvidence = false;
  const allDayFirst = dates.every(value => {
    const [day, month, year] = value.split('/').map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    hasDayFirstEvidence ||= day > 12;
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  });
  const corrected = allDayFirst && hasDayFirstEvidence ? 'D/M/YYYY' : 'M/D/YYYY';
  return corrected + format.slice(dateFormat.length);
}

/**
 * type-analyzer only recognizes lower case "am" and "pm" after a space. For other
 * spellings it returns a 24-hour format, which would read 10 PM as 10 AM.
 */
function correctMeridiemFormat(format: string, samples: unknown[]): string {
  const hasMeridiem = samples.some(
    value => typeof value === 'string' && /\d\s*[ap]m$/i.test(value)
  );
  return hasMeridiem && /H/.test(format) ? `${format.replace(/H/g, 'h')} a` : format;
}

export const ACCEPTED_ANALYZER_TYPES = [
  AnalyzerDATA_TYPES.DATE,
  AnalyzerDATA_TYPES.TIME,
  AnalyzerDATA_TYPES.DATETIME,
  AnalyzerDATA_TYPES.NUMBER,
  AnalyzerDATA_TYPES.INT,
  AnalyzerDATA_TYPES.FLOAT,
  AnalyzerDATA_TYPES.BOOLEAN,
  AnalyzerDATA_TYPES.STRING,
  AnalyzerDATA_TYPES.GEOMETRY,
  AnalyzerDATA_TYPES.GEOMETRY_FROM_STRING,
  AnalyzerDATA_TYPES.PAIR_GEOMETRY_FROM_STRING,
  AnalyzerDATA_TYPES.ZIPCODE,
  AnalyzerDATA_TYPES.ARRAY,
  AnalyzerDATA_TYPES.OBJECT,
  H3_ANALYZER_TYPE
];

const IGNORE_DATA_TYPES = Object.keys(AnalyzerDATA_TYPES).filter(
  type => !ACCEPTED_ANALYZER_TYPES.includes(type)
);

/**
 * Getting sample data for analyzing field type.
 */
export function getSampleForTypeAnalyze({
  fields,
  rows,
  sampleCount = 50
}: {
  fields: string[];
  rows: unknown[][] | RowData;
  sampleCount?: number;
}): RowData {
  const total = Math.min(sampleCount, rows.length);
  // const fieldOrder = fields.map(f => f.name);
  const sample = range(0, total, 1).map(() => ({}));

  if (rows.length < 1) {
    return [];
  }
  const isRowObject = !Array.isArray(rows[0]);

  // collect sample data for each field
  fields.forEach((field, fieldIdx) => {
    // row counter
    let i = 0;
    // sample counter
    let j = 0;

    while (j < total) {
      if (i >= rows.length) {
        // if depleted data pool
        sample[j][field] = null;
        j++;
      } else if (notNullorUndefined(rows[i][isRowObject ? field : fieldIdx])) {
        const value = rows[i][isRowObject ? field : fieldIdx];
        sample[j][field] = toTypeAnalyzerValue(value);
        j++;
        i++;
      } else {
        i++;
      }
    }
  });

  return sample;
}

/**
 * Getting sample data for analyzing field type for Arrow tables.
 * @param table Arrow table or an array of vectors.
 * @param fields Field names.
 * @param sampleCount Number of sample rows to get.
 * @returns Sample rows.
 */
export function getSampleForTypeAnalyzeArrow(
  table: ArrowTableInterface | ApacheVectorInterface[],
  fields: string[],
  sampleCount = 50
): any[] {
  const isTable = !Array.isArray(table);

  const numRows = isTable ? table.numRows : table[0].length;
  const getVector = isTable ? index => table.getChildAt(index) : index => table[index];

  const total = Math.min(sampleCount, numRows);
  const sample = range(0, total, 1).map(() => ({}));

  if (numRows < 1) {
    return [];
  }

  // collect sample data for each field
  fields.forEach((field, fieldIdx) => {
    let rowIndex = 0;
    let sampleIndex = 0;

    while (sampleIndex < total) {
      if (rowIndex >= numRows) {
        // if depleted data pool
        sample[sampleIndex][field] = null;
        sampleIndex++;
      } else if (notNullorUndefined(getVector(fieldIdx)?.get(rowIndex))) {
        const value = getVector(fieldIdx)?.get(rowIndex);
        sample[sampleIndex][field] = toTypeAnalyzerValue(value);
        sampleIndex++;
        rowIndex++;
      } else {
        rowIndex++;
      }
    }
  });

  return sample;
}

/**
 * Convert type-analyzer output to kepler.gl field types
 *
 * @param aType
 * @returns corresponding type in `ALL_FIELD_TYPES`
 */
/* eslint-disable complexity */
export function analyzerTypeToFieldType(aType: string): string {
  const {
    DATE,
    TIME,
    DATETIME,
    NUMBER,
    INT,
    FLOAT,
    BOOLEAN,
    STRING,
    GEOMETRY,
    GEOMETRY_FROM_STRING,
    PAIR_GEOMETRY_FROM_STRING,
    ZIPCODE,
    ARRAY,
    OBJECT
  } = AnalyzerDATA_TYPES;

  // TODO: un recognized types
  // CURRENCY PERCENT NONE
  switch (aType) {
    case DATE:
      return ALL_FIELD_TYPES.date;
    case TIME:
    case DATETIME:
      return ALL_FIELD_TYPES.timestamp;
    case FLOAT:
      return ALL_FIELD_TYPES.real;
    case INT:
      return ALL_FIELD_TYPES.integer;
    case BOOLEAN:
      return ALL_FIELD_TYPES.boolean;
    case GEOMETRY:
    case GEOMETRY_FROM_STRING:
    case PAIR_GEOMETRY_FROM_STRING:
      return ALL_FIELD_TYPES.geojson;
    case ARRAY:
      return ALL_FIELD_TYPES.array;
    case OBJECT:
      return ALL_FIELD_TYPES.object;
    case NUMBER:
    case STRING:
    case ZIPCODE:
      return ALL_FIELD_TYPES.string;
    case H3_ANALYZER_TYPE:
      return ALL_FIELD_TYPES.h3;
    default:
      globalConsole.warn(`Unsupported analyzer type: ${aType}`);
      return ALL_FIELD_TYPES.string;
  }
}

/**
 * Analyze field types from data in `string` format, e.g. uploaded csv.
 * Assign `type`, `fieldIdx` and `format` (timestamp only) to each field
 *
 * @param data array of row object
 * @param fieldOrder array of field names as string
 * @returns formatted fields
 * @public
 * @example
 *
 * import {getFieldsFromData} from '@kepler.gl/common-utils';
 * const data = [{
 *   time: '2016-09-17 00:09:55',
 *   value: '4',
 *   surge: '1.2',
 *   isTrip: 'true',
 *   zeroOnes: '0'
 * }, {
 *   time: '2016-09-17 00:30:08',
 *   value: '3',
 *   surge: null,
 *   isTrip: 'false',
 *   zeroOnes: '1'
 * }, {
 *   time: null,
 *   value: '2',
 *   surge: '1.3',
 *   isTrip: null,
 *   zeroOnes: '1'
 * }];
 *
 * const fieldOrder = ['time', 'value', 'surge', 'isTrip', 'zeroOnes'];
 * const fields = getFieldsFromData(data, fieldOrder);
 * // fields = [
 * // {name: 'time', format: 'YYYY-M-D H:m:s', fieldIdx: 1, type: 'timestamp'},
 * // {name: 'value', format: '', fieldIdx: 4, type: 'integer'},
 * // {name: 'surge', format: '', fieldIdx: 5, type: 'real'},
 * // {name: 'isTrip', format: '', fieldIdx: 6, type: 'boolean'},
 * // {name: 'zeroOnes', format: '', fieldIdx: 7, type: 'integer'}];
 *
 */
export function getFieldsFromData(data: RowData, fieldOrder: string[]): Field[] {
  // add a check for epoch timestamp
  const analyzerData = data.map(row => {
    const next: Record<string, unknown> = {};
    for (const key of fieldOrder) {
      next[key] = toTypeAnalyzerValue(row[key]);
    }
    return next;
  });
  const metadata = Analyzer.computeColMeta(
    analyzerData,
    [
      {regex: /.*geojson|all_points/g, dataType: 'GEOMETRY'},
      {regex: /.*census/g, dataType: 'STRING'}
    ],
    {ignoredDataTypes: IGNORE_DATA_TYPES}
  );

  const {fieldByIndex} = renameDuplicateFields(fieldOrder);

  const result = fieldOrder.map((field, index) => {
    const name = fieldByIndex[index];

    const fieldMeta = metadata.find(m => m.key === field);

    // fieldMeta could be undefined if the field has no data and Analyzer.computeColMeta
    // will ignore the field. In this case, we will simply assign the field type to STRING
    // since dropping the column in the RowData could be expensive
    let type = fieldMeta?.type || 'STRING';
    let format = fieldMeta?.format || '';

    if (type === AnalyzerDATA_TYPES.DATE || type === AnalyzerDATA_TYPES.DATETIME) {
      const samples = analyzerData.map(row => row[field]).filter(notNullorUndefined);
      format = correctSlashDateFormat(format, samples, type === AnalyzerDATA_TYPES.DATETIME);
    }
    if (type === AnalyzerDATA_TYPES.DATETIME || type === AnalyzerDATA_TYPES.TIME) {
      format = correctMeridiemFormat(
        format,
        analyzerData.map(row => row[field])
      );
    }

    // quick check if first valid string in column is H3
    if (type === AnalyzerDATA_TYPES.STRING) {
      for (let i = 0, n = analyzerData.length; i < n; ++i) {
        const sampleValue = analyzerData[i][name];
        if (typeof sampleValue === 'string') {
          type = h3IsValid(sampleValue) ? H3_ANALYZER_TYPE : type;
          break;
        }
        if (notNullorUndefined(sampleValue)) {
          break;
        }
      }
    }

    // quick check if string is hex wkb
    if (type === AnalyzerDATA_TYPES.STRING) {
      type = data.some(d => isHexWkb(d[name])) ? AnalyzerDATA_TYPES.GEOMETRY : type;
    }

    // The analyzer treats numeric-only WKB as NUMBER and GeoJSON strings as
    // OBJECT. Only override these fallback types when every present sample
    // describes geometry; unrelated objects, text and identifiers stay intact.
    if (
      [AnalyzerDATA_TYPES.STRING, AnalyzerDATA_TYPES.NUMBER, AnalyzerDATA_TYPES.OBJECT].includes(
        type
      )
    ) {
      const samples = analyzerData.map(row => row[field]).filter(notNullorUndefined);
      if (
        samples.length &&
        samples.every(
          value =>
            isAdditionalGeometry(value) ||
            (type === AnalyzerDATA_TYPES.NUMBER && isCompleteWkb(value))
        )
      ) {
        type = AnalyzerDATA_TYPES.GEOMETRY;
      }
    }

    // read a column of numbers in scientific notation as real numbers instead of strings
    if (
      type === AnalyzerDATA_TYPES.NUMBER &&
      analyzerData.every(row => isRealNumberSample(row[field]))
    ) {
      type = AnalyzerDATA_TYPES.FLOAT;
    }

    return {
      name,
      id: name,
      displayName: name,
      format,
      fieldIdx: index,
      type: analyzerTypeToFieldType(type),
      analyzerType: type,
      valueAccessor: dc => d => {
        return dc.valueAt(d.index, index);
      }
    };
  });

  return result;
}

/**
 * pass in an array of field names, rename duplicated one
 * and return a map from old field index to new name
 *
 * @param fieldOrder
 * @returns new field name by index
 */
export function renameDuplicateFields(fieldOrder: string[]): {
  allNames: string[];
  fieldByIndex: string[];
} {
  return fieldOrder.reduce<{allNames: string[]; fieldByIndex: string[]}>(
    (accu, field, i) => {
      const {allNames} = accu;
      let fieldName = field;

      // add a counter to duplicated names
      if (allNames.includes(field)) {
        let counter = 0;
        while (allNames.includes(`${field}-${counter}`)) {
          counter++;
        }
        fieldName = `${field}-${counter}`;
      }

      accu.fieldByIndex[i] = fieldName;
      accu.allNames.push(fieldName);

      return accu;
    },
    {allNames: [], fieldByIndex: []}
  );
}
