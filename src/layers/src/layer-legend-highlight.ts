// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Layer} from '@deck.gl/core';
import {LEGEND_FADE_FACTOR} from '@kepler.gl/constants';
import {TextLayer} from '@deck.gl/layers';
import {GeoArrowTextLayer} from '@kepler.gl/deckgl-arrow-layers';
import type {LegendRangeHighlight} from '@kepler.gl/types';
import type {KeplerTable} from '@kepler.gl/table';

type Row = {index: number};
type RowClassifier = LegendRangeHighlight['getRowClass'];
const rowClasses = new WeakMap<
  RowClassifier,
  {
    container: KeplerTable['dataContainer'];
    revision: number | undefined;
    classes: Uint32Array;
  }
>();

function cachedRowClass(classify: RowClassifier, dataset: KeplerTable) {
  const {dataContainer, dataRevision} = dataset;
  let cache = rowClasses.get(classify);
  if (
    !cache ||
    cache.container !== dataContainer ||
    cache.revision !== dataRevision ||
    cache.classes.length !== dataContainer.numRows()
  ) {
    cache = {
      container: dataContainer,
      revision: dataRevision,
      classes: new Uint32Array(dataContainer.numRows())
    };
    rowClasses.set(classify, cache);
  }
  const {classes} = cache;
  return (row: Row) => {
    if (!row) return -1;
    const index = row.index;
    if (!Number.isInteger(index) || index < 0 || index >= classes.length) return classify(row);
    // Zero is unvisited, one is the missing-value class.
    if (!classes[index]) classes[index] = classify(row) + 2;
    return classes[index] - 2;
  };
}

/** Apply focus to the final colors, including per-feature opacity, strokes and hover overlays. */
export function highlightLegendFeatures<T extends Layer>(
  rendered: T[],
  highlight: LegendRangeHighlight | undefined,
  dataset: KeplerTable,
  featureRow: (feature: any) => Row
): T[] {
  if (!highlight) return rendered;
  const {getRowClass, classIndex} = highlight;
  const classify = cachedRowClass(getRowClass, dataset);
  return rendered.map(layer => {
    const props = layer.props as Record<string, any>;
    const updates: Record<string, any> = {};
    const triggers = {...props.updateTriggers};
    const isLabel = layer instanceof TextLayer || layer instanceof GeoArrowTextLayer;
    // Label outlines and backgrounds can have their own colors. Hide the entire
    // label for a faded feature so those decorations cannot obscure a match.
    for (const key of isLabel ? ['getSize'] : ['getFillColor', 'getLineColor']) {
      const original = props[key];
      if (original == null) continue;
      updates[key] = (datum, info) => {
        const value = typeof original === 'function' ? original(datum, info) : original;
        const row = isLabel ? datum : featureRow(datum);
        if (classify(row) === classIndex || value == null) return value;
        return isLabel
          ? 0
          : [value[0], value[1], value[2], Math.round((value[3] ?? 255) * LEGEND_FADE_FACTOR)];
      };
      triggers[key] = {
        ...triggers[key],
        original,
        classIndex,
        getRowClass,
        revision: dataset.dataRevision
      };
    }
    return layer.clone({...updates, updateTriggers: triggers}) as T;
  });
}
