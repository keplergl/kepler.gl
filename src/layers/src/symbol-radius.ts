// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {unitsPerMeter} from '@math.gl/web-mercator';
import type {VisConfigSelection} from '@kepler.gl/types';

export const equatorialUnitsPerMeter = unitsPerMeter(0);

/**
 * `auto` keeps the layer's own zoom scaling. The other units draw radii at exactly that size:
 * screen pixels, ground meters, or `common`: meters at the equator, which keep a constant size
 * relative to a Mercator map at every latitude. A globe has no such stretch, so it uses meters.
 */
export type SymbolSizeUnits = 'auto' | 'pixels' | 'meters' | 'common';

/** Set through saved configs and MCP; the layer panel has no control for it. */
export const symbolSizeUnitsVisConfig: VisConfigSelection = {
  type: 'select',
  defaultValue: 'auto',
  label: 'Size units',
  group: 'radius',
  property: 'sizeUnits',
  options: ['auto', 'pixels', 'meters', 'common']
};

/** Missing and unknown values behave like `auto`. */
export function hasExplicitSizeUnits(
  sizeUnits?: string
): sizeUnits is Exclude<SymbolSizeUnits, 'auto'> {
  return sizeUnits === 'pixels' || sizeUnits === 'meters' || sizeUnits === 'common';
}

type SymbolRadiusMapState = {globe?: {enabled?: boolean}; useMercatorSymbolSizing?: boolean};

export function usesMercatorSymbolSizing(mapState?: SymbolRadiusMapState): boolean {
  return mapState?.useMercatorSymbolSizing ?? !mapState?.globe?.enabled;
}

/**
 * Keep existing zoom scaling, but size symbols in projected units on Mercator.
 * Explicit `sizeUnits` take precedence over `fixedRadius`.
 */
export function getSymbolRadiusProps(
  radiusScale: number,
  fixedRadius: boolean,
  mapState: SymbolRadiusMapState,
  sizeUnits?: string
): {radiusScale: number; radiusUnits: 'pixels' | 'meters' | 'common'} {
  if (sizeUnits === 'pixels') return {radiusScale, radiusUnits: 'pixels'};
  const inMeters = hasExplicitSizeUnits(sizeUnits) ? sizeUnits === 'meters' : fixedRadius;
  return !inMeters && usesMercatorSymbolSizing(mapState)
    ? {radiusScale: radiusScale * equatorialUnitsPerMeter, radiusUnits: 'common'}
    : {radiusScale, radiusUnits: 'meters'};
}
