// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {FormEvent, useCallback, useState} from 'react';
import styled from 'styled-components';

import {FormattedMessage} from '@kepler.gl/localization';

import {Button, InputLight, TextAreaLight} from '../styled-components';

const StyledForm = styled.form`
  background-color: ${props => props.theme.headerCellBackground};
  box-shadow: 0 10px 18px 0 rgb(0 0 0 / 36%);
  color: ${props => props.theme.textColorLT};
  font-size: 12px;
  padding: 20px;
  width: 360px;

  label {
    display: block;
    margin-bottom: 12px;
  }

  textarea {
    font-family: monospace;
  }

  .calculated-column__help {
    color: ${props => props.theme.subtextColorLT};
    margin-bottom: 12px;
  }

  .calculated-column__error {
    color: ${props => props.theme.errorColor};
    margin-bottom: 12px;
    max-height: 120px;
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
`;

export type CalculatedColumnFormProps = {
  /** Rejects with a message to show when the column can't be calculated. */
  onSubmit: (name: string, expression: string) => Promise<void>;
};

/** Form for a new column whose values come from a SQL expression. */
const CalculatedColumnForm: React.FC<CalculatedColumnFormProps> = ({onSubmit}) => {
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const [isCalculating, setIsCalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = Boolean(name.trim() && expression.trim()) && !isCalculating;

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!canSubmit) return;
      setIsCalculating(true);
      setError(null);
      try {
        await onSubmit(name, expression);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setIsCalculating(false);
      }
    },
    [canSubmit, expression, name, onSubmit]
  );

  return (
    <StyledForm className="calculated-column-form" onSubmit={handleSubmit}>
      <label>
        <FormattedMessage id="modal.dataTable.columnName" />
        <InputLight
          type="text"
          value={name}
          autoFocus
          onChange={event => setName(event.target.value)}
        />
      </label>
      <label>
        <FormattedMessage id="modal.dataTable.sqlExpression" />
        <TextAreaLight
          rows={4}
          value={expression}
          spellCheck={false}
          onChange={event => setExpression(event.target.value)}
        />
      </label>
      <div className="calculated-column__help">
        <FormattedMessage id="modal.dataTable.sqlExpressionHelp" />
      </div>
      {error ? (
        <div className="calculated-column__error" role="alert">
          {error}
        </div>
      ) : null}
      <Button type="submit" cta disabled={!canSubmit}>
        <FormattedMessage
          id={isCalculating ? 'modal.dataTable.calculating' : 'modal.dataTable.addColumn'}
        />
      </Button>
    </StyledForm>
  );
};

export default CalculatedColumnForm;
