// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// libraries
import React, {Component, createRef} from 'react';
import styled, {withTheme} from 'styled-components';
import {Map as MapboxLegacyMap, MapRef} from 'react-map-gl/mapbox-legacy';
import {Map as MaplibreMap} from '@vis.gl/react-maplibre';
import {
  PickingInfo,
  MapView,
  WebMercatorViewport,
  type View,
  type Layer as DeckLayer,
  type FilterContext
} from '@deck.gl/core';
import DeckGL from '@deck.gl/react';
import {createSelector, Selector} from 'reselect';
import {useDroppable} from '@dnd-kit/core';
import debounce from 'es-toolkit/compat/debounce';
import omit from 'es-toolkit/compat/omit';

import {VisStateActions, MapStateActions, UIStateActions} from '@kepler.gl/actions';

// components
import MapPopoverFactory from './map/map-popover';
import MapControlFactory from './map/map-control';
import MapScaleFactory from './map/map-scale';
import {
  ProjectionMix,
  getProjectionState,
  canTransitionView,
  projectGlobeLayers,
  projectLayers,
  projectionTileset
} from './map/projection-mix';
import {
  getViewModeTransition,
  VIEW_MODE_DURATION,
  type ViewModeTransition
} from './map/view-mode-transition';
import {sampleAnnotationTerrain} from './annotations/annotation-terrain';
import {isValidMapboxToken, reverseGeocode} from './geocoder/reverse-geocode';
import MapCoordinateMenu, {
  annotationContextMenuItems,
  coordinateMenuFromClick,
  contextMenuTargetIsMapOverlay,
  coordinateMenuHiddenByTooltip,
  isFeatureActionPanelOpen,
  isRightDrag,
  CoordinateMenuState
} from './map/map-coordinate-menu';
import {StyledMapContainer} from './common/styled-components';
import {
  Attribution,
  AttributionLogos,
  renderBasemapAttribution,
  dedupeBasemapAttributions
} from './map/attribution';

import EditorFactory from './editor/editor';
import FilterFeatureBadges from './editor/filter-feature-badges';
import {AnnotationOverlay} from './annotations';
import {
  RulerDraftOverlay,
  RulerDraftPoints,
  ScreenPoint,
  FREEHAND_MIN_STEP_PX,
  addRulerDraftPoint,
  appendFreehandStroke,
  claimRulerDraft,
  isInFrontOfCamera,
  releaseRulerDraft,
  removeLastRulerDraftPoint,
  rulerDraftToAnnotation,
  strokeSampleLngLat
} from './annotations/annotation-ruler-draft';
import {getAnnotationReadoutValues} from './annotations/annotation-readout';
import {getCameraTourPathLayers} from './map/camera-tour-path';
import {getBrushLayers} from './map/brush-overlay';
import CameraTourZoomControl from './map/camera-tour-zoom-control';
import {ExportAttribution} from './map/export-attribution';
import {
  CustomGlobeBasemap,
  getCustomGlobeBasemapLayers,
  getGlobeBasemapSource
} from './map/globe-basemap';

// utils
import {
  generateMapboxLayers,
  updateMapboxLayers,
  Layer,
  LayerBaseConfig,
  VisualChannelDomain,
  EditorLayerUtils,
  AggregatedBin,
  TILE3D_LOAD_ERROR_MESSAGE
} from '@kepler.gl/layers';
import {
  AttributionWithStyle,
  DatasetAttribution,
  MapState,
  MapControls,
  Viewport,
  SplitMap,
  SplitMapLayers,
  Effect,
  AnnotationElevation
} from '@kepler.gl/types';
import {
  errorNotification,
  isStyleUsingMapboxTiles,
  isStyleUsingOpenStreetMapTiles,
  getBaseMapAttributions,
  getBaseMapLibrary,
  transformRequest,
  observeDimensions,
  unobserveDimensions,
  getMapLayersFromSplitMaps,
  onViewPortChange,
  getViewportFromMapState,
  normalizeEvent,
  rgbToHex,
  computeDeckEffects,
  getApplicationConfig,
  getCameraSnapshot,
  getLayerAnimationOpacityFactor,
  GetMapRef,
  getLayerBlendingParameters,
  patchDeckRendererForPostProcessing,
  DEFAULT_RULER_SMOOTHING
} from '@kepler.gl/utils';

// default-settings
import {
  FILTER_TYPES,
  GEOCODER_LAYER_ID,
  EDITOR_LAYER_ID,
  EDITOR_MODES,
  EDITOR_LAYER_PICKING_RADIUS,
  THROTTLE_NOTIFICATION_TIME,
  DEFAULT_PICKING_RADIUS,
  NO_MAP_ID,
  EMPTY_MAPBOX_STYLE,
  MAPBOX_MAX_PITCH,
  MAP_LIB_OPTIONS,
  AnnotationKind,
  GLOBE_MIN_ZOOM,
  GLOBE_MAX_ZOOM
} from '@kepler.gl/constants';

import {
  getGlobeBaseLayers,
  getGlobeTopLayers,
  getGlobeDepthDiskLayer,
  getGlobeClearColor,
  getGlobeBasemapAttributions,
  getStarsBackgroundImage,
  getStarsBackgroundStyle,
  KeplerGlobeView
} from '@kepler.gl/deckgl-layers';

import {DROPPABLE_MAP_CONTAINER_TYPE} from './common/dnd-layer-items';
// Contexts
import {LegendHighlightContext} from './map/legend-highlight';
import {MapViewStateContext} from './map-view-state-context';

import ErrorBoundary from './common/error-boundary';
import {LOCALE_CODES} from '@kepler.gl/localization';
import {
  type AggregationLayerHoverData,
  MapStyle,
  areAnyDeckLayersLoading,
  computeDeckLayers,
  getZoomOpacityAnnotationTargetId,
  getLayerHoverProp,
  getLayerHoverPropValue,
  getLayerZoomOpacityFactor,
  LayerHoverProp,
  prepareLayersForDeck,
  prepareLayersToRender,
  LayersToRender
} from '@kepler.gl/reducers';
import {VisState} from '@kepler.gl/schemas';

import LoadingIndicator, {aggregateLoadingPercent} from './loading-indicator';

// Debounce the propagation of viewport change and mouse moves to redux store.
// This is to avoid too many renders of other components when the map is
// being panned/zoomed (leading to laggy basemap/deck syncing).
const DEBOUNCE_VIEWPORT_PROPAGATE = 10;
const DEBOUNCE_MOUSE_MOVE_PROPAGATE = 10;

// How long should we wait between layer loading state changes before triggering a UI update
const DEBOUNCE_LOADING_STATE_PROPAGATE = 100;

const MAP_STYLE: {[key: string]: React.CSSProperties} = {
  container: {
    display: 'inline-block',
    position: 'relative',
    width: '100%',
    height: '100%'
  },
  top: {
    position: 'absolute',
    top: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none'
  }
};

const LOCALE_CODES_ARRAY = Object.keys(LOCALE_CODES);

function hasFeatureInfoRows(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    (('rasterFeatureData' in data && Array.isArray(data.rasterFeatureData)) ||
      ('wmsFeatureData' in data && Array.isArray(data.wmsFeatureData)))
  );
}

function hasCellAggregates(pick: LayerHoverProp): pick is LayerHoverProp & {
  data: AggregationLayerHoverData;
} {
  return (
    pick.layer.isAggregated &&
    typeof pick.data === 'object' &&
    pick.data !== null &&
    'aggregatedData' in pick.data
  );
}

function getTooltipPrimaryData(hovered: LayerHoverProp, pinned: LayerHoverProp) {
  const hoverConfig = hovered.layer.config;
  const pinConfig = pinned.layer.config;
  if (
    hoverConfig.dataId === pinConfig.dataId ||
    (hasFeatureInfoRows(hovered.data) && hasFeatureInfoRows(pinned.data))
  ) {
    return pinned.data;
  }

  // Row indexes are dataset-local. Cell picks carry values computed in their own dataset.
  if (!hasCellAggregates(hovered) || !hasCellAggregates(pinned)) return null;

  const primary: AggregationLayerHoverData = {points: pinned.data.points};
  if (hoverConfig.visConfig.colorAggregation === pinConfig.visConfig.colorAggregation) {
    // CellInfo matches additional tooltip fields by name. They use the color aggregation.
    primary.aggregatedData = pinned.data.aggregatedData;
    if (
      hoverConfig.colorField?.name === pinConfig.colorField?.name &&
      'colorValue' in pinned.data
    ) {
      primary.colorValue = pinned.data.colorValue;
    }
  }
  if (
    hoverConfig.sizeField?.name === pinConfig.sizeField?.name &&
    hoverConfig.visConfig.sizeAggregation === pinConfig.visConfig.sizeAggregation &&
    'elevationValue' in pinned.data
  ) {
    primary.elevationValue = pinned.data.elevationValue;
  }
  return primary;
}

interface StyledMapContainerProps {
  $mixBlendMode?: string;
  $mapLibCssClass: string;
}

const StyledMap = styled(StyledMapContainer)<StyledMapContainerProps>(
  ({$mixBlendMode = 'normal', $mapLibCssClass}) => `
  #default-deckgl-overlay {
    mix-blend-mode: ${$mixBlendMode};
  };
  *[${$mapLibCssClass}-children] {
    position: absolute;
  }
`
);

const MAPBOXGL_STYLE_UPDATE = 'style.load';
const MAPBOXGL_RENDER = 'render';

// Canonical OpenStreetMap attribution, injected into the collected list when a
// style is detected to use OSM tiles but the resolved sources haven't yielded
// an attribution string of their own (e.g. raw style declares OSM but the
// TileJSON hasn't exposed it). Rendered through the same safe link parser as
// every other collected attribution.
const OSM_ATTRIBUTION_HTML =
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

interface StyledDroppableProps {
  $isOver: boolean;
}

const StyledDroppable = styled.div<StyledDroppableProps>`
  background-color: ${props => (props.$isOver ? props.theme.dndOverBackgroundColor : 'none')};
  width: 100%;
  height: 100%;
  position: absolute;
  pointer-events: none;
  z-index: 1;
`;

const StyledMapScaleContainer = styled.div<{$left: number; $bottomOffset: number}>`
  position: absolute;
  bottom: ${props => props.theme.sidePanel.margin.left + props.$bottomOffset}px;
  left: ${props => props.$left}px;
  z-index: 1;
  pointer-events: auto;
`;

export const isSplitSelector = props =>
  props.visState.splitMaps && props.visState.splitMaps.length > 1;

export const Droppable = ({containerId}) => {
  const {isOver, setNodeRef} = useDroppable({
    id: containerId,
    data: {type: DROPPABLE_MAP_CONTAINER_TYPE, index: containerId},
    disabled: !containerId
  });

  return <StyledDroppable ref={setNodeRef} $isOver={isOver} />;
};

// Attribution UI (parser + components) lives in ./map/attribution and is
// re-exported here to preserve the public import path (@kepler.gl/components).
export {Attribution, AttributionLogos, renderBasemapAttribution, dedupeBasemapAttributions};

MapContainerFactory.deps = [MapPopoverFactory, MapControlFactory, EditorFactory, MapScaleFactory];

type MapboxStyle = string | object | undefined;
type PropSelector<R> = Selector<MapContainerProps, R>;

/** The computed deck.gl props supplied to an embedder before rendering. */
export type MapDeckRenderProps = Record<string, unknown> & {layers: DeckLayer[]};

export interface MapContainerProps {
  visState: VisState;
  mapState: MapState;
  mapControls: MapControls;
  mapStyle: {bottomMapStyle?: MapboxStyle; topMapStyle?: MapboxStyle} & MapStyle;
  mapboxApiAccessToken: string;
  mapboxApiUrl: string;
  visStateActions: typeof VisStateActions;
  mapStateActions: typeof MapStateActions;
  uiStateActions: typeof UIStateActions;

  // optional
  /** Elapsed presentation time; omitted during ordinary data exploration. */
  animationTimeMs?: number | null;
  /** Authored effects for editing while visState.effects contains playback clones. */
  animationSourceEffects?: Effect[];
  animationSourceVisState?: VisState;
  primary?: boolean; // primary one will be reporting its size to appState
  readOnly?: boolean;
  isExport?: boolean;
  /** Set to false when the host renders its own annotations and ruler preview. Defaults to true. */
  renderAnnotationOverlay?: boolean;
  /** Omit basemap/CSS fills while preserving transparent export pixels. */
  transparentBackground?: boolean;
  // onMapStyleLoaded?: (map: maplibregl.Map | ReturnType<MapRef['getMap']> | null) => void;
  onMapStyleLoaded?: (map: GetMapRef | null) => void;
  onMapRender?: (map: GetMapRef | null) => void;
  getMapboxRef?: (mapbox?: MapRef | null, index?: number) => void;
  index?: number;
  deleteMapLabels?: (containerId: string, layerId: string) => void;
  containerId?: number;

  isLoadingIndicatorVisible?: boolean;
  activeSidePanel: string | null;
  sidePanelWidth?: number;

  locale?: any;
  uiTheme?: string;
  theme?: any;
  editor?: any;
  MapComponent?: typeof MapboxLegacyMap | typeof MaplibreMap;
  deckGlProps?: any;
  /** Replace the stock globe basemap tiles while retaining the globe surface and atmosphere. */
  customGlobeBasemap?: CustomGlobeBasemap;
  onDeckInitialized?: (a: any, b: any) => void;
  onViewStateChange?: (viewport: Viewport) => void;

  topMapContainerProps: any;
  bottomMapContainerProps: any;
  transformRequest?: (url: string, resourceType?: string) => {url: string};

  /** Pass `false` to disable the remote RTL text plugin, or a URL string to self-host it. */
  RTLTextPlugin?: string | false;

  datasetAttributions?: DatasetAttribution[];
  attributionLogos?: AttributionWithStyle[];

  generateMapboxLayers?: typeof generateMapboxLayers;
  generateDeckGLLayers?: typeof computeDeckLayers;

  onMouseMove?: (event: React.MouseEvent & {lngLat?: [number, number]}) => void;

  children?: React.ReactNode;
  deckRenderCallbacks?: {
    onDeckLoad?: () => void;
    onDeckRender?: (deckProps: MapDeckRenderProps) => Record<string, unknown> | null;
    onDeckAfterRender?: (deckProps: Record<string, unknown>) => any;
  };

  // Optional: override legend header logo in map controls (used by image export)
  logoComponent?: React.FC | React.ReactNode;
}

export default function MapContainerFactory(
  MapPopover: ReturnType<typeof MapPopoverFactory>,
  MapControl: ReturnType<typeof MapControlFactory>,
  Editor: ReturnType<typeof EditorFactory>,
  MapScale: ReturnType<typeof MapScaleFactory>
): React.ComponentType<MapContainerProps> {
  class MapContainer extends Component<MapContainerProps> {
    displayName = 'MapContainer';

    private anyActiveLayerLoading = false;
    private unmounted = false;

    static contextType = MapViewStateContext;

    declare context: React.ContextType<typeof MapViewStateContext>;

    static defaultProps = {
      deckGlProps: {},
      index: 0,
      primary: true
    };

    constructor(props) {
      super(props);
      patchDeckRendererForPostProcessing();
    }

    state = {
      // Keep the last mapState prop so a globe mode change can be detected before rendering.
      lastMapState: this.props.mapState,
      // Holds both cameras and the animation progress during a switch. Null between switches.
      globeTransition: null as ProjectionMix | null,
      // Tilts the camera between Top and 3D. Null between switches.
      viewModeTransition: null as ViewModeTransition | null,
      // true for built-in kepler.gl styles (dark-matter, positron, …) and when the
      // basemap uses Mapbox-hosted tiles (mapbox:// sources).
      // For user-added custom styles (OpenFreeMap, CARTO self-hosted, …) MapLibre is
      // merely the rendering engine, not the tile provider, so the logo is hidden and
      // the basemap's own TileJSON attribution is shown instead.
      showBaseMapLibLogo: false,
      // attribution strings collected from the resolved map sources (e.g. CARTO,
      // OpenFreeMap).  Populated after TileJSON resolves.
      basemapAttributions: [] as string[],
      coordinateMenu: null as CoordinateMenuState | null,
      // Points of the ruler being drawn from "Measure distance", or null.
      rulerDraft: null as RulerDraftPoints | null,
      // On-map points of the freehand stroke being dragged while measuring, or null.
      rulerStroke: null as RulerDraftPoints | null,
      cameraTourZoomStopId: null as string | null,
      brushMousePosition: null as [number, number] | null
    };

    static getDerivedStateFromProps(props, state) {
      const projection = getProjectionState(props, state);
      const viewModeTransition = getViewModeTransition(props, {
        ...state,
        globeTransition: projection ? projection.globeTransition : state.globeTransition
      });
      return projection || viewModeTransition !== state.viewModeTransition
        ? {...projection, viewModeTransition}
        : null;
    }

    // Right-button press origin, used to ignore rotate/pitch drags.
    _rightPress: {x: number; y: number} | null = null;

    componentDidMount() {
      this.unmounted = false;
      if (!this._ref.current) {
        return;
      }
      observeDimensions(this._ref.current, this._handleResize);
    }

    componentWillUnmount() {
      this.unmounted = true;
      releaseRulerDraft(this._cancelRulerDraft);
      this._stopProjection?.();
      clearTimeout(this._viewModeTimer);
      if (this._map) {
        this._map.off(MAPBOXGL_STYLE_UPDATE, this._onMapboxStyleUpdate);
        this._map.off(MAPBOXGL_RENDER, this._onMapRender);
        this._map.off('idle', this._resolveAnnotationTerrain);
        this._removeBasemapAttributionListeners();
      }
      if (!this._ref.current) {
        return;
      }
      unobserveDimensions(this._ref.current);
    }

    componentDidUpdate(prevProps, prevState) {
      if (prevState.globeTransition !== this.state.globeTransition) {
        this._stopProjection?.();
        this._stopProjection = this.state.globeTransition?.animate(
          this._deck,
          this._ref.current,
          () => this.forceUpdate(),
          () => this.setState({globeTransition: null})
        );
      }
      const {viewModeTransition} = this.state;
      if (prevState.viewModeTransition !== viewModeTransition) {
        clearTimeout(this._viewModeTimer);
        // A map without a controller, or a follower in a synced split, never starts
        // a deck.gl transition. Return its layers to the new mode once the leader is done.
        if (viewModeTransition) {
          this._viewModeTimer = setTimeout(() => {
            if (!viewModeTransition.started) this._clearViewModeTransition(viewModeTransition);
          }, VIEW_MODE_DURATION);
        }
      }
      if (prevProps.visState?.annotations !== this.props.visState?.annotations) {
        this._resolveAnnotationTerrain();
      }
      // A read-only map hides the draft and its keys, so it must not keep taking clicks.
      if (this.state.rulerDraft && this.props.readOnly) {
        this._cancelRulerDraft();
      } else if (prevState.rulerDraft && !this.state.rulerDraft) {
        releaseRulerDraft(this._cancelRulerDraft);
      }
      // Draw on Map's editor takes the clicks that would place ruler points, and closing
      // the annotations panel, directly or by opening another one, ends measuring.
      const {mapControls} = this.props;
      if (
        this.state.rulerDraft &&
        ((!prevProps.mapControls?.mapDraw?.active && mapControls?.mapDraw?.active) ||
          (prevProps.mapControls?.annotation?.active && !mapControls?.annotation?.active))
      ) {
        this._cancelRulerDraft();
      }
      if (this.state.coordinateMenu && this._coordinateMenuSuppressed()) {
        this.setState({coordinateMenu: null});
      }
      if (prevProps.mapStyle.styleType !== this.props.mapStyle.styleType) {
        this._removeBasemapAttributionListeners();
        if (this.props.mapStyle.styleType === NO_MAP_ID) {
          this.setState({
            showBaseMapLibLogo: false,
            basemapAttributions: []
          });
        } else {
          this._updateAttribution();
        }
      }
    }

    _deck: any = null;
    // The last render left out effects because deck.gl had no viewports yet.
    _effectsPending = false;
    _map: GetMapRef | null = null;
    _ref = createRef<HTMLDivElement>();
    get _renderGlobe() {
      const {globeTransition} = this.state;
      const globe = this.props.mapState.globe ?? globeTransition?.globe;
      return globeTransition && globe && !globe.enabled ? {...globe, enabled: true} : globe;
    }

    _stopProjection?: () => void;
    _viewModeTimer?: ReturnType<typeof setTimeout>;
    _clearViewModeTransition(transition: ViewModeTransition) {
      // A reversed switch interrupts the previous transition; keep the new one.
      if (!this.unmounted && this.state.viewModeTransition === transition) {
        this.setState({viewModeTransition: null});
      }
    }
    // deck.gl interrupts a transition while DeckGL renders. Update state afterward.
    _finishViewModeTransition = (transition: ViewModeTransition) => {
      setTimeout(() => this._clearViewModeTransition(transition), 0);
    };
    _projectionTileset = projectionTileset(() => this.state.globeTransition?.surface ?? null);
    _deckGLErrorsElapsed: {[id: string]: number} = {};
    _basemapSourceDataListener: ((e: any) => void) | null = null;
    _basemapIdleListener: (() => void) | null = null;

    _lastAnnotationTerrainAttempt = -Infinity;

    _onMapRender = () => {
      // A missing DEM must not cause a covering-tile lookup on every frame.
      // Annotation edits and map binding still resolve immediately.
      if (performance.now() - this._lastAnnotationTerrainAttempt >= 1000) {
        this._resolveAnnotationTerrain();
      }
      if (typeof this.props.onMapRender === 'function') {
        this.props.onMapRender(this._map);
      }
    };

    _resolveAnnotationTerrain = () => {
      if (!this._map || this.props.isExport) return;
      this._lastAnnotationTerrainAttempt = performance.now();
      const {visState, mapStyle, index = 0, visStateActions} = this.props;
      const currentStyle = mapStyle?.mapStyles?.[mapStyle.styleType];
      const library =
        getBaseMapLibrary(currentStyle) === MAP_LIB_OPTIONS.MAPBOX ? 'mapbox' : 'maplibre';
      for (const annotation of visState.annotations ?? []) {
        // Unbound annotations capture from the primary pane only.
        if (annotation.kind !== AnnotationKind.POINT || (annotation.mapIndex ?? 0) !== index)
          continue;
        const elevation = annotation.elevation;
        const reference = elevation?.reference;
        if (!elevation || elevation.source === 'map' || reference?.source !== 'terrain') continue;
        const coordinate: [number, number] = [annotation.anchorPoint[0], annotation.anchorPoint[1]];
        if (
          reference.value !== null &&
          reference.coordinate?.[0] === coordinate[0] &&
          reference.coordinate?.[1] === coordinate[1]
        )
          continue;
        // A moved sample may reuse its datum only with the previously confirmed
        // DEM. An explicit MCP refresh clears this binding and supplies a datum.
        const sample = sampleAnnotationTerrain(this._map, coordinate, library, reference.sourceId);
        // Keep unavailable terrain explicit and retry as DEM tiles load. Once
        // resolved, the saved sample remains stable until a move or explicit refresh.
        if (!sample) continue;
        visStateActions.updateAnnotation(annotation.id, {
          elevation: {...elevation, reference: {...reference, ...sample, unit: 'm', coordinate}}
        });
      }
    };

    previousLayers = {
      // [layers.id]: mapboxLayerConfig
    };

    _handleResize = dimensions => {
      const {primary, index, isExport} = this.props;
      // The image export map shares actions with the live map, so it must not
      // report the exported image size as the size of the live map.
      if (primary && !isExport) {
        const {mapStateActions} = this.props;
        if (dimensions && dimensions.width > 0 && dimensions.height > 0) {
          mapStateActions.updateMap(dimensions, index);
        }
      }
    };

    layersSelector: PropSelector<VisState['layers']> = props => props.visState.layers;
    layerDataSelector: PropSelector<VisState['layers']> = props => props.visState.layerData;
    splitMapSelector: PropSelector<SplitMap[]> = props => props.visState.splitMaps;
    splitMapIndexSelector: PropSelector<number | undefined> = props => props.index;
    mapLayersSelector: PropSelector<SplitMapLayers | null | undefined> = createSelector(
      this.splitMapSelector,
      this.splitMapIndexSelector,
      getMapLayersFromSplitMaps
    );
    layerOrderSelector: PropSelector<VisState['layerOrder']> = props => props.visState.layerOrder;
    animationTimeSelector = (props: MapContainerProps) => props.animationTimeMs;
    layersToRenderSelector: PropSelector<LayersToRender> = createSelector(
      this.layersSelector,
      this.layerDataSelector,
      this.mapLayersSelector,
      this.animationTimeSelector,
      this.layerOrderSelector,
      prepareLayersToRender
    );
    layersForDeckSelector = createSelector(
      this.layersSelector,
      this.layerDataSelector,
      this.animationTimeSelector,
      prepareLayersForDeck
    );
    filtersSelector = props => props.visState.filters;
    polygonFiltersSelector = createSelector(this.filtersSelector, filters =>
      filters.filter(f => f.type === FILTER_TYPES.polygon && f.enabled !== false)
    );
    featuresSelector = props => props.visState.editor.features;
    selectedFeatureSelector = props => props.visState.editor.selectedFeature;
    featureCollectionSelector = createSelector(
      this.polygonFiltersSelector,
      this.featuresSelector,
      (polygonFilters, features) => ({
        type: 'FeatureCollection',
        features: features.concat(polygonFilters.map(f => f.value))
      })
    );
    // @ts-ignore - No overload matches this call
    selectedPolygonIndexSelector = createSelector(
      this.featureCollectionSelector,
      this.selectedFeatureSelector,
      (collection, selectedFeature) =>
        collection.features.findIndex(f => f.id === selectedFeature?.id)
    );
    selectedFeatureIndexArraySelector = createSelector(
      (value: number) => value,
      value => {
        return value < 0 ? [] : [value];
      }
    );

    generateMapboxLayerMethodSelector = props => props.generateMapboxLayers ?? generateMapboxLayers;

    mapboxLayersSelector = createSelector(
      this.layersSelector,
      this.layerDataSelector,
      this.layerOrderSelector,
      this.layersToRenderSelector,
      this.generateMapboxLayerMethodSelector,
      this.animationTimeSelector,
      (layer, layerData, layerOrder, layersToRender, generateMapboxLayerMethod, time) =>
        generateMapboxLayerMethod(layer, layerData, layerOrder, layersToRender, time)
    );

    // Paint the configured flat-map background behind the renderer surfaces.
    // Mapbox and MapLibre clear their WebGL canvases to transparent, so this is
    // the color exposed beyond the projected map when a pitched view zooms out.
    mapStyleBackgroundColorSelector = props => props.mapStyle.backgroundColor;
    globeModeSelector = props => Boolean(props.mapState?.globe?.enabled);
    globeBackgroundColorSelector = props => props.mapState?.globe?.config?.backgroundColor;
    globeStarsSelector = props => Boolean(props.mapState?.globe?.config?.stars);
    transparentBackgroundSelector = props => Boolean(props.transparentBackground);
    styleSelector = createSelector(
      this.mapStyleBackgroundColorSelector,
      this.globeModeSelector,
      this.globeBackgroundColorSelector,
      this.globeStarsSelector,
      this.transparentBackgroundSelector,
      (backgroundColor, isGlobeMode, globeBackgroundColor, globeStars, transparentBackground) => ({
        ...MAP_STYLE.container,
        ...(!transparentBackground && !isGlobeMode && backgroundColor
          ? {backgroundColor: rgbToHex(backgroundColor)}
          : {}),
        // In globe mode the deck.gl canvas is transparent (the globe View uses
        // `clearColor: false` to avoid corrupting the picking buffer), so the
        // background around the globe is painted here on the container instead.
        ...(!transparentBackground && isGlobeMode
          ? {
              // Fall back to the default globe background when none is configured.
              backgroundColor: rgbToHex(
                (globeBackgroundColor as [number, number, number]) ||
                  (getGlobeClearColor().slice(0, 3) as [number, number, number])
              ),
              // Optionally overlay a tileable star-field pattern on the background.
              ...(globeStars
                ? {
                    backgroundImage: `url('${getStarsBackgroundImage()}')`,
                    backgroundRepeat: 'repeat'
                  }
                : {})
            }
          : {})
      })
    );

    /* component private functions */
    _onCloseMapPopover = () => {
      this.props.visStateActions.onLayerClick(null);
    };

    _closeCoordinateMenu = () => {
      if (this.state.coordinateMenu) {
        this.setState({coordinateMenu: null});
      }
    };

    _onMapPointerDownCapture = (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button === 2) {
        this._rightPress = {x: event.clientX, y: event.clientY};
      }
    };

    /**
     * A polygon or polygon filter under the cursor owns this right-click.
     * Its action panel (Filter layers) is anchored at the same pixel.
     */
    _rightClickHitsEditorFeature(clientX: number, clientY: number): boolean {
      const deck = this._deck;
      const canvas = deck?.canvas || deck?.getCanvas?.();
      const rect = canvas?.getBoundingClientRect?.();
      if (!deck?.pickMultipleObjects || !rect) {
        return false;
      }
      try {
        const picks = deck.pickMultipleObjects({
          x: clientX - rect.left,
          y: clientY - rect.top,
          radius: EDITOR_LAYER_PICKING_RADIUS,
          layerIds: [EDITOR_LAYER_ID]
        });
        return Array.isArray(picks) && picks.some(pick => pick?.object);
      } catch {
        return false;
      }
    }

    /**
     * Copy coordinates stays hidden when this right-click belongs to a tooltip
     * or to the polygon / filter action panel.
     */
    _coordinateMenuSuppressed(clientX?: number, clientY?: number): boolean {
      const {visState, index} = this.props;
      return (
        isFeatureActionPanelOpen(visState.editor, index) ||
        coordinateMenuHiddenByTooltip(
          Boolean(visState.interactionConfig.tooltip?.enabled),
          visState.hoverInfo?.layer?.id
        ) ||
        (clientX !== undefined &&
          clientY !== undefined &&
          this._rightClickHitsEditorFeature(clientX, clientY))
      );
    }

    _annotationMenuItems() {
      const {readOnly, visState} = this.props;
      const annotations = visState.annotations ?? [];
      return annotationContextMenuItems({
        annotationsEnabled: Boolean(getApplicationConfig().enableAnnotations),
        readOnly,
        annotationCount: annotations.length,
        hiddenAnnotationCount: annotations.filter(annotation => !annotation.isVisible).length
      });
    }

    /** Hide and show write each annotation, the same flag the panel eye uses. */
    _setEachAnnotationVisible(isVisible: boolean) {
      const {visState, visStateActions} = this.props;
      for (const annotation of visState.annotations ?? []) {
        if (annotation.isVisible !== isVisible) {
          visStateActions.updateAnnotation(annotation.id, {isVisible});
        }
      }
    }

    /** Location info is turned on in the Geocoder settings and needs a Mapbox token. */
    _isLocationInfoEnabled(): boolean {
      const {mapboxApiAccessToken, visState} = this.props;
      const {geocoder} = visState.interactionConfig;
      return Boolean(
        geocoder?.enabled &&
          geocoder.config?.showLocationInfo &&
          isValidMapboxToken(mapboxApiAccessToken)
      );
    }

    _onLookupLocation = (locale: string) => {
      const menu = this.state.coordinateMenu;
      return menu
        ? reverseGeocode(menu.coordinate, {
            accessToken: this.props.mapboxApiAccessToken,
            locale
          })
        : Promise.resolve(null);
    };

    _onAddAnnotation = () => {
      const menu = this.state.coordinateMenu;
      if (!menu) {
        return;
      }
      // A new annotation belongs with the rest of the set, so bring hidden ones back.
      this._setEachAnnotationVisible(true);
      const {index, mapControls, uiStateActions, visStateActions} = this.props;
      if (!mapControls?.annotation?.active) {
        uiStateActions.toggleMapControl('annotation', Number(index ?? 0));
      }
      visStateActions.addAnnotation({
        anchorPoint: menu.coordinate,
        mapIndex: index ?? 0
      });
      this._closeCoordinateMenu();
    };

    /**
     * Draw a ruler from the right-clicked point: clicks place points and a drag draws the
     * rest freehand.
     */
    _onMeasureDistance = () => {
      const menu = this.state.coordinateMenu;
      if (!menu) {
        return;
      }
      const {index, mapControls, uiStateActions} = this.props;
      // Draw on Map's editor takes clicks itself, so measuring clicks would also draw.
      // Turning annotations on already turns it off; toggling it again would bring it back.
      if (!mapControls?.annotation?.active) {
        uiStateActions.toggleMapControl('annotation', Number(index ?? 0));
      } else if (mapControls?.mapDraw?.active) {
        uiStateActions.toggleMapControl('mapDraw', Number(index ?? 0));
      }
      claimRulerDraft(this._cancelRulerDraft);
      // A right-click in the sky of a tilted map starts measuring with no point.
      const start = isInFrontOfCamera(
        menu.coordinate,
        this._getAnnotationViewport(this.props.mapState, this.context?.getInternalViewState(index))
      )
        ? [menu.coordinate]
        : [];
      this.setState({rulerDraft: start, coordinateMenu: null});
    };

    _cancelRulerDraft = () => {
      this._rulerStroke = null;
      if (!this.unmounted) this.setState({rulerDraft: null, rulerStroke: null});
    };

    /** The freehand stroke being dragged while measuring: its screen samples and map points. */
    _rulerStroke: {screen: ScreenPoint[]; points: RulerDraftPoints} | null = null;

    _dropRulerStroke = () => {
      this._rulerStroke = null;
      this.setState({rulerStroke: null});
    };

    /** A plain drag while measuring draws the rest of the ruler freehand. */
    _onRulerStrokeStart(info: {x: number; y: number}, event: any, viewport: any) {
      if (!this.state.rulerDraft || this.props.readOnly) return;
      const key = event?.srcEvent;
      // A right-button or modified drag still rotates the map.
      if (
        event?.rightButton ||
        event?.middleButton ||
        key?.shiftKey ||
        key?.ctrlKey ||
        key?.metaKey ||
        key?.altKey
      ) {
        return;
      }
      // deck.gl reports a drag once the pointer has moved 1 px, but measures a click from
      // where it was pressed. Starting the stroke there too means a press that deck.gl takes
      // as a click is a click to the stroke as well, so one release never does both.
      const press: ScreenPoint = [info.x - (event?.deltaX ?? 0), info.y - (event?.deltaY ?? 0)];
      const lngLat = strokeSampleLngLat(press, viewport);
      this._rulerStroke = {screen: [press], points: lngLat ? [lngLat] : []};
      this.setState({rulerStroke: this._rulerStroke.points});
      this._onRulerStrokeMove(info, event, viewport);
    }

    _onRulerStrokeMove(info: {x: number; y: number}, event: any, viewport: any) {
      const stroke = this._rulerStroke;
      if (!stroke) return;
      // Leaving the map, or a second finger, drops the stroke.
      if (!this._isOnMap(info, viewport) || event?.pointers?.length > 1) {
        this._dropRulerStroke();
        return;
      }
      const last = stroke.screen[stroke.screen.length - 1];
      if (Math.hypot(info.x - last[0], info.y - last[1]) < FREEHAND_MIN_STEP_PX) return;
      const point: ScreenPoint = [info.x, info.y];
      stroke.screen.push(point);
      const lngLat = strokeSampleLngLat(point, viewport);
      if (lngLat) {
        stroke.points = [...stroke.points, lngLat];
        this.setState({rulerStroke: stroke.points});
      }
    }

    /** Releasing a stroke adds the ruler, smoothed so it reads as the curve that was drawn. */
    _onRulerStrokeEnd(info: {x: number; y: number}, viewport: any) {
      const stroke = this._rulerStroke;
      if (!stroke) return;
      this._dropRulerStroke();
      const points = this.state.rulerDraft;
      // A release off the map drops the stroke.
      if (!points || !this._isOnMap(info, viewport)) return;
      // A stroke short enough to be a click draws nothing: the click places a point.
      const next = appendFreehandStroke(points, [...stroke.screen, [info.x, info.y]], viewport);
      if (next) this._finishRulerDraft(next, {smooth: true});
    }

    _isOnMap({x, y}: {x: number; y: number}, viewport: any) {
      return x >= 0 && y >= 0 && x <= viewport.width && y <= viewport.height;
    }

    _onRulerDraftClick(coordinate: number[], screenPoint: number[], viewport: any) {
      const points = this.state.rulerDraft;
      if (!points || this.props.readOnly) return;
      const next = addRulerDraftPoint(points, coordinate, screenPoint, viewport);
      if (next.finish) {
        this._finishRulerDraft(next.points);
      } else if (next.points !== points) {
        this.setState({rulerDraft: next.points});
      }
    }

    /**
     * Add the drawn ruler as one annotation; fewer than two points just ends drawing.
     * A ruler with a freehand stroke is smoothed.
     */
    _finishRulerDraft = (
      points: RulerDraftPoints | null = this.state.rulerDraft,
      {smooth = false}: {smooth?: boolean} = {}
    ) => {
      if (!points || this.props.readOnly) return;
      const config = rulerDraftToAnnotation(points, this.props.index ?? 0);
      this._rulerStroke = null;
      this.setState({rulerDraft: null, rulerStroke: null});
      if (config) {
        // A new annotation belongs with the rest of the set, so bring hidden ones back.
        this._setEachAnnotationVisible(true);
        this.props.visStateActions.addAnnotation(
          smooth && config.waypoints ? {...config, smoothing: DEFAULT_RULER_SMOOTHING} : config
        );
      }
    };

    /** Esc or Backspace: drop the stroke being dragged, or else the last point. */
    _removeLastRulerDraftPoint = () => {
      if (this._rulerStroke) {
        this._dropRulerStroke();
        return;
      }
      const points = this.state.rulerDraft;
      if (points) {
        this.setState({rulerDraft: removeLastRulerDraftPoint(points)});
      }
    };

    _onToggleAnnotations = () => {
      this._setEachAnnotationVisible(!this._annotationMenuItems().annotationsVisible);
      this._closeCoordinateMenu();
    };

    /**
     * Browser context menu stays suppressed. A click (not a right-drag) can
     * copy "lat, lng", add an annotation, or hide and show annotations.
     * A feature with tooltips enabled pins the tooltip instead of opening the menu.
     */
    _onMapContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();

      const start = this._rightPress;
      this._rightPress = null;
      if (
        isRightDrag(start, event.clientX, event.clientY) ||
        contextMenuTargetIsMapOverlay(event.target) ||
        this._coordinateMenuSuppressed(event.clientX, event.clientY)
      ) {
        this._closeCoordinateMenu();
        return;
      }

      const {isExport, mapState, index} = this.props;
      if (isExport) {
        this._closeCoordinateMenu();
        return;
      }

      const bounds = this._ref.current?.getBoundingClientRect();
      if (!bounds) {
        this._closeCoordinateMenu();
        return;
      }

      const internalViewState = this.context?.getInternalViewState(index);
      const viewport = getViewportFromMapState({
        ...mapState,
        ...internalViewState
      }) as {
        unproject: (xyz: number[], opts?: {targetZ?: number}) => number[];
      };

      const coordinateMenu = coordinateMenuFromClick(event.clientX, event.clientY, bounds, point =>
        viewport.unproject(point, {targetZ: 0})
      );
      this.setState({coordinateMenu});
    };

    _onLayerHover = (_idx: number, info: PickingInfo<any> | null) => {
      this.props.visStateActions.onLayerHover(info, this.props.index);
    };

    _onLayerSetDomain = (
      idx: number,
      value: number[] | {domain: VisualChannelDomain; aggregatedBins: Record<number, AggregatedBin>}
    ) => {
      // deck.gl 9 native aggregation layers (Grid, Hexagon) pass
      // {domain, aggregatedBins} via our ScaleEnhanced* overrides,
      // while ClusterLayer's CPUAggregator also passes {domain, aggregatedBins}.
      // Plain [min, max] is a fallback if the override is bypassed.
      const config = Array.isArray(value)
        ? {colorDomain: value as VisualChannelDomain}
        : {colorDomain: value.domain, aggregatedBins: value.aggregatedBins};

      const layer = this.props.visState.layers[idx];
      if (!layer) return;

      this.props.visStateActions.layerConfigChange(layer, config as Partial<LayerBaseConfig>);
    };

    _onRedrawNeeded = (_idx: number) => {
      // updateMapUpdater always returns a new state object reference, which triggers re-render
      const {mapStateActions, index} = this.props;
      mapStateActions.updateMap({}, index);
    };

    _onLayerVisConfigChange = (layer: Layer, config: Partial<LayerBaseConfig['visConfig']>) => {
      if (!this.unmounted && this.props.visState.layers.includes(layer)) {
        this.props.visStateActions.layerVisConfigChange(layer, config);
      }
    };

    _onFitBounds = (_idx: number, bounds: [number, number, number, number]) => {
      this.props.mapStateActions.fitBounds(bounds);
    };

    _onLayerFilteredItemsChange = (idx, event) => {
      this.props.visStateActions.layerFilteredItemsChange(this.props.visState.layers[idx], event);
    };

    _onWMSFeatureInfo = (
      layer: Layer | undefined,
      data: {
        featureInfo: Array<{name: string; value: string}> | string | null;
        coordinate?: [number, number] | null;
      }
    ) => {
      const {visState, visStateActions} = this.props;
      if (this.unmounted || !layer || !visState.layers.includes(layer)) return;
      // Each deck pick owns its coordinate array, including repeated clicks at the same location.
      if (!data.coordinate || data.coordinate !== visState.clicked?.coordinate) return;
      visStateActions.wmsFeatureInfo(layer, data.featureInfo, data.coordinate);
    };

    _handleMapToggleLayer = layerId => {
      const {index: mapIndex = 0, visStateActions} = this.props;
      visStateActions.toggleLayerForMap(mapIndex, layerId);
    };

    _onMapboxStyleUpdate = update => {
      // force refresh mapboxgl layers
      this.previousLayers = {};
      this._updateMapboxLayers();

      this._updateAttribution(update);

      if (typeof this.props.onMapStyleLoaded === 'function') {
        this.props.onMapStyleLoaded(this._map);
      }
    };

    // react-map-gl creates the map before it hands over the ref. A style that needs no
    // download can load in between, and its style.load event is not sent again.
    _catchUpWithLoadedStyle = () => {
      let stylesheet;
      try {
        stylesheet = this._map?.getStyle?.();
      } catch {
        // Mapbox throws until the style has loaded. MapLibre returns nothing.
      }
      if (stylesheet) {
        this._onMapboxStyleUpdate({style: {stylesheet}});
      }
    };

    _updateAttribution = (update?: any) => {
      this._removeBasemapAttributionListeners();

      let styleObj = update?.style || null;
      if (!styleObj && this._map) {
        try {
          const rawStyle = this._map.isStyleLoaded?.() ? this._map.getStyle?.() : null;
          if (rawStyle) {
            styleObj = {stylesheet: rawStyle};
          }
        } catch {
          // map style not ready yet
        }
      }
      const usesMapbox = styleObj ? isStyleUsingMapboxTiles(styleObj) : false;
      const usesOsm = styleObj ? isStyleUsingOpenStreetMapTiles(styleObj) : false;
      const basemapAttributions = getBaseMapAttributions(this._map);

      // if OSM tiles are detected in the raw style but no source-level attribution
      // string was collected yet, fold in the canonical OSM attribution so the
      // render path stays uniform (no separate hardcoded fallback link)
      if (usesOsm && !basemapAttributions.length) {
        basemapAttributions.push(OSM_ATTRIBUTION_HTML);
      }

      // Determine whether to show the "Basemap by: MapLibre/Mapbox" logo:
      //  - Always show for built-in kepler.gl styles (dark-matter, positron, …):
      //    they don't carry their own "provider" branding so the rendering-engine
      //    logo acts as the basemap credit.
      //  - Always show when Mapbox tiles are in use (mapbox:// sources): Mapbox
      //    attribution is required.
      //  - Hide for custom user-added styles (custom === 'LOCAL' | 'MANAGED'):
      //    those styles supply their own TileJSON attribution (e.g. OpenFreeMap),
      //    so showing "Basemap by: MapLibre" would be misleading.
      const styleType = this.props.mapStyle?.styleType;
      const currentStyle = this.props.mapStyle?.mapStyles?.[styleType];
      const isUserCustomStyle = Boolean(currentStyle?.custom);
      const showBaseMapLibLogo = usesMapbox || !isUserCustomStyle;

      this.setState({
        showBaseMapLibLogo,
        basemapAttributions
      });

      // For non-Mapbox styles, TileJSON attribution resolves asynchronously
      // after style.load.  Start a listener so we can update basemapAttributions
      // as soon as the sources resolve their TileJSON.
      if (!usesMapbox) {
        this._collectBasemapAttributions();
      }
    };

    _removeBasemapAttributionListeners = () => {
      if (this._basemapSourceDataListener && this._map) {
        this._map.off('sourcedata', this._basemapSourceDataListener);
        this._basemapSourceDataListener = null;
      }
      if (this._basemapIdleListener && this._map) {
        this._map.off('idle', this._basemapIdleListener);
        this._basemapIdleListener = null;
      }
    };

    _collectBasemapAttributions = () => {
      if (!this._map) return;
      this._removeBasemapAttributionListeners();
      let attempts = 0;
      // Cap retries so a style that never yields attributions doesn't leave a
      // permanent sourcedata listener attached.
      const MAX_ATTEMPTS = 50;

      const tryCollect = () => {
        // TileJSON resolves asynchronously; re-collect attributions once a
        // source's metadata is available so custom basemap attributions are not lost.
        const basemapAttributions = getBaseMapAttributions(this._map);
        if (basemapAttributions.length) {
          this._removeBasemapAttributionListeners();
          // Don't change showBaseMapLibLogo here — it is fixed at style.load time
          // based on whether the style uses Mapbox tiles.  We only update the
          // provider attributions collected from the resolved TileJSON.
          this.setState({basemapAttributions});
          return true;
        }
        return false;
      };

      const onSourceData = (e: any) => {
        // Collect attributions when:
        //   (a) a source's TileJSON has just been fetched (sourceDataType === 'metadata') —
        //       this is the earliest moment the `attribution` property is available on the
        //       resolved source object, or
        //   (b) a source is fully loaded (isSourceLoaded === true) — fallback for raster
        //       sources or styles that set attribution inline rather than via TileJSON.
        if (!e?.isSourceLoaded && e?.sourceDataType !== 'metadata') return;
        attempts++;
        tryCollect();
        if (attempts >= MAX_ATTEMPTS) {
          this._removeBasemapAttributionListeners();
        }
      };

      // The `idle` event fires when the map has finished loading all pending
      // resources (tiles, TileJSON, sprites). At that point attributions from
      // all sources are guaranteed to be resolved, so this is a reliable
      // one-shot fallback that catches cases where the sourcedata metadata
      // events are missed or the source never reaches isSourceLoaded.
      const onIdle = () => {
        this._removeBasemapAttributionListeners();
        const basemapAttributions = getBaseMapAttributions(this._map);
        if (basemapAttributions.length) {
          this.setState({basemapAttributions});
        }
      };

      this._basemapSourceDataListener = onSourceData;
      this._basemapIdleListener = onIdle;
      this._map.on('sourcedata', onSourceData);
      this._map.on('idle', onIdle);
    };

    _setMapRef = mapRef => {
      let attached = false;
      // Handle change of the map library
      if (this._map && mapRef) {
        const map = mapRef.getMap();
        if (map && this._map !== map) {
          this._map.off(MAPBOXGL_STYLE_UPDATE, this._onMapboxStyleUpdate);
          this._map.off(MAPBOXGL_RENDER, this._onMapRender);
          this._map.off('idle', this._resolveAnnotationTerrain);
          this._removeBasemapAttributionListeners();
          this._map = null;
        }
      }

      if (!this._map && mapRef) {
        this._map = mapRef.getMap();
        // i noticed in certain context we don't access the actual map element
        if (!this._map) {
          return;
        }
        // bind mapboxgl event listener
        this._map.on(MAPBOXGL_STYLE_UPDATE, this._onMapboxStyleUpdate);
        this._map.on(MAPBOXGL_RENDER, this._onMapRender);
        this._map.on('idle', this._resolveAnnotationTerrain);
        this._resolveAnnotationTerrain();
        attached = true;
      }

      if (this.props.getMapboxRef) {
        // The parent component can gain access to our MapboxGlMap by
        // providing this callback. Note that 'mapbox' will be null when the
        // ref is unset (e.g. when a split map is closed).
        this.props.getMapboxRef(mapRef, this.props.index);
      }

      // onMapStyleLoaded must follow getMapboxRef, as it does for a style.load event.
      if (attached) {
        this._catchUpWithLoadedStyle();
      }
    };

    _onDeckInitialized(device) {
      if (this.props.onDeckInitialized) {
        this.props.onDeckInitialized(this._deck, device);
      }
    }

    /**
     * 1) Allow effects only for the first view.
     * 2) Prevent effect:preRender call without valid generated viewports.
     * @param viewIndex View index.
     * @returns Returns true if effects can be used.
     */
    _isOKToRenderEffects(viewIndex?: number): boolean {
      return !viewIndex && Boolean(this._deck?.viewManager?._viewports?.length);
    }

    /** Nothing else may re-render a static map, such as an image export, once effects can be used. */
    _applyPendingEffects() {
      if (this._effectsPending && this._isOKToRenderEffects(this.props.index)) {
        this._effectsPending = false;
        this.forceUpdate();
      }
    }

    _onBeforeRender = () => {
      // no-op
    };

    _annotationViewportCache: {key: string; viewport: any} | null = null;

    _wasInteracting = false;

    _getAnnotationViewport(mapState: any, internalViewState: any) {
      const longitude = internalViewState?.longitude ?? mapState.longitude;
      const latitude = internalViewState?.latitude ?? mapState.latitude;
      const zoom = internalViewState?.zoom ?? mapState.zoom;
      const pitch = internalViewState?.pitch ?? mapState.pitch ?? 0;
      const bearing = internalViewState?.bearing ?? mapState.bearing ?? 0;
      const width = mapState.width || 0;
      const height = mapState.height || 0;
      const key = `${longitude},${latitude},${zoom},${pitch},${bearing},${width},${height},${Boolean(
        mapState.globe?.enabled
      )}`;

      if (this._annotationViewportCache?.key === key) {
        return this._annotationViewportCache.viewport;
      }

      // The live view owns the camera, but it can still carry the old map mode.
      const mergedState = {...mapState, ...internalViewState, globe: mapState.globe, width, height};
      const vp = getViewportFromMapState(mergedState) as any;
      const viewport = {
        project: (lngLat: ReadonlyArray<number>) => vp.project(lngLat),
        unproject: (xy: ReadonlyArray<number>) => vp.unproject(xy),
        cameraPosition: vp.cameraPosition,
        projectPosition: vp.projectPosition?.bind(vp),
        longitude,
        latitude,
        width,
        height,
        zoom
      };
      this._annotationViewportCache = {key, viewport};
      return viewport;
    }

    _pickWorldPosition = (xy: [number, number], layerIds?: string[]): number[] | null => {
      const deck = this._deck;
      if (!deck || typeof deck.pickObject !== 'function') {
        return null;
      }
      try {
        const info = deck.pickObject({
          x: xy[0],
          y: xy[1],
          radius: 0,
          unproject3D: true,
          ...(layerIds ? {layerIds} : {})
        });
        const coordinate = info?.coordinate;
        // Only accept a reconstructed 3D hit. A 2D unproject (no depth) is the
        // same as the ground-plane fallback in movePoint.
        if (
          !Array.isArray(coordinate) ||
          coordinate.length < 3 ||
          !Number.isFinite(coordinate[2])
        ) {
          return null;
        }
        return coordinate;
      } catch {
        return null;
      }
    };

    private _annotationPickOwner?: (layer: DeckLayer) => Layer | undefined;

    private _filterAnnotationPick = ({isPicking, layer}: FilterContext) =>
      !isPicking || !this._annotationPickOwner || Boolean(this._annotationPickOwner(layer));

    _pickAnnotationElevation = (
      xy: [number, number],
      field: NonNullable<AnnotationElevation['field']>
    ) => {
      const previousOwner = this._annotationPickOwner;
      try {
        const {layers, datasets, animationConfig} = this.props.visState;
        const sourceLayers = layers.filter(
          layer => !layer.isAggregated && layer.config.dataId === field.dataId
        );
        if (!sourceLayers.length) return null;

        // deck.gl matches layerIds by prefix. Its layerFilter receives the root draw layer,
        // whose idx identifies the owning Kepler layer even for versioned or chunked draws.
        this._annotationPickOwner = draw => {
          const {idx} = draw.props as {idx?: number};
          if (idx === undefined) return sourceLayers.find(layer => layer.id === draw.id);
          const owner = layers[idx];
          return sourceLayers.includes(owner) ? owner : undefined;
        };
        const info = this._deck?.pickObject({
          x: xy[0],
          y: xy[1],
          radius: 0,
          unproject3D: true,
          layerIds: sourceLayers.map(layer => layer.id)
        });
        const coordinate = info?.coordinate;
        if (
          !Array.isArray(coordinate) ||
          coordinate.length < 3 ||
          !coordinate.every(Number.isFinite)
        )
          return null;
        const layer = info.layer && this._annotationPickOwner(info.layer);
        const table = Object.prototype.hasOwnProperty.call(datasets, field.dataId)
          ? datasets[field.dataId]
          : undefined;
        if (!layer?.hasHoveredObject(info) || !table) return {coordinate, value: null};
        const column = table.fields.find(item => item.name === field.name);
        if (!column || !['integer', 'real'].includes(column.type)) return {coordinate, value: null};
        const row = layer.getHoverData(
          info.object ?? info.index,
          table.dataContainer,
          table.fields,
          animationConfig,
          info
        );
        const value = getLayerHoverPropValue(row, column.fieldIdx);
        return {
          coordinate,
          value: typeof value === 'number' && Number.isFinite(value) ? value : null
        };
      } catch {
        return null;
      } finally {
        this._annotationPickOwner = previousOwner;
      }
    };

    _pickSketchWorldPosition = (xy: [number, number]): number[] | null => {
      // Query surfaces rather than editor guides, sketch features or flat layers.
      const surfaceLayerIds = this._deck?.layerManager
        ?.getLayers()
        .filter(
          layer =>
            layer.props.visible &&
            layer.props.pickable &&
            (layer.props.extruded ||
              layer.props.pickable === '3d' ||
              layer.constructor.layerName === 'KeplerTile3DLayer' ||
              layer.constructor.layerName === 'ThreeDBuildingLayer')
        )
        .map(layer => layer.id);

      return surfaceLayerIds?.length ? this._pickWorldPosition(xy, surfaceLayerIds) : null;
    };

    _onLayerError = (idx: number, error: Error) => {
      const layer = this.props.visState.layers[idx];
      // Layer construction runs during React render. Report afterward, retaining
      // the originating layer so a removal/replacement cannot disable another one.
      setTimeout(() => {
        if (this.unmounted || !layer || !this.props.visState.layers.includes(layer)) return;
        this._onDeckError(error, layer);
      }, 0);
    };

    _onDeckError = (error, layer) => {
      const errorMessage = error?.message || 'unknown-error';
      const layerMessage = layer?.id ? ` in ${layer.id} layer` : '';
      const errorMessageFull =
        errorMessage === 'WebGL context is lost'
          ? 'Your GPU was disconnected. This can happen if your computer goes to sleep. It can also occur for other reasons, such as if you are running too many GPU applications.'
          : `An error in deck.gl: ${errorMessage}${layerMessage}.`;

      // Throttle error notifications, as React doesn't like too many state changes from here.
      const lastShown = this._deckGLErrorsElapsed[errorMessageFull];
      if (!lastShown || lastShown < Date.now() - THROTTLE_NOTIFICATION_TIME) {
        this._deckGLErrorsElapsed[errorMessageFull] = Date.now();

        // Mark layer as invalid
        let extraLayerMessage = '';
        const {visStateActions} = this.props;
        if (layer) {
          let topMostLayer = layer;
          while (topMostLayer.parent) {
            topMostLayer = topMostLayer.parent;
          }
          // One of several deck.gl layers drawing a Kepler layer, such as a single 3D model.
          // The rest of the layer still works.
          const ownerId = topMostLayer.props?.keplerLayerId;
          const isPartOfLayer = ownerId && ownerId !== topMostLayer.id;
          if (topMostLayer.id && !isPartOfLayer) {
            visStateActions.layerSetIsValid(topMostLayer, false);
            extraLayerMessage = 'The layer has been disabled and highlighted.';
          }
        }

        // Create new error notification or update existing one with same id.
        // Update is required to preserve the order of notifications as they probably are going to "jump" based on order of errors.
        const {uiStateActions} = this.props;
        uiStateActions.addNotification(
          errorNotification({
            message: `${errorMessageFull} ${extraLayerMessage}`,
            id: errorMessageFull // treat the error message as id
          })
        );
      }
    };

    _onTilesetLoadError = (idx: number, kind: 'token' | 'generic' | null) => {
      const layer = this.props.visState.layers[idx];
      const id = `tile3d-load-${layer?.id ?? idx}`;
      if (!kind) {
        this.props.uiStateActions.removeNotification?.(id);
        return;
      }
      this.props.uiStateActions.addNotification(
        errorNotification({
          id,
          message: TILE3D_LOAD_ERROR_MESSAGE[kind]
        })
      );
    };

    /* component render functions */

    /* eslint-disable complexity */
    _renderMapPopover() {
      // this check is for limiting the display of the `<MapPopover>` to the `<MapContainer>` the user is interacting with
      // the DeckGL onHover event handler adds a `mapIndex` property which is available in the `hoverInfo` object of `visState`
      if (this.props.index !== this.props.visState.hoverInfo?.mapIndex) {
        return null;
      }

      // TODO: move this into reducer so it can be tested
      const {
        mapState,
        visState: {
          hoverInfo,
          clicked,
          datasets,
          interactionConfig,
          animationConfig,
          layers,
          mousePos: {mousePosition, coordinate, pinned}
        }
      } = this.props;
      const layersToRender = this.layersToRenderSelector(this.props);

      if (!mousePosition || !interactionConfig.tooltip) {
        return null;
      }

      const layerHoverProp = getLayerHoverProp({
        animationConfig,
        interactionConfig,
        hoverInfo,
        layers,
        layersToRender,
        datasets
      });

      const compareMode = interactionConfig.tooltip.config
        ? interactionConfig.tooltip.config.compareMode
        : false;

      let pinnedPosition = {x: 0, y: 0};
      let layerPinnedProp: LayerHoverProp | null = null;
      if (pinned || clicked) {
        // Project with the live camera: the redux mapState is debounced and lags behind a pan.
        const viewport = this._getAnnotationViewport(
          mapState,
          this.context?.getInternalViewState(this.props.index)
        );
        const lngLat = clicked ? clicked.coordinate : pinned.coordinate;
        pinnedPosition = this._getHoverXY(viewport, lngLat);
        layerPinnedProp = getLayerHoverProp({
          animationConfig,
          interactionConfig,
          hoverInfo: clicked,
          layers,
          layersToRender,
          datasets,
          comparisonLayer: compareMode ? layerHoverProp : null
        });
        const primaryData =
          layerHoverProp &&
          layerPinnedProp &&
          getTooltipPrimaryData(layerHoverProp, layerPinnedProp);
        if (layerHoverProp && primaryData) {
          layerHoverProp.primaryData = primaryData;
          layerHoverProp.compareType = interactionConfig.tooltip.config.compareType;
        }
      }

      const commonProp = {
        onClose: this._onCloseMapPopover,
        zoom: mapState.zoom,
        container: this._deck ? this._deck.canvas : undefined
      };

      return (
        <ErrorBoundary>
          {layerPinnedProp && (
            <MapPopover
              {...pinnedPosition}
              {...commonProp}
              layerHoverProp={layerPinnedProp}
              coordinate={interactionConfig.coordinate.enabled && (pinned || {}).coordinate}
              frozen={true}
              onUpdateDatasetRows={
                this.props.readOnly ? undefined : this.props.visStateActions.updateDatasetRows
              }
              isBase={compareMode}
              onSetFeatures={this.props.visStateActions.setFeatures}
              setSelectedFeature={this.props.visStateActions.setSelectedFeature}
              // @ts-ignore Argument of type 'Readonly<MapContainerProps>' is not assignable to parameter of type 'never'
              featureCollection={this.featureCollectionSelector(this.props)}
              charts={this.props.visState.charts}
              datasets={datasets}
            />
          )}
          {layerHoverProp && (!layerPinnedProp || compareMode) && (
            <MapPopover
              x={mousePosition[0]}
              y={mousePosition[1]}
              {...commonProp}
              layerHoverProp={layerHoverProp}
              frozen={false}
              coordinate={interactionConfig.coordinate.enabled && coordinate}
              onSetFeatures={this.props.visStateActions.setFeatures}
              setSelectedFeature={this.props.visStateActions.setSelectedFeature}
              // @ts-ignore Argument of type 'Readonly<MapContainerProps>' is not assignable to parameter of type 'never'
              featureCollection={this.featureCollectionSelector(this.props)}
              charts={this.props.visState.charts}
              datasets={datasets}
            />
          )}
        </ErrorBoundary>
      );
    }

    /* eslint-enable complexity */

    _getHoverXY(viewport, lngLat) {
      const screenCoord = !viewport || !lngLat ? null : viewport.project(lngLat);
      return screenCoord && {x: screenCoord[0], y: screenCoord[1]};
    }

    _cameraTourDraggedStopId: string | null = null;

    _onCameraTourPathClick = (
      info: PickingInfo<{id: string}>,
      event: {rightButton?: boolean; stopPropagation: () => void}
    ) => {
      // Let the root click handler finish an active bitmap alignment first.
      if (
        this.props.visState.layers.some(
          (layer: any) =>
            layer.type === 'bitmap' && layer.alignWaitingForMap && layer.config.isVisible
        )
      )
        return false;
      const stop = this.props.visState.cameraTour?.stops.find(item => item.id === info.object?.id);
      if (!event.rightButton && this._canEditCameraTourPath() && stop) {
        this.setState({cameraTourZoomStopId: stop.id});
        this.props.uiStateActions.setMapControlSettings('cameraTour', {
          selection: {stopId: stop.id}
        });
        this.props.uiStateActions.toggleSidePanel('interaction');
      }
      return true;
    };

    _editCameraTour = (stopId?: string) => {
      if (stopId)
        this.props.uiStateActions.setMapControlSettings('cameraTour', {selection: {stopId}});
      this.props.uiStateActions.toggleSidePanel('interaction');
    };

    _canEditCameraTourPath = () =>
      !this.unmounted &&
      !this.props.readOnly &&
      !this.props.isExport &&
      getApplicationConfig().enableCameraTour &&
      this.props.mapControls.cameraTour?.show !== false &&
      Boolean(this.props.mapControls.cameraTourPath?.show);

    _onCameraTourPathDragStart = (
      info: PickingInfo<{id: string}>,
      event: {rightButton?: boolean; stopPropagation: () => void}
    ) => {
      this._cameraTourDraggedStopId = null;
      if (
        event.rightButton ||
        !this._canEditCameraTourPath() ||
        !this.props.visState.cameraTour?.stops.some(stop => stop.id === info.object?.id)
      )
        return false;
      this._cameraTourDraggedStopId = info.object!.id;
      this.setState({cameraTourZoomStopId: info.object!.id});
      // Consume the gesture before deck's controller can start panning the map.
      event.stopPropagation();
      return true;
    };

    _onCameraTourPathDrag = (info: PickingInfo, event: {stopPropagation: () => void}) => {
      if (!this._cameraTourDraggedStopId) return false;
      event.stopPropagation();
      const tour = this.props.visState.cameraTour;
      const stop = tour?.stops.find(item => item.id === this._cameraTourDraggedStopId);
      if (!this._canEditCameraTourPath() || !tour || !stop) {
        this._cameraTourDraggedStopId = null;
        return true;
      }
      const camera = getCameraSnapshot({
        ...stop.camera,
        longitude: info.coordinate?.[0],
        latitude: info.coordinate?.[1]
      });
      if (
        camera &&
        (camera.longitude !== stop.camera.longitude || camera.latitude !== stop.camera.latitude)
      ) {
        this.props.visStateActions.setCameraTour({
          ...tour,
          stops: tour.stops.map(item => (item.id === stop.id ? {...item, camera} : item))
        });
      }
      return true;
    };

    _onCameraTourZoomChange = (zoom: number) => {
      const tour = this.props.visState.cameraTour;
      const stop = tour?.stops.find(item => item.id === this.state.cameraTourZoomStopId);
      if (
        !this._canEditCameraTourPath() ||
        !tour ||
        !stop ||
        !Number.isFinite(zoom) ||
        zoom === stop.camera.zoom
      )
        return;
      this.props.visStateActions.setCameraTour({
        ...tour,
        stops: tour.stops.map(item =>
          item.id === stop.id ? {...item, camera: {...item.camera, zoom}} : item
        )
      });
    };

    _onCameraTourPathDragEnd = (info: PickingInfo, event: {stopPropagation: () => void}) => {
      const handled = this._onCameraTourPathDrag(info, event);
      this._cameraTourDraggedStopId = null;
      return handled;
    };

    _renderDeckOverlay(
      layersForDeck,
      options: {
        primaryMap: boolean;
        isInteractive?: boolean;
        children?: React.ReactNode;
        views?: View | View[];
        mapState?: MapState;
      } = {
        primaryMap: false
      }
    ) {
      const {
        mapStyle,
        visState,
        visStateActions,
        mapboxApiAccessToken,
        mapboxApiUrl,
        deckGlProps,
        index,
        mapControls,
        deckRenderCallbacks,
        theme,
        generateDeckGLLayers,
        onMouseMove
      } = this.props;

      const {hoverInfo, editor} = visState;
      const {primaryMap, children, mapState = this.props.mapState} = options;
      const {globeTransition} = this.state;
      const isInteractive = options.isInteractive && !globeTransition;

      // disable double click zoom when editor is in any draw mode
      const {mapDraw} = mapControls;
      const {active: editorMenuActive = false} = mapDraw || {};
      const isEditorDrawingMode = EditorLayerUtils.isDrawingActive(editorMenuActive, editor.mode);
      const isSketchDrawing =
        isInteractive &&
        !this.props.readOnly &&
        isEditorDrawingMode &&
        getApplicationConfig().enableDrawOnMapSketches &&
        (editor.mode === EDITOR_MODES.DRAW_POINT || editor.mode === EDITOR_MODES.DRAW_LINESTRING);

      const internalViewState =
        globeTransition?.globeCamera ?? this.context?.getInternalViewState(index);
      const {viewModeTransition} = this.state;
      const internalMapState = {
        ...mapState,
        ...internalViewState,
        // The live camera can still carry the previous mode on the first render after a switch.
        globe: this._renderGlobe,
        // Layers keep their 3D depth and terrain until the camera has flattened.
        dragRotate: mapState.dragRotate || Boolean(viewModeTransition?.leaving3d)
      };
      const viewport = getViewportFromMapState(internalMapState);

      const editorFeatureSelectedIndex = this.selectedPolygonIndexSelector(this.props);

      const {setFeatures, onLayerClick, setSelectedFeature} = visStateActions;

      const generateDeckGLLayersMethod = generateDeckGLLayers ?? computeDeckLayers;

      const extraDeckParams: {
        getTooltip?: (info: any) => object | null;
        getCursor?: ({isDragging}: {isDragging: boolean}) => string;
      } = {};
      if (primaryMap) {
        // Omit hover updates when the pointer position is invalid, ie. over UI overlays or
        // outside the map container. In those cases x/y may be < 0
        extraDeckParams.getTooltip = info => {
          const x = Number(info?.x);
          const y = Number(info?.y);
          if (Number.isNaN(x) || Number.isNaN(y) || x < 0 || y < 0) return null;

          return EditorLayerUtils.getTooltip(info, {
            editorMenuActive,
            editor,
            theme
          });
        };

        extraDeckParams.getCursor = ({isDragging}: {isDragging: boolean}) => {
          if (this.state.rulerDraft) return 'crosshair';
          const editorCursor = EditorLayerUtils.getCursor({
            editorMenuActive,
            editor,
            hoverInfo
          });
          if (editorCursor) return editorCursor;

          if (isDragging) return 'grabbing';
          if (hoverInfo?.layer) return 'pointer';
          return 'grab';
        };
      }

      const canRenderEffects = this._isOKToRenderEffects(index);
      this._effectsPending = !canRenderEffects;
      const effects = canRenderEffects
        ? computeDeckEffects({visState, mapState, isExport: this.props.isExport})
        : [];

      const isGlobeMode = internalMapState.globe?.enabled;

      // In globe mode with a non-default blend mode, forward pre-computed layer
      // rendering parameters into mapState so individual layers can merge them into
      // their own parameters objects. The global DeckGL parameters cannot be used in
      // globe mode because they are merged into globe system layers (atmosphere,
      // surface, etc.) and alter their carefully tuned blend/depth state.
      // 'normal' is omitted — it is the WebGL default and injecting it would
      // override intentional blend:false settings on layers like trip/scenegraph.
      const layerBlendingParams =
        isGlobeMode && visState.layerBlending && visState.layerBlending !== 'normal'
          ? getLayerBlendingParameters(visState.layerBlending)
          : undefined;
      const deckLayersMapState = layerBlendingParams
        ? {...internalMapState, layerParameters: layerBlendingParams}
        : internalMapState;

      const deckGlLayers = generateDeckGLLayersMethod(
        {
          visState,
          mapState: deckLayersMapState,
          animationTimeMs: this.props.animationTimeMs,
          mapStyle
        },
        {
          mapIndex: index,
          primaryMap,
          mapboxApiAccessToken,
          mapboxApiUrl,
          layersForDeck,
          legendHighlight: this._visibleLegendRange(),
          isAnnotationMode: Boolean(mapControls?.annotation?.active) && !this.props.readOnly,
          editorInfo: primaryMap
            ? {
                editor,
                editorMenuActive,
                onSetFeatures: setFeatures,
                pickWorldPosition: isSketchDrawing ? this._pickSketchWorldPosition : undefined,
                setSelectedFeature,
                onApplyPolygonFilterAll: visStateActions.setPolygonFilterAllLayers,
                // @ts-ignore Argument of type 'Readonly<MapContainerProps>' is not assignable to parameter of type 'never'
                featureCollection: this.featureCollectionSelector(this.props),
                selectedFeatureIndexes: this.selectedFeatureIndexArraySelector(
                  // @ts-ignore Argument of type 'unknown' is not assignable to parameter of type 'number'.
                  editorFeatureSelectedIndex
                ),
                viewport
              }
            : undefined
        },
        {
          onLayerError: this._onLayerError,
          onLayerHover: this._onLayerHover,
          onSetLayerDomain: this._onLayerSetDomain,
          onLayerVisConfigChange: (idx, config) =>
            this._onLayerVisConfigChange(visState.layers[idx], config),
          onFilteredItemsChange: this._onLayerFilteredItemsChange,
          // Capture the originating layer: an async result may arrive after
          // removal or reordering has put another layer at the same index.
          onWMSFeatureInfo: (idx, data) => this._onWMSFeatureInfo(visState.layers[idx], data),
          onRedrawNeeded: this._onRedrawNeeded,
          onFitBounds: this._onFitBounds,
          onTilesetLoadError: this._onTilesetLoadError
        },
        deckGlProps
      );

      // Follow the selected basemap style's library so the globe uses the same
      // provider as the flat 2D map (CARTO tiles for MapLibre styles, Mapbox
      // tiles for Mapbox styles).
      const globeBasemapSource = getGlobeBasemapSource(mapStyle, mapboxApiAccessToken);

      // A secondary Deck overlay (such as geocoder markers) needs globe depth,
      // but the custom basemap and atmosphere are already drawn by the main Deck.
      const globeDepthOnly =
        this.props.transparentBackground || Boolean(this.props.customGlobeBasemap && !primaryMap);
      // In globe mode, prepend globe base layers and append top layers
      const globeBaseLayers =
        isGlobeMode && internalMapState.globe
          ? globeDepthOnly
            ? [getGlobeDepthDiskLayer({fillColor: [0, 0, 0, 0] as any})]
            : getGlobeBaseLayers({
                ...globeBasemapSource,
                globe: internalMapState.globe,
                mapStyleType: mapStyle?.styleType,
                basemapLayers: getCustomGlobeBasemapLayers(this.props.customGlobeBasemap, {
                  mapState: internalMapState,
                  mapStyle,
                  mapIndex: index ?? 0,
                  isExport: Boolean(this.props.isExport)
                }),
                // Use the live (internal) latitude so the tile LOD compensation
                // stays in sync with the deck viewport during a drag; mapState
                // latitude lags behind while rotating.
                latitude: internalMapState.latitude,
                zoom: internalMapState.zoom
              })
          : [];
      const globeTopLayers =
        isGlobeMode && internalMapState.globe
          ? globeDepthOnly
            ? []
            : getGlobeTopLayers({globe: internalMapState.globe, zoom: internalMapState.zoom})
          : [];
      const cameraPathLayers =
        !this.props.isExport &&
        getApplicationConfig().enableCameraTour &&
        mapControls.cameraTour?.show !== false &&
        mapControls.cameraTourPath?.show
          ? getCameraTourPathLayers(
              visState.cameraTour,
              isInteractive && this._canEditCameraTourPath()
                ? {
                    onClick: this._onCameraTourPathClick,
                    onDragStart: this._onCameraTourPathDragStart,
                    onDrag: this._onCameraTourPathDrag,
                    onDragEnd: this._onCameraTourPathDragEnd
                  }
                : undefined,
              Boolean(isGlobeMode)
            )
          : [];
      const {brush} = visState.interactionConfig;
      const brushLayers =
        primaryMap && isInteractive && !this.props.isExport
          ? getBrushLayers({
              brush,
              mousePosition: this.state.brushMousePosition,
              mapState: internalMapState
            })
          : [];
      const transitionsEnabled = canTransitionView(this.props);
      const globeLayers = (layers: DeckLayer[]) =>
        transitionsEnabled
          ? projectGlobeLayers(layers, globeTransition, this._projectionTileset)
          : layers;
      const finalDeckGlLayers = [
        ...globeLayers(globeBaseLayers),
        ...(transitionsEnabled
          ? projectLayers(deckGlLayers as unknown as DeckLayer[], globeTransition?.surface ?? null)
          : deckGlLayers),
        ...cameraPathLayers,
        ...brushLayers,
        ...globeLayers(globeTopLayers)
      ];

      const views = options.views
        ? options.views
        : isGlobeMode
        ? new KeplerGlobeView({
            // Deck keys the native basemap subtree by view ID. Keep the flat
            // view's key while its canvas is visible on either handoff.
            id: globeTransition ? MapView.displayName : undefined,
            resolution: 5,
            // The visible background around the globe is painted by the map
            // container's CSS background (see styleSelector), NOT by a per-view
            // color clear. deck.gl applies a View's `clearColor` in *every* pass,
            // including the picking pass, and it forces the cleared alpha to 255
            // (`clearColor[3] || 255`). In the picking buffer the alpha byte encodes
            // the layer index, so a 255 clear makes deck.gl decode every pixel as a
            // non-existent layer ("Picked non-existent layer. Is picking buffer
            // corrupt?") on hover. `clearColor: false` skips the per-view color
            // clear so the picking buffer keeps its 0 alpha; the canvas stays
            // transparent and the CSS background shows through.
            clear: true,
            clearColor: false
          })
        : new MapView({farZMultiplier: 1.2, repeat: getApplicationConfig().enableMapRepeat});

      let allDeckGlProps = {
        ...deckGlProps,
        pickingRadius: DEFAULT_PICKING_RADIUS,
        views,
        layers: finalDeckGlLayers,
        effects,
        // Hides the far side of the globe. Recent versions of GlobeView cull on their own, but
        // deck.gl 9.3.1, which host apps can pin, and custom views rely on this.
        parameters: isGlobeMode ? {cull: true} : getLayerBlendingParameters(visState.layerBlending)
      };

      if (typeof deckRenderCallbacks?.onDeckRender === 'function') {
        allDeckGlProps = deckRenderCallbacks.onDeckRender(allDeckGlProps);
        if (!allDeckGlProps) {
          // if onDeckRender returns null, do not render deck.gl
          return null;
        }
      }

      return (
        <div
          {...(isInteractive
            ? {
                onMouseMove: primaryMap
                  ? event => {
                      if (brush.enabled && brush.config.showBrush && !this.props.isExport) {
                        const {target, currentTarget, clientX, clientY} = event;
                        // Deck places the basemap view above its canvas. The view itself
                        // receives pointer events when the basemap is empty or transparent.
                        const isMapSurface =
                          target instanceof HTMLCanvasElement ||
                          (target instanceof HTMLElement &&
                            target.id.startsWith('view-') &&
                            target.parentElement?.classList.contains('deck-events-root'));
                        const bounds = isMapSurface
                          ? currentTarget.querySelector('canvas')?.getBoundingClientRect()
                          : null;
                        const point: [number, number] | null = bounds
                          ? [clientX - bounds.left, clientY - bounds.top]
                          : null;
                        this.setState({brushMousePosition: point});
                      }
                      onMouseMove?.(event);
                      this._onMouseMoveDebounced(event, viewport);
                    }
                  : undefined,
                onMouseLeave: primaryMap
                  ? () => {
                      if (this.state.brushMousePosition) {
                        this.setState({brushMousePosition: null});
                      }
                    }
                  : undefined
              }
            : {style: {pointerEvents: 'none'}})}
        >
          <DeckGL
            id="default-deckgl-overlay"
            onLoad={() => {
              if (typeof deckRenderCallbacks?.onDeckLoad === 'function') {
                deckRenderCallbacks.onDeckLoad();
              }
            }}
            {...allDeckGlProps}
            layerFilter={
              allDeckGlProps.layerFilter
                ? context =>
                    this._filterAnnotationPick(context) && allDeckGlProps.layerFilter(context)
                : this._filterAnnotationPick
            }
            controller={
              isInteractive
                ? {
                    // Double-click finishes a drawn ruler instead of zooming.
                    doubleClickZoom:
                      !isEditorDrawingMode &&
                      !this.state.rulerDraft &&
                      deckGlProps?.controller?.doubleClickZoom !== false,
                    // While measuring, a drag draws the ruler instead of panning, and the
                    // map holds still under a stroke.
                    ...(this.state.rulerDraft ? {dragPan: false} : {}),
                    ...(this.state.rulerStroke ? {scrollZoom: false, touchZoom: false} : {}),
                    // Globe panning already rotates the sphere. Keep the flat-map
                    // modifier/secondary-button rotation exclusive to 3D.
                    dragRotate: !isGlobeMode && this.props.mapState.dragRotate,
                    maxPitch: this.props.mapState.maxPitch ?? getApplicationConfig().maxPitch,
                    // In globe mode allow zooming out further than deck.gl's default
                    // of 0 so the whole globe can be pulled back on screen. Set on the
                    // controller so it stays authoritative regardless of the viewState
                    // round-trip through Redux/local context. Cap the max zoom too so
                    // the basemap tiles don't break down at high globe zoom.
                    ...(isGlobeMode ? {minZoom: GLOBE_MIN_ZOOM, maxZoom: GLOBE_MAX_ZOOM} : {})
                  }
                : false
            }
            viewState={
              isGlobeMode
                ? {...internalViewState, minZoom: GLOBE_MIN_ZOOM, maxZoom: GLOBE_MAX_ZOOM}
                : {
                    ...internalViewState,
                    ...viewModeTransition?.cameraProps(this._finishViewModeTransition)
                  }
            }
            onBeforeRender={this._onBeforeRender}
            onViewStateChange={isInteractive ? this._onViewportChange : undefined}
            {...extraDeckParams}
            {...(this.state.rulerDraft
              ? {
                  onDragStart: (info, event) => this._onRulerStrokeStart(info, event, viewport),
                  onDrag: (info, event) => this._onRulerStrokeMove(info, event, viewport),
                  onDragEnd: info => this._onRulerStrokeEnd(info, viewport)
                }
              : {})}
            onHover={
              isInteractive
                ? data => {
                    const res = EditorLayerUtils.onHover(data, {
                      editorMenuActive,
                      editor,
                      hoverInfo
                    });
                    if (res) return;

                    this._onLayerHoverDebounced(data, index);
                  }
                : null
            }
            onClick={(data, event) => {
              if (globeTransition) return;
              // @ts-ignore
              normalizeEvent(event.srcEvent, viewport);

              // While drawing a ruler, map clicks place its points.
              if (this.state.rulerDraft) {
                if (data.coordinate) {
                  this._onRulerDraftClick(data.coordinate, [data.x, data.y], viewport);
                }
                return;
              }

              // Handle bitmap layer alignment mode: if a bitmap layer is waiting
              // for a map click, route the click coordinate to it
              if (data.coordinate) {
                const aligningLayer = visState.layers.find(
                  (l: any) => l.type === 'bitmap' && l.alignWaitingForMap && l.config.isVisible
                );
                if (aligningLayer) {
                  (aligningLayer as any).onAlignMapClick(data.coordinate as [number, number]);
                  this._onRedrawNeeded(0);
                  return;
                }
              }

              const res = EditorLayerUtils.onClick(data, event, {
                editorMenuActive,
                editor,
                onLayerClick,
                setSelectedFeature,
                mapIndex: index
              });
              if (res) return;

              visStateActions.onLayerClick(data);
              if (isInteractive) {
                allDeckGlProps.onClick?.(data, event);
              }
            }}
            onError={this._onDeckError}
            ref={comp => {
              // @ts-ignore
              if (comp && comp.deck && (!this._deck || (primaryMap && !this._deck.isInitialized))) {
                // @ts-ignore
                this._deck = comp.deck;
              }
            }}
            onDeviceInitialized={device => this._onDeckInitialized(device)}
            onAfterRender={() => {
              this._applyPendingEffects();
              if (typeof deckRenderCallbacks?.onDeckAfterRender === 'function') {
                deckRenderCallbacks.onDeckAfterRender(allDeckGlProps);
              }

              const anyActiveLayerLoading = areAnyDeckLayersLoading(allDeckGlProps.layers);
              if (anyActiveLayerLoading !== this.anyActiveLayerLoading) {
                this._onLayerLoadingStateChange();
                this.anyActiveLayerLoading = anyActiveLayerLoading;
              }
            }}
          >
            {/* The shorthand map child is cloned by deck.gl with its own camera and style.
                Keep the native basemap at the flat camera until its handoff is complete. */}
            {globeTransition && primaryMap ? () => children : children}
          </DeckGL>
          {isInteractive &&
            this._canEditCameraTourPath() &&
            (() => {
              const stop = visState.cameraTour?.stops.find(
                item => item.id === this.state.cameraTourZoomStopId
              );
              return stop ? (
                <CameraTourZoomControl
                  stop={stop}
                  // The helper's legacy return type contains only map-state fields.
                  viewport={
                    viewport as React.ComponentProps<typeof CameraTourZoomControl>['viewport']
                  }
                  globe={Boolean(isGlobeMode)}
                  minZoom={mapState.minZoom}
                  maxZoom={mapState.maxZoom}
                  onChange={this._onCameraTourZoomChange}
                  onClose={() => this.setState({cameraTourZoomStopId: null})}
                />
              ) : null;
            })()}
        </div>
      );
    }

    _legendHighlight() {
      const {mapControls, visState, isExport} = this.props;
      const legend = visState.interactionConfig?.legend;
      return getApplicationConfig().enableLegendHighlight &&
        !isExport &&
        mapControls?.mapLegend?.active &&
        mapControls.mapLegend.show &&
        legend?.enabled &&
        legend.config?.highlightRanges
        ? this.context?.legendHighlight
        : undefined;
    }

    _visibleLegendRange() {
      const active = this._legendHighlight()?.active;
      if (!active || !this.layersToRenderSelector(this.props)[active.layerId]) return undefined;
      const {index, mapState, visState, animationTimeMs} = this.props;
      if (animationTimeMs != null) {
        const layer = visState.layers.find(item => item.id === active.layerId);
        if (!layer || getLayerAnimationOpacityFactor(layer, animationTimeMs) === 0)
          return undefined;
      }
      const zoom = this.context?.getInternalViewState(index)?.zoom ?? mapState.zoom;
      return getLayerZoomOpacityFactor(active.layerId, zoom, visState.interactionConfig) > 0
        ? active
        : undefined;
    }

    _updateMapboxLayers() {
      const mapboxLayers = this.mapboxLayersSelector(this.props);
      if (!Object.keys(mapboxLayers).length && !Object.keys(this.previousLayers).length) {
        return;
      }

      updateMapboxLayers(this._map, mapboxLayers, this.previousLayers);

      this.previousLayers = mapboxLayers;
    }

    _renderMapboxOverlays() {
      if (this._map && this._map.isStyleLoaded()) {
        this._updateMapboxLayers();
      }
    }
    _onViewportChangePropagateDebounced = debounce(() => {
      const viewState = this.context?.getInternalViewState(this.props.index);
      // ResizeObserver owns the container size. A delayed initialization event
      // from deck.gl can still carry a tiny viewport after the map was measured.
      const {width, height} = this.props.mapState;
      onViewPortChange(
        // The bounds here are deck.gl's own: world bounds on the flat map, null on the globe.
        // Either would replace the bounds that Redux keeps to limit this map.
        {...omit(viewState, 'maxBounds'), width, height} as Viewport,
        this.props.mapStateActions.updateMap,
        this.props.onViewStateChange,
        this.props.primary,
        this.props.index
      );
    }, DEBOUNCE_VIEWPORT_PROPAGATE);

    _onViewportChange = viewport => {
      const {viewState, interactionState} = viewport;
      if (this.props.isExport) {
        // Image export map shouldn't be interactive (otherwise this callback can
        // lead to inadvertent changes to the state of the main map)
        return;
      }
      const {setInternalViewState} = this.context;

      // Flat map (2D/3D): keep the original, always-synchronous behavior. The
      // interaction-aware timing below exists purely to fix globe-specific
      // controlled-viewState, so it must not change the main 2D logic.
      if (!this.props.mapState?.globe?.enabled) {
        setInternalViewState(viewState, this.props.index);
        this._wasInteracting = false;
        this._onViewportChangePropagateDebounced();
        return;
      }

      const isUserInteraction =
        interactionState &&
        (interactionState.isZooming ||
          interactionState.isPanning ||
          interactionState.isRotating ||
          interactionState.isDragging ||
          interactionState.inTransition);
      // The emit that ends a gesture (panend/rotateEnd, or a fling transition
      // ending) arrives with all interaction flags false. If we defer it, the
      // controlled `viewState` fed back to deck lags a frame behind the
      // controller's committed state and deck re-seeds from the stale value,
      // making the globe visibly "jump back" to where the drag was released -
      // most noticeable on a throw/fling release. Treat the first all-false emit
      // right after an active gesture as part of that gesture and apply it
      // synchronously too.
      const isInteractionSettle = !isUserInteraction && this._wasInteracting;
      this._wasInteracting = Boolean(isUserInteraction);
      if (isUserInteraction || isInteractionSettle) {
        // For interactive gestures (pan/zoom/rotate) and their end-of-gesture
        // settle, update synchronously so the controlled `viewState` stays in
        // lockstep with the controller and there's no stale re-seed.
        setInternalViewState(viewState, this.props.index);
      } else {
        // deck.gl can fire onViewStateChange synchronously during its own render
        // (e.g. when switching view types like MapView -> GlobeView). Updating React
        // state during render throws a warning, so defer non-interactive updates.
        setTimeout(() => {
          setInternalViewState(viewState, this.props.index);
        }, 0);
      }
      this._onViewportChangePropagateDebounced();
    };

    _onLayerHoverDebounced = debounce((data, index) => {
      this.props.visStateActions.onLayerHover(data, index);
    }, DEBOUNCE_MOUSE_MOVE_PROPAGATE);

    _onMouseMoveDebounced = debounce((event, viewport) => {
      this.props.visStateActions.onMouseMove(normalizeEvent(event, viewport));
    }, DEBOUNCE_MOUSE_MOVE_PROPAGATE);

    _onLayerLoadingStateChange = debounce(() => {
      // trigger loading indicator update without any change to update UI
      this.props.visStateActions.setLoadingIndicator({change: 0});
    }, DEBOUNCE_LOADING_STATE_PROPAGATE);

    _handleToggleLayerVisibility = (layer: Layer) => {
      const {visStateActions} = this.props;
      visStateActions.layerConfigChange(layer, {isVisible: !layer.config.isVisible});
    };

    _toggleMapControl = panelId => {
      const {index, uiStateActions, mapControls, visState, visStateActions} = this.props;

      // Keep Interactions > Legend enabled in sync with the map-control legend button.
      if (panelId === 'mapLegend') {
        const nextActive = !mapControls?.mapLegend?.active;
        const legend = visState.interactionConfig?.legend;
        if (legend && Boolean(legend.enabled) !== nextActive) {
          visStateActions.interactionConfigChange({
            ...legend,
            enabled: nextActive
          });
        }
      }

      uiStateActions.toggleMapControl(panelId, Number(index));
    };

    /* eslint-disable complexity */
    _renderMap() {
      const {
        visState,
        mapState,
        mapStyle,
        mapStateActions,
        mapboxApiAccessToken,
        // mapboxApiUrl,
        mapControls,
        isExport,
        locale,
        uiTheme,
        uiStateActions,
        visStateActions,
        index,
        primary,
        bottomMapContainerProps,
        topMapContainerProps,
        theme,
        datasetAttributions = [],
        attributionLogos = [],
        containerId = 0,
        isLoadingIndicatorVisible,
        activeSidePanel,
        sidePanelWidth
      } = this.props;

      const {layers, datasets, editor, interactionConfig, layerOrder} = visState;

      const layersToRender = this.layersToRenderSelector(this.props);
      const layersForDeck = this.layersForDeckSelector(this.props);

      // Current style can be a custom style, from which we pull the mapbox API acccess token
      const currentStyle = mapStyle.mapStyles?.[mapStyle.styleType];
      const baseMapLibraryName = getBaseMapLibrary(currentStyle);
      const baseMapLibraryConfig = getApplicationConfig().baseMapLibraryConfig[baseMapLibraryName];

      // Select the correct Map adapter based on the active base map library.
      // Using the native adapter for each library avoids Transform API
      // incompatibilities (e.g. mapbox-legacy's cloneTransform with MapLibre v5).
      const ResolvedMapComponent =
        this.props.MapComponent ??
        (baseMapLibraryName === MAP_LIB_OPTIONS.MAPBOX ? MapboxLegacyMap : MaplibreMap);

      const useMapboxAdapter = ResolvedMapComponent === MapboxLegacyMap;

      const internalViewState = this.context?.getInternalViewState(index);
      const views = this.props.deckGlProps?.views?.();
      const camera = internalViewState ?? mapState;
      // A single layer tree is shared by all views. Use Mercator units only when
      // every host view projects them the same way as the built-in flat map.
      const viewProps = {
        views,
        mapState: views
          ? {
              ...mapState,
              useMercatorSymbolSizing: [views]
                .flat(Infinity)
                .every(
                  view =>
                    view?.getViewportType?.(view.filterViewState?.(camera) ?? camera) ===
                    WebMercatorViewport
                )
            }
          : mapState
      };
      const annotationZoom = internalViewState?.zoom ?? mapState.zoom;
      const configMaxPitch = mapState.maxPitch ?? getApplicationConfig().maxPitch;
      const effectiveMaxPitch = useMapboxAdapter
        ? Math.min(configMaxPitch, MAPBOX_MAX_PITCH)
        : configMaxPitch;
      const {globeTransition} = this.state;
      const mapProps: Record<string, any> = {
        ...internalViewState,
        // When `maxBounds` is dropped (e.g. a loaded camera replaces a deck.gl echo),
        // react-map-gl falls back to [-180, -85.05, 180, 85.05]. MapLibre clamps a camera
        // inside those bounds to the antimeridian at max zoom, leaving the basemap blank.
        maxBounds: (internalViewState as {maxBounds?: unknown} | undefined)?.maxBounds ?? null,
        // The native map enforces zoom limits independently of viewState. Keep
        // its flat limits while the globe camera moves to its own zoom range.
        ...globeTransition?.flatZoomBounds,
        maxPitch: effectiveMaxPitch,
        // The native control inserts a style's attribution as raw HTML. Kepler renders
        // its own sanitized attribution instead.
        attributionControl: false,
        preserveDrawingBuffer: this.props.isExport ?? false,
        mapboxAccessToken: currentStyle?.accessToken || mapboxApiAccessToken,
        // baseApiUrl: mapboxApiUrl,
        transformRequest:
          this.props.transformRequest ||
          transformRequest(currentStyle?.accessToken || mapboxApiAccessToken)
      };

      if (this.props.RTLTextPlugin !== undefined) {
        mapProps.RTLTextPlugin = this.props.RTLTextPlugin;
      }

      if (useMapboxAdapter) {
        const mapboxConfig = getApplicationConfig().baseMapLibraryConfig[MAP_LIB_OPTIONS.MAPBOX];
        mapProps.mapLib = mapboxConfig.getMapLib();
      }

      const hasGeocoderLayer = Boolean(layers.find(l => l.id === GEOCODER_LAYER_ID));
      const isSplit = Boolean(mapState.isSplit);
      const hasCustomGlobeBasemap = Boolean(
        this._renderGlobe?.enabled && this.props.customGlobeBasemap
      );

      const globeAttributions = getGlobeBasemapAttributions({
        globe: this._renderGlobe,
        ...getGlobeBasemapSource(mapStyle, mapboxApiAccessToken),
        mapStyleType: mapStyle?.styleType,
        customAttributions: this.props.customGlobeBasemap
          ? this.props.transparentBackground
            ? []
            : this.props.customGlobeBasemap.attributions ?? []
          : undefined
      });

      const flatMapStyle = globeTransition
        ? {opacity: `var(--kepler-flat-opacity, ${globeTransition.nativeOpacity})`}
        : undefined;
      const deck = this._renderDeckOverlay(layersForDeck, {
        ...viewProps,
        primaryMap: true,
        isInteractive: true,
        children: (
          <ResolvedMapComponent
            key={`bottom-${baseMapLibraryName}`}
            {...mapProps}
            mapStyle={
              mapState.globe?.enabled && !globeTransition
                ? EMPTY_MAPBOX_STYLE
                : mapStyle.bottomMapStyle ?? EMPTY_MAPBOX_STYLE
            }
            {...bottomMapContainerProps}
            {...(globeTransition && {
              style: {
                position: 'absolute',
                zIndex: -1,
                ...bottomMapContainerProps?.style,
                ...flatMapStyle
              },
              viewState: globeTransition.flat
            })}
            ref={this._setMapRef}
          />
        )
      });
      if (!deck) {
        // deckOverlay can be null if onDeckRender returns null
        // in this case we don't want to render the map
        return null;
      }
      // In split (dual) view mode, only render the map control buttons on the
      // right-side map (primary === true, i.e. index === 1). Otherwise the same
      // buttons are duplicated on both maps and any opened menu appears mirrored.
      const showMapControl = !isSplit || Boolean(primary);
      return (
        <LegendHighlightContext.Provider value={this._legendHighlight()}>
          {showMapControl && (
            <MapControl
              mapState={viewProps.mapState}
              cameraBookmarks={visState.cameraBookmarks}
              cameraTour={visState.cameraTour}
              effects={this.props.animationSourceEffects ?? visState.effects}
              annotations={visState.annotations}
              onEditCamera={this._editCameraTour}
              onCameraBookmarksChange={this.props.visStateActions.setCameraBookmarks}
              mapStateActions={mapStateActions}
              datasets={datasets}
              availableLocales={LOCALE_CODES_ARRAY}
              dragRotate={mapState.dragRotate}
              isSplit={isSplit}
              primary={Boolean(primary)}
              isExport={isExport}
              layers={layers}
              dataTimeSource={this.props.animationSourceVisState ?? visState}
              layerOrder={layerOrder}
              layersToRender={layersToRender}
              mapIndex={index || 0}
              mapControls={mapControls}
              readOnly={this.props.readOnly}
              scale={mapState.scale || 1}
              logoComponent={this.props.logoComponent}
              top={
                interactionConfig.geocoder && interactionConfig.geocoder.enabled
                  ? theme.mapControlTop
                  : 0
              }
              editor={editor}
              locale={locale}
              themeName={uiTheme}
              onTogglePerspective={mapStateActions.togglePerspective}
              onSetMapViewMode={mapStateActions.setMapViewMode}
              mapViewMode={mapState.mapViewMode}
              onToggleSplitMap={mapStateActions.toggleSplitMap}
              onMapToggleLayer={this._handleMapToggleLayer}
              onToggleMapControl={this._toggleMapControl}
              onToggleSplitMapViewport={mapStateActions.toggleSplitMapViewport}
              onSetEditorMode={visStateActions.setEditorMode}
              onSetLocale={uiStateActions.setLocale}
              onSetTheme={uiStateActions.setTheme}
              onToggleEditorVisibility={visStateActions.toggleEditorVisibility}
              onConvertEditorFeaturesToLayer={visStateActions.convertEditorFeaturesToLayer}
              onLayerVisConfigChange={visStateActions.layerVisConfigChange}
              onToggleLayerVisibility={this._handleToggleLayerVisibility}
              hideInvisibleLayers={Boolean(interactionConfig.legend?.config?.hideInvisibleLayers)}
              mapHeight={mapState.height}
              setMapControlSettings={uiStateActions.setMapControlSettings}
              setMapControlVisibility={uiStateActions.setMapControlVisibility}
              activeSidePanel={activeSidePanel}
              splitMaps={this.props.visState.splitMaps}
              onToggleLayerForMap={visStateActions.toggleLayerForMap}
              charts={this.props.visState.charts}
              visStateActions={visStateActions}
              mapInfo={visState.mapInfo}
            />
          )}
          {isSplitSelector(this.props) && <Droppable containerId={containerId} />}

          {deck}
          {this._renderMapboxOverlays()}
          <Editor
            index={index || 0}
            mapRef={this._ref}
            datasets={datasets}
            editor={editor}
            filters={this.polygonFiltersSelector(this.props)}
            layers={layers}
            onDeleteFeature={visStateActions.deleteFeature}
            onSetFeatureProperties={visStateActions.setEditorFeatureProperties}
            onSelect={visStateActions.setSelectedFeature}
            onTogglePolygonFilter={visStateActions.setPolygonFilterLayer}
            onExtractData={layer => visStateActions.extractDataFromFeature({layerId: layer.id})}
            onSetEditorMode={visStateActions.setEditorMode}
            style={{
              pointerEvents: 'all',
              position: 'absolute',
              display: editor.visible ? 'block' : 'none'
            }}
          />
          {editor.visible ? (
            <FilterFeatureBadges
              filters={this.polygonFiltersSelector(this.props)}
              viewport={this._getAnnotationViewport(mapState, internalViewState)}
              isGlobeEnabled={Boolean(mapState.globe?.enabled)}
              onSelect={visStateActions.setSelectedFeature}
            />
          ) : null}
          {this.props.renderAnnotationOverlay !== false ? (
            <AnnotationOverlay
              annotations={visState.annotations}
              readoutValues={getAnnotationReadoutValues(
                visState.annotations,
                visState,
                this.props.animationTimeMs
              )}
              animationTimeMs={this.props.animationTimeMs}
              showOpeningOpacity={Boolean(visState.cameraTour?.stops.length)}
              getAnnotationOpacity={annotationId =>
                getLayerZoomOpacityFactor(
                  getZoomOpacityAnnotationTargetId(annotationId),
                  annotationZoom,
                  interactionConfig
                )
              }
              selectedAnnotationId={visState.selectedAnnotationId}
              isEditingAnnotationText={visState.isEditingAnnotationText}
              isAnnotationMode={
                Boolean(mapControls?.annotation?.active) &&
                !this.props.readOnly &&
                !this.state.rulerDraft
              }
              // While drawing a ruler, clicks on existing annotations place points instead.
              isInteractive={!this.state.rulerDraft}
              mapIndex={index || 0}
              viewport={this._getAnnotationViewport(mapState, internalViewState)}
              isGlobeEnabled={Boolean(mapState.globe?.enabled)}
              pickWorldPosition={this._pickWorldPosition}
              pickElevation={this._pickAnnotationElevation}
              updateAnnotation={visStateActions.updateAnnotation}
              setSelectedAnnotation={visStateActions.setSelectedAnnotation}
            />
          ) : null}
          {this.state.rulerDraft && !this.props.readOnly && !this.props.isExport ? (
            <RulerDraftOverlay
              points={this.state.rulerDraft}
              stroke={this.state.rulerStroke}
              viewport={this._getAnnotationViewport(mapState, internalViewState)}
              mapIndex={index || 0}
              isGlobeEnabled={Boolean(mapState.globe?.enabled)}
              // A host that draws its own preview still needs Enter, Esc and Backspace.
              showPreview={this.props.renderAnnotationOverlay !== false}
              onFinish={this._finishRulerDraft}
              onRemoveLastPoint={this._removeLastRulerDraftPoint}
            />
          ) : null}
          {this.props.children}
          {mapStyle.topMapStyle && (!mapState.globe?.enabled || globeTransition) ? (
            <ResolvedMapComponent
              key={`top-${baseMapLibraryName}`}
              viewState={globeTransition?.flat ?? internalViewState}
              maxPitch={effectiveMaxPitch}
              attributionControl={mapProps.attributionControl}
              mapStyle={mapStyle.topMapStyle}
              style={MAP_STYLE.top}
              mapboxAccessToken={mapProps.mapboxAccessToken}
              transformRequest={mapProps.transformRequest}
              {...(mapProps.RTLTextPlugin !== undefined
                ? {RTLTextPlugin: mapProps.RTLTextPlugin}
                : {})}
              {...(useMapboxAdapter
                ? {
                    mapLib:
                      getApplicationConfig().baseMapLibraryConfig[
                        MAP_LIB_OPTIONS.MAPBOX
                      ].getMapLib()
                  }
                : {})}
              {...topMapContainerProps}
              {...(flatMapStyle && {
                style: {...MAP_STYLE.top, ...topMapContainerProps?.style, ...flatMapStyle}
              })}
            />
          ) : null}

          {hasGeocoderLayer
            ? this._renderDeckOverlay(
                {[GEOCODER_LAYER_ID]: hasGeocoderLayer},
                {...viewProps, primaryMap: false, isInteractive: false}
              )
            : null}
          {!globeTransition && this._renderMapPopover()}
          {!isExport && primary !== isSplit ? (
            <LoadingIndicator
              isVisible={Boolean(isLoadingIndicatorVisible || this.anyActiveLayerLoading)}
              activeSidePanel={Boolean(activeSidePanel)}
              sidePanelWidth={sidePanelWidth}
              hasAttributionLogos={attributionLogos.length > 0}
              hasMapScale={getApplicationConfig().enableMapScale}
              percent={aggregateLoadingPercent(
                Object.fromEntries(
                  Object.entries(visState.loadingProgress || {}).filter(
                    ([id]) => !visState.loadingProcessing?.[id]
                  )
                )
              )}
              remoteDatasetCount={Object.keys(visState.loadingProgress || {}).length}
              processingDatasetCount={Object.keys(visState.loadingProcessing || {}).length}
            />
          ) : null}
          {this.props.primary ? (
            <Attribution
              showBaseMapLibLogo={!hasCustomGlobeBasemap && this.state.showBaseMapLibLogo}
              showGlobeBasemapLogo={!hasCustomGlobeBasemap}
              basemapAttributions={hasCustomGlobeBasemap ? [] : this.state.basemapAttributions}
              datasetAttributions={datasetAttributions}
              baseMapLibraryConfig={baseMapLibraryConfig}
              globeAttributions={globeAttributions}
            />
          ) : null}
          {isExport && this.props.primary && !this.props.transparentBackground ? (
            <ExportAttribution
              attributions={globeAttributions}
              outputWidth={mapState.width}
              outputHeight={mapState.height}
            />
          ) : null}
          {this.props.primary ? (
            <AttributionLogos
              logos={attributionLogos}
              activeSidePanel={Boolean(activeSidePanel)}
              sidePanelWidth={sidePanelWidth}
            />
          ) : null}
          {!isExport && getApplicationConfig().enableMapScale ? (
            <StyledMapScaleContainer
              $left={
                primary && activeSidePanel && !this.props.readOnly
                  ? (sidePanelWidth || 0) + (theme?.sidePanel?.margin?.left ?? 9)
                  : theme?.sidePanel?.margin?.left ?? 9
              }
              $bottomOffset={primary && attributionLogos.length > 0 ? 24 : 0}
            >
              <MapScale mapState={mapState} mapIndex={index ?? 0} />
            </StyledMapScaleContainer>
          ) : null}
        </LegendHighlightContext.Provider>
      );
    }

    render() {
      const {visState, mapStyle} = this.props;
      const mapContent = this._renderMap();
      if (!mapContent) {
        // mapContent can be null if onDeckRender returns null
        // in this case we don't want to render the map
        return null;
      }

      const currentStyle = mapStyle.mapStyles?.[mapStyle.styleType];
      const baseMapLibraryName = getBaseMapLibrary(currentStyle);
      const applicationConfig = getApplicationConfig();
      const baseMapLibraryConfig = applicationConfig.baseMapLibraryConfig[baseMapLibraryName];
      const {enableMapContextMenu} = applicationConfig;

      const {mapState} = this.props;
      const globe = this._renderGlobe;
      let containerStyle = this.styleSelector(
        globe === mapState.globe ? this.props : {...this.props, mapState: {...mapState, globe}}
      );
      if (!this.props.transparentBackground && globe?.enabled && globe.config.stars) {
        const camera = this.context?.getInternalViewState(this.props.index) || this.props.mapState;
        containerStyle = {
          ...containerStyle,
          ...getStarsBackgroundStyle(camera, this.props.mapState.width, this.props.mapState.height)
        };
      }

      return (
        <StyledMap
          ref={this._ref}
          style={containerStyle}
          onPointerDownCapture={enableMapContextMenu ? this._onMapPointerDownCapture : undefined}
          onContextMenu={enableMapContextMenu ? this._onMapContextMenu : undefined}
          $mixBlendMode={visState.overlayBlending}
          $mapLibCssClass={baseMapLibraryConfig.mapLibCssClass}
        >
          {mapContent}
          {enableMapContextMenu &&
          this.state.coordinateMenu &&
          !this.props.isExport &&
          !isFeatureActionPanelOpen(visState.editor, this.props.index) &&
          !coordinateMenuHiddenByTooltip(
            Boolean(visState.interactionConfig.tooltip?.enabled),
            visState.hoverInfo?.layer?.id
          ) ? (
            <MapCoordinateMenu
              key={this.state.coordinateMenu.text}
              x={this.state.coordinateMenu.x}
              y={this.state.coordinateMenu.y}
              text={this.state.coordinateMenu.text}
              {...this._annotationMenuItems()}
              onAddAnnotation={this._onAddAnnotation}
              onMeasureDistance={this._onMeasureDistance}
              onToggleAnnotations={this._onToggleAnnotations}
              onLookupLocation={this._isLocationInfoEnabled() ? this._onLookupLocation : undefined}
              onClose={this._closeCoordinateMenu}
            />
          ) : null}
        </StyledMap>
      );
    }
  }

  return withTheme(MapContainer);
}
