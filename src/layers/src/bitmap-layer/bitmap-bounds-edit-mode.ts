// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  CompositeMode,
  GeoJsonEditMode,
  ModifyMode,
  TranslateMode
} from '@deck.gl-community/editable-layers';

// Use the library's non-vertex handle type so ModifyMode does not treat this as a corner.
// ('move' is not in EditHandleType: existing | intermediate | snap-* | scale | rotate)
export const BITMAP_MOVE_HANDLE_TYPE = 'scale';

type PickLike = {isGuide?: boolean; object?: any};

function isMoveHandlePick(picks?: PickLike[]): boolean {
  return Boolean(
    picks?.some(
      pick =>
        pick?.isGuide &&
        pick?.object?.properties?.guideType === 'editHandle' &&
        pick?.object?.properties?.editHandleType === BITMAP_MOVE_HANDLE_TYPE
    )
  );
}

/**
 * Only the center handle may translate the rectangle. Dragging the bitmap
 * itself (or a corner) must not move it, so the map can still pan.
 */
class BitmapTranslateMode extends TranslateMode {
  private _pointerLng = 0;

  handlePointerMove(event, props) {
    this._isTranslatable = isMoveHandlePick(event?.pointerDownPicks || event?.picks);
    this.updateCursor(props);
  }

  handleStartDragging(event, props) {
    this._isTranslatable = isMoveHandlePick(event?.picks);
    this._pointerLng = event?.pointerDownMapCoords?.[0] ?? event?.mapCoords?.[0] ?? 0;
    super.handleStartDragging(event, props);
  }

  handleDragging(event, props) {
    this._isTranslatable = isMoveHandlePick(event?.pointerDownPicks);
    super.handleDragging(event, props);
  }

  /**
   * Shift every corner by the same longitude/latitude offset. The library's
   * geodesic translation bends a large rectangle into a trapezoid, while the
   * bitmap is drawn from the rectangle's bounds.
   */
  getTranslateAction(startDragPoint, currentPoint, editType, props) {
    const geometry: any = this._geometryBeforeTranslate;
    if (!geometry || !startDragPoint || !currentPoint) return null;

    // Globe picking wraps at +/-180. Follow the pointer across the dateline.
    const lng = currentPoint[0] + 360 * Math.round((this._pointerLng - currentPoint[0]) / 360);
    this._pointerLng = lng;
    const dLng = lng - startDragPoint[0];

    const lats = geometry.features.flatMap(feature =>
      feature.geometry.coordinates.flat().map(point => point[1])
    );
    // Keep the whole image between the poles.
    const dLat = Math.max(
      -90 - Math.min(...lats),
      Math.min(90 - Math.max(...lats), currentPoint[1] - startDragPoint[1])
    );

    const features = [...props.data.features];
    props.selectedIndexes.forEach((selectedIndex, i) => {
      const feature = geometry.features[i];
      features[selectedIndex] = {
        ...features[selectedIndex],
        geometry: {
          ...feature.geometry,
          coordinates: feature.geometry.coordinates.map(ring =>
            ring.map(([x, y, ...rest]) => [x + dLng, y + dLat, ...rest])
          )
        }
      };
    });

    return {
      updatedData: {...props.data, features},
      editType,
      editContext: {featureIndexes: props.selectedIndexes}
    };
  }
}

/**
 * Corner resize must not treat the center move handle as a vertex.
 * Skip modify when that handle is the drag target so TranslateMode can
 * move the whole rectangle.
 */
class BitmapModifyMode extends ModifyMode {
  handlePointerMove(event, props) {
    if (isMoveHandlePick(event?.picks)) {
      props.onUpdateCursor('move');
      return;
    }
    super.handlePointerMove(event, props);
  }

  handleStartDragging(event, props) {
    if (isMoveHandlePick(event?.picks)) {
      return;
    }
    super.handleStartDragging(event, props);
  }

  handleDragging(event, props) {
    if (isMoveHandlePick(event?.pointerDownPicks)) {
      return;
    }
    super.handleDragging(event, props);
  }

  handleStopDragging(event, props) {
    if (isMoveHandlePick(event?.pointerDownPicks)) {
      return;
    }
    super.handleStopDragging(event, props);
  }

  _dragEditHandle(editType, props, editHandle, event) {
    const {featureIndex, positionIndexes} = editHandle.properties;
    const ring = props.data.features[featureIndex].geometry.coordinates[positionIndexes[0]];
    const previousLng = ring[positionIndexes[1]][0];
    const [lng, ...rest] = event.mapCoords;

    // Globe picking wraps at +/-180. Keep each drag update beside the current
    // corner, including mouse release, without shortening wide image bounds.
    super._dragEditHandle(editType, props, editHandle, {
      ...event,
      mapCoords: [lng + 360 * Math.round((previousLng - lng) / 360), ...rest]
    });
  }
}

/**
 * Rectangle edit mode: yellow corners resize, center handle moves the bitmap.
 */
export class BitmapBoundsEditMode extends CompositeMode {
  constructor() {
    super([
      new BitmapTranslateMode() as unknown as GeoJsonEditMode,
      new BitmapModifyMode() as unknown as GeoJsonEditMode
    ]);
  }

  getGuides(props) {
    const guides = super.getGuides(props);
    const selectedIndex = props.selectedIndexes?.[0];
    const feature =
      typeof selectedIndex === 'number' ? props.data?.features?.[selectedIndex] : null;
    const coords = feature?.geometry?.coordinates?.[0];
    if (!coords || coords.length < 4) {
      return guides;
    }

    // Closing ring repeats the first vertex; exclude it from the centroid.
    const first = coords[0];
    const last = coords[coords.length - 1];
    const pts = first[0] === last[0] && first[1] === last[1] ? coords.slice(0, -1) : coords;
    const lng = pts.reduce((sum, point) => sum + point[0], 0) / pts.length;
    const lat = pts.reduce((sum, point) => sum + point[1], 0) / pts.length;

    guides.features.push({
      type: 'Feature',
      properties: {
        guideType: 'editHandle',
        editHandleType: BITMAP_MOVE_HANDLE_TYPE,
        featureIndex: selectedIndex
      },
      geometry: {
        type: 'Point',
        coordinates: [lng, lat]
      }
    });

    return guides;
  }
}

export const BITMAP_BOUNDS_EDIT_MODE = new BitmapBoundsEditMode();
