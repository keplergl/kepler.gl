// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import * as arrow from 'apache-arrow';
import {
  _GlobeViewport as GlobeViewport,
  _LayersPass as LayersPass,
  LayerManager,
  MapView,
  UNIT,
  WebMercatorViewport
} from '@deck.gl/core';
import {device} from '@deck.gl/test-utils';
import {visStateSchemaV1} from '@kepler.gl/schemas';
import {iconAngleAccessor} from '../../../src/layers/src/icon-layer/icon-layer';
import {LABEL_FEATURE_GAP} from '../../../src/layers/src/layer-text-label';
import React from 'react';
import {mount} from 'enzyme';
import Window from 'global/window';
import sinon from 'sinon';
import sinonStubPromise from 'sinon-stub-promise';
import {getDistanceScales, zoomToScale} from '@math.gl/web-mercator';
import {copyTableAndUpdate, KeplerTable} from '@kepler.gl/table';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {processGeojson} from '@kepler.gl/processors';
import {
  getApplicationConfig,
  initApplicationConfig,
  createDataContainer,
  DataForm,
  getPolygonFilterFunctor
} from '@kepler.gl/utils';
import {
  DEFAULT_TEXT_LABEL,
  GEOARROW_EXTENSIONS,
  GEOARROW_METADATA_KEY,
  GEOCODER_LAYER_ID,
  PROJECTED_PIXEL_SIZE_MULTIPLIER
} from '@kepler.gl/constants';

sinonStubPromise(sinon);

import {
  testCreateCases,
  testCreateLayerFromConfig,
  testFormatLayerDataCases,
  testRenderLayerCases,
  testRenderDeckLayer,
  preparedDataset,
  dataId,
  testRows,
  pointLayerMeta,
  iconGeometry
} from 'test/helpers/layer-utils';
import {
  INITIAL_MAP_STATE,
  INITIAL_VIS_STATE,
  layerClickUpdater,
  layerHoverUpdater,
  layerTypeChangeUpdater,
  mapClickUpdater,
  renderDeckGlLayer
} from '@kepler.gl/reducers';
import {IntlWrapper} from '../../helpers/component-utils';
import {createNewDataEntryMock} from 'test/helpers/table-utils';

const equatorialUnitsPerMeter = getDistanceScales({longitude: 0, latitude: 0}).unitsPerMeter[0];

const {IconLayer} = KeplerGlLayers;
const columns = {
  lat: 'lat',
  lng: 'lng',
  icon: 'icon'
};

const mockSvgIcons = [
  {
    id: 'alert',
    mesh: {
      positions: [
        [1, -0.5, 0],
        [0.9, -0.52, 0],
        [0.97, -0.5, 0],
        [0.3, -0.4, 0]
      ],
      cells: [
        [0, 1, 3],
        [1, 2, 3]
      ]
    }
  }
];

const fallbackPlaceIcon = {
  id: 'place',
  mesh: {
    positions: [
      [1, 1, 0],
      [2, 1, 0],
      [1, 2, 0]
    ],
    cells: [[0, 1, 2]]
  }
};

const customPlaceIcon = {
  id: 'place',
  mesh: {
    positions: [
      [10, 10, 0],
      [20, 10, 0],
      [10, 20, 0]
    ],
    cells: [[0, 1, 2]]
  }
};

const fallbackPlaceGeometry = [1, -1, 0, 2, -1, 0, 1, -2, 0];
const customPlaceGeometry = [10, -10, 0, 20, -10, 0, 10, -20, 0];

test('#IconLayer -> constructor', t => {
  const TEST_CASES = {
    CREATE: [
      {
        props: {
          dataId: 'smoothie',
          isVisible: true,
          label: 'test icon layer'
        },
        test: layer => {
          t.ok(layer.config.dataId === 'smoothie', 'IconLayer dataId should be correct');
          t.ok(layer.type === 'icon', 'type should be icon');
          t.ok(layer.isAggregated === false, 'IconLayer is not aggregated');
          t.ok(layer.config.label === 'test icon layer', 'label should be correct');
          t.ok(Object.keys(layer.columnPairs).length, 'should have columnPairs');

          // t.ok(spy.calledOnce, 'should call window.fetch once');
        }
      }
    ]
  };

  testCreateCases(t, IconLayer, TEST_CASES.CREATE);
  t.end();
});

test('#IconLayer -> geocoder uses bundled place icon', t => {
  const layer = new IconLayer({id: GEOCODER_LAYER_ID, dataId: ''});

  t.ok(layer.iconGeometry.place?.length, 'should initialize place geometry synchronously');
  t.equal(layer.iconGeometryVersion, 1, 'should render the bundled geometry immediately');

  t.end();
});

test('#IconLayer -> geocoder constructor icons override bundled place icon', t => {
  const layer = new IconLayer({
    id: GEOCODER_LAYER_ID,
    dataId: '',
    svgIcons: [customPlaceIcon]
  });

  t.deepEqual(
    layer.iconGeometry.place,
    customPlaceGeometry,
    'should use constructor geometry for the place icon'
  );

  t.end();
});

test('#IconLayer -> geocoder remote icons override fallback', async t => {
  const previousConfig = getApplicationConfig();
  const previousCustomIconUrl = previousConfig.customIconUrl;
  const previousCustomIcons = previousConfig.customIcons;
  const customIconUrl = 'https://example.com/custom-icons.json';
  const fetchStub = sinon.stub(Window, 'fetch').callsFake(url =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({svgIcons: url === customIconUrl ? [customPlaceIcon] : []})
    })
  );

  try {
    initApplicationConfig({customIconUrl, customIcons: []});
    const layer = new IconLayer({id: GEOCODER_LAYER_ID, dataId: ''});

    await layer.getSvgIcons([fallbackPlaceIcon]);

    t.deepEqual(
      layer.iconGeometry.place,
      customPlaceGeometry,
      'should replace fallback geometry with the remote place icon'
    );
    t.ok(fetchStub.calledWith(customIconUrl), 'should load the configured remote icons');
  } finally {
    fetchStub.restore();
    initApplicationConfig({
      customIconUrl: previousCustomIconUrl,
      customIcons: previousCustomIcons
    });
  }

  t.end();
});

test('#IconLayer -> geocoder keeps fallback when remote icons fail', async t => {
  const previousConfig = getApplicationConfig();
  const previousCustomIconUrl = previousConfig.customIconUrl;
  const previousCustomIcons = previousConfig.customIcons;
  const customIconUrl = 'https://example.com/unavailable-icons.json';
  const fetchStub = sinon
    .stub(Window, 'fetch')
    .callsFake(url =>
      Promise.resolve(
        url === customIconUrl
          ? {ok: false, status: 500}
          : {ok: true, json: () => Promise.resolve({svgIcons: []})}
      )
    );
  const consoleErrorStub = sinon.stub(console, 'error');

  try {
    initApplicationConfig({customIconUrl, customIcons: []});
    const layer = new IconLayer({id: GEOCODER_LAYER_ID, dataId: ''});

    await layer.getSvgIcons([fallbackPlaceIcon]);

    t.deepEqual(
      layer.iconGeometry.place,
      fallbackPlaceGeometry,
      'should preserve fallback geometry after a remote load failure'
    );
  } finally {
    consoleErrorStub.restore();
    fetchStub.restore();
    initApplicationConfig({
      customIconUrl: previousCustomIconUrl,
      customIcons: previousCustomIcons
    });
  }

  t.end();
});

test('#IconLayer -> formatLayerData', t => {
  const filteredIndex = [0, 2, 4];

  const TEST_CASES = [
    {
      name: 'gps point with icon.1',
      layer: {
        config: {
          dataId,
          label: 'gps point icon',
          columns,
          color: [2, 3, 4],
          textLabel: [
            {
              field: {
                name: 'types',
                type: 'string'
              }
            },
            {
              field: {
                name: 'has_result',
                type: 'boolean'
              }
            }
          ]
        },
        type: 'icon',
        id: 'test_layer_1'
      },
      datasets: {
        [dataId]: copyTableAndUpdate(preparedDataset, {filteredIndex})
      },
      assert: result => {
        const {layerData, layer} = result;

        const expectedLayerData = {
          data: [
            {
              index: 0,
              icon: 'accel'
            }
          ],
          textLabels: [
            {
              characterSet: [],
              getText: () => {}
            },
            {
              characterSet: [],
              getText: () => {}
            }
          ],
          getFilterValue: () => {},
          getFillColor: () => {},
          getRadius: () => {},
          getPosition: () => {},
          getAngle: 0
        };
        t.deepEqual(
          Object.keys(layerData).sort(),
          Object.keys(expectedLayerData).sort(),
          'layerData should have 5 keys'
        );
        t.deepEqual(
          layerData.data,
          expectedLayerData.data,
          'should format correct point layerData data'
        );
        // getPosition
        t.deepEqual(
          layerData.getPosition(layerData.data[0]),
          [testRows[0][2], testRows[0][1], 0],
          'getPosition should return correct position'
        );
        // getFillColor
        t.deepEqual(layerData.getFillColor, [2, 3, 4], 'getFillColor should be a constant');
        // getRadius
        t.equal(layerData.getRadius, 1, 'getRadius should be a constant');
        // getFilterValue
        t.deepEqual(
          layerData.data.map(layerData.getFilterValue),
          [[Number.MIN_SAFE_INTEGER, 0, 0, 0]],
          'getFilterValue should return [value, 0, 0, 0]'
        );
        // textLabels
        t.deepEqual(
          layerData.textLabels.length,
          expectedLayerData.textLabels.length,
          'textLabels should have 2 items'
        );
        t.deepEqual(
          layerData.textLabels[0].characterSet,
          ['d', 'r', 'i', 'v', 'e', '_', 'a', 'n', 'l', 'y', 't', 'c', 's', '0'],
          'textLabels should have correct characterSet'
        );
        t.deepEqual(
          layerData.textLabels[0].getText(layerData.data[0]),
          'driver_analytics_0',
          'textLabels getText should have correct text'
        );
        // layerMeta
        t.deepEqual(layer.meta, pointLayerMeta, 'should format correct point layer meta');
      }
    },
    {
      name: 'Icon data. with colorField and sizeField',
      layer: {
        config: {
          dataId,
          label: 'icons',
          columns,
          color: [10, 10, 10],
          // color by types(string)
          colorField: {
            type: 'string',
            name: 'types'
          },
          // size by id(integer)
          sizeField: {
            type: 'real',
            name: 'trip_distance'
          },
          visConfig: {
            colorRange: {
              colors: ['#010101', '#020202', '#030303']
            },
            radiusRange: [10, 20]
          }
        },
        type: 'icon',
        id: 'test_layer_2'
      },
      datasets: {
        [dataId]: copyTableAndUpdate(preparedDataset, {filteredIndex})
      },
      assert: result => {
        const {layerData} = result;

        // getSourceColor
        // domain: ['driver_analytics', 'driver_analytics_0', 'driver_gps']
        // range ['#010101', '#020202', '#030303']
        t.deepEqual(
          layerData.data.map(layerData.getFillColor),
          [[2, 2, 2]],
          'getFillColor should be correct'
        );
        // getRadius
        // domain: [1.59, 11]
        // range: [10, 20]
        // value [1.59, 2.37]
        t.deepEqual(
          layerData.data.map(layerData.getRadius),
          [10],
          'getRadius should be a constant'
        );
        // getFilterValue
        t.deepEqual(
          layerData.data.map(layerData.getFilterValue),
          [[Number.MIN_SAFE_INTEGER, 0, 0, 0]],
          'getFilterValue should return [value, 0, 0, 0]'
        );
      }
    }
  ];

  testFormatLayerDataCases(t, IconLayer, TEST_CASES);
  t.end();
});

test('#IconLayer -> GeoJSON column mode', async t => {
  const polygon = {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4]
      ]
    ]
  };
  const line = {
    type: 'LineString',
    coordinates: [
      [10, 10],
      [14, 12]
    ]
  };
  const feature = (geometry, icon) => ({type: 'Feature', properties: {icon}, geometry});
  const datasets = await createNewDataEntryMock({
    info: {id: dataId},
    data: processGeojson({
      type: 'FeatureCollection',
      features: [
        feature({type: 'Point', coordinates: [1, 2, 30]}, 'place'),
        feature(line, 'alert'),
        feature(polygon, 'home'),
        feature({type: 'Polygon', coordinates: []}, 'home'),
        feature({type: 'Point', coordinates: [50, 50]}, null)
      ]
    })
  });
  const dataset = datasets[dataId];

  const {props, altProps} = IconLayer.findDefaultLayerProps(dataset);
  t.deepEqual(props, [], 'should not create an icon layer on import without coordinate columns');
  t.equal(altProps.length, 1, 'should offer the geometry and icon columns');

  const layer = new IconLayer({dataId, ...altProps[0]});
  t.equal(layer.config.columnMode, 'geojson', 'should use geojson column mode');
  t.ok(layer.hasAllColumns(), 'should not require coordinate columns');

  const layerData = layer.formatLayerData(datasets);
  t.deepEqual(
    layerData.data,
    [
      {index: 0, icon: 'place'},
      {index: 1, icon: 'alert'},
      {index: 2, icon: 'home'}
    ],
    'should skip features without coordinates or an icon'
  );
  t.deepEqual(
    layerData.data.map(layerData.getPosition),
    [
      [1, 2, 30],
      [12, 11, 0],
      [2, 2, 0]
    ],
    'should keep points and place lines and polygons at their centroid'
  );
  t.deepEqual(layer.meta.bounds, [1, 2, 50, 50], 'should fit the icon positions');

  const inArea = getPolygonFilterFunctor(
    layer,
    {value: {type: 'Feature', properties: {}, geometry: polygon}},
    dataset.dataContainer
  );
  t.deepEqual(
    [0, 1, 2, 3, 4].filter(index => inArea({index})),
    [0, 2],
    'polygon filter should match icon positions'
  );

  const positions = layer.dataToFeature;
  const {bounds} = layer.meta;
  layer.formatLayerData({[dataId]: copyTableAndUpdate(dataset, {filteredIndex: [2]})}, layerData);
  t.equal(layer.dataToFeature, positions, 'filtering should not parse the geometries again');
  t.equal(layer.meta.bounds, bounds, 'filtering should not recalculate bounds');

  layer.updateLayerConfig({columnMode: 'points'});
  t.notOk(layer.hasAllColumns(), 'point columns should still be required in points mode');
  t.end();
});

test('#IconLayer -> GeoJSON column mode handles malformed and changing data', async t => {
  const malformed = {type: 'GeometryCollection', geometries: {}};
  const line = {
    type: 'LineString',
    coordinates: [
      [0, 0],
      [4, 2]
    ]
  };
  const setup = async geometries => {
    const datasets = await createNewDataEntryMock({
      info: {id: dataId},
      data: {
        fields: [
          {name: 'geojson', type: 'string', format: '', analyzerType: 'STRING'},
          {name: 'icon', type: 'string', format: '', analyzerType: 'STRING'},
          {name: 'shape', type: 'geojson', format: '', analyzerType: 'GEOMETRY'}
        ],
        rows: geometries.map(geometry => ['a note', 'accel', geometry])
      }
    });
    const [defaults] = IconLayer.findDefaultLayerProps(datasets[dataId]).altProps;
    const layer = new IconLayer({dataId, ...defaults});
    layer.iconGeometry = iconGeometry;
    const render = (layerData, objectHovered) =>
      layer.renderLayer({
        data: layerData,
        idx: 0,
        visible: true,
        gpuFilter: datasets[dataId].gpuFilter,
        mapState: INITIAL_MAP_STATE,
        interactionConfig: INITIAL_VIS_STATE.interactionConfig,
        objectHovered
      });
    return {datasets, layer, render};
  };

  const ground = await setup([
    malformed,
    {type: 'GeometryCollection', geometries: [line, malformed]},
    line
  ]);
  t.equal(
    ground.layer.config.columns.geojson.value,
    'shape',
    'should suggest the geometry column over a text column named geojson'
  );
  let layerData = ground.layer.formatLayerData(ground.datasets);
  t.deepEqual(
    layerData.data.map(layerData.getPosition),
    [
      [2, 1, 0],
      [2, 1, 0]
    ],
    'should skip malformed collections and keep valid rows'
  );
  const [groundIcons] = ground.render(layerData);
  t.equal(groundIcons.props.parameters.depthTest, false, 'should draw ground icons flat');

  const pinned = {picked: true, layer: groundIcons, index: 0, object: layerData.data[0]};
  const hasOverlay = layers => layers.some(({id}) => id.endsWith('-hover'));
  t.ok(hasOverlay(ground.render(layerData, pinned)), 'should highlight a pinned icon');
  t.notOk(
    hasOverlay(ground.render(layerData, {...pinned, object: {index: 0, icon: 'accel'}})),
    'should not highlight a pinned row that has no position'
  );

  const raised = await setup([{type: 'Point', coordinates: [1, 2, 30]}, line]);
  layerData = raised.layer.formatLayerData(raised.datasets);
  t.equal(
    raised.render(layerData)[0].props.parameters.depthTest,
    true,
    'should depth test icons placed above the ground'
  );

  const dataset = raised.datasets[dataId];
  const original = raised.layer.dataToFeature;
  raised.layer.formatLayerData({
    [dataId]: copyTableAndUpdate(dataset, {dataRevision: dataset.dataRevision + 1})
  });
  t.notEqual(raised.layer.dataToFeature, original, 'should parse a new data revision');
  raised.layer.formatLayerData(raised.datasets);
  t.notEqual(raised.layer.dataToFeature, original, 'should not retain earlier revisions');
  t.end();
});

test('#IconLayer -> GeoJSON column mode reads native GeoArrow geometries', t => {
  const dataset = new KeplerTable({
    info: {id: 'native-geometry'},
    color: [0, 0, 0]
  }).updateSchema({
    fields: [
      {
        name: 'geometry',
        type: 'geoarrow',
        analyzerType: 'GEOMETRY',
        metadata: new Map([[GEOARROW_METADATA_KEY, GEOARROW_EXTENSIONS.LINESTRING]])
      },
      {name: 'icon', type: 'string'}
    ],
    cols: [
      arrow.vectorFromArray(
        [
          [
            [10, 10],
            [14, 12]
          ]
        ],
        new arrow.List(
          new arrow.Field(
            'vertices',
            new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()))
          )
        )
      ),
      arrow.vectorFromArray(['place'], new arrow.Utf8())
    ],
    rows: []
  });
  const layer = new IconLayer({
    dataId: dataset.id,
    columnMode: 'geojson',
    columns: {
      geojson: {value: 'geometry', fieldIdx: 0},
      icon: {value: 'icon', fieldIdx: 1}
    }
  });
  const {data, getPosition} = layer.formatLayerData({[dataset.id]: dataset});
  t.deepEqual(data.map(getPosition), [[12, 11, 0]], 'should place a line at its centroid');
  t.end();
});

test('#IconLayer -> switching column mode moves the icons', async t => {
  const datasets = await createNewDataEntryMock({
    info: {id: dataId},
    data: processGeojson({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {icon: 'place', lat: 5, lng: 6},
          geometry: {type: 'Point', coordinates: [1, 2]}
        }
      ]
    })
  });
  const column = name => ({value: name, fieldIdx: datasets[dataId].getColumnFieldIdx(name)});
  // Saved maps from before column modes only have coordinate columns.
  const layer = new IconLayer({
    dataId,
    columns: {
      lat: column('lat'),
      lng: column('lng'),
      icon: column('icon'),
      geojson: column('_geojson')
    }
  });
  t.equal(layer.config.columnMode, 'points', 'should default to point columns');

  let layerData = layer.formatLayerData(datasets);
  t.deepEqual(layerData.getPosition(layerData.data[0]), [6, 5, 0], 'should use point columns');

  layer.updateLayerConfig({columnMode: 'geojson'});
  layerData = layer.formatLayerData(datasets, layerData);
  t.deepEqual(layerData.getPosition(layerData.data[0]), [1, 2, 0], 'should use the geometry');
  t.deepEqual(layer.meta.bounds, [1, 2, 1, 2], 'should refresh bounds');

  layer.updateLayerConfig({columnMode: 'points'});
  layerData = layer.formatLayerData(datasets, layerData);
  t.deepEqual(layerData.getPosition(layerData.data[0]), [6, 5, 0], 'should use point columns');
  t.deepEqual(layer.meta.bounds, [6, 5, 6, 5], 'should restore bounds');
  t.end();
});

test('#IconLayer -> changing layer type keeps the current position', async t => {
  const real = {type: 'real', format: '', analyzerType: 'FLOAT'};
  const changeToIcon = async ({type, columnMode, columns: names, iconName = 'icon'}) => {
    const datasets = await createNewDataEntryMock({
      info: {id: 'trips'},
      data: {
        fields: [
          {name: 'pickup_lat', ...real},
          {name: 'pickup_lng', ...real},
          {name: 'dropoff_lat', ...real},
          {name: 'dropoff_lng', ...real},
          {name: iconName, type: 'string', format: '', analyzerType: 'STRING'},
          {name: '_geojson', type: 'geojson', format: '', analyzerType: 'GEOMETRY'}
        ],
        rows: [[1, 2, 11, 12, 'place', {type: 'Point', coordinates: [30, 20]}]]
      }
    });
    const {fields} = datasets.trips;
    const oldLayer = new INITIAL_VIS_STATE.layerClasses[type]({
      id: 'old',
      dataId: 'trips',
      ...(columnMode ? {columnMode} : {})
    });
    oldLayer.updateLayerConfig({
      columns: {
        ...oldLayer.config.columns,
        ...Object.fromEntries(
          Object.entries(names).map(([key, value]) => [
            key,
            {value, fieldIdx: fields.findIndex(field => field.name === value)}
          ])
        )
      }
    });
    const {layers} = layerTypeChangeUpdater(
      {...INITIAL_VIS_STATE, datasets, layers: [oldLayer], layerOrder: ['old'], layerData: [{}]},
      {oldLayer, newType: 'icon'}
    );
    const {columnMode: mode, columns: cols} = layers[0].config;
    return [mode, cols.lat.value, cols.lng.value, cols.geojson.value, cols.icon.value];
  };
  const dropoff = {lat: 'dropoff_lat', lng: 'dropoff_lng'};

  for (const type of ['point', 'heatmap', 'hexagon']) {
    t.deepEqual(
      await changeToIcon({type, columns: dropoff}),
      ['points', 'dropoff_lat', 'dropoff_lng', null, 'icon'],
      `${type} should keep its coordinates instead of the first pair in the dataset`
    );
  }
  t.deepEqual(
    await changeToIcon({type: 'geojson', columns: {geojson: '_geojson'}}),
    ['geojson', null, null, '_geojson', 'icon'],
    'GeoJSON layer should keep its geometry column'
  );
  t.deepEqual(
    await changeToIcon({type: 'hexagonId', columns: {}}),
    ['points', 'pickup_lat', 'pickup_lng', null, 'icon'],
    'a layer without a usable position should get the default columns'
  );
  t.deepEqual(
    await changeToIcon({
      type: 'point',
      columnMode: 'neighbors',
      columns: dropoff,
      iconName: 'marker'
    }),
    ['points', 'dropoff_lat', 'dropoff_lng', null, null],
    'should use a supported column mode when no icon column is found'
  );
  t.end();
});

test('#IconLayer -> renderLayer', t => {
  const filteredIndex = [0, 2, 4, 5];

  const TEST_CASES = [
    {
      name: 'Test render icon.1 -> no icon Geometry',
      layer: {
        config: {
          dataId,
          label: 'gps point icon',
          columns,
          color: [2, 3, 4]
        },
        type: 'icon',
        id: 'test_layer_1'
      },
      datasets: {
        [dataId]: copyTableAndUpdate(preparedDataset, {filteredIndex})
      },
      assert: (deckLayers, layer) => {
        t.equal(layer.type, 'icon', 'should create 1 icon layer');
        t.equal(
          deckLayers.length,
          3,
          'Should create 3 deck.gl layer when default icon geometry is not provided or missing'
        );
      }
    },
    {
      name: 'Test render icon.2 -> has icon geometry',
      layer: {
        id: 'test_layer_1',
        type: 'icon',
        config: {
          dataId,
          label: 'gps point icon',
          columns,
          color: [1, 2, 3]
        }
      },
      afterLayerInitialized: layer => {
        layer.iconGeometry = iconGeometry;
      },
      datasets: {
        [dataId]: copyTableAndUpdate(preparedDataset, {filteredIndex})
      },
      assert: (deckLayers, layer) => {
        t.equal(layer.type, 'icon', 'should create 1 icon layer');
        t.equal(
          deckLayers.length,
          3,
          'Should create 3 deck.gl layer when icon geometry is provided'
        );
        const expectedLayerIds = [
          'test_layer_1_0',
          'test_layer_1_0-accel',
          'test_layer_1_0-attach'
        ];

        t.deepEqual(
          deckLayers.map(l => l.id),
          expectedLayerIds,
          'should create 1 composite, 2 svg icon layer'
        );

        const {props} = deckLayers[0];

        const expectedProps = {
          opacity: layer.config.visConfig.opacity,
          radiusMaxPixels: 500,
          radiusUnits: 'common',
          radiusScale: layer.getRadiusScaleByZoom(INITIAL_MAP_STATE) * equatorialUnitsPerMeter,
          filterRange: preparedDataset.gpuFilter.filterRange,
          brushingEnabled: false
        };
        Object.keys(expectedProps).forEach(key => {
          t.deepEqual(props[key], expectedProps[key], `should have correct props.${key}`);
        });
      }
    },
    {
      name: 'Test render icon.2 -> has icon geometry -> brushing',
      layer: {
        id: 'test_layer_1',
        type: 'icon',
        config: {
          dataId,
          label: 'gps point icon',
          columns,
          color: [1, 2, 3]
        }
      },
      afterLayerInitialized: layer => {
        layer.iconGeometry = iconGeometry;
      },
      datasets: {
        [dataId]: copyTableAndUpdate(preparedDataset, {filteredIndex})
      },
      renderArgs: {
        interactionConfig: {
          brush: {
            enabled: true,
            config: {
              size: 2.5
            }
          }
        }
      },
      assert: (deckLayers, layer) => {
        t.equal(layer.type, 'icon', 'should create 1 icon layer');
        t.equal(
          deckLayers.length,
          3,
          'Should create 3 deck.gl layer when icon geometry is provided'
        );
        const expectedLayerIds = [
          'test_layer_1_0',
          'test_layer_1_0-accel',
          'test_layer_1_0-attach'
        ];

        t.deepEqual(
          deckLayers.map(l => l.id),
          expectedLayerIds,
          'should create 1 composite, 2 svg icon layer'
        );

        const {props} = deckLayers[0];

        const expectedProps = {
          brushingRadius: 2500,
          brushingTarget: 'source',
          brushingEnabled: true
        };
        Object.keys(expectedProps).forEach(key => {
          t.deepEqual(props[key], expectedProps[key], `should have correct props.${key}`);
        });
      }
    },
    {
      name: 'Test render icon.1 -> with text labels',
      layer: {
        config: {
          dataId,
          label: 'gps point icon',
          columns,
          color: [2, 3, 4],
          textLabel: [
            {
              field: {
                name: 'types',
                type: 'string'
              }
              // default anchor: start, alignment: center
            },
            {
              field: {
                name: 'has_result',
                type: 'boolean'
              },
              anchor: 'middle',
              alignment: 'bottom'
            }
          ]
        },
        type: 'icon',
        id: 'test_layer_1'
      },
      afterLayerInitialized: layer => {
        layer.iconGeometry = iconGeometry;
      },
      datasets: {
        [dataId]: copyTableAndUpdate(preparedDataset, {filteredIndex})
      },
      assert: (deckLayers, layer, layerData) => {
        t.equal(deckLayers.length, 7, 'Should create 7 deck.gl layer');
        t.deepEqual(
          deckLayers.map(l => l.id),
          [
            'test_layer_1_0',
            'test_layer_1_0-accel',
            'test_layer_1_0-attach',
            'test_layer_1-label-types',
            'test_layer_1-label-types-characters',
            'test_layer_1-label-has_result',
            'test_layer_1-label-has_result-characters'
          ],
          'Should create 5 deck.gl layers'
        );
        // test test_layer_1-label-types
        const {getPosition, getColor, getSize, getPixelOffset, getFilterValue} =
          deckLayers[4].props;
        const {getPixelOffset: getPixelOffset1} = deckLayers[6].props;

        const radiusScale = layer.getRadiusScaleByZoom(INITIAL_MAP_STATE);
        const pixelRadius =
          radiusScale * equatorialUnitsPerMeter * zoomToScale(INITIAL_MAP_STATE.zoom);

        const padding = 20;

        // anchor: start, alignment: center
        const expectedPixelOffset0 = [1 * (pixelRadius + padding), 0 * (pixelRadius + padding + 0)];

        // anchor: 'middle', alignment: 'bottom'
        const expectedPixelOffset1 = [
          0 * (pixelRadius + padding),
          1 *
            (pixelRadius +
              LABEL_FEATURE_GAP +
              DEFAULT_TEXT_LABEL.size * PROJECTED_PIXEL_SIZE_MULTIPLIER)
        ];

        t.deepEqual(
          getPosition(layerData.data[0]),
          [testRows[0][2], testRows[0][1], 0],
          'Should calculate correct getPosition'
        );
        t.deepEqual(getColor, DEFAULT_TEXT_LABEL.color, 'Should calculate correct getColor');
        t.deepEqual(getSize, PROJECTED_PIXEL_SIZE_MULTIPLIER, 'Should calculate correct getSize');
        t.deepEqual(
          getPixelOffset,
          expectedPixelOffset0,
          'Should calculate correct instancePixelOffset'
        );
        t.deepEqual(
          getPixelOffset1,
          expectedPixelOffset1,
          'Should calculate correct instancePixelOffset'
        );
        t.deepEqual(
          getFilterValue(layerData.data[0]),
          [Number.MIN_SAFE_INTEGER, 0, 0, 0],
          'Should calculate correct instancePixelOffset'
        );
      }
    }
  ];

  testRenderLayerCases(t, IconLayer, TEST_CASES);
  t.end();
});

test('#IconLayer -> svg icons as constructor props -> renderIconModal', t => {
  // initialize iconLayer
  const iconLayer = new IconLayer({dataId: '', svgIcons: mockSvgIcons});
  t.deepEqual(iconLayer.iconGeometry, iconLayer.iconGeometry, 'should create correct iconGeometry');

  let wrapper;
  t.doesNotThrow(() => {
    wrapper = mount(
      <IntlWrapper>
        <iconLayer.layerInfoModal.points.template />
      </IntlWrapper>
    );
  }, 'mount layer info modal with icons should not fail');

  t.equal(wrapper.find('.icon-table__item').length, 2, 'should render 1 icon');
  t.equal(
    wrapper.find('.icon-table_item__name').at(0).find('code').text(),
    'alert',
    'should render alert icon'
  );

  t.end();
});

test('#IconLayer -> clicked icons stay highlighted after the pointer leaves', t => {
  const datasets = {[dataId]: preparedDataset};
  const layer = testCreateLayerFromConfig(t, {
    layer: {id: 'selected-icon', type: 'icon', config: {dataId, columns}},
    datasets,
    afterLayerInitialized: iconLayer => {
      iconLayer.iconGeometry = iconGeometry;
    }
  });
  const data = layer.formatLayerData(datasets);
  let state = {...INITIAL_VIS_STATE, datasets};
  const render = () =>
    renderDeckGlLayer(
      {
        ...state,
        layer,
        data,
        layerIndex: 0,
        mapState: INITIAL_MAP_STATE
      },
      {}
    );
  const [rendered] = render();
  const object = data.data[0];
  t.ok(object, 'the fixture has a rendered icon');
  const pick = {picked: true, layer: rendered, object, index: 0};

  state = layerClickUpdater(state, {info: pick});
  state = layerHoverUpdater(state, {info: {picked: false, object: null}});
  let overlay = render().find(deckLayer => deckLayer.id.endsWith('-hover'));
  t.ok(overlay, 'click selection creates an overlay after hover ends');
  if (overlay) {
    t.deepEqual(overlay.props.data, [object], 'overlay contains the clicked icon');
    t.deepEqual(
      overlay.props.getFillColor,
      layer.config.highlightColor,
      'overlay uses the selection color'
    );
    t.equal(overlay.props.pickable, false, 'selection overlay does not intercept picks');
  }

  // Loading custom geometry recreates deck layers while a click still holds the previous pick.
  layer.iconGeometryVersion++;
  const afterGeometry = render();
  t.notEqual(afterGeometry[0].id, rendered.id, 'geometry changes still recreate the icon layer');
  overlay = afterGeometry.find(deckLayer => deckLayer.id.endsWith('-hover'));
  t.ok(overlay, 'selection survives an icon geometry refresh');

  state = mapClickUpdater(state, {});
  t.notOk(
    render().some(deckLayer => deckLayer.id.endsWith('-hover')),
    'map click clears selection'
  );
  state = layerHoverUpdater(state, {info: {...pick, layer: afterGeometry[0]}});
  t.ok(
    render().some(deckLayer => deckLayer.id.endsWith('-hover')),
    'ordinary hovering still highlights'
  );

  t.ok(
    layer.isLayerHovered({...pick, layer: {props: {id: layer.id}}}),
    'unversioned layer picks remain supported'
  );
  for (const id of ['selected-icon-other_0', 'selected-icon_0_0', `${afterGeometry[0].id}-hover`]) {
    t.notOk(
      layer.hasHoveredObject({...pick, layer: {props: {id}}}),
      `${id} does not select this layer`
    );
  }
  t.notOk(layer.hasHoveredObject({...pick, picked: false}), 'unpicked icons do not highlight');
  t.end();
});

test('#IconLayer -> raw angle values and invalid values', t => {
  const layer = new IconLayer({dataId});
  const values = [0, 90, -90, 450, null, undefined, NaN, Infinity, -Infinity, '90', false];
  const rows = createDataContainer(values.map(value => [value]));
  t.equal(
    iconAngleAccessor(layer.config.columns)(rows),
    0,
    'legacy maps have constant zero rotation'
  );
  t.equal(layer.config.columns.angle.optional, true, 'the angle column is optional');
  layer.updateLayerConfig({
    columns: {...layer.config.columns, angle: {value: 'angle', fieldIdx: 0}}
  });
  const accessor = iconAngleAccessor(layer.config.columns)(rows);
  t.deepEqual(
    values.map((_, index) => accessor({index})),
    [0, 90, -90, 90, 0, 0, 0, 0, 0, 0, 0],
    'angles are degrees without domain scaling and invalid values stay unrotated'
  );

  const floats = arrow
    .vectorFromArray([0, 90], new arrow.Float64())
    .concat(arrow.vectorFromArray([-90, null, NaN, Infinity], new arrow.Float64()));
  const arrowRows = createDataContainer([floats], {inputDataFormat: DataForm.COLS_ARRAY});
  const arrowAccessor = iconAngleAccessor(layer.config.columns)(arrowRows);
  t.deepEqual(
    [0, 1, 2, 3, 4, 5].map(index => arrowAccessor({index})),
    [0, 90, -90, 0, 0, 0],
    'Arrow values, including later record batches and nulls, retain row alignment'
  );
  const large = BigInt('9007199254740993');
  const integers = createDataContainer(
    [arrow.vectorFromArray([BigInt(-90), large, null], new arrow.Int64())],
    {inputDataFormat: DataForm.COLS_ARRAY}
  );
  const integerAccessor = iconAngleAccessor(layer.config.columns)(integers);
  t.deepEqual(
    [0, 1, 2].map(index => integerAccessor({index})),
    [-90, Number(large % BigInt(360)), 0],
    'Arrow int64 angles are reduced before lossy conversion to number'
  );
  t.end();
});

test('#IconLayer -> angle persistence and field changes', t => {
  const datasets = {[dataId]: preparedDataset};
  const layer = testCreateLayerFromConfig(t, {
    layer: {
      id: 'angled-icon',
      type: 'icon',
      config: {dataId, columns: {...columns, angle: 'trip_distance'}}
    },
    datasets
  });
  const data = layer.formatLayerData(datasets);
  t.equal(data.getAngle(data.data[0]), testRows[0][9], 'the chosen column is used directly');
  const saved = visStateSchemaV1.save({
    ...INITIAL_VIS_STATE,
    layers: [layer],
    layerOrder: [layer.id]
  });
  const savedLayer = saved.visState.layers[0];
  t.equal(savedLayer.config.columns.angle, 'trip_distance', 'the selected column is saved by name');
  const restored = testCreateLayerFromConfig(t, {layer: savedLayer, datasets});
  t.equal(
    restored.formatLayerData(datasets).getAngle(data.data[0]),
    testRows[0][9],
    'saved angles restore'
  );

  layer.updateLayerConfig({columns: layer.assignColumn('angle', preparedDataset.fields[7])});
  let next = layer.formatLayerData(datasets, data);
  t.equal(next.getAngle(next.data[0]), testRows[0][7], 'switching angle columns takes effect');
  layer.updateLayerConfig({columns: layer.assignColumn('angle', null)});
  next = layer.formatLayerData(datasets, next);
  t.equal(next.getAngle, 0, 'clearing the column restores zero rotation');

  // A data revision must invalidate the per-instance angle buffer even if the field stays selected.
  layer.updateLayerConfig({columns: layer.assignColumn('angle', preparedDataset.fields[9])});
  const updatedRows = testRows.map(row => row.slice());
  updatedRows[0][9] = -45;
  const updatedDataset = copyTableAndUpdate(preparedDataset, {
    dataContainer: createDataContainer(updatedRows),
    dataRevision: preparedDataset.dataRevision + 1
  });
  next = layer.formatLayerData({[dataId]: updatedDataset}, data);
  t.notEqual(next.data, data.data, 'data changes rebuild the instance rows');
  t.equal(next.getAngle(next.data[0]), -45, 'updated data uses the new angle');
  t.end();
});

test('#IconLayer -> projected radius survives projection switches and globe rotation', t => {
  const datasets = {[dataId]: preparedDataset};
  const layer = testCreateLayerFromConfig(t, {
    layer: {type: 'icon', id: 'icon-size', config: {dataId, columns}},
    datasets
  });
  const data = layer.formatLayerData(datasets);
  const row = data.data[0];
  const position = data.getPosition(row);
  const [longitude, latitude] = position;
  const mapState = {...INITIAL_MAP_STATE, longitude, latitude, zoom: 4, width: 800, height: 600};
  const manager = new LayerManager(device, {viewport: new WebMercatorViewport(mapState)});
  const pass = new LayersPass(device);
  const radii = (globe, camera = mapState) => {
    const viewport = globe ? new GlobeViewport(camera) : new WebMercatorViewport(camera);
    manager.activateViewport(viewport);
    const [base, highlight] = layer.renderLayer({
      data,
      idx: 0,
      mapState: {...camera, globe: {enabled: globe}},
      gpuFilter: preparedDataset.gpuFilter,
      interactionConfig: INITIAL_VIS_STATE.interactionConfig,
      visible: true,
      objectHovered: {picked: true, object: row, layer: {props: {id: layer.id}}}
    });
    manager.setLayers([base, highlight]);
    pass.render({pass: 'screen', layers: manager.getLayers(), viewports: [viewport]});
    const pixelsPerMeter = viewport.getDistanceScales(position).unitsPerMeter[2] * viewport.scale;
    // Read the uploaded radius and draw uniforms. This isolates size from perspective
    // foreshortening as an icon moves away from the center of the globe.
    return [base, highlight].map(composite => {
      const mesh = composite.getSubLayers()[0];
      const radius = mesh.getAttributeManager().getAttributes().instanceRadius.value[0];
      const {scatterplot, globeMode} = mesh.state.model.shaderInputs.getUniformValues();
      const pixelsPerUnit =
        scatterplot.radiusUnits === UNIT.common ? viewport.scale : pixelsPerMeter;
      const pixels = Math.min(
        radius * scatterplot.radiusScale * pixelsPerUnit,
        scatterplot.radiusMaxPixels
      );
      return pixels * Math.abs(globeMode.globeModeMod);
    });
  };

  try {
    const rotatedLatitude = latitude - 10;
    const cosLatitude = degrees => Math.cos((degrees * Math.PI) / 180);
    // GlobeController changes stored zoom during a pan to preserve camera distance.
    const rotated = {
      ...mapState,
      latitude: rotatedLatitude,
      zoom: mapState.zoom + Math.log2(cosLatitude(rotatedLatitude) / cosLatitude(latitude))
    };
    for (const fixedRadius of [true, false]) {
      layer.updateLayerVisConfig({fixedRadius});
      data.getRadius = fixedRadius ? () => 50000 : 10;
      const flat = radii(false);
      t.ok(flat[0] > 0, 'fixture has a visible radius');
      for (const [mode, sizes] of [
        ['globe', radii(true)],
        ['rotated globe', radii(true, rotated)],
        ['back in 2D', radii(false)]
      ]) {
        for (const size of sizes) {
          t.ok(
            Math.abs(size / flat[0] - 1) < 0.001,
            `${fixedRadius ? 'fixed' : 'zoom-scaled'} icon and highlight keep their size ${mode}`
          );
        }
      }
    }
  } finally {
    manager.finalize();
  }
  t.end();
});

test('#IconLayer -> GPU angle attributes, centered geometry and highlighted icons', t => {
  const datasets = {[dataId]: preparedDataset};
  const layer = testCreateLayerFromConfig(t, {
    layer: {
      id: 'rotated-icon',
      type: 'icon',
      config: {dataId, columns: {...columns, angle: 'trip_distance'}}
    },
    datasets
  });
  // Deliberately off-center triangle: rotating around the origin would move its center.
  const geometry = [1, 2, 0, 3, 2, 0, 1, 4, 0];
  layer.iconGeometry = Object.fromEntries(
    testRows.filter(row => row[10]).map(row => [row[10], geometry])
  );
  const data = layer.formatLayerData(datasets);
  const viewport = new MapView().makeViewport({
    width: 800,
    height: 600,
    viewState: {...INITIAL_MAP_STATE, bearing: 45, pitch: 30}
  });
  const manager = new LayerManager(device, {viewport});
  const render = objectHovered =>
    layer.renderLayer({
      data,
      idx: 0,
      layerInteraction: {},
      mapState: {...INITIAL_MAP_STATE, bearing: 45, pitch: 30},
      gpuFilter: preparedDataset.gpuFilter,
      interactionConfig: INITIAL_VIS_STATE.interactionConfig,
      visible: true,
      layerCallbacks: {},
      objectHovered
    });
  try {
    for (const billboard of [false, true]) {
      layer.updateLayerVisConfig({billboard, fixedRadius: billboard});
      const [base] = render();
      const pick = {picked: true, layer: base, object: data.data[0], index: 0};
      const deckLayers = render(pick);
      t.equal(
        deckLayers[1].props.getAngle(data.data[0]),
        data.getAngle(data.data[0]),
        'hover/click overlay uses the same angle accessor'
      );
      const initialized = testRenderDeckLayer(t, 'rotated icon', deckLayers, {
        layerManager: manager
      });
      const meshes = initialized.filter(
        deckLayer => deckLayer.constructor.layerName === 'ScatterplotIconLayer'
      );
      t.ok(meshes.length, 'real icon sublayers are initialized');
      for (const mesh of meshes) {
        t.deepEqual(
          Array.from(
            mesh
              .getAttributeManager()
              .getAttributes()
              .instanceAngles.value.slice(0, mesh.props.data.length)
          ),
          Array.from(new Float32Array(mesh.props.data.map(data.getAngle))),
          'each icon group and highlight uploads its row angles to the GPU attribute'
        );
        t.deepEqual(
          mesh.state.model.shaderInputs.getUniformValues().globeMode.iconCenter,
          [2, 3],
          'asymmetric mesh rotation uses its bounding-box center'
        );
        t.equal(mesh.props.billboard, billboard, 'rotation retains the selected projection mode');
      }
      // Reuse the same grouped rows to check deck.gl accessor invalidation, independently of data changes.
      const changed = deckLayers[0].clone({
        getAngle: () => -90,
        updateTriggers: {...deckLayers[0].props.updateTriggers, getAngle: 'replacement'}
      });
      const refreshed = testRenderDeckLayer(t, 'updated icon', [changed], {layerManager: manager});
      for (const mesh of refreshed.filter(
        deckLayer => deckLayer.constructor.layerName === 'ScatterplotIconLayer'
      )) {
        t.equal(
          mesh.getAttributeManager().getAttributes().instanceAngles.value[0],
          -90,
          'angle trigger refreshes unchanged grouped rows'
        );
      }
    }
  } finally {
    manager.finalize();
  }
  t.end();
});
