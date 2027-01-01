// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

export {
  default as Layer,
  OVERLAY_TYPE_CONST,
  LAYER_ID_LENGTH,
  colorMaker,
  layerColors
} from './base-layer';
import {default as PointLayer} from './point-layer/point-layer';
import {default as ArcLayer} from './arc-layer/arc-layer';
import {default as LineLayer} from './line-layer/line-layer';
import {default as GridLayer} from './grid-layer/grid-layer';
export {pointToPolygonGeo} from './grid-layer/grid-utils';
import {default as HexagonLayer} from './hexagon-layer/hexagon-layer';
import {default as GeojsonLayer} from './geojson-layer/geojson-layer';
export {
  defaultElevation,
  defaultElevationOffset,
  defaultLineWidth,
  defaultRadius,
  COLUMN_MODE_TABLE
} from './geojson-layer/geojson-layer';
import {default as ClusterLayer} from './cluster-layer/cluster-layer';
import DonutLayer from './donut-layer/donut-layer';
export {default as DonutLayer} from './donut-layer/donut-layer';
export {DONUT_COLORS, DONUT_NEUTRAL_COLOR, getDonutCategories} from './donut-layer/donut-utils';
export type {DonutCategory, DonutComposition} from './donut-layer/donut-utils';
import {default as IconLayer} from './icon-layer/icon-layer';
import {default as HeatmapLayer} from './heatmap-layer/heatmap-layer';
import {default as ContourLayer} from './contour-layer/contour-layer';
import VoronoiLayer from './voronoi-layer/voronoi-layer';
export {default as VoronoiLayer} from './voronoi-layer/voronoi-layer';
export {MAX_ZOOM_LEVEL} from './heatmap-layer/heatmap-layer';
import {default as H3Layer} from './h3-hexagon-layer/h3-hexagon-layer';
export {defaultElevation as h3DefaultElevation} from './h3-hexagon-layer/h3-hexagon-layer';
import {default as ScenegraphLayer} from './scenegraph-layer/scenegraph-layer';
import {default as TripLayer} from './trip-layer/trip-layer';
export {
  defaultLineWidth as tripDefaultLineWidth,
  COLUMN_MODE_GEOJSON
} from './trip-layer/trip-layer';
export {
  coordHasLength4,
  isTripGeoJsonField,
  parseTripGeoJsonTimestamp,
  getAnimationDomainFromTimestamps
} from './trip-layer/trip-utils';
import {default as S2GeometryLayer} from './s2-geometry-layer/s2-geometry-layer';
export {defaultElevation as s2DefaultElevation} from './s2-geometry-layer/s2-geometry-layer';
import {default as A5GeometryLayer} from './a5-layer/a5-layer';
export {defaultElevation as a5DefaultElevation} from './a5-layer/a5-layer';
import {default as GeohashGeometryLayer} from './geohash-layer/geohash-layer';
export {defaultElevation as geohashDefaultElevation} from './geohash-layer/geohash-layer';
import {default as FlowLayer} from './flow-layer/flow-layer';
import {default as FlowFieldLayer} from './flow-field-layer/flow-field-layer';
export {FlowFieldColumnMode, flowFieldVisConfigs} from './flow-field-layer/flow-field-layer';
export {default as FlowFieldLayerIcon} from './flow-field-layer/flow-field-layer-icon';
import {default as EmitterLayer} from './emitter-layer/emitter-layer';
export {emitterVisConfigs} from './emitter-layer/emitter-layer';
export type {
  EmitterLayerColumnsConfig,
  EmitterLayerConfig,
  EmitterLayerData,
  EmitterLayerVisConfig,
  EmitterLayerVisConfigSettings
} from './emitter-layer/emitter-layer';
export {getS2Center} from './s2-geometry-layer/s2-utils';
export {getA5Center} from './a5-layer/a5-utils';
export {getGeohashCenter} from './geohash-layer/geohash-utils';
export {default as AggregationLayer} from './aggregation-layer';
import {default as VectorTileLayer} from './vector-tile/vector-tile-layer';

export {default as VectorTileIcon} from './vector-tile/vector-tile-icon';
export {default as VectorTileLayer} from './vector-tile/vector-tile-layer';
export {getNumVectorTilesBeingLoaded} from './vector-tile/loading-counter';

import {default as RasterTileLayer} from './raster-tile/raster-tile-layer';
export {default as RasterTileIcon} from './raster-tile/raster-tile-icon';
export {
  default as RasterTileLayer,
  getNumRasterTilesBeingLoaded
} from './raster-tile/raster-tile-layer';

import {default as Tile3DLayer} from './tile3d-layer/tile3d-layer';
export {default as Tile3DLayer, TILE3D_LOAD_ERROR_MESSAGE} from './tile3d-layer/tile3d-layer';
export {default as Tile3DLayerIcon} from './tile3d-layer/tile3d-layer-icon';

import {default as BitmapOverlayLayer} from './bitmap-layer/bitmap-layer';
export {default as BitmapOverlayLayer} from './bitmap-layer/bitmap-layer';
export {default as BitmapLayerIcon} from './bitmap-layer/bitmap-layer-icon';
export {
  BitmapBoundsEditMode,
  BITMAP_MOVE_HANDLE_TYPE
} from './bitmap-layer/bitmap-bounds-edit-mode';

import {default as ZarrLayer} from './zarr-layer/zarr-layer';
export {
  default as ZarrLayer,
  findNearestTimeIndex,
  getZarrSelection,
  getZarrMaxZoom,
  getZarrSublayerId,
  getZarrTileByteLength,
  zarrVisConfigs
} from './zarr-layer/zarr-layer';
export {default as ZarrLayerIcon} from './zarr-layer/zarr-layer-icon';
export {findVerticalDimension, getTimeWindow} from './zarr-layer/zarr-time-series';
export {applyZarrColormap, estimateZarrDataRange} from './zarr-layer/zarr-colormap';
export type {ZarrColormapOptions, ZarrTileImage} from './zarr-layer/zarr-colormap';
export {
  CATEGORICAL_COLORMAP_ID,
  DATA_SOURCE_COLOR_DEFAULTS,
  RASTER_COLOR_RESET_PARAMS,
  PRESET_OPTIONS
} from './raster-tile/config';
export {getCategoricalColormapDataUrl} from './raster-tile/image';
export {getRasterElevationSource, isRasterElevationAvailable} from './raster-tile/dem-terrain';
export {
  computeDerivedValue,
  computeRasterZonalStats,
  findBestTileAtLngLat,
  formatRasterIdentifyRows,
  formatRasterValue,
  latToMercatorY,
  lngLatToTileUV,
  lngToMercatorX,
  mercatorPixelSizeForBbox,
  parseTitilerPointResponse,
  rasterZonalStatsToSidecar,
  sampleRasterTileAtLngLat,
  tilePixelToLngLat,
  zonalStatsToProperties
} from './raster-tile/raster-tile-identify';
export {RasterLayerResources, getTitilerBboxUrl, getTitilerPointUrl} from './raster-tile/url';
export {polygonToBboxRectangle, isDownloadableImageBlob} from './raster-tile/raster-tile-extract';
export * from './raster-tile/types';
export * from './raster-tile/raster-tile-utils';

export {validGrid as isValidBitmapWarpGrid} from './bitmap-layer/bitmap-warp';
export {default as WMSLayerIcon} from './wms-layer/wms-layer-icon';
export {getWMSChartValues} from './wms-layer/wms-layer';
export {default as ArcGISImageLayerIcon} from './arcgis-image-layer/arcgis-image-layer-icon';

import {LAYER_TYPES} from '@kepler.gl/constants';
export {parseGeoJsonRawFeature} from './geojson-layer/geojson-utils';
// base layer
// eslint-disable-next-line prettier/prettier
export type {
  LayerBaseConfig,
  VisualChannelDomain,
  VisualChannel,
  VisualChannelDescription
} from './base-layer';
export * from './base-layer';

// individual layers
export const KeplerGlLayers = {
  PointLayer,
  ArcLayer,
  LineLayer,
  GridLayer,
  HexagonLayer,
  GeojsonLayer,
  ClusterLayer,
  DonutLayer,
  IconLayer,
  HeatmapLayer,
  ContourLayer,
  VoronoiLayer,
  H3Layer,
  ScenegraphLayer,
  TripLayer,
  S2GeometryLayer,
  A5GeometryLayer,
  GeohashGeometryLayer,
  FlowLayer,
  FlowFieldLayer,
  EmitterLayer,
  VectorTileLayer,
  RasterTileLayer,
  WMSLayer,
  ArcGISImageLayer,
  Tile3DLayer,
  BitmapOverlayLayer,
  ZarrLayer
};

export type LayerClassesType = typeof LayerClasses;
export const LayerClasses = {
  [LAYER_TYPES.point]: PointLayer,
  [LAYER_TYPES.arc]: ArcLayer,
  [LAYER_TYPES.line]: LineLayer,
  [LAYER_TYPES.grid]: GridLayer,
  [LAYER_TYPES.hexagon]: HexagonLayer,
  [LAYER_TYPES.geojson]: GeojsonLayer,
  [LAYER_TYPES.cluster]: ClusterLayer,
  [LAYER_TYPES.donut]: DonutLayer,
  [LAYER_TYPES.icon]: IconLayer,
  [LAYER_TYPES.heatmap]: HeatmapLayer,
  [LAYER_TYPES.contour]: ContourLayer,
  [LAYER_TYPES.voronoi]: VoronoiLayer,
  [LAYER_TYPES.hexagonId]: H3Layer,
  [LAYER_TYPES['3D']]: ScenegraphLayer,
  [LAYER_TYPES.trip]: TripLayer,
  [LAYER_TYPES.s2]: S2GeometryLayer,
  [LAYER_TYPES.a5]: A5GeometryLayer,
  [LAYER_TYPES.geohash]: GeohashGeometryLayer,
  [LAYER_TYPES.flow]: FlowLayer,
  [LAYER_TYPES.flowField]: FlowFieldLayer,
  [LAYER_TYPES.emitter]: EmitterLayer,
  [LAYER_TYPES['vectorTile']]: VectorTileLayer,
  [LAYER_TYPES['rasterTile']]: RasterTileLayer,
  [LAYER_TYPES.wms]: WMSLayer,
  [LAYER_TYPES.arcgisImage]: ArcGISImageLayer,
  [LAYER_TYPES.tile3d]: Tile3DLayer,
  [LAYER_TYPES.bitmap]: BitmapOverlayLayer,
  [LAYER_TYPES.zarr]: ZarrLayer
};

export * from './mapbox-utils';
export * from './h3-hexagon-layer';
export {default as Table} from './table';

export {getEditorLayer} from './editor-layer/editor-layer';
export {formatCircleRadiusLabel, formatLineLengthLabel} from './editor-layer/editor-measure-labels';

export {
  default as ScenegraphLayer,
  scenegraphVisConfigs,
  toCorsSafeGcsUrl,
  migrateLegacyScenegraphVisConfig,
  fetchGltf
} from './scenegraph-layer/scenegraph-layer';
export type {
  ScenegraphFetchOptions,
  ScenegraphLayerColumnsConfig,
  ScenegraphLayerVisConfig,
  ScenegraphLayerVisConfigSettings
} from './scenegraph-layer/scenegraph-layer';
export {MAX_SCENEGRAPH_MODELS} from './scenegraph-layer/scenegraph-model-utils';
export {default as ScenegraphLayerIcon} from './scenegraph-layer/scenegraph-layer-icon';

import {
  isDrawingActive,
  onClick,
  onHover,
  getTooltip,
  getCursor
} from './editor-layer/editor-layer-utils';
import WMSLayer from './wms-layer/wms-layer';
import ArcGISImageLayer from './arcgis-image-layer/arcgis-image-layer';
export const EditorLayerUtils = {
  isDrawingActive,
  onClick,
  onHover,
  getTooltip,
  getCursor
};

export {getFilterDataFunc} from './aggregation-layer';
export {
  AGGREGATION_COUNT_LAYER_TYPES,
  createPointCountLabelField,
  isPointCountLabel,
  POINT_COUNT_FIELD_NAME
} from './aggregation-count-label';
export {getTextLabelFields, mapTextLabelField} from './layer-text-label';

export * from './layer-update';
export * from './layer-utils';
export * from './layer-pattern-utils';
export {getSymbolRadiusProps, usesMercatorSymbolSizing} from './symbol-radius';
