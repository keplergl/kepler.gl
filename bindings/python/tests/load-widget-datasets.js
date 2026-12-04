// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PARSE_FIELD_VALUE_FROM_STRING} from '@kepler.gl/processors';
import {createNewDataEntry} from '@kepler.gl/table';
import {processDataset} from '../src/utils/data';

async function loadDatasets(payloads) {
  const datasets = {};
  const snapshots = [];
  for (const payload of payloads) {
    const data = await processDataset(payload);
    const {id} = payload;
    const task = createNewDataEntry({info: {id, label: id}, data}, datasets);
    const table = await new Promise((resolve, reject) => {
      task.run((effect, ok, fail) => effect(ok, fail), resolve, reject);
    });
    datasets[id] = table;
    const rows = table.dataContainer.flattenData();
    // Arrow wrappers have toJSON methods that can hide an invalid runtime cell type.
    for (const {type, fieldIdx, name} of table.fields) {
      if (type !== 'array' && type !== 'object') continue;
      const {valid} = PARSE_FIELD_VALUE_FROM_STRING[type];
      assert.ok(
        rows.every(row => row[fieldIdx] == null || valid(row[fieldIdx])),
        `Expected a native ${type} in column '${name}'`
      );
    }
    snapshots.push({
      fields: table.fields.map(({name, type, analyzerType}) => ({name, type, analyzerType})),
      rows
    });
  }
  return snapshots;
}

console.log = console.error;
loadDatasets(JSON.parse(readFileSync(0, 'utf8'))).then(result => {
  process.stdout.write(JSON.stringify(result));
});
