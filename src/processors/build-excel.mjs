// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {copyFile, mkdir, rename, writeFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {build} from 'esbuild';

// Ship the publisher's pinned SheetJS build with processors. Consumers can install
// from the npm registry alone, including those that block transitive tarball URLs.
const bundle = {bundle: true, minify: true, sourcemap: true, target: 'es2020'};

// Dev servers in the same checkout can regenerate these files while another one
// bundles them, so replace each file atomically instead of rewriting it.
async function publish(file, contents) {
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, contents);
  await rename(temporary, file);
}

const {outputFiles} = await build({
  ...bundle,
  write: false,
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
await mkdir('dist', {recursive: true});
for (const {path, contents} of outputFiles) {
  await publish(`dist/${basename(path)}`, contents);
}
const worker = outputFiles.find(({path}) => path.endsWith('.js'));
const source = JSON.stringify(worker.text);
await publish(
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
