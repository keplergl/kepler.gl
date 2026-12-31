// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, RefObject, forwardRef, ForwardedRef} from 'react';
import DeckGL from '@deck.gl/react';
import ReactMapGL, {type MapRef, useControl} from 'react-map-gl/maplibre';
// @ts-ignore module resolution mismatch with moduleResolution:"node"
import {MapboxOverlay} from '@deck.gl/mapbox';
import type {Deck, DeckProps, MapViewState} from '@deck.gl/core';
import isEqual from 'es-toolkit/compat/isEqual';
import styled from 'styled-components';

import {DeckAdapter} from '@hubble.gl/core';
import type {GlobeAttribution} from '@kepler.gl/deckgl-layers';
import {getAnnotationReadoutValues} from '../annotations/annotation-readout';
import {ExportAttribution} from '../map/export-attribution';
import {VideoAnnotationOverlay} from './video-annotation-overlay';
import {
  compositeDualViewFrame,
  compositeSwipeFrame,
  getSwipePercentageAtTime,
  SwipeEasing
} from './swipe-composite-utils';
import {
  EXPORT_DECK_DEVICE_PROPS,
  EXPORT_OVERLAY_DEVICE_PROPS,
  getGlobeExportLayers,
  getFlatExportLayers
} from './hubble-utils';

function setRef<T>(ref: React.Ref<T> | React.MutableRefObject<T>, value: T) {
  if (typeof ref === 'function') {
    ref(value);
  } else if (ref) {
    (ref as React.MutableRefObject<T>).current = value;
  }
}

const DeckGLOverlay = forwardRef<Deck, any>((props: any, ref: ForwardedRef<Deck>) => {
  const overlay = useControl<MapboxOverlay>(() => new MapboxOverlay({...props, interleaved: true}));
  overlay.setProps(props);
  setRef(ref, (overlay as any)._deck);
  return null;
});
DeckGLOverlay.displayName = 'DeckGLOverlay';

const PreviewContainer = styled.div<{$width: number; $height: number}>`
  width: ${props => props.$width}px;
  height: ${props => props.$height}px;
  position: relative;
`;

const VisibleCanvas = styled.canvas<{$width: number; $height: number}>`
  width: ${props => props.$width}px;
  height: ${props => props.$height}px;
  display: block;
  position: relative;
  z-index: 1;
`;

const MapLayer = styled.div<{$width: number; $height: number}>`
  width: ${props => props.$width}px;
  height: ${props => props.$height}px;
  position: absolute;
  top: 0;
  left: 0;
  opacity: 0;
  pointer-events: none;
  z-index: 0;
`;

export type SwipeExportVideoPreviewProps = {
  mapData: any;
  resolution: [number, number];
  exportVideoWidth: number;
  disableBaseMap: boolean;
  deckProps?: DeckProps;
  viewState: MapViewState;
  rightViewState?: MapViewState;
  isDualView?: boolean;
  adapter: DeckAdapter;
  mapboxLayerBeforeId?: string;
  rendering: boolean;
  saving: boolean;
  setViewState: (viewState: MapViewState) => void;
  durationMs: number;
  mapProps?: Record<string, any>;
  swipeStartPct: number;
  swipeEndPct: number;
  swipeEasing: SwipeEasing;
  currentTimeMs: number;
  /** Sequence number for the frame requested by the recording loop. */
  captureFrame?: number;
  animationTimeMs?: number;
  backgroundColor?: string;
  /** Basemap credits, laid out for `outputSize` and scaled down to the preview. */
  attributions?: GlobeAttribution[];
  /** Encoded frame size. `resolution` drops to the preview size during playback. */
  outputSize?: [number, number];
};

/**
 * A two-canvas video export preview for side-by-side and swipe layouts.
 */
export class SwipeExportVideoPreview extends Component<SwipeExportVideoPreviewProps> {
  leftMapRef: RefObject<MapRef | null> = React.createRef<MapRef | null>();
  rightMapRef: RefObject<MapRef | null> = React.createRef<MapRef | null>();
  leftDeckRef: RefObject<Deck | null> = React.createRef<Deck | null>();
  rightDeckRef: RefObject<Deck | null> = React.createRef<Deck | null>();
  compositeCanvasRef: RefObject<HTMLCanvasElement | null> =
    React.createRef<HTMLCanvasElement | null>();
  private renderedPanes: Partial<Record<'left' | 'right', number>> = {};

  constructor(props: SwipeExportVideoPreviewProps) {
    super(props);

    this._resizeVideo();
  }

  componentDidUpdate(prevProps: SwipeExportVideoPreviewProps) {
    if (
      !isEqual(prevProps.resolution, this.props.resolution) ||
      (this.props.isDualView && prevProps.exportVideoWidth !== this.props.exportVideoWidth)
    ) {
      this._resizeVideo();
    }

    if (
      this.props.captureFrame === undefined &&
      (prevProps.currentTimeMs !== this.props.currentTimeMs ||
        prevProps.swipeStartPct !== this.props.swipeStartPct ||
        prevProps.swipeEndPct !== this.props.swipeEndPct ||
        prevProps.swipeEasing !== this.props.swipeEasing)
    ) {
      this._compositeFrame();
    }
  }

  redrawCaptureFrame() {
    // Request a draw even when a pane's camera and layers are stationary.
    if (this.props.disableBaseMap) {
      this.leftDeckRef.current?.redraw('Dual View capture frame');
      this.rightDeckRef.current?.redraw('Dual View capture frame');
    } else {
      this.leftMapRef.current?.getMap().triggerRepaint();
      this.rightMapRef.current?.getMap().triggerRepaint();
    }
  }

  _resizeVideo() {
    const {isDualView, disableBaseMap} = this.props;
    const ratio = this._getPixelRatio();
    if (isDualView) {
      if (!disableBaseMap) {
        this.leftMapRef.current?.getMap().setPixelRatio(ratio);
        this.rightMapRef.current?.getMap().setPixelRatio(ratio);
      }
    } else {
      this._setDevicePixelRatio(ratio);
    }
  }

  _getPixelRatio() {
    return this.props.resolution[0] / this.props.exportVideoWidth;
  }

  _setDevicePixelRatio(devicePixelRatio: number) {
    // @ts-ignore
    window.devicePixelRatio = devicePixelRatio;
  }

  _getContainer() {
    const {exportVideoWidth, resolution} = this.props;
    const aspectRatio = resolution[0] / resolution[1];
    return {height: exportVideoWidth / aspectRatio, width: exportVideoWidth};
  }

  _getCurrentSwipePercentage(): number {
    const {currentTimeMs, durationMs, swipeStartPct, swipeEndPct, swipeEasing} = this.props;
    return getSwipePercentageAtTime(
      currentTimeMs,
      durationMs,
      swipeStartPct,
      swipeEndPct,
      swipeEasing
    );
  }

  _getLeftCanvas(): HTMLCanvasElement | null {
    if (this.leftMapRef.current) {
      return this.leftMapRef.current.getMap().getCanvas();
    }
    // Fallback: DeckGL canvas (no basemap mode)
    if (this.leftDeckRef.current) {
      return (this.leftDeckRef.current as any).getCanvas?.() || null;
    }
    return null;
  }

  _getRightCanvas(): HTMLCanvasElement | null {
    if (this.rightMapRef.current) {
      return this.rightMapRef.current.getMap().getCanvas();
    }
    if (this.rightDeckRef.current) {
      return (this.rightDeckRef.current as any).getCanvas?.() || null;
    }
    return null;
  }

  _compositeFrame() {
    const leftCanvas = this._getLeftCanvas();
    const rightCanvas = this._getRightCanvas();
    const outputCanvas = this.compositeCanvasRef.current;

    if (!leftCanvas || !rightCanvas || !outputCanvas) return;

    const globe = this.props.mapData?.mapState?.globe;
    const showStars = Boolean(globe?.enabled && globe?.config?.stars);
    if (this.props.isDualView) {
      compositeDualViewFrame(
        leftCanvas,
        rightCanvas,
        outputCanvas,
        this.props.backgroundColor,
        showStars ? [this._getViewState(0), this._getViewState(1)] : undefined
      );
      return;
    }

    compositeSwipeFrame(
      leftCanvas,
      rightCanvas,
      outputCanvas,
      this._getCurrentSwipePercentage(),
      true,
      this.props.backgroundColor,
      showStars,
      this.props.viewState
    );
  }

  /**
   * Called by the parent container's adapter after each render.
   * We need both maps to be loaded before compositing and capturing.
   */
  onAfterRender = (proceedToNextFrame: () => void, frame = this.props.captureFrame ?? 0) => {
    if (
      this.props.isDualView &&
      (frame !== (this.props.captureFrame ?? 0) || !this.bothPanesRendered(frame))
    ) {
      return;
    }
    const leftLoaded = this._areLayersLoaded('left');
    const rightLoaded = this._areLayersLoaded('right');
    const leftTilesReady =
      this.props.disableBaseMap ||
      !this.leftMapRef.current ||
      this.leftMapRef.current.getMap().areTilesLoaded();
    const rightTilesReady =
      this.props.disableBaseMap ||
      !this.rightMapRef.current ||
      this.rightMapRef.current.getMap().areTilesLoaded();

    if (leftLoaded && rightLoaded && leftTilesReady && rightTilesReady) {
      this._compositeFrame();
      proceedToNextFrame();
    }
  };

  _areLayersLoaded(side: 'left' | 'right'): boolean {
    const deckRef = side === 'left' ? this.leftDeckRef : this.rightDeckRef;
    if (!deckRef.current) return false;
    const layers = (deckRef.current.props.layers || []) as any[];
    return layers
      .flat(Infinity)
      .every((layer: any) => !layer || layer.props?.visible === false || layer.isLoaded);
  }

  /**
   * Get the composited canvas element for video capture.
   */
  getCompositeCanvas(): HTMLCanvasElement | null {
    return this.compositeCanvasRef.current;
  }

  _getViewState(mapIndex: number) {
    return (mapIndex === 1 && this.props.rightViewState) || this.props.viewState;
  }

  _createLayers(mapIndex: number, beforeId?: string) {
    const {deckProps, mapData, disableBaseMap, mapProps, animationTimeMs} = this.props;
    const viewState = this._getViewState(mapIndex);

    // Globe swipe: build a fresh set of globe layers per side. Each side is a
    // separate Deck, so it needs its OWN Layer instances (deck.gl Layer objects
    // are stateful and bound to one Deck — sharing them makes the second Deck
    // assert while initializing them). Building per `mapIndex` also respects the
    // split-map layer visibility on each half of the swipe.
    if (disableBaseMap && mapData?.mapState?.globe?.enabled) {
      return getGlobeExportLayers(mapData, {
        mapIndex,
        mapboxApiAccessToken: mapProps?.mapboxApiAccessToken,
        mapboxApiUrl: mapProps?.mapboxApiUrl,
        viewState,
        animationTimeMs,
        onLayerError: deckProps?.onError ?? undefined
      });
    }

    if (deckProps && deckProps.layers) {
      // Non-globe path with explicit layers: clone per side with a unique id so
      // the two Deck instances don't share the same stateful Layer objects.
      return deckProps.layers.map((layer: any) =>
        layer && typeof layer.clone === 'function'
          ? layer.clone({id: `${layer.id}-swipe-${mapIndex}`})
          : layer
      );
    }
    return getFlatExportLayers(mapData, {
      viewState,
      mapIndex,
      beforeId,
      animationTimeMs,
      onLayerError: deckProps?.onError ?? undefined
    });
  }

  private bothPanesRendered(frame: number) {
    return this.renderedPanes.left === frame && this.renderedPanes.right === frame;
  }

  _onPaneRender(side: 'left' | 'right', frame = 0) {
    const {isDualView, disableBaseMap} = this.props;
    if (isDualView && frame !== (this.props.captureFrame ?? 0)) return;
    this.renderedPanes[side] = frame;
    if ((!isDualView && disableBaseMap) || this.bothPanesRendered(frame)) {
      this._compositeFrame();
    }
  }

  _renderMapCanvas(side: 'left' | 'right', mapIndex: number) {
    const {
      isDualView,
      captureFrame,
      adapter,
      deckProps,
      mapProps,
      disableBaseMap,
      mapboxLayerBeforeId
    } = this.props;
    const viewState = this._getViewState(mapIndex);
    const container = this._getContainer();
    const width = isDualView ? container.width / 2 : container.width;
    const {height} = container;
    const keplerLayers = this._createLayers(mapIndex, mapboxLayerBeforeId);
    const mapRef = side === 'left' ? this.leftMapRef : this.rightMapRef;
    const deckRef = side === 'left' ? this.leftDeckRef : this.rightDeckRef;
    const deck = deckRef.current;
    const extraProps = {
      ...deckProps,
      layers: keplerLayers,
      // Match the live split map: effects belong to the first view. Sharing
      // effects across Deck instances lets the right map replace the left
      // map's GPU resources, causing its layers to disappear from the export.
      effects: mapIndex === 0 ? deckProps?.effects ?? [] : []
    };

    if (disableBaseMap) {
      const adapterProps = adapter.getProps({
        deck: deck as any,
        extraProps
      }) as any;
      const adapterOnAfterRender = adapterProps.onAfterRender;
      return (
        <MapLayer $width={width} $height={height}>
          <DeckGL
            ref={ref => setRef(deckRef, ref?.deck as any)}
            deviceProps={EXPORT_DECK_DEVICE_PROPS}
            {...adapterProps}
            viewState={viewState}
            onViewStateChange={({viewState: vs}: any) => {
              if (!isDualView || mapIndex === 0) this.props.setViewState(vs);
            }}
            onAfterRender={(params: any) => {
              if (isDualView) this._onPaneRender(side, captureFrame);
              if (typeof adapterOnAfterRender === 'function') {
                adapterOnAfterRender(params);
              }
              if (!isDualView) this._onPaneRender(side);
            }}
            width={width}
            height={height}
            // By default the buffer follows the screen's pixel density, not the
            // overridden window.devicePixelRatio, so exports would be upscaled.
            useDevicePixels={this._getPixelRatio()}
          />
        </MapLayer>
      );
    }

    const {mapStyle: mapStyleFromProps, mapLib, transformRequest} = (mapProps || {}) as any;

    return (
      <MapLayer $width={width} $height={height}>
        <ReactMapGL
          ref={mapRef}
          style={{width, height}}
          antialias
          mapLib={mapLib}
          // The native control inserts the style's attribution as raw HTML.
          attributionControl={false}
          transformRequest={transformRequest}
          preserveDrawingBuffer
          {...viewState}
          {...(isDualView ? {pixelRatio: this._getPixelRatio()} : {})}
          mapStyle={mapStyleFromProps}
          onLoad={
            isDualView
              ? undefined
              : () => mapRef.current?.getMap().on('render', () => this._onPaneRender(side))
          }
          onRender={event => {
            if (isDualView) this._onPaneRender(side, captureFrame);
            mapProps?.onRender?.(event);
          }}
          onError={mapProps?.onError}
        >
          <DeckGLOverlay
            ref={deckRef}
            deviceProps={EXPORT_OVERLAY_DEVICE_PROPS}
            {...adapter.getProps({
              deck: deck as any,
              extraProps
            })}
          />
        </ReactMapGL>
      </MapLayer>
    );
  }

  render() {
    const {resolution, isDualView, mapData, viewState, outputSize = resolution} = this.props;
    const {width, height} = this._getContainer();

    return (
      <PreviewContainer $width={width} $height={height}>
        {/* Hidden map canvases for left (mapIndex=0) and right (mapIndex=1) */}
        {this._renderMapCanvas('left', 0)}
        {this._renderMapCanvas('right', 1)}

        {/* Visible composited output */}
        <VisibleCanvas
          ref={this.compositeCanvasRef}
          width={resolution[0]}
          height={resolution[1]}
          $width={width}
          $height={height}
        />
        <ExportAttribution
          attributions={this.props.attributions ?? []}
          outputWidth={outputSize[0]}
          outputHeight={outputSize[1]}
          displayWidth={width}
        />
        <VideoAnnotationOverlay
          frame={{
            annotations: this.props.mapData.visState?.annotations || [],
            readoutValues: getAnnotationReadoutValues(
              this.props.mapData.visState?.annotations || [],
              this.props.mapData.visState,
              this.props.animationTimeMs
            ),
            interactionConfig: this.props.mapData.visState?.interactionConfig,
            mapState: {...mapData.mapState, ...viewState},
            animationTimeMs: this.props.animationTimeMs,
            width,
            height,
            ...(isDualView
              ? {rightMapState: {...mapData.mapState, ...this._getViewState(1)}}
              : {swipePercentage: this._getCurrentSwipePercentage()})
          }}
        />
      </PreviewContainer>
    );
  }
}
