/**
 * @jest-environment node
 */
// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import path from 'path';

import * as arrow from 'apache-arrow';

import {DuckDBWasmAdapter} from './duckdb-wasm-adapter';

type ArrowModule = typeof import('apache-arrow');

// Load DuckDB with its own copy of apache-arrow, as npm installs it when versions differ.
function loadIsolated() {
  let duckdbNode;
  let duckdbArrow: ArrowModule | undefined;
  jest.isolateModules(() => {
    duckdbNode = require('@duckdb/duckdb-wasm/blocking');
    duckdbArrow = require('apache-arrow');
  });
  return {duckdbNode, duckdbArrow: duckdbArrow as ArrowModule};
}

describe('DuckDBWasmAdapter with a separate apache-arrow copy', () => {
  const {duckdbNode, duckdbArrow} = loadIsolated();
  let db;
  let connection;

  beforeAll(async () => {
    const dist = path.dirname(require.resolve('@duckdb/duckdb-wasm'));
    const bundle = {mainModule: path.join(dist, 'duckdb-eh.wasm'), mainWorker: ''};
    db = await duckdbNode.createDuckDB(
      {mvp: bundle, eh: bundle},
      new duckdbNode.VoidLogger(),
      duckdbNode.NODE_RUNTIME
    );
    await db.instantiate();
    // The blocking bindings have the same methods as AsyncDuckDB, without a worker.
    connection = await new DuckDBWasmAdapter(Promise.resolve(db)).connect();
  });

  afterAll(() => connection?.close());

  it('uses different Arrow classes in the application and in DuckDB', () => {
    expect(duckdbArrow.Table).not.toBe(arrow.Table);
    expect(db.connect().query('SELECT 1').constructor).toBe(duckdbArrow.Table);
  });

  it('inserts application tables and reads them back', async () => {
    const table = new arrow.Table({
      id: arrow.vectorFromArray([1, null, 3], new arrow.Float64()),
      name: arrow.vectorFromArray(['a', null, 'c'], new arrow.Utf8()),
      point: arrow.vectorFromArray(
        [[1, 2], null, [3, 4]],
        new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()))
      )
    });
    await connection.insertArrowTable(table, {name: 'inserted'});

    const result = await connection.query('SELECT * FROM inserted');
    expect(result.constructor).toBe(arrow.Table);
    expect(result.schema.fields.map(field => field.name)).toEqual(['id', 'name', 'point']);
    expect([...result.getChild('id')]).toEqual([1, null, 3]);
    expect([...result.getChild('name')]).toEqual(['a', null, 'c']);
    expect([...result.getChild('point')].map(point => point && [...point])).toEqual([
      [1, 2],
      null,
      [3, 4]
    ]);
  });

  it('inserts a query result into another table', async () => {
    const result = await connection.query('SELECT range::INTEGER AS i FROM range(5000)');
    await connection.insertArrowTable(result, {name: 'copied'});
    const copied = await connection.query('SELECT count(*)::INTEGER AS n FROM copied');
    expect(copied.getChild('n').get(0)).toBe(5000);
  });

  it('inserts tables that DuckDB returned to the application directly', async () => {
    const direct = db.connect().query('SELECT 7 AS i');
    await connection.insertArrowTable(direct, {name: "direct's"});
    const result = await connection.query('SELECT i FROM "direct\'s"');
    expect([...result.getChild('i')]).toEqual([7]);
  });

  it('reports a table that neither copy can serialize', async () => {
    const {duckdbArrow: otherArrow} = loadIsolated();
    const table = new otherArrow.Table({id: otherArrow.vectorFromArray([1, 2])});
    // Older Arrow versions lose the table silently, newer ones throw their own error.
    await expect(connection.insertArrowTable(table, {name: 'lost'})).rejects.toThrow();
  });

  it('keeps the schema of empty results and accepts statements without results', async () => {
    const empty = await connection.query('SELECT 1 AS i, 2 AS j WHERE false');
    expect(empty.numRows).toBe(0);
    expect(empty.schema.fields.map(field => field.name)).toEqual(['i', 'j']);

    await connection.query('CREATE TABLE created AS SELECT 1 AS i');
    expect((await connection.query('SELECT * FROM created')).numRows).toBe(1);
  });

  it('rejects when a query fails', async () => {
    await expect(connection.query('SELECT missing_column')).rejects.toThrow('missing_column');
  });
});
