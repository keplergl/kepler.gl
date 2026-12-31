// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Usage: node test/visual/capture.js <output folder> [scene ...] [--previous-scenes=<folder>]
// Bundles the scenes with the kepler.gl source of this checkout and saves one PNG per scene,
// plus a manifest.json for compare.js.
// --previous-scenes names an older copy of this folder. Its scenes that no longer exist here
// are captured too, so that compare.js can report them as removed.

const {createServer} = require('node:http');
const {mkdirSync, writeFileSync} = require('node:fs');
const {join, resolve} = require('node:path');
const esbuild = require('esbuild');
const {PNG} = require('pngjs');
const puppeteer = require('puppeteer');
const {RESOLVE_ALIASES} = require('../../webpack/shared-webpack-configuration');

const ROOT = resolve(__dirname, '../..');
const START_TIMEOUT = 30000;
const SCENE_TIMEOUT = 90000;
// A scene is done when this many screenshots in a row are the same.
const STABLE_SHOTS = 3;
const SHOT_INTERVAL = 500;
const START_DATE = Date.UTC(2026, 0, 1, 12);

async function buildBundle(folder) {
  const {cogDecodersPlugin} = await import('../../esbuild/cog-decoders-plugin.mjs');
  const result = await esbuild.build({
    absWorkingDir: ROOT,
    entryPoints: [resolve(folder, 'page.tsx')],
    outfile: 'bundle.js',
    write: false,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    alias: {
      ...RESOLVE_ALIASES,
      '@kepler.gl/components/charts': join(ROOT, 'src/components/src/charts.ts')
    },
    tsconfigRaw: {compilerOptions: {useDefineForClassFields: false, esModuleInterop: true}},
    // A generated file that only the Excel loader uses.
    external: ['#excel-worker-url'],
    plugins: [cogDecodersPlugin],
    loader: {
      '.js': 'jsx',
      '.md': 'text',
      '.woff': 'dataurl',
      '.woff2': 'dataurl',
      '.ttf': 'dataurl'
    },
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env.MapboxAccessToken': '""',
      __PACKAGE_VERSION__: '"test"'
    },
    logLevel: 'error'
  });
  return result.outputFiles.find(file => file.path.endsWith('.js')).contents;
}

async function startServer(bundle) {
  const server = createServer((request, response) => {
    const {pathname} = new URL(request.url, 'http://localhost');
    if (pathname === '/bundle.js') {
      response.setHeader('Content-Type', 'application/javascript');
      response.end(bundle);
    } else if (pathname === '/cdn/icons/svg-icons.json') {
      response.setHeader('Content-Type', 'application/json');
      response.end('{"svgIcons": []}');
    } else if (pathname === '/') {
      response.setHeader('Content-Type', 'text/html');
      response.end(
        '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">' +
          '<div id="root"></div><script src="/bundle.js"></script>'
      );
    } else {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return server;
}

/**
 * Runs in the page before its scripts. Every page starts at the same time, because the globe
 * reads the position of the sun while the code loads. After that the clock runs as usual:
 * debounced code needs it.
 */
function setStartDate(startDate) {
  const RealDate = Date;
  let offset;
  const now = () => {
    if (!window.visualTest) return startDate;
    offset ??= startDate - RealDate.now();
    return RealDate.now() + offset;
  };
  window.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [now()]));
    }
    static now() {
      return now();
    }
  };
}

const delay = ms => new Promise(done => setTimeout(done, ms));

/** Labels of the maps that show nothing but one flat color. */
function findBlankVariants(png, variants) {
  const {data, width} = PNG.sync.read(png);
  return variants
    .filter(({x, y, width: w, height: h}) => {
      const first = data.readUInt32BE((y * width + x) * 4);
      for (let row = y; row < y + h; row++) {
        for (let column = x; column < x + w; column++) {
          if (data.readUInt32BE((row * width + column) * 4) !== first) return false;
        }
      }
      return true;
    })
    .map(({label}) => label);
}

async function captureScene(browser, origin, name) {
  const page = await browser.newPage();
  const errors = [];
  try {
    await page.setViewport({width: 1100, height: 700, deviceScaleFactor: 1});
    await page.emulateTimezone('UTC');
    await page.evaluateOnNewDocument(setStartDate, START_DATE);
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = request.url();
      if (url.startsWith(origin) || /^(data|blob):/.test(url)) {
        request.continue();
      } else {
        // The network would make the result depend on more than the code.
        errors.push(`external request: ${url}`);
        request.abort();
      }
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' || message.text().includes('Too many active WebGL contexts')) {
        errors.push(message.text());
      }
    });

    await page.goto(`${origin}/?scene=${name}`);
    const deadline = Date.now() + SCENE_TIMEOUT;
    let missing = [];
    do {
      await delay(100);
      missing = await page.evaluate(() => window.visualTest?.getMissing() ?? ['page not loaded']);
    } while (missing.length && !errors.length && Date.now() < deadline);
    errors.push(...missing);

    const element = await page.$('#scene');
    if (!element) return {errors};
    let png = Buffer.from(await element.screenshot());
    for (let same = 1; same < STABLE_SHOTS && !missing.length; ) {
      if (Date.now() > deadline) {
        errors.push('the maps did not stop changing');
        break;
      }
      await delay(SHOT_INTERVAL);
      const next = Buffer.from(await element.screenshot());
      same = next.equals(png) ? same + 1 : 1;
      png = next;
    }

    const variants = await page.$$eval('.variant-map', nodes =>
      nodes.map(node => {
        const {x, y, width, height} = node.getBoundingClientRect();
        return {
          label: node.dataset.label,
          x: x + window.scrollX,
          y: y + window.scrollY,
          width,
          height
        };
      })
    );
    errors.push(...(await page.evaluate(() => window.visualTest.getErrors())));
    errors.push(...findBlankVariants(png, variants).map(label => `"${label}" is blank`));
    return {png, variants, errors};
  } finally {
    await page.close();
  }
}

/** Serves the scenes of one folder and passes their names and address to `callback`. */
async function withScenes(browser, folder, callback) {
  const server = await startServer(await buildBundle(folder));
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    // `goto` can return before the script has run.
    await page
      .waitForFunction(() => window.visualTest, {timeout: START_TIMEOUT})
      .catch(error => {
        throw new Error(`The scenes did not load: ${errors.join('; ') || error.message}`);
      });
    const names = await page.evaluate(() => window.visualTest.sceneNames);
    await page.close();
    return await callback(names, origin);
  } finally {
    server.close();
  }
}

async function main() {
  const PREVIOUS = '--previous-scenes=';
  const args = process.argv.slice(2);
  const previousFolder = args.find(arg => arg.startsWith(PREVIOUS))?.slice(PREVIOUS.length);
  const [output, ...selected] = args.filter(arg => !arg.startsWith(PREVIOUS));
  if (!output) {
    throw new Error('Usage: capture.js <output folder> [scene ...] [--previous-scenes=<folder>]');
  }

  const browser = await puppeteer.launch({
    headless: true,
    // Software rendering gives the same pixels on every run.
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  const scenes = {};
  const captureScenes = async (names, origin) => {
    for (const name of names) {
      const start = Date.now();
      const {png, variants = [], errors} = await captureScene(browser, origin, name);
      if (png) writeFileSync(join(output, `${name}.png`), png);
      scenes[name] = {variants, errors: [...new Set(errors)]};
      console.log(`${errors.length ? 'FAILED' : 'ok'} ${name} (${Date.now() - start} ms)`);
      scenes[name].errors.forEach(error => console.log(`  ${error}`));
    }
  };

  try {
    mkdirSync(output, {recursive: true});
    const currentNames = await withScenes(browser, __dirname, async (names, origin) => {
      const unknown = selected.filter(name => !names.includes(name));
      if (unknown.length) throw new Error(`Unknown scenes: ${unknown.join(', ')}`);
      await captureScenes(selected.length ? selected : names, origin);
      return names;
    });
    if (previousFolder) {
      await withScenes(browser, previousFolder, (names, origin) =>
        captureScenes(
          names.filter(name => !currentNames.includes(name)),
          origin
        )
      );
    }
    writeFileSync(join(output, 'manifest.json'), JSON.stringify({scenes}, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
