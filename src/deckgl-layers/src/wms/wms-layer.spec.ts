// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {WebMercatorViewport, _GlobeViewport as GlobeViewport} from '@deck.gl/core';

import WMSLayer, {getGlobeVisibleBounds} from './wms-layer';

const SIZE = {width: 800, height: 600};

const globe = (longitude: number, latitude: number, zoom = 0): any =>
  new GlobeViewport({longitude, latitude, zoom, ...SIZE});

const flatMap = (longitude: number, latitude: number, zoom: number): any =>
  new WebMercatorViewport({longitude, latitude, zoom, ...SIZE});

describe('getGlobeVisibleBounds', () => {
  test('covers the visible side of the globe, not the far side', () => {
    const [west, south, east, north] = getGlobeVisibleBounds(globe(10, 0));

    expect(west).toBeLessThan(-20);
    expect(east).toBeGreaterThan(40);
    expect(east - west).toBeLessThan(200);
    // The limb is the same distance from the center on both sides.
    expect((west + east) / 2).toBeCloseTo(10, 3);
    expect(south).toBeCloseTo(-north, 3);
  });

  test('shrinks to the screen when zoomed in', () => {
    const [west, south, east, north] = getGlobeVisibleBounds(globe(10, 45, 6));

    expect(west).toBeLessThan(10);
    expect(east).toBeGreaterThan(10);
    expect(east - west).toBeLessThan(30);
    expect(south).toBeLessThan(45);
    expect(north).toBeGreaterThan(45);
    expect(north - south).toBeLessThan(30);
  });

  test.each([
    ['north', 40, 3, 90],
    ['south', -40, 1, -90]
  ])('covers every longitude when the %s pole is on screen', (_pole, latitude, edge, pole) => {
    // The pole falls between the sampled pixels here, more than the padding away from them.
    const bounds = getGlobeVisibleBounds(globe(30, latitude, 2));

    expect([bounds[0], bounds[2]]).toEqual([-180, 180]);
    expect(bounds[edge]).toBe(pole);
    // The opposite pole is behind the globe.
    expect(Math.abs(bounds[edge === 3 ? 1 : 3])).toBeLessThan(90);
  });

  test.each([179, -179])('requests all longitudes across the antimeridian at %s', longitude => {
    const [west, south, east, north] = getGlobeVisibleBounds(globe(longitude, 0, 5));

    expect([west, east]).toEqual([-180, 180]);
    expect(north - south).toBeLessThan(60);
  });

  test('falls back to the viewport bounds when no pixel can be placed', () => {
    const viewport: any = {
      ...SIZE,
      unproject: () => [NaN, NaN],
      getBounds: () => [1, 2, 3, 4]
    };
    expect(getGlobeVisibleBounds(viewport)).toEqual([1, 2, 3, 4]);
  });
});

describe('WMSLayer image requests', () => {
  /** A layer outside of deck.gl whose image requests are answered by the test. */
  function createLayer(props = {}) {
    const requests: {
      params: any;
      resolve: (image: unknown) => void;
      reject: (error: Error) => void;
    }[] = [];
    const imageSource = {
      getImage: (params: any) =>
        new Promise((resolve, reject) => requests.push({params, resolve, reject})),
      getFeatureInfoText: jest.fn(async () => 'feature info')
    };
    const callbacks = {onImageLoad: jest.fn(), onImageLoadError: jest.fn()};
    const layer: any = new WMSLayer({
      id: 'wms',
      data: 'https://example.test/wms',
      serviceType: 'wms',
      layers: ['roads'],
      ...callbacks,
      ...props
    } as any);
    layer.context = {onError: jest.fn()};
    layer.state = {};
    layer.initializeState();
    layer.state.imageSource = imageSource;
    layer.setState = (update: any) => Object.assign(layer.state, update);
    layer.getCurrentLayer = () => layer;
    return {layer, requests, imageSource, ...callbacks};
  }

  test('requests the visible globe in degrees', async () => {
    const {layer, requests} = createLayer();
    const loading = layer.loadImage(globe(0, 0), 'test');

    const {srs, bbox, boundingBox, layers} = requests[0].params;
    expect({srs, layers}).toEqual({srs: 'EPSG:4326', layers: ['roads']});
    expect(boundingBox).toEqual([
      [bbox[0], bbox[1]],
      [bbox[2], bbox[3]]
    ]);
    // Latitudes that mirror each other cause rendering artifacts.
    expect(Math.abs(bbox[1] + bbox[3])).toBeGreaterThan(0.05);

    requests[0].resolve('image');
    await loading;
    expect(layer.state).toMatchObject({image: 'image', bounds: bbox, loadCounter: 0});
  });

  test('requests a flat map in web mercator meters', () => {
    const {layer, requests} = createLayer();
    const viewport = flatMap(10, 40, 8);
    layer.loadImage(viewport, 'test');

    const {srs, bbox} = requests[0].params;
    expect(srs).toBe('EPSG:3857');
    const metersPerDegree = 20037508.34 / 180;
    const [west, , east] = viewport.getBounds();
    expect(bbox[0]).toBeCloseTo(west * metersPerDegree, -1);
    expect(bbox[2]).toBeCloseTo(east * metersPerDegree, -1);
  });

  test('requests nothing when no WMS layer is selected', async () => {
    const {layer, requests} = createLayer({layers: []});
    await layer.loadImage(flatMap(10, 40, 8), 'test');
    expect(requests).toHaveLength(0);
  });

  test('reuses the image while it covers the view at a similar resolution', async () => {
    const {layer, requests} = createLayer();
    const load = (zoom: number, longitude = 10) =>
      layer.loadImage(flatMap(longitude, 40, zoom), 'test');

    const first = load(8);
    // The same view is already on its way.
    load(8);
    expect(requests).toHaveLength(1);
    requests[0].resolve('image');
    await first;

    load(8.5);
    expect(requests).toHaveLength(1);

    // Too blurry when stretched further, and not covered when moved away.
    load(10);
    expect(requests).toHaveLength(2);
    load(8, 60);
    expect(requests).toHaveLength(3);
  });

  test('ignores an older image that arrives after a newer one', async () => {
    const {layer, requests, onImageLoad} = createLayer();
    const older = layer.loadImage(flatMap(10, 40, 8), 'test');
    const newer = layer.loadImage(flatMap(60, 40, 8), 'test');

    requests[1].resolve('newer');
    await newer;
    requests[0].resolve('older');
    await older;

    expect(layer.state.image).toBe('newer');
    expect(onImageLoad).toHaveBeenCalledTimes(1);
    expect(layer.state.loadCounter).toBe(0);
  });

  test('reports a failed request and allows a retry of the same view', async () => {
    const {layer, requests, onImageLoadError} = createLayer();
    const error = new Error('service unavailable');
    const failed = layer.loadImage(flatMap(10, 40, 8), 'test');
    requests[0].reject(error);
    await failed;

    expect(onImageLoadError).toHaveBeenCalledWith(expect.anything(), error);
    expect(layer.state.image).toBeUndefined();
    expect(layer.state.loadCounter).toBe(0);

    layer.loadImage(flatMap(10, 40, 8), 'test');
    expect(requests).toHaveLength(2);
  });

  test('asks for feature info on the image that is shown', async () => {
    const {layer, requests, imageSource} = createLayer();
    await expect(layer.getFeatureInfoText(5, 6)).resolves.toBe('');
    expect(imageSource.getFeatureInfoText).not.toHaveBeenCalled();

    const loading = layer.loadImage(flatMap(10, 40, 8), 'test');
    requests[0].resolve('image');
    await loading;

    await expect(layer.getFeatureInfoText(5, 6)).resolves.toBe('feature info');
    expect(imageSource.getFeatureInfoText).toHaveBeenCalledWith(
      expect.objectContaining({
        x: 5,
        y: 6,
        query_layers: ['roads'],
        bbox: requests[0].params.bbox
      })
    );
  });

  test('rejects data that is neither a URL nor an image source', () => {
    const {layer} = createLayer();
    expect(() => layer._createImageSource({data: 42})).toThrow('invalid image source');
  });
});
