// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {RasterSurfaceMeshLayer} from './raster-surface-layers';

describe('RasterSurfaceMeshLayer', () => {
  test('reports the area of its mesh, so the height map covers the whole tile', () => {
    const boundingBox = [
      [8, 46, 400],
      [9, 47, 4000]
    ];
    const layer = new RasterSurfaceMeshLayer({
      id: 'terrain',
      data: [1],
      mesh: {header: {boundingBox}, attributes: {}}
    } as any);
    // Same object every time: deck.gl redraws the height map when the identity changes.
    expect(layer.getBounds()).toBe(boundingBox);
  });
});
