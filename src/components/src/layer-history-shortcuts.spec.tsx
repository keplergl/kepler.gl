// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react';
import {DndContext as DndKitContext} from '@dnd-kit/core';
import {type AnyAction, createStore} from 'redux';
import {Provider} from 'react-redux';
import {
  appInjector,
  DndContextFactory,
  KeplerGlFactory,
  SidePanelFactory
} from '@kepler.gl/components';
import {groupLayerEdit, keplerGlReducer, keplerGlReducerCore} from '@kepler.gl/reducers';
import {KeplerGlLayers, type Layer} from '@kepler.gl/layers';
import {KeplerTable} from '@kepler.gl/table';
import {
  forwardTo,
  layerConfigChange,
  layerVisConfigChange,
  toggleModal,
  updateMap
} from '@kepler.gl/actions';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

jest.mock('@dnd-kit/core', () => ({
  ...jest.requireActual('@dnd-kit/core'),
  DndContext: jest.fn(({children}) => children)
}));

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
  const previous = getApplicationConfig().enableLayerEditHistory;
  try {
    initApplicationConfig({enableLayerEditHistory: false});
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

    initApplicationConfig({enableLayerEditHistory: true});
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
    initApplicationConfig({enableLayerEditHistory: previous});
  }
});

test.each([false, true])('keeps store-wide drag and drop with history enabled = %s', enabled => {
  const previous = getApplicationConfig().enableLayerEditHistory;
  try {
    initApplicationConfig({enableLayerEditHistory: enabled});
    const DragDropMap = KeplerGlFactory(
      Empty,
      Empty,
      Empty,
      Empty,
      Empty,
      Object.assign(React.memo(Empty), {defaultPanels: []}),
      Empty,
      Empty,
      appInjector.get(DndContextFactory)
    );
    const makeMap = () => {
      const initial = keplerGlReducerCore(undefined, {type: 'init'});
      const layers = ['a', 'b'].map(id => new KeplerGlLayers.PointLayer({id, dataId: 'places'}));
      return {
        ...initial,
        visState: {
          ...initial.visState,
          layers,
          layerOrder: ['a', 'b'],
          splitMaps: [{layers: {a: true}}, {layers: {a: false}}]
        }
      };
    };
    const maps = {first: makeMap(), second: makeMap()};
    const store = createStore<typeof maps, AnyAction>(keplerGlReducer, maps);
    renderWithTheme(
      <Provider store={store}>
        <DragDropMap
          id="first"
          selector={state => state.first}
          dispatch={forwardTo('first', store.dispatch)}
          mapboxApiAccessToken="test"
        />
      </Provider>
    );
    const rect = {top: 0, left: 0, right: 100, bottom: 100, width: 100, height: 100};
    const dropOn = (id: string, data: {type: string; index?: number}) => {
      const onDragEnd = jest.mocked(DndKitContext).mock.calls.at(-1)?.[0].onDragEnd;
      if (!onDragEnd) throw new Error('Expected a mounted drag-and-drop context');
      act(() =>
        onDragEnd({
          active: {
            id: 'a',
            data: {current: {type: 'layer'}},
            rect: {current: {initial: rect, translated: rect}}
          },
          over: {id, data: {current: data}, rect, disabled: false},
          activatorEvent: new Event('pointerdown'),
          collisions: [],
          delta: {x: 0, y: 0}
        })
      );
    };
    dropOn('b', {type: 'layer'});
    expect(store.getState().first.visState.layerOrder).toEqual(['b', 'a']);
    expect(store.getState().second.visState.layerOrder).toEqual(['b', 'a']);

    dropOn('map-1', {type: 'map', index: 1});
    expect(store.getState().first.visState.splitMaps[1].layers.a).toBe(true);
    expect(store.getState().second.visState.splitMaps[1].layers.a).toBe(true);
  } finally {
    initApplicationConfig({enableLayerEditHistory: previous});
  }
});
