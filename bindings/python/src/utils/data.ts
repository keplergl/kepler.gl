// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DataType, MapRow, StructRow, TimeUnit, Vector, tableFromIPC} from 'apache-arrow';
import {parseWKB} from '@math.gl/wkb';
import GeoJSON from 'ol/format/GeoJSON.js';
import WKB from 'ol/format/WKB.js';
import WKT from 'ol/format/WKT.js';
import {processCsvData, processGeojson} from '@kepler.gl/processors';
import {renameDuplicateFields} from '@kepler.gl/common-utils';
import type {ProcessorResult} from '@kepler.gl/types';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {widgetTypedColumns} from './widget-table';
import type {DatasetPayload} from '../types';

const DEBUG = true;
function debug(...args: unknown[]) {
  if (DEBUG) {
    console.log('[keplergl-data]', ...args);
  }
}

// GeoArrow extension metadata key
const GEOARROW_METADATA_KEY = 'ARROW:extension:name';

export async function processDataset(payload: DatasetPayload): Promise<ProcessorResult | null> {
  const {id, data, format} = payload;
  debug('processDataset called:', {id, format, dataType: typeof data});

  try {
    let result: ProcessorResult | null = null;
    switch (format) {
      case 'arrow':
      case 'geoarrow':
        debug('Processing as arrow/geoarrow');
        result = processGeoArrowData(data as string);
        break;
      case 'csv':
        debug('Processing as CSV');
        result = processCsvData(data as string);
        break;
      case 'geojson':
        debug('Processing as GeoJSON');
        result = processGeojson(data as object);
        break;
      case 'json':
      case 'df':
        debug('Processing as JSON/DataFrame', data);
        result = processJsonData(data);
        break;
      default:
        throw new Error(`Unknown data format: ${format}`);
    }
    debug(
      'processDataset result:',
      result ? {fields: result.fields?.length, rows: result.rows?.length} : null
    );
    return result;
  } catch (error) {
    console.error('[keplergl-data] Error processing dataset:', error);
    throw error;
  }
}

/**
 * Process GeoArrow data by converting to row-based format.
 * This avoids Arrow version mismatch issues between our code and kepler.gl's internal Arrow.
 */
function processGeoArrowData(base64Data: string): ProcessorResult | null {
  debug('processGeoArrowData: decoding base64 data, length:', base64Data.length);
  const bytes = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
  debug('processGeoArrowData: decoded to', bytes.length, 'bytes');

  const table = tableFromIPC(bytes);
  debug(
    'processGeoArrowData: created table with',
    table.numRows,
    'rows and',
    table.numCols,
    'columns'
  );

  // A zero-row table still has a schema. Dropping it hides empty DataFrames and GeoDataFrames.
  const geometryDecoders = table.schema.fields.map(field =>
    getGeoArrowDecoder(field.metadata.get(GEOARROW_METADATA_KEY))
  );
  const temporalColumns = table.schema.fields.map(field => temporalColumn(field.type));
  const fields = table.schema.fields.map((field, fieldIndex) => {
    const isGeometry = Boolean(geometryDecoders[fieldIndex]);
    const temporal = temporalColumns[fieldIndex];
    const type = isGeometry ? ALL_FIELD_TYPES.geojson : arrowTypeToKeplerType(field.type);
    // Arrow JS returns dates and timestamps as epoch milliseconds.
    const timestampFormat = temporal?.kind === 'time' ? 'HH:mm:ss.SSSS' : 'X';
    return {
      name: field.name,
      id: field.name,
      displayName: field.name,
      format: type === ALL_FIELD_TYPES.timestamp ? timestampFormat : '',
      fieldIdx: fieldIndex,
      type,
      analyzerType: isGeometry ? 'GEOMETRY' : arrowTypeToAnalyzerType(field.type)
    };
  });
  const decoders = table.schema.fields.map(({name, type}, i) => {
    if (geometryDecoders[i]) return geometryDecoders[i];
    if (fields[i].type === ALL_FIELD_TYPES.array || fields[i].type === ALL_FIELD_TYPES.object) {
      return (value: unknown) => readNestedValue(value, type, name);
    }
    const temporal = temporalColumns[i];
    if (temporal) return (value: unknown) => formatTemporalValue(value, temporal, name);
    const scale = decimalScale(type);
    if (scale !== undefined) {
      return (words: Uint32Array) => decimalToNumber(words, scale, name);
    }
    const integerType = dictionaryValueType(type);
    if (DataType.isInt(integerType) && integerType.bitWidth === 64) {
      // Numeric scales need Numbers. Keep all BigInts if any value is outside the safe range.
      for (const value of table.getChildAt(i) ?? []) {
        if (value != null && !Number.isSafeInteger(Number(value))) return undefined;
      }
      return Number;
    }
    return undefined;
  });

  // Convert Arrow table to row-based format
  // For geometry columns, convert to GeoJSON strings that kepler.gl can parse
  const rows: any[][] = [];
  for (let rowIdx = 0; rowIdx < table.numRows; rowIdx++) {
    const row: any[] = [];
    for (let colIdx = 0; colIdx < table.numCols; colIdx++) {
      const value = table.getChildAt(colIdx)?.get(rowIdx);
      const decode = decoders[colIdx];
      row.push(decode && value != null ? decode(value) : value);
    }
    rows.push(row);
  }

  debug('processGeoArrowData: converted to', rows.length, 'rows');
  debug('processGeoArrowData: first row sample:', rows[0]?.slice(0, 3));

  const result = {
    fields,
    rows,
    // Keep schema types when H3 detection samples the table. Text may itself contain H3 IDs.
    [widgetTypedColumns]: fields.map(
      (field, i) => field.type !== ALL_FIELD_TYPES.string || Boolean(temporalColumns[i])
    )
  };
  return result;
}

const nativeGeometryTypes = new Map([
  ['geoarrow.point', 'Point'],
  ['geoarrow.linestring', 'LineString'],
  ['geoarrow.polygon', 'Polygon'],
  ['geoarrow.multipoint', 'MultiPoint'],
  ['geoarrow.multilinestring', 'MultiLineString'],
  ['geoarrow.multipolygon', 'MultiPolygon']
]);

type Coordinates = number | Coordinates[];

function readCoordinates(value: unknown): Coordinates {
  if (value instanceof StructRow) {
    // Separated GeoArrow positions store their ordinates in schema field order.
    return value.toArray();
  }
  if (value instanceof Vector) {
    // Lists contain positions or other lists. Interleaved positions contain numbers.
    return Array.from(value, readCoordinates);
  }
  if (typeof value === 'number') return value;
  throw new Error('Invalid native GeoArrow coordinates');
}

function stringifyGeometry(geometry: {type: string; coordinates?: Coordinates}): string | null {
  if (geometry.type === 'Point') {
    // GeoArrow represents an empty point with NaN ordinates. Keep its table row
    // but omit the geometry before JSON would turn those ordinates into nulls.
    const xy = geometry.coordinates;
    if (!Array.isArray(xy) || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) return null;
  }
  return JSON.stringify(geometry);
}

function getGeoArrowDecoder(encoding?: string): ((value: unknown) => string | null) | undefined {
  if (!encoding?.startsWith('geoarrow')) return undefined;

  if (encoding === 'geoarrow.wkb' || encoding === 'geoarrow.wkt') {
    const reader = encoding === 'geoarrow.wkb' ? new WKB() : new WKT();
    const writer = new GeoJSON();
    return value => {
      if (typeof value !== 'string' && !(value instanceof Uint8Array)) {
        throw new Error(`Invalid value for ${encoding}`);
      }
      try {
        return stringifyGeometry(writer.writeGeometryObject(reader.readGeometry(value)));
      } catch (error) {
        // OpenLayers requires every WKB member to use the root geometry's layout.
        if (
          encoding === 'geoarrow.wkb' &&
          value instanceof Uint8Array &&
          error instanceof Error &&
          error.message === 'Inconsistent geometry layout'
        ) {
          return JSON.stringify(parseWKB(value).geometry);
        }
        throw error;
      }
    };
  }

  const type = nativeGeometryTypes.get(encoding);
  if (!type) throw new Error(`Unsupported GeoArrow encoding: ${encoding}`);
  return value => stringifyGeometry({type, coordinates: readCoordinates(value)});
}

/**
 * Decimal scale from the type, including a dictionary whose values are decimals.
 * Arrow's `toString()` is `Decimal[precision e scale]`, not `Decimal`.
 */
function decimalScale(arrowType: DataType): number | undefined {
  const type = dictionaryValueType(arrowType);
  return DataType.isDecimal(type) ? type.scale : undefined;
}

function decimalToNumber(words: Uint32Array, scale: number, column: string): number {
  // Arrow stores a signed integer in 32-bit words, least significant first.
  let bits = 0n;
  for (let i = words.length - 1; i >= 0; i--) {
    bits = (bits << 32n) | BigInt(words[i]);
  }
  const unscaled = BigInt.asIntN(words.length * 32, bits);
  const number = Number(`${unscaled}e${-scale}`);
  if (!Number.isFinite(number) || (number === 0 && unscaled !== 0n)) {
    throw new RangeError(
      `Column '${column}' contains a decimal outside the range of a JavaScript number. ` +
        'Convert the column to strings or rescale the values before adding the dataset.'
    );
  }
  return number;
}

const NANOS_PER_UNIT = [1_000_000_000n, 1_000_000n, 1_000n, 1n];
const NANOS_PER_DAY = 86_400_000_000_000n;
const MICROS_PER_DAY = 86_400_000_000n;

type TemporalColumn = {kind: 'time' | 'duration'; unit: TimeUnit};

/**
 * Time and duration units, including a dictionary whose values use those types.
 * Arrow's `toString()` is `Time64<MICROSECOND>` or `Duration<MILLISECOND>`.
 */
function temporalColumn(arrowType: DataType): TemporalColumn | undefined {
  const type = dictionaryValueType(arrowType);
  if (DataType.isTime(type)) return {kind: 'time', unit: type.unit};
  if (DataType.isDuration(type)) return {kind: 'duration', unit: type.unit};
  return undefined;
}

function toNanos(value: number | bigint, unit: TimeUnit): bigint {
  const scale = NANOS_PER_UNIT[unit];
  if (scale === undefined) throw new Error(`Unsupported Arrow time unit ${unit}`);
  const count = typeof value === 'bigint' ? value : BigInt(value);
  return count * scale;
}

function splitWholeDays(total: bigint, perDay: bigint): {days: bigint; rest: bigint} {
  // Match Python's floor division so a negative remainder borrows from the day.
  let days = total / perDay;
  let rest = total % perDay;
  if (rest < 0n) {
    rest += perDay;
    days -= 1n;
  }
  return {days, rest};
}

function pad(value: bigint, width: number): string {
  return value.toString().padStart(width, '0');
}

function clockParts(totalSeconds: bigint): {hh: bigint; mm: bigint; ss: bigint} {
  return {
    hh: totalSeconds / 3600n,
    mm: (totalSeconds / 60n) % 60n,
    ss: totalSeconds % 60n
  };
}

function formatTimeOfDay(nanos: bigint): string {
  // datetime.time wraps into one day and keeps microseconds, dropping leftover nanoseconds.
  const {rest} = splitWholeDays(nanos, NANOS_PER_DAY);
  const micros = rest / 1_000n;
  const {hh, mm, ss} = clockParts(micros / 1_000_000n);
  const text = `${pad(hh, 2)}:${pad(mm, 2)}:${pad(ss, 2)}`;
  const micro = micros % 1_000_000n;
  return micro === 0n ? text : `${text}.${pad(micro, 6)}`;
}

function formatPythonTimedelta(micros: bigint): string {
  // datetime.timedelta text: "1 day, 0:00:00" or "0:00:00.001000".
  const {days, rest} = splitWholeDays(micros, MICROS_PER_DAY);
  const {hh, mm, ss} = clockParts(rest / 1_000_000n);
  let text = `${hh}:${pad(mm, 2)}:${pad(ss, 2)}`;
  if (days !== 0n) {
    const noun = days === 1n || days === -1n ? 'day' : 'days';
    text = `${days} ${noun}, ${text}`;
  }
  const micro = rest % 1_000_000n;
  if (micro !== 0n) text += `.${pad(micro, 6)}`;
  return text;
}

function formatPandasTimedelta(nanos: bigint): string {
  // pandas reserves the minimum signed int64 for NaT.
  if (nanos === -(1n << 63n)) return 'NaT';
  // Other duration[ns] values become a pandas Timedelta whose text includes days.
  const {days, rest} = splitWholeDays(nanos, NANOS_PER_DAY);
  const {hh, mm, ss} = clockParts(rest / 1_000_000_000n);
  const sub = rest % 1_000_000_000n;
  const milli = sub / 1_000_000n;
  const micro = (sub / 1_000n) % 1_000n;
  const nano = sub % 1_000n;
  let seconds = pad(ss, 2);
  if (milli !== 0n || micro !== 0n || nano !== 0n) {
    seconds += `.${pad(milli, 3)}${pad(micro, 3)}`;
    if (nano !== 0n) seconds += pad(nano, 3);
  }
  const sign = days < 0n ? ' +' : ' ';
  return `${days} days${sign}${pad(hh, 2)}:${pad(mm, 2)}:${seconds}`;
}

function formatTemporalValue(value: unknown, column: TemporalColumn, name: string): string {
  if (typeof value !== 'bigint' && typeof value !== 'number') {
    throw new TypeError(`Column '${name}' has an unreadable ${column.kind} value.`);
  }
  const nanos = toNanos(value, column.unit);
  if (column.kind === 'time') return formatTimeOfDay(nanos);
  if (column.unit === TimeUnit.NANOSECOND) return formatPandasTimedelta(nanos);
  return formatPythonTimedelta(nanos / 1_000n);
}

/**
 * Dictionary columns store indices. Classify the encoded values, including a
 * dictionary whose entries are themselves dictionary-encoded.
 */
function dictionaryValueType(arrowType: DataType): DataType {
  let type = arrowType;
  while (DataType.isDictionary(type)) type = type.dictionary;
  return type;
}

/** Materialize nested cells for consumers that expect JavaScript arrays and objects. */
function readNestedValue(value: unknown, type: DataType, column: string): unknown {
  if (value == null) return null;
  if (value instanceof Vector) {
    return Array.from(value, item => readNestedValue(item, value.type, column));
  }
  const valueType = dictionaryValueType(type);
  if (value instanceof StructRow && DataType.isStruct(valueType)) {
    // Like Arrow's toJSON, retain the last entry for repeated keys.
    return Object.fromEntries(
      Array.from(value, ([key, item], i) => [
        key,
        readNestedValue(item, valueType.children[i].type, column)
      ])
    );
  }
  if (value instanceof MapRow && DataType.isMap(valueType)) {
    return Object.fromEntries(
      Array.from(value, ([key, item]) => [key, readNestedValue(item, valueType.valueType, column)])
    );
  }
  if (DataType.isDecimal(valueType) && value instanceof Uint32Array) {
    return decimalToNumber(value, valueType.scale, column);
  }
  if (typeof value === 'bigint') {
    // JSON-based formatters cannot display BigInt. Keep large identifiers exact.
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : value.toString();
  }
  return typeof value === 'number' && !Number.isFinite(value) ? null : value;
}

/** Variable, large, and fixed-size lists are kepler arrays. */
function isArrowListType(arrowType: DataType): boolean {
  const valueType = dictionaryValueType(arrowType);
  return (
    DataType.isList(valueType) ||
    DataType.isLargeList(valueType) ||
    DataType.isFixedSizeList(valueType)
  );
}

/** Structs and maps are kepler objects. */
function isArrowObjectType(arrowType: DataType): boolean {
  const valueType = dictionaryValueType(arrowType);
  return DataType.isStruct(valueType) || DataType.isMap(valueType);
}

/**
 * Map Arrow data type to Kepler field type
 */
function arrowTypeToKeplerType(arrowType: DataType): string {
  // `Dictionary<Int8, Int32>` does not start with `Int`. Use the value type.
  const type = dictionaryValueType(arrowType);
  const typeStr = type.toString();

  if (decimalScale(type) !== undefined) {
    return ALL_FIELD_TYPES.real;
  }
  const temporal = temporalColumn(type);
  if (temporal?.kind === 'time') {
    return ALL_FIELD_TYPES.timestamp;
  }
  if (temporal?.kind === 'duration') {
    return ALL_FIELD_TYPES.string;
  }
  if (typeStr.startsWith('Int') || typeStr.startsWith('Uint')) {
    return ALL_FIELD_TYPES.integer;
  }
  if (typeStr.startsWith('Float')) {
    return ALL_FIELD_TYPES.real;
  }
  if (typeStr === 'Bool') {
    return ALL_FIELD_TYPES.boolean;
  }
  if (typeStr.startsWith('Timestamp') || typeStr.startsWith('Date')) {
    return ALL_FIELD_TYPES.timestamp;
  }
  if (typeStr === 'Utf8' || typeStr === 'LargeUtf8') {
    return ALL_FIELD_TYPES.string;
  }
  // The table loader keeps a declared string type. Lists and structs must be
  // declared as array and object or they never match the JSON classification.
  if (isArrowListType(type)) {
    return ALL_FIELD_TYPES.array;
  }
  if (isArrowObjectType(type)) {
    return ALL_FIELD_TYPES.object;
  }

  return ALL_FIELD_TYPES.string;
}

/**
 * Map Arrow data type to type-analyzer type
 */
function arrowTypeToAnalyzerType(arrowType: DataType): string {
  const type = dictionaryValueType(arrowType);
  const typeStr = type.toString();

  if (decimalScale(type) !== undefined) {
    return 'FLOAT';
  }
  const temporal = temporalColumn(type);
  if (temporal?.kind === 'time') {
    return 'TIME';
  }
  if (temporal?.kind === 'duration') {
    return 'STRING';
  }
  if (typeStr.startsWith('Int') || typeStr.startsWith('Uint')) {
    return 'INT';
  }
  if (typeStr.startsWith('Float')) {
    return 'FLOAT';
  }
  if (typeStr === 'Bool') {
    return 'BOOLEAN';
  }
  if (typeStr.startsWith('Timestamp') || typeStr.startsWith('Date')) {
    return 'DATETIME';
  }
  if (isArrowListType(type)) {
    return 'ARRAY';
  }
  if (isArrowObjectType(type)) {
    return 'OBJECT';
  }

  return 'STRING';
}

function processJsonData(data: unknown): ProcessorResult | null {
  debug('processJsonData input:', data);
  if (typeof data === 'object' && data !== null && 'columns' in data) {
    const {
      columns,
      data: rows,
      intervalColumns,
      textColumnCandidates,
      floatColumns,
      missingFloatColumns,
      timeColumns
    } = data as {
      columns: string[];
      data: unknown[][];
      intervalColumns?: number[];
      textColumnCandidates?: [number, boolean][];
      floatColumns?: number[];
      missingFloatColumns?: number[];
      timeColumns?: number[];
    };
    debug('processJsonData parsed:', {columns, rowCount: rows?.length, firstRow: rows?.[0]});
    const textColumns = new Set(intervalColumns);
    for (const [index, hasText] of textColumnCandidates ?? []) {
      // A complete digit-only WKB still needs the widget's geometry inference.
      if (hasText) textColumns.add(index);
    }
    // Pandas float columns stay real. JSON sampling would call whole numbers integers.
    const declaredFloats = new Set([...(floatColumns ?? []), ...(missingFloatColumns ?? [])]);
    // Clock text mixes whole seconds and microseconds. One sampled format rejects the other.
    const declaredTimes = new Set(timeColumns ?? []);
    if (textColumns.size || declaredFloats.size || declaredTimes.size) {
      const names = renameDuplicateFields(columns).fieldByIndex;
      const fields = names.map((name, i) => {
        if (textColumns.has(i)) {
          return {name, type: ALL_FIELD_TYPES.string, analyzerType: 'STRING', format: ''};
        }
        if (declaredFloats.has(i)) {
          return {name, type: ALL_FIELD_TYPES.real, analyzerType: 'FLOAT', format: ''};
        }
        if (declaredTimes.has(i)) {
          return {
            name,
            type: ALL_FIELD_TYPES.timestamp,
            analyzerType: 'TIME',
            format: 'HH:mm:ss.SSSS'
          };
        }
        return {name};
      });
      const result = {fields, rows, [widgetTypedColumns]: fields.map(field => Boolean(field.type))};
      return result;
    }
    const result = {
      fields: columns.map(name => ({name})),
      rows: rows as any[][]
    };
    debug('processJsonData result:', {
      fieldCount: result.fields.length,
      rowCount: result.rows.length
    });
    return result;
  }
  debug('processJsonData: data does not have expected structure');
  return null;
}
