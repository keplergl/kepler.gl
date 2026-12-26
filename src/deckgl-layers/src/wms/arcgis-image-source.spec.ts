// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import ArcGISImageSource, {getArcGISImageSize} from './arcgis-image-source';

const MAP_SERVICE = 'https://example.com/arcgis/rest/services/USA/MapServer';
const IMAGE_SERVICE = 'https://example.com/arcgis/rest/services/Land/ImageServer';
const mapSource = new ArcGISImageSource({serviceUrl: MAP_SERVICE, serviceType: 'MapServer'});
const imageSource = new ArcGISImageSource({serviceUrl: IMAGE_SERVICE, serviceType: 'ImageServer'});
const view = {
  bbox: [0, 0, 200, 100] as [number, number, number, number],
  srs: 'EPSG:3857' as const,
  width: 800,
  height: 400,
  layers: ['']
};
const click = {
  coordinate: [-122.4, 37.6] as [number, number],
  bbox: [-124, 37, -120, 39] as [number, number, number, number],
  srs: 'EPSG:4326' as const,
  width: 800,
  height: 400,
  layer: ''
};

const originalFetch = global.fetch;
const originalCreateImageBitmap = global.createImageBitmap;
const respond = (body: any, contentType = 'application/json', ok = true, status = 200) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok,
    status,
    headers: {get: () => contentType},
    json: async () => body,
    blob: async () => body
  });
};
const requested = () => new URL((global.fetch as jest.Mock).mock.calls[0][0]);
afterEach(() => {
  global.fetch = originalFetch;
  global.createImageBitmap = originalCreateImageBitmap;
});

describe('getArcGISImageSize', () => {
  it.each([[[0, 0, 200, 200]], [[-180, -90, 180, 90]], [[0, 0, 5000, 100]]] as Array<
    [[number, number, number, number]]
  >)('keeps the proportions of %p, which ArcGIS needs to draw the requested extent', bbox => {
    const {width, height} = getArcGISImageSize(bbox, {width: 800, height: 300});
    const [minX, minY, maxX, maxY] = bbox;
    expect(Math.abs(width - (height * (maxX - minX)) / (maxY - minY))).toBeLessThanOrEqual(
      (0.5 * (maxX - minX)) / (maxY - minY) + 0.5
    );
    expect((width * height) / (800 * 300)).toBeCloseTo(1, 1);
  });

  it('scales both sides down to the service limits', () => {
    expect(getArcGISImageSize([0, 0, 200, 100], {width: 4000, height: 2000}, 1000, 4000)).toEqual({
      width: 1000,
      height: 500
    });
  });

  it('falls back to the viewport for empty bounds', () => {
    expect(getArcGISImageSize([1, 1, 1, 1], {width: 800, height: 300})).toEqual({
      width: 800,
      height: 300
    });
  });
});

describe('ArcGISImageSource image requests', () => {
  it('exports a map image, limited to a sublayer when one is selected', () => {
    const url = new URL(mapSource.getImageUrl(view));
    expect(url.origin + url.pathname).toBe(`${MAP_SERVICE}/export`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      bbox: '0,0,200,100',
      bboxSR: '102100',
      imageSR: '102100',
      size: '800,400',
      f: 'image',
      format: 'png32',
      transparent: 'true'
    });
    const sublayer = new URL(mapSource.getImageUrl({...view, layers: ['2'], transparent: false}));
    expect(sublayer.searchParams.get('layers')).toBe('show:2');
    expect(sublayer.searchParams.get('transparent')).toBe('false');
  });

  it('exports an image service with a raster function in degrees on the globe', () => {
    const url = new URL(imageSource.getImageUrl({...view, srs: 'EPSG:4326', layers: ['NDVI']}));
    expect(url.origin + url.pathname).toBe(`${IMAGE_SERVICE}/exportImage`);
    expect(url.searchParams.get('imageSR')).toBe('4326');
    expect(url.searchParams.get('adjustAspectRatio')).toBe('false');
    expect(JSON.parse(url.searchParams.get('renderingRule') || '')).toEqual({
      rasterFunction: 'NDVI'
    });
  });

  it('decodes the returned image', async () => {
    const bitmap = {} as ImageBitmap;
    const blob = new Blob(['png']);
    global.createImageBitmap = jest.fn().mockResolvedValue(bitmap);
    respond(blob, 'image/png');
    await expect(mapSource.getImage(view)).resolves.toBe(bitmap);
    expect(global.createImageBitmap).toHaveBeenCalledWith(blob);
  });

  it('rejects errors, including JSON errors sent with HTTP 200', async () => {
    respond({error: {code: 499, message: 'Token Required'}});
    await expect(mapSource.getImage(view)).rejects.toThrow(/requires sign-in/);
    respond({}, 'text/html');
    await expect(mapSource.getImage(view)).rejects.toThrow(/did not return an image/);
    respond(null, 'text/html', false, 502);
    await expect(mapSource.getImage(view)).rejects.toThrow(/502/);
  });
});

describe('ArcGISImageSource.identify', () => {
  it('returns the top feature without geometry or empty attributes', async () => {
    respond({
      results: [
        {layerName: 'States', attributes: {NAME: 'California', Shape: 'Polygon', NOTE: 'Null'}},
        {layerName: 'Counties', attributes: {NAME: 'San Mateo'}}
      ]
    });
    await expect(mapSource.identify({...click, layer: '2'})).resolves.toEqual([
      {name: 'Layer', value: 'States'},
      {name: 'NAME', value: 'California'}
    ]);
    expect(requested().searchParams.get('geometry')).toBe('-122.4,37.6');
    expect(requested().searchParams.get('mapExtent')).toBe('-124,37,-120,39');
    expect(requested().searchParams.get('sr')).toBe('4326');
    expect(requested().searchParams.get('layers')).toBe('all:2');
  });

  it('describes the image that was drawn, so the map scale and tolerance match', async () => {
    const source = new ArcGISImageSource({
      serviceUrl: MAP_SERVICE,
      serviceType: 'MapServer',
      maxImageWidth: 1000
    });
    const drawn = {
      bbox: [-14000000, 4000000, -12000000, 5000000] as [number, number, number, number],
      srs: 'EPSG:3857' as const,
      width: 4000,
      height: 2000
    };
    const image = new URL(source.getImageUrl({...drawn, layers: ['']})).searchParams;
    respond({results: []});
    await source.identify({...drawn, coordinate: [-120, 38], layer: ''});
    const query = requested().searchParams;
    expect(image.get('size')).toBe('1000,500');
    expect(query.get('imageDisplay')).toBe('1000,500,96');
    expect(query.get('mapExtent')).toBe(image.get('bbox'));
    expect(query.get('sr')).toBe(image.get('imageSR'));
    const [x, y] = (query.get('geometry') || '').split(',').map(Number);
    expect(x).toBeCloseTo(-13358338.9, 0);
    expect(y).toBeCloseTo(4579425.8, 0);
  });

  it('returns pixel values by band', async () => {
    respond({value: '21'});
    await expect(imageSource.identify(click)).resolves.toEqual([{name: 'Value', value: '21'}]);
    respond({value: '1295, 1078'});
    await expect(imageSource.identify(click)).resolves.toEqual([
      {name: 'Band 1', value: '1295'},
      {name: 'Band 2', value: '1078'}
    ]);
  });

  it('returns null where the service has no data', async () => {
    respond({results: []});
    await expect(mapSource.identify(click)).resolves.toBeNull();
    respond({value: 'NoData'});
    await expect(imageSource.identify(click)).resolves.toBeNull();
  });
});
