// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {isInaccessible, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

import {appInjector} from '@kepler.gl/components';
import {ColorsByTheme, Themes} from '@kepler.gl/constants';
import {RGBColor} from '@kepler.gl/types';
import {hexToRgb, rgbToHex} from '@kepler.gl/utils';

import ColorSelectorFactory from './color-selector';
import SingleColorPalette from './single-color-palette';

const swatchName = (column: number, row: number) =>
  ColorsByTheme[Themes[column]][row + 1].toUpperCase();
// Matching the role by name computes the name of every swatch, which can time out in CI.
const swatch = (column: number, row: number) => {
  const name = swatchName(column, row);
  const element = screen.getByLabelText(name, {selector: '[role="option"]'});
  expect(isInaccessible(element)).toBe(false);
  expect(element).toHaveAccessibleName(name);
  return element;
};

const renderWithProviders = (children: React.ReactElement) =>
  renderWithTheme(<IntlWrapper>{children}</IntlWrapper>);

function Palette({
  initialColor,
  onSelect = () => undefined
}: {
  initialColor: string;
  onSelect?: (color: RGBColor) => void;
}) {
  const [color, setColor] = useState(initialColor);
  return (
    <SingleColorPalette
      selectedColor={color}
      onSelectColor={value => {
        onSelect(value as RGBColor);
        setColor(rgbToHex(value as RGBColor));
      }}
    />
  );
}

describe('SingleColorPalette', () => {
  test('switches modes from the keyboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Palette initialColor="#123456" />);
    const preset = screen.getByRole('button', {name: 'Preset Colors', pressed: true});
    const picker = screen.getByRole('button', {name: 'Color Picker', pressed: false});

    await user.tab();
    expect(preset).toHaveFocus();
    await user.tab();
    expect(picker).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(picker).toHaveAttribute('aria-pressed', 'true');
    expect(preset).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.tab({shift: true});
    await user.keyboard(' ');
    expect(screen.getByRole('listbox', {name: 'Preset Colors'})).toBeInTheDocument();
  });

  test('moves through the presets with arrow keys and picks with Enter or Space', async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    renderWithProviders(<Palette initialColor="#123456" onSelect={onSelect} />);

    // Without a selected preset, the first swatch is the tab stop.
    await user.tab();
    await user.tab();
    await user.tab();
    expect(swatch(0, 0)).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(swatch(0, 0)).toHaveFocus();

    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}');
    expect(swatch(2, 1)).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(swatch(1, 1)).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();

    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith(hexToRgb(swatchName(1, 1)));
    expect(screen.getByRole('option', {selected: true})).toBe(swatch(1, 1));

    await user.keyboard('{ArrowUp} ');
    expect(onSelect).toHaveBeenLastCalledWith(hexToRgb(swatchName(1, 0)));
    expect(screen.getByRole('option', {selected: true})).toBe(swatch(1, 0));
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  test('is a single tab stop that returns to the selected swatch', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Palette initialColor={swatchName(3, 4).toLowerCase()} />
        <button>after</button>
      </>
    );
    expect(swatch(3, 4)).toHaveAttribute('aria-selected', 'true');

    await user.tab();
    await user.tab();
    await user.tab();
    expect(swatch(3, 4)).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(swatch(3, 5)).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', {name: 'after'})).toHaveFocus();
    await user.tab({shift: true});
    expect(swatch(3, 4)).toHaveFocus();
  });
});

describe('ColorSelector', () => {
  const ColorSelector = appInjector.get(ColorSelectorFactory);

  test('opens, picks and closes from the keyboard', async () => {
    const user = userEvent.setup();
    const setColor = jest.fn();
    renderWithProviders(
      <ColorSelector
        colorSets={[
          {label: 'Source', selectedColor: [255, 0, 0], setColor: jest.fn()},
          {label: 'Target', selectedColor: [0, 0, 255], setColor}
        ]}
      />
    );
    const target = screen.getByRole('button', {name: 'Target #0000FF', expanded: false});

    await user.tab();
    await user.tab();
    expect(target).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(target).toHaveAttribute('aria-expanded', 'true');

    await user.tab();
    expect(screen.getByRole('button', {name: 'Preset Colors'})).toHaveFocus();
    await user.tab();
    await user.tab();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(setColor).toHaveBeenCalledWith(hexToRgb(swatchName(0, 1)));

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(target).toHaveFocus();
  });

  test('names an unlabeled color and skips a disabled input', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ColorSelector disabled colorSets={[{selectedColor: [255, 0, 0], setColor: jest.fn()}]} />
    );
    expect(screen.getByRole('button', {name: 'Color #FF0000'})).toBeDisabled();
    await user.tab();
    expect(document.body).toHaveFocus();
  });
});
