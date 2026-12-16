// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {copyFile, readFile, writeFile} from 'node:fs/promises';
import {build} from 'esbuild';

// Ship the publisher's pinned SheetJS build with processors. Consumers can install
// from the npm registry alone, including those that block transitive tarball URLs.
const bundle = {bundle: true, minify: true, sourcemap: true, target: 'es2020'};

await build({
  ...bundle,
  sourcemap: 'external',
  stdin: {
    contents: `import {createLoaderWorker} from '@loaders.gl/loader-utils';
      import {KeplerExcelLoader} from './src/kepler-excel-loader';
      createLoaderWorker(KeplerExcelLoader);`,
    resolveDir: process.cwd()
  },
  outfile: 'dist/excel-worker.js'
});

// Source checkouts and installed packages use the same worker bytes. Importing
// this module lazily creates one local URL that loaders.gl's worker pool reuses.
const source = JSON.stringify(await readFile('dist/excel-worker.js', 'utf8'));
await writeFile(
  'dist/excel-worker-url.cjs',
  `module.exports = URL.createObjectURL(new Blob([${source}], {type: 'text/javascript'}));\n`
);

if (!process.argv.includes('--worker-only')) {
  await Promise.all([
    ...['cjs', 'esm'].map(format =>
      build({
        ...bundle,
        entryPoints: ['src/parse-excel.ts'],
        format,
        outfile: `dist/${format}/parse-excel.js`
      })
    ),
    copyFile(new URL('./LICENSE', import.meta.resolve('xlsx')), 'dist/SheetJS-LICENSE'),
    copyFile(
      new URL('../LICENSE', import.meta.resolve('@loaders.gl/loader-utils')),
      'dist/loaders.gl-LICENSE'
    )
  ]);
}
