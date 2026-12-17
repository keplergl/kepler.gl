// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {latLngToCell, gridDisk, cellToLatLng} from 'h3-js';
import {h3Gradients} from './hillshade';
import {hillshadeColor} from '../layer-color-utils';

const id = latLngToCell(20.38, -157.6, 7);
const rows = gridDisk(id, 1).map((id, index) => {
  const [lat, lon] = cellToLatLng(id);
  return {id, index, centroid: [lon, lat] as [number, number]};
});

test('opposite lights reverse a slope without changing alpha or the source color', () => {
  const slope = h3Gradients(rows, row => (row.centroid[0] - rows[0].centroid[0]) * 100000).get(id);
  const original = [50, 120, 230, 80];
  expect(hillshadeColor(90, 1)(original, slope)).toEqual([5, 75, 185, 80]);
  expect(hillshadeColor(270, 1)(original, slope)).toEqual([95, 165, 255, 80]);
  expect(hillshadeColor(90, 0)(original, slope)).toEqual([50, 120, 230, 80]);
});
test('flat, missing and isolated samples keep the original fill', () => {
  const shade = hillshadeColor(315, 1);
  for (const read of [() => 0, () => NaN, cell => (cell.id === id ? 1 : null)]) {
    expect(shade([11, 42, 75], h3Gradients(rows, read).get(id))).toEqual([11, 42, 75]);
  }
});
