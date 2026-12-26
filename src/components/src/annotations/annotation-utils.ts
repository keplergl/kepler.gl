// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {
  SerializedEditorState,
  SerializedElementNode,
  SerializedLexicalNode,
  SerializedTextNode
} from 'lexical';
import {
  addMetersToLngLat,
  lngLatToWorld,
  MAX_LATITUDE,
  WebMercatorViewport,
  worldToLngLat
} from '@math.gl/web-mercator';
import {
  Annotation,
  AnnotationLineMarker,
  AnnotationLineStyle,
  AnnotationWithArm,
  RulerAnnotation,
  AnnotationElevation,
  PointAnnotation
} from '@kepler.gl/types';
import {
  ELEVATION_UNIT_METERS,
  getElevationReferenceStatus,
  getAnnotationVerticalScaleTicks,
  MAX_RULER_WAYPOINTS
} from '@kepler.gl/utils';
import {formatLineLengthLabel} from '@kepler.gl/layers';
import {point} from '@turf/helpers';
import distance from '@turf/distance';
import {
  normalizeRulerSegmentCurvature,
  normalizeRulerSmoothing,
  normalizeRulerStyle
} from '@kepler.gl/utils';
import {
  AnnotationKind,
  AnnotationTextSide,
  AnnotationTextVerticalPosition,
  ANNOTATION_ANGLE_BY_PLACEMENT,
  isAnnotationWithArm,
  isLeftOriented,
  isBelowOriented,
  textPlacementFromAngle
} from '@kepler.gl/constants';

export function firstTextNode(
  node: SerializedLexicalNode,
  requireContent = false
): SerializedTextNode | undefined {
  if (!node) return undefined;
  if (node.type === 'text') {
    const text = node as SerializedTextNode;
    return !requireContent || (typeof text.text === 'string' && text.text.trim())
      ? text
      : undefined;
  }
  const children = (node as SerializedElementNode).children;
  if (!Array.isArray(children)) return undefined;
  for (const child of children) {
    const text = firstTextNode(child, requireContent);
    if (text) return text;
  }
  return undefined;
}

/**
 * CSS color of the first text run, whose formatting computed ruler, elevation and
 * readout labels share. Undefined when the text has no explicit color.
 */
export function getAnnotationTextColor(annotation: Annotation): string | undefined {
  const {root} = (annotation.editorState as SerializedEditorState | undefined) ?? {};
  const style = root && firstTextNode(root)?.style;
  return style?.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)?.[1].trim();
}

/** Match Lexical's precedence: a saved editor state overrides the plain-text fallback. */
export function hasAnnotationLabel(annotation: Annotation): boolean {
  const blocks = (annotation.editorState as SerializedEditorState | undefined)?.root?.children;
  return Array.isArray(blocks)
    ? blocks.some(node => firstTextNode(node, true))
    : Boolean(annotation.label?.trim());
}

export type LngLatAltitude = [number, number] | [number, number, number];

export type MapViewport = {
  project: (lngLat: number[]) => number[];
  unproject: (xy: number[]) => number[];
  projectPosition?: (lngLat: number[]) => number[];
  cameraPosition?: ReadonlyArray<number>;
  longitude: number;
  latitude: number;
  width: number;
  height: number;
  zoom: number;
};

/** Screen-space pick that returns a world position, optionally with altitude. */
export type PickWorldPosition = (
  screen: [number, number]
) => ReadonlyArray<number> | null | undefined;

export type PickElevation = (
  screen: [number, number],
  field: NonNullable<AnnotationElevation['field']>
) => {coordinate: ReadonlyArray<number>; value: number | null} | null;

// The SVG and text overlays share immutable annotation/viewport inputs. Weak
// keys release geometry when either an annotation or a camera frame is replaced.
const verticalScaleGeometryCache = new WeakMap<
  PointAnnotation,
  WeakMap<MapViewport, Map<boolean, ReturnType<typeof projectVerticalScaleGeometry>>>
>();

/** Project once per annotation/view so the SVG and text overlays share tick geometry. */
export function getVerticalScaleGeometry(
  annotation: PointAnnotation,
  viewport: MapViewport,
  globe = false
) {
  if (!annotation.verticalScale) return null;
  let views = verticalScaleGeometryCache.get(annotation);
  if (!views) {
    views = new WeakMap();
    verticalScaleGeometryCache.set(annotation, views);
  }
  let projections = views.get(viewport);
  if (!projections) {
    projections = new Map();
    views.set(viewport, projections);
  }
  if (!projections.has(globe)) {
    projections.set(globe, projectVerticalScaleGeometry(annotation, viewport, globe));
  }
  return projections.get(globe) ?? null;
}

/** Project a signed scale at one geographic footprint; tick labels remain screen-aligned. */
function projectVerticalScaleGeometry(
  annotation: PointAnnotation,
  viewport: MapViewport,
  globe = false
) {
  if (!annotation.verticalScale) return null;
  const [x, y] = viewport.project(onNearestWorldCopy(annotation.anchorPoint, viewport));
  if (![x, y].every(Number.isFinite)) return null;
  const ticks = getAnnotationVerticalScaleTicks(annotation.verticalScale).map(tick => {
    const point: [number, number, number] = [
      annotation.anchorPoint[0],
      annotation.anchorPoint[1],
      tick.height
    ];
    const [tx, ty] = viewport.project(onNearestWorldCopy(point, viewport));
    return {
      ...tick,
      x: tx,
      y: ty,
      dx: tx - x,
      dy: ty - y,
      visible: [tx, ty].every(Number.isFinite) && (!globe || isPointVisibleOnGlobe(point, viewport))
    };
  });
  const path = ticks
    .slice(1)
    .flatMap((tick, i) =>
      tick.visible && ticks[i].visible
        ? [`M${ticks[i].dx},${ticks[i].dy} L${tick.dx},${tick.dy}`]
        : []
    )
    .join(' ');
  return {path, ticks: ticks.filter(tick => tick.visible)};
}

/** A geographic vertical, not a screen-space line dropped straight down. */
export function getElevationGuide(
  annotation: PointAnnotation,
  viewport: MapViewport,
  globe = false
) {
  const elevation = annotation.elevation;
  if (!elevation || elevation.guide === 'none' || getElevationReferenceStatus(elevation))
    return null;
  const reference = elevation.reference;
  if (
    elevation.source !== 'map' &&
    reference?.source === 'terrain' &&
    reference.displayZ === undefined
  )
    return null;
  const z =
    elevation.source === 'map'
      ? 0
      : reference?.displayZ ??
        (reference?.value == null ? NaN : reference.value * ELEVATION_UNIT_METERS[reference.unit]);
  if (!Number.isFinite(z)) return null;
  const point: [number, number, number] = [annotation.anchorPoint[0], annotation.anchorPoint[1], z];
  if (
    globe &&
    (!isPointVisibleOnGlobe(annotation.anchorPoint, viewport) ||
      !isPointVisibleOnGlobe(point, viewport))
  )
    return null;
  const [x, y] = viewport.project(onNearestWorldCopy(annotation.anchorPoint, viewport));
  const [ex, ey] = viewport.project(onNearestWorldCopy(point, viewport));
  return [x, y, ex, ey].every(Number.isFinite) ? {ex: ex - x, ey: ey - y} : null;
}

export type BaseAnnotationMarker = {
  kind: AnnotationKind;
  x: number;
  y: number;
  tx: number;
  ty: number;
};

export type CircleAnnotationMarker = BaseAnnotationMarker & {
  kind: AnnotationKind.CIRCLE;
  ax: number;
  ay: number;
  r: number;
};

export type RulerAnnotationMarker = BaseAnnotationMarker & {
  kind: AnnotationKind.RULER;
  /** Last point and label anchor, relative to x/y. */
  ex: number;
  ey: number;
  mx: number;
  my: number;
  /** Projected path points, start to end, relative to x/y. */
  vertices: [number, number][];
  /**
   * Visible stretches of the drawn path, relative to x/y. A globe path starts or ends
   * at an endpoint only while that endpoint is visible.
   */
  paths: [number, number][][];
  path?: string;
  labelAngle?: number;
  labelVisible?: boolean;
};

export function getRulerLabelAngle(marker: RulerAnnotationMarker): number {
  const angle = marker.labelAngle ?? (Math.atan2(marker.ey, marker.ex) * 180) / Math.PI;
  return angle >= 90 ? angle - 180 : angle < -90 ? angle + 180 : angle;
}

/** A ruler's points in path order: the start, its waypoints, then the end. */
export function getRulerVertices(annotation: RulerAnnotation): LngLatAltitude[] {
  return [annotation.anchorPoint, ...(annotation.waypoints ?? []), annotation.endPoint];
}

/** Dimension lines offset one straight measurement, so a multi-segment path or an arc has none. */
export function hasRulerDimensionLine(annotation: RulerAnnotation): boolean {
  return Boolean(
    annotation.rulerStyle?.dimensionLine &&
      !annotation.waypoints?.length &&
      !normalizeRulerSegmentCurvature(annotation.segmentCurvature, 1)
  );
}

/** A screen-space translation of the projected line, including globe surface arcs. */
export function getRulerDimensionOffset(
  annotation: RulerAnnotation,
  marker: RulerAnnotationMarker
) {
  const style = normalizeRulerStyle(annotation.rulerStyle);
  const offset = hasRulerDimensionLine(annotation)
    ? style!.offset * (style!.placement === 'below' ? 1 : -1)
    : 0;
  const angle = degreesToRadians(getRulerLabelAngle(marker));
  return {dx: -Math.sin(angle) * offset, dy: Math.cos(angle) * offset};
}

/** Screen geometry of a ruler end marker, drawn with its tip at the origin pointing along +x. */
export type RulerLineMarkerGeometry = {
  d: string;
  filled: boolean;
  /** How far the line stops short of the endpoint, so it does not show past the marker. */
  inset: number;
  /** Farthest reach from the endpoint, used to keep endpoint labels clear. */
  extent: number;
  /** Farthest reach to either side of the line, used to keep the midpoint label clear. */
  halfHeight: number;
};

/**
 * A marker sized like the arrow annotation's head, which grows with the line width.
 * Markers are always solid, whatever the line's dash pattern.
 */
export function getRulerLineMarkerGeometry(
  marker: AnnotationLineMarker | undefined,
  lineWidth: number,
  lineStyle?: AnnotationLineStyle
): RulerLineMarkerGeometry | null {
  if (!marker || marker === 'none') return null;
  const width = Number.isFinite(lineWidth) && lineWidth > 0 ? lineWidth : 1;
  const scale = lineStyle?.markerScale ?? 1;
  const half = (3 + width * 2) * scale;
  const length = half + width * scale;
  // A round cap reaches half the width past the line's end.
  const capInset = (lineStyle?.cap ?? 'round') === 'round' ? width / 2 : 0;
  switch (marker) {
    case 'arrow':
      // Stop just inside the head's base so no seam shows between line and head.
      return {
        d: `M0,0 L${-length},${-half} L${-length},${half} Z`,
        filled: true,
        inset: Math.max(0, length - 1),
        extent: Math.hypot(length, half),
        halfHeight: half
      };
    case 'openArrow':
      return {
        d: `M${-length},${-half} L0,0 L${-length},${half}`,
        filled: false,
        inset: capInset,
        extent: Math.hypot(length, half) + width / 2,
        halfHeight: half + width / 2
      };
    case 'tick':
      return {
        d: `M0,${-half} L0,${half}`,
        filled: false,
        inset: capInset,
        extent: half + width / 2,
        halfHeight: half + width / 2
      };
    case 'dot': {
      const r = half * 0.6;
      return {
        d: `M${-r},0 a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0 Z`,
        filled: true,
        inset: 0,
        extent: r,
        halfHeight: r
      };
    }
    default:
      return null;
  }
}

/** Direction, in degrees, pointing out of a polyline at its first or last point. */
export function getPolylineEndAngle(
  points: readonly [number, number][],
  end: 'start' | 'end'
): number {
  const ordered = end === 'end' ? points : [...points].reverse();
  const [tipX, tipY] = ordered[ordered.length - 1] ?? [0, 0];
  for (let index = ordered.length - 2; index >= 0; index--) {
    const [x, y] = ordered[index];
    if (Math.hypot(tipX - x, tipY - y) > 1e-6) {
      return (Math.atan2(tipY - y, tipX - x) * 180) / Math.PI;
    }
  }
  // Coincident points have no direction: point the two ends apart along x.
  return end === 'end' ? 0 : 180;
}

/** Shorten a polyline at both ends by screen distances; empty when nothing is left. */
export function trimPolyline(
  points: readonly [number, number][],
  startInset: number,
  endInset: number
): [number, number][] {
  const trimStart = (line: [number, number][], inset: number): [number, number][] => {
    let remaining = inset;
    for (let index = 0; index < line.length - 1; index++) {
      const [x0, y0] = line[index];
      const [x1, y1] = line[index + 1];
      const length = Math.hypot(x1 - x0, y1 - y0);
      if (remaining < length) {
        const t = remaining / length;
        return [[x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], ...line.slice(index + 1)];
      }
      remaining -= length;
    }
    return [];
  };
  let line = points.map(([x, y]) => [x, y] as [number, number]);
  if (startInset > 0) line = trimStart(line, startInset);
  if (endInset > 0) line = trimStart(line.reverse(), endInset).reverse();
  return line.length >= 2 ? line : [];
}

/** Size, in pixels, of the arrows a line style draws in place of the line; null for a stroke. */
export function getRulerArrowSize(
  lineWidth: number,
  lineStyle?: AnnotationLineStyle
): {length: number; half: number; gap: number} | null {
  if (lineStyle?.dash !== 'arrows') return null;
  const width = Number.isFinite(lineWidth) && lineWidth > 0 ? lineWidth : 1;
  // The proportions of an arrow end marker.
  const base = (3 + width * 2) * (lineStyle.arrowScale ?? 1);
  const length = base + width * (lineStyle.arrowScale ?? 1);
  return {
    length,
    half: base * (lineStyle.arrowWidth ?? 1),
    gap: length * (lineStyle.arrowSpacing ?? 1)
  };
}

/** Length of a polyline on screen. */
export function getPolylineLength(points: readonly [number, number][]): number {
  return points
    .slice(1)
    .reduce(
      (total, [x, y], index) => total + Math.hypot(x - points[index][0], y - points[index][1]),
      0
    );
}

/** The share of a segment inside [minX, minY, maxX, maxY], as a start and end from 0 to 1. */
function clipSegment(
  [x0, y0]: readonly [number, number],
  [x1, y1]: readonly [number, number],
  [minX, minY, maxX, maxY]: readonly [number, number, number, number]
): [number, number] | null {
  let from = 0;
  let to = 1;
  for (const [origin, delta, min, max] of [
    [x0, x1 - x0, minX, maxX],
    [y0, y1 - y0, minY, maxY]
  ]) {
    if (delta === 0) {
      if (origin < min || origin > max) return null;
      continue;
    }
    const a = (min - origin) / delta;
    const b = (max - origin) / delta;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to ? [from, to] : null;
}

/**
 * SVG path of arrowheads spread evenly along a polyline, each pointing toward its end. The first
 * starts at the first point and the last one's tip is the last point, along the line's first and
 * last segments; a line too short for two has one at its middle. Only arrows inside `bounds` are built, since a zoomed-in line can be
 * millions of pixels long.
 */
export function getArrowsAlongPolyline(
  points: readonly [number, number][],
  {length, half, gap}: {length: number; half: number; gap: number},
  bounds: readonly [number, number, number, number]
): string {
  // Distance from the start to each point.
  const distances = [0];
  for (let index = 1; index < points.length; index++) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    distances.push(distances[index - 1] + Math.hypot(x1 - x0, y1 - y0));
  }
  const total = distances[distances.length - 1];
  if (!(total > 0) || !Number.isFinite(total)) return '';
  const count = Math.max(1, Math.floor((total + gap) / (length + gap)));
  const first = count > 1 ? length / 2 : total / 2;
  const step = count > 1 ? (total - length) / (count - 1) : 0;

  /** The point at a distance, searching outward from a nearby segment. */
  const pointAt = (distance: number, near: number): [number, number] => {
    let index = near;
    while (index > 0 && distance < distances[index]) index--;
    while (index < points.length - 2 && distance > distances[index + 1]) index++;
    const span = distances[index + 1] - distances[index];
    const t = span > 0 ? (distance - distances[index]) / span : 0;
    const [x0, y0] = points[index];
    const [x1, y1] = points[index + 1];
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  };
  const format = (x: number, y: number) => `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`;

  const arrows: string[] = [];
  let next = 0;
  for (let segment = 0; segment < points.length - 1 && next < count; segment++) {
    const start = distances[segment];
    const span = distances[segment + 1] - start;
    const visible = span > 0 && clipSegment(points[segment], points[segment + 1], bounds);
    if (!visible) continue;
    // Arrows belong to the segment holding their middle; `next` keeps a shared corner to one.
    const from = step ? Math.ceil((start + visible[0] * span - first) / step - 1e-6) : 0;
    const to = step
      ? Math.floor((start + visible[1] * span - first) / step + 1e-6)
      : first >= start && first <= start + span
      ? 0
      : -1;
    for (let index = Math.max(next, from); index <= Math.min(count - 1, to); index++) {
      const middle = first + index * step;
      let [cx, cy] = pointAt(middle, segment);
      // Point along the chord the arrow covers, so it turns smoothly through a curve or corner.
      const [bx, by] = pointAt(Math.max(0, middle - length / 2), segment);
      const [ax, ay] = pointAt(Math.min(total, middle + length / 2), segment);
      let dx = ax - bx;
      let dy = ay - by;
      if (Math.hypot(dx, dy) < 1e-6) {
        // The path doubles back under the arrow; follow its own segment instead.
        dx = points[segment + 1][0] - points[segment][0];
        dy = points[segment + 1][1] - points[segment][1];
      }
      const isFirst = count > 1 && index === 0;
      const isLast = count > 1 && index === count - 1;
      if (isFirst || isLast) {
        // A chord across a corner would miss the endpoint, or even point away from it.
        const angle = degreesToRadians(
          isFirst ? getPolylineEndAngle(points, 'start') + 180 : getPolylineEndAngle(points, 'end')
        );
        dx = Math.cos(angle);
        dy = Math.sin(angle);
        const [px, py] = isFirst ? points[0] : points[points.length - 1];
        const toCenter = isFirst ? length / 2 : -length / 2;
        cx = px + dx * toCenter;
        cy = py + dy * toCenter;
      }
      const norm = Math.hypot(dx, dy);
      const ux = dx / norm;
      const uy = dy / norm;
      const tailX = cx - (ux * length) / 2;
      const tailY = cy - (uy * length) / 2;
      arrows.push(
        `M${format(cx + (ux * length) / 2, cy + (uy * length) / 2)} ` +
          `L${format(tailX - uy * half, tailY + ux * half)} ` +
          `L${format(tailX + uy * half, tailY - ux * half)} Z`
      );
      next = index + 1;
    }
  }
  return arrows.join(' ');
}

export type AnnotationMarker =
  | BaseAnnotationMarker
  | CircleAnnotationMarker
  | RulerAnnotationMarker;

function degreesToRadians(degree: number): number {
  return degree * (Math.PI / 180);
}

function offsetLngLatByMeters(point: LngLatAltitude, eastMeters: number): LngLatAltitude {
  const shifted = addMetersToLngLat(point, [eastMeters, 0, 0]);
  // addMetersToLngLat returns [lng, lat]; keep altitude so rim and center
  // project from the same height.
  const altitude = point[2];
  if (altitude !== undefined && Number.isFinite(altitude)) {
    return [shifted[0], shifted[1], altitude];
  }
  return [shifted[0], shifted[1]];
}

function calcRadius(viewport: MapViewport, point: LngLatAltitude, radiusInMeters: number): number {
  const [x, y] = viewport.project(point);
  const [x1, y1] = viewport.project(offsetLngLatByMeters(point, radiusInMeters));
  const dx = x1 - x;
  const dy = y1 - y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * The copy of a point on the world nearest the view's centre. The map repeats the world past
 * ±180°, and a centre that crosses the antimeridian comes back within ±180°: projected as it is,
 * a point at 178° seen from a centre at -176° lands a whole world away, off screen.
 */
function onNearestWorldCopy(point: LngLatAltitude, viewport: MapViewport): LngLatAltitude {
  const shift = Math.round((viewport.longitude - point[0]) / 360) * 360;
  if (!shift || !Number.isFinite(shift)) return point;
  return point.length === 3 ? [point[0] + shift, point[1], point[2]] : [point[0] + shift, point[1]];
}

/** Share of the view's width and height, around its centre, that already shows a point well. */
export const VIEW_CENTER_SHARE = 0.8;

/**
 * Whether a point is on screen and inside the middle of the view, rather than near an edge,
 * off screen or behind the globe.
 */
export function isPointNearViewCenter(
  point: ReadonlyArray<number>,
  viewport: MapViewport,
  globe = false
): boolean {
  const lngLat: LngLatAltitude = [point[0], point[1]];
  if (globe && !isPointVisibleOnGlobe(lngLat, viewport)) return false;
  const [x, y] = viewport.project(globe ? lngLat : onNearestWorldCopy(lngLat, viewport));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return (
    Math.abs(x - viewport.width / 2) <= (viewport.width * VIEW_CENTER_SHARE) / 2 &&
    Math.abs(y - viewport.height / 2) <= (viewport.height * VIEW_CENTER_SHARE) / 2
  );
}

/** Find a geographic anchor inside the part of the map exposed by the swipe divider. */
export function getSwipeAnnotationAnchor(
  viewport: MapViewport,
  mapIndex: number,
  percentage: number
): [number, number] | null {
  const {width, height} = viewport;
  const divider = (width * Math.min(100, Math.max(0, percentage))) / 100;
  const left = mapIndex === 0 ? 0 : divider;
  const right = mapIndex === 0 ? divider : width;
  if (!(right > left && height > 0)) return null;

  const middleX = (left + right) / 2;
  const innerX = Math.max(left, Math.min(width / 2, right));
  const edgeX = innerX + Math.max(-0.5, Math.min(0.5, middleX - innerX));

  function anchorAt(x: number, y: number): [number, number] | null {
    const [lon, lat] = viewport.unproject([x, y]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    // A ray above the horizon can unproject past the edge of a Mercator map.
    if (viewport instanceof WebMercatorViewport && Math.abs(lat) > MAX_LATITUDE) return null;
    const [px, py, depth] = viewport.project(onNearestWorldCopy([lon, lat, 0], viewport));
    return px > left && px < right && py >= 0 && py < height && depth >= -1 && depth <= 1
      ? [lon, lat]
      : null;
  }

  function searchRow(y: number): [number, number] | null {
    let x = middleX;
    while (true) {
      const anchor = anchorAt(x, y);
      if (anchor) return anchor;
      if (Math.abs(x - innerX) < 1) return anchorAt(edgeX, y);
      x = (x + innerX) / 2;
    }
  }

  const center = searchRow(height / 2);
  if (center) return center;

  // The visible globe or nearest Mercator world includes the map center. Any
  // surface extending into the outer pane also crosses its inner edge. Check
  // one column there, bisecting the gaps between sampled rows to pixel precision.
  for (let divisions = 4; ; divisions *= 2) {
    for (let row = 1; row < divisions; row += 2) {
      const y = (height * row) / divisions;
      const edge = anchorAt(edgeX, y);
      if (edge) return searchRow(y) ?? edge;
    }
    if (height / divisions <= 1) return null;
  }
}

/** The shortest surface arc between two points, and how many samples draw it (at most 90). */
function getRulerArc(start: LngLatAltitude, end: LngLatAltitude) {
  const radians = Math.PI / 180;
  const lat = start[1] * radians;
  const endLat = end[1] * radians;
  const deltaLon = (end[0] - start[0]) * radians;
  const angle = angularDistanceDeg(start, end) * radians;
  const bearing = Math.atan2(
    Math.sin(deltaLon) * Math.cos(endLat),
    Math.cos(lat) * Math.sin(endLat) - Math.sin(lat) * Math.cos(endLat) * Math.cos(deltaLon)
  );
  // An even count includes the geographic midpoint exactly.
  const segments = Math.max(2, 2 * Math.ceil(angle / (4 * radians)));
  const pointAt = (fraction: number): LngLatAltitude => {
    if (fraction === 0) return start;
    if (fraction === 1) return end;
    const step = angle * fraction;
    const latitude = Math.asin(
      Math.max(
        -1,
        Math.min(
          1,
          Math.sin(lat) * Math.cos(step) + Math.cos(lat) * Math.sin(step) * Math.cos(bearing)
        )
      )
    );
    // Cancel the common cos(lat) factor before atan2 to avoid 0/0 and
    // cancellation at and near either pole.
    const longitude =
      start[0] * radians +
      Math.atan2(
        Math.sin(bearing) * Math.sin(step),
        Math.cos(lat) * Math.cos(step) - Math.sin(lat) * Math.sin(step) * Math.cos(bearing)
      );
    return [
      longitude / radians,
      latitude / radians,
      (start[2] || 0) + ((end[2] || 0) - (start[2] || 0)) * fraction
    ];
  };
  return {segments, pointAt};
}

/**
 * The visible stretch of an arc whose ends are both behind the horizon, as
 * fractions along it; null when it stays hidden. The visible side of the globe
 * is a spherical cap, so an arc enters and leaves it at most once. Checks the
 * arc's samples, so a crossing shorter than one sample (two degrees) is missed.
 */
function findHiddenArcCrossing(
  pointAt: (fraction: number) => LngLatAltitude,
  segments: number,
  viewport: MapViewport
): [number, number] | null {
  let first = -1;
  let last = -1;
  for (let index = 1; index < segments; index++) {
    if (isPointVisibleOnGlobe(pointAt(index / segments), viewport)) {
      if (first < 0) first = index;
      last = index;
    }
  }
  if (first < 0) return null;
  return [
    bisectHorizon(pointAt, (first - 1) / segments, first / segments, viewport),
    bisectHorizon(pointAt, (last + 1) / segments, last / segments, viewport)
  ];
}

/** Bisect the spherical arc, not its screen chord, to the visible side of the horizon. */
function bisectHorizon(
  pointAt: (fraction: number) => LngLatAltitude,
  hiddenAt: number,
  visibleAt: number,
  viewport: MapViewport
): number {
  let hidden = hiddenAt;
  let visible = visibleAt;
  for (let i = 0; i < 12; i++) {
    const middle = (visible + hidden) / 2;
    if (isPointVisibleOnGlobe(pointAt(middle), viewport)) visible = middle;
    else hidden = middle;
  }
  return visible;
}

/**
 * Whether any point or segment of a ruler's drawn path faces the camera. Points are checked
 * first; a long segment can still cross the visible side between two hidden points. A
 * curved ruler is checked along its curve, which can bend into view between hidden points.
 */
function isRulerPathVisibleOnGlobe(annotation: RulerAnnotation, viewport: MapViewport): boolean {
  const chain = unwrapRulerVertices(getRulerVertices(annotation));
  const vertices = getRulerDrawnPath(
    annotation,
    chain,
    smoothDrawSamples(viewport, chain.length - 1)
  );
  return (
    vertices.some(point => isPointVisibleOnGlobe(point, viewport)) ||
    vertices
      .slice(1)
      .some((point, index) => isRulerArcVisibleOnGlobe(vertices[index], point, viewport))
  );
}

/** Whether any part of the surface arc between two points faces the camera. */
function isRulerArcVisibleOnGlobe(
  start: LngLatAltitude,
  end: LngLatAltitude,
  viewport: MapViewport
): boolean {
  if (isPointVisibleOnGlobe(start, viewport) || isPointVisibleOnGlobe(end, viewport)) return true;
  const {segments, pointAt} = getRulerArc(start, end);
  return findHiddenArcCrossing(pointAt, segments, viewport) !== null;
}

/** Sample the shortest surface arc and keep the part on the visible side of the horizon. */
function projectRulerArc(start: LngLatAltitude, end: LngLatAltitude, viewport: MapViewport) {
  const {segments, pointAt} = getRulerArc(start, end);
  const points = Array.from({length: segments + 1}, (_, index) =>
    viewport.project(pointAt(index / segments))
  );
  const startVisible = isPointVisibleOnGlobe(start, viewport);
  const endVisible = isPointVisibleOnGlobe(end, viewport);
  if (startVisible && endVisible) {
    return {points, pathPoints: points, labelVisible: true, startVisible, endVisible, pointAt};
  }
  // Keep the visible stretch [from, to] of the arc, clipped at the horizon.
  let range: [number, number] | null;
  if (startVisible) {
    range = [0, bisectHorizon(pointAt, 1, 0, viewport)];
  } else if (endVisible) {
    range = [bisectHorizon(pointAt, 0, 1, viewport), 1];
  } else {
    // Both ends are hidden, but a long arc can still cross the visible side.
    range = findHiddenArcCrossing(pointAt, segments, viewport);
  }
  if (!range) {
    return {points, pathPoints: [], labelVisible: false, startVisible, endVisible, pointAt};
  }
  const [from, to] = range;
  const pathPoints = points.filter((_, index) => index / segments > from && index / segments < to);
  pathPoints.unshift(viewport.project(pointAt(from)));
  pathPoints.push(viewport.project(pointAt(to)));
  return {
    points,
    pathPoints,
    labelVisible: from <= 0.5 && 0.5 <= to,
    startVisible,
    endVisible,
    pointAt
  };
}

/**
 * Each point moved to the world copy nearest the one before it, so no segment
 * spans more than half a world. The first point is kept as given.
 */
function unwrapRulerVertices(vertices: LngLatAltitude[]): LngLatAltitude[] {
  const result: LngLatAltitude[] = [];
  vertices.forEach((point, index) => {
    if (!index) {
      result.push(point);
      return;
    }
    const shift = Math.round((result[index - 1][0] - point[0]) / 360) * 360;
    result.push(
      point.length === 3 ? [point[0] + shift, point[1], point[2]] : [point[0] + shift, point[1]]
    );
  });
  return result;
}

type WorldPoint = [number, number];
type BezierSegment = [WorldPoint, WorldPoint, WorldPoint, WorldPoint];

/** Pieces that measure each smoothed segment, so a ruler's length does not change with zoom. */
const SMOOTH_MEASURE_SAMPLES = 32;
/** Most pieces that draw one curved segment, and the whole path. */
const SMOOTH_DRAW_MAX_SAMPLES = 64;
const SMOOTH_DRAW_MAX_TOTAL = 2000;
/** Screen length of each drawn piece of a curved segment. */
const SMOOTH_DRAW_STEP_PX = 6;

/**
 * Cubic Bézier control points of each segment of a centripetal Catmull-Rom curve through
 * `points`, which never forms cusps or loops between points. `smoothing` pulls the
 * control points toward the segment's ends: 0 gives straight segments.
 */
function getSmoothSegments(points: WorldPoint[], smoothing: number): BezierSegment[] {
  // Centripetal parameterization: the square root of each chord's length.
  const knot = (a: WorldPoint, b: WorldPoint) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
  return points.slice(1).map((p2, index) => {
    const p1 = points[index];
    // A path end repeats its point, which starts the curve straight toward its neighbour.
    const p0 = points[index - 1] ?? p1;
    const p3 = points[index + 2] ?? p2;
    const d1 = knot(p0, p1);
    const d2 = knot(p1, p2);
    const d3 = knot(p2, p3);
    const control = (
      near: WorldPoint,
      far: WorldPoint,
      outer: WorldPoint,
      dOuter: number
    ): WorldPoint => {
      if (!(dOuter > 0) || !(d2 > 0)) return near;
      const a = dOuter * dOuter;
      const b = d2 * d2;
      const c = 2 * a + 3 * dOuter * d2 + b;
      const scale = 3 * dOuter * (dOuter + d2);
      const target = [0, 1].map(axis => (a * far[axis] - b * outer[axis] + c * near[axis]) / scale);
      return [
        near[0] + (target[0] - near[0]) * smoothing,
        near[1] + (target[1] - near[1]) * smoothing
      ];
    };
    return [p1, control(p1, p2, p0, d1), control(p2, p1, p3, d3), p2];
  });
}

function bezierPoint([p0, p1, p2, p3]: BezierSegment, t: number): WorldPoint {
  const u = 1 - t;
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]
  ];
}

/**
 * The arc of one segment as a cubic Bézier: a quadratic whose control point sits on the
 * segment's perpendicular bisector, so its peak rises `curvature` × the segment's length.
 * World y grows northward, so a positive curvature bends left of the direction of travel.
 * Null for a straight or zero-length segment.
 */
function getArcSegment(
  start: WorldPoint,
  end: WorldPoint,
  curvature: number
): BezierSegment | null {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  if (!curvature || !(Math.hypot(dx, dy) > 0)) return null;
  // The quadratic's peak is halfway between the chord's midpoint and its control point.
  const control: WorldPoint = [
    (start[0] + end[0]) / 2 - dy * 2 * curvature,
    (start[1] + end[1]) / 2 + dx * 2 * curvature
  ];
  const toward = (from: WorldPoint): WorldPoint => [
    from[0] + ((control[0] - from[0]) * 2) / 3,
    from[1] + ((control[1] - from[1]) * 2) / 3
  ];
  return [start, toward(start), toward(end), end];
}

function toWorld([lng, lat]: LngLatAltitude): WorldPoint {
  return lngLatToWorld([lng, clampLatitude(lat)]) as WorldPoint;
}

/**
 * Points along a curved path through `vertices`, on the same world copies. The curve is
 * computed in Web Mercator, so it keeps its shape at every zoom; altitude changes linearly
 * along each segment. `samplesFor` says how many pieces draw each curved segment; a straight
 * one (null) keeps only its end.
 */
function sampleRulerCurve(
  vertices: LngLatAltitude[],
  segments: (BezierSegment | null)[],
  samplesFor: (segment: BezierSegment) => number
): LngLatAltitude[] {
  const hasAltitude = vertices.some(vertex => vertex[2] !== undefined);
  const result: LngLatAltitude[] = [vertices[0]];
  segments.forEach((segment, index) => {
    const count = segment ? Math.max(1, Math.round(samplesFor(segment))) : 1;
    const fromAltitude = vertices[index][2] ?? 0;
    const toAltitude = vertices[index + 1][2] ?? 0;
    for (let step = 1; step < count; step++) {
      const t = step / count;
      const [lng, lat] = worldToLngLat(bezierPoint(segment!, t));
      result.push(
        hasAltitude ? [lng, lat, fromAltitude + (toAltitude - fromAltitude) * t] : [lng, lat]
      );
    }
    // Keep each placed point exact.
    result.push(vertices[index + 1]);
  });
  return result;
}

/**
 * The curve of each segment of a ruler chain, null where a segment is straight; null for an
 * all-straight path. Smoothing a path through waypoints takes precedence over arcs, and
 * `arcs: false` leaves arcs out, for measuring. The curve is built in Web Mercator, which
 * does not reach the poles, so a path with a point past MAX_LATITUDE stays straight rather
 * than bending toward the clamped latitude.
 */
function getRulerCurveSegments(
  annotation: RulerAnnotation,
  chain: LngLatAltitude[],
  {arcs = true}: {arcs?: boolean} = {}
): (BezierSegment | null)[] | null {
  if (chain.length < 2 || !chain.every(([, lat]) => Math.abs(lat) <= MAX_LATITUDE)) return null;
  const smoothing = normalizeRulerSmoothing(annotation.smoothing);
  if (smoothing && chain.length > 2) return getSmoothSegments(chain.map(toWorld), smoothing);
  const curvature = arcs
    ? normalizeRulerSegmentCurvature(annotation.segmentCurvature, chain.length - 1)
    : undefined;
  if (!curvature) return null;
  const world = chain.map(toWorld);
  const segments = world
    .slice(1)
    .map((end, index) => getArcSegment(world[index], end, curvature[index] ?? 0));
  return segments.some(Boolean) ? segments : null;
}

/**
 * Each segment's halfway point along a curved ruler's path, on the chain's world copies;
 * null for a straight segment, and instead of the list for an all-straight path.
 */
function getRulerCurveMidpoints(
  annotation: RulerAnnotation,
  chain: LngLatAltitude[]
): (LngLatAltitude | null)[] | null {
  const segments = getRulerCurveSegments(annotation, chain);
  if (!segments) return null;
  return segments.map((segment, index) => {
    if (!segment) return null;
    const [lng, lat] = worldToLngLat(bezierPoint(segment, 0.5));
    const [from, to] = [chain[index][2], chain[index + 1][2]];
    return from !== undefined || to !== undefined
      ? [lng, lat, ((from ?? 0) + (to ?? 0)) / 2]
      : [lng, lat];
  });
}

/** The drawn path of a ruler chain: its points, or points along its curves. */
function getRulerDrawnPath(
  annotation: RulerAnnotation,
  chain: LngLatAltitude[],
  samplesFor: (segment: BezierSegment) => number,
  options?: {arcs?: boolean}
): LngLatAltitude[] {
  const segments = getRulerCurveSegments(annotation, chain, options);
  return segments ? sampleRulerCurve(chain, segments, samplesFor) : chain;
}

/** Enough pieces per segment that each is about SMOOTH_DRAW_STEP_PX long on screen. */
function smoothDrawSamples(viewport: MapViewport, segmentCount: number) {
  const pixelsPerUnit = 2 ** (Number.isFinite(viewport.zoom) ? viewport.zoom : 0);
  const cap = Math.max(
    1,
    Math.min(SMOOTH_DRAW_MAX_SAMPLES, Math.floor(SMOOTH_DRAW_MAX_TOTAL / segmentCount))
  );
  return ([p0, p1, p2, p3]: BezierSegment) => {
    const polygon =
      Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) +
      Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) +
      Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
    const pixels = polygon * pixelsPerUnit;
    return Number.isFinite(pixels)
      ? Math.min(cap, Math.max(1, Math.ceil(pixels / SMOOTH_DRAW_STEP_PX)))
      : cap;
  };
}

/** Where the label sits: the segment holding half the total geodesic length, and how far along it. */
function getRulerLabelSegment(vertices: LngLatAltitude[]): {index: number; fraction: number} {
  const lengths = vertices
    .slice(1)
    .map((point, index) => geodesicDistanceKm(vertices[index], point));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (!(total > 0)) return {index: 0, fraction: 0.5};
  let remaining = total / 2;
  for (let index = 0; index < lengths.length; index++) {
    if (remaining <= lengths[index]) return {index, fraction: remaining / lengths[index]};
    remaining -= lengths[index];
  }
  return {index: lengths.length - 1, fraction: 1};
}

function toPathString(paths: [number, number][][]): string {
  return paths
    .map(points => points.map(([px, py], index) => `${index ? 'L' : 'M'}${px},${py}`).join(' '))
    .join(' ');
}

function makeRulerMarker(
  annotation: RulerAnnotation,
  viewport: MapViewport,
  isGlobeEnabled: boolean,
  anchorPoint: LngLatAltitude,
  x: number,
  y: number
): RulerAnnotationMarker {
  const kind = AnnotationKind.RULER;
  const points = unwrapRulerVertices([anchorPoint, ...getRulerVertices(annotation).slice(1)]);
  // A point that cannot be projected collapses onto the one before it.
  const projectChain = (chain: LngLatAltitude[]) => {
    const projected: [number, number][] = [];
    chain.forEach((point, index) => {
      const [px, py] = viewport.project(point);
      projected.push(
        Number.isFinite(px) && Number.isFinite(py)
          ? [px - x, py - y]
          : index
          ? projected[index - 1]
          : [0, 0]
      );
    });
    return projected;
  };
  const screen = projectChain(points);
  // A curved ruler draws and labels along its curve; its handles stay on its points.
  const geographic = getRulerDrawnPath(
    annotation,
    points,
    smoothDrawSamples(viewport, points.length - 1)
  );
  const drawn = geographic === points ? screen : projectChain(geographic);
  const [ex, ey] = screen[screen.length - 1];
  const isSingleSegment = geographic.length === 2;
  // One curved segment is sampled evenly along its curve, so its middle sample is the arc's
  // peak, as a straight segment's label sits at its screen midpoint. A longer path labels
  // the middle of its total length.
  const half = (geographic.length - 1) / 2;
  const label =
    points.length === 2 && geographic !== points
      ? {index: Math.floor(half), fraction: half - Math.floor(half)}
      : getRulerLabelSegment(geographic);

  if (isGlobeEnabled) {
    const arcs = geographic
      .slice(1)
      .map((point, index) => projectRulerArc(geographic[index], point, viewport));
    // Join visible pieces of consecutive arcs; the horizon splits the path.
    const paths: [number, number][][] = [];
    let current: [number, number][] | null = null;
    for (const arc of arcs) {
      const points = arc.pathPoints.map(([px, py]) => [px - x, py - y] as [number, number]);
      if (!points.length) {
        current = null;
        continue;
      }
      if (current && arc.startVisible) current.push(...points.slice(1));
      else {
        current = points;
        paths.push(current);
      }
      if (!arc.endVisible) current = null;
    }
    const arc = arcs[label.index];
    const last = arc.points.length - 1;
    const position = label.fraction * last;
    // The legacy single-segment midpoint is an exact sample; take its neighbours for the angle.
    const lower = Number.isInteger(position) ? Math.max(0, position - 1) : Math.floor(position);
    const upper = Number.isInteger(position) ? Math.min(last, position + 1) : Math.ceil(position);
    const base = Math.floor(position);
    const next = Math.min(last, base + 1);
    const t = position - base;
    const mx = arc.points[base][0] + (arc.points[next][0] - arc.points[base][0]) * t - x;
    const my = arc.points[base][1] + (arc.points[next][1] - arc.points[base][1]) * t - y;
    const before = arc.points[lower];
    const after = arc.points[upper];
    return {
      kind,
      x,
      y,
      tx: mx,
      ty: my,
      ex,
      ey,
      mx,
      my,
      vertices: screen,
      paths,
      labelVisible: isSingleSegment
        ? arc.labelVisible
        : isPointVisibleOnGlobe(arc.pointAt(label.fraction), viewport),
      path: toPathString(paths),
      labelAngle: (Math.atan2(after[1] - before[1], after[0] - before[0]) * 180) / Math.PI
    };
  }

  const paths = [drawn];
  if (isSingleSegment) {
    const mx = ex / 2;
    const my = ey / 2;
    return {kind, x, y, tx: mx, ty: my, ex, ey, mx, my, vertices: screen, paths};
  }
  const [sx, sy] = drawn[label.index];
  const [nx, ny] = drawn[label.index + 1];
  const mx = sx + (nx - sx) * label.fraction;
  const my = sy + (ny - sy) * label.fraction;
  return {
    kind,
    x,
    y,
    tx: mx,
    ty: my,
    ex,
    ey,
    mx,
    my,
    vertices: screen,
    paths,
    path: toPathString(paths),
    labelAngle: (Math.atan2(ny - sy, nx - sx) * 180) / Math.PI
  };
}

export function makeMarker(
  annotation: Annotation,
  viewport: MapViewport,
  isGlobeEnabled = false
): AnnotationMarker {
  const {kind} = annotation;
  const anchorPoint = onNearestWorldCopy(annotation.anchorPoint, viewport);
  const angle = isAnnotationWithArm(annotation) ? degreesToRadians(annotation.angle) : 0;
  const [x, y] = viewport.project(anchorPoint);

  switch (kind) {
    case AnnotationKind.CIRCLE: {
      const {armLength, radiusInMeters} = annotation;
      const r = calcRadius(viewport, anchorPoint, radiusInMeters);
      const [ax, ay] = [Math.cos(angle) * r, Math.sin(angle) * r];
      const [tx, ty] = [Math.cos(angle) * (r + armLength), Math.sin(angle) * (r + armLength)];
      return {kind, x, y, ax, ay, tx, ty, r} as CircleAnnotationMarker;
    }
    case AnnotationKind.ARROW:
    case AnnotationKind.POINT: {
      const {armLength} = annotation;
      const [tx, ty] = [Math.cos(angle) * armLength, Math.sin(angle) * armLength];
      return {kind, x, y, tx, ty};
    }
    case AnnotationKind.RULER:
      return makeRulerMarker(annotation, viewport, isGlobeEnabled, anchorPoint, x, y);
    case AnnotationKind.TEXT:
    default:
      return {kind, x, y, tx: 0, ty: 0};
  }
}

export {isLeftOriented, isBelowOriented, textPlacementFromAngle};

export type AnnotationTextPlacement = {
  side: AnnotationTextSide;
  vertical: AnnotationTextVerticalPosition;
};

export function getTextPlacement(annotation: Annotation): AnnotationTextPlacement {
  const side: AnnotationTextSide =
    annotation.textSide ??
    (isAnnotationWithArm(annotation) && isLeftOriented(annotation.angle) ? 'left' : 'right');
  const vertical: AnnotationTextVerticalPosition =
    annotation.textVerticalPosition ??
    (isAnnotationWithArm(annotation) && isBelowOriented(annotation.angle) ? 'below' : 'above');
  return {side, vertical};
}

export function angleForTextPlacement(
  side: AnnotationTextSide,
  vertical: AnnotationTextVerticalPosition
): number {
  return ANNOTATION_ANGLE_BY_PLACEMENT[`${side}-${vertical}`];
}

export type AnnotationTextBoxStyle = {
  display?: 'none';
  minWidth?: number;
  width?: number | 'max-content';
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  borderTop?: string;
  borderBottom?: string;
  transform?: string;
  transformOrigin?: string;
  maxWidth?: number;
  maxHeight?: number;
  overflow?: 'hidden';
  boxSizing?: 'border-box';
};

export function getAnnotationTextBoxStyle(
  annotation: Annotation,
  viewport: MapViewport,
  isGlobeEnabled = false
): AnnotationTextBoxStyle {
  const {textWidth, lineColor, lineWidth, autoSize, kind} = annotation;
  if (kind === AnnotationKind.TEXT && annotation.viewport) {
    const {anchor, margin} = annotation.viewport;
    const x = Math.max(0, Math.min(margin[0], viewport.width / 2));
    const y = Math.max(0, Math.min(margin[1], viewport.height / 2));
    const maxWidth = Math.max(0, viewport.width - 2 * x);
    const maxHeight = Math.max(0, viewport.height - 2 * y);
    return {
      width: autoSize ? 'max-content' : textWidth || 120,
      maxWidth,
      maxHeight,
      boxSizing: 'border-box',
      overflow: 'hidden',
      ...(!maxWidth || !maxHeight ? {display: 'none' as const} : {}),
      ...(anchor.includes('left')
        ? {left: x}
        : anchor.includes('right')
        ? {right: x}
        : {left: viewport.width / 2, transform: 'translateX(-50%)'}),
      ...(anchor.includes('top')
        ? {top: y}
        : anchor.includes('bottom')
        ? {bottom: y}
        : {top: viewport.height / 2, transform: 'translateY(-50%)'})
    };
  }
  const marker = makeMarker(annotation, viewport, isGlobeEnabled);
  const {x, y, tx, ty} = marker;
  const {side, vertical} = getTextPlacement(annotation);
  const px = x + tx;
  const py = y + ty;
  const style: AnnotationTextBoxStyle = autoSize
    ? {minWidth: 80, width: 'max-content'}
    : {width: textWidth || 120};

  if (kind === AnnotationKind.RULER) {
    if ((marker as RulerAnnotationMarker).labelVisible === false) style.display = 'none';
    style.left = px;
    style.top = py;
    // Follow the projected line (including map bearing/pitch), but never turn
    // the label upside down when the endpoints are reversed.
    const uprightAngle = getRulerLabelAngle(marker as RulerAnnotationMarker);
    const rulerStyle = normalizeRulerStyle(annotation.rulerStyle);
    const below = rulerStyle?.placement === 'below';
    // Keep the label clear of the taller end marker or arrow, which move with a dimension line.
    const {lineStyle} = annotation as RulerAnnotation;
    const arrowSize = getRulerArrowSize(lineWidth, lineStyle);
    // On a path that turns, an arrow can sit at any angle to the segment the label follows.
    const turns = (marker as RulerAnnotationMarker).paths.some(path => path.length > 2);
    const arrowHalfHeight = arrowSize
      ? Math.hypot(turns ? arrowSize.length / 2 : 0, arrowSize.half)
      : 0;
    const markerHalfHeight = Math.max(
      arrowHalfHeight,
      ...[lineStyle?.startMarker, lineStyle?.endMarker].map(
        end => getRulerLineMarkerGeometry(end, lineWidth, lineStyle)?.halfHeight ?? 0
      )
    );
    const markerShift = hasRulerDimensionLine(annotation as RulerAnnotation)
      ? rulerStyle?.offset ?? 0
      : 0;
    const gap = Math.max(
      Math.max(0, lineWidth) / 2 + 4 + (rulerStyle?.offset ?? 0),
      markerHalfHeight ? markerShift + markerHalfHeight + 4 : 0
    );
    style.transformOrigin = below ? '50% 0%' : '50% 100%';
    style.transform = `translate(-50%, ${
      below ? '0%' : '-100%'
    }) rotate(${uprightAngle}deg) translateY(${below ? '' : '-'}${gap}px)`;
    return style;
  }

  if (vertical === 'below') {
    style.top = py;
    if (kind !== AnnotationKind.TEXT) {
      style.borderTop = `${lineWidth}px solid ${lineColor}`;
    }
  } else {
    style.bottom = viewport.height - py;
    if (kind !== AnnotationKind.TEXT) {
      style.borderBottom = `${lineWidth}px solid ${lineColor}`;
    }
  }

  if (kind === AnnotationKind.TEXT && side !== 'left') {
    // TEXT has no leader; keep the box centered on the anchor unless it is
    // explicitly placed on the left (matches pre-placement TEXT rendering).
    style.left = px - (textWidth || 80) / 2;
  } else if (side === 'left') {
    style.right = viewport.width - px;
  } else {
    style.left = px;
  }

  return style;
}

export function normalizeAnchorPoint(
  coord: ReadonlyArray<number> | null | undefined
): LngLatAltitude | null {
  if (!coord || coord.length < 2 || !Number.isFinite(coord[0]) || !Number.isFinite(coord[1])) {
    return null;
  }
  if (coord.length >= 3 && Number.isFinite(coord[2])) {
    return [coord[0], coord[1], coord[2]];
  }
  return [coord[0], coord[1]];
}

/** Great-circle angular distance between two lng/lat points, in degrees. */
function angularDistanceDeg(a: ReadonlyArray<number>, b: ReadonlyArray<number>): number {
  const toRad = Math.PI / 180;
  const phi1 = a[1] * toRad;
  const phi2 = b[1] * toRad;
  const dLambda = (b[0] - a[0]) * toRad;
  const cosD =
    Math.sin(phi1) * Math.sin(phi2) + Math.cos(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return Math.acos(Math.min(1, Math.max(-1, cosD))) / toRad;
}

// Round-trip tolerance in degrees. Front-facing points round-trip back to
// themselves within numerical error; occluded points resolve to a different
// (front) surface point that is several degrees away.
const GLOBE_VISIBILITY_TOLERANCE_DEG = 0.5;

/**
 * Geometric occlusion test for a point on the globe.
 *
 * In globe mode `viewport.project()` still returns valid screen coordinates for
 * points on the far (back) side of the planet, so DOM overlays like annotations
 * keep rendering "through" the opaque globe. Rather than approximate with a
 * lng/lat box, we project the point to screen space and unproject it back:
 * deck's `GlobeViewport.unproject` returns the *nearest* (front-facing) point on
 * the sphere along that ray. If the point comes back to (approximately) itself
 * it is on the visible hemisphere; otherwise the ray hit the front of the globe
 * first and the point is occluded. This uses the real projection math, so it
 * follows the true horizon and adapts to zoom automatically. Elevated points
 * instead need a segment test: their line of sight can miss the sphere, or hit
 * the sphere at a different longitude/latitude behind the annotation.
 */
export function isPointVisibleOnGlobe(
  point: ReadonlyArray<number>,
  viewport: MapViewport
): boolean {
  const projected = viewport.project([...point]);
  if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) {
    return false;
  }
  const [longitude, latitude, altitude = 0] = point;
  if (altitude > 0 && viewport.cameraPosition && viewport.projectPosition) {
    // Perspective projection can return finite screen coordinates behind the eye.
    if (projected[2] > 1) return false;
    const [cx, cy, cz] = viewport.cameraPosition;
    const [x, y, z] = viewport.projectPosition([...point]);
    const [sx, sy, sz] = viewport.projectPosition([longitude, latitude]);
    const radiusSquared = sx * sx + sy * sy + sz * sz;
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const lengthSquared = dx * dx + dy * dy + dz * dz;
    if (lengthSquared === 0) return false;
    // A ray intersection beyond the annotation cannot occlude it. Measure
    // the closest point to Earth's center on the finite sightline instead.
    const t = Math.min(1, Math.max(0, -(cx * dx + cy * dy + cz * dz) / lengthSquared));
    const px = cx + t * dx;
    const py = cy + t * dy;
    const pz = cz + t * dz;
    return px * px + py * py + pz * pz >= radiusSquared * (1 - 1e-12);
  }
  const roundTrip = viewport.unproject([projected[0], projected[1]]);
  if (!roundTrip || !Number.isFinite(roundTrip[0]) || !Number.isFinite(roundTrip[1])) {
    return false;
  }
  return angularDistanceDeg(point, [roundTrip[0], roundTrip[1]]) < GLOBE_VISIBILITY_TOLERANCE_DEG;
}

/** Rulers and vertical scales may extend beyond an occluded anchor; their renderers hide occluded geometry. */
export function isAnnotationVisibleOnGlobe(annotation: Annotation, viewport: MapViewport): boolean {
  if (annotation.kind === AnnotationKind.TEXT && annotation.viewport) return true;
  return (
    isPointVisibleOnGlobe(annotation.anchorPoint, viewport) ||
    (annotation.kind === AnnotationKind.POINT &&
      annotation.verticalScale &&
      getAnnotationVerticalScaleTicks(annotation.verticalScale).some(({height}) =>
        isPointVisibleOnGlobe(
          [annotation.anchorPoint[0], annotation.anchorPoint[1], height],
          viewport
        )
      )) ||
    (annotation.kind === AnnotationKind.RULER && isRulerPathVisibleOnGlobe(annotation, viewport))
  );
}

function moveCoordinate(
  point: LngLatAltitude,
  delta: {x: number; y: number},
  viewport: MapViewport,
  pickWorldPosition?: PickWorldPosition,
  projectedPoint?: [number, number]
): LngLatAltitude {
  const [px, py] = projectedPoint ?? viewport.project(onNearestWorldCopy(point, viewport));
  const screen: [number, number] = [px + delta.x, py + delta.y];
  const picked = normalizeAnchorPoint(pickWorldPosition?.(screen));
  if (picked) {
    return picked;
  }
  const [lon, lat] = viewport.unproject(screen);
  return Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : point;
}

function normalizeRulerLongitude(point: LngLatAltitude): LngLatAltitude {
  const longitude = ((((point[0] + 180) % 360) + 360) % 360) - 180;
  return point.length === 3 ? [longitude, point[1], point[2]] : [longitude, point[1]];
}

export function movePoint(
  annotation: Annotation,
  delta: {x: number; y: number},
  viewport: MapViewport,
  pickWorldPosition?: PickWorldPosition,
  pickElevation?: PickElevation
): Partial<Annotation> {
  if (
    annotation.kind === AnnotationKind.POINT &&
    annotation.elevation?.source !== 'map' &&
    annotation.elevation?.field
  ) {
    const [x, y] = viewport.project(onNearestWorldCopy(annotation.anchorPoint, viewport));
    const picked = pickElevation?.([x + delta.x, y + delta.y], annotation.elevation.field);
    const anchorPoint =
      normalizeAnchorPoint(picked?.coordinate) ??
      moveCoordinate(annotation.anchorPoint, delta, viewport, pickWorldPosition);
    return {
      anchorPoint,
      elevation: {...annotation.elevation, value: picked?.value ?? null}
    };
  }
  return {
    anchorPoint: moveCoordinate(annotation.anchorPoint, delta, viewport, pickWorldPosition)
  };
}

export function moveRulerEndpoint(
  annotation: Annotation,
  endpoint: 'start' | 'end',
  delta: {x: number; y: number},
  viewport: MapViewport,
  pickWorldPosition?: PickWorldPosition
): Partial<RulerAnnotation> {
  if (annotation.kind !== AnnotationKind.RULER) return {};
  const index = endpoint === 'start' ? 0 : getRulerVertices(annotation).length - 1;
  return moveRulerVertex(annotation, index, delta, viewport, pickWorldPosition);
}

/** Move one path point, counted from the start: 0 is anchorPoint and the last is endPoint. */
export function moveRulerVertex(
  annotation: Annotation,
  index: number,
  delta: {x: number; y: number},
  viewport: MapViewport,
  pickWorldPosition?: PickWorldPosition
): Partial<RulerAnnotation> {
  if (annotation.kind !== AnnotationKind.RULER) return {};
  const vertices = getRulerVertices(annotation);
  if (!Number.isInteger(index) || index < 0 || index >= vertices.length) return {};
  if (index === 0) {
    return {
      // The start is the ruler's screen-space origin. Keep its unwrapped
      // longitude so dragging across the dateline stays on the visible world
      // copy; makeMarker wraps each later point relative to the one before it.
      anchorPoint: moveCoordinate(annotation.anchorPoint, delta, viewport, pickWorldPosition)
    };
  }
  const marker = makeMarker(annotation, viewport) as RulerAnnotationMarker;
  const [vx, vy] = marker.vertices[index];
  const moved = normalizeRulerLongitude(
    moveCoordinate(vertices[index], delta, viewport, pickWorldPosition, [
      marker.x + vx,
      marker.y + vy
    ])
  );
  if (index === vertices.length - 1) return {endPoint: moved};
  const waypoints = [...(annotation.waypoints ?? [])];
  waypoints[index - 1] = moved;
  return {waypoints};
}

/**
 * The point halfway along a drawn segment: on the great circle on a globe, and on the
 * straight Web Mercator line on a flat map. Altitude is averaged.
 */
export function getRulerSegmentMidpoint(
  start: LngLatAltitude,
  end: LngLatAltitude,
  isGlobeEnabled = false
): LngLatAltitude {
  const [wrappedEnd] = unwrapRulerVertices([start, end]).slice(1);
  const altitude =
    start[2] !== undefined || end[2] !== undefined
      ? ((start[2] || 0) + (end[2] || 0)) / 2
      : undefined;
  let lngLat: [number, number] | null = null;
  if (isGlobeEnabled) {
    const radians = Math.PI / 180;
    const toVector = ([lng, lat]: LngLatAltitude) => [
      Math.cos(lat * radians) * Math.cos(lng * radians),
      Math.cos(lat * radians) * Math.sin(lng * radians),
      Math.sin(lat * radians)
    ];
    const [ax, ay, az] = toVector(start);
    const [bx, by, bz] = toVector(end);
    const [mx, my, mz] = [ax + bx, ay + by, az + bz];
    // Antipodal points have no single midpoint; fall back to the flat-map one.
    if (Math.hypot(mx, my, mz) > 1e-9) {
      lngLat = [Math.atan2(my, mx) / radians, Math.atan2(mz, Math.hypot(mx, my)) / radians];
    }
  }
  if (!lngLat) {
    const [sx, sy] = lngLatToWorld([start[0], clampLatitude(start[1])]);
    const [ex, ey] = lngLatToWorld([wrappedEnd[0], clampLatitude(wrappedEnd[1])]);
    lngLat = worldToLngLat([(sx + ex) / 2, (sy + ey) / 2]) as [number, number];
  }
  return normalizeRulerLongitude(altitude === undefined ? lngLat : [...lngLat, altitude]);
}

function clampLatitude(latitude: number): number {
  return Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));
}

/**
 * Screen positions, relative to the ruler's marker origin, of each segment's midpoint;
 * null where either end of the segment, or a curved segment's midpoint, is hidden behind
 * the globe.
 */
export function getRulerSegmentMidpoints(
  annotation: RulerAnnotation,
  viewport: MapViewport,
  isGlobeEnabled = false
): ({x: number; y: number} | null)[] {
  const start = onNearestWorldCopy(annotation.anchorPoint, viewport);
  const chain = unwrapRulerVertices([start, ...getRulerVertices(annotation).slice(1)]);
  const curve = getRulerCurveMidpoints(annotation, chain);
  const [ox, oy] = viewport.project(start);
  return chain.slice(1).map((end, index) => {
    const begin = chain[index];
    if (
      isGlobeEnabled &&
      !(isPointVisibleOnGlobe(begin, viewport) && isPointVisibleOnGlobe(end, viewport))
    )
      return null;
    // Keep the midpoint on the same world copy as the segment it splits.
    const midpoint =
      curve?.[index] ??
      unwrapRulerVertices([begin, getRulerSegmentMidpoint(begin, end, isGlobeEnabled)])[1];
    // A curve can bow behind the horizon between two visible ends.
    if (isGlobeEnabled && curve?.[index] && !isPointVisibleOnGlobe(midpoint, viewport)) return null;
    const [px, py] = viewport.project(midpoint);
    return [px, py, ox, oy].every(Number.isFinite) ? {x: px - ox, y: py - oy} : null;
  });
}

/** Whether the path has room for another point; saved rulers keep at most MAX_RULER_WAYPOINTS. */
export function canInsertRulerVertex(annotation: RulerAnnotation): boolean {
  return (annotation.waypoints?.length ?? 0) < MAX_RULER_WAYPOINTS;
}

/**
 * Add a point halfway along a segment, counted from 0 for the segment that starts at
 * anchorPoint. Returns no changes when the path is full.
 */
export function insertRulerVertex(
  annotation: Annotation,
  segment: number,
  isGlobeEnabled = false
): Partial<RulerAnnotation> {
  if (annotation.kind !== AnnotationKind.RULER || !canInsertRulerVertex(annotation)) return {};
  const vertices = getRulerVertices(annotation);
  if (!Number.isInteger(segment) || segment < 0 || segment >= vertices.length - 1) return {};
  const waypoints = [...(annotation.waypoints ?? [])];
  // A curved path takes the new point on its curve, where the insert handle is drawn.
  const midpoint = getRulerCurveMidpoints(annotation, unwrapRulerVertices(vertices))?.[segment];
  waypoints.splice(
    segment,
    0,
    midpoint
      ? normalizeRulerLongitude(midpoint)
      : getRulerSegmentMidpoint(vertices[segment], vertices[segment + 1], isGlobeEnabled)
  );
  // Both halves of a split arc keep its curvature.
  const curvature = normalizeRulerSegmentCurvature(
    annotation.segmentCurvature,
    vertices.length - 1
  );
  if (!curvature) return {waypoints};
  const split = [...curvature];
  if (segment < split.length) split.splice(segment, 0, split[segment]);
  return {waypoints, segmentCurvature: normalizeRulerSegmentCurvature(split)};
}

/**
 * Remove one path point. A ruler keeps at least two points; removing an end
 * makes its neighbouring waypoint the new end.
 */
export function removeRulerVertex(annotation: Annotation, index: number): Partial<RulerAnnotation> {
  if (annotation.kind !== AnnotationKind.RULER) return {};
  const vertices = getRulerVertices(annotation);
  if (vertices.length <= 2 || !Number.isInteger(index) || index < 0 || index >= vertices.length)
    return {};
  const remaining = vertices.filter((_, position) => position !== index);
  const waypoints = remaining.slice(1, -1);
  // Removing an end drops its segment; an inner point joins its two segments into one arc
  // with their average curvature.
  const curvature = normalizeRulerSegmentCurvature(
    annotation.segmentCurvature,
    vertices.length - 1
  );
  const joined = curvature
    ? Array.from({length: vertices.length - 1}, (_, position) => curvature[position] ?? 0)
    : null;
  if (joined) {
    if (index === 0) joined.shift();
    else if (index === vertices.length - 1) joined.pop();
    else joined.splice(index - 1, 2, (joined[index - 1] + joined[index]) / 2);
  }
  return {
    ...(joined ? {segmentCurvature: normalizeRulerSegmentCurvature(joined)} : {}),
    ...(index === 0 ? {anchorPoint: remaining[0]} : {}),
    ...(index === vertices.length - 1 ? {endPoint: remaining[remaining.length - 1]} : {}),
    // Omitted waypoints keep older readers' single-segment form.
    waypoints: waypoints.length ? waypoints : undefined
  };
}

function geodesicDistanceKm(start: LngLatAltitude, end: LngLatAltitude): number {
  return distance(point(start.slice(0, 2)), point(end.slice(0, 2)));
}

/**
 * Live horizontal geodesic length of the whole path; omitted style retains the
 * legacy editor format.
 */
export function getRulerDistanceLabel(annotation: Annotation): string {
  if (annotation.kind !== AnnotationKind.RULER) return '';
  if (
    ![annotation.anchorPoint, annotation.endPoint].every(
      coordinate =>
        Array.isArray(coordinate) && coordinate.length >= 2 && coordinate.every(Number.isFinite)
    )
  )
    return '';
  const vertices = getRulerVertices(annotation);
  // Waypoints are validated on load; skip any that are not, rather than break the label.
  const valid = vertices.filter(
    coordinate =>
      Array.isArray(coordinate) && coordinate.length >= 2 && coordinate.every(Number.isFinite)
  );
  // A smoothed ruler measures the curve it draws; an arc only shows a connection, so it
  // measures the distance between its points.
  const path = getRulerDrawnPath(
    annotation,
    unwrapRulerVertices(valid),
    () => SMOOTH_MEASURE_SAMPLES,
    {arcs: false}
  );
  const lengthKm = path
    .slice(1)
    .reduce((sum, coordinate, index) => sum + geodesicDistanceKm(path[index], coordinate), 0);
  const style = normalizeRulerStyle(annotation.rulerStyle);
  if (style) {
    const unit = style.unit === 'auto' ? (lengthKm < 1 ? 'm' : 'km') : style.unit;
    const value = unit === 'm' ? lengthKm * 1000 : lengthKm;
    return `${style.prefix}${value.toFixed(style.precision)} ${unit}${style.suffix}`;
  }
  return formatLineLengthLabel(lengthKm);
}

export function moveText(
  annotation: Annotation,
  delta: {x: number; y: number},
  viewport: MapViewport,
  pickWorldPosition?: PickWorldPosition
): Partial<Annotation> {
  if (annotation.kind === AnnotationKind.TEXT && annotation.viewport) {
    const {anchor, margin} = annotation.viewport;
    return {
      viewport: {
        anchor,
        margin: [
          Math.max(
            0,
            Math.min(
              viewport.width / 2,
              margin[0] +
                (anchor.includes('left') ? delta.x : anchor.includes('right') ? -delta.x : 0)
            )
          ),
          Math.max(
            0,
            Math.min(
              viewport.height / 2,
              margin[1] +
                (anchor.includes('top') ? delta.y : anchor.includes('bottom') ? -delta.y : 0)
            )
          )
        ]
      }
    };
  }
  const marker = makeMarker(annotation, viewport);
  const {kind, tx, ty} = marker;

  if (kind === AnnotationKind.TEXT) {
    return movePoint(annotation, delta, viewport, pickWorldPosition);
  }
  if (!isAnnotationWithArm(annotation)) {
    return {};
  }

  const [tx1, ty1] = [tx + delta.x, ty + delta.y];
  const nextAngle = radiansToDegrees(Math.atan2(ty1, tx1));
  const {side, vertical} = textPlacementFromAngle(nextAngle);
  let nextArm: number;

  switch (kind) {
    case AnnotationKind.ARROW:
    case AnnotationKind.POINT:
      nextArm = Math.sqrt(tx1 * tx1 + ty1 * ty1);
      break;
    case AnnotationKind.CIRCLE:
      nextArm = Math.sqrt(tx1 * tx1 + ty1 * ty1) - (marker as CircleAnnotationMarker).r;
      break;
    default:
      nextArm = (annotation as AnnotationWithArm).armLength;
  }
  return {
    angle: nextAngle,
    armLength: nextArm,
    textSide: side,
    textVerticalPosition: vertical
  };
}

export function resizeCircle(
  annotation: Annotation,
  delta: {x: number; y: number},
  viewport: MapViewport
): Partial<Annotation> {
  if (annotation.kind !== AnnotationKind.CIRCLE) return {};
  const {anchorPoint, radiusInMeters} = annotation;
  // Scale by the on-screen radius at the anchor's altitude. Unprojecting onto
  // the ground plane would change radius with pitch even when delta.x is 0.
  const currentScreenRadius = calcRadius(viewport, anchorPoint, radiusInMeters);
  if (!(currentScreenRadius > 0)) {
    return {radiusInMeters: Math.max(0, radiusInMeters)};
  }
  const ratio = (currentScreenRadius + delta.x) / currentScreenRadius;
  return {radiusInMeters: Math.max(0, radiusInMeters * ratio)};
}

function radiansToDegrees(radians: number): number {
  return radians * (180 / Math.PI);
}
