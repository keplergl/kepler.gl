// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// @ts-nocheck
import {act} from '@testing-library/react';
import {preparePreviewFrame, renderPreviewFrame} from './render-preview-frame';
import {compositeVideoAnnotations} from './video-annotation-overlay';
import {calculateLayerData} from '@kepler.gl/reducers';
import {MapSplitMode} from '@kepler.gl/constants';

let mockModalProps;
jest.mock('./export-video-modal', () => ({
  __esModule: true,
  default: () => props => {
    mockModalProps = props;
    return null;
  }
}));
jest.mock('./video-annotation-overlay', () => ({
  compositeVideoAnnotations: jest.fn(async () => undefined)
}));
jest.mock('../annotations/annotation-readout', () => ({getAnnotationReadoutValues: () => ({})}));
jest.mock('./hubble-utils', () => ({
  getAnimatableFilters: data => data.visState.filters,
  isDualViewMode: jest.requireActual('./hubble-utils').isDualViewMode
}));
jest.mock('@kepler.gl/table', () => ({copyTable: table => ({...table})}));
jest.mock('@kepler.gl/reducers', () => ({
  calculateLayerData: jest.fn(layer => ({layer, layerData: {owner: layer}}))
}));
jest.mock('@kepler.gl/utils', () => ({
  getAnimatedVisibility: jest.requireActual('../../../utils/src/layer-visibility')
    .getAnimatedVisibility,
  applyFiltersToDatasets: (_ids, datasets) => datasets,
  cameraForMap: camera => camera,
  getCameraTourDuration: tour => tour?.duration || 0,
  evaluateCameraTour: (_tour, time) => ({longitude: time / 1000, latitude: 20, zoom: 4})
}));
jest.mock('@kepler.gl/deckgl-layers', () => ({
  getGlobeClearColor: () => [1, 2, 3],
  drawStarsBackground: jest.fn()
}));

class TestLayer {
  isValid = true;
  id;
  config;
  meta = {};
  cache = [];
  read = () => {
    this.cache.push('read');
    return this.config.label;
  };
  constructor(config) {
    this.id = config.id;
    this.config = config;
  }
}
function fixture() {
  return {
    mapState: {longitude: 1, latitude: 20, zoom: 4, width: 1000, height: 700},
    mapStyle: {},
    visState: {
      layers: [new TestLayer({id: 'points', label: 'Points', animation: {enabled: true}})],
      layerData: [],
      datasets: {data: {filteredIndex: [0, 1]}},
      filters: [],
      animationConfig: {currentTime: 100},
      cameraTour: {duration: 1000},
      effects: [{clone: () => ({parameters: {strength: 1}})}],
      annotations: [{id: 'label', isVisible: true}]
    }
  };
}
const size = {width: 1000, height: 700};
const renderOptions = {mapboxApiAccessToken: ''};
let draw;
let pixelRatio;
beforeEach(() => {
  jest.clearAllMocks();
  mockModalProps = undefined;
  pixelRatio = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  draw = jest.fn();
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({drawImage: draw, fillRect: jest.fn()});
  jest
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/png;base64,cHJldmlldw==');
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  Object.defineProperty(window, 'devicePixelRatio', pixelRatio);
});

function frame() {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const layer = {isLoaded: false};
  const panel = {
    props: {mapData: mockModalProps, exportVideoWidth: 500},
    state: {
      viewState: mockModalProps.mapState,
      adapter: {deck: {props: {layers: [layer]}, redraw: jest.fn()}}
    },
    _getContainer: () => ({width: 500, height: 350})
  };
  const map = {
    getCanvas: () => canvas,
    isStyleLoaded: () => true,
    areTilesLoaded: jest.fn(() => false)
  };
  return {canvas, panel, layer, map};
}

test('shares dataset payloads while isolating layer ownership, table settings and requested clocks', () => {
  const live = fixture();
  const snapshot = preparePreviewFrame(live, {...size, dataTime: 250, cameraTimeMs: 500});
  expect(snapshot.mapState.longitude).toBe(0.5);
  expect(snapshot.visState.animationConfig.currentTime).toBe(250);
  snapshot.visState.layers[0].read();
  expect(snapshot.visState.effects).toBe(live.visState.effects);
  expect(snapshot.visState.datasets.data.filteredIndex).toBe(
    live.visState.datasets.data.filteredIndex
  );
  snapshot.visState.datasets.data.filteredIndex = [2];
  expect(live.visState.layers[0].cache).toEqual([]);
  expect(live.visState.datasets.data.filteredIndex).toEqual([0, 1]);
  expect(live.mapState.longitude).toBe(1);
  expect(live.visState.animationConfig.currentTime).toBe(100);
  expect(snapshot.visState.layers[0].config.animation.currentTime).toBe(250);
  expect(live.visState.layers[0].config.animation.currentTime).toBeUndefined();
  expect(snapshot.visState.layerData[0].owner).toBe(snapshot.visState.layers[0]);
  expect(calculateLayerData).toHaveBeenCalled();
});

test('updates every time filter without changing the live filter windows', () => {
  const live = fixture();
  live.visState.filters = ['first', 'second'].map(id => ({
    id,
    dataId: ['data'],
    value: [100, 150],
    animationWindow: 'free'
  }));
  const snapshot = preparePreviewFrame(live, {...size, dataTime: 250});
  expect(snapshot.visState.filters.map(filter => filter.value)).toEqual([
    [200, 250],
    [200, 250]
  ]);
  expect(live.visState.filters[0].value).toEqual([100, 150]);
  expect(live.visState.filters[1].value).toEqual([100, 150]);
});

test.each([
  {width: 0},
  {height: NaN},
  {width: 9000},
  {dataTime: Infinity},
  {cameraTimeMs: -1},
  {cameraTimeMs: 1001}
])('rejects invalid frame requests: %p', invalid => {
  expect(() => preparePreviewFrame(fixture(), {...size, ...invalid})).toThrow(/Preview/);
});

test('selects a valid zero-width time window for a point preview', () => {
  const live = fixture();
  live.visState.filters = [
    {id: 'time', dataId: ['data'], value: [100, 150], animationWindow: 'point'}
  ];
  const snapshot = preparePreviewFrame(live, {...size, dataTime: 250});
  expect(snapshot.visState.filters[0].value).toEqual([250, 250]);
  expect(live.visState.filters[0].value).toEqual([100, 150]);
});

test.each([
  [1999, [1000, 1999]],
  [2000, [2000, 2999]],
  [2500, [2000, 2999]]
])('keeps interval preview at %s within its histogram bin', (dataTime, expected) => {
  const live = fixture();
  live.visState.filters = [
    {
      id: 'time',
      dataId: ['data'],
      value: [1000, 1999],
      animationWindow: 'interval',
      plotType: {interval: 'second'},
      timeBins: {
        data: {
          second: [
            {x0: 1000, x1: 2000},
            {x0: 2000, x1: 3000}
          ]
        }
      }
    }
  ];
  const snapshot = preparePreviewFrame(live, {...size, dataTime});
  expect(snapshot.visState.filters[0].value).toEqual(expected);
  expect(live.visState.filters[0].value).toEqual([1000, 1999]);
});

test('waits for committed export buffers, layers and basemap and normalizes bounded pixel rounding', async () => {
  const live = fixture();
  let result;
  await act(async () => {
    result = renderPreviewFrame(live, {...size, dataTime: 250, cameraTimeMs: 500}, renderOptions);
  });
  const {canvas, panel, layer, map} = frame();
  const callbacks = mockModalProps.framePreview;
  callbacks.onRender(panel, map);
  expect(draw).not.toHaveBeenCalled();
  callbacks.onReady(panel);
  callbacks.onRender(panel, map);
  expect(draw).not.toHaveBeenCalled();
  map.areTilesLoaded.mockReturnValue(true);
  callbacks.onRender(panel, map);
  expect(draw).not.toHaveBeenCalled();
  layer.isLoaded = true;
  // A Deck render can precede MapLibre's labels even after all resources load.
  callbacks.onRender(panel);
  expect(draw).not.toHaveBeenCalled();
  canvas.width = 540;
  callbacks.onRender(panel, map);
  expect(draw).not.toHaveBeenCalled();
  canvas.width = size.width - 1;
  canvas.height = size.height - 2;
  await act(async () => {
    callbacks.onRender(panel, map);
    await result;
  });
  expect(draw).toHaveBeenCalledWith(canvas, 0, 0, size.width, size.height);
  expect(compositeVideoAnnotations).toHaveBeenCalledWith(
    expect.objectContaining(size),
    expect.objectContaining({
      mapState: panel.state.viewState,
      animationTimeMs: 500,
      annotations: live.visState.annotations,
      width: 500,
      height: 350
    }),
    expect.any(AbortSignal)
  );
  await expect(result).resolves.toEqual({...size, data: 'cHJldmlldw==', mimeType: 'image/png'});
  expect(Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')).toEqual(pixelRatio);
  expect(live.visState.animationConfig.currentTime).toBe(100);
});

test('draws the globe basemap credits onto the still before its annotations', async () => {
  const live = fixture();
  live.mapState.globe = {enabled: true, config: {basemap: true}};
  const fillText = jest.fn();
  jest.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
    drawImage: draw,
    fillRect: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    measureText: text => ({width: text.length}),
    fillText
  });
  let result;
  await act(async () => {
    result = renderPreviewFrame(live, size, renderOptions);
  });
  const {canvas, panel} = frame();
  panel.getAttributions = () => [{label: 'Host provider', href: 'https://example.com'}];
  panel.previewRef = {current: {areLayersLoaded: () => true, getCanvas: () => canvas}};
  await act(async () => {
    mockModalProps.framePreview.onReady(panel);
    mockModalProps.framePreview.onRender(panel);
    await result;
  });
  expect(fillText.mock.calls.map(([text]) => text)).toEqual(['Host provider']);
  expect(fillText.mock.invocationCallOrder[0]).toBeLessThan(
    compositeVideoAnnotations.mock.invocationCallOrder[0]
  );
});

test('captures the complete Dual View frame and both annotation cameras', async () => {
  const live = fixture();
  live.mapState = {...live.mapState, isSplit: true, mapSplitMode: MapSplitMode.DUAL_MAP};
  let result;
  await act(async () => {
    result = renderPreviewFrame(live, size, renderOptions);
  });
  const {canvas, panel} = frame();
  const annotationFrame = {
    annotations: live.visState.annotations,
    mapState: live.mapState,
    rightMapState: {...live.mapState, longitude: 100}
  };
  panel.getAnnotationFrame = () => annotationFrame;
  let bothPanesReady = false;
  panel.previewRef = {
    current: {
      onAfterRender: capture => {
        if (bothPanesReady) capture();
      },
      getCompositeCanvas: () => canvas
    }
  };
  const {onReady, onRender} = mockModalProps.framePreview;
  await act(async () => {
    onReady(panel);
    onRender(panel);
  });
  expect(draw).not.toHaveBeenCalled();
  await act(async () => {
    bothPanesReady = true;
    onRender(panel);
    await result;
  });
  expect(draw).toHaveBeenCalledWith(canvas, 0, 0, size.width, size.height);
  expect(compositeVideoAnnotations).toHaveBeenCalledWith(
    expect.objectContaining(size),
    annotationFrame,
    expect.any(AbortSignal)
  );
});

test('preserves omitted camera/data clocks and cancels without leaving a mount or changed DPR', async () => {
  const live = fixture();
  const controller = new AbortController();
  let result;
  await act(async () => {
    result = renderPreviewFrame(live, size, {...renderOptions, signal: controller.signal});
  });
  expect(mockModalProps.mapState).toEqual(live.mapState);
  expect(mockModalProps.visState.animationConfig).toEqual(live.visState.animationConfig);
  expect(mockModalProps.framePreview.animationTimeMs).toBeUndefined();
  const failure = expect(result).rejects.toThrow('canceled');
  await act(async () => {
    controller.abort();
    await failure;
  });
  expect(document.querySelector('[aria-hidden="true"]')).toBeNull();
  expect(Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')).toEqual(pixelRatio);
});

test('rejects concurrent capture and reports native rendering failures', async () => {
  let result;
  await act(async () => {
    result = renderPreviewFrame(fixture(), size, renderOptions);
  });
  await expect(renderPreviewFrame(fixture(), size, renderOptions)).rejects.toThrow(
    'already rendering'
  );
  const failure = expect(result).rejects.toThrow('Tile request failed');
  await act(async () => {
    mockModalProps.framePreview.onError(new Error('Tile request failed'));
    await failure;
  });
  expect(document.querySelector('[aria-hidden="true"]')).toBeNull();
});

test('times out unfinished rendering with a useful error and releases the request lock', async () => {
  jest.useFakeTimers();
  let result;
  await act(async () => {
    result = renderPreviewFrame(fixture(), size, renderOptions);
  });
  const failure = expect(result).rejects.toThrow('45 seconds');
  await act(async () => {
    jest.advanceTimersByTime(45000);
    await failure;
  });
  expect(document.querySelector('[aria-hidden="true"]')).toBeNull();
  expect(Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')).toEqual(pixelRatio);
});

test('reports visible layer rebuild failures instead of omitting them from the image', () => {
  calculateLayerData.mockImplementationOnce(layer => ({
    layer: {...layer, isValid: false, errorMessage: 'Invalid coordinates'},
    layerData: {}
  }));
  expect(() => preparePreviewFrame(fixture(), size)).toThrow('Invalid coordinates');
});

test('reports visible async Zarr layers as unsupported instead of returning an incomplete frame', () => {
  const live = fixture();
  live.visState.layers[0].type = 'zarr';
  live.visState.layers[0].config.isVisible = true;
  expect(() => preparePreviewFrame(live, size)).toThrow('visible Zarr');
});
