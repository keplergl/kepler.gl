// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {
  useState,
  ComponentType,
  MouseEventHandler,
  MouseEvent,
  ChangeEventHandler
} from 'react';
import classnames from 'classnames';
import styled, {css} from 'styled-components';
import PanelHeaderActionFactory from '../panel-header-action';
import {Tooltip, shouldForwardProp} from '../../common/styled-components';
import {
  Copy,
  ArrowDown,
  EyeSeen,
  EyeUnseen,
  Trash,
  VertDots,
  WarningSign,
  Reset,
  ZoomIn,
  CodeAlt,
  Overflow
} from '../../common/icons';
import Portaled from '../../common/portaled';
import {ContextMenuAction, ContextMenuList} from '../../common/context-menu';

import {InlineInput, StyledPanelHeader} from '../../common/styled-components';
import {FormattedMessage} from '@kepler.gl/localization';
import {dataTestIds} from '@kepler.gl/constants';
import {RGBColor} from '@kepler.gl/types';
import {BaseProps} from '../../common/icons';

export type LayerLabelEditorProps = {
  layerId: string;
  label?: string;
  onEdit: ChangeEventHandler;
  onFocus: ChangeEventHandler;
  onBlur: ChangeEventHandler;
};

export type LayerTitleSectionProps = {
  layerType?: string | null;
  layerId: string;
  label?: string;
  onUpdateLayerLabel: ChangeEventHandler;
  onFocus: ChangeEventHandler;
  onBlur: ChangeEventHandler;
};

export type LayerPanelHeaderProps = {
  layerId: string;
  isVisible: boolean;
  hiddenByGroup?: boolean;
  isValid: boolean;
  onToggleVisibility: MouseEventHandler;
  onUpdateLayerLabel: ChangeEventHandler;
  onToggleEnableConfig: MouseEventHandler;
  onRemoveLayer: MouseEventHandler;
  onZoomToLayer: MouseEventHandler;
  onDuplicateLayer: MouseEventHandler;
  onResetIsValid: MouseEventHandler;
  onToggleJsonEditor?: MouseEventHandler;
  isConfigActive: boolean;
  isJsonEditorActive?: boolean;
  showJsonEditor?: boolean;
  showRemoveLayer?: boolean;
  label?: string;
  layerType?: string | null;
  allowDuplicate?: boolean;
  isDragNDropEnabled?: boolean;
  warning?: React.ReactNode;
  labelRCGColorValues?: RGBColor | null;
  /** Merged over the default icons. */
  actionIcons?: {
    remove?: ComponentType<Partial<BaseProps>>;
    visible?: ComponentType<Partial<BaseProps>>;
    hidden?: ComponentType<Partial<BaseProps>>;
    enableConfig?: ComponentType<Partial<BaseProps>>;
    disableConfig?: ComponentType<Partial<BaseProps>>;
    resetIsValid?: ComponentType<Partial<BaseProps>>;
    duplicate?: ComponentType<Partial<BaseProps>>;
    crosshairs?: ComponentType<Partial<BaseProps>>;
    json?: ComponentType<Partial<BaseProps>>;
    more?: ComponentType<Partial<BaseProps>>;
  };
  listeners?: React.ElementType;
};

type HeaderActionSectionProps = {
  isEditingLabel: boolean;
};

export type LayerPanelHeaderActionSectionProps = LayerPanelHeaderProps & HeaderActionSectionProps;

const getBorderCss = status => css`
  border-top: 2px solid ${({theme}) => theme.notificationColors[status]};
  border-bottom: 2px solid ${({theme}) => theme.notificationColors[status]};
  border-right: 2px solid ${({theme}) => theme.notificationColors[status]};
`;

const StyledLayerPanelHeader = styled(StyledPanelHeader)`
  height: ${props => props.theme.layerPanelHeaderHeight}px;
  position: relative;
  align-items: stretch;

  .layer__drag-handle__placeholder {
    height: 20px;
    padding: 10px;
  }

  ${props => (props.warning ? getBorderCss('warning') : props.isValid ? '' : getBorderCss('error'))}

  &:hover {
    cursor: pointer;
    background-color: ${props => props.theme.panelBackgroundHover};

    .layer__drag-handle {
      opacity: 1;
    }
  }
`;

const HeaderLabelSection = styled.div`
  display: flex;
  color: ${props => props.theme.textColor};
  flex-grow: 1;
  align-items: stretch;
  // leave space for options, eye, and collapse icons
  padding-right: 74px;
`;

const HeaderActionSection = styled.div.withConfig({shouldForwardProp})<HeaderActionSectionProps>`
  display: flex;
  position: absolute;
  height: 100%;
  align-items: stretch;
  right: 10px;
  pointer-events: ${props => (props.isEditingLabel ? 'none' : 'all')};
`;

const HiddenEyeTarget = styled.span`
  display: flex;
  cursor: default;
`;

const StyledDragHandle = styled.div`
  display: flex;
  align-items: center;
  opacity: 0;
  z-index: 1000;

  &:hover {
    cursor: move;
    opacity: 1;
    color: ${props => props.theme.textColorHl};
  }
`;

export const DragHandle: React.FC<{
  className?: string;
  listeners?: any;
  children?: React.ReactNode;
}> = ({className, listeners, children}) => (
  <StyledDragHandle className={className} {...(listeners ? listeners : {})}>
    {children}
  </StyledDragHandle>
);

const noOp = (event: MouseEvent) => {
  event.stopPropagation();
  event.preventDefault();
};

export const LayerLabelEditor: React.FC<LayerLabelEditorProps> = ({
  layerId,
  label,
  onEdit,
  onFocus,
  onBlur
}) => (
  <InlineInput
    type="text"
    className="layer__title__editor"
    data-testid={dataTestIds.layerTitleEditor}
    value={label}
    onClick={noOp}
    onChange={onEdit}
    onFocus={onFocus}
    onBlur={onBlur}
    id={`${layerId}:input-layer-label`}
  />
);

export function LayerTitleSectionFactory() {
  const StyledLayerTitleSection = styled.div`
    margin-left: 4px;
    flex-grow: 1;
    align-items: center;
    display: flex;
    .layer__title__inner {
      flex-grow: 1;
    }

    .layer__title__type {
      color: ${props => props.theme.subtextColor};
      font-size: 10px;
      line-height: 12px;
      letter-spacing: 0.37px;
      text-transform: capitalize;
    }
  `;
  const LayerTitleSection: React.FC<LayerTitleSectionProps> = ({
    layerType,
    layerId,
    label,
    onUpdateLayerLabel,
    onFocus,
    onBlur
  }) => (
    <StyledLayerTitleSection className="layer__title">
      <div>
        <LayerLabelEditor
          layerId={layerId}
          label={label}
          onEdit={onUpdateLayerLabel}
          onFocus={onFocus}
          onBlur={onBlur}
        />
        <div className="layer__title__type">
          {layerType && <FormattedMessage id={`layer.type.${layerType.toLowerCase()}`} />}
        </div>
      </div>
    </StyledLayerTitleSection>
  );
  return LayerTitleSection;
}

LayerPanelHeaderActionSectionFactory.deps = [PanelHeaderActionFactory];

export function LayerPanelHeaderActionSectionFactory(
  PanelHeaderAction: ReturnType<typeof PanelHeaderActionFactory>
) {
  const LayerPanelHeaderActionSection: React.FC<LayerPanelHeaderActionSectionProps> = (
    props: LayerPanelHeaderActionSectionProps
  ) => {
    const {
      isConfigActive,
      allowDuplicate,
      isVisible,
      hiddenByGroup,
      isValid,
      layerId,
      onToggleVisibility,
      onResetIsValid,
      onToggleEnableConfig,
      onDuplicateLayer,
      onRemoveLayer,
      onZoomToLayer,
      onToggleJsonEditor,
      isJsonEditorActive,
      showJsonEditor,
      showRemoveLayer = true,
      isEditingLabel,
      actionIcons: customActionIcons
    } = props;
    const [isOptionsOpen, setIsOptionsOpen] = useState(false);
    // Merge custom actionIcons with defaults to avoid breaking changes
    const actionIcons = {...defaultActionIcons, ...customActionIcons};
    const selectAction =
      (handler?: MouseEventHandler) => (event: MouseEvent<HTMLButtonElement>) => {
        handler?.(event);
        setIsOptionsOpen(false);
      };
    const optionItems: ContextMenuAction[] = [
      {
        className: 'layer__zoom-to-layer',
        labelId: 'tooltip.zoomToLayer',
        Icon: actionIcons.crosshairs,
        iconHeight: '14px',
        onClick: selectAction(onZoomToLayer)
      },
      {
        className: 'layer__duplicate',
        labelId: 'tooltip.duplicateLayer',
        Icon: actionIcons.duplicate,
        iconHeight: '14px',
        disabled: !allowDuplicate,
        onClick: selectAction(onDuplicateLayer)
      }
    ];
    if (showJsonEditor && onToggleJsonEditor) {
      optionItems.push({
        className: 'layer__json-editor',
        labelId: 'tooltip.editLayerJson',
        Icon: actionIcons.json || CodeAlt,
        iconHeight: '14px',
        active: Boolean(isJsonEditorActive),
        onClick: selectAction(onToggleJsonEditor)
      });
    }
    const removeAction: ContextMenuAction | null = showRemoveLayer
      ? {
          className: 'layer__remove-layer',
          labelId: 'tooltip.removeLayer',
          Icon: actionIcons.remove,
          iconHeight: '16px',
          destructive: true,
          onClick: selectAction(onRemoveLayer)
        }
      : null;
    return (
      <HeaderActionSection className="layer-panel__header__actions" isEditingLabel={isEditingLabel}>
        <PanelHeaderAction
          className="layer__options-toggle"
          testId="layer-options-toggle"
          id={layerId}
          tooltip="tooltip.moreOptions"
          onClick={event => {
            event.stopPropagation();
            setIsOptionsOpen(open => !open);
          }}
          IconComponent={actionIcons.more || Overflow}
        />
        <Portaled isOpened={isOptionsOpen} left={0} top={0} onClose={() => setIsOptionsOpen(false)}>
          <ContextMenuList
            className="layer-options-menu"
            items={optionItems}
            footer={removeAction}
          />
        </Portaled>
        {isValid && hiddenByGroup ? (
          <FormattedMessage id="tooltip.layerHiddenByGroup">
            {label => (
              <HiddenEyeTarget title={String(label)} onClick={noOp}>
                <PanelHeaderAction
                  className="layer__visibility-toggle"
                  ariaLabel={String(label)}
                  pressed={false}
                  disabled
                  IconComponent={actionIcons.hidden}
                />
              </HiddenEyeTarget>
            )}
          </FormattedMessage>
        ) : isValid ? (
          <PanelHeaderAction
            className="layer__visibility-toggle"
            id={layerId}
            tooltip={isVisible ? 'tooltip.hideLayer' : 'tooltip.showLayer'}
            onClick={onToggleVisibility}
            IconComponent={isVisible ? actionIcons.visible : actionIcons.hidden}
          />
        ) : (
          <PanelHeaderAction
            className="layer__is-valid-refresh"
            id={layerId}
            tooltip={'tooltip.resetAfterError'}
            onClick={onResetIsValid}
            IconComponent={actionIcons.resetIsValid}
          />
        )}

        <PanelHeaderAction
          className={classnames('layer__enable-config ', {
            'is-open': isConfigActive
          })}
          id={layerId}
          tooltip={'tooltip.layerSettings'}
          onClick={onToggleEnableConfig}
          IconComponent={
            isConfigActive
              ? actionIcons.disableConfig || actionIcons.enableConfig
              : actionIcons.enableConfig
          }
        />
      </HeaderActionSection>
    );
  };

  return LayerPanelHeaderActionSection;
}

const StyledHeaderWaring = styled.div`
  position: absolute;
  right: -9px;
  top: calc(50% - 9px);
  color: ${({theme}) => theme.notificationColors.warning};
`;

export const HeaderWarning = ({warning, id}) => (
  <StyledHeaderWaring>
    <WarningSign data-tip data-for={`layer-${id}-warning`} height="16px" />
    <Tooltip id={`layer-${id}-warning`} type="warning" effect="solid" textColor="black">
      {warning}
    </Tooltip>
  </StyledHeaderWaring>
);

const RotatedIcon = styled.div`
  display: inline-flex;
  transform: rotate(180deg);
`;

const defaultActionIcons = {
  remove: props => <Trash {...props} height="16px" />,
  visible: props => <EyeSeen {...props} height="16px" />,
  hidden: props => <EyeUnseen {...props} height="16px" />,
  enableConfig: props => <ArrowDown {...props} height="18px" />,
  disableConfig: props => (
    <RotatedIcon>
      <ArrowDown {...props} height="18px" />
    </RotatedIcon>
  ),
  duplicate: props => <Copy {...props} height="14px" />,
  resetIsValid: Reset,
  crosshairs: props => <ZoomIn {...props} height="14px" />,
  json: props => <CodeAlt {...props} height="14px" />,
  more: props => <Overflow {...props} height="16px" />
};

LayerPanelHeaderFactory.deps = [LayerTitleSectionFactory, LayerPanelHeaderActionSectionFactory];

function LayerPanelHeaderFactory(
  LayerTitleSection: ReturnType<typeof LayerTitleSectionFactory>,
  LayerPanelHeaderActionSection: ReturnType<typeof LayerPanelHeaderActionSectionFactory>
) {
  const LayerPanelHeader: React.FC<LayerPanelHeaderProps> = props => {
    const {
      isConfigActive,
      isDragNDropEnabled = true,
      isValid,
      warning,
      label,
      layerId,
      layerType,
      labelRCGColorValues,
      onUpdateLayerLabel,
      onToggleEnableConfig,
      listeners
    } = props;
    const [isEditingLabel, setIsEditingLabel] = useState(false);
    return (
      <StyledLayerPanelHeader
        className={classnames('layer-panel__header', {
          'sort--handle': !isConfigActive
        })}
        isValid={isValid}
        warning={Boolean(warning)}
        $active={isConfigActive}
        labelRCGColorValues={labelRCGColorValues}
        onClick={onToggleEnableConfig}
      >
        {warning ? <HeaderWarning warning={warning} id={layerId} /> : null}
        <HeaderLabelSection className="layer-panel__header__content">
          {isDragNDropEnabled ? (
            <DragHandle className="layer__drag-handle" listeners={listeners}>
              <VertDots height="20px" />
            </DragHandle>
          ) : (
            <div className="layer__drag-handle__placeholder" />
          )}
          <LayerTitleSection
            layerId={layerId}
            label={label}
            onUpdateLayerLabel={onUpdateLayerLabel}
            layerType={layerType}
            onFocus={() => {
              setIsEditingLabel(true);
            }}
            onBlur={() => {
              setIsEditingLabel(false);
            }}
          />
        </HeaderLabelSection>
        <LayerPanelHeaderActionSection {...props} isEditingLabel={isEditingLabel} />
      </StyledLayerPanelHeader>
    );
  };

  return LayerPanelHeader;
}

export default LayerPanelHeaderFactory;
