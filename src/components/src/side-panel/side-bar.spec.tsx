// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {appInjector, SidebarFactory} from '@kepler.gl/components';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

const Sidebar = appInjector.get(SidebarFactory);

function ControlledSidebar() {
  const [isOpen, setIsOpen] = React.useState(true);
  return (
    <Sidebar width={300} isOpen={isOpen} minifiedWidth={0} onOpenOrClose={() => setIsOpen(!isOpen)}>
      <span>panel content</span>
    </Sidebar>
  );
}

test('collapses and reopens the side panel from the keyboard', async () => {
  const user = userEvent.setup();
  renderWithTheme(
    <IntlWrapper>
      <ControlledSidebar />
    </IntlWrapper>
  );

  await user.tab();
  const toggle = screen.getByRole('button', {name: 'Side panel', expanded: true});
  expect(toggle).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(screen.queryByText('panel content')).not.toBeInTheDocument();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveFocus();

  await user.keyboard(' ');
  expect(screen.getByText('panel content')).toBeInTheDocument();
});
