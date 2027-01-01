// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {
  CSSProperties,
  ChangeEventHandler,
  Component,
  MouseEventHandler,
  TouchEventHandler
} from 'react';
import {FormattedMessage} from '@kepler.gl/localization';
import styled from 'styled-components';

import {ActionHandler, MapStateActions, VisStateActions, toggleModal} from '@kepler.gl/actions';
import {dataTestIds, GLOBE_SUPPORTED_LAYERS} from '@kepler.gl/constants';
import {Layer, LayerBaseConfig} from '@kepler.gl/layers';
import {Datasets} from '@kepler.gl/table';
import {ColorUI, LayerVisConfig, MapState, NestedPartial, SplitMap} from '@kepler.gl/types';
import LayerConfiguratorFactory from './layer-configurator';
import LayerPanelHeaderFactory from './layer-panel-header';
import LayerJsonEditorFactory from './layer-json-editor';
import {isJsonEditorEnabled} from '../../common/json-editor-utils';
import {SidebarLeftInsetContext} from '../side-bar';

type LayerPanelProps = {
  className?: string;
  style?: CSSProperties;
  onMouseDown?: MouseEventHandler;
  onTouchStart?: TouchEventHandler;
  layer: Layer;
  datasets: Datasets;
  layerTypeOptions: {
    id: string;
    label: string;
    icon: any; //
    requireData: any; //
  }[];
  isDraggable?: boolean;
  hiddenByGroup?: boolean;
  idx: number;
  mapState?: MapState;
  openModal: ActionHandler<typeof toggleModal>;
  layerColorUIChange: ActionHandler<typeof VisStateActions.layerColorUIChange>;
  layerConfigChange: ActionHandler<typeof VisStateActions.layerConfigChange>;
  layerVisualChannelConfigChange: ActionHandler<
    typeof VisStateActions.layerVisualChannelConfigChange
  >;
  layerSetIsValid: ActionHandler<typeof VisStateActions.layerSetIsValid>;
  layerTypeChange: ActionHandler<typeof VisStateActions.layerTypeChange>;
  layerVisConfigChange: ActionHandler<typeof VisStateActions.layerVisConfigChange>;
  layerTextLabelChange: ActionHandler<typeof VisStateActions.layerTextLabelChange>;
  removeLayer: ActionHandler<typeof VisStateActions.removeLayer>;
  zoomToLayer: ActionHandler<typeof MapStateActions.fitBounds>;
  duplicateLayer: ActionHandler<typeof VisStateActions.duplicateLayer>;
  listeners?: React.ElementType;
  layerToggleVisibility: ActionHandler<typeof VisStateActions.layerToggleVisibility>;
  updateDatasetProps?: ActionHandler<typeof VisStateActions.updateDatasetProps>;
  splitMap?: SplitMap;
};

const PanelWrapper = styled.div`
  font-size: 12px;
  border-radius: 1px;
  z-index: 1000;
  &.dragging {
    cursor: move;
  }
`;

LayerPanelFactory.deps = [
  LayerConfiguratorFactory,
  LayerPanelHeaderFactory,
  LayerJsonEditorFactory
];

function LayerPanelFactory(
  LayerConfigurator: ReturnType<typeof LayerConfiguratorFactory>,
  LayerPanelHeader: ReturnType<typeof LayerPanelHeaderFactory>,
  LayerJsonEditor: ReturnType<typeof LayerJsonEditorFactory>
): React.ComponentType<LayerPanelProps> {
  class LayerPanel extends Component<LayerPanelProps, {isJsonEditorActive: boolean}> {
    static contextType = SidebarLeftInsetContext;
    declare context: React.ContextType<typeof SidebarLeftInsetContext>;

    state = {isJsonEditorActive: false};
    updateLayerConfig = (newProp: Partial<LayerBaseConfig>) => {
      this.props.layerConfigChange(this.props.layer, newProp);
    };

    updateLayerType = (newType: string) => {
      // Only the layer type dropdown sets fitBounds. Programmatic
      // layerTypeChange and applyLayerConfig leave the camera alone.
      this.props.layerTypeChange(this.props.layer, newType, {fitBounds: true});
    };

    updateLayerVisConfig = (newVisConfig: Partial<LayerVisConfig>) => {
      this.props.layerVisConfigChange(this.props.layer, newVisConfig);
    };

    updateLayerColorUI = (...args: [string, NestedPartial<ColorUI>]) => {
      this.props.layerColorUIChange(this.props.layer, ...args);
    };

    updateLayerTextLabel = (...args: [number | 'all', string, any]) => {
      this.props.layerTextLabelChange(this.props.layer, ...args);
    };

    updateLayerVisualChannelConfig = (
      newConfig: Partial<LayerBaseConfig>,
      channel: string,
      newVisConfig?: Partial<LayerVisConfig>
    ) => {
      this.props.layerVisualChannelConfigChange(this.props.layer, newConfig, channel, newVisConfig);
    };

    _updateLayerLabel: ChangeEventHandler<HTMLInputElement> = ({target: {value}}) => {
      this.updateLayerConfig({label: value});
    };

    _toggleVisibility: MouseEventHandler = e => {
      e.stopPropagation();
      const isVisible = !this.props.layer.config.isVisible;
      this.props.layerToggleVisibility(this.props.layer.id, isVisible);
    };

    _resetIsValid: MouseEventHandler = e => {
      e?.stopPropagation();
      // Make the layer valid and visible again after an error
      this.props.layerSetIsValid(this.props.layer, true);
    };

    _toggleEnableConfig: MouseEventHandler = e => {
      e?.stopPropagation();
      const {
        layer: {
          config: {isConfigActive}
        }
      } = this.props;
      this.updateLayerConfig({isConfigActive: !isConfigActive});
    };

    _removeLayer: MouseEventHandler = e => {
      e?.stopPropagation();
      this.props.removeLayer(this.props.layer.id);
    };

    _zoomToLayer: MouseEventHandler = e => {
      e?.stopPropagation();
      const {layer, mapState, zoomToLayer} = this.props;
      const bounds = layer?.meta?.bounds;
      if (!bounds) return;

      if (mapState && !mapState.isSplit && !mapState.globe?.enabled && !mapState.pitch) {
        const left = this.context?.() ?? 0;
        if (left > 0 && left < mapState.width) {
          // Reserve vertical clearance on north-up maps without changing the rotated camera fit.
          const verticalPadding = Math.min(48, mapState.height / 4);
          zoomToLayer(
            bounds,
            mapState.bearing ? {left} : {left, top: verticalPadding, bottom: verticalPadding}
          );
          return;
        }
      }
      zoomToLayer(bounds);
    };

    _duplicateLayer: MouseEventHandler = e => {
      e?.stopPropagation();
      this.props.duplicateLayer(this.props.layer.id);
    };

    _toggleJsonEditor: MouseEventHandler = e => {
      e?.stopPropagation();
      const next = !this.state.isJsonEditorActive;
      this.setState({isJsonEditorActive: next});
      if (next && !this.props.layer.config.isConfigActive) {
        this.updateLayerConfig({isConfigActive: true});
      }
    };

    _closeJsonEditor = (e?: React.MouseEvent) => {
      e?.stopPropagation();
      this.setState({isJsonEditorActive: false});
    };

    render() {
      const {
        layer,
        datasets,
        hiddenByGroup,
        isDraggable,
        layerTypeOptions,
        listeners,
        splitMap,
        mapState
      } = this.props;
      const {config, isValid} = layer;
      const {isConfigActive} = config;
      const allowDuplicate =
        typeof layer.isValidToSave === 'function' && layer.isValidToSave() && isValid;
      const layerVisInSplitMap = splitMap?.layers?.[layer.id];

      const isVisible = !hiddenByGroup && (layerVisInSplitMap ?? config.isVisible);
      const globeWarning =
        mapState?.globe?.enabled &&
        isVisible &&
        GLOBE_SUPPORTED_LAYERS[layer.type ?? ''] === false ? (
          <FormattedMessage id={'layerManager.globeUnsupported'} values={{layerType: layer.type}} />
        ) : undefined;
      const tilesetLoadError = (layer as {tilesetLoadError?: 'token' | 'generic' | null})
        .tilesetLoadError;
      const tilesetWarning = tilesetLoadError ? (
        <FormattedMessage
          id={tilesetLoadError === 'token' ? 'layer.tile3dTokenError' : 'layer.tile3dLoadError'}
        />
      ) : undefined;

      return (
        <PanelWrapper
          className={`layer-panel ${this.props.className}`}
          data-testid={dataTestIds.layerPanel}
          style={this.props.style}
          onMouseDown={this.props.onMouseDown}
          onTouchStart={this.props.onTouchStart}
        >
          <LayerPanelHeader
            isConfigActive={isConfigActive}
            layerId={layer.id}
            isVisible={isVisible}
            hiddenByGroup={hiddenByGroup}
            isValid={isValid}
            label={config.label}
            labelRCGColorValues={config.dataId ? datasets[config.dataId].color : null}
            layerType={layer.type}
            allowDuplicate={allowDuplicate}
            warning={tilesetWarning || globeWarning}
            onToggleEnableConfig={this._toggleEnableConfig}
            onToggleVisibility={this._toggleVisibility}
            onResetIsValid={this._resetIsValid}
            onUpdateLayerLabel={this._updateLayerLabel}
            onRemoveLayer={this._removeLayer}
            onZoomToLayer={this._zoomToLayer}
            onDuplicateLayer={this._duplicateLayer}
            onToggleJsonEditor={this._toggleJsonEditor}
            isJsonEditorActive={this.state.isJsonEditorActive}
            showJsonEditor={isJsonEditorEnabled('layer')}
            isDragNDropEnabled={isDraggable}
            listeners={listeners}
          />
          {isConfigActive &&
            (this.state.isJsonEditorActive ? (
              <LayerJsonEditor layer={layer} onClose={this._closeJsonEditor} />
            ) : (
              <LayerConfigurator
                layer={layer}
                datasets={datasets}
                layerTypeOptions={layerTypeOptions}
                openModal={this.props.openModal}
                updateLayerColorUI={this.updateLayerColorUI}
                updateLayerConfig={this.updateLayerConfig}
                updateLayerVisualChannelConfig={this.updateLayerVisualChannelConfig}
                updateLayerType={this.updateLayerType}
                updateLayerTextLabel={this.updateLayerTextLabel}
                updateLayerVisConfig={this.updateLayerVisConfig}
                updateDatasetProps={this.props.updateDatasetProps}
                mapState={mapState}
              />
            ))}
        </PanelWrapper>
      );
    }
  }

  return LayerPanel;
}

export default LayerPanelFactory;
