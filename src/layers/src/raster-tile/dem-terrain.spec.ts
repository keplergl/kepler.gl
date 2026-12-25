// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {parse} from '@loaders.gl/core';
import {PMTilesSource} from '@loaders.gl/pmtiles';
import {initApplicationConfig, RasterElevationSource} from '@kepler.gl/utils';
import {
  createDemMesh,
  decodeDemImage,
  getRasterElevationSource,
  isRasterElevationAvailable,
  loadDemTerrain
} from './dem-terrain';
import {loadTerrain} from './image';

jest.mock('@loaders.gl/core', () => ({
  ...jest.requireActual('@loaders.gl/core'),
  parse: jest.fn()
}));

const mockParse = parse as jest.Mock;
const mockFetch = jest.fn();
const originalFetch = global.fetch;

/** Encode elevations as a Terrarium image */
function terrarium(size: number, getElevation: (x: number, y: number) => number) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = getElevation(x, y) + 32768;
      data.set(
        [Math.floor(value / 256), Math.floor(value % 256), (value % 1) * 256, 255],
        (y * size + x) * 4
      );
    }
  }
  return {data, width: size, height: size};
}

const response = (status: number) => ({
  ok: status >= 200 && status < 300,
  status,
  arrayBuffer: async () => new ArrayBuffer(8)
});

const requestedTiles = () =>
  mockFetch.mock.calls.map(([url]) => /(\d+\/\d+\/\d+)\.png$/.exec(url)?.[1]);

// Tiles are cached by URL, so each test needs its own source
let sourceId = 0;
function createSource(overrides: Partial<RasterElevationSource> = {}): RasterElevationSource {
  return {url: `https://dem${sourceId++}.test/{z}/{x}/{y}.png`, maxZoom: 14, ...overrides};
}

const load = (source: RasterElevationSource, index = {x: 40, y: 80, z: 12}, signal?: AbortSignal) =>
  loadDemTerrain({source, index, signal, meshMaxError: 1, skirtHeight: 10});

beforeEach(() => {
  mockFetch.mockReset();
  mockParse.mockReset();
  mockParse.mockResolvedValue(terrarium(32, () => 100));
  global.fetch = mockFetch;
});

afterEach(() => {
  global.fetch = originalFetch;
  initApplicationConfig({rasterElevationSource: null});
});

describe('decodeDemImage', () => {
  test('decodes Terrarium and Mapbox Terrain-RGB heights', () => {
    const pixel = (rgb: number[]) => ({data: new Uint8Array([...rgb, 255]), width: 1, height: 1});
    expect(decodeDemImage(pixel([128, 100, 128])).elevations[0]).toBe(100.5);
    expect(decodeDemImage(pixel([1, 138, 136]), 'mapbox').elevations[0]).toBeCloseTo(100, 3);
  });

  test('treats black and transparent pixels as sea level', () => {
    const image = {data: new Uint8Array([0, 0, 0, 255, 140, 0, 0, 0]), width: 2, height: 1};
    expect(Array.from(decodeDemImage(image).elevations)).toEqual([0, 0]);
    expect(Array.from(decodeDemImage(image, 'mapbox').elevations)).toEqual([0, 0]);
  });
});

describe('createDemMesh', () => {
  const index = {x: 1, y: 1, z: 2};

  test('covers the tile bounds and hangs skirts below the surface', () => {
    const mesh = createDemMesh(decodeDemImage(terrarium(32, () => 50)), index, index, 1, 20);
    const [[west, south, minZ], [east, north, maxZ]] = mesh.header.boundingBox;
    expect([west, east, minZ, maxZ]).toEqual([-90, 0, 50, 50]);
    expect(south).toBeCloseTo(0);
    expect(north).toBeCloseTo(66.51326);

    const positions = Array.from(mesh.attributes.POSITION.value);
    const heights = positions.filter((_, i) => i % 3 === 2);
    // A flat surface is two triangles with a skirt on each of four sides
    expect(heights.filter(z => z === 50)).toHaveLength(4);
    expect(heights.filter(z => z === 30)).toHaveLength(8);
    expect(mesh.indices.value).toHaveLength((2 + 4 * 2) * 3);
    expect(Math.max(...Array.from(mesh.indices.value))).toBeLessThan(mesh.header.vertexCount);
  });

  test('uses only the part of an ancestor tile that covers the requested tile', () => {
    // Elevation grows eastward and southward, so each quadrant has its own range
    const dem = decodeDemImage(terrarium(64, (x, y) => x + y * 100));
    const child = createDemMesh(dem, index, {x: 3, y: 2, z: 3}, 0.1, 10);
    const [[, , minZ], [, , maxZ]] = child.header.boundingBox;
    expect(minZ).toBe(32);
    expect(maxZ).toBe(63 + 32 * 100);
  });

  test('shares border heights between neighbors cut from the same ancestor', () => {
    const dem = decodeDemImage(terrarium(64, (x, y) => ((x * 7 + y * 13) % 11) * 10));
    const borderHeights = (x: number, u: number) => {
      const {POSITION, TEXCOORD_0} = createDemMesh(dem, index, {x, y: 2, z: 3}, 0, 1000).attributes;
      const heights = new Map<number, number>();
      for (let i = 0; i < TEXCOORD_0.value.length / 2; i++) {
        const height = POSITION.value[i * 3 + 2];
        if (TEXCOORD_0.value[i * 2] === u && height >= 0) {
          heights.set(TEXCOORD_0.value[i * 2 + 1], height);
        }
      }
      return [...heights.entries()].sort((a, b) => a[0] - b[0]);
    };
    expect(borderHeights(2, 1).length).toBeGreaterThan(2);
    expect(borderHeights(2, 1)).toEqual(borderHeights(3, 0));
  });
});

describe('loadDemTerrain', () => {
  test('loads the matching tile and reuses it', async () => {
    mockFetch.mockResolvedValue(response(200));
    const source = createSource();
    const mesh = await load(source);
    expect(mesh?.header.boundingBox[1][2]).toBe(100);
    await load(source);
    // The tile itself, and its neighbors that share the east and south edges
    expect(requestedTiles()).toEqual(['12/40/80', '12/41/80', '12/40/81', '12/41/81']);
  });

  test('falls back to the closest available ancestor and remembers missing tiles', async () => {
    mockFetch.mockImplementation(async url => response(url.includes('/10/') ? 200 : 404));
    const source = createSource();
    expect(await load(source)).not.toBeNull();
    expect(requestedTiles()).toEqual(['12/40/80', '11/20/40', '10/10/20']);
    // Tiles below the missing 11/20/40 are not requested, at any zoom
    expect(await load(source, {x: 41, y: 80, z: 12})).not.toBeNull();
    expect(await load(source, {x: 163, y: 321, z: 14})).not.toBeNull();
    expect(requestedTiles()).toHaveLength(3);
    // Another branch can have more detailed tiles
    expect(await load(source, {x: 42, y: 80, z: 12})).not.toBeNull();
    expect(requestedTiles().slice(3)).toEqual(['12/42/80', '11/21/40']);
  });

  test('finds detailed tiles of a source without low zooms after leaving its area', async () => {
    mockFetch.mockImplementation(async url => response(url.endsWith('/12/40/80.png') ? 200 : 404));
    const source = createSource();
    // Every ancestor is missing here, down to 0/0/0 that also contains the available tile
    expect(await load(source, {x: 3000, y: 80, z: 12})).toBeNull();
    expect(requestedTiles()).toContain('0/0/0');
    expect(await load(source)).not.toBeNull();
  });

  test('does not request tiles deeper than the source provides', async () => {
    mockFetch.mockResolvedValue(response(200));
    await load(createSource({maxZoom: 10}));
    expect(requestedTiles()).toEqual(['10/10/20']);
  });

  test('returns null when the source does not cover the area', async () => {
    mockFetch.mockResolvedValue(response(404));
    expect(await load(createSource({minZoom: 11}))).toBeNull();
    expect(requestedTiles()).toEqual(['12/40/80', '11/20/40']);
  });

  test('keeps imagery without elevation on errors and retries later', async () => {
    mockFetch.mockResolvedValueOnce(response(500)).mockResolvedValue(response(200));
    const source = createSource();
    expect(await load(source)).toBeNull();
    expect(await load(source)).not.toBeNull();
    expect(requestedTiles().slice(0, 2)).toEqual(['12/40/80', '12/40/80']);
  });

  test('rejects aborted tiles so that they are requested again', async () => {
    mockFetch.mockResolvedValue(response(200));
    const controller = new AbortController();
    const request = load(createSource(), undefined, controller.signal);
    controller.abort();
    await expect(request).rejects.toMatchObject({name: 'AbortError'});
  });

  test('reads tiles from a PMTiles archive', async () => {
    const getTile = jest.fn(async ({z}) => (z === 11 ? new ArrayBuffer(8) : null));
    const spy = jest.spyOn(PMTilesSource, 'createDataSource').mockReturnValue({
      getTile,
      metadata: Promise.resolve({})
    } as any);
    const mesh = await load(createSource({url: 'https://dem.test/region.pmtiles'}));
    expect(mesh).not.toBeNull();
    expect(getTile.mock.calls.map(([{z}]) => z)).toEqual([12, 11]);
    expect(mockFetch).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('handles a PMTiles archive that fails to load and opens it again later', async () => {
    const getTile = jest.fn(async () => new ArrayBuffer(8));
    const failed = {getTile, metadata: Promise.reject(new Error('unavailable'))};
    const recovered = {getTile, metadata: Promise.resolve({})};
    const spy = jest
      .spyOn(PMTilesSource, 'createDataSource')
      .mockReturnValueOnce(failed as any)
      .mockReturnValueOnce(recovered as any);
    const source = createSource({url: 'https://dem.test/recovering.pmtiles'});

    // Concurrent failures must not evict the source opened by a later request
    expect(await Promise.all([load(source), load(source, {x: 9, y: 9, z: 12})])).toEqual([
      null,
      null
    ]);
    expect(getTile).not.toHaveBeenCalled();
    expect(await load(source)).not.toBeNull();
    expect(await load(source, {x: 9, y: 9, z: 12})).not.toBeNull();
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  describe('edges between DEM tiles', () => {
    const steepElevation = (x: number, y: number) => 1000 + ((x * 7 + y * 13) % 11) * 10;

    beforeEach(() => {
      // Each DEM tile is a part of one continuous surface
      mockFetch.mockImplementation(async url => {
        const [x, y] = url.replace('.png', '').split('/').slice(-2).map(Number);
        return {...response(200), arrayBuffer: async () => new Uint32Array([x, y]).buffer};
      });
      mockParse.mockImplementation(async buffer => {
        const [tileX, tileY] = new Uint32Array(buffer);
        return terrarium(32, (x, y) => steepElevation(tileX * 32 + x, tileY * 32 + y));
      });
    });

    /** Heights at even steps along a tile edge, as meshes can split a straight edge differently */
    const edgeHeights = (mesh, axis: 0 | 1, value: number) => {
      const {POSITION, TEXCOORD_0} = mesh.attributes;
      const points = new Map<number, number>();
      for (let i = 0; i < TEXCOORD_0.value.length / 2; i++) {
        const height = POSITION.value[i * 3 + 2];
        if (TEXCOORD_0.value[i * 2 + axis] === value && height >= 1000) {
          points.set(TEXCOORD_0.value[i * 2 + 1 - axis], height);
        }
      }
      const edge = [...points.entries()].sort((a, b) => a[0] - b[0]);
      return Array.from({length: 33}, (_, step) => {
        const position = step / 32;
        const end = Math.max(
          1,
          edge.findIndex(([t]) => t >= position)
        );
        const [[t0, z0], [t1, z1]] = [edge[end - 1], edge[end]];
        return Number((z0 + ((position - t0) / (t1 - t0)) * (z1 - z0)).toFixed(2));
      });
    };

    // Tiles 39 and 40 use different DEM tiles both without and with overzooming by 2 levels
    test.each([12, 10])('match when neighbors use different tiles of zoom %i', async maxZoom => {
      const source = createSource({maxZoom});
      const loadTile = (x: number, y: number) =>
        loadDemTerrain({source, index: {x, y, z: 12}, meshMaxError: 0, skirtHeight: 1000});
      const [center, east, south] = await Promise.all([
        loadTile(39, 79),
        loadTile(40, 79),
        loadTile(39, 80)
      ]);
      expect(new Set(edgeHeights(center, 0, 1)).size).toBeGreaterThan(2);
      expect(edgeHeights(center, 0, 1)).toEqual(edgeHeights(east, 0, 0));
      expect(edgeHeights(center, 1, 1)).toEqual(edgeHeights(south, 1, 0));
    });
  });

  test('keeps the skirt height of the DEM zoom level when overzooming', async () => {
    mockFetch.mockResolvedValue(response(200));
    const mesh = await load(createSource({maxZoom: 10}));
    const heights = Array.from(mesh?.attributes.POSITION.value ?? []).filter((_, i) => i % 3 === 2);
    // 10 meters at zoom 12 is 40 meters at zoom 10
    expect(Math.min(...heights)).toBe(100 - 40);
  });

  test('keeps terrain when a neighboring tile fails to load', async () => {
    mockFetch.mockImplementation(async url => response(url.endsWith('/12/40/80.png') ? 200 : 500));
    expect((await load(createSource()))?.header.boundingBox[1][2]).toBe(100);
  });

  test('is used by loadTerrain without a raster tile server', async () => {
    mockFetch.mockResolvedValue(response(200));
    const mesh = await loadTerrain({
      index: {x: 40, y: 80, z: 12},
      signal: new AbortController().signal,
      rasterElevationSource: createSource(),
      rasterTileServerUrls: [],
      rasterServerMaxRetries: 0,
      rasterServerRetryDelay: 0
    });
    expect(mesh?.header.boundingBox[0][2]).toBe(100);
  });
});

describe('elevation source selection', () => {
  const saved = createSource();
  const configured = createSource();

  test('prefers the source saved with the dataset over the application one', () => {
    expect(getRasterElevationSource({})).toBeNull();
    initApplicationConfig({rasterElevationSource: configured});
    expect(getRasterElevationSource({})).toBe(configured);
    expect(getRasterElevationSource({rasterElevationSource: saved})).toBe(saved);
  });

  test('elevation needs either DEM tiles or a server that supports it', () => {
    const rasterTileServerUrls = ['https://raster.test'];
    expect(isRasterElevationAvailable({})).toBe(false);
    expect(isRasterElevationAvailable({rasterTileServerUrls: []})).toBe(false);
    expect(isRasterElevationAvailable({rasterTileServerUrls})).toBe(true);
    const unsupported = {rasterTileServerUrls, rasterServerSupportsElevation: false};
    expect(isRasterElevationAvailable(unsupported)).toBe(false);
    expect(isRasterElevationAvailable({...unsupported, rasterElevationSource: saved})).toBe(true);
  });
});
