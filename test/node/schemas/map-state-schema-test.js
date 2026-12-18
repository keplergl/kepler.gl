// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import cloneDeep from 'es-toolkit/compat/cloneDeep';
import SchemaManager from '@kepler.gl/schemas';
import {mapStateReducerFactory} from '@kepler.gl/reducers';
import {
  receiveMapConfig,
  toggleSplitMap,
  toggleSplitMapViewport,
  updateMap
} from '@kepler.gl/actions';
import {DEFAULT_GLOBE_CONFIG, MapSplitMode, MapViewMode} from '@kepler.gl/constants';
import {InitialState} from 'test/helpers/mock-state';

test('#mapStateSchema -> v1 -> save load mapState', t => {
  const initialState = cloneDeep(InitialState);
  const savedState = SchemaManager.getConfigToSave(initialState);

  // save state
  const msToSave = savedState.config.mapState;
  const msLoaded = SchemaManager.parseSavedConfig(savedState).mapState;

  t.deepEqual(
    Object.keys(msToSave),
    [
      'bearing',
      'dragRotate',
      'latitude',
      'longitude',
      'pitch',
      'zoom',
      'isSplit',
      'isViewportSynced',
      'isZoomLocked',
      'splitMapViewports',
      'maxPitch',
      'mapSplitMode',
      'swipeComparePercentage',
      'mapViewMode',
      'globe'
    ],
    'mapState should have all entries'
  );

  const expected = {
    pitch: 0,
    bearing: 0,
    latitude: 37.75043,
    longitude: -122.34679,
    zoom: 9,
    dragRotate: false,
    isSplit: false,
    isViewportSynced: true,
    isZoomLocked: false,
    splitMapViewports: [],
    maxPitch: undefined,
    mapSplitMode: 'SINGLE_MAP',
    swipeComparePercentage: 50,
    mapViewMode: MapViewMode.MODE_2D,
    globe: {
      enabled: false,
      config: DEFAULT_GLOBE_CONFIG
    }
  };

  t.deepEqual(msToSave, expected, 'save mapState should be current');
  t.deepEqual(msLoaded, expected, 'load mapState should be current');

  t.end();
});

test('#mapStateSchema -> v1 -> save load globe-enabled mapState', t => {
  const initialState = cloneDeep(InitialState);
  // Enable globe with a non-default config to verify the full round-trip.
  initialState.mapState.mapViewMode = MapViewMode.MODE_GLOBE;
  initialState.mapState.globe = {
    enabled: true,
    config: {
      ...DEFAULT_GLOBE_CONFIG,
      atmosphere: false,
      terminator: false,
      labels: true,
      basemap: false,
      waterColor: [1, 2, 3],
      backgroundColor: [10, 20, 30]
    }
  };

  const savedState = SchemaManager.getConfigToSave(initialState);
  const msToSave = savedState.config.mapState;
  const msLoaded = SchemaManager.parseSavedConfig(savedState).mapState;

  t.equal(msToSave.mapViewMode, MapViewMode.MODE_GLOBE, 'saved mapViewMode should be globe');
  t.deepEqual(
    msToSave.globe,
    initialState.mapState.globe,
    'saved globe config should match non-default config'
  );
  t.equal(msLoaded.mapViewMode, MapViewMode.MODE_GLOBE, 'loaded mapViewMode should be globe');
  t.deepEqual(
    msLoaded.globe,
    initialState.mapState.globe,
    'loaded globe config should round-trip non-default config'
  );

  t.end();
});

// deck.gl's MapController echoes its internal props, including a default
// maxBounds of [[-Infinity, -90], [Infinity, 90]], through updateMap.
const DECK_CONTROLLER_VIEW_STATE = {
  longitude: -122,
  latitude: 37.7,
  zoom: 10,
  bearing: 0,
  pitch: 0,
  width: 400,
  height: 600,
  altitude: 1.5,
  position: [0, 0, 0],
  maxZoom: 20,
  minZoom: 0,
  maxPitch: 60,
  minPitch: 0,
  normalize: true,
  rubberBand: false,
  maxBounds: [
    [-Infinity, -90],
    [Infinity, 90]
  ],
  maxBoundsPadding: null
};

const EXPECTED_SPLIT_VIEWPORT = {
  width: 400,
  height: 600,
  zoom: 10,
  pitch: 0,
  bearing: 0,
  latitude: 37.7,
  longitude: -122,
  dragRotate: false,
  minZoom: 0,
  maxZoom: 20,
  maxPitch: 60
};

test('#mapStateSchema -> v1 -> save Dual-view panes without deck.gl controller props', t => {
  const initialState = cloneDeep(InitialState);
  const reducer = mapStateReducerFactory();
  let mapState = reducer(initialState.mapState, toggleSplitMap());
  mapState = reducer(mapState, toggleSplitMapViewport({isViewportSynced: false}));
  mapState = reducer(mapState, updateMap(DECK_CONTROLLER_VIEW_STATE, 1));

  // Mimic Export Map -> JSON: save, then serialize to JSON and back.
  const saved = JSON.parse(JSON.stringify(SchemaManager.save({...initialState, mapState})));
  const savedPanes = saved.config.config.mapState.splitMapViewports;

  t.equal(savedPanes.length, 2, 'should save both panes');
  t.deepEqual(
    savedPanes[1],
    EXPECTED_SPLIT_VIEWPORT,
    'should save only camera props, without non-finite maxBounds'
  );

  const loaded = reducer(
    initialState.mapState,
    receiveMapConfig(SchemaManager.parseSavedConfig(saved.config))
  );
  t.deepEqual(
    loaded.splitMapViewports[1],
    EXPECTED_SPLIT_VIEWPORT,
    'should load the saved pane camera'
  );

  t.end();
});

test('#mapStateSchema -> v1 -> load Dual-view panes saved with null maxBounds', t => {
  const initialState = cloneDeep(InitialState);
  const savedConfig = SchemaManager.getConfigToSave(initialState);
  savedConfig.config.mapState = {
    ...savedConfig.config.mapState,
    isSplit: true,
    isViewportSynced: false,
    mapSplitMode: MapSplitMode.DUAL_MAP,
    splitMapViewports: [
      // A map saved before the fix: JSON turned deck.gl's infinite bounds into nulls.
      {...JSON.parse(JSON.stringify(DECK_CONTROLLER_VIEW_STATE)), dragRotate: false},
      {...EXPECTED_SPLIT_VIEWPORT, longitude: 10, maxBounds: [-20, -10, 30, 40]}
    ]
  };

  const {splitMapViewports} = SchemaManager.parseSavedConfig(savedConfig).mapState;

  t.deepEqual(
    splitMapViewports[0],
    EXPECTED_SPLIT_VIEWPORT,
    'should drop controller props and null maxBounds'
  );
  t.deepEqual(
    splitMapViewports[1],
    {...EXPECTED_SPLIT_VIEWPORT, longitude: 10, maxBounds: [-20, -10, 30, 40]},
    'should keep valid kepler maxBounds'
  );

  t.end();
});
