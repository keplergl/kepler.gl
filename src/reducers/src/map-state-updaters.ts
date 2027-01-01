// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import geoViewport from '@mapbox/geo-viewport';
import {booleanWithin} from '@turf/boolean-within';
import {bboxPolygon} from '@turf/bbox-polygon';
import {
  fitBounds,
  MAX_LATITUDE,
  normalizeViewportProps,
  WebMercatorViewport
} from '@math.gl/web-mercator';
import deepmerge from 'deepmerge';
import pick from 'es-toolkit/compat/pick';

import {
  getCenterAndZoomFromBounds,
  validateBounds,
  MAPBOX_TILE_SIZE,
  validateViewPort
} from '@kepler.gl/utils';
import {MapStateActions, ReceiveMapConfigPayload, ActionTypes} from '@kepler.gl/actions';
import {MapState, Bounds, Viewport, ViewportPadding} from '@kepler.gl/types';
import {
  MapSplitMode,
  MapViewMode,
  DEFAULT_GLOBE_CONFIG,
  GLOBE_MIN_ZOOM,
  GLOBE_MAX_ZOOM,
  GLOBE_MAX_LATITUDE
} from '@kepler.gl/constants';

/**
 * Updaters for `mapState` reducer. Can be used in your root reducer to directly modify kepler.gl's state.
 * Read more about [Using updaters](../advanced-usages/using-updaters.md)
 * @public
 * @example
 *
 * import keplerGlReducer, {mapStateUpdaters} from '@kepler.gl/reducers';
 * // Root Reducer
 * const reducers = combineReducers({
 *  keplerGl: keplerGlReducer,
 *  app: appReducer
 * });
 *
 * const composedReducer = (state, action) => {
 *  switch (action.type) {
 *    // click button to close side panel
 *    case 'CLICK_BUTTON':
 *      return {
 *        ...state,
 *        keplerGl: {
 *          ...state.keplerGl,
 *          foo: {
 *             ...state.keplerGl.foo,
 *             mapState: mapStateUpdaters.fitBoundsUpdater(
 *               state.keplerGl.foo.mapState, {payload: [127.34, 31.09, 127.56, 31.59]}
 *             )
 *          }
 *        }
 *      };
 *  }
 *  return reducers(state, action);
 * };
 *
 * export default composedReducer;
 */

/* eslint-disable @typescript-eslint/no-unused-vars */
// @ts-ignore
const mapStateUpdaters = null;
/* eslint-enable @typescript-eslint/no-unused-vars */
/**
 * Default initial `mapState`
 * @memberof mapStateUpdaters
 * @constant
 * @property {number} pitch Default: `0`
 * @property {number} bearing Default: `0`
 * @property {number} latitude Default: `37.75043`
 * @property {number} longitude Default: `-122.34679`
 * @property {number} zoom Default: `9`
 * @property {boolean} dragRotate Default: `false`
 * @property {number} width Default: `800`
 * @property {number} height Default: `800`
 * @property {number} minZoom Default: `undefined`
 * @property {number} maxZoom Default: `undefined`
 * @property {number} maxPitch Default: `undefined` (defaults to application config value, deck.gl default is 60)
 * @property {Array} maxBounds Default: `undefined`
 * @property {boolean} isSplit Default: `false`
 * @property {boolean} isViewportSynced Default: `true`
 * @property {boolean} isZoomLocked Default: `false`
 * @property {Array} splitMapViewports Default: `[]`
 * @public
 */
export const INITIAL_MAP_STATE: MapState = {
  pitch: 0,
  bearing: 0,
  latitude: 37.75043,
  longitude: -122.34679,
  zoom: 9,
  dragRotate: false,
  width: 800,
  height: 800,
  minZoom: undefined,
  maxZoom: undefined,
  maxPitch: undefined,
  maxBounds: undefined,
  isSplit: false,
  isViewportSynced: true,
  isZoomLocked: false,
  splitMapViewports: [],
  mapViewMode: MapViewMode.MODE_2D,
  globe: {
    enabled: false,
    config: DEFAULT_GLOBE_CONFIG
  },
  mapSplitMode: MapSplitMode.SINGLE_MAP,
  swipeComparePercentage: 50
};

/* Updaters */
/**
 * Update map viewport
 * @memberof mapStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.payload
 * @param {Object} action.payload.viewport new viewport
 * @param {number} action.payload.mapIndex (optional) index of the split map
 * @public
 */
export const updateMapUpdater = (
  state: MapState,
  action: MapStateActions.UpdateMapUpdaterAction
): MapState => {
  const {viewport: inputViewport, mapIndex = 0} = action.payload;
  const viewport = validateViewPort(inputViewport);
  // deck.gl reports [[west, south], [east, north]] bounds of its own with every camera. They must
  // not replace the [west, south, east, north] bounds that limit this map.
  if (Array.isArray(viewport.maxBounds?.[0])) {
    delete viewport.maxBounds;
  }

  if (state.isViewportSynced) {
    // The `updateViewport` function is typed as (Viewport, Viewport) -> Viewport but here the
    // expected typing is (MapState, Viewport) -> MapState.
    // this could be a potential bug as we treat Viewport and MapState as equal seemingly
    // @ts-expect-error Type 'Viewport' is missing the following properties from type 'MapState': isSplit, isViewportSynced, isZoomLocked, splitMapViewports
    return updateViewport(state, viewport, Boolean(state.globe?.enabled));
  }

  let otherViewportMapIndex = -1;
  const splitMapViewports = state.splitMapViewports.map((currentViewport, i) => {
    if (i === mapIndex) {
      // update the matching viewport with the newViewport info in the action payload
      // Split viewports contain camera fields only; projection belongs to the root state.
      return updateViewport(currentViewport, viewport, Boolean(state.globe?.enabled));
    }

    otherViewportMapIndex = i;
    // make no changes to the other viewport (yet)
    return currentViewport;
  });

  // make conditional updates to the other viewport not matching this payload's `mapIndex`
  if (Number.isFinite(otherViewportMapIndex) && otherViewportMapIndex > -1) {
    // width and height are a special case and are always updated
    splitMapViewports[otherViewportMapIndex] = {
      ...splitMapViewports[otherViewportMapIndex],
      width: splitMapViewports[mapIndex].width,
      height: splitMapViewports[mapIndex].height
    };

    if (state.isZoomLocked) {
      // update the other viewport with the new zoom from the split viewport that was updated with this payload's `mapIndex`
      splitMapViewports[otherViewportMapIndex] = {
        ...splitMapViewports[otherViewportMapIndex],
        zoom: splitMapViewports[mapIndex].zoom
      };
    }
  }

  return {
    // update the top-level mapState viewport with the most recently interacted-with split viewport
    // WHY? this avoids zoom and bounds "jumping" due to a "stale" top-level mapState viewport when:
    //  1. toggling off the unsynced viewports mode to switch to the synced viewports mode
    //  2. toggling on the zoom lock during an unsynced viewports mode
    ...state,
    ...splitMapViewports[mapIndex],
    // update the mapState with the new array of split viewports
    splitMapViewports
  };
};

const APPLY_MAP_STATE_VIEWPORT_KEYS: (keyof Viewport)[] = [
  'latitude',
  'longitude',
  'zoom',
  'pitch',
  'bearing',
  'dragRotate',
  'minZoom',
  'maxZoom',
  'maxPitch'
];

/**
 * Apply a partial map state from the viewport JSON editor.
 * Preserves current width/height so saved JSON cannot resize the map container,
 * including nested split-map viewports. When viewports are unsynced, camera
 * fields are applied to the opened map pane (`mapIndex`), matching `updateMap`.
 * @memberof mapStateUpdaters
 * @public
 */
export const applyMapStateUpdater = (
  state: MapState,
  action: MapStateActions.ApplyMapStateUpdaterAction
): MapState => {
  const next = action.payload || {};
  const mapIndex = action.meta?.mapIndex ?? 0;
  const {width, height} = state;

  const nextConfig: Partial<MapState> = {...next};
  delete nextConfig.width;
  delete nextConfig.height;
  if (Array.isArray(next.splitMapViewports)) {
    nextConfig.splitMapViewports = next.splitMapViewports.map((viewport, i) => ({
      ...viewport,
      width: state.splitMapViewports[i]?.width ?? width,
      height: state.splitMapViewports[i]?.height ?? height
    }));
  }

  const applied = validateViewPort({
    ...mergeMapConfig(state, nextConfig),
    width,
    height
  });

  if (!state.isViewportSynced && state.splitMapViewports.length) {
    const viewport = pick(next, APPLY_MAP_STATE_VIEWPORT_KEYS);
    if (Object.keys(viewport).length) {
      return updateMapUpdater(applied, {
        payload: {viewport, mapIndex}
      } as MapStateActions.UpdateMapUpdaterAction);
    }
  }

  return applied;
};

function fitPaddedFlatBounds(
  bounds: Bounds,
  {width, height, bearing, minZoom = 0, maxZoom = 20}: MapState,
  padding: ViewportPadding
) {
  const {
    top = 0,
    bottom = 0,
    left = 0,
    right = 0
  } = typeof padding === 'number'
    ? {top: padding, bottom: padding, left: padding, right: padding}
    : padding;
  const fitWidth = width - left - right;
  const fitHeight = height - top - bottom;
  if (
    !validateBounds(bounds) ||
    !(fitWidth > 0 && fitHeight > 0) ||
    !(top || bottom || left || right) ||
    (typeof padding === 'number' && padding < 0)
  ) {
    return null;
  }

  const [west, south, east, north] = bounds;
  const camera = {width, height, bearing};
  // At zero pitch, projected spans scale directly with zoom at any bearing.
  const unitViewport = new WebMercatorViewport({...camera, zoom: 0});
  const corners = [west, east].flatMap(lng =>
    [south, north].map(lat =>
      unitViewport.project([lng, Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat))])
    )
  );
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const scale = Math.min(fitWidth / spanX, fitHeight / spanY);
  const zoom = Math.min(
    maxZoom,
    Math.max(minZoom, Math.log2(height / MAPBOX_TILE_SIZE), Math.log2(scale))
  );

  const lngLat = unitViewport.unproject([(minX + maxX) / 2, (minY + maxY) / 2]);
  const [longitude, latitude] = lngLat;
  const viewport = new WebMercatorViewport({...camera, zoom, longitude, latitude});
  // Position the bounds at the final zoom so even a point is centered in the visible area.
  const fitCenter = [left + fitWidth / 2, top + fitHeight / 2];
  const center = viewport.getMapCenterByLngLatPosition({lngLat, pos: fitCenter});

  // The basemap constrains latitude at low zoom. Use its Mercator limit for the shared camera.
  const {latitude: constrainedLatitude} = normalizeViewportProps({
    ...camera,
    longitude: center[0],
    latitude: center[1],
    zoom
  });
  if (center[1] === constrainedLatitude) {
    return {center, zoom};
  }

  const [x, y] = viewport.project(center);
  const [constrainedX, constrainedY] = viewport.project([center[0], constrainedLatitude]);
  const dx = constrainedX - x;
  const dy = constrainedY - y;
  const spareX = Math.max(0, (fitWidth - spanX * 2 ** zoom) / 2);
  const spareY = Math.max(0, (fitHeight - spanY * 2 ** zoom) / 2);
  if (Math.abs(dx) <= spareX + 1e-9 && Math.abs(dy) <= spareY + 1e-9) {
    return {center: [center[0], constrainedLatitude], zoom};
  }

  // At nonzero bearing, a latitude change can move the layer behind the sidebar.
  // Slide the camera toward the edge of the available fit area until it reaches that latitude.
  const edgeX = Math.abs(dx) > 1e-9 ? Math.sign(dx) * spareX : 0;
  const edgeY = Math.abs(dy) > 1e-9 ? Math.sign(dy) * spareY : 0;
  const fraction = Math.min(1, (dx * dx + dy * dy) / (dx * edgeX + dy * edgeY));
  const [adjustedLongitude] = viewport.getMapCenterByLngLatPosition({
    lngLat,
    pos: [fitCenter[0] - fraction * edgeX, fitCenter[1] - fraction * edgeY]
  });
  return {center: [adjustedLongitude, constrainedLatitude], zoom};
}

/**
 * Fit map viewport to bounds
 * @memberof mapStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Array<number>} action.payload bounds as `[lngMin, latMin, lngMax, latMax]`
 * @public
 */
export const fitBoundsUpdater = (
  state: MapState,
  action: MapStateActions.FitBoundsUpdaterAction
): MapState => {
  const {padding} = action.meta ?? {};
  const flatFit =
    padding && !state.isSplit && !state.globe?.enabled && !state.pitch
      ? fitPaddedFlatBounds(action.payload, state, padding)
      : null;
  const centerAndZoom =
    flatFit ??
    getCenterAndZoomFromBounds(action.payload, {
      width: state.width,
      height: state.height,
      padding
    });
  if (!centerAndZoom) {
    // bounds is invalid
    return state;
  }

  // In globe mode, clamp zoom to globe's allowed range
  const isGlobeMode = Boolean(state.globe?.enabled);
  const zoom = Number.isFinite(centerAndZoom.zoom)
    ? isGlobeMode
      ? Math.min(Math.max(centerAndZoom.zoom, GLOBE_MIN_ZOOM), GLOBE_MAX_ZOOM)
      : centerAndZoom.zoom
    : undefined;

  const newState = {
    ...state,
    latitude: centerAndZoom.center[1],
    longitude: centerAndZoom.center[0],
    // For marginal or invalid bounds, zoom may be NaN. Make sure to provide a valid value in order
    // to avoid corrupt state and potential crashes as zoom is expected to be a number
    ...(zoom !== undefined ? {zoom} : {})
  };

  // if fitting to bounds while split and unsynced
  // copy the new latitude, longitude, and zoom values to each split viewport
  if (newState.splitMapViewports.length) {
    newState.splitMapViewports = newState.splitMapViewports.map(currentViewport => ({
      ...currentViewport,
      latitude: newState.latitude,
      longitude: newState.longitude,
      zoom: newState.zoom
    }));
  }

  return newState;
};

/** Remember the flat map's zoom limits when `nextState` turns the globe on. */
const keepFlatZoomLimits = (state: MapState, nextState: MapState): MapState =>
  nextState.globe?.enabled && !state.globe?.enabled
    ? {...nextState, flatZoomLimits: {minZoom: state.minZoom, maxZoom: state.maxZoom}}
    : nextState;

/**
 * Before leaving globe mode, replace the globe-only zoom limits with those the flat map had, so
 * that it (and consumers of mapState such as video export) isn't left clamped to the globe's.
 */
function restoreFlatZoomLimits(state: MapState): MapState {
  if (!state.globe?.enabled) return state;

  const {flatZoomLimits, ...globeState} = state;
  const {minZoom, maxZoom} = flatZoomLimits ?? {};
  const restore = <T extends {zoom?: number}>(viewport: T) => ({
    ...viewport,
    minZoom,
    maxZoom,
    ...(typeof viewport.zoom === 'number'
      ? {zoom: Math.min(Math.max(viewport.zoom, minZoom ?? -Infinity), maxZoom ?? Infinity)}
      : {})
  });
  return {
    ...restore(globeState),
    splitMapViewports: state.splitMapViewports.map(restore)
  };
}

/** Merge a partial config into the map state, switching zoom limits if it turns the globe on or off. */
function mergeMapConfig(state: MapState, config: Partial<MapState>): MapState {
  const leavesGlobe = config.globe?.enabled === false;
  const mergedState = deepmerge<MapState>(
    leavesGlobe ? restoreFlatZoomLimits(state) : state,
    config,
    {
      // note: deepmerge by default will merge arrays by concatenating them
      // but we need to overwrite destination arrays with source arrays, if present
      // https://github.com/TehShrike/deepmerge#arraymerge-example-overwrite-target-array
      arrayMerge: (_destinationArray, sourceArray) => sourceArray
    }
  );
  return keepFlatZoomLimits(state, mergedState);
}

/**
 * Toggle between 3d and 2d map.
 * @memberof mapStateUpdaters
 * @public
 */
export const togglePerspectiveUpdater = (state: MapState): MapState => {
  const newState = {
    ...restoreFlatZoomLimits(state),
    ...{
      pitch: state.dragRotate ? 0 : 50,
      bearing: state.dragRotate ? 0 : 24
    },
    dragRotate: !state.dragRotate,
    mapViewMode: state.dragRotate ? MapViewMode.MODE_2D : MapViewMode.MODE_3D,
    globe: {...state.globe!, enabled: false}
  };

  // if toggling 3d and 2d while split and unsynced
  // copy the new pitch, bearing, and dragRotate values to each split viewport
  if (newState.splitMapViewports.length) {
    newState.splitMapViewports = newState.splitMapViewports.map(currentViewport => ({
      ...currentViewport,
      pitch: newState.pitch,
      bearing: newState.bearing,
      dragRotate: newState.dragRotate
    }));
  }

  return newState;
};

/**
 * Set map view mode (2D, 3D, Globe)
 * @memberof mapStateUpdaters
 * @public
 */
export const setMapViewModeUpdater = (
  state: MapState,
  action: MapStateActions.SetMapViewModeUpdaterAction
): MapState => {
  const {mapViewMode} = action.payload;
  let nextState: MapState;

  switch (mapViewMode) {
    case MapViewMode.MODE_2D:
      nextState = {
        ...restoreFlatZoomLimits(state),
        globe: {...state.globe!, enabled: false},
        pitch: 0,
        bearing: 0,
        dragRotate: false,
        mapViewMode
      };
      break;
    case MapViewMode.MODE_3D:
      nextState = {
        ...restoreFlatZoomLimits(state),
        globe: {...state.globe!, enabled: false},
        pitch: 50,
        bearing: 24,
        dragRotate: true,
        mapViewMode
      };
      break;
    case MapViewMode.MODE_GLOBE:
      nextState = keepFlatZoomLimits(state, {
        ...state,
        globe: {...state.globe!, enabled: true},
        dragRotate: true,
        pitch: 0,
        bearing: 0,
        // Allow zooming out further than the default so the whole globe can be
        // pulled back on screen. Cap the max zoom so the basemap tiles stay
        // coherent (they break down at high globe zoom in deck.gl 9.x).
        minZoom: GLOBE_MIN_ZOOM,
        maxZoom: GLOBE_MAX_ZOOM,
        zoom: Math.min(Math.max(state.zoom, GLOBE_MIN_ZOOM), GLOBE_MAX_ZOOM),
        mapViewMode
      });
      break;
    default:
      return state;
  }

  if (nextState.splitMapViewports.length) {
    nextState.splitMapViewports = nextState.splitMapViewports.map(currentViewport => ({
      ...currentViewport,
      pitch: nextState.pitch,
      bearing: nextState.bearing,
      dragRotate: nextState.dragRotate
    }));
  }

  return nextState;
};

/**
 * Update globe config
 * @memberof mapStateUpdaters
 * @public
 */
export const globeConfigChangeUpdater = (
  state: MapState,
  action: MapStateActions.GlobeConfigChangeUpdaterAction
): MapState => {
  return {
    ...state,
    globe: {
      ...state.globe!,
      config: {
        ...state.globe!.config,
        ...action.payload
      }
    }
  };
};

/**
 * reset mapState to initial State
 * @memberof mapStateUpdaters
 * @public
 */
export const resetMapConfigUpdater = (state: MapState): MapState => ({
  ...INITIAL_MAP_STATE,
  ...state.initialState,
  initialState: state.initialState
});

// consider case where you have a split map and user wants to reset
/**
 * Update `mapState` to propagate a new config
 * @memberof mapStateUpdaters
 * @param state
 * @param {Object} action
 * @param {Object} action.payload saved map config
 * @public
 */
export const receiveMapConfigUpdater = (
  state: MapState,
  {
    // @ts-expect-error
    payload: {config = {}, options = {}, bounds = null}
  }: {
    type?: typeof ActionTypes.RECEIVE_MAP_CONFIG;
    payload: ReceiveMapConfigPayload;
  }
): MapState => {
  /**
   * @type {Partial<MapState>}
   */
  const mapState = (config || {}).mapState || {};
  // Legacy configs saved only isSplit. Restore the corresponding mode so
  // the native mode action can leave those imported split maps.
  const modeIsSplit = state.mapSplitMode !== MapSplitMode.SINGLE_MAP;
  const receivedMapState =
    !('mapSplitMode' in mapState) &&
    typeof mapState.isSplit === 'boolean' &&
    mapState.isSplit !== modeIsSplit
      ? {
          ...mapState,
          mapSplitMode: mapState.isSplit ? MapSplitMode.DUAL_MAP : MapSplitMode.SINGLE_MAP
        }
      : mapState;
  // merged received mapState with previous state
  // state also may include properties that are new to an existing, saved project's mapState

  let mergedState = mergeMapConfig(state, receivedMapState);

  // if center map
  // center map will override mapState config
  if (options.centerMap && bounds) {
    mergedState = fitBoundsUpdater(mergedState, {
      payload: bounds,
      meta: {padding: options.padding}
    });
  }

  // make sure we validate map state before we merge
  mergedState = validateViewPort(mergedState);

  return {
    ...mergedState,
    // update width if `isSplit` has changed
    ...getMapDimForSplitMap(mergedState.isSplit, state)
  };
};

/**
 * Toggle between one or split maps
 * @memberof mapStateUpdaters
 * @public
 */
export const toggleSplitMapUpdater = (state: MapState): MapState => ({
  ...state,
  ...getMapDimForSplitMap(!state.isSplit, state),
  isSplit: !state.isSplit,
  mapSplitMode: !state.isSplit ? MapSplitMode.DUAL_MAP : MapSplitMode.SINGLE_MAP,
  ...(!state.isSplit === false
    ? {
        // if toggling to no longer split (single mode) then reset a few properties
        isViewportSynced: true,
        isZoomLocked: false,
        splitMapViewports: []
      }
    : {})
});

/**
 * Set the map split mode (single, dual, or swipe)
 * @memberof mapStateUpdaters
 * @public
 */
export const setMapSplitModeUpdater = (
  state: MapState,
  action: MapStateActions.SetMapSplitModeUpdaterAction
): MapState => {
  const {mapSplitMode} = action.payload;
  const prevMode = state.mapSplitMode;

  if (mapSplitMode === prevMode) {
    return state;
  }

  switch (mapSplitMode) {
    case MapSplitMode.SINGLE_MAP:
      return {
        ...state,
        mapSplitMode,
        isSplit: false,
        ...(prevMode === MapSplitMode.DUAL_MAP && {
          width: state.width * 2
        }),
        isViewportSynced: true,
        isZoomLocked: false,
        splitMapViewports: []
      };
    case MapSplitMode.DUAL_MAP:
      return {
        ...state,
        mapSplitMode,
        isSplit: true,
        ...(prevMode === MapSplitMode.SINGLE_MAP && {
          width: state.width / 2
        }),
        ...(prevMode === MapSplitMode.SWIPE_COMPARE && {
          width: state.width / 2
        })
      };
    case MapSplitMode.SWIPE_COMPARE:
      return {
        ...state,
        mapSplitMode,
        isSplit: true,
        ...(prevMode === MapSplitMode.DUAL_MAP && {
          width: state.width * 2
        }),
        isViewportSynced: true,
        isZoomLocked: false,
        splitMapViewports: []
      };
    default:
      return state;
  }
};

/**
 * Set the swipe compare percentage
 * @memberof mapStateUpdaters
 * @public
 */
export const setSwipeComparePercentageUpdater = (
  state: MapState,
  action: MapStateActions.SetSwipeComparePercentageUpdaterAction
): MapState => {
  const {percentage} = action.payload;
  const clamped = Math.min(100, Math.max(0, percentage));
  if (clamped === state.swipeComparePercentage) {
    return state;
  }
  return {
    ...state,
    swipeComparePercentage: clamped
  };
};

/**
 * Toggle between locked and unlocked split viewports
 * @memberof mapStateUpdaters
 * @public
 */
export const toggleSplitMapViewportUpdater = (
  state: MapState,
  action: MapStateActions.ToggleSplitMapViewportUpdaterAction
) => {
  // Swipe mode always uses synced viewports
  if (state.mapSplitMode === MapSplitMode.SWIPE_COMPARE) {
    return state;
  }

  // new map state immediately gets the new, optional payload values for isViewportSynced and/or isZoomLocked
  const newMapState = {
    ...state,
    ...(action.payload || {})
  };

  if (newMapState.isViewportSynced) {
    // switching from unsynced to synced viewports
    newMapState.splitMapViewports = [];
  } else {
    // switching from synced to unsynced viewports
    // or already in unsynced mode and toggling locked zoom

    if (state.isZoomLocked && !newMapState.isZoomLocked) {
      // switching off locked zoom while unsynced
      // don't copy the mapStates to left and right viewports because there will be zoom "jumping"
      return newMapState;
    }

    if (!state.isZoomLocked && newMapState.isZoomLocked) {
      // switching on locked zoom while unsynced
      // only copy zoom viewport property from the most recently interacted-with viewport to the other
      // TODO: do we want to check for a match a different way, such as a combo of `latitude` and `longitude`?
      const lastUpdatedViewportIndex = newMapState.splitMapViewports.findIndex(
        v => newMapState.zoom === v.zoom
      );

      const splitMapViewports = newMapState.splitMapViewports.map((currentViewport, i) => {
        if (i === lastUpdatedViewportIndex) {
          // no zoom to modify here
          return currentViewport;
        }
        // the other viewport gets the most recently interacted-with viewport's zoom
        // WHY? the viewport the user was last interacting with will set zoom across the board for smooth UX
        return {
          ...currentViewport,
          zoom: newMapState.splitMapViewports[lastUpdatedViewportIndex].zoom
        };
      });

      newMapState.splitMapViewports = splitMapViewports;

      return newMapState;
    }

    // if current viewport is synced, and we are unsyncing it
    // or already in unsynced mode and NOT toggling locked zoom
    // make a fresh copy of the current viewport object, assign it to splitMapViewports[]
    // pickViewportPropsFromMapState is called twice to avoid memory allocation conflicts
    const leftViewport = pickViewportPropsFromMapState(newMapState);
    const rightViewport = pickViewportPropsFromMapState(newMapState);
    newMapState.splitMapViewports = [leftViewport, rightViewport];
  }

  // return new state
  return newMapState;
};

// Helpers
export function getMapDimForSplitMap(isSplit, state) {
  // cases:
  // 1. state split: true - isSplit: true
  // do nothing
  // 2. state split: false - isSplit: false
  // do nothing
  if (state.isSplit === isSplit) {
    return {};
  }

  // In swipe mode, both maps use full width (overlapping with clip)
  if (state.mapSplitMode === MapSplitMode.SWIPE_COMPARE) {
    return {};
  }

  const width =
    state.isSplit && !isSplit
      ? // 3. state split: true - isSplit: false
        // double width
        state.width * 2
      : // 4. state split: false - isSplit: true
        // split width
        state.width / 2;

  return {
    width
  };
}

function updateViewportBasedOnBounds(state: MapState, newMapState: MapState) {
  // Get the new viewport bounds
  const viewportBounds = geoViewport.bounds(
    [newMapState.longitude, newMapState.latitude],
    newMapState.zoom,
    [newMapState.width, newMapState.height],
    MAPBOX_TILE_SIZE
  );
  // Generate turf Polygon from bounds for comparison
  const viewportBoundsPolygon = bboxPolygon(viewportBounds);
  // @ts-ignore
  const newStateMaxBounds: Bounds = newMapState.maxBounds;
  // @ts-ignore
  const maxBoundsPolygon = bboxPolygon(newStateMaxBounds);

  // If maxBounds has changed reset the viewport to snap to bounds
  const hasMaxBoundsChanged =
    !state.maxBounds || !state.maxBounds.every((val, idx) => val === newStateMaxBounds[idx]);
  if (hasMaxBoundsChanged) {
    // Check if the newMapState viewport is within maxBounds
    if (!booleanWithin(viewportBoundsPolygon, maxBoundsPolygon)) {
      const {latitude, longitude, zoom} = fitBounds({
        width: newMapState.width,
        height: newMapState.height,
        bounds: [
          [newStateMaxBounds[0], newStateMaxBounds[1]],
          [newStateMaxBounds[2], newStateMaxBounds[3]]
        ]
      });

      newMapState = {
        ...newMapState,
        latitude,
        longitude,
        // For marginal or invalid bounds, zoom may be NaN. Make sure to provide a valid value in order
        // to avoid corrupt state and potential crashes as zoom is expected to be a number
        ...(Number.isFinite(zoom) ? {zoom} : {})
      };
    }
    return newMapState;
  }

  // Check if the newMapState viewport is within maxBounds
  if (!booleanWithin(viewportBoundsPolygon, maxBoundsPolygon)) {
    newMapState = {
      ...newMapState,
      longitude: state.longitude,
      latitude: state.latitude,
      zoom: state.zoom
    };
  }

  return newMapState;
}

export function pickViewportPropsFromMapState(state: MapState): Viewport {
  return pick(state, [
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
    'maxPitch',
    'maxBounds'
  ]);
}

/** Select items from object whose value is not undefined */
const definedProps = obj =>
  Object.entries(obj).reduce(
    (accu, [k, v]) => ({...accu, ...(v !== undefined ? {[k]: v} : {})}),
    {}
  );

function updateViewport(
  originalViewport: Viewport,
  viewportUpdates: Viewport,
  isGlobe: boolean
): Viewport {
  let newViewport = {
    ...originalViewport,
    ...(definedProps(viewportUpdates) || {})
  };

  // deck.gl's globe controller applies a latitude-dependent adjustment to the
  // zoom range (see KeplerGlobeView._constrainZoom). If we clamp the propagated
  // zoom here against the raw minZoom/maxZoom (without that adjustment), Redux
  // ends up disagreeing with the controller: the controller lets the user pull
  // the globe further out, but this clamp snaps zoom back to `minZoom` when the
  // interaction's inertia transition ends. Apply the same adjustment in globe
  // mode so Redux stays consistent with the controller and there's no snap-back.
  if (isGlobe) {
    // Keep the camera target within a latitude band around the equator so the
    // stored viewport can't be centered on the poles (matches the globe
    // controller's applyConstraints so geocoder/programmatic updates agree).
    if (typeof newViewport.latitude === 'number') {
      newViewport.latitude = Math.min(
        GLOBE_MAX_LATITUDE,
        Math.max(-GLOBE_MAX_LATITUDE, newViewport.latitude)
      );
    }
    const zoomAdjustment = Math.log2(Math.cos(((newViewport.latitude ?? 0) * Math.PI) / 180));
    if (
      typeof newViewport.minZoom === 'number' &&
      typeof newViewport.zoom === 'number' &&
      newViewport.zoom < newViewport.minZoom + zoomAdjustment
    ) {
      newViewport.zoom = newViewport.minZoom + zoomAdjustment;
    }
    if (
      typeof newViewport.maxZoom === 'number' &&
      typeof newViewport.zoom === 'number' &&
      newViewport.zoom > newViewport.maxZoom + zoomAdjustment
    ) {
      newViewport.zoom = newViewport.maxZoom + zoomAdjustment;
    }
  } else {
    // Make sure zoom level doesn't go bellow minZoom if defined
    if (newViewport.minZoom && newViewport.zoom && newViewport.zoom < newViewport.minZoom) {
      newViewport.zoom = newViewport.minZoom;
    }
    // Make sure zoom level doesn't go above maxZoom if defined
    if (newViewport.maxZoom && newViewport.zoom && newViewport.zoom > newViewport.maxZoom) {
      newViewport.zoom = newViewport.maxZoom;
    }
  }
  // Limit viewport update based on maxBounds
  if (newViewport.maxBounds && validateBounds(newViewport.maxBounds)) {
    // @ts-expect-error Type 'Viewport' is missing the following properties from type 'MapState': isSplit, isViewportSynced, isZoomLocked, splitMapViewports
    newViewport = updateViewportBasedOnBounds(originalViewport, newViewport);
  }

  return newViewport;
}
