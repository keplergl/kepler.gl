// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {z} from 'zod';
import {layerVisConfigChange, layerVisualChannelConfigChange} from '@kepler.gl/actions';
import type {Layer} from '@kepler.gl/layers';
import type KeplerTable from '@kepler.gl/table';
import type {KeplerContext, RoomCommand} from './types';
import {buildZarrLayer, zarrOptions} from './surface-layer-options';

export const layerOptionsSchema = z.record(
  z.string(),
  z.union([
    z.number().finite(),
    z.boolean(),
    z.string(),
    z.tuple([z.number().finite(), z.number().finite()])
  ])
);
const ageStyleSchema = z
  .object({
    timeField: z.string().min(1),
    stops: z
      .array(
        z
          .object({
            ageMs: z.number().finite().nonnegative(),
            opacity: z.number().min(0).max(1).optional(),
            color: z
              .tuple([
                z.number().int().min(0).max(255),
                z.number().int().min(0).max(255),
                z.number().int().min(0).max(255)
              ])
              .optional()
          })
          .strict()
      )
      .min(1)
  })
  .strict();
const inputSchema = z.object({
  layerId: z.string().min(1),
  options: layerOptionsSchema.optional(),
  ageStyle: ageStyleSchema
    .nullable()
    .optional()
    .describe(
      'Feature age bands relative to the upper bound of the first enabled time filter on timeField. ' +
        'Stops start at ageMs 0 and increase strictly; each needs opacity and/or RGB color. ' +
        'Opacity multiplies existing alpha; omitted channels keep the base style. Null clears the style.'
    ),
  zarr: zarrOptions.strict().optional(),
  wmsLayer: z
    .string()
    .min(1)
    .optional()
    .describe(
      'For WMS: a service layer name returned by map.get-layer-options or map.load-tileset.'
    )
});

/** Use the same settings and bounds as the layer controls, without allowing arbitrary config. */
function supportedOptions(layer: Layer) {
  return Object.fromEntries(
    Object.entries(layer.visConfigSettings).filter(
      ([key, setting]) =>
        ['number', 'boolean', 'input', 'select'].includes(setting.type) &&
        !['zarrVariable', 'zarrFrame'].includes(key) &&
        (!Array.isArray(setting.defaultValue) || (setting.type === 'number' && setting.isRanged))
    )
  );
}

function h3HeightFields(dataset: KeplerTable) {
  return dataset.fields.filter(field => field.type === 'integer' || field.type === 'real');
}

export function validateLayerOptions(layer: Layer, dataset: KeplerTable, input: unknown) {
  // H3 height is a visual channel. Keep the field out of visConfig.
  const {sizeField: name, ...options} = layerOptionsSchema.parse(input);
  if (name !== undefined && layer.type !== 'hexagonId')
    throw new Error('sizeField is only supported for H3 layers.');
  const sizeField =
    typeof name === 'string' && name.trim()
      ? h3HeightFields(dataset).find(field => field.name === name)
      : undefined;
  if (name !== undefined && !sizeField)
    throw new Error(
      'sizeField must name a numeric field in this dataset. Use map.get-layer-options.'
    );
  if (
    layer.type === 'hexagonId' &&
    !sizeField &&
    !h3HeightFields(dataset).some(field => field.name === layer.config.sizeField?.name)
  ) {
    if (options.hillshade === true) throw new Error('Hillshade requires a numeric sizeField.');
    if (options.enableWaterLevel === true)
      throw new Error('Water level requires a numeric sizeField in meters.');
  }
  const settings = supportedOptions(layer);
  for (const [key, value] of Object.entries(options)) {
    const setting = Object.prototype.hasOwnProperty.call(settings, key) ? settings[key] : undefined;
    if (!setting)
      throw new Error(`Unsupported option "${key}" for ${layer.type}. Use map.get-layer-options.`);
    if (setting.type === 'number') {
      if (setting.isRanged) {
        if (
          !Array.isArray(value) ||
          value.some(endpoint => endpoint < setting.range[0] || endpoint > setting.range[1])
        ) {
          throw new Error(`${key} must be two numbers in [${setting.range.join(', ')}].`);
        }
      } else if (
        typeof value !== 'number' ||
        value < setting.range[0] ||
        value > setting.range[1]
      ) {
        throw new Error(`${key} must be a number in [${setting.range.join(', ')}].`);
      }
    } else if (setting.type === 'boolean') {
      if (typeof value !== 'boolean') throw new Error(`${key} must be a boolean.`);
    } else {
      if (typeof value !== 'string') throw new Error(`${key} must be a string.`);
      if (setting.type === 'select' && setting.options.length && !setting.options.includes(value)) {
        throw new Error(`${key} must be one of: ${setting.options.join(', ')}.`);
      }
    }
    if (
      key === 'pulseTimeField' &&
      value &&
      !dataset.fields.some(field => field.name === value && field.type === 'timestamp')
    )
      throw new Error('pulseTimeField must name a timestamp field in this dataset.');
  }
  return {visConfig: options, sizeField};
}

export function getLayerOptionsCommand(ctx: KeplerContext): RoomCommand {
  const id = 'map.get-layer-options';
  return {
    id,
    name: 'Get layer options',
    group: 'Map',
    description:
      'Inspect editable visual settings, current values, ranges and choices for a layer. Use map.set-layer-options to update them. Zarr variable/dimension/axis changes use its zarr parameter.',
    metadata: {readOnly: true, riskLevel: 'low'},
    inputSchema: z.object({layerId: z.string().min(1)}),
    execute: (_execution, input) => {
      try {
        const {layerId} = z.object({layerId: z.string().min(1)}).parse(input);
        const layer = ctx.getVisState().layers.find(l => l.id === layerId);
        if (!layer) throw new Error(`Layer "${layerId}" not found.`);
        const settings: Record<string, unknown> = Object.fromEntries(
          Object.entries(supportedOptions(layer)).map(([key, setting]) => [
            key,
            {
              type: setting.type,
              value: layer.config.visConfig[key],
              ...(setting.type === 'number' && setting.isRanged ? {isRanged: true} : {}),
              ...('range' in setting ? {range: setting.range} : {}),
              ...('options' in setting ? {options: setting.options} : {})
            }
          ])
        );
        const dataset = ctx.getVisState().datasets[layer.config.dataId];
        if (layer.type === 'hexagonId' && dataset) {
          settings.sizeField = {
            type: 'select',
            value: layer.config.sizeField?.name ?? null,
            options: h3HeightFields(dataset).map(field => field.name)
          };
        }
        return {
          success: true,
          commandId: id,
          data: {
            layerId,
            layerType: layer.type,
            settings,
            ...(layer.supportsAgeStyle ? {ageStyle: layer.config.visConfig.ageStyle ?? null} : {}),
            ...(layer.type === 'zarr'
              ? {
                  zarr: {
                    variable: layer.config.visConfig.zarrVariable,
                    dimensionIndexes: layer.config.visConfig.dimensionIndexes,
                    axis: layer.config.visConfig.zarrAxis,
                    frame: layer.config.visConfig.zarrFrame,
                    rescale: layer.config.visConfig.rescale,
                    variables: dataset?.metadata?.variables?.map(variable => ({
                      path: variable.path,
                      dimensions: variable.nonSpatialDims.map(dimension => ({
                        name: dimension.name,
                        size: dimension.size,
                        kind: dimension.kind
                      })),
                      dataRange: variable.dataRange
                    }))
                  }
                }
              : {}),
            ...(layer.type === 'wms' ? {wmsLayers: dataset?.metadata?.layers} : {})
          }
        };
      } catch (error) {
        return {
          success: false,
          commandId: id,
          error: String(error instanceof Error ? error.message : error)
        };
      }
    }
  };
}

export function getSetLayerOptionsCommand(ctx: KeplerContext): RoomCommand {
  const id = 'map.set-layer-options';
  return {
    id,
    name: 'Set layer options',
    group: 'Map',
    description:
      'Patch visual settings using keys from map.get-layer-options. For H3, options.sizeField names a numeric height field. Set surface to true to hide column walls in 3D. Hillshade uses the numeric sizeField and preserves the color scale in 2D or 3D. Set enableWaterLevel with signed elevations in meters to animate waterLevel. showShoreline traces zero. Ranged settings (isRanged: true) accept two-number tuples, such as radiusRange: [1, 8], within the advertised range. Supports feature ageStyle bands, point glow/pulse/ripple, heatmap surfaces, flow-field density/trails/timing, and model settings. Event pulses also require an enabled time filter on pulseTimeField. Use zarr for validated variable, dimension, axis, frame and rescale changes.',
    metadata: {readOnly: false, riskLevel: 'low', idempotent: true},
    inputSchema,
    execute: (_execution, input) => {
      try {
        const args = inputSchema.parse(input);
        const {layers, datasets} = ctx.getVisState();
        const layer = layers.find(l => l.id === args.layerId);
        if (!layer) throw new Error(`Layer "${args.layerId}" not found.`);
        const dataset = datasets[layer.config.dataId];
        if (!dataset) throw new Error('Layer dataset not found.');
        const {visConfig, sizeField} = validateLayerOptions(layer, dataset, args.options ?? {});
        let options: Record<string, unknown> = visConfig;
        if (args.ageStyle !== undefined) {
          if (!layer.supportsAgeStyle)
            throw new Error(
              'ageStyle requires a point, arc, line, icon, H3, S2, A5, geohash or GeoJSON layer.'
            );
          const style = args.ageStyle;
          if (style) {
            if (
              !dataset.fields.some(
                field => field.name === style.timeField && field.type === 'timestamp'
              )
            )
              throw new Error('ageStyle.timeField must name a timestamp field in this dataset.');
            if (
              !style.stops.every(
                (stop, index, stops) =>
                  (index === 0 ? stop.ageMs === 0 : stop.ageMs > stops[index - 1].ageMs) &&
                  (stop.opacity !== undefined || stop.color !== undefined)
              )
            )
              throw new Error(
                'Age stops must start at 0, increase strictly, and specify opacity or color.'
              );
          }
          options.ageStyle = style ?? {};
        }
        if (args.zarr) {
          if (layer.type !== 'zarr') throw new Error('zarr options require a Zarr layer.');
          const previous = layer.config.visConfig;
          const variableChanged =
            args.zarr.variable !== undefined && args.zarr.variable !== previous.zarrVariable;
          const validated = buildZarrLayer(dataset, {
            variable: previous.zarrVariable ?? undefined,
            ...(!variableChanged
              ? {
                  dimensionIndexes: previous.dimensionIndexes,
                  axis: previous.zarrAxis?.kind ? previous.zarrAxis : undefined,
                  ...(!args.zarr.axis && !args.zarr.dimensionIndexes && previous.zarrFrame > 0
                    ? {frame: previous.zarrFrame}
                    : {}),
                  rescale: previous.rescale ?? undefined
                }
              : {}),
            ...args.zarr
          }).config.visConfig;
          const keys = ['zarrVariable', 'dimensionIndexes', 'zarrAxis', 'zarrFrame', 'rescale'];
          options = {
            ...options,
            ...Object.fromEntries(keys.map(key => [key, validated[key]])),
            ...(args.zarr.opacity !== undefined ? {opacity: args.zarr.opacity} : {})
          };
        }
        if (args.wmsLayer) {
          if (layer.type !== 'wms') throw new Error('wmsLayer requires a WMS layer.');
          const serviceLayer = dataset.metadata?.layers?.find(item => item.name === args.wmsLayer);
          if (!serviceLayer) throw new Error(`WMS service layer "${args.wmsLayer}" not found.`);
          options.wmsLayer = serviceLayer;
        }
        if (!sizeField && !Object.keys(options).length)
          throw new Error('Provide options, ageStyle or zarr settings to update.');
        if (sizeField) {
          const newConfig: Partial<Layer['config']> = {sizeField};
          ctx.dispatch(layerVisualChannelConfigChange(layer, newConfig, 'size', options));
        } else {
          ctx.dispatch(layerVisConfigChange(layer, options));
        }
        return {
          success: true,
          commandId: id,
          data: {
            layerId: layer.id,
            options: sizeField ? {...options, sizeField: sizeField.name} : options
          }
        };
      } catch (error) {
        return {
          success: false,
          commandId: id,
          error: String(error instanceof Error ? error.message : error)
        };
      }
    }
  };
}
