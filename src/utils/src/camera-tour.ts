// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {CameraSnapshot, CameraTour, CameraTourStop} from '@kepler.gl/types';
import {getCameraSnapshot} from './camera-utils';

const validDuration = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= Number.MAX_SAFE_INTEGER;

/** A looped tour with two or more stops travels from its last stop back to its first. */
export const isClosedCameraTour = (tour: CameraTour | null | undefined): boolean =>
  Boolean(tour?.loop && tour.stops.length > 1);

/** Number of travel legs: one per stop when closed, otherwise one fewer. */
const legCount = (stops: CameraTourStop[], closed: boolean) =>
  closed ? stops.length : Math.max(0, stops.length - 1);

const durationOfStops = (stops: CameraTourStop[], closed = false) =>
  stops.reduce(
    (total, stop, index) =>
      total + stop.holdDurationMs + (index < legCount(stops, closed) ? stop.travelDurationMs : 0),
    0
  );

/** Validate imported stops and copy authored fields, omitting empty or unsafe tours. */
export function normalizeCameraTour(value: unknown): CameraTour | null {
  if (!value || typeof value !== 'object' || !Array.isArray((value as CameraTour).stops))
    return null;
  const ids = new Set<string>();
  const stops: CameraTourStop[] = [];
  for (const stop of (value as CameraTour).stops) {
    if (
      !stop ||
      typeof stop.id !== 'string' ||
      !stop.id.trim() ||
      ids.has(stop.id) ||
      typeof stop.name !== 'string' ||
      !validDuration(stop.holdDurationMs) ||
      !validDuration(stop.travelDurationMs)
    )
      continue;
    const camera = getCameraSnapshot(stop.camera);
    if (!camera) continue;
    ids.add(stop.id);
    stops.push({
      id: stop.id,
      name: stop.name,
      camera,
      holdDurationMs: stop.holdDurationMs,
      travelDurationMs: stop.travelDurationMs
    });
  }
  const loop = (value as CameraTour).loop === true;
  return stops.length && durationOfStops(stops, loop && stops.length > 1) <= Number.MAX_SAFE_INTEGER
    ? loop
      ? {stops, loop}
      : {stops}
    : null;
}

/**
 * Total tour duration. A closed tour ends on arriving back at its first stop, so the first
 * stop's hold plays once, at the start, and replaying from zero continues seamlessly.
 */
export function getCameraTourDuration(tour: CameraTour | null | undefined): number {
  const normalized = normalizeCameraTour(tour);
  return normalized ? durationOfStops(normalized.stops, isClosedCameraTour(normalized)) : 0;
}

const shortestRotation = (from: number, to: number) =>
  (((((to % 360) - (from % 360) + 540) % 360) + 360) % 360) - 180;

/**
 * Fraction of a leg per millisecond that the center must cover, at the leg's start or end,
 * to zoom at `zoomRate` about the point the leg keeps fixed on screen.
 */
const zoomPanRate = (zoomChange: number, zoomRate: number, atEnd: boolean) =>
  zoomChange
    ? (Math.LN2 * zoomRate) /
      (atEnd ? Math.expm1(zoomChange * Math.LN2) : -Math.expm1(-zoomChange * Math.LN2))
    : 0;

/**
 * Shared velocity at a waypoint, in camera units per millisecond. In a closed tour the
 * neighbors wrap, so the first stop is smoothed between the last stop and the second one.
 */
function velocityAtStop(stops: CameraTourStop[], index: number, closed: boolean): CameraSnapshot {
  const velocity = {longitude: 0, latitude: 0, zoom: 0, bearing: 0, pitch: 0};
  const count = stops.length;
  const previous = closed ? stops[(index - 1 + count) % count] : stops[index - 1];
  const stop = stops[index % count];
  const next = closed ? stops[(index + 1) % count] : stops[index + 1];
  if (
    !previous ||
    !next ||
    stop.holdDurationMs > 0 ||
    previous.travelDurationMs === 0 ||
    stop.travelDurationMs === 0
  )
    return velocity;

  for (const key of ['zoom', 'bearing', 'pitch'] as const) {
    const before =
      (key === 'bearing'
        ? shortestRotation(previous.camera[key], stop.camera[key])
        : stop.camera[key] - previous.camera[key]) / previous.travelDurationMs;
    const after =
      (key === 'bearing'
        ? shortestRotation(stop.camera[key], next.camera[key])
        : next.camera[key] - stop.camera[key]) / stop.travelDurationMs;
    // Scalar values must stay between their endpoints, including at reversals.
    const slope =
      Math.sign(before) === Math.sign(after)
        ? Math.sign(before) * Math.min(Math.abs(before), Math.abs(after))
        : 0;
    velocity[key] = Number.isFinite(slope) ? slope : 0;
  }

  const incoming = [
    shortestRotation(previous.camera.longitude, stop.camera.longitude),
    stop.camera.latitude - previous.camera.latitude
  ];
  const outgoing = [
    shortestRotation(stop.camera.longitude, next.camera.longitude),
    next.camera.latitude - stop.camera.latitude
  ];
  const incomingLength = Math.hypot(...incoming);
  const outgoingLength = Math.hypot(...outgoing);
  const incomingZoom = stop.camera.zoom - previous.camera.zoom;
  const outgoingZoom = next.camera.zoom - stop.camera.zoom;
  // Cap speed at the slower neighboring leg, measured in view widths: where a leg ends in
  // a narrower view than it starts, the same pan sweeps proportionally more of the screen.
  const speed = Math.min(
    (incomingLength / previous.travelDurationMs) * Math.min(1, 2 ** -incomingZoom),
    (outgoingLength / stop.travelDurationMs) * Math.min(1, 2 ** outgoingZoom)
  );
  // While zoom continues through the stop, each leg pans to keep its own fixed point
  // still, and the two legs need different pans. Ease zoom until neither leg's pan
  // exceeds the shared speed, so neither destination drifts toward the screen edge.
  const zoomPanDemand = Math.max(
    incomingLength * Math.abs(zoomPanRate(incomingZoom, 1, true)),
    outgoingLength * Math.abs(zoomPanRate(outgoingZoom, 1, false))
  );
  if (zoomPanDemand > 0) {
    velocity.zoom =
      Math.sign(velocity.zoom) *
      Math.min(Math.abs(velocity.zoom), (Number.isFinite(speed) ? speed : 0) / zoomPanDemand);
  }
  if (incomingLength > 0 && outgoingLength > 0 && Number.isFinite(speed)) {
    // Bisect the travel directions. Each equivalent Bezier handle stays within one third
    // of its leg's length; corners round gently, while coincident points and reversals
    // cannot loop.
    velocity.longitude =
      (incoming[0] / incomingLength + outgoing[0] / outgoingLength) * (speed / 2);
    velocity.latitude = (incoming[1] / incomingLength + outgoing[1] / outgoingLength) * (speed / 2);
    // Keep both neighboring Bezier handles inside the valid latitude range.
    const latitudeDirection = Math.sign(velocity.latitude);
    velocity.latitude =
      latitudeDirection *
      Math.min(
        Math.abs(velocity.latitude),
        (3 * (90 - latitudeDirection * stop.camera.latitude)) / stop.travelDurationMs,
        (3 * (90 + latitudeDirection * stop.camera.latitude)) / previous.travelDurationMs
      );
  }
  return velocity;
}

/**
 * Evaluate an authored tour at elapsed milliseconds, without clocks or rendering state.
 * Holds precede travel; boundaries belong to the next stop and zero-length travel is a cut.
 * Bounded cubic travel shares velocity through zero-hold stops, easing to rest at holds,
 * cuts and tour endpoints. The center moves in step with the view's scale, so zooming
 * keeps a fixed screen point. Longitude/bearing take the shortest rotation (180° ties go west).
 * Time clamps to the tour; NaN means its start. The final hold contributes to duration.
 * A closed (`loop`) tour adds a leg from the last stop back to the first, using the last
 * stop's travel time, and smooths through every stop as if the stops repeated forever.
 */
export function evaluateCameraTour(
  tour: CameraTour | null | undefined,
  elapsedMs: number
): CameraSnapshot | null {
  const normalized = normalizeCameraTour(tour);
  if (!normalized) return null;
  const {stops} = normalized;
  const closed = isClosedCameraTour(normalized);
  let remaining = Number.isNaN(elapsedMs) ? 0 : Math.max(0, elapsedMs);
  for (let index = 0; index < legCount(stops, closed); index++) {
    const stop = stops[index];
    if (remaining < stop.holdDurationMs) return {...stop.camera};
    remaining -= stop.holdDurationMs;
    if (remaining < stop.travelDurationMs) {
      const fraction = remaining / stop.travelDurationMs;
      const eased = fraction * fraction * (3 - 2 * fraction);
      const from = stop.camera;
      const to = stops[(index + 1) % stops.length].camera;
      const startVelocity = velocityAtStop(stops, index, closed);
      const endVelocity = velocityAtStop(stops, (index + 1) % stops.length, closed);
      const startWeight = fraction * (1 - fraction) ** 2 * stop.travelDurationMs;
      const endWeight = fraction ** 2 * (1 - fraction) * stop.travelDurationMs;
      const offset = (key: keyof CameraSnapshot) =>
        startVelocity[key] * startWeight - endVelocity[key] * endWeight;
      // Easing the center and zoom independently pans at a rate unrelated to the view's
      // scale: zooming in, the destination drifts toward the screen edge before the
      // zoomed-in view pans back to it. Instead, move the center in step with the view
      // width (2^-zoom), which zooms about a point that stays fixed on screen.
      const zoomChange = to.zoom - from.zoom;
      const zoomFromStart = zoomChange * eased + offset('zoom');
      const progress = zoomChange
        ? Math.expm1(-zoomFromStart * Math.LN2) / Math.expm1(-zoomChange * Math.LN2)
        : eased;
      const startRate = zoomPanRate(zoomChange, startVelocity.zoom, false);
      const endRate = zoomPanRate(zoomChange, endVelocity.zoom, true);
      // Each handle carries the rest of its stop's velocity, measured in that stop's view
      // widths, so its share of the screen stays the same as the view zooms.
      const startScale = 2 ** -zoomFromStart;
      const endScale = 2 ** (zoomChange - zoomFromStart);
      const change = {
        longitude: shortestRotation(from.longitude, to.longitude),
        latitude: to.latitude - from.latitude
      };
      const position = (key: 'longitude' | 'latitude') =>
        from[key] +
        change[key] * progress +
        (startVelocity[key] - change[key] * startRate) * startWeight * startScale -
        (endVelocity[key] - change[key] * endRate) * endWeight * endScale;
      return {
        longitude: position('longitude'),
        latitude: position('latitude'),
        zoom: from.zoom * (1 - eased) + to.zoom * eased + offset('zoom'),
        bearing:
          from.bearing + shortestRotation(from.bearing, to.bearing) * eased + offset('bearing'),
        pitch: from.pitch + (to.pitch - from.pitch) * eased + offset('pitch')
      };
    }
    remaining -= stop.travelDurationMs;
  }
  return {...stops[closed ? 0 : stops.length - 1].camera};
}
