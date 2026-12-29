// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getApplicationConfig} from '@kepler.gl/utils';

export type ParquetWasm = typeof import('parquet-wasm');

/** Keep in sync with the parquet-wasm dependency in package.json. */
const PARQUET_WASM_URL = 'https://unpkg.com/parquet-wasm@0.9.0/esm/parquet_wasm_bg.wasm';

let parquetWasmPromise: Promise<ParquetWasm> | null = null;

async function importParquetWasm(wasmUrl?: string): Promise<ParquetWasm> {
  // Jest uses the CommonJS build, which reads the wasm from disk. A literal
  // import of that build makes esbuild pull in Node's fs/path. The browser
  // bundle only keeps the ESM build below, because NODE_ENV is not "test".
  if (process.env.NODE_ENV === 'test') {
    const specifier = 'parquet-wasm/node';
    const imported = (await import(specifier)) as ParquetWasm;
    return (imported.Table ? imported : imported.default) as ParquetWasm;
  }
  const imported = await import('parquet-wasm');
  if (typeof imported.default === 'function') {
    await imported.default({
      module_or_path: wasmUrl || getApplicationConfig().parquetWasmUrl || PARQUET_WASM_URL
    });
  }
  return (imported.Table ? imported : imported.default) as ParquetWasm;
}

/**
 * Load parquet-wasm once, for both reading and writing Parquet files.
 * @param wasmUrl overrides `parquetWasmUrl` from the application config. Only the first
 * successful call loads the wasm, so later URLs are ignored.
 */
export function loadParquetWasm(wasmUrl?: string): Promise<ParquetWasm> {
  if (parquetWasmPromise) {
    return parquetWasmPromise;
  }
  const pending = importParquetWasm(wasmUrl).catch(error => {
    parquetWasmPromise = null;
    throw error;
  });
  parquetWasmPromise = pending;
  return pending;
}
