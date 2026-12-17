// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {gridDisk} from 'h3-js';
import type {HexagonIdLayerData} from './h3-hexagon-layer';

// Cache the local gradient, independent of light direction, colors and camera position.
export function h3Gradients(
  rows: HexagonIdLayerData[],
  read: (cell: HexagonIdLayerData) => unknown
) {
  const cells = new Map<string, {cell: HexagonIdLayerData; value: number}>();
  for (const cell of rows) {
    const value = read(cell);
    if (typeof value === 'number' && Number.isFinite(value)) cells.set(cell.id, {cell, value});
  }
  const slopes = new Map<string, [number, number]>();
  for (const [id, {cell, value}] of cells) {
    const [lon, lat] = cell.centroid;
    let east = 0,
      north = 0,
      distance = 0;
    for (const key of gridDisk(id, 1)) {
      const n = cells.get(key);
      if (!n || key === id) continue;
      const dx =
        (((n.cell.centroid[0] - lon + 540) % 360) - 180) * 111320 * Math.cos((lat * Math.PI) / 180);
      const dy = (n.cell.centroid[1] - lat) * 111120;
      east += (n.value - value) * dx;
      north += (n.value - value) * dy;
      distance += dx * dx + dy * dy;
    }
    if (distance) slopes.set(id, [east / distance, north / distance]);
  }
  return slopes;
}
