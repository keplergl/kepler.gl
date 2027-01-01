// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {join} from 'path';

const mockAdapter = jest.fn();

jest.mock('@kepler.gl/duckdb', () => ({
  DuckDBWasmAdapter: mockAdapter,
  keplerGlDuckDBPlugin: {name: 'duckdb'},
  KeplerGlDuckDbTable: class MockDuckDbTable {}
}));

// The app actions import this loader. When the demo app has its own dependencies installed,
// they include a copy that Jest cannot parse.
jest.doMock(
  require.resolve('@loaders.gl/parquet', {paths: [join(__dirname, '../../examples/demo-app')]}),
  () => ({ParquetWasmLoader: {}})
);

/**
 * Start the demo app configuration as a page load does.
 * @param {string} path page path and query
 * @param {object} [configJson] contents of `/config.json`
 */
async function openDemo(path, configJson) {
  window.history.replaceState(null, '', path);
  jest.resetModules();
  mockAdapter.mockClear();
  global.fetch = jest.fn(async () => ({
    ok: Boolean(configJson),
    json: async () => configJson
  }));

  const {getApplicationConfig} = require('@kepler.gl/utils');
  const defaultTable = getApplicationConfig().table;
  const runtimeConfig = require('../../examples/demo-app/src/utils/runtime-config');
  const mode = require('../../examples/demo-app/src/utils/duckdb-mode');
  // The website reads the configuration on import and never loads config.json.
  const enabledOnImport = mode.isDuckDbEnabled();
  await runtimeConfig.loadAndApplyRuntimeConfig();
  return {config: getApplicationConfig(), defaultTable, enabledOnImport, ...mode};
}

describe('demo app DuckDB mode', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    window.history.replaceState(null, '', '/');
  });

  it.each(['/demo', '/demo?duckdb=false', '/demo?duckdb=', '/demo?duckdb=yes'])(
    'keeps the default table and does not start DuckDB for %s',
    async path => {
      const {config, defaultTable, isDuckDbEnabled} = await openDemo(path);

      expect(isDuckDbEnabled()).toBe(false);
      expect(config.table).toBe(defaultTable);
      expect(mockAdapter).not.toHaveBeenCalled();
    }
  );

  it('starts DuckDB once when the page URL asks for it', async () => {
    const {config, defaultTable, enabledOnImport} = await openDemo('/demo?duckdb=true');

    expect(enabledOnImport).toBe(true);
    expect(config.plugins.filter(plugin => plugin.name === 'duckdb')).toHaveLength(1);
    expect(config.table).not.toBe(defaultTable);
    expect(config.database).toBe(mockAdapter.mock.instances[0]);
    expect(mockAdapter).toHaveBeenCalledTimes(1);
  });

  it('can be the default in config.json, with progressive loading kept off', async () => {
    const {config, isDuckDbEnabled} = await openDemo('/demo', {
      duckdb: true,
      applicationConfig: {useArrowProgressiveLoading: true}
    });

    expect(isDuckDbEnabled()).toBe(true);
    expect(config.useArrowProgressiveLoading).toBe(false);
  });

  it('lets the page URL override config.json', async () => {
    expect((await openDemo('/demo?duckdb=false', {duckdb: true})).isDuckDbEnabled()).toBe(false);
    expect((await openDemo('/demo?duckdb=true', {duckdb: false})).isDuckDbEnabled()).toBe(true);
  });

  it.each([
    ['/demo?duckdb=true', '?path=/my-map.json&duckdb=true'],
    ['/demo?duckdb=false', '?path=/my-map.json&duckdb=false'],
    ['/demo', '?path=/my-map.json']
  ])('keeps the mode of %s after a cloud map is opened', async (path, expectedSearch) => {
    await openDemo(path);
    const {onLoadCloudMapSuccess} = require('../../examples/demo-app/src/actions');
    const provider = {name: 'dropbox', getMapUrl: ({path: mapPath}) => mapPath};

    onLoadCloudMapSuccess({provider, loadParams: {path: '/my-map.json'}})();

    expect(window.location.pathname).toBe('/demo/map/dropbox');
    expect(window.location.search).toBe(expectedSearch);
  });

  it('keeps the mode after a map is shared, and the URL when the provider has none', async () => {
    await openDemo('/demo?duckdb=true');
    const {onExportFileSuccess} = require('../../examples/demo-app/src/actions');

    const provider = {getShareUrl: () => '/demo/map?mapUrl=shared', getMapUrl: () => ''};
    onExportFileSuccess({provider, options: {isPublic: true}})();
    expect(window.location.search).toBe('?mapUrl=shared&duckdb=true');

    onExportFileSuccess({provider, options: {isPublic: false}})();
    expect(window.location.search).toBe('?mapUrl=shared&duckdb=true');
  });

  it.each([
    ['/demo?duckdb=true', ['earthquakes']],
    ['/demo', ['earthquakes', 'world_flights']]
  ])('lists the samples that work in the mode of %s', async (path, expectedIds) => {
    await openDemo(path);
    const {
      loadSampleConfigurations,
      LOAD_MAP_SAMPLE_FILE
    } = require('../../examples/demo-app/src/actions');
    const catalogue = [{id: 'earthquakes'}, {id: 'world_flights'}];
    global.fetch = jest.fn(async () => ({ok: true, json: async () => catalogue}));

    const action = await new Promise(resolve => {
      loadSampleConfigurations()(resolve);
    });

    expect(action.type).toBe(LOAD_MAP_SAMPLE_FILE);
    expect(action.samples.map(sample => sample.id)).toEqual(expectedIds);
  });
});
