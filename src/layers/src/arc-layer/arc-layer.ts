// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';

import * as arrow from 'apache-arrow';

import Layer, {
  LayerBaseConfig,
  LayerColorConfig,
  LayerSizeConfig,
  LayerBounds,
  LayerBaseConfigPartial,
  VisualChannel
} from '../base-layer';
import {BrushingExtension} from '@deck.gl/extensions';
import {GeoArrowArcLayer} from '@kepler.gl/deckgl-arrow-layers';
import {FilterArrowExtension} from '@kepler.gl/deckgl-layers';
import {ArcLayer as DeckArcLayer} from '@deck.gl/layers';

import {
  hexToRgb,
  DataContainerInterface,
  maybeHexToGeo,
  ArrowDataContainer
} from '@kepler.gl/utils';
import ArcLayerIcon from './arc-layer-icon';
import {
  isLayerHoveredFromArrow,
  createGeoArrowPointVector,
  getFilteredIndex,
  getGeoArrowPointCoords
} from '../layer-utils';
import {
  DEFAULT_LAYER_COLOR,
  PROJECTED_PIXEL_SIZE_MULTIPLIER,
  ALL_FIELD_TYPES,
  LAYER_VIS_CONFIGS
} from '@kepler.gl/constants';

import {
  ColorRange,
  RGBColor,
  Merge,
  VisConfigBoolean,
  VisConfigColorRange,
  VisConfigColorSelect,
  VisConfigNumber,
  VisConfigRange,
  VisConfigSelection,
  LayerColumn,
  Field,
  AnimationConfig
} from '@kepler.gl/types';
import {createTargetArrowLayers, targetArrowVisConfigs} from './target-arrow';
import {KeplerTable} from '@kepler.gl/table';

export type ArcLayerVisConfigSettings = {
  opacity: VisConfigNumber;
  sourceOpacity?: VisConfigNumber;
  targetOpacity?: VisConfigNumber;
  thickness: VisConfigNumber;
  colorRange: VisConfigColorRange;
  sizeRange: VisConfigRange;
  targetColor: VisConfigColorSelect;
  targetArrowEnabled: VisConfigBoolean;
  targetArrowShape: VisConfigSelection;
  targetArrowSize: VisConfigNumber;
};

export type ArcLayerColumnsConfig = {
  // COLUMN_MODE_POINTS required columns
  lat0: LayerColumn;
  lat1: LayerColumn;
  lng0: LayerColumn;
  lng1: LayerColumn;

  // COLUMN_MODE_NEIGHBORS required columns
  lat: LayerColumn;
  lng: LayerColumn;
  neighbors: LayerColumn;

  // COLUMN_MODE_GEOARROW
  geoarrow0: LayerColumn;
  geoarrow1: LayerColumn;
};

export type ArcLayerVisConfig = {
  colorRange: ColorRange;
  opacity: number;
  sourceOpacity?: number;
  targetOpacity?: number;
  sizeRange: [number, number];
  targetColor: RGBColor;
  thickness: number;
  targetArrowEnabled: boolean;
  targetArrowShape: string;
  targetArrowSize: number;
};

export type ArcLayerVisualChannelConfig = LayerColorConfig & LayerSizeConfig;
export type ArcLayerConfig = Merge<
  LayerBaseConfig,
  {columns: ArcLayerColumnsConfig; visConfig: ArcLayerVisConfig}
> &
  ArcLayerVisualChannelConfig;

export type ArcLayerData = {
  index: number;
  sourcePosition: [number, number, number];
  targetPosition: [number, number, number];
};

export type ArcLayerMeta = {
  bounds: LayerBounds;
};

export const arcRequiredColumns = ['lat0', 'lng0', 'lat1', 'lng1'];
export const neighborRequiredColumns = ['lat', 'lng', 'neighbors'];
export const geoarrowRequiredColumns = ['geoarrow0', 'geoarrow1'];

export const arcColumnLabels = {
  lat0: 'arc.lat0',
  lng0: 'arc.lng0',
  lat1: 'arc.lat1',
  lng1: 'arc.lng1',
  neighbors: 'neighbors'
};

export const arcVisConfigs: {
  opacity: 'opacity';
  thickness: 'thickness';
  colorRange: 'colorRange';
  sizeRange: 'strokeWidthRange';
  targetColor: 'targetColor';
} = {
  opacity: 'opacity',
  thickness: 'thickness',
  colorRange: 'colorRange',
  sizeRange: 'strokeWidthRange',
  targetColor: 'targetColor'
};

const endpointOpacityVisConfigs: Record<'sourceOpacity' | 'targetOpacity', VisConfigNumber> = {
  sourceOpacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    defaultValue: 1,
    label: 'layerVisConfigs.sourceOpacity',
    property: 'sourceOpacity'
  },
  targetOpacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    defaultValue: 1,
    label: 'layerVisConfigs.targetOpacity',
    property: 'targetOpacity'
  }
};

export const COLUMN_MODE_POINTS = 'points';
export const COLUMN_MODE_NEIGHBORS = 'neighbors';
export const COLUMN_MODE_GEOARROW = 'geoarrow';
const SUPPORTED_COLUMN_MODES = [
  {
    key: COLUMN_MODE_POINTS,
    label: 'Points',
    requiredColumns: arcRequiredColumns
  },
  {
    key: COLUMN_MODE_NEIGHBORS,
    label: 'Point and Neighbors',
    requiredColumns: neighborRequiredColumns
  },
  {
    key: COLUMN_MODE_GEOARROW,
    label: 'Geoarrow Points',
    requiredColumns: geoarrowRequiredColumns
  }
];
const DEFAULT_COLUMN_MODE = COLUMN_MODE_POINTS;

const brushingExtension = new BrushingExtension();
const arrowCPUFilterExtension = new FilterArrowExtension();

type EndpointColor = RGBColor | [number, number, number, number];
type EndpointColorAccessor = EndpointColor | ((...args: any[]) => EndpointColor);

// Arrowheads use the color accessor itself as an update trigger. Reuse the
// transformed accessor until the color or opacity changes, not on each pan.
const sourceOpacityColors = new WeakMap<
  EndpointColorAccessor,
  {opacity: number; accessor: EndpointColorAccessor}
>();
const targetOpacityColors = new WeakMap<
  EndpointColorAccessor,
  {opacity: number; accessor: EndpointColorAccessor}
>();

function withEndpointOpacity(
  color: EndpointColorAccessor | undefined,
  opacity: number,
  cache: typeof sourceOpacityColors
): EndpointColorAccessor | undefined {
  if (!color || opacity === 1) {
    return color;
  }
  const previous = cache.get(color);
  if (previous?.opacity === opacity) {
    return previous.accessor;
  }
  const applyOpacity = ([r, g, b, a = 255]: EndpointColor): EndpointColor => [
    r,
    g,
    b,
    Math.round(a * opacity)
  ];
  const accessor: EndpointColorAccessor =
    typeof color === 'function' ? (...args) => applyOpacity(color(...args)) : applyOpacity(color);
  cache.set(color, {opacity, accessor});
  return accessor;
}

function normalizeEndpointOpacity(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
}

function isH3Field(columns, allFields, key) {
  const field = allFields[columns[key].fieldIdx];
  return field?.type === ALL_FIELD_TYPES.h3;
}

/** Reads an endpoint from a live Arrow point, or from the text a saved map stores instead. */
export function getGeoArrowEndpoint(point: any): [number, number, number] {
  return typeof point === 'string'
    ? getGeoArrowPointCoords(point)
    : [point?.get(0), point?.get(1), point?.get(2) ?? 0];
}

export const arcPosAccessor =
  ({lat0, lng0, lat1, lng1, lat, lng, geoarrow0, geoarrow1}: ArcLayerColumnsConfig, columnMode) =>
  (dc: DataContainerInterface) => {
    switch (columnMode) {
      case COLUMN_MODE_GEOARROW:
        return d => {
          return [
            ...getGeoArrowEndpoint(dc.valueAt(d.index, geoarrow0.fieldIdx)),
            ...getGeoArrowEndpoint(dc.valueAt(d.index, geoarrow1.fieldIdx))
          ];
        };
      case COLUMN_MODE_NEIGHBORS:
        return d => {
          const startPos = maybeHexToGeo(dc, d, lat, lng);
          // only return source point if columnMode is COLUMN_MODE_NEIGHBORS

          return [
            startPos ? startPos[0] : dc.valueAt(d.index, lng.fieldIdx),
            startPos ? startPos[1] : dc.valueAt(d.index, lat.fieldIdx),
            0
          ];
        };
      default:
        // COLUMN_MODE_POINTS
        return d => {
          // lat or lng column could be hex column
          // we assume string value is hex and try to convert it to geo lat lng
          const startPos = maybeHexToGeo(dc, d, lat0, lng0);
          const endPos = maybeHexToGeo(dc, d, lat1, lng1);
          return [
            startPos ? startPos[0] : dc.valueAt(d.index, lng0.fieldIdx),
            startPos ? startPos[1] : dc.valueAt(d.index, lat0.fieldIdx),
            0,
            endPos ? endPos[0] : dc.valueAt(d.index, lng1.fieldIdx),
            endPos ? endPos[1] : dc.valueAt(d.index, lat1.fieldIdx),
            0
          ];
        };
    }
  };
export default class ArcLayer extends Layer {
  declare visConfigSettings: ArcLayerVisConfigSettings;
  declare config: ArcLayerConfig;
  declare meta: ArcLayerMeta;

  dataContainer: DataContainerInterface | null = null;
  geoArrowVector0: arrow.Vector | undefined = undefined;
  geoArrowVector1: arrow.Vector | undefined = undefined;

  /*
   * CPU filtering an arrow table by values and assembling a partial copy of the raw table is expensive
   * so we will use filteredIndex to create an attribute e.g. filteredIndex [0|1] for GPU filtering
   * in deck.gl layer, see: FilterArrowExtension in @kepler.gl/deckgl-layers.
   * Note that this approach can create visible lags in case of a lot of discarted geometry.
   */
  filteredIndex: Uint8ClampedArray | null = null;
  filteredIndexTrigger: number[] = [];

  constructor(props) {
    super(props);

    this.registerVisConfig({
      ...arcVisConfigs,
      ...targetArrowVisConfigs,
      ...endpointOpacityVisConfigs
    });
    this.getPositionAccessor = (dataContainer: DataContainerInterface) =>
      arcPosAccessor(this.config.columns, this.config.columnMode)(dataContainer);
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {name: 'color', label: 'Source color', type: 'color'},
      {name: 'targetColor', label: 'Target color', type: 'color'},
      {
        name: 'thickness',
        label: 'Stroke width',
        range: this.visConfigSettings.thickness.range,
        step: this.visConfigSettings.thickness.step
      },
      {
        name: 'targetArrowSize',
        label: 'Target arrow size',
        range: this.visConfigSettings.targetArrowSize.range,
        step: this.visConfigSettings.targetArrowSize.step
      }
    ];
    return props.filter(
      prop =>
        (prop.type !== 'color' || !this.config.colorField) &&
        (prop.name !== 'targetArrowSize' || this.config.visConfig.targetArrowEnabled)
    );
  }

  get type() {
    return 'arc';
  }

  get isAggregated() {
    return false;
  }

  get layerIcon() {
    return ArcLayerIcon;
  }

  get columnLabels(): Record<string, string> {
    return arcColumnLabels;
  }

  get columnPairs() {
    return this.defaultLinkColumnPairs;
  }

  get supportedColumnModes() {
    return SUPPORTED_COLUMN_MODES;
  }

  get visualChannels() {
    return {
      sourceColor: {
        ...super.visualChannels.color,
        property: 'color',
        key: 'sourceColor',
        accessor: 'getSourceColor',
        defaultValue: config => config.color
      },
      targetColor: {
        ...super.visualChannels.color,
        property: 'targetColor',
        key: 'targetColor',
        accessor: 'getTargetColor',
        defaultValue: config => config.visConfig.targetColor || config.color
      },
      size: {
        ...super.visualChannels.size,
        accessor: 'getWidth',
        property: 'stroke'
      }
    };
  }

  get columnValidators() {
    // if one of the lat or lng column is string type, we allow it
    // will try to pass it as hex
    return {
      lat0: (column, columns, allFields) => isH3Field(columns, allFields, 'lng0'),
      lng0: (column, columns, allFields) => isH3Field(columns, allFields, 'lat0'),
      lat1: (column, columns, allFields) => isH3Field(columns, allFields, 'lng1'),
      lng1: (column, columns, allFields) => isH3Field(columns, allFields, 'lat1'),
      lat: (column, columns, allFields) => isH3Field(columns, allFields, 'lng'),
      lng: (column, columns, allFields) => isH3Field(columns, allFields, 'lat')
    };
  }

  hasAllColumns() {
    const {columns} = this.config;
    if (this.config.columnMode === COLUMN_MODE_GEOARROW) {
      return this.hasColumnValue(columns.geoarrow0) && this.hasColumnValue(columns.geoarrow1);
    }
    if (this.config.columnMode === COLUMN_MODE_POINTS) {
      // TODO - this does not have access to allFields...
      // So we can't do the same validation as for the field errors
      const hasStart = this.hasColumnValue(columns.lat0) || this.hasColumnValue(columns.lng0);
      const hasEnd = this.hasColumnValue(columns.lat1) || this.hasColumnValue(columns.lng1);
      return hasStart && hasEnd;
    }
    const hasStart = this.hasColumnValue(columns.lat) || this.hasColumnValue(columns.lng);
    const hasNeibors = this.hasColumnValue(columns.neighbors);
    return hasStart && hasNeibors;
  }

  static findDefaultLayerProps({fieldPairs = []}: KeplerTable): {
    props: {color?: RGBColor; columns: ArcLayerColumnsConfig; label: string}[];
  } {
    if (fieldPairs.length < 2) {
      return {props: []};
    }

    const props: {
      color: RGBColor;
      columns: ArcLayerColumnsConfig;
      label: string;
    } = {
      color: hexToRgb(DEFAULT_LAYER_COLOR.tripArc),
      // connect the first two point layer with arc
      // @ts-expect-error separate types for point / neighbor columns
      columns: {
        lat0: fieldPairs[0].pair.lat,
        lng0: fieldPairs[0].pair.lng,
        lat1: fieldPairs[1].pair.lat,
        lng1: fieldPairs[1].pair.lng
      },
      label: `${fieldPairs[0].defaultName} -> ${fieldPairs[1].defaultName} arc`
    };

    return {props: [props]};
  }

  getDefaultLayerConfig(props: LayerBaseConfigPartial) {
    const defaultLayerConfig = super.getDefaultLayerConfig(props);

    return {
      ...defaultLayerConfig,
      columnMode: props?.columnMode ?? DEFAULT_COLUMN_MODE
    };
  }

  calculateDataAttributeForGeoArrow(
    {dataContainer, filteredIndex}: {dataContainer: ArrowDataContainer; filteredIndex: number[]},
    getPosition
  ) {
    this.filteredIndex = getFilteredIndex(
      dataContainer.numRows(),
      filteredIndex,
      this.filteredIndex
    );
    this.filteredIndexTrigger = filteredIndex;

    if (this.config.columnMode === COLUMN_MODE_GEOARROW) {
      this.geoArrowVector0 = dataContainer.getColumn(this.config.columns.geoarrow0.fieldIdx);
      this.geoArrowVector1 = dataContainer.getColumn(this.config.columns.geoarrow1.fieldIdx);
    } else {
      // generate columns compatible with geoarrow point extension
      // TODO remove excessive intermediate allocations
      this.geoArrowVector0 = createGeoArrowPointVector(dataContainer, d => {
        return getPosition(d).slice(0, 3);
      });
      this.geoArrowVector1 = createGeoArrowPointVector(dataContainer, d => {
        return getPosition(d).slice(3, 6);
      });
    }

    return dataContainer.getTable();
  }

  calculateDataAttributeForPoints(
    {filteredIndex}: {dataContainer: DataContainerInterface; filteredIndex: number[]},
    getPosition
  ) {
    const data: ArcLayerData[] = [];
    for (let i = 0; i < filteredIndex.length; i++) {
      const index = filteredIndex[i];
      const pos = getPosition({index});

      // if doesn't have point lat or lng, do not add the point
      // deck.gl can't handle position = null
      if (pos.every(Number.isFinite)) {
        data.push({
          index,
          sourcePosition: [pos[0], pos[1], pos[2]],
          targetPosition: [pos[3], pos[4], pos[5]]
        });
      }
    }
    return data;
  }

  calculateDataAttributeForPointNNeighbors(
    {
      dataContainer,
      filteredIndex
    }: {dataContainer: DataContainerInterface; filteredIndex: number[]},
    getPosition
  ) {
    const data: {index: number; sourcePosition: number[]; targetPosition: number[]}[] = [];
    for (let i = 0; i < filteredIndex.length; i++) {
      const index = filteredIndex[i];
      const pos = getPosition({index});
      // if doesn't have point lat or lng, do not add the point
      // deck.gl can't handle position = null
      if (pos.every(Number.isFinite)) {
        // push all neibors
        const neighborIdx = this.config.columns.neighbors.value
          ? dataContainer.valueAt(index, this.config.columns.neighbors.fieldIdx)
          : [];
        if (Array.isArray(neighborIdx)) {
          neighborIdx.forEach(idx => {
            // TODO prevent row materialization here
            const tPos = dataContainer.rowAsArray(idx) ? getPosition({index: idx}) : null;
            if (tPos && tPos.every(Number.isFinite)) {
              data.push({
                index,
                sourcePosition: [pos[0], pos[1], pos[2]],
                targetPosition: [tPos[0], tPos[1], tPos[2]]
              });
            }
          });
        }
      }
    }

    return data;
  }

  calculateDataAttribute({dataContainer, filteredIndex}: KeplerTable, getPosition) {
    const {columnMode} = this.config;

    // 1) COLUMN_MODE_GEOARROW - when we have a geoarrow point column
    // 2) COLUMN_MODE_POINTS + ArrowDataContainer > create geoarrow point column on the fly
    if (
      dataContainer instanceof ArrowDataContainer &&
      (columnMode === COLUMN_MODE_GEOARROW || columnMode === COLUMN_MODE_POINTS)
    ) {
      return this.calculateDataAttributeForGeoArrow({dataContainer, filteredIndex}, getPosition);
    }

    // we don't need these in non-Arrow modes atm.
    this.geoArrowVector0 = undefined;
    this.geoArrowVector1 = undefined;
    this.filteredIndex = null;

    // GeoArrow columns are plain rows after a saved map is loaded.
    if (columnMode === COLUMN_MODE_POINTS || columnMode === COLUMN_MODE_GEOARROW) {
      return this.calculateDataAttributeForPoints({dataContainer, filteredIndex}, getPosition);
    }
    return this.calculateDataAttributeForPointNNeighbors(
      {dataContainer, filteredIndex},
      getPosition
    );
  }

  formatLayerData(datasets, oldLayerData) {
    if (this.config.dataId === null) {
      return {};
    }
    const {gpuFilter, dataContainer} = datasets[this.config.dataId];
    const {data} = this.updateData(datasets, oldLayerData);
    const accessors = this.getAttributeAccessors({dataContainer});
    const isFilteredAccessor = (data: {index: number}) => {
      // for GeoArrow data is a buffer, so use objectInfo
      return this.filteredIndex ? this.filteredIndex[data.index] : 1;
    };

    return {
      data,
      getFilterValue: gpuFilter.filterValueAccessor(dataContainer)(),
      getFiltered: isFilteredAccessor,
      ...accessors
    };
  }
  /* eslint-enable complexity */

  updateLayerMeta(dataset: KeplerTable) {
    const {dataContainer} = dataset;

    this.dataContainer = dataContainer;

    // get bounds from arcs
    const getPosition = this.getPositionAccessor(dataContainer);

    const sBounds = this.getPointsBounds(dataContainer, d => {
      const pos = getPosition(d);
      return [pos[0], pos[1]];
    });

    let tBounds: number[] | null = [];
    if (
      this.config.columnMode === COLUMN_MODE_POINTS ||
      this.config.columnMode === COLUMN_MODE_GEOARROW
    ) {
      tBounds = this.getPointsBounds(dataContainer, d => {
        const pos = getPosition(d);
        return Number.isFinite(pos[3]) && Number.isFinite(pos[4]) ? [pos[3], pos[4]] : [];
      });
    } else {
      // when columnMode is neighbors, it reference the same collection of points
      tBounds = sBounds;
    }

    const bounds =
      tBounds && sBounds
        ? [
            Math.min(sBounds[0], tBounds[0]),
            Math.min(sBounds[1], tBounds[1]),
            Math.max(sBounds[2], tBounds[2]),
            Math.max(sBounds[3], tBounds[3])
          ]
        : sBounds || tBounds;

    this.updateMeta({bounds});
  }

  protected getEndpointOpacityProps(
    sourceColor: EndpointColorAccessor | undefined,
    targetColor: EndpointColorAccessor | undefined
  ) {
    const sourceOpacity = normalizeEndpointOpacity(this.config.visConfig.sourceOpacity);
    const targetOpacity = normalizeEndpointOpacity(this.config.visConfig.targetOpacity);
    // deck.gl already interpolates RGBA endpoint colors; keep the shared layer opacity
    // and multiply existing alpha (e.g. age styling) instead of replacing it.
    return {
      sourceOpacity,
      targetOpacity,
      getSourceColor: withEndpointOpacity(sourceColor, sourceOpacity, sourceOpacityColors),
      getTargetColor: withEndpointOpacity(targetColor, targetOpacity, targetOpacityColors)
    };
  }

  renderLayer(opts) {
    opts = this.getAgeStyledLayerProps(opts);
    const {data, gpuFilter, objectHovered, interactionConfig, dataset, mapState} = opts;
    const {sourceOpacity, targetOpacity, getSourceColor, getTargetColor} =
      this.getEndpointOpacityProps(data.getSourceColor, data.getTargetColor);
    const colorTriggers = this.getVisualChannelUpdateTriggers(opts);
    const updateTriggers = {
      getPosition: this.config.columns,
      getFilterValue: gpuFilter.filterValueUpdateTriggers,
      getFiltered: this.filteredIndexTrigger,
      ...colorTriggers,
      getSourceColor: {...colorTriggers.getSourceColor, sourceOpacity},
      getTargetColor: {...colorTriggers.getTargetColor, targetOpacity}
    };
    const widthScale = this.config.visConfig.thickness * PROJECTED_PIXEL_SIZE_MULTIPLIER;
    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const hoveredObject = this.hasHoveredObject(objectHovered);

    // In globe mode deck.gl is configured with a global `cull: true` to backface-
    // cull the globe surface. The arc is drawn as a billboarded triangle-strip
    // ribbon whose back-facing triangles then get culled too, making arcs partly
    // or fully invisible on the globe. Disable culling just for this layer so the
    // whole ribbon renders, without changing the global culling that the globe
    // surface relies on. Override the view's modern cullMode too; cull:false
    // alone is overwritten when luma applies the inherited cullMode:'back'.
    const isGlobeMode = Boolean(mapState?.globe?.enabled);
    const blendingParameters = mapState?.layerParameters ?? {};
    const globeParameters = isGlobeMode
      ? {parameters: {cull: false, cullMode: 'none' as const, ...blendingParameters}}
      : {};

    const useArrowLayer = Boolean(this.geoArrowVector0);

    let ArcLayerClass: typeof DeckArcLayer | typeof GeoArrowArcLayer = DeckArcLayer;
    let experimentalPropOverrides: {
      data?: arrow.Table;
      getSourcePosition?: arrow.Vector;
      getTargetPosition?: arrow.Vector;
    } = {};

    if (useArrowLayer) {
      ArcLayerClass = GeoArrowArcLayer;
      experimentalPropOverrides = {
        data: dataset.dataContainer.getTable(),
        getSourcePosition: this.geoArrowVector0,
        getTargetPosition: this.geoArrowVector1
      };
    }

    const arrowLayers = createTargetArrowLayers({
      layer: this,
      formattedData: data,
      defaultLayerProps,
      mapState,
      interactionConfig,
      greatCircle: isGlobeMode,
      height: 1,
      elevationScale: 1,
      getColor: getTargetColor,
      hoveredObject,
      highlightColor: opts.ageStyleHighlightColor ?? this.config.highlightColor
    });

    return [
      // @ts-expect-error
      new ArcLayerClass({
        ...defaultLayerProps,
        ...this.getBrushingExtensionProps(interactionConfig, 'source_target'),
        ...data,
        ...(getSourceColor ? {getSourceColor} : {}),
        ...(getTargetColor ? {getTargetColor} : {}),
        ...experimentalPropOverrides,
        ...globeParameters,
        widthScale,
        updateTriggers,
        extensions: [
          ...defaultLayerProps.extensions,
          brushingExtension,
          ...(useArrowLayer ? [arrowCPUFilterExtension] : [])
        ]
      }),
      // hover layer
      ...(hoveredObject
        ? [
            new DeckArcLayer({
              ...this.getDefaultHoverLayerProps(),
              ...globeParameters,
              visible: defaultLayerProps.visible,
              data: [hoveredObject],
              widthScale,
              getSourceColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
              getTargetColor: opts.ageStyleHighlightColor ?? this.config.highlightColor,
              getWidth: data.getWidth
            })
          ]
        : []),
      ...arrowLayers
    ];
  }

  hasHoveredObject(objectInfo: {index: number}) {
    if (
      this.geoArrowVector0 &&
      isLayerHoveredFromArrow(objectInfo, this.id) &&
      objectInfo.index >= 0 &&
      this.dataContainer
    ) {
      // objectInfo.index can point to data of arcs created in neighbor mode, so get index to source data.
      const hoveredObject = super.hasHoveredObject(objectInfo);
      return hoveredObject
        ? {
            index: hoveredObject.index,
            position: this.getPositionAccessor(this.dataContainer)({index: hoveredObject.index})
          }
        : null;
    }

    return super.hasHoveredObject(objectInfo);
  }

  getHoverData(
    object: {index: number} | arrow.StructRow | undefined,
    dataContainer: DataContainerInterface,
    fields: Field[],
    animationConfig: AnimationConfig,
    hoverInfo: {index: number}
  ) {
    // for arrow format, `object` is the Arrow row object Proxy,
    // and index is passed in `hoverInfo`.
    const index = this.geoArrowVector0 ? hoverInfo?.index : (object as {index: number}).index;
    if (index >= 0) {
      return dataContainer.row(index);
    }
    return null;
  }

  getLegendVisualChannels() {
    let channels: {[key: string]: VisualChannel} = this.visualChannels;
    if (channels.sourceColor?.field && this.config[channels.sourceColor.field]) {
      // Remove targetColor to avoid duplicate legend
      channels = {...channels};
      delete channels.targetColor;
    }
    return channels;
  }
}
