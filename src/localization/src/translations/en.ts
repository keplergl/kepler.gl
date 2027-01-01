// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LOCALES} from '../locales';

export default {
  property: {
    model: 'model',
    intensity: 'intensity',
    weight: 'weight',
    label: 'label',
    fillColor: 'fill color',
    color: 'color',
    coverage: 'coverage',
    strokeColor: 'stroke color',
    radius: 'radius',
    outline: 'outline',
    stroke: 'stroke',
    density: 'density',
    height: 'height',
    elevationOffset: 'elevation offset',
    fillPattern: 'pattern',
    sum: 'sum',
    pointCount: 'Point Count'
  },
  placeholder: {
    search: 'Search',
    selectField: 'Select a field',
    yAxis: 'Y Axis',
    selectType: 'Select A Type',
    selectValue: 'Select A Value',
    enterValue: 'Enter a value',
    empty: 'empty',
    selectLayer: 'Select a layer',
    endTimeField: 'Select end time'
  },
  misc: {
    by: '',
    valuesIn: 'Values in',
    valueEquals: 'Value equals',
    dataSource: 'Data Source',
    brushRadius: 'Brush Radius (km)',
    showBrush: 'Show brush',
    brushArcLineEndpoints: 'Arc and line endpoints',
    brushEndpoints: {
      source_target: 'Both',
      source: 'Start',
      target: 'End'
    },
    empty: ' '
  },
  mapLayers: {
    title: 'Map Layers',
    label: 'Label',
    road: 'Road',
    border: 'Border',
    building: 'Building',
    water: 'Water',
    land: 'Land',
    '3dBuilding': '3D Building',
    background: 'Background',
    atmosphere: 'Atmosphere',
    hugeHalo: 'Huge Halo',
    hugeHaloRadius: 'Halo Radius',
    hugeHaloOpacity: 'Halo Opacity',
    basemap: 'Basemap',
    adminBorders: 'Admin Borders',
    terminator: 'Day/Night',
    sunAzimuth: 'Sun Azimuth',
    surface: 'Globe Surface',
    stars: 'Stars'
  },
  panel: {
    text: {
      label: 'Labels',
      labelWithId: 'Label {labelId}',
      fontSize: 'Font size',
      angleField: 'Rotation field (degrees)',
      fontWeight: 'Weight',
      fontColor: 'Color',
      backgroundColor: 'Background color',
      textAnchor: 'Text anchor',
      alignment: 'Alignment',
      position: {
        label: 'Position',
        aboveLeft: 'Above left',
        above: 'Above',
        aboveRight: 'Above right',
        left: 'Left',
        center: 'Center',
        right: 'Right',
        belowLeft: 'Below left',
        below: 'Below',
        belowRight: 'Below right'
      },
      addMoreLabel: 'Add label',
      showSettings: 'Show label settings',
      hideSettings: 'Hide label settings',
      removeLabel: 'Remove label for {field}',
      changeField: 'Change field for {field}',
      font: 'Font',
      outlineWidth: 'Outline width',
      outlineColor: 'Outline color',
      collisionEnabled: 'Hide overlapping labels'
    }
  },
  sidebar: {
    togglePanel: 'Side panel',
    panels: {
      layer: 'Layers',
      filter: 'Filters',
      interaction: 'Interactions',
      basemap: 'Base map',
      annotation: 'Annotations'
    },
    panelViewToggle: {
      list: 'View List',
      byDataset: 'View by Dataset'
    }
  },
  layer: {
    showTilesetBounds: 'Show tileset bounds',
    tilesetExtent: 'Tileset extent',
    debug: 'Debug',
    tilesetBoundsDescription:
      'Metadata extent only. Tiles may be empty within these bounds or at some zoom levels; filters do not change this outline.',
    pmtilesBoundsDescription:
      'Gray: metadata bounds. Blue: indexed tile coverage that fades as you zoom in. Coverage may be incomplete; tile contents are not checked.',
    tilesetZoomRange: 'Archive zoom levels: {min}–{max}',
    tilesetBoundsUnavailable: 'Bounds are unavailable in this tileset’s metadata.',
    required: 'Required*',
    columnModesSeparator: 'Or',
    radius: 'Radius',
    color: 'Color',
    fillColor: 'Fill Color',
    outline: 'Outline',
    weight: 'Weight',
    propertyBasedOn: '{property} based on',
    coverage: 'Coverage',
    stroke: 'Stroke',
    strokeWidth: 'Stroke Width',
    hoverOutlineWidth: 'Hover Outline Width',
    strokeColor: 'Stroke Color',
    polygonOutlineElevationOffsetHint: 'Polygon outlines are hidden while elevation offset is set.',
    polygonOutlineHeightHint:
      'Polygon outlines are hidden while height is enabled. Use Show Wireframe to outline extruded polygons.',
    basic: 'Basic',
    tooltipFields: 'Tooltip fields',
    customTooltipFields: 'Use layer-specific fields',
    trailLength: 'Trail Length',
    trailLengthDescription: 'Number of seconds for a path to completely fade out',
    newLayer: 'new layer',
    elevationByDescription: 'When off, height is based on count of points',
    colorByDescription: 'When off, color is based on count of points',
    aggregateBy: 'Aggregate {field} by',
    '3DModel': '3D Model',
    '3DModelURL': 'Custom 3D Model URL',
    '3DModelURLDescription': 'URL of a .glb or .glTF file with the 3D model.',
    '3DModelSourceModel': 'Model',
    '3DModelSourceUrl': 'URL',
    '3DModelSourceFile': 'Local file',
    '3DModelFile': 'Choose file',
    '3DModelOptions': '3D Model Options',
    '3DModelByValueDescription':
      'Each value uses the model it names (a gallery model or an http(s) URL) or the one assigned below. Other values use the model above.',
    '3DModelByValueLimit':
      'The field asks for {count} models. The {limit} most used are shown; other points use the model above.',
    '3DModelByValueAdd': 'Add model',
    '3DModelByValueRemove': 'Remove model',
    '3DModelByValueScale': 'Model size multiplier',
    service: 'Service',
    layer: 'Layer',
    appearance: 'Appearance',
    apiKey: 'Access Token',
    apiKeyPlaceholder: 'Enter a new access token',
    apiKeyHint:
      'The current token is hidden. Enter a new token and press Enter to reload this layer.',
    tile3dTokenError:
      '3D tiles failed to load. The access token may be missing, invalid, or expired. Update it in the layer settings.',
    tile3dTokenErrorField:
      '3D tiles failed to load. The access token may be missing, invalid, or expired. Enter a new access token below.',
    tile3dLoadError: '3D tiles failed to load. Check the tileset URL and try again.',
    bounds: 'Bounds',
    variable: 'Variable',
    dimensions: 'Dimensions',
    imageSource: 'Image Source',
    alignment: 'Alignment',
    placement: 'Placement',
    uniqueIdField: 'Unique ID Field',
    hideNulls: 'Hide Null Values',
    hideNullsDescription:
      'When on, features with no fill-color value are hidden. When off, they are shown in gray.',
    type: {
      point: 'point',
      arc: 'arc',
      line: 'line',
      grid: 'grid',
      hexbin: 'hexbin',
      polygon: 'polygon',
      geojson: 'geojson',
      cluster: 'cluster',
      donut: 'Donut',
      icon: 'icon',
      heatmap: 'heatmap',
      contour: 'contour',
      voronoi: 'Voronoi Mosaic',
      hexagon: 'hexagon',
      hexagonid: 'H3',
      trip: 'trip',
      s2: 'S2',
      geohash: 'GeoHash',
      '3d': '3D',
      flow: 'flow',
      flowfield: 'Flow Field',
      emitter: 'Particle Emitter',
      vectortile: 'vector tile',
      rastertile: 'raster tile',
      wms: 'WMS',
      arcgisimage: 'ArcGIS image',
      tile3d: '3D tile',
      bitmap: 'bitmap',
      zarr: 'Zarr'
    },
    wms: {
      hover: 'Value:'
    },
    layerUpdateError:
      'An error occurred during layer update: {errorMessage}. Make sure the format of the input data is valid.',
    interaction: 'Interaction',
    heatmap: 'Heatmap',
    aggregation: 'Aggregation'
  },
  layerVisConfigs: {
    dashedLines: 'Dashed strokes',
    dashLength: 'Dash length',
    dashLengthDescription: 'Length of each dash, as a multiple of half the stroke width.',
    gapLength: 'Gap length',
    gapLengthDescription: 'Space between dashes, as a multiple of half the stroke width.',
    fillPattern: 'Fill pattern',
    fillPatternSpacing: 'Pattern spacing',
    fillPatternSpacingDescription: 'Space between pattern lines or dots, in pixels.',
    fillPatternThickness: 'Pattern thickness',
    fillPatternThicknessDescription: 'Width of pattern lines or diameter of dots, in pixels.',
    fillPatternAngle: 'Pattern rotation',
    fillPatternBackground: 'Fill behind pattern',
    fillPatternRange: 'Patterns',
    modelRange: 'Models',
    fillPatternOtherValues: 'Other values',
    fillPatternAdd: 'Add pattern',
    fillPatternRemove: 'Remove pattern',
    fillPatternTypes: {
      solid: 'Solid',
      diagonal: 'Diagonal lines (/)',
      backDiagonal: 'Diagonal lines (\\)',
      crossHatch: 'Cross-hatch',
      horizontal: 'Horizontal lines',
      vertical: 'Vertical lines',
      grid: 'Grid',
      dots: 'Dots'
    },
    donut: {
      composition: 'Composition',
      description:
        'Choose 1–6 nonnegative numeric fields representing comparable parts of a whole. One field fills the ring with its color; multiple fields show shares of their total. Missing values count as zero. Invalid values are ignored and counted in the tooltip. Zero totals are hidden.',
      addField: 'Add numeric field',
      missingFields:
        'A selected field is missing or is no longer numeric. Choose a replacement field.',
      color: 'Color for {field}',
      label: 'Label for {field}',
      remove: 'Remove {field}',
      showTotal: 'Show total in center',
      total: 'Total of selected fields',
      pointCount: 'Points',
      cluster: 'Cluster',
      aggregationDescription:
        'Combine nearby points as you zoom out. Selected fields are summed before calculating shares. Filters apply before grouping. Missing values count as zero. Invalid values are ignored per field and counted in the tooltip. Groups with zero totals are hidden.',
      empty: 'Total is zero; no composition to display.',
      missing: 'A selected field is unavailable; shares and total cannot be calculated.',
      ignoredValues:
        '{count, plural, one {# invalid value ignored.} other {# invalid values ignored.}}',
      invalid: 'Values exceed the supported numeric range; shares and total are unavailable.'
    },
    voronoi: {
      bounds: 'Cell Bounds',
      boundsPadding: 'Bounds Padding (%)',
      boundsPaddingDescription:
        'Extend the dataset bounds on each side. Cells represent nearest sites in the map projection, not travel-time catchments.'
    },
    angle: 'Angle',
    strokeWidth: 'Stroke Width (Pixels)',
    strokeWidthRange: 'Stroke Width Range',
    radius: 'Radius',
    enterCustomValue: 'Enter custom value',
    useSlider: 'Use slider',
    sliderAction: '{action} for {setting}',
    fixedRadius: 'Fixed Radius to meter',
    fixedRadiusDescription: 'Map radius to absolute radius in meters, e.g. 5 to 5 meters',
    radiusRange: 'Radius Range',
    clusterRadius: 'Cluster Radius in Pixels',
    clusterRadiusInMeters: 'Use Meters',
    clusterRadiusInMetersDescription:
      'Group points by ground distance, independently of zoom. Pixel and meter radius values are saved separately.',
    clusterRadiusMeters: 'Cluster Radius in Meters',
    radiusRangePixels: 'Radius Range in pixels',
    minClusterSize: 'Min Points per Cluster',
    minClusterSizeDescription:
      'Hide clusters that contain fewer points than this, e.g. 2 removes single-point clusters',
    billboard: 'Billboard',
    billboardDescription: 'Orient geometry towards the camera',
    fadeTrail: 'Fade trail',
    useShortestPath: 'Use shortest path',
    useShortestPathDescription: 'Use the shorter longitude span between consecutive trip points.',
    opacity: 'Opacity',
    imageUrl: 'Image URL',
    showBounds: 'Show Bounds',
    editBounds: 'Move / resize image',
    alignMode: 'Align to map',
    bitmapRotation: 'Rotation',
    editWarp: 'Edit warp grid',
    bitmapWarpHelp:
      'Drag a grid point to match a landmark. Drag the blue handle above the grid to rotate the image.',
    refineBitmapGrid: 'Refine to 5 × 5',
    resetBitmapGrid: 'Reset warp',
    bitmapEditMode: 'Edit on map',
    bitmapEditOff: 'Off',
    bitmapEditMove: 'Move',
    bitmapEditAlign: 'Align',
    bitmapEditWarp: 'Warp',
    bitmapMoveHelp: 'Drag a yellow corner to resize the image, or the center handle to move it.',
    bitmapFitToView: 'Fit to view',
    bitmapFitToHalfView: 'Fit to half view',
    boundsWest: 'West',
    boundsSouth: 'South',
    boundsEast: 'East',
    boundsNorth: 'North',
    pointSize: 'Point Size',
    point: {
      drawOrder: 'Draw order',
      drawOrderField: 'Higher values on top',
      visual: 'Visual',
      glow: 'Glow',
      glowExtent: 'Extent',
      glowExtentDescription: 'Halo radius as a multiple of the point radius.',
      glowStrength: 'Strength',
      pulseRipple: 'Pulse / Ripple',
      pulseMode: 'Effect',
      pulse: 'Pulse',
      ripple: 'Ripple',
      pulseSpeed: 'Speed (cycles/s)',
      pulseTrigger: 'Trigger',
      continuous: 'Continuous',
      event: 'At event time',
      pulseTimeField: 'Event timestamp',
      fillOpacityField: 'Opacity based on',
      fillOpacityScale: 'Opacity scale',
      fillOpacityLinear: 'Linear',
      fillOpacityRaw: 'Raw (0–1)',
      fillOpacityRange: 'Opacity range (%)',
      pulseDuration: 'Duration (timeline seconds)',
      pulseFilterMissing:
        'Add an enabled timeline animation filter on the same timestamp column to play this effect.',
      pulseExpansion: 'Expansion',
      pulseExpansionDescription: 'Maximum radius as a multiple of the point radius.'
    },
    coverage: 'Coverage',
    outline: 'Outline',
    colorRange: 'Color range',
    zarrRescale: 'Value range',
    zarrVariable: 'Variable',
    zarrAxis: 'Timeline axis',
    zarrFrame: 'Timeline frame',
    zarrDimensionIndexes: 'Dimensions',
    stroke: 'Stroke',
    strokeColor: 'Stroke Color',
    strokeColorRange: 'Stroke Color range',
    targetColor: 'Target Color',
    sourceOpacity: 'Source Opacity',
    targetOpacity: 'Target Opacity',
    targetArrow: 'Target Arrow',
    targetArrowDescription: 'Draw an arrowhead at the end of each arc or line',
    targetArrowShape: 'Arrow Shape',
    targetArrowSize: 'Arrow Size',
    colorAggregation: 'Color Aggregation',
    heightAggregation: 'Height Aggregation',
    weightAggregation: 'Weight Aggregation',
    heatmap: {
      surface: '3D Surface',
      surfaceHeight: 'Maximum height (m)',
      surfaceHeightDescription:
        'Maximum surface height in meters, independent of intensity. Tilt the map to see the surface. Height represents density, not terrain elevation.',
      surfaceLighting: 'Surface shading',
      surfaceContours: 'Surface contours',
      surfaceContourStep: 'Contour step',
      surfaceContourStepDescription:
        'Density interval between contour lines. Smaller values show more lines.'
    },
    resolutionRange: 'Resolution range',
    sizeScale: 'Size Scale',
    worldUnitSize: 'World Unit Size',
    elevationScale: 'Elevation Scale',
    elevationOffset: 'Elevation Offset',
    elevationOffsetDescription: 'Raise extruded polygons off the ground (same units as height)',
    elevationOffsetRange: 'Elevation Offset Range',
    enableElevationZoomFactor: 'Use elevation zoom factor',
    enableElevationZoomFactorDescription: 'Adjust height/elevation based on current zoom factor',
    enableHeightZoomFactor: 'Use height zoom factor',
    heightScale: 'Height Scale',
    coverageRange: 'Coverage Range',
    highPrecisionRendering: 'High Precision Rendering',
    highPrecisionRenderingDescription: 'High precision will result in slower performance',
    height: 'Height',
    heightDescription: 'Click button at top right of the map to switch to 3d view',
    fill: 'Fill',
    enablePolygonHeight: 'Enable Polygon Height',
    showWireframe: 'Show Wireframe',
    weightIntensity: 'Weight Intensity',
    intensity: 'Intensity',
    threshold: 'Threshold',
    zoomScale: 'Zoom Scale',
    heightRange: 'Height Range',
    heightMultiplier: 'Height Multiplier',
    fixedHeight: 'Fixed height',
    fixedHeightDescription: 'Use height without modifications',
    zeroCountHeight: 'Start count heights at zero',
    zeroCountHeightDescription: 'Make hexagon height proportional to point count.',
    invertHeight: 'Invert height',
    invertHeightDescription: 'Map the lowest values to the greatest height',
    fixedElevation: 'Fixed elevation',
    fixedElevationDescription: 'Use elevation offset without modifications',
    allowHover: 'Allow hover',
    allowHoverDescription: 'Show or hide tooltip when hovering over layer features',
    showNeighborOnHover: 'Highlight Neighbors On Hover',
    showHighlightColor: 'Show highlight Color',
    darkModeEnabled: 'Dark base map',
    transparentBackground: 'Transparent Background',
    scenegraphColorEnabled: 'Apply color',
    scenegraphUseTrailColor: 'Use trail color',
    adjustRoll: 'Adjust Roll',
    adjustPitch: 'Adjust Pitch',
    adjustYaw: 'Adjust Yaw',
    adjustSize: 'Size Scale',
    adjustSizeDescription:
      'Size is scaled by factor of 2^x where x is the slider value. Zero means no scaling.',
    invertRoll: 'Invert Roll',
    invertPitch: 'Invert Pitch',
    invertYaw: 'Invert Yaw',
    fixedRoll: 'Roll based on',
    fixedPitch: 'Pitch based on',
    fixedYaw: 'Yaw based on',
    fixedRollDescription:
      'Select a column with the values for Roll. Zero is level. Positive is rolled right.',
    fixedPitchDescription:
      'Select a column with the values for Pitch. Zero is level. Positive is Pitch up.',
    fixedYawDescription:
      'Select a column with the values for Yaw. Zero is north. Positive is clockwise from north.',
    flow: {
      fade: 'Fade',
      fadeEnabled: 'Fade',
      fadeAmount: 'Fade Amount',
      display: 'Display',
      renderingMode: 'Line Style',
      renderingModes: {
        straight: 'Straight',
        curved: 'Curved',
        'animated-straight': 'Animated'
      },
      adaptiveScalesEnabled: 'Adaptive Scales',
      clusteringEnabled: 'Clustering',
      lineThicknessScale: 'Line Thickness',
      lineCurviness: 'Curviness',
      locationTotalsEnabled: 'Location Totals',
      maxTopFlowsDisplayNum: 'Max Top Flows'
    },
    contour: {
      surface: 'Surface',
      enable3d: '3D surface',
      enable3dDescription:
        'Drape the existing contour fills and outlines over the smoothed surface.',
      elevationScale: 'Elevation multiplier',
      elevationScaleDescription:
        'At 1×, the smoothed minimum-to-maximum relief is 10% of the grid’s longest dimension. Thresholds remain in the original data units.',
      levelsGroup: 'Contour levels',
      fillGroup: 'Fill',
      colorByLevel: 'Color by level',
      customOutlineColor: 'Custom outline color',
      weightDescription:
        'Average a numeric column within each cell. Leave empty to show point density (point count per cell).',
      gridResolution: 'Grid resolution',
      gridResolutionDescription:
        'Maximum cells along the longer geographic axis. Cell size adapts to the data bounds; the shorter axis scales proportionally.',
      smoothing: 'Smoothing',
      smoothingDescription: 'Gaussian smoothing in grid cells. Empty cells contribute zero.',
      levels: 'Number of levels',
      below: 'Fill below each level',
      customRange: 'Custom level range',
      noValueRange:
        'The selected weight or point counts must have a nonzero finite range to use the range slider.',
      minimum: 'Minimum level',
      maximum: 'Maximum level',
      fillOpacity: 'Opacity',
      thickness: 'Outline width'
    },
    emitter: {
      emission: 'Emission',
      wind: 'Wind',
      effect: 'Effect',
      effects: {
        volcano: 'Volcano',
        wildfire: 'Wildfire',
        stack: 'Factory Stack',
        geyser: 'Geyser',
        fountain: 'Fountain',
        waterfall: 'Waterfall',
        rain: 'Rain Cloud',
        thunderstorm: 'Thunderstorm',
        lightning: 'Lightning',
        aurora: 'Polar Lights',
        tornado: 'Tornado',
        dustStorm: 'Dust Storm'
      },
      ash: 'Ash',
      smoke: 'Smoke',
      steam: 'Steam',
      mist: 'Mist',
      cloud: 'Cloud',
      rain: 'Rain',
      lava: 'Lava',
      flames: 'Flames',
      water: 'Water',
      lightning: 'Lightning',
      lights: 'Lights',
      funnel: 'Funnel',
      debris: 'Debris',
      dust: 'Dust',
      emissionHeight: 'Height (m)',
      emissionHeightRange: 'Height Range (m)',
      intensity: 'Intensity',
      intensityRange: 'Intensity Range',
      width: 'Width (m)',
      facing: 'Facing',
      facingDescription: 'Direction the front looks towards, in degrees clockwise from north.',
      widthColumn: 'Width column (m)',
      diameter: 'Diameter (m)',
      diameterColumn: 'Diameter column (m)',
      facingColumn: 'Facing column (degrees)',
      columnDescription: 'Values are used as they are. Rows without one use the setting above.',
      windDirection: 'Direction (From)',
      windDirectionDescription: 'Degrees clockwise from north. 270 is a wind from the west.',
      windStrength: 'Strength',
      windStrengthDescription: 'How far the plume drifts, as a multiple of its height.',
      particlesPerEmitter: 'Particles Per Source'
    },
    flowField: {
      streamlines: 'Streamlines',
      showTrails: 'Show Trails',
      animation: 'Animation',
      field: 'Field',
      colorGroupDescription: 'Single layer color, or a speed palette when Color By Speed is on.',
      linesPerScreen: 'Lines Per Screen',
      linesPerScreenDescription:
        'Target number of streamlines in the current view. Higher is denser.',
      zoomResponse: 'Zoom Response',
      zoomResponseDescription:
        '0 keeps the same number of lines on screen as you zoom. 1 keeps geographic spacing (lines thin out as you zoom in). Values in between mix the two.',
      strokeWidth: 'Stroke Width',
      strokeWidthDescription: 'Width of each streamline, in pixels.',
      colorBySpeed: 'Color By Speed',
      colorBySpeedDescription:
        'Color streamlines by speed using the palette. Off uses a single layer color.',
      opacityDescription: 'Transparency of the streamlines.',
      trailLength: 'Trail Length',
      trailLengthDescription: 'Visible trail length as a percent of the animation cycle.',
      cycle: 'Cycle',
      cycleDescription: 'Length of one full animation loop, in seconds.',
      lineLifetime: 'Line Lifetime',
      lineLifetimeDescription:
        'How long each trail stays visible, as a fraction of the cycle (1 = the whole cycle).',
      seamlessLoop: 'Seamless Loop',
      seamlessLoopDescription: 'Repeat trails so they do not pop off at the end of the cycle.',
      smoothing: 'Smoothing',
      smoothingDescription:
        'Blur u/v over this many neighboring cells. 0 uses raw samples and does not fill empty cells.',
      gridResolution: 'Grid Resolution',
      gridResolutionDescription:
        'Target number of cells along the longer geographic axis of the field. Lower is coarser and faster; higher keeps more detail.',
      elevationMultiplier: 'Elevation Multiplier',
      elevationMultiplierDescription:
        'Scale path height from the altitude/elevation column. 1 is real meters; higher values exaggerate relief in 3D.',
      customElevation: 'custom elevation',
      debugGrid: 'Debug Grid',
      debugGridDescription:
        'Draw the flow grid and highlight cells that have data. Useful when streamlines look sparse or empty.'
    }
  },
  layerManager: {
    addData: 'Add Data',
    addLayer: 'Add Layer',
    layerBlending: 'Layer Blending',
    overlayBlending: 'Overlay Blending',
    globeUnsupported: '{layerType} layer is not supported in Globe mode'
  },
  mapManager: {
    mapStyle: 'Map style',
    addMapStyle: 'Add Map Style',
    '3dBuildingColor': '3D Building Color',
    backgroundColor: 'Background Color',
    globeLayers: 'Globe Layers'
  },
  effectManager: {
    effects: 'Effects',
    addEffect: 'Add',
    pickDateTime: 'Pick date/time',
    currentTime: 'Current time',
    pickCurrrentTime: 'Pick current time',
    date: 'Date',
    time: 'Time',
    timezone: 'Timezone'
  },
  annotationManager: {
    title: 'Annotations',
    addAnnotation: 'Add',
    mapPane: 'Map pane',
    pane: {both: 'Both', left: 'Left', right: 'Right'},
    type: 'Type',
    lineWidth: 'Line Width',
    color: 'Color',
    textColor: 'Text Color',
    customText: 'Custom Text',
    distance: 'Distance',
    textSide: 'Text Side',
    textPlacement: 'Placement'
  },
  effectDescription: {
    lightAndShadow:
      'Simulates realistic sun lighting and shadow casting based on time of day and geographic location. Adjustable shadow intensity, sun and ambient light colors.',
    ink: 'Applies an ink-wash artistic style that darkens edges and creates a hand-drawn appearance. Adjust strength to control the intensity of the effect.',
    brightnessContrast:
      'Adjusts the overall brightness and contrast of the map. Use positive values to brighten or increase contrast, negative values to darken or flatten the image.',
    hueSaturation:
      'Shifts the color hue and adjusts saturation across the entire map. Useful for creating color themes or desaturating the view.',
    vibrance:
      'Selectively boosts the intensity of muted colors without oversaturating already vivid ones. Produces a more natural-looking color enhancement than saturation.',
    sepia:
      'Applies a warm brownish tone reminiscent of aged photographs. Control the amount to blend between the original colors and the sepia look.',
    dotScreen:
      'Converts the image into a pattern of monochrome dots, resembling newspaper halftone printing. Adjust angle, dot size, and center position.',
    colorHalftone:
      'Simulates CMYK color halftone printing with separate dot patterns for each color channel. Control angle, dot size, and center position.',
    noise:
      'Adds random film-grain style noise across the map. Useful for a textured, analog aesthetic or to reduce color banding.',
    triangleBlur:
      'Applies a smooth Gaussian-like blur uniformly across the map. Control the blur radius to adjust the level of softness.',
    zoomBlur:
      'Creates a radial motion blur that emanates from a center point, simulating a camera zoom. Adjust strength and center position.',
    tiltShift:
      'Simulates a tilt-shift lens effect that blurs areas outside a focal band, creating a miniature model look. Set the focal band with start/end positions.',
    edgeWork:
      'Highlights structural edges in the image using an artistic charcoal-sketch style. Adjust the detection radius to control line thickness.',
    vignette:
      'Darkens the corners and edges of the map, drawing focus toward the center. Control the darkening amount and the radius of the clear area.',
    magnify:
      'Creates a circular magnifying glass overlay at a configurable position. Adjust size, zoom level, and border width.',
    hexagonalPixelate:
      'Replaces the image with a grid of hexagonal tiles, each filled with the average color of the area it covers. Adjust the tile scale.',
    distanceFog:
      'Fades distant objects into a fog color based on their depth from the camera, enhancing the sense of depth. Control density, start distance, range, and fog color.',
    surfaceFog:
      'Renders fog or reflective water at a set elevation. Adjust elevation, transition thickness, density, and color.'
  },
  layerConfiguration: {
    defaultDescription: 'Calculate {property} based on selected field',
    howTo: 'How to',
    showColorChart: 'Show Color Chart',
    hideColorChart: 'Hide Color Chart'
  },
  filterManager: {
    addFilter: 'Add Filter',
    timeFilterSync: 'Synced datasets',
    timeLayerSync: 'Link with the layer timeline',
    timeLayerUnsync: 'Unlink with the layer timeline',
    column: 'Column',
    timeIntervalEndField: 'End time',
    timeIntervalEndFieldHint:
      'Optional. Features stay visible while the playback window overlaps this time span.',
    filterOut: 'Filter out',
    filterOutHelp: 'Filter out help',
    filterOutHint: 'Hide rows that match this filter and keep the rest.',
    timezone: 'Time Zone',
    selectTimezone: 'Select display timezone',
    timeFormat: 'Time Format',
    groupBy: 'Group By',
    groupByField: 'Group by field',
    maxGroups: 'Max number of groups',
    groupOthers: 'Group others',
    seriesColors: 'Colors',
    allGroups: 'All'
  },
  datasetTitle: {
    showDataTable: 'Show data table',
    moreSettings: 'More settings',
    removeDataset: 'Remove dataset',
    rename: 'Rename',
    renameDataset: 'Rename dataset',
    refreshDataset: 'Refresh dataset',
    refreshFailed: 'Refresh failed',
    missingLocalPMTiles:
      'Local PMTiles file is missing. Upload the original file with the same filename in Add Data → Upload to show this dataset.',
    refreshSettings: 'Refresh settings',
    refreshOff: 'Off',
    refresh10s: '10s',
    refresh15s: '15s',
    refresh1m: '1 min',
    refresh5m: '5 min',
    refresh15m: '15 min',
    refreshCustom: 'Custom'
  },
  datasetOps: {
    replace: 'Replace',
    groupBy: 'Group By',
    groupByHelp:
      'Create groups to combine data based on a selected field. Result will be added as a new dataset.',
    groupByField: 'Group by field',
    groupByFieldHelp: 'Select the field used to create groups.',
    aggregations: 'Aggregations',
    aggregationRules: 'Aggregation Rules',
    aggregationRulesHelp: 'Describe aggregation rules for combining data in each column.',
    join: 'Join',
    joinHelp:
      'Combine rows from two datasets based on a common field. Result will be added as a new dataset.',
    spatialJoin: 'Spatial Join',
    spatialJoinHelp:
      'Combines columns from one dataset to another based on their spatial relationship. To perform spatial join, select geo columns in both datasets and select the type of spatial join operation to perform. The results will be a new joined dataset.',
    columnsToInclude: 'Columns to include',
    columnsToIncludeHelp: 'Select and modify columns to be included in the joined dataset.',
    selectAll: 'Select All',
    unselectAll: 'Unselect All',
    resultName: 'Result name',
    back: 'Back',
    run: 'Run',
    cancel: 'Cancel',
    leftKey: 'Left key',
    rightKey: 'Right key',
    leftDataset: 'Left',
    leftDatasetHelp: 'Select dataset to join on the left',
    leftFieldHelp: 'Select common field of the left dataset',
    rightDataset: 'Right',
    rightDatasetHelp: 'Select dataset to join on the right',
    rightFieldHelp: 'Select common field of the right dataset',
    joinTypeLabel: 'Join Type',
    targetDataset: 'Target Dataset',
    targetDatasetHelp:
      'Select the dataset that will keep one output row per feature. Matching features from the join dataset are aggregated onto that row.',
    joinDataset: 'Join Dataset',
    joinDatasetHelp:
      'Select the dataset that will be combined into the target dataset based on the spatial relationship.',
    joinOperation: 'Join Operation',
    joinOperationHelp:
      'Intersects: they share any space. Within: target is completely inside join. Equals: they occupy the same space. Crosses: they share some interior points but not all. Overlaps: they share space and neither contains the other. Touches: they share a boundary but not interiors.',
    geometryColumn: 'Geometry Column',
    leftGeometry: 'Left geometry',
    rightGeometry: 'Right geometry',
    predicate: 'Predicate',
    predicateOption: {
      intersects: 'Intersects',
      equals: 'Equals',
      crosses: 'Crosses',
      overlaps: 'Overlaps',
      within: 'Within',
      touches: 'Touches'
    },
    predicateHelp: {
      intersects: 'True when the geometries share any interior or boundary.',
      equals: 'True when the geometries occupy the same space.',
      crosses:
        'True when the geometries share interior space but neither contains the other, typically a line crossing a polygon or another line.',
      overlaps:
        'True when the geometries share interior space, have the same dimension, and neither contains the other.',
      within: 'True when the target geometry is completely inside the join geometry.',
      touches: 'True when the geometries share a boundary but not their interiors.'
    },
    joinType: {
      left: 'Left',
      inner: 'Inner',
      full: 'Full',
      leftHelp: 'Left Join: Returns all rows from the left, and the matched rows from the right.',
      innerHelp: 'Inner Join: Returns rows that have matching values in both.',
      fullHelp: 'Full Join: Returns all rows when there is a match in either left or right.'
    },
    aggregation: {
      count: 'Count',
      sum: 'Sum',
      average: 'Mean',
      maximum: 'Max',
      minimum: 'Min',
      median: 'Median',
      countUnique: 'Unique',
      merge: 'Merge'
    },
    centroids: 'Polygons to Centroids',
    centroidsHelp:
      'Create a point for each row at the centroid of its geometry. The result is added as a new dataset with latitude and longitude columns.',
    centroidsGeometryHelp:
      'Column with the shapes to convert. Polygons use their center of area, which can fall outside a concave shape. Rows without a valid geometry keep empty coordinates.',
    suitability: 'Suitability Analysis',
    suitabilityHelp:
      'Rank rows by a weighted combination of numeric columns. The result is added as a new dataset with a score column. The new layer is colored by that column when possible.',
    suitabilityWeights: 'Fields & Weights',
    suitabilityWeightsHelp:
      'Pick the numeric columns that contribute to the score and how much each one matters. A row scores blank when any selected column is missing a value.',
    suitabilityStandardization: 'Scoring Options',
    suitabilityStandardizationHelp:
      'Standardization puts columns measured on different scales onto a comparable footing before they are combined.',
    weightStandardization: 'Weight standardization',
    dataStandardization: 'Data standardization',
    scoreColumn: 'Score column',
    weightStandardizationOption: {
      raw: 'Raw',
      normalize: 'Normalize'
    },
    dataStandardizationOption: {
      raw: 'Raw',
      range: 'Range',
      zScore: 'Z-score'
    }
  },
  datasetInfo: {
    rowCount: '{rowCount} rows',
    vectorTile: 'Vector tile',
    rasterTile: 'Raster tile',
    wmsTile: 'WMS tile',
    arcgisImage: 'ArcGIS image',
    tile3d: '3D tile',
    bitmap: 'Bitmap image',
    zarr: 'Zarr',
    remoteFile: '{rowCount} rows (remote)',
    refreshInterval: 'Refresh',
    refreshCustomSeconds: 'Seconds',
    refreshing: 'Refreshing…',
    refreshingPercent: 'Refreshing {percent}%'
  },
  tooltip: {
    hideLayer: 'Hide layer',
    showLayer: 'Show layer',
    layerHiddenByGroup: 'Show the layer group first',
    hideFeature: 'Hide feature',
    showFeature: 'Show feature',
    hide: 'Hide',
    show: 'Show',
    removeLayer: 'Remove layer',
    duplicateLayer: 'Duplicate layer',
    zoomToLayer: 'Zoom to layer',
    resetAfterError: 'Try to enable the layer after an error',
    layerSettings: 'Layer settings',
    moreOptions: 'More options',
    createLayerGroup: 'Create layer group',
    removeLayerGroup: 'Remove group',
    removeLayerGroupNamed: 'Remove group {name}',
    toggleLayerGroupVisibility: 'Toggle group visibility',
    showLayerGroupNamed: 'Show group {name}',
    toggleLayerGroupContent: 'Toggle group content',
    layerGroupContentNamed: 'Show layers in group {name}',
    interactionSettings: 'Interaction settings',
    closePanel: 'Close current panel',
    floatingFilter: 'Toggle floating filter',
    switchToDualView: 'Switch to dual map view',
    selectSplitMode: 'Select map view mode',
    singleView: 'Single',
    dualView: 'Dual',
    swipeView: 'Swipe',
    showLegend: 'Show legend',
    showMapInfo: 'Show map info',
    hideMapInfo: 'Minimize map info',
    disable3DMap: 'Disable 3D Map',
    globeMap: 'Globe Map',
    disableGlobeMap: 'Disable Globe Map',
    viewMode: 'View Mode',
    top: 'Top',
    DrawOnMap: 'Draw on map',
    copyAllSketches: 'Copy all sketches to the clipboard as GeoJSON',
    convertToLayer: 'Turn sketches into a new GeoJSON layer and clear the drawing',
    selectLocale: 'Select locale',
    switchToLightTheme: 'Switch to light theme',
    switchToDarkTheme: 'Switch to dark theme',
    switchToSpaceTheme: 'Switch to space theme',
    enterFullscreen: 'Enter full screen',
    exitFullscreen: 'Exit full screen',
    showAiAssistantPanel: 'Show AI Assistant',
    hideAiAssistantPanel: 'Hide AI Assistant',
    hideLayerPanel: 'Hide layer panel',
    showLayerPanel: 'Show layer panel',
    moveToTop: 'Move to top of data layers',
    selectBaseMapStyle: 'Select base map style',
    removeBaseMapStyle: 'Remove base map style',
    delete: 'Delete',
    timePlayback: 'Time Playback',
    timeFilterSync: 'Add synced filter',
    cloudStorage: 'Cloud Storage',
    '3DMap': '3D Map',
    animationByWindow: 'Moving Time Window',
    animationByIncremental: 'Incremental Time Window',
    animationByInterval: 'Step by Interval',
    movingWindow: 'Moving window',
    cumulativeWindow: 'Cumulative',
    singleInterval: 'Single interval',
    loopPlayback: 'Loop playback',
    previousInterval: 'Previous interval',
    nextInterval: 'Next interval',
    speed: 'Speed',
    play: 'Play',
    pause: 'Pause',
    reset: 'Reset',
    export: 'Export',
    videoExport: 'Video Export',
    settings: 'Settings',
    timeLayerSync: 'Link with the layer timeline',
    timeLayerUnsync: 'Unlink with the layer timeline',
    syncTimelineStart: 'Start of current filter timeframe',
    syncTimelineEnd: 'End of current filter timeframe',
    showEffectPanel: 'Show effect panel',
    hideEffectPanel: 'Hide effect panel',
    showChartPanel: 'Show charts',
    hideChartPanel: 'Hide charts',
    showAnnotationPanel: 'Show annotations',
    hideAnnotationPanel: 'Hide annotations',
    removeAnnotation: 'Remove annotation',
    duplicateAnnotation: 'Duplicate annotation',
    hideAnnotation: 'Hide annotation',
    showAnnotation: 'Show annotation',
    annotationSettings: 'Annotation settings',
    removeEffect: 'Remove effect',
    disableEffect: 'Disable effect',
    effectSettings: 'Effect settings',
    chartSettings: 'Chart settings',
    removeChart: 'Remove chart',
    pinChart: 'Pin chart',
    unpinChart: 'Unpin chart',
    showChartCaption: 'Show caption',
    hideChartCaption: 'Hide caption',
    editLayerJson: 'Edit layer JSON',
    editFilterJson: 'Edit filter JSON',
    editEffectJson: 'Edit effect JSON',
    editViewportJson: 'Edit viewport JSON',
    editAnimationJson: 'Edit animation JSON',
    editChartJson: 'Edit chart JSON'
  },
  toolbar: {
    exportImage: 'Export Image',
    exportData: 'Export Data',
    exportMap: 'Export Map',
    exportVideo: 'Export Video',
    shareMapURL: 'Share Map URL',
    saveMap: 'Save Map',
    select: 'Select',
    point: 'Point',
    line: 'Line',
    polygon: 'Polygon',
    rectangle: 'Rectangle',
    circle: 'Circle',
    lasso: 'Lasso',
    copyAll: 'Copy all',
    convertToLayer: 'Convert to\nLayer',
    hide: 'Hide',
    show: 'Show',
    ...LOCALES
  },
  editor: {
    filterLayer: 'Filter Layers',
    filterLayerDisabled: 'Non-polygon geometries cannot be used for filtering',
    copyGeometry: 'Copy Geometry',
    bandMeans: 'Band means',
    bandMeansOfLayer: 'Band means of {layerName}',
    bandMeansCoverage: 'Mean of {count, number} loaded pixels inside the drawing.',
    noBandMeans: 'No raster pixels are loaded inside the drawing.',
    extractData: 'Extract data',
    extractFromLayer: 'from {layerName} layer',
    editProperties: 'Edit Properties',
    propertyName: 'Property',
    propertyValue: 'Value',
    removeProperty: 'Remove property',
    polygonFilter: 'Polygon filter',
    noLayersToFilter: 'No layers to filter',
    noLayersToExtract: 'No layers to extract'
  },

  chartPanel: {
    add: 'Add',
    addChart: 'Add chart',
    selectType: 'Select chart type',
    empty: 'Add a chart to summarize the current map data.',
    dataset: 'Dataset',
    layer: 'Layer',
    field: 'Field',
    xAxis: 'X axis',
    yAxis: 'Y axis',
    value: 'Value',
    idField: 'Feature id field',
    aggregation: 'Aggregation',
    period: 'Period',
    color: 'Color',
    colorBy: 'Color by',
    colors: 'Colors',
    options: 'Options',
    pinned: 'Pinned',
    formatTicks: 'Format Ticks',
    applyFilters: 'Apply map filters',
    crossFilter: 'Cross-filter map',
    configure: 'Configure'
  },

  exportVideoModal: {
    animation: 'Animation',
    settings: 'Settings'
  },

  modal: {
    title: {
      deleteDataset: 'Delete Dataset',
      addDataToMap: 'Add Data To Map',
      replaceDataset: 'Replace Dataset',
      exportImage: 'Export Image',
      exportData: 'Export Data',
      exportMap: 'Export Map',
      exportVideo: 'Export Video',
      addCustomMapboxStyle: 'Add Custom Map Style',
      saveMap: 'Save Map',
      shareURL: 'Share URL'
    },
    button: {
      delete: 'Delete',
      download: 'Download',
      export: 'Export',
      addStyle: 'Add Style',
      save: 'Save',
      defaultCancel: 'Cancel',
      defaultConfirm: 'Confirm',
      replace: 'Replace'
    },
    exportFileName: {
      title: 'File name',
      subtitle: 'The file type is added automatically.',
      placeholder: 'kepler.gl'
    },
    exportImage: {
      ratioTitle: 'Ratio',
      ratioDescription: 'Choose the ratio for various usages.',
      ratioOriginalScreen: 'Original Screen',
      ratioCustom: 'Custom',
      ratio4_3: '4:3',
      ratio16_9: '16:9',
      resolutionTitle: 'Resolution',
      resolutionDescription: 'High resolution is better for prints.',
      resolutionPlaceholder: 'Select resolution...',
      customWidth: 'Width (px)',
      customHeight: 'Height (px)',
      applyDimensions: 'Update preview',
      customResolutionLimits:
        'Enter whole pixels, from 1 to {edge, number} per side and up to {pixels, number} total.',
      customDimensionMin: 'Enter at least 1 pixel.',
      customDimensionMax: 'Enter at most {edge, number} pixels.',
      customDimensionInteger: 'Enter a whole number of pixels.',
      customDimensionArea:
        'Reduce the width or height to stay within {pixels, number} total pixels.',
      optionsTitle: 'Options',
      transparentBackground: 'Transparent background',
      transparentBackgroundHelp: 'Hide basemap',
      mapLegendTitle: 'Map Legend',
      mapLegendAdd: 'Add legend on map',
      chartsTitle: 'Charts',
      chartsAdd: 'Add charts on map',
      preparingPreview: 'Preparing the image preview. Download is unavailable until it is ready.'
    },
    exportVideo: {
      animation: 'Animation',
      settings: 'Settings'
    },
    exportData: {
      datasetTitle: 'Dataset',
      datasetSubtitle: 'Choose the datasets you want to export',
      allDatasets: 'All',
      dataTypeTitle: 'Data Type',
      dataTypeSubtitle: 'Choose the type of data you want to export',
      filterDataTitle: 'Filter Data',
      filterDataSubtitle: 'You can choose exporting original data or filtered data',
      filteredData: 'Filtered data',
      unfilteredData: 'Unfiltered Data',
      fileCount: '{fileCount} Files',
      rowCount: '{rowCount} Rows',
      tiledDatasetWarning: "* Export Data for Tiled datasets isn't supported"
    },
    dataTable: {
      addColumn: 'Add column',
      columnName: 'Column name',
      sqlExpression: 'SQL expression',
      sqlExpressionHelp:
        'Any DuckDB SQL expression that returns one value per row, for example price / area',
      calculating: 'Calculating...',
      show: 'Show',
      allData: 'All Data',
      filteredData: 'Filtered Data',
      sortColumn: 'Sort {column}',
      formatColumn: 'Format {column}',
      columnOptions: 'Options for {column}',
      sortedAscending: 'Sorted ascending',
      sortedDescending: 'Sorted descending',
      rowCount: '{rowCount, plural, one {# row} other {# rows}}'
    },
    deleteData: {
      warning: 'you are going to delete this dataset. It will affect {length} layers',
      syncedRangeReset:
        'Deleting this dataset will reset a synced numeric filter to the full remaining range.'
    },
    addStyle: {
      publishTitle:
        '2. If entered mapbox style url in step.1, publish your style at mapbox or provide access token. (Optional)',
      publishSubtitle1: 'You can create your own map style at',
      publishSubtitle2: 'and',
      publishSubtitle3: 'publish',
      publishSubtitle4: 'it.',
      publishSubtitle5: 'To use private style, paste your',
      publishSubtitle6: 'access token',
      publishSubtitle7:
        'here. *kepler.gl is a client-side application, data stays in your browser..',
      exampleToken: 'e.g. pk.abcdefg.xxxxxx',
      pasteTitle: '1. Paste style url',
      pasteSubtitle0: 'Style url can be a mapbox',
      pasteSubtitle1: 'What is a',
      pasteSubtitle2: 'style URL',
      pasteSubtitle3: 'or a style.json using the',
      pasteSubtitle4: 'Mapbox GL Style Spec',
      namingTitle: '3. Name your style'
    },
    shareMap: {
      title: 'Share Map',
      shareUriTitle: 'Share Map Url',
      shareUriSubtitle: 'Generate a map url to share with others',
      cloudTitle: 'Cloud storage',
      cloudSubtitle: 'Login and upload map data to your personal cloud storage',
      shareDisclaimer:
        'kepler.gl will save your map data to your personal cloud storage, only people with the URL can access your map and data. ' +
        'You can edit/delete the data file in your cloud account anytime.',
      gotoPage: 'Go to your Kepler.gl {currentProvider} page'
    },
    statusPanel: {
      mapUploading: 'Map Uploading',
      error: 'Error'
    },
    saveMap: {
      title: 'Cloud storage',
      subtitle: 'Login to save map to your personal cloud storage'
    },
    providerSelect: {
      disclaimer:
        'You sign in with your own account. Maps are stored in your personal cloud storage with the provider you choose, not on Kepler.gl.'
    },
    exportMap: {
      formatTitle: 'Map format',
      formatSubtitle: 'Choose an export format',
      formatHelpLabel: 'About HTML and JSON formats',
      formatHtmlHelp: 'A standalone interactive map you can open in a browser.',
      formatJsonHelp: 'Map data and configuration you can reopen in kepler.gl.',
      destinationTitle: 'Destination',
      localPMTilesNotice:
        'Local PMTiles files stay on your device. After opening the exported map, use Add Data → Upload to re-add the files with their original names.',
      mapDetailsTitle: 'Map details',
      nameTitle: 'Name',
      descriptionTitle: 'Description',
      appNameTitle: 'Application name',
      appNameColorTitle: 'Application name color',
      appWebsiteTitle: 'Website',
      appIconTitle: 'Icon URL',
      appIconHelpLabel: 'Icon requirements',
      appIconHelp:
        'Use a direct, publicly accessible HTTP(S) URL to an image, such as SVG or PNG. Icons fit within 22 × 15 px and keep their proportions. A transparent background is recommended. Leave blank for the default kepler.gl icon.',
      brandingPreviewTitle: 'Preview',
      includeApiKeysTitle: 'Layer API keys',
      includeApiKeys: 'Include layer API keys',
      includeApiKeysHelpLabel: 'About layer API keys',
      includeApiKeysSubtitle:
        'When unchecked, access tokens stored on layers are removed from the exported file.',
      exposedKeys:
        'These contain access keys that anyone with the exported file can read: {names}.',
      html: {
        selection: 'Export your map into an interactive html file.',
        localPMTilesEditMode: 'Choose “{mode}” before exporting to enable uploads in the HTML map.',
        tokenTitle: 'Mapbox access token',
        tokenSubtitle: 'Use your own Mapbox access token in the html (optional)',
        tokenPlaceholder: 'Paste your Mapbox access token',
        tokenMisuseWarning:
          '* If you do not provide your own token, the map may fail to display at any time when we replace ours to avoid misuse. ',
        tokenSecurityWarning:
          '* Warning: your Mapbox token will be embedded in the exported HTML file. Anyone with access to this file can see and use your token. Use a scoped token with URL restrictions when possible. ',
        tokenSharedNotice:
          'If this map uses Mapbox and you do not provide your own token, it may stop displaying when the shared token changes.',
        tokenEmbeddedNotice:
          'Your Mapbox token will be visible to anyone with the exported HTML. Use a scoped token with URL restrictions.',
        tokenDisclaimer: 'You can change the Mapbox token later using the following instructions: ',
        tokenUpdate: 'Learn how to update the token.',
        modeTitle: 'Map mode',
        modeSubtitle1: 'Choose what viewers can do.',
        modeSubtitle2: 'Learn more',
        modeHelpLabel: 'About map modes',
        modeReadHelp: 'Hides editing controls; viewers can still explore the map.',
        modeEditHelp: 'Shows editing controls so viewers can change the map.',
        modeDescription: 'Allow users to {mode} the map',
        read: 'View only',
        edit: 'View and edit'
      },
      publish: {
        title: 'Publish to the web',
        subtitle: 'Create a public page on your own account.',
        helpLabel: 'About publishing',
        howTitle: 'How it works',
        howHelp:
          'Sign in to a hosting service, such as Hugging Face. Your browser sends the page straight to your account there, where anyone can open it; kepler.gl does not keep a copy.',
        whatTitle: 'What is published',
        whatHelp:
          'The same interactive page as the HTML export: all loaded data, including rows hidden by filters, with the layers, map settings, name and description. Remote files that are linked to the map are published as links.',
        keysTitle: 'Access keys',
        keysHelp:
          'The page also contains your own Mapbox token if you enter one, tokens of custom map styles, and any keys inside tileset, file or map style addresses. “Include layer API keys” only controls tokens entered separately for 3D tiles.',
        afterTitle: 'After publishing',
        afterHelp:
          'You can find the page later in your hosting account (on Hugging Face, under your Spaces). Changes to the map do not appear on the page until you publish again. Replaced versions may stay in the history of the page. To remove the data completely, delete the page from your hosting account.',
        warning:
          'Anyone can open the published page and read all of its map data, including any Mapbox token or layer API keys in the export.',
        tokenRequired:
          'This map uses a Mapbox basemap. Enter your own Mapbox access token above to publish it.',
        exposedKeys: 'These contain access keys that will be public: {names}.',
        publish: 'Publish',
        conflict:
          'You already have a page with this name. Replace it, or change the file name to publish a separate page.',
        replace: 'Replace page',
        published: 'Your map is published',
        manage: 'Manage page'
      },
      json: {
        configTitle: 'Map Config',
        configDisclaimer:
          'Map config will be included in the Json file. If you are using kepler.gl in your own app. You can copy this config and pass it to ',
        selection:
          'Export current map data and config into a single Json file. You can later open the same map by uploading this file to kepler.gl.',
        disclaimer:
          '* Map config is coupled with loaded datasets. ‘dataId’ is used to bind layers, filters, and tooltips to a specific dataset. ' +
          'When passing this config to addDataToMap, make sure the dataset id matches the dataId/s in this config.'
      }
    },
    loadingDialog: {
      loading: 'Loading...'
    },
    replaceDataset: {
      removeOriginal: 'Remove {datasetName}',
      removeOriginalHint:
        'Layers and filters move to the new dataset. The original dataset is removed from the map.'
    },
    loadData: {
      upload: 'Load Files',
      tileset: 'Tileset',
      pasteData: 'Paste',
      pasteLabel: 'Paste data',
      pasteHelp:
        'Supported formats: <strong>GeoJSON</strong>, <strong>CSV</strong> with headers, and <strong>H3 cell IDs</strong> separated by commas or whitespace.',
      pasteHelpWithoutH3:
        'Supported formats: <strong>GeoJSON</strong> and <strong>CSV</strong> with headers.',
      pasteCsvLabel: 'Pasted CSV',
      pasteGeojsonLabel: 'Pasted GeoJSON',
      pasteInvalidCsv: 'Enter CSV with column headers and at least one data row.',
      pasteInvalidGeojson: 'Enter valid GeoJSON with at least one geometry.',
      pasteH3Unavailable: 'H3 cell ID lists are not enabled in this app.',
      h3Label: 'H3 cell IDs',
      h3Invalid:
        '{count, plural, one {# invalid H3 cell ID} other {# invalid H3 cell IDs}}: {examples}',
      pasteTooLong: 'Paste at most {limit, number} characters at a time.',
      storageShort: 'From Storage',
      storage: 'Load from Storage',
      autoCreateLayers: 'Auto create layers',
      autoCreateLayersInfo:
        'kepler.gl will auto detect layers if the column names in your file follow certain naming conventions.',
      processingLayers: 'Processing data for layers',
      readyToAdd: 'Ready to add',
      copyError: 'Copy error',
      copied: 'Copied'
    },
    tripInfo: {
      title: 'Create trips from GeoJson',
      titleTable: 'Create trips from a list of points',
      description1: `To animate the path, the GeoJSON data needs to contain \`LineString\` in its feature geometry, and the coordinates in the LineString need to have 4 elements in the formats of
${'```json'}
[longitude, latitude, altitude, timestamp]
${'```'}
The 4th element is a timestamp. Valid timestamp formats include unix in seconds such as \`1564184363\` or in milliseconds such as \`1564184363000\`.`,
      descriptionTable1:
        'Trips can be created by joining a list of points from latitude and longitude, sort by timestamps and group by unique ids.',
      example: 'Example GeoJSON',
      exampleTable: 'Example Csv'
    },
    polygonInfo: {
      title: 'Create polygon layer from GeoJSON feature',
      titleTable: 'Create path from points',
      description: `Polygon can be created from
__1 .A GeoJSON Feature Collection__
__2. A Csv contains geometry column__

### 1. Create polygon from GeoJSON file

When upload a GeoJSON file contains FeatureCollection, a polygon layer will be auto-created

Example GeoJSON
${'```json'}
{
  "type": "FeatureCollection",
  "features": [{
      "type": "Feature",
      "geometry": {
          "type": "Point",
          "coordinates": [102.0, 0.5]
      },
      "properties": {
          "prop0": "value0"
      }
  }, {
      "type": "Feature",
      "geometry": {
          "type": "LineString",
          "coordinates": [
              [102.0, 0.0],
              [103.0, 1.0],
              [104.0, 0.0],
              [105.0, 1.0]
          ]
      },
      "properties": {
        "prop0": "value0"
      }
  }]
}
${'```'}

### 2. Create polygon from a Geometry column in Csv table
Geometries (Polygons, Points, LineStrings etc) can be embedded into CSV as a \`GeoJSON\` or \`WKT\` formatted string.

#### 2.1 \`GeoJSON\` string
Example data.csv with \`GeoJSON\` string
${'```txt'}
id,_geojson
1,"{""type"":""Polygon"",""coordinates"":[[[-74.158491,40.835947],[-74.157914,40.83902]]]}"
${'```'}

#### 2.2 \`WKT\` string
Example data.csv with \`WKT\` string
[The Well-Known Text (WKT)](https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format) representation of geometry values is designed for exchanging geometry data in ASCII form.

Example data.csv with WKT
${'```txt'}
id,_geojson
1,"POLYGON((0 0,10 0,10 10,0 10,0 0),(5 5,7 5,7 7,5 7, 5 5))"
${'```'}
`,
      descriptionTable: `Paths can be created by joining a list of points from latitude and longitude, sort by an index field (e.g. timestamp) and group by unique ids.

  ### Layer columns:
  - **id**: - *required*&nbsp;- A \`id\` column is used to group by points. Points with the same id will be joined into a single path.
  - **lat**: - *required*&nbsp;- The latitude of the point
  - **lon**: - *required*&nbsp;- The longitude of the point
  - **alt**: - *optional*&nbsp;- The altitude of the point
  - **sort by**: - *optional*&nbsp;- A \`sort by\` column is used to sort the points, if not specified, points will be sorted by row index.
`,
      exampleTable: 'Example CSV'
    },
    iconInfo: {
      title: 'How to draw icons',
      description1:
        'In your csv, create a column, put the name of the icon you want to draw in it. You can leave the cell empty if you do not want the icon to show for some points. When the column is named',
      code: 'icon',
      description2: ' kepler.gl will automatically create a icon layer for you.',
      example: 'Example:',
      icons: 'Icons'
    },
    storageMapViewer: {
      lastModified: 'Last modified {lastUpdated} ago',
      back: 'Back'
    },
    overwriteMap: {
      title: 'Saving map...',
      alreadyExists: 'already exists in your {mapSaved}. Would you like to overwrite it?'
    },
    loadStorageMap: {
      back: 'Back',
      goToPage: 'Go to your Kepler.gl {displayName} page',
      storageMaps: 'Storage / Maps',
      noSavedMaps: 'No saved maps yet',
      searchMaps: 'Search saved maps by title',
      noMatchingMaps: 'No saved maps match your search',
      foursquareStorageMessage:
        'Only maps saved with Kepler.gl > Save > Foursquare Storage option are shown here'
    }
  },
  header: {
    visibleLayers: 'Visible layers',
    layerLegend: 'Legend',
    annotations: 'Annotations',
    charts: 'Charts'
  },
  interactions: {
    tooltip: 'Tooltip',
    brush: 'Brush',
    coordinate: 'Coordinates',
    annotation: 'Annotations',
    addAnnotation: 'Add Annotation',
    measureDistance: 'Measure Distance',
    showAnnotations: 'Show Annotations',
    hideAnnotations: 'Hide Annotations',
    copyCoordinate: 'Copy coordinates',
    coordinateCopied: 'Copied',
    locationInfo: 'Location info',
    locationInfoLoading: 'Looking up location…',
    locationInfoEmpty: 'No location found',
    locationInfoError: 'Lookup failed. Try again',
    copyLocation: 'Copy location',
    geocoder: 'Geocoder',
    mapInfo: 'Map info',
    additionalAttributions: 'Additional attribution',
    attributionLabel: 'Credit label',
    attributionDetails: 'URL or extra info (optional)',
    addAttribution: 'Add attribution',
    editAttribution: 'Edit {title}',
    removeAttribution: 'Remove {title}',
    mapInfoHint: 'Name and description are shown in a card on the right side of the map.',
    mapInfoName: 'Name',
    mapInfoDescription: 'Description',
    mapInfoDescriptionHelp: 'Add a link with [label](https://example.com).',
    legend: 'Legend',
    legendHint: 'Choose which layers appear in the map legend. Layers stay on the map.',
    legendEmpty: 'Add a layer to choose what appears in the legend.',
    legendHiddenByGroup: 'Hidden because a group is excluded from the legend',
    legendHighlightRanges: 'Highlight selected range',
    legendFadeOtherLayers: 'Also fade other layers',
    legendHideInvisible: 'Hide hidden layers in legend',
    legendAllLayers: 'All Layers',
    fadeOnZoom: 'Fade on zoom',
    fadeOnZoomHint: 'Set a zoom range to fade layers and annotations.',
    fadeOnZoomAdd: 'Add controller',
    fadeOnZoomLayers: 'Layers and annotations',
    fadeOnZoomAppear: 'Appear',
    fadeOnZoomFullStart: 'Full start',
    fadeOnZoomFullEnd: 'Full end',
    fadeOnZoomDisappear: 'Disappear',
    fadeOnZoomDelete: 'Remove controller'
  },
  camera: {
    enableBookmarks: 'Enable bookmarks',
    copyCoordinates: 'Copy coordinates',
    copiedCoordinates: 'Coordinates copied',
    copyFailed: 'Could not copy coordinates',
    animation: 'Camera animation',
    animationAndBookmarks: 'Animation & Bookmarks',
    animationHint: 'Animate the map between saved views.',
    enableAnimation: 'Enable camera animation',
    stop: 'Stop',
    stopName: 'Stop name',
    stopTrack: 'Animation stops',
    holdSegment: 'Hold',
    travelSegment: 'Travel',
    pickCurrentLocation: 'Pick current location',
    currentView: 'Current view',
    addStop: 'Add stop',
    endOfTour: 'End of tour',
    hold: 'Hold (s)',
    travel: 'Travel to next (s)',
    travelToFirst: 'Travel to first (s)',
    loop: 'Loop back to first stop',
    duplicate: 'Duplicate',
    goToStop: 'Go to stop',
    scrub: 'Camera tour time',
    elapsed: 'Elapsed time',
    duration: 'Tour duration',
    pause: 'Pause',
    play: 'Play',
    restart: 'Restart',
    bookmarks: 'Bookmarks',
    bookmark: 'Bookmark',
    bookmarkName: 'Bookmark name',
    reorderBookmark: 'Reorder bookmark',
    captureBookmark: 'Add Bookmark',
    bookmarksHint: 'Save views to revisit later.',
    singleMap: 'Use a single 2D or 3D map to edit camera views.',
    goTo: 'Go to',
    updateView: 'Update view',
    up: 'Up',
    down: 'Down',
    delete: 'Delete'
  },
  layerBlending: {
    title: 'Layer Blending',
    additive: 'additive',
    normal: 'normal',
    subtractive: 'subtractive'
  },
  overlayBlending: {
    title: 'Map overlay blending',
    description: 'Blend layers with the base map so that both are visible.',
    screen: 'dark base map',
    normal: 'normal',
    darken: 'light base map'
  },
  columns: {
    title: 'Columns',
    lat: 'lat',
    lng: 'lng',
    altitude: 'altitude',
    alt: 'altitude',
    id: 'id',
    timestamp: 'time',
    icon: 'icon',
    angle: 'angle (degrees)',
    geojson: 'geojson',
    geoarrow: 'geoarrow',
    geoarrow0: 'geoarrow source',
    geoarrow1: 'geoarrow target',
    token: 'token',
    sortBy: 'sort by',
    neighbors: 'neighbors',
    arc: {
      lat0: 'source lat or hex id',
      lng0: 'source lng or hex id',
      lat1: 'target lat or hex id',
      lng1: 'target lng or hex id'
    },
    line: {
      alt0: 'source altitude',
      alt1: 'target altitude'
    },
    grid: {
      worldUnitSize: 'Grid Size (km)'
    },
    hexagon: {
      worldUnitSize: 'Hexagon Radius (km)'
    },
    contour: {
      lat: 'Latitude',
      lng: 'Longitude',
      value: 'Value',
      weight: 'Weight',
      density: 'Point count'
    },
    hex_id: 'hex id',
    flowField: {
      u: 'U (Eastward)',
      v: 'V (Northward)',
      speed: 'Speed',
      direction: 'Direction (From)'
    },
    flow: {
      source: {
        lat: 'source lat',
        lng: 'source lng',
        name: 'source name',
        h3: 'source H3'
      },
      target: {
        lat: 'target lat',
        lng: 'target lng',
        name: 'target name',
        h3: 'target H3'
      },
      count: 'count'
    }
  },
  color: {
    customPalette: 'Custom Palette',
    hexColors: 'Hex colors',
    hexColorsInvalid: 'Enter six-digit hex colors separated by commas or spaces.',
    hexColorsCount: 'Enter between 2 and {max} colors.',
    hexColorsMatch: 'Enter {count} colors to match the existing color bands.',
    hexColorsLabelConflict:
      'Keep bands with custom legend labels and use distinct colors for them.',
    steps: 'Steps',
    type: 'Type',
    colorBlindSafe: 'Colorblind Safe',
    reversed: 'Reversed',
    disableStepReason: `Can't change number of steps with custom color breaks, use custom palette to edit steps`,
    preset: 'Preset Colors',
    picker: 'Color Picker'
  },
  scale: {
    colorScale: 'Color Scale',
    sizeScale: 'Size Scale',
    strokeScale: 'Stroke Scale',
    strokeColorScale: 'Stroke Color Scale',
    fillPatternScale: 'Pattern Scale',
    scale: 'Scale'
  },
  fileUploader: {
    message: 'Drag & Drop Your File(s) Here',
    chromeMessage:
      '*Files are parsed in your browser. Large files can run out of memory; use a tileset for very large datasets.',
    disclaimer:
      '*kepler.gl is a client-side application with no server backend. Data lives only on your machine/browser. ' +
      'No information or map data is sent to any server.',
    configUploadMessage:
      'Upload a supported file or saved map **Json**. Read more about [**supported file formats**]',
    replaceUploadMessage: 'Upload a supported file. Read more about [**supported file formats**]',
    browseFiles: 'browse your files',
    uploading: 'Uploading',
    downloading: 'Downloading',
    fileNotSupported: 'File {errorFiles} is not supported.',
    or: 'or',
    dropMessage: 'Drag & Drop Your File(s) Here, {browse}, or',
    toAdd: 'To add to map',
    includeDataset: 'Include {name}',
    largeDataset: 'Large',
    largeDatasetWarning:
      'This dataset is large. It can run out of memory, layer creation can take a long time, and rendering can be laggy.',
    columnTypes: 'Column types',
    changeColumnTypes: 'Change column types of {name}',
    applyColumnTypes: 'Apply',
    unconvertedValues:
      '{count, plural, one {# value doesn’t fit its column type and will be empty} other {# values don’t fit their column type and will be empty}}',
    readyToAdd: '{size} - Ready to add file to map',
    readyToAddNoSize: 'Ready to add file to map',
    loadingProgress: 'Loading ({loaded} / {total})',
    loading: 'Loading...',
    unableToLoad: 'Unable to load file',
    unsupported: 'Unsupported file type or format',
    addImageSeparately: 'Drop images one at a time to add them as a bitmap',
    addFilesBeforeImage: 'Add the other files first, then drop this image on its own',
    urlPlaceholder: 'Enter your dataset URL',
    fetch: 'Fetch',
    addUrl: 'Add',
    format: 'Format',
    formatAuto: 'Auto',
    cors: 'The URL must allow [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS).'
  },
  tilesetSetup: {
    header: 'Setup Vector Tiles',
    rasterTileHeader: 'Setup Raster Tiles',
    addTilesetText: 'Add Tileset'
  },
  geocoder: {
    title: 'Enter an address or coordinates, ex 37.79,-122.40',
    limitSearch: 'Limit Search to Viewport',
    showLocationInfo: 'Location Info in Map Menu',
    pinColor: 'Pin Color',
    focusMode: 'Result Focus',
    focusModes: {
      fitBounds: 'Fit result area',
      centerPin: 'Center on pin'
    }
  },
  fieldSelector: {
    reorderField: 'Reorder {field}',
    clearAll: 'Clear All',
    formatting: 'Formatting'
  },
  compare: {
    modeLabel: 'Comparison Mode',
    typeLabel: 'Comparison Type',
    types: {
      absolute: 'Absolute',
      relative: 'Relative'
    }
  },
  mapAttribution: {
    sourceCredits: 'Source credits'
  },
  mapPopover: {
    primary: 'Primary',
    editValues: 'Edit values',
    invalidValue: 'Enter a valid value ({type})',
    bandValues: 'Band values',
    rgbaChannels: 'RGBA channels',
    reportedValues: 'Reported values',
    variableOverTime: '{variable} over time',
    loadingSeries: 'Loading time series…',
    partialSeries: 'Showing {count, number} of {total, number} time steps around the current time.',
    emptySeries: 'No data at this location.',
    failedSeries: 'Could not load the time series.',
    variableByDimension: '{variable} by {dimension}',
    partialProfile: 'Showing {count, number} of {total, number} levels around the current level.',
    loadingProfile: 'Loading profile…',
    failedProfile: 'Could not load the profile.'
  },
  density: 'density',
  'Bug Report': 'Bug Report',
  'User Guide': 'User Guide',
  Save: 'Save',
  Share: 'Share',
  mapLegend: {
    min: 'Min',
    max: 'Max',
    layers: {
      contour: {
        levels: 'Contour levels'
      },
      line: {
        singleColor: {
          sourceColor: 'Source',
          targetColor: 'Target'
        }
      },
      arc: {
        singleColor: {
          sourceColor: 'Source',
          targetColor: 'Target'
        }
      },
      default: {
        singleColor: {
          color: 'Fill color',
          strokeColor: 'Outline'
        }
      }
    }
  },
  flow: {
    tooltip: {
      location: {
        name: 'Name',
        incomingCount: 'Incoming',
        outgoingCount: 'Outgoing',
        internalCount: 'Internal'
      },
      flow: {
        sourceName: 'Origin',
        targetName: 'Destination',
        count: 'Count'
      }
    }
  },
  jsonEditor: {
    apply: 'Apply',
    format: 'Format',
    reset: 'Reset',
    configApplied: 'Config applied',
    applyFailed: "Couldn't apply config",
    textarea: 'JSON configuration'
  }
};
