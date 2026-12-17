// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {latLngToCell, gridDisk, cellToLatLng} from 'h3-js';
import {getWaterCells} from './water-level';

const id = latLngToCell(20.38, -157.6, 7);
const rows = gridDisk(id, 1).map((id, index) => {
  const [lat, lon] = cellToLatLng(id);
  return {id, index, centroid: [lon, lat] as [number, number]};
});

test('only observed crossings of zero form the present-day coast', () => {
  const elevation = cell => (cell.id === id ? 0 : -5000);
  expect(getWaterCells(rows, elevation, true).coast).toHaveLength(6);
  expect(getWaterCells(rows, elevation, false).coast).toEqual([]);
  expect(getWaterCells(rows, () => 0, true).coast).toEqual([]);
  expect(getWaterCells(rows, cell => (cell.id === id ? 10 : null), true).coast).toEqual([]);
  expect(getWaterCells(rows, () => NaN, true).cells).toEqual([]);
});
