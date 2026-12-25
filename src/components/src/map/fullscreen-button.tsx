// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {ComponentType, useCallback, useContext, useEffect, useState} from 'react';
import Console from 'global/console';
import {useIntl} from 'react-intl';

import {MapControls} from '@kepler.gl/types';
import {getApplicationConfig} from '@kepler.gl/utils';

import {Collapse, Expand} from '../common/icons';
import {MapControlButton} from '../common/styled-components';
import {RootContext} from '../context';
import MapControlTooltipFactory from './map-control-tooltip';

interface FullscreenButtonIcons {
  enter: ComponentType<any>;
  exit: ComponentType<any>;
}

export type FullscreenButtonProps = {
  mapControls?: MapControls;
  isExport?: boolean;
  actionIcons?: Partial<FullscreenButtonIcons>;
};

// Inside a shadow root, `document.fullscreenElement` is the shadow host, so ask the closest root.
const isElementFullscreen = (element?: HTMLElement | null) =>
  Boolean(element) &&
  (element?.getRootNode() as Document | ShadowRoot).fullscreenElement === element;

FullscreenButtonFactory.deps = [MapControlTooltipFactory];

function FullscreenButtonFactory(MapControlTooltip: ReturnType<typeof MapControlTooltipFactory>) {
  const defaultActionIcons = {
    enter: Expand,
    exit: Collapse
  };

  const FullscreenButton: React.FC<FullscreenButtonProps> = ({
    mapControls,
    isExport,
    actionIcons: customActionIcons
  }) => {
    const intl = useIntl();
    const root = useContext(RootContext);
    const [isSupported, setIsSupported] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
      // The root can be in another document than this script, for example in an iframe portal.
      const ownerDocument = root?.current?.ownerDocument;
      setIsSupported(Boolean(ownerDocument?.fullscreenEnabled));
      // Full screen can also end outside of this button, for example with the Esc key.
      const update = () => setIsFullscreen(isElementFullscreen(root?.current));
      update();
      ownerDocument?.addEventListener('fullscreenchange', update);
      return () => ownerDocument?.removeEventListener('fullscreenchange', update);
    }, [root]);

    const onClick = useCallback(async () => {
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

    if (
      !getApplicationConfig().enableFullscreenControl ||
      !mapControls?.fullscreen?.show ||
      isExport ||
      !isSupported
    ) {
      return null;
    }

    const actionIcons = {...defaultActionIcons, ...customActionIcons};
    const Icon = isFullscreen ? actionIcons.exit : actionIcons.enter;
    const message = isFullscreen ? 'tooltip.exitFullscreen' : 'tooltip.enterFullscreen';

    return (
      <MapControlTooltip id="toggle-fullscreen" message={message}>
        <MapControlButton
          type="button"
          className="toggle-fullscreen"
          onClick={onClick}
          active={isFullscreen}
          aria-label={intl.formatMessage({id: message})}
        >
          <Icon height="18px" />
        </MapControlButton>
      </MapControlTooltip>
    );
  };

  FullscreenButton.displayName = 'FullscreenButton';
  return React.memo(FullscreenButton);
}

export default FullscreenButtonFactory;
