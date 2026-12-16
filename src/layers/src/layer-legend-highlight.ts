// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Layer} from '@deck.gl/core';
import {GeoJsonLayer, TextLayer} from '@deck.gl/layers';
import isEqual from 'es-toolkit/compat/isEqual';
import {weakMapMemoize} from 'reselect';
import {GeoArrowTextLayer} from '@kepler.gl/deckgl-arrow-layers';
import {LEGEND_FADE_FACTOR} from '@kepler.gl/constants';
import type {LegendRangeHighlight} from '@kepler.gl/types';
import type {KeplerTable} from '@kepler.gl/table';
import {isArrowTable} from '@kepler.gl/utils';

type Row = {index: number};
type RowClassifier = LegendRangeHighlight['getRowClass'];
type RenderOptions = {
  legendHighlight?: LegendRangeHighlight;
  dataset: KeplerTable;
  data?: {getRadius?: unknown};
};
const labelRow = (row: Row) => row;
const colorKeys = ['getFillColor', 'getLineColor', 'getColor', 'getSourceColor', 'getTargetColor'];

function createAccessors(classify: RowClassifier, dataset: KeplerTable) {
  const {dataContainer, dataRevision} = dataset;
  // Share classifications across ranges and draw passes. Zero means unvisited,
  // one is a missing value, and legend entries start at two.
  const classes = new Uint32Array(dataContainer.numRows());
  // Stable accessor references let GeoArrow reuse its batches while a range is pinned.
  const wrap = weakMapMemoize(
    (rowOf: (feature: any) => Row, original: any, key: string, selected: number) =>
      (datum: any, info: any) => {
        const value = typeof original === 'function' ? original(datum, info) : original;
        const row = rowOf(datum);
        const group = row ? (classes[row.index] ||= classify(row) + 2) : 1;
        if (group === selected + 2 || value == null) return value;
        // Hide the entire label, including its outline and padded background.
        if (key === 'getSize') return 0;
        const alpha =
          key === 'getBackgroundColor' ? 0 : Math.round((value[3] ?? 255) * LEGEND_FADE_FACTOR);
        return [value[0], value[1], value[2], alpha];
      }
  );
  const layouts = new Map<string, {sublayers: unknown; offset: unknown; offsetKey: unknown}>();
  return {dataContainer, dataRevision, classes, wrap, layouts};
}

const accessors = new WeakMap<RowClassifier, ReturnType<typeof createAccessors>>();

export function applyLegendDimming<T extends Layer>(
  rendered: T[],
  {legendHighlight, dataset, data}: RenderOptions,
  featureRow: (feature: any) => Row,
  hoveredCell?: Row
): T[] {
  if (!legendHighlight) return rendered;
  const {getRowClass, classIndex} = legendHighlight;
  let cache = accessors.get(getRowClass);
  if (
    !cache ||
    cache.dataContainer !== dataset.dataContainer ||
    cache.dataRevision !== dataset.dataRevision ||
    cache.classes.length !== dataset.dataContainer.numRows()
  ) {
    cache = createAccessors(getRowClass, dataset);
    accessors.set(getRowClass, cache);
  }
  const {wrap, layouts} = cache;
  return rendered.map(layer => {
    const props = layer.props as Record<string, any>;
    const label = layer instanceof TextLayer || layer instanceof GeoArrowTextLayer;
    // Cell layers synthesize a GeoJSON hover outline without the source index.
    const rowOf = label
      ? labelRow
      : hoveredCell && layer instanceof GeoJsonLayer
      ? () => hoveredCell
      : featureRow;
    const updates: Record<string, unknown> = {};
    // GeoArrow compares these options by identity. Keep equivalent layouts
    // stable so a pinned range reuses Line batches and text glyph positions.
    const sublayers = props._subLayerProps;
    if (sublayers && isArrowTable(props.data)) {
      const offset = props.getPixelOffset;
      const offsetKey =
        typeof offset === 'function'
          ? [data?.getRadius, props.updateTriggers.getPixelOffset]
          : offset;
      const prev = layouts.get(layer.id);
      if (prev && isEqual(prev.sublayers, sublayers) && isEqual(prev.offsetKey, offsetKey)) {
        updates._subLayerProps = prev.sublayers;
        if (label) updates.getPixelOffset = prev.offset;
      } else layouts.set(layer.id, {sublayers, offset, offsetKey});
    }
    const updateTriggers = {...props.updateTriggers};
    for (const key of label ? ['getSize', 'getBackgroundColor'] : colorKeys) {
      if (props[key] == null) continue;
      const accessor = wrap(rowOf, props[key], key, classIndex);
      updates[key] = accessor;
      updateTriggers[key] = {...updateTriggers[key], legend: accessor};
    }
    return layer.clone({...updates, updateTriggers}) as T;
  });
}
