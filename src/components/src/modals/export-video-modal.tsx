// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getDataTimeSettings, getDataTimeTracks} from '../animation/data-time';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {DeckProps} from '@deck.gl/core';
import type {FramePreviewCallbacks} from './render-preview-frame';
import styled, {ThemeProvider, useTheme} from 'styled-components';

import {
  DEFAULT_MAPBOX_API_URL,
  LIGHT_AND_SHADOW_EFFECT,
  LIGHT_AND_SHADOW_EFFECT_TIME_MODES,
  NO_MAP_ID,
  EMPTY_MAPBOX_STYLE,
  MapSplitMode
} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {Viewport, ExportVideo, Effect} from '@kepler.gl/types';
import {
  onViewPortChange,
  computeDeckEffects,
  patchDeckRendererForPostProcessing
} from '@kepler.gl/utils';
import {DeckShadowCompositingEffect} from '@kepler.gl/effects';
import {MapStyle} from '@kepler.gl/reducers';
import {UIStateActions, VisStateActions} from '@kepler.gl/actions';

import {StyledModalContent, InputLight} from '../common/styled-components';
import {Button, Icons} from '../common';
import ItemSelector from '../common/item-selector/item-selector';
import Slider from '../common/slider/slider';
import LoadingSpinner from '../common/loading-spinner';

import {
  getStaticMapProps,
  getBeforeLayerId,
  getHubbleDeckGlProps,
  getTimeRangeFilterKeyframes,
  getAnimatableFilters,
  getResolutionSetting,
  RESOLUTIONS,
  getVideoExportContainer,
  isDualViewMode,
  scaleToVideoExport,
  scaleZoomOpacityForVideoExport
} from './hubble-utils';
import type {CustomGlobeBasemap} from '../map/globe-basemap';
import type {MapContainerProps} from '../map-container';
import {useEffectAnimation} from './effect-animation';
import {getCameraTourDuration} from '@kepler.gl/utils';
import {
  CAMERA_TOUR_PRESET,
  getAnimationExportDuration,
  withCameraTourExport
} from './camera-tour-export';
import {useVideoPreviewCredits} from './video-preview-credits';
import {getNativeWebMConfig, NATIVE_WEBM_FORMAT} from './video-export-formats';
import {renderNativeVideo, type ProgrammaticVideoExport} from './programmatic-video-export';

type SwipeContainerType = React.ComponentType<any>;

type HubbleModule = {
  ExportVideoPanelContainer: React.ComponentType<any>;
  KeplerUIContext: React.Context<any>;
};

let _hubbleModule: HubbleModule | null = null;
let _hubblePromise: Promise<HubbleModule> | null = null;
let _swipeContainer: SwipeContainerType | null = null;
let _globeContainer: SwipeContainerType | null = null;

function loadHubble(): Promise<HubbleModule> {
  if (_hubbleModule) return Promise.resolve(_hubbleModule);
  if (_hubblePromise) return _hubblePromise;
  _hubblePromise = import('@hubble.gl/react').then(
    async mod => {
      _hubbleModule = {
        ...mod,
        ExportVideoPanelContainer: withCameraTourExport(mod.ExportVideoPanelContainer)
      } as unknown as HubbleModule;
      try {
        const swipeMod = await import('./swipe-export-video-container');
        _swipeContainer = swipeMod.SwipeExportVideoPanelContainer;
      } catch (_err) {
        // swipe export unavailable; regular export still works
      }
      try {
        const globeMod = await import('./globe-export-video-container');
        _globeContainer = globeMod.GlobeExportVideoPanelContainer;
      } catch (_err) {
        // globe export container unavailable; falls back to hubble's container
      }
      return _hubbleModule;
    },
    err => {
      _hubblePromise = null;
      throw err;
    }
  );
  return _hubblePromise;
}

const DEFAULT_FILENAME = 'kepler.gl';

function ExportVideoModalTabsFactory() {
  const ModalTabs: React.FC<{
    currentMethod: string;
    toggleMethod: (method: {id: string; label: string}) => void;
    loadingMethods: Array<{id: string; label: string}>;
  }> = ({currentMethod, toggleMethod, loadingMethods}) => (
    <StyledModalTab>
      {loadingMethods.map(method => (
        <StyledTabItem
          key={method.id}
          className={currentMethod === method.id ? 'active' : ''}
          onClick={() => toggleMethod(method)}
        >
          <FormattedMessage id={method.label} />
        </StyledTabItem>
      ))}
    </StyledModalTab>
  );

  return ModalTabs;
}

const StyledModalTab = styled.div`
  display: flex;
  border-bottom: 1px solid ${props => props.theme.borderColorLT};
  margin-bottom: 24px;
`;

const StyledTabItem = styled.div`
  padding: 8px 16px;
  cursor: pointer;
  font-size: 14px;
  color: ${props => props.theme.subtextColorLT};
  border-bottom: 2px solid transparent;

  &.active {
    color: ${props => props.theme.textColorLT};
    border-bottom: 2px solid ${props => props.theme.textColorLT};
    font-weight: 500;
  }

  &:hover {
    color: ${props => props.theme.textColorLT};
  }
`;

const LightItemSelector: React.FC<any> = props => <ItemSelector {...props} inputTheme="light" />;

const SLIDER_LIGHT_OVERRIDES = {
  sliderBarColor: '#A0A7B4',
  sliderBarBgd: '#D3D8E0',
  sliderBarHoverColor: '#939BA8',
  sliderHandleColor: '#F7F7F7',
  sliderHandleHoverColor: '#F7F7F7',
  sliderInactiveBorderColor: '#F7F7F7',
  sliderHandleTextColor: '#F7F7F7',
  sliderHandleShadow: '0 2px 4px 0 rgba(0,0,0,0.20)'
};

const LightSlider: React.FC<any> = props => {
  const theme = useTheme();
  const lightTheme = useMemo(() => ({...theme, ...SLIDER_LIGHT_OVERRIDES}), [theme]);
  return (
    <ThemeProvider theme={lightTheme}>
      <Slider {...props} />
    </ThemeProvider>
  );
};

const KEPLER_UI: {[key: string]: any} = {
  Button,
  Icons,
  Input: InputLight,
  ItemSelector: LightItemSelector,
  Slider: LightSlider,
  LoadingSpinner,
  ModalTabsFactory: ExportVideoModalTabsFactory
};

const StyledExportVideoModalContent = styled(StyledModalContent)`
  display: flex;
  flex-direction: column;
  grid-row-gap: 32px;
  overflow-x: hidden;
  overflow-y: auto;
  .export-video-panel {
    max-width: 100%;
    box-sizing: border-box;
  }
  .export-video-panel__body {
    grid-column-gap: 24px;
  }
  .data-ex-icons-play > path:last-child,
  .data-ex-icons-stop > path:last-child {
    fill: rgba(255, 255, 255, 0) !important;
    stroke: ${props => props.theme.primaryBtnActBgd};
    stroke-width: 3px;
  }
  .data-ex-icons-play > path:last-child:hover,
  .data-ex-icons-stop > path:last-child:hover {
    fill: ${props => props.theme.primaryBtnActBgd} !important;
  }
  #deck-canvas::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 20px;
    height: 20px;
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 1;
    background: linear-gradient(to right, rgba(255, 255, 255, 0.8), rgba(255, 255, 255, 0.8))
        no-repeat center / 1px 100%,
      linear-gradient(to bottom, rgba(255, 255, 255, 0.8), rgba(255, 255, 255, 0.8)) no-repeat
        center / 100% 1px;
    filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.6));
  }
`;

export type VideoConfiguration = {
  mediaType?: string;
  cameraPreset?: string;
  fileName?: string;
  resolution?: string;
  durationMs?: number;
  swipeStartPct?: number;
  swipeEndPct?: number;
  swipeEasing?: 'linear' | 'ease-in-out';
};

export interface ExportVideoModalProps {
  programmaticExport?: ProgrammaticVideoExport;
  mapboxApiAccessToken: string;
  mapboxApiUrl?: string;
  mapState: any;
  mapStyle: MapStyle;
  customGlobeBasemap?: CustomGlobeBasemap;
  transformRequest?: MapContainerProps['transformRequest'];
  visState: any;
  exportVideo: ExportVideo;
  cameraAnimationEnabled?: boolean;
  containerW: number;
  visStateActions: typeof VisStateActions;
  uiStateActions: typeof UIStateActions;
  onClose: () => void;
  /** Internal headless capture using the same native preview as video export. */
  framePreview?: FramePreviewCallbacks;
}

const HUBBLE_PANEL_OVERHEAD = 2 * 32 + 24 + 280;
const EXPORT_VIDEO_MODAL_MAX_WIDTH = 1080;
const MODAL_HORIZONTAL_PADDING = 144;

const ExportVideoModalFactory = () => {
  const ExportVideoModal: React.FC<ExportVideoModalProps> = ({
    programmaticExport,
    mapboxApiAccessToken,
    mapboxApiUrl = DEFAULT_MAPBOX_API_URL,
    mapState,
    mapStyle,
    customGlobeBasemap,
    transformRequest,
    visState: savedVisState,
    exportVideo,
    cameraAnimationEnabled = true,
    containerW,
    visStateActions,
    uiStateActions,
    onClose,
    framePreview
  }) => {
    const visState = useMemo(
      () => (cameraAnimationEnabled ? savedVisState : {...savedVisState, cameraTour: undefined}),
      [savedVisState, cameraAnimationEnabled]
    );
    const [hubble, setHubble] = useState<HubbleModule | null>(_hubbleModule);
    const shadowCompositingRef = useRef<InstanceType<typeof DeckShadowCompositingEffect> | null>(
      null
    );

    useEffect(() => {
      patchDeckRendererForPostProcessing();
    }, []);

    const [hubbleError, setHubbleError] = useState<string | null>(null);

    useEffect(() => {
      if (!hubble && !hubbleError) {
        loadHubble()
          .then(setHubble)
          .catch(err => {
            setHubbleError(err?.message || 'Failed to load video export module');
            framePreview?.onError(err);
          });
      }
    }, [hubble, hubbleError, framePreview]);

    useEffect(() => {
      return () => {
        if (shadowCompositingRef.current) {
          shadowCompositingRef.current.cleanup();
          shadowCompositingRef.current = null;
        }
      };
    }, []);

    const exportVideoWidth = useMemo(() => {
      const modalInnerW =
        Math.min(EXPORT_VIDEO_MODAL_MAX_WIDTH, containerW * 0.7, containerW) -
        MODAL_HORIZONTAL_PADDING;
      const width = Math.max(320, Math.min(540, modalInnerW - HUBBLE_PANEL_OVERHEAD));
      return framePreview ? Math.min(framePreview.width, width) : width;
    }, [containerW, framePreview]);

    const cameraTourDurationMs = getCameraTourDuration(visState.cameraTour);
    const hasCameraTour = cameraTourDurationMs > 0;
    const animationDurationMs = getAnimationExportDuration(visState);
    const [videoConfiguration, setVideoConfiguration] = useState<VideoConfiguration>(() => ({
      ...exportVideo,
      mediaType: exportVideo.mediaType || NATIVE_WEBM_FORMAT.value,
      ...(!programmaticExport && hasCameraTour
        ? {cameraPreset: CAMERA_TOUR_PRESET}
        : !cameraAnimationEnabled && exportVideo.cameraPreset === CAMERA_TOUR_PRESET
        ? {cameraPreset: 'None'}
        : {}),
      ...(!programmaticExport && animationDurationMs > 0 ? {durationMs: animationDurationMs} : {}),
      ...(framePreview
        ? {mediaType: 'png', resolution: `${framePreview.width}x${framePreview.height}`}
        : {})
    }));

    const [defaultFormatReady, setDefaultFormatReady] = useState(
      () => videoConfiguration.mediaType !== NATIVE_WEBM_FORMAT.value
    );
    useEffect(() => {
      if (defaultFormatReady) return;
      let canceled = false;
      const {width, height} = getResolutionSetting(videoConfiguration.resolution || '1280x720');
      getNativeWebMConfig(width, height)
        .then(supported => {
          if (canceled) return;
          if (!supported) setVideoConfiguration(previous => ({...previous, mediaType: 'webm'}));
          setDefaultFormatReady(true);
        })
        .catch(() => {
          if (canceled) return;
          setVideoConfiguration(previous => ({...previous, mediaType: 'webm'}));
          setDefaultFormatReady(true);
        });
      return () => {
        canceled = true;
      };
    }, [defaultFormatReady, videoConfiguration.resolution]);

    const isDualView = isDualViewMode(mapState);
    const isSwipeMode = mapState.mapSplitMode === MapSplitMode.SWIPE_COMPARE && mapState.isSplit;
    const usesSplitRenderer = isDualView || isSwipeMode;
    const splitViewports =
      isDualView && !mapState.isViewportSynced && mapState.splitMapViewports?.length > 1
        ? mapState.splitMapViewports
        : null;
    const sourceZoom = splitViewports?.[0].zoom ?? mapState.zoom;

    const keplerState = useMemo(() => {
      // Hubble (and our globe/swipe containers) run scaleToVideoExport on
      // mapData.mapState. Apply it here first so the preview camera already
      // matches the main map; a second pass with matching width/height is a no-op
      // for our scaler. Hubble's built-in scaler still uses fitBounds, so 3D
      // mercator is corrected after mount below.
      const container = getVideoExportContainer(
        exportVideoWidth,
        videoConfiguration.resolution || ''
      );
      const paneSize = {...container, width: isDualView ? container.width / 2 : container.width};
      const scaleCamera = (viewport?: Viewport) => {
        const source = {...mapState, ...viewport};
        const camera = scaleToVideoExport(source, paneSize);
        // Keep zoom-scaled radii and elevations proportional to the live map.
        return {...camera, zoomOffset: (source.zoomOffset || 0) + camera.zoom - source.zoom};
      };
      const camera = scaleCamera(splitViewports?.[0]);
      const exportMapState = {
        ...mapState,
        ...camera,
        ...(splitViewports ? {splitMapViewports: [camera, scaleCamera(splitViewports[1])]} : {})
      };
      const interactionConfig = scaleZoomOpacityForVideoExport(
        visState.interactionConfig,
        camera.zoom - sourceZoom
      );
      const exportVisState = visState.cameraTour
        ? {
            ...visState,
            cameraTour: {
              ...visState.cameraTour,
              stops: visState.cameraTour.stops.map(stop => ({
                ...stop,
                camera: {
                  ...stop.camera,
                  zoom: scaleCamera({...splitViewports?.[0], ...stop.camera}).zoom
                }
              }))
            }
          }
        : visState;
      const exportVisStateWithFades =
        interactionConfig === visState.interactionConfig
          ? exportVisState
          : {...exportVisState, interactionConfig};

      if (mapStyle?.styleType === NO_MAP_ID) {
        const noMapEntry = mapStyle.mapStyles?.[NO_MAP_ID];
        if (noMapEntry && !noMapEntry.url) {
          const bg = mapStyle.backgroundColor;
          const bgStyle = {
            ...EMPTY_MAPBOX_STYLE,
            layers: bg
              ? [
                  {
                    id: 'background',
                    type: 'background',
                    paint: {
                      'background-color': `rgb(${bg[0]},${bg[1]},${bg[2]})`
                    }
                  }
                ]
              : []
          };
          const emptyStyleUrl = `data:application/json,${encodeURIComponent(
            JSON.stringify(bgStyle)
          )}`;
          return {
            visState: exportVisStateWithFades,
            mapState: exportMapState,
            customGlobeBasemap,
            mapStyle: {
              ...mapStyle,
              mapStyles: {
                ...mapStyle.mapStyles,
                [NO_MAP_ID]: {...noMapEntry, url: emptyStyleUrl}
              }
            }
          };
        }
      }
      return {
        visState: exportVisStateWithFades,
        mapState: exportMapState,
        mapStyle,
        customGlobeBasemap
      };
    }, [
      visState,
      mapState,
      mapStyle,
      customGlobeBasemap,
      exportVideoWidth,
      videoConfiguration.resolution,
      isDualView,
      splitViewports,
      sourceZoom
    ]);

    const onUpdateMap = useCallback(
      (viewPort: Viewport) => {
        uiStateActions.setExportVideoSetting(viewPort as any);
      },
      [uiStateActions]
    );

    const hubbleDeckGlProps = useMemo(
      () => getHubbleDeckGlProps(keplerState, mapboxApiAccessToken, mapboxApiUrl),
      [keplerState, mapboxApiAccessToken, mapboxApiUrl]
    );

    const [videoEffects] = useState<Effect[]>(() =>
      (visState.effects || []).map((effect: Effect) => effect.clone())
    );

    const onUpdateVideoConfiguration = useCallback(
      (values: VideoConfiguration) => {
        setVideoConfiguration(prev => ({...prev, ...values}));
        if (
          values.swipeStartPct !== undefined ||
          values.swipeEndPct !== undefined ||
          values.swipeEasing !== undefined
        ) {
          uiStateActions.setExportVideoSetting(values as any);
        }
      },
      [uiStateActions]
    );

    const hubbleContainerRef = useRef<any>(null);

    useEffect(() => {
      if (hubbleError && programmaticExport) {
        programmaticExport.onError(
          new Error(`Unable to load the video renderer: ${hubbleError}. Reload the app and retry.`)
        );
      }
    }, [hubbleError, programmaticExport]);

    useEffect(() => {
      if (!programmaticExport || !hubble || !defaultFormatReady || !hubbleContainerRef.current)
        return undefined;
      return renderNativeVideo(hubbleContainerRef.current, programmaticExport);
    }, [hubble, defaultFormatReady, programmaticExport]);

    // Numeric range tracks change filter bounds without supplying a playback clock.
    const authoredDataTime = useMemo(
      () => getDataTimeTracks(visState).some(track => track.property.name === 'dataTime'),
      [visState]
    );
    const dataTimeLighting =
      authoredDataTime &&
      visState.effects?.some(
        (effect: Effect) =>
          effect.isEnabled &&
          effect.type === LIGHT_AND_SHADOW_EFFECT.type &&
          effect.parameters.timeMode === LIGHT_AND_SHADOW_EFFECT_TIME_MODES.animation
      );
    const updateAnimatedLighting = useCallback(
      (elapsedMs?: number) => {
        const {tripTime, changedFilters} = getDataTimeSettings(visState, elapsedMs);
        computeDeckEffects({
          visState: {
            ...visState,
            ...(tripTime !== null && {
              animationConfig: {...visState.animationConfig, currentTime: tripTime}
            }),
            ...(changedFilters.size > 0 && {
              filters: visState.filters.map(filter => changedFilters.get(filter.id) ?? filter)
            }),
            effects: videoEffects,
            effectOrder: visState.effectOrder || videoEffects.map(effect => effect.id)
          },
          mapState: {...mapState, ...hubbleContainerRef.current?.state?.viewState},
          isExport: true
        });
      },
      [visState, videoEffects, mapState]
    );
    const animateEffects = useEffectAnimation(
      videoEffects,
      hubbleContainerRef,
      updateAnimatedLighting,
      dataTimeLighting
    );

    const deckEffects = useMemo(() => {
      if (videoEffects.length === 0) return [];
      const effectOrder = visState.effectOrder || videoEffects.map((e: Effect) => e.id);
      const effects = computeDeckEffects({
        visState: {...visState, effects: videoEffects, effectOrder},
        mapState,
        isExport: true
      });

      const hasShadow = effects.some((e: any) => e.shadow === true);
      const hasPostProcess = effects.some((e: any) => typeof e.postRender === 'function');
      if (hasShadow && !hasPostProcess) {
        if (!shadowCompositingRef.current) {
          shadowCompositingRef.current = new DeckShadowCompositingEffect();
        }
        effects.push(shadowCompositingRef.current as any);
      }

      return effects;
    }, [visState, videoEffects, mapState]);

    const onBeforeRender = useCallback<NonNullable<DeckProps['onBeforeRender']>>(
      ({device}) => {
        const canvasContext = device.canvasContext;
        if (canvasContext && !canvasContext.props.autoResize) {
          // MapLibre owns this canvas. A quality change resizes its buffer
          // without changing CSS size, so luma's observer may not fire. Sync
          // the cached size before Deck computes viewports and effect buffers.
          const {width, height} = canvasContext.canvas;
          canvasContext.setDrawingBufferSize(width, height);
        }
        if (!framePreview || framePreview.animationTimeMs !== undefined) animateEffects();
      },
      [animateEffects, framePreview]
    );

    const deckPropsWithEffects = useMemo(
      () => ({
        ...hubbleDeckGlProps,
        _isExport: true,
        effects: deckEffects,
        onBeforeRender,
        ...(programmaticExport
          ? {onError: (error: Error) => programmaticExport.onError(error)}
          : {}),
        ...(framePreview
          ? {
              onAfterRender: () => framePreview.onRender(hubbleContainerRef.current),
              onError: framePreview.onError
            }
          : {})
      }),
      [hubbleDeckGlProps, deckEffects, onBeforeRender, framePreview, programmaticExport]
    );

    const onViewChange = useCallback(
      (viewState: Record<string, any>) =>
        onViewPortChange(viewState as Viewport, onUpdateMap as any),
      [onUpdateMap]
    );

    const {onSourceData, previewCredits} = useVideoPreviewCredits();
    const staticMapProps = useMemo(
      () => ({
        ...getStaticMapProps(
          keplerState,
          onViewChange,
          mapboxApiAccessToken,
          mapboxApiUrl,
          transformRequest
        ),
        onSourceData,
        ...(framePreview
          ? {
              onRender: (event: any) =>
                framePreview.onRender(hubbleContainerRef.current, event.target),
              onError: (event: any) => framePreview.onError(event.error || event)
            }
          : {})
      }),
      [
        keplerState,
        onViewChange,
        mapboxApiAccessToken,
        mapboxApiUrl,
        transformRequest,
        onSourceData,
        framePreview
      ]
    );

    // In globe mode the deck.gl GlobeView renders the planet (and basemap tiles)
    // itself; the flat maplibre base map must be disabled so it doesn't render a
    // 2D Mercator map behind/around the globe.
    const isGlobeEnabled = Boolean(mapState?.globe?.enabled);
    const exportCameraScaleRef = useRef<{
      panel: unknown;
      zoomOffset: number;
      width: number;
      height: number;
    } | null>(null);

    // Hubble's ExportVideoPanelContainer constructor always runs its own
    // scaleToVideoExport (fitBounds of screen corners), which recenters a pitched
    // camera. Correct it after mount, then keep the current and restore cameras
    // aligned with the export fade stops when the preview's scale changes.
    useLayoutEffect(() => {
      const panel = hubbleContainerRef.current;
      if (!panel) return;
      const {longitude, latitude, zoom, pitch, bearing, altitude, minZoom, maxZoom, width, height} =
        keplerState.mapState;
      const zoomOffset = zoom - sourceZoom;
      const previous = exportCameraScaleRef.current;
      exportCameraScaleRef.current = {panel, zoomOffset, width, height};

      if (!previous || previous.panel !== panel) {
        // Swipe and globe already use our scaler in their constructors.
        if (usesSplitRenderer || isGlobeEnabled) return;
        const viewState = {
          longitude,
          latitude,
          zoom,
          pitch,
          bearing,
          altitude,
          minZoom,
          maxZoom,
          width,
          height
        };
        panel.setViewState?.(viewState);
        panel.setState?.({viewState, memo: {viewState}});
      } else if (
        previous.zoomOffset !== zoomOffset ||
        previous.width !== width ||
        previous.height !== height
      ) {
        const zoomDelta = zoomOffset - previous.zoomOffset;
        const rescaleCamera = (camera: Record<string, any>) => ({
          ...camera,
          zoom: camera.zoom + zoomDelta,
          minZoom,
          maxZoom,
          ...(isGlobeEnabled ? {zoomOffset: keplerState.mapState.zoomOffset} : {}),
          width,
          height
        });
        panel.setState(
          (state: {viewState: Record<string, any>; memo?: {viewState: Record<string, any>}}) => ({
            viewState: rescaleCamera(state.viewState),
            ...(state.memo
              ? {memo: {...state.memo, viewState: rescaleCamera(state.memo.viewState)}}
              : {})
          })
        );
      }
    }, [
      hubble,
      defaultFormatReady,
      usesSplitRenderer,
      isGlobeEnabled,
      keplerState.mapState,
      sourceZoom
    ]);

    useLayoutEffect(() => {
      const panel = hubbleContainerRef.current;
      if (!framePreview || !panel) return;
      panel.setState(
        {
          previewing: false,
          currentTimeMs: framePreview.animationTimeMs ?? 0,
          // Previewing normally lowers globe/swipe resolution to CSS size. A
          // still capture keeps their native output buffers at export size.
          rendering: true
        },
        () => framePreview.onReady(panel)
      );
    }, [hubble, defaultFormatReady, framePreview]);

    useEffect(() => {
      // Same freeze as before: hubble.gl writes window.devicePixelRatio to scale
      // the preview, then sets it to 1 during animated preview, which desyncs
      // MapLibre from the Deck overlay. Pin to the *export* scale (not native DPR)
      // so preview stays aligned and recording still uses the selected quality.
      if (usesSplitRenderer || isGlobeEnabled) return undefined;

      const descriptor = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');

      Object.defineProperty(window, 'devicePixelRatio', {
        configurable: true,
        get: () => {
          // Hubble resizes its map in the child's componentDidUpdate, before
          // this effect reruns. Read the live settings so that resize and Deck
          // both use the new ratio, including while preview playback requests 1.
          const panel = hubbleContainerRef.current;
          const {width} = getResolutionSetting(
            panel?.state?.resolution || videoConfiguration.resolution || ''
          );
          const previewWidth = panel?.props?.exportVideoWidth ?? exportVideoWidth;
          return previewWidth ? Math.max(1, width / previewWidth) : 1;
        },
        set: () => {
          // no-op: ignore hubble.gl dropping DPR to 1 during preview
        }
      });

      return () => {
        if (descriptor) {
          Object.defineProperty(window, 'devicePixelRatio', descriptor);
        } else {
          delete (window as {devicePixelRatio?: number}).devicePixelRatio;
        }
      };
    }, [usesSplitRenderer, isGlobeEnabled, videoConfiguration.resolution, exportVideoWidth]);

    const onFilterFrameUpdate = useCallback(
      (filterIdx: number, name: string, value: any) => {
        if (!authoredDataTime) visStateActions.setFilterAnimationTime(filterIdx, name, value);
      },
      [visStateActions, authoredDataTime]
    );

    const onTripFrameUpdate = useCallback(
      (value: any) => {
        if (!authoredDataTime) visStateActions.setLayerAnimationTime(value);
      },
      [visStateActions, authoredDataTime]
    );

    const topLayer = useMemo(
      () => getBeforeLayerId(mapStyle?.topMapStyle, mapStyle?.bottomMapStyle),
      [mapStyle?.topMapStyle, mapStyle?.bottomMapStyle]
    );

    const animatableFilters = useMemo(() => getAnimatableFilters(keplerState), [keplerState]);
    const keplerUI = useMemo(
      () => ({
        ...KEPLER_UI,
        ItemSelector: (props: any) => {
          const resolutionRatio = props.options?.find(option => option?.aspectRatio)?.aspectRatio;
          return (
            <LightItemSelector
              {...props}
              {...(props.options?.some(option => option?.value === 'webm') &&
              videoConfiguration.mediaType === NATIVE_WEBM_FORMAT.value
                ? {selectedItems: NATIVE_WEBM_FORMAT}
                : {})}
              {...(resolutionRatio
                ? {
                    selectedItems: getResolutionSetting(
                      videoConfiguration.resolution || props.selectedItems?.value || '1280x720'
                    )
                  }
                : {})}
              options={
                resolutionRatio
                  ? RESOLUTIONS.filter(option => option.aspectRatio === resolutionRatio)
                  : props.options?.some(option => option?.value === 'webm')
                  ? [...props.options, NATIVE_WEBM_FORMAT]
                  : hasCameraTour && props.options?.includes('Orbit (90º)')
                  ? [...props.options, CAMERA_TOUR_PRESET]
                  : props.options
              }
            />
          );
        },
        Slider: (props: any) => (
          <LightSlider
            {...props}
            maxValue={
              props.maxValue === 10000
                ? Math.max(10000, animationDurationMs, props.value1)
                : props.maxValue
            }
          />
        )
      }),
      [
        hasCameraTour,
        animationDurationMs,
        videoConfiguration.mediaType,
        videoConfiguration.resolution
      ]
    );

    if (!hubble || !defaultFormatReady) {
      return (
        <StyledExportVideoModalContent className="export-video-modal">
          {hubbleError ? (
            <div style={{padding: '20px', textAlign: 'center', color: '#d9534f'}}>
              <p>{hubbleError}</p>
              <Button
                onClick={() => {
                  setHubbleError(null);
                }}
              >
                Retry
              </Button>
            </div>
          ) : (
            <LoadingSpinner />
          )}
        </StyledExportVideoModalContent>
      );
    }

    const {ExportVideoPanelContainer, KeplerUIContext} = hubble;

    const SwipeContainer = _swipeContainer;
    const GlobeContainer = _globeContainer;

    return (
      <KeplerUIContext.Provider value={keplerUI}>
        <StyledExportVideoModalContent className="export-video-modal">
          {usesSplitRenderer && SwipeContainer ? (
            <SwipeContainer
              programmaticExport={programmaticExport}
              ref={hubbleContainerRef}
              framePreview={framePreview}
              initialState={videoConfiguration}
              mapData={keplerState}
              onSettingsChange={onUpdateVideoConfiguration}
              header={false}
              handleClose={onClose}
              exportVideoWidth={exportVideoWidth}
              onFilterFrameUpdate={onFilterFrameUpdate}
              onTripFrameUpdate={onTripFrameUpdate}
              deckProps={deckPropsWithEffects}
              mapProps={staticMapProps}
              disableBaseMap={isGlobeEnabled}
              isDualView={isDualView}
              mapboxLayerBeforeId={topLayer?.id}
              defaultFileName={DEFAULT_FILENAME}
              animatableFilters={animatableFilters}
              getTimeRangeFilterKeyframes={getTimeRangeFilterKeyframes}
              swipeStartPct={exportVideo.swipeStartPct}
              swipeEndPct={exportVideo.swipeEndPct}
              swipeEasing={exportVideo.swipeEasing}
            />
          ) : isGlobeEnabled && GlobeContainer ? (
            // Globe (non-swipe) export uses a dedicated container that drives its
            // own capture loop. hubble's built-in container only advances frames
            // from the mapbox base map's render event, which doesn't fire in
            // globe mode (base map disabled), so its export would hang.
            <GlobeContainer
              programmaticExport={programmaticExport}
              ref={hubbleContainerRef}
              framePreview={framePreview}
              initialState={videoConfiguration}
              mapData={keplerState}
              onSettingsChange={onUpdateVideoConfiguration}
              header={false}
              handleClose={onClose}
              exportVideoWidth={exportVideoWidth}
              onFilterFrameUpdate={onFilterFrameUpdate}
              onTripFrameUpdate={onTripFrameUpdate}
              deckProps={deckPropsWithEffects}
              mapProps={staticMapProps}
              defaultFileName={DEFAULT_FILENAME}
              animatableFilters={animatableFilters}
              getTimeRangeFilterKeyframes={getTimeRangeFilterKeyframes}
            />
          ) : (
            <>
              <ExportVideoPanelContainer
                programmaticExport={programmaticExport}
                ref={hubbleContainerRef}
                framePreview={framePreview}
                initialState={videoConfiguration}
                mapData={keplerState}
                onSettingsChange={onUpdateVideoConfiguration}
                header={false}
                handleClose={onClose}
                exportVideoWidth={exportVideoWidth}
                onFilterFrameUpdate={onFilterFrameUpdate}
                onTripFrameUpdate={onTripFrameUpdate}
                deckProps={deckPropsWithEffects}
                mapProps={staticMapProps}
                disableBaseMap={isGlobeEnabled}
                mapboxLayerBeforeId={topLayer?.id}
                defaultFileName={DEFAULT_FILENAME}
                animatableFilters={animatableFilters}
                getTimeRangeFilterKeyframes={getTimeRangeFilterKeyframes}
              />
              {previewCredits}
            </>
          )}
        </StyledExportVideoModalContent>
      </KeplerUIContext.Provider>
    );
  };

  return ExportVideoModal;
};

export default ExportVideoModalFactory;
