// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {unitsPerMeter} from '@math.gl/web-mercator';

export const equatorialUnitsPerMeter = unitsPerMeter(0);

type SymbolRadiusMapState = {globe?: {enabled?: boolean}; useMercatorSymbolSizing?: boolean};

export function usesMercatorSymbolSizing(mapState?: SymbolRadiusMapState): boolean {
  return mapState?.useMercatorSymbolSizing ?? !mapState?.globe?.enabled;
}

/** Keep existing zoom scaling, but size symbols in projected units on Mercator. */
export function getSymbolRadiusProps(
  radiusScale: number,
  fixedRadius: boolean,
  mapState: SymbolRadiusMapState
): {radiusScale: number; radiusUnits: 'meters' | 'common'} {
  return !fixedRadius && usesMercatorSymbolSizing(mapState)
    ? {radiusScale: radiusScale * equatorialUnitsPerMeter, radiusUnits: 'common'}
    : {radiusScale, radiusUnits: 'meters'};
}
