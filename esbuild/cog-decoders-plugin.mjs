// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFile} from 'node:fs/promises';

function replaceOnce(source, pattern, replacement, path) {
  if (!pattern.test(source)) {
    throw new Error(`Unexpected contents of ${path}. Update cog-decoders-plugin.mjs.`);
  }
  return source.replace(pattern, replacement);
}

/**
 * Lets script bundles (`iife`, `umd`) include the GeoTIFF decoders used for direct COG rendering.
 *
 * - The LZW decoder starts its WebAssembly module with a top-level await, which scripts do not
 *   support. Await it in the function that decodes instead.
 * - The LERC decoder imports `node:module`, but only when it runs in Node.
 */
export const cogDecodersPlugin = {
  name: 'cog-decoders',
  setup(build) {
    build.onResolve({filter: /^node:module$/}, args =>
      args.importer.includes('lerc') ? {path: args.path, external: true} : null
    );
    build.onLoad({filter: /lzw-tiff-decoder[\\/]index\.mjs$/}, async ({path}) => ({
      contents: replaceOnce(
        await readFile(path, 'utf8'),
        /await (async function\([\s\S]*\(\{module_or_path:\w+\}\));export\{(\w+) as decompress\}/,
        'const ready=$1;export{$2 as decompress,ready}',
        path
      )
    }));
    build.onLoad({filter: /geotiff[\\/]dist[\\/]codecs[\\/]lzw\.js$/}, async ({path}) => ({
      contents: replaceOnce(
        await readFile(path, 'utf8'),
        /import \{ decompress \}([\s\S]*?export async function decode\([^)]*\) \{)/,
        'import {decompress, ready}$1 await ready;',
        path
      )
    }));
  }
};
