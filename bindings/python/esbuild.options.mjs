// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import path from 'path';
import {fileURLToPath} from 'url';
import {createRequire} from 'module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const isWatch = process.argv.includes('--watch');

// Resolve apache-arrow to a single location
const arrowPath = path.dirname(require.resolve('apache-arrow'));

// Resolve browser polyfills for Node.js built-ins (point to actual entry files)
const assertPath = require.resolve('assert/');
const eventsPath = require.resolve('events/');

export const buildOptions = {
  entryPoints: {widget: 'src/index.ts'},
  bundle: true,
  format: 'esm',
  outdir: 'keplergl/static',
  loader: {
    '.ts': 'ts',
    '.tsx': 'tsx',
    '.css': 'css'
  },
  external: [],
  minify: !isWatch,
  sourcemap: isWatch,
  target: ['es2020'],
  define: {
    'process.env.NODE_ENV': isWatch ? '"development"' : '"production"',
    'global': 'globalThis',
    // Private to the bundle, see src/page-globals.js
    'globalThis.luma': 'keplerGlPageGlobals.luma',
    'globalThis.deck': 'keplerGlPageGlobals.deck'
  },
  inject: ['./src/process-shim.js', './src/page-globals.js'],
  // Use alias to ensure single instance of apache-arrow and provide browser polyfills
  alias: {
    'apache-arrow': arrowPath,
    'assert': assertPath,
    'events': eventsPath
  }
};
