// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {WebMercatorViewport, lngLatToWorld, worldToLngLat} from '@math.gl/web-mercator';
// @ts-ignore GlobeViewport is an experimental, underscore-prefixed deck.gl export whose named type binding isn't reliably resolvable through the package barrel under this project's module resolution. Access it off the namespace with a loose type.
import {_GlobeViewport as GlobeViewport} from '@deck.gl/core';

import {TRANSITION_DURATION} from '@kepler.gl/constants';
import {SplitMapLayers, SplitMap, Viewport, MapState} from '@kepler.gl/types';

import {validateLatitude, validateLongitude} from './data-utils';

/**
 * Validates a ViewPort object.
 * It retains all properties of the original ViewPort object,
 * but ensures that the latitude is within the defined bounds.
 * @param viewport - The ViewPort object to validate.
 * @returns A new ViewPort object with validated latitude.
 */
export const validateViewPort = <T extends Pick<Viewport, 'latitude' | 'longitude'>>(
  viewport: T
): T => {
  return {
    ...viewport,
    // make sure to process latitude to avoid 90, -90 values
    // Uncaught Error: Pixel project matrix not invertible
    ...(viewport.latitude ? {latitude: validateLatitude(viewport.latitude)} : {}),
    ...(viewport.longitude ? {longitude: validateLongitude(viewport.longitude)} : {})
  };
};

export const onViewPortChange = (
  viewState: Viewport,
  onUpdateMap: (next: any, mapIndex: number) => any,
  onViewStateChange?: (next: any) => void | null,
  primary = false,
  mapIndex = 0
): void => {
  const {width = 0, height = 0, ...restViewState} = viewState;
  // react-map-gl sends 0,0 dimensions during initialization
  // after we have received proper dimensions from observeDimensions
  const next = {
    ...(width > 0 && height > 0 ? viewState : restViewState),
    // enabling transition in two maps may lead to endless update loops
    transitionDuration: primary ? TRANSITION_DURATION : 0
  };
  if (onViewStateChange && typeof onViewStateChange === 'function') {
    onViewStateChange(next);
  }

  onUpdateMap(next, mapIndex);
};

export const getMapLayersFromSplitMaps = (
  splitMaps: SplitMap[],
  mapIndex?: number
): SplitMapLayers | undefined | null => {
  return splitMaps[mapIndex || 0]?.layers;
};

/**
 * Generates a viewport from a map state.
 * @param mapState
 * @returns A viewport.
 */
export const getViewportFromMapState = (mapState: MapState): Viewport => {
  let viewPort;
  try {
    if (mapState.globe?.enabled) {
      viewPort = new GlobeViewport(mapState);
    } else {
      viewPort = new WebMercatorViewport(mapState);
    }
  } catch {
    viewPort = new WebMercatorViewport(validateViewPort(mapState));
  }

  return viewPort;
};

// Web Mercator world size at zoom 0, in the units used by lngLatToWorld.
const MERCATOR_WORLD_SIZE = 512;

function fitWorldSpan(center: number, span: number): [number, number] {
  // Keep the span inside the world, shifting it (not cutting it) at the edges.
  const size = Math.min(span, MERCATOR_WORLD_SIZE);
  const mid = Math.max(size / 2, Math.min(MERCATOR_WORLD_SIZE - size / 2, center));
  return [mid - size / 2, mid + size / 2];
}

/**
 * Get bitmap bounds `[west, south, east, north]` that cover the current map view.
 * Uses the unrotated, untilted view around the map center, limited to the Web Mercator
 * world. A view that crosses the antimeridian is shifted to stay within ±180°.
 * When the image size is given, the bounds fit the image inside the view, centered,
 * keeping its aspect ratio in Web Mercator space.
 * @param mapState - The current map state. Split maps use the first map's view.
 * @param imageSize - Optional image size in pixels.
 * @returns The bounds, or null when the map state is missing or not valid.
 */
export function getBitmapBoundsFromMapState(
  mapState?: Partial<MapState> | null,
  imageSize?: {width: number; height: number} | null
): [number, number, number, number] | null {
  if (!mapState) {
    return null;
  }
  const view =
    !mapState.isViewportSynced && mapState.splitMapViewports?.length
      ? {...mapState, ...mapState.splitMapViewports[0]}
      : mapState;
  const {latitude, longitude, zoom, width, height} = view;
  if (
    ![latitude, longitude, zoom, width, height].every(Number.isFinite) ||
    (width as number) <= 0 ||
    (height as number) <= 0
  ) {
    return null;
  }

  const normalizedLng = (((((longitude as number) + 180) % 360) + 360) % 360) - 180;
  const [centerX, centerY] = lngLatToWorld([normalizedLng, latitude as number]);
  const scale = Math.pow(2, zoom as number);
  let [minX, maxX] = fitWorldSpan(centerX, (width as number) / scale);
  let [minY, maxY] = fitWorldSpan(centerY, (height as number) / scale);

  if (imageSize && imageSize.width > 0 && imageSize.height > 0) {
    const imageAspect = imageSize.width / imageSize.height;
    const viewWidth = maxX - minX;
    const viewHeight = maxY - minY;
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const fitWidth = Math.min(viewWidth, viewHeight * imageAspect);
    const fitHeight = fitWidth / imageAspect;
    [minX, maxX] = [midX - fitWidth / 2, midX + fitWidth / 2];
    [minY, maxY] = [midY - fitHeight / 2, midY + fitHeight / 2];
  }

  const [west, south] = worldToLngLat([minX, minY]);
  const [east, north] = worldToLngLat([maxX, maxY]);
  return [west, south, east, north];
}
