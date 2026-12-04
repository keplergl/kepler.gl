// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFileSync} from 'node:fs';
import {createNewDataEntry} from '@kepler.gl/table';
import {configureWidgetTable} from '../src/utils/widget-table';
import {processDataset} from '../src/utils/data';

async function loadDatasets(payloads) {
  configureWidgetTable();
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
    snapshots.push({
      fields: table.fields.map(({name, type, analyzerType, format}) => ({
        name,
        type,
        analyzerType,
        format
      })),
      timestamps: Object.fromEntries(
        table.fields
          .filter(field => field.type === 'timestamp')
          .map(field => [field.name, table.allIndexes.map(index => field.valueAccessor({index}))])
      ),
      rows: table.dataContainer.flattenData()
    });
  }
  return snapshots;
}

console.log = console.error;
loadDatasets(JSON.parse(readFileSync(0, 'utf8'))).then(result => {
  process.stdout.write(JSON.stringify(result));
});
