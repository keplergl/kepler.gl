// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LightingEffect, shadow} from '@deck.gl/core';
import type {Framebuffer, Texture} from '@luma.gl/core';
import type {ShaderModule} from '@luma.gl/shadertools';
import {EDITOR_LAYER_ID, SHADOW_MAP_RESOLUTIONS} from '@kepler.gl/constants';
import {patchTileViewportIds} from './tile-viewport-fix';

// A plain LightingEffect() — its constructor calls _applyDefaultLights()
// which populates the same default lights that deck.gl's EffectManager
// uses internally. This is used to restore the original shading.
const DEFAULT_LIGHTING_EFFECT = new LightingEffect();

/**
 * Exposes private members of LightingEffect that we need to access.
 * These are runtime-accessible but TypeScript marks them as private.
 */
interface LightingEffectPrivate {
  shadow: boolean;
  shadowPasses: {
    delete(): void;
    render(params: Record<string, unknown>): void;
    getLayerParameters: (
      layer: unknown,
      layerIndex: number,
      viewport: unknown
    ) => Record<string, unknown>;
  }[];
  dummyShadowMap: Texture | null;
  _createShadowPasses(device: unknown): void;
}

// WebGL applies GL-style depthTest/depthMask; deck.gl's ShadowPass only sets
// depthWriteEnabled. Disable polygonOffset so a later ground plane is not
// pulled toward the sun and cannot overwrite building walls in the shadow map.
const SHADOW_PASS_DEPTH_PARAMETERS = {
  depthTest: true,
  depthMask: true,
  polygonOffsetFill: false,
  polygonOffset: [0, 0]
};

export function patchShadowPassDepth(pass: {
  getLayerParameters: (
    layer: unknown,
    layerIndex: number,
    viewport: unknown
  ) => Record<string, unknown>;
}) {
  const originalGetLayerParameters = pass.getLayerParameters.bind(pass);
  pass.getLayerParameters = (layer, layerIndex, viewport) => ({
    ...originalGetLayerParameters(layer, layerIndex, viewport),
    ...SHADOW_PASS_DEPTH_PARAMETERS
  });
}

// deck.gl does not export its PROJECTION_MODE constants.
const PROJECTION_MODE_WEB_MERCATOR = 1;

/** Extended shadow module props with our custom field. */
interface CustomShadowProps {
  outputUniformShadow?: boolean;
  useSimplePhong?: boolean;
  dummyShadowMap?: Texture | null;
  project?: {coordinateSystem?: string; viewport?: {projectionMode?: number}};
  [key: string]: unknown;
}

/**
 * ShadowPass exclusively owns its attachments, but passes them to luma as
 * external textures. In luma 9.4.2 framebuffer.resize tracks the replacement
 * color view, not its texture. A quality toggle otherwise leaks that texture.
 */
function ownShadowAttachments(fbo: Framebuffer): void {
  const getTextures = () => {
    const color = fbo.colorAttachments[0]?.texture;
    const depth = fbo.depthStencilAttachment?.texture;
    return [color, depth].filter((texture): texture is Texture => Boolean(texture));
  };
  for (const texture of getTextures()) fbo.attachResource(texture);

  const resize = fbo.resize.bind(fbo);
  fbo.resize = (size?: {width: number; height: number} | [number, number]) => {
    const previous = getTextures();
    try {
      if (Array.isArray(size)) resize(size);
      else if (size) resize(size);
      else resize();
    } finally {
      const current = getTextures();
      for (const texture of previous) {
        if (!current.includes(texture)) {
          fbo.destroyAttachedResource(texture);
        }
      }
      for (const texture of current) fbo.attachResource(texture);
    }
  };
}

/**
 * Video export shares MapLibre's canvas. Luma's cssToDeviceRatio() can lag that
 * bitmap, so ShadowPass draws into a corner of its FBO and the rest samples as
 * fully shadowed. For the shadow pass only, read the live GL buffer; restore
 * afterward so the color pass / basemap stay aligned.
 */
export function alignExportShadowPass(
  shadowPass: any,
  isExportMode: () => boolean,
  getResolution: () => number = () => SHADOW_MAP_RESOLUTIONS.auto
): void {
  const render = shadowPass.render.bind(shadowPass);
  let ownsAttachments = false;
  shadowPass.render = params => {
    if (!isExportMode()) {
      const scale = getResolution();
      if (scale !== SHADOW_MAP_RESOLUTIONS.low && scale !== SHADOW_MAP_RESOLUTIONS.high) {
        return render(params);
      }

      const {device} = shadowPass;
      const canvasContext = device?.canvasContext;
      const viewport = params?.viewports?.[0];
      if (
        device?.type !== 'webgl' ||
        !canvasContext ||
        params.viewports.length !== 1 ||
        !viewport?.width ||
        !viewport.height ||
        viewport.x ||
        viewport.y
      ) {
        return render(params);
      }

      const prevSize = canvasContext.getDrawingBufferSize;
      const prevRatio = canvasContext.cssToDeviceRatio;
      const ratio = prevRatio.call(canvasContext);
      const {width, height} = viewport;
      if (
        !Number.isFinite(ratio) ||
        ratio <= 0 ||
        width * ratio * scale < 1 ||
        height * ratio * scale < 1
      ) {
        return render(params);
      }
      // Never increase to more than ~48 MiB of raw RGBA8 + depth16 per map.
      // If Auto already exceeds the bound, High must not reduce its quality.
      const limit = Math.min(device.limits?.maxTextureDimension2D ?? 4096, 4096);
      const maxRatio = Math.min(limit / width, limit / height, Math.sqrt(8e6 / (width * height)));
      const scaledRatio =
        scale === SHADOW_MAP_RESOLUTIONS.high
          ? Math.max(ratio, Math.min(ratio * scale, maxRatio))
          : ratio * scale;
      if (!Number.isFinite(scaledRatio) || scaledRatio === ratio) return render(params);

      if (!ownsAttachments && shadowPass.fbo) {
        ownShadowAttachments(shadowPass.fbo);
        ownsAttachments = true;
      }

      // ShadowPass and LayersPass must see the same ratio: one allocates the
      // texture, the other scales its viewport. Color and picking keep Auto.
      canvasContext.getDrawingBufferSize = () => [
        Math.floor(width * scaledRatio),
        Math.floor(height * scaledRatio)
      ];
      canvasContext.cssToDeviceRatio = () => scaledRatio;
      try {
        return render(params);
      } finally {
        canvasContext.getDrawingBufferSize = prevSize;
        canvasContext.cssToDeviceRatio = prevRatio;
      }
    }

    const gl = shadowPass.device?.gl;
    const canvasContext = shadowPass.device?.canvasContext;
    const viewport = params?.viewports?.[0];
    const width = gl?.drawingBufferWidth;
    const height = gl?.drawingBufferHeight;
    if (!gl || !canvasContext || !viewport?.width || !width || !height) {
      return render(params);
    }

    const prevSize = canvasContext.getDrawingBufferSize;
    const prevRatio = canvasContext.cssToDeviceRatio;
    const prevDepth = gl.getParameter?.(gl.DEPTH_RANGE ?? 0x0b70);
    canvasContext.getDrawingBufferSize = () => [width, height];
    canvasContext.cssToDeviceRatio = () => width / viewport.width;
    gl.depthRange?.(0, 1);
    try {
      return render(params);
    } finally {
      canvasContext.getDrawingBufferSize = prevSize;
      canvasContext.cssToDeviceRatio = prevRatio;
      if (prevDepth) gl.depthRange?.(prevDepth[0], prevDepth[1]);
    }
  };
}

/**
 * Insert text before a target string in shader source.
 */
function insertBefore(source: string, target: string, textToInsert: string): string {
  const at = source.indexOf(target);
  if (at < 0) return source;
  return source.slice(0, at) + textToInsert + source.slice(at);
}

/**
 * Below zoom 12 deck.gl passes common-space positions to the shader without an offset for both
 * `lnglat` and `cartesian` layers, but its shadow module only expects that for `lnglat`. A
 * `cartesian` layer (raster tiles read directly from a COG) then lands in the wrong place in the
 * shadow map and is shaded entirely.
 */
function withShadowCoordinateSystem(opts: CustomShadowProps): CustomShadowProps {
  const {project} = opts;
  return project?.coordinateSystem === 'cartesian' &&
    project.viewport?.projectionMode === PROJECTION_MODE_WEB_MERCATOR
    ? {...opts, project: {...project, coordinateSystem: 'lnglat'}}
    : opts;
}

/**
 * Create a patched shadow module that adds:
 * - `outputUniformShadow`: when true, shadow_getShadowWeight returns 1.0
 *   (full uniform shadow) instead of sampling the shadow map.
 * - `useSimplePhong`: when true, replaces PBR lighting with simple
 *   Lambertian diffuse (ambient + NdotL) for 3D tile layers, avoiding
 *   the PBR microfacet specular artifacts on flat surfaces.
 *
 * Also fixes the vertex injection to be a no-op when shadows are disabled,
 * preventing position corruption in billboard layers (e.g. the editor layer).
 */
function createCustomShadowModule(): ShaderModule | null {
  if (!shadow) return null;

  const mod = {...shadow} as Record<string, any>;

  const uboField = '  float outputUniformShadow;\n  float useSimplePhong;\n';
  mod.vs = insertBefore(mod.vs, '} shadow;', uboField);
  mod.fs = insertBefore(mod.fs, '} shadow;', uboField);

  // Add a varying to carry the common-space position for simple phong normals.
  mod.vs = `out vec3 custom_vWorldPos;\n${mod.vs}`;
  mod.fs = `in vec3 custom_vWorldPos;\n${mod.fs}`;

  mod.fs = insertBefore(
    mod.fs,
    'vec4 rgbaDepth = texture(shadowMap, position.xy);',
    'if (shadow.outputUniformShadow > 0.5) return 1.0;\n  '
  );

  // Patch the VS so the fallback returns the caller's position instead of
  // gl_Position (which is uninitialised when the hook fires in billboard
  // layers like PathLayer / the editor polygon tool).
  mod.vs = mod.vs
    .replace(
      'vec4 shadow_setVertexPosition(vec4 position_commonspace)',
      'vec4 shadow_setVertexPosition(vec4 position_commonspace, vec4 currentPosition)'
    )
    .replace(/return gl_Position;\s*\}/, 'return currentPosition;\n}');

  mod.inject = {
    ...shadow.inject,
    'vs:DECKGL_FILTER_GL_POSITION': `
    position = shadow_setVertexPosition(geometry.position, position);
    custom_vWorldPos = geometry.position.xyz;
    `,
    'fs:DECKGL_FILTER_COLOR': `
    #ifdef LIGHTING_FRAGMENT
    if (shadow.useSimplePhong > 0.5) {
      vec3 spDx = dFdx(custom_vWorldPos);
      vec3 spDy = dFdy(custom_vWorldPos);
      vec3 spN = normalize(cross(spDx, spDy));
      vec3 spLit = lighting.ambientColor;
      for (int i = 0; i < 3; i++) {
        if (i >= lighting.directionalLightCount) break;
        vec3 spDir = lighting_getDirectionalLight(i).direction;
        float spNdotL = max(dot(spN, -normalize(spDir)), 0.0);
        spLit += lighting_getDirectionalLight(i).color * spNdotL;
      }
      color.rgb *= spLit;
    }
    #endif
    color = shadow_filterShadowColor(color);
    `
  };

  mod.uniformTypes = {
    ...shadow.uniformTypes,
    outputUniformShadow: 'f32',
    useSimplePhong: 'f32'
  };

  const originalGetUniforms = shadow.getUniforms as (
    opts: Record<string, unknown>,
    prevUniforms: Record<string, unknown>
  ) => Record<string, unknown>;
  mod.getUniforms = (opts: CustomShadowProps = {}, context = {}) => {
    const u = originalGetUniforms(withShadowCoordinateSystem(opts), context);
    u.outputUniformShadow = opts.outputUniformShadow ? 1.0 : 0.0;
    u.useSimplePhong = opts.useSimplePhong ? 1.0 : 0.0;
    return u;
  };

  return mod as unknown as ShaderModule;
}

const CustomShadowModule = createCustomShadowModule();

// deck.gl picking injects at order 99 and blends highlightColor over the
// fragment. In the shadow pass that overwrites encoded depth, so a hovered
// extruded feature stops casting a shadow. Re-encode after picking.
// Color-pass highlight compositing is unchanged (shadow still runs first).
const PICKING_FILTER_COLOR_ORDER = 99;

export const shadowMapHoverFixModule = {
  name: 'shadow-map-hover-fix',
  inject: {
    'fs:DECKGL_FILTER_COLOR': {
      order: PICKING_FILTER_COLOR_ORDER + 1,
      injection: `
  if (shadow.drawShadowMap) {
    color = shadow_filterShadowColor(color);
  }
      `
    }
  }
} as unknown as ShaderModule;

/**
 * Detect layers that use the PBR shader module (3D tile sublayers:
 * ScenegraphLayer sets `_lighting: 'pbr'`, SimpleMeshLayer sets `pbrMaterial`).
 */
function isPbrLayer(layer: any): boolean {
  return layer.props?._lighting === 'pbr' || layer.props?.pbrMaterial !== undefined;
}

/**
 * Custom LightingEffect for kepler.gl.
 *
 * Extends deck.gl's LightingEffect with:
 * - A patched shadow module with `outputUniformShadow` for uniform shadow
 *   during nighttime (avoids partial shadows from below).
 * - Simple phong replacement for PBR layers (avoids microfacet specular).
 * - Shadow-map depth re-encoded after picking highlight so hovered extruded
 *   features still cast shadows.
 * - getShaderModuleProps override that always provides dummyShadowMap
 *   to prevent "Bad texture binding" errors when shadows are disabled.
 */
class CustomDeckLightingEffect extends LightingEffect {
  // Picking still needs the sampler bindings for the installed shadow shader.
  useInPicking = true;
  outputUniformShadow: boolean;
  isExportMode: boolean;
  shadowMapResolution: number;
  private isPicking = false;

  private get _private(): LightingEffectPrivate {
    return this as unknown as LightingEffectPrivate;
  }

  constructor(props) {
    super(props);
    this.outputUniformShadow = false;
    this.isExportMode = false;
    this.shadowMapResolution = SHADOW_MAP_RESOLUTIONS.auto;
  }

  setup(context) {
    this.context = context;
    const {device, deck} = context;
    if (this._private.shadow && !this._private.dummyShadowMap) {
      this._private._createShadowPasses(device);
      for (const shadowPass of this._private.shadowPasses) {
        patchShadowPassDepth(shadowPass);
        alignExportShadowPass(
          shadowPass,
          () => this.isExportMode,
          () => this.shadowMapResolution
        );
      }
      deck._addDefaultShaderModule(CustomShadowModule || shadow);
      deck._addDefaultShaderModule(shadowMapHoverFixModule);
      this._private.dummyShadowMap = device.createTexture({width: 1, height: 1});
    }
  }

  preRender(opts) {
    // Effects resolve their props before deck sets the picking shader flag.
    this.isPicking = Boolean(opts.isPicking);
    if (this.isPicking || !this._private.shadow) return;

    // kepler turns shadows on by setting `shadow` directly (updateEffect in
    // effect-utils), not through setProps, so deck.gl does not call setup()
    // again. An effect set up while its shadows were off (a map loaded with
    // Light & Shadow disabled) has no shadow passes and no shadow module:
    // create them now. deck.gl rebuilds the layers with the module next frame.
    if (!this._private.dummyShadowMap && this.context) {
      this.setup(this.context);
    }

    // Filter editor layers out of the shadow pass so they don't cast shadows.
    const originalLayers = opts.layers;
    opts.layers = originalLayers.filter(l => !l.id.startsWith(EDITOR_LAYER_ID));

    let unpatch: (() => void) | undefined;
    if (this.isExportMode) {
      unpatch = patchTileViewportIds(opts);
    }

    super.preRender(opts);

    unpatch?.();

    opts.layers = originalLayers;
  }

  cleanup(context) {
    for (const shadowPass of this._private.shadowPasses) {
      shadowPass.delete();
    }
    this._private.shadowPasses.length = 0;
    if (this._private.dummyShadowMap) {
      this._private.dummyShadowMap.destroy();
      this._private.dummyShadowMap = null;
      context.deck._removeDefaultShaderModule(CustomShadowModule || shadow);
      context.deck._removeDefaultShaderModule(shadowMapHoverFixModule);
    }
  }

  getShaderModuleProps(layer, otherShaderModuleProps) {
    // Picking and editor layers need sampler bindings without shadow calculations.
    if (this.isPicking || layer.id.startsWith(EDITOR_LAYER_ID)) {
      return {
        shadow: {
          shadowEnabled: false,
          dummyShadowMap: this._private.dummyShadowMap
        },
        lighting: {enabled: false},
        pbrMaterial: {unlit: 1},
        phongMaterial: null,
        gouraudMaterial: null
      } as unknown as ReturnType<LightingEffect['getShaderModuleProps']>;
    }

    // When the effect is disabled (ghost kept alive to preserve the shadow
    // shader module), delegate to a default LightingEffect so phong/gouraud
    // layers get the same shading they had before the effect was ever added.
    if (!this._private.shadow) {
      const defaults = DEFAULT_LIGHTING_EFFECT.getShaderModuleProps(layer, otherShaderModuleProps);
      return {
        ...defaults,
        shadow: {
          shadowEnabled: false,
          dummyShadowMap: this._private.dummyShadowMap
        },
        pbrMaterial: {unlit: 1}
      } as unknown as ReturnType<LightingEffect['getShaderModuleProps']>;
    }

    const props = super.getShaderModuleProps(layer, otherShaderModuleProps);

    if (
      props.shadow &&
      !(props.shadow as CustomShadowProps).dummyShadowMap &&
      this._private.dummyShadowMap
    ) {
      (props.shadow as CustomShadowProps).dummyShadowMap = this._private.dummyShadowMap;
    }

    if (props.shadow) {
      (props.shadow as CustomShadowProps).outputUniformShadow = this.outputUniformShadow;
    }

    if (isPbrLayer(layer)) {
      // PBR layers: disable PBR lighting (unlit=1 → outputs base texture color),
      // keep directional lights in the lighting uniforms, and enable our simple
      // phong replacement in the DECKGL_FILTER_COLOR hook. This gives us
      // ambient + NdotL diffuse without PBR microfacet specular artifacts.
      // Light direction is sky→surface (deck.gl convention), negated in GLSL.
      (props as any).pbrMaterial = {unlit: 1};
      if (props.shadow) {
        (props.shadow as CustomShadowProps).useSimplePhong = true;
      }
      return props;
    }

    (props as any).pbrMaterial = {unlit: 0};

    return props;
  }
}

export default CustomDeckLightingEffect;
