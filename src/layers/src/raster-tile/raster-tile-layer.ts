// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {COORDINATE_SYSTEM, Layer as DeckLayer} from '@deck.gl/core';
import {TileLayer, GeoBoundingBox} from '@deck.gl/geo-layers';
import {PMTilesSource, PMTilesTileSource} from '@loaders.gl/pmtiles';
import type {TypedArray} from '@loaders.gl/loader-utils';
import type {TextureProps} from '@luma.gl/core';
type Texture2DProps = Partial<TextureProps> & Record<string, any>;
import memoize from 'es-toolkit/compat/memoize';
import {isBlob} from 'es-toolkit';

import {PathLayer, TextLayer} from '@deck.gl/layers';
import {DatasetType, PMTilesType, LAYER_TYPES} from '@kepler.gl/constants';
import {RasterLayer, RasterMeshLayer} from '@kepler.gl/deckgl-layers';
import {
  LayerBaseConfig,
  LayerColorConfig,
  LayerHeightConfig,
  VisualChannel,
  VisConfigColorRange,
  VisConfigSelection,
  VisConfigBoolean,
  VisConfigInput,
  VisConfigRange,
  VisConfigNumber,
  LayerAnimatableProp,
  BindedLayerCallbacks
} from '@kepler.gl/types';

import {notNullorUndefined, withPublicTitilerCorsCacheKey} from '@kepler.gl/common-utils';
import {
  Datasets,
  KeplerTable as KeplerDataset,
  openCOG,
  VectorTileMetadata
} from '@kepler.gl/table';
import {RasterElevationSource} from '@kepler.gl/utils';
import type {Feature, Polygon} from 'geojson';

import {
  rasterVisConfigs,
  PRESET_OPTIONS,
  CATEGORICAL_COLORMAP_ID,
  DATA_SOURCE_COLOR_DEFAULTS,
  HIGH_BIT_COLOR_DEFAULTS
} from './config';
import {getRasterElevationSource, isRasterElevationAvailable} from './dem-terrain';
import type {COGSource} from '@developmentseed/deck.gl-geotiff';
import {loadCOGRuntime, type COGRuntime} from './cog-runtime';
import {
  getDirectCOGBands,
  getDirectCOGOpacity,
  loadDirectCOGTile,
  renderDirectCOGTile,
  toIdentifiableTiles
} from './direct-cog';
import {generateCategoricalColormapTexture, getModules} from './gpu-utils';
import {getSTACImageRequests, loadImages, loadTerrain, memoizedLoadColormap} from './image';
import RasterIcon from './raster-tile-icon';
import {
  computeRasterZonalStats,
  formatRasterIdentifyRows,
  getTitilerPointRows,
  sampleRasterTileAtLngLat,
  zonalStatsToProperties,
  rasterZonalStatsToSidecar,
  type RasterIdentifyContext,
  type RasterPointRow
} from './raster-tile-identify';
import {
  downloadBlob,
  fetchTitilerBboxPng,
  mosaicTilesToPng,
  polygonBbox,
  polygonToBboxRectangle
} from './raster-tile-extract';
import {getSingleCOGUrlParams, getTitilerPointUrl} from './url';
import {
  getDataSourceParams,
  getDataType,
  getMaxRequests,
  getUsableAssets,
  bboxIntersects,
  computeZRange,
  getSTACBounds,
  getEOBands,
  filterAvailablePresets,
  getSingleBandPresetOptions,
  getImageMinMax,
  getMinMaxFromTile2DHeaders,
  isColormapAllowed,
  isRescalingAllowed
} from './raster-tile-utils';
import {
  GetTileDataCustomProps,
  GetTileDataDefaultProps,
  GetTileDataProps,
  RenderSubLayersProps,
  GetTileDataOutput,
  DataSourceParams,
  KeplerRasterDataset,
  Tile2DHeader,
  PresetOption,
  ExtendedKeplerSTAC,
  CompleteSTACObject,
  ColormapImageData
} from './types';

import {FindDefaultLayerPropsReturnValue} from '../layer-utils';
import {default as KeplerLayer, LayerBaseConfigPartial} from '../base-layer';

const RASTER_MESH_DATA = [1];

/**
 * Extract attribution from STAC metadata providers array.
 * STAC Items carry providers in properties.providers, Collections at top-level.
 * Falls back to collection name or title when providers are absent.
 * Returns null when no meaningful attribution can be determined.
 */
function extractSTACAttribution(stac: CompleteSTACObject): {title: string; url: string} | null {
  const providers = (stac as any).providers || (stac as any).properties?.providers;
  if (Array.isArray(providers) && providers.length > 0) {
    const producer = providers.find(p => p.roles?.includes('producer'));
    const host = providers.find(p => p.roles?.includes('host'));
    const provider = producer || host || providers[0];
    if (provider?.name) {
      return {title: provider.name, url: provider.url || ''};
    }
  }

  const title = (stac as any).title || (stac as any).properties?.title || (stac as any).collection;
  if (title && typeof title === 'string') {
    const selfLink = ((stac as any).links || []).find(l => l.rel === 'self');
    return {title, url: selfLink?.href || ''};
  }

  return null;
}

// Adjust tileSize to devicePixelRatio, but not higher than 2 to reduce requests to server
const devicePixelRatio: number = Math.min(
  2,
  (typeof window !== 'undefined' && window.devicePixelRatio) || 1
);

// Global counter that represents the number of tiles currently being loaded across all the raster tile layers
let tilesBeingLoaded = 0;

// This is a temp solution to track loading
export const getNumRasterTilesBeingLoaded = () => {
  return tilesBeingLoaded;
};

export const LOAD_ELEVATION_AFTER_ZOOM = 8.9;

const getShouldLoadTerrain = (stac, mapState, visConfig) => {
  // Dense meshes built from DEM tiles turn into noise on the globe when zoomed in
  if (mapState.globe?.enabled && getRasterElevationSource(stac)) {
    return false;
  }
  return Boolean(
    // either DEM tiles or a raster tile server with elevation support, also for PMTiles
    isRasterElevationAvailable(stac) &&
      // check the switch from the layer configurator
      visConfig.enableTerrain &&
      // disabled in Top view by default
      (mapState.dragRotate || visConfig.enableTerrainTopView)
  );
};

export type RasterTileLayerVisConfigCommonSettings = {
  opacity: VisConfigNumber;
  allowHover: VisConfigBoolean;
  enableTerrain: VisConfigBoolean;
  enableTerrainTopView: VisConfigBoolean;
  showTileBorders: VisConfigBoolean;
  showTileDebugInfo: VisConfigBoolean;
  zoomOffset: VisConfigNumber;
};

export type RasterTileLayerVisConfigSettings = RasterTileLayerVisConfigCommonSettings & {
  preset: VisConfigSelection;
  useSTACSearching: VisConfigBoolean;
  stacSearchProvider: VisConfigSelection;
  startDate: VisConfigInput;
  endDate: VisConfigInput;
  dynamicColor: VisConfigBoolean;
  useBandStatistics: VisConfigBoolean;
  colormapId: VisConfigSelection;
  colorRange: VisConfigColorRange;
  linearRescalingFactor: VisConfigRange;
  nonLinearRescaling: VisConfigBoolean;
  gammaContrastFactor: VisConfigNumber;
  sigmoidalContrastFactor: VisConfigNumber;
  sigmoidalBiasFactor: VisConfigNumber;
  saturationValue: VisConfigNumber;
  valueThresholdEnabled: VisConfigBoolean;
  valueThreshold: VisConfigInput;
  filterEnabled: VisConfigBoolean;
  filterRange: VisConfigRange;
  _stacQuery: VisConfigInput;
  singleBandName: VisConfigSelection;
  bandOverrides: VisConfigInput;
};

type RasterTileLayerMeta = {
  zRange: number[] | null;
  isPMTiles?: boolean;
  elevationAttribution?: RasterElevationSource['attribution'];
};

export default class RasterTileLayer extends KeplerLayer {
  declare visConfigSettings: RasterTileLayerVisConfigSettings;
  declare meta: RasterTileLayerMeta;

  get animatableProps(): readonly LayerAnimatableProp[] {
    const {visConfig} = this.config;
    const bandCombination = PRESET_OPTIONS[visConfig.preset]?.bandCombination;
    if (this.meta.isPMTiles) return super.animatableProps;
    const hasThreshold =
      bandCombination === 'single' &&
      visConfig.valueThresholdEnabled &&
      typeof visConfig.valueThreshold === 'number' &&
      Number.isFinite(Math.fround(visConfig.valueThreshold));
    const canRescale = !visConfig.colorRange?.colorMap && isRescalingAllowed(bandCombination);
    if (!hasThreshold && !canRescale) return super.animatableProps;

    const props: LayerAnimatableProp[] = [...super.animatableProps];
    if (hasThreshold) {
      const band = this._stac
        ? this.getDataSourceParams(this._stac, visConfig.preset, {
            singleBand: getSingleBandPresetOptions(this._stac, visConfig.singleBandName),
            useBandStatistics: true
          })
        : null;
      const isSupportedValue = (value: unknown): value is number =>
        typeof value === 'number' && Number.isFinite(Math.fround(value));
      const hasBandRange =
        isSupportedValue(band?.minPixelValue) &&
        isSupportedValue(band?.maxPixelValue) &&
        band.minPixelValue <= band.maxPixelValue;
      // Bounds also validate playback. Retain authored values outside the data range,
      // including tracks restored before metadata or tiles have loaded.
      const values = [
        visConfig.valueThreshold,
        ...(this.config.propertyTransitions?.valueThreshold ?? []).flatMap(track => [
          track.startValue,
          track.endValue
        ])
      ].filter(isSupportedValue);
      props.push({
        name: 'valueThreshold',
        label: 'Maximum band value',
        range: [
          Math.min(hasBandRange ? band.minPixelValue : 0, ...values),
          Math.max(hasBandRange ? band.maxPixelValue : 1, ...values)
        ],
        step: 0.01
      });
    }
    if (!canRescale) return props;

    props.push(
      ...[
        ['gammaContrastFactor', 'Gamma contrast'],
        ['sigmoidalContrastFactor', 'Sigmoidal contrast'],
        ['sigmoidalBiasFactor', 'Sigmoidal bias'],
        ['saturationValue', 'Saturation']
      ].map(([name, label]) => ({
        name,
        label,
        range: this.visConfigSettings[name].range,
        step: this.visConfigSettings[name].step
      }))
    );
    return props.filter(
      prop =>
        !['gammaContrastFactor', 'sigmoidalContrastFactor', 'sigmoidalBiasFactor'].includes(
          prop.name
        ) || visConfig.nonLinearRescaling
    );
  }

  /** Min bands image data value, based on the current viewport */
  minViewportPixelValue = Infinity;
  /** Max bands image data value, based on the current viewport */
  maxViewportPixelValue = -Infinity;
  /** Memoized method that calculates data source params */

  /** Callback to trigger a map redraw (stored from layerCallbacks) */
  onRedrawNeeded: (() => void) | undefined;
  /** Track the last rendered preset to detect changes */
  _lastRenderedPreset: string | undefined;
  /** Timeout ID for deferred redraws */
  _redrawTimeout: ReturnType<typeof setTimeout> | undefined;
  /** Viewport tiles currently held by deck.gl, used for identify / extract */
  _loadedTiles: any[] = [];
  /** Bumped whenever `_loadedTiles` changes, so UI can recompute pixel statistics. */
  _loadedTilesVersion = 0;
  _loadedTilesListeners = new Set<() => void>();

  /** Subscribe to loaded-tile changes; returns an unsubscribe function. */
  subscribeLoadedTiles = (listener: () => void): (() => void) => {
    this._loadedTilesListeners.add(listener);
    return () => {
      this._loadedTilesListeners.delete(listener);
    };
  };

  /** Snapshot for `useSyncExternalStore`: changes whenever the loaded tiles do. */
  getLoadedTilesVersion = (): number => this._loadedTilesVersion;
  /** Band/preset context for sampling currently loaded tiles */
  _identifyContext: RasterIdentifyContext = {
    isPMTiles: false,
    bandCombination: 'rgb'
  };
  /** STAC object used by the last render, for Titiler identify / crop */
  _stac: (CompleteSTACObject & ExtendedKeplerSTAC) | null = null;
  _useSTACSearching = false;
  /** Opened file of a dataset that is read without a tile server */
  _cog: {url: string; source: COGSource | null; runtime: COGRuntime | null} | null = null;
  /** Colormap of a dataset that is read without a tile server */
  _cogColormap: {key: string; image: ColormapImageData | null; loading: boolean} | null = null;

  getDataSourceParams: (
    stac: CompleteSTACObject,
    preset: string,
    presetOptions: PresetOption
  ) => DataSourceParams | null;

  // eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
  constructor(props) {
    super(props);
    this.registerVisConfig(rasterVisConfigs);
    // Generated defaults opt in, while old/programmatic configs omit this setting.
    this.config.visConfig.useBandStatistics = props.visConfig?.useBandStatistics === true;

    let cachedSource: CompleteSTACObject | undefined;
    const getCachedParams = memoize(
      getDataSourceParams,
      (_stac, preset, options) =>
        `${preset}-${options?.singleBand?.assetId}-${
          options?.singleBand?.bandIndex
        }-${JSON.stringify(options?.bandOverrides || null)}-${Boolean(options?.useBandStatistics)}`
    );
    this.getDataSourceParams = (stac, preset, options) => {
      // A refreshed or replacement source can reuse the same STAC IDs.
      if (stac !== cachedSource) {
        getCachedParams.cache.clear?.();
        cachedSource = stac;
      }
      return getCachedParams(stac, preset, options);
    };

    this.meta = {zRange: null};
  }

  static findDefaultLayerProps(dataset: KeplerDataset): FindDefaultLayerPropsReturnValue {
    if (dataset.type !== DatasetType.RASTER_TILE) {
      return {props: []};
    }

    const newLayerProp = {
      dataId: dataset.id,
      label: dataset.label,
      isVisible: true,
      // Only newly generated layers opt in; restoring an old map keeps its stretch.
      visConfig: {useBandStatistics: true}
    };

    return {props: [newLayerProp]};
  }

  get type(): string {
    return LAYER_TYPES.rasterTile;
  }

  get name(): string {
    return 'Raster Tile';
  }

  get layerIcon(): KeplerLayer['layerIcon'] {
    return RasterIcon;
  }

  get supportedDatasetTypes(): DatasetType[] {
    return [DatasetType.RASTER_TILE];
  }

  get visualChannels(): Record<string, VisualChannel> {
    const {
      visConfig: {
        colorRange: {colorLegends: categoricalColorLegends}
      }
    } = this.config;
    if (categoricalColorLegends) {
      return {
        color: super.visualChannels.color
      };
    } else {
      return {};
    }
  }

  get requireData(): boolean {
    return true;
  }

  getDefaultLayerConfig(
    props: LayerBaseConfigPartial
  ): LayerBaseConfig & Partial<LayerColorConfig & LayerHeightConfig> {
    return {
      ...super.getDefaultLayerConfig(props),
      colorField: {
        analyzerType: '',
        name: 'Category',
        format: '',
        type: 'string',
        fieldIdx: -1,
        valueAccessor: () => '',
        displayName: 'Category'
      }
    };
  }

  getHoverData(
    object,
    _dataContainer,
    _fields,
    _animationConfig,
    hoverInfo?: {index?: number; coordinate?: number[]}
  ) {
    if (!this.config.visConfig.allowHover) {
      return null;
    }
    if (object?.wmsFeatureInfo) {
      if (Array.isArray(object.wmsFeatureInfo)) {
        const rows: RasterPointRow[] = object.wmsFeatureInfo;
        return {
          rasterFeatureData: rows,
          rasterBands: rows.flatMap(({name, bandValue}) =>
            bandValue === undefined ? [] : [{name, value: bandValue}]
          )
        };
      }
      return {
        rasterFeatureData: [{name: 'Raster', value: String(object.wmsFeatureInfo)}]
      };
    }

    const coordinate = hoverInfo?.coordinate || object?.coordinate;
    if (!Array.isArray(coordinate) || coordinate.length < 2) {
      return null;
    }

    const sample = sampleRasterTileAtLngLat(
      this._loadedTiles,
      coordinate[0],
      coordinate[1],
      this._identifyContext
    );
    if (!sample) {
      return {
        rasterFeatureData: [
          {name: 'Longitude', value: Number(coordinate[0]).toFixed(6)},
          {name: 'Latitude', value: Number(coordinate[1]).toFixed(6)},
          {name: 'Value', value: 'No raster tile loaded'}
        ]
      };
    }

    return {
      rasterFeatureData: formatRasterIdentifyRows(sample, this._identifyContext),
      rasterBands: sample.nodata
        ? []
        : sample.bandValues.map((value, i) => ({name: sample.bandLabels[i], value})),
      isRgba: Boolean(sample.rgba)
    };
  }

  isLayerHovered(objectInfo): boolean {
    if (!this.config.visConfig.allowHover) {
      return false;
    }
    if (!objectInfo?.picked || !objectInfo?.layer) {
      return false;
    }
    const id = objectInfo.layer.props?.id;
    if (id === this.id) {
      return true;
    }
    return (
      typeof id === 'string' &&
      (id.includes(`raster-2d-layer-${this.id}`) || id.includes(`raster-3d-layer-${this.id}`))
    );
  }

  hasHoveredObject(objectInfo: any) {
    if (this.isLayerHovered(objectInfo)) {
      return {
        index: 0,
        ...objectInfo
      };
    }
    return null;
  }

  private isPickable(opts): boolean {
    return Boolean(opts.interactionConfig?.tooltip?.enabled && this.config.visConfig.allowHover);
  }

  /**
   * Per-band means of the loaded pixels inside the exact drawn polygon.
   * Bands without a valid pixel are left out; `pixelCount` is the coverage.
   */
  getBandMeans(feature: Feature<Polygon> | null): {
    pixelCount: number;
    bands: Array<{name: string; value: number}>;
  } | null {
    if (feature?.geometry?.type !== 'Polygon') {
      return null;
    }
    const stats = computeRasterZonalStats(this._loadedTiles, feature, this._identifyContext);
    return {
      pixelCount: stats.pixelCount,
      bands: Object.entries(stats.bands)
        .filter(([, band]) => band.count > 0 && Number.isFinite(band.mean))
        .map(([name, band]) => ({name, value: band.mean}))
    };
  }

  /**
   * Copy zonal stats for pixels currently loaded under a drawn polygon.
   * Also used by Extract data in the editor.
   */
  extractInsideFeature(feature: Feature<Polygon> | null): {
    kind: 'geojson';
    features: Array<{type: 'Feature'; geometry: any; properties: Record<string, string | number>}>;
    rowCount: number;
  } | null {
    if (!feature?.geometry) {
      return null;
    }
    const exportFeature = polygonToBboxRectangle(feature) || feature;
    const stats = computeRasterZonalStats(this._loadedTiles, exportFeature, this._identifyContext);
    if (!stats.pixelCount) {
      return {kind: 'geojson', features: [], rowCount: 0};
    }
    const properties = zonalStatsToProperties(stats, {
      layer: this.config.label,
      preset: this._identifyContext.preset
    });
    return {
      kind: 'geojson',
      features: [
        {
          type: 'Feature',
          geometry: exportFeature.geometry,
          properties
        }
      ],
      rowCount: 1
    };
  }

  /**
   * Download a PNG clip of currently loaded tiles under the polygon, plus a GeoJSON
   * sidecar with the lon/lat bbox rectangle and zonal stats. Tries Titiler bbox crop
   * first for single-asset COGs, then a client mosaic.
   */
  async downloadClip(feature: Feature<Polygon> | null): Promise<{png: boolean; json: boolean}> {
    if (!feature?.geometry) {
      return {png: false, json: false};
    }
    const exportFeature = polygonToBboxRectangle(feature) || feature;
    const stats = computeRasterZonalStats(this._loadedTiles, exportFeature, this._identifyContext);
    const fileBase = (this.config.label || 'raster').replace(/[^\w.-]+/g, '_');
    let json = false;
    let png = false;
    if (stats.pixelCount) {
      const sidecar = rasterZonalStatsToSidecar(stats, {
        layer: this.config.label,
        preset: this._identifyContext.preset,
        geometry: exportFeature.geometry
      });
      downloadBlob(
        new Blob([JSON.stringify(sidecar, null, 2)], {type: 'application/json'}),
        `${fileBase}-clip.json`
      );
      json = true;
    }
    const bbox = polygonBbox(exportFeature);

    if (
      this._stac &&
      !this._identifyContext.isPMTiles &&
      bbox &&
      this._identifyContext.loadAssetIds?.length === 1
    ) {
      try {
        const blob = await fetchTitilerBboxPng({
          stac: this._stac,
          loadAssetId: this._identifyContext.loadAssetIds[0],
          loadBandIndexes: this._identifyContext.loadBandIndexes?.length
            ? this._identifyContext.loadBandIndexes
            : [0],
          bbox
        });
        if (blob) {
          downloadBlob(blob, `${fileBase}-clip.png`);
          return {png: true, json};
        }
      } catch {
        // Fall back to the in-memory mosaic
      }
    }

    try {
      const mosaic = await mosaicTilesToPng(
        this._loadedTiles,
        exportFeature,
        this._identifyContext
      );
      if (mosaic) {
        downloadBlob(mosaic, `${fileBase}-clip.png`);
        png = true;
      }
    } catch {
      // Report a missing PNG to the caller
    }
    return {png, json};
  }

  private async _onClickIdentify(
    layerCallbacks: BindedLayerCallbacks | undefined,
    info: {coordinate?: number[]}
  ): Promise<void> {
    const coordinate = info?.coordinate;
    if (!Array.isArray(coordinate) || coordinate.length < 2) {
      return;
    }
    const rows = await this._fetchTitilerPoint(coordinate[0], coordinate[1]);
    if (rows && rows.length > 0 && layerCallbacks?.onWMSFeatureInfo) {
      layerCallbacks.onWMSFeatureInfo({
        featureInfo: rows,
        // Keep the picking coordinate identity to recognize the current selection.
        coordinate: coordinate as [number, number]
      });
    }
  }

  private async _fetchTitilerPoint(lon: number, lat: number): Promise<RasterPointRow[] | null> {
    const stac = this._stac;
    const assetId = this._identifyContext.loadAssetIds?.[0];
    if (
      !stac?.rasterTileServerUrls?.length ||
      !assetId ||
      stac.type !== 'Feature' ||
      (this._identifyContext.loadAssetIds?.length ?? 0) !== 1
    ) {
      return null;
    }
    try {
      const params = getSingleCOGUrlParams({
        stac: stac as any,
        loadAssetId: assetId,
        loadBandIndexes: this._identifyContext.loadBandIndexes?.length
          ? this._identifyContext.loadBandIndexes
          : [0],
        mask: false
      });
      if (!params) {
        return null;
      }
      const urlInfo = getTitilerPointUrl({
        stac: stac as any,
        useSTACSearching: this._useSTACSearching,
        lon,
        lat
      });
      const response = await fetch(
        withPublicTitilerCorsCacheKey(`${urlInfo.url}?${params.toString()}`)
      );
      if (!response.ok) {
        return null;
      }
      return getTitilerPointRows(await response.json());
    } catch {
      return null;
    }
  }

  // We can render without columns, so we redefine this method
  shouldRenderLayer(): boolean {
    return Boolean(this.type && this.config.isVisible);
  }

  formatLayerData(datasets: Datasets, oldLayerData?: any) {
    const {dataId} = this.config;
    if (!notNullorUndefined(dataId)) {
      return {};
    }
    const dataset = datasets[dataId];

    // call updateData to updateLayerMeta
    const dataUpdateTriggers = this.getDataUpdateTriggers(dataset);
    const triggerChanged = this.getChangedTriggers(dataUpdateTriggers);

    if (triggerChanged && triggerChanged.getMeta) {
      this.updateLayerMeta(dataset as KeplerRasterDataset);
    }

    let tileSource: PMTilesTileSource | null = null;
    if (dataset.metadata?.pmtilesType === PMTilesType.RASTER) {
      const {localPMTilesFile, metadataUrl} = dataset.metadata;
      const source = isBlob(localPMTilesFile) ? localPMTilesFile : metadataUrl;
      // use the old tile source if it exists and matches the new metadataUrl
      const {dataset: oldDataset, tileSource: oldTileSource} = oldLayerData || {};
      if (oldDataset === dataset && oldTileSource?.data === source) {
        tileSource = oldLayerData.tileSource;
      } else {
        tileSource = source ? PMTilesSource.createDataSource(source, {}) : null;
      }
    }

    return {dataset, tileSource};
  }

  updateLayerMeta(dataset: KeplerRasterDataset): void {
    if (dataset.type !== DatasetType.RASTER_TILE) {
      return;
    }

    const stac = dataset.metadata;
    this.updateMeta({
      isPMTiles: stac.pmtilesType === PMTilesType.RASTER,
      elevationAttribution: getRasterElevationSource(stac as ExtendedKeplerSTAC)?.attribution
    });
    if (stac.pmtilesType === PMTilesType.RASTER) {
      const meta: Record<string, any> = {bounds: stac.bounds};
      const firstAttribution =
        Array.isArray(stac.attributions) && stac.attributions.length > 0
          ? stac.attributions[0]
          : null;
      if (typeof firstAttribution === 'string' && firstAttribution) {
        meta.attribution = {title: firstAttribution, url: ''};
      }
      return this.updateMeta(meta);
    }

    const bounds = getSTACBounds(stac);
    if (bounds) {
      // If a STAC Item (i.e. stac.type === 'Feature'), then set map bounds.
      // But we don't want to set bounds for Landsat or Sentinel because it would zoom out to zoom
      // 0, and we don't have low-zoom tiles.
      if (stac.type === 'Feature') {
        this.updateMeta({bounds});
      }
    }

    const attribution = extractSTACAttribution(stac);
    if (attribution) {
      this.updateMeta({attribution});
    }
  }

  /**
   * Run when adding a new dataset
   */
  setInitialLayerConfig(dataset: KeplerDataset): RasterTileLayer {
    const stac = dataset?.metadata as GetTileDataCustomProps['stac'];

    if (!stac) {
      return this;
    }

    if (stac.pmtilesType === PMTilesType.RASTER) {
      return this;
    }

    // When a STAC Collection is added, useStacSearching should be true to prevent a black screen
    this.updateLayerVisConfig({
      useSTACSearching: stac.type === 'Collection'
    });

    // Set singleBandName if there is only one band
    const availableBands = getEOBands(stac) || [];
    if (availableBands?.length === 1) {
      this.updateLayerVisConfig({singleBandName: availableBands[0].name});
    }

    // Change the preset if the default one is not allowed
    const availablePresets = filterAvailablePresets(stac, PRESET_OPTIONS);
    if (
      availablePresets?.length &&
      !availablePresets?.includes(this.visConfigSettings.preset.defaultValue as string)
    ) {
      this.updateLayerVisConfig({preset: availablePresets[0]});
    }

    // Apply improved image processing props only for non single band modes
    const preset = this.config.visConfig.preset;
    const colorDefaults = DATA_SOURCE_COLOR_DEFAULTS[stac.id];
    if (preset !== 'singleBand') {
      if (colorDefaults) {
        this.updateLayerVisConfig(colorDefaults);
      } else {
        const usableAssets = getUsableAssets(stac);
        const dtype = getDataType(usableAssets);
        if (dtype && dtype !== 'uint8' && dtype !== 'float32' && dtype !== 'float64') {
          this.updateLayerVisConfig(HIGH_BIT_COLOR_DEFAULTS);
        }
      }
    }

    /*
    LandSat specifies temporal bounds but the valid data is after end date
    const updatedDates = timeRangeToStacTemporalInterval(
      stac as StacTypes.STACCollection,
      this.config.visConfig.startDate,
      this.config.visConfig.endDate
    );
    this.updateLayerVisConfig(updatedDates);
    */

    return this;
  }

  /**
   * Update zRange of viewport. This is necessary so that tiles in extruded mode are shown properly
   * at high elevations.
   * Derived from https://github.com/visgl/deck.gl/blob/8d824a4b836fee3bfebe6fc962e0f03d8c1dbd0d/modules/geo-layers/src/terrain-layer/terrain-layer.js#L173-L196
   *
   * @param tiles Array of tiles in current viewport
   */
  onViewportLoad(tiles: (Tile2DHeader | null)[]): void {
    this._loadedTiles = tiles.filter(Boolean);
    this._loadedTilesVersion++;
    this._loadedTilesListeners.forEach(listener => listener());
    this.updateMinMaxPixelValue(tiles);
    const newZRange = computeZRange(tiles);
    if (!newZRange) {
      return;
    }

    const {zRange} = this.meta;
    if (!zRange || newZRange[0] < zRange[0] || newZRange[1] > zRange[1]) {
      this.meta.zRange = newZRange;
    }
  }

  /**
   * Update viewport-related minPxelValue and maxPixelValue
   * @param tiles - deck.gl tiles
   */
  updateMinMaxPixelValue(tiles: (Tile2DHeader | null)[]): void {
    const [min, max] = getMinMaxFromTile2DHeaders(tiles);
    this.minViewportPixelValue = min;
    this.maxViewportPixelValue = max;
  }

  /**
   * Calculate min and max values of input raster band image properties
   * and update `minBandsValue` and `maxBandsValue`
   * @param images - raster band image properties
   * @return [min, max] pixel values for the tile
   */
  getMinMaxPixelValues(images: Texture2DProps[] | null): [number, number] {
    let minPixelValue = Infinity;
    let maxPixelValue = -Infinity;
    if (images) {
      for (const image of images) {
        const [min, max] = getImageMinMax(image.data as TypedArray);
        if (typeof min === 'number') {
          minPixelValue = Math.min(min, minPixelValue);
        }
        if (typeof max === 'number') {
          maxPixelValue = Math.max(max, maxPixelValue);
        }
      }
    }
    return [minPixelValue, maxPixelValue];
  }

  // generate a deck layer
  renderLayer(opts): TileLayer<any>[] {
    const {data, layerCallbacks} = opts;

    // Store callback to trigger map redraw when sublayers need async re-render
    this.onRedrawNeeded = layerCallbacks?.onRedrawNeeded;

    // Detect preset changes and schedule a deferred redraw so that
    // deck.gl re-renders sublayers after the new pipeline compiles
    const currentPreset = this.config.visConfig?.preset;
    if (this._lastRenderedPreset !== undefined && this._lastRenderedPreset !== currentPreset) {
      if (this._redrawTimeout) clearTimeout(this._redrawTimeout);
      this._redrawTimeout = setTimeout(() => {
        this._redrawTimeout = undefined;
        this.onRedrawNeeded?.();
      }, 100);
    }
    this._lastRenderedPreset = currentPreset;

    if (data?.dataset?.metadata?.pmtilesType === PMTilesType.RASTER) {
      return data.tileSource ? this.renderPMTilesLayer(opts) : [];
    }
    return this.renderStacLayer(opts);
  }

  private renderStacLayer(opts): TileLayer<any>[] {
    const {data, mapState, experimentalContext, layerCallbacks} = opts;
    const stac = data?.dataset?.metadata as GetTileDataCustomProps['stac'];

    // If a tabular dataset is loaded, and then the layer type is switched from Point to Raster Tile
    // layer, this `stac` object will exist but will not be raster metadata
    if (!stac || !stac.stac_version) {
      return [];
    }

    const {visConfig} = this.config;
    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const {id, opacity, visible, idx} = defaultLayerProps;
    const pickable = this.isPickable(opts);

    const hasShadowEffect = experimentalContext?.hasShadowEffect;

    const {
      preset,
      colormapId,
      linearRescaling,
      linearRescalingFactor,
      nonLinearRescaling,
      gammaContrastFactor,
      sigmoidalContrastFactor,
      sigmoidalBiasFactor,
      saturationValue,
      filterEnabled,
      filterRange,
      valueThresholdEnabled,
      valueThreshold,
      useSTACSearching,
      stacSearchProvider,
      startDate,
      endDate,
      _stacQuery,
      singleBandName,
      colorRange: {colorMap: categoricalColorMap},
      dynamicColor,
      bandOverrides
    } = visConfig;

    const shouldLoadTerrain = getShouldLoadTerrain(stac, mapState, visConfig);

    if (new Date(endDate) < new Date(startDate)) {
      return [];
    }

    const {bandCombination} = PRESET_OPTIONS[preset];

    const useBandStatistics =
      visConfig.useBandStatistics && bandCombination === 'single' && !categoricalColorMap;
    const singleBand = getSingleBandPresetOptions(stac, singleBandName);
    let parsedOverrides: Record<string, string> | null = null;
    if (bandOverrides && typeof bandOverrides === 'string') {
      try {
        parsedOverrides = JSON.parse(bandOverrides);
      } catch {
        parsedOverrides = null;
      }
    } else if (bandOverrides) {
      parsedOverrides = bandOverrides as unknown as Record<string, string>;
    }
    const dataSourceParams: DataSourceParams | null = this.getDataSourceParams(stac, preset, {
      singleBand,
      bandOverrides: parsedOverrides,
      useBandStatistics
    });

    if (!dataSourceParams) {
      return [];
    }

    const {
      minZoom,
      maxZoom,
      globalBounds,
      loadAssetIds,
      loadBandIndexes,
      renderBandIndexes,
      dataType,
      minPixelValue: dsMinPixelValue,
      maxPixelValue: dsMaxPixelValue,
      minCategoricalBandValue,
      maxCategoricalBandValue
    } = dataSourceParams;

    const needsViewportRange = useBandStatistics && !Number.isFinite(dsMinPixelValue);
    const minPixelValue =
      !dynamicColor && Number.isFinite(dsMinPixelValue)
        ? dsMinPixelValue
        : this.minViewportPixelValue;
    const maxPixelValue =
      !dynamicColor && Number.isFinite(dsMaxPixelValue)
        ? dsMaxPixelValue
        : this.maxViewportPixelValue;

    const getTileDataCustomProps: GetTileDataCustomProps = {
      stac,
      loadAssetIds,
      loadBandIndexes,
      colormapId,
      shouldLoadTerrain,
      globalBounds,
      useSTACSearching,
      stacSearchProvider,
      startDate,
      endDate,
      _stacQuery,
      categoricalColorMap,
      minCategoricalBandValue,
      maxCategoricalBandValue
    };

    this._stac = stac;
    this._useSTACSearching = Boolean(useSTACSearching);
    this._identifyContext = {
      isPMTiles: false,
      bandCombination,
      preset,
      loadAssetIds,
      loadBandIndexes,
      renderBandIndexes
    };

    const styleProps = {
      renderBandIndexes,
      opacity,
      linearRescaling,
      linearRescalingFactor,
      nonLinearRescaling,
      useBandStatistics,
      minPixelValue,
      maxPixelValue,
      gammaContrastFactor,
      sigmoidalContrastFactor,
      sigmoidalBiasFactor,
      saturationValue,
      bandCombination,
      filterEnabled,
      filterRange,
      valueThreshold: valueThresholdEnabled ? valueThreshold ?? undefined : undefined,
      dataType,
      minCategoricalBandValue,
      maxCategoricalBandValue,
      hasCategoricalColorMap: Boolean(categoricalColorMap),
      hasShadowEffect
    };
    const onTilesLoaded = tiles => {
      this.onViewportLoad(tiles);
      if (
        needsViewportRange &&
        (minPixelValue !== this.minViewportPixelValue ||
          maxPixelValue !== this.maxViewportPixelValue)
      ) {
        this.onRedrawNeeded?.();
      }
    };

    if (stac.directCOG) {
      return this.renderDirectCOG({
        layerProps: {id, idx, pickable, visible, parameters: defaultLayerProps.parameters},
        custom: getTileDataCustomProps,
        styleProps,
        onTilesLoaded
      });
    }

    const tileLayer = new TileLayer<any, RenderSubLayersProps>({
      id,
      idx,
      pickable,
      minZoom,
      maxZoom,
      tileSize: 512 / devicePixelRatio,
      zoomOffset: visConfig.zoomOffset || 0,
      getTileData: (args: any) => this.getTileData({...args, ...getTileDataCustomProps}),
      onViewportLoad: onTilesLoaded,
      onClick: pickable
        ? info => {
            void this._onClickIdentify(layerCallbacks, info);
          }
        : undefined,
      // @ts-expect-error - TS doesn't know we'll pass appropriate props here
      renderSubLayers: renderSubLayersStac,
      maxRequests: getMaxRequests(stac.rasterTileServerUrls || []),
      // Passing visible on to TileLayer is necessary for split view to work
      visible,
      updateTriggers: {
        getTileData: [
          // Metadata identity changes when the STAC source is replaced.
          stac,
          shouldLoadTerrain,
          // Colormap has changed
          colormapId,
          // assets to be loaded has changed
          ...loadAssetIds,
          // band indexes to be loaded has changed
          ...loadBandIndexes,
          useSTACSearching,
          stacSearchProvider,
          startDate,
          endDate,
          _stacQuery,
          categoricalColorMap,
          minCategoricalBandValue,
          maxCategoricalBandValue
        ]
      },
      // Props for 3D mode
      ...(shouldLoadTerrain
        ? {
            zRange: this.meta.zRange || null,
            refinementStrategy: 'no-overlap'
          }
        : {}),
      ...styleProps,
      onRedrawNeeded: layerCallbacks?.onRedrawNeeded,
      showTileBorders: visConfig.showTileBorders,
      showTileDebugInfo: visConfig.showTileDebugInfo
    });

    return [tileLayer];
  }

  /** Open the file once and redraw when it is ready. */
  private getCOG(url: string) {
    if (this._cog?.url !== url) {
      const cog: NonNullable<RasterTileLayer['_cog']> = {url, source: null, runtime: null};
      this._cog = cog;
      Promise.all([loadCOGRuntime(), openCOG(url)])
        .then(async ([runtime, geotiff]) => {
          cog.source = await runtime.COGSource.open(geotiff);
          cog.runtime = runtime;
          this.onRedrawNeeded?.();
        })
        .catch(error => {
          // eslint-disable-next-line no-console
          console.warn(`Failed to open COG ${url}:`, error);
        });
    }
    return this._cog;
  }

  /** Colormap for the current style. Keeps the previous one while the next is loading. */
  private getCOGColormap({
    colormapId,
    categoricalColorMap,
    minCategoricalBandValue,
    maxCategoricalBandValue
  }: GetTileDataCustomProps) {
    const isCategorical = colormapId === CATEGORICAL_COLORMAP_ID;
    const key = isCategorical
      ? JSON.stringify([categoricalColorMap, minCategoricalBandValue, maxCategoricalBandValue])
      : colormapId;
    if (this._cogColormap?.key !== key) {
      const colormap: NonNullable<RasterTileLayer['_cogColormap']> = {
        key,
        image: this._cogColormap?.image || null,
        loading: !isCategorical
      };
      this._cogColormap = colormap;
      if (isCategorical) {
        colormap.image = generateCategoricalColormapTexture({
          colorMap: categoricalColorMap,
          minValue: minCategoricalBandValue,
          maxValue: maxCategoricalBandValue
        });
      } else {
        Promise.resolve(memoizedLoadColormap(colormapId))
          .then(image => {
            colormap.image = image;
          })
          .catch(() => {
            colormap.image = null;
          })
          .finally(() => {
            colormap.loading = false;
            this.onRedrawNeeded?.();
          });
      }
    }
    return this._cogColormap;
  }

  /**
   * Read tiles straight from a Cloud Optimized GeoTIFF, on the file's own grid and in its own
   * projection. Terrain and STAC search need a tile server, so they do not apply here.
   */
  private renderDirectCOG({
    layerProps,
    custom,
    styleProps,
    onTilesLoaded
  }: {
    layerProps: {
      id: string;
      idx: number;
      pickable: boolean;
      visible: boolean;
      parameters: Record<string, unknown>;
    };
    custom: GetTileDataCustomProps;
    styleProps: Omit<Parameters<typeof renderDirectCOGTile>[1], 'colormap'>;
    onTilesLoaded: (tiles: any[]) => void;
  }): any[] {
    const {stac, loadAssetIds, loadBandIndexes} = custom;
    const asset = (stac.assets as Record<string, any> | undefined)?.[loadAssetIds[0]];
    const bands = getDirectCOGBands(loadBandIndexes, styleProps.renderBandIndexes);

    // Pixel values come from loaded tiles. There is no tile server to ask.
    this._stac = null;
    this._identifyContext = {
      ...this._identifyContext,
      loadAssetIds: bands.map(band => asset?.['eo:bands']?.[band]?.name || `Band ${band + 1}`),
      loadBandIndexes: bands,
      renderBandIndexes: null
    };

    const usesColormap = isColormapAllowed(styleProps.bandCombination);
    const colormap = usesColormap ? this.getCOGColormap(custom) : null;
    const cog = asset?.href ? this.getCOG(asset.href) : null;
    if (!cog?.source || !cog.runtime || (colormap?.loading && !colormap.image)) {
      return [];
    }

    const {source, runtime} = cog;
    const tileStyle = {...styleProps, colormap: colormap?.image || null};
    return [
      new runtime.DirectCOGLayer({
        ...layerProps,
        opacity: getDirectCOGOpacity(styleProps.opacity),
        source,
        pool: runtime.decoderPool,
        getTileData: async (image, options) => {
          tilesBeingLoaded++;
          try {
            // The layer accepts an empty tile, but its types do not say so.
            return (await loadDirectCOGTile(image, {
              ...options,
              bands,
              getMinMax: images => this.getMinMaxPixelValues(images)
            })) as NonNullable<Awaited<ReturnType<typeof loadDirectCOGTile>>>;
          } finally {
            tilesBeingLoaded--;
          }
        },
        renderTile: tile => renderDirectCOGTile(tile, tileStyle),
        onViewportLoad: tiles => onTilesLoaded(toIdentifiableTiles(tiles as any[], source)),
        updateTriggers: {
          getTileData: bands,
          renderTile: [JSON.stringify(styleProps), colormap?.key, colormap?.image]
        }
      })
    ];
  }

  private renderPMTilesLayer(opts): TileLayer<any>[] {
    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const {id, opacity, visible, idx} = defaultLayerProps;
    const pickable = this.isPickable(opts);

    const {data, mapState, layerCallbacks} = opts;
    const metadata = data?.dataset?.metadata as VectorTileMetadata;
    const {visConfig} = this.config;

    const tileSource = data.tileSource;
    const showTileBorders = visConfig.showTileBorders;
    const showTileDebugInfo = visConfig.showTileDebugInfo;
    const minZoom = metadata.minZoom || 0;
    const maxZoom = metadata.maxZoom ?? 30;

    const shouldLoadTerrain = getShouldLoadTerrain(metadata, mapState, visConfig);

    this._stac = null;
    this._identifyContext = {
      isPMTiles: true,
      bandCombination: 'rgb',
      preset: 'pmtiles'
    };

    return [
      new TileLayer<any, RasterTileLayerVisConfigCommonSettings>({
        id,
        idx,
        getTileData: (args: any) =>
          this.getTileDataPMTiles({...args, shouldLoadTerrain, metadata}, tileSource),

        // Assume the pmtiles file support HTTP/2, so we aren't limited by the browser to a certain number per domain.
        maxRequests: 20,

        pickable,
        autoHighlight: showTileBorders,

        onViewportLoad: this.onViewportLoad.bind(this),

        minZoom,
        maxZoom,
        tileSize: 512 / devicePixelRatio,
        zoomOffset: (devicePixelRatio === 1 ? -1 : 0) + (visConfig.zoomOffset || 0),
        // @ts-expect-error - TS doesn't know we'll pass appropriate props here
        renderSubLayers: renderSubLayersPMTiles,

        tileSource,
        showTileBorders,
        showTileDebugInfo,

        visible,
        opacity,

        updateTriggers: {
          getTileData: [shouldLoadTerrain, tileSource?.data]
        },
        // Props for 3D mode
        ...(shouldLoadTerrain
          ? {
              zRange: this.meta.zRange || null,
              refinementStrategy: 'no-overlap'
            }
          : {}),
        onRedrawNeeded: layerCallbacks?.onRedrawNeeded
      })
    ];
  }

  async getTileData(props: GetTileDataProps): Promise<GetTileDataOutput> {
    const {
      shouldLoadTerrain,
      globalBounds,
      bbox: {west, south, east, north},
      index: {z: zoom}
    } = props;

    if (globalBounds && !bboxIntersects(globalBounds, [west, south, east, north])) {
      // tile is outside of STAC object's bounding box; don't fetch tile
      return null;
    }

    const assetRequests = await getSTACImageRequests(props);
    // No assets to load, most likely due to props being invalid/unsupported
    if (!assetRequests) {
      // We still issue the loadTerrain request if applicable
      const terrain =
        shouldLoadTerrain &&
        LOAD_ELEVATION_AFTER_ZOOM < zoom &&
        (await loadTerrain({
          boundsForGeometry: [west, north, east, south],
          index: props.index,
          signal: props.signal,
          rasterElevationSource: getRasterElevationSource(props.stac),
          rasterTileServerUrls: props.stac.rasterTileServerUrls || [],
          rasterServerMaxRetries: props.stac.rasterServerMaxRetries,
          rasterServerRetryDelay: props.stac.rasterServerRetryDelay,
          rasterServerServerErrorsToRetry: props.stac.rasterServerServerErrorsToRetry,
          rasterServerMaxPerServerRequests: props.stac.rasterServerMaxPerServerRequests
        }));
      return {images: null, ...(terrain ? {terrain} : {})};
    }

    tilesBeingLoaded++;

    // Wrap loading images into a try/catch because tiles that are only briefly in view will be
    // aborted. The `AbortController.abort()` creates a DOMException error.
    // Note that since loading is async, try/catch will only work when awaited inside the try block
    try {
      const [images, terrain] = await Promise.all([
        loadImages(assetRequests, props.colormapId, {
          colorMap: props.categoricalColorMap,
          minValue: props.minCategoricalBandValue,
          maxValue: props.maxCategoricalBandValue
        }),
        shouldLoadTerrain && LOAD_ELEVATION_AFTER_ZOOM < zoom
          ? loadTerrain({
              boundsForGeometry: [west, north, east, south],
              index: props.index,
              signal: props.signal,
              rasterElevationSource: getRasterElevationSource(props.stac),
              rasterTileServerUrls: props.stac.rasterTileServerUrls || [],
              rasterServerMaxRetries: props.stac.rasterServerMaxRetries,
              rasterServerRetryDelay: props.stac.rasterServerRetryDelay,
              rasterServerServerErrorsToRetry: props.stac.rasterServerServerErrorsToRetry,
              rasterServerMaxPerServerRequests: props.stac.rasterServerMaxPerServerRequests
            })
          : null
      ]);

      const [min, max] = this.getMinMaxPixelValues(images.imageBands);
      tilesBeingLoaded--;

      // If the fetch returned an ImageData object but without any band arrays
      // (e.g. loadNpyArray silently returned null because the AbortSignal fired
      // just after the HTTP response arrived), treat this as a failed load and
      // return null so deck.gl shows the parent tile as a placeholder and
      // re-requests this tile on the next viewport change.
      if (
        !images.imageBands ||
        (Array.isArray(images.imageBands) && images.imageBands.length === 0)
      ) {
        return null;
      }

      // Add terrain data only if we requested it above
      return {
        images,
        ...(terrain ? {terrain} : {}),
        minPixelValue: min,
        maxPixelValue: max
      };
    } catch (error) {
      tilesBeingLoaded--;
      if ((error as any).name === 'AbortError') {
        // tile was aborted
        return null;
      }

      // Some other unhandled error
      throw error;
    }
  }

  async getTileDataPMTiles(
    props: GetTileDataDefaultProps & {
      shouldLoadTerrain: boolean;
      metadata: {
        rasterElevationSource?: RasterElevationSource | null;
        rasterTileServerUrls: string[];
        rasterServerMaxRetries?: number;
        rasterServerRetryDelay?: number;
        rasterServerServerErrorsToRetry?: number[];
        rasterServerMaxPerServerRequests?: number;
      };
      globalBounds: DataSourceParams['globalBounds'];
    },
    tileSource
  ): Promise<any> {
    const {
      shouldLoadTerrain,
      globalBounds,
      bbox: {west, south, east, north},
      index: {z: zoom},
      metadata
    } = props;

    if (globalBounds && !bboxIntersects(globalBounds, [west, south, east, north])) {
      // tile is outside of STAC object's bounding box; don't fetch tile
      return null;
    }

    tilesBeingLoaded++;

    try {
      const [image] = await Promise.all([tileSource.getTileData(props)]);
      // For nwo check if the base tile exists, as this can cause loading to get stuck with "sparse" PMTiles.
      const terrain =
        image && shouldLoadTerrain && LOAD_ELEVATION_AFTER_ZOOM < zoom
          ? await loadTerrain({
              boundsForGeometry: [west, north, east, south],
              index: props.index,
              signal: props.signal,
              rasterElevationSource: getRasterElevationSource(metadata),
              rasterTileServerUrls: metadata.rasterTileServerUrls,
              rasterServerMaxRetries: metadata.rasterServerMaxRetries,
              rasterServerRetryDelay: metadata.rasterServerRetryDelay,
              rasterServerServerErrorsToRetry: metadata.rasterServerServerErrorsToRetry,
              rasterServerMaxPerServerRequests: metadata.rasterServerMaxPerServerRequests
            })
          : null;

      let minPixelValue: number | null = null;
      let maxPixelValue: number | null = null;
      if (image) {
        const [min, max] = this.getMinMaxPixelValues([{data: image}]);
        minPixelValue = min;
        maxPixelValue = max;
      }
      tilesBeingLoaded--;

      // Add terrain data only if we requested it above
      return {image, minPixelValue, maxPixelValue, ...(terrain ? {terrain} : {})};
    } catch (error) {
      tilesBeingLoaded--;

      if ((error as Error).name === 'AbortError') {
        // tile was aborted
        return null;
      }

      // Some other unhandled error
      throw error;
    }
  }
}

/**
 * Build a TextLayer debug overlay for a single tile.
 * Shown when showTileDebugInfo is enabled regardless of tile load state.
 */
function buildTileDebugLayer(
  id: string,
  tile: {index: {x: number; y: number; z: number}; bbox: unknown},
  status: string,
  extra: string
): TextLayer {
  const bbox = tile.bbox as GeoBoundingBox;
  const {west, south, east, north} = bbox;
  const cx = (west + east) / 2;
  const cy = (south + north) / 2;
  const {x, y, z} = tile.index;
  const label = `[${z}/${x}/${y}]\n${status}${extra ? `\n${extra}` : ''}`;

  return new TextLayer({
    id: `${id}-debug`,
    data: [{position: [cx, cy, 0], text: label}],
    getPosition: d => d.position,
    getText: d => d.text,
    getSize: 12,
    getColor: [255, 255, 80, 230],
    getBackgroundColor: [0, 0, 0, 160],
    background: true,
    backgroundPadding: [3, 2, 3, 2],
    fontWeight: 'bold',
    fontFamily: 'monospace',
    lineHeight: 1.3,
    billboard: true,
    sizeUnits: 'pixels',
    getTextAnchor: 'middle',
    getAlignmentBaseline: 'center'
  });
}

function renderSubLayersStac(props: RenderSubLayersProps): DeckLayer<any> | DeckLayer<any>[] {
  const {
    tile,
    data,
    minPixelValue: globalMinPixelValue,
    maxPixelValue: globalMaxPixelValue,
    showTileDebugInfo
  } = props;
  const bbox = tile.bbox as GeoBoundingBox;
  const {west, south, east, north} = bbox;

  // When debug overlay is on but data hasn't arrived yet, show a placeholder label
  if (!data) {
    if (showTileDebugInfo) {
      return [buildTileDebugLayer(props.id, tile, 'loading…', '')];
    }
    return [];
  }

  const {
    images,
    terrain,
    minPixelValue: tileMinPixelValue,
    maxPixelValue: tileMaxPixelValue
  } = data;

  if (!images || (Array.isArray(images) && images.length === 0)) {
    if (showTileDebugInfo) {
      return [buildTileDebugLayer(props.id, tile, 'NO IMAGES', '')];
    }
    return [];
  }

  // Guard against an ImageData object that loaded but has no band arrays
  // (loadNpyArray returned null e.g. because abort fired after HTTP response).
  if (!images.imageBands || (Array.isArray(images.imageBands) && images.imageBands.length === 0)) {
    if (showTileDebugInfo) {
      return [buildTileDebugLayer(props.id, tile, 'NO BANDS (empty fetch)', '')];
    }
    return [];
  }

  const minPixelValue = Number.isFinite(globalMinPixelValue)
    ? globalMinPixelValue
    : tileMinPixelValue;
  const maxPixelValue = Number.isFinite(globalMaxPixelValue)
    ? globalMaxPixelValue
    : tileMaxPixelValue;
  if (typeof minPixelValue !== 'number' || typeof maxPixelValue !== 'number') {
    if (showTileDebugInfo) {
      return [buildTileDebugLayer(props.id, tile, 'NO RANGE', '')];
    }
    return [];
  }

  const {modules, moduleProps} = getModules({
    images,
    props: {...props, minPixelValue, maxPixelValue}
  });

  const idSuffix = props.hasShadowEffect ? 'shadow' : '';

  const rasterLayer = terrain
    ? new RasterMeshLayer(props, {
        id: `raster-3d-layer-${props.id}-${idSuffix}`,
        data: RASTER_MESH_DATA,
        mesh: terrain,
        images,
        modules,
        moduleProps,

        getPolygonOffset: null,
        coordinateSystem: COORDINATE_SYSTEM.LNGLAT,
        getColor: [255, 255, 255]
      })
    : new RasterLayer(props, {
        id: `raster-2d-layer-${props.id}-${idSuffix}`,
        images,
        modules,
        moduleProps,
        bounds: [west, south, east, north],
        _imageCoordinateSystem: COORDINATE_SYSTEM.CARTESIAN
      });

  const layers: DeckLayer<any>[] = [rasterLayer];

  if (props.showTileBorders) {
    const borderColor: [number, number, number, number] = [0, 255, 0, 200];
    layers.push(
      new PathLayer({
        id: `${props.id}-border`,
        data: [
          [
            [west, north],
            [west, south],
            [east, south],
            [east, north],
            [west, north]
          ]
        ],
        getPath: d => d,
        getColor: borderColor,
        widthMinPixels: 2
      })
    );
  }

  if (showTileDebugInfo) {
    const bandCount = Array.isArray(images.imageBands) ? images.imageBands.length : 0;
    const minStr = Number.isFinite(minPixelValue) ? minPixelValue.toFixed(2) : '?';
    const maxStr = Number.isFinite(maxPixelValue) ? maxPixelValue.toFixed(2) : '?';
    const extra = `bands:${bandCount} min:${minStr} max:${maxStr}${terrain ? ' 3D' : ''}`;
    const status = bandCount === 0 ? 'BANDS MISSING' : 'OK';
    layers.push(buildTileDebugLayer(props.id, tile, status, extra));
  }

  return layers;
}

function renderSubLayersPMTiles(props: {
  id: string;
  data: any;
  tileSource: any;
  showTileBorders: boolean;
  showTileDebugInfo?: boolean;
  minZoom: number;
  maxZoom: number;
  tile: any;
}) {
  const {
    tileSource,
    showTileBorders,
    showTileDebugInfo,
    minZoom,
    maxZoom,
    tile: {
      index: {z: zoom},
      bbox: {west, south, east, north}
    }
  } = props;

  const layers: any[] = [];

  if (props.data?.image) {
    switch (tileSource.mimeType) {
      case 'image/png':
      case 'image/jpeg':
      case 'image/webp':
      case 'image/avif':
        layers.push(getRasterLayerPMTiles(props));
        break;

      default:
        break;
    }
  }

  const borderColor: [number, number, number, number] =
    zoom <= minZoom || zoom >= maxZoom ? [255, 0, 0, 255] : [0, 0, 255, 255];
  if (showTileBorders) {
    layers.push(
      new PathLayer({
        id: `${props.id}-border`,
        data: [
          [
            [west, north],
            [west, south],
            [east, south],
            [east, north],
            [west, north]
          ]
        ],
        getPath: d => d,
        getColor: borderColor,
        widthMinPixels: 4
      })
    );
  }

  if (showTileDebugInfo) {
    const status = props.data?.image ? 'OK' : 'NO IMAGE';
    const extra = `zoom:${zoom} min:${minZoom} max:${maxZoom}`;
    layers.push(buildTileDebugLayer(props.id, props.tile, status, extra));
  }

  return layers;
}

function getRasterLayerPMTiles(props: {id: string; data: any; tile: any}) {
  const {tile, data} = props;
  const bbox = tile.bbox as GeoBoundingBox;
  const {west, south, east, north} = bbox;

  if (!data?.image) {
    return [];
  }

  const images = {imageRgba: {data: data.image}};
  const {terrain} = data;

  const {modules, moduleProps} = getModules({
    images
  });

  return terrain
    ? new RasterMeshLayer(props, {
        id: `raster-3d-layer-${props.id}`,
        // Dummy data
        data: RASTER_MESH_DATA,
        mesh: terrain,
        images,
        modules,
        moduleProps,

        getPolygonOffset: null,
        coordinateSystem: COORDINATE_SYSTEM.LNGLAT,
        // Color to use if surfaceImage is unavailable
        getColor: [255, 255, 255]
        // material: false
      })
    : new RasterLayer(props, {
        id: `raster-2d-layer-${props.id}`,
        data: null as never,
        images,
        modules,
        moduleProps,
        bounds: [west, south, east, north],
        _imageCoordinateSystem: COORDINATE_SYSTEM.CARTESIAN
      });
}
