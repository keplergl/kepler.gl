# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""GeoDataFrame to trip GeoJSON."""

import datetime
import json
import shutil
import subprocess
import time
from pathlib import Path

import geopandas as gpd
import numpy as np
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


@pytest.mark.skipif(not hasattr(time, "tzset"), reason="requires a process-local timezone override")
def test_native_datetimes_use_utc_and_respect_explicit_offsets(monkeypatch):
    east = datetime.timezone(datetime.timedelta(hours=2))
    times = pd.Series([
        datetime.datetime(2024, 1, 1, 1, tzinfo=east),
        datetime.datetime(2024, 1, 1),
        datetime.datetime(2024, 1, 1, 1, tzinfo=datetime.timezone.utc),
    ], dtype=object)
    try:
        with monkeypatch.context() as patch:
            patch.setenv("TZ", "EST5")
            time.tzset()
            coordinates = _coordinates(geodataframe_to_trip_geojson(_one_trip(times), "timestamp"))
    finally:
        time.tzset()
    assert [point[3] for point in coordinates] == [1704063600, 1704067200, 1704070800]


def test_unused_categorical_trip_ids_do_not_create_features():
    points = _one_trip()
    points["vendor"] = pd.Categorical(points["vendor"], categories=["A", "B"])
    collection = geodataframe_to_trip_geojson(points, "timestamp", group_by="vendor")
    assert _coordinates(collection) == SORTED_TRIP
    assert collection["features"][0]["id"] == "A"


def test_rows_with_missing_trip_ids_form_an_unnamed_trip():
    points = _one_trip()
    points["vendor"] = None
    collection = geodataframe_to_trip_geojson(points, "timestamp", group_by="vendor")
    assert _coordinates(collection) == SORTED_TRIP
    assert "id" not in collection["features"][0]


def test_user_column_named_trip_timestamp_can_identify_a_trip():
    points = _one_trip().rename(columns={"vendor": "_trip_timestamp"})
    collection = geodataframe_to_trip_geojson(points, "timestamp", group_by="_trip_timestamp")
    assert _coordinates(collection) == SORTED_TRIP
    assert collection["features"][0]["properties"] == {"_trip_timestamp": "A"}


class _Pin:
    def __str__(self):
        return "pin"


def test_constant_structured_properties_keep_json_structure():
    pin = _Pin()
    shared = {"id": pin, "scores": np.array([1.0, 2.5])}
    detail = {
        "n": np.int64(4),
        "ok": np.True_,
        "missing": None,
        "score": np.float64(1.5),
        "when": pd.Timestamp("2024-01-01T00:00:00Z"),
        "codes": {1: "a"},
        "pair": ("x", np.int64(2)),
        "path": [{"a": np.int64(1)}],
    }
    points = gpd.GeoDataFrame(
        {
            "when": [1704067200, 1704067260],
            "meta": [{"a": 1}, {"a": 1}],
            "tags": [["a", "b"], ["a", "b"]],
            "detail": [detail, dict(detail)],
            "empty_tags": [[], []],
            "empty_meta": [{}, {}],
            "shared": [shared, shared],
            "note": [{"k": 1}, {"k": 2}],
        },
        geometry=[Point(0, 0), Point(1, 1)],
        crs=4326,
    )

    properties = geodataframe_to_trip_geojson(points, "when")["features"][0]["properties"]

    assert properties["meta"] == {"a": 1}
    assert properties["tags"] == ["a", "b"]
    assert properties["detail"] == {
        "n": 4,
        "ok": True,
        "missing": None,
        "score": 1.5,
        "when": "2024-01-01T00:00:00+00:00",
        "codes": {"1": "a"},
        "pair": ["x", 2],
        "path": [{"a": 1}],
    }
    assert properties["empty_tags"] == []
    assert properties["empty_meta"] == {}
    assert properties["shared"] == {"id": "pin", "scores": [1, 2.5]}
    assert "note" not in properties
    assert json.loads(json.dumps(properties)) == properties
    assert points["meta"].tolist() == [{"a": 1}, {"a": 1}]
    assert points["tags"].tolist() == [["a", "b"], ["a", "b"]]


def test_colliding_object_keys_preserve_both_entries_as_text():
    codes = {1: "numeric", "1": "text"}
    points = _one_trip()
    points["meta"] = [{"codes": codes, "active": True}] * len(points)

    feature, = geodataframe_to_trip_geojson(points, "timestamp")["features"]
    assert feature["properties"]["meta"] == {"codes": str(codes), "active": True}


def test_circular_references_become_text_and_shared_values_stay_structured():
    circular = {}
    circular["children"] = [circular]
    shared = {"name": "stop"}
    points = _one_trip()
    points["meta"] = [[circular, shared, shared]] * len(points)

    feature, = geodataframe_to_trip_geojson(points, "timestamp")["features"]
    assert json.loads(json.dumps(feature["properties"]["meta"])) == [
        {"children": [str(circular)]}, {"name": "stop"}, {"name": "stop"}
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


def test_microsecond_datetimes_create_an_animated_trip_in_time_order(load_trip_layer):
    times = pd.to_datetime([
        "2024-01-01 00:00:00.654321",
        "2024-01-01 00:00:00.123489",
        "2024-01-01 00:00:00.123456",
    ])
    loaded = load_trip_layer(geodataframe_to_trip_geojson(_one_trip(times), "timestamp"))
    assert loaded["layers"] == ["trip"]
    assert loaded["animationDomain"] == [1704067200123, 1704067200654]
    assert loaded["coordinates"] == [
        [-74.20987, 40.81765, 0, 1704067200.123],
        [-74.20986, 40.81773, 0, 1704067200.123],
        [-74.20998, 40.81746, 0, 1704067200.654],
    ]
