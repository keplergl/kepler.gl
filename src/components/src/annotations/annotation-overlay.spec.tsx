// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent} from '@testing-library/react';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  getNearestEditorFromDOMNode,
  UNDO_COMMAND
} from 'lexical';

import {AnnotationKind} from '@kepler.gl/constants';
import {MAX_RULER_WAYPOINTS} from '@kepler.gl/utils';
import {Annotation, RulerAnnotation} from '@kepler.gl/types';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

import AnnotationOverlay from './annotation-overlay';
import {MapViewport} from './annotation-utils';
// @ts-ignore Experimental export is missing from the repository's deck.gl type augmentation.
import {_GlobeViewport as GlobeViewport} from '@deck.gl/core';

const ruler: RulerAnnotation = {
  id: 'ruler-1',
  kind: AnnotationKind.RULER,
  isVisible: true,
  autoSize: true,
  autoSizeY: true,
  anchorPoint: [0, 0],
  endPoint: [0.01, 0],
  label: 'Short ruler',
  lineColor: '#FFFFFF',
  lineWidth: 2,
  textWidth: 100,
  textHeight: 30,
  showCustomText: true,
  showDistance: true
};

const viewport: MapViewport = {
  project: ([lng, lat]) => [500 + lng * 10, 300 - lat * 10],
  unproject: ([x, y]) => [(x - 500) / 10, (y - 300) / -10],
  longitude: 0,
  latitude: 0,
  width: 1000,
  height: 600,
  zoom: 10
};

// jsdom lacks PointerEvent; MouseEvent supplies the coordinates used by the sensor.
function dispatchPointer(target: Node, type: string, x: number, y: number) {
  const event = new MouseEvent(type, {bubbles: true, button: 0, clientX: x, clientY: y});
  Object.defineProperty(event, 'isPrimary', {value: true});
  fireEvent(target, event);
}

const makeLegacyAnnotation = (kind: AnnotationKind): Annotation =>
  ({...ruler, id: 'legacy-1', kind, armLength: 20, angle: 0, radiusInMeters: 1000} as Annotation);

test('keeps an elevated globe annotation visible near and just beyond the horizon', () => {
  const annotation: Annotation = {
    ...makeLegacyAnnotation(AnnotationKind.POINT),
    anchorPoint: [84.2, 0, 1000]
  };
  const props = {
    annotations: [annotation],
    selectedAnnotationId: null,
    isEditingAnnotationText: false,
    isAnnotationMode: false,
    mapIndex: 0,
    isGlobeEnabled: true,
    updateAnnotation: jest.fn(),
    setSelectedAnnotation: jest.fn()
  };
  const globe = (longitude: number) =>
    new GlobeViewport({longitude, latitude: 0, width: 800, height: 600, zoom: 0});
  const {container, rerender} = renderWithTheme(
    <AnnotationOverlay {...props} viewport={globe(20)} />
  );
  const shape = () => container.querySelector('[data-annotation-part="shape"]');

  expect(shape()).toBeInTheDocument();
  rerender(<AnnotationOverlay {...props} viewport={globe(0)} />);
  expect(shape()).toBeInTheDocument();
  // The sightline misses the sphere even though the corresponding sea-level point is hidden.
  rerender(<AnnotationOverlay {...props} viewport={globe(-2)} />);
  expect(shape()).toBeInTheDocument();
  // Rotating farther puts the elevated point itself behind the opaque globe.
  rerender(<AnnotationOverlay {...props} viewport={globe(-7)} />);
  expect(shape()).not.toBeInTheDocument();
});

test.each([
  [640, 360],
  [1280, 720]
])(
  'keeps a live caption within %s x %s frame margins without projecting its geographic anchor',
  (width, height) => {
    const project = jest.fn(() => [NaN, NaN]);
    const caption: Annotation = {
      ...makeLegacyAnnotation(AnnotationKind.TEXT),
      viewport: {anchor: 'bottom-right', margin: [24, 16]},
      readout: {type: 'time'}
    };
    const props = {
      annotations: [caption],
      readoutValues: {[caption.id]: '1970-01-01'},
      selectedAnnotationId: null,
      isEditingAnnotationText: false,
      isAnnotationMode: false,
      mapIndex: 0,
      viewport: {...viewport, width, height, project},
      isGlobeEnabled: true,
      updateAnnotation: jest.fn(),
      setSelectedAnnotation: jest.fn()
    };
    const {container, rerender} = renderWithTheme(<AnnotationOverlay {...props} />);
    const text = () => container.querySelector('[data-annotation-part="text"]');
    expect(text()).toHaveStyle({
      right: '24px',
      bottom: '16px',
      maxWidth: `${width - 48}px`,
      maxHeight: `${height - 32}px`,
      overflow: 'hidden'
    });
    expect(text()).toHaveTextContent('1970-01-01');
    rerender(
      <AnnotationOverlay
        {...props}
        viewport={{...props.viewport, longitude: 160}}
        readoutValues={{[caption.id]: '1970-01-02'}}
      />
    );
    expect(text()).toHaveStyle({right: '24px', bottom: '16px'});
    expect(text()).toHaveTextContent('1970-01-02');
    expect(container.querySelector('[data-annotation-part="shape"]')).toBeNull();
    expect(project).not.toHaveBeenCalled();
    expect(caption.label).toBe('Short ruler');
  }
);

test('dragging a caption changes its margins without moving its geographic anchor', () => {
  const caption: Annotation = {
    ...makeLegacyAnnotation(AnnotationKind.TEXT),
    viewport: {anchor: 'bottom-right', margin: [24, 16]}
  };
  const updateAnnotation = jest.fn();
  const {container} = renderWithTheme(
    <AnnotationOverlay
      annotations={[caption]}
      selectedAnnotationId={caption.id}
      isEditingAnnotationText={false}
      isAnnotationMode={true}
      mapIndex={0}
      viewport={viewport}
      updateAnnotation={updateAnnotation}
      setSelectedAnnotation={jest.fn()}
    />
  );
  const text = container.querySelector('[data-annotation-part="text"]')!;
  dispatchPointer(text, 'pointerdown', 500, 300);
  dispatchPointer(document, 'pointermove', 504, 300);
  dispatchPointer(document, 'pointermove', 520, 290);
  dispatchPointer(document, 'pointerup', 520, 290);
  expect(updateAnnotation).toHaveBeenLastCalledWith(caption.id, {
    viewport: {anchor: 'bottom-right', margin: [4, 26]}
  });
  expect(caption.anchorPoint).toEqual([0, 0]);
});

describe('AnnotationOverlay opacity animation', () => {
  test('shows only the opening caption before playback and keeps faded captions editable', () => {
    const captions: Annotation[] = ['first', 'next'].map((id, index) => ({
      ...makeLegacyAnnotation(AnnotationKind.TEXT),
      id,
      label: id,
      viewport: {anchor: 'bottom-left', margin: [12, 12]},
      propertyTransitions: {
        opacity: [
          {
            id: 'fade',
            startTimeMs: 1000,
            endTimeMs: 2000,
            startValue: 1 - index,
            endValue: index,
            easing: 'linear'
          }
        ]
      }
    }));
    const props = {
      annotations: captions,
      showOpeningOpacity: true,
      selectedAnnotationId: null,
      isEditingAnnotationText: false,
      isAnnotationMode: false,
      mapIndex: 0,
      viewport,
      updateAnnotation: jest.fn(),
      setSelectedAnnotation: jest.fn()
    };
    const {container, rerender} = renderWithTheme(<AnnotationOverlay {...props} />);
    const caption = (id: string) => container.querySelector(`[data-annotation-id="${id}"]`);
    expect(caption('first')).toBeVisible();
    expect(caption('next')).not.toBeVisible();
    rerender(<AnnotationOverlay {...props} animationTimeMs={2100} />);
    expect(caption('first')).not.toBeVisible();
    expect(caption('next')).toBeVisible();
    rerender(<AnnotationOverlay {...props} animationTimeMs={null} />);
    expect(caption('next')).not.toBeVisible();
    rerender(<AnnotationOverlay {...props} showOpeningOpacity={false} />);
    expect(caption('first')).toBeVisible();
    expect(caption('next')).toBeVisible();
    rerender(<AnnotationOverlay {...props} isAnnotationMode />);
    expect(caption('first')).toBeVisible();
    expect(caption('next')).toBeVisible();
  });

  test.each([
    AnnotationKind.TEXT,
    AnnotationKind.POINT,
    AnnotationKind.ARROW,
    AnnotationKind.CIRCLE,
    AnnotationKind.RULER
  ])('combines zoom and elapsed opacity across %s shapes, text and handles', kind => {
    const annotation: Annotation = {
      ...makeLegacyAnnotation(kind),
      propertyTransitions: {
        opacity: [
          {
            id: 'in',
            startTimeMs: 1000,
            endTimeMs: 3000,
            startValue: 0,
            endValue: 0.6,
            easing: 'linear'
          },
          {
            id: 'dim',
            startTimeMs: 5000,
            endTimeMs: 7000,
            startValue: 0.6,
            endValue: 0.2,
            easing: 'linear'
          }
        ]
      }
    };
    const savedAnnotation = JSON.parse(JSON.stringify(annotation));
    let updatePreview!: React.Dispatch<
      React.SetStateAction<{time: number | null | undefined; visible: boolean}>
    >;
    function Preview() {
      const [preview, setPreview] = React.useState<{
        time: number | null | undefined;
        visible: boolean;
      }>({time: 0, visible: true});
      updatePreview = setPreview;
      return (
        <AnnotationOverlay
          annotations={[{...annotation, isVisible: preview.visible}]}
          animationTimeMs={preview.time}
          getAnnotationOpacity={() => 0.8}
          selectedAnnotationId={annotation.id}
          isEditingAnnotationText={false}
          isAnnotationMode={true}
          mapIndex={0}
          viewport={viewport}
          updateAnnotation={jest.fn()}
          setSelectedAnnotation={jest.fn()}
        />
      );
    }
    const {container, queryAllByRole} = renderWithTheme(<Preview />);
    const fadedParts = container.querySelectorAll<HTMLElement>('[data-annotation-id]');
    expect(fadedParts).toHaveLength(kind === AnnotationKind.RULER ? 3 : 2);
    fadedParts.forEach(part => {
      expect(part).not.toBeVisible();
      expect(part).toHaveStyle({pointerEvents: 'none'});
    });
    expect(queryAllByRole('button')).toHaveLength(0);
    for (const [time, expected] of [
      [2000, 0.24],
      [4000, 0.48],
      [6000, 0.32],
      [8000, 0.16],
      [undefined, 0.8],
      [null, 0.8]
    ] as const) {
      act(() => updatePreview({time, visible: true}));
      const parts = container.querySelectorAll<HTMLElement>('[data-annotation-id]');
      expect(parts).toHaveLength(kind === AnnotationKind.RULER ? 3 : 2);
      parts.forEach(part => expect(Number(part.style.opacity)).toBeCloseTo(expected));
    }
    act(() => updatePreview({time: 4000, visible: false}));
    expect(container.querySelector('[data-annotation-id]')).toBeNull();
    expect(annotation).toEqual(savedAnnotation);
  });
});

test('editing a shared annotation in either pane updates the same label in both views', async () => {
  function SplitMap() {
    const [annotation, setAnnotation] = React.useState<Annotation>({
      ...makeLegacyAnnotation(AnnotationKind.TEXT),
      showOnBothMaps: true,
      mapIndex: 0
    });
    return (
      <>
        {[0, 1].map(mapIndex => (
          <AnnotationOverlay
            key={mapIndex}
            mapIndex={mapIndex}
            viewport={viewport}
            annotations={[annotation]}
            selectedAnnotationId={annotation.id}
            isEditingAnnotationText
            isAnnotationMode
            setSelectedAnnotation={jest.fn()}
            updateAnnotation={(_id, changes) =>
              setAnnotation(previous => ({...previous, ...changes} as Annotation))
            }
          />
        ))}
      </>
    );
  }
  const {container} = renderWithTheme(<SplitMap />);
  const labels: NodeListOf<HTMLElement> = container.querySelectorAll('.editor-input');
  expect(labels).toHaveLength(2);
  for (const [index, label] of Array.from(labels).entries()) {
    const text = `Edited in pane ${index}`;
    await act(async () => {
      getNearestEditorFromDOMNode(label)!.update(() => {
        $getRoot()
          .clear()
          .append($createParagraphNode().append($createTextNode(text)));
      });
    });
    expect(Array.from(labels, element => element.textContent)).toEqual([text, text]);
  }
});

test('preserves annotation text undo after fading out and back in on zoom', async () => {
  let changeOpacity!: React.Dispatch<React.SetStateAction<number>>;
  function Preview() {
    const [annotation, setAnnotation] = React.useState<Annotation>({
      ...makeLegacyAnnotation(AnnotationKind.TEXT),
      label: 'Original'
    });
    const [opacity, setOpacity] = React.useState(1);
    changeOpacity = setOpacity;
    return (
      <AnnotationOverlay
        annotations={[annotation]}
        getAnnotationOpacity={() => opacity}
        selectedAnnotationId={annotation.id}
        isEditingAnnotationText={true}
        isAnnotationMode={true}
        mapIndex={0}
        viewport={viewport}
        updateAnnotation={(_id, {label, editorState}) => {
          setAnnotation(previous => ({...previous, label: label ?? previous.label, editorState}));
        }}
        setSelectedAnnotation={jest.fn()}
      />
    );
  }
  const {container} = renderWithTheme(<Preview />);
  const currentEditor = () =>
    getNearestEditorFromDOMNode(container.querySelector('.editor-input'))!;
  for (const text of ['Before', 'Changed']) {
    await act(async () => {
      currentEditor().update(
        () => {
          $getRoot()
            .clear()
            .append($createParagraphNode().append($createTextNode(text)));
          $getRoot().selectEnd();
        },
        {tag: 'history-push', discrete: true}
      );
    });
  }
  expect(container.querySelector('.editor-input')).toHaveTextContent('Changed');
  act(() => changeOpacity(0));
  expect(container.querySelector('.editor-input')).not.toBeVisible();
  act(() => changeOpacity(1));
  await act(async () => {
    currentEditor().dispatchCommand(UNDO_COMMAND, undefined);
  });
  expect(container.querySelector('.editor-input')).toHaveTextContent('Before');
});

describe('AnnotationOverlay ruler interactions', () => {
  test.each([
    AnnotationKind.TEXT,
    AnnotationKind.POINT,
    AnnotationKind.ARROW,
    AnnotationKind.CIRCLE
  ])('preserves anchor and label dragging for %s annotations', kind => {
    const updateAnnotation = jest.fn();
    const {container} = renderWithTheme(
      <AnnotationOverlay
        annotations={[makeLegacyAnnotation(kind)]}
        selectedAnnotationId="legacy-1"
        isEditingAnnotationText={false}
        isAnnotationMode={true}
        mapIndex={0}
        viewport={viewport}
        updateAnnotation={updateAnnotation}
        setSelectedAnnotation={jest.fn()}
      />
    );
    const anchor = container.querySelector('[data-annotation-part="shape"] [role="button"]')!;
    const text = container.querySelector('[data-annotation-part="text"]')!;

    for (const handle of [anchor, text]) {
      updateAnnotation.mockClear();
      dispatchPointer(handle, 'pointerdown', 500, 300);
      dispatchPointer(document, 'pointermove', 504, 300);
      dispatchPointer(document, 'pointermove', 520, 290);
      dispatchPointer(document, 'pointerup', 520, 290);

      expect(updateAnnotation).toHaveBeenCalled();
      const [id, changes] = updateAnnotation.mock.calls[updateAnnotation.mock.calls.length - 1];
      expect(id).toBe('legacy-1');
      if (handle === anchor || kind === AnnotationKind.TEXT) {
        expect(changes).toEqual({anchorPoint: [2, 1]});
      } else {
        expect(changes).not.toHaveProperty('anchorPoint');
        expect(changes.angle).toBeLessThan(0);
        expect(changes.armLength).toBeGreaterThan(20);
        expect(changes.textSide).toBe('right');
        expect(changes.textVerticalPosition).toBe('above');
      }
    }
  });

  test('renders legacy annotations and rulers without editing controls in view mode', () => {
    const updateAnnotation = jest.fn();
    const setSelectedAnnotation = jest.fn();
    const {container} = renderWithTheme(
      <AnnotationOverlay
        annotations={[makeLegacyAnnotation(AnnotationKind.POINT), ruler]}
        selectedAnnotationId={ruler.id}
        isEditingAnnotationText={true}
        isAnnotationMode={false}
        mapIndex={0}
        viewport={viewport}
        updateAnnotation={updateAnnotation}
        setSelectedAnnotation={setSelectedAnnotation}
      />
    );

    expect(container.querySelectorAll('[data-annotation-part="shape"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-annotation-part="text"]')).toHaveLength(2);
    expect(container.querySelector('[data-annotation-part="distance"]')).toHaveTextContent(
      'Length: 1.11 km'
    );
    expect(container.querySelector('[role="button"], [contenteditable="true"]')).toBeNull();
    for (const text of container.querySelectorAll('[data-annotation-part="text"]')) {
      fireEvent.click(text);
    }
    expect(updateAnnotation).not.toHaveBeenCalled();
    expect(setSelectedAnnotation).not.toHaveBeenCalled();
  });

  test.each([
    [[0, 0], [120, 0], true, true],
    [[120, 0], [0, 0], false, true],
    [[60, 0], [120, 0], true, false]
  ])(
    'keeps only the visible globe ruler portion from %j to %j',
    (anchorPoint, endPoint, startsVisible, labelVisible) => {
      const globe = new GlobeViewport({
        longitude: 0,
        latitude: 0,
        width: 800,
        height: 600,
        zoom: 0
      });
      const {container} = renderWithTheme(
        <AnnotationOverlay
          annotations={[{...ruler, anchorPoint, endPoint} as RulerAnnotation]}
          selectedAnnotationId={ruler.id}
          isEditingAnnotationText={false}
          isAnnotationMode
          mapIndex={0}
          viewport={globe}
          isGlobeEnabled
          updateAnnotation={jest.fn()}
          setSelectedAnnotation={jest.fn()}
        />
      );
      const path = container.querySelector('[data-annotation-part="shape"] path');
      expect(path).toBeInTheDocument();
      const coordinates =
        path
          ?.getAttribute('d')
          ?.split(/[ML]/)
          .filter(Boolean)
          .map(part => part.trim().split(',').map(Number)) || [];
      expect(coordinates.length).toBeGreaterThan(2);
      // A far-side equatorial arc doubles back on itself. Clipping must stop at
      // the horizon instead of drawing that folded-back, occluded section.
      for (let i = 1; i < coordinates.length; i++) {
        const delta = coordinates[i][0] - coordinates[i - 1][0];
        expect(startsVisible ? delta : -delta).toBeGreaterThanOrEqual(-0.01);
      }
      expect(
        container.querySelectorAll('[data-annotation-part="handles"] [role="button"]')
      ).toHaveLength(1);
      expect(container.querySelector('[data-annotation-part="text"]')).toHaveStyle({
        display: labelVisible ? 'block' : 'none'
      });
    }
  );

  test('renders endpoint handles above midpoint text so short rulers remain draggable', () => {
    const {container} = renderWithTheme(
      <AnnotationOverlay
        annotations={[ruler]}
        selectedAnnotationId={ruler.id}
        isEditingAnnotationText={false}
        isAnnotationMode={true}
        mapIndex={0}
        viewport={viewport}
        updateAnnotation={jest.fn()}
        setSelectedAnnotation={jest.fn()}
      />
    );

    const text = container.querySelector('[data-annotation-part="text"]');
    const handles = container.querySelector('[data-annotation-part="handles"]');

    expect(text).toBeInTheDocument();
    expect(handles).toBeInTheDocument();
    expect(text?.compareDocumentPosition(handles as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  test.each<[string, [number, number]]>([
    ['short', [0.01, 0]],
    ['coincident', [0, 0]],
    ['vertical', [0, 0.01]],
    ['diagonal', [0.01, 0.01]]
  ])('independently drags both endpoints of a %s ruler', (_name, endPoint) => {
    const updateAnnotation = jest.fn();
    const setSelectedAnnotation = jest.fn();
    const {container} = renderWithTheme(
      <AnnotationOverlay
        annotations={[{...ruler, endPoint}]}
        selectedAnnotationId={ruler.id}
        isEditingAnnotationText={false}
        isAnnotationMode={true}
        mapIndex={0}
        viewport={viewport}
        updateAnnotation={updateAnnotation}
        setSelectedAnnotation={setSelectedAnnotation}
      />
    );
    const handles = Array.from<SVGCircleElement>(
      container.querySelectorAll('[data-annotation-part="handles"] [role="button"]')
    );
    expect(handles).toHaveLength(2);
    const centers = handles.map(handle => [
      Number(handle.getAttribute('cx')),
      Number(handle.getAttribute('cy'))
    ]);
    const radii = handles.map(handle => Number(handle.getAttribute('r')));
    // Unlike dispatching directly to overlapping nodes, this checks both pointer
    // targets are actually reachable without being covered by the other handle.
    expect(
      Math.hypot(centers[1][0] - centers[0][0], centers[1][1] - centers[0][1])
    ).toBeGreaterThan(radii[0] + radii[1]);

    handles.forEach((handle, index) => {
      updateAnnotation.mockClear();
      const [x, y] = [500 + centers[index][0], 300 + centers[index][1]];
      dispatchPointer(handle, 'pointerdown', x, y);
      dispatchPointer(document, 'pointermove', x + 4, y);
      dispatchPointer(document, 'pointermove', x + 20, y - 10);
      dispatchPointer(document, 'pointerup', x + 20, y - 10);

      expect(setSelectedAnnotation).toHaveBeenLastCalledWith(ruler.id, false);
      expect(updateAnnotation).toHaveBeenCalled();
      const [id, changes] = updateAnnotation.mock.calls[updateAnnotation.mock.calls.length - 1];
      const key = index === 0 ? 'anchorPoint' : 'endPoint';
      const original = index === 0 ? ruler.anchorPoint : endPoint;
      expect(id).toBe(ruler.id);
      expect(Object.keys(changes)).toEqual([key]);
      expect(changes[key][0]).toBeCloseTo(original[0] + 2);
      expect(changes[key][1]).toBeCloseTo(original[1] + 1);
    });
  });
});

describe('AnnotationOverlay multi-segment ruler editing', () => {
  // 10 px per degree: (500,300), (550,300), (550,250).
  const path: RulerAnnotation = {
    ...ruler,
    anchorPoint: [0, 0],
    waypoints: [[5, 0]],
    endPoint: [5, 5]
  };
  const renderPath = (annotation: RulerAnnotation = path, selected = true) => {
    const updateAnnotation = jest.fn();
    const result = renderWithTheme(
      <AnnotationOverlay
        annotations={[annotation]}
        selectedAnnotationId={selected ? annotation.id : null}
        isEditingAnnotationText={false}
        isAnnotationMode={true}
        mapIndex={0}
        viewport={viewport}
        updateAnnotation={updateAnnotation}
        setSelectedAnnotation={jest.fn()}
      />
    );
    const handle = (label: string) =>
      result.container.querySelector(`[aria-label="${label}"]`) as SVGCircleElement;
    return {...result, updateAnnotation, handle};
  };
  const drag = async (target: Element, from: [number, number], by: [number, number]) => {
    dispatchPointer(target, 'pointerdown', from[0], from[1]);
    dispatchPointer(document, 'pointermove', from[0] + 4, from[1]);
    dispatchPointer(document, 'pointermove', from[0] + by[0], from[1] + by[1]);
    dispatchPointer(document, 'pointerup', from[0] + by[0], from[1] + by[1]);
    // Browsers click after a drag; the drag must swallow it rather than insert again.
    fireEvent.click(target);
    // dnd-kit swallows clicks for 50 ms after a drag ends.
    await act(() => new Promise(resolve => setTimeout(resolve, 60)));
  };

  test('drags a point in the middle of the path', async () => {
    const {handle, updateAnnotation} = renderPath();
    await drag(handle('Ruler point 2 of 3'), [550, 300], [20, -10]);
    const [id, changes] = updateAnnotation.mock.calls[updateAnnotation.mock.calls.length - 1];
    expect(id).toBe(path.id);
    expect(Object.keys(changes)).toEqual(['waypoints']);
    expect(changes.waypoints[0][0]).toBeCloseTo(7);
    expect(changes.waypoints[0][1]).toBeCloseTo(1);
  });

  test('adds a point at a segment midpoint by clicking, or by dragging to place it', async () => {
    const {handle, updateAnnotation, unmount} = renderPath();
    fireEvent.click(handle('Add a point to segment 1'));
    expect(updateAnnotation).toHaveBeenLastCalledWith(path.id, {
      waypoints: [
        [2.5, 0],
        [5, 0]
      ]
    });
    unmount();

    const placed = renderPath();
    await drag(placed.handle('Add a point to segment 2'), [550, 275], [20, -10]);
    const calls = placed.updateAnnotation.mock.calls;
    // One insertion when the drag starts, then the new point follows the pointer.
    expect(calls[0][1].waypoints).toHaveLength(2);
    expect(calls.every(([, changes]) => changes.waypoints.length === 2)).toBe(true);
    const [, last] = calls[calls.length - 1];
    expect(last.waypoints[0]).toEqual([5, 0]);
    expect(last.waypoints[1][0]).toBeCloseTo(7);
    expect(last.waypoints[1][1]).toBeCloseTo(3.5, 1);
  });

  describe('when the page changes during a drag', () => {
    // jsdom has no layout; place each circle where it is drawn so dnd-kit can measure it.
    const original = Element.prototype.getBoundingClientRect;
    beforeAll(() => {
      Element.prototype.getBoundingClientRect = function (this: Element) {
        const x = Number(this.getAttribute('cx') ?? 0);
        const y = Number(this.getAttribute('cy') ?? 0);
        return {x, y, left: x, top: y, right: x, bottom: y, width: 0, height: 0} as DOMRect;
      };
    });
    afterAll(() => {
      Element.prototype.getBoundingClientRect = original;
    });

    test.each([
      ['a point in the middle', 'Ruler point 2 of 3', [550, 300], 0],
      ['a new point split from a segment', 'Add a point to segment 2', [550, 275], 1]
    ] as const)('keeps %s under the pointer', async (_, label, from, waypoint) => {
      // Apply each update, as the store does, so the handles move during the drag.
      const updates: Partial<RulerAnnotation>[] = [];
      const Live = () => {
        const [annotation, setAnnotation] = React.useState(path);
        return (
          <AnnotationOverlay
            annotations={[annotation]}
            selectedAnnotationId={annotation.id}
            isEditingAnnotationText={false}
            isAnnotationMode={true}
            mapIndex={0}
            viewport={viewport}
            updateAnnotation={(_id, changes) => {
              updates.push(changes as Partial<RulerAnnotation>);
              setAnnotation(current => ({...current, ...changes} as RulerAnnotation));
            }}
            setSelectedAnnotation={jest.fn()}
          />
        );
      };
      const {container} = renderWithTheme(<Live />);
      const target = container.querySelector(`[aria-label="${label}"]`) as Element;
      dispatchPointer(target, 'pointerdown', from[0], from[1]);
      dispatchPointer(document, 'pointermove', from[0] + 4, from[1]);
      dispatchPointer(document, 'pointermove', from[0] + 10, from[1] - 5);
      // Anything added to the page, such as a tooltip, makes dnd-kit measure the handle again.
      const tooltip = document.createElement('div');
      await act(async () => {
        document.body.appendChild(tooltip);
        await Promise.resolve();
      });
      dispatchPointer(document, 'pointermove', from[0] + 20, from[1] - 10);
      dispatchPointer(document, 'pointerup', from[0] + 20, from[1] - 10);
      tooltip.remove();
      await act(() => new Promise(resolve => setTimeout(resolve, 60)));

      const last = updates[updates.length - 1];
      // 10 px per degree: the pointer ends at 2° east and 1° north of where it started.
      const [lng, lat] = last.waypoints![waypoint];
      expect(lng).toBeCloseTo(7, 1);
      expect(lat).toBeCloseTo(waypoint ? 3.5 : 1, 1);
    });
  });

  test('removes a point with right-click or Delete without opening the map menu', () => {
    const {handle, updateAnnotation} = renderPath();
    const menu = new MouseEvent('contextmenu', {bubbles: true, cancelable: true});
    fireEvent(handle('Ruler point 1 of 3'), menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(updateAnnotation).toHaveBeenLastCalledWith(path.id, {
      anchorPoint: [5, 0],
      waypoints: undefined
    });
    fireEvent.keyDown(handle('Ruler point 2 of 3'), {key: 'Delete'});
    expect(updateAnnotation).toHaveBeenLastCalledWith(path.id, {waypoints: undefined});
  });

  test('offers no insert handles once the path holds the most waypoints it can', () => {
    const full: RulerAnnotation = {
      ...path,
      waypoints: Array.from({length: MAX_RULER_WAYPOINTS}, () => [5, 0])
    };
    const {container} = renderPath(full);
    expect(container.querySelector('[data-annotation-part="ruler-insert-handle"]')).toBeNull();
    expect(container.querySelector('[aria-label="Ruler point 1 of 102"]')).not.toBeNull();
  });

  test('lets every pointer event through to the map when not interactive', () => {
    // Elements whose stylesheet, not an inline style, takes pointer events, as links do.
    const styledTargets = (container: HTMLElement) =>
      Array.from(container.querySelectorAll<HTMLElement>('div, a')).filter(
        element => !element.style.pointerEvents && getComputedStyle(element).pointerEvents === 'all'
      );
    const interactive = renderPath();
    expect(styledTargets(interactive.container).length).toBeGreaterThan(0);
    interactive.unmount();

    const inert = renderWithTheme(
      <AnnotationOverlay
        annotations={[path]}
        selectedAnnotationId={path.id}
        isEditingAnnotationText={false}
        isAnnotationMode={true}
        isInteractive={false}
        mapIndex={0}
        viewport={viewport}
        updateAnnotation={jest.fn()}
        setSelectedAnnotation={jest.fn()}
      />
    );
    expect(styledTargets(inert.container)).toEqual([]);
  });

  test('keeps at least two points and offers no insert handles unless selected', () => {
    const single = renderPath({...ruler, endPoint: [5, 0]});
    const menu = new MouseEvent('contextmenu', {bubbles: true, cancelable: true});
    fireEvent(single.handle('Ruler point 2 of 2'), menu);
    expect(menu.defaultPrevented).toBe(false);
    expect(single.updateAnnotation).not.toHaveBeenCalled();
    single.unmount();

    const unselected = renderPath(path, false);
    expect(
      unselected.container.querySelector('[data-annotation-part="ruler-insert-handle"]')
    ).toBeNull();
  });
});
