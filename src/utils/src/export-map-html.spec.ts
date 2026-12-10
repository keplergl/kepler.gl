// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {runInNewContext} from 'vm';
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

describe('exportMapToHTML stylesheets', () => {
  test('the default export loads the basemap styles without requesting a Kepler stylesheet', () => {
    const doc = new DOMParser().parseFromString(exportMapToHTML({}), 'text/html');
    const urls = Array.from(
      doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      link => link.href
    );
    expect(urls.some(url => url.endsWith('/mapbox-gl.css'))).toBe(true);
    expect(urls.some(url => url.endsWith('/maplibre-gl.css'))).toBe(true);
    expect(urls.some(url => url.endsWith('/keplergl.min.css'))).toBe(false);
  });

  test.each(['3.1.0-alpha.1', '3.1.10', '3.2.6', '3.3.0-alpha.10'])(
    'links the published stylesheet for pinned %s without a metadata lookup',
    version => {
      const doc = new DOMParser().parseFromString(exportMapToHTML({}, version), 'text/html');
      const link = doc.querySelector('link[rel="stylesheet"][href$="/keplergl.min.css"]');
      expect(link?.getAttribute('href')).toBe(
        `https://unpkg.com/kepler.gl@${version}/umd/keplergl.min.css`
      );
    }
  );

  test.each([
    ['3.2.x', ['/umd/keplergl.min.js', '/umd/keplergl.min.css'], true],
    ['3.3.0-alpha.35', ['/umd/keplergl.min.js'], false],
    ['latest', [], false]
  ] as const)('loads only published styles for %s', async (version, paths, hasStyles) => {
    const doc = new DOMParser().parseFromString(exportMapToHTML({}, version), 'text/html');
    const script = Array.from(doc.scripts).find(node =>
      node.textContent?.includes('esmsInitOptions')
    );
    const fetch = jest.fn().mockResolvedValue({
      ok: paths.length > 0,
      json: async () => ({files: paths.map(path => ({path}))})
    });
    const selector = 'link[href$="/keplergl.min.css"]';
    expect(doc.querySelector(selector)).toBeNull();
    expect(script).toBeDefined();
    runInNewContext(script?.textContent ?? '', {document: doc, window: {}, URL, fetch});
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(fetch).toHaveBeenCalledWith(`https://unpkg.com/kepler.gl@${version}/umd/?meta`);
    expect(doc.querySelector(selector)?.getAttribute('href') ?? null).toBe(
      hasStyles ? `https://unpkg.com/kepler.gl@${version}/umd/keplergl.min.css` : null
    );
  });
});
