// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import cloneDeep from 'lodash/cloneDeep';

import {VisStateActions} from '@kepler.gl/actions';
import {processCsvData} from '@kepler.gl/processors';
import type {VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import type {ColorRange} from '@kepler.gl/types';

import reducer from './vis-state';
import {serializeLayer} from './vis-state-merger';
import {INITIAL_VIS_STATE} from './vis-state-updaters';

const reduce = reducer as (state: VisState, action: unknown) => VisState;

const csv = `lat,lng,category,zone,count,score
37.1,-122.1,A,x,1,1
37.2,-122.2,B,y,2,2
37.3,-122.3,C,z,3,2.5`;

const RED = [170, 0, 0];
const GREEN = [0, 170, 0];
const BLUE = [0, 0, 170];
const TRANSPARENT = [0, 0, 0, 0];
const groupedRange: ColorRange = {
  name: 'Workspace palette',
  type: 'customOrdinal',
  category: 'Custom',
  colors: ['#AA0000', '#00AA00'],
  colorMap: [
    [['A', 'C'], '#AA0000'],
    ['B', '#00AA00']
  ],
  colorLegends: {'#AA0000': 'Group AC'}
};

const COLOR_CHANNELS = [
  {channel: 'color', prefix: 'color', range: 'colorRange', accessor: 'getFillColor'},
  {
    channel: 'strokeColor',
    prefix: 'strokeColor',
    range: 'strokeColorRange',
    accessor: 'getLineColor'
  }
];

function createMap({prefix, range}: {prefix: string; range: string}) {
  const parsed = processCsvData(csv);
  if (!parsed) throw new Error('Expected parsed CSV');
  const table = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]}).updateSchema(parsed);
  return reduce(
    {...INITIAL_VIS_STATE, datasets: {points: table}},
    VisStateActions.addLayer({
      id: 'layer',
      type: 'point',
      config: {
        dataId: 'points',
        columns: {lat: 'lat', lng: 'lng'},
        [`${prefix}Field`]: {name: 'category', type: 'string'},
        [`${prefix}Scale`]: 'customOrdinal',
        visConfig: {[range]: groupedRange}
      }
    })
  );
}

function selectField(state: VisState, {channel, prefix}, name: string | null) {
  const field = name ? state.datasets.points.getColumnField(name) : null;
  return reduce(
    state,
    VisStateActions.layerVisualChannelConfigChange(
      state.layers[0],
      {[`${prefix}Field`]: field},
      channel
    )
  );
}

function applyConfig(
  state: VisState,
  {prefix, range}: {prefix: string; range: string},
  fieldName: string,
  colorRange?: ColorRange
) {
  const [layer] = state.layers;
  const saved = cloneDeep(serializeLayer(layer, state.schema)) as any;
  saved.config[`${prefix}Field`] = {name: fieldName, type: 'string'};
  if (colorRange) saved.config.visConfig[range] = colorRange;
  return reduce(state, VisStateActions.applyLayerConfig(layer.id, saved));
}

function renderedColors(state: VisState, accessor: string) {
  const {data, [accessor]: getColor} = state.layerData[0] as any;
  return data.map(d => getColor(d));
}

describe.each(COLOR_CHANNELS)('custom ordinal $channel', channelProps => {
  const {prefix, range, accessor} = channelProps;

  test.each([
    {field: 'zone', colorMap: ['x', ['y', 'z']]},
    {field: 'count', colorMap: [1, [2, 3]]}
  ])('assigns the palette to the values of the new field $field', ({field, colorMap}) => {
    const initial = createMap(channelProps);
    expect(renderedColors(initial, accessor)).toEqual([RED, GREEN, RED]);

    const next = selectField(initial, channelProps, field);

    const {config} = next.layers[0];
    expect(config[`${prefix}Scale`]).toBe('customOrdinal');
    expect(config.visConfig[range]).toEqual({
      name: `color.customPalette.customOrdinal.${field}`,
      type: 'customOrdinal',
      category: 'Custom',
      colors: groupedRange.colors,
      colorMap: colorMap.map((values, i) => [values, groupedRange.colors[i]])
    });
    expect(renderedColors(next, accessor)).toEqual([RED, GREEN, GREEN]);
  });

  test('keeps the assigned groups when the same field is selected again', () => {
    const next = selectField(createMap(channelProps), channelProps, 'category');
    expect(next.layers[0].config.visConfig[range]).toEqual(groupedRange);
    expect(renderedColors(next, accessor)).toEqual([RED, GREEN, RED]);
  });

  test('keeps saved groups when their integer column now loads as real', () => {
    const scoreRange: ColorRange = {
      ...groupedRange,
      colorMap: [
        [1, '#AA0000'],
        [2, '#00AA00']
      ]
    };
    const saved = applyConfig(createMap(channelProps), channelProps, 'score', scoreRange);
    expect(saved.layers[0].config[`${prefix}Field`].type).toBe('real');
    expect(saved.layers[0].config[`${prefix}Scale`]).toBe('customOrdinal');
    expect(renderedColors(saved, accessor)).toEqual([RED, GREEN, TRANSPARENT]);

    // The value that used to be truncated can be given its own color.
    const edited = reduce(
      saved,
      VisStateActions.layerVisualChannelConfigChange(
        saved.layers[0],
        {[`${prefix}Scale`]: 'customOrdinal'},
        channelProps.channel,
        {[range]: {...scoreRange, colorMap: [...(scoreRange.colorMap ?? []), [2.5, '#0000AA']]}}
      )
    );
    expect(edited.layers[0].config[`${prefix}Scale`]).toBe('customOrdinal');
    expect(renderedColors(edited, accessor)).toEqual([RED, GREEN, BLUE]);
  });

  test('uses a numeric scale after switching to a real field', () => {
    const next = selectField(createMap(channelProps), channelProps, 'score');
    expect(next.layers[0].config[`${prefix}Field`].name).toBe('score');
    expect(next.layers[0].config[`${prefix}Scale`]).toBe('quantize');
  });

  test('clears the field', () => {
    const next = selectField(createMap(channelProps), channelProps, null);
    expect(next.layers[0].config[`${prefix}Field`]).toBeNull();
    expect(next.layers[0].config[`${prefix}Scale`]).not.toBe('customOrdinal');
  });

  test('keeps a range supplied together with the new field', () => {
    const initial = createMap(channelProps);
    const supplied: ColorRange = {
      ...groupedRange,
      colorMap: [
        [['x', 'z'], '#AA0000'],
        ['y', '#00AA00']
      ]
    };
    const next = reduce(
      initial,
      VisStateActions.layerVisualChannelConfigChange(
        initial.layers[0],
        {[`${prefix}Field`]: initial.datasets.points.getColumnField('zone')},
        channelProps.channel,
        {[range]: supplied}
      )
    );
    expect(next.layers[0].config.visConfig[range]).toEqual(supplied);
    expect(renderedColors(next, accessor)).toEqual([RED, GREEN, RED]);
  });

  test('drops the labels of the old field from the palette draft', () => {
    const initial = createMap(channelProps);
    const labeled = reduce(
      initial,
      VisStateActions.layerColorUIChange(initial.layers[0], range, {
        customPalette: {...groupedRange, reversed: true}
      })
    );
    const next = selectField(labeled, channelProps, 'zone');
    const {colorUI, visConfig} = next.layers[0].config;
    expect(colorUI[range].customPalette.colorLegends).toBeUndefined();
    expect(colorUI[range].customPalette.reversed).toBeUndefined();
    expect(colorUI[range].customPalette).toEqual(visConfig[range]);
  });

  test('applies a layer config with a new field and its own groups', () => {
    const supplied: ColorRange = {
      ...groupedRange,
      colorMap: [
        [['x', 'z'], '#AA0000'],
        ['y', '#00AA00']
      ],
      colorLegends: {'#AA0000': 'Group XZ'}
    };
    const next = applyConfig(createMap(channelProps), channelProps, 'zone', supplied);
    expect(next.layers[0].config[`${prefix}Field`].name).toBe('zone');
    expect(next.layers[0].config.visConfig[range]).toEqual(supplied);
    expect(renderedColors(next, accessor)).toEqual([RED, GREEN, RED]);
  });

  test('recolors when a layer config changes only the field', () => {
    const next = applyConfig(createMap(channelProps), channelProps, 'zone');
    expect(next.layers[0].config[`${prefix}Field`].name).toBe('zone');
    expect(renderedColors(next, accessor)).toEqual([RED, GREEN, GREEN]);
  });
});
