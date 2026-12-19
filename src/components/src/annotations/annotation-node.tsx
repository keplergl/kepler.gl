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
  getPolylineEndAngle,
  trimPolyline
} from './annotation-utils';

const HANDLE_RADIUS = 6;

const MoveHandle: FC<{id: string; x: number; y: number}> = ({id, x, y}) => {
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
      cursor="move"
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
  isSelected
}) => {
  if (!isEditing) return null;
  const marker = makeMarker(annotation, viewport) as RulerAnnotationMarker;
  const startVisible = !isGlobeEnabled || isPointVisibleOnGlobe(annotation.anchorPoint, viewport);
  const endVisible = !isGlobeEnabled || isPointVisibleOnGlobe(annotation.endPoint, viewport);
  // Keep both hit targets reachable, including when the endpoints coincide.
  // Dragging still applies its delta to the geographic endpoint, not this offset.
  const length = Math.hypot(marker.ex, marker.ey);
  const offset = startVisible && endVisible ? Math.max(0, (HANDLE_RADIUS * 2 + 2 - length) / 2) : 0;
  const dx = length > 0 ? marker.ex / length : 1;
  const dy = length > 0 ? marker.ey / length : 0;
  const startX = -dx * offset;
  const startY = -dy * offset;
  const endX = marker.ex + dx * offset;
  const endY = marker.ey + dy * offset;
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
          d={`M${startX},${startY} L0,0 M${marker.ex},${marker.ey} L${endX},${endY}`}
          fill="none"
          stroke="rgba(255,255,255,0.6)"
          strokeWidth={1}
          style={{pointerEvents: 'none'}}
        />
      ) : null}
      {startVisible ? (
        <MoveHandle id={`${annotation.id}:MOVE_RULER_START`} x={startX} y={startY} />
      ) : null}
      {endVisible ? <MoveHandle id={`${annotation.id}:MOVE_RULER_END`} x={endX} y={endY} /> : null}
      {isSelected ? (
        <>
          {startVisible ? (
            <circle
              cx={startX}
              cy={startY}
              r={HANDLE_RADIUS + 2}
              fill="none"
              stroke="rgba(64,169,255,0.6)"
              strokeWidth={2}
            />
          ) : null}
          {endVisible ? (
            <circle
              cx={endX}
              cy={endY}
              r={HANDLE_RADIUS + 2}
              fill="none"
              stroke="rgba(64,169,255,0.6)"
              strokeWidth={2}
            />
          ) : null}
        </>
      ) : null}
    </g>
  );
};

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
      // A globe path begins or ends at an endpoint only while that endpoint is visible.
      const linePoints: [number, number][] = rulerMarker.points ?? [
        [0, 0],
        [rulerMarker.ex, rulerMarker.ey]
      ];
      const {lineStyle} = ruler;
      const lineMarkers = (['start', 'end'] as const).flatMap((end, index) => {
        const geometry =
          endpoints[index].visible && linePoints.length >= 2
            ? getRulerLineMarkerGeometry(
                end === 'start' ? lineStyle?.startMarker : lineStyle?.endMarker,
                lineWidth,
                lineStyle
              )
            : null;
        if (!geometry) return [];
        const [px, py] = end === 'start' ? linePoints[0] : linePoints[linePoints.length - 1];
        return [{end, geometry, x: px, y: py, angle: getPolylineEndAngle(linePoints, end)}];
      });
      const startInset = lineMarkers.find(m => m.end === 'start')?.geometry.inset ?? 0;
      const endInset = lineMarkers.find(m => m.end === 'end')?.geometry.inset ?? 0;
      const linePath =
        startInset || endInset
          ? trimPolyline(linePoints, startInset, endInset)
              .map(([px, py], index) => `${index ? 'L' : 'M'}${px},${py}`)
              .join(' ')
          : rulerMarker.path ?? `M0,0 L${rulerMarker.ex},${rulerMarker.ey}`;
      body = (
        <>
          {ruler.rulerStyle?.dimensionLine ? (
            <path
              data-annotation-part="dimension-extensions"
              d={visibleEndpoints.map(({x, y}) => `M${x},${y} L${x + dx},${y + dy}`).join(' ')}
              stroke={lineColor}
              fill="none"
              strokeWidth={lineWidth}
            />
          ) : null}
          <g transform={`translate(${dx},${dy})`}>
            <path
              data-annotation-part="ruler-line"
              d={linePath}
              stroke={lineColor}
              fill="none"
              strokeWidth={lineWidth}
              strokeLinecap={lineStyle?.cap ?? 'round'}
              strokeDasharray={getAnnotationLineDashArray(lineStyle, lineWidth)}
            />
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
            {ruler.rulerStyle?.dimensionLine ? (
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
