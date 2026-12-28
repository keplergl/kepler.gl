// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useMemo} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {CUSTOM_SCENEGRAPH_MODEL_ID, SCENEGRAPH_LAYER_MODELS} from '@kepler.gl/constants';
import {Layer, MAX_SCENEGRAPH_MODELS} from '@kepler.gl/layers';
import {FormattedMessage} from '@kepler.gl/localization';
import {LayerVisConfig, ScenegraphModelMapEntry, ScenegraphModelRange} from '@kepler.gl/types';
import ItemSelector from '../../common/item-selector/item-selector';
import {Add, Trash} from '../../common/icons';
import {Input} from '../../common/styled-components';
import {CategoricalSelector} from './custom-palette';

const StyledRow = styled.div.attrs({className: 'model-by-value__row'})`
  margin-bottom: 8px;
`;

const StyledRowLine = styled.div`
  display: flex;
  align-items: center;
  column-gap: 8px;
  margin-bottom: 4px;

  .model-by-value__select {
    flex: 0 0 110px;
    min-width: 110px;
  }

  .model-by-value__scale {
    flex: 0 0 64px;
    width: 64px;
  }

  /* The value picker is sized for the color palette editor; share the row instead. */
  .categorical-value-picker {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
  }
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

const StyledNote = styled.div`
  font-size: 11px;
  line-height: 1.4;
  margin-bottom: 8px;
  color: ${props => props.theme.subtextColor};
`;

const StyledScaleLabel = styled.div`
  flex: 1 1 0;
  font-size: 11px;
  color: ${props => props.theme.subtextColor};
`;

type Value = ScenegraphModelMapEntry['values'][number];

const toValues = (value: unknown): Value[] =>
  (Array.isArray(value) ? value : [value]).filter(item => item !== null && item !== undefined);

const blurOnEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Enter') {
    event.currentTarget.blur();
  }
};

export type ModelByValueEditorProps = {
  layer: Layer;
  onChange: (newVisConfig: Partial<LayerVisConfig>) => void;
};

/**
 * Assigns 3D models to the values of the layer's model field, one row per model. Values in no
 * row use the model they name themselves, or else the layer's model.
 */
export const ModelByValueEditor: React.FC<ModelByValueEditorProps> = ({layer, onChange}) => {
  const intl = useIntl();
  // The model channel's config keys exist on layers that define the channel.
  const {modelDomain, visConfig} = layer.config as Layer['config'] & {modelDomain: unknown};
  const {modelMap} = visConfig.modelRange as ScenegraphModelRange;
  const allValues = useMemo(() => toValues(modelDomain), [modelDomain]);
  const modelCount = layer.meta.modelCount ?? 0;

  const setModelMap = (newMap: ScenegraphModelMapEntry[]) =>
    onChange({modelRange: {modelMap: newMap}});
  const updateRow = (index: number, change: Partial<ScenegraphModelMapEntry>) =>
    setModelMap(modelMap.map((entry, i) => (i === index ? {...entry, ...change} : entry)));
  // A value belongs to one row: take it from the others.
  const setValues = (values: Value[], index: number) =>
    setModelMap(
      modelMap.map((entry, i) => ({
        ...entry,
        values: i === index ? values : entry.values.filter(value => !values.includes(value))
      }))
    );
  const addRow = () => {
    const unused = SCENEGRAPH_LAYER_MODELS.find(
      ({id}) => id !== visConfig.scenegraph && !modelMap.some(({model}) => model === id)
    );
    setModelMap([...modelMap, {values: [], model: (unused ?? SCENEGRAPH_LAYER_MODELS[0]).id}]);
  };

  return (
    <div className="model-by-value">
      <StyledNote>
        <FormattedMessage id="layer.3DModelByValueDescription" />
      </StyledNote>
      {modelCount > MAX_SCENEGRAPH_MODELS ? (
        <StyledNote role="status" className="model-by-value__limit">
          <FormattedMessage
            id="layer.3DModelByValueLimit"
            values={{count: modelCount, limit: MAX_SCENEGRAPH_MODELS}}
          />
        </StyledNote>
      ) : null}
      {modelMap.map(({values, model, url = '', scale = 1}, index) => (
        <StyledRow key={index}>
          <StyledRowLine>
            <div className="model-by-value__select">
              <ItemSelector
                selectedItems={SCENEGRAPH_LAYER_MODELS.find(({id}) => id === model)}
                options={SCENEGRAPH_LAYER_MODELS}
                displayOption="label"
                getOptionValue="id"
                multiSelect={false}
                searchable={false}
                onChange={id => updateRow(index, {model: String(id)})}
              />
            </div>
            <CategoricalSelector
              index={index}
              selectedValues={values as string[]}
              allValues={allValues as string[]}
              addColorMapValue={(selected, i) => setValues(toValues(selected), i)}
              removeColorMapValue={(removed, i) =>
                setValues(
                  values.filter(value => value !== removed),
                  i
                )
              }
              resetColorMapValue={i => setValues([], i)}
              selectRestColorMapValue={i =>
                setValues(
                  allValues.filter(
                    value =>
                      !modelMap.some((entry, row) => row !== i && entry.values.includes(value))
                  ),
                  i
                )
              }
            />
            <StyledIconButton
              type="button"
              aria-label={intl.formatMessage({id: 'layer.3DModelByValueRemove'})}
              onClick={() => setModelMap(modelMap.filter((_, i) => i !== index))}
            >
              <Trash height="14px" />
            </StyledIconButton>
          </StyledRowLine>
          <StyledRowLine>
            {model === CUSTOM_SCENEGRAPH_MODEL_ID ? (
              // Load the file once editing ends, not on every key.
              <Input
                key={`url-${url}`}
                type="text"
                defaultValue={url}
                placeholder="http://..."
                aria-label={intl.formatMessage({id: 'layer.3DModelURL'})}
                onKeyDown={blurOnEnter}
                onBlur={({target: {value}}) => {
                  if (value.trim() !== url) {
                    updateRow(index, {url: value.trim()});
                  }
                }}
              />
            ) : (
              <StyledScaleLabel>
                <FormattedMessage id="layer.3DModelByValueScale" />
              </StyledScaleLabel>
            )}
            <Input
              key={`scale-${scale}`}
              className="model-by-value__scale"
              type="number"
              min="0"
              step="any"
              defaultValue={scale}
              title={intl.formatMessage({id: 'layer.3DModelByValueScale'})}
              aria-label={intl.formatMessage({id: 'layer.3DModelByValueScale'})}
              onKeyDown={blurOnEnter}
              onBlur={({target}) => {
                const value = Number(target.value);
                if (!(value > 0)) {
                  target.value = String(scale);
                } else if (value !== scale) {
                  updateRow(index, {scale: value});
                }
              }}
            />
          </StyledRowLine>
        </StyledRow>
      ))}
      <StyledAddButton type="button" onClick={addRow}>
        <Add height="12px" />
        <FormattedMessage id="layer.3DModelByValueAdd" />
      </StyledAddButton>
    </div>
  );
};

export default ModelByValueEditor;
