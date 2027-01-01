// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import {VisStateActions} from '@kepler.gl/actions';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {INITIAL_VIS_STATE, visStateReducer} from '@kepler.gl/reducers';
import type {VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import type {RangeFilter} from '@kepler.gl/types';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import {DeleteDatasetModal} from './delete-data-modal';

function makeDataset(id: string, values: number[]) {
  const table = new KeplerTable({info: {id, label: id}, color: [0, 0, 0]});
  table.updateSchema({
    fields: [{name: 'id', type: ALL_FIELD_TYPES.integer}],
    rows: values.map(value => [value])
  });
  return table;
}

function renderDeleteModal(value: [number, number], options: Partial<RangeFilter> = {}) {
  const datasets = {
    first: makeDataset('first', [1, 2, 3, 4]),
    second: makeDataset('second', [11, 12, 13, 14])
  };
  const reduce = visStateReducer as (state: VisState, action: unknown) => VisState;
  let state = reduce(
    {...INITIAL_VIS_STATE, datasets},
    VisStateActions.createOrUpdateFilter(undefined, 'first', 'id')
  );
  state = reduce(state, VisStateActions.setFilter(0, ['dataId', 'name'], ['second', 'id'], 1));
  state = reduce(state, VisStateActions.setFilter(0, 'value', value));
  const filter = {...state.filters[0], ...options};
  renderWithTheme(
    <IntlWrapper>
      <DeleteDatasetModal
        dataset={datasets.first}
        datasets={datasets}
        layers={[]}
        filters={[filter]}
      />
    </IntlWrapper>
  );
  return state;
}

const rangeResetNotice = /reset a synced numeric filter to the full remaining range/i;

test('warns before deleting a source that resets an active disjoint synced range', () => {
  const state = renderDeleteModal([1, 2]);
  expect(screen.getByText(rangeResetNotice)).toBeTruthy();
  expect(state.filters[0].value).toEqual([1, 2]);
  const next = (visStateReducer as (state: VisState, action: unknown) => VisState)(
    state,
    VisStateActions.removeDataset('first')
  );
  expect(next.filters[0].value).toEqual([11, 14]);
});

test.each<[number, number]>([
  [11, 12],
  [1, 11]
])(
  'does not warn when the selection overlaps or touches the surviving domain (%s–%s)',
  (min, max) => {
    renderDeleteModal([min, max]);
    expect(screen.queryByText(rangeResetNotice)).toBeNull();
  }
);

test('does not warn for a disabled filter or a filter with no surviving source', () => {
  renderDeleteModal([1, 2], {enabled: false});
  renderDeleteModal([1, 2], {dataId: ['first'], name: ['id']});
  expect(screen.queryByText(rangeResetNotice)).toBeNull();
});
