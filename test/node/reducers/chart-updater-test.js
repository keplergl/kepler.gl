// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape-catch';

import {addDataToMap, VisStateActions} from '@kepler.gl/actions';
import {
  ChartType,
  computeDatasetChart,
  displayBinKey,
  toChartableDataset,
  createBigNumberChart,
  createBarChart,
  createHeatmapChart
} from '@kepler.gl/charts';
import {
  keplerGlReducerCore,
  visStateReducer as reducer,
  INITIAL_VIS_STATE,
  mergeCharts,
  prepareStateForDatasetReplace
} from '@kepler.gl/reducers';
import SchemaManager from '@kepler.gl/schemas';
import {processKeplerglJSON} from '@kepler.gl/processors';
import {applyActions} from 'test/helpers/mock-state-utils';

test('#VisStateUpdater -> add/update/remove chart', t => {
  const chart = createBigNumberChart({id: 'c1', dataId: 'd1', title: 'Count'});
  let nextState = reducer(INITIAL_VIS_STATE, VisStateActions.addChart(chart));
  t.equal(nextState.charts.length, 1, 'should add a chart');
  t.equal(nextState.charts[0].id, 'c1');

  nextState = reducer(nextState, VisStateActions.addChart(chart));
  t.equal(nextState.charts.length, 1, 'should ignore duplicate chart ids');

  nextState = reducer(
    nextState,
    VisStateActions.updateChart('c1', {title: 'Updated', applyFilters: false})
  );
  t.equal(nextState.charts[0].title, 'Updated');
  t.equal(nextState.charts[0].applyFilters, false);

  nextState = reducer(nextState, VisStateActions.removeChart('c1'));
  t.equal(nextState.charts.length, 0, 'should remove the chart');
  t.end();
});

test('#VisStateUpdater -> removeDataset drops charts', t => {
  let nextState = {
    ...INITIAL_VIS_STATE,
    datasets: {
      d1: {id: 'd1', label: 'one'},
      d2: {id: 'd2', label: 'two'}
    },
    charts: [createBarChart({id: 'c1', dataId: 'd1'}), createBarChart({id: 'c2', dataId: 'd2'})]
  };
  nextState = reducer(nextState, VisStateActions.removeDataset('d1'));
  t.equal(nextState.charts.length, 1);
  t.equal(nextState.charts[0].id, 'c2');
  t.end();
});

test('#VisStateUpdater -> charts stay empty by default', t => {
  t.deepEqual(INITIAL_VIS_STATE.charts, []);
  t.equal(createBarChart().type, ChartType.barChart);
  t.equal(createBarChart().pinned, false, 'new charts are unpinned by default');
  t.end();
});

test('#VisStateUpdater -> updateChart can pin a chart', t => {
  const chart = createBarChart({id: 'c1', dataId: 'd1'});
  let nextState = reducer(INITIAL_VIS_STATE, VisStateActions.addChart(chart));
  t.equal(nextState.charts[0].pinned, false);
  nextState = reducer(nextState, VisStateActions.updateChart('c1', {pinned: true}));
  t.equal(nextState.charts[0].pinned, true);
  t.end();
});

test('#VisStateUpdater -> updateChart applies JSON editor config and keeps id', t => {
  const chart = createBarChart({id: 'c1', dataId: 'd1', title: 'Bars'});
  let nextState = reducer(INITIAL_VIS_STATE, VisStateActions.addChart(chart));
  nextState = reducer(
    nextState,
    VisStateActions.updateChart('c1', {
      type: 'bigNumber',
      title: 'Count',
      dataId: 'd1',
      applyFilters: false,
      display: {isConfigActive: false, isJsonEditorActive: true}
    })
  );
  t.equal(nextState.charts[0].id, 'c1', 'should keep chart id');
  t.equal(nextState.charts[0].type, 'bigNumber');
  t.equal(nextState.charts[0].title, 'Count');
  t.equal(nextState.charts[0].applyFilters, false);
  t.equal(nextState.charts[0].display.isJsonEditorActive, true);
  t.end();
});

test('#VisStateUpdater -> disabling cross-filter removes owned filter', t => {
  const chart = {
    ...createBarChart({id: 'c1', dataId: 'd1'}),
    crossFilter: {enabled: true, filterId: 'chart-c1-f', fieldNames: {x: 'cat'}, value: {x: 'A'}}
  };
  let nextState = {
    ...INITIAL_VIS_STATE,
    charts: [chart],
    filters: [{id: 'chart-c1-f', dataId: [], name: ['cat'], value: ['A']}]
  };
  nextState = reducer(
    nextState,
    VisStateActions.updateChart('c1', {
      crossFilter: {enabled: false, filterId: 'chart-c1-f', fieldNames: {x: 'cat'}, value: {}}
    })
  );
  t.equal(nextState.charts[0].crossFilter.enabled, false);
  t.equal(nextState.filters.length, 0, 'should drop the chart-owned filter');
  t.end();
});

test('#VisStateUpdater -> changing cross-filter axis clears the old selection only', t => {
  const chart = {
    ...createBarChart({id: 'c1', dataId: 'd1', xAxis: {field: {name: 'category', type: 'string'}}}),
    crossFilter: {
      enabled: true,
      filterId: 'chart-c1-f',
      fieldNames: {x: 'category'},
      value: {x: 'B'}
    }
  };
  const owned = {id: 'chart-c1-f', dataId: [], name: ['category'], value: ['B']};
  const independent = {...owned, id: 'ordinary-filter'};
  const state = {...INITIAL_VIS_STATE, charts: [chart], filters: [owned, independent]};
  const renamed = reducer(state, VisStateActions.updateChart('c1', {title: 'Only a title edit'}));
  t.deepEqual(renamed.charts[0].crossFilter, chart.crossFilter);
  t.deepEqual(renamed.filters, [owned, independent]);

  const changed = reducer(
    renamed,
    VisStateActions.updateChart('c1', {xAxis: {field: {name: 'name', type: 'string'}}})
  );
  t.deepEqual(
    changed.charts[0].crossFilter,
    {
      enabled: true,
      filterId: 'chart-c1-f',
      fieldNames: {x: 'name'},
      value: {}
    },
    'configured cross-filter stays enabled without a stale selection'
  );
  t.deepEqual(changed.filters, [independent], 'only the chart-owned filter is removed');
  t.end();
});

test('#VisStateUpdater -> removing a heatmap filter clears the selection and both filters', t => {
  const chart = {
    ...createHeatmapChart({id: 'c1', dataId: 'd1'}),
    crossFilter: {
      enabled: true,
      filterId: 'chart-c1-f',
      fieldNames: {x: 'category', y: 'name'},
      value: {x: 'B', y: 'Beta'}
    }
  };
  const ownedX = {id: 'chart-c1-f-x', dataId: ['d1'], name: ['category'], value: ['B']};
  const independent = {...ownedX, id: 'ordinary-filter'};
  const ownedY = {...ownedX, id: 'chart-c1-f-y', name: ['name'], value: ['Beta']};
  const appliedFilters = [];
  const dataset = {
    id: 'd1',
    filterTable(filters) {
      appliedFilters.push(filters);
      return this;
    }
  };
  const state = {
    ...INITIAL_VIS_STATE,
    datasets: {d1: dataset},
    charts: [chart],
    filters: [ownedX, independent, ownedY]
  };
  const changed = reducer(state, VisStateActions.removeFilter(2));
  t.deepEqual(changed.filters, [independent], 'the other axis cannot keep filtering invisibly');
  t.deepEqual(changed.charts[0].crossFilter, {...chart.crossFilter, value: {}});
  t.deepEqual(
    appliedFilters,
    [[independent]],
    'refilters the dataset once with the surviving filter'
  );
  const ordinaryRemoved = reducer(state, VisStateActions.removeFilter(1));
  t.equal(ordinaryRemoved.charts, state.charts, 'unrelated filter removal leaves charts untouched');
  t.end();
});

function mockChartDataset(id, fields) {
  const dataset = {id, fields};
  dataset.filterTable = () => dataset;
  return dataset;
}

test('#VisStateUpdater -> switching chart dataId drops fields missing from the new dataset', t => {
  const chart = createBarChart({
    id: 'c1',
    dataId: 'd1',
    xAxis: {field: {name: 'Join_Count', type: 'integer'}, aggregation: 'uniqueBin'},
    yAxis: {field: {name: 'Join_Count', type: 'integer'}, aggregation: 'sum'}
  });
  let nextState = {
    ...INITIAL_VIS_STATE,
    datasets: {
      d1: mockChartDataset('d1', [{name: 'Join_Count'}]),
      d2: mockChartDataset('d2', [{name: 'mag'}, {name: 'place'}])
    },
    charts: [chart],
    filters: [{id: 'chart-c1-f', dataId: ['d1'], name: ['Join_Count'], value: [1]}]
  };
  nextState.charts[0] = {
    ...nextState.charts[0],
    crossFilter: {
      enabled: true,
      filterId: 'chart-c1-f',
      fieldNames: {x: 'Join_Count'},
      value: {x: 1}
    }
  };
  nextState = reducer(nextState, VisStateActions.updateChart('c1', {dataId: 'd2'}));
  t.equal(nextState.charts[0].dataId, 'd2');
  t.equal(nextState.charts[0].xAxis.field, null, 'stale x field should be cleared');
  t.equal(nextState.charts[0].yAxis.field, null, 'stale y field should be cleared');
  t.equal(nextState.charts[0].crossFilter.enabled, false);
  t.equal(nextState.filters.length, 0, 'owned cross-filter should be removed');
  t.end();
});

test('#VisStateUpdater -> mergeCharts skips duplicate ids in the loaded array', t => {
  const first = createBarChart({id: 'dup', dataId: 'd1', title: 'First'});
  const second = createBarChart({id: 'dup', dataId: 'd1', title: 'Second'});
  const other = createBarChart({id: 'other', dataId: 'd1', title: 'Other'});
  const state = {
    ...INITIAL_VIS_STATE,
    datasets: {d1: {id: 'd1', fields: []}}
  };
  const nextState = mergeCharts(state, [first, second, other], true);
  t.equal(nextState.charts.length, 2);
  t.equal(nextState.charts[0].id, 'dup');
  t.equal(nextState.charts[0].title, 'First');
  t.equal(nextState.charts[1].id, 'other');
  t.end();
});

test('#VisStateUpdater -> mergeCharts parks charts until the dataset exists', t => {
  const chart = createBarChart({id: 'c1', dataId: 'd1', title: 'Pending'});
  const parked = mergeCharts(INITIAL_VIS_STATE, [chart], true);
  t.equal(parked.charts.length, 0, 'should not add a chart for a missing dataset');
  t.equal(parked.chartsToBeMerged.length, 1);
  t.equal(parked.chartsToBeMerged[0].id, 'c1');

  const withDataset = {
    ...parked,
    datasets: {d1: {id: 'd1', fields: []}}
  };
  const merged = mergeCharts(withDataset, withDataset.chartsToBeMerged);
  t.equal(merged.charts.length, 1);
  t.equal(merged.charts[0].id, 'c1');
  t.equal(merged.chartsToBeMerged.length, 0, 'should clear parked charts after merge');
  t.end();
});

test('#VisStateUpdater -> prepareStateForDatasetReplace remaps charts', t => {
  const chartMove = createBarChart({id: 'c-move', dataId: 'old'});
  const chartKeep = createBarChart({id: 'c-keep', dataId: 'other'});
  const state = {
    ...INITIAL_VIS_STATE,
    datasets: {
      old: {id: 'old', fields: [{name: 'a'}]},
      other: {id: 'other', fields: [{name: 'b'}]}
    },
    charts: [chartMove, chartKeep]
  };
  const next = prepareStateForDatasetReplace(state, 'old', 'new');
  t.equal(next.charts.length, 1, 'should keep charts of other datasets');
  t.equal(next.charts[0].id, 'c-keep');
  t.equal(next.chartsToBeMerged.length, 1, 'should park remapped charts');
  t.equal(next.chartsToBeMerged[0].id, 'c-move');
  t.equal(next.chartsToBeMerged[0].dataId, 'new', 'should replace chart dataId');

  const restored = mergeCharts(
    {
      ...next,
      datasets: {
        ...next.datasets,
        new: {id: 'new', fields: [{name: 'a'}]}
      }
    },
    next.chartsToBeMerged
  );
  t.equal(restored.charts.length, 2, 'should restore remapped charts after the new dataset lands');
  t.equal(restored.charts.find(chart => chart.id === 'c-move')?.dataId, 'new');
  t.equal(restored.chartsToBeMerged.length, 0);
  t.end();
});

function loadChartMap(saved) {
  return applyActions(keplerGlReducerCore, keplerGlReducerCore(undefined, {}), [
    {action: addDataToMap, payload: [processKeplerglJSON(saved)]}
  ]);
}

function legacyBarMap(groups, type, key, filters = []) {
  const field = {name: 'group', type};
  const chart = createBarChart({
    dataId: 'd1',
    applyFilters: false,
    xAxis: {field, aggregation: 'uniqueBin'},
    crossFilter: {
      enabled: true,
      filterId: 'chart-selection',
      fieldNames: {x: 'group'},
      value: {x: key}
    }
  });
  return {
    datasets: [
      {
        version: 'v1',
        data: {
          id: 'd1',
          label: 'Groups',
          color: [0, 0, 0],
          fields: [
            {...field, format: '', analyzerType: type.toUpperCase()},
            {name: 'region', type: 'string', format: '', analyzerType: 'STRING'}
          ],
          allData: groups.map(group => [group, 'A|B'])
        }
      }
    ],
    config: {version: 'v1', config: {visState: {charts: [chart], filters}}}
  };
}

test('#saved chart selections -> restore unambiguous array and literal text keys', t => {
  const text = '\0{"district":"north"}';
  const filter = {
    id: 'chart-selection',
    dataId: ['d1'],
    type: 'multiSelect',
    name: ['group'],
    value: [text]
  };
  for (const [saved, expectedLabel] of [
    [
      legacyBarMap([['north', 'one'], ['south'], ['north', 'one']], 'array', 'north,one'),
      '["north","one"]'
    ],
    [legacyBarMap([text, {district: 'north'}, text], 'string', text, [filter]), text]
  ]) {
    const restored = loadChartMap(saved);
    for (const {visState} of [
      restored,
      loadChartMap(JSON.parse(JSON.stringify(SchemaManager.save(restored))))
    ]) {
      const chart = visState.charts[0];
      const data = toChartableDataset(visState.datasets.d1);
      const selected = computeDatasetChart(chart, data).bins.find(
        bin => bin.key === chart.crossFilter.value.x
      );
      t.deepEqual(selected && [displayBinKey(selected.key), selected.count], [expectedLabel, 2]);
      if (expectedLabel === text) {
        t.deepEqual(data.filteredIndex, [0, 2], 'map filter still selects the literal text');
      }
    }
  }
  t.end();
});

test('#saved chart selections -> clear a split heatmap category and only its owned filters', t => {
  const filter = {dataId: ['d1'], type: 'multiSelect', name: ['region'], value: ['A|B']};
  const saved = legacyBarMap(
    [{district: 'north'}, {district: 'south'}],
    'object',
    '[object Object]',
    [
      {...filter, id: 'chart-selection-y'},
      {...filter, id: 'independent'}
    ]
  );
  const chart = saved.config.config.visState.charts[0];
  chart.type = ChartType.heatmapChart;
  chart.yAxis = {field: {name: 'region', type: 'string'}, aggregation: 'uniqueBin'};
  chart.crossFilter.value = {x: '[object Object]|A|B', y: 'A|B'};
  const {visState} = loadChartMap(saved);
  t.equal(visState.charts[0].crossFilter.enabled, false);
  t.deepEqual(visState.charts[0].crossFilter.value, {});
  t.deepEqual(
    visState.filters.map(f => f.id),
    ['independent']
  );
  t.end();
});
