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

/** Bring a click on another world copy back to [-180, 180]. */
function normalizeLongitude(lng: number): number {
  return lng >= -180 && lng <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180;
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
  if (!isLngLat(coordinate)) return {points, finish: false};
  const last = points[points.length - 1];
  if (last) {
    // The map may show the last point on another world copy than the one it was placed on.
    const shift = Math.round((coordinate[0] - last[0]) / 360) * 360;
    const [x, y] = viewport.project([last[0] + shift, last[1]]);
    if (Math.hypot(screenPoint[0] - x, screenPoint[1] - y) <= RULER_DRAFT_FINISH_RADIUS) {
      return {points, finish: true};
    }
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

export type RulerDraftOverlayProps = {
  points: RulerDraftPoints;
  viewport: MapViewport;
  mapIndex: number;
  isGlobeEnabled?: boolean;
  /** Enter, or a click on the last point. */
  onFinish: () => void;
  /** Esc or Backspace: drop the last point. */
  onRemoveLastPoint: () => void;
};

/**
 * Preview of the ruler being drawn. It follows the pointer itself, so moving
 * the mouse re-renders only this overlay.
 */
export const RulerDraftOverlay: FC<RulerDraftOverlayProps> = ({
  points,
  viewport,
  mapIndex,
  isGlobeEnabled,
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
    return isLngLat(lngLat) ? ([lngLat[0], lngLat[1]] as [number, number]) : null;
  }, [pointer, viewport]);

  const preview = useMemo(
    () => makeRulerDraftPreview(points, cursor, mapIndex),
    [points, cursor, mapIndex]
  );

  const {width, height} = viewport;
  return (
    <DraftContainer ref={containerRef} data-testid="ruler-draft-overlay">
      {preview ? (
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
      ) : null}
    </DraftContainer>
  );
};

export default RulerDraftOverlay;
