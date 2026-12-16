// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {generateHashId} from '@kepler.gl/common-utils';
import {getCameraSnapshot} from '@kepler.gl/utils';
import type {CameraSnapshot, CameraTourStop, MapState} from '@kepler.gl/types';

// An independently navigated split map authors tours from the primary viewport.
export function currentCamera(liveView: unknown, mapState?: MapState) {
  return (
    getCameraSnapshot(liveView) ??
    getCameraSnapshot(
      mapState?.isSplit && !mapState.isViewportSynced ? mapState.splitMapViewports?.[0] : mapState
    )
  );
}

export function createCameraStop(camera: CameraSnapshot, name: string): CameraTourStop {
  return {id: generateHashId(6), name, camera, holdDurationMs: 0, travelDurationMs: 3000};
}
