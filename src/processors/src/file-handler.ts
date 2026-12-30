// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {parseInBatches} from '@loaders.gl/core';
import {Loader} from '@loaders.gl/loader-utils';
import {getBinaryGeometriesFromArrow, BinaryDataFromGeoArrow} from '@loaders.gl/gis';
import * as arrow from 'apache-arrow';
import {
  hardClone,
  parseGeoArrowOnWorker,
  ParseGeoArrowInput,
  ParseGeoArrowResult
} from '@loaders.gl/arrow';
import {
  isPlainObject,
  generateHashIdFromString,
  getApplicationConfig,
  getError,
  isArrowTable,
  convertStructToFixedSizeList,
  trimGeoArrowPadding
} from '@kepler.gl/utils';
import {generateHashId} from '@kepler.gl/common-utils';
import {
  ALL_FIELD_TYPES,
  DATASET_FORMATS,
  DatasetType,
  GEOARROW_EXTENSIONS,
  GEOARROW_METADATA_KEY,
  REMOTE_FILE_EXTENSIONS,
  REMOTE_TILE,
  RemoteTileFormat
} from '@kepler.gl/constants';
import {
  AddDataToMapOptions,
  AddDataToMapPayload,
  GeoArrowBinaryData,
  LoadedMap,
  ProcessorResult
} from '@kepler.gl/types';
import {getFieldsFromTile, KeplerTable, parseVectorMetadata} from '@kepler.gl/table';
import type * as GeoJSON from 'geojson';

import {
  interleaveGeoParquetColumns,
  processArrowBatches,
  processConvertedGeojson,
  processCsvData,
  processGeojson,
  processKeplerglJSON,
  processRowObject
} from './data-processor';

import {processObjectRows} from './object-rows';
import {FileCacheItem, SourceFile, ValidKeplerGlMap} from './types';
import {getKeplerLoaders, isKeplerFileFormatAccepted} from './loader-registry';
import {
  createCompanionFetch,
  getDroppedFileExtension,
  isZipFileName,
  unzipShapefileArchive
} from './shapefile-files';

const BATCH_TYPE = {
  METADATA: 'metadata',
  PARTIAL_RESULT: 'partial-result',
  FINAL_RESULT: 'final-result'
};

const CSV_LOADER_OPTIONS = {
  shape: 'object-row-table',
  dynamicTyping: false // not working for now
};

const ARROW_LOADER_OPTIONS = {
  shape: 'arrow-table',
  batchDebounceMs: 10 // time to delay between batches, for incremental loading
};

const PARQUET_LOADER_OPTIONS = {
  shape: 'arrow-table'
};

const JSON_LOADER_OPTIONS = {
  shape: 'object-row-table',
  // instruct loaders.gl on what json paths to stream
  jsonpaths: [
    '$', // JSON Row array
    '$.features', // GeoJSON
    '$.datasets' // KeplerGL JSON
  ]
};

const KML_LOADER_OPTIONS = {
  shape: 'geojson-table'
};

const GIS_TABLE_LOADER_OPTIONS = {
  shape: 'geojson-table'
};

const WORKER_GEOARROW_ENCODINGS = new Set<string>([
  GEOARROW_EXTENSIONS.POINT,
  GEOARROW_EXTENSIONS.LINESTRING,
  GEOARROW_EXTENSIONS.POLYGON,
  GEOARROW_EXTENSIONS.MULTIPOINT,
  GEOARROW_EXTENSIONS.MULTILINESTRING,
  GEOARROW_EXTENSIONS.MULTIPOLYGON
]);

const EXCEL_LOADER_OPTIONS = {
  shape: 'object-row-table'
};

export type ProcessFileDataContent = {
  data: unknown;
  localPMTiles?: boolean;
  fileName: string;
  mimeType?: string;
  length?: number;
  progress?: {rowCount?: number; rowCountInBatch?: number; percent?: number};
  /**  metadata e.g. for arrow data, metadata could be the schema.fields */
  metadata?: Map<string, string>;
  schema?: {metadata?: Record<string, string>};
  /** Remote URL this file was fetched from, if any. */
  sourceUrl?: string;
  /** User-selected or inferred remote file format (csv, geojson, parquet, …). */
  keplerFormat?: string;
  /** Poll interval in ms, copied from a remote URL load. */
  refreshIntervalMs?: number;
  /** HTTP ETag from the remote fetch, used for the next conditional refresh. */
  etag?: string;
  /** HTTP Last-Modified from the remote fetch, used for the next conditional refresh. */
  lastModified?: string;
  /** Original file size in bytes, kept so a remounted uploader can still warn. */
  fileSize?: number;
  /**
   * When true, skip Arrow record-batch compaction. Set on intermediate
   * progressive Arrow loads so each batch does not copy the growing table.
   */
  skipArrowCompact?: boolean;
  /** Build cumulative Arrow snapshots that can be replayed after Add Data confirmation. */
  prepareProgressiveReplay?: boolean;
  /** Keep this file with the dataset, so its column types can be changed before it is added. */
  sourceFile?: SourceFile;
  /** Types to use instead of the detected ones, by field name. */
  fieldTypes?: Record<string, string>;
};

export {isArrowTable};

type ParseGeoArrowWorker = (data: ParseGeoArrowInput) => Promise<ParseGeoArrowResult>;

function combineGeoArrowWorkerChunks(parsed: GeoArrowBinaryData): GeoArrowBinaryData | undefined {
  const combined: GeoArrowBinaryData = {};

  Object.entries(parsed).forEach(([columnIndex, chunks]) => {
    const ordered = Object.entries(chunks)
      .map(([chunkIndex, data]) => ({chunkIndex: Number(chunkIndex), data}))
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
    if (!ordered.length) {
      return;
    }

    const featureTypes = {point: false, line: false, polygon: false};
    const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    const binaryGeometries: any[] = [];
    const meanCenters: Array<number[] | null> = [];
    let hasMeanCenters = true;

    ordered.forEach(({data}) => {
      data.binaryGeometries.forEach(geometry => binaryGeometries.push(geometry));
      featureTypes.point ||= data.featureTypes.point;
      featureTypes.line ||= data.featureTypes.line;
      featureTypes.polygon ||= data.featureTypes.polygon;
      bounds[0] = Math.min(bounds[0], data.bounds[0]);
      bounds[1] = Math.min(bounds[1], data.bounds[1]);
      bounds[2] = Math.max(bounds[2], data.bounds[2]);
      bounds[3] = Math.max(bounds[3], data.bounds[3]);
      if (data.meanCenters) {
        data.meanCenters.forEach(center => meanCenters.push(center));
      } else {
        hasMeanCenters = false;
      }
    });

    combined[Number(columnIndex)] = {
      0: {
        binaryGeometries,
        featureTypes,
        bounds,
        ...(hasMeanCenters ? {meanCenters} : {})
      }
    };
  });

  return Object.keys(combined).length ? combined : undefined;
}

function geoArrowWorkerChunksThrough(
  parsed: GeoArrowBinaryData | undefined,
  lastChunkIndex: number
): GeoArrowBinaryData | undefined {
  if (!parsed) {
    return undefined;
  }

  const selected: GeoArrowBinaryData = {};
  Object.entries(parsed).forEach(([columnIndex, chunks]) => {
    const selectedChunks = Object.fromEntries(
      Object.entries(chunks).filter(([chunkIndex]) => Number(chunkIndex) <= lastChunkIndex)
    );
    if (Object.keys(selectedChunks).length) {
      selected[Number(columnIndex)] = selectedChunks;
    }
  });
  return Object.keys(selected).length ? selected : undefined;
}

function createProgressiveArrowData(
  source: NonNullable<ProcessorResult>,
  finalData: NonNullable<ProcessorResult>,
  geoArrowBinaryData?: GeoArrowBinaryData
): Array<NonNullable<ProcessorResult>> | undefined {
  const chunks = source.cols?.[0]?.data;
  if (!Array.isArray(chunks) || chunks.length < 2 || !source.cols) {
    return undefined;
  }

  const {geoArrowBinaryData: _sourceCache, ...sourceWithoutCache} = source;
  const snapshots: Array<NonNullable<ProcessorResult>> = [];
  let rowCount = 0;
  // The final snapshot uses the normally processed (and usually compacted)
  // table. Intermediate snapshots retain record-batch boundaries.
  for (let chunkIndex = 0; chunkIndex < chunks.length - 1; chunkIndex++) {
    rowCount += chunks[chunkIndex].length;
    const cols = source.cols.map(column => column.slice(0, rowCount));
    const snapshotCache = geoArrowWorkerChunksThrough(geoArrowBinaryData, chunkIndex);
    snapshots.push({
      ...sourceWithoutCache,
      cols,
      ...(snapshotCache ? {geoArrowBinaryData: snapshotCache} : {})
    });
  }
  snapshots.push(finalData);
  return snapshots;
}

/**
 * Convert native GeoArrow chunks to deck.gl binary features without blocking
 * the main thread. WKB/WKT remain on the synchronous fallback because the
 * loaders.gl triangulation worker only supports native GeoArrow encodings.
 */
export async function parseGeoArrowBatchesOnWorkers(
  data: NonNullable<ProcessorResult>,
  options: {
    latestOnly?: boolean;
    parseOnWorker?: ParseGeoArrowWorker;
    /** Merge per-batch worker output when the final Arrow table was compacted to one chunk. */
    targetChunkCount?: number;
  } = {}
): Promise<GeoArrowBinaryData | undefined> {
  const parseOnWorker = options.parseOnWorker || parseGeoArrowOnWorker;
  if (!options.parseOnWorker && typeof globalThis.Worker === 'undefined') {
    return undefined;
  }

  const jobs: Array<{
    columnIndex: number;
    chunkIndex: number;
    result: Promise<ParseGeoArrowResult>;
    fallback: () => BinaryDataFromGeoArrow;
  }> = [];
  data.fields.forEach((field, columnIndex) => {
    const encoding = field.metadata?.get?.(GEOARROW_METADATA_KEY);
    const geoColumn = data.cols?.[columnIndex];
    if (!WORKER_GEOARROW_ENCODINGS.has(encoding) || !geoColumn?.data?.length) {
      return;
    }

    const chunkIndexes = options.latestOnly
      ? [geoColumn.data.length - 1]
      : geoColumn.data.map((_, index) => index);
    chunkIndexes.forEach(chunkIndex => {
      const geometryChunk =
        encoding === GEOARROW_EXTENSIONS.POINT
          ? convertStructToFixedSizeList(geoColumn.data[chunkIndex])
          : trimGeoArrowPadding(geoColumn.data[chunkIndex]);
      const chunkCopy = hardClone(geometryChunk, true);
      const chunkOffset = geoColumn.data
        .slice(0, chunkIndex)
        .reduce((offset, chunk) => offset + chunk.length, 0);
      const chunkType = chunkCopy.type as typeof chunkCopy.type & {listSize?: number};
      const transferableType = {
        ...chunkType,
        typeId: chunkType.typeId,
        ...(chunkType.listSize !== undefined ? {listSize: chunkType.listSize} : {})
      } as ParseGeoArrowInput['chunkData']['type'];
      const sourceData: ParseGeoArrowInput = {
        operation: 'parse-geoarrow',
        chunkData: {
          type: transferableType,
          offset: chunkCopy.offset,
          length: chunkCopy.length,
          nullCount: chunkCopy.nullCount,
          buffers: chunkCopy.buffers,
          children: chunkCopy.children,
          dictionary: chunkCopy.dictionary
        },
        chunkIndex,
        chunkOffset,
        geometryEncoding: encoding,
        calculateMeanCenters: true,
        triangle: true
      };
      jobs.push({
        columnIndex,
        chunkIndex,
        result: parseOnWorker(sourceData),
        fallback: () =>
          getBinaryGeometriesFromArrow(
            // Use the original buffers: the worker copy may be transferred.
            // A local Data wrapper also accepts chunks from another Arrow runtime.
            arrow.makeVector(
              new arrow.Data(
                geometryChunk.type,
                geometryChunk.offset,
                geometryChunk.length,
                geometryChunk.nullCount,
                geometryChunk.buffers,
                geometryChunk.children,
                geometryChunk.dictionary
              )
            ),
            sourceData.geometryEncoding,
            {
              chunkOffset,
              calculateMeanCenters: true,
              triangulate: true
            }
          )
      });
    });
  });

  if (!jobs.length) {
    return undefined;
  }

  const parsed: GeoArrowBinaryData = {};
  const results = await Promise.allSettled(jobs.map(job => job.result));
  // A partial cache can look complete after compaction merges surviving chunks
  // into one. Reparse every selected original batch if acceleration failed.
  // Using the originals also avoids parsing padding in newly compacted buffers.
  const useFallback = results.some(
    result => result.status !== 'fulfilled' || !result.value.binaryDataFromGeoArrow
  );
  results.forEach((result, index) => {
    const {columnIndex, chunkIndex, fallback} = jobs[index];
    const binaryData = useFallback
      ? fallback()
      : result.status === 'fulfilled'
      ? result.value.binaryDataFromGeoArrow
      : undefined;
    if (!binaryData) {
      return;
    }
    parsed[columnIndex] = parsed[columnIndex] || {};
    parsed[columnIndex][chunkIndex] = binaryData;
  });

  if (!Object.keys(parsed).length) {
    return undefined;
  }

  return options.targetChunkCount === 1 && !options.latestOnly
    ? combineGeoArrowWorkerChunks(parsed)
    : parsed;
}

/**
 * check if data is an ArrowData object, which is an array of RecordBatch
 * @param data - object to check
 * @returns {boolean} - true if data is an ArrowData object type guarded
 */
export function isArrowData(data: any): boolean {
  return Array.isArray(data) && Boolean(data.length && data[0].data && data[0].schema);
}

type Feature = GeoJSON.Feature<GeoJSON.Geometry | null>;
type FeatureCollection = GeoJSON.FeatureCollection<GeoJSON.Geometry | null>;

export function isGeoJson(json: unknown): json is Feature | FeatureCollection {
  // json can be feature collection
  // or single feature
  return isPlainObject(json) && (isFeature(json) || isFeatureCollection(json));
}

export function isFeature(json: unknown): json is Feature {
  return (
    isPlainObject(json) &&
    json.type === 'Feature' &&
    (Boolean(json.geometry) ||
      (json.geometry === null && (json.properties === null || isPlainObject(json.properties))))
  );
}

export function isFeatureCollection(json: unknown): json is FeatureCollection {
  return isPlainObject(json) && json.type === 'FeatureCollection' && Boolean(json.features);
}

export function isGeoJsonFeatureArray(json: unknown): json is Feature[] {
  if (!Array.isArray(json) || !isFeature(json[0])) return false;
  // A null-geometry first row can also occur in a generic NDJSON table.
  return json[0].geometry !== null || json.every(isFeature);
}

/**
 * Normalize loaders.gl GIS output (Feature arrays, geojson-table, object-row
 * tables of Features) into a GeoJSON Feature or FeatureCollection Kepler can process.
 */
export function getGeoJsonFromLoaderResult(data: unknown): Feature | FeatureCollection | null {
  if (isGeoJson(data)) {
    return data;
  }
  if (isGeoJsonFeatureArray(data)) {
    return {type: 'FeatureCollection', features: data};
  }
  if (!isPlainObject(data)) {
    return null;
  }
  if (data.shape === 'geojson-table' && Array.isArray(data.features)) {
    return {type: 'FeatureCollection', features: data.features as Feature[]};
  }
  if (data.shape === 'object-row-table' || data.shape === 'row-table') {
    if (isGeoJsonFeatureArray(data.data)) {
      return {type: 'FeatureCollection', features: data.data};
    }
    // Empty spreadsheet tables stay rows, not empty GeoJSON.
    return null;
  }
  // ShapefileLoader parseInBatches (v3 shape) yields `{data: Feature[]}`,
  // including empty files as `{data: []}`.
  if (Array.isArray(data.data) && (data.data.length === 0 || isGeoJsonFeatureArray(data.data))) {
    return {type: 'FeatureCollection', features: data.data};
  }
  return null;
}

function getBatchRows(batch: {
  shape?: string;
  type?: string;
  features?: unknown;
  data?: unknown;
}): unknown[] | null {
  if (
    Array.isArray(batch?.features) &&
    (batch.shape === 'geojson-table' || batch.type === 'FeatureCollection')
  ) {
    return batch.features;
  }
  const batchData = isArrowTable(batch.data) ? batch.data.batches : batch.data;
  return Array.isArray(batchData) ? batchData : null;
}

/**
 * Reconstruct the loader table/GIS identity from the current batch. Empty
 * shapefile (`{data: []}`) and spreadsheet (`object-row-table`) batches must
 * not be flattened to a bare `[]`, which processFileData cannot classify.
 *
 * JSON streaming first yields an empty `object-row-table` `partial-result`
 * (with `jsonpath` / `container`). That is a placeholder, not the dataset.
 */
function getAggregatedLoaderResult(
  batch: {
    shape?: string;
    type?: string;
    header?: unknown;
    data?: unknown;
    batchType?: string;
    jsonpath?: unknown;
    container?: unknown;
  },
  rows: unknown[],
  current: unknown
): unknown {
  if (
    batch.batchType === BATCH_TYPE.METADATA ||
    batch.batchType === BATCH_TYPE.PARTIAL_RESULT ||
    batch.batchType === BATCH_TYPE.FINAL_RESULT ||
    batch.jsonpath ||
    batch.container
  ) {
    return current;
  }
  if (batch.shape === 'geojson-table') {
    return {type: 'FeatureCollection', features: [...rows]};
  }
  // Non-empty CSV/Excel stay a flat row array (existing readBatch contract).
  if (rows.length > 0) {
    return current;
  }
  if (batch.shape === 'object-row-table' || batch.shape === 'row-table') {
    return {shape: batch.shape, data: []};
  }
  // ShapefileLoader parseInBatches always yields v3 `{header, data: Feature[]}`.
  if (batch.header != null && Array.isArray(batch.data)) {
    return {data: []};
  }
  return current;
}

export function isRowObject(json: any): boolean {
  return Array.isArray(json) && isPlainObject(json[0]);
}

export function isKeplerGlMap(json: unknown): json is ValidKeplerGlMap {
  return Boolean(
    isPlainObject(json) &&
      json.datasets &&
      json.config &&
      json.info &&
      isPlainObject(json.info) &&
      json.info.app === 'kepler.gl'
  );
}

export async function* makeProgressIterator(
  asyncIterator: AsyncIterable<any>,
  info: {size: number}
): AsyncGenerator {
  let rowCount = 0;

  for await (const batch of asyncIterator) {
    // the length could be stored in `batch.length` for arrow batch
    const rowCountInBatch = (batch.data && (batch.data.length || batch.length)) || 0;
    rowCount += rowCountInBatch;
    const percent = Number.isFinite(batch.bytesUsed) ? batch.bytesUsed / info.size : null;

    // Update progress object
    const progress = {
      rowCount,
      rowCountInBatch,
      ...(Number.isFinite(percent) ? {percent} : {})
    };

    yield {...batch, progress};
  }
}

// eslint-disable-next-line complexity
export function getPersistedRemoteFormat(
  keplerFormat?: string,
  fileName?: string
): string | undefined {
  if (
    keplerFormat &&
    keplerFormat !== 'auto' &&
    Object.prototype.hasOwnProperty.call(REMOTE_FILE_EXTENSIONS, keplerFormat)
  ) {
    return keplerFormat;
  }
  const ext = fileName?.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  if (!ext) {
    return undefined;
  }
  if (Object.prototype.hasOwnProperty.call(REMOTE_FILE_EXTENSIONS, ext)) {
    return ext;
  }
  const extensionAliases: Record<string, string> = {
    jsonl: 'ndjson',
    ndgeojson: 'geojsonl',
    ldgeojson: 'geojsonl',
    xls: 'xlsx',
    xlsm: 'xlsx',
    xlsb: 'xlsx',
    shapefile: 'shp',
    excel: 'xlsx',
    flatgeobuf: 'fgb'
  };
  return extensionAliases[ext];
}

export async function* readBatch(
  asyncIterator: AsyncIterable<any>,
  fileName: string,
  sourceUrl?: string,
  keplerFormat?: string,
  refreshIntervalMs?: number,
  etag?: string,
  lastModified?: string,
  fileSize?: number
): AsyncGenerator {
  let result: any = null;
  const batches = <any>[];
  for await (const batch of asyncIterator) {
    // Last batch will have this special type and will provide all the root
    // properties of the parsed document.
    // Only json parse will have `FINAL_RESULT`
    if (batch.batchType === BATCH_TYPE.FINAL_RESULT) {
      if (batch.container) {
        result = {...batch.container};
      }
      // Set the streamed data correctly is Batch json path is set
      // and the path streamed is not the top level object (jsonpath = '$')
      if (batch.jsonpath && batch.jsonpath.length > 1) {
        const {_JSONPath} = await import('@loaders.gl/json');
        const streamingPath = new _JSONPath(batch.jsonpath);
        streamingPath.setFieldAtPath(result, batches);
      } else if (batch.jsonpath && batch.jsonpath.length === 1) {
        // The streamed object is a ROW JSON-batch (jsonpath = '$')
        // row objects
        result = batches;
      }
    } else {
      const batchRows = getBatchRows(batch);
      if (batchRows) {
        for (let i = 0; i < batchRows.length; i++) {
          batches.push(batchRows[i]);
        }
      }
      result = getAggregatedLoaderResult(batch, batches, result);
    }

    yield {
      ...batch,
      ...(batch.schema
        ? {
            headers: batch.schema.fields
              ? batch.schema.fields.map((f: {name: string}) => f.name)
              : Object.keys(batch.schema)
          }
        : {}),
      fileName,
      ...(typeof fileSize === 'number' ? {fileSize} : {}),
      // if dataset is CSV, data is set to the raw batches
      data: result ? result : batches,
      ...(sourceUrl ? {sourceUrl} : {}),
      ...(keplerFormat ? {keplerFormat} : {}),
      ...(typeof refreshIntervalMs === 'number' && refreshIntervalMs > 0
        ? {refreshIntervalMs}
        : {}),
      ...(etag ? {etag} : {}),
      ...(lastModified ? {lastModified} : {})
    };
  }
}

// Keep the archive as a range-readable tile source through Add Data confirmation.
async function* readLocalPMTiles(file: File, fileName: string) {
  yield {data: file, fileName, localPMTiles: true};
}

async function processLocalPMTiles(file: File, fileName: string): Promise<FileCacheItem> {
  const {PMTilesSource} = await import('@loaders.gl/pmtiles');
  const tileSource = PMTilesSource.createDataSource(file, {});
  const rawMetadata = await tileSource.metadata;
  const isVector = rawMetadata.tileMIMEType === 'application/vnd.mapbox-vector-tile';
  if (!isVector && !rawMetadata.tileMIMEType.startsWith('image/')) {
    throw new Error('Unsupported PMTiles tile type');
  }
  if (!isVector && !getApplicationConfig().enableRasterTileLayer) {
    throw new Error('Raster tile layers are disabled');
  }
  const metadata = parseVectorMetadata(rawMetadata);
  const type = isVector ? DatasetType.VECTOR_TILE : DatasetType.RASTER_TILE;
  if (isVector) await getFieldsFromTile({tileSource, metadata});
  return {
    info: {
      id: generateHashIdFromString(`${type}:${fileName}`),
      label: fileName,
      format: DATASET_FORMATS.row,
      type
    },
    data: {fields: metadata?.fields || [], rows: []},
    metadata: {
      ...metadata,
      size: file.size,
      localPMTilesFile: file,
      ...(isVector
        ? {type: REMOTE_TILE, remoteTileFormat: RemoteTileFormat.PMTILES}
        : {rasterTileServerUrls: getApplicationConfig().rasterServerUrls})
    }
  };
}

export async function readFileInBatches({
  file,
  loaders = [],
  loadOptions = {},
  companionFiles,
  fileName
}: {
  file: File;
  fileCache?: FileCacheItem[];
  loaders?: Loader[];
  loadOptions?: any;
  companionFiles?: File[];
  /** Display/progress name. Kept across zip → shapefile recursion. */
  fileName?: string;
}): Promise<AsyncGenerator> {
  const displayFileName = fileName || file.name;
  const sourceUrl = (file as File & {keplerSourceUrl?: string}).keplerSourceUrl;
  if (
    !sourceUrl &&
    getDroppedFileExtension(file.name) === 'pmtiles' &&
    isKeplerFileFormatAccepted('pmtiles') &&
    !loaders.some(loader => loader.extensions?.includes('pmtiles'))
  ) {
    return readLocalPMTiles(file, displayFileName);
  }
  // Local drops expand mixed zips in the load queue before this runs. A `.zip`
  // that still arrives here is a shapefile archive (remote URL, or a direct call).
  if (isZipFileName(file.name) && isKeplerFileFormatAccepted('shp')) {
    const unzipped = await unzipShapefileArchive(file);
    const shapefile = unzipped.find(entry => getDroppedFileExtension(entry.name) === 'shp');
    if (!shapefile) {
      throw new Error('Zip archive does not contain a shapefile (.shp)');
    }
    return readFileInBatches({
      file: shapefile,
      loaders,
      loadOptions,
      companionFiles: [...unzipped, ...(companionFiles || [])],
      fileName: displayFileName
    });
  }

  loaders = await getKeplerLoaders(file, loaders);
  const hasExtension = /\.[a-z0-9]+$/i.test(file.name);
  const mimeType = !hasExtension && file.type ? file.type : undefined;
  // Shapefile sidecars are resolved via a custom fetch that cannot be cloned
  // into a worker. Other formats keep loaders.gl worker parsing.
  const isShapefile = getDroppedFileExtension(file.name) === 'shp';
  const companionFetch = isShapefile ? createCompanionFetch(companionFiles) : undefined;
  loadOptions = {
    csv: CSV_LOADER_OPTIONS,
    arrow: ARROW_LOADER_OPTIONS,
    json: JSON_LOADER_OPTIONS,
    parquet: PARQUET_LOADER_OPTIONS,
    kml: KML_LOADER_OPTIONS,
    gpx: KML_LOADER_OPTIONS,
    tcx: KML_LOADER_OPTIONS,
    shapefile: GIS_TABLE_LOADER_OPTIONS,
    shp: {_maxDimensions: 2},
    excel: EXCEL_LOADER_OPTIONS,
    flatgeobuf: GIS_TABLE_LOADER_OPTIONS,
    gis: {reproject: true, _targetCrs: 'WGS84'},
    metadata: true,
    ...(isShapefile ? {worker: false} : {}),
    ...(mimeType ? {mimeType} : {}),
    ...(companionFetch ? {fetch: companionFetch} : {}),
    ...loadOptions
  };

  const batchIterator = await parseInBatches(file, loaders, loadOptions);
  const progressIterator = makeProgressIterator(batchIterator, {size: file.size});
  const keplerFormat = (file as File & {keplerFormat?: string}).keplerFormat;
  const refreshIntervalMs = (file as File & {keplerRefreshIntervalMs?: number})
    .keplerRefreshIntervalMs;
  const etag = (file as File & {keplerEtag?: string}).keplerEtag;
  const lastModified = (file as File & {keplerLastModified?: string}).keplerLastModified;

  return readBatch(
    progressIterator,
    displayFileName,
    sourceUrl,
    keplerFormat,
    refreshIntervalMs,
    etag,
    lastModified,
    file.size
  );
}

const COLUMN_SAMPLE_SIZE = 3;
const COLUMN_SAMPLE_ROWS = 1000;
const COLUMN_SAMPLE_LENGTH = 60;

/** Collect original values before parsing, which can drop leading zeros or replace text. */
function getColumnSamples(records: unknown[], isGeojson: boolean): Record<string, string[]> {
  // A column can be named after an Object.prototype member, such as `constructor`.
  const samples: Record<string, string[]> = Object.create(null);
  for (const item of records.slice(0, COLUMN_SAMPLE_ROWS)) {
    const record = isGeojson ? (item as Feature | null)?.properties : item;
    if (!isPlainObject(record)) continue;
    for (const [name, value] of Object.entries(record)) {
      samples[name] ??= [];
      if (samples[name].length < COLUMN_SAMPLE_SIZE && value != null && value !== '') {
        const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        samples[name].push(text.slice(0, COLUMN_SAMPLE_LENGTH));
      }
    }
  }
  return samples;
}

/**
 * Parse a staged file again with column types chosen by the user.
 * Starting from the file recovers values the first parse converted, such as `007` read as 7.
 */
export async function reparseWithColumnTypes({
  item,
  fieldTypes,
  loaders,
  loadOptions
}: {
  item: FileCacheItem;
  fieldTypes: Record<string, string>;
  loaders?: Loader[];
  loadOptions?: any;
}): Promise<FileCacheItem> {
  if (!item.columnTypes) {
    throw new Error('The original file is not available');
  }
  const {source, detected, samples} = item.columnTypes;
  const batches = await readFileInBatches({...source, loaders, loadOptions});
  let content: ProcessFileDataContent | undefined;
  for await (const batch of batches) {
    content = batch as ProcessFileDataContent;
  }
  if (!content) {
    throw new Error('The file is empty');
  }
  const [parsed] = await processFileData({content: {...content, fieldTypes}, fileCache: []});
  return {...parsed, columnTypes: {source, detected, samples}};
}

export async function processFileData({
  content,
  fileCache
}: {
  content: ProcessFileDataContent;
  fileCache: FileCacheItem[];
}): Promise<FileCacheItem[]> {
  const {fileName, data} = content;
  if (content.localPMTiles && data instanceof File) {
    return [...fileCache, await processLocalPMTiles(data, fileName)];
  }
  const options = {fieldTypes: content.fieldTypes};
  // Original records of a table whose column types are detected here.
  let records: unknown[] | undefined;
  let format: string | undefined;
  let processor: ((data: any) => ProcessorResult | LoadedMap | null) | undefined;
  // Hash the source URL when present so two remote files that share a filename
  // (or a local file and a remote URL with the same name) do not collide and
  // overwrite each other. The UI shows `label` (the filename), not this id.
  const id = generateHashIdFromString(content.sourceUrl || fileName);
  // decide on which table class to use based on application config
  const table = getApplicationConfig().table ?? KeplerTable;

  if (typeof table.getFileProcessor === 'function') {
    // use custom processors from table class
    const processorResult = table.getFileProcessor(data);
    format = processorResult.format;
    processor = processorResult.processor;
  } else {
    // The CSV loader supplies its format even for extensionless CSV or TSV.
    // JSON and other tabular loaders retain their own inference behavior.
    const processTable =
      content.schema?.metadata?.['loaders.gl#format'] === 'csv'
        ? rows =>
            processObjectRows(rows, (values, header) => processCsvData(values, header, options))
        : rows => processRowObject(rows, options);
    const geojsonData = getGeoJsonFromLoaderResult(data);
    if (isArrowData(data)) {
      format = DATASET_FORMATS.arrow;
      processor = processArrowBatches;
    } else if (isKeplerGlMap(data)) {
      format = DATASET_FORMATS.keplergl;
      processor = processKeplerglJSON;
    } else if (geojsonData) {
      format = DATASET_FORMATS.geojson;
      // JSONLoader emits a jsonpath key even for a single, unstreamed Feature.
      const nativeJson = 'jsonpath' in content || content.mimeType === 'application/x-ndjson';
      const processFeatures = nativeJson ? processGeojson : processConvertedGeojson;
      processor = () => processFeatures(geojsonData, options);
      records = isFeatureCollection(geojsonData) ? geojsonData.features : [geojsonData];
    } else if (isRowObject(data)) {
      format = DATASET_FORMATS.row;
      processor = processTable;
      records = data as unknown[];
    } else if (isPlainObject(data)) {
      const tableRows = data.data;
      if (
        (data.shape === 'object-row-table' || data.shape === 'row-table') &&
        Array.isArray(tableRows)
      ) {
        format = DATASET_FORMATS.row;
        processor = () => processTable(tableRows);
        records = tableRows;
      }
    }
  }
  if (format && processor) {
    let samples: Record<string, string[]> | undefined;
    // eslint-disable-next-line no-useless-catch
    let result;
    try {
      if (content.sourceFile && Array.isArray(records)) {
        samples = getColumnSamples(records, format === DATASET_FORMATS.geojson);
      }
      result =
        format === DATASET_FORMATS.arrow && content.skipArrowCompact
          ? await processArrowBatches(data as any, {compact: false})
          : await processor(data);
    } catch (error) {
      throw new Error(`Can not process uploaded file, ${getError(error as Error)}`);
    }

    let progressiveData: Array<NonNullable<ProcessorResult>> | undefined;
    if (format === DATASET_FORMATS.arrow && result?.cols) {
      const latestOnly = Boolean(content.skipArrowCompact);
      const targetChunkCount = result.cols[0]?.data?.length ?? 0;
      let workerSource = result;

      // Final file processing compacts Arrow batches to keep the number of deck.gl
      // sublayers low. Schedule worker jobs from the original batches first so
      // geometry conversion and triangulation can still run in parallel, then
      // combine their output to match the single compacted table chunk.
      if (!latestOnly && Array.isArray(data) && data.length > targetChunkCount) {
        const sourceTable = interleaveGeoParquetColumns(
          new arrow.Table(data as arrow.RecordBatch[])
        );
        const cols = [...Array(sourceTable.numCols).keys()].map(i => sourceTable.getChildAt(i));
        workerSource = {...result, cols};
      }

      const workerGeoArrowBinaryData = await parseGeoArrowBatchesOnWorkers(workerSource, {
        latestOnly
      });
      const geoArrowBinaryData =
        targetChunkCount === 1 && !latestOnly && workerGeoArrowBinaryData
          ? combineGeoArrowWorkerChunks(workerGeoArrowBinaryData)
          : workerGeoArrowBinaryData;
      if (geoArrowBinaryData) {
        result = {...result, geoArrowBinaryData};
      }
      if (content.prepareProgressiveReplay && !latestOnly) {
        progressiveData = createProgressiveArrowData(
          workerSource,
          result,
          workerGeoArrowBinaryData
        );
      }
    }

    const sourceUrl = content.sourceUrl;
    const remoteFormat = getPersistedRemoteFormat(content.keplerFormat, content.fileName);
    const fileSize = typeof content.fileSize === 'number' ? content.fileSize : undefined;
    const metadata = {
      ...(sourceUrl
        ? {
            source: sourceUrl,
            ...(remoteFormat ? {sourceFormat: remoteFormat} : {}),
            ...(typeof content.refreshIntervalMs === 'number' && content.refreshIntervalMs > 0
              ? {refreshIntervalMs: content.refreshIntervalMs}
              : {}),
            ...(typeof content.etag === 'string' && content.etag ? {etag: content.etag} : {}),
            ...(typeof content.lastModified === 'string' && content.lastModified
              ? {lastModified: content.lastModified}
              : {}),
            lastFetchedAt: Date.now()
          }
        : {}),
      ...(fileSize != null ? {size: fileSize} : {})
    };
    return [
      ...fileCache,
      {
        data: result,
        ...(progressiveData ? {progressiveData} : {}),
        ...(content.sourceFile && samples && result
          ? {
              columnTypes: {
                source: content.sourceFile,
                detected: Object.fromEntries(result.fields.map(({name, type}) => [name, type])),
                samples
              }
            }
          : {}),
        info: {
          id,
          label: content.fileName,
          format,
          ...(sourceUrl ? {type: DatasetType.EXTERNALLY_HOSTED} : {})
        },
        ...(sourceUrl || fileSize != null ? {metadata} : {})
      }
    ];
  } else {
    throw new Error('Can not process uploaded file, unknown file format');
  }
}

/**
 * Expand staged files into cumulative payloads for one redraw per Arrow batch.
 * Non-progressive files are present only in the first payload.
 */
export function fileCacheToProgressiveSteps(fileCache: FileCacheItem[]): FileCacheItem[][] {
  const numberOfSteps = Math.max(1, ...fileCache.map(file => file.progressiveData?.length || 1));

  return Array.from({length: numberOfSteps}, (_, stepIndex) =>
    fileCache.flatMap(file => {
      const {progressiveData, ...fileWithoutProgressiveData} = file;
      if (!progressiveData) {
        return stepIndex === 0 ? [fileWithoutProgressiveData] : [];
      }
      const data = progressiveData[stepIndex];
      return data ? [{...fileWithoutProgressiveData, data}] : [];
    })
  ).filter(step => step.length);
}

export function filesToDataPayload(
  fileCache: FileCacheItem[],
  options?: AddDataToMapOptions
): AddDataToMapPayload[] {
  // seperate out files which could be a single datasets. or a keplergl map json
  const collection = fileCache.reduce<{
    datasets: FileCacheItem[];
    keplerMaps: AddDataToMapPayload[];
  }>(
    (accu, file) => {
      const {data, info} = file;
      if (info?.format === DATASET_FORMATS.keplergl) {
        // if file contains a single kepler map dataset & config
        accu.keplerMaps.push({
          ...data,
          options: {
            centerMap: !(data.config && data.config.mapState),
            ...(options || {})
          }
        });
      } else if (DATASET_FORMATS[info?.format]) {
        // if file contains only data
        const newDataset = {
          data,
          info: {
            id: info?.id || generateHashId(4),
            ...(info || {})
          },
          ...(file.metadata ? {metadata: file.metadata} : {}),
          ...(file.metadata?.localPMTilesFile instanceof Blob
            ? {
                supportedFilterTypes: [
                  ALL_FIELD_TYPES.real,
                  ALL_FIELD_TYPES.integer,
                  ALL_FIELD_TYPES.boolean,
                  ...(info.type === DatasetType.VECTOR_TILE
                    ? [ALL_FIELD_TYPES.string, ALL_FIELD_TYPES.timestamp]
                    : [])
                ],
                disableDataOperation: true
              }
            : {})
        };
        accu.datasets.push(newDataset);
      }
      return accu;
    },
    {datasets: [], keplerMaps: []}
  );

  // add kepler map first with config
  // add datasets later in one add data call
  return collection.keplerMaps.concat({
    datasets: collection.datasets,
    ...(options && collection.datasets.length ? {options} : {})
  });
}
