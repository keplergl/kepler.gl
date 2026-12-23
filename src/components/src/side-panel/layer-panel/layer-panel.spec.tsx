// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import {LayerPanelFactory} from '@kepler.gl/components';
import {KeplerGlLayers} from '@kepler.gl/layers';

import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

const {PointLayer, ZarrLayer} = KeplerGlLayers;

const LayerPanelHeader = ({warning}) => <div data-testid="warning">{warning}</div>;
const LayerPanel = LayerPanelFactory(
  (() => null) as any,
  LayerPanelHeader as any,
  (() => null) as any
) as React.ComponentType<any>;

function renderWarning(layer, globeEnabled: boolean) {
  renderWithTheme(
    <IntlWrapper>
      <LayerPanel
        layer={layer}
        datasets={{data: {color: [0, 0, 0]}}}
        mapState={{globe: {enabled: globeEnabled}}}
      />
    </IntlWrapper>
  );
  return screen.getByTestId('warning');
}

describe('LayerPanel globe warning', () => {
  test('warns that a visible Zarr layer is not supported on the globe', () => {
    const layer = new ZarrLayer({dataId: 'data', isVisible: true});
    expect(renderWarning(layer, true)).toHaveTextContent(
      'zarr layer is not supported in Globe mode'
    );
  });

  test.each([
    ['a Zarr layer on the flat map', new ZarrLayer({dataId: 'data', isVisible: true}), false],
    ['a hidden Zarr layer on the globe', new ZarrLayer({dataId: 'data', isVisible: false}), true],
    ['a supported layer on the globe', new PointLayer({dataId: 'data', isVisible: true}), true]
  ])('does not warn for %s', (_name, layer, globeEnabled) => {
    expect(renderWarning(layer, globeEnabled)).toBeEmptyDOMElement();
  });
});
