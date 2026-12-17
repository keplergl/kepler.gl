// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {lngLatToWorld} from '@math.gl/web-mercator';

import {getBitmapBoundsFromMapState} from './map-utils';

const MAX_MERCATOR_LATITUDE = 85.0511287798066;

const view = {latitude: 0, longitude: 0, zoom: 4, width: 800, height: 400};

// Width-to-height ratio of bounds measured in Web Mercator (screen) space.
function mercatorAspect([west, south, east, north]: number[]) {
  const [x0, y0] = lngLatToWorld([west, south]);
  const [x1, y1] = lngLatToWorld([east, north]);
  return (x1 - x0) / (y1 - y0);
}

describe('getBitmapBoundsFromMapState', () => {
  test('covers the visible area when the image size is unknown', () => {
    const bounds = getBitmapBoundsFromMapState(view);
    // 800px at zoom 4 spans 800 / 16 world units of 512 per 360 degrees.
    const halfWidthDegrees = ((800 / 16) * 360) / 512 / 2;

    expect(bounds?.[0]).toBeCloseTo(-halfWidthDegrees, 6);
    expect(bounds?.[2]).toBeCloseTo(halfWidthDegrees, 6);
    expect(bounds?.[3]).toBeCloseTo(-(bounds?.[1] as number), 6);
    expect(mercatorAspect(bounds as number[])).toBeCloseTo(2, 6);
  });

  test.each([
    ['wide image in a tall view at high latitude', {width: 400, height: 800}, {w: 3, h: 1}],
    ['tall image in a wide view at high latitude', {width: 1200, height: 600}, {w: 1, h: 4}],
    ['square image in a wide view at high latitude', {width: 1200, height: 600}, {w: 1, h: 1}]
  ])('keeps the image aspect ratio in Web Mercator space: %s', (_, size, image) => {
    const mapState = {...view, ...size, latitude: 51, longitude: 10, zoom: 5};
    const bounds = getBitmapBoundsFromMapState(mapState, {width: image.w, height: image.h});
    const full = getBitmapBoundsFromMapState(mapState) as number[];

    expect(mercatorAspect(bounds as number[])).toBeCloseTo(image.w / image.h, 6);
    // Fitted inside the view and touching it on one axis.
    const [west, south, east, north] = bounds as number[];
    expect(west).toBeGreaterThanOrEqual(full[0] - 1e-9);
    expect(east).toBeLessThanOrEqual(full[2] + 1e-9);
    expect(south).toBeGreaterThanOrEqual(full[1] - 1e-9);
    expect(north).toBeLessThanOrEqual(full[3] + 1e-9);
    const touchesWidth = Math.abs(west - full[0]) < 1e-6 && Math.abs(east - full[2]) < 1e-6;
    const touchesHeight = Math.abs(south - full[1]) < 1e-6 && Math.abs(north - full[3]) < 1e-6;
    expect(touchesWidth || touchesHeight).toBe(true);
    // Centered on the map center in Web Mercator space.
    const [x0, y0] = lngLatToWorld([west, south]);
    const [x1, y1] = lngLatToWorld([east, north]);
    const [cx, cy] = lngLatToWorld([10, 51]);
    expect((x0 + x1) / 2).toBeCloseTo(cx, 6);
    expect((y0 + y1) / 2).toBeCloseTo(cy, 6);
  });

  test('clamps to the Web Mercator world when zoomed far out', () => {
    const bounds = getBitmapBoundsFromMapState({...view, zoom: 0, width: 2000, height: 1500});

    expect(bounds?.[0]).toBeCloseTo(-180, 6);
    expect(bounds?.[1]).toBeCloseTo(-MAX_MERCATOR_LATITUDE, 6);
    expect(bounds?.[2]).toBeCloseTo(180, 6);
    expect(bounds?.[3]).toBeCloseTo(MAX_MERCATOR_LATITUDE, 6);
  });

  test.each([179, 539])(
    'shifts a view crossing the antimeridian to stay within ±180 (longitude %s)',
    longitude => {
      const [west, , east] = getBitmapBoundsFromMapState({...view, longitude}) as number[];
      const [centerWest, , centerEast] = getBitmapBoundsFromMapState(view) as number[];

      expect(east).toBeCloseTo(180, 6);
      expect(west).toBeLessThan(east);
      expect(east - west).toBeCloseTo(centerEast - centerWest, 6);
    }
  );

  test.each([
    ['east of the antimeridian', 180, 'west', -180],
    ['west of the antimeridian', 179.99, 'east', 180]
  ])('keeps a narrow image next to a map center %s', (_, longitude, edge, expected) => {
    const image = {width: 10, height: 100};
    const bounds = getBitmapBoundsFromMapState({...view, longitude}, image) as number[];
    const [west, south, east, north] = bounds;

    // Only the image is shifted, so it touches the antimeridian next to the center.
    expect(edge === 'west' ? west : east).toBeCloseTo(expected, 6);
    expect(west).toBeLessThan(east);
    expect(mercatorAspect(bounds)).toBeCloseTo(image.width / image.height, 6);
    expect(north).toBeCloseTo(-south, 6);
  });

  test('ignores pitch and bearing', () => {
    expect(getBitmapBoundsFromMapState({...view, pitch: 60, bearing: 45})).toEqual(
      getBitmapBoundsFromMapState(view)
    );
  });

  test("uses the first map's view when split maps are not synced", () => {
    const left = {latitude: 48, longitude: 2, zoom: 6, width: 400, height: 400};
    const right = {latitude: 40, longitude: -74, zoom: 8, width: 400, height: 400};
    const bounds = getBitmapBoundsFromMapState({
      ...view,
      isSplit: true,
      isViewportSynced: false,
      splitMapViewports: [left, right]
    });

    expect(bounds).toEqual(getBitmapBoundsFromMapState(left));
  });

  test.each([
    ['missing map state', null],
    ['missing size', {latitude: 0, longitude: 0, zoom: 3}],
    ['zero height', {...view, height: 0}],
    ['invalid zoom', {...view, zoom: NaN}],
    ['latitude above 90', {...view, latitude: 95}],
    ['latitude below -90', {...view, latitude: -95}]
  ])('returns null for %s', (_, mapState) => {
    expect(getBitmapBoundsFromMapState(mapState as any)).toBeNull();
  });
});
