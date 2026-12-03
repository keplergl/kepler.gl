# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Generate standalone HTML export using the kepler.gl UMD bundle from CDN."""

from __future__ import annotations

import json
import html
from typing import Optional

import pandas as pd
import geopandas as gpd

from .serializers import _GEOJSON_TYPES, _try_parse_geojson

DEFAULT_KEPLER_GL_CDN_VERSION = "3.3.0-alpha.33"

REACT_VERSION = "19.1.0"
REACT_DOM_VERSION = "19.1.0"
REDUX_VERSION = "5.0.1"
REACT_REDUX_VERSION = "9.3.0"
STYLED_COMPONENTS_VERSION = "6.1.19"
ES_MODULE_SHIMS_VERSION = "2.8.1"


def _dataset_to_csv(data) -> Optional[str]:
    """Convert a dataset value to CSV string for kepler.gl processCsvData."""
    if isinstance(data, gpd.GeoDataFrame):
        import shapely.wkt

        if data.crs and data.crs.to_epsg() != 4326:
            data = data.to_crs(4326)
        df = pd.DataFrame(data)
        geom_col = data.geometry.name
        df[geom_col] = data.geometry.apply(shapely.wkt.dumps)
        return df.to_csv(index=False)
    elif isinstance(data, pd.DataFrame):
        return data.to_csv(index=False)
    elif isinstance(data, str):
        return data
    else:
        return None


def _dataset_to_geojson(data, json_encoder=str) -> Optional[dict]:
    """Try to convert dataset to GeoJSON dict.

    Args:
        data: Dataset value (GeoDataFrame, dict, or string).
        json_encoder: Fallback function passed as ``default`` to
            ``GeoDataFrame.to_json()`` so that non-serializable types
            (e.g. ``datetime``) are converted instead of raising.
            Defaults to ``str``.  Pass ``None`` to disable (will raise
            on non-serializable types).
    """
    if isinstance(data, gpd.GeoDataFrame):
        if data.crs and data.crs.to_epsg() != 4326:
            data = data.to_crs(4326)
        return json.loads(data.to_json(default=json_encoder))
    elif isinstance(data, dict):
        if data.get("type") in _GEOJSON_TYPES:
            return data
    elif isinstance(data, str):
        # Match the widget serializer, including geometry-only documents.
        return _try_parse_geojson(data)
    return None


def _feature_property_names(geojson: dict) -> set:
    """Property names ``processGeojson`` keeps besides ``_geojson``.

    ``processGeojson`` stores each feature geometry as ``_geojson`` and copies
    the feature's other properties onto the row. A property named ``_geojson``
    is overwritten by that geometry, so it is not a separate column. This
    follows ``@mapbox/geojson-normalize``: a FeatureCollection is used as-is, a
    Feature is wrapped, and a bare geometry becomes one feature with no
    properties.
    """
    if not isinstance(geojson, dict):
        return set()

    geojson_type = geojson.get("type")
    if geojson_type == "FeatureCollection":
        features = geojson.get("features")
        if not isinstance(features, (list, tuple)):
            return set()
    elif geojson_type == "Feature":
        features = [geojson]
    else:
        return set()

    names: set = set()
    for feature in features:
        if not isinstance(feature, dict):
            continue
        geometry = feature.get("geometry")
        # Keep a feature that has a geometry, and an unlocated Feature whose
        # geometry is explicitly null. A missing geometry key is not a row.
        kept = bool(geometry) or (
            feature.get("type") == "Feature" and "geometry" in feature and geometry is None
        )
        if not kept:
            continue
        properties = feature.get("properties")
        if not isinstance(properties, dict):
            continue
        for key in properties:
            if key != "_geojson":
                # JSON object keys are strings, including Python numeric, bool and None keys.
                names.add(key if isinstance(key, str) else json.dumps(key))
    return names


def _geojson_property_columns(data: dict, json_encoder=str) -> dict:
    """Map each GeoJSON dataset name to the property columns it keeps.

    The active feature geometry is not included: ``processGeojson`` renames it
    to ``_geojson``.
    """
    columns: dict = {}
    for name, dataset in data.items():
        geojson = _dataset_to_geojson(dataset, json_encoder=json_encoder)
        if geojson is not None:
            columns[name] = _feature_property_names(geojson)
    return columns


def _geojson_dataset_names(data: dict, json_encoder=str) -> set:
    """Return the set of dataset names that will be serialized as GeoJSON."""
    return set(_geojson_property_columns(data, json_encoder=json_encoder))


def _fixup_geojson_columns(
    config: Optional[dict],
    geojson_names: set,
    property_columns: Optional[dict] = None,
) -> Optional[dict]:
    """Rewrite layer column references for GeoJSON datasets.

    ``processGeojson`` stores the feature geometry as ``_geojson`` regardless
    of the source column name. Configs produced by the Jupyter widget use the
    GeoDataFrame geometry column (commonly ``geometry``), which is not a
    property of the exported features, so the layer merger cannot match it.

    A column that still exists as a feature property is left unchanged. That
    includes a secondary geometry field the layer was explicitly bound to.
    ``property_columns`` maps a dataset id to those property names. When it is
    omitted, no property columns are known and every geometry reference is
    treated as the feature geometry.
    """
    if not config or not geojson_names:
        return config

    import copy
    config = copy.deepcopy(config)
    if property_columns is None:
        property_columns = {}
    layers = (config
              .get("config", {})
              .get("visState", {})
              .get("layers", []))
    for layer in layers:
        layer_cfg = layer.get("config", {})
        data_id = layer_cfg.get("dataId")
        if data_id not in geojson_names:
            continue
        columns = layer_cfg.get("columns", {})
        if not isinstance(columns, dict) or "geojson" not in columns:
            continue
        column = columns["geojson"]
        preserved = property_columns.get(data_id, ())
        # Non-string column values (for example a ``{value, fieldIdx}`` object)
        # are not property names. Keep the previous rewrite for those.
        if column != "_geojson" and not (isinstance(column, str) and column in preserved):
            columns["geojson"] = "_geojson"
    return config


def _escape_script_json(serialized: str) -> str:
    """Escape JSON for interpolation into an HTML ``<script>`` element.

    Matches ``escapeScriptJSON`` in ``src/utils/src/export-map-html.ts``.
    The HTML tokenizer ends a script element at a literal ``</script``
    sequence and ignores JavaScript string context, so a ``<`` in serialized
    data closes the element early. U+2028 and U+2029 are legal inside a JSON
    string but are line terminators in JavaScript. The replacements are
    JavaScript unicode escapes, so the parsed value is unchanged.
    """
    return (
        serialized.replace("<", "\\u003c")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def _json_for_script(value, **kwargs) -> str:
    """Serialize ``value`` as JSON that is safe inside an HTML script element."""
    return _escape_script_json(json.dumps(value, **kwargs))


def _serialize_datasets_for_html(data: dict, json_encoder=str) -> str:
    """Serialize datasets dict into JS code that calls addDataToMap.

    Generates a JS snippet that processes each dataset using kepler.gl's
    processCsvData or processGeojson, then dispatches addDataToMap.

    Args:
        data: Dict mapping dataset names to data objects.
        json_encoder: Fallback encoder passed to ``_dataset_to_geojson``.
    """
    snippets = []
    for name, dataset in data.items():
        geojson = _dataset_to_geojson(dataset, json_encoder=json_encoder)
        if geojson is not None:
            name_js = _json_for_script(name, ensure_ascii=False)
            snippets.append(
                f"  datasets.push({{info: {{id: {name_js}, label: {name_js}}}, "
                f"data: keplerGl.processGeojson({_json_for_script(geojson, ensure_ascii=False)})}});"
            )
        else:
            csv_str = _dataset_to_csv(dataset)
            if csv_str is not None:
                name_js = _json_for_script(name, ensure_ascii=False)
                snippets.append(
                    f"  datasets.push({{info: {{id: {name_js}, label: {name_js}}}, "
                    f"data: keplerGl.processCsvData({_json_for_script(csv_str, ensure_ascii=False)})}});"
                )
    return "\n".join(snippets)


def _html_height(height: Optional[int]) -> str:
    """Return the CSS height of the exported map container.

    ``None`` fills the browser viewport. A positive integer is a fixed
    pixel height.
    """
    if height is None:
        return "100vh"
    if isinstance(height, bool) or not isinstance(height, int) or height <= 0:
        raise ValueError(
            "height must be a positive integer of CSS pixels, or None to fill the viewport; "
            f"got {height!r}"
        )
    return f"{height}px"


def export_map_html(
    data: dict,
    config: Optional[dict],
    read_only: bool = False,
    center_map: bool = False,
    mapbox_token: str = "",
    kepler_gl_version: str = DEFAULT_KEPLER_GL_CDN_VERSION,
    json_encoder=str,
    app_name: str = "kepler.gl",
    theme: str = "",
    height: Optional[int] = None,
) -> str:
    """Generate a standalone HTML string that renders a kepler.gl map.

    Loads all dependencies from CDN (unpkg). No local JS build required.

    Args:
        data: Dict of dataset name to data.
        config: Map config dict.
        read_only: If True, hide side panel to disable map customization.
        center_map: If True, fit map bounds to the data.
        mapbox_token: Mapbox API access token.
        kepler_gl_version: kepler.gl UMD bundle version tag for unpkg.
        json_encoder: Fallback function passed as ``default`` when
            JSON-serializing GeoDataFrame data.  Defaults to ``str`` so
            that ``datetime`` and other non-native JSON types are
            converted automatically.  Pass ``None`` to disable.
        app_name: Application name displayed in the side panel header
            and used as the HTML ``<title>``.  Defaults to ``"kepler.gl"``.
        theme: UI theme for the kepler.gl component.  Accepted values
            are ``"light"``, ``"dark"``, ``"base"``, or an empty string
            (default) which uses the built-in dark theme.
        height: Map height in CSS pixels. ``None`` (default) sizes the
            map to the browser viewport so a file opened directly fills
            the window. Pass a positive integer for a fixed height.
    """
    dataset_js = _serialize_datasets_for_html(data, json_encoder=json_encoder)
    height_css = _html_height(height)
    overflow_y = "hidden" if height is None else "auto"
    property_columns = _geojson_property_columns(data, json_encoder=json_encoder)
    fixed_config = _fixup_geojson_columns(config, set(property_columns), property_columns)
    config_json = _json_for_script(fixed_config, ensure_ascii=False) if fixed_config else "{}"
    mapbox_token_json = _json_for_script(mapbox_token)
    read_only_js = "true" if read_only else "false"
    center_map_js = "true" if center_map else "false"
    app_name_json = _json_for_script(app_name)
    theme_js = _json_for_script(theme) if theme else "undefined"
    title_html = html.escape(app_name) if app_name else "kepler.gl"
    kepler_umd = f"https://unpkg.com/kepler.gl@{kepler_gl_version}/umd"
    kepler_script_json = _json_for_script(f"{kepler_umd}/keplergl.min.js")
    # The widget's release ships a JS-only UMD bundle. Older releases also ship CSS.
    kepler_stylesheet = ""
    if kepler_gl_version != DEFAULT_KEPLER_GL_CDN_VERSION:
        href = html.escape(f"{kepler_umd}/keplergl.min.css", quote=True)
        kepler_stylesheet = f'<link href="{href}" rel="stylesheet">'
    es_module_shims_version_json = _json_for_script(ES_MODULE_SHIMS_VERSION)

    return f"""\
<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8"/>
    <title>{title_html} embedded map</title>

    <!--Uber Font-->
    <link rel="stylesheet" href="https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/uber-fonts/4.0.0/superfine.css">

    {kepler_stylesheet}

    <!--MapLibre css-->
    <link href="https://unpkg.com/maplibre-gl@^4/dist/maplibre-gl.css" rel="stylesheet">

    <!--
      React >= 19 no longer ships UMD builds, so we load React and the other
      peer dependencies as ES modules from esm.sh via an import map, then
      expose them as window globals that the kepler.gl UMD bundle expects.

      es-module-shims runs in "shim mode" so the page also works when opened
      as a local file:// (native import maps are blocked under file://).
    -->
    <script>
      window.esmsInitOptions = {{shimMode: true, version: {es_module_shims_version_json}}};
    </script>
    <script async src="https://ga.jspm.io/npm:es-module-shims@{ES_MODULE_SHIMS_VERSION}/dist/es-module-shims.js" crossorigin="anonymous"></script>

    <script type="importmap-shim">
      {{
        "imports": {{
          "react":              "https://esm.sh/react@{REACT_VERSION}",
          "react/jsx-runtime":  "https://esm.sh/react@{REACT_VERSION}/jsx-runtime",
          "react-dom":          "https://esm.sh/react-dom@{REACT_DOM_VERSION}?external=react",
          "react-dom/client":   "https://esm.sh/react-dom@{REACT_DOM_VERSION}/client?external=react",
          "redux":              "https://esm.sh/redux@{REDUX_VERSION}",
          "react-redux":        "https://esm.sh/react-redux@{REACT_REDUX_VERSION}?external=react,react-dom,redux",
          "styled-components":  "https://esm.sh/styled-components@{STYLED_COMPONENTS_VERSION}?external=react,react-dom"
        }}
      }}
    </script>

    <!--
      Expose the ES modules as globals for the kepler.gl UMD bundle, then
      dynamically load that bundle and run the bootstrap scripts once ready.
    -->
    <script type="module-shim">
      import * as React            from 'react';
      import * as ReactDOM         from 'react-dom';
      import * as ReactDOMClient   from 'react-dom/client';
      import * as Redux            from 'redux';
      import * as ReactRedux       from 'react-redux';
      import * as StyledComponents from 'styled-components';

      window.React       = React.default || React;
      window.ReactDOM    = Object.assign({{}}, ReactDOM.default || ReactDOM, ReactDOMClient);
      window.Redux       = Redux.default || Redux;
      window.ReactRedux  = ReactRedux.default || ReactRedux;
      window.styled      = Object.assign(StyledComponents.default, StyledComponents);

      function loadScript(src) {{
        return new Promise(function(resolve, reject) {{
          var s = document.createElement('script');
          s.src = src; s.crossOrigin = 'anonymous';
          s.onload = resolve; s.onerror = reject;
          document.head.appendChild(s);
        }});
      }}

      loadScript({kepler_script_json})
        .then(function() {{
          document.querySelectorAll('script[type="text/kepler-bootstrap"]').forEach(function(node) {{
            var s = document.createElement('script');
            s.text = node.textContent;
            document.body.appendChild(s);
          }});
        }})
        .catch(function(err) {{ console.error('kepler.gl: failed to load UMD bundle', err); }});
    </script>

    <style type="text/css">
      body {{margin: 0; padding: 0; overflow-x: hidden; overflow-y: {overflow_y};}}
      #app {{position: relative; height: {height_css};}}
    </style>

    <script>
      const MAPBOX_TOKEN = {mapbox_token_json};
    </script>
  </head>
  <body>
    <div id="app"></div>

    <script type="text/kepler-bootstrap">
      /** STORE **/
      const reducers = (function createReducers(redux, keplerGl) {{
        return redux.combineReducers({{
          keplerGl: keplerGl.keplerGlReducer.initialState({{
            uiState: {{
              readOnly: {read_only_js},
              currentModal: null
            }}
          }})
        }});
      }}(Redux, KeplerGl));

      const middleWares = (function createMiddlewares(keplerGl) {{
        return keplerGl.enhanceReduxMiddleware([]);
      }}(KeplerGl));

      const enhancers = (function createEnhancers(redux, middles) {{
        return redux.applyMiddleware(...middles);
      }}(Redux, middleWares));

      const store = (function createStore(redux, enhancers) {{
        return redux.legacy_createStore(reducers, {{}}, redux.compose(enhancers));
      }}(Redux, enhancers));
      /** END STORE **/

      /** COMPONENTS **/
      var KeplerElement = (function makeKeplerElement(react, keplerGl, mapboxToken) {{
        return function App(dimensions) {{
          return react.createElement(
            'div',
            {{style: {{position: 'absolute', left: 0, width: '100%', height: '100%'}}}},
            react.createElement(keplerGl.KeplerGl, Object.assign({{
              mapboxApiAccessToken: mapboxToken,
              id: "map",
              width: dimensions.width,
              height: dimensions.height,
              appName: {app_name_json}
            }}, {theme_js} !== undefined ? {{theme: {theme_js}}} : {{}}))
          );
        }};
      }}(React, KeplerGl, MAPBOX_TOKEN));

      /** Render at the size of the laid-out viewport, including on first mount. **/
      (function mountMap() {{
        const container = document.getElementById('app');
        const root = ReactDOM.createRoot(container);
        let width, height;
        function renderMap() {{
          if (width === container.clientWidth && height === container.clientHeight) return;
          width = container.clientWidth;
          height = container.clientHeight;
          root.render(React.createElement(
            ReactRedux.Provider,
            {{store}},
            React.createElement(KeplerElement, {{width, height}})
          ));
        }}
        renderMap();
        new ResizeObserver(renderMap).observe(container);
      }}());
    </script>

    <script type="text/kepler-bootstrap">
      (function customize(keplerGl, store) {{
        var datasets = [];
{dataset_js}

        var config = {config_json};

        window.setTimeout(function() {{
          store.dispatch(keplerGl.addDataToMap({{
            datasets: datasets,
            config: config,
            options: {{
              centerMap: {center_map_js}
            }}
          }}));
        }}, 500);
      }}(KeplerGl, store));
    </script>
  </body>
</html>
"""
