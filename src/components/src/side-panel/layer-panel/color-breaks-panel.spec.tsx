// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {DEFAULT_COLOR_UI, SCALE_TYPES} from '@kepler.gl/constants';
import {ColorRange, Field} from '@kepler.gl/types';
import {colorMapToColorBreaks, colorMapToCategoricalColorBreaks} from '@kepler.gl/utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import ColorBreaksPanelFactory from './color-breaks-panel';
import CustomPaletteFactory from './custom-palette';

const ColorBreaksPanel = ColorBreaksPanelFactory(CustomPaletteFactory(), () => null);
const colors = ['#AA0000', '#00AA00'];
const categoricalRange: ColorRange = {
  name: 'Named categories',
  type: SCALE_TYPES.customOrdinal,
  colors,
  colorMap: [
    [['a', 'c'], colors[0]],
    ['b', colors[1]]
  ]
};
const numericRange: ColorRange = {
  name: 'Named thresholds',
  type: SCALE_TYPES.custom,
  colors,
  colorMap: [
    [5, colors[0]],
    [null, colors[1]]
  ]
};

test.each([
  {
    range: categoricalRange,
    colorBreaks: colorMapToCategoricalColorBreaks(categoricalRange.colorMap),
    label: '2 selected'
  },
  {range: numericRange, colorBreaks: colorMapToColorBreaks(numericRange.colorMap), label: 'Less'}
])('shows and reopens $range.name without histogram bins', ({range, colorBreaks, label}) => {
  const setColorUI = jest.fn();
  const props = {
    range,
    colorBreaks,
    dataset: undefined,
    colorField: {name: 'value', type: 'string'} as Field,
    isCustomBreaks: true,
    allBins: [],
    filteredBins: [],
    isFiltered: false,
    histogramDomain: [],
    ordinalDomain: ['a', 'b', 'c'],
    colorUIConfig: DEFAULT_COLOR_UI,
    setColorUI,
    onScaleChange: jest.fn(),
    onApply: jest.fn(),
    onCancel: jest.fn()
  };
  renderWithTheme(
    <IntlWrapper>
      <ColorBreaksPanel {...props} />
    </IntlWrapper>
  );
  expect(screen.getByText(label)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: 'Edit'}));
  expect(setColorUI).toHaveBeenCalledWith({
    colorRangeConfig: {customBreaks: true},
    customPalette: range
  });
});
