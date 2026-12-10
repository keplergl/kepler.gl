// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Layer, LayerExtension, Viewport, WebMercatorViewport} from '@deck.gl/core';
import {_Tileset2D as Tileset2D} from '@deck.gl/geo-layers';
import type {MapState} from '@kepler.gl/types';

type Camera = Pick<
  MapState,
  'width' | 'height' | 'longitude' | 'latitude' | 'zoom' | 'pitch' | 'bearing'
>;

function camera(state: MapState, index: number): Camera {
  const {longitude, latitude, zoom, pitch, bearing} = {
    ...state,
    ...(state.isSplit && !state.isViewportSynced ? state.splitMapViewports[index] : {})
  };
  return {longitude, latitude, zoom, pitch, bearing, width: state.width, height: state.height};
}

const DURATION = 850;

export class ProjectionMix {
  flat: WebMercatorViewport;
  readonly flatTarget: WebMercatorViewport;
  readonly flatStart?: WebMercatorViewport;
  readonly globeCamera: Camera;
  readonly target: number;
  readonly start: number;
  fraction: number;
  private camera?: {view: Viewport; clipScale: number; mask: ReturnType<typeof horizonMask>};

  cameraUniforms(view: Viewport) {
    if (this.camera?.view !== view) {
      this.camera = {
        view,
        clipScale: centerW(view, this.globeCamera) / centerW(this.flat, this.flat),
        mask: horizonMask(view)
      };
    }
    const {rayScale, axis, paneCos, limbCos} = this.camera.mask;
    // Close the mask during the flat basemap handoff. By the time the far
    // hemisphere folds over, only its rounded silhouette should be visible.
    const open = Math.max(0, 1 - this.fraction / 0.18) ** 7;
    // Give elevated points and billboards their full extent at the globe endpoint.
    const release = Math.max(0, (this.fraction - 0.7) / 0.3);
    const weight = (1 - open) * (1 - release * release * (3 - 2 * release));
    return {
      clipScale: this.camera.clipScale,
      rayScale,
      maskCone: [...axis, paneCos + (limbCos - paneCos) * weight]
    };
  }

  constructor(
    before: MapState,
    after: MapState,
    index: number,
    readonly repeat: boolean,
    previous?: ProjectionMix
  ) {
    const entering = Boolean(after.globe?.enabled);
    this.globeCamera = camera(entering ? after : before, index);
    this.flatTarget = new WebMercatorViewport({
      ...camera(entering ? before : after, index),
      farZMultiplier: 1.2,
      repeat
    });
    this.flat = previous?.flat ?? this.flatTarget;
    if (previous && !entering && !this.flat.equals(this.flatTarget)) this.flatStart = this.flat;
    this.target = Number(entering);
    this.start = this.fraction = previous?.fraction ?? 1 - this.target;
  }

  advance(elapsed: number) {
    const t = Math.min(1, elapsed / (DURATION * Math.abs(this.target - this.start) || 1));
    const eased = t * t * (3 - 2 * t);
    this.fraction = this.start + (this.target - this.start) * eased;
    // Reversing into the other flat mode also changes pitch and bearing.
    // Start from the camera that produced the last frame.
    if (this.flatStart) {
      const from = this.flatStart,
        to = this.flatTarget;
      const turn = ((to.bearing - from.bearing + 540) % 360) - 180;
      this.flat = new WebMercatorViewport({
        width: to.width,
        height: to.height,
        longitude: to.longitude,
        latitude: to.latitude,
        zoom: to.zoom,
        pitch: from.pitch + (to.pitch - from.pitch) * eased,
        bearing: from.bearing + turn * eased,
        farZMultiplier: 1.2,
        repeat: this.repeat
      });
      this.camera = undefined;
    }
    return t === 1;
  }
}

// The globe and pitched Mercator cameras use different near planes. Match their
// homogeneous scale at the camera target so perspective stays continuous.
function centerW(view: Viewport, {longitude, latitude}: Pick<Camera, 'longitude' | 'latitude'>) {
  const [x, y, z] = view.projectPosition([longitude, latitude, 0]);
  const m = view.viewProjectionMatrix;
  return m[3] * x + m[7] * y + m[11] * z + m[15];
}

// A ray from the eye is tangent to the globe when sin(angle) = radius / distance.
// Measure the flat endpoint at the farthest pane corner. This also covers tilted
// cameras, non-square panes and views where the globe fills the whole screen.
function horizonMask(view: Viewport) {
  const p = view.projectionMatrix;
  const rayScale = [1 / p[0], 1 / p[5], p[8] / p[0], p[9] / p[5]];
  const [x, y, z] = view.viewMatrix.slice(12, 15);
  const length = Math.hypot(x, y, z);
  const axis = [x / length, y / length, z / length];
  const radius = 256; // deck.gl globe radius in common space
  const limbCos = Math.sqrt(Math.max(0, 1 - (radius / Math.hypot(...view.cameraPosition)) ** 2));
  let paneCos = limbCos;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const rx = sx * rayScale[0] + rayScale[2];
      const ry = sy * rayScale[1] + rayScale[3];
      paneCos = Math.min(paneCos, (rx * axis[0] + ry * axis[1] - axis[2]) / Math.hypot(rx, ry, 1));
    }
  }
  return {rayScale, axis, paneCos, limbCos};
}

const projectionUniforms = `
uniform projectionMixUniforms {
  mat4 flatMatrix;
  float clipScale;
  float referenceX;
  float fraction;
  float basemap;
  float repeatWorld;
  vec4 rayScale;
  vec4 maskCone;
} projectionMix;
`;

const projectionModule = {
  name: 'projectionMix',
  vs: `
#define KEPLER_PROJECTION_MIX
${projectionUniforms}
out vec3 projectionMixRay;
out float projectionMixHorizon;
out float projectionMixOpacity;
`,
  fs: `${projectionUniforms}
in vec3 projectionMixRay;
in float projectionMixHorizon;
in float projectionMixOpacity;
`,
  uniformTypes: {
    flatMatrix: 'mat4x4<f32>',
    clipScale: 'f32',
    referenceX: 'f32',
    fraction: 'f32',
    basemap: 'f32',
    repeatWorld: 'f32',
    rayScale: 'vec4<f32>',
    maskCone: 'vec4<f32>'
  },
  inject: {
    'vs:DECKGL_FILTER_GL_POSITION': `
      vec3 sphere = geometry.position.xyz;
      float radius = max(length(sphere), 0.001);
      float progress = projectionMix.fraction;
      // Close the distant hemisphere first. A uniform Mercator/sphere mix leaves
      // the world cut visible as two straight sides well into the transition.
      vec3 center = normalize(project.cameraPosition);
      float distanceFromCenter = 1. - dot(sphere / radius, center);
      float edge = clamp((distanceFromCenter - 0.05) / 0.8, 0., 1.);
      float edgeEase = edge * edge * (3. - 2. * edge);
      float remaining = pow(1. - progress, 1. + 6. * edgeEase);
      float f = 1. - remaining;
      // Invert the globe's spherical coordinates into a 512-unit Mercator world.
      float longitude = atan(sphere.x, -sphere.y);
      float latitudeY = sign(sphere.z) * log((radius + abs(sphere.z)) / max(length(sphere.xy), 1e-8));
      vec2 xy = (vec2(longitude, clamp(latitudeY, -PI, PI)) + PI) * (256. / PI);
      xy.x -= 512. * floor((xy.x - projectionMix.referenceX) / 512. + 0.5);
      float cosLat = max(length(sphere.xy) / radius, 0.085);
      float elevation = (radius - 256.) / (PI * cosLat);
      vec4 flatClip = projectionMix.flatMatrix * vec4(xy, elevation, 1.);
      flatClip *= projectionMix.clipScale;
      vec4 delta = position - flatClip;
      position = mix(flatClip, position, f);
      // The silhouette is where the projected east/north tangents become
      // collinear. Its location changes with both curvature and camera pitch.
      vec3 east = vec3(-sphere.y, sphere.x, 0.);
      vec3 north = vec3(-sphere.xy * sphere.z / max(length(sphere.xy), 1e-6), length(sphere.xy));
      float flatScale = (256. / PI) * projectionMix.clipScale;
      vec4 dx = mix(flatScale * projectionMix.flatMatrix[0], project.viewProjectionMatrix * vec4(east, 0.), f);
      vec4 dy = mix(flatScale * projectionMix.flatMatrix[1] / cosLat, project.viewProjectionMatrix * vec4(north, 0.), f);
      // Include the spatial derivative of the mix weight in both tangents.
      float slope = -remaining * log(max(1. - progress, 1e-6)) * 36. * edge * (1. - edge) / 0.8;
      dx -= delta * slope * dot(east / radius, center);
      dy -= delta * slope * dot(north / radius, center);
      vec2 ex = dx.xy * position.w - position.xy * dx.w;
      vec2 ny = dy.xy * position.w - position.xy * dy.w;
      projectionMixHorizon = (ex.x * ny.y - ex.y * ny.x) / max(position.w * position.w, 0.001);
      // On a single-world flat map a point across the date line can first
      // become visible as the globe closes. Introduce that copy at the handoff.
      bool extraWorld = projectionMix.repeatWorld < 0.5 && (xy.x < 0. || xy.x > 512.);
      projectionMixOpacity = mix(1., smoothstep(0., 0.18, progress), extraWorld ? 1. : projectionMix.basemap);
    `,
    // Use the final clip position so pixel offsets on lines, points and glyphs
    // are masked at the same screen boundary as the land and water.
    'vs:#main-end': `
      projectionMixRay = vec3(gl_Position.xy * projectionMix.rayScale.xy +
        gl_Position.w * projectionMix.rayScale.zw, -gl_Position.w);
    `,
    'fs:DECKGL_FILTER_COLOR': `
      float edge = dot(normalize(projectionMixRay), projectionMix.maskCone.xyz) - projectionMix.maskCone.w;
      float pixel = max(fwidth(edge), 1e-7);
      if (projectionMixHorizon < 0. || edge < -pixel) discard;
      color.a *= projectionMixOpacity * smoothstep(-pixel, pixel, edge);
    `
  }
};

// Pick one world copy for a whole tile. Independently wrapping its boundary
// vertices can otherwise stretch the final triangle across the entire map.
function referenceX(layer: Layer, flat: WebMercatorViewport, strip?: number) {
  let longitude = strip;
  for (let p: Layer | null = layer; longitude === undefined && p; p = p.parent) {
    const tile = (p.props as {tile?: {bbox?: {west: number; east: number}}}).tile;
    if (tile?.bbox) longitude = (tile.bbox.west + tile.bbox.east) / 2;
  }
  // The same hemisphere cut is shared by points, surface strips and all tile LODs.
  const center = Math.round(flat.longitude / 180) * 180;
  const lng =
    longitude === undefined ? center : longitude + 360 * Math.round((center - longitude) / 360);
  return ((lng + 180) / 360) * 512;
}

class ProjectionExtension extends LayerExtension<{
  mix: ProjectionMix;
  basemap: boolean;
  strip?: number;
}> {
  static extensionName = 'ProjectionExtension';

  getShaders() {
    return {modules: [projectionModule]};
  }

  draw(this: Layer, _params: unknown, extension: ProjectionExtension) {
    const {mix, basemap, strip} = extension.opts;
    this.setShaderModuleProps({
      projectionMix: {
        flatMatrix: mix.flat.viewProjectionMatrix,
        ...mix.cameraUniforms(this.context.viewport),
        referenceX: referenceX(this, mix.flat, strip),
        fraction: mix.fraction,
        basemap: Number(basemap),
        repeatWorld: Number(mix.repeat)
      }
    });
  }
}

// Basemap primitives at both ends must have tiles throughout the motion. Deck
// caches them in one tileset. Switching the selection viewport also invalidates
// its coverage on entry and exit, including at a stationary camera.
export function projectionTileset(getMix: () => ProjectionMix | null): typeof Tileset2D {
  return class extends Tileset2D {
    private globe: Viewport | null = null;

    update(viewport: Viewport, options?: Parameters<Tileset2D['update']>[1]) {
      const mix = getMix();
      this.globe = mix ? viewport : null;
      return super.update(mix?.flatTarget ?? viewport, options);
    }

    getTileIndices(options: Parameters<Tileset2D['getTileIndices']>[0]) {
      if (!this.globe) return super.getTileIndices(options);
      // A z0 tile crosses the opening cut. At least two hemispheres let
      // each tile choose a consistent world copy even at the lowest zoom.
      const coverage = {...options, minZoom: Math.max(1, options.minZoom ?? 0)};
      const indices = super.getTileIndices(coverage);
      const union = new Map(indices.map(index => [this.getTileId(index), index]));
      for (const index of super.getTileIndices({...coverage, viewport: this.globe})) {
        union.set(this.getTileId(index), index);
      }
      return Array.from(union.values());
    }
  };
}

export function projectLayer(layer: Layer, mix: ProjectionMix, basemap = false, strip?: number) {
  return layer.clone({
    extensions: [...layer.props.extensions, new ProjectionExtension({mix, basemap, strip})]
  });
}

// Each strip ends at a tile meridian, so the sphere can open along a cut
// outside the camera center without a single world-spanning closing triangle.
export function projectBasemap(
  layers: Layer[],
  mix: ProjectionMix | null,
  TilesetClass: typeof Tileset2D
) {
  return layers.flatMap(layer => {
    if (layer.id.startsWith('globe-basemap-') || layer.id.startsWith('globe-satellite-')) {
      const tiles = layer.clone({TilesetClass} as any);
      return [mix ? projectLayer(tiles, mix, true) : tiles];
    }
    if (!mix) return [layer];
    if (layer.id !== 'globe-background' && layer.id !== 'globe-background-north-pole') return [];
    const south = layer.id === 'globe-background' ? -90 : 85;
    return [-180, -90, 0, 90].map(west => {
      const east = west + 90;
      const strip = layer.clone({
        id: `${layer.id}-${west}`,
        data: [
          [
            [west, south],
            [west, 90],
            [east, 90],
            [east, south]
          ]
        ],
        parameters: {...layer.props.parameters, cullMode: 'none'}
      });
      return projectLayer(strip, mix, true, west + 45);
    });
  });
}
