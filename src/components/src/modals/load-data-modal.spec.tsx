// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, waitFor, within} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {applyMiddleware, createStore} from 'redux';
import {IntlProvider} from 'react-intl';
import {Provider} from 'react-redux';

import {messages as demoMessages} from '../../../../examples/demo-app/src/constants/localization';
import {replaceLoadDataModal} from '../../../../examples/demo-app/src/factories/load-data-modal';

import {appInjector, LoadDataModalFactory, ModalContainerFactory} from '..';
import {
  clearStagedLoadedFiles,
  renameDataset,
  toggleModal,
  updateVisData
} from '@kepler.gl/actions';
import {ADD_DATA_ID} from '@kepler.gl/constants';
import {keplerGlReducerCore} from '@kepler.gl/reducers';
import {taskMiddleware} from '@kepler.gl/tasks';
import type {Datasets} from '@kepler.gl/table';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {messages} from '@kepler.gl/localization';
import {theme} from '@kepler.gl/styles';
import {renderWithTheme} from 'test/helpers/component-jest-utils';
import PasteData from './paste-data';

// The real demo factory wires these unrelated actions for other tabs. Their file
// loaders aren't needed to exercise tab wiring or the Paste import pipeline.
jest.mock('../../../../examples/demo-app/src/actions', () => ({
  loadRemoteMap: jest.fn(),
  loadSample: jest.fn(),
  loadSampleConfigurations: jest.fn()
}));

const LoadDataModal = appInjector.get(LoadDataModalFactory);
const first = '8928308280fffff';
const second = '8928308280bffff';

function modalElement(props?: Partial<React.ComponentProps<typeof LoadDataModal>>) {
  return (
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

function renderModal(props?: Partial<React.ComponentProps<typeof LoadDataModal>>) {
  return renderWithTheme(modalElement(props));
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
  store = createStore(keplerGlReducerCore, applyMiddleware(taskMiddleware))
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
  const view = renderWithTheme(
    <IntlProvider locale={locale} messages={{...messages[locale], ...demoMessages[locale]}}>
      <Provider store={demoStore}>
        {React.createElement(ModalContainer, {
          ...state,
          visState: withH3
            ? state.visState
            : {
                ...state.visState,
                layerClasses: {...state.visState.layerClasses, hexagonId: undefined}
              },
          rootNode: document.body,
          visStateActions: {
            updateVisData: addData,
            clearStagedLoadedFiles: () => store.dispatch(clearStagedLoadedFiles())
          },
          uiStateActions: {toggleModal: id => store.dispatch(toggleModal(id))}
        } as React.ComponentProps<typeof ModalContainer>)}
      </Provider>
    </IntlProvider>
  );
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
  expect(addData.mock.calls[0][1]).toMatchObject({centerMap: true, padding: 48});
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

test('warns about missing vector tile metadata but can add the tileset', async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  try {
    const onTilesetAdded = jest.fn();
    const {getByLabelText, getByRole, getByText, findByRole} = renderModal({onTilesetAdded});
    fireEvent.click(getByText('Tileset'));
    const add = getByRole('button', {name: 'Add Data'});
    expect(add).toBeDisabled();

    const tilesetDataUrl = 'https://example.com/roads/{z}/{x}/{y}.pbf';
    fireEvent.change(getByLabelText('Tileset URL'), {target: {value: tilesetDataUrl}});
    expect(await findByRole('status')).toHaveTextContent(
      'Metadata loading failed: Failed to fetch'
    );
    expect(add).toBeEnabled();
    fireEvent.click(add);
    await waitFor(() => expect(onTilesetAdded).toHaveBeenCalledTimes(1));
    expect(onTilesetAdded.mock.calls[0][0]).toMatchObject({metadata: {tilesetDataUrl}});
  } finally {
    global.fetch = originalFetch;
  }
});

describe('dropping an image on Load Files', () => {
  const image = (name = 'overlay.png', size?: number) => {
    const file = new File(['pixels'], name, {type: 'image/png'});
    if (size) Object.defineProperty(file, 'size', {value: size});
    return file;
  };
  const drop = (container: HTMLElement, files: File[]) =>
    fireEvent.change(container.querySelector('.upload-button-input') as HTMLInputElement, {
      target: {files}
    });

  test('opens Tilesets > Bitmap with a single image and adds it as a bitmap', async () => {
    const onFileUpload = jest.fn();
    const onTilesetAdded = jest.fn();
    const {container, getByLabelText, getByRole} = renderModal({onFileUpload, onTilesetAdded});

    drop(container, [image()]);

    await waitFor(() => expect(getByLabelText('Name')).toHaveValue('overlay'));
    expect(getByLabelText('Image source')).toBeDisabled();
    expect(onFileUpload).not.toHaveBeenCalled();
    const add = getByRole('button', {name: 'Add Data'});
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    await waitFor(() => expect(onTilesetAdded).toHaveBeenCalledTimes(1));
    expect(onTilesetAdded.mock.calls[0][0]).toMatchObject({
      name: 'overlay',
      type: 'bitmap',
      metadata: {isDataUri: true}
    });
  });

  const addFilesFirst = 'Add the other files first, then drop this image on its own';

  test('asks to add data files dropped with an image first, until nothing is left to add', () => {
    const onFileUpload = jest.fn();
    const csv = new File(['a,b\n1,2'], 'points.csv', {type: 'text/csv'});
    const props = {onFileUpload, fileExtensions: ['csv']};
    const loading = {loadId: 1, filesToLoad: [csv], fileCache: []} as any;
    // A stable wrapper keeps the uploader mounted across prop updates.
    const {container, getByText, queryByLabelText, rerender} = render(modalElement(props), {
      wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
    });

    drop(container, [csv, image()]);
    expect(onFileUpload).toHaveBeenCalledWith([csv]);
    expect(queryByLabelText('Image source')).not.toBeInTheDocument();

    rerender(modalElement({...props, fileLoading: loading}));
    expect(getByText(addFilesFirst)).toBeInTheDocument();
    rerender(modalElement({...props, stagedToAdd: [{info: {label: 'points'}, data: {}}]}));
    expect(getByText(addFilesFirst)).toBeInTheDocument();

    // The CSV failed to load, so the image can now be dropped on its own.
    rerender(modalElement(props));
    expect(getByText('Drop images one at a time to add them as a bitmap')).toBeInTheDocument();
  });

  test('asks for images one at a time when several are dropped, even with the same name', () => {
    const onFileUpload = jest.fn();
    const {container, getAllByText, queryByLabelText} = renderModal({onFileUpload});

    drop(container, [image('a.png'), image('a.png'), image('b.png')]);

    expect(getAllByText('Drop images one at a time to add them as a bitmap')).toHaveLength(3);
    expect(queryByLabelText('Image source')).not.toBeInTheDocument();
    expect(onFileUpload).not.toHaveBeenCalled();
  });

  test.each([
    ['files are staged', {stagedToAdd: [{info: {label: 'points'}, data: {}}]}],
    ['files are loading', {fileLoading: {loadId: 1, filesToLoad: [], fileCache: []} as any}]
  ])('keeps Load Files open and holds a single image while %s', (_, props) => {
    const onFileUpload = jest.fn();
    const {container, getByText, queryByLabelText} = renderModal({onFileUpload, ...props});

    drop(container, [image()]);

    expect(getByText(addFilesFirst)).toBeInTheDocument();
    expect(queryByLabelText('Image source')).not.toBeInTheDocument();
    expect(onFileUpload).not.toHaveBeenCalled();
  });

  test('marks an unsupported file named like an object key as unsupported', () => {
    const {container, getByText} = renderModal();

    drop(container, [new File(['x'], 'constructor', {type: 'application/octet-stream'})]);

    expect(getByText('Unsupported file type or format')).toBeInTheDocument();
  });

  test.each([
    ['a single image', [image()]],
    ['several images', [image('a.png'), image('b.png')]]
  ])('passes %s to apps that filter files themselves', (_, files) => {
    const onFileUpload = jest.fn();
    const {container, queryByLabelText, queryByText} = renderModal({
      onFileUpload,
      disableExtensionFilter: true
    });

    drop(container, files);

    expect(onFileUpload).toHaveBeenCalledWith(files);
    expect(queryByLabelText('Image source')).not.toBeInTheDocument();
    expect(queryByText(/one at a time|on its own/)).not.toBeInTheDocument();
  });

  test('does not bring back a cleared image after switching tile types', async () => {
    const {container, getByLabelText, getByRole, queryByRole} = renderModal();

    drop(container, [image()]);
    await waitFor(() => expect(getByLabelText('Image source')).toBeDisabled());
    fireEvent.click(getByRole('button', {name: 'Clear image'}));

    const types = within(container.querySelector('.tileset-type') as HTMLElement);
    fireEvent.click(types.getByText('Vector Tile'));
    fireEvent.click(types.getByText('Bitmap'));

    // Give the remounted form time to read a file, if it was handed one again.
    await expect(
      waitFor(() => expect(getByLabelText('Image source')).toBeDisabled(), {timeout: 300})
    ).rejects.toThrow();
    expect(getByLabelText('Image source')).toBeEnabled();
    expect(getByLabelText('Image source')).toHaveValue('');
    expect(queryByRole('button', {name: 'Clear image'})).not.toBeInTheDocument();
  });

  test('shows the Bitmap size error for an image over 10 MB', async () => {
    const {container, getByRole, findByRole} = renderModal();

    drop(container, [image('huge.png', 10 * 1024 * 1024 + 1)]);

    expect(await findByRole('alert')).toHaveTextContent('Image is too large (max 10MB).');
    expect(getByRole('button', {name: 'Add Data'})).toBeDisabled();
  });

  test.each(['replacing a dataset', 'the bitmap layer is disabled'])(
    'rejects images as unsupported when %s',
    reason => {
      const {enableBitmapLayer} = getApplicationConfig();
      if (reason === 'the bitmap layer is disabled') {
        initApplicationConfig({enableBitmapLayer: false});
      }
      try {
        const onFileUpload = jest.fn();
        const {container, getByText, queryByLabelText} = renderModal({
          onFileUpload,
          ...(reason === 'replacing a dataset' ? {replaceDatasetId: 'existing'} : {})
        });

        drop(container, [image()]);

        expect(getByText('Unsupported file type or format')).toBeInTheDocument();
        expect(queryByLabelText('Image source')).not.toBeInTheDocument();
        expect(onFileUpload).not.toHaveBeenCalled();
      } finally {
        initApplicationConfig({enableBitmapLayer});
      }
    }
  );
});

describe('Paste input', () => {
  function renderPaste(fileLoading: React.ComponentProps<typeof PasteData>['fileLoading'] = false) {
    const onAddPastedData = jest.fn();
    const view = renderWithTheme(
      <IntlProvider locale="en" messages={messages.en}>
        <PasteData onAddPastedData={onAddPastedData} fileLoading={fileLoading} />
      </IntlProvider>
    );
    const input = view.getByRole('textbox', {name: 'Paste data'});
    const paste = (value: string) => fireEvent.change(input, {target: {value}});
    const add = () => fireEvent.submit(input.closest('form')!);
    return {...view, onAddPastedData, paste, add};
  }

  test.each([
    ['an H3 column heading', 'hex_id', `hex_id\n${first}\n${second}`],
    ['a plain word heading', 'name', 'name\nAlice\nBob']
  ])('reads a single column with %s as CSV, not as H3 IDs', (_, heading, csv) => {
    const {paste, add, onAddPastedData, queryByRole} = renderPaste();

    paste(csv);
    expect(queryByRole('status')).not.toBeInTheDocument();
    add();

    expect(onAddPastedData).toHaveBeenCalledTimes(1);
    const [{info, data}] = onAddPastedData.mock.calls[0];
    expect(info).toMatchObject({label: 'Pasted CSV', format: 'csv'});
    expect(data.fields.map(field => field.name)).toEqual([heading]);
    expect(data.rows).toHaveLength(2);
  });

  test('rejects CSV rows with more columns than the header, then clears the error on edit', () => {
    const {paste, add, onAddPastedData, getByRole, queryByRole} = renderPaste();

    paste('name,count\nA,1\nB,2,3');
    add();
    expect(onAddPastedData).not.toHaveBeenCalled();
    expect(getByRole('status')).toHaveTextContent('Enter CSV with column headers');
    expect(getByRole('textbox', {name: 'Paste data'})).toHaveAttribute('aria-invalid', 'true');

    paste('name,count\nA,1\nB,2');
    expect(queryByRole('status')).not.toBeInTheDocument();
    add();
    expect(onAddPastedData).toHaveBeenCalledTimes(1);
  });

  test('reports a single invalid H3 ID in the singular', () => {
    const {paste, getByRole} = renderPaste();

    paste('not-a-cell');

    expect(getByRole('status')).toHaveTextContent(/^1 invalid H3 cell ID: not-a-cell$/);
    expect(getByRole('button', {name: 'Add Data'})).toBeDisabled();
  });

  test('lists at most five invalid H3 examples and shortens long ones', () => {
    const {paste, getByRole} = renderPaste();
    const long = 'x'.repeat(45);

    paste([first, long, 'b1', 'b2', 'b3', 'b4', 'b5'].join(' '));

    expect(getByRole('status')).toHaveTextContent(
      `6 invalid H3 cell IDs: ${'x'.repeat(40)}…, b1, b2, b3, b4`
    );
  });

  test('does not add data while files are loading', () => {
    const {paste, add, onAddPastedData, getByRole} = renderPaste({
      loadId: 1,
      filesToLoad: [],
      fileCache: []
    } as any);

    paste('name,count\nA,1');
    expect(getByRole('button', {name: 'Add Data'})).toBeDisabled();
    add();

    expect(onAddPastedData).not.toHaveBeenCalled();
  });
});

describe('column types of a staged file', () => {
  const {IntersectionObserver} = window;
  beforeAll(() => {
    // The type menu loads long lists as they scroll, which jsdom can't observe.
    window.IntersectionObserver = jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn()
    })) as any;
  });
  afterAll(() => {
    window.IntersectionObserver = IntersectionObserver;
  });

  const stagedFile = (columnTypes = {}, typeOverride?: {invalidCount: number}) => ({
    info: {id: 'codes', label: 'codes.csv', format: 'row'},
    data: {
      fields: [
        {name: 'zip', type: typeOverride ? 'string' : 'integer', typeOverride},
        {name: 'day', type: 'date'}
      ],
      rows: [[1234, '2020-01-01']]
    },
    columnTypes: {
      source: {file: new File([''], 'codes.csv')},
      detected: {zip: 'integer', day: 'date'},
      samples: {zip: ['01234'], day: ['2020-01-01']},
      ...columnTypes
    }
  });
  const typesToggle = {name: 'Change column types of codes.csv'};
  const typeSelector = (view: ReturnType<typeof renderModal>, column: string) =>
    view.getByText(column).parentElement!.parentElement!.querySelector('.item-selector')!;
  const chooseType = (view: ReturnType<typeof renderModal>, column: string, type: string) => {
    fireEvent.keyDown(typeSelector(view, column), {key: 'Enter'});
    // The current type is also shown outside the menu.
    fireEvent.click(view.getByText(type, {selector: '.list__item *'}));
  };

  test('sends only the chosen types', () => {
    const onChangeColumnTypes = jest.fn();
    const view = renderModal({onChangeColumnTypes, stagedToAdd: [stagedFile()]});
    const toggle = view.getByRole('button', typesToggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(view.queryByText('01234')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(view.getByText('01234')).toBeInTheDocument();
    const apply = view.getByRole('button', {name: 'Apply'});
    expect(apply).toBeDisabled();

    chooseType(view, 'zip', 'String');
    fireEvent.click(apply);
    expect(onChangeColumnTypes).toHaveBeenCalledWith('codes', {zip: 'string'});
    expect(view.queryByText('01234')).not.toBeInTheDocument();
  });

  test('applies the detected type again when it is picked, and keeps it chosen', () => {
    const onChangeColumnTypes = jest.fn();
    const file = stagedFile({detected: {zip: 'timestamp', day: 'date'}});
    file.data.fields[0].type = 'timestamp';
    const view = renderModal({onChangeColumnTypes, stagedToAdd: [file]});
    fireEvent.click(view.getByRole('button', typesToggle));
    chooseType(view, 'zip', 'Timestamp');
    fireEvent.click(view.getByRole('button', {name: 'Apply'}));
    expect(onChangeColumnTypes).toHaveBeenLastCalledWith('codes', {zip: 'timestamp'});
    view.unmount();

    // The file was read again with that choice.
    file.data.fields[0].typeOverride = {invalidCount: 1};
    const next = renderModal({onChangeColumnTypes, stagedToAdd: [file]});
    fireEvent.click(next.getByRole('button', typesToggle));
    chooseType(next, 'zip', 'Timestamp');
    expect(next.getByRole('button', {name: 'Apply'})).toBeDisabled();
    chooseType(next, 'day', 'String');
    fireEvent.click(next.getByRole('button', {name: 'Apply'}));
    expect(onChangeColumnTypes).toHaveBeenLastCalledWith('codes', {
      zip: 'timestamp',
      day: 'string'
    });
  });

  test('goes back to a detected type that can not be chosen', () => {
    const onChangeColumnTypes = jest.fn();
    const file = stagedFile({detected: {zip: 'h3', day: 'date'}}, {invalidCount: 0});
    const view = renderModal({onChangeColumnTypes, stagedToAdd: [file]});
    fireEvent.click(view.getByRole('button', typesToggle));
    chooseType(view, 'zip', 'H3');
    fireEvent.click(view.getByRole('button', {name: 'Apply'}));
    expect(onChangeColumnTypes).toHaveBeenCalledWith('codes', {});
  });

  test('names each type menu after its column and selected type', () => {
    const view = renderModal({onChangeColumnTypes: jest.fn(), stagedToAdd: [stagedFile()]});
    fireEvent.click(view.getByRole('button', typesToggle));
    expect(view.getByRole('button', {name: 'zip Integer'})).toBeInTheDocument();

    chooseType(view, 'zip', 'String');
    expect(view.getByRole('button', {name: 'zip String'})).toBeInTheDocument();
  });

  test('leaves a column named like an object member unchanged until it is edited', () => {
    const onChangeColumnTypes = jest.fn();
    const file = stagedFile({
      detected: {constructor: 'integer', day: 'date'},
      samples: {constructor: ['7'], day: []}
    });
    file.data.fields[0].name = 'constructor';
    const view = renderModal({onChangeColumnTypes, stagedToAdd: [file]});
    fireEvent.click(view.getByRole('button', typesToggle));
    expect(view.getByRole('button', {name: 'constructor Integer'})).toBeInTheDocument();
    expect(view.getByRole('button', {name: 'Apply'})).toBeDisabled();

    chooseType(view, 'day', 'Timestamp');
    fireEvent.click(view.getByRole('button', {name: 'Apply'}));
    expect(onChangeColumnTypes).toHaveBeenCalledWith('codes', {day: 'timestamp'});
  });

  test('Escape in the type menu does not reach the dialog, which would discard the files', () => {
    const view = renderModal({onChangeColumnTypes: jest.fn(), stagedToAdd: [stagedFile()]});
    fireEvent.click(view.getByRole('button', typesToggle));
    const selector = typeSelector(view, 'zip');
    fireEvent.keyDown(selector, {key: 'Enter'});
    const onKeyUp = jest.fn();
    document.addEventListener('keyup', onKeyUp);
    fireEvent.keyDown(view.getByText('String'), {key: 'Escape', keyCode: 27});
    fireEvent.keyUp(selector, {key: 'Escape', keyCode: 27});
    document.removeEventListener('keyup', onKeyUp);
    expect(onKeyUp).not.toHaveBeenCalled();
  });

  test('waits for the file to be parsed again before it can be added', () => {
    const view = renderModal({
      onChangeColumnTypes: jest.fn(),
      stagedToAdd: [stagedFile({requestId: 1})]
    });
    expect(view.getByRole('button', {name: 'Add Data'})).toBeDisabled();
    expect(view.queryByRole('button', typesToggle)).not.toBeInTheDocument();
  });

  test('warns about values that will be empty and still allows adding the file', () => {
    const view = renderModal({
      onChangeColumnTypes: jest.fn(),
      stagedToAdd: [stagedFile({}, {invalidCount: 3})]
    });
    expect(view.getByRole('status')).toHaveTextContent('3 values don’t fit their column type');
    expect(view.getByRole('button', {name: 'Add Data'})).toBeEnabled();
  });

  test('describes the newest file when the same name is dropped twice', () => {
    const view = renderModal({
      onChangeColumnTypes: jest.fn(),
      stagedToAdd: [
        stagedFile({}, {invalidCount: 3}),
        stagedFile({samples: {zip: ['05678'], day: []}})
      ]
    });
    expect(view.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(view.getByRole('button', typesToggle));
    expect(view.getByText('05678')).toBeInTheDocument();
    expect(view.queryByText('01234')).not.toBeInTheDocument();
  });

  test('shows no toggle for files without selectable types', () => {
    const {columnTypes: _columnTypes, ...file} = stagedFile();
    const view = renderModal({onChangeColumnTypes: jest.fn(), stagedToAdd: [file]});
    expect(view.queryByRole('button', typesToggle)).not.toBeInTheDocument();
  });
});
