// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useMemo} from 'react';

import {
  EXPORT_DATA_ID,
  EXPORT_MAP_ID,
  EXPORT_VIDEO_ID,
  SHARE_MAP_ID,
  SIDEBAR_PANELS,
  OVERWRITE_MAP_ID,
  SAVE_MAP_ID,
  EXPORT_IMAGE_ID,
  ADD_DATA_ID,
  ADD_MAP_STYLE_ID
} from '@kepler.gl/constants';

import {BaseMap, Layers, FilterFunnel, PointerClick} from './common/icons';

import SidebarFactory from './side-panel/side-bar';
import PanelHeaderFactory from './side-panel/panel-header';
import PanelToggleFactory from './side-panel/panel-toggle';
import LayerManagerFactory from './side-panel/layer-manager';
import FilterManagerFactory from './side-panel/filter-manager';
import InteractionManagerFactory from './side-panel/interaction-manager';
import type {CameraTourConfigProps} from './side-panel/interaction-panel/camera-tour-config';
import MapManagerFactory from './side-panel/map-manager';
import CustomPanelsFactory from './side-panel/custom-panel';
import DatasetOpsPanelsFactory, {
  hasActiveDatasetOp
} from './side-panel/dataset-ops/dataset-ops-panels';

import styled, {useTheme} from 'styled-components';
import {SidePanelProps, SidePanelItem} from './types';

export const StyledSidePanelContent = styled.div<{$fill?: boolean}>`
  ${props => props.theme.sidePanelScrollBar};
  flex-grow: 1;
  min-width: 0;
  min-height: 0;
  padding: ${props => props.theme.sidePanelInnerPadding}px;
  overflow-y: ${props => (props.$fill ? 'hidden' : 'scroll')};
  overflow-x: hidden;
  display: ${props => (props.$fill ? 'flex' : 'block')};
  flex-direction: column;

  .side-panel__content__inner {
    display: flex;
    height: 100%;
    width: 100%;
    min-width: 0;
    flex-direction: column;
    flex: ${props => (props.$fill ? '1' : 'initial')};
    min-height: 0;
  }
`;

SidePanelFactory.deps = [
  SidebarFactory,
  PanelHeaderFactory,
  PanelToggleFactory,
  LayerManagerFactory,
  FilterManagerFactory,
  InteractionManagerFactory,
  MapManagerFactory,
  CustomPanelsFactory,
  DatasetOpsPanelsFactory
];

/**
 * Vertical sidebar containing input components for the rendering layers
 */
export default function SidePanelFactory(
  Sidebar: ReturnType<typeof SidebarFactory>,
  PanelHeader: ReturnType<typeof PanelHeaderFactory>,
  PanelToggle: ReturnType<typeof PanelToggleFactory>,
  LayerManager: ReturnType<typeof LayerManagerFactory>,
  FilterManager: ReturnType<typeof FilterManagerFactory>,
  InteractionManager: ReturnType<typeof InteractionManagerFactory>,
  MapManager: ReturnType<typeof MapManagerFactory>,
  CustomPanels: ReturnType<typeof CustomPanelsFactory>,
  DatasetOpsPanels: ReturnType<typeof DatasetOpsPanelsFactory>
) {
  // inject components
  const SIDEBAR_COMPONENTS = {
    layer: LayerManager,
    filter: FilterManager,
    interaction: InteractionManager,
    map: MapManager
  };

  const SIDEBAR_ICONS = {
    layer: props => <Layers {...props} height="18px" />,
    filter: props => <FilterFunnel {...props} height="18px" />,
    interaction: props => <PointerClick {...props} height="18px" />,
    map: props => <BaseMap {...props} height="18px" />
  };

  // We should defined sidebar panels here but keeping them for backward compatible
  const defaultSidePanels: SidePanelItem[] = SIDEBAR_PANELS.map(component => ({
    ...component,
    component: SIDEBAR_COMPONENTS[component.id],
    iconComponent: SIDEBAR_ICONS[component.id]
  }));

  const fullPanels = [...defaultSidePanels, ...(CustomPanels.panels || [])];

  const getCustomPanelProps = CustomPanels.getProps || (() => ({}));

  // eslint-disable-next-line max-statements
  const SidePanel: React.FC<SidePanelProps> & {defaultPanels: SidePanelProps['panels']} = (
    props: SidePanelProps
  ) => {
    const {
      appName,
      appWebsite,
      availableProviders = {},
      datasets,
      filters,
      layers,
      annotations = [],
      cameraBookmarks,
      cameraTour,
      layerBlending,
      overlayBlending,
      layerClasses,
      layerOrder,
      interactionConfig,
      panels = fullPanels,
      mapInfo = {},
      mapSaved,
      mapState,
      mapStateActions,
      mapStyle,
      mapStyleActions,
      onSaveMap,
      uiState,
      uiStateActions,
      visStateActions,
      version,
      width,
      groupBys,
      joins,
      suitabilities
    } = props;
    const {openDeleteModal, toggleModal, toggleSidePanel} = uiStateActions;
    const {activeSidePanel} = uiState;
    const cameraTourControl = uiState.mapControls
      ?.cameraTour as typeof uiState.mapControls.cameraTour & {
      settings?: {selection?: CameraTourConfigProps['selection']};
    };
    const {setMapInfo, showDatasetTable, updateTableColor} = visStateActions;
    const {hasShare, hasStorage} = availableProviders;

    const {title} = mapInfo;

    const isOpen = Boolean(activeSidePanel);

    const _onOpenOrClose = useCallback(
      () => toggleSidePanel(activeSidePanel ? '' : 'layer'),
      [activeSidePanel, toggleSidePanel]
    );

    const onClickExportImage = useCallback(() => toggleModal(EXPORT_IMAGE_ID), [toggleModal]);
    const onClickExportData = useCallback(() => toggleModal(EXPORT_DATA_ID), [toggleModal]);
    const onClickExportMap = useCallback(() => toggleModal(EXPORT_MAP_ID), [toggleModal]);
    const onClickExportVideo = useCallback(() => toggleModal(EXPORT_VIDEO_ID), [toggleModal]);
    const onClickSaveToStorage = useCallback(
      () => toggleModal(mapSaved ? OVERWRITE_MAP_ID : SAVE_MAP_ID),
      [mapSaved, toggleModal]
    );
    const onClickSaveAsToStorage = useCallback(() => {
      setMapInfo({
        title: `${title || 'Kepler.gl'} (Copy)`
      });

      toggleModal(SAVE_MAP_ID);
    }, [title, setMapInfo, toggleModal]);
    const onClickShareMap = useCallback(() => toggleModal(SHARE_MAP_ID), [toggleModal]);
    const onShowDatasetTable = useCallback(dataId => showDatasetTable(dataId), [showDatasetTable]);
    const onUpdateTableColor = useCallback(
      (dataId, newColor) => updateTableColor(dataId, newColor),
      [updateTableColor]
    );
    const onShowAddDataModal = useCallback(() => toggleModal(ADD_DATA_ID), [toggleModal]);
    const onShowAddMapStyleModal = useCallback(() => toggleModal(ADD_MAP_STYLE_ID), [toggleModal]);
    const onRemoveDataset = useCallback(dataId => openDeleteModal(dataId), [openDeleteModal]);

    const currentPanel = useMemo(
      () => panels.find(({id}) => id === activeSidePanel) || null,
      [activeSidePanel, panels]
    );

    const customPanelProps = useMemo(() => getCustomPanelProps(props), [props]) as Record<
      string,
      any
    >;
    const PanelComponent = currentPanel?.component;
    const theme = useTheme();
    const sidebarRight = width + theme.sidePanel.margin.left;
    const layerZoomPadding =
      PanelComponent === LayerManager &&
      width > 0 &&
      (!mapState?.width || sidebarRight < mapState.width)
        ? sidebarRight
        : 0;
    const panelMapStateActions = useMemo<typeof mapStateActions>(() => {
      if (!layerZoomPadding) {
        return mapStateActions;
      }

      return {
        ...mapStateActions,
        fitBounds: (bounds, padding = {left: layerZoomPadding}) =>
          mapStateActions.fitBounds(bounds, padding)
      };
    }, [mapStateActions, layerZoomPadding]);
    const datasetOpOpen = hasActiveDatasetOp(groupBys, joins, suitabilities);

    return (
      <Sidebar
        width={width}
        isOpen={isOpen}
        shouldShowCollapseButton={uiState.isSidePanelCloseButtonVisible}
        minifiedWidth={0}
        onOpenOrClose={_onOpenOrClose}
      >
        <PanelHeader
          appName={appName}
          version={version}
          appWebsite={appWebsite}
          visibleDropdown={uiState.visibleDropdown}
          showExportDropdown={uiStateActions.showExportDropdown}
          hideExportDropdown={uiStateActions.hideExportDropdown}
          onExportImage={onClickExportImage}
          onExportData={onClickExportData}
          onExportMap={onClickExportMap}
          onExportVideo={onClickExportVideo}
          onSaveMap={hasStorage ? onSaveMap : undefined}
          onSaveToStorage={hasStorage ? onClickSaveToStorage : null}
          onSaveAsToStorage={hasStorage && mapSaved ? onClickSaveAsToStorage : null}
          onShareMap={hasShare ? onClickShareMap : null}
        />
        {/* the next two components should be moved into one */}
        {/* but i am keeping them because of backward compatibility */}
        {datasetOpOpen ? null : (
          <PanelToggle
            panels={panels}
            activePanel={activeSidePanel}
            togglePanel={uiStateActions.toggleSidePanel}
          />
        )}
        <StyledSidePanelContent className="side-panel__content" $fill={datasetOpOpen}>
          <div className="side-panel__content__inner">
            {datasetOpOpen ? (
              <DatasetOpsPanels
                datasets={datasets}
                groupBys={groupBys}
                joins={joins}
                suitabilities={suitabilities}
                visStateActions={visStateActions}
              />
            ) : (
              <>
                {PanelComponent ? (
                  <PanelComponent
                    datasets={datasets}
                    filters={filters}
                    layers={layers}
                    annotations={annotations}
                    cameraBookmarks={cameraBookmarks}
                    cameraTour={cameraTour}
                    layerClasses={layerClasses}
                    layerOrder={layerOrder}
                    layerBlending={layerBlending}
                    overlayBlending={overlayBlending}
                    mapStyle={mapStyle}
                    mapState={mapState}
                    mapStyleActions={mapStyleActions}
                    mapStateActions={panelMapStateActions}
                    interactionConfig={interactionConfig}
                    removeDataset={onRemoveDataset}
                    showDatasetTable={onShowDatasetTable}
                    updateTableColor={onUpdateTableColor}
                    showAddDataModal={onShowAddDataModal}
                    showAddMapStyleModal={onShowAddMapStyleModal}
                    uiStateActions={uiStateActions}
                    visStateActions={visStateActions}
                    mapLegendActive={Boolean(uiState.mapControls?.mapLegend?.active)}
                    mapInfo={mapInfo}
                    cameraTourEnabled={uiState.mapControls?.cameraTour?.show !== false}
                    cameraTourPathVisible={Boolean(uiState.mapControls?.cameraTourPath?.show)}
                    cameraTourSelection={cameraTourControl?.settings?.selection}
                    cameraBookmarksEnabled={uiState.mapControls?.cameraBookmarks?.show === true}
                    mapInfoShow={uiState.mapControls?.mapInfo?.show !== false}
                    mapInfoActive={uiState.mapControls?.mapInfo?.active !== false}
                    panelMetadata={currentPanel}
                    panelListView={
                      currentPanel?.id === 'layer'
                        ? uiState.layerPanelListView
                        : currentPanel?.id === 'filter'
                        ? uiState.filterPanelListView
                        : null
                    }
                  />
                ) : null}
                <CustomPanels
                  {...customPanelProps}
                  activeSidePanel={activeSidePanel}
                  updateTableColor={onUpdateTableColor}
                />
              </>
            )}
          </div>
        </StyledSidePanelContent>
      </Sidebar>
    );
  };

  SidePanel.defaultPanels = fullPanels;
  return Object.assign(React.memo(SidePanel), {defaultPanels: fullPanels});
}
