// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {fireEvent, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {DEFAULT_COLOR_RANGE, DEFAULT_COLOR_UI} from '@kepler.gl/constants';
import {LayerClasses} from '@kepler.gl/layers';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import ColorRangeSelectorFactory from './color-range-selector';
import CustomPaletteFactory from './custom-palette';

const ColorRangeSelector = ColorRangeSelectorFactory(CustomPaletteFactory());

const spectrum = [
  '#000064',
  '#0000A5',
  '#0000E6',
  '#0021FF',
  '#0057FF',
  '#008CFF',
  '#00C2FF',
  '#00F8FF',
  '#2EFFD0',
  '#64FF9A',
  '#9AFF78',
  '#D0FF2E',
  '#FFF800',
  '#FFC200',
  '#FF8C00',
  '#FF5700',
  '#FF2100',
  '#E60000',
  '#A50000',
  '#640000'
];

function getSpectrumSwatch(container: HTMLElement) {
  return Array.from(container.querySelectorAll('.color-palette-outer')).find(swatch => {
    const colors = Array.from(swatch.querySelectorAll<HTMLElement>('.color-range-palette__block'));
    return (
      colors.length === 20 &&
      colors[0].style.backgroundColor === 'rgb(0, 0, 100)' &&
      colors[19].style.backgroundColor === 'rgb(100, 0, 0)'
    );
  });
}

test.each([
  {reversed: false, colorBlindSafe: false, expected: spectrum},
  {reversed: true, colorBlindSafe: false, expected: [...spectrum].reverse()},
  {reversed: false, colorBlindSafe: true, expected: null}
])(
  'offers the spectrum in the color picker: reversed=$reversed, colorBlindSafe=$colorBlindSafe',
  ({reversed, colorBlindSafe, expected}) => {
    const onSelectColorRange = jest.fn();
    const {container} = renderWithTheme(
      <ColorRangeSelector
        colorPaletteUI={{
          ...DEFAULT_COLOR_UI,
          colorRangeConfig: {
            ...DEFAULT_COLOR_UI.colorRangeConfig,
            type: 'diverging',
            steps: 20,
            reversed,
            colorBlindSafe
          }
        }}
        selectedColorRange={DEFAULT_COLOR_RANGE}
        onSelectColorRange={onSelectColorRange}
        setColorPaletteUI={jest.fn()}
      />
    );
    const swatch = getSpectrumSwatch(container);
    if (!expected) {
      expect(swatch).toBeUndefined();
    } else {
      expect(swatch).toBeDefined();
      fireEvent.click(swatch!);
      expect(onSelectColorRange.mock.lastCall[0].colors).toEqual(expected);
    }
  }
);

test.each([
  ['Custom Palette', 'custom'],
  ['Reversed', 'reversed'],
  ['Colorblind Safe', 'colorBlindSafe']
])('clicking the %s label toggles the switch in the same picker', async (label, key) => {
  const user = userEvent.setup();
  const firstChange = jest.fn();
  const secondChange = jest.fn();
  renderWithTheme(
    <IntlWrapper>
      <section aria-label="First palette">
        <ColorRangeSelector
          colorPaletteUI={DEFAULT_COLOR_UI}
          selectedColorRange={DEFAULT_COLOR_RANGE}
          onSelectColorRange={jest.fn()}
          setColorPaletteUI={firstChange}
        />
      </section>
      <section aria-label="Second palette">
        <ColorRangeSelector
          colorPaletteUI={DEFAULT_COLOR_UI}
          selectedColorRange={DEFAULT_COLOR_RANGE}
          onSelectColorRange={jest.fn()}
          setColorPaletteUI={secondChange}
        />
      </section>
    </IntlWrapper>
  );

  const secondPicker = within(screen.getByRole('region', {name: 'Second palette'}));
  await user.click(secondPicker.getByText(label, {exact: true}));
  expect(secondChange).toHaveBeenCalledWith({colorRangeConfig: {[key]: true}});
  expect(firstChange).not.toHaveBeenCalled();
  expect(secondPicker.getByRole('checkbox', {name: label})).toBeEnabled();
});

test('pastes a palette into the editor and confirms it on a layer', async () => {
  const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
  layer.updateLayerColorUI('colorRange', {colorRangeConfig: {custom: true}});
  const originalRange = layer.config.visConfig.colorRange;
  const user = userEvent.setup();

  function LayerPalette() {
    const [colorPaletteUI, setColorPaletteUI] = useState(layer.config.colorUI.colorRange);
    return (
      <ColorRangeSelector
        colorPaletteUI={colorPaletteUI}
        selectedColorRange={originalRange}
        setColorPaletteUI={patch => {
          layer.updateLayerColorUI('colorRange', patch);
          setColorPaletteUI(layer.config.colorUI.colorRange);
        }}
        onSelectColorRange={colorRange => layer.updateLayerVisConfig({colorRange})}
      />
    );
  }

  renderWithTheme(
    <IntlWrapper>
      <LayerPalette />
    </IntlWrapper>
  );

  const input = screen.getByRole('textbox', {name: 'Hex colors'});
  await user.click(input);
  await user.clear(input);
  await user.paste('#112233, aabbcc, #ff9900, #123abc, #445566, #778899');
  expect(layer.config.visConfig.colorRange).toBe(originalRange);
  await user.click(screen.getByRole('button', {name: 'Confirm'}));
  expect(layer.config.visConfig.colorRange.colors).toEqual([
    '#112233',
    '#AABBCC',
    '#FF9900',
    '#123ABC',
    '#445566',
    '#778899'
  ]);
});
