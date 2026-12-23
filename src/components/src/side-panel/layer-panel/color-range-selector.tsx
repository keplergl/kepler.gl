// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {MouseEvent, useCallback, useId, useMemo} from 'react';
import styled from 'styled-components';
import {KEPLER_COLOR_PALETTES, PALETTE_TYPES, ColorPalette} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {ColorRange, ColorUI} from '@kepler.gl/types';
import type {Layer, VisualChannel} from '@kepler.gl/layers';
import type {KeplerTable} from '@kepler.gl/table';
import {
  hasColorMap,
  updateColorRangeBySelectedPalette,
  paletteIsSteps,
  paletteIsType,
  paletteIsColorBlindSafe
} from '@kepler.gl/utils';
import ItemSelector from '../../common/item-selector/item-selector';
import {Button, PanelLabel, Tooltip} from '../../common/styled-components';
import {ArrowDown, ArrowUp} from '../../common/icons';
import TippyTooltip from '../../common/tippy-tooltip';
import Switch from '../../common/switch';
import ColorPalettePanel from './color-palette';
import CustomPaletteFactory, {
  RefreshAdditionalColorPaletteGroupsFunc,
  SetColorUIFunc
} from './custom-palette';
import type {SetLayerVisualChannelConfigFunc} from './channel-by-value-selector';

import {capitalizeFirstLetter} from '@kepler.gl/utils';
import {range} from 'd3-array';

export type RangeProps = {
  layer?: Layer;
  dataset?: KeplerTable;
  channel?: VisualChannel;
  ordinalDomain?: number[] | string[];
};

/** A host-managed group. Its open state and palette filtering belong to the host. */
export type AdditionalColorPaletteGroup = {
  id: string;
  title: React.ReactNode;
  colorPalettes: ColorPalette[];
  isGroupOpen: boolean;
  onToggleGroupOpen?: () => void;
  secondaryTitleAction?: React.ReactNode;
};

export type ColorRangeSelectorProps<C extends ColorUI = ColorUI> = {
  colorPalettes?: ColorPalette[];
  colorPaletteUI: C;
  selectedColorRange: ColorRange;
  onSelectColorRange: (p: ColorRange, e: MouseEvent) => void;
  setColorPaletteUI: SetColorUIFunc<C>;
  additionalColorPaletteGroups?: AdditionalColorPaletteGroup[];
  refreshAdditionalColorPaletteGroups?: RefreshAdditionalColorPaletteGroupsFunc;
  rangeProps?: RangeProps;
  setLayerVisualChannelConfig?: SetLayerVisualChannelConfigFunc;
  createNewPaletteTitle?: React.ReactNode;
};

type PaletteConfigProps = {
  label: string;
  value: string | number | boolean;
  config: {
    type: string;
    options: (string | number | boolean)[];
  };
  onChange: (v: any) => void;
  disabled?: boolean;
  prop: string;
  reason?: string;
  title?: React.ReactNode;
};

// @ts-ignore cant concat 'all' to PALETTE_TYPES values
export const ALL_TYPES = Object.values(PALETTE_TYPES).concat(['all']);
const MAX_STEPS = 20;
const ALL_STEPS = range(2, MAX_STEPS + 1, 1);

const StyledColorConfig = styled.div`
  padding: 12px 12px 0 12px;
`;

const StyledColorRangeSelector = styled.div.attrs({
  className: 'color-range-selector'
})`
  padding-bottom: 12px;
`;
const StyledColorPalette = styled.div`
  padding: 0 8px 8px 8px;
`;

const StyledPaletteConfig = styled.div`
  margin-bottom: 8px;
  display: flex;
  justify-content: space-between;
  align-items: center;

  .color-palette__config__select {
    width: 40%;
    display: flex;
    flex-direction: row-reverse;

    .item-selector {
      width: 100%;
    }
  }
`;

const StyledPaletteGroupHeader = styled.div.attrs({className: 'accordion-title'})`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;

  .primary-left-title-content {
    display: flex;
    align-items: center;
    gap: 4px;
  }
`;

const CONFIG_SETTINGS = {
  type: {
    type: 'select',
    options: ALL_TYPES
  },
  steps: {
    type: 'select',
    options: ALL_STEPS,
    disabled: colorRange => hasColorMap(colorRange),
    reason: 'color.disableStepReason'
  },
  reversed: {
    type: 'switch',
    options: [true, false]
  },
  colorBlindSafe: {
    type: 'switch',
    options: [true, false]
  },
  custom: {
    label: 'customPalette',
    type: 'switch',
    options: [true, false]
  }
};
const displayOption = d => capitalizeFirstLetter(d);
const getOptionValue = d => d;
const noop = () => {
  // do nothing
};

ColorPaletteItemFactory.deps = [];
export function ColorPaletteItemFactory(): React.FC<ColorPaletteItemProps> {
  return ColorPaletteItem;
}

ColorRangeSelectorFactory.deps = [CustomPaletteFactory, ColorPaletteItemFactory];
function ColorRangeSelectorFactory(
  CustomPalette: ReturnType<typeof CustomPaletteFactory>,
  PaletteItem: ReturnType<typeof ColorPaletteItemFactory> = ColorPaletteItem
): React.FC<ColorRangeSelectorProps> {
  const ColorRangeSelector: React.FC<ColorRangeSelectorProps> = ({
    colorPalettes = KEPLER_COLOR_PALETTES,
    colorPaletteUI,
    setColorPaletteUI = noop,
    onSelectColorRange = noop,
    selectedColorRange,
    additionalColorPaletteGroups = [],
    refreshAdditionalColorPaletteGroups,
    rangeProps = {},
    setLayerVisualChannelConfig,
    createNewPaletteTitle
  }) => {
    const {customPalette, showSketcher, colorRangeConfig} = colorPaletteUI;
    const {type, steps, colorBlindSafe, reversed} = colorRangeConfig;
    const {layer, channel} = rangeProps;
    const channelDomain = channel && layer?.config[channel.domain];
    const ordinalDomain =
      rangeProps.ordinalDomain ?? (Array.isArray(channelDomain) ? channelDomain : undefined);

    const filteredColorPalettes = useMemo(() => {
      return (
        colorPalettes?.filter(
          palette =>
            paletteIsType(palette, type) &&
            paletteIsSteps(palette, steps) &&
            paletteIsColorBlindSafe(palette, colorBlindSafe)
        ) ?? []
      );
    }, [colorPalettes, colorBlindSafe, steps, type]);

    const _updateConfig = useCallback(
      ({key, value}) => {
        setColorPaletteUI({colorRangeConfig: {[key]: value}});
      },
      [setColorPaletteUI]
    );

    const _onCustomPaletteCancel = useCallback(() => {
      setColorPaletteUI({
        showSketcher: false,
        colorRangeConfig: {custom: false}
      });
    }, [setColorPaletteUI]);

    const _onApply = useCallback(
      e => {
        _onCustomPaletteCancel();
        onSelectColorRange(customPalette, e);
      },
      [_onCustomPaletteCancel, customPalette, onSelectColorRange]
    );

    const _onSelectPalette = useCallback(
      (colorPalette, e) => {
        const newColorRange = updateColorRangeBySelectedPalette(selectedColorRange, colorPalette, {
          steps,
          reversed
        });

        onSelectColorRange(newColorRange, e);
      },
      [selectedColorRange, reversed, steps, onSelectColorRange]
    );
    const renderPaletteList = (palettes: ColorPalette[], showTooltip = false) => (
      <div className="color-palette__group">
        {palettes.map((colorPalette, i) => (
          <PaletteItem
            key={`${colorPalette.name}-${i}`}
            colorPalette={colorPalette}
            selectedColorRange={selectedColorRange}
            onSelect={_onSelectPalette}
            reversed={reversed}
            steps={steps}
            tooltip={showTooltip ? colorPalette.name : undefined}
            rangeProps={rangeProps}
            setColorPaletteUI={setColorPaletteUI}
            setLayerVisualChannelConfig={setLayerVisualChannelConfig}
            refreshAdditionalColorPaletteGroups={refreshAdditionalColorPaletteGroups}
          />
        ))}
      </div>
    );
    return (
      <StyledColorRangeSelector>
        <StyledColorConfig>
          {(colorRangeConfig.custom ? ['custom'] : Object.keys(colorRangeConfig)).map(key =>
            CONFIG_SETTINGS[key] ? (
              <PaletteConfig
                key={key}
                prop={key}
                label={CONFIG_SETTINGS[key].label || key}
                title={key === 'custom' ? createNewPaletteTitle : undefined}
                config={CONFIG_SETTINGS[key]}
                value={colorRangeConfig[key]}
                onChange={_updateConfig}
                disabled={
                  CONFIG_SETTINGS[key].disabled
                    ? CONFIG_SETTINGS[key].disabled(selectedColorRange)
                    : false
                }
                reason={CONFIG_SETTINGS[key].reason}
              />
            ) : null
          )}
        </StyledColorConfig>
        {colorRangeConfig.custom ? (
          <>
            <StyledColorPalette>
              <ColorPalettePanel colors={customPalette.colors} />
            </StyledColorPalette>
            <CustomPalette
              customPalette={customPalette}
              colorPaletteUI={colorPaletteUI}
              selectedColorRange={selectedColorRange}
              ordinalDomain={ordinalDomain}
              refreshAdditionalColorPaletteGroups={refreshAdditionalColorPaletteGroups}
              closeOnApply={false}
              showSketcher={showSketcher}
              onApply={_onApply}
              setColorPaletteUI={setColorPaletteUI}
              onCancel={_onCustomPaletteCancel}
            />
          </>
        ) : (
          <>
            {additionalColorPaletteGroups.length ? (
              <div className="accordion-container">
                {additionalColorPaletteGroups.map(group => (
                  <div className="accordion-section" key={group.id}>
                    <StyledPaletteGroupHeader>
                      <Button
                        type="button"
                        className="primary-left-title-content"
                        link
                        disabled={!group.onToggleGroupOpen}
                        aria-expanded={group.isGroupOpen}
                        onClick={group.onToggleGroupOpen}
                      >
                        {group.isGroupOpen ? (
                          <ArrowUp height="16px" />
                        ) : (
                          <ArrowDown height="16px" />
                        )}
                        {group.title}
                      </Button>
                      {group.secondaryTitleAction ? (
                        <span className="secondary-right-title-content">
                          {group.secondaryTitleAction}
                        </span>
                      ) : null}
                    </StyledPaletteGroupHeader>
                    {group.isGroupOpen ? renderPaletteList(group.colorPalettes, true) : null}
                  </div>
                ))}
              </div>
            ) : null}
            {renderPaletteList(filteredColorPalettes)}
          </>
        )}
      </StyledColorRangeSelector>
    );
  };

  return ColorRangeSelector;
}

export const PaletteConfig: React.FC<PaletteConfigProps> = ({
  prop,
  label,
  value,
  config: {type, options},
  onChange,
  disabled,
  reason,
  title
}) => {
  const switchId = useId();
  const updateSelect = useCallback(val => onChange({key: prop, value: val}), [onChange, prop]);
  const updateSwitch = useCallback(
    () => onChange({key: prop, value: !value}),
    [onChange, prop, value]
  );

  return (
    <StyledPaletteConfig className="color-palette__config" onClick={e => e.stopPropagation()}>
      <div className="color-palette__config__label">
        <PanelLabel htmlFor={type === 'switch' ? switchId : undefined}>
          {title ?? <FormattedMessage id={`color.${label}`} />}
        </PanelLabel>
      </div>
      <div
        className="color-palette__config__select"
        data-tip
        data-for={`color-range-config-${prop}`}
      >
        {type === 'select' && (
          <ItemSelector
            selectedItems={value}
            options={options}
            multiSelect={false}
            searchable={false}
            onChange={updateSelect}
            disabled={disabled}
            inputTheme="secondary"
            displayOption={displayOption}
            getOptionValue={getOptionValue}
          />
        )}
        {type === 'switch' && (
          <Switch
            checked={Boolean(value)}
            id={switchId}
            onChange={updateSwitch}
            disabled={disabled}
            secondary
          />
        )}
        {disabled && reason ? (
          <Tooltip id={`color-range-config-${prop}`} place="right">
            <div style={{maxWidth: '214px'}}>
              <FormattedMessage id={reason} />
            </div>
          </Tooltip>
        ) : null}
      </div>
    </StyledPaletteConfig>
  );
};
const StyledColorRange = styled.div.attrs({
  className: 'color-palette-outer'
})`
  padding: 0 8px;
  &:hover {
    background-color: ${props => props.theme.panelBackgroundHover};
    cursor: pointer;
  }
`;

export type ColorPaletteItemProps<C extends ColorUI = ColorUI> = {
  reversed?: boolean;
  selected?: ColorRange;
  colorPalette: ColorPalette;
  selectedColorRange: ColorRange;
  onSelect: (colorPalette: ColorPalette, e: MouseEvent) => void;
  steps: number;
  tooltip?: React.ReactNode;
  rangeProps?: RangeProps;
  setColorPaletteUI?: SetColorUIFunc<C>;
  setLayerVisualChannelConfig?: SetLayerVisualChannelConfigFunc;
  refreshAdditionalColorPaletteGroups?: RefreshAdditionalColorPaletteGroupsFunc;
};

export const ColorPaletteItem: React.FC<ColorPaletteItemProps> = ({
  colorPalette,
  steps,
  selectedColorRange,
  onSelect,
  reversed,
  tooltip
}) => {
  const colors = useMemo(() => colorPalette.colors(steps), [colorPalette, steps]);
  const onClick = useCallback(e => onSelect(colorPalette, e), [colorPalette, onSelect]);
  const swatches = (
    <ColorPalettePanel
      colors={colors}
      isReversed={reversed}
      isSelected={colorPalette.name === selectedColorRange.name}
    />
  );
  return (
    <StyledColorRange onClick={onClick}>
      {tooltip ? (
        <TippyTooltip duration={[300, 0]} placement="top" render={() => tooltip}>
          <div>{swatches}</div>
        </TippyTooltip>
      ) : (
        swatches
      )}
    </StyledColorRange>
  );
};

export default ColorRangeSelectorFactory;
