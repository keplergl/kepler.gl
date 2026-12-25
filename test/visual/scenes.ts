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
  flows,
  geohashCells,
  globeH3Cells,
  globePoints,
  globePolygons,
  h3Cells,
  mixedGeometries,
  points,
  polygons,
  s2Cells,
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

/** One map in the screenshot. */
export type Variant = {
  label: string;
  data?: SceneData;
  /** Dataset info and metadata, for datasets without rows */
  dataset?: {type: string; metadata: Record<string, unknown>};
  layers: SceneLayer[];
  mapState?: Record<string, unknown>;
  visState?: Record<string, unknown>;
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
      'stroke only': {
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

/**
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
      'text labels': {
        data: fewPoints,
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
      'stroke by value, dashed lines': {
        data: mixedGeometries,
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
      }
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
      'stroke only': {visConfig: {filled: false, strokeColor: [255, 200, 0], thickness: 2}}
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
      }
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
      }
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
      curved: {visConfig: {flowLinesRenderingMode: 'curved', flowLineThicknessScale: 2}},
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
  combined: ['normal', 'additive', 'subtractive'].map(layerBlending => ({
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
    }
  ].map(variant => ({...variant, data: globePoints})),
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
      layers: [
        {
          type: 'hexagonId',
          columns: {hex_id: 'id'},
          visConfig: {colorRange: COLOR_RANGE},
          channels: byValue
        }
      ],
      mapState: GLOBE
    },
    {
      label: '3D hexagons with counts',
      data: globePoints,
      layers: [globeHexagonLayer],
      mapState: GLOBE
    }
  ],
  // Layers of different types on one globe: layer order, depth and blending.
  globeCombined: [
    {label: 'normal blending', mapState: GLOBE},
    {label: 'additive blending', mapState: GLOBE, visState: {layerBlending: 'additive'}}
  ].map(variant => ({
    ...variant,
    data: globePoints,
    layers: [globePointLayer({background: true}), globeArcLayer, globeHexagonLayer]
  }))
});
