// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {DEFAULT_GLOBE_CONFIG} from '@kepler.gl/constants';

import {
  SceneData,
  TRIP_START,
  a5Cells,
  createBitmapUrl,
  createModelUrl,
  fewPoints,
  fewPointsWithEmptyValues,
  flows,
  geohashCells,
  globeH3Cells,
  globePoints,
  globePointsWithEmptyValues,
  globePolygons,
  h3Cells,
  h3CellsWithEmptyValues,
  mixedGeometries,
  points,
  polygons,
  s2Cells,
  threePlaces,
  trips,
  windGrid
} from './fixtures';

export type SceneLayer = {
  type: string;
  columns?: Record<string, string>;
  visConfig?: Record<string, unknown>;
  /** Saved visual channels: `{colorField: {name, type}, colorScale}` */
  channels?: Record<string, unknown>;
  /** Other saved layer config, such as `columnMode` or `textLabel` */
  config?: Record<string, unknown>;
};

/** Saved filter of the scene's dataset. */
export type SceneFilter = {
  type: string;
  value: unknown;
  /** Field names */
  name?: string[];
  /** Polygon filters: the layers to filter, `layer-<index>` */
  layerId?: string[];
};

/** One map in the screenshot. */
export type Variant = {
  label: string;
  data?: SceneData;
  /** Dataset info and metadata, for datasets without rows */
  dataset?: {type: string; metadata: Record<string, unknown>};
  layers: SceneLayer[];
  filters?: SceneFilter[];
  mapState?: Record<string, unknown>;
  visState?: Record<string, unknown>;
  /** Stops the animation clock of deck.gl at this time, for layers that never stop moving. */
  timeSeconds?: number;
};

const COLOR_RANGE = {
  name: 'visual',
  type: 'sequential',
  category: 'Custom',
  colors: ['#2c105c', '#711f81', '#b63679', '#ee605e', '#fdae78', '#fcfdbf']
};
const STROKE_RANGE = {
  name: 'visual-stroke',
  type: 'sequential',
  category: 'Custom',
  colors: ['#00939c', '#85c4c8', '#feeee8', '#ec9370', '#c22e00']
};
// Uneven breaks and groups, so that they differ from the ones of the other scales.
const CUSTOM_BREAKS_RANGE = {
  name: 'visual-breaks',
  type: 'custom',
  category: 'Custom',
  colors: ['#2c105c', '#b63679', '#fdae78', '#00939c'],
  colorMap: [
    [15, '#2c105c'],
    [30, '#b63679'],
    [75, '#fdae78'],
    [null, '#00939c']
  ]
};
const CUSTOM_CATEGORIES_RANGE = {
  name: 'visual-categories',
  type: 'customOrdinal',
  category: 'Custom',
  colors: ['#00939c', '#fcfdbf', '#c22e00'],
  colorMap: [
    ['delta', '#00939c'],
    [['alpha', 'gamma'], '#fcfdbf'],
    ['beta', '#c22e00']
  ]
};

const VALUE = {name: 'value', type: 'real'};
const HEIGHT = {name: 'height', type: 'real'};
const CATEGORY = {name: 'category', type: 'string'};

const TILTED = {pitch: 50, bearing: 24, dragRotate: true};
const LAT_LNG = {lat: 'lat', lng: 'lng'};
const LAT_LNG_PAIR = {lat0: 'lat', lng0: 'lng', lat1: 'lat2', lng1: 'lng2'};

// The data of the globe scenes goes around the planet, so that a map always has something on the
// far side that must stay hidden. No basemap: its tiles come from the network.
const createGlobe = (config: Partial<typeof DEFAULT_GLOBE_CONFIG> = {}) => ({
  longitude: 60,
  latitude: 25,
  zoom: 0.6,
  globe: {
    enabled: true,
    config: {...DEFAULT_GLOBE_CONFIG, basemap: false, surfaceColor: [30, 40, 60], ...config}
  }
});
const GLOBE = createGlobe();
const GLOBE_NO_ATMOSPHERE = createGlobe({atmosphere: false, terminator: false});

const byValue = {colorField: VALUE, colorScale: 'quantile'};
const byCategory = {colorField: CATEGORY, colorScale: 'ordinal'};
const byJenks = {colorField: VALUE, colorScale: 'jenks'};
const byCustomBreaks = {colorField: VALUE, colorScale: 'custom'};
const byCustomCategories = {colorField: CATEGORY, colorScale: 'customOrdinal'};

// Most layers apply range and time filters on the GPU. Category and polygon filters run on the CPU.
const VALUE_FILTER: SceneFilter = {name: ['value'], type: 'range', value: [20, 70]};
const CATEGORY_FILTER: SceneFilter = {
  name: ['category'],
  type: 'multiSelect',
  value: ['alpha', 'gamma']
};
const TIME_FILTER: SceneFilter = {
  name: ['time'],
  type: 'timeRange',
  value: [(TRIP_START + 40 * 60) * 1000, (TRIP_START + 90 * 60) * 1000]
};
const POLYGON_FILTER: SceneFilter = {
  type: 'polygon',
  // The other layers of the map must keep all their rows.
  layerId: ['layer-0', 'layer-1'],
  value: {
    id: 'filter-area',
    type: 'Feature',
    properties: {isVisible: true},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-122.44, 37.75],
          [-122.38, 37.74],
          [-122.4, 37.8],
          [-122.44, 37.75]
        ]
      ]
    }
  }
};

const createTextLabel = (label: Record<string, unknown>) => [
  {
    field: CATEGORY,
    color: [255, 255, 255],
    size: 14,
    offset: [0, 0],
    anchor: 'start',
    alignment: 'center',
    outlineWidth: 0,
    outlineColor: [200, 0, 0, 255],
    background: false,
    backgroundColor: [0, 0, 120, 255],
    ...label
  }
];

const customModel = {scenegraph: 'custom', scenegraphCustomModelUrl: createModelUrl()};

/** Builds a scene whose variants all use the same layer type, data and columns. */
function createVariants(
  type: string,
  defaults: Pick<Variant, 'data' | 'dataset' | 'mapState'> & {
    columns?: Record<string, string>;
    config?: Record<string, unknown>;
  },
  variants: Record<string, Omit<SceneLayer, 'type'> & Omit<Partial<Variant>, 'layers' | 'label'>>
): Variant[] {
  return Object.entries(variants).map(
    ([label, {columns, visConfig, channels, config, ...variant}]) => ({
      label,
      data: defaults.data,
      dataset: defaults.dataset,
      mapState: defaults.mapState,
      ...variant,
      layers: [
        {
          type,
          columns: columns ?? defaults.columns,
          visConfig: {colorRange: COLOR_RANGE, ...visConfig},
          channels,
          config: {...defaults.config, ...config}
        }
      ]
    })
  );
}

// S2, A5 and geohash layers share their options.
const createCellVariants = (type: string, data: SceneData) =>
  createVariants(
    type,
    {data, columns: {token: 'id'}},
    {
      'fill by value': {channels: byValue},
      'stroke only, range filter': {
        filters: [VALUE_FILTER],
        visConfig: {filled: false, thickness: 2, strokeColorRange: STROKE_RANGE},
        channels: {strokeColorField: VALUE, strokeColorScale: 'quantile'}
      },
      '3D by height': {
        visConfig: {enable3d: true, elevationScale: 5},
        channels: {...byValue, heightField: HEIGHT, heightScale: 'linear'},
        mapState: TILTED
      }
    }
  );

// Grid and hexagon layers share their options.
const createAggregationVariants = (type: string) =>
  createVariants(
    type,
    {data: points, columns: LAT_LNG},
    {
      'point count': {},
      'average value, coverage 0.7': {
        visConfig: {coverage: 0.7, colorAggregation: 'average'},
        channels: {colorField: VALUE, colorScale: 'quantize'}
      },
      '3D by maximum height': {
        visConfig: {enable3d: true, elevationScale: 5, sizeAggregation: 'maximum'},
        channels: {...byValue, sizeField: HEIGHT, sizeScale: 'linear'},
        mapState: TILTED
      },
      'point count, range filter': {filters: [VALUE_FILTER]},
      'average value, jenks': {
        visConfig: {colorAggregation: 'average'},
        channels: byJenks
      },
      'average value, custom breaks': {
        visConfig: {colorAggregation: 'average', colorRange: CUSTOM_BREAKS_RANGE},
        channels: byCustomBreaks
      }
    }
  );

const globePointLayer = (label: Record<string, unknown> = {}): SceneLayer => ({
  type: 'point',
  columns: LAT_LNG,
  visConfig: {colorRange: COLOR_RANGE, radius: 30},
  channels: byCategory,
  config: {textLabel: createTextLabel(label)}
});
const globeArcLayer: SceneLayer = {
  type: 'arc',
  columns: LAT_LNG_PAIR,
  visConfig: {targetColor: [255, 90, 0], thickness: 2}
};
const globeLineLayer: SceneLayer = {...globeArcLayer, type: 'line'};
const globeHexagonLayer: SceneLayer = {
  type: 'hexagon',
  columns: LAT_LNG,
  visConfig: {
    colorRange: COLOR_RANGE,
    worldUnitSize: 800,
    enable3d: true,
    elevationScale: 30
  },
  channels: {...byValue, sizeField: HEIGHT, sizeScale: 'linear'},
  config: {
    textLabel: createTextLabel({
      field: {name: 'pointCount', type: 'integer'},
      anchor: 'middle',
      // The counts are on the ground: move them out of the columns.
      offset: [0, 18]
    })
  }
};
const globeH3Layer: SceneLayer = {
  type: 'hexagonId',
  columns: {hex_id: 'id'},
  visConfig: {colorRange: COLOR_RANGE},
  channels: byValue
};
const globePolygonLayer: SceneLayer = {
  type: 'geojson',
  columns: {geojson: '_geojson'},
  visConfig: {
    colorRange: COLOR_RANGE,
    filled: true,
    thickness: 1,
    strokeColor: [255, 255, 255]
  },
  channels: byValue
};

const globeEditor = {
  visible: true,
  // One polygon in front, one across the edge of the globe and one on the far side.
  features: [
    [40, 5],
    [130, 10],
    [-130, -30]
  ].map(([west, south], i) => ({
    id: `drawn-${i}`,
    type: 'Feature',
    properties: {isVisible: true},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [west + 40, south],
          [west + 40, south + 40],
          [west, south + 40],
          [west, south]
        ]
      ]
    }
  }))
};

/** One map with an emitter layer for each effect, from left to right. */
const createEmitterVariant = (
  label: string,
  timeSeconds: number,
  effects: Record<string, Record<string, unknown>>
): Variant => ({
  label,
  data: threePlaces,
  mapState: {pitch: 60, dragRotate: true},
  timeSeconds,
  layers: Object.entries(effects).map(([effect, {color, ...visConfig}], i) => ({
    type: 'emitter',
    columns: {lat: `lat${i}`, lng: `lng${i}`},
    visConfig: {effect, emissionHeight: 4000, windStrength: 0.2, ...visConfig},
    config: {color: color ?? [205, 198, 194]}
  }))
});

/**
 * The scenes are also built with the library of the base commit, so they cannot import anything
 * that a pull request adds to it.
 *
 * One screenshot per key, one map per variant. Each map can take two WebGL contexts and
 * Chrome keeps 16 per page, so a scene can have up to 6 variants.
 */
export const createScenes = (): Record<string, Variant[]> => ({
  point: createVariants(
    'point',
    {data: points, columns: LAT_LNG},
    {
      'single color': {visConfig: {radius: 14}},
      'color and size by value': {
        visConfig: {radiusRange: [2, 30]},
        channels: {...byValue, sizeField: VALUE, sizeScale: 'sqrt'}
      },
      'category, outline': {
        visConfig: {
          outline: true,
          filled: true,
          radius: 24,
          thickness: 2,
          strokeColor: [255, 255, 255]
        },
        channels: byCategory
      },
      'stroke only': {
        visConfig: {
          outline: true,
          filled: false,
          radius: 22,
          thickness: 3,
          strokeColorRange: STROKE_RANGE
        },
        channels: {strokeColorField: VALUE, strokeColorScale: 'quantile'}
      },
      'radius in meters': {
        visConfig: {fixedRadius: true, opacity: 0.4},
        channels: {sizeField: HEIGHT, sizeScale: 'linear'}
      },
      'text labels, range filter': {
        data: fewPoints,
        filters: [VALUE_FILTER],
        visConfig: {radius: 12},
        config: {
          textLabel: createTextLabel({outlineWidth: 1, background: true})
        }
      }
    }
  ),
  arc: createVariants(
    'arc',
    {data: fewPoints, columns: LAT_LNG_PAIR, mapState: TILTED},
    {
      'source and target color': {visConfig: {targetColor: [255, 90, 0], thickness: 3}},
      'color and width by value': {
        visConfig: {sizeRange: [1, 10]},
        channels: {...byValue, sizeField: VALUE, sizeScale: 'linear'}
      },
      'arrows, faded source': {
        visConfig: {targetArrowEnabled: true, sourceOpacity: 0.1, thickness: 3}
      },
      'arrows, range filter': {
        filters: [VALUE_FILTER],
        visConfig: {targetArrowEnabled: true, thickness: 3}
      },
      'jenks color, log width': {
        visConfig: {sizeRange: [1, 10]},
        channels: {...byJenks, sizeField: VALUE, sizeScale: 'log'}
      },
      'empty values': {
        data: fewPointsWithEmptyValues,
        visConfig: {sizeRange: [2, 10]},
        channels: {...byValue, sizeField: VALUE, sizeScale: 'linear'}
      }
    }
  ),
  line: createVariants(
    'line',
    {data: fewPoints, columns: LAT_LNG_PAIR},
    {
      'source and target color': {visConfig: {targetColor: [255, 90, 0], thickness: 3}},
      'color and width by value': {
        visConfig: {sizeRange: [1, 10]},
        channels: {...byValue, sizeField: VALUE, sizeScale: 'linear'}
      },
      'arrows, faded source': {
        visConfig: {targetArrowEnabled: true, sourceOpacity: 0.1, thickness: 3}
      },
      'arrows, category filter': {
        filters: [CATEGORY_FILTER],
        visConfig: {targetArrowEnabled: true, thickness: 3}
      },
      'custom breaks': {
        visConfig: {thickness: 4, colorRange: CUSTOM_BREAKS_RANGE},
        channels: byCustomBreaks
      },
      'custom categories': {
        visConfig: {thickness: 4, colorRange: CUSTOM_CATEGORIES_RANGE},
        channels: byCustomCategories
      }
    }
  ),
  grid: createAggregationVariants('grid'),
  hexagon: createAggregationVariants('hexagon'),
  geojson: createVariants(
    'geojson',
    {data: polygons, columns: {geojson: '_geojson'}},
    {
      'fill and stroke': {
        visConfig: {filled: true, thickness: 1, strokeColor: [255, 255, 255]},
        channels: byValue
      },
      'points, lines and polygons': {
        data: mixedGeometries,
        visConfig: {filled: true, thickness: 1.5, radius: 20},
        channels: byCategory
      },
      'stroke by value, dashed lines, range filter': {
        data: mixedGeometries,
        filters: [VALUE_FILTER],
        visConfig: {dashedLines: true, thickness: 1.5, strokeColorRange: STROKE_RANGE},
        channels: {strokeColorField: VALUE, strokeColorScale: 'quantile'}
      },
      'pattern by category': {
        visConfig: {filled: true, fillPattern: 'crossHatch', fillPatternBackground: true},
        channels: {fillPatternField: CATEGORY, fillPatternScale: 'ordinal'}
      },
      '3D by height': {
        visConfig: {filled: true, enable3d: true, elevationScale: 5},
        channels: {...byValue, heightField: HEIGHT, heightScale: 'linear'},
        mapState: TILTED
      },
      // No wireframe variant: its edge colors differ a little from run to run.
      'raised above the ground': {
        visConfig: {filled: true, elevationOffset: 400},
        channels: byValue,
        mapState: TILTED
      }
    }
  ),
  cluster: createVariants(
    'cluster',
    {data: points, columns: LAT_LNG},
    {
      'point count': {},
      'maximum value, small radius': {
        visConfig: {clusterRadius: 15, radiusRange: [4, 20], colorAggregation: 'maximum'},
        channels: byValue
      },
      'point count, range filter': {filters: [VALUE_FILTER]}
    }
  ),
  donut: createVariants(
    'donut',
    {data: points, columns: LAT_LNG},
    {
      clustered: {
        visConfig: {composition: {categories: [{field: 'bikes'}, {field: 'cars'}]}}
      },
      'totals, custom colors': {
        visConfig: {
          radius: 35,
          clusterRadius: 120,
          showTotal: true,
          composition: {
            categories: [
              {field: 'bikes', color: [255, 90, 0]},
              {field: 'cars', color: [0, 180, 200]}
            ]
          }
        }
      },
      'clustered, range filter': {
        filters: [VALUE_FILTER],
        visConfig: {composition: {categories: [{field: 'bikes'}, {field: 'cars'}]}}
      }
    }
  ),
  icon: createVariants(
    'icon',
    {data: fewPoints, columns: {...LAT_LNG, icon: 'icon'}},
    {
      'single color': {visConfig: {radius: 30}},
      'color and size by value': {
        visConfig: {radiusRange: [10, 50]},
        channels: {...byValue, sizeField: VALUE, sizeScale: 'linear'}
      },
      'rotated by angle': {
        columns: {...LAT_LNG, icon: 'icon', angle: 'angle'},
        visConfig: {radius: 30},
        channels: byCategory
      },
      'range filter': {filters: [VALUE_FILTER], visConfig: {radius: 30}},
      'custom categories': {
        visConfig: {radius: 30, colorRange: CUSTOM_CATEGORIES_RANGE},
        channels: byCustomCategories
      },
      'empty values': {
        data: fewPointsWithEmptyValues,
        visConfig: {radius: 30},
        channels: byCategory
      }
    }
  ),
  heatmap: createVariants(
    'heatmap',
    {data: points, columns: LAT_LNG},
    {
      density: {},
      'weight by value, large radius': {
        visConfig: {radius: 45, intensity: 2, threshold: 0.05},
        channels: {weightField: VALUE, weightScale: 'linear'}
      },
      surface: {
        visConfig: {surfaceEnabled: true, surfaceHeight: 3000, surfaceContours: true},
        mapState: TILTED
      }
    }
  ),
  contour: createVariants(
    'contour',
    {data: windGrid, columns: {...LAT_LNG, value: 'altitude'}},
    {
      'filled and stroked': {},
      'lines only, 12 levels': {visConfig: {filled: false, levels: 12, thickness: 2}},
      '3D': {visConfig: {enable3d: true, elevationScale: 3}, mapState: TILTED}
    }
  ),
  voronoi: createVariants(
    'voronoi',
    {data: fewPoints, columns: LAT_LNG},
    {
      'fill by value': {channels: byValue},
      'stroke only': {visConfig: {filled: false, strokeColor: [255, 200, 0], thickness: 2}},
      'range filter': {filters: [VALUE_FILTER], channels: byValue}
    }
  ),
  hexagonId: createVariants(
    'hexagonId',
    {data: h3Cells, columns: {hex_id: 'id'}},
    {
      'fill by value': {channels: byValue},
      'coverage by value, outline': {
        visConfig: {outline: true, strokeColor: [255, 255, 255], coverageRange: [0.3, 1]},
        channels: {...byValue, coverageField: VALUE, coverageScale: 'linear'}
      },
      '3D by height': {
        visConfig: {enable3d: true, elevationScale: 5},
        channels: {...byValue, sizeField: HEIGHT, sizeScale: 'linear'},
        mapState: TILTED
      },
      'range filter': {filters: [VALUE_FILTER], channels: byValue},
      'empty values': {data: h3CellsWithEmptyValues, channels: byValue},
      'custom breaks': {visConfig: {colorRange: CUSTOM_BREAKS_RANGE}, channels: byCustomBreaks}
    }
  ),
  s2: createCellVariants('s2', s2Cells),
  a5: createCellVariants('a5', a5Cells),
  geohash: createCellVariants('geohash', geohashCells),
  scenegraph: createVariants(
    '3D',
    {data: fewPoints, columns: LAT_LNG, mapState: TILTED},
    {
      'model color': {visConfig: {...customModel, sizeScale: 1200}},
      'custom color, rotated': {
        visConfig: {
          ...customModel,
          sizeScale: 1200,
          angleX: 60,
          angleZ: 45,
          scenegraphColorEnabled: true,
          scenegraphColor: [255, 90, 0]
        }
      },
      'range filter': {filters: [VALUE_FILTER], visConfig: {...customModel, sizeScale: 1200}}
    }
  ),
  trip: createVariants(
    'trip',
    {data: trips, columns: {geojson: '_geojson'}},
    {
      'fading trail': {
        visConfig: {thickness: 2, trailLength: 300},
        channels: byCategory
      },
      'solid trail, width by value': {
        visConfig: {fadeTrail: false, trailLength: 1000, sizeRange: [1, 10]},
        channels: {...byValue, sizeField: VALUE, sizeScale: 'linear'}
      },
      'trails and models, range filter': {
        filters: [VALUE_FILTER],
        visConfig: {...customModel, scenegraphEnabled: true, sizeScale: 10, trailLength: 300},
        channels: byCategory
      }
    }
  ).map(variant => ({
    ...variant,
    visState: {animationConfig: {currentTime: (TRIP_START + 400) * 1000, speed: 1}}
  })),
  flow: createVariants(
    'flow',
    {
      data: flows,
      columns: {lat0: 'lat0', lng0: 'lng0', lat1: 'lat1', lng1: 'lng1', count: 'count'},
      config: {columnMode: 'LAT_LNG'}
    },
    {
      straight: {},
      'curved, range filter': {
        filters: [{name: ['count'], type: 'range', value: [30, 90]}],
        visConfig: {flowLinesRenderingMode: 'curved', flowLineThicknessScale: 2}
      },
      'light mode, no totals': {
        visConfig: {darkBaseMapEnabled: false, flowLocationTotalsEnabled: false}
      }
    }
  ),
  // The trails move with the clock. A seamless loop with an endless cycle keeps them still.
  flowField: createVariants(
    'flowField',
    {data: windGrid},
    {
      'u and v': {
        config: {columnMode: 'UV'},
        columns: {...LAT_LNG, u: 'u', v: 'v'},
        visConfig: {linesPerScreen: 150, cycleSeconds: 1e12, seamlessLoop: true}
      },
      'speed and direction': {
        config: {columnMode: 'SPEED_DIR'},
        columns: {...LAT_LNG, speed: 'speed', direction: 'direction'},
        visConfig: {
          linesPerScreen: 150,
          cycleSeconds: 1e12,
          seamlessLoop: true,
          colorBySpeed: true,
          strokeWidth: 6
        }
      }
    }
  ),
  // Every effect of the emitter layer.
  emitter: [
    createEmitterVariant('volcano, wildfire, factory stack', 100, {
      volcano: {},
      wildfire: {},
      stack: {}
    }),
    createEmitterVariant('geyser, fountain, waterfall', 100, {
      geyser: {},
      fountain: {color: [176, 216, 240]},
      waterfall: {color: [214, 232, 243], sourceWidth: 2500}
    }),
    // Lightning is only visible for a moment.
    createEmitterVariant('rain, thunderstorm, lightning', 100, {
      rain: {sourceWidth: 3500},
      thunderstorm: {color: [122, 128, 142], sourceWidth: 3500},
      lightning: {color: [110, 145, 255]}
    }),
    createEmitterVariant('polar lights, tornado, dust storm', 100, {
      aurora: {color: [70, 255, 150], emissionHeight: 2000, sourceWidth: 2500},
      tornado: {},
      dustStorm: {color: [206, 160, 106], emissionHeight: 2000, sourceWidth: 3000}
    }),
    ...createVariants(
      'emitter',
      {data: fewPoints, columns: LAT_LNG, config: {color: [205, 198, 194]}},
      {
        'overlapping, height by value': {
          visConfig: {emissionHeightRange: [500, 4000]},
          channels: {heightField: VALUE, heightScale: 'linear'},
          mapState: TILTED,
          timeSeconds: 100
        },
        // A cloud in space, across the night side and the edge of the planet.
        'above the globe and its shading': {
          data: threePlaces,
          columns: {lat: 'lat1', lng: 'lng1'},
          visConfig: {
            effect: 'rain',
            emissionHeight: 3500000,
            sourceWidth: 3000000,
            windStrength: 0
          },
          // The sun stays at a fixed place.
          mapState: {
            ...createGlobe({azimuth: true, azimuthAngle: 45}),
            longitude: -150,
            latitude: 32,
            zoom: 1
          },
          timeSeconds: 100
        }
      }
    )
  ],
  bitmap: createVariants(
    'bitmap',
    {
      dataset: {
        type: 'bitmap',
        metadata: {
          imageUrl: createBitmapUrl(),
          bounds: [-122.44, 37.74, -122.36, 37.8],
          isDataUri: true
        }
      }
    },
    Object.fromEntries(
      Object.entries({
        'with bounds': {},
        'rotated, half opacity': {rotation: 30, opacity: 0.5, showBounds: false}
      }).map(([label, visConfig]) => [
        label,
        {
          visConfig: {
            boundsWest: -122.44,
            boundsSouth: 37.74,
            boundsEast: -122.36,
            boundsNorth: 37.8,
            ...visConfig
          }
        }
      ])
    )
  ),
  // Layers of different types on one map: layer order, depth and blending.
  combined: [
    ...['normal', 'additive', 'subtractive'].map(layerBlending => ({
      label: `${layerBlending} blending`,
      data: points,
      visState: {layerBlending},
      mapState: TILTED,
      layers: [
        {
          type: 'point',
          columns: LAT_LNG,
          visConfig: {colorRange: COLOR_RANGE, radius: 20},
          channels: byCategory
        },
        {type: 'line', columns: LAT_LNG_PAIR, visConfig: {thickness: 1, opacity: 0.4}},
        {
          type: 'hexagon',
          columns: LAT_LNG,
          visConfig: {colorRange: COLOR_RANGE, enable3d: true, elevationScale: 5},
          channels: {sizeField: HEIGHT, sizeScale: 'linear'}
        },
        {type: 'heatmap', columns: LAT_LNG, visConfig: {colorRange: STROKE_RANGE}}
      ]
    })),
    // The same filter on layers of different types.
    ...Object.entries({
      'time filter': [TIME_FILTER],
      'range and category filters': [VALUE_FILTER, CATEGORY_FILTER],
      'polygon filter': [POLYGON_FILTER]
    }).map(([label, filters]) => ({
      label,
      filters,
      data: points,
      layers: [
        {
          type: 'point',
          columns: LAT_LNG,
          visConfig: {colorRange: COLOR_RANGE, radius: 20},
          channels: byCategory
        },
        {type: 'line', columns: LAT_LNG_PAIR, visConfig: {thickness: 1, opacity: 0.4}},
        {type: 'heatmap', columns: LAT_LNG, visConfig: {colorRange: STROKE_RANGE}}
      ]
    }))
  ],
  globePoint: [
    {label: 'labels', layers: [globePointLayer()], mapState: GLOBE},
    {
      label: 'label backgrounds',
      layers: [globePointLayer({background: true, outlineWidth: 1})],
      mapState: GLOBE
    },
    {
      label: 'label backgrounds, no atmosphere',
      layers: [globePointLayer({background: true})],
      mapState: GLOBE_NO_ATMOSPHERE
    },
    {
      label: 'drawn polygons',
      layers: [globePointLayer()],
      mapState: GLOBE,
      visState: {editor: globeEditor}
    },
    {
      label: 'label backgrounds, range filter',
      layers: [globePointLayer({background: true})],
      filters: [VALUE_FILTER],
      mapState: GLOBE
    },
    {
      label: 'empty values',
      data: globePointsWithEmptyValues,
      layers: [globePointLayer()],
      mapState: GLOBE
    }
  ].map(variant => ({data: globePoints, ...variant})),
  globeLine: [
    {label: 'arcs', layers: [globeArcLayer], mapState: GLOBE},
    {label: 'lines', layers: [globeLineLayer], mapState: GLOBE},
    {
      label: 'arcs and lines, no atmosphere',
      layers: [globeArcLayer, globeLineLayer],
      mapState: GLOBE_NO_ATMOSPHERE
    }
  ].map(variant => ({...variant, data: globePoints})),
  globeArea: [
    {
      label: 'filled polygons',
      data: globePolygons,
      layers: [globePolygonLayer],
      mapState: GLOBE
    },
    {
      label: 'filled polygons, no atmosphere',
      data: globePolygons,
      layers: [globePolygonLayer],
      mapState: GLOBE_NO_ATMOSPHERE
    },
    {
      label: 'H3 cells',
      data: globeH3Cells,
      layers: [globeH3Layer],
      mapState: GLOBE
    },
    {
      label: '3D hexagons with counts',
      data: globePoints,
      layers: [globeHexagonLayer],
      mapState: GLOBE
    },
    {
      label: 'filled polygons, range filter',
      data: globePolygons,
      layers: [globePolygonLayer],
      filters: [VALUE_FILTER],
      mapState: GLOBE
    },
    {
      label: 'H3 cells, range filter',
      data: globeH3Cells,
      layers: [globeH3Layer],
      filters: [VALUE_FILTER],
      mapState: GLOBE
    }
  ],
  // Layers of different types on one globe: layer order, depth and blending.
  globeCombined: [
    {label: 'normal blending', mapState: GLOBE},
    {label: 'additive blending', mapState: GLOBE, visState: {layerBlending: 'additive'}},
    {label: 'range filter', mapState: GLOBE, filters: [VALUE_FILTER]}
  ].map(variant => ({
    ...variant,
    data: globePoints,
    layers: [globePointLayer({background: true}), globeArcLayer, globeHexagonLayer]
  }))
});
