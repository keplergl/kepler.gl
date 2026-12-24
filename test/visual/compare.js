// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Usage: node test/visual/compare.js <reference folder> <actual folder> <report folder>
//          [--allow-changes]
// Compares two outputs of capture.js and writes visual-diff.html, summary.md and
// the images. The page has the images inside, so that CI can upload it as one file.
// Exits with 1 when a scene changed or failed. --allow-changes accepts changes, not failures.

const {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const pixelmatch = require('pixelmatch');
const {PNG} = require('pngjs');

// Both sides are rendered by the same browser on the same machine, so equal code gives equal
// pixels. The small color threshold only hides differences that nobody can see.
const PIXEL_OPTIONS = {threshold: 0.02, includeAA: true};

const STATUS_TITLES = {
  failed: '❌ failed',
  changed: '🔶 changed',
  removed: '🔶 removed',
  new: '🆕 new',
  same: '✅ same'
};
const STATUS_ORDER = Object.keys(STATUS_TITLES);

/** Extends an image to the given size, so that images of different sizes can be compared. */
function pad(image, width, height) {
  if (image.width === width && image.height === height) return image;
  const padded = new PNG({width, height});
  PNG.bitblt(image, padded, 0, 0, image.width, image.height, 0, 0);
  return padded;
}

function compareImages(referenceImage, actualImage, variants = []) {
  const width = Math.max(referenceImage.width, actualImage.width);
  const height = Math.max(referenceImage.height, actualImage.height);
  const sameSize =
    referenceImage.width === actualImage.width && referenceImage.height === actualImage.height;
  const diff = new PNG({width, height});
  const pixels = pixelmatch(
    pad(referenceImage, width, height).data,
    pad(actualImage, width, height).data,
    diff.data,
    width,
    height,
    PIXEL_OPTIONS
  );

  // pixelmatch draws every different pixel in pure red and all others in gray.
  const isDifferent = (x, y) => {
    const offset = (y * width + x) * 4;
    return diff.data[offset] === 255 && diff.data[offset + 1] === 0;
  };
  const changedVariants = variants
    .filter(({x, y, width: w, height: h}) => {
      for (let row = y; row < y + h; row++) {
        for (let column = x; column < x + w; column++) {
          if (isDifferent(column, row)) return true;
        }
      }
      return false;
    })
    .map(({label}) => label);
  return {diff, pixels, changed: pixels > 0 || !sameSize, changedVariants};
}

function readManifest(folder) {
  const path = join(folder, 'manifest.json');
  // Without this check, a reference that could not be built would make every scene "new".
  if (!existsSync(path)) throw new Error(`${path} is missing: the capture did not finish`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function compareFolders(referenceFolder, actualFolder, reportFolder) {
  const reference = readManifest(referenceFolder).scenes;
  const actual = readManifest(actualFolder).scenes;
  mkdirSync(reportFolder, {recursive: true});

  const names = [...new Set([...Object.keys(actual), ...Object.keys(reference)])];
  const results = names.map(name => {
    const images = {};
    const addImage = (kind, folder) => {
      const source = join(folder, `${name}.png`);
      if (!existsSync(source)) return;
      images[kind] = `${name}-${kind}.png`;
      copyFileSync(source, join(reportFolder, images[kind]));
    };
    addImage('reference', referenceFolder);
    addImage('actual', actualFolder);

    if (!actual[name]) return {name, images, status: 'removed', details: []};
    if (actual[name].errors.length || !images.actual) {
      return {name, images, status: 'failed', details: actual[name].errors};
    }
    if (!reference[name]) return {name, images, status: 'new', details: []};
    if (reference[name].errors.length || !images.reference) {
      const details = reference[name].errors.map(error => `reference: ${error}`);
      return {name, images, status: 'new', details};
    }

    const {diff, pixels, changed, changedVariants} = compareImages(
      PNG.sync.read(readFileSync(join(referenceFolder, `${name}.png`))),
      PNG.sync.read(readFileSync(join(actualFolder, `${name}.png`))),
      actual[name].variants
    );
    if (!changed) return {name, images, status: 'same', details: []};
    images.diff = `${name}-diff.png`;
    writeFileSync(join(reportFolder, images.diff), PNG.sync.write(diff));
    return {name, images, status: 'changed', details: [`${pixels} pixels`, ...changedVariants]};
  });
  return results.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
}

const escapeHtml = text => String(text).replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`);

function createHtml(results, reportFolder) {
  const embed = image =>
    `data:image/png;base64,${readFileSync(join(reportFolder, image)).toString('base64')}`;
  const sections = results.map(({name, status, details, images}) => {
    const figures = ['reference', 'actual', 'diff']
      .filter(kind => images[kind])
      .map(
        kind =>
          `<figure><label><input type="checkbox"> ${kind}` +
          `<img src="${embed(images[kind])}" alt="${escapeHtml(name)} ${kind}"></label></figure>`
      );
    const title = `${STATUS_TITLES[status]}: ${escapeHtml(name)}`;
    const list = details.map(detail => `<li>${escapeHtml(detail)}</li>`).join('');
    return (
      `<details${status === 'same' ? '' : ' open'}><summary>${title}</summary>` +
      `<ul>${list}</ul><div class="images">${figures.join('')}</div></details>`
    );
  });
  return `<!doctype html>
<meta charset="utf-8">
<title>kepler.gl visual diff</title>
<style>
  body {font: 14px sans-serif; margin: 24px}
  summary {font-size: 18px; margin: 16px 0; cursor: pointer}
  .images {display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px}
  figure {margin: 0}
  figure:has(:checked) {grid-column: 1 / -1}
  label {cursor: pointer}
  img {display: block; width: 100%; margin-top: 4px; border: 1px solid #ccc}
</style>
<h1>kepler.gl visual diff</h1>
<p>Click an image to show it at full width.</p>
${sections.join('\n')}
`;
}

function createSummary(results) {
  const escapeCell = text => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  const different = results.filter(({status}) => status !== 'same');
  const rows = different.map(
    ({name, status, details}) =>
      `| ${name} | ${STATUS_TITLES[status]} | ${escapeCell(details.join(', '))} |`
  );
  const table = rows.length ? ['| Scene | Result | Details |', '| --- | --- | --- |', ...rows] : [];
  const same = results.length - different.length;
  return ['## Visual diff', '', `${same} of ${results.length} scenes are the same.`, '', ...table]
    .join('\n')
    .concat('\n');
}

function isPassing(results, allowChanges) {
  return results.every(
    ({status}) =>
      status === 'same' ||
      status === 'new' ||
      (allowChanges && (status === 'changed' || status === 'removed'))
  );
}

function main() {
  const args = process.argv.slice(2);
  const allowChanges = args.includes('--allow-changes');
  const [reference, actual, report] = args.filter(arg => !arg.startsWith('--'));
  if (!report) {
    throw new Error('Usage: compare.js <reference> <actual> <report> [--allow-changes]');
  }
  const results = compareFolders(reference, actual, report);
  const summary = createSummary(results);
  writeFileSync(join(report, 'visual-diff.html'), createHtml(results, report));
  writeFileSync(join(report, 'summary.md'), summary);
  console.log(summary);
  if (!isPassing(results, allowChanges)) process.exitCode = 1;
}

if (require.main === module) main();

module.exports = {compareFolders, createHtml, isPassing};
