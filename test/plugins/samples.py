# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Shared inputs for renderer tests and isolated CLI trials."""
import csv
import json
import random
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures"

STOPS = """name,lat,lng,visits
Marina,37.803,-122.436,72
Market,37.787,-122.407,206
Harbor,37.795,-122.394,131
Sunset,37.757,-122.482,51
Mission,37.761,-122.421,184
Park,37.769,-122.466,93
"""

ROUTES = """from,to,from_lat,from_lng,to_lat,to_lng
San Francisco,Seattle,37.77,-122.42,47.61,-122.33
San Francisco,Denver,37.77,-122.42,39.74,-104.99
San Francisco,Portland,37.77,-122.42,45.52,-122.68
San Francisco,Phoenix,37.77,-122.42,33.45,-112.07
San Francisco,Las Vegas,37.77,-122.42,36.17,-115.14
San Francisco,Los Angeles,37.77,-122.42,34.05,-118.24
"""


def pickups():
    """Place one pickup per visit, clustered around the six stores."""
    rng = random.Random(31)
    rows = ["lat,lng"]
    for stop in csv.DictReader(STOPS.splitlines()):
        lat, lng = float(stop["lat"]), float(stop["lng"])
        for _ in range(int(stop["visits"])):
            rows.append(f"{rng.gauss(lat, .006):.5f},{rng.gauss(lng, .008):.5f}")
    return "\n".join(rows) + "\n"


def districts():
    features = []
    longitudes = [-122.47, -122.445, -122.42, -122.395]
    latitudes = [37.76, 37.78, 37.8]
    for i, rate in enumerate([15, 12, 41, 25, 8, 32]):
        row, col = divmod(i, 3)
        west, east = longitudes[col:col + 2]
        south, north = latitudes[row:row + 2]
        ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
        features.append({"type": "Feature", "properties": {"rate": rate},
                         "geometry": {"type": "Polygon", "coordinates": [ring]}})
    return json.dumps({"type": "FeatureCollection", "features": features})


def sample_text(name):
    if name == "stops.csv":
        return STOPS
    if name == "pickups.csv":
        return pickups()
    if name == "routes.csv":
        return ROUTES
    if name == "districts.geojson":
        return districts()
    return (FIXTURES / name).read_text(encoding="utf-8")


def write_sample(folder, name):
    path = folder / name
    path.write_bytes(sample_text(name).encode("utf-8"))
    return path
