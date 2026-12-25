/** @jest-environment node */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {fetchGltf} from '@kepler.gl/layers';

const JSON_MODEL = {asset: {version: '2.0'}, scenes: [{nodes: []}], scene: 0};
const MODEL_URL = 'https://models.storage.googleapis.com/examples/empty.gltf';
const CORS_SAFE_URL =
  'https://storage.googleapis.com/storage/v1/b/models/o/examples%2Fempty.gltf?alt=media';

afterEach(() => jest.restoreAllMocks());

test('loads and decodes a scenegraph through the public loader without a layer instance', async () => {
  const fetchModel = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(JSON_MODEL), {status: 200}));

  await expect(fetchGltf(MODEL_URL, {propName: 'scenegraph'})).resolves.toMatchObject({
    scenes: [{nodes: []}]
  });
  expect(fetchModel.mock.calls[0][0]).toBe(CORS_SAFE_URL);
});

test('returns JSON resources through the same CORS-safe URL', async () => {
  const fetchResource = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(JSON_MODEL), {status: 200}));

  await expect(fetchGltf(MODEL_URL)).resolves.toEqual(JSON_MODEL);
  expect(fetchResource).toHaveBeenCalledWith(CORS_SAFE_URL);
});
