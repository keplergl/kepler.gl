// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {containValidTime} from '@kepler.gl/common-utils';

// timeToUnixMilli uses type-analyzer's Unix tokens for numbers and Moment's
// tokens for strings. Convert plain numeric strings to use the number path.
export function normalizeTripTimestamp<T>(value: T): T | number {
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return value;
}

// A trip layer has one time unit across all of its paths.
export function getTripTimestampFormat(paths: unknown[][][]): {format: string} | null {
  const sample = paths.find(path =>
    path.some(coord => {
      const time = normalizeTripTimestamp(coord?.[3]);
      return time != null && time !== '' && time !== 0;
    })
  );
  if (!sample) {
    const hasZero = paths.some(path =>
      path.some(coord => normalizeTripTimestamp(coord?.[3]) === 0)
    );
    return hasZero ? {format: 'x'} : null;
  }

  const times = sample
    .map(coord => normalizeTripTimestamp(coord?.[3]))
    .filter(time => time != null && time !== '' && time !== 0);
  if (times.every(time => typeof time === 'number' && Number.isFinite(time))) {
    // A small Unix value is ambiguous on its own. A value with at least eleven
    // digits, even on another trip, identifies the layer's timestamps as milliseconds.
    const hasMilliseconds = paths.some(path =>
      path.some(coord => {
        const time = normalizeTripTimestamp(coord?.[3]);
        return typeof time === 'number' && Number.isFinite(time) && Math.abs(time) >= 1e10;
      })
    );
    return {format: hasMilliseconds ? 'X' : 'x'};
  }

  return containValidTime(times.map(String));
}
