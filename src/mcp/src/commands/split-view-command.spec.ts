// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getSplitViewCommand} from './split-view-command';
import {ActionTypes, registerEntry, setMapSplitMode} from '@kepler.gl/actions';
import {MapSplitMode} from '@kepler.gl/constants';
import {LayerClasses} from '@kepler.gl/layers';
import {combinedUpdaters, keplerGlReducer, mapStateUpdaters} from '@kepler.gl/reducers';
import type {KeplerGlState} from '@kepler.gl/reducers';
import type {KeplerContext} from './types';

/**
 * Mock KeplerContext whose dispatch simulates the split-map reducer: toggling
 * index 0 adds the right panel, toggling index 1 removes it. Layer visibility
 * toggles are recorded but not applied (the command re-reads splitMaps between
 * the two panels, so the assertions only need the dispatch sequence).
 */
function makeCtx(opts: {split?: boolean; layers?: any[]} = {}) {
  const dispatched: any[] = [];
  const visState = {
    datasets: {},
    layers: opts.layers ?? [],
    splitMaps: opts.split ? [{layers: {}}, {layers: {}}] : [{layers: {}}]
  };
  const ctx = {
    getVisState: () => visState,
    dispatch: (action: any) => {
      dispatched.push(action);
      if (action.type === ActionTypes.TOGGLE_SPLIT_MAP) {
        if (action.payload === 0) {
          visState.splitMaps = [{layers: {}}, {layers: {}}];
        } else if (action.payload === 1) {
          visState.splitMaps = [{layers: {}}];
        }
      }
    },
    getValuesFromDataset: () => [],
    getMapBoundary: () => null,
    getMapboxToken: () => undefined,
    getDatasetContext: () => ''
  };
  return {ctx, getDispatched: () => dispatched};
}

type CommandResult = {success: boolean; error?: string; data?: Record<string, unknown>};

describe('map.split-view', () => {
  it('enables split view by toggling the right panel on', async () => {
    const {ctx, getDispatched} = makeCtx();
    const cmd = getSplitViewCommand(ctx as any);
    const result = (await cmd.execute({} as any, {action: 'enable'})) as CommandResult;

    expect(result.success).toBe(true);
    const splitToggles = getDispatched().filter(
      (a: any) => a.type === ActionTypes.TOGGLE_SPLIT_MAP
    );
    expect(splitToggles).toHaveLength(1);
    expect(splitToggles[0].payload).toBe(0);
  });

  it.each([MapSplitMode.DUAL_MAP, MapSplitMode.SWIPE_COMPARE])(
    'preserves global layer visibility when leaving %s, like the native Single control',
    async mapSplitMode => {
      const entry = keplerGlReducer(undefined, registerEntry({id: 'map'})).map as KeplerGlState;
      const state: KeplerGlState = {
        ...entry,
        mapState: {...entry.mapState, isSplit: true, mapSplitMode},
        visState: {
          ...entry.visState,
          layers: [
            new LayerClasses.point({id: 'left', isVisible: true}),
            new LayerClasses.point({id: 'right', isVisible: true}),
            new LayerClasses.point({id: 'unassigned', isVisible: true}),
            new LayerClasses.point({id: 'hidden', isVisible: false})
          ],
          splitMaps: [{layers: {left: true}}, {layers: {right: true}}]
        }
      };
      const single = setMapSplitMode({mapSplitMode: MapSplitMode.SINGLE_MAP});
      const expected = combinedUpdaters.setMapSplitModeUpdater(state, single);
      let actual = state;
      const dispatch = jest.fn(action => {
        if (action.type === ActionTypes.TOGGLE_SPLIT_MAP) {
          actual = combinedUpdaters.toggleSplitMapUpdater(actual, action);
        }
        if (action.type === ActionTypes.SET_MAP_SPLIT_MODE) {
          actual = combinedUpdaters.setMapSplitModeUpdater(actual, action);
        }
      });
      const ctx = {
        getVisState: () => actual.visState,
        getMapState: () => actual.mapState,
        dispatch
      } as unknown as KeplerContext;
      const cmd = getSplitViewCommand(ctx);
      const result = (await cmd.execute({} as any, {action: 'disable'})) as CommandResult;

      expect(result.success).toBe(true);
      expect(actual.visState.layers.map(layer => layer.config.isVisible)).toEqual([
        true,
        true,
        true,
        false
      ]);
      expect(actual.visState.splitMaps).toEqual([]);
      expect(actual.mapState).toEqual(expected.mapState);
      await cmd.execute({} as any, {action: 'disable'});
      expect(dispatch).toHaveBeenCalledTimes(1);
    }
  );

  it('assigns layers to each panel and toggles visibility to match', async () => {
    const layers = [{id: 'layer_a'}, {id: 'layer_b'}, {id: 'layer_c'}];
    const {ctx, getDispatched} = makeCtx({layers});
    const cmd = getSplitViewCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      action: 'enable',
      layerIdsForMap0: ['layer_a'],
      layerIdsForMap1: ['layer_b', 'layer_c']
    })) as CommandResult;

    expect(result.success).toBe(true);
    const toggles = getDispatched().filter((a: any) => a.type === ActionTypes.TOGGLE_LAYER_FOR_MAP);
    // layer_a shown only on map0; layer_b + layer_c shown only on map1
    expect(toggles).toHaveLength(3);
  });

  it('rejects an invalid action instead of falling through to enable', async () => {
    const {ctx, getDispatched} = makeCtx();
    const cmd = getSplitViewCommand(ctx as any);
    const result = (await cmd.execute({} as any, {action: 'toggle'})) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Invalid action/);
    // no split-map toggle dispatched
    expect(
      getDispatched().filter((a: any) => a.type === ActionTypes.TOGGLE_SPLIT_MAP)
    ).toHaveLength(0);
  });

  it('rejects unknown layer ids instead of silently hiding real layers', async () => {
    const layers = [{id: 'layer_a'}];
    const {ctx} = makeCtx({layers});
    const cmd = getSplitViewCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      action: 'enable',
      layerIdsForMap0: ['layer_a'],
      layerIdsForMap1: ['ghost']
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Unknown layer id/);
  });

  it('opens a swipe comparison at a divider position and switches to dual maps', async () => {
    const entry = keplerGlReducer(undefined, registerEntry({id: 'map'})).map as KeplerGlState;
    let state: KeplerGlState = {
      ...entry,
      visState: {...entry.visState, layers: [new LayerClasses.point({id: 'a', isVisible: true})]}
    };
    const dispatch = jest.fn(action => {
      state =
        action.type === ActionTypes.SET_MAP_SPLIT_MODE
          ? combinedUpdaters.setMapSplitModeUpdater(state, action)
          : {
              ...state,
              mapState: mapStateUpdaters.setSwipeComparePercentageUpdater(state.mapState, action)
            };
    });
    const command = getSplitViewCommand({
      getVisState: () => state.visState,
      getMapState: () => state.mapState,
      dispatch
    } as unknown as KeplerContext);
    const run = async input => (await command.execute({} as any, input)) as CommandResult;
    for (const input of [
      {action: 'enable', swipePercentage: 30},
      {action: 'enable', mode: 'dual', swipePercentage: 30},
      {action: 'enable', mode: 'swipe', swipePercentage: 130},
      ...[null, true, [30], '30', NaN].map(swipePercentage => ({
        action: 'enable',
        mode: 'swipe',
        swipePercentage
      })),
      {action: 'enable', mode: 'slide'}
    ])
      expect(await run(input)).toMatchObject({success: false});
    expect(dispatch).not.toHaveBeenCalled();

    expect(await run({action: 'enable', mode: 'swipe', swipePercentage: 30})).toMatchObject({
      success: true
    });
    expect(state.mapState).toMatchObject({
      mapSplitMode: MapSplitMode.SWIPE_COMPARE,
      swipeComparePercentage: 30
    });
    expect(state.visState.splitMaps).toHaveLength(2);
    await run({action: 'enable', swipePercentage: 70});
    expect(state.mapState.swipeComparePercentage).toBe(70);
    await run({action: 'enable', mode: 'dual'});
    expect(state.mapState.mapSplitMode).toBe(MapSplitMode.DUAL_MAP);
  });
});
