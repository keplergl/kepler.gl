// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {useIntl} from 'react-intl';

import {
  Annotation,
  DatasetAttribution,
  CameraBookmark,
  CameraTour,
  InteractionConfig,
  LayerOrder,
  MapInfo,
  MapState
} from '@kepler.gl/types';
import {MapStateActions, UIStateActions, VisStateActions} from '@kepler.gl/actions';
import {getApplicationConfig} from '@kepler.gl/utils';
import AdditionalAttributions from './interaction-panel/additional-attributions';
import CameraBookmarks from './interaction-panel/camera-bookmarks';
import CameraTourConfig, {CameraTourConfigProps} from './interaction-panel/camera-tour-config';
import {Datasets} from '@kepler.gl/table';
import {Layer} from '@kepler.gl/layers';

import InteractionPanelFactory from './interaction-panel/interaction-panel';
import LegendConfigFactory from './interaction-panel/legend-config';
import MapInfoConfigFactory from './interaction-panel/map-info-config';
import ZoomOpacityConfigFactory from './interaction-panel/zoom-opacity-config';
import PanelTitleFactory from './panel-title';
import {PanelHeaderActionIcon} from './panel-header-action';

import {PanelMeta} from './common/types';

/** Right-hand map when split viewports are independent; otherwise the shared map zoom. */
function fadeOnZoomMarkerZoom(mapState?: MapState): number | undefined {
  const rightZoom = mapState?.splitMapViewports?.[1]?.zoom;
  if (
    mapState?.isSplit &&
    !mapState.isViewportSynced &&
    mapState.splitMapViewports.length > 1 &&
    Number.isFinite(rightZoom)
  ) {
    return rightZoom;
  }
  return mapState?.zoom;
}

type InteractionManagerProps = {
  interactionConfig: InteractionConfig;
  datasets: Datasets;
  visStateActions: typeof VisStateActions;
  uiStateActions?: typeof UIStateActions;
  panelMetadata: PanelMeta;
  layers?: readonly Layer[];
  annotations?: readonly Annotation[];
  layerOrder?: LayerOrder;
  mapLegendActive?: boolean;
  mapInfo?: Partial<MapInfo>;
  mapInfoShow?: boolean;
  mapInfoActive?: boolean;
  mapState?: MapState;
  additionalAttributions?: DatasetAttribution[];
  cameraBookmarks?: CameraBookmark[];
  cameraBookmarksEnabled?: boolean;
  cameraTour?: CameraTour | null;
  cameraTourEnabled?: boolean;
  cameraTourPathVisible?: boolean;
  cameraTourSelection?: CameraTourConfigProps['selection'];
  mapStateActions?: typeof MapStateActions;
  actionIcons?: {
    settings?: PanelHeaderActionIcon;
  };
  interactionConfigIcons?: {
    [key: string]: React.ElementType;
  };
};

InteractionManagerFactory.deps = [
  InteractionPanelFactory,
  PanelTitleFactory,
  LegendConfigFactory,
  ZoomOpacityConfigFactory,
  MapInfoConfigFactory
];

function InteractionManagerFactory(
  InteractionPanel: ReturnType<typeof InteractionPanelFactory>,
  PanelTitle: ReturnType<typeof PanelTitleFactory>,
  LegendConfig: ReturnType<typeof LegendConfigFactory>,
  ZoomOpacityConfig: ReturnType<typeof ZoomOpacityConfigFactory>,
  MapInfoConfig: ReturnType<typeof MapInfoConfigFactory>
) {
  const InteractionManager: React.FC<InteractionManagerProps> = ({
    interactionConfig,
    datasets,
    visStateActions,
    uiStateActions,
    panelMetadata,
    layers,
    annotations = [],
    layerOrder,
    mapLegendActive,
    mapInfo,
    mapInfoShow,
    mapInfoActive,
    mapState,
    additionalAttributions,
    cameraBookmarks,
    cameraBookmarksEnabled,
    cameraTour,
    cameraTourEnabled,
    cameraTourPathVisible,
    cameraTourSelection,
    mapStateActions,
    actionIcons,
    interactionConfigIcons
  }) => {
    const {interactionConfigChange: onConfigChange, setColumnDisplayFormat} = visStateActions;
    const intl = useIntl();
    const {enableAdditionalAttributions, enableCameraBookmarks, enableCameraTour} =
      getApplicationConfig();
    const mapInfoPanel = (
      <>
        <MapInfoConfig
          mapInfo={mapInfo}
          mapInfoShow={mapInfoShow}
          mapInfoActive={mapInfoActive}
          visStateActions={visStateActions}
          uiStateActions={uiStateActions}
          actionIcons={actionIcons}
        />
        {enableAdditionalAttributions && (
          <AdditionalAttributions
            credits={additionalAttributions}
            onChange={visStateActions.setAdditionalAttributions}
          />
        )}
      </>
    );

    return (
      <div className="interaction-manager">
        <PanelTitle
          className="interaction-manager-title"
          title={intl.formatMessage({id: panelMetadata.label})}
        />
        {Object.keys(interactionConfig).map(key => {
          if (key === 'annotation') {
            return null;
          }
          if (key === 'legend') {
            return layers ? (
              <LegendConfig
                key={key}
                layers={layers}
                layerOrder={layerOrder}
                visStateActions={visStateActions}
                uiStateActions={uiStateActions}
                legendConfig={interactionConfig.legend}
                mapLegendActive={mapLegendActive}
                actionIcons={actionIcons}
              />
            ) : null;
          }
          if (key === 'zoomOpacity') {
            return layers ? (
              <ZoomOpacityConfig
                key={key}
                layers={layers}
                annotations={annotations}
                zoomOpacityConfig={interactionConfig.zoomOpacity}
                zoom={fadeOnZoomMarkerZoom(mapState)}
                visStateActions={visStateActions}
                actionIcons={actionIcons}
              />
            ) : null;
          }
          const panel = (
            <InteractionPanel
              key={key}
              datasets={datasets}
              config={interactionConfig[key]}
              onConfigChange={onConfigChange}
              setColumnDisplayFormat={setColumnDisplayFormat}
              actionIcons={actionIcons}
              interactionConfigIcons={interactionConfigIcons}
            />
          );
          if (key !== 'geocoder') {
            return panel;
          }
          return (
            <React.Fragment key="geocoder-and-map-info">
              {panel}
              {mapInfoPanel}
            </React.Fragment>
          );
        })}
        {interactionConfig.geocoder ? null : mapInfoPanel}
        {enableCameraBookmarks && (
          <CameraBookmarks
            bookmarks={cameraBookmarks}
            enabled={cameraBookmarksEnabled}
            uiStateActions={uiStateActions}
            mapState={mapState}
            mapStateActions={mapStateActions}
            visStateActions={visStateActions}
          />
        )}
        {enableCameraTour && (
          <CameraTourConfig
            tour={cameraTour}
            annotations={annotations}
            enabled={cameraTourEnabled}
            pathVisible={cameraTourPathVisible}
            selection={cameraTourSelection}
            uiStateActions={uiStateActions}
            bookmarks={cameraBookmarks}
            mapState={mapState}
            mapStateActions={mapStateActions}
            visStateActions={visStateActions}
          />
        )}
      </div>
    );
  };

  return InteractionManager;
}

export default InteractionManagerFactory;
