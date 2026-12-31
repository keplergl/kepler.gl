// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {assembleGLSLShaderPair, type ShaderModule} from '@luma.gl/shadertools';
import {spawnSync} from 'child_process';
import {getRasterPipeline} from './raster-pipeline';
import * as webgl from './webgl';

const {
  colormap,
  combineBandsFloat,
  combineBandsInt,
  combineBandsUint,
  filter,
  gammaContrast,
  linearRescale,
  maskUint,
  normalizedDifference,
  rawBandThreshold,
  saturation,
  sigmoidalContrast
} = webgl;

// Stands in for deck.gl's shadow module: same hook, default order, registered first.
const shadowLike = {
  name: 'shadowLike',
  fs: 'const vec4 shade = vec4(0.5);',
  inject: {'fs:DECKGL_FILTER_COLOR': 'color *= shade;'}
};

function assemble(modules: Parameters<typeof getRasterPipeline>[0]) {
  return assembleGLSLShaderPair({
    platformInfo: {
      type: 'webgl' as const,
      shaderLanguage: 'glsl' as const,
      shaderLanguageVersion: 300 as const,
      gpu: 'test',
      features: new Set<string>()
    },
    vs: '#version 300 es\nout vec2 uv;\nvoid main() {uv = vec2(0.5); gl_Position = vec4(0.0);}',
    fs: `#version 300 es
      precision highp float;
      in vec2 uv;
      out vec4 fragColor;
      void main() {
        geometry.uv = uv;
        vec4 color = vec4(0.0);
        DECKGL_FILTER_COLOR(color, geometry);
        fragColor = color;
      }`,
    modules: [
      {name: 'geometry', fs: 'struct FragmentGeometry {vec2 uv;} geometry;'},
      shadowLike,
      ...getRasterPipeline(modules, {}).map(step => step.module)
    ] as ShaderModule[],
    hookFunctions: ['fs:DECKGL_FILTER_COLOR(inout vec4 color, FragmentGeometry geometry)']
  });
}

const PIPELINES = {
  // The longest single-band chain a user can configure.
  single: [
    maskUint,
    rawBandThreshold,
    linearRescale,
    gammaContrast,
    sigmoidalContrast,
    saturation,
    colormap
  ],
  index: [maskUint, normalizedDifference, filter, colormap]
};

test('runs the pipeline before the shadow filter, which would otherwise be overwritten', () => {
  const {fs} = assemble([combineBandsUint, linearRescale]);
  expect(fs.indexOf('color = vec4(image.rgb, 1.0)')).toBeGreaterThan(-1);
  expect(fs.indexOf('color = vec4(image.rgb, 1.0)')).toBeLessThan(fs.indexOf('color *= shade'));
});

test('passes styling through the shared uniform block and textures as bindings', () => {
  const [red, mask] = [{id: 'red'}, {id: 'mask'}];
  const [uniforms, pipeline] = getRasterPipeline([combineBandsUint, maskUint, linearRescale], {
    imageBands: [red],
    imageMask: mask,
    maskKeepMin: 1,
    linearRescaleScaler: 0.5,
    linearRescaleOffset: 0.25
  });
  expect(uniforms.props).toMatchObject({
    mask_keepMin: 1,
    linear_rescale_scaler: 0.5,
    linear_rescale_offset: 0.25
  });
  expect(pipeline.props).toMatchObject({bitmapTextureR: red, bitmapTextureMask: mask});
});

test('names the pipeline after its steps, so that a styling change recompiles the shader', () => {
  const name = (modules: Parameters<typeof getRasterPipeline>[0]) =>
    getRasterPipeline(modules, {})[1].module.name;
  expect(name([combineBandsUint, linearRescale])).toBe(name([combineBandsUint, linearRescale]));
  expect(name([combineBandsUint, linearRescale])).not.toBe(
    name([combineBandsFloat, linearRescale])
  );
});

test('every pipeline compiles in WebGL2 and uses one uniform block', () => {
  const sources = Object.values(PIPELINES).flatMap(steps =>
    [combineBandsFloat, combineBandsUint, combineBandsInt].map(bands => assemble([bands, ...steps]))
  );
  // Match the other shader tests: isolate native GL cleanup from Jest's GC.
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      `
        const sources = JSON.parse(require('fs').readFileSync(0, 'utf8'));
        const gl = require('gl')(1, 1, {createWebGL2Context: true});
        if (!gl) throw new Error('Could not create a WebGL2 context');
        const blocks = sources.map(({vs, fs}) => {
          const program = gl.createProgram();
          for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
              throw new Error(gl.getShaderInfoLog(shader) || 'Shader compilation failed');
            }
            gl.attachShader(program, shader);
          }
          gl.linkProgram(program);
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program) || 'Shader linking failed');
          }
          return (fs.match(/^uniform \\w+ \\{/gm) || []).length;
        });
        process.stdout.write(JSON.stringify(blocks));
        gl.getExtension('STACKGL_destroy_context').destroy();
      `
    ],
    {input: JSON.stringify(sources), encoding: 'utf8', timeout: 30000}
  );
  expect({status: result.status, stderr: result.stderr}).toEqual({status: 0, stderr: ''});
  expect(JSON.parse(result.stdout)).toEqual(sources.map(() => 1));
});
