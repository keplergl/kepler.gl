// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {KeplerTable} from '@kepler.gl/table';

import {renderWithTheme} from 'test/helpers/component-jest-utils';
import {defaultGetRowCell} from '../common/data-table';
import DataTableModalFactory from './data-table-modal';

jest.mock('../common/data-table/cell-size', () => ({
  renderedSize: () => ({row: 80, header: 80})
}));

const tableProps: {current: Record<string, unknown> | null} = {current: null};

function StubDataTable(props: {
  createFilterFromColumn?: (column: string) => void;
  renameTableColumn?: (column: string, newName: string) => void;
  changeTableColumnType?: (column: string, newType: string) => void;
  deleteTableColumn?: (column: string) => void;
}) {
  tableProps.current = props;
  return (
    <>
      <button type="button" onClick={() => props.createFilterFromColumn?.('region')}>
        create-filter
      </button>
      <button
        type="button"
        onClick={() => props.changeTableColumnType?.('region', ALL_FIELD_TYPES.integer)}
      >
        change-type
      </button>
    </>
  );
}

const DataTableModal = DataTableModalFactory(StubDataTable as never, (() => null) as never);

function makeDataset(type: string, hiddenColumns: string[] = []) {
  const table = new KeplerTable({
    info: {id: 'cities', label: 'cities', type},
    color: [0, 0, 0]
  });
  table.updateSchema({
    fields: [
      {name: 'region', type: ALL_FIELD_TYPES.string},
      {name: 'secret', type: ALL_FIELD_TYPES.string},
      {name: 'pop', type: ALL_FIELD_TYPES.integer}
    ],
    rows: [['west', 'hidden-value', 1]]
  });
  table.hiddenColumns = hiddenColumns;
  return table;
}

function renderModal(type: string, hiddenColumns: string[] = []) {
  const createFilterFromColumn = jest.fn();
  const renameTableColumn = jest.fn();
  const changeTableColumnType = jest.fn();
  const deleteTableColumn = jest.fn();
  const toggleSidePanel = jest.fn();
  const toggleModal = jest.fn();
  const view = renderWithTheme(
    <DataTableModal
      dataId="cities"
      datasets={{cities: makeDataset(type, hiddenColumns)}}
      showTab={false}
      sortTableColumn={jest.fn()}
      pinTableColumn={jest.fn()}
      copyTableColumn={jest.fn()}
      renameTableColumn={renameTableColumn}
      changeTableColumnType={changeTableColumnType}
      deleteTableColumn={deleteTableColumn}
      createFilterFromColumn={createFilterFromColumn}
      showDatasetTable={jest.fn()}
      setColumnDisplayFormat={jest.fn()}
      uiStateActions={{toggleSidePanel, toggleModal} as never}
      uiState={{} as never}
    />
  );
  return {
    ...view,
    createFilterFromColumn,
    changeTableColumnType,
    toggleSidePanel,
    toggleModal
  };
}

describe('data table column edits', () => {
  test('does not offer filtered data when CPU filtering is unavailable', () => {
    const {container} = renderModal('local');

    expect(container.querySelector('.data-view-filtered')).toBeNull();
    expect(container.querySelector('.data-view-all')?.getAttribute('aria-pressed')).toBe('true');
  });

  test('create filter opens the filter panel and closes the table', () => {
    const {createFilterFromColumn, changeTableColumnType, toggleSidePanel, toggleModal} =
      renderModal('local');

    expect(tableProps.current?.renameTableColumn).toEqual(expect.any(Function));
    expect(tableProps.current?.changeTableColumnType).toEqual(expect.any(Function));
    expect(tableProps.current?.deleteTableColumn).toEqual(expect.any(Function));

    fireEvent.click(screen.getByRole('button', {name: 'create-filter'}));
    expect(createFilterFromColumn).toHaveBeenCalledWith('cities', 'region');
    expect(toggleSidePanel).toHaveBeenCalledWith('filter');
    expect(toggleModal).toHaveBeenCalledWith(null);

    fireEvent.click(screen.getByRole('button', {name: 'change-type'}));
    expect(changeTableColumnType).toHaveBeenCalledWith('cities', 'region', 'integer');
  });

  test('externally hosted datasets cannot rename, re-type, or delete columns', () => {
    renderModal('externally-hosted');

    expect(tableProps.current?.createFilterFromColumn).toEqual(expect.any(Function));
    expect(tableProps.current?.renameTableColumn).toBeUndefined();
    expect(tableProps.current?.changeTableColumnType).toBeUndefined();
    expect(tableProps.current?.deleteTableColumn).toBeUndefined();
  });

  test('keeps original field indexes when a middle column is hidden', () => {
    renderModal('local', ['secret']);

    const props = tableProps.current as {
      columns: string[];
      colMeta: Record<string, {colIdx: number; type: string}>;
      dataContainer: {valueAt: (row: number, column: number) => unknown};
    };
    expect(props.columns).toEqual(['region', 'pop']);
    expect(props.colMeta.pop.colIdx).toBe(2);
    expect(
      defaultGetRowCell(
        {
          ...props,
          column: 'pop',
          rowIndex: 0,
          sortOrder: null
        } as never,
        null
      )
    ).toBe('1');
  });
});

describe('calculated columns', () => {
  // The test theme wrapper renders message ids instead of translations.
  const ADD_COLUMN = 'modal.dataTable.addColumn';
  const calculated = {fields: [], rows: [], cols: []};

  function renderCalculated(calculateColumn?: jest.Mock, type = 'local') {
    const updateDataset = jest.fn();
    const dataset = makeDataset(type);
    dataset.calculateColumn = calculateColumn;
    function Harness() {
      const [cities, setCities] = useState(dataset);
      return (
        <>
          <button type="button" onClick={() => setCities(makeDataset(type))}>
            replace-data
          </button>
          <DataTableModal
            dataId="cities"
            datasets={{cities}}
            showTab={false}
            sortTableColumn={jest.fn()}
            pinTableColumn={jest.fn()}
            copyTableColumn={jest.fn()}
            updateDataset={updateDataset}
            showDatasetTable={jest.fn()}
            setColumnDisplayFormat={jest.fn()}
            uiStateActions={{} as never}
            uiState={{} as never}
          />
        </>
      );
    }
    renderWithTheme(<Harness />);
    return {updateDataset};
  }

  async function submit(name: string, expression: string) {
    fireEvent.click(screen.getByRole('button', {name: ADD_COLUMN}));
    fireEvent.change(await screen.findByLabelText('modal.dataTable.columnName'), {
      target: {value: name}
    });
    fireEvent.change(screen.getByLabelText('modal.dataTable.sqlExpression'), {
      target: {value: expression}
    });
    fireEvent.submit(
      screen.getByLabelText('modal.dataTable.sqlExpression').closest('form') as HTMLFormElement
    );
  }

  test('are offered only for editable tables that can calculate them', () => {
    renderCalculated();
    expect(screen.queryByRole('button', {name: ADD_COLUMN})).toBeNull();

    renderCalculated(jest.fn(), 'externally-hosted');
    expect(screen.queryByRole('button', {name: ADD_COLUMN})).toBeNull();
  });

  test('are added to the dataset, and the form closes', async () => {
    const calculateColumn = jest.fn().mockResolvedValue(calculated);
    const {updateDataset} = renderCalculated(calculateColumn);
    await submit('double', 'pop * 2');

    await waitFor(() => expect(updateDataset).toHaveBeenCalledWith('cities', calculated));
    expect(calculateColumn).toHaveBeenCalledWith('double', 'pop * 2');
    await waitFor(() =>
      expect(screen.queryByLabelText('modal.dataTable.sqlExpression')).toBeNull()
    );
  });

  test('show the error and keep the expression when the calculation fails', async () => {
    const {updateDataset} = renderCalculated(jest.fn().mockRejectedValue(new Error('No column x')));
    await submit('double', 'x * 2');

    expect(await screen.findByRole('alert')).toHaveTextContent('No column x');
    expect(screen.getByLabelText('modal.dataTable.sqlExpression')).toHaveValue('x * 2');
    expect(updateDataset).not.toHaveBeenCalled();
  });

  test('are not applied to data that changed during the calculation', async () => {
    let finish: (data: unknown) => void = () => undefined;
    const {updateDataset} = renderCalculated(
      jest.fn(() => new Promise(resolve => (finish = resolve)))
    );
    await submit('double', 'pop * 2');
    fireEvent.click(screen.getByText('replace-data'));
    await act(async () => finish(calculated));

    expect(updateDataset).not.toHaveBeenCalled();
  });
});
