// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {drawExportAttribution} from './export-attribution';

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
