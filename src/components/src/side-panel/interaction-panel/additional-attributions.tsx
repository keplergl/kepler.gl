// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useId, useState} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {FormattedMessage} from '@kepler.gl/localization';
import type {DatasetAttribution} from '@kepler.gl/types';
import {isAttributionUrl} from '@kepler.gl/utils';
import {ArrowDown, ArrowRight, Edit, Info, Trash} from '../../common/icons';
import {
  Button,
  Input,
  PanelContent,
  PanelHeaderContent,
  PanelHeaderTitle,
  PanelLabel,
  StyledPanelHeader
} from '../../common/styled-components';

const Header = styled(StyledPanelHeader)`
  width: 100%;
  cursor: pointer;
  color: ${props => props.theme.labelColor};
`;

const CreditRow = styled.div`
  display: flex;
  gap: 4px;
  align-items: center;
  margin-bottom: 8px;
  > span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    color: ${props => props.theme.subtextColor};
  }
`;

const Form = styled.form`
  display: grid;
  gap: 6px;
  label {
    margin-bottom: 0;
  }
`;

function CreditForm({
  credit,
  onSave,
  onCancel
}: {
  credit?: DatasetAttribution;
  onSave: (credit: DatasetAttribution) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [label, setLabel] = useState(credit?.title || '');
  const [link, setLink] = useState(credit?.url || '');
  const title = label.trim();
  const enteredUrl = link.trim();
  // A bare hostname can include a numeric port.
  const hasScheme = /^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(enteredUrl);
  const url = enteredUrl && !hasScheme ? `https://${enteredUrl.replace(/^\/\//, '')}` : enteredUrl;
  const invalidUrl = Boolean(url && !isAttributionUrl(url));
  return (
    <Form
      onSubmit={event => {
        event.preventDefault();
        if (!title || invalidUrl) return;
        onSave({title, url: url || null});
        setLabel('');
        setLink('');
      }}
    >
      <PanelLabel htmlFor={id + '-label'}>
        <FormattedMessage id="interactions.attributionLabel" />
      </PanelLabel>
      <Input
        id={id + '-label'}
        value={label}
        required
        onChange={event => setLabel(event.target.value)}
      />
      <PanelLabel htmlFor={id + '-url'}>
        <FormattedMessage id="interactions.attributionUrl" />
      </PanelLabel>
      <Input
        id={id + '-url'}
        inputMode="url"
        value={link}
        aria-invalid={invalidUrl}
        aria-describedby={invalidUrl ? id + '-hint' : undefined}
        onChange={event => setLink(event.target.value)}
      />
      {invalidUrl && (
        <span id={id + '-hint'}>
          <FormattedMessage id="interactions.attributionUrlHint" />
        </span>
      )}
      <div>
        <Button small type="submit" disabled={!title || invalidUrl}>
          <FormattedMessage id={credit ? 'modal.button.save' : 'interactions.addAttribution'} />
        </Button>
        {credit && (
          <Button small secondary type="button" onClick={onCancel}>
            <FormattedMessage id="modal.button.defaultCancel" />
          </Button>
        )}
      </div>
    </Form>
  );
}

const creditKey = ({title, url}: DatasetAttribution) => JSON.stringify([title, url]);

export default function AdditionalAttributions({
  credits = [],
  onChange
}: {
  credits?: DatasetAttribution[];
  onChange: (value: DatasetAttribution[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const editing = credits.find(credit => creditKey(credit) === editingKey);
  const intl = useIntl();
  const Arrow = open ? ArrowDown : ArrowRight;
  return (
    <section>
      <Header as="button" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <PanelHeaderContent>
          <span className="icon">
            <Info height="16px" />
          </span>
          <PanelHeaderTitle>
            <FormattedMessage id="interactions.additionalAttributions" />
          </PanelHeaderTitle>
        </PanelHeaderContent>
        <Arrow height="12px" />
      </Header>
      {open && (
        <PanelContent>
          {credits.map(credit => (
            <CreditRow key={creditKey(credit)}>
              <span>
                {credit.title}
                {credit.url && <small>{credit.url}</small>}
              </span>
              <Button
                small
                secondary
                type="button"
                aria-label={intl.formatMessage({id: 'interactions.editAttribution'}, credit)}
                onClick={() => setEditingKey(creditKey(credit))}
              >
                <Edit height="14px" />
              </Button>
              <Button
                small
                secondary
                type="button"
                aria-label={intl.formatMessage({id: 'interactions.removeAttribution'}, credit)}
                onClick={() => {
                  if (credit === editing) setEditingKey(null);
                  onChange(credits.filter(item => item !== credit));
                }}
              >
                <Trash height="14px" />
              </Button>
            </CreditRow>
          ))}
          <CreditForm
            key={editing ? creditKey(editing) : 'new'}
            credit={editing}
            onCancel={() => setEditingKey(null)}
            onSave={credit => {
              onChange(
                editing
                  ? credits.map(item => (item === editing ? credit : item))
                  : [...credits, credit]
              );
              setEditingKey(null);
            }}
          />
        </PanelContent>
      )}
    </section>
  );
}
