// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {registerEntry} from '@kepler.gl/actions';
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
    },
    save_changes() {},
    on() {},
    off() {}
  };
  const widget = new KeplerGlWidget(model, {style: {}});
  widget.registered = true;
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
  const initial = widget.loadInitial();
  modelState.data = {cities: payload(2)};
  const update = widget.loadData();
  await Promise.all([initial, update]);
  await settle(widget, () => sameRows(widget, 2));

  modelState.data = {cities: payload(3)};
  await widget.loadData();
  await settle(widget, () => sameRows(widget, 3));
}

async function sequentialLoadStillReplacesData() {
  const {widget, modelState} = createWidget({cities: payload(1)});
  await widget.loadInitial();
  await settle(widget, () => sameRows(widget, 1));

  modelState.data = {cities: payload(2)};
  await widget.loadData();
  await settle(widget, () => sameRows(widget, 2));
}

async function overlappingUpdatesKeepTheLatest() {
  const {widget, modelState} = createWidget({cities: payload(1)});
  await widget.loadInitial();
  await settle(widget, () => sameRows(widget, 1));

  modelState.data = {cities: payload(2)};
  const older = widget.loadData();
  modelState.data = {cities: payload(3)};
  const newer = widget.loadData();
  await Promise.all([older, newer]);
  await settle(widget, () => sameRows(widget, 3));
}

async function initialConfigSurvivesDataRace() {
  const config = {version: 'v1', config: {visState: {layerBlending: 'additive'}}};
  const {widget, modelState} = createWidget({cities: payload(1)}, config);
  const initial = widget.loadInitial();
  modelState.data = {cities: payload(2)};
  const update = widget.loadData();
  await Promise.all([initial, update]);
  await settle(
    widget,
    () =>
      layerBlending(widget) === 'additive' &&
      sameRows(widget, 2)
  );
}

const scenarios = [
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
