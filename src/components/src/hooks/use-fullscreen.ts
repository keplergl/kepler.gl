// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {useCallback, useContext, useEffect, useState} from 'react';
import Console from 'global/console';

import {RootContext} from '../context';

// Inside a shadow root, `document.fullscreenElement` is the shadow host, so ask the closest root.
const isElementFullscreen = (element?: HTMLElement | null) =>
  Boolean(element) &&
  (element?.getRootNode() as Document | ShadowRoot).fullscreenElement === element;

/** Tracks and toggles full screen of the kepler.gl root element. */
export default function useFullscreen() {
  const root = useContext(RootContext);
  const [isSupported, setIsSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    // The root can be in another document than this script, for example in an iframe portal.
    const ownerDocument = root?.current?.ownerDocument;
    setIsSupported(Boolean(ownerDocument?.fullscreenEnabled));
    // Full screen can also end without `toggleFullscreen`, for example with the Esc key.
    const update = () => setIsFullscreen(isElementFullscreen(root?.current));
    update();
    ownerDocument?.addEventListener('fullscreenchange', update);
    return () => ownerDocument?.removeEventListener('fullscreenchange', update);
  }, [root]);

  const toggleFullscreen = useCallback(async () => {
    const element = root?.current;
    if (!element) {
      return;
    }
    try {
      if (isElementFullscreen(element)) {
        await element.ownerDocument.exitFullscreen();
      } else {
        await element.requestFullscreen();
      }
    } catch (error) {
      Console.warn('Could not toggle full screen', error);
    }
  }, [root]);

  return {isSupported, isFullscreen, toggleFullscreen};
}
