// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {createRef, StrictMode, useContext, useState} from 'react';
import {act, cleanup, createEvent, fireEvent, render, screen} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {IntlProvider} from 'react-intl';
import {
  Deck,
  FlyToInterpolator,
  LayerManager,
  LinearInterpolator,
  MapView,
  WebMercatorViewport
} from '@deck.gl/core';
// @ts-expect-error The repository's deck.gl type augmentation omits these exports.
import {_GlobeViewport as GlobeViewport, MapController, OrthographicView} from '@deck.gl/core';
import {GeoJsonLayer, PathLayer, ScatterplotLayer, SolidPolygonLayer} from '@deck.gl/layers';
import {ScenegraphLayer} from '@deck.gl/mesh-layers';
import {_Tileset2D as Tileset2D} from '@deck.gl/geo-layers';
import {EditableGeoJsonLayer, ViewMode} from '@deck.gl-community/editable-layers';
import {Timeline} from '@luma.gl/engine';
import {
  AGGREGATION_TYPES,
  AnnotationKind,
  EDITOR_MODES,
  GLOBE_MIN_ZOOM,
  GLOBE_MAX_ZOOM,
  LEGEND_FADE_FACTOR,
  MapViewMode,
  NO_MAP_ID
} from '@kepler.gl/constants';
import {KeplerGlobeView} from '@kepler.gl/deckgl-layers';
import {createEffect} from '@kepler.gl/effects';
import {
  BitmapOverlayLayer,
  EditorLayerUtils,
  getEditorLayer,
  KeplerGlLayers,
  TILE3D_LOAD_ERROR_MESSAGE,
  type Layer
} from '@kepler.gl/layers';
import {processCsvData} from '@kepler.gl/processors';
import {KeplerTable} from '@kepler.gl/table';
import EditorFactory from './editor/editor';
import MapContainerFactory from './map-container';
import {TiltInterpolator, ViewModeTransition} from './map/view-mode-transition';
import LayerHoverInfoFactory from './map/layer-hover-info';
import {getFlatExportLayers} from './modals/hubble-utils';
import {mockKeplerProps, StateWFiles} from 'test/helpers/mock-state';
import {mapFieldsSelector, modalContainerSelector, plotContainerSelector} from './kepler-gl';
import PlotContainerFactory from './plot-container';
import {sampleAnnotationTerrain} from './annotations/annotation-terrain';
import {isPointVisibleOnGlobe} from './annotations/annotation-utils';
import {MAX_RULER_DRAFT_POINTS, releaseRulerDraft} from './annotations/annotation-ruler-draft';
import {DEFAULT_RULER_SMOOTHING} from '@kepler.gl/utils';
import {
  computeDeckLayers,
  getZoomOpacityAnnotationTargetId,
  INITIAL_MAP_STATE,
  INITIAL_MAP_STYLE,
  INITIAL_UI_STATE,
  INITIAL_VIS_STATE,
  layerClickUpdater,
  mapStateUpdaters,
  uiStateUpdaters,
  visStateUpdaters,
  wmsFeatureInfoUpdater
} from '@kepler.gl/reducers';
import {addAnnotation, setMapViewMode, updateMap} from '@kepler.gl/actions';
import {MapViewStateContext, MapViewStateContextProvider} from './map-view-state-context';
import type {CameraTour} from '@kepler.gl/types';
import {theme} from '@kepler.gl/styles';
import {messages} from '@kepler.gl/localization';
import {
  createDataContainer,
  getApplicationConfig,
  initApplicationConfig,
  DEFAULT_ANNOTATION_ELEVATION,
  normalizeAnnotationElevation
} from '@kepler.gl/utils';

jest.mock('styled-components', () => ({
  __esModule: true,
  ...jest.requireActual('styled-components'),
  withTheme: Component => Component
}));

jest.mock('@kepler.gl/utils', () => ({
  ...jest.requireActual('@kepler.gl/utils'),
  hasMobileWidth: jest.fn(() => false),
  patchDeckRendererForPostProcessing: jest.fn()
}));

jest.mock('./loading-indicator', () => ({
  ...jest.requireActual('./loading-indicator'),
  __esModule: true,
  default: () => null
}));

const Empty = () => null;
const MapContainer = MapContainerFactory(
  Empty as any,
  Empty as any,
  Empty as any,
  Empty as any
) as any;

// The response handler only needs selection state. Keep this test independent
// of a WebGL canvas and network-backed basemaps.
beforeEach(() => {
  jest.spyOn(MapContainer.prototype, '_renderMap').mockReturnValue(null);
});
afterEach(() => jest.restoreAllMocks());

test('forwards a custom globe basemap from Kepler to both map and export renderers', () => {
  const customGlobeBasemap = {getLayers: () => []};
  const props = {...mockKeplerProps, customGlobeBasemap};
  expect(mapFieldsSelector(props, 0).customGlobeBasemap).toBe(customGlobeBasemap);
  expect(mapFieldsSelector(props, 1).customGlobeBasemap).toBe(customGlobeBasemap);
  expect(plotContainerSelector(props).mapFields.customGlobeBasemap).toBe(customGlobeBasemap);
  expect(modalContainerSelector(props, null).customGlobeBasemap).toBe(customGlobeBasemap);
});

describe('globe view transitions', () => {
  const originalConfig = {...getApplicationConfig()};
  const originalMatchMedia = window.matchMedia;
  const originalWebGL = window.WebGL2RenderingContext;
  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(window, 'WebGL2RenderingContext', {configurable: true, value: Object});
  });
  afterEach(() => {
    initApplicationConfig(originalConfig);
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, 'WebGL2RenderingContext', {
      configurable: true,
      value: originalWebGL
    });
    jest.useRealTimers();
  });

  function setup(
    extra = {},
    {flatBearing = 0, flatZoom = 2, startOnGlobe = false, renderContent = false} = {}
  ) {
    (MapContainer.prototype._renderMap as jest.Mock).mockRestore();
    const renderDeck = MapContainer.prototype._renderDeckOverlay;
    let props: any;
    jest
      .spyOn(MapContainer.prototype, '_renderDeckOverlay')
      .mockImplementation(function (this: any, ...args) {
        const overlay = renderDeck.apply(this, args);
        if (!overlay) return null;
        props = (React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>)
          .props;
        return renderContent ? <div /> : null;
      });
    const ref = createRef<any>();
    const points = new ScatterplotLayer({id: 'landmark', data: [[-177, 32]], getPosition: d => d});
    const pane = (globe: boolean, pitch = 0) => {
      const flatState = {
        ...INITIAL_MAP_STATE,
        width: 640,
        height: 480,
        longitude: 179,
        latitude: 32,
        zoom: flatZoom,
        pitch,
        bearing: pitch ? 24 : flatBearing
      };
      const mapState = globe
        ? mapStateUpdaters.setMapViewModeUpdater(flatState, setMapViewMode(MapViewMode.MODE_GLOBE))
        : flatState;
      return (
        <MapViewStateContextProvider mapState={mapState}>
          <MapContainer
            ref={ref}
            mapState={mapState}
            mapStyle={INITIAL_MAP_STYLE}
            mapControls={INITIAL_UI_STATE.mapControls}
            mapStateActions={{}}
            visStateActions={{}}
            uiStateActions={{}}
            visState={INITIAL_VIS_STATE}
            generateDeckGLLayers={() => [points]}
            {...extra}
          />
        </MapViewStateContextProvider>
      );
    };
    let current = pane(startOnGlobe);
    const view = render(current, {
      wrapper: ({children}) => (
        <ThemeProvider theme={theme}>
          <IntlProvider locale="en" messages={messages.en}>
            {children}
          </IntlProvider>
        </ThemeProvider>
      )
    });
    const deck = {isInitialized: true, getViewports: () => [{}], redraw: jest.fn()};
    ref.current._deck = deck;
    return {
      deck,
      container: view.container,
      switchTo: (g, p = 0) => {
        current = pane(g, p);
        view.rerender(current);
      },
      setProps: overrides => {
        current = React.cloneElement(
          current,
          {},
          React.cloneElement(current.props.children, overrides)
        );
        view.rerender(current);
      },
      unmount: view.unmount,
      current: () => current.props.children.props,
      props: () => props,
      projection: () => ref.current.state.globeTransition
    };
  }

  test('renders a custom globe basemap below data layers and credits only its provider', () => {
    const custom = new ScatterplotLayer({id: 'host-basemap'});
    const bottom = new ScatterplotLayer({id: 'host-bottom-overlay'});
    const top = new ScatterplotLayer({id: 'host-top-overlay'});
    const getLayers = jest.fn(() => [custom]);
    const customGlobeBasemap = {
      getLayers,
      attributions: [{label: 'Host provider', href: 'https://example.com/credits'}]
    };
    const map = setup(
      {
        customGlobeBasemap,
        deckGlProps: {layers: [bottom], topLayers: [top]},
        generateDeckGLLayers: undefined,
        index: 0,
        primary: true,
        theme
      },
      {renderContent: true}
    );
    expect(getLayers).not.toHaveBeenCalled();
    map.switchTo(true);
    expect(map.projection()).toBeNull();
    expect(getLayers).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mapIndex: 0,
        isExport: false,
        mapState: expect.objectContaining({latitude: 32, longitude: 179}),
        mapStyle: INITIAL_MAP_STYLE
      })
    );
    const layers = map.props().layers;
    const ids = layers.map(layer => layer.id);
    expect(ids).toContain('globe-depth-disk-layer');
    expect(ids).toContain('globe-background');
    expect(ids).toContain('atmosphere');
    expect(
      ids.some(id => id.startsWith('globe-basemap-') || id.startsWith('globe-satellite-'))
    ).toBe(false);
    expect(layers).toContain(custom);
    expect(layers).toContain(bottom);
    expect(layers).toContain(top);
    expect(ids.indexOf(custom.id)).toBeLessThan(ids.indexOf(bottom.id));
    expect(ids.indexOf(bottom.id)).toBeLessThan(ids.indexOf(top.id));
    expect(ids.indexOf(top.id)).toBeLessThan(ids.indexOf('atmosphere'));
    expect(screen.getByRole('link', {name: 'Host provider'})).toHaveAttribute(
      'href',
      'https://example.com/credits'
    );
    expect(screen.queryByRole('link', {name: '© CARTO'})).not.toBeInTheDocument();
    expect(screen.queryByRole('link', {name: /logo/i})).not.toBeInTheDocument();

    getLayers.mockClear();
    map.switchTo(false);
    expect(getLayers).not.toHaveBeenCalled();
    expect(map.props().layers).toContain(bottom);
    expect(map.props().layers).toContain(top);
    expect(map.props().layers).not.toContain(custom);
    expect(screen.queryByRole('link', {name: 'Host provider'})).not.toBeInTheDocument();
  });

  test('only builds the custom basemap on the main Deck while the basemap is enabled', () => {
    const mapState = {
      ...INITIAL_MAP_STATE,
      width: 640,
      height: 480,
      globe: {...INITIAL_MAP_STATE.globe!, enabled: true}
    };
    const custom = new ScatterplotLayer({id: 'host-basemap'});
    const getLayers = jest.fn(() => [custom]);
    const map = new MapContainer({
      mapState,
      mapStyle: INITIAL_MAP_STYLE,
      visState: INITIAL_VIS_STATE,
      mapControls: INITIAL_UI_STATE.mapControls,
      visStateActions: {},
      generateDeckGLLayers: () => [],
      customGlobeBasemap: {getLayers}
    });
    const layers = (primaryMap: boolean) => {
      const overlay = map._renderDeckOverlay([], {primaryMap, isInteractive: primaryMap});
      return (React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>).props
        .layers;
    };
    expect(layers(false).map(layer => layer.id)).toEqual(['globe-depth-disk-layer']);
    expect(getLayers).not.toHaveBeenCalled();
    expect(layers(true)).toContain(custom);
    expect(getLayers).toHaveBeenCalledTimes(1);

    getLayers.mockClear();
    map.props = {
      ...map.props,
      mapState: {
        ...mapState,
        globe: {...mapState.globe, config: {...mapState.globe.config, basemap: false}}
      }
    };
    const hidden = layers(true);
    expect(hidden).not.toContain(custom);
    expect(hidden.some(layer => layer.id === 'globe-background')).toBe(true);
    expect(getLayers).not.toHaveBeenCalled();
  });

  test.each([undefined, null, []])(
    'keeps the stock tiles hidden when a custom globe basemap returns %p',
    layers => {
      const map = setup({customGlobeBasemap: {getLayers: () => layers}}, {startOnGlobe: true});
      const ids = map.props().layers.map(layer => layer.id);
      expect(ids).toContain('globe-background');
      expect(
        ids.some(id => id.startsWith('globe-basemap-') || id.startsWith('globe-satellite-'))
      ).toBe(false);
    }
  );

  test('omits custom basemaps in transparent exports and restores them in opaque exports', () => {
    const custom = new ScatterplotLayer({id: 'host-basemap'});
    const getLayers = jest.fn(() => [custom]);
    const map = setup(
      {customGlobeBasemap: {getLayers}, isExport: true, transparentBackground: true, index: 1},
      {startOnGlobe: true}
    );
    expect(getLayers).not.toHaveBeenCalled();
    expect(map.props().layers.map(layer => layer.id)).toContain('globe-depth-disk-layer');
    expect(map.props().layers).not.toContain(custom);
    expect(map.props().layers.some(layer => layer.id === 'atmosphere')).toBe(false);
    map.setProps({transparentBackground: false});
    expect(getLayers).toHaveBeenLastCalledWith(
      expect.objectContaining({mapIndex: 1, isExport: true})
    );
    expect(map.props().layers).toContain(custom);
    expect(map.props().layers.some(layer => layer.id === 'atmosphere')).toBe(true);
  });

  test.each([
    ['stock', undefined, '© CARTO | © OpenStreetMap'],
    [
      'custom',
      {getLayers: () => [], attributions: [{label: 'Host provider', href: 'https://example.com'}]},
      'Host provider'
    ]
  ])('adds %s basemap credits to opaque image exports only', (_name, customGlobeBasemap, text) => {
    const map = setup(
      {customGlobeBasemap, isExport: true, primary: true, theme},
      {startOnGlobe: true, renderContent: true}
    );
    const credits = () => map.container.querySelector('.export-attribution');
    expect(credits()).toHaveTextContent(text);

    map.setProps({transparentBackground: true});
    expect(credits()).toBeNull();
    // Split exports mark one pane as primary, so the image is credited once.
    map.setProps({transparentBackground: false, primary: false});
    expect(credits()).toBeNull();
    map.setProps({primary: true, isExport: false});
    expect(credits()).toBeNull();
    map.setProps({isExport: true});
    expect(credits()).toHaveTextContent(text);

    map.switchTo(false);
    expect(credits()).toBeNull();
  });

  test.each([
    ['its own token', 'style-token', '', 'style-token'],
    ['its own token before the app token', 'style-token', 'app-token', 'style-token'],
    ['the app token', undefined, 'app-token', 'app-token'],
    ['no token', undefined, '', undefined]
  ])(
    'draws and credits the globe for a Mapbox style with %s',
    (_name, accessToken, mapboxApiAccessToken, usedToken) => {
      const mapStyle = {
        ...INITIAL_MAP_STYLE,
        styleType: 'host',
        mapStyles: {host: {id: 'host', url: 'mapbox://styles/host/style', accessToken}}
      };
      const map = setup(
        {mapStyle, mapboxApiAccessToken, isExport: true, primary: true, theme},
        {startOnGlobe: true, renderContent: true}
      );
      const provider = usedToken ? 'mapbox' : 'carto';
      const tiles = map
        .props()
        .layers.find(layer => layer.id.startsWith(`globe-basemap-mvt-layer-${provider}`));
      const url = String(tiles.props.data);
      if (usedToken) expect(url).toContain(`access_token=${usedToken}`);
      else expect(url).not.toContain('access_token');
      expect(map.container.querySelector('.export-attribution')).toHaveTextContent(
        usedToken ? '© Mapbox | © OpenStreetMap' : '© CARTO | © OpenStreetMap'
      );
    }
  );

  test('adds no credits to image exports when the globe basemap is off', () => {
    const map = setup(
      {isExport: true, primary: true, theme},
      {startOnGlobe: true, renderContent: true}
    );
    const {mapState} = map.current();
    const globe = {...mapState.globe, config: {...mapState.globe.config, basemap: false}};
    map.setProps({mapState: {...mapState, globe}});
    expect(map.container.querySelector('.export-attribution')).toBeNull();
  });

  test('adds effects once deck.gl has viewports, without waiting for another map update', () => {
    const effects = [createEffect({type: 'ink', id: 'ink'})];
    const map = setup({
      isExport: true,
      visState: {...INITIAL_VIS_STATE, effects, effectOrder: ['ink']}
    });
    act(() => map.props().onAfterRender());
    expect(map.props().effects).toEqual([]);

    Object.assign(map.deck, {viewManager: {_viewports: [{}]}});
    act(() => map.props().onAfterRender());
    expect(map.props().effects).toEqual([effects[0].deckEffect]);
  });

  test('moves the actual basemap and point with the same projection and reverses continuously into a pitched map', () => {
    expect(getApplicationConfig().enableViewTransitions).toBe(true);
    const map = setup();
    map.switchTo(true);
    const layers = map.props().layers;
    const points = layers.find(l => l.id === 'landmark');
    const tile = layers.find(l => l.id.startsWith('globe-basemap-mvt'));
    const mix = points.props.extensions[0].opts.mix;
    expect(tile.props.extensions[0].opts.mix).toBe(mix);
    expect(points.props.data).toEqual([[-177, 32]]);
    expect(map.props().controller).toBe(false);
    // deck.gl evaluates a render callback without replacing the flat camera
    // and opacity on the native map. Its JSX shorthand overrides both.
    const nativeMap = map.props().children();
    expect(nativeMap.props.viewState).toBe(mix.flat);
    expect(nativeMap.props.style.opacity).toContain('--kepler-flat-opacity');
    act(() => jest.advanceTimersByTime(430));
    const halfway = mix.fraction;
    expect(halfway).toBeGreaterThan(0.4);
    expect(halfway).toBeLessThan(0.6);
    expect(map.deck.redraw).toHaveBeenCalled();
    map.switchTo(false, 50);
    expect(map.projection().fraction).toBe(halfway);
    expect(map.projection().flat.pitch).toBe(0);
    expect(map.projection().flat.bearing).toBe(0);
    act(() => jest.advanceTimersByTime(180));
    expect(map.projection().flat.pitch).toBeGreaterThan(0);
    expect(map.projection().flat.pitch).toBeLessThan(50);
    expect(map.projection().flatTarget.bearing).toBe(24);
    act(() => jest.advanceTimersByTime(500));
    expect(map.projection()).toBeNull();
    expect(map.props().views).toBeInstanceOf(MapView);
    expect(map.props().layers.find(l => l.id === 'landmark').props.extensions).toHaveLength(0);
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(1000));
    expect(map.projection()).toBeNull();
    expect(map.props().layers.some(l => l.id === 'globe-background')).toBe(true);
    expect(map.props().layers.find(l => l.id === 'landmark').props.extensions).toHaveLength(0);
  });

  test.each([
    [0, false],
    [50, false],
    [0, true]
  ] as const)('projects a world bitmap at pitch %s with map repeat %s', (pitch, repeat) => {
    initApplicationConfig({enableMapRepeat: repeat});
    const bounds = [-180, -85.05112878, 180, 85.05112878];
    const source = new Image();
    source.src = 'black-marble.jpg';
    const image = new BitmapOverlayLayer({id: 'black-marble', dataId: 'earth_at_night'});
    image.updateLayerVisConfig({
      boundsWest: bounds[0],
      boundsSouth: bounds[1],
      boundsEast: bounds[2],
      boundsNorth: bounds[3]
    });
    const map = setup({
      visState: {
        ...StateWFiles.visState,
        layers: [image],
        layerData: [{imageUrl: source, bounds}],
        layerOrder: [image.id]
      },
      generateDeckGLLayers: computeDeckLayers
    });
    map.switchTo(false, pitch);
    const bitmap = () =>
      map
        .props()
        .layers.flat(Infinity)
        .find(l => l.id === image.id);
    expect(bitmap().props.image).toBe(source);
    for (const globe of [true, false]) {
      map.switchTo(globe, pitch);
      act(() => jest.advanceTimersByTime(430));
      const mix = map.projection();
      expect(mix.fraction).toBeGreaterThan(0);
      expect(mix.fraction).toBeLessThan(1);
      expect(bitmap().props.extensions.some(extension => extension.opts.mix === mix)).toBe(true);
      expect(bitmap().props.bounds).toEqual(bounds);
      act(() => jest.advanceTimersByTime(1200));
      expect(map.projection()).toBeNull();
      expect(bitmap().props.image).toBe(source);
    }
  });

  test('a loaded glTF uses one projection program on the native and moving surfaces', () => {
    const model = new ScenegraphLayer({id: 'model', data: [[179, 32]], getPosition: d => d});
    const map = setup({generateDeckGLLayers: () => [model]});
    const viewport = new GlobeViewport({longitude: 179, latitude: 32, zoom: 2});
    const draw = () => {
      const layer = map.props().layers.find(l => l.id === model.id);
      const [extension] = layer.props.extensions;
      const setShaderModuleProps = jest.fn();
      const context = {viewport, device: {type: 'webgl'}};
      const renderer = Object.assign(Object.create(layer), {context, setShaderModuleProps});
      const program = extension.getShaders.call(renderer, extension);
      extension.draw.call(renderer, {}, extension);
      return {program, uniforms: setShaderModuleProps.mock.lastCall[0].projectionMix};
    };
    const native = draw();
    expect(native.program.defines.KEPLER_RIGID_MODEL).toBe(1);
    expect(native.uniforms.activeMix).toBe(0);
    for (const globe of [true, false]) {
      map.switchTo(globe, 50);
      act(() => jest.advanceTimersByTime(500));
      const bent = draw();
      expect(bent.program).toEqual(native.program);
      expect(bent.uniforms.activeMix).toBe(1);
      expect(bent.uniforms.curvature).toBeGreaterThan(0);
      expect(bent.uniforms.curvature).toBeLessThan(1);
      act(() => jest.advanceTimersByTime(1200));
      expect(draw()).toEqual(native);
    }
  });

  test('animates mixed data layers and custom overlays in both directions', () => {
    const bottom = new PathLayer({id: 'custom-path', data: []});
    const top = new ScatterplotLayer({id: 'custom-point', data: []});
    const {visState} = StateWFiles;
    const geojson = visState.layers.find(layer => layer.type === 'geojson');
    const map = setup({
      visState,
      generateDeckGLLayers: computeDeckLayers,
      deckGlProps: {layers: [bottom], topLayers: () => [top]}
    });
    const ids = [bottom.id, geojson.id, top.id];
    for (const globe of [true, false]) {
      map.switchTo(globe);
      act(() => jest.advanceTimersByTime(430));
      const mix = map.projection();
      expect(mix.fraction).toBeGreaterThan(0);
      expect(mix.fraction).toBeLessThan(1);
      const overlays = map
        .props()
        .layers.flat(Infinity)
        .filter(layer => ids.includes(layer.id));
      expect(overlays.map(layer => layer.id)).toEqual(ids);
      for (const layer of overlays) {
        expect(layer.props.extensions.some(extension => extension.opts?.mix === mix)).toBe(true);
      }
      act(() => jest.advanceTimersByTime(1200));
      expect(map.projection()).toBeNull();
    }
  });

  test.each([1.25, GLOBE_MAX_ZOOM + 1])(
    'keeps the painted flat map at zoom %s while the globe tiles load',
    flatZoom => {
      const map = setup({}, {flatZoom});
      const globeZoom = Math.max(GLOBE_MIN_ZOOM, Math.min(GLOBE_MAX_ZOOM, flatZoom));
      const source = map.props().children.props;
      Object.assign(map.deck, {
        layerManager: {
          getLayers: () => [
            {id: 'globe-basemap-mvt-layer-carto', props: {TilesetClass: Object}, isLoaded: false}
          ]
        }
      });
      map.switchTo(true);
      act(() => jest.advanceTimersByTime(240));
      const flat = map.props().children().props;
      expect(map.projection().fraction).toBe(0);
      expect(flat.viewState.zoom).toBe(flatZoom);
      expect([flat.minZoom, flat.maxZoom]).toEqual([source.minZoom, source.maxZoom]);
      expect(map.props().viewState.zoom).toBe(globeZoom);
    }
  );

  test('starts the atmosphere fade after the globe settles and restores interaction immediately', () => {
    const map = setup();
    const atmosphere = () => map.props().layers.filter(l => l.id.startsWith('atmosphere'));
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(825));
    const hidden = atmosphere();
    expect(hidden.map(l => l.id).sort()).toEqual([
      'atmosphere',
      'atmosphere-huge-halo',
      'atmosphere-sky'
    ]);
    for (const layer of hidden) {
      expect(layer.props.visible).toBe(false);
      expect(layer.props.opacity).toBe(0);
    }
    act(() => jest.advanceTimersByTime(75));
    expect(map.projection()).toBeNull();
    expect(map.props().controller).toBeTruthy();
    const shown = atmosphere();
    expect(shown.map(l => l.id)).toEqual(hidden.map(l => l.id));
    for (const layer of shown) {
      expect(layer.props.visible).toBe(true);
      expect(layer.props.opacity).toBe(1);
      expect(layer.props.transitions.opacity).toBeGreaterThan(0);
      expect(layer.props.transitions.opacity).toBeLessThan(250);
    }
  });

  test('fades the atmosphere on the stationary globe before flattening', () => {
    const map = setup();
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(1000));
    let interpolating = true;
    const atmosphere = () => map.props().layers.filter(l => l.id.startsWith('atmosphere'));
    Object.assign(map.deck, {
      layerManager: {
        getLayers: () =>
          atmosphere().map(l => ({
            props: l.props,
            hasUniformTransition: () => interpolating
          }))
      }
    });

    map.switchTo(false);
    for (const layer of atmosphere()) {
      expect(layer.props.visible).toBe(true);
      expect(layer.props.opacity).toBe(0);
      expect(layer.props.transitions.opacity).toBeGreaterThan(0);
      expect(layer.props.transitions.opacity).toBeLessThan(250);
    }
    act(() => jest.advanceTimersByTime(180));
    expect(map.projection().fraction).toBe(1);
    expect(map.props().layers.find(l => l.id === 'landmark').props.extensions).toHaveLength(0);
    expect(map.props().layers.some(l => l.id === 'globe-background')).toBe(true);
    interpolating = false;
    act(() => jest.advanceTimersByTime(64));
    expect(map.projection().fraction).toBeLessThan(1);
    expect(atmosphere().every(l => !l.props.visible)).toBe(true);
    act(() => jest.advanceTimersByTime(900));
    expect(map.props().views).toBeInstanceOf(MapView);
  });

  test('reverses a departing halo while the surface is still a native globe', () => {
    const map = setup();
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(1000));
    Object.assign(map.deck, {
      layerManager: {
        getLayers: () => [{props: {zoomFade: 1}, hasUniformTransition: () => true}]
      }
    });
    map.switchTo(false);
    act(() => jest.advanceTimersByTime(80));
    map.switchTo(true);
    expect(map.projection()).toBeNull();
    const halo = map.props().layers.find(l => l.id === 'atmosphere-sky');
    expect(halo.props.visible).toBe(true);
    expect(halo.props.opacity).toBe(1);
    expect(halo.props.transitions.opacity).toBeGreaterThan(0);
    expect(map.props().controller).toBeTruthy();
    act(() => jest.advanceTimersByTime(1000));
    expect(map.projection()).toBeNull();
  });

  test('starts flattening immediately when zoom has hidden the atmosphere', () => {
    const map = setup();
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(1000));
    Object.assign(map.deck, {
      layerManager: {
        getLayers: () => [{props: {zoomFade: 0}, hasUniformTransition: () => true}]
      }
    });
    map.switchTo(false);
    act(() => jest.advanceTimersByTime(32));
    expect(map.projection().fraction).toBeLessThan(1);
  });

  test('keeps the visible native basemap under the same deck view through the flat handoff', () => {
    const map = setup();
    const flatViewId = map.props().views.id;
    map.switchTo(true);
    expect(map.props().views.id).toBe(flatViewId);
    act(() => jest.advanceTimersByTime(1000));

    map.switchTo(false);
    act(() => jest.advanceTimersByTime(800));
    expect(map.projection().nativeOpacity).toBe(1);
    // Deck keys the React subtree containing the native map by its view ID.
    const visibleViewId = map.props().views.id;
    const visibleBasemap = map.props().children();
    act(() => jest.advanceTimersByTime(100));
    expect(map.projection()).toBeNull();
    expect(map.props().views.id).toBe(visibleViewId);
    expect(map.props().children.key).toBe(visibleBasemap.key);
    expect(map.props().children.type).toBe(visibleBasemap.type);
  });

  test('hands off basemaps on a stationary plane in both directions', () => {
    const map = setup();
    for (const entering of [true, false]) {
      map.switchTo(entering, entering ? 0 : 50);
      const mix = map.projection();
      const globe = new GlobeViewport(mix.globeCamera);
      // Sample the complete transition, including the frames where the old
      // screen mask showed a second, flat map behind the globe.
      const handoff: number[] = [];
      const bending: number[] = [];
      for (let elapsed = 0; elapsed <= 850; elapsed += 10) {
        mix.advance(elapsed);
        const {curvature} = mix.cameraUniforms(globe);
        if (mix.nativeOpacity > 0 && mix.nativeOpacity < 1) handoff.push(curvature);
        if (curvature > 0) bending.push(mix.nativeOpacity);
      }
      expect(handoff.length).toBeGreaterThan(1);
      expect(handoff.every(k => k === 0)).toBe(true);
      expect(bending.length).toBeGreaterThan(1);
      expect(bending.every(opacity => opacity === 0)).toBe(true);
      act(() => jest.advanceTimersByTime(1000));
    }
  });

  test('maintains the ocean color over the ground and polar cap throughout both handoffs', () => {
    const map = setup();
    for (const entering of [true, false]) {
      map.switchTo(entering);
      act(() => jest.advanceTimersByTime(16));
      const mix = map.projection();
      const viewport = new GlobeViewport(mix.globeCamera);
      const layers = map.props().layers;
      const ground = layers.find(l => l.id === 'globe-background-0');
      const water = layers.find(l => l.id.startsWith('globe-basemap-mvt'));
      const cap = layers.find(l => l.id === 'globe-background-north-pole-0');
      const opacity = layer => {
        const extension = layer.props.extensions[0];
        const setShaderModuleProps = jest.fn();
        extension.draw.call(
          {props: layer.props, context: {viewport}, setShaderModuleProps},
          {},
          extension
        );
        return setShaderModuleProps.mock.lastCall[0].projectionMix.basemapOpacity;
      };
      let partialWaterFrames = 0;
      for (let ms = 0; ms <= 850; ms += 5) {
        mix.advance(ms);
        const waterAlpha = opacity(water);
        expect(opacity(cap)).toBe(waterAlpha);
        if (waterAlpha > 0 && waterAlpha < 1) partialWaterFrames++;
        // Composite a dark ocean (80) over pale ground (220) and black sky.
        // When both basemaps agree on ocean color it must stay constant.
        const groundAlpha = opacity(ground);
        const underneath = 220 * groundAlpha + 80 * mix.nativeOpacity * (1 - groundAlpha);
        expect(80 * waterAlpha + underneath * (1 - waterAlpha)).toBeCloseTo(80, 8);
      }
      expect(partialWaterFrames).toBeGreaterThan(1);
      act(() => jest.advanceTimersByTime(1000));
    }
  });

  test('keeps the map visible through a half turn from a south-up flat camera', () => {
    const map = setup({}, {flatBearing: 180});
    map.switchTo(true);
    const mix = map.projection();
    const globe = new GlobeViewport(mix.globeCamera);
    // Measure the projected area of a small tangent patch at the map center.
    // A linear blend of opposite camera orientations collapses it mid-turn.
    const areaAt = (elapsed: number) => {
      mix.advance(elapsed);
      const {surfaceMatrix} = mix.cameraUniforms(globe);
      const [x, y] = surfaceMatrix.transformAsPoint([0, 0, 0]);
      const [ex, ey] = surfaceMatrix.transformAsPoint([1, 0, 0]);
      const [nx, ny] = surfaceMatrix.transformAsPoint([0, 1, 0]);
      return (ex - x) * (ny - y) - (ey - y) * (nx - x);
    };
    const endpointArea = Math.min(areaAt(0), areaAt(850));
    expect(endpointArea).toBeGreaterThan(0);
    for (let elapsed = 0; elapsed <= 850; elapsed += 25) {
      expect(areaAt(elapsed)).toBeGreaterThan(endpointArea * 0.95);
    }
  });

  test('the geometric horizon moves in from outside the pane and reaches the native globe limb', () => {
    const map = setup();
    map.switchTo(true);
    const mix = map.projection();
    const globe = new GlobeViewport(mix.globeCamera);
    const limbX = (elapsed: number) => {
      mix.advance(elapsed);
      const {surfaceMatrix, eye, curvature} = mix.cameraUniforms(globe);
      // For this north-up camera the eye is directly above the tangent point.
      const radius = 256 / curvature;
      const cosine = radius / (radius + eye[2]);
      const point = [radius * Math.sqrt(1 - cosine ** 2), 0, radius * (cosine - 1)];
      const [x] = surfaceMatrix.transformAsPoint(point);
      return ((1 + x) * globe.width) / 2;
    };
    const early = limbX(235),
      middle = limbX(500),
      end = limbX(850);
    expect(early).toBeGreaterThan(globe.width);
    expect(middle).toBeGreaterThan(end + 20);
    expect(middle).toBeLessThan(early);
    // The native sphere's angular radius is asin(radius / distance to eye).
    const distance = Math.hypot(...globe.cameraPosition);
    const nativeRadius =
      (globe.height * globe.projectionMatrix[5] * 256) / (2 * Math.sqrt(distance ** 2 - 256 ** 2));
    expect(end).toBeCloseTo(globe.width / 2 + nativeRadius, 5);
  });

  test('uses both cameras for tile coverage and keeps complete date-line tiles adjacent in Mercator', () => {
    const map = setup();
    map.switchTo(true);
    const {flat, globeCamera} = map.projection();
    const globe = new GlobeViewport(globeCamera);
    const tiles = map.props().layers.find(l => l.id.startsWith('globe-basemap-mvt'));
    const tileset = new tiles.props.TilesetClass({tileSize: 512});
    const options = {viewport: flat, zRange: null, minZoom: 2, maxZoom: 2};
    const globeOnly = tileset.getTileIndices({...options, viewport: globe});
    const flatOnly = tileset.getTileIndices(options);
    tileset.update(globe);
    const combined = tileset.getTileIndices(options);
    expect(combined).toEqual(expect.arrayContaining([...globeOnly, ...flatOnly]));
    expect(new Set(combined.map(t => tileset.getTileId(t))).size).toBe(combined.length);
    const uniforms = jest.fn();
    const ext = tiles.props.extensions[0];
    const reference = (west, east) => {
      ext.draw.call(
        {
          props: {tile: {bbox: {west, east}}},
          context: {viewport: globe},
          setShaderModuleProps: uniforms
        },
        {},
        ext
      );
      return uniforms.mock.lastCall[0].projectionMix.referenceX;
    };
    expect(reference(-180, -90) - reference(90, 180)).toBe(128);
    tileset.finalize();
  });

  test('only draws globe boundary detail from the settled globe tiles as the surface bends', () => {
    const map = setup();
    for (const entering of [true, false]) {
      map.switchTo(entering);
      act(() => jest.advanceTimersByTime(16));
      const mix = map.projection();
      const globe = new GlobeViewport(mix.globeCamera);
      const vector = map.props().layers.find(l => l.id.startsWith('globe-basemap-mvt'));
      const extension = vector.props.extensions[0];
      const tileset = new vector.props.TilesetClass({
        tileSize: 512,
        minZoom: 0,
        zoomOffset: -3,
        extent: [-180, -85, 180, 85],
        getTileData: () => []
      });
      tileset.update(globe);
      // The native globe needs just the root tile here. The bend also uses
      // hemisphere tiles to carry the surface across the date line.
      const native = tileset.selectedTiles.find(tile => tile.index.z === 0);
      const coverage = tileset.selectedTiles.find(tile => tile.index.z === 1);
      expect(native).toBeDefined();
      expect(coverage).toBeDefined();
      const opacity = (layer, tile) => {
        const uniforms = jest.fn();
        Object.assign(layer, {
          parent: {props: {tile}},
          context: {viewport: globe},
          setShaderModuleProps: uniforms
        });
        extension.draw.call(layer, {}, extension);
        return uniforms.mock.lastCall[0].projectionMix.tileOpacity;
      };
      const stroke = new PathLayer({id: 'boundaries', data: []});
      const fill = new SolidPolygonLayer({id: 'water', data: []});
      const values = [0, 425, 850].map(elapsed => {
        mix.advance(elapsed);
        expect(opacity(stroke, coverage)).toBe(0);
        expect(opacity(fill, coverage)).toBe(1);
        expect(opacity(fill, native)).toBe(0);
        return opacity(stroke, native);
      });
      expect(values[0]).toBe(entering ? 0 : 1);
      expect(values[1]).toBeGreaterThan(0);
      expect(values[1]).toBeLessThan(1);
      expect(values[2]).toBe(entering ? 1 : 0);
      tileset.finalize();
      act(() => jest.advanceTimersByTime(1000));
    }
  });

  test.each([
    {mode: 'Globe', globe: true, pitch: 0},
    {mode: 'Top', globe: false, pitch: 0},
    {mode: '3D', globe: false, pitch: 50}
  ])(
    'uses the selected $mode projection on the first render with transitions disabled',
    ({globe, pitch}) => {
      initApplicationConfig({enableViewTransitions: false});
      const onDeckRender = jest.fn(props => props);
      const model = new ScenegraphLayer({id: 'model'});
      const generateDeckGLLayers = jest.fn((_props: {mapState: typeof INITIAL_MAP_STATE}) => [
        model
      ]);
      const map = setup(
        {deckRenderCallbacks: {onDeckRender}, generateDeckGLLayers},
        {startOnGlobe: !globe}
      );
      onDeckRender.mockClear();
      generateDeckGLLayers.mockClear();

      map.switchTo(globe, pitch);

      const firstFrame = onDeckRender.mock.calls[0][0];
      expect(firstFrame.views).toBeInstanceOf(globe ? KeplerGlobeView : MapView);
      // The far side must stay hidden even when the view does not cull on its own.
      expect(firstFrame.parameters.cull).toBe(globe ? true : undefined);
      expect(firstFrame.layers.some(layer => layer.id === 'globe-background')).toBe(globe);
      expect(generateDeckGLLayers.mock.calls[0][0].mapState.globe?.enabled).toBe(globe);
      expect(firstFrame.layers.find(layer => layer.id === model.id)).toBe(model);
      if (globe) {
        const tiles = firstFrame.layers.find(layer => layer.id.startsWith('globe-basemap-mvt'));
        const halo = firstFrame.layers.find(layer => layer.id === 'atmosphere-sky');
        expect(tiles.props.TilesetClass).toBe(Tileset2D);
        expect(halo.props.transitions?.opacity).toBeUndefined();
      }
    }
  );

  test.each(['disabled', 'reduced motion', 'export', 'uninitialized', 'custom views'])(
    'switches immediately for %s',
    reason => {
      if (reason === 'disabled') initApplicationConfig({enableViewTransitions: false});
      if (reason === 'reduced motion')
        window.matchMedia = () => ({matches: true} as MediaQueryList);
      const map = setup({
        isExport: reason === 'export',
        ...(reason === 'custom views' ? {deckGlProps: {views: () => [new MapView()]}} : {})
      });
      if (reason === 'uninitialized') map.deck.isInitialized = false;
      map.switchTo(true);
      expect(map.projection()).toBeNull();
      act(() => jest.advanceTimersByTime(1000));
      expect(map.deck.redraw).not.toHaveBeenCalled();
    }
  );

  test('keeps the flat view while tiles load and completes a switch if the server stalls', () => {
    const map = setup();
    Object.assign(map.deck, {
      layerManager: {
        getLayers: () => [
          {
            id: 'globe-basemap-mvt-layer-carto',
            props: {TilesetClass: Object},
            isLoaded: false
          }
        ]
      }
    });
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(800));
    expect(map.projection().fraction).toBe(0);
    expect(map.deck.redraw).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(2000));
    expect(map.projection()).toBeNull();
    expect(map.props().layers.some(l => l.id === 'globe-background')).toBe(true);
  });

  test.each([true, false])('keeps a host overlay on the map root with transitions %s', enabled => {
    initApplicationConfig({enableViewTransitions: enabled, enableMapScale: false});
    const HostMap = () => null;
    const map = setup(
      {
        theme,
        MapComponent: HostMap,
        bottomMapContainerProps: {style: {backgroundColor: 'navy'}},
        children: <span data-testid="host-overlay" />
      },
      {renderContent: true}
    );
    const root = map.container.firstElementChild as HTMLElement;
    const child = screen.getByTestId('host-overlay');
    expect(child.parentElement).toBe(root);
    for (const globe of [true, false]) {
      map.switchTo(globe);
      expect(screen.getByTestId('host-overlay')).toBe(child);
      expect(child.parentElement).toBe(root);
      const basemap = enabled ? map.props().children() : map.props().children;
      expect(basemap.type).toBe(HostMap);
      expect(basemap.props.viewState).toBe(map.projection()?.flat);
      expect(basemap.props.style.backgroundColor).toBe('navy');
      act(() => jest.advanceTimersByTime(430));
      expect(Boolean(root.style.getPropertyValue('--kepler-flat-opacity'))).toBe(enabled);
      act(() => jest.advanceTimersByTime(1200));
      expect(root.style.getPropertyValue('--kepler-flat-opacity')).toBe('');
    }
    map.switchTo(true);
    map.setProps({deckRenderCallbacks: {onDeckRender: () => null}});
    expect(map.container.firstElementChild).toBeNull();
    // A real DeckGL unmount finalizes the device before the next frame.
    map.deck.isInitialized = false;
    map.deck.redraw.mockClear();
    act(() => jest.advanceTimersByTime(1000));
    expect(map.projection()).toBeNull();
    expect(map.deck.redraw).not.toHaveBeenCalled();

    map.setProps({deckRenderCallbacks: undefined});
    const remounted = {...map.deck, isInitialized: true, redraw: jest.fn()};
    map.props().ref({deck: remounted});
    map.switchTo(false);
    act(() => jest.advanceTimersByTime(1000));
    expect(remounted.redraw.mock.calls.length > 0).toBe(enabled);
  });

  test.each([
    ['bottomMapContainerProps', {viewState: {longitude: 12, latitude: 35, zoom: 3}}],
    ['topMapContainerProps', {style: {opacity: 0.4}}]
  ] as const)('keeps host-controlled %s on the immediate path', (prop, override) => {
    const map = setup({[prop]: override});
    map.switchTo(true);
    expect(map.projection()).toBeNull();
    expect(map.props().views).toBeInstanceOf(KeplerGlobeView);
    map.switchTo(false, 45);
    expect(map.projection()).toBeNull();
    expect(map.props().views).toBeInstanceOf(MapView);
  });

  test.each([
    ['Mercator', [new MapView()], 'common'],
    ['orthographic', new OrthographicView(), 'meters'],
    ['globe', new KeplerGlobeView(), 'meters'],
    ['mixed', [new MapView(), new KeplerGlobeView()], 'meters']
  ] as const)('sizes points for the host %s view', (_name, views, units) => {
    const layer = new KeplerGlLayers.PointLayer({dataId: 'points'});
    const map = setup({
      deckGlProps: {views: () => views},
      generateDeckGLLayers: ({mapState}) =>
        layer.renderLayer({
          data: {data: [], getRadius: 1, textLabels: []},
          gpuFilter: {},
          mapState,
          interactionConfig: {brush: {config: {size: 0}}},
          visible: true
        })
    });
    expect(map.props().views).toBe(views);
    expect(map.props().layers[0].props.radiusUnits).toBe(units);
  });

  test('hands control back when the app supplies a view during the bend', () => {
    const model = new ScenegraphLayer({id: 'host-model'});
    const map = setup({generateDeckGLLayers: () => [model]});
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(200));
    expect(map.projection()).not.toBeNull();
    const hostViews = [new MapView({id: 'host-map'})];
    map.setProps({deckGlProps: {views: () => hostViews}});
    expect(map.projection()).toBeNull();
    expect(map.props().views).toBe(hostViews);
    expect(map.props().layers.find(layer => layer.id === model.id)).toBe(model);
    map.deck.redraw.mockClear();
    act(() => jest.advanceTimersByTime(1000));
    expect(map.deck.redraw).not.toHaveBeenCalled();
  });

  test('stops drawing when the pane unmounts during a transition', () => {
    const map = setup();
    map.switchTo(true);
    act(() => jest.advanceTimersByTime(200));
    map.unmount();
    map.deck.redraw.mockClear();
    act(() => jest.advanceTimersByTime(1000));
    expect(map.deck.redraw).not.toHaveBeenCalled();
  });
});

const visibilitySwitch = (startValue: number, endValue: number) => ({
  isVisible: [
    {
      id: 'switch',
      startTimeMs: 2000,
      endTimeMs: 2000,
      startValue,
      endValue,
      easing: 'linear' as const
    }
  ]
});

test('a pin applies only in a live pane with an open legend and a visible layer', () => {
  const active = {layerId: 'points', classIndex: 0, getRowClass: () => 0};
  const map = new MapContainer({
    index: 1,
    mapState: {zoom: 6},
    mapControls: {mapLegend: {show: true, active: true}},
    visState: {
      interactionConfig: {
        legend: {enabled: true, config: {highlightRanges: true, fadeOtherLayers: true}},
        zoomOpacity: {
          enabled: true,
          config: {
            controllers: [
              {id: 'c1', layerIds: ['points'], stops: {appear: 2, full: 4, fade: 8, gone: 10}}
            ]
          }
        }
      }
    }
  });
  const paneZooms = [6, 9];
  map.context = {
    legendHighlight: {active},
    getInternalViewState: index => ({zoom: paneZooms[index]})
  };
  const visibleLayers = {points: true};
  map.layersToRenderSelector = () => visibleLayers;
  for (const [zoom, selectedLayerVisible] of [
    [9, true],
    [10, false],
    [6, true]
  ] as const) {
    paneZooms[1] = zoom;
    expect(map._visibleLegendRange()).toBe(selectedLayerVisible ? active : undefined);
  }
  visibleLayers.points = false;
  expect(map._visibleLegendRange()).toBeUndefined();
  visibleLayers.points = true;
  map.props = {...map.props, isExport: true};
  expect(map._visibleLegendRange()).toBeUndefined();
  map.props = {
    ...map.props,
    isExport: false,
    mapControls: {mapLegend: {show: true, active: false}}
  };
  expect(map._visibleLegendRange()).toBeUndefined();
});

test('dimming applies once per deck.gl layer and releases other layers when the pinned layer animates to zero', () => {
  const point = StateWFiles.visState.layers.find(layer => layer.type === 'point')!;
  const polygon = StateWFiles.visState.layers.find(layer => layer.type === 'geojson')!;
  const animated = new KeplerGlLayers.PointLayer({id: point.id, dataId: point.config.dataId});
  animated.updateLayerConfig({
    ...point.config,
    propertyTransitions: {
      opacity: [
        {id: 'fade', startTimeMs: 0, endTimeMs: 1000, startValue: 1, endValue: 0, easing: 'linear'}
      ]
    }
  });
  const visState = {
    ...StateWFiles.visState,
    layers: StateWFiles.visState.layers.map(layer => (layer === point ? animated : layer)),
    interactionConfig: {
      ...StateWFiles.visState.interactionConfig,
      legend: {
        ...StateWFiles.visState.interactionConfig.legend,
        enabled: true,
        config: {hideInvisibleLayers: false, highlightRanges: true, fadeOtherLayers: true}
      }
    }
  };
  const map = new MapContainer({
    ...StateWFiles,
    visState,
    mapControls: {mapLegend: {show: true, active: true}}
  });
  const active = {layerId: point.id, classIndex: 0, getRowClass: () => 0};
  map.context = {legendHighlight: {active}, getInternalViewState: () => ({zoom: 6})};
  function render(time: number) {
    map.props = {...map.props, animationTimeMs: time};
    const layers = computeDeckLayers(map.props, {
      layersForDeck: map.layersForDeckSelector(map.props),
      legendHighlight: map._visibleLegendRange()
    });
    const pass = layers.find(layer => layer.id === polygon.id);
    if (!(pass instanceof GeoJsonLayer)) throw new Error('Expected a GeoJSON draw layer');
    return pass.props;
  }
  const dimmed = render(500);
  const released = render(1000);
  const factor = LEGEND_FADE_FACTOR ** 2.2;
  expect(dimmed.opacity).toBeCloseTo(released.opacity * factor);
  expect(dimmed._subLayerProps['polygons-stroke']?.opacity).toBeCloseTo(
    released._subLayerProps['polygons-stroke']?.opacity * factor
  );
  expect(render(0).opacity).toBe(dimmed.opacity);

  jest.replaceProperty(getApplicationConfig(), 'enableLegendHighlight', false);
  expect(map._visibleLegendRange()).toBeUndefined();
  const disabled = render(0);
  expect(disabled.opacity).toBe(released.opacity);
});

test('a saved-hidden bitmap is rendered at its show frame in the live map and video export', () => {
  const layer = new BitmapOverlayLayer({id: 'image', dataId: 'image-data'});
  layer.updateLayerConfig({isVisible: false, propertyTransitions: visibilitySwitch(0, 1)});
  layer.updateLayerVisConfig({boundsWest: -1, boundsSouth: -1, boundsEast: 1, boundsNorth: 1});
  const state = {
    ...StateWFiles,
    visState: {
      ...StateWFiles.visState,
      layers: [layer],
      layerOrder: [layer.id],
      layerData: [{imageUrl: 'image.png', bounds: [-1, -1, 1, 1]}]
    }
  };
  const map = new MapContainer(state);
  const config = layer.config;
  for (const [time, visible] of [
    [1999, false],
    [2000, true],
    [undefined, false]
  ] as const) {
    const frame = {...state, animationTimeMs: time};
    const live = computeDeckLayers(frame, {layersForDeck: map.layersForDeckSelector(frame)});
    const exported = getFlatExportLayers(state, {mapIndex: 0, animationTimeMs: time});
    expect(live.some(pass => pass.id === layer.id)).toBe(visible);
    expect(exported.some(pass => pass.id === layer.id)).toBe(visible);
    expect(layer.config).toBe(config);
    expect(layer.config.isVisible).toBe(false);
  }
});

test('a pinned point tooltip follows a nested ancestor visibility switch', () => {
  const TooltipMap = MapContainerFactory(
    (({frozen}) => (frozen ? <div>Pinned point</div> : null)) as any,
    Empty as any,
    Empty as any,
    Empty as any
  ) as any;
  const index = StateWFiles.visState.layers.findIndex(layer => layer.type === 'point');
  const point = StateWFiles.visState.layers[index];
  const inner = {id: 'inner', isVisible: true, layerOrder: [point.id]};
  const visState = {
    ...StateWFiles.visState,
    layerOrder: [
      {
        id: 'outer',
        isVisible: true,
        propertyTransitions: visibilitySwitch(1, 0),
        layerOrder: [inner]
      }
    ],
    hoverInfo: {mapIndex: 0, picked: false},
    clicked: {picked: true, object: {index: 0}, coordinate: [0, 0], layer: {props: {idx: index}}},
    mousePos: {mousePosition: [0, 0]}
  };
  const popover = (time: number | null) =>
    new TooltipMap({
      ...StateWFiles,
      visState,
      visStateActions: {},
      index: 0,
      animationTimeMs: time
    })._renderMapPopover();
  const view = render(popover(1999));
  expect(screen.getByText('Pinned point')).toBeInTheDocument();
  view.rerender(popover(2000));
  expect(screen.queryByText('Pinned point')).toBeNull();
  view.rerender(popover(null));
  expect(screen.getByText('Pinned point')).toBeInTheDocument();
});

describe('Top and 3D view transitions', () => {
  const originalConfig = {...getApplicationConfig()};
  const originalMatchMedia = window.matchMedia;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    initApplicationConfig(originalConfig);
    window.matchMedia = originalMatchMedia;
    jest.useRealTimers();
  });

  const flat = {
    ...INITIAL_MAP_STATE,
    width: 640,
    height: 480,
    longitude: -122,
    latitude: 37,
    zoom: 9
  };
  const toggle = mapState => mapStateUpdaters.togglePerspectiveUpdater(mapState);
  // The map container leaves a finished transition after the current render.
  const settle = (callback: () => void) =>
    act(() => {
      callback();
      jest.advanceTimersByTime(0);
    });

  function setup(start = flat, extra = {}, index = 0) {
    (MapContainer.prototype._renderMap as jest.Mock).mockRestore();
    const renderDeck = MapContainer.prototype._renderDeckOverlay;
    let deckProps: any;
    jest
      .spyOn(MapContainer.prototype, '_renderDeckOverlay')
      .mockImplementation(function (this: any, ...args) {
        const overlay = renderDeck.apply(this, args);
        if (!overlay) return null;
        deckProps = (React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>)
          .props;
        return null;
      });
    const generateDeckGLLayers = jest.fn(() => []);
    const ref = createRef<any>();
    const pane = mapState => (
      <MapViewStateContextProvider mapState={mapState}>
        <MapContainer
          ref={ref}
          index={index}
          mapState={mapState}
          mapStyle={INITIAL_MAP_STYLE}
          mapControls={INITIAL_UI_STATE.mapControls}
          mapStateActions={{}}
          visStateActions={{}}
          uiStateActions={{}}
          visState={INITIAL_VIS_STATE}
          generateDeckGLLayers={generateDeckGLLayers}
          {...extra}
        />
      </MapViewStateContextProvider>
    );
    let mapState = start;
    const view = render(pane(mapState), {
      wrapper: ({children}) => (
        <ThemeProvider theme={theme}>
          <IntlProvider locale="en" messages={messages.en}>
            {children}
          </IntlProvider>
        </ThemeProvider>
      )
    });
    return {
      update: (next: (m: typeof flat) => typeof flat) => {
        mapState = next(mapState);
        view.rerender(pane(mapState));
      },
      mapState: () => mapState,
      viewState: () => deckProps.viewState,
      controllerDragRotate: () => deckProps.controller.dragRotate,
      // Layers read dragRotate to decide on depth writes and terrain.
      layers3d: () => (generateDeckGLLayers.mock.lastCall as any)[0].mapState.dragRotate,
      transition: () => ref.current.state.viewModeTransition
    };
  }

  test('tilts the camera into 3D and stops steering deck.gl once the transition starts', () => {
    expect(getApplicationConfig().enableViewTransitions).toBe(true);
    const map = setup();
    map.update(toggle);
    const viewState = map.viewState();
    expect(viewState).toMatchObject({pitch: 50, bearing: 24, transitionDuration: 850});
    expect(viewState.transitionInterpolator).toBeInstanceOf(TiltInterpolator);
    expect(map.layers3d()).toBe(true);
    expect(map.controllerDragRotate()).toBe(true);

    act(() => viewState.onTransitionStart());
    map.update(m => ({...m, pitch: 20}));
    expect(map.viewState().transitionDuration).toBeUndefined();
    settle(viewState.onTransitionEnd);
    expect(map.transition()).toBeNull();
    expect(map.layers3d()).toBe(true);
  });

  function tiltController(leaving3d: boolean) {
    const timeline = new Timeline();
    const frames: any[] = [];
    const controller = new MapController({
      timeline,
      eventManager: null as any,
      makeViewport: props => new WebMercatorViewport(props),
      onViewStateChange: ({viewState}) => frames.push(viewState),
      onStateChange: () => undefined
    });
    const camera = {width: 640, height: 480, longitude: -122, latitude: 37, zoom: 9};
    const finish = jest.fn();
    const tilt = new ViewModeTransition(leaving3d, true).cameraProps(finish)!;
    const frame = (time: number) => {
      timeline.setTime(time);
      controller.updateTransition();
      return frames[frames.length - 1];
    };
    const [from, to] = [
      {pitch: 0, bearing: 0},
      {pitch: 50, bearing: 24}
    ];
    controller.setProps({...camera, ...(leaving3d ? to : from)});
    controller.setProps({...camera, ...(leaving3d ? from : to), ...tilt});
    return {controller, finish, frame, tilting: frame(300)};
  }

  test('lets a pan move with the tilt but hands over to an animated fly-to', () => {
    const {controller, finish, frame, tilting} = tiltController(false);
    expect(tilting.pitch).toBeGreaterThan(0);

    // A pan carries no animation; the tilt keeps going from the panned camera.
    controller.setProps({...tilting, longitude: -121.9});
    const panned = frame(500);
    expect(panned).toMatchObject({longitude: -121.9});
    expect(panned.pitch).toBeGreaterThan(tilting.pitch);
    expect(finish).not.toHaveBeenCalled();

    // A fly-to at the live pitch and bearing must not be taken for a tilt frame.
    controller.setProps({
      ...panned,
      longitude: 2,
      latitude: 48,
      zoom: 5,
      transitionDuration: 1000,
      transitionInterpolator: new FlyToInterpolator()
    });
    expect(finish).toHaveBeenCalled();
    const flying = frame(600);
    expect(flying.longitude).toBeGreaterThan(-121.9);
    expect(flying.longitude).toBeLessThan(2);
    controller.finalize();
  });

  test('still ends flat when a zoom gesture lands during the tilt out of 3D', () => {
    const {controller, finish, frame, tilting} = tiltController(true);
    expect(tilting.pitch).toBeGreaterThan(0);
    // deck.gl's controller animates a double-click zoom at the live camera.
    controller.setProps({
      ...tilting,
      zoom: 10,
      transitionDuration: 300,
      transitionInterpolator: new LinearInterpolator({
        transitionProps: {
          compare: ['longitude', 'latitude', 'zoom', 'bearing', 'pitch'],
          required: ['longitude', 'latitude', 'zoom']
        }
      })
    });
    expect(frame(2000)).toMatchObject({pitch: 0, bearing: 0, zoom: 10});
    expect(finish).toHaveBeenCalledTimes(1);
    controller.finalize();
  });

  test('keeps 3D rendering until the camera has flattened when leaving 3D', () => {
    const map = setup(toggle(flat));
    map.update(toggle);
    const viewState = map.viewState();
    expect(viewState).toMatchObject({pitch: 0, bearing: 0, transitionDuration: 850});
    expect(map.controllerDragRotate()).toBe(false);
    expect(map.layers3d()).toBe(true);
    act(() => viewState.onTransitionStart());
    act(() => jest.advanceTimersByTime(2000));
    expect(map.layers3d()).toBe(true);
    settle(viewState.onTransitionEnd);
    expect(map.layers3d()).toBe(false);
  });

  test('reverses from the live camera when toggled again mid-way', () => {
    const map = setup();
    map.update(toggle);
    const entering = map.viewState();
    act(() => entering.onTransitionStart());
    map.update(toggle);
    const leaving = map.viewState();
    expect(leaving).toMatchObject({pitch: 0, transitionDuration: 850});
    // deck.gl interrupts the first transition when it starts the reverse one.
    settle(entering.onTransitionInterrupt);
    expect(map.transition()?.leaving3d).toBe(true);
    expect(map.layers3d()).toBe(true);
    settle(leaving.onTransitionEnd);
    expect(map.layers3d()).toBe(false);
  });

  test('ends an interrupted tilt after the render that deck.gl interrupted it in', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const map = setup();
    map.update(toggle);
    const viewState = map.viewState();
    act(() => viewState.onTransitionStart());
    // deck.gl's React wrapper passes new props to its controller while rendering,
    // so a fly-to or rotate gesture interrupts the tilt inside the map's own tree.
    const DeckRender = () => {
      viewState.onTransitionInterrupt();
      return null;
    };
    const renderDeck = (
      MapContainer.prototype._renderDeckOverlay as jest.Mock
    ).getMockImplementation()!;
    (MapContainer.prototype._renderDeckOverlay as jest.Mock).mockImplementation(function (
      this: any,
      ...args
    ) {
      renderDeck.apply(this, args);
      return <DeckRender />;
    });
    map.update(m => ({...m}));
    expect(error).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(0));
    expect(map.transition()).toBeNull();
  });

  test('returns layers to 2D if deck.gl never starts the camera transition', () => {
    const map = setup(toggle(flat));
    map.update(toggle);
    expect(map.layers3d()).toBe(true);
    act(() => jest.advanceTimersByTime(850));
    expect(map.transition()).toBeNull();
    expect(map.layers3d()).toBe(false);
  });

  test('lets a synced split follower take its camera from the leading map', () => {
    const split = mapStateUpdaters.toggleSplitMapUpdater(toggle(flat));
    const map = setup(split, {}, 1);
    map.update(toggle);
    expect(map.viewState().transitionDuration).toBeUndefined();
    expect(map.layers3d()).toBe(true);
    act(() => jest.advanceTimersByTime(850));
    expect(map.layers3d()).toBe(false);
  });

  test.each(['disabled', 'reduced motion', 'export', 'custom views', 'config load', 'globe'])(
    'switches immediately for %s',
    reason => {
      if (reason === 'disabled') initApplicationConfig({enableViewTransitions: false});
      if (reason === 'reduced motion')
        window.matchMedia = () => ({matches: true} as MediaQueryList);
      const start =
        reason === 'globe'
          ? mapStateUpdaters.setMapViewModeUpdater(flat, setMapViewMode(MapViewMode.MODE_GLOBE))
          : flat;
      const map = setup(start, {
        isExport: reason === 'export',
        ...(reason === 'custom views' ? {deckGlProps: {views: () => [new MapView()]}} : {})
      });
      // A loaded config moves the camera along with the mode.
      const next =
        reason === 'config load' ? m => ({...toggle(m), longitude: m.longitude + 1}) : toggle;
      // Leaving the globe is a single switch; the projection transition owns it.
      for (const _ of reason === 'globe' ? [1] : [1, 2]) {
        map.update(next);
        expect(map.transition()).toBeNull();
        expect(map.viewState().transitionDuration).toBeUndefined();
        expect(map.layers3d()).toBe(map.mapState().dragRotate);
      }
    }
  );
});

test('a pinned tooltip follows the live camera before the debounced map state catches up', () => {
  const PositionMap = MapContainerFactory(
    (({frozen, x, y}) =>
      frozen ? <div>{`pinned at ${Math.round(x)},${Math.round(y)}`}</div> : null) as any,
    Empty as any,
    Empty as any,
    Empty as any
  ) as any;
  const index = StateWFiles.visState.layers.findIndex(layer => layer.type === 'point');
  const mapState = {
    ...StateWFiles.mapState,
    longitude: 0,
    latitude: 0,
    zoom: 4,
    pitch: 0,
    bearing: 0,
    width: 800,
    height: 600
  };
  const live = {longitude: 10, latitude: 20, zoom: 4, pitch: 0, bearing: 0};
  const map = new PositionMap({
    ...StateWFiles,
    mapState,
    visStateActions: {},
    index: 0,
    visState: {
      ...StateWFiles.visState,
      hoverInfo: {mapIndex: 0, picked: false},
      clicked: {
        picked: true,
        object: {index: 0},
        coordinate: [live.longitude, live.latitude],
        layer: {props: {idx: index}}
      },
      mousePos: {mousePosition: [0, 0]}
    }
  });
  map.context = {getInternalViewState: () => live};

  render(map._renderMapPopover());

  // The pinned point is at the center of the live view, not of the stale redux view.
  expect(screen.getByText('pinned at 400,300')).toBeInTheDocument();
});

describe('tooltip comparison', () => {
  const LayerHoverInfo = LayerHoverInfoFactory();
  const TooltipMap = MapContainerFactory(
    (({frozen, layerHoverProp}) => (frozen ? null : <LayerHoverInfo {...layerHoverProp} />)) as any,
    Empty as any,
    Empty as any,
    Empty as any
  ) as any;
  const original = StateWFiles.visState;
  const point = original.layers.find(layer => layer.type === 'point')!;
  const dataId = point.config.dataId!;
  const picked = (idx: number, object: object) => ({
    picked: true,
    index: idx,
    mapIndex: 0,
    object,
    coordinate: [0, 0],
    layer: {props: {idx}}
  });

  function popover(
    layers: Layer[],
    pinnedObject: object,
    hoveredObject: object,
    datasets = {...original.datasets, other: original.datasets[dataId]}
  ) {
    const map = new TooltipMap({
      ...StateWFiles,
      index: 0,
      visStateActions: {},
      visState: {
        ...original,
        layers,
        layerOrder: layers.map(layer => layer.id),
        datasets,
        clicked: picked(0, pinnedObject),
        hoverInfo: picked(1, hoveredObject),
        mousePos: {mousePosition: [0, 0]},
        interactionConfig: {
          ...original.interactionConfig,
          tooltip: {
            ...original.interactionConfig.tooltip,
            config: {
              ...original.interactionConfig.tooltip.config,
              compareMode: true,
              fieldsToShow: {[dataId]: [{name: 'uid'}], other: [{name: 'uid'}]}
            }
          }
        }
      }
    });
    return (
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          {map._renderMapPopover()}
        </IntlProvider>
      </ThemeProvider>
    );
  }

  test('only compares point rows from the same dataset', () => {
    const hover = (hoveredDataId: string) =>
      Object.assign(Object.create(point), {
        id: 'hover-layer',
        config: {...point.config, dataId: hoveredDataId}
      });
    const view = render(popover([point, hover('other')], {index: 0}, {index: 1}));
    expect(screen.getByRole('row', {name: 'uid 2'})).toBeInTheDocument();
    view.rerender(popover([point, hover(dataId)], {index: 0}, {index: 1}));
    expect(screen.getByRole('row', {name: /^uid 2 \+1(?:\.0+)?$/})).toBeInTheDocument();
  });

  test.each(['GridLayer', 'HexagonLayer'] as const)(
    'compares matching %s cell measures across datasets',
    layerType => {
      const makeTable = (id: string, csv: string) =>
        new KeplerTable({info: {id}, color: [0, 0, 0]}).updateSchema(processCsvData(csv)!);
      const before = makeTable(dataId, 'lat,lng,fare,height,uid\n37,-122,10,3,1');
      const after = makeTable('other', 'lat,lng,uid,fare,height\n37,-122,2,20,7');
      const layers = [before, after].map(table => {
        const layer = new KeplerGlLayers[layerType]({id: table.id, dataId: table.id});
        layer.updateLayerConfig({
          columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}},
          colorField: table.fields.find(field => field.name === 'fare'),
          sizeField: table.fields.find(field => field.name === 'height')
        });
        layer.updateLayerVisConfig({
          colorAggregation: AGGREGATION_TYPES.average,
          sizeAggregation: AGGREGATION_TYPES.sum
        });
        return layer;
      });
      const compare = () =>
        popover(
          layers,
          {points: [{index: 0}], colorValue: 10, elevationValue: 3},
          {points: [{index: 0}], colorValue: 20, elevationValue: 7},
          {[dataId]: before, other: after}
        );

      const view = render(compare());
      expect(screen.getByRole('row', {name: /^average of fare 20 \+10(?:\.0+)?$/i})).toBeVisible();
      expect(screen.getByRole('row', {name: /^sum of height 7 \+4(?:\.0+)?$/i})).toBeVisible();
      expect(screen.getByRole('row', {name: /^average of uid 2 \+1(?:\.0+)?$/i})).toBeVisible();

      layers[0].updateLayerVisConfig({colorAggregation: AGGREGATION_TYPES.sum});
      view.rerender(compare());
      expect(screen.getByRole('row', {name: /^average of fare 20$/i})).toBeVisible();
      expect(screen.getByRole('row', {name: /^average of uid 2$/i})).toBeVisible();
      expect(screen.getByRole('row', {name: /^sum of height 7 \+4(?:\.0+)?$/i})).toBeVisible();
    }
  );

  test.each(['RasterTileLayer', 'WMSLayer'] as const)(
    'compares named %s values across datasets',
    layerType => {
      const TileLayer = KeplerGlLayers[layerType];
      const pinned = new TileLayer({id: 'pinned', dataId});
      const hovered = new TileLayer({id: 'hovered', dataId: 'other'});
      pinned.updateLayerVisConfig({allowHover: true});
      hovered.updateLayerVisConfig({allowHover: true});
      render(
        popover(
          [pinned, hovered],
          {
            wmsFeatureInfo: [
              {name: 'b2', value: '90'},
              {name: 'b1', value: '10'}
            ]
          },
          {wmsFeatureInfo: [{name: 'b1', value: '20'}]}
        )
      );
      expect(screen.getByRole('row', {name: /^b1 20 \+10(?:\.0+)?$/})).toBeInTheDocument();
    }
  );
});

describe('annotation placement during map initialization', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (MapContainer.prototype._renderMap as jest.Mock).mockRestore();
    jest.spyOn(MapContainer.prototype, '_renderDeckOverlay').mockReturnValue(<div />);
  });
  afterEach(() => jest.useRealTimers());

  test('the ruler keys still work when a host opts out of annotation rendering', () => {
    const mapState = {...INITIAL_MAP_STATE, width: 800, height: 600};
    const first: [number, number] = [mapState.longitude, mapState.latitude];
    const second: [number, number] = [mapState.longitude + 0.01, mapState.latitude];
    const addAnnotationAction = jest.fn();
    const ref = createRef<any>();
    render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapViewStateContextProvider mapState={mapState}>
            <MapContainer
              ref={ref}
              mapState={mapState}
              mapStyle={INITIAL_MAP_STYLE}
              visState={INITIAL_VIS_STATE}
              mapControls={INITIAL_UI_STATE.mapControls}
              visStateActions={{addAnnotation: addAnnotationAction}}
              uiStateActions={{}}
              mapStateActions={{updateMap: jest.fn()}}
              renderAnnotationOverlay={false}
            />
          </MapViewStateContextProvider>
        </IntlProvider>
      </ThemeProvider>
    );
    act(() => ref.current._handleResize({width: 800, height: 600}));
    const draw = (points: [number, number][]) =>
      act(() => ref.current.setState({rulerDraft: points, rulerStroke: null}));

    draw([first, second]);
    expect(screen.queryByTestId('ruler-draft-overlay')).not.toBeInTheDocument();
    fireEvent.keyDown(window, {key: 'Backspace'});
    expect(ref.current.state.rulerDraft).toEqual([first]);
    fireEvent.keyDown(window, {key: 'Escape'});
    expect(ref.current.state.rulerDraft).toBeNull();
    expect(addAnnotationAction).not.toHaveBeenCalled();

    draw([first, second]);
    fireEvent.keyDown(window, {key: 'Enter'});
    expect(ref.current.state.rulerDraft).toBeNull();
    expect(addAnnotationAction).toHaveBeenCalledTimes(1);
    expect(addAnnotationAction).toHaveBeenCalledWith(
      expect.objectContaining({kind: AnnotationKind.RULER, anchorPoint: first, endPoint: second})
    );
  });

  test('a host can opt out of annotation rendering while keeping annotations in the map', () => {
    const mapState = {...INITIAL_MAP_STATE, width: 800, height: 600};
    const ref = createRef<any>();
    const visState = visStateUpdaters.addAnnotationUpdater(
      INITIAL_VIS_STATE,
      addAnnotation({anchorPoint: [mapState.longitude, mapState.latitude]})
    );
    const pane = (renderAnnotationOverlay?: boolean) => (
      <MapViewStateContextProvider mapState={mapState}>
        <MapContainer
          ref={ref}
          mapState={mapState}
          mapStyle={INITIAL_MAP_STYLE}
          visState={visState}
          mapControls={INITIAL_UI_STATE.mapControls}
          visStateActions={{}}
          uiStateActions={{}}
          mapStateActions={{updateMap: jest.fn()}}
          renderAnnotationOverlay={renderAnnotationOverlay}
        >
          {renderAnnotationOverlay === false ? <div>Host annotation</div> : null}
        </MapContainer>
      </MapViewStateContextProvider>
    );
    const {container, rerender} = render(pane(), {
      wrapper: ({children}) => (
        <ThemeProvider theme={theme}>
          <IntlProvider locale="en" messages={messages.en}>
            {children}
          </IntlProvider>
        </ThemeProvider>
      )
    });
    act(() => ref.current._handleResize({width: 800, height: 600}));
    act(() =>
      ref.current.setState({
        rulerDraft: [[mapState.longitude, mapState.latitude]],
        rulerStroke: []
      })
    );
    expect(container.querySelector('[data-annotation-part="shape"]')).toBeInTheDocument();
    expect(screen.getByTestId('ruler-draft-overlay')).toBeInTheDocument();

    rerender(pane(false));
    expect(screen.getByText('Host annotation')).toBeInTheDocument();
    expect(container.querySelector('[data-annotation-part="shape"]')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ruler-draft-overlay')).not.toBeInTheDocument();
    expect(visState.annotations).toHaveLength(1);

    rerender(pane(true));
    expect(container.querySelector('[data-annotation-part="shape"]')).toBeInTheDocument();
    expect(screen.getByTestId('ruler-draft-overlay')).toBeInTheDocument();
  });

  test.each([2, 0.5])(
    'an image export at scale %s keeps the on-screen zoom fade of layers and annotations',
    scale => {
      const {longitude, latitude} = INITIAL_MAP_STATE;
      const layer = StateWFiles.visState.layers.find(({type}) => type === 'point')!;
      const annotated = visStateUpdaters.addAnnotationUpdater(
        StateWFiles.visState,
        addAnnotation({anchorPoint: [longitude, latitude]})
      );
      const stops = {appear: 4, full: 8, fade: 9, gone: 11};
      const layerIds = [layer.id, getZoomOpacityAnnotationTargetId(annotated.annotations[0].id)];
      const visState = {
        ...annotated,
        interactionConfig: {
          ...annotated.interactionConfig,
          zoomOpacity: {
            id: 'zoomOpacity',
            label: 'zoomOpacity',
            enabled: true,
            config: {controllers: [{id: 'fade', layerIds, stops}]}
          }
        }
      };
      let mapProps: any;
      const Pane = props => {
        mapProps = props;
        return <MapContainer {...props} />;
      };
      const Plot = PlotContainerFactory(Pane as any, Empty as any);
      const opacities = (zoom: number, exported: boolean) => {
        const mapState = {...INITIAL_MAP_STATE, width: 800, height: 600, zoom};
        const props = plotContainerSelector({...mockKeplerProps, mapState, visState} as any);
        const {container, unmount} = render(
          <ThemeProvider theme={theme}>
            <IntlProvider locale="en" messages={messages.en}>
              {exported ? (
                <Plot
                  {...props}
                  splitMaps={[]}
                  imageSize={{
                    imageW: 800 * scale,
                    imageH: 600 * scale,
                    scale,
                    zoomOffset: Math.log2(scale)
                  }}
                  setExportImageSetting={jest.fn()}
                />
              ) : (
                <MapViewStateContextProvider mapState={mapState}>
                  <Pane {...props.mapFields} index={0} />
                </MapViewStateContextProvider>
              )}
            </IntlProvider>
          </ThemeProvider>
        );
        const shape = container.querySelector<HTMLElement>('[data-annotation-part="shape"]');
        const deckLayers: any[] = computeDeckLayers(mapProps, {
          layersForDeck: {[layer.id]: true}
        });
        const deckLayer = deckLayers.find(({id}) => id === layer.id);
        const result = {
          zoom: mapProps.mapState.zoom,
          annotation: Number(shape?.style.opacity),
          layer: deckLayer.props.opacity,
          layerVisible: deckLayer.props.visible
        };
        unmount();
        return result;
      };

      // On screen: partly faded in, fully shown, partly faded out, then hidden.
      const annotationOpacity = [5, 8, 10, 11].map(zoom => {
        const live = opacities(zoom, false);
        const exported = opacities(zoom, true);
        // The projection keeps the export zoom; only the fade matches the screen.
        expect(exported).toEqual({...live, zoom: zoom + Math.log2(scale)});
        return live.annotation;
      });
      expect(annotationOpacity).toEqual([0.25, 1, 0.5, 0]);
    }
  );

  test.each([
    [0, 0],
    [1, 1],
    [100, 100],
    [300, 150]
  ])(
    'keeps annotations centered when a delayed camera update has a %s x %s viewport',
    (width, height) => {
      const ref = createRef<any>();
      const onViewStateChange = jest.fn();
      function AddAnnotation({onAdd}) {
        const {getInternalViewState} = useContext(MapViewStateContext);
        return (
          <button
            onClick={() => {
              const {longitude, latitude} = getInternalViewState();
              onAdd(addAnnotation({anchorPoint: [longitude, latitude]}));
            }}
          >
            Add annotation
          </button>
        );
      }
      function App() {
        const [mapState, setMapState] = useState(INITIAL_MAP_STATE);
        const [visState, setVisState] = useState(INITIAL_VIS_STATE);
        return (
          <MapViewStateContextProvider mapState={mapState}>
            <AddAnnotation
              onAdd={action =>
                setVisState(previous => visStateUpdaters.addAnnotationUpdater(previous, action))
              }
            />
            <MapContainer
              ref={ref}
              mapState={mapState}
              mapStyle={INITIAL_MAP_STYLE}
              visState={visState}
              mapControls={INITIAL_UI_STATE.mapControls}
              visStateActions={{}}
              uiStateActions={{}}
              onViewStateChange={onViewStateChange}
              mapStateActions={{
                updateMap: (viewport, index) =>
                  setMapState(previous =>
                    mapStateUpdaters.updateMapUpdater(previous, updateMap(viewport, index))
                  )
              }}
            />
          </MapViewStateContextProvider>
        );
      }
      const {container} = render(
        <ThemeProvider theme={theme}>
          <IntlProvider locale="en" messages={messages.en}>
            <App />
          </IntlProvider>
        </ThemeProvider>
      );
      act(() => ref.current._handleResize({width: 1000, height: 600}));
      act(() => {
        // The renderer can initialize before the container is measured. Its
        // delayed camera update must not overwrite the latest measurement.
        ref.current._onViewportChange({
          viewState: {...INITIAL_MAP_STATE, width, height}
        });
      });
      act(() => jest.advanceTimersByTime(20));
      fireEvent.click(screen.getByRole('button', {name: 'Add annotation'}));

      const shape = container.querySelector('[data-annotation-part="shape"]');
      const position = () => {
        const coordinates = shape?.getAttribute('transform')?.match(/translate\(([^,]+),([^)]+)\)/);
        return [Number(coordinates?.[1]), Number(coordinates?.[2])];
      };
      expect(position()[0]).toBeCloseTo(500);
      expect(position()[1]).toBeCloseTo(300);
      expect(onViewStateChange).toHaveBeenLastCalledWith(
        expect.objectContaining({width: 1000, height: 600})
      );

      // Panning must keep the annotation at its original geographic anchor,
      // rather than moving it to the new camera center.
      const panned = {
        ...INITIAL_MAP_STATE,
        width: 1000,
        height: 600,
        longitude: INITIAL_MAP_STATE.longitude + 0.05,
        latitude: INITIAL_MAP_STATE.latitude + 0.05
      };
      act(() => ref.current._onViewportChange({viewState: panned}));
      act(() => jest.advanceTimersByTime(20));
      const expected = new WebMercatorViewport(panned).project([
        INITIAL_MAP_STATE.longitude,
        INITIAL_MAP_STATE.latitude
      ]);
      expect(position()[0]).toBeCloseTo(expected[0]);
      expect(position()[1]).toBeCloseTo(expected[1]);
    }
  );
});

describe('map size reporting', () => {
  test.each([
    {isExport: false, index: 0},
    {isExport: false, index: 1},
    {isExport: true, index: 0},
    {isExport: true, index: 1}
  ])('only the live map reports its size (export=$isExport, index=$index)', ({isExport, index}) => {
    const mapState = {...INITIAL_MAP_STATE, width: 1024, height: 768};
    const updateMapAction = jest.fn();
    const ref = createRef<any>();
    render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapViewStateContextProvider mapState={mapState}>
            <MapContainer
              ref={ref}
              primary
              index={index}
              isExport={isExport}
              mapState={mapState}
              mapStyle={INITIAL_MAP_STYLE}
              visState={INITIAL_VIS_STATE}
              mapControls={INITIAL_UI_STATE.mapControls}
              visStateActions={{}}
              uiStateActions={{}}
              mapStateActions={{updateMap: updateMapAction}}
            />
          </MapViewStateContextProvider>
        </IntlProvider>
      </ThemeProvider>
    );

    const dimensions = {width: 2048, height: 1536};
    act(() => ref.current._handleResize(dimensions));

    expect(updateMapAction.mock.calls).toEqual(isExport ? [] : [[dimensions, index]]);
  });
});

describe('map camera limits', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test.each([
    [
      'flat map',
      false,
      [
        [-Infinity, -90],
        [Infinity, 90]
      ]
    ],
    ['globe', true, null]
  ])('keeps maxBounds when deck.gl reports its own on the %s', (_name, isGlobe, deckBounds) => {
    const maxBounds = [5, 15, 15, 25];
    const camera = {longitude: 10, latitude: 20, zoom: 9};
    let mapState: any = {
      ...INITIAL_MAP_STATE,
      ...camera,
      width: 800,
      height: 600,
      maxBounds,
      globe: {...INITIAL_MAP_STATE.globe, enabled: isGlobe}
    };
    const ref = createRef<any>();
    function App() {
      const [state, setState] = useState(mapState);
      mapState = state;
      return (
        <MapViewStateContextProvider mapState={state}>
          <MapContainer
            ref={ref}
            primary
            mapState={state}
            mapStyle={INITIAL_MAP_STYLE}
            visState={INITIAL_VIS_STATE}
            mapControls={INITIAL_UI_STATE.mapControls}
            visStateActions={{}}
            uiStateActions={{}}
            mapStateActions={{
              updateMap: (viewport, index) =>
                setState(previous =>
                  mapStateUpdaters.updateMapUpdater(previous, updateMap(viewport, index))
                )
            }}
          />
        </MapViewStateContextProvider>
      );
    }
    render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <App />
        </IntlProvider>
      </ThemeProvider>
    );
    const moveTo = longitude => {
      act(() =>
        ref.current._onViewportChange({
          viewState: {...camera, longitude, maxBounds: deckBounds},
          interactionState: {isPanning: true}
        })
      );
      act(() => jest.advanceTimersByTime(20));
    };

    moveTo(10.1);
    expect(mapState).toMatchObject({longitude: 10.1, maxBounds});
    // Outside the bounds, the map stays where it was.
    moveTo(100);
    expect(mapState).toMatchObject({longitude: 10.1, maxBounds});
  });
});

describe('basemap camera bounds', () => {
  beforeEach(() => (MapContainer.prototype._renderMap as jest.Mock).mockRestore());

  test('clears bounds a deck.gl echo set when a saved Dual-view camera is loaded', () => {
    let basemap: React.ReactElement<any> | undefined;
    jest
      .spyOn(MapContainer.prototype, '_renderDeckOverlay')
      .mockImplementation((_layers, options: any) => {
        basemap = options.children;
        return <div />;
      });
    const ref = createRef<any>();
    const unlocked = mapStateUpdaters.toggleSplitMapViewportUpdater(
      mapStateUpdaters.toggleSplitMapUpdater({...INITIAL_MAP_STATE, width: 1024, height: 768}),
      {payload: {isViewportSynced: false}} as any
    );
    const pane = mapState => (
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapViewStateContextProvider mapState={mapState}>
            <MapContainer
              ref={ref}
              index={1}
              mapState={mapState}
              mapStyle={INITIAL_MAP_STYLE}
              visState={INITIAL_VIS_STATE}
              mapControls={INITIAL_UI_STATE.mapControls}
              mapStateActions={{updateMap: jest.fn()}}
              visStateActions={{}}
              uiStateActions={{}}
            />
          </MapViewStateContextProvider>
        </IntlProvider>
      </ThemeProvider>
    );
    const view = render(pane(unlocked));
    expect(basemap?.props.maxBounds).toBeNull();

    // deck.gl's map controller reports its own default bounds with every camera.
    const deckBounds = [
      [-Infinity, -90],
      [Infinity, 90]
    ];
    act(() =>
      ref.current._onViewportChange({
        viewState: {...unlocked.splitMapViewports[1], maxBounds: deckBounds}
      })
    );
    expect(basemap?.props.maxBounds).toEqual(deckBounds);

    const saved = {width: 512, height: 768, longitude: -0.12, latitude: 51.5, zoom: 10.3};
    view.rerender(pane({...unlocked, splitMapViewports: [unlocked.splitMapViewports[0], saved]}));
    // An omitted prop would make react-map-gl apply its world bounds instead.
    expect(basemap?.props).toEqual(
      expect.objectContaining({longitude: -0.12, latitude: 51.5, zoom: 10.3, maxBounds: null})
    );
  });
});

describe('basemap attribution', () => {
  beforeEach(() => (MapContainer.prototype._renderMap as jest.Mock).mockRestore());

  test.each([
    ['maplibre', 'https://example.com/style.json'],
    ['mapbox', 'mapbox://styles/example/style']
  ])('does not let the %s maps insert the attribution HTML of a style', (_library, url) => {
    jest
      .spyOn(MapContainer.prototype, '_renderDeckOverlay')
      .mockImplementation((_layers, options: any) => <div>{options.children}</div>);
    jest
      .spyOn(getApplicationConfig().baseMapLibraryConfig.mapbox, 'getMapLib')
      .mockReturnValue(Promise.resolve({}) as any);
    const attributionControls: Record<string, unknown> = {};
    const Basemap = React.forwardRef<unknown, any>(({mapStyle, attributionControl}, _ref) => {
      attributionControls[mapStyle.name] = attributionControl;
      return null;
    });
    const style = {version: 8, sources: {}, layers: []};
    render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapViewStateContextProvider mapState={INITIAL_MAP_STATE}>
            <MapContainer
              index={0}
              MapComponent={Basemap}
              mapState={INITIAL_MAP_STATE}
              mapStyle={{
                ...INITIAL_MAP_STYLE,
                styleType: 'custom',
                mapStyles: {custom: {id: 'custom', label: 'Custom', url, custom: true}},
                bottomMapStyle: {...style, name: 'bottom'},
                topMapStyle: {...style, name: 'top'}
              }}
              visState={INITIAL_VIS_STATE}
              mapControls={INITIAL_UI_STATE.mapControls}
              mapStateActions={{updateMap: jest.fn()}}
              visStateActions={{}}
              uiStateActions={{}}
            />
          </MapViewStateContextProvider>
        </IntlProvider>
      </ThemeProvider>
    );

    expect(attributionControls).toEqual({bottom: false, top: false});
  });
});

describe('brush radius overlay', () => {
  function setup({
    showBrush,
    enabled = true,
    size = 2.5,
    isExport = false
  }: {
    showBrush?: boolean;
    enabled?: boolean;
    size?: number;
    isExport?: boolean;
  } = {}) {
    const deckProps = new Map<number, any>();
    (MapContainer.prototype._renderMap as jest.Mock).mockImplementation(function (this: any) {
      const overlay = this._renderDeckOverlay([], {primaryMap: true, isInteractive: true});
      const deck = React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>;
      deckProps.set(this.props.index, deck.props);
      return React.cloneElement(
        overlay,
        {'data-testid': `map-${this.props.index}`},
        <div className="deck-events-root">
          <canvas />
          <div id="view-MapView" />
        </div>
      );
    });
    const ref = createRef<any>();
    const props = {
      index: 0,
      theme,
      isExport,
      mapState: {...INITIAL_MAP_STATE, width: 400, height: 300, latitude: 0, longitude: 0, zoom: 0},
      mapStyle: INITIAL_MAP_STYLE,
      visState: {
        ...INITIAL_VIS_STATE,
        interactionConfig: {
          ...INITIAL_VIS_STATE.interactionConfig,
          brush: {...INITIAL_VIS_STATE.interactionConfig.brush, enabled, config: {size, showBrush}}
        }
      },
      mapControls: INITIAL_UI_STATE.mapControls,
      visStateActions: {onMouseMove: jest.fn()},
      generateDeckGLLayers: () => []
    };
    const rendered = render(<MapContainer {...props} ref={ref} />);
    const canvas = rendered.container.querySelector('canvas')!;
    const circle = (index = 0) =>
      deckProps.get(index)?.layers.find(layer => layer.id === 'brush-radius');
    return {rendered, canvas, circle, ref, props};
  }

  test('follows the pointer and radius and clears when the pointer leaves the map', () => {
    const {rendered, canvas, circle, props, ref} = setup({showBrush: true});
    expect(circle()).toBeUndefined();
    fireEvent.mouseMove(canvas, {clientX: 120, clientY: 100});
    let position = circle().props.data[0];
    const viewport = new WebMercatorViewport(props.mapState);
    expect(viewport.project(position)[0]).toBeCloseTo(120);
    expect(viewport.project(position)[1]).toBeCloseTo(100);
    const initialRadius = circle().props.getRadius;
    expect(initialRadius).toBeGreaterThan(0);
    expect(circle().props.pickable).toBe(false);

    fireEvent.mouseMove(canvas, {clientX: 230, clientY: 140});
    position = circle().props.data[0];
    expect(viewport.project(position)[0]).toBeCloseTo(230);
    expect(viewport.project(position)[1]).toBeCloseTo(140);

    const nextProps = {
      ...props,
      visState: {
        ...props.visState,
        interactionConfig: {
          ...props.visState.interactionConfig,
          brush: {...props.visState.interactionConfig.brush, config: {size: 5, showBrush: true}}
        }
      }
    };
    rendered.rerender(<MapContainer {...nextProps} ref={ref} />);
    expect(circle().props.getRadius).toBe(initialRadius * 2);
    fireEvent.mouseLeave(canvas);
    expect(circle()).toBeUndefined();
    ref.current._onMouseMoveDebounced.cancel();
  });

  test('tracks the Deck view surface above the overlay canvas', () => {
    const {rendered, circle, props, ref} = setup({showBrush: true});
    const surface = rendered.container.querySelector('#view-MapView')!;
    fireEvent.mouseMove(surface, {clientX: 120, clientY: 100});
    const position = circle().props.data[0];
    const viewport = new WebMercatorViewport(props.mapState);
    expect(viewport.project(position)[0]).toBeCloseTo(120);
    expect(viewport.project(position)[1]).toBeCloseTo(100);
    ref.current._onMouseMoveDebounced.cancel();
  });

  test.each([
    {},
    {showBrush: false},
    {showBrush: true, enabled: false},
    {showBrush: true, isExport: true}
  ])('omits the circle for inactive, legacy or exported maps: %j', options => {
    const {canvas, circle, ref} = setup(options);
    fireEvent.mouseMove(canvas, {clientX: 120, clientY: 100});
    expect(circle()).toBeUndefined();
    ref.current._onMouseMoveDebounced.cancel();
  });

  test('keeps the circle local to the hovered split map and hides it over controls', () => {
    const {canvas, circle, ref, props} = setup({showBrush: true});
    const second = render(<MapContainer {...props} index={1} />);
    fireEvent.mouseMove(canvas, {clientX: 120, clientY: 100});
    expect(circle()).toBeDefined();
    expect(circle(1)).toBeUndefined();
    fireEvent.mouseMove(canvas.parentElement!, {clientX: 150, clientY: 100});
    expect(circle()).toBeUndefined();
    second.unmount();
    ref.current._onMouseMoveDebounced.cancel();
  });
});

describe('map coordinate copying', () => {
  const originalConfig = {...getApplicationConfig()};

  afterEach(() => initApplicationConfig(originalConfig));

  function setupCoordinateMenu(
    coordinateEnabled: boolean,
    enableAnnotations: boolean,
    {readOnly = false, isExport = false, mapboxApiAccessToken = '', geocoder = {}} = {}
  ) {
    initApplicationConfig({enableAnnotations});
    (MapContainer.prototype._renderMap as jest.Mock).mockReturnValue(<div />);
    const view = render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapContainer
            readOnly={readOnly}
            isExport={isExport}
            mapboxApiAccessToken={mapboxApiAccessToken}
            mapState={{...INITIAL_MAP_STATE, width: 400, height: 300}}
            mapStyle={INITIAL_MAP_STYLE}
            visState={{
              ...INITIAL_VIS_STATE,
              interactionConfig: {
                ...INITIAL_VIS_STATE.interactionConfig,
                coordinate: {
                  ...INITIAL_VIS_STATE.interactionConfig.coordinate,
                  enabled: coordinateEnabled
                },
                geocoder: {...INITIAL_VIS_STATE.interactionConfig.geocoder, ...geocoder}
              }
            }}
            mapStateActions={{updateMap: jest.fn()}}
          />
        </IntlProvider>
      </ThemeProvider>
    );
    const map = view.container.firstElementChild as HTMLElement;
    jest.spyOn(map, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300
    } as DOMRect);
    const event = createEvent.contextMenu(map, {clientX: 200, clientY: 150});
    fireEvent(map, event);
    return event;
  }

  test('offers copying with tooltip coordinates off by default', () => {
    expect(INITIAL_VIS_STATE.interactionConfig.coordinate.enabled).toBe(false);
    const event = setupCoordinateMenu(
      INITIAL_VIS_STATE.interactionConfig.coordinate.enabled,
      false
    );
    expect(screen.getByRole('menuitem', {name: 'Copy coordinates'})).toBeTruthy();
    expect(event.defaultPrevented).toBe(true);
  });

  test('leaves the context menu event available to the host when opted out', () => {
    initApplicationConfig({enableMapContextMenu: false});
    const event = setupCoordinateMenu(true, true);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(event.defaultPrevented).toBe(false);
  });

  test.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false]
  ])(
    'offers copying with coordinates %s and annotations %s',
    (coordinateEnabled, enableAnnotations) => {
      setupCoordinateMenu(coordinateEnabled, enableAnnotations);
      expect(screen.getByRole('menuitem', {name: 'Copy coordinates'})).toBeVisible();
      expect(Boolean(screen.queryByRole('menuitem', {name: 'Add Annotation'}))).toBe(
        enableAnnotations
      );
      expect(Boolean(screen.queryByRole('menuitem', {name: 'Measure Distance'}))).toBe(
        enableAnnotations
      );
    }
  );

  test('offers copying on read-only maps with tooltip coordinates disabled', () => {
    setupCoordinateMenu(false, true, {readOnly: true});
    expect(screen.getByRole('menuitem', {name: 'Copy coordinates'})).toBeVisible();
    expect(screen.queryByRole('menuitem', {name: 'Add Annotation'})).toBeNull();
    expect(screen.queryByRole('menuitem', {name: 'Measure Distance'})).toBeNull();
  });

  test.each([
    ['the switch is on', 'pk.test.token', true, {showLocationInfo: true}, true],
    ['the switch was never set', 'pk.test.token', true, {}, false],
    ['the geocoder is off', 'pk.test.token', false, {showLocationInfo: true}, false],
    ['there is no Mapbox token', '', true, {showLocationInfo: true}, false]
  ])('location info when %s', (_name, mapboxApiAccessToken, enabled, config, offered) => {
    setupCoordinateMenu(false, false, {
      readOnly: true,
      mapboxApiAccessToken,
      geocoder: {
        enabled,
        config: {...INITIAL_VIS_STATE.interactionConfig.geocoder.config, ...config}
      }
    });
    expect(Boolean(screen.queryByRole('menuitem', {name: 'Location info'}))).toBe(offered);
  });

  test('keeps context menus out of image exports', () => {
    setupCoordinateMenu(false, false, {isExport: true});
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('planar rotation gestures', () => {
  function setupController(globeEnabled: boolean) {
    const state = {
      ...INITIAL_MAP_STATE,
      width: 400,
      height: 400,
      longitude: 0,
      latitude: 0,
      zoom: 3,
      pitch: 0,
      bearing: 0,
      dragRotate: true,
      globe: {...INITIAL_MAP_STATE.globe!, enabled: globeEnabled}
    };
    const map = new MapContainer({
      index: 0,
      mapState: state,
      mapStyle: INITIAL_MAP_STYLE,
      visState: INITIAL_VIS_STATE,
      mapControls: INITIAL_UI_STATE.mapControls,
      visStateActions: {},
      generateDeckGLLayers: () => []
    });
    const overlay = map._renderDeckOverlay([], {primaryMap: true, isInteractive: true});
    const deck = React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>;
    const view = deck.props.views;
    let camera = state;
    const controller = new view.ControllerType({
      makeViewport: props => view.makeViewport({width: 400, height: 400, viewState: props}),
      eventManager: {on: jest.fn(), off: jest.fn()},
      timeline: new Timeline(),
      onViewStateChange: ({viewState}) => {
        camera = {...camera, ...viewState};
        controller.setProps({...camera, ...deck.props.controller, x: 0, y: 0});
      }
    });
    controller.setProps({...camera, ...deck.props.controller, x: 0, y: 0});
    const gesture = (type: string, x: number, y: number, extras = {}) =>
      controller.handleEvent({
        type,
        offsetCenter: {x, y},
        srcEvent: {},
        stopPropagation: jest.fn(),
        ...extras
      });
    return {camera: () => camera, gesture, finalize: () => controller.finalize()};
  }

  test.each([{srcEvent: {metaKey: true}}, {rightButton: true}])(
    'only applies planar rotation in 3D for %j',
    alternateDrag => {
      for (const isGlobe of [true, false]) {
        const {camera, gesture, finalize} = setupController(isGlobe);
        try {
          gesture('panstart', 200, 200, alternateDrag);
          gesture('panmove', 230, 225, alternateDrag);
          gesture('panend', 230, 225, alternateDrag);
          if (isGlobe) {
            expect(camera()).toMatchObject({longitude: 0, latitude: 0, bearing: 0, pitch: 0});
          } else {
            expect(camera().bearing).not.toBe(0);
          }
        } finally {
          finalize();
        }
      }
    }
  );

  test('still pans and pinch-zooms the globe', () => {
    const {camera, gesture, finalize} = setupController(true);
    try {
      gesture('panstart', 200, 200);
      gesture('panmove', 215, 210);
      gesture('panend', 215, 210);
      expect(camera().longitude).not.toBe(0);
      const afterPan = camera();
      const touch = {pointerType: 'touch'};
      gesture('multipanstart', 200, 200, touch);
      gesture('multipanmove', 230, 225, {...touch, deltaX: 30, deltaY: 25});
      gesture('multipanend', 230, 225, touch);
      expect(camera()).toEqual(afterPan);
      gesture('pinchstart', 200, 200, {...touch, scale: 1, rotation: 0});
      gesture('pinchmove', 200, 200, {...touch, scale: 1.5, rotation: 30});
      gesture('pinchend', 200, 200, {...touch, scale: 1.5, rotation: 30});
      expect(camera().zoom).toBeGreaterThan(afterPan.zoom);
      expect(camera().bearing).toBe(afterPan.bearing);
    } finally {
      finalize();
    }
  });
});

describe('ruler measuring', () => {
  const originalConfig = {...getApplicationConfig()};
  const maps: any[] = [];
  afterEach(() => {
    initApplicationConfig(originalConfig);
    // These maps never mount, so they do not release their drawing claim themselves.
    maps.splice(0).forEach(map => releaseRulerDraft(map._cancelRulerDraft));
  });

  const mapState = {...INITIAL_MAP_STATE, width: 400, height: 300};
  const viewport = new WebMercatorViewport(mapState);
  const start: [number, number] = [-122.45, 37.75];
  const middle: [number, number] = [-122.4, 37.78];
  const end: [number, number] = [-122.35, 37.75];

  function setupDrawing(points: [number, number][] | null, props: Record<string, unknown> = {}) {
    const addAnnotation = jest.fn();
    const toggleMapControl = jest.fn();
    const onLayerClick = jest.fn();
    const hostOnClick = jest.fn();
    const map = new MapContainer({
      index: 0,
      mapState,
      mapStyle: INITIAL_MAP_STYLE,
      visState: INITIAL_VIS_STATE,
      mapControls: INITIAL_UI_STATE.mapControls,
      visStateActions: {addAnnotation, onLayerClick, updateAnnotation: jest.fn()},
      uiStateActions: {toggleMapControl},
      generateDeckGLLayers: () => [],
      deckGlProps: {onClick: hostOnClick},
      ...props
    });
    maps.push(map);
    map.state = {...map.state, rulerDraft: points};
    // The instance is not mounted; apply state updates directly.
    map.setState = (update: Record<string, unknown>) => {
      map.state = {...map.state, ...update};
    };
    const deckProps = () => {
      const overlay = map._renderDeckOverlay([], {primaryMap: true, isInteractive: true});
      return (React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>).props;
    };
    const click = (lngLat: [number, number]) => {
      const [x, y] = viewport.project(lngLat);
      deckProps().onClick({coordinate: lngLat, x, y}, {srcEvent: {}});
    };
    const measureFrom = (coordinate: [number, number]) => {
      map.state = {...map.state, coordinateMenu: {coordinate}};
      map._onMeasureDistance();
    };
    /** Drag through screen points, as deck.gl reports a pan. */
    const drag = (path: [number, number][], event: Record<string, unknown> = {srcEvent: {}}) => {
      const [first, ...rest] = path;
      deckProps().onDragStart({x: first[0], y: first[1]}, event);
      rest.forEach(([x, y]) => deckProps().onDrag?.({x, y}, event));
      const [x, y] = path[path.length - 1];
      deckProps().onDragEnd?.({x, y}, event);
    };
    return {
      map,
      deckProps,
      click,
      drag,
      measureFrom,
      addAnnotation,
      onLayerClick,
      hostOnClick,
      toggleMapControl
    };
  }

  test('Measure Distance starts drawing at the clicked point in annotation mode', () => {
    initApplicationConfig({enableAnnotations: true});
    (MapContainer.prototype._renderMap as jest.Mock).mockReturnValue(<div />);
    const toggleMapControl = jest.fn();
    const ref = createRef<any>();
    const view = render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapContainer
            ref={ref}
            index={0}
            mapState={mapState}
            mapStyle={INITIAL_MAP_STYLE}
            visState={INITIAL_VIS_STATE}
            mapControls={INITIAL_UI_STATE.mapControls}
            mapStateActions={{updateMap: jest.fn()}}
            uiStateActions={{toggleMapControl}}
          />
        </IntlProvider>
      </ThemeProvider>
    );
    const map = view.container.firstElementChild as HTMLElement;
    jest.spyOn(map, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 300
    } as DOMRect);
    fireEvent.contextMenu(map, {clientX: 200, clientY: 150});
    fireEvent.click(screen.getByRole('menuitem', {name: 'Measure Distance'}));

    expect(toggleMapControl).toHaveBeenCalledWith('annotation', 0);
    expect(screen.queryByRole('menu')).toBeNull();
    const draft = ref.current.state.rulerDraft;
    expect(draft).toHaveLength(1);
    expect(draft[0].every(Number.isFinite)).toBe(true);
  });

  test('map clicks place points and a click on the last point adds one ruler', () => {
    const {map, click, addAnnotation, onLayerClick, hostOnClick} = setupDrawing([start]);
    click(middle);
    click(end);
    expect(map.state.rulerDraft).toEqual([start, middle, end]);
    expect(addAnnotation).not.toHaveBeenCalled();

    click(end);
    expect(map.state.rulerDraft).toBeNull();
    expect(addAnnotation).toHaveBeenCalledTimes(1);
    expect(addAnnotation).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: AnnotationKind.RULER,
        anchorPoint: start,
        waypoints: [middle],
        endPoint: end,
        mapIndex: 0
      })
    );
    // Drawing clicks never select features or reach the embedding app.
    expect(onLayerClick).not.toHaveBeenCalled();
    expect(hostOnClick).not.toHaveBeenCalled();
  });

  test('adds the ruler on the click that reaches the most points it can keep', () => {
    const points = Array.from(
      {length: MAX_RULER_DRAFT_POINTS - 1},
      (_, i) => [start[0], start[1] + i / 1000] as [number, number]
    );
    const {map, click, addAnnotation} = setupDrawing(points);
    click(end);
    expect(map.state.rulerDraft).toBeNull();
    expect(addAnnotation).toHaveBeenCalledTimes(1);
    const [ruler] = addAnnotation.mock.calls[0];
    expect(ruler.anchorPoint).toEqual(points[0]);
    expect(ruler.waypoints).toEqual(points.slice(1));
    expect(ruler.endPoint).toEqual(end);
  });

  test('a map that turns read-only drops its draft and adds no ruler', () => {
    const {map, click, addAnnotation} = setupDrawing([start, middle]);
    const prevProps = map.props;
    const prevState = map.state;
    map.props = {...map.props, readOnly: true};
    click(end);
    map._finishRulerDraft();
    expect(addAnnotation).not.toHaveBeenCalled();
    map.componentDidUpdate(prevProps, prevState);
    expect(map.state.rulerDraft).toBeNull();
  });

  test('starting a ruler on one map cancels the one drawn on the other', () => {
    const left = setupDrawing(null);
    const right = setupDrawing(null, {index: 1});
    left.measureFrom(start);
    expect(left.map.state.rulerDraft).toEqual([start]);
    right.measureFrom(end);
    expect(right.map.state.rulerDraft).toEqual([end]);
    expect(left.map.state.rulerDraft).toBeNull();
    right.map._cancelRulerDraft();
    right.map.componentWillUnmount();
  });

  test('a right-click or click in the sky of a tilted map places no point', () => {
    const tilted = {...mapState, pitch: 80};
    const sky = new WebMercatorViewport(tilted).unproject([200, 2]) as [number, number];
    const {map, measureFrom, click} = setupDrawing(null, {mapState: tilted});
    measureFrom(sky);
    expect(map.state.rulerDraft).toEqual([]);
    click(sky);
    expect(map.state.rulerDraft).toEqual([]);
    map._cancelRulerDraft();
    map.componentWillUnmount();
  });

  test.each([[['mapDraw']], [['mapDraw', 'annotation']]])(
    'measuring with %j on leaves only annotations on',
    active => {
      const mapControls: Record<string, any> = {...INITIAL_UI_STATE.mapControls};
      active.forEach(id => (mapControls[id] = {...mapControls[id], active: true}));
      const {map, measureFrom, toggleMapControl} = setupDrawing(null, {mapControls});
      measureFrom(start);
      // Draw on Map's editor would take the same clicks.
      const uiState = toggleMapControl.mock.calls.reduce(
        (state, [panelId, index]) =>
          uiStateUpdaters.toggleMapControlUpdater(state, {payload: {panelId, index}}),
        {...INITIAL_UI_STATE, mapControls}
      );
      expect(uiState.mapControls.mapDraw.active).toBe(false);
      expect(uiState.mapControls.annotation.active).toBe(true);
      expect(map.state.rulerDraft).toEqual([start]);
    }
  );

  test('opening Draw on Map cancels the ruler being drawn', () => {
    const {map, addAnnotation} = setupDrawing([start, middle]);
    const prevProps = map.props;
    map.props = {
      ...map.props,
      mapControls: {
        ...map.props.mapControls,
        mapDraw: {...map.props.mapControls.mapDraw, active: true}
      }
    };
    map.componentDidUpdate(prevProps, map.state);
    expect(map.state.rulerDraft).toBeNull();
    expect(addAnnotation).not.toHaveBeenCalled();
  });

  test.each(['annotation', 'chart', 'effect'])(
    'toggling %s closes annotations and cancels the ruler being drawn',
    panelId => {
      const toggle = (state: any, id: string) =>
        uiStateUpdaters.toggleMapControlUpdater(state, {payload: {panelId: id, index: 0}});
      const measuring = toggle(INITIAL_UI_STATE, 'annotation');
      const {map, click, addAnnotation} = setupDrawing([start, middle], {
        mapControls: measuring.mapControls
      });
      const prevProps = map.props;
      map.props = {...map.props, mapControls: toggle(measuring, panelId).mapControls};
      map.componentDidUpdate(prevProps, map.state);
      expect(map.state.rulerDraft).toBeNull();
      click(end);
      expect(map.state.rulerDraft).toBeNull();
      expect(addAnnotation).not.toHaveBeenCalled();
    }
  );

  test('opening the legend keeps the ruler being drawn', () => {
    const toggle = (state: any, id: string) =>
      uiStateUpdaters.toggleMapControlUpdater(state, {payload: {panelId: id, index: 0}});
    const measuring = toggle(INITIAL_UI_STATE, 'annotation');
    const {map} = setupDrawing([start, middle], {mapControls: measuring.mapControls});
    const prevProps = map.props;
    map.props = {...map.props, mapControls: toggle(measuring, 'mapLegend').mapControls};
    map.componentDidUpdate(prevProps, map.state);
    expect(map.state.rulerDraft).toEqual([start, middle]);
  });

  test('finishing with only the first point adds nothing', () => {
    const {map, click, addAnnotation} = setupDrawing([start]);
    click(start);
    expect(map.state.rulerDraft).toBeNull();
    expect(addAnnotation).not.toHaveBeenCalled();
  });

  /** Screen points every 3 px along straight lines through the given map points. */
  function strokeThrough(...lngLats: [number, number][]): [number, number][] {
    const corners = lngLats.map(lngLat => viewport.project(lngLat) as [number, number]);
    return corners.slice(1).flatMap(([x, y], i) => {
      const [x0, y0] = corners[i];
      const steps = Math.max(1, Math.round(Math.hypot(x - x0, y - y0) / 3));
      return Array.from({length: steps + (i === 0 ? 1 : 0)}, (_, k) => {
        const t = (k + (i === 0 ? 0 : 1)) / steps;
        return [x0 + (x - x0) * t, y0 + (y - y0) * t] as [number, number];
      });
    });
  }

  test('a drag while measuring draws the rest of the ruler and adds it smoothed', () => {
    const {map, deckProps, addAnnotation} = setupDrawing([start]);
    // The map holds still under the drag.
    expect(deckProps().controller.dragPan).toBe(false);
    const path = strokeThrough(start, middle, end);
    deckProps().onDragStart({x: path[0][0], y: path[0][1]}, {srcEvent: {}});
    path.slice(1, -1).forEach(([x, y]) => deckProps().onDrag({x, y}, {srcEvent: {}}));
    expect(map.state.rulerStroke.length).toBeGreaterThan(2);
    expect(deckProps().controller.scrollZoom).toBe(false);
    const [x, y] = path[path.length - 1];
    deckProps().onDragEnd({x, y}, {srcEvent: {}});

    expect(map.state.rulerDraft).toBeNull();
    expect(map.state.rulerStroke).toBeNull();
    expect(addAnnotation).toHaveBeenCalledTimes(1);
    const [ruler] = addAnnotation.mock.calls[0];
    // The stroke starts on the placed point, so it continues from there.
    expect(ruler.anchorPoint).toEqual(start);
    expect(ruler.waypoints).toHaveLength(1);
    const [bend] = ruler.waypoints;
    expect(Math.hypot(bend[0] - middle[0], bend[1] - middle[1])).toBeLessThan(0.01);
    expect(Math.hypot(ruler.endPoint[0] - end[0], ruler.endPoint[1] - end[1])).toBeLessThan(0.01);
    expect(ruler.smoothing).toBe(DEFAULT_RULER_SMOOTHING);
    map.componentWillUnmount();
  });

  test('a drag that is a click, rotates, leaves the map or meets Esc draws nothing', () => {
    const {map, drag, deckProps, addAnnotation} = setupDrawing([start]);
    const [x, y] = viewport.project(end);
    const path = strokeThrough(start, end);

    // A press that barely moves is left to the click it also makes.
    drag([
      [x, y],
      [x + 4, y + 4]
    ]);
    // A modified or right-button drag rotates the map.
    drag(path, {srcEvent: {shiftKey: true}});
    drag(path, {srcEvent: {}, rightButton: true});
    // Leaving the map drops the stroke.
    drag([...path, [-5, y], path[path.length - 1]]);
    // Esc drops the stroke being dragged but keeps the placed points.
    deckProps().onDragStart({x: path[0][0], y: path[0][1]}, {srcEvent: {}});
    deckProps().onDrag({x: path[5][0], y: path[5][1]}, {srcEvent: {}});
    map._removeLastRulerDraftPoint();
    expect(map.state.rulerStroke).toBeNull();
    deckProps().onDragEnd({x, y}, {srcEvent: {}});

    expect(addAnnotation).not.toHaveBeenCalled();
    expect(map.state.rulerDraft).toEqual([start]);
    map._cancelRulerDraft();
    map.componentWillUnmount();
  });

  test('a flick that stays within a click of where it was pressed draws nothing', () => {
    const {map, deckProps, addAnnotation} = setupDrawing([start]);
    const [x, y] = viewport.project(end);
    // deck.gl starts the drag 6 px from the press; the pointer then flicks back past it.
    // Every position stays under 9 px from the press, so deck.gl also reports a click.
    deckProps().onDragStart({x: x + 6, y}, {srcEvent: {}, deltaX: 6, deltaY: 0});
    deckProps().onDrag({x: x - 5, y}, {srcEvent: {}, deltaX: -5, deltaY: 0});
    deckProps().onDragEnd({x: x - 5, y}, {srcEvent: {}, deltaX: -5, deltaY: 0});
    expect(addAnnotation).not.toHaveBeenCalled();
    expect(map.state.rulerDraft).toEqual([start]);
    map._cancelRulerDraft();
    map.componentWillUnmount();
  });

  test('drags pan the map and reach the embedding app when not measuring', () => {
    const onDragStart = jest.fn();
    const {deckProps} = setupDrawing(null, {deckGlProps: {onDragStart}});
    expect(deckProps().controller.dragPan).toBeUndefined();
    expect(deckProps().onDragStart).toBe(onDragStart);
  });

  test('turns double-click zoom off and shows a crosshair only while drawing', () => {
    const drawing = setupDrawing([start]).deckProps();
    expect(drawing.controller.doubleClickZoom).toBe(false);
    expect(drawing.getCursor({isDragging: false})).toBe('crosshair');
    expect(drawing.getCursor({isDragging: true})).toBe('crosshair');

    const idle = setupDrawing(null).deckProps();
    expect(idle.controller.doubleClickZoom).toBe(true);
    expect(idle.getCursor({isDragging: false})).toBe('grab');
  });
});

describe('double-click zoom', () => {
  function getController(
    controller: boolean | {doubleClickZoom?: boolean} | undefined,
    isDrawing = false,
    isInteractive = true
  ) {
    const map = new MapContainer({
      index: 0,
      mapState: {...INITIAL_MAP_STATE, width: 400, height: 300},
      mapStyle: INITIAL_MAP_STYLE,
      visState: {
        ...INITIAL_VIS_STATE,
        editor: {...INITIAL_VIS_STATE.editor, mode: EDITOR_MODES.DRAW_POLYGON}
      },
      mapControls: {...INITIAL_UI_STATE.mapControls, mapDraw: {active: isDrawing}},
      visStateActions: {},
      generateDeckGLLayers: () => [],
      deckGlProps: {controller}
    });

    const overlay = map._renderDeckOverlay([], {primaryMap: true, isInteractive});
    const deck = React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>;
    return deck.props.controller;
  }

  test('honors an explicit zoom opt-out without disabling the map controller', () => {
    expect(getController({doubleClickZoom: false}).doubleClickZoom).toBe(false);
  });

  test.each([undefined, {}, true, false])(
    'preserves default zoom for a controller setting of %j without a zoom opt-out',
    controller => {
      expect(getController(controller).doubleClickZoom).toBe(true);
    }
  );

  test('keeps zoom disabled while drawing even when the embedder enables it', () => {
    expect(getController({doubleClickZoom: true}, true).doubleClickZoom).toBe(false);
  });

  test('keeps passive maps non-interactive even when the embedder enables zoom', () => {
    expect(getController({doubleClickZoom: true}, false, false)).toBe(false);
  });
});

describe('embedding app clicks', () => {
  function setupClick(isDrawing = false, hostOnClick = jest.fn(), isInteractive = true) {
    const onLayerClick = jest.fn();
    const map = new MapContainer({
      index: 0,
      mapState: {...INITIAL_MAP_STATE, width: 400, height: 300},
      mapStyle: INITIAL_MAP_STYLE,
      visState: {
        ...INITIAL_VIS_STATE,
        editor: {...INITIAL_VIS_STATE.editor, mode: EDITOR_MODES.DRAW_POLYGON}
      },
      mapControls: {...INITIAL_UI_STATE.mapControls, mapDraw: {active: isDrawing}},
      visStateActions: {onLayerClick},
      generateDeckGLLayers: () => [],
      deckGlProps: {onClick: hostOnClick}
    });
    const overlay = map._renderDeckOverlay([], {primaryMap: true, isInteractive});
    const deck = React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>;
    return {click: deck.props.onClick, onLayerClick, hostOnClick};
  }

  const feature = {
    picked: true,
    object: {type: 'Feature', geometry: {type: 'Point', coordinates: [10, 20]}}
  };

  test('forwards repeated feature clicks after Kepler handles selection', () => {
    const calls: string[] = [];
    const {click, hostOnClick, onLayerClick} = setupClick(
      false,
      jest.fn(() => calls.push('host'))
    );
    onLayerClick.mockImplementation(() => calls.push('selection'));
    const firstEvent = {srcEvent: {}};
    const repeatEvent = {srcEvent: {}};
    click(feature, firstEvent);
    click(feature, repeatEvent);

    expect(calls).toEqual(['selection', 'host', 'selection', 'host']);
    expect(onLayerClick.mock.calls).toEqual([[feature], [feature]]);
    expect(hostOnClick.mock.calls).toEqual([
      [feature, firstEvent],
      [feature, repeatEvent]
    ]);
  });

  test('keeps feature clicks consumed by drawing out of the embedder callback', () => {
    const {click, hostOnClick, onLayerClick} = setupClick(true);
    const event = {srcEvent: {}};
    click(feature, event);

    expect(onLayerClick).toHaveBeenCalledWith(null, event);
    expect(hostOnClick).not.toHaveBeenCalled();
  });

  test('does not forward clicks from a non-interactive overlay', () => {
    const {click, hostOnClick} = setupClick(false, jest.fn(), false);
    click(feature, {srcEvent: {}});
    expect(hostOnClick).not.toHaveBeenCalled();
  });
});

describe('Draw on Map click timing', () => {
  const A = [1, 1];
  const B = [9, 1];
  const C = [9, 9];
  const D = [1, 9];
  let cleanup: () => void;

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    cleanup?.();
    jest.useRealTimers();
  });

  function setupDrawing(
    editorMode = EDITOR_MODES.DRAW_POLYGON,
    bitmapEditing = false,
    pickWorldPosition?: (xy: [number, number]) => number[] | null
  ) {
    const element = document.createElement('div');
    document.body.appendChild(element);
    // Use deck's real recognizers: calling a mode's handleClick directly would
    // miss delayed/cancelled clicks between pointer-up and the editor.
    const eventManager = (Deck.prototype as any)._createEventManager.call(
      {props: {}, _onEvent: jest.fn(), _onPointerDown: jest.fn(), _onPointerMove: jest.fn()},
      element
    );
    const onViewStateChange = jest.fn();
    const Controller = new MapView().ControllerType;
    const controller = new Controller({
      eventManager,
      timeline: new Timeline(),
      makeViewport: props => new WebMercatorViewport(props),
      onViewStateChange,
      onStateChange: jest.fn()
    });
    const controllerProps = {
      id: 'map',
      x: 0,
      y: 0,
      width: 400,
      height: 400,
      longitude: 0,
      latitude: 0,
      zoom: 2
    };
    controller.setProps({...controllerProps, doubleClickZoom: false});
    onViewStateChange.mockClear();
    const onSetFeatures = jest.fn();
    const onApplyPolygonFilterAll = jest.fn();
    const setSelectedFeature = jest.fn();
    const layer: any = getEditorLayer({
      editorMenuActive: true,
      editor: {...INITIAL_VIS_STATE.editor, mode: editorMode},
      onSetFeatures,
      onApplyPolygonFilterAll,
      pickWorldPosition,
      setSelectedFeature,
      featureCollection: {type: 'FeatureCollection', features: []},
      selectedFeatureIndexes: [],
      viewport: new WebMercatorViewport(controllerProps) as any
    });
    // Only GPU initialization/picking is stubbed. Event registration, routing,
    // mode edits and the map controller run as they do in the application.
    layer.context = {deck: {eventManager}};
    jest.spyOn(layer, 'getCurrentLayer').mockReturnValue(layer);
    jest.spyOn(layer as EditableGeoJsonLayer, 'setState').mockImplementation(state => {
      layer.state = {...layer.state, ...state};
    });
    jest.spyOn(layer, 'setNeedsUpdate').mockImplementation(() => undefined);
    jest
      .spyOn(layer as EditableGeoJsonLayer, 'getMapCoords')
      .mockImplementation(coords => coords.map(n => n / 10));
    const modeProps = () => layer.getModeProps(layer.props);
    const getPicks = jest
      .spyOn(layer as EditableGeoJsonLayer, 'getPicks')
      .mockImplementation(coords => {
        const [x, y] = coords.map(n => n / 10);
        return layer
          .getActiveMode()
          .getGuides(modeProps())
          .features.filter(
            f =>
              f.properties.guideType === 'editHandle' &&
              Math.hypot(f.geometry.coordinates[0] - x, f.geometry.coordinates[1] - y) < 0.5
          )
          .map(object => ({object, isGuide: true}));
      });
    layer.initializeState();
    layer.state.mode = new layer.props.mode();
    let bitmapEditor: any;
    if (bitmapEditing) {
      const bitmap = new BitmapOverlayLayer({id: 'drawing-bitmap', dataId: 'drawing-bitmap-data'});
      bitmap.updateLayerVisConfig({editBounds: true});
      bitmapEditor = bitmap
        .renderLayer({
          data: {imageUrl: 'image.png', bounds: [20, 20, 30, 30]},
          mapState: {},
          visible: true
        })
        .find(candidate => candidate.id === `${bitmap.id}-edit`);
      bitmapEditor.context = {deck: {eventManager}};
      jest.spyOn(bitmapEditor, 'getCurrentLayer').mockReturnValue(bitmapEditor);
      jest.spyOn(bitmapEditor as EditableGeoJsonLayer, 'setState').mockImplementation(state => {
        bitmapEditor.state = {...bitmapEditor.state, ...state};
      });
      jest.spyOn(bitmapEditor, 'setNeedsUpdate').mockImplementation(() => undefined);
      jest
        .spyOn(bitmapEditor as EditableGeoJsonLayer, 'getMapCoords')
        .mockImplementation(coords => coords.map(n => n / 10));
      jest.spyOn(bitmapEditor, 'getPicks').mockReturnValue([]);
      bitmapEditor.initializeState();
      bitmapEditor.state.mode = bitmapEditor.props.mode;
    }
    let finalized = false;
    const finalize = () => {
      if (!finalized) layer.finalizeState();
      finalized = true;
    };
    cleanup = () => {
      finalize();
      bitmapEditor?.finalizeState();
      controller.finalize();
      eventManager.destroy();
      element.remove();
    };
    const pointer = (type: string, coords: number[], pointerType = 'mouse') => {
      const [clientX, clientY] = coords.map(n => n * 10);
      const event = new MouseEvent(type, {
        bubbles: true,
        clientX,
        clientY,
        button: 0,
        buttons: type === 'pointerdown' ? 1 : 0
      });
      Object.defineProperties(event, {pointerId: {value: 1}, pointerType: {value: pointerType}});
      element.dispatchEvent(event);
    };
    const click = (coords: number[], pointerType = 'mouse') => {
      pointer('pointerdown', coords, pointerType);
      jest.advanceTimersByTime(10);
      pointer('pointerup', coords, pointerType);
    };
    return {
      click,
      pointer,
      layer,
      getPicks,
      onSetFeatures,
      onApplyPolygonFilterAll,
      setSelectedFeature,
      onViewStateChange,
      finalize,
      setDrawing: (drawing: boolean) => {
        controller.setProps({...controllerProps, doubleClickZoom: !drawing});
        layer.state.mode = drawing ? new layer.props.mode() : new ViewMode();
      },
      guides: () => layer.getActiveMode().getGuides(modeProps()).features
    };
  }

  test.each(['mouse', 'touch'])('commits each %s vertex before the cursor moves', pointerType => {
    const {click, pointer, guides, onViewStateChange} = setupDrawing();
    click(A, pointerType);
    click(B, pointerType);
    pointer('mousemove', C);
    expect(
      guides()
        .filter(f => f.properties.guideType === 'editHandle')
        .map(f => f.geometry.coordinates)
    ).toEqual([A, B]);
    expect(guides()[0].geometry.coordinates).toEqual([A, B, C]);
    expect(onViewStateChange).not.toHaveBeenCalled();
  });

  test('preserves the last vertex when closing at the first point within 300 ms', () => {
    const {click, onSetFeatures} = setupDrawing();
    [A, B, C, D, A].forEach(coords => click(coords));
    expect(onSetFeatures).toHaveBeenCalledTimes(1);
    expect(onSetFeatures.mock.calls[0][0][0].geometry.coordinates).toEqual([[A, B, C, D, A]]);
    jest.advanceTimersByTime(350);
    expect(onSetFeatures).toHaveBeenCalledTimes(1);
  });

  test('commits and finishes a polygon while bitmap bounds editing is active', () => {
    const {click, guides, getPicks, onSetFeatures, onViewStateChange} = setupDrawing(
      EDITOR_MODES.DRAW_POLYGON,
      true
    );
    click(A);
    click(B);
    expect(
      guides()
        .filter(f => f.properties.guideType === 'editHandle')
        .map(f => f.geometry.coordinates)
    ).toEqual([A, B]);
    getPicks.mockReturnValue([]);
    click(C);
    click(D);
    jest.advanceTimersByTime(100);
    click(D);
    expect(onSetFeatures).toHaveBeenCalledTimes(1);
    expect(onSetFeatures.mock.calls[0][0][0].geometry.coordinates).toEqual([[A, B, C, D, A]]);
    expect(onViewStateChange).not.toHaveBeenCalled();
  });

  test.each([EDITOR_MODES.DRAW_POLYGON, EDITOR_MODES.DRAW_LINESTRING])(
    'double-click finishes %s with its final vertex before handles have rendered',
    editorMode => {
      const {click, getPicks, onSetFeatures, onViewStateChange} = setupDrawing(editorMode);
      getPicks.mockReturnValue([]);
      [A, B, C, D].forEach(coords => click(coords));
      jest.advanceTimersByTime(100);
      click(D);
      expect(onSetFeatures).toHaveBeenCalledTimes(1);
      expect(onSetFeatures.mock.calls[0][0][0].geometry.coordinates).toEqual(
        editorMode === EDITOR_MODES.DRAW_POLYGON ? [[A, B, C, D, A]] : [A, B, C, D]
      );
      jest.advanceTimersByTime(350);
      expect(onSetFeatures).toHaveBeenCalledTimes(1);
      expect(onViewStateChange).not.toHaveBeenCalled();
    }
  );

  test('commits a point at the picked XYZ and falls back to the original ground point', () => {
    const pickWorldPosition = jest
      .fn()
      .mockReturnValueOnce([2, 3, 48])
      .mockReturnValueOnce([9, 2, 0])
      .mockReturnValueOnce(null)
      .mockReturnValueOnce([0, 0, NaN]);
    const {click, pointer, onSetFeatures} = setupDrawing(
      EDITOR_MODES.DRAW_POINT,
      false,
      pickWorldPosition
    );
    pointer('mousemove', A);
    expect(pickWorldPosition).not.toHaveBeenCalled();
    [A, B, C, D].forEach(coords => click(coords));
    expect(pickWorldPosition).toHaveBeenNthCalledWith(1, [10, 10]);
    expect(onSetFeatures.mock.calls.map(([features]) => features[0].geometry.coordinates)).toEqual([
      [2, 3, 48],
      B,
      C,
      D
    ]);
  });

  test('retains distinct clicked elevations on a completed line without picking during hover or finish', () => {
    const first = [2, 3, 20];
    const last = [7, 8, 75];
    const pickWorldPosition = jest
      .fn()
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(last);
    const {click, pointer, getPicks, onSetFeatures} = setupDrawing(
      EDITOR_MODES.DRAW_LINESTRING,
      false,
      pickWorldPosition
    );
    getPicks.mockReturnValue([]);
    click(A);
    pointer('mousemove', B);
    click(B);
    click(C);
    jest.advanceTimersByTime(100);
    click(C);
    expect(pickWorldPosition).toHaveBeenCalledTimes(3);
    expect(onSetFeatures).toHaveBeenCalledTimes(1);
    expect(onSetFeatures.mock.calls[0][0][0].geometry.coordinates).toEqual([first, B, last]);
  });

  test('polygon clicks never pick elevation', () => {
    const pickWorldPosition = jest.fn().mockReturnValue([2, 3, 48]);
    const {click, onSetFeatures} = setupDrawing(
      EDITOR_MODES.DRAW_POLYGON,
      false,
      pickWorldPosition
    );
    [A, B, C, A].forEach(coords => click(coords));
    expect(pickWorldPosition).not.toHaveBeenCalled();
    expect(onSetFeatures.mock.calls[0][0][0].geometry.coordinates).toEqual([[A, B, C, A]]);
  });

  test('dragging a lasso traces the cursor and applies it as a filter on release', () => {
    const {
      pointer,
      guides,
      onSetFeatures,
      onApplyPolygonFilterAll,
      setSelectedFeature,
      onViewStateChange
    } = setupDrawing(EDITOR_MODES.DRAW_LASSO);
    pointer('pointerdown', A);
    jest.advanceTimersByTime(10);
    // The drag starts once the pointer passes the pan threshold, at B.
    [B, C, D, A].forEach(coords => {
      pointer('pointermove', coords);
      jest.advanceTimersByTime(10);
    });
    expect(guides()[0].geometry.coordinates).toEqual([[B, C, D, A, A, B]]);
    expect(onSetFeatures).not.toHaveBeenCalled();

    pointer('pointerup', A);
    expect(onSetFeatures).toHaveBeenCalledTimes(1);
    const [lasso] = onSetFeatures.mock.calls[0][0];
    expect(lasso.geometry.coordinates[0]).toHaveLength(5);
    expect(new Set(lasso.geometry.coordinates[0].map(String))).toEqual(
      new Set([A, B, C, D].map(String))
    );
    expect(lasso.properties).toMatchObject({shape: 'Lasso', isClosed: true});
    expect(onApplyPolygonFilterAll).toHaveBeenCalledWith(lasso);
    expect(setSelectedFeature).not.toHaveBeenCalled();
    expect(onViewStateChange).not.toHaveBeenCalled();
  });

  test('clicking with the lasso does not add a shape', () => {
    const {click, onSetFeatures} = setupDrawing(EDITOR_MODES.DRAW_LASSO);
    [A, B, C, D].forEach(coords => click(coords));
    jest.advanceTimersByTime(350);
    expect(onSetFeatures).not.toHaveBeenCalled();
  });

  test('double-clicking before a polygon has three vertices does not finish or duplicate it', () => {
    const {click, guides, onSetFeatures} = setupDrawing();
    click(A);
    click(A);
    expect(guides().filter(f => f.properties.guideType === 'editHandle')).toHaveLength(1);
    expect(onSetFeatures).not.toHaveBeenCalled();
  });

  test('restores normal double-click zoom after drawing and after removing the editor', () => {
    const {click, setDrawing, finalize, onViewStateChange} = setupDrawing();
    setDrawing(false);
    for (const removeEditor of [false, true]) {
      if (removeEditor) finalize();
      onViewStateChange.mockClear();
      click(A);
      jest.advanceTimersByTime(100);
      click(A);
      jest.advanceTimersByTime(350);
      expect(onViewStateChange).toHaveBeenCalledTimes(1);
      expect(onViewStateChange.mock.calls[0][0].viewState.zoom).toBe(3);
    }
  });

  test('responds immediately when drawing is enabled again on the same map', () => {
    const {click, setDrawing, guides} = setupDrawing();
    setDrawing(false);
    click(A);
    jest.advanceTimersByTime(350);
    setDrawing(true);
    click(B);
    expect(
      guides()
        .filter(f => f.properties.guideType === 'editHandle')
        .map(f => f.geometry.coordinates)
    ).toEqual([B]);
  });
});

test('sketch depth picking queries only visible, pickable surfaces', () => {
  const container = new MapContainer({});
  const pickObject = jest.fn().mockReturnValue({coordinate: [1, 2, 35]});
  const getLayers = jest.fn().mockReturnValue([
    {id: 'flat', props: {visible: true, pickable: true}},
    {id: 'roof', props: {visible: true, pickable: true, extruded: true}},
    {id: 'hidden-roof', props: {visible: false, pickable: true, extruded: true}},
    {id: 'disabled-roof', props: {visible: true, pickable: false, extruded: true}}
  ]);
  container._deck = {layerManager: {getLayers}, pickObject};

  expect(container._pickSketchWorldPosition([10, 20])).toEqual([1, 2, 35]);
  expect(pickObject).toHaveBeenCalledWith({
    x: 10,
    y: 20,
    radius: 0,
    unproject3D: true,
    layerIds: ['roof']
  });
  getLayers.mockReturnValue([{id: 'flat', props: {visible: true, pickable: true}}]);
  expect(container._pickSketchWorldPosition([10, 20])).toBeNull();
  expect(pickObject).toHaveBeenCalledTimes(1);
});

describe('camera tour path dragging', () => {
  const camera = {longitude: 10, latitude: 20, zoom: 6, bearing: 30, pitch: 45};
  const tour: CameraTour = {
    stops: [
      {id: 'home', name: 'Home', camera, holdDurationMs: 1000, travelDurationMs: 2000},
      {
        id: 'work',
        name: 'Work',
        camera: {...camera, longitude: 50},
        holdDurationMs: 3000,
        travelDurationMs: 0
      }
    ]
  };

  function setupPath(index = 0) {
    const commit = jest.fn();
    let props: any = {
      index,
      mapState: {...INITIAL_MAP_STATE, width: 500, height: 400},
      mapStyle: INITIAL_MAP_STYLE,
      mapControls: {...INITIAL_UI_STATE.mapControls, cameraTourPath: {show: true}},
      visState: {...INITIAL_VIS_STATE, cameraTour: tour},
      visStateActions: {setCameraTour: commit, onLayerHover: jest.fn()},
      uiStateActions: {setMapControlSettings: jest.fn(), toggleSidePanel: jest.fn()},
      mapStateActions: {updateMap: jest.fn()},
      generateDeckGLLayers: () => []
    };
    const ref = createRef<any>();
    const view = render(<MapContainer {...props} ref={ref} />);
    const update = (patch: any) => {
      props = {...props, ...patch};
      view.rerender(<MapContainer {...props} ref={ref} />);
    };
    commit.mockImplementation(cameraTour => {
      update({visState: {...props.visState, cameraTour}});
    });
    const deckProps = (isInteractive = true) =>
      (
        React.Children.toArray(
          ref.current._renderDeckOverlay([], {primaryMap: index === 0, isInteractive}).props
            .children
        )[0] as React.ReactElement<any>
      ).props;
    const layers = (isInteractive = true) =>
      deckProps(isInteractive).layers.filter(layer => layer.id.startsWith('camera-tour-path-'));
    const handles = () => layers()[1].props;
    const event = {rightButton: false, stopPropagation: jest.fn()};
    const picked = {object: {id: 'home'}, coordinate: [10, 20]};
    return {commit, update, deckProps, layers, handles, event, picked, ref, props: () => props};
  }

  test('animation settings open the requested camera stop through the existing selection request', () => {
    const {ref, props} = setupPath();
    act(() => ref.current._editCameraTour('work'));
    expect(props().uiStateActions.setMapControlSettings).toHaveBeenCalledWith('cameraTour', {
      selection: {stopId: 'work'}
    });
    expect(props().uiStateActions.toggleSidePanel).toHaveBeenCalledWith('interaction');
    props().uiStateActions.setMapControlSettings.mockClear();
    act(() => ref.current._editCameraTour());
    expect(props().uiStateActions.setMapControlSettings).not.toHaveBeenCalled();
  });

  test.each([0, 1])(
    'edits selected stop zoom in pane %s without changing other camera fields',
    index => {
      const {commit, handles, event, picked, ref, update, props} = setupPath(index);
      act(() => {
        act(() => {
          handles().onClick(picked, event);
        });
      });
      act(() => {
        ref.current._onCameraTourZoomChange(7.5);
      });
      expect(commit).toHaveBeenLastCalledWith({
        ...tour,
        stops: [{...tour.stops[0], camera: {...camera, zoom: 7.5}}, tour.stops[1]]
      });
      expect(props().mapStateActions.updateMap).not.toHaveBeenCalled();
      commit.mockClear();
      act(() => {
        ref.current._onCameraTourZoomChange(NaN);
      });
      expect(commit).not.toHaveBeenCalled();
      update({readOnly: true});
      act(() => {
        ref.current._onCameraTourZoomChange(8);
      });
      expect(commit).not.toHaveBeenCalled();
    }
  );

  test('renders the zoom editor outside deck gestures and hides it for passive or removed stops', () => {
    const {ref, handles, picked, event, update, props} = setupPath();
    const control = (isInteractive = true) =>
      React.Children.toArray(
        ref.current._renderDeckOverlay([], {primaryMap: true, isInteractive}).props.children
      )[1] as React.ReactElement<any> | undefined;
    expect(control()).toBeUndefined();
    act(() => {
      handles().onClick(picked, event);
    });
    expect(control()?.props.stop.id).toBe('home');
    expect(control(false)).toBeUndefined();
    act(() => {
      control()?.props.onClose();
    });
    expect(control()).toBeUndefined();
    act(() => {
      handles().onClick(picked, event);
    });
    update({visState: {...props().visState, cameraTour: {stops: [tour.stops[1]]}}});
    expect(control()).toBeUndefined();
  });

  test.each([0, 1])(
    'drags a stop in map %s and redraws the path without changing other settings',
    index => {
      const {commit, layers, handles, picked, event} = setupPath(index);
      expect(layers().map(layer => layer.props.pickable)).toEqual([false, true, false]);
      act(() => {
        expect(handles().onDragStart(picked, event)).toBe(true);
      });
      expect(event.stopPropagation).toHaveBeenCalledTimes(1);
      expect(commit).not.toHaveBeenCalled();
      act(() => {
        expect(handles().onDrag({...picked, coordinate: [15, 25]}, event)).toBe(true);
      });
      expect(commit).toHaveBeenLastCalledWith({
        stops: [{...tour.stops[0], camera: {...camera, longitude: 15, latitude: 25}}, tour.stops[1]]
      });
      expect(layers()[0].props.data).toEqual([
        {
          path: [
            [15, 25],
            [50, 20]
          ]
        }
      ]);
      expect(layers()[2].props.data[0].position).toEqual([15, 25]);
      act(() => {
        expect(handles().onDragEnd({...picked, coordinate: [16, 26]}, event)).toBe(true);
      });
      expect(commit.mock.lastCall[0].stops[0].camera).toEqual({
        ...camera,
        longitude: 16,
        latitude: 26
      });
      expect(event.stopPropagation).toHaveBeenCalledTimes(3);
      expect(handles().onDrag({...picked, coordinate: [17, 27]}, event)).toBe(false);
      expect(commit).toHaveBeenCalledTimes(2);
      expect(tour.stops[0].camera).toEqual(camera);
    }
  );

  test.each([0, 1])(
    'clicking a stop in map %s opens its editor without changing the tour',
    index => {
      const {handles, event, props, commit} = setupPath(index);
      const actions = props().uiStateActions;
      const picked = {object: {id: 'work'}, index: 0};
      act(() => {
        expect(handles().onClick(picked, event)).toBe(true);
      });
      expect(actions.setMapControlSettings).toHaveBeenLastCalledWith('cameraTour', {
        selection: {stopId: 'work'}
      });
      expect(actions.toggleSidePanel).toHaveBeenLastCalledWith('interaction');
      const firstRequest = actions.setMapControlSettings.mock.lastCall[1].selection;
      act(() => {
        handles().onClick(picked, event);
      });
      expect(actions.setMapControlSettings.mock.lastCall[1].selection).not.toBe(firstRequest);
      expect(commit).not.toHaveBeenCalled();
    }
  );

  test('ignores missing stops and right-button clicks', () => {
    const {handles, event, picked, props} = setupPath();
    handles().onClick({object: {id: 'removed'}}, event);
    handles().onClick({object: undefined}, event);
    handles().onClick(picked, {...event, rightButton: true});
    expect(props().uiStateActions.setMapControlSettings).not.toHaveBeenCalled();
    expect(props().uiStateActions.toggleSidePanel).not.toHaveBeenCalled();
  });

  test.each([0, 1])('bitmap alignment takes priority over stop selection in map %s', index => {
    const {deckProps, update, props, picked, event, commit} = setupPath(index);
    const align = jest.fn();
    const bitmap = {
      id: 'image',
      type: 'bitmap',
      alignWaitingForMap: true,
      config: {isVisible: true},
      onAlignMapClick: align
    };
    update({visState: {...props().visState, layers: [bitmap]}});
    const clickPoint = () => {
      const rendered = deckProps();
      const deck = {
        layerManager: {},
        widgetManager: {onEvent: jest.fn()},
        props: rendered
      };
      (Deck.prototype as any)._dispatchPickingEvent.call(
        deck,
        {...picked, layer: rendered.layers.find(layer => layer.id === 'camera-tour-path-stops')},
        {...event, type: 'click', srcEvent: {button: 0}}
      );
    };
    act(clickPoint);
    expect(align).toHaveBeenCalledWith(picked.coordinate);
    expect(props().mapStateActions.updateMap).toHaveBeenCalledWith({}, index);
    expect(props().uiStateActions.setMapControlSettings).not.toHaveBeenCalled();
    expect(props().uiStateActions.toggleSidePanel).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    update({visState: {...props().visState, layers: [{...bitmap, alignWaitingForMap: false}]}});
    act(clickPoint);
    expect(align).toHaveBeenCalledTimes(1);
    expect(props().uiStateActions.setMapControlSettings).toHaveBeenCalledWith('cameraTour', {
      selection: {stopId: 'home'}
    });
    expect(props().uiStateActions.toggleSidePanel).toHaveBeenCalledWith('interaction');
  });

  test('point hover clears the previous dataset hover and continues through leave and reentry', () => {
    jest.useFakeTimers();
    try {
      const {deckProps, layers, props} = setupPath();
      const dataLayer = new ScatterplotLayer({id: 'dataset', data: [], pickable: true});
      const pointLayer = layers()[1];
      const dataHover = {layer: dataLayer, picked: true, object: {name: 'old feature'}};
      const dataLeave = {layer: dataLayer, picked: false, object: null};
      const pointHover = {layer: pointLayer, picked: true, object: {id: 'home'}};
      const pointLeave = {layer: pointLayer, picked: false, object: null};
      const deck = {
        cursorState: {},
        widgetManager: {onHover: jest.fn()},
        props: deckProps()
      };
      const hover = (result: unknown[]) => {
        act(() => {
          (Deck.prototype as any)._applyHoverCallbacks.call(
            deck,
            {result, emptyInfo: {picked: false}},
            {}
          );
          jest.runOnlyPendingTimers();
        });
      };
      hover([dataHover]);
      expect(props().visStateActions.onLayerHover).toHaveBeenLastCalledWith(dataHover, 0);
      hover([dataLeave, pointHover]);
      expect(props().visStateActions.onLayerHover).toHaveBeenLastCalledWith(pointHover, 0);
      hover([pointLeave]);
      expect(props().visStateActions.onLayerHover).toHaveBeenLastCalledWith(pointLeave, 0);
      hover([dataHover]);
      expect(props().visStateActions.onLayerHover).toHaveBeenLastCalledWith(dataHover, 0);
    } finally {
      jest.useRealTimers();
    }
  });

  test('uses the stop ID and latest authored settings after reordering during a drag', () => {
    const {commit, update, handles, picked, event, props} = setupPath();
    act(() => {
      handles().onDragStart(picked, event);
    });
    const edited = {...tour.stops[0], name: 'Renamed', camera: {...camera, zoom: 8}};
    update({visState: {...props().visState, cameraTour: {stops: [tour.stops[1], edited]}}});
    act(() => {
      handles().onDragEnd({...picked, coordinate: [30, 40]}, event);
    });
    expect(commit).toHaveBeenLastCalledWith({
      stops: [tour.stops[1], {...edited, camera: {...edited.camera, longitude: 30, latitude: 40}}]
    });
  });

  test.each([undefined, [], [NaN, 10], [10, Infinity], [10, 91], [10, -91]])(
    'ignores invalid drag coordinates %j',
    coordinate => {
      const {commit, handles, picked, event} = setupPath();
      act(() => {
        handles().onDragStart(picked, event);
      });
      expect(handles().onDrag({...picked, coordinate}, event)).toBe(true);
      expect(handles().onDragEnd({...picked, coordinate}, event)).toBe(true);
      expect(commit).not.toHaveBeenCalled();
    }
  );

  test('does not commit stationary, right-button, or unstarted drags', () => {
    const {commit, handles, picked, event} = setupPath();
    expect(handles().onDrag({...picked, coordinate: [30, 40]}, event)).toBe(false);
    expect(handles().onDragStart(picked, {...event, rightButton: true})).toBe(false);
    expect(handles().onDragEnd({...picked, coordinate: [30, 40]}, event)).toBe(false);
    expect(event.stopPropagation).not.toHaveBeenCalled();
    act(() => {
      handles().onDragStart(picked, event);
    });
    handles().onDragEnd(picked, event);
    expect(commit).not.toHaveBeenCalled();
  });

  test.each(['hidden', 'disabled', 'readOnly', 'export', 'removed'])(
    'stops editing when the path is %s during a drag',
    state => {
      const {commit, update, layers, handles, picked, event, props} = setupPath();
      const callbacks = handles();
      act(() => {
        callbacks.onDragStart(picked, event);
      });
      const {mapControls, visState} = props();
      update(
        state === 'hidden'
          ? {mapControls: {...mapControls, cameraTourPath: {show: false}}}
          : state === 'disabled'
          ? {mapControls: {...mapControls, cameraTour: {show: false}}}
          : state === 'readOnly'
          ? {readOnly: true}
          : state === 'export'
          ? {isExport: true}
          : {visState: {...visState, cameraTour: null}}
      );
      expect(layers().every(layer => !layer.props.pickable)).toBe(true);
      callbacks.onDrag({...picked, coordinate: [30, 40]}, event);
      callbacks.onDragEnd({...picked, coordinate: [31, 41]}, event);
      callbacks.onClick(picked, event);
      expect(commit).not.toHaveBeenCalled();
      expect(props().uiStateActions.setMapControlSettings).not.toHaveBeenCalled();
      expect(props().uiStateActions.toggleSidePanel).not.toHaveBeenCalled();
    }
  );

  test('keeps noninteractive maps passive and handles stop clicks without selecting data', () => {
    const {layers, handles, picked, event, commit} = setupPath();
    expect(layers(false).every(layer => !layer.props.pickable)).toBe(true);
    expect(layers(false)[1].props.onDragStart).toBeNull();
    act(() => {
      expect(handles().onClick(picked, event)).toBe(true);
    });
    expect(commit).not.toHaveBeenCalled();
  });
});

function setup(strictMode = false) {
  const coordinate = [10, 20];
  const layer = {
    id: 'wms',
    config: {isVisible: true, visConfig: {allowHover: true}}
  };
  const props = {
    mapStyle: {styleType: 'dark'},
    visState: {
      layers: [layer],
      layerOrder: ['wms'],
      clicked: {picked: true, coordinate, layer: {props: {idx: 0, id: 'wms-WMSLayer'}}},
      splitMaps: [],
      interactionConfig: {tooltip: {enabled: true}, coordinate: {enabled: false}}
    },
    visStateActions: {
      wmsFeatureInfo: jest.fn(),
      layerSetIsValid: jest.fn(),
      layerVisConfigChange: jest.fn()
    },
    uiStateActions: {addNotification: jest.fn()},
    index: 0
  };
  const ref = createRef<any>();
  const element = (visState = props.visState) => {
    const map = <MapContainer {...props} visState={visState} ref={ref} />;
    return strictMode ? <StrictMode>{map}</StrictMode> : map;
  };
  const view = render(element());
  const response = {featureInfo: [{name: 'VALUE', value: '20'}], coordinate};
  let currentState: any = props.visState;
  const rerender = (visState: any) => {
    currentState = visState;
    view.rerender(element(visState));
  };
  props.visStateActions.wmsFeatureInfo.mockImplementation((origin, featureInfo, coordinate) => {
    rerender(wmsFeatureInfoUpdater(currentState, {layer: origin, featureInfo, coordinate} as any));
  });
  return {props, layer, ref, view, response, rerender, getState: () => currentState};
}

test('uses the selected annotation projection before the internal view state catches up', () => {
  const {ref} = setup();
  const mapState = {
    ...INITIAL_MAP_STATE,
    longitude: 0,
    latitude: 0,
    zoom: 0,
    width: 800,
    height: 600,
    globe: {...INITIAL_MAP_STATE.globe!, enabled: false}
  };
  const point = [84.2, 0, 1000];
  const globeMapState = {...mapState, globe: {...mapState.globe, enabled: true}};
  const flatProjection = ref.current._getAnnotationViewport(mapState, mapState).project(point);

  // The context starts with full map state and can still carry the previous
  // globe setting when the map first renders after a projection switch.
  const globe = ref.current._getAnnotationViewport(globeMapState, mapState);
  expect(isPointVisibleOnGlobe(point, globe)).toBe(true);
  expect(isPointVisibleOnGlobe([91.2, 0, 1000], globe)).toBe(false);
  expect(ref.current._getAnnotationViewport(globeMapState, globeMapState).project(point)).toEqual(
    globe.project(point)
  );

  const flat = ref.current._getAnnotationViewport(mapState, globeMapState);
  expect(flat.project(point)).toEqual(flatProjection);
  expect(ref.current._getAnnotationViewport(mapState, mapState).project(point)).toEqual(
    flatProjection
  );
});

test('applies async layer defaults to their originating layer after reordering', () => {
  const {props, layer, ref, rerender, getState} = setup();
  rerender({...getState(), layers: [{...layer, id: 'other'}, layer]});
  ref.current._onLayerVisConfigChange(layer, {showBounds: true});
  expect(props.visStateActions.layerVisConfigChange).toHaveBeenCalledWith(layer, {
    showBounds: true
  });
});

test.each(['removed', 'replaced', 'unmounted'])(
  'ignores async defaults after the layer is %s',
  change => {
    const {props, layer, ref, view, rerender, getState} = setup();
    const apply = ref.current._onLayerVisConfigChange;
    if (change === 'unmounted') view.unmount();
    else rerender({...getState(), layers: change === 'removed' ? [] : [{...layer}]});
    apply(layer, {showBounds: true});
    expect(props.visStateActions.layerVisConfigChange).not.toHaveBeenCalled();
  }
);

describe('layer-render error notifications', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('defers a red notification, throttles duplicates, and disables the originating layer', () => {
    const {props, layer, ref, rerender, getState} = setup();
    const error = new Error('Cannot render geometry');
    ref.current._onLayerError(0, error);
    ref.current._onLayerError(0, error);
    expect(props.uiStateActions.addNotification).not.toHaveBeenCalled();
    expect(props.visStateActions.layerSetIsValid).not.toHaveBeenCalled();
    // Moving the layer before reporting must not change the error's owner.
    rerender({...getState(), layers: [{...layer, id: 'other'}, layer]});
    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(props.uiStateActions.addNotification).toHaveBeenCalledTimes(1);
    const notification = props.uiStateActions.addNotification.mock.calls[0][0];
    expect(notification.type).toBe('error');
    expect(notification.message).toContain(error.message);
    expect(notification.message).toContain(layer.id);
    expect(props.visStateActions.layerSetIsValid).toHaveBeenCalledTimes(1);
    expect(props.visStateActions.layerSetIsValid).toHaveBeenCalledWith(layer, false);
  });

  test.each(['removed', 'replaced', 'unmounted'])(
    'ignores a deferred error after the layer is %s',
    change => {
      const {props, layer, ref, view, rerender, getState} = setup();
      ref.current._onLayerError(0, new Error('Cannot render geometry'));
      if (change === 'unmounted') {
        view.unmount();
      } else {
        rerender({...getState(), layers: change === 'removed' ? [] : [{...layer}]});
      }
      act(() => {
        jest.runOnlyPendingTimers();
      });
      expect(props.uiStateActions.addNotification).not.toHaveBeenCalled();
      expect(props.visStateActions.layerSetIsValid).not.toHaveBeenCalled();
    }
  );

  test('existing deck.gl errors still notify and disable the top-level layer', () => {
    const {props, layer, ref} = setup();
    const deckLayer = {id: layer.id, props: {id: layer.id}};
    const error = new Error('GPU error');
    ref.current._onDeckError(error, {id: 'sublayer', parent: deckLayer});
    expect(props.visStateActions.layerSetIsValid).toHaveBeenCalledWith(deckLayer, false);
    expect(props.uiStateActions.addNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        message: expect.stringContaining(error.message)
      })
    );
  });

  test('an error in one of several deck.gl layers does not disable the Kepler layer', () => {
    const {props, layer, ref} = setup();
    const id = `${layer.id}-model-1`;
    ref.current._onDeckError(new Error('404'), {id, props: {id, keplerLayerId: layer.id}});
    expect(props.visStateActions.layerSetIsValid).not.toHaveBeenCalled();
    const {message} = props.uiStateActions.addNotification.mock.calls[0][0];
    expect(message).toContain('404');
    expect(message).not.toContain('disabled');
  });
});

test('publishes a response only for the current selection and originating layer', () => {
  const {props, layer, ref, response} = setup();
  ref.current._onWMSFeatureInfo(layer, response);
  expect(props.visStateActions.wmsFeatureInfo).toHaveBeenCalledWith(
    layer,
    response.featureInfo,
    response.coordinate
  );
});

test.each<[string, (state: any) => any]>([
  ['deselection', state => ({...state, clicked: null})],
  [
    'a later click at the same coordinates',
    state => ({
      ...state,
      clicked: {...state.clicked, coordinate: [...state.clicked.coordinate]}
    })
  ],
  [
    'layer removal with another layer in the same slot',
    state => ({
      ...state,
      layers: [{id: 'replacement', config: {isVisible: true}}]
    })
  ]
])('ignores a pending response after %s', (_name, update) => {
  const {props, layer, ref, response, rerender} = setup();
  rerender(update(props.visState));
  ref.current._onWMSFeatureInfo(layer, response);
  ref.current._onWMSFeatureInfo(layer, {...response, featureInfo: null});
  expect(props.visStateActions.wmsFeatureInfo).not.toHaveBeenCalled();
});

test.each([
  ['successful WMS/raster query', true, [{name: 'VALUE', value: 'new'}]],
  ['empty or failed WMS query', true, null],
  ['empty or failed raster query', false, null]
])('keeps the latest selection after a newer %s', async (_name, publish, featureInfo) => {
  const {props, layer, ref, response, rerender, getState} = setup();
  const handleResponse = ref.current._onWMSFeatureInfo;
  let finishOld!: () => void;
  const oldRequest = new Promise<void>(resolve => {
    finishOld = resolve;
  }).then(() => handleResponse(layer, response));

  // Repeated coordinates are a new click and must not reuse ownership of the old one.
  const coordinate = [...response.coordinate];
  rerender(
    layerClickUpdater(getState(), {
      info: {...props.visState.clicked, coordinate}
    } as any)
  );
  await act(async () => {
    if (publish) handleResponse(layer, {featureInfo, coordinate});
  });
  const latestSelection = getState().clicked;
  if (publish) {
    expect(latestSelection?.object.wmsFeatureInfo ?? null).toEqual(featureInfo);
  } else {
    expect(latestSelection.coordinate).toBe(coordinate);
  }

  await act(async () => {
    finishOld();
    await oldRequest;
    // An older failed WMS query must not clear the newer selection either.
    handleResponse(layer, {...response, featureInfo: null});
  });
  expect(getState().clicked).toBe(latestSelection);
  expect(props.visStateActions.wmsFeatureInfo).toHaveBeenCalledTimes(publish ? 1 : 0);
});

test('rejects a response without a click coordinate', () => {
  const {props, layer, ref, response, rerender} = setup();
  rerender({...props.visState, clicked: null});
  ref.current._onWMSFeatureInfo(layer, {...response, coordinate: undefined});
  expect(props.visStateActions.wmsFeatureInfo).not.toHaveBeenCalled();
});

test('ignores responses after the map panel unmounts', () => {
  const {props, layer, ref, response, view} = setup();
  const handleResponse = ref.current._onWMSFeatureInfo;
  view.unmount();
  handleResponse(layer, response);
  expect(props.visStateActions.wmsFeatureInfo).not.toHaveBeenCalled();
});

test('accepts the current response after StrictMode remounts the map', () => {
  const {props, layer, ref, response} = setup(true);
  ref.current._onWMSFeatureInfo(layer, response);
  expect(props.visStateActions.wmsFeatureInfo).toHaveBeenCalledWith(
    layer,
    response.featureInfo,
    response.coordinate
  );
});

test('keeps selection ownership through reducer updates and layer reordering', () => {
  const {props, layer, ref, response, rerender} = setup();
  const picked = layerClickUpdater(props.visState as any, {info: props.visState.clicked} as any);
  const resolved = wmsFeatureInfoUpdater(picked, {layer, ...response} as any);
  const reordered = {...resolved, layers: [{id: 'other'}, layer]};
  rerender(reordered);
  ref.current._onWMSFeatureInfo(layer, response);
  expect(props.visStateActions.wmsFeatureInfo).toHaveBeenCalledWith(
    layer,
    response.featureInfo,
    response.coordinate
  );
  props.visStateActions.wmsFeatureInfo.mockClear();
  const selectedAgain = layerClickUpdater(
    reordered as any,
    {
      info: {...props.visState.clicked, coordinate: [...response.coordinate]}
    } as any
  );
  rerender(selectedAgain);
  ref.current._onWMSFeatureInfo(layer, response);
  expect(props.visStateActions.wmsFeatureInfo).not.toHaveBeenCalled();
});

test.each(['point', 'geojson', 'geoarrow'])(
  'elevation picking reads a %s source row without substituting render Z',
  type => {
    const row = [-1000, 'not an altitude'];
    const layer =
      type === 'point'
        ? new KeplerGlLayers.PointLayer({dataId: 'detections'})
        : new KeplerGlLayers.GeojsonLayer({dataId: 'detections'});
    if (type === 'geoarrow') {
      (layer as InstanceType<typeof KeplerGlLayers.GeojsonLayer>).geoArrowMode = true;
    }
    jest.spyOn(layer, 'hasHoveredObject').mockReturnValue({} as any);
    const getHoverData = jest.spyOn(layer, 'getHoverData');
    const table = {
      fields: [
        {name: 'altitude', type: 'real', fieldIdx: 0},
        {name: 'name', type: 'string', fieldIdx: 1}
      ],
      dataContainer: createDataContainer([row])
    };
    const container = new MapContainer({
      visState: {layers: [layer], datasets: {detections: table}, animationConfig: {}}
    });
    const info = {
      layer: {id: layer.id, props: {idx: 0}},
      coordinate: [-101.830429, 33.518337, 9000],
      index: 0,
      object: type === 'geoarrow' ? null : type === 'point' ? {index: 0} : {properties: {index: 0}}
    };
    const pickObject = jest.fn(() => info);
    container._deck = {pickObject};
    const field = {dataId: 'detections', name: 'altitude'};
    expect(container._pickAnnotationElevation([10, 20], field)).toEqual({
      coordinate: info.coordinate,
      value: -1000
    });
    expect(getHoverData).toHaveBeenCalledWith(
      info.object ?? info.index,
      table.dataContainer,
      table.fields,
      {},
      info
    );
    expect(pickObject).toHaveBeenCalledWith({
      x: 10,
      y: 20,
      radius: 0,
      unproject3D: true,
      layerIds: [layer.id]
    });
    row[0] = 0;
    expect(container._pickAnnotationElevation([10, 20], field).value).toBe(0);
    for (const value of [null, '', NaN, Infinity]) {
      row[0] = value as any;
      expect(container._pickAnnotationElevation([10, 20], field).value).toBeNull();
    }
    expect(
      container._pickAnnotationElevation([10, 20], {...field, name: 'missing'}).value
    ).toBeNull();
    pickObject.mockClear();
    expect(container._pickAnnotationElevation([10, 20], {...field, dataId: 'other'})).toBeNull();
    expect(pickObject).not.toHaveBeenCalled();
  }
);

test.each(['cover', 'source-overlay'])(
  'elevation picking samples the selected dataset under overlapping layer %s',
  coverId => {
    const source = new KeplerGlLayers.PointLayer({id: 'source', dataId: 'measurements'});
    const cover = new KeplerGlLayers.PointLayer({id: coverId, dataId: 'other'});
    const sourceDraw = new ScatterplotLayer<unknown, {idx: number}>({
      id: source.id,
      idx: 1,
      data: []
    });
    const coverDraw = new ScatterplotLayer<unknown, {idx: number}>({
      id: cover.id,
      idx: 0,
      data: []
    });
    const layerManager = {
      layers: [sourceDraw, coverDraw],
      getLayers: LayerManager.prototype.getLayers
    };
    const hostFilter = jest.fn(() => true);
    const container = new MapContainer({
      mapState: INITIAL_MAP_STATE,
      mapControls: INITIAL_UI_STATE.mapControls,
      mapStyle: INITIAL_MAP_STYLE,
      visStateActions: {},
      generateDeckGLLayers: () => layerManager.layers,
      deckGlProps: {layerFilter: hostFilter},
      visState: {
        ...INITIAL_VIS_STATE,
        layers: [cover, source],
        datasets: {
          measurements: {
            fields: [{name: 'height', type: 'real', fieldIdx: 0}],
            dataContainer: createDataContainer([[10]])
          }
        }
      }
    });
    const overlay = container._renderDeckOverlay({}, {primaryMap: false});
    const deck = React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>;
    const {layerFilter} = deck.props;
    // Use deck.gl's prefix matching and pick the topmost remaining draw at this pixel.
    const pickObject = jest.fn((options: {layerIds?: string[]}) => {
      const top = layerManager
        .getLayers(options)
        .filter(layer => layerFilter({layer, isPicking: true}))
        .pop();
      return (
        top && {
          picked: true,
          layer: top,
          coordinate: [1, 2, top === sourceDraw ? 20 : 100],
          index: 0,
          object: {index: 0}
        }
      );
    });
    container._deck = {pickObject};
    const pick = () =>
      container._pickAnnotationElevation([10, 20], {dataId: 'measurements', name: 'height'});
    expect(pick()).toEqual({coordinate: [1, 2, 20], value: 10});
    expect(pickObject).toHaveBeenCalledTimes(1);
    expect(layerFilter({layer: coverDraw, isPicking: true})).toBe(true);
    hostFilter.mockReturnValue(false);
    expect(pick()).toBeNull();
  }
);

function terrainMapFixture(value: number, exaggeration = 3) {
  return {
    getTerrain: jest.fn(() => ({source: 'dem', exaggeration})),
    isSourceLoaded: jest.fn(() => true),
    transform: {tileZoom: 8},
    terrain: {
      exaggeration,
      _getOverscaledTileIDFromLngLatZoom: jest.fn(() => ({
        tileID: {},
        mercatorX: 100,
        mercatorY: 200
      })),
      sourceCache: {getSourceTile: jest.fn(() => ({dem: {}}))},
      getDEMElevation: jest.fn(() => value)
    },
    queryTerrainElevation: jest.fn(() => value - 500)
  };
}

test.each([
  [990, 3],
  [0, 3],
  [-1000, 3],
  [990, 0]
])('captures raw terrain %s separately from exaggeration %s', (value, exaggeration) => {
  const map = terrainMapFixture(value, exaggeration);
  expect(sampleAnnotationTerrain(map, [1, 2], 'maplibre')).toEqual({
    value,
    displayZ: value * exaggeration,
    sourceId: 'dem'
  });
  expect(map.queryTerrainElevation).not.toHaveBeenCalled();
  map.terrain.sourceCache.getSourceTile.mockReturnValue(undefined as any);
  map.terrain.getDEMElevation.mockClear();
  expect(sampleAnnotationTerrain(map, [1, 2], 'maplibre')).toBeNull();
  expect(map.terrain.getDEMElevation).not.toHaveBeenCalled();
});

test('terrain sampling fails closed for missing sources, unloaded tiles, unsupported APIs and invalid samples', () => {
  expect(sampleAnnotationTerrain({}, [1, 2], 'maplibre')).toBeNull();
  const map = terrainMapFixture(990);
  map.isSourceLoaded.mockReturnValue(false);
  expect(sampleAnnotationTerrain(map, [1, 2], 'maplibre')).toBeNull();
  map.isSourceLoaded.mockReturnValue(true);
  map.terrain.getDEMElevation.mockReturnValue(NaN);
  expect(sampleAnnotationTerrain(map, [1, 2], 'maplibre')).toBeNull();
  expect(sampleAnnotationTerrain(map, [1, 90], 'maplibre')).toBeNull();
  map.terrain.getDEMElevation.mockImplementation(() => {
    throw new Error('missing DEM');
  });
  expect(sampleAnnotationTerrain(map, [1, 2], 'maplibre')).toBeNull();
});

test('Mapbox terrain is sampled without exaggeration and never replaces a missing value with zero', () => {
  const map = terrainMapFixture(990);
  map.queryTerrainElevation.mockReturnValue(990);
  expect(sampleAnnotationTerrain(map, [1, 2], 'mapbox')).toEqual({
    value: 990,
    displayZ: 2970,
    sourceId: 'dem'
  });
  expect(map.queryTerrainElevation).toHaveBeenCalledWith([1, 2], {exaggerated: false});
  map.queryTerrainElevation.mockReturnValue(null as any);
  expect(sampleAnnotationTerrain(map, [1, 2], 'mapbox')).toBeNull();
});

test('live terrain resolution waits for tiles, saves a sample once, and respects split panes and export', () => {
  const elevation = {
    source: 'measurement',
    value: 7448.36,
    reference: {source: 'terrain', value: null, unit: 'm', datum: 'MSL'}
  };
  const point = {id: 'height', kind: 'POINT', anchorPoint: [1, 2, 9000], elevation};
  const update = jest.fn();
  const props = {
    visState: {annotations: [point]},
    mapStyle: {mapStyles: {}, styleType: 'maplibre'},
    index: 0,
    visStateActions: {updateAnnotation: update}
  };
  const container = new MapContainer(props);
  container._map = terrainMapFixture(990);
  container._map.isSourceLoaded.mockReturnValue(false);
  container._resolveAnnotationTerrain();
  expect(update).not.toHaveBeenCalled();
  container._map.isSourceLoaded.mockReturnValue(true);
  container._resolveAnnotationTerrain();
  expect(update).toHaveBeenCalledWith('height', {
    elevation: {
      ...elevation,
      reference: {
        ...elevation.reference,
        value: 990,
        displayZ: 2970,
        coordinate: [1, 2],
        sourceId: 'dem'
      }
    }
  });
  const sampled = update.mock.calls[0][1];
  update.mockClear();
  // Snapshots remain explicit captures even after a source/exaggeration change.
  container._map.getTerrain.mockReturnValue({source: 'new-dem', exaggeration: 5});
  container._map.terrain.exaggeration = 5;
  container._map.terrain.getDEMElevation.mockClear();
  container.props = {...props, visState: {annotations: [{...point, ...sampled}]}};
  container._resolveAnnotationTerrain();
  expect(update).not.toHaveBeenCalled();
  expect(container._map.terrain.getDEMElevation).not.toHaveBeenCalled();
  container.props = {...props, index: 1};
  container._resolveAnnotationTerrain();
  expect(update).not.toHaveBeenCalled();
  container.props = {...props, isExport: true};
  container._resolveAnnotationTerrain();
  expect(update).not.toHaveBeenCalled();
});

test.each(['maplibre', 'mapbox'] as const)(
  '%s terrain rejects a changed source before sampling but accepts an explicit refresh',
  library => {
    const map = terrainMapFixture(90);
    map.getTerrain.mockReturnValue({source: 'new-dem', exaggeration: 3});
    expect(sampleAnnotationTerrain(map, [2, 3], library, 'old-dem')).toBeNull();
    expect(map.terrain.getDEMElevation).not.toHaveBeenCalled();
    expect(map.queryTerrainElevation).not.toHaveBeenCalled();
    expect(sampleAnnotationTerrain(map, [2, 3], library)).toMatchObject({sourceId: 'new-dem'});
  }
);

test('moved terrain waits for its confirmed DEM or an explicit refresh with a new datum', () => {
  const saved = {
    ...DEFAULT_ANNOTATION_ELEVATION,
    source: 'measurement' as const,
    value: 1000,
    datum: 'MSL',
    reference: {
      source: 'terrain' as const,
      value: 100,
      unit: 'm' as const,
      datum: 'MSL',
      displayZ: 300,
      coordinate: [1, 2] as [number, number],
      sourceId: 'dem'
    }
  };
  const elevation = normalizeAnnotationElevation(saved, [2, 3, 9000]);
  expect(elevation?.reference).toEqual({
    source: 'terrain',
    value: null,
    unit: 'm',
    datum: 'MSL',
    sourceId: 'dem'
  });
  const point = {id: 'moved', kind: 'POINT', anchorPoint: [2, 3, 9000], elevation};
  const update = jest.fn();
  const props = {
    visState: {annotations: [point]},
    mapStyle: {mapStyles: {}, styleType: 'maplibre'},
    visStateActions: {updateAnnotation: update}
  };
  const container = new MapContainer(props);
  const map = terrainMapFixture(90);
  map.getTerrain.mockReturnValue({source: 'new-dem', exaggeration: 3});
  container._map = map;
  container._resolveAnnotationTerrain();
  expect(update).not.toHaveBeenCalled();
  expect(map.terrain.getDEMElevation).not.toHaveBeenCalled();

  // Returning to the confirmed DEM allows the moved sample to resolve normally.
  map.getTerrain.mockReturnValue({source: 'dem', exaggeration: 3});
  container._resolveAnnotationTerrain();
  expect(update).toHaveBeenLastCalledWith('moved', {
    elevation: {
      ...elevation,
      reference: {
        source: 'terrain',
        value: 90,
        unit: 'm',
        datum: 'MSL',
        displayZ: 270,
        coordinate: [2, 3],
        sourceId: 'dem'
      }
    }
  });

  // MCP refresh replaces the reference, including its old source binding.
  update.mockClear();
  map.getTerrain.mockReturnValue({source: 'new-dem', exaggeration: 3});
  const refreshed = {
    ...elevation,
    reference: {source: 'terrain', value: null, unit: 'm', datum: 'NAVD88'}
  };
  container.props = {...props, visState: {annotations: [{...point, elevation: refreshed}]}};
  container._resolveAnnotationTerrain();
  expect(update).toHaveBeenCalledWith('moved', {
    elevation: {
      ...refreshed,
      reference: {
        source: 'terrain',
        value: 90,
        unit: 'm',
        datum: 'NAVD88',
        displayZ: 270,
        coordinate: [2, 3],
        sourceId: 'new-dem'
      }
    }
  });
});

test('unavailable terrain retries are bounded during render frames and resume when tiles load', () => {
  const clock = jest.spyOn(performance, 'now').mockReturnValue(0);
  const update = jest.fn();
  const onMapRender = jest.fn();
  const point = {
    id: 'pending',
    kind: 'POINT',
    anchorPoint: [1, 2],
    elevation: {
      source: 'measurement',
      value: 1000,
      reference: {source: 'terrain', value: null, unit: 'm', datum: 'MSL'}
    }
  };
  const container = new MapContainer({
    visState: {annotations: [point]},
    mapStyle: {mapStyles: {}, styleType: 'maplibre'},
    visStateActions: {updateAnnotation: update},
    onMapRender
  });
  const map = terrainMapFixture(990);
  container._map = map;
  map.terrain.sourceCache.getSourceTile.mockReturnValue(undefined as any);
  container._onMapRender();
  clock.mockReturnValue(999);
  container._onMapRender();
  container._onMapRender();
  expect(map.terrain.sourceCache.getSourceTile).toHaveBeenCalledTimes(1);
  expect(update).not.toHaveBeenCalled();
  map.terrain.sourceCache.getSourceTile.mockReturnValue({dem: {}});
  clock.mockReturnValue(1000);
  container._onMapRender();
  expect(update).toHaveBeenCalledTimes(1);
  expect(onMapRender).toHaveBeenCalledTimes(4);
});

test('the final idle event resolves tiles inside the retry interval and unregisters on unmount', () => {
  jest.spyOn(performance, 'now').mockReturnValue(0);
  const update = jest.fn();
  const point = {
    id: 'pending',
    kind: 'POINT',
    anchorPoint: [1, 2],
    elevation: {
      source: 'measurement',
      value: 1000,
      reference: {source: 'terrain', value: null, unit: 'm', datum: 'MSL'}
    }
  };
  const container = new MapContainer({
    visState: {annotations: [point]},
    mapStyle: {mapStyles: {}, styleType: 'maplibre'},
    visStateActions: {updateAnnotation: update}
  });
  const map = {...terrainMapFixture(990), on: jest.fn(), off: jest.fn()};
  map.isSourceLoaded.mockReturnValue(false);
  container._setMapRef({getMap: () => map});
  map.isSourceLoaded.mockReturnValue(true);
  container._onMapRender();
  expect(update).not.toHaveBeenCalled();
  const idle = map.on.mock.calls.find(([event]) => event === 'idle')[1];
  idle();
  expect(update).toHaveBeenCalledTimes(1);
  container.componentWillUnmount();
  expect(map.off).toHaveBeenCalledWith('idle', idle);
});

test('the polygon editor depth-tests against the globe while keeping flat defaults', () => {
  const viewport = new WebMercatorViewport({width: 400, height: 400});
  const options = {
    editorMenuActive: true,
    editor: INITIAL_VIS_STATE.editor,
    onSetFeatures: jest.fn(),
    setSelectedFeature: jest.fn(),
    featureCollection: {type: 'FeatureCollection', features: []},
    selectedFeatureIndexes: [],
    viewport
  };
  expect(getEditorLayer(options).props.parameters).toEqual({});
  const globe = getEditorLayer({...options, mapState: {globe: {enabled: true}}});
  expect(globe.props.parameters?.depthCompare).toBe('less-equal');
});

test('host rendering parameters extend and override the polygon editor defaults', () => {
  const options = {
    editorMenuActive: true,
    editor: INITIAL_VIS_STATE.editor,
    onSetFeatures: jest.fn(),
    setSelectedFeature: jest.fn(),
    featureCollection: {type: 'FeatureCollection', features: []},
    selectedFeatureIndexes: [],
    viewport: new WebMercatorViewport({width: 400, height: 400}),
    renderingParameters: {depthCompare: 'always', cullMode: 'back'} as const
  };
  expect(getEditorLayer(options).props.parameters).toEqual(options.renderingParameters);
  const mapState = {globe: {enabled: true}, layerParameters: {depthWriteEnabled: false}};
  expect(getEditorLayer({...options, mapState}).props.parameters).toEqual({
    depthWriteEnabled: false,
    ...options.renderingParameters
  });
});

test('deleting a polygon by key only affects the map that has focus', () => {
  const EditorMap = MapContainerFactory(
    Empty as any,
    Empty as any,
    EditorFactory(Empty) as any,
    Empty as any
  ) as any;
  // Every map renders the same overlay id, as deck.gl does.
  jest.spyOn(EditorMap.prototype, '_renderDeckOverlay').mockImplementation(function (this: any) {
    return (
      <div id="default-deckgl-overlay-wrapper">
        <div className="deck-events-root" tabIndex={0} data-testid={this.props.id} />
      </div>
    );
  });
  const renderMap = (id: string) => {
    const deleteFeature = jest.fn();
    const selectedFeature = {
      type: 'Feature',
      id: `polygon-${id}`,
      properties: {},
      geometry: {type: 'Polygon', coordinates: []}
    };
    const map = (
      <EditorMap
        key={id}
        id={id}
        index={0}
        theme={theme}
        mapState={{...INITIAL_MAP_STATE, width: 400, height: 300}}
        mapStyle={INITIAL_MAP_STYLE}
        mapControls={INITIAL_UI_STATE.mapControls}
        mapStateActions={{}}
        visStateActions={{deleteFeature}}
        uiStateActions={{}}
        visState={{
          ...INITIAL_VIS_STATE,
          editor: {...INITIAL_VIS_STATE.editor, selectedFeature}
        }}
        generateDeckGLLayers={() => []}
      />
    );
    return {map, deleteFeature, selectedFeature};
  };
  const first = renderMap('first');
  const second = renderMap('second');
  render(
    <ThemeProvider theme={theme}>
      <IntlProvider locale="en" messages={messages.en}>
        {first.map}
        {second.map}
      </IntlProvider>
    </ThemeProvider>
  );

  const secondRoot = screen.getByTestId('second');
  secondRoot.focus();
  fireEvent.keyDown(secondRoot, {key: 'Backspace', keyCode: 8});
  expect(first.deleteFeature).not.toHaveBeenCalled();
  expect(second.deleteFeature).toHaveBeenCalledWith(second.selectedFeature);
});

describe('connecting the map to its state', () => {
  const originalConfig = {...getApplicationConfig()};
  afterEach(() => {
    jest.useRealTimers();
    initApplicationConfig(originalConfig);
  });

  /** The parts of a MapLibre or Mapbox map the container uses, with events the test can fire. */
  class FakeMap {
    listeners: [string, (event?: any) => void][] = [];
    // Raw style sources, and the attributions known once each TileJSON has loaded.
    sources: Record<string, any> = {base: {url: 'https://example.com/tiles.json'}};
    attributions: Record<string, string> = {};
    data: Record<string, any> = {};
    layers: Record<string, any> = {};
    styleLoaded = false;
    on = (type: string, listener: (event?: any) => void) => {
      this.listeners.push([type, listener]);
    };
    off = (type: string, listener: (event?: any) => void) => {
      this.listeners = this.listeners.filter(
        ([itemType, item]) => itemType !== type || item !== listener
      );
    };
    fire = (type: string, event?: any) =>
      act(() => {
        if (type === 'style.load') this.styleLoaded = true;
        for (const [itemType, listener] of [...this.listeners]) {
          if (itemType === type) listener(event);
        }
      });
    count = (type: string) => this.listeners.filter(([itemType]) => itemType === type).length;
    isStyleLoaded = () => this.styleLoaded;
    getStyle = () => {
      if (!this.styleLoaded) throw new Error('Style is not done loading');
      return {sources: this.sources};
    };
    getSource = (id: string) =>
      this.data[id] ?? (this.sources[id] && {attribution: this.attributions[id]});
    getTerrain = () => null;
    addSource = jest.fn((id: string, source: any) => {
      this.data[id] = {...source, setData: jest.fn()};
    });
    getLayer = (id: string) => this.layers[id];
    addLayer = jest.fn((config: any) => {
      this.layers[config.id] = config;
    });
    removeLayer = jest.fn((id: string) => {
      delete this.layers[id];
    });
    setLayoutProperty = jest.fn();
  }

  function renderPane(overrides: Record<string, any> = {}) {
    (MapContainer.prototype._renderMap as jest.Mock).mockRestore();
    const seen: {controls?: any; editor?: any; deck?: any; basemap?: any; layerArgs?: any} = {};
    const Pane = MapContainerFactory(
      Empty as any,
      (props => {
        seen.controls = props;
        return null;
      }) as any,
      (props => {
        seen.editor = props;
        return null;
      }) as any,
      Empty as any
    ) as any;
    const renderDeck = Pane.prototype._renderDeckOverlay;
    jest
      .spyOn(Pane.prototype, '_renderDeckOverlay')
      .mockImplementation(function (this: any, ...args: any[]) {
        const overlay = renderDeck.apply(this, args);
        seen.basemap = args[1].children;
        seen.deck = (
          React.Children.toArray(overlay.props.children)[0] as React.ReactElement<any>
        ).props;
        return <div />;
      });
    const actions = (...names: string[]) =>
      Object.fromEntries(names.map(name => [name, jest.fn()])) as Record<string, jest.Mock>;
    const visStateActions = actions(
      'onLayerHover',
      'layerConfigChange',
      'layerFilteredItemsChange',
      'layerVisConfigChange',
      'toggleLayerForMap',
      'interactionConfigChange',
      'extractDataFromFeature',
      'setLoadingIndicator',
      'wmsFeatureInfo'
    );
    const uiStateActions = actions('addNotification', 'removeNotification', 'toggleMapControl');
    const mapStateActions = actions('updateMap', 'fitBounds');
    const ref = createRef<any>();
    let props: any = {
      primary: true,
      index: 0,
      theme,
      mapState: {...INITIAL_MAP_STATE, width: 640, height: 480},
      mapStyle: INITIAL_MAP_STYLE,
      mapControls: INITIAL_UI_STATE.mapControls,
      visState: INITIAL_VIS_STATE,
      visStateActions,
      uiStateActions,
      mapStateActions,
      generateDeckGLLayers: (...args: any[]) => {
        seen.layerArgs = args;
        return [];
      },
      ...overrides
    };
    const element = () => (
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapViewStateContextProvider mapState={props.mapState}>
            <Pane ref={ref} {...props} />
          </MapViewStateContextProvider>
        </IntlProvider>
      </ThemeProvider>
    );
    const view = render(element());
    return {
      seen,
      visStateActions,
      uiStateActions,
      mapStateActions,
      pane: ref,
      view,
      layerCallbacks: () => seen.layerArgs[2],
      attach: (map: FakeMap | null) =>
        act(() => ref.current._setMapRef(map && {getMap: () => map})),
      camera: () => ref.current.context.getInternalViewState(0),
      setProps: (next: Record<string, any>) => {
        props = {...props, ...next};
        view.rerender(element());
      }
    };
  }

  describe('basemap attribution', () => {
    const PROVIDER = '<a href="https://example.com/credits">Example Tiles</a>';
    const provider = () => screen.queryByRole('link', {name: 'Example Tiles'});

    test('waits for the source metadata before crediting the provider', () => {
      const map = new FakeMap();
      const pane = renderPane();
      pane.attach(map);
      map.fire('style.load', {});
      expect(provider()).not.toBeInTheDocument();

      map.attributions.base = PROVIDER;
      map.fire('sourcedata', {isSourceLoaded: false, sourceDataType: 'content'});
      expect(provider()).not.toBeInTheDocument();
      map.fire('sourcedata', {sourceDataType: 'metadata'});
      expect(provider()).toHaveAttribute('href', 'https://example.com/credits');
      expect(map.count('sourcedata')).toBe(0);
    });

    test('credits a basemap that loaded before the container got the map', () => {
      const map = new FakeMap();
      map.sources = {base: {url: 'mapbox://mapbox.mapbox-streets-v7'}};
      map.attributions.base = PROVIDER;
      map.fire('style.load', {});

      const getMapboxRef = jest.fn();
      const onMapStyleLoaded = jest.fn();
      // The logo of a custom style is only shown when the style uses Mapbox tiles.
      const styleType = INITIAL_MAP_STYLE.styleType;
      const mapStyles = {[styleType]: {id: styleType, custom: 'LOCAL'}};
      const mapStyle = {...INITIAL_MAP_STYLE, mapStyles};
      renderPane({getMapboxRef, onMapStyleLoaded, mapStyle}).attach(map);
      expect(provider()).toBeInTheDocument();
      expect(screen.getByText(/Basemap by/)).toBeInTheDocument();
      expect(onMapStyleLoaded).toHaveBeenCalledTimes(1);
      expect(getMapboxRef.mock.invocationCallOrder[0]).toBeLessThan(
        onMapStyleLoaded.mock.invocationCallOrder[0]
      );
    });

    test('credits the provider when the map settles without a metadata event', () => {
      const map = new FakeMap();
      renderPane().attach(map);
      const idleListeners = map.count('idle');
      map.fire('style.load', {});
      map.attributions.base = PROVIDER;
      map.fire('idle');
      expect(provider()).toBeInTheDocument();
      expect(map.count('sourcedata')).toBe(0);
      expect(map.count('idle')).toBe(idleListeners);
    });

    test('stops listening to a style that never supplies a credit', () => {
      const map = new FakeMap();
      renderPane().attach(map);
      map.fire('style.load', {});
      expect(map.count('sourcedata')).toBe(1);
      for (let index = 0; index < 50; index++) map.fire('sourcedata', {isSourceLoaded: true});
      expect(map.count('sourcedata')).toBe(0);
      expect(provider()).not.toBeInTheDocument();
    });

    test('credits OpenStreetMap when only the raw style declares it', () => {
      const map = new FakeMap();
      renderPane().attach(map);
      const osm = {attribution: 'Data from https://www.openstreetmap.org'};
      map.fire('style.load', {style: {stylesheet: {sources: {osm}}}});
      expect(screen.getByRole('link', {name: 'OpenStreetMap'})).toHaveAttribute(
        'href',
        'https://www.openstreetmap.org/copyright'
      );
    });

    test('drops the credits without a basemap and collects them again with one', () => {
      const map = new FakeMap();
      map.attributions.base = PROVIDER;
      const pane = renderPane();
      pane.attach(map);
      map.fire('style.load', {});
      expect(provider()).toBeInTheDocument();

      pane.setProps({mapStyle: {...INITIAL_MAP_STYLE, styleType: NO_MAP_ID}});
      expect(provider()).not.toBeInTheDocument();
      expect(map.count('sourcedata')).toBe(0);

      pane.setProps({mapStyle: INITIAL_MAP_STYLE});
      expect(provider()).toBeInTheDocument();
    });
  });

  test('moves every listener to the new map when the map library changes', () => {
    const getMapboxRef = jest.fn();
    const onMapStyleLoaded = jest.fn();
    const pane = renderPane({getMapboxRef, onMapStyleLoaded});
    const first = new FakeMap();
    pane.attach(first);
    first.fire('style.load', {});
    expect(onMapStyleLoaded).toHaveBeenLastCalledWith(first);
    expect(first.listeners).not.toHaveLength(0);

    const second = new FakeMap();
    pane.attach(second);
    expect(first.listeners).toEqual([]);
    second.fire('style.load', {});
    expect(onMapStyleLoaded).toHaveBeenLastCalledWith(second);

    getMapboxRef.mockClear();
    pane.attach(null);
    expect(getMapboxRef).toHaveBeenCalledWith(null, 0);
  });

  test('puts Mapbox layers back after the basemap style reloads', () => {
    const map = new FakeMap();
    const config = {id: 'heat', type: 'heatmap', source: 'points'};
    const data = {type: 'FeatureCollection', features: []};
    const overlay = {id: 'heat', sourceId: 'points', isVisible: true, config, data};
    const pane = renderPane({generateMapboxLayers: () => ({heat: overlay})});
    pane.attach(map);
    map.fire('style.load', {});
    expect(map.layers.heat).toBe(config);
    expect(map.addSource).toHaveBeenCalledWith('points', {type: 'geojson', data});

    // A new style starts empty.
    map.layers = {};
    map.data = {};
    map.fire('style.load', {});
    expect(map.layers.heat).toBe(config);
    expect(map.data.points.data).toBe(data);
    expect(map.setLayoutProperty).toHaveBeenLastCalledWith('heat', 'visibility', 'visible');
  });

  test('passes the right-to-left text plugin to the basemap only when it is set', () => {
    const pane = renderPane();
    expect(pane.seen.basemap.props).not.toHaveProperty('RTLTextPlugin');
    pane.setProps({RTLTextPlugin: false});
    expect(pane.seen.basemap.props.RTLTextPlugin).toBe(false);
  });

  describe('layer callbacks', () => {
    const layer = {
      id: 'cells',
      type: 'grid',
      config: {isVisible: true, visConfig: {}},
      shouldRenderLayer: () => false
    };
    const withLayer = {visState: {...INITIAL_VIS_STATE, layers: [layer], layerOrder: ['cells']}};

    test('stores a computed color domain with its bins', () => {
      const pane = renderPane(withLayer);
      const {onSetLayerDomain} = pane.layerCallbacks();
      const {layerConfigChange} = pane.visStateActions;
      onSetLayerDomain(0, [1, 9]);
      expect(layerConfigChange).toHaveBeenLastCalledWith(layer, {colorDomain: [1, 9]});
      const aggregatedBins = {0: {i: 0, value: 4, counts: 2}};
      onSetLayerDomain(0, {domain: [2, 8], aggregatedBins});
      expect(layerConfigChange).toHaveBeenLastCalledWith(layer, {
        colorDomain: [2, 8],
        aggregatedBins
      });
      // The layer can be removed while its aggregation is still running.
      layerConfigChange.mockClear();
      onSetLayerDomain(5, [1, 9]);
      expect(layerConfigChange).not.toHaveBeenCalled();
    });

    test('reports hover, filtered items and bounds for this map', () => {
      const pane = renderPane({...withLayer, index: 1});
      const callbacks = pane.layerCallbacks();
      const info = {picked: true, index: 3};
      callbacks.onLayerHover(0, info);
      expect(pane.visStateActions.onLayerHover).toHaveBeenCalledWith(info, 1);
      callbacks.onFilteredItemsChange(0, {id: 'cells', count: 7});
      expect(pane.visStateActions.layerFilteredItemsChange).toHaveBeenCalledWith(layer, {
        id: 'cells',
        count: 7
      });
      callbacks.onFitBounds(0, [-10, -5, 10, 5]);
      expect(pane.mapStateActions.fitBounds).toHaveBeenCalledWith([-10, -5, 10, 5]);
      callbacks.onLayerVisConfigChange(0, {opacity: 0.4});
      expect(pane.visStateActions.layerVisConfigChange).toHaveBeenCalledWith(layer, {
        opacity: 0.4
      });
    });

    test('shows one notification per 3D tileset and clears it once the tiles load', () => {
      const pane = renderPane(withLayer);
      const {onTilesetLoadError} = pane.layerCallbacks();
      const {addNotification, removeNotification} = pane.uiStateActions;
      onTilesetLoadError(0, 'token');
      onTilesetLoadError(0, 'generic');
      const [[token], [generic]] = addNotification.mock.calls;
      expect(token).toMatchObject({type: 'error', message: TILE3D_LOAD_ERROR_MESSAGE.token});
      expect(generic.message).toBe(TILE3D_LOAD_ERROR_MESSAGE.generic);
      expect(generic.id).toBe(token.id);
      expect(removeNotification).not.toHaveBeenCalled();

      onTilesetLoadError(0, null);
      expect(removeNotification).toHaveBeenCalledWith(token.id);
      expect(addNotification).toHaveBeenCalledTimes(2);
    });

    test('ignores a WMS response for a click that is no longer selected', () => {
      const coordinate = [10, 20];
      const pane = renderPane({
        visState: {...withLayer.visState, clicked: {coordinate, layer: {props: {idx: 0}}}}
      });
      const {onWMSFeatureInfo} = pane.layerCallbacks();
      onWMSFeatureInfo(0, {featureInfo: 'old', coordinate: [10, 20]});
      expect(pane.visStateActions.wmsFeatureInfo).not.toHaveBeenCalled();
      onWMSFeatureInfo(0, {featureInfo: 'new', coordinate});
      expect(pane.visStateActions.wmsFeatureInfo).toHaveBeenCalledWith(layer, 'new', coordinate);
    });
  });

  test('draws enabled polygon filters alongside sketched shapes', () => {
    const shape = (id: string) => ({
      type: 'Feature',
      id,
      properties: {},
      geometry: {type: 'Polygon', coordinates: []}
    });
    const polygonFilter = (id: string, enabled: boolean) => ({
      id,
      type: 'polygon',
      dataId: [],
      layerId: [],
      enabled,
      value: shape(id)
    });
    const pane = renderPane({
      visState: {
        ...INITIAL_VIS_STATE,
        editor: {...INITIAL_VIS_STATE.editor, features: [shape('sketch')]},
        filters: [polygonFilter('on', true), polygonFilter('off', false)]
      }
    });
    const {featureCollection} = pane.seen.layerArgs[1].editorInfo;
    expect(featureCollection.features.map(feature => feature.id)).toEqual(['sketch', 'on']);
  });

  describe('map controls', () => {
    test('toggle a layer on this map or on every map', () => {
      const pane = renderPane({index: 1});
      pane.seen.controls.onMapToggleLayer('cells');
      expect(pane.visStateActions.toggleLayerForMap).toHaveBeenCalledWith(1, 'cells');
      const layer = {id: 'cells', config: {isVisible: true}};
      pane.seen.controls.onToggleLayerVisibility(layer);
      expect(pane.visStateActions.layerConfigChange).toHaveBeenCalledWith(layer, {
        isVisible: false
      });
    });

    test('extract data for the layer picked in the shape menu', () => {
      const pane = renderPane();
      pane.seen.editor.onExtractData({id: 'cells', config: {}});
      expect(pane.visStateActions.extractDataFromFeature).toHaveBeenCalledWith({layerId: 'cells'});
    });

    test.each([
      {active: false, enabled: false, changed: true},
      {active: true, enabled: true, changed: true},
      {active: false, enabled: true, changed: false}
    ])(
      'the legend button keeps the legend setting in step (active=$active, enabled=$enabled)',
      ({active, enabled, changed}) => {
        const legend = {...INITIAL_VIS_STATE.interactionConfig.legend, enabled};
        const pane = renderPane({
          mapControls: {
            ...INITIAL_UI_STATE.mapControls,
            mapLegend: {...INITIAL_UI_STATE.mapControls.mapLegend, active}
          },
          visState: {
            ...INITIAL_VIS_STATE,
            interactionConfig: {...INITIAL_VIS_STATE.interactionConfig, legend}
          }
        });
        pane.seen.controls.onToggleMapControl('mapLegend');
        expect(pane.uiStateActions.toggleMapControl).toHaveBeenCalledWith('mapLegend', 0);
        expect(pane.visStateActions.interactionConfigChange.mock.calls).toEqual(
          changed ? [[{...legend, enabled: !active}]] : []
        );
      }
    );
  });

  describe('camera updates', () => {
    const globeState = {
      ...INITIAL_MAP_STATE,
      width: 640,
      height: 480,
      globe: {...INITIAL_MAP_STATE.globe!, enabled: true}
    };
    const move = (pane, longitude: number, interactionState?: Record<string, boolean>) =>
      act(() =>
        pane.pane.current._onViewportChange({
          viewState: {...pane.camera(), longitude},
          interactionState
        })
      );
    beforeEach(() => jest.useFakeTimers());

    test('a globe follows a drag at once, including the update that ends it', () => {
      const pane = renderPane({mapState: globeState});
      move(pane, 10, {isPanning: true});
      expect(pane.camera().longitude).toBe(10);
      move(pane, 11, {isPanning: false});
      expect(pane.camera().longitude).toBe(11);
    });

    test('a globe defers updates that deck.gl sends while rendering', () => {
      const pane = renderPane({mapState: globeState});
      const {longitude} = pane.camera();
      move(pane, 25, {isPanning: false});
      expect(pane.camera().longitude).toBe(longitude);
      act(() => {
        jest.advanceTimersByTime(0);
      });
      expect(pane.camera().longitude).toBe(25);
    });

    test('a flat map follows every update and shares the settled camera once', () => {
      const pane = renderPane();
      pane.mapStateActions.updateMap.mockClear();
      move(pane, 30);
      move(pane, 31);
      expect(pane.camera().longitude).toBe(31);
      expect(pane.mapStateActions.updateMap).not.toHaveBeenCalled();
      act(() => {
        jest.advanceTimersByTime(50);
      });
      expect(pane.mapStateActions.updateMap).toHaveBeenCalledTimes(1);
      expect(pane.mapStateActions.updateMap.mock.calls[0][0]).toMatchObject({
        longitude: 31,
        width: 640,
        height: 480
      });
    });

    test('an image export never moves the live map', () => {
      const pane = renderPane({isExport: true});
      const {longitude} = pane.camera();
      move(pane, 40, {isPanning: true});
      act(() => {
        jest.advanceTimersByTime(50);
      });
      expect(pane.camera().longitude).toBe(longitude);
      expect(pane.mapStateActions.updateMap).not.toHaveBeenCalled();
    });
  });

  describe('deck.gl lifecycle', () => {
    test('forwards load, device and render events to the embedding app', () => {
      const callbacks = {onDeckLoad: jest.fn(), onDeckAfterRender: jest.fn()};
      const onDeckInitialized = jest.fn();
      const pane = renderPane({deckRenderCallbacks: callbacks, onDeckInitialized});
      const deck = {isInitialized: true};
      pane.pane.current._deck = deck;
      pane.seen.deck.onLoad();
      expect(callbacks.onDeckLoad).toHaveBeenCalledTimes(1);
      const device = {type: 'webgl'};
      pane.seen.deck.onDeviceInitialized(device);
      expect(onDeckInitialized).toHaveBeenCalledWith(deck, device);
      act(() => pane.seen.deck.onAfterRender());
      expect(callbacks.onDeckAfterRender).toHaveBeenCalledWith(
        expect.objectContaining({layers: expect.any(Array)})
      );
    });

    test('refreshes the loading indicator only when layer loading starts or stops', () => {
      jest.useFakeTimers();
      const tiles = {id: 'tiles', internalState: {}, isLoaded: false};
      const pane = renderPane({generateDeckGLLayers: () => [tiles]});
      const {setLoadingIndicator} = pane.visStateActions;
      const renderFrame = () =>
        act(() => {
          pane.seen.deck.onAfterRender();
          jest.advanceTimersByTime(200);
        });
      renderFrame();
      renderFrame();
      expect(setLoadingIndicator).toHaveBeenCalledTimes(1);
      // No change is requested; the action only makes the indicator update.
      expect(setLoadingIndicator).toHaveBeenCalledWith({change: 0});
      tiles.isLoaded = true;
      renderFrame();
      renderFrame();
      expect(setLoadingIndicator).toHaveBeenCalledTimes(2);
    });

    test('stops waiting for a layer that failed to load once it is disabled', () => {
      jest.useFakeTimers();
      // deck.gl keeps a hidden layer, and never reports it as loaded after a failed request.
      const model = {id: 'model', internalState: {}, isLoaded: false, props: {visible: true}};
      const pane = renderPane({generateDeckGLLayers: () => [model]});
      const {setLoadingIndicator} = pane.visStateActions;
      const renderFrame = () =>
        act(() => {
          pane.seen.deck.onAfterRender();
          jest.advanceTimersByTime(200);
        });
      renderFrame();
      expect(setLoadingIndicator).toHaveBeenCalledTimes(1);
      expect(pane.pane.current.anyActiveLayerLoading).toBe(true);
      model.props.visible = false;
      renderFrame();
      expect(setLoadingIndicator).toHaveBeenCalledTimes(2);
      expect(pane.pane.current.anyActiveLayerLoading).toBe(false);
    });

    test.each([
      {x: -1, y: 20},
      {x: 20, y: -1},
      {x: undefined, y: 20}
    ])('shows no editor tooltip for a pointer outside the map: %j', position => {
      const getTooltip = jest.spyOn(EditorLayerUtils, 'getTooltip').mockReturnValue({text: 'tip'});
      const pane = renderPane();
      expect(pane.seen.deck.getTooltip(position)).toBeNull();
      expect(getTooltip).not.toHaveBeenCalled();
      expect(pane.seen.deck.getTooltip({x: 0, y: 0})).toEqual({text: 'tip'});
    });
  });
});

describe('map context menu actions', () => {
  const originalConfig = {...getApplicationConfig()};
  afterEach(() => initApplicationConfig(originalConfig));

  const note = (id: string, isVisible: boolean) => ({id, kind: AnnotationKind.TEXT, isVisible});

  function renderMenuPane({
    annotations = [] as ReturnType<typeof note>[],
    annotationActive = false,
    index = 0,
    deck = null as any,
    children = null as React.ReactNode
  } = {}) {
    initApplicationConfig({enableAnnotations: true});
    (MapContainer.prototype._renderMap as jest.Mock).mockReturnValue(<div>{children}</div>);
    const visStateActions = {updateAnnotation: jest.fn(), addAnnotation: jest.fn()};
    const uiStateActions = {toggleMapControl: jest.fn()};
    const ref = createRef<any>();
    const mapState = {...INITIAL_MAP_STATE, width: 400, height: 300};
    const element = (extraVisState = {}) => (
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <MapViewStateContextProvider mapState={mapState}>
            <MapContainer
              ref={ref}
              index={index}
              mapState={mapState}
              mapStyle={INITIAL_MAP_STYLE}
              mapControls={{
                ...INITIAL_UI_STATE.mapControls,
                annotation: {...INITIAL_UI_STATE.mapControls.annotation, active: annotationActive}
              }}
              visState={{...INITIAL_VIS_STATE, annotations, ...extraVisState}}
              visStateActions={visStateActions}
              uiStateActions={uiStateActions}
              mapStateActions={{updateMap: jest.fn()}}
            />
          </MapViewStateContextProvider>
        </IntlProvider>
      </ThemeProvider>
    );
    const view = render(element());
    ref.current._deck = deck;
    const map = view.container.firstElementChild as HTMLElement;
    jest
      .spyOn(map, 'getBoundingClientRect')
      .mockReturnValue({left: 0, top: 0, width: 400, height: 300} as DOMRect);
    return {
      map,
      visStateActions,
      uiStateActions,
      update: (extraVisState: Record<string, any>) => view.rerender(element(extraVisState)),
      rightClick: (target: Element = map, from = {clientX: 200, clientY: 150}) => {
        // jsdom has no PointerEvent, so fireEvent.pointerDown would lose the button and position.
        fireEvent(target, new MouseEvent('pointerdown', {bubbles: true, button: 2, ...from}));
        fireEvent.contextMenu(target, {clientX: 200, clientY: 150});
      }
    };
  }
  const menu = () => screen.queryByRole('menu');

  test.each([
    {annotationActive: false, index: 1},
    {annotationActive: true, index: 0}
  ])(
    'adds an annotation at the clicked point (panel open=$annotationActive, map $index)',
    ({annotationActive, index}) => {
      const pane = renderMenuPane({
        annotations: [note('hidden', false), note('shown', true)],
        annotationActive,
        index
      });
      pane.rightClick();
      fireEvent.click(screen.getByRole('menuitem', {name: 'Add Annotation'}));
      const [[added]] = pane.visStateActions.addAnnotation.mock.calls;
      expect(added.mapIndex).toBe(index);
      // The click was in the middle of the map.
      expect(added.anchorPoint[0]).toBeCloseTo(INITIAL_MAP_STATE.longitude, 4);
      expect(added.anchorPoint[1]).toBeCloseTo(INITIAL_MAP_STATE.latitude, 4);
      // Hidden annotations come back so the new one does not appear alone.
      expect(pane.visStateActions.updateAnnotation.mock.calls).toEqual([
        ['hidden', {isVisible: true}]
      ]);
      expect(pane.uiStateActions.toggleMapControl.mock.calls).toEqual(
        annotationActive ? [] : [['annotation', index]]
      );
      expect(menu()).not.toBeInTheDocument();
    }
  );

  test('hides every visible annotation, or shows them all once all are hidden', () => {
    const some = renderMenuPane({annotations: [note('a', true), note('b', false)]});
    some.rightClick();
    fireEvent.click(screen.getByRole('menuitem', {name: 'Hide Annotations'}));
    expect(some.visStateActions.updateAnnotation.mock.calls).toEqual([['a', {isVisible: false}]]);
    expect(menu()).not.toBeInTheDocument();
    cleanup();

    const none = renderMenuPane({annotations: [note('a', false), note('b', false)]});
    none.rightClick();
    fireEvent.click(screen.getByRole('menuitem', {name: 'Show Annotations'}));
    expect(none.visStateActions.updateAnnotation.mock.calls).toEqual([
      ['a', {isVisible: true}],
      ['b', {isVisible: true}]
    ]);
  });

  test('stays closed after a right-drag and over controls drawn on the map', () => {
    const pane = renderMenuPane({children: <div className="map-control">Legend</div>});
    pane.rightClick();
    expect(menu()).toBeInTheDocument();
    pane.rightClick(pane.map, {clientX: 150, clientY: 150});
    expect(menu()).not.toBeInTheDocument();
    pane.rightClick(screen.getByText('Legend'));
    expect(menu()).not.toBeInTheDocument();
  });

  test('leaves a right-click on a drawn shape to the shape menu', () => {
    const pickMultipleObjects = jest.fn(() => [{object: {id: 'shape'}}]);
    const canvas = {getBoundingClientRect: () => ({left: 20, top: 10})};
    const pane = renderMenuPane({deck: {canvas, pickMultipleObjects}});
    pane.rightClick();
    expect(menu()).not.toBeInTheDocument();
    expect(pickMultipleObjects).toHaveBeenCalledWith(expect.objectContaining({x: 180, y: 140}));

    pickMultipleObjects.mockReturnValue([]);
    pane.rightClick();
    expect(menu()).toBeInTheDocument();
  });

  test('still opens when deck.gl cannot pick', () => {
    const pickMultipleObjects = () => {
      throw new Error('Deck is not ready');
    };
    const canvas = {getBoundingClientRect: () => ({left: 0, top: 0})};
    renderMenuPane({deck: {canvas, pickMultipleObjects}}).rightClick();
    expect(menu()).toBeInTheDocument();
  });

  test('closes when a tooltip appears and does not reopen after it goes away', () => {
    const pane = renderMenuPane();
    pane.rightClick();
    expect(menu()).toBeInTheDocument();
    pane.update({hoverInfo: {layer: {id: 'points'}}});
    expect(menu()).not.toBeInTheDocument();
    pane.update({hoverInfo: undefined});
    expect(menu()).not.toBeInTheDocument();
  });
});
