// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import {GEOARROW_METADATA_KEY} from '@kepler.gl/constants';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {KeplerTable} from '@kepler.gl/table';

import {
  processArrowBatches,
  processCsvData,
  processGeojson,
  processRowObject
} from './data-processor';
import {
  getGeoJsonFromLoaderResult,
  isFeature,
  isFeatureCollection,
  isGeoJson,
  isGeoJsonFeatureArray,
  processFileData
} from './file-handler';
import {KeplerCSVLoader} from './kepler-csv-loader';

// Check the narrowed type at compile time and the predicate at runtime.
function expectGuardAccepts<T>(guard: (input: unknown) => input is T, input: NoInfer<T>) {
  expect(guard(input)).toBe(true);
}

test('loader results and type guards accept features with null geometry', () => {
  const feature = {type: 'Feature', geometry: null, properties: null} as const;
  const collection = {type: 'FeatureCollection' as const, features: [feature]};
  const expected: ReturnType<typeof getGeoJsonFromLoaderResult>[] = [feature, collection];
  expect([getGeoJsonFromLoaderResult(feature), getGeoJsonFromLoaderResult([feature])]).toEqual(
    expected
  );
  expect(isFeature({type: 'Feature', geometry: null, title: 'Map search'})).toBe(false);

  expectGuardAccepts(isFeature, feature);
  expectGuardAccepts(isFeatureCollection, collection);
  expectGuardAccepts(isGeoJsonFeatureArray, collection.features);
  expectGuardAccepts(isGeoJson, feature);
  expectGuardAccepts(isGeoJson, collection);
});

describe('GeoParquet native encodings', () => {
  const xy = new arrow.Struct(
    ['x', 'y'].map(name => new arrow.Field(name, new arrow.Float64(), true))
  );
  const list = (type: arrow.DataType) => new arrow.List(new arrow.Field('element', type, true));
  const p = (x: number, y: number) => ({x, y});
  const ring = (x: number) => [p(x, 0), p(x + 2, 0), p(x + 2, 2), p(x, 0)];

  // One record batch per row group, without GeoArrow extension names.
  function geoParquetBatches(type: arrow.DataType, rowGroups: unknown[][], column: object) {
    const metadata = new Map([
      [
        'geo',
        JSON.stringify({version: '1.1.0', primary_column: 'geometry', columns: {geometry: column}})
      ]
    ]);
    const schema = new arrow.Schema([new arrow.Field('geometry', type, true)], metadata);
    return rowGroups.map(rows => {
      const {data} = new arrow.Table({geometry: arrow.vectorFromArray(rows, type)}).batches[0];
      return new arrow.RecordBatch(schema, data);
    });
  }

  async function load(batches: arrow.RecordBatch[]) {
    const [file] = await processFileData({
      content: {data: batches, fileName: 'native.parquet'},
      fileCache: []
    });
    const dataset = new KeplerTable({info: {id: 'native'}, color: [0, 0, 0]} as any);
    await dataset.importData({data: file.data as any});
    return dataset;
  }

  afterEach(() => jest.restoreAllMocks());

  test.each([
    ['point', xy, p(1, 2), p(3, 4), [1, 2, NaN, NaN, 3, 4]],
    ['multipoint', list(xy), [p(1, 2), p(5, 6)], [p(3, 4)], [1, 2, 5, 6, 3, 4]],
    ['linestring', list(xy), [p(1, 2), p(5, 6)], [p(3, 4), p(7, 8)], null],
    ['polygon', list(list(xy)), [ring(0)], [ring(10)], null],
    ['multilinestring', list(list(xy)), [ring(0), ring(5)], [ring(10)], null],
    ['multipolygon', list(list(list(xy))), [[ring(0)], [ring(5)]], [[ring(10)]], null]
  ])('draws %s columns', async (encoding, type, first, last, positions) => {
    const dataset = await load(geoParquetBatches(type, [[first, null], [last]], {encoding}));
    const [field] = dataset.fields;
    expect(field.type).toBe('geoarrow');
    expect(field.metadata?.get(GEOARROW_METADATA_KEY)).toBe(`geoarrow.${encoding}`);

    const {GeojsonLayer, PointLayer} = KeplerGlLayers as any;
    const suggested = [GeojsonLayer, PointLayer].flatMap(
      Layer => Layer.findDefaultLayerProps(dataset, []).props
    );
    expect(suggested).toHaveLength(1);

    const layer = new GeojsonLayer({dataId: dataset.id});
    layer.config.columns.geojson = {value: 'geometry', fieldIdx: 0};
    layer.updateLayerMeta(dataset);
    const drawn = layer.dataToFeature.flatMap(({points, lines, polygons}) =>
      [points, lines, polygons].flatMap(part => Array.from(part.positions.value))
    );
    const flatten = (value: any): number[] =>
      Array.isArray(value) ? value.flatMap(flatten) : [value.x, value.y];
    // Exact coordinates: padding left by batch compaction would add zeros.
    expect(drawn).toEqual(positions ?? [...flatten(first), ...flatten(last)]);
    expect(layer.centroids).toHaveLength(3);
  });

  test.each([
    [undefined, 0],
    [null, 0],
    [{id: {authority: 'OGC', code: 'CRS84'}}, 0],
    [{id: {authority: 'EPSG', code: 4326}}, 0],
    [{id: {authority: 'EPSG', code: 32631}}, 1],
    [{name: 'Local grid'}, 1]
  ])('warns only about projected coordinates: %j', async (crs, warnings) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await load(geoParquetBatches(xy, [[p(1, 2)]], {encoding: 'point', crs}));
    expect(warn).toHaveBeenCalledTimes(warnings);
  });

  // "constructor" is an inherited property of plain objects.
  test.each(['other', 'constructor'])('leaves %s encodings as plain data', async encoding => {
    const dataset = await load(geoParquetBatches(xy, [[p(1, 2)]], {encoding}));
    expect(dataset.fields[0].type).not.toBe('geoarrow');
    expect(dataset.fields[0].metadata?.has(GEOARROW_METADATA_KEY)).toBe(false);
  });

  test.each([
    ['point', 'WKB', new arrow.Binary(), new Uint8Array([1, 1, 0, 0, 0])],
    ['point', 'linestring', list(xy), [p(1, 2), p(3, 4)]],
    ['polygon', 'point', xy, p(1, 2)],
    ['multipolygon', 'polygon', list(list(xy)), [ring(0)]]
  ])('opens %s columns that hold %s data as a table', async (encoding, _actual, type, value) => {
    const dataset = await load(geoParquetBatches(type, [[value], [value]], {encoding}));
    expect(dataset.dataContainer.numRows()).toBe(2);
    expect(dataset.fields[0].metadata?.has(GEOARROW_METADATA_KEY)).toBe(false);
    const {GeojsonLayer, PointLayer} = KeplerGlLayers as any;
    [GeojsonLayer, PointLayer].forEach(Layer =>
      expect(Layer.findDefaultLayerProps(dataset, []).props).toHaveLength(0)
    );
  });

  test('does not read a column named constructor as geometry', () => {
    const table = new arrow.Table({constructor: arrow.vectorFromArray([1, 2], new arrow.Int32())});
    const [field] = processArrowBatches(table.batches)!.fields;
    expect(field.type).toBe('integer');
  });
});

describe('chosen column types', () => {
  const column = (values: string[], type: string) => {
    const result = processCsvData(
      values.map(value => [value]),
      ['value'],
      {fieldTypes: {value: type}}
    )!;
    return {field: result.fields[0], values: result.rows.map(([value]) => value)};
  };

  test.each([
    ['string', ['007', '12'], ['007', '12'], 0],
    ['integer', ['1.0', '1,234', '1.5', '5th Ave'], [1, 1234, null, null], 2],
    ['real', ['1', '2.5', 'n/a'], [1, 2.5, null], 1],
    ['timestamp', ['946684800', 'soon', '946684801'], [946684800, null, 946684801], 1],
    ['timestamp', ['13/01/2020', 'soon'], ['13/01/2020', null], 1],
    [
      'timestamp',
      ['soon', '2020-01-01 10:00:00', '1577872800'],
      [null, '2020-01-01 10:00:00', null],
      2
    ]
  ])('reads a column as %s and empties values that do not fit', (type, input, output, count) => {
    const {field, values} = column(input, type);
    expect(field).toMatchObject({type, typeOverride: {invalidCount: count}});
    expect(values).toEqual(output);
  });

  test('finds the format of the chosen timestamps', () => {
    expect(column(['946684800', 'soon'], 'timestamp').field.format).toBe('x');
    expect(column(['13/01/2020', 'soon'], 'timestamp').field.format).toBe('D/M/YYYY');
    expect(column(['17/09/2016 11:30:00', 'soon'], 'timestamp').field.format).toBe(
      'D/M/YYYY H:m:s'
    );
    expect(column(['9/17/2016 10:30:00 PM', 'soon'], 'timestamp').field.format).toBe(
      'M/D/YYYY h:m:s a'
    );
  });

  test('corrects a detected date format when the detected type is chosen', () => {
    const dates = ['17/09/2016 11:30:00 PM', '18/09/2016 10:15:00 AM', 'unknown'];
    const detected = processCsvData(
      dates.map(date => [date]),
      ['value']
    )!;
    expect(detected.fields[0]).toMatchObject({type: 'timestamp', format: 'M/D/YYYY h:m:s a'});
    expect(column(dates, 'timestamp')).toMatchObject({
      field: {format: 'D/M/YYYY h:m:s a', typeOverride: {invalidCount: 1}},
      values: [dates[0], dates[1], null]
    });
  });

  test('uses later dates when the first ones fit both month-first and day-first formats', () => {
    const dates = [...Array(60).fill('05/09/2016 10:00:00 AM'), '17/09/2016 10:00:00 AM'];
    expect(column(dates, 'timestamp').field).toMatchObject({
      format: 'D/M/YYYY h:m:s a',
      typeOverride: {invalidCount: 0}
    });
  });

  test('keeps plain dates in a column of date-times', () => {
    const dates = ['2020-01-01 10:00:00', '2020-01-02', '2020-01-03 11:00:00'];
    expect(column([...dates, '10:00:00'], 'timestamp')).toMatchObject({
      field: {typeOverride: {invalidCount: 1}},
      values: [...dates, null]
    });
  });

  test('does not count empty cells, and ignores types that can not be chosen', () => {
    expect(column(['1', '', 'null'], 'integer')).toMatchObject({
      field: {typeOverride: {invalidCount: 0}},
      values: [1, null, null]
    });
    expect(column(['1', '2'], 'geojson').field).toMatchObject({type: 'integer'});
    expect(column(['1', '2'], 'geojson').field.typeOverride).toBeUndefined();
  });

  test('updates feature properties but never the geometry column', () => {
    const feature = {
      type: 'Feature',
      geometry: {type: 'Point', coordinates: [1, 2]},
      properties: {code: 7}
    };
    const {fields, rows} = processGeojson(feature, {
      fieldTypes: {code: 'string', _geojson: 'string'}
    })!;
    expect(fields.map(({name, type}) => [name, type])).toEqual([
      ['_geojson', 'geojson'],
      ['code', 'string']
    ]);
    expect(rows[0][1]).toBe('7');
    expect(rows[0][0].properties.code).toBe('7');
  });

  test('changes a _geojson column that is not the feature column of a GeoJSON file', () => {
    const csv = processCsvData([['1'], ['2']], ['_geojson'], {fieldTypes: {_geojson: 'string'}})!;
    expect(csv.fields[0].type).toBe('string');
    expect(csv.rows).toEqual([['1'], ['2']]);

    const point = {type: 'Feature', geometry: null, properties: {code: '7'}};
    const {fields, rows} = processRowObject([{code: '7', _geojson: point}], {
      fieldTypes: {code: 'integer', _geojson: 'string'}
    })!;
    expect(fields.map(({type}) => type)).toEqual(['integer', 'string']);
    expect(rows).toEqual([[7, '{"type":"Feature","geometry":null,"properties":{"code":"7"}}']]);
  });
});

describe('CSV delimiter detection', () => {
  type CsvOptions = Parameters<NonNullable<typeof KeplerCSVLoader.parseText>>[1];

  async function readBatches(chunks: Uint8Array[], options?: CsvOptions) {
    const rows: Record<string, string>[] = [];
    for await (const batch of KeplerCSVLoader.parseInBatches!(chunks, options)) {
      rows.push(...batch.data);
    }
    return rows;
  }

  // Every entry point has to agree on the columns.
  async function expectRows(text: string, expected: object[], options?: CsvOptions) {
    const bytes = new TextEncoder().encode(text);
    // A chunk boundary after every byte also splits the header and multi-byte characters.
    const singleBytes = Array.from(bytes, byte => Uint8Array.of(byte));
    expect(await readBatches([bytes], options)).toEqual(expected);
    expect(await readBatches(singleBytes, options)).toEqual(expected);
    expect((await KeplerCSVLoader.parse(bytes.buffer, options)).data).toEqual(expected);
    expect((await KeplerCSVLoader.parseText!(text, options)).data).toEqual(expected);
  }

  test.each([
    ['semicolons in a cell', ',', 'a;b;c;d;e;f', 'a;b;c;d;e;f'],
    ['semicolons in a quoted cell', ',', '"a;b;c;d;e;f"', 'a;b;c;d;e;f'],
    ['pipe-separated tags', ',', 'a|b|c|d|e|f', 'a|b|c|d|e|f'],
    [
      'commas in a TSV address',
      '\t',
      '1 Main St, Apt 2, Rome, NY, US',
      '1 Main St, Apt 2, Rome, NY, US'
    ]
  ])('keeps the header columns with %s', async (_, delimiter, cell, value) => {
    const text = [
      ['lat', 'lng', 'name'],
      ['1', '2', cell],
      ['3', '4', cell]
    ]
      .map(row => row.join(delimiter))
      .join('\n');
    await expectRows(text, [
      {name: value, lat: '1', lng: '2'},
      {name: value, lat: '3', lng: '4'}
    ]);
  });

  test.each([',', '\t', ';', '|'])('reads files separated by %j', async delimiter => {
    const expected = [{name: 'é', lat: '1', lng: '2'}];
    const join = (header: string[], newline = '\n') =>
      [header, ['é', '1', '2']].map(row => row.join(delimiter)).join(newline);
    const header = ['name', 'lat', 'lng'];
    await expectRows(join(header), expected);
    await expectRows(join(['"name"', '"lat"', '"lng"']), expected);

    // File import also accepts CRLF and skips blank lines before the header.
    const encoder = new TextEncoder();
    expect(await readBatches([encoder.encode(join(header, '\r\n'))])).toEqual(expected);
    expect(await readBatches([encoder.encode(`\n \n${join(header)}`)])).toEqual(expected);
  });

  test.each([
    ['as many commas as tabs', '\t', ['name', 'lat, deg', 'area, km2']],
    ['more commas than semicolons', ';', ['name', 'lat, deg', 'area, km2, est']],
    ['more semicolons than commas', ',', ['a;b;d;f', 'c', 'e']]
  ])('keeps the columns of a header with %s', async (_, delimiter, header) => {
    // The other delimiter in the last cells is not in the header, so it cannot be the separator.
    const rows = Array.from({length: 10}, (__, i) => [`p${i}`, '40', 'a|b|c|d|e|f']);
    const text = [header, ...rows].map(row => row.join(delimiter)).join('\n');
    const expected = rows.map(row => Object.fromEntries(header.map((name, i) => [name, row[i]])));
    // The parser picks between the header's delimiters using the rows in its first chunk.
    expect(await readBatches([new TextEncoder().encode(text)])).toEqual(expected);
    expect((await KeplerCSVLoader.parseText!(text)).data).toEqual(expected);
  });

  test('reads a quote within an unquoted name as text', async () => {
    const text = 'Length,"inches\tlat\tlng\nP1\t40\t5\nP2\t41\t6';
    const expected = [
      {'Length,"inches': 'P1', lat: '40', lng: '5'},
      {'Length,"inches': 'P2', lat: '41', lng: '6'}
    ];
    expect(await readBatches([new TextEncoder().encode(text)])).toEqual(expected);
    expect((await KeplerCSVLoader.parseText!(text)).data).toEqual(expected);
  });

  test('ignores another delimiter inside fully quoted names', async () => {
    await expectRows('"name";"lat, deg";"area, km2"\nP1;40;5', [
      {name: 'P1', 'lat, deg': '40', 'area, km2': '5'}
    ]);
  });

  test('ignores delimiters, escaped quotes and line breaks inside quoted header names', async () => {
    await expectRows('"a,b,c,d ""x"", e\nf";lat\n1;2', [{'a,b,c,d "x", e\nf': '1', lat: '2'}]);
  });

  test('detects the delimiter after a byte order mark', async () => {
    const bytes = new TextEncoder().encode('\uFEFF"a,b,c";lat\n1;2');
    const expected = [{'a,b,c': '1', lat: '2'}];
    expect(await readBatches([bytes.slice(0, 2), bytes.slice(2)])).toEqual(expected);
    expect((await KeplerCSVLoader.parse(bytes.buffer)).data).toEqual(expected);
  });

  test('uses an explicit delimiter from the caller', async () => {
    const options = {csv: {delimiter: ';'}};
    await expectRows('a,b,c;d\n1;2', [{'a,b,c': '1', d: '2'}], options);
  });

  test('closes the source when parsing fails on the header chunk', async () => {
    const close = jest.fn();
    const closed = new Promise<void>(resolve => close.mockImplementation(resolve));
    async function* source() {
      try {
        yield new TextEncoder().encode('a,b\n1,2\n');
        yield new TextEncoder().encode('3,4\n');
      } finally {
        close();
      }
    }
    // The parser rejects a comment character that equals the delimiter.
    const options = {csv: {comments: ','}} as unknown as CsvOptions;
    // The parser reports no error to its consumer, so only wait for the source.
    void KeplerCSVLoader.parseInBatches!(source(), options)[Symbol.asyncIterator]().next();
    await closed;
    expect(close).toHaveBeenCalledTimes(1);
  });

  test('reads single-column and empty files', async () => {
    await expectRows('tags\na;b;c;d\ne;f;g;h', [{tags: 'a;b;c;d'}, {tags: 'e;f;g;h'}]);
    expect(await readBatches([])).toEqual([]);
    expect(await readBatches([new Uint8Array()])).toEqual([]);
  });
});
