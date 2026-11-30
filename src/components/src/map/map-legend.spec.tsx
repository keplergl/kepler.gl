// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {Layer} from '@kepler.gl/layers';
import {LayerOrder} from '@kepler.gl/types';
import {theme} from '@kepler.gl/styles';
import {ThemeProvider} from 'styled-components';
import {IntlWrapper} from 'test/helpers/component-jest-utils';

import MapLegendFactory, {LayerLegendHeaderFactory} from './map-legend';

const MapLegend = MapLegendFactory(LayerLegendHeaderFactory(), () => null);
const wrappers = ({children}: React.PropsWithChildren) => (
  <ThemeProvider theme={theme}>
    <IntlWrapper>{children}</IntlWrapper>
  </ThemeProvider>
);
const renderLegend = (component: React.ReactElement) => render(component, {wrapper: wrappers});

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
  expect(screen.getByRole('button', {name: 'Hide layer', pressed: true})).toBeEnabled();

  view.rerender(legend(layerOrder(false)));
  const hidden = screen.getByRole('button', {name: 'Show the layer group first', pressed: false});
  expect(hidden).toBeDisabled();
  fireEvent.click(hidden);
  expect(onToggleLayerVisibility).not.toHaveBeenCalled();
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
