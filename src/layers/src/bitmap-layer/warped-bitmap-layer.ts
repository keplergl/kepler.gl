// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {UpdateParameters} from '@deck.gl/core';
import {BitmapLayer} from '@deck.gl/layers';
import {getApplicationConfig} from '@kepler.gl/utils';
import type {BitmapTransform} from './bitmap-warp';

// Keep the image texture when switching views. Deck's bitmap mesh and texture
// coordinate conversion both depend on the viewport's angular resolution.
export class ViewportBitmapLayer<Props extends object = object> extends BitmapLayer<Props> {
  static layerName = 'ViewportBitmapLayer';

  declare state: BitmapLayer<Props>['state'] & {meshResolution?: number};

  shouldUpdateState(params: UpdateParameters<this>) {
    return (
      super.shouldUpdateState(params) ||
      (params.changeFlags.viewportChanged &&
        getApplicationConfig().enableGlobeViewTransition &&
        this.state.meshResolution !==
          (this.internalState?.viewport ?? params.context.viewport).resolution)
    );
  }

  updateState(params: UpdateParameters<this>) {
    super.updateState(params);
    if (!getApplicationConfig().enableGlobeViewTransition) return;
    const resolution = this.context.viewport.resolution;
    // Deck already refreshes both when the bounds change.
    if (
      params.props.bounds === params.oldProps.bounds &&
      resolution !== this.state.meshResolution
    ) {
      const mesh = this._createMesh();
      this.setState({mesh, ...this._getCoordinateUniforms()});
      this.getAttributeManager()?.invalidateAll();
    }
    // Adding or removing the projection shader also replaces the GPU model.
    this.state.model?.setVertexCount(this.state.mesh.vertexCount);
    this.state.meshResolution = resolution;
  }
}

// Keep deck's bitmap shader, image loading and pixel picking. Supply positions
// and their original image UVs together so picking follows the displayed texture.
export default class WarpedBitmapLayer extends ViewportBitmapLayer<{transform: BitmapTransform}> {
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
