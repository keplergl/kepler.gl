// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {RoomCommand} from './types';
import {z} from 'zod';
import {
  ALL_FIELD_TYPES,
  CHANNEL_SCALES,
  DatasetType,
  FIELD_OPTS,
  GEOJSON_FIELDS
} from '@kepler.gl/constants';
import {COLUMN_MODE_GEOJSON, KeplerGlLayers, LayerClasses} from '@kepler.gl/layers';
import type KeplerTable from '@kepler.gl/table';
import type {Datasets} from '@kepler.gl/table';
import {findDefaultLayer, findMapBounds} from '@kepler.gl/reducers';
import {addLayer as addLayerAction, fitBounds} from '@kepler.gl/actions';
import type {KeplerContext} from './types';
import {buildDonutComposition, donutOptions} from './donut-options';
import {layerOptionsSchema, validateLayerOptions} from './layer-options-command';
import {
  buildSurfaceLayer,
  buildZarrLayer,
  contourOptions,
  voronoiOptions,
  zarrOptions
} from './surface-layer-options';

/**
 * Unique layer id. Date.now()-based ids can collide when multiple layers are
 * created within the same millisecond (rapid successive tool calls), producing
 * duplicate layer ids and unpredictable reducer behavior. Append a random
 * suffix — the same Math.random().toString(36) trick kepler's generateHashId
 * uses — so ids stay unique.
 */
function uniqueLayerId(prefix = 'layer'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function guessDefaultLayer(
  dataset: KeplerTable,
  layerType: string,
  options?: {countColumn?: string}
) {
  if (layerType === 'heatmap') {
    if (dataset.fieldPairs && dataset.fieldPairs.length > 0) {
      const props = dataset.fieldPairs.map(fieldPair => ({
        isVisible: true,
        label: 'Heatmap',
        columns: fieldPair.pair
      }));
      const layer = new LayerClasses.heatmap(props[0]);
      return layer;
    }
  } else if (layerType === 'hexagon') {
    if (dataset.fieldPairs && dataset.fieldPairs.length > 0) {
      const props = dataset.fieldPairs.map(fieldPair => ({
        isVisible: true,
        label: 'Hexbin',
        columns: fieldPair.pair
      }));
      const layer = new LayerClasses.hexagon(props[0]);
      return layer;
    }
  } else if (layerType === 'grid') {
    // Like hexagon, grid never appears among the auto-detected default layers.
    if (dataset.fieldPairs && dataset.fieldPairs.length > 0) {
      const layer = new LayerClasses.grid({
        isVisible: true,
        label: 'Grid',
        columns: dataset.fieldPairs[0].pair
      });
      return layer;
    }
  } else if (layerType === 'cluster') {
    if (dataset.fieldPairs && dataset.fieldPairs.length > 0) {
      const props = dataset.fieldPairs.map(fieldPair => ({
        isVisible: true,
        label: 'Cluster',
        columns: fieldPair.pair
      }));
      const layer = new LayerClasses.cluster(props[0]);
      return layer;
    }
  } else if (layerType === 'trip') {
    const layers = findDefaultLayer(dataset, [LayerClasses.trip] as any);
    const layer = layers.find(l => l.type === layerType);
    if (layer) return layer;
    throw new Error(
      `Failed to create a trip layer. Trip layer requires id, lat, lng, and timestamp columns.`
    );
  } else if (layerType === 'flow') {
    // Flow layers are never auto-detected (findDefaultLayerProps returns
    // {props: []}), so build one explicitly from the first two point lat/lng
    // field pairs — the same source/target pair logic the default arc layer
    // uses: pair[0] = origin (lat0/lng0), pair[1] = destination (lat1/lng1).
    // The count column (flow magnitude) is optional; without it every flow
    // renders at weight 1.
    const pairs = dataset.fieldPairs || [];
    if (pairs.length < 2) {
      throw new Error(
        `Failed to create a flow layer. Flow layer requires two point lat/lng pairs ` +
          `(origin + destination), e.g. origin_lat/origin_lng and dest_lat/dest_lng.`
      );
    }
    const columns: any = {
      lat0: pairs[0].pair.lat,
      lng0: pairs[0].pair.lng,
      lat1: pairs[1].pair.lat,
      lng1: pairs[1].pair.lng
    };
    if (options?.countColumn !== undefined) {
      const fieldIdx = dataset.getColumnFieldIdx(options.countColumn);
      if (fieldIdx < 0) {
        throw new Error(`Flow weight column "${options.countColumn}" not found.`);
      }
      columns.count = {value: options.countColumn, fieldIdx};
    }
    // LayerClasses' computed keys (keyMirror) aren't statically named, so
    // access flow like the trip branch accesses trip: through an `as any` cast.
    const layer = new (LayerClasses as any).flow({
      isVisible: true,
      label: `${pairs[0].defaultName} -> ${pairs[1].defaultName} flow`,
      columns
    });
    return layer;
  }
  const defaultLayers = findDefaultLayer(dataset, LayerClasses as any);
  const layer = defaultLayers.find(l => l.type === (layerType === 'h3' ? 'hexagonId' : layerType));
  // Return null (not a fallback to the first default layer) when the requested
  // type can't be created — silently substituting a different layer type (e.g.
  // requesting "h3" and getting a point layer) violates the command contract
  // and makes failures hard to diagnose. The caller errors clearly on null.
  return layer || null;
}

function buildPointLayer(dataset: KeplerTable, latitudeColumn?: string, longitudeColumn?: string) {
  if (!latitudeColumn || !longitudeColumn) {
    throw new Error('Provide both latitudeColumn and longitudeColumn.');
  }
  const lat = dataset.getColumnField(latitudeColumn);
  const lng = dataset.getColumnField(longitudeColumn);
  if (!lat || !lng) {
    const missing = !lat ? latitudeColumn : longitudeColumn;
    const available = dataset.fields.map(field => field.name).join(', ');
    throw new Error(
      `Column "${missing}" not found in dataset "${dataset.label}". Available columns: ${available}`
    );
  }

  const {PointLayer} = KeplerGlLayers;
  const match = PointLayer.findDefaultLayerProps(dataset).props.find(
    ({columns}) => columns?.lat.value === latitudeColumn && columns?.lng.value === longitudeColumn
  );
  const layer = new PointLayer({
    id: uniqueLayerId(),
    dataId: dataset.id,
    ...match,
    columns: match?.columns ?? {
      lat: {value: lat.name, fieldIdx: lat.fieldIdx},
      lng: {value: lng.name, fieldIdx: lng.fieldIdx}
    }
  });
  return layer.setInitialLayerConfig(dataset);
}

function buildGeojsonLayer(dataset: KeplerTable, geometryColumn: string) {
  const field = dataset.getColumnField(geometryColumn);
  if (!field) throw new Error(`Column "${geometryColumn}" not found.`);

  const layer = new KeplerGlLayers.GeojsonLayer({
    dataId: dataset.id,
    columns: {geojson: {value: field.name, fieldIdx: field.fieldIdx}}
  });
  layer.setInitialLayerConfig(dataset);
  // Arrow can expose encoded geometry as a plain field. Use the geometry types
  // the native initializer found, so validation does not parse the cells again.
  if (
    field.type !== ALL_FIELD_TYPES.geojson &&
    field.type !== ALL_FIELD_TYPES.geoarrow &&
    !Object.values(layer.meta.featureTypes ?? {}).some(Boolean)
  ) {
    throw new Error(`Column "${geometryColumn}" does not contain supported geometry.`);
  }
  return layer;
}

/** Points at the point geometries of a column, or at the centroids of its lines and polygons. */
function buildGeometryPointLayer(dataset: KeplerTable, geometryColumn: string) {
  const {columns} = buildGeojsonLayer(dataset, geometryColumn).config;
  const layer = new KeplerGlLayers.PointLayer({
    id: uniqueLayerId(),
    dataId: dataset.id,
    columnMode: COLUMN_MODE_GEOJSON,
    columns: {geojson: columns.geojson}
  });
  return layer.setInitialLayerConfig(dataset);
}

const additionalLayerTypes = [
  'a5',
  'geohash',
  'icon',
  '3D',
  'donut',
  'bitmap',
  'vectorTile',
  'rasterTile',
  'wms',
  'arcgisImage',
  'tile3d'
] as const;
const explicitColumns = z.record(z.string(), z.string().min(1));

function buildAdditionalLayer(
  dataset: KeplerTable,
  type: string,
  input: {
    columns?: Record<string, string>;
    latitudeColumn?: string;
    longitudeColumn?: string;
    geometryColumn?: string;
  }
) {
  const datasetTypes = {
    bitmap: DatasetType.BITMAP,
    vectorTile: DatasetType.VECTOR_TILE,
    rasterTile: DatasetType.RASTER_TILE,
    wms: DatasetType.WMS_TILE,
    arcgisImage: DatasetType.ARCGIS_IMAGE,
    tile3d: DatasetType.TILE_3D
  };
  if (datasetTypes[type] && dataset.type !== datasetTypes[type]) {
    throw new Error(`${type} requires a matching dataset imported with map.load-tileset.`);
  }
  const LayerClass = LayerClasses[type];
  const defaults = LayerClass.findDefaultLayerProps(dataset);
  const props = defaults.props?.[0] ?? defaults.altProps?.[0] ?? {};
  const names = explicitColumns.parse(input.columns === undefined ? {} : input.columns);
  if (Boolean(input.latitudeColumn) !== Boolean(input.longitudeColumn)) {
    throw new Error('Provide both latitudeColumn and longitudeColumn.');
  }
  if (input.geometryColumn && input.latitudeColumn)
    throw new Error('Choose geometry or latitude/longitude columns.');
  const isPositionLayer = ['icon', '3D', 'donut'].includes(type);
  if (isPositionLayer) {
    if (input.latitudeColumn && input.longitudeColumn) {
      names.lat = input.latitudeColumn;
      names.lng = input.longitudeColumn;
    } else if (!input.geometryColumn && !names.geojson) {
      // Complete a single mapped coordinate from its own pair, never another one.
      const pair = dataset.fieldPairs?.find(
        ({pair: {lat, lng}}) =>
          (!names.lat || names.lat === lat.value) && (!names.lng || names.lng === lng.value)
      )?.pair;
      if (pair) {
        names.lat ??= pair.lat.value;
        names.lng ??= pair.lng.value;
      }
      if (Boolean(names.lat) !== Boolean(names.lng)) {
        throw new Error('Provide both columns.lat and columns.lng.');
      }
    }
    if (input.geometryColumn) names.geojson = input.geometryColumn;
    if (names.geojson && (names.lat || names.lng)) {
      throw new Error('Choose geometry or latitude/longitude columns.');
    }
  }
  const columnMode = isPositionLayer
    ? names.geojson
      ? 'geojson'
      : names.lat
      ? 'points'
      : props.columnMode
    : props.columnMode;
  const layer = new LayerClass({...props, dataId: dataset.id, ...(columnMode ? {columnMode} : {})});
  const allowed = Object.keys(layer.config.columns);
  for (const [key, name] of Object.entries(names)) {
    if (!allowed.includes(key))
      throw new Error(`Unsupported ${type} column "${key}". Expected: ${allowed.join(', ')}.`);
    const fieldIdx = dataset.getColumnFieldIdx(name);
    const field = dataset.fields[fieldIdx];
    if (!field) throw new Error(`Column "${name}" not found.`);
    if (
      ['lat', 'lng', 'altitude', 'angle'].includes(key) &&
      !['real', 'integer'].includes(field.type)
    ) {
      throw new Error(`Column "${name}" must be numeric.`);
    }
    if (key === 'geojson' && !['geojson', 'geoarrow'].includes(field.type))
      throw new Error(`Column "${name}" must be geometry.`);
    layer.config.columns[key] = {value: name, fieldIdx};
  }
  const required =
    layer.supportedColumnModes?.find(mode => mode.key === layer.config.columnMode)
      ?.requiredColumns ?? layer.requiredLayerColumns;
  for (const key of required) {
    if (!layer.config.columns[key]?.value) throw new Error(`${type} requires columns.${key}.`);
  }
  return typeof layer.setInitialLayerConfig === 'function' && dataset.dataContainer
    ? layer.setInitialLayerConfig(dataset)
    : layer;
}

/** Column names the flow field layer resolves when the caller doesn't name them. */
const FLOW_FIELD_ALTITUDE_COLUMNS = ['altitude', 'alt', 'elevation', 'elev', 'elv', 'height', 'z'];
const FLOW_FIELD_MODES = ['UV', 'SPEED_DIR', 'ELEVATION'] as const;
type FlowFieldMode = (typeof FLOW_FIELD_MODES)[number];

type FlowFieldOptions = {
  mode?: FlowFieldMode;
  uColumn?: string;
  vColumn?: string;
  speedColumn?: string;
  directionColumn?: string;
  altitudeColumn?: string;
  colorBySpeed?: boolean;
};

/**
 * Flow Field is a vector/streamline layer: each row is a sample point carrying
 * a position plus a direction — u/v components, speed/direction, or an altitude
 * whose downhill gradient supplies the direction. Unlike the origin→destination
 * `flow` layer it needs no second point pair, and unlike `trip` it animates
 * itself, so no time filter belongs on it.
 */
function buildFlowFieldLayer(
  dataset: KeplerTable,
  position: {latitudeColumn?: string; longitudeColumn?: string},
  options: FlowFieldOptions = {}
) {
  const hasColumn = (name?: string) => !!name && dataset.getColumnFieldIdx(name) >= 0;
  const columnRef = (name: string) => {
    const fieldIdx = dataset.getColumnFieldIdx(name);
    if (fieldIdx < 0) {
      const available = dataset.fields?.map((f: any) => f.name).join(', ') ?? '';
      throw new Error(
        `Column "${name}" not found in dataset "${dataset.label}". Available columns: ${available}`
      );
    }
    return {value: name, fieldIdx};
  };

  // Position: explicit lat/lng, else the dataset's first detected point pair,
  // else a GeoJSON geometry column (one position per feature).
  let positionColumns: Record<string, any> | null = null;
  if (position.latitudeColumn && position.longitudeColumn) {
    positionColumns = {
      lat: columnRef(position.latitudeColumn),
      lng: columnRef(position.longitudeColumn)
    };
  } else {
    const pair = dataset.fieldPairs?.[0]?.pair;
    if (pair?.lat && pair?.lng) {
      positionColumns = {lat: pair.lat, lng: pair.lng};
    } else {
      const geoField = dataset.fields?.find(
        (f: any) => f.type === 'geojson' || GEOJSON_FIELDS.geojson.includes(f.name)
      );
      if (geoField) {
        positionColumns = {geojson: {value: geoField.name, fieldIdx: geoField.fieldIdx}};
      }
    }
  }
  if (!positionColumns) {
    throw new Error(
      'A flow field layer needs a position: lat/lng columns (auto-detected, or pass ' +
        'latitudeColumn/longitudeColumn) or a GeoJSON geometry column.'
    );
  }

  const altitudeName =
    options.altitudeColumn || FLOW_FIELD_ALTITUDE_COLUMNS.find(name => hasColumn(name)) || null;

  const mode: FlowFieldMode | null =
    options.mode ||
    (options.uColumn || options.vColumn || (hasColumn('u') && hasColumn('v'))
      ? 'UV'
      : options.speedColumn ||
        options.directionColumn ||
        (hasColumn('speed') && hasColumn('direction'))
      ? 'SPEED_DIR'
      : altitudeName
      ? 'ELEVATION'
      : null);
  if (!mode) {
    throw new Error(
      'A flow field layer needs a vector: u/v columns, speed/direction columns, or an ' +
        'altitude column (pass flowField.uColumn/vColumn/speedColumn/directionColumn/' +
        'altitudeColumn when the names differ).'
    );
  }

  let flowColumns: Record<string, any>;
  if (mode === 'UV') {
    flowColumns = {
      u: columnRef(options.uColumn || 'u'),
      v: columnRef(options.vColumn || 'v')
    };
  } else if (mode === 'SPEED_DIR') {
    flowColumns = {
      speed: columnRef(options.speedColumn || 'speed'),
      direction: columnRef(options.directionColumn || 'direction')
    };
  } else {
    if (!altitudeName) {
      throw new Error(
        'A flow field layer in ELEVATION mode needs an altitude column (pass flowField.altitudeColumn).'
      );
    }
    flowColumns = {altitude: columnRef(altitudeName)};
  }

  // UV and SPEED_DIR may also carry an altitude, which lifts the streamlines.
  const altitudeColumn =
    mode === 'ELEVATION' || !altitudeName ? {} : {altitude: columnRef(altitudeName)};

  const layer = new (LayerClasses as any).flowField({
    isVisible: true,
    label: 'Flow Field',
    color: [255, 255, 255],
    columnMode: mode,
    columns: {...positionColumns, ...flowColumns, ...altitudeColumn}
  });
  if (options.colorBySpeed) {
    layer.config.visConfig = {...layer.config.visConfig, colorBySpeed: true};
  }
  return layer;
}

function buildLayerConfig(
  layer: any,
  datasetId: string,
  layerName: string | undefined,
  sourceName: string,
  layerType: string
) {
  const layerId = layer.id || uniqueLayerId();
  const columns = layer.config?.columns || {};

  return {
    id: layerId,
    type: layer.type,
    config: {
      ...layer.config,
      dataId: datasetId,
      isVisible: true,
      label: layerName || `${sourceName}-${layerType}`,
      columns: Object.keys(columns).reduce<Record<string, any>>((acc, key) => {
        const column = columns[key];
        if (column) {
          acc[key] = column.value;
        }
        return acc;
      }, {}),
      visConfig: {
        ...layer.config?.visConfig
      }
    }
  };
}

function applyColorConfig(
  newLayer: any,
  dataset: KeplerTable,
  args: {
    simpleColor?: string;
    colorBy?: string;
    colorType?: 'breaks' | 'unique';
    colorMap?: Array<{value: string | number | null; color: string}>;
  }
) {
  if (args.simpleColor) {
    const color = args.simpleColor
      .replace(/[^\d,]/g, '')
      .split(',')
      .map(Number);
    if (color.length === 3) {
      newLayer.config.color = color;
      if (!args.colorBy) {
        // An automatically selected field would override the requested solid fill.
        newLayer.config.colorField = null;
      }
    }
  }

  const {colorBy, colorType, colorMap: providedColorMap} = args;

  if (colorBy) {
    const colorField = dataset.fields.find(f => f.name === colorBy);
    if (!colorField) {
      throw new Error(`Field ${colorBy} not found.`);
    }

    // For categorical (customOrdinal) color maps, every value becomes the scale
    // domain, so it must be a real value present in the data. The agent must not
    // invent category labels — get them via geoda.analysis (analysis: 'classify',
    // method: 'unique values'). Rejecting here turns a silent wrong render into a
    // recoverable error. Only run this when colorType is explicitly 'unique':
    // an omitted colorType defaults to a continuous (breaks) scale, whose
    // colorMap values are break boundaries, not data values.
    if (colorType === 'unique' && providedColorMap) {
      // Validate without materializing the whole column: scan rows, deleting
      // matches from a small `wanted` set (early-exit when all are found),
      // while collecting a small sample of actual values for the error message.
      // Scan ALL rows — a bounded sample (prefix OR fixed-stride) can
      // systematically miss a category that exists later in the data and
      // falsely report it as "not found". The early-exit keeps the common case
      // (all categories found early) fast; only a genuinely missing category
      // costs a full scan, which is the price of an accurate error.
      const wanted = new Set(providedColorMap.map(c => c.value));
      const sample: unknown[] = [];
      const seen = new Set<unknown>();
      for (let i = 0; i < dataset.length && wanted.size > 0; i++) {
        const v = dataset.getValue(colorBy, i);
        if (wanted.has(v)) {
          wanted.delete(v);
        } else if (!seen.has(v) && sample.length < 20) {
          seen.add(v);
          sample.push(v);
        }
      }
      if (wanted.size > 0) {
        const missing = [...wanted];
        throw new Error(
          `colorMap value(s) ${missing
            .map(v => JSON.stringify(v))
            .join(', ')} not found in field "${colorBy}". ` +
            `Actual unique values: ${sample.map(v => JSON.stringify(v)).join(', ')}${
              sample.length >= 20 ? ', …' : ''
            }. ` +
            `Call geoda.analysis (analysis: 'classify', method: 'unique values') to get the real values.`
        );
      }
    }

    const automaticScales = FIELD_OPTS[colorField.type]?.scale[CHANNEL_SCALES.color] ?? [];
    const categoricalScale = automaticScales.find(
      scale => scale === 'ordinal' || scale === 'customOrdinal'
    );
    const colorScale = providedColorMap?.length
      ? colorType === 'unique'
        ? 'customOrdinal'
        : 'custom'
      : colorType === 'unique' && categoricalScale
      ? categoricalScale
      : automaticScales[0];

    const colorRange = providedColorMap?.length
      ? ({
          name: 'color.customPalette',
          type: 'custom',
          category: 'Custom',
          colors: providedColorMap.map(c => c.color),
          colorMap: providedColorMap.map(c => [c.value, c.color])
        } as const)
      : null;

    if (newLayer.type === 'heatmap') {
      if (colorRange && providedColorMap && providedColorMap.length > 1) {
        newLayer.config.visConfig['colorRange'] = {...colorRange};
      }
    } else {
      if (colorScale) {
        newLayer.config['colorScale'] = colorScale;
        newLayer.config['strokeColorScale'] = colorScale;
      }
      newLayer.config['colorField'] = colorField;
      newLayer.config['strokeColorField'] = colorField;
      newLayer.config.visConfig['filled'] = true;
      if (colorRange) {
        newLayer.config.visConfig['colorRange'] = colorRange;
        newLayer.config.visConfig['strokeColorRange'] = colorRange;
      }
    }
  }
}

export const addLayerCommandId = 'map.add-layer' as const;

export function getAddLayerCommand(ctx: KeplerContext): RoomCommand {
  return {
    id: addLayerCommandId,
    name: 'Add map layer',
    group: 'Map',
    description: `Add a kepler.gl map layer from a dataset.
IMPORTANT: generated layer names must be unique.

LAYER TYPES:
- point: Point markers (requires lat/lng columns)
- flow: Origin->destination flow map (requires two point lat/lng pairs, auto-detected)
- flowField: Animated streamlines over a vector field (u/v, speed/direction, or altitude)
- h3: H3 hexagon cells (requires hexId column). Use options.elevationOffsetField for the base and options.sizeField with enable3d for extrusion.
- geojson: Polygon/geometry features (uses geometry column, usually auto-detected)
- hexagon: Hexagonal binning of points
- heatmap: Heat map visualization
- cluster: Clustered point visualization
- arc/line: Arc or line connections between points
- grid: Grid binning
- trip: Animated trip (flights, deliveries, vessels)
- s2: S2 geometry cells
- a5/geohash: Indexed cells (columns.token)
- icon: Markers with named icons at points or geometry centroids (columns.lat/lng/icon or geojson/icon)
- donut: Clustered composition rings at points or geometry centroids; each segment sums a numeric field (columns.lat/lng or geojson; required donut.categories)
- 3D: glTF models at points or geometry centroids (columns, options.scenegraph)
- bitmap/vectorTile/rasterTile/wms/arcgisImage/tile3d: Matching datasets imported with map.load-tileset
- contour: Density contours or a scalar surface (lat/lng or geometry; optional contour.weightColumn)
- voronoi: Nearest-site mosaic (lat/lng or geometry centroids; voronoi.boundsPadding)
- zarr: Raster variable from a Zarr dataset imported with map.load-zarr (zarr.variable, dimensionIndexes, axis, frame, rescale)

FLOW MAPS (layerType 'flow'):
For origin->destination flows use layerType 'flow' — a dedicated flow layer that draws
locations and weighted flows between them. It needs TWO point lat/lng pairs in the
dataset (source pair + destination pair), which are auto-detected. Prefer 'flow' over
'arc' for O-D flows; 'arc' draws straight great-circle lines without location clustering
or flow aggregation. To weight the flows by a value column (flow magnitude), pass
countColumn with the column name — omit it to render all flows at weight 1.

FLOW FIELD (layerType 'flowField'):
Animated streamlines over a vector field — wind, currents, or downhill flow. It is NOT
the origin->destination 'flow' layer: 'flow' joins two point pairs, 'flowField' draws
many short lines through a field of vectors, one row per sample point.
The direction comes from one of three column sets, auto-detected in this order:
- u/v components (default mode 'UV'), optionally with an altitude column
- speed + direction (mode 'SPEED_DIR')
- altitude only (mode 'ELEVATION'): the downhill gradient gives the direction
Position is lat/lng (auto-detected, or latitudeColumn/longitudeColumn) or a GeoJSON
geometry column. When the dataset names the columns differently, pass flowField.mode
plus flowField.uColumn/vColumn/speedColumn/directionColumn/altitudeColumn.
Set flowField.colorBySpeed true to color lines by local speed; otherwise simpleColor
applies. colorBy/colorMap do not apply to this layer. Do NOT add a time filter — the
flow field animates itself.

BASIC MAP:
- Use datasetName, latitudeColumn/longitudeColumn (for point maps), and layerType
- Omit color-related parameters for simple visualization, use simpleColor instead.

COLOR MAPPING:
- If user requests color visualization, use available columns in the dataset
- Use geoda.analysis (analysis: 'classify') to classify data into bins or unique values when needed
- For continuous data (colorType 'breaks'):
  [{value: 0, color: '#fee5d9'}, {value: 50, color: '#fcae91'}, {value: 100, color: '#fb6a4a'}, {value: null, color: '#de2d26'}]
  The last entry with value: null represents the color for the highest values
- For categorical data (colorType 'unique'):
  [{value: 'category1', color: '#1f77b4'}, {value: 'category2', color: '#ff7f0e'}]
  HARD RULE: the colorMap values MUST be the actual unique values present in the data.
  Call geoda.analysis (analysis: 'classify', method: 'unique values') first and use the
  returned uniqueValues verbatim. NEVER invent category labels from the field name —
  the command rejects values that do not exist in the data.
- If the user doesn't specify colors, omit colorBy/colorMap — kepler.gl applies its default color range automatically

For geojson datasets:
- Use geometryColumn: '_geojson' and layerType: 'geojson' to draw the geometries themselves
- Use geometryColumn: '_geojson' and layerType: 'point' for point styling such as radius by
  field, glow or neighbors. Lines and polygons are drawn at their centroid.
`,
    metadata: {readOnly: false, riskLevel: 'medium', idempotent: false},
    inputSchema: z.object({
      datasetName: z
        .string()
        .describe('The name (label) or id of the dataset. Prefer the label when known.'),
      latitudeColumn: z.string().optional(),
      longitudeColumn: z.string().optional(),
      geometryColumn: z
        .string()
        .optional()
        .describe('Geometry field for GeoJSON, point, contour or Voronoi.'),
      columns: explicitColumns
        .optional()
        .describe(
          'Explicit mappings for a5/geohash (token), icon (lat/lng/icon or geojson/icon), donut (lat/lng or geojson), or 3D (lat/lng/altitude or geojson).'
        ),
      options: layerOptionsSchema
        .optional()
        .describe(
          'Initial scalar or two-number range settings (e.g. radiusRange: [1, 8]); inspect map.get-layer-options to discover editable keys and limits.'
        ),
      contour: contourOptions.optional(),
      voronoi: voronoiOptions.optional(),
      zarr: zarrOptions.optional(),
      donut: donutOptions
        .optional()
        .describe('Required for layerType "donut": the numeric fields that form its segments.'),
      layerName: z
        .string()
        .optional()
        .describe('Generate a unique name for the layer based on the context.'),
      layerType: z.enum([
        'point',
        'flow',
        'flowField',
        'arc',
        'line',
        'grid',
        'hexagon',
        'geojson',
        'cluster',
        'heatmap',
        'h3',
        'trip',
        's2',
        'contour',
        'voronoi',
        'zarr',
        ...additionalLayerTypes
      ]),
      flowField: z
        .object({
          mode: z.enum(FLOW_FIELD_MODES).optional(),
          uColumn: z.string().optional(),
          vColumn: z.string().optional(),
          speedColumn: z.string().optional(),
          directionColumn: z.string().optional(),
          altitudeColumn: z.string().optional(),
          colorBySpeed: z.boolean().optional()
        })
        .optional()
        .describe(
          'For layerType "flowField" only: how the vector field is encoded. The mode is ' +
            'inferred from the columns (u/v, speed/direction, otherwise altitude); the ' +
            '*Column fields name the columns when they differ from those defaults.'
        ),
      simpleColor: z
        .string()
        .optional()
        .describe(
          'The color of the layer e.g. [255, 0, 0]. Only used for simple map visualization (no colorBy, colorType, colorMap).'
        ),
      colorBy: z.string().optional(),
      colorType: z.enum(['breaks', 'unique']).optional(),
      countColumn: z
        .string()
        .optional()
        .describe(
          'For layerType "flow" (and only flow): a numeric column whose value weights each flow (flow magnitude). Omit to render all flows at weight 1.'
        ),
      colorMap: z
        .array(
          z.object({
            value: z.union([z.string(), z.number(), z.null()]),
            color: z.string()
          })
        )
        .optional()
    }) as any,
    execute: async (_execCtx, input) => {
      const args = (input ?? {}) as {
        datasetName: string;
        columns?: Record<string, string>;
        options?: z.infer<typeof layerOptionsSchema>;
        layerName?: string;
        latitudeColumn?: string;
        longitudeColumn?: string;
        layerType: string;
        simpleColor?: string;
        colorBy?: string;
        colorType?: 'breaks' | 'unique';
        colorMap?: Array<{value: string | number | null; color: string}>;
        countColumn?: string;
        flowField?: FlowFieldOptions;
        geometryColumn?: string;
        contour?: z.infer<typeof contourOptions>;
        voronoi?: z.infer<typeof voronoiOptions>;
        zarr?: z.infer<typeof zarrOptions>;
        donut?: z.infer<typeof donutOptions>;
      };
      const {
        datasetName,
        layerName,
        latitudeColumn,
        longitudeColumn,
        geometryColumn,
        layerType,
        simpleColor,
        colorBy,
        colorType,
        colorMap,
        countColumn,
        flowField
      } = args;
      try {
        // Runtime guard: the bridge/webMCP call execute without zod parsing, so
        // a missing/invalid layerType must not fall through to
        // guessDefaultLayer's first-default-layer fallback (layerType is
        // required by the command contract).
        const VALID_LAYER_TYPES = [
          'point',
          'flow',
          'flowField',
          'arc',
          'line',
          'grid',
          'hexagon',
          'geojson',
          'cluster',
          'heatmap',
          'h3',
          'trip',
          's2',
          'contour',
          'voronoi',
          'zarr',
          ...additionalLayerTypes
        ];
        if (!layerType || !VALID_LAYER_TYPES.includes(layerType)) {
          throw new Error(
            `Invalid layerType "${String(layerType)}". Must be one of: ${VALID_LAYER_TYPES.join(
              ', '
            )}.`
          );
        }

        const visState = ctx.getVisState();
        const datasets: Datasets = visState.datasets;

        const datasetId = Object.keys(datasets).find(
          dataId => datasets[dataId].label === datasetName || dataId === datasetName
        );
        if (!datasetId) {
          throw new Error(`Dataset ${datasetName} not found.`);
        }

        const dataset = datasets[datasetId];
        // The flow field layer resolves its own columns (position + vector, in
        // one of three modes), so it does not go through guessDefaultLayer —
        // that path only auto-detects the u/v case and would ignore explicit
        // column names.
        if (
          layerType === 'point' &&
          geometryColumn !== undefined &&
          (latitudeColumn !== undefined || longitudeColumn !== undefined)
        ) {
          throw new Error('Choose geometry or latitude/longitude columns.');
        }
        const layer = additionalLayerTypes.includes(layerType as any)
          ? buildAdditionalLayer(dataset, layerType, args)
          : layerType === 'contour' || layerType === 'voronoi'
          ? buildSurfaceLayer(dataset, layerType, args)
          : layerType === 'zarr'
          ? buildZarrLayer(dataset, args.zarr)
          : layerType === 'flowField'
          ? buildFlowFieldLayer(dataset, {latitudeColumn, longitudeColumn}, flowField)
          : layerType === 'point' && (latitudeColumn !== undefined || longitudeColumn !== undefined)
          ? buildPointLayer(dataset, latitudeColumn, longitudeColumn)
          : layerType === 'point' && geometryColumn !== undefined
          ? buildGeometryPointLayer(dataset, geometryColumn)
          : layerType === 'geojson' && geometryColumn !== undefined
          ? buildGeojsonLayer(dataset, geometryColumn)
          : guessDefaultLayer(dataset, layerType, {countColumn});

        if (!layer) {
          throw new Error(
            `Could not create ${layerType} layer. Check that the dataset has the required columns.`
          );
        }

        if (layerType === 'donut') {
          if (simpleColor || colorBy || colorMap || colorType) {
            throw new Error(
              'donut colors its segments; use donut.categories[].color instead of ' +
                'simpleColor/colorBy/colorMap/colorType.'
            );
          }
          layer.config.visConfig = {
            ...layer.config.visConfig,
            composition: buildDonutComposition(dataset, args.donut)
          };
        }
        if (args.options !== undefined) {
          const {options, bindings} = validateLayerOptions(layer, dataset, args.options);
          layer.config.visConfig = {...layer.config.visConfig, ...options};
          for (const {key, field} of bindings) layer.config[key] = field;
        }
        const newLayer = buildLayerConfig(layer, datasetId, layerName, datasetName, layerType);
        if (['contour', 'zarr'].includes(layerType) && (colorBy || colorMap || colorType)) {
          throw new Error(
            `${layerType} colors its scalar surface; colorBy/colorMap/colorType do not apply.`
          );
        }
        applyColorConfig(newLayer, dataset, {simpleColor, colorBy, colorType, colorMap});

        ctx.dispatch(addLayerAction(newLayer, datasetId));

        // Center the map on the new layer's data bounds. `addDataToMap` with
        // `autoCreateLayers: false` (used by `map.load-data`) never fits bounds
        // because no layer exists at load time, and `addLayerUpdater` does not
        // center either — so fit here explicitly.
        const addedLayer = ctx.getVisState().layers.find(l => l.id === newLayer.id);
        const bounds = addedLayer ? findMapBounds([addedLayer]) : null;
        if (bounds) {
          ctx.dispatch(fitBounds(bounds));
        }

        const temporalFields = dataset.fields
          ?.filter((f: any) => f.type === 'timestamp' || f.type === 'date')
          .map((f: any) => f.name);
        const hasTemporalFields = temporalFields && temporalFields.length > 0;

        return {
          success: true,
          commandId: addLayerCommandId,
          data: {
            layerId: newLayer.id,
            details: `Map layer ${newLayer.id} has been added to the map.`,
            dateTimeColumns: hasTemporalFields ? temporalFields : undefined,
            dateTimeHint: hasTemporalFields
              ? `DateTime columns detected: ${temporalFields.join(
                  ', '
                )}. Use a TIMESTAMP column with map.add-time-filter for time-range animation; convert date-only columns to TIMESTAMP first.`
              : undefined
          }
        };
      } catch (error) {
        return {
          success: false,
          commandId: addLayerCommandId,
          error: error instanceof Error ? error.message : 'Unknown error',
          data: {
            instruction:
              'Try to fix the error. If the error persists, ask the user to try with different parameters.'
          }
        };
      }
    }
  };
}
