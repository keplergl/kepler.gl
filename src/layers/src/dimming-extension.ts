// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {CompositeLayer, Layer, LayerExtension} from '@deck.gl/core';

export type Dimming = {
  factor: number;
  /** Inclusive numeric bounds. Omit to fade the whole layer. */
  range?: [number, number];
  outside?: boolean;
};

const dimming = {
  name: 'dimming',
  vs: `
    #ifdef DIMMING_PACKED_FILTER
      #define DIMMING_VALUE (filtered - 2.0)
    #else
      in float dimmingValue;
      #define DIMMING_VALUE dimmingValue
    #endif
    layout(std140) uniform dimmingUniforms {
      vec2 bounds;
      int mode;
      float factor;
    } dimming;
    bool dimming_applies(float value) {
      bool inside = value >= dimming.bounds.x && value <= dimming.bounds.y;
      return dimming.mode == 0 || (dimming.mode == 1 ? inside : !inside);
    }
  `,
  uniformTypes: {bounds: 'vec2<f32>', mode: 'i32', factor: 'f32'} as const,
  inject: {
    // Zero also hides label backgrounds and their collision geometry.
    'vs:#main-start': `
      if (dimming.factor == 0.0 && dimming_applies(DIMMING_VALUE)) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
    `,
    'vs:DECKGL_FILTER_COLOR': 'if (dimming_applies(DIMMING_VALUE)) color.a *= dimming.factor;'
  }
};

/** Draw-time alpha multiplier for layers with a vertex color hook. */
export default class DimmingExtension extends LayerExtension<{
  enabled?: boolean;
  packedFilter?: boolean;
}> {
  static extensionName = 'DimmingExtension';
  static defaultProps = {
    dimming: {type: 'object', value: null, optional: true, compare: 2},
    // Composites can supply uniforms at draw time without regenerating children.
    compositeDimming: {type: 'object', value: null, optional: true, ignore: true},
    boundDimmingTrigger: {type: 'array', value: null, optional: true, compare: 1},
    getDimmingValue: {type: 'accessor', value: -1}
  };

  initializeState(this: Layer) {
    // A constant costs no per-row buffer and allows enabling on a live layer.
    this.getAttributeManager()?.add({
      dimmingValue: {size: 1, stepMode: 'dynamic', accessor: 'getDimmingValue'}
    });
  }

  getSubLayerProps(this: CompositeLayer<{boundDimmingTrigger?: unknown[]}>, extension: this) {
    // When a composite binds the accessor, invalidate just the child attribute.
    if (this.props.boundDimmingTrigger) {
      return {updateTriggers: {getDimmingValue: this.props.boundDimmingTrigger}};
    }
    return super.getSubLayerProps.call(this, extension);
  }

  getShaders(this: Layer, extension: DimmingExtension) {
    return extension.opts?.enabled === false
      ? null
      : {
          modules: [dimming],
          defines: extension.opts?.packedFilter ? {DIMMING_PACKED_FILTER: 1} : {}
        };
  }

  draw(this: Layer<{dimming?: Dimming}>, _, extension: DimmingExtension) {
    if (extension.opts?.enabled === false) return;
    // Reused sublayers can still reference the previous composite instance.
    const root = this.root.getCurrentLayer() as Layer<{compositeDimming?: Dimming}>;
    const {factor = 1, range, outside} = root.props.compositeDimming ?? this.props.dimming ?? {};
    const validRange =
      !range || (Number.isFinite(range[0]) && Number.isFinite(range[1]) && range[0] <= range[1]);
    this.setShaderModuleProps({
      dimming: {
        mode: range ? (outside ? 2 : 1) : 0,
        bounds: validRange && range ? range : [0, 0],
        factor: validRange && Number.isFinite(factor) && factor >= 0 && factor <= 1 ? factor : 1
      }
    });
  }
}
