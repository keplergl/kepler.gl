// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {MAP_LIB_OPTIONS} from '@kepler.gl/constants';
import {getBaseMapLibrary} from '@kepler.gl/utils';

// Query parameters such as `key`, `access_token`, `apiKey`, `sig` or `X-Amz-Signature`
const KEY_PARAM =
  /(?:^|[^a-z]|api|access|auth)(?:key|token|sig|signature|secret|password|credential|auth)$/;
const KEY_FIELD = /(?:access_?token|api_?key)$/i;
const URL_WITH_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/?#@:]*:[^/?#@]+@/i;

/** Skips binary data and class instances, which the page does not contain. */
const isPlainObject = (value: unknown): value is object =>
  Object.prototype.toString.call(value) === '[object Object]' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

const toSnakeCase = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

/** Reads the query itself: tile templates such as `https://{s}.tiles.com` are not valid URLs. */
function hasKeyInUrl(text: string): boolean {
  if (URL_WITH_PASSWORD.test(text)) {
    return true;
  }
  const start = text.indexOf('?');
  return (
    start >= 0 &&
    Array.from(new URLSearchParams(text.slice(start + 1).split('#')[0])).some(
      // The value can be another URL, for example for raster tile servers
      ([name, value]) => (value && KEY_PARAM.test(toSnakeCase(name))) || hasKeyInUrl(value)
    )
  );
}

function hasKey(
  value: unknown,
  includeLayerApiKeys: boolean,
  // Metadata from the embedding app can refer to itself
  visited = new Set<unknown>()
): boolean {
  if (typeof value === 'string') {
    return hasKeyInUrl(value);
  }
  if (visited.has(value)) {
    return false;
  }
  if (Array.isArray(value)) {
    visited.add(value);
    return value.some(item => hasKey(item, includeLayerApiKeys, visited));
  }
  if (!isPlainObject(value)) {
    return false;
  }
  visited.add(value);
  return Object.entries(value).some(([field, item]) => {
    if (field === 'tile3dAccessToken' && !includeLayerApiKeys) {
      return false;
    }
    return (
      (typeof item === 'string' && item !== '' && KEY_FIELD.test(field)) ||
      hasKey(item, includeLayerApiKeys, visited)
    );
  });
}

/** Whether the map has layer API keys, which are only exported or shared if the user includes them */
export function hasLayerApiKeys(datasets?: Record<string, {metadata?: any}>): boolean {
  return Object.values(datasets || {}).some(({metadata}) => Boolean(metadata?.tile3dAccessToken));
}

type ExposedKeysParams = {
  datasets?: Record<string, {label?: string; metadata?: unknown}>;
  /** Map config as saved in the exported or shared map */
  config?: any;
  includeLayerApiKeys?: boolean;
  /** Whether previews of Mapbox styles keep the token they were requested with */
  includeStylePreviewKeys?: boolean;
};

/**
 * Names of the datasets, layers and custom map styles that carry access keys into the exported
 * or shared map. Best effort: a key can also be a part of the URL path, which looks like any other path.
 */
export function getExposedKeySources({
  datasets,
  config,
  includeLayerApiKeys = false,
  includeStylePreviewKeys = false
}: ExposedKeysParams): string[] {
  const {visState, mapStyle} = config?.config || {};
  const sources: {label?: string; content: unknown}[] = [
    ...Object.values(datasets || {}).map(({label, metadata}) => ({label, content: metadata})),
    ...(visState?.layers || []).map(({config: layerConfig}) => ({
      label: layerConfig?.label,
      content: layerConfig
    })),
    ...Object.values(mapStyle?.mapStyles || {}).map((style: any) => ({
      label: style.label,
      // HTML exports put the token of the style or the page into previews of Mapbox styles
      content:
        !includeStylePreviewKeys && getBaseMapLibrary(style) === MAP_LIB_OPTIONS.MAPBOX
          ? {...style, icon: undefined}
          : style
    }))
  ];

  return Array.from(
    new Set(
      sources
        .filter(({content}) => hasKey(content, includeLayerApiKeys))
        .map(({label}) => label || '—')
    )
  );
}
