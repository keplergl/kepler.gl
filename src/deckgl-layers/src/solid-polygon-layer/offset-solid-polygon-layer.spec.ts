// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerExtension} from '@deck.gl/core';
import {FillStyleExtension} from '@deck.gl/extensions';
import {globeFillPatternModule} from '../deckgl-extensions/globe-fill-pattern-module';
import OffsetSolidPolygonLayer, {injectElevationOffsetShader} from './offset-solid-polygon-layer';

describe('injectElevationOffsetShader', () => {
  const vs = `in float elevations;
void calculatePosition() {
  if (solidPolygon.extruded) {
    pos.z += props.elevations * solidPolygon.elevationScale;
  }
}`;

  test('declares the offset attribute and adds it to extruded Z', () => {
    const injected = injectElevationOffsetShader(vs);

    expect(injected).toContain('in float elevationOffsets;');
    expect(injected).toContain('pos.z += elevationOffsets;');
    expect(injected).toContain('pos.z += props.elevations * solidPolygon.elevationScale;');
    expect(injected).not.toContain('elevationOffsets * solidPolygon.elevationScale');
  });

  test('applies offset outside extrusion so it works without Enable height', () => {
    const injected = injectElevationOffsetShader(vs);

    expect(injected.indexOf('pos.z += elevationOffsets')).toBeGreaterThan(-1);
    expect(injected.indexOf('pos.z += elevationOffsets')).toBeLessThan(
      injected.indexOf('if (solidPolygon.extruded)')
    );
  });
});

class GlobeFillExtension extends LayerExtension {
  getShaders() {
    return {modules: [globeFillPatternModule]};
  }
}

describe('OffsetSolidPolygonLayer fill patterns', () => {
  test('patterns the top face and leaves extruded walls solid', () => {
    const layer = new OffsetSolidPolygonLayer({
      id: 'patterned',
      data: [],
      extensions: [new FillStyleExtension({proceduralPattern: true}), new GlobeFillExtension()]
    });
    layer.state = {} as typeof layer.state;
    // FillStyleExtension only applies to layers with attributes.
    jest.spyOn(layer, 'getAttributeManager').mockReturnValue({} as any);
    // getShaders only reads the device type and default modules.
    (layer as any).context = {device: {type: 'webgl'}, defaultShaderModules: []};
    const moduleNames = (type: 'top' | 'side') =>
      (layer.getShaders(type).modules || []).map(module => module?.name);

    const patternModules = ['fill', globeFillPatternModule.name];
    expect(moduleNames('top')).toEqual(expect.arrayContaining(patternModules));
    // Other modules still reach the walls.
    expect(moduleNames('side')).toEqual(
      moduleNames('top').filter(name => !patternModules.includes(name))
    );
  });
});
