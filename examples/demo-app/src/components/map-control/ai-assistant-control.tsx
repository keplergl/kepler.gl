// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {ComponentType, useCallback} from 'react';

import {Icons, MapControlButton, MapControlTooltipFactory} from '@kepler.gl/components';
import {MapControls} from '@kepler.gl/types';

export type AiAssistantControlProps = {
  mapControls: MapControls;
  onToggleMapControl: (control: string) => void;
  actionIcons?: {aiAssistantIcon: ComponentType<any>};
};

const AiStar = ({height = '16px'}: {height?: string}) => (
  <Icons.Base
    height={height}
    viewBox="2 2 20 20"
    predefinedClassName="data-ex-icons-ai-assistant-star"
  >
    <g transform="scale(0.7)" style={{transformOrigin: 'center'}}>
      <path d="m12.594 23.258l-.012.002l-.071.035l-.02.004l-.014-.004l-.071-.036q-.016-.004-.024.006l-.004.01l-.017.428l.005.02l.01.013l.104.074l.015.004l.012-.004l.104-.074l.012-.016l.004-.017l-.017-.427q-.004-.016-.016-.018m.264-.113l-.014.002l-.184.093l-.01.01l-.003.011l.018.43l.005.012l.008.008l.201.092q.019.005.029-.008l.004-.014l-.034-.614q-.005-.019-.02-.022m-.715.002a.02.02 0 0 0-.027.006l-.006.014l-.034.614q.001.018.017.024l.015-.002l.201-.093l.01-.008l.003-.011l.018-.43l-.003-.012l-.01-.01z" />
      <path d="M9.107 5.448c.598-1.75 3.016-1.803 3.725-.159l.06.16l.807 2.36a4 4 0 0 0 2.276 2.411l.217.081l2.36.806c1.75.598 1.803 3.016.16 3.725l-.16.06l-2.36.807a4 4 0 0 0-2.412 2.276l-.081.216l-.806 2.361c-.598 1.75-3.016 1.803-3.724.16l-.062-.16l-.806-2.36a4 4 0 0 0-2.276-2.412l-.216-.081l-2.36-.806c-1.751-.598-1.804-3.016-.16-3.724l.16-.062l2.36-.806A4 4 0 0 0 8.22 8.025l.081-.216zM11 6.094l-.806 2.36a6 6 0 0 1-3.49 3.649l-.25.091l-2.36.806l2.36.806a6 6 0 0 1 3.649 3.49l.091.25l.806 2.36l.806-2.36a6 6 0 0 1 3.49-3.649l.25-.09l2.36-.807l-2.36-.806a6 6 0 0 1-3.649-3.49l-.09-.25zM19 2a1 1 0 0 1 .898.56l.048.117l.35 1.026l1.027.35a1 1 0 0 1 .118 1.845l-.118.048l-1.026.35l-.35 1.027a1 1 0 0 1-1.845.117l-.048-.117l-.35-1.026l-1.027-.35a1 1 0 0 1-.118-1.845l.118-.048l1.026-.35l.35-1.027A1 1 0 0 1 19 2" />
    </g>
  </Icons.Base>
);

const defaultActionIcons = {aiAssistantIcon: AiStar};

AiAssistantControlFactory.deps = [MapControlTooltipFactory];

// Same button as in `@openassistant/kepler-assistant`. Importing it from the package would
// load the whole assistant with the app, see ../../ai-assistant/state.ts.
export default function AiAssistantControlFactory(
  MapControlTooltip: ReturnType<typeof MapControlTooltipFactory>
): React.FC<AiAssistantControlProps> {
  const AiAssistantControl = ({
    mapControls,
    onToggleMapControl,
    actionIcons = defaultActionIcons
  }: AiAssistantControlProps) => {
    const onClick = useCallback(
      event => {
        event.preventDefault();
        onToggleMapControl('aiAssistant');
      },
      [onToggleMapControl]
    );

    if (!mapControls?.aiAssistant?.show) {
      return null;
    }

    const active = mapControls.aiAssistant.active;
    return (
      <MapControlTooltip
        id="show-ai-assistant"
        message={active ? 'tooltip.hideAiAssistantPanel' : 'tooltip.showAiAssistantPanel'}
      >
        <MapControlButton
          className="map-control-button toggle-ai-assistant"
          onClick={onClick}
          active={active}
        >
          <actionIcons.aiAssistantIcon height="22px" />
        </MapControlButton>
      </MapControlTooltip>
    );
  };

  return AiAssistantControl;
}
