// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerExtension} from '@deck.gl/core';
import type {Layer as DeckLayer} from '@deck.gl/core';
import {_TerrainExtension as TerrainExtension} from '@deck.gl/extensions';
import {LineLayer, ScatterplotLayer} from '@deck.gl/layers';
import {Matrix4} from '@math.gl/core';
import {getApplicationConfig} from '@kepler.gl/utils';
import {hasSurfaceInView, stabilizeHeightMap} from './stable-height-map';

/** Saved vis config property that turns projection on for a layer. */
export const PROJECT_ON_TILES = 'projectOnTiles';

/** Id of a deck layer that is projected onto a surface, from its flat id. */
export const getProjectedLayerId = (id: string): string => `${id}-on-tiles`;

class StableTerrainExtension extends TerrainExtension {
  static extensionName = 'StableTerrainExtension';

  initializeState(this: DeckLayer<any>) {
    TerrainExtension.prototype.initializeState.call(this);
    stabilizeHeightMap(this.context.deck);
  }
}

const terrainExtension = new StableTerrainExtension();

/** Icons and text, which have no radius in their shaders. */
const isIcon = (layer: DeckLayer) =>
  /Icon|TextBackground/.test((layer.constructor as typeof DeckLayer).layerName || '');

/** Whether deck.gl draws this layer into the textures of the surface instead of on the screen. */
const isDrapedOnScreen = (layer: DeckLayer<any>, shaderModuleProps: any): boolean =>
  layer.state.terrainDrawMode === 'drape' &&
  Boolean(shaderModuleProps?.terrain?.terrainSkipRender) &&
  // Draped shapes are part of the surface and cast no shadows of their own.
  !shaderModuleProps.shadow?.drawToShadowMap;

const flatOutsideUniforms = `\
layout(std140) uniform flatOutsideUniforms {
  float enabled;
} flatOutside;
`;

const flatOutsideModule = {
  name: 'flatOutside',
  vs: flatOutsideUniforms,
  fs: flatOutsideUniforms,
  uniformTypes: {enabled: 'f32'} as const,
  inject: {
    // The terrain module has lifted the vertices by now.
    'vs:DECKGL_FILTER_GL_POSITION': {
      order: 1,
      injection: `
        if (flatOutside.enabled > 0.5) {
          position = flatOutsidePosition;
        }
      `
    },
    'fs:DECKGL_FILTER_COLOR': `
      if (flatOutside.enabled > 0.5 && terrain.mode == TERRAIN_MODE_USE_HEIGHT_MAP) {
        vec2 surfaceCoords = (terrainMercPos - terrain.bounds.xy) / terrain.bounds.zw;
        if (
          all(greaterThanEqual(surfaceCoords, vec2(0.0))) &&
          all(lessThanEqual(surfaceCoords, vec2(1.0))) &&
          texture(terrain_map, surfaceCoords).a > 0.5
        ) {
          discard;
        }
      }
    `
  }
};

/**
 * deck.gl draws draped layers only into the textures of the surface, so they vanish where it has no
 * tiles. Draw them on the screen as well, flat, without the parts that the surface shows.
 */
class FlatOutsideExtension extends LayerExtension {
  static extensionName = 'FlatOutsideExtension';

  static isEnabled(layer: DeckLayer) {
    return !(layer instanceof ScatterplotLayer) && !isIcon(layer);
  }

  getShaders(this: DeckLayer) {
    return FlatOutsideExtension.isEnabled(this)
      ? {
          modules: [flatOutsideModule],
          inject: {'vs:DECKGL_FILTER_GL_POSITION': 'vec4 flatOutsidePosition = position;'}
        }
      : null;
  }

  draw(this: DeckLayer<any>, {shaderModuleProps}: any) {
    if (!FlatOutsideExtension.isEnabled(this)) {
      return;
    }
    const inView = hasSurfaceInView(this.context.deck);
    const enabled = isDrapedOnScreen(this, shaderModuleProps) && inView !== undefined;
    this.setShaderModuleProps({
      flatOutside: {enabled: enabled ? 1 : 0},
      ...(enabled
        ? {
            terrain: {
              ...shaderModuleProps.terrain,
              terrainSkipRender: false,
              useTerrainHeightMap: inView
            }
          }
        : {})
    });
  }
}

/** Depth allowance for icons and text. */
const SYMBOL_DEPTH_PIXELS = 32;

/** Listed before TerrainExtension, which lifts a layer by the height at geometry.worldPosition. */
class SurfaceAnchorExtension extends LayerExtension {
  static extensionName = 'SurfaceAnchorExtension';

  getShaders(this: DeckLayer) {
    // Arrowheads report the line's source there, but are drawn at its target.
    return (this.constructor as typeof DeckLayer).layerName === 'ArrowHeadLayer'
      ? {
          inject: {
            'vs:DECKGL_FILTER_GL_POSITION': 'geometry.worldPosition = geometry.worldPositionAlt;'
          }
        }
      : null;
  }
}

function getSurfaceSymbolModule(size: string) {
  return {
    name: 'surfaceSymbol',
    inject: {
      'vs:#decl': 'vec3 surfaceSymbolPosition;\n',
      // Run after the terrain module lifts the position. Hooks get a copy of geometry, so the
      // lifted position is lost unless it is saved here.
      'vs:DECKGL_FILTER_GL_POSITION': {
        order: 1,
        injection: 'surfaceSymbolPosition = geometry.position.xyz;'
      },
      // The circle radius is not declared until main. A shadow map is seen from the light, so depth
      // toward the camera means nothing there. luma.gl defines MODULE_SHADOW only in shaders with
      // that module.
      'vs:#main-end': `
        bool surfaceSymbolFacesCamera = true;
#ifdef MODULE_SHADOW
        surfaceSymbolFacesCamera = !bool(shadow.drawShadowMap);
#endif
        if (surfaceSymbolFacesCamera) {
          vec3 surfaceToCamera = normalize(project.cameraPosition - surfaceSymbolPosition);
          vec4 surfaceSymbolClip = project_common_position_to_clipspace(
            vec4(surfaceSymbolPosition + surfaceToCamera * project_pixel_size(${size}), 1.0)
          );
          gl_Position.z = surfaceSymbolClip.z / surfaceSymbolClip.w * gl_Position.w;
        }
      `
    }
  };
}

const circleModule = getSurfaceSymbolModule('outerRadiusPixels');
const iconModule = getSurfaceSymbolModule(`${SYMBOL_DEPTH_PIXELS}.0`);

/**
 * Keeps symbols from sinking into the slope or wall they stand on: a symbol is a flat quad centered
 * on the surface, so half of it would be behind the mesh. Test its depth as if it were closer to the
 * camera by its own radius; anything further behind a building stays hidden.
 */
class SurfaceSymbolExtension extends LayerExtension {
  static extensionName = 'SurfaceSymbolExtension';

  getShaders(this: DeckLayer) {
    if (this instanceof ScatterplotLayer) {
      return {modules: [circleModule]};
    }
    return isIcon(this) ? {modules: [iconModule]} : null;
  }
}

const drapeWidthModule = {
  name: 'drapeWidth',
  vs: `\
layout(std140) uniform drapeWidthUniforms {
  float screenScale;
} drapeWidth;
`,
  uniformTypes: {screenScale: 'f32'} as const
};

/**
 * Draped layers are drawn into one texture per tile, each with its own zoom. Widths in pixels are
 * texture pixels there and look too thin on the map, so convert them back to screen pixels.
 */
class DrapeWidthExtension extends LayerExtension {
  static extensionName = 'DrapeWidthExtension';
  static defaultProps = {drapeScreenZoom: 0};

  static isEnabled(layer: DeckLayer<any>) {
    return layer instanceof LineLayer && layer.props.widthUnits === 'pixels';
  }

  getShaders(this: DeckLayer) {
    return DrapeWidthExtension.isEnabled(this)
      ? {
          modules: [drapeWidthModule],
          inject: {
            // size is the offset from the line's center. Never go under one texture pixel: a tile
            // seen from closer than its texture was made for would lose thin lines.
            'vs:DECKGL_FILTER_SIZE': `
              size *= max(
                project.scale / drapeWidth.screenScale,
                min(1.0, 0.5 / max(length(size), 0.001))
              );
            `
          }
        }
      : null;
  }

  draw(this: DeckLayer<any>, {shaderModuleProps}: any) {
    if (DrapeWidthExtension.isEnabled(this)) {
      const screenScale = isDrapedOnScreen(this, shaderModuleProps)
        ? this.context.viewport.scale
        : 2 ** this.props.drapeScreenZoom;
      this.setShaderModuleProps({drapeWidth: {screenScale}});
    }
  }
}

const projectionExtensions = [
  new SurfaceAnchorExtension(),
  terrainExtension,
  new FlatOutsideExtension(),
  new SurfaceSymbolExtension(),
  new DrapeWidthExtension()
];

/** Vis config entry for layers that support projection. Empty while the feature flag is off. */
export function getTileProjectionVisConfigs() {
  return getApplicationConfig().enableTileProjection
    ? {[PROJECT_ON_TILES]: PROJECT_ON_TILES as 'projectOnTiles'}
    : {};
}

/**
 * deck.gl pulls each layer toward the camera by its index to avoid z-fighting. In the 16-bit depth
 * buffer used for picking, that puts tiles in front of the points standing on them, so the points
 * draw but cannot be hovered. Used for the tiles and everything projected onto them.
 */
export const noPolygonOffset = (): [number, number] => [0, 0];

function withProjectionExtensions(extensions: any[] = []): any[] {
  return extensions.includes(terrainExtension)
    ? extensions
    : [...extensions, ...projectionExtensions];
}

/**
 * Make rendered deck layers follow the 3D tiles surface. deck.gl picks the draw mode per
 * primitive layer: flat paths and polygons are draped, anchored or extruded objects are lifted.
 */
export function projectDeckLayersOnTiles(rendered: any, zoom = 0): any {
  if (Array.isArray(rendered)) {
    return rendered.map(layer => projectDeckLayersOnTiles(layer, zoom));
  }
  if (!rendered || typeof rendered.clone !== 'function') {
    return rendered;
  }
  const {props} = rendered as DeckLayer<any>;
  // Only composite layers read this. Kepler passes a new object on every render, which on a draped
  // primitive layer would redraw the texture of every tile.
  const subLayerProps = rendered.isComposite ? props._subLayerProps : null;
  const id = getProjectedLayerId(rendered.id);
  const {onFilteredItemsChange} = props;
  return rendered.clone({
    // deck.gl initializes extensions only when a layer is created, so a projected
    // layer cannot reuse the state of the flat one.
    id,
    // Kepler looks counts up by the ids of the flat layers.
    ...(onFilteredItemsChange
      ? {
          onFilteredItemsChange: (event: {id: string; count: number}) =>
            onFilteredItemsChange({
              ...event,
              id: event.id.startsWith(id) ? rendered.id + event.id.slice(id.length) : event.id
            })
        }
      : {}),
    extensions: withProjectionExtensions(props.extensions),
    // Step the zoom: every change redraws the draped textures.
    drapeScreenZoom: Math.round(zoom * 2) / 2,
    // Kepler draws flat points without a depth test. On a mesh that would show them
    // through buildings.
    parameters: {...props.parameters, depthTest: true},
    getPolygonOffset: noPolygonOffset,
    _subLayerProps:
      subLayerProps &&
      // A sublayer override replaces the inherited extensions instead of adding to them.
      Object.fromEntries(
        Object.entries<any>(subLayerProps).map(([key, value]) => [
          key,
          value?.extensions
            ? {...value, extensions: withProjectionExtensions(value.extensions)}
            : value
        ])
      )
  });
}

const isProjected = (rendered: any): boolean =>
  Array.isArray(rendered)
    ? rendered.some(isProjected)
    : Boolean(rendered?.props?.extensions?.includes(terrainExtension));

/**
 * Draw projected layers after the surface, wherever the tiles are in the layer list. Otherwise the
 * tiles paint over arrowheads and labels, which write no depth, and translucent symbols blend with
 * the basemap instead of the mesh.
 */
export function drawProjectedLayersLast(deckLayers: any[]): any[] {
  return [...deckLayers.filter(l => !isProjected(l)), ...deckLayers.filter(isProjected)];
}

/**
 * deck.gl keeps a tile's texture of draped shapes after the tile stops being a surface, so turning
 * projection off would leave the shapes painted on the mesh.
 */
export function withoutStaleDrape(operation: string, moduleProps: any): any {
  return moduleProps?.terrain?.terrainCover && !operation.includes('terrain')
    ? {...moduleProps, terrain: {...moduleProps.terrain, terrainCover: null}}
    : moduleProps;
}

const METERS_PER_DEGREE = 111320;
// A meter offset is a flat approximation around the tile origin. Coarser tiles are only
// drawn at zooms where surface height does not matter.
const MAX_TILE_SPAN_DEGREES = 2;

type Bounds = [number[], number[]];
const tileBoundsCache = new WeakMap<object, Bounds | null>();

function computeTileSurfaceBounds(props: any): Bounds | null {
  const {tile, coordinateOrigin, modelMatrix} = props;
  let box: Bounds | undefined;
  try {
    box = tile.boundingBox;
  } catch {
    // The getter throws for malformed volumes.
  }
  const values = box?.flatMap(corner => corner.slice(0, 2));
  if (!box || !values?.every(Number.isFinite) || !coordinateOrigin) return null;
  const [[west, south], [east, north]] = box;
  if (
    east <= west ||
    north <= south ||
    east - west > MAX_TILE_SPAN_DEGREES ||
    north - south > MAX_TILE_SPAN_DEGREES
  ) {
    return null;
  }

  const [lng, lat] = coordinateOrigin;
  const metersPerLng = METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
  const inverse = modelMatrix ? new Matrix4(modelMatrix).invert() : null;
  // deck.gl projects each corner through the layer's model matrix, so undo it here.
  const toLayerSpace = (cornerLng: number, cornerLat: number) => {
    const meters = [(cornerLng - lng) * metersPerLng, (cornerLat - lat) * METERS_PER_DEGREE, 0];
    return inverse ? Array.from(inverse.transformAsPoint(meters)) : meters;
  };
  return [toLayerSpace(west, south), toLayerSpace(east, north)];
}

/**
 * Bounds of a 3D tile mesh for deck.gl's terrain height map.
 *
 * ScenegraphLayer and MeshLayer report the bounds of their instance anchor, which for a tile is
 * the single point at its origin. The height map would then end at the outermost tile origins and
 * points past them would drop to altitude 0.
 *
 * The result is cached: deck.gl redraws the height map when the bounds identity changes.
 */
export function getTileSurfaceBounds(props: any): Bounds | null {
  const key = props.tile?.content;
  if (!key) return null;
  let bounds = tileBoundsCache.get(key);
  if (bounds === undefined) {
    bounds = computeTileSurfaceBounds(props);
    tileBoundsCache.set(key, bounds);
  }
  return bounds;
}
