// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';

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

describe('validateInputData with one invalid field', () => {
  const geometry = {name: 'geometry', type: 'geoarrow', format: '', analyzerType: 'GEOMETRY'};
  const zip = {name: 'zip', type: 'string', format: '', analyzerType: 'STRING'};
  const time = {
    name: 'time',
    type: 'timestamp',
    format: 'YYYY-M-D H:m:s',
    analyzerType: 'DATETIME'
  };
  const zips = ['02134', '10001'];

  it('re-types only the failing column of a row dataset', () => {
    const geojson = {name: '_geojson', type: 'geojson', format: '', analyzerType: 'GEOMETRY'};
    const data: any = {
      // the unnamed field follows the failing one
      fields: [time, geojson, zip, {...zip, name: ''}],
      rows: zips.map(code => [
        'not a date',
        {type: 'Feature', geometry: {type: 'Point', coordinates: [1, 2]}, properties: {}},
        code,
        code
      ])
    };

    expect(validateInputData(data)?.fields).toEqual([
      {name: 'time', type: 'string', format: '', analyzerType: 'STRING'},
      geojson,
      zip,
      {...zip, name: 'column_3'}
    ]);
  });

  it.each([
    [
      'an all-null timestamp',
      arrow.vectorFromArray([null, null], new arrow.TimestampMillisecond())
    ],
    ['a time of day', arrow.vectorFromArray([1000, 2000], new arrow.TimeMillisecond())]
  ])('keeps the geometry and text types of an Arrow dataset with %s column', (_, times) => {
    const data: any = {
      fields: [time, geometry, zip],
      rows: [],
      cols: [
        times,
        arrow.vectorFromArray([new Uint8Array([1]), new Uint8Array([2])], new arrow.Binary()),
        arrow.vectorFromArray(zips, new arrow.Utf8())
      ]
    };

    const fields = validateInputData(data)?.fields;
    expect(fields?.[0].type).not.toBe('timestamp');
    expect(fields?.slice(1)).toEqual([geometry, zip]);
  });
});
