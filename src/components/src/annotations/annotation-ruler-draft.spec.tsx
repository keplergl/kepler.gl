// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {WebMercatorViewport} from '@deck.gl/core';
import {AnnotationKind} from '@kepler.gl/constants';
import {theme} from '@kepler.gl/styles';
import {
  MAX_RULER_DRAFT_POINTS,
  RulerDraftOverlay,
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
