// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {SCALE_TYPES} from '@kepler.gl/constants';
import {getPatternClasses} from './layer-pattern-utils';

const range = {patterns: ['hatch', 'dots']};

test('getPatternClasses splits a numeric domain into pattern ranges', () => {
  expect(getPatternClasses(SCALE_TYPES.quantize, [0, 10], range)).toEqual([
    {pattern: 'hatch', extent: [0, 5]},
    {pattern: 'dots', extent: [5, 10]}
  ]);
  expect(getPatternClasses(SCALE_TYPES.quantile, [1, 2, 3, 4, null, 5], range)).toEqual([
    {pattern: 'hatch', extent: [1, 3]},
    {pattern: 'dots', extent: [3, 5]}
  ]);
});

test('getPatternClasses handles a quantile domain with more values than a call takes', () => {
  // A quantile domain is the sorted column, one entry per row.
  const domain = Array.from({length: 200000}, (_, index) => index);
  expect(getPatternClasses(SCALE_TYPES.quantile, domain, range)).toEqual([
    {pattern: 'hatch', extent: [0, 99999.5]},
    {pattern: 'dots', extent: [99999.5, 199999]}
  ]);
});
