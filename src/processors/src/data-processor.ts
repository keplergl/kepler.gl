// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import {csvParseRows, tsvParseRows, dsvFormat} from 'd3-dsv';
import {Analyzer, DATA_TYPES as AnalyzerDATA_TYPES, RegexList} from 'type-analyzer';
import normalize from '@mapbox/geojson-normalize';
import {parseSync} from '@loaders.gl/core';
import {ArrowTable} from '@loaders.gl/schema';
import {WKBLoader} from '@loaders.gl/wkt';

import {
  ALL_FIELD_TYPES,
  DATASET_FORMATS,
  GEOARROW_EXTENSIONS,
  GEOARROW_METADATA_KEY,
  GUIDES_FILE_FORMAT_DOC
} from '@kepler.gl/constants';
import {ProcessorResult, Field} from '@kepler.gl/types';
import {
  arrowDataTypeToAnalyzerDataType,
  arrowDataTypeToFieldType,
  compactArrowTable,
  hasOwnProperty,
  interleaveGeoArrowCoordinates,
  isPlainObject,
  optionalMapInfo,
  timeToUnixMilli
} from '@kepler.gl/utils';
import {EDITABLE_FIELD_TYPES, getEpochFormat} from '@kepler.gl/table';
import {
  analyzerTypeToFieldType,
  getSampleForTypeAnalyze,
  getSampleForTypeAnalyzeArrow,
  getFieldsFromData,
  h3IsValid,
  isCompleteWkb,
  notNullorUndefined,
  renameDuplicateFields,
  toArray
} from '@kepler.gl/common-utils';
import {KeplerGlSchema, ParsedDataset, SavedMap, LoadedMap} from '@kepler.gl/schemas';
import {Feature} from '@deck.gl-community/editable-layers';
import {processObjectRows} from './object-rows';

// if any of these value occurs in csv, parse it to null;
// const CSV_NULLS = ['', 'null', 'NULL', 'Null', 'NaN', '/N'];
// matches empty string
export const CSV_NULLS = /^(null|NULL|Null|NaN|\/N||)$/;

const SUPPORTED_DELIMITERS = [',', '\t', ';', '|'] as const;

function getRowParser(delimiter: string): (raw: string) => string[][] {
  if (delimiter === ',') return csvParseRows;
  if (delimiter === '\t') return tsvParseRows;
  return dsvFormat(delimiter).parseRows;
}

const DELIMITER_SAMPLE_ROWS = 10;
const DELIMITER_SAMPLE_LENGTH = 1e6;

type DelimiterCount = {count: number; isValid: boolean};

/**
 * Count a delimiter in the first non-blank records, ignoring quoted text.
 * A record is invalid if its quotes do not fit the delimiter.
 */
function countDelimiter(text: string, delimiter: string, maxRecords: number): DelimiterCount[] {
  const records: DelimiterCount[] = [];
  let record = {count: 0, isValid: true};
  let isBlank = true;
  let isQuoted = false;
  let isValueStart = true;
  let isAfterQuote = false;

  for (let i = text[0] === '\uFEFF' ? 1 : 0; i < text.length; i++) {
    const char = text[i];
    if (isQuoted) {
      isQuoted = char !== '"';
      isAfterQuote = !isQuoted;
    } else if (char === '\n' || char === '\r') {
      if (!isBlank && records.push(record) === maxRecords) return records;
      record = {count: 0, isValid: true};
      isBlank = true;
      isValueStart = true;
      isAfterQuote = false;
    } else {
      // Outside quoted text, a quote opens a value or continues an escaped quote.
      isQuoted = char === '"' && (isValueStart || isAfterQuote);
      isValueStart = char === delimiter;
      if (isValueStart) record.count++;
      else if (isAfterQuote && !isQuoted) record.isValid = false;
      isAfterQuote = false;
      // A tab can separate empty values.
      if (char.trim() || char === '\t') isBlank = false;
    }
  }
  if (isQuoted) record.isValid = false;
  if (!isBlank) records.push(record);
  return records;
}

/**
 * Detect the delimiter used in a DSV string from its header.
 * If the header contains several delimiters, prefers those that fit its quotes,
 * then the one that splits most of the first rows into as many columns as the
 * header, then the one that produces the most columns.
 * Falls back to comma if the header contains no delimiter.
 */
export function detectDelimiter(rawData: string): string {
  const sample = rawData.slice(0, DELIMITER_SAMPLE_LENGTH);
  let bestDelimiter = ',';
  let bestScore = [0, 0, 0];

  for (const delimiter of SUPPORTED_DELIMITERS) {
    const [header, ...rows] = countDelimiter(sample, delimiter, DELIMITER_SAMPLE_ROWS + 1);
    if (header?.count) {
      const matches = rows.filter(row => row.isValid && row.count === header.count).length;
      // Compare shares: line breaks in quoted cells give other delimiters more rows.
      const score = [Number(header.isValid), matches / (rows.length || 1), header.count];
      const firstDifference = score.findIndex((value, i) => value !== bestScore[i]);
      if (score[firstDifference] > bestScore[firstDifference]) {
        bestDelimiter = delimiter;
        bestScore = score;
      }
    }
  }

  return bestDelimiter;
}

function tryParseJsonString(str) {
  try {
    return JSON.parse(str);
  } catch (e) {
    return null;
  }
}

// The type analyzer accepts grouped numbers, but parseInt and parseFloat stop at the first comma.
// Allow padding, which the analyzer's sample trims and number parsing ignores.
const GROUPED_NUMBER = /^\s*[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?\s*$/;

function removeDigitGrouping(value: unknown): unknown {
  return typeof value === 'string' && value.includes(',') && GROUPED_NUMBER.test(value)
    ? value.replace(/,/g, '')
    : value;
}

export const PARSE_FIELD_VALUE_FROM_STRING = {
  [ALL_FIELD_TYPES.boolean]: {
    valid: (d: unknown): boolean => typeof d === 'boolean',
    parse: (d: unknown): boolean => {
      const s = String(d).toLowerCase();
      return s === 'true' || s === 'yes' || s === '1';
    }
  },
  [ALL_FIELD_TYPES.integer]: {
    // @ts-ignore
    valid: (d: unknown): boolean => parseInt(d, 10) === d,
    parse: (d: unknown): number => parseInt(removeDigitGrouping(d) as string, 10)
  },
  [ALL_FIELD_TYPES.timestamp]: {
    valid: (d: unknown, field: Field): boolean =>
      ['x', 'X'].includes(field.format) ? typeof d === 'number' : typeof d === 'string',
    parse: (d: any, field: Field) => (['x', 'X'].includes(field.format) ? Number(d) : d)
  },
  [ALL_FIELD_TYPES.real]: {
    // @ts-ignore
    valid: (d: unknown): boolean => parseFloat(d) === d,
    // Note this will result in NaN for some string
    parse: (d: unknown): number => parseFloat(removeDigitGrouping(d) as string)
  },
  [ALL_FIELD_TYPES.object]: {
    valid: isPlainObject,
    parse: tryParseJsonString
  },

  [ALL_FIELD_TYPES.array]: {
    valid: Array.isArray,
    parse: tryParseJsonString
  },

  [ALL_FIELD_TYPES.h3]: {
    valid: d => h3IsValid(d),
    parse: d => d
  }
};

// Require complete decimal/scientific values so parseFloat won't accept text prefixes or hex.
const COMPLETE_DECIMAL = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i;

/** Returns undefined unless the whole value is a finite number. */
function toCompleteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const ungrouped = removeDigitGrouping(value);
  if (typeof ungrouped !== 'string' || !COMPLETE_DECIMAL.test(ungrouped)) return undefined;
  const number = Number(ungrouped);
  return Number.isFinite(number) ? number : undefined;
}

/**
 * The analyzer still picks integer when up to two sampled values have a fraction, and it cannot
 * see values after the sample. Parsing such a column as integer would drop the fractions.
 * Convert the column in one pass and change the field to real if any value has a fraction.
 * Only for integer fields whose sampled values are all complete numbers.
 */
function parseIntegerColumn(rows: unknown[][], geoFieldIdx: number, field: Field, i: number): void {
  const first = rows.find(r => notNullorUndefined(r[i]));
  // JSON columns can mix numbers with numbers written as text. Convert those cells only.
  const isParsed = typeof first?.[i] === 'number';
  const {parse} = PARSE_FIELD_VALUE_FROM_STRING[ALL_FIELD_TYPES.integer];
  let hasFraction = false;

  for (const row of rows) {
    const value = row[i];
    if (value === null) continue;
    // Text without a decimal point or exponent has no fraction, so skip the full check.
    const isPlainText = !isParsed && typeof value === 'string' && !/[.e]/i.test(value);
    const number = isPlainText ? undefined : toCompleteNumber(value);
    if (number !== undefined) {
      hasFraction ||= !Number.isInteger(number);
      if (number !== value) setParsedValue(row, geoFieldIdx, field, i, number);
    } else if (!isParsed) {
      setParsedValue(row, geoFieldIdx, field, i, parse(value));
    }
  }

  if (hasFraction) {
    field.type = ALL_FIELD_TYPES.real;
    field.analyzerType = AnalyzerDATA_TYPES.FLOAT;
    field.format = '';
  }
}

// Digits followed by letters and digits, like the S2 token `8085807c`. Number literals that only
// look like this (hexadecimal `0x10`, exponents like `1e999`) and values with units, signs or
// spaces (`1.5kg`) are left to the integer parser.
const ID_TOKEN = /^\d+[a-z][\da-z]*$/i;
const NUMBER_LITERAL = /^(?:0x[\da-f]+|\d+e\d+)$/i;

/**
 * parseInt keeps the leading digits of an ID token and drops the rest, so `8085807c` would become
 * `8085807`. The analyzer can still pick integer for such a column when only one or two sampled
 * values are tokens, and it cannot see the values after the sample.
 */
function hasIdToken(rows: unknown[][], i: number): boolean {
  return rows.some(({[i]: value}) => {
    if (typeof value !== 'string') return false;
    const text = value.trim();
    return ID_TOKEN.test(text) && !NUMBER_LITERAL.test(text);
  });
}

/** Read an integer column as text, so ID tokens keep all their characters. */
function parseColumnAsText(rows: unknown[][], geoFieldIdx: number, field: Field, i: number): void {
  for (const row of rows) {
    const value = row[i];
    if (notNullorUndefined(value) && typeof value !== 'string') {
      setParsedValue(row, geoFieldIdx, field, i, toText(value));
    }
  }
  field.type = ALL_FIELD_TYPES.string;
  field.analyzerType = AnalyzerDATA_TYPES.STRING;
  field.format = '';
}

export type ProcessFieldsOptions = {
  /** Types to use instead of the detected ones, by field name. See `EDITABLE_FIELD_TYPES`. */
  fieldTypes?: Record<string, string>;
};

type ColumnConversion = {
  analyzerType: string;
  format: string;
  /** Returns null for a value that does not fit the type. */
  convert: (value: unknown, rowIndex: number) => unknown;
};

function toText(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/**
 * Epoch numbers are one kind of time, and times of day written as text are another.
 * Dates with and without a time are the same kind, because a column can hold both.
 */
function getTimeKind(text: string): string | null {
  const number = toCompleteNumber(text);
  if (number !== undefined) return getEpochFormat(number);
  const type = Analyzer.computeColMeta([{value: text}])[0]?.type;
  if (type === AnalyzerDATA_TYPES.DATE) return AnalyzerDATA_TYPES.DATETIME;
  return type === AnalyzerDATA_TYPES.DATETIME || type === AnalyzerDATA_TYPES.TIME ? type : null;
}

/** The first value that is a time decides how the whole column is read. */
function getTimestampConversion(rows: unknown[][], field: Field, i: number): ColumnConversion {
  let kind: string | null = null;
  // Values of that kind by row. Null for the others.
  const times = rows.map(row => {
    if (!notNullorUndefined(row[i])) return null;
    const text = toText(row[i]);
    const valueKind = getTimeKind(text);
    kind ??= valueKind;
    return valueKind && valueKind === kind ? text : null;
  });

  if (!kind || kind === 'x' || kind === 'X') {
    return {
      analyzerType: AnalyzerDATA_TYPES.TIME,
      format: kind ?? '',
      convert: (_, r) => (times[r] === null ? null : toCompleteNumber(times[r]) ?? null)
    };
  }

  const readWithFormatOf = (texts: string[]) => {
    const sample = texts.slice(0, 50).map(text => ({[field.name]: text}));
    const [{format, analyzerType}] = getFieldsFromData(sample, [field.name]);
    const values = times.map(text =>
      text !== null && Number.isFinite(timeToUnixMilli(text, format)) ? text : null
    );
    return {format, analyzerType, values, count: values.filter(notNullorUndefined).length};
  };
  let result = readWithFormatOf(times.filter(notNullorUndefined) as string[]);
  // The first dates can fit both month-first and day-first formats. Later ones that could not be
  // read show which it is.
  const unread = times.filter((text, r) => text !== null && result.values[r] === null) as string[];
  if (unread.length) {
    const retry = readWithFormatOf(unread);
    if (retry.count > result.count) result = retry;
  }
  const {format, analyzerType, values} = result;
  return {analyzerType: analyzerType ?? kind, format, convert: (_, r) => values[r]};
}

function getColumnConversion(
  rows: unknown[][],
  field: Field,
  i: number,
  type: string
): ColumnConversion {
  switch (type) {
    case ALL_FIELD_TYPES.timestamp:
      return getTimestampConversion(rows, field, i);
    case ALL_FIELD_TYPES.integer:
      return {
        analyzerType: AnalyzerDATA_TYPES.INT,
        format: '',
        convert: value => {
          const number = toCompleteNumber(value);
          return Number.isSafeInteger(number) ? number : null;
        }
      };
    case ALL_FIELD_TYPES.real:
      return {
        analyzerType: AnalyzerDATA_TYPES.FLOAT,
        format: '',
        convert: value => toCompleteNumber(value) ?? null
      };
    default:
      return {analyzerType: AnalyzerDATA_TYPES.STRING, format: '', convert: toText};
  }
}

/** Convert a column to the type the user chose. Values that do not fit it become null. */
function parseColumnAsType(
  rows: unknown[][],
  geoFieldIdx: number,
  field: Field,
  i: number,
  type: string
): void {
  const {analyzerType, format, convert} = getColumnConversion(rows, field, i, type);
  let invalidCount = 0;
  rows.forEach((row, r) => {
    const value = row[i];
    if (!notNullorUndefined(value)) return;
    const converted = convert(value, r);
    if (converted === null) invalidCount++;
    if (converted !== value) setParsedValue(row, geoFieldIdx, field, i, converted);
  });
  Object.assign(field, {type, analyzerType, format, typeOverride: {invalidCount}});
}

function getTypeOverride(field: Field, options: ProcessFieldsOptions): string | undefined {
  const {fieldTypes} = options;
  const type =
    fieldTypes && hasOwnProperty(fieldTypes, field.name) ? fieldTypes[field.name] : undefined;
  return (EDITABLE_FIELD_TYPES as readonly (string | undefined)[]).includes(type)
    ? type
    : undefined;
}

/** Parse rows in place. An integer field becomes real when its column has a fraction. */
function parseRowsBySampledFields(
  rows: unknown[][],
  fields: Field[],
  sample: readonly Record<string, unknown>[],
  options: ProcessFieldsOptions = {},
  hasFeatureColumn = false
): unknown[][] {
  // The feature column added for GeoJSON holds the geometry of each row, so its type can't change.
  // In other files `_geojson` is an ordinary column, and stops holding features when it changes.
  const geojsonFieldIdx = fields.findIndex(
    f => f.name === '_geojson' && (hasFeatureColumn || !getTypeOverride(f, options))
  );
  fields.forEach((field, i) => {
    const typeOverride = getTypeOverride(field, options);
    if (typeOverride && i !== geojsonFieldIdx) {
      parseColumnAsType(rows, geojsonFieldIdx, field, i, typeOverride);
      return;
    }
    if (field.type === ALL_FIELD_TYPES.integer && hasIdToken(rows, i)) {
      parseColumnAsText(rows, geojsonFieldIdx, field, i);
      return;
    }
    const isNumericInteger =
      field.type === ALL_FIELD_TYPES.integer &&
      sample.every(
        ({[field.name]: value}) =>
          !notNullorUndefined(value) || toCompleteNumber(value) !== undefined
      );
    const parseColumn = isNumericInteger ? parseIntegerColumn : parseCsvRowsByFieldType;
    parseColumn(rows, geojsonFieldIdx, field, i);
  });
  return rows;
}

/**
 * Process csv data, output a data object with `{fields: [], rows: []}`.
 * The data object can be wrapped in a `dataset` and pass to [`addDataToMap`](../actions/actions.md#adddatatomap)
 * @param rawData raw csv string
 * @param header column names when `rawData` is an array of rows without a header row
 * @param options `fieldTypes` replaces the detected types of the named columns
 * @returns data object `{fields: [], rows: []}` can be passed to addDataToMaps
 * @public
 * @example
 * import {processCsvData} from '@kepler.gl/processors';
 *
 * const testData = `gps_data.utc_timestamp,gps_data.lat,gps_data.lng,gps_data.types,epoch,has_result,id,time,begintrip_ts_utc,begintrip_ts_local,date
 * 2016-09-17 00:09:55,29.9900937,31.2590542,driver_analytics,1472688000000,False,1,2016-09-23T00:00:00.000Z,2016-10-01 09:41:39+00:00,2016-10-01 09:41:39+00:00,2016-09-23
 * 2016-09-17 00:10:56,29.9927699,31.2461142,driver_analytics,1472688000000,False,2,2016-09-23T00:00:00.000Z,2016-10-01 09:46:37+00:00,2016-10-01 16:46:37+00:00,2016-09-23
 * 2016-09-17 00:11:56,29.9907261,31.2312742,driver_analytics,1472688000000,False,3,2016-09-23T00:00:00.000Z,,,2016-09-23
 * 2016-09-17 00:12:58,29.9870074,31.2175827,driver_analytics,1472688000000,False,4,2016-09-23T00:00:00.000Z,,,2016-09-23`
 *
 * const dataset = {
 *  info: {id: 'test_data', label: 'My Csv'},
 *  data: processCsvData(testData)
 * };
 *
 * dispatch(addDataToMap({
 *  datasets: [dataset],
 *  options: {centerMap: true, readOnly: true}
 * }));
 */
export function processCsvData(
  rawData: unknown[][] | string,
  header?: string[],
  options?: ProcessFieldsOptions
): ProcessorResult {
  let rows: unknown[][] | undefined;
  let headerRow: string[] | undefined;

  if (typeof rawData === 'string') {
    const delimiter = detectDelimiter(rawData);
    const parsedRows: string[][] = getRowParser(delimiter)(rawData);

    if (!Array.isArray(parsedRows) || parsedRows.length < 2) {
      throw new Error('processCsvData Failed: delimited text is empty or has no data rows');
    }
    headerRow = parsedRows[0];
    rows = parsedRows.slice(1);
  } else if (Array.isArray(rawData) && rawData.length) {
    rows = rawData;
    headerRow = header;

    if (!Array.isArray(headerRow)) {
      // if data is passed in as array of rows and missing header
      // assume first row is header
      // @ts-ignore
      headerRow = rawData[0];
      rows = rawData.slice(1);
    }
  }

  if (!rows || !headerRow) {
    throw new Error('invalid input passed to processCsvData');
  }

  return processRowsWithHeader(rows, headerRow, true, options);
}

function processRowsWithHeader(
  rows: unknown[][],
  headerRow: string[],
  isCsv: boolean,
  options?: ProcessFieldsOptions,
  hasFeatureColumn = false
): ProcessorResult {
  // Sampling uses names as object keys, so make them unique before inferring types.
  headerRow = renameDuplicateFields(headerRow).fieldByIndex;
  cleanUpFalsyCsvValue(rows);
  // No need to run type detection on every data point
  // here we get a list of none null values to run analyze on
  const sample = getSampleForTypeAnalyze({fields: headerRow, rows});
  const fields = getFieldsFromData(sample, headerRow);
  if (isCsv) {
    for (const field of fields) {
      // The analyzer tolerates some non-date samples; keep reporting labels as text.
      const {name, type} = field;
      if (type === ALL_FIELD_TYPES.date && sample.some(row => isNonDateCsvSample(row[name]))) {
        field.type = ALL_FIELD_TYPES.string;
        field.analyzerType = AnalyzerDATA_TYPES.STRING;
        field.format = '';
      }
    }
  }
  const parsedRows = parseRowsBySampledFields(rows, fields, sample, options, hasFeatureColumn);

  return {fields, rows: parsedRows};
}

function isNonDateCsvSample(value: unknown): boolean {
  if (!notNullorUndefined(value) || value === '' || value === 'NULL' || value === '\\N') {
    return false;
  }
  return typeof value !== 'string' || !RegexList.isDate.test(value);
}

/**
 * Parse rows of csv by analyzed field types. So that `'1'` -> `1`, `'True'` -> `true`
 * @param rows
 * @param fields
 */
export function parseRowsByFields(rows: any[][], fields: Field[]) {
  // Edit rows in place
  const geojsonFieldIdx = fields.findIndex(f => f.name === '_geojson');
  fields.forEach(parseCsvRowsByFieldType.bind(null, rows, geojsonFieldIdx));

  return rows;
}

/**
 * Convert falsy value in csv including `'', 'null', 'NULL', 'Null', 'NaN'` to `null`,
 * so that type-analyzer won't detect it as string
 *
 * @param rows
 */
function cleanUpFalsyCsvValue(rows: unknown[][]): void {
  const re = new RegExp(CSV_NULLS, 'g');
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < rows[i].length; j++) {
      // analyzer will set any fields to 'string' if there are empty values
      // which will be parsed as '' by d3.csv
      // here we parse empty data as null
      // TODO: create warning when deltect `CSV_NULLS` in the data
      if (typeof rows[i][j] === 'string' && (rows[i][j] as string).match(re)) {
        rows[i][j] = null;
      }
    }
  }
}

/** Set a parsed value in the row and in the properties of its GeoJSON feature. */
function setParsedValue(
  row: unknown[],
  geoFieldIdx: number,
  field: Field,
  i: number,
  value: unknown
): void {
  row[i] = value;
  if (
    geoFieldIdx > -1 &&
    isPlainObject(row[geoFieldIdx]) &&
    // @ts-ignore
    hasOwnProperty(row[geoFieldIdx], 'properties')
  ) {
    // @ts-ignore
    row[geoFieldIdx].properties[field.name] = value;
  }
}

/**
 * Process uploaded csv file to parse value by field type
 *
 * @param rows
 * @param geoFieldIdx field index
 * @param field
 * @param i
 */
export function parseCsvRowsByFieldType(
  rows: unknown[][],
  geoFieldIdx: number,
  field: Field,
  i: number
): void {
  const parser = PARSE_FIELD_VALUE_FROM_STRING[field.type];
  if (parser) {
    // check first not null value of it's already parsed
    const first = rows.find(r => notNullorUndefined(r[i]));
    if (!first) {
      return;
    }
    const isParsed = parser.valid(first[i], field);
    if (isParsed && field.type !== ALL_FIELD_TYPES.integer && field.type !== ALL_FIELD_TYPES.real) {
      return;
    }
    rows.forEach(row => {
      // JSON columns can mix numbers with numbers written as text. Convert those cells only.
      const mixedNumber =
        isParsed && typeof row[i] === 'string' ? toCompleteNumber(row[i]) : undefined;
      // parse string value based on field type
      if (isParsed ? mixedNumber !== undefined : row[i] !== null) {
        const value = isParsed ? mixedNumber : parser.parse(row[i], field);
        setParsedValue(row, geoFieldIdx, field, i, value);
      }
    });
  }
}

/* eslint-enable complexity */

/**
 * Process data where each row is an object, output can be passed to [`addDataToMap`](../actions/actions.md#adddatatomap)
 * NOTE: This function may mutate input.
 * @param rawData an array of row object, missing keys are imported as null
 * @param options `fieldTypes` replaces the detected types of the named columns
 * @returns dataset containing `fields` and `rows`
 * @public
 * @example
 * import {addDataToMap} from '@kepler.gl/actions';
 * import {processRowObject} from '@kepler.gl/processors';
 *
 * const data = [
 *  {lat: 31.27, lng: 127.56, value: 3},
 *  {lat: 31.22, lng: 126.26, value: 1}
 * ];
 *
 * dispatch(addDataToMap({
 *  datasets: {
 *    info: {label: 'My Data', id: 'my_data'},
 *    data: processRowObject(data)
 *  }
 * }));
 */
export function processRowObject(
  rawData: unknown[],
  options?: ProcessFieldsOptions
): ProcessorResult {
  if (!Array.isArray(rawData)) return null;
  if (!rawData.length) return {fields: [], rows: []};

  const records = rawData as Record<string, unknown>[];
  const names = new Set<string>();
  for (const record of records) {
    for (const key of Object.keys(record)) names.add(key);
  }
  const header = Array.from(names);
  const rows = records.map(record =>
    header.map(key => (hasOwnProperty(record, key) ? record[key] ?? null : null))
  );
  return processRowsWithHeader(rows, header, false, options);
}

/**
 * Process GeoJSON [`FeatureCollection`](http://wiki.geojson.org/GeoJSON_draft_version_6#FeatureCollection),
 * output a data object with `{fields: [], rows: []}`.
 * The data object can be wrapped in a `dataset` and passed to [`addDataToMap`](../actions/actions.md#adddatatomap)
 * NOTE: This function may mutate input.
 *
 * @param rawData raw geojson feature collection
 * @param options `fieldTypes` replaces the detected types of the named properties
 * @returns dataset containing `fields` and `rows`
 * @public
 * @example
 * import {addDataToMap} from '@kepler.gl/actions';
 * import {processGeojson} from '@kepler.gl/processors';
 *
 * const geojson = {
 * 	"type" : "FeatureCollection",
 * 	"features" : [{
 * 		"type" : "Feature",
 * 		"properties" : {
 * 			"capacity" : "10",
 * 			"type" : "U-Rack"
 * 		},
 * 		"geometry" : {
 * 			"type" : "Point",
 * 			"coordinates" : [ -71.073283, 42.417500 ]
 * 		}
 * 	}]
 * };
 *
 * dispatch(addDataToMap({
 *  datasets: {
 *    info: {
 *      label: 'Sample Taxi Trips in New York City',
 *      id: 'test_trip_data'
 *    },
 *    data: processGeojson(geojson)
 *  }
 * }));
 */
export function processGeojson(rawData: unknown, options?: ProcessFieldsOptions): ProcessorResult {
  return processObjectRows(getGeojsonRows(rawData), (rows, keys) =>
    processNativeGeojsonRows(rows, keys, options)
  );
}

/** @internal Converted GIS features use the original row inference. */
export function processConvertedGeojson(
  rawData: unknown,
  options?: ProcessFieldsOptions
): ProcessorResult {
  return processObjectRows(getGeojsonRows(rawData), (rows, keys) =>
    processRowsWithHeader(rows, keys, false, options, true)
  );
}

function processNativeGeojsonRows(
  rows: unknown[][],
  keys: string[],
  options?: ProcessFieldsOptions
): ProcessorResult {
  // Look beyond the inference sample so a late padded identifier survives parsing.
  const literalText = /^(?:[+-]?0\d+|null|NULL|Null|NaN|\/N)$/;
  const columns = new Map<number, 'text' | 'wkb'>();
  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      const value = row[i];
      if (value === '') {
        row[i] = null;
      } else if (
        typeof value === 'string' &&
        columns.get(i) !== 'text' &&
        literalText.test(value)
      ) {
        columns.set(i, isCompleteWkb(value) ? 'wkb' : 'text');
      }
    }
  }

  const sample = getSampleForTypeAnalyze({fields: keys, rows});
  const fields = getFieldsFromData(sample, keys);
  for (const [i, literalType] of columns) {
    const field = fields[i];
    if (literalType === 'wkb' && field.type === ALL_FIELD_TYPES.geojson) continue;
    field.type = ALL_FIELD_TYPES.string;
    field.analyzerType = AnalyzerDATA_TYPES.STRING;
    field.format = '';
  }
  return {fields, rows: parseRowsBySampledFields(rows, fields, sample, options, true)};
}

function getGeojsonRows(rawData: unknown) {
  const normalizedGeojson = normalize(rawData);

  if (!normalizedGeojson || !Array.isArray(normalizedGeojson.features)) {
    throw new Error(
      `Read File Failed: File is not a valid GeoJSON. Read more about [supported file format](${GUIDES_FILE_FORMAT_DOC})`
    );
  }

  // getting all feature fields
  const allDataRows: Array<{_geojson: Feature} & keyof Feature> = [];
  for (let i = 0; i < normalizedGeojson.features.length; i++) {
    const f = normalizedGeojson.features[i];
    // RFC 7946 allows unlocated Features; their attributes still form a dataset row.
    if (f.geometry || (f.type === 'Feature' && f.geometry === null)) {
      const row = {
        // Reserve the first field for geometry to preserve existing field indices.
        _geojson: f,
        ...(f.properties || {})
      };
      // A property with the reserved name must not replace the feature.
      row._geojson = f;
      allDataRows.push(row);
    }
  }
  // get all the field
  const fields = allDataRows.reduce<string[]>((accu, curr) => {
    Object.keys(curr).forEach(key => {
      if (!accu.includes(key)) {
        accu.push(key);
      }
    });
    return accu;
  }, []);

  // make sure each feature has exact same fields
  allDataRows.forEach(d => {
    fields.forEach(f => {
      if (!(f in d)) {
        d[f] = null;
        if (d._geojson.properties) {
          d._geojson.properties[f] = null;
        }
      }
    });
  });

  return allDataRows;
}

/**
 * Process saved kepler.gl json to be pass to [`addDataToMap`](../actions/actions.md#adddatatomap).
 * The json object should contain `datasets` and `config`.
 * @param rawData
 * @param schema
 * @returns datasets and config `{datasets: {}, config: {}}`
 * @public
 * @example
 * import {addDataToMap} from '@kepler.gl/actions';
 * import {processKeplerglJSON} from '@kepler.gl/processors';
 *
 * dispatch(addDataToMap(processKeplerglJSON(keplerGlJson)));
 */
function savedMapDisplayInfo(info: unknown): {title?: string; description?: string} {
  const saved =
    info && typeof info === 'object'
      ? optionalMapInfo(info as {title?: unknown; description?: unknown})
      : undefined;
  // Both keys are always present: setMapInfo merges, so omitting one would keep
  // the previously loaded map's value instead of clearing it.
  return {title: saved?.title, description: saved?.description};
}

export function processKeplerglJSON(rawData: SavedMap, schema = KeplerGlSchema): LoadedMap | null {
  if (!rawData) {
    return null;
  }
  return {
    ...schema.load(rawData.datasets, rawData.config),
    info: savedMapDisplayInfo(rawData.info)
  };
}

/**
 * Parse a single or an array of datasets saved using kepler.gl schema
 * @param rawData
 * @param schema
 */
export function processKeplerglDataset(
  rawData: object | object[],
  schema = KeplerGlSchema
): ParsedDataset | ParsedDataset[] | null {
  if (!rawData) {
    return null;
  }

  const results = schema.parseSavedData(toArray(rawData));
  if (!results) {
    return null;
  }
  return Array.isArray(rawData) ? results : results[0];
}

/**
 * Process a loaders.gl [`ArrowTable`](https://loaders.gl/docs/specifications/category-table) (`{shape: 'arrow-table', data}`)
 * and return a data object that can be passed to [`addDataToMap`](../actions/actions.md#adddatatomap).
 * Load arrow files with `GeoArrowLoader` and `{arrow: {shape: 'arrow-table'}}`.
 *
 * @param arrowTable ArrowTable to parse, see loaders.gl/schema
 * @returns dataset containing `fields` and `rows` or null
 * @public
 * @example
 * import {addDataToMap} from '@kepler.gl/actions';
 * import {processArrowTable} from '@kepler.gl/processors';
 * import {load} from '@loaders.gl/core';
 * import {GeoArrowLoader} from '@loaders.gl/arrow';
 *
 * const arrowTable = await load(url, GeoArrowLoader, {arrow: {shape: 'arrow-table'}});
 *
 * dispatch(addDataToMap({
 *   datasets: {
 *     info: {id: 'arrow_dataset', label: 'My Arrow'},
 *     data: processArrowTable(arrowTable)
 *   }
 * }));
 */
export function processArrowTable(arrowTable: ArrowTable): ProcessorResult | null {
  // @ts-ignore - Unknown data type causing build failures
  return processArrowBatches(arrowTable.data.batches);
}

/** GeoParquet column encodings and the GeoArrow extensions Kepler reads them as. */
const GEOPARQUET_ENCODINGS: Record<string, GEOARROW_EXTENSIONS> = {
  WKB: GEOARROW_EXTENSIONS.WKB,
  point: GEOARROW_EXTENSIONS.POINT,
  linestring: GEOARROW_EXTENSIONS.LINESTRING,
  polygon: GEOARROW_EXTENSIONS.POLYGON,
  multipoint: GEOARROW_EXTENSIONS.MULTIPOINT,
  multilinestring: GEOARROW_EXTENSIONS.MULTILINESTRING,
  multipolygon: GEOARROW_EXTENSIONS.MULTIPOLYGON
};

/** List levels around the coordinates of each native GeoParquet encoding. */
const NATIVE_ENCODING_DEPTH: Record<string, number> = {
  point: 0,
  linestring: 1,
  multipoint: 1,
  polygon: 2,
  multilinestring: 2,
  multipolygon: 3
};

/** Mislabeled columns stay plain data, as converting them to coordinates would fail. */
function matchesGeoParquetEncoding(type: arrow.DataType | undefined, encoding: string): boolean {
  if (!hasOwnProperty(NATIVE_ENCODING_DEPTH, encoding)) {
    return true;
  }
  let coordinates = type;
  for (let depth = NATIVE_ENCODING_DEPTH[encoding]; depth > 0; depth--) {
    if (!arrow.DataType.isList(coordinates)) return false;
    coordinates = coordinates.children[0].type;
  }
  // Interleaved coordinates are columns that were already converted.
  if (arrow.DataType.isFixedSizeList(coordinates)) return true;
  if (!arrow.DataType.isStruct(coordinates)) return false;
  const [x, y] = coordinates.children;
  return x?.name === 'x' && y?.name === 'y';
}

// GeoParquet always stores x (longitude) first, so EPSG:4326 matches CRS84.
const LNG_LAT_CRS = ['OGC:CRS84', 'OGC:CRS84h', 'EPSG:4326', 'EPSG:4979'];

/** Coordinates are drawn as longitude and latitude, without reprojection. */
function warnAboutProjectedGeoParquet(table: arrow.Table): void {
  let columns: Record<string, any> = {};
  try {
    columns = JSON.parse(table.schema.metadata?.get('geo') || '{}').columns || {};
  } catch {
    // getGeoArrowMetadataFromSchema reports malformed metadata
  }
  Object.entries(columns).forEach(([name, column]) => {
    // A missing crs means OGC:CRS84, and null means unknown.
    const crs = column?.crs;
    if (!crs) return;
    const id = crs.id ? `${crs.id.authority}:${crs.id.code}` : crs.name;
    if (!LNG_LAT_CRS.includes(id)) {
      console.warn(
        `GeoParquet column "${name}" uses the coordinate reference system ${
          id || 'unknown'
        }. Kepler.gl expects longitude and latitude (OGC:CRS84), so its geometries may be misplaced.`
      );
    }
  });
}

/**
 * GeoParquet's native encodings store coordinates as structs of x and y, while
 * the layers, DuckDB import and geometry parsers expect interleaved coordinates.
 * @param table Arrow table read from a GeoParquet file.
 * @returns The same table when no column needs conversion.
 */
export function interleaveGeoParquetColumns(table: arrow.Table): arrow.Table {
  const encodings = getGeoArrowMetadataFromSchema(table);
  const isNative = (field: arrow.Field) =>
    Boolean(encodings[field.name]) && encodings[field.name] !== GEOARROW_EXTENSIONS.WKB;
  if (!table.batches.length || !table.schema.fields.some(isNative)) {
    return table;
  }

  const batchColumns = table.batches.map(batch =>
    batch.data.children.map((column, i) =>
      isNative(table.schema.fields[i]) ? interleaveGeoArrowCoordinates(column) : column
    )
  );
  const fields = table.schema.fields.map((field, i) => {
    const {type} = batchColumns[0][i];
    return isNative(field)
      ? new arrow.Field(field.name, type, field.nullable, field.metadata)
      : field;
  });
  const schema = new arrow.Schema(fields, table.schema.metadata);
  const type = new arrow.Struct(fields);
  return new arrow.Table(
    schema,
    batchColumns.map(
      (children, i) =>
        new arrow.RecordBatch(
          schema,
          arrow.makeData({type, length: table.batches[i].numRows, nullCount: 0, children})
        )
    )
  );
}

/**
 * Extracts GeoArrow metadata from an Apache Arrow table schema.
 * For geoparquet files geoarrow metadata isn't present in fields, so extract extra info from schema.
 * @param table The Apache Arrow table to extract metadata from.
 * @returns An object mapping column names to their GeoArrow encoding type.
 * @throws Logs an error message if parsing of metadata fails.
 */
export function getGeoArrowMetadataFromSchema(table: arrow.Table): Record<string, string> {
  // No prototype, so a column named "constructor" does not look like geometry.
  const geoArrowMetadata: Record<string, string> = Object.create(null);
  try {
    const geoString = table.schema.metadata?.get('geo');
    if (geoString) {
      const parsedGeoString = JSON.parse(geoString);
      if (parsedGeoString.columns) {
        Object.keys(parsedGeoString.columns).forEach(columnName => {
          const columnData = parsedGeoString.columns[columnName];
          const encoding = columnData?.encoding;
          const type = table.schema.fields.find(({name}) => name === columnName)?.type;
          if (
            hasOwnProperty(GEOPARQUET_ENCODINGS, encoding) &&
            matchesGeoParquetEncoding(type, encoding)
          ) {
            geoArrowMetadata[columnName] = GEOPARQUET_ENCODINGS[encoding];
          }
        });
      }
    }
  } catch (error) {
    console.error('An error during arrow table schema metadata parsing');
  }
  return geoArrowMetadata;
}

/**
 * Converts an Apache Arrow table schema into an array of Kepler.gl field objects.
 * @param table The Apache Arrow table whose schema needs to be converted.
 * @param fieldTypeSuggestions Optional mapping of field names to suggested field types.
 * @returns An array of field objects suitable for Kepler.gl.
 */
export function arrowSchemaToFields(
  table: arrow.Table,
  fieldTypeSuggestions: Record<string, string> = {}
): Field[] {
  const headerRow = table.schema.fields.map(f => f.name);
  const sample = getSampleForTypeAnalyzeArrow(table, headerRow);
  const keplerFields = getFieldsFromData(sample, headerRow);
  const geoArrowMetadata = getGeoArrowMetadataFromSchema(table);

  return table.schema.fields.map((field: arrow.Field, fieldIndex: number) => {
    let type = arrowDataTypeToFieldType(field.type);
    let analyzerType = arrowDataTypeToAnalyzerDataType(field.type);
    let format = '';

    const fieldTypeSuggestion = fieldTypeSuggestions[field.name];
    const keplerField = keplerFields[fieldIndex];

    // geometry fields produced by DuckDB's st_asgeojson()
    if (fieldTypeSuggestion === 'JSON') {
      type = ALL_FIELD_TYPES.geojson;
      analyzerType = AnalyzerDATA_TYPES.GEOMETRY_FROM_STRING;
    } else if (
      fieldTypeSuggestion === 'GEOMETRY' ||
      field.metadata.get(GEOARROW_METADATA_KEY)?.startsWith('geoarrow')
    ) {
      type = ALL_FIELD_TYPES.geoarrow;
      analyzerType = AnalyzerDATA_TYPES.GEOMETRY;
    } else if (geoArrowMetadata[field.name]) {
      type = ALL_FIELD_TYPES.geoarrow;
      analyzerType = AnalyzerDATA_TYPES.GEOMETRY;
      field.metadata?.set(GEOARROW_METADATA_KEY, geoArrowMetadata[field.name]);
    } else if (fieldTypeSuggestion === 'BLOB') {
      // When arrow wkb column saved to DuckDB as BLOB without any metadata, then queried back
      try {
        const data = table.getChildAt(fieldIndex)?.get(0);
        if (data) {
          const binaryGeo = parseSync(data, WKBLoader);
          if (binaryGeo) {
            type = ALL_FIELD_TYPES.geoarrow;
            analyzerType = AnalyzerDATA_TYPES.GEOMETRY;
            field.metadata?.set(GEOARROW_METADATA_KEY, GEOARROW_EXTENSIONS.WKB);
          }
        }
      } catch (error) {
        // ignore, not WKB
      }
    } else if (
      fieldTypeSuggestion === 'VARCHAR' &&
      (keplerField.analyzerType === AnalyzerDATA_TYPES.GEOMETRY ||
        keplerField.analyzerType === AnalyzerDATA_TYPES.GEOMETRY_FROM_STRING)
    ) {
      // When wkb/wkt was saved as varchar in DuckDB
      type = keplerField.type;
      analyzerType = keplerField.analyzerType;
      format = keplerField.format;
    } else if (fieldTypeSuggestion === 'VARCHAR' && keplerField.type === ALL_FIELD_TYPES.h3) {
      // when kepler detected h3 column using getFieldsFromData(), set type to h3 and analyzerType to H3
      type = ALL_FIELD_TYPES.h3;
      analyzerType = keplerField.analyzerType;
    } else {
      // TODO should we use Kepler getFieldsFromData instead
      // of arrowDataTypeToFieldType for all fields?
      // Arrow Time columns are read as milliseconds since midnight by their Arrow
      // unit; an inferred Unix format would scale them again.
      if (keplerField.type === ALL_FIELD_TYPES.timestamp && !arrow.DataType.isTime(field.type)) {
        type = keplerField.type;
        analyzerType = keplerField.analyzerType;
        format = keplerField.format;
      }
    }

    return {
      ...field,
      name: field.name,
      id: field.name,
      displayName: field.name,
      format: format,
      fieldIdx: fieldIndex,
      type,
      analyzerType,
      valueAccessor: (dc: any) => d => {
        return dc.valueAt(d.index, fieldIndex);
      },
      metadata: field.metadata
    };
  });
}

const CAST_BIGINTS = false;

/**
 * Cast 64-bit integer Arrow columns (Int64, Uint64) to Float64 to avoid BigInt values
 * that are incompatible with d3 scales, sorting, and other numeric operations.
 * Mirrors the DuckDB approach of casting BIGINT/UBIGINT to DOUBLE.
 *
 * Left off so Uint64 values are not rounded through Float64. Samples are
 * stringified for type-analyzer instead.
 */
function castBigIntColumnsToFloat64(arrowTable: arrow.Table): arrow.Table {
  if (!CAST_BIGINTS) {
    return arrowTable;
  }

  const needsCast = arrowTable.schema.fields.some(
    f => arrow.DataType.isInt(f.type) && f.type.bitWidth === 64
  );
  if (!needsCast) {
    return arrowTable;
  }

  const newColumns: Record<string, arrow.Vector> = {};
  for (let i = 0; i < arrowTable.numCols; i++) {
    const field = arrowTable.schema.fields[i];
    const col = arrowTable.getChildAt(i);
    if (!col) continue;
    if (arrow.DataType.isInt(field.type) && field.type.bitWidth === 64) {
      const float64Array = new Float64Array(col.length);
      for (let j = 0; j < col.length; j++) {
        const val = col.get(j);
        float64Array[j] = val === null ? NaN : Number(val);
      }
      newColumns[field.name] = arrow.makeVector(float64Array);
    } else {
      newColumns[field.name] = col;
    }
  }
  return new arrow.Table(newColumns);
}

export type ProcessArrowBatchesOptions = {
  /**
   * When false, skip compactArrowTable. Progressive Arrow loading uses this so
   * each incoming batch does not copy the accumulated table. Defaults to true.
   * The final processFileContent call leaves this unset so the completed table
   * is compacted once.
   */
  compact?: boolean;
};

/**
 * Parse arrow batches returned from parseInBatches()
 *
 * @param arrowBatches the arrow record batches to parse
 * @param options optional processing flags
 * @returns dataset containing `fields` and `rows` or null
 */
export function processArrowBatches(
  arrowBatches: arrow.RecordBatch[],
  options?: ProcessArrowBatchesOptions
): ProcessorResult | null {
  if (arrowBatches.length === 0) {
    return null;
  }
  const sourceTable = castBigIntColumnsToFloat64(new arrow.Table(arrowBatches));
  // Convert after compaction, whose padded buffers would add stray coordinates.
  const arrowTable = interleaveGeoParquetColumns(
    options?.compact === false ? sourceTable : compactArrowTable(sourceTable)
  );
  if (options?.compact !== false) {
    warnAboutProjectedGeoParquet(arrowTable);
  }
  const fields = arrowSchemaToFields(arrowTable);

  const cols = [...Array(arrowTable.numCols).keys()].map(i => arrowTable.getChildAt(i));

  // return empty rows and use raw arrow table to construct column-wise data container
  return {
    fields,
    rows: [],
    cols,
    metadata: arrowTable.schema.metadata,
    // Save original arrow schema, for better ingestion into DuckDB.
    // TODO consider returning arrowTable in cols, not an array of Vectors from arrowTable.
    arrowSchema: arrowTable.schema
  };
}

export const DATASET_HANDLERS = {
  [DATASET_FORMATS.row]: processRowObject,
  [DATASET_FORMATS.geojson]: processGeojson,
  [DATASET_FORMATS.csv]: processCsvData,
  [DATASET_FORMATS.arrow]: processArrowTable,
  [DATASET_FORMATS.keplergl]: processKeplerglDataset
};

export const Processors: {
  processGeojson: typeof processGeojson;
  processCsvData: typeof processCsvData;
  processArrowTable: typeof processArrowTable;
  processArrowBatches: typeof processArrowBatches;
  processRowObject: typeof processRowObject;
  processKeplerglJSON: typeof processKeplerglJSON;
  processKeplerglDataset: typeof processKeplerglDataset;
  analyzerTypeToFieldType: typeof analyzerTypeToFieldType;
  getFieldsFromData: typeof getFieldsFromData;
  parseCsvRowsByFieldType: typeof parseCsvRowsByFieldType;
} = {
  processGeojson,
  processCsvData,
  processArrowTable,
  processArrowBatches,
  processRowObject,
  processKeplerglJSON,
  processKeplerglDataset,
  analyzerTypeToFieldType,
  getFieldsFromData,
  parseCsvRowsByFieldType
};
