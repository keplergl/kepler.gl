// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Datasets} from '@kepler.gl/table';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import AddByDatasetButton from './add-by-dataset-button';

beforeAll(() => {
  // jsdom has no IntersectionObserver, which the dataset list uses to load more rows.
  window.IntersectionObserver = jest.fn(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn()
  })) as unknown as typeof IntersectionObserver;
});

const datasets = {
  trips: {id: 'trips', label: 'Trips', color: [255, 0, 0]},
  zones: {id: 'zones', label: 'Zones', color: [0, 255, 0]}
} as unknown as Datasets;

test('typing right after opening the menu searches datasets, each time it opens', async () => {
  const user = userEvent.setup();
  const onAdd = jest.fn();
  renderWithTheme(
    <IntlWrapper>
      <AddByDatasetButton
        datasets={datasets}
        onAdd={onAdd}
        buttonIntlId="filterManager.addFilter"
      />
    </IntlWrapper>
  );
  const button = screen.getByRole('button');

  for (const [query, id] of [
    ['zon', 'zones'],
    ['tri', 'trips']
  ]) {
    await user.click(button);
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus());
    await user.keyboard(query);
    // Typeahead reads keyCode, which user-event leaves out.
    fireEvent.keyDown(screen.getByRole('textbox'), {key: 'Enter', keyCode: 13});
    expect(onAdd).toHaveBeenLastCalledWith(id);
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
  }
});
