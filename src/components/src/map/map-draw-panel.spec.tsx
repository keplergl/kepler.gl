// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {fireEvent} from '@testing-library/react';
import {EDITOR_MODES} from '@kepler.gl/constants';
import {INITIAL_UI_STATE, INITIAL_VIS_STATE, uiStateUpdaters} from '@kepler.gl/reducers';
import {renderWithTheme} from 'test/helpers/component-jest-utils';
import MapDrawPanelFactory from './map-draw-panel';
import MapControlTooltipFactory from './map-control-tooltip';
import MapControlToolbarFactory from './map-control-toolbar';
import SplitMapButtonFactory from './split-map-button';

const MapDrawPanel = MapDrawPanelFactory(MapControlTooltipFactory(), MapControlToolbarFactory());
const SplitMapButton = SplitMapButtonFactory(
  MapControlTooltipFactory(),
  MapControlToolbarFactory()
);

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

test('pressing the draw button while the split map menu is open keeps drawing on', () => {
  const onSetEditorMode = jest.fn();
  const Controls = () => {
    const [uiState, setUiState] = useState(INITIAL_UI_STATE);
    const props: any = {
      editor: {...INITIAL_VIS_STATE.editor, mode: EDITOR_MODES.DRAW_POLYGON},
      mapControls: uiState.mapControls,
      onSetEditorMode,
      onSetMapSplitMode: jest.fn(),
      onToggleMapControl: panelId =>
        setUiState(state =>
          uiStateUpdaters.toggleMapControlUpdater(state, {payload: {panelId, index: 0}})
        )
    };
    return (
      <>
        <SplitMapButton {...props} />
        <MapDrawPanel {...props} />
        <div className="outside" />
      </>
    );
  };
  const {container} = renderWithTheme(<Controls />);
  // The split map menu closes on an outside mousedown, which comes before the click.
  const press = selector => {
    const element = container.querySelector(selector) as Element;
    fireEvent.mouseDown(element);
    fireEvent.mouseUp(element);
    fireEvent.click(element);
  };
  const splitMenu = () => container.querySelector('.split-map-controls .toolbar-item');
  const drawToolbar = () => container.querySelector('.draw-lasso');

  press('.map-draw');
  expect(drawToolbar()).not.toBeNull();
  onSetEditorMode.mockClear();

  press('.split-map');
  expect(splitMenu()).not.toBeNull();
  expect(drawToolbar()).toBeNull();

  press('.map-draw');
  expect(splitMenu()).toBeNull();
  expect(drawToolbar()).not.toBeNull();
  expect(onSetEditorMode).not.toHaveBeenCalled();

  // Pressing anywhere else still closes the menu.
  press('.split-map');
  expect(splitMenu()).not.toBeNull();
  press('.outside');
  expect(splitMenu()).toBeNull();
});
