// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFileSync} from 'node:fs';
import {addDataToMap, registerEntry, wrapTo} from '@kepler.gl/actions';
import {processDataset} from '../src/utils/data';
import {createStore, KEPLER_ID} from '../src/store';

async function main() {
  console.log = console.error;
  const payload = JSON.parse(readFileSync(0, 'utf8'));
  const processed = await processDataset(payload);
  const store = createStore();
  store.dispatch(registerEntry({id: KEPLER_ID}));
  await store.dispatch(
    wrapTo(
      KEPLER_ID,
      addDataToMap({
        datasets: {
          info: {id: payload.id, label: payload.id},
          data: processed
        },
        options: {centerMap: false, readOnly: false}
      })
    )
  );

  const {layers, datasets} = store.getState().keplerGl[KEPLER_ID].visState;
  const table = datasets[payload.id];
  const fieldIdx = table.fields.findIndex(field => field.name === '_geojson');
  const feature = table.dataContainer.valueAt(0, fieldIdx);
  const geometry = typeof feature === 'string' ? JSON.parse(feature).geometry : feature?.geometry;
  process.stdout.write(
    JSON.stringify({
      layers: layers.map(layer => layer.type),
      animationDomain: layers[0]?.config.animation?.domain,
      coordinates: geometry?.coordinates ?? null
    })
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
