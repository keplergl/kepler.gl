// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {FC, useId, useRef, useState} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';

import {EDITABLE_FIELD_TYPES} from '@kepler.gl/table';
import {hasOwnProperty} from '@kepler.gl/utils';
import {ItemSelector} from '../item-selector/item-selector';
import {Button} from '../styled-components';

export type UploadColumn = {
  name: string;
  /** Type the column has now. */
  type: string;
  detectedType: string;
  /** The type was chosen here, even if it is the same as the detected one. */
  isChosen: boolean;
  /** Original values, before they were converted to a type. */
  samples: string[];
  /** Values that did not fit the chosen type. */
  invalidCount: number;
};

type ColumnTypeEditorProps = {
  columns: UploadColumn[];
  /** Receives the chosen types, by column name. Other columns use their detected type. */
  onApply: (fieldTypes: Record<string, string>) => void;
  onCancel: () => void;
};

const Editor = styled.div.attrs({
  className: 'column-type-editor'
})`
  position: relative;
  padding: 8px;
  border-top: 1px solid ${props => props.theme.selectBorderColorLT};
`;

const Columns = styled.div`
  max-height: 220px;
  overflow-y: auto;
`;

const ColumnRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;

  .item-selector {
    flex-shrink: 0;
    width: 112px;
  }
`;

const ColumnText = styled.div`
  flex: 1;
  min-width: 0;
`;

const ColumnName = styled.div`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 500;
  color: ${props => props.theme.textColorLT};
`;

const ColumnSamples = styled(ColumnName)`
  font-size: 11px;
  font-weight: 400;
  color: ${props => props.theme.subtextColorLT};
`;

const ColumnWarning = styled.div`
  font-size: 11px;
  line-height: 14px;
  color: #9a5b00;
`;

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
`;

const getTypeLabel = (type: string) => `${type.charAt(0).toUpperCase()}${type.slice(1)}`;

const isEditableType = (type: string) => (EDITABLE_FIELD_TYPES as readonly string[]).includes(type);

function getTypeOptions(detectedType: string) {
  const types: readonly string[] = EDITABLE_FIELD_TYPES;
  return (isEditableType(detectedType) ? types : [detectedType, ...types]).map(id => ({
    id,
    label: getTypeLabel(id)
  }));
}

const ColumnTypeEditor: FC<ColumnTypeEditorProps> = ({columns, onApply, onCancel}) => {
  const intl = useIntl();
  const editorId = useId();
  const escapeFromDropdown = useRef(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const typeOf = ({name, type}: UploadColumn) => (hasOwnProperty(draft, name) ? draft[name] : type);
  // Picking the detected type is a choice too. It reads the whole column again as that type, which
  // corrects a date format that was detected wrong. Types such as H3 can only be detected.
  const isChosen = (column: UploadColumn) =>
    (column.isChosen || hasOwnProperty(draft, column.name)) && isEditableType(typeOf(column));
  const isChanged = (column: UploadColumn) =>
    typeOf(column) !== column.type || isChosen(column) !== column.isChosen;

  const apply = () =>
    onApply(
      Object.fromEntries(columns.filter(isChosen).map(column => [column.name, typeOf(column)]))
    );

  return (
    <Editor
      role="group"
      aria-label={intl.formatMessage({id: 'fileUploader.columnTypes'})}
      onKeyDownCapture={event => {
        // The portaled menu handles Escape on keydown. The dialog closes on keyup.
        if (event.key === 'Escape') {
          escapeFromDropdown.current = !event.currentTarget.contains(event.target as Node);
        }
      }}
      onKeyUp={event => {
        if (event.key === 'Escape' && escapeFromDropdown.current) event.stopPropagation();
      }}
    >
      <Columns>
        {columns.map((column, index) => {
          const {name, detectedType, samples, invalidCount} = column;
          const options = getTypeOptions(detectedType);
          const selected = options.find(({id}) => id === typeOf(column));
          const samplesText = samples.join(', ');
          return (
            <ColumnRow key={name}>
              <ColumnText>
                <ColumnName id={`${editorId}-${index}`} title={name}>
                  {name}
                </ColumnName>
                {samplesText ? (
                  <ColumnSamples title={samplesText}>{samplesText}</ColumnSamples>
                ) : null}
                {invalidCount && typeOf(column) === column.type ? (
                  <ColumnWarning>
                    {intl.formatMessage(
                      {id: 'fileUploader.unconvertedValues'},
                      {count: invalidCount}
                    )}
                  </ColumnWarning>
                ) : null}
              </ColumnText>
              <span id={`${editorId}-${index}-type`} hidden>
                {selected?.label}
              </span>
              <ItemSelector
                intl={intl}
                aria-labelledby={`${editorId}-${index} ${editorId}-${index}-type`}
                selectedItems={selected}
                options={options}
                displayOption="label"
                getOptionValue="id"
                multiSelect={false}
                searchable={false}
                erasable={false}
                inputTheme="light"
                size="small"
                onChange={type => setDraft(prev => ({...prev, [name]: type}))}
              />
            </ColumnRow>
          );
        })}
      </Columns>
      <Actions>
        <Button type="button" link small onClick={onCancel}>
          {intl.formatMessage({id: 'modal.button.defaultCancel'})}
        </Button>
        <Button type="button" cta small disabled={!columns.some(isChanged)} onClick={apply}>
          {intl.formatMessage({id: 'fileUploader.applyColumnTypes'})}
        </Button>
      </Actions>
    </Editor>
  );
};

export default ColumnTypeEditor;
