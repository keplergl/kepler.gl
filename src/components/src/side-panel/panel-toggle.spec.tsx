// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {IntlProvider} from 'react-intl';

import {appInjector} from '@kepler.gl/components';
import {SIDEBAR_PANELS} from '@kepler.gl/constants';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

import PanelTabFactory from './panel-tab';
import PanelToggleFactory from './panel-toggle';

const PanelTab = appInjector.get(PanelTabFactory);
const PanelToggle = appInjector.get(PanelToggleFactory);

const panels = SIDEBAR_PANELS.map(panel => ({...panel, iconComponent: () => null}));

function renderPanelToggle(props = {}) {
  const togglePanel = jest.fn();
  renderWithTheme(
    <IntlWrapper>
      <PanelToggle panels={panels} activePanel="layer" togglePanel={togglePanel} {...props} />
    </IntlWrapper>
  );
  return {togglePanel};
}

describe('PanelToggle', () => {
  test('exposes each sidebar panel as a named button with its selection state', () => {
    renderPanelToggle();

    const buttons = screen.getAllByRole('button');
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual([
      'Layers',
      'Filters',
      'Interactions',
      'Base map'
    ]);

    expect(screen.getByRole('button', {name: 'Layers', pressed: true})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Filters', pressed: false})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Interactions', pressed: false})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Base map', pressed: false})).toBeTruthy();
  });

  test('selects a panel from the keyboard', async () => {
    const user = userEvent.setup();
    const {togglePanel} = renderPanelToggle();

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Layers'}));

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Filters'}));
    await user.keyboard('{Enter}');
    expect(togglePanel).toHaveBeenLastCalledWith('filter');

    await user.tab();
    await user.keyboard(' ');
    expect(togglePanel).toHaveBeenLastCalledWith('interaction');
  });

  test('passes the original tab div to custom click handlers for pointer, Enter and Space', async () => {
    const user = userEvent.setup();
    const targets: HTMLDivElement[] = [];
    const onClick = (event: React.MouseEvent<HTMLDivElement>) => {
      targets.push(event.currentTarget);
    };
    renderWithTheme(
      <IntlWrapper>
        <PanelTab panel={panels[0]} isActive onClick={onClick} />
      </IntlWrapper>
    );

    const tab = screen.getByRole('button', {name: 'Layers'});
    expect(tab.matches('div.side-panel__tab')).toBe(true);
    await user.click(tab);
    await user.keyboard('{Enter}[Space>]');
    expect(targets).toEqual([tab, tab]);
    await user.keyboard('[/Space]');
    expect(targets).toEqual([tab, tab, tab]);
  });

  test('cancels Space activation when focus leaves the tab before release', async () => {
    const user = userEvent.setup();
    const {togglePanel} = renderPanelToggle();
    await user.tab();
    await user.keyboard('[Space>]');
    await user.tab();
    await user.tab({shift: true});
    await user.keyboard('[/Space]');
    expect(togglePanel).not.toHaveBeenCalled();
  });

  test('uses one localized fallback for a custom panel and its tooltip', () => {
    const onError = jest.fn();
    const panel = {...panels[0], id: 'My custom panel', label: ''};
    renderWithTheme(
      <IntlProvider locale="es" messages={{}} onError={onError}>
        <PanelTab panel={panel} isActive={false} onClick={jest.fn()} />
      </IntlProvider>
    );

    const tab = screen.getByRole('button', {name: panel.id});
    const tooltip = document.getElementById(tab.dataset.for ?? '');
    expect(tooltip?.textContent).toContain(panel.id);
    expect(onError.mock.calls.map(([error]) => error.code)).toEqual(['MISSING_TRANSLATION']);
  });
});
