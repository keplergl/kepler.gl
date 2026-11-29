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
  const feature = {type: 'Feature', geometry: null, properties: null} as const;
  const collection = {type: 'FeatureCollection' as const, features: [feature]};
  const expected: ReturnType<typeof getGeoJsonFromLoaderResult>[] = [feature, collection];
  expect([getGeoJsonFromLoaderResult(feature), getGeoJsonFromLoaderResult([feature])]).toEqual(
    expected
  );
  expect(isFeature({type: 'Feature', geometry: null, title: 'Map search'})).toBe(false);

  expectGuardAccepts(isFeature, feature);
  expectGuardAccepts(isFeatureCollection, collection);
  expectGuardAccepts(isGeoJsonFeatureArray, collection.features);
  expectGuardAccepts(isGeoJson, feature);
  expectGuardAccepts(isGeoJson, collection);
});
