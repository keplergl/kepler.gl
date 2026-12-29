// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Startup copy of the reducer and actions in `@openassistant/kepler-assistant`. The package
// ships as one module, so importing them from it would load the whole assistant with the app.
// The action types and state shape must match the package: the panel, loaded on demand,
// dispatches these actions and reads this state.

export const SET_START_SCREEN_CAPTURE = '@@openassistant/SET_START_SCREEN_CAPTURE';
export const SET_SCREEN_CAPTURED = '@@openassistant/SET_SCREEN_CAPTURED';
export const SET_MAP_BOUNDARY = '@@openassistant/SET_MAP_BOUNDARY';

type Coordinate = [number, number];

export type AiAssistantState = {
  screenshotToAsk: {
    startScreenCapture: boolean;
    screenCaptured: string;
  };
  keplerGl?: {
    mapBoundary?: {nw: Coordinate; se: Coordinate};
  };
};

const initialState: AiAssistantState = {
  screenshotToAsk: {
    startScreenCapture: false,
    screenCaptured: ''
  }
};

export function setMapBoundary(nw: Coordinate, se: Coordinate) {
  return {type: SET_MAP_BOUNDARY, payload: {nw, se}};
}

export function aiAssistantReducer(
  state: AiAssistantState = initialState,
  action: {type: string; payload?: any}
): AiAssistantState {
  switch (action.type) {
    case SET_START_SCREEN_CAPTURE:
      return {
        ...state,
        screenshotToAsk: {startScreenCapture: action.payload, screenCaptured: ''}
      };
    case SET_SCREEN_CAPTURED:
      return {
        ...state,
        screenshotToAsk: {...state.screenshotToAsk, screenCaptured: action.payload}
      };
    case SET_MAP_BOUNDARY:
      return {...state, keplerGl: {...state.keplerGl, mapBoundary: action.payload}};
    default:
      return state;
  }
}
