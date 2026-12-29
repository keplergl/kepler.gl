// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {validateUrl} from '@kepler.gl/common-utils';
import type {DatasetAttribution} from '@kepler.gl/types';
import {MAP_INFO_CHARACTER} from '@kepler.gl/constants';

/** Keep a name or description only when it has visible text. Blank stays unset. */
export function optionalMapText(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  return value;
}

/** Title and description to persist. Omitted when both are unset. */
export function optionalMapInfo(
  info?: {title?: unknown; description?: unknown} | null
): {title?: string; description?: string} | undefined {
  const title = optionalMapText(info?.title);
  const description = optionalMapText(info?.description);
  if (title === undefined && description === undefined) {
    return undefined;
  }
  return {
    ...(title !== undefined ? {title} : {}),
    ...(description !== undefined ? {description} : {})
  };
}

export function isAttributionUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) && !/\s/.test(url) && validateUrl(url);
}

/** Keep authored credits with an optional web link or plain-text details. */
export function normalizeAdditionalAttributions(value: unknown): DatasetAttribution[] {
  const credits: DatasetAttribution[] = [];
  if (!Array.isArray(value)) return credits;
  for (const entry of value) {
    const title = typeof entry?.title === 'string' ? entry.title.trim() : '';
    if (!title) continue;
    const link = typeof entry.url === 'string' ? entry.url.trim() : '';
    const url = isAttributionUrl(link) ? link : null;
    const info = !url && typeof entry.info === 'string' ? entry.info.trim() : '';
    if (
      !credits.some(
        credit => credit.title === title && credit.url === url && (credit.info || '') === info
      )
    ) {
      credits.push(info ? {title, url, info} : {title, url});
    }
  }
  return credits;
}

export function isValidMapInfo(mapInfo) {
  const title = mapInfo?.title || '';
  const description = mapInfo?.description || '';
  return (
    title.length <= MAP_INFO_CHARACTER.title && description.length <= MAP_INFO_CHARACTER.description
  );
}
