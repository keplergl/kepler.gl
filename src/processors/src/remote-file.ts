// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {parseUri} from '@kepler.gl/common-utils';
import type {Loader, LoaderOptions} from '@loaders.gl/loader-utils';
import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';
import {
  DATASET_FORMATS,
  DatasetType,
  getDatasetRefreshIntervalMs,
  getRemoteSourceFormat,
  MIME_TO_REMOTE_FILE_EXTENSION,
  REMOTE_FILE_EXTENSIONS,
  REMOTE_FILE_MIME_TYPES,
  RemoteFileFormat
} from '@kepler.gl/constants';
import {ProcessorResult, ProtoDataset} from '@kepler.gl/types';
import {generateHashIdFromString} from '@kepler.gl/utils';

import {
  getPersistedRemoteFormat,
  processFileData,
  ProcessFileDataContent,
  readFileInBatches
} from './file-handler';
import {FileCacheItem} from './types';
import {KeplerCSVLoader} from './kepler-csv-loader';
import {
  createCompanionFetch,
  expandZipArchive,
  getDroppedFileExtension,
  isZipFileName
} from './shapefile-files';

export type KeplerRemoteFile = File & {
  keplerSourceUrl?: string;
  keplerFormat?: string;
  keplerRefreshIntervalMs?: number;
  keplerEtag?: string;
  keplerLastModified?: string;
};

export type RemoteLoadProgress = {
  loaded: number;
  total?: number;
  percent: number;
  /** Set once the bytes are in memory and parsing is about to block the main thread. */
  phase?: 'processing';
};

export type FetchRemoteFileOptions = {
  format?: string | null;
  onProgress?: (progress: RemoteLoadProgress) => void;
  etag?: string;
  lastModified?: string;
  /** Bypass the HTTP cache. Used for poll/reload, not the first remote URL load. */
  bypassCache?: boolean;
  signal?: AbortSignal;
};

export type FetchRemoteFileResult = {
  file: KeplerRemoteFile | null;
  notModified: boolean;
  etag?: string;
  lastModified?: string;
  size?: number;
};

export type LoadExternallyHostedDatasetResult = {
  data: NonNullable<ProcessorResult> | null;
  notModified: boolean;
  etag?: string;
  lastModified?: string;
  size?: number;
};

function getPathFileName(url: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments.length ? decodeURIComponent(segments[segments.length - 1]) : '';
    return last.split('?')[0];
  } catch {
    const {file} = parseUri(url);
    return decodeURIComponent(String(file || '')).split('?')[0];
  }
}

export function getExtensionFromUrl(url: string): string {
  const file = getPathFileName(url);
  const match = file.match(/\.([a-z0-9]+)$/i);
  return match ? match[1].toLowerCase() : '';
}

export function getMimeTypeForFormat(format?: string | null): string | undefined {
  if (!format || format === 'auto') {
    return undefined;
  }
  return REMOTE_FILE_MIME_TYPES[format as Exclude<RemoteFileFormat, 'auto'>];
}

export function isRemoteDatasetUrl(url: string): boolean {
  try {
    const {protocol} = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Build a filename loaders.gl can use to pick a parser.
 * Prefers an explicit format, then the URL path extension, then Content-Type.
 */
export function getFileNameForRemoteUrl(
  url: string,
  format?: string | null,
  mimeType?: string | null
): string {
  const base = getPathFileName(url) || 'dataset';

  const formatExt =
    format && format !== 'auto'
      ? REMOTE_FILE_EXTENSIONS[format as Exclude<RemoteFileFormat, 'auto'>]
      : undefined;
  const urlExt = getExtensionFromUrl(url);
  const mimeExt = mimeType
    ? MIME_TO_REMOTE_FILE_EXTENSION[mimeType.split(';')[0].trim().toLowerCase()]
    : undefined;
  const ext = formatExt || urlExt || mimeExt;

  if (!ext) {
    return base;
  }

  if (/\.[a-z0-9]+$/i.test(base)) {
    if (formatExt && !base.toLowerCase().endsWith(`.${formatExt}`)) {
      return `${base.replace(/\.[^.]+$/, '')}.${formatExt}`;
    }
    return base;
  }

  return `${base}.${ext}`;
}

/**
 * Fetch a remote dataset URL. Uses conditional headers for same-origin requests
 * (or outside a browser) so unchanged files can skip a re-parse.
 */
export async function fetchRemoteFile(
  url: string,
  options: FetchRemoteFileOptions = {}
): Promise<FetchRemoteFileResult> {
  const {format, onProgress, etag, lastModified, bypassCache, signal} = options;
  if (!isRemoteDatasetUrl(url)) {
    throw new Error('Remote dataset URL must use http or https');
  }
  const headers: Record<string, string> = {};
  // Conditional headers trigger CORS preflights, which simple file servers may
  // not support even when they allow cross-origin GET requests.
  const isCrossOrigin = typeof location !== 'undefined' && new URL(url).origin !== location.origin;
  if (etag && !isCrossOrigin) {
    headers['If-None-Match'] = etag;
  }
  if (lastModified && !isCrossOrigin) {
    headers['If-Modified-Since'] = lastModified;
  }
  const response = await fetch(url, {
    ...(bypassCache ? {cache: 'no-store' as RequestCache} : {}),
    ...(Object.keys(headers).length ? {headers} : {}),
    ...(signal ? {signal} : {})
  });
  if (response.status === 304) {
    return {
      file: null,
      notModified: true,
      etag: response.headers.get('etag') || etag || undefined,
      lastModified: response.headers.get('last-modified') || lastModified || undefined
    };
  }
  if (!response.ok) {
    // Don't put the response body in the error: 404 HTML pages would dump into the UI.
    response.body?.cancel?.().catch(() => undefined);
    const status = response.statusText
      ? `${response.status} ${response.statusText}`
      : String(response.status);
    throw new Error(`Failed to fetch ${url} (${status})`);
  }

  const blob = await readResponseBlob(response, onProgress);
  const headerType = response.headers.get('content-type') || blob.type || '';
  const mimeType = getMimeTypeForFormat(format) || headerType.split(';')[0].trim();
  const fileName = getFileNameForRemoteUrl(url, format, mimeType);
  const file = new File(
    [blob],
    fileName,
    mimeType ? {type: mimeType} : undefined
  ) as KeplerRemoteFile;
  file.keplerSourceUrl = url;
  if (format && format !== 'auto') {
    file.keplerFormat = format;
  }
  const responseEtag = response.headers.get('etag') || undefined;
  const responseLastModified = response.headers.get('last-modified') || undefined;
  if (responseEtag) {
    file.keplerEtag = responseEtag;
  }
  if (responseLastModified) {
    file.keplerLastModified = responseLastModified;
  }
  return {
    file,
    notModified: false,
    etag: responseEtag,
    lastModified: responseLastModified,
    size: file.size
  };
}

/**
 * A remote URL to hold until Add Data. Rows stay empty so adding it runs the
 * externally hosted download instead of parsing a file in the modal.
 */
export function remoteDatasetFromUrl(url: string, format?: string | null): FileCacheItem {
  if (!isRemoteDatasetUrl(url)) {
    throw new Error('Remote dataset URL must use http or https');
  }
  const label = getFileNameForRemoteUrl(url, format);
  const sourceFormat = getPersistedRemoteFormat(
    format && format !== 'auto' ? format : undefined,
    label
  );
  return {
    data: {fields: [], rows: []},
    info: {
      id: generateHashIdFromString(url),
      label,
      format: DATASET_FORMATS.row,
      type: DatasetType.EXTERNALLY_HOSTED
    },
    metadata: {
      source: url,
      ...(isZipFileName(label) ? {expandArchive: true} : {}),
      ...(sourceFormat ? {sourceFormat} : {})
    }
  };
}

/**
 * Fetch a remote dataset URL and wrap it as a File the existing loadFiles pipeline can parse.
 * Sets File.type from an explicit format or the response Content-Type so extensionless
 * URLs (SAS keys) still select the right loader.
 */
export async function fetchRemoteFileAsKeplerFile(
  url: string,
  format?: string | null,
  onProgress?: (progress: RemoteLoadProgress) => void
): Promise<KeplerRemoteFile> {
  const result = await fetchRemoteFile(url, {format, onProgress});
  if (!result.file) {
    throw new Error(`Failed to fetch ${url} (304 Not Modified)`);
  }
  return result.file;
}

/** Import a newly staged archive. Saved URL references still hydrate as one dataset. */
export async function loadRemoteZipDatasets(
  reference: FileCacheItem,
  onProgress: (progress: RemoteLoadProgress) => void,
  loaders: Loader[] = [],
  loadOptions: LoaderOptions = {},
  hasDataset: (id: string) => boolean = () => false
): Promise<Array<FileCacheItem | Error>> {
  const {source, expandArchive: _expandArchive, ...metadata} = reference.metadata || {};
  if (!source) throw new Error('Missing ZIP source URL');
  const archive = await fetchRemoteFileAsKeplerFile(source, undefined, onProgress);
  onProgress({loaded: archive.size, total: archive.size, percent: 1, phase: 'processing'});
  await waitForNextPaint();
  const skipped: string[] = [];
  const expansion = await expandZipArchive(
    archive,
    loaders.flatMap(loader => loader?.extensions || []),
    name => skipped.push(name)
  ).catch(error => {
    if (skipped.length) throw new Error(`${error.message}: ${skipped.join(', ')}`);
    throw error;
  });
  const results: Array<FileCacheItem | Error> = [];
  const files = expansion.kind === 'shapefile' ? [expansion.shapefile] : expansion.datasets;
  // A network fetch override cannot read sidecars inside the archive.
  const fetch = createCompanionFetch([...files, ...expansion.companions]);
  const shapeOptions = {
    ...loadOptions,
    fetch,
    worker: false,
    core: {...loadOptions.core, fetch, worker: false}
  };

  // Saved ZIP references always read the first shapefile, regardless of its name.
  const shape = files.find(file => getDroppedFileExtension(file.name) === 'shp');
  const ordered = shape ? [shape, ...files.filter(file => file !== shape)] : files;

  for (const file of ordered) {
    try {
      const content = await readRemoteFileContent({
        file,
        loaders,
        loadOptions: getDroppedFileExtension(file.name) === 'shp' ? shapeOptions : loadOptions
      });
      if (!content) throw new Error('No data loaded');
      const [item] = await processFileData({content, fileCache: []});
      if (!isDatasetProcessorResult(item.data)) throw new Error('Archive member is not a dataset');
      // Embedded IDs are scoped to the URL and filename without storing signed URLs.
      const id = `zip-${bytesToHex(sha256(JSON.stringify([source, file.name])))}`;
      if (file === shape) {
        results.push({
          ...reference,
          data: item.data,
          metadata: {
            ...metadata,
            source,
            size: archive.size,
            etag: archive.keplerEtag,
            lastModified: archive.keplerLastModified,
            lastFetchedAt: Date.now(),
            refreshStatus: 'idle'
          }
        });
        // Update a named layer too if this file was previously imported as a sibling.
        if (!hasDataset(id)) continue;
      }
      results.push({...item, info: {...item.info, id}});
    } catch (error) {
      results.push(new Error(`${file.name}: ${error instanceof Error ? error.message : error}`));
    }
  }
  return results.concat(skipped.map(name => new Error(`Unsupported archive member: ${name}`)));
}

async function readRemoteFileContent(
  options: Parameters<typeof readFileInBatches>[0],
  signal?: AbortSignal
): Promise<ProcessFileDataContent | undefined> {
  const batches = await readFileInBatches(options);
  let content: ProcessFileDataContent | undefined;
  for await (const batch of batches) {
    signal?.throwIfAborted();
    content = batch as ProcessFileDataContent;
  }
  return content;
}

/** Two frames are enough for the processing indicator to paint. */
const PAINT_WAIT_MS = 100;

function waitForNextPaint(): Promise<void> {
  // Hidden tabs suspend requestAnimationFrame. A download that finishes in the
  // background would otherwise wait until the user comes back, and there is
  // nothing to paint there.
  if (
    typeof requestAnimationFrame !== 'function' ||
    (typeof document !== 'undefined' && document.hidden)
  ) {
    return Promise.resolve();
  }
  return new Promise(resolve => {
    let settled = false;
    const frames: number[] = [];
    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (typeof cancelAnimationFrame === 'function') {
        frames.forEach(id => cancelAnimationFrame(id));
      }
      resolve();
    };
    // The tab can be hidden after this wait starts. Don't sit on frames that will never run.
    const timer = setTimeout(finish, PAINT_WAIT_MS);
    frames.push(
      requestAnimationFrame(() => {
        if (!settled) {
          frames.push(requestAnimationFrame(finish));
        }
      })
    );
  });
}

async function readResponseBlob(
  response: Response,
  onProgress?: (progress: RemoteLoadProgress) => void
): Promise<Blob> {
  const contentLength = Number(response.headers.get('content-length'));
  const total = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : undefined;

  const PROGRESS_INTERVAL_MS = 80;
  let lastEmitAt = 0;
  let lastEmittedPercent = -1;
  const emit = (loaded: number, complete = false) => {
    const percent = complete ? 1 : total ? Math.min(1, loaded / total) : 0;
    const rounded = Math.round(percent * 100);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      !complete &&
      loaded !== 0 &&
      rounded === lastEmittedPercent &&
      now - lastEmitAt < PROGRESS_INTERVAL_MS
    ) {
      return;
    }
    lastEmitAt = now;
    lastEmittedPercent = rounded;
    onProgress?.({
      loaded,
      total,
      percent
    });
  };

  if (!response.body) {
    const blob = await response.blob();
    emit(blob.size, true);
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  emit(0);

  while (true) {
    const {done, value} = await reader.read();
    if (done) {
      break;
    }
    chunks.push(value);
    loaded += value.byteLength;
    emit(loaded);
  }

  emit(loaded, true);
  return new Blob(chunks);
}

/**
 * Table classes that parse GeoJSON themselves, such as the DuckDB table, receive
 * the feature collection in `rows` and derive `fields` while importing it.
 */
function hasFeatureCollectionRows(data: unknown): boolean {
  const rows = (data as {rows?: {type?: string; features?: unknown}} | null)?.rows;
  return rows?.type === 'FeatureCollection' && Array.isArray(rows.features);
}

function isDatasetProcessorResult(data: unknown): data is NonNullable<ProcessorResult> {
  return Boolean(
    data &&
      typeof data === 'object' &&
      ((Array.isArray((data as ProcessorResult)?.fields) &&
        Array.isArray((data as ProcessorResult)?.rows)) ||
        hasFeatureCollectionRows(data))
  );
}

async function matchesCsvHeader(text: string, fields: string[]): Promise<boolean> {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blankLines = '(?:[ \\t]*[\\r\\n])*';
  // Keep exact quote validation: the CSV parser accepts some malformed records.
  const matchesRecord = (header: string[], strict: boolean) =>
    [',', '\t', ';', '|'].some(delimiter => {
      const record = header
        .map(name => {
          const quoted = escape(`"${name.replace(/"/g, '""')}"`);
          const needsQuotes =
            /["\r\n]/.test(name) || (strict ? /[,\t;|]/.test(name) : name.includes(delimiter));
          return needsQuotes ? quoted : `(?:${escape(name)}|${quoted})`;
        })
        .join(escape(delimiter));
      return new RegExp(`^\\uFEFF?${blankLines}${record}${blankLines}$`).test(text);
    });
  // Quoted names remain unambiguous even when the loader guesses another delimiter.
  if (fields.some(name => name.trim()) && matchesRecord(fields, true)) return true;
  // A lone bare name containing delimiters has no separator to disambiguate it.
  if (fields.length === 1) return false;

  // Reuse the same streaming parser as import, exposing the header as a row.
  const rows: string[][] = [];
  for await (const batch of KeplerCSVLoader.parseInBatches!([new TextEncoder().encode(text)], {
    csv: {
      shape: 'array-row-table',
      // @ts-expect-error loaders.gl accepts false but its type only declares 'auto'.
      header: false
    }
  })) {
    rows.push(...batch.data);
  }
  if (rows.length !== 1) return false;
  const header = rows[0];
  // processRowObject uses Object.keys, which sorts integer-named columns.
  const names = Object.keys(Object.fromEntries(header.map(name => [name, null])));
  return (
    header.length === fields.length &&
    names.length === fields.length &&
    names.every((name, i) => name === fields[i]) &&
    matchesRecord(header, false)
  );
}

/**
 * Fetch, parse, and process a remote file into Kepler dataset data.
 * Used when reloading an `externally-hosted` dataset from a saved map config
 * and when refreshing a live remote dataset.
 */
export async function loadExternallyHostedDataset(metadata: {
  source: string;
  format?: string;
  size?: number;
  etag?: string;
  lastModified?: string;
  bypassCache?: boolean;
  onProgress?: (progress: RemoteLoadProgress) => void;
  /** Established CSV columns, supplied only when refreshing an existing table. */
  csvHeader?: string[];
  signal?: AbortSignal;
}): Promise<LoadExternallyHostedDatasetResult> {
  const {source, format, etag, lastModified, size, bypassCache, onProgress, signal} = metadata;
  const fetched = await fetchRemoteFile(source, {
    format,
    etag,
    lastModified,
    bypassCache,
    onProgress,
    signal
  });
  if (fetched.notModified || !fetched.file) {
    return {
      data: null,
      notModified: true,
      etag: fetched.etag,
      lastModified: fetched.lastModified,
      size
    };
  }

  onProgress?.({
    loaded: fetched.size ?? fetched.file.size,
    ...(typeof fetched.size === 'number' ? {total: fetched.size} : {}),
    percent: 1,
    phase: 'processing'
  });
  // Let the loading indicator paint a processing state before parse blocks the tab.
  await waitForNextPaint();
  signal?.throwIfAborted();

  const content = await readRemoteFileContent({file: fetched.file}, signal);
  // CSVLoader emits no data batch for a header-only file. Keep its populated
  // parsing path intact; recognize only a header matching this existing table.
  if (
    metadata.csvHeader?.length &&
    KeplerCSVLoader.extensions.some(extension =>
      fetched.file!.name.toLowerCase().endsWith(`.${extension}`)
    ) &&
    (!content || (Array.isArray(content.data) && !content.data.length)) &&
    (await matchesCsvHeader(await fetched.file.text(), metadata.csvHeader))
  ) {
    return {
      data: {fields: [], rows: []},
      notModified: false,
      etag: fetched.etag,
      lastModified: fetched.lastModified,
      size: fetched.size
    };
  }
  if (!content) {
    throw new Error(`No data loaded from ${source}`);
  }

  const processed = await processFileData({
    content: {
      ...content,
      fileName: content.fileName,
      sourceUrl: source
    },
    fileCache: []
  });
  const data = processed[processed.length - 1]?.data;
  if (!isDatasetProcessorResult(data)) {
    throw new Error(`Remote file is not a dataset: ${source}`);
  }
  return {
    data,
    notModified: false,
    etag: fetched.etag,
    lastModified: fetched.lastModified,
    size: fetched.size
  };
}

export function isExternallyHostedFile(file: File): file is KeplerRemoteFile {
  return Boolean((file as KeplerRemoteFile).keplerSourceUrl);
}

// A loader can return a valid empty table. Only the actual loaded data
// object, never a serialized reference, should bypass a second download.
const hydratedEmptyData = new WeakSet<ProtoDataset['data']>();

function hasTabularDatasetData(data?: ProtoDataset['data'] | null): boolean {
  return Boolean(
    data &&
      (data.rows?.length ||
        data.cols?.length ||
        data.arrowTable ||
        hasFeatureCollectionRows(data) ||
        hydratedEmptyData.has(data))
  );
}

export function needsExternallyHostedHydrate(dataset: ProtoDataset): boolean {
  return (
    dataset.info?.type === DatasetType.EXTERNALLY_HOSTED &&
    typeof dataset.metadata?.source === 'string' &&
    !hasTabularDatasetData(dataset.data)
  );
}

/** Resolve a saved reference using the same metadata rules as an ordinary map load. */
export async function hydrateExternallyHostedDataset(
  dataset: ProtoDataset,
  options: {onProgress?: (progress: RemoteLoadProgress) => void; signal?: AbortSignal} = {}
): Promise<ProtoDataset> {
  if (!needsExternallyHostedHydrate(dataset)) {
    return dataset;
  }
  const loaded = await loadExternallyHostedDataset({
    source: dataset.metadata?.source as string,
    format: getRemoteSourceFormat(dataset.metadata),
    size: typeof dataset.metadata?.size === 'number' ? dataset.metadata.size : undefined,
    bypassCache: getDatasetRefreshIntervalMs(dataset.metadata) > 0,
    ...options
  });
  if (!loaded.data) {
    throw new Error(`No data loaded from ${dataset.metadata?.source}`);
  }
  if (!hasTabularDatasetData(loaded.data)) {
    hydratedEmptyData.add(loaded.data);
  }
  return {
    ...dataset,
    data: loaded.data,
    metadata: {
      ...dataset.metadata,
      etag: loaded.etag,
      lastModified: loaded.lastModified,
      ...(typeof loaded.size === 'number' ? {size: loaded.size} : {}),
      lastFetchedAt: Date.now(),
      refreshStatus: 'idle'
    }
  };
}
