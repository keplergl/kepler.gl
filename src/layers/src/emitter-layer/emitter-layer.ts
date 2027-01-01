// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {CHANNEL_SCALES, LAYER_TYPES} from '@kepler.gl/constants';
import {
  DEFAULT_EMITTER_EFFECT,
  EMITTER_EFFECTS,
  EmitterEffect,
  EmitterLayer as DeckEmitterLayer,
  EmitterPartGroup,
  getEmitterEffect,
  getEmitterParts
} from '@kepler.gl/deckgl-layers';
import {default as KeplerTable} from '@kepler.gl/table';
import {
  LayerAnimatableProp,
  LayerColumn,
  Merge,
  RGBColor,
  VisConfigBoolean,
  VisConfigNumber,
  VisConfigRange,
  VisConfigSelection,
  VisualChannelDomain,
  VisualChannelField
} from '@kepler.gl/types';
import {DataContainerInterface} from '@kepler.gl/utils';

import Layer, {LayerBaseConfig, LayerBaseConfigPartial, VisualChannel} from '../base-layer';
import EmitterLayerIcon from './emitter-layer-icon';

export type EmitterLayerColumnsConfig = {
  lat: LayerColumn;
  lng: LayerColumn;
  altitude?: LayerColumn;
  width?: LayerColumn;
  facing?: LayerColumn;
};

export type EmitterLayerVisConfigSettings = {
  opacity: VisConfigNumber;
  effect: VisConfigSelection;
  showPlume: VisConfigBoolean;
  showJet: VisConfigBoolean;
  emissionHeight: VisConfigNumber;
  emissionHeightRange: VisConfigRange;
  emissionIntensity: VisConfigNumber;
  emissionIntensityRange: VisConfigRange;
  sourceWidth: VisConfigNumber;
  sourceFacing: VisConfigNumber;
  windDirection: VisConfigNumber;
  windStrength: VisConfigNumber;
  particlesPerEmitter: VisConfigNumber;
};

export type EmitterLayerVisConfig = {
  opacity: number;
  effect: EmitterEffect;
  showPlume: boolean;
  showJet: boolean;
  emissionHeight: number;
  emissionHeightRange: [number, number];
  emissionIntensity: number;
  emissionIntensityRange: [number, number];
  sourceWidth: number;
  sourceFacing: number;
  windDirection: number;
  windStrength: number;
  particlesPerEmitter: number;
};

export type EmitterLayerConfig = Merge<
  LayerBaseConfig,
  {
    columns: EmitterLayerColumnsConfig;
    visConfig: EmitterLayerVisConfig;
    heightField?: VisualChannelField;
    heightDomain: VisualChannelDomain;
    heightScale: string;
    intensityField?: VisualChannelField;
    intensityDomain: VisualChannelDomain;
    intensityScale: string;
  }
>;

export type EmitterLayerData = {index: number};

export const emitterRequiredColumns = ['lat', 'lng'];
export const emitterOptionalColumns = ['altitude', 'width', 'facing'];

/** What each effect calls its parts. */
const PART_LABELS: Record<EmitterEffect, Partial<Record<EmitterPartGroup, string>>> = {
  volcano: {plume: 'ash', jet: 'lava'},
  wildfire: {plume: 'smoke', jet: 'flames'},
  stack: {plume: 'smoke'},
  geyser: {plume: 'steam', jet: 'water'},
  fountain: {jet: 'water'},
  waterfall: {plume: 'mist', jet: 'water'},
  rain: {plume: 'cloud', jet: 'rain'},
  thunderstorm: {plume: 'cloud', jet: 'rain'},
  lightning: {jet: 'lightning'},
  aurora: {plume: 'lights'},
  tornado: {plume: 'funnel', jet: 'debris'},
  dustStorm: {plume: 'dust'}
};

const SUGGESTED_WIDTHS = Object.values(EMITTER_EFFECTS).map(({width}) => width);

export const emitterVisConfigs = {
  opacity: 'opacity' as const,
  effect: {
    type: 'select',
    defaultValue: DEFAULT_EMITTER_EFFECT,
    label: 'layerVisConfigs.emitter.effect',
    options: Object.keys(EMITTER_EFFECTS),
    property: 'effect'
  } as VisConfigSelection,
  // Labels depend on the effect, see `effectParts`.
  showPlume: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.emitter.ash',
    property: 'showPlume'
  },
  showJet: {
    type: 'boolean',
    defaultValue: true,
    label: 'layerVisConfigs.emitter.lava',
    property: 'showJet'
  },
  emissionHeight: {
    type: 'number',
    defaultValue: 5000,
    label: 'layerVisConfigs.emitter.emissionHeight',
    isRanged: false,
    range: [0, 100000],
    step: 1,
    property: 'emissionHeight',
    allowCustomValue: true
  },
  emissionHeightRange: {
    type: 'number',
    defaultValue: [1000, 10000],
    label: 'layerVisConfigs.emitter.emissionHeightRange',
    isRanged: true,
    range: [0, 100000],
    step: 1,
    property: 'emissionHeightRange',
    allowCustomValue: true
  },
  emissionIntensity: {
    type: 'number',
    defaultValue: 1,
    label: 'layerVisConfigs.emitter.intensity',
    isRanged: false,
    range: [0, 1],
    step: 0.01,
    property: 'emissionIntensity',
    allowCustomValue: false
  },
  emissionIntensityRange: {
    type: 'number',
    defaultValue: [0.1, 1],
    label: 'layerVisConfigs.emitter.intensityRange',
    isRanged: true,
    range: [0, 1],
    step: 0.01,
    property: 'emissionIntensityRange',
    allowCustomValue: false
  },
  sourceWidth: {
    type: 'number',
    defaultValue: EMITTER_EFFECTS.waterfall.width as number,
    label: 'layerVisConfigs.emitter.width',
    isRanged: false,
    range: [0, 100000],
    step: 1,
    property: 'sourceWidth',
    allowCustomValue: true
  },
  sourceFacing: {
    type: 'number',
    defaultValue: 180,
    label: 'layerVisConfigs.emitter.facing',
    description: 'layerVisConfigs.emitter.facingDescription',
    isRanged: false,
    range: [0, 360],
    step: 1,
    property: 'sourceFacing',
    allowCustomValue: false
  },
  windDirection: {
    type: 'number',
    defaultValue: 240,
    label: 'layerVisConfigs.emitter.windDirection',
    description: 'layerVisConfigs.emitter.windDirectionDescription',
    isRanged: false,
    range: [0, 360],
    step: 1,
    property: 'windDirection',
    allowCustomValue: false
  },
  windStrength: {
    type: 'number',
    defaultValue: 0.5,
    label: 'layerVisConfigs.emitter.windStrength',
    description: 'layerVisConfigs.emitter.windStrengthDescription',
    isRanged: false,
    range: [0, 3],
    step: 0.01,
    property: 'windStrength',
    allowCustomValue: true
  },
  particlesPerEmitter: {
    type: 'number',
    defaultValue: 700,
    label: 'layerVisConfigs.emitter.particlesPerEmitter',
    isRanged: false,
    range: [50, 3000],
    step: 10,
    property: 'particlesPerEmitter',
    allowCustomValue: false
  }
};

/** East and north drift for a wind blowing from `direction`, in degrees clockwise from north. */
export function getWindDrift(direction: number, strength: number): [number, number] {
  if (!Number.isFinite(direction) || !Number.isFinite(strength)) {
    return [0, 0];
  }
  const radians = (direction * Math.PI) / 180;
  return [-Math.sin(radians) * strength, -Math.cos(radians) * strength];
}

export const emitterPosAccessor =
  ({lat, lng, altitude}: EmitterLayerColumnsConfig) =>
  (dc: DataContainerInterface) =>
  (d: {index: number}): [number, number, number] => {
    const height =
      altitude && altitude.fieldIdx > -1 ? Number(dc.valueAt(d.index, altitude.fieldIdx)) : 0;
    return [
      dc.valueAt(d.index, lng.fieldIdx),
      dc.valueAt(d.index, lat.fieldIdx),
      // A vent with an unknown altitude is still drawn, on the ground.
      Number.isFinite(height) ? height : 0
    ];
  };

/**
 * Reads a column as it is, without scaling it to a range: meters and degrees have to stay what
 * they are. Undefined without a column, and null for rows without a usable value.
 */
function rawNumberAccessor(
  column: {fieldIdx: number} | null | undefined,
  dc: DataContainerInterface
) {
  if (!column || column.fieldIdx < 0) return undefined;
  return (d: {index: number}): number | null => {
    const value = dc.valueAt(d.index, column.fieldIdx);
    // Arrow integer columns can return bigint. An empty string is not zero.
    const number = typeof value === 'number' || typeof value === 'bigint' ? Number(value) : NaN;
    return Number.isFinite(number) ? number : null;
  };
}

export default class EmitterLayer extends Layer {
  declare config: EmitterLayerConfig;
  declare visConfigSettings: EmitterLayerVisConfigSettings;

  constructor(props: {id?: string} & LayerBaseConfigPartial) {
    super(props);
    this.registerVisConfig(emitterVisConfigs);
    this.getPositionAccessor = (dataContainer: DataContainerInterface) =>
      emitterPosAccessor(this.config.columns)(dataContainer);
  }

  get type(): 'emitter' {
    return LAYER_TYPES.emitter as 'emitter';
  }

  get name(): string {
    return 'Emitter';
  }

  get layerIcon() {
    return EmitterLayerIcon;
  }

  get requiredLayerColumns() {
    return emitterRequiredColumns;
  }

  get optionalColumns() {
    return emitterOptionalColumns;
  }

  get columnPairs() {
    return this.defaultPointColumnPairs;
  }

  get noneLayerDataAffectingProps() {
    return [
      ...super.noneLayerDataAffectingProps,
      'effect',
      'showPlume',
      'showJet',
      'emissionHeight',
      'emissionIntensity',
      'sourceWidth',
      'sourceFacing',
      'windDirection',
      'windStrength',
      'particlesPerEmitter'
    ];
  }

  /** Parts of the current effect, and the setting that switches each one if there is a choice. */
  get effectParts(): {label: string; property?: 'showPlume' | 'showJet'}[] {
    const effect = EMITTER_EFFECTS[this.config.visConfig.effect]
      ? this.config.visConfig.effect
      : DEFAULT_EMITTER_EFFECT;
    const {plume, jet} = PART_LABELS[effect];
    const label = (name: string) => `layerVisConfigs.emitter.${name}`;
    if (plume && jet) {
      return [
        {label: label(plume), property: 'showPlume'},
        {label: label(jet), property: 'showJet'}
      ];
    }
    return [{label: label((plume || jet) as string)}];
  }

  /** Whether the layer color is visible with the current settings. */
  get usesColor(): boolean {
    const {visConfig} = this.config;
    return getEmitterParts(visConfig.effect, visConfig).some(part => part.tint);
  }

  /** Whether the wind moves anything with the current settings. */
  get usesWind(): boolean {
    const {visConfig} = this.config;
    return getEmitterParts(visConfig.effect, visConfig).some(part => part.drifts);
  }

  /** Whether the current effect has a width or a diameter. */
  get usesWidth(): boolean {
    return getEmitterParts(this.config.visConfig.effect).some(part => part.spansWidth);
  }

  /** Whether the current effect looks towards a direction. Round effects do not. */
  get usesFacing(): boolean {
    return getEmitterParts(this.config.visConfig.effect).some(
      part => part.spansWidth && !part.props.isRound
    );
  }

  /**
   * Config changes for switching to another effect. The color and width follow the effect, so that
   * water is not ash gray and a cloud is wider than a waterfall, unless the user has chosen them.
   */
  getEffectConfig(effect: EmitterEffect): Partial<EmitterLayerConfig> {
    const {color, visConfig} = this.config;
    const suggested = getEmitterEffect(visConfig.effect).color;
    const isSuggested = suggested.every((channel, i) => channel === color[i]);
    const {width} = getEmitterEffect(effect);
    return {
      visConfig: {
        ...visConfig,
        effect,
        ...(width && SUGGESTED_WIDTHS.includes(visConfig.sourceWidth) ? {sourceWidth: width} : null)
      },
      ...(isSuggested ? {color: [...getEmitterEffect(effect).color]} : null)
    };
  }

  get animatableProps(): readonly LayerAnimatableProp[] {
    const {heightField, intensityField, columns} = this.config;
    const numeric = (name: keyof EmitterLayerVisConfigSettings, label: string) => {
      const {range, step} = this.visConfigSettings[name] as VisConfigNumber;
      return {name, label, range, step} as LayerAnimatableProp;
    };
    return [
      ...super.animatableProps,
      ...(this.usesColor
        ? [{name: 'color', label: 'Color', type: 'color'} as LayerAnimatableProp]
        : []),
      ...(this.usesWind
        ? [numeric('windDirection', 'Wind direction'), numeric('windStrength', 'Wind strength')]
        : []),
      ...(this.usesWidth && !this.hasColumnValue(columns.width)
        ? [numeric('sourceWidth', 'Width')]
        : []),
      ...(this.usesFacing && !this.hasColumnValue(columns.facing)
        ? [numeric('sourceFacing', 'Facing')]
        : []),
      ...(heightField ? [] : [numeric('emissionHeight', 'Height')]),
      ...(intensityField ? [] : [numeric('emissionIntensity', 'Intensity')])
    ];
  }

  get visualChannels(): {[key: string]: VisualChannel} {
    return {
      height: {
        property: 'height',
        field: 'heightField',
        scale: 'heightScale',
        domain: 'heightDomain',
        range: 'emissionHeightRange',
        key: 'height',
        channelScaleType: CHANNEL_SCALES.size,
        accessor: 'getHeight',
        nullValue: 0,
        defaultValue: config => config.visConfig.emissionHeight
      },
      intensity: {
        property: 'intensity',
        field: 'intensityField',
        scale: 'intensityScale',
        domain: 'intensityDomain',
        range: 'emissionIntensityRange',
        key: 'intensity',
        channelScaleType: CHANNEL_SCALES.size,
        accessor: 'getIntensity',
        nullValue: 0,
        defaultValue: config => config.visConfig.emissionIntensity
      }
    };
  }

  getDefaultLayerConfig(props: LayerBaseConfigPartial) {
    return {
      ...super.getDefaultLayerConfig(props),
      color: props.color ?? ([...EMITTER_EFFECTS[DEFAULT_EMITTER_EFFECT].color] as RGBColor),
      heightField: null,
      heightDomain: [0, 1] as VisualChannelDomain,
      heightScale: 'linear',
      intensityField: null,
      intensityDomain: [0, 1] as VisualChannelDomain,
      intensityScale: 'linear'
    };
  }

  calculateDataAttribute({filteredIndex}: KeplerTable, getPosition): EmitterLayerData[] {
    const data: EmitterLayerData[] = [];
    for (let i = 0; i < filteredIndex.length; i++) {
      const row = {index: filteredIndex[i]};
      if (getPosition(row).every(Number.isFinite)) {
        data.push(row);
      }
    }
    return data;
  }

  formatLayerData(datasets, oldLayerData?) {
    if (this.config.dataId === null) {
      return {};
    }
    const {gpuFilter, dataContainer} = datasets[this.config.dataId];
    const {data} = this.updateData(datasets, oldLayerData);
    return {
      data,
      getPosition: this.getPositionAccessor(dataContainer),
      getFilterValue: gpuFilter.filterValueAccessor(dataContainer)(),
      getRowIntensity: rawNumberAccessor(this.config.intensityField, dataContainer),
      getRowWidth: rawNumberAccessor(this.config.columns.width, dataContainer),
      getRowFacing: rawNumberAccessor(this.config.columns.facing, dataContainer),
      ...this.getAttributeAccessors({dataContainer})
    };
  }

  updateLayerMeta(dataset: KeplerTable, getPosition) {
    const bounds = this.getPointsBounds(dataset.dataContainer, getPosition);
    this.updateMeta({bounds});
  }

  renderLayer(opts) {
    const {gpuFilter} = opts;
    const {getRowIntensity, getRowWidth, getRowFacing, ...data} = opts.data;
    const {visConfig, color, heightField, intensityField, columns} = this.config;
    const {sourceWidth, sourceFacing} = visConfig;
    // The lowest value of a column normally still emits a little, but a dry place has no rain.
    const {isOffAtZero = false} = getEmitterEffect(visConfig.effect);
    const getFieldIntensity =
      isOffAtZero && getRowIntensity
        ? d => (getRowIntensity(d) > 0 ? data.getIntensity(d) : 0)
        : data.getIntensity;
    const channelTriggers = this.getVisualChannelUpdateTriggers(opts);

    return [
      new DeckEmitterLayer({
        ...this.getDefaultDeckLayerProps(opts),
        ...data,
        // Read constants here: these settings do not recalculate the layer data.
        getHeight: heightField ? data.getHeight : visConfig.emissionHeight,
        getIntensity: intensityField ? getFieldIntensity : visConfig.emissionIntensity,
        getDrift: getWindDrift(visConfig.windDirection, visConfig.windStrength),
        effect: visConfig.effect,
        // Rows without a value of their own use the setting.
        getWidth: getRowWidth ? d => getRowWidth(d) ?? sourceWidth : sourceWidth,
        getFacing: getRowFacing ? d => getRowFacing(d) ?? sourceFacing : sourceFacing,
        color,
        showPlume: visConfig.showPlume,
        showJet: visConfig.showJet,
        particlesPerEmitter: visConfig.particlesPerEmitter,
        updateTriggers: {
          getPosition: columns,
          getWidth: [columns.width?.fieldIdx, sourceWidth],
          getFacing: [columns.facing?.fieldIdx, sourceFacing],
          getFilterValue: gpuFilter.filterValueUpdateTriggers,
          ...channelTriggers,
          getIntensity: {...channelTriggers.getIntensity, isOffAtZero}
        }
      })
    ];
  }
}
