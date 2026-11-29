// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  getGeoJsonFromLoaderResult,
  isFeature,
  isFeatureCollection,
  isGeoJson,
  isGeoJsonFeatureArray
} from './file-handler';

// Check the narrowed type at compile time and the predicate at runtime.
function expectGuardAccepts<T>(guard: (input: unknown) => input is T, input: NoInfer<T>) {
  expect(guard(input)).toBe(true);
}

test('loader results and type guards accept features with null geometry', () => {
  const feature = {
    type: 'Feature',
    geometry: null,
    properties: {}
  } satisfies ReturnType<typeof getGeoJsonFromLoaderResult>;
  const collection = {
    type: 'FeatureCollection',
    features: [feature]
  } satisfies ReturnType<typeof getGeoJsonFromLoaderResult>;

  expectGuardAccepts(isFeature, feature);
  expectGuardAccepts(isFeatureCollection, collection);
  expectGuardAccepts(isGeoJsonFeatureArray, collection.features);
  expectGuardAccepts(isGeoJson, feature);
  expectGuardAccepts(isGeoJson, collection);
  expect(getGeoJsonFromLoaderResult(feature)).toBe(feature);
  expect(getGeoJsonFromLoaderResult(collection.features)).toEqual(collection);
});
