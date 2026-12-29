// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Layer, LayerExtension, project, Viewport, WebMercatorViewport} from '@deck.gl/core';
import type {CompositeLayerProps, LayersList} from '@deck.gl/core';
import {_Tileset2D as Tileset2D} from '@deck.gl/geo-layers';
import {BitmapLayer, PathLayer} from '@deck.gl/layers';
import {ScenegraphLayer} from '@deck.gl/mesh-layers';
import {Matrix4, Quaternion} from '@math.gl/core';
import {
  DeckGLClusterLayer,
  EnhancedGridLayer,
  EnhancedHexagonLayer
} from '@kepler.gl/deckgl-layers';
import type {MapControls, MapState} from '@kepler.gl/types';
import type {VisState} from '@kepler.gl/schemas';
import {getApplicationConfig} from '@kepler.gl/utils';
import type {CustomGlobeBasemap} from './globe-basemap';

type Camera = Pick<
  MapState,
  | 'width'
  | 'height'
  | 'longitude'
  | 'latitude'
  | 'zoom'
  | 'pitch'
  | 'bearing'
  | 'minZoom'
  | 'maxZoom'
>;

function camera(state: MapState, index: number): Camera {
  const {longitude, latitude, zoom, pitch, bearing, minZoom, maxZoom} = {
    ...state,
    ...(state.isSplit && !state.isViewportSynced ? state.splitMapViewports[index] : {})
  };
  return {
    longitude,
    latitude,
    zoom,
    pitch,
    bearing,
    minZoom,
    maxZoom,
    width: state.width,
    height: state.height
  };
}

const DURATION = 850;
const HANDOFF = 0.14;
const FADE_SPAN = HANDOFF / 3;
type BasemapPart = 'ground' | 'overlay';
const RADIUS = 256;

type BasemapProps = {viewState?: unknown; style?: {opacity?: unknown}};
export type ProjectionProps = {
  mapState: MapState;
  mapControls: MapControls;
  visState: Pick<VisState, 'editor' | 'annotations'>;
  index?: number;
  isExport?: boolean;
  transparentBackground?: boolean;
  deckGlProps?: {views?: unknown};
  customGlobeBasemap?: CustomGlobeBasemap;
  bottomMapContainerProps?: BasemapProps;
  topMapContainerProps?: BasemapProps;
};

// Animations drive the deck view and the native basemaps' cameras and opacity.
// An app that supplies its own views or basemap cameras keeps those in charge.
export function canAnimateCamera({
  deckGlProps,
  bottomMapContainerProps,
  topMapContainerProps
}: Pick<ProjectionProps, 'deckGlProps' | 'bottomMapContainerProps' | 'topMapContainerProps'>) {
  return (
    !deckGlProps?.views &&
    ![bottomMapContainerProps, topMapContainerProps].some(
      map => map?.viewState != null || map?.style?.opacity != null
    )
  );
}

export function canTransitionView(props: ProjectionProps) {
  // The projection morph uses shader and tile hooks specific to Kepler's built-in basemap.
  return Boolean(
    getApplicationConfig().enableViewTransitions &&
      !props.customGlobeBasemap &&
      canAnimateCamera(props)
  );
}

export function getProjectionState(
  props: ProjectionProps,
  state: {lastMapState: MapState; globeTransition: ProjectionMix | null}
) {
  const before = state.lastMapState;
  const after = props.mapState;
  let {globeTransition} = state;
  const switched = Boolean(before?.globe?.enabled) !== Boolean(after?.globe?.enabled);
  if (switched || globeTransition) {
    if (
      !canTransitionView(props) ||
      !(before?.width > 1 && before.height > 1) ||
      after.width !== before.width ||
      after.height !== before.height ||
      props.isExport ||
      props.transparentBackground ||
      props.mapControls?.cameraTourPath?.show ||
      props.mapControls?.mapDraw?.active ||
      (props.visState?.editor?.visible && props.visState.editor.features?.length) ||
      props.visState?.annotations?.some(annotation => annotation.isVisible) ||
      typeof window === 'undefined' ||
      !window.WebGL2RenderingContext ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      globeTransition = null;
    } else if (switched) {
      // Reversing the halo fade only retargets opacity. The globe is still round.
      globeTransition =
        after.globe?.enabled && globeTransition?.fadingAtmosphere
          ? null
          : new ProjectionMix(
              before,
              after,
              props.index ?? 0,
              getApplicationConfig().enableMapRepeat,
              globeTransition ?? undefined
            );
    } else if (
      before.zoom !== after.zoom ||
      before.longitude !== after.longitude ||
      before.latitude !== after.latitude ||
      before.pitch !== after.pitch ||
      before.bearing !== after.bearing
    ) {
      globeTransition = null;
    }
  }
  return before === after && globeTransition === state.globeTransition
    ? null
    : {lastMapState: after, globeTransition};
}

export class ProjectionMix {
  flat: WebMercatorViewport;
  readonly flatZoomBounds: Pick<Camera, 'minZoom' | 'maxZoom'>;
  readonly flatTarget: WebMercatorViewport;
  readonly flatStart?: WebMercatorViewport;
  readonly globe: MapState['globe'];
  readonly globeCamera: Camera;
  readonly target: number;
  readonly start: number;
  fraction: number;
  fadingAtmosphere: boolean;
  private cameras?: ReturnType<typeof tangentCameras>;
  private frame?: ReturnType<typeof surfaceUniforms>;
  private frameFraction = -1;

  // Keep the native globe geometry until its atmosphere has finished fading.
  get surface(): ProjectionMix | null {
    return this.fadingAtmosphere ? null : this;
  }

  // Switch cartography on a stationary plane. The detailed native map must
  // be gone before the first geographic vertex departs from that plane.
  get nativeOpacity() {
    return Math.min(1, Math.max(0, (HANDOFF - this.fraction) / FADE_SPAN));
  }

  basemapOpacity(part: BasemapPart) {
    // Water and imagery cover the ground. As we return to flat, remove that
    // ground first so translucent water blends directly onto the native ocean.
    const start = part === 'ground' ? FADE_SPAN : 0;
    const t = Math.max(0, Math.min(1, (this.fraction - start) / FADE_SPAN));
    return t * t * (3 - 2 * t);
  }

  cameraUniforms(view: Viewport) {
    if (this.cameras?.view !== view) {
      this.cameras = tangentCameras(view, this.flat, this.globeCamera);
      this.frame = undefined;
    }
    if (!this.frame || this.frameFraction !== this.fraction) {
      const curvature = Math.max(0, (this.fraction - HANDOFF) / (1 - HANDOFF));
      this.frame = surfaceUniforms(this.cameras, curvature);
      this.frameFraction = this.fraction;
    }
    return this.frame;
  }

  constructor(
    before: MapState,
    after: MapState,
    index: number,
    readonly repeat: boolean,
    previous?: ProjectionMix
  ) {
    const entering = Boolean(after.globe?.enabled);
    this.fadingAtmosphere = !entering && !previous && Boolean(before.globe?.config.atmosphere);
    const globeState = entering ? after : before;
    this.globe = globeState.globe;
    this.globeCamera = camera(globeState, index);
    const flatCamera = camera(entering ? before : after, index);
    this.flatZoomBounds = {minZoom: flatCamera.minZoom, maxZoom: flatCamera.maxZoom};
    this.flatTarget = new WebMercatorViewport({
      ...flatCamera,
      farZMultiplier: 1.2,
      repeat
    });
    this.flat = previous?.flat ?? this.flatTarget;
    if (previous && !entering && !this.flat.equals(this.flatTarget)) this.flatStart = this.flat;
    this.target = Number(entering);
    this.start = this.fraction = previous?.fraction ?? 1 - this.target;
  }

  animate(deck: any, root: HTMLElement | null, refresh: () => void, finish: () => void) {
    if (
      !deck?.isInitialized ||
      deck.device?.type === 'webgpu' ||
      deck.getViewports().length !== 1
    ) {
      finish();
      return;
    }
    let firstFrame: number | undefined;
    let start: number | undefined;
    let running = true;
    const tick = (now: number) => {
      if (!running) return;
      // A host render callback can remove DeckGL while the container stays mounted.
      if (!deck.isInitialized) {
        finish();
        return;
      }
      firstFrame ??= now;
      if (this.fadingAtmosphere) {
        const elapsed = now - firstFrame;
        const fading = deck.layerManager
          ?.getLayers({layerIds: ['atmosphere']})
          .some(
            layer =>
              layer.props.zoomFade > 0 &&
              (layer.hasUniformTransition() ||
                (layer.props.opacity > 0 && elapsed < layer.props.transitions?.opacity))
          );
        if (fading) {
          frame = requestAnimationFrame(tick);
          return;
        }
        this.fadingAtmosphere = false;
        refresh();
      }
      // Keep the native flat map visible while the first globe tiles load.
      if (
        start === undefined &&
        this.start === 0 &&
        deck.layerManager
          ?.getLayers()
          .some(
            layer =>
              (layer.id.startsWith('globe-basemap-mvt-layer-') ||
                layer.id.startsWith('globe-satellite-tiles-')) &&
              layer.props.TilesetClass &&
              !layer.isLoaded
          )
      ) {
        if (now - firstFrame > 2500) finish();
        else frame = requestAnimationFrame(tick);
        return;
      }
      start ??= now;
      const done = this.advance(now - start);
      root?.style.setProperty('--kepler-flat-opacity', String(this.nativeOpacity));
      if (this.flatStart && this.nativeOpacity > 0 && !done) refresh();
      deck.redraw('projection transition');
      if (done) finish();
      else if (running) frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
      root?.style.removeProperty('--kepler-flat-opacity');
    };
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
      this.cameras = undefined;
    }
    return t === 1;
  }
}

// Express both cameras in an east/north/up frame tangent to the map center.
// At zero curvature a radian of Mercator X or Y occupies R cos(latitude)
// tangent units. At unit curvature these are the globe's native common units.
function tangentCameras(view: Viewport, flat: WebMercatorViewport, center: Camera) {
  const lon = (center.longitude * Math.PI) / 180;
  const lat = (center.latitude * Math.PI) / 180;
  const cosLat = Math.cos(lat),
    sinLat = Math.sin(lat);
  const sinLon = Math.sin(lon),
    cosLon = Math.cos(lon);
  const up = [cosLat * sinLon, -cosLat * cosLon, sinLat];
  const tangent = new Matrix4()
    .setColumn(0, [cosLon, sinLon, 0, 0])
    .setColumn(1, [-sinLat * sinLon, sinLat * cosLon, cosLat, 0])
    .setColumn(2, [...up, 0])
    .setColumn(3, [...up.map(value => value * RADIUS), 1]);
  const flatOrigin = flat.projectPosition([center.longitude, center.latitude, 0]);
  const flatView = new Matrix4(flat.viewMatrix)
    .translate(flatOrigin)
    .scale(1 / (Math.PI * Math.max(cosLat, 1e-5)));
  const globeView = new Matrix4(view.viewMatrix).multiplyRight(tangent);
  const pose = (matrix: Matrix4) => ({
    rotation: new Quaternion().fromMatrix3(matrix.getRotationMatrix3()).normalize(),
    translation: matrix.getTranslation(),
    scale: matrix.getScale()[0]
  });
  return {
    view,
    flatProjection: flat.projectionMatrix,
    flat: pose(flatView),
    globe: pose(globeView),
    origin: [lon, lat, ((flatOrigin[1] - 256) * Math.PI) / 256, cosLat]
  };
}

function surfaceUniforms(cameras: ReturnType<typeof tangentCameras>, curvature: number) {
  const {flat, globe, origin} = cameras;
  // Slerp the orientations so even a half-turn from a rotated flat map keeps
  // a full-width view throughout the animation.
  const rotation = new Quaternion().slerp(flat.rotation, globe.rotation, curvature);
  const translation = flat.translation.map(
    (value, i) => value + curvature * (globe.translation[i] - value)
  );
  const view = new Matrix4()
    .fromQuaternion(rotation)
    .scale(flat.scale * (globe.scale / flat.scale) ** curvature)
    .setColumn(3, [...translation, 1]);
  const eye = view.clone().invert().transformAsPoint([0, 0, 0]);
  const projection = new Matrix4(cameras.flatProjection).lerp(
    cameras.view.projectionMatrix,
    curvature
  );
  // A curved surface can recede beyond the flat camera's far plane. Keep the
  // near plane and use infinite far depth until the native view takes over.
  projection[14] *= 2 / (1 - projection[10]);
  projection[10] = -1;
  const maxLat = Math.atan(Math.sinh(Math.PI));
  const poleGap = [-1, 1].map(sign => {
    const pole = (sign * Math.PI) / 2;
    const cap = Math.atan(Math.sinh(origin[2] + curvature * (sign * Math.PI - origin[2])));
    return pole - cap - curvature * (pole - sign * maxLat);
  });
  return {surfaceMatrix: projection.multiplyRight(view), origin, eye, curvature, poleGap};
}

const projectionModule = {
  name: 'projectionMix',
  dependencies: [project],
  vs: `
#define KEPLER_PROJECTION_MIX
uniform projectionMixUniforms {
  mat4 surfaceMatrix;
  float activeMix;
  float curvature;
  float referenceX;
  float fraction;
  float basemapOpacity;
  float repeatWorld;
  vec4 origin;
  vec3 eye;
  vec2 poleGap;
  float tileOpacity;
} projectionMix;
out float projectionMixHorizon;
out float projectionMixOpacity;
#ifdef KEPLER_RIGID_MODEL
vec3 projectionMix_modelOffset;
#endif
void projectionMix_project(inout vec4 position, vec3 sphere, vec3 worldPosition) {
  projectionMixHorizon = 1.;
  projectionMixOpacity = 1.;
  if (projectionMix.activeMix < 0.5) {
    // The collision texture and its anchor lookups share the stationary globe.
    if (projectionMix.activeMix < 0.) projectionMixHorizon = dot(sphere, project.cameraPosition - sphere);
    return;
  }
#ifdef KEPLER_RIGID_MODEL
  // Project one geographic anchor for the whole model, including its altitude.
  sphere = project_position(worldPosition);
  vec3 east = vec3(1., 0., 0.);
#endif
  float radius = max(length(sphere), 0.001);
  float longitude = atan(sphere.x, -sphere.y);
  float latitude = atan(sphere.z, length(sphere.xy));
  float mercY = clamp(asinh(sphere.z / max(length(sphere.xy), 1e-8)), -PI, PI);
  float x = (longitude + PI) * (256. / PI);
  x -= 512. * floor((x - projectionMix.referenceX) / 512. + 0.5);
  float flatX = x;
#ifdef KEPLER_BITMAP_LONGITUDE
  // The two edges of a worldwide image coincide on the sphere. Use the
  // original mesh longitude to keep them distinct on the flat map.
  flatX = (worldPosition.x + 180.) * (512. / 360.);
#endif
  float dl = flatX * (PI / 256.) - PI - projectionMix.origin.x;
  float dm = mercY - projectionMix.origin.z;
  float lat0 = projectionMix.origin.y;
  float cos0 = projectionMix.origin.w;
  float k = projectionMix.curvature;
  float elevation = radius - 256.;
  vec3 normal = vec3(0., 0., 1.);
  vec3 surface = vec3(256. * cos0 * vec2(dl, dm), 0.);
  if (k > 0.0001) {
    // Radius 256/k gives a plane at zero curvature and the native globe at
    // one. Close the longitude seam on the far side of the same sphere.
    float a = mod(dl + PI, 2. * PI) - PI;
    float longitudeArc = k * a + (1. - k) * PI * sign(a) * pow(abs(a) / PI, 1. / k);
    // Difference of inverse-Mercator latitudes, evaluated without
    // subtracting nearly equal angles when the surface is almost flat.
    float halfMerc = 0.5 * k * dm;
    float db = 2. * atan(sinh(halfMerc) / cosh(projectionMix.origin.z + halfMerc));
    float maxLat = ${Math.atan(Math.sinh(Math.PI))};
    db += k * (latitude - clamp(latitude, -maxLat, maxLat));
    // The flat map stops at +/-85.05 degrees. Close both polar caps
    // on the evolving sphere so its edge stays continuous at high latitude.
    float pole = latitude < lat0 ? -PI * 0.5 : PI * 0.5;
    float gap = latitude < lat0 ? projectionMix.poleGap.x : projectionMix.poleGap.y;
    float toPole = abs(latitude - lat0) / max(abs(pole - lat0), 1e-6);
    db += gap * pow(min(toPole, 1.), 1. / k);
    float bentLat = lat0 + db;
    float halfLon = sin(longitudeArc * 0.5), halfLat = sin(db * 0.5);
    float chord = 2. * cos(bentLat) * halfLon * halfLon;
    vec3 displacement = vec3(
      cos(bentLat) * sin(longitudeArc),
      sin(db) + sin(lat0) * chord,
      -2. * halfLat * halfLat - cos0 * chord
    );
#ifdef KEPLER_RIGID_MODEL
    float sinArc = sin(longitudeArc);
    east = vec3(cos(longitudeArc), sin(lat0) * sinArc, -cos0 * sinArc);
#endif
    normal += displacement;
    surface = (256. / k) * displacement;
  }
  float heightScale = mix(cos0 / max(cos(latitude), 0.085), 1., k);
#ifdef KEPLER_RIGID_MODEL
  // Deck's globe model axes point west, south and up. Transport that rigid
  // frame to the bent surface, scaling all three axes equally.
  mat3 modelFrame = mat3(-east, -cross(normal, east), normal);
  surface += modelFrame * projectionMix_modelOffset * heightScale;
#endif
  position = projectionMix.surfaceMatrix * vec4(surface + normal * elevation * heightScale, 1.);
  // A surface point is visible until its normal turns away from the eye.
  projectionMixHorizon = dot(normal, projectionMix.eye - surface);
  bool extraWorld = projectionMix.repeatWorld < 0.5 && (x < 0. || x > 512.);
  float fade = smoothstep(0., ${HANDOFF / 2}, projectionMix.fraction);
  projectionMixOpacity = projectionMix.tileOpacity * min(projectionMix.basemapOpacity, extraWorld ? fade : 1.);
}
`,
  fs: `
#define KEPLER_PROJECTION_MIX
in float projectionMixHorizon;
in float projectionMixOpacity;
void projectionMix_color(inout vec4 color) {
  if (projectionMixHorizon < 0. || projectionMixOpacity <= 0.) discard;
  color.a *= projectionMixOpacity;
}
`,
  uniformTypes: {
    surfaceMatrix: 'mat4x4<f32>',
    activeMix: 'f32',
    curvature: 'f32',
    referenceX: 'f32',
    fraction: 'f32',
    basemapOpacity: 'f32',
    repeatWorld: 'f32',
    origin: 'vec4<f32>',
    eye: 'vec3<f32>',
    poleGap: 'vec2<f32>',
    tileOpacity: 'f32'
  },
  inject: {
    'vs:DECKGL_FILTER_SIZE': `
#ifdef KEPLER_RIGID_MODEL
      projectionMix_modelOffset = size;
#endif
    `,
    'vs:DECKGL_FILTER_GL_POSITION': {
      // Apply collision priority and visibility to the final projected vertex.
      order: -1,
      injection: 'projectionMix_project(position, geometry.position.xyz, geometry.worldPosition);'
    },
    'fs:DECKGL_FILTER_COLOR': 'projectionMix_color(color);'
  }
};

type BasemapTile = {
  bbox: {west: number; east: number};
  projectionTileset?: {drawsTile: (id: string, stroke: boolean) => boolean};
  id: string;
};

function getBasemapTile(layer: Layer) {
  for (let p: Layer | null = layer; p; p = p.parent) {
    const tile = (p.props as {tile?: BasemapTile}).tile;
    if (tile) return tile;
  }
  return undefined;
}

// Pick one world copy for a whole tile. Independently wrapping its boundary
// vertices can otherwise stretch the final triangle across the entire map.
function referenceX(flat: WebMercatorViewport, longitude?: number) {
  // The same hemisphere cut is shared by points, surface strips and all tile LODs.
  const center = Math.round(flat.longitude / 180) * 180;
  const lng =
    longitude === undefined ? center : longitude + 360 * Math.round((center - longitude) / 360);
  return ((lng + 180) / 360) * 512;
}

class ProjectionExtension extends LayerExtension<{
  mix: ProjectionMix | null;
  basemap?: BasemapPart;
  strip?: number;
}> {
  static extensionName = 'ProjectionExtension';

  getShaders(this: Layer, extension: ProjectionExtension) {
    // A heatmap aggregates weights offscreen in Mercator. Its display mesh
    // inherits the extension and projects the finished texture.
    if (this.isComposite || this.context.device?.type === 'webgpu') return null;
    return {
      modules: [projectionModule],
      defines: {
        ...(!extension.opts.basemap && this instanceof BitmapLayer && {KEPLER_BITMAP_LONGITUDE: 1}),
        ...(this instanceof ScenegraphLayer &&
          ['default', 'lnglat'].includes(this.props.coordinateSystem) && {KEPLER_RIGID_MODEL: 1})
      }
    };
  }

  draw(
    this: Layer,
    params: {shaderModuleProps?: {collision?: {drawToCollisionMap?: boolean}}},
    extension: ProjectionExtension
  ) {
    if (this.context.device?.type === 'webgpu') return;
    const {mix, basemap, strip} = extension.opts;
    const collisionPass = params.shaderModuleProps?.collision?.drawToCollisionMap;
    if (!mix || collisionPass) {
      this.setShaderModuleProps({projectionMix: {activeMix: mix && collisionPass ? -1 : 0}});
      return;
    }
    const frame = mix.cameraUniforms(this.context.viewport);
    const tile = basemap && strip === undefined ? getBasemapTile(this) : undefined;
    const stroke = Boolean(basemap) && this instanceof PathLayer;
    // Ground and water can cover the native map while still flat. Bring in
    // the globe's line style with the bend, symmetrically in either direction.
    const k = frame.curvature;
    const strokeOpacity = stroke ? k * k * (3 - 2 * k) : 1;
    const tileVisible = tile?.projectionTileset?.drawsTile(tile.id, stroke) ?? true;
    this.setShaderModuleProps({
      projectionMix: {
        ...frame,
        activeMix: 1,
        tileOpacity: tileVisible ? strokeOpacity : 0,
        referenceX: referenceX(mix.flat, tile ? (tile.bbox.west + tile.bbox.east) / 2 : strip),
        fraction: mix.fraction,
        basemapOpacity: basemap ? mix.basemapOpacity(basemap) : 1,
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
    private strokeTiles = new Set<string>();
    private strokeOnlyTiles = new Set<string>();

    getTileMetadata(index: Parameters<Tileset2D['getTileMetadata']>[0]) {
      return {...super.getTileMetadata(index), projectionTileset: this};
    }

    drawsTile(id: string, stroke: boolean) {
      return stroke ? this.strokeTiles.has(id) : !this.strokeOnlyTiles.has(id);
    }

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
      const globeCoverage = super.getTileIndices({...coverage, viewport: this.globe});
      for (const index of globeCoverage) union.set(this.getTileId(index), index);

      // Coverage can include finer Mercator tiles and hemisphere tiles even
      // when the settled globe uses z0. Only its actual tile selection should
      // contribute strokes. Keep the wider coverage for fills and imagery.
      const globeTiles =
        options.minZoom === coverage.minZoom
          ? globeCoverage
          : super.getTileIndices({...options, viewport: this.globe});
      this.strokeTiles.clear();
      this.strokeOnlyTiles.clear();
      for (const index of globeTiles) {
        const id = this.getTileId(index);
        this.strokeTiles.add(id);
        if (!union.has(id)) {
          this.strokeOnlyTiles.add(id);
          union.set(id, index);
        }
      }
      return Array.from(union.values());
    }
  };
}

export function projectLayers(layers: LayersList, mix: ProjectionMix | null): Layer[] {
  return (layers as Layer[])
    .flat(Infinity)
    .filter(Boolean)
    .map(layer => projectLayer(layer, mix));
}

export function projectLayer(
  layer: Layer,
  mix: ProjectionMix | null,
  basemap?: BasemapPart,
  strip?: number
) {
  // glTF mesh programs are created once when the asset loads. Keep the hook
  // installed so a switch only changes uniforms and preserves the live model.
  if (!mix && !(layer instanceof ScenegraphLayer)) return layer;
  if (
    mix &&
    (layer instanceof EnhancedGridLayer ||
      layer instanceof EnhancedHexagonLayer ||
      layer instanceof DeckGLClusterLayer)
  ) {
    // Changing extensions on a deck aggregation layer destroys its aggregator.
    // Only its cell and label programs need the projection.
    const aggregate: Layer<
      CompositeLayerProps & {
        _projectGlobeSubLayers?: (layers: Layer | LayersList | null) => Layer[];
      }
    > = layer;
    return aggregate.clone({_projectGlobeSubLayers: layers => projectLayers([layers], mix)});
  }
  const extension = new ProjectionExtension({mix, basemap, strip});
  return layer.clone({extensions: [...layer.props.extensions, extension]});
}

const ATMOSPHERE_FADE = {opacity: 180};

export function projectGlobeLayers(
  layers: Layer[],
  transition: ProjectionMix | null,
  TilesetClass: typeof Tileset2D
) {
  const mix = transition?.surface;
  return layers.flatMap(layer => {
    if (layer.id === 'atmosphere' || layer.id.startsWith('atmosphere-')) {
      // Deck interpolates the same meshes in both directions on the native globe.
      // Once bending starts the spherical meshes must no longer draw.
      return [
        mix
          ? layer.clone({visible: false, opacity: 0, transitions: {opacity: 0}})
          : layer.clone({
              opacity: transition ? 0 : layer.props.opacity,
              transitions: ATMOSPHERE_FADE
            })
      ];
    }
    if (layer.id.startsWith('globe-basemap-') || layer.id.startsWith('globe-satellite-')) {
      const tiles = layer.clone({TilesetClass} as any);
      return [mix ? projectLayer(tiles, mix, 'overlay') : tiles];
    }
    if (!mix) return [layer];
    if (layer.id !== 'globe-background' && layer.id !== 'globe-background-north-pole') return [];
    const basemapPart = layer.id === 'globe-background' ? 'ground' : 'overlay';
    const south = basemapPart === 'ground' ? -90 : 85;
    // End each strip at a tile meridian to avoid a world-spanning closing triangle.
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
      return projectLayer(strip, mix, basemapPart, west + 45);
    });
  });
}
