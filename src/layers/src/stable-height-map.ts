// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {WebMercatorViewport} from '@deck.gl/core';

/** [minX, minY, maxX, maxY] in Mercator common space, where the world is 512 units wide. */
type Bounds = [number, number, number, number];

export type HeightGrid = {
  bounds: Bounds;
  /** One texel is 2 ** -level common units. */
  level: number;
};

const MAX_TEXTURE_SIZE = 2048;
/** Edges sit on multiples of this many texels, so small pans keep the same map. */
const BLOCK_SIZE = 256;

function snapToBlocks([minX, minY, maxX, maxY]: Bounds, level: number): HeightGrid {
  const block = BLOCK_SIZE / 2 ** level;
  return {
    level,
    bounds: [
      Math.floor(minX / block) * block,
      Math.floor(minY / block) * block,
      Math.ceil(maxX / block) * block,
      Math.ceil(maxY / block) * block
    ]
  };
}

const fits = ({bounds, level}: HeightGrid) =>
  Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]) * 2 ** level <= MAX_TEXTURE_SIZE;

const covers = (outer: Bounds, inner: Bounds) =>
  outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

/**
 * Choose the area and resolution of the height map. Texels are fixed to the ground, so a point
 * reads the same spot wherever the camera is. The previous grid is kept while it covers the view
 * and is at most one level too coarse.
 */
export function getHeightGrid(needed: Bounds, zoom: number, previous?: HeightGrid | null) {
  let level = Math.ceil(zoom) + 1;
  let grid = snapToBlocks(needed, level);
  while (!fits(grid)) {
    grid = snapToBlocks(needed, --level);
  }
  if (previous && previous.level >= level - 1 && previous.level <= Math.ceil(zoom) + 2) {
    if (covers(previous.bounds, needed)) {
      return previous;
    }
    const moved = snapToBlocks(needed, previous.level);
    if (fits(moved)) {
      return moved;
    }
  }
  return grid;
}

/**
 * Ground area that can hold a visible point. The view's footprint is at sea level; anything taller
 * is seen between the footprint and the camera, so the spot under the camera is included.
 */
function getVisibleArea(viewport: any, layers: Bounds): Bounds {
  const [west, south, east, north] = viewport.getBounds();
  const a = viewport.projectPosition([west, south]);
  const b = viewport.projectPosition([east, north]);
  const [x, y] = viewport.cameraPosition;
  return [
    Math.max(layers[0], Math.min(a[0], b[0], x)),
    Math.max(layers[1], Math.min(a[1], b[1], y)),
    Math.min(layers[2], Math.max(a[0], b[0], x)),
    Math.min(layers[3], Math.max(a[1], b[1], y))
  ];
}

const stabilized = new WeakSet<object>();
/** Terrain effects whose height map is known to be up to date or not used in the current frame. */
const surfaceInView = new WeakMap<object, boolean>();

const getTerrainEffect = (deck: any) =>
  deck?.effectManager?.getEffects?.().find(({id}) => id === 'terrain-effect');

/**
 * Whether the height map tells where the surface is in this frame. False when no surface is drawn:
 * the map then still holds an old one. Undefined when it cannot be known.
 */
export function hasSurfaceInView(deck: any): boolean | undefined {
  const effect = getTerrainEffect(deck);
  const inView = effect && surfaceInView.get(effect);
  return inView && !effect.heightMap.getRenderFramebuffer() ? false : inView;
}

/**
 * Track whether a surface is drawn, and keep the height map current for draped layers too. deck.gl
 * only updates it for lifted ones.
 */
function trackSurface(effect: any, deck: any) {
  if (typeof effect._updateTerrainCovers !== 'function' || !effect._updateHeightMap) {
    return;
  }
  const getShaderModuleProps = effect.getShaderModuleProps.bind(effect);
  // Without a surface deck.gl keeps the old height map, and lifted objects would float over nothing.
  effect.getShaderModuleProps = (layer: any, moduleProps: any) => {
    const props = getShaderModuleProps(layer, moduleProps);
    return props.terrain?.useTerrainHeightMap && !surfaceInView.get(effect)
      ? {...props, terrain: {...props.terrain, useTerrainHeightMap: false}}
      : props;
  };
  const preRender = effect.preRender.bind(effect);
  const updateCovers = effect._updateTerrainCovers.bind(effect);
  surfaceInView.set(effect, false);
  effect.preRender = (opts: any) => {
    // Picking reuses the height map of the last drawn frame.
    if (opts.pickZ || opts.pass.startsWith('picking')) {
      return preRender(opts);
    }
    const wasInView = surfaceInView.get(effect);
    surfaceInView.set(effect, false);
    const result = preRender(opts);
    if (surfaceInView.get(effect) !== wasInView) {
      // The shadow and collision maps of this frame were drawn before the surface changed.
      refreshCollisionMap(deck);
    }
    return result;
  };
  // Called only when there are surface layers.
  effect._updateTerrainCovers = (surfaces: any[], draped: any[], viewport: any, opts: any) => {
    if (!effect.isPicking && draped.length && !surfaceInView.get(effect)) {
      effect._updateHeightMap(surfaces, viewport, opts);
    }
    return updateCovers(surfaces, draped, viewport, opts);
  };
}

/**
 * Make the terrain shader module work together with shadows, whichever is turned on first.
 *
 * Both modules set the vertex position, and shadows must use the lifted one. The terrain module also
 * returns early after painting the draped shapes, which would leave the surface without shadows.
 * deck.gl runs modules in the order they were added, so move terrain to the front.
 */
function applyShadowsAfterTerrain(deck: any) {
  const modules = deck.layerManager?.context?.defaultShaderModules;
  const terrain = modules?.find(({name}) => name === 'terrain');
  const hook = 'fs:DECKGL_FILTER_COLOR';
  if (typeof terrain?.inject?.[hook] !== 'string') {
    return;
  }
  // Rebuilds the shaders of existing layers.
  deck._removeDefaultShaderModule(terrain);
  modules.unshift({
    ...terrain,
    inject: {
      ...terrain.inject,
      [hook]: terrain.inject[hook].replace(
        /\breturn;/,
        // The picking color of a draped shape must stay as it is.
        'if (terrain.mode == TERRAIN_MODE_USE_COVER_ONLY) return;'
      )
    }
  });
}

/**
 * deck.gl draws the height map and the draped shapes without shadow textures, and such draws are
 * skipped. Bind a placeholder. Shapes get their shadows later, together with the surface.
 */
function bindDisabledShadowMap(effect: any) {
  const pass = effect.terrainPass;
  const getShaderModuleProps = pass?.getShaderModuleProps?.bind(pass);
  if (!getShaderModuleProps) {
    return;
  }
  pass.getShaderModuleProps = (layer: any, effects: any, moduleProps: any) => ({
    ...getShaderModuleProps(layer, effects, moduleProps),
    ...(moduleProps.shadow
      ? {shadow: {shadowEnabled: false, dummyShadowMap: effect.dummyHeightMap}}
      : {})
  });
}

/**
 * deck.gl redraws the collision map of labels when the camera moves, before it updates the height
 * map. After new heights the labels would no longer match their map, and disappear.
 */
function refreshCollisionMap(deck: any) {
  const effect = deck.effectManager.getEffects().find(({id}) => id === 'collision-filter-effect');
  if (effect) {
    effect.lastViewport = undefined;
    deck.layerManager?.setNeedsRedraw('Height map changed');
  }
}

/**
 * deck.gl fits the terrain height map to the view on every camera change. The texels then slide
 * under the points, and points on slopes and roof edges jump while the map moves. Replace the
 * area it chooses with one fixed to the ground.
 *
 * This relies on private fields of deck.gl 9.4 and does nothing when they are missing.
 */
export function stabilizeHeightMap(deck: any): void {
  const effect = getTerrainEffect(deck);
  const heightMap = effect?.heightMap;
  if (typeof heightMap?.shouldUpdate !== 'function' || stabilized.has(heightMap)) {
    return;
  }
  stabilized.add(heightMap);
  trackSurface(effect, deck);
  applyShadowsAfterTerrain(deck);
  bindDisabledShadowMap(effect);

  const shouldUpdate = heightMap.shouldUpdate.bind(heightMap);
  let grid: HeightGrid | null = null;
  let renderViewport: any = null;

  heightMap.shouldUpdate = ({layers, viewport}: {layers: any[]; viewport: any}) => {
    if (surfaceInView.has(effect)) {
      surfaceInView.set(effect, true);
    }
    const previousLayers = heightMap.layers;
    const changed = shouldUpdate({layers, viewport});
    const layersBounds = heightMap.layersBoundsCommon;
    if (!changed && heightMap.renderViewport) {
      return false;
    }
    const area =
      heightMap.renderViewport && layersBounds && viewport.isGeospatial
        ? getVisibleArea(viewport, layersBounds)
        : null;
    if (!area?.every(Number.isFinite) || area[2] <= area[0] || area[3] <= area[1]) {
      // deck.gl's own area is in use, or there is no map: nothing drawn earlier can be reused.
      grid = null;
      return changed;
    }

    const next = getHeightGrid(area, viewport.zoom, grid);
    // deck.gl assigns a new array only when a tile was added, removed or changed.
    const isCurrent = next === grid && heightMap.layers === previousLayers;
    grid = next;
    heightMap.bounds = next.bounds;
    if (!isCurrent) {
      const scale = 2 ** next.level;
      // Must have the center and zoom of the screen: deck.gl derives altitude units from them.
      renderViewport = new WebMercatorViewport({
        id: viewport.id,
        longitude: viewport.longitude,
        latitude: viewport.latitude,
        zoom: viewport.zoom,
        width: Math.round((next.bounds[2] - next.bounds[0]) * scale),
        height: Math.round((next.bounds[3] - next.bounds[1]) * scale),
        orthographic: true
      });
    }
    heightMap.renderViewport = renderViewport;
    if (!isCurrent) {
      refreshCollisionMap(deck);
    }
    return !isCurrent;
  };
}
