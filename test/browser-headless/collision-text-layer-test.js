// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import {Deck, OrthographicView} from '@deck.gl/core';
import {CollisionFilterExtension} from '@deck.gl/extensions';
import CollisionTextLayer from '../../src/layers/src/collision-text-layer';

test('collision filtering keeps an isolated rotated, offset label visible', async t => {
  t.timeoutAfter(15000);
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  let deck;
  try {
    await new Promise((resolve, reject) => {
      deck = new Deck({
        canvas,
        width: 256,
        height: 400,
        useDevicePixels: false,
        views: new OrthographicView(),
        initialViewState: {target: [0, 0, 0], zoom: 0},
        layers: [
          new CollisionTextLayer({
            id: 'isolated-label',
            data: [{position: [0, 0], text: 'A\nB\nC\nD\nE\nF\nG\nH\nI\nJ\nK\nL'}],
            getText: row => row.text,
            getSize: 12,
            getAngle: 15,
            getAlignmentBaseline: 'top',
            getPixelOffset: [0, -155],
            background: true,
            getBackgroundColor: [0, 255, 0],
            collisionShowBackground: true,
            extensions: [new CollisionFilterExtension()]
          })
        ],
        onAfterRender: resolve,
        onError: reject
      });
    });
    deck.redraw('test collision filtering');
    const gl = deck.device.gl;
    const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(
      0,
      0,
      gl.drawingBufferWidth,
      gl.drawingBufferHeight,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels
    );
    const visible = pixels.some((value, i) => i % 4 === 1 && value > 200 && pixels[i - 1] < 50);
    t.ok(visible, 'the label background is visible above its geographic anchor');
  } catch (error) {
    t.fail(String(error));
  } finally {
    deck?.finalize();
    canvas.remove();
    t.end();
  }
});
