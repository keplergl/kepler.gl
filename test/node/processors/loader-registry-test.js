// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import {resolveObjectURL} from 'node:buffer';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {
  filesToDataPayload,
  getAcceptedKeplerLoaderEntries,
  getAcceptedRemoteFileFormats,
  getKeplerLoaders,
  isKeplerFileFormatAccepted,
  KeplerCSVLoader,
  processCsvData,
  processFileData,
  processGeojson,
  processRowObject,
  readFileInBatches
} from '@kepler.gl/processors';
import {
  getDisplayedFileExtensions,
  getFileExtensions,
  getFileFormatNames
} from '@kepler.gl/reducers';
import {DatasetType, PMTilesType} from '@kepler.gl/constants';
import {initApplicationConfig} from '@kepler.gl/utils';
import {KeplerGlLayers} from '@kepler.gl/layers';
import SchemaManager, {datasetSchema, VERSIONS} from '@kepler.gl/schemas';
import {createNewDataEntryMock} from 'test/helpers/table-utils';
import {Binary, Table, tableFromJSON, tableToIPC, vectorFromArray} from 'apache-arrow';
import parquetWasm from 'parquet-wasm/node';
import {parseSync} from '@loaders.gl/core';
import {WKBLoader} from '@loaders.gl/wkt';

test('#loader-registry -> resolves matching loaders lazily', async t => {
  const loaders = await getKeplerLoaders({name: 'data.csv', type: ''});

  t.equal(loaders.length, 1, 'only the matching default loader should be resolved');
  t.equal(loaders[0], KeplerCSVLoader, 'CSV should resolve to the Kepler CSV adapter');
  t.equal(typeof loaders[0].parseInBatches, 'function', 'adapter should expose parseInBatches');
  t.end();
});

test('#loader-registry -> resolves JSON loaders from MIME metadata', async t => {
  const loaders = await getKeplerLoaders({name: 'data', type: 'application/json; charset=utf-8'});

  t.equal(loaders.length, 1, 'only the matching default loader should be resolved');
  t.equal(loaders[0].id, 'json', 'JSON should be selected from the MIME type');
  t.end();
});

test('#loader-registry -> resolves NDJSON and GIS loaders by extension', async t => {
  const ndjson = await getKeplerLoaders({name: 'rows.jsonl', type: ''});
  t.equal(ndjson[0].id, 'ndjson', 'jsonl should resolve to NDJSON');

  const geojsonl = await getKeplerLoaders({name: 'places.geojsonl', type: ''});
  t.equal(geojsonl[0].id, 'ndjson', 'geojsonl should resolve to NDJSON');
  t.ok(geojsonl[0].extensions.includes('geojsonl'), 'NDJSON adapter should accept geojsonl');

  const kml = await getKeplerLoaders({name: 'places.kml', type: ''});
  t.equal(kml[0].id, 'kml', 'kml should resolve to the KML loader');

  const gpx = await getKeplerLoaders({name: 'track.gpx', type: ''});
  t.equal(gpx[0].id, 'gpx', 'gpx should resolve to the GPX loader');

  const tcx = await getKeplerLoaders({name: 'activity.tcx', type: ''});
  t.equal(tcx[0].id, 'tcx', 'tcx should resolve to the TCX loader');

  const shp = await getKeplerLoaders({name: 'places.shp', type: ''});
  t.equal(shp[0].id, 'shapefile', 'shp should resolve to the shapefile loader');
  t.notOk(shp[0].tests, 'shapefile magic tests should be stripped so .shx is not parsed as data');

  const xlsx = await getKeplerLoaders({name: 'table.xlsx', type: ''});
  t.equal(xlsx[0].id, 'excel', 'xlsx should resolve to the Excel loader');

  const fgb = await getKeplerLoaders({name: 'places.fgb', type: ''});
  t.equal(fgb[0].id, 'flatgeobuf', 'fgb should resolve to the FlatGeobuf loader');
  t.end();
});

test('#loader-registry -> generic octet-stream does not lock in shapefile', async t => {
  const extensionless = await getKeplerLoaders({
    name: 'abc123',
    type: 'application/octet-stream'
  });
  t.ok(
    extensionless.length > 1,
    'extensionless octet-stream should keep content-based loader selection'
  );
  t.ok(
    extensionless.some(loader => loader.id === 'arrow'),
    'Arrow should stay a candidate for generic binary MIME'
  );
  t.ok(
    extensionless.some(loader => loader.id === 'flatgeobuf'),
    'FlatGeobuf should stay a candidate for generic binary MIME'
  );
  t.ok(
    extensionless.every(loader => !(loader.mimeTypes || []).includes('application/octet-stream')),
    'no candidate should claim application/octet-stream (selectLoader matches MIME before magic)'
  );

  const fgb = await getKeplerLoaders({
    name: 'places.fgb',
    type: 'application/octet-stream'
  });
  t.equal(fgb[0].id, 'flatgeobuf', '.fgb should still win from the extension, not shapefile MIME');
  t.notOk(
    (fgb[0].mimeTypes || []).includes('application/octet-stream'),
    'FlatGeobuf should not advertise the generic octet-stream MIME'
  );

  const shpMime = await getKeplerLoaders({
    name: 'dataset',
    type: 'application/x-esri-shapefile'
  });
  t.equal(shpMime[0].id, 'shapefile', 'specific shapefile MIME should still resolve shapefile');
  t.end();
});

test('#loader-registry -> custom loaders take precedence', async t => {
  const customLoader = {...KeplerCSVLoader, name: 'Custom CSV'};
  const loaders = await getKeplerLoaders({name: 'data.csv', type: ''}, [customLoader]);

  t.equal(loaders.length, 1, 'the default loader should be deduplicated');
  t.equal(loaders[0], customLoader, 'custom loader should be first and authoritative');
  t.end();
});

test('#loader-registry -> CSV parser is async and dynamically loaded', async t => {
  const table = await KeplerCSVLoader.parseText('name,value\nalpha,1\n');

  t.equal(table.shape, 'object-row-table', 'CSV should return a loaders.gl table');
  t.deepEqual(table.data, [{name: 'alpha', value: '1'}], 'CSV values should remain strings');
  t.end();
});

async function readLastBatch(file, options = {}) {
  const generator = await readFileInBatches({file, ...options});
  let last;
  for await (const batch of generator) {
    last = batch;
  }
  return last;
}

test('#loader-registry -> loads compressed and uncompressed Arrow files', async t => {
  for (const [fixture, fileName] of [
    ['points-uncompressed.arrow', 'points.arrow'],
    ['points-lz4.arrow', 'points.arrow'],
    ['points-zstd.arrow', 'points.arrow'],
    ['points-lz4.arrow', 'points.feather']
  ]) {
    const file = new File([readFileSync(`test/fixtures/arrow/${fixture}`)], fileName);
    const content = await readLastBatch(file);
    const [{data}] = await processFileData({content, fileCache: []});
    const readRow = index =>
      data.cols.map(column => {
        const value = column.get(index);
        return value?.toArray ? Array.from(value) : value;
      });

    t.equal(data.cols[0].length, 400, `${fixture} as ${fileName} should load both record batches`);
    t.deepEqual(readRow(0), [[-122, 37], 0n, null, 'cafe'], 'should read the first row');
    t.deepEqual(
      readRow(399),
      [[-121.601, 37.399], 399n, 'place 399', 'park'],
      'should read the last row'
    );
  }
  t.end();
});

// Minimal v3 archive with an empty root directory and uncompressed JSON metadata.
function pmtilesFile(tileType, maxZoom = 10) {
  const header = Buffer.alloc(127);
  header.write('PMTiles');
  header[7] = 3;
  header.writeBigUInt64LE(127n, 8); // root directory offset
  header.writeBigUInt64LE(1n, 16); // root directory length
  header.writeBigUInt64LE(128n, 24); // metadata offset
  header.writeBigUInt64LE(2n, 32); // metadata length
  header[97] = 1; // internal compression: none
  header[98] = 1; // tile compression: none
  header[99] = tileType;
  header[101] = maxZoom;
  return new File([header, Uint8Array.of(0), '{}'], 'local.PMTILES');
}

test('#loader-registry -> local PMTiles are staged as range-readable tile datasets', async t => {
  for (const [tileType, type, kind] of [
    [1, DatasetType.VECTOR_TILE, PMTilesType.MVT],
    [2, DatasetType.RASTER_TILE, PMTilesType.RASTER]
  ]) {
    const file = pmtilesFile(tileType);
    file.arrayBuffer = file.stream = () => {
      throw new Error('The uploader tried to read the entire archive');
    };
    const content = await readLastBatch(file);
    const cache = await processFileData({content, fileCache: []});
    const [
      {
        datasets: [dataset]
      }
    ] = filesToDataPayload(cache);
    t.equal(dataset.info.type, type, 'tile type comes from the archive header');
    t.equal(dataset.info.label, file.name, 'selection keeps the original filename');
    t.equal(dataset.metadata.pmtilesType, kind, 'metadata is ready when the file is staged');
    t.equal(dataset.metadata.maxZoom, 10, 'archive zoom range survives confirmation');
    t.equal(dataset.disableDataOperation, true, 'tile data stays read-only');
    t.equal(dataset.metadata.localPMTilesFile, file, 'the renderer receives the original archive');
  }
  for (const file of [pmtilesFile(0), new File(['invalid'], 'bad.pmtiles')]) {
    const content = await readLastBatch(file);
    try {
      await processFileData({content, fileCache: []});
      t.fail('invalid or unsupported archives must fail during staging');
    } catch (error) {
      t.ok(error instanceof Error, 'invalid or unsupported archives report a load error');
    }
  }
  t.end();
});

test('#loader-registry -> dropping the same PMTiles filename reconnects the saved dataset', async t => {
  async function droppedDataset(file) {
    const content = await readLastBatch(file);
    const cache = await processFileData({content, fileCache: []});
    return filesToDataPayload(cache)[0].datasets[0];
  }

  const ids = [];
  for (const [type, Layer] of [
    [1, KeplerGlLayers.VectorTileLayer],
    [2, KeplerGlLayers.RasterTileLayer]
  ]) {
    const first = pmtilesFile(type);
    const original = await droppedDataset(first);
    const id = original.info.id;
    ids.push(id);
    const live = await createNewDataEntryMock(original);
    live[id].label = 'Styled map dataset';
    const saved = JSON.parse(JSON.stringify(datasetSchema[VERSIONS.v1].save(live[id])));
    t.notOk('localPMTilesFile' in saved.metadata, 'JSON omits the session file');
    const [parsed] = SchemaManager.parseSavedData([{version: 'v1', data: saved}]);
    const restored = await createNewDataEntryMock(parsed);
    t.notOk(restored[id].metadata.localPMTilesFile, 'restored map waits for the file');

    const second = pmtilesFile(type, 12);
    const dropped = await droppedDataset(second);
    t.equal(dropped.info.id, id, 'same filename targets the saved layer');
    for (const previous of [restored, live]) {
      const layer = new Layer({id: 'styled-layer', dataId: id});
      const oldData = layer.formatLayerData(previous, undefined, {});
      const datasets = await createNewDataEntryMock(dropped, previous);
      const updated = datasets[id];
      const layerData = layer.formatLayerData(datasets, oldData, {});
      t.equal(
        layerData.tileSource.data,
        second,
        'the existing layer renders from the newly selected file'
      );
      t.equal(updated.metadata.maxZoom, 12, 'metadata comes from the new archive');
      t.equal(updated.label, 'Styled map dataset', 'keeps the existing display name');
      t.deepEqual(updated.color, previous[id].color, 'keeps the existing dataset color');
      t.ok(updated.dataRevision > previous[id].dataRevision, 'invalidates cached tile data');
    }
    t.equal(live[id].metadata.localPMTilesFile, first, 'the old table is untouched');
  }
  t.notEqual(ids[0], ids[1], 'vector and raster files with the same name create separate datasets');
  t.end();
});

test('#loader-registry -> staged URL tiles keep their existing dataset operations', t => {
  for (const [type, metadata] of [
    [
      DatasetType.VECTOR_TILE,
      {remoteTileFormat: 'mvt', tilesetDataUrl: 'https://example.com/{z}/{x}/{y}.pbf'}
    ],
    [DatasetType.RASTER_TILE, {metadataUrl: 'https://example.com/stac/item.json'}]
  ]) {
    const info = {id: 'remote', label: 'Remote tiles', type, format: 'row'};
    const data = {fields: [], rows: []};
    const [{datasets}] = filesToDataPayload([{info, data, metadata}]);
    t.deepEqual(datasets, [{info, data, metadata}], 'forwards the URL dataset as supplied');
  }
  t.end();
});

function checkColumn(t, data, name, type, values, source) {
  const field = data.fields.find(f => f.name === name);
  t.equal(field?.type, type, `${source} infers ${name} as ${type}`);
  t.deepEqual(
    data.rows.map(row => row[field?.fieldIdx]),
    values,
    `${source} keeps ${name} values`
  );
}

test('#loader-registry -> CSV imports keep mixed integer and fractional values', async t => {
  const rows = [
    ['1.2', '10', '02108', '9007199254740993'],
    ['15.1419', '11', '00601', '9007199254740995'],
    ['100', '12', '02109', '9007199254740997']
  ];

  for (const input of [rows, [...rows].reverse()]) {
    const csv = ['value,count,zipcode,large_id', ...input.map(row => row.join(','))].join('\n');
    const direct = processCsvData(csv);
    const batch = await readLastBatch(new File([csv], 'data.csv', {type: 'text/csv'}));
    const [streamed] = await processFileData({content: batch, fileCache: []});

    for (const result of [direct, streamed.data]) {
      t.deepEqual(
        result.fields.map(field => field.type),
        ['real', 'integer', 'integer', 'string'],
        'infer real measurements without changing counts or identifiers'
      );
      t.deepEqual(
        result.rows,
        input.map(([value, count, zip, id]) => [Number(value), Number(count), Number(zip), id]),
        'preserve fractional digits and existing count and identifier conversions'
      );
    }
  }
  t.end();
});

test('#loader-registry -> CSV integer samples widen when any numeric value has a fraction', async t => {
  for (const [values, type, expected] of [
    [['1', '2', '1.5'], 'real', [1, 2, 1.5]],
    [['1', '2', '1.5e-2'], 'real', [1, 2, 0.015]],
    [['02108', '1.5'], 'real', [2108, 1.5]],
    [['1', '', '1.5'], 'real', [1, null, 1.5]],
    [['5', '9007199254740993', '1.5'], 'real', [5, 9007199254740992, 1.5]],
    [['1', '2', '3'], 'integer', [1, 2, 3]],
    [['1', '2', '3.0'], 'integer', [1, 2, 3]],
    [['', '', ''], 'string', [null, null, null]],
    [['1e16', '2e16', '3e16'], 'real', [1e16, 2e16, 3e16]],
    [['1e23', '2e23', '3e23'], 'real', [1e23, 2e23, 3e23]]
  ]) {
    for (const reverse of [false, true]) {
      const input = reverse ? [...values].reverse() : values;
      const expectedValues = reverse ? [...expected].reverse() : expected;
      const csv = ['value,label', ...input.map(value => `${value},row`)].join('\n');
      const direct = processCsvData(csv);
      const batch = await readLastBatch(new File([csv], 'data.csv', {type: 'text/csv'}));
      const [streamed] = await processFileData({content: batch, fileCache: []});

      for (const result of [direct, streamed.data]) {
        const fixture = JSON.stringify(input);
        t.equal(result.fields[0].type, type, `infer the numeric type: ${fixture}`);
        t.deepEqual(
          result.rows.map(row => row[0]),
          expectedValues,
          `parse values: ${fixture}`
        );
      }
    }
  }
  t.end();
});

test('#loader-registry -> CSV widening requires all present samples to be finite decimal numbers', async t => {
  for (const invalid of ['text', '1.5kg', '0x10', 'Infinity', '1e999']) {
    for (const input of [
      ['5', '10', '1.5', invalid],
      [invalid, '1.5', '10', '5']
    ]) {
      const csv = ['value', ...input].join('\n');
      const direct = processCsvData(csv);
      const batch = await readLastBatch(new File([csv], 'data.csv', {type: 'text/csv'}));
      const [streamed] = await processFileData({content: batch, fileCache: []});

      for (const result of [direct, streamed.data]) {
        t.equal(result.fields[0].type, 'integer', `do not widen a sample containing ${invalid}`);
      }
    }
  }
  t.end();
});

test('#loader-registry -> CSV row arrays widen numeric samples while ignoring missing values', t => {
  for (const values of [
    [1, 2, 1.5],
    [1, null, 1.5, undefined]
  ]) {
    const result = processCsvData(
      values.map(value => [value]),
      ['value']
    );
    t.equal(result.fields[0].type, 'real', 'a fractional number widens the integer sample');
    t.deepEqual(
      result.rows.map(row => row[0]),
      values,
      'preserve numbers and missing values'
    );
  }
  t.end();
});

test('#loader-registry -> JSON rows and GeoJSON properties keep fractional values', async t => {
  for (const values of [
    ['1.2', '15.1419', '100'],
    [12.5, 3, 4, 10],
    [3, 12.5, 4, 10],
    [3, null, 4, 12.5],
    // A column that starts with a number can still hold numbers written as text.
    [12.5, '3', null, ' 4 ', '10'],
    [3, '12.5', 4, '1,200']
  ]) {
    const expected = values.map(value =>
      value === null ? null : Number(String(value).replace(',', ''))
    );
    const geojson = {
      type: 'FeatureCollection',
      features: values.map(value => ({
        type: 'Feature',
        geometry: {type: 'Point', coordinates: [0, 0]},
        properties: {value}
      }))
    };
    for (const [name, content] of [
      ['rows.json', values.map(value => ({value}))],
      ['places.geojson', geojson]
    ]) {
      const file = new File([JSON.stringify(content)], name, {type: 'application/json'});
      const batch = await readLastBatch(file);
      const [{data}] = await processFileData({content: batch, fileCache: []});
      checkColumn(t, data, 'value', 'real', expected, `${name} ${JSON.stringify(values)}`);
      if (name === 'places.geojson') {
        t.deepEqual(
          data.rows.map(row => row[0].properties.value),
          expected,
          'the feature properties keep the fraction too'
        );
      }
    }
  }

  const {fields} = processRowObject([{count: 1}, {count: 2}, {count: 3.0}]);
  t.equal(fields[0].type, 'integer', 'whole-number JSON columns stay integer');

  const mixed = processRowObject([{count: 1}, {count: '2'}, {count: null}, {count: '1,200'}]);
  checkColumn(t, mixed, 'count', 'integer', [1, 2, null, 1200], 'mixed whole numbers');

  const labelled = processRowObject([1.5, 2.5, 3.5, 4.5, 'n/a'].map(value => ({value})));
  t.equal(labelled.rows[4][0], 'n/a', 'text in a column of numbers is not discarded');
  t.end();
});

test('#loader-registry -> fractions after the inference sample are not truncated', t => {
  const values = [...Array.from({length: 60}, (_, i) => i), 60.5];

  const csv = processCsvData(['value', ...values].join('\n'));
  checkColumn(t, csv, 'value', 'real', values, 'CSV');

  const json = processRowObject(values.map(value => ({value: String(value)})));
  checkColumn(t, json, 'value', 'real', values, 'JSON rows');

  // Values converted before the first fraction must match the same values after it.
  const mixed = [...values.slice(0, 60), '1e3', '1,200', '7.5abc', 60.5, '1e3', '1,200', '7.5abc'];
  const expected = [...values.slice(0, 60), 1000, 1200, 7, 60.5, 1000, 1200, 7];
  const late = processRowObject(mixed.map(value => ({value: String(value)})));
  checkColumn(t, late, 'value', 'real', expected, 'values around the first fraction');
  t.end();
});

test('#loader-registry -> comma-grouped numbers keep all of their digits', t => {
  for (const [values, type, expected] of [
    [['1,200', '3,400', '-12,345,678'], 'integer', [1200, 3400, -12345678]],
    [['1,200', '950', '3,400.5'], 'real', [1200, 950, 3400.5]],
    [['1,200.25', '3,400.5', '950.75'], 'real', [1200.25, 3400.5, 950.75]],
    [[' 1,200 ', '3,400', ' 950'], 'integer', [1200, 3400, 950]],
    [['1', '2', ' 1.5 '], 'real', [1, 2, 1.5]]
  ]) {
    const csv = processCsvData(['value', ...values.map(value => `"${value}"`)].join('\n'));
    checkColumn(t, csv, 'value', type, expected, 'CSV');
    const json = processRowObject(values.map(value => ({value})));
    checkColumn(t, json, 'value', type, expected, 'JSON rows');
  }
  t.end();
});

test('#loader-registry -> cut-off JSON files fail instead of loading some of the rows', async t => {
  // Brackets, escapes and multi-byte characters inside strings must not count as structure.
  const name = 'a "quoted" ]} \\ {[ Київ';
  const features = [1, 2, 3].map(value => ({
    type: 'Feature',
    geometry: {type: 'Point', coordinates: [value, value]},
    properties: {name, value}
  }));
  const load = async (text, fileName) => {
    const batch = await readLastBatch(new File([text], fileName, {type: 'application/json'}));
    const [{data}] = await processFileData({content: batch, fileCache: []});
    return data.rows.length;
  };

  for (const [fileName, content, rowCount] of [
    ['rows.json', features.map(feature => feature.properties), 3],
    ['places.geojson', {type: 'FeatureCollection', features}, 3],
    ['place.geojson', features[0], 1]
  ]) {
    const text = JSON.stringify(content);
    t.equal(await load(`${text}\n`, fileName), rowCount, `${fileName} loads when complete`);

    const accepted = [];
    for (let length = 1; length < text.length; length++) {
      try {
        await load(text.slice(0, length), fileName);
        accepted.push(length);
      } catch (error) {
        if (!/JSON file is incomplete/.test(error.message)) accepted.push(error.message);
      }
    }
    t.deepEqual(accepted, [], `${fileName} reports the cut wherever the file ends`);
  }
  t.end();
});

test('#loader-registry -> extensionless octet-stream Arrow is not parsed as FlatGeobuf', async t => {
  const bytes = tableToIPC(tableFromJSON([{name: '001', value: 1}]), 'file');
  const file = new File([bytes], 'abc123', {type: 'application/octet-stream'});
  const batch = await readLastBatch(file);
  const processed = await processFileData({content: batch, fileCache: []});

  t.equal(processed[0].info.format, 'arrow', 'extensionless octet-stream Arrow should stay Arrow');
  t.ok(
    processed[0].data.fields.some(field => field.name === 'name'),
    'should keep Arrow columns, not GIS features'
  );
  const {fields, cols} = processed[0].data;
  t.equal(
    cols[fields.find(f => f.name === 'name').fieldIdx].get(0),
    '001',
    'keeps the Arrow string'
  );
  t.end();
});

test('#loader-registry -> file loading uses the async loader path', async t => {
  const file = new File(['name,value\nalpha,1\n'], 'data.csv', {type: 'text/csv'});
  const generator = await readFileInBatches({file, fileCache: [], loaders: [], loadOptions: {}});
  const batches = [];

  for await (const batch of generator) {
    batches.push(batch);
  }

  const dataBatch = batches.find(batch => batch.batchType === 'data');
  t.ok(dataBatch, 'should yield a data batch');
  t.deepEqual(dataBatch.data, [{name: 'alpha', value: '1'}], 'should preserve CSV rows');
  t.end();
});

test('#loader-registry -> geojsonl files become GeoJSON datasets', async t => {
  const unlocated = {type: 'Feature', geometry: null, id: 'pending', properties: {name: 'alpha'}};
  const geojsonl = [
    JSON.stringify(unlocated),
    '{"type":"Feature","properties":{"name":"beta"},"geometry":{"type":"Point","coordinates":[-122.5,37.9]}}'
  ].join('\n');
  const file = new File([geojsonl], 'places.geojsonl', {type: ''});
  const batch = await readLastBatch(file);
  const processed = await processFileData({content: batch, fileCache: []});

  t.equal(processed[0].info.format, 'geojson', 'geojsonl should process as geojson');
  t.equal(processed[0].data.rows.length, 2, 'should keep both features');
  t.deepEqual(processed[0].data.rows[0], [unlocated, 'alpha'], 'retains the ID and attributes');
  t.end();
});

test('#loader-registry -> GeoJSON files preserve authored string identifiers and values', async t => {
  const properties = [
    {identifier: '100', status: '12', mixedCode: 10},
    {identifier: '001', status: 'NaN', mixedCode: '001'},
    {identifier: null, status: null, mixedCode: null}
  ];
  const features = properties.map((props, index) => ({
    type: 'Feature',
    geometry: {type: 'Point', coordinates: [index, index]},
    properties: props
  }));
  const collection = JSON.stringify({type: 'FeatureCollection', features});
  for (const [name, input, type, loadOptions] of [
    ['codes.geojson', collection],
    ['codes.geojsonl', features.map(feature => JSON.stringify(feature)).join('\n')],
    ['codes', collection, 'application/geo+json', {core: {metadata: false}}]
  ]) {
    const batch = await readLastBatch(new File([input], name, {type}), {
      fileName: 'display.kml',
      loadOptions
    });
    const [{data}] = await processFileData({content: batch, fileCache: []});
    t.deepEqual(
      data.rows.map(([feature, ...row]) => [feature.properties, row]),
      properties.map(props => [props, Object.values(props)]),
      `${name} retains the literal strings, integer and actual null`
    );
    t.deepEqual(
      data.fields.slice(1).map(field => field.type),
      ['string', 'string', 'string'],
      `${name} avoids declaring padded or null-like strings as numbers`
    );
  }
  t.end();
});

test('#loader-registry -> a later batch can establish a native GeoJSON string field', async t => {
  const codes = [...Array.from({length: 51}, (_, i) => String(100 + i)), '-007', '+008', null];
  const features = codes.map((code, i) => ({
    type: 'Feature',
    id: `station-${i}`,
    geometry: i === 0 ? null : {type: 'Point', coordinates: [i, 2, 10]},
    properties: {code, count: String(i + 1), tags: {label: '001'}}
  }));
  for (const [name, text, type] of [
    [
      'stations.geojson',
      JSON.stringify({type: 'FeatureCollection', features}),
      'application/geo+json'
    ],
    ['stations.json', JSON.stringify(features), 'application/json'],
    ['stations', features.map(f => JSON.stringify(f)).join('\n'), 'application/geo+x-ndjson']
  ]) {
    const file = new File([text], name, {type});
    const batches = await readFileInBatches({
      file,
      loadOptions: {core: {batchSize: 10, batchDebounceMs: 0, metadata: false}}
    });
    let last;
    let dataBatches = 0;
    for await (const batch of batches) {
      if (batch.batchType === 'data') dataBatches++;
      last = batch;
    }
    t.ok(dataBatches > 1, `${name} streamed multiple data batches`);
    const [dataset] = await processFileData({content: last, fileCache: []});
    t.equal(dataset.info.format, 'geojson', name);
    checkColumn(t, dataset.data, 'code', 'string', codes, name);
    checkColumn(
      t,
      dataset.data,
      'count',
      'integer',
      features.map((_, i) => i + 1),
      name
    );
    t.deepEqual(
      dataset.data.rows.map(([f]) => [f.id, f.geometry, f.properties.tags]),
      features.map(f => [f.id, f.geometry, f.properties.tags]),
      `${name} preserves feature IDs, unlocated and 3D geometry, and nested properties`
    );
  }
  t.end();
});

test('#loader-registry -> a single GeoJSON feature keeps its padded ID', async t => {
  const feature = {type: 'Feature', geometry: null, properties: {id: '001'}};
  const batch = await readLastBatch(new File([JSON.stringify(feature)], 'single.geojson'));
  const [{data}] = await processFileData({content: batch, fileCache: []});
  t.equal(data.fields[1].type, 'string');
  t.equal(data.rows[0][1], '001');
  t.end();
});

test('#loader-registry -> CSV, JSON and NDJSON rows keep numeric and null inference', async t => {
  const rows = [
    {value: '001', count: '10'},
    {value: '012', count: 'NaN'}
  ];
  for (const [name, input] of [
    ['rows.csv', 'value,count\n001,10\n012,NaN'],
    ['rows.json', JSON.stringify(rows)],
    ['rows.ndjson', rows.map(row => JSON.stringify(row)).join('\n')]
  ]) {
    const batch = await readLastBatch(new File([input], name));
    const [dataset] = await processFileData({content: batch, fileCache: []});

    t.equal(dataset.info.format, 'row', name);
    checkColumn(t, dataset.data, 'value', 'integer', [1, 12], name);
    checkColumn(t, dataset.data, 'count', 'integer', [10, null], name);
  }
  t.end();
});

test('#loader-registry -> a null geometry does not turn ordinary NDJSON rows into features', async t => {
  for (const extra of [{}, {properties: null}]) {
    const rows = [
      {type: 'Feature', geometry: null, title: 'Map search', ...extra},
      {type: 'Bug', geometry: null, title: 'Missing label', ...extra}
    ];
    const file = new File([rows.map(row => JSON.stringify(row)).join('\n')], 'items.ndjson');
    const [result] = await processFileData({content: await readLastBatch(file), fileCache: []});
    t.equal(result.info.format, 'row');
    t.deepEqual(result.data.rows, rows.map(Object.values));
  }
  t.end();
});

test('#loader-registry -> kml files become GeoJSON datasets', async t => {
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Placemark>
    <name>alpha</name>
    <Point><coordinates>-122.4,37.8</coordinates></Point>
  </Placemark>
</kml>`;
  const file = new File([kml], 'places.kml', {type: ''});
  const batch = await readLastBatch(file);
  const processed = await processFileData({content: batch, fileCache: []});

  t.equal(processed[0].info.format, 'geojson', 'KML should process as geojson');
  t.equal(processed[0].data.rows.length, 1, 'should parse the KML placemark');
  t.end();
});

test('#loader-registry -> KML retains integer fields with zero-padded values', async t => {
  const placemarks = ['001', '012'].map(
    value => `<Placemark>
    <ExtendedData><SchemaData schemaUrl="#stations">
      <SimpleData name="capacity">${value}</SimpleData>
    </SchemaData></ExtendedData>
    <Point><coordinates>2,3</coordinates></Point>
  </Placemark>`
  );
  const kml = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
    <Schema name="stations" id="stations"><SimpleField name="capacity" type="int"/></Schema>
    ${placemarks.join('')}
  </Document></kml>`;
  const [kmlLoader] = await getKeplerLoaders({name: 'stations.kml'});
  for (const [name, options] of [
    ['stations.kml', {}],
    ['stations.kml', {fileName: 'stations.geojson', loadOptions: {core: {metadata: false}}}],
    ['stations.geojson', {loaders: [{...kmlLoader, extensions: ['geojson']}]}]
  ]) {
    const batch = await readLastBatch(new File([kml], name), options);
    const [{data}] = await processFileData({content: batch, fileCache: []});
    const capacity = data.fields.find(field => field.name === 'capacity');
    t.equal(capacity.type, 'integer', 'keeps capacity eligible for numeric range filters');
    t.deepEqual(
      data.rows.map(row => row[capacity.fieldIdx]),
      [1, 12],
      'parses the numeric values'
    );
  }
  t.end();
});

test('#loader-registry -> gpx files become GeoJSON datasets', async t => {
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="kepler-test">
  <wpt lat="37.8" lon="-122.4"><name>001</name></wpt>
</gpx>`;
  const file = new File([gpx], 'track.gpx', {type: ''});
  const batch = await readLastBatch(file);
  const processed = await processFileData({content: batch, fileCache: []});

  t.equal(processed[0].info.format, 'geojson', 'GPX should process as geojson');
  t.equal(processed[0].data.rows.length, 1, 'should parse the GPX waypoint');
  checkColumn(t, processed[0].data, 'name', 'integer', [1], 'GPX');
  t.end();
});

test('#loader-registry -> tcx files become GeoJSON datasets', async t => {
  const tcx = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="Running">
      <Id>2020-01-01T00:00:00Z</Id>
      <Lap StartTime="2020-01-01T00:00:00Z">
        <DistanceMeters>012</DistanceMeters>
        <Track>
          <Trackpoint>
            <Time>2020-01-01T00:00:00Z</Time>
            <Position>
              <LatitudeDegrees>37.8</LatitudeDegrees>
              <LongitudeDegrees>-122.4</LongitudeDegrees>
            </Position>
          </Trackpoint>
          <Trackpoint>
            <Time>2020-01-01T00:01:00Z</Time>
            <Position>
              <LatitudeDegrees>37.81</LatitudeDegrees>
              <LongitudeDegrees>-122.41</LongitudeDegrees>
            </Position>
          </Trackpoint>
        </Track>
      </Lap>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;
  const file = new File([tcx], 'activity.tcx', {type: ''});
  const batch = await readLastBatch(file);
  const processed = await processFileData({content: batch, fileCache: []});

  t.equal(processed[0].info.format, 'geojson', 'TCX should process as geojson');
  t.ok(processed[0].data.rows.length >= 1, 'should parse the TCX track');
  checkColumn(t, processed[0].data, 'distanceMeters', 'integer', [12], 'TCX');
  t.end();
});

test('#loader-registry -> excel files become row datasets', async t => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const XLSX = require('xlsx');
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet([{name: '001', value: 1}]);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Sheet1');
  const buffer = XLSX.write(workbook, {type: 'array', bookType: 'xlsx'});
  const file = new File([buffer], 'table.xlsx', {type: ''});
  const batch = await readLastBatch(file);
  const processed = await processFileData({content: batch, fileCache: []});

  t.equal(processed[0].info.format, 'row', 'Excel should process as rows');
  t.equal(processed[0].data.rows.length, 1, 'should keep the spreadsheet row');
  checkColumn(t, processed[0].data, 'name', 'integer', [1], 'Excel');
  t.end();
});

test('#loader-registry -> Excel and JSON keep columns missing from the first row', async t => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const XLSX = require('xlsx');
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['id', 'population'], ['a'], ['b', 12345]]);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Data');
  for (const file of [
    new File([XLSX.write(workbook, {type: 'array', bookType: 'xlsx'})], 'sparse.xlsx'),
    new File(['[{"id":"a"},{"population":12345,"id":"b"}]'], 'sparse.json')
  ]) {
    const [{data}] = await processFileData({content: await readLastBatch(file), fileCache: []});
    checkColumn(t, data, 'id', 'string', ['a', 'b'], file.name);
    checkColumn(t, data, 'population', 'integer', [null, 12345], file.name);
  }
  t.end();
});

test('#loader-registry -> the default Excel worker reads a local workbook offline', async t => {
  const originalWorker = globalThis.Worker;
  let worker;
  try {
    globalThis.Worker = Worker;
    const [loader] = await getKeplerLoaders({name: 'cities.xls'});
    t.equal(loader.worker, true, 'browser imports use a worker by default');
    const source = await resolveObjectURL(loader.options.excel.workerUrl).text();
    // Run the selected worker in isolation with the Web Worker message API.
    worker = new Worker(
      `const {parentPort} = require('node:worker_threads');
       globalThis.self = globalThis;
       globalThis.postMessage = message => parentPort.postMessage(message);
       parentPort.on('message', data => globalThis.onmessage({data}));
       ${source}`,
      {eval: true}
    );
    const file = readFileSync(require.resolve('../../fixtures/cities-windows-1251.xls'));
    const reply = once(worker, 'message', {signal: AbortSignal.timeout(10000)});
    worker.postMessage({
      source: 'loaders.gl',
      type: 'process',
      payload: {input: Uint8Array.from(file).buffer}
    });
    const [message] = await reply;
    t.deepEqual(message.payload.result, {shape: 'object-row-table', data: [{City: 'Київ'}]});
  } finally {
    if (originalWorker === undefined) delete globalThis.Worker;
    else globalThis.Worker = originalWorker;
    await worker?.terminate();
  }
  t.end();
});

test('#loader-registry -> Excel sheet selection across workbook formats', async t => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const XLSX = require('xlsx');
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['city'], ['Kyiv']]), 'First');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['city'], ['Lviv']]), 'Second');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([]), 'Empty');

  for (const bookType of ['xlsx', 'xls', 'xlsm', 'xlsb']) {
    const bytes = XLSX.write(workbook, {type: 'array', bookType});
    const file = new File([bytes], `cities.${bookType}`);
    for (const [sheet, cities] of [
      ['Second', ['Lviv']],
      ['Missing', ['Kyiv']],
      ['Empty', []]
    ]) {
      const batch = await readLastBatch(file, {loadOptions: {excel: {sheet}}});
      const [dataset] = await processFileData({content: batch, fileCache: []});
      t.deepEqual(
        dataset.data.rows,
        cities.map(city => [city]),
        `${bookType} with sheet ${sheet}`
      );
    }
  }
  t.end();
});

function formattedNumber(v, z = 'yyyy-mm-dd') {
  return {t: 'n', v, z};
}

async function importExcelRows(rows, date1904 = false) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const XLSX = require('xlsx');
  const workbook = XLSX.utils.book_new();
  workbook.Workbook = {WBProps: {date1904}};
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Data');
  const file = new File([XLSX.write(workbook, {type: 'array', bookType: 'xlsx'})], 'dates.xlsx');
  const [{data}] = await processFileData({content: await readLastBatch(file), fileCache: []});
  return data;
}

test('#loader-registry -> date-formatted Excel columns import as timestamps', async t => {
  const data = await importExcelRows([
    ['observed', 'plain', 'mixed'],
    [formattedNumber(45292), 45292.5, formattedNumber(45292.5)],
    [formattedNumber(45293.5, 'yyyy-mm-dd hh:mm:ss'), 45293.5, 0.5]
  ]);
  const timestamps = ['2024-01-01T00:00:00.000Z', '2024-01-02T12:00:00.000Z'];
  checkColumn(t, data, 'observed', 'timestamp', timestamps, 'Excel');
  checkColumn(t, data, 'plain', 'real', [45292.5, 45293.5], 'Excel');
  checkColumn(t, data, 'mixed', 'real', [45292.5, 0.5], 'Excel');
  t.end();
});

test('#loader-registry -> an unrepresentable Excel date keeps its entire column numeric', async t => {
  const data = await importExcelRows([
    ['negative', 'dayZero', 'leapDay'],
    [45292, 45292, 45292].map(value => formattedNumber(value)),
    [-1, 0, 60].map(value => formattedNumber(value)),
    [45294, 45294, 45294].map(value => formattedNumber(value))
  ]);
  checkColumn(t, data, 'negative', 'integer', [45292, -1, 45294], 'Excel');
  checkColumn(t, data, 'dayZero', 'integer', [45292, 0, 45294], 'Excel');
  checkColumn(t, data, 'leapDay', 'integer', [45292, 60, 45294], 'Excel');
  t.end();
});

test('#loader-registry -> Excel month and hidden-section date formats support time filters', async t => {
  const serials = [45292, 45323];
  const data = await importExcelRows([
    ['month', 'hiddenSections', 'minutes', 'elapsed', 'label'],
    ...serials.map(value => [
      formattedNumber(value, 'mm'),
      formattedNumber(value, 'yyyy-mm-dd;;'),
      formattedNumber(value, 'mm:ss'),
      formattedNumber(value, '[h]:mm'),
      formattedNumber(value, '"pending";yyyy-mm-dd;yyyy-mm-dd')
    ])
  ]);
  const timestamps = ['2024-01-01T00:00:00.000Z', '2024-02-01T00:00:00.000Z'];
  checkColumn(t, data, 'month', 'timestamp', timestamps, 'Excel');
  checkColumn(t, data, 'hiddenSections', 'timestamp', timestamps, 'Excel');
  checkColumn(t, data, 'minutes', 'integer', serials, 'Excel');
  checkColumn(t, data, 'elapsed', 'integer', serials, 'Excel');
  checkColumn(t, data, 'label', 'integer', serials, 'Excel');
  t.end();
});

test('#loader-registry -> Excel rounds to milliseconds in the workbook date system', async t => {
  const nextMidnight = 43831;
  const beforeMidnight = nextMidnight - 0.3 / 86_400_000;
  const data = await importExcelRows(
    [
      ['observed'],
      ...[0, 60, beforeMidnight, nextMidnight].map(value => [
        formattedNumber(value, 'yyyy-mm-dd hh:mm:ss.000')
      ])
    ],
    true
  );
  const timestamps = [
    '1904-01-01T00:00:00.000Z',
    '1904-03-01T00:00:00.000Z',
    '2024-01-02T00:00:00.000Z',
    '2024-01-02T00:00:00.000Z'
  ];
  checkColumn(t, data, 'observed', 'timestamp', timestamps, 'Excel 1904');
  t.end();
});

test('#loader-registry -> flatgeobuf files become GeoJSON datasets', async t => {
  const {serialize} = await import('flatgeobuf/lib/mjs/geojson.js');
  const bytes = serialize({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {name: '001', reading: 'NULL'},
        geometry: {type: 'Point', coordinates: [-122.4, 37.8]}
      }
    ]
  });
  const file = new File([bytes], 'places.fgb', {type: ''});
  const batch = await readLastBatch(file);
  const processed = await processFileData({content: batch, fileCache: []});

  t.equal(processed[0].info.format, 'geojson', 'FlatGeobuf should process as geojson');
  t.equal(processed[0].data.rows.length, 1, 'should keep the FlatGeobuf feature');
  checkColumn(t, processed[0].data, 'name', 'integer', [1], 'FlatGeobuf');
  checkColumn(t, processed[0].data, 'reading', 'string', [null], 'FlatGeobuf');
  t.end();
});

test('#loader-registry -> acceptedFileFormats defaults to all formats', t => {
  t.ok(isKeplerFileFormatAccepted('kml'), 'kml is accepted by default');
  t.ok(isKeplerFileFormatAccepted('geojsonl'), 'geojsonl is accepted by default');
  t.ok(
    getAcceptedKeplerLoaderEntries().some(entry => entry.id === 'kml'),
    'KML stays in the default loader list'
  );
  t.ok(
    getAcceptedRemoteFileFormats().includes('kml'),
    'remote format list includes kml by default'
  );
  t.ok(getFileExtensions({loaders: []}).includes('kml'), 'file picker includes kml by default');
  t.ok(
    getFileExtensions({loaders: []}).includes('geojsonl'),
    'aliases stay accepted even when not shown as icons'
  );
  t.ok(isKeplerFileFormatAccepted('shp'), 'shp is accepted by default');
  t.ok(isKeplerFileFormatAccepted('xlsx'), 'xlsx is accepted by default');
  t.ok(isKeplerFileFormatAccepted('fgb'), 'fgb is accepted by default');
  t.ok(getFileExtensions({loaders: []}).includes('shp'), 'file picker includes shp');
  t.ok(getFileExtensions({loaders: []}).includes('zip'), 'file picker includes shapefile zip');
  t.ok(getFileExtensions({loaders: []}).includes('xlsx'), 'file picker includes xlsx');
  t.ok(getFileExtensions({loaders: []}).includes('pmtiles'), 'file picker includes PMTiles');
  t.ok(getFileExtensions({loaders: []}).includes('fgb'), 'file picker includes fgb');
  t.ok(getAcceptedRemoteFileFormats().includes('shp'), 'remote format list includes shp');
  t.ok(getAcceptedRemoteFileFormats().includes('xlsx'), 'remote format list includes xlsx');
  t.ok(getAcceptedRemoteFileFormats().includes('fgb'), 'remote format list includes fgb');
  t.deepEqual(
    getDisplayedFileExtensions({loaders: []}),
    ['csv', 'json', 'geojson', 'parquet', 'pmtiles', 'arrow', 'geojsonl', 'kml', 'gpx', 'tcx'],
    'Add Data shows Parquet fourth and PMTiles fifth'
  );
  t.deepEqual(
    getFileFormatNames({loaders: []}),
    [
      'CSV',
      'Json',
      'GeoJSON',
      'Arrow',
      'Parquet',
      'GeoJSONL',
      'KML',
      'GPX',
      'TCX',
      'Shapefile',
      'Zip',
      'Excel',
      'FlatGeobuf',
      'PMTiles'
    ],
    'upload copy lists format families, not every alias'
  );
  t.end();
});

test('#loader-registry -> acceptedFileFormats restricts loaders and UI lists', async t => {
  initApplicationConfig({acceptedFileFormats: ['csv', 'geojson']});
  try {
    t.ok(isKeplerFileFormatAccepted('csv'), 'csv remains accepted');
    t.ok(isKeplerFileFormatAccepted('tsv'), 'csv aliases remain accepted');
    t.ok(isKeplerFileFormatAccepted('GeoJSON'), 'geojson remains accepted');
    t.notOk(isKeplerFileFormatAccepted('kml'), 'kml is rejected');
    t.notOk(isKeplerFileFormatAccepted('parquet'), 'parquet is rejected');
    t.notOk(isKeplerFileFormatAccepted('shp'), 'shp is rejected');
    t.ok(isKeplerFileFormatAccepted('zip'), 'a zip of the allowed formats stays accepted');
    t.notOk(isKeplerFileFormatAccepted('xlsx'), 'xlsx is rejected');

    const ids = getAcceptedKeplerLoaderEntries().map(entry => entry.id);
    t.deepEqual(ids.sort(), ['csv', 'json'], 'only matching built-in loaders remain');

    const remote = getAcceptedRemoteFileFormats();
    t.deepEqual(
      remote,
      ['auto', 'csv', 'geojson', 'json'],
      'remote dropdown keeps auto plus accepted formats'
    );

    t.deepEqual(
      getFileExtensions({loaders: []}),
      ['csv', 'tsv', 'dsv', 'json', 'geojson', 'zip'],
      'file picker extensions follow the allowlist'
    );
    t.deepEqual(
      getFileFormatNames({loaders: []}),
      ['CSV', 'Json', 'GeoJSON', 'Zip'],
      'file picker labels follow the allowlist'
    );
    t.deepEqual(
      getDisplayedFileExtensions({loaders: []}),
      ['csv', 'json', 'geojson'],
      'Add Data icons follow the allowlist without aliases'
    );

    const kmlLoaders = await getKeplerLoaders({name: 'places.kml', type: ''});
    t.ok(
      kmlLoaders.every(loader => loader.id !== 'kml'),
      'KML files do not resolve the KML loader when it is not accepted'
    );
    const csvLoaders = await getKeplerLoaders({name: 'data.csv', type: ''});
    t.equal(csvLoaders[0], KeplerCSVLoader, 'CSV still resolves when accepted');
  } finally {
    initApplicationConfig({acceptedFileFormats: null});
  }
  t.end();
});

test('#loader-registry -> direct and streamed CSV infer mixed reporting dates as text', async t => {
  const reported = ['2025-03-18', '2024', '2024 launch'];
  for (const [values, expectedType, expectedFormat, name = 'reporting.csv'] of [
    [reported, 'string', ''],
    [[...reported].reverse(), 'string', '', 'reporting'],
    [['2025-03-18', '', '2024-02-29'], 'date', 'YYYY-M-D'],
    [['2025-03-18', '\\N', '2024-02-29'], 'date', 'YYYY-M-D'],
    [['2025-03-18', '\\\\N', '2024-02-29'], 'string', ''],
    [['17/09/2016', 'NA', '05/06/2016'], 'string', ''],
    [['05/06/2016', 'NULL', '17/09/2016'], 'date', 'D/M/YYYY']
  ]) {
    const csv = `Reported,Control\n${values.map(value => `${value},label`).join('\n')}`;
    const file = new File([csv], name, {type: 'text/csv'});
    const batch = await readLastBatch(file);
    const processed = await processFileData({content: batch, fileCache: []});
    for (const [path, {fields, rows}] of [
      ['direct', processCsvData(csv)],
      ['streamed', processed[0].data]
    ]) {
      const fixture = `${path}: ${JSON.stringify(values)}`;
      t.equal(fields[0].type, expectedType, fixture);
      t.equal(fields[0].format, expectedFormat, fixture);
      t.deepEqual(
        rows.map(row => row[0]),
        values.map(value => (value === '' || value === 'NULL' ? null : value)),
        fixture
      );
    }
  }
  t.end();
});

test('#loader-registry -> JSON and GeoJSON keep their existing date inference', async t => {
  const values = ['2025-03-18', '2024', '2024 launch'];
  const rowObjects = values.map(Reported => ({Reported}));
  const features = {
    type: 'FeatureCollection',
    features: rowObjects.map((properties, index) => ({
      type: 'Feature',
      geometry: {type: 'Point', coordinates: [index, index]},
      properties
    }))
  };
  const datasets = [
    ['row objects', processRowObject(rowObjects)],
    ['GeoJSON', processGeojson(features)]
  ];
  for (const [name, text, type] of [
    ['reports.json', JSON.stringify(rowObjects), 'application/json'],
    ['reports.ndjson', rowObjects.map(row => JSON.stringify(row)).join('\n'), 'application/ndjson'],
    ['reports.geojson', JSON.stringify(features), 'application/geo+json']
  ]) {
    const batch = await readLastBatch(new File([text], name, {type}));
    const [dataset] = await processFileData({content: batch, fileCache: []});
    datasets.push([name, dataset.data]);
  }
  for (const [name, {fields, rows}] of datasets) {
    const index = fields.findIndex(field => field.name === 'Reported');
    t.equal(fields[index].type, 'date', `${name} keeps the previously inferred field type`);
    t.equal(fields[index].format, 'YYYY-M-D', `${name} keeps the previous format`);
    t.deepEqual(
      rows.map(row => row[index]),
      values,
      `${name} preserves source values`
    );
  }
  t.end();
});

test('#loader-registry -> reads Parquet with the GEOMETRY logical type', async t => {
  // Written by pyarrow 27 with a geoarrow.wkb column, so there is no `geo` file metadata.
  // `name` is a large string and `kind` is a dictionary.
  const bytes = readFileSync('test/fixtures/geometry-logical-type.parquet');

  for (const [name, type] of [
    ['points.parquet', ''],
    ['points', 'application/octet-stream']
  ]) {
    const batch = await readLastBatch(new File([bytes], name, {type}));
    const [{data}] = await processFileData({content: batch, fileCache: []});

    t.deepEqual(
      data.fields.map(field => [field.name, field.type]),
      [
        ['name', 'string'],
        ['kind', 'string'],
        ['geometry', 'geoarrow']
      ],
      `${name} detects the geometry and string columns`
    );
    t.deepEqual(
      data.cols.slice(0, 2).map(col => [...col]),
      [
        ['San Francisco', null],
        ['city', 'city']
      ],
      `${name} keeps the property values`
    );
    t.deepEqual(
      [...data.cols[2]].map(wkb => parseSync(wkb, WKBLoader).coordinates),
      [
        [-122.4, 37.8],
        [2.35, 48.85]
      ],
      `${name} keeps the geometries`
    );
  }
  t.end();
});

test('#loader-registry -> keeps the GeoParquet 1.x file metadata', async t => {
  const wkb = new Uint8Array(21);
  const view = new DataView(wkb.buffer);
  view.setUint8(0, 1);
  view.setUint32(1, 1, true);
  view.setFloat64(5, 2.35, true);
  view.setFloat64(13, 48.85, true);
  const geo = JSON.stringify({
    version: '1.1.0',
    primary_column: 'geometry',
    columns: {geometry: {encoding: 'WKB', geometry_types: ['Point']}}
  });
  const table = new Table({geometry: vectorFromArray([wkb], new Binary())});
  const bytes = parquetWasm.writeParquet(
    parquetWasm.Table.fromIPCStream(tableToIPC(table, 'stream')),
    new parquetWasm.WriterPropertiesBuilder().setKeyValueMetadata(new Map([['geo', geo]])).build()
  );

  const batch = await readLastBatch(new File([bytes], 'point.parquet'));
  const [{data}] = await processFileData({content: batch, fileCache: []});

  t.equal(data.fields[0].type, 'geoarrow', 'the column named in `geo` is a geometry');
  t.deepEqual([...data.metadata], [['geo', geo]], 'the dataset keeps the `geo` metadata');
  t.end();
});

test('#loader-registry -> reports invalid Parquet files', async t => {
  const bytes = readFileSync('test/fixtures/geometry-logical-type.parquet');
  // The footer is intact, but the first data page is not.
  const damaged = Uint8Array.from(bytes).fill(0xff, 4, 60);
  for (const [name, content] of [
    ['cut-off', bytes.subarray(0, 200)],
    ['damaged', damaged]
  ]) {
    try {
      await readLastBatch(new File([content], `${name}.parquet`));
      t.fail(`a ${name} file should be rejected`);
    } catch (error) {
      t.ok(/parquet/i.test(String(error)), `a ${name} file is rejected with a Parquet error`);
    }
  }

  const next = await readLastBatch(new File([bytes], 'points.parquet'));
  const [valid] = await processFileData({content: next, fileCache: []});
  t.equal(valid.data.cols[0].length, 2, 'a valid file still loads after the failures');
  t.end();
});
