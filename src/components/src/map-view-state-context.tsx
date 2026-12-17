// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState, useMemo, createContext} from 'react';
import isEqual from 'es-toolkit/compat/isEqual';
import pick from 'es-toolkit/compat/pick';
type MapViewState = {
  latitude: number;
  longitude: number;
  zoom: number;
  bearing?: number;
  pitch?: number;
  maxPitch?: number;
  minZoom?: number;
  maxZoom?: number;
  transitionDuration?: number;
  transitionInterpolator?: object;
};
import {pickViewportPropsFromMapState} from '@kepler.gl/reducers';

import {MapState} from '@kepler.gl/types';
import {useLegendHighlight} from './map/legend-highlight';

export type MapViewStateContextType = {
  legendHighlight?: ReturnType<typeof useLegendHighlight>;
  getInternalViewState: (index?: number) => MapViewState;
  setInternalViewState: (viewState?: MapViewState, index?: number) => void;
};

export const MapViewStateContext: React.Context<MapViewStateContextType> = createContext({
  getInternalViewState: () => ({latitude: 0, longitude: 0, zoom: 0}),
  setInternalViewState: () => {
    return;
  }
});

function getExternalViewStates(mapState: MapState): MapViewState[] {
  if (mapState.isSplit && !mapState.isViewportSynced && mapState.splitMapViewports?.length) {
    return mapState.splitMapViewports as MapViewState[];
  }

  // External navigation also carries transient deck.gl transition settings.
  return [
    {
      ...pickViewportPropsFromMapState(mapState),
      ...pick(mapState, ['transitionDuration', 'transitionInterpolator'])
    } as MapViewState
  ];
}

/**
 * This context provider is used to localize the map view state so
 * that changes to the map view state do not affect the rest of the app,
 * mainly to prevent issues we experienced with basemap/deck viewport syncing.
 */

export const MapViewStateContextProvider = ({
  mapState,
  children
}: {
  mapState: MapState;
  children: React.ReactNode;
}) => {
  const {isSplit, isViewportSynced} = mapState;
  const [cameraState, setCameraState] = useState(() => ({
    externalState: mapState,
    viewStates: getExternalViewStates(mapState),
    revision: 0
  }));
  const {externalState, viewStates, revision} = cameraState;

  if (externalState !== mapState) {
    const nextViews = getExternalViewStates(mapState);
    // Ignore transition settings when recognizing a Redux echo of the live view.
    const cameraKeys = Object.keys(viewStates[0] ?? {}).filter(
      key => !key.startsWith('transition')
    );
    const cameraChanged =
      externalState.mapSplitMode !== mapState.mapSplitMode ||
      externalState.isSplit !== isSplit ||
      externalState.isViewportSynced !== isViewportSynced ||
      nextViews.length !== viewStates.length ||
      nextViews.some(
        (view, index) => !isEqual(pick(view, cameraKeys), pick(viewStates[index], cameraKeys))
      );

    // Synchronize during render so newly mounted panes receive the saved camera immediately.
    setCameraState({
      externalState: mapState,
      viewStates: cameraChanged ? nextViews : viewStates,
      revision: cameraChanged ? revision + 1 : revision
    });
  }

  const legendHighlight = useLegendHighlight();
  const value = useMemo<MapViewStateContextType>(
    () => ({
      legendHighlight,
      getInternalViewState: (index = 0) => viewStates[index] ?? viewStates[0],
      setInternalViewState: (newViewState, index = 0) => {
        setCameraState(previous => {
          // Controllers can deliver an update after a different saved camera has been installed.
          if (previous.revision !== revision) return previous;
          if (isSplit && !isViewportSynced) {
            const nextViews = [...previous.viewStates];
            nextViews[index] = newViewState as MapViewState;
            return {...previous, viewStates: nextViews};
          }
          return {...previous, viewStates: [newViewState as MapViewState]};
        });
      }
    }),
    [viewStates, revision, isSplit, isViewportSynced, legendHighlight]
  );
  return <MapViewStateContext.Provider value={value}>{children}</MapViewStateContext.Provider>;
};
