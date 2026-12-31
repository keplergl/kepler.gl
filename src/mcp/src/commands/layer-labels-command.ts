// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {z} from 'zod';
import {layerConfigChange} from '@kepler.gl/actions';
import {DEFAULT_TEXT_LABEL, LAYER_TEXT_CONFIGS} from '@kepler.gl/constants';
import {
  AGGREGATION_COUNT_LAYER_TYPES,
  COLUMN_MODE_GEOJSON,
  createPointCountLabelField,
  getTextLabelFields
} from '@kepler.gl/layers';
import type {LayerTextLabel} from '@kepler.gl/types';
import type {KeplerContext, RoomCommand} from './types';

const layerSchema = z.object({layerId: z.string().min(1)}).strict();
const channel = z.number().int().min(0).max(255);
const rgb = z.tuple([channel, channel, channel]);
const rgba = z.tuple([channel, channel, channel, channel]);
const bounded = (range: number[]) => z.number().min(range[0]).max(range[1]);
const labelSchema = z
  .object({
    field: z
      .union([z.string().min(1), z.array(z.string().min(1)).min(1)])
      .describe(
        'Dataset field name, or an array of names to show together as one label, one field per line.'
      ),
    angleField: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .describe('Point layers only: numeric field with the label rotation in degrees, or null.'),
    size: bounded(LAYER_TEXT_CONFIGS.fontSize.range).optional(),
    weight: bounded(LAYER_TEXT_CONFIGS.fontWeight.range).optional(),
    color: rgb.optional(),
    anchor: z.enum(['start', 'middle', 'end']).optional(),
    alignment: z.enum(['top', 'center', 'bottom']).optional(),
    offset: z.tuple([z.number().finite(), z.number().finite()]).optional(),
    outlineWidth: bounded(LAYER_TEXT_CONFIGS.outlineWidth.range).optional(),
    outlineColor: rgba.optional(),
    background: z.boolean().optional(),
    backgroundColor: rgba.nullable().optional(),
    collisionEnabled: z.boolean().optional()
  })
  .strict();
const setSchema = layerSchema.extend({
  labels: z
    .array(labelSchema)
    .describe(
      'Replace the ordered label list; [] clears it. Omitted styles preserve a matching field’s current styles, or use native defaults.'
    )
});

function getTarget(ctx: KeplerContext, layerId: string) {
  const {layers, datasets} = ctx.getVisState();
  const layer = layers.find(item => item.id === layerId);
  if (!layer) throw new Error(`Layer "${layerId}" not found.`);
  const dataset = datasets[layer.config.dataId];
  if (!dataset) throw new Error('Layer dataset not found.');
  const aggregation = AGGREGATION_COUNT_LAYER_TYPES.has(layer.type);
  const supported =
    aggregation ||
    ['point', 'icon', 'hexagonId', 'trip'].includes(layer.type) ||
    (layer.type === 'geojson' && layer.config.columnMode === COLUMN_MODE_GEOJSON);
  const fields = aggregation ? [createPointCountLabelField()] : dataset.fields;
  const angleFields =
    layer.type === 'point'
      ? dataset.fields.filter(({type}) => type === 'integer' || type === 'real')
      : [];
  return {layer, fields, supported, aggregation, angleFields};
}

/** A field name, or the list of names in a grouped label. */
function getLabelFieldNames({field}: LayerTextLabel): string | string[] {
  const names = getTextLabelFields(field).map(({name}) => name);
  return Array.isArray(field) ? names : names[0];
}

function describeLabels(ctx: KeplerContext, layerId: string) {
  const {layer, fields, supported, aggregation, angleFields} = getTarget(ctx, layerId);
  return {
    layerId,
    dataId: layer.config.dataId,
    supported,
    offsetSupported: aggregation,
    ...(angleFields.length ? {angleFields: angleFields.map(({name}) => name)} : {}),
    availableFields: supported ? fields.map(({name, type}) => ({name, type})) : [],
    labels: layer.config.textLabel
      .filter(label => label.field)
      .map(label => ({...label, field: getLabelFieldNames(label)}))
  };
}

export function getLayerLabelsCommand(ctx: KeplerContext): RoomCommand {
  const id = 'map.get-layer-labels';
  return {
    id,
    name: 'Get layer labels',
    group: 'Map',
    description:
      'Read field-bound layer labels, native styles, available fields and offset support. Use map.set-layer-labels to update them.',
    metadata: {readOnly: true, idempotent: true, riskLevel: 'low'},
    inputSchema: layerSchema,
    execute: (_execution, input) => {
      try {
        const {layerId} = layerSchema.parse(input);
        return {success: true, commandId: id, data: describeLabels(ctx, layerId)};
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

export function getSetLayerLabelsCommand(ctx: KeplerContext): RoomCommand {
  const id = 'map.set-layer-labels';
  return {
    id,
    name: 'Set layer labels',
    group: 'Map',
    description:
      'Bind labels to exact dataset field names on point, icon, GeoJSON (GeoJSON column mode), H3 or trip layers. Pass several field names for one label to group them, one per line. Point labels can rotate by a numeric angleField. Replace the ordered list; [] clears it. Cluster/grid/hexagon support only the synthetic pointCount field. Explicit nonzero pixel offsets work only on those aggregation layers; other layers position labels using anchor/alignment. Preserves unrelated layer settings.',
    metadata: {readOnly: false, idempotent: true, riskLevel: 'low'},
    inputSchema: setSchema,
    execute: (_execution, input) => {
      try {
        const {layerId, labels} = setSchema.parse(input);
        const {layer, fields, supported, aggregation, angleFields} = getTarget(ctx, layerId);
        if (!supported)
          throw new Error(
            `Layer "${layerId}" does not support native field labels in its current type/column mode.`
          );
        const findField = (name: string) => {
          const field = fields.find(item => item.name === name);
          if (!field)
            throw new Error(
              `Label field "${name}" not found. Use map.get-layer-labels for available fields.`
            );
          return field;
        };
        const seen = new Set<string>();
        const defaults =
          layer.getDefaultLayerConfig({dataId: layer.config.dataId}).textLabel?.[0] ??
          DEFAULT_TEXT_LABEL;
        const textLabel = labels.map(label => {
          const key = JSON.stringify(label.field);
          const current = layer.config.textLabel.find(
            item => item.field && JSON.stringify(getLabelFieldNames(item)) === key
          );
          let field: LayerTextLabel['field'];
          if (Array.isArray(label.field)) {
            if (aggregation) throw new Error('This layer can only label its point count.');
            if (new Set(label.field).size !== label.field.length)
              throw new Error(`Duplicate field in label ${key}.`);
            // An existing group keeps the format of each field.
            field = current?.field ?? label.field.map(name => ({field: findField(name)}));
          } else {
            field = findField(label.field);
          }
          if (label.angleField !== undefined && layer.type !== 'point')
            throw new Error('angleField requires a point layer.');
          if (label.angleField && !angleFields.some(({name}) => name === label.angleField))
            throw new Error('angleField must name a numeric field in this dataset.');
          if (seen.has(key)) throw new Error(`Duplicate label field ${key}.`);
          seen.add(key);
          if (!aggregation && label.offset?.some(value => value !== 0)) {
            throw new Error(
              'This layer positions labels using anchor/alignment; explicit pixel offsets are unsupported.'
            );
          }
          return {
            ...defaults,
            ...current,
            ...label,
            field
          };
        });
        ctx.dispatch(
          layerConfigChange(layer, {
            textLabel: textLabel.length ? textLabel : [{...defaults, field: null}]
          })
        );
        return {success: true, commandId: id, data: describeLabels(ctx, layerId)};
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
