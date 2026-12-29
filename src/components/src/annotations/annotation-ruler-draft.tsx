// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {FC, useEffect, useMemo, useRef, useState} from 'react';
import styled from 'styled-components';
import {RulerAnnotation} from '@kepler.gl/types';
import {
  AnnotationKind,
  INITIAL_ANNOTATION_LINE_COLOR,
  INITIAL_ANNOTATION_LINE_WIDTH,
  INITIAL_ANNOTATION_TEXT_HEIGHT,
  INITIAL_ANNOTATION_TEXT_WIDTH
} from '@kepler.gl/constants';
import AnnotationNode from './annotation-node';
import AnnotationText from './annotation-text';
import {MAX_RULER_WAYPOINTS} from '@kepler.gl/utils';
import {MapViewport} from './annotation-utils';

/** A click this close (px) to the last point finishes the ruler. */
export const RULER_DRAFT_FINISH_RADIUS = 6;

/** Points placed so far, in click order. Longitudes may sit on another world copy. */
export type RulerDraftPoints = [number, number][];

const RULER_DRAFT_ID = '__ruler-draft__';

const noop = () => undefined;

function isLngLat(value: ReadonlyArray<number> | null | undefined): value is [number, number] {
  return (
    Array.isArray(value) &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Math.abs(value[1]) <= 90
  );
}

/**
 * Whether a map point lies in front of the camera. On a steeply tilted map a pixel above the
 * horizon unprojects to a point behind the camera, which still projects back to that pixel.
 */
export function isInFrontOfCamera(
  lngLat: ReadonlyArray<number>,
  viewport: Pick<MapViewport, 'project'>
): boolean {
  const depth = viewport.project([lngLat[0], lngLat[1], 0])?.[2];
  return !(Number(depth) > 1);
}

/** Bring a click on another world copy back to [-180, 180]. */
function normalizeLongitude(lng: number): number {
  return lng >= -180 && lng <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180;
}

/** Whether a pointer at `screenPoint` (on the map at `coordinate`) is on a placed point. */
function isAtPoint(
  point: ReadonlyArray<number>,
  coordinate: ReadonlyArray<number>,
  screenPoint: ReadonlyArray<number>,
  viewport: Pick<MapViewport, 'project'>
): boolean {
  // The map may show the point on another world copy than the one it was placed on.
  const shift = Math.round((coordinate[0] - point[0]) / 360) * 360;
  const [x, y] = viewport.project([point[0] + shift, point[1]]);
  return Math.hypot(screenPoint[0] - x, screenPoint[1] - y) <= RULER_DRAFT_FINISH_RADIUS;
}

/** Most points a drawn ruler takes: its two ends and every waypoint it can keep. */
export const MAX_RULER_DRAFT_POINTS = MAX_RULER_WAYPOINTS + 2;

/**
 * Handle a map click while drawing. A click on the last point finishes, which
 * also makes a double-click finish; any other click adds a point. The click
 * that places the last point a ruler can keep also finishes it.
 */
export function addRulerDraftPoint(
  points: RulerDraftPoints,
  coordinate: ReadonlyArray<number>,
  screenPoint: ReadonlyArray<number>,
  viewport: Pick<MapViewport, 'project'>
): {points: RulerDraftPoints; finish: boolean} {
  // A click in the sky of a tilted map has no place on it.
  if (!isLngLat(coordinate) || !isInFrontOfCamera(coordinate, viewport))
    return {points, finish: false};
  const last = points[points.length - 1];
  if (last && isAtPoint(last, coordinate, screenPoint, viewport)) {
    return {points, finish: true};
  }
  const next: RulerDraftPoints = [...points, [coordinate[0], coordinate[1]]];
  return {points: next, finish: next.length >= MAX_RULER_DRAFT_POINTS};
}

let cancelActiveRulerDraft: (() => void) | null = null;

/**
 * One ruler is drawn at a time, even across split maps, so keys reach only it.
 * Starting one cancels the draft another map holds.
 */
export function claimRulerDraft(cancel: () => void): void {
  const previous = cancelActiveRulerDraft;
  cancelActiveRulerDraft = cancel;
  if (previous && previous !== cancel) previous();
}

/** Let go of the drawing claim once this map's draft has ended. */
export function releaseRulerDraft(cancel: () => void): void {
  if (cancelActiveRulerDraft === cancel) cancelActiveRulerDraft = null;
}

/** Whether a ruler is being drawn on any map. */
export function isRulerDraftActive(): boolean {
  return cancelActiveRulerDraft !== null;
}

/** Drop the last placed point; null once nothing is left, which cancels drawing. */
export function removeLastRulerDraftPoint(points: RulerDraftPoints): RulerDraftPoints | null {
  return points.length > 1 ? points.slice(0, -1) : null;
}

/** The finished ruler, or null when fewer than two points were placed. */
export function rulerDraftToAnnotation(
  points: RulerDraftPoints,
  mapIndex: number
): Partial<RulerAnnotation> | null {
  if (points.length < 2) return null;
  const vertices = points.map(([lng, lat]) => [normalizeLongitude(lng), lat] as [number, number]);
  const waypoints = vertices.slice(1, -1);
  return {
    kind: AnnotationKind.RULER,
    anchorPoint: vertices[0],
    endPoint: vertices[vertices.length - 1],
    ...(waypoints.length ? {waypoints} : {}),
    // A measurement shows its distance; custom text can be turned on in the panel.
    showCustomText: false,
    showDistance: true,
    mapIndex
  };
}

/** The ruler drawn while placing points, ending at the cursor. */
export function makeRulerDraftPreview(
  points: RulerDraftPoints,
  cursor: [number, number] | null,
  mapIndex: number
): RulerAnnotation | null {
  const vertices = cursor ? [...points, cursor] : points;
  if (vertices.length < 2) return null;
  return {
    id: RULER_DRAFT_ID,
    kind: AnnotationKind.RULER,
    label: '',
    isVisible: true,
    autoSize: true,
    autoSizeY: true,
    anchorPoint: vertices[0],
    endPoint: vertices[vertices.length - 1],
    ...(vertices.length > 2 ? {waypoints: vertices.slice(1, -1)} : {}),
    showCustomText: false,
    showDistance: true,
    lineColor: INITIAL_ANNOTATION_LINE_COLOR,
    lineWidth: INITIAL_ANNOTATION_LINE_WIDTH,
    textWidth: INITIAL_ANNOTATION_TEXT_WIDTH,
    textHeight: INITIAL_ANNOTATION_TEXT_HEIGHT,
    textVerticalAlign: 'bottom',
    mapIndex
  } as RulerAnnotation;
}

/** Shortest pointer move (px) a freehand stroke samples, so a slow drag adds few points. */
export const FREEHAND_MIN_STEP_PX = 3;
/** Farthest (px) a simplified freehand stroke strays from the drawn one. */
export const FREEHAND_SIMPLIFY_PX = 2;
/**
 * A drag that stays closer than this (px) to where it began is a click, not a stroke. It
 * matches deck.gl's click threshold, so one press never both draws and clicks.
 */
export const FREEHAND_CLICK_PX = 9;

export type ScreenPoint = [number, number];

function distanceToSegment([px, py]: ScreenPoint, [ax, ay]: ScreenPoint, [bx, by]: ScreenPoint) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared
    ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared))
    : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Douglas-Peucker: keep the fewest points of a screen stroke whose path stays within
 * `tolerance` pixels of every drawn point. Both ends are always kept.
 */
export function simplifyStroke(points: ScreenPoint[], tolerance: number): ScreenPoint[] {
  return simplifyStrokeIndices(points, tolerance).map(index => points[index]);
}

/** The indices of the points simplifyStroke keeps, in order. */
function simplifyStrokeIndices(points: ScreenPoint[], tolerance: number): number[] {
  if (points.length < 3) return points.map((_, index) => index);
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let farthest = -1;
    let farthestDistance = tolerance;
    for (let index = first + 1; index < last; index++) {
      const distance = distanceToSegment(points[index], points[first], points[last]);
      if (distance > farthestDistance) {
        farthest = index;
        farthestDistance = distance;
      }
    }
    if (farthest > 0) {
      keep[farthest] = true;
      stack.push([first, farthest], [farthest, last]);
    }
  }
  return keep.flatMap((kept, index) => (kept ? [index] : []));
}

/**
 * Add back stroke samples wherever two kept points are more than 180° of longitude apart
 * along the stroke: a ruler joins its points the shorter way round, which would then run
 * against the stroke. `travel` is each sample's longitude, unwrapped along the stroke.
 */
function keepLongitudeRuns(indices: number[], travel: number[]): number[] {
  const result = [indices[0]];
  const reach = (from: number, to: number) => {
    if (to - from > 1 && Math.abs(travel[to] - travel[from]) > 180) {
      const middle = Math.floor((from + to) / 2);
      reach(from, middle);
      reach(middle, to);
    } else {
      result.push(to);
    }
  };
  indices.slice(1).forEach((to, position) => reach(indices[position], to));
  return result;
}

/**
 * Where a stroke sample lies on the map, or null off it: in the sky of a tilted map, or beside
 * the globe, which returns a point on its edge, so a sample also has to project back where it
 * was drawn.
 */
export function strokeSampleLngLat(
  point: ScreenPoint,
  viewport: Pick<MapViewport, 'project' | 'unproject'>
): [number, number] | null {
  const lngLat = viewport.unproject(point);
  if (!isLngLat(lngLat) || !isInFrontOfCamera(lngLat, viewport)) return null;
  const [x, y] = viewport.project([lngLat[0], lngLat[1]]);
  return Math.hypot(x - point[0], y - point[1]) <= 1 ? [lngLat[0], lngLat[1]] : null;
}

/**
 * The ruler points of a finished freehand stroke, given in screen pixels: its samples on
 * the map, simplified until they fit in `maxPoints` while still following the stroke's
 * longitude. Null for a stroke short enough to be a click, one with fewer than two points
 * on the map, or one too long to fit.
 */
export function freehandStrokeToPoints(
  stroke: ScreenPoint[],
  viewport: Pick<MapViewport, 'project' | 'unproject'>,
  maxPoints: number = MAX_RULER_DRAFT_POINTS
): RulerDraftPoints | null {
  const [start] = stroke;
  if (
    !start ||
    stroke.every(([x, y]) => Math.hypot(x - start[0], y - start[1]) < FREEHAND_CLICK_PX)
  )
    return null;
  // Simplify only the samples on the map, so a stroke that starts or ends off the globe
  // keeps its first and last points on it.
  const samples = stroke.flatMap(point => {
    const lngLat = strokeSampleLngLat(point, viewport);
    return lngLat ? [{point, lngLat}] : [];
  });
  if (samples.length < 2) return null;
  const screen = samples.map(sample => sample.point);
  const travel: number[] = [];
  samples.forEach(({lngLat: [lng]}, index) => {
    const previous = samples[index - 1]?.lngLat[0];
    // A step across the antimeridian on the globe is the short way, not a lap.
    travel.push(
      previous === undefined
        ? lng
        : travel[index - 1] + ((((lng - previous + 180) % 360) + 360) % 360) - 180
    );
  });
  let tolerance = FREEHAND_SIMPLIFY_PX;
  let kept = keepLongitudeRuns(simplifyStrokeIndices(screen, tolerance), travel);
  // Past the stroke's own size, simplification can drop nothing more.
  while (kept.length > maxPoints && tolerance < 1e6) {
    tolerance *= 1.5;
    kept = keepLongitudeRuns(simplifyStrokeIndices(screen, tolerance), travel);
  }
  return kept.length <= maxPoints ? kept.map(index => samples[index].lngLat) : null;
}

/**
 * The ruler a freehand stroke draws on from the points placed so far, or null when it draws
 * nothing. A stroke that starts on the last placed point continues from it; one that starts
 * elsewhere is joined to it by a straight segment.
 */
export function appendFreehandStroke(
  points: RulerDraftPoints,
  stroke: ScreenPoint[],
  viewport: Pick<MapViewport, 'project' | 'unproject'>
): RulerDraftPoints | null {
  const drawn = freehandStrokeToPoints(
    stroke,
    viewport,
    MAX_RULER_DRAFT_POINTS - points.length + 1
  );
  if (!drawn) return null;
  const last = points[points.length - 1];
  const startsOnLast =
    last !== undefined && isAtPoint(last, drawn[0], viewport.project(drawn[0]), viewport);
  const result = [...points, ...(startsOnLast ? drawn.slice(1) : drawn)];
  return result.length <= MAX_RULER_DRAFT_POINTS ? result : null;
}

/** Focused fields and controls that Enter, Esc or Backspace already act on. */
const KEY_TARGET_SELECTOR = [
  'input',
  'textarea',
  'select',
  'button',
  'a[href]',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="switch"]'
].join(',');

function isKeyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    (target instanceof HTMLElement && target.isContentEditable) ||
    target.closest(KEY_TARGET_SELECTOR) !== null
  );
}

const DraftContainer = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: hidden;
  z-index: 0;
`;

const DraftLayer = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;

  svg {
    position: absolute;
    top: 0;
    left: 0;
  }
`;

/** The ruler being drawn, with its running distance. */
const RulerDraftPreview: FC<{
  preview: RulerAnnotation;
  viewport: MapViewport;
  isGlobeEnabled?: boolean;
}> = ({preview, viewport, isGlobeEnabled}) => {
  const {width, height} = viewport;
  return (
    <DraftLayer style={{width, height}}>
      <svg width={width} height={height}>
        <AnnotationNode
          annotation={preview}
          viewport={viewport}
          isGlobeEnabled={isGlobeEnabled}
          isEditing={false}
          isSelected={false}
        />
      </svg>
      <AnnotationText
        annotation={preview}
        viewport={viewport}
        isGlobeEnabled={isGlobeEnabled}
        isEditing={false}
        isSelected={false}
        isEditingText={false}
        onSelect={noop}
        onChangeText={noop}
        onUpdateAnnotation={noop}
      />
    </DraftLayer>
  );
};

export type RulerDraftOverlayProps = {
  points: RulerDraftPoints;
  /** The on-map points of a freehand stroke being dragged, which then replaces the cursor. */
  stroke?: RulerDraftPoints | null;
  viewport: MapViewport;
  mapIndex: number;
  isGlobeEnabled?: boolean;
  /** False draws nothing but keeps the drawing keys working. Defaults to true. */
  showPreview?: boolean;
  /** Enter, or a click on the last point. */
  onFinish: () => void;
  /** Esc or Backspace: drop the stroke being dragged, or else the last point. */
  onRemoveLastPoint: () => void;
};

/**
 * Preview of the ruler being drawn. It follows the pointer itself, so moving
 * the mouse re-renders only this overlay.
 */
export const RulerDraftOverlay: FC<RulerDraftOverlayProps> = ({
  points,
  stroke,
  viewport,
  mapIndex,
  isGlobeEnabled,
  showPreview = true,
  onFinish,
  onRemoveLastPoint
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pointer, setPointer] = useState<[number, number] | null>(null);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const bounds = containerRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      const inside = x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height;
      setPointer(inside ? [x, y] : null);
    };
    window.addEventListener('pointermove', onPointerMove);
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isKeyTarget(event.target)) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        onFinish();
      } else if (event.key === 'Escape' || event.key === 'Backspace') {
        event.preventDefault();
        onRemoveLastPoint();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onFinish, onRemoveLastPoint]);

  const cursor = useMemo(() => {
    if (!pointer) return null;
    const lngLat = viewport.unproject(pointer);
    return isLngLat(lngLat) && isInFrontOfCamera(lngLat, viewport)
      ? ([lngLat[0], lngLat[1]] as [number, number])
      : null;
  }, [pointer, viewport]);

  const preview = useMemo(
    () =>
      stroke
        ? makeRulerDraftPreview([...points, ...stroke], null, mapIndex)
        : makeRulerDraftPreview(points, cursor, mapIndex),
    [points, stroke, cursor, mapIndex]
  );

  if (!showPreview) return null;

  return (
    <DraftContainer ref={containerRef} data-testid="ruler-draft-overlay">
      {preview ? (
        <RulerDraftPreview preview={preview} viewport={viewport} isGlobeEnabled={isGlobeEnabled} />
      ) : null}
    </DraftContainer>
  );
};

export default RulerDraftOverlay;
