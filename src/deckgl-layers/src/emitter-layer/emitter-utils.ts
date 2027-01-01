// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

/** Upper bound for particles of one part of an effect, shared between all emitters. */
export const MAX_PARTICLES = 400000;

// Keeps the birth index inside a signed 32-bit shader integer.
const BIRTH_INDEX_RANGE = 2 ** 31;

function positiveOr(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) && (value as number) > 0 ? (value as number) : fallback;
}

/** Fit the requested particle count into the shared budget; every emitter keeps at least one. */
export function getParticlesPerEmitter(
  requested: number | undefined,
  emitterCount: number,
  maxParticles = MAX_PARTICLES
): number {
  if (!(emitterCount > 0) || !(Number(requested) >= 1)) return 0;
  const budget = Math.max(1, Math.floor(maxParticles / emitterCount));
  return Math.min(Math.floor(requested as number), budget);
}

export type EmissionClock = {
  /** Index of the most recently born particle. Older particles count down from it. */
  birthIndex: number;
  /** Age of that particle, as a fraction of the interval between births. */
  birthPhase: number;
  /** Seconds between consecutive births of one emitter. */
  birthInterval: number;
};

/**
 * Particles have no stored state: each frame derives them from the time alone, so any time can be
 * drawn directly (scrubbing, video export). The split into an integer and a fraction is done here
 * in float64, because float32 shader time would visibly stutter for large values.
 */
export function getEmissionClock(
  timeSeconds: number,
  lifetimeSeconds: number | undefined,
  particlesPerEmitter: number
): EmissionClock {
  const time = Number.isFinite(timeSeconds) ? timeSeconds : 0;
  const birthInterval = positiveOr(lifetimeSeconds, 1) / Math.max(1, particlesPerEmitter);
  const births = time / birthInterval;
  const index = Math.floor(births);
  return {
    birthIndex: ((index % BIRTH_INDEX_RANGE) + BIRTH_INDEX_RANGE) % BIRTH_INDEX_RANGE,
    birthPhase: births - index,
    birthInterval
  };
}

/**
 * Order in which to draw emitters: farthest from the camera first. Returns `previous` itself while
 * it is still right, so that callers can skip their update.
 * @param positions x, y and z of every emitter on the ground, in deck.gl common space
 * @param viewProjectionMatrix of the viewport, column-major
 */
export function getDrawOrder(
  positions: Float64Array,
  viewProjectionMatrix: ArrayLike<number>,
  previous?: Uint32Array | null
): Uint32Array {
  const count = positions.length / 3;
  // The last row gives the distance along the view direction, up to a constant.
  const direction = [3, 7, 11].map(i => viewProjectionMatrix[i]);
  const length = Math.hypot(...direction) || 1;
  // Looking straight down, rounding errors would otherwise shuffle emitters that are equally far.
  const [x, y, z] = direction.map(v => (Math.abs(v / length) < 1e-6 ? 0 : v / length));
  const depths = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    depths[i] = positions[i * 3] * x + positions[i * 3 + 1] * y + positions[i * 3 + 2] * z || 0;
  }
  const compare = (a: number, b: number) => depths[b] - depths[a] || a - b;

  let order = previous?.length === count ? previous : null;
  for (let i = 1; order && i < count; i++) {
    if (compare(order[i - 1], order[i]) > 0) order = null;
  }
  return order ?? Uint32Array.from({length: count}, (_, i) => i).sort(compare);
}
