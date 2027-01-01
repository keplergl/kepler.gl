// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Attribute, Layer, WebMercatorViewport} from '@deck.gl/core';
import {KeplerTable} from '@kepler.gl/table';
import {visStateSchemaV1} from '../../../schemas/src/vis-state-schema';
import GridLayer from '../grid-layer/grid-layer';
import HexagonLayer from './hexagon-layer';

function renderCells(
  layer: GridLayer | HexagonLayer,
  latitudes: number[],
  layerCallbacks: {onSetLayerDomain?: (domain: unknown) => void} = {onSetLayerDomain: jest.fn()},
  categories: string[] = []
) {
  const table = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]}).updateSchema({
    fields: [
      {name: 'lat', type: 'real'},
      {name: 'lng', type: 'real'},
      {name: 'category', type: 'string'}
    ],
    rows: latitudes.map((lat, i) => [lat, 0, categories[i] ?? null])
  });
  if (categories.length) {
    layer.updateLayerConfig({colorField: table.getColumnField('category')});
    layer.updateLayerVisualChannel({dataContainer: table.dataContainer}, 'color');
  }
  const data = layer.formatLayerData({points: table}, {}) as {
    data: {index: number}[];
    getPosition: (point: {index: number}) => number[];
  };
  const [deckLayer] = layer.renderLayer({
    data,
    gpuFilter: table.gpuFilter,
    layerCallbacks,
    mapState: {zoom: 4},
    idx: 0,
    visible: true
  });

  // Drive the real deck.gl CPU aggregator, passing positions directly to
  // avoid creating a GPU context and attribute manager in Jest.
  const deckLayerInstance = deckLayer as any;
  jest.spyOn(deckLayerInstance, 'getCurrentLayer').mockReturnValue(deckLayerInstance);
  jest.spyOn(deckLayerInstance, 'setState').mockImplementation(update => {
    Object.assign(deckLayerInstance.state, update);
  });
  const viewport = new WebMercatorViewport({longitude: 0, latitude: 0, zoom: 4});
  const unitsPerMeter = viewport.distanceScales.unitsPerMeter[0];
  const cellSizeCommon = unitsPerMeter * deckLayerInstance.props.cellSize;
  const binOptions =
    layer instanceof GridLayer
      ? {cellSizeCommon: [cellSizeCommon, cellSizeCommon], cellOriginCommon: [0, 0]}
      : {radiusCommon: unitsPerMeter * deckLayerInstance.props.radius, hexOriginCommon: [0, 0]};
  deckLayerInstance.state = {aggregatorViewport: viewport, ...binOptions};
  const aggregator = deckLayerInstance.createAggregator('cpu');
  deckLayerInstance.state.aggregator = aggregator;
  const positions = Float64Array.from(data.data.flatMap(point => [...data.getPosition(point), 0]));
  const weights = new Float32Array(latitudes.length);
  const attribute = (value: Float32Array | Float64Array, size: number) =>
    ({value, getAccessor: () => ({size})} as Attribute);
  aggregator.setProps({
    attributes: {
      positions: attribute(positions, 3),
      colorWeights: attribute(weights, 1),
      elevationWeights: attribute(weights, 1)
    },
    binOptions,
    pointCount: latitudes.length,
    operations: ['COUNT', 'COUNT'],
    customOperations: [
      indices => deckLayerInstance.props.getColorValue(indices.map(i => data.data[i])),
      indices => deckLayerInstance.props.getElevationValue(indices.map(i => data.data[i]))
    ],
    onUpdate: args => deckLayerInstance._onAggregationUpdate(args)
  });
  aggregator.update();
  const rendered = deckLayerInstance.renderLayers();
  return (Array.isArray(rendered) ? rendered[0] : rendered) as Layer & {
    props: {
      colorDomain: [number, number];
      elevationRange: [number, number];
      elevationDomain: [number, number];
      colorRange: number[][];
      data: {
        attributes: {
          getColorValue: {value: Float32Array};
          getElevationValue: {value: Float32Array};
        };
      };
    };
  };
}

function createLayer() {
  const layer = new HexagonLayer({
    dataId: 'points',
    columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
  });
  layer.config.visConfig.enable3d = true;
  return layer;
}

test.each([GridLayer, HexagonLayer])(
  '%p renders aggregated cells without an export legend callback',
  LayerType => {
    const layer = new LayerType({
      dataId: 'points',
      columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
    });

    layer.config.colorScale = 'quantize';
    const latitudes = [0, 1, 1, 2, 2, 2];
    const cells = renderCells(layer, latitudes, {});
    expect(cells.props.colorDomain).toEqual([1, 3]);

    const onSetLayerDomain = jest.fn();
    renderCells(layer, latitudes, {onSetLayerDomain});
    expect(onSetLayerDomain).toHaveBeenLastCalledWith(expect.objectContaining({domain: [1, 3]}));
  }
);

test.each([GridLayer, HexagonLayer])(
  '%p colors cells by category in the order of the legend',
  LayerType => {
    const layer = new LayerType({
      dataId: 'points',
      columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
    });
    layer.config.visConfig.colorRange = {
      ...layer.config.visConfig.colorRange,
      colors: ['#000001', '#000002', '#000003', '#000004']
    };
    const onSetLayerDomain = jest.fn();
    // The cells meet the categories out of order, and there are more categories than colors.
    const categories = ['Shop', 'Cafe', 'Park', 'Hotel', 'Museum', 'Cafe', 'Cafe'];
    const cells = renderCells(layer, [0, 1, 2, 3, 4, 5, 5], {onSetLayerDomain}, categories);

    const {domain, aggregatedBins} = onSetLayerDomain.mock.calls.at(-1)[0];
    expect(domain).toEqual(['Cafe', 'Hotel', 'Museum', 'Park', 'Shop']);

    const bins = Object.values(aggregatedBins) as {value: string}[];
    expect(bins.map(bin => bin.value).sort()).toEqual([...domain, 'Cafe'].sort());

    // Read the color texture as the cell shader does.
    const {colorDomain, colorRange, data} = cells.props;
    const {colorRange: palette} = layer.config.visConfig;
    const legend = layer.getColorScale('ordinal', domain, palette) as any;
    bins.forEach((bin, i) => {
      const value = data.attributes.getColorValue.value[i];
      const ratio = (value - colorDomain[0]) / (colorDomain[1] - colorDomain[0]);
      const pixel = Math.min(Math.floor(ratio * colorRange.length), colorRange.length - 1);
      expect(colorRange[pixel]).toEqual(legend(bin.value));
    });
  }
);

test('a flat grid cell draws one face, so it blends once at the layer opacity', () => {
  const layer = new GridLayer({
    dataId: 'points',
    columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
  });

  expect(renderCells(layer, [0, 1]).props.parameters).toMatchObject({
    cullMode: 'back',
    depthTest: true
  });
});

test('a 3D hexagon cell hides its far walls, so it blends once at the layer opacity', () => {
  expect(renderCells(createLayer(), [0, 1]).props.parameters).toMatchObject({
    cullMode: 'back',
    depthTest: true
  });
});

test('starts linear point-count heights at zero only when opted in', () => {
  const layer = createLayer();
  const latitudes = [0, 1, 1, 2, 2, 2];
  const legacy = renderCells(layer, latitudes);
  expect(legacy.props.elevationDomain).toEqual([1, 3]);

  layer.config.visConfig.zeroCountHeight = true;
  expect(layer.shouldCalculateLayerData(['zeroCountHeight'])).toBe(false);
  const fromZero = renderCells(layer, latitudes);
  expect(fromZero.props.elevationDomain).toEqual([0, 3]);
  expect(fromZero.props.elevationRange[0]).toBe(0);
  expect(Array.from(fromZero.props.data.attributes.getElevationValue.value)).toEqual([1, 2, 3]);
});

test('round-trips the opt-in without enabling it in older maps', () => {
  const layer = createLayer();
  layer.config.visConfig.zeroCountHeight = true;
  const {visState: saved} = visStateSchemaV1.savePropertiesOrApplySchema({
    layers: [layer],
    layerOrder: [layer.id]
  });
  const [loaded] = visStateSchemaV1.load(JSON.parse(JSON.stringify(saved))).visState!.layers!;
  expect(loaded.config.visConfig?.zeroCountHeight).toBe(true);

  delete saved.layers[0].config.visConfig?.zeroCountHeight;
  const [older] = visStateSchemaV1.load(JSON.parse(JSON.stringify(saved))).visState!.layers!;
  expect(older.config.visConfig?.zeroCountHeight).toBeUndefined();
  const oldLayer = createLayer();
  oldLayer.updateLayerConfig({
    visConfig: {...oldLayer.config.visConfig, ...older.config.visConfig}
  });
  expect(renderCells(oldLayer, [0, 1, 1]).props.elevationDomain).toEqual([1, 2]);
});

test('uses a nondegenerate domain when every occupied bin has one point', () => {
  const layer = createLayer();
  layer.config.visConfig.zeroCountHeight = true;
  expect(renderCells(layer, [0, 1]).props.elevationDomain).toEqual([0, 1]);
});

test.each([
  {sizeScale: 'sqrt', visConfig: {}},
  {sizeScale: 'linear', visConfig: {sizeRange: [50, 500] as [number, number]}},
  {sizeScale: 'linear', visConfig: {elevationPercentile: [10, 100] as [number, number]}}
] as const)('does not override other height settings (%o)', ({sizeScale, visConfig}) => {
  const layer = createLayer();
  layer.config.sizeScale = sizeScale;
  Object.assign(layer.config.visConfig, visConfig, {zeroCountHeight: true});
  expect(renderCells(layer, [0, 1, 1]).props.elevationDomain).toEqual([1, 2]);
});
