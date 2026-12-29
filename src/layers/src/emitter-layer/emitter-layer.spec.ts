// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {KeplerTable, copyTableAndUpdate, getGpuFilterProps} from '@kepler.gl/table';
import {getPolygonFilterFunctor} from '@kepler.gl/utils';
import {EDITOR_AVAILABLE_LAYERS, GLOBE_SUPPORTED_LAYERS} from '@kepler.gl/constants';
import {messages} from '@kepler.gl/localization';
import SchemaManager from '@kepler.gl/schemas';
import {
  INITIAL_VIS_STATE,
  layerTypeChangeUpdater,
  validateLayerWithData
} from '@kepler.gl/reducers';
import {StateWFiles} from 'test/helpers/mock-state';
import {LayerClasses} from '../index';
import EmitterLayer, {getWindDrift} from './emitter-layer';

const fields = [
  {name: 'longitude', type: 'real'},
  {name: 'latitude', type: 'real'},
  {name: 'elevation', type: 'real'},
  {name: 'vei', type: 'real'}
];
const rows = [
  [14.99, 37.75, 3357, 1],
  [138.73, 35.36, 3776, 5],
  [null, 10, 100, 3],
  [-155.29, 19.42, null, null]
];

async function setup(tableRows: unknown[][] = rows) {
  const dataset = new KeplerTable({info: {id: 'volcanoes'}, color: [0, 0, 0]});
  await dataset.importData({data: {fields, rows: tableRows}});
  dataset.gpuFilter = getGpuFilterProps([], dataset.id, dataset.fields);
  const layer = new EmitterLayer({
    id: 'emitter-test',
    dataId: dataset.id,
    columns: {
      lng: {value: 'longitude', fieldIdx: 0},
      lat: {value: 'latitude', fieldIdx: 1},
      altitude: {value: 'elevation', fieldIdx: 2}
    }
  } as any);
  return {layer, dataset, datasets: {[dataset.id]: dataset} as any};
}

function render(layer, dataset, data) {
  return layer.renderLayer({
    data,
    idx: 0,
    gpuFilter: dataset.gpuFilter,
    mapState: {zoom: 10},
    visible: true
  })[0];
}

describe('getWindDrift', () => {
  test.each([
    ['north', 0, [0, -1]],
    ['east', 90, [-1, 0]],
    ['west', 270, [1, 0]]
  ])('wind from the %s pushes the plume the other way', (_name, direction, expected) => {
    const [east, north] = getWindDrift(direction as number, 1);
    expect(east).toBeCloseTo(expected[0]);
    expect(north).toBeCloseTo(expected[1]);
  });

  test('invalid settings mean no wind', () => {
    expect(getWindDrift(NaN, 1)).toEqual([0, 0]);
    expect(getWindDrift(90, undefined as any)).toEqual([0, 0]);
  });
});

describe('EmitterLayer', () => {
  test('is selectable but never added to imported data on its own', async () => {
    const {layer, dataset} = await setup();
    expect(LayerClasses.emitter).toBe(EmitterLayer);
    expect(EDITOR_AVAILABLE_LAYERS).toContain('emitter');
    expect(GLOBE_SUPPORTED_LAYERS.emitter).toBe(true);
    expect(EmitterLayer.findDefaultLayerProps(dataset).props).toEqual([]);
    expect(layer.hasAllColumns()).toBe(true);
  });

  test('skips rows without coordinates and grounds vents without an altitude', async () => {
    const {layer, datasets} = await setup();
    const data = layer.formatLayerData(datasets) as any;
    expect(data.data.map(d => d.index)).toEqual([0, 1, 3]);
    expect(data.getPosition({index: 0})).toEqual([14.99, 37.75, 3357]);
    expect(data.getPosition({index: 3})).toEqual([-155.29, 19.42, 0]);
  });

  test('works without an altitude column', async () => {
    const {layer, datasets} = await setup();
    layer.updateLayerConfig({
      columns: {...layer.config.columns, altitude: {value: null, fieldIdx: -1, optional: true}}
    } as any);
    const data = layer.formatLayerData(datasets) as any;
    expect(data.getPosition({index: 0})).toEqual([14.99, 37.75, 0]);
  });

  test('constant settings reach the map without recalculating the data', async () => {
    const {layer, dataset, datasets} = await setup();
    const data = layer.formatLayerData(datasets);
    layer.updateLayerVisConfig({
      emissionHeight: 8000,
      emissionIntensity: 0.4,
      windDirection: 270,
      windStrength: 2,
      showJet: false
    });
    const {props} = render(layer, dataset, data);
    expect(props).toMatchObject({getHeight: 8000, getIntensity: 0.4, showJet: false});
    expect(props.getDrift[0]).toBeCloseTo(2);
    for (const setting of ['emissionHeight', 'windDirection', 'showJet', 'particlesPerEmitter']) {
      expect(layer.shouldCalculateLayerData([setting])).toBe(false);
    }
    expect(layer.shouldCalculateLayerData(['emissionHeightRange'])).toBe(true);
  });

  test('switching the effect changes a suggested color but keeps a chosen one', async () => {
    const {layer, dataset, datasets} = await setup();
    const data = layer.formatLayerData(datasets);
    const ash = layer.config.color;
    layer.updateLayerVisConfig({emissionHeight: 40});
    layer.updateLayerConfig(layer.getEffectConfig('fountain') as any);
    expect(layer.config.visConfig).toMatchObject({effect: 'fountain', emissionHeight: 40});
    expect(layer.config.color).not.toEqual(ash);
    expect(render(layer, dataset, data).props).toMatchObject({
      effect: 'fountain',
      color: layer.config.color
    });
    layer.updateLayerConfig(layer.getEffectConfig('volcano') as any);
    expect(layer.config.color).toEqual(ash);

    layer.updateLayerConfig({color: [1, 2, 3]});
    layer.updateLayerConfig(layer.getEffectConfig('wildfire') as any);
    expect(layer.config.color).toEqual([1, 2, 3]);
  });

  test('width and facing are read unscaled, and rows without a value use the setting', async () => {
    const {layer, dataset, datasets} = await setup();
    layer.updateLayerVisConfig({effect: 'waterfall', sourceWidth: 70, sourceFacing: 200});
    let {props} = render(layer, dataset, layer.formatLayerData(datasets));
    expect(props).toMatchObject({getWidth: 70, getFacing: 200});
    const animatable = () => layer.animatableProps.map(({name}) => name);
    expect(animatable()).toEqual(expect.arrayContaining(['sourceWidth', 'sourceFacing']));

    const before = props.updateTriggers;
    layer.updateLayerConfig({
      columns: {
        ...layer.assignColumn('width', {name: 'elevation', fieldIdx: 2}),
        facing: {value: 'vei', fieldIdx: 3, optional: true}
      }
    } as any);
    ({props} = render(layer, dataset, layer.formatLayerData(datasets)));
    expect([0, 1, 3].map(index => props.getWidth({index}))).toEqual([3357, 3776, 70]);
    expect([0, 1, 3].map(index => props.getFacing({index}))).toEqual([1, 5, 200]);
    expect(animatable()).not.toContain('sourceWidth');
    expect(props.updateTriggers.getWidth).not.toEqual(before.getWidth);
    expect(layer.shouldCalculateLayerData(['sourceWidth', 'sourceFacing'])).toBe(false);
  });

  test('there is no weather where the data says zero', async () => {
    const {layer, dataset, datasets} = await setup([
      [10, 50, 0, 0],
      [11, 50, 0, 2],
      [12, 50, 0, 10],
      [13, 50, 0, null]
    ]);
    layer.updateLayerConfig({intensityField: dataset.fields[3]} as any);
    layer.updateLayerVisualChannel(dataset, 'intensity');
    const intensities = (effect: string) => {
      layer.updateLayerVisConfig({effect});
      const {props} = render(layer, dataset, layer.formatLayerData(datasets));
      return {
        values: [0, 1, 2, 3].map(index => props.getIntensity({index})),
        trigger: props.updateTriggers.getIntensity
      };
    };
    const volcano = intensities('volcano');
    const rain = intensities('rain');
    expect(volcano.values[0]).toBeCloseTo(0.1);
    expect(rain.values).toEqual([0, ...volcano.values.slice(1)]);
    expect(rain.values[1]).toBeGreaterThan(0);
    expect(rain.trigger).not.toEqual(volcano.trigger);
    for (const effect of ['thunderstorm', 'lightning', 'aurora']) {
      expect(intensities(effect).values).toEqual(rain.values);
    }
  });

  test('a suggested width follows the effect and a chosen one stays', async () => {
    const {layer} = await setup();
    const widthAfter = (effect: any) => {
      layer.updateLayerConfig(layer.getEffectConfig(effect) as any);
      return layer.config.visConfig.sourceWidth;
    };
    const waterfall = widthAfter('waterfall');
    expect(widthAfter('rain')).toBeGreaterThan(waterfall);
    widthAfter('volcano');
    expect(widthAfter('waterfall')).toBe(waterfall);
    layer.updateLayerVisConfig({sourceWidth: 123});
    expect(widthAfter('rain')).toBe(123);
  });

  test('every effect names its parts in the default language', async () => {
    const {layer} = await setup();
    const {effect} = layer.visConfigSettings;
    for (const id of effect.options) {
      layer.updateLayerVisConfig({effect: id});
      const labels = [...layer.effectParts.map(({label}) => label)];
      labels.push(`layerVisConfigs.emitter.effects.${id}`);
      expect(labels.filter(label => !messages.en[label])).toEqual([]);
    }
  });

  test('settings that an effect cannot use are not offered', async () => {
    const {layer} = await setup();
    const uses = (effect: string) => {
      layer.updateLayerVisConfig({effect});
      const {usesWidth, usesFacing, usesWind, usesColor} = layer;
      return {usesWidth, usesFacing, usesWind, usesColor};
    };
    const base = {usesWidth: false, usesFacing: false, usesWind: false, usesColor: true};
    expect(uses('thunderstorm')).toEqual({...base, usesWidth: true, usesWind: true});
    expect(uses('lightning')).toEqual(base);
    expect(uses('aurora')).toEqual({...base, usesWidth: true, usesFacing: true});
    expect(uses('tornado')).toEqual({...base, usesWind: true});
    expect(uses('dustStorm')).toEqual({...base, usesWidth: true, usesFacing: true});
  });

  test('switches are offered only for effects with two parts', async () => {
    const {layer} = await setup();
    const switches = (effect: string) => {
      layer.updateLayerVisConfig({effect});
      return layer.effectParts.map(({property}) => property);
    };
    expect(switches('geyser')).toEqual(['showPlume', 'showJet']);
    expect(switches('fountain')).toEqual([undefined]);
    expect(switches('from-a-newer-version')).toEqual(['showPlume', 'showJet']);
  });

  test('height and intensity follow a field, and rows without a value emit nothing', async () => {
    const {layer, dataset, datasets} = await setup();
    const vei = dataset.fields[3];
    layer.updateLayerConfig({heightField: vei, intensityField: vei} as any);
    layer.updateLayerVisConfig({emissionHeightRange: [2000, 20000]});
    layer.updateLayerVisualChannel(dataset, 'height');
    layer.updateLayerVisualChannel(dataset, 'intensity');
    const {props} = render(layer, dataset, layer.formatLayerData(datasets));
    expect([0, 1, 3].map(index => props.getHeight({index}))).toEqual([2000, 20000, 0]);
    expect([0, 1, 3].map(index => props.getIntensity({index}))).toEqual([0.1, 1, 0]);
  });

  test('filtered rows and drawn polygons remove emitters', async () => {
    const {layer, dataset, datasets} = await setup();
    const original = layer.formatLayerData(datasets);
    const filtered = copyTableAndUpdate(dataset, {filteredIndex: [1]});
    const data = layer.formatLayerData({[dataset.id]: filtered}, original) as any;
    expect(data.data.map(d => d.index)).toEqual([1]);

    const ring = [
      [10, 30],
      [20, 30],
      [20, 40],
      [10, 40],
      [10, 30]
    ];
    const isInside = getPolygonFilterFunctor(
      layer,
      {value: {type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [ring]}}},
      dataset.dataContainer
    );
    expect([0, 1, 2, 3].map(index => isInside({index}))).toEqual([true, false, false, false]);
  });

  test('settings survive saving and loading a map', async () => {
    const {layer, dataset} = await setup();
    layer.updateLayerConfig({
      columns: layer.assignColumn('width', {name: 'vei', fieldIdx: 3})
    } as any);
    layer.updateLayerConfig({color: [120, 60, 30], heightField: dataset.fields[3]} as any);
    layer.updateLayerVisConfig({
      emissionHeightRange: [500, 9000],
      windDirection: 15,
      showJet: false,
      effect: 'geyser'
    });
    const saved = SchemaManager.getConfigToSave({
      ...StateWFiles,
      visState: {...StateWFiles.visState, layers: [layer], layerOrder: [layer.id]}
    } as any);
    const parsed = SchemaManager.parseSavedConfig(JSON.parse(JSON.stringify(saved)));
    const loaded = validateLayerWithData(
      dataset,
      parsed!.visState!.layers![0],
      LayerClasses
    ) as EmitterLayer;
    expect(loaded.type).toBe('emitter');
    expect(loaded.config.visConfig).toEqual(layer.config.visConfig);
    expect(loaded.config.color).toEqual([120, 60, 30]);
    expect(loaded.config.heightField?.name).toBe('vei');
    expect(loaded.config.columns.altitude?.value).toBe('elevation');
    expect(loaded.config.columns.width).toMatchObject({value: 'vei', fieldIdx: 3});
  });

  test('a point layer keeps its columns when it becomes an emitter and back', async () => {
    const {dataset, datasets} = await setup();
    const point = new LayerClasses.point({
      id: 'p',
      dataId: dataset.id,
      columns: {
        lng: {value: 'longitude', fieldIdx: 0},
        lat: {value: 'latitude', fieldIdx: 1}
      }
    } as any);
    const state = {
      ...INITIAL_VIS_STATE,
      datasets,
      layers: [point],
      layerOrder: ['p'],
      layerData: [{}]
    } as any;
    const changed = layerTypeChangeUpdater(state, {oldLayer: point, newType: 'emitter'} as any);
    expect(changed.layers[0].type).toBe('emitter');
    expect(changed.layers[0].config.columns.lat.value).toBe('latitude');
    expect((changed.layerData[0] as any).data).toHaveLength(3);
    const back = layerTypeChangeUpdater(changed, {
      oldLayer: changed.layers[0],
      newType: 'point'
    } as any);
    expect(back.layers[0].config.columns.lat.value).toBe('latitude');
  });
});
