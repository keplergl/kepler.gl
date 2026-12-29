// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {applyMiddleware, createStore, Store} from 'redux';

import {addDataToMap, replaceDataInMap, toggleSplitMap, updateVisData} from '@kepler.gl/actions';
import {GEOCODER_DATASET_NAME, GEOCODER_LAYER_ID} from '@kepler.gl/constants';
import {processCsvData} from '@kepler.gl/processors';
import KeplerGlSchema, {VisState} from '@kepler.gl/schemas';
import {taskMiddleware} from '@kepler.gl/tasks';

import {coreReducerFactory} from './core';

type State = {visState: VisState};

const parseCsv = (csv: string) => processCsvData(csv) as any;
const cities = (label: string) => ({
  info: {id: label.toLowerCase(), label},
  data: parseCsv('lat,lng,name\n48.8,2.3,Paris\n50.4,30.5,Kyiv')
});

/** Lets the tasks that create the tables and merge the layers finish. */
const settle = async (store: Store<State>, done: (state: VisState) => boolean) => {
  for (let i = 0; i < 100 && !done(store.getState().visState); i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  expect(done(store.getState().visState)).toBe(true);
};
const hasPin = ({layers}: VisState) => layers.some(({id}) => id === GEOCODER_LAYER_ID);

/** A split map with one point layer and the pin of a geocoder search, added as the panel does. */
const createMapWithPin = async () => {
  const store: Store<State> = createStore(
    coreReducerFactory() as any,
    applyMiddleware(taskMiddleware as any)
  ) as any;
  store.dispatch(
    addDataToMap({
      datasets: [cities('Cities')],
      config: {
        version: 'v1',
        config: {
          visState: {
            layers: [
              {
                id: 'cities-layer',
                type: 'point',
                config: {dataId: 'cities', label: 'Cities', columns: {lat: 'lat', lng: 'lng'}}
              }
            ]
          }
        }
      } as any
    })
  );
  await settle(store, ({layers}) => layers.length === 1);
  store.dispatch(toggleSplitMap(0));
  store.dispatch(
    updateVisData(
      [
        {
          data: parseCsv('lt,ln,icon,text\n52.5,13.4,place,Berlin'),
          info: {hidden: true, id: GEOCODER_DATASET_NAME, label: GEOCODER_DATASET_NAME} as any
        }
      ],
      {keepExistingConfig: true},
      {
        visState: {
          layers: [
            {
              id: GEOCODER_LAYER_ID,
              type: 'icon',
              config: {
                label: 'Geocoder Layer',
                dataId: GEOCODER_DATASET_NAME,
                columns: {lat: 'lt', lng: 'ln', icon: 'icon', label: 'text'},
                isVisible: true,
                hidden: true
              }
            }
          ],
          layerOrder: [GEOCODER_LAYER_ID]
        }
      } as any
    )
  );
  await settle(store, hasPin);
  return store;
};

describe('geocoder pin', () => {
  it('is left out of a saved map', async () => {
    const store = await createMapWithPin();
    const {splitMaps, layerOrder, interactionConfig} = store.getState().visState;
    // the pin is in each of the places that are saved
    expect(layerOrder).toContain(GEOCODER_LAYER_ID);
    expect(splitMaps[1].layers).toHaveProperty(GEOCODER_LAYER_ID);
    expect(interactionConfig.tooltip.config.fieldsToShow).toHaveProperty(GEOCODER_DATASET_NAME);

    const saved = KeplerGlSchema.save(store.getState());

    expect(saved.datasets.map(({data}) => data.id)).toEqual(['cities']);
    const visState = saved.config.config.visState;
    expect(visState?.layers?.map(({id}) => id)).toEqual(['cities-layer']);
    expect(visState?.layerOrder).toEqual(['cities-layer']);
    expect(visState?.splitMaps?.map(({layers}) => Object.keys(layers))).toEqual([
      ['cities-layer'],
      // splitting the map leaves the second one empty
      []
    ]);
    expect(Object.keys(visState?.interactionConfig?.tooltip?.fieldsToShow ?? {})).toEqual([
      'cities'
    ]);
    expect(JSON.stringify(saved)).not.toMatch(/geocoder_|Berlin/);
  });

  // Replacing a dataset serializes the open map to bring its layers back in the same order.
  it('stays above the layers of a replaced dataset', async () => {
    const store = await createMapWithPin();
    expect(store.getState().visState.layerOrder).toEqual([GEOCODER_LAYER_ID, 'cities-layer']);

    store.dispatch(replaceDataInMap({datasetToReplaceId: 'cities', datasetToUse: cities('Towns')}));
    await settle(store, ({layers}) => layers.some(({config}) => config.dataId === 'towns'));

    expect(store.getState().visState.layerOrder).toEqual([GEOCODER_LAYER_ID, 'cities-layer']);
  });
});
