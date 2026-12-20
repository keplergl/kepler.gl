// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {CHANNEL_SCALES} from '@kepler.gl/constants';

export const defaultElevationOffset = 0;

export function getElevationOffsetChannel() {
  return {
    property: 'elevationOffset',
    field: 'elevationOffsetField',
    scale: 'elevationOffsetScale',
    domain: 'elevationOffsetDomain',
    range: 'elevationOffsetRange',
    key: 'elevationOffset',
    fixed: 'fixedElevation',
    channelScaleType: CHANNEL_SCALES.size,
    accessor: 'getElevationOffset',
    nullValue: 0,
    defaultValue: (config: {visConfig: {elevationOffset?: number}}) =>
      config.visConfig.elevationOffset ?? defaultElevationOffset
  };
}
