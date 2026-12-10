// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {Viewport, WebMercatorViewport} from '@deck.gl/core';
// @ts-expect-error The repository's deck.gl type augmentation omits this experimental export.
import {_GlobeViewport as GlobeViewport} from '@deck.gl/core';
import styled from 'styled-components';
import {createProjectionRenderer} from './projection-mix';

const DURATION = 850;
const Surface = styled.div`
  position: absolute;
  inset: 0;
`;

// Read a WebGL drawing buffer inside its own render callback. With the normal
// preserveDrawingBuffer=false setting it can already be empty in the next frame.
export function copyRenderFrame(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  subscribe: (read: () => void) => () => void,
  redraw: () => void,
  signal: AbortSignal
): Promise<HTMLCanvasElement | null> {
  return new Promise(resolve => {
    if (signal.aborted) return resolve(null);
    const finish = (image: HTMLCanvasElement | null) => {
      unsubscribe();
      signal.removeEventListener('abort', abort);
      clearTimeout(timeout);
      resolve(image);
    };
    const abort = () => finish(null);
    const unsubscribe = subscribe(() => {
      const image = canvas.ownerDocument.createElement('canvas');
      image.width = width;
      image.height = height;
      const ctx = image.getContext('2d');
      try {
        if (ctx) ctx.drawImage(canvas, 0, 0, width, height);
        finish(ctx ? image : null);
      } catch {
        // A removed or resized WebGL canvas may no longer have a drawable frame.
        finish(null);
      }
    });
    const timeout = setTimeout(abort, 250);
    signal.addEventListener('abort', abort, {once: true});
    try {
      redraw();
    } catch {
      abort();
    }
  });
}

type Props = React.PropsWithChildren<{
  globe: boolean;
  enabled: boolean;
  getViewport: () => Viewport | undefined;
  capture: (
    view: Viewport,
    globe: boolean,
    signal: AbortSignal
  ) => Promise<HTMLCanvasElement | null>;
  style: React.CSSProperties;
}>;

export default function GlobeViewTransition({
  globe,
  enabled,
  getViewport,
  capture,
  children,
  style
}: Props) {
  const overlay = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [displayedGlobe, setDisplayedGlobe] = useState(globe);
  const committed = useRef({globe, children, style});
  const scene = displayedGlobe === globe ? {globe, children, style} : committed.current;
  useLayoutEffect(() => {
    committed.current = scene;
  });

  useLayoutEffect(() => {
    if (committed.current.globe === globe) return;
    const host = overlay.current;
    const pane = surface.current;
    const win = pane?.ownerDocument.defaultView;
    const source = getViewport();
    if (
      !enabled ||
      !win?.WebGLRenderingContext ||
      !host ||
      !pane ||
      !source ||
      win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      !(globe ? source instanceof WebMercatorViewport : source instanceof GlobeViewport)
    ) {
      setDisplayedGlobe(globe);
      return;
    }

    const abort = new AbortController();
    let frame = 0;
    let renderer: ReturnType<typeof createProjectionRenderer> = null;
    const release = () => {
      win.cancelAnimationFrame(frame);
      renderer?.dispose();
      renderer = null;
      host.replaceChildren();
      host.removeAttribute('style');
    };
    const show = (image: HTMLCanvasElement) => {
      Object.assign(image.style, {position: 'absolute', inset: '0', width: '100%', height: '100%'});
      return image;
    };
    const copyBackground = () => {
      const css = win.getComputedStyle(pane);
      host.style.backgroundColor = css.backgroundColor;
      host.style.backgroundImage = css.backgroundImage;
      host.style.backgroundSize = css.backgroundSize;
      host.style.backgroundPosition = css.backgroundPosition;
    };

    const animate = async () => {
      const from = await capture(source, !globe, abort.signal);
      if (abort.signal.aborted) return;
      if (!from) {
        setDisplayedGlobe(globe);
        return;
      }
      copyBackground();
      host.replaceChildren(show(from));

      flushSync(() => setDisplayedGlobe(globe));
      // Allow the map adapter to attach the new style and canvas after the commit.
      await new Promise<void>(resolve => win.requestAnimationFrame(() => resolve()));
      if (abort.signal.aborted) return;
      const destination = getViewport();
      const flat = globe ? source : destination;
      const sphere = globe ? destination : source;
      if (
        !(flat instanceof WebMercatorViewport) ||
        !sphere ||
        !(sphere instanceof GlobeViewport) ||
        !destination
      ) {
        release();
        return;
      }
      const to = await capture(destination, globe, abort.signal);
      if (abort.signal.aborted) return;
      // A cold basemap can miss its first render. Keep bending the available
      // source and reveal the live destination as its own tiles arrive.
      const flatImage = globe ? from : to;
      const globeImage = globe ? to : from;
      renderer = createProjectionRenderer(flat, sphere, flatImage, globeImage);
      if (!renderer) {
        release();
        return;
      }
      if (globe) copyBackground();
      // These backdrops fill sky and repeated worlds outside the geographic mesh.
      host.replaceChildren(
        ...[flatImage, globeImage, renderer.canvas]
          .filter((canvas): canvas is HTMLCanvasElement => Boolean(canvas))
          .map(show)
      );
      const draw = (t: number) => {
        const f = globe ? t : 1 - t;
        if (flatImage) flatImage.style.opacity = String(Math.max(0, 1 - f * 6));
        if (globeImage) globeImage.style.opacity = String(Math.max(0, (f - 0.78) / 0.22));
        host.style.opacity = String(Math.min(1, (1 - t) / 0.1));
        renderer!.draw(f);
      };
      draw(0);
      // Start the clock on the first painted frame, after shader compilation.
      let start: number | undefined;
      const tick = (now: number) => {
        start ??= now;
        const t = Math.min(1, (now - start) / DURATION);
        draw(t * t * (3 - 2 * t));
        if (t < 1) frame = win.requestAnimationFrame(tick);
        else release();
      };
      frame = win.requestAnimationFrame(tick);
    };
    void animate().catch(() => {
      if (!abort.signal.aborted) {
        release();
        setDisplayedGlobe(globe);
      }
    });
    return () => {
      abort.abort();
      release();
    };
  }, [globe, enabled, capture, getViewport]);
  return (
    <>
      <Surface ref={surface} style={scene.style}>
        {scene.children}
      </Surface>
      {enabled && <TransitionOverlay ref={overlay} aria-hidden="true" />}
    </>
  );
}

const TransitionOverlay = styled(Surface)`
  pointer-events: none;
  overflow: hidden;
  &:empty {
    display: none;
  }
`;
