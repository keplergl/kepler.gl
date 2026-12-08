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

export function getOrderedArrowPoints(geometry: arrow.Vector, indices: number[]): OrderedPoint[] {
  if (!arrow.DataType.isList(geometry.type)) return indices.map(index => ({index}));
  const points: OrderedPoint[] = [];
  for (const index of indices) {
    const count = geometry.get(index)?.length ?? 0;
    for (let part = 0; part < count; part++) points.push({index, part});
  }
  return points;
}

function readPosition(geometry: arrow.Vector, point: OrderedPoint): number[] {
  const row = geometry.get(point.index);
  const coords = point.part === undefined ? row : row?.get(point.part);
  const position = coords?.toArray();
  return position && position.every(Number.isFinite) ? Array.from(position) : [NaN, NaN, 0];
}

// Keep the binary batch renderer and its picking contract when ordering is off.
// Ordered instances from all batches must share a draw call to overlap correctly.
export class PointGeoArrowLayer extends GeoArrowScatterplotLayer<{orderedPoints?: OrderedPoint[]}> {
  static layerName = 'PointGeoArrowLayer';

  renderLayers() {
    const {orderedPoints} = this.props;
    if (!orderedPoints) return super.renderLayers();
    return new ScatterplotLayer(
      this.getSubLayerProps({
        ...this.props,
        id: 'ordered',
        data: orderedPoints,
        getPosition: (point: OrderedPoint) => readPosition(this.props.getPosition!, point)
      })
    );
  }

  getPickingInfo(params: Parameters<GeoArrowScatterplotLayer['getPickingInfo']>[0]) {
    if (!this.props.orderedPoints) return super.getPickingInfo(params);
    const point = this.props.orderedPoints[params.info.index];
    if (!point) return params.info;
    return {
      ...params.info,
      index: point.index,
      object: this.props.data.get(point.index) ?? undefined,
      orderedPointPosition: readPosition(this.props.getPosition!, point)
    };
  }
}
