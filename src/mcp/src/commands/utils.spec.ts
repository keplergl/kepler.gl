// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Field, List, Table, Type, Utf8, vectorFromArray} from 'apache-arrow';
import {
  LLM_PREVIEW_MAX_TOTAL_LENGTH,
  arrowTableToObjects,
  convertArrowRowToObject,
  formatResultsForLLM,
  getValuesFromDataset,
  isObjectColumn,
  restoreObjectColumns,
  stringifyObjectColumn,
  tableToLLMResult
} from './utils';

describe('arrowTableToObjects', () => {
  it('resolves Decimal columns to numbers using the declared scale', () => {
    const table = {
      toArray: () => [
        {toJSON: () => ({amount: {0: 123, 1: 0, 2: 0, 3: 0}, name: 'a'})},
        {toJSON: () => ({amount: {0: 456, 1: 0, 2: 0, 3: 0}, name: 'b'})}
      ],
      schema: {
        fields: [
          {name: 'amount', type: {typeId: Type.Decimal, scale: 2}},
          {name: 'name', type: {typeId: Type.Utf8}}
        ]
      }
    };
    expect(arrowTableToObjects(table as any)).toEqual([
      {amount: 1.23, name: 'a'},
      {amount: 4.56, name: 'b'}
    ]);
  });

  it("handles negative Decimal values (two's-complement 128-bit words)", () => {
    const table = {
      toArray: () => [
        {
          toJSON: () => ({
            amount: {0: 0xffffff85, 1: 0xffffffff, 2: 0xffffffff, 3: 0xffffffff}
          })
        }
      ],
      schema: {fields: [{name: 'amount', type: {typeId: Type.Decimal, scale: 2}}]}
    };
    expect(arrowTableToObjects(table as any)).toEqual([{amount: -1.23}]);
  });

  it('normalizes Decimal BigNums that arrive as Uint32Array views', () => {
    const table = {
      toArray: () => [{toJSON: () => ({amount: new Uint32Array([123, 0, 0, 0])})}],
      schema: {fields: [{name: 'amount', type: {typeId: Type.Decimal, scale: 2}}]}
    };
    expect(arrowTableToObjects(table as any)).toEqual([{amount: 1.23}]);
  });
});

describe('object-column stringify/restore', () => {
  it('isObjectColumn detects object values but ignores null/undefined', () => {
    expect(isObjectColumn([1, 2, 3])).toBe(false);
    expect(isObjectColumn([{a: 1}])).toBe(true);
    expect(isObjectColumn([null, undefined])).toBe(false);
  });

  it('stringifyObjectColumn serializes objects and passes primitives through', () => {
    expect(stringifyObjectColumn([{a: 1}, null, 'x', 5])).toEqual(['{"a":1}', null, 'x', 5]);
    // no object values → returned unchanged (same reference)
    const primitives = [1, 2, 3];
    expect(stringifyObjectColumn(primitives)).toBe(primitives);
  });

  it('restoreObjectColumns parses JSON strings back to objects/arrays', () => {
    const rows = [
      {_geojson: '{"type":"Point","coordinates":[1,2]}', name: 'a'},
      {_geojson: '[1,2,3]', name: 'b'}
    ];
    restoreObjectColumns(rows, ['_geojson']);
    expect(rows[0]._geojson).toEqual({type: 'Point', coordinates: [1, 2]});
    expect(rows[1]._geojson).toEqual([1, 2, 3]);
  });

  it('restoreObjectColumns leaves non-JSON and primitive-parsing strings as-is', () => {
    const rows = [
      {_geojson: 'not json', name: 'a'},
      // JSON.parse('42') → number 42, but only object/array values are restored
      {_geojson: '42', name: 'b'}
    ];
    restoreObjectColumns(rows, ['_geojson']);
    expect(rows[0]._geojson).toBe('not json');
    expect(rows[1]._geojson).toBe('42');
  });
});

describe('convertArrowRowToObject', () => {
  it('converts nested Arrow values to plain JSON', () => {
    const table = new Table({
      id: vectorFromArray([9007199254740993n]),
      place: vectorFromArray([{name: 'Park', visits: 12n}]),
      tags: vectorFromArray([['a', 'b']], new List(new Field('item', new Utf8())))
    });
    const row = convertArrowRowToObject(table.get(0));

    // BigInt values become strings, so that large ids stay exact.
    expect(row).toEqual({
      id: '9007199254740993',
      place: {name: 'Park', visits: '12'},
      tags: ['a', 'b']
    });
    expect(() => JSON.stringify(row)).not.toThrow();
  });

  it('converts the rows of an array and keeps other values', () => {
    const row = {toJSON: () => ({items: [{toJSON: () => ({a: 1n})}, 2]})};
    expect(convertArrowRowToObject([row, null])).toEqual([{items: [{a: '1'}, 2]}, null]);
    expect(convertArrowRowToObject('text')).toBe('text');

    const plain = {a: 1};
    expect(convertArrowRowToObject(plain)).toBe(plain);
  });
});

describe('getValuesFromDataset', () => {
  const field = {name: 'height', type: 'real'};
  const datasets: any = {
    d1: {
      label: 'Trees',
      length: 2,
      fields: [field],
      getValue: (name: string, row: number) => `${name}-${row}`
    },
    tiles: {label: 'Buildings', type: 'vector-tile', fields: [field]}
  };
  const tileLayer = (tiles: unknown): any => ({
    type: 'vectorTile',
    config: {dataId: 'tiles'},
    accessRowValue: () => (f: {name: string}, row: any) => row.properties[f.name],
    tileDataset: {getTiles: () => tiles}
  });
  const feature = (height: number | null) => ({properties: {height}});

  it.each(['d1', 'Trees'])('finds a dataset by id or label: %s', name => {
    expect(getValuesFromDataset(datasets, [], name, 'height')).toEqual(['height-0', 'height-1']);
  });

  it('names the missing dataset or field', () => {
    expect(() => getValuesFromDataset(datasets, [], 'Rivers', 'height')).toThrow(
      'Dataset Rivers not found'
    );
    expect(() => getValuesFromDataset(datasets, [], 'Trees', 'age')).toThrow(
      'Field age not found in dataset Trees'
    );
  });

  it('reads vector tile values from the loaded tiles and skips nulls', () => {
    const layer = tileLayer([
      {content: [feature(1), feature(null), feature(3)]},
      {content: {shape: 'geojson-table', features: [feature(4)]}},
      // Still loading
      {content: null},
      {}
    ]);
    expect(getValuesFromDataset(datasets, [layer], 'Buildings', 'height')).toEqual([1, 3, 4]);
  });

  it.each([
    ['no layer shows the tiles', []],
    ['another layer type shows them', [{type: 'point', config: {dataId: 'tiles'}}]],
    ['the tiles are not loaded', [{...tileLayer([]), tileDataset: undefined}]]
  ])('returns no vector tile values when %s', (_reason, layers) => {
    expect(getValuesFromDataset(datasets, layers as any, 'Buildings', 'height')).toEqual([]);
  });
});

describe('previews for the LLM', () => {
  it('formats every kind of cell as readable text', () => {
    const preview = tableToLLMResult([
      {
        empty: null,
        big: 12n,
        bytes: new Uint8Array(3),
        buffer: new ArrayBuffer(4),
        list: [1n, {a: 1}],
        object: {count: 5n}
      }
    ]);
    expect(preview.split('\n')).toEqual([
      '| empty | big | bytes | buffer | list | object |',
      '| --- | --- | --- | --- | --- | --- |',
      '|  | 12 | <3 bytes> | <4 bytes> | 1, {"a":1} | {"count":"5"} |'
    ]);
  });

  it('formats an object that cannot be serialized', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(tableToLLMResult([{circular}])).toContain('| [object Object] |');
  });

  it('shortens long values and long tables', () => {
    expect(tableToLLMResult([{a: 'x'.repeat(20)}], 1000, 5)).toContain('| xxxxx... |');

    const rows = Array.from({length: 200}, (_, i) => ({a: `row ${i}`, b: 'x'.repeat(40)}));
    const preview = tableToLLMResult(rows);
    expect(preview.length).toBeLessThanOrEqual(LLM_PREVIEW_MAX_TOTAL_LENGTH);
    expect(preview.endsWith('\n...')).toBe(true);
    expect(preview).toContain('| row 0 |');

    // A single row can be longer than the whole budget.
    const wide = tableToLLMResult([{a: 'x'.repeat(500)}], 120, 500);
    expect(wide).toHaveLength(120);
    expect(wide.endsWith('x\n...')).toBe(true);
  });

  it('says when there are no rows', () => {
    expect(tableToLLMResult([])).toBe('No rows returned');
  });

  it('previews the first rows with decimals as numbers', () => {
    const result = {
      toArray: () => [1, 2, 3].map(i => ({toJSON: () => ({amount: {0: i * 100, 1: 0}})})),
      schema: {fields: [{name: 'amount', type: {typeId: Type.Decimal, scale: 2}}]}
    };
    const amounts = (rows?: number) => formatResultsForLLM(result, rows).split('\n').slice(2);

    expect(amounts(2)).toEqual(['| 1 |', '| 2 |']);
    expect(amounts()).toHaveLength(3);
  });
});
