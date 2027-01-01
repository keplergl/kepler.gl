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

import geopandas as gpd
import numpy as np
import pandas as pd
import pyarrow as pa
from shapely import wkt
from shapely.errors import ShapelyError

from .serializers import (
    _GEOJSON_TYPES,
    _LEADING_ZERO_TEXT,
    _arrow_table_format,
    _datetime_to_json,
    _decimal_to_json_number,
    _is_complete_digit_wkb,
    _is_duration_dtype,
    _try_parse_geojson,
    _serialize_dataframe_json,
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
    "date": "DATE",
    "h3": "H3",
    "string": "STRING",
    "array": "ARRAY",
    "object": "OBJECT",
}

_JS_SAFE_INTEGER = 2**53 - 1
_NUMBER_TEXT = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
_INTEGER_TEXT = re.compile(r"[+-]?\d+")
_DATE_TEXT = re.compile(r"\d{4}-\d{2}-\d{2}")
_TIMESTAMP_TEXT = re.compile(
    r"\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?"
)
_CLOCK_TEXT = re.compile(r"\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?")
_WKT_PREFIX = re.compile(r"^(?:POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\b", re.I)
_CSV_NULLS = {"", "null", "NULL", "Null", "NaN", "/N"}
_BOOLEAN_TEXT = {"true": True, "false": False, "True": True, "False": False}


def _saved_field(name: str, kind: str, field_format: str = "") -> dict:
    """A v1 field kepler.gl will trust instead of inferring again on import."""
    return {
        "name": name,
        "type": kind,
        "format": field_format,
        "analyzerType": _ANALYZER_TYPES[kind],
    }


def _temporal_column(values, sample, declared_type, clock_day):
    """Return metadata and values that the JS importer validates as one format."""
    if _DATE_TEXT.fullmatch(sample) and all(
        value is None or _DATE_TEXT.fullmatch(value) for value in values
    ):
        try:
            for value in values:
                if value is not None:
                    datetime.date.fromisoformat(value)
        except ValueError:
            return None
        kind = "timestamp" if declared_type == "timestamp" else "date"
        return kind, "YYYY-M-D", values

    if _CLOCK_TEXT.fullmatch(sample):
        if not all(value is None or _CLOCK_TEXT.fullmatch(value) for value in values):
            return None
        try:
            for value in values:
                if value is not None:
                    datetime.time.fromisoformat(value[:8])
        except ValueError:
            return None
        # A date makes nanosecond clocks readable by the saved-map analyzer.
        # Keep the filter's UTC day, or use the epoch day used by Kepler JSON
        # for an unfiltered Arrow time-of-day column.
        clocks = [None if v is None else clock_day + "T" + (v if "." in v else v + ".0")
                  for v in values]
        return "timestamp", "YYYY-M-DTHH:mm:ss.SSSS", clocks

    if not (_TIMESTAMP_TEXT.fullmatch(sample) or _DATE_TEXT.fullmatch(sample)):
        return None
    normalized = []
    for value in values:
        if value is None:
            normalized.append(None)
            continue
        if not (_TIMESTAMP_TEXT.fullmatch(value) or _DATE_TEXT.fullmatch(value)):
            return None
        try:
            stamp = pd.Timestamp(value)
        except (ValueError, OverflowError):
            return None
        # Moment's fractional-second format can discard an offset after six
        # digits. Convert zoned values to UTC before formatting at full precision.
        zoned = stamp.tzinfo is not None
        if zoned:
            stamp = stamp.tz_convert("UTC").tz_localize(None)
        precision = "nanoseconds" if stamp.nanosecond else "microseconds"
        normalized.append(stamp.isoformat(timespec=precision) + ("Z" if zoned else ""))
    return "timestamp", "YYYY-M-DTHH:mm:ss.SSSS", normalized


def _clock_filter_days(saved):
    days = {}
    filters = (saved["config"].get("visState") or {}).get("filters") or []
    for filt in filters:
        if not isinstance(filt, dict) or filt.get("type") != "timeRange":
            continue
        bounds = filt.get("value")
        if not isinstance(bounds, list) or not bounds or not isinstance(bounds[0], (int, float)):
            continue
        try:
            day = datetime.datetime.fromtimestamp(bounds[0] / 1000, datetime.timezone.utc).date()
        except (ValueError, OverflowError, OSError):
            continue
        ids, names = filt.get("dataId"), filt.get("name")
        if isinstance(ids, list) and isinstance(names, list):
            days.update(dict.fromkeys(zip(ids, names), day.isoformat()))
    return days


def _finish_saved_fields(fields, rows, dataset_id, clock_days, infer_numbers):
    for index, field in enumerate(fields):
        if field["type"] not in ("string", "timestamp"):
            continue
        values = [row[index] for row in rows]
        present = [value for value in values if value is not None]
        if not present or not all(isinstance(value, str) for value in present):
            continue
        if field["type"] == "string":
            if _is_h3(present[0]):
                fields[index] = _saved_field(field["name"], "h3")
                continue
            if all(_is_geojson_value(value) for value in present):
                fields[index] = _saved_field(field["name"], "geojson")
                continue
        day = clock_days.get((dataset_id, field["name"]), "1970-01-01")
        temporal = _temporal_column(values, present[0], field["type"], day)
        if temporal is not None:
            kind, fmt, normalized = temporal
        elif infer_numbers and field["type"] == "string":
            kind, normalized = _interpret_text_column(values)
            if kind == "string":
                continue
            fmt = ""
        else:
            continue
        fields[index] = _saved_field(field["name"], kind, fmt)
        for row, value in zip(rows, normalized):
            row[index] = value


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
        # Match the saved-map schema's handling of BigInt, including nested cells.
        number = int(value)
        return number if abs(number) <= _JS_SAFE_INTEGER else str(number)
    if isinstance(value, (float, np.floating)):
        number = float(value)
        return number if math.isfinite(number) else None
    if isinstance(value, Decimal):
        return _to_jsonable(_decimal_to_json_number(value, "value"), json_encoder)
    if isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
        if pd.isna(value):
            return None
        return value.isoformat()
    if isinstance(value, dict):
        return {
            key if isinstance(key, str) else json.dumps(key): _to_jsonable(item, json_encoder)
            for key, item in value.items()
        }
    if isinstance(value, np.ndarray):
        return _to_jsonable(value.tolist(), json_encoder)
    if isinstance(value, (list, tuple)):
        return [_to_jsonable(item, json_encoder) for item in value]
    if json_encoder is None:
        raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")
    converted = json_encoder(value)
    return _to_jsonable(converted, None)


# H3 cell-mode layout: https://h3geo.org/docs/core-library/h3Indexing/
_H3_CELL_HEX = re.compile(r"0?8[0-9a-fA-F]{14}")
_H3_PENTAGON_BASE_CELLS = {4, 14, 24, 38, 49, 58, 63, 72, 83, 97, 107, 117}


def _is_h3(value):
    if not _H3_CELL_HEX.fullmatch(value):
        return False
    index = int(value, 16)
    resolution = (index >> 52) & 0xF
    base_cell = (index >> 45) & 0x7F
    if base_cell >= 122:
        return False

    # Each three-bit digit describes one level. Unused levels contain 7.
    digits = format(index & ((1 << 45) - 1), "015o")
    active = digits[:resolution]
    if "7" in active or digits[resolution:] != "7" * (15 - resolution):
        return False
    # Pentagon base cells omit the branch whose first non-center digit is 1.
    return base_cell not in _H3_PENTAGON_BASE_CELLS or not active.lstrip("0").startswith("1")


def _is_geojson_value(value) -> bool:
    if isinstance(value, dict):
        return value.get("type") in _GEOJSON_TYPES
    if not isinstance(value, str):
        return False
    value = value.strip()
    if value.startswith("{"):
        return _try_parse_geojson(value) is not None
    if _WKT_PREFIX.match(value):
        try:
            wkt.loads(value)
            return True
        except (ValueError, ShapelyError):
            return False
    return _is_complete_digit_wkb(value)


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
    if all(isinstance(value, str) for value in present):
        return "string"
    if all(_is_geojson_value(value) for value in present):
        return "geojson"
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

    prop_names = {}
    kept = []
    for feature in features:
        if not isinstance(feature, dict):
            continue
        geometry = feature.get("geometry")
        if not geometry and not (
            feature.get("type") == "Feature" and "geometry" in feature and geometry is None
        ):
            continue
        stored = _to_jsonable(feature, json_encoder)
        if not isinstance(stored.get("properties"), dict):
            stored["properties"] = {}
        # Keep the original feature, including its id, bbox and foreign members.
        # The reserved name is available inside the feature but not as another column.
        prop_names.update(dict.fromkeys(name for name in stored["properties"] if name != "_geojson"))
        kept.append(stored)

    rows = [[feature, *[feature["properties"].get(name) for name in prop_names]] for feature in kept]
    fields = [_saved_field("_geojson", "geojson")]
    for index, name in enumerate(prop_names, start=1):
        fields.append(_saved_field(name, _kind_from_values([row[index] for row in rows])))
    return fields, rows, set(prop_names)


def _frame_records(frame: pd.DataFrame, json_encoder):
    table = _serialize_dataframe_json(frame, "dataset", _datetime_to_json)["data"]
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
        fields.append(_saved_field(name, kind))
    return fields, rows, None


def _interpret_text_column(values):
    present = [value for value in values if value is not None]
    if present and all(value in _BOOLEAN_TEXT for value in present):
        return "boolean", [None if value is None else _BOOLEAN_TEXT[value] for value in values]
    if any(_LEADING_ZERO_TEXT.fullmatch(v) for v in present):
        return "string", values

    numbers = []
    any_float = False
    for value in values:
        if value is None:
            numbers.append(None)
            continue
        if _INTEGER_TEXT.fullmatch(value):
            if len(value.lstrip("+-")) > 16 or abs(int(value)) > _JS_SAFE_INTEGER:
                return "string", values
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
    # Match processCsvData's first-line column count and tie order. A quoted
    # delimiter in a header is part of its field name.
    header_line = io.StringIO(text, newline="").readline()
    delimiter = max(",\t;|", key=lambda sep: len(next(csv.reader([header_line], delimiter=sep))))
    rows = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter))
    if not rows:
        return [], [], None
    header = [str(name) for name in rows[0]]
    width = len(header)
    body = []
    for row in rows[1:]:
        cells = [None if cell in _CSV_NULLS else cell for cell in row[:width]]
        if len(cells) < width:
            cells.extend([None] * (width - len(cells)))
        body.append(cells)
    return [_saved_field(name, "string") for name in header], body, None


def _contains_arrow_map(dtype) -> bool:
    dtype = getattr(dtype, "storage_type", dtype)
    if pa.types.is_map(dtype):
        return True
    # Lists of every kind, and dictionary or run-end encoded values.
    value_type = getattr(dtype, "value_type", None)
    if value_type is not None:
        return _contains_arrow_map(value_type)
    # Structs and unions.
    return any(_contains_arrow_map(dtype.field(index).type) for index in range(dtype.num_fields))


def _arrow_value_with_dicts(scalar):
    """Return ``scalar.as_py()`` with maps as dicts instead of lists of pairs.

    Matches ``as_py(maps_as_pydicts="strict")``, which needs PyArrow 20.
    """
    if scalar is None or not scalar.is_valid:
        return None
    if isinstance(scalar, pa.MapScalar):
        result = {}
        for key, item in zip(scalar.values.field(0), scalar.values.field(1)):
            key = key.as_py()
            if key in result:
                raise ValueError(f"an Arrow map has the key {key!r} more than once")
            result[key] = _arrow_value_with_dicts(item)
        return result
    if isinstance(scalar, pa.StructScalar):
        names = [scalar.type.field(index).name for index in range(scalar.type.num_fields)]
        if len(set(names)) != len(names):
            raise ValueError("an Arrow struct has the same field name more than once")
        return {name: _arrow_value_with_dicts(scalar[index]) for index, name in enumerate(names)}
    if isinstance(scalar, pa.ListScalar):
        return [_arrow_value_with_dicts(value) for value in scalar.values]
    if isinstance(scalar, (pa.DictionaryScalar, pa.ExtensionScalar,
                           pa.RunEndEncodedScalar, pa.UnionScalar)):
        return _arrow_value_with_dicts(scalar.value)
    return scalar.as_py()


def _scalar_arrow_records(table: pa.Table, json_encoder):
    specs = [_empty_arrow_field(field) for field in table.schema]
    kinds = [spec["type"] for spec in specs]
    columns = []
    for column in table.columns:
        # Python time objects truncate Arrow nanoseconds. Arrow's own formatter
        # retains them. Map cells should arrive in JS as objects, including nested maps.
        if pa.types.is_time(column.type):
            column = column.cast(pa.string())
        if _contains_arrow_map(column.type):
            columns.append([_arrow_value_with_dicts(cell) for cell in column])
        else:
            columns.append(column.to_pylist())
    raw_rows = zip(*columns)
    rows = []
    for raw in raw_rows:
        row = []
        for cell, kind in zip(raw, kinds):
            value = _to_jsonable(cell, json_encoder)
            if kind == "string" and value is not None and not isinstance(value, str):
                value = str(value)
            row.append(value)
        rows.append(row)
    return [_field_from_spec(spec) for spec in specs], rows, None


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
    raise ValueError(f"Cannot export dataset {name!r} to JSON: unsupported dataset")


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
    saved = _saved_config(config)
    clock_days = _clock_filter_days(saved)
    datasets = []
    geometry_columns = {}
    for name, dataset in data.items():
        fields, rows, geometry = _dataset_records(name, dataset, json_encoder)
        dataset_id = str(name)
        infer_numbers = not isinstance(dataset, (gpd.GeoDataFrame, pa.Table))
        _finish_saved_fields(fields, rows, dataset_id, clock_days, infer_numbers)
        if geometry is not None:
            names = [field["name"] for field in fields[1:]]
            for row in rows:
                row[0]["properties"].update(zip(names, row[1:]))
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

    saved = _fixup_geojson_columns(saved, geometry_columns)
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
