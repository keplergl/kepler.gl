// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerManager, WebMercatorViewport} from '@deck.gl/core';
import {device} from '@deck.gl/test-utils';
import {Matrix3, Vector3} from '@math.gl/core';
import {KeplerGlobeView} from '@kepler.gl/deckgl-layers';
import TripLayer from './trip-layer';
import {
  getAnimationDomainFromTimestamps,
  getTripLongitude,
  isTripGeoJsonField,
  parseTripGeoJsonTimestamp
} from './trip-utils';
import KeplerTable from '@kepler.gl/table';
import {ALL_FIELD_TYPES, DEFAULT_TEXT_LABEL, SCALE_TYPES} from '@kepler.gl/constants';
import {exportToJsonString, timeToUnixMilli} from '@kepler.gl/utils';
import {KeplerGlSchema} from '@kepler.gl/schemas';
import {console as Console} from 'global/window';
import {
  mockStateWithSyncedFilterAndTripLayer,
  syncedFilterWithTripLayerMap
} from 'test/fixtures/synced-filter-with-trip-layer';

jest.mock('@kepler.gl/utils', () => {
  const actual = jest.requireActual('@kepler.gl/utils');
  return {...actual, timeToUnixMilli: jest.fn(actual.timeToUnixMilli)};
});

/**
 * Build a small taxi-trip table: 3 trips (2 points each) across 3 companies.
 * Rows are grouped by trip id so that feature index != row index — the first
 * trip occupies rows 0-1, so reading the color field by feature index would
 * return the first trip's company for the first two features.
 */
async function makeTripTable(rows?: any[][]) {
  const table = new KeplerTable({color: [255, 0, 0]} as any);
  await table.importData({
    data: {
      rows: rows ?? [
        // trip 1 (Uber): 2 points
        ['t1', 37.77, -122.42, '2024-01-01 00:00:00', 'Uber'],
        ['t1', 37.78, -122.41, '2024-01-01 00:00:10', 'Uber'],
        // trip 2 (Lyft): 2 points
        ['t2', 37.79, -122.4, '2024-01-01 00:00:20', 'Lyft'],
        ['t2', 37.8, -122.39, '2024-01-01 00:00:30', 'Lyft'],
        // trip 3 (Waymo): 2 points
        ['t3', 37.81, -122.38, '2024-01-01 00:00:40', 'Waymo'],
        ['t3', 37.82, -122.37, '2024-01-01 00:00:50', 'Waymo']
      ],
      fields: [
        {name: 'id', type: ALL_FIELD_TYPES.string},
        {name: 'latitude', type: ALL_FIELD_TYPES.real},
        {name: 'longitude', type: ALL_FIELD_TYPES.real},
        {name: 'timestamp', type: ALL_FIELD_TYPES.timestamp},
        {name: 'company', type: ALL_FIELD_TYPES.string}
      ]
    } as any
  });
  return table;
}

function makeTripLayer(table: KeplerTable) {
  const layer = new TripLayer({
    id: 'trip1',
    dataId: table.id,
    columnMode: 'table',
    columns: {
      id: {value: 'id', fieldIdx: table.fields.findIndex(f => f.name === 'id')},
      lat: {value: 'latitude', fieldIdx: table.fields.findIndex(f => f.name === 'latitude')},
      lng: {value: 'longitude', fieldIdx: table.fields.findIndex(f => f.name === 'longitude')},
      timestamp: {
        value: 'timestamp',
        fieldIdx: table.fields.findIndex(f => f.name === 'timestamp')
      },
      geojson: {value: null, fieldIdx: -1}
    }
  } as any);

  const companyField = table.fields.find(f => f.name === 'company')!;
  layer.updateLayerConfig({
    colorField: companyField,
    colorScale: SCALE_TYPES.customOrdinal,
    colorDomain: ['Uber', 'Lyft', 'Waymo'],
    visConfig: {
      ...layer.config.visConfig,
      colorRange: {
        name: 'custom',
        type: 'customOrdinal',
        category: 'Custom',
        colors: ['#000000', '#FF00BF', '#00A86B', '#E82127'],
        colorMap: [
          ['Lyft', '#000000'],
          ['Tesla', '#FF00BF'],
          ['Uber', '#00A86B'],
          ['Waymo', '#E82127']
        ]
      }
    }
  });
  return layer;
}

describe('TripLayer stroke width slider', () => {
  it('maps 0–1 onto the first 20% of the track at 0.01 steps', () => {
    const layer = new TripLayer({id: 'trip_stroke'});
    expect(layer.visConfigSettings.thickness).toMatchObject({
      step: 0.01,
      range: [0, 100],
      focusRange: [0, 1],
      focusWeight: 0.2
    });
  });
});

describe('TripLayer model rotation accessors', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('preserves zero rotations without missing-accessor warnings', () => {
    const layer = new TripLayer({id: 'trip_rotations'});
    layer.updateLayerVisConfig({adjustRoll: 0, adjustPitch: 0, adjustYaw: 45});
    const warn = jest.spyOn(Console, 'warn').mockImplementation(() => undefined);

    const accessors = layer.getAttributeAccessors({dataContainer: null as any});

    expect(accessors).toMatchObject({getAdjustRoll: 0, getAdjustPitch: 0, getAdjustYaw: 45});
    expect(warn).not.toHaveBeenCalled();
  });

  test.each([null, undefined])('warns when a rotation accessor is %s', value => {
    const layer = new TripLayer({id: 'trip_missing_rotation'});
    layer.updateLayerVisConfig({adjustRoll: value, adjustPitch: 0, adjustYaw: 45});
    const warn = jest.spyOn(Console, 'warn').mockImplementation(() => undefined);

    const accessors = layer.getAttributeAccessors({dataContainer: null as any});

    expect(accessors.getAdjustRoll).toBe(value);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('Failed to provide accessor function for getAdjustRoll');
  });
});

describe('TripLayer TABLE mode color by field', () => {
  it('getColor accessor maps each trip to its own company color', async () => {
    const table = await makeTripTable();
    const layer = makeTripLayer(table);

    layer.updateLayerMeta(table);
    const layerData = layer.formatLayerData({[table.id]: table}, null);

    // Each feature is a trip; getColor should return the trip's company color,
    // not the company of the row at the feature index.
    const colors = layerData.data.map(f => layerData.getColor(f));
    // Uber -> green [0,168,107], Lyft -> black [0,0,0], Waymo -> red [232,33,39]
    expect(colors[0]).toEqual([0, 168, 107]);
    expect(colors[1]).toEqual([0, 0, 0]);
    expect(colors[2]).toEqual([232, 33, 39]);
  });
});

test('a trip label with several fields follows the trip', async () => {
  const table = await makeTripTable([
    ['t1', 37.77, -122.42, '2024-01-01 00:00:00', 'Uber'],
    ['t1', 37.78, -122.41, '2024-01-01 00:00:10', 'Uber'],
    ['t1', 37.79, -122.4, '2024-01-01 00:00:20', 'Lyft'],
    ['t1', 37.8, -122.39, '2024-01-01 00:00:30', 'Lyft']
  ]);
  const layer = makeTripLayer(table);
  const [id, latitude, , , company] = table.fields;
  layer.updateLayerConfig({
    textLabel: [
      {
        ...DEFAULT_TEXT_LABEL,
        field: [
          {field: company},
          {field: latitude, format: '.1f'},
          {field: {...id, name: 'removed'}}
        ]
      }
    ]
  });
  const data = layer.formatLayerData({[table.id]: table}, null);
  const domain = layer.config.animation.domain!;
  const textAt = (currentTime: number) =>
    data.textLabels[0].getText(data.data[0], {domain, currentTime});

  expect(textAt(domain[0] + 5000)).toBe('company  Uber\nlatitude 37.8');
  expect(textAt(domain[0] + 25000)).toBe('company  Lyft\nlatitude 37.8');
});

describe('TripLayer multi-line labels', () => {
  test('grow away from the trip head as the label text changes over time', async () => {
    const table = await makeTripTable([
      ['t1', 37.77, -122.42, '2024-01-01 00:00:00', 'Uber\nBlack'],
      ['t1', 37.78, -122.41, '2024-01-01 00:00:10', 'Uber\nBlack'],
      ['t1', 37.79, -122.4, '2024-01-01 00:00:20', 'Lyft'],
      ['t1', 37.8, -122.39, '2024-01-01 00:00:30', 'Lyft']
    ]);
    const layer = makeTripLayer(table);
    const field = table.fields.find(f => f.name === 'company') ?? null;
    layer.updateLayerConfig({
      textLabel: [{...DEFAULT_TEXT_LABEL, field, alignment: 'top', anchor: 'middle', size: 18}]
    });
    const data = layer.formatLayerData({[table.id]: table}, null);
    const [feature] = data.data;
    const domain = layer.config.animation.domain!;
    const labelAt = (currentTime: number) => {
      const animationConfig = {domain, currentTime};
      const label = layer
        .renderLayer({
          data,
          animationConfig,
          gpuFilter: table.gpuFilter,
          mapState: {zoom: 10, latitude: 37.77, longitude: -122.42},
          visible: true
        })
        .find(deckLayer => deckLayer.id.includes('-label-'));
      return {
        text: label.props.getText(feature),
        offset: label.props.getPixelOffset(feature),
        trigger: label.props.updateTriggers.getPixelOffset.currentTime
      };
    };
    const early = labelAt(domain[0] + 5000);
    const late = labelAt(domain[0] + 25000);
    expect([early.text, late.text]).toEqual(['Uber\nBlack', 'Lyft']);
    // The extra 12px line moves the two-line label up instead of over the trip head.
    expect(early.offset[1]).toBeCloseTo(late.offset[1] - 12);
    expect([early.trigger, late.trigger]).toEqual([domain[0] + 5000, domain[0] + 25000]);
  });
});

describe('TripLayer antimeridian crossings', () => {
  test.each([1, -1])(
    'keeps the trail and animation on the short crossing (direction %i)',
    async sign => {
      const table = await makeTripTable([
        ['t1', 0, sign * 179, '2024-01-01 00:00:00', 'Uber'],
        ['t1', 0, sign * -179, '2024-01-01 00:10:00', 'Lyft']
      ]);
      const layer = makeTripLayer(table);
      layer.updateLayerVisConfig({useShortestPath: true});
      const data = layer.formatLayerData({[table.id]: table}, null);
      const domain = layer.config.animation.domain!;
      const animationConfig = {domain, currentTime: domain[0] + 450000};
      const [trail] = layer.renderLayer({
        data,
        animationConfig,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 0}
      });
      expect(trail.props.data.map(d => trail.props.getPath(d).map(p => p[0]))).toEqual([
        [sign * 179, sign * 180],
        [sign * -180, sign * -179]
      ]);
      expect(trail.props.data.map(d => trail.props.getTimestamps(d))).toEqual([
        [0, 300000],
        [300000, 600000]
      ]);
      const [frame] = layer.getDeckRenderCallbackData(animationConfig as any)!.data;
      expect(frame.position[0]).toBeCloseTo(sign * -179.5);
      expect(Math.abs(frame.orientation.yaw)).toBeCloseTo(sign === 1 ? 0 : 180);
      for (const d of trail.props.data) {
        expect(layer.getHoverData(d, table.dataContainer, table.fields, animationConfig)).toEqual(
          table.dataContainer.rowAsArray(1)
        );
      }
    }
  );

  test.each([
    {
      name: 'a return crossing',
      lng: [179, -179, 179],
      paths: [
        [179, 180],
        [-180, -179],
        [-179, -180],
        [180, 179]
      ],
      times: [
        [0, 150000],
        [150000, 300000],
        [300000, 450000],
        [450000, 600000]
      ]
    },
    {
      name: 'a route through Greenwich',
      lng: [179, 0, -179],
      paths: [[179, 0, -179]],
      times: [[0, 300000, 600000]]
    },
    {
      name: 'explicitly unwrapped coordinates with shortest path off',
      useShortestPath: false,
      lng: [181, 0, -179],
      paths: [[181, 0, -179]],
      times: [[0, 300000, 600000]]
    }
  ])(
    'preserves the route and timing for $name',
    async ({lng, paths, times, useShortestPath = true}) => {
      const table = await makeTripTable(
        lng.map((x, i) => [
          't1',
          0,
          x,
          new Date(Date.UTC(2024, 0, 1, 0, i * 5)).toISOString(),
          'Uber'
        ])
      );
      const layer = makeTripLayer(table);
      layer.updateLayerVisConfig({useShortestPath});
      const data = layer.formatLayerData({[table.id]: table}, null);
      const domain = layer.config.animation.domain!;
      const [trail] = layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 0},
        animationConfig: {domain, currentTime: domain[1]}
      });
      expect(trail.props.data.map(d => trail.props.getPath(d).map(p => p[0]))).toEqual(paths);
      expect(trail.props.data.map(d => trail.props.getTimestamps(d))).toEqual(times);
    }
  );
});

describe('TripLayer saved maps', () => {
  const start = 1564174363;

  function savedRoute(longitudes: number[], useShortestPath?: boolean) {
    const map = JSON.parse(JSON.stringify(syncedFilterWithTripLayerMap));
    const feature = map.datasets[1].data.allData[0][0];
    feature.geometry.coordinates = longitudes.map((lng, i) => [lng, 0, 0, start + i * 60]);
    if (useShortestPath !== undefined) {
      const {config} = map.config.config.visState.layers.find(l => l.type === 'trip');
      config.visConfig.useShortestPath = useShortestPath;
    }
    return {map, feature};
  }

  function enableModel(map) {
    const {config} = map.config.config.visState.layers.find(l => l.type === 'trip');
    Object.assign(config.visConfig, {
      scenegraphEnabled: true,
      scenegraph: 'custom',
      scenegraphCustomModelUrl: 'https://example.test/model.glb'
    });
  }

  function reopen(map, elapsedSeconds = 90) {
    const {mapState, visState} = mockStateWithSyncedFilterAndTripLayer(map);
    const idx = visState.layers.findIndex(l => l.type === 'trip');
    const layer = visState.layers[idx];
    const dataset = visState.datasets[layer.config.dataId];
    const animationConfig = {
      ...visState.animationConfig,
      currentTime: (start + elapsedSeconds) * 1000
    };
    const data = visState.layerData[idx];
    const [trail, ...models] = layer.renderLayer({
      data,
      gpuFilter: dataset.gpuFilter,
      mapState,
      animationConfig
    });
    return {trail: trail.props, deckTrail: trail, models, layer, dataset, data, animationConfig};
  }

  function renderedGlobeVertices(deckTrail) {
    const viewport = new KeplerGlobeView({resolution: 5}).makeViewport({
      width: 800,
      height: 600,
      viewState: {longitude: 180, latitude: 0, zoom: 1}
    });
    const manager = new LayerManager(device, {viewport});
    try {
      manager.setLayers([deckTrail]);
      const {vertexPositions, timestamps, instanceColors, instanceStrokeWidths, filterValues} =
        deckTrail.getAttributeManager().getAttributes();
      return Array.from({length: deckTrail.state.numInstances}, (_, i) => ({
        longitude: vertexPositions.value[i * 3],
        time: timestamps.value[i],
        color: Array.from(instanceColors.value.subarray(i * 4, i * 4 + 4)),
        width: instanceStrokeWidths.value[i],
        filter: filterValues.value[i * filterValues.size]
      }));
    } finally {
      manager.finalize();
    }
  }

  test.each([false, true])('times the 170°E–170°W globe trip (null waypoint: %p)', hasNullTrip => {
    const {map, feature} = savedRoute([170, -170], true);
    if (hasNullTrip) {
      map.datasets[1].data.allData.push([
        {...feature, geometry: {type: 'LineString', coordinates: [null]}},
        'B'
      ]);
    }
    map.config.config.mapState.globe = {enabled: true};
    enableModel(map);
    const {
      deckTrail,
      models: [marker]
    } = reopen(map, 15);
    const vertices = renderedGlobeVertices(deckTrail).map(({longitude, time}) => [longitude, time]);
    expect(vertices).toEqual([
      [170, 0],
      [175, 15000],
      [180, 30000],
      [-180, 30000],
      [-175, 45000],
      [-170, 60000]
    ]);
    const longitude = marker.props.getPosition(marker.props.data[0])[0];
    expect(vertices).toContainEqual([longitude, deckTrail.props.currentTime]);
  });

  const fractionalRoute = [171.37, 174.99999999999997, -168.9];
  const globeLongitudes = [171.37, 174.99999999999997, 175, 180, -180, -175, -170, -168.9];
  const sourceVertices = [0, 1, 1, 1, 1, 1, 1, 2];

  test('aligns globe timestamps, packed colors and widths across a fractional dateline crossing', () => {
    const {map, feature} = savedRoute(fractionalRoute, true);
    map.config.config.mapState.globe = {enabled: true};
    const colors = [
      [240, 10, 20, 180],
      [30, 210, 40, 140],
      [50, 60, 220, 95]
    ];
    const widths = [2, 5, 9];
    feature.properties.lineColor = colors.flat();
    feature.properties.lineWidth = widths;

    const vertices = renderedGlobeVertices(reopen(map).deckTrail);
    expect(vertices.map(v => v.longitude)).toEqual(globeLongitudes);
    expect(vertices.map(v => v.color)).toEqual(sourceVertices.map(i => colors[i]));
    expect(vertices.map(v => v.width)).toEqual(sourceVertices.map(i => widths[i]));

    // Each source leg takes one minute. Measure the second eastbound leg through 180°.
    const [, middle, end] = fractionalRoute;
    const msPerDegree = 60000 / (end + 360 - middle);
    const expectedTimes = globeLongitudes.map((lng, i) => {
      if (i === 0) return 0;
      const unwrapped = lng < 0 ? lng + 360 : lng;
      return Math.fround(60000 + (unwrapped - middle) * msPerDegree);
    });
    expect(vertices.map(v => v.time)).toEqual(expectedTimes);
  });

  test.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true]
  ])(
    'handles a null waypoint in the trail path (globe %p, shortest path %p)',
    (globe, shortest) => {
      const {map, feature} = savedRoute([170, -170], shortest);
      map.config.config.mapState.globe = {enabled: globe};
      const coordinates = [[10, 0, 0, start], null, [20, 0, 0, start + 60]];
      map.datasets[1].data.allData.push([
        {...feature, geometry: {type: 'LineString', coordinates}},
        'B'
      ]);

      const {trail} = reopen(map);
      const path = trail.data
        .filter(row => row.properties.index === 1)
        .flatMap(row => trail.getPath(row));
      expect(path).toEqual(globe && shortest ? [] : coordinates);
    }
  );

  test('keeps a seam-starting marker finite when no part covers its vertex', () => {
    const points = [
      [180, 0],
      [-179, 0]
    ];
    expect(getTripLongitude(points, -1, 180)).toBe(180);
    expect(getTripLongitude(points, 0.5, 0)).toBeCloseTo(-179.5);
  });

  test.each([null, undefined])('renders valid trips alongside a missing path (%p)', coordinates => {
    const {map, feature} = savedRoute([2, 3, 4]);
    map.datasets[1].data.allData.push([
      {...feature, geometry: {type: 'LineString', coordinates}},
      'B'
    ]);
    const {trail} = reopen(map);
    expect(trail.getPath(trail.data[0])).toEqual(feature.geometry.coordinates);
  });

  test('preserves the direction of a decimal 180° leg after a crossing', () => {
    const {map} = savedRoute([179, -179, -179.9, 0.1], true);
    const {layer, trail, animationConfig} = reopen(map, 150);
    const path = trail.getPath(trail.data[trail.data.length - 1]);
    expect(path[path.length - 2][0]).toBeCloseTo(-179.9);
    expect(path[path.length - 1][0]).toBeCloseTo(0.1);
    expect(layer.getDeckRenderCallbackData(animationConfig).data[0].position[0]).toBeCloseTo(-89.9);
  });

  test.each([undefined, false, true])('reopens a trip with shortest path set to %p', setting => {
    const {map} = savedRoute([100, -90], setting);
    const saved = JSON.parse(
      exportToJsonString(KeplerGlSchema.save(mockStateWithSyncedFilterAndTripLayer(map)))
    );
    for (const file of [map, saved]) {
      const {layer, trail, animationConfig} = reopen(file, 30);
      expect(layer.config.visConfig.useShortestPath).toBe(setting === true);
      expect(trail.data.map(row => trail.getPath(row).map(p => p[0]))).toEqual(
        setting
          ? [
              [100, 180],
              [-180, -90]
            ]
          : [[100, -90]]
      );
      const [frame] = layer.getDeckRenderCallbackData(animationConfig).data;
      expect(frame.position[0]).toBe(setting ? -175 : 5);
      expect(Math.abs(frame.orientation.yaw)).toBe(setting ? 0 : 180);
    }
  });

  test.each([undefined, true])(
    'restores a filtered, unwrapped table trip with shortest path %p',
    setting => {
      const {map} = savedRoute([], setting);
      const dataset = map.datasets[1].data;
      dataset.fields = [
        {name: 'id', type: 'string', analyzerType: 'STRING'},
        {name: 'lat', type: 'real', analyzerType: 'FLOAT'},
        {name: 'lng', type: 'real', analyzerType: 'FLOAT'},
        {name: 'time', type: 'timestamp', format: 'X', analyzerType: 'DATETIME'},
        {name: 'section', type: 'string', analyzerType: 'STRING'}
      ];
      dataset.allData = [
        ['A', 0, 181, start, 'approach'],
        ['A', 0, 100, start + 60, 'retained'],
        ['A', 0, -90, start + 120, 'retained']
      ];
      const visState = map.config.config.visState;
      const {config} = visState.layers.find(l => l.type === 'trip');
      Object.assign(config, {
        columnMode: 'table',
        columns: {id: 'id', lat: 'lat', lng: 'lng', timestamp: 'time'}
      });
      visState.filters = [
        {
          dataId: [dataset.id],
          id: 'section-filter',
          name: ['section'],
          type: 'multiSelect',
          value: ['retained'],
          gpu: false
        }
      ];
      enableModel(map);
      const {
        trail,
        layer,
        dataset: table,
        animationConfig,
        models: [model]
      } = reopen(map);
      expect(table.filteredIndex).toEqual([1, 2]);
      expect(trail.data.map(row => trail.getPath(row).map(p => p[0]))).toEqual(
        setting
          ? [
              [100, 180],
              [-180, -90]
            ]
          : [[100, -90]]
      );
      const midpoint = setting ? -175 : 5;
      expect(model.props.getPosition(model.props.data[0])[0]).toBe(midpoint);
      expect(layer.getDeckRenderCallbackData(animationConfig).data[0].position[0]).toBe(midpoint);
    }
  );

  test.each([undefined, true])(
    'keeps a starting dateline leg on its departing edge with shortest path %p',
    setting => {
      const {map, feature} = savedRoute([180, 180, 179, -179], setting);
      feature.geometry.coordinates.forEach((point, i) => {
        point[1] = i;
      });
      const {layer, trail, animationConfig} = reopen(map, 30);
      expect(
        trail
          .getPath(trail.data[0])
          .slice(0, 2)
          .map(p => p[0])
      ).toEqual([180, 180]);
      expect(layer.getDeckRenderCallbackData(animationConfig).data[0].position[0]).toBe(180);
    }
  );

  test('preserves per-vertex colors on both sides of a crossing', () => {
    const {map, feature} = savedRoute([178, 179, -179, -178], true);
    const colors = [
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 0]
    ];
    feature.properties.lineColor = colors;
    const {trail} = reopen(map);
    expect(trail.data.map(d => trail.getColor(d))).toEqual([
      [colors[0], colors[1], colors[1]],
      [colors[1], colors[2], colors[3]]
    ]);
  });

  test('restores packed RGBA colors and per-vertex widths on a split trip', () => {
    const {map, feature} = savedRoute([178, 179, -179, -178], true);
    const colors = [
      [255, 0, 0, 200],
      [0, 255, 0, 160],
      [0, 0, 255, 120],
      [255, 255, 0, 80]
    ];
    feature.properties.lineColor = colors.flat();
    feature.properties.lineWidth = [1, 3, 7, 9];
    const {trail} = reopen(map);
    expect(trail.data.map(row => trail.getColor(row).flat())).toEqual([
      [colors[0], colors[1], colors[1]].flat(),
      [colors[1], colors[2], colors[3]].flat()
    ]);
    expect(trail.data.map(row => trail.getWidth(row))).toEqual([
      [1, 3, 3],
      [3, 7, 9]
    ]);
  });

  test.each([1, -1])('keeps the moving model on the visible edge for a dateline leg (%i)', sign => {
    const {map, feature} = savedRoute([sign * 179, sign * -180, sign * -180], true);
    feature.geometry.coordinates.forEach((p, i) => {
      p[1] = i;
    });
    enableModel(map);
    const {
      trail,
      models: [model]
    } = reopen(map);
    const edge = sign * 180;
    expect(
      trail
        .getPath(trail.data[0])
        .slice(-2)
        .map(p => p[0])
    ).toEqual([edge, edge]);
    expect(model.props.getPosition(model.props.data[0])).toEqual([edge, 1.5, 0]);
    // Mercator's shader would otherwise wrap +180 back to the opposite edge.
    expect(model.props.wrapLongitude).toBe(false);
  });

  test('wraps an explicitly unwrapped marker when another trip needs the positive dateline edge', () => {
    const {map} = savedRoute([350, 351, 352], true);
    const {feature} = savedRoute([179, -180, -180]);
    map.datasets[1].data.allData.push([feature, 'B']);
    enableModel(map);
    const {models} = reopen(map);
    const longitudes = models.flatMap(({props}) =>
      props.data.map(f => {
        const [lng] = props.getPosition(f);
        return props.wrapLongitude ? ((lng + 180) % 360) - 180 : lng;
      })
    );
    expect(longitudes.sort((a, b) => a - b)).toEqual([-8.5, 180]);
  });

  test('places the marker at the final vertex when a cut rounds to that vertex index', () => {
    const endpoint = -179.99999999999997;
    const {map} = savedRoute([1, 15, 30, 45, 60, endpoint], true);
    enableModel(map);
    const {
      models: [model]
    } = reopen(map, 300);
    expect(model.props.getPosition(model.props.data[0])).toEqual([endpoint, 0, 0]);
  });

  test('retains geometry, timing and hover data for a feature with authored __source metadata', () => {
    const {map, feature} = savedRoute([20, 21, 22]);
    feature.__source = {index: 0, object: 'survey-A', path: 'original.gpx'};
    const {trail, layer, dataset, animationConfig} = reopen(map);
    const [row] = trail.data;
    expect(trail.getPath(row)).toEqual(feature.geometry.coordinates);
    expect(trail.getTimestamps(row)).toEqual([0, 60000, 120000]);
    expect(layer.getHoverData(row, dataset.dataContainer, dataset.fields, animationConfig)).toEqual(
      dataset.dataContainer.row(0)
    );
  });

  test.each([1, -1])('keeps trail and marker on the authored 180° leg (direction %i)', sign => {
    const {map} = savedRoute([sign * 179, sign * -179, sign], true);
    const {trail, layer, animationConfig} = reopen(map);
    const last = trail.data[trail.data.length - 1];
    const end = trail
      .getPath(last)
      .slice(-2)
      .map(p => p[0]);
    expect(end).toEqual([sign * -179, sign]);
    expect(trail.getTimestamps(last).slice(-2)).toEqual([60000, 120000]);
    const [frame] = layer.getDeckRenderCallbackData(animationConfig).data;
    expect(frame.position[0]).toBe((end[0] + end[1]) / 2);
  });

  function savedSpeedRoute(longitudes: number[]) {
    const map = JSON.parse(JSON.stringify(syncedFilterWithTripLayerMap));
    const dataset = map.datasets[1].data;
    dataset.fields = [
      {name: 'id', type: 'string', analyzerType: 'STRING'},
      {name: 'lat', type: 'real', analyzerType: 'FLOAT'},
      {name: 'lng', type: 'real', analyzerType: 'FLOAT'},
      {name: 'timestamp', type: 'timestamp', format: 'X', analyzerType: 'DATETIME'},
      {name: 'speed', type: 'integer', analyzerType: 'INT'}
    ];
    dataset.allData = longitudes.map((lng, i) => ['vehicle', 0.1, lng, start + i, i]);
    const visState = map.config.config.visState;
    const {config} = visState.layers.find(l => l.type === 'trip');
    config.columnMode = 'table';
    config.columns = {id: 'id', lat: 'lat', lng: 'lng', timestamp: 'timestamp'};
    config.visConfig.useShortestPath = true;
    visState.filters = [
      {
        id: 'speed',
        dataId: [dataset.id],
        name: ['speed'],
        type: 'range',
        value: [0, longitudes.length - 1],
        gpu: true
      }
    ];
    return map;
  }

  test('keeps the saved speed filter aligned with fractional globe vertices', () => {
    const map = savedSpeedRoute(fractionalRoute);
    map.config.config.mapState.globe = {enabled: true};
    const vertices = renderedGlobeVertices(reopen(map).deckTrail);
    expect(vertices.map(v => [v.longitude, v.filter])).toEqual(
      globeLongitudes.map((lng, i) => [lng, sourceVertices[i]])
    );
  });

  test('updates the GPU filter on a Trip model as the playhead moves between rows', () => {
    const map = savedSpeedRoute([20, 21, 22, 23]);
    enableModel(map);
    map.config.config.visState.filters[0].value = [1, 2];
    const {layer, dataset, data, animationConfig, models} = reopen(map, 1);
    const [model] = models;
    const view = new KeplerGlobeView({resolution: 5}).makeViewport({
      width: 800,
      height: 600,
      viewState: {longitude: 20, latitude: 0, zoom: 1}
    });
    const manager = new LayerManager(device, {viewport: view});

    try {
      const filterValue = scenegraph => {
        const localModel = scenegraph.clone({scenegraph: null});
        manager.setLayers([localModel]);
        const filter = localModel.getAttributeManager().getAttributes().filterValues;
        expect(filter).toBeDefined();
        return filter.value[0];
      };

      // The active row has speed 1 and passes the filter.
      expect(filterValue(model)).toBe(1);

      const [, laterModel] = layer.renderLayer({
        data,
        gpuFilter: dataset.gpuFilter,
        mapState: {zoom: 1, latitude: 0, longitude: 20},
        animationConfig: {...animationConfig, currentTime: (start + 3) * 1000}
      });
      // Speed 3 falls outside the same range, with the same model and filter.
      expect(filterValue(laterModel)).toBe(3);
    } finally {
      manager.finalize();
    }
  });

  function passesGpuFilter({props}) {
    const values = props.getFilterValue(props.data[0]).map(Math.fround);
    return values.every(
      (value, i) =>
        value >= Math.fround(props.filterRange[i][0]) &&
        value <= Math.fround(props.filterRange[i][1])
    );
  }

  test.each([
    {elapsedSeconds: 1, visible: true},
    // The trail leaving speed 1 stays visible until the playhead reaches speed 2.
    {elapsedSeconds: 1.5, visible: true},
    {elapsedSeconds: 2, visible: false},
    {elapsedSeconds: 2.5, visible: false},
    {elapsedSeconds: 3, visible: false}
  ])(
    'filters a Trip model by the row it last reached at $elapsedSeconds s',
    ({elapsedSeconds, visible}) => {
      const map = savedSpeedRoute([20, 21, 22, 23]);
      enableModel(map);
      map.config.config.visState.filters[0].value = [0, 1];
      const {
        models: [model]
      } = reopen(map, elapsedSeconds);
      expect(passesGpuFilter(model)).toBe(visible);
    }
  );

  test.each([
    {name: 'ends', syncTimelineMode: 1, window: t => [0, t]},
    {name: 'starts', syncTimelineMode: 0, window: t => [t, 3]}
  ])(
    'keeps a Trip model visible while a synced time filter $name at the playhead',
    ({syncTimelineMode, window}) => {
      for (const elapsedSeconds of [0.5, 1, 1.5, 2, 2.5]) {
        const map = savedSpeedRoute([20, 21, 22, 23]);
        enableModel(map);
        const {visState} = map.config.config;
        visState.filters = [
          {
            ...visState.filters[0],
            id: 'time',
            name: ['timestamp'],
            type: 'timeRange',
            value: window(elapsedSeconds).map(t => (start + t) * 1000),
            animationWindow: 'free',
            syncedWithLayerTimeline: true,
            syncTimelineMode
          }
        ];
        const {
          dataset,
          models: [model]
        } = reopen(map, elapsedSeconds);
        expect(Object.values(dataset.gpuFilter.filterValueUpdateTriggers).some(Boolean)).toBe(true);
        expect(passesGpuFilter(model)).toBe(true);
      }
    }
  );

  test('hides a Trip model when the playhead is outside a time filter', () => {
    const map = savedSpeedRoute([20, 21, 22, 23]);
    enableModel(map);
    const {visState} = map.config.config;
    visState.filters = [
      {
        ...visState.filters[0],
        id: 'time',
        name: ['timestamp'],
        type: 'timeRange',
        value: [start * 1000, (start + 1) * 1000],
        animationWindow: 'free'
      }
    ];
    const {
      models: [model]
    } = reopen(map, 1.5);
    expect(passesGpuFilter(model)).toBe(false);
  });

  test('reads each source filter value once across repeated crossings', () => {
    const count = 64;
    const map = savedSpeedRoute(Array.from({length: count}, (_, i) => (i % 2 ? -179.2 : 179.2)));
    const {trail, dataset: restored} = reopen(map);
    const speed = restored.fields.find(f => f.name === 'speed');
    const reads = jest.spyOn(speed, 'valueAccessor');
    for (const row of trail.data) {
      expect(trail.getFilterValue(row).map(v => v[0])).toEqual(
        trail.getTimestamps(row).map(t => Math.floor(t / 1000))
      );
    }
    expect(reads).toHaveBeenCalledTimes(count);
  });
});

// The discarded middle vertex bends east; the retained trail runs due north.
async function makeFilteredModelTrip() {
  const table = new KeplerTable({color: [255, 0, 0]} as any);
  await table.importData({
    data: {
      rows: [
        ['removed', 0, 50, '2024-01-01 00:00:00', 'Uber', 0, 45],
        ['trip', 0, 0, '2024-01-01 00:00:00', 'Uber', 0, 45],
        ['trip', 10, 0, '2024-01-01 00:00:10', 'Lyft', 0, 30],
        ['trip', 15, 10, '2024-01-01 00:00:15', 'Uber', 0, 45],
        ['trip', 20, 0, '2024-01-01 00:00:20', 'Waymo', 0, 60]
      ],
      fields: [
        {name: 'id', type: ALL_FIELD_TYPES.string},
        {name: 'latitude', type: ALL_FIELD_TYPES.real},
        {name: 'longitude', type: ALL_FIELD_TYPES.real},
        {name: 'timestamp', type: ALL_FIELD_TYPES.timestamp},
        {name: 'company', type: ALL_FIELD_TYPES.string},
        {name: 'altitude', type: ALL_FIELD_TYPES.real},
        {name: 'heading', type: ALL_FIELD_TYPES.real}
      ]
    } as any
  });
  const layer = makeTripLayer(table);
  layer.updateLayerConfig({
    columns: {...layer.config.columns, altitude: {value: 'altitude', fieldIdx: 5}}
  });
  layer.updateLayerConfig({textLabel: [{...DEFAULT_TEXT_LABEL, field: table.fields[4]}]});
  layer.updateLayerVisConfig({
    scenegraphEnabled: true,
    scenegraph: 'custom',
    scenegraphCustomModelUrl: 'https://example.com/model.glb',
    scenegraphColorEnabled: true,
    scenegraphUseTrailColor: true
  });
  return {table, layer};
}

/** Column-major rotation deck.gl applies to models on the globe (project_get_orientation_matrix) */
function getGlobeModelRotation(position: number[]) {
  const up = new Vector3(position).normalize();
  const x = new Vector3(up.y, -up.x, 0).normalize();
  return new Matrix3([...x, ...new Vector3(up).cross(x), ...up]);
}

describe('TripLayer model heading', () => {
  const start = Date.UTC(2024, 0, 1);
  const lat = 37.79;
  const lng = -122.46;
  const globeViewport = new KeplerGlobeView({resolution: 5}).makeViewport({
    width: 800,
    height: 600,
    viewState: {latitude: lat, longitude: lng, zoom: 10}
  })!;
  const project = (lngLat: number[]) => new Vector3(globeViewport.projectPosition(lngLat));

  async function makeHeadingTrip(dLat: number, dLng: number) {
    const {table, layer} = await makeFilteredModelTrip();
    await table.update({
      fields: table.fields,
      rows: [
        ['trip', lat, lng, '2024-01-01 00:00:00', 'Uber', 0, 200],
        ['trip', lat + dLat, lng + dLng, '2024-01-01 00:00:10', 'Lyft', 0, 200]
      ]
    });
    const data = layer.formatLayerData({[table.id]: table}, null);
    const animationConfig = {
      domain: layer.config.animation.domain,
      currentTime: start + 5000
    } as any;
    const render = (globe: boolean) =>
      layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 10, latitude: lat, longitude: lng, globe: {enabled: globe}},
        animationConfig
      })[1];
    // A model vector on the map: x east, y north, z up
    const toMap = (vector: number[]) =>
      new Vector3(vector)
        .transformAsVector(render(false).props.getTransformMatrix(data.data[0]))
        .normalize();
    // The same vector in the globe's 3D space
    const toGlobe = (vector: number[]) => {
      const model = render(true);
      const feature = data.data[0];
      return new Vector3(vector)
        .transformAsVector(model.props.getTransformMatrix(feature))
        .transformByMatrix3(getGlobeModelRotation(project(model.props.getPosition(feature))))
        .normalize();
    };
    return {table, layer, render, animationConfig, feature: data.data[0], toMap, toGlobe};
  }

  test.each([
    ['east', 0, 0.01],
    ['north', 0.01, 0],
    ['west', 0, -0.01],
    ['south', -0.01, 0],
    ['northeast', 0.01, 0.01],
    ['southwest', -0.01, -0.01]
  ])('leads with the nose and stays upright heading %s', async (_, dLat, dLng) => {
    const {toMap, toGlobe} = await makeHeadingTrip(dLat, dLng);

    const cosLat = Math.cos((lat * Math.PI) / 180);
    const mapHeading = new Vector3(dLng * cosLat, dLat, 0).normalize();
    expect(toMap([1, 0, 0]).dot(mapHeading)).toBeCloseTo(1, 4);
    expect(toMap([0, 0, 1]).z).toBeCloseTo(1);

    const from = project([lng, lat, 0]);
    const globeHeading = project([lng + dLng, lat + dLat, 0])
      .subtract(from)
      .normalize();
    expect(toGlobe([1, 0, 0]).dot(globeHeading)).toBeCloseTo(1, 4);
    expect(toGlobe([0, 0, 1]).dot(from.normalize())).toBeCloseTo(1, 4);
  });

  test('keeps a yaw field and manual roll, pitch and yaw the same as on the map', async () => {
    const {table, layer, toMap, toGlobe} = await makeHeadingTrip(0, 0.01);
    layer.config.yawField = table.fields[6];
    layer.config.rollField = table.fields[6];
    layer.config.pitchField = table.fields[6];
    layer.updateLayerVisConfig({adjustRoll: 20, adjustPitch: -35, adjustYaw: 50});

    const center = [lng + 0.005, lat, 0];
    const up = project(center).normalize();
    const east = project([center[0] + 0.001, lat, 0])
      .subtract(project([center[0] - 0.001, lat, 0]))
      .normalize();
    const north = new Vector3(up).cross(east);
    for (const axis of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ]) {
      const onMap = toMap(axis);
      const onGlobe = toGlobe(axis);
      expect(onGlobe.dot(east)).toBeCloseTo(onMap.x, 4);
      expect(onGlobe.dot(north)).toBeCloseTo(onMap.y, 4);
      expect(onGlobe.dot(up)).toBeCloseTo(onMap.z, 4);
    }
  });

  test('refreshes the model matrix, but not the reported orientation, when globe mode toggles', async () => {
    const {layer, render, animationConfig, feature} = await makeHeadingTrip(0, 0.01);
    const before = layer.getDeckRenderCallbackData(animationConfig);
    const triggers = [false, true, false].map(
      globe => render(globe).props.updateTriggers.getTransformMatrix
    );
    expect(triggers[1]).not.toEqual(triggers[0]);
    expect(triggers[2]).toEqual(triggers[0]);
    const [east, west] = [false, true].map(
      globe => render(globe).props.getTransformMatrix(feature)[0]
    );
    expect(west).toBeCloseTo(-east);
    expect(layer.getDeckRenderCallbackData(animationConfig)).toEqual(before);
    expect(before?.data[0].orientation.yaw).toBeCloseTo(0);
  });
});

describe('TripLayer models follow filtered vertices', () => {
  test('positions, headings, labels, hover rows and vertex colors share the retained trajectory', async () => {
    const {table, layer} = await makeFilteredModelTrip();
    table.filteredIndex = [2, 4];
    const data = layer.formatLayerData({[table.id]: table}, null);
    const feature = data.data[0];
    expect(feature.properties.index).toBe(1);
    expect(data.getPath(feature).map(c => c.slice(0, 2))).toEqual([
      [0, 10],
      [0, 20]
    ]);
    const start = Date.UTC(2024, 0, 1);
    for (const seconds of [15, 10, 20]) {
      const animationConfig = {
        domain: layer.config.animation.domain,
        currentTime: start + seconds * 1000
      };
      const [, model, label] = layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 4, latitude: 0, longitude: 0},
        animationConfig,
        visible: true,
        layerCallbacks: {},
        idx: 0
      });
      expect(model.props.getPosition(feature)).toEqual([0, seconds, 0]);
      expect(label.props.getPosition(feature)).toEqual([0, seconds, 0]);
      expect(label.props.getText(feature)).toBe('Waymo');
      expect(
        layer.getHoverData(feature, table.dataContainer, table.fields, animationConfig)
      ).toEqual(table.dataContainer.rowAsArray(4));
      // Both retained vertices head north. Removing the eastward vertex must also remove its yaw.
      const matrix = model.props.getTransformMatrix(feature);
      expect(Array.from(matrix).every(Number.isFinite)).toBe(true);
      expect(matrix[0]).toBeCloseTo(0);
      // Also retain the supported per-vertex color accessor behavior.
      const getColor = layer._getColorGetter(
        {
          getColor: () => [
            [10, 20, 30],
            [40, 50, 60]
          ]
        },
        animationConfig
      );
      if (typeof getColor !== 'function') {
        throw new Error('Expected a per-vertex color accessor');
      }
      expect(getColor(feature)).toEqual([40, 50, 60]);
    }
    for (const seconds of [0, 9, 21]) {
      const animationConfig = {
        domain: layer.config.animation.domain,
        currentTime: start + seconds * 1000
      };
      const [, model] = layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 4, latitude: 0, longitude: 0},
        animationConfig
      });
      expect(model.props.getPosition(feature)).toEqual([0, 0, -Number.MAX_VALUE]);
    }
  });

  test.each([[[4]], [[]], [[0, 1, 2, 3, 4]]])(
    'handles one, zero and all retained vertices (%j)',
    async indices => {
      const {table, layer} = await makeFilteredModelTrip();
      table.filteredIndex = indices;
      const data = layer.formatLayerData({[table.id]: table}, null);
      const animationConfig = {
        domain: layer.config.animation.domain,
        currentTime: Date.UTC(2024, 0, 1, 0, 0, 20)
      };
      const [, model] = layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 4, latitude: 0, longitude: 0},
        animationConfig
      });
      expect(data.data).toHaveLength(indices.length === 0 ? 0 : indices.length === 1 ? 1 : 2);
      if (indices.length) {
        const feature = data.data.find(f => f.properties.index === 1);
        expect(model.props.getPosition(feature)).toEqual([0, 20, 0]);
        expect(Array.from(model.props.getTransformMatrix(feature)).every(Number.isFinite)).toBe(
          true
        );
      }
    }
  );

  test.each([false, true])(
    'keeps the configured yaw for a single retained vertex (invert=%s)',
    async invertYaw => {
      const {table, layer} = await makeFilteredModelTrip();
      table.filteredIndex = [4];
      layer.config.yawField = table.fields[6];
      layer.updateLayerVisConfig({invertYaw});
      const data = layer.formatLayerData({[table.id]: table}, null);
      const [, model, label] = layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 4, latitude: 0, longitude: 0},
        animationConfig: {
          domain: layer.config.animation.domain,
          currentTime: Date.UTC(2024, 0, 1, 0, 0, 20)
        }
      });
      const feature = data.data[0];
      const matrix = model.props.getTransformMatrix(feature);
      expect((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI).toBeCloseTo(invertYaw ? 150 : 30);
      expect(model.props.getPosition(feature)).toEqual([0, 20, 0]);
      expect(label.props.getText(feature)).toBe('Waymo');
    }
  );

  test.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true]
  ])('interpolates configured yaw (filtered=%s, invert=%s)', async (filtered, invertYaw) => {
    const {table, layer} = await makeFilteredModelTrip();
    await table.update({
      fields: table.fields,
      rows: [
        ['trip', 0, 0, '2024-01-01 00:00:00', 'Uber', 0, 0],
        ['trip', 10, 0, '2024-01-01 00:00:10', 'Lyft', 0, 20],
        ['trip', 20, 0, '2024-01-01 00:00:20', 'Waymo', 0, 80]
      ]
    });
    if (filtered) table.filteredIndex = [1, 2];
    layer.config.yawField = table.fields[6];
    layer.updateLayerVisConfig({invertYaw});
    const data = layer.formatLayerData({[table.id]: table}, null);
    const feature = data.data[0];
    const cases = filtered
      ? [
          [10, 20],
          [15, 50],
          [20, 80]
        ]
      : [
          [0, 0],
          [5, 10],
          [10, 20],
          [15, 50],
          [20, 80]
        ];

    for (const [seconds, heading] of cases) {
      const options = {
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 4, latitude: 0, longitude: 0},
        animationConfig: {
          domain: layer.config.animation.domain,
          currentTime: Date.UTC(2024, 0, 1) + seconds * 1000
        }
      };
      const [, model, label] = layer.renderLayer(options);
      const matrix = model.props.getTransformMatrix(feature);
      const expectedYaw = 90 - (invertYaw ? -heading : heading);
      expect((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI).toBeCloseTo(expectedYaw);
      expect(model.props.getPosition(feature)).toEqual([0, seconds, 0]);
      expect(label.props.getPosition(feature)).toEqual([0, seconds, 0]);

      // Geometry-derived direction uses the retained path, independently of yaw-field inversion.
      layer.config.yawField = null;
      const [, geometricModel] = layer.renderLayer(options);
      expect(geometricModel.props.getTransformMatrix(feature)[0]).toBeCloseTo(0);
      layer.config.yawField = table.fields[6];
    }
  });

  test.each([
    [undefined, 80, false],
    [null, 80, false],
    [NaN, 80, false],
    [Infinity, 80, false],
    [20, null, false],
    [20, 80, true]
  ])(
    'keeps endpoint yaw when the first segment cannot interpolate (%s, %s, duplicate=%s)',
    async (firstHeading, lastHeading, duplicateTime) => {
      const {table, layer} = await makeFilteredModelTrip();
      await table.update({
        fields: table.fields,
        rows: [
          ['trip', 10, 0, '2024-01-01 00:00:10', 'Uber', 0, firstHeading],
          [
            'trip',
            20,
            0,
            duplicateTime ? '2024-01-01 00:00:10' : '2024-01-01 00:00:20',
            'Waymo',
            0,
            lastHeading
          ]
        ]
      });
      layer.config.yawField = table.fields[6];
      const data = layer.formatLayerData({[table.id]: table}, null);
      for (const invertYaw of [false, true]) {
        layer.updateLayerVisConfig({invertYaw});
        const [, model] = layer.renderLayer({
          data,
          gpuFilter: table.gpuFilter,
          mapState: {zoom: 4, latitude: 0, longitude: 0},
          animationConfig: {
            domain: layer.config.animation.domain,
            currentTime: Date.UTC(2024, 0, 1, 0, 0, duplicateTime ? 10 : 15)
          }
        });
        const matrix = model.props.getTransformMatrix(data.data[0]);
        const expectedYaw = 90 - (invertYaw ? -1 : 1) * Number(lastHeading);
        expect((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI).toBeCloseTo(expectedYaw);
      }
    }
  );

  test.each([
    {
      times: [0, 10, 20],
      frames: [
        [0, 0],
        [5, 5],
        [10, 10],
        [15, 15],
        [20, 20]
      ]
    },
    {
      times: [0, 0, 10],
      frames: [
        [0, 10],
        [5, 15],
        [10, 20]
      ]
    },
    {
      times: [0, 10, 10, 20],
      frames: [
        [0, 0],
        [5, 5],
        [10, 20],
        [15, 25],
        [20, 30]
      ]
    },
    {
      times: [0, 10, 10],
      frames: [
        [0, 0],
        [5, 5],
        [10, 20]
      ]
    },
    {
      times: [0, 10, 10],
      stationary: true,
      frames: [
        [0, 0],
        [5, 0],
        [10, 0]
      ]
    },
    {times: [10, 10, 10], frames: [[10, 20]]},
    {times: [10, 10], frames: [[10, 10]]},
    {times: [10], frames: [[10, 0]]},
    {
      times: [0, 10, 10, 20],
      filteredIndex: [0, 1, 2],
      frames: [
        [0, 0],
        [5, 5],
        [10, 20]
      ]
    }
  ])(
    'keeps positions and headings finite through repeated times ($times)',
    async ({times, frames, filteredIndex, stationary}) => {
      const {table, layer} = await makeFilteredModelTrip();
      await table.update({
        fields: table.fields,
        rows: times.map((seconds, index) => [
          'trip',
          stationary ? 0 : index * 10,
          0,
          new Date(Date.UTC(2024, 0, 1) + seconds * 1000).toISOString(),
          `point-${index}`,
          0,
          stationary ? 0 : index * 10
        ])
      });
      if (filteredIndex) table.filteredIndex = filteredIndex;
      layer.config.yawField = table.fields[6];
      const data = layer.formatLayerData({[table.id]: table}, null);
      const feature = data.data[0];
      const timestamps = data.getTimestamps(feature);
      const renderAt = seconds =>
        layer.renderLayer({
          data,
          gpuFilter: table.gpuFilter,
          mapState: {zoom: 4, latitude: 0, longitude: 0},
          animationConfig: {
            domain: layer.config.animation.domain,
            currentTime: Date.UTC(2024, 0, 1) + seconds * 1000
          }
        });

      // Seeking backward and replaying the last frame must keep the same endpoint.
      for (const [seconds, position] of [...frames, ...frames.slice().reverse()]) {
        const [, model, label] = renderAt(seconds);
        expect(model.props.getPosition(feature)).toEqual([0, position, 0]);
        expect(label.props.getPosition(feature)).toEqual([0, position, 0]);
        const matrix = model.props.getTransformMatrix(feature);
        expect(Array.from(matrix).every(Number.isFinite)).toBe(true);
        expect((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI).toBeCloseTo(90 - position);
        expect(data.getTimestamps(feature)).toBe(timestamps);
      }

      const lastIndex = (filteredIndex ?? times.map((_, index) => index)).slice(-1)[0];
      layer.config.rollField = table.fields[6];
      layer.config.pitchField = table.fields[6];
      const [, lastModel, lastLabel] = renderAt(times[lastIndex]);
      expect(Array.from(lastModel.props.getTransformMatrix(feature)).every(Number.isFinite)).toBe(
        true
      );
      expect(lastLabel.props.getText(feature)).toBe(`point-${lastIndex}`);
      for (const seconds of [times[0] - 1, times[lastIndex] + 1]) {
        const [, model, label] = renderAt(seconds);
        expect(model.props.getPosition(feature)).toEqual([0, 0, -Number.MAX_VALUE]);
        expect(label.props.getPosition(feature)).toEqual([0, 0, -Number.MAX_VALUE]);
      }
    }
  );

  test('reuses filtered timestamps across frames and refreshes them after filters or data change', async () => {
    const {table, layer} = await makeFilteredModelTrip();
    const start = Date.UTC(2024, 0, 1);
    table.filteredIndex = [2, 4];
    let data = layer.formatLayerData({[table.id]: table}, null);
    let feature = data.data[0];
    const firstTimes = data.getTimestamps(feature);
    expect(firstTimes).toEqual([start + 10000, start + 20000]);
    for (const seconds of [11, 15, 19]) {
      const [, model, label] = layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 4, latitude: 0, longitude: 0},
        animationConfig: {
          domain: layer.config.animation.domain,
          currentTime: start + seconds * 1000
        }
      });
      expect(model.props.getPosition(feature)).toEqual([0, seconds, 0]);
      expect(label.props.getText(feature)).toBe('Waymo');
      expect(Array.from(model.props.getTransformMatrix(feature)).every(Number.isFinite)).toBe(true);
      expect(data.getTimestamps(feature)).toBe(firstTimes);
    }

    table.filteredIndex = [3, 4];
    data = layer.formatLayerData({[table.id]: table}, data);
    feature = data.data[0];
    const nextTimes = data.getTimestamps(feature);
    expect(nextTimes).toEqual([start + 15000, start + 20000]);
    expect(nextTimes).not.toBe(firstTimes);

    const rows = Array.from({length: table.dataContainer.numRows()}, (_, i) => [
      ...table.dataContainer.rowAsArray(i)
    ]);
    rows[3][3] = '2024-01-01 00:00:30';
    rows[4][3] = '2024-01-01 00:00:40';
    await table.update({rows, fields: table.fields});
    table.filteredIndex = [3, 4];
    data = layer.formatLayerData({[table.id]: table}, data);
    feature = data.data[0];
    expect(data.getTimestamps(feature)).toEqual([start + 30000, start + 40000]);
    expect(data.getTimestamps(feature)).not.toBe(nextTimes);
    const [, model] = layer.renderLayer({
      data,
      gpuFilter: table.gpuFilter,
      mapState: {zoom: 4, latitude: 0, longitude: 0},
      animationConfig: {domain: layer.config.animation.domain, currentTime: start + 35000}
    });
    expect(model.props.getPosition(feature)).toEqual([5, 17.5, 0]);

    table.filteredIndex = [];
    data = layer.formatLayerData({[table.id]: table}, data);
    expect(data.data).toEqual([]);
    table.filteredIndex = [2, 4];
    data = layer.formatLayerData({[table.id]: table}, data);
    expect(data.getTimestamps(data.data[0])).toEqual([start + 10000, start + 40000]);
  });
});

describe('TripLayer text label collision', () => {
  test('renders moving labels with collision off, on, and off again', async () => {
    const table = await makeTripTable();
    const layer = makeTripLayer(table);
    const field = table.fields[4];
    let previousData = null;

    for (const collisionEnabled of [false, true, false]) {
      layer.updateLayerConfig({textLabel: [{...DEFAULT_TEXT_LABEL, field, collisionEnabled}]});
      const data = layer.formatLayerData({[table.id]: table}, previousData);
      const domain = layer.config.animation.domain;
      if (!domain) {
        throw new Error('Trip data should provide an animation domain');
      }
      const [trail, text] = layer.renderLayer({
        data,
        gpuFilter: table.gpuFilter,
        mapState: {zoom: 10, latitude: 37.77, longitude: -122.42},
        animationConfig: {domain, currentTime: domain[0] + 5000},
        visible: true,
        layerCallbacks: {},
        idx: 0
      });
      expect(text.props.getText(data.data[0])).toBe('Uber');
      expect(text.props.getPosition(data.data[0])[0]).toBeCloseTo(-122.415);
      expect(text.props.getPosition(data.data[0])[1]).toBeCloseTo(37.775);
      expect(text.props.extensions).toHaveLength(collisionEnabled ? 1 : 0);
      expect(text.props.extensions.map(extension => extension.constructor.extensionName)).toEqual(
        collisionEnabled ? ['CollisionFilterExtension'] : []
      );
      expect(trail.props.extensions.map(extension => extension.constructor.extensionName)).toEqual([
        'DataFilterExtension'
      ]);
      previousData = data;
    }
  });
});

describe('TripLayer TABLE mode grouping', () => {
  test.each([
    {
      name: 'month/day dates crossing a year',
      times: ['01/01/2024 00:00:00', '12/31/2023 23:59:50'],
      expected: [Date.UTC(2023, 11, 31, 23, 59, 50), Date.UTC(2024, 0, 1)]
    },
    {
      name: 'ISO dates with timezone offsets',
      times: ['2024-01-01T00:00:00+00:00', '2024-01-01T00:59:50+01:00'],
      expected: [Date.UTC(2023, 11, 31, 23, 59, 50), Date.UTC(2024, 0, 1)]
    },
    {
      name: 'numeric Unix milliseconds',
      times: [1704067200000, 1704067190000],
      expected: [1704067190000, 1704067200000]
    },
    {
      name: 'numeric Unix seconds',
      times: [1704067200, 1704067190],
      expected: [1704067190000, 1704067200000]
    }
  ])('orders $name chronologically while retaining row alignment', async ({times, expected}) => {
    const rows = [
      ['t1', 20, 10, times[0], 'Uber'],
      ['t1', 21, 11, times[1], 'Lyft'],
      ['t1', 22, 12, times[0], 'Waymo']
    ];
    const table = await makeTripTable(rows);
    const layer = makeTripLayer(table);
    jest.mocked(timeToUnixMilli).mockClear();
    layer.updateLayerMeta(table);
    const feature = layer.dataToFeature[0] as any;

    expect(timeToUnixMilli).toHaveBeenCalledTimes(rows.length);
    expect(layer.dataToTimeStamp[0]).toEqual([expected[0], expected[1], expected[1]]);
    expect(layer.config.animation.domain).toEqual(expected);
    expect(feature.geometry.coordinates.map(coord => coord.slice(0, 2))).toEqual([
      [11, 21],
      [10, 20],
      [12, 22]
    ]);
    expect(feature.geometry.coordinates.map(coord => coord[3])).toEqual([
      times[1],
      times[0],
      times[0]
    ]);
    expect(feature.properties.values).toEqual([rows[1], rows[0], rows[2]]);
    expect(feature.geometry.coordinates.map(coord => coord.datumIndex)).toEqual([1, 0, 2]);
  });

  test('aligns timestamps after skipping an empty trip and refreshes them with the data', async () => {
    const rows = [
      ['empty', null, 10, '01/01/2024 00:00:00', 'Uber'],
      ['t1', 20, 10, '01/01/2024 00:00:00', 'Uber'],
      ['t1', 21, 11, '12/31/2023 23:59:50', 'Lyft'],
      ['t2', 22, 12, '01/01/2024 00:00:10', 'Waymo']
    ];
    const table = await makeTripTable(rows);
    const layer = makeTripLayer(table);
    layer.updateLayerMeta(table);

    expect(layer.dataToFeature.map((feature: any) => feature.properties.values)).toEqual([
      [rows[2], rows[1]],
      [rows[3]]
    ]);
    expect(layer.dataToTimeStamp).toEqual([
      [Date.UTC(2023, 11, 31, 23, 59, 50), Date.UTC(2024, 0, 1)],
      [Date.UTC(2024, 0, 1, 0, 0, 10)]
    ]);

    const replacement = await makeTripTable([
      ['t1', 20, 10, '01/02/2024 00:00:00', 'Uber'],
      ['t1', 21, 11, '01/01/2024 23:59:50', 'Lyft']
    ]);
    layer.updateLayerMeta(replacement);
    expect(layer.dataToTimeStamp).toEqual([
      [Date.UTC(2024, 0, 1, 23, 59, 50), Date.UTC(2024, 0, 2)]
    ]);
    expect(layer.config.animation.domain).toEqual([
      Date.UTC(2024, 0, 1, 23, 59, 50),
      Date.UTC(2024, 0, 2)
    ]);
  });

  test.each([{rows: []}, {rows: [['t1', 20, 10, 'not a timestamp', 'Uber']]}])(
    'keeps animation disabled when timestamps cannot be inferred ($rows)',
    async ({rows}) => {
      const table = await makeTripTable(rows);
      const layer = makeTripLayer(table);
      layer.updateLayerMeta(table);

      expect(layer.dataToTimeStamp).toEqual([]);
      expect(layer.config.animation.domain).toBeNull();
    }
  );

  test.each(['constructor', '__proto__', 'toString'])(
    'groups the valid trip ID %s without consulting inherited object properties',
    async id => {
      const rows = [
        [id, 20, 10, '2024-01-01 00:00:10', 'Uber'],
        ['ordinary', 40, 30, '2024-01-01 00:00:00', 'Lyft'],
        [id, 21, 11, '2024-01-01 00:00:00', 'Uber']
      ];
      const table = await makeTripTable(rows);
      const layer = makeTripLayer(table);
      layer.updateLayerMeta(table);

      expect(layer.dataToFeature).toHaveLength(2);
      expect(layer.dataToFeature.map((feature: any) => feature.properties.values)).toEqual([
        [rows[2], rows[0]],
        [rows[1]]
      ]);
    }
  );

  test('preserves ID coercion and ordering, skips missing IDs and required timestamps', async () => {
    const time = '2024-01-01 00:00:00';
    const rows = [
      ['10', 20, 10, time, 'Uber'],
      [2, 20, 11, time, 'Uber'],
      ['2', 20, 12, time, 'Uber'],
      ['', 20, 13, time, 'Uber'],
      ['ordinary', 20, 14, time, 'Uber'],
      [null, 20, 15, time, 'Uber'],
      [undefined, 20, 16, time, 'Uber'],
      ['ordinary', 20, 17, null, 'Uber'],
      ['ordinary', 20, 18, undefined, 'Uber'],
      ['ordinary', 20, 19, '', 'Uber'],
      ['ordinary', 20, 20, 0, 'Uber'],
      ['ordinary', null, 21, time, 'Uber'],
      ['ordinary', 20, null, time, 'Uber']
    ];
    const table = await makeTripTable(rows);
    const layer = makeTripLayer(table);
    layer.updateLayerMeta(table);

    expect(layer.dataToFeature.map((feature: any) => feature.properties.values)).toEqual([
      [rows[1], rows[2]],
      [rows[0]],
      [rows[3]],
      [rows[10], rows[4]]
    ]);
  });
});

describe('TripLayer column mode', () => {
  const start = Date.UTC(2020, 0, 1) / 1000;
  const columns = {
    geojson: {value: 'path', fieldIdx: 0},
    id: {value: 'id', fieldIdx: 1},
    lat: {value: 'lat', fieldIdx: 2},
    lng: {value: 'lng', fieldIdx: 3},
    timestamp: {value: 'timestamp', fieldIdx: 4}
  };
  const makeTable = () =>
    new KeplerTable({info: {id: 'trips'}, color: [255, 0, 0]} as any).updateSchema({
      fields: [
        {name: 'path', type: ALL_FIELD_TYPES.geojson},
        {name: 'id', type: ALL_FIELD_TYPES.string},
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'timestamp', type: ALL_FIELD_TYPES.timestamp}
      ],
      rows: [0, 1, 2, 3].map(i => [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [i, 1, 0, start],
              [i + 1, 2, 0, start + 600]
            ]
          }
        },
        `trip-${i % 2}`,
        i,
        i + 10,
        `2024-01-01 00:0${i}:00`
      ])
    } as any);
  const makeLayer = (columnMode: string) =>
    new TripLayer({id: 'trip_mode', dataId: 'trips', columnMode, columns} as any);

  test.each([
    ['geojson', 'table'],
    ['table', 'geojson']
  ])('rebuilds paths and times after switching from %s to %s and back', (initial, other) => {
    const datasets = {trips: makeTable()};
    const layer = makeLayer(initial);
    let data = layer.formatLayerData(datasets, undefined);

    for (const columnMode of [other, initial]) {
      layer.updateLayerConfig({columnMode});
      data = layer.formatLayerData(datasets, data);
      const fresh = makeLayer(columnMode);
      const expected = fresh.formatLayerData(datasets, undefined);
      expect(data.data).toEqual(expected.data);
      expect(data.data.map(data.getTimestamps)).toEqual(expected.data.map(expected.getTimestamps));
      expect(layer.config.animation.domain).toEqual(fresh.config.animation.domain);
    }

    const geometry = layer.dataToFeature;
    expect(layer.formatLayerData(datasets, data).data).toBe(data.data);
    expect(layer.dataToFeature).toBe(geometry);
  });
});

describe('TripLayer trips without usable rows', () => {
  const makeRows = () => [
    ['t1', 37.1, -122.1, '2024-01-01 00:00:00', 'Uber'],
    ['t1', 37.2, -122.2, '2024-01-01 00:00:10', 'Uber'],
    ['t2', 37.3, -122.3, '2024-01-01 00:00:20', 'Lyft'],
    ['t2', 37.4, -122.4, '2024-01-01 00:00:30', 'Lyft'],
    ['t3', 37.5, -122.5, '2024-01-01 00:00:40', 'Waymo'],
    ['t3', 37.6, -122.6, '2024-01-01 00:00:50', 'Waymo']
  ];
  const companyColors = {Uber: [0, 168, 107], Lyft: [0, 0, 0], Waymo: [232, 33, 39]};

  function drawTrips(layer: TripLayer, table: KeplerTable) {
    const data = layer.formatLayerData({[table.id]: table}, null) as any;
    const domain = layer.config.animation.domain;
    const mapState = {zoom: 8, latitude: 37.3, longitude: -122.3};
    const layers = layer.renderLayer({
      data,
      gpuFilter: table.gpuFilter,
      mapState,
      animationConfig: {domain, currentTime: domain?.[0]},
      visible: true,
      layerCallbacks: {},
      idx: 0
    });
    const viewport = new WebMercatorViewport({width: 800, height: 600, ...mapState});
    const manager = new LayerManager(device, {viewport});
    const errors: string[] = [];
    manager.setProps({onError: error => errors.push(error.message)} as any);
    try {
      // Only the trail: JSDOM has no canvas to lay out label text on.
      manager.setLayers(layers.slice(0, 1));
    } finally {
      manager.finalize();
    }
    return {data, layers, errors};
  }

  describe.each(['t1', 't2', 't3'])('when %s has none', emptyId => {
    test.each([
      {channel: 'color', missing: 'coordinates'},
      {channel: 'color', missing: 'times'},
      {channel: 'size', missing: 'coordinates'},
      {channel: 'size', missing: 'times'}
    ])('draws the other trips with $channel by field and no $missing', async options => {
      const rows = makeRows().map(([id, lat, lng, time, company]) => {
        if (id !== emptyId) return [id, lat, lng, time, company];
        return options.missing === 'times'
          ? [id, lat, lng, null, company]
          : [id, null, null, time, company];
      });
      const table = await makeTripTable(rows);
      const layer = makeTripLayer(table);
      if (options.channel === 'size') {
        layer.updateLayerConfig({
          colorField: null,
          sizeField: table.fields[1],
          sizeDomain: [37, 38],
          sizeScale: SCALE_TYPES.linear
        });
        layer.updateLayerVisConfig({sizeRange: [0, 10]});
      }
      layer.updateLayerConfig({
        textLabel: [{...DEFAULT_TEXT_LABEL, field: table.fields[4]}]
      });
      const {data, layers, errors} = drawTrips(layer, table);

      expect(errors).toEqual([]);
      expect(layers).toHaveLength(2);
      const expected = ['t1', 't2', 't3']
        .filter(id => id !== emptyId)
        .map(id => rows.filter(row => row[0] === id));
      expect(data.data.map(trip => trip.properties.values)).toEqual(expected);
      if (options.channel === 'color') {
        expect(data.data.map(data.getColor)).toEqual(
          expected.map(([row]) => companyColors[row[4] as string])
        );
      } else {
        data.data.forEach((trip, i) =>
          expect(data.getWidth(trip)).toBeCloseTo((Number(expected[i][0][1]) - 37) * 10)
        );
      }

      // Times, tooltips and labels all resolve to the trip that is drawn.
      data.data.forEach((trip, i) => {
        const times = expected[i].map(row => Date.parse(`${row[3]}Z`));
        const animationConfig = {domain: layer.config.animation.domain, currentTime: times[0]};
        expect(data.getTimestamps(trip)).toEqual(times);
        expect(
          layer.getHoverData(trip, table.dataContainer, table.fields, animationConfig)
        ).toEqual(expected[i][1]);
        expect(data.textLabels[0].getText(trip, animationConfig)).toBe(expected[i][0][4]);
      });
    });
  });

  test('keeps filtered trips aligned with their times after an empty trip', async () => {
    const rows = [['empty', null, null, '2024-01-01 00:00:00', 'Uber'], ...makeRows()];
    const table = await makeTripTable(rows);
    const layer = makeTripLayer(table);
    table.filteredIndex = [0, 4, 5];
    const {data, errors} = drawTrips(layer, table);

    expect(errors).toEqual([]);
    expect(data.data.map(trip => trip.properties.values)).toEqual([[rows[4]], [rows[5]]]);
    expect(data.data.map(data.getTimestamps)).toEqual([
      [Date.UTC(2024, 0, 1, 0, 0, 30)],
      [Date.UTC(2024, 0, 1, 0, 0, 40)]
    ]);
  });

  test('keeps the usable rows of a trip that is missing some coordinates and times', async () => {
    const rows = makeRows();
    rows[0][1] = null as any;
    rows[3][3] = null as any;
    const table = await makeTripTable(rows);
    const {data, errors} = drawTrips(makeTripLayer(table), table);

    expect(errors).toEqual([]);
    expect(data.data.map(trip => trip.properties.values)).toEqual([
      [rows[1]],
      [rows[2]],
      [rows[4], rows[5]]
    ]);
  });

  test('draws nothing when no trip has usable rows', async () => {
    const table = await makeTripTable(makeRows().map(row => [row[0], null, null, row[3], row[4]]));
    const layer = makeTripLayer(table);
    const {data, layers, errors} = drawTrips(layer, table);

    expect(errors).toEqual([]);
    expect(data.data).toEqual([]);
    expect(layers).toEqual([]);
    expect(layer.config.animation.domain).toBeNull();
  });
});

describe('TripLayer timestamps at zero', () => {
  const numericStringCases = [
    {times: ['0', '60'], expected: [0, 60000]},
    {times: ['-60.5', '0'], expected: [-60500, 0]},
    {times: ['10000000000', '10000060000'], expected: [10000000000, 10000060000]},
    {times: ['1704067200', '1704067260'], expected: [1704067200000, 1704067260000]},
    {times: ['1704067200000', '1704067260000'], expected: [1704067200000, 1704067260000]}
  ];

  test.each([
    ...numericStringCases,
    {times: [0, 1565577261000], expected: [0, 1565577261000]},
    {times: [0, 1565577261], expected: [0, 1565577261000]},
    {times: [0, 60], expected: [0, 60000]},
    {times: [-3600, -60], expected: [-3600000, -60000]},
    {times: ['1970-01-01', '1970-01-02'], expected: [0, 86400000]},
    {times: [0], expected: [0, 0]}
  ])('retains table vertices and animates $times', async ({times, expected}) => {
    const table = await makeTripTable(
      times.map((time, index) => ['t1', 37.77 + index / 100, -122.42, time, 'Uber'])
    );
    const layer = makeTripLayer(table);
    const data = layer.formatLayerData({[table.id]: table}, null);
    expect(data.data).toHaveLength(1);
    expect(data.data[0].geometry.coordinates).toHaveLength(times.length);
    expect(layer.config.animation.domain).toEqual(expected);
    expect(data.getTimestamps(data.data[0])).toEqual(times.length === 1 ? [0] : expected);
    const layers = layer.renderLayer({
      data,
      gpuFilter: table.gpuFilter,
      mapState: {zoom: 10, latitude: 37.77, longitude: -122.42},
      animationConfig: {domain: layer.config.animation.domain, currentTime: expected[0]},
      visible: true,
      layerCallbacks: {},
      idx: 0
    });
    expect(layers.length).toBeGreaterThan(0);
  });

  test.each([
    ...numericStringCases,
    {times: [0, 1565577261000], expected: [0, 1565577261000]},
    {times: [0, 1565577261], expected: [0, 1565577261000]},
    {times: [0, 60], expected: [0, 60000]},
    {times: [-3600, -60], expected: [-3600000, -60000]},
    {times: [10000000000, 10000060000], expected: [10000000000, 10000060000]},
    {times: ['1970-01-01', '1970-01-02'], expected: [0, 86400000]}
  ])('includes GeoJSON trips beginning at $times', ({times, expected}) => {
    const result = parseTripGeoJsonTimestamp([
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: times.map((time, index) => [index, index, 0, time])
        }
      }
    ]);
    expect(result.animationDomain).toEqual(expected);
    expect(result.dataToTimeStamp).toEqual([expected]);
  });

  test.each([
    {zero: 0, later: 1565577261},
    {zero: '0', later: 1565577261},
    {zero: '0', later: '1565577261000'}
  ])('uses $later to infer units after a trip containing only $zero', async ({zero, later}) => {
    const table = await makeTripTable([
      ['zero', 0, 0, zero, 'Uber'],
      ['later', 1, 1, later, 'Uber']
    ]);
    const layer = makeTripLayer(table);
    layer.updateLayerMeta(table);
    expect(layer.config.animation.domain).toEqual([0, 1565577261000]);
    expect(parseTripGeoJsonTimestamp(layer.dataToFeature).animationDomain).toEqual([
      0, 1565577261000
    ]);
  });

  test('uses millisecond units across trips when only the later trip identifies them', async () => {
    const table = await makeTripTable([
      ['early', 0, 0, '60', 'Uber'],
      ['later', 1, 1, '1704067200000', 'Uber']
    ]);
    const layer = makeTripLayer(table);
    layer.updateLayerMeta(table);
    const expected = [[60], [1704067200000]];
    expect(layer.dataToTimeStamp).toEqual(expected);
    expect(parseTripGeoJsonTimestamp(layer.dataToFeature).dataToTimeStamp).toEqual(expected);
  });

  test.each([
    {name: 'null timestamp', missing: [1, 1, 0, null]},
    {name: 'undefined timestamp', missing: [1, 1, 0, undefined]},
    {name: 'null coordinate', missing: null},
    {name: 'undefined coordinate', missing: undefined}
  ])('ignores a $name when sampling while preserving its timestamp position', ({missing}) => {
    const feature = coordinates => ({
      type: 'Feature',
      properties: {},
      geometry: {type: 'LineString', coordinates}
    });
    const zeroTrip = feature([[0, 0, 0, 0], missing]);
    const laterTrip = feature([
      [2, 2, 0, 1565577261],
      [3, 3, 0, 1565577262]
    ]);
    const laterTimes = [1565577261000, 1565577262000];

    expect(parseTripGeoJsonTimestamp([zeroTrip, laterTrip])).toEqual({
      dataToTimeStamp: [[0, null], laterTimes],
      animationDomain: [0, laterTimes[1]]
    });
    expect(parseTripGeoJsonTimestamp([zeroTrip])).toEqual({
      dataToTimeStamp: [[0, null]],
      animationDomain: [0, 0]
    });
    expect(
      parseTripGeoJsonTimestamp([
        feature([...zeroTrip.geometry.coordinates, ...laterTrip.geometry.coordinates])
      ])
    ).toEqual({
      dataToTimeStamp: [[0, null, ...laterTimes]],
      animationDomain: [0, laterTimes[1]]
    });
  });

  test('does not infer a format from only missing times, but retains a later zero trip', () => {
    const missingTrip = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [[0, 0, 0, null], null, [1, 1, 0, undefined]]
      }
    };
    expect(parseTripGeoJsonTimestamp([missingTrip])).toEqual({
      dataToTimeStamp: [],
      animationDomain: null
    });
    const zeroTrip = {
      ...missingTrip,
      geometry: {type: 'LineString', coordinates: [[2, 2, 0, 0]]}
    };
    expect(parseTripGeoJsonTimestamp([missingTrip, zeroTrip])).toEqual({
      dataToTimeStamp: [[null, null, null], [0]],
      animationDomain: [0, 0]
    });
  });

  test('skips missing and invalid times while retaining zero minima', () => {
    expect(
      getAnimationDomainFromTimestamps([
        null,
        [],
        [NaN, Infinity],
        [null, undefined, NaN, 0, 10],
        [20, 30]
      ] as any)
    ).toEqual([0, 30]);
    expect(getAnimationDomainFromTimestamps([[0]])).toEqual([0, 0]);
  });
});

describe('early Unix GeoJSON trip detection', () => {
  async function makeGeojsonTrip(coordinates: unknown[][]) {
    const table = new KeplerTable({
      info: {id: 'early-trip', label: 'early trip'},
      color: [0, 0, 0]
    });
    await table.importData({
      data: {
        fields: [{name: 'geometry', type: ALL_FIELD_TYPES.geojson, analyzerType: 'GEOMETRY'}],
        rows: [
          [
            {
              type: 'Feature',
              properties: {},
              geometry: {type: 'LineString', coordinates}
            }
          ]
        ]
      } as any
    });
    return table;
  }

  test.each([
    {times: [0, 60], domain: [0, 60000]},
    {times: [-3600, -60], domain: [-3600000, -60000]},
    {times: [1704067200, 1704067260], domain: [1704067200000, 1704067260000]},
    {times: [1704067200000, 1704067260000], domain: [1704067200000, 1704067260000]}
  ])('creates an animated trip layer for $times', async ({times, domain}) => {
    const table = await makeGeojsonTrip(times.map((time, index) => [index, index, 0, time]));
    const field = table.fields.find(item => item.name === 'geometry');
    expect(field && isTripGeoJsonField(table.dataContainer, field)).toBe(true);

    const {props} = TripLayer.findDefaultLayerProps(table);
    expect(props).toHaveLength(1);
    const layer = new TripLayer({dataId: table.id, ...props[0]});
    layer.setInitialLayerConfig(table);
    expect(layer.type).toBe('trip');
    expect(layer.config.animation.domain).toEqual(domain);
  });

  test('does not treat a non-numeric fourth coordinate as a trip', async () => {
    const table = await makeGeojsonTrip([
      [0, 0, 0, 'hello'],
      [1, 1, 0, 'hello']
    ]);
    const field = table.fields.find(item => item.name === 'geometry');
    expect(field && isTripGeoJsonField(table.dataContainer, field)).toBe(false);
    expect(TripLayer.findDefaultLayerProps(table).props).toHaveLength(0);
  });
});

describe('TripLayer GeoJSON stroke styles', () => {
  test('preserves zero width in rendered trips and gives mapped fields precedence', async () => {
    const table = new KeplerTable({info: {id: 'trip-width'}, color: [0, 0, 0]});
    await table.importData({
      data: {
        fields: [{name: 'geometry', type: ALL_FIELD_TYPES.geojson, analyzerType: 'GEOMETRY'}],
        rows: [0, 12, null, undefined].map(lineWidth => [
          {
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: [
                [0, 0, 0, 1565578213],
                [1, 1, 0, 1565578217]
              ]
            },
            properties: {lineWidth}
          }
        ])
      } as any
    });
    const layer = new TripLayer({
      dataId: table.id,
      columns: {geojson: {value: 'geometry', fieldIdx: 0}}
    });
    layer.setInitialLayerConfig(table);
    const data = layer.formatLayerData({[table.id]: table}, null);
    const animationDomain = layer.config.animation.domain;
    if (!animationDomain) throw new Error('Expected trip animation domain');
    const [rendered] = layer.renderLayer({
      data,
      gpuFilter: table.gpuFilter,
      idx: 0,
      visible: true,
      layerCallbacks: {},
      mapState: {zoom: 4, latitude: 0, longitude: 0},
      animationConfig: {
        domain: animationDomain,
        currentTime: animationDomain[0]
      }
    });
    expect(rendered.props.data.map(rendered.props.getWidth)).toEqual([0, 12, 1, 1]);

    layer.updateLayerConfig({
      sizeField: {name: 'size', type: 'real', valueAccessor: d => d.value} as any,
      sizeDomain: [0, 10],
      sizeScale: 'linear'
    });
    layer.updateLayerVisConfig({sizeRange: [0, 10]});
    const {getWidth} = layer.getAttributeAccessors({
      dataAccessor: () => d => d,
      dataContainer: {} as any
    });
    expect([0, 5, null].map(value => getWidth({value, properties: {lineWidth: 12}}))).toEqual([
      0, 5, 0
    ]);
    expect(getWidth({value: 5, properties: {lineWidth: 0}})).toBe(5);
  });
});
