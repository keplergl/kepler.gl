// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Viewport, WebMercatorViewport} from '@deck.gl/core';

function clipPosition(view: Viewport, [x, y, z]: number[]) {
  const m = view.viewProjectionMatrix;
  return [0, 1, 2, 3].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
}

// Sample the whole geographic sheet, including land hidden behind the globe. Add
// detail inside the current camera footprint so the mesh works at city zooms too.
function axis(low: number, high: number, center: number, span: number, cells: number) {
  const values = new Set<number>();
  const start = Math.max(low, center - span);
  const end = Math.min(high, center + span);
  for (let i = 0; i <= cells; i++) {
    values.add(low + ((high - low) * i) / cells);
    if (end - start < (high - low) / 2) values.add(start + ((end - start) * i) / cells);
  }
  return [...values].sort((a, b) => a - b);
}

export function buildProjectionMesh(flat: WebMercatorViewport, globe: Viewport) {
  if (
    flat.width <= 1 ||
    flat.height <= 1 ||
    flat.width !== globe.width ||
    flat.height !== globe.height
  )
    return null;
  const {longitude, latitude} = flat;
  const span = (360 * Math.max(flat.width, flat.height)) / (512 * 2 ** flat.zoom);
  const lons = axis(longitude - 180, longitude + 180, longitude, span, 96);
  const lats = axis(-89.9, 89.9, latitude, span, 72);
  // Normalize homogeneous coordinates at the camera target before mixing them.
  // This keeps a pitched sheet in perspective as its far edge rolls out of view.
  const center = [longitude, latitude, 0];
  const anchor = globe.projectPosition(center);
  const flatW = clipPosition(flat, flat.projectPosition(center))[3];
  const globeW = clipPosition(globe, anchor)[3];
  if (!(flatW > 0 && globeW > 0)) return null;
  const vertices = new Float32Array(lons.length * lats.length * 14);
  const indices = new Uint16Array((lons.length - 1) * (lats.length - 1) * 6);
  let v = 0;
  let index = 0;
  for (let j = 0; j < lats.length; j++) {
    for (let i = 0; i < lons.length; i++) {
      const lon = lons[i],
        lat = lats[j];
      const flatLimit = 85.051129;
      const f = flat.projectPosition([lon, Math.max(-flatLimit, Math.min(flatLimit, lat)), 0]);
      const g = globe.projectPosition([lon, lat, 0]);
      // A sphere with double the radius and half the angular span provides a
      // curved control surface tangent at the same geographic camera target.
      const halfAngle = globe.projectPosition([(longitude + lon) / 2, (latitude + lat) / 2, 0]);
      const bent = halfAngle.map((value, k) => 2 * value - anchor[k]);
      for (const value of clipPosition(flat, f)) vertices[v++] = value / flatW;
      for (const value of clipPosition(globe, g)) vertices[v++] = value / globeW;
      for (const value of clipPosition(globe, bent)) vertices[v++] = value / globeW;
      const radius = Math.hypot(...g);
      const camera = globe.cameraPosition;
      // Signed horizon test, interpolated per fragment. A point behind the
      // limb has no color in the captured globe, even if its UV is on screen.
      vertices[v++] =
        (g[0] * camera[0] + g[1] * camera[1] + g[2] * camera[2]) / (radius * radius) - 1;
      vertices[v++] = flatLimit - Math.abs(lat);
      if (i && j) {
        const ne = j * lons.length + i;
        const sw = ne - lons.length - 1;
        indices.set([sw, sw + 1, ne, sw, ne, ne - 1], index);
        index += 6;
      }
    }
  }
  return {vertices, indices};
}

const vertex = `
  attribute vec4 flatClip;
  attribute vec4 globeClip;
  attribute vec4 bentClip;
  attribute vec2 coverage;
  varying vec2 validity;
  uniform float curvature;
  varying vec3 flatUV;
  varying vec3 globeUV;
  void main() {
    gl_Position = mix(mix(flatClip, bentClip, curvature), mix(bentClip, globeClip, curvature), curvature);
    validity = coverage;
    flatUV = vec3(0.5 * (flatClip.xy + flatClip.w), flatClip.w);
    globeUV = vec3(0.5 * (globeClip.xy + globeClip.w), globeClip.w);
  }`;

const fragment = `
  precision highp float;
  uniform sampler2D flatMap;
  uniform sampler2D globeMap;
  uniform bool hasFlat;
  uniform bool hasGlobe;
  uniform float curvature;
  varying vec3 flatUV;
  varying vec3 globeUV;
  varying vec2 validity;
  float coverageUV(vec2 uv, float w) {
    vec2 edge = min(uv, 1.0 - uv);
    return w > 0.0 ? smoothstep(0.0, 0.012, min(edge.x, edge.y)) : 0.0;
  }
  void main() {
    vec2 f = flatUV.xy / flatUV.z;
    vec2 g = globeUV.xy / globeUV.z;
    float flatWeight = hasFlat ? coverageUV(f, flatUV.z) * smoothstep(-0.05, 0.05, validity.y) : 0.0;
    float globeWeight = hasGlobe ? coverageUV(g, globeUV.z) * smoothstep(0.0, 0.015, validity.x) : 0.0;
    if (max(flatWeight, globeWeight) <= 0.0) discard;
    // Continue sampling the same geography until it reaches the globe. At the
    // edge of a capture, feather into the other source where it has coverage.
    float transfer = smoothstep(0.78, 1.0, curvature);
    float material = flatWeight == 0.0 ? 1.0 : globeWeight * max(1.0 - flatWeight, transfer);
    vec4 color = mix(texture2D(flatMap, f), texture2D(globeMap, g), material);
    // Newly revealed polar ground is outside the flat camera. Introduce it as
    // the globe closes rather than stretching the globe rim across the open sheet.
    float revealed = hasFlat ? smoothstep(0.60, 0.97, curvature) : 1.0;
    gl_FragColor = color * max(flatWeight, globeWeight * revealed);
  }`;

export function createProjectionRenderer(
  flat: WebMercatorViewport,
  globe: Viewport,
  flatImage: HTMLCanvasElement | null,
  globeImage: HTMLCanvasElement | null
) {
  const mesh = buildProjectionMesh(flat, globe);
  const image = flatImage ?? globeImage;
  if (!mesh || !image) return null;
  const canvas = image.ownerDocument.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const gl = canvas.getContext('webgl', {alpha: true, depth: true, antialias: true});
  if (!gl) return null;
  const dispose = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  try {
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment]
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error('Projection shader unavailable');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    for (const [index, name] of ['flatClip', 'globeClip', 'bentClip', 'coverage'].entries()) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        name === 'coverage' ? 2 : 4,
        gl.FLOAT,
        false,
        56,
        index * 16
      );
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.uniform1i(gl.getUniformLocation(program, 'hasFlat'), Number(Boolean(flatImage)));
    gl.uniform1i(gl.getUniformLocation(program, 'hasGlobe'), Number(Boolean(globeImage)));
    for (const [index, texture] of [flatImage ?? image, globeImage ?? image].entries()) {
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture);
      gl.uniform1i(gl.getUniformLocation(program, index ? 'globeMap' : 'flatMap'), index);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const curvature = gl.getUniformLocation(program, 'curvature');
    return {
      canvas,
      dispose,
      draw(fraction: number) {
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(curvature, fraction);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      }
    };
  } catch {
    // Custom cross-origin canvases or a lost GL context can prevent a texture upload.
    dispose();
    return null;
  }
}
