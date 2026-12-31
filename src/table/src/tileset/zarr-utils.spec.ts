/**
 * SPDX-License-Identifier: MIT
 * Copyright contributors to the kepler.gl project
 * @jest-environment node
 */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {ZarrDatasetMetadata, ZarrVariableInfo} from '@kepler.gl/constants';

import {parseGeoZarrMetadata} from '@developmentseed/geozarr';
import * as projections from '@developmentseed/proj';
import {validateBounds} from '@kepler.gl/utils';
import {BoolArray, UnicodeStringArray} from 'zarrita';

import {
  ZarrMetadataProgress,
  affineFromCellCenters,
  assignVariableDisplayNames,
  buildMultiscaleAttrs,
  childPrefix,
  clearZarrStoreCache,
  decodeCfTime,
  decodeZarrCoordinate,
  isWebMercatorPyramid,
  multiscaleVariableNames,
  orderLevelsFinestFirst,
  parseOmeMultiscaleLevels,
  getZarrDimensionNames,
  getZarrMetadata,
  openZarrNode,
  openZarrStore,
  getZarrTimeDomain,
  axisSpacingFromValues,
  getZarrVariable,
  parseCfTimeUnits,
  parseGdalGeoTransform,
  resolveCoordinatePath,
  selectZarrVariable
} from './zarr-utils';
import {getZarrAxis, getZarrForecastAxes, formatZarrCoordinate} from './zarr-axis';

const HOUR = 3_600_000;
const DAY = 86_400_000;

function axisVariable(nonSpatialDims: ZarrVariableInfo['nonSpatialDims']): ZarrVariableInfo {
  return {
    path: 'climate',
    name: 'climate',
    displayName: 'climate',
    dtype: 'float32',
    shape: [...nonSpatialDims.map(d => d.size), 2, 2],
    chunks: [1, 2, 2],
    nonSpatialDims
  };
}

describe('Zarr metadata', () => {
  const url = 'https://example.com/cancellable.zarr';
  const originalGlobals = {
    fetch: globalThis.fetch,
    Request: globalThis.Request,
    Headers: globalThis.Headers
  };
  const fetchMock = jest.fn();
  const lookupCode = 'EPSG:4258';
  const lookupUrl = 'https://epsg.io/4258.json';
  const lookupDefinition = {
    type: 'GeographicCRS',
    name: 'ETRS89',
    datum: {
      type: 'GeodeticReferenceFrame',
      name: 'European Terrestrial Reference System 1989',
      ellipsoid: {name: 'GRS 1980', semi_major_axis: 6378137, inverse_flattening: 298.257222101}
    },
    coordinate_system: {
      subtype: 'ellipsoidal',
      axis: [
        {name: 'Geodetic latitude', abbreviation: 'Lat', direction: 'north', unit: 'degree'},
        {name: 'Geodetic longitude', abbreviation: 'Lon', direction: 'east', unit: 'degree'}
      ]
    }
  };
  const array = {
    zarr_format: 2,
    shape: [2, 2, 2],
    chunks: [1, 2, 2],
    dtype: '<f8',
    compressor: null,
    fill_value: null,
    order: 'C',
    filters: null
  };
  const consolidated = {
    zarr_consolidated_format: 1,
    metadata: {
      '.zgroup': {zarr_format: 2},
      '.zattrs': {},
      'climate/.zarray': array,
      'climate/.zattrs': {
        _ARRAY_DIMENSIONS: ['month', 'lat', 'lon'],
        'spatial:dimensions': ['lat', 'lon'],
        'spatial:transform': [1, 0, 0, 0, -1, 2],
        'spatial:shape': [2, 2],
        'proj:code': 'EPSG:4326'
      },
      'month/.zarray': {...array, shape: [2], chunks: [2]},
      'month/.zattrs': {_ARRAY_DIMENSIONS: ['month']}
    }
  };

  function serve(request: Request) {
    if (request.url.endsWith('/.zmetadata')) {
      return new Response(JSON.stringify(consolidated));
    }
    if (request.url.endsWith('/month/0')) {
      return new Response(Buffer.from(new Float64Array([1, 2]).buffer));
    }
    return new Response(null, {status: 404});
  }

  function pendingUntilAbort(signal: AbortSignal) {
    return new Promise<never>((_, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
      } else {
        signal.addEventListener('abort', () => reject(signal.reason), {once: true});
      }
    });
  }

  beforeAll(() => Object.assign(globalThis, {Request, Headers, fetch: fetchMock}));
  afterAll(() => Object.assign(globalThis, originalGlobals));
  beforeEach(() => {
    clearZarrStoreCache();
    projections.PROJECTION_REGISTRY.delete(lookupCode);
    fetchMock.mockReset();
  });
  afterEach(() => {
    clearZarrStoreCache();
    projections.PROJECTION_REGISTRY.delete(lookupCode);
  });

  function serveLookupMetadata(request: Request) {
    return request.url.endsWith('/.zmetadata')
      ? Response.json({
          ...consolidated,
          metadata: {
            ...consolidated.metadata,
            'climate/.zattrs': {
              ...consolidated.metadata['climate/.zattrs'],
              'proj:code': lookupCode
            }
          }
        })
      : serve(request);
  }

  async function metadataWithGeoAttrs(attrs: Record<string, unknown>) {
    fetchMock.mockImplementation((request: Request | string) =>
      Promise.resolve(
        typeof request === 'string'
          ? new Response(null, {status: 503})
          : request.url.endsWith('/.zmetadata')
          ? Response.json({
              ...consolidated,
              metadata: {
                ...consolidated.metadata,
                'climate/.zattrs': {...consolidated.metadata['climate/.zattrs'], ...attrs}
              }
            })
          : serve(request)
      )
    );
    return getZarrMetadata(url);
  }

  it.each([
    ['geographic', [1, 0, 0, 0, -1, 2], [0, 0, 2, 2]],
    ['rotated', [1, 0.5, 10, 0.25, -1, 20], [10, 18, 13, 20.5]],
    ['0–360 global', [180, 0, 0, 0, -90, 90], [-180, -90, 180, 90]],
    ['0–360 regional', [10, 0, 200, 0, -1, 2], [-160, 0, -140, 2]],
    ['antimeridian', [10, 0, 170, 0, -1, 2], [-180, 0, 180, 2]],
    ['polar edge cells', [1, 0, 0, 0, -90.5, 90.5], [0, -90, 2, 90]]
  ])('derives valid zoom bounds for %s grids', async (_name, transform, bounds) => {
    const metadata = await metadataWithGeoAttrs({'spatial:transform': transform});
    expect(metadata.bounds).toEqual(bounds);
    expect(metadata.variables[0].spatialMetadata?.bounds).toEqual(bounds);
    expect(validateBounds(metadata.bounds)).toBe(metadata.bounds);
  });

  it('projects the raster footprint from Web Mercator to geographic bounds', async () => {
    const halfWorld = 20037508.342789244;
    const metadata = await metadataWithGeoAttrs({
      'proj:code': 'EPSG:3857',
      'spatial:transform': [halfWorld, 0, -halfWorld, 0, -halfWorld, halfWorld]
    });
    expect(metadata.bounds?.[0]).toBeCloseTo(-180);
    expect(metadata.bounds?.[1]).toBeCloseTo(-85.0511287798);
    expect(metadata.bounds?.[2]).toBeCloseTo(180);
    expect(metadata.bounds?.[3]).toBeCloseTo(85.0511287798);
    expect(validateBounds(metadata.bounds)).toBe(metadata.bounds);
  });

  it('uses declared WKT without an EPSG lookup', async () => {
    const metadata = await metadataWithGeoAttrs({
      'proj:code': undefined,
      'proj:wkt2':
        'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]'
    });
    expect(metadata.bounds).toEqual([0, 0, 2, 2]);
  });

  it('keeps the variable available if a CRS definition cannot be resolved', async () => {
    const metadata = await metadataWithGeoAttrs({'proj:code': 'EPSG:999999'});
    expect(fetchMock).toHaveBeenCalledWith('https://epsg.io/999999.json', {
      signal: expect.any(AbortSignal)
    });
    expect(metadata.variables[0].path).toBe('climate');
    expect(metadata.bounds).toBeNull();
    expect(projections.PROJECTION_REGISTRY.has('EPSG:999999')).toBe(false);
  });

  it('uses the renderer CRS registry for projected grids beyond Web Mercator', async () => {
    const definition = {
      title: 'ETRS89 / UTM zone 31N',
      projName: 'utm',
      zone: 31,
      ellps: 'GRS80',
      units: 'm'
    };
    projections.PROJECTION_REGISTRY.set('EPSG:25831', Promise.resolve(definition));
    try {
      const metadata = await metadataWithGeoAttrs({
        'proj:code': 'EPSG:25831',
        'spatial:transform': [1000, 0, 500000, 0, -1000, 2000]
      });
      expect(metadata.bounds?.[0]).toBeCloseTo(3, 5);
      expect(metadata.bounds?.[1]).toBeCloseTo(0, 5);
      expect(metadata.bounds?.[2]).toBeCloseTo(3.017973, 5);
      expect(metadata.bounds?.[3]).toBeCloseTo(0.018095, 5);
      expect(validateBounds(metadata.bounds)).toBe(metadata.bounds);
      expect(fetchMock.mock.calls.some(([request]) => typeof request === 'string')).toBe(false);
    } finally {
      projections.PROJECTION_REGISTRY.delete('EPSG:25831');
    }
  });

  it.each(['headers', 'body'])(
    'cancels a stalled EPSG lookup %s and permits retry',
    async stage => {
      let started: () => void;
      const lookupStarted = new Promise<void>(resolve => {
        started = resolve;
      });
      let lookupSignal: AbortSignal;
      fetchMock.mockImplementation((request: Request | string, options?: RequestInit) => {
        if (typeof request !== 'string') return Promise.resolve(serveLookupMetadata(request));
        expect(request).toBe(lookupUrl);
        lookupSignal = options?.signal as AbortSignal;
        const stall = () => {
          started();
          return pendingUntilAbort(lookupSignal);
        };
        return stage === 'headers' ? stall() : Promise.resolve({ok: true, json: stall});
      });
      const controller = new AbortController();
      const pending = getZarrMetadata(url, {signal: controller.signal});
      const reason = new DOMException('Metadata load cancelled', 'AbortError');
      const rejected = expect(pending).rejects.toBe(reason);
      await lookupStarted;
      const requestCount = fetchMock.mock.calls.length;
      controller.abort(reason);
      await rejected;
      expect(lookupSignal!.aborted).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(requestCount);
      expect(projections.PROJECTION_REGISTRY.has(lookupCode)).toBe(false);

      fetchMock.mockImplementation((request: Request | string) =>
        Promise.resolve(
          typeof request === 'string'
            ? Response.json(lookupDefinition)
            : serveLookupMetadata(request)
        )
      );
      const retry = await getZarrMetadata(url, {signal: new AbortController().signal});
      expect(retry.variable).toBe('climate');
      retry.bounds!.forEach((value, index) => expect(value).toBeCloseTo([0, 0, 2, 2][index]));
      expect(projections.PROJECTION_REGISTRY.has(lookupCode)).toBe(true);
      const lookupCount = fetchMock.mock.calls.filter(([request]) => request === lookupUrl).length;
      const cached = await getZarrMetadata(url);
      expect(cached.bounds).toEqual(retry.bounds);
      expect(fetchMock.mock.calls.filter(([request]) => request === lookupUrl)).toHaveLength(
        lookupCount
      );
    }
  );

  it.each(['headers', 'body'])(
    'times out stalled EPSG lookup %s without preventing a signal-free metadata load',
    async stage => {
      jest.useFakeTimers();
      try {
        let started: () => void;
        const lookupStarted = new Promise<void>(resolve => {
          started = resolve;
        });
        let lookupSignal: AbortSignal;
        fetchMock.mockImplementation((request: Request | string, options?: RequestInit) => {
          if (typeof request !== 'string') return Promise.resolve(serveLookupMetadata(request));
          expect(request).toBe(lookupUrl);
          lookupSignal = options?.signal as AbortSignal;
          const stall = () => {
            started();
            return pendingUntilAbort(lookupSignal);
          };
          return stage === 'headers' ? stall() : Promise.resolve({ok: true, json: stall});
        });
        const pending = getZarrMetadata(url);
        await lookupStarted;
        await jest.advanceTimersByTimeAsync(5000);
        const metadata = await pending;
        expect(lookupSignal!.aborted).toBe(true);
        expect(metadata.variable).toBe('climate');
        expect(metadata.bounds).toBeNull();
        expect(metadata.nonSpatialDims[0].values).toEqual([1, 2]);
        expect(projections.PROJECTION_REGISTRY.has(lookupCode)).toBe(false);
        expect(jest.getTimerCount()).toBe(0);
      } finally {
        jest.useRealTimers();
      }
    }
  );

  it('does not publish zoom bounds for a footprint outside geographic latitude limits', async () => {
    const metadata = await metadataWithGeoAttrs({'spatial:transform': [1, 0, 0, 0, 1, 100]});
    expect(metadata.bounds).toBeNull();
  });

  it.each(['known', 'unknown', 'encoded', 'understated'])(
    'reports streamed metadata and coordinate bytes with %s response size',
    async size => {
      const bytes = new TextEncoder().encode(JSON.stringify(consolidated));
      const headers: Record<string, string> = {};
      if (size === 'known') headers['content-length'] = String(bytes.length);
      if (size === 'encoded') {
        headers['content-length'] = '500';
        headers['content-encoding'] = 'gzip';
      }
      // A proxy can hide the encoding but keep the smaller, encoded length.
      if (size === 'understated') headers['content-length'] = '50';
      let bodyController: ReadableStreamDefaultController<Uint8Array> | undefined;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          bodyController = controller;
        }
      });
      fetchMock.mockImplementation((request: Request) =>
        Promise.resolve(
          request.url.endsWith('/.zmetadata') ? new Response(body, {headers}) : serve(request)
        )
      );
      let started: () => void;
      const downloading = new Promise<void>(resolve => {
        started = resolve;
      });
      let received: () => void;
      const firstChunk = new Promise<void>(resolve => {
        received = resolve;
      });
      const updates: ZarrMetadataProgress[] = [];
      let now = 1000;
      const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
      try {
        const pending = getZarrMetadata(url, {
          onProgress: progress => {
            updates.push(progress);
            if (progress.phase === 'downloading') started();
            if (progress.loadedBytes === 100) received();
          }
        });
        await downloading;
        if (!bodyController) throw new Error('Response body controller was not initialized');
        now += 250;
        bodyController.enqueue(bytes.subarray(0, 100));
        await firstChunk;
        expect(updates[updates.length - 1]).toEqual({
          phase: 'downloading',
          loadedBytes: 100,
          totalBytes: size === 'known' ? bytes.length : undefined
        });

        now += 250;
        bodyController.enqueue(bytes.subarray(100));
        bodyController.close();
        const metadata = await pending;
        expect(metadata.variable).toBe('climate');
        expect(metadata.nonSpatialDims[0].values).toEqual([1, 2]);
        expect(updates[0]).toEqual({phase: 'connecting', loadedBytes: 0});
        expect(updates[updates.length - 1]).toMatchObject({
          phase: 'processing',
          loadedBytes: bytes.length + new Float64Array([1, 2]).byteLength
        });
      } finally {
        clock.mockRestore();
      }
    }
  );

  it('cancels a stalled response body and stops reporting progress after abort', async () => {
    const cancel = jest.fn();
    const body = new ReadableStream<Uint8Array>({cancel});
    fetchMock.mockResolvedValue(new Response(body));
    let started: () => void;
    const downloading = new Promise<void>(resolve => {
      started = resolve;
    });
    const onProgress = jest.fn((progress: ZarrMetadataProgress) => {
      if (progress.phase === 'downloading') started();
    });
    const controller = new AbortController();
    const pending = getZarrMetadata(url, {signal: controller.signal, onProgress});
    const rejected = expect(pending).rejects.toMatchObject({name: 'AbortError'});
    await downloading;
    const count = onProgress.mock.calls.length;
    controller.abort();
    await rejected;
    expect(cancel).toHaveBeenCalled();
    expect(onProgress).toHaveBeenCalledTimes(count);
  });

  it.each(['v2', 'v3'])(
    'loads %s CF variables without redundant format probes or shared coordinate downloads',
    async format => {
      const dimensions = ['month', 'lat', 'lon'];
      const arrays = {
        climate: {shape: [2, 2, 2], dimensions},
        rain: {shape: [2, 2, 2], dimensions},
        lat: {shape: [2], dimensions: ['lat']},
        lon: {shape: [2], dimensions: ['lon']},
        month: {shape: [2], dimensions: ['month']}
      };
      const v2Metadata: Record<string, unknown> = {'.zgroup': {zarr_format: 2}, '.zattrs': {}};
      const v3Metadata: Record<string, unknown> = {};
      for (const [name, entry] of Object.entries(arrays)) {
        v2Metadata[`${name}/.zarray`] = {...array, shape: entry.shape, chunks: entry.shape};
        v2Metadata[`${name}/.zattrs`] = {_ARRAY_DIMENSIONS: entry.dimensions};
        v3Metadata[name] = {
          zarr_format: 3,
          node_type: 'array',
          shape: entry.shape,
          data_type: 'float64',
          dimension_names: entry.dimensions,
          chunk_grid: {name: 'regular', configuration: {chunk_shape: entry.shape}},
          chunk_key_encoding: {name: 'default', configuration: {separator: '/'}},
          codecs: [{name: 'bytes', configuration: {endian: 'little'}}],
          fill_value: 0,
          attributes: {}
        };
      }
      fetchMock.mockImplementation(async (request: Request) => {
        const key = request.url.slice(url.length);
        if (key === '/.zmetadata') {
          return format === 'v2'
            ? Response.json({zarr_consolidated_format: 1, metadata: v2Metadata})
            : new Response(null, {status: 404});
        }
        if (format === 'v3' && key === '/zarr.json') {
          return Response.json({
            zarr_format: 3,
            node_type: 'group',
            attributes: {},
            consolidated_metadata: {kind: 'inline', must_understand: false, metadata: v3Metadata}
          });
        }
        const chunkKey = format === 'v3' ? 'c/0' : '0';
        if (['lat', 'lon', 'month'].some(name => key === `/${name}/${chunkKey}`)) {
          const values = key.startsWith('/lat/') ? [1.5, 0.5] : [0.5, 1.5];
          return new Response(new Float64Array(values).buffer);
        }
        throw new Error(`Unexpected metadata or coordinate request: ${key}`);
      });

      const metadata = await getZarrMetadata(url, {signal: new AbortController().signal});
      expect(metadata.variables.map(variable => variable.path)).toEqual(['climate', 'rain']);
      for (const variable of metadata.variables) {
        expect(variable.geoAttrs?.['spatial:transform']).toEqual([1, 0, 0, 0, -1, 2]);
        expect(variable.spatialMetadata?.bounds).toEqual([0, 0, 2, 2]);
        expect(variable.nonSpatialDims[0].values).toEqual([0.5, 1.5]);
      }
      const requested = fetchMock.mock.calls.map(([request]) => request.url.slice(url.length));
      const chunkKey = format === 'v3' ? 'c/0' : '0';
      expect(requested.sort()).toEqual(
        [
          '/.zmetadata',
          ...(format === 'v3' ? ['/zarr.json'] : []),
          ...['lat', 'lon', 'month'].map(name => `/${name}/${chunkKey}`)
        ].sort()
      );
    }
  );

  it('reports waiting for coordinate headers instead of processing downloaded metadata', async () => {
    const controller = new AbortController();
    let started: () => void;
    const coordinatesRequested = new Promise<void>(resolve => {
      started = resolve;
    });
    fetchMock.mockImplementation((request: Request) => {
      if (request.url.endsWith('/month/0')) {
        started();
        return pendingUntilAbort(controller.signal);
      }
      return Promise.resolve(serve(request));
    });
    const onProgress = jest.fn();
    const pending = getZarrMetadata(url, {signal: controller.signal, onProgress});
    const rejected = expect(pending).rejects.toMatchObject({name: 'AbortError'});
    await coordinatesRequested;
    expect(onProgress.mock.calls[onProgress.mock.calls.length - 1][0]).toMatchObject({
      phase: 'connecting',
      loadedBytes: new TextEncoder().encode(JSON.stringify(consolidated)).length
    });
    controller.abort();
    await rejected;
  });

  it.each([
    ['<i8', -9999, -9999],
    ['<u8', 0, 0],
    ['<u8', '18446744073709551615', Number(18446744073709551615n)],
    ['<i8', null, undefined],
    ['<f8', 'NaN', undefined]
  ])(
    'normalizes %s fill value %s for numeric tile rendering',
    async (dtype, fillValue, expected) => {
      fetchMock.mockImplementation((request: Request) =>
        Promise.resolve(
          request.url.endsWith('/.zmetadata')
            ? new Response(
                JSON.stringify({
                  ...consolidated,
                  metadata: {
                    ...consolidated.metadata,
                    'climate/.zarray': {...array, dtype, fill_value: fillValue}
                  }
                })
              )
            : serve(request)
        )
      );
      const metadata = await getZarrMetadata(url);
      expect(metadata.nodataValue).toBe(expected);
      expect(metadata.variables[0].nodataValue).toBe(expected);
      expect(() => JSON.stringify(metadata)).not.toThrow();
    }
  );

  it('keeps spatial metadata and pyramid zoom settings with each variable', async () => {
    const contents: Record<string, unknown> = {
      ...consolidated.metadata,
      'pyramid/.zgroup': {zarr_format: 2},
      'pyramid/.zattrs': {
        multiscales: [
          {
            datasets: [128, 256, 512].map((_, level) => ({
              path: String(level),
              crs: 'EPSG:3857',
              pixels_per_tile: 128
            }))
          }
        ]
      }
    };
    [128, 256, 512].forEach((size, level) => {
      contents[`pyramid/${level}/.zgroup`] = {zarr_format: 2};
      contents[`pyramid/${level}/rain/.zarray`] = {
        ...array,
        shape: [size, size],
        chunks: [128, 128]
      };
      contents[`pyramid/${level}/rain/.zattrs`] = {
        _ARRAY_DIMENSIONS: ['y', 'x'],
        grid_mapping: 'spatial_ref'
      };
      contents[`pyramid/${level}/spatial_ref/.zarray`] = {
        ...array,
        shape: [],
        chunks: []
      };
      contents[`pyramid/${level}/spatial_ref/.zattrs`] = {
        epsg_code: 3857,
        // Coarser levels can include padded edge cells: use the renderer's
        // coarsest footprint instead of assuming the finest one is identical.
        GeoTransform: (level === 0
          ? [-20037508, 40075016 / size, 0, 20037508, 0, -40075016 / size]
          : [-10000000, 20000000 / size, 0, 10000000, 0, -20000000 / size]
        ).join(' ')
      };
    });
    fetchMock.mockImplementation((request: Request) =>
      Promise.resolve(
        request.url.endsWith('/.zmetadata')
          ? new Response(JSON.stringify({...consolidated, metadata: contents}))
          : serve(request)
      )
    );

    const metadata = await getZarrMetadata(url, {variable: 'climate'});
    expect(metadata.variables.map(variable => variable.path)).toEqual(['climate', 'pyramid/rain']);
    expect(metadata.webMercatorPyramid).toBe(false);
    expect(metadata.crs).toEqual({code: 'EPSG:4326'});
    expect(metadata.axes).toEqual(['lat', 'lon']);
    expect(metadata.levels).toEqual([{path: '.', shape: [2, 2], chunks: [2, 2]}]);
    expect(metadata.bounds).toEqual([0, 0, 2, 2]);
    const requestCount = fetchMock.mock.calls.length;

    // Switching also works after a save/load, without reopening the store.
    const selected = selectZarrVariable(JSON.parse(JSON.stringify(metadata)), 'pyramid/rain');
    expect(selected.webMercatorPyramid).toBe(true);
    expect(selected.crs).toEqual({code: 'EPSG:3857'});
    expect(selected.axes).toEqual(['y', 'x']);
    expect(selected.xAxisIndex).toBe(1);
    expect(selected.yAxisIndex).toBe(0);
    expect(selected.bounds?.[0]).toBeCloseTo(-180);
    expect(selected.bounds?.[1]).toBeCloseTo(-85.051128);
    expect(selected.bounds?.[2]).toBeCloseTo(180);
    expect(selected.bounds?.[3]).toBeCloseTo(85.051128);
    expect(validateBounds(selected.bounds)).toBe(selected.bounds);
    expect(selected.levels).toEqual(
      [512, 256, 128].map((size, i) => ({
        path: `${2 - i}/rain`,
        shape: [size, size],
        chunks: [128, 128]
      }))
    );
    expect(selectZarrVariable(selected, 'climate')).toEqual(metadata);
    expect(fetchMock).toHaveBeenCalledTimes(requestCount);
    expect(metadata.crs).toEqual({code: 'EPSG:4326'});
  });

  it('does not start requests for an already-aborted load', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(getZarrMetadata(url, {signal: controller.signal})).rejects.toBe(
      controller.signal.reason
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not start requests when cancelled while awaiting the runtime', async () => {
    const controller = new AbortController();
    const pending = getZarrMetadata(url, {signal: controller.signal});
    controller.abort();
    await expect(pending).rejects.toBe(controller.signal.reason);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['consolidated metadata', '/.zmetadata'],
    ['coordinate chunks', '/month/0']
  ])('aborts %s requests without returning partial metadata and permits retry', async (_, path) => {
    let started: () => void;
    const requestStarted = new Promise<void>(resolve => {
      started = resolve;
    });
    const controller = new AbortController();
    fetchMock.mockImplementation((request: Request, options?: RequestInit) => {
      if (request.url.endsWith(path)) {
        expect(options?.signal).toBe(controller.signal);
        started();
        return pendingUntilAbort(controller.signal);
      }
      return Promise.resolve(serve(request));
    });
    const pending = getZarrMetadata(url, {signal: controller.signal});
    const rejected = expect(pending).rejects.toMatchObject({name: 'AbortError'});
    await requestStarted;
    const requestCount = fetchMock.mock.calls.length;
    controller.abort();
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(requestCount);

    fetchMock.mockImplementation((request: Request) => Promise.resolve(serve(request)));
    const retry = await getZarrMetadata(url, {signal: new AbortController().signal});
    expect(retry.variable).toBe('climate');
    expect(retry.nonSpatialDims[0].values).toEqual([1, 2]);
  });

  it('does not cancel or poison the shared layer store at the same URL', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation((request: Request, options?: RequestInit) =>
      options?.signal === controller.signal
        ? pendingUntilAbort(controller.signal)
        : Promise.resolve(serve(request))
    );
    const preview = getZarrMetadata(url, {signal: controller.signal});
    const rejected = expect(preview).rejects.toMatchObject({name: 'AbortError'});
    const layerStore = await openZarrStore(url);
    controller.abort();
    await rejected;

    expect(await openZarrStore(url)).toBe(layerStore);
    const chunk = await layerStore.get('/month/0');
    expect(chunk).toEqual(new Uint8Array(new Float64Array([1, 2]).buffer));
    const metadata = await getZarrMetadata(url);
    expect(metadata.nonSpatialDims[0].values).toEqual([1, 2]);
  });

  describe('stores that do not declare GeoZarr metadata', () => {
    type Nodes = Record<string, {shape?: number[]; attrs?: Record<string, unknown>}>;
    const dims = (...names: unknown[]) => ({_ARRAY_DIMENSIONS: names});
    const float64 = (...values: number[]) =>
      new Response(Buffer.from(new Float64Array(values).buffer));

    /** Serve the nodes with or without a listing. Nodes without a shape are groups. */
    function serveNodes(nodes: Nodes, chunks: Record<string, number[]> = {}, listed = true) {
      const files: Record<string, unknown> = {};
      for (const [path, {shape, attrs = {}}] of Object.entries(nodes)) {
        const prefix = path ? `${path}/` : '';
        files[`${prefix}.zattrs`] = attrs;
        if (shape) files[`${prefix}.zarray`] = {...array, shape, chunks: shape};
        else files[`${prefix}.zgroup`] = {zarr_format: 2};
      }
      fetchMock.mockImplementation((request: Request | string) => {
        const path = (typeof request === 'string' ? request : request.url).replace(`${url}/`, '');
        if (path === '.zmetadata' && listed) {
          return Promise.resolve(Response.json({zarr_consolidated_format: 1, metadata: files}));
        }
        if (chunks[path]) return Promise.resolve(float64(...chunks[path]));
        return Promise.resolve(
          !listed && files[path] ? Response.json(files[path]) : new Response(null, {status: 404})
        );
      });
    }

    function expectBounds(bounds: ZarrDatasetMetadata['bounds'], expected: number[]) {
      expect(bounds).toHaveLength(4);
      bounds?.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 9));
    }

    const requestedPaths = () =>
      fetchMock.mock.calls.map(([request]) =>
        (typeof request === 'string' ? request : request.url).replace(`${url}/`, '')
      );

    const grid: Nodes = {
      '': {},
      rain: {shape: [2, 2], attrs: dims('lat', 'lon')},
      lat: {shape: [2], attrs: dims('lat')},
      lon: {shape: [2], attrs: dims('lon')}
    };
    const axes = {'lat/0': [20, 19], 'lon/0': [10, 11]};
    const rain = {shape: [2, 2], attrs: dims('y', 'x')};
    const NO_VARIABLES = /No renderable variables found/;

    it('derives a geographic grid from latitude and longitude arrays', async () => {
      serveNodes(grid, axes);
      const metadata = await getZarrMetadata(url);
      expect(metadata.variables.map(({path}) => path)).toEqual(['rain']);
      expect(metadata.variables[0].geoAttrs).toEqual({
        'spatial:dimensions': ['lat', 'lon'],
        'spatial:transform': [1, 0, 9.5, 0, -1, 20.5],
        'spatial:shape': [2, 2],
        'proj:code': 'EPSG:4326'
      });
      expectBounds(metadata.bounds, [9.5, 18.5, 11.5, 20.5]);
    });

    it.each<[string, Nodes, Record<string, number[]>]>([
      ['no longitude array', {...grid, lon: {}}, axes],
      ['a longitude array of another length', {...grid, lon: {shape: [3]}}, axes],
      [
        'a two-dimensional longitude array',
        {...grid, lon: {shape: [2, 2]}},
        {...axes, 'lon/0.0': [10, 11, 12, 13]}
      ],
      ['a longitude axis without a step', grid, {...axes, 'lon/0': [10, 10]}],
      [
        'an axis of one cell',
        {...grid, rain: {shape: [2, 1], attrs: dims('lat', 'lon')}, lon: {shape: [1]}},
        {...axes, 'lon/0': [10]}
      ],
      [
        'dimensions that are not on a map',
        {
          ...grid,
          rain: {...rain, attrs: dims('row', 'col')},
          crs: {shape: [], attrs: {epsg_code: 4326, GeoTransform: '10 1 0 20 0 -1'}}
        },
        axes
      ],
      ['a single dimension', {'': {}, rain: {shape: [2], attrs: dims('lon')}}, axes],
      ['unnamed dimensions', {...grid, rain: {...rain, attrs: dims('lat', null)}}, axes],
      [
        'projected axes without a coordinate system',
        {'': {}, rain, y: {shape: [2]}, x: {shape: [2]}},
        {'y/0': [2, 1], 'x/0': [1, 2]}
      ]
    ])('offers no variable with %s', async (_reason, nodes, chunks) => {
      serveNodes(nodes, chunks);
      await expect(getZarrMetadata(url)).rejects.toThrow(NO_VARIABLES);
    });

    it('reads the grid and the coordinate system from the named grid mapping', async () => {
      const wkt =
        'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';
      serveNodes({
        '': {},
        rain: {shape: [2, 2], attrs: {...dims('y', 'x'), grid_mapping: 'my_grid'}},
        // The named mapping wins over the conventional names.
        crs: {shape: [], attrs: {epsg_code: 3857, GeoTransform: '0 9 0 0 0 -9'}},
        my_grid: {shape: [], attrs: {crs_wkt: wkt, geotransform: [10, 1, 0, 20, 0, -1]}}
      });
      const metadata = await getZarrMetadata(url);
      expect(metadata.variables[0].geoAttrs).toMatchObject({
        'spatial:transform': [1, 0, 10, 0, -1, 20],
        'proj:wkt2': wkt
      });
      expectBounds(metadata.bounds, [10, 18, 12, 20]);
    });

    it('takes the grid from the coordinate arrays when the grid mapping has none', async () => {
      serveNodes(
        {
          '': {},
          rain,
          y: {shape: [2]},
          x: {shape: [2]},
          // Without a coordinate system or a grid, the next conventional name is read.
          spatial_ref: {shape: [], attrs: {long_name: 'nothing useful'}},
          crs: {shape: [], attrs: {epsg_code: 4326}}
        },
        {'y/0': [2, 1], 'x/0': [1, 2]}
      );
      const metadata = await getZarrMetadata(url);
      expect(metadata.crs).toEqual({code: 'EPSG:4326'});
      expectBounds(metadata.bounds, [0.5, 0.5, 2.5, 2.5]);
    });

    it('uses geographic coordinates when a grid mapping only has a grid', async () => {
      serveNodes({
        '': {},
        rain: {shape: [2, 2], attrs: dims('lat', 'lon')},
        crs: {shape: [], attrs: {GeoTransform: '10 1 0 20 0 -1'}}
      });
      const metadata = await getZarrMetadata(url);
      expect(metadata.crs).toEqual({code: 'EPSG:4326'});
      expectBounds(metadata.bounds, [10, 18, 12, 20]);
    });

    it.each([true, false])(
      'probes for coordinates when the store has no listing (progress reported: %s)',
      async withProgress => {
        const {rain: root, lat, lon} = grid;
        serveNodes({'': root, lat, lon}, axes, false);
        const onProgress = jest.fn();
        const metadata = await getZarrMetadata(url, withProgress ? {onProgress} : {});
        expect(metadata.variables).toMatchObject([{path: '', name: 'data', displayName: 'data'}]);
        expectBounds(metadata.bounds, [9.5, 18.5, 11.5, 20.5]);
        expect(requestedPaths()).toContain('crs/.zattrs');
        expect(onProgress.mock.calls.length > 0).toBe(withProgress);
        // The layer opens the same root array.
        const node = await openZarrNode(url);
        expect(node.path).toBe('/');
        expect(node).toMatchObject({shape: [2, 2]});
      }
    );

    it('asks for a direct link when a store without a listing has nothing to render', async () => {
      serveNodes({}, {}, false);
      const onProgress = jest.fn();
      await expect(getZarrMetadata(url, {onProgress})).rejects.toThrow(/no consolidated metadata/);
      // Missing files do not leave the progress waiting for a response.
      expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({phase: 'processing'}));
    });

    describe('pyramids', () => {
      const pyramid = (...paths: string[]) => ({
        attrs: {multiscales: [{datasets: paths.map(path => ({path}))}]}
      });
      const level = (size: number) => ({
        shape: [size, size],
        attrs: {...dims('lat', 'lon'), grid_mapping: `grid${size}`}
      });
      const levelGrid = (size: number) => ({
        shape: [],
        attrs: {GeoTransform: `0 ${8 / size} 0 8 0 ${-8 / size}`}
      });
      const levels: Nodes = {
        '0': level(4),
        '1': level(2),
        grid4: levelGrid(4),
        grid2: levelGrid(2)
      };

      it('reads levels that are arrays at the root of the store', async () => {
        serveNodes({'': pyramid('0', '1'), ...levels});
        const metadata = await getZarrMetadata(url);
        expect(metadata.variables).toMatchObject([{path: '', nodePath: '', name: 'data'}]);
        expect(metadata.levels.map(({path, shape}) => [path, shape])).toEqual([
          ['0', [4, 4]],
          ['1', [2, 2]]
        ]);
        expectBounds(metadata.bounds, [0, 0, 8, 8]);
        expect(metadata.webMercatorPyramid).toBe(false);
      });

      it('names a pyramid of arrays after its group', async () => {
        const nested = Object.entries(levels).map(([path, node]) => [`maps/rain/${path}`, node]);
        serveNodes({'': {}, 'maps/rain': pyramid('0', '1'), ...Object.fromEntries(nested)});
        const metadata = await getZarrMetadata(url);
        expect(metadata.variables).toMatchObject([
          {path: 'maps/rain', nodePath: 'maps/rain', name: 'rain'}
        ]);
        expect(metadata.levels.map(({path}) => path)).toEqual(['0', '1']);
      });

      it.each<[string, Nodes]>([
        ['is missing', {}],
        ['has no grid', {'2': {shape: [1, 1], attrs: dims('lat', 'lon')}}],
        ['has unnamed dimensions', {'2': {shape: [1, 1]}}]
      ])('keeps the finer levels when a coarser level %s', async (_reason, last) => {
        serveNodes({'': pyramid('0', '1', '2'), ...levels, ...last});
        const metadata = await getZarrMetadata(url);
        expect(metadata.levels.map(({path}) => path)).toEqual(['0', '1']);
      });

      it('offers the arrays one by one when the first level cannot be placed', async () => {
        serveNodes({
          '': pyramid('broken', '0'),
          broken: {shape: [8, 8]},
          '0': levels['0'],
          grid4: levels.grid4
        });
        const metadata = await getZarrMetadata(url);
        expect(metadata.variables.map(({path}) => path)).toEqual(['0']);
      });
    });
  });

  describe('details of a variable', () => {
    /** The declared store with changed arrays or attributes. */
    async function metadataWith(changes: Record<string, Record<string, unknown>>) {
      const nodes: Record<string, unknown> = {...consolidated.metadata};
      for (const [path, change] of Object.entries(changes)) {
        nodes[path] = {...(nodes[path] as Record<string, unknown>), ...change};
      }
      fetchMock.mockImplementation((request: Request) =>
        Promise.resolve(
          request.url.endsWith('/.zmetadata')
            ? Response.json({...consolidated, metadata: nodes})
            : serve(request)
        )
      );
      return getZarrMetadata(url);
    }

    it.each([
      ['actual_range', {actual_range: [1, 5], valid_min: 0, valid_max: 9}, [1, 5]],
      ['valid_range', {valid_range: ['1', '5']}, [1, 5]],
      [
        'limits instead of an empty range',
        {actual_range: [3, 3], valid_min: 0, valid_max: 9},
        [0, 9]
      ],
      ['nothing from one limit', {valid_min: 0}, undefined],
      ['nothing from reversed limits', {vmin: 9, vmax: 0}, undefined]
    ])('reads the data range from %s', async (_source, attrs, expected) => {
      const metadata = await metadataWith({'climate/.zattrs': attrs});
      expect(metadata.dataRange).toEqual(expected);
    });

    it.each([
      ['has another length', {'month/.zarray': {shape: [3], chunks: [3]}}],
      ['cannot be read', {'month/.zarray': {dtype: '|O', filters: [{id: 'unknown'}]}}]
    ])('keeps a dimension without values when its array %s', async (_reason, changes) => {
      const metadata = await metadataWith(changes);
      expect(metadata.nonSpatialDims).toEqual([{name: 'month', size: 2}]);
      expect(metadata.timeDimension).toBeUndefined();
    });

    it('does not read a dimension that is too long for a slider', async () => {
      const size = 20_001;
      const metadata = await metadataWith({
        'climate/.zarray': {shape: [size, 2, 2]},
        'month/.zarray': {shape: [size], chunks: [size]}
      });
      expect(metadata.nonSpatialDims).toEqual([{name: 'month', size}]);
      expect(
        fetchMock.mock.calls.some(([request]) => String(request.url).endsWith('/month/0'))
      ).toBe(false);
    });

    it('does not animate a single time step', async () => {
      const attrs = {units: 'days since 1970-01-01'};
      const animated = await metadataWith({'month/.zattrs': attrs});
      expect(animated.timeDimension?.values).toEqual([DAY, 2 * DAY]);

      clearZarrStoreCache();
      const single = await metadataWith({
        'climate/.zarray': {shape: [1, 2, 2]},
        'month/.zarray': {shape: [1], chunks: [1]},
        'month/.zattrs': attrs
      });
      expect(single.nonSpatialDims).toMatchObject([{name: 'month', values: [DAY]}]);
      expect(single.timeDimension).toBeUndefined();
    });

    it('explains that every dimension of a declared variable needs a name', async () => {
      await expect(
        metadataWith({'climate/.zattrs': {_ARRAY_DIMENSIONS: undefined}})
      ).rejects.toThrow(/"\/climate" does not name every dimension/);
    });

    it('has no zoom bounds when the coordinate system is unreadable', async () => {
      const metadata = await metadataWithGeoAttrs({
        'proj:code': undefined,
        'proj:wkt2': 'unreadable'
      });
      expect(metadata.variable).toBe('climate');
      expect(metadata.bounds).toBeNull();
    });

    it('uses a declared PROJJSON definition without a lookup', async () => {
      const metadata = await metadataWithGeoAttrs({
        'proj:code': undefined,
        'proj:projjson': lookupDefinition
      });
      const bounds = metadata.bounds as number[];
      [0, 0, 2, 2].forEach((value, i) => expect(bounds[i]).toBeCloseTo(value, 5));
      expect(fetchMock.mock.calls.some(([request]) => typeof request === 'string')).toBe(false);
    });
  });
});

describe('Zarr dimension axes', () => {
  it('decodes Zarr iterable string and boolean coordinates without coercing their labels', () => {
    const strings = decodeZarrCoordinate(
      'band',
      2,
      new UnicodeStringArray(4, ['tavg', 'prec']),
      {}
    );
    expect(strings.dimension.values).toEqual(['tavg', 'prec']);
    const booleans = decodeZarrCoordinate('enabled', 2, new BoolArray([true, false]), {});
    expect(
      getZarrAxis(axisVariable([booleans.dimension]), {kind: 'dimension', dimension: 'enabled'})
        .frames
    ).toEqual([
      {value: 0, label: 'true', selection: {enabled: 0}},
      {value: 1, label: 'false', selection: {enabled: 1}}
    ]);
    expect(
      decodeZarrCoordinate('member', 2, [0, 1], {standard_name: 'realization'}).dimension.kind
    ).toBe('category');
  });

  it('decodes large CF offsets while preserving exact raw offsets for saved metadata', () => {
    const offset = 10000000000000000n;
    const {dimension} = decodeZarrCoordinate('time', 1, [offset], {
      units: 'microseconds since 1970-01-01'
    });
    expect(dimension.kind).toBe('time');
    expect(dimension.values).toEqual([10000000000000]);
    expect(dimension.rawValues).toEqual([String(offset)]);
  });
  it('preserves CarbonPlan band labels and maps months to their original slices', () => {
    const band = decodeZarrCoordinate('band', 2, ['tavg', 'prec'], {}).dimension;
    const month = decodeZarrCoordinate(
      'month',
      12,
      Array.from({length: 12}, (_, i) => i + 1),
      {}
    ).dimension;
    const variable = axisVariable([band, month]);
    expect(band.kind).toBe('category');
    expect(formatZarrCoordinate(band, 1)).toBe('prec');
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'month'}).frames[2]).toEqual({
      value: 3,
      label: '3',
      selection: {month: 2}
    });
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'band'}).frames).toEqual([
      {value: 0, label: 'tavg', selection: {band: 0}},
      {value: 1, label: 'prec', selection: {band: 1}}
    ]);
  });

  it('keeps CMIP6 seasons, scenarios and models categorical, and horizons numeric', () => {
    const variable = axisVariable([
      decodeZarrCoordinate('season', 5, ['yearly', 'DJF', 'MAM', 'JJA', 'SON'], {}).dimension,
      decodeZarrCoordinate('ssp', 3, ['ssp126', 'ssp370', 'ssp585'], {}).dimension,
      decodeZarrCoordinate('gcm', 2, ['gfdl-esm4', 'ipsl-cm6a-lr'], {}).dimension,
      decodeZarrCoordinate('horizon', 3, [2030n, 2055n, 2085n], {}).dimension
    ]);
    const seasons = getZarrAxis(variable, {kind: 'dimension', dimension: 'season'});
    expect(seasons.frames.map(f => f.label)).toEqual(['yearly', 'DJF', 'MAM', 'JJA', 'SON']);
    expect(seasons.frames[3].selection).toEqual({season: 3});
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'ssp'}).frames[2].label).toBe(
      'ssp585'
    );
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'gcm'}).frames[1].label).toBe(
      'ipsl-cm6a-lr'
    );
    expect(
      getZarrAxis(variable, {kind: 'dimension', dimension: 'horizon'}).frames.map(f => f.value)
    ).toEqual([2030, 2055, 2085]);
    expect(getZarrForecastAxes(variable)).toEqual([]);
  });

  it.each(['ECMWF IFS Ensemble', 'NOAA HRRR Forecast'])(
    '%s varies forecast lead, not every run/member',
    name => {
      const isEcmwf = name.startsWith('ECMWF');
      const initCount = isEcmwf ? 935 : 12093;
      const leads = isEcmwf
        ? [
            ...Array.from({length: 49}, (_, i) => i * 3),
            ...Array.from({length: 36}, (_, i) => 150 + i * 6)
          ]
        : Array.from({length: 49}, (_, i) => i);
      const reference = decodeZarrCoordinate(
        'init_time',
        initCount,
        Array.from({length: initCount}, (_, i) => i * 86400),
        {
          units: 'seconds since 2024-04-01',
          calendar: 'proleptic_gregorian',
          standard_name: 'forecast_reference_time'
        }
      ).dimension;
      const lead = decodeZarrCoordinate(
        'lead_time',
        leads.length,
        leads.map(h => h * 3600),
        {units: 'seconds', standard_name: 'forecast_period', dtype: 'timedelta64[us]'}
      ).dimension;
      const variable = axisVariable([
        reference,
        lead,
        ...(isEcmwf ? [{name: 'ensemble_member', size: 51}] : [])
      ]);
      const [config] = getZarrForecastAxes(variable);
      expect(config).toEqual({kind: 'forecast', referenceTime: 'init_time', leadTime: 'lead_time'});
      const axis = getZarrAxis(variable, config, {init_time: 1, ensemble_member: 7});
      expect(axis.frames).toHaveLength(isEcmwf ? 85 : 49);
      expect(axis.frames[0].label).toBe('2024-04-02T00:00:00.000Z');
      expect(axis.frames[1].value - axis.frames[0].value).toBe((isEcmwf ? 3 : 1) * HOUR);
      expect(axis.frames[1].selection).toEqual({init_time: 1, lead_time: 1});
      expect(reference.rawValues?.[1]).toBe(86400);
      expect(lead.units).toBe('seconds');
    }
  );

  it('plays year, month and day as independent numeric axes', () => {
    const variable = axisVariable([
      {name: 'year', size: 2, values: [2025, 2024]},
      {name: 'month', size: 2, values: [3, 2]},
      {name: 'day', size: 3, values: [1, 29, 30]}
    ]);
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'year'}).frames).toEqual([
      {value: 2024, label: '2024', selection: {year: 1}},
      {value: 2025, label: '2025', selection: {year: 0}}
    ]);
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'month'}).frames).toEqual([
      {value: 2, label: '2', selection: {month: 1}},
      {value: 3, label: '3', selection: {month: 0}}
    ]);
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'day'}).frames).toEqual([
      {value: 1, label: '1', selection: {day: 0}},
      {value: 29, label: '29', selection: {day: 1}},
      {value: 30, label: '30', selection: {day: 2}}
    ]);
  });

  it('keeps slices distinguishable with duplicate labels and sorts numeric values safely', () => {
    const variable = axisVariable([{name: 'sample', size: 3, values: [30, 10, 20]}]);
    expect(
      getZarrAxis(variable, {kind: 'dimension', dimension: 'sample'}).frames.map(
        f => f.selection.sample
      )
    ).toEqual([1, 2, 0]);
    variable.nonSpatialDims[0].values = ['A', 'A', 'B'];
    expect(
      getZarrAxis(variable, {kind: 'dimension', dimension: 'sample'}).frames.map(f => f.value)
    ).toEqual([0, 1, 2]);
    variable.nonSpatialDims[0].values = [2, 2, 3];
    expect(
      getZarrAxis(variable, {kind: 'dimension', dimension: 'sample'}).frames.map(
        f => f.selection.sample
      )
    ).toEqual([0, 1, 2]);
  });

  it('handles missing coordinates and rejects invalid or oversized axes', () => {
    const variable = axisVariable([
      {name: 'band', size: 2},
      {name: 'empty', size: 0},
      {name: 'sample', size: 100001},
      {name: 'invalid', size: -1}
    ]);
    expect(
      getZarrAxis(variable, {kind: 'dimension', dimension: 'band'}).frames.map(f => f.label)
    ).toEqual(['0', '1']);
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'missing'}).error).toBeTruthy();
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'empty'}).frames).toEqual([]);
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'sample'}).error).toMatch(
      /too many frames/i
    );
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'invalid'}).error).toBeTruthy();
    variable.nonSpatialDims[0].values = [NaN, Infinity];
    expect(getZarrAxis(variable, {kind: 'dimension', dimension: 'band'}).frames).toEqual([]);
    expect(getZarrAxis(variable, {kind: 'off'}).frames).toEqual([]);
  });
});

it('keeps no values for a coordinate that is not text or a number', () => {
  expect(decodeZarrCoordinate('band', 2, ['red', null], {units: '1'})).toEqual({
    dimension: {name: 'band', size: 2, units: '1'},
    isCfTime: false
  });
});

describe('parseCfTimeUnits', () => {
  it('parses the fixed-length units', () => {
    expect(parseCfTimeUnits('seconds since 1970-01-01')).toEqual({stepMs: 1000, originMs: 0});
    expect(parseCfTimeUnits('hours since 1970-01-01')).toEqual({stepMs: HOUR, originMs: 0});
    expect(parseCfTimeUnits('days since 1970-01-01')).toEqual({stepMs: DAY, originMs: 0});
    expect(parseCfTimeUnits('milliseconds since 1970-01-01')).toEqual({stepMs: 1, originMs: 0});
  });

  it('parses non-epoch origins, with and without a time of day', () => {
    expect(parseCfTimeUnits('days since 2020-01-01')).toEqual({
      stepMs: DAY,
      originMs: Date.UTC(2020, 0, 1)
    });
    expect(parseCfTimeUnits('hours since 2020-03-05 06:30:00')).toEqual({
      stepMs: HOUR,
      originMs: Date.UTC(2020, 2, 5, 6, 30, 0)
    });
    expect(parseCfTimeUnits('hours since 2020-03-05T06:30:00Z')).toEqual({
      stepMs: HOUR,
      originMs: Date.UTC(2020, 2, 5, 6, 30, 0)
    });
    // Single-digit month/day, as written by several CF producers.
    expect(parseCfTimeUnits('days since 2020-1-1 0:0:0')).toEqual({
      stepMs: DAY,
      originMs: Date.UTC(2020, 0, 1)
    });
  });

  it('applies the UTC offset of the origin', () => {
    expect(parseCfTimeUnits('hours since 2020-01-01T00:00:00+02:00')).toEqual({
      stepMs: HOUR,
      originMs: Date.UTC(2020, 0, 1) - 2 * HOUR
    });
    expect(parseCfTimeUnits('hours since 2020-01-01 00:00:00 -05')?.originMs).toBe(
      Date.UTC(2020, 0, 1) + 5 * HOUR
    );
    expect(parseCfTimeUnits('hours since 2020-01-01 00:00:00 -0330')?.originMs).toBe(
      Date.UTC(2020, 0, 1) + 3.5 * HOUR
    );
  });

  it('keeps years below 100 instead of mapping them into the 1900s', () => {
    const parsed = parseCfTimeUnits('days since 0001-01-01');
    expect(parsed).not.toBeNull();
    expect(parsed && new Date(parsed.originMs).getUTCFullYear()).toBe(1);
  });

  it('returns null for units that are not fixed length or not parseable', () => {
    expect(parseCfTimeUnits('months since 1970-01-01')).toBeNull();
    expect(parseCfTimeUnits('years since 1970-01-01')).toBeNull();
    expect(parseCfTimeUnits('meters')).toBeNull();
    expect(parseCfTimeUnits('seconds since not-a-date')).toBeNull();
    expect(parseCfTimeUnits(undefined)).toBeNull();
    expect(parseCfTimeUnits('')).toBeNull();
  });
});

describe('decodeCfTime', () => {
  it('decodes numeric offsets to epoch milliseconds', () => {
    expect(decodeCfTime([0, 3600, 7200], 'seconds since 1970-01-01')).toEqual([0, HOUR, 2 * HOUR]);
  });

  it('decodes a typed array of bigints', () => {
    expect(decodeCfTime(new BigInt64Array([0n, 1n, 2n]), 'days since 2020-01-01')).toEqual([
      Date.UTC(2020, 0, 1),
      Date.UTC(2020, 0, 2),
      Date.UTC(2020, 0, 3)
    ]);
  });

  it('returns null for calendars that have no real-world timeline', () => {
    expect(decodeCfTime([0, 1], 'days since 2020-01-01', '360_day')).toBeNull();
    expect(decodeCfTime([0, 1], 'days since 2020-01-01', 'noleap')).toBeNull();
    expect(decodeCfTime([0, 1], 'days since 2020-01-01', 'proleptic_gregorian')).not.toBeNull();
  });

  it('returns null for missing units, empty input, or non-finite values', () => {
    expect(decodeCfTime([0, 1], undefined)).toBeNull();
    expect(decodeCfTime([], 'seconds since 1970-01-01')).toBeNull();
    expect(decodeCfTime(null, 'seconds since 1970-01-01')).toBeNull();
    expect(decodeCfTime([0, Number.NaN], 'seconds since 1970-01-01')).toBeNull();
  });
});

describe('getZarrTimeDomain', () => {
  it('derives a sorted, de-duplicated domain and step list', () => {
    expect(getZarrTimeDomain({name: 'time', size: 4, values: [30, 10, 20, 10]})).toEqual({
      domain: [10, 30],
      timeSteps: [10, 20, 30]
    });
  });

  it('returns null when there is nothing to animate', () => {
    expect(getZarrTimeDomain(undefined)).toBeNull();
    expect(getZarrTimeDomain({name: 'time', size: 1})).toBeNull();
    expect(getZarrTimeDomain({name: 'time', size: 1, values: [5]})).toBeNull();
    expect(getZarrTimeDomain({name: 'time', size: 2, values: [5, 5]})).toBeNull();
  });
});

describe('getZarrDimensionNames', () => {
  it('reads zarr v3 dimension_names', () => {
    expect(getZarrDimensionNames({dimensionNames: ['time', 'y', 'x'], shape: [3, 4, 5]})).toEqual([
      'time',
      'y',
      'x'
    ]);
  });

  it('falls back to the xarray _ARRAY_DIMENSIONS attribute', () => {
    expect(getZarrDimensionNames({attrs: {_ARRAY_DIMENSIONS: ['y', 'x']}, shape: [4, 5]})).toEqual([
      'y',
      'x'
    ]);
  });

  it('returns null when a dimension is unnamed or the rank does not match', () => {
    expect(getZarrDimensionNames({dimensionNames: [null, 'y', 'x'], shape: [3, 4, 5]})).toBeNull();
    expect(getZarrDimensionNames({dimensionNames: ['y', 'x'], shape: [3, 4, 5]})).toBeNull();
    expect(getZarrDimensionNames({shape: [4, 5]})).toBeNull();
    expect(getZarrDimensionNames({attrs: {_ARRAY_DIMENSIONS: ['y', 2]}, shape: [4, 5]})).toBeNull();
  });
});

describe('resolveCoordinatePath', () => {
  // Zarr over HTTP has no directory listing, so a guess at a path that is not
  // in the store costs a 404 round trip. The listing has to be consulted first.
  const index = new Map<string, 'array' | 'group'>([
    ['', 'group'],
    ['FUTUR', 'group'],
    ['FUTUR/qtot', 'array'],
    ['FUTUR/lat', 'array'],
    ['time', 'array']
  ]);

  it('prefers a coordinate stored beside the variable', () => {
    expect(resolveCoordinatePath(index, 'FUTUR/qtot', 'lat')).toBe('/FUTUR/lat');
  });

  it('falls back to a coordinate hoisted to the store root', () => {
    expect(resolveCoordinatePath(index, 'FUTUR/qtot', 'time')).toBe('/time');
  });

  it('returns null when the listing has no such coordinate', () => {
    expect(resolveCoordinatePath(index, 'FUTUR/qtot', 'lead_time')).toBeNull();
  });

  it('does not mistake a group for a coordinate array', () => {
    expect(resolveCoordinatePath(index, 'FUTUR/qtot', 'FUTUR')).toBeNull();
  });

  it('returns null without a listing so the caller probes instead', () => {
    expect(resolveCoordinatePath(null, 'FUTUR/qtot', 'lat')).toBeNull();
  });
});

describe('parseGdalGeoTransform', () => {
  // GDAL writes [c, a, b, f, d, e]; the affine convention is [a, b, c, d, e, f].
  it('reorders a GDAL GeoTransform string into affine order', () => {
    expect(parseGdalGeoTransform('-180 0.5 0 90 0 -0.5')).toEqual([0.5, 0, -180, 0, -0.5, 90]);
  });

  it('accepts an array as well as a string', () => {
    expect(parseGdalGeoTransform([-180, 0.5, 0, 90, 0, -0.5])).toEqual([0.5, 0, -180, 0, -0.5, 90]);
  });

  it('tolerates irregular whitespace', () => {
    expect(parseGdalGeoTransform('  -180   0.5 0\n90 0 -0.5 ')).toEqual([
      0.5, 0, -180, 0, -0.5, 90
    ]);
  });

  it('rejects anything that is not six finite numbers', () => {
    expect(parseGdalGeoTransform('-180 0.5 0 90 0')).toBeNull();
    expect(parseGdalGeoTransform('-180 0.5 0 90 0 -0.5 1')).toBeNull();
    expect(parseGdalGeoTransform('-180 nope 0 90 0 -0.5')).toBeNull();
    expect(parseGdalGeoTransform(undefined)).toBeNull();
    expect(parseGdalGeoTransform({})).toBeNull();
  });
});

describe('affineFromCellCenters', () => {
  it('steps the origin back by half a cell', () => {
    // Global 0.5 degree grid, north-up: centers start at -179.75 / 89.75.
    expect(affineFromCellCenters({first: -179.75, step: 0.5}, {first: 89.75, step: -0.5})).toEqual([
      0.5, 0, -180, 0, -0.5, 90
    ]);
  });

  it('handles a south-up grid', () => {
    expect(affineFromCellCenters({first: 0.5, step: 1}, {first: 0.5, step: 1})).toEqual([
      1, 0, 0, 0, 1, 0
    ]);
  });
});

describe('axisSpacingFromValues', () => {
  it('derives the step from an evenly spaced axis', () => {
    expect(axisSpacingFromValues([10, 20, 30, 40])).toEqual({first: 10, step: 10});
    expect(axisSpacingFromValues([50, 40, 30])).toEqual({first: 50, step: -10});
  });

  it.each([
    {first: -179.95, step: 0.1, count: 3600},
    {first: 89.95, step: -0.1, count: 1800}
  ])('accepts a float32-rounded geographic axis with step $step', ({first, step, count}) => {
    const coordinates = new Float32Array(Array.from({length: count}, (_, i) => first + step * i));
    const spacing = axisSpacingFromValues(coordinates);
    expect(spacing).not.toBeNull();
    if (!spacing) throw new Error('Expected uniform float32 coordinates to be accepted');
    expect(spacing.first).toBe(coordinates[0]);
    expect(spacing.step).toBeCloseTo(step, 7);
    const maxError = Math.max(
      ...Array.from(coordinates, (value, i) => Math.abs(value - (spacing.first + spacing.step * i)))
    );
    expect(maxError).toBeLessThan(0.00002);
  });

  it('rejects nonuniform spacing beyond floating-point rounding', () => {
    expect(axisSpacingFromValues([0, 1, 2.1, 2.9, 4.05])).toBeNull();
    expect(axisSpacingFromValues([0, 1, 2.49, 3.49])).toBeNull();
    expect(axisSpacingFromValues(new Float32Array([0, 0.9, 2, 3]))).toBeNull();
  });

  it('rejects an axis that drifts in the middle but lands on the expected end', () => {
    // A check that only compared the last value would accept this and derive an
    // affine that places the interior cells wrong.
    expect(axisSpacingFromValues([0, 1, 3, 3])).toBeNull();
    expect(axisSpacingFromValues([0, 10, 90, 30, 40])).toBeNull();
  });

  it('rejects an axis it cannot describe with one step', () => {
    expect(axisSpacingFromValues([5])).toBeNull();
    expect(axisSpacingFromValues([5, 5, 5])).toBeNull();
    expect(axisSpacingFromValues([0, 1, NaN, 3])).toBeNull();
    expect(
      axisSpacingFromValues(new Float32Array([100_000_000, 100_000_000, 100_000_008]))
    ).toBeNull();
  });
});

describe('parseOmeMultiscaleLevels', () => {
  it('reads the level paths ndpyramid writes', () => {
    expect(
      parseOmeMultiscaleLevels({
        multiscales: [{datasets: [{path: '0'}, {path: '1'}, {path: '2'}], type: 'reduce'}]
      })
    ).toEqual(['0', '1', '2']);
  });

  it('accepts a bare descriptor as well as a list', () => {
    expect(parseOmeMultiscaleLevels({multiscales: {datasets: [{path: '0'}]}})).toEqual(['0']);
  });

  it('ignores the zarr-conventions layout form', () => {
    expect(
      parseOmeMultiscaleLevels({multiscales: {layout: [{asset: '0'}, {asset: '1'}]}})
    ).toBeNull();
  });

  it('rejects a descriptor without usable paths', () => {
    expect(parseOmeMultiscaleLevels({})).toBeNull();
    expect(parseOmeMultiscaleLevels({multiscales: [{datasets: []}]})).toBeNull();
    expect(parseOmeMultiscaleLevels({multiscales: [{datasets: [{path: 2}]}]})).toBeNull();
    expect(parseOmeMultiscaleLevels({multiscales: [{datasets: [{path: '/'}]}]})).toBeNull();
  });
});

describe('childPrefix', () => {
  it('matches only the children of a matched node', () => {
    expect('FUTUR/qtot'.startsWith(childPrefix('FUTUR'))).toBe(true);
    expect('FUTURE/qtot'.startsWith(childPrefix('FUTUR'))).toBe(false);
  });

  it('matches everything when the root itself matched', () => {
    // A pyramid at the root owns every remaining path, so its levels must not
    // be offered as variables of their own.
    expect('0/temperature'.startsWith(childPrefix(''))).toBe(true);
    expect('lat'.startsWith(childPrefix('/'))).toBe(true);
  });
});

describe('isWebMercatorPyramid', () => {
  it('recognises a pyramid reprojected to web mercator', () => {
    // What CarbonPlan publishes, from `ndpyramid`'s `pyramid_reproject`.
    const attrs = {
      multiscales: [
        {
          datasets: [
            {path: '0', crs: 'EPSG:3857', pixels_per_tile: 128},
            {path: '1', crs: 'EPSG:3857', pixels_per_tile: 128}
          ],
          type: 'reduce'
        }
      ]
    };

    expect(isWebMercatorPyramid(attrs)).toBe(true);
  });

  it('rejects a pyramid that only coarsens the source grid', () => {
    const attrs = {
      multiscales: [{datasets: [{path: '0'}, {path: '1'}], type: 'reduce'}]
    };

    expect(isWebMercatorPyramid(attrs)).toBe(false);
  });

  it('rejects a single level and the zarr-conventions layout form', () => {
    expect(
      isWebMercatorPyramid({
        multiscales: [{datasets: [{path: '0', crs: 'EPSG:3857', pixels_per_tile: 128}]}]
      })
    ).toBe(false);
    expect(isWebMercatorPyramid({multiscales: {layout: [{asset: '0'}]}})).toBe(false);
    expect(isWebMercatorPyramid({})).toBe(false);
  });
});

describe('orderLevelsFinestFirst', () => {
  const assets = (levels: {asset: string}[]) => levels.map(level => level.asset);

  it('reverses a web-mercator pyramid, which numbers its levels by zoom', () => {
    // What CarbonPlan publishes: `0` is one 128px tile for the whole world.
    const declared = [
      {asset: '0/climate', shape: [128, 128]},
      {asset: '1/climate', shape: [256, 256]},
      {asset: '2/climate', shape: [512, 512]}
    ];

    expect(assets(orderLevelsFinestFirst(declared))).toEqual([
      '2/climate',
      '1/climate',
      '0/climate'
    ]);
  });

  it('leaves a pyramid that already declares the finest level first', () => {
    const declared = [
      {asset: '0', shape: [512, 1024]},
      {asset: '1', shape: [256, 512]},
      {asset: '2', shape: [128, 256]}
    ];

    expect(assets(orderLevelsFinestFirst(declared))).toEqual(['0', '1', '2']);
  });

  it('does not mutate the levels it was given', () => {
    const declared = [
      {asset: 'a', shape: [1, 1]},
      {asset: 'b', shape: [4, 4]}
    ];
    orderLevelsFinestFirst(declared);

    expect(assets(declared)).toEqual(['a', 'b']);
  });
});

describe('multiscaleVariableNames', () => {
  it('returns one unnamed variable when the level is the array', () => {
    const index = new Map<string, 'array' | 'group'>([['pyramid/0', 'array']]);
    expect(multiscaleVariableNames(index, 'pyramid/0')).toEqual(['']);
  });

  it('lists the arrays an ndpyramid level group holds', () => {
    const index = new Map<string, 'array' | 'group'>([
      ['pyramid/0', 'group'],
      ['pyramid/0/qtot', 'array'],
      ['pyramid/0/evap_total', 'array'],
      ['pyramid/0/x', 'array'],
      ['pyramid/0/nested', 'group'],
      ['pyramid/0/nested/deep', 'array'],
      ['pyramid/1/qtot', 'array']
    ]);
    expect(multiscaleVariableNames(index, 'pyramid/0').sort()).toEqual(['evap_total', 'qtot', 'x']);
  });

  it('returns nothing without a listing', () => {
    expect(multiscaleVariableNames(null, 'pyramid/0')).toEqual([]);
  });
});

describe('buildMultiscaleAttrs', () => {
  const base = {
    'spatial:dimensions': ['y', 'x'],
    'spatial:transform': [1, 0, -180, 0, -1, 90],
    'spatial:shape': [180, 360],
    'proj:code': 'EPSG:4326'
  };

  it('produces a layout the GeoZarr parser reads back, finest first', () => {
    const attrs = buildMultiscaleAttrs(base, [
      {asset: '0/qtot', transform: [1, 0, -180, 0, -1, 90], shape: [180, 360]},
      {asset: '1/qtot', transform: [2, 0, -180, 0, -2, 90], shape: [90, 180]}
    ]);

    const {levels, crs, axes} = parseGeoZarrMetadata(attrs);
    expect(levels.map(level => level.path)).toEqual(['0/qtot', '1/qtot']);
    expect([levels[0].arrayHeight, levels[0].arrayWidth]).toEqual([180, 360]);
    expect([levels[1].arrayHeight, levels[1].arrayWidth]).toEqual([90, 180]);
    expect(crs.code).toBe('EPSG:4326');
    expect(axes).toEqual(['y', 'x']);
  });

  it('keeps the finest grid at the top level as a fallback', () => {
    const attrs = buildMultiscaleAttrs(base, [
      {asset: '0', transform: [1, 0, -180, 0, -1, 90], shape: [180, 360]}
    ]);
    expect(attrs['spatial:transform']).toEqual(base['spatial:transform']);
    expect(attrs['spatial:shape']).toEqual(base['spatial:shape']);
  });
});

describe('assignVariableDisplayNames', () => {
  const variable = (path: string) => ({
    path,
    name: path.split('/').filter(Boolean).pop() as string,
    displayName: path.split('/').filter(Boolean).pop() as string
  });

  it('leaves unique names untouched', () => {
    const result = assignVariableDisplayNames([
      variable('FUTUR/qtot'),
      variable('HISTO/evap_total')
    ]);
    expect(result.map(v => v.displayName)).toEqual(['qtot', 'evap_total']);
  });

  it('qualifies names repeated across sibling groups', () => {
    const result = assignVariableDisplayNames([
      variable('FUTUR/evap_total'),
      variable('HISTO/evap_total'),
      variable('RCP/evap_total')
    ]);
    expect(result.map(v => v.displayName)).toEqual([
      'FUTUR/evap_total',
      'HISTO/evap_total',
      'RCP/evap_total'
    ]);
  });

  it('adds only as many path segments as it takes to disambiguate', () => {
    const result = assignVariableDisplayNames([
      variable('cciwr/FUTUR/data/evap_total'),
      variable('cciwr/HISTO/data/evap_total')
    ]);
    expect(result.map(v => v.displayName)).toEqual([
      'FUTUR/data/evap_total',
      'HISTO/data/evap_total'
    ]);
  });

  it('keeps the array name when the path has nothing left to add', () => {
    const result = assignVariableDisplayNames([
      variable('evap_total'),
      {...variable('evap_total')}
    ]);
    expect(result.map(v => v.displayName)).toEqual(['evap_total', 'evap_total']);
  });
});

describe('variable selection', () => {
  const temperature: ZarrVariableInfo = {
    path: 'temperature',
    name: 'temperature',
    displayName: 'temperature',
    shape: [12, 180, 360],
    chunks: [1, 90, 90],
    dtype: 'float32',
    nonSpatialDims: [{name: 'time', size: 12, values: [0, DAY]}],
    timeDimension: {name: 'time', size: 12, values: [0, DAY]},
    dataRange: [-40, 40]
  };
  const elevation: ZarrVariableInfo = {
    path: 'elevation',
    name: 'elevation',
    displayName: 'elevation',
    shape: [180, 360],
    chunks: [90, 90],
    dtype: 'int16',
    nonSpatialDims: [],
    dataRange: [0, 8000]
  };
  const metadata: ZarrDatasetMetadata = {
    url: 'https://example.com/store.zarr',
    variable: 'temperature',
    axes: ['time', 'y', 'x'],
    xAxisIndex: 2,
    yAxisIndex: 1,
    levels: [{path: '0', shape: [180, 360], chunks: [90, 90]}],
    variables: [temperature, elevation],
    nonSpatialDims: temperature.nonSpatialDims,
    timeDimension: temperature.timeDimension,
    dataRange: temperature.dataRange
  };

  it('resolves a variable by path and falls back to the first one', () => {
    expect(getZarrVariable(metadata, 'elevation')).toBe(elevation);
    expect(getZarrVariable(metadata)).toBe(temperature);
    expect(getZarrVariable(metadata, 'missing')).toBe(temperature);
    expect(getZarrVariable({variables: []})).toBeUndefined();
    expect(getZarrVariable(undefined)).toBeUndefined();
  });

  it('switches the active variable without refetching', () => {
    const next = selectZarrVariable(metadata, 'elevation');
    expect(next.variable).toBe('elevation');
    expect(next.nonSpatialDims).toEqual([]);
    expect(next.timeDimension).toBeUndefined();
    expect(next.dataRange).toEqual([0, 8000]);
    // The source metadata is untouched.
    expect(metadata.variable).toBe('temperature');
  });

  it('is a no-op when no variables are available', () => {
    expect(selectZarrVariable({...metadata, variables: []}, 'elevation').variable).toBe(
      'temperature'
    );
  });

  it('falls back to the first available variable when a requested path is missing', () => {
    const active = selectZarrVariable(metadata, 'elevation');
    const next = selectZarrVariable(active, 'missing');
    expect(next.variable).toBe('temperature');
    expect(next.nonSpatialDims).toEqual(temperature.nonSpatialDims);
    expect(next.timeDimension).toEqual(temperature.timeDimension);
    expect(next.dataRange).toEqual(temperature.dataRange);
    expect(active.variable).toBe('elevation');
  });

  it('does not reuse another variable grid when spatial metadata is missing', () => {
    const next = selectZarrVariable(
      {...metadata, crs: {code: 'EPSG:4326'}, bounds: [0, 0, 2, 2], webMercatorPyramid: true},
      'elevation'
    );
    expect(next.crs).toBeUndefined();
    expect(next.axes).toEqual([]);
    expect(next.levels).toEqual([]);
    expect(next.webMercatorPyramid).toBe(false);
    expect(next.bounds).toBeNull();
  });
});
