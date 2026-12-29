// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {initApplicationConfig} from '@kepler.gl/utils';

import {dependencies} from '../../package.json';
import {KeplerParquetLoader} from '../kepler-parquet-loader';
import {writeGeoParquet} from './geoparquet-writer';

const DEFAULT_WASM_URL = `https://unpkg.com/parquet-wasm@${dependencies['parquet-wasm']}/esm/parquet_wasm_bg.wasm`;

const mockInitParquetWasm = jest.fn(async (_url: string) => {
  throw new Error('stop after init');
});

jest.mock('parquet-wasm', () => ({
  __esModule: true,
  default: (options: {module_or_path: string}) => mockInitParquetWasm(options.module_or_path)
}));

describe('parquet-wasm in a browser', () => {
  let previousNodeEnv: string | undefined;

  beforeEach(() => {
    previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    mockInitParquetWasm.mockClear();
  });

  afterEach(() => {
    process.env.NODE_ENV = previousNodeEnv;
    initApplicationConfig({parquetWasmUrl: ''});
  });

  test.each([
    ['', DEFAULT_WASM_URL],
    ['/static/parquet_wasm_bg.wasm', '/static/parquet_wasm_bg.wasm']
  ])('starts parquet-wasm from parquetWasmUrl "%s"', async (parquetWasmUrl, wasmUrl) => {
    initApplicationConfig({parquetWasmUrl});

    await expect(writeGeoParquet({type: 'FeatureCollection', features: []})).rejects.toThrow(
      'stop after init'
    );

    expect(mockInitParquetWasm).toHaveBeenCalledWith(wasmUrl);

    mockInitParquetWasm.mockClear();
    await expect(KeplerParquetLoader.parse(new ArrayBuffer(0))).rejects.toThrow('stop after init');
    expect(mockInitParquetWasm).toHaveBeenCalledWith(wasmUrl);
  });

  test('prefers the wasmUrl loader option when reading', async () => {
    initApplicationConfig({parquetWasmUrl: '/static/parquet_wasm_bg.wasm'});

    await expect(
      KeplerParquetLoader.parse(new ArrayBuffer(0), {parquet: {wasmUrl: '/custom.wasm'}})
    ).rejects.toThrow('stop after init');

    expect(mockInitParquetWasm).toHaveBeenCalledWith('/custom.wasm');
  });
});
