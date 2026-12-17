// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {BitmapLayer} from '@deck.gl/layers';
import {exposedCount, reliefColor, ReliefConfig} from './relief';

// A viewport legend, rendered by Deck in the same pass for live, preview and export.
// Only typography and the key are rasterized here. Geometry stays in H3 and Line layers.
class LegendLayer extends BitmapLayer {
  static layerName = 'ReliefLegendLayer';
  getShaders() {
    const shaders = super.getShaders();
    return {
      ...shaders,
      inject: {
        ...shaders.inject,
        'vs:DECKGL_FILTER_GL_POSITION':
          'position = vec4(geometry.uv * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);'
      }
    };
  }
}

const ivory = '#f7f3e5',
  gold = '#ffd18a',
  muted = '#a6bdc7';
const format = new Intl.NumberFormat('en-US');

function texture(width: number, height: number) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  return image.getContext('2d')!;
}

let ocean: HTMLCanvasElement | undefined;
function background() {
  if (!ocean) {
    const c = texture(800, 450);
    const g = c.createRadialGradient(520, 217, 17, 495, 225, 463);
    g.addColorStop(0, '#183e54');
    g.addColorStop(1, '#07131f');
    c.fillStyle = g;
    c.fillRect(0, 0, 800, 450);
    ocean = c.canvas;
  }
  return ocean;
}

export function reliefLegend(
  id: string,
  config: ReliefConfig,
  heights: number[],
  level: number,
  view: {width: number; height: number; zoom: number; latitude: number}
) {
  const aspect = view.width / view.height || 16 / 9;
  const props = {
    pickable: false,
    parameters: {depthCompare: 'always' as const, depthWriteEnabled: false}
  };
  const c = texture(1600, 900);
  // Preserve text proportions when the editor and the export differ in aspect.
  const sx = Math.min(1, 16 / 9 / aspect);
  const sy = Math.min(1, aspect / (16 / 9));
  c.scale(sx, sy);
  const width = 1600 / sx,
    height = 900 / sy;
  const fade = c.createLinearGradient(0, 0, 635, 0);
  fade.addColorStop(0, '#081420');
  fade.addColorStop(0.56, '#081420');
  fade.addColorStop(1, '#08142000');
  c.fillStyle = fade;
  c.fillRect(0, 0, 635, height);
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    color = ivory,
    font = 'Arial, sans-serif',
    max = 475
  ) {
    c.font = `${size}px ${font}`;
    c.fillStyle = color;
    c.fillText(value, x, y, max);
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  const title = config.reliefTitle.split('|');
  const serif = 'Georgia, serif';
  text(config.reliefHeader, 64, 65, 19, gold);
  text(title[0], 60, 181, 76, ivory, serif);
  text(title[1] || '', 60, 257, 76, ivory, serif);
  text(config.reliefSubtitle, 65, 311, 17, gold);
  rect(65, 351, 375, 1.5, '#375262');
  text('SIMULATED SEA LEVEL', 65, 411, 17, muted);
  text(format.format(level).replace('-', '−') + ' m', 61, 504, 74, gold, serif);
  text(format.format(exposedCount(heights, level)) + ' exposed hexagons', 65, 565, 23);
  const min = Math.min(-1000, Math.round((heights[0] ?? 0) / 1000) * 1000);
  const max = Math.max(1000, Math.round((heights[heights.length - 1] ?? 0) / 1000) * 1000);
  const progress = Math.max(0, Math.min(1, level / min));
  const captions = (config.reliefCaptions || '').split('|');
  text(captions[progress < 0.2 ? 0 : progress < 0.74 ? 1 : 2] || '', 65, 599, 22, '#ccd8da');
  const position = (m: number) => 65 + 345 * Math.min(1, Math.max(0, (m - min) / (max - min)));
  for (let i = 0; i < 345; i++)
    rect(65 + i, 686, 1.2, 13, 'rgb(' + reliefColor(min + (i * (max - min)) / 345).join(',') + ')');
  rect(position(level), 676, 2, 29, ivory);
  text(min / 1000 + ' km', 65, 731, 16, muted);
  text('0', position(0), 731, 16, muted);
  text('+' + max / 1000 + ' km', 354, 731, 16, muted);
  rect(64, height - 82, width - 128, 2, '#4e6774');
  rect(64, height - 82, (width - 128) * progress, 2, gold);
  text(config.reliefSource, 64, height - 45, 16, muted, 'Arial', width * 0.55);
  // Nominal horizontal map scale at the camera center in Web Mercator.
  const kmPerPixel =
    (40075.017 * Math.cos((view.latitude * Math.PI) / 180)) / (512 * 2 ** view.zoom);
  const target = (180 * kmPerPixel * view.width) / width;
  if (target > 0 && Number.isFinite(target)) {
    const step = 10 ** Math.floor(Math.log10(target));
    const km = step * (target >= 5 * step ? 5 : target >= 2 * step ? 2 : 1);
    const length = ((km / kmPerPixel) * width) / view.width;
    const x = width - 100 - length;
    rect(x, height - 138, length, 1.4, ivory);
    rect(x, height - 145, 1.4, 7, ivory);
    rect(x + length, height - 145, 1.4, 7, ivory);
    c.textAlign = 'center';
    text(
      km >= 1 ? format.format(km) + ' km' : format.format(km * 1000) + ' m',
      x + length / 2,
      height - 150,
      15,
      ivory,
      'monospace'
    );
  }
  c.textAlign = 'right';
  text(config.reliefCredit, width - 64, height - 45, 16, muted);
  text(config.reliefTag, width - 64, 65, 20, '#c1d1d2');
  return {
    background: new LegendLayer({
      ...props,
      id: id + '-ocean',
      bounds: [-1, -1, 1, 1],
      image: background()
    }),
    legend: new LegendLayer({...props, id: id + '-key', bounds: [-1, -1, 1, 1], image: c.canvas})
  };
}
