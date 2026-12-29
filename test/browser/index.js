// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// unmount what each test leaves in document.body; must load before any test
require('../helpers/tape-dom-cleanup');
require('./dom-cleanup-test');

// test reducers (no enzyme dependency, most stable)
require('./reducers');

// test processors
require('./file-handler-test');

// test layers
require('./layer-tests');

// component tests (uses enzyme adapter)
require('./components');
