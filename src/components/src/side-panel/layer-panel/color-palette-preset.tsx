// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import styled from 'styled-components';
import {range} from 'd3-array';

import {ColorsByTheme} from '@kepler.gl/constants';
import {HexColor} from '@kepler.gl/types';

const PALETTE_HEIGHT = '8px';
const ROWS = 22;

const StyledColorPalette = styled.div`
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  padding: 12px;

  &:hover {
    cursor: pointer;
  }
`;

const StyledColorColumn = styled.div`
  display: flex;
  flex-grow: 1;
  flex-direction: column;
  justify-content: space-between;
`;

const StyledColorBlock = styled.button`
  padding: 0;
  cursor: pointer;
  flex-grow: 1;
  height: ${PALETTE_HEIGHT};
  border-width: 1px;
  border-style: solid;
  &:focus-visible {
    outline: 2px solid white;
    box-shadow: 0 0 0 3px black;
    outline-offset: 0;
    z-index: 1;
  }
`;

export type PresetColorPaletteProps = {
  themes: string[];
  selectedColor: HexColor;
  onSelectColor: (c: HexColor, e?: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
};

const PresetColorPalette: React.FC<PresetColorPaletteProps> = ({
  themes,
  onSelectColor,
  selectedColor
}: PresetColorPaletteProps) => {
  const [focused, setFocused] = useState(() => {
    const colors = themes.flatMap(theme =>
      range(1, ROWS + 1).map(key => ColorsByTheme[theme][key].toUpperCase())
    );
    return Math.max(0, colors.indexOf(selectedColor.toUpperCase()));
  });
  return (
    <StyledColorPalette
      onKeyDown={event => {
        const row = focused % ROWS;
        const column = Math.floor(focused / ROWS);
        const neighbors = {
          ArrowUp: row > 0 ? focused - 1 : focused,
          ArrowDown: row < ROWS - 1 ? focused + 1 : focused,
          ArrowLeft: column > 0 ? focused - ROWS : focused,
          ArrowRight: column < themes.length - 1 ? focused + ROWS : focused
        };
        const next = neighbors[event.key as keyof typeof neighbors];
        if (next === undefined) return;
        event.preventDefault();
        const buttons = event.currentTarget.querySelectorAll('button');
        buttons[next]?.focus();
      }}
    >
      {themes.map((theme, column) => (
        <StyledColorColumn key={theme} className="single-color-palette__column">
          {range(1, ROWS + 1, 1).map(key => (
            <StyledColorBlock
              type="button"
              aria-label={ColorsByTheme[theme][key]}
              aria-pressed={selectedColor === ColorsByTheme[theme][key].toUpperCase()}
              tabIndex={focused === column * ROWS + key - 1 ? 0 : -1}
              onFocus={() => setFocused(column * ROWS + key - 1)}
              className="single-color-palette__block"
              style={{
                backgroundColor: ColorsByTheme[theme][key],
                borderColor:
                  selectedColor === ColorsByTheme[theme][key].toUpperCase()
                    ? 'white'
                    : ColorsByTheme[theme][key]
              }}
              key={`${theme}_${key}`}
              onClick={e => onSelectColor(ColorsByTheme[theme][key], e)}
            />
          ))}
        </StyledColorColumn>
      ))}
    </StyledColorPalette>
  );
};

export default PresetColorPalette;
