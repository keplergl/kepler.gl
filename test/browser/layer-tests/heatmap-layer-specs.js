// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import sinon from 'sinon';
import {
  testCreateCases,
  testFormatLayerDataCases,
  testRenderDeckLayer,
  preparedDataset,
  prepareGeojsonDataset,
  dataId,
  pointLayerMeta
} from 'test/helpers/layer-utils';
import {StateWFiles, testCsvDataId} from 'test/helpers/mock-state';
import {gpsPointBounds} from 'test/fixtures/test-csv-data';

import {KeplerGlLayers, LayerClasses} from '@kepler.gl/layers';
import {copyTableAndUpdate, KeplerTable} from '@kepler.gl/table';
import {VisStateActions} from '@kepler.gl/actions';
import {
  INITIAL_VIS_STATE,
  INITIAL_MAP_STATE,
  visStateReducer,
  validateLayerWithData
} from '@kepler.gl/reducers';
import {
  AmbientLight,
  LayerManager,
  MapView,
  WebMercatorViewport,
  _GlobeView,
  _SunLight as SunLight,
  getShaderAssembler
} from '@deck.gl/core';
import {visStateSchemaV1} from '@kepler.gl/schemas';
import KeplerHeatmapLayer from '../../../src/layers/src/heatmap-layer/deck-heatmap-layer';
import {createHeatmapSurfaceMesh} from '../../../src/layers/src/heatmap-layer/density-surface-mesh';
import CustomDeckLightingEffect from '../../../src/effects/src/custom-deck-lighting-effect';
import {device} from '@deck.gl/test-utils';
import {projectLayer, ProjectionMix} from '../../../src/components/src/map/projection-mix';
import {HeatmapLayer as DeckGLHeatmapLayer} from '@deck.gl/aggregation-layers';
import {convertGeometryToWKB} from '@loaders.gl/gis';

const {HeatmapLayer, PointLayer} = KeplerGlLayers;

const columns = {
  lat: 'lat',
  lng: 'lng'
};

// Exercise deck.gl's attribute lifecycle without allocating GPU textures or drawing.
class AttributeTestHeatmapLayer extends KeplerHeatmapLayer {
  updatedAttributes = new Set();
  _setupResources() {}
  updateShaders() {}
  _updateHeatmapState() {}
  updateAttributes(changedAttributes) {
    super.updateAttributes(changedAttributes);
    Object.keys(changedAttributes).forEach(name => this.updatedAttributes.add(name));
  }
  renderLayers() {
    return [];
  }
}

test('#HeatmapLayer -> config actions invalidate cached weights only when needed', t => {
  const table = new KeplerTable({info: {id: 'weights'}, color: [1, 2, 3]});
  table.importData({
    data: {
      fields: ['lat', 'lng', 'value', 'other'].map(name => ({name, type: 'real'})),
      rows: [
        [37.75, -122.4, 1, 9],
        [37.76, -122.41, 4, 4],
        [37.77, -122.42, 9, 1]
      ]
    }
  });
  const layer = validateLayerWithData(
    table,
    {
      type: 'heatmap',
      config: {dataId: 'weights', columns, weightField: table.fields[2], weightScale: 'linear'}
    },
    LayerClasses
  );
  const datasets = {weights: table};
  layer.updateLayerDomain(datasets);
  let state = {
    ...INITIAL_VIS_STATE,
    datasets,
    layers: [layer],
    layerData: [layer.formatLayerData(datasets)]
  };
  const viewport = new MapView().makeViewport({
    width: INITIAL_MAP_STATE.width,
    height: INITIAL_MAP_STATE.height,
    viewState: INITIAL_MAP_STATE
  });
  const manager = new LayerManager(device, {viewport});
  const apply = action => {
    state = visStateReducer(state, action);
  };
  const configure = config => apply(VisStateActions.layerConfigChange(state.layers[0], config));
  const check = (label, expected, weightsChanged, positionsChanged = false) => {
    const [rendered] = state.layers[0].renderLayer({
      data: state.layerData[0],
      gpuFilter: state.datasets.weights.gpuFilter,
      mapState: INITIAL_MAP_STATE,
      idx: 0,
      visible: true,
      layerCallbacks: {},
      interactionConfig: INITIAL_VIS_STATE.interactionConfig
    });
    const [deckLayer] = testRenderDeckLayer(
      t,
      'heatmap attributes',
      new AttributeTestHeatmapLayer(rendered.props),
      {layerManager: manager}
    );
    const {weights} = deckLayer.getAttributeManager().getAttributes();
    const actual = weights.isConstant
      ? rendered.props.data.map(() => weights.value[0])
      : Array.from(weights.value.slice(0, rendered.props.data.length));
    t.equal(actual.length, expected.length, `${label}: row count`);
    actual.forEach((value, i) =>
      t.ok(Math.abs(value - expected[i]) < 1e-6, `${label}: cached weight ${i}`)
    );
    t.equal(
      deckLayer.updatedAttributes.has('weights'),
      weightsChanged,
      `${label}: weight invalidation`
    );
    t.equal(
      deckLayer.updatedAttributes.has('positions'),
      positionsChanged,
      `${label}: position invalidation`
    );
  };
  try {
    check('linear', [0, 3 / 8, 1], true, true);
    const originalData = state.layerData[0].data;
    configure({weightScale: 'sqrt'});
    t.equal(state.layerData[0].data, originalData, 'scale change reuses the data array');
    t.equal(
      state.layerData[0].getWeight(originalData[1]),
      0.5,
      'configuration action updates the weight accessor'
    );
    check('sqrt', [0, 0.5, 1], true);
    configure({weightScale: 'sqrt'});
    check('same scale', [0, 0.5, 1], false);
    apply(VisStateActions.layerVisConfigChange(state.layers[0], {opacity: 0.4}));
    check('opacity', [0, 0.5, 1], false);
    configure({weightScale: 'log'});
    check('log', [0, Math.log(4) / Math.log(9), 1], true);
    configure({weightScale: 'linear'});
    check('back to linear', [0, 3 / 8, 1], true);
    configure({weightDomain: [1, 17]});
    check('domain', [0, 3 / 16, 0.5], true);
    apply(
      VisStateActions.layerVisualChannelConfigChange(
        state.layers[0],
        {weightField: table.fields[3]},
        'weight'
      )
    );
    check('other field', [1, 3 / 8, 0], true);
    apply(
      VisStateActions.layerVisualChannelConfigChange(state.layers[0], {weightField: null}, 'weight')
    );
    check('cleared field', [1, 1, 1], true);
    apply(
      VisStateActions.layerVisualChannelConfigChange(
        state.layers[0],
        {weightField: table.fields[2]},
        'weight'
      )
    );
    check('restored field', [0, 3 / 8, 1], true);
    apply(VisStateActions.addFilter('weights'));
    apply(VisStateActions.setFilter(0, 'name', 'value'));
    apply(VisStateActions.setFilter(0, 'value', [4, 9]));
    const filtered = state.layerData[0];
    check('filtered data', filtered.data.map(filtered.getWeight), true, true);
    apply(VisStateActions.removeFilter(0));
    check('restored data', [0, 3 / 8, 1], true, true);
    apply(
      VisStateActions.updateDataset('weights', {
        fields: ['lat', 'lng', 'value', 'other'].map(name => ({name, type: 'real'})),
        rows: [
          [37.75, -122.4, 1, 9],
          [37.76, -122.41, 5, 4],
          [37.77, -122.42, 17, 1]
        ]
      })
    );
    check('replaced data', [0, 0.25, 1], true, true);
  } finally {
    manager.finalize();
  }
  t.end();
});

test('#HeatmapLayer -> contructor', t => {
  const TEST_CASES = {
    CREATE: [
      {
        props: {
          dataId: 'taro',
          isVisible: true,
          label: 'test heatmap layer'
        },
        test: layer => {
          t.equal(layer.config.visConfig.radius, 20, 'Heatmap default radius should be 20');
          t.equal(layer.config.visConfig.surfaceEnabled, false, 'existing maps default to 2D');
          t.equal(
            layer.config.visConfig.surfaceContourStep,
            0.1,
            'default contour spacing is preserved'
          );
          t.ok(
            layer.visConfigSettings.radius.range[0] > 0,
            'heatmap radius should have a positive minimum'
          );
          t.ok(layer.config.dataId === 'taro', 'heatmaplayer dataId should be correct');
          t.ok(layer.type === 'heatmap', 'type should be heatmap');
          t.ok(layer.isAggregated === true, 'heatmaplayer is aggregated');
          t.ok(layer.config.label === 'test heatmap layer', 'label should be correct');
          t.ok(Object.keys(layer.columnPairs).length, 'should have columnPairs');
          t.equal(layer.config.colorScale, 'quantize', 'heatmap legend should use quantize scale');
          t.deepEqual(layer.config.colorDomain, [0, 1], 'heatmap legend domain should be 0-1');
          t.notOk(
            layer.visualChannels.color,
            'color is legend-only and should not be a visual channel'
          );
          t.ok(
            layer.getLegendVisualChannels().color,
            'should expose a color channel for the legend'
          );
          t.deepEqual(
            Object.keys(layer.getLegendVisualChannels()),
            ['color'],
            'legend should not show weight when no weight field is set'
          );
        }
      }
    ]
  };

  testCreateCases(t, HeatmapLayer, TEST_CASES.CREATE);
  t.end();
});

test('#HeatmapLayer -> assignConfigToLayer does not copy colorField', t => {
  const pointLayer = new PointLayer({
    dataId: 'taro',
    isVisible: true,
    label: 'points'
  });
  pointLayer.updateLayerConfig({
    colorField: {name: 'trip_distance', type: 'real'},
    colorScale: 'quantile',
    colorDomain: [0, 100]
  });

  const heatmapLayer = new HeatmapLayer({
    dataId: 'taro',
    isVisible: true,
    label: 'heatmap'
  });
  heatmapLayer.assignConfigToLayer(pointLayer.config, pointLayer.visConfigSettings);

  t.equal(
    heatmapLayer.config.colorField,
    null,
    'should not copy colorField from the previous layer type'
  );
  t.equal(
    heatmapLayer.config.colorScale,
    'quantize',
    'should keep quantize legend scale after type change'
  );
  t.deepEqual(
    heatmapLayer.config.colorDomain,
    [0, 1],
    'should keep 0-1 density domain after type change'
  );
  t.ok(
    heatmapLayer.getLegendVisualChannels().color,
    'legend should still expose the density color ramp'
  );

  t.end();
});

test('#HeatmapLayer -> getLegendVisualChannels includes weight field', t => {
  const heatmapLayer = new HeatmapLayer({
    dataId: 'taro',
    isVisible: true,
    label: 'heatmap'
  });

  t.deepEqual(
    Object.keys(heatmapLayer.getLegendVisualChannels()),
    ['color'],
    'legend should only show the color ramp by default'
  );

  heatmapLayer.updateLayerConfig({
    weightField: {name: 'trip_distance', type: 'real'}
  });

  t.deepEqual(
    Object.keys(heatmapLayer.getLegendVisualChannels()),
    ['color', 'weight'],
    'legend should include weight when a weight field is selected'
  );
  t.equal(
    heatmapLayer.getVisualChannelDescription('weight').measure,
    'trip_distance',
    'weight legend should use the selected field name'
  );

  t.end();
});

test('#Heatmaplayer -> formatLayerData -> w/ GpuFilter', t => {
  const filteredIndex = [0, 2, 4];

  const TEST_CASES = [
    {
      name: 'Heatmap gps point.1',
      layer: {
        type: 'heatmap',
        id: 'heatmap-test-1',
        config: {
          dataId,
          label: 'deck.gl heatmap',
          isVisible: true,
          columns,
          weightField: {
            type: 'integer',
            name: 'id'
          }
        }
      },
      datasets: {
        [dataId]: copyTableAndUpdate(preparedDataset, {filteredIndex})
      },
      assert: result => {
        const {layerData, layer} = result;

        t.ok(Array.isArray(layerData.data), 'layerData.data should be an array');
        t.ok(typeof layerData.getPosition === 'function', 'should have getPosition accessor');
        t.ok(typeof layerData.getWeight === 'function', 'should have getWeight accessor');

        // data items should have {index} shape for deck.gl aggregation
        t.ok(
          layerData.data.every(d => typeof d.index === 'number'),
          'data items should have numeric index'
        );

        // test layer.meta
        t.deepEqual(layer.meta, pointLayerMeta, 'should format correct heatmap layer.meta');
      }
    }
  ];

  testFormatLayerDataCases(t, HeatmapLayer, TEST_CASES);
  t.end();
});

test('#Heatmaplayer -> formatLayerData -> w/o GpuFilter', t => {
  const testData = StateWFiles.visState.datasets[testCsvDataId];
  const gpsColumns = {
    lat: 'gps_data.lat',
    lng: 'gps_data.lng'
  };

  const TEST_CASES = [
    {
      name: 'Heatmap gps point.1',
      layer: {
        type: 'heatmap',
        id: 'heatmap-test-1',
        config: {
          dataId: testCsvDataId,
          label: 'deck.gl heatmap',
          isVisible: true,
          columns: gpsColumns,
          visConfig: {
            colorRange: {
              colors: ['#010101', '#020202', '#030303']
            },
            radius: 100,
            opacity: 0.2
          }
        }
      },
      datasets: StateWFiles.visState.datasets,
      assert: result => {
        const {layerData, layer} = result;
        const expectedLayerMeta = {bounds: gpsPointBounds};

        t.ok(Array.isArray(layerData.data), 'layerData.data should be an array');
        t.equal(
          layerData.data.length,
          testData.dataContainer.numRows(),
          'should have same number of data points'
        );

        t.ok(typeof layerData.getPosition === 'function', 'should have getPosition accessor');
        t.equal(typeof layerData.getWeight, 'number', 'getWeight should be 1 when no weight field');
        t.equal(layerData.getWeight, 1, 'getWeight should default to 1');

        // data items should have {index} shape
        t.ok(
          layerData.data.every(d => typeof d.index === 'number'),
          'data items should have numeric index'
        );

        // test layer.meta
        t.deepEqual(layer.meta, expectedLayerMeta, 'should format correct heatmap layer.meta');
      }
    }
  ];

  testFormatLayerDataCases(t, HeatmapLayer, TEST_CASES);
  t.end();
});

const geojsonColumns = {
  geojson: '_geojson'
};

const geojsonFilteredIndex = prepareGeojsonDataset.filteredIndex;

test('#HeatmapLayer -> constructor with geojson column mode', t => {
  const layer = new HeatmapLayer({
    dataId: 'test',
    label: 'test heatmap geojson',
    columns: {geojson: {value: '_geojson', fieldIdx: 0}},
    columnMode: 'geojson'
  });

  t.equal(layer.config.columnMode, 'geojson', 'should have geojson columnMode');
  t.equal(layer.type, 'heatmap', 'type should be heatmap');
  t.ok(layer.isAggregated, 'should be aggregated');
  t.equal(layer.supportedColumnModes.length, 3, 'should have 3 supported column modes');
  t.ok(
    layer.supportedColumnModes.find(m => m.key === 'geojson'),
    'should support geojson column mode'
  );
  t.ok(
    layer.supportedColumnModes.find(m => m.key === 'points'),
    'should support points column mode'
  );
  t.ok(
    layer.supportedColumnModes.find(m => m.key === 'geoarrow'),
    'should support geoarrow column mode'
  );
  t.end();
});

test('#HeatmapLayer -> findDefaultLayerProps with geojson field', t => {
  const result = HeatmapLayer.findDefaultLayerProps(prepareGeojsonDataset);

  t.ok(result, 'should return result');
  t.ok(result.altProps, 'should have altProps');
  t.ok(result.altProps.length > 0, 'should have at least one alt prop');

  const geojsonAltProp = result.altProps.find(p => p.columnMode === 'geojson');
  t.ok(geojsonAltProp, 'should find a geojson alt prop');
  t.ok(geojsonAltProp.columns, 'geojson alt prop should have columns');
  t.ok(geojsonAltProp.columns.geojson, 'geojson alt prop should have geojson column');
  t.equal(
    geojsonAltProp.columns.geojson.value,
    '_geojson',
    'geojson column value should be _geojson'
  );
  t.end();
});

test('#HeatmapLayer -> formatLayerData with geojson column mode', t => {
  const TEST_CASES = [
    {
      name: 'Heatmap geojson column mode',
      layer: {
        type: 'heatmap',
        id: 'heatmap_geojson_test_1',
        config: {
          dataId,
          label: 'heatmap geojson',
          columns: geojsonColumns,
          columnMode: 'geojson',
          color: [1, 2, 3]
        }
      },
      datasets: {
        [dataId]: {
          ...prepareGeojsonDataset,
          filteredIndex: geojsonFilteredIndex
        }
      },
      assert: result => {
        const {layerData, layer} = result;

        t.ok(layerData, 'should have layer data');
        t.ok(Array.isArray(layerData.data), 'layerData.data should be an array');
        t.ok(layerData.data.length > 0, 'should have data entries');
        t.ok(typeof layerData.getPosition === 'function', 'should have getPosition accessor');

        // In geojson mode, each data point should have index and position (centroid)
        const firstPoint = layerData.data[0];
        t.ok(Number.isFinite(firstPoint.index), 'data entry should have numeric index');
        t.ok(Array.isArray(firstPoint.position), 'data entry should have position array');
        t.equal(firstPoint.position.length, 2, 'position should have 2 elements [lng, lat]');
        t.ok(Number.isFinite(firstPoint.position[0]), 'longitude should be finite');
        t.ok(Number.isFinite(firstPoint.position[1]), 'latitude should be finite');

        // getPosition should return the centroid from the data entry
        const pos = layerData.getPosition(firstPoint);
        t.deepEqual(pos, firstPoint.position, 'getPosition should return entry position');

        // layer meta should have bounds
        t.ok(layer.meta.bounds, 'layer should have bounds');
        t.equal(layer.meta.bounds.length, 4, 'bounds should have 4 elements');

        // centroids should be populated
        t.ok(layer.centroids.length > 0, 'layer should have centroids populated');

        // dataToFeature should be populated
        t.ok(layer.dataToFeature.length > 0, 'layer should have dataToFeature populated');
      }
    }
  ];

  testFormatLayerDataCases(t, HeatmapLayer, TEST_CASES);
  t.end();
});

test('#HeatmapLayer -> geojson mode handles Point, LineString, Polygon geometries', t => {
  const layer = new HeatmapLayer({
    dataId: 'test',
    label: 'test',
    columns: {geojson: {value: '_geojson', fieldIdx: 0}},
    columnMode: 'geojson'
  });

  const mockFeatures = [
    // Point - should return point directly
    {
      type: 'Feature',
      geometry: {type: 'Point', coordinates: [-122.4, 37.8]},
      properties: {}
    },
    // LineString - should return center (average of vertices)
    {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [-122.4, 37.8],
          [-122.5, 37.9]
        ]
      },
      properties: {}
    },
    // Polygon - should return centroid (average of boundary vertices)
    {
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-122.4, 37.8],
            [-122.5, 37.8],
            [-122.5, 37.9],
            [-122.4, 37.9],
            [-122.4, 37.8]
          ]
        ]
      },
      properties: {}
    }
  ];

  const mockDataContainer = {
    numRows: () => mockFeatures.length,
    valueAt: (index, fieldIdx) => JSON.stringify(mockFeatures[index])
  };

  layer.config.columns = {
    lat: {value: null, fieldIdx: -1},
    lng: {value: null, fieldIdx: -1},
    geoarrow: {value: null, fieldIdx: -1},
    geojson: {value: '_geojson', fieldIdx: 0}
  };
  layer.config.columnMode = 'geojson';

  const mockDataset = {
    dataContainer: mockDataContainer,
    filteredIndex: [0, 1, 2],
    id: 'test'
  };
  layer.updateLayerMeta(mockDataset);

  // Verify centroids
  t.equal(layer.centroids.length, 3, 'should have 3 centroids');

  // Point: centroid should be the point itself
  t.deepEqual(layer.centroids[0], [-122.4, 37.8], 'Point centroid should be point coordinates');

  // LineString: centroid should be average of vertices
  const expectedLineCentroid = [(-122.4 + -122.5) / 2, (37.8 + 37.9) / 2];
  t.ok(
    Math.abs(layer.centroids[1][0] - expectedLineCentroid[0]) < 1e-10,
    'LineString centroid lng should be average of vertices'
  );
  t.ok(
    Math.abs(layer.centroids[1][1] - expectedLineCentroid[1]) < 1e-10,
    'LineString centroid lat should be average of vertices'
  );

  // Polygon: centroid should be average of all boundary vertices
  const polyCoords = [
    [-122.4, 37.8],
    [-122.5, 37.8],
    [-122.5, 37.9],
    [-122.4, 37.9],
    [-122.4, 37.8]
  ];
  const expectedPolyCentroid = [
    polyCoords.reduce((s, c) => s + c[0], 0) / polyCoords.length,
    polyCoords.reduce((s, c) => s + c[1], 0) / polyCoords.length
  ];
  t.ok(
    Math.abs(layer.centroids[2][0] - expectedPolyCentroid[0]) < 1e-10,
    'Polygon centroid lng should be average of boundary vertices'
  );
  t.ok(
    Math.abs(layer.centroids[2][1] - expectedPolyCentroid[1]) < 1e-10,
    'Polygon centroid lat should be average of boundary vertices'
  );

  // Verify bounds
  t.ok(layer.meta.bounds, 'should have computed bounds');
  const [minLng, minLat, maxLng, maxLat] = layer.meta.bounds;
  t.ok(minLng <= -122.5, 'minLng should include westernmost point');
  t.ok(maxLng >= -122.4, 'maxLng should include easternmost point');
  t.ok(minLat <= 37.8, 'minLat should include southernmost point');
  t.ok(maxLat >= 37.9, 'maxLat should include northernmost point');

  const data = layer.calculateDataAttribute(mockDataset, null);
  t.equal(data.length, 3, 'should emit a heatmap point for Point, LineString, and Polygon');
  t.deepEqual(data[0].position, [-122.4, 37.8], 'Point heatmap position should be the point');
  t.ok(Number.isFinite(data[1].position[0]), 'LineString heatmap position should be finite');
  t.ok(Number.isFinite(data[2].position[0]), 'Polygon heatmap position should be finite');

  t.end();
});

function createHeatmapGeojsonLayer(values) {
  const layer = new HeatmapLayer({
    dataId: 'test',
    label: 'test',
    columns: {geojson: {value: '_geojson', fieldIdx: 0}},
    columnMode: 'geojson'
  });
  layer.config.columns = {
    lat: {value: null, fieldIdx: -1},
    lng: {value: null, fieldIdx: -1},
    geoarrow: {value: null, fieldIdx: -1},
    geojson: {value: '_geojson', fieldIdx: 0}
  };
  layer.config.columnMode = 'geojson';

  const mockDataset = {
    dataContainer: {
      numRows: () => values.length,
      valueAt: index => values[index]
    },
    filteredIndex: values.map((_, i) => i),
    id: 'test'
  };
  layer.updateLayerMeta(mockDataset);
  return {layer, mockDataset};
}

test('#HeatmapLayer -> geojson mode parses Feature objects, WKT, and WKB', t => {
  const point = {
    type: 'Feature',
    geometry: {type: 'Point', coordinates: [-122.4, 37.8]},
    properties: {}
  };
  const line = {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [-122.4, 37.8],
        [-122.5, 37.9]
      ]
    },
    properties: {}
  };
  const polygon = {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-122.4, 37.8],
          [-122.5, 37.8],
          [-122.5, 37.9],
          [-122.4, 37.9],
          [-122.4, 37.8]
        ]
      ]
    },
    properties: {}
  };

  // Feature objects (how processGeojson stores rows)
  const fromObjects = createHeatmapGeojsonLayer([point, line, polygon]);
  t.equal(
    fromObjects.layer.calculateDataAttribute(fromObjects.mockDataset, null).length,
    3,
    'Feature objects should produce heatmap points for Point, LineString, and Polygon'
  );
  t.deepEqual(fromObjects.layer.centroids[0], [-122.4, 37.8], 'Point Feature centroid');

  // WKT strings (CSV / PostGIS geometry columns)
  const fromWkt = createHeatmapGeojsonLayer([
    'POINT (-122.4 37.8)',
    'LINESTRING (-122.4 37.8, -122.5 37.9)',
    'POLYGON ((-122.4 37.8, -122.5 37.8, -122.5 37.9, -122.4 37.9, -122.4 37.8))'
  ]);
  t.equal(
    fromWkt.layer.calculateDataAttribute(fromWkt.mockDataset, null).length,
    3,
    'WKT strings should produce heatmap points for POINT, LINESTRING, and POLYGON'
  );
  t.deepEqual(fromWkt.layer.centroids[0], [-122.4, 37.8], 'WKT POINT centroid');

  // WKB bytes (DuckDB / GeoParquet geometry columns)
  const fromWkb = createHeatmapGeojsonLayer([
    new Uint8Array(convertGeometryToWKB(point.geometry)),
    new Uint8Array(convertGeometryToWKB(line.geometry)),
    new Uint8Array(convertGeometryToWKB(polygon.geometry))
  ]);
  t.equal(
    fromWkb.layer.calculateDataAttribute(fromWkb.mockDataset, null).length,
    3,
    'WKB bytes should produce heatmap points for Point, LineString, and Polygon'
  );
  t.deepEqual(fromWkb.layer.centroids[0], [-122.4, 37.8], 'WKB Point centroid');

  t.end();
});

test('#HeatmapLayer -> isInPolygon with geojson mode', t => {
  const layer = new HeatmapLayer({
    dataId: 'test',
    label: 'test',
    columns: {geojson: {value: '_geojson', fieldIdx: 0}},
    columnMode: 'geojson'
  });

  // Set up centroids manually
  layer.centroids = [[-122.4, 37.8], [-122.5, 37.9], null];

  // Rectangle polygon that contains the first centroid but not the second
  const filterPolygon = {
    type: 'Feature',
    properties: {
      shape: 'Rectangle',
      bbox: [-122.45, 37.75, -122.35, 37.85]
    },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-122.45, 37.75],
          [-122.35, 37.75],
          [-122.35, 37.85],
          [-122.45, 37.85],
          [-122.45, 37.75]
        ]
      ]
    }
  };

  t.ok(layer.isInPolygon(null, 0, filterPolygon), 'first point should be inside polygon');
  t.notOk(layer.isInPolygon(null, 1, filterPolygon), 'second point should be outside polygon');
  t.notOk(layer.isInPolygon(null, 2, filterPolygon), 'null centroid should return false');
  t.notOk(layer.isInPolygon(null, 99, filterPolygon), 'out-of-bounds index should return false');

  t.end();
});

test('#Aggregation layers -> reducer filters at the domain minimum', t => {
  for (const minimum of [0, 100, -20]) {
    const datasets = {};
    for (const id of ['first', 'second']) {
      const table = new KeplerTable({info: {id}, color: [1, 2, 3]});
      table.importData({
        data: {
          fields: ['lat', 'lng', 'value', 'other'].map(name => ({name, type: 'real'})),
          rows: [0, 10, 20].map(value => [37.75, -122.4, minimum + value, value])
        }
      });
      datasets[id] = table;
    }
    const layers = ['heatmap', 'grid', 'hexagon', 'cluster'].map(type =>
      validateLayerWithData(
        datasets.first,
        {type, config: {dataId: 'first', columns, visConfig: {enable3d: true}}},
        LayerClasses
      )
    );
    let state = {
      ...INITIAL_VIS_STATE,
      datasets,
      layers,
      layerData: layers.map(layer => layer.formatLayerData(datasets))
    };
    const viewport = new MapView().makeViewport({
      width: INITIAL_MAP_STATE.width,
      height: INITIAL_MAP_STATE.height,
      viewState: INITIAL_MAP_STATE
    });
    const managers = layers.map(() => new LayerManager(device, {viewport}));
    const apply = action => {
      state = visStateReducer(state, action);
    };
    const check = (label, expected) => {
      state.layers.forEach((layer, i) => {
        const deckLayers = layer.renderLayer({
          data: state.layerData[i],
          gpuFilter: state.datasets[layer.config.dataId].gpuFilter,
          mapState: INITIAL_MAP_STATE,
          idx: i,
          visible: true,
          layerCallbacks: {onSetLayerDomain: () => {}},
          interactionConfig: INITIAL_VIS_STATE.interactionConfig
        });
        const message = `${layer.type}: ${minimum} ${label}`;
        if (layer.type === 'heatmap') {
          t.equal(deckLayers[0].props.data.length, expected, message);
        } else {
          const [rendered] = testRenderDeckLayer(t, layer.type, deckLayers, {
            layerManager: managers[i]
          });
          if (layer.type === 'cluster') {
            const bins = rendered.state.aggregatorState.layerData.data;
            t.equal(
              bins.reduce((sum, bin) => sum + bin.points.length, 0),
              expected,
              message
            );
          } else {
            const aggregator = rendered.state.aggregator;
            const counts = [0, 0];
            for (let j = 0; j < aggregator.binCount; j++) {
              aggregator.getBin(j).value.forEach((count, channel) => {
                // Masked empty bins contribute no retained points to the total.
                if (!Number.isNaN(count)) counts[channel] += count;
              });
            }
            t.deepEqual(counts, [expected, expected], message);
          }
        }
      });
    };

    state.layers
      .find(layer => layer.type === 'heatmap')
      .updateLayerVisConfig({surfaceEnabled: true});
    check('no filter', 3);
    apply(VisStateActions.addFilter('first'));
    apply(VisStateActions.setFilter(0, 'name', 'value'));
    apply(VisStateActions.setFilter(0, 'value', [minimum, minimum]));
    const {gpuFilter, dataContainer, filteredIndex} = state.datasets.first;
    t.deepEqual(
      gpuFilter.filterRange,
      [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      'normalized ranges'
    );
    t.deepEqual(
      filteredIndex.map(index => gpuFilter.filterValueAccessor(dataContainer)()({index})[0]),
      [0, 10, 20],
      'GPU filtering retains all CPU rows and offsets values by the domain minimum'
    );
    check('minimum selection', 1);
    apply(VisStateActions.setFilter(0, 'value', [minimum + 10, minimum + 20]));
    check('ordinary range', 2);

    if (minimum === 100) {
      apply(VisStateActions.addFilter('first'));
      apply(VisStateActions.setFilter(1, 'name', 'other'));
      apply(VisStateActions.setFilter(1, 'value', [0, 0]));
      check('multiple channels intersect', 0);
      apply(VisStateActions.setFilter(0, 'value', [minimum, minimum]));
      check('multiple active zero ranges', 1);
      apply(VisStateActions.setFilter(0, ['dataId', 'name'], ['second', 'value'], 1));
      check('shared minimum filter', 1);
      state.layers.forEach(layer => layer.updateLayerConfig({dataId: 'second'}));
      state.layerData = state.layers.map(layer => layer.formatLayerData(state.datasets));
      check('shared filter on second dataset', 1);
      apply(VisStateActions.removeFilter(1));
    }
    apply(VisStateActions.removeFilter(0));
    check('cleared filters', 3);
    managers.forEach(manager => manager.finalize());
  }
  t.end();
});

test('#HeatmapLayer -> surface settings survive saving and loading', t => {
  const layer = validateLayerWithData(
    preparedDataset,
    {type: 'heatmap', config: {dataId, columns}},
    LayerClasses
  );
  t.equal(layer.config.visConfig.surfaceEnabled, false, 'a missing surface flag defaults to 2D');
  const surfaceConfig = {
    surfaceEnabled: true,
    surfaceHeight: 2500,
    surfaceLighting: false,
    surfaceContours: true,
    surfaceContourStep: 100
  };
  layer.updateLayerVisConfig(surfaceConfig);
  const saved = visStateSchemaV1.save({
    ...INITIAL_VIS_STATE,
    layers: [layer],
    layerOrder: [layer.id]
  }).visState;
  t.equal(
    saved.layers[0].config.visConfig.surfaceEnabled,
    true,
    'saves the enabled flag as a boolean'
  );
  t.notOk('heatmapMode' in saved.layers[0].config.visConfig, 'does not save the old mode enum');
  const loaded = visStateSchemaV1.load(JSON.parse(JSON.stringify(saved))).visState;
  const restored = validateLayerWithData(preparedDataset, loaded.layers[0], LayerClasses);
  for (const [key, value] of Object.entries(surfaceConfig)) {
    t.equal(restored.config.visConfig[key], value, `restores ${key}`);
  }
  const data = restored.formatLayerData({[dataId]: preparedDataset});
  const render = (zoom = INITIAL_MAP_STATE.zoom) =>
    restored.renderLayer({data, mapState: {...INITIAL_MAP_STATE, zoom}, visible: true})[0];
  t.ok(render().props.surface, 'selects the surface renderer');
  t.equal(render().props.surfaceHeight, 2500, 'passes the selected maximum height');
  for (const zoom of [0, 10, 18]) {
    for (const intensity of [0.1, 2]) {
      restored.updateLayerVisConfig({intensity});
      const surface = render(zoom);
      t.equal(surface.props.surfaceHeight, 2500, 'zoom and intensity preserve maximum height');
      restored.updateLayerVisConfig({surfaceEnabled: false});
      const flat = render(zoom);
      for (const property of ['intensity', 'radiusPixels', 'threshold', 'colorRange']) {
        t.deepEqual(surface.props[property], flat.props[property], `preserves flat ${property}`);
      }
      restored.updateLayerVisConfig({surfaceEnabled: true});
    }
  }
  t.equal(
    render().props.surfaceContourStep,
    100,
    'passes large saved contour steps to the renderer'
  );
  for (const step of [undefined, 0, -0.1, Number.NaN, Infinity]) {
    restored.updateLayerVisConfig({surfaceContourStep: step});
    t.equal(
      render().props.surfaceContourStep,
      0.1,
      'missing or invalid contour step has a positive fallback'
    );
  }
  restored.updateLayerVisConfig({surfaceHeight: Number.NaN});
  t.equal(render().props.surfaceHeight, 1000, 'invalid height has a finite fallback');
  restored.updateLayerVisConfig({surfaceHeight: -20});
  t.equal(render().props.surfaceHeight, 0, 'negative height cannot invert the surface');
  restored.updateLayerVisConfig({surfaceEnabled: false});
  t.equal(render().props.surface, false, 'false selects the 2D renderer');
  t.equal(render().props.data, data.data, 'display changes reuse the filtered data');
  const disabledSaved = visStateSchemaV1.save({
    ...INITIAL_VIS_STATE,
    layers: [restored],
    layerOrder: [restored.id]
  }).visState;
  t.equal(
    disabledSaved.layers[0].config.visConfig.surfaceEnabled,
    false,
    'saves the disabled flag as a boolean'
  );
  const disabledLoaded = visStateSchemaV1.load(JSON.parse(JSON.stringify(disabledSaved))).visState;
  t.equal(
    validateLayerWithData(preparedDataset, disabledLoaded.layers[0], LayerClasses).config.visConfig
      .surfaceEnabled,
    false,
    'restores the disabled flag'
  );
  t.end();
});

test('#HeatmapLayer -> surface grid follows density geography and world copies', t => {
  const viewport = new WebMercatorViewport({longitude: 10, latitude: 65, zoom: 5});
  const bounds = [8, 60, 12, 70];
  const lower = viewport.projectPosition([8, 60, 0]);
  const upper = viewport.projectPosition([12, 70, 0]);
  const commonBounds = [lower[0], lower[1], upper[0], upper[1]];
  const textureSize = 512;
  const side = textureSize + 1;
  const mesh = createHeatmapSurfaceMesh(bounds, commonBounds, viewport, textureSize, 10);
  const shifted = createHeatmapSurfaceMesh(bounds, commonBounds, viewport, textureSize, 370);
  t.equal(
    mesh.positions.length,
    side * side * 3,
    'surface grid matches the density texture resolution'
  );
  t.equal(
    mesh.vertexCount,
    textureSize * textureSize * 6,
    'each density texel has two surface triangles'
  );
  for (const size of [128, 256]) {
    const resized = createHeatmapSurfaceMesh(bounds, commonBounds, viewport, size, 10);
    t.equal(resized.positions.length, (size + 1) ** 2 * 3, `matches a ${size}-pixel texture`);
    t.equal(resized.vertexCount, size * size * 6, `triangle count follows a ${size}-pixel texture`);
  }
  t.equal(mesh.vertexCount, mesh.indices.length, 'all triangles are drawn');
  t.ok(
    mesh.indices.every(i => i < mesh.positions.length / 3),
    'all indices address valid vertices'
  );
  t.deepEqual(shifted.texCoords, mesh.texCoords, 'world wrapping preserves density samples');
  for (const i of [0, textureSize, (side * side - 1) / 2, side * side - 1]) {
    const position = Array.from(mesh.positions.slice(i * 3, i * 3 + 3));
    const projected = viewport.projectPosition(position);
    t.ok(
      Math.abs(mesh.texCoords[i * 2] - (projected[0] - lower[0]) / (upper[0] - lower[0])) < 1e-6,
      'longitude matches its density sample'
    );
    t.ok(
      Math.abs(mesh.texCoords[i * 2 + 1] - (projected[1] - lower[1]) / (upper[1] - lower[1])) <
        1e-6,
      'latitude matches its density sample'
    );
    t.equal(
      shifted.positions[i * 3] - mesh.positions[i * 3],
      360,
      'renders in the nearest world copy'
    );
  }
  const wrappedBounds = [181, 60, 185, 70];
  const wrappedLower = viewport.projectPosition([181, 60, 0]);
  const wrappedUpper = viewport.projectPosition([185, 70, 0]);
  const wrapped = createHeatmapSurfaceMesh(
    wrappedBounds,
    [wrappedLower[0], wrappedLower[1], wrappedUpper[0], wrappedUpper[1]],
    viewport,
    textureSize,
    183
  );
  t.ok(wrapped, 'a density texture beyond the antimeridian still renders');
  t.ok(Math.abs(wrapped.positions[0] - 181) < 1e-6, 'keeps unwrapped texture geography');
  t.deepEqual(
    Array.from(wrapped.texCoords.slice(0, 2)),
    [0, 0],
    'samples its original density texture'
  );
  for (const invalid of [[], [0, 0, 0, 1], [0, 0, 1, 0], [0, 0, NaN, 1]]) {
    t.equal(
      createHeatmapSurfaceMesh(invalid, commonBounds, viewport, textureSize),
      null,
      'empty or invalid geography produces no surface'
    );
  }
  t.equal(
    createHeatmapSurfaceMesh(bounds, [0, 0, 0, 0], viewport, textureSize),
    null,
    'invalid density texture bounds produce no surface'
  );
  for (const size of [undefined, 0, -1, 1.5, NaN, Infinity]) {
    t.equal(
      createHeatmapSurfaceMesh(bounds, commonBounds, viewport, size),
      null,
      'missing or invalid texture size produces no surface'
    );
  }
  t.end();
});

test('#HeatmapLayer -> regular rendering survives surface and effect toggles on map and globe', t => {
  for (const globe of [false, true]) {
    const viewport = new (globe ? _GlobeView : MapView)().makeViewport({
      width: 800,
      height: 600,
      viewState: {longitude: -122.4, latitude: 37.75, zoom: 10, pitch: 45}
    });
    const manager = new LayerManager(device, {viewport});
    const effect = new CustomDeckLightingEffect({
      sunLight: new SunLight({timestamp: Date.UTC(2026, 5, 1, 19), _shadow: true})
    });
    const effectContext = {
      device,
      deck: {
        _addDefaultShaderModule: module => manager.addDefaultShaderModule(module),
        _removeDefaultShaderModule: module => manager.removeDefaultShaderModule(module)
      }
    };
    let layer = new KeplerHeatmapLayer({
      id: `heatmap-surface-${globe}`,
      data: [
        [-122.42, 37.74],
        [-122.4, 37.76]
      ],
      getPosition: d => d,
      getWeight: 1,
      intensity: 0.7,
      threshold: 0.2,
      opacity: 0.6,
      radiusPixels: 30,
      parameters: {depthWriteEnabled: false, depthCompare: 'always'},
      weightsTextureSize: 128,
      debounceTimeout: 0,
      globeMode: globe,
      densityBounds: [-122.42, 37.74, -122.4, 37.76]
    });
    try {
      t.equal(layer.props.surface, false, 'missing surface settings select the regular heatmap');
      for (const aggregation of ['SUM', 'MEAN']) {
        layer = layer.clone({aggregation});
        testRenderDeckLayer(t, 'regular heatmap before effect', [layer], {layerManager: manager});
        const regular = layer.getSubLayers()[0];
        const regularVertexCount = regular.state.model.vertexCount;
        const worldBounds = layer.state.worldBounds;
        const commonBounds = layer.state.normalizedCommonBounds;
        const assertRegularRendering = () => {
          const current = layer.getSubLayers()[0];
          t.equal(current.constructor, regular.constructor, 'uses the regular renderer');
          t.equal(current.state.model.vertexCount, regularVertexCount, 'retains regular geometry');
          t.deepEqual(layer.state.worldBounds, worldBounds, 'retains the density frame');
          t.deepEqual(
            layer.state.normalizedCommonBounds,
            commonBounds,
            'retains density texture mapping'
          );
          for (const property of [
            'aggregationMode',
            'intensity',
            'threshold',
            'opacity',
            'colorDomain',
            'parameters'
          ]) {
            t.deepEqual(
              current.props[property],
              regular.props[property],
              `preserves regular ${property}`
            );
          }
          for (const property of ['weightsTexture', 'maxTexture', 'colorTexture']) {
            t.equal(
              current.props[property],
              regular.props[property],
              `preserves regular ${property}`
            );
            t.notOk(current.props[property].destroyed, `${property} is still usable`);
          }
          t.notOk(current.props.surfaceHeight, 'regular heatmap has no height displacement');
          t.notOk(current.props.surfaceLighting, 'regular heatmap has no surface lighting');
          t.notOk(current.props.surfaceContours, 'regular heatmap has no surface contours');
        };
        effect.setup(effectContext);
        testRenderDeckLayer(t, 'regular heatmap with effect', [layer], {layerManager: manager});
        assertRegularRendering();

        layer = layer.clone({
          surface: true,
          surfaceHeight: 1800,
          surfaceContours: true,
          surfaceContourStep: 0.2,
          aggregation
        });
        testRenderDeckLayer(t, 'heatmap surface', [layer], {layerManager: manager});
        const surface = layer.getSubLayers()[0];
        t.ok(surface, 'creates the density surface');
        const textureSize = layer.state.textureSize;
        t.equal(
          surface.props.mesh.positions.length,
          (textureSize + 1) ** 2 * 3,
          'renderer matches the allocated density texture resolution'
        );
        t.equal(
          surface.props.mesh.vertexCount,
          textureSize * textureSize * 6,
          'renderer uses two triangles per density texel'
        );
        t.equal(surface.props.surfaceHeight, 1800, 'height is available to the GPU renderer');
        t.equal(
          surface.props.surfaceContourStep,
          0.2,
          'contour step is available to the GPU renderer'
        );
        t.equal(
          surface.props.aggregationMode,
          aggregation === 'SUM' ? 0 : 1,
          'uses the heatmap aggregation'
        );
        const mesh = surface.props.mesh;
        layer = layer.clone({surfaceHeight: 2500, surfaceContourStep: 0.05});
        testRenderDeckLayer(t, 'rescaled surface', [layer], {layerManager: manager});
        t.equal(
          layer.getSubLayers()[0].props.mesh,
          mesh,
          'height and contour edits reuse surface geometry'
        );
        t.equal(
          layer.getSubLayers()[0].props.surfaceContourStep,
          0.05,
          'contour spacing can be updated'
        );
        const weights = layer.state.weightsTexture;
        layer = layer.clone({surface: false});
        testRenderDeckLayer(t, 'flat heatmap', [layer], {layerManager: manager});
        t.equal(layer.state.weightsTexture, weights, 'Flat and Surface share density resources');
        t.notOk(layer.getSubLayers()[0].props.surfaceHeight, 'Flat does not displace density');
        assertRegularRendering();
        effect.cleanup(effectContext);
        testRenderDeckLayer(t, 'regular heatmap after removing effect', [layer], {
          layerManager: manager
        });
        assertRegularRendering();
      }
      for (const surface of [false, true]) {
        layer = layer.clone({surface, data: []});
        testRenderDeckLayer(t, 'empty filtered heatmap', [layer], {layerManager: manager});
        t.equal(layer.props.data.length, 0, 'both display modes support an empty filtered dataset');
      }
    } finally {
      effect.cleanup(effectContext);
      manager.finalize();
    }
  }
  t.end();
});

test('#HeatmapLayer -> surface responds to Light & Shadow on map and globe', t => {
  getShaderAssembler('glsl');
  for (const globe of [false, true]) {
    const viewport = new (globe ? _GlobeView : MapView)().makeViewport({
      width: 800,
      height: 600,
      viewState: {longitude: -122.4, latitude: 37.75, zoom: 10, pitch: 45}
    });
    const manager = new LayerManager(device, {viewport});
    const ambientLight = new AmbientLight({color: [255, 255, 255], intensity: 0.2});
    const sunLight = new SunLight({
      timestamp: Date.UTC(2026, 5, 1, 19),
      intensity: 1,
      _shadow: true
    });
    const effect = new CustomDeckLightingEffect({ambientLight, sunLight});
    const effectContext = {
      device,
      deck: {
        _addDefaultShaderModule: module => manager.addDefaultShaderModule(module),
        _removeDefaultShaderModule: module => manager.removeDefaultShaderModule(module)
      }
    };
    let layer = new KeplerHeatmapLayer({
      id: `heatmap-lighting-${globe}`,
      data: [[-122.4, 37.75]],
      getPosition: d => d,
      weightsTextureSize: 128,
      debounceTimeout: 0,
      globeMode: globe,
      densityBounds: [-122.42, 37.74, -122.4, 37.76],
      surface: true
    });
    try {
      testRenderDeckLayer(t, 'surface before lighting effect', [layer], {layerManager: manager});
      const mesh = layer.getSubLayers()[0].props.mesh;
      const initialModel = layer.getSubLayers()[0].state.model;
      effect.setup(effectContext);
      // NullDevice leaves framebuffer attachments uninitialized. Populate its
      // JS texture views so the real shadow pass can run without a GPU.
      for (const pass of effect.shadowPasses) {
        if (!pass.fbo.colorAttachments.length) {
          pass.fbo.autoCreateAttachmentTextures();
        }
      }
      testRenderDeckLayer(t, 'surface with lighting effect', [layer], {layerManager: manager});
      const surface = layer.getSubLayers()[0];
      const {model} = surface.state;
      t.notEqual(model, initialModel, 'adding the effect rebuilds the shader model');
      t.equal(
        model.vertexCount,
        mesh.vertexCount,
        'the rebuilt model retains all surface triangles'
      );
      t.equal(surface.props.mesh, mesh, 'adding lighting reuses the density geometry');
      const {vs, fs} = surface.getShaders();
      t.ok(
        vs.includes('DECKGL_FILTER_GL_POSITION(gl_Position, geometry)'),
        'displaced geometry uses the shadow projection hook'
      );
      t.ok(fs.includes('lighting_getLightColor('), 'surface colors use scene lighting');
      t.ok(
        fs.includes('DECKGL_FILTER_COLOR(fragColor, geometry)'),
        'surface colors use shadow encoding and receiving hooks'
      );
      t.ok(
        model.vs.includes('shadow_setVertexPosition(geometry.position, position)'),
        'the active Kepler shadow module is assembled'
      );

      const applyLighting = () => {
        surface.setShaderModuleProps(effect.getShaderModuleProps(surface, {project: {viewport}}));
        return model.shaderInputs.getUniformValues();
      };
      const initialLighting = applyLighting().lighting;
      t.deepEqual(
        initialLighting.ambientColor,
        [0.2, 0.2, 0.2],
        'ambient intensity reaches the renderer'
      );
      t.equal(initialLighting.directionalLightCount, 1, 'the renderer uses the scene sun');
      sunLight.timestamp += 6 * 60 * 60 * 1000;
      sunLight.color = [255, 0, 0];
      sunLight.intensity = 0.5;
      ambientLight.intensity = 0.4;
      const changedLighting = applyLighting().lighting;
      t.deepEqual(
        changedLighting.ambientColor,
        [0.4, 0.4, 0.4],
        'ambient changes update the renderer'
      );
      t.deepEqual(
        changedLighting.lights[0].color,
        [0.5, 0, 0],
        'sun color and intensity update the renderer'
      );
      t.notDeepEqual(
        changedLighting.lights[0].direction,
        initialLighting.lights[0].direction,
        'time changes update the sun direction'
      );

      const draw = sinon.spy(model, 'draw');
      try {
        effect.preRender({
          layers: manager.getLayers(),
          viewports: [viewport],
          onViewportActive: manager.activateViewport
        });
        t.ok(draw.called, 'the shaded surface draws into the shadow pass');
        t.equal(
          model.shaderInputs.getUniformValues().shadow.drawShadowMap,
          true,
          'the shadow pass encodes depth'
        );
        t.equal(
          applyLighting().shadow.useShadowMap,
          true,
          'the color pass receives the shadow map'
        );
      } finally {
        draw.restore();
      }

      layer = layer.clone({surfaceLighting: false});
      testRenderDeckLayer(t, 'unshaded surface', [layer], {layerManager: manager});
      t.equal(
        layer.getSubLayers()[0].props.shadowEnabled,
        false,
        'disabling shading excludes the surface from shadow casting'
      );
      effect.cleanup(effectContext);
      testRenderDeckLayer(t, 'surface after removing lighting effect', [layer], {
        layerManager: manager
      });
      t.equal(
        layer.getSubLayers()[0].state.model.vertexCount,
        mesh.vertexCount,
        'removing the effect preserves the surface triangles'
      );
    } finally {
      effect.cleanup(effectContext);
      manager.finalize();
    }
  }
  t.end();
});

test('#HeatmapLayer -> pans refresh once after settling without delaying real edits', t => {
  for (const width of [800, 1400, 2560]) {
    const clock = sinon.useFakeTimers();
    const heatmap = new HeatmapLayer({id: `pan-wait-${width}`});
    heatmap.updateMeta({bounds: [-123, 37, -122, 38]});
    // Keep radiusPixels constant across zoom, exercising native zoom invalidation too.
    heatmap.updateLayerVisConfig({radius: 2});
    const source = [
      [-122.42, 37.74],
      [-122.4, 37.76]
    ];
    let data = {data: source, getPosition: d => d, getWeight: 1};
    const gpuFilter = {filterRange: [0, 1]};
    let mapState = {
      ...INITIAL_MAP_STATE,
      width,
      height: 800,
      longitude: -122.4,
      latitude: 37.75,
      zoom: 10
    };
    const manager = new LayerManager(device, {viewport: new WebMercatorViewport(mapState)});
    const render = () => {
      const viewport = new WebMercatorViewport(mapState);
      manager.activateViewport(viewport);
      // Activate the new camera on existing layers before transferring their
      // state to replacements, so a zoom and its props are observed together.
      for (const layer of manager.getLayers()) layer.activateViewport(viewport);
      manager.setLayers(
        heatmap.renderLayer({
          data,
          gpuFilter,
          mapState,
          idx: 0,
          visible: true,
          // The map renderer creates this callback again on every render.
          layerCallbacks: {onFilteredItemsChange: () => {}}
        })
      );
      for (const layer of manager.getLayers()) layer.activateViewport(viewport);
      manager.updateLayers();
      return manager.getLayers()[0];
    };
    const pan = distance => {
      mapState = {...mapState, longitude: mapState.longitude + distance};
      return render();
    };
    const aggregate = sinon.spy(DeckGLHeatmapLayer.prototype, '_updateWeightmap');
    try {
      const first = render();
      t.equal(first.props.weightsTextureSize, 512, 'keeps the original texture size');
      t.equal(first.props.debounceTimeout, 150, 'waits 150ms after pan movement');
      t.equal(aggregate.callCount, 1, 'initial density renders immediately');
      const weights = first.state.weightsTexture;
      const transform = first.state.weightsTransform;
      const bounds = first.state.worldBounds;
      const textureBounds = first.state.normalizedCommonBounds;
      const positions = first.getAttributeManager().getAttributes().positions.value;
      render();
      t.equal(aggregate.callCount, 1, 'callback changes without camera movement reuse density');
      t.equal(
        manager.getLayers()[0].state.weightsTransform,
        transform,
        'callback changes do not rebuild aggregation transforms'
      );
      for (let i = 0; i < 30; i++) {
        clock.tick(16);
        pan(0.001);
      }
      let current = manager.getLayers()[0];
      t.equal(aggregate.callCount, 1, `${width}px: 30 pan frames run no GPU aggregation`);
      t.equal(current.state.worldBounds, bounds, 'keeps the cached geographic frame during pan');
      t.equal(current.state.normalizedCommonBounds, textureBounds, 'keeps the texture mapping');
      t.equal(current.state.weightsTexture, weights, 'reuses density storage');
      t.equal(current.state.weightsTransform, transform, 'does not rebuild aggregation transforms');
      t.equal(
        current.getAttributeManager().getAttributes().positions.value,
        positions,
        'does not upload point attributes'
      );
      t.equal(
        Boolean(current.state.updateTimer),
        width > 1024,
        'only cache misses schedule a refresh'
      );
      clock.tick(149);
      manager.updateLayers();
      t.equal(aggregate.callCount, 1, 'does not refresh before the quiet period ends');
      clock.tick(1);
      manager.updateLayers();
      t.equal(
        aggregate.callCount,
        width > 1024 ? 2 : 1,
        'one refresh after settling, none for a cache hit'
      );
      current = manager.getLayers()[0];
      t.notOk(current.state.updateTimer, 'settled timer is cleared');
      if (width > 1024) {
        t.equal(
          current.state.aggregationViewport.longitude,
          mapState.longitude,
          'refresh uses the latest replacement viewport'
        );
      }
      const settledCalls = aggregate.callCount;
      clock.tick(500);
      manager.updateLayers();
      t.equal(aggregate.callCount, settledCalls, 'settled refresh does not loop');

      const returnLongitude = mapState.longitude;
      pan(1);
      mapState = {...mapState, longitude: returnLongitude};
      current = render();
      t.notOk(current.state.updateTimer, 'returning inside the cache cancels pending work');
      clock.tick(150);
      manager.updateLayers();
      t.equal(aggregate.callCount, settledCalls, 'returning inside the cache needs no refresh');

      pan(1);
      clock.tick(150); // Fires the timer, but deck.gl has not redrawn yet.
      pan(1);
      t.equal(aggregate.callCount, settledCalls, 'new movement supersedes a ready timer');
      clock.tick(149);
      manager.updateLayers();
      t.equal(aggregate.callCount, settledCalls, 'resumed movement gets a new quiet period');
      clock.tick(1);
      manager.updateLayers();
      t.equal(
        aggregate.callCount,
        settledCalls + 1,
        'resumed pan refreshes once at its latest position'
      );

      const immediate = (label, change) => {
        const before = aggregate.callCount;
        current = pan(1);
        t.ok(current.state.updateTimer, `${label}: starts with pending pan work`);
        change();
        current = render();
        t.equal(aggregate.callCount, before + 1, `${label}: refreshes immediately`);
        t.notOk(current.state.updateTimer, `${label}: cancels stale pan work`);
        clock.tick(200);
        manager.updateLayers();
        t.equal(aggregate.callCount, before + 1, `${label}: no duplicate delayed refresh`);
      };
      immediate('zoom with unchanged radius', () => {
        mapState = {...mapState, zoom: mapState.zoom + 0.25};
      });
      immediate('radius edit', () => heatmap.updateLayerVisConfig({radius: 50}));
      immediate('filter to empty', () => {
        data = {...data, data: []};
      });
      immediate('restore filtered points', () => {
        data = {...data, data: source};
      });
      immediate('weight edit', () => {
        data = {...data, getWeight: 2};
      });
      immediate('resize', () => {
        mapState = {...mapState, width: width + 500};
      });

      const beforePalette = aggregate.callCount;
      current = pan(1);
      const oldColor = current.state.colorTexture;
      heatmap.updateLayerVisConfig({
        colorRange: {...heatmap.config.visConfig.colorRange, colors: ['#000000', '#ffffff']}
      });
      current = render();
      t.notEqual(current.state.colorTexture, oldColor, 'palette changes are visible while waiting');
      t.equal(aggregate.callCount, beforePalette, 'palette changes do not aggregate');
      clock.tick(150);
      manager.updateLayers();
      t.equal(
        aggregate.callCount,
        beforePalette + 1,
        'palette edit preserves the pending pan refresh'
      );

      const beforeRemoval = aggregate.callCount;
      current = pan(1);
      t.ok(current.state.updateTimer, 'has pending work before removal');
      manager.setLayers([]);
      clock.tick(200);
      manager.updateLayers();
      t.equal(aggregate.callCount, beforeRemoval, 'removing the layer cancels pending work');
    } finally {
      aggregate.restore();
      manager.finalize();
      clock.restore();
    }
  }
  t.end();
});

test('#HeatmapLayer -> waiting flat quads do not stretch cached edge pixels', t => {
  for (const longitude of [-122.5, 237.5]) {
    const viewport = new WebMercatorViewport({
      width: 1400,
      height: 800,
      longitude,
      latitude: 37.5,
      zoom: 10
    });
    const lower = viewport.projectPosition([-123, 37]);
    const upper = viewport.projectPosition([-122, 38]);
    let positions;
    let texCoords;
    const layer = {
      props: {densityBounds: [-124, 36, -121, 39]},
      context: {viewport},
      state: {
        updateTimer: 1,
        normalizedCommonBounds: [lower[0], lower[1], upper[0], upper[1]],
        triPositionBuffer: {
          write: value => {
            positions = value;
          }
        },
        triTexCoordBuffer: {
          write: value => {
            texCoords = value;
          }
        }
      },
      _isGlobeHeatmap: () => false,
      _dataQuadCorners: KeplerHeatmapLayer.prototype._dataQuadCorners
    };
    KeplerHeatmapLayer.prototype._updateTextureRenderingBounds.call(layer);
    t.ok(
      Array.from(texCoords).every(value => value >= -1e-6 && value <= 1 + 1e-6),
      'UVs stay within the cached texture instead of sampling clamped edges'
    );
    const shift = longitude > 180 ? 360 : 0;
    for (let i = 0; i < positions.length; i += 3) {
      t.ok(
        positions[i] >= -123 + shift && positions[i] <= -122 + shift,
        'quad stays inside the cached longitude footprint in the nearest world copy'
      );
      t.ok(
        positions[i + 1] >= 37 && positions[i + 1] <= 38,
        'quad stays inside the cached latitude footprint'
      );
    }
  }
  t.end();
});

test('#HeatmapLayer -> globe rotation preserves kernel size and intensity', t => {
  const heatmap = new HeatmapLayer({id: 'globe-rotation'});
  heatmap.updateMeta({bounds: [-170, -75, 170, 75]});
  heatmap.updateLayerVisConfig({radius: 20, intensity: 1});
  const data = {data: [[0, 0]], getPosition: d => d, getWeight: 1};
  const render = mapState =>
    heatmap.renderLayer({data, mapState, idx: 0, visible: true, layerCallbacks: {}})[0];
  const state = (latitude, zoom, globe = true) =>
    Object.freeze({
      ...INITIAL_MAP_STATE,
      latitude,
      zoom,
      globe: Object.freeze({enabled: globe})
    });

  for (const surfaceEnabled of [false, true]) {
    heatmap.updateLayerVisConfig({surfaceEnabled});
    const equator = render(state(0, 3));
    t.equal(equator.props.radiusPixels, 5, 'equatorial kernel size stays unchanged');
    t.equal(equator.props.intensity, 4 / 3, 'equatorial intensity stays unchanged');
    for (const latitude of [-75, -60, 60, 75]) {
      const storedZoom = 3 + Math.log2(Math.cos((latitude * Math.PI) / 180));
      const mapState = state(latitude, storedZoom);
      const rotated = render(mapState);
      for (const property of ['radiusPixels', 'intensity']) {
        t.ok(
          Math.abs(rotated.props[property] - equator.props[property]) < 1e-9,
          `${property} stays stable at latitude ${latitude}, surface=${surfaceEnabled}`
        );
      }
      t.equal(mapState.zoom, storedZoom, 'rendering preserves stored camera zoom');
      t.equal(rotated.props.data, equator.props.data, 'rotation reuses the source data');
      t.deepEqual(
        rotated.props.updateTriggers,
        equator.props.updateTriggers,
        'rotation preserves position and weight attribute triggers'
      );
    }
    const zoomed = render(state(0, 4));
    for (const property of ['radiusPixels', 'intensity']) {
      t.ok(zoomed.props[property] > equator.props[property], `real zoom still changes ${property}`);
      t.equal(
        render(state(60, 3, false)).props[property],
        equator.props[property],
        `2D ${property} still depends on stored zoom only`
      );
      t.equal(
        render({...state(0, 3), zoomOffset: 2}).props[property],
        equator.props[property],
        `export zoomOffset keeps its existing ${property} behavior`
      );
    }
  }
  t.end();
});

test('#HeatmapLayer -> globe pans do not invalidate an unchanged density viewport', t => {
  for (const width of [800, 2560]) {
    const heatmap = new HeatmapLayer({id: `globe-pan-${width}`});
    heatmap.updateMeta({bounds: [-170, -70, 170, 70]});
    let data = {data: [[-122.4, 37.75]], getPosition: d => d, getWeight: 1};
    let mapState = {
      ...INITIAL_MAP_STATE,
      width,
      height: 800,
      longitude: -122.4,
      latitude: 37.75,
      zoom: 10,
      globe: {enabled: true}
    };
    const makeViewport = () =>
      new _GlobeView().makeViewport({width, height: 800, viewState: mapState});
    const manager = new LayerManager(device, {viewport: makeViewport()});
    const render = () => {
      const viewport = makeViewport();
      manager.activateViewport(viewport);
      // Activate the new camera on existing layers before transferring their
      // state to replacements, so a zoom and its props are observed together.
      for (const layer of manager.getLayers()) layer.activateViewport(viewport);
      manager.setLayers(
        heatmap.renderLayer({data, mapState, idx: 0, visible: true, layerCallbacks: {}})
      );
      for (const layer of manager.getLayers()) layer.activateViewport(viewport);
      manager.updateLayers();
      return manager.getLayers()[0];
    };
    const aggregate = sinon.spy(DeckGLHeatmapLayer.prototype, '_updateWeightmap');
    try {
      let layer = render();
      const frame = layer.state.densityBoundsFrameKey;
      const bounds = layer.state.worldBounds;
      t.equal(aggregate.callCount, 1, 'initial globe density renders immediately');
      for (let i = 0; i < 30; i++) {
        mapState = {...mapState, longitude: mapState.longitude + 0.001};
        layer = render();
      }
      t.equal(
        layer.state.densityBoundsFrameKey,
        frame,
        'small pans retain the fixed Mercator frame'
      );
      t.equal(layer.state.worldBounds, bounds, 'floating-point containment does not reframe it');
      t.equal(aggregate.callCount, 1, 'no redundant aggregation for the live camera changes');
      data = {...data, getWeight: 2};
      render();
      t.equal(aggregate.callCount, 2, 'globe weight edits remain immediate');
      mapState = {...mapState, zoom: mapState.zoom + 1};
      layer = render();
      t.equal(aggregate.callCount, 3, 'zoom and a real density-frame change still aggregate');
      t.notEqual(layer.state.densityBoundsFrameKey, frame, 'zoom selects a new density frame');
    } finally {
      aggregate.restore();
      manager.finalize();
    }
  }
  t.end();
});

test('#HeatmapLayer -> globe display edits preserve density aggregation', t => {
  const viewState = {longitude: -122.4, latitude: 37.75, zoom: 8};
  const viewport = new _GlobeView().makeViewport({width: 800, height: 600, viewState});
  const manager = new LayerManager(device, {viewport});
  const props = {
    id: 'globe-density-cache',
    data: [
      [-122.42, 37.74],
      [-122.4, 37.76]
    ],
    getPosition: d => d,
    getWeight: 1,
    weightsTextureSize: 128,
    debounceTimeout: 0,
    globeMode: true,
    surface: true,
    densityBounds: [-123, 37, -122, 38]
  };
  let layer = new KeplerHeatmapLayer(props);
  testRenderDeckLayer(t, 'globe density cache', [layer], {layerManager: manager});
  const aggregate = sinon.spy(KeplerHeatmapLayer.prototype, '_updateWeightmap');
  try {
    const weights = layer.state.weightsTexture;
    for (const change of [
      {surfaceHeight: 2000},
      {surfaceLighting: false},
      {surfaceContours: true},
      {surfaceContourStep: 0.2},
      {surface: false},
      {surface: true}
    ]) {
      layer = layer.clone(change);
      testRenderDeckLayer(t, 'display-only edit', [layer], {layerManager: manager});
      t.equal(aggregate.callCount, 0, 'display edits do not aggregate the data again');
      t.equal(layer.state.weightsTexture, weights, 'display edits retain the density texture');
    }
    layer = layer.clone({densityBounds: [-124, 36, -121, 39]});
    testRenderDeckLayer(t, 'changed density frame', [layer], {layerManager: manager});
    t.ok(aggregate.called, 'changing density bounds recomputes density');
    const boundsBeforeZoom = layer.state.worldBounds;
    const radiusBeforeZoom = layer._getRadiusScale();
    const callsBeforeZoom = aggregate.callCount;
    manager.activateViewport(
      new _GlobeView().makeViewport({
        width: 800,
        height: 600,
        viewState: {...viewState, zoom: 12}
      })
    );
    layer = layer.clone({surfaceHeight: 3000});
    testRenderDeckLayer(t, 'zoomed density frame', [layer], {layerManager: manager});
    t.ok(
      aggregate.callCount > callsBeforeZoom,
      'zooming into a different density frame recomputes density'
    );
    const zoomedBounds = layer.state.worldBounds;
    const zoomedTextureBounds = layer.state.normalizedCommonBounds;
    const zoomedRadiusScale = layer._getRadiusScale();
    const callsAfterZoom = aggregate.callCount;
    t.ok(zoomedRadiusScale > 1, 'the tighter density frame scales the heatmap radius');

    layer = layer.clone({surfaceLighting: true});
    testRenderDeckLayer(t, 'display edit after zoom', [layer], {layerManager: manager});
    t.equal(aggregate.callCount, callsAfterZoom, 'a zoomed display edit reuses aggregation');
    t.deepEqual(layer.state.worldBounds, zoomedBounds, 'replacement retains the zoomed frame');
    t.deepEqual(
      layer.state.normalizedCommonBounds,
      zoomedTextureBounds,
      'replacement retains the density texture mapping'
    );
    t.equal(
      layer._getRadiusScale(),
      zoomedRadiusScale,
      'rebuilt viewports preserve radius scaling after replacement'
    );

    // Update the same instance so existing viewport caches must be invalidated.
    manager.activateViewport(viewport);
    layer.activateViewport(viewport);
    testRenderDeckLayer(t, 'zoom out with cached viewports', [layer], {layerManager: manager});
    t.ok(aggregate.callCount > callsAfterZoom, 'zooming out recomputes density');
    t.deepEqual(
      layer.state.worldBounds,
      boundsBeforeZoom,
      'zooming out restores the density frame'
    );
    t.equal(layer._getRadiusScale(), radiusBeforeZoom, 'zooming out restores radius scaling');

    const flatViewport = new MapView().makeViewport({width: 800, height: 600, viewState});
    manager.activateViewport(flatViewport);
    layer.activateViewport(flatViewport);
    layer = layer.clone({globeMode: false});
    const fresh = new KeplerHeatmapLayer({...props, id: 'fresh-flat-density', globeMode: false});
    testRenderDeckLayer(t, 'globe to map', [layer, fresh], {layerManager: manager});
    t.deepEqual(
      layer.state.worldBounds,
      fresh.state.worldBounds,
      'leaving globe restores the live map frame'
    );
    t.deepEqual(
      layer.state.normalizedCommonBounds,
      fresh.state.normalizedCommonBounds,
      'leaving globe clears stale texture coordinates'
    );
  } finally {
    aggregate.restore();
    manager.finalize();
  }
  t.end();
});

test('#HeatmapLayer -> surface normalization preserves small positive densities', t => {
  const viewport = new MapView().makeViewport({
    width: 800,
    height: 600,
    viewState: {longitude: -122.4, latitude: 37.75, zoom: 10}
  });
  const manager = new LayerManager(device, {viewport});
  const layer = new KeplerHeatmapLayer({
    id: 'surface-normalization',
    data: [[-122.4, 37.75]],
    getPosition: d => d,
    surface: true,
    weightsTextureSize: 128,
    debounceTimeout: 0
  });
  try {
    testRenderDeckLayer(t, 'surface normalization', [layer], {layerManager: manager});
    const {vs, fs} = layer.getSubLayers()[0].getShaders();
    // Execute the renderer's JS-compatible scalar GLSL arithmetic in this
    // headless test, rather than duplicating its normalization in a CPU helper.
    const normalization = vs.slice(vs.indexOf('float maxValue ='), vs.indexOf('vec4 weights ='));
    const evaluate = new Function(
      'triangle',
      'maxTexture',
      'max',
      `
      let vIntensityMax, vIntensityMin;
      ${normalization.replace(/\bfloat\b/g, 'let')}
      return {vIntensityMax, vIntensityMin};
    `
    );
    const alphaExpression = fs.match(/color\.a \*= ([\s\S]*?);/)[1];
    const alpha = new Function(
      'value',
      'vIntensityMin',
      'triangle',
      'min',
      `return ${alphaExpression};`
    );
    for (const aggregationMode of [0, 1]) {
      for (const customDomain of [false, true]) {
        const maximum = 5e-7;
        const minimum = 5e-9;
        const triangle = {
          aggregationMode,
          intensity: 1,
          threshold: minimum / maximum,
          colorDomain: customDomain ? [minimum, maximum] : [0, 0]
        };
        const maxTexture = aggregationMode === 0 ? {r: maximum, g: 1} : {r: 1, g: maximum};
        const {vIntensityMax, vIntensityMin} = evaluate(triangle, maxTexture, Math.max);
        t.equal(maximum * vIntensityMax, 1, 'small positive peaks reach the full color scale');
        t.equal(
          alpha(minimum / 2, vIntensityMin, triangle, Math.min),
          0.5,
          'small positive minima preserve the opacity ramp'
        );
        t.equal(
          alpha(minimum, vIntensityMin, triangle, Math.min),
          1,
          'density at the minimum is fully opaque'
        );
      }
    }
    const triangle = {aggregationMode: 0, intensity: 1, threshold: 0, colorDomain: [0, 0]};
    const zero = evaluate(triangle, {r: 0, g: 0}, Math.max);
    t.equal(zero.vIntensityMax, 0, 'empty density has a finite zero color scale');
    t.equal(zero.vIntensityMin, 0, 'zero threshold avoids division by zero');
    t.equal(
      alpha(5e-10, zero.vIntensityMin, triangle, Math.min),
      1,
      'zero threshold keeps positive density opaque'
    );
    const disabled = evaluate({...triangle, intensity: 0}, {r: 5e-7, g: 0}, Math.max);
    t.equal(
      alpha(5e-10, disabled.vIntensityMin, {...triangle, intensity: 0}, Math.min),
      0,
      'zero intensity remains transparent'
    );
  } finally {
    manager.finalize();
  }
  t.end();
});

test('#HeatmapLayer -> maximum surface height is independent of color settings', t => {
  const viewport = new MapView().makeViewport({
    width: 800,
    height: 600,
    viewState: {longitude: -122.4, latitude: 37.75, zoom: 10}
  });
  const manager = new LayerManager(device, {viewport});
  const layer = new KeplerHeatmapLayer({
    id: 'surface-maximum-height',
    data: [[-122.4, 37.75]],
    getPosition: d => d,
    surface: true,
    weightsTextureSize: 128,
    debounceTimeout: 0
  });
  try {
    testRenderDeckLayer(t, 'surface maximum height', [layer], {layerManager: manager});
    // Run the actual max-reduction fragment arithmetic. MAX blending reduces
    // channels independently; red/green must keep their regular color values.
    const maxModel = layer.state.maxWeightTransform.model;
    const maxBody = maxModel.fs.match(/void main\(\)\s*\{([\s\S]*?)\}/)[1];
    const evaluateMax = new Function(
      'outTexture',
      'max',
      `let fragColor;
       ${maxBody.replace('fragColor = outTexture;', 'fragColor = {...outTexture};')}
       return fragColor;`
    );
    const texels = [
      {r: 8, g: 0, b: 0, a: 4},
      {r: 6, g: 0, b: 0, a: 2},
      {r: 0, g: 0, b: 0, a: 0}
    ];
    const reduced = texels.map(texel => evaluateMax(texel, Math.max));
    const maxTexture = Object.fromEntries(
      ['r', 'g', 'b', 'a'].map(channel => [channel, Math.max(...reduced.map(v => v[channel]))])
    );
    t.equal(maxTexture.r, 1, 'regular SUM colors retain the fixed maximum of one');
    t.equal(maxTexture.g, 3, 'regular MEAN colors retain the actual mean maximum');
    t.equal(maxTexture.b, 8, 'surface retains the actual SUM maximum separately');

    // Like the color-normalization test, execute the renderer's scalar GLSL
    // because NullDevice does not run shaders. Include the weight aggregation.
    const {vs} = layer.getSubLayers()[0].getShaders();
    const heightBody = vs.slice(vs.indexOf('float weight ='), vs.indexOf('vec3 position ='));
    const evaluateHeight = new Function(
      'triangle',
      'maxTexture',
      'weights',
      'max',
      'clamp',
      'isnan',
      'isinf',
      `let vDensity;
       ${heightBody.replace(/\bfloat\b/g, 'let')}
       return {height, density: vDensity};`
    );
    const height = (triangle, maximum, weights) =>
      evaluateHeight(
        triangle,
        maximum,
        weights,
        Math.max,
        (value, low, high) => Math.min(high, Math.max(low, value)),
        Number.isNaN,
        value => Math.abs(value) === Infinity
      );
    for (const aggregationMode of [0, 1]) {
      const peak = aggregationMode === 0 ? texels[0] : texels[1];
      const maximum = aggregationMode === 0 ? maxTexture.b : maxTexture.g;
      const settings = {aggregationMode, surfaceHeight: 2500};
      for (const intensity of [0, 0.1, 1, 20]) {
        for (const colorDomain of [
          [0, 0],
          [0.2, 100]
        ]) {
          const triangle = {...settings, intensity, colorDomain, threshold: 0.9};
          t.equal(height(triangle, maxTexture, peak).height, 2500, 'peak reaches maximum meters');
          const half = height(triangle, maxTexture, {...peak, r: peak.r / 2});
          t.equal(half.height, 1250, 'half density retains proportional height');
          t.equal(half.density, maximum / 2, 'contour density is independent of color settings');
        }
      }
      t.equal(
        height({...settings, surfaceHeight: 0}, maxTexture, peak).height,
        0,
        'zero maximum height flattens the surface'
      );
      t.equal(
        height(settings, maxTexture, {...peak, r: peak.r * 2}).height,
        2500,
        'height never exceeds the configured maximum'
      );
      for (const density of [5e-9, 5e-7, 100]) {
        t.equal(
          height(settings, {r: 1, g: density, b: density}, {r: density, a: 1}).height,
          2500,
          'recomputed density maxima retain the same meter height, including tiny densities'
        );
      }
      for (const invalid of [0, -1, NaN, Infinity]) {
        t.equal(
          height(settings, maxTexture, {r: invalid, a: 1}).height,
          0,
          'empty or invalid density has zero height'
        );
        t.equal(
          height(settings, {r: 1, g: invalid, b: invalid}, peak).height,
          0,
          'empty or invalid maximum has zero height'
        );
      }
    }
  } finally {
    manager.finalize();
  }
  t.end();
});

test('#HeatmapLayer -> reuse color ramps until palette changes', t => {
  const layer = new HeatmapLayer({id: 'color-ramp', dataId: 'points'});
  const data = {data: [], getPosition: () => [0, 0], getWeight: 1};
  const render = (mapState = INITIAL_MAP_STATE) =>
    layer.renderLayer({data, mapState, layerCallbacks: {}, visible: true})[0];
  layer.updateLayerVisConfig({
    colorRange: {
      ...layer.config.visConfig.colorRange,
      category: 'Custom',
      colors: ['#ff0000', '#00ff00']
    }
  });
  const first = render().props.colorRange;
  const ramps = new Set();
  const start = performance.now();
  for (let i = 0; i < 1000; i++)
    ramps.add(render({...INITIAL_MAP_STATE, zoom: i / 100}).props.colorRange);
  t.comment(
    `1000 heatmap renders: ${ramps.size} color ramps, ${(performance.now() - start).toFixed(2)} ms`
  );
  t.equal(ramps.size, 1, 'camera changes retain the color ramp');
  t.deepEqual(
    first,
    [
      [255, 0, 0],
      [255, 0, 0],
      [0, 255, 0],
      [0, 255, 0]
    ],
    'ramp retains endpoint padding'
  );
  layer.updateLayerVisConfig({intensity: 2, radius: 40, threshold: 0.4});
  t.equal(render().props.colorRange, first, 'density settings retain the color ramp');
  const originalColors = layer.config.visConfig.colorRange.colors;
  layer.updateLayerColorUI('colorRange', {colorRangeConfig: {reversed: true}});
  const reversed = render().props.colorRange;
  t.notEqual(reversed, first, 'reversing a custom palette replaces the ramp');
  t.deepEqual(
    reversed,
    [
      [0, 255, 0],
      [0, 255, 0],
      [255, 0, 0],
      [255, 0, 0]
    ],
    'reversing through color UI updates rendered colors'
  );
  t.deepEqual(originalColors, ['#ff0000', '#00ff00'], 'reversal preserves the original palette');
  t.equal(render().props.colorRange, reversed, 'unchanged reversed palettes reuse the ramp');
  layer.updateLayerColorUI('colorRange', {colorRangeConfig: {reversed: false}});
  t.deepEqual(render().props.colorRange, first, 'reversing back restores rendered colors');
  layer.updateLayerVisConfig({
    colorRange: {...layer.config.visConfig.colorRange, colors: ['#0000ff']}
  });
  const changed = render().props.colorRange;
  t.notEqual(changed, first, 'palette changes replace the ramp');
  t.deepEqual(
    changed,
    [
      [0, 0, 255],
      [0, 0, 255],
      [0, 0, 255]
    ],
    'one-color palettes retain padding'
  );
  layer.updateLayerVisConfig({colorRange: {...layer.config.visConfig.colorRange, colors: []}});
  const empty = render().props.colorRange;
  t.deepEqual(empty, [], 'empty palettes remain empty');
  t.equal(render().props.colorRange, empty, 'empty palettes are cached too');
  t.end();
});

test('#HeatmapLayer -> an unlit globe heatmap bends the display mesh and reuses density while moving', t => {
  const state = {
    ...INITIAL_MAP_STATE,
    longitude: -122,
    latitude: 37,
    zoom: 6,
    width: 800,
    height: 600
  };
  const mix = new ProjectionMix(
    state,
    {...state, globe: {...state.globe, enabled: true}},
    0,
    false
  );
  const viewport = new _GlobeView().makeViewport({
    width: 800,
    height: 600,
    viewState: mix.globeCamera
  });
  const manager = new LayerManager(device, {viewport});
  const layer = projectLayer(
    new KeplerHeatmapLayer({
      id: 'unlit',
      globeMode: true,
      densityBounds: [-123, 36, -121, 38],
      data: [[-122, 37]],
      getPosition: d => d,
      surface: false,
      surfaceLighting: false,
      weightsTextureSize: 128,
      debounceTimeout: 0
    }),
    mix
  );
  try {
    testRenderDeckLayer(t, 'unlit heatmap', [layer], {layerManager: manager});
    const display = layer.getSubLayers()[0];
    const model = display.state.model;
    const weights = display.props.weightsTexture;
    const extension = display.props.extensions.find(e => e.opts?.mix === mix);
    t.ok(
      model.vs.includes('projectionMix_project(gl_Position'),
      'unlit vertices use the mixed surface'
    );
    t.ok(model.fs.includes('projectionMix_color(fragColor)'), 'unlit pixels obey its horizon');
    for (const time of [200, 550]) {
      mix.advance(time);
      extension.draw.call(display, {}, extension);
      t.equal(
        model.shaderInputs.getUniformValues().projectionMix.curvature,
        mix.cameraUniforms(viewport).curvature,
        'the draw uses the current curvature'
      );
      t.equal(display.props.weightsTexture, weights, 'the display still samples the same density');
    }
  } finally {
    manager.finalize();
  }
  t.end();
});
