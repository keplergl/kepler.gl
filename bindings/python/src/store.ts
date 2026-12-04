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

export const KEPLER_ID = 'jupyter_kepler';

const customizedKeplerGlReducer: Reducer<Record<string, KeplerGlState>> =
  keplerGlReducer.initialState({
    uiState: {
      currentModal: null,
      activeSidePanel: null
    }
  });

const reducers = combineReducers({
  keplerGl: customizedKeplerGlReducer
});

export function createStore() {
  const middlewares = enhanceReduxMiddleware([]);
  const enhancers = [applyMiddleware(...middlewares)];

  return createReduxStore(reducers, {}, compose(...enhancers) as StoreEnhancer);
}
