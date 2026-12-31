// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import Console from 'global/console';

import {generateHashId} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {arrowSchemaToFields} from '@kepler.gl/processors';
import {ColumnEditDataset, getFieldValueAccessor, projectDatasetColumns} from '@kepler.gl/table';
import {Field, ProtoDataset} from '@kepler.gl/types';
import {
  compactArrowTable,
  createDataContainer,
  DataForm,
  DatabaseAdapter,
  DatabaseConnection,
  timeToUnixMilli
} from '@kepler.gl/utils';

import {
  castDuckDBTypesForKepler,
  dropTableIfExists,
  DuckDBColumnDesc,
  getDuckDBColumnTypes,
  getDuckDBColumnTypesMap,
  quoteColumnName,
  quoteTableName,
  setGeoArrowWKBExtension
} from './duckdb-table-utils';
import {getSqlTableId, lockSqlTables, SqlTable} from './duckdb-table-registry';

/** Types that castDuckDBTypesForKepler turns into DOUBLE when a table is added to the map. */
const NUMERIC_TYPE_STORED_AS_DOUBLE = /^(?:U?BIGINT|U?HUGEINT|DECIMAL.*)$/;
const TEMPORAL_TYPE = /^(?:TIMESTAMP|DATE|TIME)/;
const NESTED_TYPE = /^(?:STRUCT|MAP|UNION)\(|\]$/;

/**
 * A field that remembers the type its values had in DuckDB, and the map type it had then.
 * The DuckDB type no longer applies once the column is changed to another type on the map.
 */
type DuckDBField = Field & {duckDBSource?: {type: string; fieldType: string}};

const NOT_ONE_VALUE_PER_ROW = 'The expression must return exactly one value per row.';
const NOT_A_SINGLE_VALUE = 'The expression must return a single value, not a list or a structure.';

const LOAD_SPATIAL = 'INSTALL spatial; LOAD spatial;';
/** DuckDB's error for a function or type of an extension that is not loaded yet. */
const NEEDS_SPATIAL = /exists in the spatial extension/i;

/** DuckDB's built-in row position. A column with this name hides it. */
const ROW_ID = 'rowid';

type CalculatedColumnProps = {
  db: DatabaseAdapter;
  dataset: ColumnEditDataset;
  name: string;
  /** A DuckDB SQL expression that returns one value per row. */
  expression: string;
  /** Name that subqueries in the expression can use to refer to the current row. */
  alias: string;
  /** The dataset's own SQL table. It receives the new column too if Kepler created it. */
  sqlTable?: SqlTable;
  /**
   * Adds the column to the map. It gets a payload for the `updateDataset` action, with all
   * existing columns and the new one, and throws if the map can't use it anymore.
   */
  apply: (data: ProtoDataset['data']) => void;
};

/**
 * Remember DuckDB types that can't be read back from the map: large integers and decimals,
 * which it stores as DOUBLE, and text or numbers that it recognized as timestamps.
 */
export function withDuckDBSourceTypes(fields: Field[], columns: DuckDBColumnDesc[]): Field[] {
  const types = new Map(columns.map(({name, type}) => [name, type]));
  const isLost = ({name, type: fieldType}: Field) => {
    const type = types.get(name);
    return (
      type !== undefined &&
      (NUMERIC_TYPE_STORED_AS_DOUBLE.test(type) ||
        (fieldType === ALL_FIELD_TYPES.timestamp && !TEMPORAL_TYPE.test(type)))
    );
  };
  if (!fields.some(isLost)) return fields;
  return fields.map(
    (field): DuckDBField =>
      isLost(field)
        ? {...field, duckDBSource: {type: types.get(field.name) as string, fieldType: field.type}}
        : field
  );
}

/** The DuckDB type of a column, unless its type was changed on the map. */
function getDuckDBSourceType(field: Field): string | undefined {
  const {duckDBSource} = field as DuckDBField;
  return duckDBSource?.fieldType === field.type ? duckDBSource.type : undefined;
}

/**
 * Whether the expression can use columns without naming them: with COLUMNS(...), with a star
 * such as in struct_pack(*), or with the table itself as a value, such as in to_json(cities).
 */
function canUseUnnamedColumns(expression: string, alias: string): boolean {
  const table = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (
    /\bcolumns\b|[(,./]\s*\*/i.test(expression) ||
    new RegExp(`(^|\\W)${table}"?(?!["\\w]|\\s*\\.)`, 'i').test(expression)
  );
}

/**
 * Columns the expression can use. This can include a column that is not used, for example
 * when its name is part of a longer one, but never misses a used one.
 */
function findUsedColumns(fields: Field[], expression: string, alias: string): number[] {
  if (canUseUnnamedColumns(expression, alias)) return fields.map((_, index) => index);
  const text = expression.toLowerCase();
  const indexes = fields.flatMap(({name}, index) => {
    const lowerCaseName = name.toLowerCase();
    return text.includes(lowerCaseName) || text.includes(lowerCaseName.replace(/"/g, '""'))
      ? [index]
      : [];
  });
  // Constants and functions such as random() still need the rows of the table.
  return indexes.length ? indexes : [0];
}

/** DuckDB can't tell column names apart by letter case, so it would read the wrong column. */
function assertDistinctNames(fields: Field[]) {
  const names = new Map<string, string>();
  for (const {name} of fields) {
    const other = names.get(name.toLowerCase());
    if (other !== undefined) {
      throw new Error(
        `Columns "${other}" and "${name}" differ only in letter case. Rename one of them to use it in an expression.`
      );
    }
    names.set(name.toLowerCase(), name);
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number';

/** Read a column of a dataset that holds rows, for example after the map.add-column command. */
function rowsToVector(field: Field, values: unknown[]): arrow.Vector {
  const isEmpty = (value: unknown) => value === null || value === undefined;
  // A number that was only recognized as a timestamp keeps its SQL type.
  const isNumericTimestamp =
    field.type === ALL_FIELD_TYPES.timestamp &&
    values.every(value => isEmpty(value) || isNumber(value));
  switch (isNumericTimestamp ? ALL_FIELD_TYPES.real : field.type) {
    case ALL_FIELD_TYPES.integer:
    case ALL_FIELD_TYPES.real:
      return arrow.vectorFromArray(
        values.map(value => (isEmpty(value) || value === '' ? null : Number(value))),
        new arrow.Float64()
      );
    case ALL_FIELD_TYPES.boolean:
      return arrow.vectorFromArray(
        values.map(value => (isEmpty(value) ? null : /^(?:true|1)$/i.test(String(value)))),
        new arrow.Bool()
      );
    case ALL_FIELD_TYPES.date:
      return arrow.vectorFromArray(
        toTimes(values, field.format || 'YYYY-MM-DD').map(time =>
          time === null ? null : new Date(time)
        ),
        new arrow.DateDay()
      );
    case ALL_FIELD_TYPES.geoarrow:
      if (values.every(value => isEmpty(value) || value instanceof Uint8Array)) {
        return arrow.vectorFromArray(values as (Uint8Array | null)[], new arrow.Binary());
      }
  }
  return arrow.vectorFromArray(
    values.map(value => {
      if (isEmpty(value)) return null;
      return typeof value === 'object'
        ? JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? Number(item) : item))
        : String(value);
    }),
    new arrow.Utf8()
  );
}

function toTimes(values: unknown[], format: string): (number | null)[] {
  return values.map(value => {
    const time = timeToUnixMilli(value as string | number | Date, format);
    // Arrow stores whole milliseconds.
    return Number.isFinite(time) ? Math.round(time as number) : null;
  });
}

/** Get the values of a map column in a form that DuckDB can read. */
function toDuckDBVector(dataset: ColumnEditDataset, index: number, vector?: arrow.Vector) {
  const field = dataset.fields[index];
  const sourceType = getDuckDBSourceType(field);
  const {isTimestamp, isDate, isTime} = arrow.DataType;
  if (
    vector &&
    (field.type !== ALL_FIELD_TYPES.timestamp ||
      sourceType ||
      [isTimestamp, isDate, isTime].some(isType => isType(vector.type)))
  ) {
    return vector;
  }

  const values = Array.from({length: dataset.dataContainer.numRows()}, (_, row) =>
    dataset.dataContainer.valueAt(row, index)
  );
  // A column changed to a timestamp on the map still holds text or numbers. In rows, text that
  // was recognized as a timestamp can also have been replaced with milliseconds.
  const isConverted = !sourceType || (sourceType === 'VARCHAR' && values.some(isNumber));
  return field.type === ALL_FIELD_TYPES.timestamp && isConverted
    ? arrow.vectorFromArray(toTimes(values, field.format), new arrow.TimestampMillisecond())
    : rowsToVector(field, values);
}

/**
 * The map keeps many numbers as DOUBLE. Without a cast, an integer such as 42 turns into the
 * text "42.0", and `//` does not round.
 */
function getExactNumberType(field: Field, vector: arrow.Vector): string | undefined {
  if (!arrow.DataType.isFloat(vector.type)) return undefined;
  return (
    getDuckDBSourceType(field) ?? (field.type === ALL_FIELD_TYPES.integer ? 'BIGINT' : undefined)
  );
}

/** Read a map column with the DuckDB type it had before it was prepared for the map. */
async function selectMapColumn(
  c: DatabaseConnection,
  sourceTable: string,
  field: Field,
  vector: arrow.Vector
): Promise<string> {
  const column = quoteColumnName(field.name);
  if (field.type === ALL_FIELD_TYPES.geoarrow && arrow.DataType.isBinary(vector.type)) {
    return `ST_GeomFromWKB(${column}) AS ${column}`;
  }
  const type = getExactNumberType(field, vector);
  if (!type) return column;
  // The data can have changed since the type was detected, so never round a value to fit it.
  const check = await c.query(
    `SELECT bool_and(TRY_CAST(${column} AS ${type})::DOUBLE IS NOT DISTINCT FROM ${column}::DOUBLE)
       AS exact FROM ${sourceTable}`
  );
  return check.getChild('exact')?.get(0) ? `CAST(${column} AS ${type}) AS ${column}` : column;
}

function toReadableError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/must appear in the GROUP BY clause/i.test(message)) {
    return new Error(
      'The expression must return one value per row. To use an aggregate, add a window, for example AVG(price) OVER ().'
    );
  }
  if (/from an unnamed struct/i.test(message)) return new Error(NOT_A_SINGLE_VALUE);
  // Leave out the generated query that DuckDB quotes after its message.
  return new Error(message.split(/\n+LINE \d+:/)[0]);
}

/**
 * Add the calculated values to the dataset's own SQL table, so that SQL queries can use them.
 * Rows are matched by position, so a table that was changed in the SQL editor is skipped.
 */
async function addColumnToSqlTable(
  c: DatabaseConnection,
  {entry}: SqlTable,
  resultTable: string,
  rowColumn: string,
  {name, type}: DuckDBColumnDesc,
  rowCount: number
): Promise<void> {
  // Leave tables that Kepler did not create, such as SQL query results, as they are.
  if (entry.label === undefined) return;
  const table = quoteTableName(entry.name);
  const column = quoteColumnName(name);
  try {
    // A table that was replaced has another id, even if it has the same rows in another order.
    const tableId = await getSqlTableId(c, entry.name);
    if (tableId === undefined || tableId !== entry.tableId) return;

    const names = new Set(
      (await getDuckDBColumnTypes(c, entry.name)).map(existing => existing.name.toLowerCase())
    );
    if (names.has(ROW_ID)) return;

    // Deleted and inserted rows leave gaps in the positions.
    const stats = await c.query(
      `SELECT count(*)::INTEGER AS total, max(rowid)::INTEGER AS last FROM ${table}`
    );
    if (stats.getChild('total')?.get(0) !== rowCount) return;
    if (stats.getChild('last')?.get(0) !== rowCount - 1) return;

    await c.query('BEGIN TRANSACTION');
    try {
      // The SQL table keeps the old name of a column that was renamed or deleted on the map.
      // Move that column aside, because it can hold the only copy of its values in SQL.
      if (names.has(name.toLowerCase())) {
        let suffix = 1;
        while (names.has(`${name}_${suffix}`.toLowerCase())) suffix++;
        await c.query(
          `ALTER TABLE ${table} RENAME COLUMN ${column} TO ${quoteColumnName(`${name}_${suffix}`)}`
        );
      }
      await c.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      await c.query(
        `UPDATE ${table} SET ${column} = result.${column} FROM ${resultTable} AS result
         WHERE ${table}.rowid = result.${rowColumn}`
      );
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    }
    // Changing the columns gives the table a new id.
    entry.tableId = await getSqlTableId(c, entry.name);
  } catch (error) {
    // The map has its column anyway.
    Console.warn(`Calculated column "${name}" was not added to the SQL table`, error);
  }
}

/** Add a column to a dataset that holds rows. */
function addToRows(rows: unknown[][], field: Field, vector: arrow.Vector): unknown[][] {
  const container = createDataContainer([vector], {
    fields: [field],
    inputDataFormat: DataForm.COLS_ARRAY
  });
  // Rows can't tell the unit of an Arrow time, so store it as milliseconds. Other values stay
  // as they are, because the map reads them in the format of the field.
  const getValue = arrow.DataType.isTime(vector.type)
    ? getFieldValueAccessor(field, 0, container)
    : ({index}: {index: number}) => container.valueAt(index, 0);
  return rows.map((row, index) => [...row, getValue({index})]);
}

/**
 * Calculate a column with a DuckDB SQL expression.
 *
 * The expression runs on the columns the map holds now rather than on the dataset's SQL table,
 * because that table does not follow columns renamed, converted or deleted on the map.
 * The SQL table changes only after the map has accepted the column.
 */
export async function calculateColumnWithDuckDb({
  db,
  dataset,
  name: rawName,
  expression,
  alias,
  sqlTable,
  apply
}: CalculatedColumnProps): Promise<void> {
  const name = rawName.trim();
  if (!name) throw new Error('Enter a column name.');
  if (!expression.trim()) throw new Error('Enter a SQL expression.');
  // DuckDB column names are case-insensitive.
  if (dataset.fields.some(field => field.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`Column "${name}" already exists.`);
  }
  if (name.toLowerCase() === ROW_ID) {
    throw new Error(`"${name}" is reserved by DuckDB. Choose another column name.`);
  }

  const existing = projectDatasetColumns(
    dataset,
    dataset.fields.map((field, sourceIndex) => ({sourceIndex, name: field.name}))
  );
  // Undefined for a dataset that holds rows instead of Arrow columns.
  const vectors = existing.cols as arrow.Vector[] | undefined;
  const rowCount = dataset.dataContainer.numRows();
  if (!rowCount) throw new Error('The dataset has no rows to calculate a column for.');

  const used = findUsedColumns(dataset.fields, expression, alias);
  const usedFields = used.map(index => dataset.fields[index]);
  assertDistinctNames(usedFields);
  const usedVectors = used.map(index => toDuckDBVector(dataset, index, vectors?.[index]));

  const id = generateHashId(8);
  const sourceTable = `kepler_calculated_source_${id}`;
  const rowColumn = `kepler_calculated_row_${id}`;
  const sourceData = new arrow.Table({
    [rowColumn]: arrow.makeVector(Int32Array.from({length: rowCount}, (_, row) => row)),
    ...Object.fromEntries(usedFields.map((field, i) => [field.name, usedVectors[i]]))
  });
  const inputTable = `kepler_calculated_input_${id}`;
  const resultTable = `kepler_calculated_result_${id}`;

  const unlock = await lockSqlTables(db);
  let c: DatabaseConnection | undefined;
  try {
    c = await db.connect();
    await c.insertArrowTable(sourceData, {name: sourceTable});
    const sourceColumns: string[] = [];
    for (const [i, field] of usedFields.entries()) {
      sourceColumns.push(await selectMapColumn(c, sourceTable, field, usedVectors[i]));
    }
    if (sourceColumns.some(column => column.startsWith('ST_'))) {
      await c.query(LOAD_SPATIAL);
    }

    const tableAlias = quoteColumnName(alias);
    let input = inputTable;
    // DuckDB's own row position stays out of COLUMNS(*) and other uses of all columns.
    let row = `${tableAlias}.${ROW_ID}`;
    if (usedFields.some(field => field.name.toLowerCase() === ROW_ID)) {
      if (canUseUnnamedColumns(expression, alias)) {
        throw new Error(`Rename the column "${ROW_ID}" to use all columns in an expression.`);
      }
      input = `(SELECT ${rowColumn}, ${sourceColumns.join(', ')} FROM ${sourceTable})`;
      row = rowColumn;
    } else {
      await c.query(
        `CREATE TEMP TABLE ${inputTable} AS
         SELECT ${sourceColumns.join(', ')} FROM ${sourceTable} ORDER BY ${rowColumn}`
      );
    }

    // Window functions change the row order, so keep the row of each value. The line breaks
    // keep a trailing comment in the expression from hiding the rest of the query.
    const select = `SELECT ${row} AS ${rowColumn}, (\n${expression}\n) AS ${quoteColumnName(name)}
      FROM ${input} AS ${tableAlias}`;
    // query() accepts a single SELECT, so an expression can't smuggle in other statements.
    const calculate = `CREATE TEMP TABLE ${resultTable} AS FROM query('${select.replace(
      /'/g,
      "''"
    )}')`;
    try {
      await c.query(calculate);
    } catch (error) {
      if (!NEEDS_SPATIAL.test(String(error))) throw error;
      await c.query(LOAD_SPATIAL);
      await c.query(calculate);
    }

    const columns = (await getDuckDBColumnTypes(c, resultTable)).filter(
      column => column.name !== rowColumn
    );
    if (columns.length !== 1 || NESTED_TYPE.test(columns[0].type)) {
      throw new Error(NOT_A_SINGLE_VALUE);
    }
    if (columns[0].type === 'INTERVAL') {
      throw new Error(
        "The map can't show intervals. Return a number instead, for example date_diff('minute', start_time, end_time)."
      );
    }
    // unnest() can return several values for one row and none for another.
    const stats = await c.query(
      `SELECT count(*)::INTEGER AS total, count(DISTINCT ${rowColumn})::INTEGER AS rows
       FROM ${resultTable}`
    );
    if (
      stats.getChild('total')?.get(0) !== rowCount ||
      stats.getChild('rows')?.get(0) !== rowCount
    ) {
      throw new Error(NOT_ONE_VALUE_PER_ROW);
    }
    const result = await c.query(
      `${castDuckDBTypesForKepler(resultTable, columns)} ORDER BY ${rowColumn}`
    );
    setGeoArrowWKBExtension(result, columns);
    const compacted = compactArrowTable(result);
    const [field] = arrowSchemaToFields(compacted, getDuckDBColumnTypesMap(columns));

    const vector = compacted.getChildAt(0) as arrow.Vector;
    apply({
      ...existing,
      fields: [...existing.fields, ...withDuckDBSourceTypes([field], columns)],
      ...(vectors ? {cols: [...vectors, vector]} : {rows: addToRows(existing.rows, field, vector)})
    });
    if (sqlTable) {
      await addColumnToSqlTable(c, sqlTable, resultTable, rowColumn, columns[0], rowCount);
    }
  } catch (error) {
    throw toReadableError(error);
  } finally {
    try {
      if (c) {
        await dropTableIfExists(c, sourceTable);
        await c.close();
      }
    } finally {
      unlock();
    }
  }
}
