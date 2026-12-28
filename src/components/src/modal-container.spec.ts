// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react';
import {PMTilesSource} from '@loaders.gl/pmtiles';

import {
  ADD_DATA_ID,
  ALL_FIELD_TYPES,
  DatasetType,
  EXPORT_DATA_ID,
  EXPORT_MAP_ID,
  EXPORT_VIDEO_ID,
  FIELD_COLORS,
  FIELD_TYPE_DISPLAY,
  SAVE_MAP_ID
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
import {renderWithTheme} from 'test/helpers/component-jest-utils';

// Break DatasetTag's package-index cycle when testing filter factories directly.
jest.mock('./side-panel/common/dataset-tag', () => () => () => null);

import ModalContainerFactory, {exportDataFromModal, ExportMapModalStyle} from './modal-container';
import ModalDialogFactory from './modals/modal-dialog';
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
