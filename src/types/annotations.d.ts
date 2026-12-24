// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  AnnotationKind,
  AnnotationTextSide,
  AnnotationTextVerticalPosition
} from '@kepler.gl/constants';
import {LayerPropertyTransition} from './layers';

export {AnnotationKind} from '@kepler.gl/constants';
export {isAnnotationKind, isAnnotationWithArm} from '@kepler.gl/constants';

export type ViewportAnnotationAnchor =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right';

export type ViewportAnnotationPlacement = {
  anchor: ViewportAnnotationAnchor;
  /** Horizontal and vertical inset in composition CSS pixels. */
  margin: [number, number];
};

type NumericReadoutStyle = {
  /** Round and group the displayed number without changing the underlying filter. */
  format?: 'integer';
  suffix?: string;
};

export type AnnotationReadout =
  | ({type: 'range'; filterId: string; property: 'rangeMin' | 'rangeMax'} & NumericReadoutStyle)
  | {type: 'progress'; durationMs: number}
  | {
      type: 'aggregate';
      dataId: string;
      field: string;
      operation: 'sum' | 'average' | 'min' | 'max';
      scope?: 'all' | 'filtered';
      format?: 'number' | 'percent' | 'usd';
    }
  | {type: 'layer'; layerId: string; metric: string}
  | {type: 'time'; /** UTC Moment format; defaults to YYYY-MM-DD. */ format?: string}
  | ({
      type: 'count';
      /** Count rows passing the dataset's current filters, including GPU filters. */ dataId: string;
    } & NumericReadoutStyle);

export type AnnotationLabelBackground = {
  color: string;
  opacity: number;
  /** Padding on each side, in composition CSS pixels. */
  padding: number;
};

/** Omitted settings preserve the legacy ruler appearance. */
export type RulerStyle = {
  unit: 'auto' | 'm' | 'km';
  precision: number;
  prefix: string;
  suffix: string;
  placement: 'above' | 'below';
  /** Distance from the projected measurement, in composition CSS pixels. */
  offset: number;
  dimensionLine: boolean;
  startLabel: string;
  endLabel: string;
};

/** `arrows` draws no stroke: a row of arrowheads points along the path, from start to end. */
export type AnnotationLineDash = 'solid' | 'dashed' | 'dotted' | 'dashDot' | 'longDash' | 'arrows';

/** A solid decoration at a line end; arrows point away from the line. */
export type AnnotationLineMarker = 'none' | 'arrow' | 'openArrow' | 'tick' | 'dot';

/** Stroke of a ruler line. Omitted means a solid line with round caps. */
export type AnnotationLineStyle = {
  dash: AnnotationLineDash;
  /** Multiplies dash and gap lengths, which otherwise scale with lineWidth. */
  dashScale: number;
  cap: 'round' | 'butt';
  /** Omitted means no marker. */
  startMarker?: AnnotationLineMarker;
  /** Omitted means no marker. */
  endMarker?: AnnotationLineMarker;
  /** Multiplies marker size, which otherwise scales with lineWidth. Omitted means 1. */
  markerScale?: number;
  /** Multiplies the size of `arrows`, which otherwise scales with lineWidth. Omitted means 1. */
  arrowScale?: number;
  /** Multiplies the breadth of `arrows` across the path, not their length. Omitted means 1. */
  arrowWidth?: number;
  /** Gap between `arrows`, in arrow lengths. Omitted means 1. */
  arrowSpacing?: number;
};

export type BaseAnnotation = {
  id: string;
  kind: AnnotationKind;
  isVisible: boolean;
  propertyTransitions?: Record<string, LayerPropertyTransition[]>;
  autoSize: boolean;
  autoSizeY: boolean;
  /** [lng, lat] or [lng, lat, altitudeMeters]. Missing altitude is treated as 0. */
  anchorPoint: [number, number] | [number, number, number];
  label: string;
  labelBackground?: AnnotationLabelBackground;
  /** Present only on TEXT captions. Omitted means geographic placement. */
  viewport?: ViewportAnnotationPlacement;
  /** Rendered below the caption label. Missing values render an em dash. */
  readout?: AnnotationReadout;
  editorState?: Record<string, any>;
  mapIndex?: number;
  /** Show one annotation in both panes. Its mapIndex is 0 for older readers. */
  showOnBothMaps?: boolean;
  lineColor: string;
  lineWidth: number;
  textWidth: number;
  textHeight: number;
  textVerticalAlign?: 'top' | 'middle' | 'bottom';
  textSide?: AnnotationTextSide;
  textVerticalPosition?: AnnotationTextVerticalPosition;
};

export type AnnotationWithArm = BaseAnnotation & {
  armLength: number;
  angle: number;
};

export type TextAnnotation = BaseAnnotation & {
  kind: AnnotationKind.TEXT;
};

export type PointAnnotation = AnnotationWithArm & {
  kind: AnnotationKind.POINT;
  elevation?: AnnotationElevation;
  verticalScale?: AnnotationVerticalScale;
};

export type ElevationUnit = 'm' | 'km' | 'ft';

export type AnnotationVerticalScale = {
  /** Signed range and tick spacing in the selected unit. */
  min: number;
  max: number;
  tickSpacing: number;
  unit: ElevationUnit;
  precision: number;
  /** Optional drawing range in metres; both ends must be supplied together. */
  displayMin?: number;
  displayMax?: number;
};

export type AnnotationElevationReference = {
  /** Omitted means an explicitly supplied reference. */
  source?: 'manual' | 'terrain';
  /** Null is only valid for an unresolved/unavailable terrain sample. */
  value: number | null;
  unit: ElevationUnit;
  datum: string;
  /** Rendering height in metres, including terrain exaggeration when sampled. */
  displayZ?: number;
  /** Geographic footprint and DEM source of a saved terrain sample. */
  coordinate?: [number, number];
  /** DEM associated with the datum; retained when movement invalidates the sample. */
  sourceId?: string;
};

/** A map height or a captured measurement independent of rendering altitude. */
export type AnnotationElevation = {
  /** Omitted preserves captured-measurement behavior in existing saved callouts. */
  source?: 'map' | 'measurement';
  /** Null means no valid measurement has been captured. */
  value: number | null;
  unit: ElevationUnit;
  /** Named vertical datum, e.g. MSL; unknown cannot be used for a difference. */
  datum: string;
  /** Selecting a field captures its value when the anchor is next dragged onto a feature. */
  field?: {dataId: string; name: string};
  reference: AnnotationElevationReference | null;
  display: 'altitude' | 'relative' | 'both';
  outputUnit: ElevationUnit;
  precision: number;
  guide: 'none' | 'solid' | 'dashed';
  marker: 'none' | 'dot' | 'ring';
};

export type ArrowAnnotation = AnnotationWithArm & {
  kind: AnnotationKind.ARROW;
};

export type CircleAnnotation = AnnotationWithArm & {
  kind: AnnotationKind.CIRCLE;
  radiusInMeters: number;
};

export type RulerAnnotation = BaseAnnotation & {
  kind: AnnotationKind.RULER;
  /** Last [lng, lat] or [lng, lat, altitudeMeters] point of the measured path. */
  endPoint: [number, number] | [number, number, number];
  /**
   * Points between anchorPoint and endPoint, in path order. Omitted means a single
   * straight segment; older readers draw that segment between the first and last points.
   */
  waypoints?: Array<[number, number] | [number, number, number]>;
  /**
   * How rounded a path through waypoints is drawn, from 0 (straight segments) to 1 (a full
   * curve through every point). Omitted means straight. The distance is measured along
   * the drawn curve.
   */
  smoothing?: number;
  /**
   * How far each segment bows into an arc, one value per segment in path order: the peak
   * height as a share of the segment's length, from -1 to 1. Positive bends to the left of
   * the direction from anchorPoint toward endPoint; 0 or a missing value is straight.
   * Smoothing takes precedence. The distance is still measured between the points.
   */
  segmentCurvature?: number[];
  /** Whether the user-authored rich text is rendered at the ruler midpoint. */
  showCustomText: boolean;
  /** Whether the computed geodesic length is rendered at the ruler midpoint. */
  showDistance: boolean;
  rulerStyle?: RulerStyle;
  /** Independent of rulerStyle, so a dashed line keeps the legacy distance format. */
  lineStyle?: AnnotationLineStyle;
};

export type Annotation =
  | TextAnnotation
  | PointAnnotation
  | ArrowAnnotation
  | CircleAnnotation
  | RulerAnnotation;

export type AnnotationPropsPartial = Partial<Annotation>;
