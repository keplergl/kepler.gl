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

// Backgrounds behind the text colors above
const SURFACE_KEYS = [
  'sidePanelBg',
  'sidePanelHeaderBg',
  'panelBackground',
  'inputBgd',
  'inputBgdHover',
  'inputBgdActive',
  'secondaryInputBgd',
  'secondaryInputBgdHover',
  'secondaryInputBgdActive',
  'dropdownListBgd'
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
 * A theme that changes any of the backgrounds keeps all its colors, since the new ones may not be
 * readable there. A theme that only sets some of the colors keeps those.
 */
export function getSidePanelTheme<T extends Record<string, any>>(theme: T): T {
  const match = SIDE_PANEL_COLORS.find(({base}) =>
    SURFACE_KEYS.every(key => theme[key] === base[key])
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
