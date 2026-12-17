// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {latLngToCell, gridDisk, cellToLatLng} from 'h3-js';
import {KeplerTable} from '@kepler.gl/table';
import HexagonIdLayer from './h3-hexagon-layer';
import {getShoreline} from './water-level';
import {prepareThreshold} from '../value-threshold';

const id = latLngToCell(20.38, -157.6, 7);
const rows = gridDisk(id, 1).map((id, index) => {
  const [lat, lon] = cellToLatLng(id);
  return {id, index, centroid: [lon, lat] as [number, number]};
});

test('only observed crossings of zero form the present-day coast', () => {
  const coast = (read: (row: (typeof rows)[number]) => unknown) => {
    const threshold = prepareThreshold(rows, read);
    return getShoreline(threshold.data, threshold.getFilterValue);
  };
  expect(coast(cell => (cell.id === id ? 0 : -5000))).toHaveLength(6);
  expect(coast(() => 0)).toEqual([]);
  expect(coast(cell => (cell.id === id ? 10 : null))).toEqual([]);
});

test('thresholds retain source indices, exact boundaries and finite values only', () => {
  const values = [null, -5.25, NaN, 0, Infinity, '-1', undefined];
  const source = rows.map(({index}) => ({index, value: values[index]}));
  const first = prepareThreshold(source, row => row.value);
  expect(first.data.map(first.getFilterValue)).toEqual([-5.25, 0]);
  expect(first.data.map(row => row.index)).toEqual([1, 3]);
  expect(first.includes(source[1], -5.25)).toBe(true);
  expect(first.includes(source[1], -5.24)).toBe(false);
  expect(first.includes(source[0], -100)).toBe(false);
  expect(first.includes(source[3], 0)).toBe(true);
  expect(source).toHaveLength(7);
});

test('two H3 layers sharing a table can expose different cells without changing the dataset', async () => {
  const table = new KeplerTable({info: {id: 'ridge', label: 'Ridge'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [
        {name: 'hex_id', type: 'h3', analyzerType: 'H3'},
        {name: 'height', type: 'integer', analyzerType: 'INT'}
      ],
      rows: [
        [rows[0].id, -100],
        [rows[1].id, 0]
      ]
    }
  });
  const makeLayer = (id: string, waterLevel: number) => {
    const layer = new HexagonIdLayer({
      id,
      dataId: table.id,
      columns: {hex_id: {value: 'hex_id', fieldIdx: 0}}
    });
    layer.updateLayerConfig({sizeField: table.fields[1], sizeDomain: [-100, 0]});
    layer.updateLayerVisConfig({enableWaterLevel: true, waterLevel});
    return layer;
  };
  const coast = makeLayer('coast', 0);
  const ridge = makeLayer('ridge', -100);
  const exposed = (layer: HexagonIdLayer) => {
    const [deck] = layer.renderLayer({
      data: layer.formatLayerData({[table.id]: table}, {}),
      dataset: table,
      gpuFilter: table.gpuFilter,
      visible: true,
      idx: 0,
      layerCallbacks: {},
      interactionConfig: {brush: {enabled: false, config: {size: 1}}, tooltip: {enabled: false}},
      mapState: {zoom: 7, latitude: 20, longitude: -157, width: 1280, height: 720}
    });
    const {data, getFilterValue, filterRange} = deck.props as any;
    return data.filter(row => getFilterValue(row) >= filterRange[0]).map(row => row.index);
  };
  expect(exposed(coast)).toEqual([1]);
  expect(exposed(ridge)).toEqual([0, 1]);
  coast.updateLayerVisConfig({waterLevel: 1});
  expect(exposed(coast)).toEqual([]);
  expect(exposed(ridge)).toEqual([0, 1]);
  expect(table.filteredIndex).toEqual([0, 1]);
});
