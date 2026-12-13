// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES, DEFAULT_TEXT_LABEL, LAYER_TEXT_CONFIGS} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {Field, LayerTextLabel, RGBAColor} from '@kepler.gl/types';
import {rgbToHex} from '@kepler.gl/utils';
import React, {memo, useId, useRef, useState} from 'react';
import styled from 'styled-components';
import {useIntl} from 'react-intl';

import {ContextMenuList} from '../../common/context-menu';
import FieldSelectorFactory from '../../common/field-selector';
import {Add, Overflow, Replace, Trash} from '../../common/icons';
import {ItemSelector} from '../../common/item-selector/item-selector';
import Portaled from '../../common/portaled';
import RangeSliderFactory from '../../common/range-slider';
import {
  Button,
  ButtonGroup,
  Input,
  PanelLabel,
  SidePanelSection
} from '../../common/styled-components';
import Switch from '../../common/switch';
import ColorSelectorFactory from './color-selector';
import LayerConfigGroupFactory from './layer-config-group';

// Put the count and Add action on the existing group heading's row.
const LabelGroup = styled.div`
  > .layer-config-group {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    row-gap: 8px;
    > .layer-config-group__header {
      margin-bottom: 0;
    }
    > .layer-config-group__content {
      display: contents;
      > :not(:first-child) {
        grid-column: 1 / -1;
        min-width: 0;
      }
    }
  }
  button:focus-visible,
  .item-selector:focus-visible {
    outline: 2px solid ${props => props.theme.activeColor};
    outline-offset: -2px;
  }
`;

const Toolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
`;

const HeaderActions = styled(Toolbar)`
  padding-left: 4px;
  color: ${props => props.theme.textColor};
  font-size: ${props => props.theme.layerConfigGroupLabelLabelFontSize};
  button {
    margin-left: auto;
    padding-right: 0;
    color: ${props => props.theme.activeColor};
  }
`;

const SwitchWrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  label {
    margin-bottom: 0;
    color: ${props => props.theme.textColor};
    text-transform: none;
    cursor: pointer;
  }
  .kg-checkbox:focus-within {
    outline: 2px solid ${props => props.theme.activeColor};
  }
`;

const FieldChoices = styled.div`
  max-height: 180px;
  overflow-y: auto;
  margin: 6px 0 10px;
  ${props => props.theme.dropdownScrollBar}
  .kg-checkbox {
    margin-left: 0;
    padding: 5px 8px;
    &:hover,
    &:focus-within {
      background: ${props => props.theme.inputBgdHover};
    }
  }
  .kg-checkbox__label {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: ${props => props.theme.textColor};
    padding-left: 26px;
  }
`;

const LabelRow = styled.div`
  display: flex;
  align-items: center;
  background-color: ${props => props.theme.inputBgd};
  border-radius: ${props => props.theme.panelBorderRadius};
  color: ${props => props.theme.textColorHl};

  .item-selector {
    flex: 1;
    min-width: 0;
  }
  .item-selector__dropdown .list__item__anchor,
  > span {
    font-weight: 500;
    font-size: ${props => props.theme.selectFontSize};
    color: ${props => props.theme.textColorHl};
  }
  > span {
    padding: 0 12px;
  }
  button {
    width: 34px;
    height: ${props => props.theme.inputBoxHeight};
    border-left: 1px solid ${props => props.theme.panelBorderColor};
    color: ${props => props.theme.textColor};
    padding: 0;
    &:hover {
      background: ${props => props.theme.inputBgdHover};
      color: ${props => props.theme.textColorHl};
    }
    svg {
      margin: 0;
      transform: rotate(90deg);
    }
  }
`;

const FieldName = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const SectionButtons = styled(ButtonGroup)`
  margin: 6px 0 12px;
  flex-wrap: wrap;
  button {
    flex: 1;
    padding: 7px 3px;
    color: ${props => props.theme.textColor};
    border-radius: 0;
    border-bottom: 2px solid ${props => props.theme.panelBorderColor};
  }
  button[aria-pressed='true'] {
    color: ${props => props.theme.textColorHl};
    border-bottom-color: ${props => props.theme.activeColor};
  }
`;

const SettingRow = styled(SidePanelSection)<{$wide?: boolean}>`
  display: grid;
  grid-template-columns: ${props => (props.$wide ? '35%' : '24%')} minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  position: relative;

  > label {
    margin-bottom: 0;
    overflow-wrap: anywhere;
    text-transform: none;
    color: ${props => props.theme.textColor};
  }
  .kg-range-slider__input {
    margin-right: -6px;
    text-align: center;
  }
  .color-selector__selector {
    justify-content: flex-start;
    gap: 8px;
    .color-selector__selector__label {
      color: ${props => props.theme.textColor};
    }
  }
  .color-selector__dropdown {
    position: absolute;
    left: 0;
    right: 0;
  }
`;

const OverlapSetting = styled(SwitchWrapper)`
  border-top: 1px solid ${props => props.theme.panelBorderColor};
  padding-top: 10px;
  margin-top: 12px;
`;

type TextLabelPanelProps = {
  id?: string;
  fields: Field[];
  enableAngleField?: boolean;
  textLabel: LayerTextLabel[];
  updateLayerTextLabel: (idx: number | 'all', prop: string, value: any) => void;
};

const sections = ['panel.text.font', 'effectManager.effects', 'annotationManager.textPlacement'];
const fieldTitle = (field: Field) => field.displayName || field.name;

function searchFields(search: string, fields: Field[]) {
  const query = search.trim().toLowerCase();
  return fields.filter(
    field =>
      fieldTitle(field).toLowerCase().includes(query) || field.name.toLowerCase().includes(query)
  );
}

// Use the array index for edits. The same field can be styled more than once,
// and a saved config may contain empty slots between assigned fields.
function labelOptions(textLabel: LayerTextLabel[], fields: Field[]) {
  const counts = new Map<string, number>();
  const labels = textLabel.flatMap(({field}, index) => {
    if (!field) return [];
    const name = fieldTitle(fields.find(f => f.name === field.name) ?? field);
    const occurrence = (counts.get(name) ?? 0) + 1;
    counts.set(name, occurrence);
    return [{index, name, occurrence}];
  });
  return labels.map(({index, name, occurrence}) => ({
    index,
    // Keep repeated fields distinguishable when a long title is truncated.
    title: counts.get(name) === 1 ? name : `${occurrence}. ${name}`
  }));
}

type LabelOption = ReturnType<typeof labelOptions>[number];

function LabelPicker({
  options,
  active,
  fields,
  onSelect,
  onChangeField,
  onRemove
}: {
  options: LabelOption[];
  active: LabelOption;
  fields: Field[];
  onSelect: (index: number) => void;
  onChangeField: (field: Field) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const [menu, setMenu] = useState<'actions' | 'field' | null>(null);
  const actions = useRef<HTMLButtonElement>(null);
  const actionsLabel = intl.formatMessage({id: 'panel.text.labelActions'}, {field: active.title});

  return (
    <LabelRow>
      {menu === 'field' ? (
        <ItemSelector
          key="fields"
          intl={intl}
          multiSelect={false}
          showDropdownOnMount
          dismissOnTab
          placeholder="panel.text.changeField"
          options={fields}
          displayOption={fieldTitle}
          getOptionValue={field => field}
          searchOptions={searchFields}
          onChange={field => {
            if (field) onChangeField(field as Field);
          }}
          onBlur={() => {
            setMenu(null);
            actions.current?.focus();
          }}
        />
      ) : options.length > 1 ? (
        <ItemSelector
          intl={intl}
          multiSelect={false}
          showArrow
          dismissOnTab
          searchable={options.length > 5}
          options={options}
          selectedItems={active}
          displayOption="title"
          getOptionValue="index"
          filterOption="title"
          onChange={index => {
            if (typeof index === 'number') onSelect(index);
          }}
        />
      ) : (
        <FieldName title={active.title}>{active.title}</FieldName>
      )}
      <Button
        ref={actions}
        type="button"
        link
        aria-expanded={menu === 'actions'}
        aria-label={actionsLabel}
        title={actionsLabel}
        onClick={() => setMenu('actions')}
      >
        <Overflow height="18px" aria-hidden="true" />
      </Button>
      <Portaled isOpened={menu === 'actions'} onClose={() => setMenu(null)}>
        <ContextMenuList
          items={[
            {
              className: 'text-label__change-field',
              labelId: 'panel.text.changeField',
              Icon: Replace,
              iconHeight: '16px',
              disabled: !fields.length,
              onClick: () => setMenu('field')
            },
            {
              className: 'text-label__remove',
              labelId: 'panel.text.removeLabel',
              Icon: Trash,
              iconHeight: '16px',
              destructive: true,
              onClick: () => {
                setMenu(null);
                onRemove();
              }
            }
          ]}
        />
      </Portaled>
    </LabelRow>
  );
}

function AddLabels({
  id,
  fields,
  textLabel,
  onAdd,
  onCancel
}: Pick<TextLabelPanelProps, 'id' | 'fields' | 'textLabel'> & {
  onAdd: (fields: Field[]) => void;
  onCancel: () => void;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const results = searchFields(search, fields);
  const byName = new Map(fields.map(field => [field.name, field]));
  const picked = names
    .map(name => byName.get(name))
    .filter((field): field is Field => Boolean(field));
  const existing = new Set(textLabel.map(label => label.field?.name));
  const toggle = (name: string) =>
    setNames(names.includes(name) ? names.filter(n => n !== name) : [...names, name]);

  return (
    <div
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <Input
        autoFocus
        aria-label={intl.formatMessage({id: 'panel.text.search'})}
        placeholder={intl.formatMessage({id: 'panel.text.search'})}
        value={search}
        onChange={event => setSearch(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && results.length === 1) {
            event.preventDefault();
            toggle(results[0].name);
          }
        }}
      />
      <FieldChoices
        onKeyDown={event => {
          if (event.key === 'Enter' && picked.length) {
            event.preventDefault();
            onAdd(picked);
          }
        }}
      >
        {!results.length && (
          <PanelLabel>
            <FormattedMessage id="panel.text.noMatches" />
          </PanelLabel>
        )}
        {results.map(field => (
          <Switch
            type="checkbox"
            key={field.name}
            id={`${id}-label-choice-${field.fieldIdx}`}
            checked={names.includes(field.name)}
            onChange={() => toggle(field.name)}
            label={
              <>
                <FieldName title={fieldTitle(field)}>{fieldTitle(field)}</FieldName>
                {existing.has(field.name) && (
                  <small>
                    <FormattedMessage id="panel.text.addAgain" />
                  </small>
                )}
              </>
            }
          />
        ))}
      </FieldChoices>
      <Toolbar>
        <Button type="button" small link onClick={onCancel}>
          <FormattedMessage id="modal.button.defaultCancel" />
        </Button>
        <Button type="button" small disabled={!picked.length} onClick={() => onAdd(picked)}>
          <FormattedMessage id="chartPanel.add" /> ({picked.length})
        </Button>
      </Toolbar>
    </div>
  );
}

TextLabelPanelFactory.deps = [
  RangeSliderFactory,
  LayerConfigGroupFactory,
  FieldSelectorFactory,
  ColorSelectorFactory
];

function TextLabelPanelFactory(
  RangeSlider: ReturnType<typeof RangeSliderFactory>,
  LayerConfigGroup: ReturnType<typeof LayerConfigGroupFactory>,
  FieldSelector: ReturnType<typeof FieldSelectorFactory>,
  ColorSelector: ReturnType<typeof ColorSelectorFactory>
): React.ComponentType<TextLabelPanelProps> {
  function LabelEditor({
    label,
    section,
    id,
    angleFields,
    onChange
  }: {
    label: LayerTextLabel;
    section: string;
    id: string;
    angleFields: Field[];
    onChange: (prop: keyof LayerTextLabel, value: unknown) => void;
  }) {
    const intl = useIntl();
    const color = (prop: 'color' | 'outlineColor' | 'backgroundColor') => {
      const selectedColor = label[prop] ?? ([0, 0, 0, 255] as RGBAColor);
      return (
        <ColorSelector
          useOpacity={prop !== 'color'}
          colorSets={[
            {selectedColor, label: rgbToHex(selectedColor), setColor: v => onChange(prop, v)}
          ]}
        />
      );
    };

    if (section === 'effectManager.effects') {
      return (
        <>
          <SettingRow $wide>
            <PanelLabel htmlFor={`${id}-outline-value1`}>
              <FormattedMessage id="panel.text.outlineWidth" />
            </PanelLabel>
            <RangeSlider
              {...LAYER_TEXT_CONFIGS.outlineWidth}
              inputIdPrefix={`${id}-outline`}
              value1={label.outlineWidth}
              onChange={v => onChange('outlineWidth', v[1])}
            />
          </SettingRow>
          {label.outlineWidth > 0 && (
            <SettingRow $wide>
              <PanelLabel>
                <FormattedMessage id="panel.text.outlineColor" />
              </PanelLabel>
              {color('outlineColor')}
            </SettingRow>
          )}
          <SwitchWrapper>
            <PanelLabel htmlFor={`${id}-background`}>
              <FormattedMessage id="mapLayers.background" />
            </PanelLabel>
            <Switch
              checked={label.background}
              id={`${id}-background`}
              onChange={() => onChange('background', !label.background)}
            />
          </SwitchWrapper>
          {label.background && (
            <SettingRow $wide>
              <PanelLabel>
                <FormattedMessage id="layer.fillColor" />
              </PanelLabel>
              {color('backgroundColor')}
            </SettingRow>
          )}
        </>
      );
    }
    if (section === 'annotationManager.textPlacement') {
      return (
        <>
          <SettingRow $wide>
            <PanelLabel>
              <FormattedMessage id="panel.text.textAnchor" />
            </PanelLabel>
            <ItemSelector
              intl={intl}
              {...LAYER_TEXT_CONFIGS.textAnchor}
              showArrow
              dismissOnTab
              selectedItems={label.anchor}
              onChange={v => onChange('anchor', v)}
            />
          </SettingRow>
          <SettingRow $wide>
            <PanelLabel>
              <FormattedMessage id="panel.text.alignment" />
            </PanelLabel>
            <ItemSelector
              intl={intl}
              {...LAYER_TEXT_CONFIGS.textAlignment}
              showArrow
              dismissOnTab
              selectedItems={label.alignment}
              onChange={v => onChange('alignment', v)}
            />
          </SettingRow>
          {angleFields.length > 0 && (
            <SettingRow $wide>
              <PanelLabel>
                <FormattedMessage id="panel.text.angleField" />
              </PanelLabel>
              <FieldSelector
                fields={angleFields}
                value={label.angleField}
                onSelect={field => onChange('angleField', (field as Field | null)?.name ?? null)}
                erasable
                showToken={false}
              />
            </SettingRow>
          )}
        </>
      );
    }

    return (
      <>
        <SettingRow>
          <PanelLabel>
            <FormattedMessage id="panel.text.fontColor" />
          </PanelLabel>
          {color('color')}
        </SettingRow>
        <SettingRow>
          <PanelLabel htmlFor={`${id}-size-value1`}>
            <FormattedMessage id="panel.text.fontSize" />
          </PanelLabel>
          <RangeSlider
            {...LAYER_TEXT_CONFIGS.fontSize}
            inputIdPrefix={`${id}-size`}
            value1={label.size}
            onChange={v => onChange('size', v[1])}
          />
        </SettingRow>
        <SettingRow>
          <PanelLabel htmlFor={`${id}-weight-value1`}>
            <FormattedMessage id="panel.text.fontWeight" />
          </PanelLabel>
          <RangeSlider
            {...LAYER_TEXT_CONFIGS.fontWeight}
            inputIdPrefix={`${id}-weight`}
            value1={label.weight ?? DEFAULT_TEXT_LABEL.weight}
            onChange={v => onChange('weight', v[1])}
          />
        </SettingRow>
      </>
    );
  }

  const TextLabelPanel = memo(function TextLabelPanel({
    id,
    fields,
    enableAngleField,
    textLabel,
    updateLayerTextLabel
  }: TextLabelPanelProps) {
    const uniqueId = useId();
    const panelId = id ?? uniqueId;
    const [selected, setSelected] = useState(0);
    const [adding, setAdding] = useState(false);
    const [section, setSection] = useState(sections[0]);
    const addButton = useRef<HTMLButtonElement>(null);
    const options = labelOptions(textLabel, fields);
    const active = options.find(option => option.index === selected) ?? options[0];
    const angleFields = enableAngleField
      ? fields.filter(({type}) => type === ALL_FIELD_TYPES.integer || type === ALL_FIELD_TYPES.real)
      : [];
    const finishAdding = () => {
      setAdding(false);
      addButton.current?.focus();
    };

    const addLabels = (picked: Field[]) => {
      const currentFields = textLabel.flatMap(label => (label.field ? [label.field] : []));
      const currentNames = new Set(currentFields.map(field => field.name));
      if (picked.length > 1 && picked.every(field => !currentNames.has(field.name))) {
        // Bulk selection keeps existing labels in order and appends the new fields.
        updateLayerTextLabel('all', 'fields', [...currentFields, ...picked]);
        setSelected(currentFields.length);
      } else {
        // A bulk update deduplicates field names. Use individual slots for repeated fields,
        // and reuse a cleared slot so reassigning its field preserves its style.
        const empty = textLabel.findIndex(label => !label.field);
        const first = empty < 0 ? textLabel.length : empty;
        updateLayerTextLabel(first, 'field', picked[0]);
        const next = Math.max(first + 1, textLabel.length);
        picked.slice(1).forEach((field, i) => updateLayerTextLabel(next + i, 'field', field));
        setSelected(first);
      }
      setSection(sections[0]);
      finishAdding();
    };

    const removeLabel = () => {
      // Clearing a field splices its slot unless it was the last label.
      const position = options.indexOf(active);
      const next = options[position + 1];
      setSelected(next ? next.index - 1 : options[position - 1]?.index ?? 0);
      updateLayerTextLabel(active.index, 'field', null);
      if (options.length === 1) addButton.current?.focus();
    };

    return (
      <LabelGroup>
        <LayerConfigGroup label="panel.text.label">
          <HeaderActions>
            {options.length > 1 && <span>({options.length})</span>}
            <Button
              ref={addButton}
              link
              small
              type="button"
              disabled={!fields.length}
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              <Add height="12px" aria-hidden="true" />
              <FormattedMessage id="panel.text.addMoreLabel" />
            </Button>
          </HeaderActions>
          {adding ? (
            <AddLabels
              id={panelId}
              fields={fields}
              textLabel={textLabel}
              onAdd={addLabels}
              onCancel={finishAdding}
            />
          ) : active ? (
            <div>
              <LabelPicker
                options={options}
                active={active}
                fields={fields}
                onSelect={setSelected}
                onChangeField={field => updateLayerTextLabel(active.index, 'field', field)}
                onRemove={removeLabel}
              />
              <SectionButtons>
                {sections.map(title => (
                  <Button
                    key={title}
                    link
                    type="button"
                    small
                    aria-pressed={section === title}
                    onClick={() => setSection(title)}
                  >
                    <FormattedMessage id={title} />
                  </Button>
                ))}
              </SectionButtons>
              <LabelEditor
                key={`${active.index}-${active.title}-${section}`}
                section={section}
                id={`${panelId}-label-${active.index}`}
                label={textLabel[active.index]}
                angleFields={angleFields}
                onChange={(prop, value) => updateLayerTextLabel(active.index, prop, value)}
              />
              <OverlapSetting>
                <PanelLabel htmlFor={`${panelId}-textCollisionEnabled`}>
                  <FormattedMessage id="panel.text.collisionEnabled" />
                </PanelLabel>
                <Switch
                  id={`${panelId}-textCollisionEnabled`}
                  checked={Boolean(textLabel[0].collisionEnabled)}
                  onChange={() =>
                    updateLayerTextLabel('all', 'collisionEnabled', !textLabel[0].collisionEnabled)
                  }
                />
              </OverlapSetting>
            </div>
          ) : null}
        </LayerConfigGroup>
      </LabelGroup>
    );
  });
  return TextLabelPanel;
}

export default TextLabelPanelFactory;
