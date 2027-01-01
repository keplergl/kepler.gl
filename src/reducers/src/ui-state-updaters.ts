// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import isEqual from 'es-toolkit/compat/isEqual';
import {
  ADD_DATA_ID,
  DATA_TABLE_ID,
  DEFAULT_NOTIFICATION_TOPICS,
  DELETE_DATA_ID,
  EXPORT_DATA_TYPE,
  EXPORT_HTML_MAP_MODES,
  EXPORT_IMG_RATIOS,
  EXPORT_MAP_FORMATS,
  RESOLUTIONS,
  MAP_CONTROLS,
  THEME
} from '@kepler.gl/constants';
import {LOCALE_CODES} from '@kepler.gl/localization';
import {
  createNotification,
  errorNotification,
  calculateExportImageSize,
  getExportImageCamera,
  getApplicationConfig,
  getConfiguredThemes,
  getDefaultUiTheme,
  isValidCustomPngSize
} from '@kepler.gl/utils';
import {payload_, apply_, compose_} from './composer-helpers';

import {
  ActionTypes,
  KeplerGlInitPayload,
  LoadFilesErrUpdaterAction,
  ReceiveMapConfigPayload,
  UIStateActions
} from '@kepler.gl/actions';
import {
  ExportData,
  ExportHtml,
  ExportJson,
  ExportMap,
  ExportImage,
  ExportVideo,
  MapControlItem,
  MapControlMapLegend,
  MapControls,
  UiState
} from '@kepler.gl/types';

export const DEFAULT_ACTIVE_SIDE_PANEL = 'layer';
export const DEFAULT_MODAL = ADD_DATA_ID;

/**
 * Updaters for `uiState` reducer. Can be used in your root reducer to directly modify kepler.gl's state.
 * Read more about [Using updaters](../advanced-usages/using-updaters.md)
 *
 * @public
 * @example
 *
 * import keplerGlReducer, {uiStateUpdaters} from '@kepler.gl/reducers';
 * // Root Reducer
 * const reducers = combineReducers({
 *  keplerGl: keplerGlReducer,
 *  app: appReducer
 * });
 *
 * const composedReducer = (state, action) => {
 *  switch (action.type) {
 *    // click button to close side panel
 *    case 'CLICK_BUTTON':
 *      return {
 *        ...state,
 *        keplerGl: {
 *          ...state.keplerGl,
 *          foo: {
 *             ...state.keplerGl.foo,
 *             uiState: uiStateUpdaters.toggleSidePanelUpdater(
 *               state.keplerGl.foo.uiState, {payload: null}
 *             )
 *          }
 *        }
 *      };
 *  }
 *  return reducers(state, action);
 * };
 *
 * export default composedReducer;
 */
/* eslint-disable @typescript-eslint/no-unused-vars */
// @ts-ignore
const uiStateUpdaters = null;
/* eslint-enable @typescript-eslint/no-unused-vars */

const DEFAULT_MAP_CONTROLS_FEATURES: MapControlItem = {
  show: true,
  active: false,
  disableClose: false,
  // defines which map index users are interacting with (through map controls)
  activeMapIndex: 0
};

const DEFAULT_MAP_LEGEND_CONTROL = {
  ...DEFAULT_MAP_CONTROLS_FEATURES,
  disableEdit: false
};
/**
 * A list of map control visibility and whether is it active.
 * @memberof uiStateUpdaters
 * @constant
 * @property {Object} visibleLayers Default: `{show: true, active: false}`
 * @property {Object} mapLegend Default: `{show: true, active: false}`
 * @property {Object} toggle3d Default: `{show: true}`
 * @property {Object} splitMap Default: `{show: true}`
 * @property {Object} mapDraw Default: `{show: true, active: false}`
 * @property {Object} mapLocale Default: `{show: true, active: false}`
 * @property {Object} mapTheme Default: `{show: true, active: false}`
 * @property {Object} viewportJson Default: `{show: true, active: false}`
 * @property {Object} mapInfo Default: `{show: true, active: true}`. `show` hides the on-map name and description.
 * @public
 */
export const DEFAULT_MAP_CONTROLS: MapControls = {
  ...(Object.keys(MAP_CONTROLS) as Array<keyof typeof MAP_CONTROLS>).reduce(
    (final, current) => ({
      ...final,
      [current]:
        current === MAP_CONTROLS.mapLegend
          ? DEFAULT_MAP_LEGEND_CONTROL
          : DEFAULT_MAP_CONTROLS_FEATURES
    }),
    {} as MapControls
  ),
  // Camera controls are UI preferences; saved camera snapshots remain independent.
  cameraTour: {...DEFAULT_MAP_CONTROLS_FEATURES},
  cameraTourPath: {...DEFAULT_MAP_CONTROLS_FEATURES, show: false},
  cameraBookmarks: {
    ...DEFAULT_MAP_CONTROLS_FEATURES,
    show: false,
    active: true,
    settings: {position: {x: 60, y: 20, anchorX: 'right', anchorY: 'top'}, contentHeight: -1}
  },
  // Open by default so a saved title shows on load. An empty map still hides the card.
  mapInfo: {
    ...DEFAULT_MAP_CONTROLS_FEATURES,
    active: true
  }
};

/**
 * Default image export config
 * @memberof uiStateUpdaters
 * @constant
 * @property {string} ratio Default: `'SCREEN'`
 * @property {string} resolution Default: `'ONE_X'`
 * @property {boolean} legend Default: `false`
 * @property {boolean} charts Default: `false`
 * @property {boolean} transparentBackground Default: `false`
 * @property {number} mapH Default: 0
 * @property {number} mapW Default: 0
 * @property {Object} imageSize Default: {zoomOffset: 0, scale: 1, imageW: 0, imageH: 0}
 * @property {string} imageDataUri Default: `''`
 * @property {boolean} exporting Default: `false`
 * @property {boolean} error Default: `false`
 * @property {boolean} escapeXhtmlForWebpack Default: from application config (auto-detected: `true` for webpack)
 * @property {string} fileName Default: `''`
 * @public
 */
export const DEFAULT_EXPORT_IMAGE: ExportImage = {
  // user options
  ratio: EXPORT_IMG_RATIOS.SCREEN,
  resolution: RESOLUTIONS.ONE_X,
  legend: false,
  charts: false,
  transparentBackground: false,
  mapH: 0,
  mapW: 0,
  imageSize: {
    zoomOffset: 0,
    scale: 1,
    imageW: 0,
    imageH: 0
  },
  // when this is set to true, the mock map viewport will move to the center of data
  center: false,
  // exporting state
  imageDataUri: '',
  // exporting: used to attach plot-container to dom
  exporting: false,
  // processing: used as loading indicator when export image is being produced
  processing: false,
  error: false,
  // whether to apply fix for uglify error in dom-to-image (from application config, auto-detects build tool)
  escapeXhtmlForWebpack: getApplicationConfig().escapeXhtmlForWebpack,
  fileName: '',
  customMapState: {}
};

export const DEFAULT_LOAD_FILES = {
  fileLoading: false
};

/**
 * Default initial `exportData` settings
 * @memberof uiStateUpdaters
 * @constant
 * @property {string} selectedDataset Default: `''`
 * @property {string} dataType Default: `'csv'`
 * @property {boolean} filtered Default: `true`
 * @public
 */
export const DEFAULT_EXPORT_DATA: ExportData = {
  selectedDataset: '',
  dataType: EXPORT_DATA_TYPE.CSV,
  filtered: true
};

/**
 * @constant
 */
export const DEFAULT_NOTIFICATIONS = [];

/**
 * @constant
 * @property {string|null} exportMapboxAccessToken Default: null, this is used when we provide a default mapbox token for users to take advantage of
 * @property {string} userMapboxToken Default: '', mapbox token provided by user through input field
 * @property {string} mode Default: 'READ', read only or editable
 * @public
 */
export const DEFAULT_EXPORT_HTML: ExportHtml = {
  exportMapboxAccessToken: null,
  userMapboxToken: '',
  mode: EXPORT_HTML_MAP_MODES.READ
};

/**
 * @constant
 * @property {boolean} hasData Default: 'true'
 * @public
 */
export const DEFAULT_EXPORT_JSON: ExportJson = {
  hasData: true
};

/**
 * Export Map Config
 * @constant
 * @property {Object} HTML Default: 'DEFAULT_EXPORT_HTML'
 * @property {Object} JSON Default: 'DEFAULT_EXPORT_JSON'
 * @property {string} format Default: 'HTML'
 * @property {string} fileName Default: `''`
 * @property {boolean} includeLayerApiKeys Default: `false`
 * @public
 */
export const DEFAULT_EXPORT_MAP: ExportMap = {
  [EXPORT_MAP_FORMATS.HTML]: DEFAULT_EXPORT_HTML,
  [EXPORT_MAP_FORMATS.JSON]: DEFAULT_EXPORT_JSON,
  format: EXPORT_MAP_FORMATS.HTML,
  fileName: '',
  // Private layer tokens stay out of the file unless the user opts in.
  includeLayerApiKeys: false
};

/**
 * Default initial `exportVideo` settings
 * @memberof uiStateUpdaters
 * @constant
 * @property {string} mediaType Default: `'webm-native'` (legacy WebM when unsupported)
 * @property {string} cameraPreset Default: `'None'`
 * @property {string} fileName Default: `'kepler.gl'`
 * @property {string} resolution Default: `'1280x720'`
 * @property {number} durationMs Default: `1000`
 * @public
 */
export const DEFAULT_EXPORT_VIDEO: ExportVideo = {
  mediaType: 'webm-native', // the export modal probes codec support before choosing the encoder
  cameraPreset: 'None',
  fileName: 'kepler.gl',
  resolution: '1280x720',
  durationMs: 1000,
  swipeStartPct: 0,
  swipeEndPct: 100,
  swipeEasing: 'ease-in-out'
};

/**
 * Default initial `uiState`
 * @memberof uiStateUpdaters
 * @constant
 * @property {boolean} readOnly Default: `false`
 * @property {string|null} activeSidePanel Default: `'layer'`
 * @property {string|null} currentModal Default: `'addData'`
 * @property {string|null} datasetKeyToRemove Default: `null`
 * @property {string|null} datasetToReplaceId Default: `null`
 * @property {string|null} visibleDropdown Default: `null`
 * @property {Object} exportImage Default: [`DEFAULT_EXPORT_IMAGE`](#default_export_image)
 * @property {Object} exportData Default: [`DEFAULT_EXPORT_DATA`](#default_export_data)
 * @property {Object} exportMap Default: [`DEFAULT_EXPORT_MAP`](#default_export_map)
 * @property {Object} mapControls Default: [`DEFAULT_MAP_CONTROLS`](#default_map_controls)
 * @property {Array} notifications Default: `[]`
 * @property {Object} loadFiles
 * @property {string} locale Default: `'en'`
 * @property {string} theme Default: `'dark'`
 * @property {boolean} isSidePanelCloseButtonVisible Default: `true`
 * @public
 */
export const INITIAL_UI_STATE: UiState = {
  readOnly: false,
  activeSidePanel: DEFAULT_ACTIVE_SIDE_PANEL,
  currentModal: DEFAULT_MODAL,
  datasetKeyToRemove: null,
  datasetToReplaceId: null,
  visibleDropdown: null,
  // export image modal ui
  exportImage: DEFAULT_EXPORT_IMAGE,
  // export data modal ui
  exportData: DEFAULT_EXPORT_DATA,
  // html export
  exportMap: DEFAULT_EXPORT_MAP,
  // export video modal ui
  exportVideo: DEFAULT_EXPORT_VIDEO,
  // map control panels
  mapControls: DEFAULT_MAP_CONTROLS,
  // ui notifications
  notifications: DEFAULT_NOTIFICATIONS,
  // load files
  loadFiles: DEFAULT_LOAD_FILES,
  // Locale of the UI
  locale: LOCALE_CODES.en,
  // Theme of the UI (`light` | `dark` | `space`). First of `themes` is the default when set.
  theme: THEME.dark,
  layerPanelListView: 'list',
  filterPanelListView: 'list',
  isSidePanelCloseButtonVisible: true
};

/* Updaters */
/**
 * Control the shared camera-tour player independently of the side panel
 * @memberof uiStateUpdaters
 * @public
 */
export const controlCameraTourUpdater = (
  state: UiState,
  action: ReturnType<typeof UIStateActions.controlCameraTour>
): UiState => ({
  ...state,
  cameraTourPlaybackRequest: {
    ...action.payload,
    sequence: (state.cameraTourPlaybackRequest?.sequence ?? 0) + 1
  }
});

/**
 * @memberof uiStateUpdaters
 */
export const initUiStateUpdater = (
  state: UiState,
  action: {
    type?: (typeof ActionTypes)['INIT'];
    payload: KeplerGlInitPayload;
  }
): UiState => {
  const initialUiState = (action.payload || {}).initialUiState || {};
  const themes = getConfiguredThemes();
  const requested = initialUiState.theme ?? state.theme;
  const theme =
    themes.length === 0 ? requested : themes.includes(requested) ? requested : getDefaultUiTheme();

  return {
    ...state,
    ...initialUiState,
    theme
  };
};

/**
 * Toggle active side panel
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload id of side panel to be shown, one of `layer`, `filter`, `interaction`, `map`. close side panel if `null`
 * @returns nextState
 * @public
 */
export const toggleSidePanelUpdater = (
  state: UiState,
  {payload: id}: UIStateActions.ToggleSidePanelUpdaterAction
): UiState => {
  return id === state.activeSidePanel
    ? state
    : {
        ...state,
        activeSidePanel: id
      };
};

/**
 * Show and hide modal dialog
 * @memberof uiStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string|null} action.payload id of modal to be shown, null to hide modals. One of:
 *  - [`DATA_TABLE_ID`](../../../src/constants/src/default-settings.ts)
 *  - [`DELETE_DATA_ID`](../../../src/constants/src/default-settings.ts)
 *  - [`ADD_DATA_ID`](../../../src/constants/src/default-settings.ts)
 *  - [`EXPORT_IMAGE_ID`](../../../src/constants/src/default-settings.ts)
 *  - [`EXPORT_DATA_ID`](../../../src/constants/src/default-settings.ts)
 *  - [`ADD_MAP_STYLE_ID`](../../../src/constants/src/default-settings.ts)
 * @returns nextState
 * @public
 */
export const toggleModalUpdater = (
  state: UiState,
  {payload: id}: UIStateActions.ToggleModalUpdaterAction
): UiState => ({
  ...state,
  currentModal: id,
  // Add Data and every other modal open leave replace mode.
  // Replace mode is entered only through openReplaceDatasetModal.
  datasetToReplaceId: null
});

/**
 * Hide and show side panel header dropdown, activated by clicking the share link on top of the side panel
 * @memberof uiStateUpdaters
 * @param state
 * @param {Object} action
 * @param {string} action.payload id of the dropdown
 * @public
 */
export const showExportDropdownUpdater = (
  state: UiState,
  {payload: id}: UIStateActions.ShowExportDropdownUpdaterAction
): UiState => ({
  ...state,
  visibleDropdown: id
});

/**
 * Hide side panel header dropdown, activated by clicking the share link on top of the side panel
 * @memberof uiStateUpdaters
 * @public
 */
export const hideExportDropdownUpdater = (state: UiState): UiState => ({
  ...state,
  visibleDropdown: null
});

/**
 * Toggle side panel close button on top left of the side panel
 * @memberof uiStateUpdaters
 * @public
 */
export const toggleSidePanelCloseButtonUpdater = (
  state: UiState,
  {payload: {show}}: UIStateActions.ToggleSidePanelCloseButtonUpdaterAction
): UiState => ({
  ...state,
  isSidePanelCloseButtonVisible: show
});

// Map control dropdowns/menus that overlap each other visually and therefore
// should be mutually exclusive: opening one closes all the others.
// (split/view-mode menu, top/3d/globe menu, language menu)
export const MUTUALLY_EXCLUSIVE_MAP_CONTROLS: string[] = [
  MAP_CONTROLS.splitMap,
  MAP_CONTROLS.toggle3d,
  MAP_CONTROLS.mapLocale
];

// Tools that take clicks and drags on the map. Only one is on at a time.
const MAP_TOOLS: string[] = [MAP_CONTROLS.mapDraw, MAP_CONTROLS.annotation];

// Panels that open in the column on the right of the map. Only one is open at a time.
const RIGHT_PANELS: string[] = [MAP_CONTROLS.annotation, MAP_CONTROLS.chart, MAP_CONTROLS.effect];

/** The controls that turn off when `panelId` turns on. */
function getControlsToDeactivate(panelId: string): string[] {
  if (MUTUALLY_EXCLUSIVE_MAP_CONTROLS.includes(panelId)) {
    // Opening a menu leaves the current tool on, so changing the view does not end a drawing.
    return MUTUALLY_EXCLUSIVE_MAP_CONTROLS;
  }
  if (panelId === MAP_CONTROLS.mapDraw) {
    // The draw toolbar opens where the menus do.
    return [...MAP_TOOLS, ...MUTUALLY_EXCLUSIVE_MAP_CONTROLS];
  }
  return [MAP_TOOLS, RIGHT_PANELS].filter(group => group.includes(panelId)).flat();
}

/** Turn off the controls that can't stay on together with `panelId`. */
function deactivateConflictingControls(mapControls: MapControls, panelId: string): MapControls {
  return getControlsToDeactivate(panelId).reduce((controls, controlId) => {
    const control = controls[controlId];
    return controlId !== panelId && control?.active
      ? {...controls, [controlId]: {...control, active: false}}
      : controls;
  }, mapControls);
}

/**
 * Toggle active map control panel
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action action
 * @param action.payload map control panel id, one of the keys of: [`DEFAULT_MAP_CONTROLS`](#default_map_controls)
 * @returns nextState
 * @public
 */
export const toggleMapControlUpdater = (
  state: UiState,
  {payload: {panelId, index = 0}}: UIStateActions.ToggleMapControlUpdaterAction
): UiState => {
  const isOpening = !state.mapControls[panelId]?.active;
  // Menus and panels never overlap on screen, and two tools never take the same map clicks.
  const mapControls = isOpening
    ? deactivateConflictingControls(state.mapControls, panelId)
    : state.mapControls;

  return {
    ...state,
    mapControls: {
      ...mapControls,
      [panelId]: {
        ...(mapControls[panelId] as MapControlItem),
        active: isOpening,
        activeMapIndex: index
      }
    }
  };
};

/**
 * Toggle map control visibility
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action action
 * @param action.payload map control panel id, one of the keys of: [`DEFAULT_MAP_CONTROLS`](#default_map_controls)
 * @returns nextState
 * @public
 */
export const setMapControlVisibilityUpdater = (
  state: UiState,
  {payload: {panelId, show}}: UIStateActions.setMapControlVisibilityUpdaterAction
): UiState => {
  const mapControl =
    state.mapControls?.[panelId] ??
    (panelId === 'cameraBookmarks' || panelId === 'cameraTour' || panelId === 'cameraTourPath'
      ? DEFAULT_MAP_CONTROLS[panelId]
      : undefined);
  if (!mapControl) {
    return state;
  }

  return {
    ...state,
    mapControls: {
      ...state.mapControls,
      [panelId]: {
        ...mapControl,
        show: Boolean(show)
      }
    }
  };
};

/**
 * Toggle map control settings
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action action
 * @param action.payload map control panel id, one of the keys of: [`DEFAULT_MAP_CONTROLS`](#default_map_controls)
 * @returns nextState
 * @public
 */
export const setMapControlSettingsUpdater = (
  state: UiState,
  {payload: {panelId, settings}}: UIStateActions.setMapControlSettingsUpdaterAction
): UiState => {
  const mapControl = (state.mapControls?.[panelId] ??
    (panelId === 'cameraBookmarks' || panelId === 'cameraTour'
      ? DEFAULT_MAP_CONTROLS[panelId]
      : undefined)) as MapControlMapLegend | undefined;
  if (!mapControl) {
    return state;
  }

  return {
    ...state,
    mapControls: {
      ...state.mapControls,
      [panelId]: {
        ...mapControl,
        settings: {...mapControl.settings, ...settings}
      } as MapControlMapLegend
    }
  };
};

/**
 * Toggle active map control panel
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload dataset id
 * @returns nextState
 * @public
 */
export const openDeleteModalUpdater = (
  state: UiState,
  {payload: datasetKeyToRemove}: UIStateActions.OpenDeleteModalUpdaterAction
): UiState => ({
  ...state,
  currentModal: DELETE_DATA_ID,
  datasetKeyToRemove
});

/**
 * Open the add-data modal so the next confirmed upload replaces one dataset.
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload dataset id
 * @returns nextState
 * @public
 */
export const openReplaceDatasetModalUpdater = (
  state: UiState,
  {payload: datasetToReplaceId}: UIStateActions.OpenReplaceDatasetModalUpdaterAction
): UiState => ({
  ...state,
  currentModal: ADD_DATA_ID,
  datasetToReplaceId
});

/**
 * Set `exportImage` options such as `legend` and `charts` to `true` or `false`
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @returns nextState
 * @public
 */
export const setExportImageSettingUpdater = (
  state: UiState,
  {payload: newSetting}: UIStateActions.SetExportImageSettingUpdaterAction
): UiState => {
  const updated = {...state.exportImage, ...newSetting};
  const {customDimensions} = updated;
  if (
    updated.ratio === EXPORT_IMG_RATIOS.CUSTOM &&
    customDimensions &&
    !isValidCustomPngSize(customDimensions.width, customDimensions.height)
  ) {
    return state;
  }
  const imageSize = calculateExportImageSize(updated) || state.exportImage.imageSize;
  const customSizeChanged =
    ((updated.ratio === EXPORT_IMG_RATIOS.CUSTOM && customDimensions) ||
      (state.exportImage.ratio === EXPORT_IMG_RATIOS.CUSTOM &&
        state.exportImage.customDimensions)) &&
    (updated.ratio !== state.exportImage.ratio ||
      imageSize.imageW !== state.exportImage.imageSize.imageW ||
      imageSize.imageH !== state.exportImage.imageSize.imageH ||
      imageSize.scale !== state.exportImage.imageSize.scale);

  const cameraChanged = !isEqual(
    getExportImageCamera(state.exportImage.customMapState),
    getExportImageCamera(updated.customMapState)
  );

  return {
    ...state,
    exportImage: {
      ...updated,
      ...(customSizeChanged || cameraChanged
        ? {processing: true, imageDataUri: '', error: false}
        : {}),
      imageSize
    }
  };
};

/**
 * Set `exportImage.setExportImageDataUri` to a image dataUri
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload export image data uri
 * @returns nextState
 * @public
 */
export const setExportImageDataUriUpdater = (
  state: UiState,
  {payload: dataUri}: UIStateActions.SetExportImageDataUriUpdaterAction
): UiState => {
  if (dataUri === state.exportImage.imageDataUri) {
    return state;
  }
  return {
    ...state,
    exportImage: {
      ...state.exportImage,
      processing: false,
      imageDataUri: dataUri
    }
  };
};

/**
 * Store the error of a failed image export
 * @memberof uiStateUpdaters
 * @public
 */
export const setExportImageErrorUpdater = (
  state: UiState,
  {payload: error}: UIStateActions.SetExportImageErrorUpdaterAction
): UiState => ({
  ...state,
  exportImage: {
    ...state.exportImage,
    processing: false,
    error
  }
});

/**
 * Delete cached export image
 * @memberof uiStateUpdaters
 * @public
 */
export const cleanupExportImageUpdater = (state: UiState): UiState => {
  const {customDimensions, ...exportImage} = state.exportImage;
  return {
    ...state,
    exportImage: {
      ...exportImage,
      customMapState: {},
      exporting: false,
      imageDataUri: '',
      error: false,
      processing: false,
      center: false
    }
  };
};

/**
 * Set `exportVideo` settings: mediaType, cameraPreset, fileName, resolution, durationMs
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload new video export settings
 * @returns nextState
 * @public
 */
export const setExportVideoSettingUpdater = (
  state: UiState,
  {payload: newSetting}: UIStateActions.SetExportVideoSettingUpdaterAction
): UiState => ({
  ...state,
  exportVideo: {
    ...state.exportVideo,
    ...newSetting
  }
});

/**
 * Start image exporting flow
 * @memberof uiStateUpdaters
 * @param state
 * @param options
 * @returns {UiState}
 * @public
 */
export const startExportingImageUpdater = (
  state: UiState,
  {payload: options = {}}: {payload: Partial<ExportImage>}
): UiState => {
  const imageSettings = {
    ...options,
    exporting: true
  };

  return compose_([
    cleanupExportImageUpdater,
    apply_(setExportImageSettingUpdater, payload_(imageSettings))
  ])(state);
};

/**
 * Set selected dataset for export
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload dataset id
 * @returns nextState
 * @public
 */
export const setExportSelectedDatasetUpdater = (
  state: UiState,
  {payload: dataset}: UIStateActions.SetExportSelectedDatasetUpdaterAction
): UiState => ({
  ...state,
  exportData: {
    ...state.exportData,
    selectedDataset: dataset
  }
});

/**
 * Set data format for exporting data
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload one of `'text/csv'`
 * @returns nextState
 * @public
 */
export const setExportDataTypeUpdater = (
  state: UiState,
  {payload: dataType}: UIStateActions.SetExportDataTypeUpdaterAction
): UiState => ({
  ...state,
  exportData: {
    ...state.exportData,
    dataType
  }
});

/**
 * Whether to export filtered data, `true` or `false`
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload
 * @returns nextState
 * @public
 */
export const setExportFilteredUpdater = (
  state: UiState,
  {payload: filtered}: UIStateActions.SetExportFilteredUpdaterAction
): UiState => ({
  ...state,
  exportData: {
    ...state.exportData,
    filtered
  }
});

/**
 * Whether to including data in map config, toggle between `true` or `false`
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @returns nextState
 * @public
 */
export const setExportDataUpdater = (state: UiState): UiState => ({
  ...state,
  exportMap: {
    ...state.exportMap,
    [EXPORT_MAP_FORMATS.JSON]: {
      ...state.exportMap[EXPORT_MAP_FORMATS.JSON],
      hasData: !state.exportMap[EXPORT_MAP_FORMATS.JSON].hasData
    }
  }
});

/**
 * whether to export a mapbox access to HTML single page
 * @param state - `uiState`
 * @param action
 * @param action.payload
 * @returns nextState
 * @public
 */
export const setUserMapboxAccessTokenUpdater = (
  state: UiState,
  {payload: userMapboxToken}: UIStateActions.SetUserMapboxAccessTokenUpdaterAction
): UiState => ({
  ...state,
  exportMap: {
    ...state.exportMap,
    [EXPORT_MAP_FORMATS.HTML]: {
      ...state.exportMap[EXPORT_MAP_FORMATS.HTML],
      userMapboxToken
    }
  }
});

/**
 * Sets the export map format
 * @memberof uiStateUpdaters
 * @param state - `uiState`
 * @param action
 * @param action.payload format to use to export the map into
 * @returns nextState
 * @public
 */
export const setExportMapFormatUpdater = (
  state: UiState,
  {payload: format}: UIStateActions.SetExportMapFormatUpdaterAction
): UiState => ({
  ...state,
  exportMap: {
    ...state.exportMap,
    // @ts-expect-error
    format
  }
});

/**
 * Set the filename used when exporting an HTML or JSON map
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload file name without extension
 * @returns nextState
 * @public
 */
export const setExportMapFileNameUpdater = (
  state: UiState,
  {payload: fileName}: UIStateActions.SetExportMapFileNameUpdaterAction
): UiState => ({
  ...state,
  exportMap: {
    ...state.exportMap,
    fileName
  }
});

/**
 * Set the export html map mode
 * @memberof uiStateUpdaters
 * @param state - `uiState`
 * @param action
 * @param action.payload to be set (available modes: EXPORT_HTML_MAP_MODES)
 * @returns nextState
 * @public
 */
export const setExportMapHTMLModeUpdater = (
  state: UiState,
  {payload: mode}: UIStateActions.SetExportHTMLMapModeUpdaterAction
): UiState => ({
  ...state,
  exportMap: {
    ...state.exportMap,
    [EXPORT_MAP_FORMATS.HTML]: {
      ...state.exportMap[EXPORT_MAP_FORMATS.HTML],
      mode
    }
  }
});

/**
 * Set application branding overrides for exported maps.
 * @memberof uiStateUpdaters
 * @param state - `uiState`
 * @param action
 * @param action.payload application name, website, icon, and/or name color overrides
 * @returns nextState
 * @public
 */
export const setExportMapBrandingUpdater = (
  state: UiState,
  {payload}: UIStateActions.SetExportMapBrandingUpdaterAction
): UiState => ({
  ...state,
  exportMap: {
    ...state.exportMap,
    ...payload
  }
});

/**
 * Whether to keep layer access tokens in exported HTML and JSON maps.
 * @memberof uiStateUpdaters
 * @param state - `uiState`
 * @param action
 * @param action.payload - include layer API keys
 * @returns nextState
 * @public
 */
export const setExportIncludeLayerApiKeysUpdater = (
  state: UiState,
  {payload: includeLayerApiKeys}: UIStateActions.SetExportIncludeLayerApiKeysUpdaterAction
): UiState => ({
  ...state,
  exportMap: {
    ...state.exportMap,
    includeLayerApiKeys
  }
});

/**
 * Adds a new notification.
 * Updates a notification in case of matching ids.
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload Params of a notification
 * @returns nextState
 * @public
 */
export const addNotificationUpdater = (
  state: UiState,
  {payload}: UIStateActions.AddNotificationUpdaterAction
): UiState => {
  const oldNotifications = state.notifications || [];
  // @ts-expect-error
  const payloadId = payload?.id;
  const notificationToUpdate = payloadId ? oldNotifications.find(n => n.id === payloadId) : null;

  let notifications;
  if (notificationToUpdate) {
    notifications = oldNotifications.map(n =>
      n.id === payloadId ? createNotification({...payload, count: n.count + 1}) : n
    );
  } else {
    notifications = [...oldNotifications, createNotification(payload)];
  }

  return {...state, notifications};
};

/**
 * Remove a notification
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload id of the notification to be removed
 * @returns nextState
 * @public
 */
export const removeNotificationUpdater = (
  state: UiState,
  {payload: id}: UIStateActions.RemoveNotificationUpdaterAction
): UiState => ({
  ...state,
  notifications: state.notifications.filter(n => n.id !== id)
});

/**
 * Fired when file loading begin
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @returns nextState
 * @public
 */
export const loadFilesUpdater = (state: UiState): UiState => ({
  ...state,
  loadFiles: {
    ...state.loadFiles,
    fileLoading: true
  }
});

/**
 * Handles loading file success and set fileLoading property to false
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @returns nextState
 */
export const loadFilesSuccessUpdater = (state: UiState): UiState => ({
  ...state,
  loadFiles: {
    ...state.loadFiles,
    fileLoading: false
  }
});

/**
 * Handles load file error and set fileLoading property to false
 * @memberof uiStateUpdaters
 * @param state
 * @param action
 * @param action.error
 * @returns nextState
 * @public
 */
export const loadFilesErrUpdater = (state: UiState, {error}: LoadFilesErrUpdaterAction): UiState =>
  addNotificationUpdater(
    {
      ...state,
      loadFiles: {
        ...state.loadFiles,
        fileLoading: false
      }
    },
    {
      payload: errorNotification({
        message: (error || {}).message || 'Failed to upload files',
        topic: DEFAULT_NOTIFICATION_TOPICS.global
      })
    }
  );

/**
 * Handles toggle map split and reset all map control index to 0
 * @memberof uiStateUpdaters
 * @param state
 * @returns nextState
 * @public
 */
export const toggleSplitMapUpdater = (state: UiState): UiState => ({
  ...state,
  mapControls: Object.entries(state.mapControls).reduce(
    (acc, entry) => ({
      ...acc,
      [entry[0]]: {
        ...(entry[1] as MapControlItem),
        activeMapIndex: 0
      }
    }),
    {} as MapControls
  )
});

/**
 * Toggle modal data
 * @memberof uiStateUpdaters
 * @param state
 * @returns nextState
 * @public
 */
export const showDatasetTableUpdater = (state: UiState): UiState =>
  toggleModalUpdater(state, {payload: DATA_TABLE_ID});

/**
 * Set the locale of the UI
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload
 * @param action.payload.locale locale
 * @returns nextState
 * @public
 */
export const setLocaleUpdater = (
  state: UiState,
  {payload: {locale}}: UIStateActions.SetLocaleUpdaterAction
): UiState => ({
  ...state,
  locale
});

/**
 * Set the theme of the UI
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload
 * @param action.payload.theme theme
 * @returns nextState
 * @public
 */
export const setThemeUpdater = (
  state: UiState,
  {payload: {theme}}: UIStateActions.SetThemeUpdaterAction
): UiState => ({
  ...state,
  theme
});

/**
 * Toggle layer panel list view
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload layer panel listView value. Can be 'list' or 'sortByDataset'
 * @returns nextState
 * @public
 */
export const togglePanelListViewUpdater = (
  state: UiState,
  {payload: {panelId, listView}}: UIStateActions.TogglePanelListViewAction
): UiState => {
  const stateProp =
    panelId === 'layer'
      ? 'layerPanelListView'
      : panelId === 'filter'
      ? 'filterPanelListView'
      : null;
  if (!stateProp || state[stateProp] === listView) {
    return state;
  }
  return {
    ...state,
    [stateProp]: listView
  };
};

/**
 * Merge received ui state config when loading a saved map
 * @memberof uiStateUpdaters
 * @param state `uiState`
 * @param action
 * @param action.payload saved map config `{mapStyle, visState, mapState, uiState}`
 * @returns nextState
 * @public
 */
export const receiveMapConfigUpdater = (
  state: UiState,
  {
    payload: {config}
  }: {
    type?: (typeof ActionTypes)['RECEIVE_MAP_CONFIG'];
    payload: ReceiveMapConfigPayload;
  }
): UiState => {
  const {uiState} = config || {};
  if (!uiState) {
    return state;
  }

  let newState = state;

  if (uiState.mapControls?.mapLegend?.active) {
    const currentLegend = newState.mapControls.mapLegend;
    newState = {
      ...newState,
      mapControls: {
        ...newState.mapControls,
        mapLegend: {
          show: true,
          ...currentLegend,
          active: true,
          activeMapIndex: 0
        }
      }
    };
  }

  if (uiState.mapControls?.chart?.active) {
    const currentChart = newState.mapControls.chart;
    newState = {
      ...newState,
      mapControls: {
        ...deactivateConflictingControls(newState.mapControls, MAP_CONTROLS.chart),
        chart: {
          show: true,
          ...currentChart,
          active: true,
          activeMapIndex: 0
        }
      }
    };
  }

  // Honor an explicit collapsed or hidden state. A missing key keeps the default (shown, open).
  const savedMapInfo = uiState.mapControls?.mapInfo;
  const savedMapInfoActive = savedMapInfo?.active;
  const savedMapInfoShow = savedMapInfo?.show;
  if (typeof savedMapInfoActive === 'boolean' || typeof savedMapInfoShow === 'boolean') {
    const currentMapInfo = newState.mapControls.mapInfo;
    newState = {
      ...newState,
      mapControls: {
        ...newState.mapControls,
        mapInfo: {
          show: true,
          active: true,
          ...currentMapInfo,
          ...(typeof savedMapInfoShow === 'boolean' ? {show: savedMapInfoShow} : {}),
          ...(typeof savedMapInfoActive === 'boolean' ? {active: savedMapInfoActive} : {}),
          activeMapIndex: 0
        }
      }
    };
  }

  const savedBookmarks = uiState.mapControls?.cameraBookmarks;
  if (typeof savedBookmarks?.show === 'boolean') {
    newState = {
      ...newState,
      mapControls: {
        ...newState.mapControls,
        cameraBookmarks: {
          ...DEFAULT_MAP_CONTROLS.cameraBookmarks!,
          ...newState.mapControls.cameraBookmarks,
          show: savedBookmarks.show,
          activeMapIndex: 0
        }
      }
    };
  }
  if (savedBookmarks?.settings) {
    newState = setMapControlSettingsUpdater(newState, {
      payload: {panelId: 'cameraBookmarks', settings: savedBookmarks.settings}
    } as UIStateActions.setMapControlSettingsUpdaterAction);
  }

  if (uiState.mapControls?.mapLegend?.settings) {
    newState = setMapControlSettingsUpdater(newState, {
      payload: {panelId: 'mapLegend', settings: uiState.mapControls.mapLegend.settings}
    } as UIStateActions.setMapControlSettingsUpdaterAction);
  }

  if (uiState.locale) {
    newState = setLocaleUpdater(newState, {
      payload: {locale: uiState.locale}
    } as UIStateActions.SetLocaleUpdaterAction);
  }

  if (uiState.theme) {
    newState = setThemeUpdater(newState, {
      payload: {theme: uiState.theme}
    } as UIStateActions.SetThemeUpdaterAction);
  }

  return newState;
};
