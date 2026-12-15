// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {INITIAL_MAP_STATE} from '@kepler.gl/reducers';
import {theme} from '@kepler.gl/styles';
import {ThemeProvider} from 'styled-components';
import {IntlWrapper} from 'test/helpers/component-jest-utils';

import {Legend} from '../common/icons';
import {MapControlButton} from '../common/styled-components';
import MapControlPanelFactory from './map-control-panel';
import MapControlTooltipFactory from './map-control-tooltip';
import MapLegendFactory, {LayerLegendHeaderFactory} from './map-legend';
import MapLegendPanelFactory from './map-legend-panel';

const MapLegendPanel = MapLegendPanelFactory(
  MapControlTooltipFactory(),
  MapControlPanelFactory(),
  MapLegendFactory(LayerLegendHeaderFactory(), () => null)
);
const wrappers = ({children}: React.PropsWithChildren) => (
  <ThemeProvider theme={theme}>
    <IntlWrapper>{children}</IntlWrapper>
  </ThemeProvider>
);

test('keeps the floating legend close control clear of the toolbar after resize', () => {
  const onToggleMapControl = jest.fn();
  const setMapControlSettings = jest.fn();
  const onToolbarClick = jest.fn();
  const settings = {
    position: {x: 10, y: 30, anchorX: 'right' as const, anchorY: 'bottom' as const},
    contentHeight: -1
  };
  const mapControls = {mapLegend: {show: true, active: true, settings}};
  const view = (width: number, height: number) => (
    <>
      <MapControlButton onClick={onToolbarClick}>Split map</MapControlButton>
      <MapLegendPanel
        theme={theme}
        layers={[]}
        scale={1}
        onToggleMapControl={onToggleMapControl}
        isExport={false}
        logoComponent={document.createElement('span')}
        actionIcons={{legend: Legend}}
        mapControls={mapControls}
        mapState={{...INITIAL_MAP_STATE, width, height}}
        className="map-legend"
        settings={settings}
        isSidePanelShown={false}
        activeSidePanel={null}
        setMapControlSettings={setMapControlSettings}
      />
    </>
  );

  const {rerender} = render(view(1200, 800), {wrapper: wrappers});
  const width = 1050;
  rerender(view(width, 300));

  const toolbar = screen.getByRole('button', {name: 'Split map'});
  const panel = screen
    .getByRole('button', {name: 'Move legend'})
    .closest<HTMLElement>('.draggable-legend')!;
  const close = panel.querySelector<HTMLElement>('.close-map-control-item')!;
  // JSDOM supplies the CSS values. Convert the right anchor into a viewport edge.
  const toolbarLeft =
    width - theme.mapControl.padding - parseFloat(getComputedStyle(toolbar).width);
  const legendRight = width - parseFloat(panel.style.right);
  expect(legendRight).toBeLessThanOrEqual(toolbarLeft);

  fireEvent.click(toolbar);
  fireEvent.click(close);
  expect(onToolbarClick).toHaveBeenCalledTimes(1);
  expect(onToggleMapControl).toHaveBeenCalledWith('mapLegend');
  expect(setMapControlSettings).not.toHaveBeenCalled();
});
