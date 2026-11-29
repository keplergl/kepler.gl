// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {registerEntry} from '@kepler.gl/actions';
import {EXPORT_DATA_TYPE, EXPORT_DATA_TYPE_OPTIONS} from '@kepler.gl/constants';
import {keplerGlReducer} from '@kepler.gl/reducers';
import {theme} from '@kepler.gl/styles';
import {Datasets} from '@kepler.gl/table';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

import ExportDataModalFactory from './export-data-modal';

const ExportDataModal = ExportDataModalFactory();

const datasets = {
  trips: {
    label: 'Trips',
    dataContainer: {numRows: () => 3},
    filteredIdxCPU: [0, 2]
  }
};

describe('ExportDataModal', () => {
  beforeAll(() => {
    window.IntersectionObserver = jest.fn().mockImplementation(() => ({
      observe: jest.fn(),
      unobserve: jest.fn()
    }));
  });

  test.each(['click', 'touch'])('selects a dataset and export format by %s', async input => {
    const user = userEvent.setup();
    const activate = (element: HTMLElement) =>
      input === 'touch' ? user.pointer({keys: '[TouchA]', target: element}) : user.click(element);
    const onDataset = jest.fn();
    const onDataType = jest.fn();
    const applyCPUFilter = jest.fn();
    renderWithTheme(
      <IntlWrapper>
        <ExportDataModal
          datasets={datasets as unknown as Datasets}
          dataType={EXPORT_DATA_TYPE.CSV}
          filtered={false}
          applyCPUFilter={applyCPUFilter}
          onChangeExportSelectedDataset={onDataset}
          onChangeExportDataType={onDataType}
          onChangeExportFiltered={jest.fn()}
        />
      </IntlWrapper>
    );
    applyCPUFilter.mockClear();

    const dataset = within(screen.getByRole('group', {name: 'Dataset'}));
    await activate(dataset.getByText('All'));
    await activate(within(screen.getByRole('dialog')).getByText('Trips'));
    expect(onDataset).toHaveBeenCalledWith('trips');
    expect(applyCPUFilter).toHaveBeenCalledWith('trips');

    const format = within(screen.getByRole('group', {name: 'Data Type'}));
    await activate(format.getByText('csv'));
    const menu = within(screen.getByRole('dialog'));
    for (const option of EXPORT_DATA_TYPE_OPTIONS.filter(option => option.available)) {
      expect(menu.getByText(option.label)).toBeInTheDocument();
    }
    await activate(menu.getByText('geojson'));
    expect(onDataType).toHaveBeenCalledWith(EXPORT_DATA_TYPE.GEOJSON);
  });

  test('highlights only the selected dataset when two datasets share a label', async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    const sameLabel = {...datasets, copy: {...datasets.trips}};
    const modal = (selectedDataset: string) => (
      <IntlWrapper>
        <ExportDataModal
          datasets={sameLabel as unknown as Datasets}
          selectedDataset={selectedDataset}
          dataType={EXPORT_DATA_TYPE.CSV}
          filtered={false}
          applyCPUFilter={jest.fn()}
          onChangeExportSelectedDataset={onSelect}
          onChangeExportDataType={jest.fn()}
          onChangeExportFiltered={jest.fn()}
        />
      </IntlWrapper>
    );
    const {rerender} = renderWithTheme(modal('copy'));
    const openDatasetMenu = async () => {
      await user.click(within(screen.getByRole('group', {name: 'Dataset'})).getByText('Trips'));
      return within(screen.getByRole('dialog')).getAllByText('Trips');
    };

    const [original, copy] = await openDatasetMenu();
    expect(original.closest('.list__item')).not.toHaveClass('selected');
    expect(copy.closest('.list__item')).toHaveClass('selected');
    await user.click(original);
    expect(onSelect).toHaveBeenCalledWith('trips');

    rerender(modal('trips'));
    const [selectedOriginal, unselectedCopy] = await openDatasetMenu();
    expect(selectedOriginal.closest('.list__item')).toHaveClass('selected');
    expect(unselectedCopy.closest('.list__item')).not.toHaveClass('selected');
  });

  test('selects unfiltered data when custom export settings omit filtered', () => {
    const reducer = keplerGlReducer.initialState({
      uiState: {exportData: {selectedDataset: 'trips', dataType: EXPORT_DATA_TYPE.GEOJSON}}
    });
    const {uiState} = reducer(undefined, registerEntry({id: 'map'})).map;

    renderWithTheme(
      <IntlWrapper>
        <ExportDataModal
          {...uiState.exportData}
          datasets={datasets as unknown as Datasets}
          applyCPUFilter={jest.fn()}
          onChangeExportSelectedDataset={jest.fn()}
          onChangeExportDataType={jest.fn()}
          onChangeExportFiltered={jest.fn()}
        />
      </IntlWrapper>
    );

    expect(screen.getByRole('radio', {name: 'Unfiltered Data'})).toBeChecked();
    expect(screen.getByRole('radio', {name: 'Filtered data'})).not.toBeChecked();
  });

  test('opens both selectors with Enter and confirms the highlighted option', async () => {
    const user = userEvent.setup();
    const applyCPUFilter = jest.fn();
    const onDataset = jest.fn();
    const onDataType = jest.fn();
    const onDialogEscape = jest.fn();
    renderWithTheme(
      <IntlWrapper>
        <div
          onKeyUp={event => {
            if (event.key === 'Escape') onDialogEscape();
          }}
        >
          <ExportDataModal
            datasets={datasets as unknown as Datasets}
            dataType={EXPORT_DATA_TYPE.CSV}
            filtered={false}
            supportedDataTypes={[
              {id: EXPORT_DATA_TYPE.CSV, label: 'csv', available: true},
              {id: EXPORT_DATA_TYPE.KML, label: 'kml', available: false},
              {id: EXPORT_DATA_TYPE.GEOJSON, label: 'geojson', available: true}
            ]}
            applyCPUFilter={applyCPUFilter}
            onChangeExportSelectedDataset={onDataset}
            onChangeExportDataType={onDataType}
            onChangeExportFiltered={jest.fn()}
          />
        </div>
      </IntlWrapper>
    );
    applyCPUFilter.mockClear();

    for (const [field, onChange, expectedId] of [
      ['Dataset', onDataset, 'trips'],
      ['Data Type', onDataType, EXPORT_DATA_TYPE.GEOJSON]
    ] as const) {
      const selector = within(screen.getByRole('group', {name: field})).getByRole('button');
      await user.tab();
      expect(selector).toHaveFocus();
      expect(selector).toHaveStyle({outline: `2px solid ${theme.textColorLT}`});
      await user.keyboard('{Enter}');
      expect(selector).toHaveAttribute('aria-expanded', 'true');
      const menu = screen.getByRole('dialog');
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement)) throw new Error('Expected focus inside the open menu');
      expect(menu).toContainElement(focused);
      expect(within(menu).queryByText('kml')).not.toBeInTheDocument();
      // The shared typeahead reads the browser's legacy keyCode.
      fireEvent.keyDown(focused, {key: 'ArrowDown', keyCode: 40});
      fireEvent.keyDown(focused, {key: 'ArrowDown', keyCode: 40});
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.keyDown(focused, {key: 'Enter', keyCode: 13});
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(expectedId);
      expect(selector).toHaveAttribute('aria-expanded', 'false');
      expect(selector).toHaveFocus();
      await user.keyboard('{Enter}{Escape}');
      expect(selector).toHaveAttribute('aria-expanded', 'false');
      expect(onDialogEscape).not.toHaveBeenCalled();
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(selector).toHaveFocus();
    }
    await user.keyboard('{Escape}');
    expect(onDialogEscape).toHaveBeenCalledTimes(1);
    expect(applyCPUFilter.mock.calls).toEqual([['trips']]);
  });

  test('Tab leaves both open selectors without changing the export selection', async () => {
    const user = userEvent.setup();
    const onDataset = jest.fn();
    const onFormat = jest.fn();
    const applyCPUFilter = jest.fn();
    renderWithTheme(
      <IntlWrapper>
        <ExportDataModal
          datasets={datasets as unknown as Datasets}
          selectedDataset="trips"
          dataType={EXPORT_DATA_TYPE.GEOJSON}
          filtered={false}
          applyCPUFilter={applyCPUFilter}
          onChangeExportSelectedDataset={onDataset}
          onChangeExportDataType={onFormat}
          onChangeExportFiltered={jest.fn()}
        />
      </IntlWrapper>
    );
    applyCPUFilter.mockClear();
    const dataset = screen.getByRole('button', {name: 'Trips'});
    const format = screen.getByRole('button', {name: 'geojson'});
    const unfiltered = screen.getByRole('radio', {name: 'Unfiltered Data'});
    await user.tab();
    for (const [field, next, reverse] of [
      [dataset, format, false],
      [format, dataset, true],
      [dataset, format, false],
      [format, unfiltered, false]
    ] as const) {
      expect(field).toHaveFocus();
      await user.keyboard('{Enter}');
      const menu = screen.getByRole('dialog');
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement)) throw new Error('Expected focus inside the open menu');
      expect(menu).toContainElement(focused);
      if (field === format) fireEvent.keyDown(focused, {key: 'ArrowDown', keyCode: 40});
      // Supply the legacy keyCode used by the typeahead, then simulate native Tab traversal.
      expect(fireEvent.keyDown(focused, {key: 'Tab', keyCode: 9, shiftKey: reverse})).toBe(true);
      expect(menu).not.toBeInTheDocument();
      expect(field).toHaveFocus();
      await user.tab({shift: reverse});
      expect(onDataset).not.toHaveBeenCalled();
      expect(onFormat).not.toHaveBeenCalled();
      expect(applyCPUFilter).not.toHaveBeenCalled();
      expect(next).toHaveFocus();
    }
  });

  test('chooses filtered or unfiltered export with the keyboard', async () => {
    const user = userEvent.setup();
    const onChangeExportFiltered = jest.fn();

    function ExportOptions() {
      const [filtered, setFiltered] = React.useState(false);
      return (
        <ExportDataModal
          datasets={datasets as unknown as Datasets}
          selectedDataset="trips"
          dataType={EXPORT_DATA_TYPE.CSV}
          filtered={filtered}
          applyCPUFilter={jest.fn()}
          onChangeExportSelectedDataset={jest.fn()}
          onChangeExportDataType={jest.fn()}
          onChangeExportFiltered={value => {
            onChangeExportFiltered(value);
            setFiltered(value);
          }}
        />
      );
    }

    renderWithTheme(
      <IntlWrapper>
        <ExportOptions />
      </IntlWrapper>
    );

    const group = screen.getByRole('radiogroup', {name: 'Filter Data'});
    const unfiltered = within(group).getByRole('radio', {name: 'Unfiltered Data'});
    const filtered = within(group).getByRole('radio', {name: 'Filtered data'});
    const focusRing = {outline: `2px solid ${theme.textColorLT}`};
    expect(unfiltered).toBeChecked();
    expect(unfiltered).toHaveAccessibleDescription('3 Rows');
    expect(filtered).not.toBeChecked();
    expect(filtered).toHaveAccessibleDescription('2 Rows');

    await user.tab();
    await user.tab();
    await user.tab();
    expect(unfiltered).toHaveFocus();
    expect(unfiltered).toHaveStyle(focusRing);

    await user.tab();
    expect(filtered).toHaveFocus();
    expect(filtered).toHaveStyle(focusRing);
    expect(unfiltered).not.toHaveStyle(focusRing);
    expect(unfiltered).toBeChecked();
    expect(onChangeExportFiltered).not.toHaveBeenCalled();

    await user.keyboard('{Enter}');
    expect(filtered).toBeChecked();
    expect(onChangeExportFiltered).toHaveBeenLastCalledWith(true);

    await user.tab();
    expect(group.contains(document.activeElement)).toBe(false);
    await user.tab({shift: true});
    expect(filtered).toHaveFocus();
    await user.tab({shift: true});
    expect(unfiltered).toHaveFocus();
    expect(filtered).toBeChecked();

    await user.keyboard(' ');
    expect(unfiltered).toBeChecked();
    expect(onChangeExportFiltered).toHaveBeenLastCalledWith(false);

    await user.keyboard('{ArrowRight}');
    expect(filtered).toHaveFocus();
    expect(filtered).toBeChecked();
    expect(onChangeExportFiltered).toHaveBeenLastCalledWith(true);

    await user.keyboard('{ArrowLeft}');
    expect(unfiltered).toHaveFocus();
    expect(unfiltered).toBeChecked();
    expect(onChangeExportFiltered).toHaveBeenLastCalledWith(false);

    await user.click(within(group).getByText('Filtered data'));
    expect(filtered).toBeChecked();
    expect(onChangeExportFiltered).toHaveBeenLastCalledWith(true);
  });
});
