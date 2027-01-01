// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {
  AnnotationLabelBackground,
  AnnotationLineMarker,
  AnnotationLineStyle,
  RulerStyle
} from '@kepler.gl/types';

export const DEFAULT_RULER_STYLE: Readonly<RulerStyle> = {
  unit: 'auto',
  precision: 1,
  prefix: '',
  suffix: '',
  placement: 'above',
  offset: 0,
  dimensionLine: false,
  startLabel: '',
  endLabel: ''
};

export function normalizeRulerStyle(value: unknown): RulerStyle | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const input = value as Partial<RulerStyle>;
  const style = {...DEFAULT_RULER_STYLE};
  if (input.unit === 'auto' || input.unit === 'm' || input.unit === 'km') style.unit = input.unit;
  if (Number.isInteger(input.precision) && input.precision! >= 0 && input.precision! <= 6)
    style.precision = input.precision!;
  if (input.placement === 'above' || input.placement === 'below') style.placement = input.placement;
  if (Number.isFinite(input.offset) && input.offset! >= 0 && input.offset! <= 1000)
    style.offset = input.offset!;
  if (typeof input.dimensionLine === 'boolean') style.dimensionLine = input.dimensionLine;
  for (const key of ['prefix', 'suffix', 'startLabel', 'endLabel'] as const) {
    if (typeof input[key] === 'string') style[key] = input[key]!.slice(0, 128);
  }
  return style;
}

/** Most points a ruler path keeps between its endpoints. */
export const MAX_RULER_WAYPOINTS = 100;

function isRulerCoordinate(value: unknown): value is [number, number] | [number, number, number] {
  return (
    Array.isArray(value) &&
    (value.length === 2 || value.length === 3) &&
    value.every(Number.isFinite) &&
    Math.abs(value[1]) <= 90
  );
}

/**
 * Copies valid [lng, lat] or [lng, lat, altitude] points; malformed points are
 * dropped rather than discarding the ruler. Undefined when none remain.
 */
export function normalizeRulerWaypoints(
  value: unknown
): Array<[number, number] | [number, number, number]> | undefined {
  if (!Array.isArray(value)) return undefined;
  const waypoints = value
    .filter(isRulerCoordinate)
    .slice(0, MAX_RULER_WAYPOINTS)
    .map(point => [...point] as [number, number] | [number, number, number]);
  return waypoints.length ? waypoints : undefined;
}

/** Smoothing a ruler takes when it is first turned on. */
export const DEFAULT_RULER_SMOOTHING = 0.5;

/** A smoothing amount clamped to (0, 1]; undefined for straight segments or invalid input. */
export function normalizeRulerSmoothing(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.min(1, value);
}

/** Curvature each segment of a ruler takes when arcs are first turned on. */
export const DEFAULT_RULER_CURVATURE = 0.25;

/**
 * Per-segment arc curvature: each value is the arc's peak height as a share of its segment's
 * length, clamped to [-1, 1]; positive bends left of the direction of travel, 0 is straight.
 * Non-numeric values become straight, values past the last segment are dropped and trailing
 * straight segments are trimmed. Undefined when every segment is straight.
 */
export function normalizeRulerSegmentCurvature(
  value: unknown,
  segmentCount = MAX_RULER_WAYPOINTS + 1
): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const curvature = value
    .slice(0, Math.max(0, segmentCount))
    .map(item =>
      typeof item === 'number' && Number.isFinite(item) ? Math.max(-1, Math.min(1, item)) || 0 : 0
    );
  while (curvature.length && curvature[curvature.length - 1] === 0) curvature.pop();
  return curvature.length ? curvature : undefined;
}

export function normalizeAnnotationLabelBackground(
  value: unknown
): AnnotationLabelBackground | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const {color, opacity, padding} = value as AnnotationLabelBackground;
  if (
    typeof color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(color) ||
    !Number.isFinite(opacity) ||
    opacity < 0 ||
    opacity > 1 ||
    !Number.isFinite(padding) ||
    padding < 0 ||
    padding > 100
  )
    return undefined;
  return {color, opacity, padding};
}

export const DEFAULT_ANNOTATION_LINE_STYLE: Readonly<AnnotationLineStyle> = {
  dash: 'solid',
  dashScale: 1,
  cap: 'round'
};

export const ANNOTATION_LINE_DASH_SCALE_RANGE: readonly [number, number] = [0.25, 4];

export const ANNOTATION_LINE_MARKERS: readonly AnnotationLineMarker[] = [
  'none',
  'arrow',
  'openArrow',
  'tick',
  'dot'
];

export const ANNOTATION_LINE_MARKER_SCALE_RANGE: readonly [number, number] = [0.5, 4];

/** Allowed values of the settings that apply only to a line drawn as arrows. */
export const ANNOTATION_LINE_ARROW_RANGES: Readonly<
  Record<'arrowScale' | 'arrowWidth' | 'arrowSpacing', readonly [number, number]>
> = {
  arrowScale: [0.5, 5],
  arrowWidth: [0.25, 3],
  arrowSpacing: [0, 10]
};

/** Visible dash and gap lengths, in multiples of the line width. */
const DASH_PATTERNS: Record<Exclude<AnnotationLineStyle['dash'], 'solid' | 'arrows'>, number[]> = {
  dashed: [4, 2],
  dotted: [1, 1.5],
  dashDot: [4, 2, 1, 2],
  longDash: [8, 3]
};

export function normalizeAnnotationLineStyle(value: unknown): AnnotationLineStyle | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const input = value as Partial<AnnotationLineStyle>;
  const style = {...DEFAULT_ANNOTATION_LINE_STYLE};
  const dash = input.dash;
  if (
    typeof dash === 'string' &&
    (dash === 'solid' ||
      dash === 'arrows' ||
      Object.prototype.hasOwnProperty.call(DASH_PATTERNS, dash))
  )
    style.dash = dash;
  const [minScale, maxScale] = ANNOTATION_LINE_DASH_SCALE_RANGE;
  if (
    Number.isFinite(input.dashScale) &&
    input.dashScale! >= minScale &&
    input.dashScale! <= maxScale
  )
    style.dashScale = input.dashScale!;
  if (input.cap === 'round' || input.cap === 'butt') style.cap = input.cap;
  // Markers are omitted at their defaults, so a line without them saves as before.
  for (const key of ['startMarker', 'endMarker'] as const) {
    const marker = input[key];
    if (marker !== 'none' && ANNOTATION_LINE_MARKERS.includes(marker as AnnotationLineMarker))
      style[key] = marker;
  }
  const [minMarkerScale, maxMarkerScale] = ANNOTATION_LINE_MARKER_SCALE_RANGE;
  if (
    (style.startMarker || style.endMarker) &&
    Number.isFinite(input.markerScale) &&
    input.markerScale !== 1 &&
    input.markerScale! >= minMarkerScale &&
    input.markerScale! <= maxMarkerScale
  )
    style.markerScale = input.markerScale;
  if (style.dash === 'arrows') {
    for (const key of ['arrowScale', 'arrowWidth', 'arrowSpacing'] as const) {
      const value = input[key];
      const [min, max] = ANNOTATION_LINE_ARROW_RANGES[key];
      if (Number.isFinite(value) && value !== 1 && value! >= min && value! <= max)
        style[key] = value;
    }
  }
  return style;
}

/** Whether a line style draws any end marker. */
export function hasAnnotationLineMarker(style: AnnotationLineStyle | undefined): boolean {
  return [style?.startMarker, style?.endMarker].some(marker => marker && marker !== 'none');
}

/** Whether a line style draws the same as an omitted one: a plain solid line. */
export function isDefaultAnnotationLineStyle(style: AnnotationLineStyle | undefined): boolean {
  return !style || (style.dash === 'solid' && !hasAnnotationLineMarker(style));
}

/**
 * SVG stroke-dasharray for a line style, or undefined for a solid line or arrows. Round caps
 * extend each dash by half the line width at both ends, so dashes are shortened and
 * gaps lengthened by one width to keep the visible pattern; a dotted line with
 * round caps becomes round dots.
 */
export function getAnnotationLineDashArray(
  style: AnnotationLineStyle | undefined,
  lineWidth: number
): string | undefined {
  if (!style || style.dash === 'solid' || style.dash === 'arrows') return undefined;
  const pattern = DASH_PATTERNS[style.dash];
  if (!pattern) return undefined;
  // A zero or invalid width has no visible stroke; keep a usable pattern for it.
  const width = Number.isFinite(lineWidth) && lineWidth > 0 ? lineWidth : 1;
  const unit = width * style.dashScale;
  const capExtension = style.cap === 'round' ? width : 0;
  return pattern
    .map((length, index) =>
      index % 2 === 0 ? Math.max(0, length * unit - capExtension) : length * unit + capExtension
    )
    .map(length => Number(length.toFixed(2)))
    .join(' ');
}
