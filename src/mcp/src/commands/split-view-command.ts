// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {RoomCommand} from './types';
import {z} from 'zod';
import {
  setMapSplitMode,
  setSwipeComparePercentage,
  toggleSplitMap,
  toggleLayerForMap
} from '@kepler.gl/actions';
import {MapSplitMode} from '@kepler.gl/constants';
import type {KeplerContext} from './types';

const splitModes = {dual: MapSplitMode.DUAL_MAP, swipe: MapSplitMode.SWIPE_COMPARE} as const;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const splitViewCommandId = 'map.split-view' as const;

export function getSplitViewCommand(ctx: KeplerContext): RoomCommand {
  return {
    id: splitViewCommandId,
    name: 'Toggle split map view',
    group: 'Map',
    description: `Enable or disable the dual-map (split view) comparison mode.

When enabled, the map splits into two panels for side-by-side comparison. Pass layerIdsForMap0 / layerIdsForMap1 to assign which layers show ONLY in the left / right panel; without these, all layers show on both panels (no comparison).

Pass mode "swipe" to lay the two maps over each other with a draggable divider, or "dual" for side-by-side panels. In swipe mode, swipePercentage places the divider.

When disabled, the map returns to a single panel without changing any layer's global visibility.

Use the SAME colorBy / colorType for the layers being compared, so the comparison is fair.`,
    metadata: {readOnly: false, riskLevel: 'low', idempotent: true},
    inputSchema: z.object({
      action: z
        .enum(['enable', 'disable'])
        .describe('"enable" activates dual map mode; "disable" returns to a single map.'),
      mode: z
        .enum(['dual', 'swipe'])
        .optional()
        .describe('With "enable": "dual" panels (default) or a "swipe" comparison.'),
      swipePercentage: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Divider position in swipe mode, in percent of the width from the left.'),
      layerIdsForMap0: z
        .array(z.string())
        .optional()
        .describe(
          'Layer IDs to show ONLY in the LEFT panel. Layers not listed are hidden from the left panel.'
        ),
      layerIdsForMap1: z
        .array(z.string())
        .optional()
        .describe(
          'Layer IDs to show ONLY in the RIGHT panel. Layers not listed are hidden from the right panel.'
        )
    }) as any,
    execute: async (_execCtx, input) => {
      const {action, mode, swipePercentage, layerIdsForMap0, layerIdsForMap1} = (input ?? {}) as {
        action: 'enable' | 'disable';
        mode?: keyof typeof splitModes;
        swipePercentage?: number;
        layerIdsForMap0?: string[];
        layerIdsForMap1?: string[];
      };
      try {
        // Runtime guard: the bridge/webMCP call execute without zod parsing, so
        // a missing/invalid action must not fall through to the enable path and
        // toggle split view unexpectedly.
        if (action !== 'enable' && action !== 'disable') {
          return {
            success: false,
            commandId: splitViewCommandId,
            error: `Invalid action "${String(action)}". Must be "enable" or "disable".`,
            data: {
              instruction:
                'Pass action: "enable" to activate dual map mode, or "disable" to return to a single map.'
            }
          };
        }

        if (mode !== undefined && !Object.keys(splitModes).includes(mode)) {
          throw new Error(`Invalid mode "${String(mode)}". Must be "dual" or "swipe".`);
        }
        if (swipePercentage !== undefined) {
          const isSwipe =
            mode === 'swipe' ||
            (!mode && ctx.getMapState?.()?.mapSplitMode === MapSplitMode.SWIPE_COMPARE);
          if (action !== 'enable' || !isSwipe) {
            throw new Error('swipePercentage requires mode "swipe".');
          }
          if (!Number.isFinite(swipePercentage) || swipePercentage < 0 || swipePercentage > 100) {
            throw new Error('swipePercentage must be between 0 and 100.');
          }
        }

        // Runtime guard: the bridge/webMCP call execute without zod parsing, so
        // a string/object passed as layerIdsForMap0/1 must not be treated as
        // iterable (`.length`, `.filter`) and produce surprising layer toggles.
        // Reject non-array or non-string entries when these fields are provided.
        for (const [name, ids] of [
          ['layerIdsForMap0', layerIdsForMap0],
          ['layerIdsForMap1', layerIdsForMap1]
        ] as const) {
          if (
            ids !== undefined &&
            (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || id.length === 0))
          ) {
            return {
              success: false,
              commandId: splitViewCommandId,
              error: `Invalid ${name}. Must be an array of non-empty layer id strings.`,
              data: {
                instruction: `Pass ${name} as an array of layer id strings, or omit it to show all layers on that panel.`
              }
            };
          }
        }

        const visState = ctx.getVisState();
        const isSplit = visState.splitMaps && visState.splitMaps.length > 1;

        if (action === 'disable') {
          if (isSplit) {
            // Use the native Single action rather than inheriting one pane's visibility.
            ctx.dispatch(setMapSplitMode({mapSplitMode: MapSplitMode.SINGLE_MAP}));
          }
          return {
            success: true,
            commandId: splitViewCommandId,
            data: {details: 'Split map view disabled. Returned to single map view.'}
          };
        }

        // enable
        if (mode) {
          ctx.dispatch(setMapSplitMode({mapSplitMode: splitModes[mode]}));
        } else if (!isSplit) {
          ctx.dispatch(toggleSplitMap(0));
        }

        if (swipePercentage !== undefined) {
          ctx.dispatch(setSwipeComparePercentage({percentage: swipePercentage}));
        }

        const hasLayerAssignment =
          (layerIdsForMap0 && layerIdsForMap0.length > 0) ||
          (layerIdsForMap1 && layerIdsForMap1.length > 0);

        if (hasLayerAssignment) {
          await sleep(200);
          const updatedVis = ctx.getVisState();
          const splitMaps = updatedVis.splitMaps;

          if (splitMaps && splitMaps.length > 1) {
            const allLayers = updatedVis.layers || [];
            const allLayerIds = allLayers.map((l: any) => l.id);

            // Fail fast on unknown layer ids — silently ignoring them would
            // hide every real layer not listed and produce an unexpected blank
            // panel.
            const allLayerIdSet = new Set(allLayerIds);
            for (const [panel, ids] of [
              ['left (map0)', layerIdsForMap0],
              ['right (map1)', layerIdsForMap1]
            ] as const) {
              if (ids && ids.length > 0) {
                const unknown = ids.filter(id => !allLayerIdSet.has(id));
                if (unknown.length > 0) {
                  throw new Error(
                    `Unknown layer id(s) for the ${panel} panel: ${unknown.join(', ')}. ` +
                      `Available layer ids: ${allLayerIds.join(', ')}`
                  );
                }
              }
            }

            if (layerIdsForMap0 && layerIdsForMap0.length > 0) {
              const map0Layers = splitMaps[0]?.layers || {};
              const desiredSet0 = new Set(layerIdsForMap0);
              for (const layerId of allLayerIds) {
                // Coerce to boolean: a missing entry means "hidden", and
                // `toggleLayerForMapUpdater` toggles missing entries to visible.
                const isVisible = Boolean(map0Layers[layerId]);
                const shouldBeVisible = desiredSet0.has(layerId);
                if (isVisible !== shouldBeVisible) {
                  ctx.dispatch(toggleLayerForMap(0, layerId));
                }
              }
            }

            if (layerIdsForMap1 && layerIdsForMap1.length > 0) {
              const freshSplitMaps = ctx.getVisState().splitMaps;
              const map1Layers = freshSplitMaps?.[1]?.layers || {};
              const desiredSet1 = new Set(layerIdsForMap1);
              for (const layerId of allLayerIds) {
                // Coerce to boolean: a missing entry means "hidden", and
                // `toggleLayerForMapUpdater` toggles missing entries to visible.
                const isVisible = Boolean(map1Layers[layerId]);
                const shouldBeVisible = desiredSet1.has(layerId);
                if (isVisible !== shouldBeVisible) {
                  ctx.dispatch(toggleLayerForMap(1, layerId));
                }
              }
            }
          }
        }

        const finalVis = ctx.getVisState();
        const layers = finalVis.layers || [];

        return {
          success: true,
          commandId: splitViewCommandId,
          data: {
            details: `Split map view enabled. ${layers.length} layer(s) available.${
              hasLayerAssignment
                ? ` Left panel: ${(layerIdsForMap0 || []).length} layer(s), Right panel: ${
                    (layerIdsForMap1 || []).length
                  } layer(s).`
                : ' All layers visible on both panels. Provide layerIdsForMap0/layerIdsForMap1 to assign layers to each panel.'
            }`
          }
        };
      } catch (error) {
        return {
          success: false,
          commandId: splitViewCommandId,
          error: error instanceof Error ? error.message : 'Unknown error',
          data: {
            instruction:
              'Check that a map is loaded and layers exist. If the error persists, ask the user to try with different parameters.'
          }
        };
      }
    }
  };
}
