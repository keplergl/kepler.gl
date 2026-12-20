// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {project} from '@deck.gl/core';

/** Shader module name used by deck.gl's FillStyleExtension. */
export const FILL_PATTERN_MODULE_NAME = 'fill';

/**
 * Corrects deck.gl procedural fill patterns in globe view.
 *
 * deck.gl's FillStyleExtension tiles patterns from the x/y of the common-space
 * position. On the globe that space is 3D, so patterns turn and stretch with
 * the location on the sphere. This hook rebuilds the pattern coordinates from
 * Web Mercator, so a pattern looks as it does on the flat map: at the view's
 * center latitude, Web Mercator and the globe have the same pixels per meter.
 *
 * Use it together with deck.gl's `fill` module, which declares `fill_uv` and
 * the `fill` uniforms, and runs its own hook first.
 */
export const globeFillPatternModule = {
  name: 'keplerGlobeFillPattern',
  dependencies: [project],
  inject: {
    'vs:DECKGL_FILTER_GL_POSITION': {
      order: 1,
      injection: /* glsl */ `
    if (fill.patternEnabled && fill.procedural && project.projectionMode == PROJECTION_MODE_GLOBE) {
      // The fill module adds this origin back when it reads fill_uv.
      fill_uv = project_mercator_(geometry.worldPosition.xy)
        - fill.uvCoordinateOrigin
        - fill.uvCoordinateOrigin64Low;
    }
  `
    }
  }
};

/** Shader modules that draw fill patterns. */
export const FILL_PATTERN_MODULE_NAMES = [FILL_PATTERN_MODULE_NAME, globeFillPatternModule.name];
