// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {useIntl} from 'react-intl';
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
  flex-grow: 1;
  height: ${PALETTE_HEIGHT};
  margin: 0;
  padding: 0;
  border-width: 1px;
  border-style: solid;
  border-radius: 0;
  cursor: inherit;

  /* Two rings, so that focus stands out against any neighboring color. */
  &&:focus-visible {
    position: relative;
    z-index: 1;
    outline: 2px solid ${props => props.theme.textColorHl};
    outline-offset: 1px;
    box-shadow: 0 0 0 4px ${props => props.theme.panelBackground};
  }
`;

const ARROW_MOVES: Record<string, {column: number; row: number}> = {
  ArrowUp: {column: 0, row: -1},
  ArrowDown: {column: 0, row: 1},
  ArrowLeft: {column: -1, row: 0},
  ArrowRight: {column: 1, row: 0}
};

/** Move focus between swatches, which are laid out as one DOM column per theme. */
function onArrowKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
  const move = ARROW_MOVES[event.key];
  const swatch = event.target as HTMLElement;
  const column = swatch.parentElement;
  if (!move || !column || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  event.preventDefault();
  const columnIndex = Array.from(event.currentTarget.children).indexOf(column) + move.column;
  const rowIndex = Array.from(column.children).indexOf(swatch) + move.row;
  const next = event.currentTarget.children[columnIndex]?.children[rowIndex];
  if (next instanceof HTMLElement) next.focus();
}

export type PresetColorPaletteProps = {
  themes: string[];
  selectedColor: HexColor;
  onSelectColor: (c: HexColor, e?: React.MouseEvent<HTMLElement, MouseEvent>) => void;
};

const PresetColorPalette: React.FC<PresetColorPaletteProps> = ({
  themes,
  onSelectColor,
  selectedColor
}: PresetColorPaletteProps) => {
  const intl = useIntl();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const columns = themes.map(theme => ({
    theme,
    swatches: range(1, ROWS + 1, 1).map(key => {
      const color = ColorsByTheme[theme][key];
      return {
        id: `${theme}_${key}`,
        color,
        selected: selectedColor?.toUpperCase() === color.toUpperCase()
      };
    })
  }));
  const swatches = columns.flatMap(column => column.swatches);
  // The palette is a single tab stop: the focused swatch, else the selected one, else the first.
  const tabStopId = focusedId ?? (swatches.find(({selected}) => selected) ?? swatches[0])?.id;

  return (
    <StyledColorPalette
      role="listbox"
      aria-label={intl.formatMessage({id: 'color.preset'})}
      onKeyDown={onArrowKeyDown}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedId(null);
      }}
    >
      {columns.map(column => (
        <StyledColorColumn
          key={column.theme}
          className="single-color-palette__column"
          role="presentation"
        >
          {column.swatches.map(({id, color, selected}) => (
            <StyledColorBlock
              className="single-color-palette__block"
              style={{backgroundColor: color, borderColor: selected ? 'white' : color}}
              key={id}
              type="button"
              role="option"
              aria-label={color.toUpperCase()}
              aria-selected={selected}
              tabIndex={id === tabStopId ? 0 : -1}
              onFocus={() => setFocusedId(id)}
              onClick={e => onSelectColor(color, e)}
            />
          ))}
        </StyledColorColumn>
      ))}
    </StyledColorPalette>
  );
};

export default PresetColorPalette;
