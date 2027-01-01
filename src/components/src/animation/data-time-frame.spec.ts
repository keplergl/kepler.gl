// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {KeplerGlLayers} from '@kepler.gl/layers';
import SchemaManager from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import {getDefaultFilter} from '@kepler.gl/utils';
import {StateWSyncedTimeFilter, StateWTripGeojson} from 'test/helpers/mock-state';
import {getFlatExportLayers} from '../modals/hubble-utils';
import {getAnimationExportDuration} from '../modals/camera-tour-export';
import {projectDataTimeFrame} from './data-time-frame';
import {filterWindowAt, getDataTimeTargets, getDataTimeSettings} from './data-time';
import type {TimeRangeFilter} from '@kepler.gl/types';

const blocks = (startValue: number, endValue: number) => ({
  dataTime: [
    {
      id: 'clock',
      startTimeMs: 1000,
      endTimeMs: 3000,
      startValue,
      endValue,
      easing: 'linear' as const
    }
  ]
});

test('one shared trip clock seeks in either direction, holds its endpoints and restores the original frame', () => {
  const vis = StateWTripGeojson.visState;
  const [low, high] = vis.animationConfig.domain;
  const config = {...vis.animationConfig, propertyTransitions: blocks(high, low)};
  const source = {...vis, animationConfig: config};
  expect(getDataTimeTargets(source).filter(target => !target.filter)).toHaveLength(1);
  expect(getAnimationExportDuration(source)).toBe(3000);
  for (const [elapsed, expected] of [
    [0, high],
    [2000, Math.round((low + high) / 2)],
    [5000, low]
  ]) {
    expect(projectDataTimeFrame(source, elapsed).animationConfig.currentTime).toBe(expected);
  }
  const renderedTripTime = (elapsed: number) =>
    getFlatExportLayers(
      {...StateWTripGeojson, visState: source},
      {mapIndex: 0, animationTimeMs: elapsed}
    ).find(pass => typeof pass.props.currentTime === 'number')?.props.currentTime;
  expect(renderedTripTime(0) - renderedTripTime(3000)).toBe(high - low);
  expect(projectDataTimeFrame(source, null)).toBe(source);
  const project = SchemaManager.parseSavedConfig(
    SchemaManager.getConfigToSave({...StateWTripGeojson, visState: source})
  );
  expect(project?.visState?.animationConfig?.propertyTransitions).toEqual(
    config.propertyTransitions
  );
});

test('a filter-only frame isolates the target tables, layers and selected window from the saved map', () => {
  const vis = StateWSyncedTimeFilter.visState;
  const original = vis.filters[0];
  const [low, high] = original.domain;
  const filter = {...original, animationWindow: 'point', propertyTransitions: blocks(low, high)};
  const other = {...original, id: 'other'};
  const source = {...vis, filters: [other, filter]};
  const labels = getDataTimeTargets(source)
    .filter(target => target.filter)
    .map(target => target.label);
  expect(new Set(labels).size).toBe(2);
  const oldIndex = vis.datasets[filter.dataId[0]].filteredIndex;
  const middle = Math.round((low + high) / 2);
  const frame = projectDataTimeFrame(source, 2000);
  expect(frame.filters[0]).toBe(other);
  expect(frame.filters[1].value).toEqual([middle, middle]);
  expect(frame.animationConfig).toBe(source.animationConfig);
  const id = filter.dataId[0];
  expect(frame.datasets[id]).not.toBe(vis.datasets[id]);
  expect(frame.datasets[id].dataContainer).toBe(vis.datasets[id].dataContainer);
  expect(vis.datasets[id].filteredIndex).toBe(oldIndex);
  expect(frame.layers.find(layer => layer.config.dataId === id)).not.toBe(
    vis.layers.find(layer => layer.config.dataId === id)
  );
  expect(source.filters[1].value).toBe(original.value);
  expect(projectDataTimeFrame(source, null)).toBe(source);
  expect(getAnimationExportDuration(source)).toBe(3000);
  const project = SchemaManager.parseSavedConfig(
    SchemaManager.getConfigToSave({...StateWSyncedTimeFilter, visState: source})
  );
  expect(project?.visState?.filters?.find(f => f.id === filter.id)?.propertyTransitions).toEqual(
    filter.propertyTransitions
  );
});

test('an animated time filter and a polygon keep only GeoJSON features matching both', () => {
  const table = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]});
  table.updateSchema({
    fields: [
      {name: 'geometry', type: 'geojson', analyzerType: 'GEOMETRY'},
      {name: 'time', type: 'timestamp', analyzerType: 'TIME', format: ''}
    ],
    rows: [1000, 2000, 2000].map((time, i) => [
      {type: 'Feature', geometry: {type: 'Point', coordinates: [i, i]}, properties: {}},
      time
    ])
  });
  const {GeojsonLayer} = KeplerGlLayers;
  const {props} = GeojsonLayer.findDefaultLayerProps(table);
  const layer = new GeojsonLayer({...props[0], id: 'points', dataId: table.id});
  layer.setInitialLayerConfig(table);
  const timeFilter = {
    ...getDefaultFilter({id: 'time', dataId: table.id}),
    ...table.getColumnFilterProps('time'),
    type: 'timeRange',
    name: ['time'],
    fieldIdx: [1],
    domain: [1000, 2000],
    value: [1000, 2000],
    animationWindow: 'point',
    gpu: false,
    propertyTransitions: blocks(1000, 2000)
  };
  const polygon = {
    ...getDefaultFilter({id: 'area', dataId: table.id}),
    type: 'polygon',
    layerId: [layer.id],
    value: {
      id: 'box',
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-1, -1],
            [1.5, -1],
            [1.5, 1.5],
            [-1, 1.5],
            [-1, -1]
          ]
        ]
      }
    }
  };
  const filters = [timeFilter, polygon];
  const datasets = {[table.id]: table.filterTable(filters, [layer])};
  const source = {
    ...StateWSyncedTimeFilter.visState,
    filters,
    datasets,
    layers: [layer],
    layerData: [layer.formatLayerData(datasets, undefined)]
  };
  const frame = projectDataTimeFrame(source, 3000);
  expect(frame.layerData[0].data.map(feature => feature.properties.index)).toEqual([1]);
  expect(source.layerData[0].data.map(feature => feature.properties.index)).toEqual([0, 1]);
});

test('invalid schedules and absent targets leave live state untouched', () => {
  const state = {
    ...StateWTripGeojson.visState,
    layers: [],
    filters: [],
    animationConfig: {domain: [0, 100], propertyTransitions: blocks(0, 100)}
  };
  expect(projectDataTimeFrame(state, 2000)).toBe(state);
  const malformed = {
    ...state,
    layers: [{type: 'trip'}],
    animationConfig: {...state.animationConfig, propertyTransitions: blocks(-1, 101)}
  };
  expect(projectDataTimeFrame(malformed, 1000)).toBe(malformed);
});

test('free windows keep their width at domain boundaries and interval windows select the final bin', () => {
  const filter = {domain: [100, 300], value: [150, 200], syncTimelineMode: 0} as TimeRangeFilter;
  expect(filterWindowAt(filter, 290)).toEqual([250, 300]);
  expect(filterWindowAt({...filter, syncTimelineMode: 1}, 110)).toEqual([100, 150]);
  const interval = {
    ...filter,
    animationWindow: 'interval',
    dataId: ['d'],
    plotType: {interval: 'h'},
    timeBins: {d: {h: [{x0: 200, x1: 300}]}}
  } as unknown as TimeRangeFilter;
  expect(filterWindowAt(interval, 300)).toEqual([200, 299]);
  expect(filterWindowAt(interval, 150)).toBeNull();
  expect(filterWindowAt({...interval, timeBins: undefined}, 150)).toEqual([150, 200]);
});

test.each([true, false])(
  'numeric bounds drive native filtering in either seek direction (gpu=%s)',
  gpu => {
    const table = new KeplerTable({info: {id: 'depth'}, color: [0, 0, 0]});
    table.updateSchema({
      fields: [{name: 'z', type: 'real', analyzerType: 'FLOAT'}],
      rows: [[-5], [-2.5], [0], [2]]
    });
    const filter = {
      ...getDefaultFilter({id: 'depth-filter', dataId: table.id}),
      ...table.getColumnFilterProps('z'),
      type: 'range',
      name: ['z'],
      fieldIdx: [0],
      domain: [-5, 2],
      value: [0, 2],
      gpu,
      gpuChannel: [0],
      fixedDomain: true,
      enabled: true,
      propertyTransitions: {rangeMin: blocks(0, -5).dataTime, rangeMax: blocks(2, 0).dataTime}
    };
    const source = {
      ...StateWSyncedTimeFilter.visState,
      filters: [filter],
      datasets: {depth: table.filterTable([filter], [])},
      layers: [],
      layerData: []
    };
    expect(getAnimationExportDuration(source)).toBe(3000);
    const saved = SchemaManager.getConfigToSave({...StateWSyncedTimeFilter, visState: source});
    expect(
      SchemaManager.parseSavedConfig(saved)?.visState?.filters?.[0]?.propertyTransitions
    ).toEqual(filter.propertyTransitions);
    for (const ms of [2000, 3000, 2000, 0]) {
      const frame = projectDataTimeFrame(source, ms);
      const value = ms === 0 ? [0, 2] : ms === 2000 ? [-2.5, 1] : [-5, 0];
      expect(frame.filters[0].value).toEqual(value);
      const result = frame.datasets.depth;
      const {filterRange, filterValueAccessor} = result.gpuFilter;
      const read = filterValueAccessor(result.dataContainer)();
      const visible = gpu
        ? result.filteredIndex.filter(index => {
            const v = Number(read({index})[0]);
            return v >= filterRange[0][0] && v <= filterRange[0][1];
          })
        : result.filteredIndex;
      expect(visible).toEqual(ms === 0 ? [2, 3] : ms === 2000 ? [1, 2] : [0, 1, 2]);
    }
    expect(filter.value).toEqual([0, 2]);
    expect(projectDataTimeFrame(source, null)).toBe(source);
  }
);

test('range tracks preserve a fixed bound, clamp crossings and skip disabled or invalid input', () => {
  const filter = {...getDefaultFilter({id: 'r'}), type: 'range', domain: [-10, 10], value: [-2, 2]};
  const evaluate = (min?: number, max?: number, extra = {}) =>
    getDataTimeSettings(
      {
        filters: [
          {
            ...filter,
            propertyTransitions: {
              rangeMin: min === undefined ? [] : blocks(0, min).dataTime,
              rangeMax: max === undefined ? [] : blocks(0, max).dataTime
            },
            ...extra
          }
        ]
      },
      3000
    ).changedFilters.get('r')?.value;
  expect(evaluate(-4.125)).toEqual([-4.125, 2]);
  expect(evaluate(undefined, -5)).toEqual([-2, -2]);
  expect(evaluate(5)).toEqual([2, 2]);
  expect(evaluate(6, 4)).toEqual([4, 4]);
  expect(evaluate(12)).toBeUndefined();
  expect(evaluate(1, 2, {enabled: false})).toBeUndefined();
  expect(evaluate(1, 2, {domain: [0, NaN]})).toBeUndefined();
});
