// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {z} from 'zod';
import {
  CHANNEL_SCALES,
  CHANNEL_SCALE_SUPPORTED_FIELDS,
  CUSTOM_SCENEGRAPH_MODEL_ID,
  FIELD_OPTS,
  SCALE_TYPES,
  SCENEGRAPH_LAYER_MODELS
} from '@kepler.gl/constants';
import type {Layer} from '@kepler.gl/layers';
import type KeplerTable from '@kepler.gl/table';
import type {PatternMap, ScenegraphModelMapEntry} from '@kepler.gl/types';

type DatasetField = KeplerTable['fields'][number];
type FieldChannel = {
  /** Config key that holds the field, such as heightField. */
  key: string;
  channel: string;
  /** Changing the field clears the assignments that name the old field's values. */
  hasAssignments: boolean;
  fields: DatasetField[];
};
export type FieldBinding = Omit<FieldChannel, 'fields'> & {field: DatasetField | null};

export function numericFields(dataset?: KeplerTable) {
  return (dataset?.fields ?? []).filter(({type}) => type === 'integer' || type === 'real');
}

/**
 * Settings a data field can drive, other than colors. Some layers inherit a size channel that
 * they do not draw: those have neither an accessor nor field types of their own.
 */
export function getFieldChannels(layer: Layer, dataset?: KeplerTable): FieldChannel[] {
  return Object.entries(layer.visualChannels)
    .filter(
      ([, {channelScaleType, accessor, supportedFieldTypes}]) =>
        channelScaleType !== CHANNEL_SCALES.color &&
        channelScaleType !== CHANNEL_SCALES.colorAggr &&
        (accessor ||
          supportedFieldTypes ||
          channelScaleType === CHANNEL_SCALES.sizeAggr ||
          channelScaleType === CHANNEL_SCALES.model)
    )
    .map(([channel, {field, channelScaleType}]) => {
      const hasAssignments =
        channelScaleType === CHANNEL_SCALES.pattern || channelScaleType === CHANNEL_SCALES.model;
      return {
        key: field,
        channel,
        hasAssignments,
        fields: hasAssignments
          ? (dataset?.fields ?? []).filter(({type}) =>
              CHANNEL_SCALE_SUPPORTED_FIELDS[channelScaleType].includes(type)
            )
          : numericFields(dataset)
      };
    });
}

const assignedValues = z
  .array(z.union([z.string(), z.number().finite(), z.boolean()]))
  .min(1)
  .describe('Exact values of the field. A value may appear in only one entry.');

export const fillPatternsSchema = z
  .array(z.object({values: assignedValues, pattern: z.string().min(1)}).strict())
  .describe(
    'For GeoJSON polygons with a categorical options.fillPatternField: replaces the pattern of each value. ' +
      'Other values use options.fillPattern. [] returns to automatic patterns.'
  );

export const modelsSchema = z
  .array(
    z
      .object({
        values: assignedValues,
        model: z.string().min(1).optional().describe('Gallery model id. Provide model or url.'),
        url: z
          .url({protocol: /^https?$/})
          .optional()
          .describe('glTF/GLB URL.'),
        scale: z.number().positive().optional().describe('Relative to the layer model size.'),
        angles: z
          .tuple([z.number().finite(), z.number().finite(), z.number().finite()])
          .optional()
          .describe('[roll, pitch, yaw] in degrees, added to the layer angles.')
      })
      .strict()
  )
  .describe(
    'For 3D layers with options.modelField: replaces the model of each value. ' +
      'Other values use a model id, label or URL they name themselves, or else the layer model.'
  );

/** Reject values that were guessed rather than read from the data. */
function checkValues(dataset: KeplerTable, field: DatasetField, entries: {values: unknown[]}[]) {
  const missing = new Set<unknown>();
  for (const value of entries.flatMap(({values}) => values)) {
    if (missing.has(value)) throw new Error(`Value ${JSON.stringify(value)} is assigned twice.`);
    missing.add(value);
  }
  const sample = new Set<unknown>();
  for (let index = 0; index < dataset.length && missing.size; index++) {
    const raw = dataset.getValue(field.name, index);
    // Arrow integer columns can return bigint.
    const value = typeof raw === 'bigint' ? Number(raw) : raw;
    if (!missing.delete(value) && value !== null && value !== undefined && sample.size < 20) {
      sample.add(value);
    }
  }
  if (missing.size) {
    throw new Error(
      `Values ${JSON.stringify([...missing])} not found in "${field.name}". ` +
        `Values include ${JSON.stringify([...sample])}.`
    );
  }
}

export function buildPatternMap(
  layer: Layer,
  dataset: KeplerTable,
  field: DatasetField | null | undefined,
  entries: z.infer<typeof fillPatternsSchema>
): PatternMap {
  if (layer.type !== 'geojson') throw new Error('fillPatterns require a GeoJSON layer.');
  if (!field) throw new Error('fillPatterns require options.fillPatternField.');
  if (!FIELD_OPTS[field.type]?.scale.pattern?.includes(SCALE_TYPES.customOrdinal)) {
    throw new Error(
      `fillPatterns require a categorical field; "${field.name}" uses value ranges automatically.`
    );
  }
  const {options} = layer.visConfigSettings.fillPattern as {options: string[]};
  for (const {pattern} of entries) {
    if (!options.includes(pattern))
      throw new Error(`Pattern "${pattern}" must be one of: ${options.join(', ')}.`);
  }
  checkValues(dataset, field, entries);
  return entries.map(({values, pattern}) => [values as (string | number)[], pattern]);
}

export const galleryModelIds = SCENEGRAPH_LAYER_MODELS.map(({id}) => id).filter(
  id => id !== CUSTOM_SCENEGRAPH_MODEL_ID
);

export function buildModelMap(
  layer: Layer,
  dataset: KeplerTable,
  field: DatasetField | null | undefined,
  entries: z.infer<typeof modelsSchema>
): ScenegraphModelMapEntry[] {
  if (layer.type !== '3D') throw new Error('models require a 3D layer.');
  if (!field) throw new Error('models require options.modelField.');
  const modelMap = entries.map(({model, url, ...entry}) => {
    if (Boolean(model) === Boolean(url)) throw new Error('Provide either model or url.');
    if (model && !galleryModelIds.includes(model))
      throw new Error(`Model "${model}" must be one of: ${galleryModelIds.join(', ')}.`);
    return {...entry, ...(url ? {model: CUSTOM_SCENEGRAPH_MODEL_ID, url} : {model: model!})};
  });
  checkValues(dataset, field, entries);
  return modelMap;
}
