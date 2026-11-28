// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useContext, useSyncExternalStore} from 'react';
import classnames from 'classnames';
import styled, {ThemeContext} from 'styled-components';
import {breakPointValues, media} from '@kepler.gl/styles';
import {hasPortableWidth} from '@kepler.gl/utils';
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
    width: 100%;
  }

  .load-data-modal__tab__item.active {
    color: ${props => props.theme.textColorLT};
    border-bottom: 3px solid ${props => props.theme.textColorLT};
    font-weight: 500;
  }

  ${media.portable`
    font-size: 12px;

    .load-data-modal__tab__inner {
      flex-wrap: wrap;
      align-items: flex-end;
      column-gap: 16px;
    }
  `};
`;

const StyledLoadDataModalTabItem = styled.div`
  border-bottom: 3px solid transparent;
  cursor: pointer;
  margin-left: 32px;
  padding: 16px 0;
  font-size: 14px;
  font-weight: 400;
  color: ${props => props.theme.subtextColorLT};

  ${media.portable`
    margin-left: 0;
    font-size: 12px;
  `};

  :first-child {
    margin-left: 0;
    padding-left: 0;
  }

  &:hover {
    color: ${props => props.theme.textColorLT};
  }
`;

const noop = () => {
  return;
};

function subscribeToResize(onResize: () => void) {
  window.addEventListener('resize', onResize);
  return () => window.removeEventListener('resize', onResize);
}

interface ModalTabItemProps {
  portable?: boolean;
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
  portable,
  method,
  toggleMethod
}) => {
  const onClick = useCallback(() => toggleMethod(method), [method, toggleMethod]);
  const intl = useIntl();

  const shortLabel = portable && method.shortLabel;
  const label = shortLabel || method.label;

  return method.tabElementType && !shortLabel ? (
    <method.tabElementType onClick={onClick} intl={intl} />
  ) : (
    <StyledLoadDataModalTabItem
      className={classnames('load-data-modal__tab__item', {
        active: currentMethod && method.id === currentMethod
      })}
      onClick={onClick}
    >
      <div>{label ? <FormattedMessage id={label} /> : method.id}</div>
    </StyledLoadDataModalTabItem>
  );
};

function ModalTabsFactory() {
  const ModalTabs: React.FC<ModalTabProps> = ({
    currentMethod,
    toggleMethod = noop,
    loadingMethods = []
  }) => {
    const breakPoints = useContext(ThemeContext)?.breakPoints || breakPointValues;
    const portable = useSyncExternalStore(
      subscribeToResize,
      () => hasPortableWidth(breakPoints),
      () => false
    );

    return (
      <ModalTab className="load-data-modal__tab">
        <div className="load-data-modal__tab__inner">
          {loadingMethods.map(method => (
            <ModalTabItem
              key={method.id}
              method={method}
              portable={portable}
              currentMethod={currentMethod}
              toggleMethod={toggleMethod}
            />
          ))}
        </div>
      </ModalTab>
    );
  };

  return ModalTabs;
}

export default ModalTabsFactory;
