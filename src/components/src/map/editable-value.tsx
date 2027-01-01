// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useId, useRef, useState} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {formatCellInput, parseCellInput} from '@kepler.gl/table';
import {Field} from '@kepler.gl/types';
import {Input} from '../common/styled-components';

const StyledValueInput = styled(Input)`
  height: 24px;
  font-size: 11px;
  padding: 2px 6px;

  &:hover {
    cursor: text;
  }
  &[aria-invalid='true'] {
    border-color: ${props => props.theme.errorColor};
  }
`;

const StyledError = styled.div`
  color: ${props => props.theme.errorColor};
  font-size: 10px;
  margin-top: 2px;
  white-space: normal;
`;

type EditableValueProps = {
  label: string;
  field: Field;
  value: unknown;
  /** Whether the column can store the value. */
  isAccepted: (value: unknown) => boolean;
  onChange: (value: unknown) => void;
};

/** Text input for one dataset cell. Commits on Enter or blur, and Escape restores the value. */
export default function EditableValue({
  label,
  field,
  value,
  isAccepted,
  onChange
}: EditableValueProps) {
  const intl = useIntl();
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [isInvalid, setIsInvalid] = useState(false);
  const isCancelled = useRef(false);
  const saved = formatCellInput(value, field) ?? '';

  const reset = () => {
    setDraft(null);
    setIsInvalid(false);
  };

  const onBlur = () => {
    if (isCancelled.current || draft === null || draft === saved) {
      isCancelled.current = false;
      reset();
      return;
    }
    const parsed = parseCellInput(draft, field);
    if ('error' in parsed || !isAccepted(parsed.value)) {
      setIsInvalid(true);
      return;
    }
    reset();
    onChange(parsed.value);
  };

  return (
    <>
      <StyledValueInput
        secondary
        type="text"
        value={draft ?? saved}
        aria-label={label}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? errorId : undefined}
        onChange={event => {
          setDraft(event.target.value);
          setIsInvalid(false);
        }}
        onBlur={onBlur}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') {
            event.stopPropagation();
            isCancelled.current = true;
          }
          if (event.key === 'Escape' || event.key === 'Enter') {
            const input = event.currentTarget;
            input.blur();
            // Keep focus inside the map, where the undo shortcut listens.
            input.closest<HTMLElement>('.kepler-gl')?.focus({preventScroll: true});
          }
        }}
      />
      {isInvalid ? (
        <StyledError id={errorId} role="alert">
          {intl.formatMessage({id: 'mapPopover.invalidValue'}, {type: field.type})}
        </StyledError>
      ) : null}
    </>
  );
}
