// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent} from '@testing-library/react';
import {EDITOR_MODES} from '@kepler.gl/constants';
import {INITIAL_VIS_STATE} from '@kepler.gl/reducers';
import {renderWithTheme} from 'test/helpers/component-jest-utils';
import MapDrawPanelFactory from './map-draw-panel';
import MapControlTooltipFactory from './map-control-tooltip';
import MapControlToolbarFactory from './map-control-toolbar';

const MapDrawPanel = MapDrawPanelFactory(MapControlTooltipFactory(), MapControlToolbarFactory());

function setup(mode = EDITOR_MODES.DRAW_RECTANGLE) {
  const onSetEditorMode = jest.fn();
  // actionIcons is optional at runtime and falls back to the default icons.
  const props: any = {
    editor: {...INITIAL_VIS_STATE.editor, mode},
    mapControls: {mapDraw: {show: true, active: true}},
    onToggleMapControl: jest.fn(),
    onSetEditorMode,
    onToggleEditorVisibility: jest.fn()
  };
  const result = renderWithTheme(<MapDrawPanel {...props} />);
  return {...result, onSetEditorMode};
}

test('the Lasso tool switches the editor to lasso drawing', () => {
  const {container, onSetEditorMode} = setup();
  const lasso = container.querySelector('.draw-lasso');
  expect(lasso).toHaveTextContent('toolbar.lasso');
  fireEvent.click(lasso as Element);
  expect(onSetEditorMode).toHaveBeenCalledWith(EDITOR_MODES.DRAW_LASSO);
});
