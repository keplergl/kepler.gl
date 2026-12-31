/**
 * @jest-environment node
 */
// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import path from 'path';
import * as arrow from 'apache-arrow';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {
  buildChangeColumnTypeData,
  buildDeleteColumnData,
  buildRenameColumnData
} from '@kepler.gl/table';
import {DatabaseAdapter, getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';

import {KeplerGlDuckDbTable} from './duckdb-table';

const DIST = path.dirname(require.resolve('@duckdb/duckdb-wasm/dist/duckdb-eh.wasm'));

let database;
let defaultDatabase;

/** The DuckDB build that the browser runs, with its synchronous Node.js bindings. */
async function createDatabase() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const duckdb = require('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs');
  const bundle = name => ({mainModule: path.join(DIST, `duckdb-${name}.wasm`), mainWorker: ''});
  const db = await duckdb.createDuckDB(
    {mvp: bundle('mvp'), eh: bundle('eh')},
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME
  );
  await db.instantiate(() => undefined);
  db.open({});
  return db;
}

const adapter = {
  connect: async () => {
    const connection = database.connect();
    return {
      query: async sql => connection.query(sql),
      insertArrowTable: async (table, options) => connection.insertArrowTable(table, options),
      close: async () => connection.close()
    };
  }
} as unknown as DatabaseAdapter;

function runSql(sql: string): Record<string, unknown>[] {
  const connection = database.connect();
  try {
    return connection
      .query(sql)
      .toArray()
      .map(row => row.toJSON());
  } finally {
    connection.close();
  }
}

/** Load a dataset from the result of a query. */
async function createTable(sql: string, label = 'cities'): Promise<KeplerGlDuckDbTable> {
  runSql(`CREATE OR REPLACE TABLE imported AS ${sql}`);
  const table = new KeplerGlDuckDbTable({
    info: {id: `${label}-id`, label, type: ''},
    color: [0, 0, 0]
  });
  // The spatial extension that Arrow imports load has to be downloaded, so skip that part.
  table.importRowData = async () => {
    runSql(`CREATE TABLE "${label}" AS FROM imported`);
  };
  const columns = runSql(`PRAGMA table_info('imported')`);
  await table.importData({
    data: {
      fields: columns.map(({name, type}) => ({
        name,
        type: String(type).startsWith('VARCHAR') ? 'string' : 'real'
      })),
      rows: [{}]
    } as never
  });
  return table;
}

async function addColumn(table: KeplerGlDuckDbTable, name: string, expression: string) {
  await table.calculateColumn(name, expression, data => table.updateSchema(data));
}

function valuesOf(table: KeplerGlDuckDbTable, name: string) {
  const {fieldIdx} = table.fields.find(field => field.name === name) as {fieldIdx: number};
  return Array.from({length: table.dataContainer.numRows()}, (_, row) =>
    table.dataContainer.valueAt(row, fieldIdx)
  );
}

const CITIES = `SELECT * FROM (VALUES
  ('Oslo', 'north', 10), ('Rome', 'south', 20), ('Bergen', 'north', 30),
  ('Bari', 'south', 40), ('Turku', 'north', 50), ('Naples', 'south', 60)
) t(name, region, pop)`;

beforeAll(async () => {
  database = await createDatabase();
  defaultDatabase = getApplicationConfig().database;
  initApplicationConfig({database: adapter});
}, 60000);

afterAll(() => {
  initApplicationConfig({database: defaultDatabase});
});

afterEach(() => {
  const tables = runSql('SHOW TABLES').map(({name}) => String(name));
  // Every calculation cleans up after itself, including failed ones.
  expect(tables.filter(name => name.startsWith('kepler_calculated'))).toEqual([]);
});

describe('KeplerGlDuckDbTable.calculateColumn', () => {
  let table: KeplerGlDuckDbTable;

  beforeEach(async () => {
    table = await createTable(CITIES);
  });

  afterEach(() => table.dispose());

  test('adds a typed column and keeps the existing ones', async () => {
    await addColumn(table, ' double pop ', 'pop * 2 -- people');

    expect(table.fields.map(field => field.name)).toEqual(['name', 'region', 'pop', 'double pop']);
    expect(table.fields[3].type).toBe(ALL_FIELD_TYPES.integer);
    expect(valuesOf(table, 'double pop')).toEqual([20, 40, 60, 80, 100, 120]);
    expect(valuesOf(table, 'name')).toEqual(['Oslo', 'Rome', 'Bergen', 'Bari', 'Turku', 'Naples']);
  });

  test('keeps window function results on their own rows', async () => {
    await addColumn(table, 'mean', 'avg(pop) OVER (PARTITION BY region)');
    await addColumn(table, 'rank', 'row_number() OVER (ORDER BY pop DESC)');

    expect(valuesOf(table, 'mean')).toEqual([30, 40, 30, 40, 30, 40]);
    expect(valuesOf(table, 'rank')).toEqual([6, 5, 4, 3, 2, 1]);
  });

  test('uses columns as they are on the map after a rename, a type change and a delete', async () => {
    const renamed = buildRenameColumnData(table, 'pop', 'people');
    table.updateSchema(renamed!.data);
    const converted = buildChangeColumnTypeData(table, 'people', ALL_FIELD_TYPES.string);
    table.updateSchema(converted!.payload!.data);
    table.updateSchema(buildDeleteColumnData(table, 'region')!.data);

    await addColumn(table, 'text', "name || ':' || people");
    expect(valuesOf(table, 'text').slice(0, 2)).toEqual(['Oslo:10', 'Rome:20']);
    await expect(addColumn(table, 'gone', 'upper(region)')).rejects.toThrow('region');

    // The name is free again, although the SQL table still has the deleted column.
    await addColumn(table, 'region', 'length(name)');
    expect(valuesOf(table, 'region')).toEqual([4, 4, 6, 4, 5, 6]);
    expect(runSql('SELECT region FROM cities').map(row => Number(row.region))).toEqual([
      4, 4, 6, 4, 5, 6
    ]);
  });

  test('makes the column available to SQL queries and other calculated columns', async () => {
    await addColumn(table, 'mean', 'avg(pop) OVER (PARTITION BY region)');
    await addColumn(table, 'share', 'pop / (SELECT sum(mean) FROM cities)');

    expect(valuesOf(table, 'share')[0]).toBeCloseTo(10 / 210);
    expect(runSql('SELECT name, mean FROM cities').slice(0, 2)).toEqual([
      {name: 'Oslo', mean: 30},
      {name: 'Rome', mean: 40}
    ]);
  });

  test('keeps the SQL values of a renamed column when its old name is used again', async () => {
    await table.dispose();
    table = await createTable(`SELECT *, 0 AS pop_1 FROM (${CITIES})`);
    table.updateSchema(buildRenameColumnData(table, 'pop', 'people')!.data);
    await addColumn(table, 'pop', 'people + 1');

    expect(valuesOf(table, 'people')).toEqual([10, 20, 30, 40, 50, 60]);
    expect(valuesOf(table, 'pop')).toEqual([11, 21, 31, 41, 51, 61]);
    expect(runSql('SELECT * FROM cities')[0]).toEqual({
      name: 'Oslo',
      region: 'north',
      pop_1: 0,
      pop_2: 10,
      pop: 11
    });
  });

  test('looks values up in another dataset', async () => {
    const regions = await createTable(
      `SELECT * FROM (VALUES ('south', 'S'), ('north', 'N')) t(region, code)`,
      'regions'
    );
    await addColumn(table, 'code', 'SELECT r.code FROM regions r WHERE r.region = cities.region');
    expect(valuesOf(table, 'code')).toEqual(['N', 'S', 'N', 'S', 'N', 'S']);
    await regions.dispose();
  });

  test('does not change the SQL table when its rows no longer match the map', async () => {
    runSql(`DELETE FROM cities WHERE name = 'Rome'`);
    await addColumn(table, 'next', 'pop + 1');

    expect(valuesOf(table, 'next')).toEqual([11, 21, 31, 41, 51, 61]);
    expect(Object.keys(runSql('SELECT * FROM cities')[0])).toEqual(['name', 'region', 'pop']);
  });

  test('does not change a SQL table that was replaced with its rows in another order', async () => {
    runSql('CREATE OR REPLACE TABLE cities AS FROM cities ORDER BY pop DESC');
    await addColumn(table, 'next', 'pop + 1');

    expect(valuesOf(table, 'next')).toEqual([11, 21, 31, 41, 51, 61]);
    expect(runSql('SELECT * FROM cities')[0]).toEqual({name: 'Naples', region: 'south', pop: 60});
  });

  test('follows a SQL table that Kepler renamed', async () => {
    runSql(`CREATE OR REPLACE TABLE imported AS ${CITIES}`);
    const copy = new KeplerGlDuckDbTable({
      info: {id: 'copy-id', label: 'cities', type: ''},
      color: [0, 0, 0]
    });
    copy.importRowData = async () => {
      runSql('CREATE TABLE cities_1 AS FROM imported');
    };
    await copy.importData({data: {fields: table.fields, rows: [{}]} as never});
    // The label is free again, so the second dataset takes it over as its table name.
    await table.dispose();
    await addColumn(copy, 'next', 'cities.pop + 1');

    expect(runSql('SELECT next FROM cities').map(row => row.next)).toEqual([
      11, 21, 31, 41, 51, 61
    ]);
    await copy.dispose();
  });

  test('does not change the SQL table when the map rejects the column', async () => {
    const reject = () => {
      throw new Error('The dataset changed');
    };
    await expect(table.calculateColumn('next', 'pop + 1', reject)).rejects.toThrow(
      'The dataset changed'
    );
    expect(Object.keys(runSql('SELECT * FROM cities')[0])).toEqual(['name', 'region', 'pop']);
  });

  test('can use columns without naming them', async () => {
    await addColumn(table, 'next', "COLUMNS('^po.*') + 1");
    await addColumn(table, 'largest', 'greatest(*COLUMNS(* EXCLUDE (name, region)))');
    await addColumn(table, 'json', 'to_json(cities)');

    expect(valuesOf(table, 'next')).toEqual([11, 21, 31, 41, 51, 61]);
    expect(valuesOf(table, 'largest')).toEqual([11, 21, 31, 41, 51, 61]);
    expect(JSON.parse(String(valuesOf(table, 'json')[0]))).toEqual({
      name: 'Oslo',
      region: 'north',
      pop: 10,
      next: 11,
      largest: 11
    });
  });

  test.each([
    ['an empty expression', 'x', ' ', 'Enter a SQL expression'],
    ['an empty name', ' ', 'pop', 'Enter a column name'],
    ['a used name in another case', 'POP', 'pop', 'already exists'],
    ['an unknown column', 'x', 'missing + 1', 'missing'],
    ['an aggregate without a window', 'x', 'avg(pop)', 'OVER ()'],
    ['several values', 'x', 'name, pop', 'single value'],
    ['a list', 'x', '[pop, pop]', 'single value'],
    ['an interval', 'x', 'INTERVAL 1 DAY * pop', 'date_diff'],
    [
      'another set of rows',
      'x',
      '1) AS "x" FROM range(2) UNION ALL SELECT (pop',
      'table "cities" not found'
    ],
    [
      'two values for one row and none for another',
      'x',
      'unnest(CASE pop WHEN 10 THEN [1, 2] WHEN 20 THEN [] ELSE [3] END)',
      'exactly one value per row'
    ],
    ['several statements', 'x', '1); DROP TABLE cities; SELECT (1', 'single SELECT']
  ])('rejects %s', async (_case, name, expression, message) => {
    await expect(addColumn(table, name, expression)).rejects.toThrow(message);
    expect(runSql('SELECT * FROM cities')).toHaveLength(6);
  });
});

test('calculated columns read 64-bit integers and decimals with their DuckDB types', async () => {
  const table = await createTable(
    'SELECT 3000000001::BIGINT AS id, 1.50::DECIMAL(5, 2) AS price',
    'orders'
  );
  await addColumn(table, 'text', "id || '/' || price");
  await addColumn(table, 'next_id', 'id + 1');
  await addColumn(table, 'next_text', "next_id || ''");

  expect(valuesOf(table, 'text')).toEqual(['3000000001/1.50']);
  expect(valuesOf(table, 'next_id')).toEqual([3000000002]);
  expect(valuesOf(table, 'next_text')).toEqual(['3000000002']);
  await table.dispose();
});

test('calculated columns can be timestamps', async () => {
  const table = await createTable(
    "SELECT TIMESTAMP '2024-01-02 03:04:05' AS pickup UNION ALL SELECT NULL",
    'trips'
  );
  await addColumn(table, 'hour', "date_trunc('hour', pickup)");

  expect(table.fields[1].type).toBe(ALL_FIELD_TYPES.timestamp);
  expect(valuesOf(table, 'hour').map(Number)).toEqual([Date.UTC(2024, 0, 2, 3), 0]);
  await table.dispose();
});

test('calculated columns read columns that were changed to timestamps on the map', async () => {
  const table = await createTable(
    `SELECT * FROM (VALUES
      ('2024-01-02 03:04:05', 1704164645000::BIGINT), (NULL, NULL), ('2024-02-01 00:00:00', 1706745600000)
    ) t(started, ended)`,
    'trips'
  );
  for (const name of ['started', 'ended']) {
    const converted = buildChangeColumnTypeData(table, name, ALL_FIELD_TYPES.timestamp);
    table.updateSchema(converted!.payload!.data);
  }
  await addColumn(table, 'later', "started + INTERVAL '1 hour'");
  await addColumn(table, 'minutes', "date_diff('minute', started, ended)");
  await addColumn(table, 'month', 'month(ended)');

  expect(valuesOf(table, 'later')[0]).toBe(Date.UTC(2024, 0, 2, 4, 4, 5));
  expect(valuesOf(table, 'minutes')).toEqual([0, null, 0]);
  expect(valuesOf(table, 'month')).toEqual([1, null, 2]);
  await table.dispose();
});

test('calculated columns can use a column named like a built-in object property', async () => {
  const table = await createTable('SELECT 1::BIGINT AS id, 1.5::DOUBLE AS "constructor"', 'parts');
  await addColumn(table, 'next', '"constructor" + 1');
  expect(valuesOf(table, 'next')).toEqual([2.5]);
  await table.dispose();
});

test('calculated columns can use a dataset that has a column named rowid', async () => {
  const table = await createTable('SELECT 9 - range AS rowid FROM range(3)', 'numbers');
  await addColumn(table, 'position', 'row_number() OVER (ORDER BY rowid)');

  expect(valuesOf(table, 'position')).toEqual([3, 2, 1]);
  await expect(addColumn(table, 'x', 'greatest(*COLUMNS(*))')).rejects.toThrow('Rename the column');
  await expect(
    createTable('SELECT 1 AS a', 'other').then(t => addColumn(t, 'RowId', 'a'))
  ).rejects.toThrow('reserved');
  await table.dispose();
});

test('calculated columns need rows', async () => {
  const table = new KeplerGlDuckDbTable({info: {id: 'empty', label: 'empty'}, color: [0, 0, 0]});
  table.updateSchema({
    fields: [{name: 'a', type: ALL_FIELD_TYPES.string}],
    rows: [],
    cols: [arrow.vectorFromArray([], new arrow.Utf8())]
  } as never);
  await expect(addColumn(table, 'b', 'a')).rejects.toThrow('no rows');
});
