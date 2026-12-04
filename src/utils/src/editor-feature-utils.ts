// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Feature} from '@kepler.gl/types';

const EDITOR_INTERNAL_PROPERTIES = new Set([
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

export function isReservedEditorProperty(key: string): boolean {
  return EDITOR_INTERNAL_PROPERTIES.has(key);
}

/**
 * GeoJSON properties that should survive copy / convert, excluding editor internals.
 */
export function getUserFeatureProperties(feature?: Feature | null): Record<string, unknown> {
  if (!feature) {
    return {};
  }
  return (sanitizeEditorFeature(feature).properties || {}) as Record<string, unknown>;
}

/**
 * Replace user-facing properties while preserving editor-only keys.
 */
export function mergeUserFeatureProperties(
  feature: Feature,
  userProperties: Record<string, unknown> = {}
): Feature {
  const internalProperties = Object.entries(feature.properties || {}).reduce<
    Record<string, unknown>
  >((acc, [key, value]) => {
    if (EDITOR_INTERNAL_PROPERTIES.has(key)) {
      acc[key] = value;
    }
    return acc;
  }, {});

  const nextUserProperties = Object.entries(userProperties).reduce<Record<string, unknown>>(
    (acc, [key, value]) => {
      const name = typeof key === 'string' ? key.trim() : '';
      if (!name || EDITOR_INTERNAL_PROPERTIES.has(name)) {
        return acc;
      }
      acc[name] = value;
      return acc;
    },
    {}
  );

  return {
    ...feature,
    properties: {
      ...internalProperties,
      ...nextUserProperties
    }
  };
}

export type EditorFeatureCollection = {
  type: 'FeatureCollection';
  features: Feature[];
};

export type DrawingBBox = [west: number, south: number, east: number, north: number];

export type ExportedDrawingFeature = Feature & {
  bbox?: DrawingBBox;
};

export type ExportedDrawingCollection = {
  type: 'FeatureCollection';
  features: ExportedDrawingFeature[];
};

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

/**
 * Axis-aligned bounds for a drawn feature, as `[west, south, east, north]`.
 * A numeric `properties.bbox` is kept; other stored bbox shapes are recomputed.
 */
export function featureBoundingBox(
  feature?: {
    properties?: {bbox?: unknown} | null;
    geometry?: {coordinates?: unknown} | null;
  } | null
): DrawingBBox | null {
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

type ExportGeometry = {type?: string; coordinates?: unknown};

/**
 * Geometry for clipboard export. Closed drawings include a GeoJSON `bbox`.
 */
export function exportDrawingGeometry(
  feature?: {
    geometry?: ExportGeometry | null;
    properties?: {bbox?: unknown} | null;
  } | null
): (ExportGeometry & {bbox?: DrawingBBox}) | null {
  if (!feature?.geometry) {
    return null;
  }
  const box = featureBoundingBox(feature);
  return box ? {...feature.geometry, bbox: box} : feature.geometry;
}

/**
 * Strip editor-only properties so copied / converted GeoJSON is usable as data.
 */
export function sanitizeEditorFeature(feature: Feature): Feature {
  const properties = Object.entries(feature.properties || {}).reduce<Record<string, unknown>>(
    (acc, [key, value]) => {
      if (!EDITOR_INTERNAL_PROPERTIES.has(key)) {
        acc[key] = value;
      }
      return acc;
    },
    {}
  );

  return {
    type: 'Feature',
    id: feature.id,
    properties,
    geometry: feature.geometry
  };
}

/**
 * Convert editor sketch features into a GeoJSON FeatureCollection.
 */
export function editorFeaturesToFeatureCollection(
  features: Feature[] = []
): EditorFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: features.filter(feature => Boolean(feature?.geometry)).map(sanitizeEditorFeature)
  };
}

/**
 * GeoJSON export of sketches and polygon-filter drawings.
 * Rectangle and polygon bounds are included as `bbox` and `properties.bbox`.
 * `shape` is kept so a rectangle can be told from a freeform polygon.
 */
export function drawingsToFeatureCollection(features: Feature[] = []): ExportedDrawingCollection {
  return {
    type: 'FeatureCollection',
    features: features
      .filter(feature => Boolean(feature?.geometry))
      .map(feature => {
        const sanitized = sanitizeEditorFeature(feature);
        const box = featureBoundingBox(feature);
        const shape = feature.properties?.shape;
        return {
          ...sanitized,
          ...(box ? {bbox: box} : {}),
          properties: {
            ...sanitized.properties,
            ...(typeof shape === 'string' && shape ? {shape} : {}),
            ...(box ? {bbox: box} : {})
          }
        };
      })
  };
}

/**
 * Convert a polygon-filter feature back into an editor sketch.
 */
export function toSketchFeature(feature: Feature): Feature {
  const properties = {...(feature.properties || {})};
  delete properties.filterId;
  return {
    ...feature,
    properties
  };
}

/**
 * Map position for a filter badge: the vertex nearest the north-east bbox corner.
 */
export function getFilterFeatureAnchor(feature: Feature): [number, number] | null {
  const geometry = feature?.geometry;
  if (!geometry) {
    return null;
  }

  let ring: number[][] | undefined;
  if (geometry.type === 'Polygon') {
    ring = geometry.coordinates?.[0];
  } else if (geometry.type === 'MultiPolygon') {
    ring = geometry.coordinates?.[0]?.[0];
  }

  if (!Array.isArray(ring) || !ring.length) {
    const bbox = feature.properties?.bbox;
    if (
      Array.isArray(bbox) &&
      bbox.length >= 4 &&
      Number.isFinite(bbox[2]) &&
      Number.isFinite(bbox[3])
    ) {
      return [bbox[2], bbox[3]];
    }
    return null;
  }

  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const coord of ring) {
    if (coord[0] > maxLng) maxLng = coord[0];
    if (coord[1] > maxLat) maxLat = coord[1];
  }
  if (!Number.isFinite(maxLng) || !Number.isFinite(maxLat)) {
    return null;
  }

  let nearest = ring[0];
  let best = Infinity;
  for (const coord of ring) {
    const dx = coord[0] - maxLng;
    const dy = coord[1] - maxLat;
    const dist = dx * dx + dy * dy;
    if (dist < best) {
      best = dist;
      nearest = coord;
    }
  }
  return [nearest[0], nearest[1]];
}
