// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Globe mode layer adjustments.
//
// Globe-specific adjustments handled here:
// - Grid / Hexagon aggregation cells on the globe: deck.gl 9.x's GridCellLayer /
//   HexagonCellLayer position cells in flat mercator common space and draw them with
//   project_common_position_to_clipspace, which leaves them on the XY plane through the
//   globe center rather than on its surface. ScaleEnhancedGridLayer /
//   ScaleEnhancedHexagonLayer swap in a globe-aware cell subclass (see
//   layer-utils/globe-cell-utils) that remaps each cell vertex from common space back to
//   lng/lat and onto the sphere.
// - Text/Label rendering with back-face culling: MVTLabelLayer renders place labels via a
//   TextLayer whose glyph sublayer is EnhancedMultiIconLayer, which degenerates glyph
//   vertices on the far side of the globe so labels don't show through the planet.
//   User layer text labels reuse the same inject (see globe-backface-cull) and, when a
//   background is enabled, EnhancedTextBackgroundLayer — a copy of EnhancedMultiIconLayer
//   for the background sublayer. The GLSL itself is unchanged from EnhancedMultiIconLayer.

export {
  AtmosphereLayerRealistic,
  AtmosphereSkyLayerRealistic,
  AtmosphereHugeHaloLayer,
  getGlobeAtmosphereLayer,
  getGlobeAtmosphereSkyLayer,
  getGlobeHugeHaloLayer
} from './atmosphere-layer';
export {GlobeDepthDiskLayer, getGlobeDepthDiskLayer} from './globe-depth-disk-layer';
export {
  getGlobeBaseLayers,
  getGlobeTopLayers,
  addGlobeTopLayers,
  getGlobeClearColor,
  getGlobeBasemapAttributions,
  resolveGlobeBasemapProvider,
  DEFAULT_BASEMAP_COLOR,
  getBasemapColors,
  getBasemapColorsForStyle
} from './globe-layers';
export type {GlobeBasemapProvider, GlobeAttribution} from './globe-layers';
export {MVTLabelLayer} from './mvt-label-layer';
export {default as EnhancedMultiIconLayer} from './enhanced-multi-icon-layer';
export {injectGlobeBackfaceCull} from './globe-backface-cull';
export {default as EnhancedTextBackgroundLayer} from './enhanced-text-background-layer';
export {KeplerGlobeView} from './globe-view';
export {getStarsBackgroundImage, getStarsBackgroundStyle, drawStarsBackground} from './globe-stars-layer';
