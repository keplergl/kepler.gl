// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  createOrUpdateFilter,
  setAnimationConfig,
  setFilter,
  setFilterView
} from '@kepler.gl/actions';
import {ALL_FIELD_TYPES, ANIMATION_WINDOW, FILTER_VIEW_TYPES} from '@kepler.gl/constants';
import {KeplerTable} from '@kepler.gl/table';
import type {VisState} from '@kepler.gl/schemas';
import {INITIAL_VIS_STATE} from './vis-state-updaters';
import visStateReducer from './vis-state';

const reduceVisState = visStateReducer as (state: VisState, action: unknown) => VisState;

function makeTable(id: string) {
  const table = new KeplerTable({info: {id, label: id}, color: [0, 0, 0]});
  table.updateSchema({
    fields: [{name: 'time', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'DATETIME'}],
    rows: [['2024-01-01T00:00:00Z'], ['2024-01-02T00:00:00Z']]
  });
  return table;
}

function withEnlargedTimeFilter() {
  const datasets = {a: makeTable('a'), b: makeTable('b'), c: makeTable('c')};
  const state = reduceVisState(
    {...INITIAL_VIS_STATE, datasets},
    createOrUpdateFilter(undefined, 'a', 'time')
  );
  return reduceVisState(state, setFilterView(0, FILTER_VIEW_TYPES.enlarged));
}

const update = (state: VisState, dataId: string[]) =>
  reduceVisState(
    state,
    setAnimationConfig({
      dataId,
      animationWindow: ANIMATION_WINDOW.free,
      value: state.filters[0].value,
      speed: 3
    })
  );

test.each([[['b']], [[]]])('ignores a filter animation update for dataId %j', dataId => {
  const initial = withEnlargedTimeFilter();
  expect(update(initial, dataId)).toBe(initial);
});

test.each([[['a']], [['b']], [['b', 'a']], [['a', 'c']]])(
  'updates a synced filter for dataId %j without changing its datasets',
  dataId => {
    const initial = reduceVisState(
      withEnlargedTimeFilter(),
      setFilter(0, ['dataId', 'name'], ['b', 'time'], 1)
    );
    expect(initial.filters[0].dataId).toEqual(['a', 'b']);

    const [filter] = update(initial, dataId).filters;
    expect(filter.speed).toBe(3);
    expect(filter.dataId).toEqual(['a', 'b']);
    expect(filter.name).toEqual(initial.filters[0].name);
    expect(filter.value).toEqual(initial.filters[0].value);
  }
);
