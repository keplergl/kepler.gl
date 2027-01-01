/**
 * @jest-environment node
 */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import path from 'path';
import {getAddColumnCommand} from './add-column-command';
import {datasetNameToTableName} from './utils';
import {tableFromArrays} from 'apache-arrow';

// Mock the actions module so the test never touches real kepler state — the
// command's runtime guards + DuckDB query construction + updateDataset payload
// are what we're asserting. (processors is NOT mocked: buildAddColumnPayload
// uses the real arrowSchemaToFields to derive the new column's field.)
jest.mock('@kepler.gl/actions', () => ({
  updateDataset: jest.fn((id: string, data: any) => ({type: 'UPDATE_DATASET', id, data}))
}));

/**
 * Mock KeplerContext. The command resolves the dataset from visState.datasets,
 * loads it into DuckDB via loadTableIntoDuckDB (returning a connector whose
 * query result feeds buildAddColumnPayload), and dispatches updateDataset.
 */
function makeCtx() {
  const dispatched: any[] = [];
  const db = {
    query: jest.fn().mockResolvedValue(tableFromArrays({c: [100, 200]}))
  };
  const dataset = {
    id: 'd1',
    label: 'My Dataset',
    length: 2,
    fields: [
      {name: 'a', type: 'integer'},
      {name: 'b', type: 'integer'}
    ],
    getValue: (name: string, i: number) => (name === 'a' ? [10, 20][i] : [30, 40][i])
  };
  const visState = {datasets: {d1: dataset}, layers: []};
  const ctx = {
    getVisState: () => visState,
    loadTableIntoDuckDB: jest.fn().mockResolvedValue(db),
    dispatch: (action: any) => {
      dispatched.push(action);
    },
    getValuesFromDataset: () => [],
    getMapBoundary: () => null,
    getMapboxToken: () => undefined,
    getDatasetContext: () => ''
  };
  return {ctx, db, getDispatched: () => dispatched};
}

type CommandResult = {success: boolean; error?: string; data?: Record<string, unknown>};

describe('map.add-column', () => {
  it('rejects when neither copyFromColumn nor expression is provided', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/exactly one/);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects when both copyFromColumn and expression are provided', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c',
      copyFromColumn: 'a',
      expression: 'a + 1'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/exactly one/);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects an empty expression (bridge path skips zod)', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c',
      expression: ''
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/expression must be a non-empty string/);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects an empty copyFromColumn (bridge path skips zod)', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c',
      copyFromColumn: ''
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/copyFromColumn must be a non-empty string/);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('escapes double quotes in identifiers when building the SQL', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'we"ird',
      copyFromColumn: 'a'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const sql = db.query.mock.calls[0][0];
    // the embedded quote is doubled so it can't break out of the identifier
    expect(sql).toContain('"a" AS "we""ird"');
  });

  it('builds the expression path with the raw expression and escaped new column name', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c',
      expression: '(a - AVG(a) OVER()) / STDDEV(a) OVER()'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const sql = db.query.mock.calls[0][0];
    // the expression is wrapped in parens and the new column name is escaped
    expect(sql).toContain('((a - AVG(a) OVER()) / STDDEV(a) OVER()) AS "c"');
  });

  it('rejects a copyFromColumn that does not exist in the dataset', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c',
      copyFromColumn: 'nope'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/does not exist/);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects a newColumnName that already exists', async () => {
    const {ctx, db} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'a',
      copyFromColumn: 'b'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/already exists/);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('errors on a row-count mismatch between the computed column and the dataset', async () => {
    const {ctx, db} = makeCtx();
    // the expression returns only 1 row for a 2-row dataset
    db.query.mockResolvedValue(tableFromArrays({c: [100]}));
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c',
      copyFromColumn: 'a'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/produced 1 rows/);
  });

  it('dispatches updateDataset with the original columns plus the appended one', async () => {
    const {ctx, getDispatched} = makeCtx();
    const cmd = getAddColumnCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'c',
      copyFromColumn: 'a'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const action = getDispatched().find((a: any) => a.type === 'UPDATE_DATASET');
    expect(action).toBeTruthy();
    expect(action.id).toBe('d1');
    // rows: original a, b + appended c
    expect(action.data.rows).toEqual([
      [10, 30, 100],
      [20, 40, 200]
    ]);
    expect(action.data.fields.map((f: any) => f.name)).toEqual(['a', 'b', 'c']);
  });
});

describe('map.add-column with a real DuckDB', () => {
  const ROW_COUNT = 5000;
  const GROUP_COUNT = 7;
  // 7919 is coprime with ROW_COUNT, so x is a permutation of 0..ROW_COUNT - 1.
  const x = Array.from({length: ROW_COUNT}, (_, i) => (i * 7919) % ROW_COUNT);
  const g = Array.from({length: ROW_COUNT}, (_, i) => i % GROUP_COUNT);
  let connection: any;

  beforeAll(async () => {
    // The DuckDB build that the browser runs, with its synchronous Node.js bindings.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const duckdb = require('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs');
    const dist = path.dirname(require.resolve('@duckdb/duckdb-wasm/dist/duckdb-eh.wasm'));
    const bundle = (name: string) => ({
      mainModule: path.join(dist, `duckdb-${name}.wasm`),
      mainWorker: ''
    });
    const database = await duckdb.createDuckDB(
      {mvp: bundle('mvp'), eh: bundle('eh')},
      new duckdb.VoidLogger(),
      duckdb.NODE_RUNTIME
    );
    await database.instantiate(() => undefined);
    database.open({});
    connection = database.connect();
  });

  afterAll(() => connection?.close());

  /** Add a column to a dataset with the given columns and return the command result and rows. */
  async function addColumn(
    columns: Record<string, number[]>,
    source: {expression: string} | {copyFromColumn: string}
  ) {
    const dispatched: any[] = [];
    const names = Object.keys(columns);
    const dataset = {
      id: 'd1',
      label: 'My Dataset',
      length: columns[names[0]].length,
      fields: names.map(name => ({name, type: 'real'})),
      getValue: (name: string, i: number) => columns[name][i]
    };
    const ctx = {
      getVisState: () => ({datasets: {d1: dataset}, layers: []}),
      loadTableIntoDuckDB: async (_name: string, _columns: string[], tableName: string) => {
        connection.query(`DROP TABLE IF EXISTS "${tableName}"`);
        const table = tableFromArrays(
          Object.fromEntries(names.map(name => [name, Float64Array.from(columns[name])]))
        );
        connection.insertArrowTable(table, {name: tableName});
        return {query: async (sql: string) => connection.query(sql)};
      },
      dispatch: (action: any) => dispatched.push(action)
    };
    const result = (await getAddColumnCommand(ctx as any).execute({} as any, {
      datasetName: 'My Dataset',
      newColumnName: 'result',
      ...source
    })) as CommandResult;
    return {result, rows: dispatched[0]?.data.rows as number[][] | undefined};
  }

  /** Count rows whose new value, the last one in the row, is missing or not the expected one. */
  const countMisplaced = (rows: number[][] | undefined, expected: number[]) =>
    expected.filter((value, i) => {
      const actual = rows?.[i]?.at(-1);
      // BIGINT values arrive as strings. NaN fails the comparison, so it counts as misplaced.
      return !(actual != null && Math.abs(Number(actual) - value) <= 1e-6);
    }).length;

  const rank = x.map(value => value + 1);
  const groupSums = Array(GROUP_COUNT).fill(0);
  const groupSizes = Array(GROUP_COUNT).fill(0);
  x.forEach((value, i) => {
    groupSums[g[i]] += value;
    groupSizes[g[i]] += 1;
  });
  const groupAverage = g.map(group => groupSums[group] / groupSizes[group]);

  it.each([
    ['avg(x) OVER (PARTITION BY g)', groupAverage],
    ['row_number() OVER (ORDER BY x)', rank]
  ])('keeps the values of %s on their rows', async (expression, expected) => {
    const {result, rows} = await addColumn({x, g}, {expression});

    expect(result.error).toBeUndefined();
    expect(rows).toHaveLength(ROW_COUNT);
    expect(countMisplaced(rows, expected)).toBe(0);
  });

  it('orders by the original row even if a column is named like the row number', async () => {
    const {result, rows} = await addColumn(
      {x, KEPLER_ROW_NUMBER: x, rowid: x},
      {expression: 'row_number() OVER (ORDER BY x)'}
    );

    expect(result.error).toBeUndefined();
    expect(countMisplaced(rows, rank)).toBe(0);
  });

  it('copies a column and supports columns qualified with the table name', async () => {
    const copy = await addColumn({x, g}, {copyFromColumn: 'x'});
    expect(countMisplaced(copy.rows, x)).toBe(0);

    const table = datasetNameToTableName('d1');
    const qualified = await addColumn({x, g}, {expression: `"${table}".x + 1`});
    expect(qualified.result.error).toBeUndefined();
    expect(countMisplaced(qualified.rows, rank)).toBe(0);
  });

  it('explains that an aggregate without a window is not one value per row', async () => {
    const {result, rows} = await addColumn({x, g}, {expression: 'avg(x)'});

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/exactly one value per row/);
    expect(rows).toBeUndefined();
  });
});
