// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Synthetic data for the visual scenes. Everything here must be the same on every run:
// no Math.random, no current time and no network.

export const CENTER = {longitude: -122.4, latitude: 37.77};

type DataField = {name: string; type: string; format: string};
export type SceneData = {fields: DataField[]; rows: any[][]};

const field = (name: string, type: string, format = ''): DataField => ({name, type, format});

// Small seeded generator (mulberry32).
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// In seconds, like the times in the trip geometries.
export const TRIP_START = 1700000000;

const CATEGORIES = ['alpha', 'beta', 'gamma', 'delta'];
export const ICON_IDS = ['visual-square', 'visual-triangle'];

type GetPosition = (random: () => number) => [lat: number, lng: number];

const nearCenter: GetPosition = random => {
  const offset = (scale: number) => (random() + random() - 1) * scale;
  return [CENTER.latitude + offset(0.045), CENTER.longitude + offset(0.06)];
};

// Even over the sphere, without the poles.
const aroundPlanet: GetPosition = random => [
  (Math.asin(1.8 * random() - 0.9) * 180) / Math.PI,
  random() * 360 - 180
];

function createPoints(count: number, seed: number, getPosition = nearCenter): SceneData {
  const random = createRandom(seed);
  return {
    fields: [
      field('lat', 'real'),
      field('lng', 'real'),
      field('lat2', 'real'),
      field('lng2', 'real'),
      field('value', 'real'),
      field('height', 'real'),
      field('category', 'string'),
      field('icon', 'string'),
      field('angle', 'real'),
      field('bikes', 'integer'),
      field('cars', 'integer'),
      field('time', 'timestamp', 'x')
    ],
    rows: Array.from({length: count}, (_, i) => [
      ...getPosition(random),
      ...getPosition(random),
      Math.round(random() * 1000) / 10,
      Math.round(random() * 1500),
      CATEGORIES[i % CATEGORIES.length],
      ICON_IDS[i % ICON_IDS.length],
      (i * 37) % 360,
      1 + Math.floor(random() * 9),
      1 + Math.floor(random() * 9),
      (TRIP_START + i * 60) * 1000
    ])
  };
}

export const points = createPoints(150, 7);
export const fewPoints = createPoints(16, 11);
export const globePoints = createPoints(40, 11, aroundPlanet);

// Every third row has no value and no category.
const withEmptyValues = ({fields, rows}: SceneData): SceneData => ({
  fields,
  rows: rows.map((row, i) =>
    row.map((cell, j) =>
      i % 3 === 0 && ['value', 'category'].includes(fields[j].name) ? null : cell
    )
  )
});
export const fewPointsWithEmptyValues = withEmptyValues(fewPoints);
export const globePointsWithEmptyValues = withEmptyValues(globePoints);

// Three places next to each other, so that a layer for each of them fits on one map.
export const threePlaces: SceneData = {
  fields: [0, 1, 2].flatMap(i => [field(`lat${i}`, 'real'), field(`lng${i}`, 'real')]),
  rows: [[-1, 0, 1].flatMap(i => [CENTER.latitude - 0.04, CENTER.longitude + i * 0.045])]
};

// Routes between a few shared stops, so that the flow layer can add them up.
export const flows: SceneData = (() => {
  const random = createRandom(5);
  const stops = Array.from({length: 6}, (_, i) => {
    const angle = (i / 6) * Math.PI * 2;
    return [
      CENTER.latitude + Math.sin(angle) * 0.03,
      CENTER.longitude + Math.cos(angle) * 0.042,
      `Stop ${i}`
    ] as const;
  });
  return {
    fields: [
      field('lat0', 'real'),
      field('lng0', 'real'),
      field('lat1', 'real'),
      field('lng1', 'real'),
      field('count', 'integer'),
      field('from', 'string'),
      field('to', 'string')
    ],
    rows: stops.flatMap((from, i) =>
      stops
        .filter((_, j) => j !== i)
        .map(to => [from[0], from[1], to[0], to[1], 1 + Math.floor(random() * 90), from[2], to[2]])
    )
  };
})();

// A regular grid of wind vectors that circle around the center, over a smooth hill.
export const windGrid: SceneData = (() => {
  const steps = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
  return {
    fields: [
      field('lat', 'real'),
      field('lng', 'real'),
      field('u', 'real'),
      field('v', 'real'),
      field('speed', 'real'),
      field('direction', 'real'),
      field('altitude', 'real')
    ],
    rows: steps.flatMap(y =>
      steps.map(x => [
        CENTER.latitude + y * 0.012,
        CENTER.longitude + x * 0.015,
        -y * 2,
        x * 2 + 1,
        Math.hypot(x, y) * 2,
        ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
        Math.round(1000 * Math.exp(-(x * x + y * y) / 8) + x * 20)
      ])
    )
  };
})();

const ring = (lng: number, lat: number, radius: number, sides: number) =>
  Array.from({length: sides + 1}, (_, i) => {
    const angle = ((i % sides) / sides) * Math.PI * 2;
    return [lng + Math.cos(angle) * radius, lat + Math.sin(angle) * radius * 0.8];
  });

const feature = (geometry: object, value: number, category: string) => [
  {type: 'Feature', geometry, properties: {value, category}},
  value,
  value * 15,
  category
];

const geojsonFields = [
  field('_geojson', 'geojson'),
  field('value', 'real'),
  field('height', 'real'),
  field('category', 'string')
];

export const polygons: SceneData = {
  fields: geojsonFields,
  rows: [-1, 0, 1].flatMap((x, i) =>
    [-0.5, 0.5].map((y, j) => {
      const lng = CENTER.longitude + x * 0.034;
      const lat = CENTER.latitude + y * 0.036;
      const outer = ring(lng, lat, 0.015, 4 + i + j);
      // One polygon has a hole.
      const hole = i === 1 && j === 1 ? [ring(lng, lat, 0.006, 6).reverse()] : [];
      return feature(
        {type: 'Polygon', coordinates: [outer, ...hole]},
        15 * (i * 2 + j + 1),
        CATEGORIES[(i * 2 + j) % CATEGORIES.length]
      );
    })
  )
};

export const globePolygons: SceneData = {
  fields: geojsonFields,
  rows: [-160, -120, -80, -40, 0, 40, 80, 120, 160].flatMap((lng, i) =>
    [-40, 0, 40].map((lat, j) =>
      feature(
        {type: 'Polygon', coordinates: [ring(lng, lat, 12, 4 + ((i + j) % 4))]},
        ((i * 3 + j) * 37) % 100,
        CATEGORIES[(i + j) % CATEGORIES.length]
      )
    )
  )
};

export const mixedGeometries: SceneData = {
  fields: geojsonFields,
  rows: [
    ...polygons.rows.slice(0, 2),
    ...[0, 1, 2].map(i =>
      feature(
        {
          type: 'LineString',
          coordinates: [0, 1, 2, 3].map(j => [
            CENTER.longitude - 0.01 + j * 0.018,
            CENTER.latitude + 0.03 - i * 0.012 + (j % 2) * 0.008
          ])
        },
        20 + i * 30,
        CATEGORIES[i]
      )
    ),
    ...[0, 1, 2, 3].map(i =>
      feature(
        {
          type: 'Point',
          coordinates: [CENTER.longitude + i * 0.013, CENTER.latitude - 0.02]
        },
        10 + i * 25,
        CATEGORIES[i]
      )
    )
  ]
};

export const trips: SceneData = {
  fields: [field('_geojson', 'geojson'), field('value', 'real'), field('category', 'string')],
  rows: [0, 1, 2, 3].map(i => {
    const coordinates = Array.from({length: 30}, (_, j) => {
      const angle = (i / 4) * Math.PI * 2 + (j / 30) * Math.PI;
      const radius = 0.012 + j * 0.001;
      return [
        CENTER.longitude + Math.cos(angle) * radius,
        CENTER.latitude + Math.sin(angle) * radius * 0.8,
        0,
        TRIP_START + j * 20
      ];
    });
    return [
      {type: 'Feature', geometry: {type: 'LineString', coordinates}, properties: {}},
      10 + i * 25,
      CATEGORIES[i]
    ];
  })
};

const cells = (ids: string[]): SceneData => ({
  fields: [field('id', 'string'), field('value', 'real'), field('height', 'real')],
  rows: ids.map((id, i) => [id, (i * 37) % 100, ((i * 53) % 100) * 10])
});

// Neighboring cells around CENTER. They are literals so that a new version of an indexing
// library cannot change the input data.
/* eslint-disable prettier/prettier */
export const h3Cells = cells([
  '88283082e3fffff',
  '88283082e1fffff',
  '88283082e7fffff',
  '88283082a9fffff',
  '8828308285fffff',
  '882830828dfffff',
  '88283082ebfffff',
  '88283082e9fffff',
  '88283082edfffff',
  '88283082e5fffff',
  '882830805bfffff',
  '88283082adfffff',
  '88283082a1fffff',
  '88283082abfffff',
  '8828308287fffff',
  '8828308281fffff',
  '8828308289fffff',
  '88283082c7fffff',
  '88283082c5fffff'
]);
export const h3CellsWithEmptyValues = withEmptyValues(h3Cells);
// Every second one of the 122 largest cells, which cover the planet.
export const globeH3Cells = cells(
  Array.from({length: 61}, (_, i) => `80${(i * 4 + 1).toString(16).padStart(2, '0')}fffffffffff`)
);
export const s2Cells = cells([
  '808f7e44',
  '808f7e4c',
  '808f7fb4',
  '808f7fa4',
  '808f7f9c',
  '808f7e3c',
  '808f7e34',
  '808f7fcc',
  '808f7fbc',
  '808f7f94',
  '808f7e24',
  '808f7e2c',
  '808f7fd4',
  '808f7fc4',
  '808f7fec',
  '8085809c',
  '80858084',
  '8085807c',
  '808f7fdc',
  '808f7fe4',
  '80858094',
  '8085808c',
  '80858064',
  '80858074',
  '8085800c'
]);
export const a5Cells = cells([
  '1ae297e800000000',
  '1ae2984800000000',
  '1ae2991800000000',
  '1ae297f800000000',
  '1ae2981800000000',
  '1ae2985800000000',
  '1ae2980800000000',
  '1ae2982800000000',
  '1ae2986800000000',
  '1adea6a800000000',
  '1ae2983800000000',
  '1adea68800000000',
  '1adea69800000000',
  '1adea63800000000',
  '1ae298a800000000'
]);
export const geohashCells = cells([
  '9q8yy0',
  '9q8yy2',
  '9q8yy8',
  '9q8yyb',
  '9q8yz0',
  '9q8yy4',
  '9q8yy6',
  '9q8yyd',
  '9q8yyf',
  '9q8yz4',
  '9q8yy5',
  '9q8yy7',
  '9q8yye',
  '9q8yyg',
  '9q8yz5',
  '9q8yyj',
  '9q8yym',
  '9q8yyt',
  '9q8yyv',
  '9q8yzj',
  '9q8yyp',
  '9q8yyr',
  '9q8yyx',
  '9q8yyz',
  '9q8yzp'
]);
/* eslint-enable prettier/prettier */

// Counter-clockwise triangles, as the icon layer expects.
export const customIcons = [
  {
    id: ICON_IDS[0],
    mesh: {
      cells: [
        [0, 1, 2],
        [0, 2, 3]
      ],
      positions: [
        [-0.8, -0.8, 0],
        [0.8, -0.8, 0],
        [0.8, 0.8, 0],
        [-0.8, 0.8, 0]
      ]
    }
  },
  {
    id: ICON_IDS[1],
    mesh: {
      cells: [[0, 1, 2]],
      positions: [
        [-0.9, -0.8, 0],
        [0.9, -0.8, 0],
        [0, 0.9, 0]
      ]
    }
  }
] as any[];

// An image without symmetry, so that flips and rotations are visible.
export function createBitmapUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 48;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const colors = ['#e4572e', '#17bebb', '#ffc914', '#76b041', '#2e86ab', '#a23b72'];
  colors.forEach((color, i) => {
    context.fillStyle = color;
    context.fillRect((i % 3) * 22, Math.floor(i / 3) * 24, 22, 24);
  });
  context.fillStyle = '#ffffff';
  context.fillRect(4, 4, 24, 6);
  context.fillRect(4, 4, 6, 18);
  return canvas.toDataURL('image/png');
}

// A one-meter pyramid as a self-contained glTF file.
export function createModelUrl(): string {
  const base = [
    [-0.5, 0, -0.5],
    [0.5, 0, -0.5],
    [0.5, 0, 0.5],
    [-0.5, 0, 0.5]
  ];
  const top = [0, 1, 0];
  const positions: number[] = [];
  const normals: number[] = [];
  const outward = [
    [0, 0.45, -0.89],
    [0.89, 0.45, 0],
    [0, 0.45, 0.89],
    [-0.89, 0.45, 0]
  ];
  outward.forEach((normal, i) => {
    positions.push(...base[(i + 1) % 4], ...base[i], ...top);
    normals.push(...normal, ...normal, ...normal);
  });
  const bytes = new Uint8Array(new Float32Array([...positions, ...normals]).buffer);
  const half = bytes.length / 2;
  const gltf = {
    asset: {version: '2.0'},
    scene: 0,
    scenes: [{nodes: [0]}],
    nodes: [{mesh: 0}],
    materials: [{pbrMetallicRoughness: {baseColorFactor: [1, 1, 1, 1], metallicFactor: 0}}],
    meshes: [{primitives: [{attributes: {POSITION: 0, NORMAL: 1}, material: 0}]}],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 12,
        type: 'VEC3',
        min: [-0.5, 0, -0.5],
        max: [0.5, 1, 0.5]
      },
      {bufferView: 1, componentType: 5126, count: 12, type: 'VEC3'}
    ],
    bufferViews: [
      {buffer: 0, byteOffset: 0, byteLength: half},
      {buffer: 0, byteOffset: half, byteLength: half}
    ],
    buffers: [
      {
        byteLength: bytes.length,
        uri: `data:application/octet-stream;base64,${btoa(String.fromCharCode(...bytes))}`
      }
    ]
  };
  return `data:model/gltf+json;base64,${btoa(JSON.stringify(gltf))}`;
}
