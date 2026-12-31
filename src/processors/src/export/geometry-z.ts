// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Adapted from GeoLibre (https://github.com/opengeos/GeoLibre), MIT License.

import type {Geometry, Position} from 'geojson';

export function visitPositions(geometry: Geometry, visit: (position: Position) => void): void {
  const walk = (geom: Geometry) => {
    switch (geom.type) {
      case 'Point':
        visit(geom.coordinates);
        break;
      case 'LineString':
      case 'MultiPoint':
        geom.coordinates.forEach(visit);
        break;
      case 'Polygon':
      case 'MultiLineString':
        geom.coordinates.forEach(part => part.forEach(visit));
        break;
      case 'MultiPolygon':
        geom.coordinates.forEach(polygon => polygon.forEach(ring => ring.forEach(visit)));
        break;
      case 'GeometryCollection':
        geom.geometries.forEach(walk);
        break;
      default:
        break;
    }
  };
  walk(geometry);
}

export function geometryHasZ(geometry: Geometry): boolean {
  let hasZ = false;
  visitPositions(geometry, position => {
    hasZ = hasZ || position.length >= 3;
  });
  return hasZ;
}

function mapPositions(geometry: Geometry, map: (position: Position) => Position): Geometry {
  switch (geometry.type) {
    case 'Point':
      return {...geometry, coordinates: map(geometry.coordinates)};
    case 'LineString':
    case 'MultiPoint':
      return {...geometry, coordinates: geometry.coordinates.map(map)};
    case 'Polygon':
    case 'MultiLineString':
      return {...geometry, coordinates: geometry.coordinates.map(part => part.map(map))};
    case 'MultiPolygon':
      return {
        ...geometry,
        coordinates: geometry.coordinates.map(polygon => polygon.map(ring => ring.map(map)))
      };
    case 'GeometryCollection':
      return {...geometry, geometries: geometry.geometries.map(child => mapPositions(child, map))};
  }
}

/** Our WKB encoder uses one dimensionality per geometry. Preserve supplied altitudes and
 * default missing Z to zero on an export copy, matching the KML export policy. */
export function withDefaultZ(geometry: Geometry): Geometry {
  return mapPositions(geometry, position => (position.length === 2 ? [...position, 0] : position));
}

/** Keep only longitude and latitude, on an export copy. */
export function to2D(geometry: Geometry): Geometry {
  return mapPositions(geometry, position => position.slice(0, 2));
}
