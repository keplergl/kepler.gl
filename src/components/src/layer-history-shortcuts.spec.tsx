// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react';
import {createStore} from 'redux';
import {Provider} from 'react-redux';
import {appInjector, KeplerGlFactory, SidePanelFactory} from '@kepler.gl/components';
import {keplerGlReducerCore} from '@kepler.gl/reducers';
import {KeplerGlLayers, type Layer} from '@kepler.gl/layers';
import {KeplerTable} from '@kepler.gl/table';
import {layerConfigChange, layerVisConfigChange, updateMap} from '@kepler.gl/actions';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

beforeAll(() => {
  window.IntersectionObserver = class {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
    takeRecords() {
      return [];
    }
    root = null;
    rootMargin = '';
    thresholds = [];
  };
});

const Empty = () => null;
const Children = ({children}: React.PropsWithChildren) => <>{children}</>;
const MapEditor = KeplerGlFactory(
  Empty,
  Empty,
  Empty,
  Children,
  Empty,
  appInjector.get(SidePanelFactory),
  Empty,
  Empty,
  Children
);

async function renderEditor(editedLayer?: Layer) {
  const dataset = new KeplerTable({info: {id: 'places', label: 'Places'}, color: [0, 0, 0]});
  const fields = ['lat', 'lng'].map((name, fieldIdx) => ({
    name,
    displayName: name,
    type: 'real',
    fieldIdx,
    format: ''
  }));
  await dataset.importData({data: {fields, rows: [[40, -70]]}});
  const layer =
    editedLayer ??
    new KeplerGlLayers.PointLayer({
      dataId: dataset.id,
      id: 'points',
      label: 'Points',
      isConfigActive: true,
      columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
    });
  layer.updateLayerVisConfig({opacity: 0.8});
  const initial = keplerGlReducerCore(undefined, {type: 'init'});
  const store = createStore(keplerGlReducerCore, {
    ...initial,
    uiState: {...initial.uiState, currentModal: null},
    visState: {
      ...initial.visState,
      datasets: {[dataset.id]: dataset},
      layers: [layer],
      layerData: [{}],
      layerOrder: [layer.id]
    }
  });
  const view = renderWithTheme(
    <Provider store={store}>
      <MapEditor
        id="places"
        selector={state => state}
        dispatch={store.dispatch}
        mapboxApiAccessToken="test"
      />
    </Provider>
  );
  const root = view.container.querySelector('.kepler-gl')!;
  const toolbar = root.querySelector('.layer-manager-header') as HTMLElement;
  return {root, toolbar, store, layer};
}

test('one opacity drag can be undone and redone from the panel or keyboard without moving the camera', async () => {
  const {root, toolbar, store, layer} = await renderEditor();
  const buttons = (name: string) => within(toolbar).getByRole('button', {name});
  expect(buttons('Undo')).toBeDisabled();
  const group = screen.getByText('Opacity based on').closest('.layer-config-group') as HTMLElement;
  const input = within(group).getByRole('spinbutton');
  const slider = input.closest('.kg-range-slider__slider')!.querySelector('.kg-slider')!;
  const handle = slider.querySelectorAll('.kg-range-slider__handle')[1];
  Object.defineProperty(slider, 'offsetWidth', {value: 1000});
  fireEvent.pointerDown(handle);
  fireEvent.mouseDown(handle, {clientX: 800});
  fireEvent.mouseMove(document, {clientX: 600});
  fireEvent.mouseMove(document, {clientX: 300});
  fireEvent.pointerUp(document);
  fireEvent.mouseUp(document);
  expect(layer.config.visConfig.opacity).toBe(0.3);
  act(() => {
    store.dispatch(updateMap({longitude: 42}));
  });
  expect(fireEvent.keyDown(input, {key: 'z', ctrlKey: true})).toBe(true);
  expect(layer.config.visConfig.opacity).toBe(0.3);
  fireEvent.click(buttons('Undo layer opacity change'));
  expect(layer.config.visConfig.opacity).toBe(0.8);
  expect(buttons('Undo')).toBeDisabled();
  fireEvent.keyDown(root, {key: 'Z', metaKey: true, shiftKey: true});
  expect(layer.config.visConfig.opacity).toBe(0.3);
  fireEvent.keyDown(root, {key: 'z', ctrlKey: true});
  fireEvent.click(buttons('Redo layer opacity change'));
  expect(layer.config.visConfig.opacity).toBe(0.3);
  fireEvent.keyDown(root, {key: 'z', metaKey: true});
  fireEvent.keyDown(root, {key: 'y', ctrlKey: true});
  expect(layer.config.visConfig.opacity).toBe(0.3);
  expect(store.getState().mapState.longitude).toBe(42);
});

test.each([
  ['strokeOpacity', KeplerGlLayers.GeojsonLayer],
  ['sourceOpacity', KeplerGlLayers.ArcLayer],
  ['targetOpacity', KeplerGlLayers.ArcLayer]
] as const)('the toolbar undoes and redoes grouped %s edits', async (property, LayerClass) => {
  const editedLayer: Layer = new LayerClass({id: 'edges', dataId: 'places', label: 'Edges'});
  const {toolbar, store} = await renderEditor(editedLayer);
  const original = editedLayer.config.visConfig[property];
  act(() => {
    store.dispatch(layerConfigChange(editedLayer, {label: 'Routes'}));
    store.dispatch(layerVisConfigChange(editedLayer, {[property]: 0.6}, 'drag'));
    store.dispatch(layerVisConfigChange(editedLayer, {[property]: 0.2}, 'drag'));
  });
  fireEvent.click(within(toolbar).getByRole('button', {name: 'Undo layer opacity change'}));
  expect(editedLayer.config.visConfig[property]).toBe(original);
  expect(editedLayer.config.label).toBe('Routes');
  fireEvent.click(within(toolbar).getByRole('button', {name: 'Redo layer opacity change'}));
  expect(editedLayer.config.visConfig[property]).toBe(0.2);
});

test('disabling layer history hides the controls and leaves map shortcuts to the host', async () => {
  const previous = getApplicationConfig().enableLayerEditHistory;
  try {
    initApplicationConfig({enableLayerEditHistory: false});
    const {root, toolbar, store, layer} = await renderEditor();
    expect(within(toolbar).queryByRole('button', {name: /undo|redo/i})).toBeNull();

    const label = root.querySelector('.layer__title__editor')!;
    fireEvent.change(label, {target: {value: 'Stations'}});
    expect(layer.config.label).toBe('Stations');
    expect(store.getState().visState.layerEditHistory).toBeUndefined();
    fireEvent.pointerDown(root);
    expect(root).not.toHaveFocus();
    expect(fireEvent.keyDown(root, {key: 'z', ctrlKey: true})).toBe(true);
    expect(fireEvent.keyDown(root, {key: 'Z', metaKey: true, shiftKey: true})).toBe(true);
    expect(layer.config.label).toBe('Stations');
  } finally {
    initApplicationConfig({enableLayerEditHistory: previous});
  }
});
