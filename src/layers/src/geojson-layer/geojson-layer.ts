// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';

import * as arrow from 'apache-arrow';
import {point as turfPoint} from '@turf/helpers';
import {booleanWithin} from '@turf/boolean-within';
import {Feature, Polygon} from 'geojson';
import uniq from 'es-toolkit/compat/uniq';
import {DATA_TYPES} from 'type-analyzer';
import Layer, {
  colorMaker,
  defaultGetFieldValue,
  LayerBaseConfig,
  LayerBaseConfigPartial,
  LayerBounds,
  LayerColorConfig,
  LayerElevationOffsetConfig,
  LayerHeightConfig,
  LayerRadiusConfig,
  LayerSizeConfig,
  LayerStrokeColorConfig,
  UpdateTriggers
} from '../base-layer';
import {defaultElevationOffset, getElevationOffsetChannel} from '../elevation-offset';
import type {Layer as DeckLayer} from '@deck.gl/core';
import {FillStyleExtension, PathStyleExtension} from '@deck.gl/extensions';
import type {FillStyleExtensionProps} from '@deck.gl/extensions';
import {GeoJsonLayer as DeckGLGeoJsonLayer, GeoJsonLayerProps} from '@deck.gl/layers';
import {
  getGeojsonLayerMeta,
  getPolygonPositionCount,
  GeojsonDataMaps,
  DeckGlGeoTypes,
  detectTableColumns,
  COLUMN_MODE_GEOJSON,
  applyFiltersToTableColumns,
  fieldIsGeoArrow,
  featureToHoverOutline,
  applyDefaultGeojsonColorField
} from './geojson-utils';
import {
  getGeojsonLayerMetaFromArrow,
  isLayerHoveredFromArrow,
  getHoveredObjectFromArrow
} from '../layer-utils';
import {getTileProjectionVisConfigs} from '../tile-projection';
import {formatTextLabelData, getTextOffsetByRadius} from '../layer-text-label';
import {
  equatorialUnitsPerMeter,
  getSymbolRadiusProps,
  symbolSizeUnitsVisConfig,
  SymbolSizeUnits,
  usesMercatorSymbolSizing
} from '../symbol-radius';
import {getVisualZoom, LayerZoomState} from '../layer-zoom';
import GeojsonLayerIcon from './geojson-layer-icon';
import {
  GEOJSON_FIELDS,
  HIGHLIGH_COLOR_3D,
  CHANNEL_SCALES,
  LAYER_VIS_CONFIGS,
  DEFAULT_COLOR_UI,
  SCALE_TYPES
} from '@kepler.gl/constants';
import {
  ColorRange,
  VisConfigNumber,
  VisConfigColorSelect,
  VisConfigColorRange,
  VisConfigRange,
  VisConfigBoolean,
  VisConfigSelection,
  VisConfigObject,
  PatternRange,
  VisualChannelDomain,
  VisualChannelField,
  VisualChannelScale,
  Merge,
  RGBColor,
  ProtoDatasetField,
  LayerColumn
} from '@kepler.gl/types';
import {KeplerTable} from '@kepler.gl/table';
import {DataContainerInterface, ArrowDataContainer, getApplicationConfig} from '@kepler.gl/utils';
import {
  FilterArrowExtension,
  globeFillPatternModule,
  OffsetSolidPolygonLayer
} from '@kepler.gl/deckgl-layers';
import GeojsonInfoModalFactory from './geojson-info-modal';
import GlobeGeoJsonLayer from './globe-polygon-fill';
import {lightenFillPatternColor} from '../layer-pattern-utils';

const SUPPORTED_ANALYZER_TYPES = {
  [DATA_TYPES.GEOMETRY]: true,
  [DATA_TYPES.GEOMETRY_FROM_STRING]: true,
  [DATA_TYPES.PAIR_GEOMETRY_FROM_STRING]: true
};

export const FILL_PATTERN_TYPES = [
  'solid',
  'diagonal',
  'backDiagonal',
  'crossHatch',
  'horizontal',
  'vertical',
  'grid',
  'dots'
] as const;
export type FillPatternType = (typeof FILL_PATTERN_TYPES)[number];
/** Patterns a field's values cycle through until you assign them yourself. */
export const DEFAULT_FILL_PATTERN_RANGE: FillPatternType[] = FILL_PATTERN_TYPES.filter(
  type => type !== 'solid'
);

export const geojsonVisConfigs: {
  opacity: 'opacity';
  strokeOpacity: VisConfigNumber;
  dashedLines: VisConfigBoolean;
  dashLength: VisConfigNumber;
  gapLength: VisConfigNumber;
  fillPattern: VisConfigSelection;
  fillPatternSpacing: VisConfigNumber;
  fillPatternThickness: VisConfigNumber;
  fillPatternAngle: VisConfigNumber;
  fillPatternBackground: VisConfigBoolean;
  fillPatternRange: VisConfigObject;
  thickness: VisConfigNumber;
  strokeColor: 'strokeColor';
  colorRange: 'colorRange';
  strokeColorRange: 'strokeColorRange';
  radius: 'radius';
  sizeUnits: VisConfigSelection;

  sizeRange: 'strokeWidthRange';
  radiusRange: 'radiusRange';
  heightRange: 'elevationRange';
  elevationScale: VisConfigNumber;
  elevationOffset: 'elevationOffset';
  elevationOffsetRange: 'elevationOffsetRange';
  stroked: 'stroked';
  filled: 'filled';
  enable3d: 'enable3d';
  wireframe: 'wireframe';
  fixedHeight: 'fixedHeight';
  invertHeight: 'invertHeight';
  fixedElevation: 'fixedElevation';
  allowHover: 'allowHover';
} = {
  opacity: 'opacity',
  strokeOpacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    property: 'strokeOpacity'
  },
  dashedLines: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.dashedLines',
    group: 'stroke',
    property: 'dashedLines'
  },
  dashLength: {
    type: 'number',
    defaultValue: 3,
    label: 'layerVisConfigs.dashLength',
    description: 'layerVisConfigs.dashLengthDescription',
    isRanged: false,
    range: [0.1, 20],
    step: 0.1,
    group: 'stroke',
    property: 'dashLength'
  },
  gapLength: {
    type: 'number',
    defaultValue: 2,
    label: 'layerVisConfigs.gapLength',
    description: 'layerVisConfigs.gapLengthDescription',
    isRanged: false,
    range: [0.1, 20],
    step: 0.1,
    group: 'stroke',
    property: 'gapLength'
  },
  fillPattern: {
    type: 'select',
    defaultValue: 'solid',
    options: [...FILL_PATTERN_TYPES],
    label: 'layerVisConfigs.fillPattern',
    group: 'color',
    property: 'fillPattern'
  },
  fillPatternSpacing: {
    type: 'number',
    defaultValue: 6,
    label: 'layerVisConfigs.fillPatternSpacing',
    description: 'layerVisConfigs.fillPatternSpacingDescription',
    isRanged: false,
    range: [1, 40],
    step: 0.5,
    group: 'color',
    property: 'fillPatternSpacing'
  },
  fillPatternThickness: {
    type: 'number',
    defaultValue: 2,
    label: 'layerVisConfigs.fillPatternThickness',
    description: 'layerVisConfigs.fillPatternThicknessDescription',
    isRanged: false,
    range: [0.5, 20],
    step: 0.5,
    group: 'color',
    property: 'fillPatternThickness'
  },
  fillPatternAngle: {
    type: 'number',
    defaultValue: 0,
    label: 'layerVisConfigs.fillPatternAngle',
    isRanged: false,
    range: [0, 180],
    step: 1,
    group: 'color',
    property: 'fillPatternAngle'
  },
  fillPatternBackground: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.fillPatternBackground',
    group: 'color',
    property: 'fillPatternBackground'
  },
  fillPatternRange: {
    type: 'object',
    defaultValue: {patterns: DEFAULT_FILL_PATTERN_RANGE, patternMap: null},
    label: 'layerVisConfigs.fillPatternRange',
    group: 'color',
    property: 'fillPatternRange'
  },
  thickness: {
    ...LAYER_VIS_CONFIGS.thickness,
    defaultValue: 0.5
  },
  strokeColor: 'strokeColor',
  colorRange: 'colorRange',
  strokeColorRange: 'strokeColorRange',
  radius: 'radius',
  sizeUnits: symbolSizeUnitsVisConfig,

  sizeRange: 'strokeWidthRange',
  radiusRange: 'radiusRange',
  heightRange: 'elevationRange',
  elevationScale: {
    ...LAYER_VIS_CONFIGS.elevationScale,
    focusRange: [0, 5],
    defaultValue: 1,
    focusWeight: 0.3,
    step: 0.01
  },
  elevationOffset: 'elevationOffset',
  elevationOffsetRange: 'elevationOffsetRange',
  stroked: 'stroked',
  filled: 'filled',
  enable3d: 'enable3d',
  wireframe: 'wireframe',
  fixedHeight: 'fixedHeight',
  invertHeight: 'invertHeight',
  fixedElevation: 'fixedElevation',
  allowHover: 'allowHover'
};

export type GeoJsonVisConfigSettings = {
  opacity: VisConfigNumber;
  strokeOpacity: VisConfigNumber;
  dashedLines: VisConfigBoolean;
  dashLength: VisConfigNumber;
  gapLength: VisConfigNumber;
  fillPattern: VisConfigSelection;
  fillPatternSpacing: VisConfigNumber;
  fillPatternThickness: VisConfigNumber;
  fillPatternAngle: VisConfigNumber;
  fillPatternBackground: VisConfigBoolean;
  fillPatternRange: VisConfigObject;
  thickness: VisConfigNumber;
  strokeColor: VisConfigColorSelect;
  colorRange: VisConfigColorRange;
  strokeColorRange: VisConfigColorRange;
  radius: VisConfigNumber;

  sizeRange: VisConfigRange;
  radiusRange: VisConfigRange;
  heightRange: VisConfigRange;
  elevationScale: VisConfigNumber;
  elevationOffset: VisConfigNumber;
  elevationOffsetRange: VisConfigRange;
  fixedHeight: VisConfigBoolean;
  invertHeight: VisConfigBoolean;
  fixedElevation: VisConfigBoolean;
  stroked: VisConfigBoolean;
  filled: VisConfigBoolean;
  enable3d: VisConfigBoolean;
  wireframe: VisConfigBoolean;
  allowHover: VisConfigBoolean;
};

export type GeoJsonLayerColumnsConfig = {
  geojson: LayerColumn;
};

export type GeoJsonLayerVisConfig = {
  opacity: number;
  strokeOpacity: number;
  dashedLines: boolean;
  dashLength: number;
  gapLength: number;
  fillPattern: FillPatternType;
  fillPatternSpacing: number;
  fillPatternThickness: number;
  fillPatternAngle: number;
  fillPatternBackground: boolean;
  fillPatternRange: PatternRange;
  thickness: number;
  strokeColor: RGBColor;
  colorRange: ColorRange;
  strokeColorRange: ColorRange;
  radius: number;
  sizeUnits?: SymbolSizeUnits;

  sizeRange: [number, number];
  radiusRange: [number, number];
  heightRange: [number, number];
  elevationScale: number;
  elevationOffset: number;
  elevationOffsetRange: [number, number];
  stroked: boolean;
  filled: boolean;
  enable3d: boolean;
  wireframe: boolean;
  fixedHeight: boolean;
  invertHeight: boolean;
  fixedElevation: boolean;
  allowHover: boolean;
};

type LayerFillPatternConfig = {
  fillPatternField: VisualChannelField;
  fillPatternDomain: VisualChannelDomain;
  fillPatternScale: VisualChannelScale;
};

type GeoJsonLayerVisualChannelConfig = LayerColorConfig &
  LayerStrokeColorConfig &
  LayerSizeConfig &
  LayerHeightConfig &
  LayerElevationOffsetConfig &
  LayerRadiusConfig &
  LayerFillPatternConfig;
export type GeoJsonLayerConfig = Merge<
  LayerBaseConfig,
  {columns: GeoJsonLayerColumnsConfig; visConfig: GeoJsonLayerVisConfig}
> &
  GeoJsonLayerVisualChannelConfig;

export type GeoJsonLayerMeta = {
  bounds?: LayerBounds;
  featureTypes?: DeckGlGeoTypes;
  fixedRadius?: boolean;
};

export const geoJsonRequiredColumns: ['geojson'] = ['geojson'];

type ObjectInfo = {
  index: number;
  object?: Feature | undefined;
  picked: boolean;
  // deck.gl picking info; only `props.id` is read for hover matching
  layer: {props: {id: string}};
  radius?: number;
  id?: string;
};

export const featureAccessor =
  ({geojson}: GeoJsonLayerColumnsConfig) =>
  (dc: DataContainerInterface) =>
  d =>
    dc.valueAt(d.index, geojson.fieldIdx);

const geoColumnAccessor =
  ({geojson}: GeoJsonLayerColumnsConfig) =>
  (dc: DataContainerInterface): arrow.Vector | null =>
    dc.getColumn?.(geojson.fieldIdx) as arrow.Vector;

const getTableModeValueAccessor = (dc, feature) => {
  // Called from gpu-filter-utils.getFilterValueAccessor(), which passes
  // (dataContainer, feature, fieldIndex). The feature carries its own
  // materialised rows in properties.values, so the data container is not needed.
  return field => feature.properties.values.map(v => field.valueAccessor(v));
};

const getTableModeFieldValue = (field, data) => {
  let rv;
  if (typeof data === 'function') {
    rv = data(field);
  } else {
    rv = defaultGetFieldValue(field, data);
  }
  return rv;
};

const geoFieldAccessor =
  ({geojson}: GeoJsonLayerColumnsConfig) =>
  (dc: DataContainerInterface): ProtoDatasetField | null =>
    dc.getField ? dc.getField(geojson.fieldIdx) : null;

// access feature properties from geojson sub layer
export const defaultElevation = 500;
export {defaultElevationOffset};
export const defaultLineWidth = 1;
export const defaultRadius = 1;

function wrapElevationOffsetAccessor(
  getElevationOffset?: ((d: any) => number) | number
): ((object: any, info?: {index?: number}) => number) | number {
  if (typeof getElevationOffset !== 'function') {
    return getElevationOffset ?? defaultElevationOffset;
  }
  return (object, info) => {
    if (object?.properties || Number.isFinite(object?.index)) {
      return getElevationOffset(object);
    }
    return getElevationOffset({properties: {index: info?.index ?? 0}});
  };
}

function readAccessorValue(
  accessor: ((d: any) => number) | number | undefined,
  d: any,
  fallback = 0
): number {
  if (typeof accessor === 'function') {
    return accessor(d) ?? fallback;
  }
  return accessor ?? fallback;
}

/** Place a text label at the polygon centroid, at the base (elevation offset). */
export function getTextLabelPosition(
  xy: number[] | null | undefined,
  feature: {properties: {index: number}},
  getElevationOffset: ((d: any) => number) | number | undefined
): number[] {
  const lng = xy?.[0] ?? 0;
  const lat = xy?.[1] ?? 0;
  const offset = readAccessorValue(wrapElevationOffsetAccessor(getElevationOffset), feature);
  return offset ? [lng, lat, offset] : [lng, lat];
}

// don't use strokes by default for datasets with large number of polygons
const DEFAULT_POLYGON_STROKE_LIMIT = 100000;
// A conservative initial-render budget, not a device-specific FPS guarantee.
// Users can still enable strokes explicitly; saved configurations do not use
// this default.
const DEFAULT_POLYGON_STROKE_POSITION_LIMIT = 100000;

export const COLUMN_MODE_TABLE = 'table';
const SUPPORTED_COLUMN_MODES = [
  {
    key: COLUMN_MODE_GEOJSON,
    label: 'GeoJSON',
    requiredColumns: ['geojson']
  },
  {
    key: COLUMN_MODE_TABLE,
    label: 'Table columns',
    requiredColumns: ['id', 'lat', 'lng'],
    optionalColumns: ['altitude', 'sortBy']
  }
];
const DEFAULT_COLUMN_MODE = COLUMN_MODE_GEOJSON;

const geoJsonDashExtension = new PathStyleExtension({dash: true});
/** Fill patterns that also tile correctly in globe view. */
class GlobeFillStyleExtension extends FillStyleExtension {
  static extensionName = 'GlobeFillStyleExtension';

  getShaders(this: DeckLayer<FillStyleExtensionProps>, extension: this) {
    const shaders = FillStyleExtension.prototype.getShaders.call(this, extension);
    return shaders && {...shaders, modules: [...shaders.modules, globeFillPatternModule]};
  }
}

const geoJsonFillPatternExtension = new GlobeFillStyleExtension({proceduralPattern: true});
const LINESTRING_SUBLAYER_ID = 'linestrings';
const DASHED_LINESTRING_SUBLAYER_ID = 'dashed-linestrings';
const POLYGON_FILL_SUBLAYER_ID = 'polygons-fill';
const PATTERNED_POLYGON_FILL_SUBLAYER_ID = 'patterned-polygons-fill';
const TRANSPARENT_COLOR = [0, 0, 0, 0];

type ProceduralFillPattern =
  | {type: 'hatch'; angle: number; strokeWidth: number; gap: number}
  | {type: 'cross-hatch'; angles: [number, number]; strokeWidth: number; gap: number}
  | {type: 'dots'; angle: number; radius: number; gap: number};

// Pattern line directions in degrees, before the user rotation is added. The map's
// y axis points down, so deck.gl angles turn clockwise on screen: 135° draws "/".
const FILL_PATTERN_ANGLES: Record<Exclude<FillPatternType, 'solid' | 'dots'>, number[]> = {
  diagonal: [135],
  backDiagonal: [45],
  horizontal: [0],
  vertical: [90],
  crossHatch: [45, 135],
  grid: [0, 90]
};

type ColorAccessor = ((d: any, info?: any) => number[]) | number[];

type KeplerFillPatternProps = {
  mapping: Record<string, ProceduralFillPattern>;
  background: boolean;
  /** The layer's pattern type, or null when a field picks each feature's pattern. */
  type: FillPatternType | null;
};

type StyledGeoJsonLayerProps = {
  _keplerDashedLines?: boolean;
  _keplerFillPattern?: KeplerFillPatternProps | null;
};

/** The pattern type, or solid when the value is not a known pattern. */
export function getValidFillPatternType(type: unknown): FillPatternType {
  return FILL_PATTERN_TYPES.includes(type as FillPatternType) ? (type as FillPatternType) : 'solid';
}

class StyledGeoJsonLayer extends GlobeGeoJsonLayer {
  protected getSubLayerProps(props?: {id?: string; [key: string]: unknown}) {
    const sublayer = super.getSubLayerProps(props);
    const {_keplerDashedLines, _keplerFillPattern} = this.props as StyledGeoJsonLayerProps;
    // deck.gl transfers attributes between matching IDs. Keep the styled
    // sublayer's buffers out of the plain one when the extension is removed.
    if (_keplerDashedLines && props?.id === LINESTRING_SUBLAYER_ID) {
      sublayer.id = `${this.id}-${DASHED_LINESTRING_SUBLAYER_ID}`;
    }
    if (_keplerFillPattern && props?.id === POLYGON_FILL_SUBLAYER_ID) {
      const {mapping, background, type} = _keplerFillPattern;
      // Read the final parent fill color, after legend dimming has wrapped it,
      // so the background fades with the fill.
      const {getFillColor, getFillPattern, updateTriggers} = this.props as unknown as {
        getFillColor?: ColorAccessor;
        getFillPattern?: (d: any, info?: any) => string;
        updateTriggers?: Record<string, Record<string, unknown> | undefined>;
      };
      // A field picks each feature's pattern; otherwise every feature uses the layer's.
      const getPattern = type
        ? () => type
        : this.getSubLayerAccessor(getFillPattern ?? (() => 'solid'));
      const getBackgroundColor: ColorAccessor = !background
        ? TRANSPARENT_COLOR
        : typeof getFillColor === 'function'
        ? (d, info) => lightenFillPatternColor(getFillColor(d, info))
        : lightenFillPatternColor(getFillColor ?? TRANSPARENT_COLOR);
      sublayer.id = `${this.id}-${PATTERNED_POLYGON_FILL_SUBLAYER_ID}`;
      Object.assign(sublayer, {
        // Append to the inherited list so extensions added to the parent layer,
        // such as the globe projection transition, still reach the fill.
        extensions: [...(sublayer.extensions || []), geoJsonFillPatternExtension],
        fillPatternMapping: mapping,
        fillPatternMask: true,
        fillPatternSizeUnits: 'pixels',
        getFillPattern: getPattern,
        getFillPatternBackgroundColor: this.getSubLayerAccessor(getBackgroundColor),
        updateTriggers: {
          ...sublayer.updateTriggers,
          getFillPattern: type ? {fillPattern: type} : {...updateTriggers?.getFillPattern},
          // deck.gl compares trigger values by reference, so keep this flat.
          getFillPatternBackgroundColor: background
            ? {...updateTriggers?.getFillColor, fillPatternBackground: true}
            : {fillPatternBackground: false}
        }
      });
    }
    return sublayer;
  }
}

export default class GeoJsonLayer extends Layer {
  declare config: GeoJsonLayerConfig;
  declare visConfigSettings: GeoJsonVisConfigSettings;
  declare meta: GeoJsonLayerMeta;
  declare geoArrowMode: boolean;

  dataToFeature: GeojsonDataMaps = [];
  dataContainer: DataContainerInterface | null = null;
  filteredIndex: Uint8ClampedArray | null = null;
  filteredIndexTrigger: number[] | null = null;
  centroids: Array<number[] | null> = [];
  private textLabelRows?: {
    data?: GeojsonDataMaps;
    centroids: Array<number[] | null>;
    rows: {index: number}[];
  };
  private _geometryDataRevision: number | undefined;
  private _geometryColumnIndex: number | undefined;
  private _geometryColumnMode: string | undefined;
  private _geometryArrowChunks: arrow.Data[] = [];
  // Stable hover overlay data so deck.gl does not re-parse the feature every redraw.
  _hoverOverlayIndex: number | null = null;
  _hoverOverlayData: Feature[] | null = null;
  // One entry per pixel scale: the map and an export preview render this layer at
  // different scales, and must not replace each other's mapping.
  private _fillPatternMappings = new Map<
    number,
    {key: string; mapping: Record<string, ProceduralFillPattern>}
  >();

  _layerInfoModal: {
    [COLUMN_MODE_TABLE]: () => React.JSX.Element;
    [COLUMN_MODE_GEOJSON]: () => React.JSX.Element;
  };

  constructor(props) {
    super(props);

    this.registerVisConfig({...geojsonVisConfigs, ...getTileProjectionVisConfigs()});
    this.getPositionAccessor = (dataContainer: DataContainerInterface) =>
      featureAccessor(this.config.columns)(dataContainer);
    this._layerInfoModal = {
      [COLUMN_MODE_TABLE]: GeojsonInfoModalFactory(COLUMN_MODE_TABLE),
      [COLUMN_MODE_GEOJSON]: GeojsonInfoModalFactory(COLUMN_MODE_GEOJSON)
    };
  }

  private hasActiveStroke(config: LayerBaseConfig): boolean {
    // Line strings render independently of point and polygon outlines.
    return Boolean(config.visConfig.stroked || this.meta.featureTypes?.line);
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const activeStroke = this.hasActiveStroke(this.config);
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {name: 'color', label: 'Fill color', type: 'color'},
      {name: 'strokeColor', label: 'Stroke color', type: 'color'},
      {
        name: 'radius',
        label: 'Radius',
        range: this.visConfigSettings.radius.range,
        step: this.visConfigSettings.radius.step
      },
      {
        name: 'thickness',
        label: 'Stroke width',
        range: this.visConfigSettings.thickness.range,
        step: this.visConfigSettings.thickness.step
      },
      {
        name: 'elevationScale',
        label: 'Elevation scale',
        range: this.visConfigSettings.elevationScale.range,
        step: this.visConfigSettings.elevationScale.step
      },
      {
        name: 'strokeOpacity',
        label: 'Stroke opacity',
        range: this.visConfigSettings.strokeOpacity.range,
        step: this.visConfigSettings.strokeOpacity.step
      },
      {
        name: 'elevationOffset',
        label: 'Elevation offset',
        range: this.visConfigSettings.elevationOffset.range,
        step: this.visConfigSettings.elevationOffset.step
      }
    ];
    return props.filter(
      prop =>
        (prop.name !== 'color' || (this.config.visConfig.filled && !this.config.colorField)) &&
        (prop.name !== 'strokeColor' || (activeStroke && !this.config.strokeColorField)) &&
        (prop.name !== 'radius' ||
          (!this.config.radiusField &&
            !this.meta.fixedRadius &&
            (!this.meta.featureTypes || this.meta.featureTypes.point))) &&
        (prop.name !== 'thickness' || activeStroke) &&
        (prop.name !== 'elevationScale' || this.isExtruded()) &&
        (prop.name !== 'strokeOpacity' || activeStroke) &&
        (prop.name !== 'elevationOffset' || !this.config.elevationOffsetField)
    );
  }

  get type() {
    return GeoJsonLayer.type;
  }
  static get type(): 'geojson' {
    return 'geojson';
  }

  get name(): 'Polygon' {
    return 'Polygon';
  }

  get layerIcon() {
    return GeojsonLayerIcon;
  }

  get columnPairs() {
    return this.defaultPointColumnPairs;
  }

  get supportedColumnModes() {
    return SUPPORTED_COLUMN_MODES;
  }

  get layerInfoModal() {
    return {
      [COLUMN_MODE_GEOJSON]: {
        id: 'iconInfo',
        template: this._layerInfoModal[COLUMN_MODE_GEOJSON],
        modalProps: {
          title: 'modal.polygonInfo.title'
        }
      },
      [COLUMN_MODE_TABLE]: {
        id: 'iconInfo',
        template: this._layerInfoModal[COLUMN_MODE_TABLE],
        modalProps: {
          title: 'modal.polygonInfo.titleTable'
        }
      }
    };
  }

  accessVSFieldValue() {
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      return defaultGetFieldValue;
    }
    return getTableModeFieldValue;
  }

  get visualChannels() {
    const visualChannels = super.visualChannels;
    return {
      color: {
        ...visualChannels.color,
        accessor: 'getFillColor',
        condition: config => config.visConfig.filled,
        nullValue: visualChannels.color.nullValue,
        getAttributeValue: config => d => d.properties.fillColor || config.color,
        // used this to get updateTriggers
        defaultValue: config => config.color
      },
      strokeColor: {
        property: 'strokeColor',
        field: 'strokeColorField',
        scale: 'strokeColorScale',
        domain: 'strokeColorDomain',
        range: 'strokeColorRange',
        key: 'strokeColor',
        channelScaleType: CHANNEL_SCALES.color,
        accessor: 'getLineColor',
        condition: config => this.hasActiveStroke(config),
        nullValue: visualChannels.color.nullValue,
        getAttributeValue: config => d =>
          d.properties.lineColor || config.visConfig.strokeColor || config.color,
        // used this to get updateTriggers
        defaultValue: config => config.visConfig.strokeColor || config.color
      },
      size: {
        ...visualChannels.size,
        property: 'stroke',
        accessor: 'getLineWidth',
        condition: config => this.hasActiveStroke(config),
        nullValue: 0,
        getAttributeValue: () => d => d.properties.lineWidth ?? defaultLineWidth
      },
      height: {
        property: 'height',
        field: 'heightField',
        scale: 'heightScale',
        domain: 'heightDomain',
        range: 'heightRange',
        key: 'height',
        fixed: 'fixedHeight',
        invert: 'invertHeight',
        channelScaleType: CHANNEL_SCALES.size,
        accessor: 'getElevation',
        condition: config => config.visConfig.enable3d,
        nullValue: 0,
        getAttributeValue: () => d => d.properties.elevation ?? defaultElevation
      },
      elevationOffset: {
        ...getElevationOffsetChannel(),
        getAttributeValue: config => d => {
          const fromProps = d?.properties?.elevationOffset;
          if (Number.isFinite(fromProps)) {
            return fromProps;
          }
          return config.visConfig.elevationOffset ?? defaultElevationOffset;
        }
      },
      fillPattern: {
        property: 'fillPattern',
        field: 'fillPatternField',
        scale: 'fillPatternScale',
        domain: 'fillPatternDomain',
        range: 'fillPatternRange',
        key: 'fillPattern',
        channelScaleType: CHANNEL_SCALES.pattern,
        accessor: 'getFillPattern',
        condition: config => config.visConfig.filled,
        // Values without a pattern of their own use the layer's pattern.
        nullValue: config => getValidFillPatternType(config.visConfig.fillPattern),
        defaultValue: config => getValidFillPatternType(config.visConfig.fillPattern)
      },
      radius: {
        property: 'radius',
        field: 'radiusField',
        scale: 'radiusScale',
        domain: 'radiusDomain',
        range: 'radiusRange',
        key: 'radius',
        channelScaleType: CHANNEL_SCALES.radius,
        accessor: 'getPointRadius',
        nullValue: 0,
        getAttributeValue: () => d => d.properties.radius ?? defaultRadius
      }
    };
  }

  static findDefaultLayerProps({label, fields = []}: KeplerTable) {
    const geojsonColumns = fields
      .filter(
        f =>
          (f.type === 'geojson' || f.type === 'geoarrow') &&
          f.analyzerType &&
          SUPPORTED_ANALYZER_TYPES[f.analyzerType]
      )
      .map(f => f.name);

    const defaultColumns = {
      geojson: uniq([...GEOJSON_FIELDS.geojson, ...geojsonColumns])
    };

    const foundColumns = this.findDefaultColumnField(defaultColumns, fields);
    if (!foundColumns || !foundColumns.length) {
      return {props: []};
    }

    return {
      props: foundColumns.slice(0, 2).map(columns => ({
        label: (typeof label === 'string' && label.replace(/\.[^/.]+$/, '')) || this.type,
        columns,
        isVisible: true
      }))
    };
  }

  getDefaultLayerConfig(props: LayerBaseConfigPartial) {
    const defaultLayerConfig = super.getDefaultLayerConfig(props ?? {});
    return {
      ...defaultLayerConfig,

      columnMode: props?.columnMode ?? DEFAULT_COLUMN_MODE,
      // add height visual channel
      heightField: null,
      heightDomain: [0, 1],
      heightScale: 'linear',

      // add elevation offset visual channel
      elevationOffsetField: null,
      elevationOffsetDomain: [0, 1],
      elevationOffsetScale: 'linear',

      // add radius visual channel
      radiusField: null,
      radiusDomain: [0, 1],
      radiusScale: 'linear',

      // add fill pattern visual channel
      fillPatternField: null,
      fillPatternDomain: [0, 1],
      fillPatternScale: SCALE_TYPES.ordinal,

      // add stroke color visual channel
      strokeColorField: null,
      strokeColorDomain: [0, 1],
      strokeColorScale: 'quantile',
      colorUI: {
        ...defaultLayerConfig.colorUI,
        strokeColorRange: DEFAULT_COLOR_UI
      }
    };
  }

  getEditableRowIndex(hoverData: unknown): number | null {
    // Table mode builds one line from many rows.
    return this.config.columnMode === COLUMN_MODE_TABLE
      ? null
      : super.getEditableRowIndex(hoverData);
  }

  getHoverData(object, dataContainer) {
    // index of dataContainer is saved to feature.properties
    // for arrow format, `object` is the index of the row returned from deck
    const index = this.geoArrowMode ? object : object?.properties?.index;
    if (index >= 0) {
      return dataContainer.row(index);
    }
    return null;
  }

  private usesDashedLines() {
    return Boolean(this.meta.featureTypes?.line && this.config.visConfig.dashedLines === true);
  }

  private getFillPatternNumber(
    property: 'fillPatternSpacing' | 'fillPatternThickness' | 'fillPatternAngle'
  ) {
    const value = this.config.visConfig[property];
    const valid = property === 'fillPatternAngle' ? Number.isFinite(value) : value > 0;
    return typeof value === 'number' && Number.isFinite(value) && valid
      ? value
      : this.visConfigSettings[property].defaultValue;
  }

  /** Whether a field picks each polygon's fill pattern. */
  private usesFillPatternField() {
    return Boolean(this.config.fillPatternField);
  }

  /** Pattern types polygons may use. Empty when every polygon has a solid fill. */
  private getFillPatternTypes(): FillPatternType[] {
    const {visConfig} = this.config;
    if (!this.meta.featureTypes?.polygon || !visConfig.filled) {
      return [];
    }
    if (this.usesFillPatternField()) {
      return [...FILL_PATTERN_TYPES];
    }
    const type = getValidFillPatternType(visConfig.fillPattern);
    return type === 'solid' ? [] : [type];
  }

  /**
   * The procedural definition of a pattern type, with the layer's spacing, thickness and rotation.
   * @param pixelScale - multiplies pattern sizes, so a scaled image export keeps
   * the pattern's size relative to the map
   */
  private getFillPatternDefinition(
    type: Exclude<FillPatternType, 'solid'>,
    pixelScale: number
  ): ProceduralFillPattern {
    const gap = this.getFillPatternNumber('fillPatternSpacing') * pixelScale;
    const thickness = this.getFillPatternNumber('fillPatternThickness') * pixelScale;
    const rotation = this.getFillPatternNumber('fillPatternAngle');
    if (type === 'dots') {
      return {type: 'dots', angle: rotation, radius: thickness / 2, gap};
    }
    const [angle0, angle1] = FILL_PATTERN_ANGLES[type].map(angle => angle + rotation);
    return angle1 === undefined
      ? {type: 'hatch', angle: angle0, strokeWidth: thickness, gap}
      : {type: 'cross-hatch', angles: [angle0, angle1], strokeWidth: thickness, gap};
  }

  /**
   * Procedural patterns by type name, or null to fill with a solid color. Solid is left
   * out: deck.gl draws names missing from the mapping with a solid fill.
   * Keeps the mapping identity stable so deck.gl only rebuilds the pattern texture on change.
   */
  private getFillPatternMapping(pixelScale = 1): Record<string, ProceduralFillPattern> | null {
    const types = this.getFillPatternTypes();
    if (!types.length) {
      return null;
    }
    const mapping = Object.fromEntries(
      types
        .filter((type): type is Exclude<FillPatternType, 'solid'> => type !== 'solid')
        .map(type => [type, this.getFillPatternDefinition(type, pixelScale)])
    );
    const key = JSON.stringify(mapping);
    let cached = this._fillPatternMappings.get(pixelScale);
    if (cached?.key !== key) {
      cached = {key, mapping};
      this._fillPatternMappings.set(pixelScale, cached);
    }
    return cached.mapping;
  }

  getFilteredItemCount() {
    // return -polygons-fill or -polygons-stroke
    // + the active path sublayer
    // + -points-circle
    if (Object.keys(this.filteredItemCount).length) {
      const fillId = this.getFillPatternTypes().length
        ? PATTERNED_POLYGON_FILL_SUBLAYER_ID
        : POLYGON_FILL_SUBLAYER_ID;
      const polygonCount =
        this.filteredItemCount[`${this.id}-${fillId}`] ||
        this.filteredItemCount[`${this.id}-polygons-stroke`] ||
        0;
      const lineId = this.usesDashedLines()
        ? DASHED_LINESTRING_SUBLAYER_ID
        : LINESTRING_SUBLAYER_ID;
      const linestringCount = this.filteredItemCount[`${this.id}-${lineId}`] || 0;
      const pointCount = this.filteredItemCount[`${this.id}-points-circle`] || 0;

      return polygonCount + linestringCount + pointCount;
    }

    return null;
  }

  calculateDataAttribute(dataset: KeplerTable) {
    this.geoArrowMode = fieldIsGeoArrow(
      geoFieldAccessor(this.config.columns)(dataset.dataContainer)
    );

    const {dataContainer, filteredIndex} = dataset;
    if (this.geoArrowMode) {
      // TODO add columnMode logic here for ArrowDataContainer?
      // filter geojson/arrow table by values and make a partial copy of the raw table are expensive
      // so we will use filteredIndex to create an attribute e.g. filteredIndex [0|1] for GPU filtering
      // in deck.gl layer, see: FilterArrowExtension in @kepler.gl/deckgl-layers
      if (!this.filteredIndex || this.filteredIndex.length !== dataContainer.numRows()) {
        // for incremental data loading, we need to update filteredIndex
        this.filteredIndex = new Uint8ClampedArray(dataContainer.numRows());
        this.filteredIndex.fill(1);
      }

      // check if filteredIndex is a range from 0 to numRows if it is, we don't need to update it
      const isRange = filteredIndex && filteredIndex.length === dataContainer.numRows();
      if (!isRange || this.filteredIndexTrigger !== null) {
        this.filteredIndex.fill(0);
        for (let i = 0; i < filteredIndex.length; ++i) {
          this.filteredIndex[filteredIndex[i]] = 1;
        }
        this.filteredIndexTrigger = filteredIndex;
      }
      // for arrow, always return full dataToFeature instead of a filtered one, so there is no need to update attributes in GPU
      return this.dataToFeature;
    }

    // for geojson, this should work as well and more efficient. But we need to update some test cases e.g. #GeojsonLayer -> formatLayerData
    switch (this.config.columnMode) {
      case COLUMN_MODE_GEOJSON: {
        return filteredIndex.map(i => this.dataToFeature[i]).filter(d => d);
      }

      case COLUMN_MODE_TABLE:
        return applyFiltersToTableColumns(dataset, this.dataToFeature);

      default:
        return [];
    }
  }

  formatLayerData(datasets, oldLayerData) {
    if (this.config.dataId === null) {
      return {};
    }
    const {textLabel} = this.config;
    const {gpuFilter, dataContainer, fields} = datasets[this.config.dataId];
    const {data, triggerChanged} = this.updateData(datasets, oldLayerData);

    // Text labels are only supported in GEOJSON column mode where properties.index
    // is the actual row index in the data container. In TABLE mode, properties.index
    // is a feature index (not a row index), so text label value lookups would be wrong.
    const supportsTextLabels =
      this.config.columnMode === COLUMN_MODE_GEOJSON && this.centroids.length > 0;

    const textLabelData = supportsTextLabels ? this.getTextLabelRows(data) : [];

    const textLabels = formatTextLabelData({
      textLabel,
      triggerChanged,
      oldLayerData,
      data: textLabelData,
      dataContainer,
      filteredIndex: this.filteredIndex
    });

    let filterValueAccessor;
    let dataAccessor;
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      filterValueAccessor = (dc, d, fieldIndex) =>
        fields[fieldIndex].valueAccessor({index: d.properties.index});
      // For GEOJSON mode, properties.index is the row index in the data container
      dataAccessor = () => d => ({index: d.properties.index});
    } else {
      filterValueAccessor = getTableModeValueAccessor;
      // For TABLE mode, properties.index is the feature index (not row index).
      // Use the first row from properties.values to get field values for color/size.
      dataAccessor = () => d => d.properties.values[0];
    }

    const indexAccessor = f => f.properties.index;
    const textLabelIndexAccessor = f => f.index;
    const accessors = this.getAttributeAccessors({dataAccessor, dataContainer});

    const isFilteredAccessor = d => {
      return this.filteredIndex ? this.filteredIndex[d.properties.index] : 1;
    };

    const textLabelFilteredAccessor = d => {
      return this.filteredIndex ? this.filteredIndex[d.index] : 1;
    };

    return {
      data,
      textLabelData,
      getPosition: d => this.centroids[d.index] || [0, 0],
      getFilterValue: gpuFilter.filterValueAccessor(dataContainer)(
        indexAccessor,
        filterValueAccessor
      ),
      textLabelFilterValue: gpuFilter.filterValueAccessor(dataContainer)(textLabelIndexAccessor),
      getFiltered: isFilteredAccessor,
      textLabelFiltered: textLabelFilteredAccessor,
      textLabels,
      ...accessors
    };
  }

  /** Rows with a label anchor. A new array makes deck.gl lay out every label again, so reuse it. */
  private getTextLabelRows(data?: GeojsonDataMaps): {index: number}[] {
    const {centroids, textLabelRows: previous} = this;
    if (previous && previous.data === data && previous.centroids === centroids) {
      return previous.rows;
    }
    const rows = (data || [])
      .filter(d => d && 'properties' in d && centroids[d.properties?.index])
      .map(d => ({index: (d as Feature).properties?.index}));
    this.textLabelRows = {data, centroids, rows};
    return rows;
  }

  isInPolygon(data: DataContainerInterface, index: number, polygon: Feature<Polygon>): boolean {
    if (this.centroids.length === 0 || !this.centroids[index]) {
      return false;
    }
    const isReactangleSearchBox = polygon.properties?.shape === 'Rectangle';
    const point = this.centroids[index];
    // if no valid centroid, return false
    if (!point) return false;
    // quick check if centroid is within the query rectangle
    if (isReactangleSearchBox && polygon.properties?.bbox) {
      const [minX, minY, maxX, maxY] = polygon?.properties?.bbox || [];
      return point[0] >= minX && point[0] <= maxX && point[1] >= minY && point[1] <= maxY;
    }
    // use turf.js to check if centroid is within query polygon
    return booleanWithin(turfPoint(point), polygon);
  }

  updateLayerMeta(dataset: KeplerTable) {
    const {dataContainer, dataRevision} = dataset;
    const {columnMode} = this.config;
    const columnIndex = this.config.columns.geojson.fieldIdx;

    this.geoArrowMode = fieldIsGeoArrow(
      geoFieldAccessor(this.config.columns)(dataset.dataContainer)
    );
    const geoColumn =
      this.geoArrowMode && dataContainer instanceof ArrowDataContainer
        ? geoColumnAccessor(this.config.columns)(dataContainer)
        : null;
    const sameSource =
      this.dataContainer === dataContainer &&
      this._geometryColumnIndex === columnIndex &&
      this._geometryColumnMode === columnMode;
    const sourceChanged = !sameSource || this._geometryDataRevision !== dataRevision;
    // A revision also advances during progressive Arrow loads. Retain parsed
    // chunks only when the new column actually appends to the same chunks.
    const appendedArrowChunk =
      sameSource &&
      this._geometryArrowChunks.length > 0 &&
      geoColumn?.data.length === this._geometryArrowChunks.length + 1 &&
      this._geometryArrowChunks.every((chunk, i) => chunk === geoColumn.data[i]);
    if (sourceChanged) {
      if (!appendedArrowChunk) {
        this.dataToFeature = [];
        this.centroids = [];
      }
      this._hoverOverlayIndex = null;
      this._hoverOverlayData = null;
    }
    this.dataContainer = dataContainer;
    this._geometryDataRevision = dataRevision;
    this._geometryColumnIndex = columnIndex;
    this._geometryColumnMode = columnMode;
    this._geometryArrowChunks = geoColumn?.data.slice() || [];

    if (this.geoArrowMode && dataContainer instanceof ArrowDataContainer) {
      const geoField = geoFieldAccessor(this.config.columns)(dataContainer);

      // update the latest batch/chunk of geoarrow data when loading data incrementally
      const processedRows = this.centroids.length;
      const numRows = dataContainer.numRows();
      const numChunks = dataContainer.numChunks();
      // WKB (and other whole-column collections) keep dataToFeature.length at 1
      // even when numChunks() is large. Row count is the progress signal then;
      // comparing length to numChunks would re-parse WKB on every meta update.
      const processedWholeColumn =
        this.dataToFeature.length > 0 && processedRows > 0 && processedRows >= numRows;
      // Progressive loads keep one dataToFeature entry per chunk, then compact
      // the finished table to one chunk. Row count already matches, so without
      // this check we would skip the rebuild and keep excess Deck layers.
      const compactedAfterProgressiveLoad = this.dataToFeature.length > numChunks;
      const needsUpdate =
        this.dataToFeature.length === 0 ||
        (!processedWholeColumn && this.dataToFeature.length < numChunks) ||
        (processedRows > 0 && processedRows < numRows) ||
        compactedAfterProgressiveLoad;

      if (geoColumn && geoField && needsUpdate) {
        // Incremental only when a new chunk appeared. Compacted tables stay at 1
        // chunk while row count grows, so those updates reprocess the whole table.
        const isIncrementalLoad =
          this.dataToFeature.length > 0 &&
          !processedWholeColumn &&
          numChunks - this.dataToFeature.length === 1 &&
          processedRows > 0 &&
          processedRows < numRows;
        // TODO: add support for COLUMN_MODE_TABLE in getGeojsonLayerMetaFromArrow
        const {dataToFeature, bounds, fixedRadius, featureTypes, centroids} =
          getGeojsonLayerMetaFromArrow({
            dataContainer,
            geoColumn,
            geoField,
            columnIndex: this.config.columns.geojson.fieldIdx,
            ...(isIncrementalLoad ? {chunkIndex: this.dataToFeature.length} : null)
          });
        if (isIncrementalLoad) {
          if (centroids) this.centroids = this.centroids.concat(centroids);
          this.dataToFeature = [...this.dataToFeature, ...dataToFeature];
        } else {
          this.centroids = centroids || [];
          this.dataToFeature = dataToFeature;
        }
        const previousBounds = isIncrementalLoad ? this.meta.bounds : null;
        this.updateMeta({
          bounds:
            previousBounds && bounds
              ? [
                  Math.min(previousBounds[0], bounds[0]),
                  Math.min(previousBounds[1], bounds[1]),
                  Math.max(previousBounds[2], bounds[2]),
                  Math.max(previousBounds[3], bounds[3])
                ]
              : bounds || previousBounds,
          fixedRadius,
          featureTypes: isIncrementalLoad
            ? {
                point: Boolean(this.meta.featureTypes?.point || featureTypes?.point),
                line: Boolean(this.meta.featureTypes?.line || featureTypes?.line),
                polygon: Boolean(this.meta.featureTypes?.polygon || featureTypes?.polygon)
              }
            : featureTypes
        });
      }
    } else if (this.dataToFeature.length === 0 || this.config.columnMode === COLUMN_MODE_TABLE) {
      const getFeature = this.getPositionAccessor(dataContainer);

      const {dataToFeature, bounds, fixedRadius, featureTypes, centroids} = getGeojsonLayerMeta({
        dataContainer,
        getFeature,
        config: this.config
      });
      if (centroids) this.centroids = centroids;
      this.dataToFeature = dataToFeature;
      this.updateMeta({bounds, fixedRadius, featureTypes});
    }
  }

  setInitialLayerConfig(dataset: KeplerTable) {
    const {dataContainer, metadata} = dataset;
    if (!dataContainer.numRows()) {
      return this;
    }

    // defefaultLayerProps will automatically find geojson column
    // if not found, we try to set it to id / lat /lng /ts
    if (!this.config.columns.geojson.value) {
      // find columns from lat, lng, id, and ts
      const columnConfig = detectTableColumns(dataset, this.config.columns, 'sortBy');
      if (columnConfig) {
        this.updateLayerConfig({
          ...columnConfig,
          columnMode: COLUMN_MODE_TABLE
        });
      } else {
        return this;
      }
    }

    this.updateLayerMeta(dataset);
    applyDefaultGeojsonColorField(this, dataset);

    const {featureTypes} = this.meta;
    // default settings is stroke: true, filled: false
    if (featureTypes && featureTypes.polygon) {
      return this.updateLayerVisConfig({
        filled: true,
        stroked:
          !(metadata?.format === 'arrow' && getApplicationConfig().useArrowProgressiveLoading) &&
          dataContainer.numRows() < DEFAULT_POLYGON_STROKE_LIMIT &&
          getPolygonPositionCount(this.dataToFeature, DEFAULT_POLYGON_STROKE_POSITION_LIMIT) <
            DEFAULT_POLYGON_STROKE_POSITION_LIMIT,
        strokeColor: colorMaker.next().value
      });
    } else if (featureTypes && featureTypes.point) {
      // set fill to true if detect point
      return this.updateLayerVisConfig({filled: true, stroked: false});
    } else if (featureTypes && featureTypes.line) {
      // for line features, set strokeColor so the color picker reflects the actual rendered color
      return this.updateLayerVisConfig({
        stroked: true,
        filled: false,
        strokeColor: colorMaker.next().value
      });
    }

    return this;
  }

  isLayerHovered(objectInfo: ObjectInfo): boolean {
    return this.geoArrowMode
      ? isLayerHoveredFromArrow(objectInfo, this.id)
      : super.isLayerHovered(objectInfo);
  }

  hasHoveredObject(objectInfo: ObjectInfo): Feature | null {
    return this.geoArrowMode
      ? getHoveredObjectFromArrow(
          objectInfo,
          this.dataContainer,
          this.id,
          geoColumnAccessor(this.config.columns),
          geoFieldAccessor(this.config.columns)
        )
      : super.hasHoveredObject(objectInfo);
  }

  /**
   * Memoized hover overlay features. Rebuilding `data: [hoveredObject]` on every
   * pan/zoom frame makes deck.gl re-convert (and tessellate) huge polygons.
   */
  _getHoverOverlayData(objectInfo: ObjectInfo | null | undefined): Feature[] | null {
    if (!objectInfo || !this.isLayerHovered(objectInfo)) {
      this._hoverOverlayIndex = null;
      this._hoverOverlayData = null;
      return null;
    }

    const {index} = objectInfo;
    if (Number.isFinite(index) && this._hoverOverlayData && this._hoverOverlayIndex === index) {
      return this._hoverOverlayData;
    }

    // Redux may retain a pick from before a refresh. Resolve its row against
    // the current geometry instead of caching the old feature again.
    const hoveredObject =
      !this.geoArrowMode && this.config.columnMode === COLUMN_MODE_GEOJSON && this.dataContainer
        ? this.dataToFeature[objectInfo.object?.properties?.index ?? index]
        : this.hasHoveredObject(objectInfo);
    if (!hoveredObject) {
      this._hoverOverlayIndex = null;
      this._hoverOverlayData = null;
      return null;
    }

    this._hoverOverlayIndex = index;
    this._hoverOverlayData = [featureToHoverOutline(hoveredObject as Feature)];
    return this._hoverOverlayData;
  }

  isElevationOffsetActive(): boolean {
    return Boolean(this.config.elevationOffsetField || this.config.visConfig.elevationOffset > 0);
  }

  isExtruded(): boolean {
    // Height and elevation offset raise the polygon fill. With the fill off, polygons stay flat
    // so their outlines can be drawn, unless height draws a wireframe-only extrusion.
    const {enable3d, filled, wireframe} = this.config.visConfig;
    return Boolean(
      (enable3d && (filled || wireframe)) || (filled && this.isElevationOffsetActive())
    );
  }

  getDefaultDeckLayerProps(opts: Parameters<Layer['getDefaultDeckLayerProps']>[0]) {
    const props = super.getDefaultDeckLayerProps(opts);
    if (!this.isElevationOffsetActive()) {
      return props;
    }
    return {
      ...props,
      parameters: {
        ...props.parameters,
        depthMask: true
      }
    };
  }

  getVisualChannelUpdateTriggers(opts?: {ageStyleTriggers?: Record<string, unknown>}) {
    const triggers = super.getVisualChannelUpdateTriggers(opts);
    if (triggers.getElevation) {
      triggers.getElevation = {
        ...triggers.getElevation,
        enable3d: this.config.visConfig.enable3d
      };
    }
    return triggers;
  }

  getElevationZoomFactor(mapState: LayerZoomState) {
    return this.config.visConfig.fixedHeight
      ? 1
      : Math.pow(2, Math.max(8 - getVisualZoom(mapState) + (mapState.zoomOffset ?? 0), 0));
  }

  renderLayer(opts) {
    opts = this.getAgeStyledLayerProps(opts);
    const {data: dataProps, gpuFilter, objectHovered, mapState, interactionConfig} = opts;

    const {fixedRadius, featureTypes} = this.meta;
    const useFixedRadius = !this.config.radiusField && Boolean(fixedRadius);
    const {radiusScale, radiusUnits} = getSymbolRadiusProps(
      this.getRadiusScaleByZoom(mapState, useFixedRadius),
      useFixedRadius,
      mapState,
      this.config.visConfig.sizeUnits
    );
    // Stroke widths are in meters, so keep compensating beyond the point-radius cutoff.
    const strokeZoomFactor = 2 ** (14 - getVisualZoom(mapState) + (mapState.zoomOffset ?? 0));
    const eleZoomFactor = this.getElevationZoomFactor(mapState);

    const {visConfig} = this.config;
    const offsetActive = this.isElevationOffsetActive();
    const extruded = this.isExtruded();

    const layerProps = {
      lineWidthScale: visConfig.thickness * strokeZoomFactor * 8,
      elevationScale: visConfig.elevationScale * eleZoomFactor,
      pointRadiusScale: radiusScale,
      pointRadiusUnits: radiusUnits,
      lineMiterLimit: 4
    };

    // Only the circle stroke follows the default symbol sizing, whatever units `sizeUnits` gives
    // the radius. Paths keep their width in meters.
    const pointSublayerProps =
      !useFixedRadius && usesMercatorSymbolSizing(mapState)
        ? {
            'points-circle': {
              lineWidthUnits: 'common' as const,
              lineWidthScale: layerProps.lineWidthScale * equatorialUnitsPerMeter
            }
          }
        : {};

    const updateTriggers = {
      ...this.getVisualChannelUpdateTriggers(opts),
      getFilterValue: gpuFilter.filterValueUpdateTriggers,
      getFiltered: this.filteredIndexTrigger
    } as UpdateTriggers;

    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const opaOverwrite = {
      opacity: visConfig.strokeOpacity
    };

    const hoverPickable =
      (interactionConfig.tooltip.enabled && visConfig.allowHover) ||
      Boolean(opts.experimentalContext?.isAnnotationMode && extruded);
    const pickable = hoverPickable || Boolean(opts.experimentalContext?.pick3DSurfaces && extruded);
    const hoverOverlayData = extruded ? null : this._getHoverOverlayData(objectHovered);

    const {data, ...props} = dataProps;
    // Keep labels clear of point features. Lines and polygons are labeled at their centroid.
    const getLabelRadius = (d: {index: number}) => {
      const feature = this.dataToFeature[d.index] as Feature | null | undefined;
      const type = feature?.geometry?.type;
      if (type !== 'Point' && type !== 'MultiPoint') return 0;
      const {getPointRadius} = props;
      return typeof getPointRadius === 'function' ? getPointRadius(feature) : getPointRadius;
    };
    // GeoJSON stores `bottom` for labels above the feature (see the text label panel).
    const getVerticalOffset = getTextOffsetByRadius(
      radiusScale,
      getLabelRadius,
      mapState,
      undefined,
      radiusUnits,
      'bottom'
    );
    // Only top and bottom labels move off the feature. Left and right labels stay anchored
    // at the centroid, as before.
    const getLabelOffset = textLabel => {
      if (textLabel.alignment === 'center') return [0, 0];
      // getLabelRadius is per feature, so the offset is too.
      const getOffset = getVerticalOffset(textLabel) as (d: {index: number}) => number[];
      return (d: {index: number}) => [0, getOffset(d)[1]];
    };

    const sharedProps = {
      getFilterValue: dataProps.getFilterValue,
      extensions: [...defaultLayerProps.extensions, new FilterArrowExtension()],
      filterRange: defaultLayerProps.filterRange,
      visible: defaultLayerProps.visible
    };

    const dashedLines = this.usesDashedLines();
    // Image export renders at a higher zoom (zoomOffset): scale pixel sizes to match.
    const fillPatternMapping = this.getFillPatternMapping(2 ** (mapState.zoomOffset ?? 0));
    const fillPattern: KeplerFillPatternProps | null = fillPatternMapping
      ? {
          mapping: fillPatternMapping,
          background: Boolean(visConfig.fillPatternBackground),
          type: this.usesFillPatternField() ? null : getValidFillPatternType(visConfig.fillPattern)
        }
      : null;
    const dashPattern = (['dashLength', 'gapLength'] as const).map(property => {
      const value = visConfig[property];
      return Number.isFinite(value) && value > 0
        ? value
        : this.visConfigSettings[property].defaultValue;
    });
    // arrow table can have multiple chunks, a deck.gl layer is created for each chunk
    const deckLayerData = this.geoArrowMode ? data : [data];
    const deckLayers = deckLayerData.map((d, i) => {
      const extensions = [...defaultLayerProps.extensions, new FilterArrowExtension()];
      const linestringProps = dashedLines
        ? {
            ...opaOverwrite,
            extensions: [...extensions, geoJsonDashExtension],
            getDashArray: dashPattern
          }
        : opaOverwrite;
      const GeoJsonLayerClass = dashedLines || fillPattern ? StyledGeoJsonLayer : GlobeGeoJsonLayer;
      const styleProps: StyledGeoJsonLayerProps =
        GeoJsonLayerClass === StyledGeoJsonLayer
          ? {_keplerDashedLines: dashedLines, _keplerFillPattern: fillPattern}
          : {};
      return new GeoJsonLayerClass({
        ...defaultLayerProps,
        ...layerProps,
        ...props,
        data: d,
        id: deckLayerData.length > 1 ? `${this.id}-${i}` : this.id,
        pickable,
        highlightColor: HIGHLIGH_COLOR_3D,
        autoHighlight: extruded && hoverPickable,
        stroked: visConfig.stroked && !(offsetActive && visConfig.filled),
        filled: visConfig.filled,
        extruded,
        wireframe: visConfig.wireframe,
        wrapLongitude: false,
        lineMiterLimit: 2,
        capRounded: true,
        jointRounded: true,
        getElevation: offsetActive && !visConfig.enable3d ? 0 : props.getElevation,
        updateTriggers,
        extensions,
        ...styleProps,
        _subLayerProps: {
          ...pointSublayerProps,
          'polygons-fill': {
            type: OffsetSolidPolygonLayer,
            getElevationOffset: wrapElevationOffsetAccessor(props.getElevationOffset),
            getElevation: offsetActive && !visConfig.enable3d ? 0 : props.getElevation,
            // Arrow polygons keep the winding order of the file, so culling could hide their front.
            ...(visConfig.enable3d && !this.geoArrowMode
              ? {parameters: this.getExtrudedParameters(defaultLayerProps.parameters, dataProps)}
              : {}),
            updateTriggers: {
              // Let GeoJsonLayer forward the final fill and stroke color triggers.
              getElevationOffset: updateTriggers.getElevationOffset,
              getElevation: updateTriggers.getElevation
            }
          },
          ...(featureTypes?.polygon ? {'polygons-stroke': opaOverwrite} : {}),
          ...(featureTypes?.line ? {linestrings: linestringProps} : {}),
          ...(featureTypes?.point
            ? {
                points: {
                  lineOpacity: visConfig.strokeOpacity
                }
              }
            : {})
        }
      });
    });

    return [
      ...deckLayers,
      // hover layer
      ...(hoverOverlayData
        ? [
            new DeckGLGeoJsonLayer({
              ...this.getDefaultHoverLayerProps(),
              ...layerProps,
              _subLayerProps: pointSublayerProps,
              visible: defaultLayerProps.visible,
              wrapLongitude: false,
              data: hoverOverlayData,
              getLineWidth: props.getLineWidth,
              getPointRadius: props.getPointRadius,
              getElevation: props.getElevation,
              getLineColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
              getFillColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
              // always draw outline
              stroked: true,
              filled: false
            } as unknown as GeoJsonLayerProps)
          ]
        : []),
      // text label layer
      ...(dataProps.textLabelData.length > 0
        ? this.renderTextLabelLayer(
            {
              getPosition: d =>
                getTextLabelPosition(
                  dataProps.getPosition(d),
                  {properties: {index: d.index}},
                  props.getElevationOffset
                ),
              sharedProps,
              getPixelOffset: getLabelOffset,
              updateTriggers: {
                ...updateTriggers,
                getPosition: updateTriggers.getElevationOffset
              },
              getFiltered: dataProps.textLabelFiltered
            },
            {
              ...opts,
              data: {
                ...dataProps,
                data: dataProps.textLabelData,
                getFilterValue: dataProps.textLabelFilterValue
              }
            }
          )
        : [])
    ];
  }
}
