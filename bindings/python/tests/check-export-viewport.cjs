// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Both exporters emit a standalone bootstrap. Exercise it without loading its CDN bundles.
const assert = require('node:assert/strict');
const {runInNewContext} = require('node:vm');

function checkExportViewport(html, fixedHeight) {
  const host = {clientWidth: 960, clientHeight: fixedHeight ?? 540};
  const dimensions = [];
  let notifyResize;
  const noop = () => {};
  function MapComponent({width, height}) {
    dimensions.push([width, height]);
    return null;
  }
  function render(element) {
    if (!element || typeof element !== 'object') return;
    if (typeof element.type === 'function') {
      render(element.type(element.props));
    } else {
      element.props.children.forEach(render);
    }
  }
  const React = {
    createElement: (type, props, ...children) => ({type, props: {...props, children}}),
    useEffect: noop
  };
  const script = html.match(/<script type="text\/kepler-bootstrap">([\s\S]*?)<\/script>/)[1];

  runInNewContext(script, {
    MAPBOX_TOKEN: 'test',
    React,
    ReactDOM: {createRoot: () => ({render})},
    ReactRedux: {Provider: 'provider'},
    Redux: {
      combineReducers: noop,
      applyMiddleware: noop,
      compose: noop,
      createStore: noop,
      legacy_createStore: noop
    },
    KeplerGl: {
      KeplerGl: MapComponent,
      INITIAL_UI_STATE: {},
      keplerGlReducer: {initialState: noop},
      enhanceReduxMiddleware: middleware => middleware,
      KeplerGlSchema: {load: noop}
    },
    document: {getElementById: id => (id === 'app' ? host : null)},
    window: {innerWidth: 800, innerHeight: 600, setTimeout: noop},
    ResizeObserver: class {
      constructor(callback) {
        notifyResize = callback;
      }
      observe(target) {
        assert.equal(target, host);
      }
    }
  });

  assert.deepEqual(dimensions, [[960, fixedHeight ?? 540]], 'first map render should fill the host');
  host.clientWidth = 1200;
  host.clientHeight = fixedHeight ?? 700;
  notifyResize();
  assert.deepEqual(dimensions.at(-1), [1200, fixedHeight ?? 700], 'map should follow a host resize');
}

module.exports = checkExportViewport;

if (require.main === module) {
  const fixedHeight = process.argv[2] && Number(process.argv[2]);
  checkExportViewport(require('node:fs').readFileSync(0, 'utf8'), fixedHeight);
}
