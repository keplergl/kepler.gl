// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES, DEFAULT_TEXT_LABEL, LAYER_TEXT_CONFIGS} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {Field, LayerTextLabel} from '@kepler.gl/types';
import React, {memo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import styled from 'styled-components';
import {useIntl} from 'react-intl';

import FieldSelectorFactory from '../../common/field-selector';
import {Add, Delete, Settings} from '../../common/icons';
import ItemSelector from '../../common/item-selector/item-selector';
import RangeSliderFactory from '../../common/range-slider';
import {
  Button,
  ButtonGroup,
  Input,
  PanelLabel,
  SBFlexboxItem,
  SidePanelSection,
  SpaceBetweenFlexbox
} from '../../common/styled-components';
import Switch from '../../common/switch';
import ColorSelectorFactory, {ColorBlock} from './color-selector';
import LayerConfigGroupFactory from './layer-config-group';

const Toolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
`;

const SwitchWrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  label {
    margin-bottom: 0;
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

const LabelRow = styled.div<{$active: boolean}>`
  display: flex;
  margin-bottom: 4px;
  background: ${props => (props.$active ? props.theme.inputBgdHover : props.theme.inputBgd)};
  border-left: 3px solid ${props => (props.$active ? props.theme.activeColor : 'transparent')};

  button {
    min-width: 0;
    height: 32px;
    padding: 0 8px;
    color: ${props => (props.$active ? props.theme.textColorHl : props.theme.textColor)};
  }
  button:first-child {
    flex: 1;
    text-align: left;
    gap: 8px;
  }
  button:hover,
  button:focus-visible {
    background: ${props => props.theme.inputBgdHover};
    color: ${props => props.theme.textColorHl};
  }
  button:focus-visible {
    outline: 2px solid ${props => props.theme.activeColor};
    outline-offset: -2px;
  }
  button svg {
    margin: 0;
    flex: none;
  }
`;

const FieldName = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Swatch = styled(ColorBlock)`
  flex: none;
  width: 12px;
  height: 12px;
  box-shadow: 0 0 0 1px ${props => props.theme.panelBorderColor};
`;

const SectionButtons = styled(ButtonGroup)`
  margin: 10px 0;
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

const FontControls = styled(SidePanelSection)`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: end;
  position: relative;

  .color-selector__dropdown {
    position: absolute;
    left: 0;
    right: 0;
  }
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
  const query = search.trim().toLowerCase();
  const results = fields.filter(
    field =>
      fieldTitle(field).toLowerCase().includes(query) || field.name.toLowerCase().includes(query)
  );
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
    fields,
    angleFields,
    onChange
  }: {
    label: LayerTextLabel;
    section: string;
    id: string;
    fields: Field[];
    angleFields: Field[];
    onChange: (prop: keyof LayerTextLabel, value: unknown) => void;
  }) {
    if (section === 'effectManager.effects') {
      return (
        <>
          <SidePanelSection>
            <PanelLabel>
              <FormattedMessage id="panel.text.outlineWidth" />
            </PanelLabel>
            <RangeSlider
              {...LAYER_TEXT_CONFIGS.outlineWidth}
              value1={label.outlineWidth}
              onChange={v => onChange('outlineWidth', v[1])}
            />
          </SidePanelSection>
          {label.outlineWidth > 0 ? (
            <SidePanelSection>
              <PanelLabel>
                <FormattedMessage id="panel.text.outlineColor" />
              </PanelLabel>
              <ColorSelector
                useOpacity
                colorSets={[
                  {
                    selectedColor: label.outlineColor,
                    setColor: v => onChange('outlineColor', v)
                  }
                ]}
              />
            </SidePanelSection>
          ) : null}
          <SwitchWrapper>
            <PanelLabel htmlFor={id}>
              <FormattedMessage id="panel.text.backgroundColor" />
            </PanelLabel>
            <Switch
              checked={label.background}
              id={id}
              onChange={() => onChange('background', !label.background)}
            />
          </SwitchWrapper>
          {label.background ? (
            <SidePanelSection>
              <ColorSelector
                useOpacity
                colorSets={[
                  {
                    selectedColor: label.backgroundColor ?? [0, 0, 0, 255],
                    setColor: v => onChange('backgroundColor', v)
                  }
                ]}
              />
            </SidePanelSection>
          ) : null}
        </>
      );
    }
    if (section === 'annotationManager.textPlacement') {
      return (
        <>
          <SidePanelSection>
            <SpaceBetweenFlexbox>
              <SBFlexboxItem>
                <PanelLabel>
                  <FormattedMessage id="panel.text.textAnchor" />
                </PanelLabel>
                <ItemSelector
                  {...LAYER_TEXT_CONFIGS.textAnchor}
                  selectedItems={label.anchor}
                  onChange={v => onChange('anchor', v)}
                />
              </SBFlexboxItem>
              <SBFlexboxItem>
                <PanelLabel>
                  <FormattedMessage id="panel.text.alignment" />
                </PanelLabel>
                <ItemSelector
                  {...LAYER_TEXT_CONFIGS.textAlignment}
                  selectedItems={label.alignment}
                  onChange={v => onChange('alignment', v)}
                />
              </SBFlexboxItem>
            </SpaceBetweenFlexbox>
          </SidePanelSection>
          {angleFields.length ? (
            <SidePanelSection>
              <PanelLabel>
                <FormattedMessage id="panel.text.angleField" />
              </PanelLabel>
              <FieldSelector
                fields={angleFields}
                value={label.angleField}
                onSelect={field => onChange('angleField', (field as Field | null)?.name ?? null)}
                erasable
              />
            </SidePanelSection>
          ) : null}
        </>
      );
    }

    return (
      <>
        <FontControls>
          <div>
            <PanelLabel>
              <FormattedMessage id="chartPanel.field" />
            </PanelLabel>
            <FieldSelector
              fields={fields}
              value={label.field?.name}
              onSelect={field => onChange('field', field)}
              showToken={false}
              erasable={false}
            />
          </div>
          <div>
            <PanelLabel>
              <FormattedMessage id="panel.text.fontColor" />
            </PanelLabel>
            <ColorSelector
              colorSets={[{selectedColor: label.color, setColor: v => onChange('color', v)}]}
            />
          </div>
        </FontControls>
        <SidePanelSection>
          <PanelLabel>
            <FormattedMessage id="panel.text.fontSize" />
          </PanelLabel>
          <RangeSlider
            {...LAYER_TEXT_CONFIGS.fontSize}
            value1={label.size}
            onChange={v => onChange('size', v[1])}
          />
        </SidePanelSection>
        <SidePanelSection>
          <PanelLabel>
            <FormattedMessage id="panel.text.fontWeight" />
          </PanelLabel>
          <RangeSlider
            {...LAYER_TEXT_CONFIGS.fontWeight}
            value1={label.weight ?? DEFAULT_TEXT_LABEL.weight}
            onChange={v => onChange('weight', v[1])}
          />
        </SidePanelSection>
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
    const intl = useIntl();
    const [selected, setSelected] = useState<number | null>(null);
    const [adding, setAdding] = useState(false);
    const [section, setSection] = useState(sections[0]);
    const addButton = useRef<HTMLButtonElement>(null);
    const currentFields = textLabel.flatMap(label => (label.field ? [label.field] : []));
    const angleFields = enableAngleField
      ? fields.filter(({type}) => type === ALL_FIELD_TYPES.integer || type === ALL_FIELD_TYPES.real)
      : [];
    const finishAdding = () => {
      // Restore keyboard focus once the toolbar has replaced the field checklist.
      flushSync(() => setAdding(false));
      addButton.current?.focus();
    };

    const addLabels = (picked: Field[]) => {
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

    const removeLabel = (index: number) => {
      if (selected === index) setSelected(null);
      else if (selected !== null && index < selected) setSelected(selected - 1);
      updateLayerTextLabel(index, 'field', null);
      addButton.current?.focus();
    };

    return (
      <LayerConfigGroup label="panel.text.label">
        {adding ? (
          <AddLabels
            id={id}
            fields={fields}
            textLabel={textLabel}
            onAdd={addLabels}
            onCancel={finishAdding}
          />
        ) : (
          <>
            <Toolbar>
              <Button
                ref={addButton}
                secondary
                small
                type="button"
                disabled={!fields.length}
                onClick={() => setAdding(true)}
              >
                <Add height="12px" />
                <FormattedMessage id="panel.text.addMoreLabel" />
              </Button>
              {currentFields.length > 0 && (
                <SwitchWrapper>
                  <PanelLabel htmlFor={`${id}-textCollisionEnabled`}>
                    <FormattedMessage id="panel.text.collisionEnabled" />
                  </PanelLabel>
                  <Switch
                    id={`${id}-textCollisionEnabled`}
                    checked={Boolean(textLabel[0].collisionEnabled)}
                    onChange={() =>
                      updateLayerTextLabel(
                        'all',
                        'collisionEnabled',
                        !textLabel[0].collisionEnabled
                      )
                    }
                  />
                </SwitchWrapper>
              )}
            </Toolbar>
            {textLabel.map((label, index) => {
              if (!label.field) return null;
              const name = fieldTitle(
                fields.find(field => field.name === label.field?.name) ?? label.field
              );
              const remove = intl.formatMessage(
                {id: 'layerVisConfigs.donut.remove'},
                {field: name}
              );
              const active = selected === index;
              return (
                <LabelRow key={`${index}-${label.field.name}`} $active={active}>
                  <Button
                    type="button"
                    link
                    small
                    aria-expanded={active}
                    aria-controls={active ? `${id}-label-settings` : undefined}
                    onClick={() => setSelected(active ? null : index)}
                  >
                    <Swatch as="span" aria-hidden="true" backgroundcolor={label.color} />
                    <FieldName title={name}>{name}</FieldName>
                    {label.size} px
                    <Settings height="14px" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    small
                    link
                    title={remove}
                    aria-label={remove}
                    onClick={() => removeLabel(index)}
                  >
                    <Delete height="16px" aria-hidden="true" />
                  </Button>
                </LabelRow>
              );
            })}
            {selected !== null && textLabel[selected]?.field && (
              <div id={`${id}-label-settings`}>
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
                  key={`${selected}-${textLabel[selected].field.name}-${section}`}
                  section={section}
                  id={`${id}-textBackgroundEnabled-${selected}`}
                  label={textLabel[selected]}
                  fields={fields}
                  angleFields={angleFields}
                  onChange={(prop, value) => updateLayerTextLabel(selected, prop, value)}
                />
              </div>
            )}
          </>
        )}
      </LayerConfigGroup>
    );
  });
  return TextLabelPanel;
}

export default TextLabelPanelFactory;
