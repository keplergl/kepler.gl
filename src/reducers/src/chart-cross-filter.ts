// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import partition from 'es-toolkit/compat/partition';
import type {VisState} from '@kepler.gl/schemas';
import type {ChartConfig, Filter} from '@kepler.gl/types';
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
