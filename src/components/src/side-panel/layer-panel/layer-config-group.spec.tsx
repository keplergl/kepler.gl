// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {appInjector} from '@kepler.gl/components';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

import LayerConfigGroupFactory, {ConfigGroupCollapsibleContent} from './layer-config-group';

const LayerConfigGroup = appInjector.get(LayerConfigGroupFactory);

function renderGroup(props = {}) {
  renderWithTheme(
    <IntlWrapper>
      <LayerConfigGroup label="layer.radius" {...props}>
        <ConfigGroupCollapsibleContent>
          <input aria-label="radius" />
        </ConfigGroupCollapsibleContent>
      </LayerConfigGroup>
    </IntlWrapper>
  );
}

describe('LayerConfigGroup', () => {
  test('expands and collapses from the keyboard', async () => {
    const user = userEvent.setup();
    renderGroup({collapsible: true});

    await user.tab();
    const toggle = screen.getByRole('button', {name: 'Radius', expanded: false});
    expect(toggle).toHaveFocus();
    expect(screen.getByLabelText('radius')).not.toBeVisible();

    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('radius')).toBeVisible();

    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('radius')).not.toBeVisible();
  });

  test('still toggles once when the header or its icon is clicked', async () => {
    const user = userEvent.setup();
    renderGroup({collapsible: true});
    const toggle = screen.getByRole('button', {name: 'Radius'});

    await user.click(screen.getByText('Radius'));
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('has no toggle when it cannot collapse, and a disabled one when disabled', () => {
    renderGroup();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    renderGroup({collapsible: true, disabled: true});
    expect(screen.getByRole('button', {name: 'Radius'})).toBeDisabled();
  });
});
