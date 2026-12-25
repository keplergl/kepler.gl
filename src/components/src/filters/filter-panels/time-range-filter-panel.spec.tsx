// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen, within} from '@testing-library/react';

import {ALL_FIELD_TYPES, DatasetType, FILTER_TYPES, FILTER_VIEW_TYPES} from '@kepler.gl/constants';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

// Break DatasetTag's package-index cycle when testing these factories directly.
jest.mock('../../side-panel/common/dataset-tag', () => () => () => null);

import TimeRangeFilterPanelFactory from './time-range-filter-panel';

const MockTimeRangeFilter = ({filter, timeline, setFilter, setFilterPlot}) => (
  <div data-testid="time-range-filter" data-timeline-value={JSON.stringify(timeline.value)}>
    <button onClick={() => setFilter([10, 20])}>Set range</button>
    <button onClick={() => setFilterPlot({yAxis: filter.name[0]}, 1)}>Set plot</button>
  </div>
);
const MockFilterPanelHeader = ({children}) => <div data-testid="filter-header">{children}</div>;
const MockFieldSelector = ({fields, value, placeholder, erasable, onSelect}) => {
  const testId = placeholder === 'placeholder.endTimeField' ? 'end-field' : 'start-field';
  return (
    <div data-testid={testId} data-value={value ?? ''}>
      {fields.map(field => (
        <button key={field.name} onClick={() => onSelect(field)}>
          {field.name}
        </button>
      ))}
      {erasable ? <button onClick={() => onSelect(null)}>Clear</button> : null}
    </div>
  );
};
const MockPanelHeaderAction = ({onClick, active}) => (
  <button aria-pressed={Boolean(active)} onClick={onClick}>
    Playback
  </button>
);
const MockTimeSyncedFieldSelector = () => <div data-testid="synced-field-selector" />;
const MockFilterSyncedDatasetPanel = ({onSourceDataSelector, onEndFieldSelector}) => (
  <>
    <button onClick={() => onSourceDataSelector('other')}>Change source</button>
    <button onClick={() => onEndFieldSelector({name: 'closed'}, 1)}>Set synced end</button>
  </>
);
const MockInfoHelper = () => null;

const TimeRangeFilterPanel = TimeRangeFilterPanelFactory(
  MockTimeRangeFilter as any,
  MockFilterPanelHeader as any,
  MockFieldSelector as any,
  MockPanelHeaderAction as any,
  MockTimeSyncedFieldSelector as any,
  MockFilterSyncedDatasetPanel as any,
  MockInfoHelper as any
);

const field = (name: string, type: string) => ({name, type});
const allAvailableFields = [
  field('start', ALL_FIELD_TYPES.timestamp),
  field('end', ALL_FIELD_TYPES.timestamp),
  field('count', ALL_FIELD_TYPES.real),
  field('label', ALL_FIELD_TYPES.string)
];

const datasets = {
  trips: {
    id: 'trips',
    supportedFilterTypes: [ALL_FIELD_TYPES.timestamp, ALL_FIELD_TYPES.real]
  },
  stops: {id: 'stops', supportedFilterTypes: [ALL_FIELD_TYPES.timestamp]},
  remote: {
    id: 'remote',
    supportedFilterTypes: [ALL_FIELD_TYPES.timestamp],
    disableDataOperation: true
  },
  tiles: {
    id: 'tiles',
    type: DatasetType.VECTOR_TILE,
    supportedFilterTypes: [ALL_FIELD_TYPES.timestamp]
  }
};

function makeFilter(overrides = {}) {
  return {
    id: 'time-filter',
    type: FILTER_TYPES.timeRange,
    dataId: ['trips'],
    name: ['start'],
    value: [0, 100],
    domain: [0, 100],
    view: FILTER_VIEW_TYPES.side,
    ...overrides
  };
}

function renderPanel(filterOverrides = {}, propOverrides = {}) {
  const props = {
    idx: 3,
    datasets,
    layers: [],
    allAvailableFields,
    filter: makeFilter(filterOverrides),
    enlargeFilter: jest.fn(),
    setFilter: jest.fn(),
    setFilterPlot: jest.fn(),
    removeFilter: jest.fn(),
    toggleAnimation: jest.fn(),
    syncTimeFilterWithLayerTimeline: jest.fn(),
    ...propOverrides
  };
  renderWithTheme(
    <IntlWrapper>
      <TimeRangeFilterPanel {...(props as any)} />
    </IntlWrapper>
  );
  return props;
}

function fieldNames(testId: string) {
  return within(screen.getByTestId(testId))
    .queryAllByRole('button')
    .map(button => button.textContent)
    .filter(name => name !== 'Clear');
}

describe('TimeRangeFilterPanel', () => {
  describe('start field', () => {
    test('offers only fields the dataset can filter on and shows the current start field', () => {
      renderPanel();

      expect(fieldNames('start-field')).toEqual(['start', 'end', 'count']);
      expect(screen.getByTestId('start-field').getAttribute('data-value')).toBe('start');
      expect(screen.queryByTestId('synced-field-selector')).toBeNull();
    });

    test('sets the filter field for the first dataset', () => {
      const {setFilter} = renderPanel();

      fireEvent.click(within(screen.getByTestId('start-field')).getByText('end'));

      expect(setFilter).toHaveBeenCalledWith(3, 'name', 'end', 0);
    });
  });

  describe('end time field', () => {
    test('offers other timestamp fields and shows the current end field', () => {
      renderPanel({endName: ['end']});

      expect(screen.getByText('End time')).toBeTruthy();
      expect(fieldNames('end-field')).toEqual(['end']);
      expect(screen.getByTestId('end-field').getAttribute('data-value')).toBe('end');
    });

    test('sets and clears the end field', () => {
      const {setFilter} = renderPanel();

      fireEvent.click(within(screen.getByTestId('end-field')).getByText('end'));
      expect(setFilter).toHaveBeenLastCalledWith(3, 'endName', 'end', 0);

      fireEvent.click(within(screen.getByTestId('end-field')).getByText('Clear'));
      expect(setFilter).toHaveBeenLastCalledWith(3, 'endName', null, 0);
    });

    test('excludes whichever field is the start field', () => {
      renderPanel({name: ['end']});

      expect(fieldNames('end-field')).toEqual(['start']);
    });

    test('is hidden when the only timestamp field is the start field', () => {
      renderPanel({}, {allAvailableFields: [allAvailableFields[0], allAvailableFields[2]]});

      expect(screen.queryByTestId('end-field')).toBeNull();
      expect(screen.queryByText('End time')).toBeNull();
    });

    test('is hidden for vector tiles, which can still switch the start field', () => {
      renderPanel({dataId: ['tiles']});

      expect(fieldNames('start-field')).toEqual(['start', 'end']);
      expect(screen.queryByTestId('end-field')).toBeNull();
      expect(screen.queryByText('End time')).toBeNull();
    });
  });

  test('sets the end field per dataset for a multi-dataset filter', () => {
    const {setFilter} = renderPanel({dataId: ['trips', 'stops'], name: ['start', 'start']});

    expect(screen.getByTestId('synced-field-selector')).toBeTruthy();
    expect(screen.queryByTestId('start-field')).toBeNull();
    expect(screen.queryByTestId('end-field')).toBeNull();

    fireEvent.click(screen.getByText('Set synced end'));
    expect(setFilter).toHaveBeenCalledWith(3, 'endName', 'closed', 1);
  });

  test('changes the source dataset of the first filter slot', () => {
    const {setFilter} = renderPanel();

    fireEvent.click(screen.getByText('Change source'));

    expect(setFilter).toHaveBeenCalledWith(3, 'dataId', 'other', 0);
  });

  describe('playback view', () => {
    test('shows the histogram in the side panel and enlarges on playback', () => {
      const {enlargeFilter} = renderPanel();

      const playback = screen.getByRole('button', {name: 'Playback'});
      expect(playback.getAttribute('aria-pressed')).toBe('false');
      expect(screen.getByTestId('time-range-filter')).toBeTruthy();

      fireEvent.click(playback);
      expect(enlargeFilter).toHaveBeenCalledTimes(1);
    });

    test('hides the histogram and marks playback active while the filter is enlarged', () => {
      renderPanel({view: FILTER_VIEW_TYPES.enlarged});

      expect(screen.getByRole('button', {name: 'Playback'}).getAttribute('aria-pressed')).toBe(
        'true'
      );
      expect(screen.queryByTestId('time-range-filter')).toBeNull();
    });
  });

  test('routes histogram value and plot changes to this filter', () => {
    const {setFilter, setFilterPlot} = renderPanel({value: [5, 50]});

    expect(screen.getByTestId('time-range-filter').getAttribute('data-timeline-value')).toBe(
      '[5,50]'
    );

    fireEvent.click(screen.getByText('Set range'));
    expect(setFilter).toHaveBeenCalledWith(3, 'value', [10, 20]);

    fireEvent.click(screen.getByText('Set plot'));
    expect(setFilterPlot).toHaveBeenCalledWith(3, {yAxis: 'start'}, 1);
  });

  describe('filter out', () => {
    test('inverts the filter when every dataset supports it', () => {
      const {setFilter} = renderPanel({dataId: ['trips', 'stops'], name: ['start', 'start']});

      fireEvent.click(screen.getByRole('checkbox', {name: 'Filter out'}));

      expect(setFilter).toHaveBeenCalledWith(3, 'inverted', true);
    });

    test('is unavailable when any synced dataset disables data operations', () => {
      renderPanel({dataId: ['trips', 'remote'], name: ['start', 'start']});

      expect(screen.queryByRole('checkbox', {name: 'Filter out'})).toBeNull();
    });
  });
});
