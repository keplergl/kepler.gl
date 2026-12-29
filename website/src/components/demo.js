// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {Provider} from 'react-redux';
import store from '../reducers';
import DemoApp from '../../../examples/demo-app/src/app';

// Loaded on demand by routes.js. The store pulls in kepler.gl, so it stays with the demo.
export default function Demo() {
  return (
    <Provider store={store}>
      <DemoApp />
    </Provider>
  );
}
