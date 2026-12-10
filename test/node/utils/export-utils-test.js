// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import sinon from 'sinon';
import checkExportViewport from '../../../bindings/python/tests/check-export-viewport.cjs';

import * as redux from 'redux';
import pick from 'es-toolkit/compat/pick';
import {
  ActionTypes,
  addDataToMap,
  forwardTo,
  loadMapStyles,
  mapStyleChange,
  registerEntry,
  unwrap
} from '@kepler.gl/actions';
import {KeplerGlSchema} from '@kepler.gl/schemas';
import keplerGlReducer, {
  enhanceReduxMiddleware,
  INITIAL_MAP_STATE,
  INITIAL_UI_STATE
} from '@kepler.gl/reducers';
import {
  getMapJSON,
  exportToJsonString,
  getScaleFromImageSize,
  isMSEdge,
  calculateExportImageSize,
  omitLayerApiKeys,
  getExportFileName,
  getExportFileNameBase,
  exportMapToHTML
} from '@kepler.gl/utils';
import {resolveMapboxTokenForExport} from '../../../src/utils/src/export-utils';
import {EXPORT_IMG_RATIOS, NO_MAP_ID, RESOLUTIONS} from '@kepler.gl/constants';

test('exportUtils -> ExportJson', t => {
  const state = keplerGlReducer(undefined, registerEntry({id: 'test'})).test;
  const map = getMapJSON(state, {
    hasData: true,
    appName: '</script> Atlas',
    appWebsite: 'https://atlas.example.com/?next="map"',
    appIcon: 'https://atlas.example.com/icon.svg',
    appNameColor: '#123456'
  });
  const body = exportToJsonString(map);
  getScaleFromImageSize;
  t.equal(typeof body, 'string', 'Should validate the type of body to be a string');

  t.doesNotThrow(() => {
    JSON.parse(body);
  }, 'Should not throw when trying to parse body');
  t.equal(map.info.app, 'kepler.gl', 'should preserve the JSON format discriminator');
  t.equal(map.info.appName, '</script> Atlas', 'should preserve the application name');
  t.equal(
    map.info.appWebsite,
    'https://atlas.example.com/?next="map"',
    'should preserve the application website'
  );
  t.equal(
    map.info.appIcon,
    'https://atlas.example.com/icon.svg',
    'should preserve the application icon'
  );
  t.equal(map.info.appNameColor, '#123456', 'should preserve the application name color');
  t.deepEqual(JSON.parse(body).info, map.info, 'should safely serialize branding as JSON metadata');

  t.end();
});

test('exportUtils -> ExportHtml measures the viewport on mount', t => {
  const html = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    mode: 'READ'
  });

  t.doesNotThrow(() => checkExportViewport(html), 'map fills the host on mount and resize');

  t.end();
});

test('exportUtils -> ExportHtml draws layers at the laid-out map size on startup', t => {
  const html = exportMapToHTML({datasets: [], config: {version: 'v1', config: {}}, mode: 'READ'});
  checkExportViewport(html, undefined, {
    onMapMount({deckGlProps}) {
      // Without a layer filter Deck draws the layers on every pass.
      const draws = deck => deckGlProps?.layerFilter?.({layer: {context: {deck}}}) ?? true;
      const canvas = {
        clientWidth: 1280,
        clientHeight: 800,
        width: 2560,
        height: 1600,
        ownerDocument: {defaultView: {getComputedStyle: element => element.style}},
        style: {paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px'}
      };
      const hiddenCanvas = {...canvas, clientWidth: 0, clientHeight: 0, style: {}};
      t.notOk(
        draws({width: 300, height: 150, getCanvas: () => hiddenCanvas}),
        'wait for layout when the canvas has no resolved CSS dimensions'
      );
      const deck = {width: 300, height: 150, getCanvas: () => canvas};
      t.notOk(draws(deck), 'skip the placeholder viewport stretched to the size of the map');
      deck.width = canvas.clientWidth;
      t.notOk(draws(deck), 'both dimensions must be ready');
      deck.height = canvas.clientHeight;
      t.ok(draws(deck), 'draw when the viewport matches the CSS size on a high-DPI display');

      // Each pane of a split map owns its canvas and can become ready independently.
      const pane = {...canvas, clientWidth: 641, clientHeight: 800};
      const splitDeck = {width: 300, height: 150, getCanvas: () => pane};
      t.notOk(draws(splitDeck), 'a second map waits for its own canvas');
      splitDeck.width = 640.5;
      splitDeck.height = 800;
      t.ok(draws(splitDeck), 'a fractional pane width can draw after layout');

      const paddedCanvas = {
        ...canvas,
        clientWidth: 953,
        clientHeight: 701,
        style: {
          paddingTop: '2.5px',
          paddingRight: '5px',
          paddingBottom: '3.5px',
          paddingLeft: '2px'
        }
      };
      const paddedDeck = {width: 300, height: 150, getCanvas: () => paddedCanvas};
      t.notOk(draws(paddedDeck), 'padding does not let the placeholder draw');
      const legacyDeck = {width: 953, height: 701, getCanvas: () => paddedCanvas};
      t.ok(draws(legacyDeck), 'older Deck versions measure the padded client box');

      // Legacy Deck updates its viewport before luma resizes the canvas backing buffer.
      let surfaceSize = [307, 156];
      const resizingDeck = {
        ...legacyDeck,
        device: {canvasContext: {getCSSSize: () => surfaceSize}}
      };
      paddedCanvas.width = 300;
      paddedCanvas.height = 150;
      t.notOk(
        draws(resizingDeck),
        'wait when the viewport is ready but the surface is still intrinsic'
      );
      surfaceSize = [946, 695];
      paddedCanvas.width = 1892;
      paddedCanvas.height = 1390;
      t.ok(draws(resizingDeck), 'draw after surface resize regardless of device pixel density');

      paddedDeck.width = 946;
      paddedDeck.height = 695;
      t.ok(draws(paddedDeck), 'a padded canvas draws when Deck matches its content box');
    }
  });
  t.end();
});

test('exportUtils -> ExportHtml restores the camera before the first map render', t => {
  const london = {latitude: 51.51585, longitude: -0.1157, zoom: 13.447, pitch: 35, bearing: 0};
  for (const savedCamera of [london, undefined]) {
    const html = exportMapToHTML({
      datasets: [],
      config: {version: 'v1', config: savedCamera ? {mapState: savedCamera} : {}},
      mode: 'READ'
    });
    checkExportViewport(html, undefined, {
      redux,
      keplerGl: {KeplerGlSchema, keplerGlReducer, INITIAL_UI_STATE, registerEntry, addDataToMap},
      onMapMount({id, mint}, store) {
        const cameraKeys = Object.keys(london);
        const readCamera = () => pick(store.getState().keplerGl[id]?.mapState, cameraKeys);
        const expected = pick(savedCamera || INITIAL_MAP_STATE, cameraKeys);
        t.deepEqual(readCamera(), expected, 'first render uses the saved or default camera');
        store.dispatch(registerEntry({id, mint}));
        t.deepEqual(readCamera(), expected, 'mounting the component preserves the camera');
      }
    });
  }
  t.end();
});

test('exportUtils -> ExportHtml retries the initial basemap once after a 503', async t => {
  const originalFetch = global.fetch;
  t.teardown(() => {
    global.fetch = originalFetch;
  });
  // Style edits are cached by ID, so give the mock its own saved basemap.
  const basemap = {
    id: 'export-retry-test',
    url: 'https://example.test/export-retry.json',
    custom: true
  };
  const style = {version: 8, sources: {}, layers: []};
  const html = exportMapToHTML({
    datasets: [],
    config: {
      version: 'v1',
      config: {mapStyle: {styleType: basemap.id, mapStyles: {[basemap.id]: basemap}}}
    },
    mode: 'READ'
  });

  const flushTasks = () => new Promise(resolve => setImmediate(resolve));
  for (const {availableAt, expected, switchStyle, installStyle, preparationMs = 0} of [
    {availableAt: 200, expected: [503, 200]},
    {availableAt: 850, preparationMs: 650, expected: [503, 200]},
    {availableAt: Infinity, expected: [503, 503]},
    {availableAt: 0, expected: [200]},
    {availableAt: 200, expected: [503], switchStyle: true},
    {availableAt: 200, expected: [503], installStyle: true}
  ]) {
    const clock = sinon.clock.create();
    const requests = [];
    global.fetch = async url => {
      const status = clock.now < availableAt ? 503 : 200;
      requests.push({url, status});
      if (requests.length === 1) {
        // The first response arrives partway through the outage.
        await new Promise(resolve => clock.setTimeout(resolve, 100));
      }
      return new Response(status === 200 ? JSON.stringify(style) : 'Unavailable', {status});
    };
    let mapStore;
    checkExportViewport(html, undefined, {
      clock,
      redux,
      keplerGl: {
        KeplerGlSchema: {
          load(...args) {
            clock.tick(preparationMs);
            return KeplerGlSchema.load(...args);
          }
        },
        keplerGlReducer,
        INITIAL_UI_STATE,
        registerEntry,
        addDataToMap,
        enhanceReduxMiddleware,
        ActionTypes,
        mapStyleChange,
        unwrap
      },
      onMapMount({id, mint}, store) {
        mapStore = store;
        // The component loads its style list while the saved style request is in flight.
        forwardTo(
          id,
          store.dispatch
        )(loadMapStyles(store.getState().keplerGl[id].mapStyle.mapStyles));
        store.dispatch(registerEntry({id, mint}));
      }
    });
    await flushTasks();
    clock.tick(100);
    await flushTasks();
    clock.tick(100);
    if (switchStyle) {
      mapStore.dispatch(mapStyleChange(NO_MAP_ID));
    } else if (installStyle) {
      mapStore.dispatch(loadMapStyles({[basemap.id]: {...basemap, style}}));
    }
    clock.tick(399);
    await flushTasks();
    t.equal(requests.length, 1, 'no retry before 500 ms have elapsed since the error');
    clock.tick(1);
    await flushTasks();
    t.equal(requests.length, expected.length, 'eligible retries run 500 ms after the first error');
    clock.tick(1000);
    await flushTasks();
    t.deepEqual(
      requests,
      expected.map(status => ({url: basemap.url, status})),
      `saved basemap responses: ${expected.join(' → ')}`
    );
    const mapStyle = mapStore.getState().keplerGl.map.mapStyle;
    t.equal(
      mapStyle.styleType,
      switchStyle ? NO_MAP_ID : basemap.id,
      'the retry respects the current selection'
    );
    t.deepEqual(
      mapStyle.mapStyles[basemap.id].style,
      installStyle || expected.includes(200) ? style : undefined,
      'only a successful response installs the basemap'
    );
  }
  t.end();
});

test('exportUtils -> ExportHtml includes map info', t => {
  const html = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    info: {title: 'Harbor', description: 'Ferry routes'},
    mode: 'READ'
  });

  t.ok(html.includes('"title":"Harbor"'), 'exported html should restore the map title');
  t.ok(
    html.includes('"description":"Ferry routes"'),
    'exported html should restore the map description'
  );
  t.ok(html.includes('info,'), 'exported html should pass info to addDataToMap');
  t.notOk(html.includes('google-analytics.com'), 'exported html should not load Google Analytics');
  t.notOk(
    html.includes('UA-64694404'),
    'exported html should not contain a Universal Analytics id'
  );

  t.end();
});

test('exportUtils -> ExportHtml preserves ruler annotation geometry and text settings', t => {
  const html = exportMapToHTML({
    datasets: [],
    config: {
      version: 'v1',
      config: {
        visState: {
          annotations: [
            {
              id: 'ruler-1',
              kind: 'RULER',
              anchorPoint: [0, 0, 10],
              endPoint: [1, 1, 80],
              showCustomText: false,
              showDistance: true
            }
          ]
        }
      }
    },
    mode: 'READ'
  });

  t.ok(html.includes('"kind":"RULER"'), 'HTML should embed the ruler variant');
  t.ok(html.includes('"endPoint":[1,1,80]'), 'HTML should embed its 3D endpoint');
  t.ok(html.includes('"showCustomText":false'), 'HTML should embed custom-text visibility');
  t.ok(html.includes('"showDistance":true'), 'HTML should embed distance visibility');

  t.end();
});

test('exportUtils -> ExportHtml mounts editable and view-only export controls', t => {
  const editHtml = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    mode: 'EDIT'
  });
  const readHtml = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    mode: 'READ'
  });

  for (const factory of [
    'EffectManagerFactory',
    'AnnotationManagerFactory',
    'ChartControlFactory',
    'ChartManagerFactory'
  ]) {
    t.ok(editHtml.includes(`keplerGl.${factory}`), `editable exports should load ${factory}`);
  }
  t.ok(
    editHtml.includes('actionComponents = actionComponents.concat([ChartControl, EffectControl])'),
    'editable exports should add chart and effect controls'
  );
  t.ok(
    editHtml.includes('showAnnotations ? react.createElement(AnnotationManager, null) : null'),
    'editable exports should mount the annotation manager'
  );
  t.ok(
    editHtml.includes('showCharts ? react.createElement(ChartManager'),
    'editable exports should mount the chart manager'
  );
  t.ok(
    readHtml.includes('var readOnly = Boolean(props.readOnly)') &&
      readHtml.includes('return !readOnly || ActionComponent !== AnnotationControl'),
    'read-only exports should remove the stock annotation editing control'
  );
  t.ok(
    readHtml.includes('var showEffects = !readOnly') &&
      readHtml.includes('var showAnnotations = !readOnly') &&
      readHtml.includes('if (!readOnly) {'),
    'read-only exports should suppress effect, annotation, and chart editing controls'
  );
  t.ok(
    readHtml.includes('var showCharts = readOnly ? charts.length > 0') &&
      readHtml.includes('isExport: readOnly'),
    'read-only exports should retain immutable chart rendering'
  );

  t.end();
});

test('exportUtils -> ExportHtml escapes script terminators in map info', t => {
  const html = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    info: {title: '</script><script>window.pwned=1;</script>'},
    mode: 'READ'
  });

  t.notOk(
    html.includes('<script>window.pwned'),
    'a map title should not be able to close the inline script'
  );
  t.ok(html.includes('\\u003c/script>'), 'should escape `<` in the serialized map info');

  t.end();
});

test('exportUtils -> ExportHtml safely serializes inline data', t => {
  const datasetValue = '</script><div data-kepler-export-test="dataset"></div>\u2028\u2029';
  const configValue = '</script><div data-kepler-export-test="config"></div>\u2028\u2029';
  const savedStyleType = '</script><div data-kepler-export-test="style-type"></div>\u2028\u2029';
  const mapboxApiAccessToken =
    '\'</script><div data-kepler-export-test="mapbox-token"></div>\u2028\u2029';
  const version = 'test"></script><div data-kepler-export-test="version"></div>';
  const datasets = [{data: {label: datasetValue}}];
  const config = {
    version: 'v1',
    config: {
      mapStyle: {styleType: savedStyleType},
      metadata: configValue
    }
  };
  const html = exportMapToHTML(
    {
      datasets,
      config,
      mapboxApiAccessToken,
      mode: 'READ'
    },
    version
  );

  const parseAssignment = pattern => {
    const match = html.match(pattern);
    t.ok(match, `exported html should include ${pattern}`);
    if (!match) {
      return undefined;
    }
    try {
      return JSON.parse(match[1]);
    } catch {
      return undefined;
    }
  };

  t.notOk(
    html.includes('</script><div data-kepler-export-test='),
    'inline values should not be able to close a script element or inject markup'
  );
  t.deepEqual(parseAssignment(/const datasets = (.+);/), datasets, 'datasets should round-trip');
  t.deepEqual(parseAssignment(/const config = (.+);/), config, 'config should round-trip');
  t.equal(
    parseAssignment(/const savedStyleType = (.+);/),
    savedStyleType,
    'saved style type should round-trip'
  );
  t.equal(
    parseAssignment(/window\.MAPBOX_TOKEN = (.+);/),
    mapboxApiAccessToken,
    'Mapbox token should round-trip'
  );
  t.ok(html.includes('\\u003c/script>'), 'inline JSON should escape opening angle brackets');
  t.ok(html.includes('\\u2028\\u2029'), 'inline JSON should escape JavaScript line terminators');

  t.end();
});

test('exportUtils -> ExportHtml preserves nullish dataset and config values', t => {
  const undefinedHtml = exportMapToHTML({
    datasets: undefined,
    config: undefined,
    mode: 'READ'
  });
  const nullHtml = exportMapToHTML({
    datasets: null,
    config: null,
    mode: 'READ'
  });

  t.ok(
    undefinedHtml.includes('const datasets = undefined;'),
    'missing datasets should remain undefined at runtime'
  );
  t.ok(
    undefinedHtml.includes('const config = undefined;'),
    'missing config should remain undefined at runtime'
  );
  t.ok(nullHtml.includes('const datasets = null;'), 'null datasets should remain null at runtime');
  t.ok(nullHtml.includes('const config = null;'), 'null config should remain null at runtime');

  t.end();
});

test('exportUtils -> ExportHtml preserves custom branding', t => {
  const branding = {
    appName: 'Atlas Lab',
    appWebsite: 'https://atlas.example.com/maps',
    appIcon: 'https://atlas.example.com/icon.svg',
    appNameColor: '#123456'
  };
  const html = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    mode: 'READ',
    ...branding
  });
  const brandingMatch = html.match(/const branding = (.+);/);

  t.ok(brandingMatch, 'exported html should define branding settings');
  t.deepEqual(
    JSON.parse(brandingMatch[1]),
    branding,
    'exported html should serialize the custom branding'
  );
  t.ok(
    html.includes('<title>Atlas Lab embedded map</title>'),
    'exported html should use the app name in the document title'
  );
  t.ok(
    html.includes('href: branding.appWebsite'),
    'the read-only logo should link to the app website'
  );
  t.ok(
    html.includes(
      'react.createElement("span", {style: {color: branding.appNameColor}}, branding.appName)'
    ),
    'the exported logo should render the app name using its selected color'
  );
  t.ok(
    html.includes('react.createElement(BrandLogo, {fixed: true})'),
    'a read-only export should render the branding badge'
  );
  t.ok(
    html.includes('src: branding.appIcon'),
    'the exported logo should render the normalized custom icon'
  );
  t.ok(
    html.includes('Object.assign({}, props, {logoComponent: BrandLogo})'),
    'editable exports should inject the same branding badge into the side panel'
  );
  t.ok(
    html.includes('!fixed && props && props.version') &&
      html.includes('className: "logo__version"'),
    'editable exports should preserve the side-panel version label'
  );
  t.ok(
    html.includes('appName: branding.appName') && html.includes('appWebsite: branding.appWebsite'),
    'the embedded component should receive the branding props'
  );

  t.end();
});

test('exportUtils -> ExportHtml normalizes branding websites', t => {
  const getBranding = appWebsite => {
    const html = exportMapToHTML({
      datasets: [],
      config: {version: 'v1', config: {}},
      mode: 'READ',
      appWebsite
    });
    const brandingMatch = html.match(/const branding = (.+);/);
    return JSON.parse(brandingMatch[1]);
  };

  t.equal(
    getBranding('  example.com/maps  ').appWebsite,
    'https://example.com/maps',
    'scheme-less websites should become absolute HTTPS URLs'
  );
  t.equal(
    getBranding('javascript:alert(1)').appWebsite,
    'http://kepler.gl/',
    'unsupported URL schemes should use the Kepler website'
  );
  t.equal(
    getBranding('   ').appWebsite,
    'http://kepler.gl/',
    'empty websites should use the Kepler website'
  );
  t.equal(
    getBranding('not a website').appWebsite,
    'http://kepler.gl/',
    'invalid websites should use the Kepler website'
  );

  t.end();
});

test('exportUtils -> ExportHtml uses default branding', t => {
  const html = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    mode: 'READ'
  });
  const brandingMatch = html.match(/const branding = (.+);/);

  t.ok(brandingMatch, 'exported html should define default branding settings');
  t.deepEqual(
    JSON.parse(brandingMatch[1]),
    {
      appName: 'kepler.gl',
      appWebsite: 'http://kepler.gl/',
      appIcon: null,
      appNameColor: '#1FBAD6'
    },
    'exported html should retain the Kepler defaults'
  );
  t.ok(
    html.includes('<title>kepler.gl embedded map</title>'),
    'the default document title should use the canonical app name'
  );

  t.end();
});

test('exportUtils -> ExportHtml safely serializes branding', t => {
  const appName = '</title><script>window.brandPwned=1;</script> & Map\u2028\u2029';
  const appWebsite =
    'https://example.com/?next=</script><script>window.websitePwned=1;</script>\u2028\u2029';
  const appIcon =
    'https://example.com/icon.svg?next=</script><script>window.iconPwned=1;</script>\u2028\u2029';
  const html = exportMapToHTML({
    datasets: [],
    config: {version: 'v1', config: {}},
    mode: 'READ',
    appName,
    appWebsite,
    appIcon,
    appNameColor: '</script><script>window.colorPwned=1</script>'
  });
  const brandingMatch = html.match(/const branding = (.+);/);

  t.notOk(
    html.includes('<script>window.brandPwned'),
    'the app name should not be able to close the title element'
  );
  t.notOk(
    html.includes('<script>window.websitePwned'),
    'the app website should not be able to close the inline script'
  );
  t.notOk(
    html.includes('<script>window.iconPwned'),
    'the app icon should not be able to close the inline script'
  );
  t.notOk(
    html.includes('<script>window.colorPwned'),
    'an invalid app name color should not be serialized'
  );
  t.ok(
    html.includes(
      '<title>&lt;/title&gt;&lt;script&gt;window.brandPwned=1;&lt;/script&gt; &amp; Map\u2028\u2029 embedded map</title>'
    ),
    'the app name should be escaped for the document title'
  );
  t.ok(html.includes('\\u003c/script>'), 'branding should escape `<` in inline scripts');
  t.ok(html.includes('\\u2028\\u2029'), 'branding should escape JavaScript line terminators');
  t.notOk(
    brandingMatch[1].includes('<'),
    'serialized branding should not contain literal opening angle brackets'
  );
  t.deepEqual(
    JSON.parse(brandingMatch[1]),
    {
      appName,
      appWebsite:
        'https://example.com/?next=%3C/script%3E%3Cscript%3Ewindow.websitePwned=1;%3C/script%3E',
      appIcon:
        'https://example.com/icon.svg?next=%3C/script%3E%3Cscript%3Ewindow.iconPwned=1;%3C/script%3E',
      appNameColor: '#1FBAD6'
    },
    'escaped branding should retain its normalized values at runtime'
  );

  t.end();
});

test('exportUtils -> resolveMapboxTokenForExport', t => {
  t.equal(
    resolveMapboxTokenForExport('   ', 'shared-token'),
    'shared-token',
    'whitespace-only user tokens should use the configured export token'
  );
  t.equal(
    resolveMapboxTokenForExport('  user-token  ', 'shared-token'),
    'user-token',
    'user tokens should be trimmed before export'
  );
  t.equal(
    resolveMapboxTokenForExport('', undefined),
    undefined,
    'missing user and export tokens should remain missing'
  );
  t.equal(
    resolveMapboxTokenForExport('', '   '),
    undefined,
    'whitespace-only configured export tokens should remain missing'
  );

  t.end();
});

test('exportUtils -> getScaleFromImageSize', t => {
  t.equal(
    getScaleFromImageSize(800, 600, 1400, 990),
    0.5714285714285714,
    'Should compute the right scale'
  );

  t.equal(
    getScaleFromImageSize(800, 600, 1400),
    1,
    'Should return 1 because we are not passing mapH'
  );

  t.equal(getScaleFromImageSize(800, 600, 1400, -1), 1, 'Should return 1 because mapH is negative');

  t.equal(getScaleFromImageSize(800, 600, 1400, 0), 1, 'Should return 1 because mapH is 0');

  t.end();
});

test('exportUtils -> calculateExportImageSize', t => {
  t.deepEqual(
    calculateExportImageSize({
      mapW: 1400,
      mapH: 990,
      ratio: EXPORT_IMG_RATIOS.SCREEN,
      resolution: RESOLUTIONS.ONE_X
    }),
    {zoomOffset: 0, scale: 1, imageW: 1400, imageH: 990},
    'Should calculate the correct export image size'
  );

  t.equal(
    calculateExportImageSize({
      mapW: -1,
      mapH: 990,
      ratio: EXPORT_IMG_RATIOS.SCREEN,
      resolution: RESOLUTIONS.ONE_X
    }),
    null,
    'Should return null because mapW is negative'
  );

  t.equal(
    calculateExportImageSize({
      mapW: 1440,
      mapH: -1,
      ratio: EXPORT_IMG_RATIOS.SCREEN,
      resolution: RESOLUTIONS.ONE_X
    }),
    null,
    'Should return null because mapH is negative'
  );

  t.deepEqual(
    calculateExportImageSize({
      mapW: 1440,
      mapH: 990,
      ratio: EXPORT_IMG_RATIOS.CUSTOM,
      resolution: RESOLUTIONS.ONE_X
    }),
    {zoomOffset: 0, scale: 1, imageW: 1440, imageH: 990},
    'Should return scale 1 for custom ratio (defaults to 1)'
  );

  t.deepEqual(
    calculateExportImageSize({
      mapW: 1440,
      mapH: 990,
      ratio: 'not-valid',
      resolution: RESOLUTIONS.ONE_X
    }),
    {zoomOffset: 0, scale: 1, imageW: 1440, imageH: 1080},
    'Should return a correct valid with a non valid ratio param'
  );

  t.deepEqual(
    calculateExportImageSize({
      mapW: 1440,
      mapH: 990,
      ratio: EXPORT_IMG_RATIOS.SCREEN,
      resolution: 'not-valid'
    }),
    {zoomOffset: 0, scale: 1, imageW: 1440, imageH: 990},
    'Should return a correct valid with a non valid resolution param'
  );

  // Test fixed resolution options
  t.deepEqual(
    calculateExportImageSize({
      mapW: 1440,
      mapH: 990,
      ratio: EXPORT_IMG_RATIOS.SCREEN,
      resolution: '1920x1080'
    }),
    {zoomOffset: 0, scale: 1, imageW: 1920, imageH: 1080},
    'Should return fixed resolution 1920x1080'
  );

  t.deepEqual(
    calculateExportImageSize({
      mapW: 1440,
      mapH: 990,
      ratio: EXPORT_IMG_RATIOS.SCREEN,
      resolution: '1280x720'
    }),
    {zoomOffset: 0, scale: 1, imageW: 1280, imageH: 720},
    'Should return fixed resolution 1280x720'
  );

  t.deepEqual(
    calculateExportImageSize({
      mapW: 1440,
      mapH: 990,
      ratio: EXPORT_IMG_RATIOS.SCREEN,
      resolution: '2560x1440'
    }),
    {zoomOffset: 0, scale: 1, imageW: 2560, imageH: 1440},
    'Should return fixed resolution 2560x1440'
  );

  t.end();
});

test('exportUtils -> isMSEdge', t => {
  t.equal(isMSEdge({}), false, 'Should return false because no navigator is defined');
  t.equal(
    isMSEdge({navigator: {}}),
    false,
    'Should return false because msSaveOrOpenBlob is not defined'
  );
  t.equal(
    isMSEdge({navigator: {msSaveOrOpenBlob: () => {}}}),
    true,
    'Should return true because both navigator and msSaveOrOpenBlob are defined'
  );
  t.end();
});

test('exportUtils -> exportToJsonString', t => {
  t.equal(exportToJsonString({test: 1}), '{"test":1}', 'Should convert object to string');
  t.end();
});

test('exportUtils -> omitLayerApiKeys', t => {
  const saved = {
    datasets: [
      {
        data: {
          id: 'tiles',
          metadata: {
            tile3dUrl: 'https://tile.googleapis.com/v1/3dtiles/root.json',
            tile3dAccessToken: 'secret-key',
            tile3dProvider: 'google'
          }
        }
      },
      {
        data: {
          id: 'points',
          metadata: {source: 'https://example.com/data.geojson'}
        }
      }
    ],
    config: {version: 'v1'}
  };

  const stripped = omitLayerApiKeys(saved);

  t.equal(
    stripped.datasets[0].data.metadata.tile3dAccessToken,
    undefined,
    'Should drop the tileset access token'
  );
  t.equal(
    stripped.datasets[0].data.metadata.tile3dUrl,
    saved.datasets[0].data.metadata.tile3dUrl,
    'Should keep the tileset URL'
  );
  t.equal(
    stripped.datasets[0].data.metadata.tile3dProvider,
    'google',
    'Should keep the tileset provider'
  );
  t.deepEqual(
    stripped.datasets[1].data.metadata,
    saved.datasets[1].data.metadata,
    'Should leave datasets without an API key unchanged'
  );
  t.equal(
    saved.datasets[0].data.metadata.tile3dAccessToken,
    'secret-key',
    'Should not mutate the original saved map'
  );
  t.deepEqual(
    omitLayerApiKeys({config: {}}),
    {config: {}},
    'Should return maps without datasets as-is'
  );

  t.end();
});

test('exportUtils -> getExportFileName', t => {
  t.equal(
    getExportFileName('', 'kepler.gl.json', 'json'),
    'kepler.gl.json',
    'empty name uses fallback'
  );
  t.equal(
    getExportFileName('census-2020', 'kepler.gl.json', 'json'),
    'census-2020.json',
    'appends format'
  );
  t.equal(
    getExportFileName('census-2020.json', 'kepler.gl.json', 'json'),
    'census-2020.json',
    'strips a matching extension before adding it again'
  );
  t.equal(
    getExportFileName('census-2020.html', 'kepler.gl.html', 'html'),
    'census-2020.html',
    'strips html extension typed by the user'
  );
  t.equal(
    getExportFileName('bad/name:file', 'kepler.gl.png', 'png'),
    'bad-name-file.png',
    'replaces illegal filename characters'
  );
  t.equal(getExportFileNameBase('', 'kepler.gl'), 'kepler.gl', 'base fallback is unchanged');
  t.end();
});
