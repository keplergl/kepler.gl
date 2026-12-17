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
import {h3Gradients} from './hillshade';
import {getShoreline} from './water-level';
import {prepareThreshold} from '../value-threshold';
import {getFilterDataFunc} from '../aggregation-layer';
import {BrushingExtension} from '@deck.gl/extensions';
import {GeoJsonLayer, PolygonLayer, LineLayer, ArcLayer} from '@deck.gl/layers';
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
import {
  DataContainerInterface,
  createDataContainer,
  getLayerAnimatedConfig
} from '@kepler.gl/utils';
import {hillshadeColor, applyDefaultColorField} from '../layer-color-utils';
import H3HexagonLayerIcon from './h3-hexagon-layer-icon';
import {
  MAX_GPU_FILTERS,
  ALL_FIELD_TYPES,
  CHANNEL_SCALES,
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
  enableWaterLevel: VisConfigBoolean;
  waterLevel: VisConfigNumber;
  showShoreline: VisConfigBoolean;
  hillshade: VisConfigBoolean;
  hillshadeIntensity: VisConfigNumber;
  hillshadeAzimuth: VisConfigNumber;
  surface: VisConfigBoolean;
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

export type HexagonIdLayerVisConfig = {
  enableWaterLevel: boolean;
  waterLevel: number;
  showShoreline: boolean;
  hillshade: boolean;
  hillshadeIntensity: number;
  hillshadeAzimuth: number;
  surface: boolean;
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

export const HexagonIdVisConfigs: {
  enableWaterLevel: VisConfigBoolean;
  waterLevel: VisConfigNumber;
  showShoreline: VisConfigBoolean;
  hillshade: VisConfigBoolean;
  hillshadeIntensity: VisConfigNumber;
  hillshadeAzimuth: VisConfigNumber;
  surface: VisConfigBoolean;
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
  enableWaterLevel: {
    type: 'boolean',
    label: 'Water level',
    defaultValue: false,
    property: 'enableWaterLevel',
    group: 'height'
  },
  waterLevel: {
    type: 'number',
    isRanged: false,
    label: 'Water level (m)',
    defaultValue: 0,
    range: [-12000, 10000],
    step: 1,
    property: 'waterLevel',
    group: 'height'
  },
  showShoreline: {
    type: 'boolean',
    label: 'Present-day shoreline',
    defaultValue: false,
    property: 'showShoreline',
    group: 'height'
  },
  hillshade: {
    type: 'boolean',
    label: 'Hillshade',
    defaultValue: false,
    property: 'hillshade',
    group: 'height'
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
  surface: {
    type: 'boolean',
    defaultValue: false,
    label: 'Surface',
    property: 'surface',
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
  enableElevationZoomFactor: 'enableElevationZoomFactor',
  fixedHeight: 'fixedHeight'
};

const brushingExtension = new BrushingExtension();
function numericHeight(field: LayerSizeConfig['sizeField']) {
  return field?.type === 'integer' || field?.type === 'real';
}

function prepareElevation(rows: HexagonIdLayerData[], dataset: KeplerTable, column: number) {
  const read = dataset.fields[column].valueAccessor;
  const threshold = prepareThreshold(rows, read);
  let coastline: ReturnType<typeof getShoreline> | undefined;
  let visibleCoast: typeof coastline;
  let coastKey: string | undefined;
  return {
    ...threshold,
    shoreline(key: string, passes?: (row: HexagonIdLayerData) => boolean) {
      coastline ??= getShoreline(threshold.data, threshold.getFilterValue);
      if (!passes) return coastline;
      if (!visibleCoast || key !== coastKey) {
        visibleCoast = coastline.filter(edge => passes(edge.land) && passes(edge.sea));
        coastKey = key;
      }
      return visibleCoast;
    }
  };
}

// deck.gl's high-precision path only supports uniform coverage. Apply the
// coverage accessor to its polygon geometry while keeping its renderer selection.
class H3HexagonLayerWithCoverage extends H3HexagonLayer<
  HexagonIdLayerData,
  {getCoverage: number | ((object: HexagonIdLayerData) => number); surface?: boolean}
> {
  renderLayers() {
    const layer = super.renderLayers();
    const {getCoverage, surface, getElevation, elevationScale} = this.props;
    const height = (row, info) =>
      (typeof getElevation === 'function' ? getElevation(row, info) : getElevation) *
      elevationScale;
    // Keep individual cell tops at their scaled heights without drawing walls down to zero.
    const heightTriggers = {...this.props.updateTriggers.getElevation, elevationScale};
    if (surface && layer instanceof EnhancedColumnLayer) {
      return layer.clone({
        extruded: false,
        getPosition: (row, info) =>
          [...row.centroid, height(row, info)] as [number, number, number],
        updateTriggers: {
          ...layer.props.updateTriggers,
          getPosition: {...layer.props.updateTriggers.getPosition, ...heightTriggers}
        }
      });
    }
    if (!(layer instanceof PolygonLayer) || (!surface && typeof getCoverage !== 'function'))
      return layer;
    const {getPolygon, updateTriggers} = layer.props;
    if (typeof getPolygon !== 'function') {
      return layer;
    }

    return layer.clone({
      ...(surface ? {extruded: false, positionFormat: 'XYZ' as const} : {}),
      getPolygon: (object, objectInfo) => {
        const coverage = typeof getCoverage === 'function' ? getCoverage(object) : 1;
        const polygon = getPolygon(object, objectInfo) as Float64Array;
        if (coverage === 1 && !surface) {
          return polygon;
        }
        const [lng, lat] = object.centroid;
        const z = surface ? height(object, objectInfo) : 0;
        const output = surface ? new Float64Array((polygon.length / 2) * 3) : polygon;
        for (let i = 0; i < polygon.length; i += 2) {
          // Keep dateline-crossing vertices on the same side as the cell center.
          const delta = polygon[i] - lng;
          const lngOffset = delta > 180 ? delta - 360 : delta < -180 ? delta + 360 : delta;
          const j = surface ? (i / 2) * 3 : i;
          output[j] = lng + lngOffset * coverage;
          if (surface) output[j + 2] = z;
          output[j + 1] = lat + (polygon[i + 1] - lat) * coverage;
        }
        return output;
      },
      updateTriggers: {
        ...updateTriggers,
        // deck.gl compares trigger values shallowly; avoid nesting freshly created objects.
        getPolygon: {
          ...updateTriggers.getPolygon,
          ...this.props.updateTriggers.getCoverage,
          ...(surface ? heightTriggers : {})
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
    if (this.config.visConfig.enableWaterLevel && numericHeight(this.config.sizeField)) {
      const {range, step, label} = this.visConfigSettings.waterLevel;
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
    filters: string,
    passes?: (row: HexagonIdLayerData) => boolean
  ) {
    const {dataContainer: container, dataRevision: revision} = dataset;
    const column = this.config.sizeField!.fieldIdx;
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
    const slopes = h3Gradients(
      passes ? rows.filter(passes) : rows,
      dataset.fields[column].valueAccessor
    );
    this.gradientCache = {rows, column, revision, container, filters, slopes};
    return slopes;
  }
  // Optional readouts are resolved from frame values without changing the authored layer.
  getPresentationMetrics() {
    if (
      !this.config.visConfig.enableWaterLevel ||
      !this.config.sizeField ||
      !numericHeight(this.config.sizeField)
    )
      return [];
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

  private waterCache?: {
    rows: HexagonIdLayerData[];
    field: number;
    container: DataContainerInterface;
    revision: number;
    result: ReturnType<typeof prepareElevation>;
    passes?: (row: HexagonIdLayerData) => boolean;
  };

  private waterCells(
    rows: HexagonIdLayerData[],
    dataset: KeplerTable,
    passes?: (row: HexagonIdLayerData) => boolean
  ) {
    const field = this.config.sizeField!.fieldIdx;
    const {dataRevision: revision, dataContainer: container} = dataset;
    const cache = this.waterCache;
    if (
      !cache ||
      cache.rows !== rows ||
      cache.container !== container ||
      cache.field !== field ||
      cache.revision !== revision
    ) {
      this.waterCache = {
        rows,
        container,
        field,
        revision,
        result: prepareElevation(rows, dataset, field)
      };
    }
    this.waterCache!.passes = passes;
    return this.waterCache!.result;
  }

  getHoverData(...args: Parameters<Layer['getHoverData']>) {
    const [object, container, , , info] = args;
    const {visConfig, sizeField} = this.config;
    if (object && visConfig.enableWaterLevel && sizeField && numericHeight(sizeField)) {
      // A pinned pick can outlive both a filter change and a water-level keyframe.
      const level =
        getLayerAnimatedConfig(this, info?.animationTimeMs).visConfig?.waterLevel ??
        visConfig.waterLevel;
      const cache = this.waterCache;
      if (cache && cache.container === container && cache.field === sizeField.fieldIdx) {
        if (
          !cache.result.includes(object, Number(level)) ||
          (cache.passes && !cache.passes(object))
        )
          return null;
      } else {
        const raw = container.valueAt(object.index, sizeField.fieldIdx);
        const value = typeof raw === 'bigint' ? Number(raw) : raw;
        if (!Number.isFinite(value) || value < Number(level)) return null;
      }
    }
    return super.getHoverData(...args);
  }

  renderLayer(opts) {
    opts = this.getAgeStyledLayerProps(opts);
    const {data, gpuFilter, objectHovered, mapState, interactionConfig} = opts;

    const zoomFactor = this.getZoomFactor(mapState);
    const eleZoomFactor = this.getElevationZoomFactor(mapState);
    const {config} = this;
    const {visConfig} = config;
    const updateTriggers = this.getVisualChannelUpdateTriggers(opts);

    const elevation =
      (visConfig.enableWaterLevel || visConfig.hillshade) && numericHeight(config.sizeField)
        ? (opts.dataset as KeplerTable)
        : undefined;
    const triggers = gpuFilter.filterValueUpdateTriggers;
    const active = elevation && Object.values(triggers).some(Boolean);
    const filterKey = active ? JSON.stringify([triggers, gpuFilter.filterRange]) : '';
    const readFilter =
      active && elevation ? gpuFilter.filterValueAccessor(elevation.dataContainer)() : undefined;
    const passes = readFilter ? getFilterDataFunc(gpuFilter.filterRange, readFilter) : undefined;
    const water =
      elevation && visConfig.enableWaterLevel
        ? this.waterCells(data.data, elevation, passes)
        : null;
    const slopes =
      elevation && visConfig.hillshade
        ? this.gradients(data.data, elevation, filterKey, passes)
        : null;

    // Keep the existing extension and attribute width for both cells and labels.
    // If all channels are occupied, fold dataset membership into the rank.
    const available = water ? Object.values(triggers).indexOf(null) : -1;
    const channel = Math.max(0, available);
    const filterTriggers = water
      ? {...triggers, channel, water: water.rank, fallback: available < 0 ? filterKey : null}
      : triggers;
    const shade = hillshadeColor(visConfig.hillshadeAzimuth, visConfig.hillshadeIntensity);
    const h3HexagonLayerTriggers = {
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
      getElevation: updateTriggers.getElevation,
      getCoverage: updateTriggers.getCoverage,
      getFilterValue: filterTriggers
    };

    const columnLayerTriggers = {
      getCoverage: updateTriggers.getCoverage
    };

    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const hoveredObject = this.hasHoveredObject(objectHovered);
    const showHover =
      hoveredObject &&
      (water
        ? !visConfig.enable3d &&
          water.includes(hoveredObject, visConfig.waterLevel) &&
          (!passes || passes(hoveredObject))
        : !visConfig.enable3d || !config.sizeField);

    // getPixelOffset with no radius
    const radiusScale = 1.0;
    const getRaidus = null;
    const getPixelOffset = getTextOffsetByRadius(radiusScale, getRaidus, mapState);

    const brushingProps = this.getBrushingExtensionProps(interactionConfig);
    const extensions = [...defaultLayerProps.extensions, brushingExtension];
    const renderData = water
      ? {
          ...data,
          data: water.data,
          getFilterValue: (row: HexagonIdLayerData) => {
            const values =
              available >= 0 && readFilter ? readFilter(row) : Array(MAX_GPU_FILTERS).fill(0);
            values[channel] = available < 0 && passes && !passes(row) ? -1 : water.rank(row);
            return values;
          }
        }
      : data;
    const waterProps = water
      ? {
          filterRange: Array.from({length: MAX_GPU_FILTERS}, (_, i) =>
            i === channel
              ? water.range(visConfig.waterLevel)
              : available < 0
              ? [0, 0]
              : gpuFilter.filterRange[i]
          )
        }
      : null;
    const sharedProps = {
      getFilterValue: renderData.getFilterValue,
      extensions,
      filterRange: defaultLayerProps.filterRange,
      visible: defaultLayerProps.visible,
      ...brushingProps,
      ...waterProps
    };

    const coastHeight =
      water && visConfig.showShoreline && visConfig.enable3d && config.sizeDomain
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
    const coastColor: [number, number, number] = [255, 238, 183];
    const coastProps = {
      data: water && visConfig.showShoreline ? water.shoreline(filterKey, passes) : [],
      visible: defaultLayerProps.visible,
      opacity: visConfig.opacity,
      getSourcePosition: ({source}) => [...source, coastHeight] as [number, number, number],
      getTargetPosition: ({target}) => [...target, coastHeight] as [number, number, number],
      updateTriggers: {getSourcePosition: coastHeight, getTargetPosition: coastHeight},
      getWidth: 0.85,
      wrapLongitude: true,
      pickable: false
    };
    return [
      new H3HexagonLayerWithCoverage({
        ...defaultLayerProps,
        ...renderData,
        ...(slopes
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
        ...brushingProps,
        extensions,
        ...waterProps,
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
        surface: visConfig.enable3d && visConfig.surface,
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
      ...(water && visConfig.showShoreline
        ? [
            mapState.globe?.enabled
              ? new ArcLayer({
                  ...coastProps,
                  id: this.id + '-coast-globe',
                  greatCircle: true,
                  getHeight: 0,
                  getSourceColor: coastColor,
                  getTargetColor: coastColor,
                  parameters: {cullMode: 'none', ...mapState.layerParameters}
                })
              : new LineLayer({
                  ...coastProps,
                  id: this.id + '-coast',
                  getColor: coastColor,
                  parameters: {
                    ...mapState.layerParameters,
                    depthCompare: 'always',
                    depthWriteEnabled: false
                  }
                })
          ]
        : []),
      // hover layer
      ...(showHover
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
          updateTriggers: {...updateTriggers, getFilterValue: filterTriggers}
        },
        water ? {...opts, data: renderData} : opts
      )
    ];
  }
}
