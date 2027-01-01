// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useReducer} from 'react';
import {fireEvent, screen, within} from '@testing-library/react';
import {appInjector} from '@kepler.gl/components';
import {GEOARROW_EXTENSIONS, GEOARROW_METADATA_KEY} from '@kepler.gl/constants';
import {KeplerGlLayers, Layer} from '@kepler.gl/layers';
import {findPointFieldPairs} from '@kepler.gl/table';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import LayerColumnModeConfigFactory from './layer-column-mode-config';

const LayerColumnModeConfig = appInjector.get(LayerColumnModeConfigFactory);

beforeAll(() => {
  window.IntersectionObserver = class {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
    takeRecords() {
      return [];
    }
    root = null;
    rootMargin = '';
    thresholds = [];
  };
});

function makeFields(types: Record<string, string>): any[] {
  return Object.entries(types).map(([name, type], fieldIdx) => ({
    name,
    displayName: name,
    format: '',
    fieldIdx,
    ...(type === 'geoarrow.point'
      ? {type: 'geoarrow', metadata: new Map([[GEOARROW_METADATA_KEY, GEOARROW_EXTENSIONS.POINT]])}
      : {type})
  }));
}

const TRIP_FIELDS = {
  pickup_lat: 'real',
  pickup_lng: 'real',
  dropoff_lat: 'real',
  dropoff_lng: 'real',
  route: 'geojson',
  location: 'geoarrow.point',
  name: 'string'
};

function toColumns(fields: any[], columns: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(columns).map(([key, value]) => [
      key,
      {value, fieldIdx: fields.findIndex(({name}) => name === value)}
    ])
  );
}

function renderConfig(layer: Layer, fields: any[]) {
  const updateLayerConfig = jest.fn(config => layer.updateLayerConfig(config));
  const Panel = () => {
    const [, refresh] = useReducer((revision: number) => revision + 1, 0);
    return (
      <IntlWrapper>
        <LayerColumnModeConfig
          id={layer.id}
          layer={layer}
          layerConfig={layer.config}
          supportedColumnModes={layer.supportedColumnModes}
          fields={fields}
          fieldPairs={findPointFieldPairs(fields)}
          openModal={jest.fn()}
          updateLayerConfig={config => {
            updateLayerConfig(config);
            refresh();
          }}
          updateLayerType={jest.fn()}
        />
      </IntlWrapper>
    );
  };
  renderWithTheme(<Panel />);
  return updateLayerConfig;
}

const getPicker = () => screen.getByRole('button', {name: /geometry/});
const getOptions = () =>
  Array.from(document.querySelectorAll('.list__item .list__item__anchor'), el => el.textContent);
const getColumnLabels = () =>
  Array.from(document.querySelectorAll('.layer-config__column__name'), el =>
    el.textContent?.replace(/\s+/g, ' ').trim()
  );

function openGeometry() {
  fireEvent.click(getPicker().querySelector('.item-selector__dropdown')!);
}

function chooseGeometry(label: string) {
  openGeometry();
  const list = document.querySelector<HTMLElement>('.list-selector')!;
  fireEvent.click(within(list).getByText(label));
}

test('lists the geometry of the dataset and shows only the columns of the active mode', () => {
  const fields = makeFields(TRIP_FIELDS);
  const layer = new KeplerGlLayers.PointLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'pickup_lat', lng: 'pickup_lng'})
  });
  renderConfig(layer, fields);

  expect(getPicker()).toHaveTextContent('pickup');
  expect(getColumnLabels()).toEqual(['altitude', 'neighbors']);

  openGeometry();
  expect(getOptions()).toEqual([
    'pickup',
    'dropoff',
    'route',
    'location',
    'Point Columns',
    'GeoJSON Feature'
  ]);
});

test.each([
  ['dropoff', 'points', {lat: 'dropoff_lat', lng: 'dropoff_lng'}],
  ['route', 'geojson', {geojson: 'route'}],
  ['location', 'geoarrow', {geoarrow: 'location'}]
])('choosing %s sets its columns and the %s mode together', (label, columnMode, columns) => {
  const fields = makeFields(TRIP_FIELDS);
  const layer = new KeplerGlLayers.PointLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'pickup_lat', lng: 'pickup_lng'})
  });
  const updateLayerConfig = renderConfig(layer, fields);
  chooseGeometry(label);

  expect(updateLayerConfig).toHaveBeenCalledTimes(1);
  expect(updateLayerConfig).toHaveBeenCalledWith({
    columnMode,
    columns: expect.objectContaining(
      Object.fromEntries(
        Object.entries(toColumns(fields, columns)).map(([key, column]) => [
          key,
          expect.objectContaining(column)
        ])
      )
    )
  });
  expect(getPicker()).toHaveTextContent(label);
  expect(layer.hasAllColumns()).toBe(true);
});

test('columns chosen by hand stay visible until a dataset geometry is chosen', () => {
  const fields = makeFields(TRIP_FIELDS);
  const layer = new KeplerGlLayers.PointLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'pickup_lat', lng: 'pickup_lng'})
  });
  const updateLayerConfig = renderConfig(layer, fields);

  chooseGeometry('Point Columns');
  expect(updateLayerConfig).not.toHaveBeenCalled();
  expect(getColumnLabels()).toEqual(['lat *', 'lng *', 'altitude', 'neighbors']);

  chooseGeometry('pickup');
  expect(getColumnLabels()).toEqual(['altitude', 'neighbors']);
});

test('a saved position that is not a known pair shows its columns', () => {
  const fields = makeFields(TRIP_FIELDS);
  const layer = new KeplerGlLayers.PointLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'pickup_lat', lng: 'dropoff_lng'})
  });
  renderConfig(layer, fields);
  expect(getPicker()).toHaveTextContent('Point Columns');
  expect(getColumnLabels()).toEqual(['lat *', 'lng *', 'altitude', 'neighbors']);
});

test('asks for a geometry when none is set', () => {
  const fields = makeFields(TRIP_FIELDS);
  renderConfig(new KeplerGlLayers.PointLayer({dataId: 'trips'}), fields);
  expect(getPicker()).toHaveTextContent('Select geometry');
  expect(getPicker()).toHaveAttribute('aria-invalid', 'true');
});

test('shows the default mode columns when the dataset has no geometry', () => {
  renderConfig(new KeplerGlLayers.PointLayer({dataId: 'names'}), makeFields({name: 'string'}));
  expect(getPicker()).toHaveTextContent('Point Columns');
  expect(getColumnLabels()).toEqual(['lat *', 'lng *', 'altitude', 'neighbors']);
});

test('a column required by every mode stays outside the picker', () => {
  const fields = makeFields(TRIP_FIELDS);
  const layer = new KeplerGlLayers.IconLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'pickup_lat', lng: 'pickup_lng'})
  });
  renderConfig(layer, fields);
  expect(getColumnLabels()).toEqual(['icon *', 'altitude', 'angle (degrees)']);
  chooseGeometry('route');
  expect(getColumnLabels()).toEqual(['icon *', 'angle (degrees)']);
});

test('two-ended layers combine pairs and keep their other modes', () => {
  const fields = makeFields(TRIP_FIELDS);
  const layer = new KeplerGlLayers.ArcLayer({dataId: 'trips'});
  renderConfig(layer, fields);
  openGeometry();
  expect(getOptions()).toEqual([
    'pickup → dropoff',
    'dropoff → pickup',
    'Points',
    'Point and Neighbors'
  ]);
  const list = document.querySelector<HTMLElement>('.list-selector')!;
  fireEvent.click(within(list).getByText('dropoff → pickup'));
  expect(layer.config.columns.lat0.value).toBe('dropoff_lat');
  expect(layer.config.columns.lng1.value).toBe('pickup_lng');

  chooseGeometry('Point and Neighbors');
  expect(layer.config.columnMode).toBe('neighbors');
  expect(getColumnLabels()).toEqual(['lat *', 'lng *', 'neighbors *']);
});

test.each([
  ['drops the altitude of the previous pair', 'start_altitude', null],
  ['keeps an altitude the user chose', 'height', 'height']
])('a pair without an altitude %s', (_, altitude, expected) => {
  const fields = makeFields({
    start_lat: 'real',
    start_lng: 'real',
    start_altitude: 'real',
    end_lat: 'real',
    end_lng: 'real',
    height: 'real'
  });
  const layer = new KeplerGlLayers.PointLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'start_lat', lng: 'start_lng', altitude})
  });
  renderConfig(layer, fields);
  chooseGeometry('end');
  expect(layer.config.columns.lat.value).toBe('end_lat');
  expect(layer.config.columns.altitude?.value).toBe(expected);
});

const ALTITUDE_FIELDS = {
  start_lat: 'real',
  start_lng: 'real',
  start_altitude: 'real',
  end_lat: 'real',
  end_lng: 'real',
  end_altitude: 'real',
  stop_lat: 'real',
  stop_lng: 'real'
};

test('a pair without an altitude keeps an altitude chosen from an unrelated pair', () => {
  const fields = makeFields(ALTITUDE_FIELDS);
  const layer = new KeplerGlLayers.PointLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'end_lat', lng: 'end_lng', altitude: 'start_altitude'})
  });
  renderConfig(layer, fields);
  chooseGeometry('stop');
  expect(layer.config.columns.lat.value).toBe('stop_lat');
  expect(layer.config.columns.altitude?.value).toBe('start_altitude');
});

test.each(['ELEVATION', 'UV'])('Flow Field %s takes the altitude of the chosen pair', mode => {
  const fields = makeFields(ALTITUDE_FIELDS);
  const layer = new KeplerGlLayers.FlowFieldLayer({
    dataId: 'trips',
    columnMode: mode,
    columns: toColumns(fields, {lat: 'start_lat', lng: 'start_lng', altitude: 'start_altitude'})
  });
  renderConfig(layer, fields);

  chooseGeometry('end');
  expect(layer.config.columnMode).toBe(mode);
  expect(layer.config.columns.altitude?.value).toBe('end_altitude');

  chooseGeometry('stop');
  expect(layer.config.columns.lat.value).toBe('stop_lat');
  expect(layer.config.columns.altitude?.value).toBeNull();
});

test('Flow Field picks the position and the flow values separately', () => {
  const fields = makeFields(TRIP_FIELDS);
  const layer = new KeplerGlLayers.FlowFieldLayer({
    dataId: 'trips',
    columns: toColumns(fields, {lat: 'pickup_lat', lng: 'pickup_lng'})
  });
  const updateLayerConfig = renderConfig(layer, fields);
  expect(getPicker()).toHaveTextContent('pickup');

  chooseGeometry('route');
  expect(updateLayerConfig.mock.calls[0][0]).not.toHaveProperty('columnMode');
  expect(layer.config.columns.geojson.value).toBe('route');
  expect(layer.config.columns.lat.value).toBeNull();

  const values = screen.getByRole('button', {name: /values/});
  fireEvent.click(values.querySelector('.item-selector__dropdown')!);
  fireEvent.click(screen.getByText('Speed / direction'));
  expect(layer.config.columnMode).toBe('SPEED_DIR');
  expect(layer.config.columns.geojson.value).toBe('route');
  expect(getColumnLabels()).toEqual(['Speed *', 'Direction (From) *', 'altitude']);
});

describe('a stored mode the layer does not support', () => {
  // Left by a layer type switch, e.g. from a GeoJSON Point layer.
  const makeLayer = (LayerClass: any, columns = {}) => {
    const layer = new LayerClass({dataId: 'trips', columns});
    layer.updateLayerConfig({columnMode: 'geojson'});
    return layer;
  };
  const fields = makeFields({a: 'real', b: 'real', c: 'real', d: 'real'});

  const chooseColumn = (label: string, name: string) => {
    const row = Array.from(document.querySelectorAll('.layer-config__column__selector')).find(
      el =>
        el
          .querySelector('.layer-config__column__name')
          ?.textContent?.replace(/\s+/g, ' ')
          .trim() === label
    )!;
    fireEvent.click(row.querySelector('.item-selector__dropdown')!);
    const list = document.querySelector<HTMLElement>('.list-selector')!;
    fireEvent.click(within(list).getByText(name));
  };

  test('is replaced by the mode on screen when columns are chosen by hand', () => {
    const layer = makeLayer(KeplerGlLayers.ArcLayer);
    renderConfig(layer, fields);
    const labels = getColumnLabels().filter(label => label?.endsWith('*')) as string[];
    expect(labels).toHaveLength(4);

    labels.forEach((label, i) => chooseColumn(label, fields[i].name));
    expect(layer.config.columnMode).toBe('points');
    expect(layer.hasAllColumns()).toBe(true);
  });

  test('is replaced when the mode on screen is chosen again', () => {
    const layer = makeLayer(
      KeplerGlLayers.ArcLayer,
      toColumns(fields, {lat0: 'a', lng0: 'b', lat1: 'c', lng1: 'd'})
    );
    renderConfig(layer, fields);
    expect(layer.hasAllColumns()).toBe(false);

    chooseGeometry('Points');
    expect(layer.config.columnMode).toBe('points');
    expect(layer.hasAllColumns()).toBe(true);
  });

  test('is replaced when Flow Field takes a geometry of the dataset', () => {
    const layer = makeLayer(KeplerGlLayers.FlowFieldLayer);
    renderConfig(layer, makeFields(TRIP_FIELDS));

    chooseGeometry('pickup');
    expect(layer.config.columnMode).toBe('UV');
    expect(layer.config.columns.lat.value).toBe('pickup_lat');
  });
});
