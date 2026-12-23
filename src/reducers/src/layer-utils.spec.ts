// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {Layer as DeckLayer} from '@deck.gl/core';
import {ScatterplotLayer} from '@deck.gl/layers';
import {computeDeckLayers} from './layer-utils';
import {INITIAL_VIS_STATE} from './vis-state-updaters';

test('returns deck.gl layers in the custom render order', () => {
  const bottom = new ScatterplotLayer({id: 'bottom'});
  const top = new ScatterplotLayer({id: 'top'});
  const layers: DeckLayer[] = computeDeckLayers(
    {visState: INITIAL_VIS_STATE},
    {primaryMap: true},
    undefined,
    {layers: [bottom], topLayers: () => [top]}
  );
  expect(layers).toEqual([bottom, top]);
  expect(layers[0].props.id).toBe('bottom');
  expect(layers[1].props.id).toBe('top');
});
