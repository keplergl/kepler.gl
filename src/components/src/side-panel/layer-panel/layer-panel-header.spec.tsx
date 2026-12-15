// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {IntlProvider} from 'react-intl';
import {messages} from '@kepler.gl/localization';

import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import PanelHeaderActionFactory from '../panel-header-action';
import LayerPanelHeaderFactory, {
  LayerPanelHeaderActionSectionFactory,
  LayerPanelHeaderProps,
  LayerTitleSectionFactory
} from './layer-panel-header';

const LayerPanelHeader = LayerPanelHeaderFactory(
  LayerTitleSectionFactory(),
  LayerPanelHeaderActionSectionFactory(PanelHeaderActionFactory())
);

const noop = jest.fn();

function renderHeader(
  overrides: Partial<
    Pick<
      LayerPanelHeaderProps,
      | 'allowDuplicate'
      | 'showJsonEditor'
      | 'showRemoveLayer'
      | 'hiddenByGroup'
      | 'isConfigActive'
      | 'isVisible'
      | 'onToggleVisibility'
    >
  > = {}
) {
  const onToggleEnableConfig = jest.fn();
  const onRemoveLayer = jest.fn();
  const onDuplicateLayer = jest.fn();
  const onZoomToLayer = jest.fn();
  const onToggleJsonEditor = jest.fn();
  const view = renderWithTheme(
    <IntlWrapper>
      <LayerPanelHeader
        layerId="taro"
        isVisible={true}
        isValid={true}
        isConfigActive={false}
        label="Taro"
        allowDuplicate={true}
        onToggleVisibility={noop}
        onUpdateLayerLabel={noop}
        onResetIsValid={noop}
        onToggleEnableConfig={onToggleEnableConfig}
        onRemoveLayer={onRemoveLayer}
        onDuplicateLayer={onDuplicateLayer}
        onZoomToLayer={onZoomToLayer}
        onToggleJsonEditor={onToggleJsonEditor}
        {...overrides}
      />
    </IntlWrapper>
  );

  return {
    ...view,
    onToggleEnableConfig,
    onRemoveLayer,
    onDuplicateLayer,
    onZoomToLayer,
    onToggleJsonEditor
  };
}

test.each([false, true])('exposes and activates layer settings (expanded: %s)', async expanded => {
  const user = userEvent.setup();
  const {getByRole, onToggleEnableConfig} = renderHeader({isConfigActive: expanded});
  const button = getByRole('button', {name: /layer settings/i, expanded});
  button.focus();
  await user.keyboard('{Enter}');
  expect(onToggleEnableConfig).toHaveBeenCalled();
});

function openOptions(container: HTMLElement) {
  fireEvent.click(container.querySelector('.layer__options-toggle svg') as SVGElement);
}

test.each(Object.keys(messages))('resolves the contour header type in locale %s', locale => {
  const LayerTitleSection = LayerTitleSectionFactory();
  const id = 'layer.type.contour';
  const translation = messages[locale][id];
  expect(translation).toEqual(expect.any(String));
  expect(translation).not.toBe(id);
  const view = renderWithTheme(
    <IntlProvider locale={locale === 'cn' ? 'zh-CN' : locale} messages={messages[locale]}>
      <LayerTitleSection
        layerId="contour-header"
        layerType="Contour"
        label="Sample scalar field"
        onUpdateLayerLabel={noop}
        onFocus={noop}
        onBlur={noop}
      />
    </IntlProvider>
  );
  expect(view.queryByText(id)).toBeNull();
  expect(view.getByText(translation)).toBeInTheDocument();
  expect(view.getByRole('textbox')).toHaveValue('Sample scalar field');
});

describe('LayerPanelHeader options menu', () => {
  test('keeps visibility and settings visible and moves other actions into the menu', () => {
    const {container, onZoomToLayer, onDuplicateLayer, onRemoveLayer, onToggleJsonEditor} =
      renderHeader({showJsonEditor: true});

    expect(container.querySelector('.layer__visibility-toggle')).not.toBeNull();
    expect(container.querySelector('.layer__enable-config')).not.toBeNull();
    expect(container.querySelector('.layer__options-toggle')).not.toBeNull();
    expect(document.querySelector('.layer__zoom-to-layer')).toBeNull();
    expect(document.querySelector('.layer__duplicate')).toBeNull();
    expect(document.querySelector('.layer__remove-layer')).toBeNull();
    expect(document.querySelector('.layer__json-editor')).toBeNull();

    openOptions(container);

    fireEvent.click(document.querySelector('.layer__zoom-to-layer') as HTMLButtonElement);
    expect(onZoomToLayer).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.layer-options-menu')).toBeNull();

    openOptions(container);
    fireEvent.click(document.querySelector('.layer__duplicate') as HTMLButtonElement);
    expect(onDuplicateLayer).toHaveBeenCalledTimes(1);

    openOptions(container);
    fireEvent.click(document.querySelector('.layer__json-editor') as HTMLButtonElement);
    expect(onToggleJsonEditor).toHaveBeenCalledTimes(1);

    openOptions(container);
    fireEvent.click(document.querySelector('.layer__remove-layer') as HTMLButtonElement);
    expect(onRemoveLayer).toHaveBeenCalledTimes(1);
  });

  test('does not toggle the layer configurator when opening the menu', () => {
    const {container, onToggleEnableConfig} = renderHeader();

    openOptions(container);
    expect(onToggleEnableConfig).not.toHaveBeenCalled();
    expect(document.querySelector('.layer__zoom-to-layer')).not.toBeNull();

    fireEvent.click(container.querySelector('.layer__title') as HTMLElement);
    expect(onToggleEnableConfig).toHaveBeenCalledTimes(1);
  });

  test('disables duplicate and hides optional actions', () => {
    const {container, onDuplicateLayer} = renderHeader({
      allowDuplicate: false,
      showJsonEditor: false,
      showRemoveLayer: false
    });

    openOptions(container);
    const duplicate = document.querySelector('.layer__duplicate') as HTMLButtonElement;
    expect(duplicate.disabled).toBe(true);
    fireEvent.click(duplicate);
    expect(onDuplicateLayer).not.toHaveBeenCalled();
    expect(document.querySelector('.layer__json-editor')).toBeNull();
    expect(document.querySelector('.layer__remove-layer')).toBeNull();
  });
});

test('an ungrouped layer keeps the eye icon as the visibility callback target', () => {
  const onToggleVisibility = jest.fn((event: React.MouseEvent) => event.currentTarget);
  const {container} = renderHeader({onToggleVisibility});
  const eye = container.querySelector('.layer__visibility-toggle svg') as SVGElement;
  fireEvent.click(eye);
  expect(onToggleVisibility).toHaveReturnedWith(eye);
});

test('clicking the hidden group eye or its tooltip target leaves layer visibility and settings alone', async () => {
  const user = userEvent.setup();
  const onToggleVisibility = jest.fn();
  const {getByRole, getByTitle, onToggleEnableConfig} = renderHeader({
    hiddenByGroup: true,
    isVisible: false,
    onToggleVisibility
  });
  const name = 'Show the layer group first';
  const eye = getByRole('button', {name, pressed: false});
  expect(eye).toBeDisabled();
  fireEvent.click(eye);
  const target = getByTitle(name);
  await user.hover(target);
  await user.click(target);
  expect(onToggleVisibility).not.toHaveBeenCalled();
  expect(onToggleEnableConfig).not.toHaveBeenCalled();
});
