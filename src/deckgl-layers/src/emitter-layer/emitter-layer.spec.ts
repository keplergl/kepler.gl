// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {WebMercatorViewport} from '@deck.gl/core';

import {EMITTER_EFFECTS} from './emitter-effects';
import EmitterLayer from './emitter-layer';
import EmitterParticleLayer from './emitter-particle-layer';
import {MAX_PARTS, STRIKE_SECONDS} from './emitter-particle-shaders';
import {
  getDrawOrder,
  getEmissionClock,
  getParticlesPerEmitter,
  MAX_PARTICLES
} from './emitter-utils';

describe('getParticlesPerEmitter', () => {
  test('keeps the requested count while it fits the budget', () => {
    expect(getParticlesPerEmitter(700, 1)).toBe(700);
    expect(getParticlesPerEmitter(700.9, 10)).toBe(700);
  });

  test('shares the budget between many emitters without dropping any', () => {
    expect(getParticlesPerEmitter(700, 4000) * 4000).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(getParticlesPerEmitter(700, MAX_PARTICLES * 2)).toBe(1);
  });

  test('draws nothing without emitters or a usable count', () => {
    expect(getParticlesPerEmitter(700, 0)).toBe(0);
    for (const requested of [undefined, NaN, 0, -5]) {
      expect(getParticlesPerEmitter(requested, 3)).toBe(0);
    }
  });
});

describe('getEmissionClock', () => {
  // Age of a given particle, identified by its birth index.
  const ageOf = (birth: number, time: number) => {
    const {birthIndex, birthPhase, birthInterval} = getEmissionClock(time, 10, 100);
    return (birthPhase + birthIndex - birth) * birthInterval;
  };

  test('a particle ages by exactly the elapsed time', () => {
    const {birthIndex} = getEmissionClock(50, 10, 100);
    expect(ageOf(birthIndex, 53.25) - ageOf(birthIndex, 50)).toBeCloseTo(3.25, 6);
  });

  test('the same time always gives the same frame', () => {
    const first = getEmissionClock(12.345, 10, 100);
    getEmissionClock(99, 10, 100);
    expect(getEmissionClock(12.345, 10, 100)).toEqual(first);
  });

  test('stays smooth for epoch-sized times', () => {
    const now = 1.76e9;
    const {birthIndex} = getEmissionClock(now, 10, 100);
    expect(ageOf(birthIndex, now + 0.05) - ageOf(birthIndex, now)).toBeCloseTo(0.05, 4);
  });

  test('keeps the index a valid shader integer for negative, huge and invalid times', () => {
    for (const time of [-5, -1e12, 1e15, NaN, Infinity]) {
      const {birthIndex, birthPhase} = getEmissionClock(time, 10, 100);
      expect(Number.isInteger(birthIndex)).toBe(true);
      expect(birthIndex).toBeGreaterThanOrEqual(0);
      expect(birthIndex).toBeLessThan(2 ** 31);
      expect(birthPhase).toBeGreaterThanOrEqual(0);
      expect(birthPhase).toBeLessThan(1);
    }
  });

  test('an invalid lifetime does not divide by zero', () => {
    for (const lifetime of [0, -1, NaN, undefined]) {
      expect(getEmissionClock(5, lifetime, 100).birthInterval).toBeCloseTo(0.01);
    }
  });
});

// Three places along a meridian, from south to north.
const PLACES = [40, 41, 42].map(lat => [10, lat, 0]);
const getViewport = (props: Record<string, number> = {}) =>
  new WebMercatorViewport({
    width: 800,
    height: 600,
    longitude: 10,
    latitude: 41,
    zoom: 6,
    pitch: 60,
    bearing: 0,
    ...props
  });

describe('getDrawOrder', () => {
  const orderOf = (viewport: WebMercatorViewport, places = PLACES, previous?: Uint32Array) =>
    getDrawOrder(
      Float64Array.from(places.flatMap(place => viewport.projectPosition(place))),
      viewport.viewProjectionMatrix,
      previous
    );

  test('starts with the farthest emitter and follows the camera around', () => {
    expect([...orderOf(getViewport())]).toEqual([2, 1, 0]);
    expect([...orderOf(getViewport({bearing: 180}))]).toEqual([0, 1, 2]);
  });

  test('returns the previous order itself while it is still right', () => {
    const order = orderOf(getViewport());
    expect(orderOf(getViewport({bearing: 20, zoom: 7}), PLACES, order)).toBe(order);
    expect(orderOf(getViewport({bearing: 180}), PLACES, order)).not.toBe(order);
    expect(orderOf(getViewport(), PLACES.slice(1), order)).toHaveLength(2);
  });

  test('looking straight down keeps the order of the data', () => {
    for (const bearing of [0, 77, 180]) {
      expect([...orderOf(getViewport({pitch: 0, bearing}))]).toEqual([0, 1, 2]);
    }
  });

  test('invalid positions do not break the order of the others', () => {
    const {viewProjectionMatrix} = getViewport();
    const positions = Float64Array.from([
      ...getViewport().projectPosition(PLACES[0]),
      ...[NaN, NaN, NaN],
      ...getViewport().projectPosition(PLACES[2])
    ]);
    const order = [...getDrawOrder(positions, viewProjectionMatrix)];
    expect([...order].sort()).toEqual([0, 1, 2]);
    expect(order.indexOf(2)).toBeLessThan(order.indexOf(0));
    expect(getDrawOrder(new Float64Array(0), viewProjectionMatrix)).toHaveLength(0);
  });
});

describe('EmitterParticleLayer drawing', () => {
  function drawWith(props: Record<string, unknown>, rows = 1) {
    const layer = new EmitterParticleLayer({id: 'test', data: [], ...props} as any);
    const model = {
      shaderInputs: {setProps: jest.fn()},
      setVertexCount: jest.fn(),
      draw: jest.fn()
    };
    layer.state = {model} as any;
    layer.context = {timeline: {getTime: () => 4000}, renderPass: {}} as any;
    jest.spyOn(layer, 'getNumInstances').mockReturnValue(rows);
    const redraw = jest.spyOn(layer, 'setNeedsRedraw').mockImplementation(() => undefined);
    layer.draw();
    const uniforms = model.shaderInputs.setProps.mock.calls[0]?.[0].emitter;
    return {model, redraw, uniforms};
  }

  test('animates with the deck.gl timeline when no time is given', () => {
    const {model, redraw} = drawWith({});
    expect(model.shaderInputs.setProps.mock.calls[0][0].emitter.time).toBe(4);
    expect(redraw).toHaveBeenCalled();
  });

  test('a fixed time, including zero, holds the frame without redrawing', () => {
    const {model, redraw} = drawWith({time: 0});
    expect(model.shaderInputs.setProps.mock.calls[0][0].emitter.time).toBe(0);
    expect(model.draw).toHaveBeenCalled();
    expect(redraw).not.toHaveBeenCalled();
  });

  test('tells the shader which motion to use', () => {
    const motionOf = (motion?: string) => drawWith({parts: [{motion}]}).uniforms.parts[0].motion;
    const names = ['plume', 'ballistic', 'fall', 'cloud', 'bolt', 'curtain', 'vortex', 'wall'];
    const motions = names.map(motionOf);
    expect(new Set(motions).size).toBe(names.length);
    expect(motionOf('sideways')).toBe(motions[0]);
  });

  test('draws all parts at once, each with its own range of particles', () => {
    const {model, uniforms} = drawWith({parts: [{particles: 100}, {particles: 40}]});
    expect(model.draw).toHaveBeenCalledTimes(1);
    expect(model.setVertexCount).toHaveBeenCalledWith(140 * 6);
    expect(uniforms.parts).toHaveLength(MAX_PARTS);
    const [first, second, unused] = uniforms.parts.map(part => part.firstParticle);
    expect([first, second]).toEqual([0, 100]);
    expect(unused).toBeGreaterThan(140);
  });

  test('lightning strikes depend on the time alone and stay precise for epoch seconds', () => {
    const strikeAt = (time: number) => {
      const {strikeIndex, strikePhase} = drawWith({time}).uniforms;
      return {strikeIndex, strikePhase};
    };
    for (const time of [0, 1.76e9]) {
      const now = strikeAt(time);
      const later = strikeAt(time + 0.3);
      expect(strikeAt(time)).toEqual(now);
      const elapsed = later.strikeIndex - now.strikeIndex + (later.strikePhase - now.strikePhase);
      expect(elapsed * STRIKE_SECONDS).toBeCloseTo(0.3, 4);
    }
  });

  test('settings that are left out never reach the shader as NaN', () => {
    const {uniforms} = drawWith({parts: [{drifts: undefined, glow: undefined}, {}]});
    for (const part of uniforms.parts) {
      expect(Object.values(part).flat().every(Number.isFinite)).toBe(true);
    }
  });

  test('a part without particles does not keep the others from being drawn', () => {
    const {uniforms} = drawWith({parts: [{particles: 0}, {particles: 40, motion: 'fall'}]});
    const fall = drawWith({parts: [{motion: 'fall'}]}).uniforms.parts[0].motion;
    expect(uniforms.parts[0]).toMatchObject({firstParticle: 0, motion: fall});
  });

  test('no rows, particles or lifetime means no draw and no redraw loop', () => {
    for (const [props, rows] of [
      [{}, 0],
      [{parts: []}, 1],
      [{parts: [{particles: 0}]}, 1],
      [{parts: [{lifetime: 0}]}, 1]
    ] as const) {
      const {model, redraw} = drawWith(props, rows);
      expect(model.draw).not.toHaveBeenCalled();
      expect(redraw).not.toHaveBeenCalled();
    }
  });
});

describe('EmitterLayer', () => {
  const render = (props: Record<string, unknown>) => {
    const layer = new EmitterLayer({id: 'volcano', data: [{h: 5000}], ...props} as any);
    layer.state = {};
    return layer.renderLayers() as any;
  };
  const partsOf = (props: Record<string, unknown>): any[] => render(props)?.props.parts ?? [];
  const motionsOf = (props: Record<string, unknown>) => partsOf(props).map(part => part.motion);

  test('draws an ash plume with lava below it unless told otherwise', () => {
    const [ash, lava] = partsOf({});
    expect([ash.motion, lava.motion]).toEqual(['plume', 'ballistic']);
    expect(lava.heightScale).toBeLessThan(ash.heightScale ?? 1);
  });

  test('each part can be turned off', () => {
    const [smoke, flames, embers] = partsOf({effect: 'wildfire'});
    expect(partsOf({effect: 'wildfire', showPlume: false})).toEqual([flames, embers]);
    expect(partsOf({effect: 'wildfire', showJet: false})).toEqual([smoke]);
    expect(render({effect: 'geyser', showJet: false, showPlume: false})).toBeNull();
  });

  test('an effect with a single part ignores the switches', () => {
    const off = {showJet: false, showPlume: false};
    for (const effect of ['fountain', 'stack']) {
      expect(partsOf({effect, ...off})).toEqual(partsOf({effect}));
      expect(partsOf({effect, ...off})).toHaveLength(1);
    }
  });

  test('every effect fits into one draw', () => {
    for (const effect of Object.keys(EMITTER_EFFECTS)) {
      expect(partsOf({effect}).length).toBeLessThanOrEqual(MAX_PARTS);
    }
  });

  test('only effects with a width extend over it', () => {
    expect(partsOf({effect: 'waterfall'}).every(part => part.spansWidth)).toBe(true);
    expect(partsOf({effect: 'geyser'}).some(part => part.spansWidth)).toBe(false);
  });

  test('rain falls from the whole area of its cloud', () => {
    const [rain, cloud] = partsOf({effect: 'rain'});
    for (const part of [rain, cloud]) {
      expect(part).toMatchObject({isRound: true, spansWidth: true, drifts: true});
    }
    expect(rain.heightScale).toBe(cloud.heightScale);
  });

  test('a thunderstorm keeps its lightning whichever part is turned off', () => {
    const effect = 'thunderstorm';
    expect(motionsOf({effect})).toEqual(['fall', 'bolt', 'cloud']);
    expect(motionsOf({effect, showPlume: false})).toEqual(['fall', 'bolt']);
    expect(motionsOf({effect, showJet: false})).toEqual(['bolt', 'cloud']);
    expect(motionsOf({effect, showPlume: false, showJet: false})).toEqual(['bolt']);
  });

  test('lightning lights up only the cloud of a thunderstorm', () => {
    const litBy = (effect: string) => partsOf({effect}).some(part => part.flash > 0);
    expect(litBy('thunderstorm')).toBe(true);
    expect(litBy('rain')).toBe(false);
  });

  test('polar lights take the color at the base and keep their own at the top', () => {
    const color = [10, 200, 100];
    const [lights] = partsOf({effect: 'aurora', color});
    expect(lights.startColor.slice(0, 3)).toEqual(color);
    expect(lights.endColor.slice(0, 3)).not.toEqual(color);
  });

  test('an unknown effect falls back to the default one', () => {
    for (const effect of ['confetti', '', null, undefined]) {
      expect(motionsOf({effect})).toEqual(motionsOf({effect: 'volcano'}));
    }
  });

  test('the color applies to water but not to fire', () => {
    const color = [10, 200, 100];
    const [water] = partsOf({effect: 'fountain', color});
    expect(water.startColor.slice(0, 3)).toEqual(color);
    const flames = (props: Record<string, unknown>) =>
      partsOf({effect: 'wildfire', ...props})[1].startColor;
    expect(flames({color})).toEqual(flames({}));
  });

  test('only fire glows, whatever blending the host asks for', () => {
    // kepler.gl passes its layer blending and a depth mask to every deck.gl layer.
    const parameters = {blendColorDstFactor: 'zero', depthMask: true};
    const {props} = render({effect: 'wildfire', parameters});
    expect(props.parts.map(part => Boolean(part.glow))).toEqual([false, true, true]);
    expect(props.parameters.blendColorDstFactor).toBe('one-minus-src-alpha');
    expect(props.parameters.depthWriteEnabled).toBe(false);
  });
});

describe('EmitterLayer order', () => {
  const DATA = PLACES.map((position, i) => ({position, name: 'abc'[i]}));

  function createLayer(data: unknown = DATA) {
    const layer = new EmitterLayer({id: 'test', data} as any);
    layer.state = {};
    jest.spyOn(layer, 'setState').mockImplementation(state => Object.assign(layer.state, state));
    jest
      .spyOn(layer, 'projectPosition')
      .mockImplementation(position => layer.context.viewport.projectPosition(position) as any);
    const update = (viewport: WebMercatorViewport, changeFlags = {}) => {
      layer.context = {viewport} as any;
      layer.updateState({changeFlags: {viewportChanged: true, ...changeFlags}} as any);
      const {props} = layer.renderLayers() as any;
      return props;
    };
    return {layer, update};
  }
  const namesOf = (props: any) => props.data.map(row => row.name).join('');
  const seedsOf = (props: any) => props.data.map((_, index) => props.getSeed(_, {index}));

  test('draws from the farthest to the nearest and re-sorts when the camera turns', () => {
    const {update} = createLayer();
    expect(namesOf(update(getViewport()))).toBe('cba');
    expect(namesOf(update(getViewport({bearing: 180})))).toBe('abc');
  });

  test('moving the camera without changing the order keeps the same data', () => {
    const {layer, update} = createLayer();
    const {data} = update(getViewport());
    expect(update(getViewport({bearing: 10, zoom: 8})).data).toBe(data);
    expect(layer.projectPosition).toHaveBeenCalledTimes(DATA.length);
  });

  test('an emitter keeps its random pattern when it is drawn at another place', () => {
    const {update} = createLayer();
    expect(seedsOf(update(getViewport()))).toEqual([2, 1, 0]);
    expect(seedsOf(update(getViewport({bearing: 180})))).toEqual([0, 1, 2]);
  });

  test('picking reports the row number of the original data', () => {
    const {layer, update} = createLayer();
    update(getViewport());
    const pick = (index: number) => layer.getPickingInfo({info: {index}} as any).index;
    expect([0, 1, 2].map(pick)).toEqual([2, 1, 0]);
    expect(pick(-1)).toBe(-1);
  });

  test('sorts again when the positions change', () => {
    const {layer, update} = createLayer();
    update(getViewport());
    layer.props = new EmitterLayer({id: 'test', data: [...DATA].reverse()} as any).props;
    const props = update(getViewport(), {dataChanged: true, propsOrDataChanged: true});
    expect(namesOf(props)).toBe('cba');
    expect(seedsOf(props)).toEqual([0, 1, 2]);
  });

  test('reacts to camera changes, which layers ignore by default', () => {
    const {layer} = createLayer();
    const reacts = (changeFlags: Record<string, unknown>) =>
      layer.shouldUpdateState({changeFlags} as any);
    expect(reacts({viewportChanged: true})).toBe(true);
    expect(reacts({propsOrDataChanged: true})).toBe(true);
    expect(reacts({})).toBe(false);
  });

  test('passes data that is not an array on as it is', () => {
    const data = {length: 2};
    const {layer, update} = createLayer(data);
    const props = update(getViewport());
    expect(props.data).toBe(data);
    expect(props.getSeed(null, {index: 1})).toBe(1);
    expect(layer.getPickingInfo({info: {index: 1}} as any).index).toBe(1);
  });
});
