// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {RasterLayer, RasterMeshLayer} from '@kepler.gl/deckgl-layers';

import {withoutStaleDrape} from '../tile-projection';

/** Raster tile without elevation. Still a surface next to elevated tiles: flat, at sea level. */
export class RasterSurfaceLayer extends RasterLayer {
  static layerName = 'RasterSurfaceLayer';

  setShaderModuleProps(moduleProps: any) {
    super.setShaderModuleProps(withoutStaleDrape(this.props.operation, moduleProps));
  }
}

/** Elevated raster tile that other layers can be projected onto. */
export class RasterSurfaceMeshLayer extends RasterMeshLayer {
  static layerName = 'RasterSurfaceMeshLayer';

  /**
   * SimpleMeshLayer reports the bounds of its instance anchor, which isn't used here. The terrain
   * height map needs the area covered by the mesh. The box is part of the mesh, so its identity
   * changes only with the mesh, and the height map isn't redrawn without a reason.
   */
  getBounds() {
    return (this.props.mesh as any)?.header?.boundingBox ?? super.getBounds();
  }

  setShaderModuleProps(moduleProps: any) {
    super.setShaderModuleProps(withoutStaleDrape(this.props.operation, moduleProps));
  }
}
