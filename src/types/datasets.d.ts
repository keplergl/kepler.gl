// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

export type ZoomStops = number[][];

export type DomainStops = {
  z: number[];
  stops: ZoomStops;
  interpolation: 'interpolate';
};

export type DatasetAttribution = {
  title: string;
  url: string | null;
  /** Plain-text credit details shown in a tooltip. */
  info?: string;
};

export type AttributionWithStyle = DatasetAttribution & {
  logoUrl: string;
  height?: number;
  bottom?: number;
};
