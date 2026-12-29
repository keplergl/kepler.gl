// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as DeckCore from '@deck.gl/core';
import {GLOBE_MAX_LATITUDE} from '@kepler.gl/constants';
import {KeplerGlobeView} from './globe-view';

const GlobeViewport = (DeckCore as any)._GlobeViewport;
const makeViewport = (props: any) => new GlobeViewport(props);
const base = {
  width: 800,
  height: 600,
  longitude: 0,
  latitude: 0,
  zoom: 0,
  minZoom: -3,
  maxZoom: 18
};

function createState(overrides = {}) {
  const Controller = new KeplerGlobeView().ControllerType;
  const controller = new Controller({makeViewport});
  return new controller.ControllerState({...base, ...overrides, makeViewport});
}

function visualScale(state: any) {
  return makeViewport(state.getViewportProps()).scale;
}

describe('globe navigation', () => {
  afterEach(() => jest.restoreAllMocks());

  test('keeps the globe projection on both sides of the high-zoom boundary', () => {
    const view = new KeplerGlobeView();
    for (const zoom of [0, 12, 13, 18]) {
      const viewport = view.makeViewport({width: 800, height: 600, viewState: {...base, zoom}});
      expect(viewport).toBeInstanceOf(GlobeViewport);
    }
  });

  test('honors configured zoom bounds rather than forcing the sphere to fill the view', () => {
    const state = createState();
    const zoomedOut = state.zoom({pos: [400, 300], scale: 1 / 32});
    const zoomedIn = state.zoom({pos: [400, 300], scale: 2 ** 20});
    expect(zoomedOut.getViewportProps().zoom).toBe(-3);
    expect(zoomedIn.getViewportProps().zoom).toBe(18);
  });

  test('clamps the camera latitude while preserving the projected scale', () => {
    const state = createState({latitude: 88, zoom: 3});
    expect(state.getViewportProps().latitude).toBe(GLOBE_MAX_LATITUDE);
    expect(visualScale(state)).toBeCloseTo(makeViewport({...base, latitude: 88, zoom: 3}).scale);
  });

  test('applies zoom bounds at the rendered latitude when clamping a polar camera', () => {
    const state = createState({latitude: 88, zoom: 12, maxZoom: 16});
    expect(state.getViewportProps().latitude).toBe(GLOBE_MAX_LATITUDE);
    expect(visualScale(state)).toBeCloseTo(makeViewport({...base, latitude: 88, zoom: 12}).scale);
  });

  test('lets the camera center above 75° up to the latitude limit', () => {
    const state = createState({latitude: 80, zoom: 3});
    expect(state.getViewportProps().latitude).toBe(80);
  });

  test('starts a drag without a camera jump and preserves visual scale during pan', () => {
    const initial = createState({zoom: 3});
    const started = initial.panStart({pos: [420, 310]});
    const still = started.pan({pos: [420, 310]});
    expect(still.getViewportProps().longitude).toBeCloseTo(0);
    expect(still.getViewportProps().latitude).toBeCloseTo(0);
    const moved = started.pan({pos: [450, 335]});
    expect(moved.getViewportProps().longitude).not.toBe(0);
    expect(visualScale(moved)).toBeCloseTo(visualScale(initial));
    expect(moved.panEnd().getState().startPanLngLat).toBeNull();
  });

  test('freezes off-globe dragging and anchors at the point where the cursor enters', () => {
    const initial = createState();
    const outside = initial.panStart({pos: [0, 0]});
    expect(outside.getState().startPanLngLat).toBe(false);
    expect(outside.pan({pos: [10, 10]})).toBe(outside);
    const entered = outside.pan({pos: [400, 300]});
    expect(entered.getViewportProps()).toEqual(initial.getViewportProps());
    expect(entered.getState().startPanLngLat).toEqual(expect.any(Array));
    const moved = entered.pan({pos: [410, 300]});
    expect(moved.getViewportProps().longitude).not.toBe(0);
    expect(moved.pan({pos: [0, 0]})).toBe(moved);
  });

  test.each([GLOBE_MAX_LATITUDE, -GLOBE_MAX_LATITUDE])(
    'at %s° drags a point grabbed across the pole over the pole without flipping to the far side',
    latitude => {
      const initial = createState({latitude, zoom: 0.5});
      const viewport = makeViewport(initial.getViewportProps());
      const start = viewport.project([180, Math.sign(latitude) * 80]);
      const pole = viewport.project([0, Math.sign(latitude) * 90]);
      let state = initial.panStart({pos: start});
      // Drag toward the pole and half as far again past it.
      for (let step = 1; step <= 15; step++) {
        const previous = state.getViewportProps();
        state = state.pan({pos: [start[0], start[1] + ((pole[1] - start[1]) * step) / 10]});
        const props = state.getViewportProps();
        expect(Math.abs(props.longitude - previous.longitude)).toBeLessThan(10);
        expect(Math.abs(props.latitude - previous.latitude)).toBeLessThan(10);
        expect(Math.abs(props.latitude)).toBeLessThanOrEqual(GLOBE_MAX_LATITUDE);
        expect(visualScale(state)).toBeCloseTo(visualScale(initial), 6);
      }
      expect(state.getViewportProps()).toMatchObject({longitude: expect.closeTo(0, 6), latitude});

      // Turning back moves the view at once, away from the pole.
      const turnedBack = state.pan({pos: [start[0], start[1] + (pole[1] - start[1]) * 1.0]});
      expect(Math.abs(turnedBack.getViewportProps().latitude)).toBeLessThan(GLOBE_MAX_LATITUDE - 1);
    }
  );

  test.each([GLOBE_MAX_LATITUDE, -GLOBE_MAX_LATITUDE, 75])(
    'at %s° keeps the meridian when one pan event carries a point from across the pole to the center',
    latitude => {
      const initial = createState({latitude, zoom: 0});
      const start = makeViewport(initial.getViewportProps()).project([
        180,
        Math.sign(latitude) * 80
      ]);
      // Just short of the center, toward the pole, in a single event.
      const result = initial
        .panStart({pos: start})
        .pan({pos: [400, 300 + Math.sign(latitude) * 5]});
      expect(result.getViewportProps()).toMatchObject({
        longitude: expect.closeTo(0, 6),
        latitude: Math.sign(latitude) * GLOBE_MAX_LATITUDE
      });
    }
  );

  test.each([
    [{latitude: 0}, [400, 299], [400, 300]],
    [{latitude: 20}, [400, 300], [400, 301]],
    [{latitude: 0}, [401, 300], [396, 304]]
  ])('drags at %o from %o to %o near the screen center without flipping', (center, from, to) => {
    const initial = createState({...center, zoom: 0});
    const anchor = makeViewport(initial.getViewportProps()).unproject(from);
    const props = initial.panStart({pos: from}).pan({pos: to}).getViewportProps();
    const [x, y] = makeViewport(props).project(anchor);
    expect(Math.hypot(x - to[0], y - to[1])).toBeLessThan(0.1);
    expect(Math.abs(props.longitude)).toBeLessThan(10);
  });

  test('keeps a point grabbed across the pole under the cursor while dragging away from the pole', () => {
    const initial = createState({latitude: GLOBE_MAX_LATITUDE, zoom: 0.5});
    const anchor = [180, 80];
    const start = makeViewport(initial.getViewportProps()).project(anchor);
    const pos = [start[0], start[1] - 30];
    const moved = initial.panStart({pos: start}).pan({pos});
    const viewport = makeViewport(moved.getViewportProps());
    const [x, y] = viewport.project(anchor);
    expect(Math.hypot(x - pos[0], y - pos[1])).toBeLessThan(0.1);
    expect(viewport.longitude).toBeCloseTo(0, 6);
    expect(viewport.latitude).toBeLessThan(GLOBE_MAX_LATITUDE - 1);
  });

  test('does not pan without an anchor and clears pinch state at gesture end', () => {
    const initial = createState();
    expect(initial.pan({pos: [400, 300]})).toBe(initial);
    const pinch = initial.zoomStart({pos: [410, 300]});
    expect(pinch.getState().startZoomLngLat).toBeTruthy();
    const ended = pinch.zoomEnd();
    expect(ended.getState()).toMatchObject({startZoom: null, startZoomLngLat: null});
  });

  test('off-globe wheel bursts stay centered but a later on-globe burst can anchor', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const initial = createState();
    const outside = initial.zoom({pos: [0, 0], scale: 1.1});
    expect(outside.getViewportProps().longitude).toBe(0);
    now.mockReturnValue(1100);
    const suppressed = outside.zoom({pos: [420, 300], scale: 1.1});
    expect(suppressed.getViewportProps().longitude).toBe(0);
    now.mockReturnValue(1400);
    const anchored = suppressed.zoom({pos: [420, 300], scale: 1.1});
    expect(anchored.getViewportProps().longitude).not.toBe(0);
  });

  test.each([
    {longitude: 179, latitude: 47, zoom: 4, bearing: 20, pitch: 15},
    {longitude: -30, latitude: 0, zoom: 3, bearing: 0, pitch: 0}
  ])('keeps an off-center wheel anchor fixed through a round trip at %o', props => {
    const initial = createState(props);
    const pos = [610, 225];
    const anchor = makeViewport(initial.getViewportProps()).unproject(pos);
    let state = initial;
    for (const scale of [0.8, 0.625, 1.25, 1.6]) {
      const previousScale = visualScale(state);
      state = state.zoom({pos, scale});
      const viewport = makeViewport(state.getViewportProps());
      const [x, y] = viewport.project(anchor);
      expect(Math.hypot(x - pos[0], y - pos[1])).toBeLessThan(0.1);
      expect(viewport.scale / previousScale).toBeCloseTo(scale, 6);
    }
    expect(state.getViewportProps().longitude).toBeCloseTo(props.longitude, 6);
    expect(state.getViewportProps().latitude).toBeCloseTo(props.latitude, 6);
  });

  test.each([
    [70, 88],
    [GLOBE_MAX_LATITUDE, 87]
  ])('zooms out from %s° toward %s° on the same meridian', (latitude, anchorLatitude) => {
    const initial = createState({latitude, zoom: 2});
    const anchor = [0, anchorLatitude];
    const pos = makeViewport(initial.getViewportProps()).project(anchor);
    const result = initial.zoom({pos, scale: 0.8});
    const viewport = makeViewport(result.getViewportProps());
    expect(viewport.longitude).toBeCloseTo(0, 6);
    expect(viewport.project(anchor)[1]).toBeCloseTo(pos[1], 2);
    expect(viewport.scale / visualScale(initial)).toBeCloseTo(0.8, 6);
  });

  test.each([
    [GLOBE_MAX_LATITUDE, [180, 80]],
    [GLOBE_MAX_LATITUDE, [150, 85]],
    [70, [180, 82]],
    [-GLOBE_MAX_LATITUDE, [180, -80]]
  ])(
    'zooms in at %s° toward %o beyond the pole without flipping to the far side',
    (latitude, anchor) => {
      const initial = createState({latitude, zoom: 2});
      const pos = makeViewport(initial.getViewportProps()).project(anchor);
      let state = initial;
      for (let i = 0; i < 5; i++) {
        const previous = state.getViewportProps();
        state = state.zoom({pos, scale: 1.25});
        const props = state.getViewportProps();
        expect(Math.abs(props.longitude - previous.longitude)).toBeLessThan(10);
        expect(Math.abs(props.latitude - previous.latitude)).toBeLessThan(10);
        expect(Math.sign(props.latitude)).toBe(Math.sign(latitude));
        expect(makeViewport(props).scale / makeViewport(previous).scale).toBeCloseTo(1.25, 6);
      }
    }
  );

  test('keeps the camera side when a pinch midpoint moves past an anchor across the pole', () => {
    const initial = createState({latitude: GLOBE_MAX_LATITUDE, zoom: 2});
    const props = initial.getViewportProps();
    const anchor = [180, 80];
    const pinch = initial.zoomStart({pos: makeViewport(props).project(anchor)});
    // The nearest center that puts the anchor here is past the pole; the other
    // one is on the opposite meridian.
    const equatorViewport = makeViewport({
      ...props,
      longitude: 0,
      latitude: 0,
      zoom: props.zoom - Math.log2(Math.cos((GLOBE_MAX_LATITUDE * Math.PI) / 180))
    });
    expect(equatorViewport.scale).toBeCloseTo(visualScale(initial), 6);
    const pos = equatorViewport.project([0, 6]);
    const result = pinch.zoom({pos, scale: 1}).getViewportProps();
    expect(result.longitude).toBeCloseTo(0, 6);
    expect(result.latitude).toBeCloseTo(GLOBE_MAX_LATITUDE, 6);
  });

  test('keeps the center when a pinch midpoint on the globe cannot reach its anchor', () => {
    const initial = createState({latitude: 60, zoom: 2});
    const pinch = initial.zoomStart({pos: [400, 300]});
    // This visible point is farther east of the center meridian than any point at 60°N can be.
    const zoomed = makeViewport({...initial.getViewportProps(), zoom: 1});
    const pos = zoomed.project([60, 30]);
    const result = pinch.zoom({pos, scale: 0.5});
    expect(result.getViewportProps()).toMatchObject({latitude: 60, longitude: 0, zoom: 1});
  });

  test('keeps the initial pinch anchor under the moving midpoint at cumulative scales', () => {
    const initial = createState({longitude: 179, latitude: -45, zoom: 4});
    const startPos = [540, 230];
    const anchor = makeViewport(initial.getViewportProps()).unproject(startPos);
    expect(anchor[0]).toBeLessThan(0); // Across the dateline from the initial center.
    let state = initial.zoomStart({pos: startPos});
    for (const {scale, pos} of [
      {scale: 1.4, pos: [520, 225]},
      {scale: 0.7, pos: [550, 250]},
      {scale: 1, pos: startPos}
    ]) {
      state = state.zoom({pos, scale});
      const viewport = makeViewport(state.getViewportProps());
      const [x, y] = viewport.project(anchor);
      expect(Math.hypot(x - pos[0], y - pos[1])).toBeLessThan(0.1);
      expect(viewport.scale / visualScale(initial)).toBeCloseTo(scale, 6);
    }
  });

  test('zooms about the center when the smaller globe no longer reaches the cursor', () => {
    const initial = createState({longitude: 12, latitude: 0, zoom: 2});
    const pos = [550, 300];
    const anchor = makeViewport(initial.getViewportProps()).unproject(pos);
    expect(makeViewport(initial.getViewportProps()).project(anchor)[0]).toBeCloseTo(pos[0]);
    const result = initial.zoom({pos, scale: 0.25}).getViewportProps();
    expect(result).toMatchObject({longitude: 12, latitude: 0, zoom: 0});
  });
});
