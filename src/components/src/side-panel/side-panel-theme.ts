// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {theme as themeDark, themeBS, themeLT, themeSpace} from '@kepler.gl/styles';

const SECONDARY_TEXT_KEYS = [
  'labelColor',
  'subtextColor',
  'inputPlaceholderColor',
  'selectColorPlaceHolder',
  'panelTabColor'
] as const;

const PRIMARY_TEXT_KEYS = [
  'textColor',
  'inputColor',
  'secondaryInputColor',
  'selectColor'
] as const;

type SidePanelColors = {
  base: Record<string, any>;
  /** Contrast of at least 4.5:1 on the side panel surfaces of the theme */
  secondaryText: string;
  /** Set where the theme's own primary text is too close to `secondaryText` to tell them apart */
  primaryText?: string;
};

const SIDE_PANEL_COLORS: SidePanelColors[] = [
  {base: themeDark, secondaryText: '#929BAB', primaryText: '#BCC3CE'},
  {base: themeLT, secondaryText: '#667080'},
  {base: themeBS, secondaryText: '#636363'},
  {base: themeSpace, secondaryText: '#7A8BBD'}
];

/**
 * Raise the contrast of the built-in text colors inside the side panel.
 * The shared theme keeps its values because white dialogs and the map attribution use them too.
 * A theme with its own panel backgrounds, or its own value for a color, keeps what it set.
 */
export function getSidePanelTheme<T extends Record<string, any>>(theme: T): T {
  const match = SIDE_PANEL_COLORS.find(
    ({base}) =>
      base.sidePanelBg === theme.sidePanelBg && base.panelBackground === theme.panelBackground
  );
  if (!match) {
    return theme;
  }
  const {base, primaryText, secondaryText} = match;
  const overrides: Record<string, string> = {};
  SECONDARY_TEXT_KEYS.forEach(key => {
    if (theme[key] === base[key]) overrides[key] = secondaryText;
  });
  PRIMARY_TEXT_KEYS.forEach(key => {
    if (primaryText && theme[key] === base[key]) overrides[key] = primaryText;
  });
  return {...theme, ...overrides};
}
