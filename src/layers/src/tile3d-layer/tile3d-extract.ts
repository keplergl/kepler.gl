// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getDistanceScales, lngLatToWorld, worldToLngLat} from '@math.gl/web-mercator';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {Feature, ProtoDatasetField} from '@kepler.gl/types';
import {isInPolygon} from '@kepler.gl/utils';

/** Stop copying once this many points are found, to keep the new dataset usable. */
export const TILE3D_EXTRACT_MAX_POINTS = 500000;

const POINT_CLOUD_TILE_TYPE = 'pointcloud';
// glTF/3D Tiles normalized unsigned shorts (quantized positions) map 0..65535 to 0..1.
const UNSIGNED_SHORT_MAX = 65535;
const UNSIGNED_BYTE_MAX = 255;

type TypedArrayLike = ArrayLike<number>;

type AttributeLike = TypedArrayLike | {value: TypedArrayLike; size?: number; normalized?: boolean};

export type Tile3DExtractTile = {
  type?: string;
  boundingBox?: number[][];
  content?: {
    pointCount?: number;
    cartographicOrigin?: ArrayLike<number>;
    modelMatrix?: ArrayLike<number>;
    constantRGBA?: ArrayLike<number> | null;
    attributes?: {
      positions?: AttributeLike | null;
      colors?: AttributeLike | null;
    };
  } | null;
};

export type Tile3DExtractResult = {
  kind: 'table';
  fields: ProtoDatasetField[];
  rows: (number | null)[][];
  rowCount: number;
  truncated: boolean;
};

function attributeValue(attribute?: AttributeLike | null): TypedArrayLike | null {
  if (!attribute) {
    return null;
  }
  return 'value' in attribute ? attribute.value : attribute;
}

function attributeSize(attribute: AttributeLike, fallback: number): number {
  return 'value' in attribute && attribute.size ? attribute.size : fallback;
}

function isNormalized(attribute: AttributeLike): boolean {
  return 'value' in attribute && Boolean(attribute.normalized);
}

function collectPositions(geometry: any, out: number[][]): void {
  if (!Array.isArray(geometry)) {
    return;
  }
  if (typeof geometry[0] === 'number') {
    out.push(geometry);
    return;
  }
  for (const child of geometry) {
    collectPositions(child, out);
  }
}

function featureBbox(feature: Feature): [number, number, number, number] | null {
  const positions: number[][] = [];
  collectPositions((feature?.geometry as any)?.coordinates, positions);
  if (!positions.length) {
    return null;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of positions) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return [minX, minY, maxX, maxY];
}

function tileOutsideBbox(tile: Tile3DExtractTile, bbox: [number, number, number, number]): boolean {
  let box: number[][] | undefined;
  try {
    box = tile.boundingBox;
  } catch {
    // loaders.gl computes boundingBox lazily and can throw for malformed volumes
    return false;
  }
  if (!box || box.length !== 2) {
    return false;
  }
  const [[west, south], [east, north]] = box;
  return east < bbox[0] || west > bbox[2] || north < bbox[1] || south > bbox[3];
}

function pointColor(
  colors: TypedArrayLike | null,
  colorSize: number,
  colorScale: number,
  constantRGBA: ArrayLike<number> | null | undefined,
  index: number
): [number, number, number] | null {
  if (colors && colors.length >= (index + 1) * colorSize) {
    const offset = index * colorSize;
    return [
      Math.round(colors[offset] * colorScale),
      Math.round(colors[offset + 1] * colorScale),
      Math.round(colors[offset + 2] * colorScale)
    ];
  }
  if (constantRGBA && constantRGBA.length >= 3) {
    return [constantRGBA[0], constantRGBA[1], constantRGBA[2]];
  }
  return null;
}

/**
 * Copy point cloud points from loaded 3D tiles that fall inside a drawn polygon.
 * Positions are converted the same way deck.gl renders point cloud tiles
 * (METER_OFFSETS from the tile's cartographic origin after its model matrix),
 * so extracted points line up with what is on the map. Mesh and glTF tiles are
 * skipped. Coverage is the currently selected tiles, not the full tileset.
 */
export function extractPointCloudInsideFeature(
  tiles: readonly Tile3DExtractTile[],
  feature: Feature | null,
  maxPoints = TILE3D_EXTRACT_MAX_POINTS
): Tile3DExtractResult | null {
  const bbox = feature ? featureBbox(feature) : null;
  if (!feature || !bbox) {
    return null;
  }

  const rows: (number | null)[][] = [];
  let hasColor = false;
  let truncated = false;

  for (const tile of tiles) {
    if (truncated) {
      break;
    }
    const content = tile?.content;
    const positionAttribute = content?.attributes?.positions;
    const positions = attributeValue(positionAttribute);
    const origin = content?.cartographicOrigin;
    if (
      tile?.type !== POINT_CLOUD_TILE_TYPE ||
      !positionAttribute ||
      !positions ||
      !origin ||
      tileOutsideBbox(tile, bbox)
    ) {
      continue;
    }

    const positionSize = attributeSize(positionAttribute, 3);
    const positionScale = isNormalized(positionAttribute) ? 1 / UNSIGNED_SHORT_MAX : 1;
    const colorAttribute = content?.attributes?.colors;
    const colors = attributeValue(colorAttribute);
    const colorSize = colorAttribute ? attributeSize(colorAttribute, 4) : 4;
    // Float colors are 0..1; byte colors are already 0..255.
    const colorScale =
      colors && !(colors instanceof Uint8Array || colors instanceof Uint8ClampedArray)
        ? UNSIGNED_BYTE_MAX
        : 1;

    const m = content?.modelMatrix;
    const [originLng, originLat, originZ = 0] = origin as number[];
    const {unitsPerMeter, unitsPerMeter2 = [0, 0, 0]} = getDistanceScales({
      longitude: originLng,
      latitude: originLat,
      highPrecision: true
    });
    const originWorld = lngLatToWorld([originLng, originLat]);
    const pointCount = content?.pointCount ?? Math.floor(positions.length / positionSize);

    for (let i = 0; i < pointCount; i++) {
      const offset = i * positionSize;
      const px = positions[offset] * positionScale;
      const py = positions[offset + 1] * positionScale;
      const pz = positions[offset + 2] * positionScale;
      // Column-major Matrix4, same as math.gl / deck.gl modelMatrix.
      const x = m ? m[0] * px + m[4] * py + m[8] * pz + m[12] : px;
      const y = m ? m[1] * px + m[5] * py + m[9] * pz + m[13] : py;
      const z = m ? m[2] * px + m[6] * py + m[10] * pz + m[14] : pz;

      const [lng, lat] = worldToLngLat([
        originWorld[0] + x * (unitsPerMeter[0] + unitsPerMeter2[0] * y),
        originWorld[1] + y * (unitsPerMeter[1] + unitsPerMeter2[1] * y)
      ]);
      if (lng < bbox[0] || lng > bbox[2] || lat < bbox[1] || lat > bbox[3]) {
        continue;
      }
      if (!isInPolygon([lng, lat], feature)) {
        continue;
      }
      if (rows.length >= maxPoints) {
        truncated = true;
        break;
      }

      const color = pointColor(colors, colorSize, colorScale, content?.constantRGBA, i);
      hasColor = hasColor || Boolean(color);
      rows.push([lng, lat, originZ + z, ...(color || [null, null, null])]);
    }
  }

  const fields: ProtoDatasetField[] = [
    {name: 'longitude', type: ALL_FIELD_TYPES.real},
    {name: 'latitude', type: ALL_FIELD_TYPES.real},
    {name: 'altitude', type: ALL_FIELD_TYPES.real}
  ];
  if (hasColor) {
    fields.push(
      {name: 'red', type: ALL_FIELD_TYPES.integer},
      {name: 'green', type: ALL_FIELD_TYPES.integer},
      {name: 'blue', type: ALL_FIELD_TYPES.integer}
    );
  }

  return {
    kind: 'table',
    fields,
    rows: hasColor ? rows : rows.map(row => row.slice(0, fields.length)),
    rowCount: rows.length,
    truncated
  };
}
