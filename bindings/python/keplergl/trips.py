# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Build trip GeoJSON from point GeoDataFrames."""

import datetime
import json
import math

import geopandas as gpd
import numpy as np
import pandas as pd


def geodataframe_to_trip_geojson(points, timestamp, *, group_by=None, altitude=0):
    """Group point rows into trip LineStrings.

    Each trip is one GeoJSON feature. Its ``coordinates`` are a list of
    ``[longitude, latitude, altitude, timestamp]`` positions, sorted by time.
    A column with one value on every point in the trip is copied to the
    feature properties. JSON objects and arrays keep their structure. Pass
    the returned FeatureCollection directly to the map.

    Args:
        points: Point rows. A projected CRS is converted to longitude and latitude.
        timestamp: Column or index name holding Unix seconds, whole Unix
            milliseconds, or datetimes. Naive datetimes use UTC. Fractional
            seconds are rounded to milliseconds after sorting.
        group_by: Column that identifies each trip. Omit it to make one trip.
        altitude: Constant altitude, or the name of a numeric column. Defaults to 0.

    Returns:
        A GeoJSON FeatureCollection.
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
    time_column = object()
    frame[time_column] = times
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

    skipped = {time_column, frame.geometry.name, timestamp}
    if isinstance(altitude, str):
        if altitude not in frame.columns:
            raise ValueError(f"Altitude column '{altitude}' was not found.")
        skipped.add(altitude)

    features = []
    geometry_name = frame.geometry.name
    for trip_id, trip in grouped:
        ordered = trip.sort_values(time_column, kind="mergesort")
        label = "trip" if trip_id is None else _json_scalar(trip_id)
        if len(ordered) < 2:
            raise ValueError(f"Trip {label!r} needs at least two points with a timestamp.")
        coordinates = []
        for _, row in ordered.iterrows():
            geom = row[geometry_name]
            coordinates.append(
                [
                    _coordinate_number(geom.x, "longitude"),
                    _coordinate_number(geom.y, "latitude"),
                    _altitude_value(row, altitude),
                    round(row[time_column], 3),
                ]
            )
        feature = {
            "type": "Feature",
            "properties": _constant_properties(ordered, skipped),
            "geometry": {"type": "LineString", "coordinates": coordinates},
        }
        if trip_id is not None and isinstance(label, (str, int, float)):
            feature["id"] = label
        features.append(feature)

    return {"type": "FeatureCollection", "features": features}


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


def _reject_non_points(geometry):
    if geometry.empty:
        return
    other = sorted(set(geometry.geom_type) - {"Point"})
    if other:
        raise ValueError(
            "Trip GeoJSON is built from Point rows. Found " + ", ".join(other) + "."
        )


def _altitude_value(row, altitude):
    if isinstance(altitude, str):
        value = row[altitude]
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


def _constant_properties(trip, skipped):
    properties = {}
    for column in trip.columns:
        if column in skipped:
            continue
        values = trip[column].drop_duplicates()
        if len(values) != 1:
            continue
        value = _json_value(values.iloc[0])
        if value is not None:
            properties[column] = value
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
