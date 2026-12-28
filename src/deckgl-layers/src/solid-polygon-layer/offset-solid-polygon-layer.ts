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

// Leaves room for polygons that continue past the antimeridian.
const MAX_GRID_COORDINATE = 360;

/**
 * Whether a polygon can be cut along the globe's grid. The number of grid cells explodes for
 * coordinates that are not in degrees, such as projected meters, and is endless for Infinity.
 */
export function canCutByGlobeGrid(
  positions: ArrayLike<number>,
  size: number,
  start = 0,
  end = positions.length / size
): boolean {
  for (let i = start * size; i < end * size; i += size) {
    // Written so that NaN fails too.
    if (
      !(
        Math.abs(positions[i]) <= MAX_GRID_COORDINATE &&
        Math.abs(positions[i + 1]) <= MAX_GRID_COORDINATE
      )
    ) {
      return false;
    }
  }
  return true;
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
    this.guardGridCut();
  }

  /** Keep polygons whole when their coordinates are not usable longitudes and latitudes. */
  private guardGridCut(): void {
    const {polygonTesselator} = this.state as {polygonTesselator: any};
    const normalizeGeometry = polygonTesselator.normalizeGeometry.bind(polygonTesselator);
    polygonTesselator.normalizeGeometry = (polygon: unknown) => {
      const {opts, normalize, positionSize} = polygonTesselator;
      const {resolution, wrapLongitude} = opts;
      if (!normalize || !resolution) return normalizeGeometry(polygon);

      // deck.gl does not export its polygon normalization, so run it with the cuts turned off.
      Object.assign(opts, {resolution: undefined, wrapLongitude: false});
      let whole;
      try {
        whole = normalizeGeometry(polygon);
      } finally {
        Object.assign(opts, {resolution, wrapLongitude});
      }
      return canCutByGlobeGrid(whole.positions ?? whole, positionSize)
        ? normalizeGeometry(polygon)
        : whole;
    };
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
    const {tessellationFailed} = this.state as {tessellationFailed?: boolean};
    if (!this.isTessellationOutdated() && !(tessellationFailed && params.changeFlags.dataChanged)) {
      super.updateGeometry(params);
      return;
    }
    let failed = false;
    try {
      // Rebuild every polygon, even when only some of the data changed.
      super.updateGeometry({
        ...params,
        changeFlags: {
          ...params.changeFlags,
          dataChanged: false,
          updateTriggersChanged: {all: true}
        }
      });
    } catch (error) {
      // deck.gl switches viewports while it draws, where an uncaught error stops the whole map.
      failed = true;
      this.raiseError(error as Error, `update of ${this}`);
    }
    // Record a failure too, so that it is not repeated on every frame.
    this.setState({
      tessellationResolution: this.context.viewport.resolution,
      tessellationFailed: failed
    });
  }

  draw(opts: Parameters<SolidPolygonLayer['draw']>[0]): void {
    // A failed rebuild leaves the geometry incomplete.
    if (!(this.state as {tessellationFailed?: boolean}).tessellationFailed) super.draw(opts);
  }
}

OffsetSolidPolygonLayer.layerName = 'OffsetSolidPolygonLayer';
// Kepler-only prop; SolidPolygonLayer.defaultProps is DefaultProps<SolidPolygonLayerProps>.
OffsetSolidPolygonLayer.defaultProps = {
  ...(SolidPolygonLayer.defaultProps as object),
  getElevationOffset: {type: 'accessor', value: 0}
} as typeof SolidPolygonLayer.defaultProps;
