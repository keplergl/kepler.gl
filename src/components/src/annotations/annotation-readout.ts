// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  Annotation,
  AnnotationReadout,
  AnimationConfig,
  Filter,
  TimeRangeFilter
} from '@kepler.gl/types';
import {AnnotationKind} from '@kepler.gl/constants';
import {copyTable, Datasets, KeplerTable} from '@kepler.gl/table';
import {
  mergePolygonLayerIndexes,
  datetimeFormatter,
  getAnimatedVisibility,
  getLayerAnimatedConfig,
  shouldApplyFilter
} from '@kepler.gl/utils';
import type {Layer} from '@kepler.gl/layers';

import {getDataTimeSettings} from '../animation/data-time';

type ReadoutContext = {
  animationConfig?: Partial<AnimationConfig>;
  filters?: Filter[];
  datasets?: Datasets;
  layers?: Layer[];
};

const EMPTY_FILTERS: Filter[] = [];
const EMPTY_LAYERS: Layer[] = [];
const number = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
const integer = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
function displayValue(value: number, style: Extract<AnnotationReadout, {type: 'count' | 'range'}>) {
  const text =
    style.format === 'integer'
      ? integer.format(Math.round(value) || 0).replace('-', '−')
      : style.type === 'count'
      ? String(value)
      : number.format(value);
  return text + (style.suffix ?? '');
}
const formats = {
  number,
  percent: new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 2}),
  usd: new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'})
};
type Summary = {sum: number; min: number; max: number; n: number; sorted?: number[]};
const summaries = new WeakMap<
  number[],
  {
    container: KeplerTable['dataContainer'];
    revision: number;
    fields: Map<KeplerTable['fields'][number], Summary>;
  }
>();
function summarize(table: KeplerTable, rows: number[], name: string, threshold: boolean) {
  const field = table.fields.find(
    f => f.name === name && (f.type === 'integer' || f.type === 'real')
  );
  if (!field) return;
  let cached = summaries.get(rows);
  if (
    !cached ||
    cached.container !== table.dataContainer ||
    cached.revision !== table.dataRevision
  ) {
    cached = {container: table.dataContainer, revision: table.dataRevision, fields: new Map()};
    summaries.set(rows, cached);
  }
  const previous = cached.fields.get(field);
  if (previous && (!threshold || previous.sorted)) return previous;
  const stats: Summary = {
    sum: 0,
    min: Infinity,
    max: -Infinity,
    n: 0,
    sorted: threshold ? [] : undefined
  };
  for (const i of rows) {
    const value = field.valueAccessor({index: i});
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    stats.n++;
    stats.sum += value;
    stats.min = Math.min(stats.min, value);
    stats.max = Math.max(stats.max, value);
    stats.sorted?.push(value);
  }
  stats.sorted?.sort((a, b) => a - b);
  cached.fields.set(field, stats);
  return stats;
}

function countAtLeast(sorted: number[], value: number) {
  let a = 0,
    b = sorted.length;
  while (a < b) {
    const m = (a + b) >>> 1;
    if (sorted[m] < value) a = m + 1;
    else b = m;
  }
  return sorted.length - a;
}

const counts = new WeakMap<
  KeplerTable,
  {
    filters: Filter[];
    layers: Layer[];
    revision: number;
    rows: number[];
    byLayer?: Record<string, number[]>;
    base?: number[];
  }
>();

/** Resolve against the current data frame, never the elapsed camera-tour clock. */
export function getAnnotationReadoutValues(
  annotations: Annotation[],
  {
    animationConfig,
    filters: savedFilters = EMPTY_FILTERS,
    datasets = {},
    layers = EMPTY_LAYERS
  }: ReadoutContext = {},
  animationTimeMs?: number | null
): Record<string, string> {
  const {tripTime, changedFilters} = getDataTimeSettings(
    {animationConfig, filters: savedFilters, layers},
    animationTimeMs
  );
  const filters = changedFilters.size
    ? savedFilters.map(filter => changedFilters.get(filter.id) ?? filter)
    : savedFilters;
  const timeFilters = filters.filter(
    (filter): filter is TimeRangeFilter => filter.enabled !== false && filter.type === 'timeRange'
  );
  const timeFilter =
    timeFilters.find(filter => filter.isAnimating) ||
    timeFilters.find(filter => filter.view === 'enlarged' || filter.view === 'minified') ||
    timeFilters[0];
  const time = timeFilter
    ? timeFilter.value?.[timeFilter.syncedWithLayerTimeline ? timeFilter.syncTimelineMode ?? 1 : 1]
    : tripTime ?? animationConfig?.currentTime;
  const values: Record<string, string> = Object.create(null);
  for (const annotation of annotations) {
    if (
      !getAnimatedVisibility(annotation, animationTimeMs) ||
      (annotation.kind === AnnotationKind.RULER && !annotation.showCustomText) ||
      !annotation.readout
    ) {
      continue;
    }
    const {readout} = annotation;
    if (readout.type === 'progress') {
      const elapsed = animationTimeMs ?? 0;
      values[annotation.id] =
        Math.round(100 * Math.min(1, Math.max(0, elapsed / readout.durationMs))) + '%';
    } else if (readout.type === 'range') {
      const filter = filters.find(f => f.id === readout.filterId);
      const value =
        filter?.type === 'range' && filter.enabled !== false
          ? filter.value?.[readout.property === 'rangeMin' ? 0 : 1]
          : undefined;
      values[annotation.id] =
        typeof value === 'number' && Number.isFinite(value) ? displayValue(value, readout) : '—';
    } else if (readout.type === 'time') {
      values[annotation.id] =
        typeof time === 'number' && Number.isFinite(time) && Math.abs(time) <= 8.64e15
          ? datetimeFormatter()(readout.format || 'YYYY-MM-DD')(time)
          : '—';
    } else {
      const layer =
        readout.type === 'layer' ? layers.find(l => l.id === readout.layerId) : undefined;
      const dataId = readout.type === 'layer' ? layer?.config.dataId : readout.dataId;
      const table =
        dataId && Object.prototype.hasOwnProperty.call(datasets, dataId)
          ? datasets[dataId]
          : undefined;
      if (!table || table.disableDataOperation) {
        values[annotation.id] = '—';
        continue;
      }
      values[annotation.id] = '—';
      const metric =
        readout.type === 'layer'
          ? layer?.getPresentationMetrics?.().find(m => m.id === readout.metric)
          : undefined;
      const property =
        layer && metric
          ? getLayerAnimatedConfig(layer, animationTimeMs).visConfig?.[metric.property] ??
            layer.config.visConfig[metric.property]
          : undefined;
      if (readout.type === 'layer') {
        if (!metric || typeof property !== 'number' || !Number.isFinite(property)) continue;
        if (!metric.thresholdField) {
          values[annotation.id] = number.format(property) + (metric.unit ? ' ' + metric.unit : '');
          continue;
        }
      }
      const datasetFilters = filters.filter(filter => shouldApplyFilter(filter, table.id));
      let cached = counts.get(table);
      const all = readout.type === 'aggregate' && readout.scope === 'all';
      if (
        !all &&
        (!cached ||
          cached.filters.length !== datasetFilters.length ||
          datasetFilters.some((filter, index) => filter !== cached?.filters[index]) ||
          cached.layers !== layers ||
          cached.revision !== table.dataRevision)
      ) {
        // CPU evaluation includes GPU time/range filters and polygon visibility.
        // Copy first: reading captions must not mutate the Redux dataset cache.
        const copy = copyTable(table);
        // A projected time window can differ from the editor's CPU selection.
        // Keep polygon indexes before the export helper unions targeted layers.
        const project = datasetFilters.some(f => changedFilters.has(f.id) || f.type === 'polygon');
        const filtered = project
          ? copy.filterTable(datasetFilters, layers, {cpuOnly: true, ignoreDomain: true})
          : copy.filterTableCPU(datasetFilters, layers);
        cached = {
          filters: datasetFilters,
          layers,
          revision: table.dataRevision,
          ...(project
            ? {base: filtered.filteredIndex, byLayer: filtered.filteredIndexByLayer}
            : {}),
          rows: project
            ? mergePolygonLayerIndexes(filtered.filteredIndex, filtered.filteredIndexByLayer)
            : filtered.filteredIdxCPU ?? []
        };
        counts.set(table, cached);
      }
      const rows = all
        ? table.allIndexes
        : layer && cached?.byLayer && Object.prototype.hasOwnProperty.call(cached.byLayer, layer.id)
        ? cached.byLayer[layer.id]
        : (layer ? cached?.base : undefined) ?? cached?.rows ?? [];
      if (readout.type === 'count') {
        values[annotation.id] = displayValue(rows.length, readout);
      } else if (readout.type === 'aggregate') {
        const summary = summarize(table, rows, readout.field, false);
        if (!summary?.n) continue;
        const result =
          readout.operation === 'average' ? summary.sum / summary.n : summary[readout.operation];
        if (Number.isFinite(result))
          values[annotation.id] = formats[readout.format ?? 'number'].format(result);
      } else if (metric?.thresholdField && typeof property === 'number') {
        const sorted = summarize(table, rows, metric.thresholdField, true)?.sorted;
        if (sorted) values[annotation.id] = number.format(countAtLeast(sorted, property));
      }
    }
  }
  return values;
}
