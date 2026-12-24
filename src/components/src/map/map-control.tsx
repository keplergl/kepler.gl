// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import styled from 'styled-components';
import KeplerGlLogo from '../common/logo';
import CameraBookmarkControl from './camera-bookmark-control';

// factories
import SplitMapButtonFactory from './split-map-button';
import Toggle3dButtonFactory from './toggle-3d-button';
import MapLegendPanelFactory from './map-legend-panel';
import MapDrawPanelFactory from './map-draw-panel';
import LocalePanelFactory from './locale-panel';
import ThemeToggleButtonFactory from './theme-toggle-button';
import MapNavigationControlFactory from './map-navigation-control';
import {Layer} from '@kepler.gl/layers';
import {
  Annotation,
  CameraBookmark,
  CameraTour,
  Effect,
  Editor,
  LayerVisConfig,
  LayerOrder,
  MapControls,
  MapInfo,
  MapState,
  ChartConfig
} from '@kepler.gl/types';
import type {VisState} from '@kepler.gl/schemas';
import {Datasets} from '@kepler.gl/table';
import {MapStateActions, UIStateActions, VisStateActions} from '@kepler.gl/actions';
import {getApplicationConfig} from '@kepler.gl/utils';
import {MapViewMode} from '@kepler.gl/constants';

import AnnotationControlFactory from './annotations/annotation-control';
import MapInfoPanelFactory from './map-info-panel';
import ViewportJsonEditorControlFactory from './viewport-json-editor';
import MapAnimationControlFactory from './animation-control';
import FullscreenButtonFactory from './fullscreen-button';

interface StyledMapControlProps {
  $top?: number;
}

const StyledMapControl = styled.div<StyledMapControlProps>`
  right: 0;
  padding: ${props => props.theme.mapControl.padding}px;
  z-index: 10;
  margin-top: ${props => props.$top || 0}px;
  position: absolute;
  display: grid;
  row-gap: 8px;
  justify-items: end;
  pointer-events: none; /* prevent padding from blocking input */
  & > * {
    /* all children should allow input */
    pointer-events: all;
  }
`;

const LegendLogo = <KeplerGlLogo version={false} appName="kepler.gl" />;

export type MapControlProps = {
  datasets: Datasets;
  dragRotate: boolean;
  isSplit: boolean;
  primary: boolean;
  layers: Layer[];
  layerOrder?: LayerOrder;
  dataTimeSource?: Pick<VisState, 'layers' | 'animationConfig' | 'filters'>;
  layersToRender: {[key: string]: boolean};
  mapIndex: number;
  mapControls: MapControls;
  onTogglePerspective: () => void;
  onSetMapViewMode?: (mode: MapViewMode) => void;
  mapViewMode?: MapViewMode;
  onToggleSplitMap: typeof MapStateActions.toggleSplitMap;
  onSetMapSplitMode?: typeof MapStateActions.setMapSplitMode;
  onToggleSplitMapViewport: ({
    isViewportSynced,
    isZoomLocked
  }: {
    isViewportSynced: boolean;
    isZoomLocked: boolean;
  }) => void;
  onMapToggleLayer: (layerId: string) => void;
  onToggleMapControl: (control: string) => void;
  onSetEditorMode: (mode: string) => void;
  onToggleEditorVisibility: () => void;
  onConvertEditorFeaturesToLayer?: () => void;
  onLayerVisConfigChange: (oldLayer: Layer, newVisConfig: Partial<LayerVisConfig>) => void;
  onToggleLayerVisibility?: (layer: Layer) => void;
  hideInvisibleLayers?: boolean;
  top: number;
  onSetLocale: typeof UIStateActions.setLocale;
  onSetTheme: typeof UIStateActions.setTheme;
  availableLocales: string[];
  locale: string;
  themeName?: string;
  logoComponent?: React.FC | React.ReactNode;
  isExport?: boolean;
  cameraBookmarks?: CameraBookmark[];
  cameraTour?: CameraTour | null;
  effects?: Effect[];
  annotations?: readonly Annotation[];
  onEditCamera?: (stopId?: string) => void;
  onCameraBookmarksChange?: (bookmarks: CameraBookmark[]) => void;

  setMapControlSettings: typeof UIStateActions.setMapControlSettings;
  setMapControlVisibility?: typeof UIStateActions.setMapControlVisibility;
  activeSidePanel: string | null;

  // optional
  mapState?: MapState;
  mapStateActions?: typeof MapStateActions;
  readOnly?: boolean;
  scale?: number;
  mapLayers?: {[key: string]: boolean};
  editor: Editor;
  actionComponents?: React.ComponentType<any>[];
  mapHeight?: number;
  splitMaps?: {layers: {[key: string]: boolean}}[];
  onToggleLayerForMap?: (mapIndex: number, layerId: string) => void;
  charts?: ChartConfig[];
  visStateActions?: typeof VisStateActions;
  mapInfo?: Partial<MapInfo>;
};

MapControlFactory.deps = [
  SplitMapButtonFactory,
  Toggle3dButtonFactory,
  MapLegendPanelFactory,
  MapDrawPanelFactory,
  LocalePanelFactory,
  ThemeToggleButtonFactory,
  AnnotationControlFactory,
  MapNavigationControlFactory,
  ViewportJsonEditorControlFactory,
  MapInfoPanelFactory,
  MapAnimationControlFactory,
  FullscreenButtonFactory
];

function MapControlFactory(
  SplitMapButton: ReturnType<typeof SplitMapButtonFactory>,
  Toggle3dButton: ReturnType<typeof Toggle3dButtonFactory>,
  MapLegendPanel: ReturnType<typeof MapLegendPanelFactory>,
  MapDrawPanel: ReturnType<typeof MapDrawPanelFactory>,
  LocalePanel: ReturnType<typeof LocalePanelFactory>,
  ThemeToggleButton: ReturnType<typeof ThemeToggleButtonFactory>,
  AnnotationControl: ReturnType<typeof AnnotationControlFactory>,
  MapNavigationControl: ReturnType<typeof MapNavigationControlFactory>,
  ViewportJsonEditorControl: ReturnType<typeof ViewportJsonEditorControlFactory>,
  MapInfoPanel: ReturnType<typeof MapInfoPanelFactory>,
  AnimationControl?: ReturnType<typeof MapAnimationControlFactory>,
  FullscreenButton?: ReturnType<typeof FullscreenButtonFactory>
) {
  const DEFAULT_ACTIONS = [
    MapInfoPanel,
    SplitMapButton,
    Toggle3dButton,
    MapDrawPanel,
    AnnotationControl,
    LocalePanel,
    ThemeToggleButton,
    ViewportJsonEditorControl,
    MapLegendPanel,
    ...(AnimationControl ? [AnimationControl] : []),
    ...(FullscreenButton ? [FullscreenButton] : [])
  ];

  const MapControl: React.FC<MapControlProps> & {
    defaultActionComponents: MapControlProps['actionComponents'];
  } = ({
    actionComponents = DEFAULT_ACTIONS,
    isSplit = false,
    top = 0,
    mapIndex = 0,
    logoComponent = LegendLogo,
    mapState,
    mapStateActions,
    themeName,
    onSetTheme,
    ...restProps
  }) => {
    const actionComponentProps = {
      isSplit,
      mapIndex,
      logoComponent,
      mapState,
      onSetMapSplitMode: getApplicationConfig().enableSwipeMode
        ? mapStateActions?.setMapSplitMode
        : undefined,
      ...restProps,
      themeName,
      onSetTheme
    };
    return (
      <StyledMapControl className="map-control" $top={top}>
        <CameraBookmarkControl
          mapIndex={mapIndex}
          bookmarks={restProps.cameraBookmarks}
          onBookmarksChange={restProps.readOnly ? undefined : restProps.onCameraBookmarksChange}
          mapControls={restProps.mapControls}
          setMapControlSettings={restProps.setMapControlSettings}
          setMapControlVisibility={restProps.setMapControlVisibility}
          activeSidePanel={restProps.activeSidePanel}
          mapState={mapState}
          mapStateActions={mapStateActions}
          isExport={restProps.isExport}
        />
        {actionComponents.map((ActionComponent, index) => (
          <ActionComponent key={index} className="map-control-action" {...actionComponentProps} />
        ))}
        {mapState && mapStateActions && !restProps.isExport ? (
          <MapNavigationControl
            mapState={mapState}
            mapIndex={mapIndex}
            mapStateActions={mapStateActions}
          />
        ) : null}
      </StyledMapControl>
    );
  };

  MapControl.defaultActionComponents = DEFAULT_ACTIONS;

  MapControl.displayName = 'MapControl';

  return Object.assign(React.memo(MapControl), {defaultActionComponents: DEFAULT_ACTIONS});
}

export default MapControlFactory;
