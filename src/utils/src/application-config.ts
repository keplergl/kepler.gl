// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {MapLib, MapRef} from 'react-map-gl/mapbox-legacy';

import {KEPLER_UNFOLDED_BUCKET} from '@kepler.gl/constants';
import type {BaseMapLibraryType} from '@kepler.gl/constants';

import type {DatabaseAdapter} from './application-config-types';

/**
 * Represents a custom SVG icon that can be used in the icon layer.
 * The mesh describes the icon's geometry as triangulated SVG paths.
 *
 * Important: Triangle cells must use counter-clockwise (CCW) winding order.
 * Positions should be in the range [-1, 1] on both axes.
 */
export type SvgIcon = {
  /** Unique identifier for the icon, used as the value in the data's icon column */
  id: string;
  /** Triangulated SVG path geometry */
  mesh: {
    /** Triangle cell indices referencing positions (CCW winding order) */
    cells: [number, number, number][];
    /** Vertex positions [x, y, z] in range [-1, 1] */
    positions: [number, number, number][];
  };
};

/**
 * Detect if running with webpack build tool
 */
function isWebpackBuild(): boolean {
  // @ts-ignore - __webpack_require__ is injected by webpack at runtime
  return typeof __webpack_require__ !== 'undefined';
}

export type MapLibInstance = MapLib;
export type GetMapRef = ReturnType<MapRef['getMap']>;

export type BaseMapLibraryConfig = {
  getMapLib: () => Promise<MapLibInstance>;
  mapLibAttributionCssClass: string;
  mapLibCssClass: string;
  mapLibName: string;
  mapLibUrl: string;
};

/**
 * A mechanism to override default Kepler values/settings so that we
 * without having to make application-specific changes to the kepler repo.
 */
/**
 * Controls which Redux actions are suppressed by the dev-mode Redux logger.
 * Mirrors the `log.level` convention used by luma.gl / deck.gl.
 *
 * - `0` — log every action (no filtering)
 * - `1` — suppress the highest-frequency UI noise:
 *          MOUSE_MOVE, LAYER_HOVER, SET_MAP_BOUNDARY, SET_LOADING_INDICATOR,
 *          SET_LOADING_PROGRESS
 * - `2` — suppress everything in level 1 plus map/layer update chatter:
 *          LOAD_MAP_STYLES, UPDATE_MAP, LAYER_VISUAL_CHANGE,
 *          ON_MAP_CLICK, FILTER_CHANGE, MAP_LOAD_STARTED
 *
 * Effects by context:
 * - **redux-logger** (console output): only active when `NODE_ENV === 'local'` (i.e. `yarn start`)
 * - **Redux DevTools** (`actionsBlacklist`): active whenever the browser extension is present,
 *   regardless of `NODE_ENV`
 *
 * Default: `1`
 *
 * @example
 * ```ts
 * initApplicationConfig({ reduxLogLevel: 2 }); // quieter dev console
 * initApplicationConfig({ reduxLogLevel: 0 }); // see every action
 * ```
 */
export type ReduxLogLevel = 0 | 1 | 2;

/** Built-in file formats that can be listed in {@link KeplerApplicationConfig.acceptedFileFormats}. */
export type KeplerAcceptedFileFormat =
  | 'csv'
  | 'tsv'
  | 'dsv'
  | 'json'
  | 'geojson'
  | 'ndjson'
  | 'jsonl'
  | 'geojsonl'
  | 'ndgeojson'
  | 'ldgeojson'
  | 'kml'
  | 'gpx'
  | 'tcx'
  | 'arrow'
  | 'feather'
  | 'parquet'
  | 'pmtiles'
  | 'shp'
  | 'shapefile'
  | 'zip'
  | 'dbf'
  | 'shx'
  | 'prj'
  | 'cpg'
  | 'xlsx'
  | 'xls'
  | 'xlsm'
  | 'xlsb'
  | 'excel'
  | 'fgb'
  | 'flatgeobuf';

/** Elevation source that serves DEM image tiles */
export type RasterElevationSource = {
  /** Tile URL template with {z}, {x} and {y}, or a URL of a raster .pmtiles archive */
  url: string;
  /** How elevation is stored in pixel colors. Default is 'terrarium'. */
  encoding?: 'terrarium' | 'mapbox';
  /** Lowest zoom level that has tiles. Default is 0. */
  minZoom?: number;
  /** Highest zoom level to request. Deeper zooms and gaps in coverage use parent tiles. Default is 15. */
  maxZoom?: number;
  /** Credit displayed on the map */
  attribution?: {title: string; url: string};
};

/**
 * Public global elevation tiles by Mapterhorn. No API key is needed.
 * The project publishes no usage limits or availability guarantees.
 */
export const MAPTERHORN_ELEVATION_SOURCE: RasterElevationSource = {
  url: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',
  encoding: 'terrarium',
  // Some regions have deeper tiles, but the extra detail isn't visible in a simplified mesh
  maxZoom: 15,
  attribution: {title: '© Mapterhorn', url: 'https://mapterhorn.com/attribution'}
};

export type KeplerApplicationConfig = {
  /** Default name of export HTML file, can be overridden by user */
  defaultHtmlName?: string;
  defaultImageName?: string;
  defaultJsonName?: string;
  defaultDataName?: string;
  defaultExportJsonSettings?: {
    hasData?: boolean;
  };
  /**
   * Whether to show editable application name and website controls for exported maps.
   * Enabled by default.
   */
  enableCustomExportBranding?: boolean;
  /** Show the Paste tab for text data in Add Data. Enabled by default. */
  supportPaste?: boolean;
  baseMapLibraryConfig?: Record<BaseMapLibraryType, BaseMapLibraryConfig>;
  plugins?: any[];
  // KeplerTable alternative
  // TODO improve typing by exporting KeplerTable interface to @kepler.gl/types
  table?: any;
  database?: DatabaseAdapter | null;

  // Disable progressive loading for arrow files
  useArrowProgressiveLoading?: boolean;
  // Use the onFilteredItemsChange callback for DataFilterExtension.
  // Enabling this option may cause performance issues when dealing with a large number of layers or sublayers,
  // especially if large Arrow files are split into relatively small batches (should be fixed in the future).
  useOnFilteredItemsChange?: boolean;

  // A URL to the CDN where the kepler.gl assets are hosted.
  cdnUrl?: string;
  /**
   * Folder that Export data loads sql.js from to write GeoPackage files. It must hold
   * `sql-wasm.js` and `sql-wasm.wasm` from the sql.js version kepler.gl depends on.
   * Empty loads them from jsDelivr.
   */
  sqlJsUrl?: string;
  /**
   * URL of `parquet_wasm_bg.wasm` from the parquet-wasm version kepler.gl depends on,
   * which Export data uses to write GeoParquet files. Empty loads it from unpkg.
   */
  parquetWasmUrl?: string;

  // Raster Tile layer config
  // Raster Tile layer is under development and not ready for production use. Disabled by default.
  enableRasterTileLayer?: boolean;
  /** Whether to use Titiler v0.21 API endpoints instead of v0.11 */
  rasterServerUseLatestTitiler?: boolean;
  /** An array of URLs to shards of the raster tile server to be used by the raster tile layer. */
  rasterServerUrls?: string[];
  /** If true then try to fetch quantized elevation meshes from raster servers */
  rasterServerSupportsElevation?: boolean;
  /**
   * DEM tiles used to elevate raster tile layers without a mesh server. Not set by default, because
   * the tile host can see which areas are viewed. When set, it's used instead of raster servers.
   * See MAPTERHORN_ELEVATION_SOURCE for a public global source.
   */
  rasterElevationSource?: RasterElevationSource | null;
  /** How many times to retry a request if case of rasterServerServerErrorsToRetry errors */
  rasterServerMaxRetries?: number;
  /** How long between retries */
  rasterServerRetryDelay?: number;
  /** An array of HTTP status codes that should be retried when encountered. */
  rasterServerServerErrorsToRetry?: number[];
  /** Maximum number of simultaneous requests per raster server. 0 - no limit */
  rasterServerMaxPerServerRequests?: number;
  /** Whether to show the server input field in the raster tile layer setup form */
  rasterServerShowServerInput?: boolean;

  // WMS layer config -- Experimental
  // WMS layer is under development and not ready for production use. Disabled by default.
  enableWMSLayer?: boolean;

  // ArcGIS map and image service layer config
  // Enabled by default. Set false to hide ArcGIS in Add Data and layer type pickers.
  // Existing ArcGIS layers in saved maps can still render.
  enableArcGISLayer?: boolean;

  // Zarr layer config -- Experimental
  // Enabled by default. Set false to hide Zarr in Add Data and layer type pickers.
  // Existing Zarr layers in saved maps can still render.
  enableZarrLayer?: boolean;

  // Flow layer config
  enableFlowLayer?: boolean;

  // Bitmap layer config
  enableBitmapLayer?: boolean;

  // A5 layer config
  // A5 DGGS layer is optional. Disabled by default; enable via initApplicationConfig.
  enableA5Layer?: boolean;

  // GeoHash layer config
  // GeoHash layer is optional. Enabled by default; disable via initApplicationConfig.
  enableGeohashLayer?: boolean;

  // Flow Field (streamlines) layer config
  enableFlowFieldLayer?: boolean;

  // Emitter (animated particle plumes) layer config
  // Enabled by default. Set false to hide Emitter in layer type pickers.
  // Existing Emitter layers in saved maps can still render.
  enableEmitterLayer?: boolean;

  // Contour layer config -- Experimental
  // Enabled by default. Set false to hide Contour in layer type pickers.
  // Existing Contour layers in saved maps can still render.
  enableContourLayer?: boolean;

  // Voronoi Mosaic layer config
  // Enabled by default. Set false to hide Voronoi in layer type pickers.
  // Existing Voronoi layers in saved maps can still render.
  enableVoronoiLayer?: boolean;

  // Donut layer config
  // Enabled by default. Set false to hide Donut in layer type pickers.
  // Existing Donut layers in saved maps can still render.
  enableDonutLayer?: boolean;

  /** Whether to show example URLs in tileset setup forms (vector tile, raster tile, WMS, 3D tile) */
  showInlineTilesetExamples?: boolean;

  // Image export config
  /** Whether to apply fix for uglify error in dom-to-image (should be true for webpack builds, false for Vite) */
  escapeXhtmlForWebpack?: boolean;

  /** Maximum pitch angle in degrees. deck.gl defaults to 60; set higher (up to 85) for elevated perspectives.
   *  Note: values above 60 may cause rendering artifacts with some basemap tile providers. */
  maxPitch?: number;

  /**
   * Draw flat-map layers on every visible world copy. Disabled by default because
   * each copy adds rendering and picking work. With it disabled, layers can be
   * missing on adjacent world copies across the antimeridian. Enable with
   * `initApplicationConfig({enableMapRepeat: true})`.
   */
  enableMapRepeat?: boolean;

  /** Whether to enable the annotations feature. Enabled by default. */
  enableAnnotations?: boolean;

  /**
   * Whether to enable extended Draw on Map sketch tools: Point, Line, Copy all,
   * Convert to Layer, and Edit Properties.
   * Polygon and rectangle drawing remain available when this is disabled. Enabled by default.
   */
  enableDrawOnMapSketches?: boolean;

  /**
   * Calculate numeric layer scales from rows inside that layer's polygon filters.
   * Disabled by default so polygon edits preserve the dataset's scale domains.
   */
  enablePolygonFilteredLayerDomains?: boolean;

  /** Whether to show the map navigation control (zoom buttons and compass). Enabled by default. */
  enableMapNavigationControl?: boolean;

  /**
   * Whether to show a side panel header button that toggles full screen for the kepler.gl UI.
   * Enabled by default. Application UI rendered outside of kepler.gl is hidden in full screen.
   * The button is not shown where the browser does not allow full screen, such as an iframe
   * without `allow="fullscreen"`.
   *
   * @example
   * ```
   * initApplicationConfig({enableFullscreenControl: false});
   * ```
   */
  enableFullscreenControl?: boolean;

  /**
   * Whether to enable the map context menu for coordinates and annotations. Enabled by default.
   * Disable this when the host application handles the map's context menu event.
   */
  enableMapContextMenu?: boolean;

  /** Allow legend range highlighting and fading other layers. Enabled by default. */
  enableLegendHighlight?: boolean;

  /** Whether to show the map scale bar at the bottom-left of the map. Enabled by default. */
  enableMapScale?: boolean;

  /**
   * Fit the map to a dataset when the layer type dropdown gives a manually
   * added layer its first type. The layer already has a dataset (chosen from
   * Add Layer). Programmatic `layerTypeChange`, saved configs, and later type
   * changes do not move the map.
   * Enabled by default. Disable with {@link initApplicationConfig}.
   *
   * @example
   * ```
   * initApplicationConfig({enableFitBoundsOnManualLayer: false});
   * ```
   */
  enableFitBoundsOnManualLayer?: boolean;

  /** Whether to enable the swipe compare mode in split map view. Enabled by default. */
  enableSwipeMode?: boolean;

  /** Whether to show the option to switch to the globe view. Enabled by default. */
  enableGlobeView?: boolean;

  /**
   * Animate switches between the Top (2D), 3D and globe views: the camera tilts between
   * Top and 3D, and the map projection bends into and out of the globe on supported
   * browsers. Enabled by default.
   */
  enableViewTransitions?: boolean;

  /** Whether to enable the layer groups feature. Enabled by default. */
  enableLayerGroups?: boolean;

  /** Whether to record layer, filter value and base map edits and enable undo/redo keyboard shortcuts. Enabled by default. */
  enableUndoRedo?: boolean;

  /** Whether values can be edited from a pinned tooltip. Enabled by default, and always off in read-only maps. */
  enableValueEditing?: boolean;

  /**
   * Whether to show per-layer tooltip field controls. Enabled by default.
   * Existing tooltip field overrides still apply when the controls are hidden.
   */
  enableLayerTooltipFields?: boolean;

  /**
   * Named UI themes to cycle (`dark`, `light`, `space`, `base`).
   * Empty (default): dark theme, no switcher.
   * One theme: that theme is used, no switcher.
   * Two or more: first is the default, a map control cycles the list.
   */
  themes?: string[];

  /** Whether to show column statistics in the data table modal. Enabled by default. */
  enableColumnStats?: boolean;

  /** Group-by, attribute join, and simple spatial join UI on local datasets. Enabled by default. */
  enableDatasetOps?: boolean;

  /**
   * Whether to show the charts map-control panel (big number, bar, line,
   * heatmap, pivot table, tooltip charts, and chart cross-filters).
   * Enabled by default. Disable with {@link initApplicationConfig}.
   */
  enableChartsPanel?: boolean;

  /**
   * Whether to show the Map info section in Interactions and the on-map
   * name and description card. Enabled by default.
   */
  enableMapInfo?: boolean;

  /** Whether to show the Additional attribution editor in Interactions. Enabled by default. */
  enableAdditionalAttributions?: boolean;

  /** Whether to show the Bookmarks panel in Interactions. Enabled by default. */
  enableCameraBookmarks?: boolean;

  /** Whether to show the Camera animation panel in Interactions. Enabled by default. */
  enableCameraTour?: boolean;

  /** Whether to show the experimental Animation editor map-control button and panel. Enabled by default. */
  enableAnimationEditor?: boolean;

  /**
   * Snap floating legends, bookmarks/camera animation, and the animation editor
   * to nearby widgets, the side panel, and right-side buttons while dragging.
   * Resized top/bottom edges also align with nearby floating widget edges.
   * Enabled by default. Uses an 8px tolerance and an 8px adjacent gap within
   * the same map, respecting map margins and resize limits. Does not dock
   * widgets or alter saved position formats.
   */
  enableFloatingWidgetSnapping?: boolean;

  /**
   * Master switch for power-user JSON editors. When false, every section editor is hidden.
   * Defaults to true; each section also has its own flag.
   *
   * @example
   * ```
   * initApplicationConfig({
   *   enableViewportJsonEditor: true,
   *   enableLayerJsonEditor: false
   * });
   * ```
   */
  enableJsonEditors?: boolean;

  /** Layer panel `{ }` JSON editor. Enabled by default. */
  enableLayerJsonEditor?: boolean;

  /** Filter panel `{ }` JSON editor. Enabled by default. */
  enableFilterJsonEditor?: boolean;

  /** Effect panel `{ }` JSON editor. Enabled by default. */
  enableEffectJsonEditor?: boolean;

  /**
   * Viewport JSON editor map-control button. Disabled by default because it adds an extra
   * map control.
   */
  enableViewportJsonEditor?: boolean;

  /** Animation / time-filter playback `{ }` JSON editor. Enabled by default. */
  enableAnimationJsonEditor?: boolean;

  /** Charts panel `{ }` JSON editor. Enabled by default. */
  enableChartJsonEditor?: boolean;

  /**
   * Show a format dropdown next to the remote dataset URL field (Auto / CSV / GeoJSON / JSON / Arrow / Parquet).
   * Useful for extensionless URLs such as Azure SAS blobs. Disabled by default.
   */
  enableRemoteFileFormatSelector?: boolean;

  /**
   * Let users change detected column types in Add Data before a file is added to the map.
   * Files whose types change are parsed again, so original values such as `007` are kept.
   * Applies to local text, spreadsheet, JSON and GIS files. Arrow, Parquet and remote files,
   * and tables with their own file processor such as DuckDB, keep their detected types.
   * Disabled by default.
   *
   * @example
   * ```
   * initApplicationConfig({enableColumnTypeSelection: true});
   * ```
   */
  enableColumnTypeSelection?: boolean;

  /**
   * Warn in the Add Data list when a dataset has at least this many rows.
   * `false` shows no warning. The warning waits until the row count is known.
   *
   * @example
   * ```
   * initApplicationConfig({largeDatasetWarningRows: 1_000_000});
   * initApplicationConfig({largeDatasetWarningRows: false});
   * ```
   */
  largeDatasetWarningRows?: false | number;

  /**
   * Warn in the Add Data list when a file is at least this many bytes.
   * `false` shows no file-size warning. Either this or {@link largeDatasetWarningRows}
   * can show the same tag.
   *
   * @example
   * ```
   * initApplicationConfig({largeDatasetWarningBytes: 50 * 1024 * 1024});
   * initApplicationConfig({largeDatasetWarningBytes: false});
   * ```
   */
  largeDatasetWarningBytes?: false | number;

  /**
   * File formats Kepler may load from drag-and-drop, the file picker, and remote URLs.
   * Values are format ids or extensions (`csv`, `geojson`, `kml`, `shp`, `xlsx`, `fgb`, …).
   * When omitted or `null`, every built-in format is accepted.
   *
   * @example
   * ```
   * initApplicationConfig({acceptedFileFormats: ['csv', 'geojson', 'parquet']});
   * ```
   */
  acceptedFileFormats?: KeplerAcceptedFileFormat[] | null;

  /**
   * Custom SVG icons to be made available in the icon layer.
   * These icons will be merged with the default icons fetched from CDN.
   * Each icon must have a unique `id` and a `mesh` describing its triangulated geometry.
   *
   * @example
   * ```
   * initApplicationConfig({
   *   customIcons: [
   *     {
   *       id: 'my-custom-marker',
   *       mesh: {
   *         cells: [[0, 1, 2], [2, 3, 0]],
   *         positions: [[0, 1, 0], [1, -1, 0], [-1, -1, 0], [0, 0, 0]]
   *       }
   *     }
   *   ]
   * });
   * ```
   */
  customIcons?: SvgIcon[];

  /**
   * URL to a remote JSON file containing custom SVG icons.
   * The JSON file should have the format: `{ "svgIcons": [{ id, mesh: { cells, positions } }, ...] }`
   * Icons from this URL will be merged with default CDN icons and inline `customIcons`.
   *
   * @example
   * ```
   * initApplicationConfig({
   *   customIconUrl: 'https://my-server.com/my-icons.json'
   * });
   * ```
   */
  customIconUrl?: string;

  /** Controls Redux action logging verbosity in dev mode. See {@link ReduxLogLevel}. */
  reduxLogLevel?: ReduxLogLevel;

  /**
   * If an Arrow/Parquet table has more record batches than this, they are
   * compacted into a single batch. The default is `1`, so any table with more
   * than one record batch is compacted. Deck.gl picking supports at most 255
   * pickable leaf layers, and GeoJSON adds fill/stroke/point sublayers per
   * batch, so a higher cap still overruns picking. Compacting copies the table.
   * Progressive Arrow loading skips compaction on intermediate batches and
   * compacts the completed file once. Set a very large number to never compact.
   *
   * @example
   * ```
   * initApplicationConfig({maxArrowBatches: 64});
   * ```
   */
  maxArrowBatches?: number;
};

const DEFAULT_APPLICATION_CONFIG: Required<KeplerApplicationConfig> = {
  defaultHtmlName: 'kepler.gl.html',
  defaultImageName: 'kepler.gl.png',
  defaultJsonName: 'kepler.gl.json',
  defaultDataName: 'kepler.gl',
  defaultExportJsonSettings: {
    hasData: true
  },
  enableCustomExportBranding: true,
  supportPaste: true,

  baseMapLibraryConfig: {
    maplibre: {
      getMapLib: () => import('maplibre-gl') as unknown as Promise<MapLibInstance>,
      mapLibCssClass: 'maplibregl',
      mapLibAttributionCssClass: 'maplibre-attribution-container',
      mapLibName: 'MapLibre',
      mapLibUrl: 'https://www.maplibre.org/'
    },
    mapbox: {
      getMapLib: () => import('mapbox-gl'),
      mapLibCssClass: 'mapboxgl',
      mapLibAttributionCssClass: 'mapbox-attribution-container',
      mapLibName: 'Mapbox',
      mapLibUrl: 'https://www.mapbox.com/'
    }
  },

  cdnUrl: KEPLER_UNFOLDED_BUCKET,
  sqlJsUrl: '',
  parquetWasmUrl: '',

  plugins: [],
  // The default table class is KeplerTable.
  // TODO include KeplerTable here when the circular dependency with @kepler.gl/table and @kepler.gl/utils are resolved.
  table: null,
  database: null,

  useArrowProgressiveLoading: false,
  useOnFilteredItemsChange: false,

  // Raster Tile layer config
  enableRasterTileLayer: true,
  rasterServerUseLatestTitiler: true,
  rasterServerShowServerInput: true,
  rasterServerUrls: [], // TODO: provide a default free server or leave blank
  rasterServerSupportsElevation: true,
  rasterElevationSource: null,
  rasterServerMaxRetries: 1,
  rasterServerRetryDelay: 10000,
  rasterServerServerErrorsToRetry: [503],
  rasterServerMaxPerServerRequests: 0,

  // WMS layer config
  enableWMSLayer: true,

  // ArcGIS map and image service layer config
  enableArcGISLayer: true,

  // Zarr layer config -- experimental, disable via initApplicationConfig
  enableZarrLayer: true,

  // Flow layer config
  enableFlowLayer: true,

  // Bitmap layer config
  enableBitmapLayer: true,

  // A5 layer config
  enableA5Layer: true,

  // GeoHash layer config
  enableGeohashLayer: true,

  // Flow Field layer config
  enableFlowFieldLayer: true,

  // Emitter layer config -- disable via initApplicationConfig
  enableEmitterLayer: true,

  // Contour layer config -- disable via initApplicationConfig
  enableContourLayer: true,

  // Voronoi Mosaic layer config -- disable via initApplicationConfig
  enableVoronoiLayer: true,

  // Donut layer config -- disable via initApplicationConfig
  enableDonutLayer: true,

  showInlineTilesetExamples: true,

  // Image export config
  // Default to true for webpack builds, false for other build tools (e.g., Vite)
  escapeXhtmlForWebpack: isWebpackBuild(),

  maxPitch: 60,

  enableMapRepeat: false,

  enableAnnotations: true,

  enableDrawOnMapSketches: true,

  enablePolygonFilteredLayerDomains: false,

  enableMapNavigationControl: true,

  enableFullscreenControl: true,

  enableMapContextMenu: true,

  enableLegendHighlight: true,

  enableMapScale: true,

  enableFitBoundsOnManualLayer: true,

  enableSwipeMode: true,

  enableGlobeView: true,

  enableViewTransitions: true,

  enableLayerGroups: true,

  enableUndoRedo: true,

  enableValueEditing: true,
  enableLayerTooltipFields: true,

  themes: [],

  enableColumnStats: true,

  enableDatasetOps: true,

  enableChartsPanel: true,

  enableMapInfo: true,

  enableAdditionalAttributions: true,

  enableCameraBookmarks: true,

  enableCameraTour: true,

  enableAnimationEditor: true,

  enableFloatingWidgetSnapping: true,

  enableJsonEditors: true,
  enableLayerJsonEditor: true,
  enableFilterJsonEditor: true,
  enableEffectJsonEditor: true,
  enableViewportJsonEditor: false,
  enableAnimationJsonEditor: true,
  enableChartJsonEditor: true,

  enableRemoteFileFormatSelector: false,

  enableColumnTypeSelection: false,

  largeDatasetWarningRows: 500_000,

  largeDatasetWarningBytes: 1024 * 1024 * 1024,

  acceptedFileFormats: null,

  customIcons: [],

  customIconUrl: '',

  reduxLogLevel: 1,

  maxArrowBatches: 1
};

const applicationConfig: Required<KeplerApplicationConfig> = DEFAULT_APPLICATION_CONFIG;

export const getApplicationConfig = (): Required<KeplerApplicationConfig> => applicationConfig;

export function initApplicationConfig(appConfig: KeplerApplicationConfig = {}) {
  Object.assign(applicationConfig, appConfig);
}
