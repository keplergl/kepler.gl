// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ScatterplotLayer} from '@deck.gl/layers';
import {GeoArrowScatterplotLayer} from '@kepler.gl/deckgl-arrow-layers';
import type {DataContainerInterface} from '@kepler.gl/utils';
import * as arrow from 'apache-arrow';

export function getDrawOrder(indices: number[], data: DataContainerInterface, fieldIdx: number) {
  // Read the column once per visible row. Keep 64-bit integers exact and draw
  // missing/non-finite values underneath every finite value.
  const keys = indices.map(index => {
    const value = data.valueAt(index, fieldIdx);
    return {index, value: typeof value === 'bigint' || Number.isFinite(value) ? value : -Infinity};
  });
  keys.sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
  return keys.map(row => row.index);
}

type OrderedPoint = {index: number; part?: number};

// deck.gl reserves zero in its 24-bit picking color for "no hit".
const MAX_PICKABLE_POINTS = 2 ** 24 - 1;

export function getOrderedArrowPointChunks(
  geometry: arrow.Vector,
  indices: number[],
  chunkSize = MAX_PICKABLE_POINTS
): OrderedPoint[][] {
  let chunk: OrderedPoint[] = [];
  const chunks = [chunk];
  const multiPoint = arrow.DataType.isList(geometry.type);

  function append(
    coords: {nullCount?: number; toArray(): ArrayLike<number>} | null,
    index: number,
    part?: number
  ) {
    // FixedSizeList.toArray() exposes the raw numbers, including zeros under
    // null bits. Struct rows expose null coordinate components in toArray().
    if (!coords || coords.nullCount) return;
    const position = coords.toArray();
    if (position.length < 2) return;
    for (let axis = 0; axis < position.length; axis++) {
      if (!Number.isFinite(position[axis])) return;
    }
    if (chunk.length === chunkSize) {
      chunk = [];
      chunks.push(chunk);
    }
    chunk.push(part === undefined ? {index} : {index, part});
  }

  for (const index of indices) {
    const row = geometry.get(index);
    if (multiPoint) {
      for (let part = 0; part < (row?.length ?? 0); part++) append(row.get(part), index, part);
    } else {
      append(row, index);
    }
  }
  return chunks;
}

function readPosition(geometry: arrow.Vector, point: OrderedPoint): number[] {
  const row = geometry.get(point.index);
  const coords = point.part === undefined ? row : row.get(point.part);
  return Array.from(coords.toArray());
}

export class PointGeoArrowLayer extends GeoArrowScatterplotLayer<{
  orderedPointChunks?: OrderedPoint[][];
}> {
  static layerName = 'PointGeoArrowLayer';

  renderLayers() {
    const {orderedPointChunks} = this.props;
    if (!orderedPointChunks) return super.renderLayers();
    return orderedPointChunks.map(
      (points, index) =>
        new ScatterplotLayer(
          this.getSubLayerProps({
            ...this.props,
            id: `ordered-${index}`,
            data: points,
            getPosition: (point: OrderedPoint) => readPosition(this.props.getPosition!, point)
          })
        )
    );
  }

  getPickingInfo(params: Parameters<GeoArrowScatterplotLayer['getPickingInfo']>[0]) {
    if (!this.props.orderedPointChunks) return super.getPickingInfo(params);
    const points = params.sourceLayer?.props.data;
    const point: OrderedPoint | undefined = Array.isArray(points)
      ? points[params.info.index]
      : undefined;
    if (!point) return params.info;
    return {
      ...params.info,
      index: point.index,
      object: this.props.data.get(point.index) ?? undefined,
      orderedPointPosition: readPosition(this.props.getPosition!, point)
    };
  }
}
