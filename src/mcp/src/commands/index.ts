// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {RoomCommand} from './types';
import type {KeplerContext} from './types';
import {getBasemapCommand} from './basemap-command';
import {getViewModeCommand} from './view-mode-command';
import {getVideoExportCommand} from './video-export-command';
import {getMapBoundaryCommand} from './boundary-command';
import {getAddLayerCommand} from './layer-creation-command';
import {
  getLayerOrderCommand,
  getCreateLayerGroupCommand,
  getMoveLayerToGroupCommand,
  getUngroupLayersCommand,
  getReorderLayersCommand,
  getSetLayerVisibilityCommand,
  getRemoveLayerCommand,
  getRemoveDatasetCommand
} from './layer-lifecycle-commands';
import {getUpdateLayerColorCommand} from './layer-style-command';
import {getLoadDataCommand} from './load-data-command';
import {getSaveDataCommand} from './save-data-command';
import {
  getOpenProjectCommand,
  getSaveProjectCommand,
  getProjectStatusCommand
} from './project-commands';
import {getTableCommand} from './table-command';
import {getAddColumnCommand} from './add-column-command';
import {getAddTimeFilterCommand} from './time-filter-command';
import {getFilterCommand} from './filter-command';
import {getTimeFilterCommand} from './shared-time-filter-command';
import {getDataPlaybackCommand} from './data-playback-command';
import {getToggleTimeFilterCommand} from './toggle-time-filter-command';
import {getSplitViewCommand} from './split-view-command';
import {getDatasetContextCommand} from './dataset-context-command';
import {getCameraBookmarksCommand, getCameraTourCommand} from './camera-commands';
import {getPropertyTransitionsCommand} from './property-transitions-command';
import {getEffectsCommand, getSetEffectCommand} from './effects-command';
import {
  getAddAnnotationCommand,
  getListAnnotationsCommand,
  getUpdateAnnotationCommand,
  getRemoveAnnotationCommand
} from './annotations-command';
import {getZoomFadeCommand} from './zoom-fade-command';
import {getLoadZarrCommand} from './load-zarr-command';
import {getLoadTilesetCommand} from './load-tileset-command';
import {getLayerOptionsCommand, getSetLayerOptionsCommand} from './layer-options-command';
import {getLayerLabelsCommand, getSetLayerLabelsCommand} from './layer-labels-command';
import {getTooltipFieldsCommand, getSetTooltipFieldsCommand} from './tooltip-fields-command';
import {getRenderPreviewCommand} from './render-preview-command';

/**
 * Owner string under which all kepler-ai commands are registered in the
 * room-store command registry. Used by `registerCommandsForOwner` /
 * `unregisterCommandsForOwner` in the host's store wiring.
 */
export const KEPLER_COMMAND_OWNER = 'kepler-ai';

/**
 * Build the kepler-gl map-mutation commands for a given `KeplerContext`.
 * Returns a map keyed by command id (e.g. `map.set-basemap`) so the registry
 * registration is a flat merge.
 */
export function getKeplerCommands(ctx: KeplerContext): Record<string, RoomCommand> {
  const commands = [
    getBasemapCommand(ctx),
    getViewModeCommand(ctx),
    getVideoExportCommand(ctx),
    getMapBoundaryCommand(ctx),
    getAddLayerCommand(ctx),
    getLayerOrderCommand(ctx),
    getCreateLayerGroupCommand(ctx),
    getMoveLayerToGroupCommand(ctx),
    getUngroupLayersCommand(ctx),
    getReorderLayersCommand(ctx),
    getSetLayerVisibilityCommand(ctx),
    getRemoveLayerCommand(ctx),
    getRemoveDatasetCommand(ctx),
    getUpdateLayerColorCommand(ctx),
    getLoadDataCommand(ctx),
    getOpenProjectCommand(ctx),
    getSaveProjectCommand(ctx),
    getProjectStatusCommand(ctx),
    getLoadZarrCommand(ctx),
    getLoadTilesetCommand(ctx),
    getLayerOptionsCommand(ctx),
    getSetLayerOptionsCommand(ctx),
    getLayerLabelsCommand(ctx),
    getSetLayerLabelsCommand(ctx),
    getTooltipFieldsCommand(ctx),
    getSetTooltipFieldsCommand(ctx),
    getCameraBookmarksCommand(ctx),
    getCameraTourCommand(ctx),
    getRenderPreviewCommand(ctx),
    getPropertyTransitionsCommand(ctx),
    getEffectsCommand(ctx),
    getSetEffectCommand(ctx),
    getAddAnnotationCommand(ctx),
    getListAnnotationsCommand(ctx),
    getUpdateAnnotationCommand(ctx),
    getRemoveAnnotationCommand(ctx),
    getZoomFadeCommand(ctx),
    getSaveDataCommand(ctx),
    getTableCommand(ctx),
    getAddColumnCommand(ctx),
    getAddTimeFilterCommand(ctx),
    getFilterCommand(ctx),
    getTimeFilterCommand(ctx),
    getDataPlaybackCommand(ctx),
    getToggleTimeFilterCommand(ctx),
    getSplitViewCommand(ctx),
    getDatasetContextCommand(ctx)
  ];
  return Object.fromEntries(commands.map(c => [c.id, c]));
}

export {getBasemapCommand} from './basemap-command';
export {getViewModeCommand} from './view-mode-command';
export {getVideoExportCommand} from './video-export-command';
export {getMapBoundaryCommand} from './boundary-command';
export {getAddLayerCommand, guessDefaultLayer} from './layer-creation-command';
export {
  getLayerOrderCommand,
  getCreateLayerGroupCommand,
  getMoveLayerToGroupCommand,
  getUngroupLayersCommand,
  getReorderLayersCommand,
  getSetLayerVisibilityCommand,
  getRemoveLayerCommand,
  getRemoveDatasetCommand
} from './layer-lifecycle-commands';
export {getUpdateLayerColorCommand} from './layer-style-command';
export {getLoadDataCommand} from './load-data-command';
export {
  getOpenProjectCommand,
  getSaveProjectCommand,
  getProjectStatusCommand
} from './project-commands';
export type {ProjectStatus} from './project-commands';
export {getLoadZarrCommand} from './load-zarr-command';
export {getCameraBookmarksCommand, getCameraTourCommand} from './camera-commands';
export {getRenderPreviewCommand} from './render-preview-command';
export {getPropertyTransitionsCommand} from './property-transitions-command';
export {getEffectsCommand, getSetEffectCommand} from './effects-command';
export {
  getAddAnnotationCommand,
  getListAnnotationsCommand,
  getUpdateAnnotationCommand,
  getRemoveAnnotationCommand
} from './annotations-command';
export {getZoomFadeCommand} from './zoom-fade-command';
export {getSaveDataCommand} from './save-data-command';
export {getTableCommand} from './table-command';
export {getAddColumnCommand} from './add-column-command';
export {getAddTimeFilterCommand} from './time-filter-command';
export {getFilterCommand} from './filter-command';
export {getTimeFilterCommand} from './shared-time-filter-command';
export {getDataPlaybackCommand} from './data-playback-command';
export {getToggleTimeFilterCommand} from './toggle-time-filter-command';
export {getSplitViewCommand} from './split-view-command';
export {getDatasetContextCommand} from './dataset-context-command';
export {toolToCommand, asInputSchema} from './command-wrappers';
export type {AnyTool, CommandMeta} from './command-wrappers';
export type {
  KeplerContext,
  PreviewFrameOptions,
  PreviewFrameImage,
  KeplerStateAccessors,
  VisState,
  RoomCommandResult,
  RoomCommandExecuteOutput,
  ToolDescriptor
} from './types';
export {
  datasetNameToTableName,
  convertArrowRowToObject,
  arrowTableToObjects,
  tableToLLMResult,
  formatResultsForLLM,
  NUMBER_OF_ROWS_RETURN_TO_LLM,
  LLM_PREVIEW_MAX_TOTAL_LENGTH,
  LLM_PREVIEW_MAX_VALUE_LENGTH,
  getValuesFromDataset,
  getValuesFromVectorTileLayer,
  isObjectColumn,
  isVectorTileLayer,
  stringifyObjectColumn,
  restoreObjectColumns,
  buildAddColumnPayload
} from './utils';

export {getLoadTilesetCommand} from './load-tileset-command';
export {getLayerOptionsCommand, getSetLayerOptionsCommand} from './layer-options-command';
export {getLayerLabelsCommand, getSetLayerLabelsCommand} from './layer-labels-command';
export {getTooltipFieldsCommand, getSetTooltipFieldsCommand} from './tooltip-fields-command';
