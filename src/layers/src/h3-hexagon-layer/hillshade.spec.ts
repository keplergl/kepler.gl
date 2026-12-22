// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {latLngToCell, gridDisk, cellToLatLng, cellToParent} from 'h3-js';
import {Int64, Uint64, Table, vectorFromArray} from 'apache-arrow';
import {KeplerTable} from '@kepler.gl/table';
import HexagonIdLayer from './h3-hexagon-layer';
import {h3Gradients, hillshadeColor} from './hillshade';

const id = latLngToCell(20.38, -157.6, 7);
const rows = gridDisk(id, 1).map((id, index) => {
  const [lat, lon] = cellToLatLng(id);
  return {id, index, centroid: [lon, lat] as [number, number]};
});

test('opposite lights reverse a slope without changing alpha or the source color', () => {
  const slope = h3Gradients(rows, row => (row.centroid[0] - rows[0].centroid[0]) * 100000).get(id);
  const original = [50, 120, 230, 80];
  expect(hillshadeColor(90, 1)(original, slope)).toEqual([5, 75, 185, 80]);
  expect(hillshadeColor(270, 1)(original, slope)).toEqual([95, 165, 255, 80]);
  expect(hillshadeColor(90, 0)(original, slope)).toEqual([50, 120, 230, 80]);
});
test('flat, missing and isolated samples keep the original fill', () => {
  const shade = hillshadeColor(315, 1);
  for (const read of [() => 0, () => NaN, cell => (cell.id === id ? 1 : null)]) {
    expect(shade([11, 42, 75], h3Gradients(rows, read).get(id))).toEqual([11, 42, 75]);
  }
});

test('uppercase and mixed-case H3 cells retain their original keys and slopes', () => {
  const read = (row: (typeof rows)[number]) => row.index * 100;
  const reference = h3Gradients(rows, read);
  expect(reference.get(id)).toBeDefined();
  for (const mixed of [false, true]) {
    const sample = rows.map(row => ({
      ...row,
      id: mixed && row.index % 2 ? row.id : row.id.toUpperCase()
    }));
    const slopes = h3Gradients(sample, read);
    for (const cell of sample) {
      expect(slopes.get(cell.id)).toEqual(reference.get(cell.id.toLowerCase()));
    }
    expect(h3Gradients(sample.slice(0, 3), read).size).toBe(0);
  }
});

test('insufficient same-resolution neighbors leave sparse or mixed cells unshaded', () => {
  const sparse = rows.slice(0, 3);
  const mixed = [...sparse, ...rows.slice(3).map(row => ({...row, id: cellToParent(row.id, 6)}))];
  for (const sample of [sparse, mixed]) {
    expect(h3Gradients(sample, row => row.index * 100).has(id)).toBe(false);
  }
});

test.each([new Int64(), new Uint64()])(
  'shades Arrow %s without extrusion and refreshes selected neighbors',
  type => {
    const hex_id = vectorFromArray(rows.map(row => row.id));
    const height = vectorFromArray(
      rows.map((row, i) =>
        i === 6
          ? null
          : BigInt(Math.round(10000 + (row.centroid[0] - rows[0].centroid[0]) * 100000))
      ),
      type
    );
    const table = new KeplerTable({info: {id: 'ridge'}, color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'hex_id', type: 'h3'},
        {name: 'height', type: 'integer'}
      ],
      rows: [],
      cols: [hex_id, height],
      arrowTable: new Table({hex_id, height})
    });
    const layer = new HexagonIdLayer({
      id: 'terrain',
      dataId: 'ridge',
      columns: {hex_id: {value: 'hex_id', fieldIdx: 0}}
    });
    const fill = [120, 120, 120, 87];
    const data = {...layer.formatLayerData({ridge: table}, {}), getFillColor: fill};
    const sample = (index = 0, last = 6) => {
      const gpuFilter = {
        ...table.gpuFilter,
        filterValueUpdateTriggers: {gpuFilter_0: {name: 'index', domain0: 0}},
        filterRange: [
          [0, last],
          [0, 0],
          [0, 0],
          [0, 0]
        ],
        filterValueAccessor: () => () => row => [row.index, 0, 0, 0]
      };
      const [deck] = layer.renderLayer({
        data,
        dataset: table,
        gpuFilter,
        visible: true,
        idx: 0,
        layerCallbacks: {},
        interactionConfig: {brush: {enabled: false, config: {size: 1}}, tooltip: {enabled: false}},
        mapState: {zoom: 7, latitude: 20, longitude: -157, width: 1280, height: 720}
      });
      const props = deck.props as any;
      expect(props.extruded).toBe(false);
      return typeof props.getFillColor === 'function'
        ? props.getFillColor(props.data[index], {})
        : props.getFillColor;
    };
    expect(sample()).toEqual(fill);
    layer.updateLayerVisConfig({hillshadeField: 'height', hillshadeAzimuth: 90});
    const shaded = sample();
    expect(shaded[0]).toBeLessThan(120);
    expect(shaded[3]).toBe(87);
    expect(sample(6)).toEqual(fill);
    expect(sample(0, 2)).toEqual(fill);
    expect(sample()).toEqual(shaded);
    layer.updateLayerVisConfig({hillshadeAzimuth: 270});
    expect(sample()[0]).toBeGreaterThan(120);
    layer.updateLayerVisConfig({hillshadeField: 'missing'});
    expect(sample()).toEqual(fill);
  }
);

test('H3 coverage rendering supplies its own deck.gl component name', () => {
  const table = new KeplerTable({info: {id: 'cells'}, color: [0, 0, 0]}).updateSchema({
    fields: [{name: 'hex_id', type: 'h3'}],
    rows: [[id]]
  });
  const layer = new HexagonIdLayer({
    id: 'coverage',
    dataId: table.id,
    columns: {hex_id: {value: 'hex_id', fieldIdx: 0}}
  });
  const data = layer.formatLayerData({cells: table}, {});
  const [deck] = layer.renderLayer({
    data,
    dataset: table,
    gpuFilter: table.gpuFilter,
    visible: true,
    idx: 0,
    layerCallbacks: {},
    interactionConfig: {brush: {enabled: false, config: {size: 1}}, tooltip: {enabled: false}},
    mapState: {zoom: 7, latitude: 20, longitude: -157, width: 1280, height: 720}
  });
  expect(deck.constructor).toHaveProperty('componentName', 'H3HexagonLayerWithCoverage');
});
