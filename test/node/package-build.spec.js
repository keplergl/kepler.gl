/** @jest-environment node */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import fs from 'fs';
import os from 'os';
import path from 'path';
import {execFileSync, spawnSync} from 'child_process';
import {transformSync} from '@babel/core';
import ts from 'typescript';

import {exportMapToHTML} from '../../src/utils/src/export-map-html';
import {EXPORT_HTML_MAP_MODES} from '../../src/constants/src';

const root = path.resolve(__dirname, '../..');
const packages = ['.', ...require('../../package.json').workspaces].filter(workspace =>
  require(path.join(root, workspace, 'package.json')).scripts?.build?.includes('babel ')
);
const testFiles = ['spec', 'test'].flatMap(kind =>
  ['ts', 'tsx', 'js', 'jsx'].flatMap(extension => [
    `example.${kind}.${extension}`,
    `nested/example.${kind}.${extension}`
  ])
);

test('installing processors does not pull the registry Excel parser into consumer projects', () => {
  const manifest = require('../../src/processors/package.json');
  const {dependencies, optionalDependencies, peerDependencies} = manifest;
  const installed = {...dependencies, ...optionalDependencies, ...peerDependencies};
  expect(installed).not.toHaveProperty(['@loaders.gl/excel']);
  expect(installed).not.toHaveProperty('xlsx');
});

test('both packaged Excel parsers decode Windows-1251 BIFF5 text', () => {
  const processors = path.join(root, 'src/processors');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kepler-excel-build-'));
  try {
    fs.symlinkSync(path.join(processors, 'src'), path.join(directory, 'src'), 'dir');
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(directory, 'node_modules'), 'dir');
    execFileSync(process.execPath, [path.join(processors, 'build-excel.mjs')], {cwd: directory});
    const workbook = path.join(root, 'test/fixtures/cities-windows-1251.xls');
    const rows = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import {readFileSync} from 'node:fs';
         import cjs from './dist/cjs/parse-excel.js';
         import {parseExcel} from './dist/esm/parse-excel.js';
         const file = Uint8Array.from(readFileSync(process.argv[1])).buffer;
         console.log(JSON.stringify({cjs: cjs.parseExcel(file).data, esm: parseExcel(file).data}));`,
        workbook
      ],
      {cwd: directory, encoding: 'utf8'}
    );
    expect(JSON.parse(rows)).toEqual({cjs: [{City: 'Київ'}], esm: [{City: 'Київ'}]});
  } finally {
    fs.rmSync(directory, {recursive: true, force: true});
  }
});

test('publishes MCP after its workspace dependencies', () => {
  const workspaceNames = require('../../package.json').workspaces.map(
    workspace => require(path.join(root, workspace, 'package.json')).name
  );
  const mcpIndex = workspaceNames.indexOf('@kepler.gl/mcp');
  const {dependencies} = require('../../src/mcp/package.json');
  const workspaceDependencies = Object.keys(dependencies).filter(name =>
    workspaceNames.includes(name)
  );
  expect(mcpIndex).toBeGreaterThanOrEqual(0);
  expect(workspaceNames.slice(0, mcpIndex)).toEqual(expect.arrayContaining(workspaceDependencies));
});

// The root kepler.gl bundle ships the UMD build, its declarations and the UMD
// entry; its code comes from the scoped packages it depends on. Pack the real
// allowlist so workspace sources and CJS/ESM builds (with their source maps)
// under src/<package> are not published a second time.
test('root bundle publishes UMD, types and entry without workspace copies', () => {
  const {files} = require('../../package.json');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kepler-root-pack-'));
  try {
    for (const file of [
      'dist/components/index.d.ts',
      'umd/keplergl.min.js',
      'src/index.js',
      'src/components/package.json',
      'src/components/src/index.ts',
      'src/components/dist/esm/index.js',
      'src/components/dist/esm/index.js.map'
    ]) {
      fs.mkdirSync(path.dirname(path.join(directory, file)), {recursive: true});
      fs.writeFileSync(path.join(directory, file), '{}');
    }
    fs.writeFileSync(
      path.join(directory, 'package.json'),
      JSON.stringify({name: 'kepler.gl', version: '0.0.0', files})
    );
    const [packed] = JSON.parse(
      execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
        cwd: directory,
        encoding: 'utf8'
      })
    );
    expect(packed.files.map(file => file.path).sort()).toEqual([
      'dist/components/index.d.ts',
      'package.json',
      'src/index.js',
      'umd/keplergl.min.js'
    ]);
  } finally {
    fs.rmSync(directory, {recursive: true, force: true});
  }
});

// Use Babel's actual ignore matching, including every CJS/ESM command, rather
// than asserting one particular glob spelling in package.json.
test.each(packages)('%s excludes tests from Babel output', workspace => {
  const {build} = require(path.join(root, workspace, 'package.json')).scripts;
  const commands = build.split(' && ').filter(command => /\bbabel src/.test(command));
  expect(commands.length).toBeGreaterThan(0);
  for (const command of commands) {
    const ignore = command.match(/--ignore '([^']+)'/)?.[1].split(',') || [];
    const transform = filename =>
      transformSync('export const value = 1;', {
        cwd: path.join(root, workspace),
        filename: path.join(root, workspace, 'src', filename),
        configFile: false,
        babelrc: false,
        ignore
      });
    for (const filename of [...testFiles, 'types.d.ts']) {
      expect({filename, result: transform(filename)}).toEqual({filename, result: null});
    }
    for (const filename of ['index.ts', 'nested/component.tsx', 'test-utils.ts']) {
      expect(transform(filename)?.code).toContain('value');
    }
  }
});

test.each(packages)('%s excludes tests from declaration inputs', workspace => {
  const configPath = path.join(root, workspace, 'tsconfig.production.json');
  const {config, error} = ts.readConfigFile(configPath, ts.sys.readFile);
  expect(error).toBeUndefined();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kepler-build-inputs-'));
  try {
    for (const filename of [...testFiles, 'index.ts', 'nested/component.tsx']) {
      const target = path.join(directory, 'src', filename);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      fs.writeFileSync(target, 'export const value = 1;');
    }
    const parsed = ts.parseJsonConfigFileContent(config, ts.sys, directory);
    expect(parsed.errors).toEqual([]);
    expect(parsed.fileNames.map(filename => path.relative(directory, filename)).sort()).toEqual([
      'src/index.ts',
      'src/nested/component.tsx'
    ]);
  } finally {
    fs.rmSync(directory, {recursive: true, force: true});
  }
});

// Published packages must keep original-source debugging without embedding the
// base64 map in every JavaScript file. Babel CLI writes the returned map beside
// the output, and the existing dist allowlists include both files.
test.each(packages.filter(workspace => workspace !== '.'))(
  '%s preserves original sources in separate CJS/ESM maps',
  workspace => {
    const {build} = require(path.join(root, workspace, 'package.json')).scripts;
    const commands = build.split(' && ').filter(command => /\bbabel src/.test(command));
    const source = 'export const value: number = 1;';
    for (const command of commands) {
      const sourceMaps = command.match(/--source-maps (\w+)/)?.[1];
      const result = transformSync(source, {
        cwd: path.join(root, workspace),
        filename: path.join(root, workspace, 'src', 'example.ts'),
        envName: command.includes('BABEL_ENV=esm') ? 'esm' : 'production',
        sourceMaps: sourceMaps === 'true' ? true : sourceMaps
      });
      expect(result.code).not.toContain('sourceMappingURL=data:');
      expect(result.map?.sourcesContent).toEqual([source]);
      expect(result.map?.mappings.length).toBeGreaterThan(0);
    }
  }
);

// Run the actual root command and install-and-start helper, replacing only the
// package manager/build tools so this checks environment inheritance offline.
describe('root scripts preserve caller Node options', () => {
  const scripts = require('../../package.json').scripts;
  const commands = [
    'install:example',
    'start',
    'start:sqlrooms',
    'start:deck',
    'start:deck-src',
    'start:loaders-src',
    'build'
  ];

  test.each(commands)('%s leaves unset and existing NODE_OPTIONS unchanged', name => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kepler-script-env-'));
    const bin = path.join(directory, 'bin');
    fs.mkdirSync(bin);
    const probe = `#!${process.execPath}
const {spawnSync} = require('child_process');
if (process.argv[2] === 'install-and-start') {
  const result = spawnSync(process.execPath, [
    ${JSON.stringify(path.join(root, 'scripts/install-and-start.js'))},
    ...process.argv.slice(3)
  ], {stdio: 'inherit'});
  process.exit(result.status ?? 1);
}
console.log(JSON.stringify({nodeOptions: process.env.NODE_OPTIONS ?? null}));
`;
    for (const tool of ['yarn', 'rm', 'babel']) {
      fs.writeFileSync(path.join(bin, tool), probe, {mode: 0o755});
    }
    for (const example of ['demo-app', 'demo-app-sqlrooms']) {
      fs.mkdirSync(path.join(directory, 'examples', example), {recursive: true});
    }
    try {
      for (const installed of [false, true]) {
        if (installed) {
          for (const example of ['demo-app', 'demo-app-sqlrooms']) {
            fs.mkdirSync(path.join(directory, 'examples', example, 'node_modules'));
          }
        }
        for (const nodeOptions of [undefined, '--preserve-symlinks --trace-warnings']) {
          const env = {...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`};
          delete env.NODE_OPTIONS;
          if (nodeOptions !== undefined) env.NODE_OPTIONS = nodeOptions;
          const result = spawnSync(scripts[name], {
            cwd: directory,
            shell: true,
            env,
            encoding: 'utf8',
            timeout: 10000
          });
          expect({status: result.status, stderr: result.stderr}).toEqual({status: 0, stderr: ''});
          const output = result.stdout
            .trim()
            .split('\n')
            .map(line => JSON.parse(line));
          expect(output.length).toBeGreaterThan(0);
          for (const received of output) {
            expect(received).toEqual({nodeOptions: nodeOptions ?? null});
          }
        }
      }
    } finally {
      fs.rmSync(directory, {recursive: true, force: true});
    }
  });
});

// Standalone maps access these exports through the KeplerGl UMD global. Link
// their actual bootstrap dependencies against the JS barrel: neither tsc nor
// tests that import the scoped packages detect a missing root re-export.
test('UMD entrypoint provides the exports used by standalone HTML maps', () => {
  const requiredExports = new Set();
  for (const mode of [EXPORT_HTML_MAP_MODES.READ, EXPORT_HTML_MAP_MODES.EDIT]) {
    const html = exportMapToHTML({datasets: [], config: {version: 'v1', config: {}}, mode});
    const bootstrap = html.match(/<script type="text\/kepler-bootstrap">([\s\S]*?)<\/script>/)?.[1];
    expect(bootstrap).toBeDefined();
    const source = ts.createSourceFile('bootstrap.js', bootstrap, ts.ScriptTarget.Latest, true);
    const visit = node => {
      if (
        ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        ['KeplerGl', 'keplerGl'].includes(node.expression.text)
      ) {
        requiredExports.add(node.name.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect(requiredExports.has('keplerGlReducer')).toBe(true);
  expect(requiredExports.has('ChartManagerFactory')).toBe(true);

  // esbuild needs Node's native typed arrays, not Jest's VM-realm globals.
  execFileSync(
    process.execPath,
    [
      '-e',
      "require('esbuild').buildSync(JSON.parse(process.argv[1]));",
      JSON.stringify({
        stdin: {
          contents: `export {${[...requiredExports].sort().join(', ')}} from './src/index.js';`,
          resolveDir: root
        },
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'esm',
        // Check real workspace exports without bundling unrelated third-party
        // dependencies or evaluating WebGL/DOM code in the Node test process.
        packages: 'external',
        tsconfig: path.join(root, 'tsconfig.json'),
        // Match the optional charts entrypoint used by the production UMD build.
        alias: {'@kepler.gl/components/charts': path.join(root, 'src/components/src/charts.ts')},
        logLevel: 'silent'
      })
    ],
    {cwd: root, stdio: 'pipe', timeout: 30000}
  );
});

// Exercise the emitted dependency code: Babel-based layer tests do not use
// the demo's esbuild class-field semantics for TypeScript in node_modules.
test('demo source builds preserve H3 column geometry attributes', () => {
  const demo = path.join(root, 'examples/demo-app');
  const source = ts.createSourceFile(
    'esbuild.config.mjs',
    fs.readFileSync(path.join(demo, 'esbuild.config.mjs'), 'utf8'),
    ts.ScriptTarget.Latest,
    true
  );
  const declarations = source.statements
    .filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations]);
  const initializer = name =>
    declarations.find(node => node.name.getText(source) === name).initializer;
  // Read the real compiler settings and aliases without executing the demo
  // CLI or requiring its separate dotenv/Tailwind dependencies in root tests.
  const compilerOptions = initializer('config')
    .properties.filter(property =>
      ['tsconfig', 'tsconfigRaw', 'target'].includes(property.name?.getText(source))
    )
    .map(property => property.getText(source))
    .join(',');
  const sourceAliases = initializer('getLocalSourceStackAliases').getText(source);
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {build} from 'esbuild';

const __dirname = process.cwd();
const NODE_MODULES_DIR = '../../node_modules';
const getLocalSourceStackAliases = ${sourceAliases};

for (const minify of [false, true]) {
  const result = await build({
    ...{${compilerOptions}},
    platform: 'browser',
    format: 'iife',
    bundle: true,
    entryPoints: ['../../node_modules/@deck.gl/layers/src/column-layer/column-geometry.ts'],
    alias: getLocalSourceStackAliases(),
    write: false,
    minify,
    globalName: 'ColumnGeometryBundle',
    logLevel: 'silent'
  });
  const {default: ColumnGeometry} = new Function(
    result.outputFiles[0].text + '; return ColumnGeometryBundle;'
  )();
  const vertices = Array.from({length: 6}, (_, i) => [
    Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)
  ]);
  for (const height of [0, 1, 100]) {
    const geometry = new ColumnGeometry({radius: 1, height, nradial: 6, vertices});
    const positions = geometry.attributes.POSITION;
    const normals = geometry.attributes.NORMAL;
    assert.equal(positions.size, 3);
    assert.ok(positions.value instanceof Float32Array);
    assert.ok(positions.value.length > 0);
    assert.ok(positions.value.every(Number.isFinite));
    assert.equal(normals.value.length, positions.value.length);
    const elevations = positions.value.filter((_, i) => i % 3 === 2);
    assert.equal(Math.max(...elevations), height / 2);
    assert.equal(Math.min(...elevations), height === 0 ? 0 : -height / 2);
    if (height > 0) assert.ok(geometry.indices.value.length > 0);
  }
}
`
    ],
    {cwd: demo, stdio: 'pipe', timeout: 30000}
  );
});

// The demo configs import plugins shared with the UMD build.
function copyDemoPlugins(checkout) {
  const file = 'esbuild/cog-decoders-plugin.mjs';
  fs.mkdirSync(path.join(checkout, 'esbuild'), {recursive: true});
  fs.copyFileSync(path.join(root, file), path.join(checkout, file));
}

// Fresh worktrees often reuse node_modules without running bootstrap, which is
// the only other step that generates the Excel worker.
test.each([
  ['demo-app', '--start'],
  ['demo-app', '--build'],
  ['demo-app-sqlrooms', '--start'],
  ['demo-app-sqlrooms', '--build']
])(
  '%s %s works from a checkout without a generated Excel worker',
  (name, mode) => {
    const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'kepler-demo-'));
    try {
      const demo = path.join(checkout, 'examples', name);
      const processors = path.join(checkout, 'src/processors');
      const write = (file, contents, options) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, contents, options);
      };
      fs.mkdirSync(demo, {recursive: true});
      fs.mkdirSync(processors, {recursive: true});
      fs.copyFileSync(path.join(root, 'package.json'), path.join(checkout, 'package.json'));
      for (const file of ['esbuild.config.mjs', 'index.html']) {
        fs.copyFileSync(path.join(root, 'examples', name, file), path.join(demo, file));
      }
      copyDemoPlugins(checkout);
      for (const file of ['src', 'package.json', 'build-excel.mjs']) {
        fs.symlinkSync(path.join(root, 'src/processors', file), path.join(processors, file));
      }
      fs.symlinkSync(path.join(root, 'node_modules'), path.join(checkout, 'node_modules'), 'dir');

      // Stub the demo's separately installed dependencies. When the config
      // starts bundling, bundle only the worker import and exit before serving.
      const modules = path.join(demo, 'node_modules');
      const stub = (dependency, contents) => {
        write(path.join(modules, dependency, 'package.json'), '{"main": "index.js"}');
        write(path.join(modules, dependency, 'index.js'), contents);
      };
      stub('esbuild-plugin-replace', 'exports.replace = () => ({});');
      stub('@dotenv-run/esbuild', 'exports.dotenvRun = () => ({setup() {}});');
      stub(
        'esbuild',
        `exports.build = exports.context = async () => {
          await require(${JSON.stringify(require.resolve('esbuild'))}).build({
            stdin: {
              contents: "import '#excel-worker-url'",
              resolveDir: ${JSON.stringify(processors)}
            },
            bundle: true,
            write: false,
            logLevel: 'silent'
          });
          console.log('worker bundled');
          process.exit(0);
        };`
      );
      write(path.join(modules, '.bin/tailwindcss'), '#!/bin/sh\n', {mode: 0o755});

      const output = execFileSync(process.execPath, ['esbuild.config.mjs', mode], {
        cwd: demo,
        env: {...process.env, NODE_ENV: 'local'},
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 30000
      });
      expect(output).toContain('worker bundled');
    } finally {
      fs.rmSync(checkout, {recursive: true, force: true});
    }
  },
  30000
);

// The dotenv plugin only fills process.env in its setup, while the bundle's
// defines are computed as soon as the config module is evaluated.
test.each(['demo-app', 'demo-app-sqlrooms'])(
  '%s bundles credentials that are set only in .env',
  name => {
    const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'kepler-demo-env-'));
    try {
      const demo = path.join(checkout, 'examples', name);
      const write = (file, contents, options) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, contents, options);
      };
      write(path.join(checkout, 'package.json'), '{"version": "0.0.0"}');
      write(path.join(checkout, 'src/processors/build-excel.mjs'), '');
      write(path.join(demo, 'index.html'), '');
      fs.copyFileSync(
        path.join(root, 'examples', name, 'esbuild.config.mjs'),
        path.join(demo, 'esbuild.config.mjs')
      );
      copyDemoPlugins(checkout);

      const modules = path.join(demo, 'node_modules');
      const stub = (dependency, contents) => {
        write(path.join(modules, dependency, 'package.json'), '{"main": "index.js"}');
        write(path.join(modules, dependency, 'index.js'), contents);
      };
      stub('esbuild-plugin-replace', 'exports.replace = () => ({});');
      stub(
        '@dotenv-run/esbuild',
        `exports.dotenvRun = () => ({
          setup() {
            process.env.MapboxAccessToken = 'dummy-from-env-file';
          }
        });`
      );
      stub(
        'esbuild',
        `exports.build = async ({define}) => {
          console.log('token=' + define['process.env.MapboxAccessToken']);
          process.exit(0);
        };`
      );
      write(path.join(modules, '.bin/tailwindcss'), '#!/bin/sh\n', {mode: 0o755});

      const output = execFileSync(process.execPath, ['esbuild.config.mjs', '--build'], {
        cwd: demo,
        env: {...process.env, MapboxAccessToken: ''},
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 30000
      });
      expect(output).toContain('token="dummy-from-env-file"');
    } finally {
      fs.rmSync(checkout, {recursive: true, force: true});
    }
  },
  30000
);
