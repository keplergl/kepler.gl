// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import {IntlProvider} from 'react-intl';

import {messages} from '@kepler.gl/localization';
import {LayerClasses} from '@kepler.gl/layers';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

import PasteData from './paste-data';

// Paste flows are covered end to end in load-data-modal.spec.tsx. This file stays
// separate because React reports a missing-key warning only once per module
// registry, so a render earlier in that file would hide a regression here.
describe('PasteData format help', () => {
  const {hexagonId: _hexagonId, ...layerClassesWithoutH3} = LayerClasses;

  test.each([
    ['with', LayerClasses, ['GeoJSON', 'CSV', 'H3 cell IDs']],
    ['without', layerClassesWithoutH3, ['GeoJSON', 'CSV']]
  ])('%s H3 renders bold formats without React key warnings', (_, layerClasses, bold) => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      renderWithTheme(
        <IntlProvider locale="en" messages={messages.en}>
          <PasteData onAddPastedData={jest.fn()} fileLoading={false} layerClasses={layerClasses} />
        </IntlProvider>
      );

      const help = screen.getByText(/Supported formats:/);
      expect(Array.from(help.querySelectorAll('strong'), item => item.textContent)).toEqual(bold);
      const keyWarnings = consoleError.mock.calls.filter(args =>
        String(args[0]).includes('unique "key" prop')
      );
      expect(keyWarnings).toEqual([]);
    } finally {
      consoleError.mockRestore();
    }
  });
});
