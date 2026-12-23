// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {screen} from '@testing-library/react';
import {injectIntl} from 'react-intl';
import {visStateUpdaters} from '@kepler.gl/reducers';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import PanelHeaderActionFactory from '../panel-header-action';
import InteractionPanelFactory from './interaction-panel';

jest.mock('./tooltip-config', () => () => null);
jest.mock('./brush-config', () => () => null);
jest.mock('./geocoder-config', () => () => null);

type ConfigProps<I extends 0 | 1 | 2> = React.ComponentProps<
  Parameters<typeof InteractionPanelFactory>[I]['WrappedComponent']
>;
const InteractionPanel = InteractionPanelFactory(
  injectIntl<'intl', ConfigProps<0>>(() => null),
  injectIntl<'intl', ConfigProps<1>>(() => null),
  injectIntl<'intl', ConfigProps<2>>(() => null),
  PanelHeaderActionFactory()
);

const CustomTooltipIcon = () => <svg aria-label="Custom tooltip icon" />;

test('uses customized icons and retains defaults for other interactions', () => {
  const props = {
    datasets: {},
    onConfigChange: jest.fn(),
    setColumnDisplayFormat: jest.fn(),
    interactionConfigIcons: {tooltip: CustomTooltipIcon}
  };
  const configs = visStateUpdaters.defaultInteractionConfig;
  const {container} = renderWithTheme(
    <IntlWrapper>
      <InteractionPanel {...props} config={configs.tooltip} />
      <InteractionPanel {...props} config={configs.brush} />
      <InteractionPanel {...props} config={configs.geocoder} />
      <InteractionPanel {...props} config={configs.coordinate} />
    </IntlWrapper>
  );

  const icons = container.querySelectorAll('.interaction-panel__header__icon');
  expect(screen.getByLabelText('Custom tooltip icon')).toBeInTheDocument();
  expect(icons[0].querySelector('.data-ex-icons-messages')).not.toBeInTheDocument();
  expect(icons[1].querySelector('svg')).toBeInTheDocument();
  expect(icons[2].querySelector('svg')).toBeInTheDocument();
  expect(icons[3].querySelector('svg')).toBeInTheDocument();
});
