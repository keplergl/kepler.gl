// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {
  columnTypeToFieldType,
  consolidateFieldTypes,
  extendFieldsWithDuckDBColumnType,
  fieldTypeToColumnType,
  processCsvRowObject,
  processGeojson,
  processKeplerglJSONforDuckDb
} from './data-processor';

const originalDatabase = getApplicationConfig().database;

function configureSchema(columns: {name: string; type: string}[]) {
  const columnType = new arrow.List(
    new arrow.Field(
      'item',
      new arrow.Struct([
        new arrow.Field('name', new arrow.Utf8()),
        new arrow.Field('type', new arrow.Utf8())
      ])
    )
  );
  const query = jest.fn().mockResolvedValue(
    new arrow.Table({
      Columns: arrow.vectorFromArray([columns], columnType)
    })
  );
  const registerFileText = jest.fn().mockResolvedValue(undefined);
  const connect = jest.fn().mockResolvedValue({query});
  initApplicationConfig({database: {connect, registerFileText} as any});
  return {query, registerFileText, connect};
}

afterEach(() => {
  initApplicationConfig({database: originalDatabase});
  jest.restoreAllMocks();
});

it('does not open a database for missing or empty CSV input', async () => {
  const {connect} = configureSchema([]);
  for (const rows of [null, undefined, [], {}]) {
    expect(await processCsvRowObject(rows as any)).toEqual({fields: [], rows: []});
  }
  expect(connect).not.toHaveBeenCalled();
});

it('normalizes CSV null markers without dropping zero, false or similar text', async () => {
  const {registerFileText, query} = configureSchema([
    {name: 'id', type: 'INTEGER'},
    {name: 'value', type: 'VARCHAR'}
  ]);
  const values = ['null', 'NULL', 'Null', 'NaN', '/N', '', null, '0', 'false', 'null island'];
  const rows = values.map((value, i) => ({id: String(i), value}));
  const result = await processCsvRowObject(rows);
  expect(result.rows).toEqual([
    ...values.slice(0, 7).map((_, i) => ({id: String(i), value: null})),
    {id: '7', value: '0'},
    {id: '8', value: 'false'},
    {id: '9', value: 'null island'}
  ]);
  expect(result.fields.map(field => [field.name, (field as any).duckDBColumnType])).toEqual([
    ['id', 'INTEGER'],
    ['value', 'VARCHAR']
  ]);
  const [filename, contents] = registerFileText.mock.calls[0];
  expect(contents).toContain('id,value\n');
  expect(contents).toMatch(/,0\n/);
  expect(query.mock.calls[0][0]).toContain(filename);
});

it('retains analyzer timestamp semantics while attaching DuckDB inference by column name', () => {
  const fields = [
    {name: 'time', type: 'timestamp', format: 'YYYY-M-D H:m:s', custom: 'kept'},
    {name: 'name', type: 'string'},
    {name: 'unknown', type: 'string'}
  ];
  const snapshot = JSON.parse(JSON.stringify(fields));
  const result = consolidateFieldTypes(fields, {name: 'VARCHAR', time: 'TIMESTAMP'});
  expect(result).toEqual([
    {...fields[0], duckDBColumnType: 'TIMESTAMP'},
    {...fields[1], duckDBColumnType: 'VARCHAR'},
    {...fields[2], duckDBColumnType: undefined}
  ]);
  expect(fields).toEqual(snapshot);
  expect(result[0]).not.toBe(fields[0]);
});

it('propagates schema-query failures rather than returning partially inferred fields', async () => {
  const {query} = configureSchema([{name: 'id', type: 'INTEGER'}]);
  const error = new Error('schema query failed');
  query.mockRejectedValueOnce(error);
  await expect(processCsvRowObject([{id: '1'}])).rejects.toBe(error);
});

it('maps supported field types and applies overrides without mutating field descriptors', async () => {
  const pairs = [
    ['boolean', 'BOOLEAN'],
    ['date', 'DATE'],
    ['integer', 'INTEGER'],
    ['real', 'DOUBLE'],
    ['string', 'VARCHAR'],
    ['timestamp', 'TIMESTAMP'],
    ['geojson', 'GEOMETRY']
  ];
  const fields = pairs.map(([type], index) => ({name: `field${index}`, type}));
  for (const [type, columnType] of pairs) {
    expect(fieldTypeToColumnType(type)).toBe(columnType);
    expect(columnTypeToFieldType(columnType)).toBe(type);
  }
  const result = await extendFieldsWithDuckDBColumnType(fields as any, {INTEGER: 'BIGINT'});
  expect(result.map(field => (field as any).duckDBColumnType)).toEqual(
    pairs.map(([, columnType]) => (columnType === 'INTEGER' ? 'BIGINT' : columnType))
  );
  expect(fields.every(field => !('duckDBColumnType' in field))).toBe(true);
});

it('reads both 32-bit and 64-bit column types as numeric fields', () => {
  expect(['INTEGER', 'BIGINT'].map(columnTypeToFieldType)).toEqual(['integer', 'integer']);
  expect(['FLOAT', 'DOUBLE'].map(columnTypeToFieldType)).toEqual(['real', 'real']);
});

it('detects CSV numbers with types that keep their values', async () => {
  const {query} = configureSchema([
    {name: 'latitude', type: 'DOUBLE'},
    {name: 'tract', type: 'BIGINT'}
  ]);
  const rows = [
    {latitude: '37.752', tract: '42003459202'},
    {latitude: '', tract: 'null'}
  ];
  const result = await processCsvRowObject(rows);

  const candidates = query.mock.calls[0][0].match(/auto_type_candidates = \[(.*)\]/)[1];
  expect(candidates).toContain("'DOUBLE'");
  expect(candidates).toContain("'BIGINT'");
  // A 32-bit FLOAT candidate would store 37.752 as 37.75199890136719.
  expect(candidates).not.toContain("'FLOAT'");
  expect(result.fields.map(field => (field as any).duckDBColumnType)).toEqual(['DOUBLE', 'BIGINT']);
  expect(result.rows).toEqual([
    {latitude: '37.752', tract: '42003459202'},
    {latitude: null, tract: null}
  ]);
});

it('reads CSV numbers that DuckDB keeps as text as string fields', async () => {
  configureSchema([
    {name: 'grouped', type: 'VARCHAR'},
    {name: 'groupedDecimal', type: 'VARCHAR'},
    {name: 'code', type: 'VARCHAR'},
    {name: 'count', type: 'INTEGER'},
    {name: 'ratio', type: 'DOUBLE'}
  ]);
  const rows = [
    {grouped: '1,234', groupedDecimal: '1,234.5', code: '01001', count: '1', ratio: '1.5'},
    {grouped: '2,345', groupedDecimal: '2,345.25', code: '02345', count: '20', ratio: '-2.25'}
  ];
  const expectedRows = rows.map(row => ({...row}));
  const result = await processCsvRowObject(rows);

  const text = {type: 'string', analyzerType: 'STRING', format: '', duckDBColumnType: 'VARCHAR'};
  expect(result.fields).toMatchObject([
    {name: 'grouped', ...text},
    {name: 'groupedDecimal', ...text},
    {name: 'code', ...text},
    {name: 'count', type: 'integer', analyzerType: 'INT', duckDBColumnType: 'INTEGER'},
    {name: 'ratio', type: 'real', analyzerType: 'FLOAT', duckDBColumnType: 'DOUBLE'}
  ]);
  expect(result.rows).toEqual(expectedRows);
});

it('keeps the analyzed type of other CSV columns that DuckDB keeps as text', async () => {
  const row = {
    time: '2016-10-01 09:41:39+05:00',
    flag: 'true',
    shape: 'POINT (1 2)',
    hex: '8a2a1072b59ffff'
  };
  configureSchema(Object.keys(row).map(name => ({name, type: 'VARCHAR'})));
  const result = await processCsvRowObject([row]);

  expect(result.fields).toMatchObject([
    {name: 'time', type: 'timestamp', format: 'YYYY-M-D HH:mm:ssZZ', duckDBColumnType: 'VARCHAR'},
    {name: 'flag', type: 'boolean', duckDBColumnType: 'VARCHAR'},
    {name: 'shape', type: 'geojson', duckDBColumnType: 'VARCHAR'},
    {name: 'hex', type: 'h3', duckDBColumnType: 'VARCHAR'}
  ]);
});

it('keeps numeric field types when extending fields stored as text', async () => {
  const fields = [
    {name: 'count', type: 'integer', analyzerType: 'INT', format: ''},
    {name: 'ratio', type: 'real', analyzerType: 'FLOAT', format: ''}
  ];
  const expected = fields.map(field => ({...field, duckDBColumnType: 'VARCHAR'}));
  expect(consolidateFieldTypes(fields, {count: 'VARCHAR', ratio: 'VARCHAR'})).toEqual(expected);
  expect(
    await extendFieldsWithDuckDBColumnType(fields as any, {INTEGER: 'VARCHAR', DOUBLE: 'VARCHAR'})
  ).toEqual(expected);
});

it('samples cells and headers with line breaks, quotes and commas as standard CSV', async () => {
  const quotedHeader = 'the "note",\r\nlong';
  const {registerFileText, query} = configureSchema([
    {name: 'id', type: 'INTEGER'},
    {name: quotedHeader, type: 'VARCHAR'},
    {name: 'big', type: 'BIGINT'}
  ]);
  const notes = ['plain', 'two\nlines', 'two\r\nlines', 'two\rlines', '5" pipe', 'say "hi", ok'];
  const rows = notes.map((note, i) => ({
    id: String(i),
    [quotedHeader]: note,
    big: '1700000000000'
  }));
  const result = await processCsvRowObject(rows);

  expect(registerFileText.mock.calls[0][1]).toBe(
    [
      'id,"the ""note"",\r\nlong",big\n',
      '0,plain,1700000000000\n',
      '1,"two\nlines",1700000000000\n',
      '2,"two\r\nlines",1700000000000\n',
      '3,"two\rlines",1700000000000\n',
      '4,"5"" pipe",1700000000000\n',
      '5,"say ""hi"", ok",1700000000000\n'
    ].join('')
  );
  // DuckDB would otherwise take the CRLF in the header for the row separator.
  expect(query.mock.calls[0][0]).toContain("new_line = '\\n'");
  expect(result.fields.map(field => [field.name, (field as any).duckDBColumnType])).toEqual([
    ['id', 'INTEGER'],
    [quotedHeader, 'VARCHAR'],
    ['big', 'BIGINT']
  ]);
  // Only the sample is escaped, not the imported values.
  expect(result.rows.map(row => row[quotedHeader])).toEqual(notes);
});

it.each(['h3', 'array', 'object', 'point'])('stores %s fields as text', type => {
  expect(fieldTypeToColumnType(type)).toBe('VARCHAR');
});

it('returns null for unsupported type mappings rather than inventing a database type', () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(fieldTypeToColumnType('unsupported')).toBeNull();
  expect(columnTypeToFieldType('unsupported')).toBeNull();
});

it('normalizes geometry and features into GeoJSON collections without flattening properties', () => {
  const geometry = {type: 'Point', coordinates: [12, 34, 56]};
  const feature = {type: 'Feature', geometry, properties: {name: 'place', value: 0}};
  for (const input of [geometry, feature, {type: 'FeatureCollection', features: [feature]}]) {
    const result = processGeojson(input);
    expect(result.rows).toMatchObject({type: 'FeatureCollection', features: [{geometry}]});
    expect(result).not.toHaveProperty('fields');
  }
  expect(processGeojson(feature).rows).toMatchObject({
    features: [{properties: feature.properties}]
  });
});

it('rejects invalid GeoJSON and accepts an empty collection', () => {
  expect(() => processGeojson({hello: 'world'})).toThrow('not a valid GeoJSON');
  expect(processGeojson({type: 'FeatureCollection', features: []}).rows).toEqual({
    type: 'FeatureCollection',
    features: []
  });
});

it('adds DuckDB schema to saved maps without changing saved field semantics', async () => {
  const {query} = configureSchema([{name: 'time', type: 'VARCHAR'}]);
  const result = await processKeplerglJSONforDuckDb({
    datasets: [
      {
        version: 'v1',
        data: {
          id: 'saved',
          label: 'Saved',
          color: [1, 2, 3],
          fields: [{name: 'time', type: 'timestamp', format: 'YYYY-M-D H:m:s'}],
          allData: [['2020-01-01 00:00:00']]
        }
      }
    ],
    config: {version: 'v1', config: {}}
  });
  expect(query).toHaveBeenCalledTimes(1);
  expect(result?.datasets?.[0].data.fields[0]).toMatchObject({
    name: 'time',
    type: 'timestamp',
    format: 'YYYY-M-D H:m:s',
    duckDBColumnType: 'VARCHAR'
  });
  expect(result?.datasets?.[0].data.rows).toEqual([['2020-01-01 00:00:00']]);
});

it('keeps saved numeric field types when DuckDB detects their values as text', async () => {
  configureSchema([{name: 'code', type: 'VARCHAR'}]);
  const result = await processKeplerglJSONforDuckDb({
    datasets: [
      {
        version: 'v1',
        data: {
          id: 'saved',
          label: 'Saved',
          color: [1, 2, 3],
          fields: [{name: 'code', type: 'integer', format: ''}],
          allData: [['01001']]
        }
      }
    ],
    config: {version: 'v1', config: {}}
  });
  expect(result?.datasets?.[0].data.fields[0]).toMatchObject({
    name: 'code',
    type: 'integer',
    duckDBColumnType: 'VARCHAR'
  });
});

it('uses saved types for empty maps and does not query the database', async () => {
  const {connect} = configureSchema([]);
  const result = await processKeplerglJSONforDuckDb({
    datasets: [
      {
        version: 'v1',
        data: {
          id: 'empty',
          label: 'Empty',
          color: [1, 2, 3],
          fields: [{name: 'id', type: 'integer'}],
          allData: []
        }
      }
    ],
    config: {version: 'v1', config: {}}
  });
  expect(result?.datasets?.[0].data.fields[0]).toMatchObject({
    name: 'id',
    type: 'integer',
    duckDBColumnType: 'INTEGER'
  });
  expect(connect).not.toHaveBeenCalled();
  expect(await processKeplerglJSONforDuckDb(null)).toBeNull();
});
