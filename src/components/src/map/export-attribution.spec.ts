// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {drawExportAttribution, getVideoExportAttributions} from './export-attribution';

const credit = (label: string) => ({label, href: 'https://example.com'});

function draw(labels: string[], width: number, height: number) {
  const context = {
    save: jest.fn(),
    restore: jest.fn(),
    measureText: (text: string) => ({width: text.length * 10}),
    fillRect: jest.fn(),
    fillText: jest.fn()
  };
  drawExportAttribution(
    context as unknown as CanvasRenderingContext2D,
    labels.map(credit),
    width,
    height
  );
  return context;
}

test('anchors one line of credits to the bottom-right corner of the frame', () => {
  const {fillText, fillRect} = draw(['© CARTO', '© OpenStreetMap'], 1280, 720);
  expect(fillText).toHaveBeenCalledTimes(1);
  expect(fillText.mock.calls[0][0]).toBe('© CARTO | © OpenStreetMap');
  const [x, y, width, height] = fillRect.mock.calls[0];
  expect([x + width, y + height]).toEqual([1280, 720]);
});

test('wraps long credits so that every word stays inside a narrow frame', () => {
  const {fillText, fillRect} = draw(['Provider one', 'Provider two', 'Provider three'], 220, 400);
  expect(fillText.mock.calls.length).toBeGreaterThan(1);
  expect(fillText.mock.calls.map(([text]) => text).join(' ')).toBe(
    'Provider one | Provider two | Provider three'
  );
  fillText.mock.calls.forEach(([text]) => expect(text.length * 10).toBeLessThanOrEqual(220));
  const [x, y] = fillRect.mock.calls[0];
  expect(x).toBeGreaterThanOrEqual(0);
  expect(y).toBeGreaterThan(0);
});

test.each([[[]], [['']], [['  ']]])('draws nothing for empty credits: %j', labels => {
  const {fillText, fillRect} = draw(labels, 1280, 720);
  expect(fillText).not.toHaveBeenCalled();
  expect(fillRect).not.toHaveBeenCalled();
});

describe('video export credits', () => {
  const mapLibreStyle = 'https://basemaps.test/dark/style.json';
  const mapboxStyle = 'mapbox://styles/mapbox/dark-v11';
  const mapData = (url: string, accessToken?: string) => ({
    mapState: {globe: {enabled: true, config: {basemap: true}}},
    mapStyle: {styleType: 'dark', mapStyles: {dark: {url, accessToken}}}
  });
  const labels = (data: Parameters<typeof getVideoExportAttributions>[0], token?: string) =>
    getVideoExportAttributions(data, token).map(({label}) => label);

  test.each([
    ['MapLibre', mapLibreStyle, 'token', '© CARTO'],
    ['Mapbox', mapboxStyle, 'token', '© Mapbox'],
    ['MapLibre', mapLibreStyle, undefined, '© CARTO'],
    ['Mapbox', mapboxStyle, undefined, '© CARTO']
  ])('credits a %s style (%s) with token %s to %s', (_library, url, token, provider) => {
    expect(labels(mapData(url), token)).toEqual([provider, '© OpenStreetMap']);
  });

  test('credits Mapbox for a Mapbox style that has its own token', () => {
    expect(labels(mapData(mapboxStyle, 'style-token'))).toEqual(['© Mapbox', '© OpenStreetMap']);
  });

  test('credits a custom globe basemap whatever the selected style', () => {
    const customGlobeBasemap = {getLayers: () => [], attributions: [credit('Host provider')]};
    expect(labels({...mapData(mapboxStyle), customGlobeBasemap}, 'token')).toEqual([
      'Host provider'
    ]);
  });
});
