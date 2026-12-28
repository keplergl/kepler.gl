// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DatasetType, RemoteTileFormat} from '@kepler.gl/constants';
import VectorTileLayer from './vector-tile-layer';

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

it('creates a tile source when the metadata URL returns a web page', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: async () => '<!doctype html><html></html>'
  });
  const layer = new VectorTileLayer({id: 'roads-layer', dataId: 'roads'});
  const tilesetDataUrl = 'https://example.com/roads/{z}/{x}/{y}.pbf';
  const dataset = {
    id: 'roads',
    type: DatasetType.VECTOR_TILE,
    fields: [],
    dataContainer: {numRows: () => 0},
    gpuFilter: {filterValueUpdateTriggers: {}, filterValueAccessor: () => () => []},
    metadata: {
      remoteTileFormat: RemoteTileFormat.MVT,
      tilesetDataUrl,
      tilesetMetadataUrl: 'https://example.com/roads/metadata.json'
    }
  };
  const data = layer.formatLayerData({roads: dataset} as any, undefined, {} as any);
  expect(data).toMatchObject({tilesetDataUrl, tileSource: expect.anything()});
  // Jest fails the test if the metadata request rejects without a handler.
  await new Promise(resolve => setTimeout(resolve));
  expect(global.fetch).toHaveBeenCalledWith(dataset.metadata.tilesetMetadataUrl);
});
