// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/** Reads typed annotation coordinates: decimal degrees, DMS, and pasted pairs. */

export type CoordinateAxis = 'lng' | 'lat';

export type CoordinateParseError = 'invalid' | 'outOfRange' | 'wrongHemisphere';

export type CoordinateValueResult =
  | {value: number; axis?: CoordinateAxis; error?: undefined}
  | {error: CoordinateParseError; value?: undefined; axis?: undefined};

export type CoordinatePairResult =
  | {lng: number; lat: number; error?: undefined}
  | {error: CoordinateParseError; lng?: undefined; lat?: undefined};

export const COORDINATE_LIMITS: Record<CoordinateAxis, number> = {lng: 180, lat: 90};

/** Decimals shown in the inputs; the stored value keeps the typed precision. */
export const COORDINATE_DISPLAY_DECIMALS = 6;

const HEMISPHERES: Record<string, {axis: CoordinateAxis; sign: 1 | -1}> = {
  N: {axis: 'lat', sign: 1},
  S: {axis: 'lat', sign: -1},
  E: {axis: 'lng', sign: 1},
  W: {axis: 'lng', sign: -1}
};

const NUMBER = /\d+(?:\.\d*)?|\.\d+/g;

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
  const parts = rest.match(NUMBER) ?? [];
  // Only degree, minute and second marks or spaces may separate the numbers.
  if (!parts.length || parts.length > 3 || !/^[\s°'"]*$/.test(rest.replace(NUMBER, ''))) {
    return {error: 'invalid'};
  }
  // Marks must follow the numbers in order: ° then ' then ".
  const marks = rest.replace(/[^°'"]/g, '');
  if (marks && !/^°?'?"?$/.test(marks)) return {error: 'invalid'};
  const [degrees, minutes = 0, seconds = 0] = parts.map(Number);
  // Only the last part may be fractional, and minutes and seconds stay below 60.
  if (parts.slice(0, -1).some(part => part.includes('.')) || minutes >= 60 || seconds >= 60) {
    return {error: 'invalid'};
  }
  const value = (hemisphere?.sign ?? sign) * (degrees + minutes / 60 + seconds / 3600);
  if (!Number.isFinite(value)) return {error: 'invalid'};
  if (axis && hemisphere && hemisphere.axis !== axis) return {error: 'wrongHemisphere'};
  const limitAxis = axis ?? hemisphere?.axis;
  if (limitAxis && Math.abs(value) > COORDINATE_LIMITS[limitAxis]) return {error: 'outOfRange'};
  return hemisphere ? {value, axis: hemisphere.axis} : {value};
}

type ParsedValue = Extract<CoordinateValueResult, {value: number}>;

function splitPair(text: string): [ParsedValue, ParsedValue] | CoordinateParseError {
  const separated = text.split(/[,;]/);
  if (separated.length > 2) return 'invalid';
  if (separated.length === 2) {
    const [first, second] = separated.map(part => parseCoordinateValue(part));
    if (first.error !== undefined) return first.error;
    if (second.error !== undefined) return second.error;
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
    if (found) return 'invalid';
    found = [first, second];
  }
  return found ?? 'invalid';
}

/**
 * Parse a pasted pair such as `40.7128, -74.0060` or `40°26'46"N 79°58'56"W`.
 * Unmarked pairs are read as `lat, lng`, the order of Google Maps and the map's
 * Copy coordinate, unless only the second value fits a latitude.
 */
export function parseCoordinatePair(text: string): CoordinatePairResult {
  const pair = splitPair(text);
  if (typeof pair === 'string') return {error: pair};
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
  if (
    Math.abs(values.lng) > COORDINATE_LIMITS.lng ||
    Math.abs(values.lat) > COORDINATE_LIMITS.lat
  ) {
    return {error: 'outOfRange'};
  }
  return {lng: values.lng, lat: values.lat};
}

/** Show a stored coordinate with fixed decimals; longitudes wrap into [-180, 180]. */
export function formatCoordinate(value: number, axis: CoordinateAxis): string {
  const wrapped =
    axis === 'lng' && Math.abs(value) > 180 ? ((((value + 180) % 360) + 360) % 360) - 180 : value;
  // Number() drops trailing zeros and turns -0 into 0 through String().
  return String(Number(wrapped.toFixed(COORDINATE_DISPLAY_DECIMALS)) || 0);
}
