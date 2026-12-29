// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {validateBounds} from '@kepler.gl/utils';

import {VERSIONS} from './versions';
import Schema from './schema';

// version v0
export const propertiesV0 = {
  bearing: null,
  dragRotate: null,
  latitude: null,
  longitude: null,
  pitch: null,
  zoom: null
};

// Camera fields kept for each Dual-view pane. deck.gl's map controller echoes its
// internal props (altitude, position, normalize, rubberBand, and a default
// `maxBounds` of [[-Infinity, -90], [Infinity, 90]]) through `updateMap`. JSON
// turns the infinite bounds into nulls, which breaks the panes after a reload.
const SPLIT_MAP_VIEWPORT_KEYS = [
  'width',
  'height',
  'zoom',
  'pitch',
  'bearing',
  'latitude',
  'longitude',
  'dragRotate',
  'minZoom',
  'maxZoom',
  'maxPitch'
];

function sanitizeSplitMapViewport(viewport) {
  if (!viewport || typeof viewport !== 'object') {
    return viewport;
  }
  const sanitized = SPLIT_MAP_VIEWPORT_KEYS.reduce(
    (accu, key) => (key in viewport ? {...accu, [key]: viewport[key]} : accu),
    {}
  );
  // Keep only kepler's flat [minLng, minLat, maxLng, maxLat] bounds with finite values.
  const maxBounds = validateBounds(viewport.maxBounds);
  return maxBounds ? {...sanitized, maxBounds} : sanitized;
}

const sanitizeSplitMapViewports = splitMapViewports =>
  Array.isArray(splitMapViewports)
    ? splitMapViewports.map(sanitizeSplitMapViewport)
    : splitMapViewports;

// Sanitized on save so new maps stay clean, and on load to repair maps saved before this fix.
class SplitMapViewportsSchema extends Schema {
  key = 'splitMapViewports';

  save(splitMapViewports) {
    return {[this.key]: sanitizeSplitMapViewports(splitMapViewports)};
  }

  load(splitMapViewports) {
    return {[this.key]: sanitizeSplitMapViewports(splitMapViewports)};
  }
}

export const propertiesV1 = {
  ...propertiesV0,
  isSplit: null,
  isViewportSynced: null,
  isZoomLocked: null,
  splitMapViewports: new SplitMapViewportsSchema({version: VERSIONS.v1}),
  maxPitch: null,
  mapSplitMode: null,
  swipeComparePercentage: null,
  // Persist the current view mode (2D / 3D / Globe) and the full globe config
  // (colors, toggles, background) so globe maps round-trip through save/load.
  mapViewMode: null,
  globe: null
};

const mapStateSchema = {
  [VERSIONS.v0]: new Schema({
    version: VERSIONS.v0,
    properties: propertiesV0,
    key: 'mapState'
  }),
  [VERSIONS.v1]: new Schema({
    version: VERSIONS.v1,
    properties: propertiesV1,
    key: 'mapState'
  })
};

export default mapStateSchema;
