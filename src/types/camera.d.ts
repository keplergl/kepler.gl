// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/** A saved Mercator view, independent of viewport size and animation state. */
export type CameraSnapshot = {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
};

export type CameraBookmark = {
  id: string;
  name: string;
  camera: CameraSnapshot;
};

/** Stops own their camera snapshots; there is no live bookmark reference. */
export type CameraTourStop = CameraBookmark & {
  holdDurationMs: number;
  /** Travel to the next stop; for the final stop, used only by a looped tour. */
  travelDurationMs: number;
};

export type CameraTour = {
  stops: CameraTourStop[];
  /** Close the path: travel from the last stop back to the first, smoothing through it. */
  loop?: boolean;
};
