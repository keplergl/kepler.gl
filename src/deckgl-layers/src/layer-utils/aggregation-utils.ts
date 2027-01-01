// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ascending} from 'd3-array';

import type {AggregatedBin, ColorMap} from '@kepler.gl/types';
import {naturalBreaks} from '@kepler.gl/utils';
import {appendAggregationCountLabels} from './aggregation-count-labels';

type JenksColorMapCache = {
  source: Float32Array;
  k: number;
  breaks: number[];
  colorMap: ColorMap;
};

function getJenksColorMap(values: number[], k: number): {breaks: number[]; colorMap: ColorMap} {
  const breaks = naturalBreaks(values, k);
  // classifyBinsByCustomBreaks only reads numeric thresholds from colorMap.
  const colorMap: ColorMap = [
    ...breaks.map(threshold => [threshold, '#000000'] as [number, string]),
    [null, '#000000']
  ];
  return {breaks, colorMap};
}

function resolveJenksColorMapCache(
  source: Float32Array,
  binCount: number,
  k: number,
  cached?: JenksColorMapCache | null
): JenksColorMapCache {
  if (cached && cached.source === source && cached.k === k) {
    return cached;
  }
  const values = Array.from(source.subarray(0, binCount)).filter(Number.isFinite) as number[];
  const {breaks, colorMap} = getJenksColorMap(values, k);
  return {source, k, breaks, colorMap};
}

/**
 * Build a Record<index, AggregatedBin> from the raw Float32Array of per-bin
 * aggregated values returned by deck.gl 9's CPUAggregator/WebGLAggregator.
 * The resulting map is compatible with the format kepler.gl expects for
 * histogram rendering and color-scale selector.
 */
export function buildAggregatedBinMap(
  binValues: ArrayLike<number>,
  binCount: number,
  aggregator?: any
): Record<number, AggregatedBin> {
  const bins: Record<number, AggregatedBin> = {};
  for (let i = 0; i < binCount; i++) {
    const bin = aggregator?.getBin?.(i);
    // The aggregator returns the category itself, and binValues only its index.
    bins[i] = {i, value: bin?.value?.[0] ?? binValues[i], counts: bin?.count ?? 0};
  }
  return bins;
}

/**
 * Classify raw per-bin aggregated values into break indices according to
 * a custom colorMap, and patch the deck.gl internal `state.colors` so the
 * GPU shader renders the correct color for each bin.
 *
 * Custom breaks define thresholds [t0, t1, …, t_{N-2}] for N colors:
 *   color 0: value < t0
 *   color i: t_{i-1} <= value < t_i
 *   color N-1: value >= t_{N-2}
 *
 * We replace the values in `state.colors.attribute` / `state.colors.input`
 * with integer break indices [0 … N-1].  Combined with `colorScaleType: 'quantize'`
 * and `colorDomain: [0, N-1]`, the shader's linear interpolation maps each index
 * to the correct color texture pixel.
 *
 * `rawValues` must be the original aggregated values (not previously classified).
 */
export function classifyBinsByCustomBreaks(
  stateColors: any,
  binCount: number,
  colorMap: ColorMap,
  rawValues: Float32Array
): void {
  if (!rawValues || binCount === 0) return;

  const thresholds: number[] = [];
  for (const entry of colorMap) {
    if (typeof entry[0] === 'number' && Number.isFinite(entry[0])) {
      thresholds.push(entry[0]);
    }
  }
  thresholds.sort((a, b) => a - b);

  const numColors = colorMap.length;
  const classified = new Float32Array(rawValues.length);
  for (let i = 0; i < binCount; i++) {
    const v = rawValues[i];
    if (!Number.isFinite(v)) {
      classified[i] = NaN;
      continue;
    }
    let idx = numColors - 1;
    for (let t = 0; t < thresholds.length; t++) {
      if (v < thresholds[t]) {
        idx = t;
        break;
      }
    }
    classified[i] = idx;
  }
  for (let i = binCount; i < classified.length; i++) {
    classified[i] = NaN;
  }

  const classifiedAttr = {value: classified, type: 'float32', size: 1};
  stateColors.input = classifiedAttr;
  stateColors.attribute = classifiedAttr;
}

/**
 * Find the category of every bin. Returns the sorted categories, which is the domain of an
 * ordinal scale, and the position of each bin in that domain (NaN for an empty bin).
 * Bin values are typed as numbers, but the mode of a text field is text.
 */
function getOrdinalBins(aggregatedBins: Record<number, AggregatedBin>): {
  domain: number[];
  positions: Float32Array;
} {
  const values = Object.values(aggregatedBins).map(bin => bin.value);
  // An emptied bin has the value NaN.
  const isEmpty = (value: unknown) => typeof value === 'number' && !Number.isFinite(value);
  const domain = [...new Set(values.filter(value => !isEmpty(value)))].sort(ascending);
  const positionByValue = new Map(domain.map((value, position) => [value, position]));
  return {domain, positions: Float32Array.from(values, v => positionByValue.get(v) ?? NaN)};
}

/**
 * Give each category its own color, and start over when there are more categories than colors.
 * d3.scaleOrdinal, which draws the legend, does the same. deck.gl's ordinal scale instead
 * stretches the categories over the whole palette.
 */
function classifyOrdinalBins(stateColors: any, positions: Float32Array, numColors: number): void {
  const attribute = {
    value: positions.map(position => position % numColors),
    type: 'float32',
    size: 1
  };
  stateColors.input = attribute;
  stateColors.attribute = attribute;
}

// ---------------------------------------------------------------------------
// Shared _onAggregationUpdate / renderLayers logic for ScaleEnhanced* layers
// ---------------------------------------------------------------------------
//
// deck.gl 9's _onAggregationUpdate is private and its onSetColorDomain
// callback only provides [min, max].  That is sufficient for quantize/linear
// scales but d3.scaleQuantile needs the *full sorted array* of bin values to
// compute correct break points — without it the legend labels are wrong
// (see https://github.com/keplergl/kepler.gl/issues/3381).
//
// deck.gl does not expose a public hook for post-aggregation data, and props
// are Object.freeze()'d so we cannot suppress the parent's callback.  Instead
// we let the parent fire its [min, max] call, then immediately fire a second
// enriched call with per-bin values (aggregatedBins) and, for quantile scale,
// the full sorted domain.  The second call overwrites the first downstream in
// _onLayerSetDomain.
//
// This can be removed once deck.gl exposes a richer post-aggregation callback
// or makes _onAggregationUpdate / AttributeWithScale part of the public API.

/**
 * Enriched _onAggregationUpdate implementation shared by ScaleEnhancedHexagonLayer
 * and ScaleEnhancedGridLayer.
 *
 * @param layer       The enhanced layer instance (`this`)
 * @param ParentClass The deck.gl parent class (HexagonLayer or GridLayer)
 * @param channel     The aggregation channel index passed by deck.gl
 */
export function enrichedAggregationUpdate(layer: any, ParentClass: any, channel: number): void {
  (ParentClass.prototype as any)._onAggregationUpdate.call(layer, {channel});

  if (channel !== 0) return;

  const props = layer.getCurrentLayer().props;
  const {aggregator} = layer.state;
  const result = aggregator.getResult(0);
  const binValues = result?.value as Float32Array | undefined;
  if (!binValues || aggregator.binCount <= 0) return;

  let rawColorBinValues = Float32Array.from(binValues.subarray(0, aggregator.binCount));
  const domain = aggregator.getResultDomain(0);
  const aggregatedBins = buildAggregatedBinMap(binValues, aggregator.binCount, aggregator);

  if (props.colorMap) {
    classifyBinsByCustomBreaks(layer.state.colors, aggregator.binCount, props.colorMap, binValues);
  }

  let enrichedDomain = domain;
  let jenksColorMapCache: JenksColorMapCache | null = null;
  if (props.ordinalScale) {
    const ordinalBins = getOrdinalBins(aggregatedBins);
    enrichedDomain = ordinalBins.domain;
    // The colors follow the category positions, also when the palette changes later.
    rawColorBinValues = ordinalBins.positions;
    classifyOrdinalBins(layer.state.colors, rawColorBinValues, props.colorRange.length);
  } else if (props.colorScaleType === 'quantile') {
    enrichedDomain = Array.from(binValues)
      .slice(0, aggregator.binCount)
      .filter(Number.isFinite)
      .sort((a: number, b: number) => a - b);
  } else if (props.jenksScale) {
    const k = Array.isArray(props.colorRange) ? props.colorRange.length : 0;
    jenksColorMapCache = resolveJenksColorMapCache(rawColorBinValues, aggregator.binCount, k, null);
    classifyBinsByCustomBreaks(
      layer.state.colors,
      aggregator.binCount,
      jenksColorMapCache.colorMap,
      binValues
    );
    enrichedDomain = jenksColorMapCache.breaks;
  }

  layer.setState({
    rawColorBinValues,
    jenksColorMapCache
  });
  props.onSetColorDomain?.({domain: enrichedDomain, aggregatedBins});
}

/**
 * Shared renderLayers() wrapper that re-classifies bins when custom colorMap
 * or Jenks class count changes between renders without a full re-aggregation.
 * Jenks breaks are reused from `jenksColorMapCache` until the bin values or
 * palette size change.
 *
 * @param layer       The enhanced layer instance (`this`)
 * @param ParentClass The deck.gl parent class (HexagonLayer or GridLayer)
 * @returns The sublayers returned by the parent's renderLayers()
 */
export function enrichedRenderLayers(layer: any, ParentClass: any): any {
  const props = layer.getCurrentLayer().props;
  const {colors, rawColorBinValues, aggregator, jenksColorMapCache} = layer.state;
  if (colors && rawColorBinValues && aggregator?.binCount > 0) {
    if (props.ordinalScale) {
      classifyOrdinalBins(colors, rawColorBinValues, props.colorRange.length);
    } else if (props.colorMap) {
      classifyBinsByCustomBreaks(colors, aggregator.binCount, props.colorMap, rawColorBinValues);
    } else if (props.jenksScale) {
      const k = Array.isArray(props.colorRange) ? props.colorRange.length : 0;
      const cache = resolveJenksColorMapCache(
        rawColorBinValues,
        aggregator.binCount,
        k,
        jenksColorMapCache
      );
      // Assign on state directly: setState during renderLayers would retrigger rendering.
      if (cache !== jenksColorMapCache) {
        layer.state.jenksColorMapCache = cache;
      }
      classifyBinsByCustomBreaks(colors, aggregator.binCount, cache.colorMap, rawColorBinValues);
    }
  }
  const rendered = (ParentClass.prototype as any).renderLayers.call(layer);
  const layers = appendAggregationCountLabels(layer, ParentClass.layerName, rendered);
  return props._projectGlobeSubLayers ? props._projectGlobeSubLayers(layers) : layers;
}
