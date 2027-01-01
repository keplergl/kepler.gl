// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ActionTypes} from '@kepler.gl/actions';
import {handleActions} from 'redux-actions';
import * as visStateUpdaters from './vis-state-updaters';

/**
 * Important: Do not rename `actionHandler` or the assignment pattern of property value.
 * It is used to generate documentation
 */
const actionHandler = {
  [ActionTypes.SET_ADDITIONAL_ATTRIBUTIONS]: visStateUpdaters.setAdditionalAttributionsUpdater,
  [ActionTypes.SET_CAMERA_BOOKMARKS]: visStateUpdaters.setCameraBookmarksUpdater,
  [ActionTypes.SET_CAMERA_TOUR]: visStateUpdaters.setCameraTourUpdater,
  [ActionTypes.ADD_FILTER]: visStateUpdaters.addFilterUpdater,

  [ActionTypes.CREATE_OR_UPDATE_FILTER]: visStateUpdaters.createOrUpdateFilterUpdater,

  [ActionTypes.ADD_LAYER]: visStateUpdaters.addLayerUpdater,

  [ActionTypes.APPLY_FILTER_CONFIG]: visStateUpdaters.applyFilterConfigUpdater,

  [ActionTypes.APPLY_LAYER_CONFIG]: visStateUpdaters.applyLayerConfigUpdater,

  [ActionTypes.DUPLICATE_LAYER]: visStateUpdaters.duplicateLayerUpdater,

  [ActionTypes.SET_FILTER_VIEW]: visStateUpdaters.setFilterViewUpdater,

  [ActionTypes.INTERACTION_CONFIG_CHANGE]: visStateUpdaters.interactionConfigChangeUpdater,

  [ActionTypes.LAYER_CLICK]: visStateUpdaters.layerClickUpdater,

  [ActionTypes.LAYER_CONFIG_CHANGE]: visStateUpdaters.layerConfigChangeUpdater,

  [ActionTypes.LAYER_SET_IS_VALID]: visStateUpdaters.layerSetIsValidUpdater,

  [ActionTypes.LAYER_HOVER]: visStateUpdaters.layerHoverUpdater,

  [ActionTypes.LAYER_TYPE_CHANGE]: visStateUpdaters.layerTypeChangeUpdater,

  [ActionTypes.LAYER_VIS_CONFIG_CHANGE]: visStateUpdaters.layerVisConfigChangeUpdater,

  [ActionTypes.LAYER_TOGGLE_VISIBILITY]: visStateUpdaters.layerToggleVisibilityUpdater,

  [ActionTypes.LAYER_TEXT_LABEL_CHANGE]: visStateUpdaters.layerTextLabelChangeUpdater,

  [ActionTypes.LAYER_VISUAL_CHANNEL_CHANGE]: visStateUpdaters.layerVisualChannelChangeUpdater,

  [ActionTypes.LAYER_COLOR_UI_CHANGE]: visStateUpdaters.layerColorUIChangeUpdater,

  [ActionTypes.TOGGLE_LAYER_ANIMATION]: visStateUpdaters.toggleLayerAnimationUpdater,

  [ActionTypes.TOGGLE_LAYER_ANIMATION_CONTROL]: visStateUpdaters.toggleLayerAnimationControlUpdater,

  [ActionTypes.LOAD_FILES]: visStateUpdaters.loadFilesUpdater,

  [ActionTypes.LOAD_FILES_ERR]: visStateUpdaters.loadFilesErrUpdater,

  [ActionTypes.CHANGE_STAGED_COLUMN_TYPES]: visStateUpdaters.changeStagedColumnTypesUpdater,

  [ActionTypes.CHANGE_STAGED_COLUMN_TYPES_SUCCESS]:
    visStateUpdaters.changeStagedColumnTypesSuccessUpdater,

  [ActionTypes.CHANGE_STAGED_COLUMN_TYPES_ERROR]:
    visStateUpdaters.changeStagedColumnTypesErrorUpdater,

  [ActionTypes.CLEAR_STAGED_LOADED_FILES]: visStateUpdaters.clearStagedLoadedFilesUpdater,

  [ActionTypes.LOAD_NEXT_FILE]: visStateUpdaters.loadNextFileUpdater,

  [ActionTypes.EXPAND_ZIP_ARCHIVE_SUCCESS]: visStateUpdaters.expandZipArchiveSuccessUpdater,

  [ActionTypes.LOAD_FILE_STEP_SUCCESS]: visStateUpdaters.loadFileStepSuccessUpdater,

  [ActionTypes.MAP_CLICK]: visStateUpdaters.mapClickUpdater,

  [ActionTypes.MOUSE_MOVE]: visStateUpdaters.mouseMoveUpdater,

  [ActionTypes.RECEIVE_MAP_CONFIG]: visStateUpdaters.receiveMapConfigUpdater,

  [ActionTypes.REMOVE_DATASET]: visStateUpdaters.removeDatasetUpdater,

  [ActionTypes.REMOVE_FILTER]: visStateUpdaters.removeFilterUpdater,

  [ActionTypes.REMOVE_LAYER]: visStateUpdaters.removeLayerFromMapUpdater,

  [ActionTypes.REORDER_LAYER]: visStateUpdaters.reorderLayerUpdater,

  [ActionTypes.ADD_LAYER_GROUP]: visStateUpdaters.addLayerGroupUpdater,

  [ActionTypes.REMOVE_LAYER_GROUP]: visStateUpdaters.removeLayerGroupUpdater,

  [ActionTypes.UPDATE_LAYER_GROUP]: visStateUpdaters.updateLayerGroupUpdater,

  [ActionTypes.ADD_LAYER_TO_LAYER_GROUP]: visStateUpdaters.addLayerToLayerGroupUpdater,

  [ActionTypes.REMOVE_LAYER_FROM_LAYER_GROUP]: visStateUpdaters.removeLayerFromLayerGroupUpdater,

  [ActionTypes.SWAP_LAYER_ORDER_ENTRIES]: visStateUpdaters.swapLayerOrderEntriesUpdater,

  [ActionTypes.RESET_MAP_CONFIG]: visStateUpdaters.resetMapConfigUpdater,

  [ActionTypes.SET_FILTER]: visStateUpdaters.setFilterUpdater,

  [ActionTypes.SET_FILTER_ANIMATION_TIME]: visStateUpdaters.setFilterAnimationTimeUpdater,

  [ActionTypes.SET_FILTER_ANIMATION_TIME_CONFIG]:
    visStateUpdaters.setFilterAnimationTimeConfigUpdater,

  [ActionTypes.SET_FILTER_ANIMATION_WINDOW]: visStateUpdaters.setFilterAnimationWindowUpdater,

  [ActionTypes.SET_FILTER_PLOT]: visStateUpdaters.setFilterPlotUpdater,

  [ActionTypes.SET_MAP_INFO]: visStateUpdaters.setMapInfoUpdater,

  [ActionTypes.SHOW_DATASET_TABLE]: visStateUpdaters.showDatasetTableUpdater,

  [ActionTypes.UPDATE_TABLE_COLOR]: visStateUpdaters.updateTableColorUpdater,

  [ActionTypes.REFRESH_DATASET]: visStateUpdaters.refreshDatasetUpdater,

  [ActionTypes.REFRESH_DATASET_SUCCESS]: visStateUpdaters.refreshDatasetSuccessUpdater,

  [ActionTypes.REFRESH_DATASET_ERROR]: visStateUpdaters.refreshDatasetErrorUpdater,

  [ActionTypes.REFRESH_DATASET_PROGRESS]: visStateUpdaters.refreshDatasetProgressUpdater,

  [ActionTypes.ADD_TO_DATASET]: visStateUpdaters.addToDatasetUpdater,

  [ActionTypes.UPDATE_DATASET_ROWS]: visStateUpdaters.updateDatasetRowsUpdater,

  [ActionTypes.REMOVE_FROM_DATASET]: visStateUpdaters.removeFromDatasetUpdater,

  [ActionTypes.TOGGLE_FILTER_ANIMATION]: visStateUpdaters.toggleFilterAnimationUpdater,

  [ActionTypes.UPDATE_FILTER_ANIMATION_SPEED]: visStateUpdaters.updateFilterAnimationSpeedUpdater,

  [ActionTypes.SET_ANIMATION_CONFIG]: visStateUpdaters.setAnimationConfigUpdater,

  [ActionTypes.SET_LAYER_ANIMATION_TIME]: visStateUpdaters.setLayerAnimationTimeUpdater,

  [ActionTypes.UPDATE_LAYER_ANIMATION_SPEED]: visStateUpdaters.updateLayerAnimationSpeedUpdater,

  [ActionTypes.TOGGLE_LAYER_FOR_MAP]: visStateUpdaters.toggleLayerForMapUpdater,

  [ActionTypes.TOGGLE_SPLIT_MAP]: visStateUpdaters.toggleSplitMapUpdater,

  [ActionTypes.UPDATE_LAYER_BLENDING]: visStateUpdaters.updateLayerBlendingUpdater,

  [ActionTypes.UPDATE_OVERLAY_BLENDING]: visStateUpdaters.updateOverlayBlendingUpdater,

  [ActionTypes.UPDATE_VIS_DATA]: visStateUpdaters.updateVisDataUpdater,

  [ActionTypes.RENAME_DATASET]: visStateUpdaters.renameDatasetUpdater,

  [ActionTypes.UPDATE_DATASET_PROPS]: visStateUpdaters.updateDatasetPropsUpdater,

  [ActionTypes.UPDATE_DATASET]: visStateUpdaters.updateDatasetUpdater,

  [ActionTypes.RENAME_TABLE_COLUMN]: visStateUpdaters.renameTableColumnUpdater,

  [ActionTypes.CHANGE_TABLE_COLUMN_TYPE]: visStateUpdaters.changeTableColumnTypeUpdater,

  [ActionTypes.DELETE_TABLE_COLUMN]: visStateUpdaters.deleteTableColumnUpdater,

  [ActionTypes.SET_FEATURES]: visStateUpdaters.setFeaturesUpdater,

  [ActionTypes.SET_EDITOR_FEATURE_PROPERTIES]: visStateUpdaters.setEditorFeaturePropertiesUpdater,

  [ActionTypes.DELETE_FEATURE]: visStateUpdaters.deleteFeatureUpdater,

  [ActionTypes.SET_POLYGON_FILTER_LAYER]: visStateUpdaters.setPolygonFilterLayerUpdater,

  [ActionTypes.SET_POLYGON_FILTER_ALL_LAYERS]: visStateUpdaters.setPolygonFilterAllLayersUpdater,

  [ActionTypes.SET_SELECTED_FEATURE]: visStateUpdaters.setSelectedFeatureUpdater,

  [ActionTypes.SET_EDITOR_MODE]: visStateUpdaters.setEditorModeUpdater,

  [ActionTypes.TOGGLE_EDITOR_VISIBILITY]: visStateUpdaters.toggleEditorVisibilityUpdater,

  [ActionTypes.CONVERT_EDITOR_FEATURES_TO_LAYER]:
    visStateUpdaters.convertEditorFeaturesToLayerUpdater,

  [ActionTypes.EXTRACT_DATA_FROM_FEATURE]: visStateUpdaters.extractDataFromFeatureUpdater,

  [ActionTypes.TOGGLE_FILTER_FEATURE]: visStateUpdaters.toggleFilterFeatureUpdater,

  [ActionTypes.APPLY_CPU_FILTER]: visStateUpdaters.applyCPUFilterUpdater,

  [ActionTypes.SORT_TABLE_COLUMN]: visStateUpdaters.sortTableColumnUpdater,

  [ActionTypes.PIN_TABLE_COLUMN]: visStateUpdaters.pinTableColumnUpdater,

  [ActionTypes.TOGGLE_TABLE_COLUMN_HIDDEN]: visStateUpdaters.toggleTableColumnHiddenUpdater,

  [ActionTypes.SHOW_ALL_TABLE_COLUMNS]: visStateUpdaters.showAllTableColumnsUpdater,

  [ActionTypes.COPY_TABLE_COLUMN]: visStateUpdaters.copyTableColumnUpdater,

  [ActionTypes.SET_COLUMN_DISPLAY_FORMAT]: visStateUpdaters.setColumnDisplayFormatUpdater,

  [ActionTypes.LOAD_COLUMN_STATS]: visStateUpdaters.loadColumnStatsUpdater,

  [ActionTypes.LOAD_COLUMN_STATS_SUCCESS]: visStateUpdaters.loadColumnStatsSuccessUpdater,

  [ActionTypes.LOAD_COLUMN_STATS_ERROR]: visStateUpdaters.loadColumnStatsErrorUpdater,

  [ActionTypes.NEXT_FILE_BATCH]: visStateUpdaters.nextFileBatchUpdater,

  [ActionTypes.PROCESS_FILE_CONTENT]: visStateUpdaters.processFileContentUpdater,

  [ActionTypes.SET_LAYER_ANIMATION_TIME_CONFIG]:
    visStateUpdaters.setLayerAnimationTimeConfigUpdater,

  [ActionTypes.LAYER_FILTERED_ITEMS_CHANGE]: visStateUpdaters.layerFilteredItemsChangeUpdater,

  [ActionTypes.WMS_FEATURE_INFO]: visStateUpdaters.wmsFeatureInfoUpdater,

  [ActionTypes.SYNC_TIME_FILTER_WITH_LAYER_TIMELINE]:
    visStateUpdaters.syncTimeFilterWithLayerTimelineUpdater,

  [ActionTypes.SYNC_TIME_FILTER_TIMELINE_MODE]: visStateUpdaters.setTimeFilterTimelineModeUpdater,

  [ActionTypes.ADD_EFFECT]: visStateUpdaters.addEffectUpdater,

  [ActionTypes.REORDER_EFFECT]: visStateUpdaters.reorderEffectUpdater,

  [ActionTypes.REMOVE_EFFECT]: visStateUpdaters.removeEffectUpdater,

  [ActionTypes.UPDATE_EFFECT]: visStateUpdaters.updateEffectUpdater,

  [ActionTypes.ADD_CHART]: visStateUpdaters.addChartUpdater,

  [ActionTypes.UPDATE_CHART]: visStateUpdaters.updateChartUpdater,

  [ActionTypes.REMOVE_CHART]: visStateUpdaters.removeChartUpdater,

  [ActionTypes.ADD_ANNOTATION]: visStateUpdaters.addAnnotationUpdater,

  [ActionTypes.REMOVE_ANNOTATION]: visStateUpdaters.removeAnnotationUpdater,

  [ActionTypes.UPDATE_ANNOTATION]: visStateUpdaters.updateAnnotationUpdater,

  [ActionTypes.DUPLICATE_ANNOTATION]: visStateUpdaters.duplicateAnnotationUpdater,

  [ActionTypes.SET_SELECTED_ANNOTATION]: visStateUpdaters.setSelectedAnnotationUpdater,

  [ActionTypes.CREATE_NEW_DATASET_SUCCESS]: visStateUpdaters.createNewDatasetSuccessUpdater,

  [ActionTypes.SET_LOADING_INDICATOR]: visStateUpdaters.setLoadingIndicatorUpdater,

  [ActionTypes.SET_LOADING_PROGRESS]: visStateUpdaters.setLoadingProgressUpdater,

  [ActionTypes.ADD_GROUP_BY]: visStateUpdaters.addGroupByUpdater,
  [ActionTypes.SET_GROUP_BY_CONFIG]: visStateUpdaters.setGroupByConfigUpdater,
  [ActionTypes.RUN_GROUP_BY]: visStateUpdaters.runGroupByUpdater,
  [ActionTypes.ADD_JOIN]: visStateUpdaters.addJoinUpdater,
  [ActionTypes.SET_JOIN_CONFIG]: visStateUpdaters.setJoinConfigUpdater,
  [ActionTypes.RUN_JOIN]: visStateUpdaters.runJoinUpdater,
  [ActionTypes.ADD_SPATIAL_JOIN]: visStateUpdaters.addSpatialJoinUpdater,
  [ActionTypes.SET_SPATIAL_JOIN_CONFIG]: visStateUpdaters.setSpatialJoinConfigUpdater,
  [ActionTypes.RUN_SPATIAL_JOIN]: visStateUpdaters.runSpatialJoinUpdater,
  [ActionTypes.ADD_SUITABILITY]: visStateUpdaters.addSuitabilityUpdater,
  [ActionTypes.SET_SUITABILITY_CONFIG]: visStateUpdaters.setSuitabilityConfigUpdater,
  [ActionTypes.RUN_SUITABILITY]: visStateUpdaters.runSuitabilityUpdater,
  [ActionTypes.ADD_CENTROIDS]: visStateUpdaters.addCentroidsUpdater,
  [ActionTypes.SET_CENTROIDS_CONFIG]: visStateUpdaters.setCentroidsConfigUpdater,
  [ActionTypes.RUN_CENTROIDS]: visStateUpdaters.runCentroidsUpdater,
  [ActionTypes.REMOVE_DATASET_OP]: visStateUpdaters.removeDatasetOpUpdater
};

// construct vis-state reducer
export const visStateReducerFactory = (initialState = {}) =>
  // @ts-expect-error
  handleActions(actionHandler, {
    ...visStateUpdaters.INITIAL_VIS_STATE,
    ...initialState,
    initialState
  });

export default visStateReducerFactory();
