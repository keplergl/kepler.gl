// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFileSync} from 'node:fs';
import {LayerClasses} from '@kepler.gl/layers';
import {KeplerTable} from '@kepler.gl/table';
import {processDataset} from '../src/utils/data';

async function main() {
  console.log = console.error;
  const payload = JSON.parse(readFileSync(0, 'utf8'));
  const table = new KeplerTable({info: {id: payload.id}, color: [0, 0, 0]});
  await table.importData({data: await processDataset(payload)});
  const {props} = LayerClasses.geojson.findDefaultLayerProps(table);
  const layer = new LayerClasses.geojson({...props[0], dataId: table.id});
  layer.setInitialLayerConfig(table);
  const {data} = layer.formatLayerData({[table.id]: table});
  process.stdout.write(JSON.stringify({
    features: data,
    types: layer.meta.featureTypes,
    bounds: layer.meta.bounds
  }));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
