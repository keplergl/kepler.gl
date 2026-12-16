// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {fitBounds, MapStateActions} from '@kepler.gl/actions';
import {KeplerGlLayers, Layer} from '@kepler.gl/layers';
import {Bounds, MapState, ViewportPadding} from '@kepler.gl/types';
import {getApplicationConfig, validateLatitude} from '@kepler.gl/utils';

import {findMapBounds} from './data-utils';

export type LayerFit = MapStateActions.FitBoundsUpdaterAction & {
  fitLayerIds?: string[];
  datelineBounds?: Bounds;
};

export function fitLayerBounds(layers: Layer[], padding?: ViewportPadding, mapState?: MapState) {
  const bounds = findMapBounds(layers);
  if (!bounds) return null;
  const action = fitBounds(bounds, padding);
  if (bounds[2] - bounds[0] <= 180) return action;

  // Deferred fits carry IDs until the reducer knows which map will display them.
  const fit = {...action, fitLayerIds: layers.filter(l => l.meta?.bounds).map(l => l.id)};
  return mapState ? resolveLayerFit(fit, mapState, layers) : fit;
}

export function resolveLayerFit(action: LayerFit, state: MapState, availableLayers: Layer[]) {
  if (!action.fitLayerIds || !(state.globe?.enabled || getApplicationConfig().enableMapRepeat)) {
    return action;
  }
  const ids = new Set(action.fitLayerIds);
  const layers = availableLayers.filter(layer => ids.has(layer.id));
  const bounds = findMapBounds(layers);
  // A layer may have been removed or its extent changed since the fit was scheduled.
  if (layers.length !== ids.size || !bounds || bounds.some((v, i) => v !== action.payload[i])) {
    return action;
  }

  // Measure the same points with the date line at zero. Longitude extrema alone
  // cannot distinguish adjacent points at ±179 from a dataset spanning Greenwich.
  let west = Infinity;
  let east = -Infinity;
  let south = bounds[1];
  let north = bounds[3];
  for (const layer of layers) {
    if (!layer.meta?.bounds) continue;
    if (
      !(layer instanceof KeplerGlLayers.PointLayer) ||
      layer.config.columnMode !== 'points' ||
      !layer.dataContainer
    ) {
      return action;
    }
    const data = layer.dataContainer;
    const getPosition = layer.getPositionAccessor(data);
    const count = data.numRows();
    for (let index = 0; index < count; index++) {
      const position = getPosition({index}, data);
      if (!Array.isArray(position)) return action;
      const [lng, lat] = position;
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return action;
      const shifted = lng < 0 ? lng + 180 : lng - 180;
      west = Math.min(west, shifted);
      east = Math.max(east, shifted);
      if (east - west >= 180) return action;
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  }
  if (west > east) return action;
  const datelineBounds: Bounds = [west, validateLatitude(south), east, validateLatitude(north)];
  return {...action, datelineBounds};
}
