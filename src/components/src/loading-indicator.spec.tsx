// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {render, screen} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {theme} from '@kepler.gl/styles';
import LoadingIndicator from './loading-indicator';

test('exposes progress only while loading', () => {
  const {rerender} = render(<LoadingIndicator isVisible percent={25} />, {
    wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
  });

  expect(screen.getByRole('progressbar', {name: 'Loading'})).toHaveAttribute('aria-valuenow', '25');

  rerender(<LoadingIndicator isVisible={false} />);
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();

  rerender(<LoadingIndicator isVisible />);
  expect(screen.getByRole('progressbar', {name: 'Loading'})).toBeInTheDocument();
});
