// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {setAnimationConfig, createOrUpdateFilter, setFilterView} from '@kepler.gl/actions';
import {ALL_FIELD_TYPES, ANIMATION_WINDOW, FILTER_VIEW_TYPES} from '@kepler.gl/constants';
import {KeplerTable} from '@kepler.gl/table';
import type {VisState} from '@kepler.gl/schemas';
import {INITIAL_VIS_STATE} from './vis-state-updaters';
import visStateReducer from './vis-state';

const reduceVisState = visStateReducer as (state: VisState, action: unknown) => VisState;

function withTimeFilter() {
  const table = new KeplerTable({info: {id: 'events', label: 'Events'}, color: [0, 0, 0]});
  table.updateSchema({
    fields: [{name: 'time', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'DATETIME'}],
    rows: [['2024-01-01T00:00:00Z'], ['2024-01-02T00:00:00Z']]
  });
  const state = reduceVisState(
    {...INITIAL_VIS_STATE, datasets: {events: table}},
    createOrUpdateFilter(undefined, 'events', 'time')
  );
  return reduceVisState(state, setFilterView(0, FILTER_VIEW_TYPES.enlarged));
}

test('merges partial layer animation updates without modifying the filter', () => {
  const initial = withTimeFilter();
  const next = reduceVisState(initial, setAnimationConfig({speed: 2}));
  expect(next.animationConfig).toEqual({...initial.animationConfig, speed: 2});
  expect(next.filters).toBe(initial.filters);
});

test('routes a partial filter animation update to the filter and retains its selection', () => {
  const initial = withTimeFilter();
  const next = reduceVisState(
    initial,
    setAnimationConfig({dataId: ['events'], animationWindow: ANIMATION_WINDOW.free, speed: 3})
  );
  expect(next.filters[0].speed).toBe(3);
  expect(next.filters[0].value).toEqual(initial.filters[0].value);
  expect(next.animationConfig).toEqual(initial.animationConfig);
});
