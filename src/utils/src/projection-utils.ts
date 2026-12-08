// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import geoViewport from '@mapbox/geo-viewport';

import {fitBounds, MAX_LATITUDE, WebMercatorViewport} from '@math.gl/web-mercator';
import Console from 'global/console';

import type {ViewportPadding} from '@kepler.gl/types';

export const MAPBOX_TILE_SIZE = 512;

function isLat(num) {
  return Number.isFinite(num) && num <= 90 && num >= -90;
}
function isLng(num) {
  return Number.isFinite(num) && num <= 180 && num >= -180;
}

/**
 * bounds should be [minLng, minLat, maxLng, maxLat]
 * @param {*} bounds
 */
export function validateBounds(bounds) {
  // array: [ -180, -85.05112877980659, 180, 85.0511287798066 ]
  // validate bounds
  if (
    Array.isArray(bounds) &&
    bounds.length === 4 &&
    [bounds[0], bounds[2]].every(isLng) &&
    [bounds[1], bounds[3]].every(isLat)
  ) {
    return bounds;
  }
  return null;
}

function normalizeViewportPadding(padding?: ViewportPadding | null): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} | null {
  if (padding == null) {
    return null;
  }
  if (typeof padding === 'number') {
    return padding > 0 ? {top: padding, bottom: padding, left: padding, right: padding} : null;
  }
  const normalized = {
    top: padding.top || 0,
    bottom: padding.bottom || 0,
    left: padding.left || 0,
    right: padding.right || 0
  };
  return normalized.top || normalized.bottom || normalized.left || normalized.right
    ? normalized
    : null;
}

type FitViewport = {
  width: number;
  height: number;
  bearing?: number;
  pitch?: number;
  minZoom?: number;
  maxZoom?: number;
  padding?: ViewportPadding;
};

function fitPaddedBounds(
  bounds: number[],
  {width, height, bearing, pitch, minZoom = 0, maxZoom = 20}: FitViewport,
  padding: NonNullable<ReturnType<typeof normalizeViewportPadding>>
) {
  const left = padding.left;
  const right = width - padding.right;
  const top = padding.top;
  const bottom = height - padding.bottom;
  if (!(left < right && top < bottom)) {
    return null;
  }

  const [west, south, east, north] = bounds;
  const corners = [west, east].flatMap(lng =>
    [south, north].map(lat => [lng, Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat)), 0])
  );
  // The unpadded fit supplies the midpoint in Mercator coordinates.
  const {longitude, latitude} = fitBounds({
    width,
    height,
    bounds: [
      [west, south],
      [east, north]
    ]
  });
  const camera = {width, height, bearing, pitch, longitude, latitude};
  const lngLat = [longitude, latitude];
  const pos = [(left + right) / 2, (top + bottom) / 2];

  const viewportAtZoom = (zoom: number) => {
    const viewport = new WebMercatorViewport({...camera, zoom});
    const [longitude, latitude] = viewport.getMapCenterByLngLatPosition({lngLat, pos});
    return new WebMercatorViewport({...camera, zoom, longitude, latitude});
  };
  const fits = (viewport: WebMercatorViewport) =>
    corners.every(corner => {
      const [x, y, depth] = viewport.project(corner);
      return depth >= -1 && depth <= 1 && x >= left && x <= right && y >= top && y <= bottom;
    });

  // Holding the midpoint at the same pixel makes the projected bounds grow with zoom,
  // including under perspective. A single point can use the maximum zoom directly.
  let viewport = viewportAtZoom(maxZoom);
  if (!fits(viewport)) {
    const worldMinZoom = Math.log2(height / MAPBOX_TILE_SIZE);
    let low = Math.min(maxZoom, Math.max(worldMinZoom, minZoom));
    let high = maxZoom;
    while (high - low > 1e-6) {
      const zoom = (low + high) / 2;
      if (fits(viewportAtZoom(zoom))) {
        low = zoom;
      } else {
        high = zoom;
      }
    }
    viewport = viewportAtZoom(low);
    if (low <= worldMinZoom) {
      return {zoom: low, center: [viewport.longitude, 0]};
    }
  }
  return {zoom: viewport.zoom, center: [viewport.longitude, viewport.latitude]};
}

export function getCenterAndZoomFromBounds(bounds, viewport: FitViewport) {
  const {width, height, padding} = viewport;
  const validBounds = validateBounds(bounds);
  if (!validBounds) {
    Console.warn('invalid map bounds provided');
    return null;
  }

  const normalizedPadding = normalizeViewportPadding(padding);
  if (normalizedPadding) {
    try {
      const fit = fitPaddedBounds(validBounds, viewport, normalizedPadding);
      if (fit) {
        return fit;
      }
    } catch (err) {
      Console.warn('failed to fit map bounds with padding', err);
    }
  }

  // viewport(bounds, dimensions, minzoom, maxzoom, tileSize, allowFloat)
  let {zoom} = geoViewport.viewport(
    bounds,
    [width, height],
    undefined,
    undefined,
    MAPBOX_TILE_SIZE,
    true
  );
  // center being calculated by geo-vieweport.viewport has a complex logic that
  // projects and then unprojects the coordinates to determine the center
  // Calculating a simple average instead as that is the expected behavior in most of cases
  const center = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];

  // NOTE: this logic is used in deck.gl normalizeViewportProps
  // This is required in order to prevent projection matrix mismatch between basemap and layers
  const minZoom = Math.log2(height / MAPBOX_TILE_SIZE);
  if (zoom <= minZoom) {
    zoom = minZoom;
    center[1] = 0;
  }

  return {zoom, center};
}

/**
 * Add extra info about screen space position and world position to the event.
 * @param {*} event Event to normalize.
 * @param {*} viewport Current viewport.
 * @returns Normalized event with extra information compatible with React-map-gl MapLayerMouseEvent
 * https://visgl.github.io/react-map-gl/docs/api-reference/types#maplayermouseevent
 */
export function normalizeEvent(event: any, viewport: WebMercatorViewport) {
  const bounds = event.target?.getBoundingClientRect();
  if (!bounds) {
    return event;
  }

  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return event;
  }

  event.point = [x, y];
  const location = viewport.unproject(event.point, {targetZ: 0});
  event.lngLat = [location[0], location[1]];

  return event;
}
