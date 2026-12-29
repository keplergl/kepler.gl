// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {IntlProvider} from 'react-intl';
import {ThemeProvider} from 'styled-components';
import {theme} from '@kepler.gl/styles';
import {hexToRgb} from '@kepler.gl/utils';

import {ArrowDownSmall} from '../common/icons';
import CompactColorPicker from './compact-color-picker';

test('color endpoint buttons have distinct names and open their dialog from the keyboard', async () => {
  const user = userEvent.setup();
  const onSetColor = jest.fn();
  render(
    <IntlProvider locale="en">
      <ThemeProvider theme={theme}>
        {['Start color', 'End color'].map(label => (
          <CompactColorPicker
            key={label}
            label={label}
            color={[10, 20, 30]}
            onSetColor={onSetColor}
            Icon={ArrowDownSmall}
          />
        ))}
      </ThemeProvider>
    </IntlProvider>
  );

  for (const label of ['Start color', 'End color']) {
    const button = screen.getByRole('button', {name: label});
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    button.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog', {name: label})).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  }
  expect(onSetColor).not.toHaveBeenCalled();
});

test('picks a preset from the keyboard and returns focus to the button', async () => {
  const user = userEvent.setup();
  const onSetColor = jest.fn();
  render(
    <IntlProvider locale="en">
      <ThemeProvider theme={theme}>
        <CompactColorPicker
          label="Color"
          color={[10, 20, 30]}
          onSetColor={onSetColor}
          Icon={ArrowDownSmall}
        />
      </ThemeProvider>
    </IntlProvider>
  );

  const button = screen.getByRole('button', {name: 'Color'});
  button.focus();
  await user.keyboard('{Enter}');
  const dialog = screen.getByRole('dialog', {name: 'Color'});
  expect(dialog).toContainElement(document.activeElement as HTMLElement);

  const [swatch] = within(dialog).getAllByRole('option');
  act(() => swatch.focus());
  await user.keyboard(' ');
  expect(onSetColor).toHaveBeenCalledTimes(1);
  expect(onSetColor).toHaveBeenCalledWith(hexToRgb(swatch.getAttribute('aria-label') as string));
  expect(swatch).toHaveFocus();

  await user.keyboard('{Escape}');
  expect(button).toHaveFocus();
});
