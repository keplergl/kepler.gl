// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {COORDINATE_SYSTEM, Layer as DeckLayer} from '@deck.gl/core';
import type {Feature as GeoJsonFeature} from 'geojson';
import {GeoArrowTextLayer} from '@kepler.gl/deckgl-arrow-layers';
import {EnhancedMultiIconLayer, EnhancedTextBackgroundLayer} from '@kepler.gl/deckgl-layers';
import {CollisionFilterExtension, DataFilterExtension} from '@deck.gl/extensions';
import {TextLayer} from '@deck.gl/layers';
import CollisionTextLayer from './collision-text-layer';
import {
  installCollisionFilterEffectAlignment,
  snapCollisionModuleFade
} from './collision-filter-effect';
import {console as Console} from 'global/window';
import keymirror from 'keymirror';
import React from 'react';
import * as arrow from 'apache-arrow';
import DefaultLayerIcon from './default-layer-icon';
import {
  AGE_STYLE_LAYER_TYPES,
  AgeStyleAccessorCache,
  getLayerDataTime,
  isLayerAgeStyle
} from './layer-age-style';
import {applyLegendDimming} from './layer-legend-highlight';
import {getPatternMap} from './layer-pattern-utils';
import {diffUpdateTriggers} from './layer-update';
import {
  createTextLabelRowSelector,
  getTextLabelFieldTrigger,
  getMultilinePointOffset,
  textLabelDeckLayerId
} from './layer-text-label';
import {getVisualZoom, LayerZoomState} from './layer-zoom';
import {hasExplicitSizeUnits, usesMercatorSymbolSizing} from './symbol-radius';
import {getEndpointBrushingTarget} from './brushing';
import {getSatisfiedColumnMode, FindDefaultLayerPropsReturnValue} from './layer-utils';

import {
  CHANNEL_SCALES,
  CHANNEL_SCALE_SUPPORTED_FIELDS,
  CULL_MODE,
  DEFAULT_COLOR_UI,
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_LAYER_LABEL,
  DEFAULT_TEXT_LABEL,
  DataVizColors,
  ALL_FIELD_TYPES,
  FIELD_OPTS,
  LAYER_VIS_CONFIGS,
  MAX_GPU_FILTERS,
  NO_VALUE_COLOR,
  PROJECTED_PIXEL_SIZE_MULTIPLIER,
  SCALE_FUNC,
  SCALE_TYPES,
  TEXT_OUTLINE_MULTIPLIER,
  UNKNOWN_COLOR_KEY
} from '@kepler.gl/constants';
import {
  DataContainerInterface,
  DataRow,
  DomainQuantiles,
  getApplicationConfig,
  getLatLngBounds,
  getSampleContainerData,
  hasColorMap,
  hexToRgb,
  isPlainObject,
  normalizeLayerPropertyTransitions,
  DEFAULT_LAYER_ANIMATABLE_PROPS,
  isDomainStops,
  updateColorRangeByMatchingPalette,
  isArrowTable
} from '@kepler.gl/utils';
import {generateHashId, toArray, notNullorUndefined} from '@kepler.gl/common-utils';
import {
  Datasets,
  GpuFilter,
  KeplerTable,
  LayerDomainRequest,
  copyTableAndUpdate
} from '@kepler.gl/table';
import {
  AggregatedBin,
  ColorRange,
  PatternRange,
  ColorUI,
  Field,
  Filter,
  GetVisChannelScaleReturnType,
  LayerVisConfigSettings,
  LayerVisConfigTypes,
  MapState,
  AnimationConfig,
  KeplerLayer,
  LayerBaseConfig,
  LayerAnimatableProp,
  LayerColumns,
  LayerColumn,
  ColumnPairs,
  ColumnLabels,
  SupportedColumnMode,
  FieldPair,
  NestedPartial,
  RGBColor,
  VisualChannel,
  VisualChannels,
  VisualChannelDomain,
  VisualChannelField,
  VisualChannelScale
} from '@kepler.gl/types';
import {
  getScaleFunction,
  initializeLayerColorMap,
  getCategoricalColorScale,
  updateCustomColorRangeByColorUI
} from '@kepler.gl/utils';
import memoize from 'es-toolkit/compat/memoize';
import {
  initializeCustomPalette,
  isDomainQuantile,
  getDomainStepsbyZoom,
  getThresholdsFromQuantiles
} from '@kepler.gl/utils';

export type {
  AggregatedBin,
  LayerBaseConfig,
  VisualChannel,
  VisualChannels,
  VisualChannelDomain,
  VisualChannelField,
  VisualChannelScale
};

export type LayerBaseConfigPartial = {dataId: LayerBaseConfig['dataId']} & Partial<LayerBaseConfig>;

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

export type VisualChannelDescription = {
  label: string;
  measure: string | undefined;
};

type ColumnValidator = (column: LayerColumn, columns: LayerColumns, allFields: Field[]) => boolean;

export type UpdateTriggers = {
  [key: string]: UpdateTrigger;
};
export type UpdateTrigger = {
  [key: string]: any;
};
export type LayerBounds = [number, number, number, number];

/**
 * Approx. number of points to sample in a large data set
 */
export const LAYER_ID_LENGTH = 6;

const MAX_SAMPLE_SIZE = 5000;
const defaultDomain: [number, number] = [0, 1];

type PolygonDomainUpdate = LayerDomainRequest & {
  apply: (domain: VisualChannelDomain) => void;
};
const dataFilterExtension = new DataFilterExtension({
  filterSize: MAX_GPU_FILTERS,
  countItems: getApplicationConfig().useOnFilteredItemsChange ?? false
});

/**
 * CollisionFilterExtension registers CollisionFilterEffect only in
 * initializeState. Toggling the extension onto an already-matched TextLayer
 * skips that hook, so luma.gl never gets collision_texture and aborts the
 * draw (all labels vanish). Re-run initializeState from updateState when the
 * collision attribute is missing.
 */
class KeplerCollisionFilterExtension extends CollisionFilterExtension {
  static extensionName = 'CollisionFilterExtension';

  getShaders(this: any) {
    const base = CollisionFilterExtension.prototype.getShaders.call(this) || {};
    return snapCollisionModuleFade(base);
  }

  initializeState(this: any, context: any, extension: this) {
    // Align CollisionFilterEffect to the live drawing buffer before deck.gl
    // registers it. Video export scales the GL canvas above CSS size; without
    // this the collision map only covers the top-left of the frame.
    installCollisionFilterEffectAlignment(this.context?.deck || context?.deck);
    CollisionFilterExtension.prototype.initializeState.call(this, context, extension);
  }

  updateState(this: any, _params: unknown, extension: this) {
    const attributeManager = this.getAttributeManager();
    if (attributeManager && !attributeManager.attributes.collisionPriorities) {
      KeplerCollisionFilterExtension.prototype.initializeState.call(this, this.context, extension);
    }
  }
}

const collisionFilterExtension = new KeplerCollisionFilterExtension();

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const defaultDataAccessor = dc => d => d;
const identity = d => d;

const negativeHeights = new WeakMap<object, {data: unknown; found: boolean}>();

/** Layers create new accessors with new data, so this reads the heights once, not on every frame. */
function hasNegativeHeight(data: unknown, getElevation: unknown): boolean {
  if (typeof getElevation !== 'function') return Number(getElevation) < 0;
  const cached = negativeHeights.get(getElevation);
  if (cached && cached.data === data) return cached.found;
  const found = Array.isArray(data) && data.some(d => getElevation(d) < 0);
  negativeHeights.set(getElevation, {data, found});
  return found;
}

// Can't use fiedValueAccesor because need the raw data to render tooltip
// SHAN: Revisit here
export const defaultGetFieldValue = (field, d) => field.valueAccessor(d);

export const OVERLAY_TYPE_CONST = keymirror({
  deckgl: null,
  mapboxgl: null
});

export const layerColors = Object.values(DataVizColors).map(hexToRgb);
function* generateColor(): Generator<RGBColor> {
  let index = 0;
  while (index < layerColors.length + 1) {
    if (index === layerColors.length) {
      index = 0;
    }
    yield layerColors[index++];
  }
}

export type LayerInfoModal = {
  id: string;
  template: React.ComponentType;
  modalProps: {
    title: string;
  };
};

export const colorMaker = generateColor();

export type BaseLayerConstructorProps = {
  id?: string;
} & LayerBaseConfigPartial;

class Layer implements KeplerLayer {
  id: string;
  meta: Record<string, any>;
  visConfigSettings: {
    [key: string]: LayerVisConfigTypes;
  };
  config: LayerBaseConfig & Partial<LayerColorConfig & LayerSizeConfig>;
  // TODO: define _oldDataUpdateTriggers
  _oldDataUpdateTriggers: any;

  private ageStyleCache?: AgeStyleAccessorCache;
  private visualChannelRowAccessor: (datum: any) => any = datum => datum;
  private selectTextLabelRows = createTextLabelRowSelector();

  get supportsLegendHighlight(): boolean {
    // Both styles require source rows and per-feature color accessors.
    return AGE_STYLE_LAYER_TYPES.includes(this.type || '');
  }

  get supportsAgeStyle(): boolean {
    return AGE_STYLE_LAYER_TYPES.includes(this.type || '');
  }

  isValid: boolean;
  errorMessage: string | null;
  filteredItemCount: {
    [deckLayerId: string]: number;
  };

  constructor(props: BaseLayerConstructorProps) {
    this.id = props.id || generateHashId(LAYER_ID_LENGTH);
    // meta
    this.meta = {};

    // visConfigSettings
    this.visConfigSettings = {};

    this.config = this.getDefaultLayerConfig(props);

    // set columnMode from supported columns
    if (!this.config.columnMode) {
      const {supportedColumnModes} = this;
      if (supportedColumnModes?.length) {
        this.config.columnMode = supportedColumnModes[0]?.key;
      }
    }
    // then set column, columnMode should already been set
    this.config.columns = this.getLayerColumns(props.columns);

    // false indicates that the layer caused an error, and was disabled
    this.isValid = true;
    this.errorMessage = null;
    // item count
    this.filteredItemCount = {};
  }

  get layerIcon(): React.ElementType {
    return DefaultLayerIcon;
  }

  get overlayType(): keyof typeof OVERLAY_TYPE_CONST {
    return OVERLAY_TYPE_CONST.deckgl;
  }

  get type(): string | null {
    return null;
  }

  get name(): string | null {
    return this.type;
  }

  /** Numeric frame properties. A threshold field counts rows at or above the value. */
  getPresentationMetrics?(): readonly {
    id: string;
    label: string;
    property: string;
    unit?: string;
    thresholdField?: string;
  }[];

  get animatableProps(): readonly LayerAnimatableProp[] {
    return DEFAULT_LAYER_ANIMATABLE_PROPS;
  }

  get isAggregated() {
    return false;
  }

  get requiredLayerColumns(): string[] {
    const {supportedColumnModes} = this;
    if (supportedColumnModes) {
      return supportedColumnModes.reduce<string[]>(
        (acc, obj) => (obj.requiredColumns ? acc.concat(obj.requiredColumns) : acc),
        []
      );
    }
    return [];
  }

  get optionalColumns(): string[] {
    const {supportedColumnModes} = this;
    if (supportedColumnModes) {
      return supportedColumnModes.reduce<string[]>((acc, obj) => {
        const fromOptional = obj.optionalColumns || [];
        const fromGroups = (obj.columnGroups || []).reduce<string[]>(
          (groupAcc, group) => groupAcc.concat(group.columns || []),
          []
        );
        return acc.concat(fromOptional, fromGroups);
      }, []);
    }
    return [];
  }

  get noneLayerDataAffectingProps() {
    return ['label', 'opacity', 'thickness', 'isVisible', 'hidden', 'tooltipFields'];
  }

  get visualChannels(): VisualChannels {
    return {
      color: {
        property: 'color',
        field: 'colorField',
        scale: 'colorScale',
        domain: 'colorDomain',
        range: 'colorRange',
        key: 'color',
        channelScaleType: CHANNEL_SCALES.color,
        nullValue: NO_VALUE_COLOR,
        defaultValue: config => config.color
      },
      size: {
        property: 'size',
        field: 'sizeField',
        scale: 'sizeScale',
        domain: 'sizeDomain',
        range: 'sizeRange',
        key: 'size',
        channelScaleType: CHANNEL_SCALES.size,
        nullValue: 0,
        defaultValue: 1
      }
    };
  }

  get columnValidators(): {[key: string]: ColumnValidator} {
    return {};
  }
  /*
   * Column pairs maps layer column to a specific field pairs,
   * By default, it is set to null
   */
  get columnPairs(): ColumnPairs | null {
    return null;
  }

  /**
   * Column labels if its different than column key
   */
  get columnLabels(): ColumnLabels | null {
    return null;
  }

  /*
   * Default point column pairs, can be used for point based layers: point, icon etc.
   */
  get defaultPointColumnPairs(): ColumnPairs {
    return {
      lat: {pair: ['lng', 'altitude'], fieldPairKey: 'lat'},
      lng: {pair: ['lat', 'altitude'], fieldPairKey: 'lng'},
      altitude: {pair: ['lng', 'lat'], fieldPairKey: 'altitude'}
    };
  }

  /*
   * Default link column pairs, can be used for link based layers: arc, line etc
   */
  get defaultLinkColumnPairs(): ColumnPairs {
    return {
      lat: {pair: ['lng', 'alt'], fieldPairKey: 'lat'},
      lng: {pair: ['lat', 'alt'], fieldPairKey: 'lng'},
      alt: {pair: ['lng', 'lat'], fieldPairKey: 'altitude'},

      lat0: {pair: 'lng0', fieldPairKey: 'lat'},
      lng0: {pair: 'lat0', fieldPairKey: 'lng'},
      alt0: {pair: ['lng0', 'lat0'], fieldPairKey: 'altitude'},

      lat1: {pair: 'lng1', fieldPairKey: 'lat'},
      lng1: {pair: 'lat1', fieldPairKey: 'lng'},
      alt1: {pair: ['lng1', 'lat1'], fieldPairKey: 'altitude'}
    };
  }

  /**
   * Return a React component for to render layer instructions in a modal
   * @returns {object} - an object
   * @example
   *  return {
   *    id: 'iconInfo',
   *    template: IconInfoModal,
   *    modalProps: {
   *      title: 'How to draw icons'
   *   };
   * }
   */
  get layerInfoModal(): LayerInfoModal | Record<string, LayerInfoModal> | null {
    return null;
  }

  /**
   * Returns which column modes this layer supports
   */
  get supportedColumnModes(): SupportedColumnMode[] | null {
    return null;
  }

  get supportedDatasetTypes(): string[] | null {
    return null;
  }

  /*
   * Given a dataset, automatically find props to create layer based on it
   * and return the props and previous found layers.
   * By default, no layers will be found
   */
  static findDefaultLayerProps(
    dataset: KeplerTable,
    foundLayers?: any[]
  ): FindDefaultLayerPropsReturnValue {
    return {props: [], foundLayers};
  }

  /**
   * Given a array of preset required column names
   * found field that has the same name to set as layer column
   *
   * @param {object} defaultFields
   * @param {object[]} allFields
   * @returns {object[] | null} all possible required layer column pairs
   */
  static findDefaultColumnField(defaultFields, allFields) {
    // find all matched fields for each required col
    const requiredColumns = Object.keys(defaultFields).reduce((prev, key) => {
      const requiredFields = allFields.filter(
        f => f.name === defaultFields[key] || defaultFields[key].includes(f.name)
      );

      prev[key] = requiredFields.length
        ? requiredFields.map(f => ({
            value: f.name,
            fieldIdx: f.fieldIdx
          }))
        : null;
      return prev;
    }, {});

    if (!Object.values(requiredColumns).every(Boolean)) {
      // if any field missing, return null
      return null;
    }

    return this.getAllPossibleColumnPairs(requiredColumns);
  }

  static getAllPossibleColumnPairs(requiredColumns) {
    // for multiple matched field for one required column, return multiple
    // combinations, e. g. if column a has 2 matched, column b has 3 matched
    // 6 possible column pairs will be returned
    const allKeys = Object.keys(requiredColumns);
    const pointers = allKeys.map((k, i) => (i === allKeys.length - 1 ? -1 : 0));
    const countPerKey = allKeys.map(k => requiredColumns[k].length);
    // TODO: Better typings
    const pairs: any[] = [];

    /* eslint-disable no-loop-func */
    while (incrementPointers(pointers, countPerKey, pointers.length - 1)) {
      const newPair = pointers.reduce((prev, cuur, i) => {
        prev[allKeys[i]] = requiredColumns[allKeys[i]][cuur];
        return prev;
      }, {});

      pairs.push(newPair);
    }
    /* eslint-enable no-loop-func */

    // recursively increment pointers
    function incrementPointers(pts, counts, index) {
      if (index === 0 && pts[0] === counts[0] - 1) {
        // nothing to increment
        return false;
      }

      if (pts[index] + 1 < counts[index]) {
        pts[index] = pts[index] + 1;
        return true;
      }

      pts[index] = 0;
      return incrementPointers(pts, counts, index - 1);
    }

    return pairs;
  }

  static hexToRgb(c) {
    return hexToRgb(c);
  }

  getDefaultLayerConfig(
    props: LayerBaseConfigPartial
  ): LayerBaseConfig & Partial<LayerColorConfig & LayerSizeConfig> {
    const propertyTransitions = normalizeLayerPropertyTransitions(props.propertyTransitions);
    return {
      dataId: props.dataId,
      label: props.label || DEFAULT_LAYER_LABEL,
      color: props.color || colorMaker.next().value,
      // set columns later
      columns: {},
      isVisible: props.isVisible ?? true,
      isConfigActive: props.isConfigActive ?? false,
      highlightColor: props.highlightColor || DEFAULT_HIGHLIGHT_COLOR,
      hidden: props.hidden ?? false,
      ...(propertyTransitions !== undefined ? {propertyTransitions} : {}),
      // Only persist an explicit choice so saved maps stay compatible until the user toggles it.
      ...(typeof props.isIncludedInLegend === 'boolean'
        ? {isIncludedInLegend: props.isIncludedInLegend}
        : {}),

      // TODO: refactor this into separate visual Channel config
      // color by field, domain is set by filters, field, scale type
      colorField: null,
      colorDomain: [0, 1],
      colorScale: SCALE_TYPES.quantile,

      // color by size, domain is set by filters, field, scale type
      sizeDomain: [0, 1],
      sizeScale: SCALE_TYPES.linear,
      sizeField: null,

      visConfig: {},

      textLabel: [DEFAULT_TEXT_LABEL],

      colorUI: {
        color: DEFAULT_COLOR_UI,
        colorRange: DEFAULT_COLOR_UI
      },
      animation: {enabled: false},
      ...(props.columnMode ? {columnMode: props.columnMode} : {})
    };
  }

  /**
   * Get the description of a visualChannel config
   * @param key
   * @returns
   */
  getVisualChannelDescription(key: string): VisualChannelDescription {
    // e.g. label: Color, measure: Vehicle Type
    const channel = this.visualChannels[key];
    if (!channel) return {label: '', measure: undefined};
    const rangeSettings = this.visConfigSettings[channel.range];
    const fieldSettings = this.config[channel.field];
    const label = rangeSettings?.label;
    return {
      label: typeof label === 'function' ? label(this.config) : label || '',
      measure: fieldSettings
        ? fieldSettings.displayName || fieldSettings.name
        : channel.defaultMeasure
    };
  }

  /**
   * Assign a field to layer column, return column config
   */
  assignColumn(key: string, field: {name: string; fieldIdx: number}): LayerColumns {
    // field value could be null for optional columns
    const update = field
      ? {
          value: field.name,
          fieldIdx: field.fieldIdx
        }
      : {value: null, fieldIdx: -1};

    return {
      ...this.config.columns,
      [key]: {
        ...this.config.columns?.[key],
        ...update
      }
    };
  }

  /**
   * Assign a field pair to column config, return column config
   */
  assignColumnPairs(key: string, fieldPairs: FieldPair): LayerColumns {
    if (!this.columnPairs || !this.columnPairs?.[key]) {
      // should not end in this state
      return this.config.columns;
    }
    // key = 'lat'
    const {pair, fieldPairKey} = this.columnPairs?.[key] || {};

    if (typeof fieldPairKey === 'string' && !fieldPairs[fieldPairKey]) {
      // do not allow `key: undefined` to creep into the `updatedColumn` object
      return this.config.columns;
    }

    // pair = ['lng', 'alt] | 'lng'
    const updatedColumn = {
      ...this.config.columns,
      // @ts-expect-error fieldPairKey can be string[] here?
      [key]: fieldPairs[fieldPairKey]
    };

    const partnerKeys = toArray(pair);
    for (const partnerKey of partnerKeys) {
      if (
        this.config.columns[partnerKey] &&
        this.columnPairs?.[partnerKey] &&
        // @ts-ignore
        fieldPairs[this.columnPairs?.[partnerKey].fieldPairKey]
      ) {
        // @ts-ignore
        updatedColumn[partnerKey] = fieldPairs[this.columnPairs?.[partnerKey].fieldPairKey];
      }
    }

    return updatedColumn;
  }

  /**
   * Calculate a radius zoom multiplier to render points, so they are visible in all zoom level
   * @param {object} mapState
   * @param {number} mapState.zoom - stored zoom; globe sizing uses visual zoom
   * @param {number | void} mapState.zoomOffset - zoomOffset when render in the plot container for export image
   * @returns {number}
   */
  getZoomFactor(mapState: LayerZoomState) {
    return Math.pow(2, Math.max(14 - getVisualZoom(mapState) + (mapState.zoomOffset ?? 0), 0));
  }

  /**
   * Calculate a elevation zoom multiplier to render points, so they are visible in all zoom level
   * @param {object} mapState
   * @param {number} mapState.zoom - stored zoom; globe sizing uses visual zoom
   * @param {number=} mapState.zoomOffset - zoomOffset when render in the plot container for export image
   * @returns {number}
   */
  getElevationZoomFactor(mapState: LayerZoomState): number {
    // enableElevationZoomFactor is used to support existing maps
    const {fixedHeight, enableElevationZoomFactor} = this.config.visConfig;
    return fixedHeight || enableElevationZoomFactor === false
      ? 1
      : Math.pow(2, Math.max(8 - getVisualZoom(mapState) + (mapState.zoomOffset ?? 0), 0));
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  formatLayerData(datasets: Datasets, oldLayerData?: unknown, animationConfig?: AnimationConfig) {
    return {};
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  renderLayer(...args: any[]): any[] {
    return [];
  }

  renderLayerWithLegend(opts) {
    return applyLegendDimming(
      this.renderLayer(opts),
      opts,
      this.visualChannelRowAccessor,
      this.type === 'geojson' ? undefined : opts.objectHovered?.object
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  getHoverData(
    object: any,
    dataContainer: DataContainerInterface,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    fields?: Field[],
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    animationConfig?: AnimationConfig,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    hoverInfo?: {index: number}
  ): any {
    if (!object) {
      return null;
    }

    // By default, each entry of layerData should have an index of a row in the original data container.
    // Each layer can implement its own getHoverData method
    return dataContainer.row(object.index);
  }

  /**
   * Row whose values can be edited from this layer's tooltip, or null when the
   * picked object stands for no row or for several.
   */
  getEditableRowIndex(hoverData: unknown): number | null {
    return !this.isAggregated &&
      hoverData instanceof DataRow &&
      Number.isInteger(hoverData._rowIndex)
      ? hoverData._rowIndex
      : null;
  }

  /** Return the picked feature for Select Geometry, or null when unsupported. */
  getSelectionFeature(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    object: any,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    deckLayer?: DeckLayer
  ): GeoJsonFeature | null {
    return null;
  }

  getFilteredItemCount(): number | null {
    // use first layer
    if (Object.keys(this.filteredItemCount).length) {
      const firstLayer = Object.keys(this.filteredItemCount)[0];
      return this.filteredItemCount[firstLayer];
    }
    return null;
  }
  /**
   * When change layer type, try to copy over layer configs as much as possible
   * @param configToCopy - config to copy over
   * @param visConfigSettings - visConfig settings of config to copy
   * @param datasets - current datasets.
   * @param defaultLayerProps - default layer creation configurations for current layer and datasets.
   */
  assignConfigToLayer(
    configToCopy: LayerBaseConfig & Partial<LayerColorConfig & LayerSizeConfig>,
    visConfigSettings: {[key: string]: LayerVisConfigTypes},
    datasets?: Datasets,
    defaultLayerProps?: FindDefaultLayerPropsReturnValue | null
  ) {
    // don't deep merge visualChannel field
    // don't deep merge color range, reversed: is not a key by default
    const shallowCopy = ['colorRange', 'strokeColorRange'].concat(
      Object.values(this.visualChannels).map(v => v.field)
    );

    // don't copy over domain and animation
    const notToCopy = ['animation'].concat(Object.values(this.visualChannels).map(v => v.domain));
    // if range is for the same property group copy it, otherwise, not to copy
    Object.values(this.visualChannels).forEach(v => {
      if (
        configToCopy.visConfig[v.range] &&
        this.visConfigSettings[v.range] &&
        visConfigSettings[v.range].group !== this.visConfigSettings[v.range].group
      ) {
        notToCopy.push(v.range);
      }
    });

    // don't copy over visualChannel range
    const currentConfig = this.config;
    const copied = this.copyLayerConfig(currentConfig, configToCopy, {
      shallowCopy,
      notToCopy
    });

    // update columNode based on new columns
    if (this.config.columnMode && this.supportedColumnModes) {
      const dataset = datasets?.[this.config.dataId];
      // Columns of unused modes stay in the config, so try the mode of the source config first.
      const sourceColumnMode = this.supportedColumnModes.filter(
        ({key}) => key === configToCopy.columnMode
      );
      // try to find a mode with all requied columns from the source config
      let satisfiedColumnMode = getSatisfiedColumnMode(
        [...sourceColumnMode, ...this.supportedColumnModes],
        copied.columns,
        dataset?.fields
      );

      // if no suitable column mode found or no such columMode exists for the layer
      // then try use one of the automatically detected layer configs
      if (!satisfiedColumnMode) {
        const options = [
          ...(defaultLayerProps?.props || []),
          ...(defaultLayerProps?.altProps || [])
        ];
        if (options.length) {
          // Use the first of the default configurations
          const defaultColumnConfig = options[0].columns;

          satisfiedColumnMode = getSatisfiedColumnMode(
            this.supportedColumnModes,
            defaultColumnConfig,
            dataset?.fields
          );

          if (satisfiedColumnMode) {
            copied.columns = {
              ...copied.columns,
              ...defaultColumnConfig
            };
          }
        }
      }

      copied.columnMode = satisfiedColumnMode?.key || copied.columnMode;
    }

    this.updateLayerConfig({
      ...copied,
      // Optional fields are absent from a new layer's default keys.
      propertyTransitions: configToCopy.propertyTransitions,
      tooltipFields: configToCopy.tooltipFields
    });
    // validate visualChannel field type and scale types
    Object.keys(this.visualChannels).forEach(channel => {
      this.validateVisualChannel(channel);
    });
  }

  /*
   * Recursively copy config over to an empty layer
   * when received saved config, or copy config over from a different layer type
   * make sure to only copy over value to existing keys
   * @param {object} currentConfig - existing config to be override
   * @param {object} configToCopy - new Config to copy over
   * @param {string[]} shallowCopy - array of properties to not to be deep copied
   * @param {string[]} notToCopy - array of properties not to copy
   * @returns {object} - copied config
   */
  copyLayerConfig(
    currentConfig,
    configToCopy,
    {shallowCopy = [], notToCopy = []}: {shallowCopy?: string[]; notToCopy?: string[]} = {}
  ) {
    const copied: {columnMode?: string; columns?: LayerColumns} = {};
    Object.keys(currentConfig).forEach(key => {
      if (
        isPlainObject(currentConfig[key]) &&
        isPlainObject(configToCopy[key]) &&
        // Object vis settings contain runtime keys absent from their defaults.
        this.visConfigSettings[key]?.type !== 'object' &&
        !shallowCopy.includes(key) &&
        !notToCopy.includes(key)
      ) {
        // recursively assign object value
        copied[key] = this.copyLayerConfig(currentConfig[key], configToCopy[key], {
          shallowCopy,
          notToCopy
        });
      } else if (notNullorUndefined(configToCopy[key]) && !notToCopy.includes(key)) {
        // copy
        copied[key] = configToCopy[key];
      } else {
        // keep existing
        copied[key] = currentConfig[key];
      }
    });

    // Keep the optional setting when restoring a map or changing layer type,
    // without registering an empty default in every layer's saved config.
    if (
      currentConfig === this.config.visConfig &&
      this.supportsAgeStyle &&
      isLayerAgeStyle(configToCopy.ageStyle)
    ) {
      copied['ageStyle'] = configToCopy.ageStyle;
    }
    return copied;
  }

  registerVisConfig(layerVisConfigs: {
    [key: string]: keyof LayerVisConfigSettings | LayerVisConfigTypes;
  }) {
    Object.keys(layerVisConfigs).forEach(item => {
      const configItem = layerVisConfigs[item];
      if (typeof configItem === 'string' && LAYER_VIS_CONFIGS[configItem]) {
        // if assigned one of default LAYER_CONFIGS
        this.config.visConfig[item] = LAYER_VIS_CONFIGS[configItem].defaultValue;
        this.visConfigSettings[item] = LAYER_VIS_CONFIGS[configItem];
      } else if (
        typeof configItem === 'object' &&
        ['type', 'defaultValue'].every(p => Object.prototype.hasOwnProperty.call(configItem, p))
      ) {
        // if provided customized visConfig, and has type && defaultValue
        // TODO: further check if customized visConfig is valid
        this.config.visConfig[item] = configItem.defaultValue;
        this.visConfigSettings[item] = configItem;
      }
    });
  }

  getLayerColumns(propsColumns = {}) {
    const columnValidators = this.columnValidators || {};
    // A column can be optional in one mode and required in another (e.g. Flow Field
    // altitude). Prefer the active mode's requiredColumns so optional does not win.
    const activeMode = this.config?.columnMode
      ? (this.supportedColumnModes || []).find(mode => mode.key === this.config.columnMode)
      : null;
    const activeRequired = new Set(activeMode?.requiredColumns || []);

    const required = this.requiredLayerColumns.reduce(
      (accu, key) => ({
        ...accu,
        [key]: columnValidators[key]
          ? {
              value: propsColumns[key]?.value ?? null,
              fieldIdx: propsColumns[key]?.fieldIdx ?? -1,
              validator: columnValidators[key]
            }
          : {value: propsColumns[key]?.value ?? null, fieldIdx: propsColumns[key]?.fieldIdx ?? -1}
      }),
      {}
    );
    const optional = this.optionalColumns.reduce((accu, key) => {
      if (activeRequired.has(key)) {
        return accu;
      }
      return {
        ...accu,
        [key]: {
          value: propsColumns[key]?.value ?? null,
          fieldIdx: propsColumns[key]?.fieldIdx ?? -1,
          optional: true
        }
      };
    }, {});

    const columns = {...required, ...optional};

    return columns;
  }

  updateLayerConfig<
    LayerConfig extends LayerBaseConfig &
      Partial<LayerColorConfig & LayerSizeConfig> = LayerBaseConfig &
      Partial<LayerColorConfig & LayerSizeConfig>
  >(newConfig: Partial<LayerConfig>): Layer {
    this.config = {...this.config, ...newConfig};
    if (
      newConfig.visConfig &&
      'ageStyle' in newConfig.visConfig &&
      (!this.supportsAgeStyle || !isLayerAgeStyle(newConfig.visConfig.ageStyle))
    ) {
      this.config.visConfig = {...this.config.visConfig};
      delete this.config.visConfig.ageStyle;
    }
    if (Object.prototype.hasOwnProperty.call(newConfig, 'propertyTransitions')) {
      const propertyTransitions = normalizeLayerPropertyTransitions(newConfig.propertyTransitions);
      if (propertyTransitions !== undefined) this.config.propertyTransitions = propertyTransitions;
      else delete this.config.propertyTransitions;
    }
    return this;
  }

  updateLayerVisConfig(newVisConfig) {
    return this.updateLayerConfig({visConfig: {...this.config.visConfig, ...newVisConfig}});
  }

  updateLayerColorUI(prop: string, newConfig: NestedPartial<ColorUI>): Layer {
    const {colorUI: previous, visConfig} = this.config;

    if (!isPlainObject(newConfig) || typeof prop !== 'string') {
      return this;
    }

    const colorUIProp = Object.entries(newConfig).reduce((accu, [key, value]) => {
      return {
        ...accu,
        [key]:
          isPlainObject(accu[key]) && isPlainObject(value)
            ? {...accu[key], ...(value as Record<string, unknown>)}
            : value
      };
    }, previous[prop] || DEFAULT_COLOR_UI);

    const colorUI = {
      ...previous,
      [prop]: colorUIProp
    };

    this.updateLayerConfig({colorUI});
    // if colorUI[prop] is colorRange
    const isColorRange = visConfig[prop] && visConfig[prop].colors;

    if (isColorRange) {
      // if open dropdown and prop is color range
      // Automatically set colorRangeConfig's step and reversed
      this.updateColorUIByColorRange(newConfig, prop);

      // if changes in UI is made to 'reversed', 'steps' or steps
      // update current layer colorRange
      this.updateColorRangeByColorUI(newConfig, previous, prop);

      // if set colorRangeConfig to custom
      // initiate customPalette to be edited in the ui
      this.updateCustomPalette(newConfig, previous, prop);
    }

    return this;
  }

  // if set colorRangeConfig to custom palette or custom breaks
  // initiate customPalette to be edited in the ui
  updateCustomPalette(newConfig, previous, prop) {
    if (!newConfig.colorRangeConfig?.custom && !newConfig.colorRangeConfig?.customBreaks) {
      return;
    }

    if (newConfig.customPalette) {
      // if new config also set customPalette, no need to initiate new
      return;
    }
    const {colorUI, visConfig} = this.config;

    if (!visConfig[prop]) return;
    // make copy of current color range to customPalette
    let customPalette = {
      ...visConfig[prop]
    };

    if (newConfig.colorRangeConfig.customBreaks && !customPalette.colorMap) {
      // find visualChanel
      const visualChannels = this.visualChannels;
      const channelKey = Object.keys(visualChannels).find(
        key => visualChannels[key].range === prop
      );
      if (!channelKey) {
        // should never happn
        Console.warn(`updateColorUI: Can't find visual channel which range is ${prop}`);
        return;
      }
      // add name|type|category to updateCustomPalette if customBreaks, so that
      // colors will not be override as well when inverse palette with custom break
      // initiate colorMap from current scale

      const colorMap = initializeLayerColorMap(this, visualChannels[channelKey]);
      customPalette = initializeCustomPalette(visConfig[prop], colorMap);
    } else if (newConfig.colorRangeConfig.custom) {
      customPalette = initializeCustomPalette(visConfig[prop]);
    }

    this.updateLayerConfig({
      colorUI: {
        ...colorUI,
        [prop]: {
          ...colorUI[prop],
          customPalette
        }
      }
    });
  }

  /**
   * if open dropdown and prop is color range
   * Automatically set colorRangeConfig's step and reversed
   * @param {*} newConfig
   * @param {*} prop
   */
  updateColorUIByColorRange(newConfig, prop) {
    const {colorUI, visConfig} = this.config;

    // when custom palette adds/removes step, the number in "Steps" input control
    // should be updated as well
    const isCustom = newConfig.customPalette?.category === 'Custom';
    const customStepsChanged = isCustom
      ? newConfig.customPalette.colors.length !== visConfig[prop].colors.length
      : false;

    if (typeof newConfig.showDropdown !== 'number' && !customStepsChanged) return;

    this.updateLayerConfig({
      colorUI: {
        ...colorUI,
        [prop]: {
          ...colorUI[prop],
          colorRangeConfig: {
            ...colorUI[prop].colorRangeConfig,
            steps: customStepsChanged
              ? colorUI[prop].customPalette.colors.length
              : visConfig[prop].colors.length,
            reversed: Boolean(visConfig[prop].reversed)
          }
        }
      }
    });
  }

  updateColorRangeByColorUI(newConfig, previous, prop) {
    // only update colorRange if changes in UI is made to 'reversed', 'steps' or steps
    const shouldUpdate =
      newConfig.colorRangeConfig &&
      ['reversed', 'steps', 'colorBlindSafe', 'type'].some(
        key =>
          Object.prototype.hasOwnProperty.call(newConfig.colorRangeConfig, key) &&
          newConfig.colorRangeConfig[key] !==
            (previous[prop] || DEFAULT_COLOR_UI).colorRangeConfig[key]
      );
    if (!shouldUpdate) return;

    const {colorUI, visConfig} = this.config;

    // for custom palette, one can only 'reverse' the colors in custom palette.
    // changing 'steps', 'colorBindSafe', 'type' should fall back to predefined palette.
    const isCustomColorReversed =
      visConfig.colorRange.category === 'Custom' &&
      newConfig.colorRangeConfig &&
      Object.prototype.hasOwnProperty.call(newConfig.colorRangeConfig, 'reversed');

    const update = isCustomColorReversed
      ? updateCustomColorRangeByColorUI(visConfig[prop], colorUI[prop].colorRangeConfig)
      : updateColorRangeByMatchingPalette(visConfig[prop], colorUI[prop].colorRangeConfig);

    if (update) {
      this.updateLayerVisConfig({[prop]: update});
    }
  }
  hasColumnValue(column?: LayerColumn) {
    return Boolean(column && column.value && column.fieldIdx > -1);
  }
  hasRequiredColumn(column?: LayerColumn) {
    return Boolean(column && (column.optional || this.hasColumnValue(column)));
  }
  /**
   * Check whether layer has all columns
   * @returns yes or no
   */
  hasAllColumns(): boolean {
    const {columns, columnMode} = this.config;
    // if layer has different column mode, check if have all required columns of current column Mode
    if (columnMode) {
      const currentColumnModes = (this.supportedColumnModes || []).find(
        colMode => colMode.key === columnMode
      );
      return Boolean(
        currentColumnModes !== undefined &&
          currentColumnModes.requiredColumns?.every(colKey => this.hasColumnValue(columns[colKey]))
      );
    }
    return Boolean(
      columns &&
        Object.values(columns).every((column?: LayerColumn) => this.hasRequiredColumn(column))
    );
  }

  /**
   * Check whether layer has data
   *
   * @param {Array | Object} layerData
   * @returns {boolean} yes or no
   */
  hasLayerData(layerData: {data: unknown[] | arrow.Table}) {
    if (!layerData) {
      return false;
    }

    return Boolean(
      layerData.data &&
        ((layerData.data as unknown[]).length || (layerData.data as arrow.Table).numRows)
    );
  }

  isValidToSave(): boolean {
    return Boolean(this.type && this.hasAllColumns());
  }

  shouldRenderLayer(data): boolean {
    return (
      Boolean(this.type) &&
      this.hasAllColumns() &&
      this.hasLayerData(data) &&
      typeof this.renderLayer === 'function'
    );
  }

  getColorScale(
    colorScale: string,
    colorDomain: VisualChannelDomain,
    colorRange: ColorRange
  ): GetVisChannelScaleReturnType {
    if (colorScale === SCALE_TYPES.customOrdinal) {
      return getCategoricalColorScale(colorDomain, colorRange);
    }

    if (hasColorMap(colorRange) && colorScale === SCALE_TYPES.custom) {
      const cMap = new Map();
      colorRange.colorMap?.forEach(([k, v]) => {
        cMap.set(k, typeof v === 'string' ? hexToRgb(v) : v);
      });

      const scaleType = colorScale === SCALE_TYPES.custom ? colorScale : SCALE_TYPES.ordinal;

      const scale = getScaleFunction(scaleType, cMap.values(), cMap.keys(), false);
      scale.unknown(cMap.get(UNKNOWN_COLOR_KEY) || NO_VALUE_COLOR);

      return scale as GetVisChannelScaleReturnType;
    }
    return this.getVisChannelScale(colorScale, colorDomain, colorRange.colors.map(hexToRgb));
  }

  /**
   * Scale for a pattern channel: field values to pattern type names. Values without
   * a pattern return null, so the channel's null value (the default pattern) applies.
   */
  getPatternScale(
    patternScale: string,
    patternDomain: VisualChannelDomain,
    patternRange: PatternRange | undefined
  ): GetVisChannelScaleReturnType | null {
    if (patternScale === SCALE_TYPES.customOrdinal) {
      const domain: (string | number)[] = [];
      const range: string[] = [];
      getPatternMap(patternDomain, patternRange).forEach(([values, pattern]) =>
        values.forEach(value => {
          domain.push(value);
          range.push(pattern);
        })
      );
      const scale = getScaleFunction(SCALE_TYPES.ordinal, range, domain as string[], false);
      scale.unknown(null);
      return scale as GetVisChannelScaleReturnType;
    }
    const patterns = patternRange?.patterns;
    if (!patterns?.length) {
      return null;
    }
    const scale = this.getVisChannelScale(patternScale, patternDomain, patterns);
    // d3 ordinal scales add unknown values to their domain; return null instead.
    const ordinal = scale as unknown as {unknown?: (value: null) => void};
    if (patternScale === SCALE_TYPES.ordinal && typeof ordinal?.unknown === 'function') {
      ordinal.unknown(null);
    }
    return scale;
  }

  accessVSFieldValue(_field, _indexKey) {
    return defaultGetFieldValue;
  }
  /**
   * Mapping from visual channels to deck.gl accesors
   * @param param Parameters
   * @param param.dataAccessor Access kepler.gl layer data from deck.gl layer
   * @param param.dataContainer DataContainer to use use with dataAccessor
   * @return {Object} attributeAccessors - deck.gl layer attribute accessors
   */
  getAttributeAccessors({
    dataAccessor = defaultDataAccessor,
    dataContainer,
    indexKey
  }: {
    dataAccessor?: typeof defaultDataAccessor;
    dataContainer: DataContainerInterface;
    indexKey?: number | null;
  }) {
    const attributeAccessors: {[key: string]: any} = {};

    Object.keys(this.visualChannels).forEach(channel => {
      const {
        field,
        fixed,
        invert,
        scale,
        domain,
        range,
        accessor,
        defaultValue,
        getAttributeValue,
        nullValue,
        channelScaleType
      } = this.visualChannels[channel];

      if (accessor) {
        const shouldGetScale = this.config[field];

        if (shouldGetScale) {
          const isFixed = fixed && this.config.visConfig[fixed];
          const isInverted = Boolean(invert && this.config.visConfig[invert]);

          const scaleFunction =
            channelScaleType === CHANNEL_SCALES.color
              ? this.getColorScale(
                  this.config[scale],
                  this.config[domain],
                  this.config.visConfig[range]
                )
              : channelScaleType === CHANNEL_SCALES.pattern
              ? this.getPatternScale(
                  this.config[scale],
                  this.config[domain],
                  this.config.visConfig[range]
                )
              : this.getVisChannelScale(
                  this.config[scale],
                  this.config[domain],
                  this.config.visConfig[range],
                  isFixed,
                  isInverted
                );

          const getFieldValue = this.accessVSFieldValue(this.config[field], indexKey);
          const resolveNullValue = () =>
            typeof nullValue === 'function' ? nullValue(this.config) : nullValue;

          if (scaleFunction) {
            attributeAccessors[accessor] = scaleFunction.byZoom
              ? memoize(z => {
                  const scaleFunc = scaleFunction(z);
                  return d =>
                    this.getEncodedChannelValue(
                      scaleFunc,
                      dataAccessor(dataContainer)(d),
                      this.config[field],
                      resolveNullValue(),
                      getFieldValue
                    );
                })
              : d =>
                  this.getEncodedChannelValue(
                    scaleFunction,
                    dataAccessor(dataContainer)(d),
                    this.config[field],
                    resolveNullValue(),
                    getFieldValue
                  );

            // set getFillColorByZoom to true
            if (scaleFunction.byZoom) {
              attributeAccessors[`${accessor}ByZoom`] = true;
            }
          }
        } else if (typeof getAttributeValue === 'function') {
          attributeAccessors[accessor] = getAttributeValue(this.config);
        } else {
          attributeAccessors[accessor] =
            typeof defaultValue === 'function' ? defaultValue(this.config) : defaultValue;
        }

        if (!notNullorUndefined(attributeAccessors[accessor])) {
          Console.warn(`Failed to provide accessor function for ${accessor || channel}`);
        }
      }
    });

    this.visualChannelRowAccessor = dataAccessor(dataContainer);
    return attributeAccessors;
  }

  getVisChannelScale(
    scale: string,
    domain: VisualChannelDomain | DomainQuantiles,
    range: any,
    fixed?: boolean,
    invert?: boolean
  ): GetVisChannelScaleReturnType {
    // Reverse the scale output so the lowest input maps to the greatest height.
    // Fixed height uses the domain as that output, which reflects the raw values.
    const applyInvert = scaleFunction => {
      if (!invert || typeof scaleFunction?.range !== 'function') {
        return scaleFunction;
      }
      const currentRange = scaleFunction.range();
      if (Array.isArray(currentRange) && currentRange.length > 1) {
        scaleFunction.range(currentRange.slice().reverse());
      }
      return scaleFunction;
    };

    // if quantile is provided per zoom
    if (isDomainQuantile(domain) && scale === SCALE_TYPES.quantile) {
      const zSteps = domain.z;

      const getScale = function getScaleByZoom(z) {
        const scaleDomain = getDomainStepsbyZoom(domain.quantiles, zSteps, z);
        const thresholds = getThresholdsFromQuantiles(scaleDomain, range.length);

        return applyInvert(getScaleFunction('threshold', range, thresholds, false));
      };

      getScale.byZoom = true;
      return getScale;
    } else if (isDomainStops(domain)) {
      // color is based on zoom
      const zSteps = domain.z;
      // get scale function by z
      // {
      //  z: [z, z, z],
      //  stops: [[min, max], [min, max]],
      //  interpolation: 'interpolate'
      // }

      const getScale = function getScaleByZoom(z) {
        const scaleDomain = getDomainStepsbyZoom(domain.stops, zSteps, z);

        return applyInvert(getScaleFunction(scale, range, scaleDomain, fixed));
      };

      getScale.byZoom = true;
      return getScale;
    }

    const scaleFunc = SCALE_FUNC[fixed ? 'linear' : scale]()
      .domain(domain)
      .range(fixed ? domain : range);
    (scaleFunc as {scaleType?: string}).scaleType = fixed ? 'linear' : scale;
    return applyInvert(scaleFunc);
  }

  /**
   * Get longitude and latitude bounds of the data.
   */
  getPointsBounds(
    dataContainer: DataContainerInterface,
    getPosition: (x: any, dc: DataContainerInterface) => number[] = identity
  ): number[] | null {
    // no need to loop through the entire dataset
    // get a sample of data to calculate bounds
    const sampleData =
      dataContainer.numRows() > MAX_SAMPLE_SIZE
        ? getSampleContainerData(dataContainer, MAX_SAMPLE_SIZE)
        : dataContainer;

    const points = getPosition ? sampleData.mapIndex(getPosition) : [];

    const latBounds = getLatLngBounds(points, 1, [-90, 90]);
    const lngBounds = getLatLngBounds(points, 0, [-180, 180]);

    if (!latBounds || !lngBounds) {
      return null;
    }

    return [lngBounds[0], latBounds[0], lngBounds[1], latBounds[1]];
  }

  getChangedTriggers(dataUpdateTriggers) {
    const triggerChanged = diffUpdateTriggers(dataUpdateTriggers, this._oldDataUpdateTriggers);
    this._oldDataUpdateTriggers = dataUpdateTriggers;

    return triggerChanged;
  }

  getEncodedChannelValue(
    scale: (value) => any,
    data: any[],
    field: VisualChannelField,
    nullValue = NO_VALUE_COLOR,
    getValue = defaultGetFieldValue
  ) {
    const value = getValue(field, data);

    if (!notNullorUndefined(value)) {
      return nullValue;
    }

    let attributeValue;
    if (Array.isArray(value)) {
      attributeValue = value.map(scale);
    } else {
      attributeValue = scale(value);
    }

    if (!notNullorUndefined(attributeValue)) {
      attributeValue = nullValue;
    }

    return attributeValue;
  }

  updateMeta(meta: Layer['meta']) {
    this.meta = {...this.meta, ...meta};
  }

  getDataUpdateTriggers({
    filteredIndex,
    filteredIndexByLayer,
    id,
    dataContainer,
    dataRevision
  }: KeplerTable): any {
    const {columns, columnMode} = this.config;
    const layerFilteredIndex = filteredIndexByLayer?.[this.id] ?? filteredIndex;

    return {
      getData: {
        datasetId: id,
        dataContainer,
        columns,
        columnMode,
        filteredIndex: layerFilteredIndex,
        dataRevision
      },
      getMeta: {datasetId: id, dataContainer, columns, columnMode, dataRevision},
      ...(this.config.textLabel || []).reduce(
        (accu, tl, i) => ({
          ...accu,
          [`getLabelCharacterSet-${i}`]: tl.field ? getTextLabelFieldTrigger(tl.field) : null
        }),
        {}
      )
    };
  }

  updateData(datasets: Datasets, oldLayerData: any) {
    if (!this.config.dataId) {
      return {};
    }
    const layerDataset = datasets[this.config.dataId];
    const {dataContainer} = layerDataset;

    // Use per-layer polygon-filtered index if available
    const layerFilteredIndex = layerDataset.filteredIndexByLayer?.[this.id];
    const effectiveDataset =
      layerFilteredIndex != null
        ? copyTableAndUpdate(layerDataset, {filteredIndex: layerFilteredIndex})
        : layerDataset;

    const getPosition = this.getPositionAccessor(dataContainer, effectiveDataset);
    const dataUpdateTriggers = this.getDataUpdateTriggers(layerDataset);
    const triggerChanged = this.getChangedTriggers(dataUpdateTriggers);

    if (triggerChanged && (triggerChanged.getMeta || triggerChanged.getData)) {
      this.updateLayerMeta(effectiveDataset, getPosition);

      // reset filteredItemCount
      this.filteredItemCount = {};
    }

    let data = [];

    if (!(triggerChanged && triggerChanged.getData) && oldLayerData && oldLayerData.data) {
      // same data
      data = oldLayerData.data;
    } else {
      data = this.calculateDataAttribute(effectiveDataset, getPosition);
    }

    return {data, triggerChanged};
  }

  /**
   * helper function to update one layer domain when state.data changed
   * if state.data change is due ot update filter, newFiler will be passed
   * called by updateAllLayerDomainData
   * @param datasets
   * @param newFilter
   * @returns layer
   */
  updateLayerDomain(datasets: Datasets, newFilter?: Filter): Layer {
    const table = this.getDataset(datasets);
    if (!table) {
      return this;
    }
    // Ordinal domains are based on the whole data container.
    const channels = Object.values(this.visualChannels);
    const shouldUpdate = (channel: VisualChannel) =>
      !newFilter || this.config[channel.scale] !== SCALE_TYPES.ordinal;
    if (
      getApplicationConfig().enablePolygonFilteredLayerDomains &&
      table.filteredIndexByLayer?.[this.id] &&
      typeof table.getColumnLayerDomainForLayer === 'function' &&
      typeof table.getColumnLayerDomainsForLayer === 'function' &&
      this.calculateLayerDomain === Layer.prototype.calculateLayerDomain
    ) {
      this.updatePolygonLayerDomains(table, channels.filter(shouldUpdate));
      return this;
    }

    channels.forEach(channel => {
      if (shouldUpdate(channel)) {
        this.updateLayerConfig({[channel.domain]: this.calculateLayerDomain(table, channel)});
      }
    });
    return this;
  }

  private updatePolygonLayerDomains(table: KeplerTable, channels: VisualChannel[]) {
    const requests: PolygonDomainUpdate[] = [];
    for (const channel of channels) {
      const field = this.config[channel.field];
      if (!field) {
        this.updateLayerConfig({[channel.domain]: defaultDomain});
        continue;
      }
      requests.push({
        field,
        scaleType: this.config[channel.scale],
        range: this.config.visConfig[channel.range],
        apply: domain => this.updateLayerConfig({[channel.domain]: domain})
      });
    }
    const extra = this.getAdditionalPolygonDomain(table);
    if (extra) requests.push(extra);
    const domains = table.getColumnLayerDomainsForLayer(this, requests);
    requests.forEach(({apply}, i) => apply(domains[i] ?? defaultDomain));
  }

  protected getAdditionalPolygonDomain(_table: KeplerTable): PolygonDomainUpdate | undefined {
    return undefined;
  }

  getDataset(datasets) {
    return this.config.dataId ? datasets[this.config.dataId] : null;
  }

  /**
   * Validate visual channel field and scales based on supported field & scale type
   * @param channel
   */
  validateVisualChannel(channel: string) {
    this.validateFieldType(channel);
    this.validateScale(channel);
  }

  /**
   * Validate field type based on channelScaleType
   */
  validateFieldType(channel: string) {
    const visualChannel = this.visualChannels[channel];
    const {field, channelScaleType, supportedFieldTypes} = visualChannel;

    if (this.config[field]) {
      // if field is selected, check if field type is supported
      const channelSupportedFieldTypes =
        supportedFieldTypes || CHANNEL_SCALE_SUPPORTED_FIELDS[channelScaleType];

      if (!channelSupportedFieldTypes.includes(this.config[field].type)) {
        // field type is not supported, set it back to null
        // set scale back to default
        this.updateLayerConfig({[field]: null});
      }
    }
  }

  /**
   * Validate scale type based on aggregation
   */
  validateScale(channel) {
    const visualChannel = this.visualChannels[channel];
    const {scale} = visualChannel;
    if (!scale) {
      // visualChannel doesn't have scale
      return;
    }
    const scaleOptions = this.getScaleOptions(channel);
    // check if current selected scale is
    // supported, if not, change to default
    if (!scaleOptions.includes(this.config[scale])) {
      this.updateLayerConfig({[scale]: scaleOptions[0]});
    }
  }

  /**
   * Get scale options based on current field
   * @param {string} channel
   * @returns {string[]}
   */
  getScaleOptions(channel: string): string[] {
    const visualChannel = this.visualChannels[channel];
    const {field, scale, channelScaleType} = visualChannel;

    if (!this.config[field]) {
      return [this.getDefaultLayerConfig({dataId: ''})[scale]];
    }
    const {type} = this.config[field];
    const options = FIELD_OPTS[type].scale[channelScaleType];
    // A layer saved with custom groups on an integer column keeps them if the column has fractions
    // and now loads as real. The scale is not offered for other real columns.
    return type === ALL_FIELD_TYPES.real &&
      this.config[scale] === SCALE_TYPES.customOrdinal &&
      FIELD_OPTS[ALL_FIELD_TYPES.integer].scale[channelScaleType].includes(
        SCALE_TYPES.customOrdinal
      )
      ? [...options, SCALE_TYPES.customOrdinal]
      : options;
  }

  updateLayerVisualChannel(dataset: KeplerTable, channel: string) {
    const visualChannel = this.visualChannels[channel];
    this.validateVisualChannel(channel);
    // calculate layer channel domain
    const updatedDomain = this.calculateLayerDomain(dataset, visualChannel);
    this.updateLayerConfig({[visualChannel.domain]: updatedDomain});
  }

  /** Shared by feature renderers; geometry, labels and native layer opacity stay intact. */
  getAgeStyledLayerProps(opts) {
    const {dataset, data, filters} = opts;
    const style = this.config.visConfig.ageStyle;
    const field =
      this.supportsAgeStyle && isLayerAgeStyle(style)
        ? dataset?.fields.find(
            candidate => candidate.type === 'timestamp' && candidate.name === style.timeField
          )
        : undefined;
    const time = field ? getLayerDataTime(this.config.dataId, field.name, filters) : null;
    if (!field || time === null || !isLayerAgeStyle(style)) {
      this.ageStyleCache = undefined;
      return opts;
    }
    const rowAccessor = this.visualChannelRowAccessor;
    const getTimestamp = datum => field.valueAccessor(rowAccessor(datum));
    const cache = this.ageStyleCache ?? (this.ageStyleCache = new AgeStyleAccessorCache());
    cache.update([style, field, time, dataset.dataContainer, dataset.dataRevision, rowAccessor]);
    const accessors = {};
    for (const channel of Object.values(this.visualChannels)) {
      const key = channel.accessor;
      if (key && channel.channelScaleType === CHANNEL_SCALES.color && data[key] !== undefined) {
        accessors[key] = cache.get(key, data[key], style, getTimestamp, time);
      }
    }
    const highlight = cache.get(
      'highlight',
      this.config.highlightColor,
      style,
      getTimestamp,
      time,
      true
    );
    const hovered = this.hasHoveredObject(opts.objectHovered);
    return {
      ...opts,
      data: {...data, ...accessors},
      // Point neighbors have separate ages. Other hover overlays describe one
      // source feature, even when their renderer synthesizes polygon geometry.
      ageStyleHighlightColor:
        this.type === 'point'
          ? highlight
          : hovered
          ? highlight(hovered)
          : this.config.highlightColor,
      ageStyleTriggers: {
        ageStyle: style,
        ageTime: time,
        ageField: field,
        ageData: dataset.dataContainer,
        ageDataRevision: dataset.dataRevision,
        ageRow: rowAccessor
      }
    };
  }

  getVisualChannelUpdateTriggers(opts?: {
    ageStyleTriggers?: Record<string, unknown>;
  }): UpdateTriggers {
    const updateTriggers: UpdateTriggers = {};
    Object.values(this.visualChannels).forEach(visualChannel => {
      // field range scale domain
      const {accessor, field, scale, domain, range, defaultValue, fixed, invert} = visualChannel;

      if (accessor) {
        updateTriggers[accessor] = {
          [field]: this.config[field],
          [scale]: this.config[scale],
          [domain]: this.config[domain],
          [range]: this.config.visConfig[range],
          defaultValue:
            typeof defaultValue === 'function' ? defaultValue(this.config) : defaultValue,
          ...(fixed ? {[fixed]: this.config.visConfig[fixed]} : {}),
          ...(invert ? {[invert]: this.config.visConfig[invert]} : {}),
          ...(visualChannel.channelScaleType === CHANNEL_SCALES.color ? opts?.ageStyleTriggers : {})
        };
      }
    });
    return updateTriggers;
  }

  calculateLayerDomain(dataset, visualChannel) {
    const {scale} = visualChannel;
    const scaleType = this.config[scale];

    const field = this.config[visualChannel.field];
    if (!field) {
      // if colorField or sizeField were set back to null
      return defaultDomain;
    }

    const range = this.config.visConfig[visualChannel.range];
    const domain =
      getApplicationConfig().enablePolygonFilteredLayerDomains &&
      typeof dataset.getColumnLayerDomainForLayer === 'function'
        ? dataset.getColumnLayerDomainForLayer(field, scaleType, this, range)
        : dataset.getColumnLayerDomain(field, scaleType, range);
    return domain || defaultDomain;
  }

  hasHoveredObject(objectInfo) {
    return this.isLayerHovered(objectInfo) && objectInfo.object ? objectInfo.object : null;
  }

  isLayerHovered(objectInfo): boolean {
    return objectInfo?.picked && objectInfo?.layer?.props?.id === this.id;
  }

  getRadiusScaleByZoom(mapState: MapState & {zoomOffset?: number}, fixedRadius?: boolean) {
    const radiusChannel = Object.values(this.visualChannels).find(vc => vc.property === 'radius');

    if (!radiusChannel) {
      return 1;
    }

    const field = radiusChannel.field;
    const fixed = fixedRadius === undefined ? this.config.visConfig.fixedRadius : fixedRadius;
    const {radius, sizeUnits} = this.config.visConfig;

    if (hasExplicitSizeUnits(sizeUnits)) {
      // Only the caller knows whether the data has its own radii; visConfig.fixedRadius is not enough.
      const scale = this.config[field] || fixedRadius ? 1 : radius;
      // Image export renders at a higher zoom (zoomOffset): scale pixel sizes to match.
      return sizeUnits === 'pixels' ? scale * 2 ** (mapState.zoomOffset ?? 0) : scale;
    }

    return fixed ? 1 : (this.config[field] ? 1 : radius) * this.getZoomFactor(mapState);
  }

  shouldCalculateLayerData(props: string[]) {
    return props.some(p => !this.noneLayerDataAffectingProps.includes(p));
  }

  getBrushingExtensionProps(interactionConfig, brushingTarget?) {
    const {brush} = interactionConfig;

    return {
      // brushing
      autoHighlight: !brush.enabled,
      brushingRadius: brush.config.size * 1000,
      brushingTarget:
        brushingTarget === 'source_target'
          ? getEndpointBrushingTarget(brush.config.endpoint)
          : brushingTarget || 'source',
      brushingEnabled: brush.enabled
    };
  }

  getDefaultDeckLayerProps({
    idx,
    gpuFilter,
    mapState,
    layerCallbacks,
    visible
  }: {
    idx: number;
    gpuFilter: GpuFilter;
    mapState: MapState;
    layerCallbacks: any;
    visible: boolean;
  }) {
    const blendingParameters = mapState.layerParameters ?? {};
    const enable3d = Boolean(this.config.visConfig.enable3d);
    const is3dView = Boolean(mapState.dragRotate);
    // Always depth-test so a flat layer cannot paint over closer extruded
    // geometry (e.g. a ground plane covering buildings in top view). Only 3D
    // layers / 3D view write depth, so coplanar 2D layers still stack by order.
    return {
      id: this.id,
      // Render passes can override id. Keep their owner across deferred pick events.
      keplerLayerId: this.id,
      idx,
      coordinateSystem: COORDINATE_SYSTEM.LNGLAT,
      pickable: true,
      wrapLongitude: true,
      parameters: {
        depthTest: true,
        depthMask: is3dView || enable3d,
        ...blendingParameters
      },
      hidden: this.config.hidden,
      // visconfig
      opacity: this.config.visConfig.opacity,
      highlightColor: this.config.highlightColor,
      // data filtering
      extensions: [dataFilterExtension],
      filterRange: gpuFilter ? gpuFilter.filterRange : undefined,
      onFilteredItemsChange: gpuFilter ? layerCallbacks?.onFilteredItemsChange : undefined,

      // layer should be visible and, if splitMap, shown in one of the panels
      visible: this.config.isVisible && visible
    };
  }

  /**
   * Hide the far walls of 3D shapes, so each shape blends once at the layer opacity.
   * The walls of a shape with a negative height face the other way, and hiding would remove
   * the near ones. Keep every wall when the layer has such a shape.
   */
  protected getExtrudedParameters<T extends object>(
    parameters: T,
    {data, getElevation}: {data?: unknown; getElevation?: unknown}
  ): T & {cullMode?: typeof CULL_MODE.BACK} {
    return this.config.visConfig.enable3d && !hasNegativeHeight(data, getElevation)
      ? {...parameters, cullMode: CULL_MODE.BACK}
      : parameters;
  }

  getDefaultHoverLayerProps() {
    return {
      id: `${this.id}-hovered`,
      pickable: false,
      wrapLongitude: true,
      coordinateSystem: COORDINATE_SYSTEM.LNGLAT
    };
  }

  renderTextLabelLayer(
    {
      getPosition,
      getFiltered,
      getPixelOffset,
      backgroundProps,
      updateTriggers,
      animationConfig,
      sharedProps
    }: {
      getPosition?: ((d: any) => number[]) | arrow.Vector;
      getFiltered?: (data: {index: number}, objectInfo: {index: number}) => number;
      getPixelOffset: (textLabel: any) => number[] | ((d: any) => number[]);
      backgroundProps?: {
        background: boolean;
        backgroundPadding?: number[];
        getBackgroundColor?: any;
      };
      updateTriggers: {
        [key: string]: any;
      };
      animationConfig?: AnimationConfig;
      sharedProps: any;
    },
    renderOpts
  ) {
    const {data, mapState, visible: visibleInMap} = renderOpts;
    const {textLabel} = this.config;
    // labels should be visible and, if splitMap, shown in one of the panels
    const visible = this.config.isVisible && visibleInMap;

    const isArrow = isArrowTable(data.data);
    const isGlobeMode = Boolean(mapState?.globe?.enabled);
    // Layers without an active label also get here. Skip the scan of the rows for them.
    const labelRows = data.textLabels.some(({getText}) => getText)
      ? this.selectTextLabelRows(
          data.data,
          data.getFilterValue,
          sharedProps?.filterRange,
          updateTriggers?.getFilterValue
        )
      : data.data;

    return data.textLabels.reduce((accu, d, i) => {
      if (d.getText) {
        const userBackground = Boolean(textLabel[i].background || backgroundProps?.background);
        // GeoArrowTextLayer cannot draw a collision hit-area background, so GPU
        // collision would sample the geographic anchor and cull offset labels.
        // Leave Arrow labels unfiltered until that path exists.
        const collisionEnabled = Boolean(textLabel[i].collisionEnabled) && !isArrow;
        // CollisionTextLayer draws an expanded background in the collision pass so
        // the GPU hit-test still covers the geographic anchor after pixelOffset.
        const TextLayerClass = collisionEnabled
          ? CollisionTextLayer
          : isArrow
          ? GeoArrowTextLayer
          : TextLayer;
        const getText = animationConfig ? f => d.getText(f, animationConfig) : d.getText;
        const pixelOffset = getPixelOffset(textLabel[i]);
        const background = userBackground || collisionEnabled;
        const fieldTrigger = getTextLabelFieldTrigger(textLabel[i].field);
        const angle = data.textLabelAngles?.[i];
        const extraLines =
          (textLabel[i].alignment !== 'center' || (angle && textLabel[i].anchor !== 'middle')) &&
          d.extraLines;
        // Distinct id when collision is on so deck.gl does not rematch the
        // previous TextLayer. Matching would keep a stale collisionPriorities
        // attribute after the extension is removed, and skip initializeState
        // (no collision_texture) when it is added.
        // Two labels of the same field (Point Count is the only aggregation
        // choice) must not share an id. CollisionTextLayer appends
        // -background and -characters, and deck.gl drops the pair when those
        // sublayer ids collide.
        const labelId = textLabelDeckLayerId(this.id, textLabel, i, collisionEnabled);
        // Glyphs inherit these from the TextLayer. The background sublayer's
        // `_subLayerProps.background.parameters` replaces that object, so the
        // same depth settings have to be repeated there. Otherwise the box
        // keeps deck.gl's default depth test and is discarded against extruded
        // geometry while the text (depthTest off) still draws on top.
        const labelDepthParameters = isGlobeMode
          ? {
              // Globe far-side occlusion is the depth disk (see globe-layers.ts),
              // so depth-test against the disk without writing label depth.
              // Billboard glyphs and their backgrounds must remain double-sided.
              depthCompare: 'less-equal',
              depthWriteEnabled: false,
              cullMode: 'none'
            }
          : {
              // text will always show on top of all layers
              depthCompare: 'always',
              depthWriteEnabled: false
            };

        accu.push(
          // @ts-expect-error
          new TextLayerClass({
            ...sharedProps,
            id: labelId,
            data: labelRows,
            visible,
            getText,
            ...(angle ? {getAngle: angle.getAngle} : {}),
            getPosition,
            getFiltered,
            characterSet: d.characterSet,
            getPixelOffset: extraLines
              ? getMultilinePointOffset(textLabel[i], pixelOffset, extraLines, angle?.getAngle)
              : pixelOffset,
            getSize: PROJECTED_PIXEL_SIZE_MULTIPLIER,
            sizeScale: textLabel[i].size,
            fontWeight: textLabel[i].weight ?? DEFAULT_TEXT_LABEL.weight,
            getTextAnchor: textLabel[i].anchor,
            getAlignmentBaseline: textLabel[i].alignment,
            getColor: textLabel[i].color,
            outlineWidth: textLabel[i].outlineWidth * TEXT_OUTLINE_MULTIPLIER,
            outlineColor: textLabel[i].outlineColor,
            background,
            ...(backgroundProps?.backgroundPadding
              ? {backgroundPadding: backgroundProps.backgroundPadding}
              : null),
            getBackgroundColor: backgroundProps?.getBackgroundColor ?? textLabel[i].backgroundColor,
            fontSettings: {
              sdf: textLabel[i].outlineWidth > 0
            },
            parameters: {
              ...labelDepthParameters,
              ...(mapState?.layerParameters ?? {})
            },
            ...(collisionEnabled
              ? {
                  extensions: [...(sharedProps?.extensions || []), collisionFilterExtension],
                  collisionEnabled: true,
                  collisionGroup: `${this.id}-text-label-${i}`,
                  getCollisionPriority: 0,
                  collisionShowBackground: userBackground
                }
              : {}),

            getFilterValue: data.getFilterValue,
            updateTriggers: {
              ...updateTriggers,
              ...(textLabel[i].angleField !== undefined ? {getAngle: angle?.trigger ?? null} : {}),
              getText: {
                field: fieldTrigger.name,
                displayFormat: fieldTrigger.displayFormat,
                ...(updateTriggers.getText || {})
              },
              getPixelOffset: {
                ...updateTriggers.getPixelOffset,
                ...updateTriggers.getRadius,
                ...updateTriggers.getPointRadius,
                ...(extraLines ? {extraLines, angleField: textLabel[i].angleField} : {}),
                ...(extraLines && Array.isArray(pixelOffset)
                  ? {x: pixelOffset[0], y: pixelOffset[1]}
                  : {
                      latitude: mapState.latitude,
                      zoom: mapState.zoom,
                      globe: isGlobeMode,
                      useMercatorSymbolSizing: usesMercatorSymbolSizing(mapState),
                      zoomOffset: mapState.zoomOffset,
                      scale: mapState.scale
                    }),
                radius: this.config.visConfig.radius,
                sizeUnits: this.config.visConfig.sizeUnits,
                fixedRadius: this.meta.fixedRadius ?? this.config.visConfig.fixedRadius,
                size: textLabel[i].size,
                offset: textLabel[i].offset,
                anchor: textLabel[i].anchor,
                alignment: textLabel[i].alignment
              },
              getTextAnchor: textLabel[i].anchor,
              getAlignmentBaseline: textLabel[i].alignment,
              getColor: textLabel[i].color,
              collisionEnabled
            },
            _subLayerProps: {
              // Far-side labels would otherwise draw through the planet. Both the
              // glyphs and the label background need the back-face cull shader, or
              // a far-side label leaves an empty box.
              ...(isGlobeMode ? {characters: {type: EnhancedMultiIconLayer}} : null),
              ...(background
                ? {
                    background: {
                      ...(isGlobeMode ? {type: EnhancedTextBackgroundLayer} : null),
                      parameters: {
                        ...labelDepthParameters,
                        // Flat mode leaves parent culling alone; the background quad
                        // is camera-facing and must not be discarded if a parent
                        // parameter enables cull.
                        ...(isGlobeMode ? null : {cullMode: 'none'}),
                        ...(mapState?.layerParameters ?? {})
                      }
                    }
                  }
                : null)
            }
          })
        );
      }
      return accu;
    }, []);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  calculateDataAttribute(keplerTable: KeplerTable, getPosition): any {
    // implemented in subclasses
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  updateLayerMeta(dataset: KeplerTable, getPosition) {
    // implemented in subclasses
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  getPositionAccessor(
    _dataContainer?: DataContainerInterface,
    // TODO refactor for the next major version to pass only dataset
    _dataset?: KeplerTable
  ): (...args: any[]) => any {
    // implemented in subclasses
    return () => null;
  }

  getLegendVisualChannels(): {[key: string]: VisualChannel} {
    return this.visualChannels;
  }

  getLegendImageUrl(): string | null {
    return null;
  }
}

export default Layer;
