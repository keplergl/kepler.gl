// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react';
import {createStore} from 'redux';
import {Provider} from 'react-redux';
import {appInjector, KeplerGlFactory, SidePanelFactory} from '@kepler.gl/components';
import {groupLayerEdit, keplerGlReducerCore} from '@kepler.gl/reducers';
import {KeplerGlLayers, type Layer} from '@kepler.gl/layers';
import {KeplerTable} from '@kepler.gl/table';
import {
  addFilter,
  layerConfigChange,
  layerVisConfigChange,
  setFilter,
  toggleModal,
  toggleSidePanel,
  updateMap
} from '@kepler.gl/actions';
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

async function renderEditor(editedLayer?: Layer, Editor = MapEditor) {
  const dataset = new KeplerTable({info: {id: 'places', label: 'Places'}, color: [0, 0, 0]});
  const fields = ['lat', 'lng'].map((name, fieldIdx) => ({
    name,
    displayName: name,
    type: 'real',
    fieldIdx,
    format: ''
  }));
  await dataset.importData({
    data: {
      fields,
      rows: [
        [40, -70],
        [50, -60]
      ]
    }
  });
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
      <Editor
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

test('one opacity drag can be undone and redone with keyboard shortcuts without moving the camera', async () => {
  const {root, toolbar, store, layer} = await renderEditor();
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
  expect(within(toolbar).queryByRole('button', {name: /undo|redo/i})).toBeNull();
  expect(fireEvent.keyDown(root, {key: 'Z', ctrlKey: true, shiftKey: true})).toBe(true);
  expect(fireEvent.keyDown(root, {key: 'z', ctrlKey: true})).toBe(false);
  expect(layer.config.visConfig.opacity).toBe(0.8);
  expect(fireEvent.keyDown(root, {key: 'z', ctrlKey: true})).toBe(true);
  expect(fireEvent.keyDown(root, {key: 'y', ctrlKey: true})).toBe(true);
  expect(layer.config.visConfig.opacity).toBe(0.8);
  expect(fireEvent.keyDown(root, {key: 'Z', ctrlKey: true, shiftKey: true})).toBe(false);
  expect(layer.config.visConfig.opacity).toBe(0.3);
  expect(fireEvent.keyDown(root, {key: 'z', metaKey: true})).toBe(false);
  expect(layer.config.visConfig.opacity).toBe(0.8);
  expect(fireEvent.keyDown(root, {key: 'Z', metaKey: true, shiftKey: true})).toBe(false);
  expect(layer.config.visConfig.opacity).toBe(0.3);
  expect(store.getState().mapState.longitude).toBe(42);
});

test('one filter slider drag is one undo step', async () => {
  const {root, store} = await renderEditor();
  act(() => {
    store.dispatch(addFilter('places'));
    store.dispatch(setFilter(0, 'name', 'lat'));
    store.dispatch(toggleSidePanel('filter'));
  });
  const value = () => store.getState().visState.filters[0].value;
  const original = value();
  const slider = root.querySelector('.filter-panel__filter .kg-slider')!;
  const handles = slider.querySelectorAll('.kg-range-slider__handle');
  Object.defineProperty(slider, 'offsetWidth', {value: 1000});
  const handle = handles[handles.length - 1];
  fireEvent.pointerDown(handle);
  fireEvent.mouseDown(handle, {clientX: 1000});
  fireEvent.mouseMove(document, {clientX: 800});
  const midway = value();
  fireEvent.mouseMove(document, {clientX: 500});
  fireEvent.pointerUp(document);
  fireEvent.mouseUp(document);
  const dragged = value();
  expect(midway).not.toEqual(original);
  expect(dragged).not.toEqual(midway);
  fireEvent.keyDown(root, {key: 'z', ctrlKey: true});
  expect(value()).toEqual(original);
  fireEvent.keyDown(root, {key: 'Z', ctrlKey: true, shiftKey: true});
  expect(value()).toEqual(dragged);
});

test('a focused rename stays grouped across host rerenders and separate from host edits', async () => {
  let refreshHost: React.DispatchWithoutAction;
  function Host(props: React.ComponentProps<typeof MapEditor>) {
    const [, refresh] = React.useReducer((count: number) => count + 1, 0);
    refreshHost = refresh;
    return <MapEditor {...props} dispatch={action => props.dispatch(action)} />;
  }
  const {root, layer, store} = await renderEditor(undefined, Host);
  const name = screen.getByDisplayValue('Points');
  fireEvent.focus(name);
  fireEvent.change(name, {target: {value: 'Ci'}});
  act(() => refreshHost());
  fireEvent.change(name, {target: {value: 'Cities'}});
  act(() => {
    store.dispatch(layerConfigChange(layer, {label: 'External name'}));
  });
  fireEvent.blur(name);
  fireEvent.focus(name);
  fireEvent.change(name, {target: {value: 'Station'}});
  fireEvent.change(name, {target: {value: 'Stations'}});
  fireEvent.blur(name);
  fireEvent.focus(name);
  fireEvent.change(name, {target: {value: 'Third rename'}});
  fireEvent.blur(name);
  for (const expected of ['Stations', 'External name', 'Cities', 'Points']) {
    fireEvent.keyDown(root, {key: 'z', ctrlKey: true});
    expect(layer.config.label).toBe(expected);
  }
});

test.each([
  ['strokeOpacity', KeplerGlLayers.GeojsonLayer],
  ['sourceOpacity', KeplerGlLayers.ArcLayer],
  ['targetOpacity', KeplerGlLayers.ArcLayer]
] as const)('keyboard shortcuts undo and redo grouped %s edits', async (property, LayerClass) => {
  const editedLayer: Layer = new LayerClass({id: 'edges', dataId: 'places', label: 'Edges'});
  const {root, store} = await renderEditor(editedLayer);
  const original = editedLayer.config.visConfig[property];
  act(() => {
    store.dispatch(layerConfigChange(editedLayer, {label: 'Routes'}));
    store.dispatch(
      groupLayerEdit(layerVisConfigChange(editedLayer, {[property]: 0.6}), {pointer: 'drag'})
    );
    store.dispatch(
      groupLayerEdit(layerVisConfigChange(editedLayer, {[property]: 0.2}), {pointer: 'drag'})
    );
  });
  fireEvent.keyDown(root, {key: 'z', ctrlKey: true});
  expect(editedLayer.config.visConfig[property]).toBe(original);
  expect(editedLayer.config.label).toBe('Routes');
  fireEvent.keyDown(root, {key: 'Z', ctrlKey: true, shiftKey: true});
  expect(editedLayer.config.visConfig[property]).toBe(0.2);
});

test('an open modal leaves undo available after it closes', async () => {
  const {root, store, layer} = await renderEditor();
  act(() => {
    store.dispatch(layerConfigChange(layer, {label: 'Stations'}));
    store.dispatch(toggleModal('addData'));
  });
  expect(fireEvent.keyDown(root, {key: 'z', ctrlKey: true})).toBe(true);
  expect(layer.config.label).toBe('Stations');
  act(() => {
    store.dispatch(toggleModal(null));
  });
  expect(fireEvent.keyDown(root, {key: 'z', ctrlKey: true})).toBe(false);
  expect(layer.config.label).toBe('Points');
});

test('disabled map shortcuts pass through and a mounted map can re-enable history', async () => {
  const previous = getApplicationConfig().enableUndoRedo;
  try {
    initApplicationConfig({enableUndoRedo: false});
    const {root, store, layer} = await renderEditor();

    const label = root.querySelector('.layer__title__editor')!;
    fireEvent.change(label, {target: {value: 'Stations'}});
    expect(layer.config.label).toBe('Stations');
    expect(store.getState().visState.layerEditHistory).toBeUndefined();
    fireEvent.pointerDown(root);
    expect(root).not.toHaveFocus();
    expect(fireEvent.keyDown(root, {key: 'z', ctrlKey: true})).toBe(true);
    expect(fireEvent.keyDown(root, {key: 'Z', metaKey: true, shiftKey: true})).toBe(true);
    expect(layer.config.label).toBe('Stations');

    initApplicationConfig({enableUndoRedo: true});
    act(() => {
      store.dispatch(updateMap({longitude: 42}));
    });
    fireEvent.focus(label);
    fireEvent.change(label, {target: {value: 'Ci'}});
    fireEvent.change(label, {target: {value: 'Cities'}});
    fireEvent.blur(label);
    expect(fireEvent.keyDown(root, {key: 'z', ctrlKey: true})).toBe(false);
    expect(layer.config.label).toBe('Stations');
  } finally {
    initApplicationConfig({enableUndoRedo: previous});
  }
});
