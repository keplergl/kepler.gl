// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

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
  }
}

OffsetSolidPolygonLayer.layerName = 'OffsetSolidPolygonLayer';
// Kepler-only prop; SolidPolygonLayer.defaultProps is DefaultProps<SolidPolygonLayerProps>.
OffsetSolidPolygonLayer.defaultProps = {
  ...(SolidPolygonLayer.defaultProps as object),
  getElevationOffset: {type: 'accessor', value: 0}
} as typeof SolidPolygonLayer.defaultProps;
