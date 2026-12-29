// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {injectIntl, WrappedComponentProps} from 'react-intl';
import styled, {withTheme} from 'styled-components';

import {Button} from '../../common';
import {WarningSign} from '../../common/icons';
import LoadingSpinner from '../../common/loading-spinner';

const AddDataButton = styled(Button)<{isLoading?: boolean}>`
  position: relative;
  display: inline-flex;
  align-items: center;
  opacity: ${props => (props.disabled ? 0.6 : 1)};
  height: 40px;
  padding: 9px 32px;
  width: ${props => props.width};

  svg {
    margin-right: ${props => (props.isLoading ? '0' : '6px')};
  }
`;

const LoadDataFooterContainer = styled.div.attrs({
  className: 'load-data-footer'
})`
  /* position: absolute; */
  width: 100%;
  bottom: 0;

  display: flex;
  justify-content: space-between;
  padding: 21px 21px 0px 72px;
  margin: 0 -72px 0;
  align-items: center;
`;

const ErrorContainer = styled.div`
  color: red;
  padding-left: 15px;
  display: inline-block;
`;

const WarningContainer = styled.div`
  color: #9a5b00;
  padding-left: 15px;
  display: inline-flex;
  align-items: center;
  gap: 6px;

  svg {
    flex-shrink: 0;
  }
`;

type LoadDataFooterProps = {
  disabled?: boolean;
  isLoading?: boolean;
  onConfirm: () => void;
  confirmText: string;
  prependText?: string;
  errorText?: string | null;
  /** Shown when there is no error. */
  warningText?: string | null;
};

type ThemeProps = {
  theme: any;
};

const ButtonRow = styled.div`
  display: flex;
  align-items: center;
`;

const LoadDataFooter = ({
  disabled,
  intl,
  isLoading,
  onConfirm,
  confirmText,
  prependText = '',
  errorText = '',
  warningText = '',
  theme
}: LoadDataFooterProps & WrappedComponentProps & ThemeProps) => {
  return (
    <LoadDataFooterContainer>
      <ButtonRow>
        {prependText}
        <AddDataButton
          disabled={disabled}
          isLoading={isLoading}
          onClick={onConfirm}
          width="130px"
          cta
        >
          {isLoading && (
            <LoadingSpinner color={theme.borderColorLT} borderColor="transparent" size={24} />
          )}
          {isLoading
            ? null
            : intl.formatMessage({
                id: confirmText
              })}
        </AddDataButton>
        {errorText && <ErrorContainer>{errorText}</ErrorContainer>}
        {!errorText && warningText ? (
          <WarningContainer role="status">
            <WarningSign aria-hidden height="14px" />
            {warningText}
          </WarningContainer>
        ) : null}
      </ButtonRow>
    </LoadDataFooterContainer>
  );
};

export default withTheme(injectIntl(LoadDataFooter)) as React.FC<
  Omit<LoadDataFooterProps, 'theme'>
>;
