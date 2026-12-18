// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  DrawLassoMode,
  LASSO_MAX_VERTICES,
  LASSO_MIN_SIZE_PX,
  LASSO_MIN_VERTEX_DISTANCE_PX
} from './draw-lasso-mode';

type Project = (x: number, y: number) => number[];

// One map unit per 10 screen pixels.
const linear: Project = (x, y) => [x / 10, y / 10];

function pointerEvent(x: number, y: number, project: Project = linear) {
  return {
    screenCoords: [x, y],
    mapCoords: project(x, y),
    picks: [],
    cancelPan: jest.fn(),
    pointerDownPicks: null,
    pointerDownScreenCoords: null,
    pointerDownMapCoords: null,
    sourceEvent: null
  } as any;
}

function makeProps() {
  return {
    data: {type: 'FeatureCollection', features: []},
    selectedIndexes: [],
    modeConfig: {},
    lastPointerMoveEvent: null,
    onEdit: jest.fn(),
    onUpdateCursor: jest.fn()
  } as any;
}

function drag(
  mode: DrawLassoMode,
  props,
  path: number[][],
  release = true,
  project: Project = linear
) {
  const [start, ...rest] = path;
  const startEvent = pointerEvent(start[0], start[1], project);
  mode.handleStartDragging(startEvent, props);
  rest.forEach(([x, y]) => mode.handleDragging(pointerEvent(x, y, project), props));
  if (release) {
    const [x, y] = path[path.length - 1];
    mode.handleStopDragging(pointerEvent(x, y, project), props);
  }
  return startEvent;
}

const tentativeType = (mode: DrawLassoMode, props) =>
  mode.getGuides(props).features.find(f => f.properties.guideType === 'tentative')?.geometry.type;

const addedFeatures = props =>
  props.onEdit.mock.calls
    .filter(([action]) => action.editType === 'addFeature')
    .map(([action]) => action.updatedData.features[action.editContext.featureIndexes[0]]);

describe('DrawLassoMode', () => {
  test('closes the traced path into a lasso polygon on release and keeps the map still', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    const startEvent = drag(mode, props, [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100]
    ]);

    expect(startEvent.cancelPan).toHaveBeenCalled();
    const [feature] = addedFeatures(props);
    expect(feature.properties.shape).toBe('Lasso');
    const ring = feature.geometry.coordinates[0];
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual(ring[4]);
    expect(new Set(ring.map(String))).toEqual(new Set(['0,0', '10,0', '10,10', '0,10']));
    expect(mode.getClickSequence()).toEqual([]);
  });

  test('skips pointer positions closer than the minimum vertex distance', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    const near = LASSO_MIN_VERTEX_DISTANCE_PX - 1;
    drag(
      mode,
      props,
      [
        [0, 0],
        [near, 0],
        [100, 0],
        [100, near],
        [100, 100],
        [0, 100]
      ],
      false
    );
    expect(mode.getClickSequence()).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10]
    ]);
  });

  test.each([
    ['too narrow', LASSO_MIN_SIZE_PX - 1, 100],
    ['too short', 100, LASSO_MIN_SIZE_PX - 1]
  ])('cancels a lasso that is %s', (_, width, height) => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    drag(mode, props, [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height]
    ]);
    expect(addedFeatures(props)).toEqual([]);
    expect(props.onEdit).toHaveBeenLastCalledWith(
      expect.objectContaining({editType: 'cancelFeature'})
    );
  });

  test('does not add a shape for a path that encloses no area', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    const path = [
      [0, 0],
      [50, 50],
      [100, 100],
      [50, 50]
    ];
    drag(mode, props, path, false);
    // The preview stays a line, since a collapsed polygon stroke renders unbounded joins.
    props.lastPointerMoveEvent = pointerEvent(50, 50);
    expect(tentativeType(mode, props)).toBe('LineString');

    mode.handleStopDragging(pointerEvent(50, 50), props);
    expect(addedFeatures(props)).toEqual([]);
  });

  test('rejects a straight drag even when the map projection bends it', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    // Latitude is not linear in screen y on a Mercator map, so a straight screen
    // line maps to a curve with nonzero longitude/latitude area.
    const mercatorLike: Project = (x, y) => [x / 10, 80 - Math.atan(Math.sinh(y / 50)) * 50];
    const path = [
      [0, 0],
      [25, 25],
      [50, 50],
      [75, 75],
      [100, 100]
    ];
    drag(mode, props, path, false, mercatorLike);
    props.lastPointerMoveEvent = pointerEvent(100, 100, mercatorLike);
    expect(tentativeType(mode, props)).toBe('LineString');

    mode.handleStopDragging(pointerEvent(100, 100, mercatorLike), props);
    expect(addedFeatures(props)).toEqual([]);
  });

  test('keeps a figure-eight whose loops have equal area', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    // A bowtie: its two loops cancel out to zero signed area but enclose two regions.
    const path = [
      [0, 0],
      [100, 100],
      [100, 0],
      [0, 100]
    ];
    drag(mode, props, path, false);
    props.lastPointerMoveEvent = pointerEvent(0, 100);
    expect(tentativeType(mode, props)).toBe('Polygon');

    mode.handleStopDragging(pointerEvent(0, 100), props);
    const [feature] = addedFeatures(props);
    expect(feature.properties.shape).toBe('Lasso');
    expect(feature.geometry.coordinates[0]).toHaveLength(5);
  });

  test('keeps a tiny lasso far from the coordinate origin at high zoom', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    // About 2^-24 degrees per pixel near San Francisco. Shoelace area on raw
    // longitude/latitude rounds this 10px square to zero.
    const highZoom: Project = (x, y) => [-122 + x * 2 ** -24, 37 + y * 2 ** -24];
    drag(
      mode,
      props,
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10]
      ],
      true,
      highZoom
    );
    const [feature] = addedFeatures(props);
    expect(feature.properties.shape).toBe('Lasso');
    expect(new Set(feature.geometry.coordinates[0].map(String))).toEqual(
      new Set([highZoom(0, 0), highZoom(10, 0), highZoom(10, 10), highZoom(0, 10)].map(String))
    );
  });

  test('drops traced points that lie along a straight edge of the finished lasso', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    // Trace a 200px square with a point every 10px and sub-pixel hand jitter.
    const path: number[][] = [];
    const corners = [
      [0, 0],
      [200, 0],
      [200, 200],
      [0, 200]
    ];
    corners.forEach(([x1, y1], c) => {
      const [x2, y2] = corners[(c + 1) % corners.length];
      for (let step = 0; step < 20; step++) {
        const jitter = step % 2 ? 0.5 : -0.5;
        const t = step / 20;
        path.push([
          x1 + (x2 - x1) * t + (y1 === y2 || step === 0 ? 0 : jitter),
          y1 + (y2 - y1) * t + (x1 === x2 || step === 0 ? 0 : jitter)
        ]);
      }
    });
    drag(mode, props, path);

    const [feature] = addedFeatures(props);
    const ring = feature.geometry.coordinates[0];
    expect(new Set(ring.map(String))).toEqual(new Set(['0,0', '20,0', '20,20', '0,20']));
    expect(ring).toHaveLength(5);
  });

  test(`keeps at most ${LASSO_MAX_VERTICES} vertices for a long, wiggly lasso`, () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    // 1000 points around a 1000px circle, each pushed 10px in or out.
    const path = Array.from({length: 1000}, (_, i) => {
      const angle = (2 * Math.PI * i) / 1000;
      const radius = 1000 + (i % 2 ? 10 : -10);
      return [1000 + radius * Math.cos(angle), 1000 + radius * Math.sin(angle)];
    });
    drag(mode, props, path);

    const [feature] = addedFeatures(props);
    expect(feature.properties.shape).toBe('Lasso');
    const ring = feature.geometry.coordinates[0];
    expect(ring.length - 1).toBeLessThanOrEqual(LASSO_MAX_VERTICES);
    expect(ring.length - 1).toBeGreaterThan(8);
    // The outline still follows the circle.
    ring.forEach(([x, y]) =>
      expect(Math.abs(Math.hypot(x * 10 - 1000, y * 10 - 1000) - 1000)).toBeLessThanOrEqual(
        10 + 1e-9
      )
    );
  });

  test('Escape cancels the lasso being drawn and the release adds nothing', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    drag(
      mode,
      props,
      [
        [0, 0],
        [100, 0],
        [100, 100]
      ],
      false
    );
    mode.handleKeyUp({key: 'Escape'} as KeyboardEvent, props);
    expect(mode.getClickSequence()).toEqual([]);

    mode.handleDragging(pointerEvent(0, 100), props);
    mode.handleStopDragging(pointerEvent(0, 100), props);
    expect(addedFeatures(props)).toEqual([]);
  });

  test('Enter does not finish the lasso mid-drag', () => {
    const mode = new DrawLassoMode();
    const props = makeProps();
    drag(
      mode,
      props,
      [
        [0, 0],
        [100, 0],
        [100, 100]
      ],
      false
    );
    mode.handleKeyUp({key: 'Enter'} as KeyboardEvent, props);
    expect(addedFeatures(props)).toEqual([]);
    expect(mode.getClickSequence()).toHaveLength(3);
  });
});
