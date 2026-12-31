// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// @ts-nocheck
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {IntlProvider} from 'react-intl';
import {messages} from '@kepler.gl/localization';
import {theme} from '@kepler.gl/styles';
import {useCloudListProvider} from '../hooks/use-cloud-list-provider';
import OverwriteMapModalFactory from './overwrite-map-modal';

jest.mock('../hooks/use-cloud-list-provider', () => ({useCloudListProvider: jest.fn()}));

const OverwriteMapModal = OverwriteMapModalFactory();
const WARNING = 'These contain access keys that will be public: Roads, My style.';

const renderModal = async (isMapPublic, props = {}) => {
  const provider = {name: 'test provider', isMapPublic};
  useCloudListProvider.mockReturnValue({provider});
  const onConfirm = jest.fn();
  await act(async () => {
    render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <OverwriteMapModal
            mapSaved="test provider"
            title="Town"
            fileName="harbour"
            isProviderLoading={false}
            exposedKeySources={['Roads', 'My style']}
            onUpdateImageSetting={jest.fn()}
            cleanupExportImage={jest.fn()}
            onCancel={jest.fn()}
            onConfirm={onConfirm}
            {...props}
          />
        </IntlProvider>
      </ThemeProvider>
    );
  });
  return {onConfirm, provider, yes: screen.getByRole('button', {name: 'Yes'})};
};

describe('OverwriteMapModal', () => {
  test('warns before access keys are saved to a public map', async () => {
    const isMapPublic = jest.fn().mockResolvedValue(true);
    const {onConfirm, provider, yes} = await renderModal(isMapPublic);
    expect(isMapPublic).toHaveBeenCalledWith({title: 'Town', fileName: 'harbour'});
    expect(screen.getByText(WARNING)).toBeInTheDocument();

    fireEvent.click(yes);
    expect(onConfirm).toHaveBeenCalledWith(provider);
  });

  test('cannot be confirmed before it is known whether the map is public', async () => {
    let resolve;
    const {onConfirm, yes} = await renderModal(() => new Promise(r => (resolve = r)));
    expect(yes).toBeDisabled();
    fireEvent.click(yes);
    expect(onConfirm).not.toHaveBeenCalled();

    await act(async () => resolve(false));
    expect(yes).toBeEnabled();
    expect(screen.queryByText(/access keys/)).not.toBeInTheDocument();
  });

  test('shows why it cannot tell whether the map is public', async () => {
    const {yes} = await renderModal(jest.fn().mockRejectedValue(new Error('Offline')));
    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(yes).toBeDisabled();
  });

  test('does not ask the provider about a map without access keys', async () => {
    const isMapPublic = jest.fn().mockResolvedValue(true);
    const {yes} = await renderModal(isMapPublic, {exposedKeySources: []});
    expect(isMapPublic).not.toHaveBeenCalled();
    expect(yes).toBeEnabled();
  });

  test('works with a provider that does not have isMapPublic', async () => {
    const {yes} = await renderModal(undefined);
    expect(yes).toBeEnabled();
    expect(screen.queryByText(/access keys/)).not.toBeInTheDocument();
  });
});
