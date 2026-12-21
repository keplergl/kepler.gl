// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape-catch';

import {DatasetType, LAYER_TYPES} from '@kepler.gl/constants';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {
  createDataContainer,
  extractRowsInsideFeature,
  isExtractableDataset,
  isExtractableLayer
} from '@kepler.gl/utils';
import {mockPolygonFeature} from 'test/fixtures/polygon';

test('extract-dataset-utils -> isExtractableDataset', t => {
  t.notOk(isExtractableDataset(null), 'null is not extractable');
  t.notOk(
    isExtractableDataset({
      type: DatasetType.VECTOR_TILE,
      fields: [],
      dataContainer: createDataContainer([[1]])
    }),
    'vector tiles are not extractable'
  );
  t.ok(
    isExtractableDataset({
      fields: [{name: 'lat', type: 'real'}],
      dataContainer: createDataContainer([[1]])
    }),
    'local tables with rows are extractable'
  );
  t.end();
});

test('extract-dataset-utils -> isExtractableLayer', t => {
  const datasets = {
    local: {
      fields: [{name: 'lat', type: 'real'}],
      dataContainer: createDataContainer([[1]])
    }
  };
  t.ok(
    isExtractableLayer({type: LAYER_TYPES.point, config: {dataId: 'local'}}, datasets),
    'layers on local datasets are extractable'
  );
  t.notOk(
    isExtractableLayer({config: {dataId: 'missing'}}, datasets),
    'layers without a dataset are not extractable'
  );
  t.notOk(
    isExtractableLayer({type: LAYER_TYPES.trip, config: {dataId: 'local'}}, datasets),
    'trip layers have no polygon clip and should not be extractable'
  );
  for (const type of [
    LAYER_TYPES.s2,
    LAYER_TYPES.a5,
    LAYER_TYPES.geohash,
    LAYER_TYPES['3D'],
    LAYER_TYPES.flowField
  ]) {
    t.ok(
      isExtractableLayer({type, config: {dataId: 'local'}}, datasets),
      `${type} can extract rows using its polygon filter`
    );
  }
  t.ok(
    isExtractableLayer(
      {
        type: LAYER_TYPES.vectorTile,
        config: {dataId: 'tiles'}
      },
      {
        tiles: {
          type: DatasetType.VECTOR_TILE,
          disableDataOperation: true,
          fields: [],
          dataContainer: createDataContainer([])
        }
      }
    ),
    'vector tile layers are extractable from the loaded tile cache'
  );
  t.ok(
    isExtractableLayer(
      {
        type: LAYER_TYPES.rasterTile,
        config: {dataId: 'raster'}
      },
      {
        raster: {
          type: DatasetType.RASTER_TILE,
          fields: [],
          dataContainer: createDataContainer([])
        }
      }
    ),
    'raster tile layers are extractable from the loaded tile cache'
  );
  t.ok(
    isExtractableLayer(
      {type: LAYER_TYPES.wms, config: {dataId: 'wms'}},
      {wms: {type: DatasetType.WMS_TILE, fields: [], dataContainer: createDataContainer([])}}
    ),
    'WMS layers are extractable as a GetMap image clip'
  );
  t.notOk(
    isExtractableLayer({type: LAYER_TYPES.wms, config: {dataId: null}}, {}),
    'WMS layers without a dataset are not extractable'
  );
  t.end();
});

test('extract-dataset-utils -> 3D tile layers are extractable except Google tiles', t => {
  const layer = {
    type: LAYER_TYPES.tile3d,
    config: {dataId: 'tiles'},
    canExtractData: true,
    extractInsideFeature: () => ({kind: 'table', fields: [], rows: [[1]], rowCount: 1})
  };
  const datasets = url => ({
    tiles: {
      type: DatasetType.TILE_3D,
      metadata: {tile3dUrl: url},
      fields: [],
      dataContainer: createDataContainer([])
    }
  });
  for (const url of [
    'https://example.com/pointcloud/tileset.json',
    'https://assets.ion.cesium.com/43978/tileset.json',
    'https://tiles.arcgis.com/tiles/z2tnIkrLQ2BRzr6P/arcgis/rest/services/SceneServer/layers/0'
  ]) {
    t.ok(isExtractableLayer(layer, datasets(url)), `${url} can be extracted`);
  }
  const google = datasets('https://tile.googleapis.com/v1/3dtiles/root.json');
  t.notOk(isExtractableLayer(layer, google), 'Google Photorealistic 3D Tiles cannot be extracted');
  t.equal(
    extractRowsInsideFeature({layer, dataset: google.tiles, feature: mockPolygonFeature}),
    null,
    'extraction refuses Google 3D tiles even when called directly'
  );
  t.notOk(
    isExtractableLayer({...layer, canExtractData: false}, datasets('https://example.com/t.json')),
    'layers that refuse extraction are not listed'
  );
  t.notOk(isExtractableLayer(layer, {}), '3D tile layers without a dataset are not extractable');
  t.end();
});

test('extract-dataset-utils -> extractRowsInsideFeature vector tiles', t => {
  const layer = {
    type: LAYER_TYPES.vectorTile,
    config: {dataId: 'tiles', uniqueIdField: 'id'},
    tileDataset: {
      getTiles: () => [
        {
          content: [
            {
              type: 'Feature',
              properties: {id: 1, name: 'inside'},
              geometry: {type: 'Point', coordinates: [30.5, 12.25]}
            },
            {
              type: 'Feature',
              properties: {id: 1, name: 'duplicate-tile'},
              geometry: {type: 'Point', coordinates: [30.5, 12.25]}
            },
            {
              type: 'Feature',
              properties: {id: 2, name: 'outside'},
              geometry: {type: 'Point', coordinates: [35.5, 12.25]}
            }
          ]
        }
      ]
    }
  };

  const extracted = extractRowsInsideFeature({
    layer,
    dataset: {
      type: DatasetType.VECTOR_TILE,
      disableDataOperation: true,
      fields: [],
      dataContainer: createDataContainer([])
    },
    feature: mockPolygonFeature
  });

  t.equal(extracted.kind, 'geojson', 'Vector tile extract should return GeoJSON features');
  t.equal(
    extracted.rowCount,
    1,
    'Should keep the point inside the polygon and drop tile duplicates'
  );
  t.equal(extracted.features[0].properties.name, 'inside');
  t.end();
});

test('extract-dataset-utils -> extractRowsInsideFeature vector tiles intersection', t => {
  const layer = {
    type: LAYER_TYPES.vectorTile,
    config: {dataId: 'tiles', uniqueIdField: 'id'},
    tileDataset: {
      getTiles: () => [
        {
          content: [
            {
              type: 'Feature',
              properties: {id: 1, name: 'crossing-line'},
              geometry: {
                type: 'LineString',
                coordinates: [
                  [27, 13],
                  [34, 13]
                ]
              }
            },
            {
              type: 'Feature',
              properties: {id: 2, name: 'containing-polygon'},
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [20, 5],
                    [40, 5],
                    [40, 20],
                    [20, 20],
                    [20, 5]
                  ]
                ]
              }
            },
            {
              type: 'Feature',
              properties: {id: 3, name: 'disjoint-line'},
              geometry: {
                type: 'LineString',
                coordinates: [
                  [40, 20],
                  [41, 21]
                ]
              }
            }
          ]
        }
      ]
    }
  };

  const extracted = extractRowsInsideFeature({
    layer,
    dataset: {
      type: DatasetType.VECTOR_TILE,
      disableDataOperation: true,
      fields: [],
      dataContainer: createDataContainer([])
    },
    feature: mockPolygonFeature
  });

  t.equal(extracted.kind, 'geojson', 'Vector tile extract should return GeoJSON features');
  t.deepEqual(
    extracted.features.map(feature => feature.properties.name).sort(),
    ['containing-polygon', 'crossing-line'],
    'Should keep a crossing line and a polygon that contains the drawing'
  );
  t.end();
});

test('extract-dataset-utils -> extractRowsInsideFeature unsupported layer', t => {
  const extracted = extractRowsInsideFeature({
    layer: {type: LAYER_TYPES.trip, config: {dataId: 'local'}},
    dataset: {
      fields: [{name: 'lat', type: 'real'}],
      dataContainer: createDataContainer([[12.25, 30.5]]),
      allIndexes: [0],
      filteredIndex: [0]
    },
    feature: mockPolygonFeature
  });
  t.equal(extracted, null, 'Unsupported layers should not copy every filtered row');
  t.end();
});

function localPointExtractionFixture(indexes = {}) {
  const rows = [
    [30.5, 12.25, 'first inside'],
    [35.5, 12.25, 'outside'],
    [30.5, 14.25, 'second inside']
  ];
  const fields = [
    {name: 'lng', type: 'real'},
    {name: 'lat', type: 'real'},
    {name: 'name', type: 'string', displayName: 'Place', format: '', analyzerType: 'STRING'}
  ];
  return {
    layer: {
      id: 'points',
      type: LAYER_TYPES.point,
      config: {dataId: 'local', label: 'Points'},
      getPositionAccessor:
        dataContainer =>
        ({index}) =>
          [dataContainer.valueAt(index, 0), dataContainer.valueAt(index, 1)]
    },
    dataset: {
      fields,
      dataContainer: createDataContainer(rows),
      allIndexes: [0, 1, 2],
      ...indexes
    },
    feature: mockPolygonFeature
  };
}

test('extract-dataset-utils -> local extraction combines polygon and CPU filters', t => {
  const input = localPointExtractionFixture({
    filteredIndex: [0, 1, 2],
    filteredIdxCPU: [2, 1]
  });
  const extracted = extractRowsInsideFeature(input);

  t.equal(extracted.kind, 'table', 'local datasets return a table');
  t.deepEqual(
    extracted.rows,
    [[30.5, 14.25, 'second inside']],
    'CPU-filtered rows take precedence and polygon clipping still excludes outside rows'
  );
  t.equal(extracted.rowCount, 1, 'count describes the final intersection');
  t.deepEqual(input.dataset.filteredIdxCPU, [2, 1], 'source index order is unchanged');
  t.end();
});

test('extract-dataset-utils -> local extraction index fallback and order', t => {
  const cases = [
    {indexes: {filteredIndex: [2, 1, 0]}, expected: ['second inside', 'first inside']},
    {indexes: {}, expected: ['first inside', 'second inside']},
    {indexes: {filteredIdxCPU: [], filteredIndex: [0, 2]}, expected: []},
    {indexes: {filteredIndex: []}, expected: []},
    {indexes: {allIndexes: undefined}, expected: []}
  ];
  cases.forEach(({indexes, expected}, i) => {
    const extracted = extractRowsInsideFeature(localPointExtractionFixture(indexes));
    t.deepEqual(
      extracted.rows.map(row => row[2]),
      expected,
      `case ${i}: preserves chosen index order and does not fall through an empty selection`
    );
    t.equal(extracted.rowCount, expected.length, `case ${i}: row count matches copied rows`);
  });
  t.end();
});

test('extract-dataset-utils -> local extraction copies rows and field descriptors', t => {
  const input = localPointExtractionFixture();
  const extracted = extractRowsInsideFeature(input);
  const expectedFields = input.dataset.fields.map(field => ({
    name: field.name,
    type: field.type,
    format: field.format,
    analyzerType: field.analyzerType,
    displayName: field.displayName
  }));

  t.deepEqual(extracted.fields, expectedFields, 'field order and import metadata are preserved');
  extracted.fields.forEach((field, i) => {
    t.notEqual(field, input.dataset.fields[i], 'field descriptors are independent');
  });
  extracted.rows[0][2] = 'edited copy';
  extracted.rows.push([31, 13, 'new row']);
  extracted.fields[2].displayName = 'Edited label';
  t.equal(
    input.dataset.dataContainer.valueAt(0, 2),
    'first inside',
    'row edits leave source intact'
  );
  t.equal(input.dataset.dataContainer.numRows(), 3, 'adding copied rows leaves source size intact');
  t.equal(input.dataset.fields[2].displayName, 'Place', 'field edits leave source intact');
  t.end();
});

test('extract-dataset-utils -> local extraction requires a usable polygon and dataset', t => {
  const input = localPointExtractionFixture();
  t.equal(extractRowsInsideFeature({...input, feature: null}), null, 'missing drawing is rejected');
  t.equal(
    extractRowsInsideFeature({
      ...input,
      feature: {type: 'Feature', geometry: {type: 'Point', coordinates: [30, 12]}, properties: {}}
    }),
    null,
    'non-polygon drawing is rejected'
  );
  t.equal(
    extractRowsInsideFeature({...input, dataset: {...input.dataset, disableDataOperation: true}}),
    null,
    'disabled data operations are respected'
  );
  t.equal(
    extractRowsInsideFeature({
      ...input,
      dataset: {...input.dataset, dataContainer: createDataContainer([])}
    }),
    null,
    'empty source dataset is not extractable'
  );
  t.end();
});

function makeWMSLayer({serviceUrl = 'https://example.com/wms?map=/data/roads.map', version} = {}) {
  const layer = new KeplerGlLayers.WMSLayer({
    id: 'wms-extract',
    dataId: 'wms',
    label: 'Road Network',
    layers: [{name: 'roads', title: 'Roads', boundingBox: [], queryable: false}]
  });
  if (serviceUrl) {
    layer.updateMeta({tilesetDataUrl: serviceUrl, wmsVersion: version});
  }
  return layer;
}

const wmsDataset = {type: DatasetType.WMS_TILE, fields: [], dataContainer: createDataContainer([])};

test('extract-dataset-utils -> extractRowsInsideFeature WMS clip', t => {
  const extracted = extractRowsInsideFeature({
    layer: makeWMSLayer({version: '1.1.1'}),
    dataset: wmsDataset,
    feature: mockPolygonFeature
  });

  t.equal(extracted.kind, 'geojson', 'WMS extract describes a clip, not table rows');
  t.equal(extracted.rowCount, 1, 'one clip for the drawing');
  const [clip] = extracted.features;
  t.deepEqual(
    clip.geometry.coordinates[0],
    [
      [28.66601562502387, 11.109477534559822],
      [32.75292968752382, 11.109477534559822],
      [32.75292968752382, 15.343585399424173],
      [28.66601562502387, 15.343585399424173],
      [28.66601562502387, 11.109477534559822]
    ],
    'clip geometry is the lon/lat bbox rectangle of the drawing'
  );

  const url = new URL(clip.properties.request_url);
  t.equal(url.searchParams.get('REQUEST'), 'GetMap', 'requests a map image');
  t.equal(url.searchParams.get('LAYERS'), 'roads', 'requests the selected WMS layer');
  t.equal(url.searchParams.get('SRS'), 'EPSG:3857', 'WMS 1.1.1 names the CRS as SRS');
  t.equal(url.searchParams.get('STYLES'), '', 'sends the required STYLES parameter');
  t.equal(url.searchParams.get('map'), '/data/roads.map', 'keeps vendor query params');
  const bbox = url.searchParams.get('BBOX').split(',').map(Number);
  t.ok(Math.abs(bbox[0] - 3191086.3) < 1, 'west edge is in web mercator meters');
  t.ok(Math.abs(bbox[3] - 1728829.2) < 1, 'north edge is in web mercator meters');
  const width = Number(url.searchParams.get('WIDTH'));
  const height = Number(url.searchParams.get('HEIGHT'));
  t.equal(Math.max(width, height), 2048, 'the longest side is capped at 2048 px');
  t.ok(
    Math.abs(width / height - (bbox[2] - bbox[0]) / (bbox[3] - bbox[1])) < 0.01,
    'the image keeps the mercator aspect ratio'
  );
  t.end();
});

test('extract-dataset-utils -> extractRowsInsideFeature WMS without a service URL', t => {
  const extracted = extractRowsInsideFeature({
    layer: makeWMSLayer({serviceUrl: null}),
    dataset: wmsDataset,
    feature: mockPolygonFeature
  });
  t.equal(extracted.rowCount, 0, 'nothing to download without a GetMap endpoint');
  t.equal(
    extractRowsInsideFeature({layer: makeWMSLayer(), dataset: wmsDataset, feature: null}),
    null,
    'no clip without a drawing'
  );
  t.end();
});
