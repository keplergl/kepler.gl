// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {z} from 'zod';
import {layerVisConfigChange, layerVisualChannelConfigChange} from '@kepler.gl/actions';
import {SCALE_TYPES} from '@kepler.gl/constants';
import {getDonutCategories, isValidBitmapWarpGrid} from '@kepler.gl/layers';
import type {Layer} from '@kepler.gl/layers';
import type KeplerTable from '@kepler.gl/table';
import type {KeplerContext, RoomCommand} from './types';
import {buildDonutComposition, donutOptions} from './donut-options';
import {buildZarrLayer, zarrOptions} from './surface-layer-options';
import {
  buildModelMap,
  buildPatternMap,
  fillPatternsSchema,
  galleryModelIds,
  getFieldChannels,
  modelsSchema,
  numericFields
} from './layer-field-options';
import type {FieldBinding} from './layer-field-options';
import {getRasterChoices, getRasterPresetChanges} from './raster-options';

const fieldBinding = z
  .string()
  .min(1)
  .nullable()
  .optional()
  .describe('Numeric field name, or null to clear the binding.');
export const layerOptionsSchema = z
  .object({
    sizeField: fieldBinding,
    elevationOffsetField: fieldBinding
  })
  .catchall(
    z.union([
      z.number().finite(),
      z.boolean(),
      z.string(),
      z.null(),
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
  donut: donutOptions
    .optional()
    .describe('For donut layers: replaces the complete ordered category list.'),
  fillPatterns: fillPatternsSchema.optional(),
  models: modelsSchema.optional(),
  warp: z
    .array(z.tuple([z.number().finite(), z.number().finite()]))
    .nullable()
    .optional()
    .describe(
      'For bitmap layers: 9 or 25 row-major [x, y] grid points relative to the unrotated image, from [0, 0] at its top left to [1, 1] at its bottom right. Cells must not fold over. Null removes the warp.'
    ),
  wmsLayer: z
    .string()
    .min(1)
    .optional()
    .describe(
      'For WMS: a service layer name returned by map.get-layer-options or map.load-tileset.'
    ),
  arcgisLayer: z
    .string()
    .optional()
    .describe(
      'For ArcGIS: the name of a map sublayer (its id) or raster function returned by map.get-layer-options or map.load-tileset. An empty string selects the default view.'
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

const MAX_MAP_UNIT_RADIUS = 1e7;
const sizeUnitsDescription =
  'Units for point radii. auto: default zoom scaling. pixels: constant screen size. meters: ground size. ' +
  'common: meters at the equator, constant relative to the flat map at every latitude; meters on a globe. ' +
  'Applies to radius, or to radiusRange when a size field is set. ' +
  `meters and common accept radii up to ${MAX_MAP_UNIT_RADIUS}.`;

/** Radius limits are tuned for screen sizes; ground sizes need far larger values. */
function numberRange(key: string, range: number[], sizeUnits: unknown) {
  return ['radius', 'radiusRange'].includes(key) &&
    (sizeUnits === 'meters' || sizeUnits === 'common')
    ? [range[0], MAX_MAP_UNIT_RADIUS]
    : range;
}

const pointOpacityKeys = ['fillOpacityField', 'fillOpacityScale', 'fillOpacityRange'] as const;
const opacityScales = ['linear', 'identity'];

/** Opacity by field is optional on point layers, so it is not among their declared settings. */
function getPointOpacityChanges(
  layer: Layer,
  dataset: KeplerTable,
  options: Record<string, unknown>
): Record<string, unknown> {
  if (!pointOpacityKeys.some(key => key in options)) return {};
  const [name, scale, range] = pointOpacityKeys.map(
    key => (key in options ? options[key] : layer.config.visConfig[key]) ?? undefined
  );
  if (name === undefined) {
    if (options.fillOpacityScale || options.fillOpacityRange)
      throw new Error('fillOpacityScale and fillOpacityRange require fillOpacityField.');
    return Object.fromEntries(pointOpacityKeys.map(key => [key, undefined]));
  }
  if (!numericFields(dataset).some(field => field.name === name))
    throw new Error('fillOpacityField must name a numeric field in this dataset.');
  if (scale !== undefined && !opacityScales.includes(scale as string))
    throw new Error(`fillOpacityScale must be one of: ${opacityScales.join(', ')}.`);
  if (
    range !== undefined &&
    (!Array.isArray(range) || range.some(endpoint => endpoint < 0 || endpoint > 1))
  )
    throw new Error('fillOpacityRange must be two numbers in [0, 1].');
  return {
    fillOpacityField: name,
    fillOpacityScale: scale ?? 'linear',
    fillOpacityRange: range ?? [0, 1]
  };
}

export function validateLayerOptions(layer: Layer, dataset: KeplerTable, input: unknown) {
  const options = layerOptionsSchema.parse(input);
  const bindings: FieldBinding[] = [];
  for (const {fields, ...channel} of getFieldChannels(layer, dataset)) {
    const name = options[channel.key];
    if (name === undefined) continue;
    const field = name === null ? null : fields.find(f => f.name === name);
    if (field === undefined)
      throw new Error(
        `${channel.key} must name a ${
          channel.hasAssignments ? 'supported' : 'numeric'
        } field in this dataset.`
      );
    bindings.push({...channel, field});
    delete options[channel.key];
  }
  const changes: Record<string, unknown> = {};
  if (layer.type === 'point') {
    Object.assign(changes, getPointOpacityChanges(layer, dataset, options));
    for (const key of pointOpacityKeys) delete options[key];
  }
  const rasterChoices = getRasterChoices(layer, dataset);
  const settings = supportedOptions(layer);
  const sizeUnits = options.sizeUnits ?? layer.config.visConfig.sizeUnits;
  for (const [key, value] of Object.entries(options)) {
    if (key in rasterChoices) {
      if (!rasterChoices[key].includes(value as string))
        throw new Error(`${key} must be one of: ${rasterChoices[key].join(', ')}.`);
      continue;
    }
    if (key === 'valueThreshold' && layer.type === 'rasterTile') {
      if (value !== null && typeof value !== 'number')
        throw new Error('valueThreshold must be a number in source units, or null for no cutoff.');
      continue;
    }
    const setting = Object.prototype.hasOwnProperty.call(settings, key) ? settings[key] : undefined;
    if (!setting)
      throw new Error(`Unsupported option "${key}" for ${layer.type}. Use map.get-layer-options.`);
    if (setting.type === 'number') {
      const range = numberRange(key, setting.range, sizeUnits);
      if (setting.isRanged) {
        if (
          !Array.isArray(value) ||
          value.some(endpoint => endpoint < range[0] || endpoint > range[1])
        ) {
          throw new Error(`${key} must be two numbers in [${range.join(', ')}].`);
        }
      } else if (typeof value !== 'number' || value < range[0] || value > range[1]) {
        throw new Error(`${key} must be a number in [${range.join(', ')}].`);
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
      key === 'hillshadeField' &&
      value &&
      !dataset.fields.some(
        field => field.name === value && (field.type === 'integer' || field.type === 'real')
      )
    )
      throw new Error('Experimental hillshade requires a numeric elevation field in meters.');
    if (
      key === 'pulseTimeField' &&
      value &&
      !dataset.fields.some(field => field.name === value && field.type === 'timestamp')
    )
      throw new Error('pulseTimeField must name a timestamp field in this dataset.');
    if (
      key === 'drawOrderField' &&
      value &&
      !numericFields(dataset).some(field => field.name === value)
    )
      throw new Error('drawOrderField must name a numeric field in this dataset.');
  }
  if (layer.type === 'rasterTile') {
    Object.assign(changes, getRasterPresetChanges(layer, dataset, options));
  }
  return {options: {...changes, ...options}, bindings};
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
              ...('range' in setting
                ? {range: numberRange(key, setting.range, layer.config.visConfig.sizeUnits)}
                : {}),
              ...('options' in setting ? {options: setting.options} : {}),
              ...(key === 'sizeUnits' ? {description: sizeUnitsDescription} : {}),
              ...(key === 'hillshadeField'
                ? {
                    experimental: true,
                    description:
                      'Dense H3 terrain in meters at a single resolution. Choose an empty string to disable.',
                    options: [
                      '',
                      ...(ctx.getVisState().datasets[layer.config.dataId]?.fields ?? [])
                        .filter(field => field.type === 'integer' || field.type === 'real')
                        .map(field => field.name)
                    ]
                  }
                : {})
            }
          ])
        );
        const dataset = ctx.getVisState().datasets[layer.config.dataId];
        const names = (fields: {name: string}[]) => fields.map(({name}) => name);
        for (const {key, fields} of dataset?.fields.length
          ? getFieldChannels(layer, dataset)
          : []) {
          settings[key] = {
            type: 'select',
            value: layer.config[key]?.name ?? null,
            clearable: true,
            options: names(fields)
          };
        }
        for (const [key, options] of Object.entries(getRasterChoices(layer, dataset))) {
          settings[key] = {type: 'select', value: layer.config.visConfig[key], options};
        }
        if (settings.valueThreshold) {
          settings.valueThreshold = {
            type: 'number',
            value: layer.config.visConfig.valueThreshold ?? null,
            clearable: true,
            description:
              'Hides single-band values above this cutoff, in source units. Requires valueThresholdEnabled and the singleBand preset.'
          };
        }
        if (layer.type === 'point' && dataset?.fields.length) {
          const {fillOpacityField, fillOpacityScale, fillOpacityRange} = layer.config.visConfig;
          Object.assign(settings, {
            drawOrderField: {
              ...(settings.drawOrderField as object),
              options: ['', ...names(numericFields(dataset))]
            },
            fillOpacityField: {
              type: 'select',
              value: fillOpacityField ?? null,
              clearable: true,
              options: names(numericFields(dataset)),
              description:
                'Scales the opacity of each point. The linear scale maps the field to fillOpacityRange; identity reads values from 0 to 1.'
            },
            fillOpacityScale: {
              type: 'select',
              value: fillOpacityScale ?? null,
              options: opacityScales
            },
            fillOpacityRange: {
              type: 'number',
              isRanged: true,
              value: fillOpacityRange ?? null,
              range: [0, 1]
            }
          });
        }
        return {
          success: true,
          commandId: id,
          data: {
            layerId,
            layerType: layer.type,
            settings,
            ...(layer.getPresentationMetrics
              ? {presentationMetrics: layer.getPresentationMetrics()}
              : {}),
            ...(layer.supportsAgeStyle ? {ageStyle: layer.config.visConfig.ageStyle ?? null} : {}),
            ...(layer.type === 'geojson'
              ? {
                  fillPatterns: (layer.config.visConfig.fillPatternRange?.patternMap ?? []).map(
                    ([values, pattern]) => ({values, pattern})
                  )
                }
              : {}),
            ...(layer.type === '3D'
              ? {models: layer.config.visConfig.modelRange?.modelMap ?? [], galleryModelIds}
              : {}),
            ...(layer.type === 'bitmap'
              ? {warp: layer.config.visConfig.warpGrid?.points ?? null}
              : {}),
            ...(layer.type === 'donut'
              ? {donut: {categories: getDonutCategories(layer.config.visConfig.composition)}}
              : {}),
            ...(layer.type === 'zarr'
              ? {
                  zarr: {
                    variable: layer.config.visConfig.zarrVariable,
                    dimensionIndexes: layer.config.visConfig.dimensionIndexes,
                    axis: layer.config.visConfig.zarrAxis,
                    frame: layer.config.visConfig.zarrFrame,
                    rescale: layer.config.visConfig.rescale,
                    variables: ctx
                      .getVisState()
                      .datasets[layer.config.dataId]?.metadata?.variables?.map(variable => ({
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
            ...(layer.type === 'wms'
              ? {wmsLayers: ctx.getVisState().datasets[layer.config.dataId]?.metadata?.layers}
              : {}),
            ...(layer.type === 'arcgisImage'
              ? {
                  arcgisLayer: layer.config.visConfig.arcgisLayer?.name ?? '',
                  arcgisLayers: dataset?.metadata?.layers
                }
              : {})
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
      'Patch visual settings using keys from map.get-layer-options. Field settings such as sizeField, heightField, radiusField, coverageField or weightField take a field name, or null to clear it; heights need enable3d. For H3, elevationOffsetField sets the base and sizeField sets the height. For points, fillOpacityField scales the opacity of each point. For GeoJSON polygons, fillPatternField with fillPatterns sets patterns by category. For 3D layers, modelField with models picks a model per value. For STAC rasters, set preset, colormapId and singleBandName. Ranged settings (isRanged: true) accept two-number tuples, such as radiusRange: [1, 8], within the advertised range. For point, icon and GeoJSON point radii, sizeUnits selects auto, pixels, meters or common; set it together with radius. Supports feature ageStyle bands, point glow/pulse/ripple, heatmap surfaces, flow-field density/trails/timing, and model settings. Event pulses also require an enabled time filter on pulseTimeField. Use zarr for validated variable, dimension, axis, frame and rescale changes, and donut to replace the segments of a donut layer.',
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
        const {options: validated, bindings} = validateLayerOptions(
          layer,
          dataset,
          args.options ?? {}
        );
        let options: Record<string, unknown> = validated;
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
        if (args.donut) {
          if (layer.type !== 'donut') throw new Error('donut options require a donut layer.');
          options.composition = buildDonutComposition(dataset, args.donut);
        }
        const channelField = (key: string) => {
          const binding = bindings.find(item => item.key === key);
          return binding ? binding.field : layer.config[key];
        };
        const patternMap =
          args.fillPatterns &&
          buildPatternMap(layer, dataset, channelField('fillPatternField'), args.fillPatterns);
        if (args.models) {
          options.modelRange = {
            modelMap: buildModelMap(layer, dataset, channelField('modelField'), args.models)
          };
        }
        if (args.warp !== undefined) {
          if (layer.type !== 'bitmap') throw new Error('warp requires a bitmap layer.');
          if (args.warp && !isValidBitmapWarpGrid(args.warp))
            throw new Error('warp must be 9 or 25 [x, y] points whose cells do not fold over.');
          options.warpGrid = args.warp ? {points: args.warp} : {};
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
        if (args.arcgisLayer !== undefined) {
          if (layer.type !== 'arcgisImage')
            throw new Error('arcgisLayer requires an ArcGIS image layer.');
          const serviceLayer = dataset.metadata?.layers?.find(
            item => item.name === args.arcgisLayer
          );
          if (!serviceLayer) throw new Error(`ArcGIS layer "${args.arcgisLayer}" not found.`);
          options.arcgisLayer = serviceLayer;
        }
        if (!bindings.length && !patternMap && !Object.keys(options).length)
          throw new Error(
            'Provide options, ageStyle, donut, zarr, fillPatterns, models or warp settings to update.'
          );
        // Each change can replace the layer, so continue from its latest version.
        const current = () => ctx.getVisState().layers.find(l => l.id === layer.id) ?? layer;
        // These bindings reset assignments, so they come before the options that may set new ones.
        for (const {key, channel, field} of bindings.filter(item => item.hasAssignments)) {
          ctx.dispatch(layerVisualChannelConfigChange(current(), {[key]: field}, channel));
        }
        if (patternMap) {
          const assigned = Boolean(patternMap.length);
          ctx.dispatch(
            layerVisualChannelConfigChange(
              current(),
              {
                fillPatternScale: assigned ? SCALE_TYPES.customOrdinal : SCALE_TYPES.ordinal
              } as Partial<Layer['config']>,
              'fillPattern',
              {
                fillPatternRange: {
                  ...current().config.visConfig.fillPatternRange,
                  patternMap: assigned ? patternMap : null
                }
              }
            )
          );
        }
        const otherBindings = bindings.filter(item => !item.hasAssignments);
        for (const {key, channel, field} of otherBindings) {
          ctx.dispatch(layerVisualChannelConfigChange(current(), {[key]: field}, channel, options));
        }
        if (!otherBindings.length && Object.keys(options).length) {
          ctx.dispatch(layerVisConfigChange(current(), options));
        }
        return {
          success: true,
          commandId: id,
          data: {
            layerId: layer.id,
            options: {
              ...options,
              ...Object.fromEntries(bindings.map(({key, field}) => [key, field?.name ?? null]))
            },
            ...(args.fillPatterns ? {fillPatterns: args.fillPatterns} : {})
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
