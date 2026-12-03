// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import path from 'node:path';
import * as esbuild from 'esbuild';

const outfile = process.argv[2];
const stub = path.resolve('tests/app-stub.js');

await esbuild.build({
  entryPoints: ['tests/widget-initial-data-race.mjs'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile,
  define: {
    'process.env.NODE_ENV': '"test"'
  },
  plugins: [
    {
      name: 'stub-app',
      setup(build) {
        build.onResolve({filter: /(?:^|\/)components\/App$/}, () => ({path: stub}));
      }
    }
  ]
});
