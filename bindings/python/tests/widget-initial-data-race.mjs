// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import assert from 'node:assert/strict';
import {registerEntry} from '@kepler.gl/actions';
import {ConfigSync} from '../src/utils/config-sync.ts';
import {KeplerGlWidget} from '../src/widget.ts';

// Dataset parsing logs belong on stderr so they don't hide a failed assertion.
console.log = console.error;

function payload(value) {
  return {
    id: 'cities',
    format: 'df',
    data: {columns: ['lat', 'lng', 'value'], data: [[37.8, -122.4, value]]}
  };
}

function createWidget(data, config = {}) {
  const modelState = {data, config, height: 400};
  const model = {
    get: key => modelState[key],
    set: (key, value) => {
      modelState[key] = value;
      if (key === 'config') widget.onConfigChange();
    },
    save_changes() {},
    send() {},
    on() {},
    off() {}
  };
  const widget = new KeplerGlWidget(model, {style: {}}, new ConfigSync(model));
  widget.mount();
  widget.store.dispatch(registerEntry({id: 'jupyter_kepler'}));
  return {widget, modelState};
}

function rows(widget) {
  const state = widget.store.getState().keplerGl.jupyter_kepler;
  const datasets = state?.visState?.datasets ?? {};
  return Object.fromEntries(
    Object.entries(datasets).map(([name, table]) => [name, table.dataContainer.flattenData()])
  );
}

function loading(widget) {
  return widget.store.getState().keplerGl.jupyter_kepler?.visState?.loadingIndicatorValue || 0;
}

function layerBlending(widget) {
  return widget.store.getState().keplerGl.jupyter_kepler?.visState?.layerBlending;
}

async function waitFor(widget, predicate, timeout = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (predicate()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(
    `timed out after ${timeout}ms: ${JSON.stringify({
      rows: safeRows(widget),
      layerBlending: layerBlending(widget),
      loading: loading(widget)
    })}`
  );
}

function safeRows(widget) {
  try {
    return rows(widget);
  } catch (error) {
    return String(error);
  }
}

function sameRows(widget, value) {
  return JSON.stringify(rows(widget)) === JSON.stringify({cities: [[37.8, -122.4, value]]});
}

async function settle(widget, assertSettled) {
  await waitFor(widget, () => loading(widget) === 0 && assertSettled());
  await new Promise(resolve => setTimeout(resolve, 150));
  if (loading(widget) !== 0 || !assertSettled()) {
    throw new Error(
      `stale dataset committed after a newer load: ${JSON.stringify({
        rows: rows(widget),
        layerBlending: layerBlending(widget),
        loading: loading(widget)
      })}`
    );
  }
}

async function raceDuringInitialization() {
  const {widget, modelState} = createWidget({cities: payload(1)});
  modelState.data = {cities: payload(2)};
  widget.onDataChange();
  await settle(widget, () => sameRows(widget, 2));

  modelState.data = {cities: payload(3)};
  widget.onDataChange();
  await settle(widget, () => sameRows(widget, 3));
}

async function sequentialLoadStillReplacesData() {
  const {widget, modelState} = createWidget({cities: payload(1)});
  await settle(widget, () => sameRows(widget, 1));

  modelState.data = {cities: payload(2)};
  widget.onDataChange();
  await settle(widget, () => sameRows(widget, 2));
}

async function overlappingUpdatesKeepTheLatest() {
  const {widget, modelState} = createWidget({cities: payload(1)});
  await settle(widget, () => sameRows(widget, 1));

  modelState.data = {cities: payload(2)};
  widget.onDataChange();
  modelState.data = {cities: payload(3)};
  widget.onDataChange();
  await settle(widget, () => sameRows(widget, 3));
}

async function initialConfigSurvivesDataRace() {
  const config = {version: 'v1', config: {visState: {layerBlending: 'additive'}}};
  const {widget, modelState} = createWidget({cities: payload(1)}, config);
  // Redux notifies subscribers even when an action leaves the map unchanged.
  widget.store.dispatch({type: 'TEST_NOTIFICATION'});
  widget.store.dispatch({type: 'TEST_NOTIFICATION'});
  assert.deepEqual(modelState.config, config);
  modelState.data = {cities: payload(2)};
  widget.onDataChange();
  await settle(
    widget,
    () => layerBlending(widget) === 'additive' && sameRows(widget, 2)
  );
}

async function savedViewportSurvivesMultiDatasetRace() {
  const viewport = {latitude: 12, longitude: 24, zoom: 5};
  const {widget, modelState} = createWidget({cities: payload(1)}, {
    version: 'v1', config: {mapState: viewport}
  });
  modelState.data = {cities: payload(2), ports: payload(3)};
  widget.onDataChange();
  await settle(widget, () => {
    const data = rows(widget);
    return data.cities?.[0][2] === 2 && data.ports?.[0][2] === 3;
  });
  const {mapState} = widget.store.getState().keplerGl.jupyter_kepler;
  assert.deepEqual(
    {latitude: mapState.latitude, longitude: mapState.longitude, zoom: mapState.zoom},
    viewport
  );
}

async function configChangeDuringParsing() {
  const config = {version: 'v1', config: {visState: {layerBlending: 'additive'}}};
  const {widget, modelState} = createWidget({cities: payload(1)}, config);
  modelState.config = {version: 'v1', config: {visState: {layerBlending: 'subtractive'}}};
  widget.onConfigChange();
  await settle(widget, () => sameRows(widget, 1));
  assert.equal(layerBlending(widget), 'subtractive');
}

async function emptyUpdateDuringParsing() {
  const config = {version: 'v1', config: {visState: {layerBlending: 'additive'}}};
  const {widget, modelState} = createWidget({cities: payload(1)}, config);
  modelState.data = {};
  widget.onDataChange();
  await settle(widget, () => layerBlending(widget) === 'additive' && !Object.keys(rows(widget)).length);

  modelState.data = {cities: payload(1)};
  widget.onDataChange();
  await settle(widget, () => sameRows(widget, 1));
}

const scenarios = [
  ['an empty replacement keeps the config and can be repopulated', emptyUpdateDuringParsing],
  ['initial viewport survives a multi-dataset race', savedViewportSurvivesMultiDatasetRace],
  ['a Python config change during parsing wins', configChangeDuringParsing],
  ['initialization race keeps the newer dataset', raceDuringInitialization],
  ['a later data change still replaces the loaded dataset', sequentialLoadStillReplacesData],
  ['overlapping updates keep the latest dataset', overlappingUpdatesKeepTheLatest],
  ['initial config is applied when data changes during initialization', initialConfigSurvivesDataRace]
];

async function main() {
  const failures = [];
  for (const [name, scenario] of scenarios) {
    try {
      await scenario();
      console.error(`ok ${name}`);
    } catch (error) {
      failures.push(`${name}: ${error?.stack || error}`);
    }
  }

  if (failures.length) {
    console.error(failures.join('\n\n'));
    process.exit(1);
  }
}

main();
