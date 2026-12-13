// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useContext, useEffect, useMemo} from 'react';
import styled, {css} from 'styled-components';

import {SCALE_TYPES} from '@kepler.gl/constants';
import {Layer} from '@kepler.gl/layers';
import {ColorRange, Field, HexColor, MapState} from '@kepler.gl/types';
import {
  getIndexedColorScale,
  getLayerColorScale,
  getLegendOfScale,
  getVisualChannelScaleByZoom,
  colorMapToCategoricalColorBreaks,
  isHexColor,
  isObject
} from '@kepler.gl/utils';

import {Reset} from './icons';
import {Button, InlineInput} from './styled-components';
import {LegendHighlightContext} from '../map/legend-highlight';

const ROW_H = 15;
const GAP = 2;
const RECT_W = 20;

const stopClickPropagation = e => e.stopPropagation();

const inputCss = css`
  input {
    pointer-events: none;
  }
`;
export const StyledLegend = styled.div<{$disableEdit: boolean; $isExpanded?: boolean}>`
  ${props => props.theme.sidePanelScrollBar};
  max-height: ${props => (props.$isExpanded ? 'none' : '156px')};
  box-sizing: border-box;
  width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  margin-bottom: ${GAP}px;
  display: grid;
  grid-row-gap: ${GAP}px;
  padding: 2px 0;

  ${props => (props.$disableEdit ? inputCss : '')}
`;

const StyledHorizontalLegend = styled.div`
  padding: 2px 0;
`;

const StyledColorRamp = styled.div`
  display: flex;
  height: 12px;
  width: 100%;
  overflow: hidden;
`;

const StyledRampSegment = styled.div<{$color: string}>`
  flex: 1;
  background-color: ${props => props.$color};
`;

const StyledRampLabels = styled.div`
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  font-size: 9.5px;
  line-height: 12px;
  color: ${props => props.theme.textColor};
`;

const StyledLegendRow = styled.div`
  display: flex;
  align-items: center;
  height: 20px;
  min-width: 0;

  .legend-row-reset {
    opacity: 0;
    pointer-events: none;
  }

  &:hover .legend-row-reset,
  &:focus-within .legend-row-reset {
    opacity: 1;
    pointer-events: auto;
  }

  @media (hover: none), (pointer: coarse) {
    .legend-row-reset {
      opacity: 1;
      pointer-events: auto;
    }
  }
`;

export function ResetColorLabelFactory() {
  return styled(Reset)`
    color: ${props => props.theme.labelColorLT};
    cursor: pointer;
    flex-shrink: 0;
    margin-left: ${GAP}px;

    &:hover {
      color: ${props => props.theme.panelHeaderIconHover};
    }
  `;
}

const StyleInlineInput = styled(InlineInput)`
  font-size: 9.5px;
  line-height: ${ROW_H}px;
  height: ${ROW_H}px;
  color: ${props => props.theme.textColor};
  width: unset;
  padding: 2px;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin: 0 ${GAP}px;
  &:hover {
    height: ${ROW_H}px;
  }
`;

export type LegendRowEditorProps = {
  color: string;
  label: string;
  customLabel?: string;
  onEdit: (newValue: string) => void;
  disabled?: boolean;
};
export function LegendRowEditorFactory() {
  const LegendRowEditor: React.FC<LegendRowEditorProps> = ({
    color,
    label,
    onEdit,
    disabled = false
  }) => {
    const onChange = useCallback(event => onEdit(event.target.value), [onEdit]);
    return (
      <StyleInlineInput
        type="text"
        className="legend__label__title__editor"
        value={label}
        onClick={stopClickPropagation}
        onChange={onChange}
        disabled={disabled}
        id={`${color}:input-legend-label`}
      />
    );
  };

  LegendRowEditor.displayName = 'LegendRowEditor';
  return LegendRowEditor;
}

const LegendRowStyle = {
  width: `${RECT_W}px`,
  height: `${ROW_H}px`
};

export function LegendColorDisplayFactory() {
  const LegendColorDisplay = ({color}) => {
    const style = useMemo(
      () => ({...LegendRowStyle, backgroundColor: color, marginRight: `${GAP}px`}),
      [color]
    );
    return <div style={style} className="legend-row-color" />;
  };

  return LegendColorDisplay;
}

const StyledLabel = styled.div`
  font-size: 10px;
  color: ${props => props.theme.textColor};
  padding-left: 2px;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const SwatchButton = styled(Button)`
  padding: 0;
  min-width: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  &:hover,
  &:focus,
  &:active {
    background: transparent;
  }
  &[aria-current='true'] .legend-row-color {
    box-shadow: inset 0 0 0 2px ${props => props.theme.textColorHl},
      inset 0 0 0 3px ${props => props.theme.panelBackground};
  }
  &:focus-visible .legend-row-color {
    outline: 1px dashed ${props => props.theme.textColorHl};
    outline-offset: 1px;
  }
`;

type SwatchInteraction = {
  active: boolean;
  pinned: boolean;
  preview: () => void;
  leave: () => void;
  focus: () => void;
  blur: () => void;
  toggle: () => void;
};

export type LegendRowProps = {
  interaction?: SwatchInteraction;
  label: string;
  customLabel?: string;
  displayLabel?: boolean;
  color: string;
  onUpdateLabel?: (selectedColor: string, newLabel: string) => void;
  onResetLabel?: (color: string) => void;
  disableEdit?: boolean;
};

LegendRowFactory.deps = [LegendColorDisplayFactory, LegendRowEditorFactory, ResetColorLabelFactory];
export function LegendRowFactory(
  LegendColorDisplay: ReturnType<typeof LegendColorDisplayFactory>,
  LegendRowEditor: ReturnType<typeof LegendRowEditorFactory>,
  ResetColorLabel: ReturnType<typeof ResetColorLabelFactory>
) {
  const LegendRow: React.FC<LegendRowProps> = ({
    label = '',
    displayLabel,
    interaction,
    color,
    onUpdateLabel,
    onResetLabel
  }) => {
    const onEdit = useCallback(
      newLabel => onUpdateLabel && onUpdateLabel(color, newLabel),
      [color, onUpdateLabel]
    );
    const onReset = useCallback(() => onResetLabel && onResetLabel(color), [color, onResetLabel]);
    const value = displayLabel ? String(label ?? '') : '';
    return (
      <StyledLegendRow
        onMouseEnter={interaction?.preview}
        onMouseLeave={interaction?.leave}
        onClick={
          interaction
            ? event => {
                if (!(event.target as Element).closest('button, input, [role="button"]'))
                  interaction.toggle();
              }
            : undefined
        }
      >
        {interaction ? (
          <SwatchButton
            type="button"
            aria-label={String(label)}
            aria-pressed={interaction.pinned}
            aria-current={interaction.active || undefined}
            onFocus={interaction.focus}
            onBlur={interaction.blur}
            onClick={interaction.toggle}
          >
            <LegendColorDisplay color={color} />
          </SwatchButton>
        ) : (
          <LegendColorDisplay color={color} />
        )}
        {onUpdateLabel ? (
          <LegendRowEditor disabled={!onUpdateLabel} label={value} color={color} onEdit={onEdit} />
        ) : (
          <StyledLabel>{value}</StyledLabel>
        )}
        {onResetLabel ? (
          <ResetColorLabel
            className="legend-row-reset"
            role="button"
            aria-label="Reset label"
            tabIndex={0}
            onClick={onReset}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onReset();
              }
            }}
            height="16px"
          />
        ) : null}
      </StyledLegendRow>
    );
  };
  LegendRow.displayName = 'LegendRow';
  return LegendRow;
}

function legendColorKey(color: unknown) {
  return typeof color === 'string' && isHexColor(color)
    ? color.replace(/^#/, '').toUpperCase()
    : color;
}

const overrideColorLegends = (colorLegends, overrides) => {
  const {data, labels} = overrides;

  const newColorLegends = [...colorLegends];
  const colorKeys = colorLegends.map(row => legendColorKey(row.data));

  data.forEach((datum, index) => {
    const currentIndex = colorKeys.indexOf(legendColorKey(datum));
    if (currentIndex !== -1) {
      newColorLegends[currentIndex] = {
        label: labels[index],
        data: datum,
        override: true
      };
    } else {
      newColorLegends.push({
        data: datum,
        label: labels[index],
        override: true
      });
    }
  });

  return newColorLegends;
};

type OverrideByCustomLegendOptions = {
  /**
   * Legend parameters to override
   */
  colorLegends?: Record<string, any>;
  /**
   * Original Legends
   */
  currentLegends?: ReturnType<typeof getLegendOfScale>;
};

/**
 * Overrides legend labels with color legends.
 * @param param0 Legend info and override parameters.
 * @returns Original or overriden lenends.
 */
function overrideByCustomLegend({colorLegends, currentLegends}: OverrideByCustomLegendOptions) {
  if (colorLegends && isObject(colorLegends)) {
    // override labels with color legends
    const data = Object.keys(colorLegends);
    const labels = Object.values(colorLegends);

    return overrideColorLegends(currentLegends, {data, labels});
  }

  return currentLegends;
}

function useLayerColorLegendData(
  layer: ColorLegendProps['layer'],
  scaleType: ColorLegendProps['scaleType'],
  domain: ColorLegendProps['domain'],
  range: ColorLegendProps['range'],
  isFixed: ColorLegendProps['isFixed'],
  fieldType: ColorLegendProps['fieldType'],
  labelFormat: ColorLegendProps['labelFormat'],
  mapState: ColorLegendProps['mapState']
) {
  const scale = useMemo(
    () => getLayerColorScale({range, domain, scaleType, isFixed, layer}),
    [range, domain, scaleType, isFixed, layer]
  );

  const scaleByZoom = useMemo(
    () => getVisualChannelScaleByZoom({scale, layer, mapState}),
    [scale, layer, mapState]
  );

  const currentLegends = useMemo(() => {
    if (scaleType === SCALE_TYPES.customOrdinal && range?.colorMap) {
      const colorBreaks = colorMapToCategoricalColorBreaks(range.colorMap);
      return colorBreaks?.map(cb => {
        return {
          data: cb.data,
          label: Array.isArray(cb.label)
            ? cb.label.length > 5
              ? `${cb.label.length} selected`
              : cb.label
            : cb.label || ''
        };
      });
    }
    return getLegendOfScale({scale: scaleByZoom, scaleType, labelFormat, fieldType});
  }, [range, scaleByZoom, scaleType, labelFormat, fieldType]);

  const LegendsWithCustomLegends = useMemo(
    () =>
      overrideByCustomLegend({
        colorLegends: range?.colorLegends,
        currentLegends
      }),
    [range?.colorLegends, currentLegends]
  );

  return {
    legends: (LegendsWithCustomLegends || []) as Legend[],
    count: currentLegends?.length ?? 0,
    scale: scaleByZoom
  };
}

export function useLayerColorLegends(
  ...args: Parameters<typeof useLayerColorLegendData>
): Legend[] {
  return useLayerColorLegendData(...args).legends;
}

export type ColorLegendProps = {
  layer: Layer;
  colorField?: Field | null;
  scaleType: string;
  domain: number[] | string[];
  fieldType?: string | null;
  range?: ColorRange | null;
  labelFormat?: (n: any) => string;
  displayLabel?: boolean;
  disableEdit?: boolean;
  mapState?: MapState;
  isFixed?: boolean;
  isExpanded?: boolean;
  onUpdateColorLegend?: (colorLegends: {[key: HexColor]: string}) => void;
  endpointLabels?: {min: string; max: string};
  orientation?: 'vertical' | 'horizontal';
};

export type Legend = {
  data: string;
  label: string;
  override?: boolean;
};

ColorLegendFactory.deps = [LegendRowFactory];
function ColorLegendFactory(LegendRow: ReturnType<typeof LegendRowFactory>) {
  const ColorLegend: React.FC<ColorLegendProps> = ({
    layer,
    colorField,
    isFixed,
    isExpanded,
    domain,
    range,
    labelFormat,
    scaleType,
    fieldType,
    mapState,
    onUpdateColorLegend,
    displayLabel = true,
    disableEdit = false,
    endpointLabels,
    orientation = 'vertical'
  }) => {
    const {colorLegends} = range || {};

    const {legends, count, scale} = useLayerColorLegendData(
      layer,
      scaleType,
      domain,
      range,
      isFixed,
      fieldType,
      labelFormat,
      mapState
    );

    const highlight = useContext(LegendHighlightContext);
    const release = highlight?.release;
    const getRowClass = useMemo(() => {
      if (
        !release ||
        !scale?.copy ||
        !colorField?.valueAccessor ||
        (layer.type !== 'point' && layer.type !== 'geojson') ||
        (!scale.invertExtent &&
          scaleType !== SCALE_TYPES.ordinal &&
          scaleType !== SCALE_TYPES.customOrdinal)
      ) {
        return null;
      }
      let classify: (value: unknown) => number | undefined;
      if (scaleType === SCALE_TYPES.customOrdinal && range?.colorMap) {
        const members = new Map<unknown, number>();
        range.colorMap.forEach(([values], index) => {
          for (const value of Array.isArray(values) ? values : [values]) members.set(value, index);
        });
        classify = value => members.get(value);
      } else {
        classify = getIndexedColorScale(scale, scaleType);
      }
      return (row: {index: number}) => {
        const value = colorField.valueAccessor(row);
        return value == null ? -1 : classify(value) ?? -1;
      };
    }, [release, scale, scaleType, range?.colorMap, colorField, layer.type]);
    useEffect(() => {
      return getRowClass ? () => release?.(getRowClass) : undefined;
    }, [release, getRowClass]);

    const onUpdateLabel = useCallback(
      (color, newValue) => {
        if (onUpdateColorLegend) {
          onUpdateColorLegend({
            ...colorLegends,
            [color]: newValue
          });
        }
      },
      [onUpdateColorLegend, colorLegends]
    );

    const onResetLabel = useCallback(
      color => {
        /* eslint-disable no-unused-vars */
        // @ts-ignore
        const {[color]: _, ...rest} = colorLegends;
        if (onUpdateColorLegend && rest) {
          onUpdateColorLegend(rest);
        }
        /* eslint-enable no-unused-vars */
      },
      [onUpdateColorLegend, colorLegends]
    );

    if (orientation === 'horizontal') {
      return (
        <StyledHorizontalLegend className="styled-color-legend legend--color-ramp">
          <StyledColorRamp>
            {legends.map((legend, i) => (
              <StyledRampSegment
                key={`${legend.data}-${i}`}
                className="legend--color-ramp__segment"
                $color={legend.data}
              />
            ))}
          </StyledColorRamp>
          {endpointLabels ? (
            <StyledRampLabels className="legend--color-ramp__labels">
              <span className="legend--color-ramp__min">{endpointLabels.min}</span>
              <span className="legend--color-ramp__max">{endpointLabels.max}</span>
            </StyledRampLabels>
          ) : null}
        </StyledHorizontalLegend>
      );
    }

    return (
      <StyledLegend
        className="styled-color-legend"
        $disableEdit={disableEdit}
        $isExpanded={isExpanded}
      >
        {legends.map((legend, i) => {
          const endpointLabel =
            endpointLabels && legends.length
              ? i === 0
                ? endpointLabels.min
                : i === legends.length - 1
                ? endpointLabels.max
                : ''
              : undefined;
          const item =
            highlight && getRowClass && i < count
              ? {layerId: layer.id, getRowClass, classIndex: i}
              : null;
          return (
            <LegendRow
              interaction={
                item && highlight
                  ? {
                      active:
                        highlight.active?.getRowClass === getRowClass &&
                        highlight.active?.classIndex === i,
                      pinned:
                        highlight.pinned?.getRowClass === getRowClass &&
                        highlight.pinned?.classIndex === i,
                      preview: () => highlight.setHovered(item),
                      leave: () => highlight.setHovered(null),
                      focus: () => highlight.focus(item),
                      blur: () => highlight.focus(null),
                      toggle: () => highlight.togglePin(item)
                    }
                  : undefined
              }
              key={`${legend.data}-${i}`}
              label={endpointLabel !== undefined ? endpointLabel : legend.label}
              displayLabel={displayLabel}
              color={legend.data}
              onUpdateLabel={!disableEdit ? onUpdateLabel : undefined}
              onResetLabel={legend.override && !disableEdit ? onResetLabel : undefined}
            />
          );
        })}
      </StyledLegend>
    );
  };

  return React.memo(ColorLegend);
}

export default ColorLegendFactory;
