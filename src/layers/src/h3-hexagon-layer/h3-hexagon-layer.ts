// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import Layer, {
  LayerBaseConfig,
  LayerBaseConfigPartial,
  LayerColorConfig,
  LayerCoverageConfig,
  LayerSizeConfig
} from '../base-layer';
import {reliefSettings, ReliefConfig, buildRelief} from './relief';
import {getFilterDataFunc} from '../aggregation-layer';
import {BrushingExtension, DataFilterExtension} from '@deck.gl/extensions';
import {GeoJsonLayer, PolygonLayer, LineLayer} from '@deck.gl/layers';
import {H3HexagonLayer} from '@deck.gl/geo-layers';
import type {Feature} from 'geojson';
import {EnhancedColumnLayer} from '@kepler.gl/deckgl-layers';
import {
  getCentroid,
  idToPolygonGeo,
  h3IsValid,
  getHexFields,
  Centroid
} from '@kepler.gl/common-utils';
import {DataContainerInterface, createDataContainer} from '@kepler.gl/utils';
import {applyDefaultColorField} from '../layer-color-utils';
import H3HexagonLayerIcon from './h3-hexagon-layer-icon';
import {
  ALL_FIELD_TYPES,
  CHANNEL_SCALES,
  HIGHLIGH_COLOR_3D,
  DEFAULT_COLOR_UI,
  DEFAULT_TEXT_LABEL,
  LAYER_VIS_CONFIGS
} from '@kepler.gl/constants';

import {
  ColorRange,
  RGBColor,
  VisConfigBoolean,
  VisConfigColorRange,
  VisConfigNumber,
  VisConfigRange,
  Merge,
  LayerColumn
} from '@kepler.gl/types';
import {Datasets, KeplerTable} from '@kepler.gl/table';

import {getTextOffsetByRadius, formatTextLabelData} from '../layer-text-label';

export type HexagonIdLayerColumnsConfig = {
  hex_id: LayerColumn;
};

export type HexagonIdLayerVisConfigSettings = typeof reliefSettings & {
  opacity: VisConfigNumber;
  strokeOpacity: VisConfigNumber;
  colorRange: VisConfigColorRange;
  coverage: VisConfigNumber;
  enable3d: VisConfigBoolean;
  sizeRange: VisConfigRange;
  coverageRange: VisConfigRange;
  elevationScale: VisConfigNumber;
  enableElevationZoomFactor: VisConfigBoolean;
  fixedHeight: VisConfigBoolean;
  filled: VisConfigBoolean;
  outline: VisConfigBoolean;
  thickness: VisConfigNumber;
};

export type HexagonIdLayerVisConfig = ReliefConfig & {
  opacity: number;
  strokeOpacity: number;
  colorRange: ColorRange;
  coverage: number;
  enable3d: boolean;
  sizeRange: [number, number];
  coverageRange: [number, number];
  elevationScale: number;
  enableElevationZoomFactor: boolean;
  fixedHeight: boolean;
  filled: boolean;
  outline: boolean;
  thickness: number;
};

export type HexagonIdLayerVisualChannelConfig = LayerColorConfig &
  LayerSizeConfig &
  LayerCoverageConfig;
export type HexagonIdLayerConfig = Merge<
  LayerBaseConfig,
  {columns: HexagonIdLayerColumnsConfig; visConfig: HexagonIdLayerVisConfig}
> &
  HexagonIdLayerVisualChannelConfig;

export type HexagonIdLayerData = {index: number; id; centroid: Centroid};

const DEFAULT_LINE_SCALE_VALUE = 8;

export const hexIdRequiredColumns: ['hex_id'] = ['hex_id'];
export const hexIdAccessor =
  ({hex_id}: HexagonIdLayerColumnsConfig) =>
  (dc: DataContainerInterface) =>
  d =>
    dc.valueAt(d.index, hex_id.fieldIdx);

/** Accessor that tries to convert h3 indicies in decimal form to hex form */
export const hexIdExAccessor =
  ({hex_id}: HexagonIdLayerColumnsConfig) =>
  (dc: DataContainerInterface) =>
  d => {
    const value = dc.valueAt(d.index, hex_id.fieldIdx);
    if (h3IsValid(value)) {
      return value;
    }
    try {
      return BigInt(value).toString(16);
    } catch {
      return null;
    }
  };

export const defaultElevation = 500;
export const defaultCoverage = 1;

export const HexagonIdVisConfigs: typeof reliefSettings & {
  opacity: VisConfigNumber;
  strokeOpacity: VisConfigNumber;
  colorRange: 'colorRange';
  filled: VisConfigBoolean;
  outline: 'outline';
  strokeColor: 'strokeColor';
  strokeColorRange: 'strokeColorRange';
  thickness: 'thickness';
  coverage: 'coverage';
  enable3d: 'enable3d';
  sizeRange: 'elevationRange';
  coverageRange: 'coverageRange';
  elevationScale: 'elevationScale';
  enableElevationZoomFactor: 'enableElevationZoomFactor';
  fixedHeight: 'fixedHeight';
} = {
  ...reliefSettings,
  colorRange: 'colorRange',
  filled: {
    ...LAYER_VIS_CONFIGS.filled,
    defaultValue: true
  },
  opacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    label: 'Fill Opacity',
    range: [0, 1],
    property: 'opacity'
  },
  outline: 'outline',
  strokeColor: 'strokeColor',
  strokeColorRange: 'strokeColorRange',
  strokeOpacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    label: 'Stroke Opacity',
    range: [0, 1],
    property: 'strokeOpacity'
  },
  thickness: 'thickness',
  coverage: 'coverage',
  enable3d: 'enable3d',
  sizeRange: 'elevationRange',
  coverageRange: 'coverageRange',
  elevationScale: 'elevationScale',
  enableElevationZoomFactor: 'enableElevationZoomFactor',
  fixedHeight: 'fixedHeight'
};

const brushingExtension = new BrushingExtension();
const waterFilter = new DataFilterExtension({filterSize: 1});

// deck.gl's high-precision path only supports uniform coverage. Apply the
// coverage accessor to its polygon geometry while keeping its renderer selection.
class H3HexagonLayerWithCoverage extends H3HexagonLayer<
  HexagonIdLayerData & {color?: RGBColor},
  {getCoverage: number | ((object: HexagonIdLayerData) => number); reliefSurface?: boolean}
> {
  renderLayers() {
    const layer = super.renderLayers();
    const {getCoverage, reliefSurface, getElevation, elevationScale} = this.props;
    // The seabed is a sampled surface. Rendering columns down to the dataset
    // floor would reveal the submerged walls of islands even at sea level.
    if (
      reliefSurface &&
      layer instanceof EnhancedColumnLayer &&
      typeof getElevation === 'function'
    ) {
      return layer.clone({
        extruded: false,
        getPosition: (row, info) => [
          row.centroid[0],
          row.centroid[1],
          getElevation(row, info) * elevationScale
        ],
        updateTriggers: {
          ...layer.props.updateTriggers,
          getPosition: {...this.props.updateTriggers.getElevation, elevationScale}
        }
      });
    }
    if (!(layer instanceof PolygonLayer) || typeof getCoverage !== 'function') {
      return layer;
    }
    const {getPolygon, updateTriggers} = layer.props;
    if (typeof getPolygon !== 'function') {
      return layer;
    }

    return layer.clone({
      getPolygon: (object, objectInfo) => {
        const coverage = getCoverage(object);
        const polygon = getPolygon(object, objectInfo) as Float64Array;
        if (coverage === 1) {
          return polygon;
        }
        const [lng, lat] = object.centroid;
        for (let i = 0; i < polygon.length; i += 2) {
          // Keep dateline-crossing vertices on the same side as the cell center.
          const delta = polygon[i] - lng;
          const lngOffset = delta > 180 ? delta - 360 : delta < -180 ? delta + 360 : delta;
          polygon[i] = lng + lngOffset * coverage;
          polygon[i + 1] = lat + (polygon[i + 1] - lat) * coverage;
        }
        return polygon;
      },
      updateTriggers: {
        ...updateTriggers,
        // deck.gl compares trigger values shallowly; avoid nesting freshly created objects.
        getPolygon: {
          ...updateTriggers.getPolygon,
          ...this.props.updateTriggers.getCoverage
        }
      }
    });
  }
}

export default class HexagonIdLayer extends Layer {
  dataToFeature: {centroids: Centroid[]};

  declare config: HexagonIdLayerConfig;
  declare visConfigSettings: HexagonIdLayerVisConfigSettings;
  constructor(props) {
    super(props);
    this.dataToFeature = {centroids: []};
    this.registerVisConfig(HexagonIdVisConfigs);
    this.getPositionAccessor = (dataContainer: DataContainerInterface, dataset?: KeplerTable) => {
      const fieldType = dataset?.fields[this.config.columns.hex_id.fieldIdx].type;
      return fieldType === ALL_FIELD_TYPES.h3
        ? hexIdAccessor(this.config.columns)(dataContainer)
        : hexIdExAccessor(this.config.columns)(dataContainer);
    };
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {name: 'color', label: 'Fill color', type: 'color'},
      {name: 'strokeColor', label: 'Stroke color', type: 'color'},
      {
        name: 'thickness',
        label: 'Stroke width',
        range: this.visConfigSettings.thickness.range,
        step: this.visConfigSettings.thickness.step
      },
      {
        name: 'strokeOpacity',
        label: 'Stroke opacity',
        range: this.visConfigSettings.strokeOpacity.range,
        step: this.visConfigSettings.strokeOpacity.step
      },
      {
        name: 'coverage',
        label: 'Coverage',
        range: this.visConfigSettings.coverage.range,
        step: this.visConfigSettings.coverage.step
      },
      {
        name: 'elevationScale',
        label: 'Elevation scale',
        range: this.visConfigSettings.elevationScale.range,
        step: this.visConfigSettings.elevationScale.step
      }
    ];
    if (this.config.visConfig.shadedRelief && this.config.sizeField) {
      const {range, step, label} = reliefSettings.waterLevel;
      props.push({name: 'waterLevel', label: String(label), range, step});
    }
    return props.filter(
      prop =>
        (prop.name !== 'color' || (this.config.visConfig.filled && !this.config.colorField)) &&
        (prop.name !== 'strokeColor' ||
          (this.config.visConfig.outline && !this.config[this.visualChannels.strokeColor.field])) &&
        (!['thickness', 'strokeOpacity'].includes(prop.name) || this.config.visConfig.outline) &&
        (prop.name !== 'coverage' || !this.config.coverageField) &&
        (prop.name !== 'elevationScale' || this.config.visConfig.enable3d)
    );
  }

  get type(): 'hexagonId' {
    return 'hexagonId';
  }

  get name(): 'H3' {
    return 'H3';
  }

  get requiredLayerColumns() {
    return hexIdRequiredColumns;
  }

  get layerIcon() {
    // use hexagon layer icon for now
    return H3HexagonLayerIcon;
  }

  get visualChannels() {
    const visualChannels = super.visualChannels;
    return {
      color: {
        ...visualChannels.color,
        accessor: 'getFillColor',
        condition: config => config.visConfig.filled
      },
      strokeColor: {
        property: 'strokeColor',
        key: 'strokeColor',
        field: 'strokeColorField',
        scale: 'strokeColorScale',
        domain: 'strokeColorDomain',
        range: 'strokeColorRange',
        channelScaleType: CHANNEL_SCALES.color,
        accessor: 'getLineColor',
        condition: config => config.visConfig.outline,
        defaultValue: config => config.visConfig.strokeColor || config.color
      },
      size: {
        ...visualChannels.size,
        property: 'height',
        fixed: 'fixedHeight',
        accessor: 'getElevation',
        nullValue: 0,
        condition: config => config.visConfig.enable3d,
        defaultValue: defaultElevation
      },
      coverage: {
        property: 'coverage',
        field: 'coverageField',
        scale: 'coverageScale',
        domain: 'coverageDomain',
        range: 'coverageRange',
        key: 'coverage',
        channelScaleType: CHANNEL_SCALES.radius,
        accessor: 'getCoverage',
        nullValue: 0,
        defaultValue: defaultCoverage
      }
    };
  }

  setInitialLayerConfig(dataset: KeplerTable) {
    applyDefaultColorField(this, dataset);
    return this;
  }

  static findDefaultLayerProps({fields = [], dataContainer, label}: KeplerTable) {
    const hexFields = getHexFields(fields, dataContainer);
    if (!hexFields.length) {
      return {props: []};
    }

    return {
      props: hexFields.map(f => ({
        isVisible: true,
        // default layer name should be dataset name
        label,
        columns: {
          hex_id: {
            value: f.name,
            fieldIdx: fields.findIndex(fid => fid.name === f.name)
          }
        }
      }))
    };
  }

  getDefaultLayerConfig(props: LayerBaseConfigPartial) {
    const defaultLayerConfig = super.getDefaultLayerConfig(props);

    return {
      ...defaultLayerConfig,

      // add stroke color visual channel
      strokeColorField: null,
      strokeColorDomain: [0, 1],
      strokeColorScale: 'quantile',
      colorUI: {
        ...defaultLayerConfig.colorUI,
        strokeColorRange: DEFAULT_COLOR_UI
      },

      // add radius visual channel
      coverageField: null,
      coverageDomain: [0, 1],
      coverageScale: 'linear',

      // modify default textLabel anchor position to be appropriate for a hexagon shape
      textLabel: [
        {
          ...DEFAULT_TEXT_LABEL,
          anchor: 'middle'
        }
      ]
    };
  }

  calculateDataAttribute({filteredIndex}: KeplerTable, getHexId) {
    const data: HexagonIdLayerData[] = [];

    for (let i = 0; i < filteredIndex.length; i++) {
      const index = filteredIndex[i];
      const id = getHexId({index});
      const centroid = this.dataToFeature.centroids[index];

      if (centroid) {
        data.push({
          index,
          id,
          centroid
        });
      }
    }
    return data;
  }

  // TODO: fix complexity
  /* eslint-disable complexity */
  formatLayerData(datasets: Datasets, oldLayerData) {
    if (this.config.dataId === null) {
      return {};
    }

    const dataset = datasets[this.config.dataId];
    const {gpuFilter, dataContainer} = dataset;
    const getHexId = this.getPositionAccessor(dataContainer, dataset);
    const {data, triggerChanged} = this.updateData(datasets, oldLayerData);
    const accessors = this.getAttributeAccessors({dataContainer});
    const {textLabel} = this.config;

    // get all distinct characters in the text labels
    const textLabels = formatTextLabelData({
      textLabel,
      triggerChanged,
      oldLayerData,
      data,
      dataContainer
    });

    return {
      data,
      getHexId,
      getFilterValue: gpuFilter.filterValueAccessor(dataContainer)(),
      textLabels,
      getPosition: d => d.centroid,
      ...accessors
    };
  }
  /* eslint-enable complexity */

  updateLayerMeta(dataset: KeplerTable, getHexId) {
    const {dataContainer} = dataset;

    const centroids = dataContainer.map((d, index) => {
      const id = getHexId({index});
      if (!h3IsValid(id)) {
        return null;
      }
      // save a reference of centroids to dataToFeature
      // so we don't have to re calculate it again
      return getCentroid({id});
    }, true);

    const centroidsDataContainer = createDataContainer(centroids);

    const bounds = this.getPointsBounds(
      centroidsDataContainer,
      (d: any, dc: DataContainerInterface) => {
        return [dc.valueAt(d.index, 0), dc.valueAt(d.index, 1)];
      }
    );
    this.dataToFeature = {centroids};
    this.updateMeta({bounds});
  }

  // Optional readouts are resolved from frame values without changing the authored layer.
  getPresentationMetrics() {
    if (!this.config.visConfig.shadedRelief || !this.config.sizeField) return [];
    return [
      {id: 'waterLevel', label: 'Water level', property: 'waterLevel', unit: 'm'},
      {
        id: 'exposedCells',
        label: 'Exposed cells',
        property: 'waterLevel',
        thresholdField: this.config.sizeField.name
      }
    ];
  }

  private reliefCache?: {
    rows: HexagonIdLayerData[];
    field: string;
    revision: number;
    filters: string;
    result: ReturnType<typeof buildRelief>;
  };

  // Evaluate other filters once, leaving a GPU channel free for the animated threshold.
  private getRelief(rows: HexagonIdLayerData[], dataset: KeplerTable) {
    const field = this.config.sizeField!;
    const {gpuFilter, dataRevision: revision, dataContainer} = dataset;
    const {reliefHillshade, reliefShoreline} = this.config.visConfig;
    const filters = JSON.stringify([
      reliefHillshade,
      reliefShoreline,
      gpuFilter.filterValueUpdateTriggers,
      gpuFilter.filterRange
    ]);
    const cache = this.reliefCache;
    if (
      cache &&
      cache.rows === rows &&
      cache.field === field.name &&
      cache.revision === revision &&
      cache.filters === filters
    )
      return cache.result;
    const active = Object.values(gpuFilter.filterValueUpdateTriggers).some(
      trigger => trigger !== null
    );
    const selected = active
      ? rows.filter(
          getFilterDataFunc(gpuFilter.filterRange, gpuFilter.filterValueAccessor(dataContainer)())
        )
      : rows;
    const result = buildRelief(
      selected,
      row => dataContainer.valueAt(row.index, field.fieldIdx),
      reliefHillshade,
      reliefShoreline
    );
    this.reliefCache = {rows, field: field.name, revision, filters, result};
    return result;
  }

  renderLayer(opts) {
    opts = this.getAgeStyledLayerProps(opts);
    const {data, gpuFilter, objectHovered, mapState, interactionConfig} = opts;

    const zoomFactor = this.getZoomFactor(mapState);
    const eleZoomFactor = this.getElevationZoomFactor(mapState);
    const {config} = this;
    const {visConfig} = config;
    const updateTriggers = this.getVisualChannelUpdateTriggers(opts);

    const relief =
      visConfig.shadedRelief && config.sizeField && opts.dataset
        ? this.getRelief(data.data, opts.dataset)
        : null;
    // Animation interpolation produces fractional meters. Use the same
    // threshold as numeric readouts, including when seeking backwards.
    const level = visConfig.waterLevel;
    const h3HexagonLayerTriggers = {
      getHexagon: this.config.columns,
      getFillColor: updateTriggers.getFillColor,
      getLineColor: updateTriggers.getLineColor,
      getElevation: updateTriggers.getElevation,
      getCoverage: updateTriggers.getCoverage,
      getFilterValue: gpuFilter.filterValueUpdateTriggers
    };

    const columnLayerTriggers = {
      getCoverage: updateTriggers.getCoverage
    };

    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const hoveredObject = this.hasHoveredObject(objectHovered);

    // getPixelOffset with no radius
    const radiusScale = 1.0;
    const getRaidus = null;
    const getPixelOffset = getTextOffsetByRadius(radiusScale, getRaidus, mapState);

    const brushingProps = this.getBrushingExtensionProps(interactionConfig);
    const extensions = [...defaultLayerProps.extensions, brushingExtension];
    const sharedProps = {
      getFilterValue: data.getFilterValue,
      extensions,
      filterRange: defaultLayerProps.filterRange,
      visible: defaultLayerProps.visible,
      ...brushingProps
    };

    const coastHeight =
      relief && visConfig.enable3d && config.sizeDomain
        ? Number(
            this.getVisChannelScale(
              String(config.sizeScale),
              config.sizeDomain,
              visConfig.sizeRange,
              visConfig.fixedHeight
            )?.(0) ?? 0
          ) *
          visConfig.elevationScale *
          eleZoomFactor
        : 0;
    return [
      new H3HexagonLayerWithCoverage({
        ...defaultLayerProps,
        ...data,
        ...brushingProps,
        extensions,
        ...(relief
          ? {
              data: relief.cells,
              reliefSurface: visConfig.enable3d,
              getFillColor: cell => cell.color ?? config.color,
              getFilterValue: cell => cell.meters,
              filterRange: [level, Number.MAX_SAFE_INTEGER],
              extensions: [waterFilter, brushingExtension],
              material: false
            }
          : {}),
        wrapLongitude: false,

        filled: visConfig.filled,
        stroked: visConfig.outline,
        lineWidthScale: visConfig.thickness,

        getHexagon: (x: any) => x.id,

        // coverage
        coverage: config.coverageField ? 1 : visConfig.coverage,

        // highlight
        autoHighlight: visConfig.enable3d,
        highlightColor: HIGHLIGH_COLOR_3D,

        // elevation
        extruded: visConfig.enable3d,
        elevationScale: visConfig.elevationScale * eleZoomFactor,

        // render
        updateTriggers: h3HexagonLayerTriggers,
        _subLayerProps: {
          'hexagon-cell': {
            type: EnhancedColumnLayer,
            getCoverage: data.getCoverage,
            updateTriggers: columnLayerTriggers,
            strokeOpacity: visConfig.strokeOpacity
          }
        }
      }),
      ...(relief && visConfig.reliefShoreline
        ? [
            new LineLayer({
              id: this.id + '-coast',
              data: relief.coast,
              visible: defaultLayerProps.visible,
              opacity: visConfig.opacity,
              getSourcePosition: edge =>
                [edge.source[0], edge.source[1], coastHeight] as [number, number, number],
              getTargetPosition: edge =>
                [edge.target[0], edge.target[1], coastHeight] as [number, number, number],
              updateTriggers: {getSourcePosition: coastHeight, getTargetPosition: coastHeight},
              getColor: [255, 238, 183],
              getWidth: 0.85,
              wrapLongitude: true,
              pickable: false,
              parameters: {depthCompare: 'always', depthWriteEnabled: false}
            })
          ]
        : []),
      // hover layer
      ...(hoveredObject && !config.sizeField
        ? [
            new GeoJsonLayer({
              ...this.getDefaultHoverLayerProps(),
              visible: defaultLayerProps.visible,
              data: [idToPolygonGeo(hoveredObject)].filter(Boolean) as Feature[],
              getLineColor: opts.ageStyleHighlightColor ?? config.highlightColor,
              lineWidthScale: DEFAULT_LINE_SCALE_VALUE * zoomFactor,
              wrapLongitude: false
            })
          ]
        : []),
      // text label layer
      ...this.renderTextLabelLayer(
        {
          getPosition: data.getPosition,
          sharedProps,
          getPixelOffset,
          updateTriggers
        },
        opts
      )
    ];
  }
}
