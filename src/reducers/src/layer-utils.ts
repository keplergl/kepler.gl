// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import Console from 'global/console';
import type {Feature as GeoJsonFeature} from 'geojson';

import {GEOCODER_LAYER_ID, LEGEND_FADE_FACTOR, LIGHT_AND_SHADOW_EFFECT} from '@kepler.gl/constants';
import {Layer as DeckLayer} from '@deck.gl/core';
type DeckLayerProps = any;
import {
  Field,
  LayerVisConfig,
  LegendRangeHighlight,
  VisualChannel,
  TooltipField,
  CompareType,
  SplitMapLayers,
  Editor,
  Feature,
  FeatureSelectionContext,
  BindedLayerCallbacks,
  LayerCallbacks,
  Viewport,
  LayerOrderGroup,
  LayerOrder,
  LayerOrderEntry,
  FlatLayerOrder,
  LayerOrderHierarchy
} from '@kepler.gl/types';
import {
  FindDefaultLayerPropsReturnValue,
  FindDefaultLayerProps,
  Layer,
  LayerClassesType,
  RasterTileLayer,
  Tile3DLayer,
  drawProjectedLayersLast,
  projectDeckLayersOnTiles,
  OVERLAY_TYPE_CONST,
  getEditorLayer
} from '@kepler.gl/layers';

import KeplerTable from '@kepler.gl/table';
import {VisState} from '@kepler.gl/schemas';
import {
  isFunction,
  getApplicationConfig,
  getMapLayersFromSplitMaps,
  DataRow,
  isPlainObject,
  getLayerAnimationOpacityFactor,
  getAnimatedVisibility,
  getLayerAnimatedConfig
} from '@kepler.gl/utils';
import {arrayMove, generateHashId} from '@kepler.gl/common-utils';
import {getPickedLayer} from './tooltip-picking';
import {getLayerZoomOpacityFactor} from './interaction-utils';

import {ThreeDBuildingLayer} from '@kepler.gl/deckgl-layers';

export type LayersToRender = {
  [layerId: string]: boolean;
};

export type AggregationLayerHoverData = {
  points: any[];
  cellOutline?: number[][];
  colorValue?: any;
  elevationValue?: any;
  aggregatedData?: Record<
    string,
    {
      measure: string;
      value?: any;
    }
  >;
};

export type LayerHoverProp = {
  data: DataRow | AggregationLayerHoverData | any[] | null;
  fields: Field[];
  fieldsToShow: TooltipField[];
  layer: Layer;
  selectionFeature?: GeoJsonFeature;
  primaryData?: DataRow | AggregationLayerHoverData | any[] | null;
  compareType?: CompareType;
  currentTime?: VisState['animationConfig']['currentTime'];
  timezone?: string | null;
};

/**
 * Find default layers from fields
 */
export function findDefaultLayer(dataset: KeplerTable, layerClasses: LayerClassesType): Layer[] {
  if (!dataset) {
    return [];
  }

  const layerProps = (Object.keys(layerClasses) as Array<keyof LayerClassesType>).reduce(
    (previous, lc) => {
      const result: FindDefaultLayerPropsReturnValue =
        typeof layerClasses[lc].findDefaultLayerProps === 'function'
          ? layerClasses[lc].findDefaultLayerProps(dataset, previous)
          : {props: []};

      const props = Array.isArray(result) ? result : result.props || [];
      const foundLayers = result.foundLayers || previous;

      return foundLayers.concat(
        props.map(p => ({
          ...p,
          type: lc,
          dataId: dataset.id,
          // set arc layer initial visiblity to false, because arcs tend to be too musy
          ...(lc === 'arc' || lc === 'line' ? {isVisible: false} : {})
        }))
      );
    },
    [] as (FindDefaultLayerProps & {type: string})[]
  );

  // go through all layerProps to create layer
  return layerProps.map(props => {
    const layer = new layerClasses[props.type](props);
    return typeof layer.setInitialLayerConfig === 'function' && dataset.dataContainer
      ? layer.setInitialLayerConfig(dataset)
      : layer;
  });
}

/**
 * Applies `patch` to `config.visConfig` only for layers whose `dataId` is in `datasetIdsToPatch`.
 * Layers for datasets that were already on the map are left unchanged — `addDataToMap`
 * Keys whose patch value is `undefined` are skipped so existing visConfig is not cleared.
 */
export function mergeLayerVisConfigForNewDatasets(
  state: VisState,
  patch: Partial<LayerVisConfig> | undefined,
  datasetIdsToPatch: string[]
): VisState {
  if (!patch || !Object.keys(patch).length) {
    return state;
  }

  const hasDefinedPatchValue = (Object.keys(patch) as Array<keyof LayerVisConfig>).some(
    key => patch[key] !== undefined
  );
  if (!hasDefinedPatchValue) {
    return state;
  }

  const datasetIdSet = new Set(datasetIdsToPatch);

  return {
    ...state,
    layers: state.layers.map(layer => {
      if (!layer.config.dataId || !datasetIdSet.has(layer.config.dataId)) {
        return layer;
      }
      const settings = layer.visConfigSettings;
      if (!settings) {
        return layer;
      }
      const allowedKeys = (Object.keys(patch) as Array<keyof LayerVisConfig>).filter(
        key => Object.prototype.hasOwnProperty.call(settings, key) && patch[key] !== undefined
      );
      if (!allowedKeys.length) {
        return layer;
      }
      const partial = allowedKeys.reduce<Partial<LayerVisConfig>>((acc, key) => {
        acc[key] = patch[key];
        return acc;
      }, {});
      return layer.updateLayerVisConfig(partial);
    })
  };
}

type MinVisStateForLayerData = {
  datasets: VisState['datasets'];
  animationConfig: VisState['animationConfig'];
};

/**
 * Calculate layer data based on layer type, col Config,
 * return updated layer if colorDomain, dataMap has changed.
 * Also, returns updated layer in case the input layer was in invalid state.
 * Adds an error message to the layer in case of an exception.
 */
export function calculateLayerData<S extends MinVisStateForLayerData>(
  layer: Layer,
  state: S,
  oldLayerData?: any
): {
  layerData: any;
  layer: Layer;
} {
  let layerData;
  try {
    // Make sure the layer updates data after an error
    if (!layer.isValid) {
      layer._oldDataUpdateTriggers = undefined;
    }

    if (!layer.type || !layer.hasAllColumns() || !layer.config.dataId) {
      return {layer, layerData: {}};
    }

    layerData = layer.formatLayerData(state.datasets, oldLayerData, state.animationConfig);

    // At this point the data for the layer is updated without errors
    if (!layer.isValid) {
      // Switch to visible after an error
      layer = layer.updateLayerConfig({
        isVisible: true
      });
    }
    layer.isValid = true;
    layer.errorMessage = null;
  } catch (err) {
    Console.error(err);
    layer = layer.updateLayerConfig({
      isVisible: false
    });
    layer.isValid = false;

    layer.errorMessage =
      err instanceof Error && err.message ? err.message.substring(0, 100) : 'Unknown error';

    layerData = {};
  }

  return {
    layer,
    layerData
  };
}

/**
 * Calculate props passed to LayerHoverInfo
 */
export function getLayerHoverProp({
  animationConfig,
  interactionConfig,
  hoverInfo,
  layers,
  layersToRender,
  datasets,
  comparisonLayer
}: {
  interactionConfig: VisState['interactionConfig'];
  animationConfig: VisState['animationConfig'];
  hoverInfo: VisState['hoverInfo'];
  layers: VisState['layers'];
  layersToRender: LayersToRender;
  datasets: VisState['datasets'];
  comparisonLayer?: Pick<LayerHoverProp, 'layer' | 'fieldsToShow'> | null;
}): LayerHoverProp | null {
  if (interactionConfig.tooltip.enabled && hoverInfo && hoverInfo.picked) {
    // if anything hovered
    const {object, layer: overlay} = hoverInfo;

    // deckgl layer to kepler-gl layer
    const layer = getPickedLayer(layers, hoverInfo);

    // NOTE: for binary format GeojsonLayer, deck will return object=null but hoverInfo.index >= 0
    if (
      (object || hoverInfo.index >= 0) &&
      layer &&
      layer.getHoverData &&
      layersToRender[layer.id]
    ) {
      // if layer is visible and have hovered data
      const {
        config: {dataId, tooltipFields}
      } = layer;
      if (!dataId) {
        return null;
      }
      const {dataContainer, fields} = datasets[dataId];
      const datasetFields = interactionConfig.tooltip.config.fieldsToShow[dataId] ?? [];
      const fieldsToShow = tooltipFields
        ? tooltipFields.map(
            name => datasetFields.find(field => field.name === name) ?? {name, format: null}
          )
        : datasetFields;
      let hoverFields = fields;
      if (layer.isAggregated) {
        const requestedFields = new Set(fieldsToShow.map(field => field.name));
        // Compute the pinned cell's comparison fields, but keep its visible rows unchanged.
        if (
          comparisonLayer?.layer.isAggregated &&
          comparisonLayer.layer !== layer &&
          comparisonLayer.fieldsToShow !== fieldsToShow &&
          comparisonLayer.layer.config.dataId === dataId &&
          comparisonLayer.layer.config.visConfig.colorAggregation ===
            layer.config.visConfig.colorAggregation
        ) {
          comparisonLayer.fieldsToShow?.forEach(field => requestedFields.add(field.name));
        }
        hoverFields = fields.filter(field => requestedFields.has(field.name));
      }
      const data: DataRow | null = layer.getHoverData(
        object || hoverInfo.index,
        dataContainer,
        hoverFields,
        animationConfig,
        hoverInfo
      );
      if (!data) {
        return null;
      }

      const selectionFeature = layer.getSelectionFeature?.(object, overlay);
      return {
        ...(selectionFeature ? {selectionFeature} : {}),
        data,
        fields,
        fieldsToShow,
        layer,
        currentTime: animationConfig.currentTime,
        timezone: interactionConfig.tooltip.config.timezone
      };
    }
  }

  return null;
}

// Deck raises its opacity prop to 1 / 2.2 before blending. Match the linear
// alpha multiplier applied to individual feature colors.
const DECK_LEGEND_OPACITY_FACTOR = LEGEND_FADE_FACTOR ** 2.2;
const ZOOM_OPACITY_PROP_KEYS = ['opacity', 'lineOpacity', 'strokeOpacity'];

/** Stroke and outline props replace the parent opacity, so they need the same factor. */
function scaleZoomOpacitySubLayerProps(
  subLayerProps: Record<string, any> | undefined,
  factor: number
): Record<string, any> | undefined {
  if (!subLayerProps) {
    return undefined;
  }
  let changed = false;
  const next: Record<string, any> = {};
  for (const id of Object.keys(subLayerProps)) {
    const sublayer = subLayerProps[id];
    if (!sublayer || typeof sublayer !== 'object') {
      next[id] = sublayer;
      continue;
    }
    const scaled = {...sublayer};
    let sublayerChanged = false;
    for (const key of ZOOM_OPACITY_PROP_KEYS) {
      if (typeof sublayer[key] === 'number') {
        scaled[key] = sublayer[key] * factor;
        sublayerChanged = true;
      }
    }
    next[id] = sublayerChanged ? scaled : sublayer;
    if (sublayerChanged) {
      changed = true;
    }
  }
  return changed ? next : undefined;
}

function applyZoomOpacityToDeckLayer(deckLayer: any, factor: number): any {
  if (Array.isArray(deckLayer)) {
    return deckLayer.map(layer => applyZoomOpacityToDeckLayer(layer, factor));
  }
  if (!deckLayer || factor === 1 || typeof deckLayer.clone !== 'function') {
    return deckLayer;
  }
  const baseOpacity = deckLayer.props?.opacity;
  const opacity = (typeof baseOpacity === 'number' ? baseOpacity : 1) * factor;
  const subLayerProps = scaleZoomOpacitySubLayerProps(deckLayer.props?._subLayerProps, factor);
  return deckLayer.clone({
    opacity,
    // Fully faded layers are not pickable.
    visible: deckLayer.props?.visible !== false && factor > 0,
    ...(factor === 0 ? {pickable: false} : {}),
    ...(subLayerProps ? {_subLayerProps: subLayerProps} : {})
  });
}

/** Apply frame values only while rendering, then restore the authored config. */
function renderLayerWithAnimation(
  layer: Layer,
  renderOptions: Parameters<Layer['renderLayer']>[0],
  animationTimeMs?: number | null,
  legendHighlight?: LegendRangeHighlight
) {
  const {data, mapState, interactionConfig} = renderOptions;
  const selected = legendHighlight?.layerId === layer.id;
  const animatedConfig = getLayerAnimatedConfig(layer, animationTimeMs);
  if (animatedConfig.isVisible === false) return [];
  const authoredConfig = layer.config;
  const renderConfig = Object.keys(animatedConfig).length
    ? {
        ...authoredConfig,
        ...animatedConfig,
        visConfig: {...authoredConfig.visConfig, ...animatedConfig.visConfig}
      }
    : authoredConfig;
  let frameData = data;
  if (isPlainObject(data) && (animatedConfig.color || animatedConfig.visConfig)) {
    // Fixed visual values are cached by formatLayerData. Refresh their accessors
    // against this frame, retaining field scales, geometry and feature styling.
    const accessors: Record<string, unknown> = {};
    for (const channel of Object.values(layer.visualChannels ?? {}) as VisualChannel[]) {
      const {accessor, field, getAttributeValue, defaultValue} = channel;
      if (!accessor || renderConfig[field]) {
        continue;
      }
      accessors[accessor] =
        typeof getAttributeValue === 'function'
          ? getAttributeValue(renderConfig)
          : typeof defaultValue === 'function'
          ? defaultValue(renderConfig)
          : defaultValue;
    }
    if (Object.keys(accessors).length) frameData = {...data, ...accessors};
  }
  let rendered;
  try {
    // Keep the real instance for private fields and caches. Deferred accessors
    // capture config/values during render, before authored settings are restored.
    if (renderConfig !== authoredConfig) layer.config = renderConfig;
    const opts = {...renderOptions, data: frameData};
    rendered =
      selected && layer.supportsLegendHighlight
        ? layer.renderLayerWithLegend({...opts, legendHighlight})
        : layer.renderLayer(opts);
  } finally {
    if (renderConfig !== authoredConfig) layer.config = authoredConfig;
  }
  const fade = legendHighlight && !selected && interactionConfig.legend?.config?.fadeOtherLayers;
  const factor =
    (fade ? DECK_LEGEND_OPACITY_FACTOR : 1) *
    getLayerZoomOpacityFactor(layer.id, mapState?.zoom, interactionConfig) *
    getLayerAnimationOpacityFactor(layer, animationTimeMs);
  return applyZoomOpacityToDeckLayer(rendered, factor);
}

export function renderDeckGlLayer(props: any, layerCallbacks: {[key: string]: any}) {
  const {
    datasets,
    layer,
    layerIndex,
    data,
    hoverInfo,
    clicked,
    mapState,
    mapIndex,
    interactionConfig,
    animationConfig,
    animationTimeMs,
    filters,
    mapLayers,
    experimentalContext
  } = props;
  const legendHighlight =
    props.legendHighlight && getApplicationConfig().enableLegendHighlight
      ? props.legendHighlight
      : undefined;
  const dataset = datasets[layer.config.dataId];
  const {gpuFilter} = dataset || {};
  const objectHovered = clicked || hoverInfo;
  // in split mode a layer missing from mapLayers is hidden, so coerce to a boolean
  // instead of leaking undefined into deck.gl's visible prop
  const visible = !mapLayers || Boolean(mapLayers[layer.id]);
  try {
    const rendered = renderLayerWithAnimation(
      layer,
      {
        data,
        gpuFilter,
        idx: layerIndex,
        interactionConfig,
        layerCallbacks,
        mapState,
        mapIndex,
        animationConfig,
        filters,
        objectHovered,
        visible,
        dataset,
        experimentalContext
      },
      animationTimeMs,
      legendHighlight
    );
    return experimentalContext?.projectOnTiles && layer.config.visConfig.projectOnTiles
      ? projectDeckLayersOnTiles(rendered, mapState?.zoom)
      : rendered;
  } catch (error) {
    // A synchronous renderer failure must not escape into React and unmount
    // the map. Keep the imported data and let the other layers render.
    Console.error(error);
    layerCallbacks.onLayerError?.(error instanceof Error ? error : new Error(String(error)));
    return [];
  }
}

/**
 * Whether this map draws both a surface (3D tiles or raster tiles with elevation) and a layer that
 * asks to follow it. Without a surface deck.gl hides draped layers, so they must render flat instead.
 */
function shouldProjectOnTiles(
  layers: Layer[],
  layerData: any[],
  layersForDeck: LayersToRender,
  layerOrder: LayerOrder,
  mapLayers: SplitMapLayers | null | undefined,
  mapState: any,
  animationTimeMs?: number | null
): boolean {
  if (!getApplicationConfig().enableTileProjection || mapState?.globe?.enabled) {
    return false;
  }
  const hiddenByGroup = getLayersHiddenByGroup(layerOrder, animationTimeMs);
  const isDrawn = (layer: Layer) =>
    layersForDeck[layer.id] &&
    !hiddenByGroup.has(layer.id) &&
    isLayerVisible(layer, mapLayers, animationTimeMs);
  return (
    layers.some(layer => layer.config.visConfig.projectOnTiles && isDrawn(layer)) &&
    layers.some(
      (layer, index) =>
        isDrawn(layer) &&
        (layer instanceof Tile3DLayer
          ? !layer.tilesetLoadError
          : layer instanceof RasterTileLayer && layer.hasTerrainSurface(layerData[index], mapState))
    )
  );
}

export function isLayerRenderable(layer: Layer, layerData, animationTimeMs?: number | null) {
  if (layer.id === GEOCODER_LAYER_ID) return false;
  const config = layer.config;
  if (config.isVisible || !getAnimatedVisibility(config, animationTimeMs)) {
    return layer.shouldRenderLayer(layerData);
  }
  // Tile and bitmap layers also check visibility in their data readiness predicate.
  // Evaluate it with the same transient config the renderer will see on a show frame.
  try {
    layer.config = {...config, isVisible: true};
    return layer.shouldRenderLayer(layerData);
  } finally {
    layer.config = config;
  }
}

export function isLayerVisible(layer, mapLayers, animationTimeMs?: number | null) {
  return (
    getAnimatedVisibility(layer.config, animationTimeMs) &&
    // if layer.id is not in mapLayers, don't render it
    (!mapLayers || (mapLayers && mapLayers[layer.id]))
  );
}

// Prepare a dict of layers rendered by the deck.gl
// Note, isVisible: false layer is passed to deck.gl here
// A layer disabled by an error is not: deck.gl would keep its state and, after a reset,
// skip a url that it has already tried to load.
// return {[id]: true \ false}
export function prepareLayersForDeck(
  layers: Layer[],
  layerData: VisState['layerData'],
  animationTimeMs?: number | null
): LayersToRender {
  return Object.fromEntries(
    layers.map((layer, idx) => [
      layer.id,
      layer.overlayType === OVERLAY_TYPE_CONST.deckgl &&
        (layer.isValid !== false || layer.config.isVisible) &&
        isLayerRenderable(layer, layerData[idx], animationTimeMs)
    ])
  );
}

// Prepare a dict of rendered layers rendered in the map
// This includes only the visibile layers for single map view and split map view
// return {[id]: true \ false}
export function prepareLayersToRender(
  layers: Layer[],
  layerData: VisState['layerData'],
  mapLayers?: SplitMapLayers | undefined | null,
  animationTimeMs?: number | null,
  layerOrder?: LayerOrder
): LayersToRender {
  const hiddenByGroup = getLayersHiddenByGroup(layerOrder, animationTimeMs);
  return Object.fromEntries(
    layers.map((layer, idx) => [
      layer.id,
      !hiddenByGroup.has(layer.id) &&
        isLayerVisible(layer, mapLayers, animationTimeMs) &&
        isLayerRenderable(layer, layerData[idx], animationTimeMs)
    ])
  );
}

type CustomDeckLayer = DeckLayer<DeckLayerProps>;

export function getCustomDeckLayers(deckGlProps?: any): [CustomDeckLayer[], CustomDeckLayer[]] {
  const bottomDeckLayers = Array.isArray(deckGlProps?.layers)
    ? deckGlProps?.layers
    : isFunction(deckGlProps?.layers)
    ? deckGlProps?.layers()
    : [];
  const topDeckLayers = Array.isArray(deckGlProps?.topLayers)
    ? deckGlProps?.topLayers
    : isFunction(deckGlProps?.topLayers)
    ? deckGlProps?.topLayers()
    : [];

  return [bottomDeckLayers, topDeckLayers];
}

export type ComputeDeckLayersProps = {
  legendHighlight?: LegendRangeHighlight;
  mapIndex?: number;
  mapboxApiAccessToken?: string;
  mapboxApiUrl?: string;
  primaryMap?: boolean;
  isAnnotationMode?: boolean;
  layersForDeck?: {[key: string]: boolean};
  editorInfo?: {
    editor: Editor;
    editorMenuActive: boolean;
    onSetFeatures: (features: Feature[]) => any;
    pickWorldPosition?: (xy: [number, number]) => number[] | null;
    setSelectedFeature: (
      feature: Feature | null,
      selectionContext?: FeatureSelectionContext
    ) => any;
    onApplyPolygonFilterAll?: (feature: Feature) => any;
    featureCollection: {
      type: string;
      features: Feature[];
    };
    selectedFeatureIndexes: number[];
    viewport: Viewport;
  };
};

export function bindLayerCallbacks(
  layerCallbacks: LayerCallbacks = {},
  idx: number
): BindedLayerCallbacks {
  return Object.keys(layerCallbacks).reduce(
    (accu, key) => ({
      ...accu,
      [key]: val => layerCallbacks[key](idx, val)
    }),
    {} as Record<string, (val: unknown) => void>
  );
}

function computeDeckLayersFromLayerOrder(
  layerOrder: LayerOrder,
  layers: Layer[],
  layerData: any[],
  currentLayersForDeck: {[key: string]: boolean},
  renderProps: {
    datasets: any;
    hoverInfo: any;
    clicked: any;
    mapState: any;
    mapIndex?: number;
    interactionConfig: any;
    animationConfig: any;
    animationTimeMs?: number | null;
    filters?: VisState['filters'];
    mapLayers: any;
    hasShadowEffect: boolean;
    isAnnotationMode?: boolean;
    pick3DSurfaces: boolean;
    projectOnTiles: boolean;
    legendHighlight?: LegendRangeHighlight;
  },
  layerCallbacks?: any
): any[] {
  const {
    datasets,
    hoverInfo,
    clicked,
    mapState,
    mapIndex,
    interactionConfig,
    animationConfig,
    animationTimeMs,
    filters,
    mapLayers,
    hasShadowEffect,
    isAnnotationMode,
    pick3DSurfaces,
    projectOnTiles
  } = renderProps;
  return layerOrder
    .slice()
    .reverse()
    .reduce((overlays, element) => {
      if (isPlainObject(element)) {
        const layerGroup = element as LayerOrderGroup;
        if (!getAnimatedVisibility(layerGroup, animationTimeMs)) {
          return overlays;
        }
        return overlays.concat(
          computeDeckLayersFromLayerOrder(
            layerGroup.layerOrder,
            layers,
            layerData,
            currentLayersForDeck,
            renderProps,
            layerCallbacks
          )
        );
      }
      const layerId = element as string;
      if (!currentLayersForDeck[layerId]) {
        return overlays;
      }
      const layerIndex = layers.findIndex(({id}) => id === layerId);
      if (layerIndex === -1) {
        return overlays;
      }
      const bindedLayerCallbacks = layerCallbacks
        ? bindLayerCallbacks(layerCallbacks, layerIndex)
        : {};
      const layer = layers[layerIndex];
      const data = layerData[layerIndex];
      const layerOverlay = renderDeckGlLayer(
        {
          datasets,
          layer,
          layerIndex,
          data,
          hoverInfo,
          clicked,
          mapState,
          mapIndex,
          interactionConfig,
          animationConfig,
          animationTimeMs,
          filters,
          mapLayers,
          legendHighlight: renderProps.legendHighlight,
          experimentalContext: {
            hasShadowEffect,
            isAnnotationMode,
            pick3DSurfaces,
            projectOnTiles
          }
        },
        bindedLayerCallbacks
      );
      return overlays.concat(layerOverlay || []);
    }, [] as any[]);
}

// eslint-disable-next-line complexity
export function computeDeckLayers(
  {visState, mapState, mapStyle, animationTimeMs}: any,
  options?: ComputeDeckLayersProps,
  layerCallbacks?: LayerCallbacks,
  deckGlProps?: any
): DeckLayer<DeckLayerProps>[] {
  const {
    datasets,
    effects,
    layers,
    layerOrder,
    layerData,
    hoverInfo,
    clicked,
    interactionConfig,
    animationConfig,
    filters,
    splitMaps
  } = visState;

  const {
    mapIndex,
    mapboxApiAccessToken,
    mapboxApiUrl,
    primaryMap,
    layersForDeck,
    editorInfo,
    isAnnotationMode
  } = options || {};
  const pick3DSurfaces = Boolean(editorInfo?.pickWorldPosition);

  let dataLayers: any[] = [];

  const hasShadowEffect = effects.some(effect => {
    return effect.type === LIGHT_AND_SHADOW_EFFECT.type;
  });

  if (layerData && layerData.length) {
    const mapLayers = getMapLayersFromSplitMaps(splitMaps, mapIndex || 0);

    const currentLayersForDeck =
      layersForDeck || prepareLayersForDeck(layers, layerData, animationTimeMs);
    const projectOnTiles = shouldProjectOnTiles(
      layers,
      layerData,
      currentLayersForDeck,
      layerOrder,
      mapLayers,
      mapState,
      animationTimeMs
    );

    dataLayers = layerOrder
      .slice()
      .reverse()
      .reduce((overlays, element) => {
        if (isPlainObject(element)) {
          const layerGroup = element as LayerOrderGroup;
          if (!getAnimatedVisibility(layerGroup, animationTimeMs)) {
            return overlays;
          }
          return overlays.concat(
            computeDeckLayersFromLayerOrder(
              layerGroup.layerOrder,
              layers,
              layerData,
              currentLayersForDeck,
              {
                datasets,
                hoverInfo,
                clicked,
                mapState,
                mapIndex,
                interactionConfig,
                animationConfig,
                animationTimeMs,
                filters,
                mapLayers,
                hasShadowEffect,
                isAnnotationMode,
                pick3DSurfaces,
                projectOnTiles,
                legendHighlight: options?.legendHighlight
              },
              layerCallbacks
            )
          );
        }
        const layerId = element as string;
        if (!currentLayersForDeck[layerId]) {
          return overlays;
        }
        const layerIndex = layers.findIndex(({id}) => id === layerId);
        if (layerIndex === -1) {
          return overlays;
        }
        const bindedLayerCallbacks = layerCallbacks
          ? bindLayerCallbacks(layerCallbacks, layerIndex)
          : {};
        const layer = layers[layerIndex];
        const data = layerData[layerIndex];
        const layerOverlay = renderDeckGlLayer(
          {
            datasets,
            layer,
            layerIndex,
            data,
            hoverInfo,
            clicked,
            mapState,
            mapIndex,
            interactionConfig,
            animationConfig,
            animationTimeMs,
            filters,
            mapLayers,
            legendHighlight: options?.legendHighlight,
            experimentalContext: {
              hasShadowEffect,
              isAnnotationMode,
              pick3DSurfaces,
              projectOnTiles
            }
          },
          bindedLayerCallbacks
        );
        return overlays.concat(layerOverlay || []);
      }, []);

    if (projectOnTiles) {
      dataLayers = drawProjectedLayersLast(dataLayers);
    }
  }

  if (!primaryMap) {
    return dataLayers;
  }

  if (
    mapStyle?.visibleLayerGroups['3d building'] &&
    primaryMap &&
    mapboxApiAccessToken &&
    mapboxApiUrl
  ) {
    dataLayers.push(
      new ThreeDBuildingLayer({
        id: '_keplergl_3d-building',
        mapboxApiAccessToken,
        mapboxApiUrl,
        threeDBuildingColor: mapStyle.threeDBuildingColor,
        pickable: Boolean(isAnnotationMode) || pick3DSurfaces,
        updateTriggers: {
          getFillColor: mapStyle.threeDBuildingColor
        }
      })
    );
  }

  const [customBottomDeckLayers, customTopDeckLayers] = getCustomDeckLayers(deckGlProps);

  const editorLayer: any[] = [];
  if (editorInfo) {
    editorLayer.push(
      getEditorLayer({
        ...editorInfo,
        mapState
      })
    );
  }

  return [...customBottomDeckLayers, ...dataLayers, ...customTopDeckLayers, ...editorLayer];
}

export function getLayerOrderFromLayers<T extends {id: string}>(layers: T[]): string[] {
  return layers.map(({id}) => id);
}

// --- Layer Group Utilities ---

export function getNewLayerGroup(props?: Partial<LayerOrderGroup>): LayerOrderGroup {
  return {
    id: props?.id ?? generateHashId(6),
    label: props?.label ?? 'New group',
    isVisible: props?.isVisible ?? true,
    layerOrder: props?.layerOrder ?? [],
    isIncludedInLegend: props?.isIncludedInLegend ?? true
  };
}

export function addLayerOrGroupToLayerOrder(
  layerOrder: LayerOrder,
  element: LayerOrderEntry,
  atIndex?: number
): LayerOrder {
  const idx = atIndex ?? 0;
  const result = [...layerOrder];
  result.splice(idx, 0, element);
  return result;
}

export function removeElementFromLayerOrder(
  layerOrder: LayerOrder,
  element: LayerOrderEntry
): LayerOrder {
  if (!layerOrder) return [];
  const elementId = typeof element === 'string' ? element : element.id;
  let newLayerOrder = layerOrder.filter(entry => {
    if (isPlainObject(entry)) {
      return (entry as LayerOrderGroup).id !== elementId;
    }
    return entry !== elementId;
  });

  newLayerOrder = newLayerOrder.map(entry => {
    if (isPlainObject(entry)) {
      const group = entry as LayerOrderGroup;
      return {
        ...group,
        layerOrder: removeElementFromLayerOrder(group.layerOrder, elementId)
      };
    }
    return entry;
  });

  return newLayerOrder;
}

export function getLayerGroupFromLayerOrder(
  layerOrder: LayerOrder,
  layerGroupId: string
): LayerOrderGroup | undefined {
  let group: LayerOrderGroup | undefined;
  for (let i = 0; i < layerOrder.length && !group; i++) {
    const entry = layerOrder[i];
    if (isPlainObject(entry)) {
      const grp = entry as LayerOrderGroup;
      group =
        grp.id === layerGroupId ? grp : getLayerGroupFromLayerOrder(grp.layerOrder, layerGroupId);
    }
  }
  return group;
}

/**
 * Groups that contain `entryId`, nearest parent first.
 * `entryId` may be a layer id or a nested group id.
 */
export function getAncestorLayerGroups(layerOrder: LayerOrder, entryId: string): LayerOrderGroup[] {
  const ancestors: LayerOrderGroup[] = [];

  const visit = (entries: LayerOrder): boolean => {
    for (const entry of entries) {
      if (typeof entry === 'string') {
        if (entry === entryId) {
          return true;
        }
        continue;
      }
      if (!isPlainObject(entry)) {
        continue;
      }
      const group = entry as LayerOrderGroup;
      if (group.id === entryId) {
        return true;
      }
      if (visit(group.layerOrder)) {
        ancestors.push(group);
        return true;
      }
    }
    return false;
  };

  visit(layerOrder);
  return ancestors;
}

/**
 * Whether a layer should be drawn in the map legend.
 * A layer stays on the map when this is false. Missing flags count as included.
 * An ancestor group with `isIncludedInLegend: false` hides the layer as well.
 */
export function isLayerShownInLegend(
  layer: {id: string; config: {isIncludedInLegend?: boolean}},
  layerOrder?: LayerOrder
): boolean {
  if (layer.config.isIncludedInLegend === false) {
    return false;
  }
  if (!layerOrder?.length) {
    return true;
  }
  return getAncestorLayerGroups(layerOrder, layer.id).every(
    group => group.isIncludedInLegend !== false
  );
}

/**
 * Find the parent group that contains a given layer ID.
 * Returns undefined if the layer is at the root level.
 */
export function findParentGroupForLayer(
  layerOrder: LayerOrder,
  layerId: string
): LayerOrderGroup | undefined {
  for (const entry of layerOrder) {
    if (isPlainObject(entry)) {
      const group = entry as LayerOrderGroup;
      if (group.layerOrder.some(e => typeof e === 'string' && e === layerId)) {
        return group;
      }
      const nested = findParentGroupForLayer(group.layerOrder, layerId);
      if (nested) return nested;
    }
  }
  return undefined;
}

export function getIndexFromLayerEntryId(layerOrder: LayerOrder, layerEntryId: string): number {
  return layerOrder.findIndex(entry =>
    isPlainObject(entry) ? (entry as LayerOrderGroup).id === layerEntryId : entry === layerEntryId
  );
}

export function isLayerPresentInLayerOrder(layerOrder: LayerOrder, layerId: string): boolean {
  let found = false;
  for (let i = 0; i < layerOrder.length && !found; i++) {
    const entry = layerOrder[i];
    if (isPlainObject(entry)) {
      found = isLayerPresentInLayerOrder((entry as LayerOrderGroup).layerOrder, layerId);
    } else {
      found = layerId === entry;
    }
  }
  return found;
}

export function replaceLayerEntryInLayerOrder(
  layerOrder: LayerOrder,
  oldEntry: LayerOrderEntry,
  newEntry: LayerOrderEntry
): LayerOrder {
  const oldEntryId = typeof oldEntry === 'string' ? oldEntry : oldEntry.id;
  return layerOrder.map(entry => {
    if (typeof entry === 'string') {
      return entry === oldEntryId ? newEntry : entry;
    } else if (isPlainObject(entry)) {
      const grp = entry as LayerOrderGroup;
      if (grp.id === oldEntryId) {
        return newEntry;
      }
      return {
        ...grp,
        layerOrder: replaceLayerEntryInLayerOrder(grp.layerOrder, oldEntry, newEntry)
      };
    }
    return entry;
  });
}

export function updateLayerGroupInLayerOrder(
  layerOrder: LayerOrder,
  newLayerGroup: LayerOrderGroup
): LayerOrder {
  return layerOrder.map(entry => {
    if (isPlainObject(entry)) {
      const grp = entry as LayerOrderGroup;
      if (grp.id === newLayerGroup.id) {
        return newLayerGroup;
      }
      return {
        ...grp,
        layerOrder: updateLayerGroupInLayerOrder(grp.layerOrder, newLayerGroup)
      };
    }
    return entry;
  });
}

export function getLayersHiddenByGroup(
  order: LayerOrder = [],
  animationTimeMs?: number | null,
  hidden = new Set<string>()
) {
  for (const group of order) {
    if (group && typeof group === 'object') {
      if (getAnimatedVisibility(group, animationTimeMs)) {
        getLayersHiddenByGroup(group.layerOrder, animationTimeMs, hidden);
      } else {
        getFlatLayerOrder(group.layerOrder).forEach(id => hidden.add(id));
      }
    }
  }
  return hidden;
}

export function getFlatLayerOrder(layerOrder: LayerOrder): FlatLayerOrder {
  return layerOrder.reduce((acc, orderEntry) => {
    if (isPlainObject(orderEntry)) {
      return [...acc, ...getFlatLayerOrder((orderEntry as LayerOrderGroup).layerOrder)];
    }
    return [...acc, orderEntry as string];
  }, [] as FlatLayerOrder);
}

export function buildLayerOrderHierarchy(
  layerOrder: LayerOrder,
  layers?: Layer[] | readonly Layer[]
): LayerOrderHierarchy {
  const validLayers = layers?.filter(Boolean);
  return layerOrder.reduce((acc, element) => {
    if (isPlainObject(element)) {
      return [...acc, ['layerGroup', element as LayerOrderGroup] as const];
    }
    const layer = validLayers?.find(l => l.id === element);
    if (!layer || layer.config.hidden) {
      return acc;
    }
    return [...acc, ['layer', layer] as const];
  }, [] as LayerOrderHierarchy);
}

export function removeGhostLayerFromLayerOrder(
  layerOrder: LayerOrder,
  layers: {id: string}[]
): LayerOrder {
  return layerOrder.reduce((acc, entry) => {
    if (typeof entry === 'string') {
      if (layers.find(l => l.id === entry)) {
        acc.push(entry);
      }
    } else {
      const grp = entry as LayerOrderGroup;
      if (grp.layerOrder) {
        acc.push({
          ...grp,
          layerOrder: removeGhostLayerFromLayerOrder(grp.layerOrder, layers)
        });
      }
    }
    return acc;
  }, [] as LayerOrder);
}

export function reorderLayerOrder(
  layerOrder: VisState['layerOrder'],
  originLayerId: string,
  destinationLayerId: string
): VisState['layerOrder'] {
  const activeIndex = getIndexFromLayerEntryId(layerOrder, originLayerId);
  const overIndex = getIndexFromLayerEntryId(layerOrder, destinationLayerId);

  if (activeIndex === -1 || overIndex === -1) {
    return layerOrder;
  }
  return arrayMove(layerOrder, activeIndex, overIndex);
}

export function addLayerToLayerOrder(
  layerOrder: VisState['layerOrder'],
  layerId: string
): LayerOrder {
  return [layerId, ...layerOrder];
}

export function getLayerHoverPropValue(
  data: DataRow | AggregationLayerHoverData | any[] | null | undefined,
  fieldIndex: number
) {
  if (!data) return undefined;
  if (data instanceof DataRow) return data.valueAt(fieldIndex);
  return data[fieldIndex];
}

/** Checks if any visible Deck layers are in the process of loading. */
export function areAnyDeckLayersLoading(layers: DeckLayer[]): boolean {
  return layers.some(
    // Hidden layers stay in Deck. One that was disabled because its data failed to load
    // never becomes loaded, so waiting for it would never end.
    // layer.isLoaded changes frequently in Deck (even on hover) so we check additional properties
    layer => layer.props?.visible !== false && layer.internalState && !layer.isLoaded
  );
}
