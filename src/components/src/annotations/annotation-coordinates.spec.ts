// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  formatCoordinate,
  parseCoordinatePair,
  parseCoordinateValue
} from './annotation-coordinates';

const DMS_LAT = 40 + 26 / 60 + 46 / 3600;
const DMS_LNG = -(79 + 58 / 60 + 56 / 3600);

describe('parseCoordinateValue', () => {
  test.each<[string, number]>([
    ['-73.985428', -73.985428],
    ['+12.5', 12.5],
    ['.5', 0.5],
    ['0', 0],
    ['  -0.123456789012  ', -0.123456789012],
    ['−73.5', -73.5]
  ])('reads decimal degrees %p', (text, value) => {
    expect(parseCoordinateValue(text, 'lng')).toEqual({value});
  });

  test.each<[string, 'lng' | 'lat', number]>([
    [`40°26'46"N`, 'lat', DMS_LAT],
    [`40° 26′ 46″ N`, 'lat', DMS_LAT],
    [`40 26 46 N`, 'lat', DMS_LAT],
    [`N 40°26'46"`, 'lat', DMS_LAT],
    [`79°58'56"W`, 'lng', DMS_LNG],
    [`79°58'56''W`, 'lng', DMS_LNG],
    ['73.5 w', 'lng', -73.5],
    [`33°52.5'S`, 'lat', -(33 + 52.5 / 60)],
    // An unmarked number takes the next place.
    [`40 30' N`, 'lat', 40.5],
    [`40°30'N`, 'lat', 40.5]
  ])('reads degrees, minutes and seconds %p', (text, axis, value) => {
    const result = parseCoordinateValue(text, axis);
    expect(result.error).toBeUndefined();
    expect(result.value).toBeCloseTo(value, 12);
    expect(result.axis).toBe(axis);
  });

  test.each([
    '',
    'abc',
    '12abc',
    '1.5 30',
    '40 60',
    '40 30 60',
    '1 2 3 4',
    '-40 S',
    'N 40 N',
    `40"26'`,
    '4-0',
    // Each mark must name its own number's place: no skipped minutes, no leading mark.
    `40°30"N`,
    `°40 26 46 N`,
    `40 26°`,
    `40'`,
    `40°26'46"'`
  ])('rejects unreadable text %p', text => {
    expect(parseCoordinateValue(text, 'lat')).toEqual({error: 'invalid'});
  });

  test.each<[string, 'lng' | 'lat']>([
    ['180.0001', 'lng'],
    ['-181', 'lng'],
    ['90.5', 'lat'],
    ['91 S', 'lat']
  ])('rejects %p outside the %s range', (text, axis) => {
    expect(parseCoordinateValue(text, axis)).toEqual({error: 'outOfRange', axis});
  });

  test.each(['180', '-180'])('accepts the longitude limit %p', text => {
    expect(parseCoordinateValue(text, 'lng')).toEqual({value: Number(text)});
  });

  test('rejects a hemisphere for the other axis', () => {
    expect(parseCoordinateValue('40 N', 'lng')).toEqual({error: 'wrongHemisphere'});
    expect(parseCoordinateValue('73 W', 'lat')).toEqual({error: 'wrongHemisphere'});
  });
});

describe('parseCoordinatePair', () => {
  test.each<[string, number, number]>([
    // Google Maps and the map's Copy coordinate give "lat, lng".
    ['40.712776, -74.005974', -74.005974, 40.712776],
    ['40.712776,-74.005974', -74.005974, 40.712776],
    ['40.712776; -74.005974', -74.005974, 40.712776],
    ['40.712776 -74.005974', -74.005974, 40.712776],
    // Only the first value is too large for a latitude: read it as longitude first.
    ['-122.4194, 37.7749', -122.4194, 37.7749]
  ])('reads %p', (text, lng, lat) => {
    expect(parseCoordinatePair(text)).toEqual({lng, lat});
  });

  test.each([
    `40°26'46"N 79°58'56"W`,
    `79°58'56"W 40°26'46"N`,
    `40 26 46 N 79 58 56 W`,
    `N 40°26'46" W 79°58'56"`,
    `40°26'46"N, 79°58'56"W`,
    `40.446111, 79°58'56"W`
  ])('places marked values by hemisphere: %p', text => {
    const result = parseCoordinatePair(text);
    expect(result.error).toBeUndefined();
    expect(result.lat).toBeCloseTo(DMS_LAT, 4);
    expect(result.lng).toBeCloseTo(DMS_LNG, 12);
  });

  test.each(['40.7', '1, 2, 3', '40 N, 50 S', '1 2 3 4', 'a, b', ''])('rejects %p', text => {
    expect(parseCoordinatePair(text)).toEqual({error: 'invalid'});
  });

  test.each([
    ['100, 100', 'lat'],
    ['95, 95', 'lat'],
    ['10 E, 95 N', 'lat'],
    ['10, 200', 'lng']
  ])('rejects %p outside the %s range', (text, axis) => {
    expect(parseCoordinatePair(text)).toEqual({error: 'outOfRange', axis});
  });
});

describe('formatCoordinate', () => {
  test.each<[number, 'lng' | 'lat', string]>([
    [-73.98542812345, 'lng', '-73.985428'],
    [12.5, 'lat', '12.5'],
    [-0.0000001, 'lat', '0'],
    [190, 'lng', '-170'],
    [-540, 'lng', '-180']
  ])('shows %p as %p %p', (value, axis, text) => {
    expect(formatCoordinate(value, axis)).toBe(text);
  });
});
