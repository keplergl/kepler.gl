# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Export a map as Kepler JSON that kepler.gl can import."""

from __future__ import annotations

import copy
import csv
import datetime
import io
import json
import math
import re
from decimal import Decimal
from typing import Optional

import numpy as np
import pandas as pd
import geopandas as gpd
import pyarrow as pa

from .serializers import (
    _GEOJSON_TYPES,
    _LEADING_ZERO_TEXT,
    _arrow_table_format,
    _decimal_to_json_number,
    _is_complete_digit_wkb,
    _is_duration_dtype,
    _try_parse_geojson,
    serialize_dataframe,
)
from ._html_export import (
    _align_export_dataset_ids,
    _arrow_payload_for_html,
    _dataset_to_geojson,
    _empty_arrow_field,
    _empty_geodataframe_fields,
    _fixup_geojson_columns,
)

_ANALYZER_TYPES = {
    "integer": "INT",
    "real": "FLOAT",
    "boolean": "BOOLEAN",
    "timestamp": "DATETIME",
    "geojson": "GEOMETRY",
    "string": "STRING",
    "array": "ARRAY",
    "object": "OBJECT",
}

_NUMBER_TEXT = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
_INTEGER_TEXT = re.compile(r"[+-]?\d+")
_TIMESTAMP_TEXT = re.compile(
    r"^(?P<date>\d{4}-\d{2}-\d{2})"
    r"(?:T(?P<time>\d{2}:\d{2}:\d{2})(?:\.(?P<frac>\d{1,9}))?)?"
    r"(?P<offset>Z|[+-]\d{2}:?\d{2})?$"
)
_BOOLEAN_TEXT = {"true": True, "false": False, "True": True, "False": False}


def _saved_field(name: str, kind: str, field_format: str = "") -> dict:
    """A v1 field kepler.gl will trust instead of inferring again on import."""
    return {
        "name": name,
        "type": kind,
        "format": field_format,
        "analyzerType": _ANALYZER_TYPES[kind],
    }


def _timestamp_format(values) -> str:
    """Moment format that matches these strings, or '' when they do not agree.

    Import rejects a timestamp whose format does not match the sample, then
    re-infers every column. An empty format would turn a padded id in the same
    table into an integer.
    """
    shapes = []
    for value in values:
        if value is None:
            continue
        if not isinstance(value, str):
            return ""
        match = _TIMESTAMP_TEXT.fullmatch(value)
        if not match:
            return ""
        if not match.group("time"):
            shapes.append(("date", False))
            continue
        fraction = match.group("frac") or ""
        offset = match.group("offset") or ""
        # The analyzer ignores a trailing Z, and drops a numeric offset once the
        # fraction is longer than six digits.
        zoned = bool(offset) and offset != "Z" and len(fraction) <= 6
        shapes.append(("fraction" if fraction else "second", zoned))
    if not shapes:
        return ""
    kinds = {kind for kind, _zoned in shapes}
    if kinds == {"date"}:
        return "YYYY-M-D"
    if len(kinds) != 1:
        return ""
    zoned_flags = {zoned for _kind, zoned in shapes}
    if len(zoned_flags) != 1:
        return ""
    zoned = True in zoned_flags
    kind = next(iter(kinds))
    if kind == "fraction":
        return "YYYY-M-DTHH:mm:ss.SSSSZZ" if zoned else "YYYY-M-DTHH:mm:ss.SSSS"
    return "YYYY-M-DTHH:mm:ssZZ" if zoned else "YYYY-M-DTH:m:s"


def _apply_timestamp_formats(fields, rows):
    for index, field in enumerate(fields):
        if field.get("type") == "timestamp":
            field["format"] = _timestamp_format(row[index] for row in rows)
    return fields


def _field_from_spec(spec: dict) -> dict:
    return {
        "name": spec["name"],
        "type": spec["type"],
        "format": "",
        "analyzerType": spec["analyzerType"],
    }


def _to_jsonable(value, json_encoder):
    """Return a JSON value, using ``json_encoder`` only for leftovers."""
    if value is None or isinstance(value, str):
        return value
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        number = float(value)
        return number if math.isfinite(number) else None
    if isinstance(value, Decimal):
        return _decimal_to_json_number(value, "value")
    if isinstance(value, (datetime.datetime, datetime.date, datetime.time, pd.Timestamp)):
        if pd.isna(value):
            return None
        return value.isoformat()
    if isinstance(value, dict):
        return {
            key if isinstance(key, str) else json.dumps(key): _to_jsonable(item, json_encoder)
            for key, item in value.items()
        }
    if isinstance(value, (list, tuple)):
        return [_to_jsonable(item, json_encoder) for item in value]
    if json_encoder is None:
        raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")
    converted = json_encoder(value)
    if isinstance(converted, str) or converted is None or isinstance(converted, (int, float, bool)):
        return None if isinstance(converted, float) and not math.isfinite(converted) else converted
    return _to_jsonable(converted, None)


def _is_geojson_value(value) -> bool:
    if isinstance(value, dict):
        return value.get("type") in _GEOJSON_TYPES
    if isinstance(value, str):
        return _try_parse_geojson(value) is not None or _is_complete_digit_wkb(value)
    return False


def _kind_from_values(values) -> str:
    present = [value for value in values if value is not None]
    if not present:
        return "string"
    if all(type(value) is bool for value in present):
        return "boolean"
    if all(type(value) is int for value in present):
        return "integer"
    if all(type(value) in (int, float) for value in present):
        return "real"
    if all(_is_geojson_value(value) for value in present):
        return "geojson"
    if all(isinstance(value, str) for value in present):
        return "string"
    if all(isinstance(value, dict) for value in present):
        return "object"
    if all(isinstance(value, list) for value in present):
        return "array"
    return "string"


def _dtype_kind(dtype) -> Optional[str]:
    value_dtype = dtype.categories.dtype if isinstance(dtype, pd.CategoricalDtype) else dtype
    if isinstance(value_dtype, (pd.IntervalDtype, pd.PeriodDtype)):
        return "string"
    # Serialized durations are nanosecond integers, or text when that overflows.
    if _is_duration_dtype(value_dtype):
        return None
    if pd.api.types.is_bool_dtype(value_dtype):
        return "boolean"
    if pd.api.types.is_integer_dtype(value_dtype):
        return "integer"
    if pd.api.types.is_float_dtype(value_dtype):
        return "real"
    if pd.api.types.is_datetime64_any_dtype(value_dtype):
        return "timestamp"
    if isinstance(value_dtype, gpd.array.GeometryDtype):
        return "geojson"
    return None


def _check_js_safe_integers(table: pa.Table) -> None:
    import pyarrow.compute as pc

    for field, column in zip(table.schema, table.columns):
        if pa.types.is_int64(field.type) or pa.types.is_uint64(field.type):
            bounds = pc.min_max(column).as_py()
            if any(value is not None and abs(value) > 2**53 - 1 for value in bounds.values()):
                raise ValueError(f"column {field.name!r} exceeds the JavaScript safe integer range")


def _features_from_geojson(geojson: dict):
    """Match ``@mapbox/geojson-normalize`` for the documents HTML export accepts."""
    if not isinstance(geojson, dict):
        return None
    kind = geojson.get("type")
    if kind == "FeatureCollection":
        features = geojson.get("features")
        return features if isinstance(features, list) else None
    if kind == "Feature":
        return [geojson]
    if kind in _GEOJSON_TYPES:
        return [{"type": "Feature", "geometry": geojson, "properties": {}}]
    return None


def _geojson_records(geojson: dict, json_encoder):
    """Rows shaped like ``processGeojson``: the feature, then its properties."""
    features = _features_from_geojson(geojson)
    if features is None:
        raise ValueError("dataset is not GeoJSON")

    prop_names: list[str] = []
    seen = set()
    kept = []
    for feature in features:
        if not isinstance(feature, dict):
            continue
        geometry = feature.get("geometry")
        # Keep a feature that has a geometry, and an unlocated Feature whose
        # geometry is explicitly null. A missing geometry key is not a row.
        if not (
            geometry
            or (feature.get("type") == "Feature" and "geometry" in feature and geometry is None)
        ):
            continue
        properties = feature.get("properties")
        properties = properties if isinstance(properties, dict) else {}
        row_props = {}
        for key, raw in properties.items():
            name = key if isinstance(key, str) else json.dumps(key)
            if name == "_geojson":
                continue
            row_props[name] = _to_jsonable(raw, json_encoder)
            if name not in seen:
                seen.add(name)
                prop_names.append(name)
        stored = {
            "type": "Feature",
            "geometry": _to_jsonable(geometry, json_encoder),
            "properties": {},
        }
        if "id" in feature:
            stored["id"] = _to_jsonable(feature["id"], json_encoder)
        kept.append((stored, row_props))

    # A later feature can introduce a property. Fill it on earlier features too.
    for stored, props in kept:
        stored["properties"] = {name: props.get(name) for name in prop_names}

    fields = [_saved_field("_geojson", "geojson")]
    fields.extend(
        _saved_field(name, _kind_from_values([props.get(name) for _, props in kept]))
        for name in prop_names
    )
    rows = [
        [stored, *[props.get(name) for name in prop_names]]
        for stored, props in kept
    ]
    return fields, rows, set(prop_names)


def _frame_records(frame: pd.DataFrame, json_encoder):
    table = serialize_dataframe(frame, "dataset")["data"]
    columns = table["columns"]
    rows = [[_to_jsonable(cell, json_encoder) for cell in row] for row in table["data"]]
    intervals = set(table.get("intervalColumns", []))
    missing_floats = set(table.get("missingFloatColumns", []))
    fields = []
    for index, name in enumerate(columns):
        if index in intervals:
            kind = "string"
        elif index in missing_floats:
            kind = "real"
        else:
            kind = _dtype_kind(frame.dtypes.iloc[index])
            if kind is None:
                kind = _kind_from_values([row[index] for row in rows])
            elif kind == "string" and rows:
                # Period and interval labels stay text. Geometry stored as objects does not.
                inferred = _kind_from_values([row[index] for row in rows])
                if inferred == "geojson":
                    kind = inferred
        fields.append(_saved_field(name, kind))
    return _apply_timestamp_formats(fields, rows), rows, None


def _interpret_text_column(values):
    present = [value for value in values if value is not None]
    if present and all(value in _BOOLEAN_TEXT for value in present):
        return "boolean", [None if value is None else _BOOLEAN_TEXT[value] for value in values]
    if present and all(_is_complete_digit_wkb(value) for value in present):
        return "geojson", list(values)
    if present and all(_try_parse_geojson(value) is not None for value in present):
        return "geojson", list(values)
    if any(
        _LEADING_ZERO_TEXT.fullmatch(value) and not _is_complete_digit_wkb(value)
        for value in present
    ):
        return "string", list(values)

    numbers = []
    any_float = False
    for value in values:
        if value is None:
            numbers.append(None)
            continue
        if _INTEGER_TEXT.fullmatch(value):
            numbers.append(int(value))
            continue
        if _NUMBER_TEXT.fullmatch(value):
            number = float(value)
            if math.isfinite(number):
                numbers.append(number)
                any_float = True
                continue
        return "string", list(values)
    if not present:
        return "string", list(values)
    return ("real" if any_float else "integer"), numbers


def _csv_records(text: str):
    rows = list(csv.reader(io.StringIO(text)))
    if not rows:
        return [], [], None
    header = [str(name) for name in rows[0]]
    width = len(header)
    body = []
    for row in rows[1:]:
        cells = [cell if cell != "" else None for cell in row[:width]]
        if len(cells) < width:
            cells.extend([None] * (width - len(cells)))
        body.append(cells)
    columns = list(zip(*body)) if body else [() for _ in header]
    interpreted = [_interpret_text_column(list(column)) for column in columns]
    fields = [_saved_field(name, kind) for name, (kind, _) in zip(header, interpreted)]
    data = [
        [interpreted[index][1][row_index] for index in range(width)]
        for row_index in range(len(body))
    ]
    return fields, data, None


def _scalar_arrow_records(table: pa.Table, json_encoder):
    _check_js_safe_integers(table)
    specs = [_empty_arrow_field(field) for field in table.schema]
    kinds = [spec["type"] for spec in specs]
    raw_rows = zip(*(column.to_pylist() for column in table.columns)) if table.num_columns else []
    rows = []
    for raw in raw_rows:
        row = []
        for cell, kind in zip(raw, kinds):
            value = _to_jsonable(cell, json_encoder)
            if kind == "string" and value is not None and not isinstance(value, str):
                value = str(value)
            row.append(value)
        rows.append(row)
    return _apply_timestamp_formats([_field_from_spec(spec) for spec in specs], rows), rows, None


def _dataset_records(name: str, dataset, json_encoder):
    """Return saved fields, rows, and the geometry column used to restore layers."""
    if isinstance(dataset, pa.Table):
        try:
            if not dataset.num_rows:
                fields = [_field_from_spec(_empty_arrow_field(field)) for field in dataset.schema]
                return fields, [], None
            if _arrow_table_format(dataset) == "arrow":
                return _scalar_arrow_records(dataset, json_encoder)
            _processor, payload, active = _arrow_payload_for_html(dataset, json_encoder)
            fields, rows, properties = _geojson_records(payload, json_encoder)
            return fields, rows, active if active is not None else properties
        except Exception as exc:
            raise ValueError(f"Cannot export PyArrow dataset {name!r} to JSON: {exc}") from exc

    if isinstance(dataset, gpd.GeoDataFrame) and len(dataset) == 0:
        try:
            fields = [_field_from_spec(field) for field in _empty_geodataframe_fields(dataset)]
        except Exception as exc:
            raise ValueError(
                f"Cannot export GeoDataFrame dataset {name!r} to JSON: {exc}"
            ) from exc
        return fields, [], None

    geojson = _dataset_to_geojson(dataset, json_encoder=json_encoder)
    if geojson is not None:
        return _geojson_records(geojson, json_encoder)

    if isinstance(dataset, pd.DataFrame):
        return _frame_records(dataset, json_encoder)
    if isinstance(dataset, str):
        return _csv_records(dataset)
    return None


def _saved_config(config: Optional[dict]) -> dict:
    """Return the ``{version, config}`` object ``processKeplerglJSON`` loads."""
    if not isinstance(config, dict) or not config:
        return {"version": "v1", "config": {}}
    inner = config.get("config")
    version = config.get("version")
    if version in ("v0", "v1") and isinstance(inner, dict):
        saved = {"version": version, "config": inner}
    else:
        saved = {"version": "v1", "config": config}
    return copy.deepcopy(saved)


def export_map_json(
    data: Optional[dict],
    config: Optional[dict],
    json_encoder=str,
    app_name: str = "kepler.gl",
) -> dict:
    """Build a Kepler JSON document containing the datasets and the map config.

    kepler.gl imports this file through its saved-map loader. Dataset ids match
    the ``dataId`` values layers and filters already use, and ``mapState`` is
    the saved camera. A single dataset whose name differs from the one
    ``dataId`` in ``config`` is written under that id.

    Args:
        data: Dict of dataset name to data. ``None`` exports no datasets.
        config: Map config, either the widget's ``{version, config}`` object or
            the inner ``{visState, mapState, mapStyle}`` object.
        json_encoder: Fallback for values JSON cannot encode, such as a
            ``datetime`` in a GeoDataFrame. Defaults to ``str``. Pass ``None``
            to raise on those values instead.
        app_name: Application name stored in the file's ``info`` block.
    """
    if data is None:
        data = {}
    data = _align_export_dataset_ids(data, config, export_name="save_to_json")
    datasets = []
    geometry_columns = {}
    for name, dataset in data.items():
        records = _dataset_records(name, dataset, json_encoder)
        if records is None:
            continue
        fields, rows, geometry = records
        dataset_id = name if isinstance(name, str) else str(name)
        datasets.append({
            "version": "v1",
            "data": {
                "id": dataset_id,
                "label": dataset_id,
                "allData": rows,
                "fields": fields,
            },
        })
        if geometry is not None:
            geometry_columns[dataset_id] = geometry

    saved = _fixup_geojson_columns(_saved_config(config), geometry_columns)
    return {
        "datasets": datasets,
        "config": saved,
        "info": {
            "app": "kepler.gl",
            "created_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
            "source": "kepler.gl",
            "appName": app_name,
        },
    }


def export_map_json_text(
    data: Optional[dict],
    config: Optional[dict],
    json_encoder=str,
    app_name: str = "kepler.gl",
) -> str:
    """Serialize :func:`export_map_json` as one JSON document."""
    document = export_map_json(
        data, config, json_encoder=json_encoder, app_name=app_name
    )
    return json.dumps(document, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
