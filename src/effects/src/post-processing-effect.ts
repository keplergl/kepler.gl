// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {PostProcessEffect as DeckPostProcessEffect} from '@deck.gl/core';
import type {EffectDefinition} from '@luma.gl/engine';
import {
  brightnessContrastEffect,
  inkEffect,
  triangleBlurEffect,
  hueSaturationEffect,
  vibranceEffect,
  colorHalftoneEffect,
  dotScreenEffect,
  edgeWorkEffect,
  noiseEffect,
  sepiaEffect,
  tiltShiftEffect,
  vignetteEffect,
  zoomBlurEffect,
  magnifyEffect,
  hexagonalPixelateEffect
} from '@luma.gl/engine/effects';

import {POSTPROCESSING_EFFECTS, DEFAULT_POST_PROCESSING_EFFECT_TYPE} from '@kepler.gl/constants';
import {EffectPropsPartial, EffectParameterDescription} from '@kepler.gl/types';

import Effect from './effect';

const POSTPROCESSING_EFFECTS_DESCS = [
  {
    ...POSTPROCESSING_EFFECTS.ink,
    class: inkEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.brightnessContrast,
    class: brightnessContrastEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.hueSaturation,
    class: hueSaturationEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.vibrance,
    class: vibranceEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.sepia,
    class: sepiaEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.dotScreen,
    class: dotScreenEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.colorHalftone,
    class: colorHalftoneEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.noise,
    class: noiseEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.triangleBlur,
    class: triangleBlurEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.zoomBlur,
    class: zoomBlurEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.tiltShift,
    class: tiltShiftEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.edgeWork,
    class: edgeWorkEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.vignette,
    class: vignetteEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.magnify,
    class: magnifyEffect
  },
  {
    ...POSTPROCESSING_EFFECTS.hexagonalPixelate,
    class: hexagonalPixelateEffect
  }
];

/**
 * Returns default parameter value based on effect description.
 * @param name Name of the parameter.
 * @param effectDescription Effect's description.
 * @param uniformsDesc Effect's uniforms.
 * @returns
 */
export const getDefaultValueForParameter = (
  name: string,
  effectDescription: EffectParameterDescription[],
  uniformsDesc: any
) => {
  const description = effectDescription.find(param => param.name === name);
  const uniform = uniformsDesc[name];
  return description?.defaultValue ?? uniform?.value ?? uniform ?? description?.min;
};

class PostProcessingEffect extends Effect {
  // deckEffect: PostProcessEffect | LightingEffect | null;

  constructor(props: EffectPropsPartial) {
    super(props);
  }

  _initializeEffect() {
    const effectDesc = POSTPROCESSING_EFFECTS_DESCS.find(desc => desc.type === this.type);
    if (effectDesc) {
      this.deckEffect = new DeckPostProcessEffect(effectDesc.class);
      // deck.gl uses IDs to reconcile effects and identify the final render pass.
      // Keep repeated effect types distinct and preserve identity across clones.
      this.deckEffect.id = `${this.type}-${this.id}`;

      const definition: EffectDefinition = effectDesc.class;
      const defaultParameters = {};
      for (const pass of definition.passes) {
        const module = pass.kind === 'fullscreen' ? pass.shaderPass : pass.module;
        for (const key of Object.keys(module.propTypes || {})) {
          defaultParameters[key] = getDefaultValueForParameter(
            key,
            this._uiConfig,
            module.propTypes
          );
        }
      }
      this.parameters = {...defaultParameters, ...this.parameters};
      this.updateEffectUniforms(definition);
    }
  }

  private updateEffectUniforms(definition: EffectDefinition) {
    const uniforms = {};
    for (const pass of definition.passes) {
      const module = pass.kind === 'fullscreen' ? pass.shaderPass : pass.module;
      uniforms[module.name] = Object.fromEntries(
        Object.entries(this.parameters).filter(([key]) => key in (module.uniformTypes || {}))
      );
    }
    this.deckEffect?.setProps({uniforms});
  }

  getDefaultProps(props: EffectPropsPartial = {}) {
    return super.getDefaultProps({type: DEFAULT_POST_PROCESSING_EFFECT_TYPE, ...props});
  }

  setProps(props: EffectPropsPartial) {
    super.setProps(props);

    // any uniform updated?
    if (props.parameters) {
      const effectDesc = POSTPROCESSING_EFFECTS_DESCS.find(desc => desc.type === this.type);
      if (effectDesc) this.updateEffectUniforms(effectDesc.class);
    }
  }
}

export default PostProcessingEffect;
