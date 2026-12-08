// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import styled from 'styled-components';

const Surface = styled.div`
  position: absolute;
  inset: 0;

  &::view-transition-group(root) {
    animation-duration: 300ms;
  }
`;

// TypeScript's DOM library only declares the document-wide version.
type MapSurface = HTMLDivElement & {
  startViewTransition?: (update: () => Promise<void>) => ViewTransition;
};

type Props = React.PropsWithChildren<{
  globe: boolean;
  enabled: boolean;
  frameListener: React.MutableRefObject<((globe: boolean) => void) | null>;
  style: React.CSSProperties;
}>;

export default function GlobeViewTransition({
  globe,
  enabled,
  frameListener,
  children,
  style
}: Props) {
  const surface = useRef<MapSurface>(null);
  const [displayedGlobe, setDisplayedGlobe] = useState(globe);
  const committed = useRef({globe, children, style});
  // Keep the last committed scene until the browser captures its composited pixels.
  // DeckGL and the basemap keep their component identity across the handoff.
  const scene = displayedGlobe === globe ? {globe, children, style} : committed.current;
  useLayoutEffect(() => {
    committed.current = scene;
  });

  useLayoutEffect(() => {
    if (committed.current.globe === globe) return;
    const element = surface.current;
    if (
      !enabled ||
      !element?.startViewTransition ||
      element.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplayedGlobe(globe);
      return;
    }

    let cancelled = false;
    let finishFrame: (() => void) | undefined;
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
    });
    // A superseded or hidden transition can skip its animation.
    transition.ready.catch(() => undefined);
    return () => {
      cancelled = true;
      finishFrame?.();
      transition.skipTransition();
    };
  }, [globe, enabled, frameListener]);

  return (
    <Surface ref={surface} style={scene.style}>
      {scene.children}
    </Surface>
  );
}
