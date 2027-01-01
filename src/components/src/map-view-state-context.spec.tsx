// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {startTransition, useContext, useLayoutEffect} from 'react';
import {flushSync} from 'react-dom';
import {LinearInterpolator, WebMercatorViewport} from '@deck.gl/core';
// @ts-expect-error The repository's deck.gl type augmentation omits this export.
import {MapController} from '@deck.gl/core';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {receiveMapConfig, toggleSplitMapViewport, updateMap} from '@kepler.gl/actions';
import {GLOBE_MAX_LATITUDE, MapSplitMode} from '@kepler.gl/constants';
import {INITIAL_MAP_STATE, mapStateUpdaters} from '@kepler.gl/reducers';
import {MapState, Viewport} from '@kepler.gl/types';
import {cameraTransition} from './camera-navigation';
import {
  MapViewStateContext,
  MapViewStateContextProvider,
  MapViewStateContextType
} from './map-view-state-context';

const camera = {longitude: 10, latitude: 20, zoom: 6, bearing: 30, pitch: 45};

test('does not notify camera consumers on parent renders or a Redux echo of the live view', () => {
  const read = jest.fn();
  const Consumer = React.memo(() => {
    const {getInternalViewState, setInternalViewState} = useContext(MapViewStateContext);
    const view = getInternalViewState();
    read(view);
    return <button onClick={() => setInternalViewState(camera)}>{view.longitude}</button>;
  });
  const tree = (mapState: MapState) => (
    <MapViewStateContextProvider mapState={mapState}>
      <Consumer />
    </MapViewStateContextProvider>
  );
  const {rerender} = render(tree(INITIAL_MAP_STATE));
  expect(read).toHaveBeenCalledTimes(1);
  rerender(tree(INITIAL_MAP_STATE));
  expect(read).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button')).toHaveTextContent('10');
  expect(read).toHaveBeenCalledTimes(2);
  rerender(tree(mapStateUpdaters.updateMapUpdater(INITIAL_MAP_STATE, updateMap(camera))));
  expect(read).toHaveBeenCalledTimes(2);
  rerender(tree({...INITIAL_MAP_STATE, ...camera, longitude: 50}));
  expect(screen.getByRole('button')).toHaveTextContent('50');
  expect(read).toHaveBeenCalledTimes(3);
});

test('treats the debounced echo of a deck.gl controller view state as the live view', () => {
  // deck.gl's map controller reports controller-only keys beside the camera.
  const deckView = {
    ...camera,
    width: 800,
    height: 600,
    altitude: 1.5,
    position: [0, 0, 0],
    normalize: true,
    minPitch: 0,
    maxBounds: [
      [-Infinity, -90],
      [Infinity, 90]
    ]
  };
  const read = jest.fn();
  const Consumer = React.memo(() => {
    const {getInternalViewState, setInternalViewState} = useContext(MapViewStateContext);
    const view = getInternalViewState();
    read(view);
    return (
      <>
        <button onClick={() => setInternalViewState(deckView)}>pan</button>
        <button onClick={() => setInternalViewState({...deckView, longitude: 11})}>
          {view.longitude}
        </button>
      </>
    );
  });
  const tree = (mapState: MapState) => (
    <MapViewStateContextProvider mapState={mapState}>
      <Consumer />
    </MapViewStateContextProvider>
  );
  const {rerender} = render(tree(INITIAL_MAP_STATE));
  fireEvent.click(screen.getByText('pan'));
  expect(read).toHaveBeenCalledTimes(2);

  // map-container propagates the live view through onViewPortChange with a primary transition.
  // deck.gl's nested default maxBounds is not kepler's flat Viewport bounds.
  const echo = mapStateUpdaters.updateMapUpdater(
    INITIAL_MAP_STATE,
    updateMap({...deckView, transitionDuration: 300} as unknown as Viewport)
  );
  rerender(tree(echo));
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith(deckView);

  // The map state may keep its own bounds instead of deck.gl's default ones.
  rerender(tree({...echo, maxBounds: undefined}));
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith(deckView);

  // Navigation that continues after the echo still reaches the live view.
  fireEvent.click(screen.getByText('10'));
  expect(screen.getByText('11')).toBeInTheDocument();
});

test.each([
  ['a single map', 0, bounded => bounded],
  [
    'an unsynced Dual view',
    1,
    bounded => ({
      ...bounded,
      isSplit: true,
      isViewportSynced: false,
      splitMapViewports: [camera, {...camera, maxBounds: bounded.maxBounds}]
    })
  ]
])('gives deck.gl a camera its controller accepts for %s with maxBounds', (_name, index, build) => {
  let view: any;
  const Consumer = () => {
    view = useContext(MapViewStateContext).getInternalViewState(index);
    return null;
  };
  const mapState = build({...INITIAL_MAP_STATE, ...camera, maxBounds: [5, 15, 15, 25]});
  render(
    <MapViewStateContextProvider mapState={mapState as MapState}>
      <Consumer />
    </MapViewStateContextProvider>
  );
  const {ControllerState} = new MapController({} as any);
  const controllerState = new ControllerState({
    ...view,
    width: 800,
    height: 600,
    makeViewport: props => new WebMercatorViewport(props)
  } as any);

  expect(controllerState.getViewportProps()).toEqual(expect.objectContaining(camera));
});

test('updates live camera routing when split viewport synchronization changes', () => {
  const left = {...INITIAL_MAP_STATE, ...camera};
  const right = {...left, longitude: 100};
  const Consumer = React.memo(() => {
    const {getInternalViewState, setInternalViewState} = useContext(MapViewStateContext);
    return (
      <button onClick={() => setInternalViewState({...camera, longitude: 150}, 1)}>
        {getInternalViewState(0).longitude},{getInternalViewState(1).longitude}
      </button>
    );
  });
  const tree = (isViewportSynced: boolean) => (
    <MapViewStateContextProvider
      mapState={{
        ...left,
        isSplit: true,
        isViewportSynced,
        splitMapViewports: [left, right]
      }}
    >
      <Consumer />
    </MapViewStateContextProvider>
  );
  const {rerender} = render(tree(false));
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button')).toHaveTextContent('10,150');
  rerender(tree(true));
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button')).toHaveTextContent('150,150');
});

function observePanes() {
  const readCamera = jest.fn();
  const readController = jest.fn<void, [MapViewStateContextType['setInternalViewState']]>();
  function Pane({index}: {index: number}) {
    const {getInternalViewState, setInternalViewState} = useContext(MapViewStateContext);
    useLayoutEffect(() => {
      readCamera(index, getInternalViewState(index));
      if (index === 0) readController(setInternalViewState);
    });
    return null;
  }

  const tree = (mapState: MapState) => (
    <MapViewStateContextProvider mapState={mapState}>
      <Pane index={0} />
      {mapState.isSplit && <Pane index={1} />}
    </MapViewStateContextProvider>
  );
  return {tree, readCamera, readController};
}

test.each([true, false])('mounts saved Dual view cameras when sync is %s', isViewportSynced => {
  const {tree, readCamera} = observePanes();
  const {rerender} = render(tree(INITIAL_MAP_STATE));
  const left = {...camera, width: 400, height: 600};
  const right = {...left, longitude: 100, zoom: 9};
  const mapState: MapState = {
    ...INITIAL_MAP_STATE,
    ...camera,
    isSplit: true,
    mapSplitMode: MapSplitMode.DUAL_MAP,
    isViewportSynced,
    splitMapViewports: isViewportSynced ? [] : [left, right]
  };
  const saved = mapStateUpdaters.receiveMapConfigUpdater(
    INITIAL_MAP_STATE,
    receiveMapConfig({mapState}, {})
  );

  readCamera.mockClear();
  rerender(tree(saved));

  expect(readCamera).toHaveBeenNthCalledWith(1, 0, expect.objectContaining(camera));
  expect(readCamera).toHaveBeenNthCalledWith(
    2,
    1,
    expect.objectContaining(isViewportSynced ? camera : right)
  );
});

test('a queued camera update cannot replace a newly loaded saved Dual camera', () => {
  const {tree, readCamera, readController} = observePanes();
  const old = {
    ...INITIAL_MAP_STATE,
    isSplit: true,
    mapSplitMode: MapSplitMode.DUAL_MAP,
    isViewportSynced: true
  };
  const {rerender} = render(tree(old));
  const [[updateOldCamera]] = readController.mock.calls;
  const saved = mapStateUpdaters.receiveMapConfigUpdater(
    old,
    receiveMapConfig({mapState: {...old, ...camera}}, {})
  );

  readCamera.mockClear();
  act(() => {
    startTransition(() => updateOldCamera({...old, longitude: -130}));
    flushSync(() => rerender(tree(saved)));
  });

  expect(readCamera).toHaveBeenNthCalledWith(1, 0, expect.objectContaining(camera));
  expect(readCamera).toHaveBeenLastCalledWith(1, expect.objectContaining(camera));

  act(() => updateOldCamera({...old, longitude: -160}));
  expect(readCamera).toHaveBeenLastCalledWith(1, expect.objectContaining(camera));

  const [updateSavedCamera] = readController.mock.lastCall!;
  const movedCamera = {...camera, longitude: 30};
  act(() => updateSavedCamera(movedCamera));
  expect(readCamera).toHaveBeenLastCalledWith(1, expect.objectContaining(movedCamera));
});

function setup() {
  const read = jest.fn();
  function Consumer() {
    const {getInternalViewState, setInternalViewState} = useContext(MapViewStateContext);
    read(getInternalViewState());
    return (
      <button type="button" onClick={() => setInternalViewState(camera)}>
        Move map
      </button>
    );
  }
  const tree = (mapState: MapState) => (
    <MapViewStateContextProvider mapState={mapState}>
      <Consumer />
    </MapViewStateContextProvider>
  );
  const {rerender} = render(tree(INITIAL_MAP_STATE));
  return {read, sync: (mapState: MapState) => rerender(tree(mapState))};
}

test('passes bookmark transition settings through the provider to the map consumer', () => {
  const {read, sync} = setup();
  const viewport = cameraTransition(camera);
  sync(mapStateUpdaters.updateMapUpdater(INITIAL_MAP_STATE, updateMap(viewport)));
  expect(read.mock.lastCall[0]).toMatchObject(viewport);
  expect(read.mock.lastCall[0].transitionInterpolator).toBe(viewport.transitionInterpolator);
});

test('preserves an explicit zero-duration update and removes absent transition settings', () => {
  const {read, sync} = setup();
  const animated = mapStateUpdaters.updateMapUpdater(
    INITIAL_MAP_STATE,
    updateMap(cameraTransition(camera))
  );
  sync(animated);
  sync(
    mapStateUpdaters.updateMapUpdater(
      animated,
      updateMap({...camera, zoom: 8, transitionDuration: 0})
    )
  );
  expect(read.mock.lastCall[0]).toMatchObject({zoom: 8, transitionDuration: 0});
  sync({...INITIAL_MAP_STATE, ...camera, zoom: 9});
  expect(read.mock.lastCall[0].transitionDuration).toBeUndefined();
  expect(read.mock.lastCall[0].transitionInterpolator).toBeUndefined();
});

test('acknowledging the current live view does not restart a saved transition', () => {
  const {read, sync} = setup();
  fireEvent.click(screen.getByRole('button', {name: 'Move map'}));
  sync(mapStateUpdaters.updateMapUpdater(INITIAL_MAP_STATE, updateMap(cameraTransition(camera))));
  expect(read.mock.lastCall[0]).toEqual(camera);
});

test.each([false, true])(
  'split pane navigation preserves the other center and respects zoom lock %s',
  isZoomLocked => {
    const left = {...camera, width: 400, height: 600};
    const right = {...left, longitude: 100, zoom: 9};
    let state = {
      ...INITIAL_MAP_STATE,
      ...right,
      isSplit: true,
      isViewportSynced: false,
      isZoomLocked,
      splitMapViewports: [left, right]
    };
    const read = jest.fn();
    function Consumer() {
      const {getInternalViewState} = useContext(MapViewStateContext);
      read([getInternalViewState(0), getInternalViewState(1)]);
      return null;
    }
    const tree = () => (
      <MapViewStateContextProvider mapState={state}>
        <Consumer />
      </MapViewStateContextProvider>
    );
    const {rerender} = render(tree());
    expect(read.mock.lastCall[0][0].longitude).toBe(10);
    expect(read.mock.lastCall[0][1].longitude).toBe(100);
    state = mapStateUpdaters.updateMapUpdater(
      state,
      updateMap({...camera, longitude: 150, zoom: 12, transitionDuration: 0}, 1)
    ) as typeof state;
    rerender(tree());
    expect(read.mock.lastCall[0][0]).toMatchObject({longitude: 10, zoom: isZoomLocked ? 12 : 6});
    expect(read.mock.lastCall[0][1]).toMatchObject({
      longitude: 150,
      zoom: 12,
      transitionDuration: 0
    });
  }
);

test.each([false, true])(
  'live split pane navigation updates the other pane zoom when zoom lock is %s',
  isZoomLocked => {
    const left = {...camera, width: 400, height: 600};
    const right = {...left, longitude: 100, zoom: 9};
    let state: MapState = {
      ...INITIAL_MAP_STATE,
      ...right,
      isSplit: true,
      isViewportSynced: false,
      isZoomLocked,
      splitMapViewports: [left, right]
    };
    const read = jest.fn();
    const moved = {...right, longitude: 150, zoom: 12};
    const Consumer = React.memo(() => {
      const {getInternalViewState, setInternalViewState} = useContext(MapViewStateContext);
      read([getInternalViewState(0), getInternalViewState(1)]);
      return <button onClick={() => setInternalViewState(moved, 1)}>Zoom right pane</button>;
    });
    const tree = () => (
      <MapViewStateContextProvider mapState={state}>
        <Consumer />
      </MapViewStateContextProvider>
    );
    const {rerender} = render(tree());
    fireEvent.click(screen.getByRole('button'));

    // The other pane follows before the debounced Redux update arrives.
    const [live0, live1] = read.mock.lastCall[0];
    expect(live0).toEqual({...left, zoom: isZoomLocked ? 12 : 6});
    expect(live1).toBe(moved);

    // The Redux update that applies the same zoom lock is recognized as an echo.
    const renders = read.mock.calls.length;
    state = mapStateUpdaters.updateMapUpdater(state, updateMap(moved, 1));
    rerender(tree());
    expect(read).toHaveBeenCalledTimes(renders);
    expect(read.mock.lastCall[0][0]).toBe(live0);
  }
);

test('locked zoom follows the frames of an animated zoom, not its final zoom', () => {
  const left = {...camera, width: 400, height: 600};
  const right = {...left, longitude: 100, zoom: 9};
  const state: MapState = {
    ...INITIAL_MAP_STATE,
    ...right,
    isSplit: true,
    isViewportSynced: false,
    isZoomLocked: true,
    splitMapViewports: [left, right]
  };
  // deck.gl reports a double-click or keyboard zoom as its final view with a transition,
  // then reports each frame of that transition.
  const request = {
    ...right,
    zoom: 10,
    transitionDuration: 300,
    transitionInterpolator: new LinearInterpolator()
  };
  const frame = {...right, zoom: 9.5};
  const read = jest.fn();
  function Consumer() {
    const {getInternalViewState, setInternalViewState} = useContext(MapViewStateContext);
    read([getInternalViewState(0).zoom, getInternalViewState(1).zoom]);
    return (
      <>
        <button onClick={() => setInternalViewState(request, 1)}>Request</button>
        <button onClick={() => setInternalViewState(frame, 1)}>Frame</button>
      </>
    );
  }
  render(
    <MapViewStateContextProvider mapState={state}>
      <Consumer />
    </MapViewStateContextProvider>
  );
  fireEvent.click(screen.getByText('Request'));
  expect(read.mock.lastCall[0]).toEqual([6, 10]);
  fireEvent.click(screen.getByText('Frame'));
  expect(read.mock.lastCall[0]).toEqual([9.5, 9.5]);
});

test.each([0, 1])('resyncs both panes after the last interaction in pane %s', mapIndex => {
  const left = {...camera, width: 400, height: 600};
  const right = {...left, longitude: 100, zoom: 9};
  let state: MapState = {
    ...INITIAL_MAP_STATE,
    ...[left, right][mapIndex],
    isSplit: true,
    isViewportSynced: false,
    splitMapViewports: [left, right]
  };
  const read = jest.fn();
  function Consumer() {
    const {getInternalViewState} = useContext(MapViewStateContext);
    read([getInternalViewState(0), getInternalViewState(1)]);
    return null;
  }
  const tree = () => (
    <MapViewStateContextProvider mapState={state}>
      <Consumer />
    </MapViewStateContextProvider>
  );
  const {rerender} = render(tree());
  expect(read.mock.lastCall[0]).toEqual([left, right]);
  state = mapStateUpdaters.toggleSplitMapViewportUpdater(
    state,
    toggleSplitMapViewport({isViewportSynced: true})
  );
  rerender(tree());
  expect(read.mock.lastCall[0][0]).toMatchObject([left, right][mapIndex]);
  expect(read.mock.lastCall[0][1]).toBe(read.mock.lastCall[0][0]);
});

test('globe bookmarks animate with finite geographic frames near the poles', () => {
  const target = {...camera, latitude: 89, longitude: -179};
  const viewport = cameraTransition(target, {
    ...INITIAL_MAP_STATE,
    globe: {...INITIAL_MAP_STATE.globe!, enabled: true}
  });
  expect(viewport.transitionDuration).toBe(1000);
  expect(viewport.transitionInterpolator).toBeInstanceOf(LinearInterpolator);
  expect(viewport).toMatchObject({latitude: GLOBE_MAX_LATITUDE, pitch: 0, bearing: 0});
  const interpolator = viewport.transitionInterpolator!;
  // The globe controller adjusts -179 to 181 for shortest-path dateline travel.
  const {start, end} = interpolator.initializeProps(
    {...viewport, longitude: 179, latitude: GLOBE_MAX_LATITUDE - 1},
    {...viewport, longitude: 181}
  );
  const frame = interpolator.interpolateProps(start, end, 0.5);
  expect(frame.longitude).toBe(180);
  expect(frame.latitude).toBe(GLOBE_MAX_LATITUDE - 0.5);
  expect(Object.values(frame).every(Number.isFinite)).toBe(true);
  expect(target).toEqual({...camera, latitude: 89, longitude: -179});
});
