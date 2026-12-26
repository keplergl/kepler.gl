// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, useCallback} from 'react';
import styled from 'styled-components';
import classnames from 'classnames';
import {createSelector} from 'reselect';
import {useIntl} from 'react-intl';
import {StyledPanelDropdown, Tooltip} from '../common/styled-components';
import KeplerGlLogo from '../common/logo';
import {
  Save,
  DataTable,
  Save2,
  Picture,
  Db,
  BaseMap,
  Share,
  Play,
  Expand,
  Collapse
} from '../common/icons';
import Toolbar, {ToolbarProps} from '../common/toolbar';
import ToolbarItem, {ToolbarItemProps} from '../common/toolbar-item';
import {FormattedMessage} from '@kepler.gl/localization';
import {UiState} from '@kepler.gl/types';
import {getApplicationConfig} from '@kepler.gl/utils';
import {BaseProps} from '../common/icons';
import useFullscreen from '../hooks/use-fullscreen';
import useOnClickOutside from '../hooks/use-on-click-outside';

type StyledPanelActionProps = {
  active?: boolean;
};

export type PanelHeaderActionItem<IconProps extends object = BaseProps> = {
  id: string;
  label?: string | null;
  blank?: boolean;
  href?: string;
  tooltip?: string;
  iconComponent: React.ComponentType<IconProps & Pick<BaseProps, 'height'>>;
  dropdownComponent?: React.ComponentType<DropdownComponentProps>;
  onClick?: () => void;
} & (Record<never, never> extends IconProps
  ? {iconComponentProps?: NoInfer<IconProps>}
  : {iconComponentProps: NoInfer<IconProps>});

// Each member of an icon props union describes its own action, and stock actions are always allowed.
type PanelHeaderActionItems<IconProps extends object> = (
  | PanelHeaderActionItem
  | (IconProps extends object ? PanelHeaderActionItem<IconProps> : never)
)[];

type PanelActionProps<IconProps extends object> = {
  item: PanelHeaderActionItem<IconProps>;
  showExportDropdown: (id: string) => void;
};

type PanelHeaderDropdownProps = {
  items: ToolbarItemProps[];
  show?: boolean;
  onClose: () => void;
  id: string;
};

type LogoComponentProps = {
  appName: string;
  appWebsite: string;
  version: string;
};

type DropdownCallbacks = {
  logoComponent?: React.FC<LogoComponentProps> | React.ComponentType<LogoComponentProps>;
  onExportImage: () => void;
  onExportData: () => void;
  onExportConfig?: () => void;
  onExportMap: () => void;
  onExportVideo?: () => void;
  onSaveToStorage: (() => void) | null;
  onSaveAsToStorage: (() => void) | null;
  onSaveMap?: () => void;
  onShareMap: (() => void) | null;
};

type Item = {
  label: string;
  icon: React.ComponentType<Partial<BaseProps>>;
  key: string;
  onClick: (p: DropdownComponentProps) => (() => void) | null;
};

type DropdownComponentProps = {
  show: boolean;
  onClose: () => void;
  items?: Item[];
} & DropdownCallbacks;

export type PanelHeaderProps<IconProps extends object = BaseProps> = {
  appName: string;
  appWebsite: string;
  version: string;
  visibleDropdown: UiState['visibleDropdown'];
  actionItems?: PanelHeaderActionItems<IconProps>;
  showExportDropdown: (i: string) => void;
  hideExportDropdown: () => void;
} & DropdownCallbacks;

const StyledPanelHeader = styled.div.attrs(props => ({
  className: classnames('side-side-panel__header', props.className)
}))`
  background-color: ${props => props.theme.sidePanelHeaderBg};
  padding: 12px 16px 0 16px;
`;

const StyledPanelHeaderTop = styled.div.attrs(props => ({
  className: classnames('side-panel__header__top', props.className)
}))`
  display: flex;
  justify-content: space-between;
  margin-bottom: 16px;
  width: 100%;
`;

const StyledPanelTopActions = styled.div.attrs({
  className: 'side-panel__top__actions'
})`
  display: flex;
`;

const StyledPanelAction = styled.div.attrs({
  className: 'side-panel__panel-header__action'
})<StyledPanelActionProps>`
  align-items: center;
  border-radius: 2px;
  color: ${props => (props.active ? props.theme.textColorHl : props.theme.subtextColor)};
  display: flex;
  height: 26px;
  justify-content: space-between;
  margin-left: 4px;
  padding: 5px;
  font-weight: bold;
  p {
    display: inline-block;
    margin-right: 6px;
  }
  a {
    height: 20px;
  }

  &:hover {
    cursor: pointer;
    color: ${props => props.theme.textColorHl};

    a {
      color: ${props => props.theme.textColorHl};
    }
  }
`;

const StyledFullscreenButton = styled(StyledPanelAction).attrs({as: 'button', type: 'button'})`
  background: none;
  border: 0;
`;

const StyledToolbar = styled(Toolbar)<ToolbarProps>`
  position: absolute;
`;

function PanelActionComponent<IconProps extends object>({
  item,
  showExportDropdown
}: PanelActionProps<IconProps>) {
  const onClick = useCallback(() => {
    if (item.dropdownComponent) {
      showExportDropdown(item.id);
    } else {
      item.onClick && item.onClick();
    }
  }, [item, showExportDropdown]);

  // Optional icon props are allowed only when the icon has no required custom props.
  const iconProps = {height: '18px', ...item.iconComponentProps} as IconProps & {height: string};
  return (
    <StyledPanelAction
      id={`${item.id}-action`}
      data-tip
      data-for={`${item.id}-action`}
      onClick={onClick}
    >
      {item.label ? <p>{item.label}</p> : null}
      <a target={item.blank ? '_blank' : ''} href={item.href} rel="noreferrer">
        <item.iconComponent {...iconProps} />
      </a>
      {item.tooltip ? (
        <Tooltip id={`${item.id}-action`} place="bottom" delayShow={500} effect="solid">
          <FormattedMessage id={item.tooltip} />
        </Tooltip>
      ) : null}
    </StyledPanelAction>
  );
}

export const PanelAction = Object.assign(React.memo(PanelActionComponent), {
  displayName: 'PanelAction'
}) as typeof PanelActionComponent & {displayName?: string};

export function FullscreenButtonFactory() {
  const FullscreenButton: React.FC = () => {
    const intl = useIntl();
    const {isSupported, isFullscreen, toggleFullscreen} = useFullscreen();

    if (!getApplicationConfig().enableFullscreenControl || !isSupported) {
      return null;
    }

    const Icon = isFullscreen ? Collapse : Expand;
    const message = isFullscreen ? 'tooltip.exitFullscreen' : 'tooltip.enterFullscreen';

    return (
      <div className="side-panel__panel-header__right" style={{position: 'relative'}}>
        <StyledFullscreenButton
          data-tip
          data-for="fullscreen-action"
          onClick={toggleFullscreen}
          aria-label={intl.formatMessage({id: message})}
        >
          <Icon height="18px" />
        </StyledFullscreenButton>
        <Tooltip id="fullscreen-action" place="bottom" delayShow={500} effect="solid">
          <FormattedMessage id={message} />
        </Tooltip>
      </div>
    );
  };

  return FullscreenButton;
}

export const PanelHeaderDropdownFactory = () => {
  const PanelHeaderDropdown: React.FC<PanelHeaderDropdownProps> = ({items, show, onClose, id}) => {
    const ref = useOnClickOutside<HTMLDivElement>(onClose);
    return (
      <StyledToolbar $show={show} className={`${id}-dropdown`}>
        {show ? (
          <StyledPanelDropdown type="dark" ref={ref} className="panel-header-dropdown__inner">
            {items.map(item => (
              <ToolbarItem
                id={item.key}
                key={item.key}
                label={item.label}
                icon={item.icon}
                onClick={item.onClick}
                onClose={onClose}
              />
            ))}
          </StyledPanelDropdown>
        ) : null}
      </StyledToolbar>
    );
  };

  return PanelHeaderDropdown;
};

const getDropdownItemsSelector = () =>
  createSelector(
    (props: DropdownComponentProps) => props,
    props =>
      (props.items || [])
        .map(t => ({
          ...t,
          onClick: t.onClick && t.onClick(props) ? t.onClick(props) : null
        }))
        .filter(l => l.onClick)
  );

export const SaveExportDropdownFactory = (
  PanelHeaderDropdown: ReturnType<typeof PanelHeaderDropdownFactory>
) => {
  const dropdownItemsSelector = getDropdownItemsSelector();

  const defaultItems = [
    {
      label: 'toolbar.exportImage',
      icon: Picture,
      key: 'image',
      onClick: props => props.onExportImage
    },
    {
      label: 'toolbar.exportVideo',
      icon: Play,
      key: 'video',
      onClick: props => props.onExportVideo
    },
    {
      label: 'toolbar.exportData',
      icon: DataTable,
      key: 'data',
      onClick: props => props.onExportData
    },
    {
      label: 'toolbar.exportMap',
      icon: BaseMap,
      key: 'map',
      onClick: props => props.onExportMap
    },
    {
      label: 'toolbar.saveMap',
      icon: Save2,
      key: 'save',
      onClick: props => props.onSaveMap
    },
    {
      label: 'toolbar.shareMapURL',
      icon: Share,
      key: 'share',
      onClick: props => props.onShareMap
    }
  ];

  const SaveExportDropdown: React.FC<DropdownComponentProps> & {
    defaultItems: ToolbarItemProps[];
  } = ({items = defaultItems, ...restProps}) => {
    const props = {...restProps, items};
    return (
      <PanelHeaderDropdown
        items={dropdownItemsSelector(props)}
        show={props.show}
        onClose={props.onClose}
        id="save-export"
      />
    );
  };
  SaveExportDropdown.defaultItems = defaultItems;
  return SaveExportDropdown;
};
SaveExportDropdownFactory.deps = [PanelHeaderDropdownFactory];

export const CloudStorageDropdownFactory = (
  PanelHeaderDropdown: ReturnType<typeof PanelHeaderDropdownFactory>
) => {
  const dropdownItemsSelector = getDropdownItemsSelector();
  const defaultItems = [
    {
      label: 'Save',
      icon: Save2,
      key: 'save',
      onClick: props => props.onSaveToStorage
    },
    {
      label: 'Save As',
      icon: Save2,
      key: 'saveAs',
      onClick: props => props.onSaveAsToStorage
    }
  ];
  const CloudStorageDropdown: React.FC<DropdownComponentProps> & {
    defaultItems: DropdownComponentProps['items'];
  } = ({items = defaultItems, ...restProps}) => {
    const props = {...restProps, items};
    return (
      <PanelHeaderDropdown
        items={dropdownItemsSelector(props)}
        show={props.show}
        onClose={props.onClose}
        id="cloud-storage"
      />
    );
  };
  CloudStorageDropdown.defaultItems = defaultItems;
  return CloudStorageDropdown;
};
CloudStorageDropdownFactory.deps = [PanelHeaderDropdownFactory];

PanelHeaderFactory.deps = [
  SaveExportDropdownFactory,
  CloudStorageDropdownFactory,
  FullscreenButtonFactory
];

function PanelHeaderFactory<IconProps extends object = BaseProps>(
  SaveExportDropdown: ReturnType<typeof SaveExportDropdownFactory>,
  CloudStorageDropdown: ReturnType<typeof CloudStorageDropdownFactory>,
  FullscreenButton?: ReturnType<typeof FullscreenButtonFactory>
): React.ComponentType<PanelHeaderProps<IconProps>> {
  const defaultActions: PanelHeaderActionItem[] = [
    {
      id: 'storage',
      iconComponent: Db,
      tooltip: 'tooltip.cloudStorage',
      dropdownComponent: CloudStorageDropdown
    },
    {
      id: 'save',
      iconComponent: Save,
      label: 'Share',
      dropdownComponent: SaveExportDropdown
    }
  ];

  return class PanelHeader extends Component<PanelHeaderProps<IconProps>> {
    // Host headers read the stock actions from the factory's default props.
    static defaultProps = {logoComponent: KeplerGlLogo, actionItems: defaultActions};

    render() {
      const {
        appName,
        appWebsite,
        version,
        actionItems,
        visibleDropdown,
        showExportDropdown,
        hideExportDropdown,
        ...dropdownCallbacks
      } = this.props;
      // Each item already pairs its icon with matching props, so rendering doesn't need the prop type.
      let items = (actionItems || []) as PanelHeaderActionItem<any>[];

      // don't render cloud storage icon if onSaveToStorage is not provided
      if (typeof this.props.onSaveToStorage !== 'function') {
        items = items.filter(ai => ai.id !== 'storage');
      }

      return (
        <StyledPanelHeader className="side-panel__panel-header">
          <StyledPanelHeaderTop className="side-panel__panel-header__top">
            {this.props.logoComponent && (
              <this.props.logoComponent
                appName={appName}
                version={version}
                appWebsite={appWebsite}
              />
            )}
            <StyledPanelTopActions>
              {FullscreenButton ? <FullscreenButton /> : null}
              {items.map(item => (
                <div
                  className="side-panel__panel-header__right"
                  key={item.id}
                  style={{position: 'relative'}}
                >
                  <PanelAction item={item} showExportDropdown={showExportDropdown} />
                  {item.dropdownComponent ? (
                    <item.dropdownComponent
                      onClose={hideExportDropdown}
                      show={visibleDropdown === item.id}
                      {...dropdownCallbacks}
                    />
                  ) : null}
                </div>
              ))}
            </StyledPanelTopActions>
          </StyledPanelHeaderTop>
        </StyledPanelHeader>
      );
    }
  };
}

export default PanelHeaderFactory;
