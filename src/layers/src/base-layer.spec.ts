// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {KeplerTable} from '@kepler.gl/table';
import A5Layer from './a5-layer/a5-layer';
import GeohashLayer from './geohash-layer/geohash-layer';
import HexagonIdLayer from './h3-hexagon-layer/h3-hexagon-layer';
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
