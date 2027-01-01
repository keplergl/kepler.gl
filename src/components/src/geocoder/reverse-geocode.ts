// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import geocoderService from '@mapbox/mapbox-sdk/services/geocoding-v6';

export type LocationInfo = {
  /** Street address, street or area name. */
  name: string;
  /** The wider area around it, such as city, region and country. */
  area?: string;
};

/** Geocoding needs a public Mapbox token. */
export function isValidMapboxToken(token?: string | null): boolean {
  return /pk\..*\..*/.test(token ?? '');
}

/** Kepler locale codes are language codes, except for Chinese. */
function getGeocoderLanguage(locale: string): string {
  return locale === 'cn' ? 'zh' : locale;
}

/**
 * Find the street address, street or area at a `[lng, lat]` point.
 * Resolves to null when nothing is known there, and rejects when the request fails.
 * Results are temporary under Mapbox terms: do not save them in the map config.
 */
export async function reverseGeocode(
  [lng, lat]: [number, number],
  {accessToken, locale = 'en'}: {accessToken: string; locale?: string}
): Promise<LocationInfo | null> {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lat) > 90) {
    return null;
  }
  // Repeated world copies give longitudes outside [-180, 180].
  const longitude = Math.abs(lng) > 180 ? ((((lng + 180) % 360) + 360) % 360) - 180 : lng;

  const response = await geocoderService({accessToken})
    .reverseGeocode({longitude, latitude: lat, language: getGeocoderLanguage(locale)})
    .send();

  // Features are ordered from the most specific to the widest.
  const properties = response.body?.features?.[0]?.properties;
  return properties?.name
    ? {name: properties.name, area: properties.place_formatted || undefined}
    : null;
}
