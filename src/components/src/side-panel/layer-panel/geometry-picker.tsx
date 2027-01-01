// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {MouseEvent, useMemo} from 'react';
import classNames from 'classnames';
import styled from 'styled-components';

import {FormattedMessage} from '@kepler.gl/localization';

import FieldTokenFactory from '../../common/field-token';
import ItemSelector from '../../common/item-selector/item-selector';
import {classList} from '../../common/item-selector/dropdown-list';
import {GeometryOption} from './geometry-options';

// A search box only helps when the list does not fit in the dropdown.
const MIN_SEARCHABLE_OPTIONS = 8;

export type GeometryPickerProps = {
  datasetOptions: GeometryOption[];
  manualOptions: GeometryOption[];
  selected: GeometryOption | null;
  onSelect: (option: GeometryOption) => void;
};

type GeometryOptionListProps = {
  options: GeometryOption[];
  selectedItems: GeometryOption[];
  selectionIndex: number | null;
  onOptionSelected: (option: GeometryOption, event: MouseEvent) => void;
};

const StyledGeometryPicker = styled.div`
  .item-selector__dropdown {
    padding: 0 6px;
  }
`;

const StyledList = styled.div`
  ${props => props.theme.dropdownList};
  background-color: ${props => props.theme.dropdownListBgd};
  border-top: 1px solid ${props => props.theme.dropdownListBorderTop};

  .geometry-picker__description {
    color: ${props => props.theme.textColor};
    font-size: 11px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    padding-left: 3px;
  }

  // The list is as narrow as the input, so wrap long column names.
  .geometry-picker__text,
  .list__item__anchor {
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .list__item.selected .list__item__anchor,
  .list__item:hover .geometry-picker__description,
  .list__item.hover .geometry-picker__description,
  .list__item.selected .geometry-picker__description {
    color: ${props => props.theme.textColorHl};
  }
`;

const StyledOption = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;

  .geometry-picker__text {
    min-width: 0;
  }

  .list__item__anchor {
    display: block;
    line-height: 1.4;
  }
`;

const StyledToken = styled.div`
  flex-shrink: 0;
  line-height: 0;
  margin-right: ${props => props.theme.fieldTokenRightMargin}px;
`;

const getOptionValue = (option: GeometryOption) => option;
const getOptionLabel = (option: GeometryOption) => option.label;
const matchesQuery = (query: string, {label, description}: GeometryOption) =>
  `${label} ${description || ''}`.toLowerCase().includes(query.trim().toLowerCase());

GeometryPickerFactory.deps = [FieldTokenFactory];

function GeometryPickerFactory(FieldToken: ReturnType<typeof FieldTokenFactory>) {
  const GeometryOptionItem = ({
    value,
    showDescription
  }: {
    value: GeometryOption;
    showDescription?: boolean;
  }) => (
    <StyledOption title={value.description ? `${value.label}: ${value.description}` : value.label}>
      {value.fieldType ? (
        <StyledToken>
          <FieldToken type={value.fieldType} />
        </StyledToken>
      ) : null}
      <div className="geometry-picker__text">
        <span className={classList.listItemAnchor}>{value.label}</span>
        {showDescription && value.description ? (
          <div className="geometry-picker__description">{value.description}</div>
        ) : null}
      </div>
    </StyledOption>
  );

  const GeometryOptionList = ({
    options,
    selectedItems,
    selectionIndex,
    onOptionSelected
  }: GeometryOptionListProps) => {
    const onSelect = (event: MouseEvent, option: GeometryOption) => {
      event.preventDefault();
      // Mouse presses select on mousedown, like the other dropdowns. A click without
      // a press comes from an assistive technology.
      const isPress = event.type === 'mousedown' && event.button === 0;
      if (isPress || (event.type === 'click' && !event.detail)) {
        onOptionSelected(option, event);
      }
    };
    const renderOption = (option: GeometryOption) => (
      <div
        key={option.id}
        className={classNames(classList.listItem, {
          hover: selectionIndex !== null && options[selectionIndex] === option,
          selected: selectedItems.some(({id}) => id === option.id)
        })}
        onMouseDown={event => onSelect(event, option)}
        onClick={event => onSelect(event, option)}
      >
        {/* The columns of both ends take too many lines here, so the tooltip shows them. */}
        <GeometryOptionItem value={option} showDescription={!option.isCombined} />
      </div>
    );
    const datasetOptions = options.filter(({columns}) => columns);
    const manualOptions = options.filter(({columns}) => !columns);

    return (
      <StyledList className={classList.list}>
        {datasetOptions.length ? (
          <div className={manualOptions.length ? classList.listSection : undefined}>
            <div className={classList.listHeader}>
              <FormattedMessage id="layer.geometryFromDataset" />
            </div>
            {datasetOptions.map(renderOption)}
          </div>
        ) : null}
        {manualOptions.length ? (
          <div>
            <div className={classList.listHeader}>
              <FormattedMessage id="layer.geometryManual" />
            </div>
            {manualOptions.map(renderOption)}
          </div>
        ) : null}
      </StyledList>
    );
  };

  const GeometryPicker: React.FC<GeometryPickerProps & {'aria-labelledby'?: string}> = ({
    datasetOptions,
    manualOptions,
    selected,
    onSelect,
    'aria-labelledby': ariaLabelledBy
  }) => {
    const options = useMemo(
      () => [...datasetOptions, ...manualOptions],
      [datasetOptions, manualOptions]
    );
    return (
      <StyledGeometryPicker className="geometry-picker">
        <ItemSelector
          selectedItems={selected}
          options={options}
          multiSelect={false}
          erasable={false}
          showArrow
          searchable={options.length >= MIN_SEARCHABLE_OPTIONS}
          isError={!selected}
          placeholder="placeholder.selectGeometry"
          getOptionValue={getOptionValue}
          displayOption={getOptionLabel}
          filterOption={matchesQuery}
          onChange={onSelect}
          aria-labelledby={ariaLabelledBy}
          DropDownLineItemRenderComponent={GeometryOptionItem}
          DropDownRenderComponent={GeometryOptionList}
        />
      </StyledGeometryPicker>
    );
  };

  return GeometryPicker;
}

export default GeometryPickerFactory;
