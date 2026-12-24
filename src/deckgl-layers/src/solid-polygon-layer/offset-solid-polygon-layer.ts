// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {UpdateParameters} from '@deck.gl/core';
import {SolidPolygonLayer, SolidPolygonLayerProps} from '@deck.gl/layers';

import {editShader, insertBefore} from '../layer-utils/shader-utils';
import {FILL_PATTERN_MODULE_NAMES} from '../deckgl-extensions/globe-fill-pattern-module';

const ELEVATION_OFFSET_DECL = 'in float elevations;';
const ELEVATION_OFFSET_DECL_REPLACEMENT = `in float elevations;
in float elevationOffsets;`;

/**
 * Lift SolidPolygonLayer geometry by a per-feature offset, independent of
 * Enable height / extrusion. Offset is added to vertex Z in world units.
 */
export function injectElevationOffsetShader(vs: string): string {
  return insertBefore(
    editShader(
      vs,
      'solid polygon vs add elevation offset attr',
      ELEVATION_OFFSET_DECL,
      ELEVATION_OFFSET_DECL_REPLACEMENT
    ),
    'solid polygon vs add elevation offset',
    'if (solidPolygon.extruded)',
    'pos.z += elevationOffsets;\n  '
  );
}

export type OffsetSolidPolygonLayerProps<DataT = any> = {
  getElevationOffset?: ((d: DataT) => number) | number;
} & SolidPolygonLayerProps<DataT>;

export default class OffsetSolidPolygonLayer<DataT = any> extends SolidPolygonLayer<
  DataT,
  OffsetSolidPolygonLayerProps<DataT>
> {
  getShaders(type: unknown): ReturnType<SolidPolygonLayer['getShaders']> {
    const shaders = super.getShaders(type);
    return {
      ...shaders,
      // Fill patterns apply to the top face only. Walls keep the solid fill color,
      // and their program would exceed the WebGL attribute limit with the pattern.
      modules:
        type === 'side'
          ? shaders.modules?.filter(module => !FILL_PATTERN_MODULE_NAMES.includes(module?.name))
          : shaders.modules,
      vs: injectElevationOffsetShader(shaders.vs)
    };
  }

  initializeState(): void {
    super.initializeState();
    this.getAttributeManager()?.add({
      elevationOffsets: {
        size: 1,
        stepMode: 'dynamic',
        accessor: 'getElevationOffset'
      }
    });
    this.setState({tessellationResolution: this.context.viewport.resolution});
  }

  /**
   * The globe view cuts polygons along a grid and the flat map does not. deck.gl only notices
   * the switch in PathLayer. Binary polygons are already triangulated, so they have no work here.
   */
  private isTessellationOutdated(): boolean {
    const {tessellationResolution} = this.state as {tessellationResolution?: number};
    return this.props._normalize && tessellationResolution !== this.context.viewport.resolution;
  }

  shouldUpdateState(params: UpdateParameters<this>): boolean {
    return super.shouldUpdateState(params) || this.isTessellationOutdated();
  }

  protected updateGeometry(params: UpdateParameters<this>): void {
    if (!this.isTessellationOutdated()) {
      super.updateGeometry(params);
      return;
    }
    // Rebuild every polygon, even when only some of the data changed.
    super.updateGeometry({
      ...params,
      changeFlags: {
        ...params.changeFlags,
        dataChanged: false,
        updateTriggersChanged: {all: true}
      }
    });
    this.setState({tessellationResolution: this.context.viewport.resolution});
  }
}

OffsetSolidPolygonLayer.layerName = 'OffsetSolidPolygonLayer';
// Kepler-only prop; SolidPolygonLayer.defaultProps is DefaultProps<SolidPolygonLayerProps>.
OffsetSolidPolygonLayer.defaultProps = {
  ...(SolidPolygonLayer.defaultProps as object),
  getElevationOffset: {type: 'accessor', value: 0}
} as typeof SolidPolygonLayer.defaultProps;
