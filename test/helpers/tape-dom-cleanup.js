// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Tape has no afterEach, so React Testing Library's auto-cleanup never runs and
// components a test leaves mounted stay in document.body. Every later query then
// scans that leftover DOM, which made the browser suite several times slower.
// Unmount everything after each top-level test, as Jest does between tests.

import test from 'tape';
import {cleanup} from '@testing-library/react';
import {unmountAll} from './enzyme-adapter';

function cleanupDom() {
  cleanup();
  unmountAll();
}

// Top-level tests are announced through the harness results; subtests are not,
// so they keep sharing their parent's DOM until the parent ends.
test.getHarness()._results.on('_push', t => t.teardown(cleanupDom));
