// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Layer} from '@deck.gl/core';
import {TextLayer} from '@deck.gl/layers';
import {FilterArrowExtension} from '@kepler.gl/deckgl-layers';
import {LEGEND_FADE_FACTOR} from '@kepler.gl/constants';
import {GeoArrowArcLayer, GeoArrowScatterplotLayer, GeoArrowTextLayer} from '@kepler.gl/deckgl-arrow-layers';
import type {InteractionConfig, LegendRangeHighlight} from '@kepler.gl/types';
import {getApplicationConfig} from '@kepler.gl/utils';
import type {KeplerTable} from '@kepler.gl/table';
import DimmingExtension, {type DimmingMode} from './dimming-extension';

type FeatureRow = (feature: any) => {index: number};
type RowClassifier = LegendRangeHighlight['getRowClass'];

const enabledExtension = new DimmingExtension();
const filterExtension = new DimmingExtension({packedFilter: true});
const disabledExtension = new DimmingExtension({enabled: false});

// Keep the most recent classifier through pointer leave/enter. Clearing a pin
// only changes the uniform. Formatting new data supplies a new row accessor.
const memberships = new WeakMap<
  FeatureRow,
  {classify: RowClassifier; featureClass: (feature: any) => number}
>();

export function applyLegendDimming<T extends Layer>(
  rendered: T[],
  {
    legendHighlight: highlight,
    fadeForLegend,
    dataset,
    interactionConfig
  }: {
    legendHighlight?: LegendRangeHighlight;
    fadeForLegend?: boolean;
    dataset: KeplerTable;
    interactionConfig?: Pick<InteractionConfig, 'legend'>;
  },
  featureRow: FeatureRow
): T[] {
  if (!getApplicationConfig().enableLegendHighlight) return rendered;

  const mode: DimmingMode = highlight ? 'exceptGroup' : fadeForLegend ? 'all' : 'off';
  const legend = interactionConfig?.legend;
  const enabled = mode !== 'off' || (legend?.enabled && legend.config?.highlightRanges);
  if (!enabled) memberships.delete(featureRow);
  let membership = memberships.get(featureRow);
  if (highlight && membership?.classify !== highlight.getRowClass) {
    const classify = highlight.getRowClass;
    membership = {
      classify,
      featureClass: feature => {
        const row = featureRow(feature);
        return row ? classify(row) : -1;
      }
    };
    memberships.set(featureRow, membership);
  }

  return rendered.map(layer => {
    const props = layer.props as Record<string, any>;
    const isLabel = layer instanceof TextLayer || layer instanceof GeoArrowTextLayer;
    const classify = isLabel ? membership?.classify : membership?.featureClass;
    const classTrigger = classify ? [classify, dataset.dataContainer, dataset.dataRevision] : [];
    const useFilter =
      enabled &&
      !(layer instanceof GeoArrowScatterplotLayer) &&
      !(layer instanceof GeoArrowArcLayer) &&
      props.extensions.some(e => e instanceof FilterArrowExtension);
    const extension = useFilter ? filterExtension : enabled ? enabledExtension : disabledExtension;
    const updates: Record<string, unknown> = {};
    const updateTriggers = {...props.updateTriggers, getDimmingGroup: classTrigger};
    if (useFilter && classify) {
      // Dashed paths can already occupy all 16 WebGL vertex attribute slots.
      // Preserve the filter shader's zero for hidden rows. Visible missing
      // values use one, and visible legend classes start at two.
      const filter = props.getFiltered;
      updates.getFiltered = (datum, info) => {
        const visible = typeof filter === 'function' ? filter(datum, info) : filter ?? 1;
        return visible ? classify(datum) + 2 : 0;
      };
      updateTriggers.getFiltered = [filter, props.updateTriggers?.getFiltered, ...classTrigger];
    }
    const lines = props._subLayerProps?.linestrings;
    return layer.clone({
      extensions: [extension, ...props.extensions],
      // Dashed lines override the parent extension list.
      ...(lines?.extensions && {
        _subLayerProps: {
          ...props._subLayerProps,
          linestrings: {...lines, extensions: [extension, ...lines.extensions]}
        }
      }),
      ...updates,
      getDimmingGroup: useFilter ? -1 : classify ?? -1,
      dimmingMode: mode,
      selectedDimmingGroup: highlight?.classIndex ?? -1,
      dimmingFactor: isLabel && mode === 'exceptGroup' ? 0 : LEGEND_FADE_FACTOR,
      updateTriggers
    }) as T;
  });
}
