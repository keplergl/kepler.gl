// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  legacy_createStore as createReduxStore,
  combineReducers,
  applyMiddleware,
  compose,
  type Reducer,
  type StoreEnhancer
} from 'redux';
import {keplerGlReducer, enhanceReduxMiddleware, type KeplerGlState} from '@kepler.gl/reducers';
import {
  CLEAR_CONFIG_SECTIONS,
  FINISH_CONFIG_MERGE,
  clearConfigSectionsUpdater,
  finishConfigMergeUpdater
} from './utils/assign-config';

export const KEPLER_ID = 'jupyter_kepler';

const customizedKeplerGlReducer: Reducer<Record<string, KeplerGlState>> = keplerGlReducer
  .initialState({
    uiState: {
      currentModal: null,
      activeSidePanel: null
    }
  })
  .plugin({
    [CLEAR_CONFIG_SECTIONS]: clearConfigSectionsUpdater,
    [FINISH_CONFIG_MERGE]: finishConfigMergeUpdater
  });

const reducers = combineReducers({
  keplerGl: customizedKeplerGlReducer
});

export function createStore() {
  const middlewares = enhanceReduxMiddleware([]);
  const enhancers = [applyMiddleware(...middlewares)];

  return createReduxStore(reducers, {}, compose(...enhancers) as StoreEnhancer);
}
