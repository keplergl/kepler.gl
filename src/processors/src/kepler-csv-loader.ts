// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {toArrayBufferIterator} from '@loaders.gl/loader-utils';
import type {LoaderContext, LoaderWithParser} from '@loaders.gl/loader-utils';
import type {CSVLoaderOptions as LoadersCSVLoaderOptions} from '@loaders.gl/csv';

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
 * Collects the delimiters used in the first non-blank record, ignoring quoted
 * text, which can contain line breaks and other delimiters.
 */
class HeaderScanner {
  private found = new Set<string>();
  private isBlank = true;
  private isQuoted = false;
  // A quote opens a quoted name only at the start of a name, or as an escaped quote.
  private canOpenQuote = true;

  /** Scan the next part of the text. Returns true once the header has ended. */
  scan(text: string): boolean {
    for (const char of text) {
      if (this.isQuoted) {
        if (char === '"') {
          this.isQuoted = false;
          this.canOpenQuote = true;
        }
      } else if (char === '\n' || char === '\r') {
        if (!this.isBlank) return true;
        this.found.clear();
        this.canOpenQuote = true;
      } else if (char === '"' && this.canOpenQuote) {
        this.isQuoted = true;
        this.isBlank = false;
      } else if (char !== '\uFEFF') {
        const isDelimiter = DELIMITERS.includes(char);
        if (isDelimiter) this.found.add(char);
        if (char.trim()) this.isBlank = false;
        this.canOpenQuote = isDelimiter;
      }
    }
    return false;
  }

  get delimiters(): string[] {
    return DELIMITERS.filter(delimiter => this.found.has(delimiter));
  }
}

function getHeaderDelimiters(text: string): string[] {
  const scanner = new HeaderScanner();
  scanner.scan(text);
  return scanner.delimiters;
}

/**
 * Take the delimiter from the header. The parser's own guess also counts
 * punctuation inside data cells, so let it choose only between delimiters that
 * the header contains.
 */
function getOptions(
  options: CSVLoaderOptions | undefined,
  headerDelimiters: string[]
): CSVLoaderOptions {
  const isAmbiguous = headerDelimiters.length > 1;
  const delimiter =
    options?.csv?.delimiter || (isAmbiguous ? undefined : headerDelimiters[0] || ',');
  return {
    ...options,
    csv: {
      ...KEPLER_CSV_OPTIONS.csv,
      ...options?.csv,
      // Kepler performs its own type inference after parsing.
      dynamicTyping: false,
      delimitersToGuess: isAmbiguous ? headerDelimiters : DELIMITERS,
      delimiter
    }
  };
}

/** Read ahead to the end of the header, then replay those chunks. */
async function peekHeader(
  iterator: Parameters<typeof toArrayBufferIterator>[0]
): Promise<{headerDelimiters: string[]; chunks: AsyncIterable<ArrayBuffer>}> {
  const source = toArrayBufferIterator(iterator)[Symbol.asyncIterator]();
  const decoder = new TextDecoder();
  const scanner = new HeaderScanner();
  const buffered: ArrayBuffer[] = [];
  let isComplete = false;
  while (!isComplete) {
    const {value, done} = await source.next();
    if (done) break;
    buffered.push(value);
    isComplete = scanner.scan(decoder.decode(value, {stream: true}));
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
  return {headerDelimiters: scanner.delimiters, chunks};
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
    const headerDelimiters = getHeaderDelimiters(new TextDecoder().decode(arrayBuffer));
    return loader.parse(arrayBuffer, getOptions(options, headerDelimiters), context);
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
      const {headerDelimiters, chunks} = await peekHeader(iterator);
      const output = loader.parseInBatches?.(
        chunks,
        getOptions(options, headerDelimiters),
        context
      );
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
    return loader.parseText(text, getOptions(options, getHeaderDelimiters(text)), context);
  }
};
