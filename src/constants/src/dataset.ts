// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

export enum DatasetType {
  LOCAL = 'local',
  EXTERNALLY_HOSTED = 'externally-hosted',
  VECTOR_TILE = 'vector-tile',
  RASTER_TILE = 'raster-tile',
  WMS_TILE = 'wms-tile',
  ARCGIS_IMAGE = 'arcgis-image',
  TILE_3D = 'tile-3d',
  BITMAP = 'bitmap',
  ZARR = 'zarr'
}

export const REMOTE_FILE_FORMATS = [
  'auto',
  'csv',
  'geojson',
  'json',
  'arrow',
  'parquet',
  'geojsonl',
  'ndjson',
  'kml',
  'gpx',
  'tcx',
  'shp',
  'xlsx',
  'fgb'
] as const;
export type RemoteFileFormat = (typeof REMOTE_FILE_FORMATS)[number];

export const REMOTE_FILE_MIME_TYPES: Record<Exclude<RemoteFileFormat, 'auto'>, string> = {
  csv: 'text/csv',
  geojson: 'application/geo+json',
  json: 'application/json',
  arrow: 'application/vnd.apache.arrow.file',
  parquet: 'application/vnd.apache.parquet',
  geojsonl: 'application/geo+x-ndjson',
  ndjson: 'application/x-ndjson',
  kml: 'application/vnd.google-earth.kml+xml',
  gpx: 'application/gpx+xml',
  tcx: 'application/vnd.garmin.tcx+xml',
  shp: 'application/x-esri-shapefile',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  fgb: 'application/x-flatgeobuf'
};

export const REMOTE_FILE_EXTENSIONS: Record<Exclude<RemoteFileFormat, 'auto'>, string> = {
  csv: 'csv',
  geojson: 'geojson',
  json: 'json',
  arrow: 'arrow',
  parquet: 'parquet',
  geojsonl: 'geojsonl',
  ndjson: 'ndjson',
  kml: 'kml',
  gpx: 'gpx',
  tcx: 'tcx',
  shp: 'shp',
  xlsx: 'xlsx',
  fgb: 'fgb'
};

export const MIME_TO_REMOTE_FILE_EXTENSION: Record<string, string> = {
  'text/csv': 'csv',
  'text/tab-separated-values': 'tsv',
  'application/geo+json': 'geojson',
  'application/vnd.geo+json': 'geojson',
  'application/json': 'json',
  'application/vnd.apache.arrow.file': 'arrow',
  'application/vnd.apache.arrow.stream': 'arrow',
  'application/vnd.apache.parquet': 'parquet',
  'application/x-parquet': 'parquet',
  'application/geo+x-ndjson': 'geojsonl',
  'application/geo+x-ldjson': 'geojsonl',
  'application/geo+json-seq': 'geojsonl',
  'application/x-ndjson': 'ndjson',
  'application/jsonlines': 'ndjson',
  'application/json-seq': 'ndjson',
  'application/vnd.google-earth.kml+xml': 'kml',
  'application/gpx+xml': 'gpx',
  'application/vnd.garmin.tcx+xml': 'tcx',
  'application/x-esri-shapefile': 'shp',
  'application/shp': 'shp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/x-flatgeobuf': 'fgb',
  'application/flatgeobuf': 'fgb'
};

export const DATASET_REFRESH_INTERVAL_OPTIONS: {value: number; labelId: string}[] = [
  {value: 0, labelId: 'datasetTitle.refreshOff'},
  {value: 10_000, labelId: 'datasetTitle.refresh10s'},
  {value: 15_000, labelId: 'datasetTitle.refresh15s'},
  {value: 60_000, labelId: 'datasetTitle.refresh1m'},
  {value: 300_000, labelId: 'datasetTitle.refresh5m'},
  {value: 900_000, labelId: 'datasetTitle.refresh15m'}
];

/** Select value for a user-entered interval that is not one of the presets. */
export const DATASET_REFRESH_CUSTOM_VALUE = 'custom';
/** Default custom poll interval when switching from Off to Custom. */
export const DATASET_REFRESH_DEFAULT_CUSTOM_MS = 30_000;
export const DATASET_REFRESH_MIN_INTERVAL_MS = 100;

export function isPresetDatasetRefreshInterval(ms: number): boolean {
  return DATASET_REFRESH_INTERVAL_OPTIONS.some(option => option.value === ms);
}

export type ExternalDatasetRefreshStatus = 'idle' | 'loading' | 'error';

export type ExternalDatasetMetadata = {
  /** Remote URL of the dataset file. */
  source: string;
  /** Optional format hint for extensionless URLs (SAS keys, etc). */
  format?: Exclude<RemoteFileFormat, 'auto'> | string;
  /** Last known size of the hosted resource, in bytes. */
  size?: number;
  /** Poll interval in ms. Omitted or 0 means manual refresh only. */
  refreshIntervalMs?: number;
};

/** Runtime copy of {@link ExternalDatasetMetadata} with `format` renamed to avoid colliding with DATASET_FORMATS. */
export type ExternalDatasetRuntimeMetadata = {
  source: string;
  sourceFormat?: Exclude<RemoteFileFormat, 'auto'> | string;
  size?: number;
  refreshIntervalMs?: number;
  etag?: string;
  lastModified?: string;
  lastFetchedAt?: number;
  refreshStatus?: ExternalDatasetRefreshStatus;
  refreshError?: string;
  /** Download progress 0–100 while `refreshStatus` is `loading`. */
  refreshProgress?: number;
};

export function getDatasetRefreshIntervalMs(metadata?: {refreshIntervalMs?: unknown}): number {
  const value = metadata?.refreshIntervalMs;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Parse a seconds field into ms, or null if the input is not a positive number. */
export function parseCustomRefreshIntervalMs(secondsText: string): number | null {
  const seconds = Number.parseFloat(secondsText);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  return Math.max(DATASET_REFRESH_MIN_INTERVAL_MS, Math.round(seconds * 1000));
}

/** Display string for the custom seconds input (keeps tenths for sub-second values). */
export function formatCustomRefreshSeconds(ms: number): string {
  const seconds = Math.max(DATASET_REFRESH_MIN_INTERVAL_MS, ms) / 1000;
  if (Number.isInteger(seconds)) {
    return String(seconds);
  }
  return String(Number(seconds.toFixed(3)));
}

export function getRemoteSourceFormat(metadata?: {
  sourceFormat?: unknown;
  format?: unknown;
}): string | undefined {
  const candidate =
    (typeof metadata?.sourceFormat === 'string' && metadata.sourceFormat) ||
    (typeof metadata?.format === 'string' && metadata.format) ||
    undefined;
  if (
    candidate &&
    candidate !== 'auto' &&
    Object.prototype.hasOwnProperty.call(REMOTE_FILE_EXTENSIONS, candidate)
  ) {
    return candidate;
  }
  return undefined;
}

export enum RemoteTileFormat {
  MVT = 'mvt',
  PMTILES = 'pmtiles',
  WMS = 'wms'
}

export enum PMTilesType {
  RASTER = 'raster',
  MVT = 'mvt'
}

export const REMOTE_TILE = 'remote';

export type VectorTileDatasetMetadata = {
  type: typeof REMOTE_TILE;
  remoteTileFormat: RemoteTileFormat;
  tilesetDataUrl: string;
  tilesetMetadataUrl?: string;
};

/**
 * Raster tileset metadata in STAC Item format. STAC version must be >= 1.0.0,
 * and the EO and Raster STAC extensions are required. This metadata shape can
 * be passed to the map to synchronously add a raster tileset.
 * @see https://github.com/radiantearth/stac-spec/blob/master/item-spec/item-spec.md
 */
export type RasterTileLocalMetadata = {
  type: 'Feature';

  /** URL for tileset metadata. */
  metadataUrl?: string;
  stac_version: string;
  stac_extensions: string[];
  assets: Record<string, any>;
};

/**
 * Raster tileset metadata with a remote metadata URL. This metadata can
 * be passed to the map to asynchronously load a raster tileset.
 */
export type RasterTileRemoteMetadata = {
  metadataUrl: string;
};

export enum RasterTileType {
  STAC = 'stac',
  PMTILES = 'pmtiles',
  /** A Cloud Optimized GeoTIFF read by the browser, without a tile server. */
  COG = 'cog'
}

export type RasterTileMetadataSourceType = {
  pmtilesType?: PMTilesType;
  /** `metadataUrl` is a Cloud Optimized GeoTIFF to read without a tile server. */
  directCOG?: boolean;
};

/**
 * Raster tileset metadata.
 */
export type RasterTileDatasetMetadata = (RasterTileLocalMetadata | RasterTileRemoteMetadata) &
  RasterTileMetadataSourceType;

export type WMSServiceLayer = {
  name: string;
  title: string;
  boundingBox: number[] | null;
  queryable?: boolean;
  legendUrl?: string | null;
};

export type WMSDatasetMetadata = {
  type: typeof REMOTE_TILE;
  remoteTileFormat: RemoteTileFormat.WMS;
  tilesetDataUrl: string;
  tilesetMetadataUrl: string;
  version: string;
  layers: WMSServiceLayer[];
  label?: string;
  attribution?: string;
};

/** ArcGIS services that render images on request. */
export type ArcGISImageServiceType = 'MapServer' | 'ImageServer';

/** A map service sublayer or an image service raster function. */
export type ArcGISServiceLayer = {
  /** Sublayer id or raster function name. Empty means the service's default view. */
  name: string;
  title: string;
};

export type ArcGISImageDatasetMetadata = {
  type: typeof REMOTE_TILE;
  serviceType: ArcGISImageServiceType;
  /** Service root, without a sublayer or query. */
  serviceUrl: string;
  label: string;
  attribution: string;
  /** [west, south, east, north], or null when the service projection is not handled. */
  bounds: [number, number, number, number] | null;
  maxImageWidth?: number;
  maxImageHeight?: number;
  /** Whether the service answers identify requests. */
  queryable: boolean;
  layers: ArcGISServiceLayer[];
  /** Name of the layer to show first, when the URL pointed at a sublayer. */
  defaultLayer?: string;
};

/** A non-spatial dimension of a Zarr variable, e.g. `time`, `band`, `depth`. */
export type ZarrDimensionInfo = {
  name: string;
  size: number;
  /**
   * Coordinate values for the dimension, when the store exposes a matching
   * coordinate array. Time coordinates are decoded to epoch milliseconds.
   */
  values?: (number | string | boolean)[];
  /** Preserve coordinate semantics instead of guessing from its name or dtype. */
  kind?: 'time' | 'duration' | 'number' | 'category';
  units?: string;
  calendar?: string;
  standardName?: string;
  /** Original offsets for decoded CF time coordinates. */
  rawValues?: (number | string | boolean)[];
};

/** Empty/missing keeps the original automatic layer time axis. */
export type ZarrAxisConfig =
  | {kind?: 'auto' | 'off'}
  | {kind: 'dimension'; dimension: string}
  | {kind: 'forecast'; referenceTime: string; leadTime: string};

export type ZarrVariableInfo = {
  /** Path of the variable within the Zarr group. Empty for a root-level array. */
  path: string;
  /**
   * Node to open for rendering, when it differs from `path`. A pyramid keeps
   * its levels under a shared parent, so the renderer is handed that parent
   * while each variable keeps its own identity.
   */
  nodePath?: string;
  /** Name of the array itself, i.e. the last path segment. */
  name: string;
  /**
   * Label to show in variable pickers. Equal to `name`, qualified with enough
   * leading path segments to stay unique when sibling groups hold arrays of the
   * same name, e.g. `FUTUR/evap_total` and `HISTO/evap_total`.
   */
  displayName: string;
  /**
   * GeoZarr-convention attributes describing the spatial grid. Taken from the
   * store when it declares them, otherwise derived from CF/GDAL metadata.
   */
  geoAttrs?: Record<string, unknown>;
  /** Parsed grid and pyramid settings for this variable, independent of the active variable. */
  spatialMetadata?: Pick<
    ZarrDatasetMetadata,
    'crs' | 'axes' | 'xAxisIndex' | 'yAxisIndex' | 'levels' | 'webMercatorPyramid' | 'bounds'
  >;
  /** Shape of the finest resolution level. */
  shape: number[];
  /** Chunk shape of the finest resolution level. */
  chunks: number[];
  dtype: string;
  /** Non-spatial dimensions, in array order. */
  nonSpatialDims: ZarrDimensionInfo[];
  /** The non-spatial dimension recognized as time, when present. */
  timeDimension?: ZarrDimensionInfo;
  /** Value range advertised by the array attrs, used as the default rescale. */
  dataRange?: [number, number];
  /** Fill value advertised by the array attrs or zarr metadata. */
  nodataValue?: number;
};

export type ZarrDatasetMetadata = {
  /** Root URL of the Zarr store. */
  url: string;
  /** Path of the selected variable within the store. */
  variable?: string;
  crs?: {code?: string; wkt2?: string};
  /** Geographic extent of the selected variable, [west, south, east, north] in degrees. */
  bounds?: [number, number, number, number] | null;
  /** Axis names of the selected variable, e.g. `['time', 'y', 'x']`. */
  axes: string[];
  xAxisIndex: number;
  yAxisIndex: number;
  /** Resolution levels, finest first. */
  levels: {path: string; shape: number[]; chunks: number[]}[];
  /**
   * Set when every level is reprojected to EPSG:3857 and spans the whole world,
   * which is what `ndpyramid`'s `pyramid_reproject` writes. The level to draw
   * then follows the map zoom rather than the data's own resolution.
   */
  webMercatorPyramid?: boolean;
  /** Every renderable variable in the store, for the variable picker. */
  variables: ZarrVariableInfo[];
  nonSpatialDims: ZarrDimensionInfo[];
  timeDimension?: ZarrDimensionInfo;
  dataRange?: [number, number];
  nodataValue?: number;
  label?: string;
  attribution?: string;
};

export type Tile3DProviderAttribution = {
  title: string;
  url: string;
  logoUrl?: string;
  height?: number;
  bottom?: number;
};

export type Tile3DProvider = {
  name: string;
  urlKey: string;
  attribution?: Tile3DProviderAttribution;
};

export const TILE3D_PROVIDERS: Record<string, Tile3DProvider> = {
  google: {
    name: 'Google 3D Tiles',
    urlKey: 'google',
    attribution: {
      title: 'Built with Google Maps.',
      url: '',
      logoUrl:
        'https://studio-public-data.foursquare.com/statics/images/google-watermark-white.png',
      height: 17,
      bottom: 0
    }
  },
  cesium: {
    name: 'Cesium ion',
    urlKey: 'ion.cesium',
    attribution: {title: 'Cesium.', url: 'https://cesium.com/', height: 19, bottom: 0}
  },
  arcgis: {
    name: 'ArcGIS',
    urlKey: 'arcgis',
    attribution: {title: 'Powered by Esri.', url: 'https://arcgis.com/', height: 16}
  }
};

export type Tile3DDatasetMetadata = {
  tile3dUrl: string;
  tile3dAccessToken?: string;
  tile3dProvider?: string;
};

export type BitmapBounds =
  | [number, number, number, number]
  | [[number, number], [number, number], [number, number], [number, number]];

export type BitmapDatasetMetadata = {
  imageUrl: string;
  bounds: BitmapBounds;
  isDataUri?: boolean;
};
