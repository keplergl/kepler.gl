// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react';
import {PMTilesSource} from '@loaders.gl/pmtiles';

import {
  ADD_DATA_ID,
  ADD_MAP_STYLE_ID,
  ALL_FIELD_TYPES,
  DATA_TABLE_ID,
  DatasetType,
  DELETE_DATA_ID,
  EXPORT_DATA_ID,
  EXPORT_IMAGE_ID,
  EXPORT_MAP_FORMATS,
  EXPORT_MAP_ID,
  EXPORT_VIDEO_ID,
  FIELD_COLORS,
  FIELD_TYPE_DISPLAY,
  OVERWRITE_MAP_ID,
  SAVE_MAP_ID,
  SHARE_MAP_ID
} from '@kepler.gl/constants';
import {KeplerTable, parseVectorMetadata} from '@kepler.gl/table';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {
  INITIAL_MAP_STATE,
  INITIAL_UI_STATE,
  INITIAL_VIS_STATE,
  mergeFilters,
  setFilterUpdater
} from '@kepler.gl/reducers';
import KeplerGlSchema, {datasetSchema, visStateSchemaV1} from '@kepler.gl/schemas';
import {getDefaultFilter} from '@kepler.gl/utils';
import {createNewDataEntryMock} from 'test/helpers/table-utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';

// Break DatasetTag's package-index cycle when testing filter factories directly.
jest.mock('./side-panel/common/dataset-tag', () => () => () => null);

import ModalContainerFactory, {exportDataFromModal, ExportMapModalStyle} from './modal-container';
import ModalDialogFactory from './modals/modal-dialog';
import OverwriteMapModalFactory from './modals/overwrite-map-modal';
import NewFilterPanelFactory, {
  getSupportedFilterFields
} from './filters/filter-panels/new-filter-panel';
import FieldSelectorFactory, {FieldListItemFactoryFactory} from './common/field-selector';
import FieldTokenFactory from './common/field-token';

test.each([true, false, undefined])('video export follows camera playback enablement: %s', show => {
  const dependencies = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
    typeof ModalContainerFactory
  >;
  dependencies[7] = (({cameraAnimationEnabled}) =>
    React.createElement('div', {role: 'status'}, String(cameraAnimationEnabled))) as any;
  dependencies[9] = (({children}) => children) as any;
  const ModalContainer = ModalContainerFactory(...dependencies);
  renderWithTheme(
    React.createElement(ModalContainer, {
      rootNode: document.body,
      uiState: {
        ...INITIAL_UI_STATE,
        currentModal: EXPORT_VIDEO_ID,
        mapControls: {...INITIAL_UI_STATE.mapControls, cameraTour: {show}}
      },
      visState: INITIAL_VIS_STATE,
      visStateActions: {},
      uiStateActions: {toggleModal: jest.fn()}
    } as any)
  );
  expect(screen.getByRole('status')).toHaveTextContent(String(Boolean(show)));
});

test('passes a basemap callback to the video modal', () => {
  const transformRequest = (url: string) => ({url: `${url}?preview=1`});
  const dependencies = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
    typeof ModalContainerFactory
  >;
  dependencies[7] = (({transformRequest: request}) =>
    React.createElement(
      'div',
      {role: 'status'},
      request?.('https://example.com/style').url
    )) as (typeof dependencies)[7];
  dependencies[9] = (({children}) => children) as any;
  const ModalContainer = ModalContainerFactory(...dependencies);
  renderWithTheme(
    React.createElement(ModalContainer, {
      transformRequest,
      rootNode: document.body,
      uiState: {...INITIAL_UI_STATE, currentModal: EXPORT_VIDEO_ID},
      visState: INITIAL_VIS_STATE,
      visStateActions: {},
      uiStateActions: {toggleModal: jest.fn()}
    } as any)
  );
  expect(screen.getByRole('status')).toHaveTextContent('https://example.com/style?preview=1');
});

describe('tileset filter eligibility', () => {
  const originalObserver = window.IntersectionObserver;
  beforeAll(() => {
    window.IntersectionObserver = jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn()
    })) as unknown as typeof IntersectionObserver;
  });
  afterAll(() => {
    window.IntersectionObserver = originalObserver;
  });
  const url = 'https://example.com/features.pmtiles';
  const metadata = {
    tilejson: {
      layers: [
        {
          id: 'features',
          fields: [
            {name: 'category', type: 'utf8', values: ['歯科診療所', '病院', '診療所']},
            {name: 'beds', type: 'int', min: 0, max: 20},
            {name: 'ratio', type: 'float32', min: 0, max: 1},
            {name: 'active', type: 'boolean', values: [true, false]}
          ]
        }
      ]
    }
  };
  const features = [
    {category: '病院', beds: 10, ratio: 0.5, active: true},
    {category: '診療所', beds: 20, ratio: 1, active: true},
    {category: '病院', beds: 0, ratio: 0, active: false}
  ].map((properties, index) => ({
    type: 'Feature',
    geometry: {type: 'Point', coordinates: [index, 0]},
    properties
  }));
  const FieldSelector = FieldSelectorFactory(
    FieldListItemFactoryFactory(FieldTokenFactory(FIELD_TYPE_DISPLAY, FIELD_COLORS))
  );
  const NewFilterPanel = NewFilterPanelFactory(
    (({children}) => children) as any,
    (() => null) as any,
    FieldSelector
  );

  function importTileset(type = DatasetType.VECTOR_TILE) {
    const updateVisData = jest.fn();
    const dependencies = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
      typeof ModalContainerFactory
    >;
    dependencies[3] = (({onTilesetAdded}) =>
      React.createElement(
        'button',
        {
          onClick: () =>
            onTilesetAdded(
              {
                name: 'Features',
                type,
                metadata: {
                  remoteTileFormat: 'pmtiles',
                  tilesetDataUrl: url,
                  tilesetMetadataUrl: url
                }
              },
              parseVectorMetadata(metadata as any)
            )
        },
        'Add tileset'
      )) as any;
    dependencies[9] = (({children}) => children) as any;
    const ModalContainer = ModalContainerFactory(...dependencies);
    const view = renderWithTheme(
      React.createElement(ModalContainer, {
        rootNode: document.body,
        uiState: {currentModal: ADD_DATA_ID},
        visState: {...INITIAL_VIS_STATE, datasets: {}, layers: []},
        visStateActions: {updateVisData, clearStagedLoadedFiles: jest.fn()},
        uiStateActions: {toggleModal: jest.fn()}
      } as any)
    );
    fireEvent.click(screen.getByRole('button', {name: 'Add tileset'}));
    view.unmount();
    const payload = updateVisData.mock.calls[0][0];
    payload.info.id = 'tile-filters';
    return payload;
  }

  function filteredFeatures(state) {
    const layer = state.layers[0];
    const [tileLayer] = layer.renderLayer({
      data: state.layerData[0],
      gpuFilter: state.datasets['tile-filters'].gpuFilter,
      mapState: INITIAL_MAP_STATE,
      animationConfig: {},
      layerCallbacks: {},
      visible: true
    });
    const sublayer = layer.renderSubLayers({
      ...tileLayer.props,
      data: features,
      tile: {index: {z: 2}}
    });
    expect(sublayer.props.data).toBe(features);
    return features.flatMap((feature, index) =>
      sublayer.props.getFilterCategory(feature) === 1 &&
      sublayer.props.getFilterValue(feature).every((value, channel) => {
        const [min, max] = sublayer.props.filterRange[channel];
        return value >= min && value <= max;
      })
        ? [index]
        : []
    );
  }

  test('imports, selects and renders string filters, including after save/reload', async () => {
    const source = jest.spyOn(PMTilesSource, 'createDataSource').mockReturnValue({
      metadata: Promise.resolve(metadata),
      getTileData: async () => features
    } as any);
    try {
      const payload = importTileset();
      const datasets = await createNewDataEntryMock(payload);
      const layer = new KeplerGlLayers.VectorTileLayer({id: 'tiles', dataId: 'tile-filters'});
      let state = {
        ...INITIAL_VIS_STATE,
        schema: KeplerGlSchema,
        datasets,
        layers: [layer],
        layerData: [layer.formatLayerData(datasets, undefined, INITIAL_VIS_STATE.animationConfig)],
        filters: [getDefaultFilter({dataId: ['tile-filters']})]
      };
      const setFilter = (idx, prop, value) => {
        state = setFilterUpdater(state, {idx, prop, value}) as typeof state;
      };
      const view = renderWithTheme(
        React.createElement(NewFilterPanel, {
          datasets,
          allAvailableFields: datasets['tile-filters'].fields,
          filter: state.filters[0],
          idx: 0,
          setFilter,
          setFilterPlot: jest.fn(),
          removeFilter: jest.fn()
        })
      );
      fireEvent.keyDown(screen.getByRole('button'), {key: 'Enter'});
      fireEvent.click(screen.getByText('category'));
      view.unmount();
      expect(state.filters[0].type).toBe('multiSelect');
      expect(state.filters[0].value).toEqual([]);
      expect(state.filters[0].domain).toEqual(['歯科診療所', '病院', '診療所']);
      expect(filteredFeatures(state)).toEqual([0, 1, 2]);
      setFilter(0, 'value', ['病院']);
      expect(filteredFeatures(state)).toEqual([0, 2]);
      setFilter(0, 'value', []);
      expect(filteredFeatures(state)).toEqual([0, 1, 2]);
      expect(state.filters[0].domain).toEqual(['歯科診療所', '病院', '診療所']);
      setFilter(0, 'value', ['病院']);
      expect(filteredFeatures(state)).toEqual([0, 2]);

      const savedDataset = datasetSchema.v1.save(state.datasets['tile-filters']);
      const savedVisState = visStateSchemaV1.save(state).visState;
      const parsedVisState = visStateSchemaV1.load(
        JSON.parse(JSON.stringify(savedVisState))
      ).visState;
      if (!parsedVisState) {
        throw new Error('Failed to load saved vector-tile state');
      }
      const restored = await createNewDataEntryMock(
        datasetSchema.v1.load(JSON.parse(JSON.stringify(savedDataset)))
      );
      const restoredTable = restored['tile-filters'];
      expect(
        getSupportedFilterFields(restoredTable.supportedFilterTypes, restoredTable.fields).map(
          field => field.name
        )
      ).toContain('category');
      state = mergeFilters(
        {...state, datasets: restored, filters: []},
        parsedVisState.filters,
        true
      );
      state = {
        ...state,
        layerData: [
          state.layers[0].formatLayerData(state.datasets, undefined, state.animationConfig)
        ]
      };
      expect(state.filters[0].value).toEqual(['病院']);
      expect(state.filters[0].domain).toEqual(['歯科診療所', '病院', '診療所']);
      expect(filteredFeatures(state)).toEqual([0, 2]);

      // Rebinding through the same reducer preserves the existing numeric/boolean behavior.
      for (const [name, value, expected] of [
        ['beds', [1, 20], [0, 1]],
        ['ratio', [0.25, 0.75], [0]],
        ['active', [1, 1], [0, 1]],
        ['active', [0, 0], [2]]
      ]) {
        setFilter(0, 'name', name);
        setFilter(0, 'value', value);
        expect(state.filters[0].type).toBe('range');
        expect(filteredFeatures(state)).toEqual(expected);
      }
    } finally {
      source.mockRestore();
    }
  });

  test('only expands vector tiles, without enabling unsupported field types', () => {
    const fields = Object.values(ALL_FIELD_TYPES).map(type => ({name: type, type})) as any;
    const vector = importTileset();
    expect(getSupportedFilterFields(vector.supportedFilterTypes, fields).map(f => f.type)).toEqual([
      'boolean',
      'integer',
      'real',
      'string',
      'timestamp'
    ]);
    const raster = importTileset(DatasetType.RASTER_TILE);
    expect(getSupportedFilterFields(raster.supportedFilterTypes, fields).map(f => f.type)).toEqual([
      'boolean',
      'integer',
      'real'
    ]);
    const local = new KeplerTable({info: {id: 'local'}, color: [0, 0, 0]});
    expect(getSupportedFilterFields(local.supportedFilterTypes, fields)).toBe(fields);
  });
});

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return {promise, resolve, reject};
}

describe('exportDataFromModal', () => {
  test('closes the export modal after a successful export', async () => {
    const closeModal = jest.fn();
    await exportDataFromModal({
      exportData: () => Promise.resolve(),
      getCurrentModal: () => EXPORT_DATA_ID,
      closeModal,
      addNotification: jest.fn()
    });
    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  test('does not close a newer modal after export completes', async () => {
    const exportTask = deferred();
    const closeModal = jest.fn();
    let currentModal = EXPORT_DATA_ID;
    const completion = exportDataFromModal({
      exportData: () => exportTask.promise,
      getCurrentModal: () => currentModal,
      closeModal,
      addNotification: jest.fn()
    });

    currentModal = EXPORT_MAP_ID;
    exportTask.resolve();
    await completion;

    expect(closeModal).not.toHaveBeenCalled();
  });

  test('shows an error notification and leaves the modal open when export fails', async () => {
    const exportTask = deferred();
    const closeModal = jest.fn();
    const addNotification = jest.fn();
    const completion = exportDataFromModal({
      exportData: () => exportTask.promise,
      getCurrentModal: () => EXPORT_DATA_ID,
      closeModal,
      addNotification
    });

    exportTask.reject(new Error('Unsupported geometry'));
    await completion;

    expect(closeModal).not.toHaveBeenCalled();
    expect(addNotification).toHaveBeenCalledWith({
      id: 'EXPORT_DATA_ERROR_ID',
      type: 'error',
      topic: 'global',
      message: 'Failed to export data: Unsupported geometry'
    });
  });
});

describe('ExportMapModalStyle', () => {
  test('fits the dialog to its label and input columns', () => {
    const ModalDialog = ModalDialogFactory();
    const {unmount} = renderWithTheme(
      React.createElement(
        ModalDialog,
        {
          isOpen: true,
          footer: false,
          close: false,
          onConfirm: jest.fn(),
          onCancel: jest.fn(),
          cssStyle: ExportMapModalStyle,
          theme: {}
        },
        React.createElement('div', null, 'Export map')
      )
    );
    const wrapper = document.querySelector('.modal--wrapper') as HTMLElement;

    expect(wrapper).not.toBeNull();
    expect(getComputedStyle(wrapper).maxWidth).toBe('728px');

    unmount();
  });
});

describe('map export failures', () => {
  test('keeps cloud metadata as a draft until schema saving succeeds on retry', () => {
    const failure = new Error('Cannot export circular dataset values');
    const save = jest.fn((): object => {
      throw failure;
    });
    const draft = {title: 'Edited title', description: 'Draft'};
    const exportFileToCloud = jest.fn();
    const addNotification = jest.fn();
    const toggleModal = jest.fn();
    const setMapInfo = jest.fn();
    const dependencies = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
      typeof ModalContainerFactory
    >;
    dependencies[10] = (({onMapInfoDraft, onSetMapInfo, onConfirm}) =>
      React.createElement(
        'button',
        {
          onClick: () => {
            onMapInfoDraft(draft);
            onSetMapInfo(draft);
            onConfirm({name: 'test-provider'});
          }
        },
        'Save map'
      )) as any;
    dependencies[9] = (({children}) => children) as any;
    const ModalContainer = ModalContainerFactory(...dependencies);
    renderWithTheme(
      React.createElement(ModalContainer, {
        rootNode: document.body,
        uiState: {...INITIAL_UI_STATE, currentModal: SAVE_MAP_ID},
        visState: {
          ...INITIAL_VIS_STATE,
          schema: {save}
        },
        visStateActions: {setMapInfo},
        uiStateActions: {toggleModal, addNotification},
        providerActions: {exportFileToCloud},
        providerState: {}
      } as any)
    );
    fireEvent.click(screen.getByRole('button', {name: 'Save map'}));
    expect(exportFileToCloud).not.toHaveBeenCalled();
    expect(toggleModal).not.toHaveBeenCalled();
    expect(setMapInfo).not.toHaveBeenCalled();
    expect(addNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        topic: 'global',
        message: `Failed to export map: ${failure.message}`
      })
    );
    const saved = {datasets: [], config: {version: 'v1', config: {}}, info: draft};
    save.mockReturnValue(saved);
    fireEvent.click(screen.getByRole('button', {name: 'Save map'}));
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        visState: expect.objectContaining({mapInfo: expect.objectContaining(draft)})
      })
    );
    expect(setMapInfo).toHaveBeenCalledTimes(1);
    expect(setMapInfo).toHaveBeenCalledWith(draft);
    expect(exportFileToCloud).toHaveBeenCalledTimes(1);
    expect(exportFileToCloud).toHaveBeenCalledWith(
      expect.objectContaining({mapData: {map: saved, thumbnail: null}, closeModal: true})
    );
    expect(addNotification).toHaveBeenCalledTimes(1);
  });

  test('keeps the modal and title draft on failure, then closes after a successful retry', () => {
    const cycle: any = {};
    cycle.self = cycle;
    const save = jest.fn(() => cycle);
    const addNotification = jest.fn();
    const toggleModal = jest.fn();
    const setMapInfo = jest.fn();
    const download = jest.fn();
    Object.defineProperty(window.navigator, 'msSaveOrOpenBlob', {
      configurable: true,
      value: download
    });
    const dependencies = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
      typeof ModalContainerFactory
    >;
    dependencies[6] = (({onMapInfoDraft}) =>
      React.createElement(
        'button',
        {
          onClick: () => onMapInfoDraft({title: 'Edited title', description: 'Draft'})
        },
        'Edit title'
      )) as any;
    dependencies[9] = (({onConfirm, children}) =>
      React.createElement(
        'div',
        null,
        children,
        React.createElement('button', {onClick: onConfirm}, 'Export map')
      )) as any;
    const ModalContainer = ModalContainerFactory(...dependencies);
    renderWithTheme(
      React.createElement(ModalContainer, {
        rootNode: document.body,
        uiState: {
          ...INITIAL_UI_STATE,
          currentModal: EXPORT_MAP_ID,
          exportMap: {...INITIAL_UI_STATE.exportMap, format: 'json', json: {hasData: true}}
        },
        visState: {...INITIAL_VIS_STATE, schema: {getConfigToSave: () => ({}), save}},
        visStateActions: {setMapInfo},
        uiStateActions: {toggleModal, addNotification}
      } as any)
    );
    fireEvent.click(screen.getByRole('button', {name: 'Edit title'}));
    fireEvent.click(screen.getByRole('button', {name: 'Export map'}));
    expect(download).not.toHaveBeenCalled();
    expect(toggleModal).not.toHaveBeenCalled();
    expect(setMapInfo).not.toHaveBeenCalled();
    expect(addNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        topic: 'global',
        message: expect.stringContaining('Failed to export map:')
      })
    );
    save.mockReturnValue({datasets: [], config: {version: 'v1', config: {}}, info: {}});
    fireEvent.click(screen.getByRole('button', {name: 'Export map'}));
    expect(download).toHaveBeenCalledTimes(1);
    expect(setMapInfo).toHaveBeenCalledWith({title: 'Edited title', description: 'Draft'});
    expect(toggleModal).toHaveBeenCalledWith(null);
  });
});

describe('ModalContainer HTML publishing', () => {
  const save = jest.fn(() => ({datasets: [], config: {version: 'v1', config: {}}, info: {}}));
  const setMapInfo = jest.fn();
  const toggleModal = jest.fn();

  function renderExportModal(props = {}) {
    const dependencies = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
      typeof ModalContainerFactory
    >;
    let modalProps: any;
    dependencies[6] = (nextProps => {
      modalProps = nextProps;
      return null;
    }) as any;
    dependencies[9] = (({children}) => children) as any;
    const ModalContainer = ModalContainerFactory(...dependencies);
    renderWithTheme(
      React.createElement(ModalContainer, {
        rootNode: document.body,
        uiState: {...INITIAL_UI_STATE, currentModal: EXPORT_MAP_ID},
        visState: {...INITIAL_VIS_STATE, schema: {getConfigToSave: () => ({}), save}},
        visStateActions: {setMapInfo},
        uiStateActions: {toggleModal},
        ...props
      } as any)
    );
    return modalProps;
  }

  test('publishes the exported page with the draft map name and keeps the modal open', async () => {
    const modalProps = renderExportModal();
    const page = {url: 'https://pages.test/my-map'};
    const provider = {publishHtml: jest.fn().mockResolvedValue(page)};
    await act(async () => {
      modalProps.onMapInfoDraft({title: 'My map', description: ''});
      await expect(modalProps.onPublishHtml(provider, {overwrite: false})).resolves.toBe(page);
    });

    expect(provider.publishHtml).toHaveBeenCalledWith({
      html: expect.stringContaining('<!DOCTYPE html>'),
      name: 'My map',
      overwrite: false
    });
    expect(setMapInfo).toHaveBeenCalledWith({title: 'My map', description: ''});
    expect(toggleModal).not.toHaveBeenCalled();
  });

  test.each([
    ['', 'PROVIDE_MAPBOX_TOKEN'],
    ['pk.mine', 'pk.mine']
  ])(
    'never publishes the Mapbox token of the app (user token: %p)',
    async (userToken, expected) => {
      const exportMap = {
        ...INITIAL_UI_STATE.exportMap,
        HTML: {
          ...INITIAL_UI_STATE.exportMap.HTML,
          exportMapboxAccessToken: 'pk.shared',
          userMapboxToken: userToken
        }
      };
      const modalProps = renderExportModal({
        uiState: {...INITIAL_UI_STATE, currentModal: EXPORT_MAP_ID, exportMap}
      });
      const provider = {publishHtml: jest.fn()};
      await act(() => modalProps.onPublishHtml(provider, {overwrite: false}));

      const {html} = provider.publishHtml.mock.calls[0][0];
      expect(html).toContain(`window.MAPBOX_TOKEN = "${expected}"`);
      expect(html).not.toContain('pk.shared');
    }
  );

  test.each([
    ['a Mapbox basemap', {url: 'mapbox://styles/mapbox/satellite-streets-v11'}, true],
    ['a Mapbox style with its own token', {url: 'mapbox://styles/a/b', accessToken: 'pk.a'}, false],
    ['another basemap', {url: 'https://basemaps.test/style.json'}, false]
  ])('tells whether the page needs a Mapbox token: %s', (_, style, expected) => {
    const mapStyle = {styleType: 'current', mapStyles: {current: style}};
    expect(renderExportModal({mapStyle}).needsMapboxToken).toBe(expected);
  });
});

describe('modal container actions', () => {
  // Position of each modal in the factory's dependencies.
  const MODALS = {
    deleteDataset: 0,
    overwriteMap: 1,
    dataTable: 2,
    loadData: 3,
    exportImage: 4,
    exportData: 5,
    exportMap: 6,
    addMapStyle: 8,
    saveMap: 10,
    shareMap: 11
  };
  const provider = {name: 'test-provider'};
  const saved = {datasets: [], config: {version: 'v1', config: {}}, info: {}};
  const download = jest.fn();

  beforeEach(() => {
    download.mockClear();
    Object.defineProperty(window.navigator, 'msSaveOrOpenBlob', {
      configurable: true,
      value: download
    });
  });
  afterEach(() => {
    delete (window.navigator as any).msSaveOrOpenBlob;
  });

  /** Opens a modal in the real dialog. `content()` returns the props its body received. */
  function openModal(
    currentModal: any,
    {modal, uiState = {}, visState = {}, ...props}: Record<string, any> = {}
  ) {
    const actions = (...names: string[]) =>
      Object.fromEntries(names.map(name => [name, jest.fn()])) as Record<string, jest.Mock>;
    const visStateActions = actions(
      'clearStagedLoadedFiles',
      'removeDataset',
      'loadFiles',
      'appendStagedLoadedFiles',
      'confirmReplaceDataset',
      'loadFilesSuccess',
      'updateVisData',
      'createOrUpdateFilter',
      'setMapInfo'
    );
    const uiStateActions = actions('toggleModal', 'addNotification', 'cleanupExportImage');
    const mapStyleActions = actions('addCustomMapStyle');
    const providerActions = actions('exportFileToCloud', 'resetProviderStatus', 'loadCloudMap');
    let content: any;
    const dependencies = ModalContainerFactory.deps.map((_, index) => nextProps => {
      if (index === modal) content = nextProps;
      return null;
    }) as unknown as Parameters<typeof ModalContainerFactory>;
    dependencies[9] = ModalDialogFactory();
    const ModalContainer = ModalContainerFactory(...dependencies);
    const view = renderWithTheme(
      React.createElement(
        IntlWrapper,
        null,
        React.createElement(ModalContainer, {
          rootNode: document.body,
          appName: 'My App',
          containerW: 1000,
          containerH: 600,
          mapState: INITIAL_MAP_STATE,
          uiState: {...INITIAL_UI_STATE, currentModal, ...uiState},
          visState: {
            ...INITIAL_VIS_STATE,
            schema: {getConfigToSave: () => ({}), save: () => saved},
            ...visState
          },
          providerState: {},
          visStateActions,
          uiStateActions,
          mapStyleActions,
          providerActions,
          ...props
        } as any)
      )
    );
    return {
      ...view,
      content: () => content,
      visStateActions,
      uiStateActions,
      mapStyleActions,
      providerActions
    };
  }
  const button = (name: string) => screen.getByRole('button', {name});

  describe('closing', () => {
    const pressKey = (keyCode: number) => fireEvent.keyUp(document, {keyCode});

    test('Escape closes the open modal until the container is removed', () => {
      const {uiStateActions, visStateActions, unmount} = openModal(EXPORT_DATA_ID);
      pressKey(13);
      expect(uiStateActions.toggleModal).not.toHaveBeenCalled();
      pressKey(27);
      expect(uiStateActions.toggleModal.mock.calls).toEqual([[null]]);
      expect(visStateActions.clearStagedLoadedFiles).not.toHaveBeenCalled();
      unmount();
      pressKey(27);
      expect(uiStateActions.toggleModal).toHaveBeenCalledTimes(1);
    });

    test('closing Add Data discards the files that were not added', () => {
      const {uiStateActions, visStateActions} = openModal(ADD_DATA_ID);
      pressKey(27);
      expect(visStateActions.clearStagedLoadedFiles).toHaveBeenCalledTimes(1);
      expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
    });

    test('drops an unsaved title when the export is cancelled', () => {
      const {content, visStateActions} = openModal(EXPORT_MAP_ID, {
        modal: MODALS.exportMap,
        uiState: {exportMap: {...INITIAL_UI_STATE.exportMap, format: 'json'}}
      });
      act(() => content().onMapInfoDraft({title: 'Draft', description: ''}));
      fireEvent.click(button('Cancel'));
      fireEvent.click(button('Export'));
      expect(download).toHaveBeenCalledTimes(1);
      expect(visStateActions.setMapInfo).not.toHaveBeenCalled();
    });
  });

  test('renders nothing until the root node is known', () => {
    openModal(DELETE_DATA_ID, {rootNode: null});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('shows a custom modal with its own dialog settings', () => {
    const onConfirm = jest.fn();
    const template = () => React.createElement('p', null, 'Custom content');
    openModal({
      id: 'custom',
      template,
      modalProps: {footer: true, onConfirm, confirmButton: {children: 'modal.button.save'}}
    });
    expect(screen.getByText('Custom content')).toBeInTheDocument();
    fireEvent.click(button('Save'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('deletes the dataset only after confirmation', () => {
    const {visStateActions, uiStateActions, content} = openModal(DELETE_DATA_ID, {
      modal: MODALS.deleteDataset,
      uiState: {datasetKeyToRemove: 'cities'},
      visState: {datasets: {cities: {label: 'Cities'}}}
    });
    expect(content().dataset.label).toBe('Cities');
    fireEvent.click(button('Cancel'));
    expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
    expect(visStateActions.removeDataset).not.toHaveBeenCalled();
    fireEvent.click(button('Delete'));
    expect(visStateActions.removeDataset).toHaveBeenCalledWith('cities');
    expect(uiStateActions.toggleModal).toHaveBeenCalledTimes(2);
  });

  test('offers no delete button for a dataset that no longer exists', () => {
    openModal(DELETE_DATA_ID, {uiState: {datasetKeyToRemove: 'gone'}});
    expect(screen.queryByRole('button', {name: 'Delete'})).not.toBeInTheDocument();
  });

  test('creates a filter from a data table column', () => {
    const {content, visStateActions} = openModal(DATA_TABLE_ID, {modal: MODALS.dataTable});
    content().createFilterFromColumn('cities', 'population');
    expect(visStateActions.createOrUpdateFilter).toHaveBeenCalledWith(
      undefined,
      'cities',
      'population'
    );
  });

  describe('adding data', () => {
    const openAddData = (options = {}) =>
      openModal(ADD_DATA_ID, {modal: MODALS.loadData, ...options});

    test('holds uploaded and remote files until they are confirmed', () => {
      const {content, visStateActions, uiStateActions} = openAddData();
      const files = [new File(['a'], 'a.csv')];
      content().onFileUpload(files);
      expect(visStateActions.loadFiles).toHaveBeenCalledWith(files, expect.any(Function), {
        deferAddToMap: true
      });
      content().onAddRemoteDataset({url: 'https://example.com/cities.csv'});
      const [[[remote]]] = visStateActions.appendStagedLoadedFiles.mock.calls;
      expect(remote).toMatchObject({
        info: {label: 'cities.csv'},
        metadata: {source: 'https://example.com/cities.csv'}
      });
      expect(uiStateActions.toggleModal).not.toHaveBeenCalled();
    });

    test('adds the staged files, creating layers unless told not to', () => {
      const stagedToAdd = [{info: {id: 'a'}}];
      const {content, visStateActions} = openAddData({visState: {stagedToAdd}});
      content().onConfirmAddData();
      expect(visStateActions.loadFilesSuccess).toHaveBeenLastCalledWith(stagedToAdd, {
        autoCreateLayers: true
      });
      const datasets = [{info: {id: 'b'}}];
      content().onConfirmAddData({datasets, autoCreateLayers: false});
      expect(visStateActions.loadFilesSuccess).toHaveBeenLastCalledWith(datasets, {
        autoCreateLayers: false
      });
      expect(visStateActions.confirmReplaceDataset).not.toHaveBeenCalled();
    });

    test('does nothing when there are no files to add', () => {
      const {content, visStateActions} = openAddData({visState: {stagedToAdd: []}});
      content().onConfirmAddData();
      expect(visStateActions.loadFilesSuccess).not.toHaveBeenCalled();
    });

    test('replaces the chosen dataset, deleting the original unless told not to', () => {
      const stagedToAdd = [{info: {id: 'new'}}];
      const {content, visStateActions} = openAddData({
        uiState: {datasetToReplaceId: 'cities'},
        visState: {stagedToAdd, datasets: {cities: {label: 'Cities'}}}
      });
      expect(content().replaceDatasetLabel).toBe('Cities');
      content().onConfirmAddData();
      content().onConfirmAddData({deleteOriginalDataset: false});
      const replacement = {result: stagedToAdd, datasetToReplaceId: 'cities'};
      expect(visStateActions.confirmReplaceDataset.mock.calls).toEqual([
        [{...replacement, deleteOriginalDataset: true}],
        [{...replacement, deleteOriginalDataset: false}]
      ]);
      expect(visStateActions.loadFilesSuccess).not.toHaveBeenCalled();
    });

    test.each([
      ['Pasted', [], 'Pasted'],
      ['Pasted', ['Pasted'], 'Pasted 2'],
      ['Pasted', ['Pasted', 'Pasted 2'], 'Pasted 3'],
      [undefined, ['Pasted'], undefined]
    ])('names pasted data %s next to %j as %s', (label, existing, expected) => {
      const {content, visStateActions, uiStateActions} = openAddData({
        visState: {
          datasets: Object.fromEntries((existing as string[]).map(item => [item, {label: item}]))
        }
      });
      const data = {fields: [], rows: []};
      act(() => content().onAddPastedData({info: {id: 'new', label}, data}));
      expect(visStateActions.updateVisData).toHaveBeenCalledWith(
        {info: {id: 'new', label: expected}, data},
        expect.objectContaining({autoCreateLayers: true, centerMap: true})
      );
      expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
    });

    test('loads a cloud map with the callbacks of the embedding app', () => {
      const onLoadCloudMapSuccess = jest.fn();
      const onLoadCloudMapError = jest.fn();
      const {content, providerActions} = openAddData({onLoadCloudMapSuccess, onLoadCloudMapError});
      content().onLoadCloudMap({loadParams: {id: 'map'}, provider});
      expect(providerActions.loadCloudMap).toHaveBeenCalledWith({
        loadParams: {id: 'map'},
        provider,
        onSuccess: onLoadCloudMapSuccess,
        onError: onLoadCloudMapError
      });
    });
  });

  test.each([
    ['is still rendering', {processing: true, imageDataUri: 'data:image/png;base64,AAAA'}],
    ['has no image', {processing: false, imageDataUri: ''}]
  ])('blocks the image download while the export %s', (_, exportImage) => {
    openModal(EXPORT_IMAGE_ID, {
      uiState: {exportImage: {...INITIAL_UI_STATE.exportImage, ...exportImage}}
    });
    expect(button('Download')).toBeDisabled();
  });

  test.each([
    ['', 'My App.png'],
    ['Harbour', 'Harbour.png']
  ])('downloads the image and closes (file name %p)', (fileName, expected) => {
    const {uiStateActions} = openModal(EXPORT_IMAGE_ID, {
      uiState: {
        exportImage: {
          ...INITIAL_UI_STATE.exportImage,
          processing: false,
          imageDataUri: 'data:image/png;base64,AAAA',
          fileName
        }
      }
    });
    fireEvent.click(button('Download'));
    expect(download).toHaveBeenCalledWith(expect.any(Blob), expected);
    expect(uiStateActions.cleanupExportImage).toHaveBeenCalledTimes(1);
    expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
  });

  test('exports the selected dataset and closes', async () => {
    const dataset = (id: string) =>
      createNewDataEntryMock({
        info: {id, label: id},
        data: {fields: [{name: 'city', type: 'string'}], rows: [['Kyiv']]}
      });
    const datasets = {...(await dataset('cities')), ...(await dataset('roads'))};
    const {uiStateActions} = openModal(EXPORT_DATA_ID, {
      uiState: {
        exportData: {...INITIAL_UI_STATE.exportData, selectedDataset: 'cities'}
      },
      visState: {datasets}
    });
    await act(async () => {
      fireEvent.click(button('Export'));
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith(expect.any(Blob), 'My App_cities.csv');
    expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
    expect(uiStateActions.addNotification).not.toHaveBeenCalled();
  });

  test.each([
    ['html', 'text/html', 'My App.html'],
    ['json', 'application/json', 'My App.json']
  ])('exports the map as %s', (format, type, fileName) => {
    const {uiStateActions} = openModal(EXPORT_MAP_ID, {
      uiState: {
        exportMap: {
          ...INITIAL_UI_STATE.exportMap,
          format: format === 'html' ? EXPORT_MAP_FORMATS.HTML : EXPORT_MAP_FORMATS.JSON
        }
      }
    });
    fireEvent.click(button('Export'));
    expect(download).toHaveBeenCalledWith(expect.objectContaining({type}), fileName);
    expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
  });

  test('leaves the footer to the export modal only while it publishes HTML', () => {
    const {content} = openModal(EXPORT_MAP_ID, {modal: MODALS.exportMap});
    expect(button('Export')).toBeInTheDocument();

    act(() => content().onChangeDestination('publish'));
    expect(content().destination).toBe('publish');
    expect(screen.queryByRole('button', {name: 'Export'})).not.toBeInTheDocument();

    act(() => content().onCancel());
    expect(content().destination).toBe('download');
  });

  test('always downloads JSON', () => {
    const {content} = openModal(EXPORT_MAP_ID, {
      modal: MODALS.exportMap,
      uiState: {exportMap: {...INITIAL_UI_STATE.exportMap, format: EXPORT_MAP_FORMATS.JSON}}
    });
    act(() => content().onChangeDestination('publish'));
    expect(button('Export')).toBeInTheDocument();
  });

  test.each([
    ['has no URL', {label: 'Streets', url: null, error: false}],
    ['has no name', {label: null, url: 'https://example.com/style.json', error: false}],
    ['failed to load', {label: 'Streets', url: 'https://example.com/style.json', error: true}]
  ])('blocks adding a map style that %s', (_, inputStyle) => {
    openModal(ADD_MAP_STYLE_ID, {mapStyle: {inputStyle}});
    expect(button('Add Style')).toBeDisabled();
  });

  test('adds a valid map style and closes', () => {
    const inputStyle = {label: 'Streets', url: 'https://example.com/style.json', error: false};
    const {mapStyleActions, uiStateActions} = openModal(ADD_MAP_STYLE_ID, {mapStyle: {inputStyle}});
    fireEvent.click(button('Add Style'));
    expect(mapStyleActions.addCustomMapStyle).toHaveBeenCalledTimes(1);
    expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
  });

  describe('cloud storage', () => {
    test.each([
      [
        'saves privately',
        SAVE_MAP_ID,
        MODALS.saveMap,
        'onConfirm',
        {closeModal: true, options: {isPublic: false, overwrite: false}}
      ],
      [
        'overwrites the saved map',
        OVERWRITE_MAP_ID,
        MODALS.overwriteMap,
        'onConfirm',
        {closeModal: true, options: {isPublic: false, overwrite: true}}
      ],
      [
        'shares publicly and stays open to show the link',
        SHARE_MAP_ID,
        MODALS.shareMap,
        'onExport',
        {closeModal: false, options: {isPublic: true, overwrite: false}}
      ]
    ])('%s', (_, id, modal, callback, expected) => {
      const onExportToCloudSuccess = jest.fn();
      const onExportToCloudError = jest.fn();
      const {content, providerActions} = openModal(id, {
        modal,
        uiState: {exportMap: {...INITIAL_UI_STATE.exportMap, fileName: 'harbour'}},
        providerState: {savedMapId: 'map-1'},
        onExportToCloudSuccess,
        onExportToCloudError
      });
      content()[callback](provider);
      expect(providerActions.exportFileToCloud).toHaveBeenCalledWith({
        mapData: {map: saved, thumbnail: null},
        provider,
        closeModal: expected.closeModal,
        options: {...expected.options, mapIdToOverwrite: 'map-1', fileName: 'harbour'},
        onSuccess: onExportToCloudSuccess,
        onError: onExportToCloudError
      });
    });

    test.each([
      ['a shared map leaves out', SHARE_MAP_ID, MODALS.shareMap, 'onExport', false],
      ['a private save keeps', SAVE_MAP_ID, MODALS.saveMap, 'onConfirm', true],
      ['an overwrite keeps', OVERWRITE_MAP_ID, MODALS.overwriteMap, 'onConfirm', true]
    ])('%s the layer API key', (_, id, modal, callback, keepsKey) => {
      const metadata = {tile3dUrl: 'https://tiles.test/tileset.json', tile3dProvider: 'google'};
      const apiKey = {tile3dAccessToken: 'fake-api-key'};
      const dataset = {version: 'v1', data: {id: 'tiles', metadata: {...metadata, ...apiKey}}};
      const map = {...saved, datasets: [dataset]};
      const {content, providerActions} = openModal(id, {
        modal,
        visState: {schema: {getConfigToSave: () => ({}), save: () => map}}
      });
      content()[callback](provider);
      const {mapData} = providerActions.exportFileToCloud.mock.calls[0][0];
      expect(mapData.map).toEqual({
        ...saved,
        datasets: [
          {
            version: 'v1',
            data: {id: 'tiles', metadata: keepsKey ? {...metadata, ...apiKey} : metadata}
          }
        ]
      });
    });

    test('names what puts access keys into a shared map, except for removed layer keys', () => {
      const mapStyles = {
        token: {label: 'Token style', accessToken: 'fake-token'},
        preview: {
          label: 'Preview style',
          url: 'mapbox://styles/me/abc',
          icon: 'https://m.test/a?access_token=fake-token'
        },
        plain: {label: 'Plain style', url: 'https://m.test/style.json'}
      };
      const {content} = openModal(SHARE_MAP_ID, {
        modal: MODALS.shareMap,
        visState: {
          datasets: {
            tiles: {label: 'Tiles', metadata: {tile3dAccessToken: 'fake-api-key'}},
            signed: {label: 'Signed', metadata: {source: 'https://f.test/a.csv?token=fake'}}
          },
          schema: {getConfigToSave: () => ({config: {mapStyle: {mapStyles}}}), save: () => saved}
        }
      });
      expect(content().exposedKeySources).toEqual(['Signed', 'Token style', 'Preview style']);
    });

    test('tells the overwrite dialog what it replaces and which keys the map contains', () => {
      const {content} = openModal(OVERWRITE_MAP_ID, {
        modal: MODALS.overwriteMap,
        uiState: {exportMap: {...INITIAL_UI_STATE.exportMap, fileName: 'harbour'}},
        visState: {
          mapInfo: {title: 'Town', description: ''},
          datasets: {
            tiles: {label: 'Tiles', metadata: {tile3dAccessToken: 'fake-api-key'}},
            signed: {label: 'Signed', metadata: {source: 'https://f.test/a.csv?token=fake'}}
          }
        }
      });
      expect(content()).toMatchObject({
        title: 'Town',
        fileName: 'harbour',
        exposedKeySources: ['Signed']
      });
    });

    test('explains why a map could not be overwritten', () => {
      // Render the real body of the dialog
      const deps = ModalContainerFactory.deps.map(() => () => null) as unknown as Parameters<
        typeof ModalContainerFactory
      >;
      deps[MODALS.overwriteMap] = OverwriteMapModalFactory();
      deps[9] = (({children}) => children) as any;
      renderWithTheme(
        React.createElement(
          IntlWrapper,
          null,
          React.createElement(ModalContainerFactory(...deps), {
            rootNode: document.body,
            uiState: {...INITIAL_UI_STATE, currentModal: OVERWRITE_MAP_ID},
            visState: INITIAL_VIS_STATE,
            providerState: {providerError: 'Links cannot be checked'},
            visStateActions: {},
            uiStateActions: {
              toggleModal: jest.fn(),
              setExportImageSetting: jest.fn(),
              cleanupExportImage: jest.fn()
            }
          } as any)
        )
      );
      expect(screen.getByText('Links cannot be checked')).toBeVisible();
    });

    test('forgets the shared link when the share dialog closes', () => {
      const {providerActions, uiStateActions} = openModal(SHARE_MAP_ID);
      fireEvent.click(document.querySelector('.modal--close') as HTMLElement);
      expect(providerActions.resetProviderStatus).toHaveBeenCalledTimes(1);
      expect(uiStateActions.toggleModal).toHaveBeenCalledWith(null);
    });
  });
});
