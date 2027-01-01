// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// UTILS
export {
  buildAnnotationEditorState,
  describeAnnotationText,
  getAnnotationText
} from './annotation-text';
export {presentationTemplates, makePresentation, legacyReliefCaptions} from './presentation';
export {
  DEFAULT_RULER_STYLE,
  normalizeRulerStyle,
  normalizeRulerWaypoints,
  MAX_RULER_WAYPOINTS,
  DEFAULT_RULER_SMOOTHING,
  normalizeRulerSmoothing,
  DEFAULT_RULER_CURVATURE,
  normalizeRulerSegmentCurvature,
  normalizeAnnotationLabelBackground,
  DEFAULT_ANNOTATION_LINE_STYLE,
  ANNOTATION_LINE_DASH_SCALE_RANGE,
  ANNOTATION_LINE_MARKERS,
  ANNOTATION_LINE_MARKER_SCALE_RANGE,
  ANNOTATION_LINE_ARROW_RANGES,
  normalizeAnnotationLineStyle,
  isDefaultAnnotationLineStyle,
  hasAnnotationLineMarker,
  getAnnotationLineDashArray
} from './annotation-ruler';
export {
  normalizeAnnotationViewport,
  normalizeAnnotationReadout,
  normalizeAnnotationCaption
} from './annotation-caption';
export {getCameraSnapshot, normalizeCameraBookmarks, cameraForMap} from './camera-utils';
export {
  normalizeCameraTour,
  getCameraTourDuration,
  evaluateCameraTour,
  isClosedCameraTour
} from './camera-tour';
export {
  getLayerOpacityFactor,
  getAnnotationOpacityDuration,
  VISIBILITY_PROPERTY,
  getAnimatedVisibility,
  getAnimatedNumber,
  getAnimationGroups,
  getAnimatableProperties,
  DEFAULT_LAYER_ANIMATABLE_PROPS,
  normalizeLayerPropertyTransitions,
  getRangeFilterProperties,
  getLayerPropertyTransitions,
  getLayerAnimationTracks,
  getLayerAnimationDuration,
  getLayerAnimationOpacityFactor,
  getLayerAnimatedConfig
} from './layer-visibility';

export {
  colorMaybeToRGB,
  colorRangeBackwardCompatibility,
  createLinearGradient,
  hasColorMap,
  hexToRgb,
  isHexColor,
  isRgbColor,
  normalizeColor,
  reverseColorRange,
  rgbToHex,
  addCustomPaletteColor,
  removeCustomPaletteColor,
  sortCustomPaletteColor,
  updateCustomPaletteColor,
  updateColorRangeBySelectedPalette,
  paletteIsSteps,
  paletteIsType,
  paletteIsColorBlindSafe,
  updateColorRangeByMatchingPalette,
  updateCustomColorRangeByColorUI,
  initializeCustomPalette
} from './color-utils';
export {errorNotification} from './notifications-utils';

export {createNotification, exportImageError, successNotification} from './notifications-utils';

export {setStyleSheetBaseHref} from './dom-utils';
export {default as domtoimage} from './dom-to-image';
export {getFrequency, getMode, aggregate} from './aggregation';
export {
  ColumnStatsType,
  NUMERIC_BIN_COUNT,
  collectColumnValues,
  computeColumnStats,
  getColumnStatistics
} from './column-statistics';
export type {
  ColumnStats,
  NumericColumnStats,
  CategoricalColumnStats,
  TimeColumnStats,
  Quantile
} from './column-statistics';
export {
  adjustValueToAnimationWindow,
  getBinThresholds,
  getNumericBinThresholds,
  getNumericPlotInterval,
  getNumericRangeMinimum,
  nextDown,
  nextUp,
  getFilterBinThresholds,
  intervalBinFromMarks,
  histogramFromThreshold,
  histogramFromValues,
  histogramFromDomain,
  histogramFromOrdinal,
  histogramFromTimeIntervals,
  mergePolygonLayerIndexes,
  runGpuFilterForPlot,
  updateTimeFilterPlotType,
  getLineChart,
  getCategoricalHistogram,
  mergePlotGroupBy,
  lineChartSeriesLegend,
  defaultPlotGroupColorRange,
  PLOT_GROUP_OTHERS_NAME,
  PLOT_NUM_GROUPS_ALL,
  PLOT_NUM_GROUPS_OPTIONS,
  DEFAULT_PLOT_NUM_GROUPS,
  MAX_PLOT_NUM_GROUPS
} from './plot';
export {getLayerHistogram, isLayerHistogramSupported} from './layer-histogram';
// eslint-disable-next-line prettier/prettier
export * from './data-utils';
export type {FieldFormatter} from './data-utils';
export * from './strings';
export {
  SAMPLE_TIMELINE,
  TIMELINE_MODES,
  TIME_INTERVALS_ORDERED,
  LayerToFilterTimeInterval,
  LayerTimeInterval,
  getTimelineFromAnimationConfig,
  getTimelineFromFilter,
  filterIntervalOptions
} from './time';
export {maybeHexToGeo, getPositionFromHexValue} from './position-utils';

export {
  datasetColorMaker,
  findDefaultColorField,
  findDefaultColorFieldWithValues,
  getFieldFormatLabels,
  getFormatLabels,
  validateInputData
} from './dataset-utils';
export {exportMapToHTML} from './export-map-html';
export {
  calculateExportImageSize,
  getExportImageCamera,
  isValidCustomPngSize,
  MAX_CUSTOM_PNG_EDGE,
  MAX_CUSTOM_PNG_PIXELS,
  convertToPng,
  dataURItoBlob,
  downloadFile,
  exportHtml,
  getMapHtml,
  exportImage,
  exportJson,
  exportMap,
  exportToJsonString,
  default as exporters,
  getExportFileName,
  getExportFileNameBase,
  getMapJSON,
  getScaleFromImageSize,
  isMSEdge,
  omitLayerApiKeys
} from './export-utils';
export {getFormatValue, getDefaultTimeFormat} from './format';
export {getLayerBlendingParameters, patchDeckRendererForPostProcessing} from './gl-utils';
export {flattenMessages, mergeMessages} from './locale-utils';
export {
  isAttributionUrl,
  isValidMapInfo,
  normalizeAdditionalAttributions,
  optionalMapInfo,
  optionalMapText
} from './map-info-utils';
export {
  editBottomMapStyle,
  editTopMapStyle,
  getDefaultLayerGroupVisibility,
  getStyleDownloadUrl,
  getStyleImageIcon,
  mergeLayerGroupVisibility,
  scaleMapStyleByResolution
} from './map-style-utils/mapbox-gl-style-editor';
export {validateToken} from './mapbox-utils';
export {
  default as useDimensions,
  observeDimensions,
  unobserveDimensions
} from './observe-dimensions';
export type {Dimensions} from './observe-dimensions';
export {snapToMarks, getTimeBins} from './plot';
export * from './projection-utils';
export * from './split-map-utils';
export * from './utils';

export {
  computeDeckEffects,
  fixEffectOrder,
  getTerrainPassProps,
  reorderEffectOrder,
  validateEffectParameters
} from './effect-utils';
// Mapbox
export {
  isStyleUsingMapboxTiles,
  isStyleUsingOpenStreetMapTiles,
  mapHasOpenStreetMapAttribution,
  getBaseMapAttributions,
  getBaseMapLibrary,
  transformRequest
} from './map-style-utils/mapbox-utils';
export type {AttributionMapLike} from './map-style-utils/mapbox-utils';

// Map
export * from './map-utils';

export {
  ArrowDataContainer,
  createArrowVector,
  convertStructToFixedSizeList,
  interleaveGeoArrowCoordinates,
  trimGeoArrowPadding,
  compactArrowTable,
  arrowDataTypeToAnalyzerDataType,
  arrowDataTypeToFieldType,
  getArrowTimeToMilliseconds,
  isArrowTable,
  isArrowFixedSizeList,
  isArrowStruct,
  isArrowVector
} from './arrow-data-container';
export type {CellUpdate, DataContainerInterface} from './data-container-interface';
export {
  DataForm,
  createDataContainer,
  createIndexedDataContainer,
  getSampleData as getSampleContainerData
} from './data-container-utils';
export * from './filter-utils';
export type {FilterChanged, FilterResult, dataValueAccessor} from './filter-utils';
export * from './editor-feature-utils';
export type {EditorFeatureCollection} from './editor-feature-utils';
export {
  extractRowsInsideFeature,
  extractVectorTileFeaturesInsideFeature,
  extractRasterInsideFeature,
  extractTile3DInsideFeature,
  extractWMSInsideFeature,
  isExtractableDataset,
  isExtractableLayer,
  isGoogle3DTilesDataset,
  isRasterTileExtractLayer,
  isTile3DExtractLayer,
  isVectorTileExtractLayer,
  isWMSExtractLayer
} from './extract-dataset-utils';
export type {
  ExtractableDataset,
  ExtractableLayer,
  ExtractedGeojson,
  ExtractedTable,
  ExtractResult
} from './extract-dataset-utils';

export {
  colorMapToColorBreaks,
  colorBreaksToColorMap,
  getLayerColorScale,
  getLegendOfScale,
  getJenksDomain,
  getLinearDomain,
  getLogDomain,
  getOrdinalDomain,
  getQuantileDomain,
  getScaleFunction,
  getVisualChannelScaleByZoom,
  initializeLayerColorMap,
  isNumericColorBreaks,
  isDomainStops,
  isDomainQuantile,
  getDomainStepsbyZoom,
  getThresholdsFromQuantiles,
  getQuantLabelFormat,
  getHistogramDomain,
  getQuantLegends,
  getCategoricalColorMap,
  getCategoricalColorScale,
  initCustomPaletteByCustomScale,
  colorMapToCategoricalColorBreaks,
  resetCategoricalColorMapByIndex,
  selectRestCategoricalColorMapByIndex,
  removeCategoricalValueFromColorMap,
  addCategoricalValuesToColorMap
} from './data-scale-utils';
export type {
  ColorBreak,
  ColorBreakOrdinal,
  D3ScaleFunction,
  DomainQuantiles,
  DomainStops
} from './data-scale-utils';

export {DataRow} from './data-row';

// Application config
export {
  getApplicationConfig,
  initApplicationConfig,
  MAPTERHORN_ELEVATION_SOURCE
} from './application-config';
export {
  parseArcGISServiceUrl,
  arcGISExtentToBounds,
  arcGISServiceToDatasetMetadata,
  fetchArcGISJson,
  getArcGISError,
  getArcGISImageMetadata
} from './arcgis-utils';
export type {ArcGISServiceUrl} from './arcgis-utils';
export {
  getConfiguredThemes,
  shouldShowThemeSwitcher,
  getDefaultUiTheme,
  getNextUiTheme
} from './theme-utils';
export type {
  KeplerApplicationConfig,
  KeplerAcceptedFileFormat,
  BaseMapLibraryConfig,
  MapLibInstance,
  GetMapRef,
  SvgIcon,
  ReduxLogLevel,
  RasterElevationSource
} from './application-config';
export type {DatabaseAdapter, DatabaseConnection} from './application-config-types';

// Browser utils
export {isAppleDevice} from './browser-utils';

export {default as quickInsertionSort} from './quick-insertion-sort';
export {default as naturalBreaks} from './jenks';

export type {KeplerTableModel} from './types';

export {valueToPosition, positionToValue, createSliderScale} from './slider-scale-utils';
export type {SliderScaleConfig} from './slider-scale-utils';

export {
  DEFAULT_ANNOTATION_ELEVATION,
  DEFAULT_MAP_HEIGHT_ELEVATION,
  ELEVATION_UNIT_METERS,
  normalizeAnnotationElevation,
  getAnnotationElevationLabels,
  getElevationReferenceStatus
} from './annotation-elevation';

export {
  DEFAULT_ANNOTATION_VERTICAL_SCALE,
  normalizeAnnotationVerticalScale,
  getAnnotationVerticalScaleTicks
} from './annotation-vertical-scale';
