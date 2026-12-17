// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DrawPolygonByDraggingMode} from '@deck.gl-community/editable-layers';
import type {
  DraggingEvent,
  FeatureCollection,
  ModeProps,
  Position,
  StartDraggingEvent,
  StopDraggingEvent
} from '@deck.gl-community/editable-layers';

export const LASSO_SHAPE = 'Lasso';

/** Skip pointer positions closer than this to the last vertex, in screen pixels. */
export const LASSO_MIN_VERTEX_DISTANCE_PX = 4;

/** Ignore lassos whose screen bounds are narrower or shorter than this, in pixels. */
export const LASSO_MIN_SIZE_PX = 8;

type ModeEventProps = ModeProps<any>;

function getRingArea(positions: Position[]): number {
  let area = 0;
  for (let i = 0; i < positions.length; i++) {
    const [x1, y1] = positions[i];
    const [x2, y2] = positions[(i + 1) % positions.length];
    area += x1 * y2 - x2 * y1;
  }
  return area / 2;
}

function hasArea(positions: Position[]): boolean {
  return (
    positions.length > 2 &&
    positions.every(position => Number.isFinite(position[0]) && Number.isFinite(position[1])) &&
    getRingArea(positions) !== 0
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
    // Collapsed polygon strokes can produce unbounded joins in deck.gl.
    // Show the path as a line until the traced shape encloses an area.
    if (tentative.geometry.type === 'Polygon' && !hasArea(tentative.geometry.coordinates[0])) {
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
    const largeEnough = this.isLassoLargeEnough();
    this.resetLasso();

    if (largeEnough && hasArea(positions)) {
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
