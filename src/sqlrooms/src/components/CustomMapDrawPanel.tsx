// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// SPDX-License-Identifier: MIT
// Copyright SQLRooms Contributors and contributors to the kepler.gl project

import React, {useCallback} from 'react';
import {MapDrawPanelFactory} from '@kepler.gl/components';
import type {MapDrawPanelProps} from '@kepler.gl/components';
import {uiStateUpdaters} from '@kepler.gl/reducers';
import {XIcon} from 'lucide-react';
import {Button} from '@sqlrooms/ui';

CustomMapDrawPanelFactory.deps = MapDrawPanelFactory.deps;

export function CustomMapDrawPanelFactory(...deps: Parameters<typeof MapDrawPanelFactory>) {
  // Get the original MapDrawPanel component
  const OriginalMapDrawPanel = MapDrawPanelFactory(...deps);

  const CustomMapDrawPanel: React.FC<MapDrawPanelProps> = React.memo(props => {
    const {mapControls, onToggleMapControl} = props;
    // The draw toolbar is hidden while a menu covers it, so its close button is too.
    const isToolbarShown =
      mapControls?.mapDraw?.active &&
      !uiStateUpdaters.MUTUALLY_EXCLUSIVE_MAP_CONTROLS.some(id => mapControls?.[id]?.active);

    const onToggleMenuPanel = useCallback(
      () => onToggleMapControl('mapDraw'),
      [onToggleMapControl]
    );

    if (!mapControls?.mapDraw?.show) {
      return null;
    }

    return (
      <div className="map-draw-controls" style={{position: 'relative'}}>
        <OriginalMapDrawPanel {...props} />
        {isToolbarShown && (
          <Button
            variant="ghost"
            size="xs"
            className="border-border bg-background hover:bg-accent absolute z-50 h-6 w-6 rounded-full border p-0 shadow-sm"
            style={{left: '-35px', top: '-20px'}}
            aria-label="Close draw panel"
            onClick={e => {
              e.preventDefault();
              e.stopPropagation();
              onToggleMenuPanel();
            }}
          >
            <XIcon className="h-3 w-3" />
          </Button>
        )}
      </div>
    );
  });

  CustomMapDrawPanel.displayName = 'CustomMapDrawPanel';
  return CustomMapDrawPanel;
}
