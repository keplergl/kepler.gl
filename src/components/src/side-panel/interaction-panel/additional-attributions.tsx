// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useId, useState} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {FormattedMessage} from '@kepler.gl/localization';
import type {DatasetAttribution} from '@kepler.gl/types';
import {isAttributionUrl} from '@kepler.gl/utils';
import {Add, Edit, Info, Settings, Trash} from '../../common/icons';
import PanelHeaderActionFactory from '../panel-header-action';
import {
  Button,
  Input,
  PanelContent,
  PanelHeaderContent,
  PanelHeaderTitle,
  PanelLabel,
  StyledPanelHeader
} from '../../common/styled-components';

const PanelHeaderAction = PanelHeaderActionFactory();

const Header = styled(StyledPanelHeader)`
  width: 100%;
  border-block: 0;
  border-inline-end: 0;
  cursor: pointer;
  color: ${props => props.theme.panelHeaderIcon};

  &:hover {
    background-color: ${props => props.theme.panelBackgroundHover};
    color: ${props => props.theme.panelHeaderIconHover};
  }

  &:focus-visible {
    outline: 2px solid ${props => props.theme.activeColor};
    outline-offset: -2px;
  }
`;

const Content = styled(PanelContent)`
  display: grid;
  gap: 12px;
`;

const CreditList = styled.ul`
  display: grid;
  gap: 6px;
  list-style: none;
  margin: 0;
  padding: 0;
`;

const CreditRow = styled(StyledPanelHeader)`
  height: auto;
  min-height: 36px;
  gap: 4px;
  padding: 6px 8px;
`;

const CreditDetails = styled.div`
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  color: ${props => props.theme.textColor};
  font-size: 12px;
  line-height: 1.4;

  small {
    display: block;
    color: ${props => props.theme.labelColor};
    font-size: 11px;
  }
`;

const CreditAction = styled(PanelHeaderAction)`
  flex: 0 0 auto;

  button {
    padding: 4px;
  }
`;

const Form = styled.form`
  display: grid;
  gap: 10px;
`;

const CreditInput = styled(Input)`
  && {
    height: 28px;
  }
`;

const FormError = styled.span`
  display: block;
  margin-top: 4px;
  color: ${props => props.theme.errorColor};
  font-size: 11px;
`;

const FormActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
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
      <div>
        <PanelLabel htmlFor={id + '-label'}>
          <FormattedMessage id="interactions.attributionLabel" />
        </PanelLabel>
        <CreditInput
          id={id + '-label'}
          value={label}
          required
          onChange={event => setLabel(event.target.value)}
        />
      </div>
      <div>
        <PanelLabel htmlFor={id + '-url'}>
          <FormattedMessage id="interactions.attributionUrl" />
        </PanelLabel>
        <CreditInput
          id={id + '-url'}
          inputMode="url"
          value={link}
          aria-invalid={invalidUrl}
          aria-describedby={invalidUrl ? id + '-hint' : undefined}
          onChange={event => setLink(event.target.value)}
        />
        {invalidUrl && (
          <FormError id={id + '-hint'}>
            <FormattedMessage id="interactions.attributionUrlHint" />
          </FormError>
        )}
      </div>
      <FormActions>
        <Button small secondary={!credit} type="submit" disabled={!title || invalidUrl}>
          {credit ? null : <Add height="12px" aria-hidden="true" />}
          <FormattedMessage id={credit ? 'modal.button.save' : 'interactions.addAttribution'} />
        </Button>
        {credit && (
          <Button small secondary type="button" onClick={onCancel}>
            <FormattedMessage id="modal.button.defaultCancel" />
          </Button>
        )}
      </FormActions>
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
  const contentId = useId();
  return (
    <section>
      <Header
        as="button"
        type="button"
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        onClick={() => setOpen(!open)}
      >
        <PanelHeaderContent>
          <span className="icon">
            <Info height="16px" aria-hidden="true" />
          </span>
          <PanelHeaderTitle>
            <FormattedMessage id="interactions.additionalAttributions" />
          </PanelHeaderTitle>
        </PanelHeaderContent>
        <Settings height="16px" aria-hidden="true" />
      </Header>
      {open && (
        <Content id={contentId}>
          {credits.length > 0 && (
            <CreditList>
              {credits.map(credit => (
                <CreditRow as="li" key={creditKey(credit)} $active={credit === editing}>
                  <CreditDetails>
                    {credit.title}
                    {credit.url && <small>{credit.url}</small>}
                  </CreditDetails>
                  <CreditAction
                    flush
                    ariaLabel={intl.formatMessage({id: 'interactions.editAttribution'}, credit)}
                    onClick={() => setEditingKey(creditKey(credit))}
                    IconComponent={Edit}
                  />
                  <CreditAction
                    flush
                    ariaLabel={intl.formatMessage({id: 'interactions.removeAttribution'}, credit)}
                    onClick={() => {
                      if (credit === editing) setEditingKey(null);
                      onChange(credits.filter(item => item !== credit));
                    }}
                    IconComponent={Trash}
                  />
                </CreditRow>
              ))}
            </CreditList>
          )}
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
        </Content>
      )}
    </section>
  );
}
