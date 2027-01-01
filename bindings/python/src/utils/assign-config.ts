// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {visStateUpdaters, type KeplerGlState} from '@kepler.gl/reducers';
import {addNewLayersToSplitMap} from '@kepler.gl/utils';

type VisState = KeplerGlState['visState'];
type SavedItem = {id?: string; crossFilter?: {enabled?: boolean; filterId?: string}};

const {
  INITIAL_VIS_STATE,
  applyMergersUpdater,
  removeChartUpdater,
  removeFilterUpdater,
  removeLayerUpdater
} = visStateUpdaters;

export const CLEAR_CONFIG_SECTIONS = '@@keplergl-jupyter/CLEAR_CONFIG_SECTIONS';

/** @param saved the parsed `visState` of the config that is about to be merged */
export const clearConfigSections = (saved: Record<string, unknown>) => ({
  type: CLEAR_CONFIG_SECTIONS,
  payload: saved
});

export const FINISH_CONFIG_MERGE = '@@keplergl-jupyter/FINISH_CONFIG_MERGE';

export const finishConfigMerge = () => ({type: FINISH_CONFIG_MERGE});

/**
 * Saved sections that kepler.gl appends to the map when it merges a config, with the state
 * each one fills. Entries that wait for their dataset are part of the section too.
 */
const APPENDED_SECTIONS: Record<string, (keyof VisState)[]> = {
  filters: ['filters', 'filterToBeMerged'],
  layers: [
    'layers',
    'layerData',
    'layerOrder',
    'layerToBeMerged',
    'layerOrderToBeMerged',
    // These point at the layer objects being replaced.
    'clicked',
    'hoverInfo'
  ],
  charts: ['charts', 'chartsToBeMerged'],
  effects: ['effects', 'effectOrder'],
  annotations: ['annotations', 'annotationsToBeMerged'],
  splitMaps: ['splitMaps', 'splitMapsToBeMerged'],
  cameraBookmarks: ['cameraBookmarks'],
  cameraTour: ['cameraTour'],
  additionalAttributions: ['additionalAttributions']
};

function savedItems(section: unknown): Map<string | undefined, SavedItem> {
  const items: SavedItem[] = Array.isArray(section) ? section : [];
  return new Map(items.map(item => [item?.id, item]));
}

function clearFilters(state: VisState, section: unknown): VisState {
  const saved = savedItems(section);
  // Removing a filter that a chart owns also clears the chart's selection, and a heatmap's two
  // filters go together. Do that only for filters that do not come back.
  let visState = state;
  for (const {id} of state.filters) {
    const idx = visState.filters.findIndex(filter => filter.id === id);
    if (idx >= 0 && !saved.has(id)) {
      visState = removeFilterUpdater(visState, {idx});
    }
  }
  const {charts} = visState;
  visState = {...visState, charts: []};
  while (visState.filters.length) {
    visState = removeFilterUpdater(visState, {idx: visState.filters.length - 1});
  }
  return {...visState, charts};
}

/** Remove the charts that do not come back, or come back without the filters they own. */
function clearCharts(state: VisState, section: unknown): VisState {
  const saved = savedItems(section);
  return state.charts
    .filter(({id, crossFilter}) => {
      const next = saved.get(id)?.crossFilter;
      return !next?.enabled || next.filterId !== crossFilter?.filterId;
    })
    .reduce((visState, {id}) => removeChartUpdater(visState, {id}), state);
}

/** Remove the layers that do not come back, with their charts and their other settings. */
function clearLayers(state: VisState, section: unknown): VisState {
  const saved = savedItems(section);
  return state.layers
    .filter(({id}) => !saved.has(id))
    .reduce((visState, {id}) => removeLayerUpdater(visState, {id}), state);
}

/**
 * Empty the sections that the config contains, so that merging it replaces them. Datasets stay
 * loaded, and so do the parts of other sections that belong to items the config brings back.
 */
export function clearConfigSectionsUpdater(
  state: KeplerGlState,
  {payload: saved}: ReturnType<typeof clearConfigSections>
): KeplerGlState {
  let visState = state.visState;
  if ('filters' in saved) {
    visState = clearFilters(visState, saved.filters);
  }
  if ('charts' in saved) {
    visState = clearCharts(visState, saved.charts);
  }
  if ('layers' in saved) {
    visState = clearLayers(visState, saved.layers);
  }
  if ('editor' in saved) {
    visState = {
      ...visState,
      editor: {...visState.editor, features: [], selectedFeature: null}
    };
  }
  const cleared = Object.keys(saved)
    .flatMap(section => APPENDED_SECTIONS[section] ?? [])
    .map(key => [key, INITIAL_VIS_STATE[key]]);
  return {...state, visState: {...visState, ...Object.fromEntries(cleared)}};
}

/**
 * Prepare merged layers for rendering. kepler.gl computes their render data after it loads
 * datasets, so layers merged from a config alone are listed in the panel but draw nothing.
 */
export function finishConfigMergeUpdater(state: KeplerGlState): KeplerGlState {
  const {layers, splitMaps} = state.visState;
  // A layer that is already in a panel keeps its visibility in each of them.
  const newLayers = layers.filter(({id}) => !splitMaps.some(panel => id in panel.layers));
  // Without mergers or new datasets, this runs only the steps that follow a merge.
  const visState = applyMergersUpdater(
    {...state.visState, splitMaps: addNewLayersToSplitMap(splitMaps, newLayers)},
    {mergers: [], postMergerPayload: {newDataIds: []}}
  );
  return {...state, visState};
}
