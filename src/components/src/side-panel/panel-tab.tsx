// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useRef} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {Tooltip} from '../common/styled-components';
import {BaseProps} from '../common/icons';

type StyledPanelTabProps = {
  $active?: boolean;
};

export type PanelItem = {
  id: string;
  label: string;
  iconComponent: React.ComponentType<Partial<BaseProps>>;
};

export type PanelTabProps = {
  isActive: boolean;
  panel: PanelItem;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
};

export const StyledPanelTab = styled.div.attrs({
  className: 'side-panel__tab'
})<StyledPanelTabProps>`
  align-items: flex-end;
  border-bottom-style: solid;
  border-bottom-width: 2px;
  border-bottom-color: ${props =>
    props.$active ? props.theme.panelToggleBorderColor : 'transparent'};
  color: ${props => (props.$active ? props.theme.subtextColorActive : props.theme.panelTabColor)};
  display: flex;
  justify-content: center;
  margin-right: ${props => props.theme.panelToggleMarginRight}px;
  padding-bottom: ${props => props.theme.panelToggleBottomPadding}px;
  width: ${props => props.theme.panelTabWidth};

  &:hover {
    cursor: pointer;
    color: ${props => props.theme.textColorHl};
  }

  &&:focus-visible {
    outline: 2px solid ${props => props.theme.textColorHl};
    outline-offset: -2px;
  }
`;

export function PanelTabFactory() {
  const PanelTab: React.FC<PanelTabProps> = ({isActive, onClick, panel}) => {
    const intl = useIntl();
    const labelId = panel.label || panel.id;
    const label = intl.formatMessage({id: labelId, defaultMessage: labelId});
    const spacePressed = useRef(false);

    // Keep the public div click event for both pointer and keyboard activation.
    const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.defaultPrevented || event.target !== event.currentTarget) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        event.currentTarget.click();
      } else if (event.key === ' ') {
        event.preventDefault();
        spacePressed.current = true;
      }
    };

    const onKeyUp = (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== ' ' || !spacePressed.current) return;
      spacePressed.current = false;
      if (!event.defaultPrevented && event.target === event.currentTarget) {
        event.currentTarget.click();
      }
    };

    return (
      <StyledPanelTab
        data-tip
        data-for={`${panel.id}-nav`}
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-pressed={isActive}
        $active={isActive}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={() => {
          spacePressed.current = false;
        }}
      >
        <panel.iconComponent height="20px" aria-hidden="true" />
        <Tooltip id={`${panel.id}-nav`} effect="solid" delayShow={500} place="bottom">
          <span>{label}</span>
        </Tooltip>
      </StyledPanelTab>
    );
  };

  return PanelTab;
}

export default PanelTabFactory;
