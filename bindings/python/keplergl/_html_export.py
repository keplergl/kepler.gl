# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Generate standalone HTML export using the kepler.gl UMD bundle from CDN."""

from __future__ import annotations

import json
import html
import math
import pathlib
import re
import sys
import warnings
from typing import Optional

import pandas as pd
import geopandas as gpd
import pyarrow as pa

from ._image_export import image_export_script
from .serializers import (
    _GEOJSON_TYPES, _arrow_table_format, _attribute_arrow_array, _column_field_names,
    _decode_arrow_periods, _field_extension_name, _is_geometry_col, _literal_text_columns,
    _try_parse_geojson, serialize_dataframe,
)

DEFAULT_KEPLER_GL_CDN_VERSION = "3.3.0-alpha.35"
# Published pins with UMD CSS, from 3.1.0-alpha.1 through 3.3.0-alpha.10.
_LEGACY_UMD_CSS = re.compile(r"v?3\.(?:1\.(?:[0-9]|10|0-alpha\.[1-7])|2\.[0-6]|3\.0-alpha\.(?:[0-9]|10))")

REACT_VERSION = "19.1.0"
REACT_DOM_VERSION = "19.1.0"
REDUX_VERSION = "5.0.1"
REACT_REDUX_VERSION = "9.3.0"
STYLED_COMPONENTS_VERSION = "6.1.19"
ES_MODULE_SHIMS_VERSION = "2.8.1"


def _dataset_to_csv(data) -> Optional[str]:
    """Convert CSV text, or a GeoDataFrame, to a CSV string.

    Plain DataFrames are exported as row JSON. ``DataFrame.to_csv`` turns dict
    and list cells into Python text, so HTML export does not use this helper
    for them.
    """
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
        return json.loads(_decode_arrow_periods(data).to_json(default=json_encoder))
    elif isinstance(data, dict):
        if data.get("type") in _GEOJSON_TYPES:
            return data
    elif isinstance(data, str):
        # Match the widget serializer, including geometry-only documents.
        return _try_parse_geojson(data)
    return None


def _empty_arrow_field(field):
    """Match the widget's Arrow field types when there are no rows to infer from."""
    # Arrow JS reads extension types such as pandas periods as their IPC storage type.
    # Dictionary columns store indices. Classify the encoded value type.
    dtype = getattr(field.type, "storage_type", field.type)
    while pa.types.is_dictionary(dtype):
        dtype = getattr(dtype.value_type, "storage_type", dtype.value_type)
    value_type = dtype
    extension = _field_extension_name(field)
    if extension and extension.startswith("geoarrow."):
        kind, analyzer = "geojson", "GEOMETRY"
    elif pa.types.is_integer(value_type):
        kind, analyzer = "integer", "INT"
    elif pa.types.is_floating(value_type) or pa.types.is_decimal(value_type):
        kind, analyzer = "real", "FLOAT"
    elif pa.types.is_boolean(value_type):
        kind, analyzer = "boolean", "BOOLEAN"
    elif pa.types.is_timestamp(value_type) or pa.types.is_date(value_type):
        kind, analyzer = "timestamp", "DATETIME"
    elif (pa.types.is_list(value_type) or pa.types.is_large_list(value_type)
          or pa.types.is_fixed_size_list(value_type)):
        kind, analyzer = "array", "ARRAY"
    elif pa.types.is_struct(value_type) or pa.types.is_map(value_type):
        kind, analyzer = "object", "OBJECT"
    else:
        kind, analyzer = "string", "STRING"
    return {"name": field.name, "type": kind, "analyzerType": analyzer}


def _empty_geodataframe_fields(frame):
    """Describe a zero-row frame without requiring every attribute to support Arrow IPC."""
    import geoarrow.pyarrow as ga

    names = _column_field_names(frame.columns)
    frame = _decode_arrow_periods(frame)
    active = frame.columns.get_loc(frame.geometry.name)
    fields = []
    for index, (_, series) in enumerate(frame.items()):
        if index == active:
            dtype = ga.wkb()
        elif _is_geometry_col(series):
            dtype = pa.string()  # The widget exports secondary geometries as WKT.
        else:
            if isinstance(series.dtype, pd.SparseDtype):
                series = series.sparse.to_dense()
            try:
                dtype = _attribute_arrow_array(series).type
            except (TypeError, ValueError, NotImplementedError, OverflowError):
                # HTML can retain an empty column even for dtypes Arrow cannot encode.
                dtype = pa.string()
        fields.append(_empty_arrow_field(pa.field(names[index], dtype)))
    return fields


def _arrow_payload_for_html(table, json_encoder):
    """Return a processor, its input, and the source feature geometry column."""
    if not table.num_rows:
        # The CSV text processor rejects a header without rows, and an empty
        # FeatureCollection loses all fields. addDataToMap also accepts fields and rows.
        fields = [_empty_arrow_field(field) for field in table.schema]
        return None, {"fields": fields, "rows": []}, None

    # Both processors ultimately use JavaScript numbers for numeric fields.
    # Report a lossy conversion while the Arrow integer is still exact.
    import pyarrow.compute as pc

    for field, column in zip(table.schema, table.columns):
        if pa.types.is_int64(field.type) or pa.types.is_uint64(field.type):
            bounds = pc.min_max(column).as_py()
            if any(value is not None and abs(value) > 2**53 - 1 for value in bounds.values()):
                raise ValueError(f"column {field.name!r} exceeds the JavaScript safe integer range")

    if _arrow_table_format(table) == "arrow":
        # Read the physical columns positionally. Converting through pandas can
        # turn nested Arrow lists into NumPy arrays that the JSON encoder stringifies.
        rows = zip(*(column.to_pylist() for column in table.columns))
        return "processCsvData", _table_rows(table.column_names, rows), None

    import geoarrow.pyarrow as ga

    # GeoPandas also calls to_pandas internally. Keep physical index columns
    # in the payload and retain field-level geometry and CRS metadata.
    metadata = dict(table.schema.metadata or {})
    metadata.pop(b"pandas", None)
    frame = ga.to_geopandas(table.replace_schema_metadata(metadata))
    active = frame.geometry.name
    if "_geojson" in frame.columns and active != "_geojson":
        raise ValueError("the '_geojson' property conflicts with the exported geometry")
    for column in frame.columns:
        series = frame[column]
        if column != active and isinstance(series.dtype, gpd.array.GeometryDtype):
            if series.crs and series.crs.to_epsg() != 4326:
                series = series.to_crs(4326)
            frame[column] = series.to_wkt(rounding_precision=-1)
    return "processGeojson", _dataset_to_geojson(frame, json_encoder=json_encoder), active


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


def _fixup_geojson_columns(
    config: Optional[dict], geometry_columns: dict[str, str | set[str]]
) -> Optional[dict]:
    """Map a saved layer's source geometry to the exported feature geometry.

    For GeoArrow we know the active geometry column name. Other GeoJSON
    inputs supply the set of feature properties that keep their names.
    """
    if not config or not geometry_columns:
        return config

    import copy
    config = copy.deepcopy(config)
    layers = (config
              .get("config", {})
              .get("visState", {})
              .get("layers", []))
    for layer in layers:
        layer_cfg = layer.get("config", {})
        data_id = layer_cfg.get("dataId")
        if data_id not in geometry_columns:
            continue
        columns = layer_cfg.get("columns", {})
        if not isinstance(columns, dict) or "geojson" not in columns:
            continue
        column = columns["geojson"]
        source = geometry_columns[data_id]
        if isinstance(source, str):
            if column != source:
                continue
        elif isinstance(column, str) and column in source:
            continue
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


def _process_csv_rows_expression(rows_js: str, text_columns: dict[int, bool]) -> str:
    """Turn row JSON into a dataset, preserving explicit text values.

    Exported DataFrame and Arrow rows are header plus values. ``processCsvData``
    infers an integer column from ``"001"`` and stores ``1``. Copy those cells
    first, then put them back and mark the field as text so ``addDataToMap``
    keeps the original spelling. Columns without this pattern use
    ``processCsvData`` directly.
    """
    if not text_columns:
        return f"keplerGl.processCsvData({rows_js})"
    return f"""(function(rows, candidates){{
    const input = rows.slice(1);
    const saved = candidates.map(([column, hasText]) => input.map(row => {{
      const value = row[column];
      // Keep known labels out of inference. Possible WKB still needs geometry detection.
      if (hasText) row[column] = null;
      return value;
    }}));
    const data = keplerGl.processCsvData(rows);
    candidates.forEach(([column, hasText], index) => {{
      const field = data.fields[column];
      if (!hasText && field.type === 'geojson') return;
      field.type = 'string';
      field.analyzerType = 'STRING';
      field.format = '';
      data.rows.forEach((row, i) => {{ row[column] = saved[index][i]; }});
    }});
    return data;
  }})({rows_js}, {json.dumps(list(text_columns.items()))})"""


def _table_rows(columns, data):
    # A header row also works for empty tables. processCsvData disambiguates
    # duplicate names before inference and expects string labels.
    rows = [columns]
    for row in data:
        values = []
        for cell in row:
            # DataFrames already normalize missing values. Arrow distinguishes
            # a floating NaN from a null, but both represent a missing map value.
            if isinstance(cell, float) and math.isnan(cell):
                cell = None
            elif isinstance(cell, (int, float)):
                # The scalar parser decides whether to parse a whole column from
                # its first value. Give it consistent input for mixed dtypes.
                cell = str(cell)
            values.append(cell)
        rows.append(values)
    return rows


def _rows_for_script(rows, json_encoder) -> str:
    options = {"ensure_ascii": False, "separators": (",", ":")}
    rows_json = json.dumps(rows, default=json_encoder, **options)
    # Nested containers can still contain non-finite floats. Only re-encode
    # these tables, preserving quoted strings such as "NaN" verbatim.
    if "NaN" in rows_json or "Infinity" in rows_json:
        rows = json.loads(rows_json, parse_constant=lambda _: None)
        rows_json = json.dumps(rows, allow_nan=False, **options)
    # JSON.parse in the bootstrap preserves own object keys such as __proto__.
    return _json_for_script(rows_json, ensure_ascii=False)


def _serialize_datasets_for_html(data: dict, json_encoder=str) -> tuple[str, dict[str, str | set[str]]]:
    """Build the dataset snippet and collect the columns used to restore its layers."""
    snippets = []
    geometry_columns = {}
    for name, dataset in data.items():
        text_columns = {}
        interval_columns = []
        float_columns = []
        if isinstance(dataset, pa.Table):
            try:
                processor, payload, active = _arrow_payload_for_html(dataset, json_encoder)
            except Exception as exc:
                raise ValueError(f"Cannot export PyArrow dataset {name!r} to HTML: {exc}") from exc
        elif isinstance(dataset, gpd.GeoDataFrame) and len(dataset) == 0:
            # An empty FeatureCollection has no properties to infer fields from.
            try:
                fields = _empty_geodataframe_fields(dataset)
            except Exception as exc:
                raise ValueError(
                    f"Cannot export GeoDataFrame dataset {name!r} to HTML: {exc}"
                ) from exc
            processor, payload, active = None, {"fields": fields, "rows": []}, None
        else:
            payload = _dataset_to_geojson(dataset, json_encoder=json_encoder)
            if payload is not None:
                processor = "processGeojson"
                active = None
            elif isinstance(dataset, pd.DataFrame):
                table = serialize_dataframe(dataset, name)["data"]
                processor = "processCsvData"
                payload = _table_rows(table["columns"], table["data"])
                text_columns = dict(table.get("textColumnCandidates", []))
                interval_columns = table.get("intervalColumns", [])
                float_columns = table.get("floatColumns", [])
            else:
                processor = "processCsvData"
                payload = _dataset_to_csv(dataset)
                if payload is None:
                    continue

        if processor == "processGeojson":
            geometry_columns[name] = active if active is not None else _feature_property_names(payload)
        name_js = _json_for_script(name, ensure_ascii=False)
        if isinstance(payload, list):
            # Non-spatial Arrow scalar types (e.g. dates and decimals) have
            # always used their text form in the HTML renderer.
            encoder = str if isinstance(dataset, pa.Table) else json_encoder
            data_js = f"JSON.parse({_rows_for_script(payload, encoder)})"
            if processor == "processCsvData":
                if isinstance(dataset, pa.Table):
                    text_columns = _literal_text_columns(payload[1:], range(dataset.num_columns))
                text_columns.update(dict.fromkeys(interval_columns, True))
                data_js = _process_csv_rows_expression(data_js, text_columns)
                processor = None
        else:
            data_js = _json_for_script(payload, ensure_ascii=False)
        if processor:
            data_js = f"keplerGl.{processor}({data_js})"
        if float_columns:
            # Validation can re-infer a float as integer or string from whole numbers or nulls.
            data_js = f"""(function(data) {{
    const declared = {{type: 'real', analyzerType: 'FLOAT', format: ''}};
    for (const column of {json.dumps(float_columns)}) {{
      Object.assign(data.fields[column], declared, {{[Symbol.for('kepler.gl.pandasDtype')]: declared}});
    }}
    return data;
  }})({data_js})"""
        snippets.append(
            f"  datasets.push({{info: {{id: {name_js}, label: {name_js}}}, data: {data_js}}});"
        )
    return "\n".join(snippets), geometry_columns


def _has_viewport_center(viewport) -> bool:
    if not isinstance(viewport, dict):
        return False
    # Zoom is optional. All supplied camera coordinates must be finite JS numbers.
    coordinates = (viewport.get("latitude"), viewport.get("longitude"), viewport.get("zoom", 0))
    return all(
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and abs(value) <= sys.float_info.max
        for value in coordinates
    )


def _config_has_viewport(config: Optional[dict]) -> bool:
    """Check the map state that addDataToMap will actually load."""
    if not isinstance(config, dict):
        return False
    version = config.get("version") if isinstance(config.get("config"), dict) else None
    if version:
        # The bundled renderer ignores saved configs with an unknown schema version.
        if version not in ("v0", "v1"):
            return False
        config = config["config"]

    state = config.get("mapState")
    if not isinstance(state, dict):
        return False
    if _has_viewport_center(state):
        return True
    # Independent split maps can store their centers on the individual views.
    views = state.get("splitMapViewports")
    return (
        version != "v0"
        and state.get("isSplit") is True
        and state.get("isViewportSynced") is False
        and isinstance(views, list) and len(views) >= 2
        and any(_has_viewport_center(view) for view in views[:2])
    )


def _vis_state(config: Optional[dict]) -> Optional[dict]:
    """Return the saved ``visState`` from either config shape HTML export accepts."""
    if not isinstance(config, dict):
        return None
    inner = config.get("config")
    if isinstance(inner, dict) and isinstance(inner.get("visState"), dict):
        return inner["visState"]
    vis_state = config.get("visState")
    if isinstance(vis_state, dict):
        return vis_state
    return None


def _values_at_path(node, path):
    """Follow a saved-config field path through objects and lists of records."""
    if not path:
        yield node
    elif isinstance(node, dict) and path[0] in node:
        yield from _values_at_path(node[path[0]], path[1:])
    elif isinstance(node, (list, tuple)):
        for item in node:
            yield from _values_at_path(item, path)


def _config_dataset_ids(config: Optional[dict]) -> list[str]:
    vis_state = _vis_state(config)
    # Only these fields bind input datasets. Drawings, polygon-filter values
    # and column-keyed settings can contain arbitrary user property names.
    found = {}
    for path in (
        ("layers", "config", "dataId"),
        ("layers", "dataId"),  # v0
        ("filters", "dataId"),
        ("filters", "plotType", "colorsByDataId"),
        ("interactionConfig", "tooltip", "fieldsToShow"),
        ("charts", "dataId"),
        ("annotations", "readout", "dataId"),
        ("annotations", "geographicReadout", "dataId"),
        ("annotations", "elevation", "field", "dataId"),
        ("groupBys", "dataId"),
        ("joins", "leftDataId"),
        ("joins", "rightDataId"),
    ):
        for value in _values_at_path(vis_state, path):
            if path[-1] in ("fieldsToShow", "colorsByDataId"):
                ids = value.keys() if isinstance(value, dict) else ()
            else:
                ids = value if isinstance(value, (list, tuple)) else (value,)
            for dataset_id in ids:
                if isinstance(dataset_id, str) and dataset_id:
                    found[dataset_id] = None
    return list(found)


def _warn_export(message: str) -> None:
    """Warn at the first caller outside this package."""
    package_dir = str(pathlib.Path(__file__).resolve().parent)
    frame = sys._getframe(1)
    level = 2
    while frame is not None and frame.f_code.co_filename.startswith(package_dir):
        frame = frame.f_back
        level += 1
    warnings.warn(message, UserWarning, stacklevel=level)


def _align_export_dataset_ids(
    data: dict, config: Optional[dict], *, export_name: str = "save_to_html"
) -> dict:
    """Export one renamed frame under the config's dataset id.

    Layers and filters bind to ``dataId``. Adding a frame as ``Construction``
    and exporting it as ``data1`` leaves the saved filter unloaded and replaces
    a styled point layer with the default radius. One dataset and one config id
    can be aligned. Several ids are left unchanged, because pairing them would
    guess.
    """
    if not isinstance(data, dict) or not data:
        return data
    config_ids = _config_dataset_ids(config)
    if not config_ids:
        return data
    data_ids = [key for key in data if isinstance(key, str)]
    missing = [dataset_id for dataset_id in config_ids if dataset_id not in data_ids]
    if not missing:
        return data
    if len(data) == 1 and len(data_ids) == 1 and len(config_ids) == 1:
        data_id = data_ids[0]
        config_id = config_ids[0]
        _warn_export(
            f"dataset id {data_id!r} does not match config dataId {config_id!r}; "
            f"exporting it as {config_id!r} so the saved layers and filters apply. "
            f"{export_name}(file_name=...) reuses the widget data and config."
        )
        return {config_id: data[data_id]}
    _warn_export(
        f"dataset ids {data_ids!r} do not match config dataIds {config_ids!r}. "
        "Layers and filters for the missing ids are not applied. "
        f"Pass data under those ids, or call {export_name}(file_name=...) "
        "to reuse the widget data and config."
    )
    return data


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
    image_export: Optional[dict] = None,
) -> str:
    """Generate a standalone HTML string that renders a kepler.gl map.

    Loads all dependencies from CDN (unpkg). No local JS build required.

    Args:
        data: Dict of dataset name to data. A single name that differs from the
            one ``dataId`` in ``config`` is exported under that ``dataId``, so
            saved layers and filters still apply. ``save_to_html(file_name=...)``
            reuses the widget data and config and keeps the ids aligned.
        config: Map config dict. Layers and filters match datasets by ``dataId``.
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
        image_export: Options for ``save_to_image()``. When set, the page
            does not scroll, and a bootstrap script runs kepler.gl's Export
            Image action after the data loads.
    """
    data = _align_export_dataset_ids(data, config)
    dataset_js, geometry_columns = _serialize_datasets_for_html(data, json_encoder=json_encoder)
    height_css = _html_height(height)
    overflow_y = "hidden" if height is None else "auto"
    image_script = ""
    start_image_export = ""
    if image_export is not None:
        # A scrollbar would change the map size relative to the requested PNG.
        overflow_y = "hidden"
        image_script = image_export_script(image_export)
        start_image_export = "\n          exportMapImage(keplerGl, store, datasets.length);"
    fixed_config = _fixup_geojson_columns(config, geometry_columns)
    config_json = _json_for_script(fixed_config, ensure_ascii=False) if fixed_config else "{}"
    mapbox_token_json = _json_for_script(mapbox_token)
    read_only_js = "true" if read_only else "false"
    center_map_js = "true" if center_map else "false"
    app_name_json = _json_for_script(app_name)
    theme_js = _json_for_script(theme) if theme else "undefined"
    title_html = html.escape(app_name) if app_name else "kepler.gl"
    kepler_umd = f"https://unpkg.com/kepler.gl@{kepler_gl_version}/umd"
    kepler_script_json = _json_for_script(f"{kepler_umd}/keplergl.min.js")
    kepler_stylesheet = ""
    if kepler_gl_version != DEFAULT_KEPLER_GL_CDN_VERSION:
        href = html.escape(f"{kepler_umd}/keplergl.min.css", quote=True)
        attr = "href" if _LEGACY_UMD_CSS.fullmatch(kepler_gl_version) else "data-kepler-stylesheet"
        kepler_stylesheet = f'<link rel="stylesheet" {attr}="{href}">'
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

      // The default renderer uses styled-components. An explicitly selected
      // renderer may also publish a stylesheet alongside its UMD bundle.
      const stylesheet = document.querySelector('link[data-kepler-stylesheet]');
      if (stylesheet) {{
        const href = stylesheet.dataset.keplerStylesheet;
        fetch(new URL('./?meta', href).href)
          .then(response => response.ok ? response.json() : null)
          .then(meta => {{
            if (meta?.files?.some(file => file.path === '/umd/keplergl.min.css')) {{
              stylesheet.href = href;
            }}
          }})
          .catch(() => {{}}); // Optional styles must not prevent the map from opening.
      }}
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
        // H3 and timestamp validation can re-infer every field. Restore pandas
        // types on the new table before layers and filters receive it.
        const pandasDtype = Symbol.for('kepler.gl.pandasDtype');
        const restorePandasTypes = () => next => action => {{
          if (action.type === keplerGl.ActionTypes?.CREATE_NEW_DATASET_SUCCESS) {{
            for (const result of keplerGl.unwrap(action).payload.results || []) {{
              if (result.status !== 'fulfilled') continue;
              const table = result.value;
              let changed = false;
              for (const field of table.fields) {{
                const declared = field[pandasDtype];
                if (!declared) continue;
                delete field[pandasDtype];
                if (field.type !== declared.type) {{
                  Object.assign(field, declared);
                  changed = true;
                }}
              }}
              // Recent renderers also derive coordinate pairs from field types.
              if (changed && table.updateSchema) {{
                table.updateSchema({{fields: table.fields, rows: table.dataContainer.flattenData()}});
              }}
            }}
          }}
          return next(action);
        }};
        return keplerGl.enhanceReduxMiddleware([restorePandasTypes]);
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
          }}));{start_image_export}
        }}, 500);
      }}(KeplerGl, store));
{image_script}    </script>
  </body>
</html>
"""
