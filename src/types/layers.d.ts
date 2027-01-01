// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {HexColor, RGBColor, RGBAColor} from './types';

/** Visual properties that a layer allows the animation player to override. */
export type LayerAnimatableProp =
  | {
      name: string;
      label: string;
      type?: 'number';
      range: [number, number];
      step: number;
    }
  | {name: string; label: string; type: 'color'}
  | {name: string; label: string; type: 'toggle'};

/** Endpoint values are validated against the property's supported range at playback time. */
export type LayerPropertyTransition = {
  id: string;
  startTimeMs: number;
  endTimeMs: number;
  easing: 'linear' | 'easeInOut';
} & ({startValue: number; endValue: number} | {startValue: RGBColor; endValue: RGBColor});

export type LayerBaseConfig = {
  dataId: string;
  label: string;
  color: RGBColor;

  columns: LayerColumns;
  isVisible: boolean;
  isConfigActive: boolean;
  highlightColor: RGBColor | RGBAColor;
  hidden: boolean;
  /** Omit from the map legend when false. Missing or true keeps the layer in the legend. */
  isIncludedInLegend?: boolean;
  propertyTransitions?: Record<string, LayerPropertyTransition[]>;
  /** Ordered tooltip field names. Omit to use the dataset's tooltip settings. */
  tooltipFields?: string[];

  visConfig: LayerVisConfig;
  textLabel: LayerTextLabel[];

  colorUI: {
    color: ColorUI;
    colorRange: ColorUI;
  };
  animation: {
    enabled: boolean;
    domain?: [number, number] | null;
    /** Discrete instants the layer can render, for layers without continuous time. */
    timeSteps?: number[] | null;
    startTime?: number | null;
    duration?: number | null;
  };

  // for aggregate layer, aggregatedBins is returned for custom color scale
  aggregatedBins?: Record<number, AggregatedBin>;

  columnMode?: string;
  heightField?: VisualChannelField;
  heightDomain?: VisualChannelDomain;
  heightScale?: string;
  elevationOffsetField?: VisualChannelField;
  elevationOffsetDomain?: VisualChannelDomain;
  elevationOffsetScale?: string;
};

/**
 * Used to configure geospatial data source columns like Longitude, Latitude, Geojson.
 */
export type LayerColumn = {value: string | null; fieldIdx: number; optional?: boolean};
export type LayerConfigColumn = LayerColumn;

export type LayerColumns = {
  [key: string]: LayerConfigColumn;
};

export type ColumnPair = {
  pair: string | string[];
  fieldPairKey: string | string[];
};

export type ColumnPairs = {[key: string]: ColumnPair};

export type ColumnLabels = {
  [key: string]: string;
};

export type EnhancedFieldPair = {
  name: string;
  type: 'point';
  pair: FieldPair['pair'];
};

export type ColumnGroup = {
  key: string;
  label: string;
  /** Column keys shown when this group is active (mutually exclusive with other groups). */
  columns: string[];
};

export type SupportedColumnMode = {
  key: string;
  label: string;
  requiredColumns: string[];
  optionalColumns?: string[];
  /**
   * Optional mutually exclusive column sets rendered as tabs
   * (e.g. Lat/Lng vs GeoJSON position source).
   */
  columnGroups?: ColumnGroup[];
  hasHelp?: boolean;
  verifyField?: (field: Field) => boolean;
};

export type VisualChannelField = Field | null;
export type VisualChannelScale = keyof typeof SCALE_TYPES;

export type LayerColorConfig = {
  colorField: VisualChannelField;
  colorDomain: VisualChannelDomain;
  colorScale: VisualChannelScale;
};
export type LayerSizeConfig = {
  // color by size, domain is set by filters, field, scale type
  sizeDomain: VisualChannelDomain;
  sizeScale: VisualChannelScale;
  sizeField: VisualChannelField;
};
export type LayerHeightConfig = {
  heightField: VisualChannelField;
  heightDomain: VisualChannelDomain;
  heightScale: VisualChannelScale;
};
export type LayerElevationOffsetConfig = {
  elevationOffsetField: VisualChannelField;
  elevationOffsetDomain: VisualChannelDomain;
  elevationOffsetScale: VisualChannelScale;
};
export type LayerStrokeColorConfig = {
  strokeColorField: VisualChannelField;
  strokeColorDomain: VisualChannelDomain;
  strokeColorScale: VisualChannelScale;
};
export type LayerCoverageConfig = {
  coverageField: VisualChannelField;
  coverageDomain: VisualChannelDomain;
  coverageScale: VisualChannelScale;
};
export type LayerRadiusConfig = {
  radiusField: VisualChannelField;
  radiusDomain: VisualChannelDomain;
  radiusScale: VisualChannelScale;
};
export type LayerWeightConfig = {
  weightField: VisualChannelField;
  weightDomain?: VisualChannelDomain;
  weightScale?: VisualChannelScale;
};

export type IndexBy = {
  format: string;
  type: string;
  mappedValue: Record<number, string>;
  timeDomain: {
    domain: [number, number];
    timeSteps: number[];
    duration?: number;
  };
};

export type Field = {
  name: string;
  displayName: string;
  type: string;
  fieldIdx: number;
  valueAccessor(v: {index: number}): any;
  analyzerType?: string;
  id?: string;
  format: string;
  filterProps?: FilterProps;
  metadata?: Record<string, any>;
  displayFormat?: string;
  isLoadingStats?: boolean;
  indexBy?: IndexBy;
  /** Set when the user chose the type before adding the file. */
  typeOverride?: {invalidCount: number};
};

export type FieldPair = {
  defaultName: string;
  pair: {
    lat: {
      fieldIdx: number;
      value: string;
    };
    lng: {
      fieldIdx: number;
      value: string;
    };
    radius?: {
      fieldIdx: number;
      value: string;
    };
    altitude?: {
      fieldIdx: number;
      value: string;
    };
  };
  suffix: string[];
};

export type SizeRange = [number, number];

/** One of the fields in a label that shows several. */
export type LayerTextLabelEntry = {
  field: Field;
  /** Used when the field has no display format of its own. */
  format?: string | null;
};

export type LayerTextLabel = {
  /** A single field, or a list of fields drawn together, one per line. */
  field: Field | LayerTextLabelEntry[] | null;
  /** Point labels: name of an optional numeric field containing rotation in degrees. */
  angleField?: string | null;
  color: RGBColor;
  background: boolean;
  size: number;
  weight: number;
  offset: [number, number];
  anchor: string;
  alignment: string;
  outlineWidth: number;
  outlineColor: RGBAColor;
  backgroundColor: RGBAColor | null;
  /** Hide labels that overlap other labels of the same field (GPU collision filter). */
  collisionEnabled?: boolean;
};

export type ColorRangeConfig = {
  type: string;
  steps: number;
  reversed: boolean;
  custom: boolean;
  customBreaks: boolean;
  colorBlindSafe: boolean;
};

export type ColorMap = [string[] | number[] | string | number | null, HexColor][];

/** Field values, or the values of one class, mapped to a fill pattern type. */
export type PatternMap = [(string | number)[], string][];

/** Range of a pattern visual channel: one pattern per class or value. */
export type PatternRange = {
  /** Patterns used in turn by the automatic scales (ordinal, quantize, quantile). */
  patterns: string[];
  /** Explicit value-to-pattern assignment, used by the customOrdinal scale. */
  patternMap?: PatternMap | null;
};

/** 3D model shown for some of a field's values. */
export type ScenegraphModelMapEntry = {
  values: (string | number | boolean)[];
  /** Gallery model id, or 'custom' to load `url`. */
  model: string;
  url?: string;
  /** Size of this model relative to the layer's model size. */
  scale?: number;
  /** [roll, pitch, yaw] in degrees, added to the layer's angles. */
  angles?: [number, number, number];
};

/** Range of a model visual channel. */
export type ScenegraphModelRange = {
  modelMap: ScenegraphModelMapEntry[];
};

// Key is HexColor but as key we can use only string
export type ColorLegends = {[key: HexColor]: string};

export type ColorRange = {
  name?: string;
  type?: string;
  category?: string;
  colors: HexColor[];
  reversed?: boolean;
  colorMap?: ColorMap | null;
  colorLegends?: ColorLegends;
};

export type MiniColorRange = {
  name: string;
  type: string;
  category: string;
  colors: HexColor[];
};

export type ColorUI = {
  // customPalette in edit
  customPalette: ColorRange;
  // show color sketcher modal
  showSketcher: boolean | number;
  // show color range selection panel
  showDropdown: boolean | number;
  // show color scale chart
  showColorChart: boolean;
  // color range selector config
  colorRangeConfig: ColorRangeConfig;
};

export type VisConfig = {
  label:
    | string
    | ((
        config: LayerBaseConfig &
          Partial<LayerColorConfig> &
          Partial<LayerHeightConfig> &
          Partial<LayerSizeConfig> &
          Partial<LayerWeightConfig>
      ) => string);
  group: keyof typeof PROPERTY_GROUPS;
  property: string;
  description?: string;
  condition?: (
    config: LayerBaseConfig &
      Partial<LayerColorConfig> &
      Partial<LayerHeightConfig> &
      Partial<LayerSizeConfig> &
      Partial<LayerWeightConfig>
  ) => boolean;

  allowCustomValue?: boolean;
  /** Label for the custom-value edit button when allowCustomValue is true. */
  customInputLabel?: string;
};

export type VisConfigNumber = VisConfig & {
  type: 'number';
  isRanged: false;
  defaultValue: number;
  range: SizeRange;
  step: number;
  focusRange?: [number, number];
  focusWeight?: number;
};

export type VisConfigBoolean = VisConfig & {
  type: 'boolean';
  defaultValue: boolean;
};

export type VisConfigInput = VisConfig & {
  type: 'input';
  defaultValue: string | null;
};

export type VisConfigSelection = VisConfig & {
  type: 'select';
  defaultValue: string;
  options: string[];
};

export type VisConfigObjectSelection = VisConfig & {
  type: 'object-select';
  // the value is id of one of the options
  defaultValue: string | null;
  // an array of objects with ids
  options: object[];
};

export type VisConfigRange = VisConfig & {
  type: 'number';
  isRanged: boolean;
  range: SizeRange;
  defaultValue: SizeRange;
  step: number;
};

export type VisConfigColorSelect = VisConfig & {
  type: 'color-select';
  defaultValue: null;
};

export type VisConfigColorRange = VisConfig & {
  type: 'color-range-select';
  defaultValue: ColorRange;
};

/**
 * A plain JSON value whose keys are not known until runtime. The layer renders
 * its own UI for it; the value is saved and restored with the rest of visConfig.
 */
export type VisConfigObject = VisConfig & {
  type: 'object';
  defaultValue: Record<string, any>;
};

export type LayerVisConfigTypes =
  | VisConfigBoolean
  | VisConfigNumber
  | VisConfigRange
  | VisConfigColorRange
  | VisConfigColorSelect
  | VisConfigInput
  | VisConfigSelect
  | VisConfigObject
  | VisConfigObjectSelection;

export type LayerVisConfigSettings = {
  thickness: VisConfigNumber;
  strokeWidthRange: VisConfigRange;
  trailLength: VisConfigNumber;
  fadeTrail: VisConfigBoolean;
  billboard: VisConfigBoolean;
  radius: VisConfigNumber;
  fixedRadius: VisConfigBoolean;
  radiusRange: VisConfigRange;
  clusterRadius: VisConfigNumber;
  clusterRadiusInMeters: VisConfigBoolean;
  clusterRadiusMeters: VisConfigNumber;
  clusterRadiusRange: VisConfigRange;
  minClusterSize: VisConfigNumber;
  opacity: VisConfigNumber;
  coverage: VisConfigNumber;
  outline: VisConfigBoolean;
  colorRange: VisConfigColorRange;
  strokeColorRange: VisConfigColorRange;
  targetColor: VisConfigColorSelect;
  strokeColor: VisConfigColorSelect;
  colorAggregation: VisConfigSelection;
  sizeAggregation: VisConfigSelection;
  percentile: VisConfigRange;
  elevationPercentile: VisConfigRange;
  resolution: VisConfigNumber;
  sizeScale: VisConfigNumber;
  angle: VisConfigNumber;
  worldUnitSize: VisConfigNumber;
  elevationScale: VisConfigNumber;
  elevationOffset: VisConfigNumber;
  elevationOffsetRange: VisConfigRange;
  enableElevationZoomFactor: VisConfigBoolean;
  elevationRange: VisConfigRange;
  heightRange: VisConfigRange;
  coverageRange: VisConfigRange;
  'hi-precision': VisConfigBoolean;
  enable3d: VisConfigBoolean;
  stroked: VisConfigBoolean;
  filled: VisConfigBoolean;
  extruded: VisConfigBoolean;
  wireframe: VisConfigBoolean;
  weight: VisConfigNumber;
  heatmapRadius: VisConfigNumber;
  darkBaseMapEnabled: VisConfigBoolean;
  fixedHeight: VisConfigBoolean;
  invertHeight: VisConfigBoolean;
  fixedElevation: VisConfigBoolean;
  allowHover: VisConfigBoolean;
  projectOnTiles: VisConfigBoolean;
  showNeighborOnHover: VisConfigBoolean;
  showHighlightColor: VisConfigBoolean;
  scenegraph: VisConfigInput;
  scenegraphEnabled: VisConfigBoolean;
  scenegraphCustomModelUrl: VisConfigInput;
  scenegraphColorEnabled: VisConfigBoolean;
  scenegraphUseTrailColor: VisConfigBoolean;
  scenegraphColor: VisConfigColorSelect;
  [key: string]: LayerVisConfigTypes;
};

// TODO: Move this to individual layers
export type LayerVisConfig = {
  [key: string]: any;
  // possible visConfigs

  // thickness: number;
  // sizeRange: number;
  // trailLength: number;
  // radius: number;
  // fixedRadius: boolean;
  // radiusRange: [number, number];
  // clusterRadius: number;
  // opacity: number;
  // coverage: number;
  // outline: boolean;
  // colorRange: ColorRange;
  // strokeColorRange: ColorRange;
  // targetColor: any;
  // strokeColor: any;
  // colorAggregation: keyof typeof AGGREGATION_TYPES;
  // sizeAggregation: keyof typeof AGGREGATION_TYPES;
  // percentile: [number, number];
  // elevationPercentile: [number, number];
  // resolution: number;
  // sizeScale: number;
  // angle: number;
  // worldUnitSize: number;
  // elevationScale: number;
  // enableElevationZoomFactor: boolean;
  // heightRange: [number, number];
  // coverageRange: [number, number];
  // 'hi-precision': boolean;
  // enable3d: boolean;
  // stroked: boolean;
  // filled: boolean;
  // extruded: boolean;
  // wireframe: boolean;
  // weight: number;
  // scenegraph: VisConfig;
};

export type TextConfigSelect = {
  type: 'select';
  options: string[];
  multiSelect: boolean;
  searchable: boolean;
};

export type TextConfigNumber = {
  type: 'number';
  range: number[];
  value0: number;
  step: number;
  isRanged: boolean;
  label: string;
  showInput: boolean;
};

export type LayerTextConfig = {
  fontSize: TextConfigNumber;
  fontWeight: TextConfigNumber;
  outlineWidth: TextConfigNumber;
  textAnchor: TextConfigSelect;
  textAlignment: TextConfigSelect;
};

export type LayerCallbacks = {
  onLayerError?: (idx: number, error: Error) => void;
  onLayerHover?: (idx: number, value: any) => void;
  onSetLayerDomain?: (idx: number, value: any) => void;
  onLayerVisConfigChange?: (idx: number, value: Partial<LayerVisConfig>) => void;
  onFilteredItemsChange?: (
    idx: number,
    event: {
      id: string;
      count: number;
    }
  ) => void;
  onWMSFeatureInfo?: (
    idx: number,
    props: {
      featureInfo: Array<{name: string; value: string}> | string | null;
      coordinate?: [number, number] | null;
    }
  ) => void;
  onRedrawNeeded?: (idx: number) => void;
  onFitBounds?: (idx: number, bounds: [number, number, number, number]) => void;
  onTilesetLoadError?: (idx: number, kind: 'token' | 'generic' | null) => void;
};

export type BindedLayerCallbacks = {
  onLayerError?: (error: Error) => void;
  onLayerHover?: (value: any) => void;
  onSetLayerDomain?: (value: any) => void;
  onLayerVisConfigChange?: (value: Partial<LayerVisConfig>) => void;
  onFilteredItemsChange?: (event: {id: string; count: number}) => void;
  onWMSFeatureInfo?: (props: {
    featureInfo: Array<{name: string; value: string}> | string | null;
    coordinate?: [number, number] | null;
  }) => void;
  onRedrawNeeded?: () => void;
  onFitBounds?: (bounds: [number, number, number, number]) => void;
  onTilesetLoadError?: (kind: 'token' | 'generic' | null) => void;
};

export type VisualChannelAggregation = 'colorAggregation' | 'sizeAggregation';

export type SupportedFieldTypes =
  | 'boolean'
  | 'date'
  | 'geojson'
  | 'integer'
  | 'real'
  | 'string'
  | 'timestamp'
  | 'point'
  | 'array'
  | 'object'
  | 'geoarrow'
  | 'h3';

export type VisualChannel = {
  property: string;
  field: string;
  scale: string;
  domain: string;
  range: string;
  key: string;
  channelScaleType: string;
  nullValue?: any;
  defaultMeasure?: any;
  accessor?: string;
  condition?: (config: any) => boolean;
  defaultValue?: ((config: any) => any) | any;
  getAttributeValue?: (config: any) => (d: any) => any;

  // TODO: define fixed
  fixed?: any;
  // visConfig key that reverses this channel's scale output (e.g. invertHeight)
  invert?: string;

  supportedFieldTypes?: Array<SupportedFieldTypes>;

  aggregation?: VisualChannelAggregation;
};

export type VisualChannels = {[key: string]: VisualChannel};

export interface KeplerLayer {
  id: string;
  meta: Record<string, any>;
  visConfigSettings: {
    [key: string]: ValueOf<LayerVisConfigSettings>;
  };
  config: LayerBaseConfig;

  get type(): string | null;
  get supportedDatasetTypes(): string[] | null;

  getColorScale(
    colorScale: string,
    colorDomain: VisualChannelDomain,
    colorRange: ColorRange
  ): GetVisChannelScaleReturnType;
}

export type VisualChannelDomain = number[] | string[];

export type GetVisChannelScaleReturnType = {
  (z: number): any;
  byZoom?: boolean;
} | null;

export type AggregatedBin = {
  i: number;
  value: number;
  counts: number;
};
