// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES, DEFAULT_TEXT_LABEL, LAYER_TEXT_CONFIGS} from '@kepler.gl/constants';
import {getTextLabelFields} from '@kepler.gl/layers';
import {FormattedMessage} from '@kepler.gl/localization';
import {Field, LayerTextLabel, RGBAColor} from '@kepler.gl/types';
import isEqual from 'es-toolkit/compat/isEqual';
import fuzzy from 'fuzzy';
import React, {memo, useId, useRef, useState} from 'react';
import styled from 'styled-components';
import {useIntl} from 'react-intl';

import FieldSelectorFactory from '../../common/field-selector';
import {Add, Edit, Trash, VertThreeDots} from '../../common/icons';
import {ItemSelector} from '../../common/item-selector/item-selector';
import RangeSliderFactory from '../../common/range-slider';
import {Button, ButtonGroup, PanelLabel, SidePanelSection} from '../../common/styled-components';
import {getInertAttribute} from '../../common/inert-attribute';
import Switch from '../../common/switch';
import ColorSelectorFactory from './color-selector';
import LayerConfigGroupFactory from './layer-config-group';
import LabelPlacementPicker from './label-placement-picker';

// Keep both actions on the group heading, outside the collapsible editor.
const LabelGroup = styled.div<{$hasLabels: boolean}>`
  > .layer-config-group {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    row-gap: 8px;
    > .layer-config-group__header {
      margin-bottom: 0;
      cursor: ${props => (props.$hasLabels ? 'pointer' : 'default')};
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

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  padding-left: 4px;
  color: ${props => props.theme.textColor};
  font-size: ${props => props.theme.layerConfigGroupLabelLabelFontSize};
  button {
    width: 26px;
    height: 26px;
    padding: 0;
    color: ${props => props.theme.textColor};
    &:first-of-type {
      margin-left: auto;
    }
    &:hover {
      color: ${props => props.theme.textColorHl};
    }
    &:last-child {
      margin-right: -4px;
    }
    svg {
      margin: 0;
    }
  }
`;

const SwitchWrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  > label {
    margin-bottom: 0;
    color: ${props => props.theme.textColor};
    text-transform: none;
    cursor: pointer;
  }
  .kg-checkbox__label:has(input:focus-visible)::before {
    outline: 2px solid ${props => props.theme.activeColor};
    outline-offset: 2px;
  }
`;

const LabelRow = styled.div`
  display: flex;
  align-items: center;
  background-color: ${props => props.theme.inputBgd};
  border-radius: ${props => props.theme.panelBorderRadius};

  > :first-child {
    flex: 1;
    min-width: 0;
  }
  &:hover {
    background: ${props => props.theme.inputBgdHover};
  }
  .item-selector__dropdown {
    &,
    &:hover,
    &:active {
      background: transparent;
      border: 0;
      box-shadow: none;
    }
  }
  > button {
    flex: 0 0 28px;
    height: ${props => props.theme.inputBoxHeight};
    border: 0;
    color: ${props => props.theme.textColor};
    padding: 0;
    &:hover {
      color: ${props => props.theme.textColorHl};
    }
    &:last-child:hover {
      color: ${props => props.theme.errorColor};
    }
    svg {
      margin: 0;
    }
  }
  @media (hover: hover) and (pointer: fine) {
    &:not(:hover):not(:has(:focus-visible)) > button {
      opacity: 0;
      pointer-events: none;
    }
  }
`;

const FieldName = styled.span`
  ${props => props.theme.dropdownListAnchor};
  padding: 0 12px;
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

  ${SwitchWrapper} + & {
    margin-top: 10px;
  }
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
`;

const ColorControl = styled.div`
  justify-self: end;
  .color-selector__dropdown {
    position: absolute;
    inset-inline: 0;
  }
`;

const OverlapSetting = styled(SwitchWrapper)`
  border-top: 1px solid ${props => props.theme.panelBorderColor};
  padding-top: 10px;
  margin-top: 12px;
`;

type TextLabelPanelProps = {
  id?: string;
  aboveAlignment?: 'top' | 'bottom';
  fields: Field[];
  enableAngleField?: boolean;
  textLabel: LayerTextLabel[];
  updateLayerTextLabel: (idx: number | 'all', prop: string, value: any) => void;
};

const sections = ['panel.text.font', 'effectManager.effects', 'annotationManager.textPlacement'];
const fieldTitle = (field: Field) => field.displayName || field.name;

function searchFields(search: string, fields: readonly Field[]) {
  const query = search.trim();
  if (!query) return fields;
  // fuzzy.filter only reads the input array, but its declaration requires a mutable array.
  const searchableFields = fields as Field[];
  const byTitle = fuzzy.filter(query, searchableFields, {extract: fieldTitle});
  const byName = fuzzy.filter(query, searchableFields, {extract: field => field.name});
  return Array.from(new Set([...byTitle, ...byName].map(match => match.original)));
}

// Use the array index for edits. The same field can be styled more than once,
// and a saved config may contain empty slots between assigned fields.
function labelOptions(textLabel: LayerTextLabel[], fields: Field[]) {
  const counts = new Map<string, number>();
  const labels = textLabel.flatMap(({field}, index) => {
    const labelFields = getTextLabelFields(field);
    if (!labelFields.length) return [];
    const name = labelFields
      .map(labelField => fieldTitle(fields.find(f => f.name === labelField.name) ?? labelField))
      .join(', ');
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
  replacementFields,
  onReplace,
  onSelect,
  onRemove
}: {
  options: LabelOption[];
  active: LabelOption;
  replacementFields: Field[];
  onReplace: (field: Field) => void;
  onSelect: (index: number) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const [replacing, setReplacing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const editTitle = intl.formatMessage({id: 'panel.text.changeField'}, {field: active.title});
  const removeTitle = intl.formatMessage({id: 'panel.text.removeLabel'}, {field: active.title});

  return (
    <LabelRow>
      {replacing ? (
        <LabelFieldPicker
          fields={replacementFields}
          onSelect={onReplace}
          onClose={() => {
            setReplacing(false);
            editButton.current?.focus();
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
      {replacementFields.length > 0 && (
        <Button
          ref={editButton}
          type="button"
          link
          title={editTitle}
          aria-label={editTitle}
          aria-haspopup="dialog"
          aria-expanded={replacing}
          onClick={() => setReplacing(true)}
        >
          <Edit height="16px" aria-hidden="true" />
        </Button>
      )}
      <Button type="button" link aria-label={removeTitle} title={removeTitle} onClick={onRemove}>
        <Trash height="16px" aria-hidden="true" />
      </Button>
    </LabelRow>
  );
}

function LabelFieldPicker({
  fields,
  onSelect,
  onClose
}: {
  fields: Field[];
  onSelect: (field: Field) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  return (
    <div
      onKeyDownCapture={event => {
        // Kepler's typeahead requires an arrow key to highlight a match before Enter.
        // Accept a single result directly when the choice is unambiguous.
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        const query = (event.target as HTMLInputElement).value;
        if (typeof query !== 'string') return;
        const matches = searchFields(query, fields);
        if (matches.length === 1) {
          event.preventDefault();
          event.stopPropagation();
          onSelect(matches[0]);
          onClose();
        }
      }}
    >
      <ItemSelector
        intl={intl}
        multiSelect={false}
        showDropdownOnMount
        dismissOnTab
        placeholder="placeholder.selectField"
        options={fields}
        displayOption={fieldTitle}
        getOptionValue={field => field}
        searchOptions={searchFields}
        onChange={field => {
          if (field) onSelect(field as Field);
        }}
        onBlur={onClose}
      />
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
    aboveAlignment,
    onChange
  }: {
    label: LayerTextLabel;
    section: string;
    id: string;
    angleFields: Field[];
    aboveAlignment: 'top' | 'bottom';
    onChange: (prop: keyof LayerTextLabel, value: unknown) => void;
  }) {
    const colorRow = (
      prop: 'color' | 'outlineColor' | 'backgroundColor',
      labelId: string,
      disabled = false
    ) => {
      const selectedColor = label[prop] ?? ([0, 0, 0, 255] as RGBAColor);
      const captionId = `${id}-${prop}-label`;
      return (
        <SettingRow
          $wide={prop !== 'color'}
          role="group"
          aria-labelledby={captionId}
          aria-disabled={disabled}
        >
          <PanelLabel id={captionId}>
            <FormattedMessage id={labelId} />
          </PanelLabel>
          <ColorControl inert={getInertAttribute(disabled)}>
            {/* Close the palette when the effect is turned off. */}
            <ColorSelector
              key={disabled ? 'disabled' : 'enabled'}
              disabled={disabled}
              useOpacity={prop !== 'color'}
              colorSets={[{selectedColor, setColor: v => onChange(prop, v)}]}
            />
          </ColorControl>
        </SettingRow>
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
          {colorRow('outlineColor', 'panel.text.outlineColor', !(label.outlineWidth > 0))}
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
          {colorRow('backgroundColor', 'panel.text.backgroundColor', !label.background)}
        </>
      );
    }
    if (section === 'annotationManager.textPlacement') {
      return (
        <>
          <SettingRow $wide>
            <PanelLabel id={`${id}-position`}>
              <FormattedMessage id="panel.text.position.label" />
            </PanelLabel>
            <LabelPlacementPicker
              labelledBy={`${id}-position`}
              anchor={label.anchor}
              alignment={label.alignment}
              aboveAlignment={aboveAlignment}
              onChange={(anchor, alignment) => {
                if (anchor !== label.anchor) onChange('anchor', anchor);
                if (alignment !== label.alignment) onChange('alignment', alignment);
              }}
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
        {colorRow('color', 'panel.text.fontColor')}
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
    aboveAlignment = 'top',
    fields,
    enableAngleField,
    textLabel,
    updateLayerTextLabel
  }: TextLabelPanelProps) {
    const intl = useIntl();
    const uniqueId = useId();
    const panelId = id ? `${id}-${uniqueId}` : uniqueId;
    const [selected, setSelected] = useState(0);
    const [adding, setAdding] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [section, setSection] = useState(sections[0]);
    const addButton = useRef<HTMLButtonElement>(null);
    const options = labelOptions(textLabel, fields);
    const active = options.find(option => option.index === selected) ?? options[0];
    const addTitle = intl.formatMessage({id: 'panel.text.addMoreLabel'});
    const toggleTitle = intl.formatMessage({
      id: expanded ? 'panel.text.hideSettings' : 'panel.text.showSettings'
    });
    const toggleSettings = () => setExpanded(open => !open);
    const angleFields = enableAngleField
      ? fields.filter(({type}) => type === ALL_FIELD_TYPES.integer || type === ALL_FIELD_TYPES.real)
      : [];
    const finishAdding = () => {
      setAdding(false);
      addButton.current?.focus();
    };

    const addLabel = (field: Field) => {
      // Reuse a cleared slot so the label keeps its styling.
      const empty = textLabel.findIndex(label => !label.field);
      const index = empty < 0 ? textLabel.length : empty;
      // A converted layer or older map can have a generic, unstyled placeholder.
      // Use the layer's first-label defaults there, and preserve customized slots.
      if (!textLabel.length || isEqual(textLabel, [DEFAULT_TEXT_LABEL])) {
        updateLayerTextLabel('all', 'fields', [field]);
      } else {
        updateLayerTextLabel(index, 'field', field);
      }
      setSelected(index);
      setSection(sections[0]);
      setExpanded(true);
    };

    const removeLabel = () => {
      // Clearing a field splices its slot unless it was the last label.
      const position = options.indexOf(active);
      const next = options[position + 1];
      setSelected(next ? next.index - 1 : options[position - 1]?.index ?? 0);
      updateLayerTextLabel(active.index, 'field', null);
      if (options.length === 1) {
        setExpanded(false);
        addButton.current?.focus();
      }
    };

    return (
      <LabelGroup
        $hasLabels={Boolean(active)}
        onClick={event => {
          if (active && (event.target as Element).closest('.layer-config-group__header')) {
            toggleSettings();
          }
        }}
      >
        <LayerConfigGroup label="panel.text.label">
          <HeaderActions>
            {active && <span>({options.length})</span>}
            <Button
              ref={addButton}
              link
              small
              type="button"
              disabled={!fields.length}
              title={addTitle}
              aria-label={addTitle}
              aria-haspopup="dialog"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              <Add height="14px" aria-hidden="true" />
            </Button>
            {active && (
              <Button
                link
                type="button"
                title={toggleTitle}
                aria-label={toggleTitle}
                aria-expanded={expanded}
                onClick={toggleSettings}
              >
                <VertThreeDots height="18px" aria-hidden="true" />
              </Button>
            )}
          </HeaderActions>
          {adding ? (
            <LabelFieldPicker fields={fields} onSelect={addLabel} onClose={finishAdding} />
          ) : active && expanded ? (
            <div>
              <LabelPicker
                options={options}
                active={active}
                replacementFields={fields.filter(({name}) => {
                  const current = textLabel[active.index].field;
                  // Any field can replace a grouped label.
                  return Array.isArray(current) || name !== current?.name;
                })}
                onReplace={field => updateLayerTextLabel(active.index, 'field', field)}
                onSelect={setSelected}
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
                aboveAlignment={aboveAlignment}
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
