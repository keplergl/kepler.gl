// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  Color,
  CompositeLayer,
  DefaultProps,
  GetPickingInfoParams,
  LayerProps,
  PickingInfo,
  Position,
  UpdateParameters
} from '@deck.gl/core';

import {
  DEFAULT_EMITTER_EFFECT,
  EmitterEffect,
  EmitterPart,
  getEmitterParts
} from './emitter-effects';
import EmitterParticleLayer, {
  EmitterAccessorProps,
  EmitterParticleSettings,
  PARTICLE_PARAMETERS
} from './emitter-particle-layer';
import {getDrawOrder} from './emitter-utils';

type _EmitterLayerProps<DataT> = EmitterAccessorProps<DataT> & {
  effect?: EmitterEffect;
  /** Particles per source. Each part of the effect draws its own share of it. */
  particlesPerEmitter?: number;
  /** Ash, smoke, steam, mist or cloud. Ignored by effects that consist of one part. */
  showPlume?: boolean;
  /** Lava, flames, water or rain. Ignored by effects that consist of one part. */
  showJet?: boolean;
  /** Color of everything except lava, flames and rain, which have fixed colors. */
  color?: Color;
};

export type EmitterLayerProps<DataT = any> = _EmitterLayerProps<DataT> & LayerProps;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const {
  parts: _parts,
  getSeed: _getSeed,
  ...sharedDefaultProps
} = EmitterParticleLayer.defaultProps as any;

const defaultProps: DefaultProps<EmitterLayerProps> = {
  ...sharedDefaultProps,
  effect: DEFAULT_EMITTER_EFFECT,
  particlesPerEmitter: {type: 'number', value: 700, min: 0},
  showPlume: true,
  showJet: true,
  color: {type: 'color', value: [205, 198, 194]},
  parameters: {type: 'object', value: {}, optional: true, compare: 2}
};

type EmitterLayerState = {
  /** Identifies the coordinate system of `positions`, which differs between a map and a globe. */
  space?: string;
  positions?: Float64Array | null;
  /** Data index of every emitter in the order of drawing. Null draws them in data order. */
  order?: Uint32Array | null;
  sortedData?: unknown[] | null;
};

function shade([r, g, b]: Color, [brightness, alpha]: [number, number]): Color {
  return [r * brightness, g * brightness, b * brightness, alpha];
}

function getParticleSettings(
  {share, glow, drifts, spansWidth, tint, props}: EmitterPart,
  color: Color,
  particlesPerEmitter: number
): EmitterParticleSettings {
  return {
    ...(tint
      ? {
          startColor: shade(color, tint.start),
          endColor: shade(color, tint.end),
          hotColor: shade(color, tint.start)
        }
      : null),
    ...props,
    glow,
    drifts,
    spansWidth,
    particles: particlesPerEmitter * share
  };
}

/**
 * Draws every row as the source of an effect, such as an erupting vent or a fountain. Sources are
 * drawn from the farthest to the nearest, because transparent particles cannot hide each other
 * through the depth buffer.
 */
export default class EmitterLayer<DataT = any> extends CompositeLayer<
  Required<_EmitterLayerProps<DataT>>
> {
  static layerName = 'EmitterLayer';
  static defaultProps = defaultProps;

  declare state: EmitterLayerState;

  shouldUpdateState({changeFlags}: UpdateParameters<this>) {
    return Boolean(changeFlags.propsOrDataChanged || changeFlags.viewportChanged);
  }

  updateState({changeFlags}: UpdateParameters<this>) {
    const {data} = this.props;
    if (!Array.isArray(data)) {
      // Binary and iterable data cannot be reordered here.
      this.setState({positions: null, order: null, sortedData: null});
      return;
    }
    const {viewport} = this.context;
    // The same place has different coordinates in each projection, whatever the camera does.
    const space = viewport.projectPosition([10, 10, 0]).join();
    const triggers = changeFlags.updateTriggersChanged as any;
    const positionsChanged =
      !this.state.positions ||
      changeFlags.dataChanged ||
      triggers?.all ||
      triggers?.getPosition ||
      space !== this.state.space;
    const positions = positionsChanged ? this._getGroundPositions() : this.state.positions;
    const order = getDrawOrder(
      positions as Float64Array,
      viewport.viewProjectionMatrix,
      this.state.order
    );
    if (changeFlags.dataChanged || order !== this.state.order || !this.state.sortedData) {
      this.setState({order, sortedData: Array.from(order, index => data[index])});
    }
    if (positionsChanged) {
      this.setState({space, positions});
    }
  }

  getPickingInfo({info}: GetPickingInfoParams): PickingInfo {
    const {order} = this.state;
    if (order && info.index >= 0) {
      info.index = order[info.index];
    }
    return info;
  }

  /**
   * Altitude is left out: where two upright plumes overlap on screen, the one that stands nearer
   * is in front, even if its vent is lower.
   */
  _getGroundPositions(): Float64Array {
    const {getPosition} = this.props;
    const data = this.props.data as unknown as DataT[];
    const positions = new Float64Array(data.length * 3);
    data.forEach((row, index) => {
      const [lng, lat] =
        typeof getPosition === 'function'
          ? getPosition(row, {index, data, target: []})
          : (getPosition as Position);
      positions.set(this.projectPosition([lng, lat, 0]), index * 3);
    });
    return positions;
  }

  renderLayers() {
    const {data, time, effect, particlesPerEmitter, showPlume, showJet, color} = this.props;
    const {getPosition, getHeight, getIntensity, getDrift, getActiveTime} = this.props;
    const {getWidth, getFacing, parameters, updateTriggers} = this.props;
    const {order, sortedData} = this.state;
    const parts = getEmitterParts(effect, {showPlume, showJet});
    if (!parts.length) return null;

    return new EmitterParticleLayer<DataT>(
      this.getSubLayerProps({id: 'particles', updateTriggers}),
      {
        data: sortedData || data,
        time,
        getPosition,
        getHeight,
        getIntensity,
        getDrift,
        getWidth,
        getFacing,
        getActiveTime,
        getSeed: (_, {index}) => (order ? order[index] : index),
        parts: parts.map(part => getParticleSettings(part, color, particlesPerEmitter)),
        parameters: {...parameters, ...PARTICLE_PARAMETERS}
      } as any
    );
  }
}
