// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {Provider} from 'react-redux';
import configureStore from 'redux-mock-store';
import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import PanelHeaderActionFactory from '../panel-header-action';
import LayerGroupHeaderFactory from './layer-group-header';

const LayerGroupHeader = LayerGroupHeaderFactory(PanelHeaderActionFactory());
const mockStore = configureStore();

function renderGroupHeader({
  isVisible = true,
  isLayerGroupContentOpen = true,
  layerOrder = [] as string[]
} = {}) {
  const updateLayerGroup = jest.fn();
  const removeLayerGroup = jest.fn();
  const onToggleLayerGroupContent = jest.fn();

  renderWithTheme(
    <Provider store={mockStore({})}>
      <IntlWrapper>
        <LayerGroupHeader
          layerGroup={{
            id: 'group-1',
            label: 'Transit',
            isVisible,
            layerOrder,
            isIncludedInLegend: true
          }}
          isLayerGroupContentOpen={isLayerGroupContentOpen}
          onToggleLayerGroupContent={onToggleLayerGroupContent}
          updateLayerGroup={updateLayerGroup}
          removeLayerGroup={removeLayerGroup}
        />
      </IntlWrapper>
    </Provider>
  );

  return {updateLayerGroup, removeLayerGroup, onToggleLayerGroupContent};
}

describe('LayerGroupHeader', () => {
  test('exposes group actions as named buttons with their state', () => {
    renderGroupHeader({isVisible: false, isLayerGroupContentOpen: true});

    expect(screen.getByRole('button', {name: 'Remove group Transit'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Show group Transit', pressed: false})).toBeTruthy();
    expect(
      screen
        .getByRole('button', {name: 'Show layers in group Transit'})
        .getAttribute('aria-expanded')
    ).toBe('true');
  });

  test('reflects visible and collapsed state', () => {
    renderGroupHeader({isVisible: true, isLayerGroupContentOpen: false});

    expect(screen.getByRole('button', {name: 'Show group Transit', pressed: true})).toBeTruthy();
    expect(
      screen
        .getByRole('button', {name: 'Show layers in group Transit'})
        .getAttribute('aria-expanded')
    ).toBe('false');
  });

  test('operates group actions from the keyboard', async () => {
    const user = userEvent.setup();
    const {updateLayerGroup, removeLayerGroup, onToggleLayerGroupContent} = renderGroupHeader();

    screen.getByRole('button', {name: 'Remove group Transit'}).focus();
    await user.keyboard('{Enter}');
    expect(removeLayerGroup).toHaveBeenCalledWith({id: 'group-1'});

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Show group Transit'}));
    await user.keyboard(' ');
    expect(updateLayerGroup).toHaveBeenCalledWith({id: 'group-1', options: {isVisible: false}});

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', {name: 'Show layers in group Transit'})
    );
    await user.keyboard('{Enter}');
    expect(onToggleLayerGroupContent).toHaveBeenCalledTimes(1);
  });
});
