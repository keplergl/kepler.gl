// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, createRef, Dispatch, useContext, useMemo} from 'react';
import Console from 'global/console';
import {bindActionCreators} from 'redux';
import styled, {withTheme, StyleSheetManager, ThemeProvider} from 'styled-components';
import {createSelector} from 'reselect';
import {connect as keplerGlConnect} from './connect/keplergl-connect';
import {IntlProvider} from 'react-intl';
import {messages} from '@kepler.gl/localization';
import {projectDataTimeFrame} from './animation/data-time-frame';
import {RootContext, FeatureFlagsContextProvider, FeatureFlags} from './context';
import {
  AttributionWithStyle,
  DatasetAttribution,
  OnErrorCallBack,
  OnSuccessCallBack,
  Viewport,
  MapState
} from '@kepler.gl/types';

import {
  MapStateActions,
  MapStyleActions,
  ProviderActions,
  UIStateActions,
  VisStateActions
} from '@kepler.gl/actions';

import {generateHashId} from '@kepler.gl/common-utils';

import {shouldForwardProp} from './common/styled-components';

type KeplerGlActions = {
  visStateActions: typeof VisStateActions;
  mapStateActions: typeof MapStateActions;
  mapStyleActions: typeof MapStyleActions;
  uiStateActions: typeof UIStateActions;
  providerActions: typeof ProviderActions;
};

import {
  DIMENSIONS,
  KEPLER_GL_NAME,
  KEPLER_GL_VERSION,
  THEME,
  DEFAULT_MAPBOX_API_URL,
  GEOCODER_DATASET_NAME,
  GEOCODER_ICON_COLOR,
  MISSING_MAPBOX_TOKEN
} from '@kepler.gl/constants';

import {LayerHistoryMapRoot, withLayerEditHistory} from './layer-history-shortcuts';
import SidePanelFactory from './side-panel';
import {getSidePanelTheme} from './side-panel/side-panel-theme';
import MapContainerFactory, {MapContainerProps} from './map-container';
import MapsLayoutFactory from './maps-layout';
import {MapViewStateContextProvider} from './map-view-state-context';
import BottomWidgetFactory from './bottom-widget';
import ModalContainerFactory from './modal-container';
import PlotContainerFactory from './plot-container';
import NotificationPanelFactory from './notification-panel';
import GeoCoderPanelFactory from './geocoder-panel';
import EffectManagerFactory from './effects/effect-manager';
import EffectAnimationPreviewProvider, {
  EffectAnimationPreviewContext
} from './effects/effect-animation-preview';
import DndContextFactory from './dnd-context';
import {CloudListProvider} from './hooks/use-cloud-list-provider';
import RemoteDatasetRefreshController from './remote-dataset-refresh-controller';
import CameraTourPlaybackProvider from './side-panel/interaction-panel/camera-tour-playback-provider';

import {
  filterObjectByPredicate,
  validateToken,
  mergeMessages,
  observeDimensions,
  unobserveDimensions,
  hasPortableWidth,
  normalizeAdditionalAttributions,
  getAnimatedVisibility,
  getApplicationConfig,
  getConfiguredThemes
} from '@kepler.gl/utils';

import {
  theme as basicTheme,
  themeLT,
  themeBS,
  themeSpace,
  breakPointValues
} from '@kepler.gl/styles';
import {canApplyLayerEdit, getLayersHiddenByGroup, KeplerGlState} from '@kepler.gl/reducers';
import {Provider} from '@kepler.gl/cloud-providers';

// Maybe we should think about exporting this or creating a variable
// as part of the base.js theme
const GlobalStyle = styled(LayerHistoryMapRoot)`
  font-family: ${props => props.theme.fontFamily};
  font-weight: ${props => props.theme.fontWeight};
  font-size: ${props => props.theme.fontSize};
  line-height: ${props => props.theme.lineHeight};

  *,
  *:before,
  *:after {
    -webkit-box-sizing: border-box;
    -moz-box-sizing: border-box;
    box-sizing: border-box;
  }

  ul {
    margin: 0;
    padding: 0;
  }

  li {
    margin: 0;
  }

  a {
    text-decoration: none;
    color: ${props => props.theme.labelColor};
  }

  :focus {
    outline: none;
  }

  .maplibregl-ctrl .maplibregl-ctrl-logo {
    display: none;
  }

  .mapboxgl-ctrl .mapboxgl-ctrl-logo {
    display: none;
  }
`;

type BottomWidgetOuterProps = {
  absolute?: boolean;
};

const BottomWidgetOuter = styled.div<BottomWidgetOuterProps>(
  ({absolute}) => `
  ${absolute ? 'position: absolute; bottom: 0; right: 0;' : ''}
  pointer-events: none; /* prevent padding from blocking input */
  & > * {
    /* all children should allow input */
    pointer-events: all;
  }`
);

export const isViewportDisjointed = props => {
  return (
    props.mapState.isSplit &&
    !props.mapState.isViewportSynced &&
    props.mapState.splitMapViewports.length > 1
  );
};

type MapStateProps = {
  mapState: MapState;
};

export const mapStateSelector = createSelector(
  [(props: MapStateProps) => props.mapState, (_: MapStateProps, index?: number) => index],
  (mapState: MapState, index?: number): MapState => {
    if (!Number.isFinite(index)) {
      // either no index arg or an invalid index was provided
      // it is expected to be either 0 or 1 when in split mode
      // only use the mapState
      return mapState;
    }

    return isViewportDisjointed({mapState})
      ? // mix together the viewport properties intended for this disjointed <MapContainer> with the other necessary mapState properties
        {...mapState, ...mapState.splitMapViewports[index || 0]}
      : // otherwise only use the mapState
        mapState;
  }
);

export const mapFieldsSelector = (props: KeplerGLProps, index = 0) => {
  const attribution = attributionSelector(props);
  return {
    getMapboxRef: props.getMapboxRef,
    mapboxApiAccessToken: props.mapboxApiAccessToken,
    mapboxApiUrl: props.mapboxApiUrl ? props.mapboxApiUrl : DEFAULT_KEPLER_GL_PROPS.mapboxApiUrl,
    mapState: mapStateSelector(props, index),
    datasetAttributions: attribution.sources,
    attributionLogos: attribution.logos,
    mapStyle: props.mapStyle,
    onDeckInitialized: props.onDeckInitialized,
    onViewStateChange: props.onViewStateChange,
    onMouseMove: props.onMouseMove,
    deckGlProps: props.deckGlProps,
    customGlobeBasemap: props.customGlobeBasemap,
    uiStateActions: props.uiStateActions,
    visStateActions: props.visStateActions,
    mapStateActions: props.mapStateActions,

    // visState
    visState: props.visState,

    // uiState
    activeSidePanel: props.uiState.activeSidePanel,
    mapControls: props.uiState.mapControls,
    readOnly: props.uiState.readOnly,
    locale: props.uiState.locale,
    uiTheme: props.uiState.theme,
    isLoadingIndicatorVisible: Number(props.visState.loadingIndicatorValue) > 0,
    sidePanelWidth: props.sidePanelWidth ?? DEFAULT_KEPLER_GL_PROPS.sidePanelWidth,

    // mapStyle
    topMapContainerProps: props.topMapContainerProps,
    bottomMapContainerProps: props.bottomMapContainerProps,

    // transformRequest for Mapbox basemaps
    transformRequest: props.transformRequest,

    RTLTextPlugin: props.RTLTextPlugin
  };
};

export function getVisibleDatasets(datasets) {
  // We don't want Geocoder dataset to be present in SidePanel dataset list
  return filterObjectByPredicate(datasets, key => key !== GEOCODER_DATASET_NAME);
}

export const sidePanelSelector = (props: KeplerGLProps, availableProviders, filteredDatasets) => ({
  appName: props.appName ? props.appName : DEFAULT_KEPLER_GL_PROPS.appName,
  version: props.version ? props.version : DEFAULT_KEPLER_GL_PROPS.version,
  appWebsite: props.appWebsite,
  mapStyle: props.mapStyle,
  mapState: props.mapState,
  onSaveMap: props.onSaveMap,
  uiState: props.uiState,
  mapStyleActions: props.mapStyleActions,
  visStateActions: props.visStateActions,
  uiStateActions: props.uiStateActions,
  mapStateActions: props.mapStateActions,

  datasets: filteredDatasets,
  filters: props.visState.filters,
  layers: props.visState.layers,
  annotations: props.visState.annotations,
  additionalAttributions: props.visState.additionalAttributions,
  cameraBookmarks: props.visState.cameraBookmarks,
  cameraTour: props.visState.cameraTour,
  layerOrder: props.visState.layerOrder,
  layerClasses: props.visState.layerClasses,
  interactionConfig: props.visState.interactionConfig,
  mapInfo: props.visState.mapInfo,
  layerBlending: props.visState.layerBlending,
  overlayBlending: props.visState.overlayBlending,
  groupBys: props.visState.groupBys,
  joins: props.visState.joins,
  suitabilities: props.visState.suitabilities,
  centroids: props.visState.centroids,

  width: props.sidePanelWidth ?? DEFAULT_KEPLER_GL_PROPS.sidePanelWidth,
  availableProviders,
  mapSaved: props.providerState.mapSaved
});

export const plotContainerSelector = (props: KeplerGLProps) => ({
  width: props.width,
  height: props.height,
  ratio: props.uiState.exportImage.ratio,
  resolution: props.uiState.exportImage.resolution,
  legend: props.uiState.exportImage.legend,
  charts: props.uiState.exportImage.charts,
  transparentBackground: props.uiState.exportImage.transparentBackground,
  center: props.uiState.exportImage.center,
  customMapState: props.uiState.exportImage.customMapState,
  imageSize: props.uiState.exportImage.imageSize,
  escapeXhtmlForWebpack: props.uiState.exportImage.escapeXhtmlForWebpack,

  mapFields: mapFieldsSelector(props),
  addNotification: props.uiStateActions.addNotification,
  setExportImageSetting: props.uiStateActions.setExportImageSetting,
  setExportImageDataUri: props.uiStateActions.setExportImageDataUri,
  setExportImageError: props.uiStateActions.setExportImageError,
  splitMaps: props.visState.splitMaps
});

export const isSplitSelector = (props: KeplerGLProps) =>
  props.visState.splitMaps && props.visState.splitMaps.length > 1;

export const bottomWidgetSelector = (props: KeplerGLProps, theme) => ({
  filters: props.visState.filters,
  datasets: props.visState.datasets,
  uiState: props.uiState,
  layers: props.visState.layers,
  animationConfig: props.visState.animationConfig,
  visStateActions: props.visStateActions,
  toggleModal: props.uiStateActions.toggleModal,
  sidePanelWidth:
    props.readOnly || props.uiState.readOnly
      ? 0
      : props.sidePanelWidth + theme.sidePanel.margin.left
});

export const modalContainerSelector = (props: KeplerGLProps, rootNode) => ({
  appName: props.appName ? props.appName : DEFAULT_KEPLER_GL_PROPS.appName,
  appWebsite: props.appWebsite,
  mapStyle: props.mapStyle,
  visState: props.visState,
  mapState: props.mapState,
  uiState: props.uiState,
  providerState: props.providerState,

  mapboxApiAccessToken: props.mapboxApiAccessToken,
  mapboxApiUrl: props.mapboxApiUrl,
  customGlobeBasemap: props.customGlobeBasemap,
  transformRequest: props.transformRequest,
  visStateActions: props.visStateActions,
  uiStateActions: props.uiStateActions,
  mapStyleActions: props.mapStyleActions,
  providerActions: props.providerActions,

  rootNode,
  // User defined cloud provider props
  cloudProviders: props.cloudProviders
    ? props.cloudProviders
    : DEFAULT_KEPLER_GL_PROPS.cloudProviders,
  onExportToCloudSuccess: props.onExportToCloudSuccess,
  onLoadCloudMapSuccess: props.onLoadCloudMapSuccess,
  onLoadCloudMapError: props.onLoadCloudMapError,
  onExportToCloudError: props.onExportToCloudError
});

export const geoCoderPanelSelector = (
  props: KeplerGLProps,
  dimensions: {width: number; height: number}
) => ({
  isGeocoderEnabled: props.visState.interactionConfig.geocoder.enabled,
  mapboxApiAccessToken: props.mapboxApiAccessToken,
  mapState: props.mapState,
  uiState: props.uiState,
  layerOrder: props.visState.layerOrder,
  updateVisData: props.visStateActions.updateVisData,
  removeDataset: props.visStateActions.removeDataset,
  updateMap: props.mapStateActions.updateMap,
  appWidth: dimensions.width,
  limitSearch: props.visState.interactionConfig.geocoder.config?.limitSearch ?? false,
  focusMode: props.visState.interactionConfig.geocoder.config?.focusMode,
  color: props.visState.interactionConfig.geocoder.config?.color ?? GEOCODER_ICON_COLOR
});

/**
 * Returns array of unique dataset attributions, each with title and url properties.
 */
export const datasetAttributionSelector = createSelector(
  [state => state.visState.datasets],
  datasets => {
    const uniqueAttributions: DatasetAttribution[] = [];
    Object.keys(datasets).forEach(key => {
      const ds = datasets[key];
      const attributions = ds?.metadata?.attributions;
      if (Array.isArray(attributions)) {
        attributions.forEach(attribution => {
          if (typeof attribution === 'string') {
            // attribution can be a raw string or a string with link tags
            const links = attribution.match(/<a[^]+?a>/g);
            if (links) {
              try {
                links?.forEach(link => {
                  const href = link.match(/href="([^"]*)/)?.[1];
                  const title = link.match(/title="([^"]*)/)?.[1];
                  if (href && title) {
                    uniqueAttributions.push({
                      title: `${link.indexOf('&copy;') >= 0 ? '© ' : ''}${title}`,
                      url: href
                    });
                  }
                });
              } catch (error) {
                // just ignore for now
              }
            } else {
              uniqueAttributions.push({title: attribution, url: null});
            }
          }
        });
      }
    });
    return uniqueAttributions;
  }
);

/** Credits for the layer data and for its optional elevation source */
const getLayerAttributions = (layer: any): AttributionWithStyle[] =>
  [layer.meta?.attribution, layer.meta?.elevationAttribution].filter(credit => credit?.title);

/**
 * Serialize the attributions of the layers drawn at `animationTimeMs`, or in the saved
 * state when no time is given. Comparing values lets createSelector detect in-place
 * mutations to layer.meta.
 */
const layerAttributionKeySelector = (state: any, animationTimeMs?: number | null): string => {
  const layers: any[] = state.visState?.layers ?? [];
  const hiddenByGroup = getLayersHiddenByGroup(state.visState?.layerOrder, animationTimeMs);
  return JSON.stringify(
    layers
      .filter(
        layer =>
          layer.config &&
          !hiddenByGroup.has(layer.id) &&
          getAnimatedVisibility(layer.config, animationTimeMs)
      )
      .flatMap(getLayerAttributions)
  );
};

/**
 * Collect unique layer-level attributions from visible layers.
 */
export const layerAttributionSelector = createSelector(
  [layerAttributionKeySelector],
  (key: string): AttributionWithStyle[] => {
    const attributions: AttributionWithStyle[] = [];
    for (const attr of JSON.parse(key) as AttributionWithStyle[]) {
      if (!attributions.find(a => a.title === attr.title && a.url === attr.url)) {
        attributions.push(attr);
      }
    }
    return attributions;
  }
);

export const attributionSelector = createSelector(
  [
    datasetAttributionSelector,
    layerAttributionSelector,
    (state: Pick<KeplerGLProps, 'visState'>) => state.visState.additionalAttributions
  ],
  (
    datasetAttributions: DatasetAttribution[],
    layerAttributions: AttributionWithStyle[],
    additionalAttributions: DatasetAttribution[] = []
  ): {
    sources: DatasetAttribution[];
    logos: AttributionWithStyle[];
  } => {
    const uniqueTextAttributions: DatasetAttribution[] = [...datasetAttributions];
    const logos: AttributionWithStyle[] = [];

    layerAttributions.forEach(layerAttribution => {
      if (
        !uniqueTextAttributions.find(
          a => a.title === layerAttribution.title && a.url === layerAttribution.url
        )
      ) {
        uniqueTextAttributions.push({title: layerAttribution.title, url: layerAttribution.url});
      }
      if (layerAttribution.logoUrl && !logos.find(a => a.logoUrl === layerAttribution.logoUrl)) {
        logos.push(layerAttribution);
      }
    });

    for (const credit of normalizeAdditionalAttributions(additionalAttributions)) {
      const index = uniqueTextAttributions.findIndex(
        a =>
          a.title === credit.title &&
          (a.url || null) === credit.url &&
          (!a.info || !credit.info || a.info === credit.info)
      );
      if (index === -1) {
        uniqueTextAttributions.push(credit);
      } else if (credit.info) {
        uniqueTextAttributions[index] = credit;
      }
    }

    return {sources: uniqueTextAttributions, logos};
  }
);

export const notificationPanelSelector = (props: KeplerGLProps) => ({
  removeNotification: props.uiStateActions.removeNotification,
  notifications: props.uiState.notifications
});

export const DEFAULT_KEPLER_GL_PROPS = {
  mapStyles: [],
  mapStylesReplaceDefault: false,
  mapboxApiUrl: DEFAULT_MAPBOX_API_URL,
  width: 800,
  height: 800,
  appName: KEPLER_GL_NAME,
  version: KEPLER_GL_VERSION,
  sidePanelWidth: DIMENSIONS.sidePanel.width,
  theme: {},
  cloudProviders: [],
  readOnly: false,
  featureFlags: {}
};

type KeplerGLBasicProps = {
  mapboxApiAccessToken: string;
  mapboxApiUrl?: string;
  id: string;
  width?: number;
  height?: number;

  appWebsite?: any;
  onSaveMap?: () => void;
  onViewStateChange?: (viewState: Viewport) => void;
  onDeckInitialized?: () => void;
  onKeplerGlInitialized?: () => void;
  getMapboxRef?: () => React.RefObject<any>;
  mapStyles?: {id: string; style?: object}[];
  mapStylesReplaceDefault?: boolean;
  appName?: string;
  version?: string;
  sidePanelWidth?: number;
  theme?: object;
  cloudProviders?: Provider[];
  deckGlProps?: object;
  customGlobeBasemap?: MapContainerProps['customGlobeBasemap'];
  onLoadCloudMapSuccess?: OnSuccessCallBack;
  onLoadCloudMapError?: OnErrorCallBack;
  onMouseMove?: (event: React.MouseEvent & {lngLat?: [number, number]}) => void;
  onExportToCloudSuccess?: OnSuccessCallBack;
  onExportToCloudError?: OnErrorCallBack;
  readOnly?: boolean;
  featureFlags?: FeatureFlags;

  localeMessages?: {[key: string]: {[key: string]: string}};
  dispatch: Dispatch<any>;

  topMapContainerProps?: object;
  bottomMapContainerProps?: object;

  transformRequest?: MapContainerProps['transformRequest'];

  /** Pass `false` to disable the remote RTL text plugin, or a URL string to self-host it. */
  RTLTextPlugin?: string | false;
};

type KeplerGLProps = KeplerGlState & KeplerGlActions & KeplerGLBasicProps;
type KeplerGLCompState = {
  dimensions: {width: number; height: number} | null;
};

KeplerGlFactory.deps = [
  BottomWidgetFactory,
  GeoCoderPanelFactory,
  MapContainerFactory,
  MapsLayoutFactory,
  ModalContainerFactory,
  SidePanelFactory,
  PlotContainerFactory,
  NotificationPanelFactory,
  DndContextFactory,
  EffectManagerFactory
];

function KeplerGlFactory(
  BottomWidget: ReturnType<typeof BottomWidgetFactory>,
  GeoCoderPanel: ReturnType<typeof GeoCoderPanelFactory>,
  MapContainer: ReturnType<typeof MapContainerFactory>,
  MapsLayout: ReturnType<typeof MapsLayoutFactory>,
  ModalContainer: ReturnType<typeof ModalContainerFactory>,
  SidePanel: ReturnType<typeof SidePanelFactory>,
  PlotContainer: ReturnType<typeof PlotContainerFactory>,
  NotificationPanel: ReturnType<typeof NotificationPanelFactory>,
  DndContext: ReturnType<typeof DndContextFactory>
): React.ComponentType<KeplerGLBasicProps & {selector: (...args: any[]) => KeplerGlState}> {
  const PreviewMapContainer = (props: MapContainerProps) => {
    const preview = useContext(EffectAnimationPreviewContext);
    const animationTimeMs = preview?.animationTimeMs;
    const frame = useMemo(
      () => projectDataTimeFrame(props.visState, animationTimeMs),
      [props.visState, animationTimeMs]
    );
    // Credit the layers drawn at the previewed frame. Layers can update their credits in place
    // without a parent render, and reselect caches by argument identity, so pass a new object
    // to read the current metadata.
    const attribution = attributionSelector({visState: props.visState}, animationTimeMs);
    return (
      <MapContainer
        {...props}
        animationSourceVisState={props.visState}
        animationSourceEffects={props.visState.effects}
        animationTimeMs={animationTimeMs}
        datasetAttributions={attribution.sources}
        attributionLogos={attribution.logos}
        visState={preview?.effects ? {...frame, effects: preview.effects} : frame}
      />
    );
  };

  /** @typedef {import('./kepler-gl').UnconnectedKeplerGlProps} KeplerGlProps */
  /** @augments React.Component<KeplerGlProps> */
  class KeplerGL extends Component<
    KeplerGLProps & {selector: (...args: any[]) => KeplerGlState},
    KeplerGLCompState
  > {
    static defaultProps = DEFAULT_KEPLER_GL_PROPS;

    state: KeplerGLCompState = {
      dimensions: null
    };

    componentDidMount() {
      if (getApplicationConfig().baseMapLibraryConfig?.['mapbox']?.mapLibName === 'Mapbox') {
        this._validateMapboxToken();
      }
      this._loadMapStyle();
      if (typeof this.props.onKeplerGlInitialized === 'function') {
        this.props.onKeplerGlInitialized();
      }
      if (this.root.current instanceof HTMLElement) {
        observeDimensions(this.root.current, this._handleResize);
      }
    }

    componentWillUnmount() {
      if (this.root.current instanceof HTMLElement) {
        unobserveDimensions(this.root.current);
      }
    }

    _handleResize = dimensions => {
      this.setState({dimensions});
    };

    static contextType = RootContext;

    root = createRef<HTMLDivElement | null>();
    bottomWidgetRef = createRef<HTMLDivElement>();

    /* selectors */
    themeSelector = props => props.theme;
    uiThemeSelector = props => props.uiState?.theme;
    availableThemeSelector = createSelector(
      this.themeSelector,
      this.uiThemeSelector,
      (theme, uiTheme) => {
        const configuredThemes = getConfiguredThemes();
        // A configured list drives named theme switching; otherwise the `theme` prop is used.
        const themeInput = configuredThemes.length
          ? configuredThemes.includes(uiTheme)
            ? uiTheme
            : configuredThemes[0]
          : theme;

        if (typeof themeInput === 'object' && themeInput !== null) {
          return {
            ...basicTheme,
            ...themeInput
          };
        }
        if (themeInput === THEME.light) {
          return themeLT;
        }
        if (themeInput === THEME.base) {
          return themeBS;
        }
        if (themeInput === THEME.space) {
          return themeSpace;
        }
        // THEME.dark and unknown values fall back to the default dark theme
        return basicTheme;
      }
    );

    sidePanelThemeSelector = createSelector(this.availableThemeSelector, getSidePanelTheme);

    datasetsSelector = props => props.visState.datasets;
    filteredDatasetsSelector = createSelector(this.datasetsSelector, getVisibleDatasets);

    availableProviders = createSelector(
      (props: KeplerGLProps) => props.cloudProviders,
      providers =>
        Array.isArray(providers) && providers.length
          ? {
              hasStorage: providers.some(p => p.hasPrivateStorage()),
              hasShare: providers.some(p => p.hasSharingUrl())
            }
          : {}
    );

    localeMessagesSelector = createSelector(
      (props: KeplerGLProps) => props.localeMessages,
      customMessages => (customMessages ? mergeMessages(messages, customMessages) : messages)
    );

    /* private methods */
    _validateMapboxToken() {
      const {mapboxApiAccessToken} = this.props;
      if (!validateToken(mapboxApiAccessToken)) {
        Console.warn(MISSING_MAPBOX_TOKEN);
      }
    }

    _loadMapStyle = () => {
      const defaultStyles = Object.values(this.props.mapStyle.mapStyles);
      // add id to custom map styles if not given
      const customStyles = (this.props.mapStyles || []).map(ms => ({
        ...ms,
        id: ms.id || generateHashId()
      }));

      const allStyles = [...customStyles, ...defaultStyles].reduce((accu, style) => {
        accu[style.id] = style;
        return accu;
      }, {});

      this.props.mapStyleActions.loadMapStyles(allStyles);
    };

    _deleteMapLabels = (containerId, layerId) => {
      this.props.visStateActions.toggleLayerForMap(containerId, layerId);
    };

    // eslint-disable-next-line complexity
    render() {
      const {
        id = 'map',
        width = DEFAULT_KEPLER_GL_PROPS.width,
        height = DEFAULT_KEPLER_GL_PROPS.height,
        uiState,
        visState,
        // readOnly override
        readOnly,

        // features
        featureFlags,

        // cloud providers
        cloudProviders = []
      } = this.props;

      const dimensions = this.state.dimensions || {width, height};
      const {
        splitMaps, // this will store support for split map view is necessary
        interactionConfig
      } = visState;

      const isSplit = isSplitSelector(this.props);
      const theme = this.availableThemeSelector(this.props);
      const localeMessages = this.localeMessagesSelector(this.props);
      const isExportingImage = uiState.exportImage.exporting;
      const availableProviders = this.availableProviders(this.props);

      const filteredDatasets = this.filteredDatasetsSelector(this.props);
      const sideFields = sidePanelSelector(this.props, availableProviders, filteredDatasets);
      const plotContainerFields = plotContainerSelector(this.props);
      const bottomWidgetFields = bottomWidgetSelector(this.props, theme);
      const modalContainerFields = modalContainerSelector(this.props, this.root.current);
      const geoCoderPanelFields = geoCoderPanelSelector(this.props, dimensions);
      const notificationPanelFields = notificationPanelSelector(this.props);

      const mapContainers = !isSplit
        ? [
            <PreviewMapContainer
              primary={true}
              key={0}
              index={0}
              {...mapFieldsSelector(this.props)}
              containerId={0}
              deleteMapLabels={this._deleteMapLabels}
            />
          ]
        : splitMaps.map((settings, index) => (
            <PreviewMapContainer
              key={index}
              index={index}
              primary={index === 1}
              {...mapFieldsSelector(this.props, index)}
              containerId={index}
              deleteMapLabels={this._deleteMapLabels}
            />
          ));

      return (
        <RootContext.Provider value={this.root}>
          <FeatureFlagsContextProvider featureFlags={featureFlags}>
            <IntlProvider locale={uiState.locale} messages={localeMessages[uiState.locale]}>
              <StyleSheetManager shouldForwardProp={shouldForwardProp}>
                <ThemeProvider theme={theme}>
                  <CloudListProvider providers={cloudProviders}>
                    <GlobalStyle
                      editable={!readOnly && !uiState.readOnly && !uiState.currentModal}
                      canUndo={canApplyLayerEdit(visState, 'undo')}
                      canRedo={canApplyLayerEdit(visState, 'redo')}
                      historyActions={this.props.visStateActions}
                      className="kepler-gl"
                      id={`kepler-gl__${id}`}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        position: 'relative',
                        width: `${width}px`,
                        height: `${height}px`
                      }}
                      ref={this.root}
                    >
                      <NotificationPanel {...notificationPanelFields} />
                      <RemoteDatasetRefreshController
                        datasets={visState.datasets}
                        refreshDataset={this.props.visStateActions.refreshDataset}
                      />
                      <EffectAnimationPreviewProvider
                        effects={visState.effects}
                        enabled={!uiState.currentModal && !isExportingImage}
                        cameraTour={visState.cameraTour}
                        cameraEnabled={Boolean(uiState.mapControls.cameraTour?.show)}
                        updateMap={this.props.mapStateActions.updateMap}
                        globe={Boolean(this.props.mapState.globe?.enabled)}
                        layers={visState.layers}
                        animationConfig={visState.animationConfig}
                        filters={visState.filters}
                        layerOrder={visState.layerOrder}
                        annotations={visState.annotations}
                      >
                        <CameraTourPlaybackProvider
                          tour={visState.cameraTour}
                          mapState={this.props.mapState}
                          updateMap={this.props.mapStateActions.updateMap}
                          enabled={Boolean(uiState.mapControls.cameraTour?.show)}
                          request={uiState.cameraTourPlaybackRequest}
                        >
                          <MapViewStateContextProvider mapState={this.props.mapState}>
                            <DndContext visState={visState}>
                              {!uiState.readOnly && !readOnly && (
                                <ThemeProvider theme={this.sidePanelThemeSelector(this.props)}>
                                  <SidePanel {...sideFields} />
                                </ThemeProvider>
                              )}
                              <MapsLayout
                                provideViewState={false}
                                className="maps"
                                mapState={this.props.mapState}
                                onSetSwipeComparePercentage={
                                  this.props.mapStateActions.setSwipeComparePercentage
                                }
                              >
                                {mapContainers}
                              </MapsLayout>
                            </DndContext>
                          </MapViewStateContextProvider>
                        </CameraTourPlaybackProvider>
                      </EffectAnimationPreviewProvider>
                      {isExportingImage && <PlotContainer {...plotContainerFields} />}
                      {/* 1 geocoder: single mode OR split mode and synced viewports */}
                      {!isViewportDisjointed(this.props) && interactionConfig.geocoder.enabled && (
                        <GeoCoderPanel
                          {...geoCoderPanelFields}
                          index={0}
                          unsyncedViewports={false}
                        />
                      )}
                      {/* 2 geocoders: split mode and unsynced viewports */}
                      {isViewportDisjointed(this.props) &&
                        interactionConfig.geocoder.enabled &&
                        mapContainers.map((_mapContainer, index) => (
                          <GeoCoderPanel
                            key={index}
                            {...geoCoderPanelFields}
                            index={index}
                            unsyncedViewports={true}
                          />
                        ))}
                      <BottomWidgetOuter absolute={!hasPortableWidth(breakPointValues)}>
                        <BottomWidget
                          rootRef={this.bottomWidgetRef}
                          {...bottomWidgetFields}
                          containerW={dimensions.width}
                          readOnly={readOnly}
                          theme={theme}
                        />
                      </BottomWidgetOuter>
                      <ModalContainer
                        {...modalContainerFields}
                        containerW={dimensions.width}
                        containerH={dimensions.height}
                      />
                    </GlobalStyle>
                  </CloudListProvider>
                </ThemeProvider>
              </StyleSheetManager>
            </IntlProvider>
          </FeatureFlagsContextProvider>
        </RootContext.Provider>
      );
    }
  }

  const ConnectedMap = keplerGlConnect(
    mapStateToProps,
    makeMapDispatchToProps
  )(withTheme(KeplerGL));
  return withLayerEditHistory(ConnectedMap as ReturnType<typeof KeplerGlFactory>);
}

export function mapStateToProps(state: KeplerGlState, props: KeplerGLProps) {
  return {
    ...props,
    visState: state.visState,
    mapStyle: state.mapStyle,
    mapState: state.mapState,
    uiState: state.uiState,
    providerState: state.providerState
  };
}

const defaultUserActions = {};

const getDispatch = dispatch => dispatch;
const getUserActions = (dispatch, props) => props.actions || defaultUserActions;

/** @type {() => import('reselect').OutputParametricSelector<any, any, any, any>} */
export function makeGetActionCreators() {
  return createSelector([getDispatch, getUserActions], (dispatch, userActions) => {
    const [visStateActions, mapStateActions, mapStyleActions, uiStateActions, providerActions] = [
      VisStateActions,
      MapStateActions,
      MapStyleActions,
      UIStateActions,
      ProviderActions
    ].map(actions => bindActionCreators(mergeActions(actions, userActions), dispatch));

    return {
      visStateActions,
      mapStateActions,
      mapStyleActions,
      uiStateActions,
      providerActions,
      dispatch
    };
  });
}

function makeMapDispatchToProps() {
  const getActionCreators = makeGetActionCreators();
  const mapDispatchToProps = (dispatch, ownProps) => {
    const groupedActionCreators = getActionCreators(dispatch, ownProps);

    return {
      ...groupedActionCreators,
      dispatch
    };
  };

  return mapDispatchToProps;
}

/**
 * Override default kepler.gl actions with user defined actions using the same key
 */
function mergeActions(actions, userActions) {
  const overrides = {};
  for (const key in userActions) {
    if (
      Object.prototype.hasOwnProperty.call(userActions, key) &&
      Object.prototype.hasOwnProperty.call(actions, key)
    ) {
      overrides[key] = userActions[key];
    }
  }

  return {...actions, ...overrides};
}

export default KeplerGlFactory;
