// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {WebMercatorViewport} from '@deck.gl/core';
// @ts-ignore Experimental export is missing from the repository's deck.gl type augmentation.
import {_GlobeViewport as GlobeViewport} from '@deck.gl/core';
import {AnnotationKind} from '@kepler.gl/constants';
import {theme} from '@kepler.gl/styles';
import {
  FREEHAND_CLICK_PX,
  FreehandRulerOverlay,
  MAX_RULER_DRAFT_POINTS,
  RulerDraftOverlay,
  freehandStrokeToPoints,
  isInFrontOfCamera,
  simplifyStroke,
  addRulerDraftPoint,
  claimRulerDraft,
  releaseRulerDraft,
  makeRulerDraftPreview,
  removeLastRulerDraftPoint,
  rulerDraftToAnnotation
} from './annotation-ruler-draft';
import {MapViewport, getRulerDistanceLabel} from './annotation-utils';

const viewport = new WebMercatorViewport({
  longitude: 0,
  latitude: 0,
  zoom: 4,
  width: 400,
  height: 300
}) as unknown as MapViewport;

function clickAt(points: [number, number][], lngLat: [number, number]) {
  return addRulerDraftPoint(points, lngLat, viewport.project(lngLat), viewport);
}

describe('ruler drawing', () => {
  test('adds a point for each click away from the last one', () => {
    const first = clickAt([[0, 0]], [2, 1]);
    expect(first).toEqual({
      points: [
        [0, 0],
        [2, 1]
      ],
      finish: false
    });
    const second = clickAt(first.points, [4, 0]);
    expect(second).toEqual({
      points: [
        [0, 0],
        [2, 1],
        [4, 0]
      ],
      finish: false
    });
  });

  test('finishes on a click at the last point, so a double-click finishes too', () => {
    const points: [number, number][] = [
      [0, 0],
      [2, 1]
    ];
    const [x, y] = viewport.project([2, 1]);
    expect(addRulerDraftPoint(points, [2.01, 1], [x + 3, y - 3], viewport)).toEqual({
      points,
      finish: true
    });
  });

  test('finishes on the click that places the last point a ruler can keep', () => {
    const points = Array.from(
      {length: MAX_RULER_DRAFT_POINTS - 1},
      (_, i) => [i / 10, 0] as [number, number]
    );
    const last = clickAt(points, [0, 5]);
    expect(last.finish).toBe(true);
    expect(last.points).toHaveLength(MAX_RULER_DRAFT_POINTS);
    expect(last.points[last.points.length - 1]).toEqual([0, 5]);
    expect(clickAt(points.slice(1), [0, 5]).finish).toBe(false);
  });

  test('finishes on the last point where the map shows it, on another world copy', () => {
    const acrossDateLine = new WebMercatorViewport({
      longitude: -176,
      latitude: 0,
      zoom: 4,
      width: 400,
      height: 300
    }) as unknown as MapViewport;
    const points: [number, number][] = [
      [170, 0],
      [178, 0]
    ];
    const shown: [number, number] = [-182, 0];
    expect(
      addRulerDraftPoint(points, shown, acrossDateLine.project(shown), acrossDateLine)
    ).toEqual({points, finish: true});
  });

  test('one ruler is drawn at a time: starting one cancels the other', () => {
    const first = jest.fn();
    const second = jest.fn();
    claimRulerDraft(first);
    claimRulerDraft(second);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    releaseRulerDraft(second);
    claimRulerDraft(first);
    expect(second).not.toHaveBeenCalled();
    releaseRulerDraft(first);
  });

  test('ignores clicks without a map position', () => {
    const points: [number, number][] = [[0, 0]];
    expect(addRulerDraftPoint(points, [NaN, 0], [10, 10], viewport)).toEqual({
      points,
      finish: false
    });
  });

  test('Esc removes the last point and cancels once none are left', () => {
    expect(
      removeLastRulerDraftPoint([
        [0, 0],
        [2, 1]
      ])
    ).toEqual([[0, 0]]);
    expect(removeLastRulerDraftPoint([[0, 0]])).toBeNull();
  });

  test('a finished drawing becomes one ruler with its middle points as waypoints', () => {
    expect(
      rulerDraftToAnnotation(
        [
          [170, 0],
          [190, 1],
          [200, 2]
        ],
        1
      )
    ).toEqual({
      kind: AnnotationKind.RULER,
      anchorPoint: [170, 0],
      endPoint: [-160, 2],
      waypoints: [[-170, 1]],
      showCustomText: false,
      showDistance: true,
      mapIndex: 1
    });
  });

  test('two points make a single-segment ruler and one point makes none', () => {
    const ruler = rulerDraftToAnnotation(
      [
        [0, 0],
        [2, 1]
      ],
      0
    );
    expect(ruler).toMatchObject({anchorPoint: [0, 0], endPoint: [2, 1]});
    expect(ruler).not.toHaveProperty('waypoints');
    expect(rulerDraftToAnnotation([[0, 0]], 0)).toBeNull();
  });
});

describe('RulerDraftOverlay', () => {
  function setup(points: [number, number][]) {
    const onFinish = jest.fn();
    const onRemoveLastPoint = jest.fn();
    render(
      <ThemeProvider theme={theme}>
        <RulerDraftOverlay
          points={points}
          viewport={viewport}
          mapIndex={0}
          onFinish={onFinish}
          onRemoveLastPoint={onRemoveLastPoint}
        />
      </ThemeProvider>
    );
    const container = screen.getByTestId('ruler-draft-overlay');
    jest.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300
    } as DOMRect);
    return {container, onFinish, onRemoveLastPoint};
  }

  /** Returns where the pointer lands; MouseEvent rounds to whole pixels. */
  function movePointerTo(lngLat: [number, number]): [number, number] {
    const [x, y] = viewport.project(lngLat).map(Math.round);
    // jsdom lacks PointerEvent; MouseEvent carries the coordinates.
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', {clientX: x, clientY: y}));
    });
    const [lng, lat] = viewport.unproject([x, y]);
    return [lng, lat];
  }

  test('previews the ruler to the pointer with its running distance', () => {
    const points: [number, number][] = [
      [0, 0],
      [2, 1]
    ];
    const {container} = setup(points);
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).not.toBeNull();

    const cursor = movePointerTo([4, 0]);
    const preview = makeRulerDraftPreview(points, cursor, 0);
    expect(preview?.waypoints).toEqual([[2, 1]]);
    // The label measures both placed segments plus the one to the pointer.
    expect(screen.getByText(getRulerDistanceLabel(preview!))).toBeInTheDocument();
  });

  test('shows nothing until the pointer gives the first point a second end', () => {
    const {container} = setup([[0, 0]]);
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).toBeNull();
    movePointerTo([2, 1]);
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).not.toBeNull();
  });

  test('Enter finishes, and Esc or Backspace removes the last point', () => {
    const {onFinish, onRemoveLastPoint} = setup([[0, 0]]);
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Backspace'}));
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onRemoveLastPoint).toHaveBeenCalledTimes(2);
  });

  test('leaves keys typed into a text field alone', () => {
    const {onFinish, onRemoveLastPoint} = setup([[0, 0]]);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
    input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Backspace', bubbles: true}));
    expect(onFinish).not.toHaveBeenCalled();
    expect(onRemoveLastPoint).not.toHaveBeenCalled();
    input.remove();
  });

  test('leaves Enter and Esc on a focused button or menu item to that control', () => {
    const {onFinish, onRemoveLastPoint} = setup([[0, 0]]);
    const button = document.createElement('button');
    const menuItem = document.createElement('div');
    menuItem.setAttribute('role', 'menuitem');
    const label = document.createElement('span');
    menuItem.appendChild(label);
    document.body.append(button, menuItem);
    for (const target of [button, label]) {
      const enter = new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true});
      target.dispatchEvent(enter);
      // The browser still presses the button.
      expect(enter.defaultPrevented).toBe(false);
      target.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    }
    expect(onFinish).not.toHaveBeenCalled();
    expect(onRemoveLastPoint).not.toHaveBeenCalled();

    // Keys pressed with the map or page focused still drive the ruler.
    document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
    expect(onFinish).toHaveBeenCalledTimes(1);
    button.remove();
    menuItem.remove();
  });
});

describe('freehand strokes', () => {
  test('simplifying keeps the ends and every bend farther than the tolerance', () => {
    const line: [number, number][] = [
      [0, 0],
      [10, 0.5],
      [20, -0.5],
      [30, 0]
    ];
    expect(simplifyStroke(line, 2)).toEqual([
      [0, 0],
      [30, 0]
    ]);
    const corner: [number, number][] = [
      [0, 0],
      [10, 0],
      [20, 0],
      [20, 10],
      [20, 20]
    ];
    expect(simplifyStroke(corner, 2)).toEqual([
      [0, 0],
      [20, 0],
      [20, 20]
    ]);
  });

  test('a stroke becomes ruler points on the map, fitting in one ruler', () => {
    // Four rows of waves across the map need more bends at the default tolerance than a
    // ruler can hold.
    const zigzag = [0, 1, 2, 3].flatMap(row =>
      Array.from({length: 380}, (_, i) => {
        const x = row % 2 ? 389 - i : 10 + i;
        return [x, 40 + row * 70 + 20 * Math.sin((2 * Math.PI * x) / 50)] as [number, number];
      })
    );
    expect(simplifyStroke(zigzag, 2).length).toBeGreaterThan(MAX_RULER_DRAFT_POINTS);
    const points = freehandStrokeToPoints(zigzag, viewport)!;
    expect(points.length).toBeLessThanOrEqual(MAX_RULER_DRAFT_POINTS);
    // Loosening the tolerance only as far as needed keeps every wave.
    expect(points.length).toBeGreaterThan(60);
    expect(points[0]).toEqual(viewport.unproject(zigzag[0]).slice(0, 2));
    expect(points[points.length - 1]).toEqual(
      viewport.unproject(zigzag[zigzag.length - 1]).slice(0, 2)
    );
  });

  test('a long drag across the world keeps enough points to run the way it was drawn', () => {
    // At zoom 0 the 360 px drag spans about 253° of longitude in a straight line.
    const world = new WebMercatorViewport({
      longitude: 0,
      latitude: 0,
      zoom: 0,
      width: 600,
      height: 300
    }) as unknown as MapViewport;
    const stroke = Array.from({length: 121}, (_, i) => [100 + i * 3, 150] as [number, number]);
    const points = freehandStrokeToPoints(stroke, world)!;
    const steps = points.slice(1).map(([lng], i) => lng - points[i][0]);
    // A ruler joins its points the shorter way round, so every step stays under 180°.
    steps.forEach(step => expect(Math.abs(step)).toBeLessThan(180));
    const [from] = world.unproject(stroke[0]);
    const [to] = world.unproject(stroke[stroke.length - 1]);
    expect(to - from).toBeGreaterThan(180);
    expect(steps.reduce((sum, step) => sum + step, 0)).toBeCloseTo(to - from, 6);
  });

  test('a stroke that starts and ends off the globe keeps the part drawn on it', () => {
    const globe = new GlobeViewport({longitude: 0, latitude: 0, zoom: -1, width: 400, height: 300});
    // A straight stroke across the whole view, past both edges of the small globe.
    const stroke = Array.from({length: 134}, (_, i) => [i * 3, 150] as [number, number]);
    const onGlobe = stroke.filter(point => {
      const [x, y] = globe.project(globe.unproject(point));
      return Math.hypot(x - point[0], y - point[1]) <= 1;
    });
    expect(onGlobe.length).toBeGreaterThan(2);
    expect(onGlobe.length).toBeLessThan(stroke.length);
    const points = freehandStrokeToPoints(stroke, globe)!;
    // The ruler runs from where the stroke enters the globe to where it leaves.
    const ends = [points[0], points[points.length - 1]].map(point => globe.project(point));
    [onGlobe[0], onGlobe[onGlobe.length - 1]].forEach((point, i) => {
      expect(Math.hypot(ends[i][0] - point[0], ends[i][1] - point[1])).toBeLessThanOrEqual(1);
    });
  });

  test('a stroke drawn from the sky of a tilted map keeps only the part on the ground', () => {
    const tilted = new WebMercatorViewport({
      longitude: 0,
      latitude: 0,
      zoom: 4,
      pitch: 80,
      width: 400,
      height: 300
    }) as unknown as MapViewport;
    // Near the top, pixels above the horizon unproject behind the camera yet project back.
    const sky = tilted.unproject([200, 2]);
    expect(tilted.project(sky)[1]).toBeCloseTo(2, 6);
    expect(isInFrontOfCamera(sky, tilted)).toBe(false);
    expect(isInFrontOfCamera(tilted.unproject([200, 150]), tilted)).toBe(true);

    const stroke = Array.from({length: 50}, (_, i) => [200, 2 + i * 3] as [number, number]);
    const points = freehandStrokeToPoints(stroke, tilted)!;
    points.forEach(point => expect(isInFrontOfCamera(point, tilted)).toBe(true));
    expect(points[points.length - 1]).toEqual(tilted.unproject([200, 149]).slice(0, 2));
    // A click in the sky places no point.
    expect(addRulerDraftPoint([[0, 0]], sky, [200, 2], tilted)).toEqual({
      points: [[0, 0]],
      finish: false
    });
  });

  test('a stroke that barely moves is a click and makes no ruler', () => {
    expect(
      freehandStrokeToPoints(
        [
          [100, 100],
          [100 + FREEHAND_CLICK_PX, 100],
          [100, 100 + FREEHAND_CLICK_PX]
        ],
        viewport
      )
    ).toBeNull();
    expect(freehandStrokeToPoints([], viewport)).toBeNull();
  });
});

describe('FreehandRulerOverlay', () => {
  function setup() {
    const onFinish = jest.fn();
    const onCancel = jest.fn();
    render(
      <ThemeProvider theme={theme}>
        <FreehandRulerOverlay
          viewport={viewport}
          mapIndex={0}
          onFinish={onFinish}
          onCancel={onCancel}
        />
      </ThemeProvider>
    );
    const container = screen.getByTestId('ruler-freehand-overlay');
    jest.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300
    } as DOMRect);
    // jsdom lacks PointerEvent; MouseEvent carries the button and coordinates.
    const pointer = (type: string, x: number, y: number, button = 0, pointerId = 1) =>
      act(() => {
        const event = new MouseEvent(type, {
          clientX: x,
          clientY: y,
          button,
          bubbles: true,
          cancelable: true
        });
        Object.defineProperty(event, 'pointerId', {value: pointerId});
        container.dispatchEvent(event);
      });
    const drag = (path: [number, number][]) => {
      pointer('pointerdown', ...path[0]);
      path.slice(1).forEach(([x, y]) => pointer('pointermove', x, y));
    };
    return {container, onFinish, onCancel, pointer, drag};
  }

  const stroke: [number, number][] = [
    [100, 150],
    [140, 120],
    [180, 160],
    [220, 130]
  ];

  test('a drag draws one ruler along the pointer, with its running distance', () => {
    const {container, onFinish, pointer, drag} = setup();
    drag(stroke);
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).not.toBeNull();
    const drawn = stroke.map(point => viewport.unproject(point).slice(0, 2) as [number, number]);
    const preview = makeRulerDraftPreview(drawn, null, 0)!;
    expect(screen.getByText(getRulerDistanceLabel(preview))).toBeInTheDocument();
    expect(onFinish).not.toHaveBeenCalled();

    pointer('pointerup', 220, 130);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledWith(
      freehandStrokeToPoints([...stroke, [220, 130]], viewport)
    );
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).toBeNull();
  });

  test('a click, or a drag with another button, draws nothing', () => {
    const {onFinish, pointer, drag} = setup();
    pointer('pointerdown', 100, 100);
    pointer('pointerup', 101, 101);
    pointer('pointerdown', 100, 150, 2);
    stroke.forEach(([x, y]) => pointer('pointermove', x, y));
    pointer('pointerup', 220, 130, 2);
    expect(onFinish).not.toHaveBeenCalled();
    // The next real drag still draws.
    drag(stroke);
    pointer('pointerup', 220, 130);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  test('Esc, a cancelled pointer or leaving the window drops the stroke', () => {
    const {container, onFinish, onCancel, pointer, drag} = setup();
    drag(stroke);
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    pointer('pointerup', 220, 130);
    drag(stroke);
    pointer('pointercancel', 220, 130);
    pointer('pointerup', 220, 130);
    drag(stroke);
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    pointer('pointerup', 220, 130);
    expect(onFinish).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).toBeNull();

    // With no stroke, Esc stops drawing.
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test('leaving the map drops the stroke, whether by moving or by releasing off it', () => {
    const {container, onFinish, pointer, drag} = setup();
    drag(stroke);
    pointer('pointermove', 450, 130);
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).toBeNull();
    pointer('pointermove', 220, 130);
    pointer('pointerup', 220, 130);
    drag(stroke);
    pointer('pointerup', 220, 320);
    expect(onFinish).not.toHaveBeenCalled();
  });

  test('another finger lifting or cancelling leaves the stroke being drawn', () => {
    const {container, onFinish, pointer, drag} = setup();
    drag(stroke);
    pointer('pointerdown', 300, 200, 0, 2);
    pointer('lostpointercapture', 300, 200, 0, 2);
    pointer('pointercancel', 300, 200, 0, 2);
    expect(container.querySelector('[data-annotation-part="ruler-line"]')).not.toBeNull();
    pointer('pointerup', 220, 130);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
