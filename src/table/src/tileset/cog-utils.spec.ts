// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {GeoTIFF} from '@developmentseed/geotiff';
import type {RasterArray} from '@developmentseed/geotiff';

import {getCOGBand, getCOGMask, getCOGMetadata, openCOG} from './cog-utils';
import {parseRasterMetadata} from './raster-tile-utils';

type Tag = [id: number, type: number, values: number[] | string];
const [ASCII, SHORT, LONG, DOUBLE] = [2, 3, 4, 12];
const SIZE = {[ASCII]: 1, [SHORT]: 2, [LONG]: 4, [DOUBLE]: 8};

/** A 16×16 georeferenced GeoTIFF with one uncompressed tile and pixel-interleaved Uint16 bands. */
function createGeoTIFF(
  getValue: (band: number, pixel: number) => number,
  {bands = 1, metadata = '', nodata = '0', bitsPerSample = 16, sampleFormat = 1} = {}
): ArrayBuffer {
  const size = 16;
  const pixels = new Uint16Array(size * size * bands).map((_, i) =>
    getValue(i % bands, Math.floor(i / bands))
  );
  const repeat = (value: number) => Array.from({length: bands}, () => value);
  const tags: Tag[] = [
    [256, SHORT, [size]],
    [257, SHORT, [size]],
    [258, SHORT, repeat(bitsPerSample)],
    [259, SHORT, [1]],
    [262, SHORT, [1]],
    [277, SHORT, [bands]],
    [284, SHORT, [1]],
    [322, SHORT, [size]],
    [323, SHORT, [size]],
    [324, LONG, [0]],
    [325, LONG, [pixels.byteLength]],
    ...(bands > 1 ? [[338, SHORT, repeat(0).slice(1)] as Tag] : []),
    [339, SHORT, repeat(sampleFormat)],
    [33550, DOUBLE, [0.5, 0.5, 0]],
    [33922, DOUBLE, [0, 0, 0, 10, 50, 0]],
    [34735, SHORT, [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326]],
    ...(metadata ? [[42112, ASCII, `${metadata}\0`] as Tag] : []),
    [42113, ASCII, `${nodata}\0`]
  ];

  const buffer = new ArrayBuffer(8192);
  const view = new DataView(buffer);
  view.setUint16(0, 0x4949);
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);
  view.setUint16(8, tags.length, true);
  let free = 10 + tags.length * 12 + 4;
  const pixelOffset = 4096;
  tags.forEach(([id, type, source], i) => {
    const values = typeof source === 'string' ? Array.from(source, c => c.charCodeAt(0)) : source;
    if (id === 324) values[0] = pixelOffset;
    const entry = 10 + i * 12;
    view.setUint16(entry, id, true);
    view.setUint16(entry + 2, type, true);
    view.setUint32(entry + 4, values.length, true);
    let at = entry + 8;
    if (values.length * SIZE[type] > 4) {
      free += free % 2;
      view.setUint32(at, free, true);
      at = free;
      free += values.length * SIZE[type];
    }
    for (const value of values) {
      if (type === ASCII) view.setUint8(at, value);
      else if (type === SHORT) view.setUint16(at, value, true);
      else if (type === LONG) view.setUint32(at, value, true);
      else view.setFloat64(at, value, true);
      at += SIZE[type];
    }
  });
  new Uint16Array(buffer, pixelOffset, pixels.length).set(pixels);
  return buffer;
}

let fileNumber = 0;
/** Serve a file at a URL that no other test has opened. */
function serve(buffer: ArrayBuffer) {
  const url = `https://example.com/scenes/file-${fileNumber++}.tif?token=1`;
  const fromUrl = jest
    .spyOn(GeoTIFF, 'fromUrl')
    .mockImplementation(() => GeoTIFF.fromArrayBuffer(buffer));
  return {url, fromUrl};
}

afterEach(() => jest.restoreAllMocks());

describe('getCOGMetadata', () => {
  it('describes a file as a STAC Item that the raster layer accepts', async () => {
    const {url} = serve(
      createGeoTIFF((band, pixel) => (pixel === 0 ? 0 : (band + 1) * 100 + pixel), {
        bands: 2,
        metadata:
          '<GDALMetadata><Item name="DESCRIPTION" sample="1" role="description">nir</Item></GDALMetadata>'
      })
    );
    const metadata = (await getCOGMetadata(url)) as any;

    expect(parseRasterMetadata(metadata, {allowCollections: true})).toBe(metadata);
    expect(metadata).toMatchObject({directCOG: true, bbox: [10, 42, 18, 50]});
    expect(metadata.id).toMatch(/^file-\d+\.tif$/);
    const {data} = metadata.assets;
    expect(data.href).toBe(url);
    expect(data['eo:bands']).toEqual([
      {name: 'b1', description: 'gray'},
      {name: 'b2', description: 'nir'}
    ]);
    // The NoData pixel does not count.
    expect(data['raster:bands']).toMatchObject([
      {data_type: 'uint16', nodata: 0, statistics: {minimum: 101, maximum: 355}},
      {data_type: 'uint16', nodata: 0, statistics: {minimum: 201, maximum: 455}}
    ]);
  });

  it('prefers the statistics saved in the file', async () => {
    const {url} = serve(
      createGeoTIFF(() => 5, {
        metadata: `<GDALMetadata>
          <Item name="STATISTICS_MINIMUM" sample="0">1</Item>
          <Item name="STATISTICS_MAXIMUM" sample="0">9</Item>
        </GDALMetadata>`
      })
    );
    const {assets} = (await getCOGMetadata(url)) as any;
    expect(assets.data['raster:bands'][0].statistics).toEqual({minimum: 1, maximum: 9});
  });

  it('omits statistics when every pixel is NoData', async () => {
    const {url} = serve(createGeoTIFF(() => 0));
    const {assets} = (await getCOGMetadata(url)) as any;
    expect(assets.data['raster:bands'][0]).not.toHaveProperty('statistics');
  });

  it('rejects data types that the shaders cannot read', async () => {
    const {url} = serve(createGeoTIFF(() => 1, {sampleFormat: 5}));
    await expect(getCOGMetadata(url)).rejects.toThrow('not supported');
  });
});

describe('openCOG', () => {
  it('reads each header once, but retries after a failure', async () => {
    const {url, fromUrl} = serve(createGeoTIFF(() => 1));
    fromUrl.mockRejectedValueOnce(new Error('offline'));
    await expect(openCOG(url)).rejects.toThrow('offline');
    expect(await openCOG(url)).toBe(await openCOG(url));
    expect(fromUrl).toHaveBeenCalledTimes(2);
  });
});

describe('pixels', () => {
  const base = {count: 2, width: 2, height: 2, mask: null, nodata: 0};
  const interleaved = {
    ...base,
    layout: 'pixel-interleaved',
    data: new Uint16Array([0, 0, 0, 7, 5, 0, 5, 7])
  } as unknown as RasterArray;
  const separate = {
    ...base,
    layout: 'band-separate',
    bands: [new Uint16Array([0, 0, 5, 5]), new Uint16Array([0, 7, 0, 7])]
  } as unknown as RasterArray;

  it.each([
    ['interleaved', interleaved],
    ['separate', separate]
  ])('reads %s bands and masks pixels without any data', (_, array) => {
    expect(Array.from(getCOGBand(array, 0))).toEqual([0, 0, 5, 5]);
    expect(Array.from(getCOGBand(array, 1))).toEqual([0, 7, 0, 7]);
    expect(Array.from(getCOGMask(array))).toEqual([0, 255, 255, 255]);
  });

  it('prefers the mask of the file, then its alpha band', () => {
    expect(Array.from(getCOGMask(interleaved, 1))).toEqual([0, 255, 0, 255]);
    const mask = new Uint8Array([1, 0, 0, 1]);
    expect(Array.from(getCOGMask({...interleaved, mask}, 1))).toEqual([255, 0, 0, 255]);
  });

  it('keeps every pixel without a NoData value, except NaN', () => {
    const array = {
      ...base,
      count: 1,
      nodata: null,
      layout: 'band-separate',
      bands: [new Float32Array([0, NaN, 1, 2])]
    } as unknown as RasterArray;
    expect(Array.from(getCOGMask(array))).toEqual([255, 0, 255, 255]);
  });
});
