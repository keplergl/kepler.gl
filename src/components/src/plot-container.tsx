// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// libraries
import React, {useRef, useEffect, useState, useCallback, useMemo} from 'react';
import styled from 'styled-components';
import debounce from 'es-toolkit/compat/debounce';
import {
  exportImageError,
  scaleMapStyleByResolution,
  getCenterAndZoomFromBounds,
  convertToPng,
  getExportImageCamera,
  getScaleFromImageSize
} from '@kepler.gl/utils';
import {findMapBounds, areAnyDeckLayersLoading} from '@kepler.gl/reducers';
import MapContainerFactory from './map-container';
import MapsLayoutFactory from './maps-layout';
import {MapViewStateContextProvider} from './map-view-state-context';

import {EMPTY_MAPBOX_STYLE, EXPORT_IMG_RATIOS, GEOCODER_LAYER_ID} from '@kepler.gl/constants';
import {Effect, SplitMap, ExportImage, ExportImageCamera} from '@kepler.gl/types';
import {
  ActionHandler,
  addNotification,
  setExportImageDataUri,
  setExportImageError,
  setExportImageSetting
} from '@kepler.gl/actions';
import {mapFieldsSelector} from './kepler-gl';
import {scaleZoomOpacityForVideoExport} from './modals/hubble-utils';

const CLASS_FILTER = [
  'maplibregl-control-container',
  'mapboxgl-control-container',
  'attrition-link',
  'attrition-logo',
  'map-control__panel-split-viewport-tools',
  'map-navigation-control'
];
const DOM_FILTER_FUNC = node => {
  const className = typeof node.className === 'string' ? node.className : '';
  if (!className) {
    return true;
  }
  const classes = className.split(/\s+/);
  return !CLASS_FILTER.some(cls => classes.includes(cls));
};
const OUT_OF_SCREEN_POSITION = -9999;
const PNG_EXPORT_LIMIT_ERROR = 'These dimensions exceed your browser’s image export limits.';

/**
 * Calculates legend zoom based on export height
 * Maps export height to a zoom factor between 0.5 and 3
 * @param height - export height in pixels
 * @returns zoom factor for legend panel
 */
function calculateLegendZoom(height: number): number {
  const baseHeight = 1080; // 1x zoom reference height
  const minZoom = 0.5;
  const maxZoom = 3;

  // For initial/invalid heights, avoid shrinking the legend; use no scaling.
  if (!Number.isFinite(height) || height <= 0) {
    return 1;
  }

  // Linear mapping: height / baseHeight gives us the scale
  const zoomFactor = height / baseHeight;
  // Clamp between min and max
  return Math.max(minZoom, Math.min(maxZoom, zoomFactor));
}

PlotContainerFactory.deps = [MapContainerFactory, MapsLayoutFactory];

// Remove mapbox logo in exported map, because it contains non-ascii characters
// Remove split viewport UI controls from exported images when the legend is shown
interface StyledPlotContainerProps {
  $legendZoom?: number;
}

const StyledPlotContainer = styled.div<StyledPlotContainerProps>`
  .maplibregl-ctrl-bottom-left,
  .maplibregl-ctrl-bottom-right,
  .maplibre-attribution-container,
  .mapboxgl-ctrl-bottom-left,
  .mapboxgl-ctrl-bottom-right,
  .mapbox-attribution-container,
  .map-control__panel-split-viewport-tools,
  .map-navigation-control {
    display: none;
  }

  position: absolute;
  top: ${OUT_OF_SCREEN_POSITION}px;
  left: ${OUT_OF_SCREEN_POSITION}px;

  /* Apply zoom to legend/chart panels based on export height */
  .map-control-panel,
  .chart-manager {
    zoom: ${props => props.$legendZoom || 1} !important;
  }
`;

interface StyledMapContainerProps {
  width?: number;
  height?: number;
}

const StyledMapContainer = styled.div<StyledMapContainerProps>`
  width: ${props => props.width}px;
  height: ${props => props.height}px;
  display: flex;
`;

/** Basemap progress of one exported pane. */
type PaneBasemap = {
  map: {isStyleLoaded: () => boolean | void};
  /** Capture generation of the latest render. */
  generation: number;
  /** True from a render until the basemap has loaded and stopped rendering. */
  renderPending: boolean;
  styleLoaded: boolean;
};

export interface PlotContainerProps {
  // Image export settings
  ratio?: string;
  resolution?: string;
  legend?: boolean;
  charts?: boolean;
  transparentBackground?: boolean;
  center?: boolean;
  customMapState?: ExportImageCamera;
  imageSize: ExportImage['imageSize'];
  escapeXhtmlForWebpack?: boolean;

  // Map settings
  mapFields: ReturnType<typeof mapFieldsSelector>;
  splitMaps?: SplitMap[];

  // Callbacks
  setExportImageSetting: typeof setExportImageSetting;
  setExportImageDataUri: typeof setExportImageDataUri;
  setExportImageError: typeof setExportImageError;
  addNotification: ActionHandler<typeof addNotification>;

  // Flags
  enableErrorNotification?: boolean;

  // Optional: override legend header logo during export
  logoComponent?: React.ReactNode;
}

export default function PlotContainerFactory(
  MapContainer: ReturnType<typeof MapContainerFactory>,
  MapsLayout: ReturnType<typeof MapsLayoutFactory>
): React.ComponentType<PlotContainerProps> {
  function PlotContainer({
    // Image export settings
    ratio,
    resolution,
    legend = false,
    charts = false,
    transparentBackground = false,
    center,
    customMapState,
    imageSize,
    escapeXhtmlForWebpack,

    // Map settings
    mapFields,
    splitMaps = [],

    // Callbacks
    setExportImageSetting,
    setExportImageDataUri,
    setExportImageError,
    addNotification,

    // Flags
    enableErrorNotification,
    logoComponent
  }: PlotContainerProps) {
    const plottingAreaRef = useRef<HTMLDivElement>(null);
    const maxDeckRenderEdge = useRef(Infinity);
    const hostOnDeckInitialized: ((deck: unknown, device: unknown) => void) | undefined =
      mapFields.onDeckInitialized;
    const onDeckInitialized = useCallback(
      (deck: unknown, device?: {limits?: {maxTextureDimension2D?: number}}) => {
        const maxEdge = device?.limits?.maxTextureDimension2D;
        if (maxEdge && maxEdge > 0) {
          maxDeckRenderEdge.current = Math.min(maxDeckRenderEdge.current, maxEdge);
        }
        hostOnDeckInitialized?.(deck, device);
      },
      [hostOnDeckInitialized]
    );
    const [plotEffects] = useState<Effect[]>(() =>
      mapFields.visState.effects.map(effect => effect.clone())
    );

    const {mapState} = mapFields;
    const {latitude, longitude, zoom, bearing, pitch} = getExportImageCamera(customMapState);
    // Depend on the values: hosts may pass an equal camera in a new object on every render.
    const cameraOverride = useMemo(
      () => getExportImageCamera({latitude, longitude, zoom, bearing, pitch}),
      [latitude, longitude, zoom, bearing, pitch]
    );

    const deckLayersLoadingRef = useRef(true);
    const paneCount = splitMaps.length > 1 ? splitMaps.length : 1;
    const paneBasemapsRef = useRef<PaneBasemap[]>([]);
    const everyPane = useCallback(
      (isReady: (pane: PaneBasemap) => boolean) =>
        Array.from({length: paneCount}, (_, index) => paneBasemapsRef.current[index]).every(
          pane => Boolean(pane) && isReady(pane)
        ),
      [paneCount]
    );
    const screenshotTakenRef = useRef(false);
    const captureGenerationRef = useRef(0);
    const latestCaptureRef = useRef(0);
    const renderedMapStylesRef = useRef<{
      bottomMapStyle: unknown;
      topMapStyle: unknown;
    } | null>(null);

    // Memoize the scale calculation
    const scale = useMemo(() => {
      if (imageSize.scale) {
        return imageSize.scale;
      }

      const calculatedScale = getScaleFromImageSize(
        imageSize.imageW,
        imageSize.imageH,
        mapState.width * (mapState.isSplit ? 2 : 1),
        mapState.height
      );

      return calculatedScale > 0 ? calculatedScale : 1;
    }, [
      imageSize.scale,
      imageSize.imageW,
      imageSize.imageH,
      mapState.width,
      mapState.height,
      mapState.isSplit
    ]);

    // Memoize the legend zoom calculation based on export height
    const legendZoom = useMemo(() => {
      return calculateLegendZoom(imageSize.imageH);
    }, [imageSize.imageH]);

    // Memoize the map style
    const scaledMapStyle = useMemo(() => {
      const mapStyle = mapFields.mapStyle;

      if (transparentBackground) {
        return {
          ...mapStyle,
          bottomMapStyle: EMPTY_MAPBOX_STYLE,
          topMapStyle: undefined
        };
      }

      return {
        ...mapStyle,
        bottomMapStyle: scaleMapStyleByResolution(mapStyle.bottomMapStyle, scale),
        topMapStyle: scaleMapStyleByResolution(mapStyle.topMapStyle, scale)
      };
    }, [mapFields.mapStyle, scale, transparentBackground]);

    const isGlobeMode = Boolean(mapState.globe?.enabled);
    const effectiveBottomMapStyle = isGlobeMode
      ? EMPTY_MAPBOX_STYLE
      : scaledMapStyle.bottomMapStyle ?? EMPTY_MAPBOX_STYLE;
    const effectiveTopMapStyle = isGlobeMode ? undefined : scaledMapStyle.topMapStyle;

    useEffect(() => {
      const previousMapStyles = renderedMapStylesRef.current;
      const mapStyleChanged =
        !previousMapStyles ||
        previousMapStyles.bottomMapStyle !== effectiveBottomMapStyle ||
        previousMapStyles.topMapStyle !== effectiveTopMapStyle;

      captureGenerationRef.current += 1;
      screenshotTakenRef.current = false;
      deckLayersLoadingRef.current = true;
      if (mapStyleChanged) {
        paneBasemapsRef.current.forEach(pane => {
          pane.styleLoaded = false;
        });
      }
      renderedMapStylesRef.current = {
        bottomMapStyle: effectiveBottomMapStyle,
        topMapStyle: effectiveTopMapStyle
      };
    }, [
      effectiveBottomMapStyle,
      effectiveTopMapStyle,
      cameraOverride,
      transparentBackground,
      imageSize.imageW,
      imageSize.imageH,
      scale
    ]);

    // Memoize the retrieveNewScreenshot callback
    const debouncedScreenshot = useMemo(
      () =>
        debounce((captureGeneration: number) => {
          if (captureGeneration !== captureGenerationRef.current) {
            return;
          }
          // After a camera change the basemap loads new tiles, then places and fades in labels.
          // Its render events schedule the capture again once it settles.
          if (!everyPane(pane => !pane.renderPending && Boolean(pane.map.isStyleLoaded()))) {
            screenshotTakenRef.current = false;
            return;
          }
          if (plottingAreaRef.current) {
            // Captures can overlap and finish out of order. Only the newest one counts.
            latestCaptureRef.current += 1;
            const captureId = latestCaptureRef.current;
            const isCurrent = () =>
              captureGeneration === captureGenerationRef.current &&
              captureId === latestCaptureRef.current;
            const drawWidth = imageSize.imageW / (splitMaps.length > 1 ? 2 : 1);
            const exceedsDeckLimit =
              ratio === EXPORT_IMG_RATIOS.CUSTOM &&
              Math.max(drawWidth, imageSize.imageH) > maxDeckRenderEdge.current;
            const capture = exceedsDeckLimit
              ? Promise.reject(new Error(PNG_EXPORT_LIMIT_ERROR))
              : convertToPng(plottingAreaRef.current, {
                  filter: DOM_FILTER_FUNC,
                  width: imageSize.imageW,
                  height: imageSize.imageH,
                  escapeXhtmlForWebpack,
                  ...(transparentBackground ? {style: {backgroundColor: 'transparent'}} : {})
                });
            capture
              .then(dataUri => {
                if (isCurrent()) {
                  if (dataUri === 'data:,') {
                    throw new Error(PNG_EXPORT_LIMIT_ERROR);
                  }
                  setExportImageDataUri(dataUri);
                }
              })
              .catch(err => {
                if (isCurrent()) {
                  setExportImageError(err);
                  if (enableErrorNotification) {
                    addNotification(exportImageError({err}));
                  }
                }
              });
          }
        }, 500),
      [
        imageSize.imageW,
        imageSize.imageH,
        ratio,
        splitMaps.length,
        everyPane,
        escapeXhtmlForWebpack,
        transparentBackground,
        setExportImageDataUri,
        setExportImageError,
        enableErrorNotification,
        addNotification
      ]
    );

    useEffect(() => () => debouncedScreenshot.cancel(), [debouncedScreenshot]);

    const retrieveNewScreenshot = useCallback(
      () => debouncedScreenshot(captureGenerationRef.current),
      [debouncedScreenshot]
    );

    const tryScreenshot = useCallback(() => {
      if (!deckLayersLoadingRef.current && everyPane(pane => pane.styleLoaded)) {
        screenshotTakenRef.current = true;
        retrieveNewScreenshot();
      }
    }, [retrieveNewScreenshot, everyPane]);

    // Fallback: if layers never finish loading, capture after timeout
    useEffect(() => {
      const timer = setTimeout(() => {
        if (!screenshotTakenRef.current) {
          deckLayersLoadingRef.current = false;
          tryScreenshot();
        }
      }, 30000);
      return () => clearTimeout(timer);
    }, [tryScreenshot, cameraOverride]);

    // Runs once no pane has rendered for a while
    const debouncedMapRender = useMemo(
      () =>
        debounce(() => {
          paneBasemapsRef.current.forEach(pane => {
            if (pane.map.isStyleLoaded()) {
              pane.renderPending = false;
              // A render from before the latest change cannot vouch for a new map style.
              if (pane.generation === captureGenerationRef.current) {
                pane.styleLoaded = true;
              }
            }
          });
          tryScreenshot();
        }, 500),
      [tryScreenshot]
    );

    useEffect(
      () => () => {
        debouncedMapRender.cancel();
        paneBasemapsRef.current.forEach(pane => {
          pane.renderPending = false;
        });
      },
      [debouncedMapRender]
    );

    // Each pane reports its own basemap
    const onPaneMapRender = useMemo(
      () =>
        Array.from({length: paneCount}, (_, index) => map => {
          paneBasemapsRef.current[index] = {
            map,
            generation: captureGenerationRef.current,
            renderPending: true,
            styleLoaded: Boolean(paneBasemapsRef.current[index]?.styleLoaded)
          };
          debouncedMapRender();
        }),
      [paneCount, debouncedMapRender]
    );

    const deckRenderCallbacks = useMemo(
      () => ({
        onDeckAfterRender: (deckProps: Record<string, unknown>) => {
          const layers = deckProps.layers as any[];
          if (!layers) return;
          const stillLoading = areAnyDeckLayersLoading(layers);
          if (deckLayersLoadingRef.current && !stillLoading) {
            deckLayersLoadingRef.current = false;
            tryScreenshot();
          }
          deckLayersLoadingRef.current = stillLoading;
        }
      }),
      [tryScreenshot]
    );

    // Initial setup effect
    useEffect(() => {
      setExportImageSetting({processing: true});
    }, [setExportImageSetting]);

    // Screenshot update effect
    const requestedCameraRef = useRef(cameraOverride);
    useEffect(() => {
      const cameraChanged = requestedCameraRef.current !== cameraOverride;
      requestedCameraRef.current = cameraOverride;
      if (
        ratio !== undefined ||
        resolution !== undefined ||
        legend !== undefined ||
        charts !== undefined ||
        transparentBackground !== undefined
      ) {
        // The reducer cannot see a camera passed directly as a prop, so drop the old PNG here.
        setExportImageSetting({
          processing: true,
          ...(cameraChanged ? {imageDataUri: '', error: false} : {})
        });
        tryScreenshot();
      }
    }, [
      ratio,
      resolution,
      legend,
      charts,
      transparentBackground,
      cameraOverride,
      scale,
      setExportImageSetting,
      tryScreenshot
    ]);

    // Memoize size calculations
    const {size, width, height} = useMemo(() => {
      const size = {
        width: imageSize.imageW || 1,
        height: imageSize.imageH || 1
      };
      const isSplit = splitMaps.length > 1;
      return {
        size,
        width: size.width / (isSplit ? 2 : 1),
        height: size.height
      };
    }, [imageSize.imageW, imageSize.imageH, splitMaps.length]);

    // Memoize map state
    const newMapState = useMemo(() => {
      const zoomOffset = Math.log2(scale) || 0;
      let centeredCamera: ExportImageCamera = {};

      if (center) {
        const renderedLayers = mapFields.visState.layers.filter(
          (layer, idx) =>
            layer.id !== GEOCODER_LAYER_ID &&
            layer.shouldRenderLayer(mapFields.visState.layerData[idx])
        );
        const bounds = findMapBounds(renderedLayers);
        // Fit at the unscaled size: the export scale is applied once, through zoomOffset below.
        const centerAndZoom = getCenterAndZoomFromBounds(bounds, {
          width: width / scale,
          height: height / scale
        });
        if (centerAndZoom) {
          centeredCamera = getExportImageCamera({
            longitude: centerAndZoom.center[0],
            latitude: centerAndZoom.center[1],
            zoom: centerAndZoom.zoom
          });
        }
      }

      // Explicit camera fields win; centering fills in the ones the host left out.
      const camera = {...centeredCamera, ...cameraOverride};
      const baseMapState = {
        ...mapState,
        ...camera,
        width,
        height,
        zoom: (camera.zoom ?? mapState.zoom) + zoomOffset,
        zoomOffset
      };

      // Independent split panes read their own camera from the view-state context.
      // Give each pane the exported size, which layers use to decide what is in view.
      // Override only the requested camera fields and apply the export scale to each pane's zoom.
      if (mapState.isSplit && !mapState.isViewportSynced && mapState.splitMapViewports?.length) {
        return {
          ...baseMapState,
          splitMapViewports: mapState.splitMapViewports.map(viewport => ({
            ...viewport,
            ...cameraOverride,
            width,
            height,
            zoom: (cameraOverride.zoom ?? viewport.zoom ?? mapState.zoom) + zoomOffset
          }))
        };
      }

      return baseMapState;
    }, [mapState, cameraOverride, width, height, scale, center, mapFields.visState]);

    // Memoize map props
    const mapProps = useMemo(
      () => ({
        ...mapFields,
        mapStyle: scaledMapStyle,
        mapState: newMapState,
        transparentBackground,
        mapControls: {
          mapLegend: {
            show: Boolean(legend),
            active: true,
            settings: mapFields.mapControls?.mapLegend?.settings
          },
          chart: {
            show: false,
            active: Boolean(charts)
          }
        },
        onDeckInitialized,
        isExport: true,
        deckGlProps: {
          ...mapFields.deckGlProps,
          _isExport: true,
          useDevicePixels: false,
          deviceProps: {
            webgl: {
              preserveDrawingBuffer: true
            }
          }
        },
        deckRenderCallbacks,
        visState: {
          ...mapFields.visState,
          // Layers and annotations fade by the export zoom, so move the stops with it.
          interactionConfig: scaleZoomOpacityForVideoExport(
            mapFields.visState.interactionConfig,
            newMapState.zoomOffset
          ),
          effects: plotEffects
        },
        // allow overriding the legend panel logo in export
        logoComponent
      }),
      [
        mapFields,
        scaledMapStyle,
        newMapState,
        legend,
        charts,
        transparentBackground,
        onDeckInitialized,
        deckRenderCallbacks,
        plotEffects,
        logoComponent
      ]
    );

    const isSplit = splitMaps.length > 1;
    const mapContainers = !isSplit ? (
      <MapContainer index={0} primary={true} {...mapProps} onMapRender={onPaneMapRender[0]} />
    ) : (
      <MapsLayout className="plot-container-maps" mapState={newMapState}>
        {splitMaps.map((settings, index) => (
          <MapContainer
            key={index}
            index={index}
            primary={index === 1}
            {...mapProps}
            onMapRender={onPaneMapRender[index]}
          />
        ))}
      </MapsLayout>
    );

    return (
      <StyledPlotContainer className="export-map-instance" $legendZoom={legendZoom}>
        <StyledMapContainer ref={plottingAreaRef} width={size.width} height={size.height}>
          <MapViewStateContextProvider mapState={newMapState}>
            {mapContainers}
          </MapViewStateContextProvider>
        </StyledMapContainer>
      </StyledPlotContainer>
    );
  }

  return React.memo(PlotContainer);
}
