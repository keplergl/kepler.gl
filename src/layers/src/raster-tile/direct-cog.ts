// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {COGSource} from '@developmentseed/deck.gl-geotiff';
import type {DecoderPool, GeoTIFF, Overview} from '@developmentseed/geotiff';
import type {Texture} from '@luma.gl/core';
import {
  createRasterTextures,
  getRasterPipeline,
  type RasterPipelineStep
} from '@kepler.gl/deckgl-layers';
import {getCOGAlphaBand, getCOGBand, getCOGMask} from '@kepler.gl/table';

import {getBandTextureData, getModules} from './gpu-utils';
import type {ColormapImageData, ImageData, RenderSubLayersProps} from './types';

/** Bands the shaders can combine. */
const MAX_BANDS = 4;

/**
 * deck.gl applies a gamma to a layer's opacity. kepler's raster shader uses the value as it is, so
 * undo the gamma to draw both the same way.
 */
const OPACITY_GAMMA = 2.2;

type Device = Texture['device'];
type TextureMap = NonNullable<ReturnType<typeof createRasterTextures>>;

export type DirectCOGTileData = {
  /** CPU copies, used to read pixel values under the cursor and inside polygons. */
  images: ImageData;
  textures: TextureMap;
  device: Device;
  minPixelValue: number;
  maxPixelValue: number;
  width: number;
  height: number;
  byteLength: number;
};

/** Converts between a tile's pixels and the map, for tiles that are not on the Web Mercator grid. */
export type TileGeoreference = {
  lngLatToUV: (lng: number, lat: number) => [number, number];
  pixelToLngLat: (col: number, row: number) => [number, number];
};

/** File bands to load, in the order in which the shaders use them. */
export function getDirectCOGBands(
  loadBandIndexes: number[],
  renderBandIndexes?: number[] | null
): number[] {
  // A tile server returns every band and the GPU reorders them. Here the bands are already split,
  // so only those on screen are uploaded.
  const bands = renderBandIndexes
    ? renderBandIndexes.map(index => loadBandIndexes[index])
    : loadBandIndexes;
  return bands.slice(0, MAX_BANDS);
}

export async function loadDirectCOGTile(
  image: GeoTIFF | Overview,
  {
    bands,
    device,
    getMinMax,
    pool,
    signal,
    x,
    y
  }: {
    bands: number[];
    device: Device;
    getMinMax: (images: ImageData['imageBands']) => [number, number];
    pool: DecoderPool;
    signal?: AbortSignal;
    x: number;
    y: number;
  }
): Promise<DirectCOGTileData | null> {
  try {
    const {array} = await image.fetchTile(x, y, {boundless: false, pool, signal});
    // The layer no longer tracks tiles that finish after it dropped them.
    if (signal?.aborted) {
      return null;
    }
    const {width, height} = array;
    const geotiff = 'geotiff' in image ? image.geotiff : image;
    const imageBands = bands.map(band =>
      getBandTextureData(getCOGBand(array, band), width, height)
    );
    const imageMask = getBandTextureData(
      getCOGMask(array, getCOGAlphaBand(geotiff), bands),
      width,
      height
    );
    const textures = createRasterTextures(device, {imageBands, imageMask});
    if (!textures) {
      return null;
    }
    const [minPixelValue, maxPixelValue] = getMinMax(imageBands);
    const byteLength = [...imageBands, imageMask].reduce(
      (total, {data}) => total + data.byteLength,
      0
    );
    return {
      images: {imageBands, imageMask},
      textures,
      device,
      minPixelValue,
      maxPixelValue,
      width,
      height,
      // One copy in memory and one on the GPU.
      byteLength: byteLength * 2
    };
  } catch (error) {
    if (signal?.aborted || (error as Error)?.name === 'AbortError') {
      return null;
    }
    throw error;
  }
}

// Colormaps are small and shared by every tile, so they live as long as their source image.
const colormapTextures = new WeakMap<Device, WeakMap<ColormapImageData, Texture>>();

function getColormapTexture(device: Device, colormap: ColormapImageData): Texture | null {
  let textures = colormapTextures.get(device);
  if (!textures) {
    textures = new WeakMap();
    colormapTextures.set(device, textures);
  }
  let texture = textures.get(colormap) || null;
  if (!texture) {
    texture = (createRasterTextures(device, {imageColormap: colormap})?.imageColormap ||
      null) as Texture | null;
    if (texture) {
      textures.set(colormap, texture);
    }
  }
  return texture;
}

/** Style one tile with the same shader modules as tiles from a tile server. */
export function renderDirectCOGTile(
  tile: DirectCOGTileData,
  {
    colormap,
    hasShadowEffect,
    ...props
  }: Omit<RenderSubLayersProps, 'data' | 'tile' | 'id' | 'currentTime'> & {
    colormap: ColormapImageData | null;
    hasShadowEffect?: boolean;
  }
): {renderPipeline: RasterPipelineStep[]} {
  const {modules, moduleProps} = getModules({
    images: {...tile.images, imageColormap: colormap},
    props: {
      ...props,
      renderBandIndexes: null,
      minPixelValue: Number.isFinite(props.minPixelValue)
        ? props.minPixelValue
        : tile.minPixelValue,
      maxPixelValue: Number.isFinite(props.maxPixelValue) ? props.maxPixelValue : tile.maxPixelValue
    } as RenderSubLayersProps
  });
  return {
    renderPipeline: getRasterPipeline(
      modules,
      {
        ...moduleProps,
        ...tile.textures,
        ...(colormap ? {imageColormap: getColormapTexture(tile.device, colormap)} : {})
      },
      // Toggling shadows changes the shader's default modules, so it has to recompile.
      hasShadowEffect ? 'shadow' : ''
    )
  };
}

export function getDirectCOGOpacity(opacity: number): number {
  return Math.pow(opacity, OPACITY_GAMMA);
}

type DirectCOGTileHeader = {
  index: {x: number; y: number; z: number};
  bbox: any;
  content?: DirectCOGTileData | null;
  inverseTransform?: (x: number, y: number) => number[];
  forwardTransform?: (x: number, y: number) => number[];
};

/** Tiles in the shape used to identify pixels, with the transforms of the file's own grid. */
export function toIdentifiableTiles(tiles: (DirectCOGTileHeader | null)[], source: COGSource) {
  const {projectFrom4326, projectTo4326} = source.tilesetDescriptor;
  return tiles.flatMap(tile => {
    const data = tile?.content;
    const {forwardTransform, inverseTransform} = tile || {};
    if (!tile || !data || !forwardTransform || !inverseTransform) {
      return [];
    }
    const georeference: TileGeoreference = {
      lngLatToUV: (lng, lat) => {
        const [x, y] = projectFrom4326(lng, lat);
        const [col, row] = inverseTransform(x, y);
        return [col / data.width, row / data.height];
      },
      pixelToLngLat: (col, row) => {
        const [x, y] = forwardTransform(col + 0.5, row + 0.5);
        const [lng, lat] = projectTo4326(x, y);
        return [lng, lat];
      }
    };
    return [{index: tile.index, bbox: tile.bbox, data, georeference}];
  });
}
