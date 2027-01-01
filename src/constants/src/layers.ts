// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import keyMirror from 'keymirror';

import {
  AGGREGATION_TYPES,
  DEFAULT_LAYER_COLOR_PALETTE,
  DEFAULT_LAYER_COLOR_PALETTE_STEPS
} from './default-settings';
import {
  ColorRange,
  ColorUI,
  LayerTextConfig,
  LayerTextLabel,
  LayerVisConfigSettings,
  RGBAColor
} from '@kepler.gl/types';
import {ColorPalette, KEPLER_COLOR_PALETTES, colorPaletteToColorRange} from './color-palettes';

export type AggregationTypes = keyof typeof AGGREGATION_TYPES;

export const PROPERTY_GROUPS = keyMirror({
  color: null,
  stroke: null,
  radius: null,
  height: null,
  angle: null,
  scenegraph: null,
  // for heatmap aggregation
  cell: null,
  precision: null,
  display: null,
  interaction: null
});

export const DEFAULT_LAYER_OPACITY = 0.8;
/** Minimum grid / hexagon cell size in kilometers. Zero is invalid for aggregation. */
export const MIN_WORLD_UNIT_SIZE = 0.001;
export const DEFAULT_HIGHLIGHT_COLOR: RGBAColor = [252, 242, 26, 255];
export const DEFAULT_LAYER_LABEL = 'new layer';

export const DEFAULT_TEXT_LABEL: LayerTextLabel = {
  field: null,
  color: [255, 255, 255],
  size: 18,
  weight: 400,
  offset: [0, 0],
  anchor: 'start',
  alignment: 'center',
  outlineWidth: 0,
  outlineColor: [255, 0, 0, 255],
  background: false,
  backgroundColor: [0, 0, 200, 255],
  collisionEnabled: false
};

const DEFAULT_COLOR_PALETTE = KEPLER_COLOR_PALETTES.find(
  ({name}) => name === DEFAULT_LAYER_COLOR_PALETTE
) as ColorPalette;

export const DEFAULT_COLOR_RANGE = colorPaletteToColorRange(DEFAULT_COLOR_PALETTE, {
  reversed: false,
  steps: DEFAULT_LAYER_COLOR_PALETTE_STEPS
});

export const DEFAULT_CUSTOM_PALETTE: ColorRange = {
  name: 'color.customPalette',
  type: 'custom',
  category: 'Custom',
  colors: []
};

export const UNKNOWN_COLOR_KEY = '__unknownColor__';

export const DEFAULT_COLOR_UI: ColorUI = {
  // customPalette in edit
  customPalette: DEFAULT_CUSTOM_PALETTE,
  // show color sketcher modal
  showSketcher: false,
  // show color range selection panel
  showDropdown: false,
  // show color chart
  showColorChart: false,
  // color range selector config
  colorRangeConfig: {
    type: 'all',
    steps: 6,
    reversed: false,
    colorBlindSafe: false,
    custom: false,
    customBreaks: false
  }
};

export const LAYER_VIS_CONFIGS: LayerVisConfigSettings = {
  thickness: {
    type: 'number',
    defaultValue: 2,
    label: 'layerVisConfigs.strokeWidth',
    isRanged: false,
    range: [0, 100],
    step: 0.01,
    // 0–1 is the useful range for thin strokes; give it the first 20% of the track.
    focusRange: [0, 1],
    focusWeight: 0.2,
    group: PROPERTY_GROUPS.stroke,
    property: 'thickness',
    allowCustomValue: true
  },
  strokeWidthRange: {
    type: 'number',
    defaultValue: [0, 10],
    label: 'layerVisConfigs.strokeWidthRange',
    isRanged: true,
    range: [0, 200],
    step: 0.1,
    group: PROPERTY_GROUPS.stroke,
    property: 'sizeRange',
    allowCustomValue: true
  },
  trailLength: {
    type: 'number',
    defaultValue: 180,
    label: 'layerVisConfigs.strokeWidth',
    isRanged: false,
    range: [1, 1000],
    step: 1,
    group: PROPERTY_GROUPS.stroke,
    property: 'trailLength',
    allowCustomValue: true
  },
  fadeTrail: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.fadeTrail',
    group: PROPERTY_GROUPS.stroke,
    property: 'fadeTrail'
  },
  billboard: {
    defaultValue: false,
    type: 'boolean',
    label: 'layerVisConfigs.billboard',
    description: 'layerVisConfigs.billboardDescription',
    group: PROPERTY_GROUPS.display,
    property: 'billboard'
  },
  // radius is actually radiusScale in deck.gl
  radius: {
    type: 'number',
    defaultValue: 10,
    label: 'layerVisConfigs.radius',
    isRanged: false,
    range: [0, 100],
    step: 0.1,
    group: PROPERTY_GROUPS.radius,
    property: 'radius',
    allowCustomValue: true
  },
  fixedRadius: {
    defaultValue: false,
    type: 'boolean',
    label: 'layerVisConfigs.fixedRadius',
    description: 'layerVisConfigs.fixedRadiusDescription',
    group: PROPERTY_GROUPS.radius,
    property: 'fixedRadius'
  },
  fixedHeight: {
    defaultValue: false,
    type: 'boolean',
    label: 'layerVisConfigs.fixedHeight',
    description: 'layerVisConfigs.fixedHeightDescription',
    group: PROPERTY_GROUPS.height,
    property: 'fixedHeight'
  },
  invertHeight: {
    defaultValue: false,
    type: 'boolean',
    label: 'layerVisConfigs.invertHeight',
    description: 'layerVisConfigs.invertHeightDescription',
    group: PROPERTY_GROUPS.height,
    property: 'invertHeight'
  },
  fixedElevation: {
    defaultValue: true,
    type: 'boolean',
    label: 'layerVisConfigs.fixedElevation',
    description: 'layerVisConfigs.fixedElevationDescription',
    group: PROPERTY_GROUPS.height,
    property: 'fixedElevation'
  },
  radiusRange: {
    type: 'number',
    defaultValue: [0, 50],
    isRanged: true,
    range: [0, 500],
    step: 0.1,
    label: 'layerVisConfigs.radiusRange',
    group: PROPERTY_GROUPS.radius,
    property: 'radiusRange',
    allowCustomValue: true
  },
  clusterRadius: {
    type: 'number',
    label: 'layerVisConfigs.clusterRadius',
    defaultValue: 40,
    isRanged: false,
    range: [1, 500],
    step: 0.1,
    group: PROPERTY_GROUPS.radius,
    property: 'clusterRadius',
    allowCustomValue: true
  },
  clusterRadiusRange: {
    type: 'number',
    label: 'layerVisConfigs.radiusRangePixels',
    defaultValue: [1, 40],
    isRanged: true,
    range: [1, 150],
    step: 0.1,
    group: PROPERTY_GROUPS.radius,
    property: 'radiusRange',
    allowCustomValue: true
  },
  clusterRadiusInMeters: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.clusterRadiusInMeters',
    description: 'layerVisConfigs.clusterRadiusInMetersDescription',
    group: PROPERTY_GROUPS.radius,
    property: 'clusterRadiusInMeters'
  },
  clusterRadiusMeters: {
    type: 'number',
    label: 'layerVisConfigs.clusterRadiusMeters',
    defaultValue: 40,
    isRanged: false,
    range: [1, 10000],
    step: 1,
    group: PROPERTY_GROUPS.radius,
    property: 'clusterRadiusMeters',
    allowCustomValue: true
  },
  minClusterSize: {
    type: 'number',
    label: 'layerVisConfigs.minClusterSize',
    description: 'layerVisConfigs.minClusterSizeDescription',
    defaultValue: 1,
    isRanged: false,
    range: [1, 100],
    step: 1,
    group: PROPERTY_GROUPS.radius,
    property: 'minClusterSize',
    allowCustomValue: false
  },
  opacity: {
    type: 'number',
    defaultValue: DEFAULT_LAYER_OPACITY,
    label: 'layerVisConfigs.opacity',
    isRanged: false,
    range: [0, 1],
    step: 0.01,
    group: PROPERTY_GROUPS.color,
    property: 'opacity',
    allowCustomValue: false
  },
  coverage: {
    type: 'number',
    defaultValue: 1,
    label: 'layerVisConfigs.coverage',
    isRanged: false,
    range: [0, 1],
    step: 0.01,
    group: PROPERTY_GROUPS.cell,
    property: 'coverage',
    allowCustomValue: false
  },
  // used in point layer
  outline: {
    type: 'boolean',
    defaultValue: false,
    label: 'layer.outline',
    group: PROPERTY_GROUPS.display,
    property: 'outline'
  },
  colorRange: {
    type: 'color-range-select',
    defaultValue: DEFAULT_COLOR_RANGE,
    label: 'layerVisConfigs.colorRange',
    group: PROPERTY_GROUPS.color,
    property: 'colorRange'
  },
  strokeColorRange: {
    type: 'color-range-select',
    defaultValue: DEFAULT_COLOR_RANGE,
    label: 'layerVisConfigs.strokeColorRange',
    group: PROPERTY_GROUPS.color,
    property: 'strokeColorRange'
  },
  targetColor: {
    type: 'color-select',
    label: 'layerVisConfigs.targetColor',
    defaultValue: null,
    group: PROPERTY_GROUPS.color,
    property: 'targetColor'
  },
  strokeColor: {
    type: 'color-select',
    label: 'layerVisConfigs.strokeColor',
    defaultValue: null,
    group: PROPERTY_GROUPS.color,
    property: 'strokeColor'
  },
  colorAggregation: {
    type: 'select',
    defaultValue: AGGREGATION_TYPES.average,
    label: 'layerVisConfigs.colorAggregation',
    // aggregation options are based on color field types
    options: Object.keys(AGGREGATION_TYPES) as AggregationTypes[],
    group: PROPERTY_GROUPS.color,
    property: 'colorAggregation',
    condition: config => Boolean(config.colorField)
  },
  sizeAggregation: {
    type: 'select',
    defaultValue: AGGREGATION_TYPES.average,
    label: 'layerVisConfigs.heightAggregation',
    // aggregation options are based on color field types
    options: Object.keys(AGGREGATION_TYPES) as AggregationTypes[],
    group: PROPERTY_GROUPS.height,
    property: 'sizeAggregation',
    condition: config => Boolean(config.sizeField)
  },
  percentile: {
    type: 'number',
    defaultValue: [0, 100],
    label: config =>
      `Filter by ${
        config.colorField
          ? `${config.visConfig.colorAggregation} ${config.colorField.name}`
          : 'count'
      } percentile`,
    isRanged: true,
    range: [0, 100],
    step: 0.01,
    group: PROPERTY_GROUPS.color,
    property: 'percentile',

    // percentile filter only makes sense with linear aggregation
    condition: config => config.colorScale !== 'ordinal',
    allowCustomValue: false
  },
  elevationPercentile: {
    type: 'number',
    defaultValue: [0, 100],
    label: config =>
      `Filter by ${
        config.sizeField ? `${config.visConfig.sizeAggregation} ${config.sizeField.name}` : 'count'
      } percentile`,
    isRanged: true,
    range: [0, 100],
    step: 0.01,
    group: PROPERTY_GROUPS.height,
    property: 'elevationPercentile',
    // percentile filter only makes sense with linear aggregation
    condition: config =>
      Boolean(config.visConfig.enable3d && (config.colorField || config.sizeField)),
    allowCustomValue: false
  },
  resolution: {
    type: 'number',
    defaultValue: 8,
    label: 'layerVisConfigs.resolution',
    isRanged: false,
    range: [0, 13],
    step: 1,
    group: PROPERTY_GROUPS.cell,
    property: 'resolution',
    allowCustomValue: true
  },
  sizeScale: {
    type: 'number',
    defaultValue: 10,
    label: 'layerVisConfigs.sizeScale',
    isRanged: false,
    range: [1, 1000],
    step: 1,
    group: PROPERTY_GROUPS.stroke,
    property: 'sizeScale',
    allowCustomValue: true
  },
  angle: {
    type: 'number',
    label: 'layerVisConfigs.angle',
    defaultValue: 0,
    isRanged: false,
    range: [0, 360],
    group: PROPERTY_GROUPS.angle,
    step: 1,
    property: 'angle',
    allowCustomValue: true
  },
  worldUnitSize: {
    type: 'number',
    defaultValue: 1,
    label: 'layerVisConfigs.worldUnitSize',
    isRanged: false,
    range: [MIN_WORLD_UNIT_SIZE, 500],
    step: 0.0001,
    group: PROPERTY_GROUPS.cell,
    property: 'worldUnitSize',
    allowCustomValue: true
  },
  elevationScale: {
    type: 'number',
    defaultValue: 5,
    label: 'layerVisConfigs.elevationScale',
    isRanged: false,
    range: [0, 1000],
    step: 0.1,
    group: PROPERTY_GROUPS.height,
    property: 'elevationScale',
    allowCustomValue: true
  },
  elevationOffset: {
    type: 'number',
    defaultValue: 0,
    label: 'layerVisConfigs.elevationOffset',
    description: 'layerVisConfigs.elevationOffsetDescription',
    isRanged: false,
    range: [0, 10000],
    step: 0.01,
    focusRange: [0, 500],
    focusWeight: 0.3,
    group: PROPERTY_GROUPS.height,
    property: 'elevationOffset',
    allowCustomValue: true
  },
  elevationOffsetRange: {
    type: 'number',
    defaultValue: [0, 500],
    label: 'layerVisConfigs.elevationOffsetRange',
    isRanged: true,
    range: [0, 10000],
    step: 0.1,
    group: PROPERTY_GROUPS.height,
    property: 'elevationOffsetRange',
    allowCustomValue: true
  },
  enableElevationZoomFactor: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.enableElevationZoomFactor',
    group: PROPERTY_GROUPS.height,
    property: 'enableElevationZoomFactor',
    description: 'layerVisConfigs.enableElevationZoomFactorDescription'
  },
  elevationRange: {
    type: 'number',
    defaultValue: [0, 500],
    label: 'layerVisConfigs.heightScale',
    isRanged: true,
    range: [0, 1000],
    step: 0.01,
    group: PROPERTY_GROUPS.height,
    property: 'sizeRange',
    allowCustomValue: true
  },
  heightRange: {
    type: 'number',
    defaultValue: [0, 500],
    label: 'Height Scale',
    isRanged: true,
    range: [0, 1000],
    step: 0.01,
    group: PROPERTY_GROUPS.height,
    property: 'heightRange',
    allowCustomValue: true
  },
  coverageRange: {
    type: 'number',
    defaultValue: [0, 1],
    label: 'layerVisConfigs.coverageRange',
    isRanged: true,
    range: [0, 1],
    step: 0.01,
    group: PROPERTY_GROUPS.radius,
    property: 'coverageRange',
    allowCustomValue: false
  },
  // hi precision is deprecated by deck.gl
  'hi-precision': {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.highPrecisionRendering',
    group: PROPERTY_GROUPS.precision,
    property: 'hi-precision',
    description: 'layerVisConfigs.highPrecisionRenderingDescription'
  },
  enable3d: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.height',
    group: PROPERTY_GROUPS.height,
    property: 'enable3d',
    description: 'layerVisConfigs.heightDescription'
  },
  stroked: {
    type: 'boolean',
    label: 'layerVisConfigs.stroke',
    defaultValue: true,
    group: PROPERTY_GROUPS.display,
    property: 'stroked'
  },
  filled: {
    type: 'boolean',
    label: 'layerVisConfigs.fill',
    defaultValue: false,
    group: PROPERTY_GROUPS.display,
    property: 'filled'
  },
  extruded: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.enablePolygonHeight',
    group: PROPERTY_GROUPS.display,
    property: 'extruded'
  },
  wireframe: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.showWireframe',
    group: PROPERTY_GROUPS.display,
    property: 'wireframe'
  },
  // used for heatmap
  weight: {
    type: 'number',
    defaultValue: 1,
    label: 'layerVisConfigs.weightIntensity',
    isRanged: false,
    range: [0.01, 500],
    step: 0.01,
    group: PROPERTY_GROUPS.cell,
    property: 'weight',
    condition: config => Boolean(config.weightField),
    allowCustomValue: true
  },
  heatmapRadius: {
    type: 'number',
    defaultValue: 20,
    label: 'layerVisConfigs.radius',
    isRanged: false,
    range: [0.1, 100],
    step: 0.1,
    group: PROPERTY_GROUPS.cell,
    property: 'radius',
    allowCustomValue: true
  },
  darkBaseMapEnabled: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.darkModeEnabled',
    property: 'darkBaseMapEnabled',
    group: PROPERTY_GROUPS.display
  },
  allowHover: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.allowHover',
    description: 'layerVisConfigs.allowHoverDescription',
    group: PROPERTY_GROUPS.interaction,
    property: 'allowHover'
  },
  projectOnTiles: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.projectOnTiles',
    description: 'layerVisConfigs.projectOnTilesDescription',
    group: PROPERTY_GROUPS.display,
    property: 'projectOnTiles'
  },
  showNeighborOnHover: {
    type: 'boolean',
    defaultValue: false,
    label: 'layerVisConfigs.showNeighborOnHover',
    group: PROPERTY_GROUPS.interaction,
    property: 'showNeighborOnHover'
  },
  showHighlightColor: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.showHighlightColor',
    group: PROPERTY_GROUPS.interaction,
    property: 'showHighlightColor'
  },
  scenegraph: {
    defaultValue: null,
    type: 'input',
    label: 'layerVisConfigs.scenegraph',
    group: PROPERTY_GROUPS.scenegraph,
    property: 'scenegraph'
  },
  scenegraphEnabled: {
    defaultValue: false,
    type: 'boolean',
    label: 'layerVisConfigs.scenegraphEnabled',
    group: PROPERTY_GROUPS.scenegraph,
    property: 'scenegraphEnabled'
  },
  scenegraphCustomModelUrl: {
    defaultValue: '',
    type: 'input',
    label: 'layerVisConfigs.scenegraphCustomModelUrl',
    group: PROPERTY_GROUPS.scenegraph,
    property: 'scenegraphCustomModelUrl'
  },
  scenegraphColorEnabled: {
    defaultValue: false,
    type: 'boolean',
    label: 'layerVisConfigs.scenegraphColorEnabled',
    group: PROPERTY_GROUPS.scenegraph,
    property: 'scenegraphColorEnabled'
  },
  scenegraphUseTrailColor: {
    defaultValue: false,
    type: 'boolean',
    label: 'layerVisConfigs.scenegraphUseTrailColor',
    group: PROPERTY_GROUPS.scenegraph,
    property: 'scenegraphUseTrailColor'
  },
  scenegraphColor: {
    defaultValue: null,
    type: 'color-select',
    label: 'layerVisConfigs.scenegraphColor',
    group: PROPERTY_GROUPS.scenegraph,
    property: 'scenegraphColor'
  }
};

export const LAYER_TEXT_CONFIGS: LayerTextConfig = {
  fontSize: {
    type: 'number',
    range: [1, 100],
    value0: 1,
    step: 1,
    isRanged: false,
    label: 'Font size',
    showInput: true
  },
  fontWeight: {
    type: 'number',
    range: [100, 900],
    value0: 100,
    step: 100,
    isRanged: false,
    label: 'Font weight',
    showInput: true
  },
  outlineWidth: {
    type: 'number',
    range: [0, 1],
    value0: 0,
    step: 0.01,
    isRanged: false,
    label: 'Outline width',
    showInput: true
  },
  textAnchor: {
    type: 'select',
    options: ['start', 'middle', 'end'],
    multiSelect: false,
    searchable: false
  },
  textAlignment: {
    type: 'select',
    options: ['top', 'center', 'bottom'],
    multiSelect: false,
    searchable: false
  }
};
export const LAYER_TYPES = keyMirror({
  point: null,
  arc: null,
  line: null,
  grid: null,
  hexagon: null,
  geojson: null,
  cluster: null,
  donut: null,
  icon: null,
  heatmap: null,
  contour: null,
  voronoi: null,
  hexagonId: null,
  '3D': null,
  trip: null,
  s2: null,
  a5: null,
  geohash: null,
  flow: null,
  flowField: null,
  vectorTile: null,
  rasterTile: null,
  wms: null,
  arcgisImage: null,
  tile3d: null,
  bitmap: null,
  zarr: null
});

export const EDITOR_AVAILABLE_LAYERS: string[] = [
  LAYER_TYPES.point,
  LAYER_TYPES.icon,
  LAYER_TYPES.grid,
  LAYER_TYPES.hexagon,
  LAYER_TYPES.cluster,
  LAYER_TYPES.donut,
  LAYER_TYPES.arc,
  LAYER_TYPES.line,
  LAYER_TYPES.flow,
  LAYER_TYPES.hexagonId,
  LAYER_TYPES.s2,
  LAYER_TYPES.a5,
  LAYER_TYPES.geohash,
  LAYER_TYPES['3D'],
  LAYER_TYPES.flowField,
  LAYER_TYPES.geojson,
  LAYER_TYPES.heatmap,
  LAYER_TYPES.contour,
  LAYER_TYPES.voronoi
];
