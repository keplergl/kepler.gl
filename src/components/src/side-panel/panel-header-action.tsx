// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {ComponentType, MouseEventHandler} from 'react';
import {TooltipProps} from 'react-tooltip';
import classnames from 'classnames';
import styled from 'styled-components';
import {FormattedMessage} from '@kepler.gl/localization';
import {Tooltip} from '../common/styled-components';
import {BaseProps} from '../common/icons';
import {BaseComponentProps} from '../types';

export type PanelHeaderActionIcon = ComponentType<Partial<BaseProps>>;

export interface PanelHeaderActionProps {
  id?: string;
  tooltip?: string;
  hoverColor?: string;
  className?: string;
  active?: boolean;
  pressed?: boolean;
  /** Expanded state of the button named by ariaLabel or tooltip. */
  expanded?: boolean;
  /** Renders a native button with this name, with or without a tooltip. */
  ariaLabel?: string;
  flush?: boolean;
  disabled?: boolean;
  onClick?: MouseEventHandler;
  tooltipType?: TooltipProps['type'];
  IconComponent: PanelHeaderActionIcon;
  testId?: string;
}

type HeaderActionWrapperProps = {
  $flush?: boolean;
  $active?: boolean;
  $hoverColor?: string | null;
  $dataTestId?: any;
};

type HeaderActionWrapperCssProps = {$testId?: string} & HeaderActionWrapperProps &
  BaseComponentProps;

const HeaderActionWrapper = styled.div.attrs<HeaderActionWrapperCssProps>(props => ({
  $dataTestId: props.$testId
}))<HeaderActionWrapperProps>`
  margin-left: ${props => (props.$flush ? 0 : 8)}px;
  display: flex;
  align-items: center;
  color: ${props =>
    props.$active ? props.theme.panelHeaderIconActive : props.theme.panelHeaderIcon};

  cursor: pointer;

  &:hover {
    color: ${props =>
      props.$hoverColor ? props.theme[props.$hoverColor] : props.theme.panelHeaderIconHover};
  }

  &.disabled {
    cursor: none;
    pointer-events: none;
    opacity: 0.3;
  }
`;

const HeaderActionButton = styled.button.attrs({type: 'button'})`
  display: flex;
  align-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: inherit;

  &:focus-visible {
    outline: 2px solid ${props => props.theme.activeColor};
    outline-offset: -2px;
  }
`;

PanelHeaderActionFactory.deps = [];
// Need to use react class to access props.component
export default function PanelHeaderActionFactory(): React.FC<PanelHeaderActionProps> {
  const PanelHeaderActionUnmemoized: React.FC<PanelHeaderActionProps> = ({
    onClick,
    tooltip,
    id,
    active = false,
    pressed,
    expanded,
    ariaLabel,
    flush,
    hoverColor,
    tooltipType,
    disabled,
    className,
    IconComponent,
    testId
  }) => {
    const renderButton = (label: string) => (
      <HeaderActionButton
        data-testid={testId}
        data-tip={tooltip ? true : undefined}
        data-for={tooltip ? `${tooltip}_${id}` : undefined}
        aria-label={label}
        aria-pressed={pressed}
        aria-expanded={expanded}
        disabled={disabled}
        onClick={onClick}
      >
        <IconComponent
          className="panel--header__action__component"
          height="16px"
          aria-hidden="true"
        />
      </HeaderActionButton>
    );

    const renderAction = () => {
      if (!IconComponent) return null;
      if (ariaLabel !== undefined) return renderButton(ariaLabel);
      if (tooltip && (pressed !== undefined || expanded !== undefined)) {
        return (
          <FormattedMessage id={tooltip}>{label => renderButton(String(label))}</FormattedMessage>
        );
      }
      return (
        <IconComponent
          className="panel--header__action__component"
          data-testid={testId}
          data-tip
          data-for={`${tooltip}_${id}`}
          height="16px"
          onClick={onClick}
        />
      );
    };

    return (
      <HeaderActionWrapper
        className={classnames('panel--header__action', {
          disabled,
          ...(className ? {[className]: true} : {})
        })}
        $active={active}
        $hoverColor={hoverColor}
        $flush={flush}
      >
        {renderAction()}
        {tooltip ? (
          <Tooltip id={`${tooltip}_${id}`} effect="solid" delayShow={500} type={tooltipType}>
            <span>
              <FormattedMessage id={tooltip} />
            </span>
          </Tooltip>
        ) : null}
      </HeaderActionWrapper>
    );
  };

  const PanelHeaderAction = React.memo(PanelHeaderActionUnmemoized);
  PanelHeaderAction.displayName = 'PanelHeaderAction';
  return PanelHeaderAction;
}
