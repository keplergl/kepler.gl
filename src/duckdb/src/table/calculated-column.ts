// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import Console from 'global/console';

import {generateHashId} from '@kepler.gl/common-utils';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {arrowSchemaToFields} from '@kepler.gl/processors';
import {ColumnEditDataset, projectDatasetColumns} from '@kepler.gl/table';
import {Field, ProtoDataset} from '@kepler.gl/types';
import {compactArrowTable, DatabaseAdapter, DatabaseConnection} from '@kepler.gl/utils';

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
import {lockSqlTables} from './duckdb-table-registry';

/** Types that castDuckDBTypesForKepler turns into DOUBLE when a table is added to the map. */
const NUMERIC_TYPE_STORED_AS_DOUBLE = /^(?:U?BIGINT|U?HUGEINT|DECIMAL.*)$/;
const NESTED_TYPE = /^(?:STRUCT|MAP|UNION)\(|\]$/;

/** A field that remembers the type its values had in DuckDB. */
type DuckDBField = Field & {duckDBSourceType?: string};

const NOT_A_SINGLE_VALUE = 'The expression must return a single value, not a list or a structure.';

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
  /** A table created by Kepler for this dataset. It receives the new column too. */
  sqlTableName?: string;
};

/**
 * Remember the DuckDB type of large integers and decimals on their fields. The map stores
 * them as DOUBLE, so the type can't be read back from the values.
 */
export function withDuckDBSourceTypes(fields: Field[], columns: DuckDBColumnDesc[]): Field[] {
  const types = getDuckDBColumnTypesMap(
    columns.filter(({type}) => NUMERIC_TYPE_STORED_AS_DOUBLE.test(type))
  );
  if (!Object.keys(types).length) return fields;
  return fields.map(
    (field): DuckDBField =>
      types[field.name] ? {...field, duckDBSourceType: types[field.name]} : field
  );
}

/**
 * Columns whose name appears in the expression. This can include a column that is not used,
 * for example when its name is part of a longer one, but never misses a used one.
 */
function findMentionedColumns(fields: Field[], expression: string): number[] {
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

/** Read a map column with the DuckDB type it had before it was prepared for the map. */
function selectMapColumn(field: Field, vector: arrow.Vector): string {
  const column = quoteColumnName(field.name);
  const {duckDBSourceType} = field as DuckDBField;
  if (field.type === ALL_FIELD_TYPES.geoarrow && arrow.DataType.isBinary(vector.type)) {
    return `ST_GeomFromWKB(${column}) AS ${column}`;
  }
  // Without the cast, an integer such as 42 turns into the text "42.0".
  if (duckDBSourceType && arrow.DataType.isFloat(vector.type)) {
    return `CAST(${column} AS ${duckDBSourceType}) AS ${column}`;
  }
  return column;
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

/** Add the calculated values to the dataset's own SQL table, so that SQL queries can use them. */
async function addColumnToSqlTable(
  c: DatabaseConnection,
  sqlTableName: string,
  resultTable: string,
  {name, type}: DuckDBColumnDesc,
  rowCount: number
): Promise<void> {
  const table = quoteTableName(sqlTableName);
  const column = quoteColumnName(name);
  try {
    const stats = await c.query(
      `SELECT count(*)::INTEGER AS total, max(rowid)::INTEGER AS last FROM ${table}`
    );
    // Rows are matched by position. Skip a table that was changed in the SQL editor.
    if (stats.getChild('total')?.get(0) !== rowCount) return;
    if (stats.getChild('last')?.get(0) !== rowCount - 1) return;

    await c.query('BEGIN TRANSACTION');
    try {
      // The SQL table keeps the old name of a column that was renamed or deleted on the map.
      // Move that column aside, because it can hold the only copy of its values in SQL.
      const names = new Set(
        (await getDuckDBColumnTypes(c, sqlTableName)).map(existing => existing.name.toLowerCase())
      );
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
         WHERE ${table}.rowid = result.rowid`
      );
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    }
  } catch (error) {
    // The map gets its column anyway.
    Console.warn(`Calculated column "${name}" was not added to the SQL table`, error);
  }
}

/**
 * Calculate a column with a DuckDB SQL expression.
 *
 * The expression runs on the columns the map holds now rather than on the dataset's SQL table,
 * because that table does not follow columns renamed, converted or deleted on the map.
 * @returns A payload for the `updateDataset` action, with all existing columns and the new one.
 */
export async function calculateColumnWithDuckDb({
  db,
  dataset,
  name: rawName,
  expression,
  alias,
  sqlTableName
}: CalculatedColumnProps): Promise<ProtoDataset['data']> {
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
  const vectors = existing.cols as arrow.Vector[] | undefined;
  if (!vectors) throw new Error('The dataset has no rows to calculate a column for.');
  const rowCount = dataset.dataContainer.numRows();

  const mentioned = findMentionedColumns(dataset.fields, expression);
  const sourceColumns = mentioned.map(index =>
    selectMapColumn(dataset.fields[index], vectors[index])
  );

  const id = generateHashId(8);
  const sourceTable = `kepler_calculated_source_${id}`;
  const rowColumn = `kepler_calculated_row_${id}`;
  const sourceData = new arrow.Table({
    [rowColumn]: arrow.makeVector(Int32Array.from({length: rowCount}, (_, row) => row)),
    ...Object.fromEntries(mentioned.map(index => [dataset.fields[index].name, vectors[index]]))
  });
  const resultTable = `kepler_calculated_result_${id}`;

  const unlock = await lockSqlTables(db);
  let c: DatabaseConnection | undefined;
  try {
    c = await db.connect();
    if (sourceColumns.some(column => column.startsWith('ST_'))) {
      await c.query('INSTALL spatial; LOAD spatial;');
    }
    await c.insertArrowTable(sourceData, {name: sourceTable});

    // Window functions change the row order, so sort the values back. The line breaks keep
    // a trailing comment in the expression from hiding the rest of the query.
    const select = `SELECT (\n${expression}\n) AS ${quoteColumnName(name)}
      FROM (SELECT ${rowColumn}, ${sourceColumns.join(', ')} FROM ${sourceTable})
        AS ${quoteColumnName(alias)}
      ORDER BY ${rowColumn}`;
    // query() accepts a single SELECT, so an expression can't smuggle in other statements.
    await c.query(
      `CREATE TEMP TABLE ${resultTable} AS FROM query('${select.replace(/'/g, "''")}')`
    );

    const columns = await getDuckDBColumnTypes(c, resultTable);
    if (columns.length !== 1 || NESTED_TYPE.test(columns[0].type)) {
      throw new Error(NOT_A_SINGLE_VALUE);
    }
    if (columns[0].type === 'INTERVAL') {
      throw new Error(
        "The map can't show intervals. Return a number instead, for example date_diff('minute', start_time, end_time)."
      );
    }
    const result = await c.query(
      `${castDuckDBTypesForKepler(resultTable, columns)} ORDER BY rowid`
    );
    if (result.numRows !== rowCount) {
      throw new Error(
        `The expression must return one value per row, but it returned ${result.numRows} values for ${rowCount} rows.`
      );
    }
    setGeoArrowWKBExtension(result, columns);
    const compacted = compactArrowTable(result);
    const [field] = arrowSchemaToFields(compacted, getDuckDBColumnTypesMap(columns));

    if (sqlTableName && !dataset.fields.some(({name}) => name.toLowerCase() === ROW_ID)) {
      await addColumnToSqlTable(c, sqlTableName, resultTable, columns[0], rowCount);
    }

    return {
      ...existing,
      fields: [...existing.fields, ...withDuckDBSourceTypes([field], columns)],
      cols: [...vectors, compacted.getChildAt(0) as arrow.Vector]
    };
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
