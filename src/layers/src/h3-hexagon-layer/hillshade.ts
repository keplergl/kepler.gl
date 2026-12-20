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
    if (typeof value === 'number' && Number.isFinite(value)) {
      // gridDisk returns lowercase IDs. The renderer looks up the original row ID.
      const id = typeof cell.id === 'string' ? cell.id.toLowerCase() : cell.id;
      cells.set(id, {cell, value});
    }
  }
  const slopes = new Map<string, [number, number]>();
  for (const [id, {cell, value}] of cells) {
    const [lon, lat] = cell.centroid;
    let neighbors = 0,
      east = 0,
      north = 0,
      distance = 0;
    for (const key of gridDisk(id, 1)) {
      const n = cells.get(key);
      if (!n || key === id) continue;
      neighbors++;
      const dx =
        (((n.cell.centroid[0] - lon + 540) % 360) - 180) * 111320 * Math.cos((lat * Math.PI) / 180);
      const dy = (n.cell.centroid[1] - lat) * 111120;
      east += (n.value - value) * dx;
      north += (n.value - value) * dy;
      distance += dx * dx + dy * dy;
    }
    // gridDisk only supplies same-resolution neighbors. Avoid inferring relief
    // from an isolated pair or a narrow strip of samples.
    if (neighbors >= 3 && distance) slopes.set(cell.id, [east / distance, north / distance]);
  }
  return slopes;
}

// Clockwise from true north. Facing the light brightens a slope.
export function hillshadeColor(azimuth: number, intensity: number) {
  const angle = (azimuth * Math.PI) / 180;
  const x = -Math.sin(angle) * intensity;
  const y = -Math.cos(angle) * intensity;
  return (color: number[], slope?: [number, number]) => {
    if (!slope || !color || !intensity) return color;
    const offset = Math.round(350 * (x * slope[0] + y * slope[1]));
    if (!offset) return color;
    const shift = Math.min(45, Math.max(-45, offset));
    return color.map((v, i) => (i < 3 ? Math.max(0, Math.min(255, v + shift)) : v));
  };
}
