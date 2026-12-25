// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {arcGISExtentToBounds, getArcGISImageMetadata, parseArcGISServiceUrl} from './arcgis-utils';

const MAP_SERVICE = 'https://example.com/arcgis/rest/services/Folder/USA/MapServer';
const IMAGE_SERVICE = 'https://example.com/arcgis/rest/services/Land/ImageServer';

const originalFetch = global.fetch;
const respond = (json: unknown, ok = true, status = 200) => {
  global.fetch = jest.fn().mockResolvedValue({ok, status, json: async () => json});
};
afterEach(() => {
  global.fetch = originalFetch;
});

describe('parseArcGISServiceUrl', () => {
  it.each([
    [MAP_SERVICE, {serviceUrl: MAP_SERVICE, serviceType: 'mapserver'}],
    [`${MAP_SERVICE}/2`, {serviceUrl: MAP_SERVICE, serviceType: 'mapserver', layerId: '2'}],
    [` ${IMAGE_SERVICE}/?f=json `, {serviceUrl: IMAGE_SERVICE, serviceType: 'imageserver'}],
    [`${MAP_SERVICE}/export?bbox=1`, {serviceUrl: MAP_SERVICE, serviceType: 'mapserver'}]
  ])('reads the service from %s', (url, expected) => {
    expect(parseArcGISServiceUrl(url)).toEqual(expected);
  });

  it('drops access tokens so they are not saved with the map', () => {
    expect(JSON.stringify(parseArcGISServiceUrl(`${MAP_SERVICE}?token=secret`))).not.toContain(
      'secret'
    );
  });

  it.each(['', 'not a url', 'https://example.com/wms', 'ftp://example.com/a/MapServer'])(
    'rejects %p',
    url => expect(parseArcGISServiceUrl(url)).toBeNull()
  );
});

describe('arcGISExtentToBounds', () => {
  it('converts Web Mercator meters to longitude and latitude', () => {
    const half = 20037508.342789244;
    const bounds = arcGISExtentToBounds({
      xmin: -half,
      ymin: 0,
      xmax: half / 2,
      ymax: half,
      spatialReference: {wkid: 102100, latestWkid: 3857}
    });
    [-180, 0, 90, 85.0511].forEach((value, i) => expect(bounds?.[i]).toBeCloseTo(value, 3));
  });

  it('keeps geographic extents and clamps them to the globe', () => {
    expect(
      arcGISExtentToBounds({
        xmin: -200,
        ymin: -95,
        xmax: -66,
        ymax: 71,
        spatialReference: {wkid: 4269}
      })
    ).toEqual([-180, -90, -66, 71]);
  });

  it.each([
    [undefined],
    [{xmin: 'NaN', ymin: 'NaN', xmax: 'NaN', ymax: 'NaN', spatialReference: {wkid: 4326}}],
    [{xmin: 0, ymin: 0, xmax: 1, ymax: 1}],
    [{xmin: -2364615, ymin: 256035, xmax: 2266845, ymax: 3180435, spatialReference: {wkid: 5070}}]
  ])('has no bounds for %p', extent => {
    expect(arcGISExtentToBounds(extent)).toBeNull();
  });
});

describe('getArcGISImageMetadata', () => {
  it('lists map service sublayers after the default view and preselects one from the URL', async () => {
    respond({
      capabilities: 'Map,Query,Data',
      documentInfo: {Title: 'Layers'},
      copyrightText: 'Esri',
      maxImageWidth: 2048,
      layers: [
        {id: 0, name: 'Cities'},
        {id: 2, name: 'States'}
      ]
    });
    await expect(getArcGISImageMetadata(`${MAP_SERVICE}/2?token=secret`)).resolves.toMatchObject({
      serviceType: 'MapServer',
      serviceUrl: MAP_SERVICE,
      label: 'USA',
      attribution: 'Esri',
      bounds: null,
      maxImageWidth: 2048,
      queryable: true,
      defaultLayer: '2',
      layers: [
        {name: '', title: 'Default view'},
        {name: '0', title: 'Cities'},
        {name: '2', title: 'States'}
      ]
    });
    expect(global.fetch).toHaveBeenCalledWith(`${MAP_SERVICE}?f=json`);
  });

  it('offers only the default view of a cached map, which cannot draw one sublayer', async () => {
    respond({capabilities: 'Map', singleFusedMapCache: true, layers: [{id: 0, name: 'Imagery'}]});
    const metadata = await getArcGISImageMetadata(`${MAP_SERVICE}/0`);
    expect(metadata.layers.map(({name}) => name)).toEqual(['']);
    expect(metadata).not.toHaveProperty('defaultLayer');
  });

  it('is not queryable without the Query capability', async () => {
    respond({capabilities: 'Map,Tilemap', layers: []});
    await expect(getArcGISImageMetadata(MAP_SERVICE)).resolves.toMatchObject({queryable: false});
  });

  it('lists image service raster functions, but not a lone None', async () => {
    respond({capabilities: 'Image', name: 'Land', rasterFunctionInfos: [{name: 'None'}]});
    const plain = await getArcGISImageMetadata(IMAGE_SERVICE);
    expect(plain.layers.map(({name}) => name)).toEqual(['']);

    respond({capabilities: 'Image', rasterFunctionInfos: [{name: 'NDVI'}, {name: 'None'}]});
    const processed = await getArcGISImageMetadata(IMAGE_SERVICE);
    expect(processed.layers.map(({name}) => name)).toEqual(['', 'NDVI', 'None']);
  });

  it.each([
    [499, 'Token Required', /requires sign-in/],
    [498, 'Invalid Token', /requires sign-in/],
    [404, 'Service USA/MapServer not found ', /Service USA\/MapServer not found$/]
  ])('reports error %s sent with HTTP 200', async (code, message, expected) => {
    respond({error: {code, message}});
    await expect(getArcGISImageMetadata(MAP_SERVICE)).rejects.toThrow(expected);
  });

  it('rejects failed requests, tile-only services and missing sublayers', async () => {
    respond(null, false, 503);
    await expect(getArcGISImageMetadata(MAP_SERVICE)).rejects.toThrow(/503/);
    respond({capabilities: 'Map,TilesOnly,Tilemap', layers: []});
    await expect(getArcGISImageMetadata(MAP_SERVICE)).rejects.toThrow(/cached tiles/);
    respond({capabilities: 'Map', layers: [{id: 0, name: 'Cities'}]});
    await expect(getArcGISImageMetadata(`${MAP_SERVICE}/9`)).rejects.toThrow(/Layer 9/);
  });

  it.each([
    ['https://example.com/rest/services/A/FeatureServer/0', /Only ArcGIS MapServer/],
    ['https://example.com/rest/services/A/SceneServer', /3D Tile tab/],
    ['https://example.com/wms', /ending in MapServer or ImageServer/]
  ])('explains why %s is not supported without a request', async (url, expected) => {
    respond({});
    await expect(getArcGISImageMetadata(url)).rejects.toThrow(expected);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
