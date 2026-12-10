// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useId, useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {Viewport, WebMercatorViewport} from '@deck.gl/core';
// @ts-expect-error The repository's deck.gl type augmentation omits this experimental export.
import {_GlobeViewport as GlobeViewport} from '@deck.gl/core';
import styled, {keyframes} from 'styled-components';
import {createProjectionFields} from './projection-mix';

const DURATION = 650;
const outgoing = keyframes`0%, 30% { opacity: 1; } 70%, 100% { opacity: 0; }`;
const incoming = keyframes`0%, 30% { opacity: 0; } 70%, 100% { opacity: 1; }`;

const Surface = styled.div<{$filterId: string}>`
  position: absolute;
  inset: 0;

  &::view-transition-group(root) {
    animation-duration: ${DURATION}ms;
  }
  &::view-transition-old(root) {
    animation: ${outgoing} ${DURATION}ms linear both;
    filter: url('#${props => props.$filterId}-old');
    mix-blend-mode: plus-lighter;
  }
  &::view-transition-new(root) {
    animation: ${incoming} ${DURATION}ms linear both;
    filter: url('#${props => props.$filterId}-new');
    mix-blend-mode: plus-lighter;
  }
`;

type Fields = NonNullable<ReturnType<typeof createProjectionFields>>;

function ProjectionFilter({id, flat}: {id: string; flat: boolean}) {
  return (
    <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
      <feImage width="100%" height="100%" preserveAspectRatio="none" result="a" />
      <feImage width="100%" height="100%" preserveAspectRatio="none" result="b" />
      <feComposite in="a" in2="b" operator="arithmetic" k2="1" result="field" />
      <feDisplacementMap
        in="SourceGraphic"
        in2="field"
        xChannelSelector="R"
        yChannelSelector="G"
        result="warped"
      />
      {flat && (
        <>
          <feColorMatrix
            in="field"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0"
          />
          <feComponentTransfer result="coverage">
            <feFuncA type="linear" intercept="1" />
          </feComponentTransfer>
          <feComposite in="warped" in2="coverage" operator="in" />
        </>
      )}
    </filter>
  );
}

function bindProjectionFilter(filter: SVGFilterElement, fields: Fields, flat: boolean) {
  const [a, b] = Array.from(filter.querySelectorAll('feImage'));
  for (const image of [a, b]) {
    image.setAttribute('href', fields.url);
    image.setAttribute('width', String(fields.width * fields.atlasCols));
    image.setAttribute('height', String(fields.height * fields.atlasRows));
  }
  const blend = filter.querySelector('feComposite')!;
  const warp = filter.querySelector('feDisplacementMap')!;
  const coverage = filter.querySelector('feFuncA');
  let lastIndex = -1;
  return (globeFraction: number) => {
    const time = globeFraction * fields.intervals;
    const index = Math.min(Math.floor(time), fields.intervals - 1);
    if (index !== lastIndex) {
      [a, b].forEach((image, offset) => {
        const cell = index + offset;
        image.setAttribute('x', String(-(cell % fields.atlasCols) * fields.width));
        image.setAttribute('y', String(-Math.floor(cell / fields.atlasCols) * fields.height));
      });
      lastIndex = index;
    }
    blend.setAttribute('k2', String(1 - (time - index)));
    blend.setAttribute('k3', String(time - index));
    warp.setAttribute('scale', String(fields.scale * (flat ? -globeFraction : 1 - globeFraction)));
    coverage?.setAttribute('intercept', String(Math.max(0, 1 - 4 * globeFraction)));
  };
}

// TypeScript's DOM library only declares the document-wide version.
type MapSurface = HTMLDivElement & {
  startViewTransition?: (update: () => Promise<void>) => ViewTransition;
};

type Props = React.PropsWithChildren<{
  globe: boolean;
  enabled: boolean;
  frameListener: React.MutableRefObject<((globe: boolean) => void) | null>;
  getViewport: () => Viewport | undefined;
  style: React.CSSProperties;
}>;

export default function GlobeViewTransition({
  globe,
  enabled,
  frameListener,
  getViewport,
  children,
  style
}: Props) {
  const surface = useRef<MapSurface>(null);
  const filters = useRef<SVGSVGElement>(null);
  const id = `kepler-projection-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [displayedGlobe, setDisplayedGlobe] = useState(globe);
  const committed = useRef({globe, children, style});
  const scene = displayedGlobe === globe ? {globe, children, style} : committed.current;
  useLayoutEffect(() => {
    committed.current = scene;
  });

  useLayoutEffect(() => {
    if (committed.current.globe === globe) return;
    const element = surface.current;
    const win = element?.ownerDocument.defaultView;
    if (
      !enabled ||
      !element?.startViewTransition ||
      !win ||
      win.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplayedGlobe(globe);
      return;
    }

    const filterRoot = filters.current;
    const source = getViewport();
    if (!(globe ? source instanceof WebMercatorViewport : source instanceof GlobeViewport)) {
      setDisplayedGlobe(globe);
      return;
    }
    let cancelled = false;
    let finishFrame: (() => void) | undefined;
    let animationFrame = 0;
    let draw: ((t: number) => void) | undefined;
    const transition = element.startViewTransition(async () => {
      if (cancelled) return;
      // Subscribe before committing: the renderer can draw synchronously.
      const frame = new Promise<void>(resolve => {
        const timeout = setTimeout(() => finishFrame?.(), 500);
        finishFrame = () => {
          clearTimeout(timeout);
          frameListener.current = null;
          resolve();
        };
        frameListener.current = renderedGlobe => {
          if (renderedGlobe === globe) finishFrame?.();
        };
      });
      flushSync(() => setDisplayedGlobe(globe));
      await frame;
      if (cancelled) return;
      const destination = getViewport();
      const flat = globe ? source : destination;
      const sphere = globe ? destination : source;
      const nodes = filterRoot?.querySelectorAll('filter');
      const fields =
        flat instanceof WebMercatorViewport &&
        sphere &&
        sphere instanceof GlobeViewport &&
        nodes?.length === 2 &&
        createProjectionFields(element.ownerDocument, flat, sphere);
      if (!fields || !nodes) {
        transition.skipTransition();
        return;
      }
      const atlas = new win.Image();
      atlas.src = fields.url;
      try {
        await atlas.decode?.();
      } catch {
        // A blocked image (for example an embedding page's CSP) must still switch views.
        transition.skipTransition();
        return;
      }
      if (cancelled) return;
      const drawFlat = bindProjectionFilter(nodes[globe ? 0 : 1], fields, true);
      const drawGlobe = bindProjectionFilter(nodes[globe ? 1 : 0], fields, false);
      draw = t => {
        const globeFraction = globe ? t : 1 - t;
        drawFlat(globeFraction);
        drawGlobe(globeFraction);
      };
      draw(0);
    });
    void transition.ready.then(
      () => {
        if (!draw || cancelled) return;
        const start = win.performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, Math.max(0, (now - start) / DURATION));
          draw?.(t * t * (3 - 2 * t));
          if (t < 1) animationFrame = win.requestAnimationFrame(tick);
        };
        animationFrame = win.requestAnimationFrame(tick);
      },
      () => undefined
    );

    const release = () => {
      win.cancelAnimationFrame(animationFrame);
      draw = undefined;
      filterRoot?.querySelectorAll('feImage').forEach(image => image.removeAttribute('href'));
    };
    void transition.finished.then(
      () => {
        if (!cancelled) release();
      },
      () => undefined
    );
    return () => {
      cancelled = true;
      finishFrame?.();
      transition.skipTransition();
      release();
    };
  }, [globe, enabled, frameListener, getViewport]);

  return (
    <>
      <Surface ref={surface} $filterId={id} style={scene.style}>
        {scene.children}
      </Surface>
      {enabled && (
        <svg
          ref={filters}
          width="0"
          height="0"
          style={{position: 'absolute', pointerEvents: 'none'}}
          aria-hidden="true"
        >
          <defs>
            <ProjectionFilter id={`${id}-old`} flat={scene.globe} />
            <ProjectionFilter id={`${id}-new`} flat={!scene.globe} />
          </defs>
        </svg>
      )}
    </>
  );
}
