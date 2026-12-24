// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {UpdateParameters} from '@deck.gl/core';
import {GeoJsonLayer} from '@deck.gl/layers';
import {cutPolygonByGrid, earcut} from '@math.gl/polygon';

type NumericArray = Float32Array | Float64Array | Uint8Array | Uint16Array | Uint32Array;
type VertexAttribute = {value: NumericArray; size?: number};

/** The binary `polygons-fill` data deck.gl's GeoJsonLayer builds from a BinaryFeatureCollection. */
export type BinaryPolygonFillData = {
  length: number;
  startIndices: ArrayLike<number>;
  attributes: Record<string, any>;
  featureIds?: VertexAttribute;
  numericProps?: Record<string, VertexAttribute>;
  [key: string]: unknown;
};

/** Triangulate each polygon, for data whose loader could not provide the triangles. */
function triangulate(positions: NumericArray, size: number, starts: ArrayLike<number>): number[] {
  const indices: number[] = [];
  for (let i = 0; i < starts.length - 1; i++) {
    const polygon = positions.subarray(starts[i] * size, starts[i + 1] * size);
    for (const index of earcut(polygon, undefined, size)) indices.push(starts[i] + index);
  }
  return indices;
}

/**
 * Cut precomputed fill triangles along a longitude/latitude grid, so that they follow the globe.
 *
 * deck.gl does this for the polygons it triangulates itself, but draws binary data as is. Large flat
 * triangles then sink below the surface, or face away from the camera and get culled.
 *
 * New vertices are appended after the outline of their polygon and are not marked as valid outline
 * vertices, so extruded walls are unaffected. They take per-vertex values from the triangle they split.
 */
export function cutPolygonFillByGrid(
  data: BinaryPolygonFillData,
  gridResolution: number
): BinaryPolygonFillData {
  const {startIndices, attributes, featureIds, numericProps} = data;
  const {getPolygon, indices: sourceIndices, instanceVertexValid, ...rest} = attributes;
  const positions = getPolygon?.value as NumericArray | undefined;
  if (!positions?.length) return data;

  const size: number = getPolygon.size;
  const vertexCount = positions.length / size;
  const triangles: ArrayLike<number> =
    sourceIndices?.value ?? sourceIndices ?? triangulate(positions, size, startIndices);

  const indices: number[] = [];
  // Added vertices, numbered from vertexCount until they are moved next to their polygon.
  const added: number[] = [];
  const addedSource: number[] = [];
  const addedPolygon: number[] = [];
  const addedCount = new Uint32Array(data.length);
  // Neighboring triangles share the vertices on their common edge.
  let shared = new Map<string, number>();
  let sharedPolygon = -1;
  let polygonIndex = 0;

  const cell = (vertex: number, axis: number) =>
    Math.floor(positions[vertex * size + axis] / gridResolution);
  // A vertex on a grid line belongs to the cells on both of its sides.
  const fitsInCell = (corners: number[], axis: number) => {
    const min = Math.min(...corners.map(corner => cell(corner, axis)));
    return corners.every(corner => positions[corner * size + axis] <= (min + 1) * gridResolution);
  };

  for (let i = 0; i < triangles.length; i += 3) {
    const corners = [triangles[i], triangles[i + 1], triangles[i + 2]];
    if (fitsInCell(corners, 0) && fitsInCell(corners, 1)) {
      indices.push(...corners);
      continue;
    }

    if (corners[0] < startIndices[polygonIndex]) polygonIndex = 0;
    while (corners[0] >= startIndices[polygonIndex + 1]) polygonIndex++;
    if (polygonIndex !== sharedPolygon) {
      shared = new Map();
      sharedPolygon = polygonIndex;
    }

    const triangle: number[] = [];
    for (const corner of corners) {
      const point = Array.from(positions.subarray(corner * size, (corner + 1) * size));
      triangle.push(...point);
      shared.set(point.join(), corner);
    }
    for (const piece of cutPolygonByGrid(triangle, null, {size, gridResolution})) {
      const vertices: number[] = [];
      for (let j = 0; j < piece.positions.length; j += size) {
        const point = Array.from(piece.positions.slice(j, j + size));
        const key = point.join();
        let vertex = shared.get(key);
        if (vertex === undefined) {
          vertex = vertexCount + addedSource.length;
          shared.set(key, vertex);
          added.push(...point);
          addedSource.push(corners[0]);
          addedPolygon.push(polygonIndex);
          addedCount[polygonIndex]++;
        }
        if (vertex !== vertices[vertices.length - 1] && vertex !== vertices[0]) {
          vertices.push(vertex);
        }
      }
      // Pieces of a triangle are convex.
      for (let j = 1; j < vertices.length - 1; j++) {
        indices.push(vertices[0], vertices[j], vertices[j + 1]);
      }
    }
  }

  if (!addedSource.length) {
    return sourceIndices
      ? data
      : {...data, attributes: {...attributes, indices: new Uint32Array(indices)}};
  }

  // Lay out every polygon as its original vertices followed by its added ones.
  const newStartIndices = new Uint32Array(data.length + 1);
  for (let i = 0; i < data.length; i++) {
    newStartIndices[i + 1] =
      newStartIndices[i] + startIndices[i + 1] - startIndices[i] + addedCount[i];
  }
  const newVertexCount = newStartIndices[data.length];
  // Old vertex number (including the added range) to new vertex number.
  const newIndex = new Uint32Array(vertexCount + addedSource.length);
  // New vertex number to the original vertex its values come from.
  const source = new Uint32Array(newVertexCount);
  const nextFree = new Uint32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    let vertex = newStartIndices[i];
    for (let j = startIndices[i]; j < startIndices[i + 1]; j++) {
      newIndex[j] = vertex;
      source[vertex++] = j;
    }
    nextFree[i] = vertex;
  }
  addedSource.forEach((sourceVertex, i) => {
    const vertex = nextFree[addedPolygon[i]]++;
    newIndex[vertexCount + i] = vertex;
    source[vertex] = sourceVertex;
  });

  const expand = <T extends VertexAttribute>(attribute: T): T => {
    const {value, size: valueSize = 1} = attribute;
    const expanded = new (value.constructor as any)(newVertexCount * valueSize);
    for (let i = 0; i < newVertexCount; i++) {
      for (let j = 0; j < valueSize; j++) {
        expanded[i * valueSize + j] = value[source[i] * valueSize + j];
      }
    }
    return {...attribute, value: expanded};
  };
  const expandAll = (values: Record<string, VertexAttribute>) =>
    Object.fromEntries(Object.entries(values).map(([key, value]) => [key, expand(value)]));

  const newPolygon = expand(getPolygon as VertexAttribute);
  const newVertexValid = instanceVertexValid && expand(instanceVertexValid as VertexAttribute);
  for (let i = 0; i < addedSource.length; i++) {
    const vertex = newIndex[vertexCount + i];
    for (let j = 0; j < size; j++) newPolygon.value[vertex * size + j] = added[i * size + j];
    if (newVertexValid) newVertexValid.value[vertex] = 0;
  }

  return {
    ...data,
    startIndices: newStartIndices,
    attributes: {
      ...expandAll(rest),
      getPolygon: newPolygon,
      ...(newVertexValid ? {instanceVertexValid: newVertexValid} : {}),
      indices: Uint32Array.from(indices, index => newIndex[index])
    },
    ...(featureIds ? {featureIds: expand(featureIds)} : {}),
    ...(numericProps ? {numericProps: expandAll(numericProps)} : {})
  };
}

type GlobeFillState = {
  /** The uncut fill data, kept to restore the flat map. Unset for GeoJSON features. */
  polygonFillData?: BinaryPolygonFillData;
  polygonFillResolution?: number;
};

/** GeoJsonLayer whose precomputed (binary) polygon fills follow the globe. */
export default class GlobeGeoJsonLayer extends GeoJsonLayer {
  shouldUpdateState(params: UpdateParameters<this>): boolean {
    const {polygonFillData, polygonFillResolution} = this.state as GlobeFillState;
    return (
      super.shouldUpdateState(params) ||
      Boolean(polygonFillData && polygonFillResolution !== this.context.viewport.resolution)
    );
  }

  updateState(params: UpdateParameters<this>): void {
    super.updateState(params);

    const state = this.state as typeof this.state & GlobeFillState;
    const {layerProps, binary} = state;
    const {dataChanged} = params.changeFlags;
    const polygonFillData = dataChanged
      ? binary
        ? (layerProps.polygons?.data as unknown as BinaryPolygonFillData)
        : undefined
      : state.polygonFillData;
    if (!polygonFillData) {
      // GeoJSON features are cut by the fill layer itself.
      if (state.polygonFillData) this.setState({polygonFillData});
      return;
    }

    const {resolution} = this.context.viewport;
    // setState schedules another update, so only call it when something changed.
    if (!dataChanged && state.polygonFillResolution === resolution) return;
    const data = resolution ? cutPolygonFillByGrid(polygonFillData, resolution) : polygonFillData;
    this.setState({
      layerProps: {...layerProps, polygons: {...layerProps.polygons, data}},
      polygonFillData,
      polygonFillResolution: resolution
    });
  }
}
