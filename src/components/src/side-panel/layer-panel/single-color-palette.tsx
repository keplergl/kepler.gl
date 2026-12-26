// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {MouseEvent, useCallback, useState} from 'react';
import styled from 'styled-components';
import classnames from 'classnames';

import {hexToRgb} from '@kepler.gl/utils';
import {FormattedMessage} from '@kepler.gl/localization';
import {Themes} from '@kepler.gl/constants';
import {ColorRange, HexColor, RGBColor} from '@kepler.gl/types';

import CustomPicker from './custom-picker';
import PresetColorPalette from './color-palette-preset';

const MODE = {
  preset: 'preset',
  picker: 'picker'
};

export type SingleColorPaletteProps = {
  selectedColor: HexColor;
  onSelectColor: (color: RGBColor | ColorRange, e: MouseEvent) => void;
};

const StyledColorPickerTop = styled.div`
  border-bottom: 1px solid ${({theme}) => theme.dropdownListBorderTop};
  display: flex;
  padding-top: 2px 4px 0 4px;
  .color-palette-tab {
    position: relative;
    padding: 8px 0;
    margin: 0 8px;
    color: ${({theme}) => theme.subtextColor};
    font: inherit;
    background: none;
    border: 0;
    border-bottom: 2px;
    border-bottom-style: solid;
    border-bottom-color: transparent;
    &.active {
      color: ${({theme}) => theme.textColorHl};
      border-bottom-color: ${({theme}) => theme.panelToggleBorderColor};
    }
    &:hover {
      cursor: pointer;
      color: ${props => props.theme.textColorHl};
    }
    &:focus-visible {
      outline: none;
    }
    /* The tab has no side padding, so draw the ring in its margins. */
    &:focus-visible::after {
      content: '';
      position: absolute;
      inset: 2px -6px 0;
      border: 2px solid ${props => props.theme.textColorHl};
      border-radius: 2px;
      pointer-events: none;
    }
  }
`;

const ColorPickerTop = ({setMode, mode}) => (
  <StyledColorPickerTop>
    {Object.keys(MODE).map(modeId => (
      <button
        type="button"
        aria-pressed={mode === modeId}
        onClick={() => setMode(modeId)}
        key={modeId}
        className={classnames('color-palette-tab', {active: mode === modeId})}
      >
        <FormattedMessage id={`color.${modeId}`} />
      </button>
    ))}
  </StyledColorPickerTop>
);

const SingleColorPalette: React.FC<SingleColorPaletteProps> = ({
  selectedColor,
  onSelectColor
}: SingleColorPaletteProps) => {
  const [mode, setMode] = useState(MODE.preset);
  const onSetColor = useCallback(
    (color, e) => {
      // color picker return an object, with color.hex
      const hex = color.hex || color;
      onSelectColor(hexToRgb(hex), e);
    },
    [onSelectColor]
  );
  return (
    <div className="single-color-palette">
      <ColorPickerTop mode={mode} setMode={setMode} />
      {mode === MODE.preset ? (
        <PresetColorPalette
          themes={Themes}
          onSelectColor={onSetColor}
          selectedColor={selectedColor}
        />
      ) : null}
      {mode === MODE.picker ? <CustomPicker color={selectedColor} onChange={onSetColor} /> : null}
    </div>
  );
};

export default SingleColorPalette;
