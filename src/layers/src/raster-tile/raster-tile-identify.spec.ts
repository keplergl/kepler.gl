// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Feature, Polygon} from 'geojson';

import {
  RasterIdentifyContext,
  computeDerivedValue,
  computeRasterZonalStats,
  findBestTileAtLngLat,
  formatRasterIdentifyRows,
  formatRasterValue,
  getTilePixelSize,
  getTitilerPointRows,
  parseTitilerPointResponse,
  rasterZonalStatsToSidecar,
  sampleRasterTileAtLngLat,
  zonalStatsToProperties
} from './raster-tile-identify';
import {BandCombination} from './types';

const WORLD = {x: 0, y: 0, z: 0};
const single: RasterIdentifyContext = {
  isPMTiles: false,
  bandCombination: BandCombination.Single
};

// Pixels of a 2x2 tile are listed from the north-west: NW, NE, SW, SE.
const imageBand = (data: number[]) => ({data: new Float32Array(data), width: 2, height: 2});
const bandTile = (bands: number[][], index = WORLD, mask?: number[]) => ({
  index,
  data: {
    images: {imageBands: bands.map(imageBand), ...(mask ? {imageMask: imageBand(mask)} : {})}
  }
});
const rgbaTile = (data: number[]) => ({index: WORLD, data: {image: {data, width: 2, height: 2}}});

const polygon = (ring: number[][], properties = {}): Feature<Polygon> => ({
  type: 'Feature',
  properties,
  geometry: {type: 'Polygon', coordinates: ring.length ? [ring] : []}
});
const rectangle = (west: number, south: number, east: number, north: number) =>
  polygon(
    [
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south]
    ],
    {shape: 'Rectangle'}
  );
const EVERYWHERE = rectangle(-180, -85, 180, 85);

describe('formatRasterValue', () => {
  it.each([
    [NaN, 'n/a'],
    [Infinity, 'n/a'],
    [1200, '1200'],
    [-1234.5678, '-1234.57'],
    [100.5, '100.50'],
    [12.345678, '12.3457'],
    [-0.12345678, '-0.123457']
  ])('formats %p as %s', (value, expected) => {
    expect(formatRasterValue(value)).toBe(expected);
  });
});

describe('getTilePixelSize', () => {
  it.each([
    ['is missing', null],
    ['is still loading', {index: WORLD}],
    ['has no image', {index: WORLD, data: {}}],
    ['has an empty image', {index: WORLD, data: {image: {width: 0, height: 0}}}]
  ])('returns null when the tile %s', (_reason, tile) => {
    expect(getTilePixelSize(tile)).toBeNull();
  });
});

describe('findBestTileAtLngLat', () => {
  const west = {index: {x: 0, y: 0, z: 1}, data: {}};
  const east = {index: {x: 1, y: 0, z: 1}, data: {}};
  const world = {index: WORLD, data: {}};

  it('picks the most detailed loaded tile under the point, in any order', () => {
    expect(findBestTileAtLngLat([world, west, east], 90, 45)).toBe(east);
    expect(findBestTileAtLngLat([east, west, world], 90, 45)).toBe(east);
    expect(findBestTileAtLngLat([east, west, world], 90, -45)).toBe(world);
    expect(findBestTileAtLngLat([world, west, east], -90, 45)).toBe(west);
  });

  it('skips tiles that are missing, still loading or elsewhere', () => {
    expect(
      findBestTileAtLngLat([null, undefined, {index: east.index}, {data: {}}, west], 90, 45)
    ).toBeNull();
  });
});

describe('computeDerivedValue', () => {
  const {
    NormalizedDifference,
    EnhancedVegetationIndex,
    SoilAdjustedVegetationIndex,
    ModifiedSoilAdjustedVegetationIndex
  } = BandCombination;

  it.each([
    [NormalizedDifference, [3, 1], {name: 'NDVI', value: 0.5}],
    [EnhancedVegetationIndex, [3, 1, 0], {name: 'EVI', value: 0.5}],
    [SoilAdjustedVegetationIndex, [3, 1], {name: 'SAVI', value: 3 / 4.5}],
    [ModifiedSoilAdjustedVegetationIndex, [1, 1], {name: 'MSAVI', value: 0}]
  ])('computes %s', (combination, values, expected) => {
    expect(computeDerivedValue(values, combination)).toEqual(expected);
    expect(computeDerivedValue(values, combination, 'My index')).toEqual({
      ...expected,
      name: 'My index'
    });
  });

  it.each([
    [NormalizedDifference, 'a missing band', [1]],
    [NormalizedDifference, 'a zero denominator', [1, -1]],
    [EnhancedVegetationIndex, 'a missing second band', [1, NaN, 1]],
    [EnhancedVegetationIndex, 'a missing third band', [1, 1]],
    [EnhancedVegetationIndex, 'a zero denominator', [6.5, 0, 1]],
    [SoilAdjustedVegetationIndex, 'a missing band', [1]],
    [SoilAdjustedVegetationIndex, 'a zero denominator', [0.5, -1]],
    [ModifiedSoilAdjustedVegetationIndex, 'a missing band', [1]],
    [ModifiedSoilAdjustedVegetationIndex, 'a negative square root', [0.5, -1]],
    [NormalizedDifference, 'a missing first band', [NaN, 1]],
    [BandCombination.Rgb, 'no index', [1, 2, 3]]
  ])('has no value for %s with %s', (combination, _reason, values) => {
    expect(computeDerivedValue(values, combination)).toBeNull();
  });
});

describe('sampleRasterTileAtLngLat', () => {
  const bands = [
    [1, 2, 3, 4],
    [10, 20, 30, 40]
  ];

  it('reads the pixel under the point and names bands without an asset', () => {
    expect(
      sampleRasterTileAtLngLat([bandTile(bands)], 90, -45, {...single, loadAssetIds: ['red']})
    ).toMatchObject({
      tileIndex: WORLD,
      col: 1,
      row: 1,
      bandValues: [4, 40],
      bandLabels: ['red', 'Band 2'],
      nodata: false
    });
  });

  it('follows the rendered order of the bands', () => {
    const tiles = [bandTile(bands)];
    const context = {...single, loadAssetIds: ['red', 'nir']};
    expect(
      sampleRasterTileAtLngLat(tiles, -90, 45, {...context, renderBandIndexes: [1, 0]})
    ).toMatchObject({bandValues: [10, 1], bandLabels: ['nir', 'red']});
    expect(
      sampleRasterTileAtLngLat(tiles, -90, 45, {...context, renderBandIndexes: []})
    ).toMatchObject({bandValues: [1, 10], bandLabels: ['red', 'nir']});
  });

  it('leaves out bands without a value in the pixel', () => {
    expect(
      sampleRasterTileAtLngLat([bandTile([[NaN, 0, 0, 0], bands[1]])], -90, 45, single)
    ).toMatchObject({bandValues: [10], bandLabels: ['Band 2']});
  });

  it('reads the mask of the pixel', () => {
    const tiles = [bandTile(bands, WORLD, [0, 1, 1, NaN])];
    expect(sampleRasterTileAtLngLat(tiles, -90, 45, single)?.nodata).toBe(true);
    expect(sampleRasterTileAtLngLat(tiles, 90, 45, single)?.nodata).toBe(false);
    expect(sampleRasterTileAtLngLat(tiles, 90, -45, single)?.nodata).toBe(true);
  });

  it('returns null without a tile, an image or enough pixels', () => {
    expect(sampleRasterTileAtLngLat([], 0, 0, single)).toBeNull();
    expect(sampleRasterTileAtLngLat([{index: WORLD, data: {}}], 0, 0, single)).toBeNull();
    // Only the first of the four pixels is present.
    const truncated = [rgbaTile([1, 2, 3, 255])];
    expect(sampleRasterTileAtLngLat(truncated, -90, 45, single)?.rgba).toEqual([1, 2, 3, 255]);
    expect(sampleRasterTileAtLngLat(truncated, 90, -45, single)).toBeNull();
  });
});

describe('formatRasterIdentifyRows', () => {
  const sample = {
    lng: 1,
    lat: 2,
    tileIndex: {x: 3, y: 4, z: 5},
    col: 6,
    row: 7,
    bandValues: [3, 1],
    bandLabels: ['nir'],
    nodata: false
  };

  it('lists the location, the bands and the index named by the preset', () => {
    const context = {isPMTiles: false, bandCombination: BandCombination.NormalizedDifference};
    const rows = formatRasterIdentifyRows(sample, {...context, preset: 'nbr'});
    expect(rows).toEqual([
      {name: 'Longitude', value: '1.000000'},
      {name: 'Latitude', value: '2.000000'},
      {name: 'Tile', value: '5/3/4'},
      {name: 'Pixel', value: '6, 7'},
      {name: 'nir', value: '3'},
      {name: 'Band 2', value: '1'},
      {name: 'NBR', value: '0.500000'}
    ]);
    expect(formatRasterIdentifyRows(sample, {...context, preset: 'unknown'}).pop()?.name).toBe(
      'NDVI'
    );
  });
});

describe('computeRasterZonalStats', () => {
  it('counts nothing for a polygon without a ring', () => {
    expect(computeRasterZonalStats([bandTile([[1, 2, 3, 4]])], polygon([]), single)).toEqual({
      pixelCount: 0,
      bands: {}
    });
  });

  it('skips tiles without loaded pixels and tiles outside the polygon', () => {
    const outside = {
      ...bandTile([[100, 100, 100, 100]], {x: 0, y: 0, z: 1}),
      bbox: {west: -180, south: 0, east: 0, north: 85}
    };
    const loaded = bandTile([[1, 2, 3, 4]], {x: 1, y: 0, z: 1});
    const stats = computeRasterZonalStats(
      [null, {index: WORLD}, {index: WORLD, data: {}}, outside, loaded],
      rectangle(1, 1, 179, 85),
      single
    );
    expect(stats).toEqual({
      pixelCount: 4,
      bands: {'Band 1': {count: 4, min: 1, max: 4, sum: 10, mean: 2.5}}
    });
    expect(computeRasterZonalStats([outside], rectangle(1, 1, 179, 85), single).pixelCount).toBe(0);
  });

  it('follows the rendered order and leaves out missing values and masked pixels', () => {
    const tile = bandTile(
      [
        [1, 2, 3, 4],
        [10, NaN, 30, 40]
      ],
      WORLD,
      [1, 1, 1, 0]
    );
    const stats = computeRasterZonalStats([tile], EVERYWHERE, {
      ...single,
      loadAssetIds: ['red', 'nir'],
      renderBandIndexes: [1, 0]
    });
    expect(Object.keys(stats.bands)).toEqual(['nir', 'red']);
    expect(stats).toEqual({
      pixelCount: 3,
      bands: {
        nir: {count: 2, min: 10, max: 30, sum: 40, mean: 20},
        red: {count: 3, min: 1, max: 3, sum: 6, mean: 2}
      }
    });
  });

  it('counts only visible pixels of an image', () => {
    const image = [
      [10, 0, 0, 255],
      [90, 0, 0, 0],
      [30, 0, 0, 255]
    ];
    // The fourth pixel is missing from the image.
    const stats = computeRasterZonalStats([rgbaTile(image.flat())], EVERYWHERE, single);
    expect(stats.pixelCount).toBe(2);
    expect(stats.bands.R).toEqual({count: 2, min: 10, max: 30, sum: 40, mean: 20});
  });

  it('keeps every parent pixel when a loaded child is smaller than a pixel', () => {
    // The child covers 1/16 of a parent pixel and does not contain its center.
    const child = bandTile([[50, 50, 50, 50]], {x: 0, y: 0, z: 3});
    const stats = computeRasterZonalStats([bandTile([[1, 2, 3, 4]]), child], EVERYWHERE, single);
    expect(stats.pixelCount).toBe(8);
    expect(stats.bands['Band 1']).toMatchObject({count: 8, min: 1, max: 50, sum: 210});
  });

  it('summarizes the index of the preset', () => {
    const stats = computeRasterZonalStats(
      [
        bandTile([
          [3, 1, 1, 1],
          [1, 1, 1, 1]
        ])
      ],
      EVERYWHERE,
      {...single, bandCombination: BandCombination.NormalizedDifference, preset: 'ndmi'}
    );
    expect(stats.derivedName).toBe('NDMI');
    expect(stats.derived).toEqual({count: 4, min: 0, max: 0.5, sum: 0.5, mean: 0.125});
  });
});

describe('raster statistics export', () => {
  const stats = {
    pixelCount: 4,
    bands: {'Band 1': {count: 4, min: 1, max: 4, sum: 10, mean: 2.5}}
  };
  const derived = {count: 4, min: -1, max: 1, sum: 2, mean: 0.5};

  it('writes one column per statistic and skips undefined extras', () => {
    expect(zonalStatsToProperties(stats)).toEqual({
      pixel_count: 4,
      band_1_count: 4,
      band_1_min: 1,
      band_1_max: 4,
      band_1_mean: 2.5
    });
    expect(
      zonalStatsToProperties(
        {pixelCount: 4, bands: {}, derived, derivedName: 'NDVI'},
        {layer: 'My layer', preset: undefined}
      )
    ).toStrictEqual({pixel_count: 4, layer: 'My layer', ndvi_min: -1, ndvi_max: 1, ndvi_mean: 0.5});
  });

  it('writes a feature without geometry or index when there is none', () => {
    const {features} = rasterZonalStatsToSidecar(stats);
    expect(features).toHaveLength(1);
    expect(features[0].geometry).toBeNull();
    expect(features[0].properties).toEqual(zonalStatsToProperties(stats));
  });
});

describe('getTitilerPointRows', () => {
  it.each([[null], [undefined], ['error'], [{}], [{values: []}], [{values: 5}]])(
    'returns null for a response without values: %j',
    payload => {
      expect(getTitilerPointRows(payload)).toBeNull();
      expect(parseTitilerPointResponse(payload)).toBeNull();
    }
  );

  it('names bands that the response does not name', () => {
    expect(getTitilerPointRows({values: [1.5, null], band_names: ['red']})).toEqual([
      {name: 'red', value: '1.5000', bandValue: 1.5},
      {name: 'Band 2', value: 'NoData'}
    ]);
    expect(getTitilerPointRows({value: ['7']})).toEqual([
      {name: 'Band 1', value: '7', bandValue: 7}
    ]);
  });
});
