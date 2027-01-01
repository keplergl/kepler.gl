// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {IntlProvider} from 'react-intl';
import {ThemeProvider} from 'styled-components';
import {messages} from '@kepler.gl/localization';
import {theme} from '@kepler.gl/styles';
import {PureFeatureActionPanelFactory} from './feature-action-panel';

const FeatureActionPanel = PureFeatureActionPanelFactory();
const polygon = {
  type: 'Feature',
  id: 'drawing',
  properties: {},
  geometry: {
    type: 'Polygon',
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

function renderPanel(layer: any, feature: any = polygon) {
  return render(
    <IntlProvider locale="en" messages={messages.en}>
      <ThemeProvider theme={theme}>
        <FeatureActionPanel
          datasets={{raster: {color: [0, 0, 0]}} as any}
          layers={[]}
          extractLayers={[layer]}
          selectedFeature={feature}
          position={{x: 0, y: 0}}
          onToggleLayer={jest.fn()}
          onDeleteFeature={jest.fn()}
        />
      </ThemeProvider>
    </IntlProvider>
  );
}

describe('FeatureActionPanel band means', () => {
  test('charts the means of a raster layer for the drawing and toggles off', async () => {
    const getBandMeans = jest.fn(() => ({
      pixelCount: 1234,
      bands: [
        {name: 'red', value: 0.25},
        {name: 'nir', value: -0.5}
      ]
    }));
    const layer = {id: 'r', config: {label: 'Sentinel', dataId: 'raster'}, getBandMeans};
    renderPanel(layer);
    expect(screen.getByText('Band means')).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('from Sentinel layer').at(-1)!);
    const chart = within(await screen.findByRole('group', {name: 'Band means of Sentinel'}));
    expect(getBandMeans).toHaveBeenCalledWith(polygon);
    expect(chart.getByLabelText('nir: -0.5')).toBeInTheDocument();
    expect(screen.getByText('Mean of 1,234 loaded pixels inside the drawing.')).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('from Sentinel layer').at(-1)!);
    expect(screen.queryByRole('group', {name: 'Band means of Sentinel'})).not.toBeInTheDocument();
  });

  test('explains when no pixels are loaded inside the drawing', () => {
    const layer = {
      id: 'r',
      config: {label: 'Sentinel', dataId: 'raster'},
      getBandMeans: () => ({pixelCount: 0, bands: []})
    };
    renderPanel(layer);
    fireEvent.click(screen.getAllByText('from Sentinel layer').at(-1)!);
    expect(screen.getByRole('status')).toHaveTextContent(
      'No raster pixels are loaded inside the drawing.'
    );
  });

  test('shows the scan-limit guidance instead of crashing the panel', () => {
    const layer = {
      id: 'r',
      config: {label: 'Sentinel', dataId: 'raster'},
      getBandMeans: () => {
        throw new Error(
          'Raster statistics exceeded the 2,000,000-pixel scan limit. Select a smaller area or zoom out.'
        );
      }
    };
    renderPanel(layer);
    fireEvent.click(screen.getAllByText('from Sentinel layer').at(-1)!);
    expect(screen.getByRole('alert')).toHaveTextContent('Select a smaller area or zoom out.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Band means')).toBeInTheDocument();
  });

  test('recomputes the means when tiles finish loading', async () => {
    const listeners = new Set<() => void>();
    let version = 0;
    let loaded = false;
    const layer = {
      id: 'r',
      config: {label: 'Sentinel', dataId: 'raster'},
      getBandMeans: () =>
        loaded
          ? {
              pixelCount: 10,
              bands: [
                {name: 'red', value: 1},
                {name: 'nir', value: 2}
              ]
            }
          : {pixelCount: 0, bands: []},
      subscribeLoadedTiles: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      getLoadedTilesVersion: () => version
    };
    renderPanel(layer);
    fireEvent.click(screen.getAllByText('from Sentinel layer').at(-1)!);
    expect(screen.getByRole('status')).toHaveTextContent(
      'No raster pixels are loaded inside the drawing.'
    );
    act(() => {
      loaded = true;
      version += 1;
      listeners.forEach(listener => listener());
    });
    const chart = within(await screen.findByRole('group', {name: 'Band means of Sentinel'}));
    expect(chart.getByLabelText('nir: 2')).toBeInTheDocument();
  });

  test('is offered only for polygons and layers that can summarize pixels', () => {
    const raster = {
      id: 'r',
      config: {label: 'Sentinel', dataId: 'raster'},
      getBandMeans: jest.fn()
    };
    const {unmount} = renderPanel(raster, {
      ...polygon,
      geometry: {type: 'Point', coordinates: [0, 0]}
    });
    expect(screen.queryByText('Band means')).not.toBeInTheDocument();
    unmount();
    renderPanel({id: 'p', config: {label: 'Points', dataId: 'raster'}});
    expect(screen.queryByText('Band means')).not.toBeInTheDocument();
  });
});
