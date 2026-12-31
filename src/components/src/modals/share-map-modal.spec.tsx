// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// @ts-nocheck
import React from 'react';
import {useCloudListProvider} from '../hooks/use-cloud-list-provider';
import {renderWithTheme} from 'test/helpers/component-jest-utils';
import ShareMapUrlModalFactory from './share-map-modal';
import {dataTestIds} from '@kepler.gl/constants';
import {act, fireEvent} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {IntlProvider} from 'react-intl';
import {theme} from '@kepler.gl/styles';
import {messages} from '@kepler.gl/localization';

jest.mock('../hooks/use-cloud-list-provider', () => ({
  useCloudListProvider: jest.fn().mockImplementation(() => ({
    provider: null,
    setProvider: jest.fn(),
    cloudProviders: []
  }))
}));

const ShareMapUrlModal = ShareMapUrlModalFactory();

const DEFAULT_PROPS = {
  isProviderLoading: false,
  onExport: jest.fn(),
  providerError: null,
  successInfo: undefined,
  onUpdateImageSetting: jest.fn(),
  cleanupExportImage: jest.fn()
};

const mockShareableProvider = () => {
  const mapProvider = {
    name: 'test provider',
    icon: jest.fn(),
    getManagementUrl: jest.fn().mockImplementation(() => 'provider.url'),
    listMaps: jest.fn().mockResolvedValue([]),
    hasSharingUrl: jest.fn().mockImplementation(() => true)
  };
  useCloudListProvider.mockImplementation(() => ({
    provider: mapProvider,
    setProvider: jest.fn(),
    cloudProviders: []
  }));
};

describe('ShareMapModal', () => {
  beforeEach(() => {
    useCloudListProvider.mockImplementation(() => ({
      provider: null,
      setProvider: jest.fn(),
      cloudProviders: []
    }));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  test('renders only list of providers', () => {
    const {getByText, queryByTestId} = renderWithTheme(<ShareMapUrlModal {...DEFAULT_PROPS} />);
    expect(getByText('modal.shareMap.title')).toBeInTheDocument();
    expect(queryByTestId(dataTestIds.providerShareMap)).toBeNull();
  });

  test('warns about access keys before a provider is selected', () => {
    const {getByText, queryByText, rerender} = renderWithTheme(
      <ShareMapUrlModal {...DEFAULT_PROPS} />
    );
    expect(queryByText('modal.exportMap.publish.exposedKeys')).not.toBeInTheDocument();

    rerender(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <ShareMapUrlModal {...DEFAULT_PROPS} exposedKeySources={['Roads', 'My style']} />
        </IntlProvider>
      </ThemeProvider>
    );
    expect(getByText(/access keys that will be public: Roads, My style/)).toBeInTheDocument();
    expect(DEFAULT_PROPS.onExport).not.toHaveBeenCalled();
  });

  test('waits for confirmation before uploading a map with access keys', () => {
    // The provider can already be selected, for example by saving the map
    mockShareableProvider();
    const {getByRole, rerender} = renderWithTheme(
      <ShareMapUrlModal {...DEFAULT_PROPS} exposedKeySources={['Roads']} />
    );
    expect(DEFAULT_PROPS.onExport).not.toHaveBeenCalled();

    fireEvent.click(getByRole('button', {name: 'Share'}));
    expect(DEFAULT_PROPS.onExport).toHaveBeenCalledTimes(1);
    expect(DEFAULT_PROPS.onExport.mock.calls[0][0].name).toBe('test provider');

    rerender(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <ShareMapUrlModal {...DEFAULT_PROPS} exposedKeySources={['Roads']} isProviderLoading />
        </IntlProvider>
      </ThemeProvider>
    );
    expect(getByRole('button', {name: 'Share'})).toBeDisabled();
    expect(DEFAULT_PROPS.onExport).toHaveBeenCalledTimes(1);
  });

  test('shows the result for a map with access keys only after confirmation', () => {
    // Left over from an earlier upload
    mockShareableProvider();
    const {getByRole, getByText, queryByText} = renderWithTheme(
      <ShareMapUrlModal
        {...DEFAULT_PROPS}
        exposedKeySources={['Roads']}
        providerError="timeout"
        successInfo={{shareUrl: 'http://example.com'}}
      />
    );
    expect(queryByText('Share Url')).not.toBeInTheDocument();
    expect(queryByText('timeout')).not.toBeInTheDocument();

    fireEvent.click(getByRole('button', {name: 'Share'}));
    expect(getByText('Share Url')).toBeInTheDocument();
    expect(getByText('timeout')).toBeInTheDocument();
  });

  test('asks whether to include layer API keys before uploading', () => {
    mockShareableProvider();
    const onChangeIncludeLayerApiKeys = jest.fn();
    const {getByRole} = renderWithTheme(
      <ShareMapUrlModal
        {...DEFAULT_PROPS}
        hasLayerApiKeys
        onChangeIncludeLayerApiKeys={onChangeIncludeLayerApiKeys}
      />
    );
    expect(DEFAULT_PROPS.onExport).not.toHaveBeenCalled();
    const checkbox = getByRole('checkbox');
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(onChangeIncludeLayerApiKeys).toHaveBeenCalledWith(true);

    fireEvent.click(getByRole('button', {name: 'Share'}));
    expect(DEFAULT_PROPS.onExport).toHaveBeenCalledTimes(1);
  });

  test('renders list of provider and sharing section', () => {
    const mapProvider = {
      name: 'test provider',
      icon: jest.fn(),
      getManagementUrl: jest.fn().mockImplementation(() => 'provider.url'),
      listMaps: jest.fn().mockResolvedValue([]),
      hasSharingUrl: jest.fn().mockImplementation(() => true)
    };
    useCloudListProvider.mockImplementation(() => ({
      provider: mapProvider,
      setProvider: jest.fn(),
      cloudProviders: []
    }));

    const {getByText, getByTestId} = renderWithTheme(<ShareMapUrlModal {...DEFAULT_PROPS} />);
    expect(getByText('modal.shareMap.title')).toBeInTheDocument();
    expect(getByTestId(dataTestIds.providerShareMap)).toBeInTheDocument();
  });

  test('renders loading when isLoading is set to true', () => {
    const mapProvider = {
      name: 'test provider',
      icon: jest.fn(),
      getManagementUrl: jest.fn().mockImplementation(() => 'provider.url'),
      listMaps: jest.fn().mockResolvedValue([]),
      hasSharingUrl: jest.fn().mockImplementation(() => true)
    };
    useCloudListProvider.mockImplementation(() => ({
      provider: mapProvider,
      setProvider: jest.fn(),
      cloudProviders: []
    }));

    const providerLoadingProps = {
      ...DEFAULT_PROPS,
      isProviderLoading: true
    };

    const {getByText} = renderWithTheme(<ShareMapUrlModal {...providerLoadingProps} />);
    expect(getByText('modal.statusPanel.mapUploading')).toBeInTheDocument();
  });

  test('calls onExport when provider is set correctly', () => {
    const mapProvider = {
      name: 'test provider',
      icon: jest.fn(),
      getManagementUrl: jest.fn().mockImplementation(() => 'provider.url'),
      listMaps: jest.fn().mockResolvedValue([]),
      hasSharingUrl: jest.fn().mockImplementation(() => true)
    };
    useCloudListProvider.mockImplementation(() => ({
      provider: mapProvider,
      setProvider: jest.fn(),
      cloudProviders: []
    }));

    renderWithTheme(<ShareMapUrlModal {...DEFAULT_PROPS} />);

    expect(DEFAULT_PROPS.onExport).toHaveBeenCalled();
  });

  test('calls onExport after provider was updated', () => {
    const {rerender} = renderWithTheme(<ShareMapUrlModal {...DEFAULT_PROPS} />);

    const mapProvider = {
      name: 'test provider',
      icon: jest.fn(),
      getManagementUrl: jest.fn().mockImplementation(() => 'provider.url'),
      listMaps: jest.fn().mockResolvedValue([]),
      hasSharingUrl: jest.fn().mockImplementation(() => true)
    };
    useCloudListProvider.mockImplementation(() => ({
      provider: mapProvider,
      setProvider: jest.fn(),
      cloudProviders: []
    }));

    act(() => {
      rerender(
        <ThemeProvider theme={theme}>
          <IntlProvider locale="en" messages={messages}>
            <ShareMapUrlModal {...DEFAULT_PROPS} />
          </IntlProvider>
        </ThemeProvider>
      );
    });

    expect(DEFAULT_PROPS.onExport).toHaveBeenCalled();
  });

  it('displays share URL when provided', () => {
    mockShareableProvider();
    const shareUrl = 'http://example.com';
    const {getByText} = renderWithTheme(
      <ShareMapUrlModal {...DEFAULT_PROPS} successInfo={{shareUrl}} />
    );
    expect(getByText('Share Url')).toBeInTheDocument();
  });

  it('renders errors', () => {
    mockShareableProvider();
    const {getByText} = renderWithTheme(
      <ShareMapUrlModal {...DEFAULT_PROPS} providerError="timeout" />
    );
    expect(getByText('timeout')).toBeInTheDocument();
  });
});
