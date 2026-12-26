// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {LayerClasses} from '@kepler.gl/layers';
import {INITIAL_VIS_STATE, visStateReducer} from '@kepler.gl/reducers';
import KeplerTable from '@kepler.gl/table';
import {getUpdateLayerColorCommand} from './layer-style-command';

// A box-map layer's colorRange, exactly as applyColorConfig builds it: 6
// classes (breaks -6.5, 1, 2, 6, 13.5), last colorMap entry [null, color] for
// the highest bucket.
const boxMapColorRange = {
  name: 'color.customPalette',
  type: 'custom',
  category: 'Custom',
  colors: ['#005a9c', '#6ea3d6', '#d9e8f5', '#fbd3a4', '#e07a3f', '#b30000'],
  colorMap: [
    [-6.5, '#005a9c'],
    [1, '#6ea3d6'],
    [2, '#d9e8f5'],
    [6, '#fbd3a4'],
    [13.5, '#e07a3f'],
    [null, '#b30000']
  ]
};

const boxMapLayer = {
  id: 'oa48cne',
  visualChannels: {color: {range: 'colorRange'}},
  config: {dataId: 'rxv7za', visConfig: {colorRange: boxMapColorRange}}
};

// A plain layer with no colorMap (default quantile scale).
const plainLayer = {
  id: 'plain',
  visualChannels: {color: {range: 'colorRange'}},
  config: {dataId: 'rxv7za', visConfig: {colorRange: {colors: ['#1f77b4', '#ff7f0e']}}}
};

type CommandResult = {
  success: boolean;
  error?: string;
  data?: Record<string, unknown>;
};

function makeCtx(layer: {id: string; config: {dataId: string; visConfig: {colorRange: any}}}) {
  let dispatched: any = null;
  const ctx = {
    getVisState: () => ({layers: [layer]}),
    dispatch: (action: any) => {
      dispatched = action;
    }
  };
  return {ctx, getDispatched: () => dispatched};
}

async function runUpdateColor(
  layer: {id: string; config: {dataId: string; visConfig: {colorRange: any}}},
  input: {layerId: string; numberOfColors: number; customColors: string[]}
) {
  const {ctx, getDispatched} = makeCtx(layer);
  const cmd = getUpdateLayerColorCommand(ctx as any);
  const result = (await cmd.execute({} as any, input)) as CommandResult;
  return {result, getDispatched};
}

async function updateNativeLayer(type: string) {
  const table = new KeplerTable({info: {id: 'data'}} as any);
  await table.importData({
    data: {fields: [{name: 'value', type: 'integer'}], rows: [[1], [2]]} as any
  });
  const layer = new LayerClasses[type]({id: 'layer', dataId: 'data'});
  let state: any = {
    ...INITIAL_VIS_STATE,
    layers: [layer],
    layerData: [{}],
    datasets: {data: table}
  };
  const dispatch = jest.fn(action => {
    state = visStateReducer(state, action);
  });
  const result = (await getUpdateLayerColorCommand({
    getVisState: () => state,
    dispatch
  } as any).execute({} as any, {
    layerId: 'layer',
    numberOfColors: 3,
    customColors: ['#ff0000', '#00ff00', '#0000ff']
  })) as CommandResult;
  return {result, dispatch, visConfig: state.layers[0].config.visConfig};
}

describe('map.update-layer-color', () => {
  it.each(['point', 'geojson', 'arc', 'line', 'heatmap', 'contour'])(
    'updates the palette of a native %s layer',
    async type => {
      const {result, visConfig} = await updateNativeLayer(type);
      expect(result).toMatchObject({success: true});
      expect(visConfig.colorRange.colors).toEqual(['#ff0000', '#00ff00', '#0000ff']);
    }
  );

  it.each(['donut', 'bitmap'])('explains that %s layers have no palette', async type => {
    const {result, dispatch} = await updateNativeLayer(type);
    expect(result).toMatchObject({
      success: false,
      error: expect.stringContaining('do not use a color palette')
    });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('rejects a palette whose color count does not match the layer class count', async () => {
    const {result} = await runUpdateColor(boxMapLayer, {
      layerId: 'oa48cne',
      numberOfColors: 5,
      customColors: ['#2166ac', '#67a9cf', '#f7f7f7', '#ef8a62', '#b2182b']
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/has 6 classes/);
    expect(result.error).toMatch(/provide exactly 6 colors, got 5/);
  });

  it('applies a palette whose color count matches the layer class count', async () => {
    const {result, getDispatched} = await runUpdateColor(boxMapLayer, {
      layerId: 'oa48cne',
      numberOfColors: 6,
      customColors: ['#2166ac', '#67a9cf', '#d9e8f5', '#f7f7f7', '#ef8a62', '#b2182b']
    });

    expect(result.success).toBe(true);
    const action = getDispatched();
    expect(action).toBeTruthy();
    const colorMap = action.newVisConfig.colorRange.colorMap as [unknown, string][];
    expect(colorMap).toHaveLength(6);
    // every entry keeps its break value and gets a real color — no undefined
    colorMap.forEach(([k, v]) => {
      expect(typeof v).toBe('string');
      expect(v).toMatch(/^#/);
      expect(k).not.toBeUndefined();
    });
    expect(colorMap[5]).toEqual([null, '#b2182b']);
  });

  it('still allows changing the color count on a layer without a colorMap', async () => {
    const {result, getDispatched} = await runUpdateColor(plainLayer, {
      layerId: 'plain',
      numberOfColors: 3,
      customColors: ['#2166ac', '#f7f7f7', '#b2182b']
    });

    expect(result.success).toBe(true);
    const action = getDispatched();
    expect(action.newVisConfig.colorRange.colors).toEqual(['#2166ac', '#f7f7f7', '#b2182b']);
  });

  it('rejects a non-hex color string (bridge path skips zod)', async () => {
    const {result, getDispatched} = await runUpdateColor(plainLayer, {
      layerId: 'plain',
      numberOfColors: 2,
      customColors: ['#2166ac', 'not-a-color']
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/hex color strings/);
    expect(getDispatched()).toBeNull();
  });

  it('rejects a non-positive-integer numberOfColors (bridge path skips zod)', async () => {
    const {result, getDispatched} = await runUpdateColor(plainLayer, {
      layerId: 'plain',
      numberOfColors: 0,
      customColors: ['#2166ac']
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/positive integer/);
    expect(getDispatched()).toBeNull();
  });
});
