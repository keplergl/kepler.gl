// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {canApplyFeatureFilter, getPolygonFilterFunctor} from '@kepler.gl/utils';

/**
 * Drawing export for the notebook widget.
 *
 * This stays inside the widget package so the Jupyter bundle can build against
 * the published `@kepler.gl/*` packages. The same bbox rules live in
 * `editor-feature-utils` for the map's copy button.
 */

export type DrawingBBox = [west: number, south: number, east: number, north: number];

export type DrawingFeature = {
  id?: string;
  type?: string;
  bbox?: DrawingBBox;
  geometry?: {
    type?: string;
    coordinates?: unknown;
    bbox?: DrawingBBox;
  } | null;
  properties?: Record<string, unknown> | null;
};

export type DrawingCollection = {
  type: 'FeatureCollection';
  features: DrawingFeature[];
};

type VisStateLike = {
  editor?: {features?: DrawingFeature[]; visible?: boolean};
  filters?: Array<{id?: string; type?: string; value?: DrawingFeature | null}>;
  layers?: Array<{
    id: string;
    type?: string | null;
    config?: {dataId?: string | null; isVisible?: boolean | null};
  }>;
  datasets?: Record<
    string,
    {
      filteredIndex?: number[];
      allIndexes?: number[];
      dataContainer?: unknown;
    }
  >;
};

const EDITOR_ONLY_PROPERTIES = new Set([
  'isClosed',
  'filterId',
  'bbox',
  'isVisible',
  'guideType',
  'editHandleType',
  'shape',
  'renderType',
  'editProperties'
]);

// Layer types whose polygon test returns real containment. The functor's
// default keeps every row, which must not be reported as "inside".
const COUNTABLE_LAYER_TYPES = new Set([
  'point',
  'donut',
  'icon',
  'voronoi',
  'grid',
  'hexagon',
  'cluster',
  'flow',
  'arc',
  'line',
  'hexagonId',
  'geojson',
  'heatmap',
  'contour'
]);

function coordinateBoundingBox(coordinates: unknown): DrawingBBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  const visit = (value: unknown) => {
    if (!Array.isArray(value) || !value.length) {
      return;
    }
    if (typeof value[0] === 'number' && typeof value[1] === 'number') {
      const x = value[0];
      const y = value[1];
      if (Number.isFinite(x) && Number.isFinite(y)) {
        count += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      return;
    }
    for (const child of value) {
      visit(child);
    }
  };
  visit(coordinates);
  return count ? [minX, minY, maxX, maxY] : null;
}

export function featureBoundingBox(feature?: DrawingFeature | null): DrawingBBox | null {
  const existing = feature?.properties?.bbox;
  if (
    Array.isArray(existing) &&
    existing.length >= 4 &&
    existing.slice(0, 4).every(value => typeof value === 'number' && Number.isFinite(value))
  ) {
    return [existing[0], existing[1], existing[2], existing[3]];
  }
  return coordinateBoundingBox(feature?.geometry?.coordinates);
}

function exportFeature(feature: DrawingFeature): DrawingFeature {
  const box = featureBoundingBox(feature);
  const shape = feature.properties?.shape;
  const properties = Object.entries(feature.properties || {}).reduce<Record<string, unknown>>(
    (acc, [key, value]) => {
      if (!EDITOR_ONLY_PROPERTIES.has(key)) {
        acc[key] = value;
      }
      return acc;
    },
    {}
  );
  if (typeof shape === 'string' && shape) {
    properties.shape = shape;
  }
  if (box) {
    properties.bbox = box;
  }
  return {
    type: 'Feature',
    id: feature.id,
    ...(box ? {bbox: box} : {}),
    properties,
    geometry: feature.geometry || undefined
  };
}

function indexSignature(indexes?: number[]): string {
  if (!indexes) {
    return '';
  }
  let hash = indexes.length;
  const step = Math.max(1, Math.floor(indexes.length / 32));
  for (let i = 0; i < indexes.length; i += step) {
    hash = (Math.imul(hash, 33) + indexes[i]) | 0;
  }
  return String(hash);
}

export function datasetRevisionKey(visState?: VisStateLike | null): string {
  return Object.entries(visState?.datasets || {})
    .map(
      ([id, dataset]) => `${id}:${indexSignature(dataset?.filteredIndex ?? dataset?.allIndexes)}`
    )
    .join(',');
}

/** Changes when a drawing or the rows that can fall inside it change. */
export function drawingInputKey(visState?: VisStateLike | null): string {
  const geometry = [...(visState?.editor?.features || []), ...polygonFilterFeatures(visState)].map(
    feature => ({
      id: feature?.id,
      geometry: feature?.geometry,
      shape: feature?.properties?.shape
    })
  );
  return `${JSON.stringify(geometry)}|${datasetRevisionKey(visState)}`;
}

function countRows(visState: VisStateLike, feature: DrawingFeature): Record<string, number> {
  if (!canApplyFeatureFilter(feature as never)) {
    return {};
  }
  const matchedByDataset = new Map<string, Set<number>>();
  for (const layer of visState.layers || []) {
    const dataId = layer?.config?.dataId;
    if (
      !dataId ||
      layer.config?.isVisible === false ||
      !COUNTABLE_LAYER_TYPES.has(layer.type || '')
    ) {
      continue;
    }
    const dataset = visState.datasets?.[dataId];
    const indexes = dataset?.filteredIndex ?? dataset?.allIndexes;
    if (!dataset?.dataContainer || !indexes) {
      continue;
    }
    let matches: (data: {index: number}) => boolean;
    try {
      matches = getPolygonFilterFunctor(
        layer,
        {
          id: 'drawing-count',
          type: 'polygon',
          value: feature,
          enabled: true,
          inverted: false,
          dataId: [dataId],
          layerId: [layer.id]
        },
        dataset.dataContainer
      );
    } catch {
      continue;
    }
    let matched = matchedByDataset.get(dataId);
    if (!matched) {
      matched = new Set();
      matchedByDataset.set(dataId, matched);
    }
    const context = {index: -1};
    for (const index of indexes) {
      if (matched.has(index)) {
        continue;
      }
      context.index = index;
      try {
        if (matches(context)) {
          matched.add(index);
        }
      } catch {
        // A layer that cannot answer containment does not contribute a count.
      }
    }
  }
  const counts: Record<string, number> = {};
  matchedByDataset.forEach((matched, dataId) => {
    counts[dataId] = matched.size;
  });
  return counts;
}

function polygonFilterFeatures(visState?: VisStateLike | null): DrawingFeature[] {
  return (visState?.filters || [])
    .filter(filter => filter?.type === 'polygon' && filter.value?.geometry)
    .map(filter => filter.value as DrawingFeature);
}

/**
 * Sketches plus rectangle/polygon filters, with bounds and per-dataset counts.
 */
export function collectDrawings(visState?: VisStateLike | null): DrawingCollection {
  const seen = new Set<string>();
  const features: DrawingFeature[] = [];
  for (const feature of [
    ...(visState?.editor?.features || []),
    ...polygonFilterFeatures(visState)
  ]) {
    if (!feature?.geometry) {
      continue;
    }
    const key = feature.id != null ? String(feature.id) : '';
    if (key && seen.has(key)) {
      continue;
    }
    if (key) {
      seen.add(key);
    }
    const exported = exportFeature(feature);
    const counts = countRows(visState || {}, feature);
    const datasets = Object.keys(counts);
    if (datasets.length) {
      exported.properties = {
        ...(exported.properties || {}),
        pointCounts: counts,
        pointCount: datasets.reduce((sum, id) => sum + counts[id], 0)
      };
    }
    features.push(exported);
  }
  return {type: 'FeatureCollection', features};
}

type SavedConfig = {
  config?: {
    visState?: {
      editor?: {features?: DrawingFeature[]; visible?: boolean};
      filters?: Array<{id?: string; type?: string; value?: DrawingFeature | null}>;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

function sketchFromFilter(feature: DrawingFeature): DrawingFeature {
  const properties = {...(feature.properties || {})};
  delete properties.filterId;
  const box = featureBoundingBox(feature);
  if (box) {
    properties.bbox = box;
  }
  return {
    type: 'Feature',
    id: feature.id,
    geometry: feature.geometry,
    properties
  };
}

/**
 * Polygon filters with no layer are omitted by older saved-config checks.
 * Put those drawings on `editor.features`, which saved maps already restore.
 */
export function retainDroppedPolygonFilters<T extends SavedConfig>(
  config: T,
  visState?: VisStateLike | null
): T {
  const visStateConfig = config?.config?.visState;
  if (!visStateConfig) {
    return config;
  }
  const savedFilterIds = new Set(
    (visStateConfig.filters || [])
      .filter(filter => filter?.type === 'polygon')
      .map(filter => filter.id)
  );
  const savedFeatureIds = new Set(
    (visStateConfig.editor?.features || []).map(feature => feature?.id).filter(id => id != null)
  );
  const dropped = (visState?.filters || [])
    .filter(filter => filter?.type === 'polygon' && filter.value?.geometry)
    .filter(filter => {
      if (filter.id && savedFilterIds.has(filter.id)) {
        return false;
      }
      const featureId = filter.value?.id;
      return featureId == null || !savedFeatureIds.has(featureId);
    })
    .map(filter => filter.value as DrawingFeature);
  if (!dropped.length) {
    return config;
  }
  return {
    ...config,
    config: {
      ...config.config,
      visState: {
        ...visStateConfig,
        editor: {
          ...(visStateConfig.editor || {}),
          features: [...(visStateConfig.editor?.features || []), ...dropped.map(sketchFromFilter)],
          visible: visStateConfig.editor?.visible !== false
        }
      }
    }
  };
}
