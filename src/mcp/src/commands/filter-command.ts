// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {z} from 'zod';
import {
  createOrUpdateFilter,
  removeFilter,
  setFilter,
  setPolygonFilterLayer,
  setSelectedFeature
} from '@kepler.gl/actions';
import {
  ALL_FIELD_TYPES,
  DatasetType,
  EDITOR_AVAILABLE_LAYERS,
  FILTER_TYPES
} from '@kepler.gl/constants';
import type KeplerTable from '@kepler.gl/table';
import type {Feature, Filter} from '@kepler.gl/types';
import {getVisibleCounts} from './time-filter-state';
import type {KeplerContext, RoomCommand} from './types';

const MAX_LISTED_VALUES = 50;
const identifier = z.string().min(1);
const position = z.tuple([
  z.number().min(-180).max(180).describe('Longitude'),
  z.number().min(-90).max(90).describe('Latitude')
]);
const inputSchema = z
  .object({
    action: z.enum(['get', 'create', 'update', 'remove']),
    filterId: identifier
      .optional()
      .describe('Required for update and remove. Omit on get to list every filter.'),
    dataId: identifier.optional().describe('Dataset ID. Use with field to create a field filter.'),
    field: identifier
      .optional()
      .describe('Exact name of a number, string, H3, date or boolean field.'),
    value: z
      .union([
        z.boolean(),
        z.tuple([z.number().finite().nullable(), z.number().finite().nullable()]),
        z.array(z.union([z.string(), z.number().finite()])).min(1)
      ])
      .optional()
      .describe(
        'Rows to keep. Number field: inclusive [min, max], where null means the end of the data. ' +
          'String, H3 or date field: a list of exact values. Boolean field: true or false.'
      ),
    polygon: z
      .array(position)
      .min(3)
      .optional()
      .describe('Outline of a polygon filter as [longitude, latitude] points.'),
    layerIds: z
      .array(identifier)
      .min(1)
      .optional()
      .describe('Layers a polygon filter applies to. Required to create one.'),
    inverted: z
      .boolean()
      .optional()
      .describe('Keep the rows that do not match. Local datasets only.'),
    enabled: z.boolean().optional().describe('False keeps the filter but stops applying it.')
  })
  .strict();
type FilterInput = z.infer<typeof inputSchema>;
type FilterProps = Pick<Filter, 'type' | 'domain' | 'fieldType'>;
type FilterSource = {dataset?: KeplerTable; fieldName?: string};

/** Vector tiles store boolean filters as the number range 0 to 1. */
function isTileBoolean({type, fieldType}: FilterProps) {
  return type === FILTER_TYPES.range && fieldType === ALL_FIELD_TYPES.boolean;
}

function describeValue(filter: Filter) {
  const {value} = filter;
  return isTileBoolean(filter) && value?.[0] === value?.[1] ? Boolean(value?.[0]) : value;
}

function describeFilter(ctx: KeplerContext, filter: Filter) {
  const isPolygon = filter.type === FILTER_TYPES.polygon;
  const domain = Array.isArray(filter.domain) ? filter.domain : undefined;
  return {
    filterId: filter.id,
    type: filter.type,
    datasetIds: filter.dataId,
    ...(isPolygon
      ? {layerIds: filter.layerId ?? [], polygon: filter.value?.geometry?.coordinates?.[0]}
      : {
          fields: filter.name,
          value: describeValue(filter),
          domain: domain?.slice(0, MAX_LISTED_VALUES),
          ...(domain && domain.length > MAX_LISTED_VALUES ? {domainSize: domain.length} : {})
        }),
    inverted: Boolean(filter.inverted),
    enabled: filter.enabled !== false,
    visibleCounts: getVisibleCounts(ctx, filter.dataId)
  };
}

function getFilterField(dataset: KeplerTable | undefined, args: FilterInput) {
  if (!dataset) throw new Error(`Dataset "${args.dataId}" not found.`);
  const field = dataset.fields.find(({name}) => name === args.field);
  if (!field) throw new Error(`Field "${args.field}" not found in dataset "${args.dataId}".`);
  if (field.type === 'timestamp') throw new Error('Use map.time-filter for timestamp fields.');
  const props = dataset.getColumnFilterProps(field.name);
  const supportedTypes = dataset.supportedFilterTypes;
  if (!props?.type || (supportedTypes && !supportedTypes.includes(field.type)))
    throw new Error(`Field "${field.name}" of type ${field.type} cannot be filtered here.`);
  return props as unknown as FilterProps;
}

/**
 * Changes that apply a value. The domain of a tile field may only cover sampled values, so it
 * grows to include the requested ones, as it does when a saved map is opened.
 */
function getValueChanges(
  props: FilterProps,
  sources: FilterSource[],
  value: unknown
): [string, unknown][] {
  const {type, domain} = props;
  const tiles = sources.filter(({dataset}) => dataset?.type === DatasetType.VECTOR_TILE);
  let limits: any[] = Array.isArray(domain) ? domain : [];
  if (isTileBoolean(props)) {
    if (typeof value !== 'boolean') throw new Error('value must be true or false.');
    return [['value', value ? [1, 1] : [0, 0]]];
  }
  if (type === FILTER_TYPES.range) {
    // A tile field can lack a real domain: its ends are unknown, or only a placeholder for the
    // slider. Read the field, because the domain of a filter grows with the requested values.
    const fields = tiles.map(({dataset, fieldName}) =>
      dataset?.fields.find(({name}) => name === fieldName)
    );
    limits = [0, 1].map(end =>
      Number.isFinite(limits[end]) &&
      !fields.some(
        field =>
          field?.metadata?.emptyTileSample || !Number.isFinite(field?.filterProps?.domain?.[end])
      )
        ? limits[end]
        : undefined
    );
    if (!Array.isArray(value) || value.length !== 2 || value.some(v => typeof v === 'string'))
      throw new Error('value must be [min, max] for a number field.');
    const [min, max] = value.map((end, index) => end ?? limits[index]);
    if (!Number.isFinite(min) || !Number.isFinite(max))
      throw new Error('This field has no known range; provide both ends of value.');
    if (min > max || max < limits[0] || min > limits[1])
      throw new Error(
        `value must be ordered and overlap the data range ${JSON.stringify(limits)}.`
      );
    const applied = [Math.max(min, limits[0] ?? min), Math.min(max, limits[1] ?? max)];
    if (limits.every(end => end !== undefined)) return [['value', applied]];
    const ends = [...((domain ?? []) as number[]), ...applied].filter(Number.isFinite);
    return [
      ['domain', [Math.min(...ends), Math.max(...ends)]],
      ['value', applied]
    ];
  }
  if (type === FILTER_TYPES.select) {
    if (typeof value !== 'boolean') throw new Error('value must be true or false.');
    return [['value', value]];
  }
  if (type !== FILTER_TYPES.multiSelect)
    throw new Error('The value of this filter is not editable.');
  if (!Array.isArray(value) || value.includes(null))
    throw new Error('value must be a list of field values.');
  const known = new Set(limits);
  const missing = [...new Set(value)].filter(item => !known.has(item));
  const canExtend = tiles.length > 0 && missing.every(item => typeof item === 'string');
  if (missing.length && !canExtend)
    throw new Error(
      `Values ${JSON.stringify(missing)} not found. Values include ${JSON.stringify(
        limits.slice(0, 20)
      )}.`
    );
  return [
    ...(missing.length ? [['domain', [...limits, ...missing]] as [string, unknown]] : []),
    ['value', [...new Set(value)]]
  ];
}

function getPolygonLayers(ctx: KeplerContext, layerIds: string[]) {
  const {layers, datasets} = ctx.getVisState();
  return [...new Set(layerIds)].map(layerId => {
    const layer = layers.find(({id}) => id === layerId);
    if (!layer) throw new Error(`Layer "${layerId}" not found.`);
    const dataset = datasets[layer.config.dataId ?? ''];
    if (
      !EDITOR_AVAILABLE_LAYERS.includes(layer.type ?? '') ||
      !dataset ||
      dataset.disableDataOperation
    )
      throw new Error(`Layer "${layerId}" does not support polygon filters.`);
    return layer;
  });
}

function getPolygonFeature(points: number[][], base?: Feature): Feature {
  const [first] = points;
  const last = points[points.length - 1];
  const ring = first[0] === last[0] && first[1] === last[1] ? points : [...points, first];
  if (new Set(ring.map(String)).size < 3)
    throw new Error('polygon must have at least three different points.');
  const [lngs, lats] = [0, 1].map(axis => ring.map(point => point[axis]));
  return {
    ...base,
    type: 'Feature',
    id: base?.id ?? Math.random().toString(36).slice(2, 8),
    properties: {
      ...base?.properties,
      shape: 'Polygon',
      isClosed: true,
      bbox: [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]
    },
    geometry: {type: 'Polygon', coordinates: [ring]}
  } as Feature;
}

function createFilter(ctx: KeplerContext, args: FilterInput): string {
  const previous = new Set(ctx.getVisState().filters.map(({id}) => id));
  if (args.polygon || args.layerIds) {
    if (!args.polygon || !args.layerIds || args.dataId || args.field || args.value !== undefined)
      throw new Error(
        'A polygon filter takes polygon and layerIds, without dataId, field or value.'
      );
    const [layer, ...others] = getPolygonLayers(ctx, args.layerIds);
    const feature = getPolygonFeature(args.polygon);
    ctx.dispatch(setPolygonFilterLayer(layer, feature));
    if (others.length)
      ctx.dispatch(
        setFilter(ctx.getVisState().filters.length - 1, 'layerId', [
          layer.id,
          ...others.map(({id}) => id)
        ])
      );
    // Creating it selects the polygon for drawing, which would capture the next map click.
    ctx.dispatch(setSelectedFeature(null));
  } else {
    if (!args.dataId || !args.field || args.value === undefined)
      throw new Error('Provide dataId, field and value, or polygon and layerIds.');
    const dataset = ctx.getVisState().datasets[args.dataId];
    const changes = getValueChanges(
      getFilterField(dataset, args),
      [{dataset, fieldName: args.field}],
      args.value
    );
    const index = ctx.getVisState().filters.length;
    ctx.dispatch(createOrUpdateFilter(undefined, args.dataId, args.field));
    for (const [prop, value] of changes) ctx.dispatch(setFilter(index, prop, value));
  }
  const created = ctx.getVisState().filters.find(({id}) => !previous.has(id));
  if (!created) throw new Error('The filter could not be created.');
  return created.id;
}

function getFilterChanges(ctx: KeplerContext, filter: Filter, args: FilterInput) {
  if (args.dataId || args.field)
    throw new Error('dataId and field cannot change. Create a new filter instead.');
  const isPolygon = filter.type === FILTER_TYPES.polygon;
  if (isPolygon ? args.value !== undefined : args.polygon || args.layerIds)
    throw new Error(`This is a ${isPolygon ? 'polygon' : 'field'} filter.`);
  const changes: [string, unknown][] = [];
  if (args.value !== undefined) {
    const {datasets} = ctx.getVisState();
    const sources = filter.dataId.map((dataId, index) => ({
      dataset: datasets[dataId],
      fieldName: filter.name[index]
    }));
    changes.push(...getValueChanges(filter, sources, args.value));
  }
  if (args.polygon) changes.push(['value', getPolygonFeature(args.polygon, filter.value)]);
  if (args.layerIds)
    changes.push(['layerId', getPolygonLayers(ctx, args.layerIds).map(({id}) => id)]);
  return changes;
}

export function getFilterCommand(ctx: KeplerContext): RoomCommand {
  const id = 'map.filter';
  return {
    id,
    name: 'Filter data',
    group: 'Map',
    description:
      'List, create, update or remove map filters. Filter one dataset by a number range, a list of categories or a boolean, or filter layers by a polygon. ' +
      'Filters combine: a row must pass all of them. Get and remove also cover time filters; use map.time-filter to create or edit those. ' +
      'visibleCounts gives the rows left by all active filters per dataset, or null when they cannot be counted locally, as for tiles.',
    metadata: {readOnly: false, riskLevel: 'low'},
    inputSchema,
    execute: (_execution, input) => {
      try {
        const args = inputSchema.parse(input);
        const {filters, datasets} = ctx.getVisState();
        const existing = filters.find(filter => filter.id === args.filterId);
        if (args.filterId && args.action !== 'create' && !existing)
          throw new Error(`Filter "${args.filterId}" not found.`);

        if (args.action === 'get') {
          const listed = existing ? [existing] : filters;
          return {
            success: true,
            commandId: id,
            data: {filters: listed.map(filter => describeFilter(ctx, filter))}
          };
        }
        if (args.action === 'remove') {
          if (!existing) throw new Error('filterId is required for remove.');
          ctx.dispatch(removeFilter(filters.indexOf(existing)));
          return {
            success: true,
            commandId: id,
            data: {filterId: existing.id, visibleCounts: getVisibleCounts(ctx, existing.dataId)}
          };
        }

        let filterId = args.filterId;
        let changes: [string, unknown][] = [];
        if (args.action === 'update') {
          if (!existing) throw new Error('filterId is required for update.');
          if (existing.type === FILTER_TYPES.timeRange)
            throw new Error('Use map.time-filter to update time filters.');
          changes = getFilterChanges(ctx, existing, args);
        } else if (filterId) {
          throw new Error('filterId is assigned on create; omit it.');
        }
        const dataIds =
          existing?.dataId ??
          (args.dataId
            ? [args.dataId]
            : getPolygonLayers(ctx, args.layerIds ?? []).map(({config}) => config.dataId ?? ''));
        if (args.inverted && dataIds.some(dataId => datasets[dataId]?.disableDataOperation))
          throw new Error('Filters on this dataset cannot be inverted.');
        if (args.inverted !== undefined) changes.push(['inverted', args.inverted]);
        if (args.enabled !== undefined) changes.push(['enabled', args.enabled]);
        if (args.action === 'update' && !changes.length)
          throw new Error('Provide value, polygon, layerIds, inverted or enabled to update.');

        filterId ??= createFilter(ctx, args);
        const index = ctx.getVisState().filters.findIndex(filter => filter.id === filterId);
        for (const [prop, value] of changes) ctx.dispatch(setFilter(index, prop, value));
        return {
          success: true,
          commandId: id,
          data: describeFilter(ctx, ctx.getVisState().filters[index])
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
