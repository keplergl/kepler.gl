// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Analyzer, DATA_TYPES} from 'type-analyzer';

import {Field} from '@kepler.gl/types';

export function notNullorUndefined<T extends NonNullable<any>>(d: T | null | undefined): d is T {
  return d !== undefined && d !== null;
}

/**
 * Check if string is a valid Well-known binary (WKB) in HEX format
 * https://en.wikipedia.org/wiki/Well-known_text_representation_of_geometry
 *
 * @param str input string
 * @returns true if string is a valid WKB in HEX format
 */
export function isHexWkb(str: string | null): boolean {
  if (!str) return false;
  // check if the length of the string is even and is at least 10 characters long
  if (str.length < 10 || str.length % 2 !== 0) {
    return false;
  }
  // check if first two characters are 00 or 01
  if (!str.startsWith('00') && !str.startsWith('01')) {
    return false;
  }
  // check if the rest of the string is a valid hex
  return /^[0-9a-fA-F]+$/.test(str.slice(2));
}

/**
 * Converts non-arrays to arrays.  Leaves arrays alone.  Converts
 * undefined values to empty arrays ([] instead of [undefined]).
 * Otherwise, just returns [item] for non-array items.
 *
 * @param {*} item
 * @returns {array} boom! much array. very indexed. so useful.
 */
export function toArray<T>(item: T | T[]): T[] {
  if (Array.isArray(item)) {
    return item;
  }

  if (typeof item === 'undefined' || item === null) {
    return [];
  }

  return [item];
}

/**
 * Move an array item to a different position. Returns a new array with the item moved to the new position.
 */
export function arrayMove<T>(array: T[], from: number, to: number): T[] {
  const newArray = array.slice();
  newArray.splice(to < 0 ? newArray.length + to : to, 0, newArray.splice(from, 1)[0]);

  return newArray;
}

/**
 * Check whether geojson linestring's 4th coordinate is 1) not timestamp 2) unix time stamp 3) real date time
 * @param timestamps array to be tested if its elements are timestamp
 * @returns the type of timestamp: unix/datetime/invalid(not timestamp)
 */
export function containValidTime(timestamps: string[]): Field | null {
  const formattedTimeStamps = timestamps.map(ts => ({ts}));
  const ignoredDataTypes = Object.keys(DATA_TYPES).filter(
    type => ![DATA_TYPES.TIME, DATA_TYPES.DATETIME, DATA_TYPES.DATE].includes(type)
  );

  // ignore all types but TIME to improve performance
  const analyzedType = Analyzer.computeColMeta(formattedTimeStamps, [], {ignoredDataTypes})[0];

  if (!analyzedType || analyzedType.category !== 'TIME') {
    return null;
  }
  return analyzedType;
}

// type-analyzer accepts only 9–10 digit Unix seconds and 12–13 digit Unix
// milliseconds. Earlier seconds, including 0 and pre-1970 times, are still
// valid. Eleven or more digits are milliseconds (from about 1970-04-26).
const UNIX_MILLISECONDS_MIN_ABS = 1e10;
const PLAIN_UNIX_NUMBER = /^-?\d+(\.\d+)?$/;

function plainUnixNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string' || !PLAIN_UNIX_NUMBER.test(value.trim())) {
    return null;
  }
  const numeric = Number(value.trim());
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Format of timestamps stored on a trip.
 * Date and time strings keep the analyzer format. Numeric Unix times that the
 * analyzer misses are seconds until they reach millisecond magnitude.
 */
export function getTripTimestampFormat(timestamps: unknown[]): {format: string} | null {
  const present = timestamps.filter(value => notNullorUndefined(value) && value !== '');
  if (!present.length) {
    return null;
  }

  const analyzed = containValidTime(present.map(value => String(value)));
  if (analyzed?.format) {
    return analyzed;
  }

  const numbers: number[] = [];
  for (const value of present) {
    const numeric = plainUnixNumber(value);
    if (numeric === null) {
      // containValidTime already drops non-time columns. Keep that result when
      // a recognized time is mixed with a value that is not a plain Unix number.
      return analyzed;
    }
    numbers.push(numeric);
  }

  const samples = numbers.filter(value => value !== 0);
  // Zero is the same instant in seconds and milliseconds.
  if (!samples.length) {
    return {format: 'X'};
  }
  return {
    format: samples.some(value => Math.abs(value) >= UNIX_MILLISECONDS_MIN_ABS) ? 'X' : 'x'
  };
}
