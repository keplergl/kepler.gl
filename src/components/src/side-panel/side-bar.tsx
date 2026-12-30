// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, createRef} from 'react';
import {useIntl} from 'react-intl';
import styled from 'styled-components';
import {ArrowRight} from '../common/icons';

export type CollapseButtonProps = {
  isOpen: boolean;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
};

export type SideBarProps = {
  width: number;
  isOpen: boolean;
  minifiedWidth: number;
  onOpenOrClose: (arg: {isOpen: boolean}) => void;
  shouldShowCollapseButton?: boolean | null;
  children?: React.ReactNode;
};

export const SidebarLeftInsetContext = React.createContext<(() => number) | null>(null);

const StyledSidePanelContainer = styled.div<{width: number}>`
  z-index: 99;
  height: 100%;
  width: ${props => props.width + 2 * props.theme.sidePanel.margin.left}px;
  display: flex;
  transition: width 250ms;
  position: absolute;
  padding-top: ${props => props.theme.sidePanel.margin.top}px;
  padding-right: ${props => props.theme.sidePanel.margin.right}px;
  padding-bottom: ${props => props.theme.sidePanel.margin.bottom}px;
  padding-left: ${props => props.theme.sidePanel.margin.left}px;
  pointer-events: none; /* prevent padding from blocking input */
  & > * {
    /* all children should allow input */
    pointer-events: all;
  }
`;

const SideBarContainer = styled.div<{left: number}>`
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: left 250ms, right 250ms;
  left: ${props => props.left}px;
  align-items: stretch;
  flex-grow: 1;
  min-width: 0;
`;

const SideBarInner = styled.div`
  background-color: ${props => props.theme.sidePanelBg};
  border-radius: 1px;
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-width: 0;
  border-left: ${props => props.theme.sidePanelBorder}px solid
    ${props => props.theme.sidePanelBorderColor};
`;

const StyledCollapseButton = styled.button.attrs({type: 'button'})`
  align-items: center;
  border: 0;
  padding: 0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  justify-content: center;
  background-color: ${props => props.theme.sideBarCloseBtnBgd};
  border-radius: 1px;
  color: ${props => props.theme.sideBarCloseBtnColor};
  display: flex;
  height: 20px;
  position: absolute;
  right: -8px;
  top: ${props => props.theme.sidePanel.margin.top}px;
  width: 20px;

  &:hover {
    cursor: pointer;
    box-shadow: none;
    background-color: ${props => props.theme.sideBarCloseBtnBgdHover};
  }

  &&:focus-visible {
    outline: 2px solid ${props => props.theme.textColorHl};
    outline-offset: 2px;
  }
`;

export const CollapseButtonFactory = () => {
  const CollapseButton = ({onClick, isOpen}: CollapseButtonProps) => {
    const intl = useIntl();
    return (
      <StyledCollapseButton
        className="side-bar__close"
        aria-label={intl.formatMessage({
          id: 'sidebar.togglePanel',
          defaultMessage: 'Side panel'
        })}
        aria-expanded={isOpen}
        onClick={onClick}
      >
        <ArrowRight
          height="12px"
          style={{transform: `rotate(${isOpen ? 180 : 0}deg)`}}
          aria-hidden="true"
        />
      </StyledCollapseButton>
    );
  };
  return CollapseButton;
};

const getSidebarDefaultProps = () => ({
  width: 300,
  minifiedWidth: 0,
  isOpen: true,
  onOpenOrClose: function noop() {
    return;
  },
  shouldShowCollapseButton: true
});

declare class SidebarComponent extends Component<SideBarProps> {
  static defaultProps: ReturnType<typeof getSidebarDefaultProps>;
  _onOpenOrClose: () => void;
  render(): React.JSX.Element;
}

SidebarFactory.deps = [CollapseButtonFactory];

function SidebarFactory(
  CollapseButton: ReturnType<typeof CollapseButtonFactory>
): typeof SidebarComponent {
  return class SideBar extends Component<SideBarProps> {
    static defaultProps = getSidebarDefaultProps();

    private containerRef = createRef<HTMLDivElement>();
    private panelRef = createRef<HTMLDivElement>();

    private getLeftInset = () => {
      const container = this.containerRef.current;
      const panel = this.panelRef.current;
      if (!container || !panel) {
        return 0;
      }

      const containerBounds = container.getBoundingClientRect();
      if (!containerBounds.width) {
        return 0;
      }

      // Convert the rendered overlap to the map's layout pixels when an ancestor scales it.
      const overlap = panel.getBoundingClientRect().right - containerBounds.left;
      return Math.max(0, (overlap * container.offsetWidth) / containerBounds.width);
    };

    _onOpenOrClose = () => {
      this.props.onOpenOrClose({isOpen: !this.props.isOpen});
    };

    render() {
      const {isOpen, minifiedWidth, width, shouldShowCollapseButton} = this.props;
      const horizontalOffset = isOpen ? 0 : minifiedWidth - width;

      return (
        <StyledSidePanelContainer
          ref={this.containerRef}
          width={isOpen ? width : 0}
          className="side-panel--container"
        >
          <SideBarContainer
            className="side-bar"
            style={{width: `${width}px`, maxWidth: `${width}px`}}
            left={horizontalOffset}
          >
            {isOpen ? (
              <SideBarInner ref={this.panelRef} className="side-bar__inner">
                <SidebarLeftInsetContext.Provider value={this.getLeftInset}>
                  {this.props.children}
                </SidebarLeftInsetContext.Provider>
              </SideBarInner>
            ) : null}
            {shouldShowCollapseButton ? (
              <CollapseButton isOpen={isOpen} onClick={this._onOpenOrClose} />
            ) : null}
          </SideBarContainer>
        </StyledSidePanelContainer>
      );
    }
  };
}

export default SidebarFactory;
