// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useLayoutEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal, flushSync} from 'react-dom';
import {
  domtoimage,
  getViewportFromMapState,
  getLayerOpacityFactor,
  getAnimatedVisibility
} from '@kepler.gl/utils';
import {getLayerZoomOpacityFactor, getZoomOpacityAnnotationTargetId} from '@kepler.gl/reducers';
import {fontFamily} from '@kepler.gl/styles';
import AnnotationOverlay from '../annotations/annotation-overlay';
import {isAnnotationVisibleOnGlobe, MapViewport} from '../annotations/annotation-utils';
import type {VideoAnnotationFrame} from './video-annotation-encoder';

const noop = () => undefined;

function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new DOMException('Video export stopped', 'AbortError'));
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, {once: true});
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Shared DOM/SVG renderer: preview never rasterizes; encoders capture it separately. */
export function VideoAnnotationOverlay({
  frame,
  outputWidth = frame.width
}: {
  frame: VideoAnnotationFrame;
  outputWidth?: number;
}) {
  if (!frame.rightMapState) return <VideoAnnotationPane frame={frame} outputWidth={outputWidth} />;

  const width = frame.width / 2;
  const leftWidth = Math.ceil(outputWidth / 2);
  return (
    <>
      <VideoAnnotationPane frame={{...frame, width}} outputWidth={leftWidth} />
      <VideoAnnotationPane
        frame={{...frame, width, mapState: frame.rightMapState}}
        outputWidth={outputWidth - leftWidth}
        left={leftWidth}
        paneIndex={1}
      />
    </>
  );
}

function VideoAnnotationPane({
  frame,
  outputWidth,
  left = 0,
  paneIndex = 0
}: {
  frame: VideoAnnotationFrame;
  outputWidth: number;
  left?: number;
  paneIndex?: number;
}) {
  if (
    !frame.annotations.some(annotation => getAnimatedVisibility(annotation, frame.animationTimeMs))
  )
    return null;
  const {mapState, width, height, interactionConfig, swipePercentage} = frame;
  const isGlobeEnabled = Boolean(mapState.globe?.enabled);
  const displayScale = 2 ** (mapState.zoomOffset || 0);
  const projectedViewport = getViewportFromMapState({
    ...mapState,
    zoom: mapState.zoom - (mapState.zoomOffset || 0),
    width: width / displayScale,
    height: height / displayScale
  }) as unknown as Pick<
    MapViewport,
    'project' | 'unproject' | 'projectPosition' | 'cameraPosition'
  >;
  const viewport = {
    project: (position: ReadonlyArray<number>) => projectedViewport.project(position),
    unproject: (position: ReadonlyArray<number>) => projectedViewport.unproject(position),
    cameraPosition: projectedViewport.cameraPosition,
    projectPosition: projectedViewport.projectPosition?.bind(projectedViewport),
    longitude: mapState.longitude,
    latitude: mapState.latitude,
    width: width / displayScale,
    height: height / displayScale,
    zoom: mapState.zoom - (mapState.zoomOffset || 0)
  };
  const opacity = (id: string) =>
    getLayerZoomOpacityFactor(
      getZoomOpacityAnnotationTargetId(id),
      mapState.zoom,
      interactionConfig
    );
  const annotations = frame.annotations.filter(
    annotation =>
      getAnimatedVisibility(annotation, frame.animationTimeMs) &&
      opacity(annotation.id) > 0 &&
      getLayerOpacityFactor(annotation, frame.animationTimeMs) > 0 &&
      (annotation.showOnBothMaps === true ||
        (annotation.mapIndex ?? 0) === paneIndex ||
        (swipePercentage !== undefined && annotation.mapIndex === 1)) &&
      (!isGlobeEnabled || isAnnotationVisibleOnGlobe(annotation, viewport))
  );
  if (!annotations.length) return null;

  const scale = (outputWidth / width) * displayScale;
  const split = Math.max(0, Math.min(100, swipePercentage ?? 100));
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left,
        pointerEvents: 'none',
        zIndex: 2,
        overflow: 'hidden',
        fontFamily,
        fontSize: '14px',
        width: viewport.width,
        height: viewport.height,
        transform: `scale(${scale})`,
        transformOrigin: 'top left'
      }}
    >
      {(swipePercentage === undefined ? [paneIndex] : [0, 1]).map(mapIndex => (
        <div
          key={mapIndex}
          style={{
            position: 'absolute',
            inset: 0,
            clipPath:
              swipePercentage === undefined
                ? undefined
                : mapIndex === 0
                ? `inset(0 ${100 - split}% 0 0)`
                : `inset(0 0 0 ${split}%)`
          }}
        >
          <AnnotationOverlay
            annotations={annotations}
            readoutValues={frame.readoutValues}
            getAnnotationOpacity={opacity}
            animationTimeMs={frame.animationTimeMs}
            selectedAnnotationId={null}
            isEditingAnnotationText={false}
            isAnnotationMode={false}
            mapIndex={mapIndex}
            viewport={viewport}
            isGlobeEnabled={isGlobeEnabled}
            updateAnnotation={noop}
            setSelectedAnnotation={noop}
          />
        </div>
      ))}
    </div>
  );
}

/** Hubble owns the regular preview DOM, so scope the portal to this panel only. */
export function VideoAnnotationPreview({
  frame,
  children
}: {
  frame: VideoAnnotationFrame;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setTarget(panelRef.current?.querySelector<HTMLElement>('#deck-canvas') || null);
  }, []);
  return (
    <div ref={panelRef}>
      {children}
      {target && createPortal(<VideoAnnotationOverlay frame={frame} />, target)}
    </div>
  );
}

/** Experimental DOM capture preserves the existing rich text and SVG annotation renderer. */
export async function compositeVideoAnnotations(
  canvas: HTMLCanvasElement,
  frame: VideoAnnotationFrame,
  signal?: AbortSignal
): Promise<void> {
  const mount = document.createElement('div');
  mount.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none;';
  mount.setAttribute('aria-hidden', 'true');
  // This offscreen root is outside Kepler's scoped GlobalStyle reset.
  mount.setAttribute('data-video-annotation-capture', '');
  const reset = document.createElement('style');
  reset.textContent = `
    [data-video-annotation-capture] *,
    [data-video-annotation-capture] *::before,
    [data-video-annotation-capture] *::after {
      box-sizing: border-box;
    }
  `;
  mount.appendChild(reset);
  const rasterNode = document.createElement('div');
  Object.assign(rasterNode.style, {
    position: 'relative',
    width: `${canvas.width}px`,
    height: `${canvas.height}px`,
    overflow: 'hidden',
    fontFamily,
    fontSize: '14px'
  });
  mount.appendChild(rasterNode);
  document.body.appendChild(mount);
  const root = createRoot(rasterNode);
  let image: HTMLImageElement | null = null;
  try {
    flushSync(() => {
      root.render(<VideoAnnotationOverlay frame={frame} outputWidth={canvas.width} />);
    });
    if (!rasterNode.hasChildNodes()) return;
    await abortable(Promise.resolve(document.fonts?.ready), signal);
    const url = await abortable(
      domtoimage.toPng(rasterNode, {
        width: canvas.width,
        height: canvas.height,
        // SVG is base64-encoded; URI escaping would turn literal '#' into '%23'.
        escapeXhtmlForWebpack: false
      }),
      signal
    );
    const loadedImage = new Image();
    image = loadedImage;
    await abortable(
      new Promise<void>((resolve, reject) => {
        loadedImage.onload = () => resolve();
        loadedImage.onerror = () => reject(new Error('Could not rasterize video annotations'));
        loadedImage.src = url;
      }),
      signal
    );
    canvas.getContext('2d')!.drawImage(image, 0, 0);
  } finally {
    if (image) {
      image.onload = null;
      image.onerror = null;
    }
    root.unmount();
    mount.remove();
  }
}
