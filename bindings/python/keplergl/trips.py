# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Build trip GeoJSON from point GeoDataFrames."""

import datetime
import json
import math
from decimal import Decimal
from fractions import Fraction

import geopandas as gpd
import numpy as np
import pandas as pd

from .serializers import _column_name_level, _decimal_to_json_number


def geodataframe_to_trip_geojson(points, timestamp, *, group_by=None, altitude=0):
    """Group point rows into trip LineStrings.

    Each trip is one GeoJSON feature. Its ``coordinates`` are a list of
    ``[longitude, latitude, altitude, timestamp]`` positions, sorted by time.
    Pass the returned FeatureCollection directly to the map.

    Args:
        points: Point rows. A projected CRS is converted to longitude and latitude.
        timestamp: Column or index name holding Unix seconds, whole Unix
            milliseconds, or datetimes. Integers, floats, decimals,
            ``datetime`` values, pandas timestamps, and NumPy ``datetime64``
            scalars are accepted, including values stored in an object column.
            Naive datetimes and ``datetime64`` use UTC. Fractional seconds are
            rounded to milliseconds after sorting.
        group_by: Column that identifies each trip. Omit it to make one trip.
        altitude: Constant altitude, or the name of a numeric column. Defaults to 0.

    Returns:
        A GeoJSON FeatureCollection. A column that stays constant within a
        trip is copied onto the feature. JSON objects and arrays keep their
        structure. The property name is a JSON string,
        so a MultiIndex label such as ``("meta", "tag")`` is stored as
        ``"('meta', 'tag')"``. If two columns contribute the same property
        name anywhere in the collection, a ValueError is raised.
    """
    if not isinstance(points, gpd.GeoDataFrame):
        raise TypeError("Trip GeoJSON is built from a GeoDataFrame of points.")

    frame = points.copy()
    if frame.crs is not None and frame.crs.to_epsg() != 4326:
        frame = frame.to_crs(epsg=4326)

    times = _time_values(frame, timestamp)
    if points.empty:
        return {"type": "FeatureCollection", "features": []}
    # A private column label lets callers use any column name for their data.
    time_column = _full_column_label(frame.columns, object())
    # Keep whole seconds exact when a trip also contains missing or fractional values.
    frame[time_column] = pd.array(times, dtype=object)
    located = frame.geometry.notna() & ~frame.geometry.is_empty
    complete = located & frame[time_column].notna()
    if not complete.any():
        raise ValueError("No point rows with a geometry and timestamp were found.")
    _reject_non_points(frame.loc[complete].geometry)

    if group_by is None:
        grouped = [(None, frame.loc[complete])]
    else:
        if group_by not in frame.columns:
            raise ValueError(f"Trip id column '{group_by}' was not found.")
        grouped = frame.loc[complete].groupby(group_by, sort=False, dropna=False, observed=True)

    geometry_name = _full_column_label(frame.columns, frame.geometry.name)
    skipped = {time_column, geometry_name, _full_column_label(frame.columns, timestamp)}
    altitude_column = None
    if isinstance(altitude, str):
        altitude_column = _full_column_label(frame.columns, altitude)
        if altitude_column not in frame.columns:
            raise ValueError(f"Altitude column '{altitude}' was not found.")
        skipped.add(altitude_column)

    features = []
    property_sources = {}
    for trip_id, trip in grouped:
        ordered = trip.sort_values(time_column, kind="mergesort")
        label = "trip" if trip_id is None else _json_scalar(trip_id)
        if len(ordered) < 2:
            raise ValueError(f"Trip {label!r} needs at least two points with a timestamp.")
        coordinates = []
        for _, row in ordered.iterrows():
            geom = row[geometry_name]
            seconds = row[time_column]
            if isinstance(seconds, Fraction):
                seconds = float(seconds)
            coordinates.append(
                [
                    _coordinate_number(geom.x, "longitude"),
                    _coordinate_number(geom.y, "latitude"),
                    _altitude_value(row, altitude, altitude_column),
                    round(seconds, 3),
                ]
            )
        feature = {
            "type": "Feature",
            "properties": _constant_properties(ordered, skipped, property_sources),
            "geometry": {"type": "LineString", "coordinates": coordinates},
        }
        if trip_id is not None and isinstance(label, (str, int, float)):
            feature["id"] = label
        features.append(feature)

    return {"type": "FeatureCollection", "features": features}


def _full_column_label(columns, label):
    # pandas pads scalar labels in a MultiIndex. A partial row lookup returns a Series.
    if isinstance(columns, pd.MultiIndex) and not isinstance(label, tuple):
        return (label,) + ("",) * (columns.nlevels - 1)
    return label


def _time_values(frame, timestamp):
    if not isinstance(timestamp, str) or not timestamp:
        raise ValueError("timestamp must name a column or the index.")
    if timestamp in frame.columns:
        series = frame[timestamp]
    elif frame.index.name == timestamp:
        series = pd.Series(frame.index, index=frame.index)
    else:
        raise ValueError(f"Timestamp column '{timestamp}' was not found.")
    return [_unix_time(value) for value in series]


def _unix_time(value):
    if value is None or value is pd.NaT:
        return None
    if isinstance(value, Decimal):
        try:
            number = _decimal_to_json_number(value, "timestamp")
        except ValueError as exc:
            raise _unsupported_timestamp(value) from exc
        # Two distinct fractional timestamps can map to the same JSON float.
        return Fraction(value) if isinstance(number, float) else number
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(value, datetime.datetime):
        if value.utcoffset() is None:
            value = value.replace(tzinfo=datetime.timezone.utc)
        seconds = value.timestamp()
        return int(seconds) if float(seconds).is_integer() else seconds
    if isinstance(value, np.datetime64):
        return _numpy_datetime_to_unix(value)
    if isinstance(value, (bool, np.bool_)):
        raise ValueError("A timestamp must be a number or a datetime.")
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        if not math.isfinite(float(value)):
            return None
        number = float(value)
        return int(number) if number.is_integer() else number
    raise ValueError(f"Unsupported timestamp {value!r}. Use a Unix time or a datetime.")


# Seconds in one tick of a fixed NumPy datetime unit. Month and year lengths vary.
_SECONDS_PER_UNIT = {"W": 7 * 24 * 60 * 60, "D": 24 * 60 * 60, "h": 60 * 60, "m": 60, "s": 1}
_UNITS_PER_SECOND = {
    "ms": 1_000,
    "us": 1_000_000,
    "ns": 1_000_000_000,
    "ps": 1_000_000_000_000,
    "fs": 1_000_000_000_000_000,
    "as": 1_000_000_000_000_000_000,
}


def _unsupported_timestamp(value):
    return ValueError(f"Unsupported timestamp {value!r}. Use a Unix time or a datetime.")


def _numpy_datetime_to_unix(value):
    """Unix seconds for a NumPy datetime64 scalar.

    The scalar's epoch is UTC, including values kept in an object column.
    ``NaT`` is a missing timestamp. The stored count is in the scalar's own
    unit; ``step`` is the size of one tick, so ``datetime64[5ms]`` is five
    milliseconds.
    """
    if np.isnat(value):
        return None
    unit, step = np.datetime_data(value.dtype)
    if unit in ("Y", "M"):
        seconds_value = value.astype("datetime64[s]")
        if np.isnat(seconds_value):
            raise _unsupported_timestamp(value)
        seconds = int(seconds_value.astype(np.int64))
        # A date outside the seconds range wraps instead of raising.
        if np.datetime64(seconds, "s").astype(value.dtype) != value:
            raise _unsupported_timestamp(value)
        return seconds
    if unit not in _SECONDS_PER_UNIT and unit not in _UNITS_PER_SECOND:
        raise _unsupported_timestamp(value)
    count = int(value.astype(np.int64)) * int(step)
    if unit in _SECONDS_PER_UNIT:
        return count * _SECONDS_PER_UNIT[unit]
    units_per_second = _UNITS_PER_SECOND[unit]
    seconds, remainder = divmod(count, units_per_second)
    if remainder == 0:
        return seconds
    return Fraction(count, units_per_second)


def _reject_non_points(geometry):
    if geometry.empty:
        return
    other = sorted(set(geometry.geom_type) - {"Point"})
    if other:
        raise ValueError(
            "Trip GeoJSON is built from Point rows. Found " + ", ".join(other) + "."
        )


def _altitude_value(row, altitude, altitude_column):
    if altitude_column is not None:
        value = row[altitude_column]
        if value is None or (not isinstance(value, (list, tuple)) and pd.isna(value)):
            return 0
        return _coordinate_number(value, "altitude")
    return _coordinate_number(altitude, "altitude")


def _coordinate_number(value, name):
    if isinstance(value, (bool, np.bool_)):
        raise ValueError(f"{name} must be a number.")
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a number.") from exc
    if not math.isfinite(number):
        raise ValueError(f"{name} must be a finite number.")
    return int(number) if number.is_integer() else number


def _constant_properties(trip, skipped, property_sources):
    properties = {}
    for position, (column, series) in enumerate(trip.items()):
        if column in skipped:
            continue
        values = series.drop_duplicates()
        if len(values) != 1:
            continue
        value = _json_value(values.iloc[0])
        if value is None:
            continue
        name = str(_column_name_level(column))
        if property_sources.setdefault(name, position) != position:
            raise ValueError(
                f"Multiple column labels map to property name {name!r}. "
                "Rename the columns before building trip GeoJSON."
            )
        properties[name] = value
    return properties


def _json_value(value, ancestors=()):
    """Return one constant property as a JSON value.

    Dictionaries and lists keep their structure. ``str`` on those containers
    is a Python representation, not JSON. Tuples and NumPy arrays become
    lists, and object keys become strings. Circular references and dicts
    with conflicting JSON keys fall back to text. Leaves use ``_json_scalar``.
    """
    if not isinstance(value, (dict, list, tuple, np.ndarray)):
        return _json_scalar(value)
    if id(value) in ancestors:
        return str(value)
    ancestors = (*ancestors, id(value))

    if isinstance(value, dict):
        result = {}
        for key, item in value.items():
            name = _json_object_key(key, ancestors)
            if name in result:
                return str(value)
            result[name] = _json_value(item, ancestors)
        return result
    if isinstance(value, np.ndarray):
        return _json_value(value.tolist(), ancestors)
    return [_json_value(item, ancestors) for item in value]


def _json_object_key(key, ancestors):
    if isinstance(key, str):
        return key
    converted = _json_value(key, ancestors)
    if isinstance(converted, str):
        return converted
    return json.dumps(converted, ensure_ascii=False)


def _json_scalar(value):
    if value is None or value is pd.NA or value is pd.NaT:
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        number = float(value)
        return None if not math.isfinite(number) else (
            int(number) if number.is_integer() else number
        )
    if isinstance(value, str):
        return value
    return str(value)
