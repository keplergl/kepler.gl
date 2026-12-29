// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ImageSource} from '@loaders.gl/wms';
import type {ImageType} from '@loaders.gl/wms';
import type {GetImageParameters, ImageSourceMetadata} from '@loaders.gl/loader-utils';

import type {ArcGISImageServiceType} from '@kepler.gl/constants';
import {fetchArcGISJson, getArcGISError} from '@kepler.gl/utils';

import {WGS84ToPseudoMercator} from './wms-layer';

// Limits of ArcGIS services that do not report their own.
const DEFAULT_MAX_IMAGE_SIZE = 4096;
// Pixels around a click that still select a point or line.
const IDENTIFY_TOLERANCE = 3;
const IDENTIFY_DPI = 96;

type Bounds = [number, number, number, number];

export type ArcGISImageSourceProps = {
  serviceUrl: string;
  serviceType: ArcGISImageServiceType;
  maxImageWidth?: number;
  maxImageHeight?: number;
};

export type ArcGISImageParameters = Pick<GetImageParameters, 'width' | 'height'> & {
  /** Bounds in the units of `srs`. */
  bbox: Bounds;
  srs: 'EPSG:4326' | 'EPSG:3857';
  /** One sublayer id or raster function name. Empty draws the service's default view. */
  layers: string[];
  transparent?: boolean;
};

/** The clicked point, and the parameters the displayed image was requested with. */
export type ArcGISIdentifyParameters = Pick<
  ArcGISImageParameters,
  'bbox' | 'srs' | 'width' | 'height'
> & {
  /** Longitude and latitude. */
  coordinate: [number, number];
  layer: string;
};

// Servers older than 10 only know Web Mercator by its Esri id.
const getSpatialReference = (srs: ArcGISImageParameters['srs']) =>
  srs === 'EPSG:4326' ? '4326' : '102100';

/**
 * Image size with the same proportions as the bounds and about as many pixels as the
 * viewport. ArcGIS widens the drawn extent when the two differ, instead of stretching the
 * image like a WMS server, so the image would land in the wrong place.
 */
export function getArcGISImageSize(
  [minX, minY, maxX, maxY]: Bounds,
  {width, height}: {width: number; height: number},
  maxWidth = DEFAULT_MAX_IMAGE_SIZE,
  maxHeight = DEFAULT_MAX_IMAGE_SIZE
): {width: number; height: number} {
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (!(spanX > 0 && spanY > 0)) {
    return {width: Math.round(width), height: Math.round(height)};
  }
  const pixelsPerUnit = Math.min(
    Math.sqrt((width * height) / (spanX * spanY)),
    maxWidth / spanX,
    maxHeight / spanY
  );
  return {
    width: Math.max(1, Math.round(spanX * pixelsPerUnit)),
    height: Math.max(1, Math.round(spanY * pixelsPerUnit))
  };
}

/** Requests rendered images from a public ArcGIS MapServer or ImageServer. */
export default class ArcGISImageSource extends ImageSource {
  props: ArcGISImageSourceProps;

  constructor(props: ArcGISImageSourceProps) {
    super();
    this.props = props;
  }

  /** Service details are loaded with the dataset, so drawing needs no metadata request. */
  async getMetadata(): Promise<ImageSourceMetadata> {
    return {name: this.props.serviceUrl, keywords: [], layers: []};
  }

  _getImageSize(bbox: Bounds, size: {width: number; height: number}) {
    return getArcGISImageSize(bbox, size, this.props.maxImageWidth, this.props.maxImageHeight);
  }

  getImageUrl({bbox, srs, layers, transparent = true, ...size}: ArcGISImageParameters): string {
    const {serviceUrl, serviceType} = this.props;
    const {width, height} = this._getImageSize(bbox, size);
    const spatialReference = getSpatialReference(srs);
    const params = new URLSearchParams({
      bbox: bbox.join(','),
      bboxSR: spatialReference,
      imageSR: spatialReference,
      size: `${width},${height}`,
      f: 'image'
    });
    const [layer] = layers;
    if (serviceType === 'ImageServer') {
      params.set('format', transparent ? 'jpgpng' : 'jpg');
      params.set('adjustAspectRatio', 'false');
      if (layer) {
        params.set('renderingRule', JSON.stringify({rasterFunction: layer}));
      }
      return `${serviceUrl}/exportImage?${params}`;
    }
    params.set('format', transparent ? 'png32' : 'png24');
    params.set('transparent', String(transparent));
    if (layer) {
      params.set('layers', `show:${layer}`);
    }
    return `${serviceUrl}/export?${params}`;
  }

  async getImage(parameters: unknown): Promise<ImageType> {
    const response = await fetch(this.getImageUrl(parameters as ArcGISImageParameters));
    if (!response.ok) {
      throw new Error(`ArcGIS image request failed (${response.status})`);
    }
    if (!response.headers.get('content-type')?.startsWith('image/')) {
      const json = await response.json().catch(() => null);
      throw getArcGISError(json) ?? new Error('The ArcGIS service did not return an image.');
    }
    return await createImageBitmap(await response.blob());
  }

  /** Attributes or pixel values at a clicked point, or null where there is no data. */
  async identify(
    parameters: ArcGISIdentifyParameters
  ): Promise<Array<{name: string; value: string}> | null> {
    return this.props.serviceType === 'ImageServer'
      ? this._identifyPixel(parameters)
      : this._identifyFeature(parameters);
  }

  async _identifyFeature({coordinate, bbox, srs, layer, ...size}: ArcGISIdentifyParameters) {
    // ArcGIS derives the map scale and click tolerance from the extent and size, so both must
    // match the displayed image.
    const {width, height} = this._getImageSize(bbox, size);
    const [lng, lat] = coordinate;
    const point = srs === 'EPSG:4326' ? [lng, lat] : WGS84ToPseudoMercator([lng, lat]);
    const params = new URLSearchParams({
      geometry: point.join(','),
      geometryType: 'esriGeometryPoint',
      sr: getSpatialReference(srs),
      tolerance: String(IDENTIFY_TOLERANCE),
      mapExtent: bbox.join(','),
      imageDisplay: `${width},${height},${IDENTIFY_DPI}`,
      // `visible` skips sublayers hidden by default, even when one was picked by the user.
      layers: layer ? `all:${layer}` : 'visible',
      returnGeometry: 'false',
      f: 'json'
    });
    const {results} = await fetchArcGISJson(`${this.props.serviceUrl}/identify?${params}`);
    const feature = results?.[0];
    if (!feature) {
      return null;
    }
    const attributes = Object.entries(feature.attributes ?? {})
      .filter(([name, value]) => name !== 'Shape' && value !== null && value !== 'Null')
      .map(([name, value]) => ({name, value: String(value)}));
    return [{name: 'Layer', value: String(feature.layerName)}, ...attributes];
  }

  async _identifyPixel({coordinate: [x, y], layer}: ArcGISIdentifyParameters) {
    const params = new URLSearchParams({
      geometry: JSON.stringify({x, y, spatialReference: {wkid: 4326}}),
      geometryType: 'esriGeometryPoint',
      returnGeometry: 'false',
      returnCatalogItems: 'false',
      f: 'json'
    });
    if (layer) {
      params.set('renderingRule', JSON.stringify({rasterFunction: layer}));
    }
    const {value} = await fetchArcGISJson(`${this.props.serviceUrl}/identify?${params}`);
    if (value === undefined || value === null || value === 'NoData') {
      return null;
    }
    const bands = String(value).split(/,\s*/);
    return bands.length > 1
      ? bands.map((band, index) => ({name: `Band ${index + 1}`, value: band}))
      : [{name: 'Value', value: bands[0]}];
  }
}
