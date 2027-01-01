# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Tests for exporting data and config together as Kepler JSON."""

import csv
import io
import json
import shutil
import subprocess
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pytest

from keplergl import KeplerGl
from keplergl._json_export import export_map_json


def _point_config(data_id="cities", radius=22):
    return {
        "version": "v1",
        "config": {
            "visState": {
                "layers": [{
                    "id": "cities",
                    "type": "point",
                    "config": {
                        "dataId": data_id,
                        "label": "Cities",
                        "columns": {"lat": "lat", "lng": "lng"},
                        "isVisible": True,
                        "visConfig": {"radius": radius},
                    },
                }],
                "filters": [{
                    "id": "value-range",
                    "dataId": [data_id],
                    "name": ["value"],
                    "type": "range",
                    "value": [100, 150],
                }],
            },
            "mapState": {
                "latitude": 37.76,
                "longitude": -122.42,
                "zoom": 11,
                "pitch": 30,
                "bearing": 20,
            },
        },
    }


@pytest.fixture(scope="module")
def import_json_bundle(tmp_path_factory):
    binding = Path(__file__).resolve().parents[1]
    esbuild = binding / "node_modules/.bin/esbuild"
    if not esbuild.is_file() or not shutil.which("node"):
        pytest.skip("JSON import requires Node and the widget's npm dependencies")
    bundle = tmp_path_factory.mktemp("importer") / "import-json.cjs"
    subprocess.run(
        [esbuild, "tests/check-import-json.mjs", "--bundle", "--platform=node", f"--outfile={bundle}"],
        cwd=binding,
        check=True,
    )
    return bundle


def _import_kepler_json(document, bundle):
    result = subprocess.run(
        ["node", bundle],
        input=json.dumps(document),
        text=True,
        capture_output=True,
        timeout=30,
    )
    if result.returncode:
        raise AssertionError(result.stderr)
    return json.loads(result.stdout)


class TestExportMapJson:
    def test_document_carries_rows_layers_and_camera(self, sample_df):
        document = export_map_json({"cities": sample_df}, _point_config())

        assert document["info"]["app"] == "kepler.gl"
        assert document["info"]["source"] == "kepler.gl"
        assert document["info"]["created_at"]
        dataset = document["datasets"][0]
        assert dataset["version"] == "v1"
        assert dataset["data"]["id"] == "cities"
        assert dataset["data"]["allData"] == [
            [37.7749, -122.4194, 100],
            [34.0522, -118.2437, 200],
        ]
        assert [field["name"] for field in dataset["data"]["fields"]] == ["lat", "lng", "value"]
        assert [field["type"] for field in dataset["data"]["fields"]] == ["real", "real", "integer"]
        camera = document["config"]["config"]["mapState"]
        assert camera["latitude"] == 37.76
        assert camera["longitude"] == -122.42
        assert camera["zoom"] == 11

    def test_bare_config_is_wrapped_without_copying_the_callers_dict(self, sample_df):
        config = {
            "visState": {"layers": []},
            "mapState": {"latitude": 1, "longitude": 2, "zoom": 3},
        }
        document = export_map_json({"cities": sample_df}, config)
        assert document["config"]["version"] == "v1"
        assert document["config"]["config"]["mapState"]["zoom"] == 3
        assert "version" not in config

    def test_single_renamed_dataset_keeps_the_config_id(self, sample_df):
        with pytest.warns(UserWarning, match="cities"):
            document = export_map_json({"data1": sample_df}, _point_config())
        assert document["datasets"][0]["data"]["id"] == "cities"
        layer = document["config"]["config"]["visState"]["layers"][0]["config"]
        assert layer["dataId"] == "cities"
        assert layer["visConfig"]["radius"] == 22

    def test_geojson_geometry_is_exported_as_the_feature_column(self, sample_gdf):
        config = {
            "version": "v1",
            "config": {
                "visState": {
                    "layers": [{
                        "id": "places",
                        "type": "geojson",
                        "config": {
                            "dataId": "places",
                            "columns": {"geojson": "geometry"},
                            "visConfig": {"radius": 8},
                        },
                    }]
                }
            },
        }
        original = json.loads(json.dumps(config))
        document = export_map_json({"places": sample_gdf}, config)
        assert config == original
        data = document["datasets"][0]["data"]
        assert [field["name"] for field in data["fields"]] == ["_geojson", "name"]
        assert data["fields"][0]["type"] == "geojson"
        assert data["allData"][0][1] == "SF"
        assert data["allData"][0][0]["geometry"]["coordinates"] == [-122.4194, 37.7749]
        assert document["config"]["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"] == "_geojson"

    def test_leading_zero_text_stays_text(self):
        frame = pd.DataFrame({"code": ["001", "012"], "lat": [1.0, 2.0], "lng": [3.0, 4.0]})
        data = export_map_json({"codes": frame}, {})["datasets"][0]["data"]
        assert [field["type"] for field in data["fields"]] == ["string", "real", "real"]
        assert [row[0] for row in data["allData"]] == ["001", "012"]

    def test_csv_numbers_stay_numeric(self):
        data = export_map_json(
            {"cities": "lat,lng,value\n37.5,-122.4,10\n"}, {}
        )["datasets"][0]["data"]
        assert [field["type"] for field in data["fields"]] == ["real", "real", "integer"]
        assert data["allData"] == [[37.5, -122.4, 10]]

    def test_arrow_table_rows_are_included(self):
        table = pa.table({"lat": [37.5], "lng": [-122.4], "value": [7]})
        data = export_map_json({"cities": table}, {})["datasets"][0]["data"]
        assert [field["type"] for field in data["fields"]] == ["real", "real", "integer"]
        assert data["allData"] == [[37.5, -122.4, 7]]

    def test_dictionary_arrow_columns_keep_value_types(self):
        import datetime

        stamp = datetime.datetime(2024, 1, 2, 3, 4, 5)
        later = datetime.datetime(2024, 6, 7, 8, 9, 10)

        def coded(values, value_type):
            indices = pa.array([0, 1, 0, None], type=pa.int8())
            return pa.DictionaryArray.from_arrays(indices, pa.array(values, type=value_type))

        table = pa.table({
            "count": coded([10, 20], pa.int32()),
            "score": coded([1.5, 10.0], pa.float64()),
            "flag": coded([True, False], pa.bool_()),
            "when": coded([stamp, later], pa.timestamp("ms")),
            "label": coded(["a", "b"], pa.string()),
        })
        data = export_map_json({"sample": table}, {})["datasets"][0]["data"]
        assert [(field["name"], field["type"], field["analyzerType"]) for field in data["fields"]] == [
            ("count", "integer", "INT"),
            ("score", "real", "FLOAT"),
            ("flag", "boolean", "BOOLEAN"),
            ("when", "timestamp", "DATETIME"),
            ("label", "string", "STRING"),
        ]
        assert data["allData"] == [
            [10, 1.5, True, "2024-01-02T03:04:05.000000", "a"],
            [20, 10.0, False, "2024-06-07T08:09:10.000000", "b"],
            [10, 1.5, True, "2024-01-02T03:04:05.000000", "a"],
            [None, None, None, None, None],
        ]

    def test_geojson_preserves_feature_members_and_reserved_property(self):
        feature = {"type": "Feature", "id": 7, "bbox": [1, 2, 1, 2], "source": "survey",
                   "properties": {"_geojson": "source label", "name": "station"},
                   "geometry": {"type": "Point", "coordinates": [1, 2]}}
        data = export_map_json({"places": feature}, {})["datasets"][0]["data"]
        assert [field["name"] for field in data["fields"]] == ["_geojson", "name"]
        assert data["allData"] == [[feature, "station"]]

    def test_invalid_data_override_leaves_existing_file_intact(self, tmp_path):
        path = tmp_path / "map.json"
        path.write_text("original map")
        with pytest.raises(ValueError, match="unsupported dataset"):
            KeplerGl().save_to_json(file_name=path, data={"bad": object()})
        assert path.read_text() == "original map"

    def test_h3_fields_accept_only_valid_cell_indexes(self):
        cells = ["8009fffffffffff", "8108bffffffffff", "8f28308280f18f2"]
        other_ids = ["81087ffffffffff", "80f5fffffffffff", "8928308280ffffe"]
        # A deleted pentagon child, an out-of-range base and an invalid unused digit.
        frame = pd.DataFrame({value: [value] for value in cells + other_ids})
        data = export_map_json({"cells": frame}, {})["datasets"][0]["data"]
        assert [f["type"] for f in data["fields"]] == ["h3"] * len(cells) + ["string"] * len(other_ids)
        assert data["allData"] == [cells + other_ids]

    def test_empty_map_is_still_a_kepler_document(self):
        document = export_map_json({}, {"version": "v1", "config": {"mapState": {"zoom": 4}}})
        assert document["datasets"] == []
        assert document["info"]["app"] == "kepler.gl"
        assert document["config"]["config"]["mapState"]["zoom"] == 4


class TestImportKeplerJson:
    def test_datasets_layer_bindings_and_view_survive(self, sample_df, sample_gdf, import_json_bundle):
        config = _point_config()
        config["config"]["visState"]["layers"].append({
            "id": "places",
            "type": "geojson",
            "config": {
                "dataId": "places",
                "label": "Places",
                "columns": {"geojson": "geometry"},
                "isVisible": True,
                "visConfig": {"radius": 8},
            },
        })
        document = export_map_json({"cities": sample_df, "places": sample_gdf}, config, app_name="Field map")
        assert document["info"]["appName"] == "Field map"
        restored = _import_kepler_json(document, import_json_bundle)

        assert restored["viewport"] == {
            "latitude": 37.76,
            "longitude": -122.42,
            "zoom": 11,
            "pitch": 30,
            "bearing": 20,
        }
        cities = restored["datasets"]["cities"]
        assert cities["fields"] == [["lat", "real"], ["lng", "real"], ["value", "integer"]]
        assert cities["rows"] == [
            [37.7749, -122.4194, 100],
            [34.0522, -118.2437, 200],
        ]
        places = restored["datasets"]["places"]
        assert places["fields"][0] == ["_geojson", "geojson"]
        assert places["rows"][0][1] == "SF"
        assert places["rows"][0][0]["geometry"]["coordinates"] == [-122.4194, 37.7749]
        assert places["rows"][1][1] == "LA"

        layers = {layer["id"]: layer for layer in restored["layers"]}
        assert layers["cities"]["type"] == "point"
        assert layers["cities"]["dataId"] == "cities"
        assert layers["cities"]["columns"]["lat"] == "lat"
        assert layers["cities"]["columns"]["lng"] == "lng"
        assert layers["cities"]["radius"] == 22
        assert layers["places"]["type"] == "geojson"
        assert layers["places"]["dataId"] == "places"
        assert layers["places"]["columns"]["geojson"] == "_geojson"
        assert layers["places"]["radius"] == 8
        assert restored["filters"] == [{
            "id": "value-range",
            "type": "range",
            "dataId": ["cities"],
            "name": ["value"],
            "value": [100, 150],
        }]

    def test_timestamp_does_not_rewrite_padded_text(self, import_json_bundle):
        frame = pd.DataFrame({
            "code": ["001", "012"],
            "when": pd.to_datetime(["2024-01-15 10:30:00", "2024-01-16 11:00:00"]),
            "lat": [37.5, 38.5],
            "lng": [-122.4, -122.5],
        })
        config = _point_config(data_id="events")
        document = export_map_json({"events": frame}, config)
        when = next(field for field in document["datasets"][0]["data"]["fields"] if field["name"] == "when")
        assert when["type"] == "timestamp"
        assert when["format"] == "YYYY-M-DTHH:mm:ss.SSSS"
        restored = _import_kepler_json(document, import_json_bundle)
        table = restored["datasets"]["events"]
        assert table["fields"] == [
            ["code", "string"],
            ["when", "timestamp"],
            ["lat", "real"],
            ["lng", "real"],
        ]
        assert table["rows"][0][0] == "001"
        assert table["rows"][0][1].startswith("2024-01-15T10:30:00")
        assert restored["layers"][0]["columns"]["lat"] == "lat"
        assert restored["viewport"]["zoom"] == 11

    def test_temporal_spatial_and_text_fields_survive_import(self, import_json_bundle):
        rows = [
            {"when": "2024-01-01 02:00:00+02:00", "cell": "8928308280fffff",
             "code": "001", "label": "01xxxxxxxxxxxxxxxx", "shape": "POINT (2 3)"},
            {"when": "2024-01-01T00:01:00.123456789Z", "cell": "8928308280bffff",
             "code": "012", "label": "8928308280ffffe", "shape": "POINT (4 5)"},
        ]
        frame = pd.DataFrame(rows)
        arrow = pa.table({**frame.to_dict("list"), "when": pa.array(
            [1704067200000000000, 1704067260123456789], type=pa.timestamp("ns", tz="Europe/Paris")
        )})
        features = {"type": "FeatureCollection", "features": [
            {"type": "Feature", "geometry": None, "properties": row} for row in rows
        ]}
        sources = {"frame": frame, "geojson": features, "csv": frame.to_csv(index=False), "arrow": arrow}
        window = [1704067210000, 1704067250000]
        config = {"visState": {
            "filters": [{"id": name, "dataId": [name], "name": ["when"],
                         "type": "timeRange", "value": window} for name in sources],
            "layers": [{"id": name, "type": "geojson", "config": {
                "dataId": name, "columns": {"geojson": "shape"}
            }} for name in sources],
        }}
        restored = _import_kepler_json(export_map_json(sources, config), import_json_bundle)
        filters = {f["id"]: f for f in restored["filters"]}
        layers = {layer["id"]: layer for layer in restored["layers"]}
        for name in sources:
            table = restored["datasets"][name]
            fields = dict(table["fields"])
            assert fields["when"] == "timestamp"
            assert fields["cell"] == "h3"
            assert fields["code"] == fields["label"] == "string"
            assert fields["shape"] == "geojson"
            records = [dict(zip(fields, row)) for row in table["rows"]]
            assert [row["code"] for row in records] == ["001", "012"]
            assert [row["label"] for row in records] == [row["label"] for row in rows]
            assert [pd.Timestamp(row["when"]).value for row in records] == [
                1704067200000000000, 1704067260123456789
            ]
            assert filters[name]["type"] == "timeRange"
            assert filters[name]["value"] == window
            assert layers[name]["columns"]["geojson"] == "shape"

    def test_native_times_and_arrow_maps_keep_their_values(self, import_json_bundle):
        times = pd.to_datetime(["2024-01-01T00:00:00.000000001", "2024-01-01T00:00:00.000000002"])
        frame = pd.DataFrame({"when": times})
        arrow = pa.table({
            "clock": pa.array([123456789, None], type=pa.time64("ns")),
            "attrs": pa.array([[("rank", 1)], None], type=pa.map_(pa.string(), pa.int64())),
        })
        restored = _import_kepler_json(export_map_json({"frame": frame, "arrow": arrow}, {}),
                                       import_json_bundle)["datasets"]
        assert [pd.Timestamp(row[0]).value for row in restored["frame"]["rows"]] == [
            time.value for time in times
        ]
        assert restored["arrow"]["fields"] == [["clock", "timestamp"], ["attrs", "object"]]
        assert restored["arrow"]["rows"] == [["1970-01-01T00:00:00.123456789", {"rank": 1}], [None, None]]

    def test_nested_arrow_maps_are_saved_as_objects(self):
        attrs = pa.map_(pa.string(), pa.int64())
        table = pa.table({
            "listed": pa.array([[[("a", 1)], None], None], type=pa.list_(attrs)),
            "fixed": pa.array([[[("a", 1)]], None], type=pa.list_(attrs, 1)),
            "struct": pa.array([{"attrs": [("a", 1)], "id": 7}, {"attrs": None, "id": 8}],
                               type=pa.struct([("attrs", attrs), ("id", pa.int64())])),
            "nested": pa.array([[("outer", [("a", 1)]), ("none", None)], []],
                               type=pa.map_(pa.string(), attrs)),
            "pairs": pa.array([[["a", "b"]], []], type=pa.list_(pa.list_(pa.string()))),
        })
        dataset = export_map_json({"arrow": table}, {})["datasets"][0]["data"]
        assert dataset["allData"] == [
            [[{"a": 1}, None], [{"a": 1}], {"attrs": {"a": 1}, "id": 7},
             {"outer": {"a": 1}, "none": None}, [["a", "b"]]],
            [None, None, {"attrs": None, "id": 8}, {}, []],
        ]

    @pytest.mark.parametrize("dense", [True, False])
    def test_arrow_maps_in_unions_are_saved_as_objects(self, dense):
        def table(first_map):
            maps = pa.array([first_map, None, [("b", 2)]], type=pa.map_(pa.string(), pa.int64()))
            children, names = [maps, pa.array([None, 6, None], pa.int64())], ["map", "number"]
            codes = pa.array([0, 1, 0], pa.int8())
            if dense:
                union = pa.UnionArray.from_dense(codes, pa.array([0, 1, 2], pa.int32()), children, names)
            else:
                union = pa.UnionArray.from_sparse(codes, children, names)
            return pa.table({"cell": pa.StructArray.from_arrays([union], ["value"])})

        dataset = export_map_json({"arrow": table([("a", 1)])}, {})["datasets"][0]["data"]
        assert dataset["allData"] == [[{"value": {"a": 1}}], [{"value": 6}], [{"value": {"b": 2}}]]
        with pytest.raises(ValueError, match="'a' more than once"):
            export_map_json({"arrow": table([("a", 1), ("a", 2)])}, {})

    def test_arrow_map_with_a_repeated_key_is_not_silently_reduced(self):
        attrs = pa.array([[("a", 1), ("a", 2)]], type=pa.map_(pa.string(), pa.int64()))
        with pytest.raises(ValueError, match="Cannot export PyArrow dataset 'arrow'.*'a' more than once"):
            export_map_json({"arrow": pa.table({"attrs": attrs})}, {})

    def test_large_identifiers_survive_javascript_number_precision(self, import_json_bundle):
        large = 2**53 + 1
        sources = {
            "frame": pd.DataFrame({"id": [large]}), "csv": f"id\n{large}\n",
            "arrow": pa.table({"id": [large], "nested": [[large]]}),
        }
        restored = _import_kepler_json(export_map_json(sources, {}), import_json_bundle)["datasets"]
        assert restored["frame"]["rows"] == restored["csv"]["rows"] == [[str(large)]]
        assert restored["arrow"]["rows"] == [[str(large), [str(large)]]]

    def test_arrow_clock_filter_keeps_its_original_day(self, import_json_bundle):
        table = pa.table({"clock": pa.array([0, 30000123456], type=pa.time64("ns"))})
        window = [1704067210000, 1704067220000]
        config = {"visState": {"filters": [{"id": "clock", "dataId": ["events"], "name": ["clock"],
                                            "type": "timeRange", "value": window}]}}
        state = _import_kepler_json(export_map_json({"events": table}, config), import_json_bundle)
        assert state["filters"][0]["type"] == "timeRange"
        assert state["filters"][0]["value"] == window
        assert state["datasets"]["events"]["rows"][1] == ["2024-01-01T00:00:30.000123456"]

    def test_widget_numeric_text_and_arrow_index_survive_import(self, tmp_path, import_json_bundle):
        frame = pd.DataFrame({"value": ["100", "200"]}, index=pd.Index([4, 7], name="station"))
        widget = KeplerGl(data={"cities": frame}, config=_point_config())
        widget.add_data(frame, "arrow", use_arrow=True)
        path = tmp_path / "map.json"
        widget.save_to_json(path)
        restored = _import_kepler_json(json.loads(path.read_text()), import_json_bundle)
        assert restored["datasets"]["arrow"]["fields"] == [["value", "string"], ["station", "integer"]]
        assert restored["datasets"]["arrow"]["rows"] == [["100", 4], ["200", 7]]
        assert restored["datasets"]["cities"]["fields"] == [["value", "integer"]]
        assert restored["filters"][0]["type"] == "range"
        assert restored["filters"][0]["value"] == [100, 150]

    def test_delimited_coordinates_keep_their_point_layers(self, import_json_bundle):
        sources = {}
        layers = []
        delimiters = {"tsv": "\t", "semicolon": ";", "pipe": "|", "csv": ","}
        for name, sep in delimiters.items():
            stream = io.StringIO()
            writer = csv.writer(stream, delimiter=sep)
            writer.writerows([["lat", "lng", "label,;|"], [37.5, -122.4, 'a"b' + sep + "c"],
                              [38.5, -123.4, "NULL"]])
            sources[name] = stream.getvalue()
            layer = _point_config(name)["config"]["visState"]["layers"][0]
            layers.append({**layer, "id": name})
        restored = _import_kepler_json(
            export_map_json(sources, {"visState": {"layers": layers}}), import_json_bundle
        )
        for name, sep in delimiters.items():
            data = restored["datasets"][name]
            assert data["fields"] == [["lat", "real"], ["lng", "real"], ["label,;|", "string"]]
            assert data["rows"] == [[37.5, -122.4, 'a"b' + sep + "c"], [38.5, -123.4, None]]
        assert {(layer["id"], layer["columns"]["lat"], layer["columns"]["lng"])
                for layer in restored["layers"]} == {(name, "lat", "lng") for name in sources}

    def test_renamed_dataset_still_binds_after_import(self, sample_df, import_json_bundle):
        with pytest.warns(UserWarning, match="cities"):
            document = export_map_json({"data1": sample_df}, _point_config())
        restored = _import_kepler_json(document, import_json_bundle)
        assert "cities" in restored["datasets"]
        assert "data1" not in restored["datasets"]
        layer = restored["layers"][0]
        assert layer["dataId"] == "cities"
        assert layer["columns"]["lat"] == "lat"
        assert layer["radius"] == 22
        assert restored["viewport"]["zoom"] == 11


class TestSaveToJson:
    def test_writes_the_widget_map(self, sample_df, tmp_path):
        config = _point_config()
        widget = KeplerGl(data={"cities": sample_df}, config=config, app_name="Notebook")
        out = tmp_path / "map.json"
        widget.save_to_json(file_name=str(out))
        document = json.loads(out.read_text())
        assert document["info"]["app"] == "kepler.gl"
        assert document["info"]["appName"] == "Notebook"
        assert document["datasets"][0]["data"]["id"] == "cities"
        assert document["datasets"][0]["data"]["allData"][0] == [37.7749, -122.4194, 100]
        assert document["config"]["config"]["mapState"]["bearing"] == 20

    def test_file_name_defaults_and_override_data_is_used(self, sample_df, tmp_path, monkeypatch):
        widget = KeplerGl(data={"cities": sample_df}, config=_point_config())
        monkeypatch.chdir(tmp_path)
        widget.save_to_json(data={"cities": sample_df.iloc[:1]})
        document = json.loads(Path("keplergl_map.json").read_text())
        assert document["datasets"][0]["data"]["allData"] == [[37.7749, -122.4194, 100]]
