// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  EXPORT_HTML_MAP_MODES,
  KEPLER_GL_NAME,
  KEPLER_GL_VERSION,
  KEPLER_GL_WEBSITE
} from '@kepler.gl/constants';
import {optionalMapInfo} from './map-info-utils';

// React (and react-dom) no longer publish UMD builds starting with v19, so the
// exported map loads React and the other UMD peer dependencies as ES modules
// from an ESM CDN (esm.sh) via an import map, and exposes them on `window` as
// the globals (React, ReactDOM, Redux, ReactRedux, styled) that the kepler.gl
// UMD bundle and the inline scripts below expect.
// See: https://react.dev/blog/2024/04/25/react-19-upgrade-guide#umd-builds-removed
const REACT_VERSION = '19.1.0';
const REACT_DOM_VERSION = '19.1.0';
const REDUX_VERSION = '5.0.1';
const REACT_REDUX_VERSION = '9.3.0';
const STYLED_COMPONENTS_VERSION = '6.1.19';
// es-module-shims lets the exported map keep working as a standalone file://
// document (native ES modules/import maps are blocked under the file:// origin).
const ES_MODULE_SHIMS_VERSION = '2.8.1';
const DEFAULT_APP_NAME_COLOR = '#1FBAD6';

/** Escape serialized JSON for interpolation into an inline `<script>`. */
function escapeScriptJSON(serialized: string): string {
  return serialized
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Serialize a value for interpolation into an inline `<script>`. A literal `</script>`
 * anywhere in the data would close the script element early, and U+2028/U+2029 are
 * line terminators in JavaScript but legal inside a JSON string.
 */
function toScriptJSON(value: unknown): string {
  return escapeScriptJSON(JSON.stringify(value ?? null));
}

/** Preserve the legacy `undefined` runtime value for optional public arguments. */
function toScriptJSONOrUndefined(value: unknown): string {
  const serialized = JSON.stringify(value);
  return serialized === undefined ? 'undefined' : escapeScriptJSON(serialized);
}

/** Escape text interpolated directly into HTML markup. */
function escapeHTML(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Resolve user-entered branding links to an absolute HTTP(S) URL. */
function normalizeHTTPURL(value: unknown, fallback: string | null): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return fallback;
  }

  const trimmedValue = value.trim();
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmedValue);
  if (hasScheme && !/^https?:/i.test(trimmedValue)) {
    return fallback;
  }

  const absoluteValue = /^https?:/i.test(trimmedValue)
    ? trimmedValue
    : trimmedValue.startsWith('//')
    ? `https:${trimmedValue}`
    : `https://${trimmedValue}`;

  try {
    const url = new URL(absoluteValue);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : fallback;
  } catch {
    return fallback;
  }
}

function normalizeAppWebsite(value: unknown): string {
  return normalizeHTTPURL(value, KEPLER_GL_WEBSITE) || KEPLER_GL_WEBSITE;
}

function normalizeAppIcon(value: unknown): string | null {
  return normalizeHTTPURL(value, null);
}

function normalizeAppNameColor(value: unknown): string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : DEFAULT_APP_NAME_COLOR;
}

/**
 * This method is used to create an html file which will inlcude kepler and map data
 * @param {Object} options Object that collects all necessary data to  create the html file
 * @param {string} options.mapboxApiAccessToken Mapbox token used to fetch mapbox tiles
 * @param {Array<Object>} options.datasets Data to include in the map
 * @param {Object} options.config this object will contain the full kepler.gl instance configuration {mapState, mapStyle, visState}
 * @param {Object} [options.info] map title and description
 * @param {string} [options.appName] application name used by the exported map
 * @param {string} [options.appWebsite] application website linked by the exported map
 * @param {string} [options.appIcon] application icon URL used by the exported map
 * @param {string} [options.appNameColor] application name color used by the exported map
 * @param {string} version which version of Kepler.gl to load.
 */
export const exportMapToHTML = (options, version = KEPLER_GL_VERSION) => {
  const appName =
    typeof options.appName === 'string' && options.appName ? options.appName : KEPLER_GL_NAME;
  const appWebsite = normalizeAppWebsite(options.appWebsite);
  const appIcon = normalizeAppIcon(options.appIcon);
  const appNameColor = normalizeAppNameColor(options.appNameColor);
  const branding = {appName, appWebsite, appIcon, appNameColor};
  const mapboxApiAccessToken = options.mapboxApiAccessToken || 'PROVIDE_MAPBOX_TOKEN';
  const saved = options.config?.config?.visState;
  const terrainKeys = ['surface', 'hillshade', 'enableWaterLevel'];
  const readoutTypes = ['aggregate', 'layer', 'progress', 'range', 'count'];
  const bounds = ['rangeMin', 'rangeMax'];
  const checkFeatures =
    (Array.isArray(saved?.layers) &&
      saved.layers.some(layer => {
        const vis = layer?.config?.visConfig;
        return (
          layer?.type === 'hexagonId' &&
          (layer.visualChannels?.elevationOffsetField?.name ||
            vis?.hillshadeField ||
            ['shadedRelief', ...terrainKeys].some(key => vis?.[key] === true))
        );
      })) ||
    (Array.isArray(saved?.annotations) &&
      saved.annotations.some(a =>
        readoutTypes.includes((a?.presentationReadout ?? a?.geographicReadout ?? a?.readout)?.type)
      )) ||
    (Array.isArray(saved?.filters) &&
      saved.filters.some(f => bounds.some(key => f?.propertyTransitions?.[key]?.length)));
  // The UMD build emits only this script: kepler.gl styles are injected at runtime by
  // styled-components, so there is no `umd/keplergl.min.css` to link.
  const keplerScriptUrl = `https://unpkg.com/kepler.gl@${version}/umd/keplergl.min.js`;

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8"/>
        <title>${escapeHTML(appName)} embedded map</title>

        <!--Uber Font-->
        <link rel="stylesheet" href="https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/uber-fonts/4.0.0/superfine.css">

        <!--MapBox css-->
        <link href="https://api.tiles.mapbox.com/mapbox-gl-js/v1.1.1/mapbox-gl.css" rel="stylesheet">
        <link href="https://unpkg.com/maplibre-gl@^3/dist/maplibre-gl.css" rel="stylesheet">

        <!-— facebook open graph tags -->
        <meta property="og:url" content="http://kepler.gl/" />
        <meta property="og:title" content="Large-scale WebGL-powered Geospatial Data Visualization Tool" />
        <meta property="og:description" content="Kepler.gl is a powerful web-based geospatial data analysis tool. Built on a high performance rendering engine and designed for large-scale data sets." />
        <meta property="og:site_name" content="kepler.gl" />
        <meta property="og:image" content="https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/kepler.gl-meta-tag.png" />
        <meta property="og:image:type" content="image/png" />
        <meta property="og:image:width" content="800" />
        <meta property="og:image:height" content="800" />

        <!-— twitter card tags -->
        <meta name="twitter:card" content="summary_large_image">
        <meta name="twitter:site" content="@openjsf">
        <meta name="twitter:creator" content="@openjsf">
        <meta name="twitter:title" content="Large-scale WebGL-powered Geospatial Data Visualization Tool">
        <meta name="twitter:description" content="Kepler.gl is a powerful web-based geospatial data analysis tool. Built on a high performance rendering engine and designed for large-scale data sets.">
        <meta name="twitter:image" content="https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/kepler.gl-meta-tag.png" />

        <!--
          Load React/Redux and the other UMD peer dependencies as ES modules.
          React >= 19 no longer ships UMD builds, so we pull everything from an
          ESM CDN (esm.sh) and re-expose them on window as the globals that the
          kepler.gl UMD bundle (and the inline scripts below) expect.

          IMPORTANT: this file must keep working as a standalone file, i.e. opened
          directly from disk via the file:// protocol. Native ES module scripts
          are always fetched with CORS semantics and a file:// document has an
          opaque (null) origin, so the browser refuses to load native modules or
          import maps locally. To keep the standalone-file behaviour we run
          es-module-shims in "shim mode" (importmap-shim / module-shim tags): it
          is a classic script (loads fine from file://) that resolves the import
          map and executes the modules as blob: URLs, sidestepping that
          restriction. The import map pins a single React instance and uses
          external= so react-redux / styled-components reuse it (otherwise React
          hooks break).
        -->
        <script>
          // Trigger es-module-shims "shim mode" so it always parses the
          // importmap-shim / module-shim tags below instead of deferring to the
          // native loader (which fails under file://).
          window.esmsInitOptions = {shimMode: true};
        </script>
        <script>
          // Replace the loading overlay with an error message.
          // Safe to call at any time — once React has mounted and removed
          // #kepler-load-screen this becomes a no-op.
          window._keplerShowLoadError = function(msg) {
            var loadScreen = document.getElementById('kepler-load-screen');
            if (!loadScreen) return;
            var spinner = loadScreen.querySelector('.kepler-spinner');
            var label = loadScreen.querySelector('.kepler-load-label');
            if (spinner) spinner.style.display = 'none';
            if (label) label.style.display = 'none';
            var errEl = document.createElement('div');
            errEl.className = 'kepler-load-error';
            errEl.textContent = msg || 'Failed to load the map. Check your internet connection and reload the page.';
            loadScreen.appendChild(errEl);
          };
          // Catch unhandled promise rejections (e.g. ES module imports failing
          // inside the module-shim script before loadScript is ever called).
          window.addEventListener('unhandledrejection', function(event) {
            console.error('kepler.gl: unhandled rejection during map load', event.reason);
            window._keplerShowLoadError('Failed to load the map. Check your internet connection and reload the page.');
          });
        </script>
        <script src="https://unpkg.com/es-module-shims@${ES_MODULE_SHIMS_VERSION}/dist/es-module-shims.js" crossorigin="anonymous"></script>
        
        <script type="importmap-shim">
          {
            "imports": {
              "react": "https://esm.sh/react@${REACT_VERSION}",
              "react/jsx-runtime": "https://esm.sh/react@${REACT_VERSION}/jsx-runtime",
              "react-dom": "https://esm.sh/react-dom@${REACT_DOM_VERSION}?external=react",
              "react-dom/client": "https://esm.sh/react-dom@${REACT_DOM_VERSION}/client?external=react",
              "redux": "https://esm.sh/redux@${REDUX_VERSION}",
              "react-redux": "https://esm.sh/react-redux@${REACT_REDUX_VERSION}?external=react,react-dom,redux",
              "styled-components": "https://esm.sh/styled-components@${STYLED_COMPONENTS_VERSION}?external=react,react-dom"
            }
          }
        </script>

        <!--
          Expose the ES modules as globals for the UMD kepler.gl bundle, then load
          the kepler.gl UMD script and the app bootstrap script only after those
          globals are available. The kepler.gl UMD bundle is a classic script
          (which loads fine from file://), so it is injected dynamically here once
          the globals are in place to guarantee the correct ordering.
        -->
        <script type="module-shim">
          import * as React from 'react';
          import * as ReactDOM from 'react-dom';
          import * as ReactDOMClient from 'react-dom/client';
          import * as Redux from 'redux';
          import * as ReactRedux from 'react-redux';
          import * as StyledComponents from 'styled-components';

          // esm.sh namespaces expose the module's default export under .default.
          // Normalize so the globals match the shape the React 18 UMD builds had:
          // - React / Redux / ReactRedux keep their full namespace (named exports).
          // - ReactDOM merges the classic + client entry so both createPortal and
          //   createRoot are available (createRoot moved to react-dom/client in v19).
          // - styled-components' global must be the callable default (styled) with
          //   its named exports (ThemeProvider, withTheme, css, keyframes, ...)
          //   attached, since the kepler.gl bundle relies on both.
          window.React = React.default || React;
          window.ReactDOM = Object.assign({}, ReactDOM.default || ReactDOM, ReactDOMClient);
          window.Redux = Redux.default || Redux;
          window.ReactRedux = ReactRedux.default || ReactRedux;
          window.styled = Object.assign(StyledComponents.default, StyledComponents);

          function loadScript(src) {
            return new Promise(function(resolve, reject) {
              var script = document.createElement('script');
              script.src = src;
              script.crossOrigin = 'anonymous';
              script.onload = resolve;
              script.onerror = reject;
              document.head.appendChild(script);
            });
          }

          // Load the kepler.gl UMD bundle after the globals are in place, then run
          // the app bootstrap scripts (marked as type="text/kepler-bootstrap").
          loadScript(${toScriptJSON(keplerScriptUrl)})
            .then(function() {
              var bootstraps = document.querySelectorAll('script[type="text/kepler-bootstrap"]');
              bootstraps.forEach(function(node) {
                var script = document.createElement('script');
                script.text = node.textContent;
                document.body.appendChild(script);
              });
            })
            .catch(function(error) {
              console.error('kepler.gl: failed to load UMD bundle', error);
              window._keplerShowLoadError('Failed to load the map bundle. Check your internet connection and reload the page.');
            });
        </script>
        <style type="text/css">
          body {margin: 0; padding: 0; overflow: hidden;}
          #app {position: fixed; inset: 0;}
          #kepler-load-screen {
            position: fixed;
            top: 0; left: 0;
            width: 100%; height: 100%;
            background: #29323c;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 20px;
            z-index: 9999;
            font-family: ff-clan-web-pro, 'Helvetica Neue', Helvetica, sans-serif;
            color: #a0a7b4;
          }
          #kepler-load-screen .kepler-spinner {
            width: 48px; height: 48px;
            border: 4px solid rgba(255,255,255,0.08);
            border-top-color: #1fbad6;
            border-radius: 50%;
            animation: kepler-spin 0.8s linear infinite;
          }
          #kepler-load-screen .kepler-load-label {
            font-size: 13px;
            letter-spacing: 0.5px;
          }
          #kepler-load-screen .kepler-load-error {
            font-size: 13px;
            color: #f05e45;
            max-width: 360px;
            text-align: center;
            line-height: 1.5;
          }
          @keyframes kepler-spin { to { transform: rotate(360deg); } }
        </style>

        <!--MapBox token-->
        <!--
          SECURITY NOTE: Your Mapbox access token is embedded below in plain text.
          Anyone with access to this HTML file can see and use this token.
          Consider using a scoped token with URL restrictions to limit misuse.
          See: https://docs.mapbox.com/accounts/guides/tokens/#url-restrictions
        -->
        <script>
          /**
           * Provide your MapBox Token
           **/
          window.MAPBOX_TOKEN = ${toScriptJSON(mapboxApiAccessToken)};
          window.WARNING_MESSAGE = 'No Mapbox token provided. Mapbox basemaps will not be available. To enable them, edit this file and set MAPBOX_TOKEN to your Mapbox access key.';
        </script>
      </head>
      <body>
        <!-- We will put our React component inside this div. -->
        <div id="app">
          <div id="kepler-load-screen">
            <div class="kepler-spinner"></div>
            <div class="kepler-load-label">Loading map…</div>
          </div>
        </div>

        <!--
          Load our React component. This script is not executed inline: it is run
          by the module shim in <head> once the kepler.gl UMD bundle (and its
          global peer dependencies) have finished loading.
        -->
        <script type="text/kepler-bootstrap">
          /* Validate Mapbox Token */
          if ((MAPBOX_TOKEN || '') === '' || MAPBOX_TOKEN === 'PROVIDE_MAPBOX_TOKEN') {
            console.warn('[kepler.gl]', WARNING_MESSAGE);
          }

          const branding = ${toScriptJSON(branding)};

          /** STORE **/
          // Pre-seed styleType so the correct basemap fetch starts on the very
          // first render, avoiding a flash of the default dark basemap.
          // options.config has the versioned envelope shape: { version, config: { mapStyle, ... } }
          const savedStyleType = ${toScriptJSON(
            options.config?.config?.mapStyle?.styleType ?? null
          )};

          const reducers = (function createReducers(redux, keplerGl, styleType) {
            return redux.combineReducers({
              // mount keplerGl reducer
              keplerGl: keplerGl.keplerGlReducer.initialState({
                uiState: {
                  readOnly: ${options.mode === EXPORT_HTML_MAP_MODES.READ},
                  currentModal: null,
                  exportMap: Object.assign({}, keplerGl.INITIAL_UI_STATE.exportMap, branding)
                },
                ...(styleType ? {mapStyle: {styleType}} : {})
              })
            });
          }(Redux, KeplerGl, savedStyleType));

          const middleWares = (function createMiddlewares(keplerGl) {
            // The mount-time style load can share the request started by addDataToMap.
            // Give the basemap time to recover even when preparing the saved map took a while.
            let styleToRetry = savedStyleType || keplerGl.DEFAULT_BASE_MAP_STYLE;
            let retryScheduled = false;
            const retryInitialBasemap = ({dispatch, getState}) => next => action => {
              const result = next(action);
              if (!styleToRetry) return result;

              const mapStyle = getState().keplerGl.map?.mapStyle;
              if (mapStyle?.styleType !== styleToRetry || mapStyle.mapStyles[styleToRetry]?.style) {
                styleToRetry = null;
              } else if (
                !retryScheduled &&
                action.type === keplerGl.ActionTypes.LOAD_MAP_STYLE_ERR &&
                keplerGl.unwrap(action).payload.ids.includes(styleToRetry)
              ) {
                retryScheduled = true;
                window.setTimeout(() => {
                  // A different selection or a successful load clears styleToRetry above.
                  const id = styleToRetry;
                  styleToRetry = null;
                  if (id && !getState().keplerGl.map.mapStyle.isLoading[id]) {
                    dispatch(keplerGl.mapStyleChange(id));
                  }
                }, 500);
              }
              return result;
            };
            return keplerGl.enhanceReduxMiddleware([retryInitialBasemap]);
          }(KeplerGl));

          const enhancers = (function craeteEnhancers(redux, middles) {
            return redux.applyMiddleware(...middles);
          }(Redux, middleWares));

          const store = (function createStore(redux, enhancers) {
            return redux.createStore(
              reducers,
              {},
              redux.compose(enhancers)
            );
          }(Redux, enhancers));
          /** END STORE **/

          /** COMPONENTS **/
          var BrandLogo = (function createBrandLogo(react, branding) {
            return function BrandLogo(props) {
              var fixed = Boolean(props && props.fixed);
              var icon = branding.appIcon
                ? react.createElement("img", {
                    src: branding.appIcon,
                    alt: "",
                    "aria-hidden": true,
                    style: {width: "22px", height: "15px", objectFit: "contain"}
                  })
                : react.createElement(
                    "svg",
                    {width: "22px", height: "15px", viewBox: "0 0 22 15", "aria-hidden": true},
                    react.createElement(
                      "g",
                      {transform: "translate(11, -3) rotate(45.000000)"},
                      react.createElement("rect", {fill: "#535C6C", x: "0", y: "5", width: "10", height: "10"}),
                      react.createElement("rect", {fill: "#1FBAD6", x: "5", y: "0", width: "10", height: "10"})
                    )
                  );

              return react.createElement(
                "div",
                {
                  className: fixed ? "logo-container" : "side-panel-logo",
                  style: fixed
                    ? {position: "fixed", zIndex: 10000, padding: "4px", display: "flex", alignItems: "center"}
                    : {display: "flex", alignItems: "flex-start"}
                },
                react.createElement(
                  "div",
                  {style: {marginTop: fixed ? 0 : "3px"}},
                  icon
                ),
                react.createElement(
                  "div",
                  {className: "logo__title", style: {marginLeft: "6px"}},
                  react.createElement(
                    "a",
                    {
                      className: "kepler_gl__logo logo__link",
                      href: branding.appWebsite,
                      target: "_blank",
                      rel: "noopener noreferrer",
                      style: {
                        color: branding.appNameColor,
                        fontFamily: "ff-clan-web-pro, 'Helvetica Neue', Helvetica, sans-serif",
                        fontSize: "14px",
                        fontWeight: 600,
                        letterSpacing: "1.17px",
                        textDecoration: "none"
                      }
                    },
                    react.createElement("span", {style: {color: branding.appNameColor}}, branding.appName)
                  ),
                  !fixed && props && props.version
                    ? react.createElement(
                        "div",
                        {
                          className: "logo__version",
                          style: {fontSize: "10px", color: "#a0a7b4", letterSpacing: "0.83px", lineHeight: "14px"}
                        },
                        props.version
                      )
                    : null
                )
              );
            };
          }(React, branding));

          /** Custom map control factory to restore export editing and chart display. **/
          var CustomMapControlFactory = (function createCustomMapControl(react, keplerGl) {
            var EffectControlFactory = keplerGl.EffectControlFactory;
            var EffectManagerFactory = keplerGl.EffectManagerFactory;
            var AnnotationControlFactory = keplerGl.AnnotationControlFactory;
            var AnnotationManagerFactory = keplerGl.AnnotationManagerFactory;
            var ChartControlFactory = keplerGl.ChartControlFactory;
            var ChartManagerFactory = keplerGl.ChartManagerFactory;
            var MapControlFactory = keplerGl.MapControlFactory;

            if (
              !EffectControlFactory ||
              !EffectManagerFactory ||
              !AnnotationControlFactory ||
              !AnnotationManagerFactory ||
              !ChartControlFactory ||
              !ChartManagerFactory ||
              !MapControlFactory
            ) {
              console.warn('kepler.gl: Export control factories not available, skipping control injection');
              return null;
            }

            function ExportMapControlFactory(
              EffectControl,
              EffectManager,
              AnnotationControl,
              AnnotationManager,
              ChartControl,
              ChartManager
            ) {
              var args = Array.prototype.slice.call(arguments, 6);
              var MapControl = MapControlFactory.apply(null, args);
              var defaultActionComponents = MapControl.defaultActionComponents || [];

              var ExportMapControl = function ExportMapControl(props) {
                var readOnly = Boolean(props.readOnly);
                var mapControls = props.mapControls || {};
                var charts = props.charts || [];
                var actionComponents = defaultActionComponents.filter(function(ActionComponent) {
                  return !readOnly || ActionComponent !== AnnotationControl;
                });
                if (!readOnly) {
                  actionComponents = actionComponents.concat([ChartControl, EffectControl]);
                }
                var showEffects = !readOnly && Boolean(mapControls.effect && mapControls.effect.active);
                var showAnnotations = !readOnly && Boolean(mapControls.annotation && mapControls.annotation.active);
                var showChartPanel = !readOnly && Boolean(mapControls.chart && mapControls.chart.active);
                var hasPinnedCharts = charts.some(function(chart) { return chart.pinned !== false; });
                var showCharts = readOnly ? charts.length > 0 : showChartPanel || hasPinnedCharts;
                var rightPanelVisible = showEffects || showAnnotations || showCharts;
                return react.createElement(
                  'div',
                  {style: {
                    position: 'absolute',
                    display: 'flex',
                    top: (props.top || 0) + 'px',
                    right: 0,
                    zIndex: 1,
                    maxHeight: '100%',
                    pointerEvents: 'none'
                  }},
                  react.createElement(
                    'div',
                    {style: {position: 'relative', pointerEvents: 'all'}},
                    react.createElement(MapControl, Object.assign({}, props, {top: 0, actionComponents: actionComponents}))
                  ),
                  rightPanelVisible
                    ? react.createElement('div', {
                        style: {
                          maxHeight: '100%',
                          overflow: 'hidden',
                          display: 'flex',
                          flexDirection: 'column',
                          pointerEvents: 'all',
                          marginTop: '10px'
                        }
                      },
                      showAnnotations ? react.createElement(AnnotationManager, null) : null,
                      showCharts ? react.createElement(ChartManager, {
                        panelActive: showChartPanel,
                        isExport: readOnly
                      }) : null,
                      showEffects ? react.createElement(EffectManager, null) : null
                      )
                    : null
                );
              };

              return ExportMapControl;
            }
            ExportMapControlFactory.deps = [
              EffectControlFactory,
              EffectManagerFactory,
              AnnotationControlFactory,
              AnnotationManagerFactory,
              ChartControlFactory,
              ChartManagerFactory
            ].concat(MapControlFactory.deps);

            return [MapControlFactory, ExportMapControlFactory];
          }(React, KeplerGl));

          var CustomPanelHeaderFactory = (function createCustomPanelHeader(react, keplerGl, BrandLogo) {
            var PanelHeaderFactory = keplerGl.PanelHeaderFactory;
            if (!PanelHeaderFactory) {
              console.warn('kepler.gl: Panel header factory not available, skipping branding injection');
              return null;
            }

            function ExportPanelHeaderFactory() {
              var PanelHeader = PanelHeaderFactory.apply(null, arguments);
              return function ExportPanelHeader(props) {
                return react.createElement(
                  PanelHeader,
                  Object.assign({}, props, {logoComponent: BrandLogo})
                );
              };
            }
            ExportPanelHeaderFactory.deps = PanelHeaderFactory.deps;
            return [PanelHeaderFactory, ExportPanelHeaderFactory];
          }(React, KeplerGl, BrandLogo));

          var CustomFactories = [CustomMapControlFactory, CustomPanelHeaderFactory].filter(Boolean);
          var KeplerGlComponent = CustomFactories.length
            ? KeplerGl.injectComponents(CustomFactories)
            : KeplerGl.KeplerGl;

          var KeplerElement = (function makeKeplerElement(react, keplerGl, mapboxToken, branding, BrandLogo) {
            // Deck can draw at the canvas's intrinsic 300 x 150 size before its first resize.
            // Wait for each map's CSS dimensions so the browser never stretches that frame.
            const sizedDecks = new WeakSet();
            const deckGlProps = {
              layerFilter: function({layer}) {
                const deck = layer.context.deck;
                if (!deck || sizedDecks.has(deck)) return true;
                const canvas = deck.getCanvas();
                if (canvas?.clientWidth === undefined) return true;
                const {clientWidth, clientHeight} = canvas;
                if (!clientWidth || !clientHeight) return false;
                const fitsCanvas = (width, height) => {
                  // Client dimensions round fractional CSS pixels, e.g. in a split view.
                  const matches = (w, h) => w > 0 && h > 0 &&
                    Math.abs(width - w) <= 1 && Math.abs(height - h) <= 1;
                  if (matches(clientWidth, clientHeight)) return true;
                  // ResizeObserver reports the content box in inline/block order.
                  const style = canvas.ownerDocument.defaultView.getComputedStyle(canvas);
                  const w = clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
                  const h = clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
                  return matches(w, h) || (/^(vertical|sideways)-/.test(style.writingMode) && matches(h, w));
                };
                if (!fitsCanvas(deck.width, deck.height)) return false;
                // Older Deck can report a ready viewport before its intrinsic buffer resizes.
                if (canvas.width === 300 && canvas.height === 150) {
                  const size = deck.device?.canvasContext?.getCSSSize?.();
                  if (size && !fitsCanvas(...size)) return false;
                }
                sizedDecks.add(deck);
                return true;
              }
            };
            return function App(dimensions) {
              // Remove the loading overlay after the first render is painted.
              // useEffect fires post-commit, so this is safe under React 19's
              // concurrent renderer — the map is visible before the overlay goes away.
              react.useEffect(function removeLoadScreen() {
                var loadScreen = document.getElementById('kepler-load-screen');
                if (loadScreen) loadScreen.remove();
              }, []);
              return react.createElement(
                'div',
                {style: {position: 'absolute', left: 0, width: '100%', height: '100%'}},
                ${
                  options.mode === EXPORT_HTML_MAP_MODES.READ
                    ? 'react.createElement(BrandLogo, {fixed: true}),'
                    : ''
                }
                react.createElement(KeplerGlComponent, {
                  mapboxApiAccessToken: mapboxToken,
                  id: "map",
                  mint: false,
                  deckGlProps,
                  width: dimensions.width,
                  height: dimensions.height,
                  appName: branding.appName,
                  appWebsite: branding.appWebsite
                })
              )
            }
          }(React, KeplerGl, MAPBOX_TOKEN, branding, BrandLogo));

          /**
           * Customize map.
           * In the following section you can use the store object to dispatch Kepler.gl actions
           * to add new data and customize behavior
           */
          (function customize(keplerGl, store) {
            const datasets = ${toScriptJSONOrUndefined(options.datasets)};
            const config = ${toScriptJSONOrUndefined(options.config)};
            const info = ${toScriptJSON(optionalMapInfo(options.info) ?? null)};

            const loadedData = keplerGl.KeplerGlSchema.load(
              datasets,
              config
            );

            // Register before loading data so the first render sees the saved camera.
            // The component reuses this entry with mint: false.
            store.dispatch(keplerGl.registerEntry({id: "map", mapboxApiAccessToken: MAPBOX_TOKEN}));
            store.dispatch(
              keplerGl.addDataToMap({
                datasets: loadedData.datasets,
                config: loadedData.config,
                info,
                options: {centerMap: false}
              })
            );
${
  checkFeatures
    ? `
            // Compare the requested capabilities with the restored map. A local
            // development build can share a version string with an older CDN build.
            (function checkMapFeatures(saved, current) {
              if (!saved || !current) return;
              // addDataToMap commits tables asynchronously. Wait for the initial
              // load before comparing layers and filters, then stop observing edits.
              const ids = (Array.isArray(datasets) ? datasets : []).map(d => d?.data?.id).filter(Boolean);
              const ready = state => ids.every(id => Object.prototype.hasOwnProperty.call(state?.datasets || {}, id));
              if (!ready(current)) {
                const unsubscribe = store.subscribe(() => {
                  const state = store.getState().keplerGl.map?.visState;
                  if (!ready(state)) return;
                  unsubscribe();
                  checkMapFeatures(saved, state);
                });
                return;
              }
              const missingTerrain = (saved.layers || []).some(function(layer) {
                if (layer?.type !== 'hexagonId') return false;
                const requested = layer.config?.visConfig;
                const loaded = (current.layers || []).find(item => item.id === layer.id);
                const offset = layer.visualChannels?.elevationOffsetField?.name;
                if (offset && loaded?.config?.elevationOffsetField?.name !== offset) return true;
                if (requested?.hillshadeField && (!loaded?.visConfigSettings?.hillshadeField ||
                    loaded.config?.visConfig?.hillshadeField !== requested.hillshadeField)) return true;
                const active = key => loaded?.visConfigSettings?.[key] && loaded.config?.visConfig?.[key] === true;
                if (requested?.shadedRelief && !(loaded?.visConfigSettings?.waterLevel && loaded.config?.visConfig?.shadedRelief) && !active('enableWaterLevel')) return true;
                return ${JSON.stringify(
                  terrainKeys
                )}.some(key => requested?.[key] === true && !active(key));
              });
              const missingReadout = (saved.annotations || []).some(function(annotation) {
                const requested = annotation?.presentationReadout ?? annotation?.geographicReadout ?? annotation?.readout;
                if (!${JSON.stringify(readoutTypes)}.includes(requested?.type)) return false;
                const loaded = (current.annotations || []).find(item => item.id === annotation.id)?.readout;
                return !loaded || Object.keys(requested).some(key => loaded[key] !== requested[key]);
              });
              const missingRange = (saved.filters || []).some(function(filter) {
                const loaded = (current.filters || []).find(item => item.id === filter?.id);
                return ${JSON.stringify(bounds)}.some(key =>
                  (filter?.propertyTransitions?.[key] || []).some(block =>
                    !loaded?.propertyTransitions?.[key]?.some(item => item.id === block.id)
                  )
                );
              });
              if (!missingTerrain && !missingReadout && !missingRange) return;

              const notice = document.createElement('aside');
              notice.setAttribute('role', 'alert');
              notice.style.cssText = 'position:fixed;bottom:16px;left:16px;right:16px;z-index:2147483647;padding:12px;background:#20242c;color:white;font:14px/1.5 sans-serif';
              const features = [
                missingTerrain && 'H3 terrain',
                missingReadout && 'dynamic captions',
                missingRange && 'range animation'
              ].filter(Boolean);
              const last = features.pop();
              const summary = features.length ? features.join(', ') + ' and ' + last : last;
              notice.textContent = 'This viewer could not restore ' + summary +
                '. Open the original project in a compatible version of kepler.gl. ';
              const download = document.createElement('button');
              download.textContent = 'Save original project JSON';
              download.onclick = function() {
                const file = new Blob([JSON.stringify({datasets, config, info})], {type: 'application/json'});
                const link = document.createElement('a');
                link.href = URL.createObjectURL(file);
                link.download = 'kepler-project.json';
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
              };
              const dismiss = document.createElement('button');
              dismiss.textContent = 'Dismiss';
              dismiss.onclick = () => notice.remove();
              notice.append(download, dismiss);
              document.body.appendChild(notice);
            }(config.config.visState, store.getState().keplerGl.map?.visState));
`
    : ''
}          }(KeplerGl, store));

          /** Render at the size of the laid-out viewport, including on first mount. **/
          (function mountMap() {
            const container = document.getElementById('app');
            const root = ReactDOM.createRoot(container);
            let width, height;
            function renderMap() {
              if (width === container.clientWidth && height === container.clientHeight) return;
              width = container.clientWidth;
              height = container.clientHeight;
              root.render(React.createElement(
                ReactRedux.Provider,
                {store},
                React.createElement(KeplerElement, {width, height})
              ));
            }
            renderMap();
            new ResizeObserver(renderMap).observe(container);
          }());
        </script>
      </body>
    </html>
  `;
};
