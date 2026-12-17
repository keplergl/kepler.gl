// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  gridDisk,
  originToDirectedEdges,
  getDirectedEdgeDestination,
  directedEdgeToBoundary
} from 'h3-js';
import type {RGBColor, VisConfigBoolean, VisConfigInput, VisConfigNumber} from '@kepler.gl/types';
import type {HexagonIdLayerData} from './h3-hexagon-layer';

function caption(property: string, label: string): VisConfigInput {
  return {type: 'input', defaultValue: '', label, group: 'display', property};
}

export const reliefSettings = {
  shadedRelief: {
    type: 'boolean',
    defaultValue: false,
    label: 'Shaded relief',
    group: 'height',
    property: 'shadedRelief'
  } as VisConfigBoolean,
  waterLevel: {
    type: 'number',
    defaultValue: 0,
    label: 'Water level (m)',
    isRanged: false,
    range: [-12000, 10000],
    step: 1,
    group: 'height',
    property: 'waterLevel'
  } as VisConfigNumber,
  reliefHeader: caption('reliefHeader', 'Header'),
  reliefTag: caption('reliefTag', 'Tag'),
  reliefCaptions: caption('reliefCaptions', 'Drawdown captions'),
  reliefTitle: caption('reliefTitle', 'Relief title'),
  reliefSubtitle: caption('reliefSubtitle', 'Region'),
  reliefSource: caption('reliefSource', 'Source'),
  reliefCredit: caption('reliefCredit', 'Credit')
};

export type ReliefConfig = {
  [K in keyof typeof reliefSettings]: NonNullable<(typeof reliefSettings)[K]['defaultValue']>;
};

// Signed meters. Use separate ocean and land ramps so the zero contour stays visible.
const ramp = [
  [15, 51, 76],
  [20, 76, 100],
  [28, 110, 129],
  [54, 147, 152],
  [131, 193, 178],
  [176, 212, 169],
  [115, 155, 87],
  [191, 177, 109],
  [206, 133, 80],
  [250, 226, 181]
];
export function reliefColor(meters: number, shade = 0): RGBColor {
  const stop = meters < 0 ? Math.max(0, 5 + meters / 1000) : Math.min(9, 6 + meters / 1250);
  const i = Math.min(8, Math.floor(stop));
  return ramp[i].map((v, j) =>
    Math.min(255, Math.max(0, Math.round(v + (ramp[i + 1][j] - v) * (stop - i) + shade)))
  ) as RGBColor;
}

type Sample = HexagonIdLayerData & {meters: number; color: RGBColor};
type Edge = {source: [number, number]; target: [number, number]};

export function buildRelief(
  rows: HexagonIdLayerData[],
  read: (row: HexagonIdLayerData) => unknown
) {
  const cells: Sample[] = [];
  const byId = new Map<string, Sample>();
  for (const row of rows) {
    const meters = read(row);
    if (typeof meters !== 'number' || !Number.isFinite(meters)) continue;
    const cell: Sample = {...row, meters, color: [0, 0, 0]};
    cells.push(cell);
    byId.set(row.id, cell);
  }
  const coast: Edge[] = [];
  for (const cell of cells) {
    const {id, meters, centroid} = cell;
    const [lon, lat] = centroid;
    let slope = 0,
      distance = 0;
    for (const neighbor of gridDisk(id, 1)) {
      const n = byId.get(neighbor);
      if (!n || neighbor === id) continue;
      const dx =
        (((n.centroid[0] - lon + 540) % 360) - 180) * 111320 * Math.cos((lat * Math.PI) / 180);
      const dy = (lat - n.centroid[1]) * 111120;
      slope += (n.meters - meters) * (dx + dy * 0.65);
      distance += dx * dx + dy * dy;
    }
    const shade = distance ? Math.max(-45, Math.min(42, Math.trunc((275 * slope) / distance))) : 0;
    cell.color = reliefColor(meters, shade);
    if (meters < 0) continue;
    for (const edge of originToDirectedEdges(id)) {
      const other = byId.get(getDirectedEdgeDestination(edge));
      // No data at a crop boundary is not evidence of a coastline.
      if (!other || other.meters >= 0) continue;
      const points = directedEdgeToBoundary(edge, true);
      for (let i = 1; i < points.length; i++)
        coast.push({source: points[i - 1], target: points[i]});
    }
  }
  const heights = cells.map(c => c.meters).sort((a, b) => a - b);
  return {cells, coast, heights};
}

export function exposedCount(heights: number[], level: number) {
  let low = 0,
    high = heights.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (heights[mid] < level) low = mid + 1;
    else high = mid;
  }
  return heights.length - low;
}
