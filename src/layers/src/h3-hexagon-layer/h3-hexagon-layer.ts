// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import Layer, {
  LayerBaseConfig,
  LayerBaseConfigPartial,
  LayerColorConfig,
  LayerCoverageConfig,
  LayerElevationOffsetConfig,
  LayerSizeConfig
} from '../base-layer';
import {getFilterDataFunc} from '../aggregation-layer';
import {h3Gradients, hillshadeColor} from './hillshade';
import {BrushingExtension} from '@deck.gl/extensions';
import {GeoJsonLayer, PolygonLayer} from '@deck.gl/layers';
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
import {getElevationOffsetChannel} from '../elevation-offset';
import {applyDefaultColorField} from '../layer-color-utils';
import H3HexagonLayerIcon from './h3-hexagon-layer-icon';
import {
  ALL_FIELD_TYPES,
  CHANNEL_SCALES,
  CULL_MODE,
  HIGHLIGH_COLOR_3D,
  DEFAULT_COLOR_UI,
  DEFAULT_TEXT_LABEL,
  LAYER_VIS_CONFIGS
} from '@kepler.gl/constants';

import {
  ColorRange,
  VisConfigBoolean,
  VisConfigColorRange,
  VisConfigNumber,
  VisConfigSelection,
  VisConfigRange,
  Merge,
  LayerColumn
} from '@kepler.gl/types';
import {Datasets, KeplerTable} from '@kepler.gl/table';

import {getTextOffsetByRadius, formatTextLabelData} from '../layer-text-label';

export type HexagonIdLayerColumnsConfig = {
  hex_id: LayerColumn;
};

export type HexagonIdLayerVisConfigSettings = {
  opacity: VisConfigNumber;
  strokeOpacity: VisConfigNumber;
  colorRange: VisConfigColorRange;
  coverage: VisConfigNumber;
  enable3d: VisConfigBoolean;
  sizeRange: VisConfigRange;
  coverageRange: VisConfigRange;
  elevationScale: VisConfigNumber;
  elevationOffset: VisConfigNumber;
  elevationOffsetRange: VisConfigRange;
  fixedElevation: VisConfigBoolean;
  enableElevationZoomFactor: VisConfigBoolean;
  fixedHeight: VisConfigBoolean;
  filled: VisConfigBoolean;
  outline: VisConfigBoolean;
  thickness: VisConfigNumber;
  hillshadeField: VisConfigSelection;
  hillshadeIntensity: VisConfigNumber;
  hillshadeAzimuth: VisConfigNumber;
};

export type HexagonIdLayerVisConfig = {
  opacity: number;
  strokeOpacity: number;
  colorRange: ColorRange;
  coverage: number;
  enable3d: boolean;
  sizeRange: [number, number];
  coverageRange: [number, number];
  elevationScale: number;
  elevationOffset: number;
  elevationOffsetRange: [number, number];
  fixedElevation: boolean;
  enableElevationZoomFactor: boolean;
  fixedHeight: boolean;
  filled: boolean;
  outline: boolean;
  thickness: number;
  hillshadeField: string;
  hillshadeIntensity: number;
  hillshadeAzimuth: number;
};

export type HexagonIdLayerVisualChannelConfig = LayerColorConfig &
  LayerSizeConfig &
  LayerCoverageConfig &
  LayerElevationOffsetConfig;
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

export const HexagonIdVisConfigs: {
  hillshadeField: VisConfigSelection;
  hillshadeIntensity: VisConfigNumber;
  hillshadeAzimuth: VisConfigNumber;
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
  elevationOffset: 'elevationOffset';
  elevationOffsetRange: 'elevationOffsetRange';
  fixedElevation: 'fixedElevation';
  enableElevationZoomFactor: 'enableElevationZoomFactor';
  fixedHeight: 'fixedHeight';
} = {
  // Experimental API/MCP only. An empty field leaves the fill unchanged.
  hillshadeField: {
    type: 'select',
    label: 'Experimental hillshade elevation (meters)',
    property: 'hillshadeField',
    group: 'height',
    defaultValue: '',
    options: []
  },
  hillshadeIntensity: {
    type: 'number',
    isRanged: false,
    label: 'Intensity',
    defaultValue: 1,
    range: [0, 2],
    step: 0.05,
    property: 'hillshadeIntensity',
    group: 'height'
  },
  hillshadeAzimuth: {
    type: 'number',
    isRanged: false,
    label: 'Light direction (°)',
    defaultValue: 315,
    range: [0, 360],
    step: 1,
    property: 'hillshadeAzimuth',
    group: 'height'
  },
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
  elevationOffset: 'elevationOffset',
  elevationOffsetRange: 'elevationOffsetRange',
  fixedElevation: 'fixedElevation',
  enableElevationZoomFactor: 'enableElevationZoomFactor',
  fixedHeight: 'fixedHeight'
};

const brushingExtension = new BrushingExtension();

// deck.gl's high-precision path only supports uniform coverage. Apply the
// coverage accessor to its polygon geometry while keeping its renderer selection.
class H3HexagonLayerWithCoverage extends H3HexagonLayer<
  HexagonIdLayerData,
  {
    getCoverage: number | ((object: HexagonIdLayerData) => number);
    getOffsetPosition?: (object: HexagonIdLayerData) => [number, number, number];
  }
> {
  static layerName = 'H3HexagonLayerWithCoverage';

  renderLayers() {
    const layer = super.renderLayers();
    const {getCoverage, getOffsetPosition, updateTriggers: triggers} = this.props;
    if (getOffsetPosition && layer instanceof EnhancedColumnLayer) {
      return layer.clone({
        getPosition: getOffsetPosition,
        updateTriggers: {
          ...layer.props.updateTriggers,
          getPosition: {...layer.props.updateTriggers.getPosition, ...triggers.getElevationOffset}
        }
      });
    }
    if (
      !(layer instanceof PolygonLayer) ||
      (!getOffsetPosition && typeof getCoverage !== 'function')
    ) {
      return layer;
    }
    const {getPolygon, updateTriggers} = layer.props;
    if (typeof getPolygon !== 'function') {
      return layer;
    }

    return layer.clone({
      ...(getOffsetPosition ? {positionFormat: 'XYZ' as const} : {}),
      getPolygon: (object, objectInfo) => {
        const coverage = typeof getCoverage === 'function' ? getCoverage(object) : 1;
        const polygon = getPolygon(object, objectInfo) as Float64Array;
        if (coverage === 1 && !getOffsetPosition) {
          return polygon;
        }
        const [lng, lat] = object.centroid;
        const z = getOffsetPosition?.(object)[2];
        const output = getOffsetPosition ? new Float64Array((polygon.length / 2) * 3) : polygon;
        for (let i = 0; i < polygon.length; i += 2) {
          // Keep dateline-crossing vertices on the same side as the cell center.
          const delta = polygon[i] - lng;
          const lngOffset = delta > 180 ? delta - 360 : delta < -180 ? delta + 360 : delta;
          const j = getOffsetPosition ? (i / 2) * 3 : i;
          output[j] = lng + lngOffset * coverage;
          if (getOffsetPosition) output[j + 2] = z ?? 0;
          output[j + 1] = lat + (polygon[i + 1] - lat) * coverage;
        }
        return output;
      },
      updateTriggers: {
        ...updateTriggers,
        // deck.gl compares trigger values shallowly; avoid nesting freshly created objects.
        getPolygon: {
          ...updateTriggers.getPolygon,
          ...triggers.getCoverage,
          ...(getOffsetPosition
            ? {...triggers.getElevationOffset, coverageDefault: triggers.getCoverage?.defaultValue}
            : {})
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
        name: 'elevationOffset',
        label: 'Elevation offset',
        range: this.visConfigSettings.elevationOffset.range,
        step: this.visConfigSettings.elevationOffset.step
      },
      {
        name: 'elevationScale',
        label: 'Elevation scale',
        range: this.visConfigSettings.elevationScale.range,
        step: this.visConfigSettings.elevationScale.step
      }
    ];
    return props.filter(
      prop =>
        (prop.name !== 'color' || (this.config.visConfig.filled && !this.config.colorField)) &&
        (prop.name !== 'strokeColor' ||
          (this.config.visConfig.outline && !this.config[this.visualChannels.strokeColor.field])) &&
        (!['thickness', 'strokeOpacity'].includes(prop.name) || this.config.visConfig.outline) &&
        (prop.name !== 'coverage' || !this.config.coverageField) &&
        (prop.name !== 'elevationOffset' || !this.config.elevationOffsetField) &&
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
      elevationOffset: getElevationOffsetChannel(),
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

      elevationOffsetField: null,
      elevationOffsetDomain: [0, 1],
      elevationOffsetScale: 'linear',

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
      dataContainer,
      // Multi-line labels above or below the feature grow away from it.
      collectLineCounts: true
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

  private gradientCache?: {
    rows: HexagonIdLayerData[];
    column: number;
    revision: number;
    container: DataContainerInterface;
    filters: string;
    slopes: ReturnType<typeof h3Gradients>;
  };
  private gradients(
    rows: HexagonIdLayerData[],
    dataset: KeplerTable,
    gpuFilter: KeplerTable['gpuFilter']
  ) {
    const {dataContainer: container, dataRevision: revision} = dataset;
    const field = dataset.fields.find(f => f.name === this.config.visConfig.hillshadeField);
    if (!field || (field.type !== 'integer' && field.type !== 'real')) return null;
    const column = field.fieldIdx;
    const triggers = gpuFilter.filterValueUpdateTriggers;
    const active = Object.values(triggers).some(Boolean);
    const filters = active ? JSON.stringify([triggers, gpuFilter.filterRange]) : '';
    const cached = this.gradientCache;
    if (
      cached &&
      cached.rows === rows &&
      cached.column === column &&
      cached.filters === filters &&
      cached.revision === revision &&
      cached.container === container
    )
      return cached.slopes;
    const passes = active
      ? getFilterDataFunc(gpuFilter.filterRange, gpuFilter.filterValueAccessor(container)())
      : undefined;
    const slopes = h3Gradients(passes ? rows.filter(passes) : rows, field.valueAccessor);
    this.gradientCache = {rows, column, revision, container, filters, slopes};
    return slopes;
  }

  renderLayer(opts) {
    opts = this.getAgeStyledLayerProps(opts);
    const {data, gpuFilter, objectHovered, mapState, interactionConfig} = opts;

    const zoomFactor = this.getZoomFactor(mapState);
    const eleZoomFactor = this.getElevationZoomFactor(mapState);
    const {config} = this;
    const {visConfig} = config;
    const slopes =
      visConfig.hillshadeField && visConfig.hillshadeIntensity && opts.dataset
        ? this.gradients(data.data, opts.dataset, gpuFilter)
        : null;
    const shade =
      slopes && hillshadeColor(visConfig.hillshadeAzimuth, visConfig.hillshadeIntensity);
    const updateTriggers = this.getVisualChannelUpdateTriggers(opts);

    // Offset moves the base in meters. Only extrusion uses the height multiplier.
    const offsetActive = Boolean(config.elevationOffsetField || visConfig.elevationOffset);
    const getOffsetPosition = offsetActive
      ? (row: HexagonIdLayerData): [number, number, number] => {
          const offset =
            typeof data.getElevationOffset === 'function'
              ? data.getElevationOffset(row)
              : data.getElevationOffset;
          return [row.centroid[0], row.centroid[1], Number.isFinite(offset) ? offset : 0];
        }
      : undefined;
    const h3HexagonLayerTriggers = {
      getElevationOffset: updateTriggers.getElevationOffset,
      getHexagon: this.config.columns,
      getFillColor: slopes
        ? {
            ...updateTriggers.getFillColor,
            slopes,
            azimuth: visConfig.hillshadeAzimuth,
            intensity: visConfig.hillshadeIntensity
          }
        : updateTriggers.getFillColor,
      getLineColor: updateTriggers.getLineColor,
      getElevation: {...updateTriggers.getElevation, enable3d: visConfig.enable3d},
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

    return [
      new H3HexagonLayerWithCoverage({
        ...defaultLayerProps,
        ...data,
        ...(offsetActive
          ? {
              getOffsetPosition,
              getElevation: visConfig.enable3d ? data.getElevation : 0
            }
          : {}),
        parameters: {
          ...defaultLayerProps.parameters,
          ...(offsetActive ? {depthMask: true} : {}),
          ...(visConfig.enable3d ? {cullMode: CULL_MODE.BACK} : {})
        },
        ...brushingProps,
        extensions,
        ...(shade && slopes
          ? {
              getFillColor: (cell, info) =>
                shade(
                  typeof data.getFillColor === 'function'
                    ? data.getFillColor(cell, info)
                    : data.getFillColor,
                  slopes.get(cell.id)
                )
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
        autoHighlight: visConfig.enable3d || offsetActive,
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
      // hover layer
      ...(hoveredObject && !offsetActive && !config.sizeField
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
          getPosition: getOffsetPosition ?? data.getPosition,
          sharedProps,
          getPixelOffset,
          updateTriggers: {...updateTriggers, getPosition: updateTriggers.getElevationOffset}
        },
        opts
      )
    ];
  }
}
