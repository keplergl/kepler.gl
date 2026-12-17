// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {KeplerGlLayers} from '@kepler.gl/layers';
import {visStateSchema} from '@kepler.gl/schemas';
import {getLayerAnimatedConfig} from '@kepler.gl/utils';
import {getPropertyTransitionsCommand} from './property-transitions-command';
import {getAddLayerCommand} from './layer-creation-command';
import KeplerTable from '@kepler.gl/table';
import {ALL_FIELD_TYPES, DatasetType} from '@kepler.gl/constants';
import {getLayerHoverProp, INITIAL_VIS_STATE, visStateReducer} from '@kepler.gl/reducers';
import {processArrowTable} from '@kepler.gl/processors';
import {Table, Utf8, vectorFromArray} from 'apache-arrow';
import {
  validateLayerOptions,
  getLayerOptionsCommand,
  getSetLayerOptionsCommand
} from './layer-options-command';

/**
 * Build a plain JS dataset with two point lat/lng pairs (origin + destination)
 * plus a numeric flow-magnitude column — the shape the flow layer branch of
 * guessDefaultLayer consumes. `findPointFieldPairs` keys off `_lat`/`_lng`
 * suffixes, so origin_lat/origin_lng and dest_lat/dest_lng pair up.
 */
async function makeTwoPairTable() {
  const table = new KeplerTable({color: [255, 0, 0]} as any);
  await table.importData({
    data: {
      rows: [
        // origin_lat, origin_lng, dest_lat, dest_lng, count
        [37.77, -122.42, 37.79, -122.41, 5],
        [37.78, -122.45, 37.76, -122.4, 12],
        [37.74, -122.44, 37.8, -122.39, 3]
      ],
      fields: [
        {name: 'origin_lat', type: ALL_FIELD_TYPES.real},
        {name: 'origin_lng', type: ALL_FIELD_TYPES.real},
        {name: 'dest_lat', type: ALL_FIELD_TYPES.real},
        {name: 'dest_lng', type: ALL_FIELD_TYPES.real},
        {name: 'count', type: ALL_FIELD_TYPES.integer}
      ]
    } as any
  });
  return table;
}

function makeCtx(table: KeplerTable) {
  let dispatched: any = null;
  const ctx = {
    getVisState: () => ({datasets: {[table.id as string]: table}, layers: []}),
    dispatch: (action: any) => {
      dispatched = action;
    },
    getValuesFromDataset: () => [],
    getMapBoundary: () => null,
    getMapboxToken: () => undefined,
    getDatasetContext: () => ''
  };
  return {ctx, getDispatched: () => dispatched};
}

type CommandResult = {success: boolean; error?: string; data?: Record<string, unknown>};

describe('map.add-layer (range options)', () => {
  it.each(['point', 'geojson'])(
    'creates %s with scalar and range options and reads them back',
    async layerType => {
      const table = await makeTwoPairTable();
      if (layerType === 'geojson') {
        await table.importData({
          data: {
            fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}],
            rows: [
              [{type: 'Feature', geometry: {type: 'Point', coordinates: [0, 0]}, properties: {}}]
            ]
          } as any
        });
      }
      let state = {...INITIAL_VIS_STATE, datasets: {[table.id]: table}};
      const ctx = {
        ...makeCtx(table).ctx,
        getVisState: () => state,
        dispatch: action => {
          state = visStateReducer(state, action);
        }
      };
      const command = getAddLayerCommand(ctx as any);
      const input = {
        datasetName: table.id,
        layerType,
        options: {radiusRange: [1, 8], opacity: 0.4}
      };
      expect(command.inputSchema?.safeParse(input).success).toBe(true);
      const result = await command.execute({} as any, input);
      expect(result).toMatchObject({success: true});
      expect(state.layers).toHaveLength(1);
      expect(state.layers[0].config.visConfig).toMatchObject(input.options);
      const details = await getLayerOptionsCommand(ctx as any).execute({} as any, {
        layerId: state.layers[0].id
      });
      expect(details).toMatchObject({
        success: true,
        data: {settings: {radiusRange: {isRanged: true, value: [1, 8]}, opacity: {value: 0.4}}}
      });
    }
  );

  it.each(
    [
      [],
      [1],
      [1, 8, 9],
      ['1', 8],
      [1, null],
      [NaN, 8],
      [1, Infinity],
      [-1, 8],
      [1, 501],
      8,
      null
    ].map(value => [value])
  )('rejects invalid radiusRange %j before creating a layer', async radiusRange => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'point',
        options: {opacity: 0.4, radiusRange}
      })
    ).toMatchObject({success: false, error: expect.stringContaining('radiusRange')});
    expect(getDispatched()).toBeNull();
  });

  it.each([[], [1], [1, 8, 9], ['1', 8], [1, null], [NaN, 8], [1, Infinity]].map(value => [value]))(
    'advertises tuple shape validation for both commands: %j',
    async radiusRange => {
      const table = await makeTwoPairTable();
      const {ctx} = makeCtx(table);
      for (const [command, input] of [
        [getAddLayerCommand(ctx as any), {datasetName: table.id, layerType: 'point'}],
        [getSetLayerOptionsCommand(ctx as any), {layerId: 'layer'}]
      ] as const) {
        expect(command.inputSchema?.safeParse({...input, options: {radiusRange}}).success).toBe(
          false
        );
        expect(
          command.inputSchema?.safeParse({...input, options: {radiusRange: [1, 8]}}).success
        ).toBe(true);
      }
    }
  );
});

describe('map.add-layer (surface layers)', () => {
  it('creates weighted contours from explicit coordinates instead of the first detected pair', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      layerType: 'contour',
      latitudeColumn: 'dest_lat',
      longitudeColumn: 'dest_lng',
      contour: {weightColumn: 'count', levels: 9, smoothing: 2}
    })) as CommandResult;
    expect(result.success).toBe(true);
    expect(getDispatched().config).toMatchObject({
      type: 'contour',
      config: {
        columnMode: 'grid',
        columns: {lat: 'dest_lat', lng: 'dest_lng', value: 'count'},
        visConfig: {levels: 9, smoothing: 2}
      }
    });
    expect(result.data?.layerId).toBe(getDispatched().config.id);
    const state = visStateReducer(
      {...INITIAL_VIS_STATE, datasets: {[table.id]: table}},
      getDispatched()
    );
    expect(state.layers).toHaveLength(1);
    expect(state.layers[0].type).toBe('contour');
    expect(state.layers[0].config.columns.value.value).toBe('count');
    expect(state.layers[0].config.visConfig.levels).toBe(9);
  });

  it.each(['contour', 'voronoi'])('creates %s from detected coordinates', async layerType => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      layerType,
      voronoi: {boundsPadding: 25}
    })) as CommandResult;
    expect(result.success).toBe(true);
    expect(getDispatched().config.config.columns).toMatchObject({
      lat: 'origin_lat',
      lng: 'origin_lng'
    });
    if (layerType === 'contour') expect(getDispatched().config.config.columns.value).toBeNull();
    else expect(getDispatched().config.config.visConfig.boundsPadding).toBe(25);
  });

  it.each(['contour', 'voronoi'])('creates %s from an explicit geometry field', async layerType => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}],
        rows: [
          [{type: 'Feature', geometry: {type: 'Point', coordinates: [-122, 37]}, properties: {}}]
        ]
      } as any
    });
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      layerType,
      geometryColumn: '_geojson'
    })) as CommandResult;
    expect(result.success).toBe(true);
    expect(getDispatched().config.config).toMatchObject({
      columnMode: 'geojson',
      columns: {geojson: '_geojson'}
    });
  });

  it.each([
    {layerType: 'contour', latitudeColumn: 'origin_lat'},
    {layerType: 'voronoi', latitudeColumn: 'missing', longitudeColumn: 'origin_lng'},
    {layerType: 'contour', contour: {weightColumn: 'missing'}},
    {layerType: 'contour', contour: {levels: 100}},
    {layerType: 'voronoi', geometryColumn: 'count'},
    {layerType: 'contour', colorBy: 'count'},
    {layerType: 'zarr'}
  ])('rejects invalid surface input without mutation: %j', async options => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      ...options
    })) as CommandResult;
    expect(result.success).toBe(false);
    expect(getDispatched()).toBeNull();
  });

  async function makeZarrTable() {
    const table = new KeplerTable({color: [255, 0, 0], info: {type: DatasetType.ZARR}} as any);
    const band = {name: 'band', size: 3};
    table.metadata = {
      url: 'https://example.com/data.zarr',
      axes: ['band', 'y', 'x'],
      xAxisIndex: 2,
      yAxisIndex: 1,
      nonSpatialDims: [band],
      levels: [],
      variables: [
        {
          path: 'temperature',
          name: 'temperature',
          displayName: 'temperature',
          shape: [3, 2, 2],
          chunks: [1, 2, 2],
          dtype: 'float32',
          nonSpatialDims: [band],
          dataRange: [250, 310]
        }
      ]
    };
    return table;
  }

  it('selects a Zarr variable, dimension axis/frame and raster range', async () => {
    const table = await makeZarrTable();
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      layerType: 'zarr',
      zarr: {
        variable: 'temperature',
        axis: {kind: 'dimension', dimension: 'band'},
        frame: 2,
        rescale: [260, 300]
      }
    })) as CommandResult;
    expect(result.success).toBe(true);
    expect(getDispatched().config.config.visConfig).toMatchObject({
      zarrVariable: 'temperature',
      zarrAxis: {kind: 'dimension', dimension: 'band'},
      zarrFrame: 2,
      rescale: [260, 300]
    });
  });

  it('preserves automatic rescaling when store metadata has a constant range', async () => {
    const table = await makeZarrTable();
    table.metadata.variables[0].dataRange = [5, 5];
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      layerType: 'zarr'
    })) as CommandResult;
    expect(result).toMatchObject({success: true});
    expect(getDispatched().config.config.visConfig.rescale).toBeNull();
  });

  it.each([
    {variable: 'missing'},
    {dimensionIndexes: {band: 3}},
    {dimensionIndexes: {missing: 0}},
    {axis: {kind: 'dimension', dimension: 'missing'}},
    {axis: {kind: 'dimension', dimension: 'band'}, frame: 3},
    {frame: 0},
    {rescale: [300, 260]}
  ])('rejects invalid Zarr selection without mutation: %j', async zarr => {
    const table = await makeZarrTable();
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      layerType: 'zarr',
      zarr
    })) as CommandResult;
    expect(result.success).toBe(false);
    expect(getDispatched()).toBeNull();
  });
});

describe('map.add-layer (point)', () => {
  it('creates an explicitly requested Point even when every row has an icon', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        rows: [[37.77, -122.42, 'place']],
        fields: [
          {name: 'lat', type: ALL_FIELD_TYPES.real},
          {name: 'lng', type: ALL_FIELD_TYPES.real},
          {name: 'icon', type: ALL_FIELD_TYPES.string}
        ]
      } as any
    });
    const {ctx, getDispatched} = makeCtx(table);
    const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      layerType: 'point'
    })) as CommandResult;

    expect(result.success).toBe(true);
    expect(getDispatched()).toMatchObject({
      config: {type: 'point', config: {columns: {lat: 'lat', lng: 'lng'}}}
    });
  });
});

describe('map.add-layer (flow)', () => {
  it('builds a flow layer from the first two point field pairs, with weighted count', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'flow',
      layerName: 'Trips flow',
      countColumn: 'count'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const action = getDispatched();
    expect(action).toBeTruthy();
    expect(action.type).toMatch(/ADD_LAYER/);
    expect(action.config.type).toBe('flow');
    expect(action.config.config.label).toBe('Trips flow');
    // buildLayerConfig flattens the column refs to column names. Optional
    // columns the flow layer initializes empty (sourceName/targetName/targetH3)
    // arrive as `null` — the reducer's validateLayersByDatasets runs with
    // allowEmptyColumn, so subset-match on the meaningful ones.
    expect(action.config.config.columns).toMatchObject({
      lat0: 'origin_lat',
      lng0: 'origin_lng',
      lat1: 'dest_lat',
      lng1: 'dest_lng',
      count: 'count'
    });
    // count column must remain attached to the flow layer as the magnitude
    expect(action.config.config.columns.count).toBe('count');
  });

  it('still builds a flow layer without a count column (all weights 1)', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'flow'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const action = getDispatched();
    expect(action.config.type).toBe('flow');
    expect(action.config.config.columns).toMatchObject({
      lat0: 'origin_lat',
      lng0: 'origin_lng',
      lat1: 'dest_lat',
      lng1: 'dest_lng'
    });
    // no count column → magnitude stays unset (null), so all flows weigh 1
    expect(action.config.config.columns.count).toBeNull();
  });

  it('rejects an invalid layerType instead of falling back to a default layer', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'bogus'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Invalid layerType/);
    // no layer added
    expect(getDispatched()).toBeNull();
  });
});

/**
 * Build a vector-field dataset: lat/lng sample points plus direction columns.
 * `vector` picks the encoding — u/v components or speed/direction.
 */
async function makeVectorTable(vector: 'uv' | 'speedDir') {
  const table = new KeplerTable({color: [255, 0, 0]} as any);
  const vectorFields =
    vector === 'uv'
      ? [
          {name: 'u', type: ALL_FIELD_TYPES.real},
          {name: 'v', type: ALL_FIELD_TYPES.real}
        ]
      : [
          {name: 'wind_speed', type: ALL_FIELD_TYPES.real},
          {name: 'wind_dir', type: ALL_FIELD_TYPES.real}
        ];
  await table.importData({
    data: {
      rows: [
        [37.77, -122.42, 1.5, 0.4],
        [37.78, -122.45, 2.1, -0.2],
        [37.74, -122.44, 0.9, 1.1]
      ],
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        ...vectorFields
      ]
    } as any
  });
  return table;
}

describe('map.add-layer (flowField)', () => {
  it('builds a UV flow field from lat/lng + u/v, with auto-detected columns', async () => {
    const table = await makeVectorTable('uv');
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'flowField',
      layerName: 'Wind field'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const action = getDispatched();
    expect(action.config.type).toBe('flowField');
    expect(action.config.config.columnMode).toBe('UV');
    expect(action.config.config.columns).toMatchObject({
      lat: 'lat',
      lng: 'lng',
      u: 'u',
      v: 'v'
    });
  });

  it('builds a SPEED_DIR flow field from explicitly named speed/direction columns', async () => {
    const table = await makeVectorTable('speedDir');
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'flowField',
      flowField: {
        mode: 'SPEED_DIR',
        speedColumn: 'wind_speed',
        directionColumn: 'wind_dir',
        colorBySpeed: true
      }
    })) as CommandResult;

    expect(result.success).toBe(true);
    const action = getDispatched();
    expect(action.config.type).toBe('flowField');
    expect(action.config.config.columnMode).toBe('SPEED_DIR');
    expect(action.config.config.columns).toMatchObject({
      lat: 'lat',
      lng: 'lng',
      speed: 'wind_speed',
      direction: 'wind_dir'
    });
    expect(action.config.config.visConfig.colorBySpeed).toBe(true);
  });

  it('errors clearly when the dataset has no vector columns', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'flowField'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/needs a vector/);
    expect(getDispatched()).toBeNull();
  });
});

describe('map.add-layer (GeoJSON fill color)', () => {
  async function createLayer(colorArgs: {simpleColor?: string; colorBy?: string}) {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        fields: [
          {name: '_geojson', type: ALL_FIELD_TYPES.geojson},
          {name: 'count', type: ALL_FIELD_TYPES.integer}
        ],
        rows: [1, 10, 30].map((count, i) => [
          {
            type: 'Feature',
            geometry: {type: 'Point', coordinates: [-122.42 + i * 0.01, 37.77]},
            properties: {count}
          },
          count
        ])
      } as any
    });
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'geojson',
        options: {filled: true, stroked: false},
        ...colorArgs
      })
    ).toMatchObject({success: true});
    return visStateReducer({...INITIAL_VIS_STATE, datasets: {[table.id]: table}}, getDispatched());
  }

  it('uses an explicit solid fill for every feature instead of the automatic color field', async () => {
    const state = await createLayer({simpleColor: '[255, 208, 93]'});
    expect(state.layers).toHaveLength(1);
    expect(state.layers[0].config.color).toEqual([255, 208, 93]);
    expect(state.layers[0].config.colorField).toBeNull();
    expect(state.layers[0].config.visConfig).toMatchObject({filled: true, stroked: false});
    const {data, getFillColor} = state.layerData[0] as any;
    expect(data.map(getFillColor)).toEqual([
      [255, 208, 93],
      [255, 208, 93],
      [255, 208, 93]
    ]);
  });

  it.each([
    ['no color is requested', {}],
    ['the solid color has too few channels', {simpleColor: '[255, 208]'}],
    ['colorBy is explicit', {colorBy: 'count'}],
    ['colorBy accompanies a solid color', {simpleColor: '[255, 208, 93]', colorBy: 'count'}]
  ])('preserves field-based coloring when %s', async (_description, colorArgs) => {
    const state = await createLayer(colorArgs);
    expect(state.layers[0].config.colorField?.name).toBe('count');
    const {data, getFillColor} = state.layerData[0] as any;
    expect(getFillColor(data[0])).not.toEqual(getFillColor(data[2]));
  });
});

describe('map.add-layer (colorMap validation)', () => {
  it('finds a unique category that appears only later in a large dataset (full scan)', async () => {
    // 20k rows; the wanted category 'z' exists ONLY at index 10000 — beyond the
    // old prefix scan (first 10k rows), so a bounded sample would falsely flag
    // it as missing. The full scan (with early-exit) finds it.
    const rows: any[] = [];
    for (let i = 0; i < 20000; i++) {
      rows.push([37.77, -122.42, i === 10000 ? 'z' : 'a']);
    }
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        rows,
        fields: [
          {name: 'lat', type: ALL_FIELD_TYPES.real},
          {name: 'lng', type: ALL_FIELD_TYPES.real},
          {name: 'category', type: ALL_FIELD_TYPES.string}
        ]
      } as any
    });
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'point',
      colorBy: 'category',
      colorType: 'unique',
      colorMap: [{value: 'z', color: '#1f77b4'}]
    })) as CommandResult;

    expect(result.success).toBe(true);
    expect(getDispatched()).toBeTruthy();
  });

  it('still rejects a category that does not exist anywhere in the data', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddLayerCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      layerType: 'flow',
      colorBy: 'count',
      colorType: 'unique',
      colorMap: [{value: 'nope', color: '#1f77b4'}]
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found in field/);
    expect(getDispatched()).toBeNull();
  });
});

describe('map.add-layer (additional layers)', () => {
  it.each(['a5', 'geohash', 'icon', '3D'])(
    'creates %s with explicit field mappings',
    async layerType => {
      const table = new KeplerTable({info: {id: 'extra', label: 'Extra'}} as any);
      await table.importData({
        data: {
          fields: [
            {name: 'y', type: ALL_FIELD_TYPES.real},
            {name: 'x', type: ALL_FIELD_TYPES.real},
            {name: 'cell', type: ALL_FIELD_TYPES.string},
            {name: 'symbol', type: ALL_FIELD_TYPES.string}
          ],
          rows: [[37, -122, layerType === 'a5' ? '8100000000000000' : '9q8yy', 'marker']]
        } as any
      });
      const {ctx, getDispatched} = makeCtx(table);
      const columns = ['a5', 'geohash'].includes(layerType)
        ? {token: 'cell'}
        : {...{lat: 'y', lng: 'x'}, ...(layerType === 'icon' ? {icon: 'symbol'} : {})};
      const result = (await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType,
        columns,
        ...(layerType === '3D' ? {options: {scenegraph: 'https://example.com/tree.glb'}} : {})
      })) as CommandResult;
      expect(result).toMatchObject({success: true});
      expect(getDispatched().config).toMatchObject({type: layerType, config: {columns}});
    }
  );

  it.each([
    [
      'bitmap',
      DatasetType.BITMAP,
      {imageUrl: 'https://example.com/image.png', bounds: [-10, -10, 10, 10]}
    ],
    ['vectorTile', DatasetType.VECTOR_TILE, {}],
    ['rasterTile', DatasetType.RASTER_TILE, {}],
    ['wms', DatasetType.WMS_TILE, {layers: [{name: 'roads'}]}],
    ['tile3d', DatasetType.TILE_3D, {}]
  ])('creates %s from the matching remote dataset', async (layerType, type, metadata) => {
    const table = new KeplerTable({info: {id: 'remote', type}, metadata} as any);
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {datasetName: table.id, layerType})
    ).toMatchObject({success: true});
    expect(getDispatched().config.type).toBe(layerType);
  });

  it.each([
    {layerType: 'bitmap'},
    {layerType: '3D', columns: {lat: 'missing', lng: 'dest_lng'}},
    {layerType: '3D', columns: {lat: 'origin_lat', lng: 'origin_lng', invalid: 'count'}},
    {layerType: 'icon'},
    {layerType: 'a5', columns: {}},
    {layerType: 'point', options: {glowExtent: 500}}
  ])('rejects missing, mismatched or invalid inputs: %j', async args => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {datasetName: table.id, ...args})
    ).toMatchObject({success: false});
    expect(getDispatched()).toBeNull();
  });
});

it('applies point effects when explicit coordinate names require a new layer instance', async () => {
  const table = new KeplerTable({info: {id: 'coordinates', label: 'Coordinates'}} as any);
  await table.importData({
    data: {
      fields: [
        {name: 'y', type: ALL_FIELD_TYPES.real},
        {name: 'x', type: ALL_FIELD_TYPES.real}
      ],
      rows: [[37, -122]]
    } as any
  });
  const {ctx, getDispatched} = makeCtx(table);
  expect(
    await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.id,
      layerType: 'point',
      latitudeColumn: 'y',
      longitudeColumn: 'x',
      options: {glowEnabled: true}
    })
  ).toMatchObject({success: true});
  expect(getDispatched().config.config.visConfig.glowEnabled).toBe(true);
});

it.each(['Feature', 'Collection'])(
  'initializes the raster band/preset and STAC search for a %s',
  async type => {
    const metadata = {
      type,
      stac_version: '1.1.0',
      [type === 'Collection' ? 'item_assets' : 'assets']: {
        temperature: {
          href: 'https://example.com/temperature.tif',
          type: 'image/tiff; application=geotiff',
          bands: [{name: 'temperature', data_type: 'float32'}]
        }
      }
    };
    const table = new KeplerTable({
      info: {id: 'raster', type: DatasetType.RASTER_TILE},
      metadata
    } as any);
    await table.importData({data: {fields: [], rows: []}});
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'rasterTile'
      })
    ).toMatchObject({success: true});
    expect(getDispatched().config.config.visConfig).toMatchObject({
      singleBandName: 'temperature',
      preset: 'singleBand',
      useSTACSearching: type === 'Collection'
    });
  }
);

it('rejects date-only event pulse fields during layer creation', async () => {
  const table = await makeTwoPairTable();
  table.fields.push({name: 'date', type: ALL_FIELD_TYPES.date} as any);
  const {ctx, getDispatched} = makeCtx(table);
  expect(
    await getAddLayerCommand(ctx as any).execute({} as any, {
      datasetName: table.id,
      layerType: 'point',
      options: {pulseTrigger: 'event', pulseTimeField: 'date'}
    })
  ).toMatchObject({success: false, error: expect.stringContaining('timestamp field')});
  expect(getDispatched()).toBeNull();
});

describe('map.add-layer (explicit columns and native defaults)', () => {
  async function createLayer(table: KeplerTable, input: Record<string, unknown>) {
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {datasetName: table.id, ...input})
    ).toMatchObject({success: true});
    return visStateReducer({...INITIAL_VIS_STATE, datasets: {[table.id]: table}}, getDispatched());
  }

  it('keeps the matching altitude and radius for an explicitly selected point pair', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        fields: ['lat', 'lng', 'dest_lat', 'dest_lng', 'dest_altitude', 'dest_radius'].map(
          name => ({name, type: ALL_FIELD_TYPES.real})
        ),
        rows: [
          [0, 1, 2, 3, 200, 4],
          [1, 2, 3, 4, 300, 8]
        ]
      } as any
    });
    const state = await createLayer(table, {
      layerType: 'point',
      latitudeColumn: 'dest_lat',
      longitudeColumn: 'dest_lng'
    });
    expect(state.layers[0].config).toMatchObject({
      columns: {
        lat: {value: 'dest_lat'},
        lng: {value: 'dest_lng'},
        altitude: {value: 'dest_altitude'}
      },
      sizeField: {name: 'dest_radius'}
    });
  });

  it('applies native polygon styling to the selected geometry before caller options', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}],
        rows: [
          [
            {
              type: 'Polygon',
              coordinates: [
                [
                  [0, 0],
                  [1, 0],
                  [0, 1],
                  [0, 0]
                ]
              ]
            }
          ]
        ]
      } as any
    });
    const input = {layerType: 'geojson', geometryColumn: '_geojson'};
    const state = await createLayer(table, input);
    expect(state.layers[0].config.visConfig.filled).toBe(true);
    const outlined = await createLayer(table, {...input, options: {filled: false}});
    expect(outlined.layers[0].config.visConfig.filled).toBe(false);
  });

  it('renders explicit geometry stored as UTF-8 in Arrow', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    const geometry = {type: 'Point', coordinates: [1, 2]};
    const data = processArrowTable({
      shape: 'arrow-table',
      data: new Table({_geojson: vectorFromArray([JSON.stringify(geometry)], new Utf8())})
    });
    if (!data) throw new Error('Invalid Arrow fixture');
    await table.importData({data});
    const state = await createLayer(table, {layerType: 'geojson', geometryColumn: '_geojson'});
    expect(state.layerData[0].data).toMatchObject([{geometry}]);
  });

  it.each(['category', 'missing'])(
    'rejects an unusable geometry column %s',
    async geometryColumn => {
      const table = new KeplerTable({color: [255, 0, 0]} as any);
      await table.importData({
        data: {
          fields: [{name: 'category', type: ALL_FIELD_TYPES.string}],
          rows: [['north']]
        } as any
      });
      const {ctx, getDispatched} = makeCtx(table);
      expect(
        await getAddLayerCommand(ctx as any).execute({} as any, {
          datasetName: table.id,
          layerType: 'geojson',
          geometryColumn
        })
      ).toMatchObject({success: false, error: expect.stringContaining(geometryColumn)});
      expect(getDispatched()).toBeNull();
    }
  );

  it('keeps integer categories distinct without an explicit color map', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        fields: ['lat', 'lng', 'category'].map(name => ({name, type: ALL_FIELD_TYPES.integer})),
        rows: [
          [0, 0, 1],
          [1, 1, 2],
          [2, 2, 100]
        ]
      } as any
    });
    const state = await createLayer(table, {
      layerType: 'point',
      colorBy: 'category',
      colorType: 'unique'
    });
    const {colorDomain} = state.layers[0].config;
    expect(colorDomain).toHaveLength(3);
    expect(colorDomain).toEqual(expect.arrayContaining([1, 2, 100]));
  });

  it('honors both point columns when other coordinate pairs can be detected', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'point',
        latitudeColumn: 'dest_lat',
        longitudeColumn: 'origin_lng'
      })
    ).toMatchObject({success: true});
    expect(getDispatched().config.config.columns).toMatchObject({
      lat: 'dest_lat',
      lng: 'origin_lng'
    });
  });

  it('honors the requested GeoJSON field rather than the reserved default', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    const feature = (x: number) => ({
      type: 'Feature',
      geometry: {type: 'Point', coordinates: [x, 0]},
      properties: {}
    });
    await table.importData({
      data: {
        fields: ['_geojson', 'alternate'].map(name => ({name, type: ALL_FIELD_TYPES.geojson})),
        rows: [[feature(0), feature(20)]]
      } as any
    });
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'geojson',
        geometryColumn: 'alternate'
      })
    ).toMatchObject({success: true});
    expect(getDispatched().config.config.columns).toMatchObject({geojson: 'alternate'});
  });

  it('uses a native automatic numeric scale when no breaks are supplied', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'point',
        colorBy: 'count'
      })
    ).toMatchObject({success: true});
    expect(getDispatched().config.config).toMatchObject({
      colorScale: 'quantize',
      colorField: {name: 'count'}
    });
    expect(getDispatched().config.config.visConfig.colorRange.colorMap).toBeUndefined();
  });

  it('creates a native H3 layer for the h3 command alias', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        fields: [{name: 'hex_id', type: ALL_FIELD_TYPES.h3}],
        rows: [['8928308280fffff']]
      } as any
    });
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'h3'
      })
    ).toMatchObject({success: true});
    expect(getDispatched().config).toMatchObject({
      type: 'hexagonId',
      config: {columns: {hex_id: 'hex_id'}}
    });
  });

  it.each(['add', 'update'])('binds H3 height on %s and preserves color', async step => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        fields: [
          {name: 'hex_id', type: ALL_FIELD_TYPES.h3},
          {name: 'elevation_m', type: ALL_FIELD_TYPES.integer},
          {name: 'slope', type: ALL_FIELD_TYPES.real}
        ],
        rows: [
          ['8928308280fffff', -5000, 0.5],
          ['8928308280bffff', 4080, 2.5]
        ]
      } as any
    });
    let state = {...INITIAL_VIS_STATE, datasets: {[table.id]: table}};
    const ctx = {
      ...makeCtx(table).ctx,
      getVisState: () => state,
      dispatch: action => {
        state = visStateReducer(state, action);
      }
    };
    const options = {
      sizeField: 'elevation_m',
      enable3d: true,
      sizeRange: [0, 908],
      elevationScale: 10,
      fixedHeight: false,
      enableElevationZoomFactor: false
    };
    const add = getAddLayerCommand(ctx as any);
    const input = {datasetName: table.id, layerType: 'h3', colorBy: 'elevation_m'};
    expect(await add.execute({} as any, {...input, options: {sizeField: 'hex_id'}})).toMatchObject({
      success: false
    });
    expect(state.layers).toHaveLength(0);
    expect(
      await add.execute({} as any, {
        ...input,
        options: step === 'add' ? options : {enable3d: false}
      })
    ).toMatchObject({success: true});
    const layerId = state.layers[0].id;
    const read = () => getLayerOptionsCommand(ctx as any).execute({} as any, {layerId});
    const set = (options: Record<string, unknown>) =>
      getSetLayerOptionsCommand(ctx as any).execute({} as any, {layerId, options});
    if (step === 'update') {
      expect(await read()).toMatchObject({
        data: {settings: {sizeField: {value: null, options: ['elevation_m', 'slope']}}}
      });
      expect(await set({enableWaterLevel: true})).toMatchObject({success: false});
      expect(await set({hillshade: true})).toMatchObject({success: false});
      expect(await set(options)).toMatchObject({success: true, data: {options}});
    }
    expect(await read()).toMatchObject({
      data: {settings: {sizeField: {value: 'elevation_m'}, enable3d: {value: true}}}
    });
    expect(state.layers[0].config).toMatchObject({
      sizeField: {name: 'elevation_m'},
      sizeScale: 'linear',
      sizeDomain: [-5000, 4080],
      visConfig: {sizeRange: [0, 908], elevationScale: 10}
    });
    expect(state.layers[0].config.visConfig).not.toHaveProperty('sizeField');
    expect(visStateSchema.v1.save(state).visState.layers[0].config.visConfig).not.toHaveProperty(
      'surface'
    );
    expect(await read()).toMatchObject({data: {settings: {surface: {value: false}}}});
    const terrain = state.layers[0];
    for (const option of [{hillshade: true}, {enableWaterLevel: true}]) {
      const categorical = new KeplerGlLayers.H3Layer({dataId: table.id});
      categorical.updateLayerConfig({sizeField: table.fields[0]});
      expect(() => validateLayerOptions(categorical, table, option)).toThrow(/numeric/);
      expect(() =>
        validateLayerOptions(new KeplerGlLayers.PointLayer({dataId: table.id}), table, option)
      ).toThrow(/Unsupported option/);
    }
    const renderTerrain = (extra = {}) =>
      state.layers[0].renderLayer({
        data: terrain.formatLayerData(state.datasets, {}),
        dataset: table,
        gpuFilter: table.gpuFilter,
        idx: 0,
        visible: true,
        layerCallbacks: {},
        interactionConfig: {brush: {enabled: false, config: {size: 1}}, tooltip: {enabled: false}},
        mapState: {latitude: 20, longitude: -157, zoom: 7, width: 1280, height: 720},
        ...extra
      } as any) as any;
    const saved = visStateSchema.v1.save(state).visState;
    const clean = saved.layers[0].config.visConfig;
    for (const key of [
      'enableWaterLevel',
      'waterLevel',
      'showShoreline',
      'hillshade',
      'hillshadeIntensity',
      'hillshadeAzimuth',
      'surface'
    ])
      expect(clean).not.toHaveProperty(key);
    const old = {...clean, shadedRelief: true, reliefHillshade: false, waterLevel: -150};
    const reload = visStateSchema.v1.load({
      ...saved,
      layers: [{...saved.layers[0], config: {...saved.layers[0].config, visConfig: old}}]
    }).visState?.layers?.[0]?.config?.visConfig;
    expect(reload).toMatchObject({
      enableWaterLevel: true,
      waterLevel: -150,
      hillshade: false,
      showShoreline: true,
      surface: true
    });
    expect(reload).not.toHaveProperty('shadedRelief');
    expect(reload?.colorRange?.colorMap?.[5]).toEqual([0, '#B0D4A9']);
    const geometry = (resolution: number) => {
      const [deck] = renderTerrain();
      deck.state = {resolution, vertices: [], hasPentagon: false, hasMultipleRes: false};
      deck.context = {viewport: {}};
      return {cell: deck.props.data[1], layer: deck.renderLayers()};
    };
    expect(geometry(9).layer.props.extruded).toBe(true);
    expect(await set({surface: true})).toMatchObject({success: true});
    expect(visStateSchema.v1.save(state).visState.layers[0].config.visConfig.surface).toBe(true);
    const {cell, layer: surface} = geometry(9);
    expect(surface.props.extruded).toBe(false);
    expect(surface.props.getPosition(cell, {})[2]).toBeCloseTo(9080);
    const polygon = geometry(1).layer;
    expect(polygon.props.positionFormat).toBe('XYZ');
    expect(polygon.props.getPolygon(cell, {})[2]).toBeCloseTo(9080);
    expect(await set({surface: false})).toMatchObject({success: true});
    expect(geometry(9).layer.props.extruded).toBe(true);
    const sample = () => {
      const [deck] = renderTerrain();
      return deck.props.getFillColor(deck.props.data[0], {});
    };
    const fill = sample();
    const initialExtensions = renderTerrain()[0].props.extensions;
    expect(await set({hillshade: true, enable3d: false, hillshadeIntensity: 0})).toMatchObject({
      success: true
    });
    expect(sample()).toEqual(fill);
    expect(await set({hillshadeIntensity: 1})).toMatchObject({success: true});
    expect(sample()).not.toEqual(fill);
    const firstOnly = {
      ...table.gpuFilter,
      filterValueUpdateTriggers: {
        gpuFilter_0: {name: 'index'},
        gpuFilter_1: null,
        gpuFilter_2: null,
        gpuFilter_3: null
      },
      filterRange: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      filterValueAccessor: () => () => row => [row.index, 0, 0, 0]
    };
    const [solo, outline] = renderTerrain({
      gpuFilter: firstOnly,
      objectHovered: {
        picked: true,
        index: 0,
        object: renderTerrain()[0].props.data[0],
        layer: {props: {id: layerId, idx: 0}}
      }
    });
    expect(outline).toBeDefined();
    expect(solo.props.getFillColor(solo.props.data[0], {})).toEqual(fill);
    expect(sample()).not.toEqual(fill);
    expect(await set({hillshade: false})).toMatchObject({success: true});
    expect(sample()).toEqual(fill);
    const transitions = getPropertyTransitionsCommand(ctx as any);
    const track = {
      action: 'add',
      target: {type: 'layer', id: layerId},
      property: 'waterLevel',
      block: {
        id: 'drawdown',
        startTimeMs: 1450,
        endTimeMs: 17000,
        startValue: 0,
        endValue: -5000,
        easing: 'easeInOut'
      }
    };
    expect(await transitions.execute({} as any, track)).toMatchObject({success: false});
    expect(await set({enableWaterLevel: true, waterLevel: 0})).toMatchObject({success: true});
    expect(await transitions.execute({} as any, track)).toMatchObject({success: true});
    expect(
      [0, 9225, 18000].map(t => getLayerAnimatedConfig(state.layers[0], t).visConfig?.waterLevel)
    ).toEqual([0, -2500, -5000]);
    expect(await set({enableWaterLevel: false, waterLevel: -12001})).toMatchObject({
      success: false
    });
    expect(await read()).toMatchObject({
      data: {settings: {enableWaterLevel: {value: true}, waterLevel: {value: 0}}}
    });
    expect(await set({waterLevel: -2500})).toMatchObject({success: true});
    const current = state.layers[0];
    const [flat] = renderTerrain();
    expect(flat.props.extruded).toBe(false);
    expect(flat.props.getFillColor(flat.props.data[0], {})).toEqual(fill);
    expect(renderTerrain()).toHaveLength(1);
    const pick = (index: number) => ({
      picked: true,
      index,
      object: flat.props.data[index],
      layer: {props: {id: layerId, idx: 0}}
    });
    const tooltip = (index: number, animationTimeMs?: number) =>
      getLayerHoverProp({
        ...state,
        animationTimeMs,
        hoverInfo: pick(index) as any,
        layersToRender: {[layerId]: true},
        interactionConfig: {
          ...state.interactionConfig,
          tooltip: {...state.interactionConfig.tooltip, enabled: true}
        }
      });
    expect(tooltip(0)).toBeNull();
    expect(tooltip(1)?.data).toBeTruthy();
    expect(tooltip(0, 18000)?.data).toBeTruthy();
    expect(tooltip(0, 9225)).toBeNull();
    expect(renderTerrain({objectHovered: pick(0)})).toHaveLength(1);
    expect(renderTerrain({objectHovered: pick(1)})).toHaveLength(2);
    const data = current.formatLayerData(state.datasets, {});
    const withLabels = {
      ...data,
      textLabels: [{getText: row => String(row.index), characterSet: ['0', '1']}]
    };
    const [cells, labels] = renderTerrain({data: withLabels});
    expect(labels.props.filterRange).toEqual(cells.props.filterRange);
    const shown = ({props}) =>
      props.data.filter(row =>
        props
          .getFilterValue(row)
          .every(
            (v, i) =>
              Math.fround(v) >= props.filterRange[i][0] && Math.fround(v) <= props.filterRange[i][1]
          )
      );
    expect(cells.props.extensions).toEqual(initialExtensions);
    expect(labels.props.data.map(labels.props.getFilterValue)).toEqual([
      [0, 0, 0, 0],
      [1, 0, 0, 0]
    ]);
    expect(shown(labels)).toEqual(shown(cells));
    expect(labels.props.extensions).toEqual(cells.props.extensions);
    const filtered = {
      ...table.gpuFilter,
      filterValueUpdateTriggers: {
        gpuFilter_0: 'a',
        gpuFilter_1: 'b',
        gpuFilter_2: 'c',
        gpuFilter_3: 'd'
      },
      filterRange: [
        [0, 1],
        [0, 1],
        [0, 1],
        [1, 1]
      ],
      filterValueAccessor: () => () => row => [row.index, row.index, row.index, row.index]
    };
    const [filteredCells, filteredLabels] = renderTerrain({
      data: withLabels,
      dataset: {...table, gpuFilter: filtered},
      gpuFilter: filtered
    });
    expect(filteredCells.props.data).toBe(cells.props.data);
    expect(filteredCells.props.getFilterValue(filteredCells.props.data[0])[0]).toBeLessThan(0);
    expect(shown(filteredCells).map(row => row.index)).toEqual([1]);
    expect(shown(filteredLabels).map(filteredLabels.props.getText)).toEqual(['1']);
    expect(tooltip(0, 18000)).toBeNull();
    expect(await set({elevationScale: 100})).toMatchObject({success: true});
    expect(renderTerrain()[0].props.filterRange).toEqual(cells.props.filterRange);
    expect(await set({elevationScale: 10})).toMatchObject({success: true});
    expect(await set({showShoreline: true, enable3d: true})).toMatchObject({success: true});
    const [deck, coast] = renderTerrain();
    if (!(current instanceof KeplerGlLayers.H3Layer)) throw new Error('Expected H3 layer');
    expect(visStateSchema.v1.save(state).visState.layers[0].config.visConfig).toMatchObject({
      enableWaterLevel: true,
      waterLevel: -2500
    });
    expect(current.getPresentationMetrics()).toMatchObject([
      {id: 'waterLevel'},
      {id: 'exposedCells', thresholdField: 'elevation_m'}
    ]);
    expect(deck.props.filterRange).toEqual([
      [1, 2],
      [0, 0],
      [0, 0],
      [0, 0]
    ]);
    const [, globe] = renderTerrain({
      mapState: {globe: {enabled: true}, zoom: 7, layerParameters: {blend: true}}
    });
    expect(globe.props).toMatchObject({greatCircle: true, getHeight: 0, parameters: {blend: true}});
    expect(globe.props.parameters.depthCompare).not.toBe('always');
    const [only, hiddenCoast] = renderTerrain({gpuFilter: firstOnly, data: withLabels});
    expect(shown(only)).toHaveLength(0);
    expect(hiddenCoast.props.data).toHaveLength(0);
    const [both, restored] = renderTerrain({
      gpuFilter: {
        ...firstOnly,
        filterRange: [
          [0, 1],
          [0, 0],
          [0, 0],
          [0, 0]
        ]
      },
      data: withLabels
    });
    expect(both.props.data).toBe(only.props.data);
    expect(shown(both).map(d => d.index)).toEqual([1]);
    expect(restored.props.data).toHaveLength(1);
    expect(coast.props.data).toHaveLength(1);
    expect(coast.props.getSourcePosition(coast.props.data[0])[2]).toBeCloseTo(5000);
    for (const waterLevel of [-4999.9999, -4999.75, -5000, -4999.75, -2500]) {
      expect(await set({waterLevel})).toMatchObject({success: true});
      const [frame] = renderTerrain();
      const selected = shown(frame);
      expect(Boolean(tooltip(0))).toBe(waterLevel === -5000);
      expect(selected).toHaveLength(waterLevel === -5000 ? 2 : 1);
    }
    expect(await set({enableWaterLevel: false})).toMatchObject({success: true});
    expect(renderTerrain()).toHaveLength(1);
    expect(renderTerrain()[0].props.extensions).toEqual(initialExtensions);
    expect(renderTerrain()[0].props.filterRange).toEqual(table.gpuFilter.filterRange);
    expect(tooltip(0)?.data).toBeTruthy();
    expect(await set({sizeField: 'slope'})).toMatchObject({success: true});
    expect(await set({opacity: 0.8})).toMatchObject({success: true});
    expect(state.layers[0].config).toMatchObject({
      colorField: {name: 'elevation_m'},
      sizeField: {name: 'slope'},
      sizeDomain: [0.5, 2.5]
    });
    const before = state;
    for (const sizeField of ['', 'missing', 'hex_id', 0, false]) {
      expect(await set({sizeField, enable3d: false})).toMatchObject({success: false});
    }
    expect(await set({sizeField: 'elevation_m', opacity: 2})).toMatchObject({success: false});
    expect(state).toBe(before);
  });

  it('rejects H3 height options on a point layer before dispatch', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'point',
        options: {sizeField: 'count'}
      })
    ).toMatchObject({success: false, error: expect.stringContaining('sizeField')});
    expect(getDispatched()).toBeNull();
  });

  it('rejects an explicit misspelled flow weight without dispatching', async () => {
    const table = await makeTwoPairTable();
    const {ctx, getDispatched} = makeCtx(table);
    expect(
      await getAddLayerCommand(ctx as any).execute({} as any, {
        datasetName: table.id,
        layerType: 'flow',
        countColumn: 'counts'
      })
    ).toMatchObject({success: false, error: expect.stringContaining('counts')});
    expect(getDispatched()).toBeNull();
  });
});
