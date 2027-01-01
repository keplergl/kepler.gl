// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {IntlProvider} from 'react-intl';
import {ThemeProvider} from 'styled-components';
import {messages} from '@kepler.gl/localization';
import {theme} from '@kepler.gl/styles';

import FeaturePropertiesEditor from './feature-properties-editor';

// Use `wrapper` so providers survive `rerender`.
const Providers = ({children}: React.PropsWithChildren) => (
  <ThemeProvider theme={theme}>
    <IntlProvider locale="en" messages={messages.en}>
      {children}
    </IntlProvider>
  </ThemeProvider>
);

function makeFeature(id: string, properties: Record<string, unknown> = {}) {
  return {
    type: 'Feature',
    id,
    properties,
    geometry: {type: 'Point', coordinates: [0, 0]}
  } as any;
}

function renderEditor(feature = makeFeature('f1'), onSetFeatureProperties = jest.fn()) {
  const view = render(
    <FeaturePropertiesEditor
      selectedFeature={feature}
      onSetFeatureProperties={onSetFeatureProperties}
    />,
    {wrapper: Providers}
  );
  return {...view, onSetFeatureProperties};
}

const nameInputs = () => screen.getAllByPlaceholderText('Property') as HTMLInputElement[];
const valueInputs = () => screen.getAllByPlaceholderText('Value') as HTMLInputElement[];
const rowValues = () => nameInputs().map((input, i) => [input.value, valueInputs()[i].value]);

describe('FeaturePropertiesEditor', () => {
  test('lists user properties, hides editor internals and adds an empty row', () => {
    renderEditor(makeFeature('f1', {name: 'Park', area: 12, note: null, isClosed: true}));

    expect(rowValues()).toEqual([
      ['name', 'Park'],
      ['area', '12'],
      ['note', ''],
      ['', '']
    ]);
    expect(screen.getAllByRole('button', {name: 'Remove property'})).toHaveLength(3);
  });

  test('adds a row after a name is entered but saves it only once it has a value', () => {
    const {onSetFeatureProperties} = renderEditor(makeFeature('f1', {name: 'Park'}));

    fireEvent.change(nameInputs()[1], {target: {value: 'notes'}});
    fireEvent.blur(nameInputs()[1]);

    // A property without a value matches a missing one, so nothing is saved yet.
    expect(onSetFeatureProperties).not.toHaveBeenCalled();
    expect(rowValues()).toEqual([
      ['name', 'Park'],
      ['notes', ''],
      ['', '']
    ]);

    fireEvent.change(valueInputs()[1], {target: {value: 'Shady'}});
    expect(onSetFeatureProperties).toHaveBeenCalledWith(expect.objectContaining({id: 'f1'}), {
      name: 'Park',
      notes: 'Shady'
    });
  });

  test('saves value edits for a named row as they are typed', () => {
    const {onSetFeatureProperties} = renderEditor(makeFeature('f1', {name: 'Park'}));

    fireEvent.change(valueInputs()[0], {target: {value: 'Plaza'}});

    expect(onSetFeatureProperties).toHaveBeenLastCalledWith(expect.anything(), {name: 'Plaza'});
  });

  test('saves a renamed property when Enter is pressed', async () => {
    const user = userEvent.setup();
    const {onSetFeatureProperties} = renderEditor(makeFeature('f1', {name: 'Park'}));

    await user.clear(nameInputs()[0]);
    await user.type(nameInputs()[0], 'title');
    expect(onSetFeatureProperties).not.toHaveBeenCalled();

    await user.keyboard('{Enter}');

    expect(document.activeElement).not.toBe(nameInputs()[0]);
    expect(onSetFeatureProperties).toHaveBeenCalledWith(expect.anything(), {title: 'Park'});
  });

  test('trims property names before saving', () => {
    const {onSetFeatureProperties} = renderEditor();

    fireEvent.change(nameInputs()[0], {target: {value: '  kind  '}});
    fireEvent.change(valueInputs()[0], {target: {value: 'tree'}});

    expect(onSetFeatureProperties).toHaveBeenLastCalledWith(expect.anything(), {kind: 'tree'});
  });

  test.each([
    ['a reserved editor name', 'isClosed'],
    ['a blank name', '   ']
  ])('does not save a value under %s', (_, name) => {
    const {onSetFeatureProperties} = renderEditor();

    fireEvent.change(nameInputs()[0], {target: {value: name}});
    fireEvent.change(valueInputs()[0], {target: {value: 'yes'}});
    fireEvent.blur(valueInputs()[0]);

    expect(onSetFeatureProperties).not.toHaveBeenCalled();
  });

  test('does not save when a blur leaves the properties unchanged', () => {
    const {onSetFeatureProperties} = renderEditor(makeFeature('f1', {name: 'Park', area: 12}));

    fireEvent.blur(nameInputs()[0]);
    fireEvent.change(valueInputs()[1], {target: {value: '12'}});
    fireEvent.blur(valueInputs()[1]);

    expect(onSetFeatureProperties).not.toHaveBeenCalled();
  });

  test('removes properties and always keeps an empty row', () => {
    const {onSetFeatureProperties} = renderEditor(makeFeature('f1', {name: 'Park', area: 12}));

    fireEvent.click(screen.getAllByRole('button', {name: 'Remove property'})[0]);
    expect(onSetFeatureProperties).toHaveBeenLastCalledWith(expect.anything(), {area: '12'});
    expect(rowValues()).toEqual([
      ['area', '12'],
      ['', '']
    ]);

    fireEvent.click(screen.getByRole('button', {name: 'Remove property'}));
    expect(onSetFeatureProperties).toHaveBeenLastCalledWith(expect.anything(), {});
    expect(rowValues()).toEqual([['', '']]);
  });

  test('reloads rows when a different feature is selected but keeps edits for the same one', () => {
    const onSetFeatureProperties = jest.fn();
    const {rerender} = renderEditor(makeFeature('f1', {name: 'Park'}), onSetFeatureProperties);
    fireEvent.change(nameInputs()[1], {target: {value: 'draft'}});

    rerender(
      <FeaturePropertiesEditor
        selectedFeature={makeFeature('f1', {name: 'Park'})}
        onSetFeatureProperties={onSetFeatureProperties}
      />
    );
    expect(nameInputs()[1].value).toBe('draft');

    rerender(
      <FeaturePropertiesEditor
        selectedFeature={makeFeature('f2', {kind: 'tree'})}
        onSetFeatureProperties={onSetFeatureProperties}
      />
    );
    expect(rowValues()).toEqual([
      ['kind', 'tree'],
      ['', '']
    ]);
  });

  test('can be edited without a feature or handler', () => {
    render(<FeaturePropertiesEditor selectedFeature={null} />, {wrapper: Providers});

    fireEvent.change(nameInputs()[0], {target: {value: 'name'}});
    fireEvent.change(valueInputs()[0], {target: {value: 'Park'}});
    fireEvent.blur(valueInputs()[0]);

    expect(rowValues()).toEqual([
      ['name', 'Park'],
      ['', '']
    ]);
  });

  test('keeps clicks inside the editor from reaching the map', () => {
    const onParentClick = jest.fn();
    const onParentMouseDown = jest.fn();
    render(
      <div onClick={onParentClick} onMouseDown={onParentMouseDown}>
        <FeaturePropertiesEditor selectedFeature={makeFeature('f1')} />
      </div>,
      {wrapper: Providers}
    );

    fireEvent.mouseDown(nameInputs()[0]);
    fireEvent.click(nameInputs()[0]);

    expect(onParentMouseDown).not.toHaveBeenCalled();
    expect(onParentClick).not.toHaveBeenCalled();
  });
});
