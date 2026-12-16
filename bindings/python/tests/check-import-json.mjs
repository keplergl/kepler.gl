// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFileSync} from 'node:fs';
import {addDataToMap, registerEntry, wrapTo} from '@kepler.gl/actions';
import {isKeplerGlMap, processKeplerglJSON} from '@kepler.gl/processors';
import {createStore} from '../src/store';

function columnValue(column) {
  if (column && typeof column === 'object') return column.value ?? null;
  return column ?? null;
}

async function waitForDatasets(store) {
  const started = Date.now();
  while (Date.now() - started < 5000) {
    const datasets = store.getState().keplerGl.map.visState.datasets;
    if (Object.keys(datasets).length) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  const state = store.getState().keplerGl.map;
  const notes = state.uiState?.notifications || [];
  throw new Error(
    `datasets were not loaded: ${JSON.stringify({
      parsed: state.visState.datasets,
      notifications: notes
    })}`
  );
}

async function main() {
  const raw = JSON.parse(readFileSync(0, 'utf8'));
  if (!isKeplerGlMap(raw)) {
    throw new Error('exported file is not recognized as a kepler.gl map');
  }
  const loaded = processKeplerglJSON(raw);
  if (!loaded?.datasets || !loaded.config) {
    throw new Error('processKeplerglJSON did not return datasets and config');
  }

  const store = createStore();
  store.dispatch(registerEntry({id: 'map'}));
  store.dispatch(wrapTo('map', addDataToMap({
    datasets: loaded.datasets,
    config: loaded.config,
    options: {centerMap: !(loaded.config && loaded.config.mapState)}
  })));
  await waitForDatasets(store);

  const {visState, mapState} = store.getState().keplerGl.map;
  const datasets = Object.fromEntries(Object.entries(visState.datasets).map(([id, table]) => [
    id,
    {
      fields: table.fields.map(({name, type}) => [name, type]),
      rows: table.dataContainer.flattenData()
    }
  ]));
  const result = {
    datasets,
    layers: visState.layers.map(layer => ({
      id: layer.id,
      type: layer.type,
      dataId: layer.config.dataId,
      columns: Object.fromEntries(
        Object.entries(layer.config.columns).map(([key, column]) => [key, columnValue(column)])
      ),
      radius: layer.config.visConfig.radius
    })),
    filters: visState.filters.map(({id, type, dataId, name, value}) => ({id, type, dataId, name, value})),
    viewport: {
      latitude: mapState.latitude,
      longitude: mapState.longitude,
      zoom: mapState.zoom,
      pitch: mapState.pitch,
      bearing: mapState.bearing
    }
  };
  process.stdout.write(JSON.stringify(result));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
