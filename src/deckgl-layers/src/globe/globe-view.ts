// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as DeckCore from '@deck.gl/core';
import {clamp, degrees, radians, vec3, vec4} from '@math.gl/core';
import {GLOBE_MAX_LATITUDE} from '@kepler.gl/constants';
import {GLOBE_COMMON_RADIUS} from './globe-depth-disk-layer';

// deck.gl exposes GlobeView / GlobeController as experimental, underscore-prefixed
// members. Their named type bindings aren't reliably resolvable through the
// package barrel under this project's module resolution, so we pull them off the
// namespace with a loose type. Runtime behavior is unchanged.
const DeckGlobeView = (DeckCore as any)._GlobeView as any;
const GlobeController = (DeckCore as any)._GlobeController as any;
const DeckGlobeViewport = (DeckCore as any)._GlobeViewport as any;

/**
 * Latitude-based zoom adjustment used by deck.gl's GlobeViewport, replicated
 * here so our custom `_constrainZoom` matches deck.gl's coordinate math.
 * See @deck.gl/core globe-viewport.js `zoomAdjust`.
 */
function zoomAdjust(latitude: number): number {
  return Math.log2(Math.PI * Math.cos((latitude * Math.PI) / 180));
}

/**
 * Returns true if the screen pixel `pos` lies within the visible globe
 * silhouette.
 *
 * GlobeViewport.unproject() clamps the ray–sphere discriminant with
 * Math.max(0, r²−d²), so it always returns a valid lng/lat even for
 * off-globe pixels (snapping to the limb).  We replicate the same ray cast
 * but check the discriminant before the clamp using the standard
 * squared-distance-from-origin-to-ray formula: |P₀ × dir|² / |dir|².
 */
function isPixelOnGlobe(viewport: any, pos: [number, number]): boolean {
  const m: number[] = viewport.pixelUnprojectionMatrix;
  if (!m) return true; // conservative fallback if matrix unavailable

  // Cast a ray through the pixel at the near and far planes.
  const p0 = vec4.transformMat4([], [pos[0], pos[1], -1, 1], m);
  const p1 = vec4.transformMat4([], [pos[0], pos[1], 1, 1], m);
  if (p0[3] === 0 || p1[3] === 0) return true; // degenerate projection

  // Perspective-divide to world space.
  const ax = p0[0] / p0[3],
    ay = p0[1] / p0[3],
    az = p0[2] / p0[3];
  const bx = p1[0] / p1[3],
    by = p1[1] / p1[3],
    bz = p1[2] / p1[3];

  // Ray direction.
  const dx = bx - ax,
    dy = by - ay,
    dz = bz - az;

  // Squared distance from the origin (globe center) to the ray:
  //   d² = |P₀ × dir|² / |dir|²
  const cx = ay * dz - az * dy;
  const cy = az * dx - ax * dz;
  const cz = ax * dy - ay * dx;
  const dSqr = (cx * cx + cy * cy + cz * cz) / (dx * dx + dy * dy + dz * dz);

  return dSqr <= GLOBE_COMMON_RADIUS * GLOBE_COMMON_RADIUS;
}

/**
 * Find the globe center that puts the anchor at a given pixel. At a fixed
 * visual scale, unprojecting in an equator-centered viewport gives the pixel's
 * surface vector in the camera target's local east, north and up axes.
 */
function centerForZoomAnchor(
  equatorViewport: any,
  pos: [number, number],
  anchor: number[],
  current: {longitude: number; latitude: number}
) {
  if (!isPixelOnGlobe(equatorViewport, pos)) return null;

  const [east, minusUp, north] = equatorViewport.projectPosition(equatorViewport.unproject(pos));
  const up = -minusUp;
  const anchorZ = GLOBE_COMMON_RADIUS * Math.sin(radians(anchor[1]));

  // Solve anchorZ = north * cos(latitude) + up * sin(latitude).
  const sinAngle = anchorZ / Math.hypot(north, up);
  if (Math.abs(sinAngle) > 1 + Number.EPSILON) return null;
  const angle = Math.asin(clamp(sinAngle, -1, 1));
  const tilt = Math.atan2(north, up);

  // The roots can lie on opposite meridians. The largest dot product gives
  // the smallest angular displacement from the current center on the sphere.
  const currentPosition = equatorViewport.projectPosition([current.longitude, current.latitude]);
  let best: {longitude: number; latitude: number} | null = null;
  let bestAlignment = -Infinity;
  for (const root of [angle, (angle < 0 ? -Math.PI : Math.PI) - angle]) {
    // Wrap to (-π, π]. A center past a pole would need an upside-down camera,
    // so it is not a north-up solution.
    const lat = Math.atan2(Math.sin(root - tilt), Math.cos(root - tilt));
    if (Math.abs(lat) > Math.PI / 2 + 1e-12) continue;
    const latitude = degrees(lat);
    const meridian = up * Math.cos(lat) - north * Math.sin(lat);
    const longitude = anchor[0] - degrees(Math.atan2(east, meridian));
    const position = equatorViewport.projectPosition([longitude, latitude]);
    const alignment = vec3.dot(currentPosition, position);
    if (alignment > bestAlignment) {
      bestAlignment = alignment;
      best = {longitude, latitude};
    }
  }
  // Apply the latitude band only after picking the nearest root. When the
  // nearest center lies beyond the band (an anchor across the pole), the other
  // root sits on the opposite meridian, and jumping there flips the camera to
  // the far side of the globe. Report the anchor as unreachable instead.
  if (best && Math.abs(best.latitude) > GLOBE_MAX_LATITUDE + 1e-9) return null;
  return best;
}

/**
 * Custom GlobeController that restores zoom-to-cursor behavior.
 *
 * In deck.gl 9.x, the default GlobeController's GlobeState.zoom() ignores the
 * cursor position and always zooms toward the center. This controller patches
 * that behavior by overriding the ControllerState's zoom method to pan the
 * globe under the cursor while zooming, so zoom-to-cursor works the same way it
 * does for the 2D MapController.
 */
class ZoomToCursorGlobeController extends GlobeController {
  constructor(...args: any[]) {
    super(...args);
    const OriginalGlobeState = this.ControllerState;

    // Tracks when the most recent off-globe wheel-zoom tick fired.
    // Stored as a controller-level closure variable rather than in ViewState
    // because deck.gl's Controller never calls zoomEnd() for wheel events —
    // only for pinch/touch — so there is no reliable hook to clear a
    // ViewState-based sentinel after a wheel scroll session ends.
    // A simple timestamp lets us detect when a new scroll burst has started
    // (after 200 ms without an off-globe tick) so cursor-anchored
    // zoom can resume naturally on the next independent scroll.
    let offGlobeZoomAt: number | null = null;

    // Create patched GlobeState that supports zoom-to-cursor
    this.ControllerState = class PatchedGlobeState extends OriginalGlobeState {
      // Constrain the camera target to a latitude band around the equator so the
      // view can't be centered on the poles. deck.gl's applyConstraints clamps
      // latitude to ~85°, which still lets the camera look straight at a pole.
      applyConstraints(props: any) {
        const result = super.applyConstraints(props);
        const clampedLatitude = clamp(result.latitude, -GLOBE_MAX_LATITUDE, GLOBE_MAX_LATITUDE);
        if (clampedLatitude !== result.latitude) {
          // deck.gl couples zoom to latitude via zoomAdjust; when we further
          // clamp latitude, re-apply the same delta so zoom stays consistent.
          result.zoom += zoomAdjust(clampedLatitude) - zoomAdjust(result.latitude);
          result.latitude = clampedLatitude;
        }
        return result;
      }

      // deck.gl's GlobeState._constrainZoom derives a minimum zoom from `maxBounds`
      // that forces the globe to fill the viewport. That bounds-based minimum
      // (~3 for a typical window) overrides any configured `minZoom`, so the user
      // can never zoom out far enough to see the whole globe small on screen.
      // Override it to honor only the configured minZoom/maxZoom (plus the same
      // latitude adjustment deck.gl uses), ignoring the bounds-based floor.
      _constrainZoom(zoom: number, props?: any) {
        props = props || (this as any).getViewportProps();
        const {latitude, maxZoom} = props;
        let {minZoom} = props;
        if (minZoom === undefined || minZoom === null) {
          minZoom = 0;
        }
        const ZOOM0 = zoomAdjust(0);
        const zoomAdjustment = zoomAdjust(latitude) - ZOOM0;
        return clamp(zoom, minZoom + zoomAdjustment, maxZoom + zoomAdjustment);
      }

      zoomStart({pos}: {pos: [number, number]}) {
        const props = this.getViewportProps();
        const viewport = this.makeViewport(props);
        return this._getUpdatedState({
          startZoomLngLat: isPixelOnGlobe(viewport, pos) ? viewport.unproject(pos) : null,
          // Pinch scale is cumulative. Store its starting zoom at the equator
          // so moving the camera in latitude never changes the gesture's scale.
          startZoom: props.zoom - zoomAdjust(props.latitude) + zoomAdjust(0)
        });
      }

      zoom({
        pos,
        startPos,
        scale
      }: {
        pos: [number, number];
        startPos?: [number, number];
        scale: number;
      }) {
        const {startZoom, startZoomLngLat} = this.getState();
        const props = this.getViewportProps();
        const latitudeAdjustment = zoomAdjust(props.latitude) - zoomAdjust(0);
        const equatorZoom = this._constrainZoom(
          (startZoom ?? props.zoom - latitudeAdjustment) + Math.log2(scale),
          {...props, latitude: 0}
        );
        const zoom = equatorZoom + latitudeAdjustment;

        let anchor = startZoomLngLat;
        if (startZoom == null) {
          const anchorViewport = this.makeViewport(props);
          const anchorPixel = startPos || pos;
          const now = Date.now();
          if (!isPixelOnGlobe(anchorViewport, anchorPixel)) {
            offGlobeZoomAt = now;
          } else if (offGlobeZoomAt === null || now - offGlobeZoomAt >= 200) {
            offGlobeZoomAt = null;
            anchor = anchorViewport.unproject(anchorPixel);
          }
        }
        if (!anchor || !Number.isFinite(anchor[0]) || !Number.isFinite(anchor[1])) {
          return this._getUpdatedState({zoom});
        }

        const equatorViewport = this.makeViewport({
          ...props,
          longitude: 0,
          latitude: 0,
          zoom: equatorZoom
        });
        const center = centerForZoomAnchor(equatorViewport, pos, anchor, props);
        if (!center) return this._getUpdatedState({zoom});

        return this._getUpdatedState({
          ...center,
          zoom: equatorZoom + (zoomAdjust(center.latitude) - zoomAdjust(0))
        });
      }

      // Clear the persisted pinch anchor at gesture end.
      zoomEnd() {
        return (this as any)._getUpdatedState({
          startZoom: null,
          startZoomLngLat: null
        });
      }

      // Exact, cursor-anchored pan: the geo point grabbed on mousedown stays
      // locked under the cursor for the whole drag.
      //
      // deck.gl 9.x's GlobeController pans with a *linearized, center-anchored*
      // rotation (GlobeViewport.panByPosition([lng,lat,zoom], pixel, startPixel):
      // longitude += (0.25/scale)*(startPixel-pixel)). Because the anchor is the
      // view CENTER rather than the grabbed point, the first drag frame snaps the
      // center to satisfy the linear approximation, producing the visible "jump to
      // the side/up" at the start of a pan (most noticeable at high zoom), after
      // which incremental deltas track fine. The exact anchor below removes that
      // first-frame snap.
      panStart({pos}: {pos: [number, number]}) {
        const viewport = (this as any).makeViewport((this as any).getViewportProps());
        // If the mousedown pixel is outside the globe silhouette, store `false`
        // as an explicit sentinel so that every subsequent `pan` call for this
        // gesture is a no-op.  We can't rely on `_unproject(pos)` returning
        // undefined here because GlobeViewport.unproject clamps the
        // ray–sphere discriminant to 0 via Math.max(0, …), which means it
        // always returns a valid-looking lng/lat even for off-globe pixels.
        if (!isPixelOnGlobe(viewport, pos)) {
          return (this as any)._getUpdatedState({startPanLngLat: false});
        }
        return (this as any)._getUpdatedState({
          startPanLngLat: (this as any)._unproject(pos)
        });
      }

      pan({pos, startPos}: {pos: [number, number]; startPos?: [number, number]}) {
        const storedStart = (this as any).getState().startPanLngLat;

        const props = (this as any).getViewportProps();
        const viewport = (this as any).makeViewport(props);

        // `false` means the drag started outside the globe. If the cursor has
        // now moved onto the globe, latch the current position as the anchor
        // so rotation begins from the entry point. Otherwise stay frozen.
        if (storedStart === false) {
          if (!isPixelOnGlobe(viewport, pos)) {
            return this;
          }
          // Cursor just entered the globe — establish the anchor and return
          // without moving; the next pan event will apply the first delta.
          return (this as any)._getUpdatedState({
            startPanLngLat: (this as any)._unproject(pos)
          });
        }

        const startPanLngLat = storedStart || (this as any)._unproject(startPos);
        if (!startPanLngLat) {
          return this;
        }

        // Once the cursor leaves the globe silhouette mid-drag, freeze the view.
        // viewport.unproject() snaps off-globe pixels to the nearest limb point
        // (via Math.max(0, …) in its ray–sphere discriminant), so without this
        // guard the globe would keep rotating toward the edge as the cursor moves
        // further outside.
        if (!isPixelOnGlobe(viewport, pos)) {
          return this;
        }

        const fromPosition = viewport.unproject(pos);

        const longitude = startPanLngLat[0] - fromPosition[0] + props.longitude;
        let latitude = startPanLngLat[1] - fromPosition[1] + props.latitude;
        latitude = clamp(latitude, -GLOBE_MAX_LATITUDE, GLOBE_MAX_LATITUDE);

        // deck.gl 9's GlobeViewport scale = 2^(zoom - zoomAdjust(latitude)), so a
        // constant zoom would make the globe grow on screen as the center moves
        // toward the poles. Re-couple zoom to the new latitude (as deck.gl 9's own
        // pan does) to keep the on-screen scale — and thus tile LOD — constant.
        const visualZoom = props.zoom - zoomAdjust(props.latitude);
        const zoom = visualZoom + zoomAdjust(latitude);

        return (this as any)._getUpdatedState({longitude, latitude, zoom});
      }

      panEnd() {
        return (this as any)._getUpdatedState({startPanLngLat: null});
      }
    } as any;
  }
}

/**
 * Custom GlobeView that uses zoom-to-cursor controller behavior.
 */
export class KeplerGlobeView extends DeckGlobeView {
  // Forward constructor props to deck.gl's GlobeView. Declared explicitly because
  // the base class is loosely typed (see DeckGlobeView above), which would
  // otherwise surface a parameterless constructor to callers.
  constructor(props?: any) {
    super(props);
  }

  get ControllerType() {
    return ZoomToCursorGlobeController;
  }

  // deck.gl 9's GlobeView.getViewportType() swaps the viewport class based on zoom:
  //   `return viewState.zoom > 12 ? WebMercatorViewport : GlobeViewport;`
  // Crossing zoom 12 therefore recomputes tile bounds with completely different
  // projection math (globe vs flat mercator). That makes deck's TileLayer/MVTLayer
  // reselect tiles inconsistently across the boundary — mixed LODs (e.g. a z4 tile
  // next to z11), a visible "flicker" at 12, and tiles that get dropped and stick
  // as black/empty quads (most often crossing 12 on the way *out*).
  //
  // Force GlobeViewport at every zoom to eliminate the z=12 viewport swap so tile
  // selection stays consistent. The trade-off is that zoom > 12 now uses float32
  // globe precision (deck's documented "no high-precision rendering > 12" limit)
  // instead of switching to mercator — far preferable to the black quads.
  getViewportType() {
    return DeckGlobeViewport;
  }
}

KeplerGlobeView.displayName = 'KeplerGlobeView';
