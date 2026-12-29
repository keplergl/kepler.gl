// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/** Reads typed annotation coordinates: decimal degrees, DMS, and pasted pairs. */

export type CoordinateAxis = 'lng' | 'lat';

export type CoordinateParseError = 'invalid' | 'outOfRange' | 'wrongHemisphere';

/** A failed read; `axis` names the coordinate whose range an `outOfRange` value exceeds. */
export type CoordinateErrorResult = {
  error: CoordinateParseError;
  axis?: CoordinateAxis;
  value?: undefined;
  lng?: undefined;
  lat?: undefined;
};

export type CoordinateValueResult =
  | {value: number; axis?: CoordinateAxis; error?: undefined}
  | CoordinateErrorResult;

export type CoordinatePairResult =
  | {lng: number; lat: number; error?: undefined; axis?: undefined}
  | CoordinateErrorResult;

export const COORDINATE_LIMITS: Record<CoordinateAxis, number> = {lng: 180, lat: 90};

/** Decimals shown in the inputs; the stored value keeps the typed precision. */
export const COORDINATE_DISPLAY_DECIMALS = 6;

const HEMISPHERES: Record<string, {axis: CoordinateAxis; sign: 1 | -1}> = {
  N: {axis: 'lat', sign: 1},
  S: {axis: 'lat', sign: -1},
  E: {axis: 'lng', sign: 1},
  W: {axis: 'lng', sign: -1}
};

/** One number and the optional degree, minute or second mark after it. */
const COMPONENT = /\s*(\d+(?:\.\d*)?|\.\d+)\s*([°'"])?/y;
const MARK_POSITIONS: Record<string, number> = {'°': 0, "'": 1, '"': 2};

function normalizeMarks(text: string): string {
  return text
    .replace(/[º˚]/g, '°')
    .replace(/[′’‘`´]/g, "'")
    .replace(/[″“”]|''/g, '"')
    .replace(/[−–]/g, '-')
    .trim();
}

/**
 * Parse one coordinate: `-73.98`, `73.98W`, `N 40.5`, `40°26'46"N`, `40 26.767 N`.
 * The result carries the axis a hemisphere letter names. Range is checked only
 * when `axis` is given.
 */
export function parseCoordinateValue(text: string, axis?: CoordinateAxis): CoordinateValueResult {
  let rest = normalizeMarks(text);
  let hemisphere: (typeof HEMISPHERES)[string] | undefined;
  const lead = /^([NSEW])\s*/i.exec(rest);
  const trail = /\s*([NSEW])$/i.exec(rest);
  if (lead && trail) return {error: 'invalid'};
  if (lead || trail) {
    const match = (lead ?? trail) as RegExpExecArray;
    hemisphere = HEMISPHERES[match[1].toUpperCase()];
    rest = lead ? rest.slice(match[0].length) : rest.slice(0, rest.length - match[0].length);
  }
  let sign = 1;
  const signMatch = /^([+-])\s*/.exec(rest);
  if (signMatch) {
    // A hemisphere already gives the sign; "-40 S" is ambiguous.
    if (hemisphere) return {error: 'invalid'};
    sign = signMatch[1] === '-' ? -1 : 1;
    rest = rest.slice(signMatch[0].length);
  }
  // Read degrees, then minutes, then seconds. A mark must name its own number's place,
  // so `40°30"` (no minutes) is rejected rather than read as 40°30'.
  const parts: string[] = [];
  COMPONENT.lastIndex = 0;
  while (COMPONENT.lastIndex < rest.length) {
    const component = COMPONENT.exec(rest);
    if (!component) return {error: 'invalid'};
    if (component[2] && MARK_POSITIONS[component[2]] !== parts.length) return {error: 'invalid'};
    parts.push(component[1]);
  }
  if (!parts.length || parts.length > 3) return {error: 'invalid'};
  const [degrees, minutes = 0, seconds = 0] = parts.map(Number);
  // Only the last part may be fractional, and minutes and seconds stay below 60.
  if (parts.slice(0, -1).some(part => part.includes('.')) || minutes >= 60 || seconds >= 60) {
    return {error: 'invalid'};
  }
  const value = (hemisphere?.sign ?? sign) * (degrees + minutes / 60 + seconds / 3600);
  if (!Number.isFinite(value)) return {error: 'invalid'};
  if (axis && hemisphere && hemisphere.axis !== axis) return {error: 'wrongHemisphere'};
  const limitAxis = axis ?? hemisphere?.axis;
  if (limitAxis && Math.abs(value) > COORDINATE_LIMITS[limitAxis]) {
    return {error: 'outOfRange', axis: limitAxis};
  }
  return hemisphere ? {value, axis: hemisphere.axis} : {value};
}

type ParsedValue = Extract<CoordinateValueResult, {value: number}>;

function splitPair(text: string): [ParsedValue, ParsedValue] | CoordinateErrorResult {
  const separated = text.split(/[,;]/);
  if (separated.length > 2) return {error: 'invalid'};
  if (separated.length === 2) {
    const [first, second] = separated.map(part => parseCoordinateValue(part));
    if (first.error !== undefined) return first;
    if (second.error !== undefined) return second;
    return [first, second];
  }
  // Without a comma or semicolon, split at the one space that leaves two readable values,
  // e.g. `40.7 -74.0` or `40 26 46 N 79 58 56 W`.
  const words = text.trim().split(/\s+/);
  let found: [ParsedValue, ParsedValue] | undefined;
  for (let i = 1; i < words.length; i++) {
    const first = parseCoordinateValue(words.slice(0, i).join(' '));
    const second = parseCoordinateValue(words.slice(i).join(' '));
    if (first.error !== undefined || second.error !== undefined) continue;
    if (found) return {error: 'invalid'};
    found = [first, second];
  }
  return found ?? {error: 'invalid'};
}

/**
 * Parse a pasted pair such as `40.7128, -74.0060` or `40°26'46"N 79°58'56"W`.
 * Unmarked pairs are read as `lat, lng`, the order of Google Maps and the map's
 * Copy coordinate, unless only the second value fits a latitude.
 */
export function parseCoordinatePair(text: string): CoordinatePairResult {
  const pair = splitPair(text);
  if (!Array.isArray(pair)) return pair;
  const [first, second] = pair;
  let axes: [CoordinateAxis, CoordinateAxis];
  if (first.axis || second.axis) {
    const firstAxis: CoordinateAxis = first.axis ?? (second.axis === 'lat' ? 'lng' : 'lat');
    const secondAxis: CoordinateAxis = second.axis ?? (firstAxis === 'lat' ? 'lng' : 'lat');
    if (firstAxis === secondAxis) return {error: 'invalid'};
    axes = [firstAxis, secondAxis];
  } else {
    axes =
      Math.abs(first.value) > COORDINATE_LIMITS.lat &&
      Math.abs(second.value) <= COORDINATE_LIMITS.lat
        ? ['lng', 'lat']
        : ['lat', 'lng'];
  }
  const values = {[axes[0]]: first.value, [axes[1]]: second.value} as Record<
    CoordinateAxis,
    number
  >;
  const outside = (['lat', 'lng'] as const).find(
    axis => Math.abs(values[axis]) > COORDINATE_LIMITS[axis]
  );
  if (outside) return {error: 'outOfRange', axis: outside};
  return {lng: values.lng, lat: values.lat};
}

/** Bring a longitude unwrapped by a drag across the dateline back into [-180, 180]. */
export function wrapLongitude(lng: number): number {
  return Math.abs(lng) <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180;
}

/** Show a stored coordinate with fixed decimals; longitudes wrap into [-180, 180]. */
export function formatCoordinate(value: number, axis: CoordinateAxis): string {
  const wrapped = axis === 'lng' ? wrapLongitude(value) : value;
  // Number() drops trailing zeros and turns -0 into 0 through String().
  return String(Number(wrapped.toFixed(COORDINATE_DISPLAY_DECIMALS)) || 0);
}
