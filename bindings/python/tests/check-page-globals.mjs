// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Loads luma.gl and deck.gl, bundled the way the widget bundles them, on a clean page and on one
// that already has other versions.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import * as esbuild from 'esbuild';
import {buildOptions} from '../esbuild.options.mjs';

const outfile = process.argv[2];

await esbuild.build({
  ...buildOptions,
  entryPoints: undefined,
  outdir: undefined,
  outfile,
  stdin: {
    contents: `
      export {luma} from '@luma.gl/core';
      export {VERSION as deckVersion} from '@deck.gl/core';
    `,
    resolveDir: process.cwd()
  }
});

// Jupyter evaluates the widget's module again for every map, which the query string imitates
async function displayMap(id) {
  const {luma, deckVersion} = await import(`${pathToFileURL(outfile)}?map=${id}`);
  assert.ok(luma.VERSION && luma.VERSION !== '0.0.1');
  assert.ok(deckVersion && deckVersion !== '0.0.1');
}

await displayMap('clean');
assert.equal(globalThis.luma, undefined);
assert.equal(globalThis.deck, undefined);

globalThis.luma = {VERSION: '0.0.1'};
globalThis.deck = {VERSION: '0.0.1'};
await displayMap('upgraded');
await displayMap('upgraded-again');
assert.deepEqual(globalThis.luma, {VERSION: '0.0.1'});
assert.deepEqual(globalThis.deck, {VERSION: '0.0.1'});
