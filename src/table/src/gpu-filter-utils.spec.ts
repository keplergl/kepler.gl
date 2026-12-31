// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {FILTER_TYPES, MAX_GPU_FILTERS} from '@kepler.gl/constants';
import {Filter} from '@kepler.gl/types';
import {getDefaultFilter} from '@kepler.gl/utils';
import {
  assignGpuChannel,
  assignGpuChannels,
  getGpuFilterProps,
  resetFilterGpuMode
} from './gpu-filter-utils';

test('preserves custom filter metadata while widening the GPU mode and channel fields', () => {
  const filters = Array.from({length: MAX_GPU_FILTERS + 1}, (_, index) => ({
    ...getDefaultFilter({id: String(index), dataId: 'points'}),
    gpu: true as const,
    sourceId: `source-${index}`
  }));
  const assigned = assignGpuChannels(filters);
  const reset = resetFilterGpuMode(filters);
  const last = assignGpuChannel(filters[MAX_GPU_FILTERS], assigned);

  expect(assigned.map(filter => filter.sourceId)).toEqual(filters.map(filter => filter.sourceId));
  expect(reset.map(filter => filter.sourceId)).toEqual(filters.map(filter => filter.sourceId));
  expect(last.sourceId).toBe(filters[MAX_GPU_FILTERS].sourceId);
  expect(last.gpu === false).toBe(true);
  expect(assigned[MAX_GPU_FILTERS].gpu === false).toBe(true);
  expect(reset[MAX_GPU_FILTERS].gpu === false).toBe(true);
  expect(assigned.slice(0, MAX_GPU_FILTERS).map(filter => filter.gpuChannel)).toEqual(
    Array.from({length: MAX_GPU_FILTERS}, (_, index) => [index])
  );
  expect(filters.every(filter => filter.gpu && !filter.gpuChannel)).toBe(true);
});

test('returns complete filters for untyped input', () => {
  // The Filter annotations are checked by tsc: `any` input must not drop required fields.
  const untyped: any[] = [{...getDefaultFilter({id: 'a', dataId: 'points'}), gpu: true}];
  const assigned: Filter[] = assignGpuChannels(untyped);
  const single: Filter = assignGpuChannel(untyped[0], []);
  const reset: Filter[] = resetFilterGpuMode(untyped);

  expect(assigned[0]).toMatchObject({id: 'a', dataId: ['points'], gpu: true, gpuChannel: [0]});
  expect(single).toEqual(assigned[0]);
  expect(reset).toEqual(untyped);
});

describe('filter values of a parsed time column', () => {
  const start = Date.UTC(2024, 0, 1);
  const mappedValue = [start, start + 1000, null];
  const createAccessor = (valueAccessor: jest.Mock) => {
    const filter = {
      ...getDefaultFilter({id: 'time', dataId: 'points'}),
      type: FILTER_TYPES.timeRange,
      name: ['time'],
      fieldIdx: [0],
      gpu: true,
      gpuChannel: [0],
      domain: [start, start + 5000],
      value: [start, start + 5000]
    } as Filter;
    const fields = [{name: 'time', valueAccessor, filterProps: {mappedValue}}] as any;
    return getGpuFilterProps([filter], 'points', fields).filterValueAccessor({} as any);
  };

  test('do not read the raw value of each row', () => {
    const valueAccessor = jest.fn();
    const getValue = createAccessor(valueAccessor)();

    expect([0, 1, 2].map(index => getValue({index})[0])).toEqual([
      0,
      1000,
      Number.MIN_SAFE_INTEGER
    ]);
    expect(valueAccessor).not.toHaveBeenCalled();
  });

  test('come from the accessor of the caller when there is one', () => {
    const getValue = createAccessor(jest.fn())(
      d => d.index,
      (_dc, d) => () => d.times
    );

    expect(getValue({index: 0, times: [start + 10, start + 20]})).toEqual([
      [10, 0, 0, 0],
      [20, 0, 0, 0]
    ]);
  });
});
