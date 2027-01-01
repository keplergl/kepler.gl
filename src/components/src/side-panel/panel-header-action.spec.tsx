// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import {Folder} from '../common/icons';
import PanelHeaderActionFactory from './panel-header-action';

const PanelHeaderAction = PanelHeaderActionFactory();

test('supports a named keyboard action without requiring a tooltip', async () => {
  const user = userEvent.setup();
  const onClick = jest.fn();
  const props = {IconComponent: Folder, ariaLabel: 'Inspect data', onClick};
  const {rerender} = renderWithTheme(<PanelHeaderAction {...props} />);

  const button = screen.getByRole('button', {name: 'Inspect data'});
  await user.tab();
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(button).not.toHaveAttribute('data-tip');

  rerender(<PanelHeaderAction {...props} expanded={false} disabled />);
  expect(screen.getByRole('button', {name: 'Inspect data', expanded: false})).toBeDisabled();
});

test('preserves localized tooltip names for existing pressed actions', () => {
  renderWithTheme(
    <IntlWrapper>
      <PanelHeaderAction IconComponent={Folder} pressed={false} tooltip="tooltip.layerSettings" />
    </IntlWrapper>
  );
  expect(screen.getByRole('button', {name: 'Layer settings', pressed: false})).toHaveAttribute(
    'data-tip'
  );
});
