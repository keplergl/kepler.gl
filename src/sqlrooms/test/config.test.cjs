// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {execFileSync} = require('node:child_process');
const {KeplerSliceConfig, migrateKeplerTabsToArtifacts} = require('@kepler.gl/sqlrooms/config');

test('build marks the ESM subtree without changing the CommonJS package scope', () => {
  const packageRoot = path.resolve(__dirname, '..');
  const packageJson = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
  const esmPackageJson = JSON.parse(
    fs.readFileSync(path.join(packageRoot, 'dist/esm/package.json'), 'utf8')
  );

  assert.equal(packageJson.type, undefined);
  assert.deepEqual(esmPackageJson, {type: 'module'});
});

test('SQLRooms packages imported by the adapter are peer dependencies only', () => {
  // A nested copy of a SQLRooms package gives Kepler its own room store,
  // disconnected from the host app's store.
  const packageRoot = path.resolve(__dirname, '..');
  const packageJson = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
  const imported = new Set();
  const visit = dir => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (/\.tsx?$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name)) {
        const source = fs.readFileSync(file, 'utf8');
        for (const [, name] of source.matchAll(/['"](@sqlrooms\/[a-z0-9-]+)['"/]/g)) {
          imported.add(name);
        }
      }
    }
  };
  visit(path.join(packageRoot, 'src'));

  assert(imported.size > 0);
  for (const name of imported) {
    assert.equal(packageJson.dependencies[name], undefined, `${name} must not be a dependency`);
    assert.ok(packageJson.peerDependencies[name], `${name} must be a peer dependency`);
    assert.ok(packageJson.devDependencies[name], `${name} must be a dev dependency for builds`);
  }
  for (const name of Object.keys(packageJson.dependencies)) {
    assert(!name.startsWith('@sqlrooms/'), `${name} must be a peer dependency`);
  }
});

test('config entry loads without the map or room runtime in CommonJS and ESM', () => {
  execFileSync(
    process.execPath,
    [
      '-e',
      `
    const assert = require('node:assert/strict');
    const config = require('@kepler.gl/sqlrooms/config');
    assert.deepEqual(config.KeplerSliceConfig.parse({}), {maps: []});
    assert(!Object.keys(require.cache).some(file =>
      /node_modules[\\\\/](react|react-dom|@sqlrooms)[\\\\/]/.test(file)));
  `
    ],
    {cwd: __dirname}
  );
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import assert from 'node:assert/strict';
    import {KeplerSliceConfig} from '@kepler.gl/sqlrooms/config';
    assert.deepEqual(KeplerSliceConfig.parse({}), {maps: []});
  `
    ],
    {cwd: __dirname}
  );
});

test('saved map payload and dataset identity survive configuration round trips', () => {
  const config = {
    maps: [
      {
        id: 'map-1',
        name: 'Places',
        config: {
          version: 'v1',
          config: {
            visState: {layers: [{id: 'points', config: {dataId: 'attached.main.places'}}]},
            mapState: {latitude: 47, longitude: 8, zoom: 5},
            mapStyle: {styleType: 'positron'},
            uiState: {readOnly: false}
          }
        }
      }
    ]
  };
  assert.deepEqual(KeplerSliceConfig.parse(JSON.parse(JSON.stringify(config))), config);
  assert.equal(KeplerSliceConfig.safeParse({maps: [{id: 1}]}).success, false);
});

test('legacy tab migration retains maps and hides closed tabs', () => {
  const maps = [
    {id: 'a', name: 'First'},
    {id: 'b', name: 'Second'}
  ];
  const migrated = migrateKeplerTabsToArtifacts({
    maps,
    currentMapId: 'a',
    openTabs: ['a', 'missing']
  });
  assert.deepEqual(migrated.keplerConfig, {maps});
  assert.equal(migrated.artifactsConfig.currentArtifactId, 'a');
  assert.deepEqual(migrated.artifactsConfig.artifactOrder, ['a', 'b']);
  assert.deepEqual(migrated.hiddenArtifactIds, ['b']);
  assert.equal(migrated.artifactsConfig.artifactsById.b.title, 'Second');
});

test('legacy migration handles empty projects and stale selection', () => {
  assert.equal(
    migrateKeplerTabsToArtifacts({maps: []}).artifactsConfig.currentArtifactId,
    undefined
  );
  const migrated = migrateKeplerTabsToArtifacts(
    {
      maps: [
        {id: 'a', name: 'First'},
        {id: 'b', name: 'Second'}
      ],
      currentMapId: 'missing',
      openTabs: ['b']
    },
    {artifactType: 'custom-map'}
  );
  assert.equal(migrated.artifactsConfig.currentArtifactId, 'b');
  assert.equal(migrated.artifactsConfig.artifactsById.a.type, 'custom-map');
});
