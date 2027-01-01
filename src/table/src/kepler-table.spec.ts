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

test('a cell update keeps the other values, the row passed in and the GeoJSON properties in step', () => {
  const geometry = {type: 'Point', coordinates: [1, 2]};
  const feature = {type: 'Feature', properties: {height: 5, name: 'a'}, geometry};
  const row = [feature, 5, 'a'];
  const table = new KeplerTable({info: {id: 'features'}, color: [0, 0, 0]}).updateSchema({
    fields: [
      {name: '_geojson', type: 'geojson'},
      {name: 'height', type: 'integer'},
      {name: 'name', type: 'string'}
    ],
    rows: [row]
  });
  const revision = table.dataRevision;

  expect(table.updateCells([{rowIndex: 0, columnIndex: 1, value: 18}])).toBe(true);
  expect(table.dataContainer.rowAsArray(0)).toEqual([
    {type: 'Feature', properties: {height: 18, name: 'a'}, geometry},
    18,
    'a'
  ]);
  expect(table.dataRevision).toBe(revision + 1);
  expect(row).toEqual([feature, 5, 'a']);
  expect(feature.properties.height).toBe(5);
});

test('a cell update fills the properties of a feature that has none', () => {
  const geometry = {type: 'Point', coordinates: [1, 2]};
  const table = new KeplerTable({info: {id: 'features'}, color: [0, 0, 0]}).updateSchema({
    fields: [
      {name: '_geojson', type: 'geojson'},
      {name: 'elevation', type: 'integer'},
      {name: 'computed', type: 'integer'}
    ],
    rows: [
      [{type: 'Feature', properties: null, geometry}, null, 1],
      [{type: 'Feature', properties: {elevation: 5}, geometry}, 5, 1],
      [geometry, null, 1]
    ]
  });

  table.updateCells([
    {rowIndex: 0, columnIndex: 1, value: 18},
    {rowIndex: 0, columnIndex: 2, value: 2},
    {rowIndex: 2, columnIndex: 1, value: 18}
  ]);
  expect(table.dataContainer.flattenData()).toEqual([
    [{type: 'Feature', properties: {elevation: 18}, geometry}, 18, 2],
    [{type: 'Feature', properties: {elevation: 5}, geometry}, 5, 1],
    [geometry, 18, 1]
  ]);
});

test('one invalid cell rejects the whole update', () => {
  const table = makeTable();
  const valid = {rowIndex: 0, columnIndex: 0, value: 9};
  for (const invalid of [{rowIndex: 2}, {rowIndex: -1}, {rowIndex: 0.5}, {columnIndex: 4}]) {
    expect(table.updateCells([valid, {...valid, ...invalid}])).toBe(false);
  }
  expect(table.updateCells([])).toBe(false);
  expect(table.dataContainer.flattenData()).toEqual([[1], [2]]);
});
