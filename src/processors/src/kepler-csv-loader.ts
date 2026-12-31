// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {toArrayBufferIterator} from '@loaders.gl/loader-utils';
import type {LoaderContext, LoaderWithParser} from '@loaders.gl/loader-utils';
import type {CSVLoaderOptions as LoadersCSVLoaderOptions} from '@loaders.gl/csv';

import {detectDelimiter} from './data-processor';

// loaders.gl passes the delimiter to its parser but does not declare it.
type CSVLoaderOptions = LoadersCSVLoaderOptions & {csv?: {delimiter?: string}};

const DELIMITERS = [',', '\t', ';', '|'];

const KEPLER_CSV_OPTIONS: CSVLoaderOptions = {
  csv: {
    dynamicTyping: false,
    delimitersToGuess: DELIMITERS
  }
};

type KeplerCSVLoaderType = LoaderWithParser<any, any, CSVLoaderOptions>;

let csvLoaderPromise: Promise<KeplerCSVLoaderType> | null = null;

async function getCSVLoader(): Promise<KeplerCSVLoaderType> {
  csvLoaderPromise ||= import('@loaders.gl/csv').then(
    module => module.CSVLoader as KeplerCSVLoaderType
  );
  return csvLoaderPromise;
}

/**
 * Read the first non-blank record without its quoted text, which can contain
 * line breaks and other delimiters.
 * Returns null if the record does not end within the text.
 */
function readUnquotedHeader(text: string, isLastChunk: boolean): string | null {
  const start = text.match(/^\uFEFF?(?:\s*[\r\n])?/)?.[0].length ?? 0;
  let header = '';
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        i++;
      } else if (char === '"') {
        quoted = false;
      }
    } else if (char === '\n' || char === '\r') {
      return header;
    } else if (char === '"' && (i === start || DELIMITERS.includes(text[i - 1]))) {
      quoted = true;
    } else {
      header += char;
    }
  }
  return isLastChunk ? header : null;
}

/**
 * Detect the delimiter from the header, like pasted text. The parser's own guess
 * also counts delimiters inside data cells and can split on the wrong one.
 */
function getOptions(options?: CSVLoaderOptions, text = ''): CSVLoaderOptions {
  const delimiter =
    options?.csv?.delimiter || detectDelimiter(readUnquotedHeader(text, true) || '');
  return {
    ...options,
    csv: {
      ...KEPLER_CSV_OPTIONS.csv,
      ...options?.csv,
      // Kepler performs its own type inference after parsing.
      dynamicTyping: false,
      delimitersToGuess: DELIMITERS,
      delimiter
    }
  };
}

/** Read ahead to the end of the header, then replay those chunks. */
async function peekHeader(
  iterator: Parameters<typeof toArrayBufferIterator>[0]
): Promise<{text: string; chunks: AsyncIterable<ArrayBuffer>}> {
  const source = toArrayBufferIterator(iterator)[Symbol.asyncIterator]();
  const decoder = new TextDecoder();
  const buffered: ArrayBuffer[] = [];
  let text = '';
  while (readUnquotedHeader(text, false) === null) {
    const {value, done} = await source.next();
    if (done) break;
    buffered.push(value);
    text += decoder.decode(value, {stream: true});
  }
  const chunks = (async function* () {
    try {
      yield* buffered;
      yield* {[Symbol.asyncIterator]: () => source};
    } finally {
      // Stopping within the buffered chunks would otherwise leave the source open.
      await source.return?.();
    }
  })();
  return {text, chunks};
}

/**
 * CSV loader used by Kepler's asynchronous file-loading path.
 *
 * The parser implementation is dynamically imported on first use. Kepler's
 * existing row processor remains responsible for null normalization and type
 * inference, preserving the public processCsvData contract.
 */
export const KeplerCSVLoader: KeplerCSVLoaderType = {
  name: 'Kepler CSV',
  id: 'csv',
  module: 'csv',
  version: '1.0.0',
  extensions: ['csv', 'tsv', 'dsv'],
  mimeTypes: ['text/csv', 'text/tab-separated-values', 'text/dsv'],
  category: 'table',
  text: true,
  options: KEPLER_CSV_OPTIONS,

  parse: async (arrayBuffer: ArrayBuffer, options?: CSVLoaderOptions, context?: LoaderContext) => {
    const loader = await getCSVLoader();
    if (!loader.parse) {
      throw new Error('KeplerCSVLoader: CSV loader does not support parse');
    }
    const text = new TextDecoder().decode(arrayBuffer);
    return loader.parse(arrayBuffer, getOptions(options, text), context);
  },

  parseInBatches: (
    iterator:
      | AsyncIterable<ArrayBufferLike | ArrayBufferView>
      | Iterable<ArrayBufferLike | ArrayBufferView>,
    options?: CSVLoaderOptions,
    context?: LoaderContext
  ) => {
    const batches = (async function* () {
      const loader = await getCSVLoader();
      const {text, chunks} = await peekHeader(iterator);
      const output = loader.parseInBatches?.(chunks, getOptions(options, text), context);
      if (!output) {
        throw new Error('KeplerCSVLoader: CSV loader does not support parseInBatches');
      }
      yield* output;
    })();
    return batches;
  },

  parseText: async (text: string, options?: CSVLoaderOptions, context?: LoaderContext) => {
    const loader = await getCSVLoader();
    if (!loader.parseText) {
      throw new Error('KeplerCSVLoader: CSV loader does not support parseText');
    }
    return loader.parseText(text, getOptions(options, text), context);
  }
};
