// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Benchmark cases for loading and processing data. This file is bundled once per
// revision, with `@kepler.gl/*` resolved to that revision's sources. Use public
// APIs through the namespace imports: a case whose API is missing in the base
// revision is then reported as not comparable, instead of breaking the bundle.

import * as actions from '@kepler.gl/actions';
import * as processors from '@kepler.gl/processors';
import * as reducers from '@kepler.gl/reducers';
import * as tables from '@kepler.gl/table';
import * as tasks from '@kepler.gl/tasks';
import {tableFromIPC} from 'apache-arrow';
import {applyMiddleware, createStore} from 'redux';

import {createRecords, toArrowIpc, toCsv, toGeojson} from './datasets';

const ROWS = 50000;
const FEATURES = 20000;
const DATA_ID = 'benchmark';

// Inputs are shared by all samples. Several processors edit rows in place, so
// cases that receive objects copy them in `setup`, which is not timed.
const records = createRecords(ROWS);
const csv = toCsv(records);
const geojson = JSON.stringify(toGeojson(records.slice(0, FEATURES)));
const arrowIpc = toArrowIpc(records);

const copyRecords = () => records.map(record => ({...record}));

async function loadFile(file) {
  const batches = await processors.readFileInBatches({
    file,
    // Remove the 10 ms pause between Arrow batches: it is idle time.
    loadOptions: {arrow: {shape: 'arrow-table', batchDebounceMs: 0}}
  });
  let content;
  for await (const batch of batches) {
    content = batch;
  }
  const [result] = await processors.processFileData({content, fileCache: []});
  return result.data;
}

async function createTable(data) {
  const table = new tables.KeplerTable({info: {id: DATA_ID, label: 'trips'}, color: [0, 0, 0]});
  await table.importData({data});
  return table;
}

/** Run addDataToMap through the reducers until the dataset and its layers are in the store. */
function addToMap(data) {
  const store = createStore(reducers.keplerGlReducerCore, applyMiddleware(tasks.taskMiddleware));
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('dataset was not added to the map')), 60000);
    store.subscribe(() => {
      const {visState} = store.getState();
      if (
        visState.datasets[DATA_ID] &&
        visState.layers.length &&
        !visState.isMergingDatasets?.[DATA_ID]
      ) {
        clearTimeout(timeout);
        resolve(store);
      }
    });
    store.dispatch(actions.addDataToMap({datasets: {info: {id: DATA_ID, label: 'trips'}, data}}));
  });
}

function applyFilter(store, name, value) {
  store.dispatch(actions.addFilter(DATA_ID));
  store.dispatch(actions.setFilter(0, 'name', name));
  store.dispatch(actions.setFilter(0, 'value', value));
  return store.getState().visState.datasets[DATA_ID];
}

/**
 * `setup` prepares a fresh input for each sample and is not timed. `size` returns
 * the row count of the result, compared with `expected` so that a revision that
 * silently drops data is not reported as faster.
 */
export const cases = [
  {
    name: 'load CSV file',
    setup: () => new File([csv], 'trips.csv', {type: 'text/csv'}),
    run: loadFile,
    size: data => data.rows.length,
    expected: ROWS
  },
  {
    name: 'load GeoJSON file',
    setup: () => new File([geojson], 'trips.geojson', {type: 'application/geo+json'}),
    run: loadFile,
    size: data => data.rows.length,
    expected: FEATURES
  },
  {
    name: 'load Arrow file',
    setup: () => new File([arrowIpc], 'trips.arrow'),
    run: loadFile,
    size: data => data.cols[0].length,
    expected: ROWS
  },
  {
    name: 'processCsvData',
    setup: () => csv,
    run: input => processors.processCsvData(input),
    size: data => data.rows.length,
    expected: ROWS
  },
  {
    name: 'processRowObject',
    setup: copyRecords,
    run: input => processors.processRowObject(input),
    size: data => data.rows.length,
    expected: ROWS
  },
  {
    name: 'processGeojson',
    setup: () => JSON.parse(geojson),
    run: input => processors.processGeojson(input),
    size: data => data.rows.length,
    expected: FEATURES
  },
  {
    name: 'add CSV rows to map',
    setup: () => processors.processCsvData(csv),
    run: addToMap,
    size: store => store.getState().visState.datasets[DATA_ID].length,
    expected: ROWS
  },
  {
    name: 'add GeoJSON to map',
    setup: () => processors.processGeojson(JSON.parse(geojson)),
    run: addToMap,
    size: store => store.getState().visState.datasets[DATA_ID].length,
    expected: FEATURES
  },
  {
    name: 'add Arrow table to map',
    setup: () => processors.processArrowBatches(tableFromIPC(arrowIpc).batches),
    run: addToMap,
    size: store => store.getState().visState.datasets[DATA_ID].length,
    expected: ROWS
  },
  {
    name: 'filter by category',
    setup: () => addToMap(processors.processCsvData(csv)),
    run: store => applyFilter(store, 'category', ['bus']),
    size: table => table.filteredIndex.length,
    expected: records.filter(({category}) => category === 'bus').length
  },
  {
    name: 'filter by time',
    setup: () => addToMap(processors.processCsvData(csv)),
    run: store => applyFilter(store, 'time', [Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 1, 6)]),
    // Time ranges are filtered on the GPU; the table keeps every row.
    size: table => table.length,
    expected: ROWS
  },
  {
    name: 'sort by timestamp column',
    setup: () => createTable(processors.processCsvData(csv)),
    run: table => tables.sortDatasetByColumn(table, 'time', 'DESCENDING'),
    size: table => table.sortOrder.length,
    expected: ROWS
  }
];
