// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {readFileSync} from 'fs';
import {basename, join} from 'path';

import {EXPORT_HTML_MAP_MODES} from '@kepler.gl/constants';
import {registerEntry} from '@kepler.gl/actions';
import keplerGlReducer, {INITIAL_UI_STATE} from '@kepler.gl/reducers';
import {combineReducers} from 'redux';

import {exportMapToHTML} from './export-map-html';

function getBranding(options: Record<string, unknown> = {}) {
  const html = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    mode: EXPORT_HTML_MAP_MODES.READ,
    ...options
  });
  const match = html.match(/const branding = (.+);/);
  if (!match) {
    throw new Error('Exported HTML did not serialize branding');
  }
  return {branding: JSON.parse(match[1]), html};
}

describe('exportMapToHTML branding', () => {
  test('normalizes custom icon and color branding for read-only and editable exports', () => {
    const {branding, html} = getBranding({
      appName: 'Atlas',
      appWebsite: 'atlas.example/maps',
      appIcon: 'atlas.example/icon.svg',
      appNameColor: '#123abc'
    });

    expect(branding).toEqual({
      appName: 'Atlas',
      appWebsite: 'https://atlas.example/maps',
      appIcon: 'https://atlas.example/icon.svg',
      appNameColor: '#123abc'
    });
    expect(html).toContain('src: branding.appIcon');
    expect(html).toContain(
      'react.createElement("span", {style: {color: branding.appNameColor}}, branding.appName)'
    );
    expect(html).toContain('react.createElement(BrandLogo, {fixed: true})');
    expect(html).toContain('Object.assign({}, props, {logoComponent: BrandLogo})');
    expect(html).toContain('!fixed && props && props.version');
    expect(html).toContain('className: "logo__version"');
  });

  test('falls back safely for missing or invalid icon and color values', () => {
    expect(getBranding().branding).toEqual({
      appName: 'kepler.gl',
      appWebsite: 'http://kepler.gl/',
      appIcon: null,
      appNameColor: '#1FBAD6'
    });
    expect(
      getBranding({appIcon: 'javascript:alert(1)', appNameColor: 'red'}).branding
    ).toMatchObject({appIcon: null, appNameColor: '#1FBAD6'});
  });

  test('preserves branding and default export options when an editable map is exported again', () => {
    const {branding, html} = getBranding({
      mode: EXPORT_HTML_MAP_MODES.EDIT,
      appName: 'Atlas',
      appWebsite: 'atlas.test/maps',
      appIcon: 'atlas.test/icon.svg',
      appNameColor: '#123456'
    });
    const reducerMatch = html.match(/const reducers = ([\s\S]*?);\s+const middleWares/);
    if (!reducerMatch) {
      throw new Error('Exported HTML did not initialize its reducers');
    }
    const reducerScript = reducerMatch[1];
    const reducer = new Function(
      'Redux',
      'KeplerGl',
      'savedStyleType',
      'branding',
      `return ${reducerScript}`
    )({combineReducers}, {keplerGlReducer, INITIAL_UI_STATE}, null, branding);
    const state = reducer(undefined, registerEntry({id: 'map'}));
    const exportOptions = state.keplerGl.map.uiState.exportMap;

    expect(exportOptions).toEqual({...INITIAL_UI_STATE.exportMap, ...branding});
    expect(getBranding(exportOptions).branding).toEqual(branding);
  });

  test('keeps icon branding script-safe', () => {
    const {branding, html} = getBranding({
      appIcon: 'https://example.test/icon.svg?next=</script><script>window.pwned=1</script>'
    });

    expect(html).not.toContain('<script>window.pwned');
    expect(branding.appIcon).toBe(
      'https://example.test/icon.svg?next=%3C/script%3E%3Cscript%3Ewindow.pwned=1%3C/script%3E'
    );
  });
});

describe('exported viewer feature compatibility', () => {
  const terrain = {
    id: 'terrain',
    type: 'hexagonId',
    config: {visConfig: {shadedRelief: true, waterLevel: 0}}
  };
  const caption = {
    id: 'caption',
    readout: {type: 'aggregate', operation: 'sum', field: 'income', dataId: 'table'}
  };
  const saved = {
    layers: [terrain],
    annotations: [{id: caption.id, presentationReadout: caption.readout}]
  };
  const config = {version: 'v1', config: {visState: saved}};
  function run(
    current: object,
    requested: object = saved,
    datasets: object[] = [],
    subscribe = jest.fn()
  ) {
    const map = {version: 'v1', config: {visState: requested}};
    const {html} = getBranding({config: map});
    const start = html.indexOf('(function checkMapFeatures');
    expect(start).toBeGreaterThan(0);
    const body = html.slice(start, html.indexOf('}(KeplerGl, store));', start));
    new Function('config', 'datasets', 'info', 'store', body)(map, datasets, null, {
      subscribe,
      getState: () => ({keplerGl: {map: {visState: current}}})
    });
  }
  afterEach(() => document.querySelector('aside[role=alert]')?.remove());
  test('standard maps have no compatibility code and matching builds render silently', () => {
    expect(getBranding().html).not.toContain('checkMapFeatures');
    run({
      ...saved,
      annotations: [caption],
      layers: [{...terrain, visConfigSettings: {waterLevel: {}}}]
    });
    expect(document.querySelector('aside')).toBeNull();
  });
  test.each([true, false])(
    'waits for all embedded tables before checking restored layers (supported %s)',
    supported => {
      const layer = {...terrain, visConfigSettings: {waterLevel: {}}};
      const current = {datasets: {}, layers: [] as object[]};
      const unsubscribe = jest.fn();
      const subscribe = jest.fn().mockReturnValue(unsubscribe);
      run(current, {layers: [terrain]}, [{data: {id: 'a'}}, {data: {id: 'b'}}], subscribe);
      const onChange = subscribe.mock.calls[0][0];
      current.datasets = {a: {}};
      onChange();
      expect(document.querySelector('aside')).toBeNull();
      expect(unsubscribe).not.toHaveBeenCalled();
      current.datasets = {a: {}, b: {}};
      if (supported) current.layers = [layer];
      onChange();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
      expect(Boolean(document.querySelector('aside[role=alert]'))).toBe(!supported);
    }
  );

  test.each(['surface', 'hillshade', 'enableWaterLevel'])(
    'checks %s independently of other H3 capabilities',
    key => {
      const layer = {...terrain, config: {visConfig: {[key]: true}}};
      const check = (settings: object) =>
        run({layers: [{...layer, visConfigSettings: settings}]}, {layers: [layer]});
      check({[key]: {}});
      expect(document.querySelector('aside')).toBeNull();
      check({waterLevel: {}});
      expect(document.querySelector('aside[role=alert]')).toBeTruthy();
    }
  );
  test.each(['hillshadeField', 'elevationOffsetField'])(
    'detects a missing H3 %s binding',
    field => {
      const offset = field === 'elevationOffsetField';
      const column = {name: 'height', type: 'integer'};
      const layer = {
        ...terrain,
        config: {visConfig: offset ? {} : {hillshadeField: column.name}},
        visualChannels: offset ? {elevationOffsetField: column} : {}
      };
      const restored = {
        ...layer,
        config: {...layer.config, elevationOffsetField: offset ? column : null},
        visConfigSettings: {hillshadeField: {}}
      };
      run({layers: [restored]}, {layers: [layer]});
      expect(document.querySelector('aside')).toBeNull();
      run({layers: [{...restored, config: {visConfig: {}}}]}, {layers: [layer]});
      expect(document.querySelector('aside[role=alert]')?.textContent).toContain('H3 terrain');
    }
  );

  test.each([
    {type: 'range', filterId: 'height', property: 'rangeMin', format: 'integer', suffix: ' m'},
    {type: 'count', dataId: 'ridge', format: 'integer', suffix: ' cells'}
  ])('checks the $type binding and numeric formatting without a terrain layer', readout => {
    const key = readout.type === 'range' ? 'presentationReadout' : 'readout';
    const requested = {annotations: [{id: 'label', [key]: readout}]};
    run({annotations: [{id: 'label', readout}]}, requested);
    expect(document.querySelector('aside')).toBeNull();
    run({annotations: [{id: 'label', readout: {...readout, suffix: undefined}}]}, requested);
    expect(document.querySelector('aside[role=alert]')?.textContent).toContain('dynamic captions');
    document.querySelector('aside')?.remove();
    run({annotations: []}, requested);
    expect(document.querySelector('aside[role=alert]')).toBeTruthy();
  });

  test.each(['rangeMin', 'rangeMax'])('detects a dropped %s transition', key => {
    const filter = {id: 'height', propertyTransitions: {[key]: [{id: 'a'}, {id: 'b'}]}};
    const requested = {filters: [filter]};
    run(requested, requested);
    expect(document.querySelector('aside')).toBeNull();
    run({filters: [{id: 'height', propertyTransitions: {[key]: [{id: 'a'}]}}]}, requested);
    expect(document.querySelector('aside[role=alert]')?.textContent).toContain('range animation');
  });

  test('warns about dropped capabilities and recovers the original serialized data', async () => {
    run({layers: [], annotations: []});
    const warning = document.querySelector('aside[role=alert]');
    if (!warning) throw new Error('Expected a compatibility warning');
    expect(warning.textContent).toContain('H3 terrain and dynamic captions');
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
    const create = URL.createObjectURL,
      revoke = URL.revokeObjectURL;
    let blob: Blob;
    try {
      URL.createObjectURL = jest.fn(file => {
        blob = file as Blob;
        return 'blob:test';
      });
      URL.revokeObjectURL = jest.fn();
      jest.useFakeTimers();
      const buttons = warning.querySelectorAll('button');
      buttons[0].click();
      expect(click).toHaveBeenCalled();
      jest.runOnlyPendingTimers();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
      jest.useRealTimers();
      const file = await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(blob);
      });
      expect(JSON.parse(String(file))).toEqual({datasets: [], config, info: null});
      buttons[1].click();
      expect(document.querySelector('aside')).toBeNull();
    } finally {
      jest.useRealTimers();
      click.mockRestore();
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
  });
});

describe('exportMapToHTML UMD assets', () => {
  test('only references kepler.gl UMD files that the UMD build emits', () => {
    // esbuild writes the bundle to `outfile`; it would only add a sibling .css file
    // if the bundle imported CSS, which it does not.
    const umdConfig = readFileSync(
      join(__dirname, '../../../esbuild/umd-esbuild.config.mjs'),
      'utf8'
    );
    const outfile = umdConfig.match(/outfile:\s*['"]([^'"]+)['"]/)?.[1];
    expect(outfile).toBe('./umd/keplergl.min.js');
    const emittedAssets = [basename(outfile as string)];

    const {html} = getBranding();
    const referencedAssets = Array.from(
      html.matchAll(/unpkg\.com\/kepler\.gl@[^/]+\/umd\/([^"'\s)]+)/g),
      match => match[1]
    );

    expect(referencedAssets).toContain('keplergl.min.js');
    expect(referencedAssets.filter(asset => !emittedAssets.includes(asset))).toEqual([]);
  });
});
