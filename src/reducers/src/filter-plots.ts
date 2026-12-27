// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {FILTER_TYPES, PLOT_TYPES} from '@kepler.gl/constants';
import {VisState} from '@kepler.gl/schemas';
import {isSideFilter, removeFilterPlot, set, updateFilterPlot} from '@kepler.gl/utils';

/**
 * Rebuild filter plots that count rows from the affected datasets.
 * Call it after filters were applied: plots only count the rows kept by the other filters.
 */
export function updateFilterPlotsAfterFiltering<S extends VisState>(
  state: S,
  affectedDatasetIds: string[],
  updatedFilterIndex?: number
): S {
  const filters = state.filters.map((filter, filterIndex) => {
    if (filterIndex === updatedFilterIndex) {
      return updateFilterPlot(state.datasets, filter, undefined, state.layers);
    }

    const shouldRefreshNumericPlot =
      filter.type === FILTER_TYPES.range &&
      (!isSideFilter(filter) || filter.plotType?.type === PLOT_TYPES.lineChart);
    if (filter.type !== FILTER_TYPES.timeRange && !shouldRefreshNumericPlot) {
      return filter;
    }

    const sharedDatasetIds = filter.dataId.filter(dataId => affectedDatasetIds.includes(dataId));
    if (!sharedDatasetIds.length) {
      return filter;
    }

    const invalidatedFilter = sharedDatasetIds.reduce(removeFilterPlot, filter);
    return updateFilterPlot(state.datasets, invalidatedFilter, undefined, state.layers);
  });

  return set(['filters'], filters, state);
}
