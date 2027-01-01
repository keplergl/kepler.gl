// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DEFAULT_TEXT_LABEL} from '@kepler.gl/constants';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {layerPropsV1} from '../../schemas/src/vis-state-schema';

import {fallbackTextLabelForLoadedLayer, validateSavedTextLabel} from './vis-state-merger';

const aggregationTextLabelDefaults = () =>
  new KeplerGlLayers.HexagonLayer({id: 'hexagon'}).config.textLabel;

describe('validateSavedTextLabel point count', () => {
  test('preserves the saved count style when dropping a legacy dataset label', () => {
    const defaults = aggregationTextLabelDefaults();
    const datasetField = {name: 'city', type: 'string'};
    const saved = [
      {...DEFAULT_TEXT_LABEL, field: datasetField},
      {
        ...defaults[0],
        field: {name: 'pointCount', type: 'integer'},
        collisionEnabled: false,
        anchor: 'start'
      }
    ];

    const labels = validateSavedTextLabel([datasetField], defaults, saved, {
      layerType: 'hexagon',
      throwOnError: true
    });

    expect(labels).toHaveLength(1);
    const [label] = labels;
    expect(label.field).toMatchObject({name: 'pointCount', fieldIdx: -1});
    expect(label.collisionEnabled).toBe(false);
    expect(label.anchor).toBe('start');
  });

  test('binds a real pointCount column on non-aggregation layers', () => {
    const datasetField = {
      name: 'pointCount',
      type: 'integer',
      fieldIdx: 4,
      valueAccessor: () => 1
    };
    const saved = [{...DEFAULT_TEXT_LABEL, field: {name: 'pointCount', type: 'integer'}}];

    const [label] = validateSavedTextLabel([datasetField], [DEFAULT_TEXT_LABEL], saved, {
      layerType: 'point',
      throwOnError: true
    });

    expect(label.field).toBe(datasetField);
  });

  test('omitted textLabel on a hexagon stays unlabeled', () => {
    const labels = fallbackTextLabelForLoadedLayer('hexagon', aggregationTextLabelDefaults());

    expect(labels).toHaveLength(1);
    expect(labels[0].field).toBeNull();
    expect(labels[0].collisionEnabled).toBe(false);
  });

  test('omitted textLabel on a point layer keeps the layer default', () => {
    const defaults = [DEFAULT_TEXT_LABEL];

    expect(fallbackTextLabelForLoadedLayer('point', defaults)).toBe(defaults);
  });
});

test('saves and restores a configured point label angle without changing old saves', () => {
  const layer = new KeplerGlLayers.PointLayer({id: 'point'});
  const defaults = layer.config.textLabel;
  const field = {name: 'label', type: 'string', fieldIdx: 0, valueAccessor: () => 'A'};
  const label = {...defaults[0], field};
  const save = (value: object) => layerPropsV1.config.save(value).config.textLabel;
  const restore = (saved: object[], layerType = 'point') =>
    validateSavedTextLabel(
      [field],
      defaults,
      layerPropsV1.config.load({textLabel: saved}).config.textLabel,
      {layerType}
    );

  const saved = save({textLabel: [{...label, angleField: 'heading'}]});
  expect(saved[0].angleField).toBe('heading');
  expect(restore(saved)[0]).toMatchObject({field, angleField: 'heading'});
  expect(restore(saved, 'arc')[0]).not.toHaveProperty('angleField');

  const old = save({textLabel: [label]});
  expect(old[0]).not.toHaveProperty('angleField');
  const [restoredOld] = restore(old);
  expect(restoredOld).toMatchObject({field});
  expect(restoredOld).not.toHaveProperty('angleField');
});

describe('saved labels that show several fields', () => {
  const makeField = (name: string, type: string, fieldIdx: number) => ({
    name,
    type,
    fieldIdx,
    displayName: name,
    format: '',
    valueAccessor: () => name
  });
  const fields = [makeField('city', 'string', 0), makeField('speed', 'real', 1)];
  const [city, speed] = fields;
  const load = (field: unknown, layerType = 'point', throwOnError = false) =>
    validateSavedTextLabel(
      fields,
      [DEFAULT_TEXT_LABEL],
      layerPropsV1.config.load({textLabel: [{...DEFAULT_TEXT_LABEL, field}]}).config.textLabel,
      {layerType, throwOnError}
    );

  test('keep their field order and formats through a save', () => {
    const entries = [{field: speed, format: '.1f'}, {field: city}];
    const saved = JSON.parse(
      JSON.stringify(
        layerPropsV1.config.save({textLabel: [{...DEFAULT_TEXT_LABEL, field: entries}]})
      )
    ).config.textLabel;

    expect(saved[0].field).toEqual([
      {field: {name: 'speed', type: 'real'}, format: '.1f'},
      {field: {name: 'city', type: 'string'}}
    ]);
    const [label] = load(saved[0].field);
    expect(label.field).toEqual(entries);
    expect(label.field[0].field).toBe(speed);
  });

  test('accept fields listed without a format', () => {
    expect(load([{name: 'city'}, {name: 'speed', format: 'x'}])[0].field).toEqual([
      {field: city},
      {field: speed}
    ]);
  });

  test('leave out missing fields, and become an ordinary label when one field is left', () => {
    const removed = {field: {name: 'removed', type: 'string'}};

    expect(load([{field: {name: 'city'}}, removed])[0].field).toBe(city);
    expect(load([removed, {field: {name: 'speed'}, format: '.1f'}])[0].field).toEqual([
      {field: speed, format: '.1f'}
    ]);
    expect(load([removed])[0].field).toBeNull();
    expect(load([])[0].field).toBeNull();
    expect(() => load([{field: {name: 'city'}}, removed], 'point', true)).toThrow('removed');
  });

  test('are dropped from aggregation layers, which only show the point count', () => {
    const entries = [{field: {name: 'city'}}, {field: {name: 'speed'}}];

    expect(load(entries, 'hexagon', true)).toEqual([]);
  });
});
