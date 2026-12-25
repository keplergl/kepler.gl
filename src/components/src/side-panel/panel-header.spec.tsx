// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {BUG_REPORT_LINK, USER_GUIDE_DOC} from '@kepler.gl/constants';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import {CustomPanelHeaderFactory} from '../../../../examples/demo-app/src/factories/panel-header';
import {Db} from '../common/icons';
import PanelHeaderFactory, {
  CloudStorageDropdownFactory,
  PanelAction,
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

test('a host panel header mixes stock actions with custom icons of different props', () => {
  const Header = PanelHeaderFactory<{badge: string} | {count: number}>(saveDropdown, cloudDropdown);
  const BadgeIcon = ({badge}: {badge: string}) => <svg aria-label={badge} role="img" />;
  const CountIcon = ({count}: {count: number}) => <svg aria-label={`${count} alerts`} role="img" />;
  const {container} = renderWithTheme(
    <IntlWrapper>
      <Header
        {...commonProps}
        actionItems={[
          {id: 'workspace', iconComponent: BadgeIcon, iconComponentProps: {badge: 'Workspace'}},
          {id: 'alerts', iconComponent: CountIcon, iconComponentProps: {count: 3}},
          {id: 'database', iconComponent: Db}
        ]}
      />
    </IntlWrapper>
  );
  expect(screen.getByRole('img', {name: 'Workspace'})).toBeInTheDocument();
  expect(screen.getByRole('img', {name: '3 alerts'})).toBeInTheDocument();
  expect(container.querySelector('#database-action svg')).toHaveAttribute('height', '18px');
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

test('the stock demo header extends the built-in actions and opens Share', () => {
  const Header = CustomPanelHeaderFactory(saveDropdown, cloudDropdown);
  const DemoHeader = () => {
    const [visibleDropdown, showExportDropdown] = React.useState<string | null>(null);
    return (
      <Header
        {...commonProps}
        visibleDropdown={visibleDropdown}
        showExportDropdown={showExportDropdown}
      />
    );
  };

  const {container} = renderWithTheme(
    <IntlWrapper>
      <DemoHeader />
    </IntlWrapper>
  );

  expect(container.querySelector('#bug-action a')).toHaveAttribute('href', BUG_REPORT_LINK);
  expect(container.querySelector('#docs-action a')).toHaveAttribute('href', USER_GUIDE_DOC);
  fireEvent.click(container.querySelector('#save-action')!);
  expect(screen.getByText('Export Image')).toBeVisible();
});

test('a panel action accepts optional props for a stock icon', () => {
  const {container} = renderWithTheme(
    <PanelAction
      item={{id: 'storage', iconComponent: Db, iconComponentProps: {height: '10px'}}}
      showExportDropdown={jest.fn()}
    />
  );
  expect(container.querySelector('#storage-action svg')).toHaveAttribute('height', '10px');
  expect(PanelAction.displayName).toBe('PanelAction');
});
