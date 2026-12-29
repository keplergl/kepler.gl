// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';

import IconLayer from './icon-layer';

const createIcon = (id: string) => ({
  id,
  mesh: {
    positions: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0]
    ],
    cells: [[0, 1, 2]]
  }
});

const okResponse = (id: string) => ({
  ok: true,
  json: () => Promise.resolve({svgIcons: [createIcon(id)]})
});

// The constructor does not load icons in tests, so call it the way the constructor does.
const createLoadedLayer = async () => {
  const layer = new IconLayer({dataId: 'a'} as any);
  await layer.getSvgIcons();
  return layer;
};
const getIconIds = (layer: IconLayer) => Object.keys(layer.iconGeometry || {}).sort();

describe('IconLayer remote icons', () => {
  const originalFetch = window.fetch;
  const {cdnUrl, customIconUrl} = getApplicationConfig();
  let fetchMock: jest.Mock;
  let cdnId = 0;
  let defaultUrl: string;
  let customUrl: string;

  beforeEach(() => {
    // Loaded files are kept for the page, so each test uses its own URLs.
    const testCdnUrl = `https://example.com/${cdnId++}`;
    defaultUrl = `${testCdnUrl}/icons/svg-icons.json`;
    customUrl = `${testCdnUrl}/custom-icons.json`;
    initApplicationConfig({cdnUrl: testCdnUrl, customIconUrl: customUrl});
    fetchMock = jest.fn(url =>
      Promise.resolve(okResponse(url === customUrl ? 'custom' : 'default'))
    );
    window.fetch = fetchMock;
  });

  afterEach(() => {
    window.fetch = originalFetch;
    initApplicationConfig({cdnUrl, customIconUrl});
    jest.restoreAllMocks();
  });

  it('loads each icon file once for all icon layers', async () => {
    const together = await Promise.all([createLoadedLayer(), createLoadedLayer()]);
    const later = await createLoadedLayer();

    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([customUrl, defaultUrl].sort());
    for (const layer of [...together, later]) {
      expect(getIconIds(layer)).toEqual(['custom', 'default']);
    }
  });

  it.each([
    ['the request fails', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the server answers with an error', () => Promise.resolve({ok: false, status: 503})]
  ])('retries only the failed file for the next layer when %s', async (_, failure) => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    // the default icons are requested first
    fetchMock.mockImplementationOnce(failure);

    const first = await createLoadedLayer();
    expect(getIconIds(first)).toEqual(['custom']);
    expect(consoleError).toHaveBeenCalledTimes(1);

    const second = await createLoadedLayer();
    expect(getIconIds(second)).toEqual(['custom', 'default']);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([defaultUrl, customUrl, defaultUrl]);
  });

  it('loads the icons from a newly configured URL', async () => {
    await createLoadedLayer();
    const nextUrl = `${customUrl}?v=2`;
    fetchMock.mockImplementation(() => Promise.resolve(okResponse('next')));
    initApplicationConfig({customIconUrl: nextUrl});

    expect(getIconIds(await createLoadedLayer())).toEqual(['default', 'next']);
  });
});
