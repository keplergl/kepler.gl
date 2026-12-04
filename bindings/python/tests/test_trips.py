# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""GeoDataFrame to trip GeoJSON."""

import json
import shutil
import subprocess
from pathlib import Path

import geopandas as gpd
import pandas as pd
import pytest
from shapely.geometry import LineString, Point

from keplergl import KeplerGl, geodataframe_to_trip_geojson

SORTED_TRIP = [
    [-74.20986, 40.81773, 0, 1564184363],
    [-74.20987, 40.81765, 0, 1564184396],
    [-74.20998, 40.81746, 0, 1564184409],
]


def _one_trip(timestamp=None):
    """One vendor, with positions stored out of time order."""
    if timestamp is None:
        timestamp = [1564184409, 1564184363, 1564184396]
    return gpd.GeoDataFrame(
        {
            "vendor": ["A", "A", "A"],
            "timestamp": timestamp,
        },
        geometry=[
            Point(-74.20998, 40.81746),
            Point(-74.20986, 40.81773),
            Point(-74.20987, 40.81765),
        ],
        crs="EPSG:4326",
    )


def _coordinates(collection):
    feature, = collection["features"]
    return feature["geometry"]["coordinates"]


def test_one_trip_is_grouped_and_sorted_by_time():
    original = _one_trip()
    collection = geodataframe_to_trip_geojson(
        original, timestamp="timestamp", group_by="vendor"
    )

    assert collection["type"] == "FeatureCollection"
    feature, = collection["features"]
    assert feature["id"] == "A"
    assert feature["properties"] == {"vendor": "A"}
    assert feature["geometry"]["type"] == "LineString"
    coordinates = feature["geometry"]["coordinates"]
    assert coordinates == SORTED_TRIP
    assert all(isinstance(position, list) and len(position) == 4 for position in coordinates)
    assert all(isinstance(position[0], (int, float)) for position in coordinates)
    assert list(original["timestamp"]) == [1564184409, 1564184363, 1564184396]
    json.dumps(collection)


def test_datetime_index_is_sorted_as_unix_seconds():
    recorded_at = pd.to_datetime(["2019-07-26 22:20:09", "2019-07-26 22:19:23", "2019-07-26 22:19:56"])
    points = _one_trip(timestamp=recorded_at).set_index(pd.Index(recorded_at, name="recorded_at"))
    points = points.drop(columns="timestamp")
    coordinates = _coordinates(
        geodataframe_to_trip_geojson(points, timestamp="recorded_at", group_by="vendor")
    )
    assert coordinates == [
        [position[0], position[1], 0, int(pd.Timestamp(stamp).timestamp())]
        for position, stamp in zip(SORTED_TRIP, sorted(recorded_at))
    ]


def test_groups_stay_separate_and_altitude_comes_from_a_column():
    points = _one_trip()
    points["vendor"] = ["B", "A", "A"]
    points["altitude"] = [12.5, 4, 9]
    extra = gpd.GeoDataFrame(
        {"vendor": ["B"], "timestamp": [1564184360], "altitude": [8]},
        geometry=[Point(-74.21, 40.818)],
        crs="EPSG:4326",
    )
    collection = geodataframe_to_trip_geojson(
        pd.concat([points, extra], ignore_index=True),
        timestamp="timestamp",
        group_by="vendor",
        altitude="altitude",
    )
    by_id = {feature["id"]: feature["geometry"]["coordinates"] for feature in collection["features"]}
    assert list(by_id) == ["B", "A"]
    assert by_id["A"] == [
        [-74.20986, 40.81773, 4, 1564184363],
        [-74.20987, 40.81765, 9, 1564184396],
    ]
    assert by_id["B"] == [
        [-74.21, 40.818, 8, 1564184360],
        [-74.20998, 40.81746, 12.5, 1564184409],
    ]


def test_projected_points_use_longitude_and_latitude():
    points = _one_trip().to_crs(3857)
    coordinates = _coordinates(
        geodataframe_to_trip_geojson(points, timestamp="timestamp", group_by="vendor")
    )
    for actual, expected in zip(coordinates, SORTED_TRIP):
        assert actual[0] == pytest.approx(expected[0])
        assert actual[1] == pytest.approx(expected[1])
        assert actual[2:] == expected[2:]


def test_empty_geodataframe_has_no_features():
    empty = gpd.GeoDataFrame({"timestamp": pd.Series(dtype="int64")}, geometry=[], crs=4326)
    assert geodataframe_to_trip_geojson(empty, timestamp="timestamp")["features"] == []


@pytest.mark.parametrize(
    ("points", "kwargs", "error", "message"),
    [
        (pd.DataFrame({"timestamp": [1, 2]}), {"timestamp": "timestamp"}, TypeError, "GeoDataFrame"),
        (_one_trip().iloc[:1], {"timestamp": "timestamp"}, ValueError, "at least two points"),
        (_one_trip(), {"timestamp": "missing"}, ValueError, "was not found"),
        (
            _one_trip().set_geometry(
                [
                    LineString([(-74.2, 40.8), (-74.1, 40.7)]),
                    Point(-74.2, 40.8),
                    Point(-74.1, 40.7),
                ]
            ),
            {"timestamp": "timestamp"},
            ValueError,
            "Point rows",
        ),
    ],
)
def test_invalid_trip_input_is_rejected(points, kwargs, error, message):
    with pytest.raises(error, match=message):
        geodataframe_to_trip_geojson(points, **kwargs)


@pytest.fixture(scope="module")
def load_trip_layer(tmp_path_factory):
    binding = Path(__file__).resolve().parents[1]
    esbuild = binding / "node_modules/.bin/esbuild"
    if not esbuild.is_file() or not shutil.which("node"):
        pytest.skip("Trip layer loading requires Node and the binding's npm dependencies")

    bundle = tmp_path_factory.mktemp("trip-layer") / "layer.cjs"
    subprocess.run(
        [esbuild, "tests/check-trip-layer.mjs", "--bundle", "--platform=node", f"--outfile={bundle}"],
        cwd=binding,
        check=True,
    )

    def load(collection):
        payload = KeplerGl(data={"trips": collection}).get_state("data")["data"]["trips"]
        result = subprocess.run(
            ["node", bundle],
            input=json.dumps(payload),
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
        )
        return json.loads(result.stdout)

    return load


def test_loading_the_feature_collection_creates_a_trips_layer(load_trip_layer):
    collection = geodataframe_to_trip_geojson(
        _one_trip(), timestamp="timestamp", group_by="vendor"
    )
    loaded = load_trip_layer(collection)
    assert loaded["layers"] == ["trip"]
    assert loaded["coordinates"] == SORTED_TRIP
