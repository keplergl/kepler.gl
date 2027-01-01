// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PNG} from 'pngjs';
import {compareFolders, createHtml, isPassing} from './compare';

const WIDTH = 20;
const VARIANTS = [
  {label: 'left', x: 0, y: 0, width: 10, height: 10},
  {label: 'right', x: 10, y: 0, width: 10, height: 10}
];

/** A gray image with some pixels painted red. */
function createImage(redPixels = [], height = 10) {
  const image = new PNG({width: WIDTH, height});
  image.data.fill(255);
  for (let i = 0; i < WIDTH * height; i++) image.data.fill(90, i * 4, i * 4 + 3);
  redPixels.forEach(([x, y]) => image.data.set([200, 0, 0], (y * WIDTH + x) * 4));
  return image;
}

describe('visual test comparison', () => {
  let folder;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'kepler-visual-'));
  });
  afterEach(() => rmSync(folder, {recursive: true}));

  // `scenes` maps a scene name to its image, or to a list of errors.
  function writeCapture(name, scenes) {
    const path = join(folder, name);
    mkdirSync(path);
    const manifest = {scenes: {}};
    Object.entries(scenes).forEach(([scene, content]) => {
      const errors = Array.isArray(content) ? content : [];
      manifest.scenes[scene] = {variants: VARIANTS, errors};
      if (!errors.length) writeFileSync(join(path, `${scene}.png`), PNG.sync.write(content));
    });
    writeFileSync(join(path, 'manifest.json'), JSON.stringify(manifest));
    return path;
  }

  const compare = (reference, actual) =>
    compareFolders(
      writeCapture('reference', reference),
      writeCapture('actual', actual),
      join(folder, 'report')
    );

  test('passes when every scene is the same', () => {
    const results = compare({point: createImage([[3, 3]])}, {point: createImage([[3, 3]])});
    expect(results).toMatchObject([{name: 'point', status: 'same'}]);
    expect(isPassing(results, false)).toBe(true);
  });

  test('names the variant that changed and saves a diff image', () => {
    const results = compare({point: createImage()}, {point: createImage([[15, 4]])});
    expect(results).toMatchObject([
      {name: 'point', status: 'changed', details: ['1 pixels', 'right']}
    ]);
    expect(existsSync(join(folder, 'report', results[0].images.diff))).toBe(true);
    expect(isPassing(results, false)).toBe(false);
    expect(isPassing(results, true)).toBe(true);
  });

  test('writes a page that needs no other files', () => {
    const results = compare({point: createImage()}, {point: createImage([[15, 4]])});
    const report = join(folder, 'report');
    const page = new DOMParser().parseFromString(createHtml(results, report), 'text/html');
    const sources = [...page.querySelectorAll('img')].map(image => image.getAttribute('src'));
    const {reference, actual, diff} = results[0].images;
    expect(sources).toEqual(
      [reference, actual, diff].map(
        file => `data:image/png;base64,${readFileSync(join(report, file)).toString('base64')}`
      )
    );
  });

  test('reports a changed image size', () => {
    const results = compare({point: createImage([], 10)}, {point: createImage([], 12)});
    expect(results[0].status).toBe('changed');
  });

  test('accepts a new scene', () => {
    const added = compare({}, {point: createImage()});
    expect(added[0].status).toBe('new');
    expect(isPassing(added, false)).toBe(true);
  });

  test('requires approval for a removed scene', () => {
    const results = compare({point: createImage()}, {});
    expect(results[0].status).toBe('removed');
    expect(isPassing(results, false)).toBe(false);
    expect(isPassing(results, true)).toBe(true);
  });

  test('treats a scene that only failed in the reference as new', () => {
    const results = compare({point: ['old bug']}, {point: createImage()});
    expect(results).toMatchObject([{status: 'new', details: ['reference: old bug']}]);
  });

  test('never accepts a failed scene, and lists it first', () => {
    const results = compare(
      {arc: createImage(), point: createImage()},
      {arc: createImage(), point: ['layer is blank']}
    );
    expect(results.map(({status}) => status)).toEqual(['failed', 'same']);
    expect(isPassing(results, true)).toBe(false);
  });

  test('throws when a capture did not finish', () => {
    const actual = writeCapture('actual', {point: createImage()});
    expect(() => compareFolders(join(folder, 'nothing'), actual, join(folder, 'report'))).toThrow(
      'the capture did not finish'
    );
  });
});
