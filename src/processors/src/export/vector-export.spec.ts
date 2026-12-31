/** @jest-environment node */

// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {convertGeometryToWKB, convertWKBToGeometry} from '@loaders.gl/gis';
import {convertArrowToSchema} from '@loaders.gl/schema-utils';
import {DBFLoader} from '@loaders.gl/shapefile';
import {ALL_FIELD_TYPES, EXPORT_DATA_TYPE} from '@kepler.gl/constants';
import {Field} from '@kepler.gl/types';
import {createDataContainer, createIndexedDataContainer, validateInputData} from '@kepler.gl/utils';
import {datasetSchema, VERSIONS} from '@kepler.gl/schemas';
import * as arrow from 'apache-arrow';
import {tableFromIPC} from 'apache-arrow';
import {ZipLoader} from '@loaders.gl/zip';
import {KeplerTable} from '@kepler.gl/table';
import {
  arrowSchemaToFields,
  processArrowTable,
  processCsvData,
  processRowObject
} from '../data-processor';
import type {Feature, FeatureCollection, Geometry} from 'geojson';

import {datasetToFeatureCollection, encodeDatasetExport} from './vector-export';
import {writeShapefile} from './shapefile-writer';
import {KmlCoordinateError, writeKml} from './kml-writer';
import {loadSqlJs} from './sql-js';

const fields = [
  {name: 'name', type: ALL_FIELD_TYPES.string},
  {name: 'secret', type: ALL_FIELD_TYPES.string},
  {name: 'lat', type: ALL_FIELD_TYPES.real},
  {name: 'lng', type: ALL_FIELD_TYPES.real}
] as Field[];

const rows = [
  ['Harbor', 'hidden-value', 37.8, -122.4],
  ['Pier', 'also-hidden', 37.81, -122.41]
];

const fieldPairs = [
  {
    defaultName: 'point',
    pair: {
      lat: {fieldIdx: 2, value: 'lat'},
      lng: {fieldIdx: 3, value: 'lng'}
    },
    suffix: ['lat', 'lng']
  }
];

function container() {
  return createDataContainer(rows);
}

describe('dataset export', () => {
  test('preserves imported feature metadata and structured GeoJSON properties', async () => {
    const source: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 0,
          bbox: [1, 2, 1, 2],
          geometry: {type: 'Point', coordinates: [1, 2]},
          properties: {
            tags: ['park', 'coast'],
            detail: {open: true, notes: [null, {ok: false, text: '[1,2]'}]},
            hidden: ['private']
          }
        },
        {
          type: 'Feature',
          id: 'point-b',
          geometry: null as unknown as Geometry,
          properties: {tags: [], detail: {nested: {label: 'b'}}, hidden: []}
        }
      ]
    };
    const {processGeojson} = await import('../data-processor');
    const processed = processGeojson(source);
    if (!processed) throw new Error('GeoJSON import failed');
    const dataset = new KeplerTable({color: [1, 2, 3]});
    await dataset.importData({data: processed});
    const shared = {
      data: dataset.dataContainer,
      fields: dataset.fields,
      hiddenColumns: ['hidden', '_geojson'],
      layerName: 'places'
    };
    const encoded = await encodeDatasetExport({...shared, dataType: EXPORT_DATA_TYPE.GEOJSON});
    expect(JSON.parse(String(encoded.data))).toEqual({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 0,
          bbox: [1, 2, 1, 2],
          geometry: {type: 'Point', coordinates: [1, 2]},
          properties: {
            tags: ['park', 'coast'],
            detail: {open: true, notes: [null, {ok: false, text: '[1,2]'}]}
          }
        },
        {
          type: 'Feature',
          id: 'point-b',
          geometry: null,
          properties: {tags: [], detail: {nested: {label: 'b'}}}
        }
      ]
    });

    const flat = datasetToFeatureCollection(shared.data, shared.fields, shared);
    expect(flat.features[0]).toEqual({
      type: 'Feature',
      geometry: {type: 'Point', coordinates: [1, 2]},
      properties: {
        tags: '["park","coast"]',
        detail: '{"open":true,"notes":[null,{"ok":false,"text":"[1,2]"}]}'
      }
    });
  });

  test('falls back only for non-JSON properties across mixed rows', async () => {
    const circular: {self?: object} = {};
    circular.self = circular;
    const encoded = await encodeDatasetExport({
      data: createDataContainer([
        [{open: true}, ['park']],
        [circular, ['coast']],
        [{count: BigInt(2)}, []],
        [{open: false}, [BigInt(3)]]
      ]),
      fields: [
        {name: 'detail', type: ALL_FIELD_TYPES.object},
        {name: 'tags', type: ALL_FIELD_TYPES.array}
      ] as Field[],
      dataType: EXPORT_DATA_TYPE.GEOJSON,
      layerName: 'non-json'
    });

    expect(JSON.parse(String(encoded.data)).features.map(feature => feature.properties)).toEqual([
      {detail: {open: true}, tags: ['park']},
      {detail: '[object Object]', tags: ['coast']},
      {detail: '[object Object]', tags: []},
      {detail: {open: false}, tags: '3'}
    ]);
  });

  test.each([
    {label: 'inverted latitude', bbox: [-1, 10, 1, -10], valid: false},
    {label: 'inverted 3D latitude', bbox: [-1, 10, 0, 1, -10, 20], valid: false},
    {label: 'inverted elevation', bbox: [-1, -10, 20, 1, 10, 0], valid: false},
    {label: 'latitude past the south pole', bbox: [-1, -91, 1, 10], valid: false},
    {label: 'latitude past the north pole', bbox: [-1, -10, 1, 91], valid: false},
    {label: 'non-finite coordinate', bbox: [NaN, -10, 1, 10], valid: false},
    {label: 'antimeridian crossing', bbox: [177, -20, -178, -16], valid: true},
    {label: '3D antimeridian crossing', bbox: [177, -20, 4, -178, -16, 4], valid: true}
  ])('exports the feature with the correct bbox for $label', async ({bbox, valid}) => {
    const geometry = {type: 'Point', coordinates: bbox.length === 4 ? [178, -18] : [178, -18, 4]};
    const encoded = await encodeDatasetExport({
      data: createDataContainer([[{type: 'Feature', geometry, bbox, properties: {}}]]),
      fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}] as Field[],
      dataType: EXPORT_DATA_TYPE.GEOJSON,
      layerName: 'bounds'
    });

    expect(JSON.parse(String(encoded.data)).features).toEqual([
      {type: 'Feature', geometry, properties: {}, ...(valid ? {bbox} : {})}
    ]);
  });

  test.each(['DataView', 'Uint16Array', 'Uint8Array', 'ArrayBuffer'])(
    'preserves WKB geometry from %s with bounded byte views',
    async viewType => {
      const geometry = {
        type: 'MultiPoint' as const,
        coordinates: [
          [-122.4123456789, 37.8123456789],
          [0, 0],
          [1, 2]
        ]
      };
      // Three WKB points occupy 72 bytes, so the Uint16Array has no padding inside its view.
      const bytes = new Uint8Array(convertGeometryToWKB(geometry));
      const padded = new Uint8Array(bytes.length + 16).fill(255);
      padded.set(bytes, 8);
      const value = {
        DataView: new DataView(padded.buffer, 8, bytes.length),
        Uint16Array: new Uint16Array(padded.buffer, 8, bytes.length / 2),
        Uint8Array: padded.subarray(8, 8 + bytes.length),
        ArrayBuffer: bytes.buffer
      }[viewType];
      const shared = {
        data: createDataContainer([[value, 'p']]),
        fields: [
          {name: 'geometry', type: ALL_FIELD_TYPES.geojson},
          {name: 'id', type: ALL_FIELD_TYPES.string}
        ] as Field[],
        layerName: 'views'
      };
      const geojson = await encodeDatasetExport({...shared, dataType: EXPORT_DATA_TYPE.GEOJSON});
      expect(JSON.parse(String(geojson.data)).features).toEqual([
        {type: 'Feature', geometry, properties: {id: 'p'}}
      ]);

      const shapefile = await encodeDatasetExport({
        ...shared,
        dataType: EXPORT_DATA_TYPE.SHAPEFILE
      });
      const files = await ZipLoader.parse(shapefile.data);
      const shp = new DataView(files['views.shp']);
      expect(shp.getInt32(108, true)).toBe(8);
      expect(shp.getInt32(144, true)).toBe(geometry.coordinates.length);
      expect(
        geometry.coordinates.map((_, i) => [
          shp.getFloat64(148 + i * 16, true),
          shp.getFloat64(156 + i * 16, true)
        ])
      ).toEqual(geometry.coordinates);
    }
  );

  test('preserves native GeoArrow coordinate views when decoding exports', () => {
    const coordinates = new Float64Array([999, -122.4123456789, 37.8123456789, 999]);
    const value = coordinates.subarray(1, 3);
    const collection = datasetToFeatureCollection(createDataContainer([[value]]), [
      {
        name: 'geometry',
        displayName: 'geometry',
        type: ALL_FIELD_TYPES.geoarrow,
        fieldIdx: 0,
        format: '',
        valueAccessor: () => value,
        metadata: new Map([['ARROW:extension:name', 'geoarrow.point']])
      }
    ]);
    expect(collection.features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [-122.4123456789, 37.8123456789]
    });
  });

  test.each(['WKT', 'hex WKB', 'Arrow WKT', 'native GeoArrow point'])(
    'preserves imported %s geometry in GeoJSON and shapefile exports',
    async encoding => {
      const geometry = {type: 'Point' as const, coordinates: [-122.4123456789, 37.8123456789]};
      let data;
      if (encoding === 'native GeoArrow point') {
        const points = arrow.vectorFromArray(
          [geometry.coordinates, null],
          new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()))
        );
        const table = new arrow.Table({geometry: points});
        table.schema.fields[0].metadata.set('ARROW:extension:name', 'geoarrow.point');
        data = processArrowTable({shape: 'arrow-table', data: table} as any);
      } else {
        const value = encoding.endsWith('WKT')
          ? `POINT (${geometry.coordinates.join(' ')})`
          : Buffer.from(convertGeometryToWKB(geometry)).toString('hex');
        if (encoding === 'Arrow WKT') {
          const column = arrow.vectorFromArray([value, null], new arrow.Utf8());
          const table = new arrow.Table({geometry: column});
          data = {
            fields: arrowSchemaToFields(table, {geometry: 'VARCHAR'}),
            cols: [column],
            rows: []
          };
        } else {
          data = processRowObject([{geometry: value}, {geometry: null}]);
        }
      }
      if (!data) throw new Error('Geometry import failed');
      const dataset = new KeplerTable({color: [1, 2, 3]});
      await dataset.importData({data});
      const shared = {
        data: dataset.dataContainer,
        fields: dataset.fields,
        hiddenColumns: ['geometry'],
        layerName: 'geometry'
      };
      const geojson = await encodeDatasetExport({...shared, dataType: EXPORT_DATA_TYPE.GEOJSON});
      const collection = JSON.parse(String(geojson.data));
      expect(collection.features.map(feature => feature.geometry)).toEqual([geometry, null]);
      expect(collection.features[0].properties).not.toHaveProperty('geometry');

      const saved = JSON.parse(JSON.stringify(datasetSchema[VERSIONS.v1].save(dataset)));
      const loaded = validateInputData(datasetSchema[VERSIONS.v1].load(saved).data);
      if (!loaded) throw new Error('Saved geometry validation failed');
      const restored = new KeplerTable({color: [1, 2, 3]}).updateSchema(loaded);
      expect(datasetToFeatureCollection(restored.dataContainer, restored.fields)).toEqual(
        collection
      );

      const shapefile = await encodeDatasetExport({
        ...shared,
        dataType: EXPORT_DATA_TYPE.SHAPEFILE
      });
      const files = await ZipLoader.parse(shapefile.data);
      const shp = new DataView(files['geometry.shp']);
      expect(shp.getInt32(0)).toBe(9994);
      expect(shp.getInt32(108, true)).toBe(1);
      expect([shp.getFloat64(112, true), shp.getFloat64(120, true)]).toEqual(geometry.coordinates);
      expect(shp.getInt32(136, true)).toBe(0);
    }
  );

  test.each([[[1, 2]], [['1', '2']], ['[1,2]']])(
    'preserves numeric point coordinates from %j',
    value => {
      const collection = datasetToFeatureCollection(createDataContainer([[value]]), [
        {name: 'point', type: ALL_FIELD_TYPES.point} as Field
      ]);
      expect(collection.features[0].geometry).toEqual({type: 'Point', coordinates: [1, 2]});
    }
  );

  test.each([
    [null, null],
    ['', ''],
    ['  ', '\t'],
    [null, 10],
    [10, undefined],
    ['invalid', 10],
    [Infinity, 10],
    [false, true]
  ])('exports missing or invalid coordinates [%s, %s] as null geometry', async (lat, lng) => {
    const exported = await encodeDatasetExport({
      data: createDataContainer([['missing', 'secret', lat, lng]]),
      fields,
      fieldPairs,
      dataType: EXPORT_DATA_TYPE.GEOJSON,
      layerName: 'missing'
    });
    expect(JSON.parse(String(exported.data)).features[0].geometry).toBeNull();
  });

  test.each([
    [0, 0],
    ['0', '0'],
    [' 37.8 ', '-122.4']
  ])('preserves valid coordinates [%s, %s]', (lat, lng) => {
    const collection = datasetToFeatureCollection(
      createDataContainer([['valid', 'secret', lat, lng]]),
      fields,
      {fieldPairs}
    );
    expect(collection.features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [Number(lng), Number(lat)]
    });
  });

  test('exports out-of-range CSV latitudes as unlocated features', async () => {
    const csv = processCsvData('name,lat,lng\nnorth,95,0\nsouth,-95,0\npole,90,181\nother,-90,0');
    if (!csv) throw new Error('CSV import failed');
    const table = new KeplerTable({color: [1, 2, 3]}).updateSchema(csv);
    const exported = await encodeDatasetExport({
      data: table.dataContainer,
      fields: table.fields,
      fieldPairs: table.fieldPairs,
      dataType: EXPORT_DATA_TYPE.GEOJSON,
      layerName: 'locations'
    });
    expect(JSON.parse(String(exported.data)).features).toEqual([
      {type: 'Feature', properties: {name: 'north', lat: 95, lng: 0}, geometry: null},
      {type: 'Feature', properties: {name: 'south', lat: -95, lng: 0}, geometry: null},
      {
        type: 'Feature',
        properties: {name: 'pole', lat: 90, lng: 181},
        geometry: {type: 'Point', coordinates: [181, 90]}
      },
      {
        type: 'Feature',
        properties: {name: 'other', lat: -90, lng: 0},
        geometry: {type: 'Point', coordinates: [0, -90]}
      }
    ]);
  });

  test('omits columns hidden in the attribute table', () => {
    const collection = datasetToFeatureCollection(container(), fields, {
      hiddenColumns: ['secret'],
      fieldPairs
    });

    expect(collection.features).toHaveLength(2);
    expect(collection.features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [-122.4, 37.8]
    });
    expect(collection.features[0].properties).toEqual({
      name: 'Harbor',
      lat: 37.8,
      lng: -122.4
    });
    expect(collection.features[0].properties).not.toHaveProperty('secret');
  });

  test('writes geojson, kml, kmz, shapefile, geopackage, and geoparquet', async () => {
    const shared = {
      data: container(),
      fields,
      fieldPairs,
      hiddenColumns: ['secret'],
      layerName: 'places'
    };

    const geojson = await encodeDatasetExport({...shared, dataType: EXPORT_DATA_TYPE.GEOJSON});
    const parsed = JSON.parse(String(geojson.data));
    expect(parsed.features[1].properties.name).toBe('Pier');
    expect(parsed.features[1].properties.secret).toBeUndefined();
    expect(geojson.extension).toBe('geojson');

    const kml = await encodeDatasetExport({...shared, dataType: EXPORT_DATA_TYPE.KML});
    expect(String(kml.data)).toContain('<coordinates>-122.4,37.8</coordinates>');
    expect(String(kml.data)).not.toContain('hidden-value');

    const kmz = await encodeDatasetExport({...shared, dataType: EXPORT_DATA_TYPE.KMZ});
    expect(Buffer.from(kmz.data as Uint8Array).includes(Buffer.from('doc.kml'))).toBe(true);

    const shapefile = await encodeDatasetExport({
      ...shared,
      dataType: EXPORT_DATA_TYPE.SHAPEFILE
    });
    const shapefileBytes = Buffer.from(shapefile.data as Uint8Array);
    expect(shapefile.extension).toBe('zip');
    expect(shapefileBytes.includes(Buffer.from('places.shp'))).toBe(true);
    expect(shapefileBytes.includes(Buffer.from('places.dbf'))).toBe(true);
    expect(shapefileBytes.includes(Buffer.from('hidden-value'))).toBe(false);

    const geopackage = await encodeDatasetExport({
      ...shared,
      dataType: EXPORT_DATA_TYPE.GEOPACKAGE
    });
    const SQL = await loadSqlJs();
    const db = new SQL.Database(new Uint8Array(geopackage.data as Uint8Array));
    const exported = db.exec('SELECT name FROM places');
    expect(exported[0].values.map(row => row[0])).toEqual(['Harbor', 'Pier']);
    const columns = db.exec('PRAGMA table_info(places)');
    const columnNames = columns[0].values.map(row => row[1]);
    expect(columnNames).not.toContain('secret');
    db.close();

    const geoparquet = await encodeDatasetExport({
      ...shared,
      dataType: EXPORT_DATA_TYPE.GEOPARQUET
    });
    const parquetBytes = Buffer.from(geoparquet.data as Uint8Array);
    expect(parquetBytes.subarray(0, 4).toString()).toBe('PAR1');
    expect(parquetBytes.includes(Buffer.from('"encoding":"WKB"'))).toBe(true);
    expect(parquetBytes.includes(Buffer.from('hidden-value'))).toBe(false);
  });

  test.each([
    {
      dimension: '2D',
      altitudes: [null, ''],
      expectedZ: 0,
      expectedCoordinates: [
        [-122.4, 37.8],
        [-122.41, 37.81]
      ]
    },
    {
      dimension: '3D',
      altitudes: [12, 24],
      expectedZ: 1,
      expectedCoordinates: [
        [-122.4, 37.8, 12],
        [-122.41, 37.81, 24]
      ]
    },
    {
      dimension: 'mixed 2D and 3D',
      altitudes: [12, null],
      expectedZ: 2,
      expectedCoordinates: [
        [-122.4, 37.8, 12],
        [-122.41, 37.81]
      ]
    }
  ])(
    'writes $dimension GeoPackage points with matching Z metadata',
    async ({altitudes, expectedZ, expectedCoordinates}) => {
      const altitudeFields = [...fields, {name: 'altitude', type: ALL_FIELD_TYPES.real}] as Field[];
      const altitudeFieldPairs = [
        {
          defaultName: 'point',
          pair: {
            lat: {fieldIdx: 2, value: 'lat'},
            lng: {fieldIdx: 3, value: 'lng'},
            altitude: {fieldIdx: 4, value: 'altitude'}
          },
          suffix: ['lat', 'lng', 'altitude']
        }
      ];
      const altitudeRows = rows.map((row, index) => [...row, altitudes[index]]);
      const geopackage = await encodeDatasetExport({
        data: createDataContainer(altitudeRows),
        fields: altitudeFields,
        fieldPairs: altitudeFieldPairs,
        dataType: EXPORT_DATA_TYPE.GEOPACKAGE,
        layerName: 'places'
      });
      const SQL = await loadSqlJs();
      const db = new SQL.Database(new Uint8Array(geopackage.data as Uint8Array));
      try {
        const z = db.exec('SELECT z FROM gpkg_geometry_columns')[0].values[0][0];
        const coordinates = db.exec('SELECT geom FROM places ORDER BY fid')[0].values.map(row => {
          const blob = row[0] as Uint8Array;
          const geometry = convertWKBToGeometry(blob.slice(8).buffer);
          return geometry.type === 'Point' ? geometry.coordinates : null;
        });
        expect({z, coordinates}).toEqual({z: expectedZ, coordinates: expectedCoordinates});
      } finally {
        db.close();
      }
    }
  );

  test.each<{name: string; geometry: Geometry; expectedGeometry: Geometry}>([
    {
      name: 'LineString',
      geometry: {
        type: 'LineString',
        coordinates: [
          [1, 2, 100],
          [3, 4]
        ]
      },
      expectedGeometry: {
        type: 'LineString',
        coordinates: [
          [1, 2, 100],
          [3, 4, 0]
        ]
      }
    },
    {
      name: 'LineString with a 2D first position',
      geometry: {
        type: 'LineString',
        coordinates: [
          [1, 2],
          [3, 4, 100]
        ]
      },
      expectedGeometry: {
        type: 'LineString',
        coordinates: [
          [1, 2, 0],
          [3, 4, 100]
        ]
      }
    },
    {
      name: 'MultiPoint with zero and negative altitudes',
      geometry: {
        type: 'MultiPoint',
        coordinates: [
          [1, 2, 0],
          [3, 4],
          [5, 6, -10]
        ]
      },
      expectedGeometry: {
        type: 'MultiPoint',
        coordinates: [
          [1, 2, 0],
          [3, 4, 0],
          [5, 6, -10]
        ]
      }
    },
    {
      name: 'Polygon',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0, 100],
            [1, 0],
            [1, 1],
            [0, 0, 100]
          ]
        ]
      },
      expectedGeometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0, 100],
            [1, 0, 0],
            [1, 1, 0],
            [0, 0, 100]
          ]
        ]
      }
    },
    {
      name: 'MultiLineString',
      geometry: {
        type: 'MultiLineString',
        coordinates: [
          [
            [1, 2, 100],
            [3, 4]
          ],
          [
            [5, 6],
            [7, 8]
          ]
        ]
      },
      expectedGeometry: {
        type: 'MultiLineString',
        coordinates: [
          [
            [1, 2, 100],
            [3, 4, 0]
          ],
          [
            [5, 6, 0],
            [7, 8, 0]
          ]
        ]
      }
    },
    {
      name: 'MultiPolygon',
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [0, 0, 100],
              [1, 0],
              [1, 1],
              [0, 0, 100]
            ]
          ]
        ]
      },
      expectedGeometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [0, 0, 100],
              [1, 0, 0],
              [1, 1, 0],
              [0, 0, 100]
            ]
          ]
        ]
      }
    },
    {
      name: 'nested GeometryCollection',
      geometry: {
        type: 'GeometryCollection',
        geometries: [
          {type: 'Point', coordinates: [1, 2, 100]},
          {
            type: 'GeometryCollection',
            geometries: [
              {type: 'Point', coordinates: [3, 4]},
              {
                type: 'LineString',
                coordinates: [
                  [5, 6],
                  [7, 8, -10]
                ]
              }
            ]
          }
        ]
      },
      expectedGeometry: {
        type: 'GeometryCollection',
        geometries: [
          {type: 'Point', coordinates: [1, 2, 100]},
          {
            type: 'GeometryCollection',
            geometries: [
              {type: 'Point', coordinates: [3, 4, 0]},
              {
                type: 'LineString',
                coordinates: [
                  [5, 6, 0],
                  [7, 8, -10]
                ]
              }
            ]
          }
        ]
      }
    }
  ])(
    'fills missing GeoPackage Z values in $name without mutating input',
    async ({geometry, expectedGeometry}) => {
      const original = JSON.parse(JSON.stringify(geometry));
      const geopackage = await encodeDatasetExport({
        data: createDataContainer([[geometry]]),
        fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}] as Field[],
        dataType: EXPORT_DATA_TYPE.GEOPACKAGE,
        layerName: 'mixed'
      });
      const SQL = await loadSqlJs();
      const db = new SQL.Database(new Uint8Array(geopackage.data as Uint8Array));
      try {
        const blob = db.exec('SELECT geom FROM mixed')[0].values[0][0] as Uint8Array;
        // The WKB reader flattens singleton MultiPolygons and cannot read GeometryCollections.
        expect(blob.slice(8)).toEqual(
          new Uint8Array(convertGeometryToWKB(expectedGeometry, {hasZ: true}))
        );
        expect(db.exec('SELECT z FROM gpkg_geometry_columns')[0].values[0][0]).toBe(1);
        expect(geometry).toEqual(original);
      } finally {
        db.close();
      }
    }
  );

  test('keeps separate 2D GeoPackage geometries when filling missing Z values', async () => {
    const geometries: Geometry[] = [
      {
        type: 'LineString',
        coordinates: [
          [1, 2, 100],
          [3, 4]
        ]
      },
      {
        type: 'LineString',
        coordinates: [
          [5, 6],
          [7, 8]
        ]
      }
    ];
    const geopackage = await encodeDatasetExport({
      data: createDataContainer(geometries.map(geometry => [geometry])),
      fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}] as Field[],
      dataType: EXPORT_DATA_TYPE.GEOPACKAGE,
      layerName: 'mixed'
    });
    const SQL = await loadSqlJs();
    const db = new SQL.Database(new Uint8Array(geopackage.data as Uint8Array));
    try {
      const exported = db
        .exec('SELECT geom FROM mixed ORDER BY fid')[0]
        .values.map(([value]) => convertWKBToGeometry((value as Uint8Array).slice(8).buffer));
      expect(exported).toEqual([
        {
          type: 'LineString',
          coordinates: [
            [1, 2, 100],
            [3, 4, 0]
          ]
        },
        {
          type: 'LineString',
          coordinates: [
            [5, 6],
            [7, 8]
          ]
        }
      ]);
      expect(db.exec('SELECT z FROM gpkg_geometry_columns')[0].values[0][0]).toBe(2);
    } finally {
      db.close();
    }
  });

  test('rejects mixed geometry families when exporting a shapefile', async () => {
    const geometryFields = [
      {name: '_geojson', type: ALL_FIELD_TYPES.geojson},
      {name: 'label', type: ALL_FIELD_TYPES.string}
    ] as Field[];
    const geometryRows = [
      [{type: 'Point', coordinates: [0, 0]}, 'point'],
      [
        {
          type: 'LineString',
          coordinates: [
            [0, 0],
            [1, 1]
          ]
        },
        'line'
      ]
    ];

    await expect(
      encodeDatasetExport({
        data: createDataContainer(geometryRows),
        fields: geometryFields,
        dataType: EXPORT_DATA_TYPE.SHAPEFILE,
        layerName: 'mixed'
      })
    ).rejects.toThrow('Shapefile export requires all geometries to have the same shape family.');
  });

  test('rounds noisy and tiny DBF numbers at the maximum supported precision', () => {
    const values = [0.1 + 0.2, 1e-7, -1e-7, 1e-16, -1e-16, null];
    const collection: FeatureCollection = {
      type: 'FeatureCollection',
      features: values.map((value, index) => ({
        type: 'Feature',
        geometry: {type: 'Point', coordinates: [index, index]},
        properties: {value}
      }))
    };

    const {dbf} = writeShapefile(collection);
    const view = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength);
    const headerLength = view.getUint16(8, true);
    const recordLength = view.getUint16(10, true);
    const fieldLength = dbf[32 + 16];
    const decimalCount = dbf[32 + 17];
    const decoder = new TextDecoder();
    const cells = values.map((_, index) => {
      const start = headerLength + index * recordLength + 1;
      return decoder.decode(dbf.subarray(start, start + fieldLength)).trim();
    });

    expect({fieldLength, decimalCount}).toEqual({fieldLength: 18, decimalCount: 15});
    expect(cells).toEqual([
      '0.300000000000000',
      '0.000000100000000',
      '-0.000000100000000',
      '0.000000000000000',
      '0.000000000000000',
      ''
    ]);
    expect(cells.filter(Boolean).every(cell => /^-?\d+(?:\.\d+)?$/.test(cell))).toBe(true);

    const parsed = DBFLoader.parseSync?.(dbf.buffer as ArrayBuffer, {
      dbf: {shape: 'rows'}
    }) as Array<{value: number | null}>;
    expect(parsed.map(row => row.value)).toEqual([0.3, 1e-7, -1e-7, 0, 0, null]);
  });

  test('uses the highest common precision that fits mixed magnitudes after rounding', () => {
    const values = [-1234567890123456, 999.9999, -12.3456, null];
    const collection: FeatureCollection = {
      type: 'FeatureCollection',
      features: values.map((value, index) => ({
        type: 'Feature',
        geometry: {type: 'Point', coordinates: [index, index]},
        properties: {value}
      }))
    };

    const {dbf} = writeShapefile(collection);
    const view = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength);
    const headerLength = view.getUint16(8, true);
    const recordLength = view.getUint16(10, true);
    const fieldLength = dbf[32 + 16];
    const decimalCount = dbf[32 + 17];
    const decoder = new TextDecoder();
    const cells = values.map((_, index) => {
      const start = headerLength + index * recordLength + 1;
      return decoder.decode(dbf.subarray(start, start + fieldLength)).trim();
    });

    expect({fieldLength, decimalCount}).toEqual({fieldLength: 19, decimalCount: 1});
    expect(cells).toEqual(['-1234567890123456.0', '1000.0', '-12.3', '']);

    const parsed = DBFLoader.parseSync?.(dbf.buffer as ArrayBuffer, {
      dbf: {shape: 'rows'}
    }) as Array<{value: number | null}>;
    expect(parsed.map(row => row.value)).toEqual([-1234567890123456, 1000, -12.3, null]);
  });

  test('keeps large positive and negative integers in numeric fields', () => {
    const values = [1e18, -1e17, null];
    const collection: FeatureCollection = {
      type: 'FeatureCollection',
      features: values.map((value, index) => ({
        type: 'Feature',
        geometry: {type: 'Point', coordinates: [index, index]},
        properties: {value}
      }))
    };

    const {dbf} = writeShapefile(collection);
    const view = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength);
    const headerLength = view.getUint16(8, true);
    const recordLength = view.getUint16(10, true);
    const fieldLength = dbf[32 + 16];
    const decimalCount = dbf[32 + 17];
    const decoder = new TextDecoder();
    const cells = values.map((_, index) => {
      const start = headerLength + index * recordLength + 1;
      return decoder.decode(dbf.subarray(start, start + fieldLength)).trim();
    });

    expect({fieldLength, decimalCount}).toEqual({fieldLength: 19, decimalCount: 0});
    expect(cells).toEqual(['1000000000000000000', '-100000000000000000', '']);
  });

  test.each([
    [1e19, 20],
    [-1e18, 20],
    [1e21, 22]
  ])('rejects the DBF number %s when its rounded integer needs %i bytes', (value, width) => {
    const collection: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {type: 'Point', coordinates: [0, 0]},
          properties: {value}
        }
      ]
    };

    expect(() => writeShapefile(collection)).toThrow(
      `DBF numeric field "value" requires ${width} bytes at zero decimal places; ` +
        'dBASE III numeric fields support at most 19.'
    );
  });

  test('keeps mixed finite and non-finite values in a DBF text field', () => {
    const values = [1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, null];
    const collection: FeatureCollection = {
      type: 'FeatureCollection',
      features: values.map((value, index) => ({
        type: 'Feature',
        geometry: {type: 'Point', coordinates: [index, index]},
        properties: {value}
      }))
    };

    const {dbf} = writeShapefile(collection);
    const view = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength);
    const headerLength = view.getUint16(8, true);
    const recordLength = view.getUint16(10, true);
    const fieldLength = dbf[32 + 16];
    const decoder = new TextDecoder();
    const cells = values.map((_, index) => {
      const start = headerLength + index * recordLength + 1;
      return decoder.decode(dbf.subarray(start, start + fieldLength)).trim();
    });

    expect(String.fromCharCode(dbf[32 + 11])).toBe('C');
    expect(cells).toEqual(['1', 'NaN', 'Infinity', '-Infinity', '']);
  });

  test('writes empty GeoParquet geometry_types when all CSV latitudes are out of range', async () => {
    const csv = processCsvData('name,lat,lng\nnorth,95,0\nsouth,-95,0');
    if (!csv) throw new Error('CSV import failed');
    const table = new KeplerTable({color: [1, 2, 3]}).updateSchema(csv);
    const exported = await encodeDatasetExport({
      data: table.dataContainer,
      fields: table.fields,
      fieldPairs: table.fieldPairs,
      dataType: EXPORT_DATA_TYPE.GEOPARQUET,
      layerName: 'locations'
    });
    const {readParquet} = jest.requireActual<typeof import('parquet-wasm')>('parquet-wasm/node');
    const result = tableFromIPC(readParquet(exported.data as Uint8Array).intoIPCStream());
    const geo = JSON.parse(result.schema.metadata.get('geo') ?? '{}');

    expect(result.getChild('name')?.toArray()).toEqual(['north', 'south']);
    expect(result.getChild('geometry')?.toArray()).toEqual([null, null]);
    expect(geo.columns.geometry.geometry_types).toEqual([]);
  });

  test.each<{
    name: string;
    geometries: (Geometry | null)[];
    expectedGeometries?: (Geometry | null)[];
    expectedTypes: string[];
  }>([
    {
      name: '3D Point, LineString and Polygon',
      geometries: [
        {type: 'Point', coordinates: [1, 2, 100]},
        {
          type: 'LineString',
          coordinates: [
            [1, 2, 0],
            [3, 4, -50.5]
          ]
        },
        {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0, 10],
              [10, 0, 20],
              [10, 10, 30],
              [0, 0, 10]
            ]
          ]
        }
      ],
      expectedTypes: ['Point Z', 'LineString Z', 'Polygon Z']
    },
    {
      name: 'mixed 2D and 3D rows with a null geometry',
      geometries: [
        {type: 'Point', coordinates: [1, 2]},
        null,
        {type: 'Point', coordinates: [3, 4, 100]},
        {type: 'Point', coordinates: [5, 6, 200]}
      ],
      expectedTypes: ['Point', 'Point Z']
    },
    {
      name: 'a LineString that misses one altitude',
      geometries: [
        {
          type: 'LineString',
          coordinates: [
            [1, 2],
            [3, 4, 100]
          ]
        }
      ],
      expectedGeometries: [
        {
          type: 'LineString',
          coordinates: [
            [1, 2, 0],
            [3, 4, 100]
          ]
        }
      ],
      expectedTypes: ['LineString Z']
    }
  ])(
    'keeps GeoParquet altitude for $name',
    async ({geometries, expectedGeometries = geometries, expectedTypes}) => {
      const original = JSON.parse(JSON.stringify(geometries));
      const exported = await encodeDatasetExport({
        data: createDataContainer(geometries.map(geometry => [geometry])),
        fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}] as Field[],
        dataType: EXPORT_DATA_TYPE.GEOPARQUET,
        layerName: 'altitude'
      });
      const {readParquet} = jest.requireActual<typeof import('parquet-wasm')>('parquet-wasm/node');
      const table = tableFromIPC(readParquet(exported.data as Uint8Array).intoIPCStream());
      const geo = JSON.parse(table.schema.metadata.get('geo') ?? '{}');
      expect(geo.columns.geometry.geometry_types).toEqual(expectedTypes);

      // Read the file back the way the Parquet import does.
      const imported = processArrowTable({shape: 'arrow-table', data: table});
      if (!imported) throw new Error('Parquet import failed');
      const dataset = new KeplerTable({color: [1, 2, 3]});
      await dataset.importData({data: imported});
      const {features} = datasetToFeatureCollection(dataset.dataContainer, dataset.fields);
      expect(features.map(({geometry}) => geometry)).toEqual(expectedGeometries);
      expect(geometries).toEqual(original);
    }
  );

  test('writes 2D WKB and metadata for GeoParquet data without altitude', async () => {
    const geometries: Geometry[] = [
      {type: 'Point', coordinates: [1, 2]},
      {
        type: 'LineString',
        coordinates: [
          [1, 2],
          [3, 4]
        ]
      }
    ];
    const exported = await encodeDatasetExport({
      data: createDataContainer(geometries.map(geometry => [geometry])),
      fields: [{name: '_geojson', type: ALL_FIELD_TYPES.geojson}] as Field[],
      dataType: EXPORT_DATA_TYPE.GEOPARQUET,
      layerName: 'flat'
    });
    const {readParquet} = jest.requireActual<typeof import('parquet-wasm')>('parquet-wasm/node');
    const table = tableFromIPC(readParquet(exported.data as Uint8Array).intoIPCStream());

    expect(table.getChild('geometry')?.toArray()).toEqual(
      geometries.map(geometry => new Uint8Array(convertGeometryToWKB(geometry)))
    );
    expect(JSON.parse(table.schema.metadata.get('geo') ?? '{}')).toEqual({
      version: '1.1.0',
      primary_column: 'geometry',
      columns: {geometry: {encoding: 'WKB', geometry_types: ['Point', 'LineString']}}
    });
  });

  test.each([128, 256])('keeps the scale of decimal%i columns', async bitWidth => {
    // 1234567890.12 looks like Unix time to the type analyzer.
    const amounts = [-18.75, null, 0.05, 1234567890.12];
    const unscaled = [-1875n, null, 5n, 123456789012n].map(
      value =>
        value &&
        Uint32Array.from({length: bitWidth / 32}, (_, i) =>
          Number(BigInt.asUintN(32, value >> BigInt(32 * i)))
        )
    );
    const source = new arrow.Table({
      lat: arrow.vectorFromArray([1, 2, 3, 4], new arrow.Float64()),
      lng: arrow.vectorFromArray([5, 6, 7, 8], new arrow.Float64()),
      amount: arrow.vectorFromArray(unscaled, new arrow.Decimal(2, 12, bitWidth))
    });
    const data = processArrowTable({shape: 'arrow-table', data: source} as any);
    if (!data) throw new Error('Decimal import failed');
    const dataset = new KeplerTable({color: [1, 2, 3]});
    await dataset.importData({data});
    const field = dataset.fields[2];
    expect(field).toMatchObject({type: ALL_FIELD_TYPES.real, analyzerType: 'FLOAT'});
    expect(amounts.map((_, index) => dataset.getValue('amount', index))).toEqual(amounts);
    expect(dataset.getColumnFilterProps('amount')).toMatchObject({
      type: 'range',
      domain: [-19, 1234567891]
    });
    expect(dataset.getColumnLayerDomain(field, 'linear')).toEqual([-18.75, 1234567890.12]);

    const shared = {
      data: dataset.dataContainer,
      fields: dataset.fields,
      fieldPairs: dataset.fieldPairs,
      layerName: 'amounts'
    };
    const geojson = await encodeDatasetExport({...shared, dataType: EXPORT_DATA_TYPE.GEOJSON});
    const {features} = JSON.parse(String(geojson.data));
    expect(features.map(({properties}) => properties.amount)).toEqual(amounts);

    const geoparquet = await encodeDatasetExport({
      ...shared,
      dataType: EXPORT_DATA_TYPE.GEOPARQUET
    });
    const {readParquet} = jest.requireActual<typeof import('parquet-wasm')>('parquet-wasm/node');
    const exported = tableFromIPC(readParquet(geoparquet.data as Uint8Array).intoIPCStream());
    expect(Array.from(exported.getChild('amount') ?? [])).toEqual(amounts);

    const saved = JSON.parse(JSON.stringify(datasetSchema[VERSIONS.v1].save(dataset)));
    const loaded = validateInputData(datasetSchema[VERSIONS.v1].load(saved).data);
    if (!loaded) throw new Error('Saved decimal validation failed');
    const restored = new KeplerTable({color: [1, 2, 3]}).updateSchema(loaded);
    expect(restored.fields[2].type).toBe(ALL_FIELD_TYPES.real);
    expect(amounts.map((_, index) => restored.getValue('amount', index))).toEqual(amounts);
  });

  test('writes geoparquet string columns the importer can read', async () => {
    const geoparquet = await encodeDatasetExport({
      data: container(),
      fields,
      fieldPairs,
      dataType: EXPORT_DATA_TYPE.GEOPARQUET,
      layerName: 'places'
    });
    const specifier = 'parquet-wasm/node';
    const imported = (await import(specifier)) as {
      readParquet?: (bytes: Uint8Array) => {intoIPCStream(): Uint8Array};
      default?: {readParquet: (bytes: Uint8Array) => {intoIPCStream(): Uint8Array}};
    };
    const api = imported.readParquet ? imported : imported.default;
    if (!api?.readParquet) {
      throw new Error('parquet-wasm failed to load');
    }
    const wasmTable = api.readParquet(new Uint8Array(geoparquet.data as Uint8Array));
    const arrowTable = tableFromIPC(wasmTable.intoIPCStream());

    expect(arrowTable.getChild('name')?.toArray()).toEqual(['Harbor', 'Pier']);
    expect(arrowTable.getChild('geometry')?.get(0)).toBeInstanceOf(Uint8Array);
    const schema = convertArrowToSchema(arrowTable.schema);
    expect(schema.fields.find(field => field.name === 'geometry')?.type).toBe('binary');
    expect(schema.fields.find(field => field.name === 'name')?.type).toBe('utf8');
  });

  test('writes typed integer fields without reclassifying integer-valued real fields', async () => {
    const typedFields = [
      {name: 'count', type: ALL_FIELD_TYPES.integer},
      {name: 'measurement', type: ALL_FIELD_TYPES.real},
      {name: 'unsafe_count', type: ALL_FIELD_TYPES.integer},
      {name: 'out_of_range_count', type: ALL_FIELD_TYPES.integer},
      {name: 'lat', type: ALL_FIELD_TYPES.real},
      {name: 'lng', type: ALL_FIELD_TYPES.real}
    ] as Field[];
    const typedRows = [
      [1, 1, Number.MAX_SAFE_INTEGER + 1, 9223372036854775808n, 37.8, -122.4],
      [null, 2, null, null, 37.81, -122.41],
      [2147483648, 3, null, null, 37.82, -122.42],
      [Number.MAX_SAFE_INTEGER, 4, null, null, 37.83, -122.43]
    ];
    const geoparquet = await encodeDatasetExport({
      data: createDataContainer(typedRows),
      fields: typedFields,
      fieldPairs: [
        {
          defaultName: 'point',
          pair: {
            lat: {fieldIdx: 4, value: 'lat'},
            lng: {fieldIdx: 5, value: 'lng'}
          },
          suffix: ['lat', 'lng']
        }
      ],
      dataType: EXPORT_DATA_TYPE.GEOPARQUET,
      layerName: 'typed-numbers'
    });
    const specifier = 'parquet-wasm/node';
    const imported = (await import(specifier)) as {
      readParquet?: (bytes: Uint8Array) => {intoIPCStream(): Uint8Array};
      default?: {readParquet: (bytes: Uint8Array) => {intoIPCStream(): Uint8Array}};
    };
    const api = imported.readParquet ? imported : imported.default;
    if (!api?.readParquet) {
      throw new Error('parquet-wasm failed to load');
    }
    const wasmTable = api.readParquet(new Uint8Array(geoparquet.data as Uint8Array));
    const arrowTable = tableFromIPC(wasmTable.intoIPCStream());

    const count = arrowTable.getChild('count');
    expect(String(count?.type)).toBe('Int64');
    expect(Array.from({length: count?.length ?? 0}, (_, index) => count?.get(index))).toEqual([
      1n,
      null,
      2147483648n,
      BigInt(Number.MAX_SAFE_INTEGER)
    ]);
    expect(String(arrowTable.getChild('measurement')?.type)).toBe('Float64');
    expect(String(arrowTable.getChild('unsafe_count')?.type)).toBe('Float64');
    expect(String(arrowTable.getChild('out_of_range_count')?.type)).toBe('Utf8');
  });

  test.each(['gpkg_contents', 'gpkg_geometry_columns', 'sqlite_sequence'])(
    'sanitizes the reserved GeoPackage layer name %s',
    async layerName => {
      const geopackage = await encodeDatasetExport({
        data: container(),
        fields,
        fieldPairs,
        dataType: EXPORT_DATA_TYPE.GEOPACKAGE,
        layerName
      });
      const SQL = await loadSqlJs();
      const db = new SQL.Database(new Uint8Array(geopackage.data as Uint8Array));
      try {
        const contents = db.exec('SELECT table_name FROM gpkg_contents');
        const exportedTable = String(contents[0].values[0][0]);
        expect(exportedTable).not.toBe(layerName);
        expect(exportedTable).not.toMatch(/^sqlite_/i);
        expect(db.exec(`SELECT COUNT(*) FROM "${exportedTable}"`)[0].values[0][0]).toBe(2);
      } finally {
        db.close();
      }
    }
  );

  test('uses a geojson column as feature geometry and drops it from properties', async () => {
    const polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
          [0, 0]
        ]
      ]
    };
    const geoFields = [
      {name: '_geojson', type: ALL_FIELD_TYPES.geojson},
      {name: 'label', type: ALL_FIELD_TYPES.string}
    ] as Field[];
    const geoRows = [[polygon, 'block']];
    const collection = datasetToFeatureCollection(createDataContainer(geoRows), geoFields);

    expect(collection.features[0].geometry).toEqual(polygon);
    expect(collection.features[0].properties).toEqual({label: 'block'});
  });
});

describe('geometry export fidelity', () => {
  const feature = (geometry: Geometry | null, properties = {}): Feature<Geometry | null> => ({
    type: 'Feature',
    geometry,
    properties
  });
  const collection = (...features: Feature<Geometry | null>[]): FeatureCollection =>
    // Both writers handle null geometries at runtime, despite their narrower public types.
    ({type: 'FeatureCollection', features} as FeatureCollection);

  test('KML preserves multipart geometries and closes polygon boundaries without mutating them', () => {
    const polygon: Geometry = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4]
        ],
        [
          [1, 1, 7],
          [1, 2, 7],
          [2, 2, 7],
          [2, 1, 7]
        ]
      ]
    };
    const input = collection(
      feature({
        type: 'GeometryCollection',
        geometries: [
          polygon,
          {
            type: 'MultiPoint',
            coordinates: [
              [10, 20],
              [30, 40, 0]
            ]
          },
          {
            type: 'MultiLineString',
            coordinates: [
              [
                [1, 2],
                [3, 4, 5]
              ],
              [
                [6, 7],
                [8, 9]
              ]
            ]
          },
          {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [20, 20],
                  [21, 20],
                  [21, 21],
                  [20, 20]
                ]
              ]
            ]
          }
        ]
      })
    );
    const before = structuredClone(input);
    const result = writeKml(input, 'geometries');
    expect(result).toContain('<outerBoundaryIs>');
    expect(result).toContain('<innerBoundaryIs>');
    expect(result).toContain('<coordinates>0,0 4,0 4,4 0,4 0,0</coordinates>');
    expect(result).toContain('<coordinates>1,1,7 1,2,7 2,2,7 2,1,7 1,1,7</coordinates>');
    expect(result).toContain('<Point><coordinates>10,20</coordinates></Point>');
    expect(result).toContain(
      '<Point><altitudeMode>absolute</altitudeMode><coordinates>30,40,0</coordinates></Point>'
    );
    expect(result).toContain(
      '<LineString><altitudeMode>absolute</altitudeMode><coordinates>1,2 3,4,5</coordinates></LineString>'
    );
    expect(result).toContain('<coordinates>6,7 8,9</coordinates>');
    expect(result.match(/<Polygon>/g)).toHaveLength(2);
    expect(input).toEqual(before);
  });

  test('KML retains empty and geometry-free features', () => {
    const result = writeKml(
      collection(
        feature(null),
        feature({type: 'GeometryCollection', geometries: []}),
        feature({type: 'Polygon', coordinates: []})
      ),
      'empty'
    );
    expect(result).toContain('<Placemark />');
    expect(result).toContain('<MultiGeometry />');
    expect(result).toContain('<Polygon />');
  });

  test('KML escapes metadata and keeps IDs without overwriting colliding property names', () => {
    const input = feature(null, {
      name: '<Harbor & "pier">',
      description: 'before\u0001after\nnext',
      feature_id: 'original',
      geojson_feature_id: 'second',
      geojson_feature_id_2: 'third',
      nested: {label: '<x>'},
      absent: null,
      zero: 0,
      disabled: false
    });
    input.id = 0;
    const result = writeKml(collection(input), 'A & B');
    expect(result).toContain('<name>A &amp; B</name>');
    expect(result).toContain('<name>&lt;Harbor &amp; &quot;pier&quot;&gt;</name>');
    expect(result).toMatch(/<description>before�after\n\s*next<\/description>/);
    expect(result).toContain('<Data name="geojson_feature_id_3"><value>0</value></Data>');
    expect(result).toContain('<Data name="feature_id"><value>original</value></Data>');
    expect(result).toContain(
      '<Data name="nested"><value>{&quot;label&quot;:&quot;&lt;x&gt;&quot;}</value></Data>'
    );
    expect(result).toContain('<Data name="absent"><value></value></Data>');
    expect(result).toContain('<Data name="disabled"><value>false</value></Data>');
    expect(result).not.toContain('<Data name="name">');
  });

  test('KML deduplicates shared styles and preserves zero width and clamped opacity', () => {
    const style = {
      'marker-color': '#abc',
      'marker-opacity': 0,
      stroke: '#123456',
      'stroke-opacity': 2,
      'stroke-width': 0,
      fill: '#f00',
      'fill-opacity': -1
    };
    const result = writeKml(collection(feature(null, style), feature(null, {...style})), 'styled');
    expect(result.match(/<Style id=/g)).toHaveLength(1);
    expect(result.match(/<styleUrl>#style-1<\/styleUrl>/g)).toHaveLength(2);
    expect(result).toContain('<IconStyle><color>00ccbbaa</color></IconStyle>');
    expect(result).toContain('<LineStyle><color>ff563412</color><width>0</width></LineStyle>');
    expect(result).toContain('<PolyStyle><color>000000ff</color></PolyStyle>');
  });

  test('KML ignores invalid colors and falls back to default opacity for non-finite values', () => {
    const result = writeKml(
      collection(
        feature(null, {
          'marker-color': 'red',
          stroke: '#00ff00',
          'stroke-opacity': 'bad',
          'stroke-width': 'bad',
          fill: '#123',
          'fill-opacity': 'bad'
        })
      ),
      'styles'
    );
    expect(result).not.toContain('<IconStyle>');
    expect(result).not.toContain('<width>');
    expect(result).toContain('<LineStyle><color>ff00ff00</color></LineStyle>');
    expect(result).toContain('<PolyStyle><color>99332211</color></PolyStyle>');
  });

  test('KML writes finite exponent coordinates as decimal text', () => {
    expect(
      writeKml(collection(feature({type: 'Point', coordinates: [1e-7, -2e-8, 1e21]})), 'tiny')
    ).toContain('<coordinates>0.0000001,-0.00000002,1000000000000000000000</coordinates>');
  });

  test.each([[1], [1, NaN], [Infinity, 2], [1, 2, -Infinity]])(
    'KML rejects unrepresentable coordinates %j with feature identity',
    (...coordinates) => {
      const invalid = feature({type: 'Point', coordinates});
      invalid.id = 'bad-coordinate';
      expect(() => writeKml(collection(invalid), 'invalid')).toThrow(KmlCoordinateError);
      expect(() => writeKml(collection(invalid), 'invalid')).toThrow('Feature bad-coordinate');
      delete invalid.id;
      expect(() => writeKml(collection(feature(null), invalid), 'invalid')).toThrow('Feature 1');
    }
  );

  // Decode the public SHP/SHX record layout independently of the writer.
  const records = ({shp, shx}: ReturnType<typeof writeShapefile>) => {
    const file = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
    const index = new DataView(shx.buffer, shx.byteOffset, shx.byteLength);
    expect(file.getInt32(0)).toBe(9994);
    expect(file.getInt32(24) * 2).toBe(shp.byteLength);
    expect(index.getInt32(24) * 2).toBe(shx.byteLength);
    return Array.from({length: (shx.length - 100) / 8}, (_, i) => {
      const offset = index.getInt32(100 + i * 8) * 2;
      const length = index.getInt32(104 + i * 8) * 2;
      expect(file.getInt32(offset)).toBe(i + 1);
      expect(file.getInt32(offset + 4) * 2).toBe(length);
      return new DataView(shp.buffer, shp.byteOffset + offset + 8, length);
    });
  };
  const pointAt = (view: DataView, offset: number) => [
    view.getFloat64(offset, true),
    view.getFloat64(offset + 8, true)
  ];
  const partsOf = (view: DataView) => {
    const numParts = view.getInt32(36, true);
    const numPoints = view.getInt32(40, true);
    const starts = Array.from({length: numParts}, (_, i) => view.getInt32(44 + i * 4, true));
    const points = Array.from({length: numPoints}, (_, i) =>
      pointAt(view, 44 + numParts * 4 + i * 16)
    );
    return starts.map((start, i) => points.slice(start, starts[i + 1] ?? numPoints));
  };

  test('Shapefile promotes points to multipoints and keeps null records aligned with attributes', () => {
    const output = writeShapefile(
      collection(
        feature({type: 'Point', coordinates: [-10, 20]}, {name: 'one'}),
        feature(null, {name: 'missing'}),
        feature(
          {
            type: 'MultiPoint',
            coordinates: [
              [30, -40],
              [50, 60]
            ]
          },
          {name: 'many'}
        )
      )
    );
    const views = records(output);
    expect(new DataView(output.shp.buffer).getInt32(32, true)).toBe(8);
    expect(views.map(view => view.getInt32(0, true))).toEqual([8, 0, 8]);
    expect(views[0].getInt32(36, true)).toBe(1);
    expect(pointAt(views[0], 40)).toEqual([-10, 20]);
    expect(views[2].getInt32(36, true)).toBe(2);
    expect(pointAt(views[2], 40)).toEqual([30, -40]);
    expect(pointAt(views[2], 56)).toEqual([50, 60]);
    expect(new DataView(output.dbf.buffer).getUint32(4, true)).toBe(3);
    expect(pointAt(new DataView(output.shp.buffer), 36)).toEqual([-10, -40]);
    expect(pointAt(new DataView(output.shp.buffer), 52)).toEqual([50, 60]);
  });

  test('Shapefile retains separate line parts and their coordinates', () => {
    const lines = [
      [
        [0, 1],
        [2, 3]
      ],
      [
        [-4, 5],
        [6, -7],
        [8, 9]
      ]
    ];
    const output = writeShapefile(
      collection(
        feature({type: 'LineString', coordinates: lines[0]}),
        feature({type: 'MultiLineString', coordinates: lines})
      )
    );
    const views = records(output);
    expect(views.map(view => view.getInt32(0, true))).toEqual([3, 3]);
    expect(partsOf(views[0])).toEqual([lines[0]]);
    expect(partsOf(views[1])).toEqual(lines);
  });

  test('Shapefile orients each polygon shell and hole without mutating input', () => {
    const shell = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0]
    ];
    const hole = [
      [1, 1],
      [1, 2],
      [2, 2],
      [2, 1],
      [1, 1]
    ];
    const otherShell = [
      [10, 10],
      [10, 11],
      [11, 11],
      [11, 10],
      [10, 10]
    ];
    const input = collection(
      feature({type: 'Polygon', coordinates: [shell, hole]}),
      feature({type: 'MultiPolygon', coordinates: [[shell, hole], [otherShell]]})
    );
    const before = structuredClone(input);
    const views = records(writeShapefile(input));
    expect(views.map(view => view.getInt32(0, true))).toEqual([5, 5]);
    expect(partsOf(views[0])).toEqual([[...shell].reverse(), [...hole].reverse()]);
    expect(partsOf(views[1])).toEqual([[...shell].reverse(), [...hole].reverse(), otherShell]);
    expect(input).toEqual(before);
  });

  test('Shapefile exports 3D GeoJSON Points as PointZ and reads back elevations', async () => {
    const {processGeojson} = await import('../data-processor');
    const {SHPLoader} = await import('@loaders.gl/shapefile');
    const source = collection(
      feature({type: 'Point', coordinates: [1, 2, 120]}),
      feature({type: 'Point', coordinates: [3, 4, 35]})
    );
    const dataset = processGeojson(source);
    if (!dataset) throw new Error('GeoJSON import failed');
    const table = new KeplerTable({color: [1, 2, 3]}).updateSchema(dataset);
    const exported = await encodeDatasetExport({
      data: table.dataContainer,
      fields: table.fields,
      dataType: EXPORT_DATA_TYPE.SHAPEFILE,
      layerName: 'elevations'
    });
    const files = await ZipLoader.parse(exported.data);
    const shp = new DataView(files['elevations.shp']);
    const shx = new DataView(files['elevations.shx']);
    for (const header of [shp, shx]) {
      expect(header.getInt32(32, true)).toBe(11);
      expect(header.getFloat64(68, true)).toBe(35);
      expect(header.getFloat64(76, true)).toBe(120);
      expect(header.getFloat64(84, true)).toBeLessThan(-1e38);
      expect(header.getFloat64(92, true)).toBeLessThan(-1e38);
      expect(header.getInt32(24)).toBe(header.byteLength / 2);
    }
    expect([100, 108].map(offset => shx.getInt32(offset))).toEqual([50, 72]);
    expect([104, 112].map(offset => shx.getInt32(offset))).toEqual([18, 18]);
    const {geometries}: {geometries: {positions: {value: ArrayLike<number>}}[]} =
      await SHPLoader.parse(files['elevations.shp']);
    const positions = geometries.map(geometry => Array.from(geometry.positions.value));
    expect(positions.map(position => position.slice(0, 3))).toEqual([
      [1, 2, 120],
      [3, 4, 35]
    ]);
    positions.forEach(position => expect(position[3]).toBeLessThan(-1e38));
  });

  test.each([
    {encoding: 'geoarrow.wkb', layout: 'xym'},
    {encoding: 'geoarrow.wkb', layout: 'xyz'},
    {encoding: 'geoarrow.wkb', layout: 'xyzm'},
    {encoding: 'geoarrow.point', layout: 'xym'},
    {encoding: 'geoarrow.point', layout: 'xyz'},
    {encoding: 'hex WKB', layout: 'xym'}
  ])('Shapefile uses the $encoding $layout dimensions for PointZ', async ({encoding, layout}) => {
    const hasZ = layout.includes('z');
    const hasM = layout.includes('m');
    const wkb = convertGeometryToWKB({type: 'Point', coordinates: [12, 34, 78, 56]}, {hasZ, hasM});
    let data;
    if (encoding === 'hex WKB') {
      data = processRowObject([{geometry: Buffer.from(wkb).toString('hex')}]);
    } else {
      const column =
        encoding === 'geoarrow.wkb'
          ? arrow.vectorFromArray([new Uint8Array(wkb)], new arrow.Binary())
          : arrow.vectorFromArray(
              [[12, 34, hasZ ? 78 : 56]],
              new arrow.FixedSizeList(3, new arrow.Field(layout, new arrow.Float64()))
            );
      const table = new arrow.Table({geometry: column});
      table.schema.fields[0].metadata.set('ARROW:extension:name', encoding);
      data = processArrowTable({shape: 'arrow-table', data: table} as any);
    }
    if (!data) throw new Error('Geometry import failed');
    const dataset = new KeplerTable({color: [1, 2, 3]});
    await dataset.importData({data});

    const exported = await encodeDatasetExport({
      data: createIndexedDataContainer(dataset.dataContainer, [0]),
      fields: dataset.fields,
      dataType: EXPORT_DATA_TYPE.SHAPEFILE,
      layerName: 'points'
    });
    const files = await ZipLoader.parse(exported.data);
    const shp = new DataView(files['points.shp']);
    expect(shp.getInt32(32, true)).toBe(hasZ ? 11 : 1);
    expect(shp.getInt32(108, true)).toBe(hasZ ? 11 : 1);
    expect([shp.getFloat64(112, true), shp.getFloat64(120, true)]).toEqual([12, 34]);
    if (hasZ) {
      expect(shp.getFloat64(128, true)).toBe(78);
      expect(shp.getFloat64(136, true)).toBeLessThan(-1e38);
    } else {
      expect(shp.getInt32(104)).toBe(10); // 20-byte XY record
    }
  });

  test.each([
    {encoding: 'geoarrow.wkb', type: 'Point', layout: 'xym'},
    {encoding: 'geoarrow.wkb', type: 'LineString', layout: 'xym'},
    {encoding: 'geoarrow.wkb', type: 'LineString', layout: 'xyzm'},
    {encoding: 'geoarrow.point', type: 'Point', layout: 'xym'},
    {encoding: 'geoarrow.point', type: 'Point', layout: 'xyz'},
    {encoding: 'geoarrow.linestring', type: 'LineString', layout: 'xym'},
    {encoding: 'geoarrow.linestring', type: 'LineString', layout: 'xyz'},
    {encoding: 'hex WKB', type: 'Point', layout: 'xym'}
  ])(
    'GeoParquet omits measures from $encoding $layout $type input',
    async ({encoding, type, layout}) => {
      const hasZ = layout.includes('z');
      const hasM = layout.includes('m');
      const path = [
        [12, 34, 78, 56],
        [13, 35, 79, 57]
      ];
      const geometryOf = (positions: number[][]) =>
        ({type, coordinates: type === 'Point' ? positions[0] : positions} as Geometry);
      const wkb = new Uint8Array(convertGeometryToWKB(geometryOf(path), {hasZ, hasM}));
      let data;
      if (encoding === 'hex WKB') {
        data = processRowObject([{geometry: Buffer.from(wkb).toString('hex')}]);
      } else {
        const positions = path.map(([x, y, z, m]) => [x, y, hasZ ? z : m]);
        const positionType = new arrow.FixedSizeList(
          3,
          new arrow.Field(layout, new arrow.Float64())
        );
        const columns: Record<string, () => arrow.Vector> = {
          'geoarrow.wkb': () => arrow.vectorFromArray([wkb], new arrow.Binary()),
          'geoarrow.point': () => arrow.vectorFromArray([positions[0]], positionType),
          'geoarrow.linestring': () =>
            arrow.vectorFromArray(
              [positions],
              new arrow.List(new arrow.Field('vertices', positionType))
            )
        };
        const table = new arrow.Table({geometry: columns[encoding]()});
        table.schema.fields[0].metadata.set('ARROW:extension:name', encoding);
        data = processArrowTable({shape: 'arrow-table', data: table} as any);
      }
      if (!data) throw new Error('Geometry import failed');
      const dataset = new KeplerTable({color: [1, 2, 3]});
      await dataset.importData({data});

      const exported = await encodeDatasetExport({
        data: dataset.dataContainer,
        fields: dataset.fields,
        dataType: EXPORT_DATA_TYPE.GEOPARQUET,
        layerName: 'measures'
      });
      const {readParquet} = jest.requireActual<typeof import('parquet-wasm')>('parquet-wasm/node');
      const result = tableFromIPC(readParquet(exported.data as Uint8Array).intoIPCStream());
      const geo = JSON.parse(result.schema.metadata.get('geo') ?? '{}');
      expect(geo.columns.geometry.geometry_types).toEqual([hasZ ? `${type} Z` : type]);
      expect(result.getChild('geometry')?.get(0)).toEqual(
        new Uint8Array(convertGeometryToWKB(geometryOf(path), {hasZ}))
      );
    }
  );

  test('Shapefile keeps null records and their SHX entries in PointZ output', () => {
    const parts = writeShapefile(
      collection(
        feature({type: 'Point', coordinates: [1, 2, 120]}),
        feature(null),
        feature({type: 'Point', coordinates: [3, 4, 35]})
      )
    );
    const shx = new DataView(parts.shx.buffer, parts.shx.byteOffset, parts.shx.byteLength);
    expect([100, 108, 116].map(offset => shx.getInt32(offset))).toEqual([50, 72, 78]);
    expect(records(parts).map(record => [record.getInt32(0, true), record.byteLength])).toEqual([
      [11, 36],
      [0, 4],
      [11, 36]
    ]);
    expect(new DataView(parts.dbf.buffer, parts.dbf.byteOffset).getUint32(4, true)).toBe(3);
  });

  test('Shapefile leaves mixed 2D/3D Points and 3D MultiPoints in their existing 2D layout', () => {
    const point = feature({type: 'Point', coordinates: [1, 2, 120]});
    const mixed = writeShapefile(collection(point, feature({type: 'Point', coordinates: [3, 4]})));
    const multi = writeShapefile(
      collection(point, feature({type: 'MultiPoint', coordinates: [[3, 4, 35]]}))
    );
    expect(records(mixed).map(record => [record.getInt32(0, true), record.byteLength])).toEqual([
      [1, 20],
      [1, 20]
    ]);
    expect(records(multi).map(record => record.getInt32(0, true))).toEqual([8, 8]);
  });

  test('Shapefile refuses empty, geometry-free and unsupported geometry collections', () => {
    expect(() => writeShapefile(collection())).toThrow('no features');
    expect(() => writeShapefile(collection(feature(null)))).toThrow('no supported geometries');
    expect(() =>
      writeShapefile(collection(feature({type: 'GeometryCollection', geometries: []})))
    ).toThrow('does not support GeometryCollection');
  });
});
