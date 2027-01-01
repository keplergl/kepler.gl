// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  ArcGISImageDatasetMetadata,
  ArcGISImageServiceType,
  ArcGISServiceLayer,
  REMOTE_TILE
} from '@kepler.gl/constants';

const SERVICE_PATH =
  /^(.*\/(MapServer|ImageServer|FeatureServer|VectorTileServer|SceneServer))(?:\/(\d+))?(?:\/.*)?$/i;

const IMAGE_SERVICE_TYPES: ArcGISImageServiceType[] = ['MapServer', 'ImageServer'];

const WEB_MERCATOR_WKIDS = [3857, 102100, 102113, 900913];
// Geographic systems within a few meters of WGS84, close enough to frame the map.
const GEOGRAPHIC_WKIDS = [4326, 4258, 4269, 4283];
const EARTH_RADIUS = 6378137;

export type ArcGISServiceUrl = {
  /** Service root without a sublayer, operation, query or hash. */
  serviceUrl: string;
  /** Last service segment in lower case, e.g. `mapserver`. */
  serviceType: string;
  /** Sublayer the URL points at, e.g. `2` for `.../MapServer/2`. */
  layerId?: string;
};

/**
 * Split an ArcGIS REST URL into its service root and optional sublayer. The query
 * is dropped so that a pasted access token never reaches a saved map.
 */
export function parseArcGISServiceUrl(url: string): ArcGISServiceUrl | null {
  try {
    const {origin, pathname, protocol} = new URL(url.trim());
    const match =
      protocol === 'http:' || protocol === 'https:' ? SERVICE_PATH.exec(pathname) : null;
    if (!match) {
      return null;
    }
    return {
      serviceUrl: `${origin}${match[1]}`,
      serviceType: match[2].toLowerCase(),
      ...(match[3] === undefined ? {} : {layerId: match[3]})
    };
  } catch {
    return null;
  }
}

/** ArcGIS reports failures as `{error}` JSON, usually with HTTP status 200. */
export function getArcGISError(json: any): Error | null {
  if (!json?.error) {
    return null;
  }
  const {code, message} = json.error;
  if (code === 498 || code === 499) {
    return new Error('This ArcGIS service requires sign-in. Only public services are supported.');
  }
  return new Error(`ArcGIS service error: ${String(message || code || 'Unknown error').trim()}`);
}

export async function fetchArcGISJson(url: string): Promise<any> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`ArcGIS service request failed (${response.status})`);
  }
  let json: any;
  try {
    json = await response.json();
  } catch {
    throw new Error('The URL did not return ArcGIS service information.');
  }
  const error = getArcGISError(json);
  if (error) {
    throw error;
  }
  return json;
}

/** Service extent as [west, south, east, north], or null when its projection is not handled. */
export function arcGISExtentToBounds(extent: any): [number, number, number, number] | null {
  const corners = [extent?.xmin, extent?.ymin, extent?.xmax, extent?.ymax];
  // Empty services report "NaN" strings.
  if (!corners.every(value => typeof value === 'number' && Number.isFinite(value))) {
    return null;
  }
  const {wkid, latestWkid} = extent.spatialReference ?? {};
  const isOneOf = (wkids: number[]) => wkids.includes(wkid) || wkids.includes(latestWkid);

  let [west, south, east, north] = corners as number[];
  if (isOneOf(WEB_MERCATOR_WKIDS)) {
    const toLng = (x: number) => (x / EARTH_RADIUS) * (180 / Math.PI);
    const toLat = (y: number) =>
      (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * (180 / Math.PI);
    [west, south, east, north] = [toLng(west), toLat(south), toLng(east), toLat(north)];
  } else if (!isOneOf(GEOGRAPHIC_WKIDS)) {
    return null;
  }
  const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
  return [clamp(west, 180), clamp(south, 90), clamp(east, 180), clamp(north, 90)];
}

function getServiceLayers(serviceType: ArcGISImageServiceType, json: any): ArcGISServiceLayer[] {
  // An empty name draws the service as its publisher configured it.
  const defaultLayer = {name: '', title: 'Default view'};
  if (serviceType === 'MapServer') {
    // Sublayers are merged in a cached map, so the service ignores a sublayer choice.
    if (json.singleFusedMapCache) {
      return [defaultLayer];
    }
    const layers = Array.isArray(json.layers) ? json.layers : [];
    return [
      defaultLayer,
      ...layers.map(({id, name}) => ({name: String(id), title: name || `Layer ${id}`}))
    ];
  }
  const functions = Array.isArray(json.rasterFunctionInfos) ? json.rasterFunctionInfos : [];
  // `None` is the only entry when the publisher defined no processing templates.
  if (functions.every(({name}) => name === 'None')) {
    return [defaultLayer];
  }
  return [defaultLayer, ...functions.map(({name}) => ({name, title: name}))];
}

/** Service details needed to add an ArcGIS image dataset, from the service's JSON description. */
export function arcGISServiceToDatasetMetadata(
  {serviceUrl, layerId}: ArcGISServiceUrl,
  serviceType: ArcGISImageServiceType,
  json: any
): ArcGISImageDatasetMetadata {
  const capabilities: string[] =
    typeof json.capabilities === 'string'
      ? json.capabilities.split(',').map((value: string) => value.trim())
      : [];
  if (capabilities.includes('TilesOnly')) {
    throw new Error('This ArcGIS service only serves cached tiles, which are not supported yet.');
  }
  const layers = getServiceLayers(serviceType, json);
  const hasSublayers = serviceType === 'MapServer' && !json.singleFusedMapCache;
  const defaultLayer = hasSublayers ? layerId : undefined;
  if (defaultLayer !== undefined && !layers.some(layer => layer.name === defaultLayer)) {
    throw new Error(`Layer ${defaultLayer} was not found in this ArcGIS service.`);
  }
  const pathName = serviceUrl.split('/').slice(-2)[0];
  // ArcGIS titles a map `Layers` when its author did not name it.
  const title = json.documentInfo?.Title === 'Layers' ? '' : json.documentInfo?.Title;
  return {
    type: REMOTE_TILE,
    serviceType,
    serviceUrl,
    label: title || json.name || decodeURIComponent(pathName),
    attribution: json.copyrightText || '',
    bounds: arcGISExtentToBounds(json.fullExtent ?? json.extent),
    maxImageWidth: json.maxImageWidth,
    maxImageHeight: json.maxImageHeight,
    queryable: serviceType === 'ImageServer' || capabilities.includes('Query'),
    layers,
    ...(defaultLayer === undefined ? {} : {defaultLayer})
  };
}

/** Fetch the description of a public ArcGIS map or image service. */
export async function getArcGISImageMetadata(url: string): Promise<ArcGISImageDatasetMetadata> {
  const service = parseArcGISServiceUrl(url);
  if (!service) {
    throw new Error('Enter an ArcGIS REST URL ending in MapServer or ImageServer.');
  }
  const serviceType = IMAGE_SERVICE_TYPES.find(type => type.toLowerCase() === service.serviceType);
  if (!serviceType) {
    throw new Error(
      service.serviceType === 'sceneserver'
        ? 'ArcGIS scene services are 3D tiles. Add this URL from the 3D Tile tab.'
        : 'Only ArcGIS MapServer and ImageServer URLs are supported.'
    );
  }
  const json = await fetchArcGISJson(`${service.serviceUrl}?f=json`);
  return arcGISServiceToDatasetMetadata(service, serviceType, json);
}
