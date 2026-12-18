// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useMemo} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {SCALE_TYPES} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {getPatternClasses, Layer} from '@kepler.gl/layers';
import {Field, LayerVisConfig, PatternMap, PatternRange} from '@kepler.gl/types';
import {formatNumber} from '@kepler.gl/utils';
import ItemSelector from '../../common/item-selector/item-selector';
import {FillPatternSwatch} from '../../common/fill-pattern-swatch';
import {Add, Trash} from '../../common/icons';
import {CategoricalSelector} from './custom-palette';

const FILL_PATTERN_CHANNEL = 'fillPattern';

const StyledRow = styled.div.attrs({className: 'fill-pattern-by-value__row'})`
  display: flex;
  align-items: center;
  column-gap: 8px;
  margin-bottom: 6px;

  .fill-pattern-by-value__select {
    flex: 0 0 96px;
    min-width: 96px;
  }

  /* The value picker is sized for the color palette editor; share the row instead. */
  .categorical-value-picker {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
  }
`;

const StyledRowLabel = styled.div`
  width: 110px;
  font-size: 11px;
  color: ${props => props.theme.textColor};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const StyledIconButton = styled.button`
  display: flex;
  align-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: ${props => props.theme.subtextColor};
  cursor: pointer;

  &:hover {
    color: ${props => props.theme.subtextColorActive};
  }
`;

const StyledAddButton = styled(StyledIconButton)`
  column-gap: 4px;
  font-size: 11px;
  margin-top: 2px;
  margin-bottom: 12px;
`;

type FillPatternSelectProps = {
  value: string;
  options: string[];
  disabled?: boolean;
  onChange: (pattern: string) => void;
};

/** Dropdown of fill pattern types with readable labels. */
export const FillPatternSelect: React.FC<FillPatternSelectProps> = ({
  value,
  options,
  disabled,
  onChange
}) => {
  const intl = useIntl();
  // Plain string labels keep the list item titles readable.
  const items = useMemo(
    () =>
      options.map(id => ({
        id,
        label: intl.formatMessage({id: `layerVisConfigs.fillPatternTypes.${id}`})
      })),
    [intl, options]
  );
  return (
    <div className="fill-pattern-by-value__select">
      <ItemSelector
        selectedItems={items.find(item => item.id === value)}
        options={items}
        disabled={disabled}
        displayOption="label"
        getOptionValue="id"
        multiSelect={false}
        searchable={false}
        onChange={item => onChange(String(item))}
      />
    </div>
  );
};

export type FillPatternByValueEditorProps = {
  layer: Layer;
  disabled?: boolean;
  onChangeVisConfig: (newVisConfig: Partial<LayerVisConfig>) => void;
  onChangeChannel: (
    newConfig: {[key: string]: Field | null | string},
    key: string,
    newVisConfig?: Partial<LayerVisConfig>
  ) => void;
};

const toValues = (value: unknown): (string | number)[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string | number => item !== null && item !== undefined
  );

/**
 * Assigns fill patterns to the values of the layer's pattern field: one row per pattern,
 * with the values or value range that use it. Values in no row use the layer's pattern.
 */
export const FillPatternByValueEditor: React.FC<FillPatternByValueEditorProps> = ({
  layer,
  disabled,
  onChangeVisConfig,
  onChangeChannel
}) => {
  const intl = useIntl();
  // The pattern channel's config keys exist on layers that define the channel.
  const config = layer.config as Layer['config'] & {
    fillPatternField?: Field | null;
    fillPatternScale: string;
    fillPatternDomain: unknown;
  };
  const {visConfig} = config;
  const scaleType: string = config.fillPatternScale;
  const domain = config.fillPatternDomain;
  const range: PatternRange = visConfig.fillPatternRange;
  const patternOptions: string[] = layer.visConfigSettings.fillPattern?.options || [];
  const isCategorical =
    scaleType === SCALE_TYPES.ordinal || scaleType === SCALE_TYPES.customOrdinal;
  const classes = useMemo(
    () => getPatternClasses(scaleType, domain, range),
    [scaleType, domain, range]
  );
  const allValues = useMemo(() => toValues(domain), [domain]);
  const nextPattern = useCallback(
    (used: string[]) =>
      range.patterns.find(pattern => !used.includes(pattern)) ?? range.patterns[0] ?? 'diagonal',
    [range.patterns]
  );

  // Categorical edits keep an explicit value-to-pattern map.
  const updatePatternMap = useCallback(
    (patternMap: PatternMap) =>
      onChangeChannel(
        {fillPatternScale: SCALE_TYPES.customOrdinal},
        FILL_PATTERN_CHANNEL,
        {fillPatternRange: {...range, patternMap}}
      ),
    [onChangeChannel, range]
  );
  const patternMap: PatternMap = useMemo(
    () => classes.map(({values, pattern}) => [values ?? [], pattern]),
    [classes]
  );
  const setValues = useCallback(
    (values: (string | number)[], index: number) =>
      updatePatternMap(
        patternMap.map(([rowValues, pattern], i) => [
          i === index ? values : rowValues.filter(value => !values.includes(value)),
          pattern
        ])
      ),
    [patternMap, updatePatternMap]
  );

  // Numeric classes keep a list of patterns, one per class.
  const updatePatterns = useCallback(
    (patterns: string[]) => onChangeVisConfig({fillPatternRange: {...range, patterns}}),
    [onChangeVisConfig, range]
  );

  const setPattern = useCallback(
    (pattern: string, index: number) =>
      isCategorical
        ? updatePatternMap(patternMap.map(([values, p], i) => [values, i === index ? pattern : p]))
        : updatePatterns(range.patterns.map((p, i) => (i === index ? pattern : p))),
    [isCategorical, patternMap, range.patterns, updatePatternMap, updatePatterns]
  );
  const deleteRow = useCallback(
    (index: number) =>
      isCategorical
        ? updatePatternMap(patternMap.filter((_, i) => i !== index))
        : updatePatterns(range.patterns.filter((_, i) => i !== index)),
    [isCategorical, patternMap, range.patterns, updatePatternMap, updatePatterns]
  );
  const addRow = useCallback(
    () =>
      isCategorical
        ? updatePatternMap([...patternMap, [[], nextPattern(patternMap.map(([, p]) => p))]])
        : updatePatterns([...range.patterns, nextPattern(range.patterns)]),
    [isCategorical, nextPattern, patternMap, range.patterns, updatePatternMap, updatePatterns]
  );

  const fieldType = config.fillPatternField?.type;
  const formatExtent = ([low, high]: [number, number]) =>
    `${formatNumber(low, fieldType)} – ${formatNumber(high, fieldType)}`;
  const rotation = Number.isFinite(visConfig.fillPatternAngle) ? visConfig.fillPatternAngle : 0;
  const canDelete = isCategorical || classes.length > 1;

  return (
    <div className="fill-pattern-by-value">
      {classes.map(({pattern, values, extent}, index) => (
        <StyledRow key={index}>
          <FillPatternSwatch pattern={pattern} rotation={rotation} />
          <FillPatternSelect
            value={pattern}
            options={patternOptions}
            disabled={disabled}
            onChange={nextValue => setPattern(nextValue, index)}
          />
          {isCategorical ? (
            <CategoricalSelector
              index={index}
              selectedValues={values ?? []}
              allValues={allValues as string[]}
              addColorMapValue={(selected, i) => setValues(toValues(selected), i)}
              removeColorMapValue={(value, i) =>
                setValues(
                  (values ?? []).filter(item => item !== value),
                  i
                )
              }
              resetColorMapValue={i => setValues([], i)}
              selectRestColorMapValue={i =>
                setValues(
                  allValues.filter(
                    value =>
                      !patternMap.some(([rowValues], row) => row !== i && rowValues.includes(value))
                  ),
                  i
                )
              }
              editable={!disabled}
            />
          ) : (
            <StyledRowLabel>{extent ? formatExtent(extent) : null}</StyledRowLabel>
          )}
          {canDelete ? (
            <StyledIconButton
              type="button"
              aria-label={intl.formatMessage({id: 'layerVisConfigs.fillPatternRemove'})}
              disabled={disabled}
              onClick={() => deleteRow(index)}
            >
              <Trash height="14px" />
            </StyledIconButton>
          ) : null}
        </StyledRow>
      ))}
      <StyledRow>
        <FillPatternSwatch pattern={visConfig.fillPattern} rotation={rotation} />
        <FillPatternSelect
          value={visConfig.fillPattern || 'solid'}
          options={patternOptions}
          disabled={disabled}
          onChange={fillPattern => onChangeVisConfig({fillPattern})}
        />
        <StyledRowLabel>
          <FormattedMessage id="layerVisConfigs.fillPatternOtherValues" />
        </StyledRowLabel>
      </StyledRow>
      <StyledAddButton type="button" disabled={disabled} onClick={addRow}>
        <Add height="12px" />
        <FormattedMessage id="layerVisConfigs.fillPatternAdd" />
      </StyledAddButton>
    </div>
  );
};

export default FillPatternByValueEditor;
