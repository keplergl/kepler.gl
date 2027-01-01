// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {toArrayBufferIterator, type Loader} from '@loaders.gl/loader-utils';
import type {ParquetArrowLoaderOptions} from '@loaders.gl/parquet';
import {REMOTE_FILE_FORMATS, type RemoteFileFormat} from '@kepler.gl/constants';
import {getApplicationConfig} from '@kepler.gl/utils';
import {tableFromIPC} from 'apache-arrow';

import {registerArrowCompressionCodecs} from './arrow-compression';
import {loadParquetWasm} from './export/geoparquet-writer';
import {KeplerCSVLoader} from './kepler-csv-loader';
import {KeplerExcelLoader} from './kepler-excel-loader';

export type KeplerLoaderEntry = {
  id: string;
  extensions: string[];
  mimeTypes: string[];
  load: () => Promise<Loader>;
};

type FileMetadata = {
  name?: string;
  type?: string;
};

function getFileExtension(fileName = ''): string {
  const match = fileName.match(/\.([a-z0-9]+)$/i);
  return match ? match[1].toLowerCase() : '';
}

const JSON_MIME_TYPES = ['application/json', 'application/geo+json'];
const NDJSON_EXTENSIONS = ['ndjson', 'jsonl', 'ndgeojson', 'geojsonl', 'ldgeojson'];
const NDJSON_MIME_TYPES = [
  'application/x-ndjson',
  'application/jsonlines',
  'application/json-seq',
  'application/geo+x-ndjson',
  'application/geo+x-ldjson',
  'application/geo+json-seq'
];
const FLATGEOBUF_MIME_TYPES = ['application/x-flatgeobuf', 'application/flatgeobuf'];

/**
 * The streaming JSON parser returns the rows it has read when the input stops early, so a cut-off
 * file would load as if it were complete. Pass the bytes through and fail if anything is left open.
 */
async function* assertCompleteJson(source: unknown): AsyncIterable<ArrayBufferLike> {
  // These characters are single bytes in UTF-8 and never occur inside a multi-byte character.
  const [quote, backslash, openBracket, closeBracket, openBrace, closeBrace] =
    new TextEncoder().encode('"\\[]{}');
  let depth = 0;
  let inString = false;
  let escaped = false;

  for await (const chunk of toArrayBufferIterator(
    source as Parameters<typeof toArrayBufferIterator>[0]
  )) {
    for (const byte of new Uint8Array(chunk)) {
      if (inString) {
        if (escaped) escaped = false;
        else if (byte === backslash) escaped = true;
        else if (byte === quote) inString = false;
      } else if (byte === quote) inString = true;
      else if (byte === openBrace || byte === openBracket) depth++;
      else if (byte === closeBrace || byte === closeBracket) depth--;
    }
    yield chunk;
  }

  if (inString || depth > 0) {
    throw new Error('The JSON file is incomplete. Download or export it again, then retry.');
  }
}

type JsonBatchParser = typeof import('@loaders.gl/json')['JSONLoader']['parseInBatches'];

/** Keep one shared function: the MCP importer recognizes the built-in JSON loader by its parser. */
async function* parseCompleteJsonInBatches(
  ...[source, ...args]: Parameters<JsonBatchParser>
): ReturnType<JsonBatchParser> {
  const {JSONLoader} = await import('@loaders.gl/json');
  yield* JSONLoader.parseInBatches(assertCompleteJson(source), ...args);
}

const DEFAULT_LOADER_ENTRIES: KeplerLoaderEntry[] = [
  {
    id: 'csv',
    extensions: ['csv', 'tsv', 'dsv'],
    mimeTypes: ['text/csv', 'text/tab-separated-values', 'text/dsv'],
    load: async () => KeplerCSVLoader
  },
  {
    id: 'json',
    extensions: ['json', 'geojson'],
    mimeTypes: JSON_MIME_TYPES,
    load: async () => ({
      ...(await import('@loaders.gl/json')).JSONLoader,
      mimeTypes: JSON_MIME_TYPES,
      parseInBatches: parseCompleteJsonInBatches
    })
  },
  {
    id: 'ndjson',
    extensions: NDJSON_EXTENSIONS,
    mimeTypes: NDJSON_MIME_TYPES,
    load: async () => {
      const {NDJSONLoader} = await import('@loaders.gl/json');
      return {
        ...NDJSONLoader,
        extensions: NDJSON_EXTENSIONS,
        mimeTypes: NDJSON_MIME_TYPES,
        async *parseInBatches(...args: Parameters<typeof NDJSONLoader.parseInBatches>) {
          for await (const batch of NDJSONLoader.parseInBatches(...args)) {
            yield {...batch, mimeType: 'application/x-ndjson'};
          }
        }
      };
    }
  },
  {
    id: 'kml',
    extensions: ['kml'],
    mimeTypes: ['application/vnd.google-earth.kml+xml'],
    load: async () => (await import('@loaders.gl/kml')).KMLLoader
  },
  {
    id: 'gpx',
    extensions: ['gpx'],
    mimeTypes: ['application/gpx+xml'],
    load: async () => (await import('@loaders.gl/kml')).GPXLoader
  },
  {
    id: 'tcx',
    extensions: ['tcx'],
    mimeTypes: ['application/vnd.garmin.tcx+xml'],
    load: async () => (await import('@loaders.gl/kml')).TCXLoader
  },
  {
    id: 'arrow',
    extensions: ['arrow', 'feather'],
    mimeTypes: ['application/vnd.apache.arrow.file', 'application/vnd.apache.arrow.stream'],
    load: async () => {
      const [{GeoArrowLoader}] = await Promise.all([
        import('@loaders.gl/arrow'),
        registerArrowCompressionCodecs()
      ]);
      return GeoArrowLoader;
    }
  },
  {
    id: 'parquet',
    extensions: ['parquet'],
    mimeTypes: ['application/vnd.apache.parquet'],
    load: async () => ({
      ...(await import('@loaders.gl/parquet')).ParquetArrowLoader,
      // Drop the default wasmUrl, which points to parquet-wasm 0.6.1.
      options: {parquet: {}},
      // loaders.gl 4.x reads with parquet-wasm 0.6, which fails on the GEOMETRY logical type, and
      // its schema conversion throws on large strings (keplergl/kepler.gl#5112).
      parse: async (arrayBuffer: ArrayBuffer, options?: ParquetArrowLoaderOptions) => {
        const {readParquet} = await loadParquetWasm(options?.parquet?.wasmUrl);
        const table = readParquet(new Uint8Array(arrayBuffer), options?.parquet);
        return {shape: 'arrow-table', data: tableFromIPC(table.intoIPCStream())};
      }
    })
  },
  {
    id: 'shapefile',
    extensions: ['shp'],
    mimeTypes: ['application/x-esri-shapefile', 'application/shp'],
    load: async () => {
      const {ShapefileLoader} = await import('@loaders.gl/shapefile');
      // loaders.gl SHP magic also matches .shx sidecar files
      const loader = {...ShapefileLoader};
      delete (loader as {tests?: unknown}).tests;
      return loader;
    }
  },
  {
    id: KeplerExcelLoader.id,
    extensions: KeplerExcelLoader.extensions,
    mimeTypes: KeplerExcelLoader.mimeTypes,
    load: async () => {
      // loaders.gl handles Node's opt-in worker_threads separately.
      if (typeof Worker === 'undefined') return KeplerExcelLoader;
      if (typeof URL.createObjectURL !== 'function') return {...KeplerExcelLoader, worker: false};
      const {default: workerUrl} = await import('#excel-worker-url');
      return {
        ...KeplerExcelLoader,
        options: {excel: {...KeplerExcelLoader.options.excel, workerUrl}}
      };
    }
  },
  {
    id: 'flatgeobuf',
    extensions: ['fgb'],
    mimeTypes: FLATGEOBUF_MIME_TYPES,
    load: async () => {
      const {FlatGeobufLoader} = await import('@loaders.gl/flatgeobuf');
      // loaders.gl 4.4.1 advertises application/octet-stream, which selectLoader
      // matches before magic bytes.
      return {...FlatGeobufLoader, mimeTypes: FLATGEOBUF_MIME_TYPES};
    }
  }
];

export const KEPLER_LOADER_ENTRIES = DEFAULT_LOADER_ENTRIES;

const LOADABLE_DATASET_EXTENSIONS = new Set(
  DEFAULT_LOADER_ENTRIES.flatMap(entry => entry.extensions)
);

/**
 * True when `extension` is a dataset kepler.gl can parse (not a shapefile
 * sidecar, and not `.zip`, which is an archive rather than a dataset).
 * `acceptedFileFormats` still applies.
 */
export function isLoadableDatasetExtension(extension: string): boolean {
  const ext = extension.trim().toLowerCase();
  if (!LOADABLE_DATASET_EXTENSIONS.has(ext)) {
    return false;
  }
  return isKeplerFileFormatAccepted(ext);
}

/** Maps user-facing format ids and extensions to a loader-registry id. */
const TOKEN_TO_LOADER_ID: Record<string, string> = {
  csv: 'csv',
  tsv: 'csv',
  dsv: 'csv',
  json: 'json',
  geojson: 'json',
  ndjson: 'ndjson',
  jsonl: 'ndjson',
  ndgeojson: 'ndjson',
  geojsonl: 'ndjson',
  ldgeojson: 'ndjson',
  kml: 'kml',
  gpx: 'gpx',
  tcx: 'tcx',
  arrow: 'arrow',
  feather: 'arrow',
  parquet: 'parquet',
  shp: 'shapefile',
  shapefile: 'shapefile',
  zip: 'shapefile',
  dbf: 'shapefile',
  shx: 'shapefile',
  prj: 'shapefile',
  cpg: 'shapefile',
  xlsx: 'excel',
  xls: 'excel',
  xlsm: 'excel',
  xlsb: 'excel',
  excel: 'excel',
  fgb: 'flatgeobuf',
  flatgeobuf: 'flatgeobuf',
  pmtiles: 'pmtiles'
};

const REMOTE_FORMAT_TO_LOADER_ID: Record<Exclude<RemoteFileFormat, 'auto'>, string> = {
  csv: 'csv',
  geojson: 'json',
  json: 'json',
  arrow: 'arrow',
  parquet: 'parquet',
  geojsonl: 'ndjson',
  ndjson: 'ndjson',
  kml: 'kml',
  gpx: 'gpx',
  tcx: 'tcx',
  shp: 'shapefile',
  xlsx: 'excel',
  fgb: 'flatgeobuf'
};

function getAcceptedLoaderIdSet(): Set<string> | null {
  const configured = getApplicationConfig().acceptedFileFormats;
  if (configured == null) {
    return null;
  }
  const ids = new Set<string>();
  for (const token of configured) {
    const id = TOKEN_TO_LOADER_ID[String(token).trim().toLowerCase()];
    if (id) {
      ids.add(id);
    }
  }
  return ids;
}

export function isKeplerFileFormatAccepted(token: string): boolean {
  const allowed = getAcceptedLoaderIdSet();
  if (!allowed) {
    return true;
  }
  const normalized = token.trim().toLowerCase();
  // A zip is an archive of whatever formats are allowed, not a shapefile alias.
  // Keep it droppable when any dataset format is accepted.
  if (normalized === 'zip') {
    return allowed.size > 0;
  }
  const id = TOKEN_TO_LOADER_ID[normalized];
  return Boolean(id && allowed.has(id));
}

export function getAcceptedKeplerLoaderEntries(): KeplerLoaderEntry[] {
  const allowed = getAcceptedLoaderIdSet();
  if (!allowed) {
    return KEPLER_LOADER_ENTRIES;
  }
  return KEPLER_LOADER_ENTRIES.filter(entry => allowed.has(entry.id));
}

export function getAcceptedRemoteFileFormats(): readonly RemoteFileFormat[] {
  const allowed = getAcceptedLoaderIdSet();
  if (!allowed) {
    return REMOTE_FILE_FORMATS;
  }
  return REMOTE_FILE_FORMATS.filter(
    format => format === 'auto' || allowed.has(REMOTE_FORMAT_TO_LOADER_ID[format])
  );
}

function matchesFile(entry: KeplerLoaderEntry, file: FileMetadata): boolean {
  const extension = getFileExtension(file.name);
  const mimeType = file.type?.split(';')[0].trim().toLowerCase();
  return Boolean(
    (extension && entry.extensions.includes(extension)) ||
      (mimeType && entry.mimeTypes.includes(mimeType))
  );
}

/**
 * loaders.gl selectLoader matches MIME before magic bytes. Drop catch-all types
 * such as application/octet-stream so extensionless Arrow/Parquet still
 * use content detection.
 */
function withKeplerMimeTypes(loader: Loader, mimeTypes: string[]): Loader {
  if (!(loader.mimeTypes || []).includes('application/octet-stream')) {
    return loader;
  }
  return {...loader, mimeTypes};
}

/**
 * Resolve the loaders needed for a file. Loader modules are imported only for
 * matching extensions/MIME types; extensionless or unknown files retain core's
 * content-based selection by loading all default candidates.
 */
export async function getKeplerLoaders(
  file: FileMetadata,
  customLoaders: Loader[] = []
): Promise<Loader[]> {
  const availableEntries = getAcceptedKeplerLoaderEntries();
  const matchingEntries = availableEntries.filter(entry => matchesFile(entry, file));
  const entries = matchingEntries.length ? matchingEntries : availableEntries;
  const defaultLoaders = await Promise.all(
    entries.map(async entry => withKeplerMimeTypes(await entry.load(), entry.mimeTypes))
  );
  const customLoaderIds = new Set(customLoaders.map(loader => loader.id));

  return [...customLoaders, ...defaultLoaders.filter(loader => !customLoaderIds.has(loader.id))];
}
