// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import geoViewport from '@mapbox/geo-viewport';

import {WebMercatorViewport} from '@math.gl/web-mercator';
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

export function getCenterAndZoomFromBounds(
  bounds,
  {
    width,
    height,
    padding
  }: {
    width: number;
    height: number;
    padding?: ViewportPadding;
  }
) {
  const validBounds = validateBounds(bounds);
  if (!validBounds) {
    Console.warn('invalid map bounds provided');
    return null;
  }

  const normalizedPadding = normalizeViewportPadding(padding);
  if (normalizedPadding) {
    try {
      const viewport = new WebMercatorViewport({width, height, zoom: 0}).fitBounds(
        [
          [validBounds[0], validBounds[1]],
          [validBounds[2], validBounds[3]]
        ],
        {
          padding: normalizedPadding,
          // The internal auto-fit producer can preserve its legacy zoom ceiling.
          ...(typeof padding === 'object' &&
            'autoFitMaxZoom' in padding &&
            typeof padding.autoFitMaxZoom === 'number' && {maxZoom: padding.autoFitMaxZoom})
        }
      );
      let zoom = viewport.zoom;
      const center = [viewport.longitude, viewport.latitude];

      // NOTE: this logic is used in deck.gl normalizeViewportProps
      // This is required in order to prevent projection matrix mismatch between basemap and layers
      const minZoom = Math.log2(height / MAPBOX_TILE_SIZE);
      if (zoom <= minZoom) {
        zoom = minZoom;
        center[1] = 0;
      }

      return {zoom, center};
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
