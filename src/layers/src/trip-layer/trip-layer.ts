// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import memoize from 'es-toolkit/compat/memoize';
import uniq from 'es-toolkit/compat/uniq';
import {interpolateArray} from 'd3-interpolate';
import Layer, {LayerBaseConfig, defaultGetFieldValue, VisualChannelField} from '../base-layer';
import {TripsLayer as DeckGLTripsLayer} from '@deck.gl/geo-layers';
import {Matrix4, Quaternion} from '@math.gl/core';
import {lngLatToWorld} from '@math.gl/web-mercator';

import {
  CHANNEL_SCALES,
  GEOJSON_FIELDS,
  PROJECTED_PIXEL_SIZE_MULTIPLIER,
  SCALE_TYPES,
  LAYER_VIS_CONFIGS,
  PROPERTY_GROUPS,
  DEFAULT_TEXT_LABEL,
  CUSTOM_SCENEGRAPH_MODEL_ID,
  TRIP_LAYER_SCENEGRAPH_MODELS
} from '@kepler.gl/constants';
import TripLayerIcon from './trip-layer-icon';
import {
  countExtraLines,
  formatTextLabelData,
  getMultilinePointOffset,
  getTextLabelFieldTrigger,
  getTextLabelFields,
  getTextLabelValue,
  mapTextLabelField,
  getTextOffsetByRadius
} from '../layer-text-label';

import {
  getGeojsonDataMaps,
  getGeojsonBounds,
  getGeojsonFeatureTypes,
  GeojsonDataMaps,
  detectTableColumns,
  groupColumnsAsGeoJson,
  applyFiltersToTableColumns
} from '../geojson-layer/geojson-utils';

import {
  getAnimationDomainFromTimestamps,
  isTripGeoJsonField,
  parseTripGeoJsonTimestamp,
  getTripLongitude,
  createTripTrailsSelector,
  getTripVertexAccessor,
  TRIP_SEGMENT,
  tripLongitudeOffset
} from './trip-utils';
import TripInfoModalFactory from './trip-info-modal';
import {bisectRight} from 'd3-array';
import {
  ColorRange,
  Field,
  Merge,
  VisConfigColorRange,
  VisConfigNumber,
  VisConfigInput,
  VisConfigBoolean,
  VisConfigRange,
  LayerColumn,
  LayerTextLabel,
  AnimationConfig,
  RGBColor
} from '@kepler.gl/types';
import {default as KeplerTable, Datasets, type GpuFilter} from '@kepler.gl/table';
import {DataContainerInterface} from '@kepler.gl/utils';
import {notNullorUndefined} from '@kepler.gl/common-utils';
import {ScenegraphLayer as DeckScenegraphLayer} from '@deck.gl/mesh-layers';
import {fetchGltf} from '../scenegraph-layer/scenegraph-layer';
import type {Feature, LineString} from 'geojson';

export type TripLayerVisConfigSettings = {
  opacity: VisConfigNumber;
  thickness: VisConfigNumber;
  colorRange: VisConfigColorRange;
  trailLength: VisConfigNumber;
  useShortestPath: VisConfigBoolean;
  sizeScale: VisConfigNumber;
  adjustRoll: VisConfigNumber;
  adjustPitch: VisConfigNumber;
  adjustYaw: VisConfigNumber;
  sizeRange: VisConfigRange;
  scenegraphCustomModelUrl: VisConfigInput;
};

export type TripLayerColumnsConfig = {
  geojson: LayerColumn;
  timestamp?: LayerColumn;
};

export type TripLayerVisConfig = {
  opacity: number;
  thickness: number;
  colorRange: ColorRange;
  trailLength: number;
  sizeRange: [number, number];
  billboard: boolean;
  fadeTrail: boolean;
  useShortestPath: boolean;
  sizeScale: number;
  adjustRoll: number;
  adjustPitch: number;
  adjustYaw: number;
  invertRoll: boolean;
  invertPitch: boolean;
  invertYaw: boolean;
  fixedRoll: boolean;
  fixedPitch: boolean;
  fixedYaw: boolean;
  scenegraphEnabled: boolean;
  scenegraph: string;
  scenegraphColor: RGBColor;
  scenegraphColorEnabled: boolean;
  scenegraphUseTrailColor: boolean;
  scenegraphCustomModelUrl: string;
};

export type TripLayerConfig = Merge<
  LayerBaseConfig,
  {
    columns: TripLayerColumnsConfig;
    visConfig: TripLayerVisConfig;
    colorField?: VisualChannelField;
    rollField: VisualChannelField;
    rollDomain: [number, number];
    rollScale: string;
    pitchField: VisualChannelField;
    pitchDomain: [number, number];
    pitchScale: string;
    yawField: VisualChannelField;
    yawDomain: [number, number];
    yawScale: string;
  }
>;

export type TripLayerMeta = {
  getFeature: any;
};

const zoomFactorValue = 8;

export const defaultThickness = 0.5;
export const defaultLineWidth = 1;

const SCENEGRAPH_DEFAULT_COLOR = [255, 255, 255];
const SCENEGRAPH_DEFAULT_TRANSITION = [0, 0, 0];
const SCENEGRAPH_DEFAULT_SIZE_SCALE = 5;

export const tripVisConfigs: {
  opacity: 'opacity';
  thickness: VisConfigNumber;
  colorRange: 'colorRange';
  trailLength: 'trailLength';
  fadeTrail: 'fadeTrail';
  useShortestPath: VisConfigBoolean;
  billboard: 'billboard';
  sizeRange: 'strokeWidthRange';
  sizeScale: VisConfigNumber;
  scenegraph: 'scenegraph';
  scenegraphEnabled: 'scenegraphEnabled';
  scenegraphColorEnabled: 'scenegraphColorEnabled';
  scenegraphUseTrailColor: 'scenegraphUseTrailColor';
  scenegraphColor: 'scenegraphColor';
  scenegraphCustomModelUrl: 'scenegraphCustomModelUrl';
  adjustRoll: VisConfigNumber;
  adjustPitch: VisConfigNumber;
  adjustYaw: VisConfigNumber;
  invertRoll: VisConfigBoolean;
  invertPitch: VisConfigBoolean;
  invertYaw: VisConfigBoolean;
  fixedRoll: VisConfigBoolean;
  fixedPitch: VisConfigBoolean;
  fixedYaw: VisConfigBoolean;
} = {
  opacity: 'opacity',
  thickness: {
    type: 'number',
    defaultValue: defaultThickness,
    label: 'Stroke Width',
    isRanged: false,
    range: [0, 100],
    step: 0.01,
    focusRange: [0, 1],
    focusWeight: 0.2,
    group: 'stroke',
    property: 'thickness'
  },
  colorRange: 'colorRange',
  trailLength: 'trailLength',
  fadeTrail: 'fadeTrail',
  useShortestPath: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.useShortestPath',
    description: 'layerVisConfigs.useShortestPathDescription',
    group: PROPERTY_GROUPS.stroke,
    property: 'useShortestPath'
  },
  billboard: 'billboard',
  sizeRange: 'strokeWidthRange',
  sizeScale: {
    ...LAYER_VIS_CONFIGS.sizeScale,
    label: 'layerVisConfigs.adjustSize',
    description: 'layerVisConfigs.adjustSizeDescription',
    defaultValue: 1,
    isRanged: false,
    range: [-10, 10],
    step: 0.1
  },
  scenegraph: 'scenegraph',
  scenegraphEnabled: 'scenegraphEnabled',
  scenegraphColorEnabled: 'scenegraphColorEnabled',
  scenegraphUseTrailColor: 'scenegraphUseTrailColor',
  scenegraphColor: 'scenegraphColor',
  scenegraphCustomModelUrl: 'scenegraphCustomModelUrl',
  adjustRoll: {
    ...LAYER_VIS_CONFIGS.angle,
    property: 'adjustRoll',
    label: 'layerVisConfigs.adjustRoll',
    range: [-180, +180]
  },
  adjustPitch: {
    ...LAYER_VIS_CONFIGS.angle,
    property: 'adjustPitch',
    label: 'layerVisConfigs.adjustPitch',
    range: [-180, +180]
  },
  adjustYaw: {
    ...LAYER_VIS_CONFIGS.angle,
    property: 'adjustYaw',
    label: 'layerVisConfigs.adjustYaw',
    range: [-180, +180]
  },
  invertRoll: {
    property: 'invertRoll',
    label: 'Invert Roll',
    type: 'boolean',
    defaultValue: false,
    group: PROPERTY_GROUPS.angle
  },
  invertPitch: {
    property: 'invertPitch',
    label: 'Invert Pitch',
    type: 'boolean',
    defaultValue: false,
    group: PROPERTY_GROUPS.angle
  },
  invertYaw: {
    property: 'invertYaw',
    label: 'Invert Yaw',
    type: 'boolean',
    defaultValue: false,
    group: PROPERTY_GROUPS.angle
  },
  fixedRoll: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.fixedRoll',
    description: 'layerVisConfigs.fixedRollDescription',
    group: PROPERTY_GROUPS.angle,
    property: 'fixedRoll'
  },
  fixedPitch: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.fixedPitch',
    description: 'layerVisConfigs.fixedPitchDescription',
    group: PROPERTY_GROUPS.angle,
    property: 'fixedPitch'
  },
  fixedYaw: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.fixedYaw',
    description: 'layerVisConfigs.fixedYawDescription',
    group: PROPERTY_GROUPS.angle,
    property: 'fixedYaw'
  }
};

export const featureAccessor =
  ({geojson}: TripLayerColumnsConfig) =>
  (dc: DataContainerInterface) =>
  d =>
    dc.valueAt(d.index, geojson.fieldIdx);
export const featureResolver = ({geojson}: TripLayerColumnsConfig) => geojson.fieldIdx;
const getTableModeFieldValue = (field, data) => {
  let rv;
  if (typeof data === 'function') {
    rv = data(field);
  } else {
    rv = defaultGetFieldValue(field, data);
  }
  return rv;
};

type DatumForFeatureByTime = {
  idx: number;
  coords: any;
  datum: any[] | null;
  advancement?: any;
  useShortestPath?: boolean;
  prevDatum?: any;
};

export const COLUMN_MODE_GEOJSON = 'geojson';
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
    requiredColumns: ['id', 'lat', 'lng', 'timestamp'],
    optionalColumns: ['altitude']
  }
];
const DEFAULT_COLUMN_MODE = COLUMN_MODE_GEOJSON;

export default class TripLayer extends Layer {
  declare visConfigSettings: TripLayerVisConfigSettings;
  declare config: TripLayerConfig;
  declare meta: TripLayerMeta;
  declare dataContainer: DataContainerInterface | null;

  dataToFeature: GeojsonDataMaps;
  dataToTimeStamp: any[];
  private getTripTrails = createTripTrailsSelector();
  private _filteredTimestamps = new WeakMap<Feature, number[]>();
  getFeature: (columns: TripLayerColumnsConfig) => (dataContainer: DataContainerInterface) => any;
  _layerInfoModal: Record<string, () => JSX.Element>;

  constructor(props) {
    super(props);

    this.dataToFeature = [];
    this.dataToTimeStamp = [];
    this.dataContainer = null;
    this.registerVisConfig(tripVisConfigs);
    this.getFeature = memoize(featureAccessor, featureResolver);
    this._layerInfoModal = {
      [COLUMN_MODE_TABLE]: TripInfoModalFactory(COLUMN_MODE_TABLE),
      [COLUMN_MODE_GEOJSON]: TripInfoModalFactory(COLUMN_MODE_GEOJSON)
    };
  }

  get supportedColumnModes() {
    return SUPPORTED_COLUMN_MODES;
  }

  static get type(): 'trip' {
    return 'trip';
  }
  get animatableProps(): readonly LayerAnimatableProp[] {
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {name: 'color', label: 'Trail color', type: 'color'},
      {name: 'scenegraphColor', label: 'Model color', type: 'color'},
      {
        name: 'thickness',
        label: 'Stroke width',
        range: this.visConfigSettings.thickness.range,
        step: this.visConfigSettings.thickness.step
      },
      {
        name: 'trailLength',
        label: 'Trail length',
        range: this.visConfigSettings.trailLength.range,
        step: this.visConfigSettings.trailLength.step
      },
      {
        name: 'sizeScale',
        label: 'Model size',
        range: this.visConfigSettings.sizeScale.range,
        step: this.visConfigSettings.sizeScale.step
      },
      {
        name: 'adjustRoll',
        label: 'Model roll',
        range: this.visConfigSettings.adjustRoll.range,
        step: this.visConfigSettings.adjustRoll.step
      },
      {
        name: 'adjustPitch',
        label: 'Model pitch',
        range: this.visConfigSettings.adjustPitch.range,
        step: this.visConfigSettings.adjustPitch.step
      },
      {
        name: 'adjustYaw',
        label: 'Model yaw',
        range: this.visConfigSettings.adjustYaw.range,
        step: this.visConfigSettings.adjustYaw.step
      }
    ];
    return props.filter(
      prop =>
        (prop.name !== 'color' || !this.config.colorField) &&
        (!['sizeScale', 'adjustRoll', 'adjustPitch', 'adjustYaw', 'scenegraphColor'].includes(
          prop.name
        ) ||
          this.config.visConfig.scenegraphEnabled) &&
        (prop.name !== 'scenegraphColor' ||
          (this.config.visConfig.scenegraphColorEnabled &&
            !this.config.visConfig.scenegraphUseTrailColor))
    );
  }

  get type() {
    return TripLayer.type;
  }

  get name(): 'Trip' {
    return 'Trip';
  }

  get layerIcon() {
    return TripLayerIcon;
  }

  get columnPairs() {
    return this.defaultPointColumnPairs;
  }

  accessVSFieldValue(field, indexKey) {
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      return defaultGetFieldValue;
    }
    return getTableModeFieldValue;
  }

  get visualChannels() {
    const visualChannels = super.visualChannels;

    return {
      ...visualChannels,
      color: {
        ...visualChannels.color,
        accessor: 'getColor',
        nullValue: visualChannels.color.nullValue,
        getAttributeValue: config => d => d.properties.lineColor || config.color,
        defaultValue: config => config.color
      },
      size: {
        ...visualChannels.size,
        property: 'stroke',
        accessor: 'getWidth',
        condition: config => config.visConfig.stroked,
        nullValue: 0,
        getAttributeValue: () => d => d.properties.lineWidth ?? defaultLineWidth
      },
      adjustRoll: {
        fixed: 'fixedRoll',
        property: 'adjustRoll',
        accessor: 'getAdjustRoll',
        defaultValue: config => config.visConfig.adjustRoll,
        nullValue: 0,
        field: 'rollField',
        scale: 'rollScale',
        domain: 'rollDomain',
        range: 'rollRange',
        key: 'adjustRoll',
        channelScaleType: CHANNEL_SCALES.angle
      },
      adjustPitch: {
        fixed: 'fixedPitch',
        property: 'adjustPitch',
        accessor: 'getAdjustPitch',
        defaultValue: config => config.visConfig.adjustPitch,
        nullValue: 0,
        field: 'pitchField',
        scale: 'pitchScale',
        domain: 'pitchDomain',
        range: 'pitchRange',
        key: 'adjustPitch',
        channelScaleType: CHANNEL_SCALES.angle
      },
      adjustYaw: {
        fixed: 'fixedYaw',
        property: 'adjustYaw',
        accessor: 'getAdjustYaw',
        defaultValue: config => config.visConfig.adjustYaw,
        nullValue: 0,
        field: 'yawField',
        scale: 'yawScale',
        domain: 'yawDomain',
        range: 'yawRange',
        key: 'adjustYaw',
        channelScaleType: CHANNEL_SCALES.angle
      }
    };
  }

  get animationDomain() {
    return this.config.animation.domain;
  }

  get layerInfoModal() {
    return {
      [COLUMN_MODE_GEOJSON]: {
        id: 'iconInfo',
        template: this._layerInfoModal[COLUMN_MODE_GEOJSON],
        modalProps: {
          title: 'modal.tripInfo.title'
        }
      },
      [COLUMN_MODE_TABLE]: {
        id: 'iconInfo',
        template: this._layerInfoModal[COLUMN_MODE_TABLE],
        modalProps: {
          title: 'modal.tripInfo.titleTable'
        }
      }
    };
  }

  getPositionAccessor(dataContainer: DataContainerInterface) {
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      return this.getFeature(this.config.columns)(dataContainer);
    }
    return null;
  }

  static findDefaultLayerProps(
    {label, fields = [], dataContainer, id, fieldPairs = []}: KeplerTable,
    foundLayers?: any[]
  ) {
    const geojsonColumns = fields
      .filter(f => f.type === 'geojson' || f.type === 'geoarrow')
      .map(f => f.name);

    const defaultColumns = {
      geojson: uniq([...GEOJSON_FIELDS.geojson, ...geojsonColumns])
    };

    const geoJsonColumns = this.findDefaultColumnField(defaultColumns, fields);

    const tripGeojsonColumns = (geoJsonColumns || []).filter(col =>
      isTripGeoJsonField(dataContainer, fields[col.geojson.fieldIdx])
    );

    if (tripGeojsonColumns.length) {
      return {
        props: tripGeojsonColumns.map(columns => ({
          label: (typeof label === 'string' && label.replace(/\.[^/.]+$/, '')) || this.type,
          columns,
          isVisible: true,
          columnMode: COLUMN_MODE_GEOJSON
        })),

        // if a geojson layer is created from this column, delete it
        foundLayers: foundLayers?.filter(
          prop =>
            prop.type !== 'geojson' ||
            prop.dataId !== id ||
            !tripGeojsonColumns.find(c => prop.columns.geojson.name === c.geojson.name)
        )
      };
    }

    // Try to detect table columns (id/lat/lng/timestamp) for table column mode
    // This allows creating trip layers from tabular data without GeoJSON
    if (fieldPairs.length && fields.length) {
      // Default layer columns for table mode
      const defaultTableColumns = {
        id: {value: null, fieldIdx: -1},
        lat: {value: null, fieldIdx: -1},
        lng: {value: null, fieldIdx: -1},
        timestamp: {value: null, fieldIdx: -1},
        altitude: {value: null, fieldIdx: -1, optional: true},
        geojson: {value: null, fieldIdx: -1}
      };

      const tableColumns = detectTableColumns(
        {fields, fieldPairs} as KeplerTable,
        defaultTableColumns,
        'timestamp'
      );

      if (tableColumns) {
        // Found required columns for table mode
        return {
          props: [
            {
              label:
                tableColumns.label ||
                (typeof label === 'string' && label.replace(/\.[^/.]+$/, '')) ||
                this.type,
              columns: tableColumns.columns,
              isVisible: true,
              columnMode: COLUMN_MODE_TABLE
            }
          ],
          foundLayers
        };
      }
    }

    return {props: []};
  }

  getDefaultLayerConfig(props) {
    return {
      ...super.getDefaultLayerConfig(props),
      columnMode: props?.columnMode ?? DEFAULT_COLUMN_MODE,
      animation: {
        enabled: true,
        domain: null
      },
      textLabel: [
        {
          ...DEFAULT_TEXT_LABEL,
          backgroundColor: null
        }
      ],
      rollField: null,
      rollDomain: [0, 1],
      rollScale: SCALE_TYPES.linear,
      pitchField: null,
      pitchDomain: [0, 1],
      pitchScale: SCALE_TYPES.linear,
      yawField: null,
      yawDomain: [0, 1],
      yawScale: SCALE_TYPES.linear
    };
  }

  getHoverData(object, dataContainer: DataContainerInterface, fields, animationConfig) {
    object = object[TRIP_SEGMENT]?.object ?? object;
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      // index for dataContainer is saved to feature.properties
      return dataContainer.row(object.properties.index);
    }
    return this._findDatumForFeatureByTime(object, animationConfig)?.datum;
  }

  calculateDataAttribute(dataset: KeplerTable) {
    switch (this.config.columnMode) {
      case COLUMN_MODE_GEOJSON: {
        return (
          dataset.filteredIndex
            .map(i => this.dataToFeature[i])
            // TODO d can be BinaryFeatureCollection, fix logic
            .filter(d => d && (d as any).geometry?.type === 'LineString')
        );
      }

      case COLUMN_MODE_TABLE:
        return applyFiltersToTableColumns(dataset, this.dataToFeature);

      default:
        return [];
    }
  }

  private _formatTableColumnModeTextLabelData(textLabel: LayerTextLabel[], fields) {
    return textLabel.map((tl, i) => {
      if (!tl.field) {
        return {
          getText: null,
          characterSet: []
        };
      }

      const field = mapTextLabelField(tl.field, ({name}) => fields.find(fld => fld.name === name));
      if (!field) {
        return {
          getText: null,
          characterSet: []
        };
      }

      const getText = (f, animationConfig) => {
        const {datum} = this._findDatumForFeatureByTime(f, animationConfig);
        return getTextLabelValue(field, datum);
      };

      return {
        characterSet: 'auto',
        getText,
        updateTriggers: {
          getText: {
            field: getTextLabelFields(field)
              .map(({name}) => name)
              .join(),
            fieldDisplayName: getTextLabelFields(field)
              .map(({displayName}) => displayName)
              .join()
          }
        }
      };
    });
  }

  private _getTimestamps(feature: Feature<LineString, {index: number}>) {
    const {index} = feature.properties;
    const timestamps = this.dataToTimeStamp[index];
    const originalFeature = this.dataToFeature[index] as Feature<LineString, {index: number}>;
    if (
      !timestamps ||
      this.config.columnMode !== COLUMN_MODE_TABLE ||
      feature === originalFeature
    ) {
      return timestamps;
    }

    const cached = this._filteredTimestamps.get(feature);
    if (cached) return cached;

    // Filtering creates new features; cache their timestamps across animation frames.
    // Coordinate references preserve the ordering of the normalized source timestamps.
    const retainedCoordinates = new Set(feature.geometry.coordinates);
    const filteredTimestamps = timestamps.filter((_, i) =>
      retainedCoordinates.has(originalFeature.geometry.coordinates[i])
    );
    this._filteredTimestamps.set(feature, filteredTimestamps);
    return filteredTimestamps;
  }

  // Called from gpu-filter-utils.getFilterValueAccessor(), which passes
  // (dataContainer, feature, fieldIndex). The trip carries its own materialised
  // rows in properties.values, so the data container is not needed here.
  _getColumnModeValueAccessor = (dc, feature) => {
    return field => {
      if (field.fieldIdx === this.config.columns.timestamp?.fieldIdx) {
        return this._getTimestamps(feature);
      }
      return feature.properties.values.map(v => field.valueAccessor(v));
    };
  };

  formatLayerData(datasets: Datasets, oldLayerData) {
    const {dataId} = this.config;
    if (!notNullorUndefined(dataId)) {
      return oldLayerData;
    }
    const {dataContainer, gpuFilter, fields} = datasets[dataId];
    const {data, triggerChanged} = this.updateData(datasets, oldLayerData);
    const {textLabel} = this.config;

    let valueAccessor;
    let textLabels;
    switch (this.config.columnMode) {
      case COLUMN_MODE_GEOJSON: {
        valueAccessor = (dc: DataContainerInterface, f, fieldIndex: number) => {
          return fields[fieldIndex].valueAccessor({index: f.properties.index});
        };
        const textLabelAccessor = tl => dc => {
          const {field} = tl;
          if (!field) {
            return f => '';
          }
          return f => getTextLabelValue(field, {index: f.properties.index});
        };
        textLabels = formatTextLabelData({
          textLabel,
          triggerChanged,
          oldLayerData,
          data,
          dataContainer,
          textLabelAccessor
        });
        break;
      }
      case COLUMN_MODE_TABLE:
        valueAccessor = this._getColumnModeValueAccessor;
        textLabels = this._formatTableColumnModeTextLabelData(textLabel, fields);
        break;
      default:
        throw new Error(`Unsupported column mode: ${this.config.columnMode}`);
    }
    const indexAccessor = f => f.properties.index;
    // For GEOJSON mode, properties.index is the row index in the data container.
    // For TABLE mode, properties.index is the feature index (not a row index), so
    // read field values from the first row of the trip (properties.values) instead.
    let dataAccessor;
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      dataAccessor = dc => d => ({index: d.properties.index});
    } else {
      dataAccessor = () => d => d.properties.values[0];
    }
    const accessors = this.getAttributeAccessors({dataAccessor, dataContainer});
    const getFilterValue = gpuFilter.filterValueAccessor(dataContainer)(
      indexAccessor,
      valueAccessor
    );

    const hasVertexFilter =
      this.config.columnMode === COLUMN_MODE_TABLE &&
      Object.values(gpuFilter.filterValueUpdateTriggers).some(Boolean);

    return {
      data,
      getFilterValue,
      ...(hasVertexFilter && {
        getModelFilterValue: this._getModelFilterValueGetter(gpuFilter, dataContainer)
      }),
      getPath: d => d.geometry.coordinates,
      getTimestamps: d => this._getTimestamps(d),
      textLabels,
      ...accessors
    };
  }

  private _getModelFilterValueGetter(gpuFilter: GpuFilter, dataContainer: DataContainerInterface) {
    // A trail needs a value for each vertex. Each model instance only needs one value:
    // the playhead itself for the trip's timestamp, or the row it last reached for other fields.
    const getVertexFilterValue = gpuFilter.filterValueAccessor(dataContainer)(
      undefined,
      (_container, {feature, index, currentTime}) =>
        (field: Field) =>
          // A time filter synced with the layer timeline starts or ends exactly at the playhead,
          // so the timestamp of either neighboring row can fall outside of it.
          field.fieldIdx === this.config.columns.timestamp?.fieldIdx
            ? currentTime
            : field.valueAccessor(feature.properties.values[index])
    );

    return (feature, animationConfig: AnimationConfig) => {
      const {idx, advancement} = this._findDatumForFeatureByTime(feature, animationConfig, false);
      // The lookup returns the segment end. Trail segments are filtered by their start vertex,
      // so use the same row until the playhead reaches the end.
      const index = idx > 0 && advancement !== 1 ? idx - 1 : Math.max(0, idx);
      return getVertexFilterValue({feature, index, currentTime: animationConfig.currentTime});
    };
  }

  updateAnimationDomain(domain) {
    this.updateLayerConfig({
      animation: {
        ...this.config.animation,
        domain
      }
    });
  }

  updateLayerMeta(dataset: KeplerTable) {
    const {dataContainer} = dataset;
    let getFeature;
    let timestamps: ReturnType<typeof parseTripGeoJsonTimestamp>;
    if (this.config.columnMode === COLUMN_MODE_GEOJSON) {
      getFeature = this.getPositionAccessor(dataContainer);
      if (getFeature === this.meta.getFeature) {
        // TODO: revisit this after gpu filtering
        return;
      }
      this.dataToFeature = getGeojsonDataMaps(dataContainer, getFeature);
      timestamps = parseTripGeoJsonTimestamp(this.dataToFeature);
    } else {
      this.dataContainer = dataContainer;
      const dataToTimeStamp: number[][] = [];
      this.dataToFeature = groupColumnsAsGeoJson(
        dataContainer,
        this.config.columns,
        'timestamp',
        dataToTimeStamp
      );
      timestamps = {
        dataToTimeStamp,
        animationDomain: dataToTimeStamp.length
          ? getAnimationDomainFromTimestamps(dataToTimeStamp)
          : null
      };
    }

    const {dataToTimeStamp, animationDomain} = timestamps;

    this.dataToTimeStamp = dataToTimeStamp;
    this._filteredTimestamps = new WeakMap();
    this.updateAnimationDomain(animationDomain);

    // get bounds from features
    const bounds = getGeojsonBounds(this.dataToFeature);

    // keep a record of what type of geometry the collection has
    const featureTypes = getGeojsonFeatureTypes(this.dataToFeature);

    this.updateMeta({bounds, featureTypes, getFeature});
  }

  setInitialLayerConfig(dataset) {
    const {dataContainer} = dataset;
    if (!dataContainer.numRows()) {
      return this;
    }

    // defefaultLayerProps will automatically find geojson column
    // if not found, we try to set it to id / lat /lng /ts
    if (!this.config.columns.geojson.value) {
      // find columns from lat, lng, id, and ts
      const columnConfig = detectTableColumns(dataset, this.config.columns);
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
    return this;
  }

  // eslint-disable-next-line complexity
  renderLayer(opts) {
    const {data, gpuFilter, mapState, animationConfig} = opts;
    const {visConfig} = this.config;
    const zoomFactor = this.getZoomFactor(mapState);
    const isValidTime =
      animationConfig &&
      Array.isArray(animationConfig.domain) &&
      animationConfig.domain.every(Number.isFinite) &&
      Number.isFinite(animationConfig.currentTime);

    const {
      rollField,
      pitchField,
      yawField,
      visConfig: {
        sizeScale = SCENEGRAPH_DEFAULT_SIZE_SCALE,
        adjustRoll = 0,
        adjustPitch = 0,
        adjustYaw = 0,
        invertRoll,
        invertPitch,
        invertYaw
      }
    } = this.config;

    if (!isValidTime) {
      return [];
    }

    const domain0 = animationConfig.domain?.[0];

    const gpuFilterUpdateTriggers = {getFilterValue: gpuFilter.filterValueUpdateTriggers};
    const updateTriggers = {
      ...this.getVisualChannelUpdateTriggers(),
      getTimestamps: {
        columns: this.config.columns,
        domain0
      },
      ...gpuFilterUpdateTriggers
    };
    const baseLayerProps = this.getDefaultDeckLayerProps(opts);

    const billboardWidthFactor = visConfig.billboard ? PROJECTED_PIXEL_SIZE_MULTIPLIER : 1;

    const {useShortestPath} = visConfig;
    const globe = Boolean(mapState.globe?.enabled);
    const layerProps = {
      ...baseLayerProps,
      ...data,
      data: useShortestPath ? this.getTripTrails(data.data, globe) : data.data,
      // Globe paths already contain the grid vertices used by the timestamp and stroke accessors.
      ...(useShortestPath && globe && {_pathType: 'open' as const}),
      getPath: d => {
        const path = d[TRIP_SEGMENT]?.path;
        return globe && path ? path.flatMap(([x, y, z]) => [x, y, z]) : path ?? data.getPath(d);
      },
      getTimestamps: d => {
        const times = data.getTimestamps(d[TRIP_SEGMENT]?.object ?? d) || [];
        const path = d[TRIP_SEGMENT]?.path;
        if (!path) return times.map(ts => ts - domain0);
        return path.map(([, , , vertex]) => {
          const i = Math.floor(vertex);
          const fraction = vertex - i;
          return times[i] - domain0 + fraction * (times[Math.ceil(vertex)] - times[i]);
        });
      },
      ...(useShortestPath && {
        getColor: getTripVertexAccessor(data.getColor, 4),
        getWidth: getTripVertexAccessor(data.getWidth, 1),
        getFilterValue: getTripVertexAccessor(data.getFilterValue)
      }),
      widthScale: visConfig.thickness * zoomFactor * zoomFactorValue * billboardWidthFactor,
      capRounded: true,
      jointRounded: true,
      wrapLongitude: false,
      parameters: {
        depthTest: mapState.dragRotate,
        depthMask: false,
        ...(mapState?.layerParameters ?? {})
      },
      trailLength: visConfig.trailLength * 1000,
      fadeTrail: visConfig.fadeTrail,
      billboard: visConfig.billboard,
      currentTime: animationConfig.currentTime - domain0,
      updateTriggers,
      id: `${baseLayerProps.id}${mapState.globe?.enabled ? '-globe' : ''}`
    };

    const getRadiusOffset = getTextOffsetByRadius(10, () => 1, mapState);
    // Trip label text can change every frame, so count its lines when placing it.
    const getPixelOffset = (textLabel: LayerTextLabel) => {
      const offset = getRadiusOffset(textLabel);
      const label = data.textLabels?.[this.config.textLabel.indexOf(textLabel)];
      if (textLabel.alignment === 'center' || typeof label?.getText !== 'function') {
        return offset;
      }
      return getMultilinePointOffset(textLabel, offset, f =>
        countExtraLines(label.getText(f, animationConfig))
      );
    };
    const getPosition = f => {
      const {coords} = this._findDatumForFeatureByTime(f, animationConfig);
      if (!coords) {
        return [0, 0, -Number.MAX_VALUE];
      }
      return coords;
    };

    const layers: any[] = [new DeckGLTripsLayer(layerProps)];
    const scenegraph = this._getScenegraph();
    if (scenegraph?.url) {
      layers.push(
        new DeckScenegraphLayer({
          ...baseLayerProps,
          id: `${layerProps.id}-scenegraph`,
          ...data,
          onFilteredItemsChange: undefined,
          getFilterValue: data.getModelFilterValue
            ? feature => data.getModelFilterValue(feature, animationConfig)
            : data.getFilterValue,
          wrapLongitude: !useShortestPath,
          opacity: 1.0,
          fetch: fetchGltf,
          scenegraph: scenegraph.url,
          getColor: this._getColorGetter(data, animationConfig),
          getPosition,
          getTranslation: SCENEGRAPH_DEFAULT_TRANSITION,
          getTransformMatrix: this._getTransformMatrixGetter(animationConfig, globe),
          _lighting: 'pbr',
          _animations: {
            '*': {speed: 5}
          },
          parameters: {depthTest: true, blend: false, ...(mapState?.layerParameters ?? {})},
          updateTriggers: {
            getTransformMatrix: {
              globe,
              currentTime: animationConfig.currentTime,
              useShortestPath,
              rollField,
              pitchField,
              yawField,
              adjustRoll,
              adjustPitch,
              adjustYaw,
              sizeScale,
              url: scenegraph.url,
              scale: scenegraph.scale,
              invertRoll,
              invertPitch,
              invertYaw
            },
            getColor: {
              url: scenegraph.url,
              scenegraphColor: visConfig.scenegraphColor,
              scenegraphColorEnabled: visConfig.scenegraphColorEnabled,
              scenegraphUseTrailColor: visConfig.scenegraphUseTrailColor,
              ...(visConfig.scenegraphUseTrailColor
                ? {
                    ...layerProps.updateTriggers.getColor,
                    currentTime: animationConfig.currentTime
                  }
                : {})
            },
            getPosition: {
              ...this.config.columns,
              useShortestPath,
              currentTime: animationConfig.currentTime
            },
            getFilterValue: {
              ...gpuFilter.filterValueUpdateTriggers,
              ...(data.getModelFilterValue && {currentTime: animationConfig.currentTime})
            }
          }
        })
      );
    }

    const hasTextLabels = this.config.textLabel.some(tl => tl.field);
    if (hasTextLabels) {
      layers.push(
        ...this.renderTextLabelLayer(
          {
            getPosition,
            getPixelOffset,
            animationConfig,
            updateTriggers: {
              getPosition: {
                columns: this.config.columns,
                useShortestPath,
                currentTime: animationConfig.currentTime
              },
              getText: {
                currentTime: animationConfig.currentTime
              },
              getPixelOffset: {
                currentTime: animationConfig.currentTime,
                fields: this.config.textLabel.map(tl => getTextLabelFieldTrigger(tl.field).name)
              }
            },
            sharedProps: null
          },
          opts
        )
      );
    }
    return layers;
  }

  _getScenegraph() {
    const {visConfig} = this.config;
    const scenegraph = visConfig.scenegraphEnabled
      ? TRIP_LAYER_SCENEGRAPH_MODELS.find(d => d.id === visConfig.scenegraph)
      : null;
    if (!scenegraph) return null;
    if (scenegraph.id === CUSTOM_SCENEGRAPH_MODEL_ID) {
      return {...scenegraph, url: visConfig.scenegraphCustomModelUrl};
    }
    return scenegraph;
  }

  _getTransformMatrixGetter(animationConfig: AnimationConfig, globe = false) {
    const scenegraph = this._getScenegraph();
    const {
      visConfig: {adjustRoll = 0, adjustPitch = 0, adjustYaw = 0, sizeScale = 1}
    } = this.config;

    const q = toQuaternion(adjustRoll, -adjustPitch, -adjustYaw);
    if (scenegraph) {
      // @ts-ignore
      q.multiply(toQuaternion(...scenegraph.angles));
    }

    return feature => {
      const dataForTime = this._findDatumForFeatureByTime(feature, animationConfig);
      const {idx} = dataForTime;
      let roll = 0;
      let pitch = 0;
      let yaw = 0;
      if (idx >= 0) {
        roll = this._getRoll(dataForTime);
        pitch = this._getPitch(dataForTime);
        yaw = this._getYaw(dataForTime, feature.geometry.coordinates);
      }

      // In globe view deck.gl points a model's local x west and y south, instead of east and north.
      // Yaw is the outermost rotation, so half a turn here corrects the heading and keeps z up.
      const q2 = toQuaternion(roll, -pitch, yaw + (globe ? 180 : 0));
      // @ts-ignore
      q2.multiply(q);

      return new Matrix4()
        .fromQuaternion(q2)
        .scale((scenegraph ? scenegraph.scale : 1) * Math.pow(2, sizeScale));
    };
  }

  _getRoll(dataForTime: DatumForFeatureByTime) {
    const {
      rollField,
      visConfig: {invertRoll}
    } = this.config;
    let roll = 0;
    const {prevDatum, datum, advancement} = dataForTime;
    if (rollField) {
      const {fieldIdx} = rollField;
      if (prevDatum) {
        roll = interpolateAngle(prevDatum[fieldIdx], datum?.[fieldIdx] ?? 0, advancement);
      } else if (datum) {
        roll = datum[fieldIdx];
      }
    }
    return roll * (rollField && invertRoll ? -1 : 1);
  }

  _getPitch(dataForTime: DatumForFeatureByTime) {
    const {
      pitchField,
      visConfig: {invertPitch}
    } = this.config;
    const {datum, prevDatum, advancement} = dataForTime;
    let pitch = 0;
    if (pitchField) {
      const {fieldIdx} = pitchField;
      if (prevDatum) {
        pitch = interpolateAngle(prevDatum[fieldIdx], datum?.[fieldIdx] ?? 0, advancement);
      } else if (datum) {
        pitch = datum[fieldIdx];
      }
    }
    return pitch * (pitchField && invertPitch ? -1 : 1);
  }

  // eslint-disable-next-line complexity
  _getYaw(dataForTime: DatumForFeatureByTime, coordinates) {
    const {
      yawField,
      visConfig: {invertYaw}
    } = this.config;
    const {idx, datum, prevDatum, advancement, useShortestPath = false} = dataForTime;
    let yaw = 0;
    let nextYaw;
    let prevYaw;
    if (yawField) {
      const {fieldIdx} = yawField;
      prevYaw = 90 - (invertYaw ? -1 : 1) * prevDatum?.[fieldIdx];
      nextYaw = 90 - (invertYaw ? -1 : 1) * (datum?.[fieldIdx] ?? 0);
    } else if (coordinates && coordinates.length >= 2) {
      prevYaw = idx > 1 ? getYawFromSpeedVector(coordinates, idx - 1, useShortestPath) : 0;
      nextYaw = getYawFromSpeedVector(coordinates, idx, useShortestPath);
    }
    if (
      idx > 1 ||
      (yawField &&
        Number.isFinite(prevDatum?.[yawField.fieldIdx]) &&
        Number.isFinite(datum?.[yawField.fieldIdx]) &&
        Number.isFinite(advancement))
    ) {
      yaw = interpolateAngle(prevYaw ?? 0, nextYaw ?? 0, advancement);
    } else if (idx > 0 || (idx === 0 && yawField && datum)) {
      yaw = nextYaw ?? 0;
    }
    return yaw;
  }

  _getColorGetter(data, animationConfig) {
    const {visConfig} = this.config;
    if (visConfig.scenegraphColorEnabled) {
      if (visConfig.scenegraphUseTrailColor) {
        switch (this.config.columnMode) {
          case COLUMN_MODE_GEOJSON:
            return feature => data.getColor(feature);
          case COLUMN_MODE_TABLE:
            return feature => {
              const colors = data.getColor(feature);
              if (this.config.colorField && Array.isArray(colors[0])) {
                const {idx} = this._findDatumForFeatureByTime(feature, animationConfig);
                return idx >= 0 ? colors[idx] : SCENEGRAPH_DEFAULT_COLOR;
              }
              return colors;
            };
          default:
          // fall through
        }
      } else if (visConfig.scenegraphColor) {
        return visConfig.scenegraphColor;
      }
    }
    return SCENEGRAPH_DEFAULT_COLOR;
  }

  private _findDatumForFeatureByTime(
    feature,
    animationConfig: AnimationConfig,
    interpolateCoords = true
  ): DatumForFeatureByTime {
    const {currentTime} = animationConfig ?? {};
    if (notNullorUndefined(currentTime)) {
      const timestamps = this._getTimestamps(feature) ?? [];
      let idx = bisectRight(timestamps, currentTime);
      const coordinates = feature?.geometry?.coordinates;
      if (!coordinates?.length || !timestamps.length) {
        return {idx: -1, coords: null, datum: null, prevDatum: null, advancement: 0};
      }
      if (idx >= coordinates.length) idx = coordinates.length - 1;
      if (timestamps[0] <= currentTime && currentTime <= timestamps[timestamps.length - 1]) {
        const datum = coordinates[idx]?.datum;
        let coords = coordinates[idx].slice(0, 3);
        const prevCoords = idx > 0 ? coordinates[idx - 1].slice(0, 3) : null;
        const timeDiff = idx > 0 ? timestamps[idx] - timestamps[idx - 1] : 0;
        // Clamping bisectRight at the last vertex can select a zero-duration segment.
        // Use its endpoint instead of dividing 0/0.
        const advancement =
          idx > 0 ? (timeDiff === 0 ? 1 : (currentTime - timestamps[idx - 1]) / timeDiff) : 0;

        const {useShortestPath} = this.config.visConfig;
        if (interpolateCoords) {
          coords = interpolateArray(prevCoords, coords)(advancement);
          if (useShortestPath) {
            coords[0] = getTripLongitude(
              coordinates,
              idx > 0 ? idx - 1 + advancement : 0,
              coords[0]
            );
          }
        }

        return {
          idx,
          coords,
          useShortestPath,
          datum,
          advancement,
          prevDatum: idx > 0 ? coordinates[idx - 1]?.datum : null
        };
      }
    }

    return {
      idx: -1,
      coords: null,
      advancement: null,
      prevDatum: null,
      datum: null
    };
  }

  getDeckRenderCallbackData(animationConfig: AnimationConfig) {
    if (!animationConfig) {
      return null;
    }
    const data: {
      position: any;
      orientation: {roll: number; pitch: number; yaw: number};
      keyframes: {startDatum: any; endDatum: any; factor: number};
    }[] = [];
    for (let i = 0; i < this.dataToFeature.length; i++) {
      const feature = this.dataToFeature[i];
      const df = this._findDatumForFeatureByTime(feature, animationConfig, true);
      data.push({
        position: df.coords,
        orientation: {
          roll: this._getRoll(df),
          pitch: this._getPitch(df),
          // @ts-expect-error BinaryFeatureCollection
          yaw: this._getYaw(df, feature?.geometry?.coordinates)
        },
        keyframes: {
          startDatum: df.prevDatum,
          endDatum: df.datum,
          factor: df.advancement
        }
      });
    }
    return {
      currentTime: animationConfig.currentTime,
      data
    };
  }
}

function toQuaternion(roll: number, pitch: number, yaw: number): Quaternion {
  return new Quaternion()
    .rotateZ(degreesToRadians(yaw))
    .rotateY(degreesToRadians(pitch))
    .rotateX(degreesToRadians(roll));
}

function getYawFromSpeedVector(coordinates: number[][], index: number, useShortestPath: boolean) {
  const prevPoint = coordinates[index - 1];
  const nextPoint = coordinates[index];
  if (!prevPoint || !nextPoint) return 0;
  try {
    const p1 = lngLatToWorld(prevPoint);
    const p2 = lngLatToWorld([
      nextPoint[0] + (useShortestPath ? tripLongitudeOffset(coordinates, index) : 0),
      nextPoint[1]
    ]);
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    return radiansToDegrees(Math.atan2(dy, dx));
  } catch {
    return 0;
  }
}

function radiansToDegrees(x: number) {
  return (x * 180) / Math.PI;
}

function degreesToRadians(x: number) {
  return (x * Math.PI) / 180;
}

function interpolateAngle(a: number, b: number, advancement: number) {
  if (a - b > 180) b += 360;
  else if (b - a > 180) a += 360;
  return a + (b - a) * advancement;
}
