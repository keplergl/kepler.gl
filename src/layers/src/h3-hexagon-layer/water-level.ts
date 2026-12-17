// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {originToDirectedEdges, getDirectedEdgeDestination, directedEdgeToBoundary} from 'h3-js';
import type {HexagonIdLayerData} from './h3-hexagon-layer';

type Edge = {source: [number, number]; target: [number, number]};

export function getWaterCells(
  rows: HexagonIdLayerData[],
  read: (row: HexagonIdLayerData) => unknown,
  shoreline: boolean
) {
  const cells: (HexagonIdLayerData & {meters: number})[] = [];
  const byId = new Map<string, number>();
  for (const row of rows) {
    const meters = read(row);
    if (typeof meters !== 'number' || !Number.isFinite(meters)) continue;
    cells.push({...row, meters});
    if (shoreline) byId.set(row.id, meters);
  }
  const coast: Edge[] = [];
  if (shoreline)
    for (const {id, meters} of cells) {
      if (meters < 0) continue;
      for (const edge of originToDirectedEdges(id)) {
        const other = byId.get(getDirectedEdgeDestination(edge));
        // No data at a crop boundary is not evidence of a coastline.
        if (other === undefined || other >= 0) continue;
        const points = directedEdgeToBoundary(edge, true);
        for (let i = 1; i < points.length; i++)
          coast.push({source: points[i - 1], target: points[i]});
      }
    }
  return {cells, coast};
}
