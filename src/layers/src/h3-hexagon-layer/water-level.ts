// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {originToDirectedEdges, getDirectedEdgeDestination, directedEdgeToBoundary} from 'h3-js';
import type {HexagonIdLayerData} from './h3-hexagon-layer';

type Edge = {
  land: HexagonIdLayerData;
  sea: HexagonIdLayerData;
  source: [number, number];
  target: [number, number];
};

// The reference coastline stays fixed as the animated threshold changes.
export function getShoreline(
  rows: HexagonIdLayerData[],
  read: (row: HexagonIdLayerData) => number
): Edge[] {
  const byId = new Map(rows.map(row => [row.id, row]));
  const coast: Edge[] = [];
  for (const [id, land] of byId) {
    if (read(land) < 0) continue;
    for (const edge of originToDirectedEdges(id)) {
      const other = byId.get(getDirectedEdgeDestination(edge));
      // No data at a crop boundary is not evidence of a coastline.
      if (other === undefined || read(other) >= 0) continue;
      const points = directedEdgeToBoundary(edge, true);
      for (let i = 1; i < points.length; i++)
        coast.push({land, sea: other, source: points[i - 1], target: points[i]});
    }
  }
  return coast;
}
