// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import RangeFilterFactory from './range-filter';
import RangeSliderFactory from '../common/range-slider';
import {RangeFilterProps} from './types';

test('numeric filter commits a fractional bound without snapping to the drag step', () => {
  const RangeSlider = RangeSliderFactory(
    () => <></>,
    () => <></>
  );
  const RangeFilter = RangeFilterFactory(RangeSlider);
  const onChange = jest.fn();
  const filter = {
    domain: [0, 200],
    value: [0, 200],
    step: 1
  } as RangeFilterProps['filter'];
  render(<RangeFilter filter={filter} setFilter={onChange} setFilterPlot={jest.fn()} />);
  const [, upper] = screen.getAllByRole('spinbutton');
  fireEvent.change(upper, {target: {value: '100.51'}});
  fireEvent.blur(upper);
  expect(onChange).toHaveBeenLastCalledWith([0, 100.51]);
});
