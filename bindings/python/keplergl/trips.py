# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Build trip GeoJSON from point GeoDataFrames."""

import datetime
import math

import geopandas as gpd
import numpy as np
import pandas as pd
from pyproj import CRS

_WGS84 = CRS.from_epsg(4326)


def geodataframe_to_trip_geojson(points, timestamp, *, group_by=None, altitude=0):
    """Group point rows into trip LineStrings.

    Each trip is one GeoJSON feature. Its ``coordinates`` are a list of
    ``[longitude, latitude, altitude, timestamp]`` positions, sorted by time.
    Shapely cannot store the timestamp on a LineString, so pass the returned
    FeatureCollection to the map instead of a GeoDataFrame.

    Args:
        points: Point rows. A projected CRS is converted to longitude and latitude.
        timestamp: Column or index name holding a Unix time or a datetime.
        group_by: Column that identifies each trip. Omit it to make one trip.
        altitude: Constant altitude, or the name of a numeric column. Defaults to 0.

    Returns:
        A GeoJSON FeatureCollection.
    """
    if not isinstance(points, gpd.GeoDataFrame):
        raise TypeError("Trip GeoJSON is built from a GeoDataFrame of points.")

    frame = points.copy()
    if frame.crs is not None and frame.crs.to_epsg() != 4326:
        frame = frame.to_crs(_WGS84)

    times = _time_values(frame, timestamp)
    if points.empty:
        return {"type": "FeatureCollection", "features": []}
    frame = frame.assign(_trip_timestamp=times)
    located = frame.geometry.notna() & ~frame.geometry.is_empty
    complete = located & frame["_trip_timestamp"].notna()
    if not complete.any():
        raise ValueError("No point rows with a geometry and timestamp were found.")
    _reject_non_points(frame.loc[complete].geometry)

    if group_by is None:
        grouped = [(None, frame.loc[complete])]
    else:
        if group_by not in frame.columns:
            raise ValueError(f"Trip id column '{group_by}' was not found.")
        grouped = list(frame.loc[complete].groupby(group_by, sort=False, dropna=False))

    skipped = {"_trip_timestamp", frame.geometry.name, timestamp}
    if isinstance(altitude, str):
        if altitude not in frame.columns:
            raise ValueError(f"Altitude column '{altitude}' was not found.")
        skipped.add(altitude)

    features = []
    geometry_name = frame.geometry.name
    for trip_id, trip in grouped:
        ordered = trip.sort_values("_trip_timestamp", kind="mergesort")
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
                    _coordinate_number(row["_trip_timestamp"], "timestamp"),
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
        value = _json_scalar(values.iloc[0])
        if value is not None:
            properties[column] = value
    return properties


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
