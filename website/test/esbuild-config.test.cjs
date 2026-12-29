// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// node --experimental-vm-modules --test website/test/esbuild-config.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const esbuild = require('esbuild');
const {JSDOM} = require('jsdom');
const manifest = require('../package.json');
const rootManifest = require('../../package.json');

const websiteDir = path.resolve(__dirname, '..');
const readStatic = name => fs.readFileSync(path.join(websiteDir, 'src/static', name), 'utf8');

const productionEnv = {
  MapboxAccessToken: 'test-mapbox',
  DropboxClientId: 'test-dropbox',
  MapboxExportToken: 'test-export',
  CartoClientId: 'test-carto',
  FoursquareClientId: 'test-foursquare',
  FoursquareDomain: 'test-domain',
  FoursquareAPIURL: 'test-api',
  FoursquareUserMapsURL: 'test-maps'
};

// The build output that esbuild reports when the demo route is split from the entry point.
const splitMetafile = {
  outputs: {
    'dist/bundle.js': {
      entryPoint: 'src/main.js',
      imports: [
        {path: 'dist/chunks/shared.js', kind: 'import-statement'},
        {path: 'dist/chunks/demo.js', kind: 'dynamic-import'}
      ]
    },
    'dist/chunks/shared.js': {imports: []},
    'dist/chunks/demo.js': {
      entryPoint: 'src/components/demo.js',
      imports: [
        {path: 'dist/chunks/shared.js', kind: 'import-statement'},
        {path: 'dist/chunks/map.js', kind: 'import-statement'},
        {path: 'dist/chunks/panel.js', kind: 'dynamic-import'}
      ]
    },
    'dist/chunks/map.js': {imports: []},
    'dist/chunks/panel.js': {imports: []}
  }
};

async function runConfig(
  args,
  env = {},
  {runCommand = () => {}, build = () => {}, files = {}} = {}
) {
  const calls = {spawn: [], build: [], serve: [], written: {}, watch: 0};
  const {addDemoPreload} = await import('../demo-preload.mjs');
  const context = vm.createContext({console: {log() {}, info() {}, error() {}}});
  const dependencies = {
    esbuild: {
      default: {
        build: async config => {
          await build(config);
          calls.build.push(config);
          return {metafile: splitMetafile};
        },
        context: async config => {
          calls.build.push(config);
          return {
            watch: async () => calls.watch++,
            serve: async config => calls.serve.push(config)
          };
        }
      }
    },
    'esbuild-plugin-replace': {replace: options => ({name: 'replace', options})},
    'node:process': {
      default: {
        argv: ['node', 'esbuild.config.mjs', ...args],
        execPath: process.execPath,
        env,
        platform: 'test',
        exit: code => {
          throw new Error(`exit ${code}`);
        }
      }
    },
    'node:path': {dirname: path.dirname, join: path.join},
    'node:fs': {
      existsSync: () => true,
      readFileSync: file => files[file] ?? readStatic(path.basename(file)),
      writeFileSync: (file, content) => {
        calls.written[file] = files[file] = content;
      }
    },
    'node:module': {createRequire: () => require},
    'node:child_process': {
      execFileSync: runCommand,
      spawn: (...args) => calls.spawn.push(args),
      spawnSync: (...args) => {
        calls.spawn.push(args);
        return {status: 0};
      }
    },
    './demo-preload.mjs': {addDemoPreload},
    '../package.json': {default: rootManifest}
  };
  const source = fs.readFileSync(path.join(__dirname, '../esbuild.config.mjs'), 'utf8');
  // Await the CLI's async entry point so errors and all mocked build operations
  // are observed before assertions, without launching watchers or real servers.
  const module = new vm.SourceTextModule(source.replace('(async () => {', 'await (async () => {'), {
    context
  });
  await module.link(name => {
    const exports = dependencies[name];
    assert.ok(exports, `unexpected dependency: ${name}`);
    return new vm.SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
      },
      {context}
    );
  });
  await module.evaluate();
  return calls;
}

test('website commands share the deployed esbuild pipeline and prepare static assets', () => {
  const scripts = manifest.scripts;
  assert.equal(rootManifest.scripts['start:web'], 'yarn install-and-start website start');
  assert.equal(scripts.dev, 'yarn start');
  for (const name of ['start', 'start-prod', 'esbuild']) {
    assert.match(scripts[name], /^yarn build-clean && yarn build-static && /);
  }
  assert.match(scripts.start, /node esbuild.config.mjs --start$/);
  assert.match(scripts['start-prod'], /node esbuild.config.mjs --start --production$/);
  assert.equal(scripts['build-script'], 'node esbuild.config.mjs --build');
  assert.equal(scripts.build, 'yarn esbuild && yarn build:demo-next');
  assert.match(scripts['build:demo-next'], /cp -R dist\/demo-next/);
});

test('a clean website build can bundle the Excel worker from workspace sources', async t => {
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'kepler-website-'));
  t.after(() => fs.rmSync(checkout, {recursive: true, force: true}));
  const processors = path.join(checkout, 'src/processors');
  const repo = path.resolve(__dirname, '../..');
  fs.mkdirSync(processors, {recursive: true});
  for (const name of ['src', 'package.json', 'build-excel.mjs']) {
    fs.symlinkSync(path.join(repo, 'src/processors', name), path.join(processors, name));
  }
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(checkout, 'node_modules'), 'dir');

  const calls = await runConfig(['--build'], productionEnv, {
    runCommand(command, args, {cwd}) {
      execFileSync(command, args, {cwd: path.resolve(checkout, 'website', cwd)});
    },
    build() {
      return esbuild.build({
        stdin: {contents: "import '#excel-worker-url'", resolveDir: processors},
        bundle: true,
        write: false
      });
    }
  });
  assert.equal(calls.build.length, 1);
});

test('development watches the shared bundle and Tailwind, with SPA fallback and reload', async () => {
  const calls = await runConfig(['--start']);
  const config = calls.build[0];
  assert.equal(config.define['process.env.NODE_ENV'], '"development"');
  assert.equal(config.minify, false);
  assert.equal(config.sourcemap, true);
  assert.equal(config.loader['.md'], 'text');
  assert.ok(config.alias['@kepler.gl/mcp/skill/kepler/SKILL.md']);
  assert.ok(config.plugins.some(plugin => plugin.name === 'dedupe-sqlrooms'));
  // A banner would open one connection for each chunk.
  assert.equal(config.banner, undefined);
  assert.ok(config.inject.includes('live-reload.js'));
  assert.equal(calls.watch, 1);
  assert.equal(calls.serve[0].port, 3003);
  assert.equal(calls.serve[0].fallback, 'dist/index.html');
  assert.equal(calls.serve[0].servedir, 'dist');
  assert.ok(calls.spawn[0][1].includes('--watch'));
});

test('production preview uses production defines and validates deployment variables', async () => {
  await assert.rejects(runConfig(['--start', '--production']), /Missing MapboxAccessToken/);
  const calls = await runConfig(['--start', '--production'], productionEnv);
  const config = calls.build[0];
  assert.equal(config.define['process.env.NODE_ENV'], '"production"');
  assert.equal(config.define['process.env.MapboxAccessToken'], '"test-mapbox"');
  assert.equal(config.minify, true);
  assert.equal(config.sourcemap, false);
  assert.equal(calls.watch, 1);
});

test('production builds retain validation, aliases, Tailwind and one-shot bundling', async () => {
  await assert.rejects(runConfig(['--build']), /Missing MapboxAccessToken/);
  const calls = await runConfig(['--build'], productionEnv);
  const config = calls.build[0];
  assert.equal(config.define['process.env.NODE_ENV'], '"production"');
  assert.equal(config.minify, true);
  assert.equal(config.sourcemap, false);
  assert.ok(config.alias['@kepler.gl/components']);
  assert.ok(!config.inject.includes('live-reload.js'));
  assert.equal(calls.watch, 0);
  assert.equal(calls.serve.length, 0);
  assert.ok(calls.spawn[0][1].includes('--minify'));
});

test('only the production deployment uses the kepler.gl Hugging Face app by default', async () => {
  const getClientId = async (args, env) => {
    const calls = await runConfig(args, {...productionEnv, ...env});
    return JSON.parse(calls.build[0].define['process.env.HuggingFaceClientId']);
  };

  assert.match(await getClientId(['--build'], {CONTEXT: 'production'}), /^[0-9a-f-]{36}$/);
  assert.equal(await getClientId(['--build'], {CONTEXT: 'deploy-preview'}), '');
  assert.equal(await getClientId(['--build']), '');
  assert.equal(await getClientId(['--start']), '');
  assert.equal(
    await getClientId(['--build'], {CONTEXT: 'production', HuggingFaceClientId: 'custom'}),
    'custom'
  );
});

test('the page loads bundle.js as a module and caches only the hashed chunks', async () => {
  const {build} = await runConfig(['--build'], productionEnv);
  assert.equal(build[0].format, 'esm');
  assert.equal(build[0].splitting, true);
  assert.equal(build[0].chunkNames, 'chunks/[name]-[hash]');
  assert.equal(build[0].publicPath, '/');

  const {document} = new JSDOM(readStatic('index.html')).window;
  assert.equal(document.querySelector('script[src="/bundle.js"]').type, 'module');
  assert.match(
    readStatic('_headers'),
    /^\/chunks\/\*\n {2}Cache-Control: public, max-age=604800$/m
  );
  assert.doesNotMatch(readStatic('_headers'), /bundle\.js/);
  // A chunk removed by a newer deployment must fail instead of returning the page.
  const redirects = readStatic('_redirects').split('\n');
  assert.ok(redirects.indexOf('/chunks/* /index.html 404') < redirects.indexOf('/* / 200'));
  assert.ok(redirects.includes('/chunks/* /index.html 404'));
});

test('only the demo routes preload the demo chunks', async () => {
  const {written} = await runConfig(['--build'], productionEnv);
  const getPreloads = path => {
    const {window} = new JSDOM(written['dist/index.html'], {
      url: `https://kepler.gl${path}`,
      runScripts: 'dangerously'
    });
    const links = [...window.document.querySelectorAll('link[rel="modulepreload"]')];
    return links.map(link => link.getAttribute('href'));
  };
  const demoChunks = ['/chunks/demo.js', '/chunks/shared.js', '/chunks/map.js'];

  assert.deepEqual(getPreloads('/demo'), demoChunks);
  assert.deepEqual(getPreloads('/demo/earthquakes'), demoChunks);
  assert.deepEqual(getPreloads('/auth'), demoChunks);
  assert.deepEqual(getPreloads('/'), []);
  assert.deepEqual(getPreloads('/policy'), []);
});

test('repeated builds keep only the current preload hints', async () => {
  const files = {};
  await runConfig(['--build'], productionEnv, {files});
  const firstBuild = files['dist/index.html'];
  await runConfig(['--build'], productionEnv, {files});
  assert.equal(files['dist/index.html'], firstBuild);
  assert.equal(firstBuild.match(/modulepreload/g).length, 1);
});

test('the homepage is readable without JavaScript', () => {
  const {document} = new JSDOM(readStatic('index.html')).window;
  const content = document.getElementById('static-home');
  assert.equal(content.querySelector('h1').textContent, 'kepler.gl');
  const links = [...content.querySelectorAll('a')].map(link => link.getAttribute('href'));
  for (const href of [
    '/demo',
    'https://docs.kepler.gl/docs/user-guides',
    'https://github.com/keplergl/kepler.gl'
  ]) {
    assert.ok(links.includes(href), `missing link to ${href}`);
  }
});

test('the app hides the static homepage while loading and replaces it on mount', async () => {
  const {window} = new JSDOM(readStatic('index.html'), {
    url: 'https://kepler.gl/demo',
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });
  const {document} = window;
  const staticHome = document.getElementById('static-home');
  assert.equal(window.getComputedStyle(staticHome).display, 'none');

  const stubs = {
    './routes': "import React from 'react'; export default () => <p id='app'>App</p>;"
  };
  const {outputFiles} = await esbuild.build({
    entryPoints: [path.join(websiteDir, 'src/main.js')],
    bundle: true,
    write: false,
    define: {'process.env.NODE_ENV': '"production"'},
    loader: {'.js': 'jsx', '.png': 'dataurl'},
    plugins: [
      {
        name: 'stub-app',
        setup(build) {
          build.onResolve({filter: /^\.\/routes$/}, args => ({
            path: args.path,
            namespace: 'stub'
          }));
          build.onLoad({filter: /.*/, namespace: 'stub'}, args => ({
            contents: stubs[args.path],
            loader: 'jsx',
            resolveDir: websiteDir
          }));
        }
      }
    ]
  });
  window.eval(outputFiles[0].text);
  for (let i = 0; i < 100 && !document.getElementById('app'); i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }

  assert.equal(document.querySelectorAll('#root').length, 1);
  assert.equal(document.getElementById('root').textContent, 'App');
  assert.equal(document.getElementById('static-home'), null);
  window.close();
});

test('static site files are published and list the public pages', () => {
  assert.match(readStatic('robots.txt'), /^Sitemap: https:\/\/kepler\.gl\/sitemap\.xml$/m);
  const sitemap = new JSDOM(readStatic('sitemap.xml'), {contentType: 'text/xml'}).window.document;
  assert.deepEqual(
    [...sitemap.querySelectorAll('url > loc')].map(loc => loc.textContent),
    ['https://kepler.gl/', 'https://kepler.gl/demo', 'https://kepler.gl/policy']
  );
  assert.match(readStatic('llms.txt'), /^# kepler\.gl\n\n> /);
});
