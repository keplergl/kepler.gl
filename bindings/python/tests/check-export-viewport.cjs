// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// Both exporters emit a standalone bootstrap. Exercise it without loading its CDN bundles.
const assert = require('node:assert/strict');
const {runInNewContext} = require('node:vm');

function checkExportViewport(html, fixedHeight, {redux, keplerGl, onMapMount, clock} = {}) {
  const host = {clientWidth: 960, clientHeight: fixedHeight ?? 540};
  const dimensions = [];
  let notifyResize;
  const noop = () => {};
  let store;
  function Provider(props) {
    store = props.store;
    return props.children[0];
  }
  function MapComponent(props) {
    if (dimensions.length === 0) onMapMount?.(props, store);
    dimensions.push([props.width, props.height]);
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
    ReactRedux: {Provider},
    Redux: {
      combineReducers: noop,
      applyMiddleware: noop,
      compose: noop,
      createStore: () => ({dispatch: noop}),
      legacy_createStore: noop,
      ...redux
    },
    KeplerGl: {
      KeplerGl: MapComponent,
      INITIAL_UI_STATE: {},
      keplerGlReducer: {initialState: noop},
      enhanceReduxMiddleware: middleware => middleware,
      KeplerGlSchema: {load: () => ({})},
      registerEntry: noop,
      addDataToMap: noop,
      ...keplerGl
    },
    document: {getElementById: id => (id === 'app' ? host : null)},
    performance: clock ? {now: () => clock.now} : performance,
    window: {innerWidth: 800, innerHeight: 600, setTimeout: clock?.setTimeout ?? noop},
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
