// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {MVTSource} from '@loaders.gl/mvt';
import {DATA_TYPES} from 'type-analyzer';

import {ALL_FIELD_TYPES, FILTER_TYPES, RemoteTileFormat} from '@kepler.gl/constants';

import {
  getTileUrl,
  getMetaUrl,
  getFieldsFromTile,
  parseVectorMetadata as parseMetadata
} from './vector-tile-utils';
import {
  PMTILES_METADATA,
  PMTILES_METADATA_NUMERIC_TYPES,
  MVT_METADATA
} from '../../../../test/fixtures/tile-metadata';

describe('getTileUrl', () => {
  [
    {name: 'empty string', input: '', expected: null},
    {name: 'invalid URL', input: '/foo/bar/baz.mvt', expected: null},
    {
      name: 'Valid URL, no placeholders',
      input: 'http://www.example.com',
      expected: 'http://www.example.com/{z}/{x}/{y}.pbf'
    },
    {
      name: 'Valid URL, no placeholders, trailing slash',
      input: 'http://www.example.com/',
      expected: 'http://www.example.com/{z}/{x}/{y}.pbf'
    },
    {
      name: 'Valid URL, placeholders',
      input: 'http://www.example.com/{z}/{x}/{y}.pbf',
      expected: 'http://www.example.com/{z}/{x}/{y}.pbf'
    },
    {
      name: 'Valid URL, placeholders, mvt',
      input: 'http://www.example.com/{z}/{x}/{y}.mvt',
      expected: 'http://www.example.com/{z}/{x}/{y}.mvt'
    },
    {
      name: 'Valid URL, placeholders, mvt, access token',
      input: 'https://api.mapbox.com/v4/spam/{z}/{x}/{y}.mvt?access_token=sk.fobar.baz',
      expected: 'https://api.mapbox.com/v4/spam/{z}/{x}/{y}.mvt?access_token=sk.fobar.baz'
    }
  ].forEach(({name, input, expected}) => {
    test(name, () => {
      expect(getTileUrl(input)).toBe(expected);
    });
  });
});

describe('getMetaUrl', () => {
  [
    {name: 'empty string', input: '', expected: null},
    {name: 'invalid URL', input: '/foo/bar/baz.mvt', expected: null},
    {
      name: 'Valid URL, unknown domain',
      input: 'http://www.example.com/some_tiles',
      expected: 'http://www.example.com/some_tiles/metadata.json'
    },
    {
      name: 'Valid URL, unknown domain, trailing slash',
      input: 'http://www.example.com/some_tiles/',
      expected: 'http://www.example.com/some_tiles/metadata.json'
    },
    {
      name: 'Valid URL, Mapbox domain',
      input: 'https://api.mapbox.com/v4/spam/{z}/{x}/{y}.mvt',
      expected: 'https://api.mapbox.com/v4/spam.json'
    },
    {
      name: 'Valid URL, placeholders, mvt, access token',
      input: 'https://api.mapbox.com/v4/spam/{z}/{x}/{y}.mvt?access_token=sk.fobar.baz',
      expected: 'https://api.mapbox.com/v4/spam.json?access_token=sk.fobar.baz'
    },
    {
      name: 'Valid URL, placeholders, mvt, access token, published style version',
      input:
        'https://api.mapbox.com/v4/spam/{z}/{x}/{y}.mvt?style=mapbox://styles/user/styleId@00&access_token=pk.xxx.zzz',
      expected:
        'https://api.mapbox.com/v4/spam.json?style=mapbox://styles/user/styleId@00&access_token=pk.xxx.zzz'
    }
  ].forEach(({name, input, expected}) => {
    test(name, () => {
      expect(getMetaUrl(input)).toBe(expected);
    });
  });
});

test('parseMetadata, metadata from MVTSource and Mapbox URL', () => {
  expect(
    parseMetadata(MVT_METADATA, {tileUrl: 'https://api.mapbox.com/v4/spam/{z}/{x}/{y}.mvt'})
  ).toEqual({
    attributions: [],
    metaJson: null,
    bounds: [-180, -85, 180, 85],
    center: [0, 0, 0],
    maxZoom: 16,
    minZoom: 0,
    fields: [
      {
        name: 'class',
        id: 'class',
        format: '',
        filterProps: {
          domain: [],
          fieldType: ALL_FIELD_TYPES.string,
          value: [],
          type: 'multiSelect',
          gpu: false
        },
        type: 'string',
        analyzerType: 'STRING'
      }
    ],
    name: 'Mapbox Streets v8',
    description: ''
  });
});

test('parseMetadata, PMTiles from PMTileSource', () => {
  expect(
    parseMetadata(PMTILES_METADATA, {
      tileUrl:
        'https://4sq-studio-data-staging.s3.us-west-2.amazonaws.com/some_path/some_file.pmtiles'
    })
  ).toEqual({
    attributions: [],
    name: 'My Custom Tiles',
    description: 'My Custom Tiles Description',
    metaJson: null,
    bounds: [-150.1122219, -51.8952777, 179.3577783, 69.6043747],
    center: [14.0625, 50.7026397, 6],
    maxZoom: 6,
    minZoom: 0,
    fields: [
      {
        id: 'metric',
        name: 'metric',
        format: '',
        type: ALL_FIELD_TYPES.real,
        analyzerType: DATA_TYPES.FLOAT,
        filterProps: {
          fieldType: ALL_FIELD_TYPES.real,
          domain: [-1, 10],
          value: [-1, 10],
          type: FILTER_TYPES.range,
          typeOptions: [FILTER_TYPES.range],
          gpu: true,
          step: 0.01
        }
      },
      {
        id: 'continent',
        name: 'continent',
        format: '',
        type: ALL_FIELD_TYPES.string,
        analyzerType: DATA_TYPES.STRING,
        filterProps: {
          domain: ['Africa', 'Asia', 'Europe', 'North America', 'Oceania', 'South America'],
          fieldType: ALL_FIELD_TYPES.string,
          value: [],
          type: FILTER_TYPES.multiSelect,
          gpu: false
        }
      }
    ],
    pmtilesType: 'mvt'
  });
});

test.each([
  ['category', 'category'],
  ['category|2020-01-01', 'category|2021-01-01']
])(
  'parseMetadata merges categorical choices from %s and %s without selecting them',
  (first, second) => {
    const metadata = parseMetadata({
      tilejson: {
        layers: [
          {
            id: 'features',
            fields: [
              {name: first, type: 'utf8', values: ['A']},
              {name: second, type: 'utf8', values: ['B', 'A']}
            ]
          }
        ]
      }
    } as any);
    expect(metadata?.fields[0].filterProps).toEqual({
      fieldType: ALL_FIELD_TYPES.string,
      domain: ['A', 'B'],
      value: [],
      type: FILTER_TYPES.multiSelect,
      gpu: false
    });
  }
);

test.each(['air|quality', 'value|'])(
  'parseMetadata preserves the literal non-date field %s',
  name => {
    const metadata = parseMetadata({
      tilejson: {
        layers: [{id: 'features', fields: [{name, type: 'int', min: 0, max: 10}]}]
      }
    } as any);
    expect(metadata?.fields).toHaveLength(1);
    expect(metadata?.fields[0]).toMatchObject({
      name,
      id: name,
      type: ALL_FIELD_TYPES.integer
    });
    expect(metadata?.fields[0].filterProps?.domain?.slice()).toEqual([0, 10]);
    expect(metadata?.fields[0]).not.toHaveProperty('indexBy');
  }
);

test('parseMetadata keeps literal pipe fields alongside ordinary and dated fields', () => {
  const metadata = parseMetadata({
    tilejson: {
      layers: [
        {
          id: 'features',
          fields: [
            {name: 'ordinary', type: 'int', min: 0, max: 10},
            {name: 'value|', type: 'int', min: 1, max: 2},
            {name: 'value|quality', type: 'int', min: 3, max: 4},
            {name: 'value|2020-01-01', type: 'int', min: 5, max: 6},
            {name: 'value|2021-01-01', type: 'int', min: 7, max: 8}
          ]
        }
      ]
    }
  } as any);
  expect(metadata?.fields.map(field => field.name)).toEqual([
    'ordinary',
    'value',
    'value|',
    'value|quality'
  ]);
  expect(metadata?.fields.find(field => field.name === 'value')).toMatchObject({
    indexBy: {
      type: ALL_FIELD_TYPES.date,
      mappedValue: {
        [Date.UTC(2020, 0, 1)]: 'value|2020-01-01',
        [Date.UTC(2021, 0, 1)]: 'value|2021-01-01'
      }
    }
  });
});

test.each([
  ['int', [7]],
  ['int', ['7']],
  ['bool', [true]],
  ['utf8', [7, null, 'clinic']],
  ['utf8', undefined]
])('parseMetadata excludes incompatible %s values from string domains', (type, values) => {
  const metadata = parseMetadata({
    tilejson: {
      layers: [
        {id: 'strings', fields: [{name: 'class', type: 'utf8', values: ['clinic']}]},
        {id: 'mixed', fields: [{name: 'class', type, values}]},
        {id: 'later', fields: [{name: 'class', type: 'utf8', values: ['pharmacy', 'clinic']}]}
      ]
    }
  } as any);
  expect(metadata?.fields[0].filterProps).toMatchObject({
    domain: ['clinic', 'pharmacy'],
    value: [],
    fieldType: ALL_FIELD_TYPES.string,
    gpu: false
  });
});

test.each([
  ['int', ALL_FIELD_TYPES.integer, [0, 100]],
  ['bool', ALL_FIELD_TYPES.boolean, [0, 1]]
])(
  'parseMetadata retains %s ranges when later fields contain strings',
  (type, fieldType, domain) => {
    const metadata = parseMetadata({
      tilejson: {
        layers: [
          {id: 'ranges', fields: [{name: 'value', type, min: 0, max: 100}]},
          {id: 'strings', fields: [{name: 'value', type: 'utf8', values: ['clinic']}]}
        ]
      }
    } as any);
    expect(metadata?.fields[0].filterProps).toMatchObject({
      fieldType,
      type: FILTER_TYPES.range,
      gpu: true
    });
    expect(metadata?.fields[0].filterProps?.domain?.slice()).toEqual(domain);
  }
);

test.each([
  [{}, [-4, 0]],
  [{min: -20}, [-20, 0]],
  [{max: 15}, [-4, 15]]
])('parseMetadata fills missing integer bounds from finite values (%j)', (bounds, domain) => {
  const metadata = parseMetadata({
    layers: [
      {
        name: 'roads',
        fields: [{name: 'grade', type: 'int32', values: [null, '50', -4, Infinity, 0], ...bounds}]
      }
    ]
  } as any);

  expect(metadata?.fields[0].filterProps).toMatchObject({
    domain,
    value: domain,
    type: FILTER_TYPES.range,
    gpu: true
  });
});

test('parseMetadata merges integer filter bounds and selection across source layers', () => {
  const metadata = parseMetadata({
    tilejson: {
      layers: [
        {name: 'roads', fields: [{name: 'grade', type: 'int32', min: 0, max: 10}]},
        {name: 'trails', fields: [{name: 'grade', type: 'int32', min: -5, max: 200}]}
      ]
    }
  } as any);

  expect(metadata?.fields).toHaveLength(1);
  expect(metadata?.fields[0].filterProps).toMatchObject({
    domain: [-5, 200],
    value: [-5, 200],
    step: 1
  });
});

test('parseMetadata, PMTiles with numeric type aliases (float64, int32, uint64, bool)', () => {
  const result = parseMetadata(PMTILES_METADATA_NUMERIC_TYPES, {
    tileUrl: 'https://example.com/numeric_types.pmtiles'
  });

  expect(result).toEqual({
    attributions: [],
    name: 'Numeric Types Tiles',
    description: 'Tiles with various numeric type aliases',
    metaJson: null,
    bounds: [-180, -90, 180, 90],
    center: [0, 0, 3],
    maxZoom: 10,
    minZoom: 0,
    fields: [
      {
        id: 'score',
        name: 'score',
        format: '',
        type: ALL_FIELD_TYPES.real,
        analyzerType: DATA_TYPES.FLOAT,
        filterProps: {
          fieldType: ALL_FIELD_TYPES.real,
          domain: [0, 100],
          value: [0, 100],
          type: FILTER_TYPES.range,
          typeOptions: [FILTER_TYPES.range],
          gpu: true,
          step: 0.01
        }
      },
      {
        id: 'count',
        name: 'count',
        format: '',
        type: ALL_FIELD_TYPES.integer,
        analyzerType: DATA_TYPES.INT,
        filterProps: {
          fieldType: ALL_FIELD_TYPES.integer,
          domain: [1, 999],
          value: [1, 999],
          type: FILTER_TYPES.range,
          typeOptions: [FILTER_TYPES.range],
          gpu: true,
          step: 1
        }
      },
      {
        id: 'big_id',
        name: 'big_id',
        format: '',
        type: ALL_FIELD_TYPES.integer,
        analyzerType: DATA_TYPES.INT,
        filterProps: {
          fieldType: ALL_FIELD_TYPES.integer,
          domain: [0, 1000000],
          value: [0, 1000000],
          type: FILTER_TYPES.range,
          typeOptions: [FILTER_TYPES.range],
          gpu: true,
          step: 1
        }
      },
      {
        id: 'active',
        name: 'active',
        format: '',
        type: ALL_FIELD_TYPES.boolean,
        analyzerType: DATA_TYPES.BOOLEAN,
        filterProps: {
          fieldType: ALL_FIELD_TYPES.boolean,
          domain: [0, 1],
          value: [0, 1],
          type: FILTER_TYPES.range,
          typeOptions: [FILTER_TYPES.range],
          gpu: true,
          step: 1
        }
      }
    ],
    pmtilesType: 'mvt'
  });
});

test('parseMetadata, empty input', () => {
  expect(parseMetadata({})).toEqual({
    attributions: [],
    name: '',
    description: '',
    metaJson: null,
    bounds: null,
    center: null,
    maxZoom: null,
    minZoom: null,
    fields: []
  });

  expect(
    parseMetadata({}, {tileUrl: 'http://xyz.api.here.com/some_id/tile/web/{z}_{x}_{y}.pbf'})
  ).toEqual({
    attributions: [],
    name: '',
    description: '',
    metaJson: null,
    bounds: null,
    center: null,
    maxZoom: null,
    minZoom: null,
    fields: []
  });

  expect(parseMetadata({}, {tileUrl: 'https://api.mapbox.com/v4/spam/{z}/{x}/{y}.mvt'})).toEqual({
    attributions: [],
    name: '',
    description: '',
    metaJson: null,
    bounds: null,
    center: null,
    maxZoom: null,
    minZoom: null,
    fields: []
  });
});

describe('parseMetadata, bad cases', () => {
  [
    {name: 'empty string', input: '', expected: null},
    {name: 'null', input: null, expected: null},
    {name: 'undefined', input: undefined, expected: null},
    {name: 'string', input: 'spam', expected: null}
  ].forEach(({name, input, expected}) => {
    test(name, () => {
      expect(parseMetadata(input as any)).toBe(expected);
    });
  });
});

describe('getTileUrl', () => {
  test.each([
    ['', null],
    ['foo', null],
    ['http', null],
    ['http://', null],
    ['https://', null],
    ['http://mytiles.com', 'http://mytiles.com/{z}/{x}/{y}.pbf'],
    ['https://mytiles.com', 'https://mytiles.com/{z}/{x}/{y}.pbf'],
    ['http://mytiles.com/', 'http://mytiles.com/{z}/{x}/{y}.pbf'],
    ['http://mytiles.com/foo', 'http://mytiles.com/foo/{z}/{x}/{y}.pbf'],
    ['http://mytiles.com/foo/', 'http://mytiles.com/foo/{z}/{x}/{y}.pbf'],
    ['https://mytiles.com/foo/bar.baz', 'https://mytiles.com/foo/bar.baz/{z}/{x}/{y}.pbf'],
    ['http://localhost', 'http://localhost/{z}/{x}/{y}.pbf'],
    ['http://localhost/', 'http://localhost/{z}/{x}/{y}.pbf'],
    ['http://localhost:8080', 'http://localhost:8080/{z}/{x}/{y}.pbf'],
    ['http://localhost:8080/', 'http://localhost:8080/{z}/{x}/{y}.pbf'],
    ['http://mytiles.com/foo/{z}/{x}/{y}.mvt', 'http://mytiles.com/foo/{z}/{x}/{y}.mvt']
  ])('%s', (input, expected) => {
    expect(getTileUrl(input)).toEqual(expected);
  });
});

describe('getMetaUrl', () => {
  test.each([
    ['', null],
    ['foo', null],
    ['http', null],
    ['http://', null],
    ['https://', null],
    ['http://mytiles.com', 'http://mytiles.com/metadata.json'],
    ['https://mytiles.com', 'https://mytiles.com/metadata.json'],
    ['http://mytiles.com/', 'http://mytiles.com/metadata.json'],
    ['http://mytiles.com/foo', 'http://mytiles.com/foo/metadata.json'],
    ['http://mytiles.com/foo/', 'http://mytiles.com/foo/metadata.json'],
    ['https://mytiles.com/foo/bar.baz', 'https://mytiles.com/foo/bar.baz/metadata.json'],
    ['http://localhost', 'http://localhost/metadata.json'],
    ['http://localhost/', 'http://localhost/metadata.json'],
    ['http://localhost:8080', 'http://localhost:8080/metadata.json'],
    ['http://localhost:8080/', 'http://localhost:8080/metadata.json'],
    ['http://mytiles.com/foo/{z}/{x}/{y}.mvt', 'http://mytiles.com/foo/metadata.json']
  ])('%s', (input, expected) => {
    expect(getMetaUrl(input)).toEqual(expected);
  });
});

test.each(['1970-01-01', '1970-01-01T00:00:00Z'])(
  'retains the epoch time step indexed by %s',
  epoch => {
    const metadata = parseMetadata({
      tilejson: {
        layers: [
          {
            id: 'features',
            fields: [
              {name: `value|${epoch}`, type: 'float64', min: 1, max: 2},
              {name: 'value|1970-01-02', type: 'float64', min: 3, max: 4}
            ]
          }
        ]
      }
    } as any);
    expect(metadata?.fields).toHaveLength(1);
    expect(metadata?.fields[0]).toMatchObject({
      name: 'value',
      indexBy: {
        mappedValue: {'0': `value|${epoch}`, '86400000': 'value|1970-01-02'},
        ...(epoch.includes('T')
          ? {timeDomain: {domain: [0, 86400000], mappedValue: [0, 86400000]}}
          : {})
      }
    });
  }
);

test('getFieldsFromTile reads the fields from a tile when minZoom is 0', async () => {
  const getTileData = jest.fn().mockResolvedValue({features: [{properties: {height: 1.5}}]});
  const source = jest.spyOn(MVTSource, 'createDataSource').mockReturnValue({getTileData} as any);
  const metadata = {
    metaJson: null,
    bounds: [-10, -10, 10, 10],
    center: null,
    maxZoom: 5,
    minZoom: 0,
    fields: []
  };
  try {
    await getFieldsFromTile({
      remoteTileFormat: RemoteTileFormat.MVT,
      tilesetUrl: 'http://www.example.com/{z}/{x}/{y}.pbf',
      metadataUrl: 'http://www.example.com/metadata.json',
      metadata
    });
  } finally {
    source.mockRestore();
  }
  expect(getTileData).toHaveBeenCalledWith({index: {x: 0, y: 0, z: 0}});
  expect(metadata.fields).toMatchObject([{name: 'height', type: ALL_FIELD_TYPES.real}]);
});

test('getFieldsFromTile samples an open local archive when its metadata has no fields', async () => {
  const getTileData = jest.fn().mockResolvedValue({features: [{properties: {kind: 'school'}}]});
  const metadata = {
    metaJson: null,
    bounds: [-10, -10, 10, 10],
    center: null,
    maxZoom: 5,
    minZoom: 0,
    fields: []
  };
  await getFieldsFromTile({tileSource: {getTileData}, metadata});
  expect(metadata.fields).toMatchObject([{name: 'kind', type: ALL_FIELD_TYPES.string}]);
});

test('getFieldsFromTile samples the declared center when geographic bounds are absent', async () => {
  const metadata = parseMetadata({
    minZoom: 5,
    center: [30, 20, 8],
    layers: [{name: 'roads', fields: [{name: 'grade', type: 'int'}]}]
  } as any);
  const getTileData = jest.fn().mockResolvedValue([{properties: {grade: 42}}]);
  await getFieldsFromTile({metadata, tileSource: {getTileData}});
  expect(getTileData).toHaveBeenCalledWith({index: {x: 18, y: 14, z: 5}});
  expect(metadata?.fields[0].filterProps?.domain).toEqual([42, 42]);
});

test('getFieldsFromTile fills missing integer bounds from one import-time sample', async () => {
  const metadata = parseMetadata({
    minZoom: 0,
    layers: [
      {
        name: 'roads',
        fields: [
          {name: 'grade', type: 'int32'},
          {name: 'count|2020-01-01', type: 'int32', min: 0},
          {name: 'count|2021-01-01', type: 'int32', min: 0},
          {name: 'known', type: 'int32', min: 1, max: 9}
        ]
      }
    ]
  } as any);
  const getTileData = jest.fn().mockResolvedValue({
    features: [
      {properties: {grade: -3, 'count|2020-01-01': 4}},
      {properties: {grade: 12, 'count|2021-01-01': 7}},
      {properties: {grade: '100', known: 99}}
    ]
  });
  await getFieldsFromTile({metadata, tileSource: {getTileData}});
  expect(metadata?.fields.map(field => [field.name, field.filterProps?.domain])).toEqual([
    ['grade', [-3, 12]],
    ['known', [1, 9]],
    ['count', [0, 7]]
  ]);
  await getFieldsFromTile({metadata, tileSource: {getTileData}});
  expect(getTileData).toHaveBeenCalledTimes(1);
});

test.each([
  ['int', false],
  ['int', true],
  ['float64', false],
  ['float64', true]
] as const)(
  'a complete %s source and an unbounded integer source share one sampled range (reverse %s)',
  async (type, reverse) => {
    const layers = [
      {name: 'roads', fields: [{name: 'grade', type, min: -5, max: 10}]},
      {name: 'trails', fields: [{name: 'grade', type: 'int'}]}
    ];
    const metadata = parseMetadata({
      minZoom: 0,
      layers: reverse ? layers.reverse() : layers
    } as any);
    const getTileData = jest.fn().mockResolvedValue([{properties: {grade: 42}}]);
    await getFieldsFromTile({metadata, tileSource: {getTileData}});
    expect(metadata?.fields[0].filterProps).toMatchObject({domain: [-5, 42], value: [-5, 42]});
  }
);

test.each([
  ['ISO strings', '2024-01-01T00:00:00Z', '2024-01-03T00:00:00Z'],
  ['Postgres strings', '2024-01-01 00:00:00+00', '2024-01-02 16:00:00-08'],
  ['epoch seconds', 1704067200, 1704240000],
  ['epoch seconds stored as strings', '1704067200', '1704240000'],
  ['epoch milliseconds', 1704067200000, 1704240000000]
])('getFieldsFromTile gives a sampled time field its real range: %s', async (_name, start, end) => {
  const metadata = parseMetadata({minZoom: 0, layers: []} as any);
  const getTileData = jest
    .fn()
    .mockResolvedValue([
      {properties: {time: end}},
      {properties: {time: start}},
      {properties: {time: null}},
      {properties: {}}
    ]);
  await getFieldsFromTile({metadata, tileSource: {getTileData}});
  const domain = [Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 3)];
  expect(metadata?.fields).toMatchObject([
    {
      name: 'time',
      type: ALL_FIELD_TYPES.timestamp,
      filterProps: {type: FILTER_TYPES.timeRange, domain, value: domain, gpu: true}
    }
  ]);
  // Sampled features are not dataset rows.
  expect(metadata?.fields[0].filterProps).not.toHaveProperty('mappedValue');
});
