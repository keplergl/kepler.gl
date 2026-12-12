// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Layer, LayerExtension} from '@deck.gl/core';
import {TextLayer} from '@deck.gl/layers';
import {FilterArrowExtension} from '@kepler.gl/deckgl-layers';
import {LEGEND_FADE_FACTOR} from '@kepler.gl/constants';
import {GeoArrowScatterplotLayer, GeoArrowTextLayer} from '@kepler.gl/deckgl-arrow-layers';
import type {LegendRangeHighlight} from '@kepler.gl/types';
import type {KeplerTable} from '@kepler.gl/table';

type FeatureRow = (feature: any) => {index: number};
type RowClassifier = LegendRangeHighlight['getRowClass'];

const legendRange = {
  name: 'legendRange',
  vs: `
    #ifdef LEGEND_FILTER_ATTRIBUTE
      #define LEGEND_CLASS (filtered - 2.0)
    #else
      in float legendClass;
      #define LEGEND_CLASS legendClass
    #endif
    layout(std140) uniform legendRangeUniforms {
      float selected;
      float unmatchedOpacity;
    } legendRange;
    bool legendRange_matches(float value) {
      return legendRange.selected < 0.0 || value == legendRange.selected;
    }
  `,
  uniformTypes: {selected: 'f32', unmatchedOpacity: 'f32'} as const,
  inject: {
    // Clip whole labels, including their backgrounds and collision geometry.
    'vs:#main-start': `
      if (legendRange.unmatchedOpacity == 0.0 && !legendRange_matches(LEGEND_CLASS)) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
    `,
    'vs:DECKGL_FILTER_COLOR':
      'if (!legendRange_matches(LEGEND_CLASS)) color.a *= legendRange.unmatchedOpacity;'
  }
};

class LegendRangeExtension extends LayerExtension<{enabled: boolean; useFilter?: boolean}> {
  static extensionName = 'LegendRangeExtension';
  static defaultProps = {
    getLegendClass: {type: 'accessor', value: -1},
    legendSelectedClass: -1,
    legendUnmatchedOpacity: LEGEND_FADE_FACTOR
  };

  initializeState(this: Layer) {
    // Deck initializes extensions only on a primitive's first mount. Register a
    // constant attribute then, so the interaction can be enabled on a live map.
    this.getAttributeManager()?.add({
      legendClass: {size: 1, stepMode: 'dynamic', accessor: 'getLegendClass'}
    });
  }

  getShaders(this: Layer, extension: LegendRangeExtension) {
    return extension.opts.enabled
      ? {
          modules: [legendRange],
          defines: extension.opts.useFilter ? {LEGEND_FILTER_ATTRIBUTE: 1} : {}
        }
      : null;
  }

  updateState(
    this: Layer<{legendSelectedClass: number; legendUnmatchedOpacity: number}>,
    _,
    extension: LegendRangeExtension
  ) {
    if (!extension.opts.enabled) return;
    this.setShaderModuleProps({
      legendRange: {
        selected: this.props.legendSelectedClass,
        unmatchedOpacity: this.props.legendUnmatchedOpacity
      }
    });
  }
}

const enabledExtension = new LegendRangeExtension({enabled: true});
const filterExtension = new LegendRangeExtension({enabled: true, useFilter: true});
const disabledExtension = new LegendRangeExtension({enabled: false});

// Keep the most recent classifier through pointer leave/enter. Clearing a pin
// only changes the uniform. Formatting new data supplies a new row accessor.
const memberships = new WeakMap<
  FeatureRow,
  {classify: RowClassifier; featureClass: (feature: any) => number}
>();

export function highlightLegendFeatures<T extends Layer>(
  rendered: T[],
  highlight: LegendRangeHighlight | undefined,
  dataset: KeplerTable,
  featureRow: FeatureRow,
  enabled = true
): T[] {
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
      props.extensions.some(e => e instanceof FilterArrowExtension);
    const extension = useFilter ? filterExtension : enabled ? enabledExtension : disabledExtension;
    const updates: Record<string, unknown> = {};
    const updateTriggers = {...props.updateTriggers, getLegendClass: classTrigger};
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
      getLegendClass: useFilter ? -1 : classify ?? -1,
      legendSelectedClass: highlight?.classIndex ?? -1,
      legendUnmatchedOpacity: isLabel ? 0 : LEGEND_FADE_FACTOR,
      updateTriggers
    }) as T;
  });
}
