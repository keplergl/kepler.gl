// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Feature, Polygon} from 'geojson';

import WMSLayer from './wms-layer';

const polygon: Feature<Polygon> = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [10, 40],
        [12, 40],
        [11, 42],
        [10, 40]
      ]
    ]
  }
};

function readBlobText(blob: Blob): Promise<string> {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
}

function makeLayer() {
  const layer = new WMSLayer({
    id: 'wms-extract',
    dataId: 'wms',
    label: 'Road Network',
    layers: [{name: 'roads', title: 'Roads', boundingBox: [], queryable: false}]
  } as any);
  layer.updateMeta({tilesetDataUrl: 'https://example.test/wms', wmsVersion: '1.3.0'});
  return layer;
}

describe('WMSLayer.downloadClip', () => {
  const originalFetch = global.fetch;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let downloads: Array<{name: string | null; blob: Blob}>;

  beforeEach(() => {
    downloads = [];
    const blobs = new Map<string, Blob>();
    URL.createObjectURL = jest.fn((blob: Blob) => {
      const url = `blob:${blobs.size}`;
      blobs.set(url, blob);
      return url;
    });
    URL.revokeObjectURL = jest.fn();
    jest.spyOn(document.body, 'appendChild').mockImplementation(node => {
      const link = node as HTMLAnchorElement;
      downloads.push({
        name: link.getAttribute('download'),
        blob: blobs.get(link.getAttribute('href') || '') as Blob
      });
      return node;
    });
    jest.spyOn(document.body, 'removeChild').mockImplementation(node => node);
    // jsdom does not implement navigation for the download link click.
    jest.spyOn(HTMLAnchorElement.prototype, 'dispatchEvent').mockReturnValue(true);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    jest.restoreAllMocks();
  });

  it('saves the GetMap image and a GeoJSON sidecar for the drawing bbox', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['png'], {type: 'image/png'})
    });

    await expect(makeLayer().downloadClip(polygon)).resolves.toEqual({png: true, json: true});

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const requestUrl = new URL((global.fetch as jest.Mock).mock.calls[0][0]);
    expect(requestUrl.searchParams.get('REQUEST')).toBe('GetMap');
    expect(requestUrl.searchParams.get('LAYERS')).toBe('roads');
    expect(requestUrl.searchParams.get('CRS')).toBe('EPSG:3857');

    expect(downloads.map(d => d.name)).toEqual(['Road_Network-clip.png', 'Road_Network-clip.json']);
    expect(downloads[0].blob.type).toBe('image/png');
    const sidecar = JSON.parse(await readBlobText(downloads[1].blob));
    expect(sidecar.features[0].properties).toMatchObject({
      wms_layer: 'roads',
      crs: 'EPSG:3857',
      request_url: requestUrl.toString()
    });
    expect(sidecar.features[0].geometry.coordinates[0]).toEqual([
      [10, 40],
      [12, 40],
      [12, 42],
      [10, 42],
      [10, 40]
    ]);
  });

  it('saves nothing when the server returns a service exception', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['<ServiceExceptionReport/>'], {type: 'text/xml'})
    });

    await expect(makeLayer().downloadClip(polygon)).resolves.toEqual({png: false, json: false});
    expect(downloads).toEqual([]);
  });

  it('saves nothing when the request fails', async () => {
    global.fetch = jest.fn().mockResolvedValue({ok: false});

    await expect(makeLayer().downloadClip(polygon)).resolves.toEqual({png: false, json: false});
    expect(downloads).toEqual([]);
  });
});
