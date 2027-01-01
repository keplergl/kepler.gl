// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component} from 'react';
import {css} from 'styled-components';
import get from 'es-toolkit/compat/get';
import document from 'global/document';

import {ALL_FIELD_TYPES, DatasetType} from '@kepler.gl/constants';
import {
  exportData,
  getFileFormatNames,
  getFileExtensions,
  getDisplayedFileExtensions,
  MapStyle,
  ProviderState
} from '@kepler.gl/reducers';
import {remoteDatasetFromUrl} from '@kepler.gl/processors';
import {
  exportHtml,
  exportMap,
  exportJson,
  exportImage,
  getApplicationConfig,
  getBaseMapLibrary,
  getMapHtml
} from '@kepler.gl/utils';

import ModalDialogFactory from './modals/modal-dialog';

// modals
import DeleteDatasetModalFactory from './modals/delete-data-modal';
import OverWriteMapModalFactory from './modals/overwrite-map-modal';
import DataTableModalFactory from './modals/data-table-modal';
import LoadDataModalFactory from './modals/load-data-modal';
import ExportImageModalFactory from './modals/export-image-modal';
import ExportDataModalFactory from './modals/export-data-modal';
import ExportMapModalFactory, {
  ExportMapDestination
} from './modals/export-map-modal/export-map-modal';
import {getExposedKeySources, hasLayerApiKeys} from './modals/export-map-modal/exposed-keys';
import type {OnPublishHtml} from './modals/export-map-modal/publish-html-map';
import ExportVideoModalFactory from './modals/export-video-modal';
import type {MapContainerProps} from './map-container';
import type {CustomGlobeBasemap} from './map/globe-basemap';
import AddMapStyleModalFactory from './modals/add-map-style-modal';
import SaveMapModalFactory from './modals/save-map-modal';
import ShareMapModalFactory from './modals/share-map-modal';

// Breakpoints
import {media} from '@kepler.gl/styles';

// Template
import {
  EXPORT_DATA_TYPE_OPTIONS,
  EXPORT_MAP_FORMATS,
  KeyEvent,
  MAP_LIB_OPTIONS,
  ADD_DATA_ID,
  DATA_TABLE_ID,
  DELETE_DATA_ID,
  EXPORT_DATA_ID,
  EXPORT_IMAGE_ID,
  EXPORT_MAP_ID,
  EXPORT_VIDEO_ID,
  ADD_MAP_STYLE_ID,
  SAVE_MAP_ID,
  SHARE_MAP_ID,
  OVERWRITE_MAP_ID
} from '@kepler.gl/constants';

import {
  MapState,
  UiState,
  OnSuccessCallBack,
  OnErrorCallBack,
  ProtoDataset
} from '@kepler.gl/types';

import {
  VisStateActions,
  UIStateActions,
  MapStyleActions,
  ProviderActions
} from '@kepler.gl/actions';
import {ModalDialogProps} from './common/modal';
import {Provider} from '@kepler.gl/cloud-providers';
import {VisState} from '@kepler.gl/schemas';

const DataTableModalStyle = css`
  top: 70px;
  padding: 0;
  width: 90vw;
  max-width: 90vw;

  ${media.portable`
    padding: 0;
  `} ${media.palm`
    padding: 0;
    margin: 0 auto;
  `};
`;
const smallModalCss = css`
  width: 40%;
  padding: 40px 40px 32px 40px;
`;

const LoadDataModalStyle = css`
  top: 60px;
  padding-bottom: 0;

  ${media.portable`
    padding-bottom: 0;
  `}
`;

const ExportVideoModalStyle = css`
  max-width: 960px;
`;

export const ExportMapModalStyle = css`
  max-width: 728px;
`;

const DefaultStyle = css`
  max-width: 960px;
`;

export type ModalContainerProps = {
  appName: string;
  appWebsite?: string;
  rootNode: React.ReactInstance | null | undefined;
  containerW: number;
  containerH: number;
  mapboxApiAccessToken: string;
  mapboxApiUrl?: string;
  mapState: MapState;
  mapStyle: MapStyle;
  customGlobeBasemap?: CustomGlobeBasemap;
  transformRequest?: MapContainerProps['transformRequest'];
  uiState: UiState;
  visState: VisState;
  providerState: ProviderState;
  visStateActions: typeof VisStateActions;
  uiStateActions: typeof UIStateActions;
  mapStyleActions: typeof MapStyleActions;
  providerActions: typeof ProviderActions;
  onSaveToStorage?: () => void;
  cloudProviders: Provider[];
  onLoadCloudMapSuccess?: OnSuccessCallBack;
  onLoadCloudMapError?: OnErrorCallBack;
  onExportToCloudSuccess?: OnSuccessCallBack;
  onExportToCloudError?: OnErrorCallBack;
};

type ExportDataModalActions = {
  exportData: () => Promise<void>;
  getCurrentModal: () => UiState['currentModal'];
  closeModal: () => void;
  addNotification: ModalContainerProps['uiStateActions']['addNotification'];
};

export async function exportDataFromModal({
  exportData: runExport,
  getCurrentModal,
  closeModal,
  addNotification
}: ExportDataModalActions): Promise<void> {
  try {
    await runExport();
    if (getCurrentModal() === EXPORT_DATA_ID) {
      closeModal();
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    addNotification({
      id: 'EXPORT_DATA_ERROR_ID',
      type: 'error',
      topic: 'global',
      message: `Failed to export data: ${detail}`
    });
  }
}

ModalContainerFactory.deps = [
  DeleteDatasetModalFactory,
  OverWriteMapModalFactory,
  DataTableModalFactory,
  LoadDataModalFactory,
  ExportImageModalFactory,
  ExportDataModalFactory,
  ExportMapModalFactory,
  ExportVideoModalFactory,
  AddMapStyleModalFactory,
  ModalDialogFactory,
  SaveMapModalFactory,
  ShareMapModalFactory
];

export default function ModalContainerFactory(
  DeleteDatasetModal: ReturnType<typeof DeleteDatasetModalFactory>,
  OverWriteMapModal: ReturnType<typeof OverWriteMapModalFactory>,
  DataTableModal: ReturnType<typeof DataTableModalFactory>,
  LoadDataModal: ReturnType<typeof LoadDataModalFactory>,
  ExportImageModal: ReturnType<typeof ExportImageModalFactory>,
  ExportDataModal: ReturnType<typeof ExportDataModalFactory>,
  ExportMapModal: ReturnType<typeof ExportMapModalFactory>,
  ExportVideoModal: ReturnType<typeof ExportVideoModalFactory>,
  AddMapStyleModal: ReturnType<typeof AddMapStyleModalFactory>,
  ModalDialog: ReturnType<typeof ModalDialogFactory>,
  SaveMapModal: ReturnType<typeof SaveMapModalFactory>,
  ShareMapModal: ReturnType<typeof ShareMapModalFactory>
): React.ElementType<ModalContainerProps> {
  /** @augments React.Component<ModalContainerProps> */
  class ModalContainer extends Component<
    ModalContainerProps,
    {exportMapDestination: ExportMapDestination}
  > {
    state = {exportMapDestination: 'download' as ExportMapDestination};

    // TODO - remove when prop types are fully exported
    componentDidMount = () => {
      document.addEventListener('keyup', this._onKeyUp);
    };
    componentWillUnmount() {
      document.removeEventListener('keyup', this._onKeyUp);
    }

    _onKeyUp = event => {
      const keyCode = event.keyCode;
      if (keyCode === KeyEvent.DOM_VK_ESCAPE) {
        this._closeModal();
      }
    };

    _mapInfoDraft: {title: string; description: string} | null = null;

    _onMapInfoDraft = (info: {title: string; description: string}) => {
      this._mapInfoDraft = info;
    };

    _propsWithMapInfoDraft = () => {
      const draft = this._mapInfoDraft;
      if (!draft) {
        return this.props;
      }
      return {
        ...this.props,
        visState: {
          ...this.props.visState,
          mapInfo: {
            ...this.props.visState.mapInfo,
            title: draft.title,
            description: draft.description
          }
        }
      };
    };

    _commitMapInfoDraft = () => {
      if (!this._mapInfoDraft) {
        return;
      }
      this.props.visStateActions.setMapInfo({
        title: this._mapInfoDraft.title,
        description: this._mapInfoDraft.description
      });
    };

    _closeModal = () => {
      this._mapInfoDraft = null;
      this._onChangeExportMapDestination('download');
      if (this.props.uiState.currentModal === ADD_DATA_ID) {
        this.props.visStateActions.clearStagedLoadedFiles();
      }
      this.props.uiStateActions.toggleModal(null);
    };

    _deleteDataset = key => {
      this.props.visStateActions.removeDataset(key);
      this._closeModal();
    };

    _onAddCustomMapStyle = () => {
      this.props.mapStyleActions.addCustomMapStyle();
      this._closeModal();
    };

    _onFileUpload = fileList => {
      this.props.visStateActions.loadFiles(fileList, VisStateActions.stageLoadedFiles, {
        deferAddToMap: true
      });
    };

    _onAddRemoteDataset = ({url, format}: {url: string; format?: string}) => {
      this.props.visStateActions.appendStagedLoadedFiles([remoteDatasetFromUrl(url, format)]);
    };

    _onChangeColumnTypes = (datasetId: string, fieldTypes: Record<string, string>) => {
      this.props.visStateActions.changeStagedColumnTypes(datasetId, fieldTypes);
    };

    _onConfirmAddData = ({
      autoCreateLayers,
      datasets,
      deleteOriginalDataset
    }: {
      autoCreateLayers?: boolean;
      datasets?: any[];
      deleteOriginalDataset?: boolean;
    } = {}) => {
      const staged = datasets || this.props.visState.stagedToAdd;
      if (!staged?.length) {
        return;
      }
      const datasetToReplaceId = this.props.uiState.datasetToReplaceId;
      if (datasetToReplaceId) {
        this.props.visStateActions.confirmReplaceDataset({
          result: staged,
          datasetToReplaceId,
          deleteOriginalDataset: deleteOriginalDataset !== false
        });
        return;
      }
      this.props.visStateActions.loadFilesSuccess(staged, {
        autoCreateLayers: autoCreateLayers !== false
      });
    };

    _onAddPastedData = (dataset: ProtoDataset) => {
      const baseLabel = dataset.info.label;
      let label = baseLabel;
      if (label) {
        const usedLabels = new Set(
          Object.values(this.props.visState.datasets).map(item => item.label)
        );
        for (let suffix = 2; usedLabels.has(label); suffix++) {
          label = `${baseLabel} ${suffix}`;
        }
      }
      this.props.visStateActions.updateVisData(
        label === baseLabel ? dataset : {...dataset, info: {...dataset.info, label}},
        {autoCreateLayers: true, centerMap: true, padding: 48}
      );
      this._closeModal();
    };

    _onTilesetAdded = (
      tileset: {name: string; type: string; metadata: Record<string, any>},
      processedMetadata?: Record<string, any>,
      options?: {autoCreateLayers?: boolean}
    ) => {
      this.props.visStateActions.updateVisData(
        {
          info: {label: tileset.name, type: tileset.type, format: 'rows'},
          data: {
            fields: processedMetadata?.fields || [],
            rows: []
          },
          metadata: {
            ...processedMetadata,
            ...tileset.metadata
          },
          // Numeric/boolean ranges use GPU filtering; vector tiles also filter strings and times.
          supportedFilterTypes: [
            ALL_FIELD_TYPES.real,
            ALL_FIELD_TYPES.integer,
            ALL_FIELD_TYPES.boolean,
            ...(tileset.type === DatasetType.VECTOR_TILE
              ? [ALL_FIELD_TYPES.string, ALL_FIELD_TYPES.timestamp]
              : [])
          ],
          disableDataOperation: true
        },
        {
          autoCreateLayers: options?.autoCreateLayers !== false,
          centerMap: true
        }
      );
      this._closeModal();
    };

    _onExportImage = () => {
      const {exportImage: image} = this.props.uiState;
      if (!image.processing && image.imageDataUri) {
        exportImage(image, image.fileName || `${this.props.appName}.png`);
        this.props.uiStateActions.cleanupExportImage();
        this._closeModal();
      }
    };

    _onExportData = () => {
      return exportDataFromModal({
        exportData: () => exportData(this.props, this.props.uiState.exportData),
        getCurrentModal: () => this.props.uiState.currentModal,
        closeModal: this._closeModal,
        addNotification: this.props.uiStateActions.addNotification
      });
    };

    _onChangeExportMapDestination = (exportMapDestination: ExportMapDestination) => {
      this.setState({exportMapDestination});
    };

    _onExportMapError = (error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error);
      this.props.uiStateActions.addNotification({
        id: 'EXPORT_MAP_ERROR_ID',
        type: 'error',
        topic: 'global',
        message: `Failed to export map: ${detail}`
      });
    };

    _getExportMapOptions = (format: string) => {
      const {exportMap: options} = this.props.uiState;
      const {includeLayerApiKeys, fileName, appName, appWebsite, appIcon, appNameColor} = options;
      return {
        ...(options[format] || {}),
        includeLayerApiKeys,
        fileName,
        appName,
        appWebsite,
        appIcon,
        appNameColor
      };
    };

    _onPublishHtml: OnPublishHtml = async (provider, {overwrite}) => {
      const props = this._propsWithMapInfoDraft();
      const options = this._getExportMapOptions(EXPORT_MAP_FORMATS.HTML);
      // Published pages are public, so they only contain the user's own Mapbox token.
      const html = getMapHtml(props, {...options, exportMapboxAccessToken: undefined});
      this._commitMapInfoDraft();
      return provider.publishHtml({
        html,
        name: options.fileName?.trim() || props.visState.mapInfo?.title || '',
        overwrite
      });
    };

    _onExportMap = () => {
      const {format} = this.props.uiState.exportMap;
      try {
        (format === EXPORT_MAP_FORMATS.HTML ? exportHtml : exportJson)(
          this._propsWithMapInfoDraft(),
          this._getExportMapOptions(format)
        );
        this._commitMapInfoDraft();
        this._closeModal();
      } catch (error) {
        this._onExportMapError(error);
      }
    };

    _exportFileToCloud = ({provider, isPublic, overwrite, closeModal}) => {
      let toSave;
      try {
        const {defaultExportJsonSettings} = getApplicationConfig();
        toSave = exportMap(
          this._propsWithMapInfoDraft(),
          // Anyone with the link can read a shared map, so layer keys need the user's consent
          isPublic
            ? {
                ...defaultExportJsonSettings,
                includeLayerApiKeys: Boolean(this.props.uiState.exportMap?.includeLayerApiKeys)
              }
            : defaultExportJsonSettings
        );
      } catch (error) {
        this._onExportMapError(error);
        return;
      }
      this._commitMapInfoDraft();

      this.props.providerActions.exportFileToCloud({
        mapData: toSave,
        provider,
        options: {
          isPublic,
          overwrite,
          mapIdToOverwrite: this.props.providerState.savedMapId,
          fileName: this.props.uiState.exportMap.fileName
        },
        closeModal,
        onSuccess: this.props.onExportToCloudSuccess,
        onError: this.props.onExportToCloudError
      });
    };

    _onSaveMap = (provider, overwrite = false) => {
      this._exportFileToCloud({
        provider,
        isPublic: false,
        overwrite,
        closeModal: true
      });
    };

    _onOverwriteMap = provider => {
      this._onSaveMap(provider, true);
    };

    _onShareMapUrl = provider => {
      this._exportFileToCloud({provider, isPublic: true, overwrite: false, closeModal: false});
    };

    _onCloseSaveMap = () => {
      this.props.providerActions.resetProviderStatus();
      this._closeModal();
    };

    _onLoadCloudMap = payload => {
      this.props.providerActions.loadCloudMap({
        ...payload,
        onSuccess: this.props.onLoadCloudMapSuccess,
        onError: this.props.onLoadCloudMapError
      });
    };

    /* eslint-disable complexity */
    render() {
      const {
        containerW,
        containerH,
        mapStyle,
        mapState,
        uiState,
        visState,
        rootNode,
        visStateActions,
        uiStateActions,
        providerState
      } = this.props;
      const {currentModal, datasetKeyToRemove} = uiState;
      const {datasets, layers, editingDataset} = visState;

      let template: JSX.Element | null = null;
      let modalProps: Partial<ModalDialogProps> = {};

      // TODO - currentModal is a string
      // @ts-ignore
      if (currentModal && currentModal.id && currentModal.template) {
        // if currentMdoal template is already provided
        // TODO: need to check whether template is valid
        // @ts-ignore
        template = <currentModal.template />;
        // @ts-ignore
        modalProps = currentModal.modalProps;
      } else {
        switch (currentModal) {
          case DATA_TABLE_ID: {
            const width = containerW * 0.9;
            template = (
              <DataTableModal
                datasets={datasets}
                dataId={editingDataset}
                showDatasetTable={visStateActions.showDatasetTable}
                sortTableColumn={visStateActions.sortTableColumn}
                pinTableColumn={visStateActions.pinTableColumn}
                toggleTableColumnHidden={visStateActions.toggleTableColumnHidden}
                showAllTableColumns={visStateActions.showAllTableColumns}
                copyTableColumn={visStateActions.copyTableColumn}
                renameTableColumn={visStateActions.renameTableColumn}
                changeTableColumnType={visStateActions.changeTableColumnType}
                deleteTableColumn={visStateActions.deleteTableColumn}
                updateDataset={visStateActions.updateDataset}
                createFilterFromColumn={(id, column) =>
                  visStateActions.createOrUpdateFilter(undefined, id, column)
                }
                setColumnDisplayFormat={visStateActions.setColumnDisplayFormat}
                loadColumnStats={visStateActions.loadColumnStats}
                applyCPUFilter={visStateActions.applyCPUFilter}
                uiStateActions={uiStateActions}
                uiState={uiState}
              />
            );

            // TODO: we need to make this width consistent with the css rule defined modal.js:32 max-width: 70vw
            // @ts-ignore // TODO fix this after add types to Theme
            modalProps.cssStyle = css`
              ${DataTableModalStyle};
              ${media.palm`
                width: ${width}px;
              `};
            `;
            break;
          }
          case DELETE_DATA_ID: {
            // validate options
            if (datasetKeyToRemove && datasets && datasets[datasetKeyToRemove]) {
              template = (
                <DeleteDatasetModal
                  dataset={datasets[datasetKeyToRemove]}
                  layers={layers}
                  filters={visState.filters}
                  datasets={datasets}
                />
              );
              modalProps = {
                title: 'modal.title.deleteDataset',
                cssStyle: smallModalCss,
                footer: true,
                onConfirm: () => this._deleteDataset(datasetKeyToRemove),
                onCancel: this._closeModal,
                confirmButton: {
                  negative: true,
                  large: true,
                  children: 'modal.button.delete'
                }
              };
            }
            break; // in case we add a new case after this one
          }
          case ADD_DATA_ID: {
            const replaceDatasetId = uiState.datasetToReplaceId;
            template = (
              <LoadDataModal
                {...providerState}
                onClose={this._closeModal}
                onFileUpload={this._onFileUpload}
                onAddPastedData={this._onAddPastedData}
                layerClasses={visState.layerClasses}
                onAddRemoteDataset={this._onAddRemoteDataset}
                onChangeColumnTypes={this._onChangeColumnTypes}
                onConfirmAddData={this._onConfirmAddData}
                stagedToAdd={visState.stagedToAdd}
                onTilesetAdded={this._onTilesetAdded}
                onLoadCloudMap={this._onLoadCloudMap}
                loadFiles={uiState.loadFiles}
                fileLoading={visState.fileLoading}
                fileLoadingProgress={visState.fileLoadingProgress}
                fileFormatNames={getFileFormatNames(this.props.visState)}
                fileExtensions={getFileExtensions(this.props.visState)}
                displayedFileExtensions={getDisplayedFileExtensions(this.props.visState)}
                replaceDatasetId={replaceDatasetId}
                replaceDatasetLabel={
                  replaceDatasetId ? datasets?.[replaceDatasetId]?.label : undefined
                }
                mapState={mapState}
              />
            );
            modalProps = {
              title: replaceDatasetId ? 'modal.title.replaceDataset' : 'modal.title.addDataToMap',
              cssStyle: LoadDataModalStyle,
              footer: false,
              onConfirm: this._closeModal
            };
            break;
          }
          case EXPORT_IMAGE_ID:
            template = (
              <ExportImageModal
                exportImage={uiState.exportImage}
                mapW={containerW}
                mapH={containerH}
                onUpdateImageSetting={uiStateActions.setExportImageSetting}
                cleanupExportImage={uiStateActions.cleanupExportImage}
              />
            );
            modalProps = {
              title: 'modal.title.exportImage',
              cssStyle: '',
              footer: true,
              onCancel: this._closeModal,
              onConfirm: this._onExportImage,
              confirmButton: {
                large: true,
                disabled: uiState.exportImage.processing || !uiState.exportImage.imageDataUri,
                children: 'modal.button.download'
              }
            };
            break;
          case EXPORT_DATA_ID:
            template = (
              <ExportDataModal
                {...uiState.exportData}
                supportedDataTypes={EXPORT_DATA_TYPE_OPTIONS}
                datasets={datasets}
                applyCPUFilter={this.props.visStateActions.applyCPUFilter}
                onChangeExportDataType={uiStateActions.setExportDataType}
                onChangeExportSelectedDataset={uiStateActions.setExportSelectedDataset}
                onChangeExportFiltered={uiStateActions.setExportFiltered}
              />
            );
            modalProps = {
              title: 'modal.title.exportData',
              cssStyle: '',
              footer: true,
              onCancel: this._closeModal,
              onConfirm: this._onExportData,
              confirmButton: {
                large: true,
                children: 'modal.button.export'
              }
            };
            break;
          case EXPORT_MAP_ID: {
            const keplerGlConfig = visState.schema.getConfigToSave({
              mapStyle,
              visState,
              mapState,
              uiState
            });
            const baseMapStyle = mapStyle?.mapStyles?.[mapStyle.styleType];
            template = (
              <ExportMapModal
                datasets={visState.datasets}
                needsMapboxToken={
                  getBaseMapLibrary(baseMapStyle) === MAP_LIB_OPTIONS.MAPBOX &&
                  !baseMapStyle?.accessToken
                }
                appName={this.props.appName}
                appWebsite={this.props.appWebsite}
                config={keplerGlConfig}
                options={uiState.exportMap}
                mapInfo={visState.mapInfo}
                onChangeExportMapFormat={uiStateActions.setExportMapFormat}
                onEditUserMapboxAccessToken={uiStateActions.setUserMapboxAccessToken}
                onChangeExportMapHTMLMode={uiStateActions.setExportHTMLMapMode}
                onChangeExportMapBranding={uiStateActions.setExportMapBranding}
                onChangeExportIncludeLayerApiKeys={uiStateActions.setExportIncludeLayerApiKeys}
                onChangeExportMapFileName={uiStateActions.setExportMapFileName}
                onMapInfoDraft={this._onMapInfoDraft}
                onPublishHtml={this._onPublishHtml}
                destination={this.state.exportMapDestination}
                onChangeDestination={this._onChangeExportMapDestination}
                onCancel={this._closeModal}
              />
            );
            modalProps = {
              title: 'modal.title.exportMap',
              cssStyle: ExportMapModalStyle,
              // The modal renders its own footer to publish the map
              footer:
                uiState.exportMap.format !== EXPORT_MAP_FORMATS.HTML ||
                this.state.exportMapDestination !== 'publish',
              onCancel: this._closeModal,
              onConfirm: this._onExportMap,
              confirmButton: {
                large: true,
                children: 'modal.button.export'
              }
            };
            break;
          }
          case EXPORT_VIDEO_ID:
            template = (
              <ExportVideoModal
                mapboxApiAccessToken={this.props.mapboxApiAccessToken}
                mapboxApiUrl={this.props.mapboxApiUrl}
                mapState={mapState}
                mapStyle={mapStyle}
                customGlobeBasemap={this.props.customGlobeBasemap}
                transformRequest={this.props.transformRequest}
                visState={visState}
                exportVideo={uiState.exportVideo}
                cameraAnimationEnabled={Boolean(uiState.mapControls?.cameraTour?.show)}
                containerW={containerW}
                visStateActions={visStateActions}
                uiStateActions={uiStateActions}
                onClose={this._closeModal}
              />
            );
            modalProps = {
              title: 'modal.title.exportVideo',
              cssStyle: ExportVideoModalStyle,
              footer: false,
              onCancel: this._closeModal
            };
            break;
          case ADD_MAP_STYLE_ID:
            template = (
              <AddMapStyleModal
                mapboxApiAccessToken={this.props.mapboxApiAccessToken}
                mapboxApiUrl={this.props.mapboxApiUrl}
                mapState={this.props.mapState}
                inputStyle={mapStyle.inputStyle}
                inputMapStyle={this.props.mapStyleActions.inputMapStyle}
                loadCustomMapStyle={this.props.mapStyleActions.loadCustomMapStyle}
              />
            );
            modalProps = {
              title: 'modal.title.addCustomMapboxStyle',
              cssStyle: '',
              footer: true,
              onCancel: this._closeModal,
              onConfirm: this._onAddCustomMapStyle,
              confirmButton: {
                large: true,
                disabled:
                  mapStyle.inputStyle.error ||
                  !mapStyle.inputStyle.url ||
                  !mapStyle.inputStyle.label,
                children: 'modal.button.addStyle'
              }
            };
            break;
          case SAVE_MAP_ID:
            template = (
              <SaveMapModal
                {...providerState}
                exportImage={uiState.exportImage}
                mapInfo={visState.mapInfo}
                fileName={uiState.exportMap.fileName}
                onChangeFileName={uiStateActions.setExportMapFileName}
                onMapInfoDraft={this._onMapInfoDraft}
                onSetMapInfo={this._onMapInfoDraft}
                cleanupExportImage={uiStateActions.cleanupExportImage}
                onUpdateImageSetting={uiStateActions.setExportImageSetting}
                onCancel={this._closeModal}
                onConfirm={provider => this._onSaveMap(provider, false)}
              />
            );
            modalProps = {
              title: 'modal.title.saveMap',
              cssStyle: '',
              footer: false
            };
            break;
          case OVERWRITE_MAP_ID:
            template = (
              <OverWriteMapModal
                {...providerState}
                title={get(visState, ['mapInfo', 'title']) ?? ''}
                onUpdateImageSetting={uiStateActions.setExportImageSetting}
                cleanupExportImage={uiStateActions.cleanupExportImage}
                onConfirm={this._onOverwriteMap}
                onCancel={this._closeModal}
              />
            );
            modalProps = {
              title: 'Overwrite Existing File?',
              cssStyle: smallModalCss,
              footer: false
            };
            break;
          case SHARE_MAP_ID:
            template = (
              <ShareMapModal
                {...providerState}
                exposedKeySources={getExposedKeySources({
                  datasets: visState.datasets,
                  config: visState.schema.getConfigToSave({mapStyle, visState, mapState, uiState}),
                  includeLayerApiKeys: uiState.exportMap?.includeLayerApiKeys,
                  includeStylePreviewKeys: true
                })}
                hasLayerApiKeys={hasLayerApiKeys(visState.datasets)}
                includeLayerApiKeys={uiState.exportMap?.includeLayerApiKeys}
                onChangeIncludeLayerApiKeys={uiStateActions.setExportIncludeLayerApiKeys}
                onExport={this._onShareMapUrl}
                cleanupExportImage={uiStateActions.cleanupExportImage}
                onUpdateImageSetting={uiStateActions.setExportImageSetting}
              />
            );
            modalProps = {
              title: 'modal.title.shareURL',
              cssStyle: '',
              onCancel: this._onCloseSaveMap
            };
            break;
          default:
            break;
        }
      }

      return rootNode ? (
        <ModalDialog
          parentSelector={() => rootNode as HTMLElement}
          isOpen={Boolean(currentModal)}
          onCancel={this._closeModal}
          {...modalProps}
          cssStyle={DefaultStyle.concat(modalProps.cssStyle)}
        >
          {template}
        </ModalDialog>
      ) : null;
    }
    /* eslint-enable complexity */
  }

  return ModalContainer;
}
