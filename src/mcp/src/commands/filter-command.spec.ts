// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerClasses} from '@kepler.gl/layers';
import {INITIAL_VIS_STATE, visStateReducer} from '@kepler.gl/reducers';
import KeplerTable from '@kepler.gl/table';
import {getFilterCommand} from './filter-command';
import type {KeplerContext, RoomCommandResult} from './types';

async function setup(tableOptions = {}, data?: any) {
  const dataset = new KeplerTable({
    info: {id: 'trips'},
    color: [255, 0, 0],
    ...tableOptions
  } as any);
  await dataset.importData({
    data:
      data ??
      ({
        fields: [
          {name: 'lat', type: 'real'},
          {name: 'lng', type: 'real'},
          {name: 'count', type: 'integer'},
          {name: 'kind', type: 'string'},
          {name: 'open', type: 'boolean'},
          {name: 'time', type: 'timestamp'}
        ],
        rows: [
          [1, 1, 10, 'park', true, '2026-01-01T00:00:00Z'],
          [2, 2, 20, 'road', false, '2026-01-02T00:00:00Z'],
          [30, 30, 30, 'park', true, '2026-01-03T00:00:00Z']
        ]
      } as any)
  });
  const columns = {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}};
  const layers = ['points', 'icons'].map(
    id => new LayerClasses.point({id, dataId: 'trips', columns})
  );
  layers.push(new LayerClasses.trip({id: 'trip', dataId: 'trips'}) as any);
  let state: any = {
    ...INITIAL_VIS_STATE,
    datasets: {trips: dataset},
    layers,
    layerData: layers.map(() => ({data: []}))
  };
  const dispatch = jest.fn(action => {
    state = visStateReducer(state, action);
  });
  const command = getFilterCommand({
    getVisState: () => state,
    dispatch
  } as unknown as KeplerContext);
  return {
    dispatch,
    state: () => state,
    run: async (input: unknown) =>
      (await command.execute({} as any, input)) as RoomCommandResult<any>
  };
}

it.each([
  ['count', [15, null], [15, 30], 2],
  ['count', [0, 20], [10, 20], 2],
  ['kind', ['park'], ['park'], 2],
  ['open', false, false, 1]
])('filters %s by %j', async (field, value, applied, visible) => {
  const {run, state} = await setup();
  const result = await run({action: 'create', dataId: 'trips', field, value});
  expect(result).toMatchObject({
    success: true,
    data: {
      fields: [field],
      value: applied,
      inverted: false,
      enabled: true,
      visibleCounts: {trips: visible}
    }
  });
  expect(state().filters).toHaveLength(1);
  expect(state().filters[0].id).toBe(result.data.filterId);
});

it('updates, inverts, disables, lists and removes a filter by its ID', async () => {
  const {run, state} = await setup();
  const {filterId} = (
    await run({action: 'create', dataId: 'trips', field: 'kind', value: ['park']})
  ).data;
  const update = input => run({action: 'update', filterId, ...input});
  expect((await update({value: ['road']})).data.visibleCounts.trips).toBe(1);
  expect((await update({inverted: true})).data).toMatchObject({
    inverted: true,
    visibleCounts: {trips: 2}
  });
  expect((await update({enabled: false})).data).toMatchObject({
    enabled: false,
    visibleCounts: {trips: 3}
  });
  expect((await run({action: 'get'})).data.filters).toMatchObject([
    {filterId, type: 'multiSelect', value: ['road'], domain: ['park', 'road']}
  ]);
  expect(await run({action: 'remove', filterId})).toMatchObject({
    success: true,
    data: {visibleCounts: {trips: 3}}
  });
  expect(state().filters).toEqual([]);
});

it('filters layers by a polygon and edits its outline and layers', async () => {
  const {run, state} = await setup();
  const polygon = [
    [0, 0],
    [5, 0],
    [5, 5],
    [0, 5]
  ];
  const created = await run({action: 'create', polygon, layerIds: ['points', 'icons']});
  expect(created).toMatchObject({
    success: true,
    data: {
      type: 'polygon',
      layerIds: ['points', 'icons'],
      polygon: [...polygon, polygon[0]],
      visibleCounts: {trips: 2}
    }
  });
  expect(state().editor.selectedFeature).toBeNull();
  const {filterId} = created.data;
  const smaller = polygon.map(point => point.map(value => value * 0.3));
  expect(
    await run({action: 'update', filterId, polygon: smaller, layerIds: ['points']})
  ).toMatchObject({success: true, data: {layerIds: ['points'], visibleCounts: {trips: 1}}});
  expect(state().filters[0].value.properties).toMatchObject({filterId, bbox: [0, 0, 1.5, 1.5]});
  expect(await run({action: 'update', filterId, value: ['park']})).toMatchObject({success: false});
});

it('rejects invalid filters without changing the map', async () => {
  const {run, dispatch} = await setup();
  const triangle = [
    [0, 0],
    [1, 0],
    [1, 1]
  ];
  for (const input of [
    {dataId: 'missing', field: 'count', value: [1, 2]},
    {dataId: 'trips', field: 'missing', value: [1, 2]},
    {dataId: 'trips', field: 'time', value: [1, 2]},
    {dataId: 'trips', field: 'count'},
    {dataId: 'trips', field: 'count', value: [20, 10]},
    {dataId: 'trips', field: 'count', value: [100, 200]},
    {dataId: 'trips', field: 'count', value: ['10', '20']},
    {dataId: 'trips', field: 'kind', value: ['sea']},
    {dataId: 'trips', field: 'open', value: ['true']},
    {polygon: triangle},
    {layerIds: ['points']},
    {polygon: triangle, layerIds: ['missing']},
    {polygon: triangle, layerIds: ['trip']},
    {polygon: [triangle[0], triangle[1], triangle[0]], layerIds: ['points']}
  ])
    expect(await run({action: 'create', ...input})).toMatchObject({success: false});
  for (const action of ['update', 'remove'])
    for (const filterId of [undefined, 'missing'])
      expect(await run({action, filterId, enabled: false})).toMatchObject({success: false});
  expect(dispatch).not.toHaveBeenCalled();
});

it('allows only the filters that tile datasets support', async () => {
  const {run, state} = await setup({
    supportedFilterTypes: ['real', 'integer', 'boolean'],
    disableDataOperation: true
  });
  const filter = {action: 'create', dataId: 'trips', field: 'count', value: [10, 20]};
  expect(await run({...filter, inverted: true})).toMatchObject({success: false});
  expect(await run({...filter, field: 'kind', value: ['park']})).toMatchObject({success: false});
  expect(state().filters).toEqual([]);
  expect(await run(filter)).toMatchObject({success: true, data: {visibleCounts: {trips: null}}});
});

describe('vector tile fields', () => {
  const range = {type: 'range', gpu: true};
  const tileFields = [
    {name: 'open', type: 'boolean', filterProps: {...range, domain: [0, 1], value: [0, 1]}},
    {
      name: 'empty',
      type: 'real',
      metadata: {emptyTileSample: true},
      filterProps: {...range, domain: [0, 1], value: [0, 1]}
    },
    {name: 'unknown', type: 'real', filterProps: {...range, domain: [NaN, NaN], value: [NaN, NaN]}},
    {name: 'known', type: 'real', filterProps: {...range, domain: [0, 50], value: [0, 50]}},
    {name: 'kind', type: 'string', filterProps: {type: 'multiSelect', domain: ['park'], value: []}},
    {name: 'unlisted', type: 'string', filterProps: {type: 'multiSelect', value: []}}
  ].map((field, fieldIdx) => ({
    ...field,
    id: field.name,
    fieldIdx,
    filterProps: {...field.filterProps, fieldType: field.type}
  }));
  const tileSetup = async () => {
    return setup(
      {
        info: {id: 'trips', type: 'vector-tile'},
        supportedFilterTypes: ['real', 'integer', 'boolean', 'string', 'timestamp'],
        disableDataOperation: true
      },
      {fields: tileFields, rows: []}
    );
  };

  it.each([
    ['open', true, [1, 1], false, [0, 0]],
    ['empty', [100, 200], [100, 200], [0.5, 300], [0.5, 300]],
    ['unknown', [10, 20], [10, 20], [5, 30], [5, 30]],
    ['known', [10, 200], [10, 50], [null, 20], [0, 20]],
    ['kind', ['road'], ['road'], ['park', 'sea'], ['park', 'sea']],
    ['unlisted', ['road'], ['road'], ['sea'], ['sea']]
  ])('creates and updates a filter on %s', async (field, value, applied, next, nextApplied) => {
    const {run, state} = await tileSetup();
    const created = await run({action: 'create', dataId: 'trips', field, value});
    expect(created).toMatchObject({success: true});
    expect(state().filters[0].value).toEqual(applied);
    if (typeof value === 'boolean') expect(created.data.value).toBe(value);
    const {filterId} = created.data;
    expect(await run({action: 'update', filterId, value: next})).toMatchObject({success: true});
    expect(state().filters[0].value).toEqual(nextApplied);
  });

  it('widens the domain for requested values and rejects unusable ones', async () => {
    const {run, state} = await tileSetup();
    const create = input => run({action: 'create', dataId: 'trips', ...input});
    for (const input of [
      {field: 'open', value: [0, 1]},
      {field: 'empty', value: [100, null]},
      {field: 'unknown', value: [null, 20]},
      {field: 'known', value: [100, 200]},
      {field: 'kind', value: [5]}
    ])
      expect(await create(input)).toMatchObject({success: false});
    expect(state().filters).toEqual([]);
    await create({field: 'empty', value: [100, 200]});
    await create({field: 'kind', value: ['road']});
    expect(state().filters.map(({domain}) => domain)).toEqual([
      [0, 200],
      ['park', 'road']
    ]);
  });
});
