// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import {FeatureCollection, Feature} from 'geojson';
import {createSelector, lruMemoize} from 'reselect';
import isEqual from 'es-toolkit/compat/isEqual';
import {isBlob} from 'es-toolkit';

import {Layer as DeckLayer} from '@deck.gl/core';
import {_Tile2DHeader as Tile2DHeader} from '@deck.gl/geo-layers';
import {GeoJsonLayer, type GeoJsonLayerProps, PathLayer} from '@deck.gl/layers';
import {ClipExtension, DataFilterExtension} from '@deck.gl/extensions';
import {MVTSource, MVTTileSource} from '@loaders.gl/mvt';
import {PMTilesSource, PMTilesTileSource} from '@loaders.gl/pmtiles';

import {notNullorUndefined} from '@kepler.gl/common-utils';
import {
  getLoaderOptions,
  DatasetType,
  LAYER_TYPES,
  RemoteTileFormat,
  VectorTileDatasetMetadata,
  SCALE_TYPES,
  CHANNEL_SCALES,
  DEFAULT_COLOR_UI,
  LAYER_VIS_CONFIGS,
  CULL_MODE,
  NO_VALUE_COLOR,
  MISSING_VALUE_COLOR,
  FILTER_TYPES,
  ALL_FIELD_TYPES
} from '@kepler.gl/constants';
import {
  getTileUrl,
  KeplerTable as KeplerDataset,
  Datasets as KeplerDatasets,
  GpuFilter,
  VectorTileMetadata,
  getDatasetFieldIndexForFilter,
  tileValueToUnixMilli
} from '@kepler.gl/table';
import {
  AnimationConfig,
  Field as KeplerField,
  LayerColorConfig,
  LayerHeightConfig,
  Merge,
  MapState,
  BindedLayerCallbacks,
  VisConfigRange,
  VisConfigNumber,
  VisConfigBoolean,
  DomainStops,
  Filter
} from '@kepler.gl/types';
import {DataContainerInterface, getFilterFunction} from '@kepler.gl/utils';

import {MVTLayer as CustomMVTLayer, GlobeClipExtension} from './mvt-layer';
import {getBoundsTileZoom, getPMTilesBounds, getPMTilesMinZoom} from './pmtiles-bounds';
import VectorTileIcon from './vector-tile-icon';
import {
  default as KeplerLayer,
  LayerBaseConfig,
  LayerBaseConfigPartial,
  VisualChannel,
  VisualChannelDomain,
  VisualChannelField
} from '../base-layer';
import {FindDefaultLayerPropsReturnValue} from '../layer-utils';

import AbstractTileLayer, {
  LayerData as CommonLayerData,
  commonTileVisConfigs,
  AbstractTileLayerConfig,
  AbstractTileLayerVisConfigSettings
} from './abstract-tile-layer';
import TileDataset from './common-tile/tile-dataset';
import {isDomainStops, isDomainQuantiles, isIndexedField} from './common-tile/tile-utils';

export {getNumVectorTilesBeingLoaded} from './loading-counter';

/** Timestamps are read as unix milliseconds, like the value accessors of table datasets. */
function readTileProperty(field: KeplerField | undefined, value: any): any {
  return field?.type === ALL_FIELD_TYPES.timestamp
    ? tileValueToUnixMilli(value, field.format)
    : value;
}

const FILTER_CATEGORIES = [1];
const NO_CATEGORY_FILTER = () => 1;

export const DEFAULT_HIGHLIGHT_FILL_COLOR = [252, 242, 26, 150];
export const DEFAULT_HIGHLIGHT_STROKE_COLOR = [252, 242, 26, 255];
export const MAX_CACHE_SIZE_MOBILE = 1; // Minimize caching, visible tiles will always be loaded
export const DEFAULT_STROKE_WIDTH = 1;
export const UUID_CANDIDATES = [
  'ufid',
  'UFID',
  'id',
  'ID',
  'fid',
  'FID',
  'objectid',
  'OBJECTID',
  'gid',
  'GID',
  'feature_id',
  'FEATURE_ID',
  '_id'
];
/**
 * Type for transformRequest returned parameters.
 */
export type RequestParameters = {
  /** The URL to be requested. */
  url: string;
  /** Search parameters to be added onto the URL. */
  searchParams: URLSearchParams;
  /** Options passed to fetch. */
  options: RequestInit;
};

// This type *seems* to be what loaders.gl currently returns for tile content.
// Apparently this might be different depending on the loaders version, and for...
// reasons we use two different versions of loaders right now.
// TODO: The Features[] version should not be needed when we update to a newer
// version of Deck.gl and use only one version of loaders
type TileContent =
  | (FeatureCollection & {shape: 'geojson-table'})
  | (Feature[] & {shape: undefined});

type VectorTile = Tile2DHeader<TileContent>;

type LayerData = CommonLayerData & {
  tilesetDataUrl?: string | null;
  tileSource: MVTTileSource | PMTilesTileSource | null;
  getFilterCategory?: (feature: Feature) => number;
};

type VectorTileLayerRenderOptions = Merge<
  {
    idx: number;
    visible: boolean;
    mapState: MapState;
    data: any;
    animationConfig: AnimationConfig;
    gpuFilter: GpuFilter;
    layerCallbacks: BindedLayerCallbacks;
    objectHovered: {
      index: number;
      tile: VectorTile;
      sourceLayer: typeof GeoJsonLayer;
    };
  },
  LayerData
>;

export const vectorTileVisConfigs = {
  ...commonTileVisConfigs,

  stroked: {
    ...LAYER_VIS_CONFIGS.stroked,
    defaultValue: false
  },

  // TODO figure out why strokeColorScale can't be const
  strokeColorScale: 'strokeColorScale' as any,
  strokeColorRange: 'strokeColorRange' as const,

  sizeRange: 'strokeWidthRange' as const,
  strokeWidth: {
    ...LAYER_VIS_CONFIGS.thickness,
    property: 'strokeWidth',
    defaultValue: 0.5,
    allowCustomValue: false
  },

  radiusScale: 'radiusScale' as any,
  radiusRange: {
    ...LAYER_VIS_CONFIGS.radiusRange,
    type: 'number',
    defaultValue: [0, 1],
    isRanged: true,
    range: [0, 1],
    step: 0.01
  } as VisConfigRange,

  showBounds: {
    type: 'boolean',
    defaultValue: false,
    label: 'layer.showTilesetBounds',
    property: 'showBounds',
    description: 'layer.tilesetBoundsDescription'
  } as VisConfigBoolean,

  hideNulls: {
    type: 'boolean',
    defaultValue: false,
    label: 'layer.hideNulls',
    group: '',
    property: 'hideNulls',
    description: 'layer.hideNullsDescription'
  } as VisConfigBoolean
};

export type VectorTileLayerConfig = Merge<
  AbstractTileLayerConfig,
  {
    sizeField?: VisualChannelField;
    sizeScale?: string;
    sizeDomain?: VisualChannelDomain;

    strokeColorField: VisualChannelField;

    radiusField?: VisualChannelField;
    radiusScale?: string;
    radiusDomain?: VisualChannelDomain;
    radiusRange?: any;

    uniqueIdField?: string | null;
  }
>;

export type VectorTileLayerVisConfigSettings = Merge<
  AbstractTileLayerVisConfigSettings,
  {
    sizeRange: VisConfigRange;
    strokeWidth: VisConfigNumber;
    hideNulls: VisConfigBoolean;
    showBounds: VisConfigBoolean;
  }
>;

/** Gray metadata extent, plus bounded index-only PMTiles coverage. */
export function tileLayerBoundsLayer(
  id: string,
  props: {
    bounds?: number[];
    visible?: boolean;
    tileSource?: LayerData['tileSource'];
    minZoom?: number;
    maxZoom?: number;
    zoom?: number;
  }
): DeckLayer[] {
  const {bounds, visible = true} = props;
  if (
    !bounds ||
    bounds.length !== 4 ||
    !bounds.every(Number.isFinite) ||
    Math.abs(bounds[0]) > 180 ||
    Math.abs(bounds[2]) > 180 ||
    Math.abs(bounds[1]) > 90 ||
    Math.abs(bounds[3]) > 90 ||
    bounds[1] >= bounds[3]
  )
    return [];
  const path = boundsToPath(bounds);
  if (!path.length) return [];
  const layers: DeckLayer[] = [
    new PathLayer({
      id: `${id}-vector-tile-bounds`,
      data: [{path}],
      // A pan/hover creates new layer props, but must not rewrite unchanged geometry.
      dataComparator: isEqual,
      getPath: d => d.path,
      getColor: [128, 128, 128, 255],
      getWidth: 1,
      widthUnits: 'pixels',
      wrapLongitude: true,
      visible,
      pickable: false
    })
  ];
  if (visible && props.tileSource instanceof PMTilesTileSource) {
    const search = getPMTilesBounds(props.tileSource, bounds, props.minZoom!, props.maxZoom!);
    layers.push(
      new PathLayer<number[]>({
        // A new source/search must not retain the old archive's outlines while loading.
        id: `${id}-occupied-tile-bounds-${search.id}`,
        data: search.data,
        dataComparator: isEqual,
        getPath: boundsToPath,
        // Read the index zoom when async data arrives, so a zoomed-in map never
        // flashes opaque boxes while the index is still loading.
        getColor: () => {
          const opacity =
            search.minZoom === null
              ? 0
              : Math.max(0, Math.min(1, search.minZoom - (props.zoom ?? 0)));
          return [0, 187, 255, Math.round(255 * opacity)];
        },
        updateTriggers: {getColor: props.zoom},
        getWidth: 1,
        widthUnits: 'pixels',
        wrapLongitude: true,
        visible,
        pickable: false
      })
    );
  }
  return layers;
}

function boundsToPath(bounds: number[]): [number, number][] {
  const [west, south, rawEast, north] = bounds;
  const east = rawEast < west ? rawEast + 360 : rawEast;
  if (west === east) return [];
  // Intermediate vertices retain wide/world extents on globe projections too.
  const segments = Math.ceil((east - west) / 90);
  const longitudes = Array.from(
    {length: segments + 1},
    (_, i) => west + ((east - west) * i) / segments
  );
  return [
    ...longitudes.map((lng): [number, number] => [lng, south]),
    ...longitudes
      .slice()
      .reverse()
      .map((lng): [number, number] => [lng, north]),
    [west, south]
  ];
}

export default class VectorTileLayer extends AbstractTileLayer<VectorTile, Feature[]> {
  declare config: VectorTileLayerConfig;
  declare visConfigSettings: VectorTileLayerVisConfigSettings;

  private currentTileSource: LayerData['tileSource'] = null;

  // Cache only the last selection per feature array. Weak keys release evicted
  // tile content; replacing a tile's content automatically invalidates its entry.
  private hoverOutlineCache = new WeakMap<
    Feature[],
    {
      hoveredId: string;
      uniqueIdProperty?: string;
      getFilterCategory: (feature: Feature) => number;
      matches: Feature[];
    }
  >();

  tileSourceSelector = lruMemoize(
    (
      _dataId: string,
      _dataRevision: number,
      remoteTileFormat: string | undefined,
      tilesetDataUrl: string | undefined,
      tilesetMetadataUrl: string | null,
      localPMTilesFile?: File
    ): LayerData['tileSource'] => {
      if (remoteTileFormat === RemoteTileFormat.MVT) {
        const transformFetch = async (input: RequestInfo | URL, init?: RequestInit | undefined) => {
          const requestData: RequestParameters = {
            url: input as string,
            searchParams: new URLSearchParams(),
            options: init ?? {}
          };

          return fetch(requestData.url, requestData.options);
        };

        if (!tilesetDataUrl) return null;
        const source = MVTSource.createDataSource(decodeURIComponent(tilesetDataUrl), {
          mvt: {
            metadataUrl: tilesetMetadataUrl,
            loadOptions: {
              core: {fetch: transformFetch}
            }
          }
        });
        // Tiles load without the metadata, which can be missing or unreadable.
        source.metadata.catch(() => null);
        return source;
      }
      if (remoteTileFormat === RemoteTileFormat.PMTILES) {
        const archive = isBlob(localPMTilesFile) ? localPMTilesFile : tilesetDataUrl;
        if (!archive) return null;
        const source = PMTilesSource.createDataSource(archive, {});
        const invalidate = () => {
          // Failed metadata and archive-directory promises stay cached by PMTiles.
          // A late failure must not evict a replacement source.
          if (this.currentTileSource === source) this.tileSourceSelector.clearCache();
        };
        source.metadata.catch(invalidate);
        const getTileData = source.getTileData;
        source.getTileData = async tile => {
          try {
            return await getTileData(tile);
          } catch (error) {
            invalidate();
            throw error;
          }
        };
        return source;
      }
      return null;
    }
  );

  filterCategorySelector = lruMemoize(
    (
      dataId: string,
      fields: KeplerField[],
      dataContainer: DataContainerInterface,
      indexKey: number | null,
      ...filters: Filter[]
    ) => {
      const categoryPredicates = filters.flatMap(filter => {
        const field = fields[getDatasetFieldIndexForFilter(dataId, filter)];
        if (!field) return [];
        const valueAccessor = this.accessVSFieldValue(field, indexKey);

        // Tile features live outside the table's row container. Reuse its filter semantics
        // with the same time-aware property accessor used by tile styling and numeric filters.
        return [
          getFilterFunction(
            {
              ...field,
              // The accessor already returns timestamps in milliseconds, and there are no
              // table rows to look up in mappedValue.
              ...(field.type === ALL_FIELD_TYPES.timestamp
                ? {format: '', filterProps: undefined}
                : {}),
              valueAccessor: (feature: any) => valueAccessor(field, feature)
            },
            dataId,
            filter,
            [],
            dataContainer
          ) as (feature: any) => boolean
        ];
      });
      return (feature: Feature) => (categoryPredicates.every(matches => matches(feature)) ? 1 : 0);
    }
  );

  subLayerPropsSelector = createSelector(
    visConfig => visConfig.strokeOpacity,
    (_visConfig, mapState) => mapState?.layerParameters,
    (strokeOpacity, layerParameters) => ({
      'polygons-stroke': {opacity: strokeOpacity},
      'polygons-fill': {
        parameters: {cullMode: CULL_MODE.BACK, ...layerParameters}
      }
    }),
    {
      memoize: lruMemoize,
      // Globe renders supply fresh parameter objects. Retain both split-map values.
      memoizeOptions: {equalityCheck: isEqual, maxSize: 2}
    }
  );

  constructor(props: ConstructorParameters<typeof AbstractTileLayer>[0]) {
    super(props);
    this.registerVisConfig(vectorTileVisConfigs);
    this.tileDataset = this.initTileDataset();
    this.hasExplicitBoundsSetting = typeof props.visConfig?.showBounds === 'boolean';
  }

  meta = {};
  private hasExplicitBoundsSetting = false;
  private boundsDefault: {dataId: string; requested: boolean} | null = null;

  setInitialLayerConfig(dataset: KeplerDataset): this {
    super.setInitialLayerConfig(dataset);
    if (
      !this.hasExplicitBoundsSetting &&
      (dataset.metadata as VectorTileDatasetMetadata)?.remoteTileFormat === RemoteTileFormat.PMTILES
    ) {
      this.boundsDefault = {dataId: dataset.id, requested: false};
    }
    return this;
  }

  updateLayerVisConfig(newVisConfig) {
    if (typeof newVisConfig.showBounds === 'boolean') {
      this.hasExplicitBoundsSetting = true;
      this.boundsDefault = null;
    }
    return super.updateLayerVisConfig(newVisConfig);
  }

  updateLayerConfig(newConfig: Partial<LayerBaseConfig> & Partial<LayerColorConfig>): this {
    if (
      typeof newConfig.visConfig?.showBounds === 'boolean' ||
      (newConfig.dataId !== undefined && newConfig.dataId !== this.config.dataId)
    ) {
      this.boundsDefault = null;
    }
    if (typeof newConfig.visConfig?.showBounds === 'boolean') this.hasExplicitBoundsSetting = true;
    super.updateLayerConfig(newConfig);
    return this;
  }

  private initializeBoundsDefault({data, mapState, layerCallbacks}: VectorTileLayerRenderOptions) {
    const pending = this.boundsDefault;
    const source = data.tileSource;
    const apply = layerCallbacks.onLayerVisConfigChange;
    if (
      !pending ||
      pending.requested ||
      pending.dataId !== this.config.dataId ||
      !(source instanceof PMTilesTileSource) ||
      !apply
    ) {
      return;
    }
    const boundsZoom = getBoundsTileZoom(data.bounds, mapState.width, mapState.height);
    if (boundsZoom === null) return;
    pending.requested = true;
    void getPMTilesMinZoom(source).then(minZoom => {
      // A manual choice, saved config, or source replacement owns the setting now.
      if (this.boundsDefault !== pending || this.currentTileSource !== source) return;
      this.boundsDefault = null;
      if (minZoom !== null && minZoom > boundsZoom) apply({showBounds: true});
    });
  }

  static findDefaultLayerProps(dataset: KeplerDataset): FindDefaultLayerPropsReturnValue {
    if (dataset.type !== DatasetType.VECTOR_TILE) {
      return {props: []};
    }
    return super.findDefaultLayerProps(dataset);
  }

  initTileDataset(): TileDataset<VectorTile, Feature[]> {
    return new TileDataset({
      getIterable: (tile: VectorTile): Feature[] => {
        if (tile.content) {
          return tile.content.shape === 'geojson-table' ? tile.content.features : tile.content;
        }
        return [];
      },
      getRowCount: (features: Feature[]): number => features.length,
      getRowValue: this.accessRowValue
    });
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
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
        name: 'strokeWidth',
        label: 'Stroke width',
        range: this.visConfigSettings.strokeWidth.range,
        step: this.visConfigSettings.strokeWidth.step
      },
      {
        name: 'strokeOpacity',
        label: 'Stroke opacity',
        range: this.visConfigSettings.strokeOpacity.range,
        step: this.visConfigSettings.strokeOpacity.step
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
        (prop.name !== 'color' || !this.config.colorField) &&
        (prop.name !== 'strokeColor' ||
          (this.config.visConfig.stroked && !this.config.strokeColorField)) &&
        (prop.name !== 'strokeWidth' ||
          (this.config.visConfig.stroked && !this.config.sizeField)) &&
        (prop.name !== 'strokeOpacity' || this.config.visConfig.stroked) &&
        (prop.name !== 'elevationScale' || this.config.visConfig.enable3d)
    );
  }

  get type(): string {
    return LAYER_TYPES.vectorTile;
  }

  get name(): string {
    return 'Vector Tile';
  }

  get layerIcon(): KeplerLayer['layerIcon'] {
    return VectorTileIcon;
  }

  get supportedDatasetTypes(): DatasetType[] {
    return [DatasetType.VECTOR_TILE];
  }

  get noneLayerDataAffectingProps() {
    return [...super.noneLayerDataAffectingProps, 'hideNulls'];
  }

  get visualChannels(): Record<string, VisualChannel> {
    const visualChannels = super.visualChannels;
    return {
      ...visualChannels,
      color: {
        ...visualChannels.color,
        nullValue: config => (config.visConfig.hideNulls ? NO_VALUE_COLOR : MISSING_VALUE_COLOR)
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
        condition: config => config.visConfig.stroked,
        nullValue: NO_VALUE_COLOR,
        getAttributeValue: config => config.visConfig.strokeColor || config.color
      },
      size: {
        property: 'stroke',
        field: 'sizeField',
        scale: 'sizeScale',
        domain: 'sizeDomain',
        range: 'sizeRange',
        key: 'size',
        channelScaleType: CHANNEL_SCALES.size,
        nullValue: 0,
        accessor: 'getLineWidth',
        condition: config => config.visConfig.stroked,
        getAttributeValue: config => config.visConfig.strokeWidth ?? DEFAULT_STROKE_WIDTH
      },
      radius: {
        property: 'radius',
        field: 'radiusField',
        scale: 'radiusScale',
        domain: 'radiusDomain',
        range: 'radiusRange',
        key: 'radius',
        channelScaleType: CHANNEL_SCALES.size,
        nullValue: 0,
        getAttributeValue: config => {
          return config.visConfig.radius || config.radius;
        },
        accessor: 'getPointRadius',
        defaultValue: config => config.radius
      }
    };
  }

  getDefaultLayerConfig(
    props: LayerBaseConfigPartial
  ): LayerBaseConfig & Partial<LayerColorConfig & LayerHeightConfig> {
    const defaultLayerConfig = super.getDefaultLayerConfig(props);
    return {
      ...defaultLayerConfig,
      colorScale: SCALE_TYPES.quantize,

      strokeColorField: null,
      strokeColorDomain: [0, 1],
      strokeColorScale: SCALE_TYPES.quantile,
      colorUI: {
        ...defaultLayerConfig.colorUI,
        // @ts-expect-error LayerConfig
        strokeColorRange: DEFAULT_COLOR_UI
      },

      radiusField: null,
      radiusDomain: [0, 1],
      radiusScale: SCALE_TYPES.linear,

      uniqueIdField: null
    };
  }

  getHoverData(
    object: {properties?: Record<string, Record<string, unknown>>},
    dataContainer: DataContainerInterface,
    fields: KeplerField[]
  ): (Record<string, unknown> | null)[] {
    return fields.map(f => {
      const value = object.properties?.[f.name] ?? null;
      // Keep showing the original text of values that are not valid times.
      return readTileProperty(f, value) ?? value;
    });
  }

  getSelectionFeature(object: Feature | null) {
    // MVT picking provides geographic coordinates for the picked tile feature.
    // Geometry collections are not supported by the drawing editor.
    return object?.type === 'Feature' &&
      object.geometry &&
      'coordinates' in object.geometry &&
      object.geometry.coordinates.length
      ? object
      : null;
  }

  calculateLayerDomain(
    dataset: KeplerDataset,
    visualChannel: VisualChannel
  ): DomainStops | VisualChannelDomain {
    const defaultDomain = [0, 1];

    const field = this.config[visualChannel.field];
    const scale = this.config[visualChannel.scale];
    if (!field) {
      // if colorField or sizeField were set back to null
      return defaultDomain;
    }

    if (
      this.config.visConfig.dynamicColor &&
      visualChannel.key === 'color' &&
      Array.isArray(this.config.colorDomain) &&
      (scale === SCALE_TYPES.quantile ||
        scale === SCALE_TYPES.quantize ||
        scale === SCALE_TYPES.ordinal)
    ) {
      return this.config.colorDomain;
    }

    if (scale === SCALE_TYPES.quantile && isDomainQuantiles(field?.filterProps?.domainQuantiles)) {
      return field.filterProps.domainQuantiles;
    }
    if (isDomainStops(field?.filterProps?.domainStops)) {
      return field.filterProps.domainStops;
    }

    const domain = field.metadata?.tileVisualDomain ?? field.filterProps?.domain;
    return Array.isArray(domain) ? domain : defaultDomain;
  }

  getScaleOptions(channelKey: string): string[] {
    let options = KeplerLayer.prototype.getScaleOptions.call(this, channelKey);

    // Jenks needs the full value distribution, which tilesets don't provide.
    options = options.filter(scale => scale !== SCALE_TYPES.jenks);

    const channel = this.visualChannels[channelKey];
    const field = this.config[channel.field];
    if (
      field &&
      !(
        isDomainQuantiles(field.filterProps?.domainQuantiles) ||
        (channelKey === 'color' && this.config.visConfig.dynamicColor) ||
        // Preserve saved Quantile only while the field is waiting to bind to the table.
        (!field.filterProps &&
          (field.fieldIdx ?? -1) < 0 &&
          this.config[channel.scale] === SCALE_TYPES.quantile)
      )
    ) {
      options = options.filter(scale => scale !== SCALE_TYPES.quantile);
    }

    return options;
  }

  accessRowValue(
    field?: KeplerField,
    indexKey?: number | null
  ): (field: KeplerField, datum: Feature) => number | null {
    // if is indexed field
    if (isIndexedField(field) && indexKey != null) {
      const fieldName = field?.indexBy?.mappedValue[indexKey];
      if (fieldName) {
        return (f, datum) => {
          if (datum.properties) {
            return readTileProperty(f, datum.properties[fieldName]);
          }
          // TODO debug this with indexed tiled dataset
          return datum[fieldName];
        };
      }
    }

    // default
    return (f, datum) => {
      if (f && datum.properties) {
        return readTileProperty(f, datum.properties[f.name]);
      }
      // support picking & highlighting
      return f ? datum[f.fieldIdx] : null;
    };
  }

  updateLayerMeta(dataset: KeplerDataset, datasets: KeplerDatasets): void {
    if (dataset.type !== DatasetType.VECTOR_TILE) {
      return;
    }

    const datasetMeta = dataset.metadata as VectorTileMetadata & VectorTileDatasetMetadata;
    this.updateMeta({
      datasetId: dataset.id,
      datasets,
      bounds: datasetMeta.bounds
    });
  }

  formatLayerData(
    datasets: KeplerDatasets,
    oldLayerData: unknown,
    animationConfig: AnimationConfig
  ): LayerData {
    const {dataId} = this.config;
    if (!notNullorUndefined(dataId)) {
      return {tileSource: null};
    }
    const dataset = datasets[dataId];

    const datasetMetadata =
      dataset?.type === DatasetType.VECTOR_TILE
        ? (dataset.metadata as VectorTileMetadata & VectorTileDatasetMetadata)
        : undefined;
    const tilesetDataUrl = datasetMetadata?.tilesetDataUrl;
    const remoteTileFormat = datasetMetadata?.remoteTileFormat;
    const tileSource = this.tileSourceSelector(
      dataId,
      // Same-ID updates can republish an archive at the same URL.
      dataset.dataRevision,
      remoteTileFormat,
      tilesetDataUrl,
      remoteTileFormat === RemoteTileFormat.MVT
        ? datasetMetadata?.tilesetMetadataUrl ?? null
        : null,
      dataset.metadata?.localPMTilesFile
    );
    this.currentTileSource = tileSource;

    const indexKey = this.config.animation.enabled ? animationConfig.currentTime : null;
    const filters = (dataset.filterRecord?.cpu || []).filter(
      filter =>
        filter.type === FILTER_TYPES.multiSelect ||
        filter.type === FILTER_TYPES.select ||
        filter.type === FILTER_TYPES.range ||
        filter.type === FILTER_TYPES.timeRange
    );
    // Large spans and shifting the origin of real values can collapse neighbors in float32.
    for (const filter of dataset.filterRecord?.gpu || []) {
      const field = dataset.fields[getDatasetFieldIndexForFilter(dataId, filter)];
      const visualDomain = field?.metadata?.tileVisualDomain;
      if (
        filter.type === FILTER_TYPES.range &&
        filter.domain &&
        ((field?.type === 'real' && visualDomain && !isEqual(visualDomain, filter.domain)) ||
          (field?.type === 'integer' &&
            (filter.domain[1] - filter.domain[0] > 2 ** 24 ||
              !Number.isInteger(filter.domain[0]) ||
              !filter.value.every(Number.isInteger))))
      ) {
        filters.push(filter);
      }
    }
    const categoryIndexKey = filters.some(
      filter =>
        filter.enabled !== false &&
        isIndexedField(dataset.fields[getDatasetFieldIndexForFilter(dataId, filter)])
    )
      ? indexKey
      : null;

    return {
      ...super.formatLayerData(datasets, oldLayerData, animationConfig),
      tilesetDataUrl: typeof tilesetDataUrl === 'string' ? getTileUrl(tilesetDataUrl) : null,
      tileSource,
      // A binary category avoids deck.gl's distinct-category limit and preserves
      // cached feature arrays and picking indexes, alongside all numeric channels.
      getFilterCategory: this.filterCategorySelector(
        dataId,
        dataset.fields,
        dataset.dataContainer,
        categoryIndexKey,
        ...filters
      )
    };
  }

  hasHoveredObject(objectInfo) {
    if (super.hasHoveredObject(objectInfo)) {
      const content = objectInfo?.tile?.content;
      const features = Array.isArray(content) ? content : content?.features;
      return features?.[objectInfo.index] ?? null;
    }
    return null;
  }

  renderSubLayers(props: Record<string, any>): DeckLayer | DeckLayer[] {
    let {data} = props;

    data = data?.shape === 'geojson-table' ? data.features : data;
    if (!data?.length) {
      return [];
    }

    const tile: Tile2DHeader = props.tile;
    const zoom = tile.index.z;

    return new GeoJsonLayer({
      ...props,
      data,
      getFillColor: props.getFillColorByZoom ? props.getFillColor(zoom) : props.getFillColor,
      getLineColor: props.getLineColorByZoom ? props.getLineColor(zoom) : props.getLineColor,
      getElevation: props.getElevationByZoom ? props.getElevation(zoom) : props.getElevation,
      // radius for points
      pointRadiusScale: props.pointRadiusScale,
      pointRadiusUnits: props.pointRadiusUnits,
      getPointRadius: props.getPointRadius,
      // For some reason tile Layer reset autoHighlight to false
      pickable: true,
      autoHighlight: true,
      stroked: props.stroked,
      // wrapLongitude: true causes missing side polygon when extrude is enabled
      wrapLongitude: false
    });
  }

  // generate a deck layer
  renderLayer(opts: VectorTileLayerRenderOptions): DeckLayer[] {
    const {mapState, data, animationConfig, gpuFilter, objectHovered, layerCallbacks} = opts;
    const {animation, visConfig} = this.config;

    this.setLayerDomain = layerCallbacks.onSetLayerDomain;
    this.initializeBoundsDefault(opts);

    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const getFilterCategory = data.getFilterCategory || NO_CATEGORY_FILTER;
    // Keep the categorical channel enabled even when no categorical filter is active,
    // so filters can be added to already initialized tile sublayers.
    defaultLayerProps.extensions = defaultLayerProps.extensions.map(
      extension => new DataFilterExtension({...extension.opts, categorySize: 1})
    );
    const eleZoomFactor = this.getElevationZoomFactor(mapState);

    const transitions = this.config.visConfig.transition
      ? {
          getFillColor: {
            duration: animationConfig.duration
          },
          getElevation: {
            duration: animationConfig.duration
          }
        }
      : undefined;

    const colorField = this.config.colorField as KeplerField;
    const heightField = this.config.heightField as KeplerField;
    const strokeColorField = this.config.strokeColorField as KeplerField;
    const sizeField = this.config.sizeField as KeplerField;
    const radiusField = this.config.radiusField as KeplerField;

    if (data.tileSource) {
      const hoveredFeature = this.hasHoveredObject(objectHovered);
      const hoveredObject =
        hoveredFeature && getFilterCategory(hoveredFeature) ? hoveredFeature : null;

      // Resolve unique id property: use configured uniqueIdField if set, otherwise infer
      let uniqueIdProperty: string | undefined;
      let highlightedFeatureId: string | number | undefined;
      if (hoveredObject && hoveredObject.properties) {
        uniqueIdProperty =
          this.config.uniqueIdField ??
          UUID_CANDIDATES.find(k => hoveredObject.properties && k in hoveredObject.properties);
        highlightedFeatureId = uniqueIdProperty
          ? hoveredObject.properties[uniqueIdProperty]
          : (hoveredObject as any).id;
      }

      const pointRadiusProps = {
        getPointRadius: data.getPointRadius,
        pointRadiusUnits: visConfig.radiusUnits ? 'pixels' : 'meters',
        pointRadiusScale: radiusField ? visConfig.radius : 1,
        pointRadiusMinPixels: 1
      } satisfies Partial<GeoJsonLayerProps>;
      const pointRadiusTriggers = {
        getPointRadius: {
          radius: visConfig.radius,
          radiusField: this.config.radiusField,
          radiusScale: this.config.radiusScale,
          radiusDomain: this.config.radiusDomain,
          radiusRange: visConfig.radiusRange,
          currentTime: isIndexedField(radiusField) ? animationConfig.currentTime : null
        }
      };

      // Build per-tile clipped overlay to draw only the outer stroke of highlighted feature per tile
      const perTileOverlays = this._getPerTileOverlays(hoveredObject, {
        defaultLayerProps,
        visConfig,
        uniqueIdProperty,
        pointRadiusProps: {...pointRadiusProps, updateTriggers: pointRadiusTriggers},
        getFilterCategory,
        // In globe mode use the lng/lat-based GlobeClipExtension for the hover
        // outline (see mvt-layer.ts: the stock common-space clip slices diagonally
        // through the sphere geometry).
        isGlobeMode: Boolean((mapState as any)?.globe?.enabled)
      });

      const layers = [
        new CustomMVTLayer({
          ...defaultLayerProps,
          ...data,
          onViewportLoad: this.onViewportLoad,
          data: isBlob(data.tileSource.data) ? data.tileSource.data : data.tilesetDataUrl,
          getTileData: data.tileSource?.getTileData,
          tileSource: data.tileSource,
          getFilterValue: this.getGpuFilterValueAccessor(opts),
          filterRange: gpuFilter.filterRange,
          getFilterCategory,
          filterCategories: FILTER_CATEGORIES,
          lineWidthUnits: 'pixels',

          binary: false,
          elevationScale: visConfig.elevationScale * eleZoomFactor,
          extruded: visConfig.enable3d,
          stroked: visConfig.stroked,

          // TODO: this is hard coded, design a UI to allow user assigned unique property id
          uniqueIdProperty,
          highlightedFeatureId,
          renderSubLayers: this.renderSubLayers,
          ...pointRadiusProps,
          autoHighlight: true,
          highlightColor: DEFAULT_HIGHLIGHT_FILL_COLOR,
          pickable: true,
          transitions,
          updateTriggers: {
            ...pointRadiusTriggers,
            // A new archive can keep the same URL and tile coordinates.
            getTileData: [data.tileSource],
            getFilterCategory,
            getFilterValue: {
              ...gpuFilter.filterValueUpdateTriggers,
              currentTime: animation.enabled ? animationConfig.currentTime : null
            },
            getFillColor: {
              color: this.config.color,
              colorField: this.config.colorField,
              colorScale: this.config.colorScale,
              colorDomain: this.config.colorDomain,
              colorRange: visConfig.colorRange,
              hideNulls: visConfig.hideNulls,
              currentTime: isIndexedField(colorField) ? animationConfig.currentTime : null
            },
            getElevation: {
              heightField: this.config.heightField,
              heightScaleType: this.config.heightScale,
              heightRange: visConfig.heightRange,
              currentTime: isIndexedField(heightField) ? animationConfig.currentTime : null
            },
            getLineColor: {
              strokeColor: visConfig.strokeColor,
              strokeColorField: this.config.strokeColorField,
              // @ts-expect-error prop not in LayerConfig
              strokeColorScale: this.config.strokeColorScale,
              // @ts-expect-error prop not in LayerConfig
              strokeColorDomain: this.config.strokeColorDomain,
              // FIXME: Strip out empty arrays from individual color map steps, and replace with `null`, otherwise the layer may show the incorrect color.
              // So far it seems that it uses the previous color chosen in the palette rather than the currently chosen color for the specific custom ordinal value when there are "sparse" color maps.
              // In other words, a color map with "holes" of colors with unassigned field values, which may have been assigned in the past.
              // For example "abc" was green, stored as `["abc"]`. Then "abc" was reassigned to the red color map step, stored as `["abc"]`. Now the green color map step's stored value is `[]`, and the layer will incorrectly still render "abc" in green.
              // Quick patch example:
              // strokeColorRange: visConfig?.strokeColorRange?.colorMap?.map(cm =>
              //   cm[0]?.length === 0 ? [null, cm[1]] : cm
              // ),
              // Note: for regular scales the colorMap in the above patch is undefined and breaks strokeColorRange update trigger.
              strokeColorRange: visConfig.strokeColorRange,
              currentTime: isIndexedField(strokeColorField) ? animationConfig.currentTime : null
            },
            getLineWidth: {
              sizeRange: visConfig.sizeRange,
              strokeWidth: visConfig.strokeWidth,
              sizeField: this.config.sizeField,
              sizeScale: this.config.sizeScale,
              sizeDomain: this.config.sizeDomain,
              currentTime: isIndexedField(sizeField) ? animationConfig.currentTime : null
            }
          },
          _subLayerProps: this.subLayerPropsSelector(visConfig, mapState),
          loadOptions: {
            mvt: getLoaderOptions().mvt
          }
        }),
        // render hover layer for features with no unique id property and no highlighted feature id
        ...(hoveredObject && !uniqueIdProperty && !highlightedFeatureId
          ? [
              new GeoJsonLayer({
                // @ts-expect-error props not typed?
                ...objectHovered.sourceLayer?.props,
                ...(this.getDefaultHoverLayerProps() as any),
                ...pointRadiusProps,
                visible: defaultLayerProps.visible,
                wrapLongitude: false,
                data: [hoveredObject],
                getLineColor: DEFAULT_HIGHLIGHT_STROKE_COLOR,
                getFillColor: DEFAULT_HIGHLIGHT_FILL_COLOR,
                getLineWidth: visConfig.strokeWidth + 1,
                lineWidthUnits: 'pixels',
                stroked: true,
                filled: true
              })
            ]
          : []),
        ...perTileOverlays,
        ...(visConfig.showBounds
          ? tileLayerBoundsLayer(defaultLayerProps.id, {
              bounds: data.bounds,
              visible: defaultLayerProps.visible,
              tileSource: data.tileSource,
              minZoom: data.minZoom,
              maxZoom: data.maxZoom,
              zoom: mapState.zoom
            })
          : [])
      ];

      return layers;
    }
    return [];
  }

  /**
   * Build per-tile clipped overlay to draw only the outer stroke of highlighted feature per tile
   * @param hoveredObject
   */
  _getPerTileOverlays(
    hoveredObject: Feature,
    options: {
      defaultLayerProps: any;
      visConfig: any;
      uniqueIdProperty?: string;
      pointRadiusProps?: Partial<GeoJsonLayerProps>;
      isGlobeMode?: boolean;
      getFilterCategory: (feature: Feature) => number;
    }
  ): DeckLayer[] {
    let perTileOverlays: DeckLayer[] = [];
    if (hoveredObject) {
      try {
        const tiles = this.tileDataset?.getTiles?.() || [];
        // Derive hovered id from hoveredObject
        const hoveredId = options.uniqueIdProperty
          ? String(hoveredObject?.properties?.[options.uniqueIdProperty])
          : String((hoveredObject as any)?.id);

        // Group matched fragments by tile id
        const byTile: Record<string, Feature[]> = {};
        for (const tile of tiles) {
          const content = (tile as any)?.content;
          const features = content?.shape === 'geojson-table' ? content.features : content;
          if (!Array.isArray(features)) continue;
          const tileId = (tile as any).id;
          let cached = this.hoverOutlineCache.get(features);
          if (
            !cached ||
            cached.hoveredId !== hoveredId ||
            cached.uniqueIdProperty !== options.uniqueIdProperty ||
            cached.getFilterCategory !== options.getFilterCategory
          ) {
            const matches = features.filter(f => {
              const fid = options.uniqueIdProperty
                ? f.properties?.[options.uniqueIdProperty]
                : f.id;
              return fid !== undefined && String(fid) === hoveredId && options.getFilterCategory(f);
            });
            cached = {
              hoveredId,
              uniqueIdProperty: options.uniqueIdProperty,
              getFilterCategory: options.getFilterCategory,
              matches
            };
            this.hoverOutlineCache.set(features, cached);
          }
          if (cached.matches.length) byTile[tileId] = cached.matches;
        }

        perTileOverlays = Object.entries(byTile).map(([tileId, feats]) => {
          const tile = tiles.find((t: any) => String(t.id) === String(tileId));
          const bounds = tile?.boundingBox
            ? [...tile.boundingBox[0], ...tile.boundingBox[1]]
            : undefined;
          return new GeoJsonLayer({
            ...(this.getDefaultHoverLayerProps() as any),
            ...options.pointRadiusProps,
            id: `${options.defaultLayerProps.id}-hover-outline-${tileId}`,
            visible: options.defaultLayerProps.visible,
            wrapLongitude: false,
            data: feats,
            getLineColor: DEFAULT_HIGHLIGHT_STROKE_COLOR,
            getFillColor: [0, 0, 0, 0],
            getLineWidth: options.visConfig.strokeWidth + 1,
            lineWidthUnits: 'pixels',
            lineJointRounded: true,
            lineCapRounded: true,
            stroked: true,
            filled: false,
            clipBounds: bounds,
            extensions: bounds
              ? [options.isGlobeMode ? new GlobeClipExtension() : new ClipExtension()]
              : []
          });
        });
      } catch {
        perTileOverlays = [];
      }
    }
    return perTileOverlays;
  }
}
