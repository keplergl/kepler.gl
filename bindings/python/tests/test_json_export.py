# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Tests for exporting data and config together as Kepler JSON."""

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
