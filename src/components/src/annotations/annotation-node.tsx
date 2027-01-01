// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {FC} from 'react';
import {useDraggable} from '@dnd-kit/core';
import {Annotation, AnnotationWithArm, RulerAnnotation} from '@kepler.gl/types';
import {AnnotationKind} from '@kepler.gl/constants';
import {getAnnotationLineDashArray} from '@kepler.gl/utils';
import {
  makeMarker,
  MapViewport,
  CircleAnnotationMarker,
  RulerAnnotationMarker,
  getRulerDimensionOffset,
  getRulerLabelAngle,
  isPointVisibleOnGlobe,
  getElevationGuide,
  getVerticalScaleGeometry,
  hasAnnotationLabel,
  getRulerLineMarkerGeometry,
  getRulerArrowSize,
  getArrowsAlongPolyline,
  getPolylineEndAngle,
  getPolylineLength,
  trimPolyline,
  hasRulerDimensionLine,
  getRulerVertices,
  getRulerSegmentMidpoints,
  insertRulerVertex,
  removeRulerVertex,
  canInsertRulerVertex
} from './annotation-utils';

const HANDLE_RADIUS = 6;

const MoveHandle: FC<{id: string; x: number; y: number; label?: string; onRemove?: () => void}> = ({
  id,
  x,
  y,
  label,
  onRemove
}) => {
  const {attributes, listeners, setNodeRef} = useDraggable({id});
  return (
    <circle
      ref={setNodeRef as any}
      {...listeners}
      {...attributes}
      {...(label ? {'aria-label': label} : {})}
      {...(onRemove
        ? {
            // Right-click or Delete removes the point instead of opening the map menu.
            onContextMenu: (event: React.MouseEvent) => {
              event.preventDefault();
              event.stopPropagation();
              onRemove();
            },
            onKeyDown: (event: React.KeyboardEvent) => {
              if (event.key === 'Delete' || event.key === 'Backspace') {
                event.preventDefault();
                onRemove();
              }
            }
          }
        : {})}
      cx={x}
      cy={y}
      r={HANDLE_RADIUS}
      fill="transparent"
      stroke="rgba(255,255,255,0.6)"
      strokeWidth={1}
      cursor="move"
      style={{pointerEvents: 'all'}}
    />
  );
};

/** Click to split a segment at its midpoint, or drag to place the new point. */
const InsertHandle: FC<{id: string; x: number; y: number; label: string; onInsert: () => void}> = ({
  id,
  x,
  y,
  label,
  onInsert
}) => {
  const {attributes, listeners, setNodeRef} = useDraggable({id});
  return (
    <circle
      ref={setNodeRef as any}
      {...listeners}
      {...attributes}
      aria-label={label}
      data-annotation-part="ruler-insert-handle"
      onClick={onInsert}
      cx={x}
      cy={y}
      r={HANDLE_RADIUS - 2}
      fill="rgba(255,255,255,0.3)"
      stroke="rgba(255,255,255,0.6)"
      strokeWidth={1}
      cursor="copy"
      style={{pointerEvents: 'all'}}
    />
  );
};

const ResizeHandle: FC<{id: string; x: number; y: number}> = ({id, x, y}) => {
  const {attributes, listeners, setNodeRef} = useDraggable({id});
  return (
    <circle
      ref={setNodeRef as any}
      {...listeners}
      {...attributes}
      cx={x}
      cy={y}
      r={HANDLE_RADIUS}
      fill="transparent"
      stroke="rgba(255,255,255,0.6)"
      strokeWidth={1}
      cursor="ew-resize"
      style={{pointerEvents: 'all'}}
    />
  );
};

export type AnnotationNodeProps = {
  isGlobeEnabled?: boolean;
  annotation: Annotation;
  opacity?: number;
  viewport: MapViewport;
  isEditing: boolean;
  isSelected: boolean;
};

export type RulerEndpointHandlesProps = {
  isGlobeEnabled?: boolean;
  annotation: RulerAnnotation;
  opacity?: number;
  viewport: MapViewport;
  isEditing: boolean;
  isSelected: boolean;
  /** Enables adding and removing path points; omitted leaves only dragging. */
  onUpdateAnnotation?: (changes: Partial<RulerAnnotation>) => void;
};

/**
 * Ruler handles render in a dedicated SVG above midpoint text so even a short
 * ruler remains draggable when its label overlaps an endpoint.
 */
export const RulerEndpointHandles: FC<RulerEndpointHandlesProps> = ({
  isGlobeEnabled,
  annotation,
  opacity = 1,
  viewport,
  isEditing,
  isSelected,
  onUpdateAnnotation
}) => {
  if (!isEditing) return null;
  const marker = makeMarker(annotation, viewport) as RulerAnnotationMarker;
  const vertices = getRulerVertices(annotation);
  const last = vertices.length - 1;
  const visible = vertices.map(point => !isGlobeEnabled || isPointVisibleOnGlobe(point, viewport));
  const positions = marker.vertices.map(([vx, vy]) => ({x: vx, y: vy}));
  // Keep both hit targets of a single segment reachable, including when the
  // endpoints coincide. Dragging still applies its delta to the geographic
  // endpoint, not this offset.
  const length = Math.hypot(marker.ex, marker.ey);
  const offset =
    last === 1 && visible[0] && visible[1] ? Math.max(0, (HANDLE_RADIUS * 2 + 2 - length) / 2) : 0;
  const dx = length > 0 ? marker.ex / length : 1;
  const dy = length > 0 ? marker.ey / length : 0;
  if (offset > 0) {
    positions[0] = {x: -dx * offset, y: -dy * offset};
    positions[1] = {x: marker.ex + dx * offset, y: marker.ey + dy * offset};
  }
  const canRemove = Boolean(onUpdateAnnotation) && vertices.length > 2;
  // A short segment has no room for an insert handle that would not cover its point handles.
  const midpoints =
    isSelected && onUpdateAnnotation && canInsertRulerVertex(annotation)
      ? getRulerSegmentMidpoints(annotation, viewport, isGlobeEnabled).map((midpoint, segment) => {
          const [x0, y0] = marker.vertices[segment];
          const [x1, y1] = marker.vertices[segment + 1];
          return Math.hypot(x1 - x0, y1 - y0) >= HANDLE_RADIUS * 4 ? midpoint : null;
        })
      : [];
  const handleId = (index: number) =>
    index === 0
      ? `${annotation.id}:MOVE_RULER_START`
      : index === last
      ? `${annotation.id}:MOVE_RULER_END`
      : `${annotation.id}:MOVE_RULER_VERTEX:${index}`;
  return (
    <g
      data-annotation-id={annotation.id}
      data-annotation-part="handles"
      transform={`translate(${marker.x},${marker.y})`}
      style={{
        opacity,
        display: opacity === 0 ? 'none' : undefined,
        visibility: opacity === 0 ? 'hidden' : undefined,
        pointerEvents: opacity === 0 ? 'none' : undefined
      }}
    >
      {offset > 0 ? (
        <path
          d={`M${positions[0].x},${positions[0].y} L0,0 M${marker.ex},${marker.ey} L${positions[1].x},${positions[1].y}`}
          fill="none"
          stroke="rgba(255,255,255,0.6)"
          strokeWidth={1}
          style={{pointerEvents: 'none'}}
        />
      ) : null}
      {midpoints.map((midpoint, segment) =>
        midpoint ? (
          <InsertHandle
            key={`insert-${segment}`}
            id={`${annotation.id}:INSERT_RULER_VERTEX:${segment}`}
            x={midpoint.x}
            y={midpoint.y}
            label={`Add a point to segment ${segment + 1}`}
            onInsert={() =>
              onUpdateAnnotation?.(insertRulerVertex(annotation, segment, isGlobeEnabled))
            }
          />
        ) : null
      )}
      {positions.map(({x, y}, index) =>
        visible[index] ? (
          <MoveHandle
            key={index}
            id={handleId(index)}
            x={x}
            y={y}
            label={`Ruler point ${index + 1} of ${vertices.length}`}
            onRemove={
              canRemove
                ? () => onUpdateAnnotation?.(removeRulerVertex(annotation, index))
                : undefined
            }
          />
        ) : null
      )}
      {isSelected
        ? positions.map(({x, y}, index) =>
            visible[index] ? (
              <circle
                key={`selected-${index}`}
                cx={x}
                cy={y}
                r={HANDLE_RADIUS + 2}
                fill="none"
                stroke="rgba(64,169,255,0.6)"
                strokeWidth={2}
              />
            ) : null
          )
        : null}
    </g>
  );
};

/** Arrows along every visible stretch of a ruler, whose points are relative to x/y on screen. */
function getRulerArrowsPath(
  paths: [number, number][][],
  size: NonNullable<ReturnType<typeof getRulerArrowSize>>,
  viewport: MapViewport,
  x: number,
  y: number
): string {
  // An arrow is drawn while any part of it can be on screen. One at an endpoint can lie up to
  // half its length from its place along a path that turns.
  const reach = size.length / 2 + Math.hypot(size.length, size.half);
  const bounds = [
    -x - reach,
    -y - reach,
    viewport.width - x + reach,
    viewport.height - y + reach
  ] as const;
  return paths
    .map(path => getArrowsAlongPolyline(path, size, bounds))
    .filter(Boolean)
    .join(' ');
}

const AnnotationNode: FC<AnnotationNodeProps> = ({
  isGlobeEnabled,
  annotation,
  opacity = 1,
  viewport,
  isEditing,
  isSelected
}) => {
  if (annotation.kind === AnnotationKind.TEXT && annotation.viewport) return null;
  const {lineColor, lineWidth} = annotation;
  const marker = makeMarker(annotation, viewport, isGlobeEnabled);
  const {kind, x, y, tx, ty} = marker;
  const elevation = annotation.kind === AnnotationKind.POINT ? annotation.elevation : undefined;
  const scale =
    annotation.kind === AnnotationKind.POINT
      ? getVerticalScaleGeometry(annotation, viewport, isGlobeEnabled)
      : null;
  const scaleOnly = Boolean(
    scale && !elevation && !hasAnnotationLabel(annotation) && !annotation.readout
  );
  const guide =
    annotation.kind === AnnotationKind.POINT
      ? getElevationGuide(annotation, viewport, isGlobeEnabled)
      : null;
  const arrW = 3 + lineWidth * 2;
  const isArm = 'armLength' in annotation;

  const moveHandle = isEditing ? (
    <MoveHandle id={`${annotation.id}:MOVE_POINT`} x={0} y={0} />
  ) : null;

  const selectionHighlight =
    isEditing && isSelected ? (
      <circle r={HANDLE_RADIUS + 2} fill="none" stroke="rgba(64,169,255,0.6)" strokeWidth={2} />
    ) : null;

  let body: React.ReactNode = null;

  switch (kind) {
    case AnnotationKind.CIRCLE: {
      const circleMarker = marker as CircleAnnotationMarker;
      body = (
        <>
          <circle
            r={circleMarker.r}
            fill="none"
            stroke={lineColor}
            strokeWidth={lineWidth}
            {...(isSelected && isEditing ? {strokeDasharray: '6 3'} : {})}
          />
          <path
            d={`M${circleMarker.ax},${circleMarker.ay} L${tx},${ty}`}
            stroke={lineColor}
            strokeWidth={lineWidth}
            fill="none"
            strokeLinecap="round"
          />
          {isEditing ? (
            <>
              {moveHandle}
              {selectionHighlight}
              <ResizeHandle id={`${annotation.id}:RESIZE`} x={circleMarker.r} y={0} />
            </>
          ) : null}
        </>
      );
      break;
    }
    case AnnotationKind.POINT:
    case AnnotationKind.ARROW:
      body = (
        <>
          {!scaleOnly ? (
            <path
              d={`M0,0 L${tx},${ty}`}
              stroke={lineColor}
              fill="none"
              strokeWidth={lineWidth}
              strokeLinecap="round"
            />
          ) : null}
          {kind === AnnotationKind.ARROW ? (
            <path
              transform={
                isArm ? `rotate(${90 + (annotation as AnnotationWithArm).angle})` : undefined
              }
              d={`M0,${lineWidth} L${-arrW},${-arrW} L${arrW},${-arrW} Z`}
              stroke="none"
              fill={lineColor}
            />
          ) : null}
          {kind === AnnotationKind.POINT && !scaleOnly && elevation?.marker !== 'none' ? (
            <circle
              r={elevation?.marker === 'ring' ? 6 : lineWidth * 1.5}
              fill={elevation?.marker === 'ring' ? 'none' : lineColor}
              stroke={elevation?.marker === 'ring' ? lineColor : 'none'}
              strokeWidth={lineWidth}
            />
          ) : null}
          {moveHandle}
          {selectionHighlight}
        </>
      );
      break;
    case AnnotationKind.RULER: {
      const rulerMarker = marker as RulerAnnotationMarker;
      const ruler = annotation as RulerAnnotation;
      const {dx, dy} = getRulerDimensionOffset(ruler, rulerMarker);
      const angle = (getRulerLabelAngle(rulerMarker) * Math.PI) / 180;
      const tickX = -Math.sin(angle) * 5;
      const tickY = Math.cos(angle) * 5;
      const endpoints = [
        {x: 0, y: 0, point: ruler.anchorPoint},
        {x: rulerMarker.ex, y: rulerMarker.ey, point: ruler.endPoint}
      ].map(endpoint => ({
        ...endpoint,
        visible: !isGlobeEnabled || isPointVisibleOnGlobe(endpoint.point, viewport)
      }));
      const visibleEndpoints = endpoints.filter(endpoint => endpoint.visible);
      const dimensionLine = hasRulerDimensionLine(ruler);
      // A globe path begins or ends at an endpoint only while that endpoint is visible.
      const {paths} = rulerMarker;
      const {lineStyle} = ruler;
      const lineMarkers = (['start', 'end'] as const).flatMap((end, index) => {
        const path = end === 'start' ? paths[0] : paths[paths.length - 1];
        const geometry =
          endpoints[index].visible && path?.length >= 2
            ? getRulerLineMarkerGeometry(
                end === 'start' ? lineStyle?.startMarker : lineStyle?.endMarker,
                lineWidth,
                lineStyle
              )
            : null;
        if (!geometry) return [];
        const [px, py] = end === 'start' ? path[0] : path[path.length - 1];
        return [{end, geometry, x: px, y: py, angle: getPolylineEndAngle(path, end)}];
      });
      const arrowSize = getRulerArrowSize(lineWidth, lineStyle);
      // Arrows along the path stop clear of an end marker; a line runs up to it.
      const insetFor = (end: 'start' | 'end') => {
        const geometry = lineMarkers.find(m => m.end === end)?.geometry;
        if (!geometry) return 0;
        return arrowSize ? geometry.extent + arrowSize.gap / 2 : geometry.inset;
      };
      const startInset = insetFor('start');
      const endInset = insetFor('end');
      const drawnPaths =
        startInset || endInset
          ? paths
              .map((path, index) => {
                const start = index === 0 ? startInset : 0;
                const end = index === paths.length - 1 ? endInset : 0;
                const trimmed = trimPolyline(path, start, end);
                // An arrow longer than what is left would run into the end marker.
                return arrowSize && (start || end) && getPolylineLength(trimmed) < arrowSize.length
                  ? []
                  : trimmed;
              })
              .filter(path => path.length)
          : paths;
      const linePath =
        startInset || endInset
          ? drawnPaths
              .map(path =>
                path.map(([px, py], index) => `${index ? 'L' : 'M'}${px},${py}`).join(' ')
              )
              .join(' ')
          : rulerMarker.path ?? `M0,0 L${rulerMarker.ex},${rulerMarker.ey}`;
      body = (
        <>
          {dimensionLine ? (
            <path
              data-annotation-part="dimension-extensions"
              d={visibleEndpoints.map(({x, y}) => `M${x},${y} L${x + dx},${y + dy}`).join(' ')}
              stroke={lineColor}
              fill="none"
              strokeWidth={lineWidth}
            />
          ) : null}
          <g transform={`translate(${dx},${dy})`}>
            {arrowSize ? (
              <path
                data-annotation-part="ruler-arrows"
                d={getRulerArrowsPath(drawnPaths, arrowSize, viewport, x + dx, y + dy)}
                stroke="none"
                fill={lineColor}
              />
            ) : (
              <path
                data-annotation-part="ruler-line"
                d={linePath}
                stroke={lineColor}
                fill="none"
                strokeWidth={lineWidth}
                strokeLinecap={lineStyle?.cap ?? 'round'}
                strokeDasharray={getAnnotationLineDashArray(lineStyle, lineWidth)}
              />
            )}
            {lineMarkers.map(({end, geometry, x: px, y: py, angle}) => (
              <path
                key={end}
                data-annotation-part={`ruler-${end}-marker`}
                transform={`translate(${px},${py}) rotate(${angle})`}
                d={geometry.d}
                fill={geometry.filled ? lineColor : 'none'}
                stroke={geometry.filled ? 'none' : lineColor}
                strokeWidth={lineWidth}
                strokeLinecap={lineStyle?.cap ?? 'round'}
                strokeLinejoin="round"
              />
            ))}
            {dimensionLine ? (
              <path
                data-annotation-part="dimension-ticks"
                d={visibleEndpoints
                  .map(({x, y}) => `M${x - tickX},${y - tickY} L${x + tickX},${y + tickY}`)
                  .join(' ')}
                stroke={lineColor}
                fill="none"
                strokeWidth={lineWidth}
              />
            ) : null}
          </g>
        </>
      );
      break;
    }
    default:
      body = (
        <>
          {moveHandle}
          {selectionHighlight}
        </>
      );
  }

  return (
    <g
      data-annotation-id={annotation.id}
      data-annotation-part="shape"
      transform={`translate(${x},${y})`}
      style={{
        opacity,
        display: opacity === 0 ? 'none' : undefined,
        visibility: opacity === 0 ? 'hidden' : undefined,
        pointerEvents: opacity === 0 ? 'none' : undefined
      }}
    >
      {scale ? (
        <g
          data-annotation-part="vertical-scale"
          fill="none"
          stroke={lineColor}
          strokeWidth={lineWidth}
        >
          <path data-annotation-part="scale-axis" d={scale.path} />
          <path
            data-annotation-part="scale-ticks"
            d={scale.ticks
              .map(tick => `M${tick.dx - 4},${tick.dy} L${tick.dx + 4},${tick.dy}`)
              .join(' ')}
          />
        </g>
      ) : null}
      {guide ? (
        <path
          data-annotation-part="elevation-guide"
          d={`M0,0 L${guide.ex},${guide.ey}`}
          fill="none"
          stroke={lineColor}
          strokeWidth={lineWidth}
          strokeDasharray={elevation?.guide === 'dashed' ? '6 3' : undefined}
        />
      ) : null}
      {!scale || !isGlobeEnabled || isPointVisibleOnGlobe(annotation.anchorPoint, viewport)
        ? body
        : null}
    </g>
  );
};

export default AnnotationNode;
