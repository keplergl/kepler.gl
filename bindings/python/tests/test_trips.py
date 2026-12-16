# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""GeoDataFrame to trip GeoJSON."""

import datetime
import json
import shutil
import subprocess
import time
from decimal import Decimal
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


def test_numpy_datetime64_and_decimal_timestamps_are_unix_seconds(monkeypatch):
    """Object-dtype datetime64 scalars and Decimal seconds stay numeric timestamps."""
    days = pd.Series([np.datetime64("2024-01-02"), np.datetime64("2024-01-01")], dtype=object)
    points = gpd.GeoDataFrame(
        {"when": days},
        geometry=[Point(1, 1), Point(0, 0)],
        crs=4326,
    )
    try:
        if hasattr(time, "tzset"):
            with monkeypatch.context() as patch:
                patch.setenv("TZ", "EST5")
                time.tzset()
                coordinates = _coordinates(geodataframe_to_trip_geojson(points, "when"))
        else:
            coordinates = _coordinates(geodataframe_to_trip_geojson(points, "when"))
    finally:
        if hasattr(time, "tzset"):
            time.tzset()
    assert coordinates == [
        [0, 0, 0, 1704067200],
        [1, 1, 0, 1704153600],
    ]
    assert all(isinstance(position[3], int) for position in coordinates)

    missing = pd.Series(
        [np.datetime64("2024-01-02"), np.datetime64("NaT"), np.datetime64("2024-01-01")],
        dtype=object,
    )
    missing_points = gpd.GeoDataFrame(
        {"when": missing},
        geometry=[Point(1, 1), Point(2, 2), Point(0, 0)],
        crs=4326,
    )
    assert _coordinates(geodataframe_to_trip_geojson(missing_points, "when")) == coordinates

    fractional = pd.Series(
        [
            np.datetime64("2024-01-01T00:00:00.654321"),
            np.datetime64("2024-01-01T00:00:00.123489"),
            np.datetime64("2024-01-01T00:00:00.123456"),
        ],
        dtype=object,
    )
    assert [
        position[3]
        for position in _coordinates(geodataframe_to_trip_geojson(_one_trip(fractional), "timestamp"))
    ] == [1704067200.123, 1704067200.123, 1704067200.654]

    years = pd.Series([np.datetime64("2025", "Y"), np.datetime64("2024", "Y")], dtype=object)
    year_points = gpd.GeoDataFrame(
        {"when": years},
        geometry=[Point(1, 1), Point(0, 0)],
        crs=4326,
    )
    assert [position[3] for position in _coordinates(geodataframe_to_trip_geojson(year_points, "when"))] == [
        1704067200,
        1735689600,
    ]

    decimals = [Decimal("1704067260"), Decimal("1704067200")]
    decimal_points = gpd.GeoDataFrame(
        {"when": decimals},
        geometry=[Point(1, 1), Point(0, 0)],
        crs=4326,
    )
    decimal_coordinates = _coordinates(geodataframe_to_trip_geojson(decimal_points, "when"))
    assert decimal_coordinates == [
        [0, 0, 0, 1704067200],
        [1, 1, 0, 1704067260],
    ]
    assert all(isinstance(position[3], int) for position in decimal_coordinates)

    fractional_decimals = [Decimal("1704067200.5"), Decimal("1704067260.25")]
    fractional_points = gpd.GeoDataFrame(
        {"when": fractional_decimals},
        geometry=[Point(0, 0), Point(1, 1)],
        crs=4326,
    )
    assert _coordinates(geodataframe_to_trip_geojson(fractional_points, "when")) == [
        [0, 0, 0, 1704067200.5],
        [1, 1, 0, 1704067260.25],
    ]

    skipped = [Decimal("1704067200"), Decimal("NaN"), Decimal("Infinity"), Decimal("1704067260")]
    skipped_points = gpd.GeoDataFrame(
        {"when": skipped},
        geometry=[Point(0, 0), Point(2, 2), Point(3, 3), Point(1, 1)],
        crs=4326,
    )
    assert _coordinates(geodataframe_to_trip_geojson(skipped_points, "when")) == decimal_coordinates
    json.dumps(decimal_coordinates)


def test_pre_epoch_numpy_datetime_rounds_like_native_datetime():
    native = datetime.datetime(1969, 12, 31, 23, 59, 59, 998500)
    times = pd.Series([np.datetime64(native), native, np.datetime64(1, "s")], dtype=object)
    coordinates = _coordinates(geodataframe_to_trip_geojson(_one_trip(times), "timestamp"))
    assert [point[3] for point in coordinates] == [-0.002, -0.002, 1]


@pytest.mark.parametrize("times", [
    [np.datetime64("2024-01-01T00:00:00.000000002"), np.datetime64("2024-01-01T00:00:00.000000001")],
    [Decimal("1704067200.000000002"), Decimal("1704067200.000000001")],
])
def test_submillisecond_trip_points_keep_chronological_order(times):
    points = _one_trip(pd.Series([*times, 1704067200], dtype=object))
    coordinates = _coordinates(geodataframe_to_trip_geojson(points, "timestamp"))
    assert coordinates == [
        [-74.20987, 40.81765, 0, 1704067200],
        [-74.20986, 40.81773, 0, 1704067200],
        [-74.20998, 40.81746, 0, 1704067200],
    ]


@pytest.mark.parametrize("value", ["1e309", "-1e309", "1e-400"])
def test_decimal_timestamp_outside_json_number_range_is_rejected(value):
    points = _one_trip([Decimal(0), Decimal(1), Decimal(value)])
    with pytest.raises(ValueError, match="Unsupported timestamp"):
        geodataframe_to_trip_geojson(points, "timestamp")


@pytest.mark.parametrize("missing", ["NaN", "sNaN"])
def test_missing_decimal_does_not_change_other_timestamp_values_or_order(missing):
    times = [Decimal("9007199254740993"), Decimal(missing), Decimal("9007199254740992")]
    coordinates = _coordinates(geodataframe_to_trip_geojson(_one_trip(times), "timestamp"))
    assert [point[3] for point in coordinates] == [9007199254740992, 9007199254740993]
    assert all(isinstance(point[3], int) for point in coordinates)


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


def test_tuple_column_names_are_json_property_keys(tmp_path):
    """MultiIndex labels cannot be GeoJSON property keys.

    Regression for https://github.com/keplergl/kepler.gl/issues/4653.
    """
    points = gpd.GeoDataFrame(
        {
            "when": [1704067200, 1704067260],
            ("meta", "tag"): ["same", "same"],
        },
        geometry=[Point(0, 0), Point(1, 1)],
        crs=4326,
    )
    columns = list(points.columns)
    collection = geodataframe_to_trip_geojson(points, "when")

    feature, = collection["features"]
    assert feature["properties"] == {"('meta', 'tag')": "same"}
    assert json.loads(json.dumps(collection))["features"][0]["properties"] == feature["properties"]
    assert list(points.columns) == columns

    out = tmp_path / "trip.html"
    KeplerGl(data={"trip": collection}).save_to_html(file_name=out)
    assert "('meta', 'tag')" in out.read_text()


def test_colliding_tuple_and_string_column_names_are_rejected():
    points = gpd.GeoDataFrame(
        {
            "when": [1704067200, 1704067260],
            ("meta", "tag"): ["same", "same"],
            "('meta', 'tag')": ["other", "other"],
        },
        geometry=[Point(0, 0), Point(1, 1)],
        crs=4326,
    )
    with pytest.raises(ValueError, match="property name"):
        geodataframe_to_trip_geojson(points, "when")


def test_multiindex_columns_produce_json_coordinates_and_properties():
    points = gpd.GeoDataFrame(
        {
            ("when", ""): [2, 1],
            ("height", ""): [5, 5],
            ("meta", "tag"): ["same", "same"],
        },
        geometry=[Point(1, 1), Point(0, 0)],
        crs=4326,
    )
    assert isinstance(points.columns, pd.MultiIndex)
    collection = geodataframe_to_trip_geojson(points, "when", altitude="height")
    feature, = json.loads(json.dumps(collection))["features"]
    assert feature["geometry"]["coordinates"] == [[0, 0, 5, 1], [1, 1, 5, 2]]
    assert feature["properties"] == {"('meta', 'tag')": "same"}


@pytest.mark.parametrize("second_label", ["('meta', 'tag')", ("meta", "tag")])
def test_property_name_cannot_identify_different_columns_across_trips(second_label):
    points = gpd.GeoDataFrame(
        {"when": [1, 2, 1, 2], "trip": ["A", "A", "B", "B"]},
        geometry=[Point(i, i) for i in range(4)],
        crs=4326,
    )
    points[("meta", "tag")] = ["a", "a", "b", "c"]
    points.insert(len(points.columns), second_label, [1, 2, 3, 3], allow_duplicates=True)
    first_trip = geodataframe_to_trip_geojson(points.iloc[:2], "when")
    assert first_trip["features"][0]["properties"] == {"trip": "A", "('meta', 'tag')": "a"}
    with pytest.raises(ValueError, match="property name"):
        geodataframe_to_trip_geojson(points, "when", group_by="trip")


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
