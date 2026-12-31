// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, waitFor} from '@testing-library/react';
import {DatasetType, PMTilesType, RasterTileType, RemoteTileFormat} from '@kepler.gl/constants';
import {
  getApplicationConfig,
  getBitmapBoundsFromMapState,
  initApplicationConfig
} from '@kepler.gl/utils';
import {getWMSCapabilities, wmsCapabilitiesToDatasetMetadata} from '@kepler.gl/table';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import useDetectCOGUrl from '../../hooks/use-detect-cog-url';
import useFetchMetadata from '../../hooks/use-fetch-raster-tile-metadata';
import useFetchVectorMetadata from '../../hooks/use-fetch-vector-tile-metadata';
import LoadTilesetTabFactory from './load-tileset';
import TilesetTile3DForm from './tileset-tile3d-form';
import TilesetBitmapForm from './tileset-bitmap-form';
import TilesetRasterForm from './tileset-raster-form';
import TilesetWMSForm from './tileset-wms-form';
import TilesetArcGISForm from './tileset-arcgis-form';
import TilesetVectorForm from './tileset-vector-form';

jest.mock('../../hooks/use-detect-cog-url');
jest.mock('../../hooks/use-fetch-raster-tile-metadata');
jest.mock('../../hooks/use-fetch-vector-tile-metadata');
jest.mock('@kepler.gl/table', () => ({
  ...jest.requireActual('@kepler.gl/table'),
  getWMSCapabilities: jest.fn(),
  wmsCapabilitiesToDatasetMetadata: jest.fn()
}));

const lastResponse = (callback: jest.Mock) =>
  callback.mock.calls[callback.mock.calls.length - 1][0];
const change = (input: HTMLElement, value: string) => fireEvent.change(input, {target: {value}});
const response = (data: unknown, status = 200, contentType = 'application/json') =>
  ({
    ok: status === 200,
    status,
    headers: {get: () => contentType},
    json: async () => data
  } as unknown as Response);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return {promise, resolve};
}

let previousConfig: ReturnType<typeof getApplicationConfig>;
const originalFetch = global.fetch;
beforeEach(() => {
  previousConfig = {...getApplicationConfig()};
  initApplicationConfig({
    showInlineTilesetExamples: false,
    rasterServerShowServerInput: true,
    rasterServerUrls: []
  });
  global.fetch = jest.fn();
  jest.mocked(useDetectCOGUrl).mockReturnValue({isCOG: false, probing: false});
  jest.mocked(useFetchMetadata).mockReturnValue({data: null, loading: false, error: null});
});
afterEach(() => {
  initApplicationConfig(previousConfig);
  global.fetch = originalFetch;
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe('3D tileset import', () => {
  it.each(['mouseEnter', 'focus'] as const)(
    'shows Google API key help on %s after selecting the Google example',
    async trigger => {
      initApplicationConfig({showInlineTilesetExamples: true});
      jest.mocked(fetch).mockResolvedValue(response({root: {}}));
      const setResponse = jest.fn();
      const {getByText, getByRole, queryByRole, findByRole} = renderWithTheme(
        <TilesetTile3DForm setResponse={setResponse} />
      );
      const helpLink = {name: 'Open Google Maps API key setup guide'};
      expect(queryByRole('link', helpLink)).not.toBeInTheDocument();

      fireEvent.click(getByText('Google 3D Tiles'));
      await waitFor(() => expect(lastResponse(setResponse).loading).toBe(false));
      const help = getByRole('link', helpLink);
      expect(help).toHaveAttribute(
        'href',
        'https://developers.google.com/maps/documentation/tile/get-api-key'
      );
      expect(queryByRole('tooltip')).not.toBeInTheDocument();
      fireEvent[trigger](help);
      const tooltip = await findByRole('tooltip');
      expect(tooltip).toHaveTextContent(/enable billing/i);
      expect(tooltip).toHaveTextContent(/enable the Map Tiles API/i);
      expect(tooltip).toHaveTextContent(/Keys & Credentials/);

      fireEvent.click(getByText('Cesium Ion'));
      await waitFor(() => expect(lastResponse(setResponse).loading).toBe(false));
      expect(queryByRole('link', helpLink)).not.toBeInTheDocument();
      expect(queryByRole('tooltip')).not.toBeInTheDocument();
    }
  );

  it('shows Google API key help for an entered URL and removes it when cleared', async () => {
    jest.mocked(fetch).mockResolvedValue(response({root: {}}));
    const setResponse = jest.fn();
    const {getByLabelText, getByRole, queryByRole} = renderWithTheme(
      <TilesetTile3DForm setResponse={setResponse} />
    );
    const helpLink = {name: 'Open Google Maps API key setup guide'};
    change(getByLabelText('Tileset URL'), 'https://tile.googleapis.com/v1/3dtiles/root.json');
    await waitFor(() => expect(lastResponse(setResponse).loading).toBe(false));
    expect(getByRole('link', helpLink)).toBeInTheDocument();
    change(getByLabelText('Tileset URL'), '');
    expect(queryByRole('link', helpLink)).not.toBeInTheDocument();
  });

  it('waits for metadata and preserves an explicit dataset name', async () => {
    const pending = deferred<Response>();
    jest.mocked(fetch).mockReturnValue(pending.promise);
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    expect(lastResponse(setResponse).dataset).toBeNull();
    change(getByLabelText('Tileset URL'), 'not a URL');
    expect(fetch).not.toHaveBeenCalled();
    change(getByLabelText('Name'), 'Buildings');
    change(getByLabelText('Tileset URL'), 'https://example.com/tileset.json');
    expect(lastResponse(setResponse).loading).toBe(true);
    const metadata = {asset: {version: '1.1'}, root: {}};
    await act(async () => pending.resolve(response(metadata)));
    expect(lastResponse(setResponse)).toMatchObject({
      loading: false,
      error: null,
      metadata,
      dataset: {
        name: 'Buildings',
        type: DatasetType.TILE_3D,
        metadata: {tile3dUrl: 'https://example.com/tileset.json'}
      }
    });
  });

  it('uses the Google API-key header without altering the dataset URL', async () => {
    jest.mocked(fetch).mockResolvedValue(response({root: {}}));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Access Token (if needed)'), 'test-key');
    const url = 'https://tile.googleapis.com/v1/3dtiles/root.json';
    change(getByLabelText('Tileset URL'), url);
    await waitFor(() => expect(lastResponse(setResponse).loading).toBe(false));
    expect(fetch).toHaveBeenCalledWith(url, {headers: {'X-GOOG-API-KEY': 'test-key'}});
    expect(lastResponse(setResponse).dataset.metadata).toMatchObject({
      tile3dUrl: url,
      tile3dProvider: 'google',
      tile3dAccessToken: 'test-key'
    });
  });

  it('resolves Cesium assets and uses the endpoint token only for metadata transport', async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(
        response({url: 'https://example.com/resolved.json', accessToken: 'endpoint-token'})
      )
      .mockResolvedValueOnce(response({root: {}}));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Access Token (if needed)'), 'user-token');
    change(getByLabelText('Tileset URL'), 'https://assets.ion.cesium.com/57588/tileset.json');
    await waitFor(() => expect(lastResponse(setResponse).loading).toBe(false));
    expect(fetch).toHaveBeenNthCalledWith(1, 'https://api.cesium.com/v1/assets/57588/endpoint', {
      headers: {Authorization: 'Bearer user-token'}
    });
    expect(fetch).toHaveBeenNthCalledWith(2, 'https://example.com/resolved.json', {
      headers: {Authorization: 'Bearer endpoint-token'}
    });
    expect(lastResponse(setResponse).dataset.metadata.tile3dAccessToken).toBe('user-token');
  });

  it.each([401, 404, 500])('rejects HTTP %s metadata and recovers on a new URL', async status => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(response(null, status))
      .mockResolvedValueOnce(response({root: {}}));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Tileset URL'), 'https://example.com/bad.json');
    await waitFor(() => expect(lastResponse(setResponse).error).toBeInstanceOf(Error));
    expect(lastResponse(setResponse)).toMatchObject({
      dataset: null,
      metadata: null,
      loading: false
    });
    change(getByLabelText('Tileset URL'), 'https://example.com/good.json');
    await waitFor(() =>
      expect(lastResponse(setResponse)).toMatchObject({
        error: null,
        loading: false,
        metadata: {root: {}}
      })
    );
  });

  it('ignores an older successful request after a newer URL resolves', async () => {
    const first = deferred<Response>();
    const second = deferred<Response>();
    jest.mocked(fetch).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Tileset URL'), 'https://example.com/first.json');
    change(getByLabelText('Tileset URL'), 'https://example.com/second.json');
    await act(async () => second.resolve(response({id: 'second'})));
    await act(async () => first.resolve(response({id: 'first'})));
    expect(lastResponse(setResponse).metadata).toEqual({id: 'second'});
  });
});

describe('bitmap import', () => {
  it('requires complete numeric bounds, retains zero, and clears the selected image', () => {
    const setResponse = jest.fn();
    const {getByLabelText, getByRole} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} />
    );
    change(getByLabelText('Image source'), 'https://example.com/image.png');
    change(getByLabelText('West (min lng)'), '');
    expect(lastResponse(setResponse).dataset).toBeNull();
    change(getByLabelText('West (min lng)'), 'invalid');
    expect(lastResponse(setResponse).dataset).toBeNull();
    change(getByLabelText('West (min lng)'), '0');
    expect(lastResponse(setResponse).dataset.metadata.bounds[0]).toBe(0);
    fireEvent.click(getByRole('button', {name: 'Clear image'}));
    expect(lastResponse(setResponse)).toMatchObject({dataset: null, metadata: null, error: null});
  });

  it('loads a local image, derives its name, and can return to a URL source', async () => {
    const setResponse = jest.fn();
    const {container, getByLabelText, getByRole} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} />
    );
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: {files: [new File(['pixels'], 'map.overlay.png', {type: 'image/png'})]}
    });
    await waitFor(() => expect(lastResponse(setResponse).dataset?.metadata.isDataUri).toBe(true));
    expect(lastResponse(setResponse).dataset.name).toBe('map.overlay');
    expect(lastResponse(setResponse).dataset.metadata.imageUrl).toMatch(/^data:image\/png;base64,/);
    expect(getByLabelText('Image source')).toBeDisabled();
    fireEvent.click(getByRole('button', {name: 'Clear image'}));
    change(getByLabelText('Image source'), 'https://example.com/new.png');
    expect(lastResponse(setResponse).dataset.metadata).toMatchObject({
      imageUrl: 'https://example.com/new.png',
      isDataUri: false
    });
    expect(lastResponse(setResponse).dataset.name).toBe('map.overlay');
  });

  it.each(['unsupported', 'oversized'])('blocks %s files and recovers with a URL', kind => {
    const file = new File(['data'], 'image.png', {
      type: kind === 'unsupported' ? 'text/plain' : 'image/png'
    });
    if (kind === 'oversized') Object.defineProperty(file, 'size', {value: 10 * 1024 * 1024 + 1});
    const setResponse = jest.fn();
    const {container, getByLabelText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} />
    );
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: {files: [file]}
    });
    expect(lastResponse(setResponse).error).toBeInstanceOf(Error);
    expect(lastResponse(setResponse).dataset).toBeNull();
    change(getByLabelText('Image source'), 'https://example.com/new.png');
    expect(lastResponse(setResponse).error).toBeNull();
    expect(lastResponse(setResponse).dataset).not.toBeNull();
  });
});

describe('bitmap bounds from the map view', () => {
  const mapState = {latitude: 51, longitude: 10, zoom: 5, width: 1000, height: 600} as any;
  const boundsInputs = ['West (min lng)', 'South (min lat)', 'East (max lng)', 'North (max lat)'];
  const OriginalImage = window.Image;
  let imageSize = {width: 0, height: 0};
  let autoLoad = true;
  let images: Array<{onload: (() => void) | null; onerror: (() => void) | null}> = [];

  beforeEach(() => {
    autoLoad = true;
    images = [];
    window.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = imageSize.width;
      naturalHeight = imageSize.height;
      constructor() {
        images.push(this);
      }
      set src(_value: string) {
        if (autoLoad) setTimeout(() => this.onload?.());
      }
    } as unknown as typeof Image;
  });
  afterEach(() => {
    window.Image = OriginalImage;
  });

  it('prefills the visible area and falls back to San Francisco without a valid view', () => {
    const {getByLabelText, unmount} = renderWithTheme(
      <TilesetBitmapForm setResponse={jest.fn()} mapState={mapState} />
    );
    expect(
      boundsInputs.map(label => Number((getByLabelText(label) as HTMLInputElement).value))
    ).toEqual(getBitmapBoundsFromMapState(mapState));
    unmount();

    const fallback = renderWithTheme(
      <TilesetBitmapForm setResponse={jest.fn()} mapState={{...mapState, width: 0}} />
    );
    expect(
      boundsInputs.map(label => (fallback.getByLabelText(label) as HTMLInputElement).value)
    ).toEqual(['-122.52', '37.7', '-122.35', '37.82']);
  });

  it('fits each loaded image to the view and keeps bounds the user typed', async () => {
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} mapState={mapState} />
    );
    const boundsFor = (width: number, height: number) =>
      getBitmapBoundsFromMapState(mapState, {width, height});

    imageSize = {width: 200, height: 100};
    change(getByLabelText('Image source'), 'https://example.com/wide.png');
    await waitFor(() =>
      expect(lastResponse(setResponse).dataset?.metadata.bounds).toEqual(boundsFor(200, 100))
    );

    imageSize = {width: 100, height: 400};
    change(getByLabelText('Image source'), 'https://example.com/tall.png');
    await waitFor(() =>
      expect(lastResponse(setResponse).dataset?.metadata.bounds).toEqual(boundsFor(100, 400))
    );

    change(getByLabelText('West (min lng)'), '5');
    const typed = [5, ...(boundsFor(100, 400) as number[]).slice(1)];
    imageSize = {width: 300, height: 100};
    change(getByLabelText('Image source'), 'https://example.com/other.png');
    await act(() => new Promise(resolve => setTimeout(resolve, 0)));
    expect(lastResponse(setResponse).dataset?.metadata.bounds).toEqual(typed);
  });

  it.each(['load', 'error'])('holds the dataset until a slow image finishes (%s)', outcome => {
    autoLoad = false;
    imageSize = {width: 400, height: 100};
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} mapState={mapState} />
    );

    change(getByLabelText('Image source'), 'https://example.com/slow.png');
    expect(lastResponse(setResponse)).toMatchObject({dataset: null, loading: true});

    act(() => (outcome === 'load' ? images[0].onload?.() : images[0].onerror?.()));
    expect(lastResponse(setResponse)).toMatchObject({loading: false, error: null});
    expect(lastResponse(setResponse).dataset.metadata.bounds).toEqual(
      outcome === 'load'
        ? getBitmapBoundsFromMapState(mapState, imageSize)
        : getBitmapBoundsFromMapState(mapState)
    );
  });

  it('lets typed bounds be added while the image is still loading', () => {
    autoLoad = false;
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} mapState={mapState} />
    );

    change(getByLabelText('Image source'), 'https://example.com/slow.png');
    change(getByLabelText('West (min lng)'), '5');

    expect(lastResponse(setResponse)).toMatchObject({loading: false});
    expect(lastResponse(setResponse).dataset.metadata.bounds[0]).toBe(5);
  });

  it('keeps a very thin fitted image from collapsing to zero height', async () => {
    const closeUp = {latitude: 80, longitude: 10, zoom: 22, width: 1000, height: 600} as any;
    imageSize = {width: 5000, height: 100};
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} mapState={closeUp} />
    );

    change(getByLabelText('Image source'), 'https://example.com/strip.png');
    await waitFor(() =>
      expect(lastResponse(setResponse).dataset?.metadata.bounds).toEqual(
        getBitmapBoundsFromMapState(closeUp, imageSize)
      )
    );
    const [, south, , north] = lastResponse(setResponse).dataset.metadata.bounds;
    expect(north).toBeGreaterThan(south);
  });
});

describe('raster import', () => {
  it('reads a COG without a tile server only when asked to', () => {
    jest.mocked(useDetectCOGUrl).mockReturnValue({isCOG: true, probing: false});
    const setResponse = jest.fn();
    const {getByLabelText, queryByLabelText} = renderWithTheme(
      <TilesetRasterForm setResponse={setResponse} />
    );
    const url = 'https://example.com/elevation.tif';
    change(getByLabelText('Tileset metadata URL'), url);
    expect(lastResponse(setResponse).dataset.metadata).not.toHaveProperty('directCOG');

    fireEvent.click(getByLabelText(/without a tile server/));
    expect(jest.mocked(useFetchMetadata).mock.lastCall?.[0]).toMatchObject({
      url,
      rasterTileType: RasterTileType.COG
    });
    const {dataset, error} = lastResponse(setResponse);
    expect(error).toBeNull();
    expect(dataset.metadata).toMatchObject({metadataUrl: url, directCOG: true});
    expect(dataset.metadata).not.toHaveProperty('rasterTileServerUrls');
    expect(queryByLabelText('Raster tile servers')).toBeNull();
  });

  it('offers direct reading only for COGs, and does not carry it over to other sources', () => {
    jest.mocked(useDetectCOGUrl).mockReturnValue({isCOG: true, probing: false});
    const setResponse = jest.fn();
    const {getByLabelText, queryByLabelText} = renderWithTheme(
      <TilesetRasterForm setResponse={setResponse} />
    );
    change(getByLabelText('Tileset metadata URL'), 'https://example.com/elevation.tif');
    fireEvent.click(getByLabelText(/without a tile server/));
    jest.mocked(useDetectCOGUrl).mockReturnValue({isCOG: false, probing: false});
    change(getByLabelText('Tileset metadata URL'), 'https://example.com/item');
    expect(queryByLabelText(/without a tile server/)).toBeNull();
    expect(jest.mocked(useFetchMetadata).mock.lastCall?.[0].rasterTileType).toBe(
      RasterTileType.STAC
    );
    expect(lastResponse(setResponse).dataset.metadata).not.toHaveProperty('directCOG');
  });

  it('blocks STAC without a valid server and persists normalized servers and user name', () => {
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetRasterForm setResponse={setResponse} />);
    change(getByLabelText('Tileset metadata URL'), 'https://example.com/item/');
    expect(lastResponse(setResponse).error).toBeInstanceOf(Error);
    change(
      getByLabelText('Raster tile servers'),
      ' https://one.example.com , , https://two.example.com '
    );
    change(getByLabelText('Name'), 'My raster');
    change(getByLabelText('Tileset metadata URL'), 'https://example.com/other/');
    expect(lastResponse(setResponse)).toMatchObject({
      error: null,
      dataset: {
        name: 'My raster',
        metadata: {
          metadataUrl: 'https://example.com/other',
          rasterTileServerUrls: ['https://one.example.com', 'https://two.example.com']
        }
      }
    });
  });

  it('allows raster PMTiles without an elevation server but rejects vector PMTiles', () => {
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetRasterForm setResponse={setResponse} />);
    change(getByLabelText('Tileset metadata URL'), 'https://example.com/raster.pmtiles');
    expect(lastResponse(setResponse)).toMatchObject({
      error: null,
      dataset: {metadata: {rasterTileServerUrls: []}}
    });
    expect(
      jest.mocked(useFetchMetadata).mock.calls[
        jest.mocked(useFetchMetadata).mock.calls.length - 1
      ][0].rasterTileType
    ).toBe(RasterTileType.PMTILES);
    jest.mocked(useFetchMetadata).mockReturnValue({
      data: {
        pmtilesType: PMTilesType.MVT,
        metaJson: {},
        bounds: null,
        center: null,
        maxZoom: null,
        minZoom: null,
        fields: []
      },
      loading: false,
      error: null
    });
    change(getByLabelText('Name'), 'Updated raster');
    expect(lastResponse(setResponse).dataset).toBeNull();
    expect(lastResponse(setResponse).error).toBeInstanceOf(Error);
  });

  it('withholds the dataset while probing and converts COG URLs to encoded STAC requests', () => {
    jest.mocked(useDetectCOGUrl).mockReturnValue({isCOG: false, probing: true});
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetRasterForm setResponse={setResponse} />);
    const url = 'https://example.com/elevation.tif?version=2&band=1';
    change(getByLabelText('Tileset metadata URL'), url);
    expect(lastResponse(setResponse)).toMatchObject({dataset: null, loading: true, error: null});
    expect(
      jest.mocked(useFetchMetadata).mock.calls[
        jest.mocked(useFetchMetadata).mock.calls.length - 1
      ][0].url
    ).toBe('');
    jest.mocked(useDetectCOGUrl).mockReturnValue({isCOG: true, probing: false});
    change(getByLabelText('Name'), 'Updated raster');
    expect(lastResponse(setResponse)).toMatchObject({
      loading: false,
      error: null,
      dataset: {
        metadata: {
          metadataUrl: `https://titiler.xyz/cog/stac?url=${encodeURIComponent(url)}`,
          rasterTileServerUrls: ['https://titiler.xyz']
        }
      }
    });
  });
});

describe('WMS import', () => {
  it('loads capabilities, derives the name, and preserves selected service metadata', async () => {
    const pending = deferred<Awaited<ReturnType<typeof getWMSCapabilities>>>();
    jest.mocked(getWMSCapabilities).mockReturnValue(pending.promise);
    jest
      .mocked(wmsCapabilitiesToDatasetMetadata)
      .mockReturnValue({layers: [{name: 'roads'}], version: '1.1.1'} as ReturnType<
        typeof wmsCapabilitiesToDatasetMetadata
      >);
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetWMSForm setResponse={setResponse} />);
    change(getByLabelText('WMS URL'), 'invalid');
    expect(getWMSCapabilities).not.toHaveBeenCalled();
    change(getByLabelText('WMS URL'), 'https://example.com/wms?token=test');
    expect(lastResponse(setResponse).loading).toBe(true);
    const capabilities = {title: 'Road service'} as Awaited<ReturnType<typeof getWMSCapabilities>>;
    await act(async () => pending.resolve(capabilities));
    expect(lastResponse(setResponse)).toMatchObject({
      loading: false,
      error: null,
      metadata: capabilities,
      dataset: {
        name: 'Road service',
        type: DatasetType.WMS_TILE,
        metadata: {layers: [{name: 'roads'}], version: '1.1.1'}
      }
    });
    const metadataUrl = new URL(lastResponse(setResponse).dataset.metadata.tilesetMetadataUrl);
    expect(metadataUrl.searchParams.get('token')).toBe('test');
    expect(metadataUrl.search.toLowerCase()).toContain('request=getcapabilities');
  });

  it('reports transport errors and recovers without replacing a user-supplied name', async () => {
    const error = new Error('Service unavailable');
    jest
      .mocked(getWMSCapabilities)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({title: 'Server title'} as Awaited<
        ReturnType<typeof getWMSCapabilities>
      >);
    jest
      .mocked(wmsCapabilitiesToDatasetMetadata)
      .mockReturnValue({layers: [], version: '1.3.0'} as ReturnType<
        typeof wmsCapabilitiesToDatasetMetadata
      >);
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetWMSForm setResponse={setResponse} />);
    change(getByLabelText('Name'), 'Custom service');
    change(getByLabelText('WMS URL'), 'https://example.com/unavailable');
    await waitFor(() => expect(lastResponse(setResponse).error).toBe(error));
    expect(lastResponse(setResponse)).toMatchObject({loading: false, metadata: null});
    change(getByLabelText('WMS URL'), 'https://example.com/working');
    await waitFor(() =>
      expect(lastResponse(setResponse)).toMatchObject({
        loading: false,
        error: null,
        dataset: {name: 'Custom service'}
      })
    );
  });
});

describe('ArcGIS import', () => {
  const service = (name: string) => `https://example.com/arcgis/rest/services/${name}/MapServer`;

  it('loads the service, derives the name, and builds the dataset', async () => {
    jest.mocked(fetch).mockResolvedValue(response({capabilities: 'Map', layers: []}));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetArcGISForm setResponse={setResponse} />);
    change(getByLabelText('ArcGIS service URL'), 'invalid');
    expect(fetch).not.toHaveBeenCalled();
    change(getByLabelText('ArcGIS service URL'), service('Roads'));
    expect(lastResponse(setResponse)).toMatchObject({loading: true, dataset: null});
    await waitFor(() =>
      expect(lastResponse(setResponse)).toMatchObject({
        loading: false,
        error: null,
        dataset: {
          name: 'Roads',
          type: DatasetType.ARCGIS_IMAGE,
          metadata: {serviceType: 'MapServer', serviceUrl: service('Roads')}
        }
      })
    );
  });

  it('ignores a slow response for a URL that was replaced', async () => {
    const slow = deferred<Response>();
    jest
      .mocked(fetch)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(response({capabilities: 'Map', layers: []}));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetArcGISForm setResponse={setResponse} />);
    change(getByLabelText('ArcGIS service URL'), service('Old'));
    change(getByLabelText('ArcGIS service URL'), service('New'));
    await waitFor(() => expect(lastResponse(setResponse).dataset?.name).toBe('New'));
    await act(async () => slow.resolve(response({error: {code: 500, message: 'Old failed'}})));
    expect(lastResponse(setResponse)).toMatchObject({error: null, dataset: {name: 'New'}});
  });

  it('offers the examples as buttons that show which one is selected', async () => {
    initApplicationConfig({showInlineTilesetExamples: true});
    jest.mocked(fetch).mockResolvedValue(response({capabilities: 'Image'}));
    const setResponse = jest.fn();
    const {getByRole} = renderWithTheme(<TilesetArcGISForm setResponse={setResponse} />);
    const landsat = getByRole('button', {name: 'Landsat 8'});
    expect(landsat).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(landsat);
    expect(landsat).toHaveAttribute('aria-pressed', 'true');
    expect(getByRole('button', {name: /Landsat8_Views\/ImageServer$/})).toBeInTheDocument();
    await waitFor(() => expect(lastResponse(setResponse).dataset?.name).toBe('Landsat 8'));
  });

  it('blocks adding a service that needs a token', async () => {
    jest.mocked(fetch).mockResolvedValue(response({error: {code: 499, message: 'Token Required'}}));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetArcGISForm setResponse={setResponse} />);
    change(getByLabelText('ArcGIS service URL'), service('Private'));
    await waitFor(() =>
      expect(lastResponse(setResponse).error?.message).toMatch(/requires sign-in/)
    );
    expect(lastResponse(setResponse).dataset).toBeNull();
  });
});

describe('3D tileset validation and credential changes', () => {
  it.each([
    [403, /access token/i],
    [404, /asset not found/i],
    [503, /API error \(503\)/]
  ])('stops after Cesium endpoint HTTP %s with an actionable error', async (status, message) => {
    jest.mocked(fetch).mockResolvedValue(response(null, status as number));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Access Token (if needed)'), 'user-token');
    change(getByLabelText('Tileset URL'), 'https://assets.ion.cesium.com/57588/tileset.json');
    await waitFor(() =>
      expect(lastResponse(setResponse).error?.message).toMatch(message as RegExp)
    );
    expect(lastResponse(setResponse)).toMatchObject({
      dataset: null,
      metadata: null,
      loading: false
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://api.cesium.com/v1/assets/57588/endpoint', {
      headers: {Authorization: 'Bearer user-token'}
    });
  });

  it('rejects an HTML response from a non-JSON tileset endpoint before parsing it', async () => {
    const result = response('<html>Login required</html>', 200, 'text/html');
    const parse = jest.spyOn(result, 'json');
    jest.mocked(fetch).mockResolvedValue(result);
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Tileset URL'), 'https://example.com/SceneServer/layers/0');
    await waitFor(() => expect(lastResponse(setResponse).error).toBeInstanceOf(Error));
    expect(lastResponse(setResponse)).toMatchObject({
      dataset: null,
      metadata: null,
      loading: false
    });
    expect(parse).not.toHaveBeenCalled();
  });

  it('accepts a JSON file served with a generic content type', async () => {
    const metadata = {asset: {version: '1.1'}, root: {geometricError: 50}};
    jest.mocked(fetch).mockResolvedValue(response(metadata, 200, 'application/octet-stream'));
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Tileset URL'), 'https://example.com/tileset.json');
    await waitFor(() => expect(lastResponse(setResponse).metadata).toEqual(metadata));
    expect(lastResponse(setResponse)).toMatchObject({
      error: null,
      loading: false,
      dataset: {metadata: {tile3dUrl: 'https://example.com/tileset.json'}}
    });
  });

  it('refetches after a token edit and ignores the previous token request failure', async () => {
    const oldRequest = deferred<Response>();
    const newRequest = deferred<Response>();
    jest
      .mocked(fetch)
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise);
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetTile3DForm setResponse={setResponse} />);
    change(getByLabelText('Access Token (if needed)'), 'old-key');
    const url = 'https://tile.googleapis.com/v1/3dtiles/root.json';
    change(getByLabelText('Tileset URL'), url);
    change(getByLabelText('Access Token (if needed)'), 'new-key');
    await act(async () => newRequest.resolve(response({root: {geometricError: 25}})));
    await act(async () => oldRequest.resolve(response(null, 403)));
    expect(fetch).toHaveBeenNthCalledWith(2, url, {headers: {'X-GOOG-API-KEY': 'new-key'}});
    expect(lastResponse(setResponse)).toMatchObject({
      error: null,
      loading: false,
      metadata: {root: {geometricError: 25}},
      dataset: {metadata: {tile3dAccessToken: 'new-key'}}
    });
  });
});

describe('bitmap file input interactions', () => {
  it('imports only the first dropped image and preserves the explicit name', async () => {
    const setResponse = jest.fn();
    const {getByLabelText, getByText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} />
    );
    change(getByLabelText('Name'), 'Survey overlay');
    const first = new File(['first'], 'first.png', {type: 'image/png'});
    const second = new File(['second'], 'second.jpg', {type: 'image/jpeg'});
    fireEvent.drop(getByText('Drop / Select'), {dataTransfer: {files: [first, second]}});
    await waitFor(() => expect(lastResponse(setResponse).dataset?.metadata.isDataUri).toBe(true));
    expect(lastResponse(setResponse).dataset).toMatchObject({
      name: 'Survey overlay',
      metadata: {imageUrl: `data:image/png;base64,${btoa('first')}`, isDataUri: true}
    });
  });

  it('reports file-reader failure and allows retrying with a valid image', async () => {
    const read = jest
      .spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        this.dispatchEvent(new ProgressEvent('error'));
      });
    const setResponse = jest.fn();
    const {container} = renderWithTheme(<TilesetBitmapForm setResponse={setResponse} />);
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, {
      target: {files: [new File(['data'], 'bad.png', {type: 'image/png'})]}
    });
    expect(lastResponse(setResponse)).toMatchObject({
      dataset: null,
      metadata: null,
      loading: false
    });
    expect(lastResponse(setResponse).error).toBeInstanceOf(Error);
    read.mockRestore();
    fireEvent.change(input, {
      target: {files: [new File(['pixels'], 'good.png', {type: 'image/png'})]}
    });
    await waitFor(() => expect(lastResponse(setResponse).dataset?.metadata.isDataUri).toBe(true));
    expect(lastResponse(setResponse).error).toBeNull();
    expect(lastResponse(setResponse).dataset.name).toBe('good');
  });

  it('ignores a file read that finishes after a URL is entered', () => {
    const readers: FileReader[] = [];
    const read = jest
      .spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        readers.push(this);
      });
    try {
      const setResponse = jest.fn();
      const {container, getByLabelText} = renderWithTheme(
        <TilesetBitmapForm setResponse={setResponse} />
      );
      fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
        target: {files: [new File(['pixels'], 'overlay.png', {type: 'image/png'})]}
      });
      change(getByLabelText('Image source'), 'https://example.com/newer.png');

      Object.defineProperty(readers[0], 'result', {value: 'data:image/png;base64,AAAA'});
      act(() => {
        readers[0].dispatchEvent(new ProgressEvent('load'));
      });

      expect(getByLabelText('Image source')).toBeEnabled();
      expect(getByLabelText('Image source')).toHaveValue('https://example.com/newer.png');
      expect(lastResponse(setResponse).dataset).toMatchObject({
        metadata: {imageUrl: 'https://example.com/newer.png', isDataUri: false}
      });
    } finally {
      read.mockRestore();
    }
  });

  it('keeps a name typed while a file is being read', async () => {
    const setResponse = jest.fn();
    const {container, getByLabelText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} />
    );
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: {files: [new File(['pixels'], 'overlay.png', {type: 'image/png'})]}
    });
    change(getByLabelText('Name'), 'My overlay');

    await waitFor(() => expect(lastResponse(setResponse).dataset?.metadata.isDataUri).toBe(true));
    expect(getByLabelText('Name')).toHaveValue('My overlay');
    expect(lastResponse(setResponse).dataset.name).toBe('My overlay');
  });

  it('keeps a valid URL selection when the file picker is cancelled or an empty drop occurs', () => {
    const setResponse = jest.fn();
    const {container, getByLabelText, getByText} = renderWithTheme(
      <TilesetBitmapForm setResponse={setResponse} />
    );
    change(getByLabelText('Image source'), 'https://example.com/overlay.png');
    const initial = lastResponse(setResponse);
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, {
      target: {files: []}
    });
    fireEvent.drop(getByText('Drop / Select'), {dataTransfer: {files: []}});
    expect(lastResponse(setResponse)).toEqual(initial);
    expect(lastResponse(setResponse).dataset.metadata.imageUrl).toBe(
      'https://example.com/overlay.png'
    );
  });
});

describe('WMS service naming', () => {
  it('uses the service name when capabilities have no title and clears metadata after URL removal', async () => {
    const capabilities = {name: 'Fallback service'} as Awaited<
      ReturnType<typeof getWMSCapabilities>
    >;
    jest.mocked(getWMSCapabilities).mockResolvedValue(capabilities);
    jest
      .mocked(wmsCapabilitiesToDatasetMetadata)
      .mockReturnValue({layers: [{name: 'water'}], version: '1.3.0'} as ReturnType<
        typeof wmsCapabilitiesToDatasetMetadata
      >);
    const setResponse = jest.fn();
    const {getByLabelText} = renderWithTheme(<TilesetWMSForm setResponse={setResponse} />);
    change(getByLabelText('WMS URL'), 'https://example.com/wms');
    await waitFor(() => expect(lastResponse(setResponse).dataset?.name).toBe('Fallback service'));
    expect(lastResponse(setResponse).metadata).toBe(capabilities);
    change(getByLabelText('WMS URL'), '');
    expect(lastResponse(setResponse)).toMatchObject({
      dataset: null,
      metadata: null,
      loading: false
    });
    expect(getWMSCapabilities).toHaveBeenCalledTimes(1);
  });
});

describe('vector tileset import', () => {
  const TILES = 'https://example.com/roads/{z}/{x}/{y}.pbf';
  const METADATA = 'https://example.com/roads/metadata.json';
  const PMTILES = 'https://example.com/buildings.pmtiles';
  const idle = {data: null, loading: false, error: null};

  beforeEach(() => jest.mocked(useFetchVectorMetadata).mockReturnValue(idle));

  function renderForm() {
    const setResponse = jest.fn();
    const view = renderWithTheme(<TilesetVectorForm setResponse={setResponse} />);
    return {
      ...view,
      name: view.getByLabelText('Name'),
      url: view.getByLabelText('Tileset URL'),
      metadata: view.getByLabelText('Tileset metadata URL'),
      last: () => lastResponse(setResponse)
    };
  }
  const enter = (input: HTMLElement, value: string) =>
    act(async () => {
      change(input, value);
    });

  it('finds the metadata next to the tiles and names the dataset after the URL', async () => {
    jest.mocked(fetch).mockResolvedValue(response({}));
    const form = renderForm();
    expect(form.last().dataset).toBeNull();
    await enter(form.url, TILES);
    expect(fetch).toHaveBeenCalledWith(METADATA);
    expect(form.metadata).toHaveValue(METADATA);
    expect(form.last()).toMatchObject({
      error: null,
      dataset: {
        name: '{y}.pbf',
        type: DatasetType.VECTOR_TILE,
        metadata: {
          remoteTileFormat: RemoteTileFormat.MVT,
          tilesetDataUrl: TILES,
          tilesetMetadataUrl: METADATA
        }
      }
    });
  });

  it('keeps the name and metadata URL that the user entered', async () => {
    const form = renderForm();
    const customMetadata = 'https://example.com/custom.json';
    await enter(form.name, 'Roads');
    await enter(form.metadata, customMetadata);
    await enter(form.url, TILES);
    expect(fetch).not.toHaveBeenCalled();
    expect(form.last().dataset).toMatchObject({
      name: 'Roads',
      metadata: {tilesetDataUrl: TILES, tilesetMetadataUrl: customMetadata}
    });
  });

  it('reports missing metadata but still offers the tileset', async () => {
    jest.mocked(fetch).mockResolvedValue({ok: false, status: 404, statusText: 'Not Found'} as any);
    const form = renderForm();
    await enter(form.url, TILES);
    expect(form.metadata).toHaveValue('');
    expect(form.last().error).toBeNull();
    expect(form.last().warning.message).toBe('Metadata loading failed: 404 Not Found');
    expect(form.last().dataset.metadata.tilesetDataUrl).toBe(TILES);

    await enter(form.url, 'not a tileset');
    expect(form.last().warning).toBeNull();
  });

  it('reports a rejected metadata request but still names and offers the tileset', async () => {
    jest.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    const form = renderForm();
    await enter(form.url, TILES);
    expect(form.name).toHaveValue('{y}.pbf');
    expect(form.metadata).toHaveValue('');
    expect(form.last()).toMatchObject({
      error: null,
      dataset: {name: '{y}.pbf', metadata: {tilesetDataUrl: TILES}}
    });
    expect(form.last().warning.message).toBe('Metadata loading failed: Failed to fetch');
  });

  it('ignores a slow metadata response for a URL that was replaced', async () => {
    const slow = deferred<Response>();
    jest.mocked(fetch).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(response({}));
    const form = renderForm();
    await enter(form.url, 'https://example.com/old/{z}/{x}/{y}.pbf');
    await enter(form.url, TILES);
    expect(form.metadata).toHaveValue(METADATA);
    await act(async () => slow.resolve(response({})));
    expect(form.metadata).toHaveValue(METADATA);
    expect(form.last().dataset.metadata).toMatchObject({
      tilesetDataUrl: TILES,
      tilesetMetadataUrl: METADATA
    });
  });

  it.each([
    ['is rejected', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['returns 404', () => Promise.resolve({ok: false, status: 404, statusText: 'Not Found'})]
  ])('keeps a name typed before the metadata request %s', async (_, settle) => {
    const pending = deferred<any>();
    jest.mocked(fetch).mockReturnValue(pending.promise);
    const form = renderForm();
    await enter(form.url, TILES);
    await enter(form.name, 'My roads');
    await act(async () => pending.resolve(settle()));
    expect(form.last().warning.message).toMatch(/Metadata loading failed/);
    expect(form.name).toHaveValue('My roads');
  });

  it('reads PMTiles metadata from the archive without checking for a separate file', async () => {
    const form = renderForm();
    await enter(form.url, PMTILES);
    expect(fetch).not.toHaveBeenCalled();
    expect(useFetchVectorMetadata).toHaveBeenLastCalledWith(
      expect.objectContaining({
        metadataUrl: PMTILES,
        tilesetUrl: PMTILES,
        remoteTileFormat: RemoteTileFormat.PMTILES
      })
    );
    expect(form.last().dataset).toMatchObject({
      name: 'buildings.pmtiles',
      metadata: {remoteTileFormat: RemoteTileFormat.PMTILES, tilesetMetadataUrl: PMTILES}
    });
  });

  it('sends raster PMTiles to the raster form', async () => {
    const data = {pmtilesType: PMTilesType.RASTER} as any;
    jest.mocked(useFetchVectorMetadata).mockReturnValue({...idle, data});
    const form = renderForm();
    await enter(form.url, PMTILES);
    expect(form.last().dataset).toBeNull();
    expect(form.last().error.message).toMatch(/Raster Tile form/);
  });

  it('uses the name from the metadata once it loads', async () => {
    const form = renderForm();
    jest.mocked(useFetchVectorMetadata).mockReturnValue({...idle, loading: true});
    await enter(form.url, PMTILES);
    expect(form.last().loading).toBe(true);
    const data = {name: 'NZ Buildings', pmtilesType: PMTilesType.MVT} as any;
    jest.mocked(useFetchVectorMetadata).mockReturnValue({...idle, data});
    await enter(form.url, `${PMTILES}?v=2`);
    expect(form.name).toHaveValue('NZ Buildings');
    expect(form.last()).toMatchObject({
      loading: false,
      metadata: data,
      dataset: {name: 'NZ Buildings'}
    });
  });

  it('warns about a metadata error, which only blocks PMTiles', async () => {
    const error = new Error('Failed to fetch metadata');
    jest.mocked(useFetchVectorMetadata).mockReturnValue({...idle, error});
    const form = renderForm();
    expect(form.last()).toMatchObject({dataset: null, error: null, warning: error});
    await enter(form.url, PMTILES);
    expect(form.last()).toMatchObject({error, warning: null});
  });

  it('fills the form from an example and restores it when its URL is clicked', async () => {
    initApplicationConfig({showInlineTilesetExamples: true});
    const form = renderForm();
    fireEvent.click(form.getByText('US Zip Codes'));
    const example = (form.url as HTMLInputElement).value;
    expect(example).toMatch(/\.pmtiles$/);
    expect(form.name).toHaveValue('US Zip Codes');
    expect(form.metadata).toHaveValue(example);

    await enter(form.name, 'Renamed');
    fireEvent.click(form.getByText(example));
    expect(form.name).toHaveValue('US Zip Codes');

    fireEvent.click(form.getByText('USA Population'));
    expect(form.last().dataset.metadata.remoteTileFormat).toBe(RemoteTileFormat.MVT);
    expect((form.metadata as HTMLInputElement).value).toMatch(/\/metadata\.json$/);
  });

  describe('in the Tileset tab', () => {
    const LoadTilesetTab = LoadTilesetTabFactory() as React.ComponentType<any>;
    function renderTab() {
      const onTilesetAdded = jest.fn();
      const view = renderWithTheme(
        <IntlWrapper>
          <LoadTilesetTab onTilesetAdded={onTilesetAdded} isAddingDatasets={false} />
        </IntlWrapper>
      );
      return {...view, onTilesetAdded, add: view.getByRole('button', {name: 'Add Tileset'})};
    }

    it.each([
      [
        'is rejected',
        () => Promise.reject(new TypeError('Failed to fetch')),
        'Metadata loading failed: Failed to fetch'
      ],
      [
        'returns 404',
        () => Promise.resolve({ok: false, status: 404, statusText: 'Not Found'} as Response),
        'Metadata loading failed: 404 Not Found'
      ]
    ])(
      'warns but can add the tileset when the metadata request %s',
      async (_, request, message) => {
        jest.mocked(fetch).mockImplementation(request);
        const {getByLabelText, findByRole, add, onTilesetAdded} = renderTab();
        expect(add).toBeDisabled();
        change(getByLabelText('Tileset URL'), TILES);
        expect(await findByRole('status')).toHaveTextContent(message);
        expect(add).toBeEnabled();
        fireEvent.click(add);
        expect(onTilesetAdded).toHaveBeenCalledTimes(1);
        expect(onTilesetAdded.mock.calls[0][0]).toMatchObject({
          name: '{y}.pbf',
          metadata: {tilesetDataUrl: TILES}
        });
      }
    );

    it('warns but can add the tileset when its metadata cannot be read', async () => {
      jest.mocked(fetch).mockResolvedValue(response({}));
      const error = new Error('Failed to fetch metadata');
      jest.mocked(useFetchVectorMetadata).mockReturnValue({data: null, loading: false, error});
      const {getByLabelText, getByRole, add} = renderTab();
      change(getByLabelText('Tileset URL'), TILES);
      await waitFor(() => expect(add).toBeEnabled());
      expect(getByRole('status')).toHaveTextContent(error.message);
    });

    it.each([
      [
        'cannot be read from a PMTiles archive',
        {data: null, loading: false, error: new Error('Failed to fetch metadata')},
        'Failed to fetch metadata'
      ],
      [
        'describes raster PMTiles',
        {data: {pmtilesType: PMTilesType.RASTER} as any, loading: false, error: null},
        /Raster Tile form/
      ]
    ])('cannot add the tileset when its metadata %s', async (_, metadata, message) => {
      const {getByLabelText, findByText, queryByRole, add} = renderTab();
      jest.mocked(useFetchVectorMetadata).mockReturnValue(metadata);
      change(getByLabelText('Tileset URL'), PMTILES);
      expect(await findByText(message)).toBeInTheDocument();
      expect(getByLabelText('Name')).toHaveValue('buildings.pmtiles');
      expect(queryByRole('status')).not.toBeInTheDocument();
      expect(add).toBeDisabled();
    });

    it('cannot add the tileset while its metadata is loading', async () => {
      jest.mocked(fetch).mockResolvedValue(response({}));
      const {getByLabelText, add} = renderTab();
      jest.mocked(useFetchVectorMetadata).mockReturnValue({data: null, loading: true, error: null});
      change(getByLabelText('Tileset URL'), TILES);
      await waitFor(() => expect(getByLabelText('Name')).toHaveValue('{y}.pbf'));
      expect(add).toBeDisabled();
    });
  });
});
