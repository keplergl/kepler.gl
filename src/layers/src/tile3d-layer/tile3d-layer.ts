// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import {Tile3DLayer as DeckTile3DLayer} from '@deck.gl/geo-layers';
import {COORDINATE_SYSTEM, LightingEffect as DeckLightingEffect} from '@deck.gl/core';
import type {Layer as DeckLayer, LayersList} from '@deck.gl/core';
import {Tiles3DLoader, CesiumIonLoader} from '@loaders.gl/3d-tiles';
import {I3SLoader} from '@loaders.gl/i3s';
import {Tileset3D, Tile3D} from '@loaders.gl/tiles';
import {parsePBRMaterial} from '@luma.gl/gltf';

import Layer from '../base-layer';
import Tile3DLayerIcon from './tile3d-layer-icon';
import {FindDefaultLayerPropsReturnValue} from '../layer-utils';
import {
  LAYER_VIS_CONFIGS,
  LAYER_TYPES,
  DatasetType,
  TILE3D_PROVIDERS,
  Tile3DDatasetMetadata
} from '@kepler.gl/constants';
import {KeplerTable as KeplerDataset, Datasets as KeplerDatasets} from '@kepler.gl/table';
import {VisConfigNumber, BindedLayerCallbacks, Feature} from '@kepler.gl/types';
import {getTileSurfaceBounds, noPolygonOffset, withoutStaleDrape} from '../tile-projection';
import {extractPointCloudInsideFeature, Tile3DExtractResult} from './tile3d-extract';

/**
 * @loaders.gl/i3s defines its own COORDINATE_SYSTEM enum with legacy numeric
 * values (e.g. METER_OFFSETS = 2) that newer deck.gl versions no longer accept
 * (deck.gl now uses string constants like "meter-offsets"). This map converts
 * those legacy numeric values to the string constants deck.gl expects.
 */
const LEGACY_COORDINATE_SYSTEM_MAP: Record<number, string> = {
  [-1]: COORDINATE_SYSTEM.DEFAULT,
  [0]: COORDINATE_SYSTEM.CARTESIAN,
  [1]: COORDINATE_SYSTEM.LNGLAT,
  [2]: COORDINATE_SYSTEM.METER_OFFSETS,
  [3]: COORDINATE_SYSTEM.LNGLAT_OFFSETS
};

// Lazily created patched sublayer classes (see getSubLayerClass below).
let _PatchedMeshLayer: any = null;
let _PatchedScenegraphLayer: any = null;

/**
 * Returns true when the deck.gl instance has an active LightingEffect with
 * shadow rendering enabled (i.e. the kepler Light & Shadow effect is on).
 * Used by patched sub-layers to decide whether to override the material's
 * unlit flag: when no lighting effect is active, meshes stay unlit.
 */
function hasActiveLightingEffect(layer: any): boolean {
  const effects: any[] | undefined = layer.context?.deck?.props?.effects;
  if (!effects) return false;
  return effects.some(e => e instanceof DeckLightingEffect && (e as any).shadow);
}

/**
 * Same check but from the top-level KeplerTile3DLayer's own context.
 * Used in updateState to detect lighting on/off transitions.
 */
function _checkLightingActive(context: any): boolean {
  const effects: any[] | undefined = context?.deck?.props?.effects;
  if (!effects) return false;
  return effects.some(e => e instanceof DeckLightingEffect && (e as any).shadow);
}

/**
 * Custom DeckTile3DLayer that catches exceptions in _loadTileset and
 * _updateTileset (which calls selectTiles – an unhandled-promise path
 * where errors like "boundingVolume must contain …" escape).
 * See: https://github.com/visgl/deck.gl/issues/8755
 */
// @ts-expect-error Types have separate declarations of a private property '_loadTileset'.
class KeplerTile3DLayer extends DeckTile3DLayer {
  private _tilesetLoadId = 0;
  private _acceptedLoadId = 0;
  private _acceptedTileset: {destroy?: () => void} | null = null;

  shouldUpdateState(params: any): boolean {
    if (super.shouldUpdateState(params)) return true;
    const lightingActive = _checkLightingActive(this.context);
    return lightingActive !== ((this.state as any)?._lightingWasActive ?? false);
  }

  // deck.gl Tile3DLayer.updateState only sets `needsUpdate` on cached tile
  // sub-layers when `propsChanged` fires, but NOT when `extensionsChanged`
  // fires (e.g. the shadow module being added/removed). The LayerManager sets
  // `extensionsChanged` only on top-level layers, and it never reaches the
  // MeshLayer / ScenegraphLayer sub-layers inside the tile cache. Override
  // updateState to propagate the flag so every cached tile gets re-rendered
  // with the correct material (lit vs. unlit).
  //
  // Additionally, when the Light & Shadow effect is disabled (but kept in
  // the effects array to avoid cleanup/shader-module removal), no
  // extensionsChanged fires. Detect the lighting active→inactive transition
  // and force sublayer re-creation so models revert to their default (unlit)
  // materials.
  updateState(params: any): void {
    const {props, oldProps} = params;
    // deck.gl reloads a tileset only when the data URL changes. Cesium keeps
    // the same URL and puts the API key in loadOptions, so a new key has to
    // be requested explicitly.
    const credentialsChanged =
      Boolean(props?.data) &&
      props.data === oldProps?.data &&
      props.loadOptions !== oldProps?.loadOptions;

    super.updateState(params);

    if (credentialsChanged) {
      void this._loadTileset(props.data);
    }

    const lightingActive = _checkLightingActive(this.context);
    const prevLightingActive = (this.state as any)?._lightingWasActive ?? false;

    const lightingChanged = lightingActive !== prevLightingActive;
    if (lightingChanged) {
      this.setState({_lightingWasActive: lightingActive});
    }

    if (params.changeFlags.extensionsChanged || lightingChanged) {
      const {layerMap} = this.state as any;
      if (layerMap) {
        for (const key in layerMap) {
          layerMap[key].needsUpdate = true;
        }
      }
    }
  }

  /**
   * Tell the owner which tileset survived the load race. deck.gl calls
   * onTilesetLoad before this layer's guard can discard a stale load, so
   * anything that keeps the tileset (Extract data) must use this instead.
   */
  private _publishAcceptedTileset(): void {
    const onAccepted = (this.props as {onTilesetAccepted?: (tileset: any) => void})
      .onTilesetAccepted;
    onAccepted?.(this._acceptedLoadId === this._tilesetLoadId ? this._acceptedTileset : null);
  }

  // @ts-ignore override of private method called by deck.gl internals
  private async _loadTileset(tilesetUrl: string) {
    const loadId = ++this._tilesetLoadId;
    this.setState({_tilesetLoadFailed: false});
    // Nothing is accepted for this load yet; the previous tileset is destroyed below.
    this._publishAcceptedTileset();
    const notify = (this.props as {onTilesetError?: (kind: Tile3DLoadErrorKind | null) => void})
      .onTilesetError;
    // Defer so a retry does not dispatch while deck is still updating this layer.
    queueMicrotask(() => {
      if (loadId === this._tilesetLoadId) notify?.(null);
    });
    try {
      const previousTileset = (this.state as any)?.tileset3d;
      if (previousTileset) {
        previousTileset.destroy?.();
        if (this._acceptedTileset === previousTileset) {
          this._acceptedTileset = null;
          this._acceptedLoadId = 0;
        }
        this.setState({tileset3d: null, layerMap: {}});
      }
      // @ts-expect-error _loadTileset is private in DeckTile3DLayer
      await super._loadTileset(tilesetUrl);
      const installed = (this.state as any)?.tileset3d;
      if (loadId !== this._tilesetLoadId) {
        // A newer token retry started. Drop this tileset so the old key
        // cannot overwrite the in-flight or already-accepted request.
        if (installed && installed !== this._acceptedTileset) {
          installed.destroy?.();
        }
        this.setState({
          tileset3d: this._acceptedLoadId === this._tilesetLoadId ? this._acceptedTileset : null,
          layerMap: {}
        });
        this._publishAcceptedTileset();
        return;
      }
      this._acceptedLoadId = loadId;
      this._acceptedTileset = installed ?? null;
      this._publishAcceptedTileset();
    } catch (error: any) {
      if (loadId !== this._tilesetLoadId) {
        return;
      }
      const kind = tile3dLoadErrorKind(error);
      this.setState({_tilesetLoadFailed: true, tileset3d: null, layerMap: {}});
      queueMicrotask(() => {
        if (loadId === this._tilesetLoadId) notify?.(kind);
      });
      console.error('Tile3DLayer: tileset load error', error);
    }
  }

  /**
   * Override _updateTileset to catch errors from selectTiles(),
   * which deck.gl calls with .then() but no .catch().
   * Errors from tilesetInitializationPromise (e.g. invalid boundingVolume
   * in child tiles) surface here as unhandled promise rejections.
   */
  // @ts-ignore override of private method
  private _updateTileset(viewports: Record<string, any> | null): void {
    if (!viewports) return;
    const {tileset3d} = this.state as any;
    const {timeline} = this.context;
    const viewportsNumber = Object.keys(viewports).length;
    if (!timeline || !viewportsNumber || !tileset3d) return;

    // We want higher detail for video/image export.
    const isExporting = (this.context as any)?.deck?.props?._isExport;
    if (isExporting) {
      const baseSSE: number = tileset3d.options?.maximumScreenSpaceError ?? 8;
      tileset3d.memoryAdjustedScreenSpaceError = baseSSE / 2;
    }

    tileset3d
      .selectTiles(Object.values(viewports))
      .then((frameNumber: number) => {
        const tilesetChanged = (this.state as any).frameNumber !== frameNumber;
        if (tilesetChanged) {
          this.setState({frameNumber});
        }
      })
      .catch((error: any) => {
        console.error('Tile3DLayer: selectTiles error', error);
      });
  }

  // deck.gl's ScenegraphLayer and MeshLayer do not correctly handle
  // defaultShaderModule changes (extensionsChanged flag):
  //
  // ScenegraphLayer (Google/Cesium 3D tiles): models are created by
  // luma.gl's GLTF pipeline with shader modules baked in.
  // updateState only recreates models when the scenegraph *prop*
  // changes, completely ignoring extensionsChanged. When the shadow
  // module is added/removed, existing models keep their old shaders.
  //
  // MeshLayer (ArcGIS/I3S): getModel() creates the GPU model with PBR
  // shader defines (HAS_BASECOLORMAP etc.) but does not set the
  // corresponding texture bindings (pbr_baseColorSampler etc.).
  // updateState only calls updatePbrMaterialUniforms when pbrMaterial
  // *prop* changes, not when the model is recreated via
  // extensionsChanged. luma.gl skips rendering ("Binding … not found").
  //
  // Fix: override getSubLayerClass to return patched sublayer classes.
  // @ts-ignore protected override
  protected getSubLayerClass(id: string, DefaultClass: any): any {
    if (id === 'mesh') {
      if (!_PatchedMeshLayer) {
        _PatchedMeshLayer = class extends DefaultClass {
          getBounds() {
            return getTileSurfaceBounds(this.props) ?? super.getBounds();
          }

          setShaderModuleProps(moduleProps) {
            super.setShaderModuleProps(withoutStaleDrape(this.props.operation, moduleProps));
          }

          shouldUpdateState(params) {
            if (super.shouldUpdateState(params)) return true;
            return hasActiveLightingEffect(this) !== (this.state?._lightingWasActive ?? false);
          }

          updateState(params) {
            super.updateState(params);

            const lightingActive = hasActiveLightingEffect(this);
            const prevLighting = this.state?._lightingWasActive ?? false;
            if (lightingActive !== prevLighting) {
              this.setState({_lightingWasActive: lightingActive});
              // Re-parse the PBR material so that parseMaterial's
              // lit/unlit decision is re-evaluated with the new
              // lighting state. This updates shader inputs and
              // textures without rebuilding the entire GPU model.
              if (this.state?.model) {
                this.updatePbrMaterialUniforms(this.props.pbrMaterial);
              }
            }

            if (params.changeFlags.extensionsChanged && this.state?.model) {
              this.updatePbrMaterialUniforms(this.props.pbrMaterial);
            }
          }

          // deck.gl MeshLayer.parseMaterial forces `unlit = true` whenever
          // the material has a baseColorTexture. This incorrectly disables
          // all lighting for textured I3S (ArcGIS) tiles. When the Light &
          // Shadow effect is active, respect the material's own `unlit`
          // property instead; otherwise fall back to the default (unlit) behavior.
          parseMaterial(material, mesh) {
            if (
              !hasActiveLightingEffect(this) ||
              !material ||
              !mesh?.attributes ||
              !mesh.attributes.normals
            ) {
              return super.parseMaterial(material, mesh);
            }
            const unlit = Boolean(material.unlit);
            return parsePBRMaterial(
              this.context.device,
              {unlit, ...material},
              {NORMAL: mesh.attributes.normals, TEXCOORD_0: mesh.attributes.texCoords},
              {pbrDebug: false, lights: true, useTangents: false}
            );
          }
        };
        (_PatchedMeshLayer as any).layerName = DefaultClass.layerName || 'MeshLayer';
        (_PatchedMeshLayer as any).defaultProps = DefaultClass.defaultProps;
      }
      return _PatchedMeshLayer;
    }
    if (id === 'scenegraph') {
      if (!_PatchedScenegraphLayer) {
        _PatchedScenegraphLayer = class extends DefaultClass {
          getBounds() {
            return getTileSurfaceBounds(this.props) ?? super.getBounds();
          }

          setShaderModuleProps(moduleProps) {
            super.setShaderModuleProps(withoutStaleDrape(this.props.operation, moduleProps));
          }

          shouldUpdateState(params) {
            if (super.shouldUpdateState(params)) return true;
            return hasActiveLightingEffect(this) !== (this.state?._lightingWasActive ?? false);
          }

          _setUnlitOnModels(unlit: number) {
            const models = this.state?.models;
            if (!models) return;
            for (const model of models) {
              if (model.shaderInputs?.props?.pbrMaterial !== undefined) {
                model.shaderInputs.setProps({pbrMaterial: {unlit}});
              }
            }
          }

          updateState(params) {
            super.updateState(params);

            const lightingActive = hasActiveLightingEffect(this);
            const prevLighting = this.state?._lightingWasActive ?? false;
            if (lightingActive !== prevLighting) {
              this.setState({_lightingWasActive: lightingActive});
              // When lighting is turned off, reset models to their
              // default unlit state (1); when turned on, enable
              // lighting (0). Avoids rebuilding the scenegraph.
              this._setUnlitOnModels(lightingActive ? 0 : 1);
            }

            // extensionsChanged fires when the shadow shader module is
            // added/removed from defaultShaderModules. Models must be
            // rebuilt so the new module is compiled into their shaders.
            if (params.changeFlags.extensionsChanged && this.state?.scenegraph) {
              this._updateScenegraph();
            }
          }

          // Google Photorealistic 3D Tiles (and some other glTF sources)
          // mark materials with KHR_materials_unlit, which causes the PBR
          // shader to skip all lighting. When the Light & Shadow effect is
          // active, override model options to force unlit=0 so that the
          // effect can influence the scene. Without the effect, keep the
          // default unlit behavior.
          _getModelOptions() {
            const opts = super._getModelOptions();
            if (!hasActiveLightingEffect(this)) {
              return opts;
            }
            opts.modelOptions = {
              ...opts.modelOptions,
              uniforms: {...(opts.modelOptions?.uniforms || {}), unlit: 0}
            };
            return opts;
          }
        };
        (_PatchedScenegraphLayer as any).layerName = DefaultClass.layerName || 'ScenegraphLayer';
        (_PatchedScenegraphLayer as any).defaultProps = DefaultClass.defaultProps;
      }
      return _PatchedScenegraphLayer;
    }
    return super.getSubLayerClass(id, DefaultClass);
  }

  /**
   * Override renderLayers to normalize legacy numeric coordinateSystem values
   * on tile content before the base class creates sublayers.
   * @loaders.gl/i3s sets content.coordinateSystem to numeric enum values
   * (e.g. 2 for METER_OFFSETS), but deck.gl now expects string constants.
   */
  renderLayers(): DeckLayer | null | LayersList {
    const {tileset3d} = this.state as any;
    if (tileset3d) {
      for (const tile of tileset3d.tiles as Tile3D[]) {
        if (tile.content && typeof tile.content.coordinateSystem === 'number') {
          tile.content.coordinateSystem =
            LEGACY_COORDINATE_SYSTEM_MAP[tile.content.coordinateSystem] ??
            COORDINATE_SYSTEM.METER_OFFSETS;
        }
      }
    }
    return super.renderLayers();
  }

  /**
   * During video/image export, report the layer as not loaded until every
   * selected tile has a renderable sublayer.  Hubble.gl's DeckAdapter and
   * PlotContainer check layer.isLoaded before capturing a frame, so
   * returning false here makes them wait until the LOD transition is
   * complete — no frame is captured with missing tiles.
   */
  get isLoaded(): boolean {
    // A failed tileset request never creates tileset3d, so the base getter
    // stays false and the map spinner never stops.
    if ((this.state as any)?._tilesetLoadFailed) {
      return true;
    }

    const baseLoaded = super.isLoaded;
    if (!baseLoaded) {
      return false;
    }

    const isExporting = (this.context as any)?.deck?.props?._isExport;
    if (!isExporting) {
      return true;
    }

    const {tileset3d, layerMap} = this.state as any;
    if (!tileset3d) {
      return true;
    }

    for (const tile of tileset3d.tiles as Tile3D[]) {
      if (!tile.selected) {
        continue;
      }
      const cache = layerMap[tile.id];
      if (!cache?.layer) {
        return false;
      }
    }

    return true;
  }
}
(KeplerTile3DLayer as any).layerName = 'KeplerTile3DLayer';

export const TILE3D_LAYER_TYPE = LAYER_TYPES.tile3d;

export type Tile3DLoadErrorKind = 'token' | 'generic';

/** Classify a tileset fetch failure so the UI can tell a bad key from other errors. */
export function tile3dLoadErrorKind(error: unknown): Tile3DLoadErrorKind {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const status =
    typeof (error as {status?: unknown})?.status === 'number'
      ? (error as {status: number}).status
      : undefined;
  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    /\b(400|401|403)\b/.test(message) ||
    /api key|access token|unauthorized|forbidden/i.test(message) ||
    message.includes("reading 'refine'")
  ) {
    return 'token';
  }
  return 'generic';
}

export const TILE3D_LOAD_ERROR_MESSAGE: Record<Tile3DLoadErrorKind, string> = {
  token:
    '3D tiles failed to load. The access token may be missing, invalid, or expired. Update it in the layer settings.',
  generic: '3D tiles failed to load. Check the tileset URL and try again.'
};

export type Tile3DLayerVisConfigSettings = {
  opacity: VisConfigNumber;
  pointSize: VisConfigNumber;
};

export type Tile3DLayerVisConfig = {
  opacity: number;
  pointSize: number;
};

export const tile3DVisConfigs = {
  opacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    defaultValue: 1,
    property: 'opacity'
  } as VisConfigNumber,
  pointSize: {
    type: 'number' as const,
    defaultValue: 2,
    label: 'layerVisConfigs.pointSize',
    isRanged: false,
    range: [0.5, 20],
    step: 0.5,
    group: 'display' as const,
    property: 'pointSize',
    allowCustomValue: false
  } as VisConfigNumber
};

const EMPTY_EXTENSIONS: any[] = [];
const DEPTH_TEST_PARAMS = {depthTest: true};

function getTile3DProviderFromUrl(url = ''): (typeof TILE3D_PROVIDERS)[string] | null {
  for (const key of Object.keys(TILE3D_PROVIDERS)) {
    if (url.includes(TILE3D_PROVIDERS[key].urlKey)) {
      return TILE3D_PROVIDERS[key];
    }
  }
  return null;
}

export default class Tile3DLayer extends Layer {
  declare visConfigSettings: Tile3DLayerVisConfigSettings;

  private _cachedDataAndLoader: {
    data: string;
    loadOptions?: Record<string, unknown>;
    loader?: any;
    _cacheKey?: string;
  } | null = null;

  private _renderedAccessToken?: string;
  private _tokenRevision = 0;
  private _layerCallbacks: BindedLayerCallbacks | null = null;
  private _hasFittedBounds = false;
  /** Accepted tileset, read by Extract data for the tiles currently selected for rendering. */
  private _tileset3d: Tileset3D | null = null;
  /** Set when the tileset request fails, so the layer panel can explain why nothing drew. */
  tilesetLoadError: Tile3DLoadErrorKind | null = null;

  constructor(props: {dataId: string} & Record<string, any>) {
    super(props);
    this.registerVisConfig(tile3DVisConfigs);
    this.meta = {};
  }

  static findDefaultLayerProps(dataset: KeplerDataset): FindDefaultLayerPropsReturnValue {
    if (dataset.type !== DatasetType.TILE_3D) {
      return {props: []};
    }

    return {
      props: [
        {
          label: dataset.label,
          isVisible: true,
          color: [255, 255, 255] as [number, number, number]
        }
      ]
    };
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {name: 'color', label: 'Point color', type: 'color'},
      {
        name: 'pointSize',
        label: 'Point size',
        range: this.visConfigSettings.pointSize.range,
        step: this.visConfigSettings.pointSize.step
      }
    ];
    return props;
  }

  get type(): string {
    return TILE3D_LAYER_TYPE;
  }

  get name(): string {
    return '3D Tile';
  }

  get requireData(): boolean {
    return false;
  }

  get requiredLayerColumns(): string[] {
    return [];
  }

  get layerIcon(): typeof Tile3DLayerIcon {
    return Tile3DLayerIcon;
  }

  get supportedDatasetTypes(): DatasetType[] {
    return [DatasetType.TILE_3D];
  }

  get visualChannels() {
    return {};
  }

  shouldRenderLayer(): boolean {
    return Boolean(this.type && this.config.isVisible);
  }

  getHoverData(): any {
    return null;
  }

  formatLayerData(datasets: KeplerDatasets): Record<string, any> {
    const {dataId} = this.config;
    if (!dataId || !datasets[dataId]) {
      return {};
    }

    const dataset = datasets[dataId];
    this.updateLayerMeta(dataset);
    const metadata = (dataset.metadata || {}) as Tile3DDatasetMetadata;

    return {
      tile3dUrl: metadata.tile3dUrl,
      tile3dAccessToken: metadata.tile3dAccessToken
    };
  }

  updateLayerMeta(dataset: KeplerDataset): void {
    if (dataset.type !== DatasetType.TILE_3D) {
      return;
    }
    const metadata = (dataset.metadata || {}) as Tile3DDatasetMetadata;
    const provider = getTile3DProviderFromUrl(metadata.tile3dUrl);
    this.updateMeta({
      provider,
      attribution: provider?.attribution ?? null
    });
  }

  _getDataAndLoaderOptions(
    tileUrl: string,
    accessToken?: string
  ): {data: string; loadOptions?: Record<string, unknown>; loader?: any} {
    const cacheKey = `${tileUrl}::${accessToken || ''}`;
    if (this._cachedDataAndLoader && this._cachedDataAndLoader._cacheKey === cacheKey) {
      return this._cachedDataAndLoader;
    }

    const provider = getTile3DProviderFromUrl(tileUrl);
    let result: {data: string; loadOptions?: Record<string, unknown>; loader?: any};

    // Google Photorealistic 3D Tiles may only be streamed and rendered for
    // visualization. Do not extract tile geometry or textures: clipping
    // them into a standalone mesh, caching beyond the HTTP cache headers,
    // or exporting them is prohibited by the Google Maps Platform Terms
    // (3.2.3(a)-(c)) and the Map Tiles API policies, even with
    // attribution kept. Violations can get the API key owner's key
    // suspended and are excluded from the Terms' liability cap.
    // https://developers.google.com/maps/documentation/tile/policies
    if (provider === TILE3D_PROVIDERS.google) {
      const separator = tileUrl.includes('?') ? '&' : '?';
      result = {
        data: `${tileUrl}${separator}key=${accessToken || ''}`,
        loader: Tiles3DLoader,
        loadOptions: {
          fetch: {headers: {'X-GOOG-API-KEY': accessToken || ''}}
        }
      };
    } else if (provider === TILE3D_PROVIDERS.cesium) {
      result = {
        data: tileUrl,
        loader: CesiumIonLoader,
        loadOptions: {
          'cesium-ion': {accessToken}
        }
      };
    } else if (provider === TILE3D_PROVIDERS.arcgis) {
      result = {
        data: tileUrl,
        loader: I3SLoader,
        loadOptions: {
          i3s: {useCompressedTextures: false}
        }
      };
    } else {
      result = {
        data: tileUrl,
        loader: Tiles3DLoader
      };
    }

    this._cachedDataAndLoader = {...result, _cacheKey: cacheKey};
    return this._cachedDataAndLoader;
  }

  _onTilesetLoad = (tileset3d: Tileset3D): void => {
    if (this.tilesetLoadError) {
      this.tilesetLoadError = null;
      this._layerCallbacks?.onTilesetLoadError?.(null);
    }
    this._extractBoundsFromTileset(tileset3d);

    const tileUrl = tileset3d.url || '';
    const provider = getTile3DProviderFromUrl(tileUrl);
    const isGoogle = provider === TILE3D_PROVIDERS.google;

    if (!this._hasFittedBounds && this.meta?.bounds && !isGoogle) {
      this._hasFittedBounds = true;
      this._layerCallbacks?.onFitBounds?.(this.meta.bounds);
    }

    if (isGoogle) {
      tileset3d.options.onTraversalComplete = selectedTiles => {
        const credits = new Set<string>();
        selectedTiles.forEach((tile: Tile3D) => {
          const {copyright} = (tile as any).content?.gltf?.asset || {};
          if (copyright) copyright.split(';').forEach(c => credits.add(c));
        });
        const title = Array.from(credits).join('; ');
        if (this.meta?.attribution?.title !== title) {
          this.updateMeta({
            attribution: {
              ...TILE3D_PROVIDERS.google.attribution,
              title
            }
          });
        }
        return selectedTiles;
      };
    }
  };

  _extractBoundsFromTileset(tileset3d: Tileset3D): void {
    try {
      const root = tileset3d.root;
      if (root) {
        const bbox = (root as any).boundingBox;
        if (bbox && bbox.length === 2) {
          const [min, max] = bbox;
          // bbox = [[westDeg, southDeg, minHeight], [eastDeg, northDeg, maxHeight]]
          this.updateMeta({
            bounds: [min[0], min[1], max[0], max[1]]
          });
          return;
        }
      }
    } catch {
      // boundingBox getter may throw for malformed volumes
    }

    // Fallback: approximate bounds from cartographicCenter and zoom
    const center = tileset3d.cartographicCenter;
    if (center) {
      const lng = center[0];
      const lat = center[1];
      const zoom = tileset3d.zoom ?? 14;
      // Approximate half-span in degrees based on zoom level
      const span = 180 / Math.pow(2, zoom);
      this.updateMeta({
        bounds: [lng - span, lat - span, lng + span, lat + span]
      });
    }
  }

  _onTileLoad = (tile: Tile3D): void => {
    // I3S materials often lack metallicFactor/roughnessFactor.
    // PBR spec defaults metallicFactor to 1 (fully metallic),
    // causing black surfaces when lighting/shadow effects are active.
    const pbr = tile.content?.material?.pbrMetallicRoughness;
    if (pbr) {
      if (pbr.metallicFactor === undefined) {
        pbr.metallicFactor = 0;
      }
      if (pbr.roughnessFactor === undefined) {
        pbr.roughnessFactor = 1;
      }
    }
  };

  // Keep this custom prop stable: deck.gl invalidates every cached tile
  // sublayer whenever an untyped callback prop changes identity.
  _onTilesetError = (kind: Tile3DLoadErrorKind | null): void => {
    const previous = this.tilesetLoadError;
    this.tilesetLoadError = kind;
    if (kind) {
      this._tileset3d = null;
    }
    if (kind || previous) {
      this._layerCallbacks?.onTilesetLoadError?.(kind);
    }
  };

  _onTileUnload = (_tile: Tile3D): void => {
    /* noop */
  };

  // Called by KeplerTile3DLayer once a load wins its race guard (or with null
  // while loading / after failure). Never keep a Google tileset for extraction
  // (see _getDataAndLoaderOptions). Stable identity, like _onTilesetError.
  _onTilesetAccepted = (tileset3d: Tileset3D | null): void => {
    this._tileset3d =
      tileset3d && getTile3DProviderFromUrl(tileset3d.url) !== TILE3D_PROVIDERS.google
        ? tileset3d
        : null;
  };

  /**
   * Point clouds from tilesets other than Google Photorealistic 3D Tiles can be
   * copied into a dataset. Whether the source's terms allow it is up to the user.
   */
  get canExtractData(): boolean {
    return this.meta?.provider !== TILE3D_PROVIDERS.google;
  }

  /**
   * Copy point cloud points from the tiles currently selected for rendering that
   * fall inside a drawn polygon. Used by Extract data in the editor.
   */
  extractInsideFeature(feature: Feature | null): Tile3DExtractResult | null {
    const tileset = this._tileset3d;
    if (!this.canExtractData || !tileset) {
      return null;
    }
    if (getTile3DProviderFromUrl(tileset.url) === TILE3D_PROVIDERS.google) {
      return null;
    }
    return extractPointCloudInsideFeature(tileset.selectedTiles as any[], feature);
  }

  renderLayer(opts: any): KeplerTile3DLayer[] {
    const {data, layerCallbacks} = opts;
    const {tile3dUrl, tile3dAccessToken} = data || {};
    if (!tile3dUrl) {
      return [];
    }

    if (this._renderedAccessToken !== tile3dAccessToken) {
      this._renderedAccessToken = tile3dAccessToken;
      this._tokenRevision++;
    }

    this._layerCallbacks = layerCallbacks || null;

    const {visConfig} = this.config;
    const defaultLayerProps = this.getDefaultDeckLayerProps(opts);
    const {
      data: tileData,
      loadOptions,
      loader
    } = this._getDataAndLoaderOptions(tile3dUrl, tile3dAccessToken);

    const {color} = this.config;
    const pointColor: [number, number, number, number] = color
      ? [color[0], color[1], color[2], 255]
      : [255, 255, 255, 255];

    return [
      new KeplerTile3DLayer({
        // A new ID makes deck finalize the previous layer instead of transferring its state.
        id: `${defaultLayerProps.id}-${this._tokenRevision}`,
        coordinateSystem: defaultLayerProps.coordinateSystem,
        wrapLongitude: defaultLayerProps.wrapLongitude,
        visible: defaultLayerProps.visible,
        data: tileData,
        loader,
        loadOptions,
        onTilesetLoad: this._onTilesetLoad,
        // Deck forwards this prop; _loadTileset reads it when the tileset request fails.
        // @ts-expect-error onTilesetError is not part of deck.gl Tile3DLayer props
        onTilesetError: this._onTilesetError,
        onTilesetAccepted: this._onTilesetAccepted,
        onTileLoad: this._onTileLoad,
        onTileUnload: this._onTileUnload,
        getPointColor: pointColor,
        pointSize: visConfig.pointSize ?? 2,
        // Picking is off by default (no tooltip fields). Enable it while
        // placing annotations or sketch vertices so snap can reconstruct XYZ from mesh depth.
        pickable: Boolean(
          opts.experimentalContext?.isAnnotationMode || opts.experimentalContext?.pick3DSurfaces
        ),
        opacity: visConfig.opacity ?? 1,
        // 'terrain' makes the mesh a surface that projected layers can follow.
        operation: opts.experimentalContext?.projectOnTiles ? 'terrain+draw' : 'draw',
        ...(opts.experimentalContext?.projectOnTiles ? {getPolygonOffset: noPolygonOffset} : {}),
        extensions: EMPTY_EXTENSIONS,
        parameters: DEPTH_TEST_PARAMS
      })
    ];
  }
}
