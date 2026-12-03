// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {BitmapLayer} from '@deck.gl/layers';
import type {BitmapTransform} from './bitmap-warp';

// Keep deck's bitmap shader, image loading and pixel picking. Supply positions
// and their original image UVs together so picking follows the displayed texture.
export default class WarpedBitmapLayer extends BitmapLayer<{transform: BitmapTransform}> {
  static layerName = 'WarpedBitmapLayer';

  protected _createMesh() {
    const {transform} = this.props;
    const count = (transform.size - 1) * transform.subdivisions(this.context.viewport.resolution);
    const stride = count + 1;
    const positions = new Float64Array(stride * stride * 3);
    const texCoords = new Float32Array(stride * stride * 2);
    const indices = new Uint32Array(count * count * 6);
    let offset = 0;
    for (let row = 0; row <= count; row++) {
      for (let col = 0; col <= count; col++) {
        const index = row * stride + col;
        const uv: [number, number] = [col / count, row / count];
        positions.set(transform.position(transform.warpedUV(uv)), index * 3);
        texCoords.set(uv, index * 2);
        if (row < count && col < count) {
          indices.set(
            [index, index + stride, index + stride + 1, index, index + stride + 1, index + 1],
            offset
          );
          offset += 6;
        }
      }
    }
    return {positions, texCoords, indices, vertexCount: indices.length};
  }
}
