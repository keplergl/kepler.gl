// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {latLngToCell, gridDisk, cellToLatLng} from 'h3-js';
import {buildRelief, exposedCount, reliefColor} from './relief';

const id = latLngToCell(20.38, -157.6, 7);
const rows = gridDisk(id, 1).map((id, index) => {
  const [lat, lon] = cellToLatLng(id);
  return {id, index, centroid: [lon, lat] as [number, number]};
});

test('zero is land and only observed land/seabed edges form the shoreline', () => {
  const relief = buildRelief(rows, cell => (cell.id === id ? 0 : -5000));
  expect(relief.coast).toHaveLength(6);
  expect(relief.heights).toEqual([-5000, -5000, -5000, -5000, -5000, -5000, 0]);
  expect(buildRelief(rows, () => 0).coast).toEqual([]);
  expect(buildRelief(rows, cell => (cell.id === id ? 10 : null)).coast).toEqual([]);
  expect(buildRelief(rows, () => NaN).cells).toEqual([]);
});

test('terrain colors interpolate, saturate and respond to the neighboring slope', () => {
  expect(reliefColor(-4500)).toEqual([18, 64, 88]);
  expect(reliefColor(0)).toEqual([115, 155, 87]);
  expect(reliefColor(9000, 42)).toEqual([255, 255, 223]);
  const terrain = buildRelief(rows, cell => (cell.centroid[0] - rows[0].centroid[0]) * 100000);
  expect(terrain.cells[0].color).not.toEqual(reliefColor(0));
});

test('counts are inclusive and seeking backwards does not depend on prior frames', () => {
  const heights = [-5000, -2500, -2500, 0, 4080];
  expect([0, -2500, -5000, -2500, 4081].map(level => exposedCount(heights, level))).toEqual([
    2, 4, 5, 4, 0
  ]);
  expect(exposedCount([], 0)).toBe(0);
});

test('flat colors and the zero contour can be disabled independently', () => {
  const elevation = (cell: {id: string}) => (cell.id === id ? 100 : -100);
  const flat = buildRelief(rows, elevation, false);
  expect(flat.cells.map(cell => cell.color)).toEqual(
    flat.cells.map(cell => reliefColor(cell.meters))
  );
  expect(flat.coast).toHaveLength(6);
  const shaded = buildRelief(rows, elevation, true, false);
  expect(shaded.coast).toHaveLength(0);
  expect(shaded.cells.map(cell => cell.color)).not.toEqual(flat.cells.map(cell => cell.color));
});
