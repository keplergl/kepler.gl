// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import sinon from 'sinon';
import Supercluster from 'supercluster';
import {LayerExtension, LayerManager, WebMercatorViewport, _GlobeViewport} from '@deck.gl/core';
import {ScatterplotLayer} from '@deck.gl/layers';
import {device} from '@deck.gl/test-utils';
import {
  DeckGLClusterLayer,
  EnhancedGridLayer,
  EnhancedHexagonLayer
} from '@kepler.gl/deckgl-layers';
import {projectLayer, ProjectionMix} from '../../../src/components/src/map/projection-mix';

import {
  testCreateCases,
  testFormatLayerDataCases,
  testRenderLayerCases,
  preparedDataset,
  dataId,
  testRows,
  pointLayerMeta
} from 'test/helpers/layer-utils';

import {KeplerGlLayers} from '@kepler.gl/layers';
import {INITIAL_MAP_STATE} from '@kepler.gl/reducers';

const {ClusterLayer} = KeplerGlLayers;

const columns = {
  lat: 'lat',
  lng: 'lng'
};

test('#ClusterLayer -> constructor', t => {
  const TEST_CASES = {
    CREATE: [
      {
        props: {
          dataId: 'taro',
          isVisible: true,
          label: 'test cluster layer'
        },
        test: layer => {
          t.ok(layer.config.dataId === 'taro', 'clusterLayer dataId should be correct');
          t.ok(layer.type === 'cluster', 'type should be cluster');
          t.ok(layer.isAggregated === true, 'clusterLayer is aggregated');
          t.ok(layer.config.label === 'test cluster layer', 'label should be correct');
          t.ok(Object.keys(layer.columnPairs).length, 'should have columnPairs');
        }
      }
    ]
  };

  testCreateCases(t, ClusterLayer, TEST_CASES.CREATE);
  t.end();
});

test('#ClusterLayer -> formatLayerData', t => {
  const filteredIndex = [0, 1, 2, 4, 5, 7];

  const TEST_CASES = [
    {
      name: 'Cluster gps point.1',
      layer: {
        type: 'cluster',
        id: 'test_layer_1',
        config: {
          dataId,
          label: 'some geometry file',
          columns,
          color: [1, 2, 3]
        }
      },
      datasets: {
        [dataId]: {
          ...preparedDataset,
          filteredIndex
        }
      },
      assert: result => {
        const {layerData, layer} = result;
        const expectedLayerData = {
          data: [0, 1, 4, 5, 7].map(index => ({
            index
          })),
          _filterData: () => {},
          getColorValue: () => {},
          getElevationValue: () => {},
          getPosition: () => {}
        };

        t.deepEqual(
          Object.keys(layerData).sort(),
          Object.keys(expectedLayerData).sort(),
          'layerData should have 4 keys'
        );
        t.deepEqual(layerData.data, expectedLayerData.data, 'should format correct grid layerData');
        // test getPosition
        t.deepEqual(
          layerData.getPosition(layerData.data[0]),
          [testRows[0][2], testRows[0][1]],
          'getPosition should return correct position'
        );
        // test getColorValue  [1474071095000, 1474071608000]
        // 0: Null - 0
        // 1: 2016-09-17 00:10:56 1474071056000 - 0
        // 4: 2016-09-17 00:14:00 1474071240000 - 1
        // 5: 2016-09-17 00:15:01 1474071301000 - 1
        // 7: 2016-09-17 00:17:05 1474071425000 - 1
        t.equal(
          // getColorValue now counts only filtered points within the bin
          layerData.getColorValue(expectedLayerData.data),
          3,
          'should return filtered point count'
        );
        t.equal(
          // getElevationValue now counts only filtered points within the bin
          layerData.getElevationValue(expectedLayerData.data),
          3,
          'should return filtered point count'
        );
        t.deepEqual(
          layerData.data.map(layerData._filterData),
          [false, false, true, true, true],
          '_filterData should filter data correctly'
        );
        // test layer.meta
        t.deepEqual(layer.meta, pointLayerMeta, 'should format correct grid layer meta');
      }
    },
    {
      name: 'Cluster gps point.2',
      layer: {
        type: 'cluster',
        id: 'test_layer_2',
        config: {
          dataId,
          label: 'some geometry file',
          columns,
          color: [1, 2, 3],
          // color by types(string)
          colorField: {
            type: 'string',
            name: 'types'
          },
          // size by id(integer)
          sizeField: {
            type: 'real',
            name: 'trip_distance'
          }
        }
      },
      datasets: {
        [dataId]: {
          ...preparedDataset,
          filteredIndex
        }
      },
      assert: result => {
        const {layerData} = result;
        const expectedLayerData = {
          data: [0, 1, 4, 5, 7].map(index => ({
            index
          })),
          _filterData: () => {},
          getColorValue: () => {},
          getElevationValue: () => {},
          getPosition: () => {}
        };

        t.deepEqual(
          Object.keys(layerData).sort(),
          Object.keys(expectedLayerData).sort(),
          'layerData should have 4 keys'
        );
        // test getColorValue aggregate by mode
        // 0: driver_analytics_0 - 0
        // 1: null  - 0
        // 4: driver_analytics - 1
        // 5: driver_analytics - 1
        // 7: driver_analytics - 1
        // wrapOrdinalAccessor converts the string mode result to a stable
        // numeric index (required by deck.gl 9's Float32Array aggregation).
        // 'driver_analytics' is the first unique value → index 0.
        t.equal(
          layerData.getColorValue(expectedLayerData.data),
          0,
          'should return filtered mode of (types)'
        );
        t.deepEqual(
          layerData.data.map(layerData._filterData),
          [false, false, true, true, true],
          '_filterData should filter data correctly'
        );
      }
    }
  ];

  testFormatLayerDataCases(t, ClusterLayer, TEST_CASES);
  t.end();
});

test('#ClusterLayer -> renderLayer', t => {
  const filteredIndex = [0, 1, 2, 4, 5, 7];
  const spyLayerCallbacks = sinon.spy();

  // 0 2016-09-17 00:09:55: 1474070995000 - false
  // 1 2016-09-17 00:10:56: 1474071056000 - false
  // 2 2016-09-17 00:11:56: 1474071116000 - true
  // 4 2016-09-17 00:14:00: 1474071240000 - true
  // 5 2016-09-17 00:15:01: 1474071301000 - true
  // 7 2016-09-17 00:17:05: 1474071425000 - true

  // timeFilter [1474071095000, 1474071608000]
  const TEST_CASES = [
    {
      name: 'Cluster gps point.1',
      layer: {
        type: 'cluster',
        id: 'test_layer_1',
        config: {
          dataId,
          label: 'some geometry file',
          columns,
          color: [1, 2, 3],
          visConfig: {
            worldUnitSize: 20,
            colorRange: {
              colors: ['#080808', '#090909', '#070707']
            }
          }
        }
      },
      datasets: {
        [dataId]: {
          ...preparedDataset,
          filteredIndex
        }
      },
      renderArgs: {
        layerCallbacks: {
          onSetLayerDomain: spyLayerCallbacks
        }
      },
      assert: (deckLayers, layer) => {
        t.deepEqual(
          deckLayers.map(l => l.id),
          ['test_layer_1', 'test_layer_1-cluster', 'test_layer_1-label-pointCount-collision'],
          'Should create the cluster layer, bubbles, and count labels'
        );
        const [clusterLayer, scatterplotLayer] = deckLayers;
        const {props} = clusterLayer;
        const scatterplotLayerProp = scatterplotLayer.props;
        t.equal(scatterplotLayerProp.radiusUnits, 'pixels', 'flat circles use screen pixels');
        t.equal(scatterplotLayerProp.radiusScale, 1, 'count scale is not converted to meters');
        const cell = scatterplotLayerProp.data[0];
        const pick = clusterLayer.getPickingInfo({info: {picked: true, index: cell.index}});
        const options = {
          data: {},
          gpuFilter: preparedDataset.gpuFilter,
          layerCallbacks: {},
          visible: true,
          objectHovered: {...pick, layer: clusterLayer}
        };
        const [, flatHover] = layer.renderLayer({...options, mapState: INITIAL_MAP_STATE});
        const [globe, globeHover] = layer.renderLayer({
          ...options,
          mapState: {...INITIAL_MAP_STATE, globe: {enabled: true}}
        });
        t.equal(flatHover.props.radiusUnits, 'pixels', 'flat hover uses the same units');
        t.equal(
          flatHover.props.getRadius(pick.object),
          scatterplotLayerProp.getRadius(cell),
          'flat hover matches the circle radius'
        );
        t.equal(globe.props.radiusUnits, 'meters', 'globe retains meter sizing');
        t.equal(globeHover.props.radiusUnits, 'meters', 'globe hover retains meter sizing');
        t.equal(
          globeHover.props.getRadius(pick.object),
          pick.object.scaledRadiusValue,
          'globe hover uses the legacy picked value'
        );

        const expectedProps = {
          colorRange: [
            [8, 8, 8],
            [9, 9, 9],
            [7, 7, 7]
          ],
          radiusScale: 1,
          radiusRange: layer.config.visConfig.radiusRange,
          clusterRadius: layer.config.visConfig.clusterRadius,
          clusterRadiusInMeters: false,
          colorScaleType: layer.config.colorScale,
          zoom: Math.round(INITIAL_MAP_STATE.zoom),
          width: INITIAL_MAP_STATE.width,
          height: INITIAL_MAP_STATE.height
        };

        Object.keys(expectedProps).forEach(key => {
          t.deepEqual(props[key], expectedProps[key], `should have correct props.${key}`);
        });

        const expectedScatterplotData = [
          {
            points: [
              {
                index: 4
              }
            ],
            position: [-122.136795, 37.456535],
            index: 0,
            filteredPoints: null
          },
          {
            points: [
              {
                index: 5
              }
            ],
            position: [-122.10239, 37.40066],
            index: 1,
            filteredPoints: null
          },
          {
            points: [
              {
                index: 7
              }
            ],
            position: [-122.26108, 37.879066],
            index: 2,
            filteredPoints: null
          }
        ];
        const expectedColorBins = [
          {i: 0, value: 1, counts: 1},
          {i: 1, value: 1, counts: 1},
          {i: 2, value: 1, counts: 1}
        ];

        t.deepEqual(
          scatterplotLayerProp.data,
          expectedScatterplotData,
          'should pass correct data to cluster layer'
        );

        const labelLayer = deckLayers.find(l => l.id === 'test_layer_1-label-pointCount-collision');
        t.equal(
          labelLayer.constructor.layerName,
          'CollisionTextLayer',
          'count labels use collision'
        );
        t.equal(labelLayer.props.collisionEnabled, true, 'collision is on by default');
        t.equal(labelLayer.props.getTextAnchor, 'middle', 'count is centered on the bubble');
        t.equal(labelLayer.props.getAlignmentBaseline, 'center', 'count is centered on the bubble');
        t.equal(
          labelLayer.props.parameters.depthCompare,
          'always',
          'labels draw on top of geometry, like geojson text'
        );
        t.deepEqual(
          labelLayer.props.data.map(d => ({
            position: labelLayer.props.getPosition(d),
            text: labelLayer.props.getText(d)
          })),
          expectedScatterplotData.map(d => ({position: d.position, text: '1'})),
          'each bubble is labeled with its point count'
        );

        const expectedColorDomain = {
          domain: [1, 1, 1],
          aggregatedBins: {
            0: {i: 0, value: 1, counts: 1},
            1: {i: 1, value: 1, counts: 1},
            2: {i: 2, value: 1, counts: 1}
          }
        };
        t.deepEqual(
          spyLayerCallbacks.args[0][0],
          expectedColorDomain,
          'should call onSetLayerDomain with correct domain'
        );

        // fillColor
        t.deepEqual(
          clusterLayer.state.aggregatorState.dimensions.fillColor.sortedBins.sortedBins,
          expectedColorBins,
          'should create correct color bins sortedBins'
        );
        t.deepEqual(
          clusterLayer.state.aggregatorState.dimensions.fillColor.valueDomain,
          [1, 1, 1],
          'should create correct radius valueDomain based on filteredPoints'
        );

        // radius
        t.deepEqual(
          clusterLayer.state.aggregatorState.dimensions.radius.valueDomain,
          [0, 1],
          'should create correct radius valueDomain based on filteredPoints'
        );
      }
    }
  ];

  testRenderLayerCases(t, ClusterLayer, TEST_CASES);
  t.end();
});

test('#ClusterLayer -> minClusterSize hides small clusters', t => {
  // zoom 8 merges rows 4 and 5 into one cluster and leaves row 7 on its own
  const renderArgs = {
    mapState: {...INITIAL_MAP_STATE, zoom: 8},
    layerCallbacks: {onSetLayerDomain: () => {}}
  };
  const datasets = {
    [dataId]: {
      ...preparedDataset,
      filteredIndex: [0, 1, 2, 4, 5, 7]
    }
  };
  const clusterConfig = minClusterSize => ({
    type: 'cluster',
    id: `test_cutoff_${minClusterSize}`,
    config: {
      dataId,
      label: 'cluster cutoff',
      columns,
      color: [1, 2, 3],
      visConfig: {
        minClusterSize,
        colorRange: {
          colors: ['#080808', '#090909', '#070707']
        }
      }
    }
  });
  const clusterCounts = deckLayers => {
    const scatterplot = deckLayers.find(l => l.id.endsWith('-cluster'));
    return scatterplot.props.data.map(d => d.points.length);
  };

  testRenderLayerCases(t, ClusterLayer, [
    {
      name: 'cluster without a cutoff',
      layer: clusterConfig(1),
      datasets,
      renderArgs,
      assert: deckLayers => {
        t.deepEqual(
          clusterCounts(deckLayers).sort(),
          [1, 2],
          'the default keeps the single point cluster'
        );
      }
    },
    {
      name: 'cluster with a cutoff of 2',
      layer: clusterConfig(2),
      datasets,
      renderArgs,
      assert: deckLayers => {
        const clusterLayer = deckLayers[0];
        t.equal(clusterLayer.props.minPointCount, 2, 'should pass the cutoff to the deck layer');

        const scatterplot = deckLayers.find(l => l.id.endsWith('-cluster'));
        t.deepEqual(
          scatterplot.props.data.map(d => ({count: d.points.length, index: d.index})),
          [{count: 2, index: 0}],
          'should drop the single point cluster and reindex the rest'
        );

        const labelLayer = deckLayers.find(l => l.id.includes('-label-'));
        t.deepEqual(
          labelLayer.props.data.map(labelLayer.props.getText),
          ['2'],
          'only the remaining cluster is labeled'
        );
      }
    },
    {
      name: 'cluster with a cutoff above every cluster',
      layer: clusterConfig(10),
      datasets,
      renderArgs,
      assert: deckLayers => {
        t.deepEqual(clusterCounts(deckLayers), [], 'should render nothing instead of failing');
      }
    }
  ]);
  t.end();
});

test('#ClusterLayer -> count labels follow the text label field', t => {
  testRenderLayerCases(t, ClusterLayer, [
    {
      name: 'cluster without a count label',
      layer: {
        type: 'cluster',
        id: 'test_layer_nolabel',
        config: {
          dataId,
          label: 'no labels',
          columns,
          color: [1, 2, 3],
          textLabel: [
            {
              field: null,
              collisionEnabled: true
            }
          ],
          visConfig: {
            colorRange: {
              colors: ['#080808', '#090909', '#070707']
            }
          }
        }
      },
      datasets: {
        [dataId]: {
          ...preparedDataset,
          filteredIndex: [0, 1, 2, 4, 5, 7]
        }
      },
      assert: deckLayers => {
        t.deepEqual(
          deckLayers.map(l => l.id),
          ['test_layer_nolabel', 'test_layer_nolabel-cluster'],
          'clearing the label field removes the count text'
        );
      }
    }
  ]);
  t.end();
});

test('#ClusterLayer -> membership survives cached zooms and filtered rebuilds', t => {
  const points = Object.freeze(
    Array.from({length: 24}, (_, index) =>
      Object.freeze({index, value: index + 1, position: [index < 12 ? 0 : 0.0002, 0]})
    )
  );
  const viewport = new WebMercatorViewport({
    longitude: 0,
    latitude: 0,
    zoom: 0,
    width: 2048,
    height: 2048
  });
  const manager = new LayerManager(device, {viewport});
  const load = sinon.spy(Supercluster.prototype, 'load');
  let labels = [];
  let layer = new DeckGLClusterLayer({
    id: 'cluster-membership-updates',
    data: points,
    getPosition: point => point.position,
    getColorValue: members => members.reduce((sum, point) => sum + point.value, 0),
    colorRange: [
      [0, 0, 0],
      [255, 255, 255]
    ],
    clusterRadius: 40,
    zoom: 20,
    width: 2048,
    height: 2048,
    renderCountLabels: data => {
      labels = data;
      return [];
    }
  });
  const update = (patch, expected, rebuilds) => {
    const before = load.callCount;
    layer = layer.clone(patch);
    manager.setLayers([layer]);
    const cells = layer.state.aggregatorState.layerData.data;
    t.equal(load.callCount - before, rebuilds, 'only changed inputs build a cluster index');
    t.deepEqual(
      cells.flatMap(cell => cell.points).sort((a, b) => a.index - b.index),
      expected,
      'membership contains exactly the retained source rows'
    );
    t.equal(
      labels.reduce((sum, label) => sum + label.count, 0),
      expected.length,
      'labels count members'
    );
    cells.forEach(cell => {
      const picked = layer.getPickingInfo({info: {picked: true, index: cell.index}}).object;
      t.deepEqual(picked.points, cell.points, 'picking returns the ordered cluster members');
      t.equal(picked.radiusValue, cell.points.length, 'radius uses the member count');
      t.equal(
        picked.colorValue,
        cell.points.reduce((sum, point) => sum + point.value, 0),
        'color aggregates the same members'
      );
    });
  };
  try {
    update({}, points, 1);
    update({zoom: 4}, points, 0);
    update(
      {filterData: point => point.index % 2 === 0, updateTriggers: {filterData: 1}},
      points.filter(point => point.index % 2 === 0),
      1
    );
    update({filterData: () => false, updateTriggers: {filterData: 2}}, [], 1);
    update({filterData: null, updateTriggers: {filterData: 3}}, points, 1);
    update({clusterRadius: 60}, points, 1);
    update({clusterRadius: 40}, points, 0);
    update({zoom: 20}, points, 0);
    update({data: points.slice(0, 8)}, points.slice(0, 8), 1);
  } finally {
    load.restore();
    manager.finalize();
  }
  t.end();
});

test('#ClusterLayer -> fixed-zoom pans refresh visible points without rebuilding the index', t => {
  const points = [{position: [0, 0]}, {position: [60, 0]}, {position: [60, 40]}];
  const view = {longitude: 0, latitude: 0, zoom: 6, width: 256, height: 256};
  const manager = new LayerManager(device, {viewport: new WebMercatorViewport(view)});
  const load = sinon.spy(Supercluster.prototype, 'load');
  const query = sinon.spy(Supercluster.prototype, 'getClusters');
  let layer = new DeckGLClusterLayer({
    id: 'cluster-pan',
    data: points,
    getPosition: point => point.position,
    colorRange: [
      [0, 0, 0],
      [255, 255, 255]
    ],
    zoom: view.zoom,
    width: view.width,
    height: view.height
  });
  const members = () => layer.state.aggregatorState.layerData.data.flatMap(cell => cell.points);
  const move = patch => {
    Object.assign(view, patch);
    const viewport = new WebMercatorViewport(view);
    manager.activateViewport(viewport);
    layer.activateViewport(viewport);
    manager.updateLayers();
  };
  try {
    manager.setLayers([layer]);
    t.deepEqual(members(), [points[0]], 'initial viewport contains the first point');
    move({longitude: 60});
    t.deepEqual(members(), [points[1]], 'longitude pan exposes the second point at the same zoom');
    move({latitude: 40});
    t.deepEqual(members(), [points[2]], 'latitude pan exposes the third point at the same zoom');
    const before = query.callCount;
    move({});
    layer = layer.clone({opacity: 0.5});
    manager.setLayers([layer]);
    t.equal(query.callCount, before, 'unchanged viewport and style-only updates reuse clusters');
    for (const patch of [{width: 512}, {height: 512}, {zoom: 7}, {bearing: 35}, {pitch: 30}]) {
      const previousQueries = query.callCount;
      move(patch);
      t.ok(query.callCount > previousQueries, 'a changed viewport refreshes the query');
      t.deepEqual(members(), [points[2]], 'the point at the viewport center remains visible');
    }
    t.equal(load.callCount, 1, 'viewport changes reuse the existing Supercluster index');
  } finally {
    load.restore();
    query.restore();
    manager.finalize();
  }
  t.end();
});

test('#ClusterLayer -> meter mode passes the selected radius to deck.gl', t => {
  testRenderLayerCases(t, ClusterLayer, [
    {
      name: 'meter radius',
      layer: {
        type: 'cluster',
        id: 'cluster-meter-props',
        config: {
          dataId,
          columns,
          visConfig: {clusterRadius: 75, clusterRadiusMeters: 250, clusterRadiusInMeters: true}
        }
      },
      datasets: {[dataId]: preparedDataset},
      assert: deckLayers => {
        t.equal(
          deckLayers[0].props.clusterRadius,
          250,
          'uses meters instead of the retained pixel radius'
        );
        t.equal(deckLayers[0].props.clusterRadiusInMeters, true, 'enables meter grouping');
      }
    }
  ]);
  t.end();
});

test('#ClusterLayer -> meter groups survive camera changes, filter updates and unit switches', t => {
  const degrees = meters => ((meters / 6371008.8) * 180) / Math.PI;
  const points = [
    {index: 0, position: [0, 0]},
    {index: 1, position: [degrees(80), 0]}
  ];
  const view = {longitude: degrees(40), latitude: 0, zoom: 18, width: 1024, height: 1024};
  const manager = new LayerManager(device, {viewport: new WebMercatorViewport(view)});
  const load = sinon.spy(Supercluster.prototype, 'load');
  let labels = [];
  let layer = new DeckGLClusterLayer({
    id: 'meter-updates',
    data: points,
    getPosition: point => point.position,
    colorRange: [
      [0, 0, 0],
      [255, 255, 255]
    ],
    onError: error => {
      throw error;
    },
    clusterRadius: 100,
    clusterRadiusInMeters: true,
    zoom: view.zoom,
    width: view.width,
    height: view.height,
    renderCountLabels: data => {
      labels = data;
      return [];
    }
  });
  const update = patch => {
    layer = layer.clone(patch);
    manager.setLayers([layer]);
  };
  const counts = () => layer.state.aggregatorState.layerData.data.map(cell => cell.points.length);
  const move = patch => {
    Object.assign(view, patch);
    update({zoom: view.zoom});
    const viewport = new WebMercatorViewport(view);
    manager.activateViewport(viewport);
    layer.activateViewport(viewport);
    manager.updateLayers();
  };
  try {
    update({});
    t.deepEqual(counts(), [2], 'groups nearby points in meters');
    const picked = layer.getPickingInfo({info: {picked: true, index: 0}}).object;
    t.deepEqual(picked.points, points, 'picking returns source members');
    t.equal(picked.colorValue, 2, 'color aggregates the same members');
    t.equal(picked.radiusValue, 2, 'bubble radius counts members');
    t.deepEqual(
      labels.map(label => label.count),
      [2],
      'label counts the group'
    );
    move({zoom: 22});
    t.deepEqual(counts(), [2], 'does not split beyond Supercluster max zoom');
    move({longitude: 1});
    t.deepEqual(counts(), [], 'panning updates visible groups');
    move({longitude: degrees(40), zoom: 18});
    t.deepEqual(counts(), [2], 'panning back restores the same group');
    t.equal(load.callCount, 1, 'camera changes reuse the meter index');
    update({clusterRadiusInMeters: false});
    t.deepEqual(counts(), [1, 1], 'unit toggle reclusters even when the number is unchanged');
    update({clusterRadiusInMeters: true});
    t.deepEqual(counts(), [2], 'switching back restores meter groups');
    update({filterData: point => point.index === 0, updateTriggers: {filterData: 1}});
    t.deepEqual(counts(), [1], 'filter changes rebuild membership');
    t.deepEqual(
      labels.map(label => label.count),
      [1],
      'labels follow filtering'
    );
    update({filterData: () => false, updateTriggers: {filterData: 2}});
    t.deepEqual(counts(), [], 'empty filtered input renders nothing');
    t.deepEqual(labels, [], 'empty filtered input has no labels');
  } finally {
    load.restore();
    manager.finalize();
  }
  t.end();
});

test('#Aggregation layers -> bins and their counts follow the same projection', t => {
  const flat = {
    ...INITIAL_MAP_STATE,
    longitude: -122,
    latitude: 37,
    zoom: 5,
    width: 800,
    height: 600
  };
  const globe = {...flat, globe: {...flat.globe, enabled: true}};
  const mix = new ProjectionMix(flat, globe, 0, false);
  const view = new _GlobeViewport(mix.globeCamera);
  const customExtension = new LayerExtension();
  for (const LayerClass of [EnhancedGridLayer, EnhancedHexagonLayer, DeckGLClusterLayer]) {
    const manager = new LayerManager(device, {viewport: view});
    const source = new LayerClass({
      id: 'test-bins',
      wrapLongitude: true,
      ...(LayerClass === DeckGLClusterLayer
        ? {extensions: [customExtension]}
        : {_subLayerProps: {cells: {extensions: [customExtension]}}}),
      colorRange: [
        [0, 0, 0],
        [255, 255, 255]
      ],
      data: [{position: [-122, 37]}, {position: [-122, 37]}],
      getPosition: d => d.position,
      zoom: flat.zoom,
      width: flat.width,
      height: flat.height,
      renderCountLabels: data => [
        new ScatterplotLayer({id: 'counts', data, getPosition: d => d.position})
      ],
      onError: error => {
        throw error;
      }
    });
    try {
      manager.setLayers([source]);
      const aggregator = source.state.aggregator ?? source.state.cpuAggregator;
      for (const projection of [mix, null]) {
        const root = projectLayer(source, projection);
        manager.setLayers([root]);
        manager.updateLayers();
        const [cells, counts] = root.getSubLayers();
        t.notOk(
          cells.props.extensions.includes(customExtension),
          'preserves native cell extensions'
        );
        if (LayerClass === DeckGLClusterLayer) {
          t.equal(cells.props.wrapLongitude, false, 'preserves native cluster circle wrapping');
        }
        t.equal(
          root.state.aggregator ?? root.state.cpuAggregator,
          aggregator,
          'retains the aggregator'
        );
        t.deepEqual(
          counts.props.data.map(d => d.count),
          [2],
          'retains both source rows in one bin'
        );
        if (projection) {
          const extension = counts.props.extensions.find(e => e.opts?.mix === projection);
          const uniforms = sinon.stub();
          const renderLabel = {context: {viewport: view, device}, setShaderModuleProps: uniforms};
          extension.draw.call(
            renderLabel,
            {shaderModuleProps: {collision: {drawToCollisionMap: true}}},
            extension
          );
          t.ok(
            uniforms.lastCall.args[0].projectionMix.activeMix < 0,
            'count overlap uses the native globe anchors'
          );
          extension.draw.call(renderLabel, {}, extension);
          t.equal(
            uniforms.lastCall.args[0].projectionMix.activeMix,
            1,
            'visible counts use the moving surface'
          );
        }
        for (const sublayer of [cells, counts]) {
          t.equal(
            sublayer.props.extensions.some(e => e.opts?.mix === mix),
            Boolean(projection),
            `${sublayer.id} follows the active projection`
          );
        }
      }
    } finally {
      manager.finalize();
    }
  }
  t.end();
});
