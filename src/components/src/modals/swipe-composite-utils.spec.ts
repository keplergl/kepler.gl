// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

jest.mock('@kepler.gl/deckgl-layers', () => ({
  drawStarsBackground: jest.fn()
}));

import {drawStarsBackground} from '@kepler.gl/deckgl-layers';
import {
  compositeDualViewFrame,
  compositeSwipeFrame,
  getSwipePercentageAtTime
} from './swipe-composite-utils';

function mockCanvas(width: number, height: number, ctx: CanvasRenderingContext2D | null) {
  return {
    width,
    height,
    getContext: () => ctx
  } as unknown as HTMLCanvasElement;
}

function mockCompositeCtx() {
  return {
    clearRect: jest.fn(),
    translate: jest.fn(),
    fillRect: jest.fn(),
    drawImage: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    beginPath: jest.fn(),
    rect: jest.fn(),
    clip: jest.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    shadowColor: '',
    shadowBlur: 0,
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    closePath: jest.fn()
  };
}

test('composites both whole panes into one frame, including an odd output width', () => {
  const ctx = mockCompositeCtx() as unknown as CanvasRenderingContext2D;
  const output = mockCanvas(101, 50, ctx);
  const left = mockCanvas(51, 50, null);
  const right = mockCanvas(50, 50, null);

  compositeDualViewFrame(left, right, output, '#112233', [{longitude: 10}, {longitude: 20}]);

  expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 101, 50);
  expect(drawStarsBackground).toHaveBeenCalledWith(ctx, 51, 50, {longitude: 10});
  expect(ctx.translate).toHaveBeenCalledWith(51, 0);
  expect(drawStarsBackground).toHaveBeenCalledWith(ctx, 50, 50, {longitude: 20});
  expect(ctx.drawImage).toHaveBeenNthCalledWith(1, left, 0, 0, 51, 50);
  expect(ctx.drawImage).toHaveBeenNthCalledWith(2, right, 51, 0, 50, 50);
  jest.clearAllMocks();
});

describe('compositeSwipeFrame', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('tiles stars after the globe background color when showStars is true', () => {
    const ctx = mockCompositeCtx();
    const left = mockCanvas(10, 10, ctx as unknown as CanvasRenderingContext2D);
    const right = mockCanvas(10, 10, ctx as unknown as CanvasRenderingContext2D);
    const output = mockCanvas(100, 50, ctx as unknown as CanvasRenderingContext2D);

    compositeSwipeFrame(left, right, output, 50, false, 'rgb(1, 2, 3)', true, {
      longitude: 40,
      zoom: 2
    });

    expect(ctx.fillStyle).toBe('rgb(1, 2, 3)');
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 100, 50);
    expect(drawStarsBackground).toHaveBeenCalledWith(ctx, 100, 50, {longitude: 40, zoom: 2});
    expect(ctx.fillRect.mock.invocationCallOrder[0]).toBeLessThan(
      (drawStarsBackground as jest.Mock).mock.invocationCallOrder[0]
    );
  });

  test('does not draw stars when showStars is omitted', () => {
    const ctx = mockCompositeCtx();
    const left = mockCanvas(10, 10, ctx as unknown as CanvasRenderingContext2D);
    const right = mockCanvas(10, 10, ctx as unknown as CanvasRenderingContext2D);
    const output = mockCanvas(100, 50, ctx as unknown as CanvasRenderingContext2D);

    compositeSwipeFrame(left, right, output, 50, false, 'rgb(1, 2, 3)');

    expect(drawStarsBackground).not.toHaveBeenCalled();
  });
});

describe('getSwipePercentageAtTime', () => {
  test.each([
    [-100, 20],
    [0, 20],
    [250, 35],
    [500, 50],
    [1000, 80],
    [1200, 80]
  ])('clamps and interpolates linear progress at %i ms', (time, expected) => {
    expect(getSwipePercentageAtTime(time, 1000, 20, 80, 'linear')).toBe(expected);
  });

  test('supports a reverse swipe and a stationary divider', () => {
    expect(getSwipePercentageAtTime(250, 1000, 80, 20, 'linear')).toBe(65);
    expect(getSwipePercentageAtTime(500, 1000, 42, 42)).toBe(42);
  });

  test('defaults to easing that slows the start and end without moving the midpoint', () => {
    const at = (time: number) => getSwipePercentageAtTime(time, 1000, 20, 80);
    expect(at(0)).toBe(20);
    expect(at(250)).toBeGreaterThan(20);
    expect(at(250)).toBeLessThan(35);
    expect(at(500)).toBeCloseTo(50);
    expect(at(750)).toBeGreaterThan(65);
    expect(at(750)).toBeLessThan(80);
    expect(at(1000)).toBe(80);
    expect(at(250)).toBe(getSwipePercentageAtTime(250, 1000, 20, 80, 'ease-in-out'));
  });
});

describe('swipe export composition', () => {
  test.each([
    [0, 0],
    [33, 33],
    [50, 51],
    [100, 101]
  ])('clips each view to its own side at %i percent of the output width', (percentage, splitX) => {
    const ctx = mockCompositeCtx();
    const left = mockCanvas(400, 200, null);
    const right = mockCanvas(800, 600, null);
    const output = mockCanvas(101, 60, ctx as unknown as CanvasRenderingContext2D);

    compositeSwipeFrame(left, right, output, percentage, false);

    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 101, 60);
    expect(ctx.fillRect).not.toHaveBeenCalled();
    expect(ctx.drawImage.mock.calls).toEqual([
      [right, 0, 0, 101, 60],
      [left, 0, 0, 101, 60]
    ]);
    // Globe canvases are transparent around the planet, so neither view may
    // reach the other side of the divider.
    expect(ctx.rect.mock.calls).toEqual([
      [splitX, 0, 101 - splitX, 60],
      [0, 0, splitX, 60]
    ]);
    const orderOf = (name: 'save' | 'beginPath' | 'rect' | 'clip' | 'drawImage' | 'restore') =>
      ctx[name].mock.invocationCallOrder;
    const drawOrder = [0, 1].flatMap(view => [
      orderOf('save')[view],
      orderOf('beginPath')[view],
      orderOf('rect')[view],
      orderOf('clip')[view],
      orderOf('drawImage')[view],
      orderOf('restore')[view]
    ]);
    expect(drawOrder).toEqual([...drawOrder].sort((a, b) => a - b));
    expect(ctx.save).toHaveBeenCalledTimes(2);
    expect(ctx.restore).toHaveBeenCalledTimes(2);
    expect(ctx.stroke).not.toHaveBeenCalled();
    expect(ctx.arc).not.toHaveBeenCalled();
  });

  test('draws the default divider on top of both views after restoring the clip', () => {
    const ctx = mockCompositeCtx();
    const output = mockCanvas(101, 60, ctx as unknown as CanvasRenderingContext2D);

    compositeSwipeFrame(mockCanvas(10, 10, null), mockCanvas(10, 10, null), output, 50);

    expect(ctx.moveTo).toHaveBeenNthCalledWith(1, 51, 0);
    expect(ctx.lineTo).toHaveBeenNthCalledWith(1, 51, 60);
    expect(ctx.arc.mock.calls[0].slice(0, 2)).toEqual([51, 30]);
    expect(ctx.restore.mock.invocationCallOrder[1]).toBeGreaterThan(
      ctx.drawImage.mock.invocationCallOrder[1]
    );
    expect(ctx.stroke.mock.invocationCallOrder[0]).toBeGreaterThan(
      ctx.restore.mock.invocationCallOrder[1]
    );
    expect(ctx.save).toHaveBeenCalledTimes(3);
    expect(ctx.restore).toHaveBeenCalledTimes(3);
  });

  test('does nothing if the output has no 2D context', () => {
    const left = mockCanvas(10, 10, null);
    const right = mockCanvas(10, 10, null);
    const stars = drawStarsBackground as jest.Mock;
    stars.mockClear();

    expect(() =>
      compositeSwipeFrame(left, right, mockCanvas(100, 50, null), 50, true, '#000', true)
    ).not.toThrow();
    expect(stars).not.toHaveBeenCalled();
  });
});
