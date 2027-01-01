// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {SCALE_TYPES} from '@kepler.gl/constants';
import CPUAggregator, {getScaleFunctor, getValueFunc} from './cpu-aggregator';

const colorRange = [
  [10, 30, 50],
  [70, 90, 110],
  [130, 150, 170],
  [190, 210, 230]
];

function setupAggregation() {
  const data = [1, 2, 5, 10, 11, 20, 21, 100, 1000000].map((value, index) => ({
    index,
    points: [{value}]
  }));
  const aggregator = new CPUAggregator();
  const props = {
    gridAggregator: () => ({data}),
    getColorValue: ([{value}]: {value: number}[]) => value,
    getElevationValue: ([{value}]: {value: number}[]) => value,
    colorScaleType: SCALE_TYPES.jenks,
    colorRange: colorRange.slice(0, 3),
    lowerPercentile: 0,
    upperPercentile: 75,
    elevationScaleType: SCALE_TYPES.linear,
    elevationRange: [0, 100],
    onSetColorDomain: jest.fn(),
    onSetElevationDomain: jest.fn()
  };
  aggregator.updateState({oldProps: {}, props, changeFlags: {dataChanged: true}}, {});
  return {aggregator, props};
}

test('calculates CPU Jenks color breaks from the selected percentiles', () => {
  const {props} = setupAggregation();
  expect(props.onSetColorDomain).toHaveBeenLastCalledWith(
    expect.objectContaining({domain: [10, 20]})
  );
  expect(props.onSetElevationDomain).toHaveBeenLastCalledWith(
    expect.objectContaining({domain: [1, 1000000]})
  );
});

test('recalculates CPU Jenks breaks when the number of colors changes', () => {
  const {aggregator, props} = setupAggregation();
  const nextProps = {...props, colorRange};
  aggregator.updateState({oldProps: props, props: nextProps, changeFlags: {}}, {});

  expect(props.onSetColorDomain).toHaveBeenLastCalledWith(
    expect.objectContaining({domain: [5, 10, 20]})
  );
});

/** Cells of a grid layer, each with the values of its points */
function aggregate(cells: number[][], props: Record<string, any> = {}, result?: any) {
  const data = cells.map((values, index) => ({index, points: values.map(value => ({value}))}));
  const aggregator = new CPUAggregator();
  const layerProps = {
    gridAggregator: () => result?.(data) ?? {data},
    getColorValue: null,
    getColorWeight: ({value}: {value: number}) => value,
    colorAggregation: 'SUM',
    getElevationValue: null,
    getElevationWeight: ({value}: {value: number}) => value,
    elevationAggregation: 'MAX',
    colorScaleType: SCALE_TYPES.quantize,
    colorRange: ['low', 'high'],
    lowerPercentile: 0,
    upperPercentile: 100,
    elevationScaleType: SCALE_TYPES.linear,
    elevationRange: [0, 100],
    elevationLowerPercentile: 0,
    elevationUpperPercentile: 100,
    ...props
  };
  aggregator.updateState({oldProps: {}, props: layerProps, changeFlags: {dataChanged: true}}, {});
  return {
    aggregator,
    props: layerProps,
    colors: data.map(aggregator.getAccessor('fillColor', layerProps)),
    elevations: data.map(aggregator.getAccessor('elevation', layerProps))
  };
}

test.each([
  ['SUM', 9],
  ['mean', 3],
  ['MIN', 1],
  ['MAX', 6]
])('aggregates the points of a cell with %s', (aggregation, expected) => {
  const points = [{v: 1}, {v: 2}, {v: 6}];
  expect(getValueFunc(aggregation, p => p.v as number)(points)).toBe(expected);
});

test('falls back to supported options when a name is unknown', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  expect(getValueFunc('MODE', p => p.v as number)([{v: 1}, {v: 2}])).toBe(3);
  expect(getScaleFunctor('nope')).toBe(getScaleFunctor(SCALE_TYPES.quantize));
  expect(warn).toHaveBeenCalledTimes(2);
  warn.mockRestore();
});

test('colors and raises cells by their aggregated weights', () => {
  const {colors, elevations} = aggregate([[1, 1], [5], [4, 6]]);

  expect(colors).toEqual(['low', 'low', 'high']);
  expect(elevations).toEqual([0, 80, 100]);
});

test('gives each distinct value its own color on an ordinal scale', () => {
  const {colors} = aggregate([[3], [1], [3], [2]], {
    colorScaleType: SCALE_TYPES.ordinal,
    colorRange: ['a', 'b', 'c']
  });
  expect(colors).toEqual(['c', 'a', 'c', 'b']);
});

test('uses the breaks of a custom color map', () => {
  const {colors} = aggregate([[1], [5], [50]], {
    colorScaleType: 'custom',
    colorRange: ['a', 'b', 'c'],
    colorMap: [
      [2, 'a'],
      [10, 'b'],
      [null, 'c']
    ]
  });
  expect(colors).toEqual(['a', 'b', 'c']);
});

test('hides cells outside of the selected percentiles', () => {
  const {colors} = aggregate([[1], [2], [3], [4], [100]], {upperPercentile: 75});
  expect(colors).toEqual(['low', 'low', 'high', 'high', [0, 0, 0, 0]]);
});

test('aggregates only the points that pass the filter', () => {
  const {aggregator, props, elevations} = aggregate(
    [
      [1, 9],
      [2, 4]
    ],
    {_filterData: ({value}: {value: number}) => value < 5}
  );
  expect(elevations).toEqual([0, 100]);

  const picked = aggregator.getPickingInfo({info: {picked: true, index: 0}}, props);
  expect(picked.object).toMatchObject({colorValue: 1, elevationValue: 1, points: [{value: 1}]});
});

test('reports nothing when no cell is picked', () => {
  const {aggregator, props} = aggregate([[1]]);

  expect(aggregator.getPickingInfo({info: {picked: false, index: -1}}, props)).toMatchObject({
    picked: false,
    object: null
  });
  expect(aggregator.getPickingInfo({info: {picked: true, index: 7}}, props).picked).toBe(false);
});

test.each(['hexagons', 'layerData'])('reads cells an aggregator returns as %s', key => {
  const {elevations} = aggregate([[1], [3]], {}, (data: unknown) => ({[key]: data}));
  expect(elevations).toEqual([0, 100]);
});

test('returns no value for an unknown dimension', () => {
  const {aggregator, props} = aggregate([[1]]);
  expect(aggregator.getAccessor('nope', props)({index: 0})).toBeUndefined();
});
