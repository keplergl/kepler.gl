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

// Secondary text with a contrast of at least 4.5:1 on the side panel surfaces of each theme
const SECONDARY_TEXT_COLORS = [
  {base: themeDark, color: '#929BAB'},
  {base: themeLT, color: '#667080'},
  {base: themeBS, color: '#636363'},
  {base: themeSpace, color: '#7A8BBD'}
];

/**
 * Raise the contrast of the built-in secondary text colors inside the side panel.
 * The shared theme keeps its values because white dialogs and the map attribution use them too.
 * A theme with its own panel backgrounds, or its own value for a color, keeps what it set.
 */
export function getSidePanelTheme<T extends Record<string, any>>(theme: T): T {
  const match = SECONDARY_TEXT_COLORS.find(
    ({base}) =>
      base.sidePanelBg === theme.sidePanelBg && base.panelBackground === theme.panelBackground
  );
  if (!match) {
    return theme;
  }
  const overrides = SECONDARY_TEXT_KEYS.filter(key => theme[key] === match.base[key]).map(key => [
    key,
    match.color
  ]);
  return {...theme, ...Object.fromEntries(overrides)};
}
