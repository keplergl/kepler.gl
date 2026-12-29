// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {ANIMATION_WINDOW} from '@kepler.gl/constants';
import type {RangeFilter} from '@kepler.gl/types';
import {getDefaultFilter, nextDown} from '@kepler.gl/utils';
import FilterAnimationControllerFactory from '../../filter-animation-controller';
import AnimationControllerFactory from './animation-controller';

const AnimationController = AnimationControllerFactory();
const FilterAnimationController = FilterAnimationControllerFactory(AnimationController);

test('the render prop uses the same updater as animation playback', () => {
  const updateAnimation = jest.fn();
  const setTimelineValue = jest.fn();
  render(
    <AnimationController<number>
      domain={[0, 100]}
      value={0}
      updateAnimation={updateAnimation}
      setTimelineValue={setTimelineValue}
    >
      {(_playing, _start, _pause, _reset, _timeline, setValue) => (
        <button onClick={() => setValue(25)}>Seek</button>
      )}
    </AnimationController>
  );

  fireEvent.click(screen.getByRole('button', {name: 'Seek'}));
  expect(updateAnimation).toHaveBeenCalledWith(25);
  expect(setTimelineValue).not.toHaveBeenCalled();
});

test('the render prop falls back to the timeline setter when no updater is supplied', () => {
  const setTimelineValue = jest.fn();
  render(
    <AnimationController<number> domain={[0, 100]} value={0} setTimelineValue={setTimelineValue}>
      {(_playing, _start, _pause, _reset, _timeline, setValue) => (
        <button onClick={() => setValue(25)}>Seek</button>
      )}
    </AnimationController>
  );

  fireEvent.click(screen.getByRole('button', {name: 'Seek'}));
  expect(setTimelineValue).toHaveBeenCalledWith(25);
});

test.each([
  {window: ANIMATION_WINDOW.free, input: [20, 40], expected: [20, 40]},
  {window: ANIMATION_WINDOW.interval, input: [20, 2], expected: [20, nextDown(30)]}
])('the $window filter render prop updates the addressed filter', ({window, input, expected}) => {
  const setFilterAnimationTime = jest.fn();
  const filter: RangeFilter = {
    ...getDefaultFilter({dataId: 'points', id: 'numeric-filter'}),
    type: 'range',
    fieldType: 'integer',
    domain: [0, 100],
    step: 1,
    fixedDomain: true,
    typeOptions: ['range'],
    value: [0, 10] as [number, number],
    animationWindow: window,
    plotType: {numericInterval: 10}
  };

  render(
    <FilterAnimationController
      filter={filter}
      filterIdx={3}
      setFilterAnimationTime={setFilterAnimationTime}
    >
      {(_playing, _start, _pause, _reset, _timeline, setValue) => (
        <button onClick={() => setValue(input)}>Seek filter</button>
      )}
    </FilterAnimationController>
  );

  fireEvent.click(screen.getByRole('button', {name: 'Seek filter'}));
  expect(setFilterAnimationTime).toHaveBeenCalledWith(3, 'value', expected);
});
