// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {theme, themeBS, themeLT, themeSpace} from '@kepler.gl/styles';

import {getSidePanelTheme} from './side-panel-theme';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map(start => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('getSidePanelTheme', () => {
  test.each([
    ['dark', theme],
    ['light', themeLT],
    ['base', themeBS],
    ['space', themeSpace]
  ])('makes secondary text readable on the %s side panel', (_name, builtIn) => {
    const panelTheme = getSidePanelTheme(builtIn);
    const pairs = [
      [panelTheme.labelColor, panelTheme.sidePanelBg],
      [panelTheme.labelColor, panelTheme.panelBackground],
      [panelTheme.subtextColor, panelTheme.sidePanelBg],
      [panelTheme.subtextColor, panelTheme.panelBackground],
      [panelTheme.panelTabColor, panelTheme.sidePanelHeaderBg],
      [panelTheme.inputPlaceholderColor, panelTheme.inputBgd],
      [panelTheme.selectColorPlaceHolder, panelTheme.inputBgd]
    ];
    pairs.forEach(([text, background]) => {
      expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
    });
  });

  test('keeps primary, secondary and highlighted text distinct on the dark side panel', () => {
    const panelTheme = getSidePanelTheme(theme);
    const pairs = [
      [panelTheme.textColor, panelTheme.labelColor],
      [panelTheme.inputColor, panelTheme.inputPlaceholderColor],
      [panelTheme.secondaryInputColor, panelTheme.inputPlaceholderColor],
      [panelTheme.selectColor, panelTheme.selectColorPlaceHolder],
      [panelTheme.textColorHl, panelTheme.textColor]
    ];
    pairs.forEach(([a, b]) => {
      expect(contrast(a, b)).toBeGreaterThanOrEqual(1.5);
    });
  });

  test('keeps a color set by a custom theme', () => {
    const panelTheme = getSidePanelTheme({
      ...theme,
      labelColor: '#123456',
      textColor: '#654321'
    });
    expect(panelTheme.labelColor).toBe('#123456');
    expect(panelTheme.textColor).toBe('#654321');
    expect(panelTheme.subtextColor).not.toBe(theme.subtextColor);
  });

  test.each(['sidePanelBg', 'inputBgd', 'secondaryInputBgdHover', 'dropdownListBgd'])(
    'leaves a theme with its own %s unchanged',
    key => {
      const custom = {...theme, [key]: '#FFFFFF'};
      expect(getSidePanelTheme(custom)).toBe(custom);
    }
  );
});
