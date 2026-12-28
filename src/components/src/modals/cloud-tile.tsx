// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useEffect, useState} from 'react';
import styled, {css, IStyledComponent} from 'styled-components';
import {Logout, Login} from '../common/icons';
import {CenterVerticalFlexbox, Button, CheckMark} from '../common/styled-components';
import {Provider, CloudUser} from '@kepler.gl/cloud-providers';
import {useCloudListProvider} from '../hooks/use-cloud-list-provider';
import {BaseComponentProps} from '../types';

export type StyledTileWrapperProps = BaseComponentProps & {
  selected?: boolean;
  $compact?: boolean;
};

const StyledTileWrapper: IStyledComponent<'web', StyledTileWrapperProps> = styled.div.attrs({
  className: 'provider-tile__wrapper'
})<StyledTileWrapperProps>`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  border-radius: 2px;
  border: 1px solid
    ${props => (props.selected ? props.theme.primaryBtnBgd : props.theme.selectBorderColorLT)};
  color: ${props => (props.selected ? props.theme.primaryBtnBgd : props.theme.selectBorderColorLT)};
  cursor: pointer;
  font-weight: 500;
  width: 120px;
  height: 168px;
  background-color: #ffffff;
  transition: ${props => props.theme.transition};
  position: relative;
  &:hover {
    border: 1px solid ${props => props.theme.primaryBtnBgd};
    color: ${props => props.theme.primaryBtnBgd};
  }

  .button {
    margin-top: 20px;
  }

  ${props =>
    props.$compact
      ? css`
          box-sizing: border-box;
          color: ${props.selected ? props.theme.primaryBtnBgd : props.theme.textColorLT};
          flex: 1;
          flex-direction: row;
          gap: 8px;
          height: 36px;
          min-width: 0;
          padding: 0 16px 0 10px;
          width: auto;

          && > * {
            margin: 0;
          }

          > svg {
            flex-shrink: 0;
            order: -1;
          }
        `
      : ''}
`;

const StyledBox = styled(CenterVerticalFlexbox)<{$compact?: boolean}>`
  margin-right: 12px;
  position: relative;
  width: 120px;
  max-width: 120px;
  flex: 0 0 120px;

  ${props =>
    props.$compact
      ? css`
          flex: 1 1 auto;
          flex-flow: row wrap;
          gap: 4px;
          margin-right: 0;
          max-width: 380px;
          width: 100%;
        `
      : ''}
`;

const StyledCloudName = styled.div`
  font-size: 12px;
  margin-top: 12px;
  margin-bottom: 4px;
`;

const StyledUserName = styled.div`
  font-size: 11px;
  margin-top: 8px;
  text-align: center;
  color: ${props => props.theme.primaryBtnActBgd};
  overflow: hidden;
  width: 100px;
  text-overflow: ellipsis;
`;

interface OnClickProps {
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
}

const LoginButton = ({onClick}: OnClickProps) => (
  <Button className="login-button" link small onClick={onClick}>
    <Login />
    Login
  </Button>
);

const LogoutButton = ({onClick}: OnClickProps) => (
  <Button className="logout-button" link small onClick={onClick}>
    <Logout />
    Logout
  </Button>
);

const NewTag = styled.div`
  width: 37px;
  height: 19px;
  display: flex;
  align-content: center;
  justify-content: center;
  border-radius: 8px;
  padding: 4px 8px;
  background-color: #EDE9F9;
  color: #8863F8;
  position: absolute;
  left: 35%;
  top: -8px
  z-index: 500;
  font-size: 11px;
  line-height: 10px;
`;

export const StyledWarning = styled.span`
  color: ${props => props.theme.errorColor};
  font-weight: ${props => props.theme.selectFontWeightBold};
  display: block;
  width: 100%;
  text-align: center;
  overflow-wrap: break-word;
  font-size: 11px;
  line-height: 1.3;
`;

interface CloudTileProps {
  actionName?: string | null;
  // cloud provider class
  provider: Provider;
  /** Render a single row instead of a tall tile */
  compact?: boolean;
}

/**
 * this component display a provider and allows users to select and set the current provider
 * @param provider
 * @param actionName
 * @param compact
 * @constructor
 */
const CloudTile: React.FC<CloudTileProps> = ({provider, actionName, compact = false}) => {
  const [user, setUser] = useState<CloudUser | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loginFailed, setLoginFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const {provider: currentProvider, setProvider} = useCloudListProvider();
  const isSelected = provider === currentProvider;

  useEffect(() => {
    if (!provider) {
      return;
    }
    let cancelled = false;
    setError(null);
    setLoginFailed(false);
    setIsLoading(true);
    provider
      .getUser()
      .then(nextUser => {
        if (!cancelled) {
          setUser(nextUser);
        }
      })
      .catch(err => {
        if (!cancelled) {
          setUser(null);
          setError(err as Error);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [provider]);

  const onLogin = useCallback(async () => {
    setError(null);
    setLoginFailed(false);
    setIsLoading(true);
    try {
      const nextUser = await provider.login();
      setUser(nextUser);
      // Setting the selected provider again would deselect it
      if (!isSelected) {
        setProvider(provider);
      }
      return nextUser;
    } catch (error) {
      // Swallow: also used as LoginButton onClick (must not reject)
      setError(error as Error);
      setLoginFailed(true);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [provider, setProvider, isSelected]);

  const onSelect = useCallback(async () => {
    if (isLoading) {
      return;
    }
    if (user) {
      // Re-check on click: mount-time getUser() can go stale if the modal stays
      // open past token expiry. Null means the session is gone — fall through
      // to login() (this click is a user gesture). A throw is a transient
      // failure (e.g. Dropbox network); keep the cached user and do not
      // force another provider login popup.
      setError(null);
      setIsLoading(true);
      try {
        const currentUser = await provider.getUser();
        if (currentUser) {
          setUser(currentUser);
          setIsLoading(false);
          setProvider(provider);
          return;
        }
        setUser(null);
        setIsLoading(false);
      } catch {
        setIsLoading(false);
        setProvider(provider);
        return;
      }
    }
    const nextUser = await onLogin();
    if (!nextUser) {
      setProvider(null);
    }
    // On success, the provider is already selected
  }, [setProvider, provider, user, isLoading, onLogin]);

  const onLogout = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      await provider.logout();
    } catch (error) {
      setError(error as Error);
    }
    setIsLoading(false);
    setUser(null);
    setProvider(null);
  }, [provider, setProvider]);

  const {displayName, name} = provider;

  return (
    <StyledBox $compact={compact}>
      {provider.isNew ? <NewTag>New</NewTag> : null}
      <StyledTileWrapper onClick={onSelect} selected={isSelected} $compact={compact}>
        <StyledCloudName>{displayName || name}</StyledCloudName>
        {provider.icon ? <provider.icon height={compact ? '20px' : '64px'} /> : null}
        {isLoading ? (
          <div>Loading ...</div>
        ) : (
          <>{user ? <StyledUserName>{actionName || user.name}</StyledUserName> : null}</>
        )}
        {isSelected ? <CheckMark /> : null}
      </StyledTileWrapper>
      {/* Other errors keep Logout, to clear a broken session. A failed login has none: offer a retry. */}
      {user || (error && !loginFailed) ? (
        <LogoutButton onClick={onLogout} />
      ) : (
        <LoginButton onClick={onLogin} />
      )}
      {error ? <StyledWarning>{error.message}</StyledWarning> : null}
    </StyledBox>
  );
};

export default CloudTile;
