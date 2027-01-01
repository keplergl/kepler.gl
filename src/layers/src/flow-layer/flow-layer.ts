// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import {
  ClusterLevel,
  clusterLocations,
  LocalFlowmapDataProvider,
  makeLocationWeightGetter
} from '@flowmap.gl/data';
import {FlowmapLayer, PickingType} from '@flowmap.gl/layers';
import {format as d3Format} from 'd3-format';

import {TOOLTIP_FORMATS, LAYER_VIS_CONFIGS} from '@kepler.gl/constants';
import {DataContainerInterface, maybeHexToGeo, getPositionFromHexValue} from '@kepler.gl/utils';
import {Datasets, KeplerTable} from '@kepler.gl/table';
import {
  ColumnLabels,
  ColumnPairs,
  Field,
  SupportedColumnMode,
  VisConfigBoolean,
  VisConfigNumber,
  VisConfigSelection,
  MapState
} from '@kepler.gl/types';

import Layer, {LayerBaseConfig, LayerBaseConfigPartial} from '../base-layer';
import {getFilterDataFunc} from '../aggregation-layer';
import {diffUpdateTriggers} from '../layer-update';
import {FindDefaultLayerPropsReturnValue} from '../layer-utils';
import FlowLayerIcon from './flow-layer-icon';

const MAX_CLUSTER_ZOOM_LEVEL = 20;

export type LocationDatum = {
  id: number;
  name: string;
  lon: number;
  lat: number;
};

export type FlowDatum = {
  index: number;
  sourceId: number;
  targetId: number;
  count: number;
};

export type FlowLayerData = {
  locations: LocationDatum[];
  flows: FlowDatum[];
  clusterLevels: ClusterLevel[];
};

// Flowmap's cluster aggregation leaves flows between unclustered locations as
// individual rows. Coalesce exact directed routes after all row filters run.
function combineCoincidentFlows(flows: FlowDatum[], locationCount: number): FlowDatum[] {
  if (flows.length < 2) {
    return flows;
  }
  const keyBase = locationCount + 1; // IDs assigned below are 1-based.
  const keySpace = keyBase * keyBase;
  // Compact route grids can use direct indexing. Bound allocation relative to
  // both the number of flows and an absolute cap (8 MiB).
  const denseIndex =
    keySpace <= Math.min(flows.length * 2, 2 ** 21) ? new Int32Array(keySpace) : null;
  const sparseIndex = denseIndex ? null : new Map<number | string, number>();
  const useNumericKey = Number.isSafeInteger(keySpace);
  // Slots are 1-based; negative slots own an aggregate we can update
  // without touching the original flow object used for row filtering.
  let combined: FlowDatum[] | undefined;
  for (let i = 0; i < flows.length; i++) {
    const flow = flows[i];
    const packedKey = flow.sourceId * keyBase + flow.targetId;
    const key = useNumericKey ? packedKey : `${flow.sourceId}:${flow.targetId}`;
    const slot = denseIndex ? denseIndex[packedKey] : sparseIndex?.get(key) ?? 0;
    if (!slot) {
      const firstSlot = (combined ? combined.length : i) + 1;
      if (denseIndex) {
        denseIndex[packedKey] = firstSlot;
      } else {
        sparseIndex?.set(key, firstSlot);
      }
      combined?.push(flow);
    } else {
      combined ??= flows.slice(0, i);
      const count = Number.isFinite(flow.count) ? flow.count : 0;
      if (slot < 0) {
        combined[-slot - 1].count += count;
      } else {
        const first = combined[slot - 1];
        combined[slot - 1] = {
          ...first,
          count: (Number.isFinite(first.count) ? first.count : 0) + count
        };
        if (denseIndex) {
          denseIndex[packedKey] = -slot;
        } else {
          sparseIndex?.set(key, -slot);
        }
      }
    }
  }
  return combined ?? flows;
}

const flowmapDataAccessors = {
  getLocationId: (loc: LocationDatum) => loc.id,
  getLocationLon: (loc: LocationDatum) => loc.lon,
  getLocationLat: (loc: LocationDatum) => loc.lat,
  getLocationName: (loc: LocationDatum) => loc.name,
  getFlowOriginId: (flow: FlowDatum) => flow.sourceId,
  getFlowDestId: (flow: FlowDatum) => flow.targetId,
  getFlowMagnitude: (flow: FlowDatum) => flow.count
};

export enum FlowLayerColumnMode {
  LAT_LNG = 'LAT_LNG',
  H3 = 'H3'
}

const flowPosAccessor =
  (
    {lat0, lng0, lat1, lng1, sourceH3, targetH3}: Record<string, any>,
    columnMode?: FlowLayerColumnMode | null
  ) =>
  (dataContainer: DataContainerInterface): ((d: {index: number}) => number[]) => {
    if (columnMode === FlowLayerColumnMode.H3) {
      return (d: {index: number}): number[] => {
        const startPos = getPositionFromHexValue(dataContainer.valueAt(d.index, sourceH3.fieldIdx));
        const endPos = getPositionFromHexValue(dataContainer.valueAt(d.index, targetH3.fieldIdx));
        return [
          startPos?.[0] ?? Number.NaN,
          startPos?.[1] ?? Number.NaN,
          0,
          endPos?.[0] ?? Number.NaN,
          endPos?.[1] ?? Number.NaN,
          0
        ];
      };
    }
    return (d: {index: number}): number[] => {
      const startPos = maybeHexToGeo(dataContainer, d, lat0, lng0);
      const endPos = maybeHexToGeo(dataContainer, d, lat1, lng1);
      return [
        startPos ? startPos[0] : dataContainer.valueAt(d.index, lng0.fieldIdx),
        startPos ? startPos[1] : dataContainer.valueAt(d.index, lat0.fieldIdx),
        0,
        endPos ? endPos[0] : dataContainer.valueAt(d.index, lng1.fieldIdx),
        endPos ? endPos[1] : dataContainer.valueAt(d.index, lat1.fieldIdx),
        0
      ];
    };
  };

const COLUMN_LABELS: ColumnLabels = {
  lat0: 'flow.source.lat',
  lng0: 'flow.source.lng',
  lat1: 'flow.target.lat',
  lng1: 'flow.target.lng',
  sourceName: 'flow.source.name',
  targetName: 'flow.target.name',
  count: 'flow.count',
  sourceH3: 'flow.source.h3',
  targetH3: 'flow.target.h3'
};

const SUPPORTED_COLUMN_MODES: SupportedColumnMode[] = [
  {
    key: FlowLayerColumnMode.LAT_LNG,
    label: 'Lat/Lng',
    requiredColumns: ['lat0', 'lng0', 'lat1', 'lng1'],
    optionalColumns: ['count', 'sourceName', 'targetName']
  },
  {
    key: FlowLayerColumnMode.H3,
    label: 'H3 hexagons',
    requiredColumns: ['sourceH3', 'targetH3'],
    optionalColumns: ['count', 'sourceName', 'targetName']
  }
];

const DEFAULT_COLUMN_MODE = FlowLayerColumnMode.LAT_LNG;

export const FLOW_LINES_RENDERING_MODES = ['straight', 'curved', 'animated-straight'] as const;
export type FlowLinesRenderingMode = (typeof FLOW_LINES_RENDERING_MODES)[number];

export const flowVisConfigs = {
  colorRange: 'colorRange' as const,
  opacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    defaultValue: 1.0
  },
  flowLinesRenderingMode: {
    defaultValue: 'straight',
    type: 'select',
    label: 'layerVisConfigs.flow.renderingMode',
    property: 'flowLinesRenderingMode',
    options: FLOW_LINES_RENDERING_MODES as unknown as string[]
  } as VisConfigSelection,
  flowAdaptiveScalesEnabled: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.flow.adaptiveScalesEnabled',
    property: 'flowAdaptiveScalesEnabled'
  } as VisConfigBoolean,
  flowFadeEnabled: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.flow.fadeEnabled',
    property: 'flowFadeEnabled'
  } as VisConfigBoolean,
  flowFadeAmount: {
    defaultValue: 50,
    type: 'number',
    label: 'layerVisConfigs.flow.fadeAmount',
    property: 'flowFadeAmount',
    isRanged: false,
    range: [0, 100],
    step: 1.0
  } as VisConfigNumber,
  maxTopFlowsDisplayNum: {
    defaultValue: 5000,
    type: 'number',
    label: 'layerVisConfigs.flow.maxTopFlowsDisplayNum',
    property: 'maxTopFlowsDisplayNum',
    isRanged: false,
    range: [0, 10000],
    step: 1
  } as VisConfigNumber,
  flowLocationTotalsEnabled: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.flow.locationTotalsEnabled',
    property: 'flowLocationTotalsEnabled'
  } as VisConfigBoolean,
  flowClusteringEnabled: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.flow.clusteringEnabled',
    property: 'flowClusteringEnabled'
  } as VisConfigBoolean,
  flowLineThicknessScale: {
    defaultValue: 1,
    type: 'number',
    label: 'layerVisConfigs.flow.lineThicknessScale',
    property: 'flowLineThicknessScale',
    isRanged: false,
    range: [0.1, 5],
    step: 0.1
  } as VisConfigNumber,
  flowLineCurviness: {
    defaultValue: 1,
    type: 'number',
    label: 'layerVisConfigs.flow.lineCurviness',
    property: 'flowLineCurviness',
    isRanged: false,
    range: [0, 2],
    step: 0.1
  } as VisConfigNumber,
  darkBaseMapEnabled: 'darkBaseMapEnabled' as const
};

type Props = ConstructorParameters<typeof Layer>[0];

// Counted across all flow layers rather than per layer. Replacing a dataset
// builds a new layer with the same id, and deck matches the new FlowmapLayer to
// the old one by that id; FlowmapLayer takes up a new data provider only when
// `data` changes. A counter that started again from zero would hand deck the
// value the old layer already passed, and the old flows would stay on the map.
let flowDataVersion = 0;

export default class FlowLayer extends Layer {
  _locationsByLatLon: Record<string, LocationDatum> | null = null;
  _dataProvider: LocalFlowmapDataProvider<LocationDatum, FlowDatum>;
  _lastLayerData: FlowLayerData | null = null;
  _dataVersion = 0;

  constructor(props: Props) {
    super(props);
    this.registerVisConfig(flowVisConfigs);
    this._dataProvider = new LocalFlowmapDataProvider<LocationDatum, FlowDatum>(
      flowmapDataAccessors
    );
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {
        name: 'flowLineThicknessScale',
        label: 'Line thickness',
        range: this.visConfigSettings.flowLineThicknessScale.range,
        step: this.visConfigSettings.flowLineThicknessScale.step
      },
      {
        name: 'flowLineCurviness',
        label: 'Line curviness',
        range: this.visConfigSettings.flowLineCurviness.range,
        step: this.visConfigSettings.flowLineCurviness.step
      },
      {
        name: 'flowFadeAmount',
        label: 'Fade amount',
        range: this.visConfigSettings.flowFadeAmount.range,
        step: this.visConfigSettings.flowFadeAmount.step
      }
    ];
    return props.filter(
      prop =>
        (prop.name !== 'flowLineCurviness' ||
          this.config.visConfig.flowLinesRenderingMode === 'curved') &&
        (prop.name !== 'flowFadeAmount' || this.config.visConfig.flowFadeEnabled)
    );
  }

  get type(): string {
    return 'flow';
  }

  get isAggregated(): boolean {
    return true;
  }

  get layerIcon() {
    return FlowLayerIcon;
  }

  get columnLabels(): ColumnLabels {
    return COLUMN_LABELS;
  }

  get columnPairs(): ColumnPairs {
    return this.defaultLinkColumnPairs;
  }

  get supportedColumnModes(): SupportedColumnMode[] {
    return SUPPORTED_COLUMN_MODES;
  }

  static findDefaultLayerProps(): FindDefaultLayerPropsReturnValue {
    return {props: []};
  }

  getDefaultLayerConfig(config: {[key: string]: any}): LayerBaseConfig {
    const defaultLayerConfig = super.getDefaultLayerConfig(config as LayerBaseConfigPartial);

    return {
      ...defaultLayerConfig,
      columnMode: config?.columnMode ?? DEFAULT_COLUMN_MODE
    };
  }

  /**
   * Migrate legacy flowAnimationEnabled/flowCurvedLinesEnabled booleans
   * to the new flowLinesRenderingMode select.
   */
  updateLayerConfig(newConfig: any): FlowLayer {
    if (newConfig?.visConfig) {
      const {flowAnimationEnabled, flowCurvedLinesEnabled, flowLinesRenderingMode, ...rest} =
        newConfig.visConfig;
      if (
        flowLinesRenderingMode === undefined &&
        (flowAnimationEnabled || flowCurvedLinesEnabled)
      ) {
        newConfig = {
          ...newConfig,
          visConfig: {
            ...rest,
            flowLinesRenderingMode: flowCurvedLinesEnabled
              ? 'curved'
              : flowAnimationEnabled
              ? 'animated-straight'
              : 'straight'
          }
        };
      }
    }
    super.updateLayerConfig(newConfig);
    return this;
  }

  getDataProvider(): LocalFlowmapDataProvider<LocationDatum, FlowDatum> {
    return this._dataProvider;
  }

  getPositionAccessor = (dataContainer: DataContainerInterface): ((d: any) => number[]) =>
    flowPosAccessor(
      this.config.columns,
      this.config.columnMode
        ? FlowLayerColumnMode[this.config.columnMode as keyof typeof FlowLayerColumnMode]
        : null
    )(dataContainer);

  private getSourcePosition = (dataContainer: DataContainerInterface) => (d: any) =>
    this.getPositionAccessor(dataContainer)(d).slice(0, 2);

  private getTargetPosition = (dataContainer: DataContainerInterface) => (d: any) =>
    this.getPositionAccessor(dataContainer)(d).slice(3, 5);

  private static getLatLonKey = ([lon, lat]: number[]) => `${lat}:${lon}`;

  private getLocationFromPosition = (pos: number[]) =>
    this._locationsByLatLon?.[FlowLayer.getLatLonKey(pos)];

  private getMagnitude = (fields: Field[]) => (rowIndex: number) => {
    const fieldIdx = this.config.columns.count?.fieldIdx;
    if (fieldIdx == null || fieldIdx < 0) {
      return 1;
    }
    const value = fields[fieldIdx].valueAccessor({index: rowIndex});
    if (typeof value === 'string') {
      const count = Number(value);
      return Number.isFinite(count) ? count : 0;
    }
    return value;
  };

  private getSourceName = (dataContainer: DataContainerInterface, d: {index: number}) => {
    const {fieldIdx} = this.config.columns.sourceName ?? {};
    return fieldIdx != null && fieldIdx >= 0 ? dataContainer.valueAt(d.index, fieldIdx) : null;
  };

  private getTargetName = (dataContainer: DataContainerInterface, d: {index: number}) => {
    const {fieldIdx} = this.config.columns.targetName ?? {};
    return fieldIdx != null && fieldIdx >= 0 ? dataContainer.valueAt(d.index, fieldIdx) : null;
  };

  updateLayerMeta(dataset: KeplerTable): void {
    const {dataContainer} = dataset;

    const sourceBounds = this.getPointsBounds(dataContainer, this.getSourcePosition(dataContainer));
    const targetBounds = this.getPointsBounds(dataContainer, this.getTargetPosition(dataContainer));

    const bounds =
      targetBounds && sourceBounds
        ? [
            Math.min(sourceBounds[0], targetBounds[0]),
            Math.min(sourceBounds[1], targetBounds[1]),
            Math.max(sourceBounds[2], targetBounds[2]),
            Math.max(sourceBounds[3], targetBounds[3])
          ]
        : sourceBounds || targetBounds;

    this._locationsByLatLon = {};
    let nextId = 1;
    const maybeAddLocation = ([lon, lat]: number[], name: string | null) => {
      if (!this._locationsByLatLon) return;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const latLon = `${lat}:${lon}`;
      const loc = this._locationsByLatLon[latLon];
      if (!loc) {
        const id = nextId++;
        this._locationsByLatLon[latLon] = {
          id,
          name: name ?? `Location#${id}`,
          lat,
          lon
        };
      }
    };

    const getSource = this.getSourcePosition(dataContainer);
    const getTarget = this.getTargetPosition(dataContainer);

    const numRows = dataContainer.numRows();
    for (let i = 0; i < numRows; ++i) {
      const datum = {index: i};
      const sourcePos = getSource(datum);
      const targetPos = getTarget(datum);
      maybeAddLocation(sourcePos, this.getSourceName(dataContainer, datum));
      maybeAddLocation(targetPos, this.getTargetName(dataContainer, datum));
    }

    const locations = Object.values(this._locationsByLatLon);

    const getFlowOriginId = (index: number) =>
      this.getLocationFromPosition(getSource({index}))?.id || 0;
    const getFlowDestId = (index: number) =>
      this.getLocationFromPosition(getTarget({index}))?.id || 0;

    const flowIndices = dataContainer.getPlainIndex();
    const getLocationWeight = makeLocationWeightGetter(flowIndices, {
      getFlowOriginId,
      getFlowDestId,
      getFlowMagnitude: this.getMagnitude(dataset.fields)
    });

    const clusterLevels = clusterLocations(locations, flowmapDataAccessors, getLocationWeight, {
      maxZoom: MAX_CLUSTER_ZOOM_LEVEL
    });

    this.updateMeta({bounds, locations, clusterLevels});
  }

  calculateDataAttribute(
    {dataContainer, filteredIndex, fields}: KeplerTable,
    getPosition: (d: any) => number[]
  ): FlowDatum[] {
    const data: FlowDatum[] = [];
    const datum = {index: 0};
    const getSource = this.getSourcePosition(dataContainer);
    const getTarget = this.getTargetPosition(dataContainer);
    const getMag = this.getMagnitude(fields);
    for (let i = 0; i < filteredIndex.length; i++) {
      const index = filteredIndex[i];
      datum.index = index;
      const pos = getPosition(datum);

      if (pos.every(Number.isFinite)) {
        const source = this.getLocationFromPosition(getSource(datum));
        const target = this.getLocationFromPosition(getTarget(datum));
        if (source && target) {
          data.push({
            index,
            sourceId: source.id,
            targetId: target.id,
            count: getMag(datum.index)
          });
        }
      }
    }

    return data;
  }

  private _oldFilterUpdateTriggers: Record<string, any> | null = null;

  formatLayerData(datasets: Datasets, oldLayerData: Record<string, any>): Record<string, any> {
    const {dataId} = this.config;
    if (!dataId) {
      return {};
    }
    const dataset = datasets[dataId];
    const {gpuFilter, dataContainer} = dataset;

    const {data, triggerChanged} = this.updateData(datasets, oldLayerData) as {
      data?: FlowDatum[];
      triggerChanged?: boolean | Record<string, any>;
    };
    const accessors = this.getAttributeAccessors({dataContainer});
    const {filterRange} = gpuFilter;
    // An active selection at the domain minimum also normalizes to [0, 0].
    const hasFilter = Object.values(gpuFilter.filterValueUpdateTriggers).some(
      trigger => trigger !== null
    );
    let resultingFlows = data || [];
    if (hasFilter) {
      const filterUpdateTriggers = {
        filterRange: gpuFilter.filterRange,
        ...gpuFilter.filterValueUpdateTriggers
      };
      const dataChanged =
        triggerChanged && typeof triggerChanged === 'object' && triggerChanged.getData;
      const filterChanged =
        this._oldFilterUpdateTriggers === null ||
        diffUpdateTriggers(filterUpdateTriggers, this._oldFilterUpdateTriggers);
      if (filterChanged || dataChanged || !oldLayerData?.layerData) {
        const indexAccessor = (d: FlowDatum) => d.index;
        const getFilterValue = gpuFilter.filterValueAccessor(dataContainer)(indexAccessor);
        resultingFlows = resultingFlows.filter(getFilterDataFunc(filterRange, getFilterValue));
      } else {
        resultingFlows = oldLayerData.layerData.flows;
      }
      this._oldFilterUpdateTriggers = filterUpdateTriggers;
    } else {
      this._oldFilterUpdateTriggers = null;
    }

    const layerData: FlowLayerData = {
      locations: this.meta.locations,
      clusterLevels: this.meta.clusterLevels,
      flows: resultingFlows
    };

    return {
      data,
      layerData,
      ...accessors
    };
  }

  renderLayer(opts: {
    data: any;
    gpuFilter: any;
    objectHovered: any;
    mapState: MapState;
    layerCallbacks: any;
    idx: number;
    visible: boolean;
  }): any[] {
    const {
      layerCallbacks,
      data: {layerData}
    } = opts;

    if (!layerData) {
      return [];
    }

    const dataContentChanged =
      !this._lastLayerData ||
      layerData.locations !== this._lastLayerData.locations ||
      layerData.flows !== this._lastLayerData.flows ||
      layerData.clusterLevels !== this._lastLayerData.clusterLevels;
    if (dataContentChanged) {
      const flows = combineCoincidentFlows(layerData.flows, layerData.locations.length);
      this._dataProvider.setFlowmapData(
        flows === layerData.flows ? layerData : {...layerData, flows}
      );
      this._lastLayerData = layerData;
      this._dataVersion = ++flowDataVersion;
    }
    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);

    // FlowmapLayer doesn't support GPU filtering
    const {
      extensions: _extensions,
      filterRange: _filterRange,
      onFilteredItemsChange: _onFilteredItemsChange,
      ...cleanProps
    } = defaultLayerProps as any;

    const {visConfig} = this.config;
    const flowLinesRenderingMode = visConfig.flowLinesRenderingMode || 'straight';

    const blendingParameters = opts.mapState?.layerParameters ?? {};

    return [
      new FlowmapLayer<LocationDatum, FlowDatum>({
        ...cleanProps,
        dataProvider: this._dataProvider,
        data: this._dataVersion as any,
        ...flowmapDataAccessors,
        pickable: true,
        darkMode: visConfig.darkBaseMapEnabled,
        colorScheme: visConfig.colorRange?.colors,
        fadeAmount: visConfig.flowFadeAmount,
        fadeEnabled: visConfig.flowFadeEnabled,
        fadeOpacityEnabled: false,
        opacity: visConfig.opacity,
        locationTotalsEnabled: visConfig.flowLocationTotalsEnabled,
        flowLinesRenderingMode,
        flowLineThicknessScale: visConfig.flowLineThicknessScale,
        flowLineCurviness: visConfig.flowLineCurviness,
        clusteringEnabled: visConfig.flowClusteringEnabled,
        maxTopFlowsDisplayNum: visConfig.maxTopFlowsDisplayNum,
        clusteringAuto: true,
        adaptiveScalesEnabled: visConfig.flowAdaptiveScalesEnabled,
        onHover: layerCallbacks.onLayerHover,
        parameters: {
          ...(cleanProps.parameters || {}),
          cull: false,
          ...blendingParameters
        }
      })
    ];
  }

  getHoverData(object: Record<string, any>): {
    object: Record<string, any>;
    fieldValues: Array<{labelMessage: string; value: any}>;
  } | null {
    const fmt = v => d3Format(TOOLTIP_FORMATS.DECIMAL_COMMA.format)(Number(v));
    switch (object?.type) {
      case PickingType.LOCATION:
        return {
          object,
          fieldValues: [
            {
              labelMessage: 'flow.tooltip.location.name',
              value: object.location.name
            },
            {
              labelMessage: 'flow.tooltip.location.incomingCount',
              value: fmt(object.totals.incomingCount)
            },
            {
              labelMessage: 'flow.tooltip.location.outgoingCount',
              value: fmt(object.totals.outgoingCount)
            },
            {
              labelMessage: 'flow.tooltip.location.internalCount',
              value: fmt(object.totals.internalCount)
            }
          ]
        };
      case PickingType.FLOW:
        return {
          object,
          fieldValues: [
            {
              labelMessage: 'flow.tooltip.flow.sourceName',
              value: object.origin.name
            },
            {
              labelMessage: 'flow.tooltip.flow.targetName',
              value: object.dest.name
            },
            {
              labelMessage: 'flow.tooltip.flow.count',
              value: fmt(object.count)
            }
          ]
        };
      default:
        return null;
    }
  }
}
