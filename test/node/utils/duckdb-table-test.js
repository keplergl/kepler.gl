// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import path from 'path';
import test from 'tape';
import * as arrow from 'apache-arrow';
import * as duckdb from '@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs';
import {WKBWriter} from '@loaders.gl/wkt';
import Console from 'global/console';
import {ActionTypes, replaceDataInMap, VisStateActions} from '@kepler.gl/actions';
import {processCsvData, processKeplerglJSON} from '@kepler.gl/processors';
import {INITIAL_VIS_STATE, keplerGlReducerCore, visStateReducer} from '@kepler.gl/reducers';
import {KeplerTable, spatialJoinDatasets} from '@kepler.gl/table';
import {drainTasksForTesting} from '@kepler.gl/tasks';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';

import {
  KeplerGlDuckDbTable,
  restoreGeoarrowMetadata
} from '../../../src/duckdb/src/table/duckdb-table';
import {
  processCsvRowObject,
  processKeplerglJSONforDuckDb
} from '../../../src/duckdb/src/processors/data-processor';

const importRowData = (data, {db, c}) =>
  KeplerGlDuckDbTable.prototype.importRowData.call(
    {id: 'sample-data', label: 'Sample Data'},
    {data, db, c}
  );

test('KeplerGlDuckDbTable -> importRowData maps ordinary Kepler field types', async t => {
  let registeredFile;
  let query;
  const db = {
    registerFileText: async (name, contents) => {
      registeredFile = {name, contents};
    }
  };
  const c = {
    query: async sql => {
      query = sql;
    }
  };
  const data = {
    fields: [
      {name: 'id', type: 'integer'},
      {name: 'label', type: 'string'},
      {name: 'pickup_time', type: 'timestamp', format: 'YYYY-M-D H:m:s'},
      {name: 'epoch_seconds', type: 'timestamp', format: 'x', duckDBColumnType: 'INTEGER'},
      {name: 'metadata', type: 'string', duckDBColumnType: 'JSON'}
    ],
    rows: [[1, 'one', '2015-01-15 19:05:40 +00:00', 1477647118, {source: 'sample'}]]
  };

  await importRowData(data, {db, c});

  t.deepEqual(
    registeredFile,
    {
      name: 'sample-data',
      contents: JSON.stringify([
        {
          id: 1,
          label: 'one',
          pickup_time: '2015-01-15T19:05:40.000Z',
          epoch_seconds: 1477647118,
          metadata: {source: 'sample'}
        }
      ])
    },
    'registers row arrays as objects with normalized timestamps'
  );
  t.ok(query.includes("'id': 'INTEGER'"), 'maps integer fields to DuckDB INTEGER');
  t.ok(query.includes("'label': 'VARCHAR'"), 'maps string fields to DuckDB VARCHAR');
  t.ok(query.includes("'pickup_time': 'TIMESTAMP'"), 'maps timestamp fields to TIMESTAMP');
  t.ok(query.includes("'epoch_seconds': 'INTEGER'"), 'preserves a numeric timestamp column type');
  t.ok(query.includes("'metadata': 'JSON'"), 'preserves an explicit DuckDB column type');
  t.notOk(query.includes('undefined'), 'does not interpolate an undefined column type');
  t.end();
});

test('KeplerGlDuckDbTable -> importRowData picks numeric column types that keep every value', async t => {
  const columns = [
    // [name, field type, detected DuckDB type, values, expected DuckDB type]
    ['latitude', 'real', undefined, [37.752, null], 'DOUBLE'],
    ['small', 'integer', undefined, [-2147483648, 2147483647, null], 'INTEGER'],
    ['small_text', 'integer', 'INTEGER', ['1', null, '-5'], 'INTEGER'],
    ['large', 'integer', undefined, [null, 1, 2147483648], 'BIGINT'],
    ['large_negative', 'integer', undefined, [1, -2147483649], 'BIGINT'],
    ['large_text', 'integer', 'INTEGER', ['1', null, '42003459202'], 'BIGINT'],
    ['epoch', 'timestamp', 'INTEGER', ['0', '1136073600000', null], 'BIGINT'],
    ['beyond_int64', 'integer', 'BIGINT', ['1', '123456789012345678901'], 'DOUBLE'],
    ['late_fraction', 'real', 'INTEGER', [1, null, 2.5], 'DOUBLE'],
    ['late_fraction_text', 'integer', 'BIGINT', ['3000000001', '2.5'], 'DOUBLE'],
    ['scientific_text', 'integer', 'INTEGER', ['1', '1e3'], 'DOUBLE'],
    ['empty', 'integer', undefined, [null, null], 'INTEGER'],
    ['digits_as_text', 'string', 'VARCHAR', ['02134', '3000000001'], 'VARCHAR']
  ];

  for (const asObjects of [false, true]) {
    for (const [name, type, duckDBColumnType, values, expected] of columns) {
      const field = {name, type, format: type === 'timestamp' ? 'x' : ''};
      if (duckDBColumnType) field.duckDBColumnType = duckDBColumnType;
      let registered;
      let query;
      await importRowData(
        {fields: [field], rows: values.map(value => (asObjects ? {[name]: value} : [value]))},
        {
          db: {
            registerFileText: async (_name, contents) => {
              registered = JSON.parse(contents);
            }
          },
          c: {
            query: async sql => {
              query = sql;
            }
          }
        }
      );
      const rowKind = asObjects ? 'object' : 'array';
      t.ok(
        query.includes(`'${name}': '${expected}'`),
        `imports ${name} from ${rowKind} rows as ${expected}`
      );
      t.deepEqual(
        registered.map(row => row[name]),
        values,
        `passes ${name} values and nulls from ${rowKind} rows unchanged`
      );
    }
  }
  t.end();
});

test('KeplerGlDuckDbTable -> reopened saved maps keep sub-millisecond timestamps', async t => {
  const first = '2024-01-01T00:00:00.123456Z';
  const second = '2024-01-01T00:00:00.123457Z';
  const nanos = '2024-01-01T00:00:00.123456789Z';
  const offset = '2024-01-01T02:00:00.5+02:00';
  const loaded = processKeplerglJSON({
    datasets: [
      {
        version: 'v1',
        data: {
          id: 'events',
          label: 'Events',
          fields: [
            {name: 'observed_at', type: 'timestamp', format: 'X', analyzerType: 'DATETIME'},
            {
              name: 'local_time',
              type: 'timestamp',
              format: 'YYYY-MM-DDTHH:mm:ss.SSSZ',
              analyzerType: 'DATETIME'
            }
          ],
          allData: [
            [first, offset],
            [second, null],
            [nanos, null]
          ]
        }
      }
    ],
    config: {version: 'v1', config: {}}
  });
  let registered;
  let query;

  await importRowData(loaded.datasets[0].data, {
    db: {
      registerFileText: async (_name, contents) => {
        registered = JSON.parse(contents);
      }
    },
    c: {
      query: async sql => {
        query = sql;
      }
    }
  });

  t.deepEqual(
    registered.map(row => row.observed_at),
    [first, second, nanos],
    'passes saved UTC strings to DuckDB without truncating them to milliseconds'
  );
  t.notEqual(
    registered[0].observed_at,
    registered[1].observed_at,
    'keeps timestamps that differ only in microseconds distinct'
  );
  t.deepEqual(
    registered.map(row => row.local_time),
    ['2024-01-01T00:00:00.500Z', null, null],
    'still normalizes offsets, which DuckDB TIMESTAMP ignores'
  );
  t.ok(query.includes("'observed_at': 'TIMESTAMP'"), 'imports a native timestamp column');
  t.end();
});

test('KeplerGlDuckDbTable -> importRowData reads UTC strings with a custom field format', async t => {
  let registered;
  await importRowData(
    {
      fields: [
        {name: 'day_first', type: 'timestamp', format: 'YYYY-DD-MMTHH:mm:ss.SSSZ'},
        {name: 'iso', type: 'timestamp', format: 'YYYY-M-DTHH:mm:ss.SSSSZ'}
      ],
      rows: [['2024-02-01T00:00:00.123Z', '2024-02-01T00:00:00.123456Z']]
    },
    {
      db: {
        registerFileText: async (_name, contents) => {
          registered = JSON.parse(contents);
        }
      },
      c: {query: async () => {}}
    }
  );

  t.deepEqual(
    registered,
    [{day_first: '2024-01-02T00:00:00.123Z', iso: '2024-02-01T00:00:00.123456Z'}],
    'parses with a non-ISO format and passes ISO-format strings through'
  );
  t.end();
});

test('KeplerGlDuckDbTable -> importRowData rejects unsupported field types', async t => {
  let queried = false;
  const db = {registerFileText: async () => {}};
  const c = {
    query: async () => {
      queried = true;
    }
  };

  try {
    await importRowData(
      {
        fields: [{name: 'value', type: 'unsupported'}],
        rows: [{value: 'one'}]
      },
      {db, c}
    );
    t.fail('should reject an unsupported field type');
  } catch (error) {
    t.equal(
      error.message,
      'Unsupported field type "unsupported" for DuckDB column "value"',
      'reports the unsupported field and column'
    );
  }

  t.notOk(queried, 'does not run invalid SQL');
  t.end();
});

test('KeplerGlDuckDbTable -> importRowData stores H3, geometry and nested values as text', async t => {
  let query;
  let registered;
  await importRowData(
    {
      fields: [
        {name: 'hex_id', type: 'h3'},
        {name: 'geom', type: 'geojson'},
        {name: 'tags', type: 'array'},
        {name: 'details', type: 'object'},
        {name: 'position', type: 'point'},
        {name: 'native', type: 'geojson', duckDBColumnType: 'GEOMETRY'}
      ],
      rows: [
        ['8a2a1072b59ffff', 'POINT (1 2)', [1, 2], {a: 1}, [1, 2], 'POINT (3 4)'],
        [null, null, null, null, null, null]
      ]
    },
    {
      db: {
        registerFileText: async (_name, contents) => {
          registered = JSON.parse(contents);
        }
      },
      c: {
        query: async sql => {
          query = sql;
        }
      }
    }
  );

  for (const name of ['hex_id', 'geom', 'tags', 'details', 'position']) {
    t.ok(query.includes(`'${name}': 'VARCHAR'`), `imports ${name} as text`);
  }
  t.ok(query.includes("'native': 'GEOMETRY'"), 'keeps an explicit DuckDB geometry type');
  t.deepEqual(
    registered[0],
    {
      hex_id: '8a2a1072b59ffff',
      geom: 'POINT (1 2)',
      tags: [1, 2],
      details: {a: 1},
      position: [1, 2],
      native: 'POINT (3 4)'
    },
    'passes values through unchanged'
  );
  t.ok(
    Object.values(registered[1]).every(value => value === null),
    'keeps empty values'
  );
  t.end();
});

test('KeplerGlDuckDbTable -> GeoJSON import retains geometry metadata and quoted label', async t => {
  const rows = {type: 'FeatureCollection', features: []};
  const registered = [];
  const queries = [];
  const result = await KeplerGlDuckDbTable.prototype.importGeoJsonData.call(
    {id: 'geo-file', label: 'My "places"'},
    {
      data: {rows},
      db: {registerFileText: async (...args) => registered.push(args)},
      c: {query: async sql => queries.push(sql)}
    }
  );
  t.deepEqual(registered, [['geo-file', JSON.stringify(rows)]], 'registers original GeoJSON');
  t.ok(queries[0].includes('CREATE TABLE "My ""places"""'), 'quotes the table identifier');
  t.ok(queries[0].includes('keep_wkb = TRUE'), 'requests binary geometry');
  t.deepEqual(result.geoarrowMetadata, {_geojson: 'geoarrow.wkb'}, 'restores WKB field metadata');
  t.end();
});

test('KeplerGlDuckDbTable -> row import preserves object values and propagates failures', async t => {
  const original = [{id: 0, enabled: false, time: null, extra: 'keep'}];
  const fields = [
    {name: 'id', type: 'integer'},
    {name: 'enabled', type: 'boolean'},
    {name: 'time', type: 'timestamp', format: 'x'}
  ];
  let stored;
  const error = new Error('database unavailable');
  try {
    await importRowData(
      {fields, rows: original},
      {
        db: {
          registerFileText: async (name, text) => {
            stored = JSON.parse(text);
          }
        },
        c: {
          query: async () => {
            throw error;
          }
        }
      }
    );
    t.fail('failed import should reject');
  } catch (caught) {
    t.equal(caught, error, 'does not swallow the database failure');
  }
  t.deepEqual(stored, original, 'retains falsy and extra object values');
  t.deepEqual(
    original,
    [{id: 0, enabled: false, time: null, extra: 'keep'}],
    'source remains intact'
  );
  t.end();
});

test('KeplerGlDuckDbTable -> Arrow import removes extensions only during insertion', async t => {
  const table = new arrow.Table({
    geometry: arrow.vectorFromArray([new Uint8Array([1, 2])], new arrow.Binary())
  });
  const metadata = table.schema.fields[0].metadata;
  metadata.set('ARROW:extension:name', 'geoarrow.wkb');
  metadata.set('source', 'fixture');
  const operations = [];
  const result = await KeplerGlDuckDbTable.prototype.importArrowData.call(
    {label: 'Arrow Data'},
    {
      data: {rows: table},
      c: {
        query: async sql => operations.push(sql),
        insertArrowTable: async (inserted, options) => {
          t.equal(inserted, table, 'passes the Arrow table to the database');
          t.deepEqual(options, {name: 'Arrow Data'}, 'uses the destination label');
          t.notOk(
            metadata.has('ARROW:extension:name'),
            'unsupported extension is absent during insertion'
          );
          t.equal(metadata.get('source'), 'fixture', 'other metadata is preserved');
        }
      }
    }
  );
  t.ok(operations[0].includes('load spatial'), 'sets up spatial support before insertion');
  t.equal(
    metadata.get('ARROW:extension:name'),
    'geoarrow.wkb',
    'restores original extension after success'
  );
  t.equal(
    result.geoarrowMetadata.geometry,
    'geoarrow.wkb',
    'returns geometry metadata for query output'
  );
  t.equal(result.useNewFields, true, 'uses fields from the imported table');
  t.end();
});

async function withDatabase(db, run) {
  const original = getApplicationConfig().database;
  initApplicationConfig({database: db});
  try {
    return await run();
  } finally {
    initApplicationConfig({database: original});
  }
}

function queryFixture(failSelect) {
  const queries = [];
  let closed = 0;
  const values = new arrow.Table({value: arrow.vectorFromArray([0, 2], new arrow.Int32())});
  const connection = {
    query: async sql => {
      queries.push(sql);
      if (sql.startsWith('PRAGMA')) {
        return arrow.tableFromArrays({name: ['value'], type: ['INTEGER']});
      }
      if (sql.startsWith('SELECT')) {
        if (failSelect) throw failSelect;
        return values;
      }
      return new arrow.Table();
    },
    close: async () => {
      closed++;
    }
  };
  return {queries, connection, getClosed: () => closed};
}

test('KeplerGlDuckDbTable -> existing query tables are read without replacing them', async t => {
  const fixture = queryFixture();
  await withDatabase({connect: async () => fixture.connection}, async () => {
    const result = await KeplerGlDuckDbTable.prototype.createTableAndGetArrow.call(
      {label: 'Display label', metadata: {}},
      {duckdbTableName: 'query result', fields: [{name: 'stale', type: 'string'}]}
    );
    t.notOk(
      fixture.queries.some(sql => /DROP|CREATE|read_json/.test(sql)),
      'does not replace existing table'
    );
    t.ok(
      fixture.queries.every(sql => sql.includes('"query result"')),
      'queries database name rather than display label'
    );
    t.equal(
      result.fields[0].name,
      'value',
      'rebuilds fields from query result, not stale descriptors'
    );
    t.deepEqual(
      Array.from(result.cols[0]),
      [0, 2],
      'returns original ordered values including zero'
    );
  });
  t.equal(fixture.getClosed(), 1, 'closes the connection on success');
  t.end();
});

test('KeplerGlDuckDbTable -> row-table creation preserves provided field semantics', async t => {
  const fixture = queryFixture();
  const fields = [{name: 'value', type: 'real', format: '', displayName: 'Measurement'}];
  let imported;
  await withDatabase({connect: async () => fixture.connection}, async () => {
    const result = await KeplerGlDuckDbTable.prototype.createTableAndGetArrow.call(
      {
        label: 'Measurements',
        metadata: {},
        importRowData: async args => {
          imported = args.data;
        }
      },
      {rows: [[0], [2]], fields}
    );
    t.equal(imported.fields, fields, 'infers row format and passes provided data to importer');
    t.ok(fixture.queries[0].startsWith('DROP TABLE IF EXISTS'), 'replaces an imported table');
    t.equal(result.fields, fields, 'preserves field types and display metadata for row imports');
    t.deepEqual(Array.from(result.cols[0]), [0, 2], 'returns imported values');
  });
  t.equal(fixture.getClosed(), 1, 'closes connection after import');
  t.end();
});

test('KeplerGlDuckDbTable -> imports processed data tagged as csv', async t => {
  const fixture = queryFixture();
  const data = processCsvData('value\n0\n2');
  // Pasted CSV, and maps saved from it, carry the csv format.
  const table = new KeplerGlDuckDbTable({
    info: {id: 'pasted', label: 'Pasted CSV'},
    metadata: {format: 'csv'}
  });
  let registered;
  await withDatabase(
    {
      connect: async () => fixture.connection,
      registerFileText: async (_id, contents) => {
        registered = JSON.parse(contents);
      }
    },
    () => table.importData({data})
  );
  t.deepEqual(registered, [{value: 0}, {value: 2}], 'registers the parsed rows');
  t.ok(
    fixture.queries.some(sql => sql.includes('CREATE TABLE "Pasted CSV"')),
    'creates the DuckDB table'
  );
  t.deepEqual(
    [0, 1].map(row => table.dataContainer.valueAt(row, 0)),
    [0, 2],
    'loads the imported values'
  );
  t.equal(table.metadata.format, 'csv', 'keeps the original format tag');
  t.end();
});

test('KeplerGlDuckDbTable -> failed query closes connection and propagates failure', async t => {
  const error = new Error('query failed');
  const fixture = queryFixture(error);
  await withDatabase({connect: async () => fixture.connection}, async () => {
    try {
      await KeplerGlDuckDbTable.prototype.createTableAndGetArrow.call(
        {label: 'Data', metadata: {}},
        {duckdbTableName: 'existing'}
      );
      t.fail('query failure should reject');
    } catch (caught) {
      t.equal(caught, error, 'preserves the query error');
    }
  });
  t.equal(fixture.getClosed(), 1, 'closes connection after failure');
  t.end();
});

test('KeplerGlDuckDbTable -> restores saved GeoJSON rows as spatial data and timestamps', async t => {
  const timestamp = Date.parse('2024-03-15T12:00:00.123Z');
  const geometryHex = '0101000000000000000000f03f0000000000000040';
  const geometry = Uint8Array.from(Buffer.from(geometryHex, 'hex'));
  const footprint = 'POLYGON ((0 0, 1 0, 1 1, 0 0))';
  const values = new arrow.Table({
    observed_at: arrow.vectorFromArray([timestamp], new arrow.TimestampMillisecond()),
    footprint_wkt: arrow.vectorFromArray([footprint], new arrow.Utf8()),
    _geojson: arrow.vectorFromArray([geometry], new arrow.Binary())
  });
  let registered;
  const tableSql = [];
  const c = {
    query: async sql => {
      if (sql.startsWith('PRAGMA')) {
        return arrow.tableFromArrays({
          name: ['observed_at', 'footprint_wkt', '_geojson'],
          type: ['TIMESTAMP', 'VARCHAR', 'GEOMETRY']
        });
      }
      if (sql.startsWith('SELECT')) return values;
      tableSql.push(sql);
      return new arrow.Table();
    },
    close: async () => {}
  };
  const table = new KeplerGlDuckDbTable({
    info: {id: '-geojson', label: 'Saved events'},
    metadata: {format: 'geojson'}
  });
  await withDatabase(
    {
      connect: async () => c,
      registerFileText: async (_id, contents) => {
        registered = JSON.parse(contents);
      }
    },
    () =>
      table.importData({
        data: {
          fields: [
            {name: 'observed_at', type: 'timestamp', format: 'X', duckDBColumnType: 'VARCHAR'},
            {name: 'footprint_wkt', type: 'geojson', analyzerType: 'GEOMETRY_FROM_STRING'},
            {name: '_geojson', type: 'geojson', analyzerType: 'GEOMETRY'}
          ],
          rows: [['2024-03-15T12:00:00.123Z', footprint, geometryHex]]
        }
      })
  );
  t.deepEqual(
    registered,
    [{observed_at: '2024-03-15T12:00:00.123Z', footprint_wkt: footprint, _geojson: geometryHex}],
    'restores row payload without interpreting the saved ISO value as epoch seconds'
  );
  t.ok(
    tableSql.some(sql => sql.includes("'observed_at': 'TIMESTAMP'")),
    'restores a native timestamp column'
  );
  t.ok(
    tableSql.some(sql => sql.includes('read_json')),
    'imports through the row reader'
  );
  t.ok(
    tableSql.some(sql => sql.includes('ST_GeomFromWKB')),
    'decodes saved hex WKB to native geometry'
  );
  t.ok(
    tableSql.every(sql => !sql.includes('ST_READ')),
    'does not pass saved rows to GDAL'
  );
  t.equal(table.fields[0].type, 'timestamp', 'keeps the time filter field type');
  t.equal(table.dataContainer.valueAt(0, 0), timestamp, 'keeps the time filter timestamp');
  t.ok(
    tableSql.some(sql => sql.includes('SELECT "observed_at", "footprint_wkt", CASE')),
    'selects the WKT column unchanged instead of decoding it as hex'
  );
  t.equal(table.fields[1].type, 'geojson', 'keeps the WKT property available as geometry text');
  t.equal(table.dataContainer.valueAt(0, 1), footprint, 'preserves the original WKT property');
  t.equal(table.fields[2].type, 'geoarrow', 'restores the spatial field');
  t.equal(
    table.fields[2].metadata.get('ARROW:extension:name'),
    'geoarrow.wkb',
    'marks returned binary values as WKB'
  );
  t.deepEqual(table.dataContainer.valueAt(0, 2), geometry, 'keeps binary geometry for rendering');
  t.end();
});

test('KeplerGlDuckDbTable -> getFileProcessor picks a format from the file contents', t => {
  const point = {
    type: 'Feature',
    properties: {},
    geometry: {type: 'Point', coordinates: [1, 2]}
  };
  const cases = [
    ['Arrow batches', [{data: {}, schema: {}}], 'arrow'],
    ['a kepler.gl map', {datasets: [], config: {}, info: {app: 'kepler.gl'}}, 'keplergl'],
    ['a feature collection', {type: 'FeatureCollection', features: [point]}, 'geojson'],
    ['row objects', [{value: 1}], 'row'],
    ['a loader row table', {shape: 'object-row-table', data: [{value: 1}]}, 'row']
  ];
  cases.forEach(([label, data, format]) => {
    const result = KeplerGlDuckDbTable.getFileProcessor(data);
    t.equal(result.format, format, `reads ${label} as ${format}`);
    t.equal(typeof result.processor, 'function', `has a processor for ${label}`);
  });

  t.equal(
    KeplerGlDuckDbTable.getFileProcessor([{value: 1}], 'geojson').format,
    'geojson',
    'a requested format wins over the contents'
  );
  t.deepEqual(
    KeplerGlDuckDbTable.getFileProcessor('text'),
    {processor: undefined, format: undefined},
    'has no processor for unknown contents'
  );
  t.end();
});

test('KeplerGlDuckDbTable -> loader row tables are unwrapped before processing', async t => {
  const rows = [{value: 1}, {value: 2}];
  const table = {shape: 'object-row-table', data: rows};
  const failure = new Error('stop after sampling');
  let sampled;
  await withDatabase(
    {
      connect: async () => ({
        query: async () => {
          throw failure;
        },
        close: async () => undefined
      }),
      registerFileText: async (_name, contents) => {
        sampled = contents;
      }
    },
    () =>
      KeplerGlDuckDbTable.getFileProcessor(table)
        .processor(table)
        .catch(error => t.equal(error, failure, 'stops at the schema query'))
  );
  t.ok(sampled?.includes('value'), 'samples the columns of the rows');
  t.notOk(sampled?.includes('object-row-table'), 'does not sample the table wrapper');
  t.end();
});

test('KeplerGlDuckDbTable -> infers the importer when the format is missing or a placeholder', async t => {
  const cols = [arrow.vectorFromArray([0, 2], new arrow.Int32())];
  // Datasets added by URL are tagged as rows before their file is downloaded.
  const cases = [
    ['importGeoJsonData', {rows: {type: 'FeatureCollection', features: []}}, {}],
    ['importGeoJsonData', {rows: {type: 'FeatureCollection', features: []}}, {format: 'row'}],
    ['importArrowData', {cols}, {}],
    ['importArrowData', {cols, rows: []}, {format: 'row'}],
    ['importRowData', {fields: [], rows: [{value: 1}]}, {format: 'row'}],
    ['importRowData', {fields: [], rows: []}, {format: 'row'}]
  ];
  for (const [importer, data, metadata] of cases) {
    const fixture = queryFixture();
    const imported = [];
    await withDatabase({connect: async () => fixture.connection}, () =>
      KeplerGlDuckDbTable.prototype.createTableAndGetArrow.call(
        {
          label: 'Data',
          metadata,
          [importer]: async args => {
            imported.push(args.data);
          }
        },
        data
      )
    );
    t.deepEqual(imported, [data], `uses ${importer} for format ${metadata.format}`);
    t.equal(fixture.getClosed(), 1, 'closes the connection');
  }
  t.end();
});

test('KeplerGlDuckDbTable -> returns no data without a database', async t => {
  await withDatabase(null, async () => {
    t.deepEqual(
      await KeplerGlDuckDbTable.prototype.createTableAndGetArrow.call(
        {label: 'Data', metadata: {}},
        {rows: [[1]]}
      ),
      {fields: [], cols: []},
      'does not throw'
    );
  });
  t.end();
});

test('KeplerGlDuckDbTable -> failed imports reject and close the connection', async t => {
  const error = new Error('import failed');
  const cases = [
    ['geojson', {rows: {type: 'FeatureCollection', features: []}}],
    ['arrow', {rows: new arrow.Table({value: arrow.vectorFromArray([1], new arrow.Int32())})}]
  ];
  for (const [format, data] of cases) {
    const table = new KeplerGlDuckDbTable({
      info: {id: 'failing', label: 'Failing'},
      metadata: {format}
    });
    let closed = 0;
    const connection = {
      query: async sql => {
        if (/install spatial/.test(sql)) throw error;
        return new arrow.Table();
      },
      close: async () => {
        closed++;
      }
    };
    await withDatabase(
      {connect: async () => connection, registerFileText: async () => undefined},
      async () => {
        try {
          await table.importData({data});
          t.fail(`${format} import should reject`);
        } catch (caught) {
          t.equal(caught, error, `propagates the ${format} import error`);
        }
      }
    );
    t.equal(closed, 1, `closes the connection after a failed ${format} import`);
  }
  t.end();
});

test('KeplerGlDuckDbTable -> update replaces the values and keeps the fields', async t => {
  const table = new KeplerGlDuckDbTable({
    info: {id: 'live', label: 'Live'},
    metadata: {format: 'row'}
  });
  let values = [0, 2];
  const connection = {
    query: async sql => {
      if (sql.startsWith('PRAGMA')) {
        return arrow.tableFromArrays({name: ['value'], type: ['INTEGER']});
      }
      return new arrow.Table({value: arrow.vectorFromArray(values, new arrow.Int32())});
    },
    close: async () => undefined
  };
  const data = {rows: [{value: 0}], fields: [{name: 'value', type: 'integer', format: ''}]};

  await withDatabase(
    {connect: async () => connection, registerFileText: async () => undefined},
    async () => {
      await table.importData({data});
      values = [5, 6, 7];
      await table.update(data);
    }
  );
  t.deepEqual(
    [0, 1, 2].map(row => table.dataContainer.valueAt(row, 0)),
    [5, 6, 7],
    'reads the new values from the database'
  );
  t.deepEqual(
    table.fields.map(f => f.name),
    ['value'],
    'keeps the fields'
  );
  t.end();
});

/** An in-memory database that tracks which rows each SQL table holds. */
function tableStore() {
  const tables = new Map();
  let file;
  // DuckDB identifiers are case-insensitive.
  const find = name => [...tables.keys()].find(key => key.toLowerCase() === name.toLowerCase());
  const nameIn = sql => sql.match(/"((?:[^"]|"")+)"/)[1].replace(/""/g, '"');
  const connection = {
    query: async sql => {
      const statement = sql.trim();
      if (statement.startsWith('DROP TABLE')) {
        tables.delete(find(nameIn(statement)));
      } else if (statement.startsWith('CREATE TABLE')) {
        const name = nameIn(statement);
        if (find(name)) throw new Error(`Table ${name} already exists`);
        tables.set(name, file);
      } else if (statement.startsWith('ALTER TABLE')) {
        const [, from, to] = statement.match(/^ALTER TABLE "(.+)" RENAME TO "(.+)";$/);
        tables.set(to, tables.get(find(from)));
        tables.delete(find(from));
      } else if (statement.startsWith('SHOW TABLES')) {
        return arrow.tableFromArrays({name: [...tables.keys()]});
      } else if (statement.startsWith('PRAGMA')) {
        return arrow.tableFromArrays({name: ['value'], type: ['INTEGER']});
      } else if (statement.startsWith('SELECT')) {
        const name = find(statement.match(/FROM "(.+)"$/)[1]);
        const values = tables.get(name).map(row => row.value);
        return new arrow.Table({value: arrow.vectorFromArray(values, new arrow.Int32())});
      }
      return new arrow.Table();
    },
    close: async () => undefined
  };
  return {
    connect: async () => connection,
    registerFileText: async (_id, contents) => {
      file = JSON.parse(contents);
    },
    /** SQL table names with the values they hold. */
    contents: () =>
      Object.fromEntries([...tables].map(([name, rows]) => [name, rows.map(row => row.value)]))
  };
}

const valueData = (...values) => ({
  fields: [{name: 'value', type: 'integer', format: ''}],
  rows: values.map(value => ({value}))
});

async function addTable(id, label, data) {
  const table = new KeplerGlDuckDbTable({info: {id, label}, metadata: {format: 'row'}});
  await table.importData({data});
  return table;
}

test('KeplerGlDuckDbTable -> datasets with the same label keep separate SQL tables', async t => {
  const db = tableStore();
  await withDatabase(db, async () => {
    const first = await addTable('a', 'Cities', valueData(1));
    const second = await addTable('b', 'Cities', valueData(2));
    await addTable('c', 'cities', valueData(3));
    t.deepEqual(
      db.contents(),
      {Cities: [1], Cities_1: [2], cities_2: [3]},
      'the first dataset keeps the label and the others get a suffix'
    );

    await second.update(valueData(20));
    await first.update(valueData(10));
    t.deepEqual(
      db.contents(),
      {Cities: [10], Cities_1: [20], cities_2: [3]},
      'an update replaces only the rows of its own table'
    );
    t.equal(second.dataContainer.valueAt(0, 0), 20, 'the updated dataset reads its own table');
  });
  t.end();
});

/** Reduce an action, finish the tasks it starts and reduce their results. */
async function reduceAndRunTasks(state, action, reducer = visStateReducer) {
  const nextState = reducer(state, action);
  const results = await Promise.all(
    drainTasksForTesting().map(
      task =>
        new Promise(resolve => {
          task.run((effect, succeed, fail, ctx) => effect(succeed, fail, ctx), resolve, resolve, {
            onProgress: () => undefined
          });
        })
    )
  );
  let result = nextState;
  for (const followUp of results) {
    result = await reduceAndRunTasks(result, followUp, reducer);
  }
  return result;
}

test('KeplerGlDuckDbTable -> removing a dataset drops only its own SQL table', async t => {
  drainTasksForTesting();
  const db = tableStore();
  await withDatabase(db, async () => {
    const a = await addTable('a', 'Cities', valueData(1));
    const b = await addTable('b', 'Cities', valueData(2));
    const query = await addTable('q', 'My query', {...valueData(), duckdbTableName: 'Cities_1'});
    let state = {...INITIAL_VIS_STATE, datasets: {a, b, q: query}};

    state = await reduceAndRunTasks(state, VisStateActions.removeDataset('a'));
    t.deepEqual(db.contents(), {Cities_1: [2]}, 'drops the table of the removed dataset');

    // "My query" reads Cities_1 by name, so it cannot be renamed to the free label.
    await addTable('c', 'Cities', valueData(3));
    t.deepEqual(db.contents(), {Cities_1: [2], Cities: [3]}, 'the label can be used again');

    state = await reduceAndRunTasks(state, VisStateActions.removeDataset('b'));
    t.deepEqual(db.contents().Cities_1, [2], 'keeps a table that another dataset reads');

    await reduceAndRunTasks(state, VisStateActions.removeDataset('q'));
    t.deepEqual(db.contents(), {Cities: [3]}, 'drops a shared table with its last dataset');
  });
  t.end();
});

test('KeplerGlDuckDbTable -> the next dataset takes over a free label', async t => {
  drainTasksForTesting();
  const db = tableStore();
  await withDatabase(db, async () => {
    const a = await addTable('a', 'Cities', valueData(1));
    const b = await addTable('b', 'Cities', valueData(2));
    const state = {...INITIAL_VIS_STATE, datasets: {a, b}};
    await reduceAndRunTasks(state, VisStateActions.removeDataset('a'));
    t.deepEqual(db.contents(), {Cities: [2]}, 'the only dataset left is available by its label');

    await b.update(valueData(20));
    t.deepEqual(db.contents(), {Cities: [20]}, 'updates the renamed table');

    b.label = 'CITIES';
    await b.update(valueData(22));
    t.deepEqual(Object.values(db.contents()), [[22]], 'keeps the table if only the case changes');

    b.label = 'Towns';
    await b.update(valueData(21));
    t.deepEqual(db.contents(), {Towns: [21]}, 'an update after a rename moves the table');
  });
  t.end();
});

test('KeplerGlDuckDbTable -> a rejected drop does not break the removal', async t => {
  drainTasksForTesting();
  const originalError = console.error;
  console.error = () => undefined;
  try {
    for (const failing of ['drop', 'connection']) {
      const db = tableStore();
      let fail = false;
      const connect = async () => {
        if (fail && failing === 'connection') throw new Error('connection failed');
        const connection = await db.connect();
        return {
          ...connection,
          query: async sql => {
            if (fail && sql.startsWith('DROP TABLE')) throw new Error('drop failed');
            return connection.query(sql);
          }
        };
      };
      await withDatabase({...db, connect}, async () => {
        const a = await addTable('a', 'Cities', valueData(1));
        const b = await addTable('b', 'Roads', valueData(2));
        const initial = {...INITIAL_VIS_STATE, datasets: {a, b}};
        fail = true;
        const state = await reduceAndRunTasks(initial, VisStateActions.removeDataset('a'));
        t.deepEqual(Object.keys(state.datasets), ['b'], `${failing}: the dataset leaves the map`);

        fail = false;
        await b.update(valueData(20));
        t.deepEqual(db.contents().Roads, [20], `${failing}: later imports are not blocked`);
      });
    }
  } finally {
    console.error = originalError;
  }
  t.end();
});

test('KeplerGlDuckDbTable -> a reader by name holds the table name only while it is loaded', async t => {
  drainTasksForTesting();
  for (const order of [
    ['q', 'a'],
    ['a', 'q']
  ]) {
    const db = tableStore();
    await withDatabase(db, async () => {
      const a = await addTable('a', 'Cities', valueData(1));
      const b = await addTable('b', 'Cities', valueData(2));
      const q = await addTable('q', 'My query', {...valueData(), duckdbTableName: 'Cities_1'});
      let state = {...INITIAL_VIS_STATE, datasets: {a, b, q}};
      for (const id of order) {
        state = await reduceAndRunTasks(state, VisStateActions.removeDataset(id));
      }
      t.deepEqual(db.contents(), {Cities: [2]}, `passes the label after removing ${order}`);
    });
  }
  t.end();
});

test('KeplerGlDuckDbTable -> replacing with a loaded dataset leaves no unused tables', async t => {
  drainTasksForTesting();
  const originalTable = getApplicationConfig().table;
  initApplicationConfig({table: KeplerGlDuckDbTable});
  try {
    for (const label of ['Roads', 'New roads']) {
      const db = tableStore();
      await withDatabase(db, async () => {
        const a = await addTable('a', 'Cities', valueData(1));
        const b = await addTable('b', 'Roads', valueData(2));
        const initial = keplerGlReducerCore(undefined, {type: 'init'});
        const state = await reduceAndRunTasks(
          {...initial, visState: {...initial.visState, datasets: {a, b}}},
          replaceDataInMap({
            datasetToReplaceId: 'a',
            datasetToUse: {info: {id: 'b', label, format: 'row'}, data: valueData(3)}
          }),
          keplerGlReducerCore
        );
        t.deepEqual(db.contents(), {[label]: [3]}, `keeps only the new table of ${label}`);
        await state.visState.datasets.b.dispose();
        t.deepEqual(db.contents(), {}, 'removing the replacement drops its table');
      });
    }
  } finally {
    initApplicationConfig({table: originalTable});
  }
  t.end();
});

test('KeplerGlDuckDbTable -> replacing a dataset passes its label to the new file', async t => {
  drainTasksForTesting();
  const originalTable = getApplicationConfig().table;
  const db = tableStore();
  initApplicationConfig({table: KeplerGlDuckDbTable});
  try {
    await withDatabase(db, async () => {
      for (const id of ['new', 'old']) {
        const old = await addTable('old', 'Cities', valueData(1));
        const initial = keplerGlReducerCore(undefined, {type: 'init'});
        const state = await reduceAndRunTasks(
          {...initial, visState: {...initial.visState, datasets: {old}}},
          replaceDataInMap({
            datasetToReplaceId: 'old',
            datasetToUse: {info: {id, label: 'Cities', format: 'row'}, data: valueData(2)}
          }),
          keplerGlReducerCore
        );
        t.deepEqual(Object.keys(state.visState.datasets), [id], `replaces the dataset with ${id}`);
        t.deepEqual(db.contents(), {Cities: [2]}, 'the label returns the rows of the new file');
        await state.visState.datasets[id].dispose();
        t.deepEqual(db.contents(), {}, 'no other table is left');
      }
    });
  } finally {
    initApplicationConfig({table: originalTable});
  }
  t.end();
});

test('KeplerGlDuckDbTable -> reloading a map after a reset keeps the new tables', async t => {
  drainTasksForTesting();
  const db = tableStore();
  await withDatabase(db, async () => {
    const a = await addTable('a', 'Cities', valueData(1));
    const b = await addTable('b', 'Roads', valueData(2));
    const state = {...INITIAL_VIS_STATE, datasets: {a, b}};
    // The import starts before the old tables are dropped.
    const reset = reduceAndRunTasks(state, {type: ActionTypes.RESET_MAP_CONFIG});
    const [reloaded] = await Promise.all([addTable('a', 'Cities', valueData(3)), reset]);
    t.deepEqual(db.contents(), {Cities: [3]}, 'drops the old tables and keeps the reloaded one');

    await a.dispose();
    t.deepEqual(db.contents(), {Cities: [3]}, 'disposing an old table again changes nothing');
    await reloaded.dispose();
    t.deepEqual(db.contents(), {}, 'the reloaded table can be dropped');
  });
  t.end();
});

test('KeplerGlDuckDbTable -> maps that share a dataset id share its SQL table', async t => {
  const db = tableStore();
  await withDatabase(db, async () => {
    const inFirstMap = await addTable('a', 'Cities', valueData(1));
    const inSecondMap = await addTable('a', 'Cities', valueData(1));
    // A map that is reset and loaded again updates the table it just disposed.
    await inFirstMap.dispose();
    await inFirstMap.update(valueData(2));
    await inSecondMap.dispose();
    t.deepEqual(db.contents(), {Cities: [2]}, 'keeps the table while one map still uses it');
    await inFirstMap.dispose();
    t.deepEqual(db.contents(), {}, 'drops the table with the last map');
  });
  t.end();
});

test('KeplerGlDuckDbTable -> adding a dataset again before it loads leaves no unused tables', async t => {
  drainTasksForTesting();
  const originalTable = getApplicationConfig().table;
  const db = tableStore();
  initApplicationConfig({table: KeplerGlDuckDbTable});
  const dataset = value => ({
    info: {id: 'a', label: 'Cities', format: 'row'},
    data: valueData(value)
  });
  try {
    await withDatabase(db, async () => {
      for (const adds of [[[1], [2], [3]], [[1, 2, 3]]]) {
        const started = adds.reduce(
          (state, values) =>
            visStateReducer(state, VisStateActions.updateVisData(values.map(dataset))),
          INITIAL_VIS_STATE
        );
        let state = await reduceAndRunTasks(started, {type: 'run the queued tasks'});
        t.deepEqual(db.contents(), {Cities: [3]}, 'the label returns the last rows');

        // A later update reuses the table that is already on the map.
        state = await reduceAndRunTasks(state, VisStateActions.updateVisData(dataset(4)));
        t.deepEqual(db.contents(), {Cities: [4]}, 'an update keeps the table');

        await reduceAndRunTasks(state, VisStateActions.removeDataset('a'));
        t.deepEqual(db.contents(), {}, 'removing the dataset drops its table');
      }
    });
  } finally {
    initApplicationConfig({table: originalTable});
  }
  t.end();
});

test('KeplerGlDuckDbTable -> a failed import gives its label back', async t => {
  const db = tableStore();
  await withDatabase(db, async () => {
    try {
      await addTable('a', 'Cities', {fields: [{name: 'value', type: 'unsupported'}], rows: [{}]});
      t.fail('the import should reject');
    } catch (error) {
      t.ok(/Unsupported field type/.test(error.message), 'reports the import error');
    }
    await addTable('b', 'Cities', valueData(2));
    t.deepEqual(db.contents(), {Cities: [2]}, 'the next dataset gets the label');
  });
  t.end();
});

test('KeplerGlDuckDbTable -> tiled and image datasets do not use the database', async t => {
  const cases = [
    ['vector-tile', [{name: 'height', type: 'real', format: ''}]],
    ['raster-tile', []],
    ['wms-tile', []],
    ['arcgis-image', []],
    ['tile-3d', []],
    ['bitmap', []],
    ['zarr', []]
  ];
  for (const [type, fields] of cases) {
    const metadata = {source: `https://example.com/${type}`};
    const table = new KeplerGlDuckDbTable({
      info: {id: 'tiles', label: 'Tiles', type},
      metadata
    });
    let connected = 0;
    await withDatabase(
      {
        connect: async () => {
          connected++;
          throw new Error('should not connect');
        }
      },
      async () => {
        await table.importData({data: {fields, rows: []}});
        t.equal(
          await table.update({fields, rows: []}),
          table,
          `${type}: returns the updated table`
        );
      }
    );
    t.equal(connected, 0, `${type}: never opens a connection`);
    t.deepEqual(
      table.fields.map(f => f.name),
      fields.map(f => f.name),
      `${type}: keeps the fields`
    );
    t.equal(table.length, 0, `${type}: has no rows`);
    t.equal(table.metadata.source, metadata.source, `${type}: keeps the metadata`);
  }
  t.end();
});

test('restoreGeoarrowMetadata -> names the geometry type of each column', t => {
  const list = type => new arrow.List(new arrow.Field('item', type));
  const point = new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()));
  const schema = new arrow.Schema([
    new arrow.Field('point', point),
    new arrow.Field('line', list(point)),
    new arrow.Field('polygon', list(list(point))),
    new arrow.Field('multipolygon', list(list(list(point)))),
    new arrow.Field('wkb', new arrow.Binary()),
    new arrow.Field('bytes', new arrow.Binary()),
    new arrow.Field('value', new arrow.Float64())
  ]);
  restoreGeoarrowMetadata({schema}, {wkb: 'geoarrow.wkb', value: 'geoarrow.wkb'});

  t.deepEqual(
    Object.fromEntries(schema.fields.map(f => [f.name, f.metadata.get('ARROW:extension:name')])),
    {
      point: 'geoarrow.point',
      line: 'geoarrow.linestring',
      polygon: 'geoarrow.polygon',
      multipolygon: 'geoarrow.multipolygon',
      wkb: 'geoarrow.wkb',
      bytes: undefined,
      value: undefined
    },
    'leaves columns without geometry alone'
  );
  t.end();
});

test('restoreGeoarrowMetadata -> uses a saved name only when it fits the column type', t => {
  const list = type => new arrow.List(new arrow.Field('item', type));
  const point = new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()));
  const line = list(point);
  const polygon = list(line);
  const cases = [
    ['multipoint', line, 'geoarrow.multipoint', 'geoarrow.multipoint'],
    ['multilinestring', polygon, 'geoarrow.multilinestring', 'geoarrow.multilinestring'],
    ['linestring', line, 'geoarrow.linestring', 'geoarrow.linestring'],
    ['unsaved_line', line, undefined, 'geoarrow.linestring'],
    ['unsaved_polygon', polygon, undefined, 'geoarrow.polygon'],
    ['geometry', line, 'geoarrow.wkb', 'geoarrow.linestring'],
    ['point_as_multipoint', point, 'geoarrow.multipoint', 'geoarrow.point'],
    ['polygon_as_multipoint', polygon, 'geoarrow.multipoint', 'geoarrow.polygon'],
    ['binary_as_multipoint', new arrow.Binary(), 'geoarrow.multipoint', undefined],
    ['number_as_multipoint', new arrow.Float64(), 'geoarrow.multipoint', undefined]
  ];
  const schema = new arrow.Schema(cases.map(([name, type]) => new arrow.Field(name, type)));
  const saved = Object.fromEntries(cases.flatMap(([name, , ext]) => (ext ? [[name, ext]] : [])));
  restoreGeoarrowMetadata({schema}, saved);

  cases.forEach(([name, , savedName, expected], i) => {
    t.equal(
      schema.fields[i].metadata.get('ARROW:extension:name'),
      expected,
      `${name}: saved ${savedName} gives ${expected}`
    );
  });
  t.end();
});

test('KeplerGlDuckDbTable -> Arrow import keeps multipoint and multilinestring columns', async t => {
  const list = type => new arrow.List(new arrow.Field('item', type));
  const point = new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()));
  const createTable = () =>
    new arrow.Table({
      // The name alone suggests WKB, so the saved extension has to win.
      geometry: arrow.vectorFromArray(
        [
          [
            [1, 2],
            [3, 4]
          ]
        ],
        list(point)
      ),
      routes: arrow.vectorFromArray(
        [
          [
            [
              [1, 2],
              [3, 4]
            ]
          ]
        ],
        list(list(point))
      )
    });
  const source = createTable();
  source.schema.fields[0].metadata.set('ARROW:extension:name', 'geoarrow.multipoint');
  source.schema.fields[1].metadata.set('ARROW:extension:name', 'geoarrow.multilinestring');
  const connection = {
    insertArrowTable: async () => undefined,
    query: async sql => {
      if (sql.startsWith('PRAGMA')) {
        return arrow.tableFromArrays({
          name: ['geometry', 'routes'],
          type: ['DOUBLE[2][]', 'DOUBLE[2][][]']
        });
      }
      // DuckDB returns the same columns without the extension names.
      return sql.startsWith('SELECT') ? createTable() : new arrow.Table();
    },
    close: async () => undefined
  };
  const table = new KeplerGlDuckDbTable({
    info: {id: 'native', label: 'Native'},
    metadata: {format: 'arrow'}
  });
  await withDatabase({connect: async () => connection}, () =>
    table.importData({data: {rows: source}})
  );

  t.deepEqual(
    table.fields.map(f => [f.name, f.type, f.metadata.get('ARROW:extension:name')]),
    [
      ['geometry', 'geoarrow', 'geoarrow.multipoint'],
      ['routes', 'geoarrow', 'geoarrow.multilinestring']
    ],
    'reads the geometry types saved before the import'
  );
  t.end();
});

let duckDbAdapter;

/** A real in-memory DuckDB, because mocks can't tell which values it is able to read. */
async function getDuckDb() {
  if (!duckDbAdapter) {
    const dist = path.dirname(require.resolve('@duckdb/duckdb-wasm/dist/duckdb-eh.wasm'));
    const bundle = name => ({mainModule: path.join(dist, `duckdb-${name}.wasm`), mainWorker: ''});
    const db = await duckdb.createDuckDB(
      {mvp: bundle('mvp'), eh: bundle('eh')},
      new duckdb.VoidLogger(),
      duckdb.NODE_RUNTIME
    );
    await db.instantiate(() => undefined);
    duckDbAdapter = {
      registerFileText: async (name, text) => db.registerFileText(name, text),
      connect: async () => {
        const c = db.connect();
        return {query: async sql => c.query(sql), close: async () => c.close()};
      }
    };
  }
  return duckDbAdapter;
}

test('KeplerGlDuckDbTable -> keeps polygons and aggregates from a spatial join', async t => {
  const polygons = [0, 2, 4].map(x => {
    const ring = [
      [x, 0],
      [x + 1, 0],
      [x, 1],
      [x, 0]
    ];
    return new Uint8Array(WKBWriter.encodeSync({type: 'Polygon', coordinates: [ring]}));
  });
  const metadata = new Map([['ARROW:extension:name', 'geoarrow.wkb']]);
  const left = new KeplerTable({info: {id: 'zones'}}).updateSchema({
    fields: [{name: '_geojson', type: 'geoarrow', metadata}],
    cols: [arrow.vectorFromArray(polygons, new arrow.Binary())]
  });
  const right = new KeplerTable({info: {id: 'points'}}).updateSchema(
    processCsvData('latitude,longitude,value\n0.2,0.2,3\n0.3,0.3,5\n0.2,2.2,7')
  );
  const {data} = spatialJoinDatasets(left, right, {
    leftGeo: {kind: 'geojson', fieldName: '_geojson'},
    rightGeo: {kind: 'latlng', latField: 'latitude', lngField: 'longitude'},
    aggregations: {value: 'sum'}
  });

  await withDatabase(await getDuckDb(), async () => {
    const table = await addTable('joined', 'Joined', data);
    t.equal(table.dataContainer.numRows(), 3, 'one row per polygon');
    t.deepEqual(
      polygons.map((_, i) => table.dataContainer.rowAsArray(i)),
      [
        [polygons[0], 2, 8],
        [polygons[1], 1, 7],
        [polygons[2], 0, null]
      ],
      'keeps WKB, point count and sum even for an unmatched polygon'
    );
    await table.dispose();
  });
  t.end();
});

/** Load data into DuckDB and return the values of its first column and the logged warnings. */
async function loadFirstColumn(getData, format = 'row') {
  const originalWarn = Console.warn;
  const warnings = [];
  Console.warn = message => warnings.push(message);
  try {
    return await withDatabase(await getDuckDb(), async () => {
      const table = new KeplerGlDuckDbTable({
        info: {id: 'csv-values', label: 'CSV values'},
        metadata: {format}
      });
      const {cols} = await table.createTableAndGetArrow(await getData());
      await table.dispose();
      return {values: Array.from(cols[0]), warnings};
    });
  } finally {
    Console.warn = originalWarn;
  }
}

const loadCsvColumn = values =>
  loadFirstColumn(() => processCsvRowObject(values.map((value, i) => ({value, i: String(i)}))));

const repeat = (value, count = 60) => Array.from({length: count}, () => value);

test('KeplerGlDuckDbTable -> loads CSV dates in the format of their field', async t => {
  const sep17 = Date.UTC(2016, 8, 17);
  const oct5 = Date.UTC(2016, 9, 5);
  const cases = [
    ['US dates', ['09/17/2016', null, '10/05/2016'], [sep17, null, oct5]],
    ['US dates with a two-digit year', ['9/17/16', '10/5/16'], [sep17, oct5]],
    ['day-first dates', ['05/10/2016', '17/09/2016'], [oct5, sep17]],
    ['ISO dates', ['2016-09-17', '2016-10-05'], [sep17, oct5]],
    ['year-first dates with slashes', ['2016/09/17', '2016/10/05'], [sep17, oct5]],
    [
      'a late ISO date among US dates',
      [...repeat('09/17/2016'), '2016-10-05'],
      [...repeat(sep17), oct5]
    ],
    [
      'ISO date-times',
      ['2016-09-17 10:00:00', '2016-10-05 00:00:00'],
      [sep17 + 10 * 3600 * 1000, oct5]
    ]
  ];
  for (const [name, input, expected] of cases) {
    const {values, warnings} = await loadCsvColumn(input);
    t.deepEqual(values, expected, `loads ${name}`);
    t.deepEqual(warnings, [], `does not warn about ${name}`);
  }
  t.end();
});

const dayFirstTimes = ['05/06/2016 10:00:00', '17/09/2016 11:30:00'];

test('KeplerGlDuckDbTable -> keeps CSV dates as text when the field format cannot read them', async t => {
  const cases = [
    ['US date-times', ['09/17/2016 10:00', '10/05/2016 11:30']],
    // Kepler detects these as strings without a format.
    ['dates with dashes', ['17-09-2016', '18-10-2016']],
    ['dates with dots', ['17.09.2016', '18.10.2016']]
  ];
  for (const [name, input] of cases) {
    const {values, warnings} = await loadCsvColumn(input);
    t.deepEqual(values, input, `keeps ${name}`);
    t.deepEqual(warnings, [], `does not warn about ${name}`);
  }

  // Set the format, so that these don't depend on what Kepler detects.
  const field = {name: 'value', type: 'timestamp', format: 'M/D/YYYY H:m:s'};
  for (const [name, input] of [
    ['AM and PM that the format lacks', ['09/17/2016 10:00:00 PM', '10/18/2016 11:30:00 AM']],
    ['day-first date-times with a month-first format', dayFirstTimes]
  ]) {
    const {values, warnings} = await loadFirstColumn(() => ({
      fields: [{...field, duckDBColumnType: 'TIMESTAMP'}],
      rows: input.map(value => [value])
    }));
    t.deepEqual(values, input, `keeps ${name}`);
    t.deepEqual(warnings, [], `does not warn about ${name}`);
  }
  const pasted = await loadFirstColumn(
    () => ({fields: [field], rows: dayFirstTimes.map(value => [value])}),
    'csv'
  );
  t.deepEqual(pasted.values, dayFirstTimes, 'keeps unreadable pasted timestamps');
  t.end();
});

test('KeplerGlDuckDbTable -> loads stray text after the CSV sample as empty values', async t => {
  const day = Date.UTC(2020, 0, 1);
  const cases = [
    // [name, sampled value, later values, loaded sample, loaded later values, warned count]
    ['N/A in integers', '7', ['N/A', '8', 'N/A'], 7, [null, 8, null], 2],
    ['a blank in integers', '7', [' ', null, '8'], 7, [null, null, 8], 1],
    ['N/A in decimals', '1.5', ['N/A', '-2.5'], 1.5, [null, -2.5], 1],
    ['an unknown date', '2020-01-01', ['unknown', '2020-01-01'], day, [null, day], 1],
    ['an unknown US date', '01/01/2020', ['unknown', '01/01/2020'], day, [null, day], 1],
    ['a month that contains text', '01/01/2020', ['TBD 10/2020'], day, [null], 1],
    ['a US date without a year', '01/01/2020', ['09/17'], day, [null], 1],
    ['a US date with extra parts', '01/01/2020', ['1/2/3/2020'], day, [null], 1],
    ['a day-first date among US dates', '01/01/2020', ['13/01/16'], day, [null], 1],
    ['a US date with a time', '01/01/2020', ['01/01/2020 10:00'], day, [day], 0],
    ['an impossible date', '2020-01-01', ['2020-02-30'], day, [null], 1],
    ['integers', '7', ['-8', '2147483647', ' 9'], 7, [-8, 2147483647, 9], 0],
    ['late decimals', '7', ['2.25'], 7, [2.25], 0],
    ['exponents', '1.5', ['1e3', '2.5E-1'], 1.5, [1000, 0.25], 0],
    ['signs and grouped digits', '7', ['+8', '1,234'], 7, [8, 1234], 0]
  ];
  for (const [name, sampled, later, loadedSample, loadedLater, count] of cases) {
    const {values, warnings} = await loadCsvColumn([...repeat(sampled), ...later]);
    t.deepEqual(values, [...repeat(loadedSample), ...loadedLater], `loads ${name}`);
    t.equal(warnings.length, count ? 1 : 0, `warns at most once about ${name}`);
    if (count) t.ok(warnings[0].includes(`${count} value(s)`), `reports the count for ${name}`);
  }
  t.end();
});

test('KeplerGlDuckDbTable -> loads non-ISO dates from pasted CSV and saved maps', async t => {
  const dates = [...repeat('09/17/2016'), '10/05/2016', 'unknown'];
  const expected = [...repeat(Date.UTC(2016, 8, 17)), Date.UTC(2016, 9, 5), null];

  const pasted = await loadFirstColumn(() => processCsvData(['day', ...dates].join('\n')), 'csv');
  t.deepEqual(pasted.values, expected, 'loads pasted dates');
  t.equal(pasted.warnings.length, 1, 'warns about the unknown pasted date');

  const times = [...repeat('2023-01-15 10:30:00'), 'unknown', '2023-01-15T12:30:00+02:00'];
  const time = Date.UTC(2023, 0, 15, 10, 30);
  const pastedTimes = await loadFirstColumn(
    () => processCsvData(['time', ...times].join('\n')),
    'csv'
  );
  t.deepEqual(pastedTimes.values, [...repeat(time), null, time], 'loads pasted timestamps');
  t.equal(pastedTimes.warnings.length, 1, 'warns about the unknown pasted timestamp');

  const saved = await loadFirstColumn(async () => {
    const {datasets} = await processKeplerglJSONforDuckDb({
      datasets: [
        {
          version: 'v1',
          data: {
            id: 'saved',
            label: 'Saved',
            fields: [{name: 'day', type: 'date', format: 'M/D/YYYY', analyzerType: 'DATE'}],
            allData: dates.map(date => [date])
          }
        }
      ],
      config: {version: 'v1', config: {}}
    });
    return datasets[0].data;
  });
  t.deepEqual(saved.values, expected, 'loads saved dates');
  t.end();
});

test('KeplerGlDuckDbTable -> still rejects text that does not fit a declared field type', async t => {
  try {
    await loadFirstColumn(() => ({fields: [{name: 'a', type: 'integer'}], rows: [['x']]}));
    t.fail('should reject the import');
  } catch (error) {
    t.ok(/Failed to cast/.test(error.message), 'reports the DuckDB error');
  }
  t.end();
});
