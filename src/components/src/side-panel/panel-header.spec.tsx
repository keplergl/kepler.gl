// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import PanelHeaderFactory, {
  CloudStorageDropdownFactory,
  PanelHeaderDropdownFactory,
  SaveExportDropdownFactory
} from './panel-header';
import type {PanelHeaderActionItem} from '@kepler.gl/components';

const PanelHeaderDropdown = PanelHeaderDropdownFactory();
const saveDropdown = SaveExportDropdownFactory(PanelHeaderDropdown);
const cloudDropdown = CloudStorageDropdownFactory(PanelHeaderDropdown);
const EmptyLogo = () => null;
const callbacks = {
  onExportImage: jest.fn(),
  onExportData: jest.fn(),
  onExportMap: jest.fn(),
  onSaveAsToStorage: null,
  onSaveToStorage: null,
  onShareMap: null,
  showExportDropdown: jest.fn(),
  hideExportDropdown: jest.fn()
};

const commonProps = {
  appName: 'Kepler.gl',
  appWebsite: 'https://kepler.gl',
  version: '3.3',
  visibleDropdown: null,
  logoComponent: EmptyLogo,
  ...callbacks
};

test('a host panel header passes custom props to its action icon', () => {
  const Header = PanelHeaderFactory<{badge: string}>(saveDropdown, cloudDropdown);
  const BadgeIcon = ({badge, height}: {badge: string; height?: string}) => (
    <svg aria-label={badge} height={height} role="img" />
  );
  const action: PanelHeaderActionItem<{badge: string}> = {
    id: 'workspace',
    iconComponent: BadgeIcon,
    iconComponentProps: {badge: 'Workspace'},
    label: null
  };
  renderWithTheme(
    <IntlWrapper>
      <Header {...commonProps} actionItems={[action]} />
    </IntlWrapper>
  );
  expect(screen.getByRole('img', {name: 'Workspace'})).toBeInTheDocument();
});

test('a stock header shows the share action when the host supplies no actions', () => {
  const Header = PanelHeaderFactory(saveDropdown, cloudDropdown);
  renderWithTheme(
    <IntlWrapper>
      <Header {...commonProps} />
    </IntlWrapper>
  );
  expect(screen.getByText('Share')).toBeInTheDocument();
});
