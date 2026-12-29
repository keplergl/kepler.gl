// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {validateInputData} from './dataset-utils';

// Bundlers such as Vite replace Node's built-in modules with an empty module in the browser
jest.mock('assert', () => ({}));

describe('validateInputData without Node built-ins', () => {
  it('adds missing field names and types', () => {
    const data: any = {
      fields: [{name: '', type: 'integer', format: ''}, {name: 'city'}],
      rows: [
        [0, 'Lviv'],
        [1, 'Kyiv']
      ]
    };

    expect(validateInputData(data)?.fields).toEqual([
      expect.objectContaining({name: 'column_0', type: 'integer', analyzerType: 'INT'}),
      expect.objectContaining({name: 'city', type: 'string', analyzerType: 'STRING'})
    ]);
  });

  it.each([
    ['data', null],
    ['fields', {rows: []}],
    ['rows and cols', {fields: []}]
  ])('returns null when %s is missing', (_, data: any) => {
    expect(validateInputData(data)).toBeNull();
  });
});
