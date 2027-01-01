// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {MapView, type MapViewState} from '@deck.gl/core';
import {TileLayer} from '@deck.gl/geo-layers';
import {
  DEFAULT_MAPBOX_API_URL,
  EMPTY_MAPBOX_STYLE,
  FILTER_VIEW_TYPES,
  FILTER_TYPES,
  GLOBE_MIN_ZOOM,
  GLOBE_MAX_ZOOM,
  MapSplitMode
} from '@kepler.gl/constants';
import {getLayerBlendingParameters, getBaseMapLibrary} from '@kepler.gl/utils';
import {
  addGlobeTopLayers,
  getGlobeBaseLayers,
  getGlobeTopLayers,
  KeplerGlobeView
} from '@kepler.gl/deckgl-layers';
import {computeDeckLayers} from '@kepler.gl/reducers';
import {isMapboxURL, transformMapboxUrl} from 'maplibregl-mapbox-request-transformer';
import {point} from '@turf/helpers';
import {transformTranslate} from '@turf/transform-translate';
import {InteractionConfig, LayerCallbacks, MapState, TimeRangeFilter} from '@kepler.gl/types';

import {projectDataTimeFrame} from '../animation/data-time-frame';
import type {MapContainerProps} from '../map-container';
import {
  CustomGlobeBasemap,
  getCustomGlobeBasemapLayers,
  getGlobeBasemapSource
} from '../map/globe-basemap';

type KeplerState = {
  visState: any;
  mapState: any;
  mapStyle: any;
  customGlobeBasemap?: CustomGlobeBasemap;
};

export function isDualViewMode(mapState: Pick<MapState, 'isSplit' | 'mapSplitMode'>): boolean {
  return mapState.isSplit && mapState.mapSplitMode === MapSplitMode.DUAL_MAP;
}

type MapboxLayerRef = {
  id: string;
} & Record<string, any>;

// luma.gl defaults `debug` to true whenever NODE_ENV !== 'production', which
// instruments every render pass with a TIME_ELAPSED_EXT timer query. WebGL2 only
// allows one such query to be active at a time, and the globe export renders
// several passes per frame, so the debug context throws INVALID_OPERATION and
// takes the whole export modal down. Export previews are throwaway render
// targets that don't need the validation layer.

/** Device props for export previews that own their canvas and read pixels back off it. */
export const EXPORT_DECK_DEVICE_PROPS = {
  type: 'webgl' as const,
  webgl: {preserveDrawingBuffer: true},
  debug: false
};

/** Device props for export previews that draw as an overlay on top of a basemap. */
export const EXPORT_OVERLAY_DEVICE_PROPS = {
  type: 'webgl' as const,
  webgl: {stencil: true},
  debug: false
};

const linear: (p: number) => number = p => p;
const hold: (p: number) => number = p => (p === 1 ? 1 : 0);

type TimeRangeFilterKeyframes = {
  keyframes: {value: number | [number, number]}[];
  easings: (p: number) => number;
  timings?: number[];
};

function getKeyFramesFree(filter: TimeRangeFilter): TimeRangeFilterKeyframes {
  const delta = filter.value[1] - filter.value[0];
  return {
    keyframes: [
      {value: [filter.domain[0], filter.domain[0] + delta]},
      {value: [filter.domain[1] - delta, filter.domain[1]]}
    ],
    easings: linear
  };
}

export function getTimeRangeFilterKeyframes({
  filter,
  timings
}: {
  filter: TimeRangeFilter;
  timings: number[];
}): TimeRangeFilterKeyframes {
  if (filter.type !== FILTER_TYPES.timeRange) {
    throw new Error("filter type must be 'timeRange'.");
  }

  const duration = timings[1] - timings[0];

  switch (filter.animationWindow) {
    default:
    case 'free': {
      return getKeyFramesFree(filter);
    }
    case 'incremental': {
      return {
        keyframes: [
          {value: [filter.value[0], filter.value[0] + 1]},
          {value: [filter.value[0], filter.domain[1]]}
        ],
        easings: linear
      };
    }
    case 'point': {
      return {
        keyframes: [{value: filter.domain[0]}, {value: filter.domain[1]}],
        easings: linear
      };
    }
    case 'interval': {
      const {plotType, timeBins, dataId} = filter;
      const {interval} = plotType;

      const bins = timeBins?.[dataId[0]]?.[interval];

      if (!interval || !bins || bins.length === 0) {
        return getKeyFramesFree(filter);
      }

      return {
        timings: [...bins.map((_, idx) => timings[0] + (duration * idx) / bins.length), timings[1]],
        // Hubble's interval evaluator returns the start of the current segment.
        // A terminal hold gives the last bin its own segment instead of leaving
        // the animation on the penultimate bin through the end of the recording.
        // Time filters include both endpoints; histogram bins exclude x1.
        keyframes: [...bins, bins[bins.length - 1]].map(bin => ({
          value: [bin.x0, Math.max(bin.x0, bin.x1 - 1)]
        })),
        easings: hold
      };
    }
  }
}

export function getBeforeLayerId(topMapStyle: any, bottomMapStyle: any): MapboxLayerRef | null {
  if (topMapStyle?.layers?.length && bottomMapStyle?.layers?.length) {
    const firstTopLayer = topMapStyle.layers[0];
    const firstTopLayerIdx = bottomMapStyle.layers.findIndex(
      (layer: MapboxLayerRef) => layer.id === firstTopLayer.id
    );
    const beforeIdx = firstTopLayerIdx - 1;
    return beforeIdx > -1 ? bottomMapStyle.layers[beforeIdx] : null;
  }
  return null;
}

export function getStaticMapProps(
  keplerState: KeplerState,
  onViewChange: (viewState: Record<string, any>) => void,
  mapboxApiAccessToken: string,
  mapboxApiUrl: string = DEFAULT_MAPBOX_API_URL,
  transformRequest?: MapContainerProps['transformRequest']
): Record<string, any> {
  const currentStyle = keplerState.mapStyle?.mapStyles?.[keplerState.mapStyle.styleType];
  const accessToken = currentStyle?.accessToken || mapboxApiAccessToken;
  const isMapbox = getBaseMapLibrary(currentStyle) === 'mapbox';
  const isGlobe = Boolean(keplerState.mapState?.globe?.enabled);

  const mapboxTransformRequest = (url: string, resourceType: string) => {
    if (isMapboxURL(url)) {
      return transformMapboxUrl(url, resourceType, accessToken);
    }
    return {url};
  };

  // In globe mode the deck.gl GlobeView renders the planet + basemap tiles as
  // deck layers on a transparent canvas, so the flat maplibre base map must be
  // suppressed (otherwise a 2D Mercator basemap would render behind the globe).
  const bottomMapStyle = isGlobe
    ? EMPTY_MAPBOX_STYLE
    : isMapbox
    ? convertMapboxStyleUrls(keplerState.mapStyle?.bottomMapStyle, accessToken)
    : keplerState.mapStyle?.bottomMapStyle;

  return {
    ...keplerState.mapState,
    // The native control inserts the style's attribution as raw HTML.
    attributionControl: false,
    preserveDrawingBuffer: true,
    mapboxApiAccessToken: accessToken,
    mapboxApiUrl,
    transformRequest: transformRequest ?? mapboxTransformRequest,
    mapStyle: bottomMapStyle,
    onViewportChange: onViewChange,
    mapLib: import('maplibre-gl')
  };
}

/**
 * Convert mapbox:// URLs inside a Mapbox style object to HTTPS API URLs
 * so that maplibre-gl can fetch them directly.
 */
function convertMapboxStyleUrls(style: any, accessToken: string): any {
  if (!style || typeof style !== 'object') return style;

  const converted = {...style};

  if (typeof converted.sprite === 'string' && isMapboxURL(converted.sprite)) {
    converted.sprite = transformMapboxUrl(converted.sprite, 'Sprite', accessToken)?.url;
  }

  if (typeof converted.glyphs === 'string' && isMapboxURL(converted.glyphs)) {
    converted.glyphs = transformMapboxUrl(converted.glyphs, 'Glyphs', accessToken)?.url;
  }

  if (converted.sources) {
    const newSources: Record<string, any> = {};
    for (const [key, source] of Object.entries<any>(converted.sources)) {
      if (source?.url && isMapboxURL(source.url)) {
        newSources[key] = {
          ...source,
          url: transformMapboxUrl(source.url, 'Source', accessToken)?.url
        };
      } else {
        newSources[key] = source;
      }
    }
    converted.sources = newSources;
  }

  return converted;
}

function getHubbleParameters(keplerState: KeplerState): Record<string, any> {
  return getLayerBlendingParameters(keplerState.visState.layerBlending);
}

/**
 * Same rule as the live globe in map-container: deck-wide blending would also
 * apply to the globe's own layers (atmosphere, surface, depth disk), so only the
 * data layers receive it, through `mapState.layerParameters`. `normal` is omitted
 * because it would override intentional `blend: false` settings.
 */
function getGlobeDataLayerState(keplerState: KeplerState): KeplerState {
  const {layerBlending} = keplerState.visState;
  if (!layerBlending || layerBlending === 'normal') return keplerState;
  return {
    ...keplerState,
    mapState: {...keplerState.mapState, layerParameters: getHubbleParameters(keplerState)}
  };
}

export function getHubbleDeckGlProps(
  keplerState: KeplerState,
  mapboxApiAccessToken: string,
  mapboxApiUrl: string = DEFAULT_MAPBOX_API_URL
): Record<string, any> {
  const globe = keplerState.mapState?.globe;
  const isGlobe = Boolean(globe?.enabled);

  if (!isGlobe) {
    return {
      parameters: getHubbleParameters(keplerState),
      controller: true,
      views: new MapView({
        id: 'mapbox',
        farZMultiplier: 1.2
      })
    };
  }

  // Globe video export: mirror the interactive globe render path in map-container.
  // - Use a GlobeView so the camera/projection curve data around the sphere.
  // - Provide layers explicitly (globe base layers + kepler data layers + globe
  //   top layers). When `deckProps.layers` is set, hubble's preview uses them
  //   verbatim (skipping its internal 2D-only createKeplerLayers path), and the
  //   kepler layers are built from `mapState.globe`, so composite layers (e.g.
  //   the heatmap) emit their globe-conforming sublayers.
  const globeBaseLayers = getGlobeExportBaseLayers(keplerState, mapboxApiAccessToken);
  const globeTopLayers = getGlobeTopLayers({
    globe,
    zoom: keplerState.mapState.zoom - (keplerState.mapState.zoomOffset || 0)
  });
  const dataLayers = computeDeckLayers(getGlobeDataLayerState(keplerState), {
    primaryMap: true,
    mapboxApiAccessToken,
    mapboxApiUrl
  });

  // hubble's video-export preview renders a bare <DeckGL> in the disableBaseMap
  // (globe) branch and — unlike its mapbox branch — never forwards a viewState.
  // With `controller: true` deck.gl then constructs a controller state from an
  // empty view state, and GlobeState/MapState assert on the missing
  // latitude/longitude/zoom ("assertion failed at new MapState/GlobeState").
  // That degenerate viewport also leaves tile/MVT base layers permanently
  // "not loaded", so hubble's `layers.every(l => l.isLoaded)` capture gate never
  // fires and the export hangs. Provide an explicit initialViewState (deck.gl
  // uses it to seed the controller when no controlled viewState is supplied) so
  // the globe camera is valid, tiles resolve, and interaction works.
  const {longitude, latitude, zoom, pitch, bearing, minZoom, maxZoom} = keplerState.mapState || {};
  const initialViewState = {
    longitude,
    latitude,
    zoom,
    pitch: pitch || 0,
    bearing: bearing || 0,
    minZoom: minZoom ?? GLOBE_MIN_ZOOM,
    maxZoom: maxZoom ?? GLOBE_MAX_ZOOM
  };

  return {
    // Blending goes to the data layers only, see getGlobeDataLayerState.
    parameters: {cull: true},
    // Match the interactive globe controller bounds so panning/zoom feels the
    // same in the preview as on the main map.
    controller: {
      minZoom: minZoom ?? GLOBE_MIN_ZOOM,
      maxZoom: maxZoom ?? GLOBE_MAX_ZOOM
    },
    initialViewState,
    views: new KeplerGlobeView({
      resolution: 5,
      // clearColor:false (not a solid color) is deliberate and mirrors the
      // interactive map: deck.gl applies a View's clearColor in EVERY pass
      // including the picking pass, forcing alpha to 255. In the picking buffer
      // the alpha byte encodes the layer index, so a solid clear makes deck.gl
      // decode every pixel as a non-existent layer ("Picked non-existent layer.
      // Is picking buffer corrupt?") whenever the controller picks on hover.
      // Skipping the color clear keeps the picking buffer's 0 alpha intact; the
      // sphere itself stays opaque via the globe-background SolidPolygonLayer.
      clear: true,
      clearColor: false
    }),
    layers: [
      ...globeBaseLayers,
      ...addGlobeTopLayers(
        scaleGlobeExportTileLayers(dataLayers, keplerState.mapState.zoomOffset || 0),
        globeTopLayers
      )
    ]
  };
}

/** Tile selection uses viewport zoom, so retain live-map detail after fitting the preview. */
function scaleGlobeExportTileLayers(layers: any[], zoomOffset: number): any[] {
  if (!zoomOffset) return layers;
  return layers.map(layer =>
    Array.isArray(layer)
      ? scaleGlobeExportTileLayers(layer, zoomOffset)
      : layer instanceof TileLayer
      ? layer.clone({zoomOffset: (layer.props.zoomOffset || 0) - zoomOffset})
      : layer
  );
}

/** Preserve source-map tile detail and atmosphere fades in the smaller export viewport. */
function getGlobeExportBaseLayers(
  keplerState: KeplerState,
  mapboxApiAccessToken = '',
  mapIndex = 0
) {
  const {globe, latitude, zoom, zoomOffset = 0} = keplerState.mapState;
  const basemapLayers = getCustomGlobeBasemapLayers(keplerState.customGlobeBasemap, {
    mapState: keplerState.mapState,
    mapStyle: keplerState.mapStyle,
    mapIndex,
    isExport: true
  });
  return scaleGlobeExportTileLayers(
    getGlobeBaseLayers({
      ...getGlobeBasemapSource(keplerState.mapStyle, mapboxApiAccessToken),
      globe,
      mapStyleType: keplerState.mapStyle?.styleType,
      latitude,
      zoom: zoom - zoomOffset,
      basemapLayers
    }),
    zoomOffset
  );
}

function getExportLayerCallbacks(
  keplerState: KeplerState,
  onLayerError?: (error: Error) => void
): LayerCallbacks | undefined {
  if (!onLayerError) return undefined;
  return {
    onLayerError: (_index, error) => onLayerError(error),
    onTilesetLoadError: (index, kind) => {
      // Tile3D reports a failed request as loaded so the live spinner can stop.
      // Captures must reject the missing tileset; null only clears a prior error.
      if (kind === null) return;
      const layer = keplerState.visState.layers[index];
      onLayerError(
        new Error(
          `Tileset for layer "${layer.config.label || layer.id}" could not load. ${
            kind === 'token' ? 'Check its access token.' : 'Check its URL and connection.'
          }`
        )
      );
    }
  };
}

/**
 * Build a fresh set of globe layers (base + data + top) for a given split-map
 * index. Used by the swipe export preview, which mounts two independent Deck
 * instances: each side needs its OWN layer instances (deck.gl Layer objects are
 * stateful and bound to a single Deck) and its own `mapIndex` so the split-map
 * layer visibility is respected on each half of the swipe.
 */
export function getGlobeExportLayers(
  keplerState: KeplerState,
  {
    mapIndex,
    mapboxApiAccessToken,
    mapboxApiUrl,
    viewState,
    animationTimeMs,
    onLayerError
  }: {
    mapIndex: number;
    mapboxApiAccessToken?: string;
    mapboxApiUrl?: string;
    viewState?: MapViewState;
    animationTimeMs?: number;
    onLayerError?: (error: Error) => void;
  }
) {
  const globe = keplerState.mapState?.globe;
  const frameState = {
    ...keplerState,
    visState: projectDataTimeFrame(keplerState.visState, animationTimeMs),
    animationTimeMs,
    mapState: {...keplerState.mapState, ...viewState}
  };
  const globeBaseLayers = getGlobeExportBaseLayers(frameState, mapboxApiAccessToken, mapIndex);
  const globeTopLayers = getGlobeTopLayers({
    globe,
    zoom: frameState.mapState.zoom - (frameState.mapState.zoomOffset || 0)
  });
  // Same as hubble createKeplerLayers: fold the animated camera into mapState so
  // zoom-dependent props (scatterplot radiusScale) update each frame.
  const dataLayers = computeDeckLayers(
    getGlobeDataLayerState(frameState),
    {
      mapIndex,
      primaryMap: mapIndex === 0,
      mapboxApiAccessToken,
      mapboxApiUrl
    },
    getExportLayerCallbacks(keplerState, onLayerError)
  );
  return [
    ...globeBaseLayers,
    ...addGlobeTopLayers(
      scaleGlobeExportTileLayers(dataLayers, frameState.mapState.zoomOffset || 0),
      globeTopLayers
    )
  ];
}

/** Use the same opacity and split-visibility rules as the live map for each frame. */
export function getFlatExportLayers(
  keplerState: KeplerState,
  {
    mapIndex,
    viewState,
    beforeId,
    animationTimeMs,
    onLayerError
  }: {
    mapIndex: number;
    viewState?: MapViewState;
    beforeId?: string;
    animationTimeMs?: number;
    onLayerError?: (error: Error) => void;
  }
) {
  if (!keplerState.visState.layerData?.length) return [];
  return (
    computeDeckLayers(
      {
        ...keplerState,
        visState: projectDataTimeFrame(keplerState.visState, animationTimeMs),
        animationTimeMs,
        mapState: {...keplerState.mapState, ...viewState}
      },
      {mapIndex, primaryMap: false},
      getExportLayerCallbacks(keplerState, onLayerError)
    )
      .flat(Infinity)
      // Capture must not wait for asynchronous resources belonging to invisible layers.
      .filter((layer: any) => layer && layer.props?.visible !== false)
      .map((layer: any) => layer.clone({pickable: false, beforeId}))
  );
}

/** Match authored fade thresholds to a resized image or video export camera without changing saved settings. */
export function scaleZoomOpacityForVideoExport<T extends InteractionConfig | undefined>(
  interactionConfig: T,
  zoomOffset: number
): T {
  const zoomOpacity = interactionConfig?.zoomOpacity;
  if (!zoomOpacity || !Number.isFinite(zoomOffset) || zoomOffset === 0) return interactionConfig;
  return {
    ...interactionConfig,
    zoomOpacity: {
      ...zoomOpacity,
      config: {
        ...zoomOpacity.config,
        controllers: (zoomOpacity.config?.controllers || []).map(controller => ({
          ...controller,
          stops: {
            appear: controller.stops.appear + zoomOffset,
            full: controller.stops.full + zoomOffset,
            fade: controller.stops.fade + zoomOffset,
            gone: controller.stops.gone + zoomOffset
          }
        }))
      }
    }
  };
}

export function getAnimatableFilters(keplerState: KeplerState): TimeRangeFilter[] {
  const filters = keplerState.visState?.filters || [];
  return filters.filter(
    (f: any) =>
      f.type === FILTER_TYPES.timeRange &&
      (f.view === FILTER_VIEW_TYPES.enlarged || f.syncedWithLayerTimeline)
  );
}

// --- Video export utilities (inlined from @hubble.gl internals) ---

type VideoExportViewState = MapViewState & {
  width?: number;
  height?: number;
  altitude?: number;
  globe?: {enabled?: boolean};
  zoomOffset?: number;
};

type ScaledVideoViewState = MapViewState & {
  zoomOffset?: number;
  width: number;
  height: number;
  altitude?: number;
};

export function scaleToVideoExport(
  viewState: VideoExportViewState,
  container: {width: number; height: number}
): ScaledVideoViewState {
  // Keep the camera pointed at the same lat/lng as the main map. The previous
  // WebMercatorViewport.fitBounds(screen-corners) path recentered the view:
  // with pitch/bearing it uses the AABB of a trapezoid, and at globe zooms a
  // mercator unproject silently pulls the target toward the equator.
  const isGlobe = Boolean(viewState.globe?.enabled);
  const srcWidth = Number(viewState.width) || 0;
  const srcHeight = Number(viewState.height) || 0;
  const zoomDelta =
    srcWidth > 0 && srcHeight > 0
      ? Math.log2(Math.min(container.width / srcWidth, container.height / srcHeight)) || 0
      : 0;
  const zoom = viewState.zoom + zoomDelta;
  const minZoom = Math.max(-2, (viewState.minZoom ?? 0) + zoomDelta);

  return {
    longitude: viewState.longitude,
    latitude: viewState.latitude,
    zoom,
    pitch: viewState.pitch,
    bearing: viewState.bearing,
    altitude: viewState.altitude,
    // Flat previews can need negative zoom even when the authored camera is
    // above zero. Move its limits with the camera so MapLibre does not enlarge
    // the fitted view; -2 is the lowest minimum its public setter accepts.
    minZoom,
    maxZoom:
      viewState.maxZoom === undefined
        ? undefined
        : Math.max(minZoom, viewState.maxZoom + zoomDelta),
    // Globe zoom is also measured in pixels. Shift its controller limits with
    // the preview, or the controller/tour clamp would undo the resize. Retain
    // the cumulative offset for layer sizing and authored-camera evaluation.
    ...(isGlobe
      ? {
          minZoom: GLOBE_MIN_ZOOM + (viewState.zoomOffset || 0) + zoomDelta,
          maxZoom: GLOBE_MAX_ZOOM + (viewState.zoomOffset || 0) + zoomDelta,
          zoomOffset: (viewState.zoomOffset || 0) + zoomDelta
        }
      : {}),
    width: container.width,
    height: container.height
  };
}

export function parseSetCameraType(strCameraType: string, viewState: MapViewState): MapViewState {
  const modifiedViewState: any = {...viewState};
  const match = strCameraType.match(/\b(?!to)\b\S+\w/g);
  if (!match) return modifiedViewState;

  const turfPoint = point([modifiedViewState.longitude, modifiedViewState.latitude]);

  if (match[0] === 'Orbit') {
    modifiedViewState.bearing = modifiedViewState.bearing + parseInt(match[1], 10);
  }

  const directions = new Set(['East', 'South', 'West', 'North']);
  if (directions.has(match[0])) {
    const directionMap: Record<string, number> = {East: 270, South: 0, West: 90, North: 180};
    const translatedPoly = transformTranslate(turfPoint, 10, directionMap[match[0]]);
    if (match[0] === 'East' || match[0] === 'West') {
      modifiedViewState.longitude = translatedPoly.geometry.coordinates[0];
    } else {
      modifiedViewState.latitude = translatedPoly.geometry.coordinates[1];
    }
  }

  if (match[0] === 'Zoom') {
    modifiedViewState.zoom += match[1] === 'In' ? 3 : -3;
  }

  return modifiedViewState;
}

type Resolution = {
  value: string;
  label: string;
  width: number;
  height: number;
  aspectRatio: string;
};

export const RESOLUTIONS: Resolution[] = [
  {value: '960x540', label: 'Good (540p)', width: 960, height: 540, aspectRatio: '16:9'},
  {value: '1280x720', label: 'High (720p)', width: 1280, height: 720, aspectRatio: '16:9'},
  {value: '1920x1080', label: 'Full HD (1080p)', width: 1920, height: 1080, aspectRatio: '16:9'},
  {value: '2560x1440', label: 'Quad HD (1440p)', width: 2560, height: 1440, aspectRatio: '16:9'},
  {value: '3840x2160', label: 'Ultra HD (4K)', width: 3840, height: 2160, aspectRatio: '16:9'},
  {value: '640x480', label: 'Good (480p)', width: 640, height: 480, aspectRatio: '4:3'},
  {value: '1280x960', label: 'High (960p)', width: 1280, height: 960, aspectRatio: '4:3'},
  {value: '1920x1440', label: 'Highest (1440p)', width: 1920, height: 1440, aspectRatio: '4:3'}
];

export function getResolutionSetting(value: string): Resolution {
  const preset = RESOLUTIONS.find(r => r.value === value);
  if (preset) return preset;
  const dimensions = /^(\d+)x(\d+)$/.exec(value);
  if (dimensions) {
    const width = Number(dimensions[1]);
    const height = Number(dimensions[2]);
    if (width > 0 && height > 0 && width <= 8192 && height <= 8192) {
      return {value, label: value, width, height, aspectRatio: `${width}:${height}`};
    }
  }
  return RESOLUTIONS[0];
}

/** CSS size of the video-export preview, matching hubble's `_getContainer`. */
export function getVideoExportContainer(
  exportVideoWidth: number,
  resolution: string
): {width: number; height: number} {
  const {width, height} = getResolutionSetting(resolution);
  const aspectRatio = width / height;
  return {width: exportVideoWidth, height: exportVideoWidth / aspectRatio};
}
