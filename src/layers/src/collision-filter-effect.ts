// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getTerrainPassProps} from '@kepler.gl/utils';

/**
 * Video export (hubble) mutates window.devicePixelRatio so MapLibre/deck draw
 * at the output resolution into a small CSS preview. CollisionFilterEffect
 * still sizes its FBO from luma's CSS pixel size and projects with
 * window.devicePixelRatio, so the collision pass only fills the top-left of
 * the texture and every other label is culled.
 *
 * Same class of mismatch as alignExportShadowPass: size the collision map
 * from the live GL buffer and project with drawingBuffer / viewport CSS.
 */

const COLLISION_ANCHOR =
  'vec4 collision_common_position = project_position(vec4(geometry.worldPosition, 1.0));';

/**
 * Look a label up in the collision map where the map has it. The terrain module lifts labels onto
 * the surface and keeps the position from before that in commonPos. luma.gl defines MODULE_TERRAIN
 * only in shaders with that module.
 */
const LIFTED_COLLISION_ANCHOR = `${COLLISION_ANCHOR}
#ifdef MODULE_TERRAIN
    collision_common_position.z += geometry.position.z - commonPos.z;
#endif
`;

/**
 * Append binary fade snapping to the collision shader *module* inject.
 *
 * Do not put an `{order, injection}` object on the extension's own `inject` map.
 * deck.gl mergeShaders concatenates injects with `+`, so an object becomes
 * `[object Object]` in GLSL (`'[' : syntax error`) when another layer (globe
 * back-face cull) already injected a string at the same hook.
 */
export function snapCollisionModuleFade(shaders: {modules?: any[]; inject?: any} = {}): {
  modules?: any[];
  inject?: any;
} {
  const positionHook = 'vs:DECKGL_FILTER_GL_POSITION';
  const modules = (shaders.modules || []).map((module: any) => {
    if (module?.name !== 'collision') {
      return module;
    }
    const baseInject = module.inject?.[positionHook];
    const baseInjectCode =
      typeof baseInject === 'string' ? baseInject : baseInject?.injection || '';
    return {
      ...module,
      inject: {
        ...module.inject,
        [positionHook]: `${baseInjectCode.replace(COLLISION_ANCHOR, LIFTED_COLLISION_ANCHOR)}
  if (collision.enabled) {
    if (collision_fade < 0.5) {
      collision_fade = 0.0;
      position = vec4(0.0, 0.0, 2.0, 1.0);
    } else {
      collision_fade = 1.0;
    }
  }`
      }
    };
  });
  return {...shaders, modules};
}

export type CollisionFilterEffectLike = {
  id?: string;
  preRender?: (opts?: unknown) => unknown;
  lastViewport?: unknown;
  context?: {device?: CanvasDevice};
  setup?: (context: any) => void;
  dummyCollisionMap?: unknown;
  collisionFilterPass?: {
    device?: CanvasDevice;
    getShaderModuleProps?: (
      layer: any,
      effects: any,
      moduleProps: Record<string, unknown>
    ) => Record<string, unknown>;
  };
};

type CanvasDevice = {
  gl?: {
    drawingBufferWidth?: number;
    drawingBufferHeight?: number;
  };
  canvasContext?: {
    getPixelSize?: () => [number, number];
    getDevicePixelRatio?: () => number;
    getDrawingBufferSize?: () => [number, number];
    cssToDeviceRatio?: () => number;
  };
};

export type DeckLike = {
  __keplerCollisionFilterAligned?: boolean;
  _addDefaultEffect?: (effect: CollisionFilterEffectLike) => void;
};

function getCanvasDevice(effect: CollisionFilterEffectLike): CanvasDevice | undefined {
  return effect.context?.device || effect.collisionFilterPass?.device;
}

/**
 * LightingEffect installs the shadow module on every layer, but the collision
 * pass provides no shadow maps, so luma.gl reports missing shadow bindings.
 * Bind the placeholder texture and turn shading off: this pass writes picking
 * colors, which shadows must not change. The terrain module needs its texture too, and labels must
 * collide where they are drawn: on the surface.
 */
function bindModuleTextures(effect: CollisionFilterEffectLike): void {
  const setup = effect.setup?.bind(effect);
  if (!setup) {
    return;
  }

  effect.setup = context => {
    setup(context);
    const pass = effect.collisionFilterPass;
    const getShaderModuleProps = pass?.getShaderModuleProps?.bind(pass);
    if (!pass || !getShaderModuleProps) {
      return;
    }
    pass.getShaderModuleProps = (layer, effects, moduleProps) => {
      const props = {
        ...getShaderModuleProps(layer, effects, moduleProps),
        ...getTerrainPassProps(layer, moduleProps)
      };
      return moduleProps.shadow
        ? {...props, shadow: {shadowEnabled: false, dummyShadowMap: effect.dummyCollisionMap}}
        : props;
    };
  };
}

/**
 * Wrap CollisionFilterEffect.preRender so the collision FBO matches the color
 * pass during high-DPI / video-export canvas scaling.
 */
export function alignCollisionFilterEffect(effect: CollisionFilterEffectLike): void {
  const preRender = effect.preRender?.bind(effect);
  if (!preRender) {
    return;
  }

  bindModuleTextures(effect);

  let lastBufferKey = '';

  effect.preRender = function alignedCollisionPreRender(
    this: CollisionFilterEffectLike,
    opts: any
  ) {
    const device = getCanvasDevice(this);
    const canvasContext = device?.canvasContext;
    if (!canvasContext) {
      return preRender(opts);
    }

    const gl = device?.gl;
    const drawingBuffer = canvasContext.getDrawingBufferSize?.();
    const width = gl?.drawingBufferWidth || drawingBuffer?.[0];
    const height = gl?.drawingBufferHeight || drawingBuffer?.[1];
    const viewportWidth = opts?.viewports?.[0]?.width;

    const prevGetPixelSize = canvasContext.getPixelSize;
    const prevGetDevicePixelRatio = canvasContext.getDevicePixelRatio;

    if (width && height) {
      canvasContext.getPixelSize = () => [width, height];
      canvasContext.getDevicePixelRatio = () =>
        viewportWidth ? width / viewportWidth : canvasContext.cssToDeviceRatio?.() ?? 1;
    } else {
      canvasContext.getPixelSize = () => canvasContext.getDrawingBufferSize?.() ?? [1, 1];
      canvasContext.getDevicePixelRatio = () => canvasContext.cssToDeviceRatio?.() ?? 1;
    }

    const bufferKey = `${width || 0}x${height || 0}`;
    if (bufferKey !== lastBufferKey) {
      lastBufferKey = bufferKey;
      // CollisionFilterEffect skips redraw when only the FBO size changes
      // (visgl/deck.gl#10333). Force a new collision pass after resize.
      this.lastViewport = undefined;
    }

    try {
      return preRender(opts);
    } finally {
      canvasContext.getPixelSize = prevGetPixelSize;
      canvasContext.getDevicePixelRatio = prevGetDevicePixelRatio;
    }
  };
}

/**
 * CollisionFilterExtension adds CollisionFilterEffect via Deck._addDefaultEffect.
 * Wrap that once per Deck so the instance is aligned before setup().
 */
export function installCollisionFilterEffectAlignment(deck?: DeckLike | null): void {
  if (
    !deck ||
    deck.__keplerCollisionFilterAligned ||
    typeof deck._addDefaultEffect !== 'function'
  ) {
    return;
  }

  deck.__keplerCollisionFilterAligned = true;
  const addDefaultEffect = deck._addDefaultEffect.bind(deck);
  deck._addDefaultEffect = (effect: CollisionFilterEffectLike) => {
    if (effect?.id === 'collision-filter-effect') {
      alignCollisionFilterEffect(effect);
    }
    return addDefaultEffect(effect);
  };
}
