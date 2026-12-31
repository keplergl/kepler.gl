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
 * Looks for a delimiter in the first non-blank record, ignoring quoted text,
 * which can contain line breaks and other delimiters.
 */
class HeaderScanner {
  hasDelimiter = false;
  /** False if the quotes in the header do not fit the delimiter. */
  isValid = true;
  isDone = false;
  private isBlank = true;
  private isQuoted = false;
  private isNameStart = true;
  private isAfterQuote = false;

  constructor(readonly delimiter: string) {}

  /** Scan the next part of the text, up to the end of the header. */
  scan(text: string) {
    for (let i = 0; i < text.length && !this.isDone; i++) {
      const char = text[i];
      if (this.isQuoted) {
        this.isQuoted = char !== '"';
        this.isAfterQuote = !this.isQuoted;
      } else if (char === '\n' || char === '\r') {
        this.isDone = !this.isBlank;
        if (this.isBlank) {
          this.hasDelimiter = false;
          this.isNameStart = true;
        }
      } else if (char !== '\uFEFF') {
        // Outside quoted text, a quote opens a name or continues an escaped quote.
        this.isQuoted = char === '"' && (this.isNameStart || this.isAfterQuote);
        this.isNameStart = char === this.delimiter;
        if (this.isNameStart) this.hasDelimiter = true;
        else if (this.isAfterQuote && !this.isQuoted) this.isValid = false;
        this.isAfterQuote = false;
        if (char.trim()) this.isBlank = false;
      }
    }
  }
}

/** Scans the header once for each delimiter, because each one gives quotes a different meaning. */
class HeaderDelimiters {
  private scanners = DELIMITERS.map(delimiter => new HeaderScanner(delimiter));

  /** Scan the next part of the text. Returns true once no more text is needed. */
  scan(text: string): boolean {
    this.scanners.forEach(scanner => scanner.scan(text));
    // With another delimiter, a quote can seem to stay open for the rest of the file.
    return (
      this.scanners.every(scanner => scanner.isDone) ||
      this.scanners.some(({isDone, hasDelimiter, isValid}) => isDone && hasDelimiter && isValid)
    );
  }

  get delimiters(): string[] {
    const found = this.scanners.filter(scanner => scanner.hasDelimiter);
    const valid = found.filter(scanner => scanner.isValid);
    return (valid.length ? valid : found).map(scanner => scanner.delimiter);
  }
}

function getHeaderDelimiters(text: string): string[] {
  const header = new HeaderDelimiters();
  header.scan(text);
  return header.delimiters;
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
  const header = new HeaderDelimiters();
  const buffered: ArrayBuffer[] = [];
  let isComplete = false;
  while (!isComplete) {
    const {value, done} = await source.next();
    if (done) break;
    buffered.push(value);
    isComplete = header.scan(decoder.decode(value, {stream: true}));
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
  return {headerDelimiters: header.delimiters, chunks};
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
