// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {collectDrawings, retainDroppedPolygonFilters} from './drawings';

jest.mock('@math.gl/wkb', () => ({}), {virtual: true});
jest.mock('ol/format/GeoJSON.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKB.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKT.js', () => ({}), {virtual: true});

const rectangle = {
  id: 'rect-1',
  properties: {shape: 'Rectangle', filterId: 'f1', isClosed: true},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-122.6, 37.6],
        [-122.2, 37.6],
        [-122.2, 38.0],
        [-122.6, 38.0],
        [-122.6, 37.6]
      ]
    ]
  }
};

describe('notebook drawing export', () => {
  test('exports rectangle bounds without a dataset', () => {
    const drawings = collectDrawings({
      filters: [{id: 'f1', type: 'polygon', value: rectangle}],
      layers: [],
      datasets: {}
    });

    expect(drawings.features).toHaveLength(1);
    expect(drawings.features[0].bbox).toEqual([-122.6, 37.6, -122.2, 38.0]);
    expect(drawings.features[0].properties).toEqual({
      shape: 'Rectangle',
      bbox: [-122.6, 37.6, -122.2, 38.0]
    });
    expect(drawings.features[0].properties?.pointCount).toBeUndefined();
  });

  test('stores a dropped polygon filter as a sketch so it can be reloaded', () => {
    const config = retainDroppedPolygonFilters(
      {version: 'v1', config: {visState: {filters: [], editor: {features: [], visible: true}}}},
      {filters: [{id: 'f1', type: 'polygon', value: rectangle}]}
    );

    expect(config.config?.visState?.editor?.features).toEqual([
      {
        type: 'Feature',
        id: 'rect-1',
        geometry: rectangle.geometry,
        properties: {
          shape: 'Rectangle',
          isClosed: true,
          bbox: [-122.6, 37.6, -122.2, 38.0]
        }
      }
    ]);
  });

  test('leaves a polygon filter that is already saved', () => {
    const config = {
      version: 'v1',
      config: {
        visState: {
          filters: [{id: 'f1', type: 'polygon', value: rectangle}],
          editor: {features: []}
        }
      }
    };

    expect(
      retainDroppedPolygonFilters(config, {
        filters: [{id: 'f1', type: 'polygon', value: rectangle}]
      })
    ).toBe(config);
  });
});
