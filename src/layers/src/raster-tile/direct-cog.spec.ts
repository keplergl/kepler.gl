// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {COGSource} from '@developmentseed/deck.gl-geotiff';
import type {GeoTIFF} from '@developmentseed/geotiff';

import {
  getDirectCOGBands,
  loadDirectCOGTile,
  renderDirectCOGTile,
  toIdentifiableTiles
} from './direct-cog';
import {computeRasterZonalStats, sampleRasterTileAtLngLat} from './raster-tile-identify';
import RasterTileLayer from './raster-tile-layer';
import {BandCombination} from './types';

const context = {isPMTiles: false, bandCombination: BandCombination.Single, loadAssetIds: ['b1']};

// jsdom has no bitmap types, which the texture upload checks for.
const BITMAP_TYPES = ['ImageBitmap', 'ImageData'] as const;
const originals = BITMAP_TYPES.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
beforeAll(() => {
  BITMAP_TYPES.forEach(key =>
    Object.defineProperty(globalThis, key, {value: class {}, configurable: true})
  );
});
afterAll(() => {
  BITMAP_TYPES.forEach((key, i) => {
    const original = originals[i];
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  });
});

function createDevice() {
  const textures: {props: any; destroy: jest.Mock}[] = [];
  const createTexture = jest.fn(props => {
    const texture = {props, destroy: jest.fn()};
    textures.push(texture);
    return texture;
  });
  return {device: {createTexture} as any, textures};
}

/** A 2×2 tile with two interleaved bands. The first pixel is NoData. */
const image = {
  colorInterp: ['gray', 'undefined'],
  fetchTile: jest.fn(async () => ({
    array: {
      layout: 'pixel-interleaved',
      data: new Uint16Array([0, 0, 1, 10, 2, 20, 3, 30]),
      count: 2,
      width: 2,
      height: 2,
      mask: null,
      nodata: 0
    }
  }))
} as unknown as GeoTIFF;

const load = (device: any, signal?: AbortSignal, bands = [1]) =>
  loadDirectCOGTile(image, {
    bands,
    device,
    getMinMax: () => [0, 30],
    pool: {} as any,
    signal,
    x: 0,
    y: 0
  });

test('uploads only the bands on screen, in shader order', async () => {
  expect(getDirectCOGBands([0, 1, 2, 3, 4, 5], [5, 2])).toEqual([5, 2]);
  expect(getDirectCOGBands([3], null)).toEqual([3]);
  expect(getDirectCOGBands([0, 1, 2, 3, 4])).toEqual([0, 1, 2, 3]);

  const {device, textures} = createDevice();
  const tile = await load(device);
  expect(textures.map(({props}) => [props.format, Array.from(props.data)])).toEqual([
    ['r16uint', [0, 10, 20, 30]],
    ['r8uint', [0, 255, 255, 255]]
  ]);
  expect(tile).toMatchObject({width: 2, height: 2, byteLength: 24});
});

test('ignores bands that are not on screen when looking for empty pixels', async () => {
  const {device} = createDevice();
  const mixed = {
    ...image,
    fetchTile: async () => ({
      array: {
        layout: 'pixel-interleaved',
        // Only the hidden second band has a value in the first pixel.
        data: new Uint16Array([0, 7, 5, 0]),
        count: 2,
        width: 2,
        height: 1,
        mask: null,
        nodata: 0
      }
    })
  } as unknown as GeoTIFF;
  const getMask = async (bands: number[]) => {
    const tile = await loadDirectCOGTile(mixed, {
      bands,
      device,
      getMinMax: () => [0, 7],
      pool: {} as any,
      x: 0,
      y: 0
    });
    return Array.from((tile?.images.imageMask as any).data);
  };
  expect(await getMask([0])).toEqual([0, 255]);
  expect(await getMask([1])).toEqual([255, 0]);
  expect(await getMask([0, 1])).toEqual([255, 255]);
});

test('draws with the blending and depth settings of the map', () => {
  const href = 'https://example.com/file.tif';
  const metadata = {
    type: 'Feature',
    stac_version: '1.1.0',
    properties: {},
    directCOG: true,
    bbox: [0, 0, 1, 1],
    assets: {
      data: {
        href,
        type: 'image/tiff; application=geotiff',
        'eo:bands': [{name: 'b1'}, {name: 'b2'}, {name: 'b3'}],
        'raster:bands': Array(3).fill({
          data_type: 'uint8',
          statistics: {minimum: 0, maximum: 255}
        })
      }
    }
  };
  const layer = new RasterTileLayer({dataId: 'cog', isVisible: true} as any);
  const dataset = {id: 'cog', type: 'raster-tile', metadata} as any;
  layer.setInitialLayerConfig(dataset);
  class DirectCOGLayer {
    constructor(readonly props: any) {}
  }
  layer._cogColormap = {
    key: layer.config.visConfig.colormapId,
    image: {} as any,
    loading: false
  };
  layer._cog = {url: href, source: {} as any, runtime: {DirectCOGLayer} as any};

  const render = (mapState: object) =>
    layer.renderLayer({
      data: {dataset},
      idx: 0,
      visible: true,
      gpuFilter: null,
      interactionConfig: {tooltip: {enabled: true}},
      mapState
    } as any)[0].props.parameters;
  expect(render({dragRotate: false})).toMatchObject({depthTest: true, depthMask: false});
  expect(render({dragRotate: true, layerParameters: {blendColorDstFactor: 'one'}})).toMatchObject({
    depthMask: true,
    blendColorDstFactor: 'one'
  });
});

test('does not create textures for a tile that was dropped while loading', async () => {
  const {device, textures} = createDevice();
  const controller = new AbortController();
  const tile = load(device, controller.signal);
  controller.abort();
  expect(await tile).toBeNull();
  expect(textures).toHaveLength(0);
});

test('styles a tile with the shader modules of the tile server path', async () => {
  const {device} = createDevice();
  const tile = (await load(device))!;
  const [uniforms, pipeline] = renderDirectCOGTile(tile, {
    bandCombination: BandCombination.Single,
    linearRescalingFactor: [0, 1],
    minPixelValue: 10,
    maxPixelValue: 30,
    dataType: 'uint16',
    colormap: null
  } as any).renderPipeline;
  expect(pipeline.module.name).toContain('combine-bands-uint-mask_image_uint-linear_rescale');
  expect(pipeline.props?.bitmapTextureR).toBe((tile.textures.imageBands as any)[0]);
  // (value - min) / (max - min)
  expect(uniforms.props?.linear_rescale_scaler).toBeCloseTo(1 / 20);
  expect(uniforms.props?.linear_rescale_offset).toBeCloseTo(-10 / 20);
});

test('identifies pixels on the grid of the file', async () => {
  const {device} = createDevice();
  const data = await load(device);
  // Source coordinates are lng/lat × 10. The tile covers 0–2° east and 0–2° north.
  const source = {
    tilesetDescriptor: {
      projectFrom4326: (lng: number, lat: number) => [lng * 10, lat * 10],
      projectTo4326: (x: number, y: number) => [x / 10, y / 10]
    }
  } as unknown as COGSource;
  const header = {
    index: {x: 7, y: 3, z: 1},
    bbox: {west: 0, south: 0, east: 2, north: 2},
    content: data,
    forwardTransform: (col: number, row: number) => [col * 10, 20 - row * 10],
    inverseTransform: (x: number, y: number) => [x / 10, (20 - y) / 10]
  };
  const tiles = toIdentifiableTiles([header, null, {...header, content: null}], source);
  expect(tiles).toHaveLength(1);

  // Second row, second column.
  expect(sampleRasterTileAtLngLat(tiles, 1.5, 0.5, context)).toMatchObject({
    col: 1,
    row: 1,
    bandValues: [30],
    bandLabels: ['b1'],
    nodata: false
  });
  expect(sampleRasterTileAtLngLat(tiles, 0.5, 1.5, context)?.nodata).toBe(true);
  expect(sampleRasterTileAtLngLat(tiles, 2.5, 0.5, context)).toBeNull();

  const eastHalf = {
    type: 'Feature' as const,
    properties: {shape: 'Rectangle'},
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [1, 0],
          [2, 0],
          [2, 2],
          [1, 2],
          [1, 0]
        ]
      ]
    }
  };
  expect(computeRasterZonalStats(tiles, eastHalf, context)).toMatchObject({
    pixelCount: 2,
    bands: {b1: {min: 10, max: 30, mean: 20}}
  });
});
