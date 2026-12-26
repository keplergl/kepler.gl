// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Runs every case in one Node process and prints the timings as JSON. Bundled
// and started by compare.js.

import {cases} from './cases';
import {median} from './report';

const WARMUP = 2;
const SAMPLES = 5;

async function measure({setup, run, size, expected}) {
  const samples = [];
  for (let i = 0; i < WARMUP + SAMPLES; i++) {
    const input = await setup();
    // Collect garbage from the setup and previous samples outside the timing.
    globalThis.gc?.();
    const start = performance.now();
    const result = await run(input);
    const time = performance.now() - start;
    const actual = size(result);
    if (actual !== expected) {
      throw new Error(`expected ${expected} rows, received ${actual}`);
    }
    if (i >= WARMUP) samples.push(time);
  }
  return {time: median(samples)};
}

async function main() {
  const results = {};
  for (const benchmark of cases) {
    try {
      results[benchmark.name] = await measure(benchmark);
    } catch (error) {
      results[benchmark.name] = {error: String(error?.message || error)};
    }
  }
  process.send(results, () => process.exit(0));
}

main();
