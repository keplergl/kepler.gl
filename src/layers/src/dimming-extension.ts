// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Layer, LayerExtension} from '@deck.gl/core';

const modes = {off: 0, all: 1, exceptGroup: 2} as const;
export type DimmingMode = keyof typeof modes;

type DimmingProps = {
  dimmingMode: DimmingMode;
  selectedDimmingGroup: number;
  dimmingFactor: number;
};

const dimming = {
  name: 'dimming',
  vs: `
    #ifdef DIMMING_PACKED_FILTER
      #define DIMMING_GROUP (filtered - 2.0)
    #else
      in float dimmingGroup;
      #define DIMMING_GROUP dimmingGroup
    #endif
    layout(std140) uniform dimmingUniforms {
      float mode;
      float selectedGroup;
      float factor;
    } dimming;
    bool dimming_applies(float group) {
      return dimming.mode == 1.0 ||
        (dimming.mode == 2.0 && group != dimming.selectedGroup);
    }
  `,
  uniformTypes: {mode: 'f32', selectedGroup: 'f32', factor: 'f32'} as const,
  inject: {
    // Zero also hides label backgrounds and their collision geometry.
    'vs:#main-start': `
      if (dimming.factor == 0.0 && dimming_applies(DIMMING_GROUP)) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
    `,
    'vs:DECKGL_FILTER_COLOR': 'if (dimming_applies(DIMMING_GROUP)) color.a *= dimming.factor;'
  }
};

/** Draw-time alpha multiplier for layers with a vertex color hook. */
export default class DimmingExtension extends LayerExtension<{
  enabled?: boolean;
  packedFilter?: boolean;
}> {
  static extensionName = 'DimmingExtension';
  static defaultProps = {
    dimmingMode: 'off',
    dimmingFactor: {type: 'number', value: 1, min: 0, max: 1},
    selectedDimmingGroup: -1,
    getDimmingGroup: {type: 'accessor', value: -1}
  };

  initializeState(this: Layer) {
    // Deck initializes extension attributes on mount. A constant costs no
    // per-row buffer and allows the interaction to be enabled on a live layer.
    this.getAttributeManager()?.add({
      dimmingGroup: {size: 1, stepMode: 'dynamic', accessor: 'getDimmingGroup'}
    });
  }

  getShaders(this: Layer, extension: DimmingExtension) {
    return extension.opts?.enabled === false
      ? null
      : {
          modules: [dimming],
          defines: extension.opts?.packedFilter ? {DIMMING_PACKED_FILTER: 1} : {}
        };
  }

  updateState(this: Layer<DimmingProps>, _, extension: DimmingExtension) {
    if (extension.opts?.enabled === false) return;
    const {dimmingMode, selectedDimmingGroup, dimmingFactor} = this.props;
    this.setShaderModuleProps({
      dimming: {
        mode: modes[dimmingMode],
        selectedGroup: selectedDimmingGroup,
        factor: dimmingFactor
      }
    });
  }
}
