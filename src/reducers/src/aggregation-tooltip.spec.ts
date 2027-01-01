// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {VisStateActions} from '@kepler.gl/actions';
import {WebMercatorViewport} from '@deck.gl/core';
import {AGGREGATION_TYPES, ALL_FIELD_TYPES} from '@kepler.gl/constants';
import type {VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import {processCsvData} from '@kepler.gl/processors';

import {getLayerHoverProp} from './layer-utils';
import reducer from './vis-state';
import {INITIAL_VIS_STATE} from './vis-state-updaters';

const reduce = reducer as (state: VisState, action: unknown) => VisState;

const csv = `id,lat,lng,weight,group,start,end
1,37.775,-122.419,10,A,2024-01-01T00:00:00Z,2024-01-03T00:00:00Z
2,37.775,-122.419,20,A,2024-01-02T00:00:00Z,2024-01-04T00:00:00Z
3,37.775,-122.419,30,B,2024-01-03T00:00:00Z,2024-01-05T00:00:00Z
4,37.775,-122.419,-5,B,2024-01-04T00:00:00Z,2024-01-06T00:00:00Z`;

function createMap(type: 'grid' | 'hexagon' | 'cluster') {
  const parsed = processCsvData(csv);
  if (!parsed) throw new Error('Expected parsed CSV');
  const table = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]}).updateSchema(parsed);
  const state = reduce(
    {...INITIAL_VIS_STATE, datasets: {points: table}},
    VisStateActions.addLayer({
      id: 'cells',
      type,
      config: {
        dataId: 'points',
        columns: {lat: 'lat', lng: 'lng'},
        colorField: {name: 'weight', type: ALL_FIELD_TYPES.integer},
        tooltipFields: ['id', 'weight'],
        visConfig: {colorAggregation: AGGREGATION_TYPES.average}
      }
    })
  );
  return reduce(
    reduce(state, VisStateActions.addFilter('points')),
    VisStateActions.setFilter(0, 'name', 'group')
  );
}

function pickCell(state: VisState) {
  const [layer] = state.layers;
  const [deckLayer] = layer.renderLayer({
    data: state.layerData[0],
    gpuFilter: state.datasets.points.gpuFilter,
    layerCallbacks: {onSetLayerDomain: jest.fn()},
    mapState: {zoom: 10},
    idx: 0,
    visible: true
  });
  const deck = deckLayer as any;
  const viewport = new WebMercatorViewport({longitude: -122.419, latitude: 37.775, zoom: 10});
  deck.context = {viewport};
  const points = deck.props.data;
  const pointIndices = points.map((_, i) => i);
  const value = [deck.props.getColorValue(points), deck.props.getElevationValue(points)];
  // All fixture points share a coordinate. Stub only deck.gl's bin lookup to avoid WebGL.
  deck.state = {
    aggregatorViewport: viewport,
    cellOriginCommon: [0, 0],
    cellSizeCommon: [1, 1],
    radiusCommon: 1,
    aggregator: {getBin: () => ({id: [0, 0], pointIndices, value, count: points.length})}
  };
  return deck.getPickingInfo({info: {index: 0, picked: true, layer: deck}});
}

const tooltip = (state: VisState, hoverInfo: VisState['hoverInfo']) =>
  getLayerHoverProp({...state, hoverInfo, layersToRender: {cells: true}})?.data;

test.each(['grid', 'hexagon'] as const)(
  '%s tooltip uses the time interval and preceding category filter',
  type => {
    let state = reduce(createMap(type), VisStateActions.setFilter(0, 'value', ['A']));
    state = reduce(state, VisStateActions.addFilter('points'));
    state = reduce(state, VisStateActions.setFilter(1, 'name', 'start'));
    state = reduce(state, VisStateActions.setFilter(1, 'endName', 'end'));
    const time = Date.parse('2024-01-04T00:00:00Z');
    state = reduce(state, VisStateActions.setFilter(1, 'value', [time, time]));

    expect(tooltip(state, pickCell(state))).toMatchObject({
      points: [{index: 1}],
      colorValue: 20,
      aggregatedData: {id: {value: 2}, weight: {value: 20}}
    });
  }
);

test.each(['grid', 'hexagon'] as const)(
  'a pinned %s tooltip closes on filtering, and a fresh pick reports the new aggregate',
  type => {
    const state = createMap(type);
    const info = pickCell(state);
    expect(tooltip(state, info)).toMatchObject({
      points: [{index: 0}, {index: 1}, {index: 2}, {index: 3}],
      colorValue: 13.75
    });
    const hovered = reduce(state, VisStateActions.onLayerHover(info, 0));
    const pinned = reduce(hovered, VisStateActions.onLayerClick(info));
    expect(pinned.clicked).toBe(info);
    const filtered = reduce(pinned, VisStateActions.setFilter(0, 'value', ['A']));
    expect(filtered.clicked).toBeNull();
    expect(filtered.hoverInfo).toMatchObject({picked: false, mapIndex: 0});
    expect(tooltip(filtered, pickCell(filtered))).toMatchObject({
      points: [{index: 0}, {index: 1}],
      colorValue: 15
    });
  }
);

test.each(['grid', 'hexagon'] as const)(
  'a pinned %s bin survives a metadata update and closes when its GPU range changes',
  type => {
    let state = createMap(type);
    state = reduce(
      state,
      VisStateActions.createOrUpdateFilter('weights', 'points', 'weight', [10, 30])
    );
    const info = pickCell(state);
    expect(tooltip(state, info)).toMatchObject({points: [{index: 0}, {index: 1}, {index: 2}]});
    state = reduce(
      reduce(state, VisStateActions.onLayerHover(info, 0)),
      VisStateActions.onLayerClick(info)
    );
    const data = state.layerData[0].data;
    state = reduce(
      state,
      VisStateActions.updateDatasetProps('points', {metadata: {tile3dAccessToken: 'updated'}})
    );
    expect(state.clicked).toBe(info);
    expect(state.hoverInfo?.picked).toBe(true);

    const index = state.filters.findIndex(filter => filter.id === 'weights');
    state = reduce(state, VisStateActions.setFilter(index, 'value', [20, 20]));
    expect(state.layerData[0].data).toBe(data);
    expect(state.clicked).toBeNull();
    expect(state.hoverInfo).toMatchObject({picked: false, object: null, mapIndex: 0});
    expect(tooltip(state, pickCell(state))).toMatchObject({points: [{index: 1}], colorValue: 20});
  }
);

test.each(['grid', 'hexagon', 'cluster'] as const)(
  '%s tooltip aggregates only fields compatible with the selected measure',
  type => {
    const state = createMap(type);
    const [layer] = state.layers;
    const table = state.datasets.points;
    const fields = table.fields.filter(field => ['weight', 'group'].includes(field.name));
    const bin = {points: [{index: 0}, {index: 1}, {index: 2}]};
    const aggregate = (measure: string) => {
      layer.updateLayerVisConfig({colorAggregation: measure});
      return layer.getHoverData(bin, table.dataContainer, fields).aggregatedData;
    };
    expect(aggregate(AGGREGATION_TYPES.sum)).toEqual({weight: {measure: 'sum', value: 60}});
    expect(aggregate(AGGREGATION_TYPES.average)).toEqual({weight: {measure: 'average', value: 20}});
    expect(aggregate(AGGREGATION_TYPES.mode)).toEqual({group: {measure: 'mode', value: 'A'}});
    expect(aggregate(AGGREGATION_TYPES.countUnique)).toEqual({
      group: {measure: 'countUnique', value: 2}
    });
  }
);
