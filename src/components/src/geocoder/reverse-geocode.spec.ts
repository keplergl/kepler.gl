// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import geocoderService from '@mapbox/mapbox-sdk/services/geocoding-v6';
import {isValidMapboxToken, reverseGeocode} from './reverse-geocode';

jest.mock('@mapbox/mapbox-sdk/services/geocoding-v6', () => jest.fn());

const send = jest.fn();
const request = jest.fn((_config: Record<string, unknown>) => ({send}));
const accessToken = 'pk.test.token';

describe('reverseGeocode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(geocoderService).mockReturnValue({reverseGeocode: request} as never);
    send.mockResolvedValue({body: {features: []}});
  });

  test('returns the most specific feature', async () => {
    send.mockResolvedValue({
      body: {
        features: [
          {properties: {name: '1 Main Street', place_formatted: 'San Francisco, California'}},
          {properties: {name: 'San Francisco'}}
        ]
      }
    });
    expect(await reverseGeocode([-122.4, 37.8], {accessToken})).toEqual({
      name: '1 Main Street',
      area: 'San Francisco, California'
    });
    expect(request).toHaveBeenCalledWith({longitude: -122.4, latitude: 37.8, language: 'en'});
  });

  test('wraps longitudes from repeated worlds and maps the Chinese locale', async () => {
    await reverseGeocode([190, 10], {accessToken, locale: 'cn'});
    expect(request).toHaveBeenLastCalledWith({longitude: -170, latitude: 10, language: 'zh'});
    await reverseGeocode([-550, 10], {accessToken});
    expect(request).toHaveBeenLastCalledWith({longitude: 170, latitude: 10, language: 'en'});
  });

  test('returns null for no match, and without a request for an invalid point', async () => {
    expect(await reverseGeocode([0, 0], {accessToken})).toBeNull();
    request.mockClear();
    expect(await reverseGeocode([0, 95], {accessToken})).toBeNull();
    expect(await reverseGeocode([NaN, 0], {accessToken})).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  test('rejects when the request fails', async () => {
    send.mockRejectedValue(new Error('offline'));
    await expect(reverseGeocode([0, 0], {accessToken})).rejects.toThrow('offline');
  });
});

test('isValidMapboxToken accepts only public tokens', () => {
  expect(isValidMapboxToken(accessToken)).toBe(true);
  expect(isValidMapboxToken('')).toBe(false);
  expect(isValidMapboxToken(undefined)).toBe(false);
});
