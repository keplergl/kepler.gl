// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {EDITOR_MODES} from '@kepler.gl/constants';
import type {Feature} from '@kepler.gl/types';
import {renderWithTheme} from 'test/helpers/component-jest-utils';
import {claimRulerDraft, releaseRulerDraft} from '../annotations/annotation-ruler-draft';
import EditorFactory from './editor';

const Editor = EditorFactory(() => null);
const selected: Feature = {
  type: 'Feature',
  id: 'selected-polygon',
  properties: {renderType: 'Polygon', isClosed: true},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0]
      ]
    ]
  }
};

function renderEditor() {
  const onDeleteFeature = jest.fn();
  const onSelect = jest.fn();
  renderWithTheme(
    <>
      <div id="default-deckgl-overlay-wrapper" tabIndex={0} data-testid="wrapper">
        <div className="deck-events-root" tabIndex={0} data-testid="map">
          <input aria-label="Map text" />
        </div>
      </div>
      <div className="deck-events-root" tabIndex={0} data-testid="unrelated-deck" />
      <Editor
        index={0}
        filters={[]}
        layers={[]}
        datasets={{}}
        editor={{selectedFeature: selected, mode: EDITOR_MODES.EDIT}}
        style={{}}
        onSelect={onSelect}
        onSetEditorMode={jest.fn()}
        onDeleteFeature={onDeleteFeature}
        onSetFeatureProperties={jest.fn()}
        onTogglePolygonFilter={jest.fn()}
      />
    </>
  );
  return {onDeleteFeature, onSelect};
}

const deleteKeys = [
  {key: 'Backspace', keyCode: 8},
  {key: 'Delete', keyCode: 46}
];

test.each(deleteKeys)('$key deletes the selected feature with deck.gl event-root focus', event => {
  const {onDeleteFeature} = renderEditor();
  const map = screen.getByTestId('map');
  map.focus();
  fireEvent.keyDown(map, event);
  expect(onDeleteFeature).toHaveBeenCalledWith(selected);
});

test.each(deleteKeys)('$key leaves the feature alone while typing or using another deck', event => {
  const {onDeleteFeature} = renderEditor();
  for (const target of [screen.getByRole('textbox'), screen.getByTestId('unrelated-deck')]) {
    target.focus();
    fireEvent.keyDown(target, event);
  }
  expect(onDeleteFeature).not.toHaveBeenCalled();
});

test('the legacy overlay wrapper still supports deletion', () => {
  const {onDeleteFeature} = renderEditor();
  const wrapper = screen.getByTestId('wrapper');
  wrapper.focus();
  fireEvent.keyDown(wrapper, deleteKeys[0]);
  expect(onDeleteFeature).toHaveBeenCalledWith(selected);
});

test('keys leave the selected feature alone until ruler drawing ends', () => {
  const {onDeleteFeature, onSelect} = renderEditor();
  const map = screen.getByTestId('map');
  const cancelDraft = jest.fn();
  map.focus();
  claimRulerDraft(cancelDraft);
  try {
    for (const event of [...deleteKeys, {key: 'Escape', keyCode: 27}]) {
      fireEvent.keyDown(map, event);
    }
    expect(onDeleteFeature).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  } finally {
    releaseRulerDraft(cancelDraft);
  }
  fireEvent.keyDown(map, deleteKeys[0]);
  expect(onDeleteFeature).toHaveBeenCalledWith(selected);
});
