// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState, useMemo, createContext} from 'react';
import isEqual from 'es-toolkit/compat/isEqual';
import omit from 'es-toolkit/compat/omit';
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

function hasIndependentViewports(mapState: MapState): boolean {
  return Boolean(
    mapState.isSplit && !mapState.isViewportSynced && mapState.splitMapViewports?.length
  );
}

/** The Redux camera of each pane, with every key a controller echo wrote back. */
function getExternalCameras(mapState: MapState): object[] {
  return hasIndependentViewports(mapState) ? mapState.splitMapViewports : [mapState];
}

/**
 * Redux keeps `maxBounds` as [west, south, east, north] and its reducer enforces them. deck.gl
 * reads bounds as [[west, south], [east, north]] and throws on the flat form.
 */
function withoutMaxBounds(viewport: object): MapViewState {
  return omit(viewport, 'maxBounds') as MapViewState;
}

function getExternalViewStates(mapState: MapState): MapViewState[] {
  if (hasIndependentViewports(mapState)) {
    return mapState.splitMapViewports.map(withoutMaxBounds);
  }

  // External navigation also carries transient deck.gl transition settings.
  return [
    withoutMaxBounds({
      ...pickViewportPropsFromMapState(mapState),
      ...pick(mapState, ['transitionDuration', 'transitionInterpolator'])
    })
  ];
}

/** Whether deck.gl will animate to this view state instead of applying it at once. */
function isAnimatedViewState(viewState?: MapViewState): boolean {
  const duration = viewState?.transitionDuration as number | 'auto' | undefined;
  return Boolean(
    viewState?.transitionInterpolator && (duration === 'auto' || (duration ?? 0) > 0)
  );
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
  const {isSplit, isViewportSynced, isZoomLocked} = mapState;
  const [cameraState, setCameraState] = useState(() => ({
    externalState: mapState,
    viewStates: getExternalViewStates(mapState),
    revision: 0
  }));
  const {externalState, viewStates, revision} = cameraState;

  if (externalState !== mapState) {
    const externalCameras = getExternalCameras(mapState);
    // Recognize a Redux echo of the live view. Compare the raw Redux camera, which keeps the
    // controller-only keys deck.gl sends (altitude, position, ...). Ignore transition settings,
    // and `maxBounds`: it limits the camera rather than placing it, and Redux may not store
    // deck.gl's default form of it.
    const isEcho = (camera: object, index: number) => {
      const cameraKeys = Object.keys(viewStates[index] ?? {}).filter(
        key => !key.startsWith('transition') && key !== 'maxBounds'
      );
      return isEqual(pick(camera, cameraKeys), pick(viewStates[index], cameraKeys));
    };
    const cameraChanged =
      externalState.mapSplitMode !== mapState.mapSplitMode ||
      externalState.isSplit !== isSplit ||
      externalState.isViewportSynced !== isViewportSynced ||
      externalCameras.length !== viewStates.length ||
      !externalCameras.every(isEcho);
    const nextViews = cameraChanged ? getExternalViewStates(mapState) : viewStates;

    // Synchronize during render so newly mounted panes receive the saved camera immediately.
    setCameraState({
      externalState: mapState,
      viewStates: nextViews,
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
            const zoom = newViewState?.zoom;
            // Zoom lock is also applied by the debounced `updateMap` reducer; mirror it here so the
            // other pane follows every frame instead of waiting for that Redux round trip.
            // An animated request carries the final zoom before its frames; mirror only the frames
            // so the other pane does not jump to the end and back.
            const mirrorZoom =
              isZoomLocked && zoom !== undefined && !isAnimatedViewState(newViewState);
            const nextViews = previous.viewStates.map(view =>
              mirrorZoom && view && view.zoom !== zoom
                ? {...view, zoom}
                : view
            );
            nextViews[index] = newViewState as MapViewState;
            return {...previous, viewStates: nextViews};
          }
          return {...previous, viewStates: [newViewState as MapViewState]};
        });
      }
    }),
    [viewStates, revision, isSplit, isViewportSynced, isZoomLocked, legendHighlight]
  );
  return <MapViewStateContext.Provider value={value}>{children}</MapViewStateContext.Provider>;
};
