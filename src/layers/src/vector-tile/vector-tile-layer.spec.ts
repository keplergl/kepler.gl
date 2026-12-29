// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DatasetType, RemoteTileFormat} from '@kepler.gl/constants';
import VectorTileLayer from './vector-tile-layer';

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

// A `roads` layer with one point in the middle of the tile, named "Main".
const TILE = new Uint8Array([
  ...[0x1a, 41, 0x0a, 5, ...Buffer.from('roads')],
  ...[0x12, 13, 0x12, 2, 0, 0, 0x18, 1, 0x22, 5, 9, 0x80, 0x20, 0x80, 0x20],
  ...[0x1a, 4, ...Buffer.from('name'), 0x22, 6, 0x0a, 4, ...Buffer.from('Main')],
  ...[0x28, 0x80, 0x20, 0x78, 2]
]);

it('loads tiles when the metadata URL returns a web page', async () => {
  const tilesetDataUrl = 'https://example.com/roads/{z}/{x}/{y}.pbf';
  const tilesetMetadataUrl = 'https://example.com/roads/metadata.json';
  global.fetch = jest.fn(async url =>
    url === tilesetMetadataUrl
      ? {ok: true, text: async () => '<!doctype html><html></html>'}
      : {ok: true, arrayBuffer: async () => TILE.buffer}
  ) as any;
  const layer = new VectorTileLayer({id: 'roads-layer', dataId: 'roads'});
  const dataset = {
    id: 'roads',
    type: DatasetType.VECTOR_TILE,
    fields: [],
    dataContainer: {numRows: () => 0},
    gpuFilter: {filterValueUpdateTriggers: {}, filterValueAccessor: () => () => []},
    metadata: {remoteTileFormat: RemoteTileFormat.MVT, tilesetDataUrl, tilesetMetadataUrl}
  };
  const {tileSource} = layer.formatLayerData({roads: dataset} as any, undefined, {} as any);
  // Jest fails the test if the metadata request rejects without a handler.
  await new Promise(resolve => setTimeout(resolve));
  expect(global.fetch).toHaveBeenCalledWith(tilesetMetadataUrl);

  const tile = await tileSource?.getTileData({index: {x: 0, y: 0, z: 0}} as any);
  expect(jest.mocked(global.fetch).mock.calls[1][0]).toBe('https://example.com/roads/0/0/0.pbf');
  expect(tile.features).toMatchObject([
    {geometry: {type: 'Point', coordinates: [0, 0]}, properties: {name: 'Main'}}
  ]);
});
