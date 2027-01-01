// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import Console from 'global/console';

import {
  ALL_FIELD_TYPES,
  DatasetType,
  DATASET_FORMATS,
  GEOARROW_EXTENSIONS,
  GEOARROW_METADATA_KEY
} from '@kepler.gl/constants';
import {notNullorUndefined} from '@kepler.gl/common-utils';
import {
  arrowSchemaToFields,
  isArrowData,
  getGeoJsonFromLoaderResult,
  isKeplerGlMap,
  isRowObject,
  processArrowBatches
} from '@kepler.gl/processors';
import {KeplerTable} from '@kepler.gl/table';
import {Field, ProtoDataset} from '@kepler.gl/types';
import {
  CellUpdate,
  getApplicationConfig,
  DatabaseAdapter,
  DatabaseConnection,
  compactArrowTable,
  isArrowTable,
  isArrowVector,
  timeToUnixMilli,
  uint8ArrayToHex
} from '@kepler.gl/utils';

import {
  fieldTypeToColumnType,
  processCsvRowObject,
  processGeojson,
  processKeplerglJSONforDuckDb,
  ProcessorResult
} from '../processors/data-processor';

import {
  isGeoArrowPoint,
  isGeoArrowLineString,
  isGeoArrowPolygon,
  isGeoArrowMultiPoint,
  isGeoArrowMultiLineString,
  isGeoArrowMultiPolygon
} from './duckdb-table-utils';

import {
  castDuckDBTypesForKepler,
  dropTableIfExists,
  getDuckDBColumnTypes,
  getDuckDBColumnTypesMap,
  quoteColumnName,
  quoteTableName,
  removeUnsupportedExtensions,
  restoreArrowTable,
  setGeoArrowWKBExtension,
  restoreUnsupportedExtensions
} from '../table/duckdb-table-utils';
import {calculateColumnWithDuckDb, withDuckDBSourceTypes} from './calculated-column';
import {
  claimSqlTable,
  getSqlTableId,
  lockSqlTables,
  releaseSqlTable,
  SqlTable,
  unlinkSqlTable
} from './duckdb-table-registry';

// TODO use files from disk or url directly, without parsing by loaders and then ingection into DeckDb

/**
 * Default DuckDb geometry columns created by ST_READ
 */
const DUCKDB_GEOM_COLUMN = 'geom';
const DUCKDB_WKB_COLUMN = 'wkb_geometry';

/**
 Default column name for processed geojson in Kepler.
 Use this name to rename default 'geom' column from DuckDb
 in order to support Kepler maps saved before introduction of DuckDb plugin.
 */
const KEPLER_GEOM_FROM_GEOJSON_COLUMN = '_geojson';

const DUCKDB_ROW_EDIT_NOT_IMPLEMENTED =
  'In-place row edits (append, upsert, update, delete) are not implemented for DuckDB tables. DuckDB INSERT is not supported yet. Use addDataToMap with keepExistingConfig to replace the table.';

function warnDuckDbRowEdits(method: string): void {
  Console.warn(`KeplerGlDuckDbTable.${method}: ${DUCKDB_ROW_EDIT_NOT_IMPLEMENTED}`);
}

/**
 * Names of columns that most likely contain binary wkb geometry
 */
const SUGGESTED_GEOM_COLUMNS = {
  [KEPLER_GEOM_FROM_GEOJSON_COLUMN]: GEOARROW_EXTENSIONS.WKB,
  [DUCKDB_GEOM_COLUMN]: GEOARROW_EXTENSIONS.WKB,
  geometry: GEOARROW_EXTENSIONS.WKB
};

const UTC_ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/**
 * Whether a value is a valid UTC ISO timestamp, such as the ones saved maps write for
 * Arrow timestamps. DuckDB parses these into TIMESTAMP with their microsecond digits.
 * Numeric offsets are excluded: DuckDB's TIMESTAMP parser ignores them.
 * @param value A row value of a timestamp field.
 */
function isUtcIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !UTC_ISO_TIMESTAMP.test(value)) return false;
  const seconds = value.slice(0, 19);
  const parsed = Date.parse(`${seconds}Z`);
  // Date.parse rolls invalid dates such as Feb 30 forward, but DuckDB rejects them.
  return Number.isFinite(parsed) && new Date(parsed).toISOString().startsWith(seconds);
}

/**
 * Field formats that read a UTC ISO string as the instant it names: no format, an
 * ISO-shaped one (as in `timeToUnixMilli`), or the epoch format saved maps keep for
 * Arrow timestamps whose values are ISO strings. Other formats can order the parts
 * differently, so their values still go through `timeToUnixMilli`.
 */
const ISO_COMPATIBLE_FORMAT =
  /^(?:|X|x|YYYY-MM?-DD?(?:[T ]|\[T\])HH?:mm?(?::ss?(?:\.S+)?)?Z{0,2})$/;

/**
 * Datasets that reference tiles, images or services instead of holding rows.
 * There is nothing to import into the database for them.
 */
const NON_TABULAR_DATASET_TYPES = new Set<string>([
  DatasetType.VECTOR_TILE,
  DatasetType.RASTER_TILE,
  DatasetType.WMS_TILE,
  DatasetType.ARCGIS_IMAGE,
  DatasetType.TILE_3D,
  DatasetType.BITMAP,
  DatasetType.ZARR
]);

const MIN_INT32 = -(2 ** 31);
const MAX_INT32 = 2 ** 31 - 1;
const INT64_LIMIT = 2 ** 63;

/**
 * Widen an integer column type when some values don't fit it. The type is detected from
 * a sample, or from a field type that has no size, so any row can hold a larger integer,
 * a fraction or scientific notation. DuckDB rejects or rounds those values.
 * @param columnType DuckDB type of the column. Types other than INTEGER and BIGINT are kept.
 * @param rows All rows of the table.
 * @param getValue Reads the value of the column from a row.
 */
function widenIntegerColumnType(
  columnType: string,
  rows: ProcessorResult['rows'],
  getValue: (row: unknown[] | Record<string, unknown>) => unknown
): string {
  if (columnType !== 'INTEGER' && columnType !== 'BIGINT') return columnType;

  let widenedType = columnType;
  for (const row of rows) {
    const value = getValue(row);
    const isText = typeof value === 'string' && value.trim() !== '';
    const number = isText || typeof value === 'number' ? Number(value) : NaN;
    // Skip empty values, and leave text that is not a number for DuckDB to report.
    if (Number.isNaN(number)) continue;

    if (
      !Number.isInteger(number) ||
      Math.abs(number) >= INT64_LIMIT ||
      // DuckDB can't read text such as "1e3" or "2.0" as an integer.
      (isText && /[.e]/i.test(value))
    ) {
      return 'DOUBLE';
    }
    if (number < MIN_INT32 || number > MAX_INT32) widenedType = 'BIGINT';
  }
  return widenedType;
}

/** The number of values that field and column types are detected from. */
const TYPE_SAMPLE_SIZE = 50;
const NUMERIC_COLUMN_TYPE = /^(?:INTEGER|BIGINT|DOUBLE)$/;
const DATE_COLUMN_TYPE = /^(?:DATE|TIMESTAMP)$/;
const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const GROUPED_NUMBER = /^\s*[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?\s*$/;
const YEAR_FIRST_DATE = /^\s*\d{4,}[-/ ]\d/;
// DuckDB reads the first number of such text as the year, so "13/01/16" is in year 13.
const SHORT_NUMBER_FIRST = /^\s*\d{1,3}\D/;
// A day, a month and a year, optionally followed by a time.
const COMPLETE_DATE =
  /^\s*(?:\d{1,2}(\D)\d{1,2}\1(?:\d{4}|\d{2})|(?:\d{1,2}\W+)?[a-z]{3,}\W+(?:\d{1,2}\W+)?\d{4})(?=[\sT]|$)/i;

/**
 * Rewrite a date in the format of its field as ISO text, the only order DuckDB reads.
 * @returns ISO text, year-first text unchanged, or null when the format can't read the value.
 */
function toYearFirstDate(value: string, format = ''): string | null {
  if (YEAR_FIRST_DATE.test(value) && !/^YYYY\W?D/.test(format)) return value;
  // Moment skips text that is not in the format, such as "PM", and fills in a missing year.
  const hasUnknownText = /[a-su-y]/i.test(value) && !/MMM|a/i.test(format);
  if (!format || /^x$/i.test(format) || hasUnknownText || !COMPLETE_DATE.test(value)) return null;
  const timestamp = timeToUnixMilli(value, format);
  return Number.isFinite(timestamp) ? new Date(timestamp as number).toISOString() : null;
}

/** Whether every value that the column type was detected from can be read. */
function canReadSample(
  rows: ProcessorResult['rows'],
  getValue: (row: unknown[] | Record<string, unknown>) => unknown,
  canRead: (value: string) => boolean
): boolean {
  let count = 0;
  for (const row of rows) {
    const value = getValue(row);
    if (!notNullorUndefined(value)) continue;
    if (typeof value === 'string' && value.trim() && !canRead(value)) return false;
    if (++count === TYPE_SAMPLE_SIZE) break;
  }
  return true;
}

type ImportDataToDuckProps = {
  data: ProcessorResult & {arrowSchema: arrow.Schema};
  db: DatabaseAdapter;
  c: DatabaseConnection;
};

type ImportDataToDuckResult = {
  // DuckDb drops geoarrow metadata, so try to preserve and then restore the extension name
  geoarrowMetadata?: Record<string, string>;
  // Use fields from arrow table even if fields are provided
  useNewFields?: boolean;
};

export class KeplerGlDuckDbTable extends KeplerTable {
  declare readonly id: string;
  declare label: string;
  declare type: string;
  declare metadata: Record<string, any>;

  /** The table that holds this dataset in DuckDB. Its name can differ from the label. */
  protected sqlTable?: SqlTable;

  constructor(props) {
    super(props);
  }

  async importRowData(
    {data, db, c}: ImportDataToDuckProps,
    restoreSavedGeoJson = false
  ): Promise<void> {
    try {
      const {fields, rows} = data;

      const columnTypes = fields.map((field, index) => {
        const explicitDuckDBColumnType = (field as typeof field & {duckDBColumnType?: string})
          .duckDBColumnType;
        // Saved projects store geometry as hex WKB or GeoJSON, not DuckDB's binary representation.
        const savedGeometryColumn = restoreSavedGeoJson && field.type === ALL_FIELD_TYPES.geojson;
        // An inferred WKT property was already stored as text, so keep it as text.
        const savedGeometry = savedGeometryColumn && field.analyzerType !== 'GEOMETRY_FROM_STRING';
        // The project processor can sniff serialized Arrow timestamps as VARCHAR even though
        // the saved field still carries an epoch format. Restore the native timestamp column.
        const savedArrowTimestamp =
          restoreSavedGeoJson &&
          field.type === ALL_FIELD_TYPES.timestamp &&
          field.format === 'X' &&
          explicitDuckDBColumnType === 'VARCHAR';
        // Keep WKT and GeoJSON values as text, the same as an uploaded CSV. A GEOMETRY
        // column needs the spatial extension and can't be read from GeoJSON.
        const textGeometry =
          field.type === ALL_FIELD_TYPES.geojson && explicitDuckDBColumnType === undefined;
        const wkb =
          field.type === ALL_FIELD_TYPES.geoarrow &&
          field.metadata?.get?.(GEOARROW_METADATA_KEY) === GEOARROW_EXTENSIONS.WKB;
        const duckDBColumnType =
          savedGeometryColumn || textGeometry || wkb
            ? 'VARCHAR'
            : savedArrowTimestamp
            ? 'TIMESTAMP'
            : explicitDuckDBColumnType ?? fieldTypeToColumnType(field.type);

        if (!duckDBColumnType) {
          throw new Error(
            `Unsupported field type "${field.type}" for DuckDB column "${field.name}"`
          );
        }

        const normalizeTimestamp = savedArrowTimestamp || explicitDuckDBColumnType === undefined;
        const getValue = (row: unknown[] | Record<string, unknown>) =>
          Array.isArray(row) ? row[index] : row[field.name];
        // The type was detected from a sample of CSV text, so later values may not fit it.
        const isSampledType =
          !savedArrowTimestamp &&
          (explicitDuckDBColumnType !== undefined || this.metadata?.format === DATASET_FORMATS.csv);
        const isNumber = isSampledType && NUMERIC_COLUMN_TYPE.test(duckDBColumnType);
        const isDateColumn = DATE_COLUMN_TYPE.test(duckDBColumnType);
        // Timestamps without a detected DuckDB type are normalized below.
        const isDate =
          isDateColumn && !(normalizeTimestamp && field.type === ALL_FIELD_TYPES.timestamp);
        const canReadDate = (value: string) =>
          isDate
            ? toYearFirstDate(value, field.format) !== null
            : Number.isFinite(timeToUnixMilli(value, field.format || ''));

        // Keep dates the field format can't read as text, not as empty values.
        if (isDateColumn && isSampledType && !canReadSample(rows, getValue, canReadDate)) {
          return {duckDBColumnType: 'VARCHAR', savedGeometry, readValue: getValue};
        }

        const readValue = (row: unknown[] | Record<string, unknown>) => {
          const value = getValue(row);
          if (wkb && value instanceof Uint8Array) return uint8ArrayToHex(value);
          if (typeof value !== 'string') return value;
          if (isDate) return toYearFirstDate(value, field.format) ?? value;
          return isNumber && GROUPED_NUMBER.test(value) ? value.replace(/,/g, '') : value;
        };
        const isUncertainNumber = (value: unknown) =>
          typeof value === 'string' && !PLAIN_NUMBER.test(value);

        return {
          duckDBColumnType: widenIntegerColumnType(duckDBColumnType, rows, readValue),
          savedGeometry,
          wkb,
          normalizeTimestamp,
          getValue,
          readValue,
          isSampledDate: isDateColumn && isSampledType,
          // read_json fails the whole file on text it can't read. TRY_CAST loads it as null.
          tryCast:
            (isDateColumn && isSampledType) ||
            (isNumber && rows.some(row => isUncertainNumber(readValue(row))))
        };
      });

      // DATASET_FORMATS.keplergl loads data as any[][] instead of [{}]
      // TODO potential memory usage explosion: original data, new object and then DuckDb table
      const rowsForDb = rows.map(row => {
        const isArrayRow = Array.isArray(row);
        const newRow: Record<string, unknown> = isArrayRow ? {} : {...row};

        fields.forEach((field, index) => {
          const value = columnTypes[index].readValue(row);
          const normalizeTimestamp =
            columnTypes[index].normalizeTimestamp &&
            field.type === ALL_FIELD_TYPES.timestamp &&
            value !== null &&
            value !== undefined;
          if (
            normalizeTimestamp &&
            // Saved maps already read ISO strings as ISO, whatever the format.
            (restoreSavedGeoJson || ISO_COMPATIBLE_FORMAT.test(field.format || '')) &&
            isUtcIsoTimestamp(value)
          ) {
            // Reformatting through Date would drop sub-millisecond digits.
            newRow[field.name] = value;
            return;
          }
          const timestamp = normalizeTimestamp
            ? restoreSavedGeoJson && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)
              ? Date.parse(value)
              : timeToUnixMilli(value as string | number | Date, field.format || '')
            : null;

          newRow[field.name] =
            timestamp !== null && Number.isFinite(timestamp)
              ? new Date(timestamp).toISOString()
              : columnTypes[index].isSampledDate &&
                typeof value === 'string' &&
                SHORT_NUMBER_FIRST.test(value)
              ? null
              : value;
        });

        return newRow;
      });

      await db.registerFileText(this.id, JSON.stringify(rowsForDb));

      const columns = fields.reduce((acc, field, index) => {
        const {duckDBColumnType, tryCast} = columnTypes[index];
        const columnName = field.name.replace(/'/g, "''");
        return `${acc}${index > 0 ? ',' : ''} '${columnName}': '${
          tryCast ? 'VARCHAR' : duckDBColumnType
        }'`;
      }, '');

      const hasSavedGeometry = columnTypes.some(column => column.savedGeometry);
      const tryCastColumns = fields
        .map(({name}, index) => ({name, ...columnTypes[index]}))
        .filter(column => column.tryCast);
      const hasProjection =
        hasSavedGeometry || tryCastColumns.length > 0 || columnTypes.some(column => column.wkb);
      const projection = hasProjection
        ? fields
            .map((field, index) => {
              const {duckDBColumnType, savedGeometry, tryCast} = columnTypes[index];
              const column = quoteColumnName(field.name);
              if (tryCast) return `TRY_CAST(${column} AS ${duckDBColumnType}) AS ${column}`;
              if (columnTypes[index].wkb) return `from_hex(${column}) AS ${column}`;
              if (!savedGeometry) return column;
              return `CASE WHEN starts_with(ltrim(${column}), '{') THEN
                ST_GeomFromGeoJSON(NULLIF(
                  COALESCE(json_extract(${column}, '$.geometry'), ${column}::JSON), 'null'::JSON
                ))
                ELSE ST_GeomFromWKB(from_hex(${column})) END AS ${column}`;
            })
            .join(', ')
        : '*';
      const spatialSetup = hasSavedGeometry ? 'INSTALL spatial; LOAD spatial;' : '';
      const tableName = quoteTableName(this.sqlTable?.entry.name ?? this.label);
      const createTableSql = `${spatialSetup}
        CREATE TABLE ${tableName} AS
        SELECT ${projection}
        FROM read_json('${this.id.replace(/'/g, "''")}',
                       columns = {${columns}});
      `;
      await c.query(createTableSql);

      if (tryCastColumns.length) {
        const counts = tryCastColumns.map(({name}) => `count(${quoteColumnName(name)})`);
        const loaded = await c.query(`SELECT ${counts.join(', ')} FROM ${tableName}`);
        tryCastColumns.forEach(({name, duckDBColumnType, getValue}, index) => {
          // JSON has no NaN or Infinity, so those numbers were already empty.
          let given = 0;
          for (const row of rows) {
            const value = getValue?.(row);
            if (typeof value === 'number' ? Number.isFinite(value) : notNullorUndefined(value)) {
              given++;
            }
          }
          const lost = given - Number(loaded.getChildAt(index)?.get(0));
          if (lost > 0) {
            Console.warn(
              `DuckDB: ${lost} value(s) in column "${name}" can't be read as ${duckDBColumnType} and were loaded as empty.`
            );
          }
        });
      }
    } catch (error) {
      console.log('importRowData', error);
      throw error;
    }
  }

  async importGeoJsonData({data, db, c}: ImportDataToDuckProps): Promise<ImportDataToDuckResult> {
    try {
      const {rows} = data;
      await db.registerFileText(this.id, JSON.stringify(rows));

      // Identifiers need double quotes; file paths stay single-quoted string literals.
      const tableName = quoteTableName(this.sqlTable?.entry.name ?? this.label);
      const createTableSql = `
        install spatial;
        load spatial;
        CREATE TABLE ${tableName} AS
        SELECT *
        FROM ST_READ('${this.id}', keep_wkb = TRUE);
        ALTER TABLE ${tableName}
        RENAME ${quoteColumnName(DUCKDB_WKB_COLUMN)}
        TO ${quoteColumnName(KEPLER_GEOM_FROM_GEOJSON_COLUMN)};
      `;

      await c.query(createTableSql);
    } catch (error) {
      console.error('importGeoJsonData', error);
      throw error;
    }

    return {
      // _geojson column is created from geometry with keep_wkb flag and contains valid WKB data.
      geoarrowMetadata: {[KEPLER_GEOM_FROM_GEOJSON_COLUMN]: GEOARROW_EXTENSIONS.WKB}
    };
  }

  async importArrowData({data, c}: ImportDataToDuckProps): Promise<ImportDataToDuckResult> {
    let adjustedMetadata = {};
    try {
      // 1) data.rows contains an arrow table created by Add to Map data from DuckDb query.
      // 2) arrow table is in cols & fields when a file is dragged & dropped into Add Data To Map dialog.
      const arrowTable = isArrowTable(data.rows)
        ? data.rows
        : restoreArrowTable(data.cols || [], data.fields, data.arrowSchema);

      // remove unsupported extensions from an arrow table that throw exceptions in DuckDB.
      adjustedMetadata = removeUnsupportedExtensions(arrowTable);

      const setupSql = `
        install spatial;
        load spatial;
      `;
      await c.query(setupSql);
      await c.insertArrowTable(arrowTable, {name: this.sqlTable?.entry.name ?? this.label});

      // restore unsupported extensions that throw exceptions in DuckDb
      restoreUnsupportedExtensions(arrowTable, adjustedMetadata);
    } catch (error) {
      // Known issues:
      // 1) Arrow Type with extension name: geoarrow.point and format: +w:2 is not currently supported in DuckDB.
      console.error('importArrowData', error);
      throw error;
    }

    return {
      geoarrowMetadata: {...SUGGESTED_GEOM_COLUMNS, ...adjustedMetadata},
      // use fields generated from the created arrow table
      useNewFields: true
    };
  }

  /**
   * Creates a table from data, returns an arrow table with the data
   * @param data
   * @returns {Promise<{fields: Field[], cols: any[]}>}
   */
  protected async createTableAndGetArrow(data): Promise<{fields: any[]; cols: arrow.Vector[]}> {
    const db = await getApplicationConfig().database;
    if (!db) {
      console.error('The database is not configured properly.');
      return {fields: [], cols: []};
    }
    const unlock = await lockSqlTables(db);
    const isNewTable = !this.sqlTable;
    let c: DatabaseConnection | undefined;

    try {
      c = await db.connect();
      this.sqlTable = await claimSqlTable(
        db,
        c,
        {datasetId: this.id, label: this.label, duckdbTableName: data.duckdbTableName},
        this.sqlTable
      );
      const tableName = this.sqlTable.entry.name;
      // An explicit duckdbTableName reuses an existing table (for example, a SQL query result).
      // Preserve it; only replace tables that Kepler will populate from imported data below.
      if (!data.duckdbTableName) await dropTableIfExists(c, tableName);

      let format = this.metadata.format;
      if (!format || format === DATASET_FORMATS.row) {
        // format is missing when we load Kepler.gl examples, and a dataset added by URL
        // is tagged as rows before its file is downloaded, so rely on the data itself.
        if (Array.isArray(data.rows?.[0]) || typeof data.rows?.[0] === 'object') {
          format = DATASET_FORMATS.row;
        } else if (data.rows?.type === 'FeatureCollection') {
          format = DATASET_FORMATS.geojson;
        } else if (isArrowVector(data.cols?.[0])) {
          format = DATASET_FORMATS.arrow;
        }
      }

      // processCsvData has already parsed csv into rows. Pasted CSV and maps saved from it use this tag.
      if (format === DATASET_FORMATS.csv) format = DATASET_FORMATS.row;

      const hasSavedGeoJsonRows = format === DATASET_FORMATS.geojson && Array.isArray(data.rows);
      let importDetails: ImportDataToDuckResult | undefined;
      if (data.duckdbTableName) {
        importDetails = {useNewFields: true};
      } else if (format === DATASET_FORMATS.row || hasSavedGeoJsonRows) {
        await this.importRowData({data, db, c}, hasSavedGeoJsonRows);
      } else if (format === DATASET_FORMATS.geojson) {
        importDetails = await this.importGeoJsonData({data, db, c});
      } else if (format === DATASET_FORMATS.arrow) {
        importDetails = await this.importArrowData({data, db, c});
      } else {
        console.error('Unrecognized format', format);
      }

      // A table that Kepler did not fill can have any rows.
      this.sqlTable.entry.tableId = data.duckdbTableName
        ? undefined
        : await getSqlTableId(c, tableName);

      let fields: Field[] = [];
      let cols: arrow.Vector[] = [];

      try {
        const {geoarrowMetadata = {}, useNewFields = false} = importDetails || {};

        const duckDbColumns = await getDuckDBColumnTypes(c, tableName);
        const tableDuckDBTypes = getDuckDBColumnTypesMap(duckDbColumns);
        const adjustedQuery = castDuckDBTypesForKepler(tableName, duckDbColumns);
        const arrowResult = await c.query(adjustedQuery);
        setGeoArrowWKBExtension(arrowResult, duckDbColumns);

        // TODO if format is an arrow table then just use the original one, instead of the new table from the query?

        restoreGeoarrowMetadata(arrowResult, geoarrowMetadata);

        const compactedResult = compactArrowTable(arrowResult);

        fields = useNewFields
          ? arrowSchemaToFields(compactedResult, tableDuckDBTypes)
          : data.fields ?? arrowSchemaToFields(compactedResult, tableDuckDBTypes);
        if (hasSavedGeoJsonRows && !data.duckdbTableName) {
          fields = fields.map((field, index) =>
            field.type === ALL_FIELD_TYPES.geojson && tableDuckDBTypes[field.name] === 'GEOMETRY'
              ? {
                  ...field,
                  type: ALL_FIELD_TYPES.geoarrow,
                  analyzerType: 'GEOMETRY',
                  duckDBColumnType: tableDuckDBTypes[field.name],
                  metadata: compactedResult.schema.fields[index].metadata
                }
              : field
          );
        }
        fields = withDuckDBSourceTypes(fields, duckDbColumns);
        cols = [...Array(compactedResult.numCols).keys()]
          .map(i => compactedResult.getChildAt(i))
          .filter(col => col) as arrow.Vector[];
      } catch (error) {
        console.error('DuckDB table: createTableAndGetArrow', error);
        throw error;
      }

      return {fields, cols};
    } catch (error) {
      // The dataset is not added to the map, so nothing else would free its table.
      if (c && isNewTable && this.sqlTable) await unlinkSqlTable(c, this.sqlTable);
      throw error;
    } finally {
      try {
        await c?.close();
      } finally {
        unlock();
      }
    }
  }

  async importData({data}: {data: ProcessorResult}): Promise<void> {
    if (NON_TABULAR_DATASET_TYPES.has(this.type)) {
      super.importData({data: {...data, rows: []}});
      return;
    }

    const {fields, cols} = await this.createTableAndGetArrow(data);

    super.importData({data: {fields, cols, rows: []}});
  }

  async update(data) {
    if (NON_TABULAR_DATASET_TYPES.has(this.type)) {
      super.importData({data});
      return this;
    }

    const {cols} = await this.createTableAndGetArrow(data);

    return super.update({cols, rows: [], fields: []});
  }

  /** Drop the dataset's SQL table, unless another dataset uses it. */
  async dispose(): Promise<void> {
    if (this.sqlTable) await releaseSqlTable(this.sqlTable);
  }

  async calculateColumn(
    name: string,
    expression: string,
    apply: (data: ProtoDataset['data']) => void
  ): Promise<void> {
    const db = getApplicationConfig().database;
    if (!db) throw new Error('The database is not configured properly.');
    await calculateColumnWithDuckDb({
      db,
      dataset: this,
      name,
      expression,
      alias: this.sqlTable?.entry.name ?? this.label,
      sqlTable: this.sqlTable,
      apply
    });
  }

  /**
   * DuckDB's Arrow view is a query snapshot. Mutating it without SQL INSERT
   * would desync the WASM table, so row edits stay a warned no-op.
   */
  appendRows(_rows: any[][]): boolean {
    warnDuckDbRowEdits('appendRows');
    return false;
  }

  upsertRows(_rows: any[][], _keyField: string): boolean {
    warnDuckDbRowEdits('upsertRows');
    return false;
  }

  updateCells(_cells: CellUpdate[]): boolean {
    warnDuckDbRowEdits('updateCells');
    return false;
  }

  canUpdateColumn(_fieldName: string): boolean {
    return false;
  }

  removeRows(_indexes: number[]): boolean {
    warnDuckDbRowEdits('removeRows');
    return false;
  }

  static getFileProcessor = function (data: any, inputFormat?: string) {
    let processor;
    let format;
    const geojsonData = getGeoJsonFromLoaderResult(data);
    if (inputFormat === DATASET_FORMATS.arrow || isArrowData(data)) {
      format = DATASET_FORMATS.arrow;
      processor = processArrowBatches;
    } else if (inputFormat === DATASET_FORMATS.keplergl || isKeplerGlMap(data)) {
      format = DATASET_FORMATS.keplergl;
      processor = processKeplerglJSONforDuckDb;
    } else if (inputFormat === DATASET_FORMATS.geojson || geojsonData) {
      format = DATASET_FORMATS.geojson;
      processor = (raw: unknown) => processGeojson(getGeoJsonFromLoaderResult(raw) ?? raw);
    } else if (inputFormat === DATASET_FORMATS.row || isRowObject(data)) {
      // csv file goes here
      format = DATASET_FORMATS.row;
      processor = processCsvRowObject; // directly import json object into duckdb-wasm
    } else if (
      data &&
      typeof data === 'object' &&
      (data.shape === 'object-row-table' || data.shape === 'row-table') &&
      Array.isArray(data.data)
    ) {
      format = DATASET_FORMATS.row;
      processor = () => processCsvRowObject(data.data);
    }
    return {processor, format};
  };

  static getInputDataValidator = function () {
    // In DuckDB mode data is validated later during import.
    return d => d;
  };
}

/**
 * Native GeoArrow encodings, in the order they are guessed from the column type.
 * MultiPoint has the same structure as LineString, and MultiLineString as Polygon,
 * so those two are only recognized by their saved extension name.
 */
const NATIVE_GEOARROW_TYPES: [string, (type: arrow.DataType) => boolean][] = [
  [GEOARROW_EXTENSIONS.POINT, isGeoArrowPoint],
  [GEOARROW_EXTENSIONS.LINESTRING, isGeoArrowLineString],
  [GEOARROW_EXTENSIONS.POLYGON, isGeoArrowPolygon],
  [GEOARROW_EXTENSIONS.MULTIPOINT, isGeoArrowMultiPoint],
  [GEOARROW_EXTENSIONS.MULTILINESTRING, isGeoArrowMultiLineString],
  [GEOARROW_EXTENSIONS.MULTIPOLYGON, isGeoArrowMultiPolygon]
];

/**
 * Try to restore geoarrow metadata lost during DuckDb ingestion.
 * A saved extension name is used when it fits the column type. Otherwise the type is guessed
 * from the structure, which reads MultiPoint as LineString and MultiLineString as Polygon.
 * @param arrowTable Arrow table to update.
 * @param geoarrowMetadata A map of field names to their saved or suggested geoarrow extension names.
 */
export const restoreGeoarrowMetadata = (
  arrowTable: arrow.Table,
  geoarrowMetadata: Record<string, string>
) => {
  arrowTable.schema.fields.forEach(f => {
    const savedExtension = geoarrowMetadata[f.name];

    if (arrow.DataType.isBinary(f.type)) {
      const isNative = NATIVE_GEOARROW_TYPES.some(([name]) => name === savedExtension);
      if (savedExtension && !isNative) {
        f.metadata.set(GEOARROW_METADATA_KEY, savedExtension);
      }
      return;
    }

    const matches = NATIVE_GEOARROW_TYPES.filter(([, isType]) => isType(f.type)).map(
      ([name]) => name
    );
    const extension = matches.includes(savedExtension) ? savedExtension : matches[0];
    if (extension) {
      f.metadata.set(GEOARROW_METADATA_KEY, extension);
    }
  });
};
