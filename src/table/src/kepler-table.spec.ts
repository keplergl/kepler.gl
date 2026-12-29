// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import KeplerTable, {copyTable, copyTableAndUpdate} from './kepler-table';

class ExtendedTable extends KeplerTable {
  note = 'original';

  getNote() {
    return this.note;
  }
}

function makeTable() {
  return new ExtendedTable({info: {id: 'places'}, color: [0, 0, 0]}).updateSchema({
    fields: [{name: 'value', type: 'integer', analyzerType: 'integer'}],
    rows: [[1], [2]]
  });
}

test('copies preserve the table subclass and its custom properties', () => {
  const table = makeTable();
  const copy: ExtendedTable = copyTable(table);
  const updated: ExtendedTable = copyTableAndUpdate(table, {note: 'updated'});
  expect(copy).toBeInstanceOf(ExtendedTable);
  expect(copy).not.toBe(table);
  expect(copy.getNote()).toBe('original');
  expect(updated).toBeInstanceOf(ExtendedTable);
  expect(updated.getNote()).toBe('updated');
  expect(table.getNote()).toBe('original');
  expect(updated.dataContainer).toBe(table.dataContainer);
});

test('filtering returns the same table with its subclass type retained', () => {
  const table = makeTable();
  const filtered: ExtendedTable = table.filterTable([], []);
  const cpuFiltered: ExtendedTable = filtered.filterTableCPU([], []);
  expect(filtered).toBe(table);
  expect(cpuFiltered).toBe(table);
  expect(cpuFiltered.getNote()).toBe('original');
  expect(cpuFiltered.filteredIdxCPU).toEqual([0, 1]);
});
