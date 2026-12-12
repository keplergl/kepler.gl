// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback} from 'react';
import classnames from 'classnames';
import styled from 'styled-components';
import {media} from '@kepler.gl/styles';
import {FormattedMessage, useIntl} from 'react-intl';
import {LoadingMethod} from './load-data-modal';

const ModalTab = styled.div`
  align-items: flex-end;
  display: flex;
  border-bottom: 1px solid #d8d8d8;
  margin-bottom: 32px;
  justify-content: space-between;

  .load-data-modal__tab__inner {
    display: flex;
    flex-wrap: wrap;
    column-gap: 32px;
    overflow-wrap: anywhere;
    width: 100%;

    ${media.portable`column-gap: 16px;`};
  }

  .load-data-modal__tab__item.active {
    color: ${props => props.theme.textColorLT};
    border-bottom: 3px solid ${props => props.theme.textColorLT};
    font-weight: 500;
  }

  ${media.portable`
    font-size: 12px;
  `};
`;

const StyledLoadDataModalTabItem = styled.div`
  border-bottom: 3px solid transparent;
  cursor: pointer;
  padding: 16px 0;
  font-size: 14px;
  font-weight: 400;
  color: ${props => props.theme.subtextColorLT};

  ${media.portable`
    font-size: 12px;
  `};

  &:hover {
    color: ${props => props.theme.textColorLT};
  }
`;

const noop = () => {
  return;
};

const FullLabel = styled.span`
  ${media.portable`display: none;`};
`;

const ShortLabel = styled.span`
  display: none;
  ${media.portable`display: inline;`};
`;

// Tabs can supply a compact translation by appending "Short" to their message ID.
export function ModalTabLabel({id, defaultMessage}: {id: string; defaultMessage?: string}) {
  const {messages} = useIntl();
  const fullLabel = <FormattedMessage id={id} defaultMessage={defaultMessage} />;
  const shortId = `${id}Short`;
  return messages[shortId] ? (
    <>
      <FullLabel>{fullLabel}</FullLabel>
      <ShortLabel>
        <FormattedMessage id={shortId} />
      </ShortLabel>
    </>
  ) : (
    fullLabel
  );
}

interface ModalTabItemProps {
  currentMethod?: string;
  method: LoadingMethod;
  toggleMethod: (method: LoadingMethod) => void;
}

interface ModalTabProps {
  loadingMethods: LoadingMethod[];
  toggleMethod: (method: LoadingMethod) => void;
  currentMethod?: string;
}
export const ModalTabItem: React.FC<ModalTabItemProps> = ({
  currentMethod,
  method,
  toggleMethod
}) => {
  const onClick = useCallback(() => toggleMethod(method), [method, toggleMethod]);
  const intl = useIntl();

  return method.tabElementType ? (
    <method.tabElementType
      className={classnames('load-data-modal__tab__item', {
        active: currentMethod && method.id === currentMethod
      })}
      onClick={onClick}
      intl={intl}
    />
  ) : (
    <StyledLoadDataModalTabItem
      className={classnames('load-data-modal__tab__item', {
        active: currentMethod && method.id === currentMethod
      })}
      onClick={onClick}
    >
      <div>{method.label ? <ModalTabLabel id={method.label} /> : method.id}</div>
    </StyledLoadDataModalTabItem>
  );
};

function ModalTabsFactory() {
  const ModalTabs: React.FC<ModalTabProps> = ({
    currentMethod,
    toggleMethod = noop,
    loadingMethods = []
  }) => (
    <ModalTab className="load-data-modal__tab">
      <div className="load-data-modal__tab__inner">
        {loadingMethods.map(method => (
          <ModalTabItem
            key={method.id}
            method={method}
            currentMethod={currentMethod}
            toggleMethod={toggleMethod}
          />
        ))}
      </div>
    </ModalTab>
  );

  return ModalTabs;
}

export default ModalTabsFactory;
