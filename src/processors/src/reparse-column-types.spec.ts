/**
 * Reading files needs Response and Blob streams, which jsdom does not provide.
 * @jest-environment node
 */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {processFileData, readFileInBatches, reparseWithColumnTypes} from './file-handler';

describe('reparseWithColumnTypes', () => {
  async function stage(file: File) {
    let content: any;
    for await (const batch of await readFileInBatches({file})) content = batch;
    const [item] = await processFileData({
      content: {...content, sourceFile: {file}},
      fileCache: []
    });
    return item;
  }

  test('recovers original values by parsing the file again', async () => {
    const item = await stage(new File(['zip,n\n01234,1\n02139,2\n'], 'codes.csv'));
    expect(item.data.rows).toEqual([
      [1234, 1],
      [2139, 2]
    ]);
    expect(item.columnTypes).toMatchObject({
      detected: {zip: 'integer', n: 'integer'},
      samples: {zip: ['01234', '02139'], n: ['1', '2']}
    });

    const changed = await reparseWithColumnTypes({item, fieldTypes: {zip: 'string'}});
    expect(changed.data.rows).toEqual([
      ['01234', 1],
      ['02139', 2]
    ]);
    expect(changed.info).toEqual(item.info);
    expect(changed.columnTypes).toEqual(item.columnTypes);

    const reset = await reparseWithColumnTypes({item: changed, fieldTypes: {}});
    expect(reset.data.rows).toEqual(item.data.rows);
  });

  test('parses GeoJSON files again', async () => {
    const collection = {
      type: 'FeatureCollection',
      features: [1, 2].map(code => ({
        type: 'Feature',
        geometry: {type: 'Point', coordinates: [code, 2]},
        properties: {code}
      }))
    };
    const item = await stage(new File([JSON.stringify(collection)], 'points.geojson'));
    expect(item.columnTypes?.samples).toEqual({code: ['1', '2']});
    const {data} = await reparseWithColumnTypes({item, fieldTypes: {code: 'string'}});
    expect(data.rows.map(row => row[1])).toEqual(['1', '2']);
  });

  test('reads columns named after built-in object members', async () => {
    const item = await stage(
      new File(['constructor,toString,__proto__\n007,1,\n008,2,\n'], 'names.csv')
    );
    const {detected, samples} = item.columnTypes!;
    expect(detected.constructor).toBe('integer');
    expect(samples.constructor).toEqual(['007', '008']);
    expect(samples.toString).toEqual(['1', '2']);

    const {data} = await reparseWithColumnTypes({item, fieldTypes: {constructor: 'string'} as any});
    expect(data.rows.map(row => row.slice(0, 2))).toEqual([
      ['007', 1],
      ['008', 2]
    ]);
  });

  test.each([undefined, {file: new File([''], 'bad.geojson')}])(
    'explains that GeoJSON is not valid, with and without a kept file',
    async sourceFile => {
      const data = {type: 'FeatureCollection', features: {a: 1}};
      await expect(
        processFileData({
          content: {data, fileName: 'bad.geojson', sourceFile} as any,
          fileCache: []
        })
      ).rejects.toThrow('File is not a valid GeoJSON');
    }
  );

  test('fails when the original file was not kept', async () => {
    await expect(
      reparseWithColumnTypes({item: {data: {}, info: {label: 'a', format: 'row'}}, fieldTypes: {}})
    ).rejects.toThrow('original file');
  });
});
