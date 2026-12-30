// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {getFieldsFromData, idToPolygonGeo, latLngToCell} from '@kepler.gl/common-utils';
import {Binary, Int64, Table, TimestampMillisecond, Uint64, vectorFromArray} from 'apache-arrow';
import {
  datasetToFeatureCollection,
  processArrowTable,
  processCsvData,
  processGeojson
} from '@kepler.gl/processors';
import {convertGeometryToWKB} from '@loaders.gl/gis';
import {Response} from 'node-fetch';
import {ProtoDataset} from '@kepler.gl/types';
import {getFilterProps, timeToUnixMilli, validateInputData} from '@kepler.gl/utils';

import KeplerTable from './kepler-table';
import {aggregateValues} from './dataset-ops/aggregations';
import {
  DATASET_OPS_AGGREGATIONS,
  aggregationOptionsForField,
  defaultAggregationsForFields,
  groupByDataset,
  isDatasetOpsAggregationField,
  canMutateDatasetSchema,
  isTabularDatasetForOps,
  joinDatasets,
  makeResultProtoDataset,
  spatialJoinDatasets,
  suggestSpatialGeo,
  defaultSuitabilityWeights,
  isSuitabilityWeightField,
  suitabilityDataset,
  centroidsDataset
} from './dataset-ops';

function makeTable({
  id,
  fields,
  rows,
  type = 'local'
}: {
  id: string;
  fields: {name: string; type: string}[];
  rows: any[][];
  type?: string;
}) {
  const table = new KeplerTable({
    info: {id, label: id, type},
    color: [0, 0, 0]
  });
  table.updateSchema({
    fields: fields.map(field => ({
      name: field.name,
      type: field.type,
      analyzerType: field.type
    })),
    rows
  });
  return table;
}

function makeProfileTable(id: string, values: [string, unknown][]) {
  const data = processGeojson({
    type: 'FeatureCollection',
    features: values.map(([name, profile], i) => ({
      type: 'Feature',
      geometry: {type: 'Point', coordinates: [i, 0]},
      properties: {name, profile}
    }))
  });
  if (!data) {
    throw new Error('Could not import the GeoJSON dataset');
  }
  return new KeplerTable({info: {id, label: id}, color: [0, 0, 0]}).updateSchema(data);
}

function makeInt64Data(values: (bigint | null)[], type: Int64 | Uint64 = new Int64()) {
  const region = vectorFromArray(values.map(value => (value === null ? 'missing' : 'west')));
  const pop = vectorFromArray(values, type);
  return {
    fields: [
      {name: 'region', type: ALL_FIELD_TYPES.string},
      {name: 'pop', type: ALL_FIELD_TYPES.integer}
    ],
    cols: [region, pop],
    rows: [],
    arrowTable: new Table({region, pop})
  };
}

function importDerived(result: ProtoDataset) {
  return new KeplerTable({
    info: result.info,
    metadata: result.metadata,
    color: [0, 0, 0]
  }).updateSchema(result.data);
}

const square = (west: number, south: number, east: number, north: number) => ({
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south]
      ]
    ]
  }
});

describe('dataset-ops engine', () => {
  const originalResponse = globalThis.Response;
  beforeAll(() => {
    globalThis.Response = Response as any;
  });
  afterAll(() => {
    globalThis.Response = originalResponse;
  });

  test.each([undefined, true, false])(
    'makeResultProtoDataset supports normalizeBigInts=%s without changing source values',
    normalizeBigInts => {
      const values = [10n, 20, 0.5, null, 9007199254740993n];
      const source = makeTable({
        id: 'source',
        fields: [{name: 'value', type: ALL_FIELD_TYPES.integer}],
        rows: values.map(value => [value])
      });
      const result = makeResultProtoDataset({
        source,
        type: 'join',
        operationId: 'normalization-option',
        label: 'result',
        fields: [{name: 'value', type: ALL_FIELD_TYPES.integer, analyzerType: 'INT'}],
        rows: values.map(value => [value]),
        ...(normalizeBigInts === undefined ? {} : {normalizeBigInts})
      });
      const enabled = normalizeBigInts === true;
      expect(result.data.rows).toEqual(
        (enabled ? [10n, 20n, null, null, 9007199254740993n] : values).map(value => [value])
      );
      const derived = importDerived(result);
      expect(values.map((_, index) => derived.getValue('value', index))).toEqual(
        enabled ? [10, 20, null, null, 9007199254740992] : values
      );
      expect(source.dataContainer.flattenData()).toEqual(values.map(value => [value]));
      expect(source.getValue('value', 0)).toBe(10n);
    }
  );

  test.each([
    {
      values: ['09/17/2016', '12/31/2016', '01/02/2017'],
      format: 'M/D/YYYY',
      times: [Date.UTC(2016, 8, 17), Date.UTC(2016, 11, 31), Date.UTC(2017, 0, 2)],
      minimum: '09/17/2016',
      maximum: '01/02/2017'
    },
    {
      values: ['17/09/2016', '05/06/2016', '02/01/2016'],
      format: 'D/M/YYYY',
      times: [Date.UTC(2016, 8, 17), Date.UTC(2016, 5, 5), Date.UTC(2016, 0, 2)],
      minimum: '02/01/2016',
      maximum: '17/09/2016'
    }
  ])(
    'Group By extrema use inferred $format dates and preserve them on reload',
    ({values, format, times, minimum, maximum}) => {
      const fields = getFieldsFromData(
        values.map(value => ({group: 'west', value})),
        ['group', 'value']
      );
      const dataset = new KeplerTable({info: {id: 'dates'}, color: [0, 0, 0]});
      dataset.updateSchema({fields, rows: values.map(value => ['west', value])});
      expect(dataset.fields[1].format).toBe(format);
      // Time filters and extrema share this UTC conversion, regardless of host timezone.
      expect(values.map(value => timeToUnixMilli(value, fields[1].format))).toEqual(times);
      for (const [technique, expected] of [
        ['minimum', minimum],
        ['maximum', maximum]
      ] as const) {
        const result = groupByDataset(dataset, {
          fieldName: 'group',
          aggregations: {value: technique}
        });
        expect(result.data.rows).toEqual([['west', expected]]);
        expect(importDerived(result).fields[1].format).toBe(format);
      }
    }
  );

  test('boolean sums produce numeric fields and range filters in Group By and spatial joins', () => {
    const values = makeTable({
      id: 'boolean-values',
      fields: [
        {name: 'group', type: ALL_FIELD_TYPES.string},
        {name: 'enabled', type: ALL_FIELD_TYPES.boolean},
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real}
      ],
      rows: [
        ['yes', true, 0, 0],
        ['yes', true, 0, 0],
        ['no', false, 0, 0],
        ['missing', null, 0, 0]
      ]
    });
    const grouped = groupByDataset(values, {
      fieldName: 'group',
      aggregations: {enabled: DATASET_OPS_AGGREGATIONS.sum}
    });
    expect(grouped.data.rows).toEqual([
      ['yes', 2],
      ['no', 0],
      ['missing', null]
    ]);

    const polygons = makeTable({
      id: 'boolean-polygons',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[square(-1, -1, 1, 1)], [square(10, 10, 11, 11)]]
    });
    const joined = spatialJoinDatasets(polygons, values, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      aggregations: {enabled: DATASET_OPS_AGGREGATIONS.sum}
    });
    expect(joined.data.rows.map(row => row.slice(1))).toEqual([
      [4, 2],
      [0, null]
    ]);
    for (const result of [grouped, joined]) {
      const field = result.data.fields.find(field => field.name === 'enabled_sum');
      expect(field?.type).toBe(ALL_FIELD_TYPES.integer);
      const imported = importDerived(result);
      const importedField = imported.fields[imported.fields.length - 1];
      expect(imported.getValue('enabled_sum', 0)).toBe(2);
      expect(getFilterProps(importedField, {domain: [0, 2], step: 1})).toMatchObject({
        type: 'range',
        value: [0, 2]
      });
    }
    expect(values.getValue('enabled', 0)).toBe(true);
    expect(values.fields[1].type).toBe(ALL_FIELD_TYPES.boolean);
  });

  test('groupByDataset aggregates numeric and unique string values', () => {
    const dataset = makeTable({
      id: 'cities',
      fields: [
        {name: 'region', type: ALL_FIELD_TYPES.string},
        {name: 'pop', type: ALL_FIELD_TYPES.integer},
        {name: 'name', type: ALL_FIELD_TYPES.string}
      ],
      rows: [
        ['west', 10, 'a'],
        ['west', 20, 'b'],
        ['east', 40, 'c']
      ]
    });

    const result = groupByDataset(dataset, {
      fieldName: 'region',
      aggregations: {
        pop: DATASET_OPS_AGGREGATIONS.sum,
        name: DATASET_OPS_AGGREGATIONS.countUnique
      },
      resultId: 'cities-grouped',
      operationId: 'gb-1'
    });

    expect(result.info.id).toBe('cities-grouped');
    expect(result.metadata.derivedDataset).toEqual({
      type: 'groupBy',
      sourceDataIds: ['cities'],
      operationId: 'gb-1'
    });
    expect(result.data.fields.map(f => f.name)).toEqual(['region', 'pop_sum', 'name_countUnique']);
    const byRegion = Object.fromEntries(result.data.rows.map(row => [row[0], row]));
    expect(byRegion.west).toEqual(['west', 30, 2]);
    expect(byRegion.east).toEqual(['east', 40, 1]);
  });

  test('groupByDataset counts all distinct strings and returns zero for all-null groups', () => {
    const dataset = makeTable({
      id: 'categories',
      fields: [
        {name: 'region', type: ALL_FIELD_TYPES.string},
        {name: 'category', type: ALL_FIELD_TYPES.string}
      ],
      rows: [
        ['present', '__proto__'],
        ['present', 'constructor'],
        ['present', 'toString'],
        ['present', 'ordinary'],
        ['present', 'ordinary'],
        ['present', null],
        ['missing', null],
        ['missing', null]
      ]
    });

    const result = groupByDataset(dataset, {
      fieldName: 'region',
      aggregations: {category: DATASET_OPS_AGGREGATIONS.countUnique}
    });

    expect(result.data.rows).toEqual([
      ['present', 4],
      ['missing', 0]
    ]);
  });

  const december = '12/31/2025 10:00:00';
  const january = '01/01/2026 10:00:00';
  const januaryDate = new Date('2026-01-01T10:00:00Z');
  test.each([
    ['timestamp', 'M/D/YYYY H:m:s', [januaryDate, december, january], december, januaryDate],
    [
      'timestamp',
      'M/D/YYYY H:m:s',
      [null, 'invalid', january, december, Infinity],
      december,
      january
    ],
    ['timestamp', 'M/D/YYYY H:m:s', [null, undefined, 'invalid', NaN, Infinity], null, null],
    ['timestamp', 'M/D/YYYY H:m:s', [], null, null],
    [
      'timestamp',
      'YYYY-MM-DDTHH:mm:ssZ',
      ['2026-01-01T00:30:00+02:00', '2025-12-31T23:00:00Z'],
      '2026-01-01T00:30:00+02:00',
      '2025-12-31T23:00:00Z'
    ],
    [
      'timestamp',
      'YYYY-MM-DDTHH:mm:ssZ',
      ['2026-01-01T00:00:00+01:00', '2025-12-31T23:00:00Z'],
      '2026-01-01T00:00:00+01:00',
      '2026-01-01T00:00:00+01:00'
    ],
    ['timestamp', 'x', [1767261600, 1767175200], 1767175200, 1767261600],
    ['date', 'MM/DD/YYYY', ['01/01/2026', '12/31/2025'], '12/31/2025', '01/01/2026'],
    ['integer', '', [20, null, 10], 10, 20],
    ['string', '', ['z', null, 'a'], 'a', 'z']
  ] as const)(
    'Group By extrema preserve %s values with format %s: %j',
    (type, format, values, minimum, maximum) => {
      const dataset = new KeplerTable({info: {id: 'times'}, color: [0, 0, 0]});
      dataset.updateSchema({
        fields: [
          {name: 'group', type: 'string', analyzerType: 'string'},
          {name: 'value', type, analyzerType: type, format}
        ],
        rows: values.map(value => ['west', value])
      });
      for (const [technique, expected] of [
        ['minimum', minimum],
        ['maximum', maximum]
      ] as const) {
        const result = groupByDataset(dataset, {
          fieldName: 'group',
          aggregations: {value: technique}
        });
        expect(result.data.rows).toEqual(values.length ? [['west', expected]] : []);
        if (values.length) expect(result.data.rows[0][1]).toBe(expected);
        if (type === 'timestamp' || type === 'date') {
          expect(result.data.fields[1]).toMatchObject({type, format});
          const reloaded = new KeplerTable({info: result.info, color: [0, 0, 0]});
          reloaded.updateSchema(result.data);
          expect(reloaded.fields[1].format).toBe(format);
          if (format === 'x') {
            expect(reloaded.fields[1].valueAccessor({index: 0})).toBe(Number(expected) * 1000);
          }
        }
      }
      expect(values.map((_, i) => dataset.dataContainer.valueAt(i, 1))).toEqual(values);
    }
  );

  describe.each([new Int64(), new Uint64()])('Arrow %s Group By', arrowType => {
    test.each([
      [DATASET_OPS_AGGREGATIONS.sum, 30, 80],
      [DATASET_OPS_AGGREGATIONS.average, 15, 40],
      [DATASET_OPS_AGGREGATIONS.median, 15, 40]
    ] as const)('%s works before and after repeated updates', async (technique, first, next) => {
      const dataset = new KeplerTable({info: {id: 'int64'}, color: [0, 0, 0]});
      dataset.updateSchema(makeInt64Data([10n, 20n, null], arrowType));
      const config = {fieldName: 'region', aggregations: {pop: technique}};

      expect(groupByDataset(dataset, config).data.rows).toEqual([
        ['west', first],
        ['missing', null]
      ]);

      for (let i = 0; i < 2; i++) {
        const data = makeInt64Data([30n, 50n, null], arrowType);
        await dataset.update(data);
        const result = groupByDataset(dataset, config);
        expect(result.data.rows).toEqual([
          ['west', next],
          ['missing', null]
        ]);
        expect([0, 1, 2].map(index => dataset.dataContainer.valueAt(index, 1))).toEqual([
          30n,
          50n,
          null
        ]);
        expect([0, 1, 2].map(index => data.cols[1].get(index))).toEqual([30n, 50n, null]);

        const reloaded = new KeplerTable({info: result.info, color: [0, 0, 0]});
        await reloaded.importData({data: result.data});
        expect(reloaded.dataContainer.valueAt(0, 1)).toBe(next);
      }
    });
  });

  test.each([
    [DATASET_OPS_AGGREGATIONS.sum, 18014398509481984],
    [DATASET_OPS_AGGREGATIONS.average, 9007199254740992],
    [DATASET_OPS_AGGREGATIONS.median, 9007199254740992],
    [DATASET_OPS_AGGREGATIONS.minimum, 9007199254740992n],
    [DATASET_OPS_AGGREGATIONS.maximum, 9007199254740993n],
    [DATASET_OPS_AGGREGATIONS.countUnique, 2],
    [DATASET_OPS_AGGREGATIONS.count, 2]
  ] as const)('Int64 %s preserves source precision', (technique, expected) => {
    const values = [9007199254740992n, 9007199254740993n];
    const data = makeInt64Data(values);
    const dataset = new KeplerTable({info: {id: 'int64'}, color: [0, 0, 0]});
    dataset.updateSchema(data);

    const result = groupByDataset(dataset, {
      fieldName: 'region',
      aggregations: {pop: technique}
    });

    // Arithmetic uses Number precision; extrema and distinct counts retain exact BigInts.
    expect(result.data.rows).toEqual([['west', expected]]);
    expect([0, 1].map(index => dataset.dataContainer.valueAt(index, 1))).toEqual(values);
    expect([0, 1].map(index => data.cols[1].get(index))).toEqual(values);
  });

  test.each([
    [DATASET_OPS_AGGREGATIONS.sum, 30, 1],
    [DATASET_OPS_AGGREGATIONS.average, 15, 0.5],
    [DATASET_OPS_AGGREGATIONS.median, 15, 0.5]
  ] as const)('%s handles mixed numbers and missing values', (technique, numeric, boolean) => {
    expect(aggregateValues([10n, null, 20, undefined], technique)).toBe(numeric);
    expect(aggregateValues([true, false, null], technique)).toBe(boolean);
    expect(aggregateValues([], technique)).toBeNull();
    expect(aggregateValues([null, undefined], technique)).toBeNull();
  });

  test('groupByDataset keeps null groups distinct from the string __null__', () => {
    const dataset = makeTable({
      id: 'cities',
      fields: [
        {name: 'region', type: ALL_FIELD_TYPES.string},
        {name: 'pop', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [null, 1],
        [null, 2],
        ['__null__', 10],
        ['__null__', 20],
        ['west', 3]
      ]
    });

    const result = groupByDataset(dataset, {
      fieldName: 'region',
      aggregations: {pop: DATASET_OPS_AGGREGATIONS.sum}
    });

    const byRegion = Object.fromEntries(
      result.data.rows.map(row => [row[0] === null ? 'null' : String(row[0]), row])
    );
    expect(result.data.rows).toHaveLength(3);
    expect(byRegion.null).toEqual([null, 3]);
    expect(byRegion.__null__).toEqual(['__null__', 30]);
    expect(byRegion.west).toEqual(['west', 3]);
  });

  test('groupByDataset merges geojson geometries so the result stays mappable', () => {
    const dataset = makeTable({
      id: 'shapes',
      fields: [
        {name: 'region', type: ALL_FIELD_TYPES.string},
        {name: 'geom', type: ALL_FIELD_TYPES.geojson}
      ],
      rows: [
        ['west', square(-10, -10, 0, 0)],
        ['west', square(0, 0, 10, 10)],
        ['east', square(20, -10, 40, 10)]
      ]
    });

    const result = groupByDataset(dataset, {
      fieldName: 'region',
      aggregations: {geom: DATASET_OPS_AGGREGATIONS.merge}
    });

    expect(result.data.fields.map(field => ({name: field.name, type: field.type}))).toEqual([
      {name: 'region', type: ALL_FIELD_TYPES.string},
      {name: 'geom_merge', type: ALL_FIELD_TYPES.geojson}
    ]);
    const byRegion = Object.fromEntries(result.data.rows.map(row => [row[0], row[1]]));
    expect(byRegion.west.geometry.type).toBe('MultiPolygon');
    expect(byRegion.west.geometry.coordinates).toHaveLength(2);
    expect(byRegion.east.geometry.type).toBe('Polygon');
  });

  test.each([false, true])(
    'joining timestamped WKB preserves semantic fields (Arrow: %s)',
    useArrow => {
      const when = '2024-01-01T00:00:00.000Z';
      const [timestamp] = getFieldsFromData([{when}], ['when']);
      const metadata = new Map([['ARROW:extension:name', 'geoarrow.wkb']]);
      const bytes = new Uint8Array([
        1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 36, 64, 0, 0, 0, 0, 0, 0, 38, 64
      ]);
      const table = new Table({
        key: vectorFromArray(['match']),
        when: vectorFromArray([Date.UTC(2024, 0, 1)], new TimestampMillisecond()),
        geometry: vectorFromArray([bytes], new Binary())
      });
      table.schema.metadata.set(
        'geo',
        JSON.stringify({
          primary_column: 'geometry',
          columns: {geometry: {encoding: 'WKB'}}
        })
      );
      const data = useArrow
        ? processArrowTable({shape: 'arrow-table', data: table})
        : {
            fields: [
              {name: 'key', type: 'string', analyzerType: 'STRING'},
              timestamp,
              {name: 'geometry', type: 'geoarrow', analyzerType: 'GEOMETRY', metadata}
            ],
            rows: [['match', when, bytes]]
          };
      if (!data) throw new Error('Arrow data did not import');
      const source = new KeplerTable({info: {id: 'geoparquet'}, color: [0, 0, 0]}).updateSchema(
        data
      );
      const originalFields = source.fields.map(field => ({...field}));
      const joined = joinDatasets(source, source, {
        leftField: 'key',
        rightField: 'key',
        type: 'INNER'
      });
      for (const index of [1, 4]) {
        expect(joined.data.fields[index].format).toBe(source.fields[1].format);
      }
      const validated = validateInputData(joined.data);
      if (!validated) throw new Error('Joined data did not validate');
      for (const index of [2, 5]) {
        expect(validated.fields[index].type).toBe('geoarrow');
        expect(validated.fields[index].metadata).toEqual(metadata);
        expect(validated.rows[0][index]).toEqual(bytes);
      }
      expect(source.fields).toEqual(originalFields);
      const imported = new KeplerTable({color: [0, 0, 0]}).updateSchema(validated);
      expect(imported.fields[1].valueAccessor({index: 0})).toBe(Date.UTC(2024, 0, 1));
      expect(imported.fields[4].valueAccessor({index: 0})).toBe(Date.UTC(2024, 0, 1));
      expect(
        datasetToFeatureCollection(imported.dataContainer, imported.fields).features[0].geometry
      ).toEqual({
        type: 'Point',
        coordinates: [10, 11]
      });
    }
  );

  describe('zoned ISO timestamp keys', () => {
    const utc = '2024-01-01T00:00:00Z';
    const offset = '2023-12-31T19:00:00-05:00';
    const later = '2024-01-01T00:00:00.0001Z';

    function csv(rows: string) {
      const data = processCsvData(`time,amount\n${rows}`);
      if (!data) throw new Error('CSV import failed');
      return new KeplerTable({color: [0, 0, 0]}).updateSchema(data);
    }

    test('Group By averages equivalent offsets and preserves the first spelling', () => {
      const table = csv(`${utc},10\n${offset},20\n${later},40`);
      expect(
        groupByDataset(table, {fieldName: 'time', aggregations: {amount: 'average'}}).data.rows
      ).toEqual([
        [utc, 15],
        [later, 40]
      ]);
    });

    test('inner Join matches the same instant across CSVs and keeps the original cells', () => {
      const left = csv(`${utc},10\n${later},40`);
      const right = csv(`${offset},20`);
      const config = {leftField: 'time', rightField: 'time', type: 'INNER'} as const;
      expect(joinDatasets(left, right, config).data.rows).toEqual([[utc, 10, offset, 20]]);
      const text = makeTable({
        id: 'text',
        fields: [{name: 'time', type: 'string'}],
        rows: [[utc], [offset]]
      });
      expect(joinDatasets(left, text, config).data.rows).toEqual([[utc, 10, utc]]);
    });
  });

  test('grouping imported GeoJSON uses the value of structured keys', () => {
    const source = makeProfileTable('source', [
      ['a', {tier: 1, tags: ['a', 'b']}],
      ['b', {tier: 2, tags: ['a', 'b']}],
      ['c', {tags: ['a', 'b'], tier: 1}],
      ['d', {tier: 1, tags: ['b', 'a']}]
    ]);

    const result = groupByDataset(source, {fieldName: 'profile', aggregations: {name: 'count'}});
    expect(result.data.rows).toEqual([
      [{tier: 1, tags: ['a', 'b']}, 2],
      [{tier: 2, tags: ['a', 'b']}, 1],
      [{tier: 1, tags: ['b', 'a']}, 1]
    ]);
  });

  test('joining imported GeoJSON matches equivalent objects without matching scalar text', () => {
    const left = makeProfileTable('left', [
      ['a', {tier: 1, nested: {x: 3, y: 4}}],
      ['b', {tier: 2, nested: {x: 3, y: 4}}],
      ['c', {nested: {y: 4, x: 3}, tier: 1}],
      ['d', {tier: 3}]
    ]);
    const right = makeProfileTable('right', [
      ['one', {nested: {y: 4, x: 3}, tier: 1}],
      ['two', {tier: 2, nested: {x: 3, y: 4}}],
      ['text', '[object Object]'],
      ['serialized-text', '\0{"tier":3}']
    ]);

    const result = joinDatasets(left, right, {
      leftField: 'profile',
      rightField: 'profile',
      leftColumns: ['name'],
      rightColumns: ['name'],
      type: 'LEFT'
    });
    expect(result.data.rows).toEqual([
      ['a', 'one'],
      ['b', 'two'],
      ['c', 'one'],
      ['d', null]
    ]);
  });

  test('joinDatasets supports LEFT, INNER, and FULL with null keys', () => {
    const left = makeTable({
      id: 'orders',
      fields: [
        {name: 'id', type: ALL_FIELD_TYPES.string},
        {name: 'city', type: ALL_FIELD_TYPES.string}
      ],
      rows: [
        ['1', 'sf'],
        ['2', null],
        ['3', 'nyc']
      ]
    });
    const right = makeTable({
      id: 'cities',
      fields: [
        {name: 'city', type: ALL_FIELD_TYPES.string},
        {name: 'pop', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        ['sf', 100],
        ['la', 50]
      ]
    });

    const leftJoin = joinDatasets(left, right, {
      leftField: 'city',
      rightField: 'city',
      type: 'LEFT',
      resultId: 'left-join'
    });
    expect(leftJoin.data.rows).toHaveLength(3);
    expect(leftJoin.data.rows[0][3]).toBe(100);
    expect(leftJoin.data.rows[1][3]).toBeNull();
    expect(leftJoin.data.rows[2][3]).toBeNull();

    const innerJoin = joinDatasets(left, right, {
      leftField: 'city',
      rightField: 'city',
      type: 'INNER'
    });
    expect(innerJoin.data.rows).toHaveLength(1);
    expect(innerJoin.data.rows[0][0]).toBe('1');

    const fullJoin = joinDatasets(left, right, {
      leftField: 'city',
      rightField: 'city',
      type: 'FULL'
    });
    expect(fullJoin.data.rows).toHaveLength(4);
    expect(fullJoin.data.rows.some(row => row[0] === null && row[3] === 50)).toBe(true);
    expect(fullJoin.metadata.derivedDataset.type).toBe('join');
    expect(fullJoin.metadata.derivedDataset.sourceDataIds).toEqual(['orders', 'cities']);
  });

  test('joinDatasets leftColumns and rightColumns omit unselected fields', () => {
    const left = makeTable({
      id: 'orders',
      fields: [
        {name: 'id', type: ALL_FIELD_TYPES.string},
        {name: 'city', type: ALL_FIELD_TYPES.string}
      ],
      rows: [['1', 'sf']]
    });
    const right = makeTable({
      id: 'cities',
      fields: [
        {name: 'city', type: ALL_FIELD_TYPES.string},
        {name: 'pop', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [['sf', 100]]
    });

    const result = joinDatasets(left, right, {
      leftField: 'city',
      rightField: 'city',
      type: 'LEFT',
      leftColumns: ['city'],
      rightColumns: []
    });
    expect(result.data.fields.map(field => field.name)).toEqual(['city']);
    expect(result.data.rows[0]).toEqual(['sf']);
  });

  describe.each([new Int64(), new Uint64()])('derived Arrow %s numeric access', arrowType => {
    test.each(['LEFT', 'INNER', 'FULL'] as const)(
      '%s join preserves raw values on both sides',
      type => {
        const left = new KeplerTable({info: {id: 'left'}, color: [0, 0, 0]}).updateSchema(
          makeInt64Data([10n, 20n, null], arrowType)
        );
        const right = new KeplerTable({
          info: {id: 'right', label: 'right'},
          color: [0, 0, 0]
        }).updateSchema(makeInt64Data([10n, 20n, 30n, null], arrowType));
        const result = joinDatasets(left, right, {leftField: 'pop', rightField: 'pop', type});
        const table = importDerived(result);
        const raw = table.dataContainer.flattenData().map(row => [row[1], row[3]]);
        expect(raw).toEqual([
          [10n, 10n],
          [20n, 20n],
          ...(type !== 'INNER' ? [[null, null]] : []),
          ...(type === 'FULL'
            ? [
                [null, 30n],
                [null, null]
              ]
            : [])
        ]);
        for (const index of [1, 3]) {
          const field = table.fields[index];
          expect(table.getColumnFilterProps(field.name)?.domain).toEqual(
            index === 3 && type === 'FULL' ? [10, 30] : [10, 20]
          );
          expect(field.valueAccessor({index: 0})).toBe(10);
          const accessRow = field.valueAccessor as (row: {index: number} | any[]) => unknown;
          expect(accessRow(table.dataContainer.rowAsArray(0))).toBe(10);
          expect(table.getColumnLayerDomain(field, 'linear')).toEqual(
            index === 3 && type === 'FULL' ? [10, 30] : [10, 20]
          );
        }
        expect(table.dataContainer.flattenData().map(row => [row[1], row[3]])).toEqual(raw);
        expect([0, 1, 2].map(index => left.dataContainer.valueAt(index, 1))).toEqual([
          10n,
          20n,
          null
        ]);
      }
    );
  });

  test.each([true, false])('numeric access keeps unsafe join keys exact (Arrow: %s)', useArrow => {
    const values = [9007199254740992n, 9007199254740993n];
    const data = makeInt64Data(values);
    const source = new KeplerTable({info: {id: 'large'}, color: [0, 0, 0]}).updateSchema(
      useArrow ? data : {fields: data.fields, rows: values.map(value => ['west', value])}
    );
    const table = importDerived(
      joinDatasets(source, source, {
        leftField: 'pop',
        rightField: 'pop',
        type: 'INNER'
      })
    );
    expect(table.dataContainer.numRows()).toBe(2);
    expect([0, 1].map(index => table.dataContainer.valueAt(index, 1))).toEqual([
      9007199254740992n,
      9007199254740993n
    ]);
    expect([0, 1].map(index => table.fields[1].valueAccessor({index}))).toEqual([
      9007199254740992, 9007199254740992
    ]);
    expect(
      joinDatasets(table, source, {leftField: 'pop', rightField: 'pop', type: 'INNER'}).data.rows
    ).toHaveLength(2);
  });

  test.each([[], [null, null], [10, 20, null]].map(values => [values]))(
    'derived numeric columns without BigInts stay unchanged: %j',
    values => {
      const rows = values.map((value, index) => [String(index), value]);
      const source = makeTable({
        id: 'numeric',
        fields: [
          {name: 'id', type: 'string'},
          {name: 'pop', type: 'integer'}
        ],
        rows
      });
      const table = importDerived(
        joinDatasets(source, source, {
          leftField: 'id',
          rightField: 'id',
          type: 'LEFT',
          rightColumns: []
        })
      );
      expect(table.dataContainer.flattenData()).toEqual(rows);
      expect(values.map((_, index) => table.getValue('pop', index))).toEqual(values);
      expect(() => table.getColumnFilterProps('pop')).not.toThrow();
    }
  );

  test.each(['integer', 'real'])(
    'derived %s BigInt columns normalize incompatible cells to null',
    type => {
      const values = [
        null,
        10n,
        20,
        0.5,
        NaN,
        Infinity,
        -Infinity,
        Number.MAX_SAFE_INTEGER + 1,
        '30',
        true,
        undefined,
        -0,
        -42
      ];
      const expected = [null, 10n, 20n, null, null, null, null, null, null, null, null, 0n, -42n];
      const geometry = square(0, 0, 1, 1);
      const rows = values.map((value, index) => [String(index), value, index + 0.5, geometry]);
      const original = rows.map(row => row.slice());
      const source = makeTable({
        id: 'mixed',
        fields: [
          {name: 'id', type: 'string'},
          {name: 'value', type},
          {name: 'ordinary', type: 'real'},
          {name: 'geometry', type: 'geojson'}
        ],
        rows
      });
      const joined = importDerived(
        joinDatasets(source, source, {
          leftField: 'id',
          rightField: 'id',
          type: 'INNER',
          rightColumns: ['value']
        })
      );
      expect(joined.length).toBe(values.length);
      for (const column of [1, 4]) {
        expect(values.map((_, index) => joined.dataContainer.valueAt(index, column))).toEqual(
          expected
        );
        const field = joined.fields[column];
        expect(joined.getColumnFilterProps(field.name)?.domain).toEqual([-42, 20]);
        expect(joined.getColumnLayerDomain(field, 'linear')).toEqual([-42, 20]);
        expect(expected.map((_, index) => field.valueAccessor({index}))).toEqual(
          expected.map(value => (value === null ? null : Number(value)))
        );
      }
      expect(joined.dataContainer.valueAt(3, 2)).toBe(3.5);
      expect(joined.dataContainer.valueAt(3, 3)).toBe(geometry);
      const grouped = importDerived(
        groupByDataset(source, {
          fieldName: 'id',
          aggregations: {value: 'maximum'}
        })
      );
      expect(grouped.length).toBe(values.length);
      expect(values.map((_, index) => grouped.dataContainer.valueAt(index, 1))).toEqual(expected);
      expect(source.dataContainer.flattenData()).toEqual(original);
      expect(Object.is(source.dataContainer.valueAt(11, 1), -0)).toBe(true);
    }
  );

  test('derived BigInt normalization accepts safe Number boundaries only in numeric fields', () => {
    const values = [
      10n,
      Number.MIN_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER - 1,
      Number.MAX_SAFE_INTEGER + 1
    ];
    const rows = values.map((value, index) => [String(index), value, value]);
    const source = makeTable({
      id: 'boundaries',
      fields: [
        {name: 'id', type: 'string'},
        {name: 'value', type: 'integer'},
        {name: 'text', type: 'string'}
      ],
      rows
    });
    const result = importDerived(
      joinDatasets(source, source, {
        leftField: 'id',
        rightField: 'id',
        type: 'INNER',
        rightColumns: []
      })
    );
    expect(values.map((_, index) => result.dataContainer.valueAt(index, 1))).toEqual([
      10n,
      -9007199254740991n,
      9007199254740991n,
      null,
      null
    ]);
    expect(values.map((_, index) => result.getValue('text', index))).toEqual(values);
    expect(source.dataContainer.flattenData()).toEqual(rows);
  });

  test('derived Group By and suitability retain exact cells with numeric access', () => {
    const source = new KeplerTable({info: {id: 'source'}, color: [0, 0, 0]}).updateSchema(
      makeInt64Data([10n, 20n, null])
    );
    const results = [
      groupByDataset(source, {fieldName: 'pop', aggregations: {region: 'count'}}),
      groupByDataset(source, {fieldName: 'region', aggregations: {pop: 'maximum'}}),
      suitabilityDataset(source, {weights: {pop: 1}})
    ];
    for (const result of results) {
      const table = importDerived(result);
      for (const field of table.fields.filter(
        field => field.type === 'integer' || field.type === 'real'
      )) {
        for (let index = 0; index < table.dataContainer.numRows(); index++) {
          const raw = table.dataContainer.valueAt(index, field.fieldIdx);
          expect(field.valueAccessor({index})).toBe(typeof raw === 'bigint' ? Number(raw) : raw);
        }
        expect(() => table.getColumnFilterProps(field.name)).not.toThrow();
      }
      expect(table.dataContainer.flattenData()).toEqual(result.data.rows);
    }
    expect(source.dataContainer.valueAt(1, 1)).toBe(20n);
  });

  test('spatial join copied integers and extrema retain numeric access', () => {
    const polygons = makeTable({
      id: 'polygons',
      fields: [
        {name: 'geom', type: 'geojson'},
        {name: 'pop', type: 'integer'}
      ],
      rows: [
        [square(0, 0, 1, 1), 10n],
        [square(2, 2, 3, 3), 20n]
      ]
    });
    const result = spatialJoinDatasets(polygons, polygons, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      aggregations: {pop: 'maximum'}
    });
    const table = importDerived(result);
    for (const name of ['pop', 'pop_maximum']) {
      expect(table.getColumnFilterProps(name)?.domain).toEqual([10, 20]);
      expect(table.getValue(name, 0)).toBe(10);
      expect(table.dataContainer.valueAt(0, table.getColumnFieldIdx(name))).toBe(10n);
    }
    expect(polygons.dataContainer.valueAt(1, 1)).toBe(20n);
  });

  test('Spatial Join matches GeoParquet polygons on either side and retains target geometry', () => {
    const polygon = square(0, 0, 4, 4).geometry;
    const bytes = new Uint8Array(
      convertGeometryToWKB({type: 'Polygon', coordinates: polygon.coordinates})
    );
    const arrow = new Table({
      geometry: vectorFromArray([null, new Uint8Array([1, 3]), bytes], new Binary()),
      id: vectorFromArray(['missing', 'truncated', 'crop'])
    });
    arrow.schema.metadata.set(
      'geo',
      JSON.stringify({
        version: '1.1.0',
        primary_column: 'geometry',
        columns: {geometry: {encoding: 'WKB', geometry_types: ['Polygon']}}
      })
    );
    const data = processArrowTable({shape: 'arrow-table', data: arrow});
    if (!data) throw new Error('GeoParquet schema did not import');
    const crops = new KeplerTable({info: {id: 'crops'}, color: [0, 0, 0]}).updateSchema(data);
    const geometry = suggestSpatialGeo(crops.fields);
    expect(geometry).toEqual({kind: 'geojson', fieldName: 'geometry'});
    if (!geometry) throw new Error('Missing GeoParquet geometry');
    const points = makeTable({
      id: 'points',
      fields: [
        {name: 'point', type: 'point'},
        {name: 'id', type: 'string'}
      ],
      rows: [
        [[1, 2], 'inside'],
        [[5, 2], 'outside']
      ]
    });
    const point = {kind: 'geojson' as const, fieldName: 'point'};
    const targets = spatialJoinDatasets(crops, points, {
      leftGeo: geometry,
      rightGeo: point,
      aggregations: {id: 'count'}
    });
    expect(targets.data.rows.map(row => row[2])).toEqual([0, 0, 1]);
    expect(targets.data.rows[2][0]).toEqual(bytes);
    const reverse = spatialJoinDatasets(points, importDerived(targets), {
      leftGeo: point,
      rightGeo: geometry,
      aggregations: {id: 'count'}
    });
    expect(reverse.data.rows.map(row => row[2])).toEqual([1, 0]);
  });

  test.each([
    {format: 'GeoJSON', west: square(-10, -10, 10, 10), east: square(20, -10, 40, 10)},
    {
      format: 'WKT',
      west: 'POLYGON ((-10 -10, 10 -10, 10 10, -10 10, -10 -10))',
      east: 'POLYGON ((20 -10, 40 -10, 40 10, 20 10, 20 -10))'
    },
    {
      format: 'MultiPolygon WKT',
      west: 'MULTIPOLYGON (((-10 -10, 10 -10, 10 10, -10 10, -10 -10)))',
      east: 'MULTIPOLYGON (((20 -10, 40 -10, 40 10, 20 10, 20 -10)))'
    },
    {
      format: 'GeoJSON string',
      west: JSON.stringify(square(-10, -10, 10, 10)),
      east: JSON.stringify(square(20, -10, 40, 10).geometry)
    }
  ])('spatialJoinDatasets joins points contained by $format polygons', ({west, east}) => {
    const polygons = makeTable({
      id: 'polys',
      fields: [
        {name: 'name', type: ALL_FIELD_TYPES.string},
        {name: 'geom', type: ALL_FIELD_TYPES.geojson}
      ],
      rows: [
        ['west', west],
        ['east', east]
      ]
    });
    const points = makeTable({
      id: 'pts',
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [0, 0, 10],
        [0, 30, 5],
        [50, 50, 99]
      ]
    });

    const result = spatialJoinDatasets(polygons, points, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum},
      resultId: 'pip'
    });

    expect(result.data.rows).toHaveLength(2);
    expect(result.data.rows[0][2]).toBe(1);
    expect(result.data.rows[0][3]).toBe(10);
    expect(result.data.rows[1][2]).toBe(1);
    expect(result.data.rows[1][3]).toBe(5);
    expect(result.data.rows.map(row => row[1])).toEqual([west, east]);
    expect(polygons.dataContainer.valueAt(0, 1)).toBe(west);
    expect(polygons.dataContainer.valueAt(1, 1)).toBe(east);
    expect(result.metadata.derivedDataset.type).toBe('spatialJoin');
  });

  test.each([
    ['timestamp', 'M/D/YYYY', ['2/1/2026', '12/1/2026'], '2/1/2026', '12/1/2026'],
    ['date', 'MM/DD/YYYY', ['01/01/2026', '12/31/2025'], '12/31/2025', '01/01/2026'],
    ['timestamp', 'x', [1767261600, 1767175200], 1767175200, 1767261600],
    [
      'timestamp',
      'YYYY-MM-DDTHH:mm:ssZ',
      ['2026-01-01T00:30:00+02:00', '2025-12-31T23:00:00Z'],
      '2026-01-01T00:30:00+02:00',
      '2025-12-31T23:00:00Z'
    ],
    ['timestamp', 'X', [1767261600000, 1767175200000], 1767175200000, 1767261600000],
    ['timestamp', 'M/D/YYYY H:m:s', [januaryDate, december, january], december, januaryDate],
    ['timestamp', 'M/D/YYYY', [null, 'invalid', '12/1/2026', '2/1/2026'], '2/1/2026', '12/1/2026'],
    ['timestamp', 'M/D/YYYY', [null, undefined, 'invalid', NaN, Infinity], null, null],
    ['timestamp', 'M/D/YYYY', [], null, null],
    ['integer', '', [20, null, 10], 10, 20],
    ['string', '', ['z', null, 'a'], 'a', 'z']
  ] as const)(
    'spatial join extrema compare %s values with format %s',
    (type, format, values, minimum, maximum) => {
      const left = makeTable({
        id: 'areas',
        fields: [{name: 'geometry', type: 'geojson'}],
        rows: [[square(-1, -1, 1, 1)], [square(10, 10, 11, 11)]]
      });
      const right = new KeplerTable({info: {id: 'times'}, color: [0, 0, 0]}).updateSchema({
        fields: [
          {name: 'point', type: 'geojson'},
          {name: 'value', type, format}
        ],
        rows: values.map(value => [{type: 'Point', coordinates: [0, 0]}, value])
      });
      for (const [technique, expected] of [
        ['minimum', minimum],
        ['maximum', maximum]
      ] as const) {
        const result = spatialJoinDatasets(left, right, {
          leftGeo: {kind: 'geojson', fieldName: 'geometry'},
          rightGeo: {kind: 'geojson', fieldName: 'point'},
          aggregations: {value: technique}
        });
        expect(result.data.rows.map(row => row.slice(1))).toEqual([
          [values.length, expected],
          [0, null]
        ]);
        if (type === 'timestamp' || type === 'date') {
          expect(result.data.fields[2]).toMatchObject({type, format});
          const restored = importDerived(result);
          expect(restored.fields[2].format).toBe(format);
          if (expected !== null) {
            expect(restored.fields[2].valueAccessor({index: 0})).toBe(
              type === 'timestamp' ? timeToUnixMilli(expected, format) : expected
            );
          }
        }
      }
      expect(right.dataContainer.flattenData().map(row => row[1])).toEqual(values);
    }
  );

  test('spatial joins ignore missing coordinates without rejecting zero or numeric strings', () => {
    const polygons = makeTable({
      id: 'polys',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[square(-1, -1, 1, 1)]]
    });
    const points = makeTable({
      id: 'pts',
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [0, 0, 2],
        ['0', '0', 3],
        [null, null, 100],
        [null, 0, 100],
        [0, undefined, 100],
        ['', '', 100],
        ['  ', 0, 100],
        [false, false, 100],
        [[], [], 100],
        [NaN, 0, 100],
        [0, Infinity, 100],
        ['invalid', 0, 100]
      ]
    });
    const result = spatialJoinDatasets(polygons, points, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum}
    });
    expect(result.data.rows[0].slice(1)).toEqual([2, 5]);
    const reverse = spatialJoinDatasets(points, polygons, {
      leftGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      predicate: 'within',
      aggregations: {}
    });
    expect(reverse.data.rows.map(row => row[3])).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test('Spatial Join counts zero unique values for unmatched or all-null matches', () => {
    const points = makeTable({
      id: 'points',
      fields: [
        {name: 'group', type: ALL_FIELD_TYPES.string},
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real}
      ],
      rows: [
        ['all', 0, 0],
        ['all', 10, 10],
        ['all', 20, 20]
      ]
    });
    const polygons = makeTable({
      id: 'polygons',
      fields: [
        {name: 'geom', type: ALL_FIELD_TYPES.geojson},
        {name: 'name', type: ALL_FIELD_TYPES.string},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [square(-1, -1, 1, 1), 'square', 6],
        [square(19, 19, 21, 21), null, null]
      ]
    });

    const joined = spatialJoinDatasets(points, polygons, {
      leftGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      aggregations: {
        name: DATASET_OPS_AGGREGATIONS.countUnique,
        value: DATASET_OPS_AGGREGATIONS.average
      }
    });
    expect(joined.data.rows.map(row => row.slice(-3))).toEqual([
      [1, 1, 6],
      [0, 0, null],
      [1, 0, null]
    ]);

    const grouped = groupByDataset(importDerived(joined), {
      fieldName: 'group',
      aggregations: {
        count: DATASET_OPS_AGGREGATIONS.average,
        name_countUnique: DATASET_OPS_AGGREGATIONS.average
      }
    });
    expect(grouped.data.rows).toEqual([['all', 2 / 3, 1 / 3]]);
  });

  test('spatialJoinDatasets leftColumns omits unselected attributes and keeps geometry', () => {
    const polygons = makeTable({
      id: 'polys',
      fields: [
        {name: 'name', type: ALL_FIELD_TYPES.string},
        {name: 'geom', type: ALL_FIELD_TYPES.geojson}
      ],
      rows: [['west', square(-10, -10, 10, 10)]]
    });
    const points = makeTable({
      id: 'pts',
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [[0, 0, 10]]
    });

    const result = spatialJoinDatasets(polygons, points, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum},
      leftColumns: []
    });

    expect(result.data.fields.map(field => field.name)).toEqual(['geom', 'count', 'value_sum']);
    expect(result.data.rows[0]).toHaveLength(3);
  });

  describe('spatial join uses the source geometry', () => {
    const geo = {kind: 'geojson', fieldName: 'geom'} as const;
    const table = (id: string, geometries: unknown[]) =>
      makeTable({
        id,
        fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
        rows: geometries.map(geometry => [geometry])
      });
    const line = (coordinates: number[][]) => ({type: 'LineString', coordinates});
    const point = (coordinates: number[]) => ({type: 'Point', coordinates});
    const area = table('square', [square(-1, -1, 1, 1)]);

    test('intersects the actual line, not where its vertices average out', () => {
      const lines = table('lines', [
        line([
          [-3, 0],
          [0, 0]
        ]),
        line([
          [-2, -2],
          [-2, 2],
          [2, 2],
          [2, -2]
        ]),
        line([
          [-3, 0],
          [3, 0]
        ]),
        line([
          [-3, 1],
          [-1, 1]
        ]),
        {
          type: 'MultiLineString',
          coordinates: [
            [
              [-3, 0],
              [0, 0]
            ],
            [
              [5, 5],
              [6, 6]
            ]
          ]
        },
        line([
          [-3, 4],
          [3, 4]
        ])
      ]);
      const config = {leftGeo: geo, rightGeo: geo, aggregations: {}};
      const forward = spatialJoinDatasets(lines, area, config);
      const reverse = spatialJoinDatasets(area, lines, config);
      expect(forward.data.rows.map(row => row[1])).toEqual([1, 0, 1, 1, 1, 0]);
      expect(reverse.data.rows[0][1]).toBe(4);
    });

    test('joins bare collections from GeoJSON objects, JSON text and WKT once per row', () => {
      const geometry = {type: 'GeometryCollection', geometries: [point([0, 0]), point([0.5, 0])]};
      const inputs = table('collections', [
        geometry,
        JSON.stringify(geometry),
        'GEOMETRYCOLLECTION (POINT (0 0), POINT (0.5 0))'
      ]);
      const config = {leftGeo: geo, rightGeo: geo, aggregations: {}};
      expect(spatialJoinDatasets(inputs, area, config).data.rows.map(row => row[1])).toEqual([
        1, 1, 1
      ]);
      expect(spatialJoinDatasets(area, inputs, config).data.rows[0][1]).toBe(3);
    });

    test('retains usable paths in multipart lines and individual points in MultiPoint rows', () => {
      const multipart = {
        type: 'MultiLineString',
        coordinates: [
          [
            [-3, 0],
            [3, 0]
          ],
          [[0, 0]]
        ]
      };
      const inputs = table('parts', [
        multipart,
        {type: 'GeometryCollection', geometries: [multipart]},
        {type: 'MultiLineString', coordinates: [[[0, 0]]]},
        {
          type: 'MultiPoint',
          coordinates: [
            [0, 0],
            [10, 0]
          ]
        },
        {
          type: 'MultiPoint',
          coordinates: [
            [-2, 0],
            [2, 0]
          ]
        }
      ]);
      const config = {leftGeo: geo, rightGeo: geo, aggregations: {}};
      expect(spatialJoinDatasets(inputs, area, config).data.rows.map(row => row[1])).toEqual([
        1, 1, 0, 1, 0
      ]);
      expect(spatialJoinDatasets(area, inputs, config).data.rows[0][1]).toBe(3);
    });

    test('intersects nested collections in either input, counting each row only once', () => {
      const collections = table('collections', [
        {
          type: 'Feature',
          properties: {label: 'target'},
          geometry: {
            type: 'GeometryCollection',
            geometries: [
              point([0, 0]),
              {type: 'GeometryCollection', geometries: [point([0.5, 0]), point([10, 10])]}
            ]
          }
        },
        {
          type: 'Feature',
          geometry: {type: 'GeometryCollection', geometries: [point([10, 10])]},
          properties: {}
        },
        {type: 'Feature', geometry: {type: 'GeometryCollection', geometries: []}, properties: {}},
        {
          type: 'Feature',
          geometry: {type: 'GeometryCollection', geometries: [null]},
          properties: {}
        }
      ]);
      const config = {
        leftGeo: geo,
        rightGeo: geo,
        predicate: 'intersects',
        aggregations: {}
      } as const;
      const forward = spatialJoinDatasets(collections, area, config);
      const reverse = spatialJoinDatasets(area, collections, config);
      expect(forward.data.rows.map(row => row[1])).toEqual([1, 0, 0, 0]);
      expect(reverse.data.rows[0][1]).toBe(1);
    });
  });

  test('spatialJoinDatasets joins points contained by H3 cells', () => {
    const cell = latLngToCell(37.77, -122.42, 8);
    const hexes = makeTable({
      id: 'hexes',
      fields: [
        {name: 'hex', type: ALL_FIELD_TYPES.h3},
        {name: 'label', type: ALL_FIELD_TYPES.string}
      ],
      rows: [[cell, 'sf']]
    });
    const points = makeTable({
      id: 'pts',
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [37.77, -122.42, 3],
        [0, 0, 1]
      ]
    });

    const result = spatialJoinDatasets(hexes, points, {
      leftGeo: {kind: 'h3', fieldName: 'hex'},
      rightGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum}
    });

    expect(result.data.rows[0][2]).toBe(1);
    expect(result.data.rows[0][3]).toBe(3);
  });

  test('H3 cells inside an empty polygon hole do not intersect its filled area', () => {
    const x = -122.41845932318311;
    const y = 37.77670234943567;
    const shell = square(x - 0.006, y - 0.004, x + 0.006, y + 0.004);
    const hole = [
      [x + 0.003, y + 0.002],
      [x + 0.003, y - 0.002],
      [x - 0.003, y - 0.002],
      [x - 0.003, y + 0.002],
      [x + 0.003, y + 0.002]
    ];
    const donut = {
      ...shell,
      geometry: {...shell.geometry, coordinates: [...shell.geometry.coordinates, hole]}
    };
    const insideCell = square(x - 0.0001, y - 0.0001, x + 0.0001, y + 0.0001);
    const hexes = makeTable({
      id: 'cells',
      fields: [{name: 'hex', type: ALL_FIELD_TYPES.h3}],
      rows: [['8928308280fffff']]
    });
    const polygons = makeTable({
      id: 'areas',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[donut], [shell], [insideCell], [square(0, 0, 1, 1)]]
    });
    const geo = {kind: 'geojson', fieldName: 'geom'} as const;
    const h3 = {kind: 'h3', fieldName: 'hex'} as const;
    const forward = spatialJoinDatasets(hexes, polygons, {
      leftGeo: h3,
      rightGeo: geo,
      aggregations: {}
    });
    const reverse = spatialJoinDatasets(polygons, hexes, {
      leftGeo: geo,
      rightGeo: h3,
      aggregations: {}
    });
    expect(forward.data.rows[0][1]).toBe(2);
    expect(reverse.data.rows.map(row => row[1])).toEqual([0, 1, 1, 0]);
  });

  describe('H3 cells within GeoJSON polygons', () => {
    const x = -122.41845932318311;
    const y = 37.77670234943567;
    const cell = '8928308280fffff';
    const solid = square(x - 0.006, y - 0.004, x + 0.006, y + 0.004);
    const tiny = square(x - 0.0001, y - 0.0001, x + 0.0001, y + 0.0001);
    // Small hole inside the cell but away from its center and vertices.
    const offCenterHole = square(x + 0.00015, y, x + 0.00025, y + 0.0001);
    const donut = {
      ...solid,
      geometry: {
        ...solid.geometry,
        coordinates: [
          solid.geometry.coordinates[0],
          offCenterHole.geometry.coordinates[0].slice().reverse()
        ]
      }
    };
    const geo = {kind: 'geojson', fieldName: 'geom'} as const;
    const h3 = {kind: 'h3', fieldName: 'hex'} as const;
    const hexes = makeTable({
      id: 'cells',
      fields: [{name: 'hex', type: ALL_FIELD_TYPES.h3}],
      rows: [[cell]]
    });
    const areas = (feature: unknown) =>
      makeTable({
        id: 'areas',
        fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
        rows: [[feature]]
      });

    test.each([
      ['a containing polygon', solid, 1],
      [
        'a polygon with XYZ bounds',
        {
          ...solid,
          bbox: [x - 0.006, y - 0.004, -200, x + 0.006, y + 0.004, 100],
          geometry: {
            ...solid.geometry,
            coordinates: [
              solid.geometry.coordinates[0].map(([lng, lat], i) => [lng, lat, i === 1 ? 100 : -200])
            ]
          }
        },
        1
      ],
      ['the same boundary', idToPolygonGeo({id: cell}, {isClosed: true}), 1],
      ['a polygon that only contains the H3 center', tiny, 0],
      ['a hole entirely inside the cell', donut, 0],
      [
        'one component of a MultiPolygon',
        {
          ...solid,
          geometry: {
            type: 'MultiPolygon',
            coordinates: [solid.geometry.coordinates, square(0, 0, 1, 1).geometry.coordinates]
          }
        },
        1
      ]
    ])('matches a cell within %s', (_label, feature, expected) => {
      const result = spatialJoinDatasets(hexes, areas(feature), {
        leftGeo: h3,
        rightGeo: geo,
        predicate: 'within',
        aggregations: {}
      });
      expect(result.data.rows[0][1]).toBe(expected);
    });

    test('checks a concave notch that enters between cell vertices', () => {
      const [sw, se, ne, nw] = solid.geometry.coordinates[0];
      const notch = {
        type: 'Polygon',
        coordinates: [[sw, se, [se[0], y], [x, y], [se[0], y + 0.0001], ne, nw, sw]]
      };
      const result = spatialJoinDatasets(hexes, areas(notch), {
        leftGeo: h3,
        rightGeo: geo,
        predicate: 'within',
        aggregations: {}
      });
      expect(result.data.rows[0][1]).toBe(0);
    });

    test('distinguishes neighboring cells and mixed resolutions at the same boundary', () => {
      const cells = makeTable({
        id: 'cells',
        fields: [{name: 'hex', type: ALL_FIELD_TYPES.h3}],
        rows: [
          [cell],
          ['89283082803ffff'],
          [latLngToCell(y, x, 7)],
          [latLngToCell(y, x, 12)],
          [cell]
        ]
      });
      const polygons = makeTable({
        id: 'areas',
        fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
        rows: [[solid], [square(x - 0.1, y - 0.1, x + 0.1, y + 0.1)]]
      });
      const result = spatialJoinDatasets(cells, polygons, {
        leftGeo: h3,
        rightGeo: geo,
        predicate: 'within',
        aggregations: {}
      });
      expect(result.data.rows.map(row => row[1])).toEqual([2, 1, 1, 2, 2]);
    });

    test('preserves center matching for an unsplit cell crossing the antimeridian', () => {
      const cells = makeTable({
        id: 'cells',
        fields: [{name: 'hex', type: ALL_FIELD_TYPES.h3}],
        rows: [['867eb5727ffffff']]
      });
      const result = spatialJoinDatasets(cells, areas(square(179.984, -0.012, 179.986, -0.01)), {
        leftGeo: h3,
        rightGeo: geo,
        predicate: 'within',
        aggregations: {}
      });
      expect(result.data.rows[0][1]).toBe(1);
    });

    test('does not change Intersects or the reverse Within direction', () => {
      const polygons = areas(tiny);
      expect(
        spatialJoinDatasets(hexes, polygons, {
          leftGeo: h3,
          rightGeo: geo,
          predicate: 'intersects',
          aggregations: {}
        }).data.rows[0][1]
      ).toBe(1);
      expect(
        spatialJoinDatasets(polygons, hexes, {
          leftGeo: geo,
          rightGeo: h3,
          predicate: 'within',
          aggregations: {}
        }).data.rows[0][1]
      ).toBe(1);
    });
  });

  test('spatialJoinDatasets joins polygons contained by the left polygon', () => {
    const left = makeTable({
      id: 'outer',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[square(-10, -10, 10, 10)]]
    });
    const right = makeTable({
      id: 'inner',
      fields: [
        {name: 'geom', type: ALL_FIELD_TYPES.geojson},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [square(-1, -1, 1, 1), 4],
        [square(40, 40, 50, 50), 8]
      ]
    });

    const result = spatialJoinDatasets(left, right, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum}
    });

    expect(result.data.rows[0][1]).toBe(1);
    expect(result.data.rows[0][2]).toBe(4);
  });

  test.each([
    {name: 'nested', first: square(0, 0, 4, 4), second: square(1, 1, 3, 3), area: 16},
    {name: 'overlapping', first: square(0, 0, 3, 3), second: square(1, 1, 4, 4), area: 14},
    {name: 'shared edge', first: square(0, 0, 2, 2), second: square(2, 0, 4, 2), area: 8},
    {name: 'duplicate', first: square(0, 0, 3, 3), second: square(0, 0, 3, 3), area: 9}
  ])('spatialJoinDatasets dissolves $name polygon matches', ({first, second, area}) => {
    const left = makeTable({
      id: 'left',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[square(-1, -1, 5, 5)], [square(-2, -2, 6, 6)], [square(7, 7, 8, 8)]]
    });
    const right = makeTable({
      id: 'right',
      fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}],
      rows: [[first], [second]]
    });
    const result = spatialJoinDatasets(left, right, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'geojson', fieldName: '_geojson'},
      aggregations: {_geojson: DATASET_OPS_AGGREGATIONS.merge},
      predicate: 'intersects'
    });
    const merged = result.data.rows[0][2];
    expect(result.data.rows[0][1]).toBe(2);
    expect(merged).toMatchObject({type: 'Feature', geometry: {type: 'Polygon'}, properties: {}});
    expect(merged.geometry.coordinates).toHaveLength(1);
    const ring = merged.geometry.coordinates[0];
    const twiceSignedArea = ring
      .slice(1)
      .reduce((sum, [x, y], i) => sum + ring[i][0] * y - ring[i][1] * x, 0);
    expect(Math.abs(twiceSignedArea) / 2).toBe(area);
    expect(result.data.rows[1].slice(1)).toEqual([2, merged]);
    // The third row notably has a different set of matched inputs.
    expect(result.data.rows[2].slice(1)).toEqual([0, null]);
  });

  test('Spatial Join merges the matching rows when consecutive points match different pairs', () => {
    const geo = {kind: 'geojson', fieldName: 'geom'} as const;
    const fields = [{name: 'geom', type: ALL_FIELD_TYPES.geojson}];
    const points = (longitudes: number[]) =>
      makeTable({
        id: 'points',
        fields,
        rows: longitudes.map(x => [{type: 'Point', coordinates: [x, 1]}])
      });
    const regions = makeTable({
      id: 'regions',
      fields: [...fields, {name: 'value', type: ALL_FIELD_TYPES.integer}],
      rows: [
        [square(0, 0, 4, 2), 1],
        [square(-2, -1, 2, 3), 10],
        [square(2, -1, 6, 3), 100]
      ]
    });
    const merged = spatialJoinDatasets(points([1, 3, 1]), regions, {
      leftGeo: geo,
      rightGeo: geo,
      aggregations: {geom: DATASET_OPS_AGGREGATIONS.merge, value: DATASET_OPS_AGGREGATIONS.sum}
    });
    expect(merged.data.rows.map(row => [row[1], row[3]])).toEqual([
      [2, 11],
      [2, 101],
      [2, 11]
    ]);
    // Only the western merges reach -1 and only the eastern merge reaches 5.
    const check = spatialJoinDatasets(points([-1, 5]), importDerived(merged), {
      leftGeo: geo,
      rightGeo: {kind: 'geojson', fieldName: 'geom_merge'},
      aggregations: {value_sum: DATASET_OPS_AGGREGATIONS.sum}
    });
    expect(check.data.rows.map(row => row.slice(1))).toEqual([
      [2, 22],
      [1, 101]
    ]);
  });

  test('Spatial Join polygon dissolve retains untouched holes and disjoint parts', () => {
    const outer = square(0, 0, 8, 8);
    outer.geometry.coordinates.push(square(2, 2, 6, 6).geometry.coordinates[0].slice().reverse());
    const matches = [
      outer,
      square(0.5, 0.5, 1.5, 1.5),
      {
        type: 'MultiPolygon',
        coordinates: [square(10, 0, 12, 2).geometry.coordinates]
      }
    ];
    const fields = [{name: 'geom', type: ALL_FIELD_TYPES.geojson}];
    const right = makeTable({id: 'right', fields, rows: matches.map(value => [value])});
    const left = makeTable({id: 'left', fields, rows: [[square(-1, -1, 13, 9)]]});
    const result = spatialJoinDatasets(left, right, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      aggregations: {geom: DATASET_OPS_AGGREGATIONS.merge},
      predicate: 'intersects'
    });
    const merged = result.data.rows[0][2];
    expect(result.data.rows[0][1]).toBe(3);
    expect(merged.geometry.type).toBe('MultiPolygon');
    expect(merged.geometry.coordinates.map(rings => rings.length).sort()).toEqual([1, 2]);
    // The output remains usable as the right-side source of a subsequent join.
    const points = makeTable({
      id: 'points',
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real}
      ],
      rows: [
        [4, 4],
        [1, 1],
        [1, 11]
      ]
    });
    const check = spatialJoinDatasets(points, importDerived(result), {
      leftGeo: {kind: 'latlng', latField: 'lat', lngField: 'lng'},
      rightGeo: {kind: 'geojson', fieldName: 'geom_merge'},
      aggregations: {},
      predicate: 'intersects'
    });
    expect(check.data.rows.map(row => row[2])).toEqual([0, 1, 1]);
  });

  test.each([
    {order: 'west, middle, east', indices: [0, 1, 2]},
    {order: 'west, east, middle', indices: [0, 2, 1]}
  ])('disjoint Polygon and MultiPolygon matches remain joinable in order $order', ({indices}) => {
    const fields = [{name: 'geom', type: ALL_FIELD_TYPES.geojson}];
    const parts = [
      square(0, 0, 1, 1),
      {
        type: 'MultiPolygon',
        coordinates: [
          square(2, 0, 3, 1).geometry.coordinates,
          square(4, 0, 5, 1).geometry.coordinates
        ]
      },
      square(6, 0, 7, 1)
    ];
    const geo = {kind: 'geojson', fieldName: 'geom'} as const;
    const merged = spatialJoinDatasets(
      makeTable({id: 'left', fields, rows: [[square(-1, -1, 8, 2)]]}),
      makeTable({id: 'right', fields, rows: indices.map(i => [parts[i]])}),
      {leftGeo: geo, rightGeo: geo, aggregations: {geom: DATASET_OPS_AGGREGATIONS.merge}}
    );
    expect(merged.data.rows[0][1]).toBe(3);
    expect(merged.data.rows[0][2].geometry.type).toBe('MultiPolygon');
    const points = makeTable({
      id: 'points',
      fields,
      rows: [0.5, 2.5, 4.5, 6.5, 3.5].map(x => [{type: 'Point', coordinates: [x, 0.5]}])
    });
    const next = spatialJoinDatasets(points, importDerived(merged), {
      leftGeo: geo,
      rightGeo: {kind: 'geojson', fieldName: 'geom_merge'},
      aggregations: {}
    });
    expect(next.data.rows.map(row => row[1])).toEqual([1, 1, 1, 1, 0]);
  });

  test.each(['disjoint', 'elevated', 'wrapped', 'antimeridian', 'unclosed', 'mixed'] as const)(
    'spatialJoinDatasets retains the collection for %s geometry',
    scenario => {
      const outer = square(0, 0, 4, 4);
      const inner = square(1, 1, 3, 3);
      const elevated = {
        ...inner,
        geometry: {
          ...inner.geometry,
          coordinates: inner.geometry.coordinates.map(ring => ring.map(([x, y]) => [x, y, 120]))
        }
      };
      const inputs = {
        disjoint: [outer, square(5, 5, 7, 7)],
        elevated: [outer, elevated],
        wrapped: [square(359, 0, 364, 4), square(361, 1, 363, 3)],
        antimeridian: [square(-179, 0, 179, 4), inner],
        unclosed: [
          outer,
          {type: 'MultiPolygon', coordinates: [[inner.geometry.coordinates[0].slice(0, -1)]]}
        ],
        mixed: [outer, {type: 'Point', coordinates: [2, 2]}]
      }[scenario];
      // Use a dedicated join-geometry column so even malformed-for-overlay data
      // can match, without having to depend on how those data are spatially read.
      const left = makeTable({
        id: 'left',
        fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
        rows: [[square(-1, -1, 5, 5)]]
      });
      const right = makeTable({
        id: 'right',
        fields: [
          {name: 'geom', type: ALL_FIELD_TYPES.geojson},
          {name: 'collect', type: ALL_FIELD_TYPES.geojson}
        ],
        rows: inputs.map(value => [outer, value])
      });
      const result = spatialJoinDatasets(left, right, {
        leftGeo: {kind: 'geojson', fieldName: 'geom'},
        rightGeo: {kind: 'geojson', fieldName: 'geom'},
        aggregations: {collect: DATASET_OPS_AGGREGATIONS.merge},
        predicate: 'intersects'
      });
      expect(result.data.rows[0][1]).toBe(2);
      expect(result.data.rows[0][2]).toEqual(
        aggregateValues(inputs, DATASET_OPS_AGGREGATIONS.merge)
      );
    }
  );

  test('spatialJoinDatasets intersects overlapping polygons and not disjoint ones', () => {
    const left = makeTable({
      id: 'left',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[square(-10, -10, 10, 10)]]
    });
    const right = makeTable({
      id: 'right',
      fields: [
        {name: 'geom', type: ALL_FIELD_TYPES.geojson},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [square(0, 0, 20, 20), 3],
        [square(40, 40, 50, 50), 9]
      ]
    });

    const result = spatialJoinDatasets(left, right, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum},
      predicate: 'intersects'
    });

    expect(result.data.rows[0][1]).toBe(1);
    expect(result.data.rows[0][2]).toBe(3);
  });

  test('Spatial Join Equals compares geometries without feature properties', () => {
    const polygon = square(-1, -1, 1, 1);
    const left = makeTable({
      id: 'left',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[{...polygon, id: 'left', properties: {name: 'target'}}]]
    });
    const right = makeTable({
      id: 'right',
      fields: [
        {name: 'geom', type: ALL_FIELD_TYPES.geojson},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [{...polygon, id: 'right', properties: {name: 'join'}}, 3],
        [{...square(0, 0, 2, 2), properties: {name: 'target'}}, 9]
      ]
    });

    const result = spatialJoinDatasets(left, right, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum},
      predicate: 'equals'
    });

    expect(result.data.rows[0].slice(1)).toEqual([1, 3]);
  });

  test('spatialJoinDatasets within matches when the target is inside the join geometry', () => {
    const inner = makeTable({
      id: 'inner',
      fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
      rows: [[square(-1, -1, 1, 1)]]
    });
    const outer = makeTable({
      id: 'outer',
      fields: [
        {name: 'geom', type: ALL_FIELD_TYPES.geojson},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [[square(-10, -10, 10, 10), 7]]
    });

    const result = spatialJoinDatasets(inner, outer, {
      leftGeo: {kind: 'geojson', fieldName: 'geom'},
      rightGeo: {kind: 'geojson', fieldName: 'geom'},
      aggregations: {value: DATASET_OPS_AGGREGATIONS.sum},
      predicate: 'within'
    });

    expect(result.data.rows[0][1]).toBe(1);
    expect(result.data.rows[0][2]).toBe(7);
  });

  test.each(['within', 'intersects'] as const)(
    'spatialJoinDatasets %s excludes centroid-only polygon matches from aggregates',
    predicate => {
      const donut = square(-10, -10, 10, 10);
      donut.geometry.coordinates.push(square(-8, -8, 8, 8).geometry.coordinates[0]);
      const left = makeTable({
        id: 'target',
        fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
        rows: [[predicate === 'within' ? square(-10, -10, 10, 10) : square(-3, -3, 3, 3)]]
      });
      const right = makeTable({
        id: 'join',
        fields: [
          {name: 'geom', type: ALL_FIELD_TYPES.geojson},
          {name: 'value', type: ALL_FIELD_TYPES.integer}
        ],
        rows: [[predicate === 'within' ? square(-5, -5, 5, 5) : donut, 99]]
      });

      const result = spatialJoinDatasets(left, right, {
        leftGeo: {kind: 'geojson', fieldName: 'geom'},
        rightGeo: {kind: 'geojson', fieldName: 'geom'},
        aggregations: {value: DATASET_OPS_AGGREGATIONS.sum},
        predicate
      });

      expect(result.data.rows.map(row => row.slice(1))).toEqual([[0, null]]);
    }
  );

  describe('spatial join polygon predicates', () => {
    const outer = square(-10, -10, 10, 10);
    const donut = square(-10, -10, 10, 10);
    donut.geometry.coordinates.push(square(-8, -8, 8, 8).geometry.coordinates[0]);
    const multi = (...polygons: ReturnType<typeof square>[]) => ({
      type: 'MultiPolygon',
      coordinates: polygons.map(polygon => polygon.geometry.coordinates)
    });
    const islands = multi(square(-10, -10, -5, -5), square(5, 5, 10, 10));
    const concave = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [6, 0],
          [6, 6],
          [4, 6],
          [4, 2],
          [2, 2],
          [2, 6],
          [0, 6],
          [0, 0]
        ]
      ]
    };

    test.each([
      {name: 'equal polygons', target: outer, join: outer, within: true, intersects: true},
      {
        name: 'shared contained edge',
        target: square(-10, -10, 0, 0),
        join: outer,
        within: true,
        intersects: true
      },
      {
        name: 'edge contact',
        target: square(10, 0, 12, 2),
        join: outer,
        within: false,
        intersects: true
      },
      {
        name: 'vertex contact',
        target: square(10, 10, 12, 12),
        join: outer,
        within: false,
        intersects: true
      },
      {
        name: 'partial overlap',
        target: square(5, 5, 15, 15),
        join: outer,
        within: false,
        intersects: true
      },
      {
        name: 'disjoint bounds',
        target: square(20, 20, 30, 30),
        join: outer,
        within: false,
        intersects: false
      },
      {
        name: 'enclosed hole',
        target: square(-9, -9, 9, 9),
        join: donut,
        within: false,
        intersects: true
      },
      {name: 'equal donuts', target: donut, join: donut, within: true, intersects: true},
      {name: 'donut in solid polygon', target: donut, join: outer, within: true, intersects: true},
      {
        name: 'hole boundary contact',
        target: square(-8, -2, -6, 2),
        join: donut,
        within: false,
        intersects: true
      },
      {
        name: 'edge crosses concavity',
        target: square(1, 1, 5, 5),
        join: concave,
        within: false,
        intersects: true
      },
      {
        name: 'contained components',
        target: multi(square(-9, -9, -6, -6), square(6, 6, 9, 9)),
        join: islands,
        within: true,
        intersects: true
      },
      {
        name: 'one outside component',
        target: multi(square(-9, -9, -6, -6), square(20, 20, 21, 21)),
        join: islands,
        within: false,
        intersects: true
      },
      {
        name: 'between components',
        target: square(-1, -1, 1, 1),
        join: islands,
        within: false,
        intersects: false
      },
      {name: 'point inside', target: [0, 0], join: outer, within: true, intersects: true},
      {name: 'point on boundary', target: [10, 0], join: outer, within: false, intersects: true},
      {name: 'point in hole', target: [0, 0], join: donut, within: false, intersects: false}
    ])('$name preserves count, sum and average', ({target, join, within, intersects}) => {
      const left = makeTable({
        id: 'target',
        fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
        rows: [[target]]
      });
      const right = makeTable({
        id: 'join',
        fields: [
          {name: 'geom', type: ALL_FIELD_TYPES.geojson},
          {name: 'value', type: ALL_FIELD_TYPES.integer},
          {name: 'score', type: ALL_FIELD_TYPES.integer}
        ],
        rows: [
          [join, 10, 10],
          [join, 20, 20],
          [square(60, 60, 70, 70), 999, 999]
        ]
      });
      for (const predicate of ['within', 'intersects'] as const) {
        const result = spatialJoinDatasets(left, right, {
          leftGeo: {kind: 'geojson', fieldName: 'geom'},
          rightGeo: {kind: 'geojson', fieldName: 'geom'},
          aggregations: {
            value: DATASET_OPS_AGGREGATIONS.sum,
            score: DATASET_OPS_AGGREGATIONS.average
          },
          predicate
        });
        const matches = predicate === 'within' ? within : intersects;
        expect(result.data.rows[0].slice(1)).toEqual(matches ? [2, 30, 15] : [0, null, null]);
      }
    });

    test.each([
      null,
      'invalid json',
      '',
      'POLYGON EMPTY',
      'POLYGON ((not coordinates))',
      {type: 'Feature', geometry: null, properties: {}},
      {type: 'Polygon', coordinates: []},
      {type: 'Polygon', coordinates: [[]]},
      {type: 'MultiPolygon', coordinates: []},
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [0, 1]
          ]
        ]
      },
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1]
          ]
        ]
      },
      {type: 'Feature', geometry: {type: 'Polygon', coordinates: null}, properties: {}},
      {
        type: 'Polygon',
        coordinates: [
          [
            [NaN, 0],
            [1, 0],
            [0, 1],
            [NaN, 0]
          ]
        ]
      }
    ])('ignores missing, empty or malformed polygon geometry: %j', invalid => {
      const left = makeTable({
        id: 'target',
        fields: [{name: 'geom', type: ALL_FIELD_TYPES.geojson}],
        rows: [[invalid], [outer]]
      });
      const right = makeTable({
        id: 'join',
        fields: [
          {name: 'geom', type: ALL_FIELD_TYPES.geojson},
          {name: 'value', type: ALL_FIELD_TYPES.integer}
        ],
        rows: [
          [invalid, 99],
          [outer, 7]
        ]
      });
      for (const predicate of ['within', 'intersects'] as const) {
        const result = spatialJoinDatasets(left, right, {
          leftGeo: {kind: 'geojson', fieldName: 'geom'},
          rightGeo: {kind: 'geojson', fieldName: 'geom'},
          aggregations: {value: DATASET_OPS_AGGREGATIONS.sum},
          predicate
        });
        expect(result.data.rows.map(row => row.slice(1))).toEqual([
          [0, null],
          [1, 7]
        ]);
      }
    });
  });

  test('isTabularDatasetForOps skips tiles and disabled datasets', () => {
    expect(isTabularDatasetForOps({type: 'local'})).toBe(true);
    expect(isTabularDatasetForOps({type: ''})).toBe(true);
    expect(isTabularDatasetForOps({type: 'externally-hosted'})).toBe(true);
    expect(isTabularDatasetForOps({type: 'vector-tile'})).toBe(false);
    expect(isTabularDatasetForOps({type: 'local', disableDataOperation: true})).toBe(false);

    expect(canMutateDatasetSchema({type: 'local'})).toBe(true);
    expect(canMutateDatasetSchema({type: ''})).toBe(true);
    expect(canMutateDatasetSchema({type: 'externally-hosted'})).toBe(false);
    expect(canMutateDatasetSchema({type: 'vector-tile'})).toBe(false);
    expect(canMutateDatasetSchema({type: 'local', disableDataOperation: true})).toBe(false);
  });

  test('aggregation options depend on field type', () => {
    const ids = (type: string) => aggregationOptionsForField({type}).map(option => option.id);

    expect(ids(ALL_FIELD_TYPES.integer)).toEqual([
      'count',
      'sum',
      'average',
      'maximum',
      'minimum',
      'median',
      'countUnique'
    ]);
    expect(ids(ALL_FIELD_TYPES.boolean)).toEqual(['count', 'sum', 'average', 'countUnique']);
    expect(ids(ALL_FIELD_TYPES.string)).toEqual(['count', 'countUnique']);
    expect(ids(ALL_FIELD_TYPES.timestamp)).toEqual(['count', 'maximum', 'minimum', 'countUnique']);
    expect(ids(ALL_FIELD_TYPES.geojson)).toEqual(['merge', 'count', 'countUnique']);
    expect(isDatasetOpsAggregationField({type: ALL_FIELD_TYPES.real})).toBe(true);
    expect(isDatasetOpsAggregationField({type: ALL_FIELD_TYPES.boolean})).toBe(true);
    expect(isDatasetOpsAggregationField({type: ALL_FIELD_TYPES.geojson})).toBe(true);
    expect(
      defaultAggregationsForFields([{name: 'geom', type: ALL_FIELD_TYPES.geojson} as any])
    ).toEqual({geom: 'merge'});
  });
});

describe('centroids engine', () => {
  // The WKT loader needs a Response global, which jsdom does not provide.
  const originalResponse = globalThis.Response;
  beforeAll(() => {
    globalThis.Response = Response as any;
  });
  afterAll(() => {
    globalThis.Response = originalResponse;
  });

  const ring = (...positions: number[][]) => [...positions, positions[0]];
  const square = ring([0, 0], [10, 0], [10, 10], [0, 10]);
  const polygon = (...coordinates: number[][][]) => ({type: 'Polygon', coordinates});
  // About 3 m, and exact when added to a whole number of degrees.
  const tiny = 2 ** -15;
  // A box with a vertex about every 7 degrees along its parallels, and none at longitude 0.
  const denseBox = (west: number, south: number, east: number, north: number) => {
    const steps = 2 * Math.ceil((east - west) / 14) + 1;
    const lngs = Array.from({length: steps + 1}, (_, i) => west + ((east - west) * i) / steps);
    return ring(...lngs.map(lng => [lng, south]), ...lngs.reverse().map(lng => [lng, north]));
  };

  const centroidsOf = (values: unknown[], type: string = ALL_FIELD_TYPES.geojson) =>
    centroidsDataset(
      makeTable({id: 'zones', fields: [{name: 'geom', type}], rows: values.map(v => [v])}),
      {fieldName: 'geom'}
    ).data.rows.map(([lat, lng]) => [lng, lat]);

  test.each<[string, unknown, [number, number]]>([
    ['a square', polygon(square), [5, 5]],
    ['a clockwise square', polygon([...square].reverse()), [5, 5]],
    [
      'an edge with many vertices',
      polygon(ring([0, 0], [10, 0], [10, 10], [0, 10], [0, 8], [0, 6], [0, 4], [0, 2])),
      [5, 5]
    ],
    // 100 - 16 = 84 of area; the hole pulls the centroid away from its own center at (2, 5)
    [
      'a hole with the same winding as the shell',
      polygon(square, ring([0, 3], [4, 3], [4, 7], [0, 7])),
      [(100 * 5 - 16 * 2) / 84, 5]
    ],
    [
      'polygons of different sizes',
      {
        type: 'MultiPolygon',
        coordinates: [[square], [ring([20, 0], [25, 0], [25, 10], [20, 10])]]
      },
      [(100 * 5 + 50 * 22.5) / 150, 5]
    ],
    [
      'a box across the antimeridian',
      polygon(ring([178, 0], [-178, 0], [-178, 2], [178, 2])),
      [180, 1]
    ],
    [
      'parts split at the antimeridian',
      {
        type: 'MultiPolygon',
        coordinates: [
          [ring([-180, 0], [-174, 0], [-174, 2], [-180, 2])],
          [ring([178, 0], [180, 0], [180, 2], [178, 2])]
        ]
      },
      [-178, 1]
    ],
    ['a world-wide box', polygon(ring([-180, -80], [180, -80], [180, 80], [-180, 80])), [0, 0]],
    ['a world-wide band with many vertices', polygon(denseBox(-180, -60, 180, 60)), [0, 0]],
    [
      'a polar cap closed along the pole',
      polygon(
        ring([-180, -90], [-180, -72], [-100, -72], [-30, -72], [50, -72], [180, -72], [180, -90])
      ),
      [0, -81]
    ],
    [
      'parts split at the antimeridian beside a part across Greenwich',
      {
        type: 'MultiPolygon',
        coordinates: [
          [denseBox(30, 50, 180, 70)],
          [ring([-180, 60], [-170, 60], [-170, 70], [-180, 70])],
          [ring([-8, 50], [2, 50], [2, 60], [-8, 60])]
        ]
      },
      [(3000 * 105 + 100 * 185 + 100 * -3) / 3200, (3000 * 60 + 100 * 65 + 100 * 55) / 3200]
    ],
    [
      'a box with vertices on both sides of the antimeridian',
      polygon(
        ring([178, 0], [180, 0], [-180, 0], [-176, 0], [-176, 2], [-180, 2], [180, 2], [178, 2])
      ),
      [-179, 1]
    ],
    // 40 - 4 = 36 of area; the hole is centered at -177, which is 183 eastward
    [
      'a hole on the other side of the antimeridian',
      polygon(
        ring([175, 0], [-175, 0], [-175, 4], [175, 4]),
        ring([-178, 1], [-176, 1], [-176, 3], [-178, 3])
      ),
      [(40 * 180 - 4 * 183) / 36, 2]
    ],
    // The band has an area of 7200 around 0; the notch removes 100 around 530 / 3
    [
      'a world-wide band with a notch at the antimeridian',
      polygon(ring([-180, -10], [180, -10], [170, 0], [180, 10], [-180, 10])),
      [(-100 * (530 / 3)) / 7100, 0]
    ],
    [
      'a box with both 180 and -180 on its edge',
      polygon(ring([176, 0], [180, 0], [-180, 2], [176, 2])),
      [178, 1]
    ],
    // The widest empty longitudes are not at the antimeridian, but no part reaches it
    [
      'distant parts that do not meet at the antimeridian',
      {
        type: 'MultiPolygon',
        coordinates: [
          [ring([-5, 42], [7, 42], [7, 50], [-5, 50])],
          [ring([164, -22], [166, -22], [166, -20], [164, -20])],
          [ring([-150, -18], [-149, -18], [-149, -16], [-150, -16])]
        ]
      },
      [(96 * 1 + 4 * 165 + 2 * -149.5) / 102, (96 * 46 + 4 * -21 + 2 * -17) / 102]
    ],
    [
      'points around the world',
      {
        type: 'MultiPoint',
        coordinates: [
          [-160, 20],
          [-74, 40],
          [0, 50],
          [140, 35],
          [150, -35]
        ]
      },
      [56 / 5, 22]
    ],
    // Lengths of 360 around 0 and 300 around -50 leave no empty longitude
    [
      'lines that cover every longitude',
      {
        type: 'MultiLineString',
        coordinates: [
          [
            [-180, 0],
            [-60, 0],
            [60, 0],
            [180, 0]
          ],
          [
            [100, 1],
            [0, 1],
            [-100, 1],
            [160, 1]
          ]
        ]
      },
      [(300 * -50) / 660, 300 / 660]
    ],
    [
      'a line across the antimeridian',
      {
        type: 'LineString',
        coordinates: [
          [170, 0],
          [-170, 0],
          [-160, 0]
        ]
      },
      [-175, 0]
    ],
    [
      'points around the antimeridian',
      {
        type: 'MultiPoint',
        coordinates: [
          [170, 0],
          [-170, 0],
          [-150, 6]
        ]
      },
      [-170, 2]
    ],
    ['a collapsed polygon', polygon(ring([0, 0], [4, 4], [2, 2])), [2, 2]],
    ['a repeated position', polygon(ring([3, 4], [3, 4], [3, 4])), [3, 4]],
    [
      'a line, weighted by length',
      {
        type: 'LineString',
        coordinates: [
          [0, 0],
          [9, 0],
          [10, 0]
        ]
      },
      [5, 0]
    ],
    ['a point', {type: 'Point', coordinates: [7, 8, 100]}, [7, 8]],
    [
      'a collection, by its polygon only',
      {
        type: 'GeometryCollection',
        geometries: [{type: 'Point', coordinates: [90, 40]}, polygon(square)]
      },
      [5, 5]
    ],
    [
      'a wide polygon, whatever the ignored point beside it',
      {
        type: 'GeometryCollection',
        geometries: [
          polygon(ring([-100, 0], [60, 0], [60, 10], [-100, 10])),
          {type: 'Point', coordinates: [175, 0]}
        ]
      },
      [-20, 5]
    ],
    [
      'a tiny polygon far from an ignored point',
      {
        type: 'GeometryCollection',
        geometries: [
          polygon(ring([0, 0], [tiny, 0], [0, tiny])),
          {type: 'Point', coordinates: [100, 70]}
        ]
      },
      [tiny / 3, tiny / 3]
    ],
    [
      'tiny polygons far from each other',
      {
        type: 'MultiPolygon',
        coordinates: [
          [ring([0, 0], [tiny, 0], [0, tiny])],
          [ring([100, 70], [100 + tiny, 70], [100, 70 + tiny])]
        ]
      },
      [50 + tiny / 3, 35 + tiny / 3]
    ],
    ['a feature', {type: 'Feature', properties: {}, geometry: polygon(square)}, [5, 5]],
    ['WKT', 'POLYGON ((0 0, 10 0, 10 10, 0 10, 0 0))', [5, 5]],
    ['WKB', new Uint8Array(convertGeometryToWKB(polygon(square) as any)), [5, 5]]
  ])('finds the centroid of %s', (_, geometry, expected) => {
    const [[lng, lat]] = centroidsOf([geometry]);
    expect(lng).toBeCloseTo(expected[0], 9);
    expect(lat).toBeCloseTo(expected[1], 9);
  });

  test('keeps precision for a building-sized polygon', () => {
    const [x, y, d] = [-122.4194, 37.7749, 1e-5];
    const [[lng, lat]] = centroidsOf([
      polygon(ring([x, y], [x + d, y], [x + d, y + d], [x, y + d]))
    ]);
    expect(lng).toBeCloseTo(x + d / 2, 10);
    expect(lat).toBeCloseTo(y + d / 2, 10);
  });

  test('keeps rows without a usable geometry and does not place them at 0, 0', () => {
    expect(
      centroidsOf([
        polygon(square),
        null,
        '',
        'not geometry',
        {type: 'Polygon', coordinates: []},
        {type: 'Point', coordinates: [null, null]},
        [null, null],
        ['', ''],
        '[null, null]',
        {type: 'GeometryCollection', geometries: []}
      ])
    ).toEqual([[5, 5], ...Array(9).fill([null, null])]);
  });

  const zones = () =>
    makeTable({
      id: 'zones',
      fields: [
        {name: 'name', type: ALL_FIELD_TYPES.string},
        {name: 'geom', type: ALL_FIELD_TYPES.geojson},
        {name: 'pop', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [['a', polygon(square), 3]]
    });

  test('replaces the geometry with coordinate columns and keeps the other columns', () => {
    const result = centroidsDataset(zones(), {
      fieldName: 'geom',
      resultId: 'zones-centroids',
      operationId: 'ce-1'
    });

    expect(result.info.id).toBe('zones-centroids');
    expect(result.metadata.derivedDataset).toEqual({
      type: 'centroids',
      sourceDataIds: ['zones'],
      operationId: 'ce-1'
    });
    expect(result.data.fields.map(({name, type}) => [name, type])).toEqual([
      ['centroid_lat', 'real'],
      ['centroid_lng', 'real'],
      ['name', 'string'],
      ['pop', 'integer']
    ]);
    expect(result.data.rows).toEqual([[5, 5, 'a', 3]]);
  });

  test('includes the geometry only when it is selected', () => {
    const result = centroidsDataset(zones(), {fieldName: 'geom', columns: ['geom']});
    expect(result.data.rows).toEqual([[5, 5, polygon(square)]]);
  });

  test('renames both coordinates when either name is taken', () => {
    const table = makeTable({
      id: 'zones',
      fields: [
        {name: 'Centroid_Lng', type: ALL_FIELD_TYPES.real},
        {name: 'geom', type: ALL_FIELD_TYPES.geojson}
      ],
      rows: [[1, polygon(square)]]
    });
    const result = centroidsDataset(table, {fieldName: 'geom'});
    expect(result.data.fields.map(field => field.name)).toEqual([
      'centroid_1_lat',
      'centroid_1_lng',
      'Centroid_Lng'
    ]);
  });

  test('rejects columns that cannot produce a centroid', () => {
    expect(() => centroidsDataset(zones(), {fieldName: 'nope'})).toThrow(
      'Geometry column "nope" was not found'
    );
    expect(() => centroidsDataset(zones(), {fieldName: 'name'})).toThrow(
      'Column "name" does not contain geometry'
    );
    expect(() => centroidsOf([null, 'bad'])).toThrow('Column "geom" has no valid geometry');
  });
});

describe('suitability engine', () => {
  const sites = () =>
    makeTable({
      id: 'sites',
      fields: [
        {name: 'name', type: ALL_FIELD_TYPES.string},
        {name: 'access', type: ALL_FIELD_TYPES.integer},
        {name: 'cost', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        ['a', 0, 100],
        ['b', 5, 200],
        ['c', 10, 300]
      ]
    });

  test('scores rows as a normalized weighted sum of range-standardized columns', () => {
    const result = suitabilityDataset(sites(), {
      weights: {access: 1, cost: 1},
      resultId: 'sites-score',
      operationId: 'su-1'
    });

    expect(result.info.id).toBe('sites-score');
    expect(result.metadata.derivedDataset).toEqual({
      type: 'suitability',
      sourceDataIds: ['sites'],
      operationId: 'su-1'
    });
    // source columns are kept, score is appended last as a real column
    expect(result.data.fields.map(field => field.name)).toEqual([
      'name',
      'access',
      'cost',
      'score'
    ]);
    expect(result.data.fields[3].type).toBe(ALL_FIELD_TYPES.real);
    // both columns span their full range, so normalized weights put scores on 0..1
    expect(result.data.rows.map(row => row[3])).toEqual([0, 0.5, 1]);
  });

  test('raw weights skip normalization', () => {
    const result = suitabilityDataset(sites(), {
      weights: {access: 1, cost: 1},
      weightStandardization: 'raw'
    });

    expect(result.data.rows.map(row => row[3])).toEqual([0, 1, 2]);
  });

  test('z-score standardization divides by the standard deviation', () => {
    const result = suitabilityDataset(sites(), {
      weights: {access: 1},
      weightStandardization: 'raw',
      dataStandardization: 'zScore'
    });

    const deviation = Math.sqrt(((0 - 5) ** 2 + (5 - 5) ** 2 + (10 - 5) ** 2) / 3);
    expect(result.data.rows.map(row => row[3])).toEqual([-5 / deviation, 0, 5 / deviation]);
  });

  test('raw data standardization leaves values untouched', () => {
    const result = suitabilityDataset(sites(), {
      weights: {access: 2},
      weightStandardization: 'raw',
      dataStandardization: 'raw'
    });

    expect(result.data.rows.map(row => row[3])).toEqual([0, 10, 20]);
  });

  test('a constant range-standardized column contributes zero and keeps missing values', () => {
    const dataset = makeTable({
      id: 'flat',
      fields: [{name: 'value', type: ALL_FIELD_TYPES.integer}],
      rows: [[3], [null], [3]]
    });

    const result = suitabilityDataset(dataset, {
      weights: {value: 1},
      weightStandardization: 'raw'
    });

    expect(result.data.rows.map(row => row[1])).toEqual([0, null, 0]);
    for (const dataStandardization of ['raw', 'zScore'] as const) {
      const unchanged = suitabilityDataset(dataset, {
        weights: {value: 1},
        dataStandardization
      });
      expect(unchanged.data.rows.map(row => row[1])).toEqual([3, null, 3]);
    }
  });

  test('rows missing a weighted value score null', () => {
    const dataset = makeTable({
      id: 'gaps',
      fields: [
        {name: 'a', type: ALL_FIELD_TYPES.integer},
        {name: 'b', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [0, 1],
        [null, 2],
        [10, 3]
      ]
    });

    const result = suitabilityDataset(dataset, {weights: {a: 1, b: 1}});
    expect(result.data.rows[1][2]).toBeNull();
    expect(result.data.rows[0][2]).not.toBeNull();
  });

  test.each(['normalize', 'raw'] as const)(
    'all zero weights score zero without reading excluded factors (%s weights)',
    weightStandardization => {
      const dataset = makeTable({
        id: 'zero-weights',
        fields: [{name: 'value', type: ALL_FIELD_TYPES.integer}],
        rows: [[3], [null], [5]]
      });
      const read = jest.spyOn(dataset.dataContainer, 'valueAt');
      const result = suitabilityDataset(dataset, {
        weights: {value: 0},
        weightStandardization,
        columns: []
      });

      expect(result.data.rows).toEqual([[0], [0], [0]]);
      expect(read).not.toHaveBeenCalled();
    }
  );

  test('columns restricts the copied source columns and renames a clashing score column', () => {
    const dataset = makeTable({
      id: 'clash',
      fields: [
        {name: 'name', type: ALL_FIELD_TYPES.string},
        {name: 'score', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        ['a', 1],
        ['b', 2]
      ]
    });

    const result = suitabilityDataset(dataset, {
      weights: {score: 1},
      columns: ['score']
    });

    expect(result.data.fields.map(field => field.name)).toEqual(['score', 'score_1']);
    expect(result.data.rows[0]).toEqual([1, 0]);
  });

  test('rejects empty, unknown, and non-numeric weight fields', () => {
    expect(() => suitabilityDataset(sites(), {weights: {}})).toThrow(
      'Select at least one field to score'
    );
    expect(() => suitabilityDataset(sites(), {weights: {nope: 1}})).toThrow(
      'Suitability field "nope" was not found'
    );
    expect(() => suitabilityDataset(sites(), {weights: {name: 1}})).toThrow(
      'Suitability field "name" is not numeric'
    );
  });

  test('only numeric fields can be weighted', () => {
    expect(isSuitabilityWeightField({type: ALL_FIELD_TYPES.real})).toBe(true);
    expect(isSuitabilityWeightField({type: ALL_FIELD_TYPES.integer})).toBe(true);
    expect(isSuitabilityWeightField({type: ALL_FIELD_TYPES.boolean})).toBe(false);
    expect(isSuitabilityWeightField({type: ALL_FIELD_TYPES.string})).toBe(false);
    expect(defaultSuitabilityWeights(sites().fields)).toEqual({access: 1, cost: 1});
  });
});
