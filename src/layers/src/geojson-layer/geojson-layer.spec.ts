// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import GeoJsonLayer, {
  DEFAULT_FILL_PATTERN_RANGE,
  GeoJsonLayerConfig,
  getTextLabelPosition
} from './geojson-layer';
import {globeFillPatternModule} from '@kepler.gl/deckgl-layers';
import {ALL_FIELD_TYPES, LAYER_VIS_CONFIGS} from '@kepler.gl/constants';
import {getApplicationConfig, getPolygonFilterFunctor, valueToPosition} from '@kepler.gl/utils';
import {KeplerTable, copyTableAndUpdate} from '@kepler.gl/table';
import {GEOARROW_EXTENSIONS, GEOARROW_METADATA_KEY} from '@kepler.gl/constants';
import * as arrow from 'apache-arrow';
import {Response} from 'node-fetch';
import {
  processArrowBatches,
  processCsvData,
  processFileData,
  processGeojson,
  processRowObject
} from '@kepler.gl/processors';
import {convertGeometryToWKB, getBinaryGeometriesFromArrow} from '@loaders.gl/gis';
import {datasetSchema, layerPropsV1} from '@kepler.gl/schemas';
import {LayerExtension, WebMercatorViewport} from '@deck.gl/core';
import {FillStyleExtension, PathStyleExtension} from '@deck.gl/extensions';
import {unitsPerMeter} from '@math.gl/web-mercator';

const point = (x: number) => ({type: 'Point', coordinates: [x, x]});
const line = (x: number) => ({
  type: 'LineString',
  coordinates: [
    [x, x],
    [x + 0.25, x + 0.25]
  ]
});
const polygon = (x: number) => ({
  type: 'Polygon',
  coordinates: [
    [
      [x, x],
      [x + 0.25, x],
      [x + 0.25, x + 0.25],
      [x, x]
    ]
  ]
});

async function initializeGeoJsonLayer(
  features: Array<{geometry: Record<string, unknown>; properties: Record<string, unknown>}>,
  rowCount?: number
) {
  const dataset = new KeplerTable({
    info: {id: 'geojson-default-color'},
    color: [0, 0, 0]
  });
  const data = processGeojson({
    type: 'FeatureCollection',
    features: features.map(feature => ({type: 'Feature', ...feature}))
  } as any);
  if (!data) {
    throw new Error('Expected processed GeoJSON data');
  }
  await dataset.importData({data});

  const {props} = GeoJsonLayer.findDefaultLayerProps(dataset);
  if (!props.length) {
    throw new Error('Expected GeoJSON layer props');
  }
  const layer = new GeoJsonLayer({...props[0], dataId: dataset.id});
  if (rowCount !== undefined) {
    // Cache geometry metadata before simulating a large dataset's row count.
    layer.updateLayerMeta(dataset);
    jest.spyOn(dataset.dataContainer, 'numRows').mockReturnValue(rowCount);
  }
  layer.setInitialLayerConfig(dataset);
  return {dataset, layer};
}

async function initializeGeoJsonColumnLayer(
  features: Array<{geometry: Record<string, unknown>; properties: Record<string, unknown>}>
) {
  const dataset = new KeplerTable({
    info: {id: 'geojson-column-default-color'},
    color: [0, 0, 0]
  });
  await dataset.importData({
    data: {
      fields: [
        {name: 'geometry', type: ALL_FIELD_TYPES.geojson, analyzerType: 'GEOMETRY'},
        {name: 'score', type: ALL_FIELD_TYPES.real}
      ],
      rows: features.map((feature, index) => [{type: 'Feature', ...feature}, index + 0.25])
    } as any
  });

  const {props} = GeoJsonLayer.findDefaultLayerProps(dataset);
  if (!props.length) {
    throw new Error('Expected GeoJSON column layer props');
  }
  const layer = new GeoJsonLayer({...props[0], dataId: dataset.id});
  layer.setInitialLayerConfig(dataset);
  return {dataset, layer};
}

describe('GeoJsonLayer default layer discovery', () => {
  const createDataset = async (geometryCount: number) => {
    const dataset = new KeplerTable({
      info: {id: 'geojson-default-layers'},
      color: [0, 0, 0]
    });
    await dataset.importData({
      data: {
        fields: [
          {name: 'id', type: ALL_FIELD_TYPES.string},
          ...Array.from({length: geometryCount}, (_, index) => ({
            name: `geometry_${index}`,
            type: ALL_FIELD_TYPES.geojson,
            analyzerType: 'GEOMETRY'
          }))
        ],
        rows: [
          [
            'feature',
            ...Array.from({length: geometryCount}, (_, index) => ({
              type: 'Feature',
              geometry: polygon(index),
              properties: {}
            }))
          ]
        ]
      } as any
    });
    return dataset;
  };

  test.each([0, 1, 2, 4])(
    'creates at most two defaults for %i geometry columns in field order',
    async geometryCount => {
      const dataset = await createDataset(geometryCount);
      const {props} = GeoJsonLayer.findDefaultLayerProps(dataset);

      expect(props.map(prop => prop.columns.geojson.value)).toEqual(
        Array.from({length: Math.min(geometryCount, 2)}, (_, index) => `geometry_${index}`)
      );
    }
  );

  test('allows a layer to use a geometry column beyond the automatic defaults', async () => {
    const dataset = await createDataset(4);
    const layer = new GeoJsonLayer({
      dataId: dataset.id,
      columns: {geojson: {value: 'geometry_3', fieldIdx: 4}}
    });

    layer.setInitialLayerConfig(dataset);

    expect(layer.config.columns.geojson.value).toBe('geometry_3');
    expect(layer.config.columns.geojson.fieldIdx).toBe(4);
    expect(layer.dataToFeature).toEqual([expect.objectContaining({geometry: polygon(3)})]);
  });
});

describe('GeoJsonLayer default color field', () => {
  test('selects an integer fill field when no eligible float exists', async () => {
    const {layer} = await initializeGeoJsonLayer([
      {geometry: polygon(0), properties: {category: 'a', count: 1}},
      {geometry: polygon(1), properties: {category: 'b', count: 2}}
    ]);

    expect(layer.config.colorField?.name).toBe('count');
    expect(layer.config.colorDomain).toEqual([1, 2]);
    expect(layer.config.strokeColorField).toBeNull();
  });

  test.each([
    ['point', point],
    ['polygon', polygon]
  ])('selects an eligible real field for %s fill color', async (_name, geometry) => {
    const {layer} = await initializeGeoJsonLayer([
      {geometry: geometry(0), properties: {score: 0.25}},
      {geometry: geometry(1), properties: {score: 0.75}}
    ]);

    expect(layer.config.colorField?.name).toBe('score');
    expect(layer.config.colorDomain).toEqual([0.25, 0.75]);
    expect(layer.config.strokeColorField).toBeNull();
  });

  test.each([
    ['point', point, 'colorField', 'colorDomain'],
    ['polygon', polygon, 'colorField', 'colorDomain'],
    ['line', line, 'strokeColorField', 'strokeColorDomain']
  ] as const)(
    'skips constant real fields and selects the next preferred field for %s color',
    async (_name, geometry, field, domain) => {
      const {layer} = await initializeGeoJsonLayer([
        {
          geometry: geometry(0),
          properties: {score: 0.5, metric: 1.25, depth: 2.25, value: 0.25}
        },
        {
          geometry: geometry(1),
          properties: {score: 0.5, metric: 1.25, depth: 3.75, value: 0.75}
        }
      ]);

      expect(layer.config[field]?.name).toBe('value');
      expect(layer.config[domain]).toEqual([0.25, 0.75]);
    }
  );

  test.each([
    ['point', point],
    ['polygon', polygon],
    ['line', line]
  ] as const)(
    'keeps %s color uniform when all eligible numeric fields are constant',
    async (_name, geometry) => {
      const {layer} = await initializeGeoJsonLayer([
        {geometry: geometry(0), properties: {score: 0.5, metric: 1.25, count: 1}},
        {geometry: geometry(1), properties: {score: 0.5, metric: 1.25, count: 1}}
      ]);

      expect(layer.config.colorField).toBeNull();
      expect(layer.config.strokeColorField).toBeNull();
    }
  );

  test.each([
    ['point', point, 'colorField'],
    ['polygon', polygon, 'colorField'],
    ['line', line, 'strokeColorField']
  ] as const)(
    'falls back to an integer after constant floats for %s color',
    async (_name, geometry, field) => {
      const {layer} = await initializeGeoJsonLayer([
        {geometry: geometry(0), properties: {score: 0.5, count: 1}},
        {geometry: geometry(1), properties: {score: 0.5, count: 2}}
      ]);

      expect(layer.config[field]?.name).toBe('count');
    }
  );

  test('ignores missing values when skipping a constant real field', async () => {
    const {layer} = await initializeGeoJsonLayer([
      {geometry: polygon(0), properties: {score: 0.5, value: 0.25}},
      {geometry: polygon(1), properties: {score: null, value: 0.75}},
      {geometry: polygon(2), properties: {score: 0.5, value: 1.25}}
    ]);

    expect(layer.config.colorField?.name).toBe('value');
    expect(layer.config.colorDomain).toEqual([0.25, 0.75, 1.25]);
  });

  test('keeps a single-feature dataset uniformly colored', async () => {
    const {layer} = await initializeGeoJsonLayer([
      {geometry: polygon(0), properties: {score: 0.5}}
    ]);

    expect(layer.config.colorField).toBeNull();
    expect(layer.config.strokeColorField).toBeNull();
  });

  test.each([
    {rowCount: 20_000, varyingColumn: 9, expected: 'score_9'},
    {rowCount: 300_000, varyingColumn: 2, expected: 'score_2'},
    {rowCount: 300_000, varyingColumn: 3, expected: null},
    {rowCount: 250_000, varyingColumn: 3, expected: 'score_3'},
    {rowCount: 250_001, varyingColumn: 3, expected: null},
    {rowCount: 1_000_000, varyingColumn: 0, expected: 'score_0'},
    {rowCount: 1_000_000, varyingColumn: 1, expected: null},
    {rowCount: 1_000_001, varyingColumn: 0, expected: 'score_0'},
    {rowCount: 1_000_001, varyingColumn: 1, expected: 'score_0'}
  ])(
    'limits candidate checks for $rowCount rows with varying column $varyingColumn',
    async ({rowCount, varyingColumn, expected}) => {
      const properties = Object.fromEntries(
        Array.from({length: 10}, (_, index) => [`score_${index}`, 0.5])
      );
      const {layer} = await initializeGeoJsonLayer(
        [
          {geometry: point(0), properties: {...properties, [`score_${varyingColumn}`]: 0.25}},
          {geometry: point(1), properties: {...properties, [`score_${varyingColumn}`]: 0.75}}
        ],
        rowCount
      );

      expect(layer.config.colorField?.name ?? null).toBe(expected);
      expect(layer.config.strokeColorField).toBeNull();
    }
  );

  describe.each([
    ['point', point],
    ['polygon', polygon],
    ['line', line]
  ] as const)('%s initialization after automatic color failure', (name, geometry) => {
    test.each(['field values', 'color domain'])(
      'continues with uniform color when reading %s throws',
      async failure => {
        const {dataset, layer} = await initializeGeoJsonLayer([
          {geometry: geometry(0), properties: {score: 0.25}},
          {geometry: geometry(1), properties: {score: 0.75}}
        ]);
        layer.updateLayerConfig<GeoJsonLayerConfig>({
          colorField: null,
          strokeColorField: null,
          colorDomain: [0, 1],
          strokeColorDomain: [0, 1]
        });
        layer.updateLayerVisConfig({filled: false, stroked: false});

        if (failure === 'field values') {
          const field = dataset.fields.find(candidate => candidate.name === 'score')!;
          jest.spyOn(field, 'valueAccessor').mockImplementation(() => {
            throw new Error('Cannot read field values');
          });
        } else {
          jest.spyOn(dataset, 'getColumnLayerDomain').mockImplementation(() => {
            throw new Error('Cannot calculate color domain');
          });
        }

        expect(() => layer.setInitialLayerConfig(dataset)).not.toThrow();
        expect(layer.config.colorField).toBeNull();
        expect(layer.config.strokeColorField).toBeNull();
        expect(layer.config.colorDomain).toEqual([0, 1]);
        expect(layer.config.strokeColorDomain).toEqual([0, 1]);
        expect(layer.config.visConfig).toMatchObject({
          filled: name !== 'line',
          stroked: name !== 'point'
        });
      }
    );
  });

  test('uses stroke color for line-only data', async () => {
    const {layer} = await initializeGeoJsonLayer([
      {geometry: line(0), properties: {score: 0.25}},
      {geometry: line(1), properties: {score: 0.75}}
    ]);

    expect(layer.config.colorField).toBeNull();
    expect(layer.config.strokeColorField?.name).toBe('score');
    expect(layer.config.strokeColorDomain).toEqual([0.25, 0.75]);
    expect(layer.config.visConfig.filled).toBe(false);
    expect(layer.config.visConfig.stroked).toBe(true);
  });

  test('uses fill color for mixed polygon and line data without changing outlines', async () => {
    const {layer} = await initializeGeoJsonLayer([
      {geometry: polygon(0), properties: {score: 0.25}},
      {geometry: line(1), properties: {score: 0.75}}
    ]);

    expect(layer.config.colorField?.name).toBe('score');
    expect(layer.config.strokeColorField).toBeNull();
  });

  test('preserves embedded fill and line colors', async () => {
    const {layer: pointLayer} = await initializeGeoJsonLayer([
      {geometry: point(0), properties: {score: 0.25, fillColor: [1, 2, 3]}},
      {geometry: point(1), properties: {score: 0.75, fillColor: [4, 5, 6]}}
    ]);
    const {layer: lineLayer} = await initializeGeoJsonLayer([
      {geometry: line(0), properties: {score: 0.25, lineColor: [1, 2, 3]}},
      {geometry: line(1), properties: {score: 0.75, lineColor: [4, 5, 6]}}
    ]);

    expect(pointLayer.config.colorField).toBeNull();
    expect(lineLayer.config.strokeColorField).toBeNull();
  });

  test('preserves embedded colors stored only inside a GeoJSON column', async () => {
    const {dataset, layer} = await initializeGeoJsonColumnLayer([
      {geometry: point(0), properties: {fillColor: [1, 2, 3]}},
      {geometry: point(1), properties: {fillColor: [4, 5, 6]}}
    ]);

    expect(dataset.fields.map(field => field.name)).toEqual(['geometry', 'score']);
    expect(layer.config.colorField).toBeNull();
  });

  test('selects a real stroke field for manually initialized table mode data', async () => {
    const dataset = new KeplerTable({
      info: {id: 'geojson-table-default-color'},
      color: [0, 0, 0]
    });
    await dataset.importData({
      data: {
        fields: [
          {name: 'id', type: ALL_FIELD_TYPES.string},
          {name: 'latitude', type: ALL_FIELD_TYPES.real},
          {name: 'longitude', type: ALL_FIELD_TYPES.real},
          {name: 'timestamp', type: ALL_FIELD_TYPES.timestamp},
          {name: 'score', type: ALL_FIELD_TYPES.real},
          {name: 'lineColor', type: ALL_FIELD_TYPES.string}
        ],
        rows: [
          ['trip', 0, 0, '2024-01-01 00:00:00', 0.25, '#ff0000'],
          ['trip', 1, 1, '2024-01-01 00:00:01', 0.75, '#00ff00']
        ]
      } as any
    });

    const layer = new GeoJsonLayer({id: 'geojson-table', dataId: dataset.id});
    layer.setInitialLayerConfig(dataset);

    expect(layer.config.columnMode).toBe('table');
    expect(layer.config.strokeColorField?.name).toBe('score');
  });
});

describe('GeoJsonLayer stroke legend and animation', () => {
  test.each([
    {name: 'line only', geometries: [line(0)], activeWithoutOutlines: true},
    {name: 'point only', geometries: [point(0)], activeWithoutOutlines: false},
    {name: 'polygon only', geometries: [polygon(0)], activeWithoutOutlines: false},
    {name: 'points and lines', geometries: [point(0), line(1)], activeWithoutOutlines: true},
    {name: 'lines and polygons', geometries: [line(0), polygon(1)], activeWithoutOutlines: true},
    {
      name: 'mixed collection',
      geometries: [{type: 'GeometryCollection', geometries: [point(0), line(1), polygon(2)]}],
      activeWithoutOutlines: true
    }
  ])('$name with saved outlines on and off', async ({geometries, activeWithoutOutlines}) => {
    const {layer} = await initializeGeoJsonLayer(
      geometries.map(geometry => ({geometry, properties: {}}))
    );
    for (const stroked of [false, true]) {
      layer.updateLayerVisConfig({stroked});
      const active = stroked || activeWithoutOutlines;
      const legend = layer.getLegendVisualChannels();
      expect(legend.strokeColor.condition?.(layer.config)).toBe(active);
      expect(legend.size.condition?.(layer.config)).toBe(active);
      const properties = layer.animatableProps.map(property => property.name);
      for (const property of ['strokeColor', 'thickness', 'strokeOpacity']) {
        expect(properties.includes(property)).toBe(active);
      }
    }
  });
});

describe('GeoJsonLayer default deck parameters', () => {
  const gpuFilter = null as any;
  const layerCallbacks = {};

  const propsFor = (layer: GeoJsonLayer, mapState: Record<string, unknown>) =>
    layer.getDefaultDeckLayerProps({
      idx: 0,
      gpuFilter,
      mapState: mapState as any,
      layerCallbacks,
      visible: true
    }).parameters;

  test('flat layer in top view depth-tests but does not write depth', () => {
    const layer = new GeoJsonLayer({id: 'geojson_depth'});
    expect(propsFor(layer, {dragRotate: false})).toMatchObject({
      depthTest: true,
      depthMask: false
    });
  });

  test('extruded layer writes depth even in top view so it can occlude a flat plane', () => {
    const layer = new GeoJsonLayer({id: 'geojson_depth'});
    layer.config.visConfig.enable3d = true;
    expect(propsFor(layer, {dragRotate: false})).toMatchObject({
      depthTest: true,
      depthMask: true
    });
  });

  test('stroke width gives 0–1 the first 20% of the slider at 0.01 steps', () => {
    const thickness = LAYER_VIS_CONFIGS.thickness;
    const scale = {focusRange: [0, 1] as [number, number], focusWeight: 0.2};
    expect(thickness.step).toBe(0.01);
    expect(thickness.range).toEqual([0, 100]);
    expect(thickness.focusRange).toEqual(scale.focusRange);
    expect(thickness.focusWeight).toBe(scale.focusWeight);

    const [min, max] = thickness.range;
    expect(valueToPosition(0, min, max, scale)).toBe(0);
    expect(valueToPosition(1, min, max, scale)).toBeCloseTo(0.2);
    expect(valueToPosition(0.5, min, max, scale)).toBeCloseTo(0.1);

    const layer = new GeoJsonLayer({id: 'geojson_stroke'});
    expect(layer.visConfigSettings.thickness).toMatchObject({
      step: 0.01,
      focusRange: [0, 1],
      focusWeight: 0.2,
      defaultValue: 0.5
    });
  });

  test('defaults elevationOffset to 0 so existing maps stay on the ground', () => {
    const layer = new GeoJsonLayer({id: 'geojson_offset'});
    expect(layer.config.visConfig.elevationScale).toBe(1);
    expect(layer.config.visConfig.elevationOffset).toBe(0);
    expect(layer.config.visConfig.elevationOffsetRange).toEqual([0, 500]);
    expect(layer.config.visConfig.fixedElevation).toBe(true);
    expect(layer.config.elevationOffsetField).toBeNull();
    expect(layer.visualChannels.elevationOffset.accessor).toBe('getElevationOffset');
    expect(layer.isElevationOffsetActive()).toBe(false);
    expect(layer.isExtruded()).toBe(false);
  });

  test('treats a positive offset or mapped field as elevation offset in use', () => {
    const layer = new GeoJsonLayer({id: 'geojson_offset'});
    layer.config.visConfig.filled = true;
    layer.config.visConfig.elevationOffset = 12;
    expect(layer.isElevationOffsetActive()).toBe(true);

    layer.config.visConfig.elevationOffset = 0;
    layer.config.elevationOffsetField = {name: 'offset'} as any;
    expect(layer.isElevationOffsetActive()).toBe(true);
    expect(layer.isExtruded()).toBe(true);

    // The offset lifts only the fill, so without it the polygons stay flat.
    layer.config.visConfig.filled = false;
    expect(layer.isElevationOffsetActive()).toBe(true);
    expect(layer.isExtruded()).toBe(false);
  });

  test('rebuilds elevation when Enable height is toggled after offset', () => {
    const layer = new GeoJsonLayer({id: 'geojson_offset'});
    expect(layer.getVisualChannelUpdateTriggers().getElevation.enable3d).toBe(false);
    layer.config.visConfig.enable3d = true;
    expect(layer.getVisualChannelUpdateTriggers().getElevation.enable3d).toBe(true);
  });

  test('writes depth when elevation offset is used even if height is off', () => {
    const layer = new GeoJsonLayer({id: 'geojson_offset'});
    layer.config.visConfig.elevationOffset = 12;
    expect(propsFor(layer, {dragRotate: false})).toMatchObject({
      depthTest: true,
      depthMask: true
    });
  });

  test('reads elevationOffset from visConfig or GeoJSON properties', () => {
    const layer = new GeoJsonLayer({id: 'geojson_offset'});
    layer.config.visConfig.elevationOffset = 120;
    const accessors = layer.getAttributeAccessors({
      dataContainer: {} as any
    });

    expect(accessors.getElevationOffset({})).toBe(120);
    expect(accessors.getElevationOffset({properties: {elevationOffset: 50}})).toBe(50);
  });

  test('uses raw elevationOffset field values instead of normalizing to the min', () => {
    const layer = new GeoJsonLayer({id: 'geojson_offset'});
    expect(layer.visualChannels.elevationOffset.fixed).toBe('fixedElevation');
    expect(layer.config.visConfig.fixedElevation).toBe(true);

    layer.config.elevationOffsetField = {
      name: 'offset',
      type: 'real',
      valueAccessor: d => d.offset
    } as any;
    layer.config.elevationOffsetDomain = [10, 40];
    layer.config.visConfig.elevationOffsetRange = [0, 500];

    const accessors = layer.getAttributeAccessors({
      dataAccessor: () => d => d,
      dataContainer: {} as any
    });

    // Linear mapping of [10, 40] onto [0, 500] would put 10 on the ground.
    expect(accessors.getElevationOffset({offset: 10})).toBe(10);
    expect(accessors.getElevationOffset({offset: 20})).toBe(20);
    expect(accessors.getElevationOffset({offset: 40})).toBe(40);
  });

  test('3D view writes depth for flat layers so they participate in occlusion', () => {
    const layer = new GeoJsonLayer({id: 'geojson_depth'});
    expect(propsFor(layer, {dragRotate: true})).toMatchObject({
      depthTest: true,
      depthMask: true
    });
  });

  test('places text labels at the elevation offset, not on the extrusion top', () => {
    const feature = {properties: {index: 0}};
    expect(getTextLabelPosition([-122, 37], feature, 0)).toEqual([-122, 37]);
    expect(getTextLabelPosition([-122, 37], feature, 40)).toEqual([-122, 37, 40]);
  });
});

describe('GeoJsonLayer invert height', () => {
  const heightField = {
    name: 'height',
    type: 'real',
    valueAccessor: d => d.height
  };

  const layerWithHeight = () => {
    const layer = new GeoJsonLayer({id: 'geojson_invert_height'});
    layer.config.heightField = heightField as any;
    layer.config.heightDomain = [10, 40];
    layer.config.heightScale = 'linear';
    layer.config.visConfig.heightRange = [0, 500];
    return layer;
  };

  const elevations = (layer: GeoJsonLayer) => {
    const getElevation = layer.getAttributeAccessors({
      dataAccessor: () => d => d,
      dataContainer: {} as any
    }).getElevation;
    return [10, 25, 40, null].map(height => getElevation({height}));
  };

  test('defaults to off and sits on the height channel next to fixed height', () => {
    const layer = new GeoJsonLayer({id: 'geojson_invert_height'});

    expect(layer.config.visConfig.invertHeight).toBe(false);
    expect(layer.visConfigSettings.invertHeight).toMatchObject({
      defaultValue: false,
      property: 'invertHeight',
      group: 'height'
    });
    expect(layer.visualChannels.height.invert).toBe('invertHeight');
    expect(layer.visualChannels.height.fixed).toBe('fixedHeight');
    expect(layer.getVisualChannelUpdateTriggers().getElevation.invertHeight).toBe(false);

    layer.config.visConfig.invertHeight = true;
    expect(layer.getVisualChannelUpdateTriggers().getElevation.invertHeight).toBe(true);
  });

  test('swaps low and high polygons with fixed height off and on', () => {
    const scaled = layerWithHeight();
    expect(elevations(scaled)).toEqual([0, 250, 500, 0]);

    scaled.config.visConfig.invertHeight = true;
    expect(elevations(scaled)).toEqual([500, 250, 0, 0]);
    expect(scaled.config.visConfig.heightRange).toEqual([0, 500]);

    const fixed = layerWithHeight();
    fixed.config.visConfig.fixedHeight = true;
    expect(elevations(fixed)).toEqual([10, 25, 40, 0]);

    fixed.config.visConfig.invertHeight = true;
    expect(elevations(fixed)).toEqual([40, 25, 10, 0]);
    expect(fixed.config.heightDomain).toEqual([10, 40]);
    expect(fixed.config.visConfig.heightRange).toEqual([0, 500]);
  });
});

describe('GeoJsonLayer hover overlay cache', () => {
  const polygonFeature = {
    type: 'Feature' as const,
    properties: {index: 0},
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0]
        ]
      ]
    }
  };

  const hovered = (index: number, overrides: {picked?: boolean} = {}) => ({
    picked: true,
    index,
    layer: {props: {id: 'hover_geojson'}},
    object: {...polygonFeature, properties: {index}},
    ...overrides
  });

  test('reuses overlay data for the same feature across redraws', () => {
    const layer = new GeoJsonLayer({id: 'hover_geojson'});
    const first = layer._getHoverOverlayData(hovered(0));
    const second = layer._getHoverOverlayData(hovered(0));

    expect(first).toBeTruthy();
    expect(first).toBe(second);
    expect(first?.[0].geometry.type).toBe('MultiLineString');
  });

  test('rebuilds overlay data when the hovered feature changes', () => {
    const layer = new GeoJsonLayer({id: 'hover_geojson'});
    const first = layer._getHoverOverlayData(hovered(0));
    const other = layer._getHoverOverlayData(hovered(1));

    expect(first).not.toBe(other);
    expect(other?.[0].geometry.type).toBe('MultiLineString');
  });

  test('clears overlay data when nothing is picked', () => {
    const layer = new GeoJsonLayer({id: 'hover_geojson'});
    layer._getHoverOverlayData(hovered(0));

    expect(layer._getHoverOverlayData(hovered(0, {picked: false}))).toBeNull();
  });
});

describe('GeoJsonLayer source revisions', () => {
  const originalResponse = globalThis.Response;
  beforeAll(() => {
    globalThis.Response = Response as any;
  });
  afterAll(() => {
    globalThis.Response = originalResponse;
  });
  const point = (coordinates: number[]) => ({type: 'Point', coordinates});
  const feature = (coordinates: number[]) => ({
    type: 'Feature',
    geometry: point(coordinates),
    properties: {}
  });
  const wkbPoint = ([x, y]: number[]) => {
    const bytes = new Uint8Array(21);
    const view = new DataView(bytes.buffer);
    view.setUint8(0, 1);
    view.setUint32(1, 1, true);
    view.setFloat64(5, x, true);
    view.setFloat64(13, y, true);
    return bytes;
  };
  const layerFor = (dataset: KeplerTable) => {
    const layer = new GeoJsonLayer({
      id: 'refresh_geometry',
      dataId: dataset.id,
      columns: {geojson: {value: 'geometry', fieldIdx: 0}}
    });
    layer.setInitialLayerConfig(dataset);
    return layer;
  };
  const rowTable = (value: unknown) =>
    new KeplerTable({info: {id: 'refresh'}, color: [1, 2, 3]}).updateSchema({
      fields: [{name: 'geometry', type: 'geojson'}],
      rows: [[value]]
    });

  test.each([
    ['Feature', feature],
    ['Geometry', point],
    ['GeoJSON string', coordinates => JSON.stringify(feature(coordinates))],
    ['WKT', ([x, y]) => `POINT (${x} ${y})`],
    ['WKB hex', coordinates => Buffer.from(wkbPoint(coordinates)).toString('hex')]
  ] as const)('rebuilds same-length %s rows in place', async (_name, encode) => {
    const dataset = rowTable(encode([1, 2]));
    const container = dataset.dataContainer;
    const layer = layerFor(dataset);
    const initialData = layer.formatLayerData({refresh: dataset}, {}) as any;
    const hovered = object => ({picked: true, index: 0, object, layer: {props: {id: layer.id}}});
    const retainedHover = hovered(initialData.data[0]);
    const initialOverlay = layer._getHoverOverlayData(retainedHover);

    await dataset.update({fields: dataset.fields, rows: [[encode([30, 40])]]});
    const data = layer.formatLayerData({refresh: dataset}, initialData) as any;

    expect(dataset.dataContainer).toBe(container);
    expect(data.data[0].geometry.coordinates).toEqual([30, 40]);
    expect(layer.centroids).toEqual([[30, 40]]);
    expect(layer.meta).toMatchObject({bounds: [30, 40, 30, 40]});
    expect(data.getPosition({index: 0})).toEqual([30, 40]);
    const overlay = layer._getHoverOverlayData(retainedHover);
    expect(overlay).not.toBe(initialOverlay);
    expect(overlay?.[0].geometry).toEqual(point([30, 40]));
    expect(layer._getHoverOverlayData(hovered(data.data[0]))).toBe(overlay);
  });

  test.each([{rows: []}, {rows: [[null]]}, {rows: [['invalid geometry']]}])(
    'clears old geometry and centroids for empty or invalid rows (%j)',
    async ({rows}) => {
      const dataset = rowTable(feature([1, 2]));
      const layer = layerFor(dataset);
      const initialData = layer.formatLayerData({refresh: dataset}, {});
      await dataset.update({fields: dataset.fields, rows});
      const data = layer.formatLayerData({refresh: dataset}, initialData) as any;
      expect(data.data).toEqual([]);
      expect(layer.centroids).toEqual(rows.map(() => null));
      expect(layer.meta).not.toMatchObject({bounds: [1, 2, 1, 2]});
    }
  );

  test('reuses geometry for styling, filters and metadata-only table copies', () => {
    const dataset = rowTable(feature([1, 2]));
    const layer = layerFor(dataset);
    const geometry = layer.dataToFeature;
    const centroids = layer.centroids;
    layer.updateLayerVisConfig({opacity: 0.3});
    const filtered = copyTableAndUpdate(dataset, {filteredIndex: []});
    layer.updateLayerMeta(filtered);
    expect(layer.calculateDataAttribute(filtered)).toEqual([]);
    layer.updateLayerMeta(copyTableAndUpdate(dataset, {metadata: {refreshProgress: 50}}));
    expect(layer.dataToFeature).toBe(geometry);
    expect(layer.centroids).toBe(centroids);
  });

  describe('column mode', () => {
    const modeTable = () =>
      new KeplerTable({info: {id: 'refresh'}, color: [1, 2, 3]}).updateSchema({
        fields: [
          {name: 'geometry', type: 'geojson'},
          {name: 'id', type: 'string'},
          {name: 'lat', type: 'real'},
          {name: 'lng', type: 'real'}
        ],
        rows: [0, 1, 2, 3].map(i => [
          {type: 'Feature', geometry: polygon(i), properties: {}},
          `line-${i % 2}`,
          i,
          i + 10
        ])
      });
    const modeLayer = (dataset: KeplerTable, columnMode: string) =>
      new GeoJsonLayer({
        id: 'column_mode',
        dataId: dataset.id,
        columnMode,
        columns: {
          geojson: {value: 'geometry', fieldIdx: 0},
          id: {value: 'id', fieldIdx: 1},
          lat: {value: 'lat', fieldIdx: 2},
          lng: {value: 'lng', fieldIdx: 3},
          sortBy: {value: null, fieldIdx: -1, optional: true}
        }
      });

    test.each([
      ['geojson', 'table'],
      ['table', 'geojson']
    ])('rebuilds shapes after switching from %s to %s and back', (initial, other) => {
      const dataset = modeTable();
      const datasets = {refresh: dataset};
      const layer = modeLayer(dataset, initial);
      let data = layer.formatLayerData(datasets, undefined) as any;

      for (const columnMode of [other, initial]) {
        layer.updateLayerConfig({columnMode});
        data = layer.formatLayerData(datasets, data);
        const fresh = modeLayer(dataset, columnMode);
        const expected = fresh.formatLayerData(datasets, undefined) as any;
        expect(data.data).toEqual(expected.data);
        expect(layer.centroids).toEqual(fresh.centroids);
        expect(layer.meta).toEqual(fresh.meta);
      }

      const geometry = layer.dataToFeature;
      expect((layer.formatLayerData(datasets, data) as any).data).toBe(data.data);
      expect(layer.dataToFeature).toBe(geometry);
    });
  });

  test('rebuilds when a new container has the same revision', () => {
    const original = rowTable(feature([1, 2]));
    const layer = layerFor(original);
    const replacement = rowTable(feature([30, 40]));
    expect(replacement.dataRevision).toBe(original.dataRevision);
    layer.updateLayerMeta(replacement);
    expect(layer.centroids).toEqual([[30, 40]]);
    expect(layer.meta).toMatchObject({bounds: [30, 40, 30, 40]});
  });

  test('keeps filtered table-column line segments out of the hover overlay', () => {
    const dataset = new KeplerTable({info: {id: 'refresh'}, color: [1, 2, 3]}).updateSchema({
      fields: [
        {name: 'id', type: 'integer'},
        {name: 'lat', type: 'real'},
        {name: 'lng', type: 'real'}
      ],
      rows: [
        [1, 1, 2],
        [1, 3, 4],
        [1, 5, 6]
      ]
    });
    const layer = new GeoJsonLayer({
      id: 'table-hover',
      dataId: dataset.id,
      columnMode: 'table',
      columns: {
        geojson: {value: null, fieldIdx: -1},
        id: {value: 'id', fieldIdx: 0},
        lat: {value: 'lat', fieldIdx: 1},
        lng: {value: 'lng', fieldIdx: 2},
        sortBy: {value: null, fieldIdx: -1, optional: true}
      }
    });
    dataset.filteredIndex = [0, 2];
    const data = layer.formatLayerData({refresh: dataset}, {}) as any;
    const rendered = data.data[0];
    expect(rendered.geometry.coordinates.map(coordinate => coordinate.slice(0, 2))).toEqual([
      [2, 1],
      [6, 5]
    ]);
    const overlay = layer._getHoverOverlayData({
      picked: true,
      index: 0,
      object: rendered,
      layer: {props: {id: layer.id}}
    });
    expect(overlay?.[0].geometry).toEqual(rendered.geometry);
  });

  // Exact-sized buffers match decoded Arrow data. Builder padding otherwise
  // introduces extra zero coordinates in the loaders.gl native point parser.
  const pointVector = (coordinates: number[][]) =>
    arrow.makeVector(
      arrow.makeData({
        type: new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64(), false)),
        length: coordinates.length,
        child: arrow.makeData({
          type: new arrow.Float64(),
          data: Float64Array.from(coordinates.flat())
        })
      })
    );
  const arrowTable = (column: arrow.Vector, encoding: string) =>
    new KeplerTable({info: {id: 'refresh', format: 'arrow'}, color: [1, 2, 3]}).updateSchema({
      fields: [
        {
          name: 'geometry',
          type: 'geoarrow',
          metadata: new Map([[GEOARROW_METADATA_KEY, encoding]])
        }
      ],
      cols: [column],
      rows: []
    });

  test.each([
    [GEOARROW_EXTENSIONS.POINT, pointVector],
    [
      GEOARROW_EXTENSIONS.WKB,
      (coordinates: number[][]) =>
        arrow.vectorFromArray(coordinates.map(wkbPoint), new arrow.Binary())
    ]
  ] as const)(
    'rebuilds same-length %s columns and reuses unchanged data',
    async (encoding, vector) => {
      const dataset = arrowTable(vector([[1, 2]]), encoding);
      const layer = layerFor(dataset);
      const initialData = layer.formatLayerData({refresh: dataset}, {});
      await dataset.update({fields: dataset.fields, cols: [vector([[30, 40]])], rows: []});
      const data = layer.formatLayerData({refresh: dataset}, initialData) as any;
      expect(Array.from(data.data[0].points.positions.value).slice(0, 2)).toEqual([30, 40]);
      const [rendered] = layer.renderLayer({
        data,
        gpuFilter: dataset.gpuFilter,
        interactionConfig: {tooltip: {enabled: false}},
        mapState: {zoom: 4},
        visible: true
      });
      expect(rendered.props.pointRadiusUnits).toBe('common');

      expect(layer.centroids).toEqual([[30, 40]]);
      expect(layer.meta).toMatchObject({bounds: [30, 40, 30, 40]});
      layer.updateLayerMeta(dataset);
      expect(layer.dataToFeature).toBe(data.data);
    }
  );

  test('hides the far walls of 3D polygons, unless their walls can face the other way', () => {
    const wkb = convertGeometryToWKB({type: 'Polygon', coordinates: polygon(0).coordinates});
    const column = arrow.vectorFromArray([new Uint8Array(wkb)], new arrow.Binary());
    const cullMode = (dataset: KeplerTable, enable3d: boolean) => {
      const layer = layerFor(dataset);
      layer.updateLayerVisConfig({enable3d});
      const [rendered] = layer.renderLayer({
        data: layer.formatLayerData({[dataset.id]: dataset}, {}),
        gpuFilter: dataset.gpuFilter,
        interactionConfig: {tooltip: {enabled: false}},
        mapState: {zoom: 4},
        visible: true
      });
      return (rendered.props as any)._subLayerProps['polygons-fill'].parameters?.cullMode;
    };
    expect(cullMode(rowTable(polygon(0)), true)).toBe('back');
    expect(cullMode(rowTable(polygon(0)), false)).toBeUndefined();
    const raised = (elevation: number) =>
      rowTable({type: 'Feature', geometry: polygon(0), properties: {elevation}});
    expect(cullMode(raised(5), true)).toBe('back');
    expect(cullMode(raised(-5), true)).toBeUndefined();
    expect(cullMode(arrowTable(column, GEOARROW_EXTENSIONS.WKB), true)).toBeUndefined();
  });

  test.each([true, false])('defaults Arrow polygon strokes in progressive mode %s', enabled => {
    const config = getApplicationConfig();
    const setting = jest.replaceProperty(config, 'useArrowProgressiveLoading', enabled);
    try {
      const wkb = convertGeometryToWKB({type: 'Polygon', coordinates: polygon(0).coordinates});
      const column = arrow.vectorFromArray([new Uint8Array(wkb)], new arrow.Binary());
      const dataset = arrowTable(column, GEOARROW_EXTENSIONS.WKB);
      expect(layerFor(dataset).config.visConfig.stroked).toBe(!enabled);
      expect(layerFor(rowTable(polygon(0))).config.visConfig.stroked).toBe(true);
    } finally {
      setting.restore();
    }
  });

  test('retains parsed Arrow chunks only for real appends, and rebuilds after compaction', async () => {
    const first = pointVector([[1, 2]]);
    const second = pointVector([[3, 4]]);
    const dataset = arrowTable(first, GEOARROW_EXTENSIONS.POINT);
    const layer = layerFor(dataset);
    const parsedFirst = layer.dataToFeature[0];
    await dataset.update({fields: dataset.fields, cols: [first.concat(second)], rows: []});
    layer.updateLayerMeta(dataset);
    expect(layer.dataToFeature).toHaveLength(2);
    expect(layer.dataToFeature[0]).toBe(parsedFirst);
    expect(layer.centroids).toEqual([
      [1, 2],
      [3, 4]
    ]);
    expect(layer.meta.bounds).toEqual([1, 2, 3, 4]);
    layer.updateLayerMeta(dataset);
    expect(layer.meta.bounds).toEqual([1, 2, 3, 4]);

    // A larger replacement is not an append just because it adds one chunk.
    const replacement = pointVector([[30, 40]])
      .concat(pointVector([[50, 60]]))
      .concat(pointVector([[70, 80]]));
    await dataset.update({fields: dataset.fields, cols: [replacement], rows: []});
    layer.updateLayerMeta(dataset);
    expect(layer.centroids).toEqual([
      [30, 40],
      [50, 60],
      [70, 80]
    ]);
    expect(layer.meta.bounds).toEqual([30, 40, 70, 80]);

    await dataset.update({
      fields: dataset.fields,
      cols: [
        pointVector([
          [30, 40],
          [50, 60],
          [70, 80]
        ])
      ],
      rows: []
    });
    layer.updateLayerMeta(dataset);
    expect(layer.dataToFeature).toHaveLength(1);
    expect(layer.centroids).toEqual([
      [30, 40],
      [50, 60],
      [70, 80]
    ]);
    expect(layer.meta).toMatchObject({bounds: [30, 40, 70, 80]});
  });

  test('retains zoom bounds when an empty Arrow chunk is appended', async () => {
    const first = pointVector([
      [1, 2],
      [3, 4]
    ]);
    const dataset = arrowTable(first, GEOARROW_EXTENSIONS.POINT);
    const layer = layerFor(dataset);
    await dataset.update({fields: dataset.fields, cols: [first.concat(pointVector([]))], rows: []});
    layer.updateLayerMeta(dataset);
    expect(layer.meta.bounds).toEqual([1, 2, 3, 4]);
  });
});

describe('GeoJsonLayer inferred geometry fields', () => {
  const originalResponse = globalThis.Response;
  beforeAll(() => {
    globalThis.Response = Response as any;
  });
  afterAll(() => {
    globalThis.Response = originalResponse;
  });
  const point = {type: 'Point' as const, coordinates: [10, 10]};
  const line = {
    type: 'LineString' as const,
    coordinates: [
      [10, 10],
      [10.25, 10.25]
    ]
  };
  const polygon = {
    type: 'Polygon' as const,
    coordinates: [
      [
        [10, 10],
        [10.25, 10],
        [10.25, 10.25],
        [10, 10]
      ]
    ]
  };
  const collection = {type: 'GeometryCollection' as const, geometries: [point, line]};
  const cases = [
    {name: 'GeoJSON Point string', value: JSON.stringify(point)},
    {name: 'GeometryCollection object', value: collection},
    {
      name: 'GeometryCollection WKT',
      value: 'GEOMETRYCOLLECTION (POINT (10 10), LINESTRING (10 10, 10.25 10.25))'
    },
    ...[
      point,
      line,
      polygon,
      {type: 'MultiPoint' as const, coordinates: [point.coordinates]},
      {type: 'MultiLineString' as const, coordinates: [line.coordinates]},
      {type: 'MultiPolygon' as const, coordinates: [polygon.coordinates]}
    ].map(geometry => ({
      name: `${geometry.type} numeric WKB`,
      value: Buffer.from(convertGeometryToWKB(geometry)).toString('hex')
    }))
  ];

  test.each(cases)(
    'imports $name from a custom column and keeps styling/filter cache reuse',
    async ({value}) => {
      const data = processRowObject([
        {shape: value, score: 0.25},
        {shape: value, score: 0.75}
      ])!;
      const dataset = new KeplerTable({info: {id: 'inferred'}, color: [0, 0, 0]});
      await dataset.importData({data});
      const {props} = GeoJsonLayer.findDefaultLayerProps(dataset);
      expect(props).toHaveLength(1);
      const layer = new GeoJsonLayer({...props[0], id: 'inferred-layer', dataId: dataset.id});
      layer.setInitialLayerConfig(dataset);
      const initial = layer.formatLayerData({inferred: dataset}, {}) as any;
      expect(initial.data.map(feature => feature.properties.index)).toEqual([0, 1]);
      expect(layer.centroids).toHaveLength(2);
      expect(layer.centroids.flat().every(Number.isFinite)).toBe(true);
      expect(
        layer._getHoverOverlayData({
          picked: true,
          index: 1,
          object: initial.data[1],
          layer: {props: {id: layer.id}}
        })
      ).not.toBeNull();
      const geometry = layer.dataToFeature;
      layer.updateLayerVisConfig({opacity: 0.37});
      const filtered = copyTableAndUpdate(dataset, {filteredIndex: [1]});
      const updated = layer.formatLayerData({inferred: filtered}, initial) as any;
      expect(updated.data.map(feature => feature.properties.index)).toEqual([1]);
      expect(layer.dataToFeature).toBe(geometry);
      expect(layer.config.visConfig.opacity).toBe(0.37);
    }
  );

  test.each([
    '{"type":"Point","coordinates":["x","y"]}',
    '{"type":"Point","coordinates":[null,null]}',
    '{"type":"Polygon","coordinates":[1,2]}',
    'GEOMETRYCOLLECTION (',
    'GEOMETRYCOLLECTION (ordinary text)'
  ])('does not create a geometry layer for malformed custom-column values (%s)', async value => {
    const data = processRowObject([{shape: value}])!;
    const dataset = new KeplerTable({info: {id: 'invalid-geometry'}, color: [0, 0, 0]});
    await dataset.importData({data});
    expect(GeoJsonLayer.findDefaultLayerProps(dataset).props).toHaveLength(0);
  });

  test.each([
    ['GeoJSON dataset', 'GeoJSON'],
    ['CSV', 'GeoJSON'],
    ['CSV', 'WKT'],
    ['CSV', 'WKB hex'],
    ['Arrow', 'GeoJSON'],
    ['Arrow', 'WKT'],
    ['Arrow', 'WKB hex'],
    ['Arrow', 'WKB bytes'],
    ['Parquet', 'GeoJSON'],
    ['Parquet', 'WKT'],
    ['Parquet', 'WKB hex'],
    ['Parquet', 'WKB bytes']
  ])('preserves initial %s imports with %s geometry', async (format, encoding) => {
    const geometries = [10, 40].map(value => ({
      type: 'Point' as const,
      coordinates: [value, value]
    }));
    const values = geometries.map(geometry =>
      encoding === 'GeoJSON'
        ? JSON.stringify(geometry)
        : encoding === 'WKT'
        ? `POINT (${geometry.coordinates.join(' ')})`
        : encoding === 'WKB hex'
        ? Buffer.from(convertGeometryToWKB(geometry)).toString('hex')
        : new Uint8Array(convertGeometryToWKB(geometry))
    );
    let data;
    if (format === 'GeoJSON dataset') {
      data = processGeojson({
        type: 'FeatureCollection',
        features: geometries.map((geometry, index) => ({
          type: 'Feature',
          geometry,
          properties: {label: `row-${index}`}
        }))
      });
    } else if (format === 'CSV') {
      data = processCsvData(
        `shape,label\n${values
          .map(
            (value, index) => `${JSON.stringify(String(value)).replace(/\\"/g, '""')},row-${index}`
          )
          .join('\n')}`
      );
    } else {
      let table = new arrow.Table({
        _geojson: arrow.vectorFromArray(
          values as any[],
          encoding === 'WKB bytes' ? new arrow.Binary() : new arrow.Utf8()
        ),
        label: arrow.vectorFromArray(['row-0', 'row-1'], new arrow.Utf8())
      });
      if (encoding === 'WKB bytes') {
        table.schema.fields[0].metadata.set(GEOARROW_METADATA_KEY, GEOARROW_EXTENSIONS.WKB);
      }
      if (format === 'Parquet') {
        if (encoding === 'WKB bytes') {
          table.schema.metadata.set(
            'geo',
            JSON.stringify({
              version: '1.1.0',
              primary_column: '_geojson',
              columns: {_geojson: {encoding: 'WKB'}}
            })
          );
        }
        const specifier = 'parquet-wasm/node';
        const imported = await import(specifier);
        const wasm = imported.readParquet ? imported : imported.default;
        const properties = new wasm.WriterPropertiesBuilder()
          .setKeyValueMetadata(table.schema.metadata)
          .build();
        const parquet = wasm.writeParquet(
          wasm.Table.fromIPCStream(arrow.tableToIPC(table, 'stream')),
          properties
        );
        table = arrow.tableFromIPC(wasm.readParquet(parquet).intoIPCStream());
      } else {
        table = arrow.tableFromIPC(arrow.tableToIPC(table, 'stream'));
      }
      const [file] = await processFileData({
        content: {
          fileName: `points.${format === 'Parquet' ? 'parquet' : 'arrow'}`,
          data: table.batches
        },
        fileCache: []
      } as any);
      data = file.data as any;
    }
    const dataset = new KeplerTable({info: {id: 'import-compatibility'}, color: [0, 0, 0]});
    await dataset.importData({data});
    const {props} = GeoJsonLayer.findDefaultLayerProps(dataset);
    expect(props).toHaveLength(1);
    const layer = new GeoJsonLayer({...props[0], id: 'import-compatibility', dataId: dataset.id});
    layer.setInitialLayerConfig(dataset);
    const formatted = layer.formatLayerData({[dataset.id]: dataset}, {}) as any;
    expect(layer.centroids).toEqual([
      [10, 10],
      [40, 40]
    ]);
    expect(layer.meta).toMatchObject({bounds: [10, 10, 40, 40]});
    expect(
      layer._getHoverOverlayData({
        picked: true,
        index: 1,
        object: layer.geoArrowMode ? undefined : formatted.data[1],
        layer: {props: {id: layer.id}}
      })?.[0].geometry
    ).toEqual(geometries[1]);
  });
});

describe('GeoJsonLayer centroid row alignment', () => {
  const selection = (rectangle: boolean) => ({
    type: 'Feature',
    properties: rectangle ? {shape: 'Rectangle', bbox: [9, 9, 13, 13]} : {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [9, 9],
          [13, 9],
          [13, 13],
          [9, 13],
          [9, 9]
        ]
      ]
    }
  });

  test('keeps missing and invalid geometry slots without moving later labels or selections', () => {
    const geometries = [
      null,
      point(10),
      'invalid geometry',
      {type: 'LineString', coordinates: []},
      {type: 'Point', coordinates: [Infinity, Infinity]},
      {type: 'Point', coordinates: null},
      polygon(12),
      point(30),
      point(0)
    ];
    const dataset = new KeplerTable({info: {id: 'centroids'}, color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'geometry', type: 'geojson'},
        {name: 'label', type: 'string'}
      ],
      rows: geometries.map((geometry, index) => [geometry, `row ${index}`])
    });
    const layer = new GeoJsonLayer({
      dataId: dataset.id,
      columns: {geojson: {value: 'geometry', fieldIdx: 0}}
    });
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as any;
    expect(layer.centroids).toEqual([
      null,
      [10, 10],
      null,
      null,
      null,
      null,
      [12.125, 12.125],
      [30, 30],
      [0, 0]
    ]);
    expect(data.textLabelData.map(row => row.index)).toEqual([1, 6, 7, 8]);
    // A new array would lay out every label again, for example on each step of filter playback.
    const updated = layer.formatLayerData({[dataset.id]: dataset}, data) as any;
    expect(updated.textLabelData).toBe(data.textLabelData);
    const filtered = copyTableAndUpdate(dataset, {filteredIndex: [0, 6, 7]});
    const filteredData = layer.formatLayerData({[dataset.id]: filtered}, updated) as any;
    expect(filteredData.textLabelData.map(row => row.index)).toEqual([6, 7]);
    expect(data.textLabelData.map(data.getPosition)).toEqual([
      [10, 10],
      [12.125, 12.125],
      [30, 30],
      [0, 0]
    ]);
    for (const rectangle of [false, true]) {
      const matches = getPolygonFilterFunctor(
        layer,
        {value: selection(rectangle)},
        dataset.dataContainer
      );
      expect(geometries.map((_, index) => index).filter(index => matches({index}))).toEqual([1, 6]);
    }
  });

  test.each([
    undefined,
    {type: 'Feature', geometry: null, properties: {}},
    {type: 'Point'},
    {type: 'Point', coordinates: []},
    {type: 'Point', coordinates: [NaN, 10]},
    {type: 'Point', coordinates: [10, -Infinity]},
    {type: 'GeometryCollection', geometries: []}
  ])('leaves a null slot for absent or unusable geometry (%j)', geometry => {
    const dataset = new KeplerTable({info: {id: 'invalid-center'}, color: [0, 0, 0]}).updateSchema({
      fields: [{name: 'geometry', type: 'geojson'}],
      rows: [[point(10)], [geometry], [point(12)]]
    });
    const layer = new GeoJsonLayer({
      dataId: dataset.id,
      columns: {geojson: {value: 'geometry', fieldIdx: 0}}
    });
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as any;
    expect(layer.centroids).toEqual([[10, 10], null, [12, 12]]);
    expect(data.textLabelData.map(data.getPosition)).toEqual([
      [10, 10],
      [12, 12]
    ]);
    for (const rectangle of [false, true]) {
      const matches = getPolygonFilterFunctor(
        layer,
        {value: selection(rectangle)},
        dataset.dataContainer
      );
      expect([0, 1, 2].filter(index => matches({index}))).toEqual([0, 2]);
    }
  });

  test('selects every valid member of a table group using its center regardless of row or group order', () => {
    const rows = [
      [20, 8, 8, 2],
      [3, 30, 30, 2],
      [20, 14, 14, 1],
      [3, 32, 32, 1],
      [null, 11, 11, 0],
      [20, null, 11, 3],
      [99, null, null, 0],
      [20, NaN, 11, 3],
      [20, 11, Infinity, 3]
    ];
    const dataset = new KeplerTable({info: {id: 'groups'}, color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'id', type: 'integer'},
        {name: 'lat', type: 'real'},
        {name: 'lng', type: 'real'},
        {name: 'sort', type: 'integer'}
      ],
      rows
    });
    const layer = new GeoJsonLayer({
      dataId: dataset.id,
      columnMode: 'table',
      columns: {
        geojson: {value: null, fieldIdx: -1},
        id: {value: 'id', fieldIdx: 0},
        lat: {value: 'lat', fieldIdx: 1},
        lng: {value: 'lng', fieldIdx: 2},
        sortBy: {value: 'sort', fieldIdx: 3, optional: true}
      }
    });
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as any;
    expect(layer.centroids).toEqual([
      [11, 11],
      [31, 31],
      [11, 11],
      [31, 31],
      null,
      null,
      null,
      null,
      null
    ]);
    expect(data.textLabelData).toEqual([]);
    for (const rectangle of [false, true]) {
      const matches = getPolygonFilterFunctor(
        layer,
        {value: selection(rectangle)},
        dataset.dataContainer
      );
      dataset.filteredIndex = rows.map((_, index) => index).filter(index => matches({index}));
      expect(dataset.filteredIndex).toEqual([0, 2]);
      const filtered = layer.calculateDataAttribute(dataset) as any[];
      expect(filtered).toHaveLength(1);
      expect(filtered[0].geometry.coordinates.map(c => c.slice(0, 2))).toEqual([
        [14, 14],
        [8, 8]
      ]);
    }
  });
});

describe('GeoJsonLayer native GeoArrow centroid row alignment', () => {
  const lineVector = (coordinates: number[][], offsets: number[]) =>
    arrow.makeVector(
      arrow.makeData({
        type: new arrow.List(
          new arrow.Field(
            'vertices',
            new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64(), false)),
            false
          )
        ),
        length: offsets.length - 1,
        valueOffsets: Int32Array.from(offsets),
        child: arrow.makeData({
          type: new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64(), false)),
          length: coordinates.length,
          child: arrow.makeData({
            type: new arrow.Float64(),
            data: Float64Array.from(coordinates.flat())
          })
        })
      })
    );

  test('keeps native GeoArrow line batches binary with custom dash lengths', async () => {
    const first = lineVector(
      [
        [0, 0],
        [1, 1]
      ],
      [0, 2]
    );
    const second = lineVector(
      [
        [2, 2],
        [3, 3]
      ],
      [0, 2]
    );
    const vector = first.concat(second);
    const dataset = new KeplerTable({
      info: {id: 'native-dashed-lines'},
      color: [0, 0, 0]
    }).updateSchema({
      fields: [
        {
          name: 'geometry',
          type: 'geoarrow',
          metadata: new Map([[GEOARROW_METADATA_KEY, GEOARROW_EXTENSIONS.LINESTRING]])
        }
      ],
      cols: [vector],
      rows: []
    });
    await dataset.update({fields: dataset.fields, cols: [vector], rows: []});
    const layer = new GeoJsonLayer({
      dataId: dataset.id,
      columns: {geojson: {value: 'geometry', fieldIdx: 0}}
    });
    layer.setInitialLayerConfig(dataset);
    layer.updateLayerVisConfig({dashedLines: true, dashLength: 6, gapLength: 1.5});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as {data: unknown[]};
    const rendered = layer.renderLayer({
      data,
      gpuFilter: dataset.gpuFilter,
      idx: 0,
      visible: true,
      layerCallbacks: {},
      interactionConfig: {tooltip: {enabled: false}},
      mapState: {zoom: 8, width: 800, height: 600}
    });

    expect(rendered).toHaveLength(2);
    rendered.forEach((deckLayer, chunkIndex) => {
      const geojson = deckLayer as any;
      expect(geojson.props.data).toBe(data.data[chunkIndex]);
      geojson.state = {binary: true};
      const props = geojson.getSubLayerProps({id: 'linestrings'});
      expect(props.extensions.some(extension => extension instanceof PathStyleExtension)).toBe(
        true
      );
      expect(props.getDashArray).toEqual([6, 1.5]);
    });
  });

  test.each(
    [GEOARROW_EXTENSIONS.LINESTRING, GEOARROW_EXTENSIONS.POLYGON].flatMap(encoding =>
      [false, true].map(cached => ({encoding, cached}))
    )
  )(
    'preserves empty $encoding rows across chunks with worker cache=$cached',
    async ({encoding, cached}) => {
      const vectorFor = (start?: number): arrow.Vector => {
        const coordinates =
          start === undefined
            ? []
            : encoding === GEOARROW_EXTENSIONS.LINESTRING
            ? [
                [start, start],
                [start + 2, start + 2]
              ]
            : [
                [start, start],
                [start + 2, start],
                [start + 2, start + 2],
                [start, start + 2],
                [start, start]
              ];
        if (encoding === GEOARROW_EXTENSIONS.LINESTRING) {
          return lineVector(coordinates, start === undefined ? [0, 0, 0] : [0, 0, 2, 2]);
        }
        const rings = lineVector(coordinates, start === undefined ? [0] : [0, 5]);
        return arrow.makeVector(
          arrow.makeData({
            type: new arrow.List(new arrow.Field('rings', rings.type, false)),
            length: start === undefined ? 2 : 3,
            valueOffsets: Int32Array.from(start === undefined ? [0, 0, 0] : [0, 0, 1, 1]),
            child: rings.data[0]
          })
        );
      };
      const first = vectorFor(10);
      const empty = vectorFor();
      const last = vectorFor(30);
      const vector = first.concat(empty).concat(last);
      const cache = cached
        ? Object.fromEntries(
            [first, empty, last].map((column, index) => [
              index,
              getBinaryGeometriesFromArrow(column as any, encoding, {
                chunkOffset: [0, 3, 5][index],
                calculateMeanCenters: true,
                triangulate: true
              })
            ])
          )
        : undefined;
      const dataset = new KeplerTable({
        info: {id: 'native-centroids'},
        color: [0, 0, 0]
      }).updateSchema({
        fields: [
          {
            name: 'geometry',
            type: 'geoarrow',
            metadata: new Map([[GEOARROW_METADATA_KEY, encoding]])
          }
        ],
        cols: [vector],
        rows: [],
        ...(cache ? {geoArrowBinaryData: {0: cache}} : {})
      });
      // Keep the same multi-batch layout used by progressive Arrow loading.
      await dataset.update({
        fields: dataset.fields,
        cols: [vector],
        rows: [],
        ...(cache ? {geoArrowBinaryData: {0: cache}} : {})
      });
      const layer = new GeoJsonLayer({
        dataId: dataset.id,
        columns: {geojson: {value: 'geometry', fieldIdx: 0}}
      });
      layer.updateLayerMeta(dataset);
      expect(layer.centroids).toEqual([null, [11, 11], null, null, null, null, [31, 31], null]);
      const selection = {
        type: 'Feature',
        properties: {shape: 'Rectangle', bbox: [29, 29, 33, 33]},
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [29, 29],
              [33, 29],
              [33, 33],
              [29, 33],
              [29, 29]
            ]
          ]
        }
      };
      const matches = getPolygonFilterFunctor(layer, {value: selection}, dataset.dataContainer);
      expect(
        Array.from({length: 8}, (_, index) => index).filter(index => matches({index}))
      ).toEqual([6]);

      // Progressive batches must use chunk-local centroid slots before concatenation.
      for (const [index, column] of [first, first.concat(empty), vector].entries()) {
        await dataset.update({
          fields: dataset.fields,
          rows: [],
          cols: [column],
          ...(cache ? {geoArrowBinaryData: {0: {[index]: cache[index]}}} : {})
        });
        layer.updateLayerMeta(dataset);
        expect(layer.centroids).toEqual(
          [null, [11, 11], null, null, null, null, [31, 31], null].slice(0, column.length)
        );
      }
    }
  );
});

describe('GeoJsonLayer padded GeoArrow buffers', () => {
  const xy = new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64(), false));
  const listOf = (type: arrow.DataType) => new arrow.List(new arrow.Field('item', type, false));
  const square = (x: number) => [
    [x, 10],
    [x + 1, 10],
    [x + 1, 11],
    [x, 11],
    [x, 10]
  ];
  const tableOf = (encoding: string, type: arrow.DataType, values: unknown[]) => {
    const table = new arrow.Table({geometry: arrow.vectorFromArray(values as any[], type)});
    table.schema.fields[0].metadata.set(GEOARROW_METADATA_KEY, encoding);
    return table;
  };

  test.each([
    [GEOARROW_EXTENSIONS.LINESTRING, listOf(xy), square],
    [GEOARROW_EXTENSIONS.MULTILINESTRING, listOf(listOf(xy)), x => [square(x)]],
    [GEOARROW_EXTENSIONS.POLYGON, listOf(listOf(xy)), x => [square(x)]],
    [GEOARROW_EXTENSIONS.MULTIPOLYGON, listOf(listOf(listOf(xy))), x => [[square(x)]]]
  ] as [string, arrow.DataType, (x: number) => unknown][])(
    'reads only the rows of %s from compacted batches and padded files',
    async (encoding, type, getGeometry) => {
      const [first, last] = [20, 30].map(x => tableOf(encoding, type, [getGeometry(x)]));
      const both = tableOf(encoding, type, [getGeometry(20), getGeometry(30)]);
      const sources = [
        // Several batches are rebuilt into one, whose buffers are padded to 64 bytes.
        first.concat(last),
        // Arrow files pad buffers to 8 bytes.
        arrow.tableFromIPC(arrow.tableToIPC(both))
      ];

      for (const source of sources) {
        const data = processArrowBatches(source.batches)!;
        const chunk = data.cols![0].data[0];
        expect(data.cols![0].data).toHaveLength(1);
        // Without padding this test would pass for the wrong reason.
        expect(chunk.valueOffsets.length).toBeGreaterThan(chunk.length + 1);

        const dataset = new KeplerTable({info: {id: 'padded'}, color: [0, 0, 0]});
        await dataset.importData({data});
        const layer = new GeoJsonLayer({
          dataId: dataset.id,
          columns: {geojson: {value: 'geometry', fieldIdx: 0}}
        });
        layer.updateLayerMeta(dataset);

        expect(layer.dataToFeature).toHaveLength(1);
        const {lines, polygons} = layer.dataToFeature[0] as any;
        const isPolygon = Boolean(layer.meta.featureTypes?.polygon);
        // deck.gl reads an end of 0 as the end of the data, so each padded offset
        // would become a geometry with every vertex in the dataset.
        expect(Array.from((isPolygon ? polygons.polygonIndices : lines.pathIndices).value)).toEqual(
          [0, 5, 10]
        );
        // Two triangles for each square, prepared here instead of by deck.gl.
        if (isPolygon) expect(polygons.triangles.value).toHaveLength(12);
        expect(layer.meta.bounds).toEqual([20, 10, 31, 11]);
        expect(layer.centroids).toHaveLength(2);
      }
    }
  );
});

describe('GeoJsonLayer numeric feature styles', () => {
  test.each([
    ['lineWidth', 'getLineWidth', 'size', 1],
    ['elevation', 'getElevation', 'height', 500],
    ['radius', 'getPointRadius', 'radius', 1]
  ] as const)(
    'preserves zero %s and mapped-field precedence',
    (property, accessor, channel, fallback) => {
      const layer = new GeoJsonLayer({id: 'zero-style'});
      const getValue = layer.getAttributeAccessors({dataContainer: {} as any})[accessor];
      expect(
        [0, 12, null, undefined].map(value => getValue({properties: {[property]: value}}))
      ).toEqual([0, 12, fallback, fallback]);
      expect(getValue({properties: {}})).toBe(fallback);

      const {field, domain, scale, range} = layer.visualChannels[channel];
      layer.updateLayerConfig({
        [field]: {name: 'size', type: 'real', valueAccessor: d => d.value},
        [domain]: [0, 10],
        [scale]: 'linear'
      });
      layer.updateLayerVisConfig({[range]: [0, 10]});
      const mapped = layer.getAttributeAccessors({
        dataAccessor: () => d => d,
        dataContainer: {} as any
      })[accessor];
      expect([0, 5, null].map(value => mapped({value, properties: {[property]: 12}}))).toEqual([
        0, 5, 0
      ]);
      expect(mapped({value: 5, properties: {[property]: 0}})).toBe(5);
    }
  );

  const render = (layer, dataset, data, zoom, globe = false) =>
    layer.renderLayer({
      data,
      gpuFilter: dataset.gpuFilter,
      idx: 0,
      visible: true,
      layerCallbacks: {},
      interactionConfig: {tooltip: {enabled: false}},
      mapState: {zoom, width: 800, height: 600, globe: {enabled: globe}}
    })[0];

  test('legend highlight follows the feature row and preserves both authored colors on clear', async () => {
    const {layer, dataset} = await initializeGeoJsonColumnLayer([
      {geometry: polygon(0), properties: {}},
      {geometry: polygon(1), properties: {}}
    ]);
    layer.updateLayerConfig<GeoJsonLayerConfig>({
      colorField: null,
      color: [30, 50, 70],
      strokeColorField: null
    });
    layer.updateLayerVisConfig({filled: true, stroked: true, strokeColor: [80, 100, 120]});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as {data: unknown[]};
    const getRowClass = jest.fn(({index}) => index);
    const draw = (classIndex?: number) =>
      layer.renderLayerWithLegend({
        data,
        dataset,
        gpuFilter: dataset.gpuFilter,
        idx: 0,
        visible: true,
        layerCallbacks: {},
        interactionConfig: {tooltip: {enabled: false}},
        mapState: {zoom: 8, width: 800, height: 600},
        legendHighlight:
          classIndex === undefined ? undefined : {layerId: layer.id, getRowClass, classIndex}
      })[0];
    const highlightedLayer = draw(1);
    highlightedLayer.state = {binary: false};
    const highlighted = highlightedLayer.props;
    const polygonProps = highlightedLayer.getSubLayerProps({
      id: 'polygons-fill',
      updateTriggers: {getFillColor: highlighted.updateTriggers.getFillColor}
    });
    expect(polygonProps.updateTriggers.getFillColor).toBe(highlighted.updateTriggers.getFillColor);
    expect(highlighted.getFillColor(data.data[0])).toEqual([30, 50, 70, 38]);
    expect(highlighted.getLineColor(data.data[0])).toEqual([80, 100, 120, 38]);
    expect(highlighted.getLineColor(data.data[1])).toEqual([80, 100, 120]);
    expect(draw(0).props.getFillColor(data.data[1])).toEqual([30, 50, 70, 38]);
    expect(draw().props.getLineColor(data.data[0])).toEqual([80, 100, 120]);
  });

  test('dashes line features only when enabled, without replacing data or existing extensions', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer([
      {geometry: line(0), properties: {}},
      {geometry: polygon(1), properties: {}},
      {geometry: point(2), properties: {}}
    ]);
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const getSublayerProps = (deckLayer, id) => {
      deckLayer.state = {binary: false};
      return deckLayer.getSubLayerProps({id});
    };
    const hasDash = props =>
      props.extensions.some(extension => extension instanceof PathStyleExtension);
    const solid = render(layer, dataset, data, 8);
    expect(hasDash(getSublayerProps(solid, 'linestrings'))).toBe(false);
    layer.updateLayerVisConfig({dashedLines: true});
    const saved = JSON.parse(JSON.stringify(layerPropsV1.config.save(layer.config)));
    const restored = layerPropsV1.config.load(saved.config, [layer]);
    expect(restored.config.visConfig.dashedLines).toBe(true);
    const dashed = render(layer, dataset, data, 8);
    const lineProps = getSublayerProps(dashed, 'linestrings');
    expect(dashed.props.data).toBe(solid.props.data);
    expect(hasDash(lineProps)).toBe(true);
    expect(lineProps.extensions.slice(0, -1)).toEqual(dashed.props.extensions);
    expect(lineProps.getDashArray).toEqual([3, 2]);
    expect(lineProps.id).not.toBe(getSublayerProps(solid, 'linestrings').id);
    expect(getSublayerProps(dashed, 'polygons-stroke').id).toBe(
      getSublayerProps(solid, 'polygons-stroke').id
    );
    expect(hasDash(getSublayerProps(dashed, 'polygons-stroke'))).toBe(false);
    expect(hasDash(getSublayerProps(dashed, 'points-circle'))).toBe(false);

    layer.updateLayerVisConfig({dashLength: 6, gapLength: 1.5});
    const adjusted = render(layer, dataset, data, 8);
    expect(adjusted.props.data).toBe(solid.props.data);
    expect(getSublayerProps(adjusted, 'linestrings').getDashArray).toEqual([6, 1.5]);
    expect(getSublayerProps(adjusted, 'linestrings').id).toBe(lineProps.id);
    const customSaved = JSON.parse(JSON.stringify(layerPropsV1.config.save(layer.config)));
    const customRestored = layerPropsV1.config.load(customSaved.config, [layer]);
    const reopened = new GeoJsonLayer({id: 'reopened'});
    expect(reopened.copyLayerConfig(reopened.config, customRestored.config)).toMatchObject({
      visConfig: {dashedLines: true, dashLength: 6, gapLength: 1.5}
    });
    // Maps saved before length controls retain the original 3:2 pattern.
    expect(
      reopened.copyLayerConfig(reopened.config, {visConfig: {dashedLines: true}})
    ).toMatchObject({
      visConfig: {dashedLines: true, dashLength: 3, gapLength: 2}
    });
    layer.updateLayerVisConfig({dashedLines: false});
    expect(hasDash(getSublayerProps(render(layer, dataset, data, 8), 'linestrings'))).toBe(false);
  });

  test.each([undefined, null, NaN, Infinity, -1, 0, '6'])(
    'falls back to the original dash pattern for invalid lengths: %s',
    async value => {
      const {layer, dataset} = await initializeGeoJsonLayer([{geometry: line(0), properties: {}}]);
      const data = layer.formatLayerData({[dataset.id]: dataset}, {});
      layer.updateLayerVisConfig({dashedLines: true, dashLength: value, gapLength: value});
      const deckLayer = render(layer, dataset, data, 8);
      deckLayer.state = {binary: false};
      expect(deckLayer.getSubLayerProps({id: 'linestrings'}).getDashArray).toEqual([3, 2]);
    }
  );

  test('fills polygons with a pattern only when enabled, keeping data and parent extensions', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer([
      {geometry: line(0), properties: {}},
      {geometry: polygon(1), properties: {}},
      {geometry: point(2), properties: {}}
    ]);
    layer.updateLayerConfig<GeoJsonLayerConfig>({colorField: null, color: [30, 50, 70]});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const getSublayerProps = (deckLayer, id) => {
      deckLayer.state = {binary: false};
      return deckLayer.getSubLayerProps({id});
    };
    const hasPattern = props =>
      props.extensions.some(extension => extension instanceof FillStyleExtension);

    expect(layer.config.visConfig.fillPattern).toBe('solid');
    const solid = render(layer, dataset, data, 8);
    const solidFill = getSublayerProps(solid, 'polygons-fill');
    expect(hasPattern(solidFill)).toBe(false);
    expect(solidFill.getFillPatternBackgroundColor).toBeUndefined();

    layer.updateLayerVisConfig({fillPattern: 'diagonal'});
    const saved = JSON.parse(JSON.stringify(layerPropsV1.config.save(layer.config)));
    expect(layerPropsV1.config.load(saved.config, [layer]).config.visConfig).toMatchObject({
      fillPattern: 'diagonal',
      fillPatternSpacing: 6,
      fillPatternThickness: 2,
      fillPatternAngle: 0,
      fillPatternBackground: false
    });

    const patterned = render(layer, dataset, data, 8);
    const fillProps = getSublayerProps(patterned, 'polygons-fill');
    expect(patterned.props.data).toBe(solid.props.data);
    expect(hasPattern(fillProps)).toBe(true);
    expect(fillProps.extensions.slice(0, -1)).toEqual(patterned.props.extensions);
    expect(fillProps.id).not.toBe(solidFill.id);
    expect(fillProps.fillPatternSizeUnits).toBe('pixels');
    expect(Object.values(fillProps.fillPatternMapping)).toEqual([
      {type: 'hatch', angle: 135, strokeWidth: 2, gap: 6}
    ]);
    expect(fillProps.getFillPattern({})).toBe(Object.keys(fillProps.fillPatternMapping)[0]);
    expect(fillProps.getFillPatternBackgroundColor).toEqual([0, 0, 0, 0]);
    // The fill also carries the globe-view pattern correction.
    const fillExtension = fillProps.extensions[fillProps.extensions.length - 1];
    const fillModules = fillExtension.getShaders
      .call({getAttributeManager: () => ({}), state: {}}, fillExtension)
      .modules.map(module => module.name);
    expect(fillModules).toEqual(['fill', globeFillPatternModule.name]);
    // Only the polygon fill is patterned.
    for (const id of ['polygons-stroke', 'linestrings', 'points-circle']) {
      const props = getSublayerProps(patterned, id);
      expect(hasPattern(props)).toBe(false);
      expect(props.id).toBe(getSublayerProps(solid, id).id);
    }

    // Extensions added to the parent later, such as the globe transition, reach the fill.
    class MarkerExtension extends LayerExtension {}
    const marker = new MarkerExtension();
    const projected = patterned.clone({extensions: [...patterned.props.extensions, marker]});
    const projectedFill = getSublayerProps(projected, 'polygons-fill');
    expect(projectedFill.extensions).toContain(marker);
    expect(hasPattern(projectedFill)).toBe(true);

    // The mapping keeps its identity until the pattern changes, so the texture is reused.
    expect(
      getSublayerProps(render(layer, dataset, data, 8), 'polygons-fill').fillPatternMapping
    ).toBe(fillProps.fillPatternMapping);
    layer.updateLayerVisConfig({
      fillPattern: 'grid',
      fillPatternSpacing: 10,
      fillPatternThickness: 1,
      fillPatternAngle: 15,
      fillPatternBackground: true
    });
    const grid = getSublayerProps(render(layer, dataset, data, 8), 'polygons-fill');
    expect(Object.values(grid.fillPatternMapping)).toEqual([
      {type: 'cross-hatch', angles: [15, 105], strokeWidth: 1, gap: 10}
    ]);
    expect(grid.id).toBe(fillProps.id);
    // The background is a lighter version of the fill color.
    const polygonFeature = (data as {data: any[]}).data.find(
      feature => feature.geometry.type === 'Polygon'
    );
    expect(
      grid.getFillPatternBackgroundColor({__source: {object: polygonFeature, index: 0}})
    ).toEqual([165, 173, 181, 255]);
    expect(grid.updateTriggers.getFillPatternBackgroundColor).toMatchObject({
      fillPatternBackground: true
    });

    layer.updateLayerVisConfig({fillPattern: 'dots'});
    expect(
      Object.values(
        getSublayerProps(render(layer, dataset, data, 8), 'polygons-fill').fillPatternMapping
      )
    ).toEqual([{type: 'dots', angle: 15, radius: 0.5, gap: 10}]);

    layer.updateLayerVisConfig({filled: false});
    expect(hasPattern(getSublayerProps(render(layer, dataset, data, 8), 'polygons-fill'))).toBe(
      false
    );
    layer.updateLayerVisConfig({filled: true, fillPattern: 'solid'});
    const restored = getSublayerProps(render(layer, dataset, data, 8), 'polygons-fill');
    expect(hasPattern(restored)).toBe(false);
    expect(restored.id).toBe(solidFill.id);
  });

  test('derives the pattern background from data-driven, legend-dimmed fill colors', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer([
      {geometry: polygon(0), properties: {value: 0.5}},
      {geometry: polygon(1), properties: {value: 2.5}}
    ]);
    expect(layer.config.colorField?.name).toBe('value');
    layer.updateLayerVisConfig({fillPattern: 'vertical', fillPatternBackground: true});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as {data: any[]};
    const deckLayer = render(layer, dataset, data, 8);
    deckLayer.state = {binary: false};
    const props = deckLayer.getSubLayerProps({id: 'polygons-fill'});
    const lighten = color => [...color.slice(0, 3).map(c => Math.round(c + (255 - c) * 0.6)), 255];
    const backgrounds = data.data.map((feature, index) =>
      props.getFillPatternBackgroundColor({__source: {object: feature, index}})
    );
    expect(backgrounds).toEqual(
      data.data.map(feature => lighten(deckLayer.props.getFillColor(feature)))
    );
    expect(backgrounds[0]).not.toEqual(backgrounds[1]);
    const trigger = props.updateTriggers.getFillPatternBackgroundColor;
    expect(trigger).toEqual({
      ...deckLayer.props.updateTriggers.getFillColor,
      fillPatternBackground: true
    });

    // deck.gl compares trigger values by reference: an unchanged render must not
    // recompute the background colors.
    const rerendered = render(layer, dataset, data, 8);
    rerendered.state = {binary: false};
    const nextTrigger = rerendered.getSubLayerProps({id: 'polygons-fill'}).updateTriggers
      .getFillPatternBackgroundColor;
    expect(Object.keys(nextTrigger)).toEqual(Object.keys(trigger));
    for (const key of Object.keys(trigger)) {
      expect(nextTrigger[key]).toBe(trigger[key]);
    }

    // A legend highlight fades the background of features outside the range with the fill.
    const highlighted = layer.renderLayerWithLegend({
      data,
      dataset,
      gpuFilter: dataset.gpuFilter,
      idx: 0,
      visible: true,
      layerCallbacks: {},
      interactionConfig: {tooltip: {enabled: false}},
      mapState: {zoom: 8, width: 800, height: 600},
      legendHighlight: {layerId: layer.id, getRowClass: ({index}) => index, classIndex: 1}
    })[0];
    highlighted.state = {binary: false};
    const highlightedProps = highlighted.getSubLayerProps({id: 'polygons-fill'});
    const dimmed = data.data.map((feature, index) =>
      highlightedProps.getFillPatternBackgroundColor({__source: {object: feature, index}})
    );
    expect(dimmed[0]).toEqual([...backgrounds[0].slice(0, 3), 38]);
    expect(dimmed[1]).toEqual(backgrounds[1]);
    expect(highlightedProps.updateTriggers.getFillPatternBackgroundColor).toEqual({
      ...highlighted.props.updateTriggers.getFillColor,
      fillPatternBackground: true
    });
    expect(highlightedProps.updateTriggers.getFillPatternBackgroundColor).not.toEqual(trigger);
  });

  test.each([
    ['unknown pattern', {fillPattern: 'stripes'}, null],
    [
      'invalid numbers',
      {
        fillPattern: 'horizontal',
        fillPatternSpacing: -1,
        fillPatternThickness: NaN,
        fillPatternAngle: Infinity
      },
      {type: 'hatch', angle: 0, strokeWidth: 2, gap: 6}
    ],
    [
      'zero rotation',
      {fillPattern: 'vertical', fillPatternAngle: 0},
      {type: 'hatch', angle: 90, strokeWidth: 2, gap: 6}
    ]
  ])('falls back to defaults for %s', async (_name, visConfig, expected) => {
    const {layer, dataset} = await initializeGeoJsonLayer([{geometry: polygon(0), properties: {}}]);
    layer.updateLayerVisConfig(visConfig as any);
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const deckLayer = render(layer, dataset, data, 8);
    deckLayer.state = {binary: false};
    const {fillPatternMapping} = deckLayer.getSubLayerProps({id: 'polygons-fill'});
    expect(fillPatternMapping ? Object.values(fillPatternMapping)[0] : null).toEqual(expected);
  });

  test.each([
    ['hatch', {fillPattern: 'diagonal'}, {type: 'hatch', angle: 135, strokeWidth: 4, gap: 12}],
    ['dots', {fillPattern: 'dots'}, {type: 'dots', angle: 0, radius: 2, gap: 12}]
  ])('scales %s pattern sizes with the export zoom offset', async (_name, visConfig, expected) => {
    const {layer, dataset} = await initializeGeoJsonLayer([{geometry: polygon(0), properties: {}}]);
    layer.updateLayerVisConfig(visConfig as any);
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const getMapping = (zoomOffset?: number) => {
      const deckLayer = layer.renderLayer({
        data,
        gpuFilter: dataset.gpuFilter,
        idx: 0,
        visible: true,
        layerCallbacks: {},
        interactionConfig: {tooltip: {enabled: false}},
        mapState: {zoom: 8 + (zoomOffset ?? 0), zoomOffset, width: 1600, height: 1200}
      })[0];
      deckLayer.state = {binary: false};
      return deckLayer.getSubLayerProps({id: 'polygons-fill'}).fillPatternMapping;
    };
    // A 2x export renders one zoom level deeper, so pattern sizes double.
    const exported = getMapping(1);
    expect(Object.values(exported)).toEqual([expected]);
    // The screen keeps the configured pixel sizes.
    const screen = getMapping();
    expect(Object.values(screen)).toEqual([
      {...expected, ...('radius' in expected ? {radius: 1} : {strokeWidth: 2}), gap: 6}
    ]);
    // The map and an open export preview render in turn. Each keeps its own
    // pattern object, so deck.gl does not rebuild the pattern on every render.
    expect(getMapping(1)).toBe(exported);
    expect(getMapping()).toBe(screen);
  });

  const renderPatternByField = async (
    properties: Record<string, unknown>[],
    fieldName: string,
    {scale, visConfig}: {scale?: string; visConfig?: Partial<GeoJsonLayerConfig['visConfig']>} = {}
  ) => {
    const {layer, dataset} = await initializeGeoJsonLayer(
      properties.map((props, index) => ({geometry: polygon(index), properties: props}))
    );
    if (visConfig) {
      layer.updateLayerVisConfig(visConfig);
    }
    layer.updateLayerConfig<GeoJsonLayerConfig>({
      fillPatternField: dataset.fields.find(field => field.name === fieldName) as any,
      ...(scale ? {fillPatternScale: scale} : {})
    });
    layer.updateLayerVisualChannel(dataset, 'fillPattern');
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as {data: any[]};
    const deckLayer = render(layer, dataset, data, 8);
    deckLayer.state = {binary: false};
    const props = deckLayer.getSubLayerProps({id: 'polygons-fill'});
    const patterns = data.data.map((feature, index) =>
      props.getFillPattern({__source: {object: feature, index}})
    );
    return {layer, dataset, deckLayer, props, patterns};
  };

  test('picks each polygon pattern from a categorical field, cycling the pattern list', async () => {
    const {layer, deckLayer, props, patterns} = await renderPatternByField(
      [{kind: 'b'}, {kind: 'a'}, {kind: null}, {kind: 'c'}, {kind: 'a'}],
      'kind',
      {visConfig: {fillPattern: 'grid'}}
    );
    expect(layer.config.fillPatternScale).toBe('ordinal');
    expect(layer.config.fillPatternDomain).toEqual(['a', 'b', 'c']);
    // Values take the default patterns in turn; a missing value uses the layer's pattern.
    expect(patterns).toEqual(['backDiagonal', 'diagonal', 'grid', 'crossHatch', 'diagonal']);
    // Every pattern type except solid is available to the polygons.
    expect(Object.keys(props.fillPatternMapping).sort()).toEqual(
      [...DEFAULT_FILL_PATTERN_RANGE].sort()
    );
    expect(props.fillPatternMapping.grid).toEqual({
      type: 'cross-hatch',
      angles: [0, 90],
      strokeWidth: 2,
      gap: 6
    });
    // Changing the field or pattern list refreshes the per-polygon patterns.
    expect(props.updateTriggers.getFillPattern).toEqual(
      deckLayer.props.updateTriggers.getFillPattern
    );
    expect(props.updateTriggers.getFillPattern).toMatchObject({
      fillPatternField: layer.config.fillPatternField,
      fillPatternRange: layer.config.visConfig.fillPatternRange
    });
  });

  test('assigns patterns to chosen values and falls back to the layer pattern', async () => {
    const {patterns} = await renderPatternByField(
      [{kind: 'a'}, {kind: 'b'}, {kind: 'c'}, {kind: null}],
      'kind',
      {
        scale: 'customOrdinal',
        visConfig: {
          fillPattern: 'horizontal',
          fillPatternRange: {
            patterns: DEFAULT_FILL_PATTERN_RANGE,
            patternMap: [
              [['a', 'c'], 'dots'],
              [['b'], 'solid']
            ]
          }
        }
      }
    );
    expect(patterns).toEqual(['dots', 'solid', 'dots', 'horizontal']);
  });

  test('splits a numeric field into pattern classes', async () => {
    const {layer, patterns} = await renderPatternByField(
      [{value: 0}, {value: 2}, {value: 8}, {value: 10}],
      'value',
      {visConfig: {fillPatternRange: {patterns: ['horizontal', 'vertical'], patternMap: null}}}
    );
    expect(layer.config.fillPatternScale).toBe('quantize');
    expect(patterns).toEqual(['horizontal', 'horizontal', 'vertical', 'vertical']);
  });

  test('saves and restores the pattern field, scale and assignments', async () => {
    const {layer} = await renderPatternByField([{kind: 'a'}, {kind: 'b'}], 'kind', {
      scale: 'customOrdinal',
      visConfig: {
        fillPatternRange: {patterns: DEFAULT_FILL_PATTERN_RANGE, patternMap: [[['a'], 'dots']]}
      }
    });
    const saved = JSON.parse(
      JSON.stringify({
        ...layerPropsV1.config.save(layer.config),
        ...layerPropsV1.visualChannels.save(layer.visualChannels, [layer])
      })
    );
    expect(saved.visualChannels).toMatchObject({
      fillPatternField: {name: 'kind', type: 'string'},
      fillPatternScale: 'customOrdinal'
    });
    const restored = layerPropsV1.visualChannels.load(
      saved.visualChannels,
      [layer],
      layerPropsV1.config.load(saved.config, [layer])
    );
    expect(restored.config).toMatchObject({
      fillPatternField: {name: 'kind', type: 'string'},
      fillPatternScale: 'customOrdinal',
      visConfig: {
        fillPatternRange: {patterns: DEFAULT_FILL_PATTERN_RANGE, patternMap: [[['a'], 'dots']]}
      }
    });
    // Saved pattern lists replace the defaults instead of merging into them.
    const reopened = new GeoJsonLayer({id: 'reopened'});
    expect(
      (
        reopened.copyLayerConfig(reopened.config, {
          visConfig: {fillPatternRange: {patterns: ['dots'], patternMap: null}}
        }) as any
      ).visConfig.fillPatternRange
    ).toEqual({patterns: ['dots'], patternMap: null});
  });

  test('loads maps saved before fill patterns with a solid fill', () => {
    const reopened = new GeoJsonLayer({id: 'reopened'});
    expect(reopened.copyLayerConfig(reopened.config, {visConfig: {filled: true}})).toMatchObject({
      visConfig: {
        filled: true,
        fillPattern: 'solid',
        fillPatternSpacing: 6,
        fillPatternThickness: 2,
        fillPatternAngle: 0,
        fillPatternBackground: false
      }
    });
  });

  test('counts the patterned polygon fill sublayer when filtering', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer([
      {geometry: polygon(0), properties: {}},
      {geometry: point(1), properties: {}}
    ]);
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const fillId = () => {
      const deckLayer = render(layer, dataset, data, 8);
      deckLayer.state = {binary: false};
      return deckLayer.getSubLayerProps({id: 'polygons-fill'}).id;
    };
    layer.filteredItemCount[fillId()] = 4;
    layer.filteredItemCount[`${layer.id}-points-circle`] = 1;
    expect(layer.getFilteredItemCount()).toBe(5);

    layer.updateLayerVisConfig({fillPattern: 'dots'});
    layer.filteredItemCount[fillId()] = 2;
    expect(layer.getFilteredItemCount()).toBe(3);

    layer.updateLayerVisConfig({fillPattern: 'solid'});
    expect(layer.getFilteredItemCount()).toBe(5);
  });

  test('uses only the rendered path sublayer count when toggling dashes', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer([
      {geometry: line(0), properties: {}},
      {geometry: polygon(1), properties: {}},
      {geometry: point(2), properties: {}}
    ]);
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const pathId = () => {
      const deckLayer = render(layer, dataset, data, 8);
      deckLayer.state = {binary: false};
      return deckLayer.getSubLayerProps({id: 'linestrings'}).id;
    };

    expect(layer.getFilteredItemCount()).toBeNull();
    layer.filteredItemCount[`${layer.id}-polygons-fill`] = 2;
    layer.filteredItemCount[`${layer.id}-points-circle`] = 3;
    layer.filteredItemCount[pathId()] = 7;
    expect(layer.getFilteredItemCount()).toBe(12);

    layer.updateLayerVisConfig({dashedLines: true});
    expect(layer.getFilteredItemCount()).toBe(5);
    layer.filteredItemCount[pathId()] = 0;
    expect(layer.getFilteredItemCount()).toBe(5);
    layer.filteredItemCount[pathId()] = 11;
    expect(layer.getFilteredItemCount()).toBe(16);

    layer.updateLayerVisConfig({dashedLines: false});
    expect(layer.getFilteredItemCount()).toBe(12);
  });

  test('retains dashed Arrow lines through a polygon append and clears them on replacement', async () => {
    const wkb = geometries =>
      arrow.vectorFromArray(
        geometries.map(geometry => new Uint8Array(convertGeometryToWKB(geometry))),
        new arrow.Binary()
      );
    const first = wkb([line(0)]);
    const second = wkb([polygon(1)]);
    const dataset = new KeplerTable({
      info: {id: 'progressive-dashes'},
      color: [0, 0, 0]
    }).updateSchema({
      fields: [
        {
          name: 'geometry',
          type: 'geoarrow',
          metadata: new Map([[GEOARROW_METADATA_KEY, GEOARROW_EXTENSIONS.WKB]])
        }
      ],
      cols: [first],
      rows: []
    });
    const layer = new GeoJsonLayer({
      dataId: dataset.id,
      columns: {geojson: {value: 'geometry', fieldIdx: 0}}
    });
    layer.setInitialLayerConfig(dataset);
    layer.updateLayerVisConfig({dashedLines: true});

    const hasDash = () => {
      const data = layer.formatLayerData({[dataset.id]: dataset}, {});
      const deckLayer = render(layer, dataset, data, 8);
      deckLayer.state = {binary: true};
      return deckLayer
        .getSubLayerProps({id: 'linestrings'})
        .extensions.some(extension => extension instanceof PathStyleExtension);
    };
    expect(hasDash()).toBe(true);

    await dataset.update({fields: dataset.fields, cols: [first.concat(second)], rows: []});
    expect(hasDash()).toBe(true);
    expect(layer.meta.featureTypes).toMatchObject({line: true, polygon: true});

    await dataset.update({fields: dataset.fields, cols: [wkb([line(0), polygon(1)])], rows: []});
    expect(hasDash()).toBe(true);

    await dataset.update({fields: dataset.fields, cols: [second], rows: []});
    expect(hasDash()).toBe(false);
    expect(layer.meta.featureTypes).toMatchObject({line: false, polygon: true});
  });

  test('config replacement updates numeric values and color triggers without rebuilding data', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer([{geometry: point(0), properties: {}}]);
    layer.updateLayerVisConfig({radius: 2, thickness: 1, elevationScale: 2});
    const authoredConfig = layer.config;
    const saved = JSON.stringify(authoredConfig);
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const original = render(layer, dataset, data, 8);
    layer.config = {
      ...authoredConfig,
      color: [10, 20, 30],
      visConfig: {
        ...authoredConfig.visConfig,
        radius: 6,
        thickness: 4,
        elevationScale: 10,
        strokeColor: [40, 50, 60]
      }
    };
    const animated = render(layer, dataset, data, 8);
    expect(animated.props.pointRadiusScale).toBe(original.props.pointRadiusScale * 3);
    expect(animated.props.lineWidthScale).toBe(original.props.lineWidthScale * 4);
    expect(animated.props.elevationScale).toBe(original.props.elevationScale * 5);
    expect(animated.props.updateTriggers.getFillColor.defaultValue).toEqual([10, 20, 30]);
    expect(animated.props.updateTriggers.getLineColor.defaultValue).toEqual([40, 50, 60]);
    expect(animated.props.data).toBe(original.props.data);
    expect(JSON.stringify(authoredConfig)).toBe(saved);

    layer.config = authoredConfig;
    const restored = render(layer, dataset, data, 8);
    for (const property of ['pointRadiusScale', 'lineWidthScale', 'elevationScale']) {
      expect(restored.props[property]).toBe(original.props[property]);
    }
    expect(restored.props.updateTriggers.getFillColor.defaultValue).toEqual(authoredConfig.color);
    expect(animated.props.updateTriggers.getFillColor.defaultValue).toEqual([10, 20, 30]);
  });

  test('keeps stroke width constant on screen past zoom 14 while preserving point radius scaling', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer([
      {geometry: polygon(0), properties: {}},
      {geometry: point(1), properties: {}}
    ]);
    layer.updateLayerVisConfig({stroked: true, thickness: 2, radius: 3});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const metersPerPixel = (zoom: number) => new WebMercatorViewport({zoom}).metersPerPixel;
    const widthAtZoom14 = 16 / metersPerPixel(14);

    for (const zoom of [13, 14, 14.5, 16]) {
      const {props} = render(layer, dataset, data, zoom);
      const strokeWidthMeters = props.getLineWidth(props.data[0]) * props.lineWidthScale;
      expect(strokeWidthMeters / metersPerPixel(zoom)).toBeCloseTo(widthAtZoom14);
      expect(props.pointRadiusUnits).toBe('common');
      expect(props.pointRadiusScale).toBe((zoom < 14 ? 6 : 3) * unitsPerMeter(0));
    }
  });

  test.each([
    [[0, 0], true],
    [[null, 0], true],
    [[0, 12], true],
    [[null, undefined], false]
  ] as const)('sets radius units for %j across zoom levels', async (radii, fixed) => {
    const {layer, dataset} = await initializeGeoJsonLayer(
      radii.map((radius, i) => ({
        geometry: point(i),
        properties: {radius}
      }))
    );
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    expect(layer.meta.fixedRadius).toBe(fixed);
    const near = render(layer, dataset, data, 12);
    const far = render(layer, dataset, data, 4);
    expect(near.props.data.map(near.props.getPointRadius)).toEqual(
      radii.map(radius => radius ?? 1)
    );
    expect(near.props.pointRadiusUnits).toBe(fixed ? 'meters' : 'common');
    expect(render(layer, dataset, data, 12, true).props.pointRadiusUnits).toBe('meters');
    if (fixed) {
      expect(near.props.pointRadiusScale).toBe(1);
      expect(far.props.pointRadiusScale).toBe(1);
    } else {
      expect(near.props.pointRadiusScale).not.toBe(far.props.pointRadiusScale);
    }
  });

  test.each([
    [0, 0],
    [0, null],
    [null, undefined],
    [0, 12]
  ])('keeps mapped radii zoom-compensated with feature radii %s and %s', async (first, second) => {
    const {layer, dataset} = await initializeGeoJsonLayer(
      [first, second].map((radius, i) => ({
        geometry: point(i),
        properties: {radius, size: i + 1}
      }))
    );
    const {field, domain, scale, range} = layer.visualChannels.radius;
    layer.updateLayerConfig({
      [field]: dataset.fields.find(field => field.name === 'size')!,
      [domain]: [1, 2],
      [scale]: 'linear'
    });
    layer.updateLayerVisConfig({[range]: [5, 10]});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {});
    const near = render(layer, dataset, data, 12);
    const far = render(layer, dataset, data, 4);

    expect(near.props.data.map(near.props.getPointRadius)).toEqual([5, 10]);
    expect(far.props.data.map(far.props.getPointRadius)).toEqual([5, 10]);
    expect(far.props.pointRadiusScale).toBe(near.props.pointRadiusScale * 2 ** 8);
    expect(near.props.pointRadiusUnits).toBe('common');

    layer.updateLayerConfig({[field]: null});
    const unmapped = layer.formatLayerData({[dataset.id]: dataset}, data);
    const restored = render(layer, dataset, unmapped, 4);
    expect(restored.props.data.map(restored.props.getPointRadius)).toEqual([
      first ?? 1,
      second ?? 1
    ]);
    if (first != null || second != null) {
      expect(restored.props.pointRadiusScale).toBe(1);
    }
  });

  test('uses the same point radius for the main and hover layers across latitude', async () => {
    const {layer, dataset} = await initializeGeoJsonLayer(
      [0, 60].map(latitude => ({
        geometry: {type: 'Point', coordinates: [0, latitude]},
        properties: {}
      }))
    );
    layer.updateLayerVisConfig({stroked: true});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as any;
    const renderAt = (latitude: number, index: number) =>
      layer.renderLayer({
        data,
        gpuFilter: dataset.gpuFilter,
        visible: true,
        interactionConfig: {tooltip: {enabled: true}},
        mapState: {zoom: 4, latitude, longitude: 0},
        objectHovered: {
          picked: true,
          index,
          layer: {props: {id: layer.id}},
          object: data.data[index]
        }
      });
    const [equator, equatorHover] = renderAt(0, 0);
    const [north, northHover] = renderAt(60, 1);
    expect(equator.props.stroked).toBe(true);
    for (const rendered of [equatorHover, north, northHover]) {
      expect(rendered.props.pointRadiusUnits).toBe('common');
      expect(rendered.props.pointRadiusScale).toBe(equator.props.pointRadiusScale);
      expect(rendered.props.lineWidthScale).toBe(equator.props.lineWidthScale);
    }
    expect(equator.props.pointRadiusUnits).toBe('common');
  });

  test.each([
    ['pixels', {}, 'pixels', 25],
    ['meters', {}, 'meters', 25],
    ['common', {}, 'common', 25 * unitsPerMeter(0)],
    // Features with their own radius keep it and ignore the layer radius.
    ['pixels', {radius: 7}, 'pixels', 1],
    ['meters', {radius: 7}, 'meters', 1],
    ['common', {radius: 7}, 'common', unitsPerMeter(0)]
  ])(
    'draws points in %s with feature properties %j and keeps the default stroke width',
    async (sizeUnits, properties, units, scale) => {
      const {layer, dataset} = await initializeGeoJsonLayer([
        {geometry: {type: 'Point', coordinates: [0, 60]}, properties}
      ]);
      layer.updateLayerVisConfig({radius: 25, stroked: true});
      const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as any;
      const getStroke = ({lineWidthScale, lineWidthUnits, _subLayerProps}: any) => ({
        lineWidthScale,
        lineWidthUnits,
        circle: _subLayerProps['points-circle']
      });
      for (const zoom of [4, 16]) {
        layer.updateLayerVisConfig({sizeUnits: 'auto'});
        const defaultStroke = getStroke(render(layer, dataset, data, zoom).props);
        layer.updateLayerVisConfig({sizeUnits});
        const {props} = render(layer, dataset, data, zoom);
        expect(props.pointRadiusUnits).toBe(units);
        expect(props.pointRadiusScale).toBeCloseTo(scale as number, 10);
        expect(getStroke(props)).toEqual(defaultStroke);
      }
    }
  );

  test('preserves the fill inside outlined GeoJSON points at 60°N', async () => {
    const latitude = 60;
    const zoom = 16;
    const {layer, dataset} = await initializeGeoJsonLayer([
      {geometry: {type: 'Point', coordinates: [0, latitude]}, properties: {}},
      {geometry: line(latitude), properties: {}},
      {geometry: polygon(latitude), properties: {}}
    ]);
    layer.updateLayerVisConfig({radius: 25, thickness: 4, stroked: true, filled: true});
    const data = layer.formatLayerData({[dataset.id]: dataset}, {}) as any;
    const [main, hover] = layer.renderLayer({
      data,
      gpuFilter: dataset.gpuFilter,
      visible: true,
      interactionConfig: {tooltip: {enabled: true}},
      mapState: {latitude, longitude: 0, zoom},
      objectHovered: {picked: true, index: 0, layer: {props: {id: layer.id}}, object: data.data[0]}
    });
    const pixelsPerUnit = (units: string) =>
      2 ** zoom * (units === 'meters' ? unitsPerMeter(latitude) : 1);
    const equatorialPixelsPerMeter = 2 ** zoom * unitsPerMeter(0);
    // An 8 m stroke at zoom 16 matches the screen width of a 32 m stroke at zoom 14.
    const expectedStrokeMeters = 8;
    for (const rendered of [main, hover]) {
      rendered.initializeState();
      rendered.updateState({props: rendered.props, changeFlags: {dataChanged: true}});
      const children = rendered.renderLayers().flat().filter(Boolean);
      const circle = children.find(child => child.id.endsWith('-points-circle'));
      const {radiusScale, radiusUnits, lineWidthScale, lineWidthUnits} = circle.props;
      const radius = radiusScale * pixelsPerUnit(radiusUnits);
      const strokeWidth = lineWidthScale * pixelsPerUnit(lineWidthUnits);
      // deck.gl centers the stroke on the circle boundary.
      expect(radius).toBeCloseTo(25 * equatorialPixelsPerMeter);
      expect(radius - strokeWidth / 2).toBeCloseTo(
        (25 - expectedStrokeMeters / 2) * equatorialPixelsPerMeter
      );
      if (rendered === main) {
        for (const id of ['linestrings', 'polygons-stroke']) {
          const path = children.find(child => child.id.endsWith(id));
          expect(path.props.widthUnits).toBe('meters');
          expect(path.props.widthScale).toBe(expectedStrokeMeters);
        }
      }
    }
  });

  test('retains zero styles through data save/load and same-length refresh', async () => {
    const {dataset, layer} = await initializeGeoJsonLayer(
      [point, polygon, line].map(geometry => ({
        geometry: geometry(0),
        properties: {radius: 0, elevation: 0, lineWidth: 0}
      }))
    );
    const saved = JSON.parse(JSON.stringify(datasetSchema.v1.save(dataset)));
    const loaded = datasetSchema.v1.load(saved);
    const restored = new KeplerTable({info: loaded.info, color: dataset.color});
    await restored.importData({data: loaded.data});
    layer.updateLayerVisConfig({enable3d: true, stroked: true});
    const data = layer.formatLayerData({[restored.id]: restored}, {});
    const rendered = render(layer, restored, data, 4);
    expect(rendered.props.extruded).toBe(true);
    for (const accessor of ['getPointRadius', 'getElevation', 'getLineWidth']) {
      expect(rendered.props.data.map(rendered.props[accessor])).toEqual([0, 0, 0]);
    }
    expect(rendered.props.pointRadiusScale).toBe(1);
    const geometry = layer.dataToFeature;
    layer.updateLayerVisConfig({opacity: 0.5});
    layer.formatLayerData({[restored.id]: restored}, data);
    expect(layer.dataToFeature).toBe(geometry);

    const rows = restored.dataContainer.flattenData().map(row => row.slice());
    const geometryIndex = layer.config.columns.geojson.fieldIdx;
    rows.forEach(row => {
      row[geometryIndex] = {...row[geometryIndex], properties: {}};
    });
    await restored.update({fields: restored.fields, rows});
    const refreshed = layer.formatLayerData({[restored.id]: restored}, data) as any;
    expect(layer.meta.fixedRadius).toBe(false);
    expect(refreshed.data.map(refreshed.getPointRadius)).toEqual([1, 1, 1]);
    expect(refreshed.data.map(refreshed.getElevation)).toEqual([500, 500, 500]);
    expect(refreshed.data.map(refreshed.getLineWidth)).toEqual([1, 1, 1]);
  });

  test.each([
    ['height', {enable3d: true, filled: false}, false, true],
    ['elevation offset', {elevationOffset: 10, filled: false}, false, true],
    // A wireframe-only extrusion is a deliberate 3D style without a fill.
    ['height with wireframe', {enable3d: true, filled: false, wireframe: true}, true, true],
    ['filled height', {enable3d: true, filled: true}, true, true],
    ['filled elevation offset', {elevationOffset: 10, filled: true}, true, false]
  ])(
    'polygons with %s pass extrusion and outlines that match the fill',
    async (_name, visConfig, extruded, stroked) => {
      const {dataset, layer} = await initializeGeoJsonLayer([
        {geometry: polygon(0), properties: {}}
      ]);
      layer.updateLayerVisConfig({stroked: true, wireframe: false, ...visConfig});
      const data = layer.formatLayerData({[dataset.id]: dataset}, {});
      const rendered = render(layer, dataset, data, 4);
      expect(rendered.props.extruded).toBe(extruded);
      expect(rendered.props.stroked).toBe(stroked);
    }
  );
});

describe('GeoJsonLayer complex polygon stroke defaults', () => {
  test.each([99999, 100000, 100001])(
    'uses the initial position budget at %i positions',
    async positions => {
      const {dataset, layer} = await initializeGeoJsonLayer([
        {geometry: polygon(0), properties: {}}
      ]);
      // Geometry is parsed before defaults. A sparse ring tests the budget without
      // allocating or visiting 100,000 coordinates in an initialization test.
      layer.dataToFeature = [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [new Array(positions)]
          }
        }
      ];
      layer.setInitialLayerConfig(dataset);
      expect(layer.config.visConfig.filled).toBe(true);
      expect(layer.config.visConfig.stroked).toBe(positions < 100000);
      // Updating geometry metadata must not override an explicit user toggle.
      layer.updateLayerVisConfig({stroked: true});
      layer.updateLayerMeta(dataset);
      expect(layer.config.visConfig.stroked).toBe(true);
    }
  );
});
