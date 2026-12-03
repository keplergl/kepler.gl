# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Data serialization for Python <-> JavaScript communication."""

import base64
import sys
from decimal import Decimal, InvalidOperation, localcontext
from typing import Any, Optional

import pandas as pd
import geopandas as gpd
import pyarrow as pa

DEBUG = False

def _debug(msg):
    if DEBUG:
        print(f"[keplergl-serializer] {msg}")


def _arrow_table_to_base64(table: pa.Table) -> str:
    """Serialize an Arrow table to a base64-encoded IPC stream."""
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
    import json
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


def serialize_dataframe(df: pd.DataFrame, name: str, use_arrow: bool = False) -> dict:
    """Serialize DataFrame for kepler.gl.

    When use_arrow=True, serializes as Arrow IPC (base64-encoded) which is more
    compact and preserves types better for large numeric datasets.
    When use_arrow=False (default), serializes as JSON columns+rows.
    """
    if use_arrow:
        return _serialize_dataframe_arrow(df, name)

    columns = df.columns.tolist()
    array = df.to_numpy()
    rows = array.tolist()
    for c, dtype in enumerate(df.dtypes):
        value_dtype = dtype.categories.dtype if isinstance(dtype, pd.CategoricalDtype) else dtype
        if dtype != array.dtype and pd.api.types.is_integer_dtype(value_dtype):
            # The common dtype may have rounded integers. Take them from the source column.
            column = df.iloc[:, c]
            if isinstance(dtype, pd.SparseDtype):
                column = column.sparse.to_dense()
            values = column.tolist()
        elif pd.api.types.is_datetime64_any_dtype(dtype):
            # Jupyter adds the kernel's UTC offset to naive datetimes, so send ISO strings.
            # Series.dt.strftime fails on Arrow-backed timestamps, so format each value
            values = (
                None if pd.isna(t) else t.strftime("%Y-%m-%dT%H:%M:%S.%f%z")
                for t in df.iloc[:, c]
            )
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
    # Object, categorical and Arrow decimal columns can all yield Decimal cells.
    for c, dtype in enumerate(df.dtypes):
        if dtype.kind != "O" or isinstance(dtype, pd.StringDtype):
            continue
        column = columns[c]
        for row in rows:
            cell = row[c]
            if isinstance(cell, Decimal):
                row[c] = _decimal_to_json_number(cell, column)
    _debug(f"serialize_dataframe: {len(columns)} columns, {len(rows)} rows")
    _debug(f"  columns: {columns}")
    _debug(f"  first row: {rows[0] if rows else 'empty'}")
    return {
        "id": name,
        "data": {
            "columns": columns,
            "data": rows,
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


def _pyproj_crs(crs):
    """Return a pyproj CRS, or None when ``crs`` cannot be interpreted."""
    import pyproj

    try:
        if hasattr(crs, "to_json_dict"):
            return pyproj.CRS.from_user_input(crs.to_json_dict())
        if hasattr(crs, "to_wkt"):
            return pyproj.CRS.from_user_input(crs.to_wkt())
        return pyproj.CRS.from_user_input(crs)
    except Exception:
        return None


def _is_wgs84_lonlat(crs) -> bool:
    """True when GeoArrow ordinates are already longitude and latitude.

    An omitted CRS is OGC:CRS84, the GeoArrow default. EPSG:4326 is stored
    with longitude in x, the same way GeoDataFrame export encodes it.
    """
    if crs is None:
        return True
    import geoarrow.pyarrow as ga

    try:
        # String CRS equality parses the text, and an unreadable value raises.
        if crs == ga.OGC_CRS84:
            return True
    except Exception:
        return False
    proj = _pyproj_crs(crs)
    if proj is None:
        return False
    if proj.to_epsg() == 4326:
        return True
    try:
        import pyproj

        return bool(proj.equals(pyproj.CRS.from_authority("OGC", "CRS84")))
    except Exception:
        return False


def _crs_text(crs) -> str:
    try:
        text = repr(crs)
    except Exception:
        text = type(crs).__name__
    if len(text) > 160:
        text = text[:157] + "..."
    return text


def _reprojection_error(name: str, crs) -> ValueError:
    return ValueError(
        f"Column '{name}' uses coordinate reference system {_crs_text(crs)}, "
        "which could not be reprojected to longitude and latitude. "
        "Reproject it to EPSG:4326 before adding the dataset."
    )


def _reproject_geoarrow_column(name: str, column):
    """Reproject one GeoArrow column to EPSG:4326, or return it unchanged."""
    crs = getattr(column.type, "crs", None)
    if _is_wgs84_lonlat(crs):
        return column

    proj = _pyproj_crs(crs)
    if proj is None:
        raise _reprojection_error(name, crs)

    import pandas as pd

    try:
        # A table column is chunked. Converting the whole column falls back to
        # WKB and rejects nulls, and GeoPandas cannot read an XYM GeoArrow chunk.
        chunks = column.chunks if isinstance(column, pa.ChunkedArray) else [column]
        if len(column) == 0 or not chunks:
            series = gpd.GeoSeries([], crs=proj)
        else:
            parts = [_geoarrow_chunk_to_geoseries(chunk) for chunk in chunks]
            series = gpd.GeoSeries(pd.concat(parts, ignore_index=True), crs=proj)
        series = series.set_crs(proj, allow_override=True)
        return _geoseries_to_geoarrow(_reproject_to_wgs84(series))
    except Exception as exc:
        raise _reprojection_error(name, crs) from exc


def _geoarrow_chunk_to_geoseries(chunk):
    """Convert one GeoArrow chunk, including nulls and measured coordinates."""
    import geoarrow.pyarrow as ga

    try:
        return ga.to_geopandas(chunk)
    except (AttributeError, KeyError, TypeError, ValueError):
        # GeoPandas reads XYM as if it had a z field. WKB keeps the measure.
        return ga.to_geopandas(ga.as_wkb(chunk))


def _storage_geoarrow_type(extension_name: str, storage_type):
    """Return the WKB or WKT extension type for storage that only has metadata."""
    import geoarrow.pyarrow as ga

    if extension_name == "geoarrow.wkb":
        options = ((pa.binary(), ga.wkb), (pa.large_binary(), ga.large_wkb))
        if hasattr(pa, "binary_view"):
            options = (*options, (pa.binary_view(), ga.wkb_view))
    elif extension_name == "geoarrow.wkt":
        options = ((pa.string(), ga.wkt), (pa.large_string(), ga.large_wkt))
        if hasattr(pa, "string_view"):
            options = (*options, (pa.string_view(), ga.wkt_view))
    else:
        return None
    for candidate, constructor in options:
        if storage_type == candidate:
            return constructor()
    return None


def _wrap_metadata_geoarrow(field: pa.Field, column):
    """Wrap projected WKB or WKT that is GeoArrow only via field metadata.

    Returns None when the column is not a projected serialized geometry.
    Native GeoArrow storage without an extension type is rejected, because
    the projected ordinates would otherwise be sent through unchanged.
    """
    extension_name = _field_extension_name(field)
    if not extension_name or not extension_name.startswith("geoarrow."):
        return None
    if getattr(column.type, "extension_name", None):
        return None
    metadata = (field.metadata or {}).get(b"ARROW:extension:metadata", b"")
    if isinstance(metadata, str):
        metadata = metadata.encode("utf-8")
    if not metadata:
        return None
    try:
        from geoarrow.types.type_spec import TypeSpec

        crs = TypeSpec.from_extension_metadata(metadata.decode("utf-8")).crs
    except (ValueError, TypeError, UnicodeError):
        return None
    if _is_wgs84_lonlat(crs):
        return None

    base = _storage_geoarrow_type(extension_name, column.type)
    if base is None:
        raise _reprojection_error(field.name, crs)
    return base.with_metadata(metadata).wrap_array(column)


def _reproject_geoarrow_table(table: pa.Table) -> pa.Table:
    """Return a table whose GeoArrow columns use longitude and latitude."""
    for index, field in enumerate(table.schema):
        column = table.column(index)
        extension_name = getattr(column.type, "extension_name", None)
        if isinstance(extension_name, str) and extension_name.startswith("geoarrow."):
            reprojected = _reproject_geoarrow_column(field.name, column)
        else:
            wrapped = _wrap_metadata_geoarrow(field, column)
            if wrapped is None:
                continue
            reprojected = _reproject_geoarrow_column(field.name, wrapped)
        if reprojected is not column:
            table = table.set_column(index, field.name, reprojected)
    return table


def serialize_geodataframe(gdf: gpd.GeoDataFrame, name: str) -> dict:
    """Serialize GeoDataFrame to GeoArrow format.

    The active geometry is reprojected to EPSG:4326 when needed and encoded
    as GeoArrow. Columns containing GeometryCollections use well-known binary.
    Additional geometry columns are exported as readable WKT attributes.
    """
    active_geom_col = gdf.geometry.name

    arrays = []
    col_names = []
    for col in gdf.columns:
        series = gdf[col]
        if col == active_geom_col:
            arrays.append(_geoseries_to_geoarrow(_reproject_to_wgs84(gdf.geometry)))
        elif _is_geometry_col(series):
            # Secondary geometry columns: convert to WKT strings to avoid
            # pa.array() failing on raw geometry objects.
            arrays.append(pa.array(series.to_wkt()))
        else:
            arrays.append(pa.array(series))
        col_names.append(col)

    table = pa.table(dict(zip(col_names, arrays)))
    return {
        "id": name,
        "data": _arrow_table_to_base64(table),
        "format": "geoarrow",
    }
