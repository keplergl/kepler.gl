// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import * as arrow from 'apache-arrow';
import {ALL_FIELD_TYPES, GEOARROW_EXTENSIONS, GEOARROW_METADATA_KEY} from '@kepler.gl/constants';
import {KeplerTable} from '@kepler.gl/table';
import A5Layer from './a5-layer/a5-layer';
import GeohashLayer from './geohash-layer/geohash-layer';
import HexagonIdLayer from './h3-hexagon-layer/h3-hexagon-layer';
import PointLayer from './point-layer/point-layer';
import S2GeometryLayer from './s2-geometry-layer/s2-geometry-layer';

describe('far walls of 3D cells', () => {
  const cullMode = (
    [LayerClass, column, id, heightField]: [any, string, string, string],
    heights: (number | null)[],
    visConfig: Record<string, unknown>
  ) => {
    const dataset = new KeplerTable({info: {id: 'cells'}, color: [1, 2, 3]}).updateSchema({
      fields: [
        {name: 'cell', type: ALL_FIELD_TYPES.string},
        {name: 'height', type: ALL_FIELD_TYPES.real}
      ],
      rows: heights.map(height => [id, height])
    } as any);
    const layer = new LayerClass({
      dataId: dataset.id,
      columns: {[column]: {value: 'cell', fieldIdx: 0}}
    });
    layer.updateLayerConfig({[heightField]: dataset.fields[1]});
    layer.updateLayerVisConfig(visConfig);
    layer.updateLayerDomain({[dataset.id]: dataset});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    expect(data.data).toHaveLength(heights.length);
    const [rendered] = layer.renderLayer({
      data,
      gpuFilter: dataset.gpuFilter,
      interactionConfig: {tooltip: {enabled: false}, brush: {enabled: false, config: {size: 1}}},
      mapState: {zoom: 4},
      visible: true
    });
    expect(rendered.props.parameters.depthTest).toBe(true);
    return rendered.props.parameters.cullMode;
  };

  test.each([
    ['S2', [S2GeometryLayer, 'token', '89c25a31', 'heightField']],
    ['geohash', [GeohashLayer, 'token', '9q8yy', 'heightField']],
    ['A5', [A5Layer, 'token', '4f0a216000000000', 'heightField']],
    ['H3', [HexagonIdLayer, 'hex_id', '85283473fffffff', 'sizeField']]
  ] as [string, [any, string, string, string]][])(
    'are hidden for %s, unless a cell goes below its base',
    (_name, cell) => {
      const fixed = {enable3d: true, fixedHeight: true};
      expect(cullMode(cell, [100, 50, null], fixed)).toBe('back');
      expect(cullMode(cell, [100, -50, null], fixed)).toBeUndefined();
      // Without fixed height, the lowest value maps to the lowest height, which is not negative.
      expect(cullMode(cell, [100, -50, null], {...fixed, fixedHeight: false})).toBe('back');
      expect(cullMode(cell, [100, 50, null], {...fixed, enable3d: false})).toBeUndefined();
    }
  );
});

describe('column mode changes', () => {
  const xs = [0, 1, 2];
  const csvTable = () =>
    new KeplerTable({info: {id: 'points'}, color: [1, 2, 3]}).updateSchema({
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'geometry', type: ALL_FIELD_TYPES.geojson}
      ],
      rows: xs.map(x => [x, x + 10, {type: 'Point', coordinates: [x + 50, x + 40]}])
    } as any);
  const arrowTable = () =>
    new KeplerTable({info: {id: 'points', format: 'arrow'}, color: [1, 2, 3]} as any).updateSchema({
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {
          name: 'geometry',
          type: ALL_FIELD_TYPES.geoarrow,
          metadata: new Map([[GEOARROW_METADATA_KEY, GEOARROW_EXTENSIONS.POINT]])
        }
      ],
      cols: [
        arrow.vectorFromArray(xs, new arrow.Float64()),
        arrow.vectorFromArray(
          xs.map(x => x + 10),
          new arrow.Float64()
        ),
        arrow.vectorFromArray(
          xs.map(x => [x + 50, x + 40]),
          new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64(), false))
        )
      ],
      rows: []
    } as any);
  const pointLayer = (columnMode: string) => {
    const geometry = {value: 'geometry', fieldIdx: 2};
    return new PointLayer({
      dataId: 'points',
      columnMode,
      columns: {
        lat: {value: 'lat', fieldIdx: 0},
        lng: {value: 'lng', fieldIdx: 1},
        geojson: geometry,
        geoarrow: geometry
      }
    });
  };
  // Arrow points are drawn from the vector; other points from the row positions.
  const positions = (layer: PointLayer, layerData: any) =>
    layer.geoArrowVector
      ? Array.from(layer.geoArrowVector, (row: any) => Array.from(row))
      : layerData.data.map(d => d.position);

  test.each([
    ['row', 'points', 'geojson', csvTable],
    ['row', 'geojson', 'points', csvTable],
    ['Arrow', 'points', 'geoarrow', arrowTable],
    ['Arrow', 'geoarrow', 'points', arrowTable]
  ])('rebuild %s points from %s to %s and back', (_name, initial, other, createTable) => {
    const datasets = {points: createTable()};
    const layer = pointLayer(initial);
    let data: any = layer.formatLayerData(datasets, undefined);
    const initialPositions = positions(layer, data);

    for (const columnMode of [other, initial]) {
      layer.updateLayerConfig({columnMode});
      data = layer.formatLayerData(datasets, data);
      const fresh = pointLayer(columnMode);
      const expected = positions(fresh, fresh.formatLayerData(datasets, undefined));
      expect(positions(layer, data)).toEqual(expected);
      expect(layer.meta).toEqual(fresh.meta);
    }
    expect(positions(layer, data)).toEqual(initialPositions);

    const {dataToFeature, geoArrowVector} = layer;
    expect((layer.formatLayerData(datasets, data) as any).data).toBe(data.data);
    expect(layer.dataToFeature).toBe(dataToFeature);
    expect(layer.geoArrowVector).toBe(geoArrowVector);
  });

  test('do not affect layers without a column mode', () => {
    const dataset = new KeplerTable({info: {id: 'cells'}, color: [1, 2, 3]}).updateSchema({
      fields: [{name: 'cell', type: ALL_FIELD_TYPES.string}],
      rows: [['9q8yy']]
    } as any);
    const layer = new GeohashLayer({
      dataId: dataset.id,
      columns: {token: {value: 'cell', fieldIdx: 0}}
    });
    const updateLayerMeta = jest.spyOn(layer, 'updateLayerMeta');
    const data: any = layer.formatLayerData({cells: dataset}, undefined);
    expect((layer.formatLayerData({cells: dataset}, data) as any).data).toBe(data.data);
    expect(updateLayerMeta).toHaveBeenCalledTimes(1);
  });
});
