// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {lazy} from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

import {
  aiAssistantReducer,
  setMapBoundary,
  SET_SCREEN_CAPTURED,
  SET_START_SCREEN_CAPTURE
} from '../../../../examples/demo-app/src/ai-assistant/state';
import LazyBoundary from '../../../../examples/demo-app/src/components/lazy-boundary';
import AiAssistantControlFactory from '../../../../examples/demo-app/src/components/map-control/ai-assistant-control';

const MapControlTooltip = ({children}) => <>{children}</>;
const AiAssistantControl = AiAssistantControlFactory(MapControlTooltip as any);

const renderControl = (aiAssistant, onToggleMapControl = jest.fn()) => {
  renderWithTheme(
    <IntlWrapper>
      <AiAssistantControl
        mapControls={{aiAssistant} as any}
        onToggleMapControl={onToggleMapControl}
      />
    </IntlWrapper>
  );
  return onToggleMapControl;
};

describe('demo app AI assistant before the panel is loaded', () => {
  test('stores what the panel reads and dispatches', () => {
    let state = aiAssistantReducer(undefined, {type: '@@INIT'});
    expect(state).toEqual({screenshotToAsk: {startScreenCapture: false, screenCaptured: ''}});

    state = aiAssistantReducer(state, setMapBoundary([-122, 38], [-121, 37]));
    state = aiAssistantReducer(state, {type: SET_SCREEN_CAPTURED, payload: 'image'});
    expect(state).toEqual({
      screenshotToAsk: {startScreenCapture: false, screenCaptured: 'image'},
      keplerGl: {mapBoundary: {nw: [-122, 38], se: [-121, 37]}}
    });

    state = aiAssistantReducer(state, {type: SET_START_SCREEN_CAPTURE, payload: true});
    expect(state.screenshotToAsk).toEqual({startScreenCapture: true, screenCaptured: ''});
  });

  test('the map control toggles the assistant panel', () => {
    const onToggleMapControl = renderControl({show: true, active: false});
    fireEvent.click(screen.getByRole('button'));
    expect(onToggleMapControl).toHaveBeenCalledWith('aiAssistant');
  });

  test('the map control is not rendered when it is hidden', () => {
    renderControl({show: false, active: false});
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('demo app LazyBoundary', () => {
  test('renders the panel once it is loaded', async () => {
    const Panel = lazy(async () => ({default: () => <p>Panel</p>}));
    renderWithTheme(
      <LazyBoundary message="Failed">
        <Panel />
      </LazyBoundary>
    );
    expect(await screen.findByText('Panel')).toBeInTheDocument();
  });

  test('keeps the rest of the app when the panel cannot be loaded', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const Panel = lazy(() => Promise.reject(new Error('Failed to fetch module')));
    renderWithTheme(
      <>
        <p>Map</p>
        <LazyBoundary message="Reload the page">
          <Panel />
        </LazyBoundary>
      </>
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Reload the page');
    expect(screen.getByText('Map')).toBeInTheDocument();
    consoleError.mockRestore();
  });
});
