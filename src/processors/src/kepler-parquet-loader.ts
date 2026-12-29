// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LoaderOptions, LoaderWithParser} from '@loaders.gl/loader-utils';
import type {ArrowTable} from '@loaders.gl/schema';
import {tableFromIPC} from 'apache-arrow';
import type {ReaderOptions} from 'parquet-wasm';

import {loadParquetWasm} from './parquet-wasm';

type ParquetOptions = LoaderOptions & {
  parquet?: ReaderOptions & {shape?: 'arrow-table'; wasmUrl?: string};
};

/**
 * Reads Parquet files into an Arrow table.
 *
 * ParquetArrowLoader from @loaders.gl/parquet 4.x can't be used, because it:
 * - depends on parquet-wasm 0.6, which fails with "Could not parse metadata: bad data" on the
 *   GEOMETRY and GEOGRAPHY logical types written by GeoParquet 2.0 (keplergl/kepler.gl#5112)
 * - converts the schema to the loaders.gl format, which throws "arrow type not supported" for
 *   large strings and dictionaries. kepler.gl reads the schema of the Arrow table instead.
 */
export const KeplerParquetLoader: LoaderWithParser<ArrowTable, never, ParquetOptions> = {
  id: 'parquet-wasm',
  name: 'Apache Parquet',
  module: 'parquet',
  version: '__PACKAGE_VERSION__',
  category: 'table',
  binary: true,
  worker: false,
  extensions: ['parquet'],
  mimeTypes: ['application/vnd.apache.parquet'],
  tests: ['PAR1', 'PARE'],
  options: {
    parquet: {}
  },

  parse: async (arrayBuffer: ArrayBuffer, options?: ParquetOptions) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const {wasmUrl, shape, ...readerOptions} = options?.parquet ?? {};
    const parquetWasm = await loadParquetWasm(wasmUrl);
    // Don't use the async ParquetFile.read(). It never settles when a data page is damaged, and it
    // drops the file metadata, including the `geo` entry that GeoParquet 1.x needs.
    const wasmTable = parquetWasm.readParquet(new Uint8Array(arrayBuffer), readerOptions);
    const table = tableFromIPC(wasmTable.intoIPCStream());
    // readParquet() in parquet-wasm 0.9.0 ignores the `columns` option.
    const {columns} = readerOptions;
    return {shape: 'arrow-table', data: columns ? table.select(columns) : table};
  }
};
