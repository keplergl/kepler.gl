// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import partition from 'es-toolkit/compat/partition';
import type {VisState} from '@kepler.gl/schemas';
import {chartCategoryKey} from '@kepler.gl/common-utils';
import type {KeplerTable} from '@kepler.gl/table';
import type {ChartAxis, ChartConfig, Filter} from '@kepler.gl/types';
import {set} from '@kepler.gl/utils';

/** The reducer applies the remaining filters once, after updating the chart selection. */
export type FilterRemoval<S extends VisState> = {state: S; removed: Filter[]; newFilters: Filter[]};

export function chartFilterIds(chart: ChartConfig): string[] {
  const id = chart.crossFilter?.filterId;
  return id ? [id, `${id}-x`, `${id}-y`] : [];
}

/** Compare numeric bar selections against the original values before GPU rounding or offsetting. */
export function useCpuForBarRange(filter: Filter, charts: ChartConfig[] = []): Filter {
  if (
    filter.type !== 'range' ||
    !filter.gpu ||
    !charts.some(
      chart =>
        (chart.type === 'barChart' || chart.type === 'horizontalBar') &&
        chart.crossFilter?.enabled &&
        chart.crossFilter.filterId === filter.id
    )
  ) {
    return filter;
  }
  const {gpuChannel: _gpuChannel, gpuEndChannel: _gpuEndChannel, ...rest} = filter;
  return {...rest, gpu: false};
}

export function removeChartFilters<S extends VisState>(
  state: S,
  charts: ChartConfig[]
): FilterRemoval<S> {
  const ids = new Set(charts.flatMap(chartFilterIds));
  if (!ids.size) {
    return {state, removed: [], newFilters: state.filters};
  }
  const [removed, newFilters] = partition(state.filters, filter => ids.has(filter.id));
  return {state, removed, newFilters};
}

export function removeFilterSelection(state: VisState, idx: number): FilterRemoval<VisState> {
  const filter = state.filters[idx];
  const ownerIdx = (state.charts || []).findIndex(chart =>
    chartFilterIds(chart).includes(filter.id)
  );
  if (ownerIdx >= 0) {
    const nextState = set(['charts', ownerIdx, 'crossFilter', 'value'], {}, state);
    return removeChartFilters(nextState, [state.charts[ownerIdx]]);
  }
  const newFilters = [...state.filters.slice(0, idx), ...state.filters.slice(idx + 1)];
  return {state, removed: [filter], newFilters};
}

function crossFilterAxes(chart: ChartConfig): {x?: string; y?: string} {
  const x = chart.xAxis?.field?.name;
  const y = chart.yAxis?.field?.name;
  if (chart.type === 'horizontalBar') {
    return {x: y};
  }
  if (chart.type === 'heatmapChart') {
    return {x, y};
  }
  return chart.type === 'barChart' || chart.type === 'lineChart' ? {x} : {};
}

// A v1 key can identify several distinct JSON values. Compare all rows, including filtered ones.
function restoreCategoryKey(
  dataset: KeplerTable,
  axis: ChartAxis | undefined,
  saved: string
): string | null {
  const field = axis?.field;
  if (
    !field ||
    field.type === 'real' ||
    axis.aggregation === 'numericBin' ||
    axis.aggregation === 'timeBin' ||
    (['date', 'timestamp'].includes(field.type) && axis.aggregation !== 'uniqueBin')
  ) {
    return saved;
  }
  const column = dataset.fields.find(f => f.name === field.name);
  if (!column) return saved;
  let match: string | undefined;
  for (const index of dataset.allIndexes) {
    const raw = column.valueAccessor({index});
    // Some JSON objects shadow toString and never had a v1 category.
    try {
      if (raw == null || (raw instanceof Date ? chartCategoryKey(raw) : String(raw)) !== saved) {
        continue;
      }
    } catch {
      continue;
    }
    const key = chartCategoryKey(raw);
    if (match !== undefined && match !== key) return null;
    match = key;
  }
  // Synthetic buckets have no matching row. Preserve literal text keys in that case.
  return match ?? chartCategoryKey(saved);
}

export function restoreChartSelection(chart: ChartConfig, dataset?: KeplerTable): ChartConfig {
  const filter = chart.crossFilter;
  if (
    chart.categoryKeyVersion !== 1 ||
    !filter?.enabled ||
    !dataset ||
    typeof filter.value?.x !== 'string'
  ) {
    return chart;
  }
  const {x, y} = filter.value;
  const heatmap = chart.type === 'heatmapChart' && typeof y === 'string';
  const oldX = heatmap && x.endsWith('|' + y) ? x.slice(0, -(y.length + 1)) : x;
  const nextX = restoreCategoryKey(
    dataset,
    chart.type === 'horizontalBar' ? chart.yAxis : chart.xAxis,
    oldX
  );
  const nextY = heatmap ? restoreCategoryKey(dataset, chart.yAxis, y) : undefined;
  if (nextX === null || nextY === null) {
    return {...chart, categoryKeyVersion: 2, crossFilter: {...filter, enabled: false, value: {}}};
  }
  const value: typeof filter.value =
    nextY === undefined ? {x: nextX} : {x: nextX + '|' + nextY, y: nextY};
  return {
    ...chart,
    categoryKeyVersion: 2,
    crossFilter: {...filter, value: {...filter.value, ...value}}
  };
}

export function updateChartSelection(
  state: VisState,
  idx: number,
  next: ChartConfig
): FilterRemoval<VisState> {
  const prev = state.charts[idx];
  const previousAxes = crossFilterAxes(prev);
  const {x, y} = crossFilterAxes(next);
  // A heatmap needs both axes even when one map filter serves them both.
  const axesChanged = next.type !== prev.type || previousAxes.x !== x || previousAxes.y !== y;
  if (prev.crossFilter?.enabled && next.crossFilter?.enabled && axesChanged) {
    const primary = x || y;
    const fieldNames: Record<string, string> = primary ? {x: primary} : {};
    if (x && y && x !== y) {
      fieldNames.y = y;
    }
    next = {...next, crossFilter: {...next.crossFilter, fieldNames, value: {}}};
  }
  const nextState = set(['charts', idx], next, state);
  return prev.crossFilter?.enabled && (!next.crossFilter?.enabled || axesChanged)
    ? removeChartFilters(nextState, [prev])
    : {state: nextState, removed: [], newFilters: state.filters};
}
