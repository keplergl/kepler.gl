// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import {
  buildWmsGetCapabilitiesUrl,
  buildWmsGetLegendGraphicUrl,
  buildWmsGetMapUrl,
  collectWmsLegendUrlsFromRawJson,
  wmsCapabilitiesToDatasetMetadata
} from '../../../src/table/src/tileset/wms-utils';

test('WMS utils -> buildWmsGetLegendGraphicUrl', t => {
  const url = buildWmsGetLegendGraphicUrl('https://example.com/wms', 'OSM-WMS', {
    version: '1.3.0'
  });
  const parsed = new URL(url);

  t.equal(parsed.origin + parsed.pathname, 'https://example.com/wms');
  t.equal(parsed.searchParams.get('SERVICE'), 'WMS');
  t.equal(parsed.searchParams.get('REQUEST'), 'GetLegendGraphic');
  t.equal(parsed.searchParams.get('LAYER'), 'OSM-WMS');
  t.equal(parsed.searchParams.get('FORMAT'), 'image/png');
  t.equal(parsed.searchParams.get('VERSION'), '1.3.0');
  t.equal(parsed.searchParams.get('TRANSPARENT'), 'TRUE');

  t.end();
});

test('WMS utils -> buildWmsRequestUrl replaces existing WMS params', t => {
  const url = buildWmsGetLegendGraphicUrl(
    'https://example.com/wms?service=WMS&request=GetCapabilities&map=/data/map.map',
    'roads'
  );
  const parsed = new URL(url);

  t.equal(parsed.searchParams.get('REQUEST'), 'GetLegendGraphic');
  t.equal(parsed.searchParams.get('map'), '/data/map.map', 'keeps vendor query params');
  t.equal(parsed.searchParams.get('LAYER'), 'roads');

  t.end();
});

test('WMS utils -> buildWmsGetMapUrl requests a web mercator clip', t => {
  const parsed = new URL(
    buildWmsGetMapUrl('https://example.com/wms?request=GetCapabilities&map=roads', {
      layerName: 'roads',
      bbox: [-180, 0, 0, 10],
      width: 2048,
      height: 114,
      version: '1.3.0',
      transparent: false
    })
  );

  t.equal(parsed.searchParams.get('REQUEST'), 'GetMap');
  t.equal(parsed.searchParams.get('CRS'), 'EPSG:3857', 'WMS 1.3.0 names the CRS as CRS');
  t.equal(parsed.searchParams.get('SRS'), null);
  t.equal(parsed.searchParams.get('TRANSPARENT'), 'FALSE');
  t.equal(parsed.searchParams.get('STYLES'), '');
  t.equal(parsed.searchParams.get('map'), 'roads', 'keeps vendor query params');
  const bbox = parsed.searchParams.get('BBOX').split(',').map(Number);
  t.ok(Math.abs(bbox[0] + 20037508.34) < 0.01, 'x stays first for EPSG:3857 in WMS 1.3.0');
  t.ok(Math.abs(bbox[1]) < 1e-6);
  t.ok(Math.abs(bbox[2]) < 1e-6);
  t.ok(Math.abs(bbox[3] - 1118889.97) < 0.01);
  t.equal(
    buildWmsGetMapUrl('', {layerName: 'roads', bbox: [0, 0, 1, 1], width: 1, height: 1}),
    null,
    'needs a service URL'
  );

  t.end();
});

test('WMS utils -> buildWmsGetCapabilitiesUrl', t => {
  const url = buildWmsGetCapabilitiesUrl(
    'https://example.com/wms?service=WMS&request=GetMap&layers=x'
  );
  const parsed = new URL(url);
  t.equal(parsed.searchParams.get('REQUEST'), 'GetCapabilities');
  t.equal(parsed.searchParams.get('SERVICE'), 'WMS');
  t.notOk(parsed.searchParams.get('layers'));
  t.end();
});

test('WMS utils -> collectWmsLegendUrlsFromRawJson unwraps WMS_Capabilities', t => {
  const rawJson = {
    WMS_Capabilities: {
      Capability: {
        Layer: {
          Name: 'OSM-WMS',
          Style: {
            LegendURL: {
              OnlineResource: {
                'xlink:href': 'https://example.com/legend.png'
              }
            }
          }
        }
      }
    }
  };

  t.deepEqual(collectWmsLegendUrlsFromRawJson(rawJson), {
    'OSM-WMS': 'https://example.com/legend.png'
  });

  t.end();
});

test('WMS utils -> collectWmsLegendUrlsFromRawJson', t => {
  const rawJson = {
    Capability: {
      Layer: {
        Title: 'root',
        Layer: [
          {
            Name: 'OSM-WMS',
            Title: 'OpenStreetMap',
            Style: {
              Name: 'default',
              LegendURL: {
                OnlineResource: {
                  'xlink:href':
                    'https://example.com/wms?request=GetLegendGraphic&layer=OSM-WMS&format=image/png'
                }
              }
            }
          }
        ]
      }
    }
  };

  t.deepEqual(collectWmsLegendUrlsFromRawJson(rawJson), {
    'OSM-WMS': 'https://example.com/wms?request=GetLegendGraphic&layer=OSM-WMS&format=image/png'
  });

  t.end();
});

test('WMS utils -> wmsCapabilitiesToDatasetMetadata prefers LegendURL', t => {
  const capabilities = {
    version: '1.3.0',
    name: 'WMS',
    keywords: [],
    requests: {},
    layers: [
      {
        title: 'root',
        keywords: [],
        layers: [
          {
            name: 'OSM-WMS',
            title: 'OpenStreetMap',
            keywords: [],
            geographicBoundingBox: [
              [-180, -90],
              [180, 90]
            ],
            queryable: true
          }
        ]
      }
    ],
    json: {
      Capability: {
        Layer: {
          Layer: {
            Name: 'OSM-WMS',
            Style: {
              LegendURL: {
                OnlineResource: {
                  'xlink:href': 'https://example.com/legend.png'
                }
              }
            }
          }
        }
      }
    }
  };

  const metadata = wmsCapabilitiesToDatasetMetadata(capabilities, 'https://example.com/wms');

  t.equal(metadata.layers.length, 1);
  t.equal(metadata.layers[0].name, 'OSM-WMS');
  t.equal(metadata.layers[0].legendUrl, 'https://example.com/legend.png');
  t.deepEqual(metadata.layers[0].boundingBox, [-180, -90, 180, 90]);

  t.end();
});

test('WMS utils -> wmsCapabilitiesToDatasetMetadata resolves relative LegendURL', t => {
  const capabilities = {
    version: '1.3.0',
    layers: [
      {
        name: 'OSM-WMS',
        title: 'OpenStreetMap'
      }
    ],
    json: {
      Capability: {
        Layer: {
          Name: 'OSM-WMS',
          Style: {
            LegendURL: {
              OnlineResource: {
                'xlink:href': '/legends/osm.png'
              }
            }
          }
        }
      }
    }
  };

  const metadata = wmsCapabilitiesToDatasetMetadata(capabilities, 'https://example.com/wms');
  t.equal(metadata.layers[0].legendUrl, 'https://example.com/legends/osm.png');

  t.end();
});

test('WMS utils -> wmsCapabilitiesToDatasetMetadata constructs GetLegendGraphic', t => {
  const capabilities = {
    version: '1.1.1',
    name: 'WMS',
    keywords: [],
    requests: {},
    layers: [
      {
        name: 'radar',
        title: 'Radar',
        keywords: [],
        queryable: false
      }
    ]
  };

  const metadata = wmsCapabilitiesToDatasetMetadata(capabilities, 'https://example.com/wms');
  const legendUrl = new URL(metadata.layers[0].legendUrl);

  t.equal(legendUrl.searchParams.get('REQUEST'), 'GetLegendGraphic');
  t.equal(legendUrl.searchParams.get('LAYER'), 'radar');
  t.equal(legendUrl.searchParams.get('VERSION'), '1.1.1');

  t.end();
});
