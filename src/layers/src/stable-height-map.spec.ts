// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {WebMercatorViewport} from '@deck.gl/core';

import {getHeightGrid, hasSurfaceInView, stabilizeHeightMap} from './stable-height-map';

const camera = (props = {}) =>
  new WebMercatorViewport({
    width: 1000,
    height: 800,
    longitude: -122.4,
    latitude: 37.79,
    zoom: 16,
    pitch: 50,
    ...props
  });

const texels = ({bounds, level}) => (bounds[2] - bounds[0]) * 2 ** level;

describe('getHeightGrid', () => {
  const area: [number, number, number, number] = [100.001, 200.001, 100.011, 200.009];

  test('covers the area with ground-fixed texels that fit in the texture', () => {
    const grid = getHeightGrid(area, 16);
    expect(grid.bounds[0]).toBeLessThanOrEqual(area[0]);
    expect(grid.bounds[3]).toBeGreaterThanOrEqual(area[3]);
    grid.bounds.forEach(edge => expect(Number.isInteger(edge * 2 ** grid.level)).toBe(true));
    expect(texels(grid)).toBeLessThanOrEqual(2048);
    // An area too big for the texture gets coarser texels, not a cut-off map.
    expect(texels(getHeightGrid([0, 0, 512, 512], 16))).toBeLessThanOrEqual(2048);
  });

  test('keeps the grid for small moves and refines it after zooming in', () => {
    const grid = getHeightGrid(area, 16);
    const inside = area.map((v, i) => v + (i < 2 ? 1e-4 : -1e-4)) as typeof area;
    expect(getHeightGrid(inside, 16.3, grid)).toBe(grid);

    const small: typeof area = [100.005, 200.005, 100.0055, 200.0055];
    expect(getHeightGrid(small, 20, grid).level).toBeGreaterThan(grid.level);
  });
});

describe('stabilizeHeightMap', () => {
  // Follows deck.gl's HeightMapBuilder: fits its area to every new viewport.
  function setup() {
    const heightMap: any = {
      layers: [],
      layersBoundsCommon: null,
      shouldUpdate({layers, viewport}) {
        if (layers.some((l, i) => l !== this.layers[i])) this.layers = layers;
        this.layersBoundsCommon = [0, 0, 512, 512];
        this.renderViewport = {width: 7};
        this.bounds = [viewport.longitude, 0, 1, 1];
        return true;
      }
    };
    const deck = {effectManager: {getEffects: () => [{id: 'terrain-effect', heightMap}]}};
    stabilizeHeightMap(deck);
    // Every projected layer calls it.
    stabilizeHeightMap(deck);
    return heightMap;
  }

  test('does not redraw or move the map while the camera moves a little', () => {
    const heightMap = setup();
    const tile = {};
    expect(heightMap.shouldUpdate({layers: [tile], viewport: camera()})).toBe(true);
    const {bounds, renderViewport} = heightMap;

    const moved = camera({longitude: -122.40001, bearing: 3, zoom: 16.05});
    expect(heightMap.shouldUpdate({layers: [tile], viewport: moved})).toBe(false);
    expect(heightMap.bounds).toEqual(bounds);
    expect(heightMap.renderViewport).toBe(renderViewport);
  });

  test('redraws when a tile changes or the camera leaves the map', () => {
    const heightMap = setup();
    heightMap.shouldUpdate({layers: [{}], viewport: camera()});
    const tile = {};
    expect(heightMap.shouldUpdate({layers: [tile], viewport: camera()})).toBe(true);
    const far = camera({longitude: -122.3});
    expect(heightMap.shouldUpdate({layers: [tile], viewport: far})).toBe(true);
  });

  test('redraws the collision map of labels only after the heights change', () => {
    const heightMap: any = {
      layers: [],
      shouldUpdate({layers}) {
        const changed = layers[0] !== this.layers[0];
        Object.assign(this, {layers, layersBoundsCommon: [0, 0, 512, 512], renderViewport: {}});
        return changed;
      }
    };
    const collision: any = {id: 'collision-filter-effect', lastViewport: 'last'};
    const setNeedsRedraw = jest.fn();
    stabilizeHeightMap({
      effectManager: {getEffects: () => [collision, {id: 'terrain-effect', heightMap}]},
      layerManager: {setNeedsRedraw}
    });
    const tile = {};
    heightMap.shouldUpdate({layers: [tile], viewport: camera()});
    expect(collision.lastViewport).toBeUndefined();

    collision.lastViewport = 'last';
    heightMap.shouldUpdate({layers: [tile], viewport: camera()});
    expect(collision.lastViewport).toBe('last');
    expect(setNeedsRedraw).toHaveBeenCalledTimes(1);
  });

  test('does nothing when deck.gl has no such height map', () => {
    expect(() => stabilizeHeightMap(undefined)).not.toThrow();
    expect(() => stabilizeHeightMap({effectManager: {getEffects: () => []}})).not.toThrow();
  });
});

describe('hasSurfaceInView', () => {
  // Follows deck.gl's TerrainEffect: only lifted layers update the height map.
  function setup({hasMap = true} = {}) {
    const heightMap: any = {
      shouldUpdate: () => false,
      getRenderFramebuffer: () => (hasMap ? {} : null)
    };
    const updateHeightMap = jest.fn(() => heightMap.shouldUpdate({layers: [], viewport: camera()}));
    const effect: any = {
      id: 'terrain-effect',
      heightMap,
      isPicking: false,
      getShaderModuleProps: () => ({terrain: {useTerrainHeightMap: true}}),
      _updateHeightMap: updateHeightMap,
      _updateTerrainCovers: jest.fn(),
      preRender({pass, surfaces = [], lifted = [], draped = []}: any) {
        this.isPicking = pass.startsWith('picking');
        if (!surfaces.length) return;
        if (!this.isPicking && lifted.length) this._updateHeightMap(surfaces);
        this._updateTerrainCovers(surfaces, draped, camera(), {});
      }
    };
    const collision: any = {id: 'collision-filter-effect', lastViewport: 'last'};
    const setNeedsRedraw = jest.fn();
    const deck = {
      effectManager: {getEffects: () => [effect, collision]},
      layerManager: {setNeedsRedraw}
    };
    stabilizeHeightMap(deck);
    return {deck, effect, collision, setNeedsRedraw, updateHeightMap};
  }

  test('updates the height map once for draped layers, with or without lifted ones', () => {
    const {deck, effect, updateHeightMap} = setup();
    effect.preRender({pass: 'screen', surfaces: [{}], draped: [{}]});
    expect(updateHeightMap).toHaveBeenCalledTimes(1);
    expect(hasSurfaceInView(deck)).toBe(true);

    effect.preRender({pass: 'screen', surfaces: [{}], draped: [{}], lifted: [{}]});
    expect(updateHeightMap).toHaveBeenCalledTimes(2);
  });

  test('ignores the old height map once no surface is drawn, also while picking', () => {
    const {deck, effect} = setup();
    effect.preRender({pass: 'screen', surfaces: [{}], draped: [{}]});
    effect.preRender({pass: 'picking:hover', surfaces: [{}], draped: [{}]});
    expect(hasSurfaceInView(deck)).toBe(true);

    effect.preRender({pass: 'screen', draped: [{}]});
    expect(hasSurfaceInView(deck)).toBe(false);
    effect.preRender({pass: 'picking:hover', draped: [{}]});
    expect(hasSurfaceInView(deck)).toBe(false);
  });

  // A reloading tileset renders no tiles for a while.
  test('puts lifted objects back on the ground while no surface is drawn', () => {
    const {effect, collision, setNeedsRedraw} = setup();
    const isLifted = () => effect.getShaderModuleProps({}, {}).terrain.useTerrainHeightMap;
    effect.preRender({pass: 'screen', surfaces: [{}], lifted: [{}]});
    expect(isLifted()).toBe(true);

    collision.lastViewport = 'last';
    setNeedsRedraw.mockClear();
    effect.preRender({pass: 'screen', lifted: [{}]});
    expect(isLifted()).toBe(false);
    // Shadow and collision maps are drawn first, so they need another frame.
    expect(collision.lastViewport).toBeUndefined();
    expect(setNeedsRedraw).toHaveBeenCalledTimes(1);

    effect.preRender({pass: 'picking:hover', surfaces: [{}], lifted: [{}]});
    expect(isLifted()).toBe(false);
    effect.preRender({pass: 'screen', lifted: [{}]});
    expect(setNeedsRedraw).toHaveBeenCalledTimes(1);

    effect.preRender({pass: 'screen', surfaces: [{}], lifted: [{}]});
    expect(isLifted()).toBe(true);
  });

  test('reports no surface when the height map is empty, and nothing when it is unknown', () => {
    const {deck, effect} = setup({hasMap: false});
    effect.preRender({pass: 'screen', surfaces: [{}], draped: [{}]});
    expect(hasSurfaceInView(deck)).toBe(false);
    expect(hasSurfaceInView({effectManager: {getEffects: () => []}})).toBeUndefined();
  });
});

describe('terrain surface with shadows', () => {
  const paint = 'color = pixel;\n  return;\n';

  function setup(moduleNames: string[]) {
    const dummyHeightMap = {id: 'dummy'};
    const terrainPass = {getShaderModuleProps: () => ({terrain: {}})};
    const effect = {
      id: 'terrain-effect',
      dummyHeightMap,
      terrainPass,
      heightMap: {shouldUpdate: () => false}
    };
    const defaultShaderModules: any[] = moduleNames.map(name =>
      name === 'terrain' ? {name, inject: {'fs:DECKGL_FILTER_COLOR': paint}} : {name}
    );
    const deck = {
      effectManager: {getEffects: () => [effect]},
      layerManager: {context: {defaultShaderModules}},
      _removeDefaultShaderModule: ({name}) =>
        defaultShaderModules.splice(
          defaultShaderModules.findIndex(m => m.name === name),
          1
        )
    };
    stabilizeHeightMap(deck);
    return {defaultShaderModules, dummyHeightMap, terrainPass: terrainPass as any};
  }

  test.each([[['shadow', 'terrain']], [['terrain', 'shadow']]])(
    'runs terrain before shadows when modules were added as %j',
    names => {
      const [first, second] = setup(names).defaultShaderModules;
      expect([first.name, second.name]).toEqual(['terrain', 'shadow']);
      // Returning after the shapes are painted would skip the shadows of the surface.
      expect(first.inject['fs:DECKGL_FILTER_COLOR']).not.toMatch(/\n\s*return;/);
    }
  );

  test('binds a disabled shadow map in terrain passes only while shadows are installed', () => {
    const {terrainPass, dummyHeightMap} = setup(['terrain']);
    expect(terrainPass.getShaderModuleProps({}, [], {})).toEqual({terrain: {}});
    expect(terrainPass.getShaderModuleProps({}, [], {shadow: {}})).toEqual({
      terrain: {},
      shadow: {shadowEnabled: false, dummyShadowMap: dummyHeightMap}
    });
  });
});
