// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {createStore, applyMiddleware} from 'redux';
import {taskMiddleware} from '@kepler.gl/tasks';
import {keplerGlReducer} from '@kepler.gl/reducers';
import type {KeplerGlState} from '@kepler.gl/reducers';
import {ActionTypes, addDataToMap, loadMapStyles, registerEntry, wrapTo} from '@kepler.gl/actions';
import {DatasetType, SURFACE_FOG_TYPE} from '@kepler.gl/constants';
import {processArrowTable} from '@kepler.gl/processors';
import {Field, FixedSizeList, Float64, Struct, Table, vectorFromArray} from 'apache-arrow';
import {KeplerTable} from '@kepler.gl/table';
import {
  getOpenProjectCommand,
  getSaveProjectCommand,
  getProjectStatusCommand
} from './project-commands';
import {getLayerOptionsCommand} from './layer-options-command';
import {getLoadDataCommand} from './load-data-command';
import {getLayerLabelsCommand, getSetLayerLabelsCommand} from './layer-labels-command';
import {getTooltipFieldsCommand, getSetTooltipFieldsCommand} from './tooltip-fields-command';
import type {KeplerContext, RoomCommand, RoomCommandResult} from './types';

const camera = {latitude: 19, longitude: -155, zoom: 8, bearing: 10, pitch: 20};
const animation = [
  {
    id: 'lower',
    startValue: 5900,
    endValue: 900,
    startTimeMs: 0,
    endTimeMs: 2000,
    easing: 'easeInOut'
  }
];

// A complete saved-map fixture with two datasets sharing one filter.
function fixture() {
  return {
    info: {app: 'kepler.gl', title: 'Hawaii', description: 'Two observations'},
    datasets: ['first', 'second'].map((id, i) => ({
      version: 'v1',
      data: {
        id,
        label: id,
        color: [40, 100, 200],
        type: DatasetType.EXTERNALLY_HOSTED,
        metadata: {source: `https://example.com/${id}.csv`, format: 'csv'},
        fields: [
          {name: 'lat', type: 'real'},
          {name: 'lng', type: 'real'},
          {name: 'value', type: 'integer'}
        ],
        allData: [
          [19.5 + i, -155.5, 5],
          [20.5 + i, -156.5, 20]
        ]
      }
    })),
    config: {
      version: 'v1',
      config: {
        mapState: camera,
        visState: {
          layers: ['first', 'second'].map(id => ({
            id: `${id}-points`,
            type: 'point',
            config: {
              dataId: id,
              label: id,
              color: [10, 20, 30],
              isVisible: true,
              columns: {lat: 'lat', lng: 'lng'},
              visConfig: {radius: 12, opacity: 0.6, filled: true}
            }
          })),
          filters: [
            {
              id: 'shared',
              dataId: ['first', 'second'],
              name: ['value', 'value'],
              type: 'range',
              value: [5, 10],
              enlarged: false
            }
          ],
          effects: [
            {
              id: 'fog',
              type: SURFACE_FOG_TYPE,
              isEnabled: true,
              parameters: {height: 5900},
              animation: {height: animation}
            }
          ],
          cameraBookmarks: [{id: 'hawaii', name: 'Hawaii', camera}],
          interactionConfig: {
            tooltip: {
              enabled: true,
              fieldsToShow: {
                first: [{name: 'value', format: null}],
                second: [{name: 'value', format: null}]
              }
            }
          }
        }
      }
    }
  };
}

function setup() {
  const store = createStore(keplerGlReducer, applyMiddleware(taskMiddleware));
  store.dispatch(registerEntry({id: 'map'}));
  const ctx = {
    getKeplerState: () => (store.getState() as {map: KeplerGlState}).map,
    getVisState: () => (store.getState() as {map: KeplerGlState}).map.visState,
    dispatch: jest.fn(action => store.dispatch(wrapTo('map', action)))
  } as unknown as KeplerContext;
  return {ctx};
}

async function execute(command: RoomCommand, input: unknown, signal?: AbortSignal) {
  return (await command.execute({signal} as any, input)) as RoomCommandResult<any>;
}

function abortController() {
  const controller = new AbortController();
  // Jest's older jsdom lacks the method supplied by current browsers and Node.
  controller.signal.throwIfAborted ??= () => {
    if (controller.signal.aborted) throw controller.signal.reason;
  };
  return controller;
}

function serve(raw: unknown) {
  global.fetch = jest.fn(
    async url =>
      ({
        ok: true,
        json: async () =>
          ['localhost', 'example.com'].includes(new URL(String(url)).hostname)
            ? raw
            : {version: 8, sources: {}, layers: []}
      } as Response)
  );
}

// loaders.gl needs a streaming File, which jsdom does not provide.
async function withNodeFileApi<T>(load: () => Promise<T>): Promise<T> {
  const {Blob, File, Response} = global;
  Object.assign(global, {
    Blob: require('node:buffer').Blob,
    File: require('node:buffer').File,
    Response: require('node-fetch').Response
  });
  try {
    return await load();
  } finally {
    Object.assign(global, {Blob, File, Response});
  }
}

const originalFetch = global.fetch;
beforeEach(() => serve(fixture()));
afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

it('round-trips the complete embedded project after both original URLs are unavailable', async () => {
  const {ctx} = setup();
  const opened = await execute(getOpenProjectCommand(ctx), {
    url: 'https://example.com/project.json'
  });
  expect(opened).toMatchObject({success: true, data: {status: 'loaded', warnings: []}});
  expect(
    await execute(getSetLayerLabelsCommand(ctx), {
      layerId: 'first-points',
      labels: [
        {
          field: 'value',
          size: 24,
          color: [10, 20, 30],
          anchor: 'middle',
          alignment: 'bottom',
          weight: 600,
          outlineWidth: 0.5,
          outlineColor: [0, 0, 0, 255],
          background: true,
          backgroundColor: [10, 20, 30, 180],
          collisionEnabled: true
        },
        {field: 'lat', size: 12}
      ]
    })
  ).toMatchObject({success: true});
  expect(
    await execute(getSetTooltipFieldsCommand(ctx), {
      dataId: 'first',
      fields: ['lng', 'value', 'lat']
    })
  ).toMatchObject({success: true});
  const labelsBefore = await execute(getLayerLabelsCommand(ctx), {layerId: 'first-points'});
  const tooltipsBefore = await execute(getTooltipFieldsCommand(ctx), {dataId: 'first'});
  const saved = await execute(getSaveProjectCommand(ctx), {
    dataMode: 'embedded',
    includeCredentials: false
  });
  expect(saved.success).toBe(true);
  const project = JSON.parse(saved.data.artifact.text);
  expect(project.datasets.map(dataset => dataset.data.allData.length)).toEqual([2, 2]);
  const other = setup();
  global.fetch = jest.fn(async url => {
    if (url === 'https://example.com/portable.json')
      return {ok: true, json: async () => project} as Response;
    if (String(url).endsWith('.csv')) throw new Error('Original dataset URLs are unavailable');
    // Basemap styles remain remote independently of the embedded datasets.
    return {ok: true, json: async () => ({version: 8, sources: {}, layers: []})} as Response;
  });
  expect(
    await execute(getOpenProjectCommand(other.ctx), {url: 'https://example.com/portable.json'})
  ).toMatchObject({success: true});
  expect(global.fetch).not.toHaveBeenCalledWith('https://example.com/first.csv', expect.anything());
  expect(global.fetch).not.toHaveBeenCalledWith(
    'https://example.com/second.csv',
    expect.anything()
  );
  const state = other.ctx.getKeplerState!()!;
  expect(state.mapState).toMatchObject(camera);
  expect(state.visState.mapInfo).toMatchObject({title: 'Hawaii', description: 'Two observations'});
  expect(state.visState.layers.map(layer => layer.config.visConfig)).toEqual([
    expect.objectContaining({radius: 12, opacity: 0.6}),
    expect.objectContaining({radius: 12, opacity: 0.6})
  ]);
  expect(state.visState.filters).toEqual([
    expect.objectContaining({id: 'shared', dataId: ['first', 'second'], value: [5, 10]})
  ]);
  for (const table of Object.values(state.visState.datasets)) {
    expect(table.dataContainer.numRows()).toBe(2);
    // Range filters run on the GPU; filteredIndex contains the CPU candidates.
    const getFilterValue = table.gpuFilter.filterValueAccessor(table.dataContainer)();
    const visibleRows = table.filteredIndex.filter(index =>
      getFilterValue({index}).every((value, channel) => {
        const [min, max] = table.gpuFilter.filterRange[channel];
        return typeof value === 'number' && value >= min && value <= max;
      })
    );
    expect(visibleRows).toEqual([0]);
  }
  expect(state.visState.effects[0]).toMatchObject({id: 'fog', animation: {height: animation}});
  expect(state.visState.cameraBookmarks).toEqual([{id: 'hawaii', name: 'Hawaii', camera}]);
  expect(state.visState.interactionConfig.tooltip.config.fieldsToShow).toEqual({
    ...fixture().config.config.visState.interactionConfig.tooltip.fieldsToShow,
    first: tooltipsBefore.data.fields
  });
  expect(await execute(getLayerLabelsCommand(other.ctx), {layerId: 'first-points'})).toEqual(
    labelsBefore
  );
  expect(await execute(getTooltipFieldsCommand(other.ctx), {dataId: 'first'})).toEqual(
    tooltipsBefore
  );
});

it.each([
  ['interleaved', false],
  ['separated', true]
])(
  'keeps %s native GeoArrow points renderable after an embedded project round trip',
  async (encoding, referenced) => {
    const {ctx} = setup();
    const coordinates = [-122.4, 37.8, 125];
    const geometry =
      encoding === 'interleaved'
        ? vectorFromArray(
            [coordinates, null],
            new FixedSizeList(3, new Field('xyz', new Float64()))
          )
        : vectorFromArray(
            [{x: coordinates[0], y: coordinates[1], z: coordinates[2]}, null],
            new Struct(['x', 'y', 'z'].map(axis => new Field(axis, new Float64(), false)))
          );
    const table = new Table({geometry});
    table.schema.fields[0].metadata.set('ARROW:extension:name', 'geoarrow.point');
    const data = processArrowTable({shape: 'arrow-table', data: table});
    if (!data) throw new Error('Could not process native GeoArrow fixture');

    await ctx.dispatch(
      addDataToMap({
        datasets: [
          {
            info: {
              id: 'arrow-points',
              label: 'Arrow points',
              type: referenced ? DatasetType.EXTERNALLY_HOSTED : DatasetType.LOCAL
            },
            data,
            metadata: {
              format: 'arrow',
              ...(referenced
                ? {source: 'https://example.test/points.arrow', sourceFormat: 'arrow'}
                : {})
            }
          }
        ],
        options: {autoCreateLayers: false, centerMap: false},
        config: {
          visState: {
            layers: [
              {
                id: 'native-points',
                type: 'point',
                config: {
                  dataId: 'arrow-points',
                  columnMode: 'geoarrow',
                  columns: {geoarrow: 'geometry'},
                  isVisible: true
                }
              }
            ]
          }
        }
      })
    );
    const originalLayer = ctx.getVisState().layers.find(layer => layer.type === 'point')!;
    expect(originalLayer.config).toMatchObject({
      columnMode: 'geoarrow',
      columns: {geoarrow: {value: 'geometry'}}
    });

    if (referenced) {
      const result = await execute(getSaveProjectCommand(ctx), {
        dataMode: 'references',
        includeCredentials: false
      });
      expect(result.success).toBe(true);
      const reference = JSON.parse(result.data.artifact.text);
      expect(reference.datasets[0].data).toMatchObject({
        allData: [],
        metadata: {source: 'https://example.test/points.arrow', format: 'arrow'}
      });
      expect(reference.config.config.visState.layers[0].config).toMatchObject({
        columnMode: 'geoarrow',
        columns: {geoarrow: 'geometry'}
      });
    }

    const saved = await execute(getSaveProjectCommand(ctx), {
      dataMode: 'embedded',
      includeCredentials: false
    });
    expect(saved.success).toBe(true);
    expect(originalLayer.config.columnMode).toBe('geoarrow');

    const other = setup();
    serve(JSON.parse(saved.data.artifact.text));
    expect(await execute(getOpenProjectCommand(other.ctx), {url: '/geoarrow.json'})).toMatchObject({
      success: true
    });
    const {layers, layerData} = other.ctx.getVisState();
    const layerIndex = layers.findIndex(layer => layer.id === originalLayer.id);
    expect(layerIndex).toBeGreaterThanOrEqual(0);
    expect(layerData[layerIndex].data).toEqual([
      expect.objectContaining({position: coordinates, index: 0})
    ]);
  }
);

it.each([
  ['arc', {geoarrow0: 'source', geoarrow1: 'target'}],
  ['line', {geoarrow0: 'source', geoarrow1: 'target'}],
  ['heatmap', {geoarrow: 'source'}]
])(
  'keeps a native GeoArrow %s layer renderable after an embedded project round trip',
  async (type, columns) => {
    const {ctx} = setup();
    const source = [-122.4, 37.8, 125];
    const target = [-73.9, 40.7, 60];
    const pointType = new FixedSizeList(3, new Field('xyz', new Float64()));
    // Rows 1 and 2 miss an endpoint; row 3 repeats row 0 in reverse.
    const table = new Table({
      source: vectorFromArray([source, null, source, target], pointType),
      target: vectorFromArray([target, target, null, source], pointType)
    });
    table.schema.fields.forEach(field =>
      field.metadata.set('ARROW:extension:name', 'geoarrow.point')
    );
    const data = processArrowTable({shape: 'arrow-table', data: table});
    if (!data) throw new Error('Could not process native GeoArrow fixture');

    await ctx.dispatch(
      addDataToMap({
        datasets: [{info: {id: 'arrow', label: 'Arrow'}, data, metadata: {format: 'arrow'}}],
        options: {autoCreateLayers: false, centerMap: false},
        config: {
          visState: {
            layers: [
              {
                id: 'native-layer',
                type,
                config: {dataId: 'arrow', columnMode: 'geoarrow', columns, isVisible: true}
              }
            ]
          }
        }
      })
    );
    const originalLayer = ctx.getVisState().layers.find(({id}) => id === 'native-layer')!;
    expect(originalLayer.config.columnMode).toBe('geoarrow');
    expect(originalLayer.meta.bounds).toEqual([-122.4, 37.8, -73.9, 40.7]);

    const saved = await execute(getSaveProjectCommand(ctx), {
      dataMode: 'embedded',
      includeCredentials: false
    });
    expect(saved.success).toBe(true);

    const other = setup();
    serve(JSON.parse(saved.data.artifact.text));
    expect(await execute(getOpenProjectCommand(other.ctx), {url: '/geoarrow.json'})).toMatchObject({
      success: true
    });
    const {layers, layerData} = other.ctx.getVisState();
    const layerIndex = layers.findIndex(({id}) => id === 'native-layer');
    expect(layerIndex).toBeGreaterThanOrEqual(0);
    const layer = layers[layerIndex];
    expect(layer.errorMessage).toBeFalsy();
    expect(layer.config.isVisible).toBe(true);
    expect(layer.meta.bounds).toEqual(originalLayer.meta.bounds);

    const {data: rows, getPosition} = layerData[layerIndex];
    if (type === 'heatmap') {
      expect(rows.map(row => [row.index, ...getPosition(row).slice(0, 2)])).toEqual([
        [0, -122.4, 37.8],
        [2, -122.4, 37.8],
        [3, -73.9, 40.7]
      ]);
    } else {
      expect(rows).toEqual([
        {index: 0, sourcePosition: source, targetPosition: target},
        {index: 3, sourcePosition: target, targetPosition: source}
      ]);
    }
  }
);

it('reports the legacy Surface Fog parameter without inventing animation timing', async () => {
  const project = fixture();
  (project.config.config.visState.effects[0].animation as any).height = {
    endValue: 900,
    easing: 'easeInOut'
  };
  serve(project);
  const {ctx} = setup();
  expect(await execute(getOpenProjectCommand(ctx), {url: '/legacy.json'})).toMatchObject({
    success: true,
    data: {
      warnings: [
        {
          code: 'unsupported-effect-animation',
          effectId: 'fog',
          effectType: SURFACE_FOG_TYPE,
          parameter: 'height'
        }
      ]
    }
  });
  expect(ctx.getVisState().effects[0].parameters.height).toBe(5900);
  expect(ctx.getVisState().effects[0].animation).toBeUndefined();
});

it.each([
  null,
  {},
  {datasets: [], config: {}},
  {...fixture(), config: {version: 'future', config: {visState: {}}}},
  {...fixture(), datasets: [{version: 'future', data: {}}]}
])('rejects invalid or unsupported projects before replacing the map: %j', async raw => {
  serve(raw);
  const {ctx} = setup();
  expect((await execute(getOpenProjectCommand(ctx), {url: '/invalid.json'})).success).toBe(false);
  expect(ctx.dispatch).not.toHaveBeenCalled();
});

it('reports HTTP and malformed JSON errors without replacing the map', async () => {
  const {ctx} = setup();
  global.fetch = jest.fn().mockResolvedValue({ok: false, status: 404});
  expect(await execute(getOpenProjectCommand(ctx), {url: '/missing.json'})).toMatchObject({
    success: false,
    error: expect.stringContaining('404')
  });
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => {
      throw new SyntaxError('Invalid JSON');
    }
  });
  expect(await execute(getOpenProjectCommand(ctx), {url: '/broken.json'})).toMatchObject({
    success: false,
    error: expect.stringContaining('JSON')
  });
  expect(ctx.dispatch).not.toHaveBeenCalled();
});

it('preserves the current project when a replacement CSV reference returns 404', async () => {
  const {ctx} = setup();
  const open = getOpenProjectCommand(ctx);
  expect(await execute(open, {url: '/current.json'})).toMatchObject({success: true});
  const current = ctx.getKeplerState!()!;
  expect(Object.keys(current.visState.datasets)).toEqual(['first', 'second']);

  const replacement = fixture();
  // A valid embedded table shares an ID with a live table. Neither its
  // changed data nor the replacement camera may reach the live project.
  replacement.datasets[0].data.allData = [[42, -73, 7]];
  replacement.datasets[1].data.allData = [];
  const missingUrl = 'https://example.com/second.csv?key=private';
  replacement.datasets[1].data.metadata.source = missingUrl;
  replacement.config.config.mapState = {...camera, zoom: 14};
  serve(replacement);
  const fetchOther = global.fetch;
  global.fetch = jest.fn(async (url, options) =>
    url === missingUrl
      ? ({ok: false, status: 404, statusText: 'Not Found'} as Response)
      : fetchOther(url, options)
  );
  jest.spyOn(console, 'error').mockImplementation(() => undefined);

  const result = await execute(open, {url: '/replacement.json'});
  expect(result).toMatchObject({success: false, error: expect.stringContaining('second')});
  expect(result.error).not.toContain('private');
  expect(global.fetch).toHaveBeenCalledWith(missingUrl, expect.any(Object));
  expect(ctx.getKeplerState!()!).toBe(current);
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({
    data: {state: 'failed'}
  });
});

it('reopens a reference-mode project containing a CSV loaded from a data URL', async () => {
  const {ctx} = setup();
  const csv = 'id,lat,lng\n1,37.77,-122.42\n2,37.78,-122.42\n';
  const url = `data:text/csv;base64,${btoa(csv)}`;
  global.fetch = jest.fn().mockImplementationOnce(async () => ({
    ok: true,
    blob: async () => new Blob([csv], {type: 'text/csv'})
  }));
  const loaded = await withNodeFileApi(() =>
    execute(getLoadDataCommand(ctx), {url, datasetName: 'data-url-csv'})
  );
  expect(loaded).toMatchObject({success: true});
  const saved = await execute(getSaveProjectCommand(ctx), {
    dataMode: 'references',
    includeCredentials: false
  });
  expect(saved).toMatchObject({success: true});
  const project = JSON.parse(saved.data.artifact.text);
  expect(project.datasets[0].data.allData).toEqual([
    [1, 37.77, -122.42],
    [2, 37.78, -122.42]
  ]);
  serve(project);

  const other = setup();
  expect(await execute(getOpenProjectCommand(other.ctx), {url: '/saved.json'})).toMatchObject({
    success: true
  });
  const table = other.ctx.getVisState().datasets[loaded.data.datasetId];
  expect(table.label).toBe('data-url-csv');
  expect(table.dataContainer.numRows()).toBe(2);
  expect(table.dataContainer.valueAt(1, 1)).toBe(37.78);
});

it('replaces the map with referenced data using one fetch per source', async () => {
  const {ctx} = setup();
  const open = getOpenProjectCommand(ctx);
  expect(await execute(open, {url: '/current.json'})).toMatchObject({success: true});
  const oldTable = ctx.getVisState().datasets.second;
  const replacement = fixture();
  replacement.datasets[1].data.allData = [];
  const source = replacement.datasets[1].data.metadata.source;
  serve(replacement);
  const fetchOther = global.fetch;
  global.fetch = jest.fn(async (url, options) =>
    url === source
      ? ({
          ok: true,
          headers: {get: key => (key === 'etag' ? 'loaded-etag' : null)},
          blob: async () => new Blob(['lat,lng,value\n30,-77,5\n31,-78,20'])
        } as Response)
      : fetchOther(url, options)
  );

  expect(await withNodeFileApi(() => execute(open, {url: '/replacement.json'}))).toMatchObject({
    success: true
  });

  const table = ctx.getVisState().datasets.second;
  expect(table).not.toBe(oldTable);
  expect(table.dataContainer.valueAt(0, 0)).toBe(30);
  expect(table.metadata).toMatchObject({source, etag: 'loaded-etag'});
  expect((global.fetch as jest.Mock).mock.calls.filter(([url]) => url === source)).toHaveLength(1);
});

it('waits for delayed project data before ready and succeeds on the first layer lookup', async () => {
  const {ctx} = setup();
  const original = KeplerTable.prototype.importData;
  let release!: () => void;
  const wait = new Promise<void>(resolve => {
    release = resolve;
  });
  let started!: () => void;
  const start = new Promise<void>(resolve => {
    started = resolve;
  });
  jest
    .spyOn(KeplerTable.prototype, 'importData')
    .mockImplementation(async function (this: KeplerTable, data) {
      started();
      await wait;
      return original.call(this, data);
    });
  let finished = false;
  const pending = execute(getOpenProjectCommand(ctx), {url: '/project.json'}).then(result => {
    finished = true;
    return result;
  });
  // Fetch and parsing count as loading too, before any dataset task starts.
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({
    data: {state: 'loading', scope: 'mcp-open-project'}
  });
  await start;
  expect(finished).toBe(false);
  let ready = false;
  const status = execute(getProjectStatusCommand(ctx), {waitUntilReady: true}).then(result => {
    ready = true;
    return result;
  });
  await Promise.resolve();
  expect(ready).toBe(false);
  release();
  expect(await pending).toMatchObject({success: true});
  expect(await status).toMatchObject({success: true, data: {state: 'ready'}});
  expect(await execute(getLayerOptionsCommand(ctx), {layerId: 'first-points'})).toMatchObject({
    success: true,
    data: {layerId: 'first-points'}
  });
});

it('distinguishes an untracked empty map from a successfully opened empty project', async () => {
  const {ctx} = setup();
  expect(await execute(getProjectStatusCommand(ctx), {waitUntilReady: true})).toMatchObject({
    data: {state: 'unknown', scope: 'mcp-open-project'}
  });
  serve({datasets: [], config: {version: 'v1', config: {visState: {}}}});
  expect(await execute(getOpenProjectCommand(ctx), {url: '/empty.json'})).toMatchObject({
    success: true
  });
  expect(await execute(getProjectStatusCommand(ctx), {waitUntilReady: true})).toMatchObject({
    data: {state: 'ready', scope: 'mcp-open-project'}
  });
  expect(ctx.getVisState().layers).toEqual([]);
  expect(ctx.getVisState().datasets).toEqual({});
});

it('reports failed imports without source credentials and clears failure on retry', async () => {
  const {ctx} = setup();
  (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('https://example.com/?token=secret'));
  expect((await execute(getOpenProjectCommand(ctx), {url: '/project.json'})).success).toBe(false);
  expect(await execute(getProjectStatusCommand(ctx), {waitUntilReady: true})).toEqual({
    success: true,
    commandId: 'map.get-project-status',
    data: {state: 'failed', scope: 'mcp-open-project'}
  });
  const retry = execute(getOpenProjectCommand(ctx), {url: '/project.json'});
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'loading'}});
  expect(await retry).toMatchObject({success: true});
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'ready'}});
});

it('bounds and cancels readiness waits without cancelling the import', async () => {
  const {ctx} = setup();
  let release!: (value: Response) => void;
  (global.fetch as jest.Mock).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        release = resolve;
      })
  );
  const pending = execute(getOpenProjectCommand(ctx), {url: '/project.json'});
  expect(
    await execute(getProjectStatusCommand(ctx), {waitUntilReady: true, timeoutMs: 1})
  ).toMatchObject({
    data: {state: 'loading', timedOut: true}
  });
  const controller = abortController();
  const cancelled = execute(
    getProjectStatusCommand(ctx),
    {waitUntilReady: true},
    controller.signal
  );
  controller.abort();
  expect(await cancelled).toMatchObject({
    success: false,
    error: expect.stringContaining('cancelled')
  });
  release({ok: true, json: async () => fixture()} as Response);
  expect(await pending).toMatchObject({success: true});
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'ready'}});
});

it('forgets readiness after observing an untracked load or replaced map data', async () => {
  const {ctx} = setup();
  await execute(getOpenProjectCommand(ctx), {url: '/project.json'});
  const read = ctx.getVisState;
  ctx.getVisState = () => ({...read(), loadingIndicatorValue: 1});
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'unknown'}});
  ctx.getVisState = read;
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'unknown'}});
  await execute(getOpenProjectCommand(ctx), {url: '/project.json'});
  ctx.getVisState = () => ({...read(), datasets: {}});
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'unknown'}});
});

it('reports dataset creation failure rather than successful project loading', async () => {
  const {ctx} = setup();
  jest
    .spyOn(KeplerTable.prototype, 'importData')
    .mockRejectedValue(new Error('Source unavailable'));
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await execute(getOpenProjectCommand(ctx), {url: '/project.json'})).toMatchObject({
    success: false,
    error: expect.stringContaining('first, second')
  });
});

it('rejects overlapping imports across command instances while allowing separate maps', async () => {
  const {ctx} = setup();
  let release!: (response: Response) => void;
  (global.fetch as jest.Mock).mockImplementationOnce(
    () =>
      new Promise<Response>(resolve => {
        release = resolve;
      })
  );
  const pending = execute(getOpenProjectCommand(ctx), {url: '/first.json'});
  expect(await execute(getOpenProjectCommand(ctx), {url: '/second.json'})).toMatchObject({
    success: false,
    error: expect.stringContaining('already in progress')
  });
  expect(ctx.dispatch).not.toHaveBeenCalled();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'loading'}});
  const other = setup();
  expect(await execute(getOpenProjectCommand(other.ctx), {url: '/other.json'})).toMatchObject({
    success: true
  });
  release({ok: true, json: async () => fixture()} as Response);
  expect(await pending).toMatchObject({success: true});
  expect(await execute(getOpenProjectCommand(ctx), {url: '/retry.json'})).toMatchObject({
    success: true
  });
});

it('keeps a cancelled import locked until its pending dataset tasks settle', async () => {
  const {ctx} = setup();
  const dispatch = ctx.dispatch;
  let dispatchCompletion!: Promise<void>;
  ctx.dispatch = jest.fn(action => {
    const completion = dispatch(action);
    if (action.type === ActionTypes.ADD_DATA_TO_MAP)
      dispatchCompletion = Promise.resolve(completion);
    return completion;
  });
  const original = KeplerTable.prototype.importData;
  let release!: () => void;
  const wait = new Promise<void>(resolve => {
    release = resolve;
  });
  let started!: () => void;
  const start = new Promise<void>(resolve => {
    started = resolve;
  });
  const importData = jest
    .spyOn(KeplerTable.prototype, 'importData')
    .mockImplementation(async function (this: KeplerTable, data) {
      started();
      await wait;
      return original.call(this, data);
    });
  const controller = abortController();
  const pending = execute(getOpenProjectCommand(ctx), {url: '/first.json'}, controller.signal);
  expect(await Promise.race([start.then(() => 'started'), pending])).toBe('started');
  controller.abort();
  expect(await pending).toMatchObject({
    success: false,
    error: expect.stringContaining('cancelled')
  });
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'loading'}});
  const dispatchCount = (ctx.dispatch as jest.Mock).mock.calls.length;
  const fetchCount = (global.fetch as jest.Mock).mock.calls.length;
  expect(await execute(getOpenProjectCommand(ctx), {url: '/second.json'})).toMatchObject({
    success: false,
    error: expect.stringContaining('already in progress')
  });
  expect(ctx.dispatch).toHaveBeenCalledTimes(dispatchCount);
  expect(global.fetch).toHaveBeenCalledTimes(fetchCount);
  release();
  await dispatchCompletion;
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'failed'}});
  importData.mockRestore();
  expect(await execute(getOpenProjectCommand(ctx), {url: '/retry.json'})).toMatchObject({
    success: true
  });
});

it('releases the import lock after dispatch rejects', async () => {
  const {ctx} = setup();
  (ctx.dispatch as jest.Mock).mockRejectedValueOnce(new Error('Reset failed'));
  expect(await execute(getOpenProjectCommand(ctx), {url: '/first.json'})).toMatchObject({
    success: false,
    error: 'Reset failed'
  });
  expect(await execute(getProjectStatusCommand(ctx), {})).toMatchObject({data: {state: 'failed'}});
  expect(await execute(getOpenProjectCommand(ctx), {url: '/retry.json'})).toMatchObject({
    success: true
  });
});

it('replaces a previous project basemap with a same-ID saved style', async () => {
  const {ctx} = setup();
  await ctx.dispatch(
    loadMapStyles({
      project: {
        id: 'project',
        label: 'Old style',
        icon: '',
        custom: 'LOCAL',
        layerGroups: [],
        url: 'https://styles.example.org/old.json',
        accessToken: 'old-token',
        style: {version: 8, name: 'Old cached style', sources: {}, layers: []}
      }
    })
  );
  const raw = fixture();
  const importedStyle = {
    id: 'project',
    label: 'New style',
    icon: '',
    custom: 'LOCAL',
    url: 'https://styles.example.org/new.json',
    accessToken: 'new-token'
  };
  const project = {
    ...raw,
    config: {
      ...raw.config,
      config: {
        ...raw.config.config,
        mapStyle: {styleType: 'project', mapStyles: {project: importedStyle}}
      }
    }
  };
  const newStyle = {version: 8, name: 'New fetched style', sources: {}, layers: []};
  global.fetch = jest.fn(
    async url =>
      ({
        ok: true,
        json: async () => (new URL(String(url)).hostname === 'localhost' ? project : newStyle)
      } as Response)
  );
  expect(await execute(getOpenProjectCommand(ctx), {url: '/project.json'})).toMatchObject({
    success: true
  });
  expect(ctx.getKeplerState!()!.mapStyle).toMatchObject({
    styleType: 'project',
    mapStyles: {project: {...importedStyle, style: newStyle}}
  });
  serve(fixture());
  expect(await execute(getOpenProjectCommand(ctx), {url: '/without-custom.json'})).toMatchObject({
    success: true
  });
  expect(ctx.getKeplerState!()!.mapStyle.mapStyles.project).toBeUndefined();
});

it('rejects custom basemap imports before mutation when the host cannot read map styles', async () => {
  const raw = fixture();
  serve({
    ...raw,
    config: {
      ...raw.config,
      config: {
        ...raw.config.config,
        mapStyle: {
          styleType: 'custom',
          mapStyles: {
            custom: {id: 'custom', custom: 'LOCAL', url: 'https://styles.example.org/style.json'}
          }
        }
      }
    }
  });
  const {ctx} = setup();
  delete ctx.getKeplerState;
  expect(await execute(getOpenProjectCommand(ctx), {url: '/project.json'})).toMatchObject({
    success: false,
    error: expect.stringContaining('getKeplerState')
  });
  expect(ctx.dispatch).not.toHaveBeenCalled();
});

it('requires an explicit credential choice and complete host state for export', async () => {
  const {ctx} = setup();
  expect((await execute(getSaveProjectCommand(ctx), {})).success).toBe(false);
  delete ctx.getKeplerState;
  expect(await execute(getSaveProjectCommand(ctx), {includeCredentials: false})).toMatchObject({
    success: false,
    error: expect.stringContaining('getKeplerState')
  });
});

it('rejects invalid URLs and pre-cancelled calls without changing the map', async () => {
  const {ctx} = setup();
  expect(
    (await execute(getOpenProjectCommand(ctx), {url: 'file:///tmp/project.json'})).success
  ).toBe(false);
  const controller = abortController();
  controller.abort();
  expect(
    (await execute(getOpenProjectCommand(ctx), {url: '/project.json'}, controller.signal)).success
  ).toBe(false);
  expect(ctx.dispatch).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});
