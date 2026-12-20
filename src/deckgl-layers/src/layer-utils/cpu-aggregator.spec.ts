// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {SCALE_TYPES} from '@kepler.gl/constants';
import CPUAggregator from './cpu-aggregator';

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
