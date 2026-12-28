// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {FramePreviewCallbacks} from './render-preview-frame';
import React, {Component, createRef} from 'react';
import {easeInOut} from 'popmotion';
import download from 'downloadjs';
import styled from 'styled-components';
import {Button} from '../common';
import {StyledModalInputFootnote} from '../common/styled-components';
import {createNativeWebMEncoder} from './native-webm-encoder';
import {
  GIF_SAMPLE_INTERVAL,
  NATIVE_WEBM_FORMAT,
  NATIVE_WEBM_FALLBACK,
  VIDEO_ENCODING_ERROR
} from './video-export-formats';
import {
  DeckAdapter,
  KeplerAnimation,
  WebMEncoder,
  JPEGSequenceEncoder,
  PNGSequenceEncoder,
  GifEncoder,
  FormatConfigs,
  Timecode
} from '@hubble.gl/core';
import type {DeckProps, MapViewState} from '@deck.gl/core';
import {FILTER_VIEW_TYPES} from '@kepler.gl/constants';

import {parseSetCameraType, scaleToVideoExport, getResolutionSetting} from './hubble-utils';
import {getCameraTourDuration} from '@kepler.gl/utils';
import {getAnnotationReadoutValues} from '../annotations/annotation-readout';
import {drawExportAttribution, getVideoExportAttributions} from '../map/export-attribution';
import {createAnnotationVideoEncoder, type VideoAnnotationFrame} from './video-annotation-encoder';
import {
  CAMERA_TOUR_PRESET,
  getCameraTourExportKeyframes,
  getAnimationExportDuration,
  resolveCameraTourExportFrame
} from './camera-tour-export';
import {SwipeExportVideoPreview} from './swipe-export-video-preview';
import SwipeExportSettings from './swipe-export-settings';
import {getSwipePercentageAtTime, SwipeEasing} from './swipe-composite-utils';
import {getGlobeClearColor} from '@kepler.gl/deckgl-layers';
import {
  programmaticTimecode,
  withVideoExportErrors,
  type ProgrammaticVideoExport
} from './programmatic-video-export';

const ENCODERS = {
  gif: GifEncoder,
  webm: WebMEncoder,
  jpeg: JPEGSequenceEncoder,
  png: PNGSequenceEncoder
};
const MAX_PANE_READY_RETRIES = 300;

export type SwipeExportVideoSettings = {
  mediaType?: string;
  cameraPreset?: string;
  fileName?: string;
  resolution?: string;
  durationMs?: number;
  swipeStartPct?: number;
  swipeEndPct?: number;
  swipeEasing?: SwipeEasing;
};

type SwipeExportVideoPanelContainerProps = {
  framePreview?: FramePreviewCallbacks;
  programmaticExport?: ProgrammaticVideoExport;
  initialState?: Partial<SwipeExportVideoPanelContainerState>;
  glContext?: WebGL2RenderingContext;
  exportVideoWidth: number;
  handleClose: () => void;
  mapData: any;
  header: boolean;
  deckProps?: DeckProps;
  mapProps: Record<string, any>;
  disableBaseMap: boolean;
  isDualView?: boolean;
  mapboxLayerBeforeId?: string;
  defaultFileName: string;
  animatableFilters: any;
  onTripFrameUpdate: (value: any) => void;
  onFilterFrameUpdate: (filterIdx: number, name: string, value: any) => void;
  getTimeRangeFilterKeyframes: (args: any) => any;
  onSettingsChange: (settings: SwipeExportVideoSettings) => void;
  swipeStartPct: number;
  swipeEndPct: number;
  swipeEasing: SwipeEasing;
};

type SwipeExportVideoPanelContainerState = {
  adapter?: DeckAdapter;
  durationMs: number;
  mediaType: string;
  cameraPreset: string;
  fileName: string;
  resolution: string;
  viewState?: MapViewState;
  rendering: boolean;
  previewing: boolean;
  saving: boolean;
  currentTimeMs: number;
  captureFrame?: number;
  encodingError?: string;
  encodingNotice?: string;
  memo?: {viewState: MapViewState};
};

const PanelBody = styled.div<{$exportVideoWidth: number}>`
  display: grid;
  grid-template-columns: ${props => props.$exportVideoWidth}px 280px;
  grid-template-rows: auto;
  grid-column-gap: 24px;
`;

const TimelineControls = styled.div`
  position: relative;
  display: flex;
  justify-content: center;
  padding-top: 16px;
`;

const timelinePlayButtonStyle = {
  cursor: 'pointer',
  height: '32px',
  width: '32px',
  fill: '#FFF'
};

const ButtonGroup = styled.div`
  display: flex;
`;

const StatusText = styled.div`
  font-size: 11px;
  color: ${props => props.theme.subtextColorLT || '#6A7485'};
  text-align: center;
  margin-top: 4px;
`;

const PlayIcon: React.FC<{style?: React.CSSProperties; onClick?: () => void}> = ({
  style,
  onClick
}) => (
  <svg className="data-ex-icons-play" viewBox="0 0 24 24" style={style} onClick={onClick}>
    <path fill="none" d="M0 0h24v24H0z" />
    <path d="M19.376 12.416L8.777 19.482A.5.5 0 0 1 8 19.066V4.934a.5.5 0 0 1 .777-.416l10.599 7.066a.5.5 0 0 1 0 .832z" />
  </svg>
);

const StopIcon: React.FC<{style?: React.CSSProperties; onClick?: () => void}> = ({
  style,
  onClick
}) => (
  <svg className="data-ex-icons-stop" viewBox="0 0 24 24" style={style} onClick={onClick}>
    <path fill="none" d="M0 0h24v24H0z" />
    <path d="M6 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
  </svg>
);

/**
 * Records a composite of two map canvases for Swipe Compare or Dual View.
 */
export class SwipeExportVideoPanelContainer extends Component<
  SwipeExportVideoPanelContainerProps,
  SwipeExportVideoPanelContainerState
> {
  previewRef = createRef<SwipeExportVideoPreview>();
  animationFrameId: number | null = null;
  activeEncoder: any | null = null;
  private captureFrameSequence = 0;

  constructor(props: SwipeExportVideoPanelContainerProps) {
    super(props);

    const {
      initialState,
      mapData: {mapState},
      glContext
    } = props;

    this.state = {
      mediaType: 'webm',
      cameraPreset: 'None',
      fileName: '',
      resolution: '1280x720',
      durationMs: 1000,
      rendering: false,
      previewing: false,
      saving: false,
      currentTimeMs: 0,
      ...(initialState || {})
    };

    const container = this._getContainer();
    const viewState = props.isDualView
      ? scaleToVideoExport(mapState, {...container, width: container.width / 2})
      : scaleToVideoExport(mapState, container);
    this.state = {
      ...this.state,
      viewState,
      memo: {viewState},
      adapter: new DeckAdapter({glContext})
    };
  }

  componentDidMount() {
    const {onTripFrameUpdate, onFilterFrameUpdate, getTimeRangeFilterKeyframes} = this.props;
    const animation = new KeplerAnimation({
      ...this.getFilterKeyframes(),
      ...this.getTripKeyframes(),
      cameraKeyframe: this.getCameraKeyframes(),
      onCameraFrameUpdate: this.setViewState as any,
      onTripFrameUpdate,
      onFilterFrameUpdate,
      getTimeRangeFilterKeyframes
    });
    this.state.adapter!.animationManager.attachAnimation(animation);
  }

  componentWillUnmount() {
    this.onStop({abort: true});
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
  }

  getFileName() {
    const {defaultFileName} = this.props;
    const {fileName} = this.state;
    return fileName || defaultFileName;
  }

  getCanvasSize() {
    const {resolution} = this.state;
    const {width, height} = getResolutionSetting(resolution);
    return {width, height};
  }

  _getContainer() {
    const {width, height} = this.getCanvasSize();
    const {exportVideoWidth} = this.props;
    const aspectRatio = width / height;
    return {height: exportVideoWidth / aspectRatio, width: exportVideoWidth};
  }

  getFormatConfigs(): Partial<FormatConfigs> {
    const {width, height} = this.getCanvasSize();
    return {
      webm: {quality: 0.8},
      jpeg: {quality: 0.8},
      png: {},
      gif: {sampleInterval: GIF_SAMPLE_INTERVAL, width, height}
    };
  }

  getTimecode(): Timecode {
    const {durationMs} = this.state;
    return programmaticTimecode(
      {start: 0, end: durationMs, framerate: 30},
      this.props.programmaticExport
    );
  }

  /** Credits for the basemap in the preview and in every encoded frame. */
  getAttributions() {
    const {mapData, mapProps} = this.props;
    return getVideoExportAttributions(mapData, mapProps?.mapboxApiAccessToken);
  }

  getEncoder() {
    const {mediaType} = this.state;
    const Encoder =
      mediaType === NATIVE_WEBM_FORMAT.value
        ? createNativeWebMEncoder({
            onFallback: () => this.setState({encodingNotice: NATIVE_WEBM_FALLBACK})
          })
        : ENCODERS[mediaType];
    return withVideoExportErrors(
      createAnnotationVideoEncoder(
        Encoder,
        () => this.getAnnotationFrame(this.state.currentTimeMs),
        encoder => this.activeEncoder === encoder,
        error => {
          console.error('Video annotation capture failed:', error);
          this.onEncodingError(this.activeEncoder);
        }
      ),
      this.props.programmaticExport
    );
  }

  getRightViewState(): MapViewState | undefined {
    if (!this.props.isDualView) return undefined;
    const {mapState} = this.props.mapData;
    const right = mapState.splitMapViewports?.[1];
    if (mapState.isViewportSynced || !right) return this.state.viewState;
    // Live dual view applies the camera tour to pane 0 and propagates zoom
    // alone when zoom lock is enabled.
    return mapState.isZoomLocked ? {...right, zoom: this.state.viewState!.zoom} : right;
  }

  getAnnotationFrame(animationTimeMs?: number): VideoAnnotationFrame {
    const {mapData, isDualView, swipeStartPct, swipeEndPct, swipeEasing} = this.props;
    const {visState, mapState} = mapData;
    const {viewState, currentTimeMs, durationMs} = this.state;
    const annotations = visState.annotations || [];
    return {
      annotations,
      readoutValues: getAnnotationReadoutValues(annotations, visState, animationTimeMs),
      interactionConfig: visState.interactionConfig,
      mapState: {...mapState, ...viewState},
      animationTimeMs,
      ...this._getContainer(),
      ...(isDualView
        ? {rightMapState: {...mapState, ...this.getRightViewState()}}
        : {
            swipePercentage: getSwipePercentageAtTime(
              currentTimeMs,
              durationMs,
              swipeStartPct,
              swipeEndPct,
              swipeEasing
            )
          })
    };
  }

  getCameraKeyframes() {
    const {viewState, cameraPreset, durationMs} = this.state;
    const {width, height} = this.getCanvasSize();
    const size = {width: this.props.isDualView ? width / 2 : width, height};
    const tourFrames = getCameraTourExportKeyframes(
      this.props.mapData.visState.cameraTour,
      cameraPreset,
      durationMs,
      size
    );
    if (tourFrames) return tourFrames;
    const {longitude, latitude, zoom, pitch, bearing} = viewState!;
    return {
      timings: [0, durationMs],
      keyframes: [
        {longitude, latitude, zoom, pitch, bearing},
        parseSetCameraType(cameraPreset, viewState!)
      ],
      easings: [easeInOut],
      ...size
    };
  }

  getFilterKeyframes() {
    const {
      mapData: {
        visState: {filters}
      },
      animatableFilters
    } = this.props;

    const filterKeyframes = (
      Array.isArray(animatableFilters) && animatableFilters.length
        ? animatableFilters
        : filters.filter(
            (f: any) => f.type === 'timeRange' && f.view === FILTER_VIEW_TYPES.enlarged
          )
    ).map((f: any) => ({
      id: f.id,
      timings: [0, this.state.durationMs]
    }));

    if (filterKeyframes.length) {
      return {filters, filterKeyframes};
    }
    return {};
  }

  getTripKeyframes() {
    const {
      mapData: {
        visState: {layers, animationConfig}
      }
    } = this.props;

    const animatableLayer = layers.filter(
      (l: any) => l.config.animation && l.config.animation.enabled && l.config.isVisible
    );
    const readyToAnimation =
      Array.isArray(animationConfig.domain) && Number.isFinite(animationConfig.currentTime);
    if (animatableLayer.length && readyToAnimation) {
      return {
        animationConfig,
        tripKeyframe: {timings: [0, this.state.durationMs]}
      };
    }
    return {};
  }

  setViewState = (viewState: MapViewState) => {
    this.setState({
      viewState: resolveCameraTourExportFrame(
        viewState,
        this.props.mapData.visState.cameraTour,
        this.state.viewState,
        Boolean(this.props.mapData.mapState.globe?.enabled),
        this.props.mapData.mapState.zoomOffset || 0
      )
    });
  };

  /**
   * CSS background color for globe swipe (the area the globe doesn't cover).
   * Returns undefined outside globe mode so non-globe swipe keeps its previous
   * transparent-clear compositing (the opaque base map already fills the frame).
   */
  getBackgroundColor(): string | undefined {
    if (!this.props.mapData?.mapState?.globe?.enabled) {
      return undefined;
    }
    const bg = this.props.mapData?.mapState?.globe?.config?.backgroundColor;
    const [r, g, b] = getGlobeClearColor(bg);
    return `rgb(${r}, ${g}, ${b})`;
  }

  setStateAndNotify(update: SwipeExportVideoSettings) {
    const {onSettingsChange} = this.props;
    const {mediaType, cameraPreset, fileName, resolution, durationMs} = this.state;
    this.setState({...this.state, ...update} as any);
    if (onSettingsChange) {
      onSettingsChange({mediaType, cameraPreset, fileName, resolution, durationMs, ...update});
    }
  }

  setMediaType = (mediaType: string) => this.setStateAndNotify({mediaType});
  setCameraPreset = (cameraPreset: string) => {
    const duration = getAnimationExportDuration(this.props.mapData.visState);
    this.setStateAndNotify({
      cameraPreset,
      ...(cameraPreset === CAMERA_TOUR_PRESET && duration > 0 ? {durationMs: duration} : {})
    });
  };
  setFileName = (fileName: string) => this.setStateAndNotify({fileName});
  setResolution = (resolution: string) => this.setStateAndNotify({resolution});
  setDuration = (durationMs: number) => this.setStateAndNotify({durationMs});

  /**
   * Start a preview playback — animates the swipe without encoding.
   */
  onPreviewVideo = () => {
    const {adapter, durationMs} = this.state;
    this.setState({
      previewing: true,
      currentTimeMs: 0,
      memo: {viewState: {...this.state.viewState!}}
    });

    adapter!.animationManager.setKeyframes('kepler', {
      ...this.getFilterKeyframes(),
      ...this.getTripKeyframes(),
      cameraKeyframe: this.getCameraKeyframes()
    });

    const startTime = performance.now();
    const animate = () => {
      const elapsed = performance.now() - startTime;
      const currentTimeMs = Math.min(elapsed, durationMs);

      adapter!.animationManager.timeline.setTime(currentTimeMs);
      adapter!.animationManager.draw();

      this.setState({currentTimeMs});

      if (currentTimeMs >= durationMs) {
        this.setState({
          previewing: false,
          currentTimeMs: 0,
          viewState: {...this.state.memo!.viewState}
        });
        return;
      }
      this.animationFrameId = requestAnimationFrame(animate);
    };
    this.animationFrameId = requestAnimationFrame(animate);
  };

  /**
   * Start actual recording — captures composited frames into the encoder.
   * Uses a timer-based approach: updates currentTimeMs, waits for the preview
   * to composite, then captures the composite canvas.
   */
  onRenderVideo = () => {
    const {adapter} = this.state;
    const filename = this.getFileName();
    const Encoder = this.getEncoder();
    const formatConfigs = this.getFormatConfigs();
    const timecode = this.getTimecode();
    const {width, height} = this.getCanvasSize();

    this.setState({
      rendering: true,
      encodingError: undefined,
      encodingNotice: undefined,
      saving: false,
      currentTimeMs: 0,
      captureFrame: undefined,
      memo: {viewState: {...this.state.viewState!}}
    });

    adapter!.animationManager.setKeyframes('kepler', {
      ...this.getFilterKeyframes(),
      ...this.getTripKeyframes(),
      cameraKeyframe: this.getCameraKeyframes()
    });

    const encoder = new Encoder({...formatConfigs, framerate: timecode.framerate});
    this.activeEncoder = encoder;
    encoder.start();

    let frameIndex = 0;
    let timeMs = timecode.start;
    let retryCount = 0;
    const MAX_RETRIES = 10;

    const captureNextFrame = () => {
      if (!this.state.rendering || this.activeEncoder !== encoder) return;

      const captureFrame = this.props.isDualView ? ++this.captureFrameSequence : undefined;
      adapter!.animationManager.timeline.setTime(timeMs);
      adapter!.animationManager.draw();

      // Give the preview time to draw before checking the capture canvas.
      const waitAndCapture = () => {
        requestAnimationFrame(() => {
          if (this.activeEncoder !== encoder) return;
          requestAnimationFrame(() => {
            if (this.activeEncoder !== encoder) return;
            requestAnimationFrame(() => {
              if (this.activeEncoder !== encoder) return;
              const preview = this.previewRef.current;
              if (!preview) return;

              if (captureFrame !== undefined) {
                let ready = false;
                preview.onAfterRender(() => {
                  ready = true;
                }, captureFrame);
                if (!ready) {
                  if (++retryCount < MAX_PANE_READY_RETRIES) {
                    requestAnimationFrame(waitAndCapture);
                  } else {
                    this.onEncodingError(encoder);
                    this.props.programmaticExport?.onError(
                      new Error('Both map panes must finish loading to export the video.')
                    );
                  }
                  return;
                }
              }

              // Use the composite canvas that the preview already updates
              const compositeCanvas = preview.getCompositeCanvas();
              if (!compositeCanvas) return;

              // Check if the canvas has any content (not blank)
              const ctx = compositeCanvas.getContext('2d');
              if (!ctx) return;

              let hasContent = true;
              if (!this.props.isDualView) {
                try {
                  const pixel = ctx.getImageData(0, 0, 1, 1).data;
                  hasContent = pixel[0] !== 0 || pixel[1] !== 0 || pixel[2] !== 0 || pixel[3] !== 0;
                } catch {
                  // Canvas may be tainted by cross-origin resources; assume content exists
                }
              }

              if (!hasContent && retryCount < MAX_RETRIES) {
                retryCount++;
                // Trigger composite manually and retry
                preview._compositeFrame();
                requestAnimationFrame(waitAndCapture);
                return;
              }
              retryCount = 0;

              // Capture the composite canvas at target resolution
              const offscreen = document.createElement('canvas');
              offscreen.width = width;
              offscreen.height = height;
              const offCtx = offscreen.getContext('2d');
              if (offCtx) {
                offCtx.drawImage(compositeCanvas, 0, 0, width, height);
                drawExportAttribution(offCtx, this.getAttributions(), width, height);
              }

              encoder
                .add(offscreen)
                .then(() => {
                  if (this.activeEncoder !== encoder) return;
                  frameIndex++;
                  timeMs = timecode.start + (frameIndex * 1000) / timecode.framerate;
                  if (timeMs > timecode.end) {
                    this.setState({saving: true});
                    encoder
                      .save()
                      .then((blob: Blob | null) => {
                        if (this.activeEncoder !== encoder) return;
                        if (blob && !this.props.programmaticExport) {
                          download(blob, filename + encoder.extension, encoder.mimeType);
                        }
                        this.setState({
                          rendering: false,
                          saving: false,
                          currentTimeMs: 0,
                          captureFrame: undefined,
                          viewState: {...this.state.memo!.viewState}
                        });
                        if (this.props.programmaticExport) {
                          if (blob?.size) this.props.programmaticExport.onComplete(blob);
                          else
                            this.props.programmaticExport.onError(
                              new Error(
                                'Video export produced an empty file. Retry with a lower resolution.'
                              )
                            );
                        }
                      })
                      .catch(() => this.onEncodingError(encoder));
                  } else {
                    captureNextFrame();
                  }
                })
                .catch(() => this.onEncodingError(encoder));
            });
          });
        });
      };

      if (captureFrame === undefined) {
        this.setState({currentTimeMs: timeMs});
        waitAndCapture();
        return;
      }

      this.setState({currentTimeMs: timeMs, captureFrame}, () => {
        if (this.activeEncoder !== encoder) return;
        // Both panes now have the requested frame's camera and layer props.
        this.previewRef.current?.redrawCaptureFrame();
        waitAndCapture();
      });
    };

    // Wait for maps to be ready before starting capture
    setTimeout(() => captureNextFrame(), 500);
  };

  onEncodingError = (encoder: any) => {
    if (this.activeEncoder !== encoder) return;
    this.onStop();
    this.setState({encodingError: VIDEO_ENCODING_ERROR, saving: false});
  };

  onStop = ({abort = false}: {abort?: boolean} = {}) => {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.activeEncoder?.cancel?.();
    this.activeEncoder = null;
    if (!abort) {
      this.setState({
        rendering: false,
        previewing: false,
        currentTimeMs: 0,
        captureFrame: undefined,
        viewState: this.state.memo?.viewState || this.state.viewState
      });
    }
  };

  render() {
    const {
      exportVideoWidth,
      mapData,
      deckProps,
      mapProps,
      disableBaseMap,
      isDualView,
      mapboxLayerBeforeId,
      swipeStartPct,
      swipeEndPct,
      swipeEasing,
      onSettingsChange
    } = this.props;

    const {
      adapter,
      durationMs,
      mediaType,
      cameraPreset,
      fileName,
      resolution,
      viewState,
      rendering,
      previewing,
      saving,
      currentTimeMs
    } = this.state;

    const timecode = this.getTimecode();
    const outputSize = this.getCanvasSize();
    let canvasSize = outputSize;
    if (previewing) {
      canvasSize = this._getContainer();
    }

    const isActive = rendering || previewing;
    const cameraTourDurationMs = getCameraTourDuration(mapData.visState.cameraTour);

    return (
      <div className="export-video-panel">
        {(this.state.encodingError || this.state.encodingNotice) && (
          <StyledModalInputFootnote
            error={Boolean(this.state.encodingError)}
            role={this.state.encodingError ? 'alert' : 'status'}
          >
            {this.state.encodingError || this.state.encodingNotice}
          </StyledModalInputFootnote>
        )}
        <PanelBody $exportVideoWidth={exportVideoWidth}>
          <SwipeExportVideoPreview
            ref={this.previewRef}
            mapData={mapData}
            adapter={adapter!}
            setViewState={this.setViewState}
            exportVideoWidth={exportVideoWidth}
            resolution={[canvasSize.width, canvasSize.height]}
            outputSize={[outputSize.width, outputSize.height]}
            attributions={this.getAttributions()}
            viewState={viewState!}
            rightViewState={this.getRightViewState()}
            isDualView={isDualView}
            rendering={rendering}
            saving={saving}
            durationMs={durationMs}
            deckProps={deckProps}
            mapProps={mapProps}
            disableBaseMap={disableBaseMap}
            mapboxLayerBeforeId={mapboxLayerBeforeId}
            swipeStartPct={swipeStartPct}
            swipeEndPct={swipeEndPct}
            swipeEasing={swipeEasing}
            currentTimeMs={currentTimeMs}
            captureFrame={this.state.captureFrame}
            animationTimeMs={
              this.props.framePreview
                ? this.props.framePreview.animationTimeMs
                : isActive
                ? currentTimeMs
                : undefined
            }
            backgroundColor={this.getBackgroundColor()}
          />
          <SwipeExportSettings
            durationMs={durationMs}
            mediaType={mediaType}
            resolution={resolution}
            fileName={fileName}
            cameraPreset={cameraPreset}
            hasCameraTour={cameraTourDurationMs > 0}
            cameraTourDurationMs={getAnimationExportDuration(mapData.visState)}
            frameRate={timecode.framerate}
            onChangeDuration={this.setDuration}
            onChangeMediaType={this.setMediaType}
            onChangeResolution={this.setResolution}
            onChangeFileName={this.setFileName}
            onChangeCameraPreset={this.setCameraPreset}
            swipeStartPct={swipeStartPct}
            swipeEndPct={swipeEndPct}
            swipeEasing={swipeEasing}
            disabled={isActive}
            hideSwipe={isDualView}
            onChangeStartPct={(value: number) => onSettingsChange({swipeStartPct: value})}
            onChangeEndPct={(value: number) => onSettingsChange({swipeEndPct: value})}
            onChangeEasing={(value: SwipeEasing) => onSettingsChange({swipeEasing: value})}
          />
          <TimelineControls className="timeline-controls">
            {isActive ? (
              <StopIcon style={timelinePlayButtonStyle} onClick={() => this.onStop({})} />
            ) : (
              <PlayIcon style={timelinePlayButtonStyle} onClick={this.onPreviewVideo} />
            )}
          </TimelineControls>
          {saving && <StatusText>Saving...</StatusText>}
          {rendering && !saving && (
            <StatusText>Rendering... {Math.round((currentTimeMs / durationMs) * 100)}%</StatusText>
          )}
          <ButtonGroup>
            <Button
              style={{marginTop: '16px', width: '100%', height: '32px'}}
              className="export-video-button"
              onClick={this.onRenderVideo}
              disabled={isActive}
            >
              Render
            </Button>
          </ButtonGroup>
        </PanelBody>
      </div>
    );
  }
}
