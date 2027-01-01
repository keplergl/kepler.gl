// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';

type Decompress = (data: Uint8Array) => Uint8Array;

/** Arrow creates 64-bit views over the decoded bytes, so they must start on an 8-byte boundary. */
function alignTo8Bytes(bytes: Uint8Array): Uint8Array {
  return bytes.byteOffset % 8 === 0 ? bytes : bytes.slice();
}

/**
 * Let apache-arrow read IPC files compressed with LZ4 or ZSTD, such as Feather files from pyarrow.
 * Call it before reading, because Arrow decodes synchronously and cannot load a decoder on demand.
 *
 * Codecs that are already registered are kept. Does nothing before apache-arrow 21.1, which cannot
 * read compressed files.
 */
export async function registerArrowCompressionCodecs(): Promise<void> {
  // Reading missing exports from the namespace import directly would make bundlers warn.
  const runtime: Partial<typeof arrow> = arrow;
  const {compressionRegistry, CompressionType} = runtime;
  if (!compressionRegistry || !CompressionType) return;

  const register = async (
    type: arrow.CompressionType,
    loadDecompress: () => Promise<Decompress>
  ) => {
    if (compressionRegistry.get(type)) return;
    const decompress = await loadDecompress();
    // The app may have registered its own codec while the decoder was loading.
    if (compressionRegistry.get(type)) return;
    compressionRegistry.set(type, {decode: data => alignTo8Bytes(decompress(data))});
  };

  await Promise.all([
    register(CompressionType.LZ4_FRAME, async () => (await import('lz4js')).decompress),
    register(CompressionType.ZSTD, async () => (await import('fzstd')).decompress)
  ]);
}
