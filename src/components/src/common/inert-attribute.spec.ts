// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {getInertAttribute} from './inert-attribute';

afterEach(() => jest.restoreAllMocks());

test.each([
  {version: '18.2.0', expected: ''},
  {version: '19.0.0', expected: true}
])('sets and removes the native inert attribute for React $version', ({version, expected}) => {
  jest.replaceProperty(React, 'version', version);
  expect(getInertAttribute(true)).toBe(expected);
  expect(getInertAttribute(false)).toBeUndefined();
});
