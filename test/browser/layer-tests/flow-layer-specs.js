// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import {
  LayerManager,
  WebMercatorViewport,
  _GlobeViewport as GlobeViewport,
  _PickLayersPass as PickLayersPass
} from '@deck.gl/core';
import {device} from '@deck.gl/test-utils';

import {testCreateCases, dataId, preparedDataset} from 'test/helpers/layer-utils';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {GLOBE_SUPPORTED_LAYERS} from '@kepler.gl/constants';
import {copyTableAndUpdate} from '@kepler.gl/table';
import {VisStateActions} from '@kepler.gl/actions';
import {INITIAL_VIS_STATE, visStateReducer as reducer} from '@kepler.gl/reducers';
import {processCsvData} from '@kepler.gl/processors';
import {createNewDataEntryMock} from 'test/helpers/table-utils';

const {FlowLayer} = KeplerGlLayers;

test('#FlowLayer -> constructor', t => {
  const TEST_CASES = {
    CREATE: [
      {
        props: {
          dataId: 'smoothie',
          isVisible: true,
          label: 'test flow layer'
        },
        test: layer => {
          t.ok(layer.config.dataId === 'smoothie', 'FlowLayer dataId should be correct');
          t.ok(layer.type === 'flow', 'type should be flow');
          t.ok(layer.isAggregated === true, 'FlowLayer is aggregated');
          t.ok(layer.config.label === 'test flow layer', 'label should be correct');
          t.ok(Object.keys(layer.columnPairs).length, 'should have columnPairs');
        }
      }
    ]
  };

  testCreateCases(t, FlowLayer, TEST_CASES.CREATE);
  t.end();
});

test('#FlowLayer -> constructor defaults', t => {
  const layer = new FlowLayer({dataId: 'test'});

  t.deepEqual(
    layer.supportedColumnModes.map(m => m.key),
    ['LAT_LNG', 'H3'],
    'should support LAT_LNG and H3 column modes'
  );
  t.equal(GLOBE_SUPPORTED_LAYERS.flow, true, 'flow layers support globe mode');

  t.deepEqual(
    Object.keys(layer.visConfigSettings),
    [
      'colorRange',
      'opacity',
      'flowLinesRenderingMode',
      'flowAdaptiveScalesEnabled',
      'flowFadeEnabled',
      'flowFadeAmount',
      'maxTopFlowsDisplayNum',
      'flowLocationTotalsEnabled',
      'flowClusteringEnabled',
      'flowLineThicknessScale',
      'flowLineCurviness',
      'darkBaseMapEnabled'
    ],
    'should provide the correct visConfigSettings properties'
  );

  const {visConfig} = layer.config;
  t.equal(visConfig.opacity, 1.0, 'default opacity should be 1.0');
  t.equal(
    visConfig.flowLinesRenderingMode,
    'straight',
    'rendering mode should default to straight'
  );
  t.equal(visConfig.flowAdaptiveScalesEnabled, true, 'adaptive scales should be on by default');
  t.equal(visConfig.flowFadeEnabled, true, 'fade should be on by default');
  t.equal(visConfig.flowFadeAmount, 50, 'fade amount should default to 50');
  t.equal(visConfig.maxTopFlowsDisplayNum, 5000, 'max top flows should default to 5000');
  t.equal(visConfig.flowLocationTotalsEnabled, true, 'location totals should be on by default');
  t.equal(visConfig.flowClusteringEnabled, true, 'clustering should be on by default');
  t.equal(visConfig.flowLineThicknessScale, 1, 'line thickness scale should default to 1');
  t.equal(visConfig.flowLineCurviness, 1, 'line curviness should default to 1');

  t.end();
});

test('#FlowLayer -> findDefaultLayerProps', t => {
  const result = FlowLayer.findDefaultLayerProps();
  t.deepEqual(result, {props: []}, 'should return empty props (no auto-detection)');
  t.end();
});

test('#FlowLayer -> updateLayerMeta', t => {
  const columns = {
    lat0: {value: 'lat', fieldIdx: 1},
    lng0: {value: 'lng', fieldIdx: 2},
    lat1: {value: 'lat_1', fieldIdx: 3},
    lng1: {value: 'lng_1', fieldIdx: 4}
  };

  const layer = new FlowLayer({
    dataId,
    label: 'test flow'
  });

  layer.updateLayerConfig({
    columns,
    columnMode: 'LAT_LNG'
  });

  const filteredIndex = [0, 1, 3, 4, 5, 7, 8];
  const dataset = copyTableAndUpdate(preparedDataset, {filteredIndex});

  t.doesNotThrow(() => {
    layer.updateLayerMeta(dataset);
  }, 'updateLayerMeta should not throw');

  const {meta} = layer;
  t.ok(meta.bounds, 'should have bounds');
  t.equal(meta.bounds.length, 4, 'bounds should have 4 values');
  t.ok(Array.isArray(meta.locations), 'should have locations array');
  t.ok(meta.locations.length > 0, 'should have extracted unique locations');
  t.ok(Array.isArray(meta.clusterLevels), 'should have clusterLevels array');
  t.ok(meta.clusterLevels.length > 0, 'should have at least one cluster level');

  meta.locations.forEach(loc => {
    t.ok(typeof loc.id === 'number', 'location id should be a number');
    t.ok(typeof loc.lat === 'number', 'location lat should be a number');
    t.ok(typeof loc.lon === 'number', 'location lon should be a number');
    t.ok(typeof loc.name === 'string', 'location name should be a string');
  });

  t.end();
});

test('#FlowLayer -> formatLayerData', t => {
  const columns = {
    lat0: {value: 'lat', fieldIdx: 1},
    lng0: {value: 'lng', fieldIdx: 2},
    lat1: {value: 'lat_1', fieldIdx: 3},
    lng1: {value: 'lng_1', fieldIdx: 4}
  };

  const layer = new FlowLayer({
    dataId,
    label: 'test flow format'
  });

  layer.updateLayerConfig({
    columns,
    columnMode: 'LAT_LNG'
  });

  const filteredIndex = [0, 1, 3, 4, 5, 7, 8];
  const dataset = copyTableAndUpdate(preparedDataset, {filteredIndex});

  layer.updateLayerMeta(dataset);
  layer.updateLayerDomain({[dataId]: dataset});

  let result;
  t.doesNotThrow(() => {
    result = layer.formatLayerData({[dataId]: dataset}, {});
  }, 'formatLayerData should not throw');

  t.ok(result, 'should return format result');
  t.ok(result.layerData, 'should have layerData');
  t.ok(Array.isArray(result.layerData.locations), 'layerData should have locations');
  t.ok(Array.isArray(result.layerData.flows), 'layerData should have flows');
  t.ok(Array.isArray(result.layerData.clusterLevels), 'layerData should have clusterLevels');

  t.ok(result.layerData.flows.length > 0, 'should have at least one flow');
  t.ok(result.layerData.locations.length > 0, 'should have at least one location');

  result.layerData.flows.forEach(flow => {
    t.ok(typeof flow.index === 'number', 'flow should have numeric index');
    t.ok(typeof flow.sourceId === 'number', 'flow should have numeric sourceId');
    t.ok(typeof flow.targetId === 'number', 'flow should have numeric targetId');
    t.ok(typeof flow.count === 'number', 'flow should have numeric count');
    t.equal(flow.count, 1, 'count should default to 1 when no count column');
  });

  t.end();
});

test('#FlowLayer -> styling preserves filters and invalidates changed data', async t => {
  const datasets = await createNewDataEntryMock({
    info: {id: dataId},
    data: processCsvData('lat,lng,lat_1,lng_1,value\n1,2,3,4,0\n2,3,4,5,10\n3,4,5,6,20')
  });
  const layer = new FlowLayer({dataId});
  layer.updateLayerConfig({
    columns: {
      lat0: {value: 'lat', fieldIdx: 0},
      lng0: {value: 'lng', fieldIdx: 1},
      lat1: {value: 'lat_1', fieldIdx: 2},
      lng1: {value: 'lng_1', fieldIdx: 3},
      count: {value: 'value', fieldIdx: 4}
    }
  });
  let state = {
    ...INITIAL_VIS_STATE,
    datasets,
    layers: [layer],
    layerData: [layer.formatLayerData(datasets, {})],
    layerOrder: [layer.id]
  };
  const setRange = value => {
    state = reducer(state, VisStateActions.setFilter(0, 'value', value));
  };
  const checkStyles = (expected, message) => {
    const previousFlows = state.layerData[0].layerData.flows;
    t.deepEqual(
      previousFlows.map(d => d.index),
      expected,
      message
    );
    [
      {flowLineThicknessScale: 2},
      {flowLinesRenderingMode: 'curved'},
      {flowLineThicknessScale: 1},
      {flowLinesRenderingMode: 'straight'}
    ].forEach(style => {
      state = reducer(state, VisStateActions.layerVisConfigChange(state.layers[0], style));
      t.equal(state.layerData[0].layerData.flows, previousFlows, 'styling retains the flow array');
      t.deepEqual(
        state.layerData[0].layerData.flows.map(d => d.index),
        expected,
        message
      );
    });
  };
  const addFilter = () => {
    state = reducer(state, VisStateActions.addFilter(dataId));
    state = reducer(state, VisStateActions.setFilter(0, 'name', 'value'));
    setRange([5, 15]);
  };
  addFilter();
  t.equal(state.filters[0].gpu, true, 'exercises GPU-configured filtering on the CPU Flow layer');
  checkStyles([1], 'range [5,15] retains only the middle flow');
  t.deepEqual(state.filters[0].value, [5, 15], 'styling keeps the active selection');

  setRange([15, 20]);
  checkStyles([2], 'a changed range selects the last flow');
  setRange([11, 15]);
  checkStyles([], 'an empty filter result stays empty');
  state = reducer(state, VisStateActions.removeFilter(0));
  checkStyles([0, 1, 2], 'removing the filter restores all flows');
  addFilter();
  checkStyles([1], 'reapplying the same filter does not reuse unfiltered flows');

  state = reducer(state, VisStateActions.setFilter(0, 'gpu', false));
  checkStyles([1], 'CPU filtering preserves the middle flow');
  setRange([15, 20]);
  checkStyles([2], 'CPU filter changes refresh flows');
  state = reducer(state, VisStateActions.setFilter(0, 'gpu', true));
  setRange([5, 15]);
  checkStyles([1], 'switching back to GPU filtering refreshes flows');

  state = reducer(
    state,
    VisStateActions.addToDataset(dataId, [
      [4, 5, 6, 7, 12],
      [5, 6, 7, 8, 30]
    ])
  );
  checkStyles([1, 3], 'data refresh includes only the matching new flow');
  const rebuilt = state.layers[0].formatLayerData(state.datasets, {});
  t.deepEqual(
    rebuilt.layerData.flows.map(d => d.index),
    [1, 3],
    'missing old data is filtered anew'
  );
  t.end();
});

test('#FlowLayer -> reducer filters at the domain minimum', async t => {
  for (const minimum of [0, 100, -20]) {
    const data = processCsvData(
      `lat,lng,lat_1,lng_1,value,other\n1,2,3,4,${minimum + 20},0\n2,3,4,5,${minimum},0\n3,4,5,6,${
        minimum + 10
      },10`
    );
    const originalRows = data.rows.map(row => row.slice());
    const datasets = await createNewDataEntryMock({info: {id: dataId}, data});
    const layer = new FlowLayer({dataId});
    layer.updateLayerConfig({
      columns: {
        lat0: {value: 'lat', fieldIdx: 0},
        lng0: {value: 'lng', fieldIdx: 1},
        lat1: {value: 'lat_1', fieldIdx: 2},
        lng1: {value: 'lng_1', fieldIdx: 3},
        count: {value: 'value', fieldIdx: 4}
      }
    });
    const initialData = layer.formatLayerData(datasets, {});
    const originalFlows = initialData.layerData.flows.map(flow => ({...flow}));
    let state = {
      ...INITIAL_VIS_STATE,
      datasets,
      layers: [layer],
      layerData: [initialData],
      layerOrder: [layer.id]
    };
    const apply = action => {
      state = reducer(state, action);
    };
    const check = (indexes, message) => {
      t.deepEqual(
        state.layerData[0].layerData.flows,
        indexes.map(index => originalFlows[index]),
        `${minimum}: ${message} preserves source indexes, locations and magnitudes`
      );
    };

    check([0, 1, 2], 'no filter');
    apply(VisStateActions.addFilter(dataId));
    apply(VisStateActions.setFilter(0, 'name', 'value'));
    apply(VisStateActions.setFilter(0, 'value', [minimum, minimum]));
    t.equal(state.filters[0].gpu, true, 'exercises a GPU-configured numeric filter');
    t.deepEqual(
      state.datasets[dataId].gpuFilter.filterRange,
      [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      'the active minimum-only range normalizes to zero in every channel'
    );
    t.deepEqual(
      state.datasets[dataId].filteredIndex,
      [0, 1, 2],
      'the GPU filter leaves the CPU indexes unchanged'
    );
    check([1], 'minimum-only filter');
    const minimumFlows = state.layerData[0].layerData.flows;
    apply(VisStateActions.layerVisConfigChange(state.layers[0], {flowLineThicknessScale: 2}));
    check([1], 'styling retains the minimum-only filter');
    t.equal(state.layerData[0].layerData.flows, minimumFlows, 'styling reuses filtered flows');

    apply(VisStateActions.setFilter(0, 'value', [minimum + 10, minimum + 20]));
    check([0, 2], 'ordinary range');
    apply(VisStateActions.addFilter(dataId));
    apply(VisStateActions.setFilter(1, 'name', 'other'));
    apply(VisStateActions.setFilter(1, 'value', [0, 0]));
    check([0], 'multiple channels intersect');
    apply(VisStateActions.setFilter(0, 'value', [minimum, minimum]));
    check([1], 'multiple active zero ranges');

    apply(VisStateActions.setFilter(1, 'gpu', false));
    apply(VisStateActions.setFilter(1, 'value', [10, 10]));
    t.deepEqual(state.datasets[dataId].filteredIndex, [2], 'CPU filtering retains source indexes');
    check([], 'CPU and GPU filters can produce no flows');
    apply(VisStateActions.setFilter(0, 'value', [minimum + 10, minimum + 20]));
    check([2], 'GPU filtering respects the CPU-filtered indexes');
    apply(VisStateActions.removeFilter(1));
    check([0, 2], 'removing the CPU filter restores matching GPU rows in order');
    apply(VisStateActions.removeFilter(0));
    check([0, 1, 2], 'clearing filters restores all flows');

    const emptyDataset = copyTableAndUpdate(state.datasets[dataId], {filteredIndex: []});
    t.deepEqual(
      state.layers[0].formatLayerData({[dataId]: emptyDataset}, state.layerData[0]).layerData.flows,
      [],
      'empty CPU input yields no flows'
    );
    t.deepEqual(data.rows, originalRows, 'filtering leaves source rows unchanged');
    t.deepEqual(
      initialData.data,
      originalFlows,
      'filtering leaves the original flow data unchanged'
    );
  }
  t.end();
});

test('#FlowLayer -> getHoverData location', t => {
  const layer = new FlowLayer({
    dataId,
    label: 'test flow hover'
  });

  const locationHoverObject = {
    type: 'location',
    location: {name: 'San Francisco'},
    totals: {incomingCount: 100, outgoingCount: 200, internalCount: 10}
  };

  const result = layer.getHoverData(locationHoverObject);
  t.ok(result, 'should return hover data for location');
  t.equal(result.fieldValues.length, 4, 'should have 4 field values for location');
  t.equal(
    result.fieldValues[0].labelMessage,
    'flow.tooltip.location.name',
    'should have name label'
  );
  t.equal(result.fieldValues[0].value, 'San Francisco', 'name value should be correct');
  t.equal(
    result.fieldValues[1].labelMessage,
    'flow.tooltip.location.incomingCount',
    'should have incoming count label'
  );
  t.equal(
    result.fieldValues[2].labelMessage,
    'flow.tooltip.location.outgoingCount',
    'should have outgoing count label'
  );
  t.equal(
    result.fieldValues[3].labelMessage,
    'flow.tooltip.location.internalCount',
    'should have internal count label'
  );

  t.end();
});

test('#FlowLayer -> getHoverData flow', t => {
  const layer = new FlowLayer({
    dataId,
    label: 'test flow hover'
  });

  const flowHoverObject = {
    type: 'flow',
    origin: {name: 'San Francisco'},
    dest: {name: 'Los Angeles'},
    count: 1234.567
  };

  const result = layer.getHoverData(flowHoverObject);
  t.ok(result, 'should return hover data for flow');
  t.equal(result.fieldValues.length, 3, 'should have 3 field values for flow');
  t.equal(
    result.fieldValues[0].labelMessage,
    'flow.tooltip.flow.sourceName',
    'should have source name label'
  );
  t.equal(result.fieldValues[0].value, 'San Francisco', 'source name value should be correct');
  t.equal(
    result.fieldValues[1].labelMessage,
    'flow.tooltip.flow.targetName',
    'should have target name label'
  );
  t.equal(result.fieldValues[1].value, 'Los Angeles', 'target name value should be correct');
  t.equal(result.fieldValues[2].labelMessage, 'flow.tooltip.flow.count', 'should have count label');
  t.equal(result.fieldValues[2].value, '1,234.567', 'preserves fractional flow counts');

  t.end();
});

test('#FlowLayer -> getHoverData unknown type', t => {
  const layer = new FlowLayer({
    dataId,
    label: 'test flow hover'
  });

  const result = layer.getHoverData({type: 'unknown'});
  t.equal(result, null, 'should return null for unknown picking type');

  const resultNull = layer.getHoverData(null);
  t.equal(resultNull, null, 'should return null for null input');

  t.end();
});

test('#FlowLayer -> renderLayer returns empty when no data', t => {
  const layer = new FlowLayer({
    dataId,
    label: 'test flow render'
  });

  const result = layer.renderLayer({
    data: {layerData: null},
    gpuFilter: {},
    objectHovered: null,
    mapState: {},
    layerCallbacks: {onLayerHover: () => {}},
    idx: 0,
    visible: true
  });

  t.ok(Array.isArray(result), 'should return an array');
  t.equal(result.length, 0, 'should return empty array when no layerData');

  t.end();
});

function flowRenderOpts(layer, filteredIndex) {
  layer.updateLayerConfig({
    columns: {
      lat0: {value: 'lat', fieldIdx: 1},
      lng0: {value: 'lng', fieldIdx: 2},
      lat1: {value: 'lat_1', fieldIdx: 3},
      lng1: {value: 'lng_1', fieldIdx: 4}
    },
    columnMode: 'LAT_LNG'
  });
  const dataset = copyTableAndUpdate(preparedDataset, {filteredIndex});
  layer.updateLayerMeta(dataset);
  layer.updateLayerDomain({[dataId]: dataset});
  return {
    data: layer.formatLayerData({[dataId]: dataset}, {}),
    gpuFilter: {},
    objectHovered: null,
    mapState: {},
    layerCallbacks: {onLayerHover: () => {}},
    idx: 0,
    visible: true
  };
}

test('#FlowLayer -> renderLayer when a new layer replaces the old one', t => {
  // Replacing a dataset builds a new layer with the same id, and deck matches
  // the new FlowmapLayer to the old one by that id. FlowmapLayer takes up the
  // new data provider only when `data` changes, so the new layer must not hand
  // deck a value the old one already did, or the old flows stay on the map.
  const before = new FlowLayer({id: 'flows', dataId, label: 'before refresh'});
  const after = new FlowLayer({id: 'flows', dataId, label: 'after refresh'});

  const [oldDeckLayer] = before.renderLayer(flowRenderOpts(before, [0, 1, 3]));
  const [newDeckLayer] = after.renderLayer(flowRenderOpts(after, [0, 1, 3, 4, 5]));

  t.equal(newDeckLayer.id, oldDeckLayer.id, 'both deck layers should share the id deck matches by');
  t.notEqual(
    newDeckLayer.props.data,
    oldDeckLayer.props.data,
    'the new layer should pass a data value the old one never passed'
  );

  t.end();
});

test('#FlowLayer -> renderLayer keeps its data value while the flows are unchanged', t => {
  // Each frame of an animation renders again with the same layer data; a new
  // value every time would make FlowmapLayer rebuild its data on every frame.
  const layer = new FlowLayer({id: 'flows', dataId, label: 'stable'});
  const opts = flowRenderOpts(layer, [0, 1, 3]);

  const [first] = layer.renderLayer(opts);
  const [second] = layer.renderLayer(opts);

  t.equal(second.props.data, first.props.data, 'the data value should not move without new flows');

  t.end();
});

test('#FlowLayer -> picking and globe rendering survive filtered data changes', async t => {
  const layer = new FlowLayer({id: 'flow-picking', dataId});
  const locations = [
    {id: 0, lon: -35, lat: -20, name: 'A'},
    {id: 1, lon: 35, lat: -20, name: 'B'},
    {id: 2, lon: 0, lat: 35, name: 'C'}
  ];
  const flows = [
    {index: 0, sourceId: 0, targetId: 1, count: 10},
    {index: 1, sourceId: 1, targetId: 2, count: 20},
    {index: 2, sourceId: 2, targetId: 0, count: 30}
  ];
  const locationFixtures = [
    {longitude: 0, locations},
    {
      longitude: 180,
      locations: locations.map(location => ({
        ...location,
        lon: location.lon > 0 ? location.lon - 180 : location.lon + 180
      }))
    }
  ];
  const width = 400;
  const height = 400;
  const manager = new LayerManager(device, {
    viewport: new WebMercatorViewport({width, height, longitude: 0, latitude: 0, zoom: 1})
  });
  manager.setProps({onError: error => t.fail(error.message)});
  const pickingPass = device.type === 'webgl' ? new PickLayersPass(device) : null;
  const pickingFBO = pickingPass
    ? device.createFramebuffer({
        width,
        height,
        colorAttachments: ['rgba8unorm'],
        depthStencilAttachment: 'depth16unorm'
      })
    : null;
  if (!pickingPass) {
    t.skip('GPU picking readback requires WebGL2; run the browser-headless suite');
  }
  const readPickingIndexes = (sublayer, viewport) => {
    // Draw each renderer separately so circles and overlapping routes cannot
    // hide another renderer's picking IDs. Use one device pixel per CSS pixel.
    const {decodePickingColor} = pickingPass.render({
      layers: [sublayer],
      viewports: [viewport],
      onViewportActive: manager.activateViewport,
      pickingFBO,
      deviceRect: {x: 0, y: 0, width, height},
      pickZ: false,
      effects: [],
      canvasContext: {
        getDrawingBufferSize: () => [width, height],
        cssToDeviceRatio: () => 1
      }
    });
    const pixels = new Uint8Array(width * height * 4);
    device.readPixelsToArrayWebGL(pickingFBO, {
      sourceWidth: width,
      sourceHeight: height,
      target: pixels
    });
    const indexes = new Set();
    for (let offset = 0; offset < pixels.length; offset += 4) {
      const picked = decodePickingColor(pixels.subarray(offset, offset + 4));
      if (picked) {
        indexes.add(picked.pickedObjectIndex);
      }
    }
    return Array.from(indexes).sort((a, b) => a - b);
  };
  let resolveHover;
  const hover = (composite, sourceLayer, index) =>
    new Promise(resolve => {
      resolveHover = resolve;
      composite.props.onHover({layer: composite, sourceLayer, index, picked: index >= 0}, {});
    });
  const render = async (flowData, globe, fixture) => {
    const Viewport = globe ? GlobeViewport : WebMercatorViewport;
    manager.activateViewport(
      new Viewport({
        width,
        height,
        longitude: fixture.longitude,
        latitude: 0,
        zoom: 1,
        // The antimeridian fixture spans two world copies on a flat map.
        repeat: !globe
      })
    );
    const [composite] = layer.renderLayer({
      data: {
        layerData: {
          locations: fixture.locations,
          flows: flowData,
          clusterLevels: [{zoom: 0, nodes: fixture.locations}]
        }
      },
      gpuFilter: {},
      objectHovered: null,
      mapState: {globe: {enabled: globe}},
      layerCallbacks: {onLayerHover: info => resolveHover(info)},
      idx: 0,
      visible: true
    });
    manager.setLayers([composite]);
    // LocalFlowmapDataProvider delivers its binary attributes in a microtask.
    await Promise.resolve();
    manager.updateLayers();
    return composite;
  };

  try {
    for (const mode of ['straight', 'curved', 'animated-straight']) {
      layer.updateLayerVisConfig({
        flowLinesRenderingMode: mode,
        flowClusteringEnabled: false,
        flowAdaptiveScalesEnabled: false
      });
      for (const globe of [false, true]) {
        for (const fixture of locationFixtures) {
          // Exercise growth, shrinking to empty, and repopulation after filtering.
          for (const flowData of [flows.slice(0, 2), flows, [], flows.slice(1)]) {
            const composite = await render(flowData, globe, fixture);
            const sublayers = composite.getSubLayers();
            t.equal(sublayers.length, 2, `${mode}: renders flow lines and circles`);
            for (const sublayer of sublayers) {
              const isCircle = sublayer.id.endsWith('-circles');
              const count = sublayer.getNumInstances();
              const expectedCount =
                isCircle && flowData.length ? locations.length : flowData.length;
              t.equal(count, expectedCount, 'renders current data');
              t.equal(
                sublayer.props.extensions.some(
                  extension => extension.constructor.extensionName === 'FlowmapGlobeOcclusion'
                ),
                globe,
                'clips the hidden hemisphere in globe color and picking passes'
              );
              if (globe) {
                t.equal(sublayer.props.parameters.depthCompare, 'always', 'uses shader occlusion');
                t.equal(
                  sublayer.props.parameters.depthWriteEnabled,
                  false,
                  'does not write globe depth'
                );
              }

              if (!isCircle && globe) {
                t.ok(
                  sublayer.props.numSegments > 1,
                  `${mode}: follows the globe with a segmented route`
                );
                if (mode === 'straight') {
                  t.equal(sublayer.props.curviness, 0, 'straight globe routes have no lateral bow');
                }
              }
              if (!pickingPass) continue;

              const indexes = readPickingIndexes(sublayer, sublayer.context.viewport);
              t.deepEqual(
                indexes,
                Array.from({length: count}, (_, index) => index),
                `${mode}, ${globe ? 'globe' : 'flat'}, ${
                  fixture.longitude
                }°: every instance emits a distinct non-background picking ID`
              );
              if (globe) {
                const viewport = sublayer.context.viewport;
                try {
                  // Keep the same GPU data and view it from the opposite hemisphere,
                  // so this checks shader occlusion rather than provider filtering.
                  const oppositeView = new GlobeViewport({
                    width,
                    height,
                    longitude: fixture.longitude + 180,
                    latitude: 0,
                    zoom: 1
                  });
                  t.deepEqual(
                    readPickingIndexes(sublayer, oppositeView),
                    [],
                    `${mode}: far-side ${isCircle ? 'locations' : 'flows'} cannot be picked`
                  );
                } finally {
                  manager.activateViewport(viewport);
                }
              }
              // Only IDs decoded from the offscreen GPU pass reach the hover callback.
              const picked = [];
              for (const index of indexes) {
                const info = await hover(composite, sublayer, index);
                t.ok(info?.picked, 'a rendered instance produces hover data');
                t.equal(info?.index, index, 'hover preserves the picked instance index');
                picked.push(info?.object);
              }
              t.equal(
                await hover(composite, sublayer, -1),
                undefined,
                'clearing hover removes the object'
              );
              if (!isCircle) {
                t.deepEqual(
                  picked.map(({origin, dest, count}) => [origin.id, dest.id, count]).sort(),
                  flowData.map(({sourceId, targetId, count}) => [sourceId, targetId, count]).sort(),
                  'hover identifies the current flow endpoints and magnitudes'
                );
              } else {
                t.deepEqual(
                  picked.map(({location}) => location.id).sort(),
                  (flowData.length ? locations : []).map(location => location.id).sort(),
                  'hover identifies the current locations'
                );
              }
            }
          }
        }
      }
    }
  } finally {
    manager.finalize();
    pickingFBO?.destroy();
    pickingPass?.cleanup();
  }
  t.end();
});

test('#FlowLayer -> replacing a dataset refreshes rendered flows and hover data', async t => {
  const manager = new LayerManager(device, {
    viewport: new WebMercatorViewport({width: 400, height: 400, longitude: 0, latitude: 0, zoom: 1})
  });
  manager.setProps({onError: error => t.fail(error.message)});
  let resolveHover;
  const hover = (composite, sourceLayer, index) =>
    new Promise(resolve => {
      resolveHover = resolve;
      composite.props.onHover({layer: composite, sourceLayer, index, picked: index >= 0}, {});
    });
  const replaceDataset = async (locations, flows) => {
    // Dataset replacement constructs a new Kepler layer; deck reuses the old
    // composite state because its ID is unchanged.
    const layer = new FlowLayer({id: 'replaced-flow-data', dataId});
    layer.updateLayerVisConfig({
      flowClusteringEnabled: false,
      flowAdaptiveScalesEnabled: false
    });
    const [composite] = layer.renderLayer({
      data: {layerData: {locations, flows, clusterLevels: [{zoom: 0, nodes: locations}]}},
      gpuFilter: {},
      objectHovered: null,
      mapState: {},
      layerCallbacks: {onLayerHover: info => resolveHover(info)},
      idx: 0,
      visible: true
    });
    manager.setLayers([composite]);
    await Promise.resolve();
    manager.updateLayers();
    return composite;
  };
  const originalLocations = [
    {id: 0, lon: -20, lat: 0, name: 'Old origin'},
    {id: 1, lon: 20, lat: 0, name: 'Old destination'}
  ];
  const replacementLocations = [
    {id: 2, lon: -30, lat: 20, name: 'New origin'},
    {id: 3, lon: 30, lat: 20, name: 'New destination'}
  ];

  try {
    for (const [locations, flow] of [
      [originalLocations, {index: 0, sourceId: 0, targetId: 1, count: 10}],
      [replacementLocations, {index: 0, sourceId: 2, targetId: 3, count: 37}]
    ]) {
      const composite = await replaceDataset(locations, [flow]);
      const flowLines = composite
        .getSubLayers()
        .find(sublayer => !sublayer.id.endsWith('-circles'));
      t.equal(flowLines.getNumInstances(), 1, 'renders the current dataset flow');
      // This tests provider replacement after deck transfers composite state;
      // shader ID generation is covered by the offscreen picking test above.
      const info = await hover(composite, flowLines, 0);
      t.deepEqual(
        [info?.object.origin, info?.object.dest, info?.object.count],
        [locations[0], locations[1], flow.count],
        'hover uses the current dataset locations and magnitude'
      );
    }

    const empty = await replaceDataset(replacementLocations, []);
    for (const sublayer of empty.getSubLayers()) {
      t.equal(sublayer.getNumInstances(), 0, 'empty replacement removes the previous instances');
      t.equal(await hover(empty, sublayer, 0), undefined, 'previous picking IDs no longer resolve');
    }
  } finally {
    manager.finalize();
  }
  t.end();
});

async function createWeightedFlowState(csvRows) {
  const datasets = await createNewDataEntryMock({
    info: {id: dataId},
    data: processCsvData(['start_lat,start_lng,end_lat,end_lng,weight', ...csvRows].join('\n'))
  });
  const layer = new FlowLayer({dataId});
  layer.updateLayerConfig({
    columns: {
      lat0: {value: 'start_lat', fieldIdx: 0},
      lng0: {value: 'start_lng', fieldIdx: 1},
      lat1: {value: 'end_lat', fieldIdx: 2},
      lng1: {value: 'end_lng', fieldIdx: 3},
      count: {value: 'weight', fieldIdx: 4}
    }
  });
  return {
    ...INITIAL_VIS_STATE,
    datasets,
    layers: [layer],
    layerData: [layer.formatLayerData(datasets, {})],
    layerOrder: [layer.id]
  };
}

async function getFlowMagnitudes(state, clusteringEnabled = true) {
  const layer = state.layers[0];
  layer.updateLayerVisConfig({flowClusteringEnabled: clusteringEnabled});
  const [composite] = layer.renderLayer({
    data: state.layerData[0],
    gpuFilter: {},
    objectHovered: null,
    mapState: {},
    layerCallbacks: {},
    idx: 0,
    visible: true
  });
  const provider = layer.getDataProvider();
  await provider.setFlowmapState({
    viewport: {width: 400, height: 400, longitude: -122.41, latitude: 37.78, zoom: 12},
    settings: {
      clusteringEnabled: composite.props.clusteringEnabled,
      clusteringAuto: true,
      maxTopFlowsDisplayNum: composite.props.maxTopFlowsDisplayNum
    }
  });
  return (provider.getFlowsForFlowmapLayer() || []).map(flow => flow.count);
}

test('#FlowLayer -> coincident routes use the combined magnitude after filtering', async t => {
  let state = await createWeightedFlowState([
    '37.77,-122.42,37.79,-122.40,5',
    '37.77,-122.42,37.79,-122.40,7',
    '37.77,-122.42,37.79,-122.40,0',
    '37.77,-122.42,37.79,-122.40,',
    '37.79,-122.40,37.77,-122.42,3'
  ]);
  const layer = state.layers[0];
  t.deepEqual(await getFlowMagnitudes(state), [3, 12], 'combines matching direction, not reverse');
  const provider = layer.getDataProvider();
  const providerData = provider.getFlowmapData();
  const route = await provider.getFlowByIndex(1);
  t.equal(route?.count, 12, 'route picking receives the combined count');
  t.equal(
    (await provider.getTotalsForLocation(route?.sourceId))?.outgoingCount,
    12,
    'the route and location totals agree'
  );
  t.notEqual(state.layerData[0].layerData.flows, providerData.flows, 'raw flow rows stay intact');
  t.equal(state.layerData[0].layerData.flows[0].count, 5, 'leaves the source flow unchanged');
  t.deepEqual(
    await getFlowMagnitudes(state, false),
    [3, 12],
    'still aggregates without clustering'
  );
  t.equal(layer.getDataProvider().getFlowmapData(), providerData, 'unchanged data is reused');
  state = reducer(state, VisStateActions.addFilter(dataId));
  state = reducer(state, VisStateActions.setFilter(0, 'name', 'weight'));
  state = reducer(state, VisStateActions.setFilter(0, 'value', [3, 7]));
  t.deepEqual(
    await getFlowMagnitudes(state),
    [3, 12],
    'matching routes still combine in a sparse result'
  );
  state = reducer(state, VisStateActions.setFilter(0, 'value', [3, 5]));
  t.deepEqual(await getFlowMagnitudes(state), [3, 5], 'omits only the filtered row from the sum');
  state = reducer(state, VisStateActions.removeFilter(0));
  t.deepEqual(
    await getFlowMagnitudes(state),
    [3, 12],
    'restores both directions and the complete count'
  );
  t.end();
});

test('#FlowLayer -> numeric strings in a mixed CSV weight column', async t => {
  const state = await createWeightedFlowState([
    '37.77,-122.42,37.79,-122.40,unknown',
    '37.77,-122.42,37.79,-122.40,withheld',
    '37.77,-122.42,37.79,-122.40,9 trips',
    '37.77,-122.42,37.79,-122.40,Infinity',
    '37.77,-122.42,37.79,-122.40,5',
    '37.77,-122.42,37.79,-122.40,7',
    '37.79,-122.40,37.77,-122.42,3'
  ]);
  t.equal(state.datasets[dataId].fields[4].type, 'string', 'CSV imports the weight column as text');
  t.deepEqual(
    await getFlowMagnitudes(state),
    [3, 12],
    'uses numeric weights for single and repeated routes and ignores invalid text'
  );
  t.end();
});
