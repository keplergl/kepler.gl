// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {LayerAnimatableProp} from '@kepler.gl/types';
import {
  BitmapLayer as DeckBitmapLayer,
  IconLayer,
  PathLayer,
  ScatterplotLayer
} from '@deck.gl/layers';
import {EditableGeoJsonLayer} from '@deck.gl-community/editable-layers';
import {WebMercatorViewport, type UpdateParameters} from '@deck.gl/core';
import {Matrix4} from '@math.gl/core/matrix';
import {lngLatToWorld, worldToLngLat} from '@math.gl/web-mercator';

import Layer from '../base-layer';
import BitmapLayerIcon from './bitmap-layer-icon';
import {BITMAP_BOUNDS_EDIT_MODE, BITMAP_MOVE_HANDLE_TYPE} from './bitmap-bounds-edit-mode';
import {FindDefaultLayerPropsReturnValue} from '../layer-utils';
import {
  LAYER_VIS_CONFIGS,
  LAYER_TYPES,
  DatasetType,
  BitmapDatasetMetadata,
  BitmapBounds
} from '@kepler.gl/constants';
import {KeplerTable as KeplerDataset, Datasets as KeplerDatasets} from '@kepler.gl/table';
import {VisConfigNumber, VisConfigBoolean} from '@kepler.gl/types';

// deck.gl's Mercator shader clamps latitudes outside this range.
const MAX_BITMAP_LATITUDE = 89.9;

const CORNER_HANDLE_COLOR: [number, number, number, number] = [255, 200, 0, 255];
const MOVE_HANDLE_COLOR: [number, number, number, number] = [38, 181, 242, 255];
const MOVE_HANDLE_RADIUS = 10;
const CORNER_HANDLE_RADIUS = 6;

class KeplerBitmapLayer extends DeckBitmapLayer {
  static layerName = 'KeplerBitmapLayer';

  shouldUpdateState(params: UpdateParameters<this>) {
    return !this.state.model || super.shouldUpdateState(params);
  }

  updateState(params: UpdateParameters<this>) {
    // Alpha.3 initializes the model on an extension change, which can be absent on a new layer.
    super.updateState(
      this.state.model
        ? params
        : {
            ...params,
            changeFlags: {...params.changeFlags, extensionsChanged: true, projectionChanged: true}
          }
    );
  }
}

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

export default class BitmapOverlayLayer extends Layer {
  declare visConfigSettings: BitmapLayerVisConfigSettings;
  private _editFeatureCollection: any = null;
  private _prevDataBoundsKey = '';
  private _onRedrawNeeded: (() => void) | undefined;
  private _rafId: number | undefined;

  // Alignment mode state
  alignControlPoints: AlignControlPoint[] = [];
  alignWaitingForMap = false;
  private _pendingUV: [number, number] | null = null;

  constructor(props: {dataId: string; visConfig?: Record<string, any>} & Record<string, any>) {
    super(props);
    this.registerVisConfig(bitmapVisConfigs);
    if (props.visConfig) {
      const {alignMode: _, editBounds: __, ...persistedVisConfig} = props.visConfig;
      super.updateLayerVisConfig(persistedVisConfig);
    }
    this.meta = {};
  }

  validateVisConfig(_dataset: KeplerDataset, visConfig: Record<string, any>): Record<string, any> {
    const {alignMode: _, editBounds: __, ...rest} = visConfig;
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
    const pts = this.alignControlPoints;
    if (pts.length < 2) return;

    // Image U increases eastward. Anchor the longitude branch to the outermost
    // image points, not click order or the shortest arc: -170 -> 170 remains a
    // 340-degree image, while 170 -> -170 becomes 170 -> 190.
    let left = pts[0];
    let right = pts[0];
    for (const p of pts) {
      if (![...p.uv, ...p.geo].every(Number.isFinite) || Math.abs(p.geo[1]) > MAX_BITMAP_LATITUDE)
        return;
      if (p.uv[0] < left.uv[0]) left = p;
      if (p.uv[0] > right.uv[0]) right = p;
    }
    const uSpan = right.uv[0] - left.uv[0];
    if (!uSpan) return;
    const rawLngSpan = right.geo[0] - left.geo[0];
    const lngSpan = rawLngSpan < 0 ? (rawLngSpan % 360) + 360 : rawLngSpan;

    // The bitmap interpolates UVs in Mercator space, so fit projected Y, not latitude.
    // Solve affine: lng = a * u + b, mercatorY = c * v + d
    // From 2+ points, use least squares (for 2 points, exact solution)
    const n = pts.length;
    let sumU = 0,
      sumLng = 0,
      sumUU = 0,
      sumULng = 0;
    let sumV = 0,
      sumY = 0,
      sumVV = 0,
      sumVY = 0;
    for (const p of pts) {
      const [u, v] = p.uv;
      const [rawLng, lat] = p.geo;
      // Use the same world copy as the endpoint fit. Unlike sequential wrapping,
      // this tolerates repeated U values and small inaccuracies in map clicks.
      const expectedLng = left.geo[0] + ((u - left.uv[0]) / uSpan) * lngSpan;
      const lng = rawLng + 360 * Math.round((expectedLng - rawLng) / 360);
      const y = lngLatToWorld([lng, lat])[1];
      sumU += u;
      sumLng += lng;
      sumUU += u * u;
      sumULng += u * lng;
      sumV += v;
      sumY += y;
      sumVV += v * v;
      sumVY += v * y;
    }

    // lng = a*u + b (solve for a, b)
    const detU = n * sumUU - sumU * sumU;
    if (Math.abs(detU) < 1e-12) return;
    const a = (n * sumULng - sumU * sumLng) / detU;
    const b = (sumLng - a * sumU) / n;

    // mercatorY = c*v + d (solve for c, d)
    const detV = n * sumVV - sumV * sumV;
    if (Math.abs(detV) < 1e-12) return;
    const c = (n * sumVY - sumV * sumY) / detV;
    const d = (sumY - c * sumV) / n;

    // Bounds: image corners are (0,0), (1,0), (1,1), (0,1)
    // UV origin (0,0) = top-left of image, (1,1) = bottom-right
    const west = b; // u=0
    const east = a + b; // u=1
    const north = worldToLngLat([0, d])[1]; // v=0 (top of image)
    const south = worldToLngLat([0, c + d])[1]; // v=1 (bottom of image)

    // Closely spaced image points can extrapolate across multiple worlds.
    // Allow floating-point roundoff for valid full-world fits.
    if (
      ![west, east, north, south].every(Number.isFinite) ||
      east <= west ||
      east - west > 360 + 1e-8 ||
      Math.abs(north) > MAX_BITMAP_LATITUDE ||
      Math.abs(south) > MAX_BITMAP_LATITUDE
    )
      return;

    this.updateLayerVisConfig({
      boundsWest: west,
      boundsEast: east,
      boundsSouth: Math.min(south, north),
      boundsNorth: Math.max(south, north)
    });

    this._onRedrawNeeded?.();
  }

  updateLayerVisConfig(newVisConfig: Record<string, any>): this {
    if ('alignMode' in newVisConfig && !newVisConfig.alignMode) {
      this.resetAlignControlPoints();
    }
    // Make alignMode and editBounds mutually exclusive
    if (newVisConfig.alignMode && this.config.visConfig.editBounds) {
      newVisConfig.editBounds = false;
    }
    if (newVisConfig.editBounds && this.config.visConfig.alignMode) {
      newVisConfig.alignMode = false;
      this.resetAlignControlPoints();
    }
    super.updateLayerVisConfig(newVisConfig);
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

    const bounds: BitmapBounds = [
      visConfig.boundsWest,
      visConfig.boundsSouth,
      visConfig.boundsEast,
      visConfig.boundsNorth
    ];

    this.updateMeta({bounds});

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

    const layers: any[] = [
      new KeplerBitmapLayer({
        // BitmapLayer caches its mesh and texture uniforms across viewport changes.
        id: `${this.id}${opts.mapState?.globe?.enabled ? '-globe' : ''}`,
        image: imageUrl,
        // Keep the texture in the alignment solver's Mercator plane, including on a globe.
        _imageCoordinateSystem: 'cartesian',
        bounds: bitmapBounds,
        modelMatrix,
        opacity: visConfig.opacity ?? 1,
        pickable: isAligning,
        visible,
        onClick: isAligning
          ? (info: any): boolean | undefined => {
              if (!this.alignWaitingForMap && info.bitmap?.uv) {
                this.onAlignImageClick(info.bitmap.uv as [number, number]);
                this._onRedrawNeeded?.();
                return true;
              }
              return undefined;
            }
          : undefined
      })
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
            const expectedLng = bitmapBounds[0] + d.uv[0] * (bitmapBounds[2] - bitmapBounds[0]);
            const worldOffset = 360 * Math.round((expectedLng - d.geo[0]) / 360);
            return [d.geo[0] + worldOffset, d.geo[1]];
          },
          getFillColor: [255, 100, 100, 220],
          getRadius: 6,
          radiusUnits: 'pixels',
          pickable: false,
          visible,
          updateTriggers: {
            getPosition: [this.alignControlPoints.length, bitmapBounds[0], bitmapBounds[2]]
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
      const position = worldToLngLat([nw[0] + u * (se[0] - nw[0]), nw[1] + v * (se[1] - nw[1])]);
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

    if (visConfig.showBounds && !visConfig.editBounds) {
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

    if (visConfig.editBounds) {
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

      const [aW, aS, aE, aN] = activeBounds;
      layers.push(
        new IconLayer({
          id: `${this.id}-move-handle`,
          modelMatrix,
          data: [{position: [(aW + aE) / 2, (aS + aN) / 2]}],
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
