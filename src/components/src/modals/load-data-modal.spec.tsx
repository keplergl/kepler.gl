// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, waitFor} from '@testing-library/react';
import {MapView, WebMercatorViewport, type ControllerProps, type MapViewState} from '@deck.gl/core';
import {Timeline} from '@luma.gl/engine';
import {applyMiddleware, createStore} from 'redux';
import {IntlProvider} from 'react-intl';
import {Provider} from 'react-redux';

import {messages as demoMessages} from '../../../../examples/demo-app/src/constants/localization';
import {replaceLoadDataModal} from '../../../../examples/demo-app/src/factories/load-data-modal';

import {appInjector, LoadDataModalFactory, ModalContainerFactory, SidebarFactory} from '..';
import {
  clearStagedLoadedFiles,
  renameDataset,
  toggleModal,
  updateMap,
  updateVisData
} from '@kepler.gl/actions';
import {ADD_DATA_ID} from '@kepler.gl/constants';
import {keplerGlReducerCore} from '@kepler.gl/reducers';
import {taskMiddleware} from '@kepler.gl/tasks';
import type {Datasets} from '@kepler.gl/table';
import {getApplicationConfig, initApplicationConfig, onViewPortChange} from '@kepler.gl/utils';
import {messages} from '@kepler.gl/localization';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

// The real demo factory wires these unrelated actions for other tabs. Their file
// loaders aren't needed to exercise tab wiring or the Paste import pipeline.
jest.mock('../../../../examples/demo-app/src/actions', () => ({
  loadRemoteMap: jest.fn(),
  loadSample: jest.fn(),
  loadSampleConfigurations: jest.fn()
}));

const LoadDataModal = appInjector.get(LoadDataModalFactory);
const Sidebar = appInjector.get(SidebarFactory);
const first = '8928308280fffff';
const second = '8928308280bffff';

function renderModal(props?: Partial<React.ComponentProps<typeof LoadDataModal>>) {
  return renderWithTheme(
    <IntlProvider locale="en" messages={messages.en}>
      <LoadDataModal
        onFileUpload={jest.fn()}
        onLoadCloudMap={jest.fn()}
        onTilesetAdded={jest.fn()}
        fileLoading={false}
        fileFormatNames={[]}
        fileExtensions={[]}
        fileLoadingProgress={{}}
        isCloudMapLoading={false}
        loadFiles={{fileLoading: false}}
        {...props}
      />
    </IntlProvider>
  );
}

const [, DemoLoadDataModalFactory] = replaceLoadDataModal();
const DemoLoadDataModal = DemoLoadDataModalFactory(
  ...DemoLoadDataModalFactory.deps.map(factory => appInjector.get(factory))
);
const demoStore = createStore(() => ({
  demo: {
    app: {sampleMaps: [{id: 'example', label: 'Example map', size: 1, visible: true}]},
    keplerGl: {map: {uiState: {}}}
  }
}));

const modalVariants = [
  ['default', LoadDataModal],
  ['demo', DemoLoadDataModal]
] as const;

function renderAddDataDialog(
  LoadData: typeof LoadDataModal,
  withH3 = true,
  locale = 'en',
  store = createStore(keplerGlReducerCore, applyMiddleware(taskMiddleware)),
  sidebarWidth = 0
) {
  store.dispatch(toggleModal(ADD_DATA_ID));
  const addData = jest.fn((...args: Parameters<typeof updateVisData>) =>
    store.dispatch(updateVisData(...args))
  );
  const dependencies = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
    typeof ModalContainerFactory
  >;
  dependencies[3] = LoadData;
  // App chrome is not needed to exercise which import method/handler the dialog provides.
  dependencies[9] = (({children}: React.PropsWithChildren) =>
    children) as unknown as (typeof dependencies)[9];
  const ModalContainer = ModalContainerFactory(...dependencies);
  const state = store.getState();
  const root = document.body.appendChild(document.createElement('div'));
  root.className = 'kepler-gl';
  const view = renderWithTheme(
    <IntlProvider locale={locale} messages={{...messages[locale], ...demoMessages[locale]}}>
      <Provider store={demoStore}>
        <Sidebar isOpen={sidebarWidth > 0} width={sidebarWidth} shouldShowCollapseButton={false} />
        {React.createElement(ModalContainer, {
          ...state,
          visState: withH3
            ? state.visState
            : {
                ...state.visState,
                layerClasses: {...state.visState.layerClasses, hexagonId: undefined}
              },
          rootNode: root,
          visStateActions: {
            updateVisData: addData,
            clearStagedLoadedFiles: () => store.dispatch(clearStagedLoadedFiles())
          },
          uiStateActions: {toggleModal: id => store.dispatch(toggleModal(id))}
        } as React.ComponentProps<typeof ModalContainer>)}
      </Provider>
    </IntlProvider>,
    {container: root}
  );
  if (sidebarWidth) {
    // JSDOM has no layout. Model an embedded map offset by 120 px and scaled to 50%.
    const rect = root.getBoundingClientRect();
    const left = 120;
    jest.spyOn(root, 'getBoundingClientRect').mockReturnValue({
      ...rect,
      left,
      width: state.mapState.width / 2
    });
    jest.spyOn(root.querySelector('.side-bar__inner')!, 'getBoundingClientRect').mockReturnValue({
      ...rect,
      width: sidebarWidth / 2,
      right: left + sidebarWidth / 2
    });
  }
  return {store, addData, ...view};
}

test('short and full labels share the same import actions', () => {
  const {getByRole, getByText} = renderAddDataDialog(DemoLoadDataModal);
  for (const [full, short] of [
    ['Load Map using URL', 'Map'],
    ['Load from Storage', 'From Storage'],
    ['Try sample data', 'Samples']
  ]) {
    expect(getByText(short).parentElement).toBe(getByText(full).parentElement);
  }

  fireEvent.click(getByText('Map'));
  expect(getByRole('button', {name: 'Fetch'})).toBeInTheDocument();
  fireEvent.click(getByText('From Storage'));
  expect(getByText('No storage provider available')).toBeInTheDocument();
  fireEvent.click(getByText('Samples'));
  expect(getByText('Example map')).toBeInTheDocument();
});

test('the translated tab row allows wrapping and keeps Samples selectable', () => {
  const {getByText} = renderAddDataDialog(DemoLoadDataModal, true, 'es');
  const samples = getByText(demoMessages.es['sampleMapsTab.trySampleDataShort']);
  expect(samples.closest('.load-data-modal__tab__inner')).toHaveStyle({flexWrap: 'wrap'});
  fireEvent.click(samples);
  expect(getByText('Example map')).toBeInTheDocument();
});

type ControllerViewport = Pick<
  ControllerProps & MapViewState,
  'width' | 'height' | 'pitch' | 'minZoom' | 'maxZoom' | 'maxBounds'
>;

function createInitializedMapStore(viewport: ControllerViewport) {
  const store = createStore(keplerGlReducerCore, applyMiddleware(taskMiddleware));
  const {latitude, longitude, zoom} = store.getState().mapState;
  const updateCamera = jest.fn((camera, index) => store.dispatch(updateMap(camera, index)));
  const MapController = new MapView().ControllerType;
  type ControllerEventManager = ConstructorParameters<typeof MapController>[0]['eventManager'];
  // Initialization only registers gesture handlers. This test runs without a canvas.
  const events: Pick<ControllerEventManager, 'on' | 'off'> = {on: jest.fn(), off: jest.fn()};
  const controller = new MapController({
    eventManager: events as ControllerEventManager,
    timeline: new Timeline(),
    makeViewport: props => new WebMercatorViewport(props),
    onViewStateChange: ({viewState}) => onViewPortChange(viewState, updateCamera, undefined, true),
    onStateChange: jest.fn()
  });
  try {
    controller.setProps({id: 'map', x: 0, y: 0, latitude, longitude, zoom, ...viewport});
    expect(updateCamera).toHaveBeenCalled();
  } finally {
    controller.finalize();
  }
  return store;
}

test.each([0, 309, 500])(
  'pasting points after controller initialization clears the edges with sidebar width %s',
  async sidebarWidth => {
    const width = 1280;
    const height = 720;
    const store = createInitializedMapStore({width, height});
    const points: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1]
    ];
    const modal = renderAddDataDialog(LoadDataModal, true, 'en', store, sidebarWidth);
    fireEvent.click(modal.getByText('Paste'));
    fireEvent.change(modal.getByRole('textbox', {name: 'Paste data'}), {
      target: {
        value: `name,lat,lng,value\n${points
          .map(([lng, lat], index) => `P${index},${lat},${lng},${index + 1}`)
          .join('\n')}`
      }
    });
    fireEvent.click(modal.getByRole('button', {name: 'Add Data'}));

    await waitFor(() => {
      const {mapState, visState} = store.getState();
      expect(visState.layers).toHaveLength(1);
      const viewport = new WebMercatorViewport(mapState);
      if (!sidebarWidth) expect(mapState.longitude).toBeCloseTo(0.5);
      for (const point of points) {
        const [x, y] = viewport.project(point);
        expect(x).toBeGreaterThan(sidebarWidth + 16);
        expect(x).toBeLessThan(width - 16);
        expect(y).toBeGreaterThan(16);
        expect(y).toBeLessThan(height - 16);
      }
    });
  }
);

test('fitting tightly clustered pasted points preserves the zoom ceiling', async () => {
  const store = createStore(keplerGlReducerCore, applyMiddleware(taskMiddleware));
  store.dispatch(updateMap({width: 1280, height: 720, pitch: 0, bearing: 0}));
  const modal = renderAddDataDialog(LoadDataModal, true, 'en', store, 309);
  fireEvent.click(modal.getByText('Paste'));
  fireEvent.change(modal.getByRole('textbox', {name: 'Paste data'}), {
    target: {value: 'name,lat,lng,value\nA,0,0,1\nB,0.000001,0.000001,2'}
  });
  fireEvent.click(modal.getByRole('button', {name: 'Add Data'}));

  await waitFor(() => expect(store.getState().mapState.zoom).toBe(20));
  expect(store.getState().visState.layers).toHaveLength(1);
});

test.each([
  ['narrow viewport', {width: 410, height: 720}, 309],
  ['short viewport', {width: 1280, height: 60}, 0],
  ['pitched camera', {width: 1280, height: 720, pitch: 40}, 309],
  ['custom maximum zoom', {width: 1280, height: 720, maxZoom: 15}, 309],
  ['custom minimum zoom', {width: 1280, height: 720, minZoom: 3}, 309],
  [
    'custom bounds',
    {
      width: 1280,
      height: 720,
      maxBounds: [
        [-150, 0],
        [0, 70]
      ]
    },
    309
  ]
] satisfies [string, ControllerViewport, number][])(
  'preserves the existing fit with %s',
  (_, viewport, sidebarWidth) => {
    const store = createInitializedMapStore(viewport);
    const modal = renderAddDataDialog(LoadDataModal, true, 'en', store, sidebarWidth);
    fireEvent.click(modal.getByText('Paste'));
    fireEvent.change(modal.getByRole('textbox', {name: 'Paste data'}), {
      target: {value: 'name,lat,lng,value\nA,0,0,1\nB,1,1,2'}
    });
    fireEvent.click(modal.getByRole('button', {name: 'Add Data'}));
    expect(modal.addData.mock.calls[0][1]).toEqual({autoCreateLayers: true, centerMap: true});
  }
);

test('reopening Add Data assigns distinct default names to equally sized pastes', async () => {
  const store = createStore(keplerGlReducerCore, applyMiddleware(taskMiddleware));
  const paste = async (csv: string, expectedDatasets: number) => {
    const modal = renderAddDataDialog(LoadDataModal, true, 'en', store);
    fireEvent.click(modal.getByText('Paste'));
    fireEvent.change(modal.getByRole('textbox', {name: 'Paste data'}), {target: {value: csv}});
    fireEvent.click(modal.getByRole('button', {name: 'Add Data'}));
    await waitFor(() => {
      expect(Object.keys(store.getState().visState.datasets)).toHaveLength(expectedDatasets);
    });
    modal.unmount();
  };

  await paste('category,count\na,1\nb,2\nc,3', 1);
  await paste('group,total\nx,4\ny,5\nz,6', 2);
  const [firstId, secondId] = Object.keys(store.getState().visState.datasets);
  expect(store.getState().visState.datasets[firstId].label).toBe('Pasted CSV');
  expect(store.getState().visState.datasets[secondId].label).toBe('Pasted CSV 2');

  store.dispatch(renameDataset(secondId, 'Pasted CSV 3'));
  await paste('day,value\nMonday,7\nTuesday,8\nFriday,9', 3);
  await paste('name,age\nA,10\nB,11\nC,12', 4);
  expect(
    Object.values(store.getState().visState.datasets as Datasets).map(dataset => [
      dataset.label,
      dataset.dataContainer.numRows()
    ])
  ).toEqual([
    ['Pasted CSV', 3],
    ['Pasted CSV 3', 3],
    ['Pasted CSV 2', 3],
    ['Pasted CSV 4', 3]
  ]);
});

test.each(modalVariants)('%s Add Data validates the default Paste tab', async (_, LoadData) => {
  const {store, addData, getByRole, getByText, queryByRole} = renderAddDataDialog(LoadData);
  const tilesetTab = getByText('Tileset').closest('.load-data-modal__tab__item');
  const pasteTab = getByText('Paste').closest('.load-data-modal__tab__item');
  expect(tilesetTab?.nextElementSibling).toBe(pasteTab);
  fireEvent.click(getByText('Paste'));

  const input = getByRole('textbox', {name: 'Paste data'});
  const add = getByRole('button', {name: 'Add Data'});
  expect(add).toBeDisabled();

  // One malformed ID and one hex-shaped value that is not an H3 cell.
  fireEvent.change(input, {target: {value: `${first}, not-a-cell, fffffffffffffff`}});
  expect(getByRole('status')).toHaveTextContent('2 invalid H3 cell IDs');
  expect(getByRole('status')).toHaveTextContent('not-a-cell, fffffffffffffff');
  expect(add).toBeDisabled();
  fireEvent.submit(input.closest('form')!);
  expect(addData).not.toHaveBeenCalled();

  fireEvent.change(input, {target: {value: ' '.repeat(250_001)}});
  expect(getByRole('status')).toHaveTextContent('250,000');
  expect(add).toBeDisabled();

  fireEvent.change(input, {target: {value: `${first.toUpperCase()}, ${second}\r\n${first}`}});
  expect(queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(add);
  expect(addData).toHaveBeenCalledTimes(1);
  expect(store.getState().uiState.currentModal).toBeNull();
  await waitFor(() =>
    expect(store.getState().visState.layers).toEqual([
      expect.objectContaining({
        type: 'hexagonId',
        config: expect.objectContaining({
          columns: {hex_id: expect.objectContaining({value: 'hex_id', fieldIdx: 0})}
        })
      })
    ])
  );
  expect(store.getState().visState.layerData[0].data).toEqual([
    expect.objectContaining({id: first}),
    expect.objectContaining({id: second})
  ]);
});

test.each([
  {layerType: 'geojson', geometry: {type: 'Point', coordinates: [-122.42, 37.77]}},
  {
    layerType: 'trip',
    geometry: {
      type: 'LineString',
      coordinates: [
        [10, 20, 0, 1565577261],
        [11, 21, 0, 1565577321]
      ]
    }
  },
  {layerType: 'geojson', geometry: null}
])(
  'preserves unlocated rows when the companion geometry is $geometry',
  async ({geometry, layerType}) => {
    const pending = {type: 'Feature', id: 'pending', geometry: null, properties: {name: 'Pending'}};
    const located = {type: 'Feature', geometry, properties: {name: 'On map'}};
    const input = geometry ? {type: 'FeatureCollection', features: [pending, located]} : pending;
    const {getByText, getByRole, store} = renderAddDataDialog(LoadDataModal);
    const {longitude, latitude, zoom} = store.getState().mapState;
    fireEvent.click(getByText('Paste'));
    fireEvent.change(getByRole('textbox', {name: 'Paste data'}), {
      target: {value: JSON.stringify(input)}
    });
    fireEvent.click(getByRole('button', {name: 'Add Data'}));

    await waitFor(() => {
      const {datasets, layers, layerData} = store.getState().visState;
      const [dataset] = Object.values(datasets as Datasets);
      expect(dataset.dataContainer.numRows()).toBe(geometry ? 2 : 1);
      expect(dataset.dataContainer.rowAsArray(0)).toEqual([pending, 'Pending']);
      if (geometry) {
        const index = layers.findIndex(layer => layer.type === layerType);
        expect(layerData[index]?.data).toEqual([
          expect.objectContaining({properties: {name: 'On map', index: 1}})
        ]);
      } else {
        expect(store.getState().mapState).toMatchObject({longitude, latitude, zoom});
      }
    });
  }
);

test.each(modalVariants)(
  '%s Add Data imports CSV and GeoJSON using their existing processors',
  async (_, LoadData) => {
    const cases = [
      {
        input: 'longitude,latitude,name\n-122.42,37.77,"A, B"\n',
        rejected: 'longitude,,name\n-122.42,37.77,x',
        error: 'Enter CSV with column headers',
        label: 'Pasted CSV',
        layer: 'point',
        field: 'name',
        value: 'A, B'
      },
      {
        input: JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {type: 'Point', coordinates: [-122.42, 37.77]},
              properties: {name: 'Test place'}
            }
          ]
        }),
        rejected: '{"type":"FeatureCollection","features":[]}',
        error: 'Enter valid GeoJSON',
        label: 'Pasted GeoJSON',
        layer: 'geojson',
        field: 'name',
        value: 'Test place'
      }
    ];
    for (const item of cases) {
      const result = renderAddDataDialog(LoadData);
      fireEvent.click(result.getByText('Paste'));
      const formatHelp: HTMLElement = result.getByText(/Supported formats:/);
      expect(formatHelp).toHaveTextContent('Supported formats: GeoJSON, CSV with headers, and H3');
      expect(Array.from(formatHelp.querySelectorAll('strong'), item => item.textContent)).toEqual([
        'GeoJSON',
        'CSV',
        'H3 cell IDs'
      ]);
      const input = result.getByRole('textbox', {name: 'Paste data'});
      const add = result.getByRole('button', {name: 'Add Data'});
      fireEvent.change(input, {target: {value: item.rejected}});
      fireEvent.click(add);
      expect(result.getByRole('status')).toHaveTextContent(item.error);
      expect(result.addData).not.toHaveBeenCalled();
      fireEvent.change(input, {target: {value: item.input}});
      fireEvent.click(add);
      await waitFor(() => {
        const state = result.store.getState();
        const [dataset] = Object.values(state.visState.datasets as Datasets);
        expect(dataset.label).toBe(item.label);
        expect(
          dataset.dataContainer.valueAt(
            0,
            dataset.fields.findIndex(field => field.name === item.field)
          )
        ).toBe(item.value);
        expect(state.visState.layers.some(layer => layer.type === item.layer)).toBe(true);
      });
      result.unmount();
    }
  }
);

test.each(modalVariants)(
  '%s Add Data can explicitly hide or enable Paste without affecting file imports',
  (_, LoadData) => {
    const {supportPaste} = getApplicationConfig();
    try {
      initApplicationConfig({supportPaste: false});
      const disabled = renderAddDataDialog(LoadData);
      expect(disabled.queryByText('Paste')).not.toBeInTheDocument();
      expect(disabled.queryByRole('textbox', {name: 'Paste data'})).not.toBeInTheDocument();
      expect(disabled.getByText('Load Files')).toBeInTheDocument();
      expect(disabled.container.querySelector('.file-uploader')).toBeInTheDocument();
      expect(disabled.addData).not.toHaveBeenCalled();
      disabled.unmount();

      initApplicationConfig({supportPaste: true});
      const enabled = renderAddDataDialog(LoadData);
      fireEvent.click(enabled.getByText('Paste'));
      expect(enabled.getByRole('textbox', {name: 'Paste data'})).toBeInTheDocument();
    } finally {
      initApplicationConfig({supportPaste});
    }
  }
);

test.each(modalVariants)('%s Paste still imports CSV when H3 is not registered', (_, LoadData) => {
  const modal = renderAddDataDialog(LoadData, false);
  fireEvent.click(modal.getByText('Paste'));
  expect(modal.getByText(/Supported formats:/)).not.toHaveTextContent('H3 cell IDs');
  const input = modal.getByRole('textbox', {name: 'Paste data'});
  const add = modal.getByRole('button', {name: 'Add Data'});
  fireEvent.change(input, {target: {value: first}});
  expect(add).toBeDisabled();
  expect(modal.getByRole('status')).toHaveTextContent('H3 cell ID lists are not enabled');
  expect(modal.addData).not.toHaveBeenCalled();

  fireEvent.change(input, {target: {value: 'longitude,latitude\n-122.42,37.77'}});
  fireEvent.click(add);
  expect(modal.addData).toHaveBeenCalledTimes(1);
});

test('Paste is not offered when replacing another dataset or when no paste handler is provided', () => {
  const replacement = renderModal({replaceDatasetId: 'existing', onAddPastedData: jest.fn()});
  expect(replacement.queryByText('Paste')).not.toBeInTheDocument();
  replacement.unmount();

  expect(renderModal().queryByText('Paste')).not.toBeInTheDocument();
});
