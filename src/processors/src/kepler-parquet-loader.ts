// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LoaderOptions, LoaderWithParser} from '@loaders.gl/loader-utils';
import type {ArrowTable} from '@loaders.gl/schema';
import {tableFromIPC, type Table} from 'apache-arrow';
import type {ParquetFile, ReaderOptions} from 'parquet-wasm';

import {loadParquetWasm} from './parquet-wasm';

type ParquetOptions = LoaderOptions & {
  parquet?: ReaderOptions & {shape?: 'arrow-table'; wasmUrl?: string};
};

/**
 * ParquetFile.read() in parquet-wasm 0.9.0 drops the file metadata. Put it back on the schemas,
 * because GeoParquet 1.x describes its geometry columns only in the `geo` entry.
 */
function restoreFileMetadata(table: Table, file: ParquetFile): void {
  const fileMetadata: Map<string, string | null | undefined> = file
    .metadata()
    .fileMetadata()
    .keyValueMetadata();
  for (const {metadata} of [table.schema, ...table.batches.map(batch => batch.schema)]) {
    for (const [key, value] of fileMetadata) {
      // ARROW:schema is the encoded schema that the table was already built from.
      if (value != null && key !== 'ARROW:schema' && !metadata.has(key)) {
        metadata.set(key, value);
      }
    }
  }
}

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
    // Reading from a Blob copies only the requested byte ranges into wasm memory.
    const file = await parquetWasm.ParquetFile.fromFile(new Blob([arrayBuffer]) as File);
    try {
      const table = tableFromIPC((await file.read(readerOptions)).intoIPCStream());
      restoreFileMetadata(table, file);
      return {shape: 'arrow-table', data: table};
    } finally {
      file.free();
    }
  }
};
