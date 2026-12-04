// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {WebMercatorViewport} from '@deck.gl/core';
import {DEFAULT_GLOBE_CONFIG} from '@kepler.gl/constants';
import {Layer, LayerClasses} from '@kepler.gl/layers';
import {INITIAL_MAP_STATE} from '@kepler.gl/reducers';
import {LayerOrder} from '@kepler.gl/types';
import {theme} from '@kepler.gl/styles';
import {ThemeProvider} from 'styled-components';
import {IntlWrapper} from 'test/helpers/component-jest-utils';

import MapLegendFactory, {LayerLegendHeaderFactory, LayerRadiusLegend} from './map-legend';

const LayerLegendHeader = LayerLegendHeaderFactory();
const MapLegend = MapLegendFactory(LayerLegendHeader, () => null);
const wrappers = ({children}: React.PropsWithChildren) => (
  <ThemeProvider theme={theme}>
    <IntlWrapper>{children}</IntlWrapper>
  </ThemeProvider>
);
const renderLegend = (component: React.ReactElement) => render(component, {wrapper: wrappers});

test.each([
  ['point', 'size', false, false],
  ['icon', 'size', false, false],
  ['geojson', 'radius', false, false],
  ['point', 'size', true, false],
  ['icon', 'size', true, false],
  ['point', 'size', false, true]
] as const)(
  '%s radius legend at 0° and 60° (%s, fixed=%s, globe=%s)',
  (type, key, fixed, globe) => {
    const layer: Layer = new LayerClasses[type]({dataId: 'observations'});
    const channel = layer.getLegendVisualChannels()[key];
    layer.updateLayerConfig({
      [channel.field]: {name: 'quantity', type: 'real'},
      [channel.domain]: [0, 100],
      [channel.scale]: 'sqrt'
    });
    layer.updateLayerVisConfig({[channel.range]: [0, 100], fixedRadius: fixed});

    const camera = {
      ...INITIAL_MAP_STATE,
      zoom: 14,
      globe: {config: DEFAULT_GLOBE_CONFIG, enabled: globe}
    };
    const legend = (latitude: number) => (
      <LayerRadiusLegend
        layer={layer}
        visualChannel={channel}
        width={240}
        mapState={{...camera, latitude}}
      />
    );
    const view = renderLegend(legend(0));
    for (const latitude of [0, 60]) {
      view.rerender(legend(latitude));
      const circles = Array.from(view.container.querySelectorAll('svg circle'));
      const largest = Math.max(...circles.map(circle => Number(circle.getAttribute('r'))));
      const viewport = new WebMercatorViewport({
        ...camera,
        latitude: fixed || globe ? latitude : 0
      });
      // The legend leaves one pixel of the outer radius for the circle's stroke.
      expect(largest + 1).toBeCloseTo(100 / viewport.metersPerPixel, 5);
    }
  }
);

const layer = {
  id: 'points',
  config: {label: 'Points', isVisible: true},
  isValidToSave: () => true
} as Layer;

const layerOrder = (isVisible: boolean): LayerOrder => [
  {
    id: 'outer',
    label: 'Outer',
    isVisible,
    isIncludedInLegend: true,
    layerOrder: [
      {
        id: 'inner',
        label: 'Inner',
        isVisible: true,
        isIncludedInLegend: true,
        layerOrder: [layer.id]
      }
    ]
  }
];

test('reflects a visible layer being moved into a hidden group without changing its setting', () => {
  const onToggleLayerVisibility = jest.fn();
  const legend = (order: LayerOrder) => (
    <MapLegend
      layers={[layer]}
      layerOrder={order}
      onToggleLayerVisibility={onToggleLayerVisibility}
    />
  );
  const view = renderLegend(legend([layer.id]));
  fireEvent.click(view.container.querySelector('.data-ex-icons-eyeseen') as SVGElement);
  expect(onToggleLayerVisibility).toHaveBeenCalledWith(layer);

  view.rerender(legend(layerOrder(false)));
  const hidden = screen.getByRole('button', {name: 'Show the layer group first', pressed: false});
  expect(hidden).toBeDisabled();
  fireEvent.click(hidden);
  expect(onToggleLayerVisibility).toHaveBeenCalledTimes(1);
  expect(layer.config.isVisible).toBe(true);
});

test('disables both split visibility controls while an ancestor is hidden', () => {
  const onMapToggleLayer = jest.fn();
  renderLegend(
    <MapLegend
      layers={[layer]}
      layerOrder={layerOrder(false)}
      isSplit
      splitMaps={[{layers: {[layer.id]: true}}, {layers: {[layer.id]: false}}]}
      onMapToggleLayer={onMapToggleLayer}
    />
  );

  const controls = screen.getAllByRole('button', {
    name: 'Show the layer group first',
    pressed: false
  });
  expect(controls).toHaveLength(2);
  controls.forEach(control => {
    expect(control).toBeDisabled();
    fireEvent.click(control);
  });
  expect(onMapToggleLayer).not.toHaveBeenCalled();
});

test.each([false, true])(
  'a visible-only legend includes a grouped layer only when its ancestors are visible (%s)',
  isVisible => {
    renderLegend(
      <MapLegend layers={[layer]} layerOrder={layerOrder(isVisible)} hideInvisibleLayers />
    );
    expect(Boolean(screen.queryByText('Points'))).toBe(isVisible);
  }
);

test('standalone ungrouped eyes toggle the layer or the selected split map without an IntlProvider', () => {
  const onToggleLayerVisibility = jest.fn();
  const onMapToggleLayer = jest.fn();
  const view = render(
    <LayerLegendHeader layer={layer} onToggleLayerVisibility={onToggleLayerVisibility} />
  );
  const clickEye = (icon: string) =>
    fireEvent.click(view.container.querySelector(icon) as SVGElement);
  expect(view.queryByRole('button')).toBeNull();
  clickEye('.data-ex-icons-eyeseen');
  expect(onToggleLayerVisibility).toHaveBeenCalledWith(layer);

  view.rerender(
    <LayerLegendHeader
      layer={layer}
      isSplit
      splitMaps={[{layers: {[layer.id]: false}}, {layers: {[layer.id]: true}}]}
      onMapToggleLayer={onMapToggleLayer}
    />
  );
  clickEye('.data-ex-icons-eyeunseen');
  clickEye('.data-ex-icons-eyeseen');
  expect(onMapToggleLayer.mock.calls).toEqual([
    [0, layer.id],
    [1, layer.id]
  ]);
});
