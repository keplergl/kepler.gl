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

  it('keeps types chosen by the user when other columns are detected again', () => {
    const typeOverride = {invalidCount: 0};
    const text = {type: 'string', format: '', analyzerType: 'STRING'};
    const data: any = {
      fields: [
        {...text, name: 'zip', typeOverride},
        {...text, name: 'cell', typeOverride},
        {...text, name: 'detectedCell'},
        {name: 'count'}
      ],
      rows: [
        ['01234', '8a2a1072b59ffff', '8a2a1072b59ffff', 1],
        ['02139', '8a2a1072b5affff', '8a2a1072b5affff', 2]
      ]
    };

    expect(validateInputData(data)?.fields.map(({name, type}) => [name, type])).toEqual([
      ['zip', 'string'],
      ['cell', 'string'],
      ['detectedCell', 'h3'],
      ['count', 'integer']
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
