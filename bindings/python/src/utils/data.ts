// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DataType, StructRow, TimeUnit, Vector, tableFromIPC} from 'apache-arrow';
import {parseWKB} from '@math.gl/wkb';
import GeoJSON from 'ol/format/GeoJSON.js';
import WKB from 'ol/format/WKB.js';
import WKT from 'ol/format/WKT.js';
import {processCsvData, processGeojson} from '@kepler.gl/processors';
import type {ProcessorResult} from '@kepler.gl/types';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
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
  const decoders = table.schema.fields.map(field =>
    getGeoArrowDecoder(field.metadata.get(GEOARROW_METADATA_KEY))
  );
  // Decimal, time, and duration columns store an unscaled count. The scale or unit
  // lives only on the type, including when the values are dictionary-encoded.
  const decimalScales = table.schema.fields.map(field => decimalScale(field.type));
  const temporalColumns = table.schema.fields.map(field => temporalColumn(field.type));
  const fields = table.schema.fields.map((field, fieldIndex) => {
    const isGeometry = Boolean(decoders[fieldIndex]);
    const temporal = temporalColumns[fieldIndex];
    return {
      name: field.name,
      id: field.name,
      displayName: field.name,
      // Match the format the table loader detects from the first clock value.
      format:
        temporal?.kind === 'time'
          ? timeColumnFormat(table.getChildAt(fieldIndex) ?? null, temporal, field.name)
          : '',
      fieldIdx: fieldIndex,
      type: isGeometry ? ALL_FIELD_TYPES.geojson : arrowTypeToKeplerType(field.type),
      analyzerType: isGeometry ? 'GEOMETRY' : arrowTypeToAnalyzerType(field.type)
    };
  });

  // Convert Arrow table to row-based format
  // For geometry columns, convert to GeoJSON strings that kepler.gl can parse
  const rows: any[][] = [];
  for (let rowIdx = 0; rowIdx < table.numRows; rowIdx++) {
    const row: any[] = [];
    for (let colIdx = 0; colIdx < table.numCols; colIdx++) {
      const value = table.getChildAt(colIdx)?.get(rowIdx);
      const decode = decoders[colIdx];
      const scale = decimalScales[colIdx];
      const temporal = temporalColumns[colIdx];
      if (scale !== undefined && value != null) {
        row.push(decimalToNumber(value, scale, fields[colIdx].name));
      } else if (temporal && value != null) {
        row.push(formatTemporalValue(value, temporal, fields[colIdx].name));
      } else {
        row.push(decode && value != null ? decode(value) : value);
      }
    }
    rows.push(row);
  }

  debug('processGeoArrowData: converted to', rows.length, 'rows');
  debug('processGeoArrowData: first row sample:', rows[0]?.slice(0, 3));

  return {fields, rows};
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
  if (DataType.isDecimal(arrowType)) {
    return arrowType.scale;
  }
  if (DataType.isDictionary(arrowType) && DataType.isDecimal(arrowType.dictionary)) {
    return arrowType.dictionary.scale;
  }
  return undefined;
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
  const type = DataType.isDictionary(arrowType) ? arrowType.dictionary : arrowType;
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
  // duration[ns] becomes a pandas Timedelta. Its text always includes days.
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

function detectedTimeFormat(text: string): string {
  // type-analyzer records H:m:s, or HH:mm:ss.SSSS when the first value has a fraction.
  return text.includes('.') ? 'HH:mm:ss.SSSS' : 'H:m:s';
}

function timeColumnFormat(
  column: {length: number; get(index: number): unknown} | null,
  temporal: TemporalColumn,
  name: string
): string {
  if (column) {
    for (let i = 0; i < column.length; i++) {
      const value = column.get(i);
      if (value != null) return detectedTimeFormat(formatTemporalValue(value, temporal, name));
    }
  }
  return 'H:m:s';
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
 * Map Arrow data type to Kepler field type
 */
function arrowTypeToKeplerType(arrowType: any): string {
  const typeStr = arrowType.toString();

  if (decimalScale(arrowType) !== undefined) {
    return ALL_FIELD_TYPES.real;
  }
  const temporal = temporalColumn(arrowType);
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

  return ALL_FIELD_TYPES.string;
}

/**
 * Map Arrow data type to type-analyzer type
 */
function arrowTypeToAnalyzerType(arrowType: any): string {
  const typeStr = arrowType.toString();

  if (decimalScale(arrowType) !== undefined) {
    return 'FLOAT';
  }
  const temporal = temporalColumn(arrowType);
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

  return 'STRING';
}

function processJsonData(data: unknown): ProcessorResult | null {
  debug('processJsonData input:', data);
  if (typeof data === 'object' && data !== null && 'columns' in data) {
    const {columns, data: rows} = data as {columns: string[]; data: unknown[][]};
    debug('processJsonData parsed:', {columns, rowCount: rows?.length, firstRow: rows?.[0]});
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
