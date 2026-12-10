// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES, DEFAULT_TEXT_LABEL, LAYER_TEXT_CONFIGS} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {Field, LayerTextLabel} from '@kepler.gl/types';
import React, {memo, useRef, useState} from 'react';
import styled from 'styled-components';

import FieldSelectorFactory from '../../common/field-selector';
import {Add, ArrowDown, ArrowRight} from '../../common/icons';
import ItemSelector from '../../common/item-selector/item-selector';
import RangeSliderFactory from '../../common/range-slider';
import {
  Button,
  PanelLabel,
  SBFlexboxItem,
  SidePanelSection,
  SpaceBetweenFlexbox
} from '../../common/styled-components';
import Switch from '../../common/switch';
import ColorSelectorFactory, {ColorBlock} from './color-selector';
import LayerConfigGroupFactory from './layer-config-group';

const SwitchWrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
`;

const RowButton = styled(Button).attrs({link: true, small: true, type: 'button'})`
  width: 100%;
  justify-content: flex-start;
  text-align: left;
  padding: 6px 0;
  color: ${props => props.theme.textColor};
  &:focus-visible {
    outline: 2px solid ${props => props.theme.activeColor};
    outline-offset: -2px;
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
  margin: 0 6px;
`;

const EditorContent = styled.div`
  padding-left: 12px;
`;

type TextLabelPanelProps = {
  id?: string;
  fields: Field[];
  enableAngleField?: boolean;
  textLabel: LayerTextLabel[];
  updateLayerTextLabel: (idx: number | 'all', prop: string, value: any) => void;
};

function EditorSection({title, children}: {title: string; children: React.ReactNode}) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ArrowDown : ArrowRight;
  return (
    <>
      <RowButton aria-expanded={open} onClick={() => setOpen(!open)}>
        <Chevron height="12px" />
        <FormattedMessage id={title} />
      </RowButton>
      {open ? children : null}
    </>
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
    id,
    fields,
    angleFields,
    onChange
  }: {
    label: LayerTextLabel;
    id: string;
    fields: Field[];
    angleFields: Field[];
    onChange: (prop: keyof LayerTextLabel, value: unknown) => void;
  }) {
    return (
      <EditorContent>
        <SidePanelSection>
          <FieldSelector
            fields={fields}
            value={label.field?.name}
            onSelect={field => onChange('field', field)}
            erasable
          />
        </SidePanelSection>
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
            <FormattedMessage id="panel.text.fontColor" />
          </PanelLabel>
          <ColorSelector
            colorSets={[{selectedColor: label.color, setColor: v => onChange('color', v)}]}
          />
        </SidePanelSection>
        <EditorSection title="layer.appearance">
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
        </EditorSection>
        <EditorSection title="annotationManager.textPlacement">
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
        </EditorSection>
      </EditorContent>
    );
  }

  const TextLabelPanel = memo(function TextLabelPanel({
    id,
    fields,
    enableAngleField,
    textLabel,
    updateLayerTextLabel
  }: TextLabelPanelProps) {
    const [selected, setSelected] = useState<number | 'add' | null>(null);
    const addButton = useRef<HTMLButtonElement>(null);
    const fieldNames = [
      ...new Set(textLabel.flatMap(label => (label.field ? [label.field.name] : [])))
    ];
    const angleFields = enableAngleField
      ? fields.filter(({type}) => type === ALL_FIELD_TYPES.integer || type === ALL_FIELD_TYPES.real)
      : [];

    const selectFields = (selection: Field[]) => {
      if (textLabel.length === 1 && !textLabel[0].field && selection.length === 1) {
        // Reassign the last cleared label without discarding its style.
        setSelected(0);
        updateLayerTextLabel(0, 'field', selection[0]);
        return;
      }
      const selectedNames = new Set(selection.map(field => field.name));
      const kept = textLabel.filter(label => label.field && selectedNames.has(label.field.name));
      if (selection.some(field => !fieldNames.includes(field.name))) {
        // The reducer keeps existing instances in order, then appends new fields.
        setSelected(kept.length);
      } else if (typeof selected === 'number') {
        const nextIndex = kept.indexOf(textLabel[selected]);
        setSelected(nextIndex < 0 ? null : nextIndex);
      }
      updateLayerTextLabel('all', 'fields', selection);
    };

    const addField = (field: Field) => {
      const empty = textLabel.findIndex(label => !label.field);
      const index = empty < 0 ? textLabel.length : empty;
      setSelected(index);
      updateLayerTextLabel(index, 'field', field);
      addButton.current?.focus();
    };

    return (
      <LayerConfigGroup label="panel.text.label">
        <FieldSelector
          fields={fields}
          value={fieldNames}
          onSelect={selected => selectFields((selected ?? []) as Field[])}
          multiSelect
          closeOnSelect={false}
        />
        {fieldNames.length ? (
          <SwitchWrapper>
            <PanelLabel htmlFor={`${id}-textCollisionEnabled`}>
              <FormattedMessage id="panel.text.collisionEnabled" />
            </PanelLabel>
            <Switch
              checked={Boolean(textLabel[0]?.collisionEnabled)}
              id={`${id}-textCollisionEnabled`}
              onChange={() =>
                updateLayerTextLabel('all', 'collisionEnabled', !textLabel[0]?.collisionEnabled)
              }
            />
          </SwitchWrapper>
        ) : null}
        <Button
          ref={addButton}
          link
          small
          type="button"
          aria-expanded={selected === 'add'}
          onClick={() => setSelected(selected === 'add' ? null : 'add')}
        >
          <Add height="12px" />
          <FormattedMessage id="panel.text.addMoreLabel" />
        </Button>
        {selected === 'add' ? (
          <SidePanelSection>
            <FieldSelector
              fields={fields}
              onSelect={field => field && addField(field as Field)}
              erasable={false}
            />
          </SidePanelSection>
        ) : null}
        {textLabel.map((label, index) => {
          if (!label.field) return null;
          const open = index === selected;
          const Chevron = open ? ArrowDown : ArrowRight;
          const name =
            fields.find(field => field.name === label.field?.name)?.displayName ||
            label.field.displayName ||
            label.field.name;
          return (
            <div key={`${index}-${label.field.name}`}>
              <RowButton aria-expanded={open} onClick={() => setSelected(open ? null : index)}>
                <Chevron height="12px" />
                <FieldName title={name}>{name}</FieldName>
                <Swatch as="span" aria-hidden="true" backgroundcolor={label.color} />
                {label.size} px
              </RowButton>
              {open ? (
                <LabelEditor
                  id={`${id}-textBackgroundEnabled-${index}`}
                  label={label}
                  fields={fields}
                  angleFields={angleFields}
                  onChange={(prop, value) => {
                    if (prop === 'field' && !value) setSelected(null);
                    updateLayerTextLabel(index, prop, value);
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </LayerConfigGroup>
    );
  });
  return TextLabelPanel;
}

export default TextLabelPanelFactory;
