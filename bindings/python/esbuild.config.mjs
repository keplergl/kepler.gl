// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as esbuild from 'esbuild';
import {buildOptions, isWatch} from './esbuild.options.mjs';

async function build() {
  if (isWatch) {
    const ctx = await esbuild.context(buildOptions);
    await ctx.watch();
    console.log('Watching for changes...');
  } else {
    await esbuild.build(buildOptions);
    console.log('Build complete!');
  }
}

build().catch(() => process.exit(1));
