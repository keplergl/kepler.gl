// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {z} from 'zod';
import {interactionConfigChange, layerConfigChange} from '@kepler.gl/actions';
import {LAYER_TYPES} from '@kepler.gl/constants';
import {getApplicationConfig} from '@kepler.gl/utils';
import type {KeplerContext, RoomCommand} from './types';

const targetSchema = z
  .object({
    dataId: z.string().min(1).optional().describe('Dataset ID. Provide dataId or layerId.'),
    layerId: z
      .string()
      .min(1)
      .optional()
      .describe('Layer ID, for fields of its own instead of the ones its dataset shows.')
  })
  .strict();
const setSchema = targetSchema.extend({
  fields: z
    .array(z.string().min(1))
    .nullable()
    .describe(
      'Exact dataset field names in display order. [] shows none. With layerId, null returns to the dataset’s fields.'
    )
});

// These layers show summaries or images instead of dataset rows.
const NON_FIELD_LAYERS: string[] = [
  LAYER_TYPES.arcgisImage,
  LAYER_TYPES.bitmap,
  LAYER_TYPES.contour,
  LAYER_TYPES.donut,
  LAYER_TYPES.flow,
  LAYER_TYPES.flowField,
  LAYER_TYPES.heatmap,
  LAYER_TYPES.rasterTile,
  LAYER_TYPES.tile3d,
  LAYER_TYPES.wms,
  LAYER_TYPES.zarr
];

function getTarget(ctx: KeplerContext, dataId: string) {
  const state = ctx.getVisState();
  const dataset = state.datasets[dataId];
  if (!dataset) throw new Error(`Dataset "${dataId}" not found.`);
  return {dataset, tooltip: state.interactionConfig.tooltip};
}

function getLayerTarget(ctx: KeplerContext, layerId: string) {
  const layer = ctx.getVisState().layers.find(({id}) => id === layerId);
  if (!layer) throw new Error(`Layer "${layerId}" not found.`);
  if (
    !getApplicationConfig().enableLayerTooltipFields ||
    NON_FIELD_LAYERS.includes(layer.type ?? '')
  )
    throw new Error(`Layer "${layerId}" does not support tooltip fields of its own.`);
  return {layer, ...getTarget(ctx, layer.config.dataId ?? '')};
}

function describeTarget(ctx: KeplerContext, {dataId, layerId}: z.infer<typeof targetSchema>) {
  if (Boolean(dataId) === Boolean(layerId)) throw new Error('Provide either dataId or layerId.');
  if (!layerId) return describeFields(ctx, dataId!);
  const {layer, dataset} = getLayerTarget(ctx, layerId);
  const shared = describeFields(ctx, dataset.id);
  const own = layer.config.tooltipFields;
  return {
    ...shared,
    layerId,
    usesDatasetFields: !own,
    // The dataset keeps the format of each field.
    fields: own
      ? own.map(name => shared.fields.find(field => field.name === name) ?? {name, format: null})
      : shared.fields
  };
}

function describeFields(ctx: KeplerContext, dataId: string) {
  const {dataset, tooltip} = getTarget(ctx, dataId);
  return {
    dataId,
    enabled: tooltip.enabled,
    fields: tooltip.config.fieldsToShow[dataId] ?? [],
    availableFields: dataset.fields.map(({name, type}) => ({name, type}))
  };
}

export function getTooltipFieldsCommand(ctx: KeplerContext): RoomCommand {
  const id = 'map.get-tooltip-fields';
  return {
    id,
    name: 'Get tooltip fields',
    group: 'Map',
    description:
      'Read the ordered tooltip fields and formats of a dataset or of one layer, available fields and global tooltip enabled state.',
    metadata: {readOnly: true, idempotent: true, riskLevel: 'low'},
    inputSchema: targetSchema,
    execute: (_execution, input) => {
      try {
        return {
          success: true,
          commandId: id,
          data: describeTarget(ctx, targetSchema.parse(input))
        };
      } catch (error) {
        return {
          success: false,
          commandId: id,
          error: error instanceof Error ? error.message : String(error)
        };
      }
    }
  };
}

export function getSetTooltipFieldsCommand(ctx: KeplerContext): RoomCommand {
  const id = 'map.set-tooltip-fields';
  return {
    id,
    name: 'Set tooltip fields',
    group: 'Map',
    description:
      'Select and order tooltip fields for one dataset, or for one layer with layerId, by exact field names; [] clears them. Preserves formats of retained fields, other datasets, tooltip enabled state and all unrelated interaction settings.',
    metadata: {readOnly: false, idempotent: true, riskLevel: 'low'},
    inputSchema: setSchema,
    execute: (_execution, input) => {
      try {
        const {fields, ...target} = setSchema.parse(input);
        const {dataId} = describeTarget(ctx, target);
        const {dataset, tooltip} = getTarget(ctx, dataId);
        const seen = new Set<string>();
        for (const name of fields ?? []) {
          if (!dataset.fields.some(field => field.name === name))
            throw new Error(`Field "${name}" not found in dataset "${dataId}".`);
          if (seen.has(name)) throw new Error(`Duplicate tooltip field "${name}".`);
          seen.add(name);
        }
        if (target.layerId) {
          const {layer} = getLayerTarget(ctx, target.layerId);
          ctx.dispatch(layerConfigChange(layer, {tooltipFields: fields ?? undefined}));
          return {success: true, commandId: id, data: describeTarget(ctx, target)};
        }
        if (!fields) throw new Error('fields can only be null with layerId.');
        const selected = fields.map(
          name =>
            tooltip.config.fieldsToShow[dataId]?.find(field => field.name === name) ?? {
              name,
              format: null
            }
        );
        ctx.dispatch(
          interactionConfigChange({
            ...tooltip,
            config: {
              ...tooltip.config,
              fieldsToShow: {...tooltip.config.fieldsToShow, [dataId]: selected}
            }
          })
        );
        return {success: true, commandId: id, data: describeTarget(ctx, target)};
      } catch (error) {
        return {
          success: false,
          commandId: id,
          error: error instanceof Error ? error.message : String(error)
        };
      }
    }
  };
}
