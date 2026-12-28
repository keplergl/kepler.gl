// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {visStateUpdaters, type KeplerGlState} from '@kepler.gl/reducers';
import {addNewLayersToSplitMap} from '@kepler.gl/utils';

type VisState = KeplerGlState['visState'];

const {INITIAL_VIS_STATE, applyMergersUpdater, removeFilterUpdater, removeLayerUpdater} =
  visStateUpdaters;

export const CLEAR_CONFIG_SECTIONS = '@@keplergl-jupyter/CLEAR_CONFIG_SECTIONS';

export const clearConfigSections = (sections: string[]) => ({
  type: CLEAR_CONFIG_SECTIONS,
  payload: sections
});

export const FINISH_CONFIG_MERGE = '@@keplergl-jupyter/FINISH_CONFIG_MERGE';

export const finishConfigMerge = (sections: string[]) => ({
  type: FINISH_CONFIG_MERGE,
  payload: sections
});

/**
 * Saved sections that kepler.gl appends to the map when it merges a config, with the state
 * each one fills. Entries that wait for their dataset are part of the section too.
 */
const APPENDED_SECTIONS: Record<string, (keyof VisState)[]> = {
  filters: ['filters', 'filterToBeMerged'],
  layers: ['layers', 'layerOrder', 'layerToBeMerged', 'layerOrderToBeMerged'],
  charts: ['charts', 'chartsToBeMerged'],
  effects: ['effects', 'effectOrder'],
  annotations: ['annotations', 'annotationsToBeMerged'],
  splitMaps: ['splitMaps', 'splitMapsToBeMerged'],
  cameraBookmarks: ['cameraBookmarks'],
  cameraTour: ['cameraTour'],
  additionalAttributions: ['additionalAttributions']
};

/** Empty the given sections, so that merging a config replaces them. Datasets stay loaded. */
export function clearConfigSectionsUpdater(
  state: KeplerGlState,
  {payload: sections}: ReturnType<typeof clearConfigSections>
): KeplerGlState {
  let visState = state.visState;
  // The updaters also refilter the datasets and drop references to the removed items.
  if (sections.includes('filters')) {
    for (let idx = visState.filters.length - 1; idx >= 0; idx--) {
      visState = removeFilterUpdater(visState, {idx});
    }
  }
  if (sections.includes('layers')) {
    visState = visState.layers.reduce((next, {id}) => removeLayerUpdater(next, {id}), visState);
  }
  if (sections.includes('editor')) {
    visState = {
      ...visState,
      editor: {...visState.editor, features: [], selectedFeature: null}
    };
  }
  const cleared = sections
    .flatMap(section => APPENDED_SECTIONS[section] ?? [])
    .map(key => [key, INITIAL_VIS_STATE[key]]);
  return {...state, visState: {...visState, ...Object.fromEntries(cleared)}};
}

/**
 * Prepare merged layers for rendering. kepler.gl computes their render data after it loads
 * datasets, so layers merged from a config alone are listed in the panel but draw nothing.
 */
export function finishConfigMergeUpdater(
  state: KeplerGlState,
  {payload: sections}: ReturnType<typeof finishConfigMerge>
): KeplerGlState {
  let visState = state.visState;
  if (sections.includes('layers') && !sections.includes('splitMaps')) {
    visState = {
      ...visState,
      splitMaps: addNewLayersToSplitMap(visState.splitMaps, visState.layers)
    };
  }
  // Without mergers or new datasets, this runs only the steps that follow a merge.
  visState = applyMergersUpdater(visState, {
    mergers: [],
    postMergerPayload: {newDataIds: []}
  });
  return {...state, visState};
}
