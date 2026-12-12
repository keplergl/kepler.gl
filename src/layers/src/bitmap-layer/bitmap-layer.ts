// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import {
  BitmapLayer as DeckBitmapLayer,
  IconLayer,
  PathLayer,
  ScatterplotLayer
} from '@deck.gl/layers';
import {lruMemoize} from 'reselect';
import {EditableGeoJsonLayer, ModifyMode} from '@deck.gl-community/editable-layers';
import {WebMercatorViewport} from '@deck.gl/core';
import {Matrix4} from '@math.gl/core';
import {lngLatToWorld, worldToLngLat} from '@math.gl/web-mercator';

import Layer from '../base-layer';
import BitmapLayerIcon from './bitmap-layer-icon';
import {BITMAP_BOUNDS_EDIT_MODE, BITMAP_MOVE_HANDLE_TYPE} from './bitmap-bounds-edit-mode';
import {FindDefaultLayerPropsReturnValue} from '../layer-utils';
import {
  LAYER_VIS_CONFIGS,
  LAYER_TYPES,
  DatasetType,
  BitmapDatasetMetadata
} from '@kepler.gl/constants';
import {KeplerTable as KeplerDataset, Datasets as KeplerDatasets} from '@kepler.gl/table';
import {getApplicationConfig} from '@kepler.gl/utils';
import WarpedBitmapLayer, {ViewportBitmapLayer} from './warped-bitmap-layer';
import {BitmapTransform, Bounds, Point, refineWarp, validGrid, WarpGrid} from './bitmap-warp';
import {VisConfigNumber, VisConfigBoolean, VisConfigObject} from '@kepler.gl/types';

// deck.gl's Mercator shader clamps latitudes outside this range.
const MAX_BITMAP_LATITUDE = 89.9;
const MERCATOR_WORLD_WIDTH = lngLatToWorld([180, 0])[0] - lngLatToWorld([-180, 0])[0];

const CORNER_HANDLE_COLOR: [number, number, number, number] = [255, 200, 0, 255];
const MOVE_HANDLE_COLOR: [number, number, number, number] = [38, 181, 242, 255];
const WARP_EDIT_MODE = new ModifyMode();
const SELECTED_WARP_FEATURE = [0];
const MOVE_HANDLE_RADIUS = 10;
const CORNER_HANDLE_RADIUS = 6;

class BitmapBoundsLayer extends EditableGeoJsonLayer {
  static layerName = 'BitmapBoundsLayer';

  _addEventHandlers() {
    super._addEventHandlers();
    // Keep bitmap editing from delaying clicks in the polygon drawing tool.
    // The map controller decides whether double-click zoom is active.
    // @ts-expect-error eventManager is protected in deck.gl
    const {eventManager} = this.context.deck;
    const {eventHandler} = this.state._editableLayerState;
    eventManager.off('dblclick', eventHandler);
    eventManager.watch('dblclick', eventHandler, {priority: 100});
  }

  getMapCoords(screenCoords: number[]): number[] | null {
    const elevationOffset = this.props.modelMatrix?.[14] ?? 0;
    if (!elevationOffset) return super.getMapCoords(screenCoords);

    // Drag on the raised bitmap surface while keeping editable geometry in 2D.
    const {viewport} = this.context;
    const screenPosition = screenCoords.slice(0, 2);
    let position = viewport.unproject(screenPosition, {
      targetZ: elevationOffset
    });
    if (viewport instanceof WebMercatorViewport) {
      // unproject's targetZ uses the viewport center's scale; rendered altitude
      // uses each position's latitude. Refine the intersection at that latitude.
      for (let i = 0; i < 3; i++) {
        const targetZ =
          viewport.projectPosition([position[0], position[1], elevationOffset])[2] /
          viewport.distanceScales.unitsPerMeter[2];
        position = viewport.unproject(screenPosition, {targetZ});
      }
    }
    return position.slice(0, 2);
  }
}

const MOVE_HANDLE_ICON_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
      <g fill="#fff" stroke="rgba(0,0,0,0.25)" stroke-width="1.5" stroke-linejoin="round">
        <path d="M32 6l8 12h-5v10h-6V18h-5z"/>
        <path d="M58 32l-12 8v-5H36v-6h10v-5z"/>
        <path d="M32 58l-8-12h5V36h6v10h5z"/>
        <path d="M6 32l12-8v5h10v6H18v5z"/>
      </g>
    </svg>`
)}`;

export type BitmapLayerVisConfigSettings = {
  opacity: VisConfigNumber;
  elevationOffset: VisConfigNumber;
  showBounds: VisConfigBoolean;
  editBounds: VisConfigBoolean;
  alignMode: VisConfigBoolean;
  editWarp: VisConfigBoolean;
  rotation: VisConfigNumber;
  warpGrid: VisConfigObject;
  boundsWest: VisConfigNumber;
  boundsSouth: VisConfigNumber;
  boundsEast: VisConfigNumber;
  boundsNorth: VisConfigNumber;
};

export const bitmapVisConfigs = {
  opacity: {
    ...LAYER_VIS_CONFIGS.opacity,
    defaultValue: 1,
    property: 'opacity'
  } as VisConfigNumber,
  elevationOffset: LAYER_VIS_CONFIGS.elevationOffset,
  showBounds: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.showBounds',
    group: 'display',
    property: 'showBounds'
  } as VisConfigBoolean,
  editBounds: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.editBounds',
    group: 'display',
    property: 'editBounds'
  } as VisConfigBoolean,
  alignMode: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.alignMode',
    group: 'display',
    property: 'alignMode'
  } as VisConfigBoolean,
  rotation: {
    type: 'number',
    defaultValue: 0,
    isRanged: false,
    range: [-180, 180],
    step: 0.1,
    label: 'layerVisConfigs.bitmapRotation',
    group: 'display',
    property: 'rotation'
  } as VisConfigNumber,
  editWarp: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.editWarp',
    group: 'display',
    property: 'editWarp'
  } as VisConfigBoolean,
  warpGrid: {
    type: 'object',
    defaultValue: {},
    label: 'layerVisConfigs.editWarp',
    group: 'display',
    property: 'warpGrid'
  } as VisConfigObject,
  boundsWest: {
    type: 'number',
    defaultValue: 0,
    label: 'layerVisConfigs.boundsWest',
    isRanged: false,
    range: [-180, 180],
    step: 0.0001,
    group: 'display',
    property: 'boundsWest'
  } as VisConfigNumber,
  boundsSouth: {
    type: 'number',
    defaultValue: 0,
    label: 'layerVisConfigs.boundsSouth',
    isRanged: false,
    range: [-90, 90],
    step: 0.0001,
    group: 'display',
    property: 'boundsSouth'
  } as VisConfigNumber,
  boundsEast: {
    type: 'number',
    defaultValue: 0,
    label: 'layerVisConfigs.boundsEast',
    isRanged: false,
    range: [-180, 180],
    step: 0.0001,
    group: 'display',
    property: 'boundsEast'
  } as VisConfigNumber,
  boundsNorth: {
    type: 'number',
    defaultValue: 0,
    label: 'layerVisConfigs.boundsNorth',
    isRanged: false,
    range: [-90, 90],
    step: 0.0001,
    group: 'display',
    property: 'boundsNorth'
  } as VisConfigNumber
};

export type AlignControlPoint = {
  uv: [number, number]; // normalized image coordinates (0-1)
  geo: [number, number]; // [lng, lat]
};

// Least-squares scale and midpoint for one projected image axis.
function fitImageAxis(samples: {uv: Point; xy: Point}[], axis: 0 | 1) {
  const n = samples.length;
  const meanUV = samples.reduce((sum, p) => sum + p.uv[axis], 0) / n;
  const meanXY = samples.reduce((sum, p) => sum + p.xy[axis], 0) / n;
  let variance = 0;
  let covariance = 0;
  for (const {uv, xy} of samples) {
    const offset = uv[axis] - meanUV;
    variance += offset * offset;
    covariance += offset * (xy[axis] - meanXY);
  }
  if (n * variance < 1e-12) return null;
  const scale = covariance / variance;
  const midpoint = meanXY + (0.5 - meanUV) * scale;
  const squaredError = samples.reduce(
    (sum, {uv, xy}) => sum + (xy[axis] - midpoint - (uv[axis] - 0.5) * scale) ** 2,
    0
  );
  return {scale, midpoint, squaredError};
}

export default class BitmapOverlayLayer extends Layer {
  declare visConfigSettings: BitmapLayerVisConfigSettings;
  private _editFeatureCollection: any = null;
  private _prevDataBoundsKey = '';
  private _onRedrawNeeded: (() => void) | undefined;
  private _rafId: number | undefined;

  private _transform = lruMemoize(
    (west: number, south: number, east: number, north: number, rotation: number, grid: WarpGrid) =>
      new BitmapTransform([west, south, east, north], rotation, grid)
  );

  private getTransform(bounds: Bounds): BitmapTransform | null {
    const {rotation, warpGrid, editWarp} = this.config.visConfig;
    if ((!rotation && !warpGrid?.points && !editWarp) || !bounds.every(Number.isFinite))
      return null;
    const [w, s, e, n] = bounds;
    const south = Math.max(-MAX_BITMAP_LATITUDE, Math.min(s, n));
    const north = Math.min(MAX_BITMAP_LATITUDE, Math.max(s, n));
    if (w === e || south >= north) return null;
    return this._transform(
      Math.min(w, e),
      south,
      Math.max(w, e),
      north,
      Number.isFinite(rotation) ? rotation : 0,
      warpGrid
    );
  }

  refineWarpGrid(): WarpGrid {
    return refineWarp(this.config.visConfig.warpGrid);
  }

  // Alignment mode state
  alignControlPoints: AlignControlPoint[] = [];
  alignWaitingForMap = false;
  private _pendingUV: [number, number] | null = null;

  constructor(props: {dataId: string; visConfig?: Record<string, any>} & Record<string, any>) {
    super(props);
    this.registerVisConfig(bitmapVisConfigs);
    if (props.visConfig) {
      super.updateLayerVisConfig(this.savedPlacement(props.visConfig));
    }
    this.meta = {};
  }

  validateVisConfig(_dataset: KeplerDataset, visConfig: Record<string, any>): Record<string, any> {
    return this.savedPlacement(visConfig);
  }

  private savedPlacement(visConfig: Record<string, any>) {
    const {alignMode, editBounds, editWarp, ...rest} = visConfig;
    if ('warpGrid' in rest && !validGrid(rest.warpGrid?.points)) rest.warpGrid = {};
    if ('rotation' in rest && !Number.isFinite(rest.rotation)) rest.rotation = 0;
    return rest;
  }

  // --- Alignment mode methods ---

  onAlignImageClick(uv: [number, number]): void {
    this._pendingUV = uv;
    this.alignWaitingForMap = true;
  }

  onAlignMapClick(lngLat: [number, number]): void {
    if (!this._pendingUV) return;
    this.alignControlPoints = [...this.alignControlPoints, {uv: this._pendingUV, geo: lngLat}];
    this._pendingUV = null;
    this.alignWaitingForMap = false;

    if (this.alignControlPoints.length >= 2) {
      this._computeBoundsFromControlPoints();
    }
  }

  resetAlignControlPoints(): void {
    this.alignControlPoints = [];
    this.alignWaitingForMap = false;
    this._pendingUV = null;
  }

  private _computeBoundsFromControlPoints(): void {
    const {boundsWest, boundsSouth, boundsEast, boundsNorth} = this.config.visConfig;
    const transform = this.getTransform([boundsWest, boundsSouth, boundsEast, boundsNorth]);
    const pts = this.alignControlPoints;
    if (
      pts.length < 2 ||
      pts.every(p => p.geo[0] === pts[0].geo[0] && p.geo[1] === pts[0].geo[1]) ||
      pts.some(
        p => ![...p.uv, ...p.geo].every(Number.isFinite) || Math.abs(p.geo[1]) > MAX_BITMAP_LATITUDE
      )
    )
      return;
    // Choose the more east-west image axis. After subtracting the part of
    // world X explained by world Y, easting increases along this axis even
    // for rotated scans.
    const cosine = transform?.cosine ?? 1;
    const sine = transform?.sine ?? 0;
    const useU = Math.abs(cosine) >= Math.abs(sine);
    const slope = useU ? sine / cosine : -cosine / sine;
    const samples = pts.map(p => {
      const uv = transform?.warpedUV(p.uv) ?? p.uv;
      const world = lngLatToWorld(p.geo);
      const axis = useU ? Math.sign(cosine) * uv[0] : -Math.sign(sine) * uv[1];
      return {uv, world, axis, easting: world[0] - slope * world[1]};
    });
    let left = samples[0];
    let right = samples[0];
    for (const sample of samples) {
      if (sample.axis < left.axis) left = sample;
      if (sample.axis > right.axis) right = sample;
    }
    const axisSpan = right.axis - left.axis;
    if (!axisSpan) return;
    const rawSpan = right.easting - left.easting;
    const eastwardSpan =
      rawSpan < 0 ? (rawSpan % MERCATOR_WORLD_WIDTH) + MERCATOR_WORLD_WIDTH : rawSpan;

    // A rotated scan can cross the dateline in either direction between two
    // pixels. Wrapped map clicks can therefore describe more than one scale.
    const wrappedRotation =
      transform && Math.abs(sine) > 1e-12 && pts.every(p => Math.abs(p.geo[0]) <= 180);
    const spans = new Set([eastwardSpan]);
    if (wrappedRotation) {
      const currentSpan =
        axisSpan * (useU ? transform.width / Math.abs(cosine) : transform.height / Math.abs(sine));
      // Test a dateline crossing in either direction, as well as the winding
      // implied by the existing placement of a particularly wide or tall scan.
      spans.add(rawSpan - MERCATOR_WORLD_WIDTH);
      spans.add(rawSpan + MERCATOR_WORLD_WIDTH);
      spans.add(rawSpan);
      spans.add(
        rawSpan + MERCATOR_WORLD_WIDTH * Math.round((currentSpan - rawSpan) / MERCATOR_WORLD_WIDTH)
      );
    }

    let best: {bounds: Bounds; error: number; scaleChange: number} | undefined;
    for (const span of spans) {
      if (span < 0) continue;
      const localSamples = samples.map(p => {
        const expectedEasting = left.easting + ((p.axis - left.axis) / axisSpan) * span;
        const worldCopy = Math.round((expectedEasting - p.easting) / MERCATOR_WORLD_WIDTH);
        const world: Point = [p.world[0] + MERCATOR_WORLD_WIDTH * worldCopy, p.world[1]];
        return {uv: p.uv, xy: transform ? transform.toLocal(world) : world};
      });
      const x = fitImageAxis(localSamples, 0);
      const y = fitImageAxis(localSamples, 1);
      if (!x || !y) continue;
      const width = x.scale;
      const height = -y.scale;
      const midpoint: Point = [x.midpoint, y.midpoint];
      if (wrappedRotation && height <= 0) continue;
      const center = transform ? transform.fromLocal(midpoint) : midpoint;
      if (wrappedRotation) {
        // Canonical longitudes identify a location in every world copy. Keep
        // the fitted image in the copy the user is currently editing.
        center[0] +=
          MERCATOR_WORLD_WIDTH *
          Math.round((transform.center[0] - center[0]) / MERCATOR_WORLD_WIDTH);
      }
      const [west, north] = worldToLngLat([center[0] - width / 2, center[1] + height / 2]);
      const [east, south] = worldToLngLat([center[0] + width / 2, center[1] - height / 2]);
      if (
        ![west, east, north, south].every(Number.isFinite) ||
        east <= west ||
        east - west > 360 + 1e-8 ||
        Math.abs(north) > MAX_BITMAP_LATITUDE ||
        Math.abs(south) > MAX_BITMAP_LATITUDE
      )
        continue;

      // If multiple placements match the landmarks equally well, prefer the
      // one that changes the current width and height the least, proportionally.
      const error = Math.sqrt((x.squaredError + y.squaredError) / samples.length);
      const scaleChange = transform
        ? Math.hypot(width / transform.width - 1, height / transform.height - 1)
        : 0;
      if (
        !best ||
        error < best.error - 1e-8 ||
        (Math.abs(error - best.error) <= 1e-8 && scaleChange < best.scaleChange)
      ) {
        best = {
          bounds: [west, Math.min(south, north), east, Math.max(south, north)],
          error,
          scaleChange
        };
      }
    }
    if (!best) return;
    const [west, south, east, north] = best.bounds;
    this.updateLayerVisConfig({
      boundsWest: west,
      boundsEast: east,
      boundsSouth: south,
      boundsNorth: north
    });
    this._onRedrawNeeded?.();
  }

  updateLayerVisConfig(newVisConfig: Record<string, any>): this {
    const modes = ['editBounds', 'editWarp', 'alignMode'];
    const active = modes.find(mode => newVisConfig[mode] === true);
    const patch = {...newVisConfig};
    if (active) {
      for (const mode of modes) patch[mode] = mode === active;
    }
    if (patch.alignMode === false) this.resetAlignControlPoints();
    super.updateLayerVisConfig(patch);
    return this;
  }

  static findDefaultLayerProps(dataset: KeplerDataset): FindDefaultLayerPropsReturnValue {
    if (dataset.type !== DatasetType.BITMAP) {
      return {props: []};
    }

    const metadata = (dataset.metadata || {}) as BitmapDatasetMetadata;
    const visConfig: Record<string, any> = {};

    if (metadata.bounds) {
      const metaBounds = metadata.bounds;
      if (Array.isArray(metaBounds) && typeof metaBounds[0] === 'number') {
        const [w, s, e, n] = metaBounds as [number, number, number, number];
        visConfig.boundsWest = w;
        visConfig.boundsSouth = s;
        visConfig.boundsEast = e;
        visConfig.boundsNorth = n;
      } else if (Array.isArray(metaBounds) && Array.isArray(metaBounds[0])) {
        const corners = metaBounds as [
          [number, number],
          [number, number],
          [number, number],
          [number, number]
        ];
        const lngs = corners.map(c => c[0]);
        const lats = corners.map(c => c[1]);
        visConfig.boundsWest = Math.min(...lngs);
        visConfig.boundsSouth = Math.min(...lats);
        visConfig.boundsEast = Math.max(...lngs);
        visConfig.boundsNorth = Math.max(...lats);
      }
    }

    return {
      props: [
        {
          label: dataset.label || 'Bitmap',
          isVisible: true,
          visConfig
        }
      ]
    };
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const props: LayerAnimatableProp[] = [
      ...super.animatableProps,
      {
        name: 'elevationOffset',
        label: 'Elevation offset',
        range: this.visConfigSettings.elevationOffset.range,
        step: this.visConfigSettings.elevationOffset.step
      }
    ];
    return props;
  }

  get type(): string {
    return LAYER_TYPES.bitmap;
  }

  get name(): string {
    return 'Bitmap';
  }

  get requireData(): boolean {
    return false;
  }

  get requiredLayerColumns(): string[] {
    return [];
  }

  get layerIcon(): typeof BitmapLayerIcon {
    return BitmapLayerIcon;
  }

  get supportedDatasetTypes(): DatasetType[] {
    return [DatasetType.BITMAP];
  }

  get visualChannels() {
    return {};
  }

  shouldRenderLayer(): boolean {
    return Boolean(this.type && this.config.isVisible);
  }

  getHoverData(): any {
    return null;
  }

  formatLayerData(datasets: KeplerDatasets): Record<string, any> {
    const {dataId} = this.config;
    if (!dataId || !datasets[dataId]) {
      return {};
    }

    const dataset = datasets[dataId];
    const metadata = (dataset.metadata || {}) as BitmapDatasetMetadata;
    const {visConfig} = this.config;

    const bounds: Bounds = [
      visConfig.boundsWest,
      visConfig.boundsSouth,
      visConfig.boundsEast,
      visConfig.boundsNorth
    ];

    const transform = this.getTransform(bounds);
    this.updateMeta({bounds: transform ? transform.extent() : bounds});

    return {
      imageUrl: metadata.imageUrl,
      bounds
    };
  }

  updateLayerMeta(_dataset: KeplerDataset): void {
    // bounds are managed through visConfig, meta.bounds is set in formatLayerData
  }

  renderLayer(opts: any) {
    const {data, layerCallbacks} = opts;
    const {imageUrl, bounds} = data || {};
    if (!imageUrl || !bounds) {
      return [];
    }

    this._onRedrawNeeded = layerCallbacks?.onRedrawNeeded;
    const {visConfig} = this.config;
    const elevationOffset = Number.isFinite(visConfig.elevationOffset)
      ? visConfig.elevationOffset
      : 0;
    // Translate altitude before projection, preserving Mercator image coordinates on the globe.
    const modelMatrix = new Matrix4().translate([0, 0, elevationOffset]);

    const {visible} = this.getDefaultDeckLayerProps(opts);

    // Use live visConfig bounds (handles direct mutations from alignment mode)
    // rather than the potentially stale cached data.bounds from formatLayerData
    const west = visConfig.boundsWest ?? bounds[0];
    const south = visConfig.boundsSouth ?? bounds[1];
    const east = visConfig.boundsEast ?? bounds[2];
    const north = visConfig.boundsNorth ?? bounds[3];
    const dataBoundsKey = `${west},${south},${east},${north}`;

    // Rebuild the editable feature collection only when data.bounds changes
    // (i.e., formatLayerData was re-run due to slider change or other external update).
    // During editing, data.bounds stays stale (cached), so this won't trigger.
    if (dataBoundsKey !== this._prevDataBoundsKey) {
      this._prevDataBoundsKey = dataBoundsKey;
      this._editFeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [west, north],
                  [east, north],
                  [east, south],
                  [west, south],
                  [west, north]
                ]
              ]
            },
            properties: {shape: 'Rectangle'}
          }
        ]
      };
    }

    // Read current bounds from the edit feature collection (source of truth during editing)
    const editCoords = this._editFeatureCollection?.features?.[0]?.geometry?.coordinates?.[0];
    let activeBounds: [number, number, number, number];
    if (editCoords && editCoords.length >= 4) {
      // Use all vertices (excluding closing point which duplicates the first)
      const pts = editCoords.slice(0, -1);
      const lngs = pts.map((c: number[]) => c[0]);
      const lats = pts.map((c: number[]) => c[1]);
      activeBounds = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
    } else {
      activeBounds = [west, south, east, north];
    }

    const isAligning = visConfig.alignMode;
    // Saved/imported bounds may include the poles. Match deck's projection clamp
    // before it computes Mercator texture bounds, without changing the saved bounds.
    const bitmapBounds: [number, number, number, number] = [
      activeBounds[0],
      Math.max(-MAX_BITMAP_LATITUDE, Math.min(MAX_BITMAP_LATITUDE, activeBounds[1])),
      activeBounds[2],
      Math.max(-MAX_BITMAP_LATITUDE, Math.min(MAX_BITMAP_LATITUDE, activeBounds[3]))
    ];

    const transform = this.getTransform(bitmapBounds);
    const warped = transform && (transform.deformed || visConfig.rotation);
    const transitionEnabled = getApplicationConfig().enableGlobeViewTransition;
    const globe = !transitionEnabled && opts.mapState?.globe?.enabled;
    const BitmapLayer: typeof DeckBitmapLayer<object> = transitionEnabled
      ? ViewportBitmapLayer
      : DeckBitmapLayer;
    const bitmapProps = {
      id: `${this.id}${warped ? '-warped' : ''}${globe ? '-globe' : ''}`,
      image: imageUrl,
      bounds: bitmapBounds,
      modelMatrix,
      opacity: visConfig.opacity ?? 1,
      pickable: isAligning,
      visible,
      onClick: isAligning
        ? (info: any): boolean | undefined => {
            if (!this.alignWaitingForMap && info.bitmap?.uv) {
              this.onAlignImageClick(info.bitmap.uv as Point);
              this._onRedrawNeeded?.();
              return true;
            }
            return undefined;
          }
        : undefined
    };
    const layers: any[] = [
      warped && transform
        ? new WarpedBitmapLayer({...bitmapProps, bounds: transform.bounds, transform})
        : new BitmapLayer({...bitmapProps, _imageCoordinateSystem: 'cartesian'})
    ];

    // Visualize alignment control points
    if (visConfig.alignMode && this.alignControlPoints.length > 0) {
      layers.push(
        new ScatterplotLayer({
          id: `${this.id}-align-pts`,
          modelMatrix,
          data: this.alignControlPoints,
          getPosition: (d: AlignControlPoint) => {
            // Keep map-click markers beside the image in flat view as well as globe.
            const expectedLng =
              transform?.position(transform.warpedUV(d.uv))[0] ??
              bitmapBounds[0] + d.uv[0] * (bitmapBounds[2] - bitmapBounds[0]);
            const worldOffset = 360 * Math.round((expectedLng - d.geo[0]) / 360);
            return [d.geo[0] + worldOffset, d.geo[1]];
          },
          getFillColor: [255, 100, 100, 220],
          getRadius: 6,
          radiusUnits: 'pixels',
          pickable: false,
          visible,
          updateTriggers: {
            getPosition: [
              this.alignControlPoints.length,
              bitmapBounds[0],
              bitmapBounds[2],
              transform
            ]
          }
        })
      );
    }

    // Visualize pending point (waiting for map click)
    if (visConfig.alignMode && this._pendingUV) {
      const [u, v] = this._pendingUV;
      const [aW, aS, aE, aN] = bitmapBounds;
      const nw = lngLatToWorld([aW, aN]);
      const se = lngLatToWorld([aE, aS]);
      const position =
        transform?.position(transform.warpedUV([u, v])) ??
        worldToLngLat([nw[0] + u * (se[0] - nw[0]), nw[1] + v * (se[1] - nw[1])]);
      layers.push(
        new ScatterplotLayer({
          id: `${this.id}-align-pending`,
          modelMatrix,
          data: [{position}],
          getPosition: (d: any) => d.position,
          getFillColor: [100, 200, 255, 220],
          getLineColor: [255, 255, 255, 255],
          getRadius: 8,
          radiusUnits: 'pixels',
          stroked: true,
          lineWidthMinPixels: 2,
          pickable: false,
          visible
        })
      );
    }

    if (transform && (visConfig.editWarp || visConfig.editBounds || visConfig.showBounds)) {
      const editing = Boolean(visConfig.editWarp);
      const steps = transform.subdivisions(opts.mapState?.globe?.enabled ? 5 : undefined);
      const paths = transform.lines(steps, editing);
      if (editing) {
        paths.push([
          transform.position(transform.warpedUV([0.5, 0])),
          transform.position(transform.rotationHandle)
        ]);
      }
      layers.push(
        new PathLayer({
          id: `${this.id}-warp-lines`,
          data: paths,
          getPath: path => path,
          getColor: [255, 255, 255, 200],
          getWidth: editing ? 1 : 2,
          widthUnits: 'pixels',
          modelMatrix,
          visible,
          pickable: false
        })
      );
    }

    if (transform && (visConfig.editWarp || visConfig.editBounds)) {
      const warping = Boolean(visConfig.editWarp);
      const handles = warping
        ? [...transform.points, transform.rotationHandle]
        : transform.placementHandles;
      const specialHandle = handles.length - 1; // rotation or translation
      const positions = handles.map(p => transform.position(p));
      layers.push(
        new BitmapBoundsLayer({
          id: warping ? `${this.id}-warp-handles` : `${this.id}-edit`,
          data: {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {type: 'MultiPoint', coordinates: positions}
              }
            ]
          },
          mode: WARP_EDIT_MODE,
          selectedFeatureIndexes: SELECTED_WARP_FEATURE,
          modelMatrix,
          visible,
          pickable: true,
          pickingRadius: 12,
          billboard: false,
          getRadius: 0,
          pointRadiusMinPixels: 0,
          getEditHandlePointColor: handle =>
            handle.properties.positionIndexes[0] === specialHandle
              ? MOVE_HANDLE_COLOR
              : CORNER_HANDLE_COLOR,
          getEditHandlePointRadius: handle =>
            !warping && handle.properties.positionIndexes[0] === specialHandle
              ? MOVE_HANDLE_RADIUS
              : CORNER_HANDLE_RADIUS,
          editHandlePointRadiusMaxPixels: 12,
          editHandlePointRadiusUnits: 'pixels',
          onEdit: ({editType, editContext}) => {
            if (editType !== 'movePosition' && editType !== 'finishMovePosition') return;
            const index = editContext.positionIndexes[0];
            const patch = warping
              ? transform.drag(index, editContext.position)
              : transform.dragPlacement(index, editContext.position);
            if (!patch) return;
            if (layerCallbacks?.onLayerVisConfigChange)
              layerCallbacks.onLayerVisConfigChange(patch);
            else {
              this.updateLayerVisConfig(patch);
              this._onRedrawNeeded?.();
            }
          }
        })
      );
    }

    if (!transform && visConfig.showBounds && !visConfig.editBounds) {
      // Static boundary outline (no interaction)
      const [aW, aS, aE, aN] = activeBounds;
      layers.push(
        new PathLayer({
          id: `${this.id}-bounds`,
          modelMatrix,
          data: [
            [
              [aW, aN],
              [aE, aN],
              [aE, aS],
              [aW, aS],
              [aW, aN]
            ]
          ],
          getPath: (d: any) => d,
          getColor: [255, 255, 255, 200],
          getWidth: 2,
          widthUnits: 'pixels',
          pickable: false,
          visible
        })
      );
    }

    if (visConfig.editBounds && !transform) {
      // @ts-ignore - EditableGeoJsonLayer types are loose
      layers.push(
        new BitmapBoundsLayer({
          id: `${this.id}-edit`,
          modelMatrix,
          // @ts-ignore
          data: this._editFeatureCollection,
          mode: BITMAP_BOUNDS_EDIT_MODE,
          selectedFeatureIndexes: [0],
          pickable: true,
          pickingRadius: 12,
          // Keep the handles on the bitmap surface instead of intersecting it
          // as camera-facing billboards in pitched and globe views.
          billboard: false,
          visible,
          modeConfig: {
            lockRectangles: true
          },
          filled: false,
          stroked: true,
          getLineColor: [255, 255, 255, 200],
          getLineWidth: 2,
          lineWidthUnits: 'pixels',
          getEditHandlePointColor: (handle: {properties?: {editHandleType?: string}}) =>
            handle?.properties?.editHandleType === BITMAP_MOVE_HANDLE_TYPE
              ? MOVE_HANDLE_COLOR
              : CORNER_HANDLE_COLOR,
          getEditHandlePointRadius: (handle: {properties?: {editHandleType?: string}}) =>
            handle?.properties?.editHandleType === BITMAP_MOVE_HANDLE_TYPE
              ? MOVE_HANDLE_RADIUS
              : CORNER_HANDLE_RADIUS,
          editHandlePointRadiusUnits: 'pixels',
          editHandlePointRadiusMaxPixels: 12,
          onEdit: ({updatedData, editType}) => {
            this._editFeatureCollection = updatedData;

            const isFinal =
              editType === 'finishMovePosition' ||
              editType === 'translated' ||
              editType === 'addPosition';

            if (isFinal) {
              // Sync sliders on gesture end
              const geom = updatedData?.features?.[0]?.geometry;
              const coords = geom && 'coordinates' in geom ? (geom as any).coordinates[0] : null;
              if (coords && coords.length >= 5) {
                const pts = coords.slice(0, -1);
                const lngs = pts.map((c: number[]) => c[0]);
                const lats = pts.map((c: number[]) => c[1]);
                this.updateLayerVisConfig({
                  boundsWest: Math.min(...lngs),
                  boundsSouth: Math.min(...lats),
                  boundsEast: Math.max(...lngs),
                  boundsNorth: Math.max(...lats)
                });
              }
              if (this._rafId) {
                cancelAnimationFrame(this._rafId);
                this._rafId = undefined;
              }
              this._onRedrawNeeded?.();
            } else if (!this._rafId) {
              // Throttle live redraws to animation frame rate
              this._rafId = requestAnimationFrame(() => {
                this._rafId = undefined;
                this._onRedrawNeeded?.();
              });
            }
          }
        })
      );
    }

    if (visConfig.editBounds) {
      const [aW, aS, aE, aN] = activeBounds;
      const position = transform?.position(transform.warpedUV([0.5, 0.5])) ?? [
        (aW + aE) / 2,
        (aS + aN) / 2
      ];
      layers.push(
        new IconLayer({
          id: `${this.id}-move-handle`,
          modelMatrix,
          data: [{position}],
          getPosition: (d: {position: [number, number]}) => d.position,
          getIcon: () => ({
            url: MOVE_HANDLE_ICON_URL,
            width: 64,
            height: 64,
            anchorX: 32,
            anchorY: 32
          }),
          getSize: 16,
          sizeUnits: 'pixels',
          billboard: false,
          pickable: false,
          visible
        })
      );
    }

    return layers;
  }
}
