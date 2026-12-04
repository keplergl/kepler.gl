// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
import * as Redux from 'redux';
import {ActionTypes, addDataToMap, registerEntry, unwrap} from '@kepler.gl/actions';
import {LayerClasses} from '@kepler.gl/layers';
import {processCsvData} from '@kepler.gl/processors';
import {enhanceReduxMiddleware, keplerGlReducer} from '@kepler.gl/reducers';
import {KeplerGlSchema} from '@kepler.gl/schemas';

function saveWidgetConfig() {
  const dataId = 'cities';
  const columns = {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}};
  const point = new LayerClasses.point({id: 'locations', dataId, columns});
  const donut = new LayerClasses.donut({id: 'totals', dataId, columns});
  donut.updateLayerVisConfig({composition: {categories: [{field: 'value'}]}});
  return KeplerGlSchema.getConfigToSave({
    mapState: {latitude: 0, longitude: 0, zoom: 4},
    visState: {layers: [point, donut], layerOrder: [point.id, donut.id]}
  });
}

async function loadExportedLayers([storeSetup, bootstrap]) {
  const context = createContext({
    Redux,
    KeplerGl: {
      ActionTypes, addDataToMap, enhanceReduxMiddleware, keplerGlReducer, processCsvData, unwrap
    },
    window: {setTimeout: callback => callback()}
  });
  const store = runInContext(storeSetup + '\nstore', context);
  store.dispatch(registerEntry({id: 'map'}));
  const loaded = new Promise(resolve => {
    const unsubscribe = store.subscribe(() => {
      const {datasets, layers, filters} = store.getState().keplerGl.map.visState;
      const [table] = Object.values(datasets);
      if (table) {
        unsubscribe();
        resolve({layers, filters, table});
      }
    });
  });
  runInContext(bootstrap, context);
  const {layers, filters, table} = await loaded;
  // A fit-to-data action can follow the action that makes the dataset available.
  await new Promise(resolve => setImmediate(resolve));
  const {latitude, longitude, zoom} = store.getState().keplerGl.map.mapState;
  const donut = layers.find(layer => layer.type === 'donut');
  const columnValue = column =>
    column && typeof column === 'object' ? column.value ?? null : column ?? null;
  return {
    viewport: {latitude, longitude, zoom},
    fields: table.fields.map(({name, type}) => [name, type]),
    rows: table.dataContainer.flattenData(),
    layers: Object.fromEntries(layers.map(layer => [layer.id, layer.type])),
    pointSizeFields: layers.filter(layer => layer.type === 'point')
      .map(layer => layer.config.sizeField?.name),
    pointRadii: Object.fromEntries(
      layers.filter(layer => layer.type === 'point')
        .map(layer => [layer.id, layer.config.visConfig.radius])
    ),
    filters: filters.map(({id, type, dataId, name, value, animationWindow}) => ({
      id, type, dataId, name, value, animationWindow
    })),
    geometryColumns: Object.fromEntries(
      layers.map(layer => [layer.id, columnValue(layer.config.columns?.geojson)])
    ),
    categories: donut?.config.visConfig.composition.categories.map(category => category.field)
  };
}

async function main() {
  const result = process.argv[2] === 'save'
    ? saveWidgetConfig()
    : await loadExportedLayers(JSON.parse(readFileSync(0, 'utf8')));
  process.stdout.write(JSON.stringify(result));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
