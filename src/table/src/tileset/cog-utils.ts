// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {GeoTIFF, Overview, RasterArray, RasterTypedArray} from '@developmentseed/geotiff';
import type {JsonObjectOrArray} from '@kepler.gl/types';

import {loadCOGRuntime} from './cog-runtime';

/** Key of the only asset in the metadata, as named by Titiler. */
const COG_ASSET_ID = 'data';

/** Compute statistics from the coarsest image only when it takes a few requests to read. */
const MAX_STATISTICS_SIZE = 2048;
const MAX_STATISTICS_SAMPLES = 16_000_000;

const MAX_OPEN_COGS = 20;

/** Requests per file host. Browsers allow about this many HTTP/1.1 connections. */
const MAX_REQUESTS_PER_ORIGIN = 6;

type BandStatistics = {minimum: number; maximum: number; mean?: number; stddev?: number};

const openCOGs = new Map<string, Promise<GeoTIFF>>();
let concurrencyLimiter:
  | InstanceType<typeof import('@developmentseed/geotiff')['PerOriginSemaphore']>
  | undefined;

/** Open a Cloud Optimized GeoTIFF. The header is read once and shared by its metadata and layers. */
export function openCOG(url: string): Promise<GeoTIFF> {
  const cached = openCOGs.get(url);
  if (cached) {
    return cached;
  }
  const opened = loadCOGRuntime().then(({geotiff: {GeoTIFF: Reader, PerOriginSemaphore}}) => {
    concurrencyLimiter ??= new PerOriginSemaphore({maxRequests: MAX_REQUESTS_PER_ORIGIN});
    return Reader.fromUrl(url, {concurrencyLimiter});
  });
  openCOGs.set(url, opened);
  // A failed read must not block the next attempt.
  opened.catch(() => openCOGs.delete(url));
  if (openCOGs.size > MAX_OPEN_COGS) {
    openCOGs.delete(openCOGs.keys().next().value as string);
  }
  return opened;
}

function getBand(array: RasterArray, band: number) {
  return array.layout === 'band-separate'
    ? {data: array.bands[band], offset: 0, stride: 1}
    : {data: array.data, offset: band, stride: array.count};
}

/** Index of the alpha band, or -1. */
export function getCOGAlphaBand(geotiff: GeoTIFF): number {
  return geotiff.colorInterp.findIndex(name => String(name) === 'alpha');
}

/**
 * Validity of each pixel, as 255 or 0. Uses the file's mask, then its alpha band. Otherwise a pixel
 * is valid when any of `dataBands` (all by default) has a value other than NoData, like the mask
 * returned by Titiler for the requested bands.
 */
export function getCOGMask(
  array: RasterArray,
  alphaBand = -1,
  dataBands: number[] = Array.from({length: array.count}, (_, i) => i)
): Uint8Array {
  const {height, width, mask, nodata} = array;
  const size = width * height;
  const result = new Uint8Array(size);
  if (mask) {
    for (let i = 0; i < size; i++) {
      result[i] = mask[i] ? 255 : 0;
    }
    return result;
  }
  const bands = alphaBand >= 0 ? [alphaBand] : dataBands;
  // Alpha is a validity flag, so 0 is its NoData value whatever the file declares.
  const invalid = alphaBand >= 0 ? 0 : nodata;
  for (const index of bands) {
    const {data, offset, stride} = getBand(array, index);
    for (let i = 0; i < size; i++) {
      const value = data[i * stride + offset];
      if (value !== invalid && !Number.isNaN(value)) {
        result[i] = 255;
      }
    }
  }
  return result;
}

/** Copy one band out of a decoded tile. */
export function getCOGBand(array: RasterArray, band: number): RasterTypedArray {
  const {data, offset, stride} = getBand(array, band);
  if (stride === 1) {
    return data;
  }
  const size = array.width * array.height;
  const result = new (data.constructor as new (length: number) => typeof data)(size);
  for (let i = 0; i < size; i++) {
    result[i] = data[i * stride + offset];
  }
  return result;
}

function computeStatistics(array: RasterArray, mask: Uint8Array): (BandStatistics | null)[] {
  return Array.from({length: array.count}, (_, index) => {
    const {data, offset, stride} = getBand(array, index);
    let minimum = Infinity;
    let maximum = -Infinity;
    let count = 0;
    let mean = 0;
    let squares = 0;
    for (let i = 0; i < mask.length; i++) {
      const value = data[i * stride + offset];
      if (!mask[i] || value === array.nodata || !Number.isFinite(value)) {
        continue;
      }
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
      count++;
      const delta = value - mean;
      mean += delta / count;
      squares += delta * (value - mean);
    }
    return count ? {minimum, maximum, mean, stddev: Math.sqrt(squares / count)} : null;
  });
}

/** Statistics saved in the file, or else measured on its coarsest overview. */
async function getStatistics(geotiff: GeoTIFF): Promise<(BandStatistics | null)[]> {
  const {count, storedStats} = geotiff;
  const stored = Array.from({length: count}, (_, i) => {
    const stats = storedStats?.get(i + 1);
    return typeof stats?.min === 'number' && typeof stats?.max === 'number'
      ? {
          minimum: stats.min,
          maximum: stats.max,
          ...(typeof stats.mean === 'number' ? {mean: stats.mean} : {}),
          ...(typeof stats.std === 'number' ? {stddev: stats.std} : {})
        }
      : null;
  });
  if (stored.every(Boolean)) {
    return stored;
  }

  const coarsest: GeoTIFF | Overview = geotiff.overviews[geotiff.overviews.length - 1] ?? geotiff;
  if (
    Math.max(coarsest.width, coarsest.height) > MAX_STATISTICS_SIZE ||
    coarsest.width * coarsest.height * count > MAX_STATISTICS_SAMPLES
  ) {
    return stored;
  }
  const {
    geotiff: {DecoderPool}
  } = await loadCOGRuntime();
  const array = await coarsest.read({pool: new DecoderPool()});
  const computed = computeStatistics(array, getCOGMask(array, getCOGAlphaBand(geotiff)));
  return stored.map((stats, i) => stats || computed[i]);
}

function getDataType(geotiff: GeoTIFF): string {
  const {bitsPerSample, sampleFormat} = geotiff.cachedPrimaryImageTags;
  const kind = {1: 'uint', 2: 'int', 3: 'float'}[Number(sampleFormat[0])];
  // Bit-packed masks are decoded to one byte per pixel.
  const bits = Math.max(8, bitsPerSample[0]);
  const supported = kind === 'float' ? [32, 64] : [8, 16, 32];
  if (!kind || !supported.includes(bits)) {
    throw new Error('This GeoTIFF data type is not supported.');
  }
  return `${kind}${bits}`;
}

/** Band names written by GDAL, by zero-based band index. */
function getBandDescriptions(geotiff: GeoTIFF): Map<number, string> {
  const descriptions = new Map<number, string>();
  const xml = geotiff.cachedPrimaryImageTags.gdalMetadata;
  if (xml) {
    const items = new DOMParser().parseFromString(String(xml), 'text/xml').querySelectorAll('Item');
    items.forEach(item => {
      const sample = item.getAttribute('sample');
      const text = item.textContent?.trim();
      if (item.getAttribute('role') === 'description' && sample !== null && text) {
        descriptions.set(Number(sample), text);
      }
    });
  }
  return descriptions;
}

async function getBounds(geotiff: GeoTIFF): Promise<[number, number, number, number]> {
  const {
    proj: {epsgResolver, geographicBounds, parseWkt, projectionFunctions}
  } = await loadCOGRuntime();
  const {crs} = geotiff;
  const projection = typeof crs === 'number' ? await epsgResolver(crs) : parseWkt(crs);
  const [minX, minY, maxX, maxY] = geotiff.bbox;
  const [west, south, east, north] = geographicBounds(
    [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY]
    ],
    projectionFunctions(projection).projectTo4326
  );
  // Fitting the map needs both endpoints within ±180.
  return east > 180 ? [-180, south, 180, north] : [west, south, east, north];
}

/**
 * Describe a Cloud Optimized GeoTIFF as a STAC Item, reading only the file itself. The result has
 * the shape of Titiler's `/cog/stac` response, so the raster layer treats both the same way.
 * `directCOG` tells the layer to read tiles from the file instead of a tile server.
 */
export async function getCOGMetadata(url: string): Promise<JsonObjectOrArray> {
  const geotiff = await openCOG(url);
  const dataType = getDataType(geotiff);
  const [bbox, statistics] = await Promise.all([getBounds(geotiff), getStatistics(geotiff)]);
  const {colorInterp, count, nodata, offsets, scales} = geotiff;
  const descriptions = getBandDescriptions(geotiff);
  const [west, south, east, north] = bbox;

  return {
    type: 'Feature',
    stac_version: '1.1.0',
    stac_extensions: [
      'https://stac-extensions.github.io/raster/v1.1.0/schema.json',
      'https://stac-extensions.github.io/eo/v1.1.0/schema.json'
    ],
    id: new URL(url).pathname.split('/').filter(Boolean).pop() || url,
    directCOG: true,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south]
        ]
      ]
    },
    bbox,
    properties: {datetime: null},
    links: [],
    assets: {
      [COG_ASSET_ID]: {
        href: url,
        type: 'image/tiff; application=geotiff',
        roles: [],
        'raster:bands': Array.from({length: count}, (_, i) => ({
          data_type: dataType,
          scale: scales[i],
          offset: offsets[i],
          ...(nodata === null ? {} : {nodata: Number.isNaN(nodata) ? 'nan' : nodata}),
          ...(statistics[i] ? {statistics: statistics[i]} : {})
        })),
        'eo:bands': Array.from({length: count}, (_, i) => ({
          name: `b${i + 1}`,
          description: descriptions.get(i) || String(colorInterp[i] ?? 'undefined')
        }))
      }
    }
  } as unknown as JsonObjectOrArray;
}
