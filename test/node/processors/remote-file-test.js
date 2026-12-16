// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import {VisStateActions} from '@kepler.gl/actions';
import {INITIAL_VIS_STATE, mergeFilters, mergeLayers, visStateReducer} from '@kepler.gl/reducers';
import {drainTasksForTesting} from '@kepler.gl/tasks';
import {createNewDataEntryMock} from 'test/helpers/table-utils';
import {
  fetchRemoteFile,
  fetchRemoteFileAsKeplerFile,
  getExtensionFromUrl,
  getFileNameForRemoteUrl,
  getMimeTypeForFormat,
  isRemoteDatasetUrl,
  loadExternallyHostedDataset,
  hydrateExternallyHostedDataset,
  processKeplerglJSON,
  remoteDatasetFromUrl
} from '@kepler.gl/processors';

async function getGisEncoders() {
  const {serialize} = await import('flatgeobuf/lib/mjs/geojson.js');
  return {
    kml: rows => `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      <Schema id="s"><SimpleField name="code" type="string"/><SimpleField name="district" type="string"/></Schema>
      ${rows
        .map(
          properties => `<Placemark><ExtendedData><SchemaData schemaUrl="#s">
          ${Object.entries(properties)
            .map(([key, value]) => `<SimpleData name="${key}">${value}</SimpleData>`)
            .join('')}
        </SchemaData></ExtendedData><Point><coordinates>1,2</coordinates></Point></Placemark>`
        )
        .join('')}
    </Document></kml>`,
    fgb: rows =>
      serialize({
        type: 'FeatureCollection',
        features: rows.map(properties => ({
          type: 'Feature',
          properties,
          geometry: {type: 'Point', coordinates: [1, 2]}
        }))
      })
  };
}

test('#remote-file -> KML and FlatGeobuf preserve saved field types on reload and refresh', async t => {
  const sources = await getGisEncoders();
  const originalFetch = global.fetch;
  try {
    for (const [format, encode] of Object.entries(sources)) {
      const source = `https://example.com/stations.${format}`;
      const codes = ['00120', '00121', '00122'];
      const stations = codes =>
        codes.map(code => ({
          district: '009',
          code,
          score: '1.5',
          flag: 'yes',
          observed: '2024-01-02T05:30:00.125+05:30',
          day: '2024-02-29'
        }));
      let rows = stations(codes);
      let etag = '"v1"';
      global.fetch = async () => new Response(encode(rows), {headers: {etag}});
      const fresh = await hydrateExternallyHostedDataset(remoteDatasetFromUrl(source, format));
      const code = fresh.data.fields.find(f => f.name === 'code');
      t.equal(code.type, 'string', `${format} fresh import uses the source type`);
      t.deepEqual(
        fresh.data.rows.map(row => row[code.fieldIdx]),
        codes,
        'keeps the original codes'
      );

      // Pre-fix URL maps stored the inferred numeric field and a source URL, with no rows.
      const id = 'stations';
      const saved = processKeplerglJSON({
        datasets: [
          {
            version: 'v1',
            data: {
              id,
              type: 'externally-hosted',
              label: 'Stations',
              metadata: {source, format},
              allData: [],
              fields: [
                {name: '_geojson', type: 'geojson', analyzerType: 'GEOMETRY', format: ''},
                {name: 'code', type: 'integer', analyzerType: 'INT', format: ''},
                {name: 'score', type: 'real', analyzerType: 'FLOAT', format: ''},
                {name: 'flag', type: 'boolean', analyzerType: 'BOOLEAN', format: ''},
                {
                  name: 'observed',
                  type: 'timestamp',
                  analyzerType: 'DATETIME',
                  format: 'YYYY-M-DTH:m:s'
                },
                {name: 'day', type: 'date', analyzerType: 'DATE', format: 'YYYY-M-D'}
              ]
            }
          }
        ],
        config: {
          version: 'v1',
          config: {
            visState: {
              layers: [
                {
                  type: 'geojson',
                  id: 'points',
                  config: {dataId: id, columns: {geojson: '_geojson'}, visConfig: {filled: true}},
                  visualChannels: {
                    colorField: {name: 'code', type: 'integer'},
                    colorScale: 'quantile'
                  }
                }
              ],
              filters: [
                {
                  id: 'selected',
                  dataId: [id],
                  name: ['code'],
                  type: 'range',
                  value: [120, 121],
                  enabled: true
                }
              ]
            }
          }
        }
      });
      const hydrated = await hydrateExternallyHostedDataset(saved.datasets[0]);
      const datasets = await createNewDataEntryMock(hydrated);
      let state = mergeLayers({...INITIAL_VIS_STATE, datasets}, saved.config.visState.layers, true);
      state = mergeFilters(state, saved.config.visState.filters, true);

      const checkState = (expectedCodes, selected) => {
        const table = state.datasets[id];
        t.equal(
          table.fields.find(f => f.name === 'code').type,
          'integer',
          'keeps the existing type'
        );
        t.deepEqual(
          table.allIndexes.map(i => table.getValue('code', i)),
          expectedCodes,
          'parses numeric cells'
        );
        t.deepEqual(
          table.allIndexes.map(i => table.getValue('_geojson', i).properties.code),
          expectedCodes,
          'parses feature properties'
        );
        t.equal(table.getValue('district', 0), '009', 'preserves a new string column');
        t.equal(state.layers[0].config.colorScale, 'quantile', 'keeps numeric coloring');
        t.equal(state.filters[0].type, 'range', 'keeps the range filter');
        table.filterTableCPU(state.filters, state.layers);
        t.deepEqual(table.filteredIdxCPU, selected, 'selects rows within the saved range');
      };
      checkState([120, 121, 122], [0, 1]);

      const refresh = async (nextRows, nextEtag) => {
        rows = nextRows;
        etag = nextEtag;
        drainTasksForTesting();
        state = visStateReducer(state, VisStateActions.refreshDataset(id));
        const [task] = drainTasksForTesting();
        const action = await new Promise(resolve =>
          task.run((effect, succeed, fail) => effect(succeed, fail), resolve, resolve)
        );
        state = visStateReducer(state, action);
        return state.datasets[id];
      };
      const previous = await refresh(stations(['00122', '00120', '00123']), '"v2"');
      checkState([122, 120, 123], [1]);
      t.equal(previous.getValue('score', 0), 1.5, 'parses compatible real numbers');
      t.equal(previous.getValue('flag', 0), true, 'parses compatible booleans');
      t.equal(previous.metadata.etag, '"v2"', 'commits the successful response validator');

      for (const [field, value] of [
        ['code', '121.9'],
        ['code', '120A'],
        ['score', '5.2kg'],
        ['score', 'Infinity'],
        ['code', '42.00000000000000001'],
        ['flag', 'unknown'],
        ['observed', '2024-01-02T05:30:00junk'],
        ['day', '2023-02-29']
      ]) {
        // The invalid cell follows the 50-row inference sample.
        const incoming = stations(Array(51).fill('00999'));
        incoming[50][field] = value;
        const rejected = await refresh(incoming, '"v3"');
        t.equal(rejected.metadata.refreshStatus, 'error', `${format} rejects ${field}=${value}`);
        t.ok(rejected.metadata.refreshError?.includes(field), 'reports the field');
        t.ok(rejected.metadata.refreshError?.includes(value), 'reports the original value');
        t.equal(rejected.metadata.etag, '"v2"', 'retains the last successful ETag');
        t.equal(
          rejected.dataContainer,
          previous.dataContainer,
          'retains the previous data container'
        );
      }
      checkState([122, 120, 123], [1]);
      const retry = stations(['00121', '00123']);
      delete retry[1].score;
      const recovered = await refresh(retry, '"v4"');
      t.equal(recovered.getValue('score', 1), null, 'a missing attribute stays nullable');
      t.equal(recovered.metadata.refreshStatus, 'idle', 'a compatible retry succeeds');
      t.equal(recovered.metadata.etag, '"v4"', 'commits the recovered response validator');
      checkState([121, 123], [0]);
    }
  } finally {
    global.fetch = originalFetch;
  }
  t.end();
});

test('#remote-file -> restores legacy GIS attributes while preserving declared text on fresh imports', async t => {
  const sources = await getGisEncoders();
  const originalFetch = global.fetch;
  const feature = {
    type: 'Feature',
    properties: {},
    geometry: {type: 'Point', coordinates: [-73, 40]}
  };
  const collection = JSON.stringify({type: 'FeatureCollection', features: [feature]});
  const codes = ['null', 'NULL', 'Null', '/N', 'NaN', '42.0', '1.2e2'];
  try {
    for (const [format, encode] of Object.entries(sources)) {
      const source = `https://example.com/legacy.${format}`;
      const rows = codes.map((code, i) => ({
        code,
        census_id: 123 + i,
        location: '-73.25,40.50',
        attribute_geojson: collection,
        at: i % 2 ? '2024-06-02T12:34:00' : '2024-06-02T12:34:00.123',
        clock: i % 2 ? '11:30 AM' : '11:30 PM'
      }));
      global.fetch = async () => new Response(encode(rows));
      const load = existingFields => loadExternallyHostedDataset({source, format, existingFields});
      const column = (data, name) =>
        data.rows.map(row => row[data.fields.find(f => f.name === name).fieldIdx]);
      const fresh = (await load()).data;
      t.deepEqual(column(fresh, 'code'), codes, `${format} retains declared text literally`);
      t.deepEqual(
        column(fresh, '_geojson').map(f => f.properties.code),
        codes,
        'feature properties retain the same strings'
      );

      const fields = [
        {name: 'code', type: 'integer', analyzerType: 'INT'},
        {name: 'census_id', type: 'string', analyzerType: 'STRING'},
        {name: 'location', type: 'geojson', analyzerType: 'PAIR_GEOMETRY_FROM_STRING'},
        {name: 'attribute_geojson', type: 'geojson', analyzerType: 'GEOMETRY'},
        {name: 'clock', type: 'timestamp', format: 'H:m', analyzerType: 'TIME'}
      ];
      for (const timeFormat of ['YYYY-M-DTH:m:s', 'YYYY-M-DTHH:mm:ss.SSSS']) {
        const savedFields = [
          ...fields,
          {name: 'at', type: 'timestamp', format: timeFormat, analyzerType: 'DATETIME'}
        ];
        const {data} = await load(savedFields);
        t.deepEqual(
          column(data, 'code'),
          [null, null, null, null, null, 42, 120],
          'restores nullable integers exactly'
        );
        t.deepEqual(
          column(data, 'census_id'),
          rows.map(r => (format === 'fgb' ? r.census_id : String(r.census_id))),
          'retains native identifier values'
        );
        for (const {name, type} of savedFields) {
          t.equal(
            data.fields.find(f => f.name === name).type,
            type,
            `restores the saved type of ${name}`
          );
        }
        for (const name of ['location', 'attribute_geojson', 'clock', 'at']) {
          t.deepEqual(
            column(data, name),
            rows.map(r => r[name]),
            `preserves ${name}`
          );
        }
      }
      for (const [name, value] of [
        ['location', '-73.25,40.50junk'],
        [
          'attribute_geojson',
          JSON.stringify({
            type: 'FeatureCollection',
            features: [feature, {type: 'Feature', geometry: {type: 'Point', coordinates: []}}]
          })
        ],
        ['clock', '13:30 PM']
      ]) {
        global.fetch = async () => new Response(encode([{...rows[0], [name]: value}]));
        try {
          await load(fields);
          t.fail(`${format} must reject malformed ${name}`);
        } catch (error) {
          t.ok(
            error.message.includes(name) && error.message.includes(value),
            `${format} reports the invalid field and value`
          );
        }
      }
    }
  } finally {
    global.fetch = originalFetch;
  }
  t.end();
});

test('#remote-file -> recognizes only the established CSV header', async t => {
  const originalFetch = global.fetch;
  const metadata = {
    source: 'https://example.com/live.csv',
    csvHeader: ['lat', 'lng', 'value']
  };
  try {
    for (const body of [
      'lat,lng,value',
      '\ufeff"lat",lng,"value"\r\n',
      '\nlat,lng,value\n\n',
      'lat\tlng\tvalue\n',
      'lat;lng;value\n',
      'lat|lng|value\n'
    ]) {
      global.fetch = async () => new Response(body, {headers: {etag: 'empty'}});
      const result = await loadExternallyHostedDataset(metadata);
      t.deepEqual(result.data, {fields: [], rows: []}, 'clears rows using established types');
      t.equal(result.notModified, false, 'empty is a new snapshot');
      t.equal(result.etag, 'empty', 'retains response validators');
    }
    const csvHeader = ['la,t', 'ln\ng', 'say "hi"', 'a.*'];
    global.fetch = async () => new Response('"la,t","ln\ng","say ""hi""",a.*\n');
    const result = await loadExternallyHostedDataset({...metadata, csvHeader});
    t.deepEqual(result.data.rows, [], 'recognizes quoted delimiters, newlines and escaped quotes');

    for (const body of [
      '',
      '\n \t\r\n',
      '"lat,lng,value\n',
      'lat,lng,"value',
      '"lat"oops,lng,value\n',
      'lat"oops,lng,value\n',
      'value,lng,lat\n',
      'lat,lng\n',
      'lat,lng,value,new\n'
    ]) {
      global.fetch = async () => new Response(body);
      try {
        await loadExternallyHostedDataset(metadata);
        t.fail('blank, malformed or changed headers must not clear the table');
      } catch (error) {
        t.ok(error instanceof Error, 'rejects unsupported empty snapshots');
      }
    }
    global.fetch = async () => new Response('lat,lng,value\n');
    try {
      await loadExternallyHostedDataset({source: metadata.source});
      t.fail('initially empty imports must retain their existing error behavior');
    } catch (error) {
      t.ok(error instanceof Error, 'requires an established table');
    }
  } finally {
    global.fetch = originalFetch;
  }
  t.end();
});

test('#remote-file -> header matching cannot reinterpret a column delimiter', async t => {
  const originalFetch = global.fetch;
  const source = 'https://example.com/live.csv';
  const fixtures = [
    ...[',', '\t', ';', '|'].map(delimiter => [
      `"a${delimiter}b"\nvalue\n`,
      `a${delimiter}b\n`,
      `"a${delimiter}b"\n`
    ]),
    ['lat,lng,"a,b,c,d"\n37,-122,1\n38,-123,2\n', 'lat;lng;a,b,c,d\n', 'lat;lng;"a,b,c,d"\n']
  ];
  try {
    for (const [populated, ambiguous, quoted] of fixtures) {
      let body = populated;
      global.fetch = async () => new Response(body);
      const loaded = await loadExternallyHostedDataset({source});
      const csvHeader = loaded.data.fields.map(field => field.name);
      body = ambiguous;
      try {
        await loadExternallyHostedDataset({source, csvHeader});
        t.fail('a different delimiter interpretation must not clear existing data');
      } catch (error) {
        t.ok(error instanceof Error, 'rejects the ambiguous header');
      }
      body = quoted;
      const result = await loadExternallyHostedDataset({source, csvHeader});
      t.deepEqual(result.data, {fields: [], rows: []}, 'accepts the quoted established header');
    }
  } finally {
    global.fetch = originalFetch;
  }
  t.end();
});

test('#remote-file -> header-only refresh uses CSV parsing and imported column order', async t => {
  const originalFetch = global.fetch;
  const fixtures = [
    ['live.csv', 'text/csv', 'lat,lng,a|b', '37,-122,1', ['lat', 'lng', 'a|b']],
    ['live.csv', 'text/csv', 'lat;lng;a,b', '37;-122;1', ['lat', 'lng', 'a,b']],
    [
      'live.tsv',
      'text/tab-separated-values',
      'lat\tlng\tvalue',
      '37\t-122\t1',
      ['lat', 'lng', 'value']
    ],
    ['live.dsv', 'text/dsv', 'lat;lng;value', '37;-122;1', ['lat', 'lng', 'value']],
    [
      'live',
      'text/tab-separated-values',
      'lat\tlng\tvalue',
      '37\t-122\t1',
      ['lat', 'lng', 'value']
    ],
    ['live.csv', 'text/csv', '2025,2024,value', '1,2,3', ['2024', '2025', 'value']]
  ];
  try {
    for (const [name, mimeType, header, row, expectedNames] of fixtures) {
      let body = `${header}\n${row}\n`;
      global.fetch = async () => new Response(body, {headers: {'content-type': mimeType}});
      const source = `https://example.com/${name}`;
      const loaded = await loadExternallyHostedDataset({source});
      const csvHeader = loaded.data.fields.map(field => field.name);
      t.deepEqual(csvHeader, expectedNames, 'establishes columns using the normal import path');
      body = `${header}\n`;
      try {
        const result = await loadExternallyHostedDataset({source, csvHeader});
        t.deepEqual(result.data, {fields: [], rows: []}, 'recognizes the unchanged empty snapshot');
      } catch (error) {
        t.fail(`unchanged header-only ${name} rejected: ${error.message}`);
      }
    }
  } finally {
    global.fetch = originalFetch;
  }
  t.end();
});

test('#remote-file -> getExtensionFromUrl', t => {
  t.equal(getExtensionFromUrl('https://example.com/data.geojson'), 'geojson');
  t.equal(
    getExtensionFromUrl('https://example.com/data.csv?sv=2020-08-04&sig=abc'),
    'csv',
    'should ignore SAS query params'
  );
  t.equal(
    getExtensionFromUrl('https://account.blob.core.windows.net/container/abc123?sv=1&sig=2'),
    '',
    'should return empty string when the blob name has no extension'
  );
  t.end();
});

test('#remote-file -> getMimeTypeForFormat', t => {
  t.equal(getMimeTypeForFormat('auto'), undefined);
  t.equal(getMimeTypeForFormat(undefined), undefined);
  t.equal(getMimeTypeForFormat('csv'), 'text/csv');
  t.equal(getMimeTypeForFormat('parquet'), 'application/vnd.apache.parquet');
  t.equal(getMimeTypeForFormat('arrow'), 'application/vnd.apache.arrow.file');
  t.equal(getMimeTypeForFormat('kml'), 'application/vnd.google-earth.kml+xml');
  t.equal(getMimeTypeForFormat('geojsonl'), 'application/geo+x-ndjson');
  t.equal(getMimeTypeForFormat('shp'), 'application/x-esri-shapefile');
  t.equal(
    getMimeTypeForFormat('xlsx'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  t.equal(getMimeTypeForFormat('fgb'), 'application/x-flatgeobuf');
  t.end();
});

test('#remote-file -> getFileNameForRemoteUrl', t => {
  t.equal(
    getFileNameForRemoteUrl('https://example.com/path/quakes.csv'),
    'quakes.csv',
    'should use the URL path filename'
  );
  t.equal(
    getFileNameForRemoteUrl('https://example.com/path/quakes.csv?sv=2020&sig=abc'),
    'quakes.csv',
    'should strip query params'
  );
  t.equal(
    getFileNameForRemoteUrl(
      'https://account.blob.core.windows.net/container/abc123?sv=1',
      'geojson'
    ),
    'abc123.geojson',
    'should append an explicit format when the blob name has no extension'
  );
  t.equal(
    getFileNameForRemoteUrl('https://example.com/container/blob', 'auto', 'text/csv'),
    'blob.csv',
    'should use Content-Type when format is auto and the URL has no extension'
  );
  t.equal(
    getFileNameForRemoteUrl('https://example.com/data.json', 'geojson'),
    'data.geojson',
    'should replace the extension when an explicit format is provided'
  );
  t.end();
});

test('#remote-file -> isRemoteDatasetUrl', t => {
  t.ok(isRemoteDatasetUrl('https://example.com/data.csv'), 'https is allowed');
  t.ok(isRemoteDatasetUrl('http://example.com/data.csv'), 'http is allowed');
  t.notOk(isRemoteDatasetUrl('javascript:alert(1)'), 'javascript: is rejected');
  t.notOk(isRemoteDatasetUrl('file:///tmp/data.csv'), 'file: is rejected');
  t.notOk(isRemoteDatasetUrl('ftp://example.com/data.csv'), 'ftp is rejected');
  t.notOk(isRemoteDatasetUrl('not a url'), 'invalid URLs are rejected');
  t.end();
});

test('#remote-file -> fetchRemoteFileAsKeplerFile rejects non-http URLs', async t => {
  try {
    await fetchRemoteFileAsKeplerFile('javascript:alert(1)');
    t.fail('should reject javascript: URLs');
  } catch (error) {
    t.ok(error instanceof Error, 'should throw');
    t.ok(/http or https/i.test(error.message), 'should mention http or https');
  }
  t.end();
});

test('#remote-file -> fetchRemoteFileAsKeplerFile does not dump error bodies', async t => {
  const origFetch = global.fetch;
  global.fetch = async () =>
    new Response(`${'<!DOCTYPE html><html><body>Not Found '.repeat(500)}</body></html>`, {
      status: 404,
      statusText: 'Not Found'
    });

  try {
    await fetchRemoteFileAsKeplerFile('https://example.com/missing.csv');
    t.fail('should reject HTTP errors');
  } catch (error) {
    t.ok(error instanceof Error, 'should throw');
    t.equal(
      error.message,
      'Failed to fetch https://example.com/missing.csv (404 Not Found)',
      'should report status without the response body'
    );
    t.ok(!error.message.includes('<html>'), 'should not include HTML from the error page');
  } finally {
    global.fetch = origFetch;
  }
  t.end();
});

test('#remote-file -> fetchRemoteFileAsKeplerFile progress without Content-Length', async t => {
  const origFetch = global.fetch;
  const chunks = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])];
  let i = 0;
  global.fetch = async () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          if (i < chunks.length) {
            controller.enqueue(chunks[i++]);
          } else {
            controller.close();
          }
        }
      }),
      {status: 200}
    );

  try {
    const percents = [];
    await fetchRemoteFileAsKeplerFile('https://example.com/data.csv', 'csv', ({percent}) => {
      percents.push(percent);
    });
    t.ok(percents.length, 'should emit progress');
    t.equal(percents[percents.length - 1], 1, 'should emit 100% when the blob is fully read');
  } finally {
    global.fetch = origFetch;
  }
  t.end();
});

test('#remote-file -> fetchRemoteFileAsKeplerFile progress with Content-Length', async t => {
  const origFetch = global.fetch;
  const chunks = [new Uint8Array([1, 2, 3, 4]), new Uint8Array([5, 6, 7, 8])];
  let i = 0;
  global.fetch = async () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          if (i < chunks.length) {
            controller.enqueue(chunks[i++]);
          } else {
            controller.close();
          }
        }
      }),
      {status: 200, headers: {'content-length': '8'}}
    );

  try {
    const percents = [];
    await fetchRemoteFileAsKeplerFile('https://example.com/data.csv', 'csv', ({percent}) => {
      percents.push(percent);
    });
    t.ok(
      percents.some(p => p > 0 && p < 1),
      'should emit intermediate percent when Content-Length is known'
    );
    t.equal(percents[percents.length - 1], 1, 'should emit 100% when complete');
  } finally {
    global.fetch = origFetch;
  }
  t.end();
});

test('#remote-file -> fetchRemoteFileAsKeplerFile uses the default HTTP cache', async t => {
  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    t.equal(init?.cache, undefined, 'first remote URL load should not set cache: no-store');
    t.equal(init?.headers, undefined, 'a load without validators should not add headers');
    return new Response('a,b\n1,2', {status: 200, headers: {'content-type': 'text/csv'}});
  };

  try {
    await fetchRemoteFileAsKeplerFile('https://example.com/data.csv', 'csv');
  } finally {
    global.fetch = origFetch;
  }
  t.end();
});

test('#remote-file -> fetchRemoteFile refreshes cross-origin files without conditional headers', async t => {
  const origFetch = global.fetch;
  const origLocation = global.location;
  global.location = {origin: 'http://localhost:8080'};
  global.fetch = async (url, init) => {
    t.equal(url, 'http://localhost:8081/refresh.csv', 'should keep the source URL unchanged');
    t.equal(init.headers, undefined, 'should not add headers that trigger a CORS preflight');
    t.equal(init.cache, 'no-store', 'should still bypass the HTTP cache');
    return new Response('a,b\n3,4', {
      status: 200,
      headers: {'content-type': 'text/csv', 'last-modified': 'Sat, 24 Oct 2026 20:08:04 GMT'}
    });
  };

  try {
    for (const validators of [
      {etag: '"abc"'},
      {lastModified: 'Tue, 20 Oct 2015 07:28:00 GMT'},
      {etag: '"abc"', lastModified: 'Tue, 20 Oct 2015 07:28:00 GMT'}
    ]) {
      const result = await fetchRemoteFile('http://localhost:8081/refresh.csv', {
        ...validators,
        bypassCache: true
      });
      t.notOk(result.notModified, 'should report a refreshed file');
      t.equal(await result.file.text(), 'a,b\n3,4', 'should return the fresh file contents');
      t.equal(
        result.lastModified,
        'Sat, 24 Oct 2026 20:08:04 GMT',
        'should still capture response validators'
      );
    }
  } finally {
    global.fetch = origFetch;
    if (origLocation === undefined) {
      delete global.location;
    } else {
      global.location = origLocation;
    }
  }
  t.end();
});

test('#remote-file -> fetchRemoteFile returns notModified on same-origin 304', async t => {
  const origFetch = global.fetch;
  const origLocation = global.location;
  global.location = {origin: 'https://example.com'};
  global.fetch = async (url, init) => {
    t.equal(init.headers['If-None-Match'], '"abc"', 'should send If-None-Match');
    t.equal(
      init.headers['If-Modified-Since'],
      'Tue, 20 Oct 2015 07:28:00 GMT',
      'should send If-Modified-Since'
    );
    t.equal(init.cache, 'no-store', 'refresh fetches should bypass the HTTP cache');
    return new Response(null, {
      status: 304,
      headers: {etag: '"xyz"', 'last-modified': 'Wed, 21 Oct 2015 07:28:00 GMT'}
    });
  };

  try {
    const result = await fetchRemoteFile('https://example.com/data.csv', {
      etag: '"abc"',
      lastModified: 'Tue, 20 Oct 2015 07:28:00 GMT',
      bypassCache: true
    });
    t.ok(result.notModified, 'should report notModified');
    t.equal(result.file, null, 'should not return a file');
    t.equal(result.etag, '"xyz"', 'should prefer the 304 response ETag');
    t.equal(
      result.lastModified,
      'Wed, 21 Oct 2015 07:28:00 GMT',
      'should prefer the 304 response Last-Modified'
    );
  } finally {
    global.fetch = origFetch;
    if (origLocation === undefined) {
      delete global.location;
    } else {
      global.location = origLocation;
    }
  }
  t.end();
});
