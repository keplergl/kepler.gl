// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useEffect, useRef, useState} from 'react';
import styled from 'styled-components';
import classnames from 'classnames';
import {FormattedMessage, useIntl} from 'react-intl';
import Switch from '../../common/switch';
import InfoHelperFactory from '../../common/info-helper';
import {VertThreeDots} from '../../common/icons';
import {shouldForwardProp} from '../../common/styled-components';
import {Layer} from '@kepler.gl/layers';
import {LayerVisConfig} from '@kepler.gl/types';

export type LayerConfigGroupLabelProps = {
  label?: string;
  description?: string;
  collapsed?: boolean;
};

export type LayerConfigGroupProps = {
  layer?: Layer;
  label: string;
  property?: string;
  description?: string;
  collapsible?: boolean;
  expanded?: boolean;
  /** Opens the mounted group when this value changes while `expanded` is true. Never closes it. */
  expandKey?: string | null;
  disabled?: boolean;
  onChange?: (newVisConfig: Partial<LayerVisConfig>) => void;
  IconComponent?: React.ElementType;
  children?: React.ReactNode;
};

export const StyledLayerConfigGroupAction = styled.div`
  display: flex;
  align-items: center;
  color: ${props => props.theme.textColor};
`;

const CollapseToggle = styled.button.attrs({type: 'button'})`
  display: flex;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: inherit;

  &&:focus-visible {
    outline: 2px solid ${props => props.theme.textColorHl};
  }
`;

export const ConfigGroupCollapsibleContent = styled.div.attrs({
  className: 'layer-config-group__content__collapsible'
})`
  transition: max-height 0.3s ease-out;
  height: max-content;
  max-height: 1200px;
  overflow: auto;
`;

export const ConfigGroupCollapsibleHeader = styled.div.attrs({
  className: 'layer-config-group__header__collapsible'
})`
  overflow: visible;
  overflow: hidden;
  max-height: 0;
`;

export const StyledLayerConfigGroup = styled.div`
  padding-left: ${props => props.theme.layerConfigGroupPaddingLeft}px;
  margin-bottom: ${props => props.theme.layerConfigGroupMarginBottom}px;

  &.disabled {
    opacity: 0.3;
    pointer-events: none;
  }
  &.collapsed {
    .layer-config-group__header__collapsible {
      overflow: visible;
      max-height: 600px;
    }
    .layer-config-group__content {
      .layer-config-group__content__collapsible {
        overflow: hidden;
        max-height: 0;
        /* Keep hidden settings out of the tab order */
        visibility: hidden;
        transition: max-height 0.3s ease-out, visibility 0s 0.3s;
      }
    }
  }
`;

interface StyledConfigGroupHeaderProps {
  collapsible?: boolean;
}

export const StyledConfigGroupHeader = styled.div.withConfig({shouldForwardProp}).attrs({
  className: 'layer-config-group__header'
})<StyledConfigGroupHeaderProps>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  cursor: default;

  &:hover {
    ${props => props.collapsible && 'cursor: pointer;'}
    .layer-config-group__label {
      color: ${props => props.theme.textColorHl};
    }

    .layer-config-group__action {
      color: ${props => props.theme.textColorHl};
    }
  }
`;

export const ConfigGroupContent = styled.div`
  &.disabled {
    opacity: 0.3;
    pointer-events: none;
    * {
      pointer-events: none;
    }
  }
`;

LayerConfigGroupLabelFactory.deps = [InfoHelperFactory];

export function LayerConfigGroupLabelFactory(InfoHelper: ReturnType<typeof InfoHelperFactory>) {
  const StyledLayerConfigGroupLabel = styled.div`
    border-left: ${props => props.theme.layerConfigGroupLabelBorderLeft} solid
      ${props => props.theme.labelColor};
    line-height: 12px;
    margin-left: ${props => props.theme.layerConfigGroupLabelMargin};
    padding-left: ${props => props.theme.layerConfigGroupLabelPadding};

    display: flex;
    align-items: center;

    span {
      color: ${props => props.theme.textColor};
      font-weight: 500;
      letter-spacing: 0.2px;
      text-transform: capitalize;
      margin-left: ${props => props.theme.layerConfigGroupLabelLabelMargin};
      font-size: ${props => props.theme.layerConfigGroupLabelLabelFontSize};
    }
  `;

  const LayerConfigGroupLabel: React.FC<LayerConfigGroupLabelProps> = ({label, description}) => (
    <StyledLayerConfigGroupLabel className="layer-config-group__label">
      <span>
        <FormattedMessage id={label || 'misc.empty'} defaultMessage={label} />
      </span>
      {description && <InfoHelper description={description} id={label} />}
    </StyledLayerConfigGroupLabel>
  );

  return LayerConfigGroupLabel;
}

LayerConfigGroupFactory.deps = [LayerConfigGroupLabelFactory];

function nop() {
  return;
}
function LayerConfigGroupFactory(
  LayerConfigGroupLabel: ReturnType<typeof LayerConfigGroupLabelFactory>
) {
  const LayerConfigGroup: React.FC<LayerConfigGroupProps> = ({
    label,
    children,
    property,
    layer,
    onChange = nop,
    collapsible = false,
    description = '',
    disabled = false,
    expanded = false,
    expandKey,
    IconComponent = VertThreeDots
  }) => {
    const intl = useIntl();
    const [collapsed, toggleCollapsed] = useState(!expanded);
    const onToggleCollapsed = useCallback(() => {
      collapsible && toggleCollapsed(!collapsed);
    }, [collapsed, toggleCollapsed, collapsible]);

    const prevExpandKey = useRef(expandKey);
    useEffect(() => {
      if (prevExpandKey.current === expandKey) return;
      prevExpandKey.current = expandKey;
      if (expanded) toggleCollapsed(false);
    }, [expandKey, expanded]);

    return (
      <StyledLayerConfigGroup className={classnames('layer-config-group', {collapsed, disabled})}>
        <StyledConfigGroupHeader onClick={onToggleCollapsed} collapsible={collapsible}>
          <LayerConfigGroupLabel label={label} description={description} collapsed={collapsed} />
          <StyledLayerConfigGroupAction className="layer-config-group__action">
            {property ? (
              <Switch
                checked={layer?.config.visConfig[property]}
                id={`${layer?.id}-${property}`}
                onChange={() => onChange?.({[property]: !layer?.config.visConfig[property]})}
              />
            ) : null}
            {collapsible ? (
              // The click bubbles to the header, which toggles the group for pointer and keyboard
              <CollapseToggle
                aria-label={intl.formatMessage({
                  id: label || 'misc.empty',
                  defaultMessage: label
                })}
                aria-expanded={!collapsed}
                disabled={disabled}
              >
                <IconComponent height="18px" />
              </CollapseToggle>
            ) : null}
          </StyledLayerConfigGroupAction>
        </StyledConfigGroupHeader>
        <ConfigGroupContent
          className={classnames('layer-config-group__content', {
            disabled: property && !layer?.config.visConfig[property]
          })}
        >
          {children}
        </ConfigGroupContent>
      </StyledLayerConfigGroup>
    );
  };

  return LayerConfigGroup;
}

export default LayerConfigGroupFactory;
