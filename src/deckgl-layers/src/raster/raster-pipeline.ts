// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Texture} from '@luma.gl/core';

import {loadImages} from './images';
import {prepareLumaModules} from './raster-layer/raster-layer-shaders';
import {rasterProcessingUniforms} from './raster-processing-uniforms';
import type {ImageInput, ImageState} from './types';
import {applyModuleUniforms} from './util';
import type {ShaderModule} from './webgl/types';

/**
 * One step of a `@developmentseed/deck.gl-raster` render pipeline. Declared here so this
 * package does not depend on that ESM-only library.
 */
export type RasterPipelineStep = {
  module: any;
  props?: Record<string, any>;
};

const CREATE_COLOR = 'fs:DECKGL_CREATE_COLOR';
const MUTATE_COLOR = 'fs:DECKGL_MUTATE_COLOR';
const FILTER_COLOR = 'fs:DECKGL_FILTER_COLOR';

/**
 * The pipeline replaces the layer's color, so it must run before every other
 * DECKGL_FILTER_COLOR injection (shadow, picking). Those use order 0 and above.
 */
const PIPELINE_ORDER = -10;

/** Precision is declared once for the combined source. */
const PRECISION_STATEMENT = /^\s*precision\s+\w+\s+\w+\s*;\s*$/gm;

const pipelineModules = new Map<string, RasterPipelineStep['module']>();

/**
 * Join kepler's raster modules into one shader module. deck.gl-raster has a single color hook
 * and the raster modules share GLSL locals (`image`, `rawBands`), so they are emitted in one scope.
 */
function getPipelineModule(modules: ShaderModule[], variant: string): RasterPipelineStep['module'] {
  // deck.gl-raster recompiles only when a module name changes.
  const name = ['keplerRaster', ...modules.map(mod => mod.name), variant].filter(Boolean).join('-');
  const cached = pipelineModules.get(name);
  if (cached) {
    return cached;
  }

  const prepared = prepareLumaModules(modules);
  const defines: string[] = [];
  const declarations: string[] = [];
  const create: string[] = [];
  const mutate: string[] = [];

  for (const mod of prepared) {
    // Each module picks its sampler type with the same macro, so scope it to that module.
    const {SAMPLER_TYPE, ...shared} = mod.defines || {};
    for (const [key, value] of Object.entries(shared)) {
      defines.push(`#define ${key} ${value}`);
    }
    declarations.push(
      '#undef SAMPLER_TYPE',
      ...(SAMPLER_TYPE ? [`#define SAMPLER_TYPE ${SAMPLER_TYPE}`] : []),
      mod.fs.replace(PRECISION_STATEMENT, '')
    );
    create.push(mod.inject?.[CREATE_COLOR] || '');
    mutate.push(mod.inject?.[MUTATE_COLOR] || '');
  }

  const module = {
    name,
    fs: [
      'precision highp usampler2D;',
      'precision highp isampler2D;',
      ...defines,
      ...declarations
    ].join('\n'),
    inject: {
      [FILTER_COLOR]: {
        order: PIPELINE_ORDER,
        injection: `{
  vec4 image = vec4(0.0);
  vec2 coord = geometry.uv;
${create.join('\n')}
${mutate.join('\n')}
  color = vec4(image.rgb, 1.0);
}`
      }
    }
  };
  pipelineModules.set(name, module);
  return module;
}

/**
 * Express kepler's raster styling as a `deck.gl-raster` render pipeline. It reuses the GLSL and the
 * shared uniform block of `RasterLayer`, so both renderers produce the same colors.
 * @param modules raster shader modules, in drawing order
 * @param moduleProps props of those modules, including their uploaded textures
 * @param variant changing it recompiles the shader, for changes outside of the pipeline
 */
export function getRasterPipeline(
  modules: ShaderModule[],
  moduleProps: Record<string, unknown>,
  variant = ''
): RasterPipelineStep[] {
  const inputs: {
    moduleUniforms: Record<string, Record<string, unknown>>;
    moduleBindings: Record<string, Record<string, unknown>>;
  } = {moduleUniforms: {}, moduleBindings: {}};
  applyModuleUniforms(inputs, modules, moduleProps);

  return [
    {module: rasterProcessingUniforms, props: inputs.moduleUniforms.rasterProcessing || {}},
    {
      module: getPipelineModule(modules, variant),
      props: Object.assign({}, ...Object.values(inputs.moduleBindings))
    }
  ];
}

type Device = Texture['device'];

/** Upload raster images. The caller owns the textures and must destroy them. */
export function createRasterTextures(device: Device, imagesData: ImageInput): ImageState | null {
  const {images, hasPendingUploads} = loadImages({
    gl: (device as any).gl,
    device: device as any,
    images: {},
    imagesData,
    oldImagesData: {}
  });
  if (hasPendingUploads) {
    destroyRasterTextures(images);
    return null;
  }
  return images;
}

export function destroyRasterTextures(images: ImageState | null | undefined): void {
  for (const image of Object.values(images || {})) {
    for (const texture of (Array.isArray(image) ? image : [image]) as Texture[]) {
      texture?.destroy();
    }
  }
}
