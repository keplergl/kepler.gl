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
  test('data type is a dropdown that defaults to csv', () => {
    const onChangeExportDataType = jest.fn();
    const {container} = renderWithTheme(
      <ExportDataModal
        datasets={datasets as unknown as Datasets}
        selectedDataset="trips"
        dataType={EXPORT_DATA_TYPE.CSV}
        filtered={false}
        applyCPUFilter={jest.fn()}
        onChangeExportSelectedDataset={jest.fn()}
        onChangeExportDataType={onChangeExportDataType}
        onChangeExportFiltered={jest.fn()}
      />
    );

    const dataType = container.querySelector('select.data-type-select') as HTMLSelectElement;
    expect(dataType).not.toBeNull();
    expect(dataType.value).toBe(EXPORT_DATA_TYPE.CSV);
    expect(Array.from(dataType.options).map(option => option.text)).toEqual(
      EXPORT_DATA_TYPE_OPTIONS.map(option => option.label)
    );
    expect(dataType.parentElement?.children).toHaveLength(1);

    fireEvent.change(dataType, {target: {value: EXPORT_DATA_TYPE.GEOJSON}});
    expect(onChangeExportDataType).toHaveBeenCalledWith(EXPORT_DATA_TYPE.GEOJSON);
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

  test.each(['available', 'blocked'])(
    'uses the same picker for Enter and click when the native picker is %s',
    async availability => {
      const user = userEvent.setup();
      renderWithTheme(
        <IntlWrapper>
          <ExportDataModal
            datasets={datasets as unknown as Datasets}
            dataType={EXPORT_DATA_TYPE.CSV}
            filtered={false}
            applyCPUFilter={jest.fn()}
            onChangeExportSelectedDataset={jest.fn()}
            onChangeExportDataType={jest.fn()}
            onChangeExportFiltered={jest.fn()}
          />
        </IntlWrapper>
      );

      for (const name of ['Dataset', 'Data Type']) {
        const select = screen.getByRole('combobox', {name}) as HTMLSelectElement;
        const showPicker = jest.fn(() => {
          if (availability === 'blocked')
            throw new DOMException('Cross-origin frame', 'SecurityError');
        });
        select.showPicker = showPicker;
        await user.tab();
        expect(select).toHaveFocus();
        expect(select).toHaveStyle({outline: `2px solid ${theme.textColorLT}`});
        await user.keyboard('{Enter}');
        expect(showPicker).toHaveBeenCalledTimes(1);
        const fallbackCount = availability === 'available' ? 0 : 1;
        expect(screen.queryAllByRole('listbox', {name})).toHaveLength(fallbackCount);
        expect(select).not.toHaveAttribute('size');
        await user.keyboard('{Escape}');
        await user.click(select);
        expect(screen.queryAllByRole('listbox', {name})).toHaveLength(fallbackCount);
        if (availability === 'available') {
          // A native menu can dispatch a final click to its select after a choice.
          fireEvent.click(select);
        }
        expect(showPicker).toHaveBeenCalledTimes(2);
        await user.keyboard('{Escape}');
      }
    }
  );

  test('uses native touch selection and an on-page keyboard list on a touch-capable device', async () => {
    const user = userEvent.setup();
    const onDataset = jest.fn();
    const onDataType = jest.fn();
    const activation = jest.fn((event: React.SyntheticEvent) => event.defaultPrevented);
    renderWithTheme(
      <IntlWrapper>
        <div onPointerDown={activation} onMouseDown={activation} onClick={activation}>
          <ExportDataModal
            datasets={datasets as unknown as Datasets}
            dataType={EXPORT_DATA_TYPE.CSV}
            filtered={false}
            applyCPUFilter={jest.fn()}
            onChangeExportSelectedDataset={onDataset}
            onChangeExportDataType={onDataType}
            onChangeExportFiltered={jest.fn()}
          />
        </div>
      </IntlWrapper>
    );

    const touchNavigator = Object.create(navigator, {maxTouchPoints: {value: 5}});
    const navigatorSpy = jest.spyOn(window, 'navigator', 'get').mockReturnValue(touchNavigator);
    try {
      for (const name of ['Dataset', 'Data Type']) {
        const select = screen.getByRole('combobox', {name}) as HTMLSelectElement;
        const showPicker = jest.fn();
        select.showPicker = showPicker;
        await user.tab();
        expect(select).toHaveFocus();
        await user.keyboard('{Enter}');
        const list = screen.getByRole('listbox', {name});
        expect(list).toBeVisible();
        expect(select).toHaveAttribute('aria-expanded', 'true');
        await user.keyboard('{ArrowDown}{Enter}');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        expect(select).toHaveFocus();

        activation.mockClear();
        await user.pointer({keys: '[TouchA]', target: select});
        expect(activation.mock.results.map(result => result.value)).toEqual([false, false, false]);
        expect(showPicker).not.toHaveBeenCalled();
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
        const value = name === 'Dataset' ? 'trips' : EXPORT_DATA_TYPE.GEOJSON;
        fireEvent.change(select, {target: {value}});
      }
      expect(onDataset.mock.calls).toEqual([['trips'], ['trips']]);
      expect(onDataType.mock.calls).toEqual([
        [EXPORT_DATA_TYPE.GEOJSON],
        [EXPORT_DATA_TYPE.GEOJSON]
      ]);
    } finally {
      navigatorSpy.mockRestore();
    }
  });

  test('opens each dropdown with Enter and applies the highlighted option on confirmation', async () => {
    const user = userEvent.setup();
    const applyCPUFilter = jest.fn();
    const onDataset = jest.fn();
    const onDataType = jest.fn();
    renderWithTheme(
      <IntlWrapper>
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
      </IntlWrapper>
    );
    applyCPUFilter.mockClear();

    await user.tab();
    await user.keyboard('{Enter}');
    const dataset = screen.getByRole('listbox', {name: 'Dataset'});
    const datasetControl = screen.getByRole('combobox', {name: 'Dataset'});
    expect(datasetControl).toHaveFocus();
    expect(datasetControl).toHaveAttribute('aria-controls', dataset.id);
    await user.keyboard('{ArrowDown}');
    expect(datasetControl).toHaveAttribute(
      'aria-activedescendant',
      within(dataset).getByRole('option', {name: 'Trips'}).id
    );
    expect(onDataset).not.toHaveBeenCalled();
    expect(applyCPUFilter).not.toHaveBeenCalled();
    await user.tab();
    const closedDataset = screen.getByRole('combobox', {name: 'Dataset'});
    expect(closedDataset).toHaveValue('All');
    expect(onDataset).not.toHaveBeenCalled();
    await user.tab({shift: true});
    await user.keyboard('{Enter}');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(onDataset).toHaveBeenCalledWith('trips');
    expect(applyCPUFilter).toHaveBeenCalledWith('trips');
    expect(screen.getByRole('combobox', {name: 'Dataset'})).toHaveFocus();

    await user.tab();
    await user.keyboard('{Enter}');
    const format = screen.getByRole('listbox', {name: 'Data Type'});
    const formatControl = screen.getByRole('combobox', {name: 'Data Type'});
    expect(formatControl).toHaveFocus();
    expect(within(format).getByRole('option', {name: 'kml'})).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    await user.keyboard('{ArrowDown}');
    expect(formatControl).toHaveAttribute(
      'aria-activedescendant',
      within(format).getByRole('option', {name: 'geojson'}).id
    );
    expect(onDataType).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('combobox', {name: 'Data Type'})).toHaveValue(EXPORT_DATA_TYPE.CSV);
    expect(onDataType).not.toHaveBeenCalled();
    await user.keyboard('{Enter}{ArrowDown}{Enter}');
    expect(onDataType).toHaveBeenCalledWith(EXPORT_DATA_TYPE.GEOJSON);
    expect(screen.getByRole('combobox', {name: 'Data Type'})).toHaveFocus();

    onDataType.mockClear();
    await user.click(formatControl);
    const menu = screen.getByRole('listbox', {name: 'Data Type'});
    await user.click(within(menu).getByRole('option', {name: 'kml'}));
    expect(onDataType).not.toHaveBeenCalled();
    await user.click(within(menu).getByRole('option', {name: 'geojson'}));
    expect(onDataType).toHaveBeenCalledWith(EXPORT_DATA_TYPE.GEOJSON);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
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
