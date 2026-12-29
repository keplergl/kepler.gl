// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import keyMirror from 'keymirror';

import {
  BaseMapStyle,
  EffectDescription,
  RGBAColor,
  SyncTimelineMode,
  BaseMapColorModes,
  Merge
} from '@kepler.gl/types';
import {
  scaleLinear,
  scaleLog,
  scaleOrdinal,
  scalePoint,
  scaleQuantile,
  scaleQuantize,
  scaleSqrt,
  scaleThreshold
} from 'd3-scale';
import {TOOLTIP_FORMAT_TYPES} from './tooltip';

export const ACTION_PREFIX = '@@kepler.gl/';
export const KEPLER_UNFOLDED_BUCKET = 'https://studio-public-data.foursquare.com/statics/keplergl';
export const BASEMAP_ICON_PREFIX = `geodude`;
export const DEFAULT_MAPBOX_API_URL = 'https://api.mapbox.com';
export const TRANSITION_DURATION = 0;

// Modal Ids
/**
 * Modal id: data table
 * @constant
 * @type {string}
 * @public
 */
export const DATA_TABLE_ID = 'dataTable';
/**
 * Modal id: delete dataset confirm dialog
 * @constant
 * @type {string}
 * @public
 */
export const DELETE_DATA_ID = 'deleteData';
/**
 * Modal id: add data modal
 * @constant
 * @type {string}
 * @public
 */
export const ADD_DATA_ID = 'addData';
/**
 * Modal id: export image modal
 * @constant
 * @type {string}
 * @public
 */
export const EXPORT_IMAGE_ID = 'exportImage';
/**
 * Modal id: export data modal
 * @constant
 * @type {string}
 * @public
 */
export const EXPORT_DATA_ID = 'exportData';
/**
 * Modal id: add custom map style modal
 * @constant
 * @type {string}
 * @public
 */
export const ADD_MAP_STYLE_ID = 'addMapStyle';
/**
 * Modal id: export map modal
 * @constant
 * @type {string}
 * @public
 */
export const EXPORT_MAP_ID = 'exportMap';
/**
 * Modal id: export video modal
 * @constant
 * @type {string}
 * @public
 */
export const EXPORT_VIDEO_ID = 'exportVideo';
/**
 * Modal id: save map modal
 * @constant
 * @type {string}
 * @public
 */
export const SAVE_MAP_ID = 'saveMap';
/**
 * Modal id: confirm to overwrite saved map
 * @constant
 * @type {string}
 * @public
 */
export const OVERWRITE_MAP_ID = 'overwriteMap';
/**
 * Modal id: share map url modal
 * @constant
 * @type {string}
 * @public
 */
export const SHARE_MAP_ID = 'shareMap';

export const KEPLER_GL_NAME = 'kepler.gl';

// __PACKAGE_VERSION__ is automatically injected by Babel/Esbuild during the build process
// Since we are injecting this during the build process with babel
// while developing VERSION is not defined, we capture the exception and return
// an empty string which will allow us to retrieve the latest umd version
export const KEPLER_GL_VERSION = '__PACKAGE_VERSION__';
export const KEPLER_GL_WEBSITE = 'http://kepler.gl/';

export const DIMENSIONS = {
  sidePanel: {
    width: 300,
    margin: {top: 12, left: 12, bottom: 12, right: 20},
    headerHeight: 96
  },
  mapControl: {
    width: 184,
    padding: 12,
    mapLegend: {
      pinned: {
        bottom: 22,
        right: 12
      }
    }
  }
};

/**
 * Theme name that can be passed to `KeplerGl` `prop.theme`.
 * Available themes are `THEME.light`, `THEME.dark`, and `THEME.space`.
 * Default theme is `THEME.dark`
 * @constant
 * @type {object}
 * @public
 * @example
 * ```js
 * const Map = () => <KeplerGl theme={THEME.light} id="map"/>
 * ```
 */
export const THEME = keyMirror({
  light: null,
  dark: null,
  space: null,
  base: null
});

export const SIDEBAR_PANELS = [
  {
    id: 'layer',
    label: 'sidebar.panels.layer',
    onClick: null
  },
  {
    id: 'filter',
    label: 'sidebar.panels.filter',
    onClick: null
  },
  {
    id: 'interaction',
    label: 'sidebar.panels.interaction',
    onClick: null
  },
  {
    id: 'map',
    label: 'sidebar.panels.basemap',
    onClick: null
  }
];

export const PANEL_VIEW_TOGGLES = keyMirror({
  list: null,
  byDataset: null
});

// backward compatibility
export const PANELS = SIDEBAR_PANELS;

// MAP STYLES

export const DEFAULT_BLDG_COLOR = '#D1CEC7';

export const DEFAULT_BACKGROUND_COLOR = '#000000';

// assists in identifying basemap background layers when auto-determining the backgroundColor
export const BASE_MAP_BACKGROUND_LAYER_IDS = ['background', 'bg', 'land', 'water'];

export const BACKGROUND_LAYER_GROUP_SLUG = 'Background';

export const THREE_D_BUILDING_LAYER_GROUP_SLUG = '3d building';

export type DEFAULT_LAYER_GROUP = {
  slug: string;
  filter: (value) => boolean;
  defaultVisibility: boolean;
  isVisibilityToggleAvailable?: boolean;
  isMoveToTopAvailable?: boolean;
  isColorPickerAvailable?: boolean;
};

export const BACKGROUND_LAYER_GROUP: DEFAULT_LAYER_GROUP = {
  slug: BACKGROUND_LAYER_GROUP_SLUG,
  filter: () => false,
  defaultVisibility: false,
  isVisibilityToggleAvailable: false,
  isMoveToTopAvailable: false,
  isColorPickerAvailable: true
};

export const DEFAULT_LAYER_GROUPS: DEFAULT_LAYER_GROUP[] = [
  {
    slug: 'label',
    filter: ({id, type}) => id.match(/(?=(label|place-|poi-))/) || type?.match(/(?=(symbol))/),
    defaultVisibility: true,
    isVisibilityToggleAvailable: true,
    isMoveToTopAvailable: true,
    isColorPickerAvailable: false
  },
  {
    slug: 'road',
    filter: ({id}) => id.match(/(?=(road|railway|tunnel|street|bridge))(?!.*label)/),
    defaultVisibility: true,
    isVisibilityToggleAvailable: true,
    isMoveToTopAvailable: true,
    isColorPickerAvailable: false
  },
  {
    slug: 'border',
    filter: ({id}) => id.match(/border|boundaries|boundary/),
    defaultVisibility: false,
    isVisibilityToggleAvailable: true,
    isMoveToTopAvailable: true,
    isColorPickerAvailable: false
  },
  {
    slug: 'building',
    filter: ({id}) => id.match(/building/),
    defaultVisibility: true,
    isVisibilityToggleAvailable: true,
    isMoveToTopAvailable: true,
    isColorPickerAvailable: false
  },
  {
    slug: 'water',
    filter: ({id}) => id.match(/(?=(water|stream|ferry))/),
    defaultVisibility: true,
    isVisibilityToggleAvailable: true,
    isMoveToTopAvailable: true,
    isColorPickerAvailable: false
  },
  {
    slug: 'land',
    filter: ({id}) => id.match(/(?=(parks|landcover|industrial|sand|hillshade))/),
    defaultVisibility: true,
    isVisibilityToggleAvailable: true,
    isMoveToTopAvailable: true,
    isColorPickerAvailable: false
  },
  {
    slug: THREE_D_BUILDING_LAYER_GROUP_SLUG,
    filter: () => false,
    defaultVisibility: false,
    isVisibilityToggleAvailable: true,
    isMoveToTopAvailable: true,
    isColorPickerAvailable: true
  }
];

export const BASE_MAP_COLOR_MODES = keyMirror({
  NONE: null,
  DARK: null,
  LIGHT: null
});

export const NO_MAP_ID = 'no_map';

// Fallback style to use when styles are being fetched, or when
// a style fails to fetch
export const EMPTY_MAPBOX_STYLE = {
  version: 8,
  sources: {},
  layers: []
};

export const MAP_LIB_OPTIONS = {
  MAPBOX: 'mapbox' as const,
  MAPLIBRE: 'maplibre' as const
};

/** Mapbox GL JS does not support pitch above 60 degrees */
export const MAPBOX_MAX_PITCH = 60;

export type BaseMapLibraryType = 'mapbox' | 'maplibre';

export const NO_BASEMAP_ICON = `${BASEMAP_ICON_PREFIX}/NO_BASEMAP.png`;

export const DEFAULT_BASE_MAP_STYLE = 'dark-matter';

type DefaultBaseMapStyle = Merge<
  BaseMapStyle,
  {
    colorMode: BaseMapColorModes;
  }
>;

export const DEFAULT_NO_BASEMAP_STYLE: DefaultBaseMapStyle = {
  id: NO_MAP_ID,
  label: 'No Basemap',
  url: '',
  icon: NO_BASEMAP_ICON,
  layerGroups: [BACKGROUND_LAYER_GROUP],
  colorMode: BASE_MAP_COLOR_MODES.NONE,
  style: EMPTY_MAPBOX_STYLE
};

export const DEFAULT_MAPBOX_STYLES: DefaultBaseMapStyle[] = [
  {
    id: 'dark',
    label: 'Dark',
    url: 'mapbox://styles/uberdata/cjoqbbf6l9k302sl96tyvka09',
    icon: `${BASEMAP_ICON_PREFIX}/UBER_DARK_V2.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.DARK,
    complimentaryStyleId: 'light'
  },
  {
    id: 'light',
    label: 'Light',
    url: 'mapbox://styles/uberdata/cjoqb9j339k1f2sl9t5ic5bn4',
    icon: `${BASEMAP_ICON_PREFIX}/UBER_LIGHT_V2.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.LIGHT,
    complimentaryStyleId: 'dark'
  },
  {
    id: 'muted',
    label: 'Muted Light',
    url: 'mapbox://styles/uberdata/cjfyl03kp1tul2smf5v2tbdd4',
    icon: `${BASEMAP_ICON_PREFIX}/UBER_MUTED_LIGHT.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.LIGHT,
    complimentaryStyleId: 'muted_night'
  },
  {
    id: 'muted_night',
    label: 'Muted Night',
    url: 'mapbox://styles/uberdata/cjfxhlikmaj1b2soyzevnywgs',
    icon: `${BASEMAP_ICON_PREFIX}/UBER_MUTED_NIGHT.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.DARK,
    complimentaryStyleId: 'muted'
  }
];

export const DEFAULT_MAPBOX_SATELITE_STYLES: DefaultBaseMapStyle[] = [
  {
    id: 'satellite',
    label: 'Satellite with streets',
    url: `mapbox://styles/mapbox/satellite-streets-v11`,
    icon: `${BASEMAP_ICON_PREFIX}/UBER_SATELLITE.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.NONE
  }
];

export const DEFAULT_MAPLIBRE_STYLES: DefaultBaseMapStyle[] = [
  {
    id: 'dark-matter',
    label: 'DarkMatter',
    url: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
    icon: `${BASEMAP_ICON_PREFIX}/DARKMATTER.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.DARK,
    complimentaryStyleId: 'positron'
  },
  {
    id: 'positron',
    label: 'Positron',
    url: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
    icon: `${BASEMAP_ICON_PREFIX}/POSITRON.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.LIGHT,
    complimentaryStyleId: 'dark-matter'
  },
  {
    id: 'voyager',
    label: 'Voyager',
    url: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
    icon: `${BASEMAP_ICON_PREFIX}/VOYAGER.png`,
    layerGroups: DEFAULT_LAYER_GROUPS,
    colorMode: BASE_MAP_COLOR_MODES.LIGHT,
    complimentaryStyleId: 'dark-matter'
  }
];

export const DEFAULT_MAP_STYLES = [
  DEFAULT_NO_BASEMAP_STYLE,
  ...DEFAULT_MAPLIBRE_STYLES,
  ...DEFAULT_MAPBOX_SATELITE_STYLES,
  ...DEFAULT_MAPBOX_STYLES
];

export const GEOJSON_FIELDS = {
  geojson: ['_geojson', 'all_points', 'geojson']
};

export const ICON_FIELDS = {
  icon: ['icon']
};

export const TRIP_POINT_FIELDS: [string, string][] = [
  ['lat', 'lng'],
  ['lat', 'lon'],
  ['lat', 'long'],
  ['latitude', 'longitude']
];

export const ALTITUDE_FIELDS = ['alt', 'altitude'];
export const TRIP_ARC_FIELDS = {
  lat0: 'begintrip',
  lng0: 'begintrip',
  lat1: 'dropoff',
  lng1: 'dropoff'
};

export const FILTER_TYPES = keyMirror({
  range: null,
  select: null,
  input: null,
  timeRange: null,
  multiSelect: null,
  polygon: null
});

export const FILTER_VIEW_TYPES = keyMirror({
  side: null,
  enlarged: null,
  minified: null
});

export const DEFAULT_FILTER_VIEW_TYPE = FILTER_VIEW_TYPES.side;

export type SCALE_TYPES_DEF = {
  ordinal: 'ordinal';
  quantile: 'quantile';
  quantize: 'quantize';
  jenks: 'jenks';
  linear: 'linear';
  sqrt: 'sqrt';
  log: 'log';
  point: 'point';
  threshold: 'threshold';
  custom: 'custom';
  customOrdinal: 'customOrdinal';
};

export const SCALE_TYPES: SCALE_TYPES_DEF = keyMirror({
  ordinal: null,
  quantile: null,
  quantize: null,
  jenks: null,
  linear: null,
  sqrt: null,
  log: null,
  threshold: null,
  custom: null,
  customOrdinal: null,
  // ordinal domain to linear range
  point: null
});
export const SCALE_TYPE_NAMES: {[key in keyof SCALE_TYPES_DEF]: string} = {
  ordinal: 'Ordinal',
  quantile: 'Quantile',
  quantize: 'Quantize',
  jenks: 'Jenks Natural Breaks',
  linear: 'Linear',
  sqrt: 'Sqrt',
  log: 'Log',
  threshold: 'Threshold',
  custom: 'Custom Breaks',
  customOrdinal: 'Custom Ordinal',
  point: 'Point'
};

export type SCALE_FUNC_TYPE = {
  [key in keyof SCALE_TYPES_DEF]: () => number;
};

export const SCALE_FUNC = {
  [SCALE_TYPES.linear]: scaleLinear,
  [SCALE_TYPES.quantize]: scaleQuantize,
  [SCALE_TYPES.quantile]: scaleQuantile,
  [SCALE_TYPES.jenks]: scaleThreshold,
  [SCALE_TYPES.ordinal]: scaleOrdinal,
  [SCALE_TYPES.sqrt]: scaleSqrt,
  [SCALE_TYPES.log]: scaleLog,
  [SCALE_TYPES.point]: scalePoint,
  [SCALE_TYPES.threshold]: scaleThreshold,
  [SCALE_TYPES.custom]: scaleThreshold,
  [SCALE_TYPES.customOrdinal]: scaleOrdinal
};

export const ALL_FIELD_TYPES = keyMirror({
  boolean: null,
  date: null,
  geojson: null,
  integer: null,
  real: null,
  string: null,
  timestamp: null,
  point: null,
  array: null,
  object: null,
  geoarrow: null,
  h3: null
});

// Data Table
export const SORT_ORDER = keyMirror({
  ASCENDING: null,
  DESCENDING: null,
  UNSORT: null
});

export const TABLE_OPTION = keyMirror({
  SORT_ASC: null,
  SORT_DES: null,
  UNSORT: null,
  PIN: null,
  UNPIN: null,
  COPY: null,
  FORMAT_COLUMN: null,
  HIDE: null,
  RENAME: null,
  CHANGE_TYPE: null,
  DELETE: null,
  CREATE_FILTER: null
});

export type TableOption = {
  value:
    | 'SORT_ASC'
    | 'SORT_DES'
    | 'UNSORT'
    | 'PIN'
    | 'UNPIN'
    | 'COPY'
    | 'FORMAT_COLUMN'
    | 'HIDE'
    | 'RENAME'
    | 'CHANGE_TYPE'
    | 'DELETE'
    | 'CREATE_FILTER';
  display: string;
  icon: string;
  condition?: (props: any) => boolean;
};
export const TABLE_OPTION_LIST: TableOption[] = [
  {
    value: TABLE_OPTION.SORT_ASC,
    display: 'Sort Ascending',
    icon: 'ArrowUp',
    condition: props => props.sortTableColumn && props.sortMode !== SORT_ORDER.ASCENDING
  },
  {
    value: TABLE_OPTION.SORT_DES,
    display: 'Sort Descending',
    icon: 'ArrowDown',
    condition: props => props.sortTableColumn && props.sortMode !== SORT_ORDER.DESCENDING
  },
  {
    value: TABLE_OPTION.UNSORT,
    display: 'Unsort Column',
    icon: 'Cancel',
    condition: props => props.isSorted
  },
  {
    value: TABLE_OPTION.PIN,
    display: 'Pin Column',
    icon: 'Pin',
    condition: props => !props.isPinned
  },
  {
    value: TABLE_OPTION.UNPIN,
    display: 'Unpin Column',
    icon: 'Cancel',
    condition: props => props.isPinned
  },
  {value: TABLE_OPTION.COPY, display: 'Copy Column', icon: 'Clipboard'},
  {
    value: TABLE_OPTION.HIDE,
    display: 'Hide Column',
    icon: 'EyeUnseen',
    condition: props => props.hideTableColumn
  },
  {
    value: TABLE_OPTION.FORMAT_COLUMN,
    display: 'Format Column',
    icon: 'Hash',
    condition: props => props.setDisplayFormat
  },
  {
    value: TABLE_OPTION.RENAME,
    display: 'Rename',
    icon: 'Edit',
    condition: props => props.renameTableColumn
  },
  {
    value: TABLE_OPTION.CHANGE_TYPE,
    display: 'Change Data Type',
    icon: 'Edit',
    condition: props => props.changeTableColumnType
  },
  {
    value: TABLE_OPTION.CREATE_FILTER,
    display: 'Create Filter',
    icon: 'FilterFunnel',
    condition: props => props.createFilterFromColumn
  },
  {
    value: TABLE_OPTION.DELETE,
    display: 'Delete Column',
    icon: 'Trash',
    condition: props => props.deleteTableColumn && Object.keys(props.colMeta || {}).length > 1
  }
];

const YELLOW = '248, 194, 28';
const PINK = '242, 152, 163';
const PURPLE = '160, 106, 206';
const BLUE = '140, 210, 205';
const BLUE2 = '106, 160, 206';
const BLUE3 = '0, 172, 237';
const GREEN = '106, 160, 56';
const GREEN2 = '74, 165, 150';
const RED = '237, 88, 106';
const ORANGE = '231, 110, 58';

export const FIELD_TYPE_DISPLAY = {
  [ALL_FIELD_TYPES.boolean]: {
    label: 'bool',
    color: PINK
  },
  [ALL_FIELD_TYPES.date]: {
    label: 'date',
    color: PURPLE
  },
  [ALL_FIELD_TYPES.geojson]: {
    label: 'geo',
    color: BLUE2
  },
  [ALL_FIELD_TYPES.geoarrow]: {
    label: 'geo',
    color: BLUE2
  },
  [ALL_FIELD_TYPES.integer]: {
    label: 'int',
    color: YELLOW
  },
  [ALL_FIELD_TYPES.real]: {
    label: 'float',
    color: YELLOW
  },
  [ALL_FIELD_TYPES.string]: {
    label: 'string',
    color: BLUE
  },
  [ALL_FIELD_TYPES.timestamp]: {
    label: 'time',
    color: GREEN
  },
  // field pairs
  [ALL_FIELD_TYPES.point]: {
    label: 'point',
    color: BLUE3
  },
  [ALL_FIELD_TYPES.array]: {
    label: 'array',
    color: ORANGE
  },
  [ALL_FIELD_TYPES.object]: {
    label: 'object',
    color: GREEN2
  },
  [ALL_FIELD_TYPES.h3]: {
    label: 'h3',
    color: BLUE
  }
};

export const FIELD_COLORS = {
  default: RED
};
export const HIGHLIGH_COLOR_3D: RGBAColor = [255, 255, 255, 60];
export const CHANNEL_SCALES = keyMirror({
  color: null,
  radius: null,
  size: null,
  colorAggr: null,
  sizeAggr: null,
  angle: null,
  pattern: null,
  model: null
});

export const AGGREGATION_TYPES: {
  // default
  count: 'count';
  // linear
  average: 'average';
  maximum: 'maximum';
  minimum: 'minimum';
  median: 'median';
  stdev: 'stdev';
  sum: 'sum';
  variance: 'variance';
  // ordinal
  mode: 'mode';
  countUnique: 'countUnique';
} = {
  // default
  count: 'count',
  // linear
  average: 'average',
  maximum: 'maximum',
  minimum: 'minimum',
  median: 'median',
  stdev: 'stdev',
  sum: 'sum',
  variance: 'variance',
  // ordinal
  mode: 'mode',
  countUnique: 'countUnique'
};

export const AGGREGATION_TYPE_OPTIONS: {id: string; label: string}[] = Object.entries(
  AGGREGATION_TYPES
).map(([key, value]) => ({
  id: key,
  label:
    key === 'stdev'
      ? 'Std Deviation'
      : key === 'countUnique'
      ? 'Count Unique'
      : typeof value === 'string'
      ? value.charAt(0).toUpperCase() + value.slice(1)
      : value
}));

export const linearFieldScaleFunctions = {
  [CHANNEL_SCALES.color]: [
    SCALE_TYPES.quantize,
    SCALE_TYPES.quantile,
    SCALE_TYPES.jenks,
    SCALE_TYPES.custom
  ],
  [CHANNEL_SCALES.radius]: [SCALE_TYPES.sqrt],
  [CHANNEL_SCALES.size]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log],
  [CHANNEL_SCALES.angle]: [SCALE_TYPES.linear],
  [CHANNEL_SCALES.pattern]: [SCALE_TYPES.quantize, SCALE_TYPES.quantile]
};

const DEFAULT_AGGREGATION_COLOR_SCALES = [
  SCALE_TYPES.quantize,
  SCALE_TYPES.quantile,
  SCALE_TYPES.jenks,
  SCALE_TYPES.custom
];

export const linearFieldAggrScaleFunctions = {
  [CHANNEL_SCALES.colorAggr]: [
    AGGREGATION_TYPES.average,
    AGGREGATION_TYPES.maximum,
    AGGREGATION_TYPES.minimum,
    AGGREGATION_TYPES.median,
    AGGREGATION_TYPES.stdev,
    AGGREGATION_TYPES.sum,
    AGGREGATION_TYPES.variance,
    AGGREGATION_TYPES.count
  ].reduce((prev, cur) => {
    prev[cur] = DEFAULT_AGGREGATION_COLOR_SCALES;
    return prev;
  }, {}),

  [CHANNEL_SCALES.sizeAggr]: {
    [AGGREGATION_TYPES.average]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log],
    [AGGREGATION_TYPES.maximum]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log],
    [AGGREGATION_TYPES.minimum]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log],
    [AGGREGATION_TYPES.median]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log],
    [AGGREGATION_TYPES.stdev]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log],
    [AGGREGATION_TYPES.sum]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log],
    [AGGREGATION_TYPES.variance]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log]
  }
};

export const ordinalFieldScaleFunctions = {
  [CHANNEL_SCALES.color]: [SCALE_TYPES.ordinal, SCALE_TYPES.customOrdinal],
  [CHANNEL_SCALES.radius]: [SCALE_TYPES.point],
  [CHANNEL_SCALES.size]: [SCALE_TYPES.point],
  [CHANNEL_SCALES.pattern]: [SCALE_TYPES.ordinal, SCALE_TYPES.customOrdinal],
  [CHANNEL_SCALES.model]: [SCALE_TYPES.ordinal]
};

export const ordinalFieldAggrScaleFunctions = {
  // [CHANNEL_SCALES.colorAggr]: [SCALE_TYPES.ordinal, SCALE_TYPES.linear],
  [CHANNEL_SCALES.colorAggr]: {
    [AGGREGATION_TYPES.mode]: [SCALE_TYPES.ordinal],
    [AGGREGATION_TYPES.countUnique]: [SCALE_TYPES.quantize, SCALE_TYPES.quantile]
  },

  // Currently doesn't support yet
  [CHANNEL_SCALES.sizeAggr]: {}
};

export const notSupportedScaleOpts = {
  [CHANNEL_SCALES.color]: [],
  [CHANNEL_SCALES.radius]: [],
  [CHANNEL_SCALES.size]: []
};

export const notSupportAggrOpts = {
  [CHANNEL_SCALES.colorAggr]: {},
  [CHANNEL_SCALES.sizeAggr]: {}
};

/**
 * Default aggregation are based on ocunt
 */
export const DEFAULT_AGGREGATION = {
  [CHANNEL_SCALES.colorAggr]: {
    [AGGREGATION_TYPES.count]: DEFAULT_AGGREGATION_COLOR_SCALES
  },
  [CHANNEL_SCALES.sizeAggr]: {
    [AGGREGATION_TYPES.count]: [SCALE_TYPES.linear, SCALE_TYPES.sqrt, SCALE_TYPES.log]
  }
};

/**
 * Define what type of scale operation is allowed on each type of fields
 */
export const FIELD_OPTS = {
  [ALL_FIELD_TYPES.string]: {
    type: 'categorical',
    scale: {
      ...ordinalFieldScaleFunctions,
      ...ordinalFieldAggrScaleFunctions
    },
    format: {
      legend: d => d,
      tooltip: []
    }
  },
  [ALL_FIELD_TYPES.real]: {
    type: 'numerical',
    scale: {
      ...linearFieldScaleFunctions,
      ...linearFieldAggrScaleFunctions
    },
    format: {
      legend: d => d,
      tooltip: [
        TOOLTIP_FORMAT_TYPES.NONE,
        TOOLTIP_FORMAT_TYPES.DECIMAL,
        TOOLTIP_FORMAT_TYPES.PERCENTAGE
      ]
    }
  },
  [ALL_FIELD_TYPES.timestamp]: {
    type: 'time',
    scale: {
      ...linearFieldScaleFunctions,
      ...notSupportAggrOpts
    },
    format: {
      legend: d => d,
      tooltip: [
        TOOLTIP_FORMAT_TYPES.NONE,
        TOOLTIP_FORMAT_TYPES.DATE,
        TOOLTIP_FORMAT_TYPES.DATE_TIME
      ]
    }
  },
  [ALL_FIELD_TYPES.integer]: {
    type: 'numerical',
    scale: {
      ...{
        ...linearFieldScaleFunctions,
        [CHANNEL_SCALES.color]: [
          ...linearFieldScaleFunctions[CHANNEL_SCALES.color],
          SCALE_TYPES.customOrdinal
        ],
        [CHANNEL_SCALES.pattern]: [
          ...linearFieldScaleFunctions[CHANNEL_SCALES.pattern],
          SCALE_TYPES.customOrdinal
        ],
        // Integers are often type codes. Each one can have its own model.
        [CHANNEL_SCALES.model]: [SCALE_TYPES.ordinal]
      },
      ...linearFieldAggrScaleFunctions
    },
    format: {
      legend: d => d,
      tooltip: [
        TOOLTIP_FORMAT_TYPES.NONE,
        TOOLTIP_FORMAT_TYPES.DECIMAL,
        TOOLTIP_FORMAT_TYPES.PERCENTAGE
      ]
    }
  },
  [ALL_FIELD_TYPES.boolean]: {
    type: 'boolean',
    scale: {
      ...ordinalFieldScaleFunctions,
      ...ordinalFieldAggrScaleFunctions
    },
    format: {
      legend: d => d,
      tooltip: [TOOLTIP_FORMAT_TYPES.NONE, TOOLTIP_FORMAT_TYPES.BOOLEAN]
    }
  },
  [ALL_FIELD_TYPES.date]: {
    type: 'time',
    scale: {
      ...ordinalFieldScaleFunctions,
      ...ordinalFieldAggrScaleFunctions
    },
    format: {
      legend: d => d,
      tooltip: [TOOLTIP_FORMAT_TYPES.NONE, TOOLTIP_FORMAT_TYPES.DATE]
    }
  },
  [ALL_FIELD_TYPES.geojson]: {
    type: 'geometry',
    scale: {
      ...notSupportedScaleOpts,
      ...notSupportAggrOpts
    },
    format: {
      legend: () => '...',
      tooltip: []
    }
  },
  [ALL_FIELD_TYPES.geoarrow]: {
    type: 'geometry',
    scale: {
      ...notSupportedScaleOpts,
      ...notSupportAggrOpts
    },
    format: {
      legend: () => '...',
      tooltip: []
    }
  },
  [ALL_FIELD_TYPES.object]: {
    type: 'numerical',
    scale: {},
    format: {
      legend: () => '...',
      tooltip: []
    }
  },
  [ALL_FIELD_TYPES.array]: {
    type: 'numerical',
    scale: {},
    format: {
      legend: () => '...',
      tooltip: []
    }
  },
  [ALL_FIELD_TYPES.h3]: {
    type: 'h3',
    scale: {
      ...notSupportedScaleOpts,
      ...notSupportAggrOpts
    },
    format: {
      legend: () => '...',
      tooltip: []
    }
  }
};

export const CHANNEL_SCALE_SUPPORTED_FIELDS = Object.keys(CHANNEL_SCALES).reduce(
  (accu, key) => ({
    ...accu,
    [key]: Object.keys(FIELD_OPTS).filter(
      ft => FIELD_OPTS[ft].scale[key] && Object.keys(FIELD_OPTS[ft].scale[key]).length
    )
  }),
  {} as {[id: string]: string[]}
);

export const DEFAULT_LAYER_COLOR = {
  tripArc: '#9226C6',
  begintrip_lat: '#1E96BE',
  dropoff_lat: '#FF991F',
  request_lat: '#52A353'
};

export const DEFAULT_LAYER_COLOR_PALETTE = 'Global Warming';
export const DEFAULT_LAYER_COLOR_PALETTE_STEPS = 6;

// let user pass in default tooltip fields
export const DEFAULT_TOOLTIP_FIELDS: any[] = [];

export const NO_VALUE_COLOR: RGBAColor = [0, 0, 0, 0];
/** Visible gray used when a color field has no value and missing features should stay on the map. */
export const MISSING_VALUE_COLOR: RGBAColor = [128, 128, 128, 255];

export const LEGEND_FADE_FACTOR = 0.15;

export const DEFAULT_PICKING_RADIUS = 3;

export const OVERLAY_BLENDINGS = {
  normal: {
    label: 'overlayBlending.normal',
    value: 'normal'
  },
  screen: {
    label: 'overlayBlending.screen',
    value: 'screen'
  },
  darken: {
    label: 'overlayBlending.darken',
    value: 'darken'
  }
};

export const LAYER_BLENDINGS = {
  additive: {
    label: 'layerBlending.additive',
    blendFunc: ['SRC_ALPHA', 'DST_ALPHA'],
    blendEquation: 'FUNC_ADD'
  },
  normal: {
    // reference to
    // https://limnu.com/webgl-blending-youre-probably-wrong/
    label: 'layerBlending.normal',
    blendFunc: ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA', 'ONE', 'ONE_MINUS_SRC_ALPHA'],
    blendEquation: ['FUNC_ADD', 'FUNC_ADD']
  },
  subtractive: {
    label: 'layerBlending.subtractive',
    blendFunc: ['ONE', 'ONE_MINUS_DST_COLOR', 'SRC_ALPHA', 'DST_ALPHA'],
    blendEquation: ['FUNC_SUBTRACT', 'FUNC_ADD']
  }
};

export const MAX_DEFAULT_TOOLTIPS = 5;

export const RESOLUTIONS = keyMirror({
  ONE_X: null,
  TWO_X: null
});

export const EXPORT_IMG_RATIOS = keyMirror({
  SCREEN: null,
  FOUR_BY_THREE: null,
  SIXTEEN_BY_NINE: null,
  CUSTOM: null
});

export type ImageRatioOption = {
  id: keyof typeof EXPORT_IMG_RATIOS;
  label: string;
  hidden?: boolean;
  getSize: (screenW: number, screenH: number) => {width: number; height: number};
};

export const ScreenRatioOption: ImageRatioOption = {
  id: EXPORT_IMG_RATIOS.SCREEN,
  label: 'modal.exportImage.ratioOriginalScreen',
  getSize: (screenW, screenH) => ({width: screenW, height: screenH})
};
export const CustomRatioOption: ImageRatioOption = {
  id: EXPORT_IMG_RATIOS.CUSTOM,
  label: 'modal.exportImage.ratioCustom',
  getSize: (mapW, mapH) => ({width: mapW, height: mapH})
};
export const FourByThreeRatioOption: ImageRatioOption = {
  id: EXPORT_IMG_RATIOS.FOUR_BY_THREE,
  label: 'modal.exportImage.ratio4_3',
  getSize: screenW => ({
    width: screenW,
    height: Math.round(screenW * 0.75)
  })
};
export const SixteenByNineRatioOption: ImageRatioOption = {
  id: EXPORT_IMG_RATIOS.SIXTEEN_BY_NINE,
  label: 'modal.exportImage.ratio16_9',
  getSize: screenW => ({
    width: screenW,
    height: Math.round(screenW * 0.5625)
  })
};

export const EXPORT_IMG_RATIO_OPTIONS: ReadonlyArray<ImageRatioOption> = [
  ScreenRatioOption,
  FourByThreeRatioOption,
  SixteenByNineRatioOption,
  CustomRatioOption
];

export type ExportResolutionOption =
  | keyof typeof RESOLUTIONS
  | '1280x720'
  | '1920x1080'
  | '2560x1440'
  | '1600x900'
  | '1024x768'
  | '1280x960'
  | '1600x1200'
  | '1920x1440';

export type ImageResolutionOption = {
  id: ExportResolutionOption;
  label: string;
  available: boolean;
  scale?: number;
  getSize: (screenW: number, screenH: number) => {width: number; height: number};
};

export const OneXResolutionOption: ImageResolutionOption = {
  id: RESOLUTIONS.ONE_X,
  label: '1x',
  available: true,
  scale: 1,
  getSize: (screenW, screenH) => ({
    width: screenW,
    height: screenH
  })
};

export const TwoXResolutionOption: ImageResolutionOption = {
  id: RESOLUTIONS.TWO_X,
  label: '2x',
  available: true,
  scale: 2,
  getSize: (screenW, screenH) => ({
    width: screenW * 2,
    height: screenH * 2
  })
};

// Fixed dimension options
export const Resolution1920x1080Option: ImageResolutionOption = {
  id: '1920x1080',
  label: '1920 × 1080 (16:9)',
  available: true,
  getSize: () => ({width: 1920, height: 1080})
};

export const Resolution1280x720Option: ImageResolutionOption = {
  id: '1280x720',
  label: '1280 × 720 (16:9)',
  available: true,
  getSize: () => ({width: 1280, height: 720})
};

export const Resolution2560x1440Option: ImageResolutionOption = {
  id: '2560x1440',
  label: '2560 × 1440 (16:9)',
  available: true,
  getSize: () => ({width: 2560, height: 1440})
};

export const Resolution1600x900Option: ImageResolutionOption = {
  id: '1600x900',
  label: '1600 × 900 (16:9)',
  available: true,
  getSize: () => ({width: 1600, height: 900})
};

export const Resolution1024x768Option: ImageResolutionOption = {
  id: '1024x768',
  label: '1024 × 768 (4:3)',
  available: true,
  getSize: () => ({width: 1024, height: 768})
};

export const Resolution1280x960Option: ImageResolutionOption = {
  id: '1280x960',
  label: '1280 × 960 (4:3)',
  available: true,
  getSize: () => ({width: 1280, height: 960})
};

export const Resolution1600x1200Option: ImageResolutionOption = {
  id: '1600x1200',
  label: '1600 × 1200 (4:3)',
  available: true,
  getSize: () => ({width: 1600, height: 1200})
};

export const Resolution1920x1440Option: ImageResolutionOption = {
  id: '1920x1440',
  label: '1920 × 1440 (4:3)',
  available: true,
  getSize: () => ({width: 1920, height: 1440})
};

export const EXPORT_IMG_RESOLUTION_OPTIONS: ReadonlyArray<ImageResolutionOption> = [
  OneXResolutionOption,
  TwoXResolutionOption,
  Resolution1280x720Option,
  Resolution1920x1080Option,
  Resolution2560x1440Option,
  Resolution1600x900Option,
  Resolution1024x768Option,
  Resolution1280x960Option,
  Resolution1600x1200Option,
  Resolution1920x1440Option
];

export const EXPORT_DATA_TYPE = keyMirror({
  CSV: null,
  GEOJSON: null,
  GEOPARQUET: null,
  SHAPEFILE: null,
  GEOPACKAGE: null,
  KML: null,
  KMZ: null
});

export const EXPORT_DATA_TYPE_OPTIONS = [
  {
    id: EXPORT_DATA_TYPE.CSV,
    label: 'csv',
    available: true
  },
  {
    id: EXPORT_DATA_TYPE.GEOJSON,
    label: 'geojson',
    available: true
  },
  {
    id: EXPORT_DATA_TYPE.GEOPARQUET,
    label: 'parquet',
    available: true
  },
  {
    id: EXPORT_DATA_TYPE.SHAPEFILE,
    label: 'shp',
    available: true
  },
  {
    id: EXPORT_DATA_TYPE.GEOPACKAGE,
    label: 'gpkg',
    available: true
  },
  {
    id: EXPORT_DATA_TYPE.KML,
    label: 'kml',
    available: true
  },
  {
    id: EXPORT_DATA_TYPE.KMZ,
    label: 'kmz',
    available: true
  }
];

// Export map types
export const EXPORT_MAP_FORMATS = keyMirror({
  HTML: null,
  JSON: null
});

export const EXPORT_HTML_MAP_MODES = keyMirror({
  READ: null,
  EDIT: null
});

// Export map options
export const EXPORT_MAP_FORMAT_OPTIONS = Object.entries(EXPORT_MAP_FORMATS).map(
  (entry: [string, any]) => ({
    id: entry[0],
    label: entry[1].toLowerCase(),
    available: true
  })
);

export function getHTMLMapModeTileUrl(mode: string): string {
  return `https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/map-${mode.toLowerCase()}-mode.png`;
}

export const EXPORT_HTML_MAP_MODE_OPTIONS = Object.entries(EXPORT_HTML_MAP_MODES).map(
  (entry: [string, any]) => ({
    id: entry[0],
    label: `modal.exportMap.html.${entry[1].toLowerCase()}`,
    available: true,
    url: getHTMLMapModeTileUrl(entry[1])
  })
);

export const DEFAULT_UUID_COUNT = 6;

export const DEFAULT_NOTIFICATION_MESSAGE = 'MESSAGE_NOT_PROVIDED';

export const DEFAULT_NOTIFICATION_TYPES = keyMirror({
  info: null,
  error: null,
  warning: null,
  success: null
});

export const DEFAULT_NOTIFICATION_TOPICS = keyMirror({
  global: null,
  file: null
});

// Minimum time between identical notifications about deck.gl errors
export const THROTTLE_NOTIFICATION_TIME = 330;

// Animation
export const BASE_SPEED = 600;
export const FPS = 60;

/**
 * 4 Animation Window Types
 * 1. free
 *  |->  |->
 * Current time is a fixed range, animation controller calls next animation frames continuously to animation a moving window
 * The increment id based on domain / BASE_SPEED * SPEED
 *
 * 2. incremental
 * |    |->
 * Same as free, current time is a growing range, only the max value of range increment during animation.
 * The increment is also based on domain / BASE_SPEED * SPEED
 *
 * 3. point
 * o -> o
 * Current time is a point, animation controller calls next animation frame continuously to animation a moving point
 * The increment is based on domain / BASE_SPEED * SPEED
 *
 * 4. interval
 * o ~> o
 * Current time is a point. An array of sorted time steps need to be provided.
 * animation controller calls next animation at a interval when the point jumps to the next step
 */
export const ANIMATION_WINDOW = keyMirror({
  free: null,
  incremental: null,
  point: null,
  interval: null
});
export const DEFAULT_TIME_FORMAT = 'MM/DD/YY HH:mm:ssa';
export const SPEED_CONTROL_RANGE: [number, number] = [0, 10];
export const SPEED_CONTROL_STEP = 0.001;

// Geocoder
export const GEOCODER_DATASET_NAME = 'geocoder_dataset';
export const GEOCODER_LAYER_ID = 'geocoder_layer';
export const GEOCODER_GEO_OFFSET = 0.05;
export const GEOCODER_ICON_COLOR: [number, number, number] = [255, 0, 0];
// Base icon size before anchor normalization. The geocoder pin icon is bottom-anchored
// and scaled to fit the ScatterplotLayer unit circle (~0.5x), so the rendered size is
// compensated here (80 * 2 = 160).
export const GEOCODER_ICON_SIZE = 160;

// Editor
export const EDITOR_LAYER_ID = 'kepler_editor_layer';
export const EDITOR_LAYER_PICKING_RADIUS = 6;
export const EDITOR_MODES = {
  DRAW_POLYGON: 'DRAW_POLYGON',
  DRAW_RECTANGLE: 'DRAW_RECTANGLE',
  DRAW_CIRCLE: 'DRAW_CIRCLE',
  DRAW_LASSO: 'DRAW_LASSO',
  DRAW_LINESTRING: 'DRAW_LINESTRING',
  DRAW_POINT: 'DRAW_POINT',
  EDIT: 'EDIT_VERTEX'
};

/** `properties.shape` of a polygon drawn with the lasso tool. */
export const LASSO_SHAPE = 'Lasso';

export const EDITOR_DRAW_MODES: string[] = [
  EDITOR_MODES.DRAW_POLYGON,
  EDITOR_MODES.DRAW_RECTANGLE,
  EDITOR_MODES.DRAW_CIRCLE,
  EDITOR_MODES.DRAW_LASSO,
  EDITOR_MODES.DRAW_LINESTRING,
  EDITOR_MODES.DRAW_POINT
];

export const PLOT_TYPES = keyMirror({
  histogram: null,
  lineChart: null
});

// Filter
export const INIT_FILTER_ITEMS_IN_DROPDOWN = 100;

// GPU Filtering
/**
 * Max number of filter value buffers that deck.gl provides
 */
export const MAX_GPU_FILTERS = 4;
export const MAP_THUMBNAIL_DIMENSION = {
  width: 300,
  height: 200
};

export const MAP_INFO_CHARACTER = {
  title: 100,
  description: 1024
};

// Load data
export const LOADING_METHODS = keyMirror({
  upload: null,
  storage: null,
  tileset: null
});

export const DEFAULT_FEATURE_FLAGS = {};

export const DATASET_FORMATS = keyMirror({
  row: null,
  geojson: null,
  csv: null,
  keplergl: null,
  arrow: null,
  duckdb: null
});

export const MAP_CONTROLS = keyMirror({
  visibleLayers: null,
  mapLegend: null,
  toggle3d: null,
  splitMap: null,
  mapDraw: null,
  mapLocale: null,
  mapTheme: null,
  effect: null,
  annotation: null,
  chart: null,
  viewportJson: null,
  mapInfo: null
});

export enum MapViewMode {
  MODE_2D = 'MODE_2D',
  MODE_3D = 'MODE_3D',
  MODE_GLOBE = 'MODE_GLOBE'
}

/**
 * Minimum zoom level allowed in globe mode. Negative values let the user zoom
 * out further than the web-mercator default of 0, so the whole globe can be
 * pulled back to appear smaller on screen.
 */
export const GLOBE_MIN_ZOOM = 2;

/**
 * Maximum zoom in globe mode.
 *
 * The previous "empty rectangles" at high zoom were caused by the vector basemap
 * layer declaring `maxZoom: 23` while the raw tile endpoints only have data to
 * z16 (mapbox-streets-v8) / z14 (CARTO) — deck then requested non-existent tiles
 * that 404. That is fixed in `getGlobeBaseLayers` by setting `maxZoom` to each
 * source's true data max so deck overzooms instead.
 *
 * The remaining practical ceiling is float32 precision: deck's globe places
 * geometry in common space on a sphere of radius 256 with no fp64/relative-to-
 * center trick, so beyond ~visual-zoom 16 (roughly this mapState zoom minus
 * `zoomAdjust(lat)` ≈ 1.65 at the equator) geometry starts to jitter/drift.
 */
export const GLOBE_MAX_ZOOM = 16;

/**
 * Maximum absolute center latitude allowed in globe mode. Kept just inside
 * deck.gl's Web Mercator limit (~85.051°), where its globe zoom/latitude coupling
 * and the basemap tiles end; beyond it the view would be centered on the solid
 * polar cap. Applies symmetrically to the northern and southern hemisphere.
 */
export const GLOBE_MAX_LATITUDE = 85;

export type GlobeConfig = {
  atmosphere: boolean;
  /**
   * When true, draw a large sun-independent uniform glow in addition to the
   * realistic scattering sky halo.
   */
  hugeHalo?: boolean;
  /**
   * Multiplier for huge-halo shell thickness. `1` is the baseline (~14% beyond
   * the globe); the configured default is 3.5.
   */
  hugeHaloRadius?: number;
  /** Opacity of the huge-halo glow (0–1). Default: 0.2. */
  hugeHaloOpacity?: number;
  azimuth: boolean;
  azimuthAngle: number;
  terminator: boolean;
  terminatorOpacity: number;
  basemap: boolean;
  labels: boolean;
  labelsColor: [number, number, number];
  adminLines: boolean;
  adminLinesColor: [number, number, number];
  water: boolean;
  waterColor: [number, number, number];
  surfaceColor: [number, number, number];
  surface: boolean;
  backgroundColor?: [number, number, number];
  stars?: boolean;
};

export type Globe = {
  enabled: boolean;
  config: GlobeConfig;
};

export const DEFAULT_GLOBE_CONFIG: Required<GlobeConfig> = {
  atmosphere: true,
  hugeHalo: true,
  hugeHaloRadius: 3.5,
  hugeHaloOpacity: 0.2,
  azimuth: false,
  azimuthAngle: 45,
  terminator: true,
  terminatorOpacity: 0.35,
  basemap: true,
  labels: false,
  labelsColor: [114.75, 114.75, 114.75],
  adminLines: true,
  adminLinesColor: [40, 63, 93],
  water: true,
  waterColor: [17, 35, 48],
  surface: true,
  surfaceColor: [9, 16, 29],
  // Color of the empty space rendered around the globe (deck.gl clear color).
  // Matches the previous hardcoded clear color [0.015, 0.035, 0.065] in 0-1 space.
  backgroundColor: [4, 9, 17],
  // Starfield behind the globe is on by default in globe view.
  stars: true
};

export const GLOBE_SUPPORTED_LAYERS: Record<string, boolean> = {
  point: true,
  arc: true,
  grid: true,
  hexagon: true,
  geojson: true,
  cluster: true,
  donut: true,
  icon: true,
  hexagonId: true,
  '3D': true,
  vectorTile: true,
  line: true,
  trip: true,
  rasterTile: true,
  heatmap: true,
  contour: true,
  voronoi: false,
  s2: false,
  tile3d: false,
  flow: true,
  emitter: true,
  // Flow Field uses mercator ClipExtension bounds; stock clipping is wrong on globe.
  flowField: false,
  // Zarr chunks are reprojected into Web Mercator, so the layer draws nothing on the globe.
  zarr: false
};

export enum MapSplitMode {
  SINGLE_MAP = 'SINGLE_MAP',
  DUAL_MAP = 'DUAL_MAP',
  SWIPE_COMPARE = 'SWIPE_COMPARE'
}

/**
 * A multiplier for screen-space width/scale for Arc, Line, Icon and Text layers.
 * Required in order to maintain the same appearance after upgrading to deck.gl v8.5.
 * https://github.com/visgl/deck.gl/blob/master/docs/upgrade-guide.md
 */
export const PROJECTED_PIXEL_SIZE_MULTIPLIER = 2 / 3;

/**
 * Maximum value for text outline width
 */
export const TEXT_OUTLINE_MULTIPLIER = 5;

export const dataTestIds: Record<string, string> = {
  infoIcon: 'info-icon',
  warningIcon: 'warning-icon',
  errorIcon: 'error-icon',
  successIcon: 'success-icon',
  checkmarkIcon: 'checkmark-icon',
  copyNotificationIcon: 'copy-notification-icon',
  sortableLayerItem: 'sortable-layer-item',
  staticLayerItem: 'static-layer-item',
  layerTitleEditor: 'layer__title__editor',
  layerPanel: 'layer-panel',
  sortableEffectItem: 'sortable-effect-item',
  staticEffectItem: 'static-effect-item',
  providerLoading: 'provider-loading',
  providerMapInfoPanel: 'provider-map-info-panel',
  providerSelect: 'provider-select',
  cloudHeader: 'cloud-header',
  providerShareMap: 'provider-share-map'
};

// Effects
export const DEFAULT_TIMEZONE = 'UTC';
export const DEFAULT_POST_PROCESSING_EFFECT_TYPE = 'ink';

export const DEFAULT_LIGHT_COLOR: [number, number, number] = [255, 255, 255];
export const DEFAULT_LIGHT_INTENSITY = 1;
export const SHADOW_MAP_RESOLUTIONS = {low: 0.5, auto: 1, high: 1.5} as const;
export const DEFAULT_SHADOW_INTENSITY = 0.5;
export const DEFAULT_SHADOW_COLOR: [number, number, number] = [0, 0, 0];

export const LIGHT_AND_SHADOW_EFFECT_TIME_MODES = {
  pick: 'pick' as const,
  current: 'current' as const,
  animation: 'animation' as const
};
export type LightAndShadowEffectTimeMode = 'pick' | 'current' | 'animation';
export const DEFAULT_LIGHT_AND_SHADOW_PROPS: {
  timestamp: number;
  timeMode: LightAndShadowEffectTimeMode;
  shadowIntensity: number;
  shadowColor: [number, number, number];
  sunLightColor: [number, number, number];
  sunLightIntensity: number;
  ambientLightColor: [number, number, number];
  ambientLightIntensity: number;
} = {
  timestamp: Date.now(),
  timeMode: LIGHT_AND_SHADOW_EFFECT_TIME_MODES.pick as LightAndShadowEffectTimeMode,
  shadowIntensity: DEFAULT_SHADOW_INTENSITY,
  shadowColor: [...DEFAULT_SHADOW_COLOR] as [number, number, number],
  sunLightColor: [...DEFAULT_LIGHT_COLOR] as [number, number, number],
  sunLightIntensity: DEFAULT_LIGHT_INTENSITY,
  ambientLightColor: [...DEFAULT_LIGHT_COLOR] as [number, number, number],
  ambientLightIntensity: DEFAULT_LIGHT_INTENSITY
};

export const LIGHT_AND_SHADOW_EFFECT: EffectDescription = {
  type: 'lightAndShadow',
  name: 'Light & Shadow',
  description: 'effectDescription.lightAndShadow',
  parameters: [
    {name: 'timestamp', min: 0, max: Number.MAX_SAFE_INTEGER},
    {name: 'shadowIntensity', min: 0, max: 1, defaultValue: DEFAULT_SHADOW_INTENSITY},
    {
      name: 'shadowMapResolution',
      min: SHADOW_MAP_RESOLUTIONS.low,
      max: SHADOW_MAP_RESOLUTIONS.high,
      defaultValue: SHADOW_MAP_RESOLUTIONS.auto
    },
    {name: 'sunLightIntensity', min: 0, max: 5, defaultValue: DEFAULT_LIGHT_INTENSITY},
    {name: 'ambientLightIntensity', min: 0, max: 5, defaultValue: DEFAULT_LIGHT_INTENSITY},
    {name: 'shadowColor', type: 'color', min: 0, max: 255, defaultValue: DEFAULT_SHADOW_COLOR},
    {name: 'sunLightColor', type: 'color', min: 0, max: 255, defaultValue: DEFAULT_LIGHT_COLOR},
    {name: 'ambientLightColor', type: 'color', min: 0, max: 255, defaultValue: DEFAULT_LIGHT_COLOR}
  ]
};

export const DISTANCE_FOG_TYPE = 'distanceFog';
export const SURFACE_FOG_TYPE = 'surfaceFog';

export const POSTPROCESSING_EFFECTS: {[key: string]: EffectDescription} = {
  ink: {
    type: 'ink',
    name: 'Ink',
    description: 'effectDescription.ink',
    parameters: [{name: 'strength', min: 0, max: 1}]
  },
  brightnessContrast: {
    type: 'brightnessContrast',
    name: 'Brightness & Contrast',
    description: 'effectDescription.brightnessContrast',
    parameters: [
      {name: 'brightness', min: -1, max: 1},
      {name: 'contrast', min: -1, max: 1}
    ]
  },
  hueSaturation: {
    type: 'hueSaturation',
    name: 'Hue & Saturation',
    description: 'effectDescription.hueSaturation',
    parameters: [
      {name: 'hue', min: -1, max: 1},
      {name: 'saturation', defaultValue: 0.25, min: -1, max: 1}
    ]
  },
  vibrance: {
    type: 'vibrance',
    name: 'Vibrance',
    description: 'effectDescription.vibrance',
    parameters: [{name: 'amount', defaultValue: 0.5, min: -1, max: 1}]
  },
  sepia: {
    type: 'sepia',
    name: 'Sepia',
    description: 'effectDescription.sepia',
    parameters: [{name: 'amount', min: 0, max: 1}]
  },
  dotScreen: {
    type: 'dotScreen',
    name: 'Dot Screen',
    description: 'effectDescription.dotScreen',
    parameters: [
      {
        name: 'angle',
        min: 0,
        max: Math.PI / 2
      },
      {
        name: 'size',
        min: 1,
        max: 20
      },
      {
        name: 'center',
        type: 'array',
        label: ['Center X', 'Center Y'],
        defaultValue: [0.5, 0.5],
        min: 0,
        max: 1
      }
    ]
  },
  colorHalftone: {
    type: 'colorHalftone',
    name: 'Color Halftone',
    description: 'effectDescription.colorHalftone',
    parameters: [
      {
        name: 'angle',
        min: 0,
        max: Math.PI / 2
      },
      {
        name: 'size',
        min: 1,
        max: 20
      },
      {
        name: 'center',
        type: 'array',
        label: ['Center X', 'Center Y'],
        defaultValue: [0.5, 0.5],
        min: 0,
        max: 1
      }
    ]
  },
  noise: {
    type: 'noise',
    name: 'Noise',
    description: 'effectDescription.noise',
    parameters: [{name: 'amount', min: 0, max: 1}]
  },
  triangleBlur: {
    type: 'triangleBlur',
    name: 'Blur (Triangle)',
    description: 'effectDescription.triangleBlur',
    parameters: [{name: 'radius', min: 0, max: 100}]
  },
  zoomBlur: {
    type: 'zoomBlur',
    name: 'Blur (Zoom)',
    description: 'effectDescription.zoomBlur',
    parameters: [
      {
        name: 'strength',
        defaultValue: 0.05,
        min: 0,
        max: 1
      },
      {
        name: 'center',
        type: 'array',
        label: ['Center X', 'Center Y'],
        defaultValue: [0.5, 0.5],
        min: 0,
        max: 1
      }
    ]
  },
  tiltShift: {
    type: 'tiltShift',
    name: 'Blur (Tilt Shift)',
    description: 'effectDescription.tiltShift',
    parameters: [
      {
        name: 'blurRadius',
        label: 'Blur',
        min: 0,
        max: 50
      },
      {
        name: 'gradientRadius',
        label: 'Gradient',
        min: 0,
        max: 400
      },
      {
        name: 'start',
        type: 'array',
        label: ['Start', false],
        defaultValue: [0.0, 0.0],
        min: 0,
        max: 1
      },
      {
        name: 'end',
        type: 'array',
        label: ['End', false],
        defaultValue: [1, 1],
        min: 0,
        max: 1
      }
    ]
  },
  edgeWork: {
    type: 'edgeWork',
    name: 'Edge work',
    description: 'effectDescription.edgeWork',
    parameters: [{name: 'radius', min: 1, max: 50}]
  },
  vignette: {
    type: 'vignette',
    name: 'Vignette',
    description: 'effectDescription.vignette',
    parameters: [
      {name: 'amount', min: 0, max: 1},
      {name: 'radius', min: 0, max: 1}
    ]
  },
  magnify: {
    type: 'magnify',
    name: 'Magnify',
    description: 'effectDescription.magnify',
    parameters: [
      {
        name: 'screenXY',
        type: 'array',
        label: ['Position X', 'Position Y'],
        defaultValue: [0.5, 0.5],
        min: 0,
        max: 1
      },
      {
        name: 'radiusPixels',
        label: 'Size',
        min: 10,
        max: 500
      },
      {
        name: 'zoom',
        min: 0.5,
        max: 50
      },
      {
        name: 'borderWidthPixels',
        label: 'Border Width',
        defaultValue: 3,
        min: 0,
        max: 50
      }
    ]
  },
  hexagonalPixelate: {
    type: 'hexagonalPixelate',
    name: 'Hexagonal Pixelate',
    description: 'effectDescription.hexagonalPixelate',
    parameters: [{name: 'scale', defaultValue: 20, min: 1, max: 50}]
  },
  distanceFog: {
    type: DISTANCE_FOG_TYPE,
    name: 'Distance Fog',
    description: 'effectDescription.distanceFog',
    parameters: [
      {name: 'density', defaultValue: 0.5, min: 0, max: 1},
      {name: 'fogStart', label: 'Start', defaultValue: 0.3, min: 0, max: 1},
      {name: 'fogRange', label: 'Range', defaultValue: 0.5, min: 0.01, max: 1},
      {name: 'fogColor', type: 'color', min: 0, max: 255, defaultValue: [217, 222, 230]}
    ]
  },
  surfaceFog: {
    type: SURFACE_FOG_TYPE,
    name: 'Surface Fog',
    description: 'effectDescription.surfaceFog',
    parameters: [
      {name: 'density', defaultValue: 0.6, min: 0, max: 1},
      {name: 'height', label: 'Elevation (m)', defaultValue: 50, min: -200, max: 6000},
      {
        name: 'animateHeight',
        type: 'checkbox',
        label: 'Animate Elevation',
        tooltip:
          'Animates elevation from start to end value during video export preview and recording.',
        defaultValue: false,
        min: 0,
        max: 1
      },
      {name: 'heightEnd', label: 'End Elevation (m)', defaultValue: 100, min: -200, max: 6000},
      {
        name: 'linearEasing',
        type: 'checkbox',
        label: 'Linear Easing',
        tooltip:
          'Uses constant speed instead of smooth ease-in / ease-out during elevation animation.',
        defaultValue: false,
        min: 0,
        max: 1
      },
      {name: 'thickness', label: 'Transition (m)', defaultValue: 50, min: 0, max: 1000},
      {
        name: 'fogColor',
        type: 'color',
        label: 'Fog Color',
        min: 0,
        max: 255,
        defaultValue: [230, 235, 242]
      },
      {
        name: 'pattern',
        type: 'checkbox',
        label: 'Water',
        tooltip: 'Renders a reflective water surface instead of fog.',
        defaultValue: false,
        min: 0,
        max: 1
      },
      {
        name: 'rippleModifier',
        label: 'Ripple Modifier',
        defaultValue: 0.3,
        min: 0,
        max: 1
      },
      {
        name: 'rippleSpeed',
        label: 'Ripple Speed (×)',
        defaultValue: 1,
        min: 0,
        max: 5
      }
    ]
  }
};

export const EFFECT_DESCRIPTIONS: EffectDescription[] = [
  LIGHT_AND_SHADOW_EFFECT,
  ...Object.keys(POSTPROCESSING_EFFECTS).map(keyName => POSTPROCESSING_EFFECTS[keyName])
];

export type EffectType =
  | 'ink'
  | 'brightnessContrast'
  | 'hueSaturation'
  | 'vibrance'
  | 'sepia'
  | 'dotScreen'
  | 'colorHalftone'
  | 'noise'
  | 'triangleBlur'
  | 'zoomBlur'
  | 'tiltShift'
  | 'edgeWork'
  | 'vignette'
  | 'magnify'
  | 'hexagonalPixelate'
  | 'distanceFog'
  | 'surfaceFog'
  | 'lightAndShadow';

export const SYNC_TIMELINE_MODES: Record<string, SyncTimelineMode> = {
  start: 0,
  end: 1
};

export const GEOARROW_METADATA_KEY = 'ARROW:extension:name';

/**
 * Enum holding GeoArrow extension type names
 */
export enum GEOARROW_EXTENSIONS {
  POINT = 'geoarrow.point',
  LINESTRING = 'geoarrow.linestring',
  POLYGON = 'geoarrow.polygon',
  MULTIPOINT = 'geoarrow.multipoint',
  MULTILINESTRING = 'geoarrow.multilinestring',
  MULTIPOLYGON = 'geoarrow.multipolygon',
  WKB = 'geoarrow.wkb'
}

export const LOADERS_CDN_VERSION = '4.3.2';
export const LOADERS_CDN_URL = 'https://unpkg.com/@loaders.gl';

export const getLoaderOptions = () => {
  return {
    mvt: {
      workerUrl: `${LOADERS_CDN_URL}/mvt@${LOADERS_CDN_VERSION}/dist/mvt-worker.js`
    },
    'quantized-mesh': {
      workerUrl: `${LOADERS_CDN_URL}/terrain@${LOADERS_CDN_VERSION}/dist/quantized-mesh-worker.js`
    },
    npy: {
      workerUrl: `${LOADERS_CDN_URL}/textures@${LOADERS_CDN_VERSION}/dist/npy-worker.js`
    }
  };
};

export const CUSTOM_SCENEGRAPH_MODEL_ID = 'custom';
export const DEFAULT_SCENEGRAPH_MODEL_ID = 'default-model';
export const LEGACY_DEFAULT_SCENEGRAPH_URL =
  'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Duck/glTF-Binary/Duck.glb';
const MODELS_BASE_URL =
  'https://studio-public-data.foursquare.com/statics/keplergl/3d-models.2022-06-13';

export type ScenegraphModel = {
  id: string;
  label: string;
  icon: any;
  url: string | null;
  /** [roll, pitch, yaw] added to the layer angle sliders */
  angles: [number, number, number];
  scale: number;
};

/** Gallery shared by the trip layer and the point 3D layer. */
const SCENEGRAPH_GALLERY_MODELS: ScenegraphModel[] = [
  {
    id: 'airplane',
    label: 'Airplane',
    icon: null,
    url: `${MODELS_BASE_URL}/Plane.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'boeing777',
    label: 'Airliner',
    icon: null,
    url: `${MODELS_BASE_URL}/Airliner.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'uber-evtol',
    label: 'VTOL',
    icon: null,
    url: `${MODELS_BASE_URL}/evtol.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'hang-glider',
    label: 'Glider',
    icon: null,
    url: `${MODELS_BASE_URL}/Hangglider.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'helicopter',
    label: 'Helicopter',
    icon: null,
    url: `${MODELS_BASE_URL}/Helicopter.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'bicycle',
    label: 'Bicycle',
    icon: null,
    url: `${MODELS_BASE_URL}/Bicycle.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'scooter',
    label: 'Scooter',
    icon: null,
    url: `${MODELS_BASE_URL}/Scooter.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'car',
    label: 'Car',
    icon: null,
    url: `${MODELS_BASE_URL}/Car.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'truck',
    label: 'Truck',
    icon: null,
    url: `${MODELS_BASE_URL}/Truck.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'semitruck',
    label: 'Semitruck',
    icon: null,
    url: `${MODELS_BASE_URL}/Semitruck.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  },
  {
    id: 'cargoship',
    label: 'Cargoship',
    icon: null,
    url: `${MODELS_BASE_URL}/Cargoship.glb`,
    angles: [0, 0, 0],
    scale: 1.0
  }
];

const CUSTOM_SCENEGRAPH_MODEL: ScenegraphModel = {
  id: CUSTOM_SCENEGRAPH_MODEL_ID,
  label: 'Custom',
  icon: null,
  url: null,
  angles: [0, 0, 0],
  scale: 1.0
};

/** Duck used by the point 3D layer. Yaw lives on the model so angle Z can default to 0. */
export const DEFAULT_SCENEGRAPH_MODEL: ScenegraphModel = {
  id: DEFAULT_SCENEGRAPH_MODEL_ID,
  label: 'Ducky',
  icon: null,
  url: `${MODELS_BASE_URL}/Duck-Kepler-3D-Layer.glb`,
  angles: [0, 0, 90],
  scale: 150
};

export const TRIP_LAYER_SCENEGRAPH_MODELS: ScenegraphModel[] = [
  ...SCENEGRAPH_GALLERY_MODELS,
  CUSTOM_SCENEGRAPH_MODEL
];

/** Same gallery as trips, plus Ducky and a custom URL. */
export const SCENEGRAPH_LAYER_MODELS: ScenegraphModel[] = [
  ...SCENEGRAPH_GALLERY_MODELS,
  DEFAULT_SCENEGRAPH_MODEL,
  CUSTOM_SCENEGRAPH_MODEL
];
