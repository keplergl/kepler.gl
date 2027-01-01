// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  Accessor,
  color,
  Color,
  DefaultProps,
  Layer,
  LayerDataSource,
  LayerProps,
  picking,
  Position,
  project32,
  UpdateParameters
} from '@deck.gl/core';
import {Model} from '@luma.gl/engine';

import {
  emitterUniforms,
  fs,
  LOOP_SECONDS,
  MAX_PARTS,
  MOTIONS,
  STRIKE_SECONDS,
  vs
} from './emitter-particle-shaders';
import {getEmissionClock, getParticlesPerEmitter} from './emitter-utils';

/** Per-row accessors, shared with the composite EmitterLayer. */
export type EmitterAccessorProps<DataT = any> = {
  data: LayerDataSource<DataT>;
  /** Vent position. Altitude is in meters. */
  getPosition?: Accessor<DataT, Position>;
  /** Height reached by the particles above the vent, in meters. Sizes and spread scale with it. */
  getHeight?: Accessor<DataT, number>;
  /** Fraction of particles emitted, from 0 (none) to 1 (all). */
  getIntensity?: Accessor<DataT, number>;
  /** East and north displacement by wind over one particle lifetime, as a fraction of the height. */
  getDrift?: Accessor<DataT, [number, number]>;
  /** Width or diameter of the source in meters, for effects such as a waterfall or a cloud. */
  getWidth?: Accessor<DataT, number>;
  /** Direction the front of the source looks to, in degrees clockwise from north. */
  getFacing?: Accessor<DataT, number>;
  /** Start and end of the emission, in the seconds used by `time`. Always emits by default. */
  getActiveTime?: Accessor<DataT, [number, number]>;
  /** Fixed time in seconds. When null, the layer animates with the deck.gl timeline. */
  time?: number | null;
};

/** One kind of particle. An emitter can consist of up to {@link MAX_PARTS} of them. */
export type EmitterParticleSettings = {
  /**
   * `plume` rises and spreads; `ballistic` flies along parabolas; `fall` drops from the height;
   * `cloud` hovers there. `bolt` is lightning from the height to the ground, `curtain` polar lights
   * above the height, `vortex` a tornado and `wall` the front of a dust storm.
   */
  motion?: keyof typeof MOTIONS;
  particles?: number;
  /** Particle lifetime in seconds. */
  lifetime?: number;
  startColor?: Color;
  endColor?: Color;
  /** Color of particles that have just left the vent. */
  hotColor?: Color;
  /** Multiplies `getHeight`. */
  heightScale?: number;
  /** Particle radius at birth and at the end of its life, as a fraction of the height. */
  sizeRange?: [number, number];
  sizeMinPixels?: number;
  sizeMaxPixels?: number;
  /** The following are fractions of the height. */
  ventRadius?: number;
  spread?: number;
  umbrella?: number;
  /** Seconds of motion shown as a streak. Ignored by `plume` motion. */
  streak?: number;
  /** Lowest peak of a `ballistic` particle, as a fraction of the highest one. */
  minPeak?: number;
  /** Ends `ballistic` paths at the altitude of the vent instead of altitude 0. */
  landsAtVent?: boolean;
  /** Fills a circle with a diameter of `getWidth` instead of a line across `getFacing`. */
  isRound?: boolean;
  /** Whether `getDrift` moves the particles. */
  drifts?: boolean;
  /** Whether the part extends over `getWidth`, across the direction of `getFacing`. */
  spansWidth?: boolean;
  /** Adds light instead of covering what is behind. */
  glow?: boolean;
  /** How strongly a `cloud` lights up around a lightning `bolt` of the same emitter. */
  flash?: number;
  /** How strongly the emission varies over time, from 0 (steady) to 1 (separate bursts). */
  burst?: number;
};

type _EmitterParticleLayerProps<DataT> = EmitterAccessorProps<DataT> & {
  /** Drawn in this order for every emitter, so later ones cover earlier ones. */
  parts?: EmitterParticleSettings[];
  /** Number that selects the random pattern of an emitter. Has to stay the same when rows move. */
  getSeed?: Accessor<DataT, number>;
};

export type EmitterParticleLayerProps<DataT = any> = _EmitterParticleLayerProps<DataT> & LayerProps;

const ALWAYS: [number, number] = [-1e30, 1e30];
const UNUSED_PART = 0x7fffffff;

/**
 * Blending for premultiplied colors. Pass it as `parameters`: deck.gl applies the layer prop at draw
 * time and replaces it while picking; parameters set on the model itself are discarded.
 */
export const PARTICLE_PARAMETERS = {
  blend: true,
  depthWriteEnabled: false,
  depthCompare: 'less-equal',
  cullMode: 'none',
  blendColorOperation: 'add',
  blendAlphaOperation: 'add',
  blendColorSrcFactor: 'one',
  blendColorDstFactor: 'one-minus-src-alpha',
  blendAlphaSrcFactor: 'one',
  blendAlphaDstFactor: 'one-minus-src-alpha'
} as const;

// Fire still has to cover a little: light added to a pale basemap would be invisible.
const GLOW_COVER = 0.6;

const DEFAULT_SETTINGS: Required<EmitterParticleSettings> = {
  motion: 'plume',
  particles: 500,
  heightScale: 1,
  lifetime: 10,
  startColor: [70, 64, 62, 200],
  endColor: [150, 146, 144, 120],
  hotColor: [255, 120, 30, 255],
  sizeRange: [0.05, 0.3],
  sizeMinPixels: 0,
  sizeMaxPixels: 400,
  ventRadius: 0.03,
  spread: 0.15,
  umbrella: 0,
  streak: 0,
  burst: 0,
  minPeak: 0.15,
  landsAtVent: false,
  isRound: false,
  drifts: false,
  spansWidth: false,
  glow: false,
  flash: 0
};

const defaultProps: DefaultProps<EmitterParticleLayerProps> = {
  getPosition: {type: 'accessor', value: (x: any) => x.position},
  getHeight: {type: 'accessor', value: 1000},
  getIntensity: {type: 'accessor', value: 1},
  getDrift: {type: 'accessor', value: [0, 0]},
  getWidth: {type: 'accessor', value: 0},
  getFacing: {type: 'accessor', value: 0},
  getActiveTime: {type: 'accessor', value: ALWAYS},
  getSeed: {type: 'accessor', value: (_: any, {index}: {index: number}) => index},
  time: null,
  parts: {type: 'array', value: [{}], compare: false},
  parameters: {type: 'object', value: PARTICLE_PARAMETERS, optional: true, compare: 2}
} as any;

function toUnitColor(value: Color): number[] {
  return [value[0], value[1], value[2], value[3] ?? 255].map(channel => channel / 255);
}

function getPartUniforms(settings: EmitterParticleSettings, time: number, firstParticle: number) {
  const part = {...DEFAULT_SETTINGS, ...settings};
  return {
    startColor: toUnitColor(part.startColor),
    endColor: toUnitColor(part.endColor),
    hotColor: toUnitColor(part.hotColor),
    size: part.sizeRange,
    heightScale: part.heightScale,
    ...getEmissionClock(time, part.lifetime, part.particles),
    lifetime: part.lifetime,
    ventRadius: part.ventRadius,
    spread: part.spread,
    umbrella: part.umbrella,
    streak: part.motion === 'plume' ? 0 : part.streak,
    burst: part.burst,
    sizeMinPixels: part.sizeMinPixels,
    sizeMaxPixels: part.sizeMaxPixels,
    minPeak: part.minPeak,
    landsAtVent: part.landsAtVent ? 1 : 0,
    isRound: part.isRound ? 1 : 0,
    drifts: part.drifts ? 1 : 0,
    spansWidth: part.spansWidth ? 1 : 0,
    cover: part.glow ? GLOW_COVER : 1,
    flash: part.flash,
    motion: MOTIONS[part.motion] ?? MOTIONS.plume,
    firstParticle
  };
}

/** Draws the particles of every emitter, one emitter after the other. WebGL2 only. */
export default class EmitterParticleLayer<DataT = any> extends Layer<
  Required<_EmitterParticleLayerProps<DataT>>
> {
  static layerName = 'EmitterParticleLayer';
  static defaultProps = defaultProps;

  declare state: {model?: Model};

  getShaders() {
    return super.getShaders({vs, fs, modules: [project32, color, picking, emitterUniforms]});
  }

  initializeState() {
    this.getAttributeManager()?.addInstanced({
      instancePositions: {
        size: 3,
        type: 'float64',
        fp64: this.use64bitPositions(),
        accessor: 'getPosition'
      },
      instanceHeights: {size: 1, accessor: 'getHeight', defaultValue: 1000},
      instanceDrifts: {size: 2, accessor: 'getDrift'},
      instanceWidths: {size: 1, accessor: 'getWidth'},
      instanceFacings: {size: 1, accessor: 'getFacing'},
      instanceIntensities: {size: 1, accessor: 'getIntensity', defaultValue: 1},
      instanceActiveTimes: {size: 2, accessor: 'getActiveTime', defaultValue: ALWAYS},
      instanceSeeds: {size: 1, accessor: 'getSeed'}
    });
  }

  updateState(params: UpdateParameters<this>) {
    super.updateState(params);
    if (params.changeFlags.extensionsChanged) {
      this.state.model?.destroy();
      this.setState({model: this._getModel()});
      this.getAttributeManager()?.invalidateAll();
    }
  }

  draw() {
    const {model} = this.state;
    const {props} = this;
    const emitters = this.getNumInstances();
    const parts = props.parts
      .slice(0, MAX_PARTS)
      .map(part => ({
        ...part,
        particles: getParticlesPerEmitter(part.particles ?? DEFAULT_SETTINGS.particles, emitters)
      }))
      .filter(part => part.particles > 0 && (part.lifetime ?? DEFAULT_SETTINGS.lifetime) > 0);
    if (!model || !parts.length) return;

    const isAnimated = !Number.isFinite(props.time);
    const time = isAnimated
      ? this.context.timeline.getTime() / 1000
      : (props.time as unknown as number);

    let particles = 0;
    const uniforms = parts.map(part => {
      const partUniforms = getPartUniforms(part, time, particles);
      particles += part.particles;
      return partUniforms;
    });
    while (uniforms.length < MAX_PARTS) {
      // The shader expects a full array. No particle reaches this index.
      uniforms.push({...uniforms[0], firstParticle: UNUSED_PART});
    }
    // Split like the births, because `time` itself is too coarse in the shader for epoch seconds.
    const strikes = getEmissionClock(time, STRIKE_SECONDS, 1);
    model.shaderInputs.setProps({
      emitter: {
        parts: uniforms,
        time,
        loopPhase: getEmissionClock(time, LOOP_SECONDS, 1).birthPhase,
        strikePhase: strikes.birthPhase,
        strikeIndex: strikes.birthIndex
      }
    });
    model.setVertexCount(particles * 6);
    model.draw(this.context.renderPass);

    if (isAnimated) {
      // Use deck.gl's redraw loop; requesting a kepler map update would interrupt pan/zoom.
      this.setNeedsRedraw();
    }
  }

  _getModel() {
    return new Model(this.context.device, {
      ...this.getShaders(),
      id: this.props.id,
      bufferLayout: this.getAttributeManager()?.getBufferLayouts(),
      topology: 'triangle-list',
      vertexCount: 6,
      isInstanced: true
    });
  }
}
