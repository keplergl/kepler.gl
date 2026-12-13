// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerManager} from '@deck.gl/core';
import {NullDevice} from '@luma.gl/test-utils';
import {GeoArrowScatterplotLayer} from '@kepler.gl/deckgl-arrow-layers';
import type KeplerTable from '@kepler.gl/table';
import * as arrow from 'apache-arrow';
import {applyLegendDimming} from './layer-legend-highlight';
import H3 from './h3-hexagon-layer/h3-hexagon-layer';
import S2 from './s2-geometry-layer/s2-geometry-layer';
import A5 from './a5-layer/a5-layer';
import Geohash from './geohash-layer/geohash-layer';
import Icon from './icon-layer/icon-layer';

const dataset = {dataContainer: {numRows: () => 4}, dataRevision: 0} as KeplerTable;
const getRow = row => row;

test.each([H3, S2, A5, Geohash, Icon])(
  '%p highlights the source row across color channels',
  Host => {
    const host = new Host({id: 'features', dataId: 'data'});
    const rows = [{index: 3, id: '8928308280fffff'}, {index: 0}, {index: 2}];
    const getFillColor = () => [10, 20, 30, 100];
    const getLineColor = [40, 50, 60];
    const getRowClass = jest.fn(({index}) => (index === 2 ? -1 : index));
    const draw = (classIndex?: number, dataRevision = 0) =>
      host.renderLayerWithLegend({
        idx: 0,
        visible: true,
        dataset: {...dataset, dataRevision},
        data: {data: rows, getFillColor, getLineColor, textLabels: []},
        gpuFilter: {filterRange: [], filterValueUpdateTriggers: {}},
        mapState: {zoom: 8},
        interactionConfig: {brush: {enabled: false, config: {size: 1}}},
        layerCallbacks: {},
        objectHovered:
          Host === H3 ? {picked: true, object: rows[0], layer: {props: {id: host.id}}} : null,
        legendHighlight:
          classIndex === undefined ? undefined : {layerId: host.id, classIndex, getRowClass}
      });
    expect(host.supportsLegendHighlight).toBe(true);
    const [first, outline] = draw(3);
    expect(rows.map(row => first.props.getFillColor(row)[3])).toEqual([100, 15, 15]);
    if (Host !== Icon) expect(first.props.getLineColor(rows[1])).toEqual([40, 50, 60, 38]);
    if (Host === H3) {
      expect(outline.props.getLineColor(outline.props.data[0])).toEqual(host.config.highlightColor);
    }
    getRowClass.mockClear();
    const [switched, fadedOutline] = draw(0);
    expect(rows.map(row => switched.props.getFillColor(row)[3])).toEqual([15, 100, 15]);
    if (Host === H3) {
      expect(fadedOutline.props.getLineColor(fadedOutline.props.data[0])[3]).toBeLessThan(40);
    }
    expect(getRowClass).not.toHaveBeenCalled();
    getRowClass.mockReturnValue(0);
    expect(draw(0, 1)[0].props.getFillColor(rows[0])[3]).toBe(100);
    expect(draw()[0].props.getFillColor).toBe(getFillColor);
  }
);

let device: NullDevice;
let manager: LayerManager;
beforeEach(() => {
  device = new NullDevice({});
  manager = new LayerManager(device, {});
  manager.setProps({
    onError: error => {
      throw error;
    }
  });
});
afterEach(() => {
  manager.finalize();
  device.destroy();
});

test.each([false, true])('a pinned GeoArrow range reuses all batches (multipoint %s)', multi => {
  const point = new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()));
  const geometry = multi
    ? arrow.vectorFromArray(
        [
          [
            [0, 0],
            [1, 1]
          ],
          [[2, 2]]
        ],
        new arrow.List(new arrow.Field('points', point))
      )
    : arrow.vectorFromArray(
        [
          [0, 0],
          [2, 2]
        ],
        point
      );
  const batch = new arrow.Table({geometry});
  const table = batch.concat(batch);
  const getFillColor = jest.fn((): [number, number, number] => [10, 20, 30]);
  const getRadius = jest.fn(() => 2);
  const getRowClass = jest.fn(({index}) => index);
  const source = new GeoArrowScatterplotLayer({id: 'arrow', data: table, getFillColor, getRadius});
  table.schema.fields[0].metadata.set(
    'ARROW:extension:name',
    multi ? 'geoarrow.multipoint' : 'geoarrow.point'
  );
  const draw = (classIndex: number, opacity = 1) => {
    const [layer] = applyLegendDimming(
      [source.clone({opacity})],
      {legendHighlight: {layerId: source.id, classIndex, getRowClass}, dataset},
      getRow
    );
    manager.setLayers([layer]);
    return layer.getSubLayers();
  };
  const first = draw(1);
  const data = first.map(layer => layer.props.data);
  expect(data).toHaveLength(2);
  const alphas = layers =>
    layers.map(layer => {
      const colors = layer.getAttributeManager().getAttributes().instanceFillColors.value;
      return Array.from({length: layer.props.data.length}, (_, i) => colors[4 * i + 3]);
    });
  expect(alphas(first)).toEqual(
    multi
      ? [
          [38, 38, 255],
          [38, 38, 38]
        ]
      : [
          [38, 255],
          [38, 38]
        ]
  );
  expect(getFillColor).toHaveBeenCalled();
  expect(getRadius).toHaveBeenCalled();
  getRowClass.mockClear();
  getFillColor.mockClear();
  getRadius.mockClear();
  draw(1, 0.5).forEach((layer, i) => expect(layer.props.data).toBe(data[i]));
  expect(getFillColor).not.toHaveBeenCalled();
  expect(getRadius).not.toHaveBeenCalled();
  expect(alphas(draw(2))).toEqual(
    multi
      ? [
          [38, 38, 38],
          [255, 255, 38]
        ]
      : [
          [38, 38],
          [255, 38]
        ]
  );
  expect(getRowClass).not.toHaveBeenCalled();
});
