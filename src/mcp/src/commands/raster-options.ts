// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {PMTilesType} from '@kepler.gl/constants';
import {
  CATEGORICAL_COLORMAP_ID,
  DATA_SOURCE_COLOR_DEFAULTS,
  filterAvailablePresets,
  getEOBands,
  getSingleBandPresetOptions,
  PRESET_OPTIONS,
  RASTER_COLOR_RESET_PARAMS
} from '@kepler.gl/layers';
import type {Layer} from '@kepler.gl/layers';
import type KeplerTable from '@kepler.gl/table';

const SINGLE_BAND = 'singleBand';

/** Band choices of a STAC raster. PMTiles archives hold finished images without bands. */
export function getRasterChoices(layer: Layer, dataset?: KeplerTable): Record<string, string[]> {
  const stac = dataset?.metadata as any;
  if (layer.type !== 'rasterTile' || !stac || stac.pmtilesType === PMTilesType.RASTER) return {};
  const {colormapId} = layer.visConfigSettings as unknown as {
    colormapId: {options: {id: string}[]};
  };
  return {
    preset: filterAvailablePresets(stac, PRESET_OPTIONS) ?? [],
    colormapId: [
      ...colormapId.options.map(({id}) => id),
      // The palette of a categorical raster, as in the layer panel.
      ...(layer.config.visConfig.colorRange?.colorMap ? [CATEGORICAL_COLORMAP_ID] : [])
    ],
    singleBandName: (getEOBands(stac) ?? [])
      .map(({name, common_name: commonName}) => name || commonName)
      .filter((name): name is string => Boolean(name))
  };
}

/** Settings the layer panel changes together with the preset or band. */
export function getRasterPresetChanges(
  layer: Layer,
  dataset: KeplerTable,
  options: Record<string, unknown>
): Record<string, unknown> {
  if (!('preset' in options) && !('singleBandName' in options)) return {};
  const stac = dataset.metadata as any;
  const {visConfig} = layer.config;
  const preset = (options.preset ?? visConfig.preset) as string;
  const changes: Record<string, unknown> = {};
  if ('preset' in options) {
    changes.bandOverrides = null;
    if (
      preset === SINGLE_BAND &&
      visConfig.preset !== SINGLE_BAND &&
      !DATA_SOURCE_COLOR_DEFAULTS[stac.id]
    ) {
      Object.assign(changes, RASTER_COLOR_RESET_PARAMS);
    }
  }
  const bandName =
    options.singleBandName ??
    visConfig.singleBandName ??
    (preset === SINGLE_BAND ? getRasterChoices(layer, dataset).singleBandName[0] : null);
  if (preset === SINGLE_BAND && bandName) changes.singleBandName = bandName;

  // Without a value range for the whole source, colors can only follow the visible tiles.
  const range = (layer as any).getDataSourceParams?.(stac, preset, {
    singleBand: getSingleBandPresetOptions(stac, bandName),
    useBandStatistics: visConfig.useBandStatistics && !visConfig.colorRange?.colorMap
  });
  if (!Number.isFinite(range?.minPixelValue) || !Number.isFinite(range?.maxPixelValue)) {
    changes.dynamicColor = true;
  }
  return changes;
}
