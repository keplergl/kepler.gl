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

function setup(mode = EDITOR_MODES.DRAW_RECTANGLE, mapControls = {}) {
  const onSetEditorMode = jest.fn();
  const onToggleMapControl = jest.fn();
  // actionIcons is optional at runtime and falls back to the default icons.
  const props: any = {
    editor: {...INITIAL_VIS_STATE.editor, mode},
    mapControls: {mapDraw: {show: true, active: true}, ...mapControls},
    onToggleMapControl,
    onSetEditorMode,
    onToggleEditorVisibility: jest.fn()
  };
  const result = renderWithTheme(<MapDrawPanel {...props} />);
  return {...result, onSetEditorMode, onToggleMapControl};
}

test('the Lasso tool switches the editor to lasso drawing', () => {
  const {container, onSetEditorMode} = setup();
  const lasso = container.querySelector('.draw-lasso');
  expect(lasso).toHaveTextContent('toolbar.lasso');
  fireEvent.click(lasso as Element);
  expect(onSetEditorMode).toHaveBeenCalledWith(EDITOR_MODES.DRAW_LASSO);
});

test('an open menu covers the draw toolbar and the draw button brings it back', () => {
  const {container, onSetEditorMode, onToggleMapControl} = setup(EDITOR_MODES.DRAW_POLYGON, {
    toggle3d: {show: true, active: true}
  });
  expect(container.querySelector('.draw-lasso')).toBeNull();

  fireEvent.click(container.querySelector('.map-draw') as Element);
  // Only the menu closes: drawing stays on with the same shape.
  expect(onToggleMapControl.mock.calls).toEqual([['toggle3d']]);
  expect(onSetEditorMode).not.toHaveBeenCalled();
});
