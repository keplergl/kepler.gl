// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createContext, runInContext} = require('node:vm');

const html = readFileSync(0, 'utf8');
const map = {mapState: {width: 1280, height: 720}, visState: {datasets: {}}};
const captures = [];
let datasets;
let initialize;
let poll = () => {};
const context = createContext({
  window: {
    setTimeout(callback) { initialize = callback; },
    setInterval(callback) { poll = callback; }
  },
  document: {
    createElement: () => ({setAttribute() {}}),
    body: {appendChild() {}}
  },
  KeplerGl: {
    processCsvData: ([header, ...rows]) => ({fields: header.map(name => ({name})), rows}),
    addDataToMap: payload => ({type: 'load', payload}),
    setExportImageSetting: payload => ({type: 'export', payload})
  },
  store: {
    getState: () => ({keplerGl: {map}}),
    dispatch(action) {
      if (action.type === 'load') {
        Object.assign(map.mapState, action.payload.config.config.mapState);
        datasets = action.payload.datasets;
      } else if (action.type === 'export') {
        captures.push(map.mapState.zoom);
      }
    }
  }
});

for (const [, script] of html.matchAll(/<script type="text\/kepler-bootstrap">([\s\S]*?)<\/script>/g)) {
  if (!script.includes('/** STORE **/')) runInContext(script, context);
}
poll();
assert.deepEqual(captures, [], 'a mounted map is still waiting for its saved config');
initialize();
if (datasets.length) {
  poll();
  assert.deepEqual(captures, [], 'datasets can still be loading after dispatch');
  for (const {info} of datasets) map.visState.datasets[info.id] = {};
}
poll();
assert.deepEqual(captures, [10], 'capture uses the configured viewport');
