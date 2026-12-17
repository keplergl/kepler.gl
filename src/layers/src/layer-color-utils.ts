// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {findDefaultColorFieldWithValues} from '@kepler.gl/utils';
import type {KeplerTable} from '@kepler.gl/table';
import type Layer from './base-layer';

/** Apply optional color defaults only when initializing a new layer. */
export function applyDefaultColorField(
  layer: Layer,
  dataset: KeplerTable,
  channel = 'color'
): void {
  const previousConfig = layer.config;
  const {field} = layer.visualChannels[channel];
  if (previousConfig[field]) {
    return;
  }

  try {
    const colorField = findDefaultColorFieldWithValues(dataset);
    if (colorField) {
      layer.updateLayerConfig({[field]: colorField});
      layer.updateLayerVisualChannel(dataset, channel);
    }
  } catch {
    // Automatic coloring must not prevent initialization or leave a partial domain.
    layer.config = previousConfig;
  }
}

// Clockwise from true north. Facing the light brightens a slope.
export function hillshadeColor(azimuth: number, intensity: number) {
  const angle = (azimuth * Math.PI) / 180;
  const x = -Math.sin(angle) * intensity;
  const y = -Math.cos(angle) * intensity;
  return (color: number[], slope?: [number, number]) => {
    if (!slope || !color || !intensity) return color;
    const offset = Math.round(350 * (x * slope[0] + y * slope[1]));
    if (!offset) return color;
    const shift = Math.min(45, Math.max(-45, offset));
    return color.map((v, i) => (i < 3 ? Math.max(0, Math.min(255, v + shift)) : v));
  };
}
