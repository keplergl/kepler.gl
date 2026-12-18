// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DrawPolygonByDraggingMode} from '@deck.gl-community/editable-layers';
import type {
  DraggingEvent,
  FeatureCollection,
  ModeProps,
  StartDraggingEvent,
  StopDraggingEvent
} from '@deck.gl-community/editable-layers';

export const LASSO_SHAPE = 'Lasso';

/** Skip pointer positions closer than this to the last vertex, in screen pixels. */
export const LASSO_MIN_VERTEX_DISTANCE_PX = 4;

/** Ignore lassos whose screen bounds are narrower or shorter than this, in pixels. */
export const LASSO_MIN_SIZE_PX = 8;

type ModeEventProps = ModeProps<any>;

/** A traced path counts as flat when every point is within this distance of one line, in pixels. */
export const LASSO_MIN_THICKNESS_PX = 1;

/**
 * Returns true when the screen path encloses a region, i.e. its points do not all lie on one line.
 * This is measured in screen space, where the shape is drawn, so it is independent of the map
 * projection and of coordinate magnitude, and it accepts self-intersecting paths such as a
 * figure-eight whose signed area cancels out.
 */
function enclosesRegion(points: number[][]): boolean {
  if (points.length < 3) return false;
  const [x0, y0] = points[0];
  // Use the point farthest from the first one as the reference line.
  let far = points[0];
  let farDistance = 0;
  for (const point of points) {
    const distance = Math.hypot(point[0] - x0, point[1] - y0);
    if (distance > farDistance) {
      far = point;
      farDistance = distance;
    }
  }
  if (farDistance === 0) return false;
  const dx = far[0] - x0;
  const dy = far[1] - y0;
  return points.some(
    ([x, y]) => Math.abs(dx * (y - y0) - dy * (x - x0)) / farDistance >= LASSO_MIN_THICKNESS_PX
  );
}

/**
 * Draws a freehand polygon while the mouse is pressed and dragged.
 * Releasing the mouse closes the shape and adds it as a feature with `shape: 'Lasso'`.
 * Clicks do nothing, and Escape cancels the shape being drawn.
 */
export class DrawLassoMode extends DrawPolygonByDraggingMode {
  screenSequence: number[][] = [];

  addLassoPosition(event: StartDraggingEvent | DraggingEvent | StopDraggingEvent): boolean {
    const {mapCoords, screenCoords} = event;
    if (
      !mapCoords ||
      !screenCoords ||
      ![mapCoords[0], mapCoords[1], screenCoords[0], screenCoords[1]].every(Number.isFinite)
    ) {
      return false;
    }

    const last = this.screenSequence[this.screenSequence.length - 1];
    if (
      last &&
      Math.hypot(screenCoords[0] - last[0], screenCoords[1] - last[1]) <
        LASSO_MIN_VERTEX_DISTANCE_PX
    ) {
      return false;
    }

    this.screenSequence.push(screenCoords);
    this.addClickSequence(event);
    return true;
  }

  resetLasso(): void {
    this.resetClickSequence();
    this.screenSequence = [];
    // @ts-expect-error cancel() is added by lodash.throttle and is not typed
    this.handleDraggingThrottled?.cancel?.();
    this.handleDraggingThrottled = null;
  }

  isLassoLargeEnough(): boolean {
    const xs = this.screenSequence.map(p => p[0]);
    const ys = this.screenSequence.map(p => p[1]);
    return (
      Math.max(...xs) - Math.min(...xs) >= LASSO_MIN_SIZE_PX &&
      Math.max(...ys) - Math.min(...ys) >= LASSO_MIN_SIZE_PX
    );
  }

  createTentativeFeature(props: ModeProps<FeatureCollection>) {
    const tentative = super.createTentativeFeature(props);
    const pointer = props.lastPointerMoveEvent?.screenCoords;
    const screenPath = pointer ? [...this.screenSequence, pointer] : this.screenSequence;
    // Collapsed polygon strokes can produce unbounded joins in deck.gl.
    // Show the path as a line until the traced shape encloses a region on screen.
    if (tentative.geometry.type === 'Polygon' && !enclosesRegion(screenPath)) {
      return {
        ...tentative,
        geometry: {
          type: 'LineString' as const,
          coordinates: tentative.geometry.coordinates[0].slice(0, -1)
        }
      };
    }
    return tentative;
  }

  handleStartDragging(event: StartDraggingEvent, props: ModeEventProps) {
    this.resetLasso();
    super.handleStartDragging(event, props);
    this.addLassoPosition(event);
  }

  handleDraggingAux(event: DraggingEvent, props: ModeEventProps) {
    if (this.addLassoPosition(event)) {
      props.onEdit({
        updatedData: props.data,
        editType: 'addTentativePosition',
        editContext: {position: event.mapCoords}
      });
    }
  }

  handleStopDragging(event: StopDraggingEvent, props: ModeEventProps) {
    if (!this.handleDraggingThrottled) {
      return;
    }
    this.addLassoPosition(event);
    const positions = [...this.getClickSequence()];
    const isValid = this.isLassoLargeEnough() && enclosesRegion(this.screenSequence);
    this.resetLasso();

    if (isValid) {
      const editAction = this.getAddFeatureOrBooleanPolygonAction(
        {type: 'Polygon', coordinates: [[...positions, positions[0]]]},
        props,
        {shape: LASSO_SHAPE}
      );
      if (editAction) {
        props.onEdit(editAction);
        return;
      }
    }

    props.onEdit({updatedData: props.data, editType: 'cancelFeature', editContext: {}});
  }

  handleKeyUp(event: KeyboardEvent, props: ModeEventProps) {
    // The shape is finished by releasing the mouse, so only Escape is handled here.
    if (event.key === 'Escape') {
      this.resetLasso();
      props.onEdit({updatedData: props.data, editType: 'cancelFeature', editContext: {}});
    }
  }
}
