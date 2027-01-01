// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import {appInjector} from '@kepler.gl/components';
import {Layer} from '@kepler.gl/layers';
import VisConfigSliderFactory from './vis-config-slider';

const VisConfigSlider = appInjector.get(VisConfigSliderFactory);

const layer = {
  id: 'layer-1',
  config: {visConfig: {elevationScale: 5}},
  visConfigSettings: {elevationScale: {label: 'layerVisConfigs.elevationScale'}}
} as unknown as Layer;

function renderSlider(disabled?: boolean) {
  return renderWithTheme(
    <IntlWrapper>
      <VisConfigSlider
        layer={layer}
        property="elevationScale"
        range={[0, 100]}
        step={1}
        isRanged={false}
        disabled={disabled}
        onChange={jest.fn()}
      />
    </IntlWrapper>
  );
}

describe('VisConfigSlider', () => {
  test('disables the slider number input when the setting is disabled', () => {
    renderSlider(true);
    expect(screen.getByRole('spinbutton')).toBeDisabled();
  });

  test('keeps the slider number input editable when the setting is enabled', () => {
    renderSlider(false);
    expect(screen.getByRole('spinbutton')).toBeEnabled();
  });
});
