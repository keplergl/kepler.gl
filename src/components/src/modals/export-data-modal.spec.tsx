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
