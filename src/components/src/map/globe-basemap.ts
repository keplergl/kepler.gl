// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Layer} from '@deck.gl/core';
import {
  resolveGlobeBasemapProvider,
  type GlobeAttribution,
  type GlobeBasemapProvider
} from '@kepler.gl/deckgl-layers';
import type {MapStyle} from '@kepler.gl/reducers';
import type {MapState} from '@kepler.gl/types';
import {getBaseMapLibrary} from '@kepler.gl/utils';

export type GlobeBasemapContext = {
  /** The current camera and globe configuration, including the export viewport when applicable. */
  mapState: MapState;
  mapStyle: MapStyle;
  mapIndex: number;
  isExport: boolean;
};

/**
 * A host-provided basemap rendered over Kepler's globe surface.
 * Projection changes are immediate when a custom basemap is supplied because
 * the built-in projection transition relies on Kepler's tile shaders.
 */
export type CustomGlobeBasemap = {
  /**
   * Build globe-compatible deck.gl layers for the current camera. Called only
   * when the globe basemap is visible, including image and video exports.
   * Return fresh layer instances for each map. An empty array omits basemap tiles.
   * Kepler renders the globe depth disk, surface, atmosphere and regular data layers.
   */
  getLayers: (context: GlobeBasemapContext) => readonly Layer[];
  /**
   * Attribution links for the custom data provider, displayed instead of the stock tile credits.
   * Image and video exports show the labels as text.
   */
  attributions?: GlobeAttribution[];
};

/**
 * The stock tile provider for the selected basemap style. The live globe, video exports
 * and their credits must all use this, so that they show and name the same provider.
 */
export function getGlobeBasemapProvider(
  mapStyle: Pick<MapStyle, 'styleType' | 'mapStyles'> | undefined,
  mapboxApiAccessToken?: string
): GlobeBasemapProvider {
  const currentStyle = mapStyle?.mapStyles?.[mapStyle.styleType];
  return resolveGlobeBasemapProvider(getBaseMapLibrary(currentStyle), mapboxApiAccessToken);
}

/** Avoid invoking host code when the globe or its basemap is hidden. */
export function getCustomGlobeBasemapLayers(
  customGlobeBasemap: CustomGlobeBasemap | undefined,
  context: GlobeBasemapContext
): readonly Layer[] | undefined {
  const {mapState} = context;
  const {globe} = mapState;
  if (!customGlobeBasemap || !globe?.enabled || !globe.config?.basemap) return undefined;
  // Untyped hosts may return nothing. Undefined would restore the stock tiles without their credits.
  return customGlobeBasemap.getLayers(context) ?? [];
}
