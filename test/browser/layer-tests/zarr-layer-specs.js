// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape-catch';
import * as zarr from 'zarrita';
import {
  KeplerGlLayers,
  findNearestTimeIndex,
  getZarrMaxZoom,
  getZarrSelection,
  getZarrSublayerId,
  getZarrTileByteLength,
  getTimeWindow,
  findVerticalDimension
} from '@kepler.gl/layers';
import {DatasetType} from '@kepler.gl/constants';
import {createNewDataEntry, getZarrAxis, getZarrMetadata} from '@kepler.gl/table';
import SchemaManager from '@kepler.gl/schemas';
import {InitialState} from 'test/helpers/mock-state';
import {
  duplicateLayerUpdater,
  layerVisConfigChangeUpdater,
  validateLayerWithData
} from '@kepler.gl/reducers';

const {ZarrLayer} = KeplerGlLayers;

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2020, 0, 27);

const TIME_DIMENSION = {
  name: 'time',
  size: 3,
  values: [T0, T0 + DAY, T0 + 2 * DAY]
};

const BAND_DIMENSION = {name: 'band', size: 4};

const TEMPERATURE = {
  path: 'temperature',
  name: 'temperature',
  shape: [3, 4, 256, 256],
  chunks: [1, 1, 256, 256],
  dtype: 'float32',
  nonSpatialDims: [TIME_DIMENSION, BAND_DIMENSION],
  timeDimension: TIME_DIMENSION,
  dataRange: [250, 320],
  nodataValue: -9999
};

const PRECIPITATION = {
  path: 'precipitation',
  name: 'precipitation',
  shape: [256, 256],
  chunks: [256, 256],
  dtype: 'float32',
  nonSpatialDims: []
};

const MOCK_ZARR_DATASET = {
  id: 'zarr-dataset',
  type: DatasetType.ZARR,
  label: 'Test Zarr Dataset',
  fields: [],
  metadata: {
    url: 'https://example.com/store.zarr',
    variable: 'temperature',
    crs: {code: 'EPSG:4326'},
    axes: ['time', 'band', 'y', 'x'],
    xAxisIndex: 3,
    yAxisIndex: 2,
    levels: [{path: '0', shape: [3, 4, 256, 256], chunks: [1, 1, 256, 256]}],
    variables: [TEMPERATURE, PRECIPITATION],
    nonSpatialDims: [TIME_DIMENSION, BAND_DIMENSION],
    timeDimension: TIME_DIMENSION,
    dataRange: TEMPERATURE.dataRange
  }
};

test('#ZarrLayer -> constructor and basic properties', t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});

  t.equal(layer.type, 'zarr', 'should be a zarr layer');
  t.equal(layer.name, 'Zarr', 'should have a display name');
  t.equal(layer.requireData, false, 'should render without rows');
  t.deepEqual(layer.requiredLayerColumns, [], 'should require no columns');
  t.deepEqual(layer.supportedDatasetTypes, [DatasetType.ZARR], 'should only accept zarr datasets');
  t.deepEqual(layer.visualChannels, {}, 'should have no visual channels');
  t.deepEqual(layer.config.visConfig.dimensionIndexes, {}, 'should start with no pinned indexes');
  t.equal(layer.config.visConfig.zarrVariable, null, 'should follow the dataset variable');

  t.end();
});

test('#ZarrLayer -> findDefaultLayerProps', t => {
  const {props} = ZarrLayer.findDefaultLayerProps(MOCK_ZARR_DATASET);

  t.equal(props.length, 1, 'should return one layer prop');
  t.equal(props[0].label, 'Test Zarr Dataset', 'should use the dataset label');
  t.equal(props[0].isVisible, true, 'should be visible by default');
  t.deepEqual(
    props[0].visConfig.rescale,
    [250, 320],
    'should seed the rescale from the advertised data range'
  );

  const nonZarr = ZarrLayer.findDefaultLayerProps({type: 'csv'});
  t.deepEqual(nonZarr.props, [], 'should return no props for a non-zarr dataset');

  t.end();
});

test('#ZarrLayer -> constructor keeps the visConfig it was built with', t => {
  const {props} = ZarrLayer.findDefaultLayerProps(MOCK_ZARR_DATASET);
  const layer = new ZarrLayer({dataId: 'zarr-dataset', ...props[0]});

  t.deepEqual(
    layer.config.visConfig.rescale,
    [250, 320],
    'should keep the advertised range instead of the 0-1 placeholder'
  );

  const restored = new ZarrLayer({
    dataId: 'zarr-dataset',
    visConfig: {zarrVariable: 'precipitation', rescale: [0, 50]}
  });
  t.equal(
    restored.config.visConfig.zarrVariable,
    'precipitation',
    'should restore a saved variable'
  );
  t.deepEqual(restored.config.visConfig.rescale, [0, 50], 'should restore a saved rescale');

  t.end();
});

test('#ZarrLayer -> updateLayerMeta points the rescale control at the variable', t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);

  t.deepEqual(
    layer.config.visConfig.rescale,
    [250, 320],
    'should replace the placeholder with the variable range'
  );
  t.deepEqual(
    layer.visConfigSettings.rescale.range,
    [250, 320],
    'should let the slider reach the data'
  );

  layer.updateLayerVisConfig({rescale: [260, 300]});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);
  t.deepEqual(
    layer.config.visConfig.rescale,
    [260, 300],
    'should leave a range chosen for the same variable alone'
  );

  // `precipitation` advertises no range, so the first tile has to supply one.
  layer.updateLayerVisConfig({zarrVariable: 'precipitation'});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);
  t.deepEqual(
    layer.config.visConfig.rescale,
    null,
    'should not keep the previous variable range after a switch'
  );
  t.deepEqual(
    layer.visConfigSettings.rescale.range,
    [0, 1],
    'should not use the dataset default variable statistics as slider bounds'
  );

  layer.updateLayerVisConfig({rescale: [0, 50]});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);
  t.deepEqual(layer.config.visConfig.rescale, [0, 50], 'keeps a custom range for the new variable');
  layer.updateLayerVisConfig({zarrVariable: 'temperature'});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);
  t.deepEqual(
    layer.config.visConfig.rescale,
    [250, 320],
    'restores the selected variable statistics'
  );

  t.end();
});

function renderTileColors(deckLayer, values) {
  const originalImageData = globalThis.ImageData;
  // jsdom does not implement ImageData; retain the pixels produced by the real colormap.
  globalThis.ImageData = class {
    constructor(data) {
      this.data = data;
    }
  };
  try {
    return Array.from(
      deckLayer.props.renderTile({values, width: values.length, height: 1}).image.data
    );
  } finally {
    globalThis.ImageData = originalImageData;
  }
}

test('#ZarrLayer -> advertised and explicit 0-1 ranges are not sampled', async t => {
  const values = new Float32Array([0.25, 0.75]);
  const expectedColors = [64, 64, 64, 255, 191, 191, 191, 255];
  for (const mode of ['advertised', 'saved', 'selected', 'automatic', 'invalid']) {
    const variable = {
      ...TEMPERATURE,
      dataRange: mode === 'advertised' ? [0, 1] : mode === 'saved' ? [250, 320] : undefined
    };
    const dataset = {
      ...MOCK_ZARR_DATASET,
      metadata: {...MOCK_ZARR_DATASET.metadata, variables: [variable]}
    };
    const layer = new ZarrLayer({
      dataId: dataset.id,
      visConfig: {
        colorRange: {colors: ['#000000', '#ffffff']},
        ...(mode === 'saved' ? {rescale: [0, 1]} : {}),
        ...(mode === 'invalid' ? {rescale: [NaN, Infinity]} : {})
      }
    });
    layer.updateLayerMeta(dataset);
    if (mode === 'selected') {
      layer.updateLayerVisConfig({rescale: [0, 1]});
      layer.updateLayerMeta(dataset);
    }
    const runtime = await layer._loadRuntime();
    layer._loadRuntime = async () => ({
      ...runtime,
      get: async (_arr, selection) => ({
        data: selection.length ? new Float32Array([-100, 100]) : values
      })
    });
    layer._sourceKey = `${dataset.metadata.url}#${variable.path}`;
    layer._source = {};
    const [deckLayer] = layer.renderLayer({
      data: {metadata: dataset.metadata, variable},
      mapState: {},
      visible: true
    });
    const tile = await deckLayer.props.getTileData(layer._source, {
      sliceSpec: [],
      width: 2,
      height: 1
    });
    const automatic = mode === 'automatic' || mode === 'invalid';
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      automatic ? [0.25, 0.75] : mode === 'saved' ? [250, 320] : [0, 1],
      `${mode}: controls follow the advertised or sampled data range`
    );
    layer.updateLayerMeta(dataset);
    if (automatic) {
      t.deepEqual(
        layer.visConfigSettings.rescale.range,
        [0.25, 0.75],
        'metadata refresh preserves the sampled control bounds'
      );
    }
    t.deepEqual(
      renderTileColors(deckLayer, tile.values),
      automatic ? [0, 0, 0, 255, 255, 255, 255, 255] : expectedColors,
      `${mode}: uses the configured range or samples only when no usable range exists`
    );
    t.deepEqual(
      layer.config.visConfig.rescale,
      automatic ? null : [0, 1],
      `${mode}: keeps range intent`
    );
    if (automatic) {
      layer.updateLayerVisConfig({rescale: [0.3, 0.7]});
      layer.updateLayerMeta(dataset);
      t.deepEqual(
        layer.config.visConfig.rescale,
        [0.3, 0.7],
        'keeps a range chosen after sampling'
      );
    }
    const explicitRange = layer.config.visConfig.rescale;
    const controlBounds = layer.visConfigSettings.rescale.range;
    const [explicitLayer] = layer.renderLayer({
      data: {metadata: dataset.metadata, variable},
      mapState: {},
      visible: true
    });
    const wideTile = await explicitLayer.props.getTileData(layer._source, {
      sliceSpec: [null],
      width: 2,
      height: 1
    });
    t.deepEqual(
      layer.config.visConfig.rescale,
      explicitRange,
      `${mode}: later extrema cannot change explicit bounds`
    );
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      controlBounds,
      `${mode}: later extrema leave explicit control bounds alone`
    );
    t.deepEqual(
      renderTileColors(explicitLayer, wideTile.values),
      [0, 0, 0, 255, 255, 255, 255, 255],
      `${mode}: intentionally clamps to explicit bounds`
    );
    if (!automatic) t.equal(layer._sampledRange, null, `${mode}: skips automatic sampling`);
  }
  t.end();
});

test('#ZarrLayer -> pending tiles preserve metadata-refreshed rescale bounds', async t => {
  for (const rerenderBeforeCompletion of [false, true]) {
    const variable = {...TEMPERATURE, dataRange: undefined};
    const dataset = {
      ...MOCK_ZARR_DATASET,
      metadata: {...MOCK_ZARR_DATASET.metadata, variables: [variable]}
    };
    const layer = new ZarrLayer({dataId: dataset.id});
    layer.updateLayerMeta(dataset);
    const runtime = await layer._loadRuntime();
    let resolveChunk;
    const chunk = new Promise(resolve => {
      resolveChunk = resolve;
    });
    layer._loadRuntime = async () => ({...runtime, get: () => chunk});
    layer._sourceKey = `${dataset.metadata.url}#${variable.path}`;
    layer._source = {};
    const options = {
      data: {metadata: dataset.metadata, variable},
      mapState: {},
      visible: true
    };
    const [deckLayer] = layer.renderLayer(options);
    const pending = deckLayer.props.getTileData(layer._source, {
      sliceSpec: [],
      width: 2,
      height: 1
    });
    await Promise.resolve();

    const refreshedVariable = {...variable, dataRange: [250, 320]};
    const refreshedDataset = {
      ...dataset,
      metadata: {...dataset.metadata, variables: [refreshedVariable]}
    };
    layer.updateLayerMeta(refreshedDataset);
    if (rerenderBeforeCompletion) {
      layer.renderLayer({
        ...options,
        data: {metadata: refreshedDataset.metadata, variable: refreshedVariable}
      });
    }

    resolveChunk({data: new Float32Array([260, 300])});
    const tile = await pending;
    const timing = rerenderBeforeCompletion ? 'after rerender' : 'before rerender';
    t.deepEqual(layer.config.visConfig.rescale, [250, 320], `${timing}: keeps the metadata range`);
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [250, 320],
      `${timing}: keeps both configured endpoints reachable`
    );
    t.equal(layer.visConfigSettings.rescale.step, 0.7, `${timing}: keeps the refreshed step`);
    t.deepEqual(Array.from(tile.values), [260, 300], `${timing}: still returns the loaded tile`);

    layer.updateLayerVisConfig({rescale: null});
    layer.updateLayerMeta(dataset);
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [260, 300],
      `${timing}: reuses loaded samples when automatic mode resumes without advertised bounds`
    );
  }
  t.end();
});

test('#ZarrLayer -> recolors cached tiles when a later tile supplies the automatic range', async t => {
  const variable = {...TEMPERATURE, dataRange: undefined};
  const dataset = {
    ...MOCK_ZARR_DATASET,
    metadata: {...MOCK_ZARR_DATASET.metadata, variables: [variable]}
  };
  const layer = new ZarrLayer({
    dataId: dataset.id,
    visConfig: {colorRange: {colors: ['#000000', '#ffffff']}}
  });
  layer.updateLayerMeta(dataset);
  const runtime = await layer._loadRuntime();
  const chunks = [
    new Float32Array([-10, -10]),
    new Float32Array([-20, 0]),
    new Float32Array([-40, 40])
  ];
  layer._loadRuntime = async () => ({...runtime, get: async () => ({data: chunks.shift()})});
  layer._sourceKey = `${dataset.metadata.url}#${variable.path}`;
  layer._source = {};
  let redraws = 0;
  const render = () =>
    layer.renderLayer({
      data: {metadata: dataset.metadata, variable},
      mapState: {},
      visible: true,
      layerCallbacks: {onRedrawNeeded: () => redraws++}
    })[0];
  const initial = render();
  const load = () => initial.props.getTileData(layer._source, {sliceSpec: [], width: 2, height: 1});
  const first = await load();
  t.deepEqual(
    renderTileColors(initial, first.values),
    [0, 0, 0, 255, 0, 0, 0, 255],
    'a constant first tile uses the provisional range'
  );
  t.equal(redraws, 0, 'a constant tile cannot supply an automatic range');
  await load();
  t.equal(redraws, 1, 'the first usable range requests a redraw of already loaded tiles');
  const updated = render();
  t.notDeepEqual(
    updated.props.updateTriggers.renderTile,
    initial.props.updateTriggers.renderTile,
    'the sampled range invalidates cached tile colors'
  );
  t.deepEqual(
    renderTileColors(updated, first.values),
    [128, 128, 128, 255, 128, 128, 128, 255],
    'the cached first tile now uses the same range as its neighbors'
  );
  t.equal(updated.id, initial.id, 'keeps the decoded tile cache');
  t.equal(updated.props.getTileData, initial.props.getTileData, 'does not refetch the tiles');
  t.deepEqual(
    render().props.updateTriggers.renderTile,
    updated.props.updateTriggers.renderTile,
    'subsequent renders keep the color cache stable'
  );
  const wider = await load();
  const expanded = render();
  t.deepEqual(layer.visConfigSettings.rescale.range, [-40, 40], 'later tiles widen both bounds');
  t.equal(layer.visConfigSettings.rescale.step, 0.8, 'slider step follows the expanded range');
  t.equal(layer.config.visConfig.rescale, null, 'sampling keeps automatic mode');
  t.notDeepEqual(
    expanded.props.updateTriggers.renderTile,
    updated.props.updateTriggers.renderTile,
    'expanded range invalidates cached colors'
  );
  t.deepEqual(
    renderTileColors(expanded, first.values),
    [96, 96, 96, 255, 96, 96, 96, 255],
    'cached first tile is recolored against the expanded range'
  );
  t.deepEqual(
    renderTileColors(expanded, wider.values),
    [0, 0, 0, 255, 255, 255, 255, 255],
    'later tile uses the same expanded range'
  );
  t.equal(expanded.id, initial.id, 'expanding the range retains the decoded tile cache');
  t.equal(expanded.props.getTileData, initial.props.getTileData, 'expansion does not refetch');
  t.equal(redraws, 2, 'only each actual expansion requests a redraw');
  t.end();
});

test('#ZarrLayer -> automatic range is independent of concurrent tile completion order', async t => {
  for (const order of [
    [0, 1, 2],
    [2, 1, 0],
    [1, 2, 0]
  ]) {
    const variable = {...TEMPERATURE, dataRange: undefined};
    const dataset = {
      ...MOCK_ZARR_DATASET,
      metadata: {...MOCK_ZARR_DATASET.metadata, variables: [variable]}
    };
    const layer = new ZarrLayer({dataId: dataset.id});
    layer.updateLayerMeta(dataset);
    const runtime = await layer._loadRuntime();
    const pending = [];
    const values = [
      new Float64Array([400, 400]),
      new Float64Array([-9999, NaN, 10, 20]),
      new Float64Array([-5, Infinity, 100, 200])
    ];
    layer._loadRuntime = async () => ({
      ...runtime,
      get: (_arr, index) =>
        new Promise(resolve => {
          pending[index] = resolve;
        })
    });
    layer._sourceKey = `${dataset.metadata.url}#${variable.path}`;
    layer._source = {};
    let redraws = 0;
    const render = () =>
      layer.renderLayer({
        data: {metadata: dataset.metadata, variable},
        mapState: {},
        visible: true,
        layerCallbacks: {onRedrawNeeded: () => redraws++}
      })[0];
    const deckLayer = render();
    const requests = values.map((value, index) =>
      deckLayer.props.getTileData(layer._source, {
        sliceSpec: index,
        width: value.length,
        height: 1
      })
    );
    await Promise.resolve();
    for (const index of order) {
      pending[index]({data: values[index]});
      await requests[index];
    }
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [-5, 400],
      `${order}: unions finite data, including constant tiles`
    );
    t.equal(redraws, 1, 'concurrent range expansions request only one pending redraw');
    const expanded = render();
    const previousRedraws = redraws;
    layer._loadRuntime = async () => ({
      ...runtime,
      get: async () => ({data: new Float32Array([10, 20])})
    });
    await deckLayer.props.getTileData(layer._source, {sliceSpec: [], width: 2, height: 1});
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [-5, 400],
      'narrower tiles do not shrink bounds'
    );
    t.equal(redraws, previousRedraws, 'unchanged extrema do not request recoloring');
    layer._loadRuntime = async () => ({
      ...runtime,
      get: async () => ({data: new Float64Array([NaN, Infinity, -Infinity, -9999])})
    });
    await deckLayer.props.getTileData(layer._source, {sliceSpec: [], width: 4, height: 1});
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [-5, 400],
      'all invalid tiles preserve the accumulated range'
    );
    t.equal(redraws, previousRedraws, 'all invalid tiles do not request recoloring');
    t.deepEqual(
      render().props.updateTriggers.renderTile,
      expanded.props.updateTriggers.renderTile,
      'unchanged extrema preserve color cache'
    );
    layer.updateLayerVisConfig({dimensionIndexes: {band: 2}});
    t.deepEqual(
      render().props.updateTriggers.renderTile,
      expanded.props.updateTriggers.renderTile,
      'another slice preserves the variable range'
    );
  }
  t.end();
});

test('#ZarrLayer -> stale tile requests cannot set another source opening color range', async t => {
  const originalFetch = globalThis.fetch;
  const url = 'https://example.com/range-race.zarr';
  const variables = ['a', 'b'].map(path => ({...PRECIPITATION, path}));
  const metadata = {...MOCK_ZARR_DATASET.metadata, url, variable: 'a', variables};
  const dataset = {...MOCK_ZARR_DATASET, metadata};
  const array = {
    zarr_format: 2,
    shape: [1, 2],
    chunks: [1, 2],
    dtype: '<f8',
    compressor: null,
    fill_value: null,
    order: 'C',
    filters: null
  };
  const attrs = {
    _ARRAY_DIMENSIONS: ['y', 'x'],
    'spatial:dimensions': ['y', 'x'],
    'spatial:transform': [1, 0, 0, 0, -1, 1],
    'spatial:shape': [1, 2],
    'proj:code': 'EPSG:4326'
  };
  globalThis.fetch = async request =>
    request.url.endsWith('/.zmetadata')
      ? new Response(
          JSON.stringify({
            zarr_consolidated_format: 1,
            metadata: {
              '.zgroup': {zarr_format: 2},
              'a/.zarray': array,
              'a/.zattrs': attrs,
              'b/.zarray': array,
              'b/.zattrs': attrs
            }
          })
        )
      : new Response(null, {status: 404});
  try {
    const layer = new ZarrLayer({
      dataId: dataset.id,
      visConfig: {colorRange: {colors: ['#000000', '#ffffff']}}
    });
    const runtime = await layer._loadRuntime();
    const pending = [];
    layer._loadRuntime = async () => ({
      ...runtime,
      get: () => new Promise(resolve => pending.push(resolve))
    });
    const render = async path => {
      layer.updateLayerVisConfig({zarrVariable: path});
      const data = layer.formatLayerData({[dataset.id]: dataset});
      const options = {data, mapState: {}, visible: true};
      await new Promise(resolve => {
        const layers = layer.renderLayer({
          ...options,
          layerCallbacks: {onRedrawNeeded: resolve}
        });
        if (layers.length) resolve();
      });
      return layer.renderLayer(options)[0];
    };
    const load = deckLayer =>
      deckLayer.props.getTileData(deckLayer.props.source, {
        sliceSpec: [null, null],
        width: 2,
        height: 1
      });
    const firstA = await render('a');
    const staleA = load(firstA);
    await Promise.resolve();
    const b = await render('b');
    pending.shift()({data: new Float64Array([100, 200])});
    await staleA;
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [0, 1],
      'a stale source cannot change the current control bounds'
    );
    const freshB = load(b);
    await Promise.resolve();
    pending.shift()({data: new Float64Array([1, 2])});
    await freshB;
    t.deepEqual(layer.visConfigSettings.rescale.range, [1, 2], 'B supplies its own control bounds');
    t.deepEqual(
      renderTileColors(b, [1, 2]),
      [0, 0, 0, 255, 255, 255, 255, 255],
      'B samples its own tiles after A finishes late'
    );

    const pendingBeforeRender = load(await render('a'));
    await Promise.resolve();
    layer.updateLayerVisConfig({zarrVariable: 'b'});
    layer.updateLayerMeta(dataset);
    pending.shift()({data: new Float64Array([100, 200])});
    await pendingBeforeRender;
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [0, 1],
      'switching metadata rejects old bounds before the next render'
    );
    t.equal(layer.config.visConfig.rescale, null, 'the new variable stays in automatic mode');

    const constantB = await render('b');
    const pendingConstantB = load(constantB);
    await Promise.resolve();
    pending.shift()({data: new Float64Array([1, 1])});
    const constantTile = await pendingConstantB;
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [0, 1],
      'a constant new-variable tile does not leave old-variable bounds on the controls'
    );
    t.deepEqual(
      renderTileColors(constantB, constantTile.values),
      [255, 255, 255, 255, 255, 255, 255, 255],
      'the new variable renders with its own provisional range'
    );

    const secondA = await render('a');
    const staleSecondA = load(secondA);
    await Promise.resolve();
    await render('b');
    const thirdA = await render('a');
    pending.shift()({data: new Float64Array([100, 200])});
    await staleSecondA;
    // An old deck layer may also invoke its callback after the switch.
    const lateInvocation = load(firstA);
    await Promise.resolve();
    pending.shift()({data: new Float64Array([100, 200])});
    await lateInvocation;
    t.deepEqual(
      layer.visConfigSettings.rescale.range,
      [0, 1],
      'reopening A clears previous bounds and ignores older requests'
    );
    const freshA = load(thirdA);
    await Promise.resolve();
    pending.shift()({data: new Float64Array([3, 4])});
    await freshA;
    t.deepEqual(layer.visConfigSettings.rescale.range, [3, 4], 'reopened A supplies fresh bounds');
    t.deepEqual(
      renderTileColors(thirdA, [3, 4]),
      [0, 0, 0, 255, 255, 255, 255, 255],
      'A samples the current opening after A -> B -> A, ignoring old callbacks'
    );
  } finally {
    globalThis.fetch = originalFetch;
    t.end();
  }
});

test('#ZarrLayer -> updateLayerMeta populates the animation domain', t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);

  const {animation} = layer.config;
  t.equal(animation.enabled, true, 'should enable animation for a time dimension');
  t.deepEqual(animation.domain, [T0, T0 + 2 * DAY], 'should span the time coordinate');
  t.deepEqual(animation.timeSteps, TIME_DIMENSION.values, 'should expose the discrete instants');
  t.equal(animation.startTime, T0, 'should start at the first instant');
  t.equal(layer.meta.crs, 'EPSG:4326', 'should record the store crs');

  t.end();
});

test('#ZarrLayer -> updateLayerMeta disables animation without a time dimension', t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  layer.updateLayerVisConfig({zarrVariable: 'precipitation'});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);

  t.equal(layer.config.animation.enabled, false, 'should leave animation off');
  t.equal(layer.config.animation.domain, null, 'should clear the domain');

  t.end();
});

test('#ZarrLayer -> formatLayerData resolves the layer variable', t => {
  const datasets = {'zarr-dataset': MOCK_ZARR_DATASET};

  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  t.equal(
    layer.formatLayerData(datasets).variable.path,
    'temperature',
    'should default to the dataset variable'
  );

  const second = new ZarrLayer({dataId: 'zarr-dataset'});
  second.updateLayerVisConfig({zarrVariable: 'precipitation'});
  t.equal(
    second.formatLayerData(datasets).variable.path,
    'precipitation',
    'should honor the layer variable override'
  );

  t.deepEqual(
    new ZarrLayer({dataId: 'missing'}).formatLayerData(datasets),
    {metadata: null, variable: null},
    'should return empty data for an unknown dataset'
  );

  t.end();
});

test('#ZarrLayer -> zoom bounds follow the selected variable and clear when unavailable', t => {
  const temperatureBounds = [-122, 37, -121, 38];
  const precipitationBounds = [10, 20, 30, 40];
  const dataset = {
    ...MOCK_ZARR_DATASET,
    metadata: {
      ...MOCK_ZARR_DATASET.metadata,
      bounds: temperatureBounds,
      variables: [
        {...TEMPERATURE, spatialMetadata: {bounds: temperatureBounds}},
        {...PRECIPITATION, spatialMetadata: {bounds: precipitationBounds}}
      ]
    }
  };
  const layer = new ZarrLayer({dataId: dataset.id});
  const datasets = {[dataset.id]: dataset};
  layer.formatLayerData(datasets);
  t.deepEqual(layer.meta.bounds, temperatureBounds, 'default variable exposes geographic bounds');

  layer.updateLayerVisConfig({zarrVariable: 'precipitation'});
  layer.formatLayerData(datasets);
  t.deepEqual(layer.meta.bounds, precipitationBounds, 'variable selection updates zoom bounds');

  layer.formatLayerData({});
  t.equal(layer.meta.bounds, null, 'missing dataset clears stale zoom bounds');
  layer.formatLayerData(datasets);
  t.deepEqual(layer.meta.bounds, precipitationBounds, 'restoring a dataset restores its bounds');

  layer.formatLayerData({
    [dataset.id]: {
      ...dataset,
      metadata: {...dataset.metadata, variables: [TEMPERATURE, PRECIPITATION]}
    }
  });
  t.equal(layer.meta.bounds, null, 'unavailable variable extent cannot inherit another variable');

  layer.formatLayerData(datasets);
  layer.formatLayerData({
    [dataset.id]: {...dataset, metadata: {...dataset.metadata, variables: []}}
  });
  t.equal(layer.meta.bounds, null, 'empty variables clear stale zoom bounds');
  t.end();
});

test('#ZarrLayer -> findNearestTimeIndex', t => {
  const steps = TIME_DIMENSION.values;

  t.equal(findNearestTimeIndex(steps, T0), 0, 'should match the first instant');
  t.equal(findNearestTimeIndex(steps, T0 + 2 * DAY), 2, 'should match the last instant');
  t.equal(findNearestTimeIndex(steps, T0 + 0.4 * DAY), 0, 'should round down to the nearest');
  t.equal(findNearestTimeIndex(steps, T0 + 0.6 * DAY), 1, 'should round up to the nearest');
  t.equal(findNearestTimeIndex(steps, T0 - 10 * DAY), 0, 'should clamp below the domain');
  t.equal(findNearestTimeIndex(steps, T0 + 99 * DAY), 2, 'should clamp above the domain');
  t.equal(findNearestTimeIndex([], T0), 0, 'should fall back to index 0 without steps');

  t.end();
});

test('#ZarrLayer -> getZarrTileByteLength', t => {
  // deck caps its tile cache by reported bytes, so a fixed four bytes per pixel
  // would halve a float64 tile and quadruple an int8 one.
  t.equal(
    getZarrTileByteLength(new Float64Array(16), 4, 4),
    128,
    'should report the full size of a 64-bit tile'
  );
  t.equal(
    getZarrTileByteLength(new Int8Array(16), 4, 4),
    16,
    'should report the smaller size of an 8-bit tile'
  );
  t.equal(
    getZarrTileByteLength(new BigInt64Array(16), 4, 4),
    128,
    'should report the full size of a BigInt tile'
  );
  t.equal(
    getZarrTileByteLength([1, 2, 3, 4], 2, 2),
    16,
    'should fall back to four bytes per pixel for a plain array'
  );

  t.end();
});

test('#ZarrLayer -> getZarrSelection', t => {
  t.deepEqual(
    getZarrSelection({variable: TEMPERATURE}),
    {time: 0, band: 0},
    'should default every non-spatial dimension to index 0'
  );

  t.deepEqual(
    getZarrSelection({variable: TEMPERATURE, currentTime: T0 + 2 * DAY}),
    {time: 2, band: 0},
    'should map the animation time onto the time index'
  );

  t.deepEqual(
    getZarrSelection({variable: TEMPERATURE, dimensionIndexes: {band: 2}}),
    {time: 0, band: 2},
    'should pin non-time dimensions from the config'
  );

  t.deepEqual(
    getZarrSelection({variable: TEMPERATURE, dimensionIndexes: {band: 99}}),
    {time: 0, band: 3},
    'should clamp a pinned index to the dimension size'
  );

  t.deepEqual(
    getZarrSelection({variable: PRECIPITATION, currentTime: T0}),
    {},
    'should be empty when the variable is purely spatial'
  );

  t.deepEqual(getZarrSelection({variable: null}), {}, 'should be empty without a variable');

  t.end();
});

test('#ZarrLayer -> getZarrSublayerId', t => {
  t.equal(
    getZarrSublayerId('layer-1', {}),
    'layer-1-ZarrLayer',
    'should leave a purely spatial variable with a plain id'
  );

  t.equal(
    getZarrSublayerId('layer-1', {band: 2, time: 1}),
    getZarrSublayerId('layer-1', {time: 1, band: 2}),
    'should not depend on key order'
  );

  t.notEqual(
    getZarrSublayerId('layer-1', {time: 1, band: 2}),
    getZarrSublayerId('layer-1', {time: 1, band: 3}),
    'should change when a pinned index changes'
  );

  t.end();
});

test('#ZarrLayer -> renderLayer reloads tiles when a dimension changes', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  // The store opens asynchronously; stand in for an opened node so renderLayer
  // gets as far as building the deck sublayer.
  await layer._loadRuntime();
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  layer._source = {shape: [3, 4, 256, 256]};

  const render = () =>
    layer.renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable: TEMPERATURE},
      mapState: {},
      idx: 0,
      gpuFilter: null,
      layerCallbacks: {},
      visible: true
    });

  const [first] = render();
  t.deepEqual(first.props.selection, {time: 0, band: 0}, 'should select the first slice');

  layer.updateLayerVisConfig({dimensionIndexes: {band: 2}});
  const [second] = render();

  t.deepEqual(second.props.selection, {time: 0, band: 2}, 'should select the pinned slice');
  // deck.gl caches tile data per layer, so only a new id refetches the chunks.
  t.notEqual(second.id, first.id, 'should render under a new sublayer id');

  t.end();
});

test('#ZarrLayer -> pin reads the clicked native cell through time with its other dimension fixed', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset', visConfig: {dimensionIndexes: {band: 1}}});
  t.equal(layer.config.visConfig.allowHover, false, 'hover is off by default');
  const store = new Map();
  const shape = [2, 6, 2, 2];
  const array = await zarr.create(store, {
    shape,
    chunkShape: [1, 1, 2, 2],
    dtype: 'float32',
    dimensionNames: ['band', 'time', 'y', 'x'],
    attributes: {
      'spatial:dimensions': ['y', 'x'],
      'spatial:transform': [1, 0, 350, 0, -1, 2],
      'spatial:shape': [2, 2],
      'proj:code': 'EPSG:4326'
    },
    codecs: [{name: 'bytes', configuration: {endian: 'little'}}]
  });
  const values = new Float32Array(48).fill(99);
  const series = [0, 12, -9999, -3, NaN, 20];
  series.forEach((value, i) => {
    values[24 + 4 * i + 3] = value;
  });
  await zarr.set(array, null, {data: values, shape, stride: [24, 4, 2, 1]});
  const time = {...TIME_DIMENSION, size: 6, values: [0, 3, 1, 4, 5, 9].map(d => T0 + d * DAY)};
  const variable = {...TEMPERATURE, timeDimension: time, nonSpatialDims: [BAND_DIMENSION, time]};
  const {DeckZarrSource} = await layer._loadRuntime();
  layer._source = await DeckZarrSource.open(array);
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  const render = (enabled, selected = variable) =>
    layer.renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable: selected},
      mapState: {},
      idx: 2,
      interactionConfig: {tooltip: {enabled}},
      visible: true
    })[0];
  t.notOk(
    render(true).props.pickable,
    'without Allow hover, the layer leaves hover and clicks to the layers beneath'
  );
  layer.updateLayerVisConfig({allowHover: true});
  t.notOk(render(false).props.pickable, 'respects disabled tooltips');
  t.notOk(
    render(true, {...variable, timeDimension: undefined}).props.pickable,
    'a timeless variable leaves picking to other layers'
  );
  const deck = render(true);
  // The click handler reads the opened source from the layer state, so no GPU is needed.
  deck.state = {source: deck.props.source};
  t.equal(deck.props.idx, 2, 'the normal tooltip lookup can identify the Kepler layer');
  t.ok(deck.props.pickable, 'the temporal Zarr layer can receive a click');
  t.equal(layer.getHoverData({}), null, 'hovering does not start a time series');
  const pick = (coordinate, rendered = deck) => {
    const info = {layer: rendered, picked: true, coordinate, object: 1};
    rendered.onClick(info, {});
    return layer.getHoverData(info.object)?.zarrTimeSeries;
  };
  const query = pick([-8.5, 0.5]);
  t.ok(query, 'maps a wrapped longitude to the native cell');
  layer.updateLayerVisConfig({dimensionIndexes: {band: 0}});
  t.deepEqual(query.fixedDimensions, ['band = 1'], 'the pin identifies its fixed band');
  t.deepEqual(query.window, {count: 6, total: 6}, 'a short axis is read in full');
  t.deepEqual(
    await query.read(new AbortController().signal),
    [0, 1, 3, 4, 5, 9].map((d, i) => ({x: T0 + d * DAY, y: [0, null, 12, -3, null, 20][i]})),
    'selects one spatial cell and band throughout, preserves signed values and gaps, and sorts by actual timestamps'
  );
  t.notOk(pick([30, 30]), 'an outside coordinate cannot sample a boundary cell');
  const controller = new AbortController();
  controller.abort();
  t.equal(
    await query.read(controller.signal).catch(e => e.name),
    'AbortError',
    'closed pins cancel the read'
  );
  const run = {name: 'band', kind: 'time', size: 2, values: [T0, T0 + DAY]};
  const lead = {
    name: 'time',
    kind: 'duration',
    size: 6,
    units: 'hours',
    values: [0, 2, 1, 4, 5, 9]
  };
  layer.updateLayerVisConfig({
    dimensionIndexes: {band: 1},
    zarrAxis: {kind: 'forecast', referenceTime: run.name, leadTime: lead.name}
  });
  const forecast = render(true, {...variable, timeDimension: run, nonSpatialDims: [run, lead]});
  forecast.state = deck.state;
  const forecastQuery = pick([-8.5, 0.5], forecast);
  t.deepEqual(
    await forecastQuery.read(new AbortController().signal),
    [0, 1, 2, 4, 5, 9].map((hour, i) => ({
      x: T0 + DAY + hour * 3600000,
      y: [0, null, 12, -3, null, 20][i]
    })),
    'the selected forecast run stays fixed while the chart follows valid times, even for out-of-order leads'
  );
  t.end();
});

test('#ZarrLayer -> findVerticalDimension recognizes vertical levels', t => {
  const variable = dims => ({...TEMPERATURE, nonSpatialDims: dims});
  t.equal(
    findVerticalDimension(variable([BAND_DIMENSION, {name: 'depth', size: 3}]))?.name,
    'depth',
    'matches common names'
  );
  t.equal(
    findVerticalDimension(variable([{name: 'z_t', size: 4, standardName: 'depth', kind: 'number'}]))
      ?.name,
    'z_t',
    'matches CF standard names'
  );
  t.notOk(
    findVerticalDimension(variable([{name: 'level', size: 1}])),
    'a single level is no profile'
  );
  t.notOk(
    findVerticalDimension(variable([{name: 'level', size: 3, kind: 'category'}])),
    'categorical levels are not a profile'
  );
  t.notOk(
    findVerticalDimension(variable([{name: 'depth', size: 3}]), 'depth'),
    'the charted time axis is never the profile'
  );
  t.notOk(findVerticalDimension(variable([BAND_DIMENSION, TIME_DIMENSION])), 'other dimensions');
  t.end();
});

test('#ZarrLayer -> pin reads a vertical profile at the clicked cell', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset', visConfig: {allowHover: true}});
  const store = new Map();
  const shape = [3, 2, 2];
  const array = await zarr.create(store, {
    shape,
    chunkShape: [1, 2, 2],
    dtype: 'float32',
    dimensionNames: ['depth', 'y', 'x'],
    attributes: {
      'spatial:dimensions': ['y', 'x'],
      'spatial:transform': [1, 0, 0, 0, -1, 2],
      'spatial:shape': [2, 2],
      'proj:code': 'EPSG:4326'
    },
    codecs: [{name: 'bytes', configuration: {endian: 'little'}}]
  });
  const values = new Float32Array(12).fill(99);
  [4, -9999, -1.5].forEach((value, i) => {
    values[4 * i + 2] = value;
  });
  await zarr.set(array, null, {data: values, shape, stride: [4, 2, 1]});
  const depth = {name: 'depth', size: 3, kind: 'number', units: 'm', values: [50, 0, 10]};
  const variable = {...TEMPERATURE, timeDimension: undefined, nonSpatialDims: [depth]};
  const {DeckZarrSource} = await layer._loadRuntime();
  layer._source = await DeckZarrSource.open(array);
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  const rendered = layer.renderLayer({
    data: {metadata: MOCK_ZARR_DATASET.metadata, variable},
    mapState: {},
    idx: 0,
    interactionConfig: {tooltip: {enabled: true}},
    visible: true
  })[0];
  t.ok(rendered.props.pickable, 'a variable with only vertical levels can still be pinned');
  const deck = rendered;
  // The click handler reads the opened source from the layer state, so no GPU is needed.
  deck.state = {source: deck.props.source};
  const info = {layer: deck, picked: true, coordinate: [0.5, 0.5], object: 1};
  deck.onClick(info, {});
  const hover = layer.getHoverData(info.object);
  t.notOk(hover.zarrTimeSeries, 'no time series without a time axis');
  t.equal(hover.zarrProfile.kind, 'profile', 'attaches a profile');
  t.equal(hover.zarrProfile.units, 'm', 'keeps the vertical units');
  t.deepEqual(
    await hover.zarrProfile.read(new AbortController().signal),
    [
      {x: 0, y: null},
      {x: 10, y: -1.5},
      {x: 50, y: 4}
    ],
    'orders levels by coordinate and keeps NoData as a gap'
  );
  t.end();
});

test('#ZarrLayer -> getTimeWindow bounds long time series around the displayed step', t => {
  t.deepEqual(getTimeWindow(6, 3, 10), {start: 0, stop: 6}, 'short axes are read in full');
  t.deepEqual(getTimeWindow(100, 50, 10), {start: 45, stop: 55}, 'centres on the displayed step');
  t.deepEqual(getTimeWindow(100, 2, 10), {start: 0, stop: 10}, 'clamps at the start');
  t.deepEqual(getTimeWindow(100, 98, 10), {start: 90, stop: 100}, 'clamps at the end');
  t.deepEqual(
    getTimeWindow(100, undefined, 10),
    {start: 0, stop: 10},
    'an unknown step starts at the beginning'
  );
  t.end();
});

test('#ZarrLayer -> getTimeWindow starts long windows on a time chunk boundary', t => {
  const chunks = ({start, stop}, chunk) =>
    Math.floor((stop - 1) / chunk) - Math.floor(start / chunk) + 1;
  const window = getTimeWindow(10000, 5000, 128 * 16, 16);
  t.deepEqual(window, {start: 3984, stop: 6024}, 'moves the start forward onto a chunk boundary');
  t.equal(chunks(window, 16), 128, 'a 128-chunk window reads 128 chunks, not 129');
  t.ok(window.start <= 5000 && 5000 < window.stop, 'keeps the displayed step');
  const end = getTimeWindow(301, 300, 256, 2);
  t.deepEqual(end, {start: 46, stop: 301}, 'clamping at the end keeps the last step');
  t.equal(chunks(end, 2), 128, 'and stays within the chunk budget');
  t.deepEqual(
    getTimeWindow(10000, 5000, 2048, 4096),
    {start: 3976, stop: 6024},
    'a chunk larger than half the window leaves the start unchanged'
  );
  t.end();
});

test('#ZarrLayer -> pin reads each time chunk once, at most four per request', async t => {
  const layer = new ZarrLayer({
    dataId: 'zarr-dataset',
    visConfig: {dimensionIndexes: {time: 301}, allowHover: true}
  });
  const shape = [600, 2, 2];
  const array = await zarr.create(new Map(), {
    shape,
    chunkShape: [2, 2, 2],
    dtype: 'float32',
    dimensionNames: ['time', 'y', 'x'],
    attributes: {
      'spatial:dimensions': ['y', 'x'],
      'spatial:transform': [1, 0, 350, 0, -1, 2],
      'spatial:shape': [2, 2],
      'proj:code': 'EPSG:4326'
    },
    codecs: [{name: 'bytes', configuration: {endian: 'little'}}]
  });
  const values = new Float32Array(2400);
  for (let i = 0; i < 600; i++) values[4 * i + 3] = i;
  await zarr.set(array, null, {data: values, shape, stride: [4, 2, 1]});
  const time = {
    ...TIME_DIMENSION,
    size: 600,
    values: Array.from({length: 600}, (_, i) => T0 + i * DAY)
  };
  const variable = {...TEMPERATURE, timeDimension: time, nonSpatialDims: [time]};
  const runtime = await layer._loadRuntime();
  const reads = [];
  layer._runtime = {
    ...runtime,
    get: (arr, slice, options) => {
      reads.push(slice[0]);
      return runtime.get(arr, slice, options);
    }
  };
  layer._source = await runtime.DeckZarrSource.open(array);
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  const deck = layer
    .renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable},
      mapState: {},
      idx: 0,
      interactionConfig: {tooltip: {enabled: true}},
      visible: true
    })[0];
  // The click handler reads the opened source from the layer state, so no GPU is needed.
  deck.state = {source: deck.props.source};
  const info = {layer: deck, picked: true, coordinate: [-8.5, 0.5], object: 1};
  deck.onClick(info, {});
  const query = layer.getHoverData(info.object)?.zarrTimeSeries;
  const points = await query.read(new AbortController().signal);

  const read = reads.flatMap(({start, stop}) => {
    const first = Math.floor(start / 2);
    return Array.from({length: Math.floor((stop - 1) / 2) - first + 1}, (_, i) => first + i);
  });
  t.ok(
    reads.every(({start, stop}) => Math.floor((stop - 1) / 2) - Math.floor(start / 2) < 4),
    'each request touches at most four chunks'
  );
  t.equal(new Set(read).size, read.length, 'no chunk is downloaded twice');
  t.ok(read.length <= 128, `stays within the chunk budget (${read.length} chunks)`);
  t.equal(query.window.count, points.length, 'the reported window matches the samples read');
  t.ok(
    points.some(point => point.y === 301),
    'the window still includes the displayed step'
  );
  t.ok(
    points.every(point => point.y === (point.x - T0) / DAY),
    'every sample comes from its own time step'
  );
  t.end();
});

test('#ZarrLayer -> renderLayer forwards default and custom map parameters to every slice', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  await layer._loadRuntime();
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  layer._source = {shape: TEMPERATURE.shape};
  const render = mapState =>
    layer.renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable: TEMPERATURE},
      mapState,
      idx: 0,
      gpuFilter: null,
      layerCallbacks: {},
      visible: true
    });

  const [first] = render({});
  t.deepEqual(
    first.props.parameters,
    {depthTest: true, depthMask: false},
    'uses the common 2D depth defaults'
  );
  t.deepEqual(
    render({dragRotate: true})[0].props.parameters,
    {depthTest: true, depthMask: true},
    'uses the common 3D depth defaults'
  );
  first.props.onViewportLoad();
  layer.updateLayerVisConfig({dimensionIndexes: {band: 2}});

  const parameters = {depthTest: false, depthMask: true, blend: false};
  const slices = render({layerParameters: parameters});
  t.equal(slices.length, 2, 'renders the loaded backdrop and the new slice');
  for (const slice of slices) {
    t.deepEqual(
      slice.props.parameters,
      parameters,
      'honors map depth and blending overrides on each slice'
    );
  }
  t.end();
});

test('#ZarrLayer -> explicit axes fetch source slices independently of the shared clock', async t => {
  const band = {...BAND_DIMENSION, values: ['tavg', 'prec', 'tavg', 'snow'], kind: 'category'};
  const variable = {...TEMPERATURE, nonSpatialDims: [TIME_DIMENSION, band]};
  const layer = new ZarrLayer({
    dataId: 'zarr-dataset',
    visConfig: {
      zarrAxis: {kind: 'dimension', dimension: 'band'},
      dimensionIndexes: {time: 1}
    }
  });
  await layer._loadRuntime();
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  layer._source = {shape: variable.shape};
  layer.updateLayerMeta(MOCK_ZARR_DATASET);
  t.equal(
    layer.config.animation.enabled,
    false,
    'does not contribute categorical positions to the global time domain'
  );
  const render = () =>
    layer.renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable},
      animationConfig: {currentTime: T0 + 2 * DAY},
      mapState: {},
      idx: 0,
      gpuFilter: null,
      layerCallbacks: {},
      visible: true
    })[0];
  const first = render();
  layer.updateLayerVisConfig({zarrFrame: 2});
  const next = render();
  t.deepEqual(
    next.props.selection,
    {time: 1, band: 2},
    'duplicate labels keep their distinct array indices and pinned time'
  );
  t.notEqual(next.id, first.id, 'a frame change fetches a different tile slice');
  t.equal(
    render().props.selection,
    next.props.selection,
    'unchanged frames reuse cached selection'
  );
  layer.updateLayerVisConfig({zarrFrame: 100});
  t.deepEqual(
    render().props.selection,
    {time: 1, band: 3},
    'out of range saved frames clamp safely'
  );
  layer.updateLayerVisConfig({zarrFrame: NaN});
  t.deepEqual(render().props.selection, {time: 1, band: 0}, 'invalid frames use the first slice');
  t.end();
});

test('#ZarrLayer -> a month axis retains year, day and band pins', t => {
  const variable = {
    ...TEMPERATURE,
    nonSpatialDims: [
      {name: 'year', size: 2, values: [2023, 2024]},
      {name: 'month', size: 2, values: [1, 2]},
      {name: 'day', size: 2, values: [28, 29]},
      BAND_DIMENSION
    ],
    timeDimension: undefined
  };
  const axis = getZarrAxis(variable, {kind: 'dimension', dimension: 'month'});
  t.deepEqual(
    getZarrSelection({
      variable,
      axis,
      frameIndex: 1,
      dimensionIndexes: {year: 1, day: 1, band: 3}
    }),
    {year: 1, month: 1, day: 1, band: 3},
    'only the selected month varies while the other dimensions remain pinned'
  );
  t.end();
});

test('#ZarrLayer -> save/load and duplication retain axes and pins; old maps keep automatic time', t => {
  const zarrAxis = {kind: 'dimension', dimension: 'time'};
  const layer = new ZarrLayer({
    dataId: 'zarr-dataset',
    visConfig: {
      zarrAxis,
      zarrFrame: 1,
      dimensionIndexes: {band: 2},
      rescale: [0, 1]
    }
  });
  const state = {
    ...InitialState,
    visState: {
      ...InitialState.visState,
      datasets: {'zarr-dataset': MOCK_ZARR_DATASET},
      layers: [layer],
      layerOrder: [layer.id],
      layerData: [layer.formatLayerData({'zarr-dataset': MOCK_ZARR_DATASET})]
    }
  };
  const saved = SchemaManager.getConfigToSave(state);
  const parsed = SchemaManager.parseSavedConfig(saved).visState.layers[0];
  const restored = validateLayerWithData(
    MOCK_ZARR_DATASET,
    parsed,
    InitialState.visState.layerClasses
  );
  t.deepEqual(restored.config.visConfig.zarrAxis, zarrAxis, 'saves the selected dimension axis');
  t.equal(restored.config.visConfig.zarrFrame, 1, 'restores the selected frame');
  t.deepEqual(
    restored.config.visConfig.dimensionIndexes,
    {band: 2},
    'restores other pinned dimensions'
  );
  const duplicated = duplicateLayerUpdater(state.visState, {id: layer.id});
  const copy = duplicated.layers.find(candidate => candidate.id !== layer.id);
  t.deepEqual(copy.config.visConfig.zarrAxis, zarrAxis, 'duplicates the selected axis');
  t.equal(copy.config.visConfig.zarrFrame, 1, 'duplicates the selected frame');
  t.deepEqual(copy.config.visConfig.dimensionIndexes, {band: 2}, 'duplicates pinned dimensions');
  for (const candidate of [restored, copy]) {
    candidate.updateLayerMeta(MOCK_ZARR_DATASET);
    t.deepEqual(candidate.config.visConfig.rescale, [0, 1], 'retains an explicit 0-1 color range');
    const {zarrAxis: axisConfig, zarrFrame, dimensionIndexes} = candidate.config.visConfig;
    t.deepEqual(
      getZarrSelection({
        variable: TEMPERATURE,
        axis: getZarrAxis(TEMPERATURE, axisConfig, dimensionIndexes),
        frameIndex: zarrFrame,
        dimensionIndexes
      }),
      {time: 1, band: 2},
      'the restored or duplicated layer selects the original raster slice'
    );
  }
  delete parsed.config.visConfig.zarrAxis;
  delete parsed.config.visConfig.zarrFrame;
  const legacy = validateLayerWithData(
    MOCK_ZARR_DATASET,
    parsed,
    InitialState.visState.layerClasses
  );
  legacy.updateLayerMeta(MOCK_ZARR_DATASET);
  t.equal(legacy.config.animation.enabled, true, 'old configs still enable the shared timeline');
  t.deepEqual(
    legacy.config.animation.timeSteps,
    TIME_DIMENSION.values,
    'retains the existing time steps'
  );
  layer.updateLayerVisConfig({zarrVariable: 'precipitation', rescale: null});
  layer.updateLayerMeta(MOCK_ZARR_DATASET);
  const automaticConfig = SchemaManager.parseSavedConfig(SchemaManager.getConfigToSave(state))
    .visState.layers[0];
  const automaticRestored = validateLayerWithData(
    MOCK_ZARR_DATASET,
    automaticConfig,
    InitialState.visState.layerClasses
  );
  const automaticCopy = duplicateLayerUpdater(state.visState, {id: layer.id}).layers.find(
    candidate => candidate.id !== layer.id
  );
  for (const candidate of [automaticRestored, automaticCopy]) {
    candidate.updateLayerMeta(MOCK_ZARR_DATASET);
    t.equal(
      candidate.config.visConfig.rescale,
      null,
      'retains automatic sampling on save/load and duplication'
    );
  }
  t.end();
});

test('#ZarrLayer -> URL-only saved maps refetch metadata and restore variable and timeline settings', async t => {
  const originalFetch = globalThis.fetch;
  const url = 'https://example.com/saved-forecast.zarr';
  const array = {
    zarr_format: 2,
    shape: [3, 4, 2, 2],
    chunks: [1, 1, 2, 2],
    dtype: '<f8',
    compressor: null,
    fill_value: null,
    order: 'C',
    filters: null
  };
  const attrs = {
    _ARRAY_DIMENSIONS: ['time', 'band', 'y', 'x'],
    'spatial:dimensions': ['y', 'x'],
    'spatial:transform': [1, 0, 0, 0, -1, 2],
    'spatial:shape': [2, 2],
    'proj:code': 'EPSG:4326',
    actual_range: [0, 100]
  };
  const consolidated = {
    zarr_consolidated_format: 1,
    metadata: {
      '.zgroup': {zarr_format: 2},
      '.zattrs': {},
      'temperature/.zarray': array,
      'temperature/.zattrs': attrs,
      'precipitation/.zarray': array,
      'precipitation/.zattrs': attrs,
      'time/.zarray': {...array, shape: [3], chunks: [3]},
      'time/.zattrs': {_ARRAY_DIMENSIONS: ['time'], units: 'days since 2020-01-27'}
    }
  };
  let metadataRequests = 0;
  globalThis.fetch = async request => {
    if (request.url === `${url}/.zmetadata`) {
      metadataRequests++;
      return new Response(JSON.stringify(consolidated));
    }
    if (request.url === `${url}/time/0`) {
      return new Response(new Float64Array([0, 1, 2]).buffer);
    }
    return new Response(null, {status: 404});
  };
  try {
    const metadata = await getZarrMetadata(url, {variable: 'temperature'});
    const dataset = {...MOCK_ZARR_DATASET, metadata};
    const layer = new ZarrLayer({
      dataId: dataset.id,
      visConfig: {
        zarrVariable: 'precipitation',
        zarrAxis: {kind: 'dimension', dimension: 'time'},
        zarrFrame: 2,
        dimensionIndexes: {band: 1},
        rescale: [10, 80]
      }
    });
    const saved = SchemaManager.save({
      ...InitialState,
      visState: {
        ...InitialState.visState,
        datasets: {[dataset.id]: dataset},
        layers: [layer],
        layerOrder: [layer.id]
      }
    });
    t.deepEqual(
      saved.datasets[0].data.metadata,
      {url, variable: 'temperature'},
      'stores the default source separately from the layer selection'
    );
    const loaded = SchemaManager.load(JSON.parse(JSON.stringify(saved)));
    const workingFetch = globalThis.fetch;
    for (const failure of ['network', 'missing store']) {
      globalThis.fetch = async () => {
        if (failure === 'network') throw new Error('Store unavailable');
        return new Response(null, {status: 404});
      };
      const failedTask = createNewDataEntry(loaded.datasets[0]);
      try {
        await new Promise((resolve, reject) => {
          failedTask.run(
            (effect, onSuccess, onError) => effect(onSuccess, onError),
            resolve,
            reject
          );
        });
        t.fail(`${failure}: must not restore an empty dataset`);
      } catch (error) {
        t.ok(error instanceof Error, `${failure}: reaches the dataset task error handler`);
      }
    }
    globalThis.fetch = workingFetch;
    const task = createNewDataEntry(loaded.datasets[0]);
    const restoredDataset = await new Promise((resolve, reject) => {
      task.run((effect, onSuccess, onError) => effect(onSuccess, onError), resolve, reject);
    });
    t.equal(
      metadataRequests,
      2,
      'reload fetches fresh metadata instead of relying on the in-memory cache'
    );
    t.equal(
      restoredDataset.metadata.variable,
      'temperature',
      'restores the dataset default variable'
    );
    t.deepEqual(
      restoredDataset.metadata.timeDimension.values,
      TIME_DIMENSION.values,
      'rebuilds decoded time coordinates'
    );
    t.equal(restoredDataset.metadata.variables.length, 2, 'rebuilds the variable picker');
    const restored = validateLayerWithData(
      restoredDataset,
      loaded.config.visState.layers[0],
      InitialState.visState.layerClasses
    );
    const data = restored.formatLayerData({[restoredDataset.id]: restoredDataset});
    t.equal(data.variable.path, 'precipitation', 'restores the layer variable override');
    t.deepEqual(restored.config.visConfig.rescale, [10, 80], 'keeps the user color range');
    t.deepEqual(
      getZarrSelection({
        variable: data.variable,
        axis: getZarrAxis(data.variable, restored.config.visConfig.zarrAxis),
        frameIndex: restored.config.visConfig.zarrFrame,
        dimensionIndexes: restored.config.visConfig.dimensionIndexes
      }),
      {time: 2, band: 1},
      'restores the axis, frame and dimension pins against refreshed metadata'
    );
  } finally {
    globalThis.fetch = originalFetch;
    t.end();
  }
});

test('#ZarrLayer -> switching axes reconciles the global animation domain', t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  const datasets = {'zarr-dataset': MOCK_ZARR_DATASET};
  const data = layer.formatLayerData(datasets);
  let state = {
    ...InitialState.visState,
    datasets,
    layers: [layer],
    layerOrder: [layer.id],
    layerData: [data],
    animationConfig: {
      ...InitialState.visState.animationConfig,
      domain: [T0, T0 + 2 * DAY],
      currentTime: T0,
      timeSteps: TIME_DIMENSION.values
    }
  };
  state = layerVisConfigChangeUpdater(state, {
    oldLayer: state.layers[0],
    newVisConfig: {
      zarrAxis: {kind: 'dimension', dimension: 'band'},
      zarrFrame: 0
    }
  });
  t.equal(
    state.animationConfig.domain,
    null,
    'removes an explicit dimension from the global clock'
  );
  state = layerVisConfigChangeUpdater(state, {
    oldLayer: state.layers[0],
    newVisConfig: {zarrAxis: {kind: 'auto'}}
  });
  t.deepEqual(
    state.animationConfig.domain,
    [T0, T0 + 2 * DAY],
    'restores automatic time when selected'
  );
  state = layerVisConfigChangeUpdater(state, {
    oldLayer: state.layers[0],
    newVisConfig: {zarrVariable: 'precipitation'}
  });
  t.equal(
    state.animationConfig.domain,
    null,
    'clears the clock when switching to a timeless variable'
  );
  t.end();
});

test('#ZarrLayer -> getZarrMaxZoom', t => {
  // A CarbonPlan pyramid: 128px for the whole world at the coarsest level,
  // doubling to 4096px. Levels are listed finest first.
  const levels = [4096, 2048, 1024, 512, 256, 128].map(size => ({shape: [size, size]}));

  t.equal(getZarrMaxZoom(levels, 0), 2, 'should match the 512px world at zoom 0');
  t.equal(getZarrMaxZoom(levels, 1), 3, 'should take one level per zoom');
  t.equal(getZarrMaxZoom(levels, 3), 5, 'should reach the finest level');
  t.equal(getZarrMaxZoom(levels, 9), 5, 'should not ask for a level the pyramid lacks');
  t.equal(getZarrMaxZoom(levels, -4), 0, 'should not ask for a level below the coarsest');

  t.equal(getZarrMaxZoom(levels, undefined), undefined, 'should defer without a map zoom');
  t.equal(
    getZarrMaxZoom([{shape: [256, 256]}], 4),
    undefined,
    'should defer when there is nothing to choose between'
  );

  t.end();
});

test('#ZarrLayer -> renderLayer caps the level only for a web mercator pyramid', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  await layer._loadRuntime();
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  layer._source = {shape: [3, 4, 256, 256]};

  const render = metadata =>
    layer.renderLayer({
      data: {metadata, variable: TEMPERATURE},
      mapState: {zoom: 1},
      idx: 0,
      gpuFilter: null,
      layerCallbacks: {},
      visible: true
    })[0];

  const levels = [1024, 512, 256, 128].map(size => ({
    path: String(size),
    shape: [size, size],
    chunks: [128, 128]
  }));

  // deck.gl's own default, i.e. no cap.
  t.equal(
    render({...MOCK_ZARR_DATASET.metadata, levels}).props.maxZoom,
    null,
    'should leave the level to the renderer for an ordinary pyramid'
  );
  t.equal(
    render({...MOCK_ZARR_DATASET.metadata, levels, webMercatorPyramid: true}).props.maxZoom,
    3,
    'should tie the level to the map zoom for a web mercator pyramid'
  );

  t.end();
});

test('#ZarrLayer -> variable switches use the selected grid and pyramid zoom limits', async t => {
  const variable = (path, sizes, webMercatorPyramid) => ({
    ...PRECIPITATION,
    path,
    spatialMetadata: {
      crs: {code: webMercatorPyramid ? 'EPSG:3857' : 'EPSG:4326'},
      axes: webMercatorPyramid ? ['y', 'x'] : ['lat', 'lon'],
      xAxisIndex: 1,
      yAxisIndex: 0,
      levels: sizes.map(size => ({path: String(size), shape: [size, size], chunks: [128, 128]})),
      webMercatorPyramid
    }
  });
  const large = variable('large', [1024, 512, 256, 128], true);
  const small = variable('small', [512, 256], true);
  const plain = variable('plain', [256], false);
  const metadata = {
    ...MOCK_ZARR_DATASET.metadata,
    ...large.spatialMetadata,
    variable: large.path,
    variables: [large, small, plain]
  };
  const datasets = {'zarr-dataset': {...MOCK_ZARR_DATASET, metadata}};
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  await layer._loadRuntime();
  const render = selected => {
    layer.updateLayerVisConfig({zarrVariable: selected.path});
    const data = layer.formatLayerData(datasets);
    t.equal(layer.meta.crs, selected.spatialMetadata.crs.code, 'updates the layer CRS');
    t.deepEqual(
      data.metadata.levels,
      selected.spatialMetadata.levels,
      'updates the resolution levels'
    );
    t.deepEqual(data.metadata.axes, selected.spatialMetadata.axes, 'updates the spatial axes');
    layer._sourceKey = `${metadata.url}#${selected.path}`;
    layer._source = {shape: selected.shape};
    return layer.renderLayer({data, mapState: {zoom: 1}, visible: true})[0];
  };
  t.equal(render(large).props.maxZoom, 3, 'uses the default pyramid zoom limit');
  t.equal(render(small).props.maxZoom, 1, 'uses the smaller pyramid zoom limit after switching');
  t.equal(render(plain).props.maxZoom, null, 'clears the pyramid limit for a plain grid');
  t.equal(render(large).props.maxZoom, 3, 'restores the original pyramid limit');
  t.equal(metadata.variable, large.path, 'does not change the shared dataset default');
  t.deepEqual(
    metadata.levels,
    large.spatialMetadata.levels,
    'does not change the shared dataset grid'
  );
  t.end();
});

test('#ZarrLayer -> renderLayer holds the loaded slice while the next one loads', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  await layer._loadRuntime();
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  layer._source = {shape: [3, 4, 256, 256]};

  const render = () =>
    layer.renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable: TEMPERATURE},
      mapState: {},
      idx: 0,
      gpuFilter: null,
      layerCallbacks: {},
      visible: true
    });

  const first = render();
  t.equal(first.length, 1, 'should render one layer before any slice has loaded');

  // deck reports every tile in the viewport is in.
  first[0].props.onViewportLoad();

  layer.updateLayerVisConfig({dimensionIndexes: {band: 2}});
  const second = render();

  t.equal(second.length, 2, 'should keep the loaded slice while the next one loads');
  t.deepEqual(
    second[0].props.selection,
    {time: 0, band: 0},
    'should draw the loaded slice underneath'
  );
  t.deepEqual(second[1].props.selection, {time: 0, band: 2}, 'should draw the new slice on top');
  t.notOk(second[0].props.onViewportLoad, 'should not let the backdrop retire itself');

  second[1].props.onViewportLoad();
  const third = render();

  t.equal(third.length, 1, 'should drop the backdrop once the new slice has loaded');
  t.deepEqual(third[0].props.selection, {time: 0, band: 2}, 'should keep the new slice');

  t.end();
});

test('#ZarrLayer -> renderLayer forwards the pyramid description to the renderer', async t => {
  // A pyramid keeps its levels under a shared parent, so a variable's identity
  // is the group plus the array name while the node opened is the group.
  const pyramid = {
    ...PRECIPITATION,
    path: 'pyramid/qtot',
    name: 'qtot',
    displayName: 'qtot',
    nodePath: 'pyramid',
    geoAttrs: {
      'spatial:dimensions': ['y', 'x'],
      'proj:code': 'EPSG:4326',
      multiscales: {
        layout: [
          {
            asset: '0/qtot',
            'spatial:transform': [1, 0, -180, 0, -1, 90],
            'spatial:shape': [180, 360]
          },
          {
            asset: '1/qtot',
            'spatial:transform': [2, 0, -180, 0, -2, 90],
            'spatial:shape': [90, 180]
          }
        ]
      }
    }
  };

  const array = shape => ({
    zarr_format: 2,
    shape,
    chunks: [90, 180],
    dtype: '<f4',
    compressor: null,
    fill_value: null,
    order: 'C',
    filters: null
  });
  const attrs = {_ARRAY_DIMENSIONS: ['y', 'x']};
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async request =>
    request.url.endsWith('/.zmetadata')
      ? new Response(
          JSON.stringify({
            zarr_consolidated_format: 1,
            metadata: {
              '.zgroup': {zarr_format: 2},
              'pyramid/.zgroup': {zarr_format: 2},
              'pyramid/0/qtot/.zarray': array([180, 360]),
              'pyramid/0/qtot/.zattrs': attrs,
              'pyramid/1/qtot/.zarray': array([90, 180]),
              'pyramid/1/qtot/.zattrs': attrs
            }
          })
        )
      : new Response(null, {status: 404});
  try {
    const layer = new ZarrLayer({dataId: 'zarr-dataset'});
    const metadata = {...MOCK_ZARR_DATASET.metadata, url: 'https://example.com/pyramid.zarr'};
    const render = onRedrawNeeded =>
      layer.renderLayer({
        data: {metadata, variable: pyramid},
        mapState: {},
        idx: 0,
        gpuFilter: null,
        layerCallbacks: {onRedrawNeeded},
        visible: true
      });
    await new Promise(resolve => {
      t.deepEqual(render(resolve), [], 'should draw nothing until the source opens');
    });
    const [deckLayer] = render();

    t.deepEqual(
      deckLayer?.props.source.levels.map(level => level.path),
      ['/pyramid/0/qtot', '/pyramid/1/qtot'],
      'should hand the renderer every level of the pyramid'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  t.end();
});

test('#ZarrLayer -> renderLayer keeps its deck props stable across redraws', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});
  await layer._loadRuntime();
  layer._sourceKey = `${MOCK_ZARR_DATASET.metadata.url}#temperature`;
  layer._source = {shape: [3, 4, 256, 256]};

  const render = () =>
    layer.renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable: TEMPERATURE},
      mapState: {},
      idx: 0,
      gpuFilter: null,
      layerCallbacks: {},
      visible: true
    })[0];

  const [first, second] = [render(), render()];

  // kepler rebuilds its deck layers on every pan frame. deck compares these
  // props by reference, and a change makes RasterTileLayer rebuild its inner
  // TileLayer, which re-runs the CPU colormap over every visible tile.
  t.equal(second.id, first.id, 'should keep the same sublayer id');
  t.equal(second.props.selection, first.props.selection, 'should reuse the selection object');
  t.equal(second.props.renderTile, first.props.renderTile, 'should reuse the renderTile callback');
  t.equal(
    second.props.getTileData,
    first.props.getTileData,
    'should reuse the getTileData callback'
  );
  t.equal(second.props.source, first.props.source, 'should reuse the opened source');

  t.end();
});

test('#ZarrLayer -> renderLayer returns nothing before the store opens', t => {
  const layer = new ZarrLayer({dataId: 'zarr-dataset'});

  t.deepEqual(
    layer.renderLayer({data: {metadata: null, variable: null}, mapState: {}}),
    [],
    'should render nothing without metadata'
  );

  t.deepEqual(
    layer.renderLayer({
      data: {metadata: MOCK_ZARR_DATASET.metadata, variable: TEMPERATURE},
      mapState: {globe: {enabled: true}}
    }),
    [],
    'should render nothing in the globe view'
  );

  t.end();
});

test('#ZarrLayer -> rejects cancellation before or during runtime loading', async t => {
  for (const preAborted of [true, false]) {
    const layer = new ZarrLayer({dataId: 'zarr-cancellation'});
    const controller = new AbortController();
    let runtimeCalls = 0;
    let getCalls = 0;
    let releaseRuntime;
    layer._loadRuntime = async () => {
      runtimeCalls++;
      await new Promise(resolve => {
        releaseRuntime = resolve;
      });
      return {
        get: async () => {
          getCalls++;
          return {data: new Float32Array([1, 2])};
        }
      };
    };
    if (preAborted) controller.abort();
    const result = layer
      ._getTileData({}, {sliceSpec: [], width: 2, height: 1, signal: controller.signal})
      .catch(error => error);
    controller.abort();
    releaseRuntime?.();
    t.equal((await result).name, 'AbortError', 'cancelled request rejects with AbortError');
    t.equal(runtimeCalls, preAborted ? 0 : 1, 'pre-aborted request skips runtime loading');
    t.equal(getCalls, 0, 'cancelled request never starts reading chunks');
    t.equal(layer._sampledRange, null, 'cancelled request does not update sampled range');
  }
  t.end();
});

test('#ZarrLayer -> passes cancellation through zarrita to the FetchStore request', async t => {
  const memory = new Map();
  const source = await zarr.create(memory, {
    shape: [1, 2],
    chunkShape: [1, 2],
    dtype: 'float32',
    codecs: [{name: 'bytes', configuration: {endian: 'little'}}]
  });
  await zarr.set(source, null, {data: new Float32Array([1, 2]), shape: [1, 2], stride: [2, 1]});
  let pending = false;
  let chunkRequest;
  let startRequest;
  let releaseRequest;
  const started = new Promise(resolve => {
    startRequest = resolve;
  });
  const store = new zarr.FetchStore('https://example.com/', {
    fetch: async request => {
      const bytes = memory.get(new URL(request.url).pathname);
      if (!bytes) return new Response(null, {status: 404});
      if (!pending || request.url.endsWith('zarr.json')) return new Response(bytes);
      chunkRequest = request;
      startRequest();
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(request.signal.reason);
        request.signal.addEventListener('abort', onAbort, {once: true});
        releaseRequest = () => {
          request.signal.removeEventListener('abort', onAbort);
          resolve(new Response(bytes));
        };
      });
    }
  });
  const arr = await zarr.open(store, {kind: 'array'});
  const layer = new ZarrLayer({dataId: 'zarr-cancellation'});
  layer._loadRuntime = async () => ({get: zarr.get});
  const options = {sliceSpec: [null, null], width: 2, height: 1};
  const tile = await layer._getTileData(arr, options);
  t.deepEqual(Array.from(tile.values), [1, 2], 'normal requests decode values');
  t.equal(tile.byteLength, 8, 'normal requests preserve byte accounting');
  pending = true;
  const controller = new AbortController();
  const result = layer
    ._getTileData(arr, {...options, signal: controller.signal})
    .catch(error => error);
  await started;
  controller.abort();
  t.ok(chunkRequest.signal.aborted, 'the underlying fetch request receives the abort');
  releaseRequest();
  t.equal(
    (await result).name,
    'AbortError',
    'in-flight cancellation rejects instead of returning a tile'
  );
  t.end();
});

test('#ZarrLayer -> preserves genuine read errors and rejects late cancelled results', async t => {
  const layer = new ZarrLayer({dataId: 'zarr-cancellation'});
  const readError = new Error('chunk read failed');
  layer._loadRuntime = async () => ({
    get: async () => {
      throw readError;
    }
  });
  const options = {sliceSpec: [], width: 2, height: 1};
  t.equal(
    await layer._getTileData({}, options).catch(error => error),
    readError,
    'genuine errors reach deck unchanged'
  );
  const controller = new AbortController();
  layer._tileContext = {...layer._tileContext, needsSampling: true};
  layer._loadRuntime = async () => ({
    get: async () => {
      // A decoder already running may finish even though the fetch signal was aborted.
      controller.abort();
      return {data: new Float32Array([1, 2])};
    }
  });
  const result = await layer
    ._getTileData({}, {...options, signal: controller.signal})
    .catch(error => error);
  t.equal(result.name, 'AbortError', 'late cancelled decode results are rejected');
  t.equal(layer._sampledRange, null, 'late cancelled results do not update sampled range');
  t.end();
});
