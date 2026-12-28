// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerManager, MapView} from '@deck.gl/core';
import {KeplerGlobeView, OffsetSolidPolygonLayer} from '@kepler.gl/deckgl-layers';
import {geojsonToBinary} from '@loaders.gl/gis';
import {NullDevice} from '@luma.gl/test-utils';

import GlobeGeoJsonLayer, {BinaryPolygonFillData, cutPolygonFillByGrid} from './globe-polygon-fill';

const RESOLUTION = 5;

const feature = (coordinates: number[][][], index: number) => ({
  type: 'Feature' as const,
  properties: {index},
  geometry: {type: 'Polygon' as const, coordinates}
});
const box = (west: number, south: number, east: number, north: number) => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south]
];
// Wide and far north, like Russia, with a hole.
const wide = feature([box(31, 51, 149, 72), box(62, 58, 81, 66).reverse()], 0);
const small = feature([box(1, 1, 2, 2)], 1);
const wideArea = 118 * 21 - 19 * 8;

const toBinary = (features: ReturnType<typeof feature>[]) =>
  geojsonToBinary(features, {triangulate: true, fixRingWinding: true});

function getFillData(features: ReturnType<typeof feature>[]): BinaryPolygonFillData {
  const {polygons} = toBinary(features) as any;
  const vertexCount = polygons.positions.value.length / polygons.positions.size;
  const valid = new Uint16Array(vertexCount).fill(1);
  for (const index of polygons.primitivePolygonIndices.value) if (index) valid[index - 1] = 0;
  return {
    length: polygons.polygonIndices.value.length - 1,
    startIndices: polygons.polygonIndices.value,
    attributes: {
      getPolygon: polygons.positions,
      instanceVertexValid: {size: 1, value: valid},
      rowIndexes: {size: 1, value: new Uint32Array(polygons.globalFeatureIds.value)},
      indices: polygons.triangles.value
    },
    featureIds: polygons.featureIds,
    numericProps: polygons.numericProps
  };
}

function getTriangles({attributes}: BinaryPolygonFillData) {
  const {value, size} = attributes.getPolygon;
  const triangles: {row: number; points: number[][]}[] = [];
  for (let i = 0; i < attributes.indices.length; i += 3) {
    const vertices = Array.from<number>(attributes.indices.slice(i, i + 3));
    const rows = new Set(vertices.map(vertex => attributes.rowIndexes.value[vertex]));
    expect(rows.size).toBe(1);
    triangles.push({
      row: [...rows][0],
      points: vertices.map(vertex => Array.from(value.slice(vertex * size, (vertex + 1) * size)))
    });
  }
  return triangles;
}

const signedArea = ([a, b, c]: number[][]) =>
  ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;

describe('cutPolygonFillByGrid', () => {
  const source = getFillData([wide, small]);
  const result = cutPolygonFillByGrid(source, RESOLUTION);

  test('keeps every triangle inside one grid cell without changing coverage or winding', () => {
    const area = {0: 0, 1: 0};
    const winding = Math.sign(signedArea(getTriangles(source)[0].points));
    for (const {row, points} of getTriangles(result)) {
      for (const axis of [0, 1]) {
        const values = points.map(point => point[axis]);
        const cell = Math.floor(Math.min(...values) / RESOLUTION);
        expect(Math.max(...values)).toBeLessThanOrEqual((cell + 1) * RESOLUTION);
      }
      expect(signedArea(points) * winding).toBeGreaterThanOrEqual(0);
      area[row] += Math.abs(signedArea(points));
    }
    expect(area[0]).toBeCloseTo(wideArea, 6);
    expect(area[1]).toBeCloseTo(1, 6);
  });

  test('keeps the row values that colors and picking read', () => {
    for (const polygon of [0, 1]) {
      for (let i = result.startIndices[polygon]; i < result.startIndices[polygon + 1]; i++) {
        expect(result.attributes.rowIndexes.value[i]).toBe(polygon);
        expect(result.featureIds?.value[i]).toBe(polygon);
        expect(result.numericProps?.index.value[i]).toBe(polygon);
      }
    }
    expect(result.attributes.getPolygon.value.length).toBe(
      result.startIndices[2] * result.attributes.getPolygon.size
    );
  });

  test('cuts the outline where the fill edge is cut, so extruded walls meet it', () => {
    // Slanted edges, with a hole.
    const data = getFillData([
      feature(
        [
          [
            [31, 51],
            [149, 57],
            [123, 73],
            [31, 51]
          ],
          [
            [101, 58],
            [118, 66],
            [122, 59],
            [101, 58]
          ]
        ],
        0
      )
    ]);
    const cut = cutPolygonFillByGrid(data, RESOLUTION);
    const {getPolygon, instanceVertexValid} = cut.attributes;
    const toKey = (points: number[][]) =>
      points
        .map(point => point.map(value => value.toFixed(6)).join())
        .sort()
        .join(' ');

    const walls: string[] = [];
    for (let i = 0; i < cut.startIndices[1]; i++) {
      if (instanceVertexValid.value[i]) {
        const point = (vertex: number) =>
          Array.from<number>(
            getPolygon.value.slice(vertex * getPolygon.size, (vertex + 1) * getPolygon.size)
          );
        walls.push(toKey([point(i), point(i + 1)]));
      }
    }
    // Only the edges on the border of the fill belong to a single triangle.
    const edges = new Map<string, number>();
    for (const {points} of getTriangles(cut)) {
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 0]
      ]) {
        const key = toKey([points[a], points[b]]);
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    }
    const border = [...edges].filter(([, count]) => count === 1).map(([key]) => key);
    expect(walls.length).toBeGreaterThan(50);
    expect(walls.sort()).toEqual(border.sort());
  });

  test('interpolates altitude at the added vertices', () => {
    const ring = box(0, 0, 20, 4).map(([x, y]) => [x, y, x * 10]);
    const {attributes} = cutPolygonFillByGrid(getFillData([feature([ring], 0)]), RESOLUTION);
    const {value} = attributes.getPolygon;
    expect(value.length).toBeGreaterThan(ring.length * 3);
    for (let i = 0; i < value.length; i += 3) expect(value[i + 2]).toBeCloseTo(value[i] * 10);
  });

  test('triangulates data that arrives without triangles, keeping its holes', () => {
    const data = getFillData([wide]);
    const {indices, ...attributes} = data.attributes;
    expect(indices.length).toBeGreaterThan(0);
    const triangles = getTriangles(cutPolygonFillByGrid({...data, attributes}, RESOLUTION));
    const area = triangles.reduce((sum, {points}) => sum + Math.abs(signedArea(points)), 0);
    expect(area).toBeCloseTo(wideArea, 6);
  });

  test.each([
    ['projected', box(500000, 4000000, 600000, 4100000)],
    [
      'infinite',
      [
        [0, 0],
        [Infinity, 0],
        [20, 20],
        [0, 20],
        [0, 0]
      ]
    ],
    [
      'NaN',
      [
        [0, 0],
        [20, 0],
        [NaN, 20],
        [0, 20],
        [0, 0]
      ]
    ]
  ])('leaves a polygon with %s coordinates whole and still cuts the others', (_, ring) => {
    const data = getFillData([wide, feature([box(0, 0, 20, 20)], 1), small]);
    const start = data.startIndices[1];
    const {value, size} = data.attributes.getPolygon;
    ring.forEach((point, i) => value.set(point, (start + i) * size));

    const cut = cutPolygonFillByGrid(data, RESOLUTION);
    const triangles = getTriangles(cut);
    const ofRow = (row: number, all: typeof triangles) => all.filter(item => item.row === row);
    expect(ofRow(1, triangles)).toEqual(ofRow(1, getTriangles(data)));
    expect(cut.startIndices[2] - cut.startIndices[1]).toBe(ring.length);
    expect(ofRow(0, triangles).length).toBeGreaterThan(200);
    const area = ofRow(0, triangles).reduce((sum, t) => sum + Math.abs(signedArea(t.points)), 0);
    expect(area).toBeCloseTo(wideArea, 6);
  });

  test('cuts polygons that continue past the antimeridian', () => {
    const data = getFillData([feature([box(170, 50, 200, 70)], 0)]);
    expect(getTriangles(cutPolygonFillByGrid(data, RESOLUTION)).length).toBeGreaterThan(40);
  });

  test('returns small and empty data unchanged', () => {
    const data = getFillData([small]);
    expect(cutPolygonFillByGrid(data, RESOLUTION)).toBe(data);
    const empty = {
      length: 0,
      startIndices: [0],
      attributes: {getPolygon: {value: new Float64Array(0), size: 2}}
    };
    expect(cutPolygonFillByGrid(empty, RESOLUTION)).toBe(empty);
  });
});

describe('GlobeGeoJsonLayer', () => {
  const viewState = {longitude: 90, latitude: 60, zoom: 1};
  const size = {width: 800, height: 600, viewState};
  const flat = new MapView({}).makeViewport(size)!;
  const globe = new KeplerGlobeView({resolution: RESOLUTION}).makeViewport(size)!;

  test.each([
    ['GeoJSON features', [wide]],
    ['binary features', toBinary([wide])]
  ])('cuts the fill of %s when the map switches to globe, and restores it', (_, data) => {
    const errors: Error[] = [];
    const manager = new LayerManager(new NullDevice({}) as any, {viewport: flat});
    manager.setProps({onError: error => errors.push(error)} as any);
    const layer = () =>
      new GlobeGeoJsonLayer({
        id: 'geojson',
        data: data as any,
        stroked: false,
        _subLayerProps: {'polygons-fill': {type: OffsetSolidPolygonLayer}}
      });
    const getTriangleCount = (viewport: typeof flat) => {
      manager.activateViewport(viewport);
      manager.setLayers([layer()]);
      manager.updateLayers();
      const fill = manager.getLayers().find(({id}) => id === 'geojson-polygons-fill');
      return (fill?.state as any).polygonTesselator.vertexCount / 3;
    };

    const flatCount = getTriangleCount(flat);
    expect(flatCount).toBeLessThan(20);
    expect(getTriangleCount(globe)).toBeGreaterThan(200);
    expect(getTriangleCount(flat)).toBe(flatCount);
    expect(errors).toEqual([]);
    manager.finalize();
  });

  test('reports a fill that fails when the map switches to globe, without breaking the draw', () => {
    const errors: {message: string; id?: string}[] = [];
    const manager = new LayerManager(new NullDevice({}) as any, {viewport: flat});
    manager.setProps({
      onError: (error, source) => errors.push({message: error.message, id: source?.id})
    } as any);
    const layer = (id: string, features: ReturnType<typeof feature>[]) =>
      new GlobeGeoJsonLayer({
        id,
        data: features as any,
        stroked: false,
        _subLayerProps: {'polygons-fill': {type: OffsetSolidPolygonLayer}}
      });
    // Rounding can put a vertex just past the pole, which the flat map cannot project.
    const pastPole = feature([box(-60, -90.00000000000003, 60, -70)], 1);
    manager.setLayers([layer('bad', [wide, pastPole]), layer('good', [wide])]);
    manager.updateLayers();
    expect(errors.length).toBeGreaterThan(0);
    errors.length = 0;

    const fills = manager.getLayers().filter(({id}) => id.endsWith('polygons-fill'));
    expect(fills).toHaveLength(2);
    manager.activateViewport(globe);
    // deck.gl does this while it draws a frame. An error thrown here stops the whole map.
    const draw = (viewport: typeof globe) => fills.forEach(fill => fill.activateViewport(viewport));
    expect(() => draw(globe)).not.toThrow();
    expect(errors).toEqual([
      {message: expect.stringContaining('invalid latitude'), id: 'bad-polygons-fill'}
    ]);
    const good = fills.find(({id}) => id === 'good-polygons-fill');
    expect((good?.state as any).polygonTesselator.vertexCount / 3).toBeGreaterThan(200);

    // The failed fill is not rebuilt again on every frame.
    const moved = new KeplerGlobeView({resolution: RESOLUTION}).makeViewport({
      ...size,
      viewState: {...viewState, longitude: 80}
    })!;
    expect(() => draw(moved)).not.toThrow();
    expect(errors).toHaveLength(1);

    // New data brings the fill back.
    manager.setLayers([layer('bad', [wide]), layer('good', [wide])]);
    manager.updateLayers();
    const fixed = manager.getLayers().find(({id}) => id === 'bad-polygons-fill');
    expect(fixed?.state).toMatchObject({tessellationFailed: false});
    expect((fixed?.state as any).polygonTesselator.vertexCount / 3).toBeGreaterThan(200);
    expect(errors).toHaveLength(1);
    manager.finalize();
  });

  test('draws GeoJSON features with projected coordinates whole on the globe', () => {
    const errors: Error[] = [];
    const manager = new LayerManager(new NullDevice({}) as any, {viewport: globe});
    manager.setProps({onError: error => errors.push(error)} as any);
    const projected = feature(
      [box(500000, 4000000, 600000, 4100000), box(520000, 4020000, 540000, 4040000).reverse()],
      1
    );
    const getTriangleCount = (features: ReturnType<typeof feature>[]) => {
      manager.setLayers([
        new GlobeGeoJsonLayer({
          id: 'geojson',
          data: features as any,
          stroked: false,
          _subLayerProps: {'polygons-fill': {type: OffsetSolidPolygonLayer}}
        })
      ]);
      manager.updateLayers();
      const fill = manager.getLayers().find(({id}) => id === 'geojson-polygons-fill');
      return (fill?.state as any).polygonTesselator.vertexCount / 3;
    };

    const wideCount = getTriangleCount([wide]);
    expect(wideCount).toBeGreaterThan(200);
    // A square with a square hole takes 8 triangles.
    expect(getTriangleCount([wide, projected])).toBe(wideCount + 8);
    expect(errors).toEqual([]);
    manager.finalize();
  });
});
