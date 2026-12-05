# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Data serialization for Python <-> JavaScript communication."""

import base64
import datetime
import json
import math
import re
import sys
from decimal import Decimal, InvalidOperation, localcontext
from typing import Any, Optional, Union

import numpy as np
import pandas as pd
import geopandas as gpd
import pyarrow as pa
from shapely import wkb
from shapely.errors import ShapelyError

DEBUG = False

def _debug(msg):
    if DEBUG:
        print(f"[keplergl-serializer] {msg}")


def _arrow_table_to_base64(table: pa.Table) -> str:
    """Serialize an Arrow table to a base64-encoded IPC stream."""
    # IPC can describe one dictionary encoding per field. Flatten any additional
    # levels in the dictionary values before writing, retaining the outer indices.
    for i, field in enumerate(table.schema):
        dtype = field.type
        while pa.types.is_dictionary(dtype) and pa.types.is_dictionary(dtype.value_type):
            dtype = pa.dictionary(dtype.index_type, dtype.value_type.value_type, dtype.ordered)
            chunks = []
            for chunk in table.column(i).chunks:
                inner = chunk.dictionary
                values = inner.dictionary.take(inner.indices)
                chunks.append(pa.DictionaryArray.from_arrays(
                    chunk.indices, values, ordered=dtype.ordered,
                ))
            table = table.set_column(i, field.with_type(dtype), pa.chunked_array(chunks, type=dtype))
    sink = pa.BufferOutputStream()
    with pa.ipc.new_stream(sink, table.schema) as writer:
        writer.write_table(table)
    return base64.b64encode(sink.getvalue().to_pybytes()).decode("utf-8")


# Geometry objects are valid GeoJSON documents, same as Feature and FeatureCollection.
_GEOJSON_TYPES = {
    "FeatureCollection",
    "Feature",
    "Point",
    "MultiPoint",
    "LineString",
    "MultiLineString",
    "Polygon",
    "MultiPolygon",
    "GeometryCollection",
}


def _try_parse_geojson(data: str) -> Optional[dict]:
    """Try to parse a string as GeoJSON. Returns parsed dict if valid GeoJSON, None otherwise."""
    try:
        parsed = json.loads(data)
        if isinstance(parsed, dict) and parsed.get("type") in _GEOJSON_TYPES:
            return parsed
    except (json.JSONDecodeError, TypeError):
        pass
    return None


def _use_arrow_for_dataset(widget, name: str) -> bool:
    """Widget-level default, unless add_data set a choice for this dataset."""
    if widget is None:
        return False
    overrides = getattr(widget, "_dataset_use_arrow", None)
    if isinstance(overrides, dict) and name in overrides:
        return bool(overrides[name])
    return bool(getattr(widget, "_use_arrow", False))


def data_to_json(data: dict, widget) -> dict:
    """Serialize Python data for JavaScript consumption."""
    _debug(f"data_to_json called with {len(data)} datasets")
    result = {}
    for name, dataset in data.items():
        _debug(f"  Serializing dataset '{name}' of type {type(dataset).__name__}")
        use_arrow = _use_arrow_for_dataset(widget, name)
        result[name] = serialize_dataset(dataset, name, use_arrow=use_arrow)
        _debug(f"  Result format: {result[name].get('format')}")
    _debug(f"data_to_json result: {list(result.keys())}")
    return result


def data_from_json(data: dict, widget) -> dict:
    """Deserialize JavaScript data to Python (passthrough)."""
    return data


_GEOARROW_EXTENSION_KEY = b"ARROW:extension:name"
_GEOARROW_METADATA_KEY = b"ARROW:extension:metadata"


def _field_extension_name(field: pa.Field) -> Optional[str]:
    """Return an Arrow field's extension name, when it has one."""
    extension_name = getattr(field.type, "extension_name", None)
    if isinstance(extension_name, str) and extension_name:
        return extension_name
    metadata = field.metadata or {}
    raw = metadata.get(_GEOARROW_EXTENSION_KEY)
    if isinstance(raw, bytes):
        return raw.decode("utf-8")
    if isinstance(raw, str):
        return raw
    return None


def _arrow_table_format(table: pa.Table) -> str:
    """Use geoarrow when any column carries GeoArrow extension metadata."""
    for field in table.schema:
        extension_name = _field_extension_name(field)
        if extension_name and extension_name.startswith("geoarrow"):
            return "geoarrow"
    return "arrow"


def serialize_arrow_table(table: pa.Table, name: str) -> dict:
    """Serialize a PyArrow table as base64-encoded Arrow IPC.

    The widget already decodes this payload for ``arrow`` and ``geoarrow``.
    ``use_arrow`` does not apply: a table is already Arrow. GeoArrow columns
    in another CRS are reprojected to longitude and latitude. The caller's
    table is left unchanged.
    """
    table = _reproject_geoarrow_table(table)
    _debug(f"serialize_arrow_table: {table.num_columns} columns, {table.num_rows} rows")
    return {
        "id": name,
        "data": _arrow_table_to_base64(table),
        "format": _arrow_table_format(table),
    }


def serialize_dataset(data: Any, name: str, use_arrow: bool = False) -> dict:
    """Serialize a single dataset."""
    if isinstance(data, gpd.GeoDataFrame):
        return serialize_geodataframe(data, name)
    elif isinstance(data, pd.DataFrame):
        return serialize_dataframe(data, name, use_arrow=use_arrow)
    elif isinstance(data, pa.Table):
        return serialize_arrow_table(data, name)
    elif isinstance(data, str):
        geojson_data = _try_parse_geojson(data)
        if geojson_data is not None:
            _debug(f"  Detected GeoJSON string for '{name}'")
            return {"id": name, "data": geojson_data, "format": "geojson"}
        return {"id": name, "data": data, "format": "csv"}
    elif isinstance(data, dict):
        return {"id": name, "data": data, "format": "geojson"}
    else:
        raise ValueError(f"Unsupported data type: {type(data)}")


# The widget reads JSON numbers as JavaScript doubles.
_MAX_JSON_NUMBER = Decimal.from_float(sys.float_info.max)


def _decimal_to_json_number(value: Decimal, column: str):
    """Convert a Decimal to a value Jupyter can send as JSON.

    ``decimal.Decimal`` is not a ``numbers.Real``, so the kernel's JSON encoder
    rejects it. Integral values are sent as ``int`` so the JSON text keeps them
    exact. Other finite values are sent as ``float``, which is the number the
    map can plot. Non-finite values are null, matching NaN. A finite value that
    does not fit in a JSON number fails before sync.
    """
    if not value.is_finite():
        return None
    if value.copy_abs() <= _MAX_JSON_NUMBER:
        if value == value.to_integral_value():
            return int(value)
        number = float(value)
        if number != 0:
            return number

    shown = str(value)
    if len(shown) > 80:
        shown = shown[:77] + "..."
    raise ValueError(
        f"Column '{column}' contains Decimal value {shown}, which is outside "
        "the range of a JSON number. Convert that column to strings, or scale "
        "the values, before adding the dataset."
    )


def _interval_labels(column, dtype):
    """Yield bin labels Jupyter can send as JSON.

    ``pandas.Interval`` is not a JSON value. ``pd.cut`` stores those bins as
    categories, and the kernel rejects them while syncing the widget. Missing
    bins stay null. Labels come from the categories themselves: iterating a
    categorical series turns integer endpoints into floats when a bin is
    missing, so ``(0, 10]`` would be sent as ``(0.0, 10.0]``.
    """
    if isinstance(dtype, pd.CategoricalDtype):
        bins = column.cat.remove_unused_categories()
        labels = [str(category) for category in bins.cat.categories]
        for code in bins.cat.codes.to_numpy():
            yield None if code < 0 else labels[int(code)]
    else:
        for value in column:
            yield None if pd.isna(value) else str(value)


def _is_duration_dtype(dtype) -> bool:
    """True for NumPy timedelta64 and Arrow duration dtypes."""
    if pd.api.types.is_timedelta64_dtype(dtype):
        return True
    arrow_type = getattr(dtype, "pyarrow_dtype", None)
    return arrow_type is not None and pa.types.is_duration(arrow_type)


def _is_time_dtype(dtype) -> bool:
    """Whether the dtype declares a clock even when every row is missing."""
    if isinstance(dtype, pd.CategoricalDtype):
        categories = dtype.categories
        dtype = categories.dtype
        if dtype == object and categories.inferred_type == "time":
            return all(value.tzinfo is None for value in categories)
    arrow_type = getattr(dtype, "pyarrow_dtype", None)
    if arrow_type is not None and pa.types.is_dictionary(arrow_type):
        arrow_type = arrow_type.value_type
    return arrow_type is not None and pa.types.is_time(arrow_type)


def _datetime_to_json(value):
    if pd.isna(value):
        return None
    if isinstance(value, np.datetime64):
        # Object cells can retain NumPy scalars at their original precision.
        unit, _ = np.datetime_data(np.promote_types(value.dtype, "datetime64[us]"))
        return np.datetime_as_string(value, unit=unit)
    if not isinstance(value, datetime.datetime):
        # Pandas also classifies Arrow date32/date64 as datetime dtypes.
        return value.isoformat()

    timespec = "nanoseconds" if getattr(value, "nanosecond", 0) else "microseconds"
    stamp = value.isoformat(timespec=timespec)
    # Match the compact offset (%z) used by regular datetime columns. Only
    # the offset can contain colons after the fractional-second separator.
    seconds, fraction_and_offset = stamp.split(".", 1)
    return f"{seconds}.{fraction_and_offset.replace(':', '')}"


def _duration_to_json(value):
    """Return a duration as integer nanoseconds, or a string if that overflows.

    ``datetime.timedelta`` and ``pandas.Timedelta`` are not JSON values, and
    Jupyter rejects them while syncing the widget. Nanoseconds match the
    integers NumPy already produces for ``timedelta64[ns]``. Keep the duration's
    text if pandas cannot represent it or convert it to nanoseconds.
    """
    if pd.isna(value):
        return None
    try:
        value = pd.Timedelta(value)
        return value.value
    except (ValueError, OverflowError):
        # Conversion can fail either in the constructor or when reading .value.
        return str(value)


def _arrow_duration_values(column, unit):
    # Reading Arrow durations as Python timedeltas can overflow before conversion.
    # Work with the stored counts so even the minimum int64 is distinct from null.
    scale = {"s": 10**9, "ms": 10**6, "us": 10**3, "ns": 1}[unit]
    for count in pa.array(column).cast(pa.int64()).to_pylist():
        if count is None:
            yield None
        else:
            ns = count * scale
            yield ns if -(2**63) <= ns < 2**63 else f"{count} {unit}"


def _column_name_level(label: Any):
    """One column label, or one MultiIndex level, in Arrow's string form.

    ``None`` and NaN stay as themselves inside a tuple so ``str(tuple(...))``
    matches the field names ``pyarrow.Table.from_pandas`` already produces.
    """
    if isinstance(label, str):
        return label
    if isinstance(label, bytes):
        return label.decode("utf-8")
    if isinstance(label, tuple):
        return str(tuple(_column_name_level(part) for part in label))
    if label is None or (isinstance(label, float) and math.isnan(label)):
        return label
    return str(label)


def _column_field_names(columns: pd.Index, *, allow_duplicate_labels=False) -> list[str]:
    """Preserve column order and reject ambiguous names introduced by conversion."""
    names = pd.Index([str(_column_name_level(label)) for label in columns])
    for name in names[names.duplicated()].unique():
        # JSON rows are positional and already support repeated original labels.
        if allow_duplicate_labels and len(columns[names == name].unique()) == 1:
            continue
        raise ValueError(
            f"Multiple column labels map to field name {name!r}. "
            "Rename the columns before adding the dataset."
        )
    return names.tolist()


def _json_safe_cell(value, column: str):
    """Return one object-column cell in a form Jupyter can send as JSON.

    The scalars normalized for a typed column can also sit inside a list or
    object. Missing values and non-finite floats become null. Decimals become
    JSON numbers, or fail before sync when they do not fit. Times, durations,
    and periods use the same text or integer form as a typed column.
    """
    if value is None or value is pd.NA or value is pd.NaT:
        return None
    if isinstance(value, datetime.time):
        return value.isoformat()
    if isinstance(value, (datetime.datetime, np.datetime64)):
        return _datetime_to_json(value)
    if isinstance(value, (float, np.floating)):
        return value if np.isfinite(value) else None
    if isinstance(value, Decimal):
        return _decimal_to_json_number(value, column)
    if isinstance(value, (pd.Period, pd.Interval)):
        return str(value)
    if isinstance(value, (datetime.timedelta, np.timedelta64)):
        return _duration_to_json(value)
    if isinstance(value, np.ndarray) and value.dtype.kind == "f":
        return _json_safe_cell(value.tolist(), column)
    # pandas can expose list cells as NumPy arrays. Iterate their original
    # scalars because ndarray.tolist() discards units on sub-nanosecond durations.
    if type(value) is np.ndarray and value.dtype.kind in ("O", "m", "M"):
        if value.ndim == 0:
            return _json_safe_cell(value[()], column)
        return [_json_safe_cell(item, column) for item in value]
    if isinstance(value, (list, tuple)):
        return [_json_safe_cell(item, column) for item in value]
    if isinstance(value, dict):
        return {key: _json_safe_cell(item, column) for key, item in value.items()}
    return value


# Matches padded identifiers, but can also match hex-encoded WKB geometry.
_LEADING_ZERO_TEXT = re.compile(r"[+-]?0\d+")


def _is_complete_digit_wkb(value: str) -> bool:
    # Even an empty WKB collection has a byte order, type and element count.
    if len(value) < 18 or len(value) % 2 or not value.isascii() or not value.startswith(("00", "01")):
        return False
    try:
        raw = bytes.fromhex(value)
        geometry = wkb.loads(raw)
    except (ValueError, ShapelyError, NotImplementedError):
        return False
    # GEOS accepts trailing bytes. A byte-for-byte round trip rules those out.
    # For other encodings (e.g. big-endian WKB), check whether the reader
    # needed the final byte of the input to finish the geometry.
    if geometry.wkb == raw:
        return True
    try:
        wkb.loads(raw[:-1])
    except ShapelyError:
        return True
    return False


def _literal_text_columns(rows, indices):
    """Map candidate field indices to whether a value proves the field is text.

    A complete digit-only WKB is ambiguous and still needs geometry inference.
    CSV null spellings are ordinary text in a DataFrame or Arrow string column.
    """
    candidates = {}
    for index in indices:
        for row in rows:
            value = row[index]
            if not isinstance(value, str):
                continue
            if value in {"", "null", "NULL", "Null", "NaN", "/N"}:
                candidates[index] = True
                break
            if _LEADING_ZERO_TEXT.fullmatch(value):
                candidates[index] = not _is_complete_digit_wkb(value)
                if candidates[index]:
                    break
    return candidates


def serialize_dataframe(df: pd.DataFrame, name: str, use_arrow: bool = False) -> dict:
    """Serialize DataFrame for kepler.gl.

    When use_arrow=True, serializes as Arrow IPC (base64-encoded) which is more
    compact and preserves types better for large numeric datasets.
    When use_arrow=False (default), serializes as JSON columns+rows.
    """
    if use_arrow:
        _column_field_names(df.columns)
        return _serialize_dataframe_arrow(df, name)
    return _serialize_dataframe_json(df, name, _widget_timestamp)


def _widget_timestamp(value):
    # The notebook and HTML loader infer timestamp fields from this wire format,
    # including midnight for pandas columns backed by Arrow date32/date64.
    return None if pd.isna(value) else value.strftime("%Y-%m-%dT%H:%M:%S.%f%z")


def _serialize_dataframe_json(df, name, format_timestamp):
    columns = _column_field_names(df.columns, allow_duplicate_labels=True)
    time_columns = [c for c, dtype in enumerate(df.dtypes) if _is_time_dtype(dtype)]
    values_frame = df
    if time_columns:
        # NumPy conversion can fail on Arrow dictionaries before pandas exposes
        # their time values. Read the original scalars, including nulls, first.
        values_frame = df.copy(deep=False)
        for c in time_columns:
            clocks = [v.isoformat() if isinstance(v, datetime.time) else None for v in df.iloc[:, c]]
            values_frame.isetitem(c, clocks)
    array = values_frame.to_numpy()
    rows = array.tolist()
    interval_columns = []
    for c, dtype in enumerate(df.dtypes):
        value_dtype = dtype.categories.dtype if isinstance(dtype, pd.CategoricalDtype) else dtype
        if dtype != array.dtype and pd.api.types.is_integer_dtype(value_dtype):
            # The common dtype may have rounded integers. Take them from the source column.
            column = df.iloc[:, c]
            if isinstance(dtype, pd.SparseDtype):
                column = column.sparse.to_dense()
            values = column.tolist()
        elif isinstance(dtype, pd.CategoricalDtype) and pd.api.types.is_datetime64_any_dtype(value_dtype):
            # Iterating the categorical directly can turn Arrow nanosecond timestamps into integers.
            values = map(_datetime_to_json, df.iloc[:, c].astype(value_dtype))
        elif pd.api.types.is_datetime64_any_dtype(dtype):
            # Jupyter adds the kernel's UTC offset to naive datetimes, so send ISO strings.
            values = map(format_timestamp, df.iloc[:, c])
        elif _is_duration_dtype(value_dtype):
            column = df.iloc[:, c]
            arrow_type = getattr(value_dtype, "pyarrow_dtype", None)
            if arrow_type is not None:
                values = _arrow_duration_values(column, arrow_type.unit)
            else:
                values = (_duration_to_json(v) for v in column)
        elif isinstance(value_dtype, pd.PeriodDtype):
            values = (None if pd.isna(v) else str(v) for v in df.iloc[:, c])
        elif isinstance(value_dtype, pd.IntervalDtype):
            interval_columns.append(c)
            values = _interval_labels(df.iloc[:, c], dtype)
        else:
            continue
        for row, value in zip(rows, values):
            row[c] = value
    # NaN and NaT are not valid JSON, so send them as null
    # pandas compares object values to detect NaN, which signals on Decimal('sNaN').
    with localcontext() as ctx:
        ctx.traps[InvalidOperation] = False
        missing = df.isna().to_numpy()
    for r, c in zip(*missing.nonzero()):
        rows[r][c] = None
    # JSON numbers have no pandas dtype. Record float columns so the widget
    # keeps them real: whole numbers would otherwise be integers, and a column
    # with no finite value would be a string. Infinities are sent as null.
    # Older widget loaders use missingFloatColumns for the all-null subset.
    float_columns = []
    missing_float_columns = []
    string_or_object_columns = []
    clock_text_columns = []
    for c, dtype in enumerate(df.dtypes):
        value_dtype = dtype.categories.dtype if isinstance(dtype, pd.CategoricalDtype) else dtype
        if pd.api.types.is_string_dtype(value_dtype):
            string_or_object_columns.append(c)
        if pd.api.types.is_float_dtype(value_dtype):
            # Jupyter's fallback encoder would send infinities as strings.
            values = df.iloc[:, c].to_numpy(dtype=value_dtype.type, na_value=np.nan)
            finite = np.isfinite(values)
            float_columns.append(c)
            if not finite.any():
                missing_float_columns.append(c)
            for r in np.flatnonzero(~finite):
                rows[r][c] = None
            continue
        if (
            isinstance(value_dtype, (pd.StringDtype, pd.PeriodDtype, pd.IntervalDtype))
            or _is_duration_dtype(value_dtype)
            or _is_time_dtype(dtype)
            or value_dtype.kind != "O"
        ):
            continue
        column = columns[c]
        has_interval = False
        has_time = False
        only_naive_times = True
        for row in rows:
            cell = row[c]
            if isinstance(cell, datetime.time):
                has_time = True
                if cell.tzinfo is not None:
                    only_naive_times = False
            elif cell is not None:
                only_naive_times = False
            has_interval = has_interval or isinstance(cell, pd.Interval)
            row[c] = _json_safe_cell(cell, column)
        if has_time:
            if only_naive_times:
                time_columns.append(c)
            else:
                # Sampling a clock first can hide a later label or apply a zone.
                clock_text_columns.append(c)
        if has_interval and all(row[c] is None or isinstance(row[c], str) for row in rows):
            interval_columns.append(c)
    text_candidates = _literal_text_columns(rows, string_or_object_columns)
    text_candidates.update(dict.fromkeys(clock_text_columns, True))
    _debug(f"serialize_dataframe: {len(columns)} columns, {len(rows)} rows")
    _debug(f"  columns: {columns}")
    _debug(f"  first row: {rows[0] if rows else 'empty'}")
    return {
        "id": name,
        "data": {
            "columns": columns,
            "data": rows,
            **({"textColumnCandidates": list(text_candidates.items())} if text_candidates else {}),
            **({"intervalColumns": interval_columns} if interval_columns else {}),
            **({"timeColumns": time_columns} if time_columns else {}),
            **({"floatColumns": float_columns} if float_columns else {}),
            **({"missingFloatColumns": missing_float_columns} if missing_float_columns else {}),
        },
        "format": "df",
    }


def _serialize_dataframe_arrow(df: pd.DataFrame, name: str) -> dict:
    """Serialize DataFrame to Arrow IPC format (base64-encoded)."""
    table = pa.Table.from_pandas(df)
    _debug(f"_serialize_dataframe_arrow: {table.num_columns} columns, {table.num_rows} rows")
    return {
        "id": name,
        "data": _arrow_table_to_base64(table),
        "format": "arrow",
    }


def _is_geometry_col(series: pd.Series) -> bool:
    """Return True if the series has a geopandas geometry dtype."""
    return isinstance(series.dtype, gpd.array.GeometryDtype)


def _has_geometry_collection(geom_series: gpd.GeoSeries) -> bool:
    """True when any non-null geometry is a GeometryCollection."""
    return bool((geom_series.geom_type == "GeometryCollection").any())


def _geoseries_to_geoarrow(geom_series: gpd.GeoSeries):
    """Convert a GeoSeries to a GeoArrow array, handling all-null series.

    geoarrow-c rejects the ``geoarrow.geometrycollection`` extension, so a
    column that contains a GeometryCollection is stored as well-known binary.
    The widget already decodes ``geoarrow.wkb``.
    """
    import geoarrow.pyarrow as ga

    if _has_geometry_collection(geom_series) or geom_series.isna().all():
        # Empty and all-null series also have no native type to infer.
        return ga.as_geoarrow(geom_series, type=ga.wkb())
    return ga.as_geoarrow(geom_series)


def _transform_measured_array(native, transformer, has_z):
    """Keep GeoArrow's validity, offsets and measures while transforming positions."""
    if has_z:
        import numpy as np

        *structure, x, y, z, measures = native.geobuffers()
        # PROJ propagates a missing altitude to longitude and latitude as well.
        missing_z = np.isnan(z)
        x, y, z = transformer.transform(x, y, np.where(missing_z, 0, z))
        z[missing_z] = np.nan
        return native.type.from_geobuffers(*structure, x, y, z, measures)

    *structure, x, y, measures = native.geobuffers()
    x, y = transformer.transform(x, y)
    return native.type.from_geobuffers(*structure, x, y, measures)


def _reproject_by_layout(geometry: gpd.GeoSeries, transformer, supports_m: bool) -> gpd.GeoSeries:
    """Transform each collection member using its own coordinate layout."""
    import geoarrow.pyarrow as ga
    import shapely
    from shapely.geometry import GeometryCollection

    result = geometry.to_numpy(copy=True)
    # Native GeoArrow encodes one geometry type and coordinate layout per array.
    # Null and empty geometries have no coordinates to transform.
    kinds = geometry.geom_type.mask(geometry.is_empty)
    measures = shapely.has_m(result) if supports_m else pd.Series(False, index=geometry.index)
    groups = geometry.groupby([kinds, geometry.has_z, measures])
    for (kind, has_z, has_m), positions in groups.indices.items():
        members = geometry.iloc[positions]
        if kind == "GeometryCollection":
            # Batch this nesting level. Positional parents also work for duplicate indices.
            parts = members.reset_index(drop=True).explode(index_parts=True)
            projected_parts = _reproject_by_layout(parts, transformer, supports_m)
            for parent, children in projected_parts.groupby(level=0, sort=False):
                result[positions[parent]] = GeometryCollection(children.to_numpy())
        elif not has_m:
            result[positions] = members.to_crs(4326).to_numpy()
        else:
            transformed = _transform_measured_array(ga.as_geoarrow(members), transformer, has_z)
            result[positions] = shapely.from_wkb(ga.as_wkb(transformed).storage.to_pylist())

    return gpd.GeoSeries(result, index=geometry.index, name=geometry.name, crs=4326)


def _reproject_to_wgs84(geometry: gpd.GeoSeries) -> gpd.GeoSeries:
    """Return longitude and latitude for the widget's GeoArrow decoder."""
    if geometry.crs is None or geometry.crs.to_epsg() == 4326:
        return geometry

    import shapely
    supports_m = hasattr(shapely, "has_m") and shapely.geos_version >= (3, 12)
    if (supports_m and shapely.has_m(geometry.array).any()) or _has_geometry_collection(geometry):
        # GeoPandas drops M and can pass a missing Z to PROJ for a 2D member
        # of a 3D collection, turning its otherwise valid X and Y into NaN.
        from pyproj import Transformer
        transformer = Transformer.from_crs(geometry.crs, 4326, always_xy=True)
        return _reproject_by_layout(geometry, transformer, supports_m)
    return geometry.to_crs(4326)


def _geoarrow_metadata(field: pa.Field):
    """Read extension metadata from a registered type or its IPC field."""
    if isinstance(field.type, pa.ExtensionType):
        return field.type.__arrow_ext_serialize__()
    return (field.metadata or {}).get(_GEOARROW_METADATA_KEY)


def _geoarrow_crs(field, metadata):
    if not metadata:
        return None

    try:
        attributes = json.loads(metadata.decode("utf-8"))
        if not isinstance(attributes, dict):
            raise ValueError("expected a JSON object")
    except ValueError as exc:
        raise ValueError(f"Column '{field.name}' has invalid GeoArrow extension metadata.") from exc
    return attributes.get("crs")


def _reproject_geoarrow_column(column, extension_name, metadata, source):
    import geoarrow.pyarrow as ga
    import shapely

    if not isinstance(column.type, ga.GeometryExtensionType):
        # WKB/WKT may arrive as raw storage with only IPC metadata.
        encoding = {"geoarrow.wkb": ga.wkb, "geoarrow.wkt": ga.wkt}.get(extension_name)
        if encoding is None:
            raise ValueError(f"Unsupported GeoArrow storage for {extension_name}")
        if isinstance(column.type, pa.ExtensionType):
            column = pa.chunked_array([chunk.storage for chunk in column.chunks], column.type.storage_type)
        geo_type = encoding().__arrow_ext_deserialize__(column.type, metadata)
        column = geo_type.wrap_array(column)

    # Older GEOS versions decode measured WKB lossily.
    if not hasattr(shapely, "has_m") or shapely.geos_version < (3, 12):
        layouts = ga.unique_geometry_types(column).field("dimensions").to_pylist()
        if any(layout in (ga.Dimensions.XYM.value, ga.Dimensions.XYZM.value) for layout in layouts):
            raise ValueError("Measured coordinates require Shapely 2.1 and GEOS 3.12")

    # Native GeoPandas readers can silently discard M. WKB preserves
    # each geometry's layout and carries nulls across chunk boundaries.
    geometry = gpd.GeoSeries.from_wkb(ga.as_wkb(column).to_pylist(), crs=source)
    projected = _reproject_to_wgs84(geometry)
    if extension_name in ("geoarrow.wkb", "geoarrow.wkt"):
        # Inferring a native type can promote Point to MultiPoint in mixed columns.
        return ga.as_wkb(projected)
    return _geoseries_to_geoarrow(projected)


def _reproject_geoarrow_table(table: pa.Table) -> pa.Table:
    """Return a table whose projected GeoArrow columns use longitude and latitude."""
    for index, field in enumerate(table.schema):
        extension_name = _field_extension_name(field)
        if not extension_name or not extension_name.startswith("geoarrow."):
            continue
        metadata = _geoarrow_metadata(field)
        crs = _geoarrow_crs(field, metadata)
        if crs is None:
            continue

        import pyproj

        try:
            source = pyproj.CRS.from_user_input(crs)
            if source.equals(pyproj.CRS.from_epsg(4326), ignore_axis_order=True):
                continue

            reprojected = _reproject_geoarrow_column(table.column(index), extension_name, metadata, source)
        except Exception as exc:
            raise ValueError(
                f"Column '{field.name}' could not be reprojected to longitude and latitude. "
                f"Reproject it to EPSG:4326 before adding the dataset. {exc}"
            ) from exc

        # The new extension type writes its own encoding and CRS to IPC.
        metadata = dict(field.metadata or {})
        metadata.pop(_GEOARROW_EXTENSION_KEY, None)
        metadata.pop(_GEOARROW_METADATA_KEY, None)
        field = field.with_type(reprojected.type).with_metadata(metadata)
        table = table.set_column(index, field, reprojected)
    return table


def _decode_arrow_periods(frame: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """Restore pandas Period values when an Arrow-backed column exposes its ordinals."""
    result = frame
    for position, dtype in enumerate(frame.dtypes):
        arrow_type = getattr(dtype, "pyarrow_dtype", None)
        if getattr(arrow_type, "extension_name", None) == "pandas.period":
            if result is frame:
                result = frame.copy(deep=False)
            periods = pa.array(frame.iloc[:, position]).to_pandas()
            result.isetitem(position, periods.array)
    return result


def _label_object_intervals(value):
    """Replace interval leaves while preserving Arrow types for sibling values."""
    if isinstance(value, pd.Interval):
        return str(value)
    if isinstance(value, dict):
        return {key: _label_object_intervals(item) for key, item in value.items()}
    if type(value) is np.ndarray and value.dtype.kind == "O":
        return _label_object_intervals(value.tolist())
    if isinstance(value, (list, tuple)):
        return [_label_object_intervals(item) for item in value]
    return value


def _attribute_arrow_array(series: pd.Series) -> Union[pa.Array, pa.ChunkedArray]:
    """Encode one non-geometry GeoDataFrame column for the widget.

    Pandas stores a period as an integer ordinal. Arrow IPC keeps that ordinal
    in the ``pandas.period`` extension, and the widget reads the ordinal.
    Send the label pandas displays, including for a categorical column of periods.
    """
    dtype = series.dtype
    value_dtype = dtype.categories.dtype if isinstance(dtype, pd.CategoricalDtype) else dtype
    if isinstance(value_dtype, pd.IntervalDtype):
        # The widget reads the endpoints but loses the interval closure metadata.
        return pa.array(_interval_labels(series, dtype), type=pa.string())
    if isinstance(value_dtype, pd.PeriodDtype):
        return pa.array(series.astype("string"))
    try:
        return pa.array(series)
    except (pa.ArrowInvalid, pa.ArrowTypeError, OverflowError):
        # pandas handles its own missing values in both dropna and the string
        # cast. An Arrow null scalar in an object column needs unwrapping first.
        values = pd.Series(
            [None if isinstance(v, pa.Scalar) and not v.is_valid else v for v in series],
            dtype=object,
        )
        present = values.dropna()
        # Periods with different frequencies share an object dtype.
        if value_dtype == object and not present.empty and all(
            isinstance(v, pd.Period) for v in present
        ):
            return pa.array(values.astype("string"))
        if dtype == object:
            # A nested interval can prevent Arrow from inferring an otherwise
            # valid list or struct. Keep its siblings' types and pandas nulls.
            labeled = [_label_object_intervals(value) for value in values]
            try:
                return pa.array(labeled, from_pandas=True)
            except (pa.ArrowInvalid, pa.ArrowTypeError, OverflowError):
                pass  # Apply the mixed-type text fallback below.
        if len({type(value) for value in present}) < 2:
            raise

    try:
        return pa.array(values.astype("string"), type=pa.string())
    except (TypeError, ValueError, pa.ArrowInvalid, pa.ArrowTypeError) as conversion_error:
        raise ValueError(
            f"Column {series.name!r} contains mixed value types and cannot be stored "
            "in one Arrow field. Convert that column to a single type before adding "
            "the dataset."
        ) from conversion_error


def serialize_geodataframe(gdf: gpd.GeoDataFrame, name: str) -> dict:
    """Serialize GeoDataFrame to GeoArrow format.

    The active geometry is reprojected to EPSG:4326 when needed and encoded
    as GeoArrow. Columns containing GeometryCollections use well-known binary.
    Additional geometry columns are exported as readable WKT attributes.
    An attribute column whose values do not share one Arrow type is stored as text.
    """
    col_names = _column_field_names(gdf.columns)
    gdf = _decode_arrow_periods(gdf)
    active_geom_position = gdf.columns.get_loc(gdf.geometry.name)

    arrays = []
    for position, (_, series) in enumerate(gdf.items()):
        if position == active_geom_position:
            arrays.append(_geoseries_to_geoarrow(_reproject_to_wgs84(series)))
        elif _is_geometry_col(series):
            # Secondary geometry columns: convert to WKT strings to avoid
            # pa.array() failing on raw geometry objects.
            arrays.append(pa.array(series.to_wkt()))
        else:
            arrays.append(_attribute_arrow_array(series))

    table = pa.table(arrays, names=col_names)
    return {
        "id": name,
        "data": _arrow_table_to_base64(table),
        "format": "geoarrow",
    }
