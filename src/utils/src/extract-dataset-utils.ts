// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {booleanIntersects} from '@turf/boolean-intersects';
import {
  DatasetType,
  EDITOR_AVAILABLE_LAYERS,
  LAYER_TYPES,
  TILE3D_PROVIDERS
} from '@kepler.gl/constants';
import {Feature, ProtoDatasetField} from '@kepler.gl/types';
import type {Geometry} from 'geojson';

import {DataContainerInterface} from './data-container-interface';
import {
  canApplyFeatureFilter,
  generatePolygonFilter,
  getPolygonFilterFunctor
} from './filter-utils';

const NON_EXTRACTABLE_DATASET_TYPES = new Set<string>([
  DatasetType.RASTER_TILE,
  DatasetType.WMS_TILE,
  DatasetType.ARCGIS_IMAGE,
  DatasetType.TILE_3D,
  DatasetType.BITMAP,
  DatasetType.ZARR
]);

const VECTOR_TILE_ID_FIELDS = [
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

export type ExtractableDataset = {
  type?: string;
  disableDataOperation?: boolean;
  metadata?: Record<string, any>;
  fields: Array<{
    name: string;
    type: string;
    format?: string;
    analyzerType?: string;
    displayName?: string;
  }>;
  dataContainer: DataContainerInterface;
  filteredIndex?: number[];
  filteredIdxCPU?: number[];
  allIndexes?: number[];
};

export type ExtractableLayer = {
  type?: string | null;
  config: {
    dataId: string | null;
    label?: string;
    isVisible?: boolean;
    uniqueIdField?: string;
  };
  tileDataset?: {
    getTiles?: () => readonly any[];
  };
  [key: string]: any;
};

export type ExtractedTable = {
  kind: 'table';
  fields: ProtoDatasetField[];
  rows: any[][];
  rowCount: number;
  /** Set when the source had more matching rows than were copied */
  truncated?: boolean;
};

export type ExtractedGeojson = {
  kind: 'geojson';
  features: Array<{
    type: 'Feature';
    id?: string | number;
    geometry: any;
    properties?: Record<string, any> | null;
  }>;
  rowCount: number;
};

export type ExtractResult = ExtractedTable | ExtractedGeojson;

/**
 * Tiled raster/WMS/3D sources have no copyable rows. Vector tiles are extractable
 * from the layer's loaded tile cache, not from dataset.rows.
 */
export function isExtractableDataset(dataset?: ExtractableDataset | null): boolean {
  if (!dataset || dataset.disableDataOperation) {
    return false;
  }
  if (dataset.type === DatasetType.VECTOR_TILE) {
    return false;
  }
  if (dataset.type && NON_EXTRACTABLE_DATASET_TYPES.has(dataset.type)) {
    return false;
  }
  return Boolean(dataset.dataContainer?.numRows?.());
}

export function isVectorTileExtractLayer(layer?: ExtractableLayer | null): boolean {
  return Boolean(layer && layer.type === LAYER_TYPES.vectorTile);
}

export function isRasterTileExtractLayer(layer?: ExtractableLayer | null): boolean {
  return Boolean(layer && layer.type === LAYER_TYPES.rasterTile);
}

/** WMS layers extract a GetMap PNG clip of the drawing's bbox, not rows. */
export function isWMSExtractLayer(layer?: ExtractableLayer | null): boolean {
  return Boolean(layer && layer.type === LAYER_TYPES.wms);
}

export function isTile3DExtractLayer(layer?: ExtractableLayer | null): boolean {
  return Boolean(layer && layer.type === LAYER_TYPES.tile3d);
}

/**
 * Google Photorealistic 3D Tiles terms prohibit extracting or exporting tile
 * content, so these tilesets are never extractable. Matches the layer's own
 * provider detection (URL contains the provider key).
 */
export function isGoogle3DTilesDataset(dataset?: ExtractableDataset | null): boolean {
  const url = dataset?.metadata?.tile3dUrl;
  return typeof url === 'string' && url.includes(TILE3D_PROVIDERS.google.urlKey);
}

function isExtractableTile3DLayer(
  layer: ExtractableLayer,
  dataset?: ExtractableDataset | null
): boolean {
  return Boolean(
    isTile3DExtractLayer(layer) &&
      dataset &&
      dataset.type === DatasetType.TILE_3D &&
      !isGoogle3DTilesDataset(dataset) &&
      layer.canExtractData !== false &&
      typeof layer.extractInsideFeature === 'function'
  );
}

export function isExtractableLayer(
  layer: ExtractableLayer,
  datasets: Record<string, ExtractableDataset | undefined>
): boolean {
  if (
    isVectorTileExtractLayer(layer) ||
    isRasterTileExtractLayer(layer) ||
    isWMSExtractLayer(layer)
  ) {
    return Boolean(layer.config?.dataId);
  }
  if (isTile3DExtractLayer(layer)) {
    const dataId = layer.config?.dataId;
    return Boolean(dataId && isExtractableTile3DLayer(layer, datasets[dataId]));
  }
  // getPolygonFilterFunctor returns true for unsupported types, which would copy
  // every filtered row. Only layers with a real spatial predicate can extract.
  if (!EDITOR_AVAILABLE_LAYERS.includes(layer.type || '')) {
    return false;
  }
  const dataId = layer.config.dataId;
  return Boolean(dataId && isExtractableDataset(datasets[dataId]));
}

function cloneFieldDescriptors(fields: ExtractableDataset['fields']): ProtoDatasetField[] {
  return fields.map(field => ({
    name: field.name,
    type: field.type,
    format: field.format,
    analyzerType: field.analyzerType,
    displayName: field.displayName
  }));
}

function getTileFeatures(tile: any): any[] {
  const content = tile?.content;
  if (!content) {
    return [];
  }
  if (content.shape === 'geojson-table') {
    return Array.isArray(content.features) ? content.features : [];
  }
  return Array.isArray(content) ? content : [];
}

function toGeojsonGeometry(feature: any): Geometry | null {
  if (!feature) {
    return null;
  }
  const geometry = feature.type === 'Feature' || feature.geometry ? feature.geometry : feature;
  if (!geometry?.type) {
    return null;
  }
  return geometry as Geometry;
}

function featureIntersectsDrawnPolygon(feature: any, polygon: Feature): boolean {
  const geometry = toGeojsonGeometry(feature);
  const drawnGeometry = polygon?.geometry as Geometry | undefined;
  if (!geometry || !drawnGeometry) {
    return false;
  }
  try {
    return booleanIntersects(geometry, drawnGeometry);
  } catch {
    return false;
  }
}

function vectorTileFeatureId(feature: any, uniqueIdField?: string): string | null {
  const properties = feature?.properties || {};
  if (uniqueIdField && properties[uniqueIdField] != null) {
    return String(properties[uniqueIdField]);
  }
  if (feature?.id != null) {
    return String(feature.id);
  }
  for (let i = 0; i < VECTOR_TILE_ID_FIELDS.length; i++) {
    const key = VECTOR_TILE_ID_FIELDS[i];
    if (properties[key] != null) {
      return `${key}:${properties[key]}`;
    }
  }
  return null;
}

function cloneGeojsonFeature(feature: any) {
  return JSON.parse(JSON.stringify(feature));
}

/**
 * Copy GeoJSON features from currently loaded vector tiles that intersect a drawing.
 * Coverage is the current viewport/zoom tile cache, not the full tileset.
 */
export function extractVectorTileFeaturesInsideFeature({
  layer,
  feature
}: {
  layer: ExtractableLayer;
  feature: Feature | null;
}): ExtractedGeojson | null {
  if (!feature || !canApplyFeatureFilter(feature) || !isVectorTileExtractLayer(layer)) {
    return null;
  }

  const tiles = layer.tileDataset?.getTiles?.() || [];
  const uniqueIdField = layer.config?.uniqueIdField;
  const seen = new Set<string>();
  const features: ExtractedGeojson['features'] = [];

  for (let t = 0; t < tiles.length; t++) {
    const tileFeatures = getTileFeatures(tiles[t]);
    for (let i = 0; i < tileFeatures.length; i++) {
      const tileFeature = tileFeatures[i];
      if (!featureIntersectsDrawnPolygon(tileFeature, feature)) {
        continue;
      }
      const id = vectorTileFeatureId(tileFeature, uniqueIdField);
      if (id) {
        if (seen.has(id)) {
          continue;
        }
        seen.add(id);
      }
      features.push(cloneGeojsonFeature(tileFeature));
    }
  }

  return {kind: 'geojson', features, rowCount: features.length};
}

export function extractRasterInsideFeature({
  layer,
  feature
}: {
  layer: ExtractableLayer;
  feature: Feature | null;
}): ExtractedGeojson | null {
  if (!feature || !canApplyFeatureFilter(feature) || !isRasterTileExtractLayer(layer)) {
    return null;
  }
  if (typeof layer.extractInsideFeature === 'function') {
    return layer.extractInsideFeature(feature);
  }
  return null;
}

export function extractWMSInsideFeature({
  layer,
  feature
}: {
  layer: ExtractableLayer;
  feature: Feature | null;
}): ExtractedGeojson | null {
  if (!feature || !canApplyFeatureFilter(feature) || !isWMSExtractLayer(layer)) {
    return null;
  }
  if (typeof layer.extractInsideFeature === 'function') {
    return layer.extractInsideFeature(feature);
  }
  return null;
}

/**
 * Copy point cloud points from the 3D tiles currently loaded in the viewport.
 * Google Photorealistic 3D Tiles are refused. For other sources, checking the
 * provider's terms is left to the user.
 */
export function extractTile3DInsideFeature({
  layer,
  dataset,
  feature
}: {
  layer: ExtractableLayer;
  dataset: ExtractableDataset;
  feature: Feature | null;
}): ExtractedTable | null {
  if (!feature || !canApplyFeatureFilter(feature) || !isExtractableTile3DLayer(layer, dataset)) {
    return null;
  }
  return layer.extractInsideFeature(feature);
}

/**
 * Copy in-memory rows whose geometry falls inside a drawn polygon.
 * Existing table filters (range/select/time), including GPU-backed ones via
 * `filteredIdxCPU`, are applied; the polygon clip is extra.
 * Vector tiles use currently loaded viewport tiles instead of dataset.rows.
 * Raster tiles report whether any loaded pixels fall inside the drawing.
 * WMS layers describe the GetMap clip of the drawing's bbox.
 * 3D tiles copy loaded point cloud points (never Google 3D tiles).
 */
export function extractRowsInsideFeature({
  layer,
  dataset,
  feature
}: {
  layer: ExtractableLayer;
  dataset: ExtractableDataset;
  feature: Feature | null;
}): ExtractResult | null {
  if (isVectorTileExtractLayer(layer)) {
    return extractVectorTileFeaturesInsideFeature({layer, feature});
  }
  if (isRasterTileExtractLayer(layer)) {
    return extractRasterInsideFeature({layer, feature});
  }
  if (isWMSExtractLayer(layer)) {
    return extractWMSInsideFeature({layer, feature});
  }
  if (isTile3DExtractLayer(layer)) {
    return extractTile3DInsideFeature({layer, dataset, feature});
  }

  if (
    !feature ||
    !canApplyFeatureFilter(feature) ||
    !isExtractableDataset(dataset) ||
    !EDITOR_AVAILABLE_LAYERS.includes(layer.type || '')
  ) {
    return null;
  }

  const polygonFilter = generatePolygonFilter([layer as any], feature);
  const isInside = getPolygonFilterFunctor(layer, polygonFilter, dataset.dataContainer);
  // Prefer CPU-evaluated indexes so GPU-backed range/time filters are included.
  const sourceIndexes = dataset.filteredIdxCPU ?? dataset.filteredIndex ?? dataset.allIndexes ?? [];

  const rows: any[][] = [];
  for (let i = 0; i < sourceIndexes.length; i++) {
    const index = sourceIndexes[i];
    if (!isInside({index})) {
      continue;
    }
    rows.push(dataset.dataContainer.rowAsArray(index).slice());
  }

  return {
    kind: 'table',
    fields: cloneFieldDescriptors(dataset.fields),
    rows,
    rowCount: rows.length
  };
}
