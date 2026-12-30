// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFileSync} from 'fs';
import {resolve} from 'path';

// Each test gets its own Arrow copy, because registered codecs are global to it.
beforeEach(() => jest.resetModules());
afterEach(() => jest.dontMock('apache-arrow'));

test('keeps codecs registered by the app', async () => {
  const {compressionRegistry, CompressionType} = await import('apache-arrow');
  const {registerArrowCompressionCodecs} = await import('./arrow-compression');
  const existing = {decode: (data: Uint8Array) => data};
  const late = {decode: (data: Uint8Array) => data};
  compressionRegistry.set(CompressionType.ZSTD, existing);

  const registration = registerArrowCompressionCodecs();
  // The app registers its own codec while the default decoder is loading.
  compressionRegistry.set(CompressionType.LZ4_FRAME, late);
  await registration;

  expect(compressionRegistry.get(CompressionType.ZSTD)).toBe(existing);
  expect(compressionRegistry.get(CompressionType.LZ4_FRAME)).toBe(late);
});

test('reads uncompressed files with an older Arrow that has no codec registry', async () => {
  jest.doMock('apache-arrow', () => {
    const olderArrow = {...jest.requireActual('apache-arrow')};
    delete olderArrow.compressionRegistry;
    delete olderArrow.CompressionType;
    return olderArrow;
  });
  const {getKeplerLoaders} = await import('./loader-registry');
  const bytes = readFileSync(
    resolve(__dirname, '../../../test/fixtures/arrow/points-uncompressed.arrow')
  );

  const [loader] = await getKeplerLoaders({name: 'points.arrow'});
  let numRows = 0;
  for await (const batch of (loader as any).parseInBatches([new Uint8Array(bytes)])) {
    numRows += batch.data.numRows;
  }

  expect(numRows).toBe(400);
});
