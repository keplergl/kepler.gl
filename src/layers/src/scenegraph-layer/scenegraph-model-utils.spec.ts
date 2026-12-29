// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DEFAULT_SCENEGRAPH_MODEL, SCENEGRAPH_LAYER_MODELS} from '@kepler.gl/constants';
import type {ScenegraphModelMapEntry} from '@kepler.gl/types';
import {getScenegraphValueModels, groupByScenegraphModel} from './scenegraph-model-utils';

const TREE_URL = 'https://example.com/tree.glb';
const galleryUrl = (id: string) => SCENEGRAPH_LAYER_MODELS.find(model => model.id === id)?.url;

function resolve(values: unknown[], modelMap: ScenegraphModelMapEntry[] = [], limit?: number) {
  const counts = new Map<unknown, number>();
  values.forEach(value => counts.set(value, (counts.get(value) ?? 0) + 1));
  const result = getScenegraphValueModels(counts, modelMap, DEFAULT_SCENEGRAPH_MODEL, limit);
  const modelOf = (value: unknown) => {
    const key = result.modelByValue.get(value);
    return key === undefined ? null : result.models.get(key);
  };
  return {...result, modelOf, result};
}

test('values can name a gallery model or a web URL', () => {
  const {modelOf, models} = resolve(['car', ' Airliner ', 'boeing777', TREE_URL]);
  expect(modelOf('car')?.url).toBe(galleryUrl('car'));
  expect(modelOf(' Airliner ')?.url).toBe(galleryUrl('boeing777'));
  expect(modelOf(TREE_URL)).toMatchObject({url: TREE_URL, scale: 1, angles: [0, 0, 0]});
  // The id and the label of one model share its instances.
  expect(models.size).toBe(3);
});

test.each([null, undefined, '', 'unknown', 'custom', 7, true, 'tree.glb', 'javascript:alert(1)'])(
  '%p uses the model of the layer',
  value => {
    const {modelOf, models, usesBaseModel} = resolve([value]);
    expect(modelOf(value)).toBeNull();
    expect(models.size).toBe(0);
    expect(usesBaseModel).toBe(true);
  }
);

test('assignments win over the model a value names', () => {
  const {modelOf, usesBaseModel} = resolve(
    ['car', 3, BigInt(4), 'tree', 'no url'],
    [
      {values: ['car', 3, 4], model: 'truck'},
      {values: ['tree'], model: 'custom', url: TREE_URL, scale: 2.5, angles: [0, 0, 90]},
      {values: ['no url'], model: 'custom'}
    ]
  );
  expect([modelOf('car'), modelOf(3), modelOf(BigInt(4))].map(model => model?.url)).toEqual(
    Array(3).fill(galleryUrl('truck'))
  );
  expect(modelOf('tree')).toMatchObject({url: TREE_URL, scale: 2.5, angles: [0, 0, 90]});
  // A custom model has nothing to load until its URL is set.
  expect(modelOf('no url')).toBeNull();
  expect(usesBaseModel).toBe(true);
});

test('one file at two sizes is two models', () => {
  const {models} = resolve(
    ['small', 'large'],
    [
      {values: ['small'], model: 'car'},
      {values: ['large'], model: 'car', scale: 3}
    ]
  );
  expect(Array.from(models.values(), ({scale}) => scale)).toEqual([1, 3]);
});

test('the most used models are kept past the limit', () => {
  const {modelOf, modelCount, usesBaseModel} = resolve(
    ['car', 'truck', 'truck', 'bicycle', 'bicycle'],
    [],
    2
  );
  expect(modelCount).toBe(3);
  expect(modelOf('truck')).not.toBeNull();
  expect(modelOf('bicycle')).not.toBeNull();
  expect(modelOf('car')).toBeNull();
  expect(usesBaseModel).toBe(true);
});

test('groups keep every row once and keep models without rows', () => {
  const {result} = resolve(['car', 'truck', 'other']);
  const groups = groupByScenegraphModel(['car', 'other', 'car'], value => value, result);
  expect(groups.map(({key, data}) => [key && result.models.get(key)?.id, data])).toEqual([
    [null, ['other']],
    ['car', ['car', 'car']],
    ['truck', []]
  ]);
});
