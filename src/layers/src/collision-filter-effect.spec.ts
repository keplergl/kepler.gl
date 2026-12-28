// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {CollisionFilterExtension} from '@deck.gl/extensions';

import {
  alignCollisionFilterEffect,
  installCollisionFilterEffectAlignment,
  snapCollisionModuleFade,
  type CollisionFilterEffectLike,
  type DeckLike
} from './collision-filter-effect';

describe('alignCollisionFilterEffect', () => {
  function createEffect() {
    const canvasContext = {
      getPixelSize: jest.fn((_opts?: unknown): [number, number] => [1080, 608]),
      getDevicePixelRatio: jest.fn((_opts?: unknown) => 3.555),
      getDrawingBufferSize: jest.fn((): [number, number] => [1080, 608]),
      cssToDeviceRatio: jest.fn(() => 2)
    };
    const gl = {
      drawingBufferWidth: 1920,
      drawingBufferHeight: 1080
    };
    const effect = {
      id: 'collision-filter-effect',
      lastViewport: {id: 'stale'} as unknown,
      context: {device: {gl, canvasContext}},
      preRender: jest.fn((_opts?: unknown) => ({
        pixelSize: canvasContext.getPixelSize(),
        devicePixelRatio: canvasContext.getDevicePixelRatio(),
        lastViewport: effect.lastViewport
      }))
    };
    return {effect, canvasContext};
  }

  test('sizes the collision FBO from the live GL buffer and CSS viewport', () => {
    const {effect, canvasContext} = createEffect();
    const originalGetPixelSize = canvasContext.getPixelSize;
    const originalGetDevicePixelRatio = canvasContext.getDevicePixelRatio;
    alignCollisionFilterEffect(effect);

    expect(effect.preRender({viewports: [{width: 540}]})).toEqual({
      pixelSize: [1920, 1080],
      devicePixelRatio: 1920 / 540,
      lastViewport: undefined
    });
    expect(canvasContext.getPixelSize).toBe(originalGetPixelSize);
    expect(canvasContext.getDevicePixelRatio).toBe(originalGetDevicePixelRatio);
    expect(canvasContext.getPixelSize()).toEqual([1080, 608]);
    expect(canvasContext.getDevicePixelRatio()).toBe(3.555);
  });

  test('falls back to luma drawing-buffer size when GL sizes are missing', () => {
    const canvasContext = {
      getPixelSize: jest.fn((_opts?: unknown): [number, number] => [800, 600]),
      getDevicePixelRatio: jest.fn((_opts?: unknown) => 2),
      getDrawingBufferSize: jest.fn((): [number, number] => [1600, 1200]),
      cssToDeviceRatio: jest.fn(() => 2)
    };
    const effect = {
      context: {device: {canvasContext}},
      preRender: jest.fn((_opts?: unknown) => ({
        pixelSize: canvasContext.getPixelSize(),
        devicePixelRatio: canvasContext.getDevicePixelRatio()
      }))
    };
    alignCollisionFilterEffect(effect);

    expect(effect.preRender({viewports: [{width: 800}]})).toEqual({
      pixelSize: [1600, 1200],
      devicePixelRatio: 2
    });
  });

  test('only invalidates lastViewport when the drawing buffer size changes', () => {
    const {effect} = createEffect();
    alignCollisionFilterEffect(effect);

    effect.preRender({viewports: [{width: 540}]});
    effect.lastViewport = {id: 'current'};
    expect(effect.preRender({viewports: [{width: 540}]})).toMatchObject({
      lastViewport: {id: 'current'}
    });
  });

  test('binds a disabled shadow map only while the shadow module is installed', () => {
    const dummyCollisionMap = {id: 'dummy'};
    const effect: CollisionFilterEffectLike = {
      preRender: jest.fn(),
      // deck.gl creates the pass and the placeholder texture during setup.
      setup() {
        this.dummyCollisionMap = dummyCollisionMap;
        this.collisionFilterPass = {getShaderModuleProps: () => ({collision: {}})};
      }
    };
    alignCollisionFilterEffect(effect);
    effect.setup?.({});

    const getProps = (moduleProps: Record<string, unknown>) =>
      effect.collisionFilterPass?.getShaderModuleProps?.({}, [], moduleProps);
    expect(getProps({})).toEqual({collision: {}});
    expect(getProps({shadow: {shadowEnabled: true}})).toEqual({
      collision: {},
      shadow: {shadowEnabled: false, dummyShadowMap: dummyCollisionMap}
    });
  });
});

describe('collision pass on a terrain surface', () => {
  test('places labels where the terrain effect draws them', () => {
    const effect: CollisionFilterEffectLike = {
      preRender: jest.fn(),
      setup() {
        this.collisionFilterPass = {getShaderModuleProps: () => ({collision: {}})};
      }
    };
    alignCollisionFilterEffect(effect);
    effect.setup?.({});
    const terrain = {useTerrainHeightMap: true, dummyHeightMap: {id: 'dummy'}};
    const getLayer = (effects: unknown[]) => ({
      props: {operation: 'draw'},
      context: {deck: {effectManager: {getEffects: () => effects}}}
    });
    const getProps = (layer: unknown, moduleProps: Record<string, unknown>) =>
      effect.collisionFilterPass?.getShaderModuleProps?.(layer, [], moduleProps);

    const projected = getLayer([{id: 'terrain-effect', getShaderModuleProps: () => ({terrain})}]);
    expect(getProps(projected, {terrain: {}})).toEqual({collision: {}, terrain});
    // Without the module, or without its effect, nothing changes.
    expect(getProps(projected, {})).toEqual({collision: {}});
    expect(getProps(getLayer([]), {terrain: {}})).toEqual({collision: {}});
  });
});

describe('installCollisionFilterEffectAlignment', () => {
  test('wraps CollisionFilterEffect before Deck adds it as a default effect', () => {
    const added: unknown[] = [];
    const addDefaultEffect = jest.fn(
      (effect: {id?: string; preRender?: (opts?: unknown) => unknown}) => {
        added.push(effect.preRender?.());
      }
    );
    const deck: DeckLike = {
      _addDefaultEffect: addDefaultEffect
    };
    installCollisionFilterEffectAlignment(deck);

    const canvasContext = {
      getPixelSize: () => [100, 100] as [number, number],
      getDevicePixelRatio: () => 1,
      getDrawingBufferSize: () => [200, 200] as [number, number],
      cssToDeviceRatio: () => 2
    };
    const effect = {
      id: 'collision-filter-effect',
      context: {device: {canvasContext}},
      preRender: (_opts?: unknown) => String(canvasContext.getPixelSize())
    };

    deck._addDefaultEffect?.(effect);
    expect(added).toEqual(['200,200']);
    expect(deck.__keplerCollisionFilterAligned).toBe(true);

    installCollisionFilterEffectAlignment(deck);
    expect(addDefaultEffect).toHaveBeenCalledTimes(1);
  });

  test('does not wrap unrelated default effects', () => {
    const lighting = {id: 'lighting', preRender: jest.fn()};
    const deck: DeckLike = {
      _addDefaultEffect: jest.fn()
    };
    installCollisionFilterEffectAlignment(deck);
    deck._addDefaultEffect?.(lighting);
    expect(lighting.preRender.mock.calls.length).toBe(0);
  });
});

describe('snapCollisionModuleFade', () => {
  const positionHook = 'vs:DECKGL_FILTER_GL_POSITION';

  test('appends binary fade snapping to the collision module inject', () => {
    const shaders = snapCollisionModuleFade({
      modules: [
        {
          name: 'collision',
          inject: {[positionHook]: 'collision_fade = collision_isVisible(tex, color);'}
        }
      ]
    });
    const collision = shaders.modules?.find(
      (module: {name: string}) => module.name === 'collision'
    );
    expect(collision.inject[positionHook]).toContain('collision_isVisible');
    expect(collision.inject[positionHook]).toContain('collision_fade < 0.5');
    expect(shaders.inject).toBeUndefined();
  });

  test('looks lifted labels up where the collision map has them', () => {
    // The real shader, so that a deck.gl update that changes the line is noticed.
    const {modules} = CollisionFilterExtension.prototype.getShaders.call({} as any) as any;
    const collision = snapCollisionModuleFade({modules}).modules?.find(
      (module: {name: string}) => module.name === 'collision'
    );
    const code = collision.inject[positionHook];
    const lift = code.indexOf('collision_common_position.z +=');
    expect(lift).toBeGreaterThan(code.indexOf('#ifdef MODULE_TERRAIN'));
    expect(lift).toBeLessThan(code.indexOf('collision_getCoords(collision_common_position)'));
  });

  test('does not produce an object inject that deck.gl would stringify as [object Object]', () => {
    const shaders = snapCollisionModuleFade({
      modules: [{name: 'collision', inject: {[positionHook]: 'base();'}}]
    });
    const globeInject = 'if (project.projectionMode == PROJECTION_MODE_GLOBE) {}';
    const merged = (globeInject || '') + (shaders.inject?.[positionHook] || '');
    expect(merged).not.toContain('[object Object]');
    expect(merged).toContain('PROJECTION_MODE_GLOBE');
  });
});
