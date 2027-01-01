// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/**
 * Builds terrain meshes in the browser from DEM image tiles (Terrarium or Mapbox Terrain-RGB),
 * so that raster tile layers can be elevated without a mesh server.
 */

import {parse} from '@loaders.gl/core';
import {ImageLoader} from '@loaders.gl/images';
import {PMTilesSource, PMTilesTileSource} from '@loaders.gl/pmtiles';
import Martini from '@mapbox/martini';

import {isPMTilesUrl} from '@kepler.gl/common-utils';
import {getApplicationConfig, RasterElevationSource} from '@kepler.gl/utils';

import {TerrainData} from './types';

type TileIndex = {x: number; y: number; z: number};

type DemImage = {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
};

/** Decoded elevations in meters, row by row from the north-west corner */
export type DemGrid = {
  elevations: Float32Array;
  width: number;
  height: number;
  /** Number of extra columns and rows copied from the tiles to the east and south */
  border?: number;
};

const DEFAULT_MAX_ZOOM = 15;

// Raster tiles cover at most 512 screen pixels, so a finer grid only slows down meshing.
const MAX_MESH_SIZE = 256;
// Keeps deeply overzoomed terrain smooth instead of showing single DEM pixels as facets.
const MIN_MESH_SIZE = 16;

// A decoded 512px tile takes 1MB. Missing tiles are kept as null to avoid repeated requests.
const MAX_CACHED_TILES = 96;

// Statuses that tile hosts use for tiles outside of their coverage
const MISSING_TILE_STATUSES = [204, 404];

const MAX_COVERAGE_ENDS = 4096;

// Missing tiles whose parent exists. The source has no more detailed tiles below them.
const coverageEnds = new Set<string>();
const demTileCache = new Map<string, Promise<DemGrid | null>>();
const pmtilesSources = new Map<string, PMTilesTileSource>();
const martiniBySize = new Map<number, Martini>();

/**
 * DEM source for a raster dataset. A source saved with the dataset wins over the application one.
 */
export function getRasterElevationSource(
  metadata?: {rasterElevationSource?: RasterElevationSource | null} | null
): RasterElevationSource | null {
  const source = metadata?.rasterElevationSource ?? getApplicationConfig().rasterElevationSource;
  return source?.url ? source : null;
}

/**
 * True when a raster dataset has either DEM tiles or a mesh server to load elevation from.
 */
export function isRasterElevationAvailable(
  metadata?: {
    rasterElevationSource?: RasterElevationSource | null;
    rasterTileServerUrls?: string[];
    rasterServerSupportsElevation?: boolean;
  } | null
): boolean {
  return Boolean(
    getRasterElevationSource(metadata) ||
      (metadata?.rasterTileServerUrls?.length &&
        (metadata.rasterServerSupportsElevation ??
          getApplicationConfig().rasterServerSupportsElevation))
  );
}

export function decodeDemImage(
  {data, width, height}: DemImage,
  encoding: RasterElevationSource['encoding'] = 'terrarium'
): DemGrid {
  const elevations = new Float32Array(width * height);
  for (let i = 0; i < elevations.length; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const a = data[i * 4 + 3];
    // Black or transparent pixels mark missing data. Decoding them would create deep pits.
    if (a !== 0 && (r || g || b)) {
      elevations[i] =
        encoding === 'mapbox'
          ? (r * 65536 + g * 256 + b) * 0.1 - 10000
          : r * 256 + g + b / 256 - 32768;
    }
  }
  return {elevations, width, height};
}

/**
 * Extend a DEM tile with the first column and row of the tiles to the east and south, so that
 * meshes on both sides of the tile edge use the same elevations there. Where a neighbor isn't
 * available, the last pixels of the tile are repeated.
 */
export function addDemBorder(
  dem: DemGrid,
  neighbors: {east?: DemGrid | null; south?: DemGrid | null; southEast?: DemGrid | null}
): DemGrid {
  const {width, height} = dem;
  const isCompatible = (grid?: DemGrid | null): grid is DemGrid =>
    grid?.width === width && grid.height === height;
  const {east, south, southEast} = neighbors;
  const stride = width + 1;
  const elevations = new Float32Array(stride * (height + 1));

  for (let y = 0; y < height; y++) {
    const row = dem.elevations.subarray(y * width, (y + 1) * width);
    elevations.set(row, y * stride);
    elevations[y * stride + width] = isCompatible(east)
      ? east.elevations[y * width]
      : row[width - 1];
  }

  const lastRow = isCompatible(south)
    ? south.elevations.subarray(0, width)
    : dem.elevations.subarray((height - 1) * width);
  elevations.set(lastRow, height * stride);
  elevations[height * stride + width] = isCompatible(southEast)
    ? southEast.elevations[0]
    : lastRow[width - 1];

  return {elevations, width: stride, height: height + 1, border: 1};
}

function sampleElevation({elevations, width, height}: DemGrid, x: number, y: number): number {
  const clampedX = Math.min(x, width - 1);
  const clampedY = Math.min(y, height - 1);
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = Math.min(x0 + 1, width - 1);
  const y1 = Math.min(y0 + 1, height - 1);
  const fx = clampedX - x0;
  const fy = clampedY - y0;
  const top = elevations[y0 * width + x0] * (1 - fx) + elevations[y0 * width + x1] * fx;
  const bottom = elevations[y1 * width + x0] * (1 - fx) + elevations[y1 * width + x1] * fx;
  return top * (1 - fy) + bottom * fy;
}

function tileToLngLat(x: number, y: number, z: number): [number, number] {
  const scale = Math.pow(2, z);
  const lng = (x / scale) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / scale))) * 180) / Math.PI;
  return [lng, lat];
}

function getMartini(meshSize: number): Martini {
  let martini = martiniBySize.get(meshSize);
  if (!martini) {
    martini = new Martini(meshSize + 1);
    martiniBySize.set(meshSize, martini);
  }
  return martini;
}

/**
 * Triangle edges that lie on the tile border, in the winding order of their triangle.
 */
function getBorderEdges(
  vertices: Uint16Array,
  triangles: Uint32Array,
  meshSize: number
): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = triangles[i + j];
      const b = triangles[i + ((j + 1) % 3)];
      const ax = vertices[a * 2];
      const ay = vertices[a * 2 + 1];
      const isVertical = ax === vertices[b * 2] && (ax === 0 || ax === meshSize);
      const isHorizontal = ay === vertices[b * 2 + 1] && (ay === 0 || ay === meshSize);
      if (isVertical || isHorizontal) {
        edges.push([a, b]);
      }
    }
  }
  return edges;
}

/**
 * Create a terrain mesh for a tile from a DEM tile that covers it.
 * @param dem decoded DEM tile
 * @param demIndex index of the DEM tile, either the tile itself or one of its ancestors
 * @param index index of the tile to create the mesh for
 * @param meshMaxError maximum vertical error of the simplified mesh in meters
 * @param skirtHeight length in meters of the vertical skirts that hide gaps between tiles
 */
export function createDemMesh(
  dem: DemGrid,
  demIndex: TileIndex,
  index: TileIndex,
  meshMaxError: number,
  skirtHeight: number
): TerrainData {
  // Part of the DEM tile covered by the requested tile
  const scale = Math.pow(2, index.z - demIndex.z);
  const cropWidth = (dem.width - (dem.border ?? 0)) / scale;
  const cropHeight = (dem.height - (dem.border ?? 0)) / scale;
  const cropX = (index.x - demIndex.x * scale) * cropWidth;
  const cropY = (index.y - demIndex.y * scale) * cropHeight;

  // Martini requires a grid of 2^n + 1 points
  const cropSize = Math.max(1, Math.min(cropWidth, cropHeight));
  const meshSize = Math.min(
    MAX_MESH_SIZE,
    Math.max(MIN_MESH_SIZE, Math.pow(2, Math.floor(Math.log2(cropSize))))
  );
  const gridSize = meshSize + 1;
  const grid = new Float32Array(gridSize * gridSize);
  for (let y = 0, i = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++, i++) {
      grid[i] = sampleElevation(
        dem,
        cropX + (x / meshSize) * cropWidth,
        cropY + (y / meshSize) * cropHeight
      );
    }
  }

  const {vertices, triangles} = getMartini(meshSize).createTile(grid).getMesh(meshMaxError);
  const borderEdges = getBorderEdges(vertices, triangles, meshSize);
  const surfaceCount = vertices.length / 2;
  const vertexCount = surfaceCount + borderEdges.length * 2;

  const positions = new Float32Array(vertexCount * 3);
  const texCoords = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(triangles.length + borderEdges.length * 6);
  indices.set(triangles);

  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < surfaceCount; i++) {
    const x = vertices[i * 2];
    const y = vertices[i * 2 + 1];
    const u = x / meshSize;
    const v = y / meshSize;
    const elevation = grid[y * gridSize + x];
    const [lng, lat] = tileToLngLat(index.x + u, index.y + v, index.z);
    positions.set([lng, lat, elevation], i * 3);
    texCoords.set([u, v], i * 2);
    minZ = Math.min(minZ, elevation);
    maxZ = Math.max(maxZ, elevation);
  }

  borderEdges.forEach((edge, edgeIndex) => {
    const [a, b] = edge;
    const lowerA = surfaceCount + edgeIndex * 2;
    const lowerB = lowerA + 1;
    edge.forEach((source, offset) => {
      const target = lowerA + offset;
      positions.copyWithin(target * 3, source * 3, source * 3 + 3);
      positions[target * 3 + 2] -= skirtHeight;
      texCoords.copyWithin(target * 2, source * 2, source * 2 + 2);
    });
    indices.set([a, lowerB, b, lowerB, a, lowerA], triangles.length + edgeIndex * 6);
  });

  const [west, north] = tileToLngLat(index.x, index.y, index.z);
  const [east, south] = tileToLngLat(index.x + 1, index.y + 1, index.z);

  return {
    // The bounding box excludes skirts, as it defines the elevation range of visible tiles
    header: {
      vertexCount,
      boundingBox: [
        [west, south, minZ],
        [east, north, maxZ]
      ]
    },
    mode: 4,
    indices: {value: indices, size: 1},
    attributes: {
      POSITION: {value: positions, size: 3},
      TEXCOORD_0: {value: texCoords, size: 2}
    }
  };
}

function getPMTilesSource(url: string): PMTilesTileSource {
  let source = pmtilesSources.get(url);
  if (!source) {
    source = PMTilesSource.createDataSource(url, {}) as PMTilesTileSource;
    pmtilesSources.set(url, source);
  }
  return source;
}

async function fetchDemTile(url: string, {x, y, z}: TileIndex): Promise<ArrayBuffer | null> {
  if (isPMTilesUrl(url)) {
    const source = getPMTilesSource(url);
    try {
      // The source starts loading metadata on creation, so its failure has to be handled here
      await source.metadata;
      return await source.getTile({x, y, z, layers: []});
    } catch (error) {
      // Let the next tile open the archive again, unless another request has already done so
      if (pmtilesSources.get(url) === source) {
        pmtilesSources.delete(url);
      }
      throw error;
    }
  }
  const response = await fetch(
    url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
  );
  if (MISSING_TILE_STATUSES.includes(response.status)) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Failed to load elevation tile ${z}/${x}/${y}: ${response.status}`);
  }
  return response.arrayBuffer();
}

function getTileKey(source: RasterElevationSource, {x, y, z}: TileIndex): string {
  return `${source.encoding}|${source.url}|${z}/${x}/${y}`;
}

function getAncestor({x, y, z}: TileIndex, ancestorZ: number): TileIndex {
  const scale = Math.pow(2, z - ancestorZ);
  return {x: Math.floor(x / scale), y: Math.floor(y / scale), z: ancestorZ};
}

function markCoverageEnd(source: RasterElevationSource, index: TileIndex) {
  coverageEnds.add(getTileKey(source, index));
  if (coverageEnds.size > MAX_COVERAGE_ENDS) {
    coverageEnds.delete(coverageEnds.values().next().value as string);
  }
}

/** True when the tile, or one of its ancestors, is known to be past the detail of the source */
function isPastCoverage(source: RasterElevationSource, index: TileIndex): boolean {
  for (let z = index.z; z >= 0; z--) {
    if (coverageEnds.has(getTileKey(source, getAncestor(index, z)))) {
      return true;
    }
  }
  return false;
}

/**
 * Load and decode a DEM tile. Neighboring tiles share ancestors, so requests are cached and
 * are not tied to the abort signal of a single tile.
 * @returns null when the source has no such tile
 */
function loadDemTile(source: RasterElevationSource, index: TileIndex): Promise<DemGrid | null> {
  if (isPastCoverage(source, index)) {
    return Promise.resolve(null);
  }
  const key = getTileKey(source, index);
  let request = demTileCache.get(key);
  if (!request) {
    request = fetchDemTile(source.url, index).then(async buffer => {
      if (!buffer) {
        return null;
      }
      const image = await parse(buffer, ImageLoader, {image: {type: 'data'}});
      return decodeDemImage(image as DemImage, source.encoding);
    });
    // Let the next tile retry after a network error
    request.catch(() => demTileCache.delete(key));
  }
  // Move to the end, as the oldest entries are evicted first
  demTileCache.delete(key);
  demTileCache.set(key, request);
  if (demTileCache.size > MAX_CACHED_TILES) {
    demTileCache.delete(demTileCache.keys().next().value as string);
  }
  return request;
}

/**
 * Add elevations from neighboring DEM tiles when the requested tile reaches the edge of its DEM tile
 */
async function loadDemBorder(
  source: RasterElevationSource,
  dem: DemGrid,
  demIndex: TileIndex,
  index: TileIndex
): Promise<DemGrid> {
  const {x, y, z} = demIndex;
  const scale = Math.pow(2, index.z - z);
  const tileCount = Math.pow(2, z);
  const hasEast = (index.x + 1) % scale === 0;
  const hasSouth = (index.y + 1) % scale === 0 && y + 1 < tileCount;
  if (!hasEast && !hasSouth) {
    return dem;
  }

  // Neighbors only refine the edge, so the tile is still usable without them
  const loadNeighbor = (isNeeded: boolean, dx: number, dy: number) =>
    isNeeded
      ? loadDemTile(source, {x: (x + dx) % tileCount, y: y + dy, z}).catch(() => null)
      : null;
  const [east, south, southEast] = await Promise.all([
    loadNeighbor(hasEast, 1, 0),
    loadNeighbor(hasSouth, 0, 1),
    loadNeighbor(hasEast && hasSouth, 1, 1)
  ]);
  return addDemBorder(dem, {east, south, southEast});
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Elevation tile request was aborted', 'AbortError');
  }
}

/**
 * Load DEM data for a tile and convert it to a terrain mesh. Where the source has no tile at the
 * requested zoom, the closest available ancestor is used.
 * @returns null when elevation isn't available for the tile
 */
export async function loadDemTerrain(props: {
  source: RasterElevationSource;
  index: TileIndex;
  signal?: AbortSignal;
  meshMaxError: number;
  /** Skirt height in meters for a DEM tile of the same zoom level as the requested tile */
  skirtHeight: number;
}): Promise<TerrainData | null> {
  const {source, index, signal, meshMaxError, skirtHeight} = props;
  const minZoom = source.minZoom ?? 0;

  const maxZoom = Math.min(index.z, source.maxZoom ?? DEFAULT_MAX_ZOOM);

  for (let z = maxZoom; z >= minZoom; z--) {
    const scale = Math.pow(2, index.z - z);
    const demIndex = getAncestor(index, z);

    let dem: DemGrid | null;
    try {
      dem = await loadDemTile(source, demIndex);
    } catch {
      // Same as for mesh servers, imagery stays visible without elevation
      throwIfAborted(signal);
      return null;
    }
    // Aborted tiles have to be requested again, instead of being kept without elevation
    throwIfAborted(signal);
    if (dem) {
      if (z < maxZoom) {
        // Only a missing tile with an existing parent marks the end of coverage. Otherwise, the
        // empty low zooms of an archive that starts at a higher zoom would hide all of its tiles.
        markCoverageEnd(source, getAncestor(index, z + 1));
      }
      const demWithBorder = await loadDemBorder(source, dem, demIndex, index);
      throwIfAborted(signal);
      // Neighbors can use DEM tiles of another zoom level. The gap depends on the DEM resolution,
      // so skirts must not get shorter when a parent tile is stretched.
      return createDemMesh(demWithBorder, demIndex, index, meshMaxError, skirtHeight * scale);
    }
  }
  return null;
}
