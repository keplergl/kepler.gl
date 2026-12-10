# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Tests for save_to_html and HTML export functionality."""

import html
import json
import os
import warnings
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path
import shutil
import subprocess
import pandas as pd
import geopandas as gpd
import pytest
from shapely import wkb
from shapely.geometry import Point

from keplergl import KeplerGl
from keplergl._html_export import (
    _dataset_to_csv,
    _dataset_to_geojson,
    _feature_property_names,
    _fixup_geojson_columns,
    _serialize_datasets_for_html,
    export_map_html,
    ES_MODULE_SHIMS_VERSION,
    REACT_VERSION,
    REDUX_VERSION,
)

_INJECTED_SCRIPT = "</script><script>globalThis.injected=1</script>"


def _construction_config():
    """Saved map whose layer radius and time filter belong to dataset Construction."""
    return {
        "version": "v1",
        "config": {
            "visState": {
                "layers": [{
                    "id": "points",
                    "type": "point",
                    "config": {
                        "dataId": "Construction",
                        "label": "construction",
                        "columns": {"lat": "lat", "lng": "lng"},
                        "visConfig": {"radius": 3},
                    },
                }],
                "filters": [{
                    "id": "time",
                    "dataId": ["Construction"],
                    "name": ["date"],
                    "type": "timeRange",
                    "value": [1646092800000, 1646179200000],
                    "animationWindow": "incremental",
                    "view": "enlarged",
                    "plotType": {"type": "histogram", "colorsByDataId": {"Construction": "#000"}},
                }],
                "interactionConfig": {
                    "tooltip": {
                        "fieldsToShow": {"Construction": [{"name": "date", "format": None}]},
                        "enabled": True,
                    }
                },
            }
        },
    }


def _dataset_id_warnings(caught):
    return [
        item for item in caught
        if issubclass(item.category, UserWarning) and "dataId" in str(item.message)
    ]


@pytest.fixture
def widget_renderer_url():
    manifest = Path(__file__).resolve().parents[1] / "package.json"
    version = json.loads(manifest.read_text())["dependencies"]["@kepler.gl/components"]
    return f"https://unpkg.com/kepler.gl@{version}/umd/keplergl.min.js"


class _ScriptTextParser(HTMLParser):
    """Collect script bodies the way an HTML parser splits elements."""

    def __init__(self):
        super().__init__()
        self.links = []
        self.texts = []
        self._chunks = None

    def handle_starttag(self, tag, attrs):
        if tag == "link":
            self.links.append(dict(attrs))
        if tag == "script":
            self._chunks = []

    def handle_data(self, data):
        if self._chunks is not None:
            self._chunks.append(data)

    def handle_endtag(self, tag):
        if tag == "script" and self._chunks is not None:
            self.texts.append("".join(self._chunks))
            self._chunks = None


def _script_texts(page):
    parser = _ScriptTextParser()
    parser.feed(page)
    parser.close()
    return parser.texts


@pytest.fixture(scope="module")
def export_layers_bundle(tmp_path_factory):
    binding = Path(__file__).resolve().parents[1]
    esbuild = binding / "node_modules/.bin/esbuild"
    if not esbuild.is_file() or not shutil.which("node"):
        pytest.skip("Layer round trip requires Node and the widget's npm dependencies")
    bundle = tmp_path_factory.mktemp("renderer") / "export-layers.cjs"
    subprocess.run([esbuild, "tests/check-export-layers.mjs", "--bundle", "--platform=node",
                    f"--outfile={bundle}"], cwd=binding, check=True)
    return bundle


def _load_exported_layers(page, bundle):
    scripts = _script_texts(page)
    store = next(script for script in scripts if "/** END STORE **/" in script)
    bootstrap = next(script for script in scripts if "keplerGl.addDataToMap(" in script)
    return json.loads(subprocess.check_output(
        ["node", bundle, "load"], text=True, timeout=30,
        input=json.dumps([store.split("/** END STORE **/")[0], bootstrap]),
    ))


def _decode_json_after(page, marker):
    start = page.index(marker) + len(marker)
    value, _ = json.JSONDecoder().raw_decode(page[start:])
    return value


def _exported_rows(page):
    return json.loads(_decode_json_after(page, "keplerGl.processCsvData(JSON.parse("))


def _assert_script_payload_contained(page, payload):
    """The payload must not create another script element."""
    texts = _script_texts(page)
    assert len(texts) == len(_script_texts(export_map_html({}, {})))
    assert not any(text.strip() == "globalThis.injected=1" for text in texts)
    assert "<script>globalThis.injected=1" not in page
    assert "\u2028" not in "".join(texts)
    assert "\u2029" not in "".join(texts)
    if "<" in payload:
        assert "\\u003c" in page
    return texts


class TestDatasetToCsv:
    """Tests for _dataset_to_csv conversion."""

    def test_dataframe(self, sample_df):
        result = _dataset_to_csv(sample_df)
        assert "lat" in result
        assert "lng" in result
        assert "37.7749" in result

    def test_geodataframe_converts_geometry_to_wkt(self, sample_gdf):
        result = _dataset_to_csv(sample_gdf)
        assert "name" in result
        assert "POINT" in result

    def test_geodataframe_reprojects_to_4326(self):
        gdf = gpd.GeoDataFrame(
            {"name": ["A"]},
            geometry=[Point(500000, 4649776)],
            crs="EPSG:32610",
        )
        result = _dataset_to_csv(gdf)
        assert "POINT" in result
        assert "name" in result

    def test_geodataframe_already_4326_no_reproject(self, sample_gdf):
        """Ensure CRS EPSG:4326 data is not needlessly reprojected."""
        result = _dataset_to_csv(sample_gdf)
        assert "POINT" in result
        assert "-122.41" in result
        assert "37.77" in result

    def test_geodataframe_no_crs_skips_reproject(self):
        """GeoDataFrame with no CRS should not trigger reprojection."""
        gdf = gpd.GeoDataFrame(
            {"name": ["A"]},
            geometry=[Point(-122.4, 37.8)],
        )
        assert gdf.crs is None
        result = _dataset_to_csv(gdf)
        assert "POINT" in result

    def test_csv_string_passthrough(self):
        csv = "lat,lng\n37.7749,-122.4194"
        assert _dataset_to_csv(csv) == csv

    def test_unsupported_type_returns_none(self):
        assert _dataset_to_csv(12345) is None

    def test_empty_dataframe(self):
        df = pd.DataFrame({"a": [], "b": []})
        result = _dataset_to_csv(df)
        assert "a" in result
        assert "b" in result


class TestDatasetToGeojson:
    """Tests for _dataset_to_geojson conversion."""

    def test_geodataframe(self, sample_gdf):
        result = _dataset_to_geojson(sample_gdf)
        assert result is not None
        assert result["type"] == "FeatureCollection"
        assert len(result["features"]) == 2

    def test_geodataframe_reprojects_non_4326(self):
        """GeoDataFrame in non-4326 CRS should be reprojected."""
        gdf = gpd.GeoDataFrame(
            {"name": ["A"]},
            geometry=[Point(500000, 4649776)],
            crs="EPSG:32610",
        )
        result = _dataset_to_geojson(gdf)
        assert result is not None
        coords = result["features"][0]["geometry"]["coordinates"]
        assert -125 < coords[0] < -119
        assert 37 < coords[1] < 43

    def test_geodataframe_already_4326_no_reproject(self, sample_gdf):
        """Ensure CRS EPSG:4326 data is not needlessly reprojected."""
        result = _dataset_to_geojson(sample_gdf)
        coords = result["features"][0]["geometry"]["coordinates"]
        assert abs(coords[0] - (-122.4194)) < 1e-4
        assert abs(coords[1] - 37.7749) < 1e-4

    def test_geodataframe_no_crs_skips_reproject(self):
        """GeoDataFrame with no CRS should not trigger reprojection."""
        gdf = gpd.GeoDataFrame(
            {"name": ["A"]},
            geometry=[Point(-122.4, 37.8)],
        )
        assert gdf.crs is None
        result = _dataset_to_geojson(gdf)
        assert result is not None
        coords = result["features"][0]["geometry"]["coordinates"]
        assert abs(coords[0] - (-122.4)) < 1e-4

    def test_geojson_dict(self):
        geojson = {"type": "FeatureCollection", "features": []}
        assert _dataset_to_geojson(geojson) is geojson

    def test_geojson_feature_dict(self):
        feature = {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [0, 0]},
            "properties": {},
        }
        assert _dataset_to_geojson(feature) is feature

    def test_geojson_string(self):
        geojson_str = json.dumps({"type": "FeatureCollection", "features": []})
        result = _dataset_to_geojson(geojson_str)
        assert result is not None
        assert result["type"] == "FeatureCollection"

    @pytest.mark.parametrize(
        "geometry",
        [
            {"type": "Point", "coordinates": [1, 2]},
            {"type": "MultiPoint", "coordinates": [[1, 2], [3, 4]]},
            {"type": "LineString", "coordinates": [[1, 2], [3, 4]]},
            {"type": "MultiLineString", "coordinates": [[[1, 2], [3, 4]]]},
            {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [0, 1], [0, 0]]]},
            {"type": "MultiPolygon", "coordinates": [[[[0, 0], [1, 0], [0, 1], [0, 0]]]]},
            {"type": "GeometryCollection", "geometries": [{"type": "Point", "coordinates": [1, 2]}]},
        ],
        ids=lambda geometry: geometry["type"],
    )
    def test_geometry_only_geojson_string(self, geometry):
        """Bare geometry documents are GeoJSON, same as the widget serializer."""
        assert _dataset_to_geojson(json.dumps(geometry)) == geometry

    def test_non_geojson_json_string_returns_none(self):
        assert _dataset_to_geojson(json.dumps({"key": "value"})) is None

    def test_non_geojson_dict_returns_none(self):
        assert _dataset_to_geojson({"key": "value"}) is None

    def test_non_geojson_string_returns_none(self):
        assert _dataset_to_geojson("just a csv string\n1,2,3") is None

    def test_dataframe_returns_none(self):
        df = pd.DataFrame({"x": [1]})
        assert _dataset_to_geojson(df) is None

    def test_int_returns_none(self):
        assert _dataset_to_geojson(42) is None

    def test_geodataframe_with_datetime(self):
        """GeoDataFrame with datetime column should serialize without error."""
        gdf = gpd.GeoDataFrame(
            {
                "name": ["A", "B"],
                "timestamp": pd.to_datetime(["2024-01-01", "2024-06-15"]),
            },
            geometry=[Point(-122.4, 37.8), Point(-118.2, 34.0)],
            crs="EPSG:4326",
        )
        result = _dataset_to_geojson(gdf)
        assert result is not None
        assert result["type"] == "FeatureCollection"
        assert len(result["features"]) == 2
        ts_val = result["features"][0]["properties"]["timestamp"]
        assert "2024" in str(ts_val)

    def test_geodataframe_with_datetime_custom_encoder(self):
        """json_encoder=None should raise on datetime columns."""
        gdf = gpd.GeoDataFrame(
            {
                "name": ["A"],
                "timestamp": pd.to_datetime(["2024-01-01"]),
            },
            geometry=[Point(-122.4, 37.8)],
            crs="EPSG:4326",
        )
        with pytest.raises(TypeError):
            _dataset_to_geojson(gdf, json_encoder=None)


class TestSerializeDatasetsForHtml:
    """Tests for _serialize_datasets_for_html JS snippet generation."""

    def test_empty_dataframe_keeps_header(self):
        js, _ = _serialize_datasets_for_html({"empty": pd.DataFrame(columns=["lat", "lng"])})
        assert _exported_rows(js) == [["lat", "lng"]]

    def test_nested_cells_and_timestamps(self):
        df = pd.DataFrame({
            "metadata": [{"category": "food"}, None],
            "tags": [["food", "late"], None],
            "when": pd.to_datetime(["2024-01-15 10:30:00", None]),
        })
        js, _ = _serialize_datasets_for_html({"places": df})
        assert _exported_rows(js) == [
            ["metadata", "tags", "when"],
            [{"category": "food"}, ["food", "late"], "2024-01-15T10:30:00.000000"],
            [None, None, None],
        ]

    def test_nested_missing_values(self):
        df = pd.DataFrame({"metadata": [{"values": [float("nan"), float("inf"), "NaN"]}, None]})
        js, _ = _serialize_datasets_for_html({"places": df})
        assert _exported_rows(js) == [["metadata"], [{"values": [None, None, "NaN"]}], [None]]

    def test_dataframe_produces_processCsvData_call(self, sample_df):
        js, _ = _serialize_datasets_for_html({"cities": sample_df})
        assert "processCsvData" in js
        assert '"cities"' in js

    def test_geojson_dict_produces_processGeojson_call(self):
        geojson = {"type": "FeatureCollection", "features": []}
        js, _ = _serialize_datasets_for_html({"geo": geojson})
        assert "processGeojson" in js
        assert '"geo"' in js

    def test_geodataframe_produces_processGeojson_call(self, sample_gdf):
        js, _ = _serialize_datasets_for_html({"points": sample_gdf})
        assert "processGeojson" in js
        assert '"points"' in js

    def test_geodataframe_arrow_period_properties(self):
        import pyarrow as pa

        months = pa.array(pd.Series([pd.Period("2024-01", freq="M"), pd.NaT]))
        frame = gpd.GeoDataFrame(
            {"month": months.to_pandas(types_mapper=pd.ArrowDtype).array},
            index=[10, 20], geometry=[Point(0, 0), Point(1, 1)], crs=4326,
        )
        features = _dataset_to_geojson(frame)["features"]
        assert [feature["properties"]["month"] for feature in features] == ["2024-01", None]
        assert frame["month"].dtype == pd.ArrowDtype(months.type)

    def test_csv_string_produces_processCsvData_call(self):
        js, _ = _serialize_datasets_for_html({"csv": "a,b\n1,2"})
        assert "processCsvData" in js

    def test_geometry_only_geojson_string_produces_processGeojson_call(self):
        value = json.dumps({"type": "Point", "coordinates": [1, 2]})
        js, _ = _serialize_datasets_for_html({"point": value})
        assert "processGeojson" in js
        assert "processCsvData" not in js

    def test_non_geojson_json_string_produces_processCsvData_call(self):
        js, _ = _serialize_datasets_for_html({"meta": json.dumps({"key": "value"})})
        assert "processCsvData" in js
        assert "processGeojson" not in js

    def test_multiple_datasets(self, sample_df, sample_gdf):
        js, _ = _serialize_datasets_for_html({
            "tabular": sample_df,
            "spatial": sample_gdf,
        })
        assert _exported_rows(js)[0] == ["lat", "lng", "value"]
        assert "processGeojson" in js
        assert '"tabular"' in js
        assert '"spatial"' in js

    def test_empty_data(self):
        js, _ = _serialize_datasets_for_html({})
        assert js == ""

    def test_unsupported_value_is_omitted(self):
        assert _serialize_datasets_for_html({"n": 12345}) == ("", {})

    def test_pyarrow_table_produces_processCsvData_call(self):
        """A non-spatial Arrow table retains nested cells in the exported rows."""
        pa = pytest.importorskip("pyarrow")
        from datetime import date

        table = pa.table({
            "lat": [37.8, float("nan")], "tags": [["a", "b"], None],
            "meta": [{"ids": [1, 2]}, None], "day": [date(2024, 1, 1), None],
        })
        js, _ = _serialize_datasets_for_html({"cities": table}, json_encoder=None)
        assert "processCsvData" in js
        assert "processGeojson" not in js
        assert "cities" in js
        assert _exported_rows(js) == [
            ["lat", "tags", "meta", "day"],
            ["37.8", ["a", "b"], {"ids": [1, 2]}, "2024-01-01"],
            [None, None, None, None],
        ]

    def test_pyarrow_preserves_physical_index_column(self):
        import pyarrow as pa

        frame = pd.DataFrame({"lat": [37.8], "lng": [-122.4]}).set_index("lat")
        page = export_map_html({"cities": pa.Table.from_pandas(frame)}, config={})
        assert _exported_rows(page) == [["lng", "lat"], ["-122.4", "37.8"]]

    def test_pyarrow_reserved_property_fails_with_dataset_name(self):
        import pyarrow as pa
        import geoarrow.pyarrow as ga

        table = pa.table({"main": ga.as_geoarrow(["POINT (0 1)"]), "_geojson": ["mine"]})
        with pytest.raises(ValueError, match="PyArrow dataset 'places'.*'_geojson'"):
            export_map_html({"places": table}, config={})

    @pytest.mark.parametrize("dtype, value", [("int64", -(2**53 + 1)), ("uint64", 2**63 + 1)])
    def test_pyarrow_unsafe_integer_names_dataset_and_field(self, dtype, value):
        import pyarrow as pa

        table = pa.table({"id": pa.array([value, None], type=dtype)})
        with pytest.raises(ValueError, match="PyArrow dataset 'cities'.*column 'id'.*safe integer"):
            export_map_html({"cities": table}, config={})

    def test_empty_pyarrow_table_keeps_columns(self):
        pa = pytest.importorskip("pyarrow")
        table = pa.table({
            "lat": pa.array([], type=pa.float64()),
            "lng": pa.array([], type=pa.float64()),
            "tags": pa.array([], type=pa.list_(pa.string())),
            "meta": pa.array([], type=pa.struct([("category", pa.string())])),
            "coded": pa.DictionaryArray.from_arrays(
                pa.array([], type=pa.int32()), pa.array([], type=pa.list_(pa.string(), 2)),
            ),
            "count": pa.DictionaryArray.from_arrays(
                pa.array([], type=pa.int8()), pa.array([], type=pa.int32()),
            ),
            "flag": pa.DictionaryArray.from_arrays(
                pa.array([], type=pa.int8()), pa.array([], type=pa.bool_()),
            ),
            "when": pa.DictionaryArray.from_arrays(
                pa.array([], type=pa.int8()), pa.array([], type=pa.timestamp("ms")),
            ),
            "attrs": pa.array([], type=pa.map_(pa.string(), pa.string())),
        })
        js, _ = _serialize_datasets_for_html({"empty": table})
        data = _decode_json_after(js, "data: ")
        assert data["rows"] == []
        assert [(f["name"], f["type"], f["analyzerType"]) for f in data["fields"]] == [
            ("lat", "real", "FLOAT"), ("lng", "real", "FLOAT"), ("tags", "array", "ARRAY"),
            ("meta", "object", "OBJECT"), ("coded", "array", "ARRAY"),
            ("count", "integer", "INT"), ("flag", "boolean", "BOOLEAN"),
            ("when", "timestamp", "DATETIME"), ("attrs", "object", "OBJECT"),
        ]

    def test_empty_geodataframe_keeps_schema(self):
        """A zero-row GeoDataFrame keeps the columns the widget loads."""
        gdf = gpd.GeoDataFrame(
            {"name": pd.Series(dtype=str)},
            geometry=gpd.GeoSeries([], crs=4326),
        )
        js, columns = _serialize_datasets_for_html({"cities": gdf})
        assert "processGeojson" not in js
        assert "cities" not in columns
        data = _decode_json_after(js, "data: ")
        assert data["rows"] == []
        assert [(field["name"], field["type"], field["analyzerType"]) for field in data["fields"]] == [
            ("name", "string", "STRING"),
            ("geometry", "geojson", "GEOMETRY"),
        ]

    def test_empty_geodataframe_keeps_attribute_types_and_geometry_name(self):
        frame = gpd.GeoDataFrame(
            {
                "name": pd.Series(dtype=str),
                "count": pd.Series(dtype="int64"),
                "score": pd.Series(dtype="float64"),
                "active": pd.Series(dtype=bool),
                "at": pd.Series(dtype="datetime64[ns]"),
            },
            geometry=gpd.GeoSeries([], crs=3857),
        ).rename_geometry("shape")
        frame["other"] = gpd.GeoSeries([], crs=3857)
        js, columns = _serialize_datasets_for_html({"shapes": frame})
        assert "processGeojson" not in js
        assert columns == {}
        data = _decode_json_after(js, "data: ")
        assert data["rows"] == []
        assert [(field["name"], field["type"], field["analyzerType"]) for field in data["fields"]] == [
            ("name", "string", "STRING"),
            ("count", "integer", "INT"),
            ("score", "real", "FLOAT"),
            ("active", "boolean", "BOOLEAN"),
            ("at", "timestamp", "DATETIME"),
            ("shape", "geojson", "GEOMETRY"),
            ("other", "string", "STRING"),
        ]

    def test_empty_geodataframe_stringifies_column_labels(self):
        frame = gpd.GeoDataFrame(
            {0: gpd.GeoSeries([], crs=4326), 1: pd.Series(dtype=str)}
        ).set_geometry(0)
        js, _ = _serialize_datasets_for_html({"cities": frame})
        data = _decode_json_after(js, "data: ")
        assert [(field["name"], field["type"]) for field in data["fields"]] == [
            ("0", "geojson"),
            ("1", "string"),
        ]

    def test_empty_geodataframe_matches_widget_extension_types(self):
        import pyarrow as pa

        period = pd.Series(dtype="period[M]")
        frame = gpd.GeoDataFrame(
            {
                "amount": pd.Series(dtype=pd.CategoricalDtype([Decimal("1.25")])),
                "period": period,
                "arrow_period": pa.array(period).to_pandas(types_mapper=pd.ArrowDtype),
            },
            geometry=gpd.GeoSeries([], crs=4326),
        )
        js, _ = _serialize_datasets_for_html({"cities": frame})
        fields = _decode_json_after(js, "data: ")["fields"]
        # Period labels match the widget. Arrow would otherwise store the ordinal.
        assert [(f["name"], f["type"], f["analyzerType"]) for f in fields] == [
            ("amount", "real", "FLOAT"),
            ("period", "string", "STRING"),
            ("arrow_period", "string", "STRING"),
            ("geometry", "geojson", "GEOMETRY"),
        ]

    def test_empty_geodataframe_rejects_colliding_column_names(self):
        frame = gpd.GeoDataFrame(
            {0: gpd.GeoSeries([], crs=4326), "0": pd.Series(dtype=str)}
        ).set_geometry(0)
        with pytest.raises(ValueError, match="GeoDataFrame dataset 'cities'.*field name '0'") as exc_info:
            _serialize_datasets_for_html({"cities": frame})
        assert exc_info.value.__cause__ is not None

    def test_empty_geodataframe_escapes_script_terminator(self):
        frame = gpd.GeoDataFrame(
            {_INJECTED_SCRIPT: pd.Series(dtype=str)},
            geometry=gpd.GeoSeries([], crs=4326),
        )
        js, _ = _serialize_datasets_for_html({"cities": frame})
        assert "<" not in js
        data = _decode_json_after(js, "data: ")
        assert data["fields"][0]["name"] == _INJECTED_SCRIPT

    def test_pyarrow_script_terminator_is_escaped(self):
        pa = pytest.importorskip("pyarrow")
        payload = _INJECTED_SCRIPT
        table = pa.table({"value": [payload], "lat": [1.0], "lng": [2.0]})
        js, _ = _serialize_datasets_for_html({"cities": table})
        assert "<" not in js
        assert _exported_rows(js)[1][0] == payload

    def test_pyarrow_geoarrow_table_produces_processGeojson_call(self):
        pa = pytest.importorskip("pyarrow")
        ga = pytest.importorskip("geoarrow.pyarrow")
        table = pa.table({
            "id": pa.array([1], type=pa.int64()),
            "geometry": ga.as_geoarrow(["POINT (-122.4 37.8)"]),
        })
        js, _ = _serialize_datasets_for_html({"places": table})
        assert "processGeojson" in js
        assert "processCsvData" not in js
        geojson = _decode_json_after(js, "keplerGl.processGeojson(")
        coords = geojson["features"][0]["geometry"]["coordinates"]
        assert coords[0] == pytest.approx(-122.4)
        assert coords[1] == pytest.approx(37.8)
        assert geojson["features"][0]["properties"]["id"] == 1

    def test_pyarrow_wkb_metadata_produces_processGeojson_call(self):
        """Field metadata alone is GeoArrow, matching the widget serializer."""
        pa = pytest.importorskip("pyarrow")
        geometry = pa.field(
            "geometry",
            pa.binary(),
            metadata={b"ARROW:extension:name": b"geoarrow.wkb"},
        )
        table = pa.Table.from_arrays(
            [pa.array([Point(1, 2).wkb])],
            schema=pa.schema([geometry]),
        )
        js, _ = _serialize_datasets_for_html({"wkb": table})
        geojson = _decode_json_after(js, "keplerGl.processGeojson(")
        coords = geojson["features"][0]["geometry"]["coordinates"]
        assert coords[0] == pytest.approx(1)
        assert coords[1] == pytest.approx(2)

    def test_pyarrow_extra_geoarrow_column_is_kept_as_wkt(self):
        pa = pytest.importorskip("pyarrow")
        ga = pytest.importorskip("geoarrow.pyarrow")
        table = pa.table({
            "geometry": ga.as_geoarrow(["POINT (0 1)"]),
            "other": ga.as_geoarrow(["POINT (2 3)"]),
        })
        js, _ = _serialize_datasets_for_html({"places": table})
        geojson = _decode_json_after(js, "keplerGl.processGeojson(")
        feature = geojson["features"][0]
        assert feature["geometry"]["coordinates"] == pytest.approx([0, 1])
        assert feature["properties"]["other"].startswith("POINT")
        assert "2" in feature["properties"]["other"]
        assert "3" in feature["properties"]["other"]

    def test_pyarrow_conversion_error_names_the_dataset(self, monkeypatch):
        pa = pytest.importorskip("pyarrow")
        ga = pytest.importorskip("geoarrow.pyarrow")
        table = pa.table({"geometry": ga.as_geoarrow(["POINT (0 0)"])})

        def boom(_table):
            raise TypeError("unsupported geoarrow")

        monkeypatch.setattr(ga, "to_geopandas", boom)
        with pytest.raises(ValueError, match="'cities'") as exc_info:
            _serialize_datasets_for_html({"cities": table})
        assert exc_info.value.__cause__ is not None
        assert "unsupported geoarrow" in str(exc_info.value.__cause__)

    def test_geodataframe_with_datetime(self):
        """Datetime columns in GeoDataFrame should not break JS snippet generation."""
        gdf = gpd.GeoDataFrame(
            {
                "name": ["A"],
                "ts": pd.to_datetime(["2024-03-01"]),
            },
            geometry=[Point(-122.4, 37.8)],
            crs="EPSG:4326",
        )
        js, _ = _serialize_datasets_for_html({"events": gdf})
        assert "processGeojson" in js
        assert "2024" in js

    def test_script_terminator_is_escaped_in_snippet(self):
        """Dataset names and values stay inside JS strings."""
        payload = _INJECTED_SCRIPT + "\u2028\u2029"
        js, _ = _serialize_datasets_for_html({payload: pd.DataFrame({"value": [payload]})})
        assert "<" not in js
        assert "\u2028" not in js
        assert "\u2029" not in js
        assert _decode_json_after(js, "id: ") == payload
        assert _exported_rows(js)[1:] == [[payload]]

        feature = {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [0, 0]},
            "properties": {"name": payload},
        }
        js, _ = _serialize_datasets_for_html({"g": feature})
        assert "<" not in js
        assert _decode_json_after(js, "keplerGl.processGeojson(")["properties"]["name"] == payload


def _processed_html_datasets(js: str):
    """Run a dataset snippet with the binding's locked processors."""
    binding = Path(__file__).resolve().parents[1]
    processor_manifest = binding / "node_modules/@kepler.gl/processors/package.json"
    if not shutil.which("node") or not processor_manifest.is_file():
        pytest.skip("HTML processor tests require Node and the widget's npm dependencies")
    script = """
const keplerGl = require('./node_modules/@kepler.gl/processors');
const datasets = [];
eval(require('fs').readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(datasets.map(function(dataset) {
  return {
    fields: dataset.data.fields.map(function(field) { return [field.name, field.type]; }),
    rows: dataset.data.rows
  };
})));
"""
    result = subprocess.run(
        ["node", "-e", script],
        input=js,
        cwd=binding,
        capture_output=True,
        text=True,
    )
    if result.returncode:
        raise AssertionError(result.stderr)
    return json.loads(result.stdout)


class TestHtmlExportLeadingZeroText:
    """Digit strings that lose spelling under parseInt stay text."""

    def test_dataframe_codes_survive_locked_processor(self):
        df = pd.DataFrame({"code": ["001", "002", "012"]})
        js, _ = _serialize_datasets_for_html({"data": df})
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [["code", "string"]]
        assert processed["rows"] == [["001"], ["002"], ["012"]]

    def test_leading_zero_column_does_not_block_numeric_parsing(self):
        df = pd.DataFrame({
            "code": ["001", None, "+002", "-012", "00"],
            "count": ["10", "11", "12", "13", "14"],
            "lat": [37.5, 38.5, 39.5, 40.5, 41.5],
            "when": pd.to_datetime(["2024-01-15 10:30:00"] * 5),
        })
        js, _ = _serialize_datasets_for_html({"places": df})
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [
            ["code", "string"],
            ["count", "integer"],
            ["lat", "real"],
            ["when", "timestamp"],
        ]
        assert [row[0] for row in processed["rows"]] == ["001", None, "+002", "-012", "00"]
        assert [row[1] for row in processed["rows"]] == [10, 11, 12, 13, 14]
        assert processed["rows"][0][2] == 37.5
        assert processed["rows"][0][3] == "2024-01-15T10:30:00.000000"

    def test_later_leading_zero_keeps_the_whole_column_as_text(self):
        df = pd.DataFrame({"code": ["10", "001"]})
        js, _ = _serialize_datasets_for_html({"data": df})
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [["code", "string"]]
        assert processed["rows"] == [["10"], ["001"]]

    @pytest.mark.parametrize("big_endian", [False, True])
    def test_digit_only_wkb_keeps_geometry_but_padded_ids_stay_text(self, big_endian):
        origin = wkb.dumps(Point(0, 0), hex=True, big_endian=big_endian)
        # A truncated WKB header among labels can also be inferred as geometry.
        ids = ["0101000000", "London", "Rome", "Paris", "Berlin", "Oslo"]
        shapes = [origin, Point(1, 2).wkb_hex, None, None, None, None]
        js, _ = _serialize_datasets_for_html({"data": pd.DataFrame({"shape": shapes, "id": ids})})
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [["shape", "geojson"], ["id", "string"]]
        assert processed["rows"] == [list(row) for row in zip(shapes, ids)]

    def test_padded_id_after_wkb_inference_sample_keeps_column_text(self):
        origin = Point(0, 0).wkb_hex
        values = [origin] * 51 + [origin + "00"]
        js, _ = _serialize_datasets_for_html({"data": pd.DataFrame({"code": values})})
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [["code", "string"]]
        assert processed["rows"] == [[value] for value in values]

    def test_plain_digit_strings_still_use_processCsvData(self):
        df = pd.DataFrame({"n": ["10", "11"], "fraction": ["00.5", "01.5"]})
        js, _ = _serialize_datasets_for_html({"n": df})
        assert "keplerGl.processCsvData(JSON.parse(" in js
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [["n", "integer"], ["fraction", "real"]]
        assert processed["rows"] == [[10, 0.5], [11, 1.5]]

    def test_raw_csv_keeps_its_existing_numeric_inference(self):
        js, _ = _serialize_datasets_for_html({"data": "code\n001\n012"})
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [["code", "integer"]]
        assert processed["rows"] == [[1], [12]]

    def test_arrow_string_codes_survive_locked_processor(self):
        pa = pytest.importorskip("pyarrow")
        table = pa.table({"code": ["001", "012"], "count": [10, 11]})
        js, _ = _serialize_datasets_for_html({"data": table})
        processed, = _processed_html_datasets(js)
        assert processed["fields"] == [["code", "string"], ["count", "integer"]]
        assert processed["rows"] == [["001", 10], ["012", 11]]


class TestExportedGeometryColumns:
    """Only GeoJSON datasets need layer column remapping."""

    def test_identifies_geodataframe(self, sample_gdf):
        _, names = _serialize_datasets_for_html({"geo": sample_gdf})
        assert "geo" in names

    def test_identifies_geojson_dict(self):
        geojson = {"type": "FeatureCollection", "features": []}
        _, names = _serialize_datasets_for_html({"fc": geojson})
        assert "fc" in names

    def test_excludes_dataframe(self, sample_df):
        _, names = _serialize_datasets_for_html({"df": sample_df})
        assert "df" not in names

    def test_excludes_csv_string(self):
        _, names = _serialize_datasets_for_html({"csv": "a,b\n1,2"})
        assert "csv" not in names

    def test_mixed_datasets(self, sample_df, sample_gdf):
        _, names = _serialize_datasets_for_html({"tab": sample_df, "geo": sample_gdf})
        assert "geo" in names
        assert "tab" not in names

    def test_empty_dict(self):
        assert _serialize_datasets_for_html({}) == ("", {})


class TestFeaturePropertyNames:
    """Property columns that survive processGeojson, besides ``_geojson``."""

    def test_feature_collection_properties(self):
        geojson = {
            "type": "FeatureCollection",
            "features": [{
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [1, 2]},
                "properties": {"other": '{"type":"Point","coordinates":[5,6]}', "name": "a"},
            }],
        }
        assert _feature_property_names(geojson) == {"other", "name"}

    def test_excludes_reserved_geojson_property(self):
        geojson = {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [1, 2]},
            "properties": {"_geojson": "hidden", "other": "kept"},
        }
        assert _feature_property_names(geojson) == {"other"}

    def test_unlocated_feature_keeps_properties(self):
        geojson = {
            "type": "Feature",
            "geometry": None,
            "properties": {"other": "kept"},
        }
        assert _feature_property_names(geojson) == {"other"}

    def test_feature_without_geometry_key_is_not_a_row(self):
        geojson = {"type": "Feature", "properties": {"other": "dropped"}}
        assert _feature_property_names(geojson) == set()

    def test_bare_geometry_has_no_properties(self):
        assert _feature_property_names({"type": "Point", "coordinates": [1, 2]}) == set()

    def test_geodataframe_excludes_active_geometry_column(self):
        frame = gpd.GeoDataFrame(
            {"other": ['{"type":"Point","coordinates":[5,6]}']},
            geometry=[Point(1, 2)],
            crs="EPSG:4326",
        )
        frame = frame.rename_geometry("shape")
        _, columns = _serialize_datasets_for_html({"shapes": frame})
        assert columns == {"shapes": {"other"}}


class TestFixupGeojsonColumns:
    """Tests for _fixup_geojson_columns."""

    def _layer(self, data_id, geojson_col="geometry"):
        return {
            "id": "layer1",
            "config": {
                "dataId": data_id,
                "columns": {"geojson": geojson_col},
            },
        }

    def _config(self, layers):
        return {"config": {"visState": {"layers": layers}}}

    def test_patches_geometry_column(self):
        config = self._config([self._layer("geo")])
        result = _fixup_geojson_columns(config, {"geo": "geometry"})
        col = result["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        assert col == "_geojson"

    def test_skips_non_geojson_dataset(self, sample_df):
        config = self._config([self._layer("tabular")])
        result = _fixup_geojson_columns(config, {"geo": "geometry"})
        col = result["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        assert col == "geometry"

    def test_skips_already_correct_column(self):
        config = self._config([self._layer("geo", "_geojson")])
        result = _fixup_geojson_columns(config, {"geo": "geometry"})
        col = result["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        assert col == "_geojson"

    def test_returns_none_config_unchanged(self):
        assert _fixup_geojson_columns(None, {"geo": "geometry"}) is None

    def test_returns_empty_config_unchanged(self):
        result = _fixup_geojson_columns({}, {"geo": "geometry"})
        assert result == {}

    def test_returns_config_unchanged_for_empty_geojson_names(self):
        config = self._config([self._layer("geo")])
        result = _fixup_geojson_columns(config, {})
        col = result["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        assert col == "geometry"

    def test_does_not_mutate_original(self):
        config = self._config([self._layer("geo")])
        original_col = config["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        _fixup_geojson_columns(config, {"geo": "geometry"})
        assert config["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"] == original_col

    def test_multiple_layers(self):
        layers = [self._layer("geo"), self._layer("other", "geometry")]
        config = self._config(layers)
        result = _fixup_geojson_columns(config, {"geo": "geometry"})
        patched = result["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        skipped = result["config"]["visState"]["layers"][1]["config"]["columns"]["geojson"]
        assert patched == "_geojson"
        assert skipped == "geometry"

    def test_keeps_layer_bound_to_existing_property(self):
        config = self._config([self._layer("geo", "other")])
        result = _fixup_geojson_columns(config, {"geo": {"other"}})
        col = result["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        assert col == "other"

    def test_rewrites_only_the_missing_geometry_column(self):
        layers = [self._layer("geo", "geometry"), self._layer("geo", "other")]
        config = self._config(layers)
        result = _fixup_geojson_columns(config, {"geo": {"other", "name"}})
        columns = [
            layer["config"]["columns"]["geojson"]
            for layer in result["config"]["visState"]["layers"]
        ]
        assert columns == ["_geojson", "other"]

    def test_keeps_property_that_is_named_geometry(self):
        config = self._config([self._layer("geo", "geometry")])
        result = _fixup_geojson_columns(config, {"geo": {"geometry"}})
        col = result["config"]["visState"]["layers"][0]["config"]["columns"]["geojson"]
        assert col == "geometry"

    def test_preserved_property_does_not_mutate_original(self):
        layers = [self._layer("geo", "geometry"), self._layer("geo", "other")]
        config = self._config(layers)
        _fixup_geojson_columns(config, {"geo": {"other"}})
        columns = [
            layer["config"]["columns"]["geojson"]
            for layer in config["config"]["visState"]["layers"]
        ]
        assert columns == ["geometry", "other"]


class TestExportMapHtml:
    """Tests for the full export_map_html function."""

    def test_returns_valid_html(self, sample_df):
        html = export_map_html(data={"test": sample_df}, config={})
        assert html.startswith("<!DOCTYPE html>")
        assert "</html>" in html

    def test_contains_kepler_gl_cdn_script(self, sample_df):
        html = export_map_html(
            data={"test": sample_df},
            config={},
            kepler_gl_version="3.2.6",
        )
        assert "unpkg.com/kepler.gl@3.2.6/umd/keplergl.min.js" in html
        parser = _ScriptTextParser()
        parser.feed(html)
        assert {"rel": "stylesheet", "href": "https://unpkg.com/kepler.gl@3.2.6/umd/keplergl.min.css"} in parser.links

    def test_js_only_renderer_override_has_no_stylesheet_request(self, sample_df):
        page = export_map_html(data={"test": sample_df}, config={}, kepler_gl_version="3.3.0-alpha.37")
        parser = _ScriptTextParser()
        parser.feed(page)
        assert not any(link.get("href", "").endswith("/keplergl.min.css") for link in parser.links)

    def test_default_cdn_version(self, sample_df, widget_renderer_url):
        html = export_map_html(data={"test": sample_df}, config={})
        assert _decode_json_after(html, "\n      loadScript(") == widget_renderer_url
        assert widget_renderer_url.replace('.min.js', '.min.css') not in html

    def test_contains_react_redux_deps(self, sample_df):
        html = export_map_html(data={"test": sample_df}, config={})
        # React 19 dropped UMD builds; dependencies are now loaded via an ESM
        # import map (es-module-shims) rather than classic <script> UMD tags.
        assert "esm.sh/react@" in html
        assert "esm.sh/react-dom@" in html
        assert "esm.sh/redux@" in html
        assert "esm.sh/react-redux@" in html
        assert "esm.sh/styled-components@" in html
        assert "importmap-shim" in html
        assert "es-module-shims" in html

    def test_contains_dataset(self, sample_df):
        html = export_map_html(data={"my_data": sample_df}, config={})
        assert "my_data" in html
        assert _exported_rows(html)[0] == ["lat", "lng", "value"]

    def test_read_only_mode(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, read_only=True)
        assert "readOnly: true" in html

    def test_edit_mode(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, read_only=False)
        assert "readOnly: false" in html

    def test_center_map(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, center_map=True)
        assert "centerMap: true" in html

    def test_mapbox_token_embedded(self, sample_df):
        html = export_map_html(
            data={"d": sample_df},
            config={},
            mapbox_token="pk.test_token_123",
        )
        assert "pk.test_token_123" in html

    def test_config_embedded(self, sample_df):
        config = {"version": "v1", "config": {"mapState": {"zoom": 12}}}
        html = export_map_html(data={"d": sample_df}, config=config)
        assert '"zoom": 12' in html
        assert '"version": "v1"' in html

    def test_single_renamed_dataset_keeps_config_id(self, sample_df):
        """Issue 1731: exporting Construction as data1 dropped the filter and radius."""
        config = _construction_config()
        data = {"data1": sample_df}
        with pytest.warns(UserWarning, match="Construction"):
            page = export_map_html(data=data, config=config)
        assert list(data) == ["data1"]
        assert 'id: "Construction"' in page
        assert 'id: "data1"' not in page
        exported = _decode_json_after(page, "var config = ")
        vis_state = exported["config"]["visState"]
        layer = vis_state["layers"][0]["config"]
        assert layer["dataId"] == "Construction"
        assert layer["visConfig"]["radius"] == 3
        assert vis_state["filters"][0]["dataId"] == ["Construction"]
        assert "Construction" in vis_state["interactionConfig"]["tooltip"]["fieldsToShow"]

    def test_matching_dataset_id_is_unchanged(self, sample_df):
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", UserWarning)
            page = export_map_html(data={"Construction": sample_df}, config=_construction_config())
        assert _dataset_id_warnings(caught) == []
        assert 'id: "Construction"' in page

    def test_camera_config_does_not_rename_dataset(self, sample_df):
        config = {"version": "v1", "config": {"mapState": {"zoom": 12}}}
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", UserWarning)
            page = export_map_html(data={"data1": sample_df}, config=config)
        assert _dataset_id_warnings(caught) == []
        assert 'id: "data1"' in page

    @pytest.mark.parametrize("location", ["editor", "polygon_filter"])
    def test_geojson_properties_do_not_mask_the_saved_dataset(self, sample_df, location):
        config = _construction_config()
        vis_state = config["config"]["visState"]
        feature = {
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [0, 1], [0, 0]]]},
            "properties": {"dataId": "Roads", "fieldsToShow": {"Buildings": []}},
        }
        if location == "editor":
            vis_state["editor"] = {"features": [feature]}
        else:
            vis_state["filters"].append({
                "id": "area", "type": "polygon", "dataId": ["Construction"],
                "layerId": ["points"], "value": feature,
            })
        with pytest.warns(UserWarning, match="Construction"):
            page = export_map_html({"data1": sample_df}, config)
        assert _decode_json_after(page, "datasets.push({info: {id: ") == "Construction"
        assert _decode_json_after(page, "var config = ") == config

    @pytest.mark.parametrize("other_binding", [
        {"joins": [{"leftDataId": "Construction", "rightDataId": "Roads"}]},
        {"annotations": [{"geographicReadout": {"type": "count", "dataId": "Roads"}}]},
        {"charts": [{"dataId": "Roads"}]},
        {"interactionConfig": {"tooltip": {"fieldsToShow": {"Roads": []}}}},
    ])
    def test_second_dataset_binding_prevents_rename(self, sample_df, other_binding):
        config = _construction_config()
        config["config"]["visState"].update(other_binding)
        with pytest.warns(UserWarning, match="Roads"):
            page = export_map_html({"Roads": sample_df}, config)
        assert _decode_json_after(page, "datasets.push({info: {id: ") == "Roads"

    def test_extra_dataset_keeps_a_matching_config(self, sample_df):
        data = {"Construction": sample_df, "roads": sample_df}
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", UserWarning)
            page = export_map_html(data=data, config=_construction_config())
        assert _dataset_id_warnings(caught) == []
        assert 'id: "Construction"' in page
        assert 'id: "roads"' in page

    def test_partial_config_ids_are_not_reassigned(self, sample_df):
        config = _construction_config()
        config["config"]["visState"]["layers"].append({
            "type": "point",
            "config": {"dataId": "Roads", "visConfig": {"radius": 4}},
        })
        with pytest.warns(UserWarning, match="Roads"):
            page = export_map_html(data={"Construction": sample_df}, config=config)
        assert 'id: "Construction"' in page
        assert 'id: "Roads"' not in page

    def test_multiple_unmatched_ids_are_not_guessed(self, sample_df):
        config = _construction_config()
        config["config"]["visState"]["layers"].append({
            "type": "point",
            "config": {"dataId": "Roads", "visConfig": {"radius": 4}},
        })
        data = {"data1": sample_df, "data2": sample_df}
        with pytest.warns(UserWarning, match="not applied"):
            page = export_map_html(data=data, config=config)
        assert 'id: "data1"' in page
        assert 'id: "data2"' in page
        assert 'id: "Construction"' not in page
        assert 'id: "Roads"' not in page

    def test_empty_config(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert "var config = {};" in html

    def test_none_config(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config=None)
        assert "var config = {};" in html

    def test_addDataToMap_dispatch(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert "addDataToMap" in html
        assert "store.dispatch" in html

    def test_geojson_dataset(self):
        geojson = {
            "type": "FeatureCollection",
            "features": [{
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [-122.4, 37.8]},
                "properties": {"name": "SF"},
            }],
        }
        html = export_map_html(data={"geo": geojson}, config={})
        assert "processGeojson" in html
        assert "FeatureCollection" in html

    def test_geometry_only_geojson_string_dataset(self):
        """A geometry string uses processGeojson, matching the widget serializer."""
        value = r'{"type":"Point","coordinates":[1,2],"note":"1 \u003c 2"}'
        html = export_map_html({"point": value}, {})
        argument, _ = json.JSONDecoder().raw_decode(html.split("keplerGl.processGeojson(", 1)[1])
        assert "1 < 2" not in html
        assert argument == json.loads(value)
        assert "keplerGl.processCsvData(" not in html

    def test_light_theme(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, theme="light")
        assert '"light"' in html

    def test_dark_theme(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, theme="dark")
        assert '"dark"' in html

    def test_no_theme_omits_prop(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, theme="")
        assert "theme:" not in html or "undefined" in html

    def test_custom_app_name_in_title(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, app_name="My Dashboard")
        assert "<title>My Dashboard embedded map</title>" in html

    def test_custom_app_name_in_component(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, app_name="My Dashboard")
        assert '"My Dashboard"' in html

    def test_default_app_name(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert "<title>kepler.gl embedded map</title>" in html

    def test_esm_shims_version_in_html(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert ES_MODULE_SHIMS_VERSION in html
        assert f"es-module-shims@{ES_MODULE_SHIMS_VERSION}" in html

    def test_react_version_in_importmap(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert f"esm.sh/react@{REACT_VERSION}" in html

    def test_redux_version_in_importmap(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert f"esm.sh/redux@{REDUX_VERSION}" in html

    def test_module_shim_bootstrap_type(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert 'type="text/kepler-bootstrap"' in html
        assert 'type="module-shim"' in html

    def test_app_name_html_escaped_in_title(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, app_name="<My & Map>")
        assert "<title>&lt;My &amp; Map&gt; embedded map</title>" in html

    def test_no_datasets(self):
        html = export_map_html(data={}, config={})
        assert "<!DOCTYPE html>" in html
        assert "var datasets = [];" in html

    def test_pyarrow_export_keeps_each_layers_geometry(self):
        import pyarrow as pa
        import geoarrow.pyarrow as ga
        from pyproj import CRS
        from shapely import wkt

        indexed = pa.Table.from_pandas(pd.DataFrame({"id": [42]}).set_index("id"))
        table = indexed.append_column("main", ga.as_geoarrow(["POINT (0 1)"]))
        projected = ga.with_crs(ga.as_geoarrow(["POINT (111319.490793 0)"]), CRS(3857))
        table = table.append_column("other", projected)
        config = {"config": {"visState": {"layers": [
            {"config": {"dataId": "places", "columns": {"geojson": name}}}
            for name in ("main", "other")
        ]}}}

        page = export_map_html(data={"places": table}, config=config)
        layers = _decode_json_after(page, "var config = ")["config"]["visState"]["layers"]
        assert [layer["config"]["columns"]["geojson"] for layer in layers] == ["_geojson", "other"]
        feature = _decode_json_after(page, "keplerGl.processGeojson(")["features"][0]
        assert feature["geometry"]["coordinates"] == [0, 1]
        assert feature["properties"]["id"] == 42
        assert wkt.loads(feature["properties"]["other"]).coords[0] == pytest.approx((1, 0))

    def test_fixup_geojson_columns_applied_in_export(self):
        """GeoDataFrame export should patch geometry column ref to _geojson."""
        gdf = gpd.GeoDataFrame(
            {"name": ["SF"]},
            geometry=[Point(-122.4, 37.8)],
            crs="EPSG:4326",
        )
        config = {
            "config": {"visState": {"layers": [{
                "id": "l1",
                "config": {
                    "dataId": "places",
                    "columns": {"geojson": "geometry"},
                },
            }]}}
        }
        html = export_map_html(data={"places": gdf}, config=config)
        assert '"_geojson"' in html
        assert '"geometry"' not in html.split("var config =")[1]

    def test_empty_geodataframe_keeps_layer_geometry_column(self):
        """A saved layer still names the geometry column, which the schema retains."""
        gdf = gpd.GeoDataFrame(
            {"name": pd.Series(dtype=str)},
            geometry=gpd.GeoSeries([], crs=4326),
        )
        config = {
            "config": {"visState": {"layers": [{
                "id": "l1",
                "config": {
                    "dataId": "cities",
                    "columns": {"geojson": "geometry"},
                },
            }]}}
        }
        page = export_map_html(data={"cities": gdf}, config=config)
        assert "processGeojson" not in page
        data = _decode_json_after(page, "data: ")
        assert [field["name"] for field in data["fields"]] == ["name", "geometry"]
        layer = _decode_json_after(page, "var config = ")["config"]["visState"]["layers"][0]
        assert layer["config"]["columns"]["geojson"] == "geometry"

    @pytest.mark.parametrize(("features_type", "property_key", "field_name"), [
        (list, "other", "other"),
        (tuple, "other", "other"),
        (list, 7, "7"),
        (list, False, "false"),
    ])
    def test_secondary_geojson_property_stays_bound(self, features_type, property_key, field_name):
        """A layer bound to an existing property must not switch to the feature geometry."""
        secondary = json.dumps({"type": "Point", "coordinates": [5, 6]})
        data = {
            "type": "FeatureCollection",
            "features": features_type([{
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [1, 2]},
                "properties": {property_key: secondary},
            }]),
        }
        config = {"config": {"visState": {"layers": [
            {"type": "geojson", "config": {"dataId": "shapes", "columns": {"geojson": "geometry"}}},
            {"type": "geojson", "config": {"dataId": "shapes", "columns": {"geojson": field_name}}},
        ]}}}
        html = export_map_html(data={"shapes": data}, config=config)
        exported = _decode_json_after(html, "var config = ")
        columns = [
            layer["config"]["columns"]["geojson"]
            for layer in exported["config"]["visState"]["layers"]
        ]
        assert columns == ["_geojson", field_name]
        payload = _decode_json_after(html, "keplerGl.processGeojson(")
        assert payload["features"][0]["properties"][field_name] == secondary

    def test_center_map_false_by_default(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert "centerMap: false" in html

    def test_empty_mapbox_token(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, mapbox_token="")
        assert 'MAPBOX_TOKEN = ""' in html

    def test_dataset_value_cannot_terminate_script_element(self):
        """A cell containing a script end tag must not become its own element."""
        payload = _INJECTED_SCRIPT
        page = export_map_html({"data": pd.DataFrame({"value": [payload]})}, {})
        _assert_script_payload_contained(page, payload)
        assert _exported_rows(page)[1:] == [[payload]]

    def test_script_end_tag_match_is_case_insensitive(self):
        payload = "</ScRiPt><ScRiPt>globalThis.injected=1</ScRiPt>"
        page = export_map_html({"data": pd.DataFrame({"value": [payload]})}, {})
        _assert_script_payload_contained(page, payload)
        assert _exported_rows(page)[1:] == [[payload]]

    def test_javascript_line_separators_stay_inside_strings(self):
        payload = "line\u2028sep\u2029"
        page = export_map_html({"data": pd.DataFrame({"value": [payload]})}, {})
        _assert_script_payload_contained(page, payload)
        assert _exported_rows(page)[1:] == [[payload]]

    def test_angle_bracket_in_cell_round_trips(self):
        value = "5 < 10"
        page = export_map_html({"d": pd.DataFrame({"note": [value]})}, {})
        assert _exported_rows(page)[1:] == [[value]]
        assert "<" not in "".join(_script_texts(page))

    def test_every_script_interpolation_escapes_terminators(self):
        """Config, tokens, names, theme, and the bundle URL use the same escaping."""
        payload = _INJECTED_SCRIPT + "\u2028\u2029"
        version = '1"></script><script>globalThis.injected=1</script>'
        feature = {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [0, 0]},
            "properties": {"name": payload},
        }
        page = export_map_html(
            data={payload: feature, "sheet": "h,v\n1," + payload},
            config={"version": "v1", "config": {"note": payload}},
            mapbox_token=payload,
            app_name=payload,
            theme=payload,
            kepler_gl_version=version,
        )
        _assert_script_payload_contained(page, payload)
        assert _decode_json_after(page, "info: {id: ") == payload
        geojson = _decode_json_after(page, "keplerGl.processGeojson(")
        assert geojson["properties"]["name"] == payload
        assert payload in _decode_json_after(page, "keplerGl.processCsvData(")
        assert _decode_json_after(page, "var config = ")["config"]["note"] == payload
        assert _decode_json_after(page, "const MAPBOX_TOKEN = ") == payload
        assert _decode_json_after(page, "appName: ") == payload
        assert _decode_json_after(page, "theme: ") == payload
        script_url = f"https://unpkg.com/kepler.gl@{version}/umd/keplergl.min.js"
        style_url = f"https://unpkg.com/kepler.gl@{version}/umd/keplergl.min.css"
        assert _decode_json_after(page, "\n      loadScript(") == script_url
        assert f'data-kepler-stylesheet="{html.escape(style_url, quote=True)}"' in page
        assert f"<title>{html.escape(payload)} embedded map</title>" in page

    @pytest.mark.skipif(shutil.which("node") is None, reason="the exported script runs in JavaScript")
    @pytest.mark.parametrize("height", [None, 800])
    def test_map_fills_viewport_on_mount_and_resize(self, sample_df, height):
        html = export_map_html(data={"d": sample_df}, config={}, height=height)
        script = Path(__file__).with_name("check-export-viewport.cjs")
        args = ["node", script] if height is None else ["node", script, str(height)]
        subprocess.run(args, input=html, text=True, check=True)

    def test_default_height_fills_viewport(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={})
        assert "#app {position: relative; height: 100vh;}" in html
        assert "overflow-y: hidden" in html

    def test_explicit_height_is_fixed_pixels(self, sample_df):
        html = export_map_html(data={"d": sample_df}, config={}, height=800)
        assert "#app {position: relative; height: 800px;}" in html
        assert "window.innerHeight" not in html
        assert "100vh" not in html
        assert "overflow-y: auto" in html
        assert "width: '100%'" in html

    @pytest.mark.parametrize("height", [0, -1, True, False, 1.5, "800"])
    def test_rejects_invalid_height(self, sample_df, height):
        with pytest.raises(ValueError):
            export_map_html(data={"d": sample_df}, config={}, height=height)


class TestSaveToHtml:
    """Tests for the KeplerGl.save_to_html widget method."""

    def test_empty_geodataframe_with_non_arrow_attributes(self, tmp_path):
        frame = gpd.GeoDataFrame(
            {"score": pd.Series(dtype="Sparse[float64]"), "z": pd.Series(dtype="complex128")},
            geometry=gpd.GeoSeries([], crs=4326),
        )
        out = tmp_path / "empty.html"
        KeplerGl().save_to_html(file_name=out, data={"cities": frame})
        data = _decode_json_after(out.read_text(), "data: ")
        assert data["rows"] == []
        assert [(f["name"], f["type"]) for f in data["fields"]] == [
            ("score", "real"), ("z", "string"), ("geometry", "geojson"),
        ]

    def test_saves_file(self, sample_df, tmp_path, widget_renderer_url):
        widget = KeplerGl(data={"cities": sample_df})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        assert os.path.exists(out)
        with open(out) as f:
            content = f.read()
        assert "<!DOCTYPE html>" in content
        assert "cities" in content
        assert widget_renderer_url in content

    def test_point_and_donut_layers_round_trip(
        self, sample_df, tmp_path, widget_renderer_url, export_layers_bundle
    ):
        config = json.loads(subprocess.check_output(["node", export_layers_bundle, "save"]))
        nested = {"__proto__": {"category": "food"}, "rating": 5}
        df = sample_df.assign(lat=sample_df.lat.astype(str), lng=[-122.4194, "-118.2437"])
        df[123] = [nested, None]
        df["tags"] = [["late", "food"], None]
        df.columns = ["lat", "lng", "value", 123, "value"]
        df["bin"] = pd.Series([pd.Interval(0, 10, closed="both"), None], dtype=object)
        df["code"] = ["001", "010"]
        widget = KeplerGl(data={"cities": df}, config=config)
        out = tmp_path / "layers.html"
        widget.save_to_html(file_name=out)
        page = out.read_text()
        assert _decode_json_after(page, "\n      loadScript(") == widget_renderer_url

        restored = _load_exported_layers(page, export_layers_bundle)
        assert restored["viewport"] == config["config"]["mapState"]
        assert restored["layers"] == {"locations": "point", "totals": "donut"}
        assert restored["categories"] == ["value"]
        assert restored["fields"] == [
            ["lat", "real"], ["lng", "real"], ["value", "integer"],
            ["123", "object"], ["value-0", "array"], ["bin", "string"],
            ["code", "string"],
        ]
        assert restored["rows"] == [
            [37.7749, -122.4194, 100, nested, ["late", "food"], "[0, 10]", "001"],
            [34.0522, -118.2437, 200, None, None, None, "010"],
        ]

    @pytest.mark.parametrize("use_arrow_table", [False, True])
    def test_literal_text_survives_the_export_store(self, export_layers_bundle, use_arrow_table):
        import pyarrow as pa

        labels = ["null", "NULL", "", "Null", "NaN", "/N", None, "ok"]
        df = pd.DataFrame({"label": labels, "count": range(len(labels))})
        data = pa.Table.from_pandas(df) if use_arrow_table else df
        restored = _load_exported_layers(export_map_html({"places": data}, {}), export_layers_bundle)
        assert restored["fields"] == [["label", "string"], ["count", "integer"]]
        assert restored["rows"] == [[label, i] for i, label in enumerate(labels)]

    def test_empty_geodataframe_schema_survives_the_store(self, export_layers_bundle):
        """The bootstrap keeps an empty GeoDataFrame schema, so a geometry layer can use it."""
        gdf = gpd.GeoDataFrame(
            {"name": pd.Series(dtype=str)},
            geometry=gpd.GeoSeries([], crs=4326),
        )
        page = export_map_html({"cities": gdf}, config={}, center_map=False)
        restored = _load_exported_layers(page, export_layers_bundle)
        assert restored["fields"] == [["name", "string"], ["geometry", "geojson"]]
        assert restored["rows"] == []
        assert list(restored["layers"].values()) == ["geojson"]
        assert list(restored["geometryColumns"].values()) == ["geometry"]

    @pytest.mark.parametrize("labels", [[], [None, None], ["a", "8928308280fffff"]])
    def test_dataframe_float_coordinates_without_samples_survive_the_store(self, export_layers_bundle, labels):
        missing = [None] * len(labels)
        df = pd.DataFrame({
            "lat": pd.Series(missing, dtype="float64"), "lng": pd.Series(missing, dtype="Float32"),
            "label": pd.Series(labels, dtype=object),
        })
        restored = _load_exported_layers(export_map_html({"places": df}, {}), export_layers_bundle)
        assert restored["fields"] == [["lat", "real"], ["lng", "real"], ["label", "string"]]
        assert restored["rows"] == [[None, None, label] for label in labels]

    @pytest.mark.parametrize("radius", [[None, None], [10.0, None]])
    def test_reinferred_float_radius_reaches_default_point_layer(self, export_layers_bundle, radius):
        cell = "8928308280fffff"
        df = pd.DataFrame({
            "lat": [37.5, 37.6], "lng": [-122.5, -122.6],
            "radius": pd.Series(radius, dtype="float64"),
            "label": ["a", cell], "hex": [cell, cell],
        })
        restored = _load_exported_layers(export_map_html({"places": df}, {}), export_layers_bundle)
        assert restored["fields"] == [
            ["lat", "real"], ["lng", "real"], ["radius", "real"], ["label", "string"], ["hex", "h3"],
        ]
        assert restored["pointSizeFields"] == ["radius"]
        assert [row[2] for row in restored["rows"]] == radius

    def test_save_to_html_escapes_script_terminator(self, tmp_path):
        payload = _INJECTED_SCRIPT
        widget = KeplerGl(data={"data": pd.DataFrame({"value": [payload]})})
        out = tmp_path / "map.html"
        widget.save_to_html(file_name=str(out))
        page = out.read_text()
        _assert_script_payload_contained(page, payload)
        assert _exported_rows(page)[1:] == [[payload]]

    def test_saves_with_config(self, sample_df, tmp_path):
        config = {"version": "v1", "config": {"mapState": {"zoom": 5}}}
        widget = KeplerGl(data={"d": sample_df}, config=config)
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert '"zoom": 5' in content

    def test_save_to_html_reuses_widget_dataset_id(self, sample_df, tmp_path):
        config = _construction_config()
        widget = KeplerGl(data={"Construction": sample_df}, config=config)
        out = tmp_path / "map.html"
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", UserWarning)
            widget.save_to_html(file_name=str(out))
        assert _dataset_id_warnings(caught) == []
        page = out.read_text()
        assert 'id: "Construction"' in page
        assert '"radius": 3' in page

    def test_save_to_html_renames_single_override_to_config_id(self, sample_df, tmp_path):
        config = _construction_config()
        widget = KeplerGl(data={"Construction": sample_df}, config=config)
        out = tmp_path / "map.html"
        with pytest.warns(UserWarning, match="data1"):
            widget.save_to_html(file_name=out, data={"data1": sample_df}, config=config)
        page = out.read_text()
        assert _decode_json_after(page, "datasets.push({info: {id: ") == "Construction"
        assert _decode_json_after(page, "var config = ") == config
        assert widget.data.keys() == {"Construction"}

    @pytest.mark.parametrize("read_only", [False, True])
    def test_renamed_export_restores_radius_and_time_filter(self, sample_df, read_only, export_layers_bundle):
        frame = sample_df.assign(date=["2022-03-01T00:00:00Z", "2022-03-03T00:00:00Z"])
        with pytest.warns(UserWarning, match="data1"):
            page = export_map_html({"data1": frame}, _construction_config(), read_only=read_only)
        restored = _load_exported_layers(page, export_layers_bundle)
        assert restored["pointRadii"] == {"points": 3}
        assert restored["filters"] == [{
            "id": "time", "type": "timeRange", "dataId": ["Construction"], "name": ["date"],
            "value": [1646092800000, 1646179200000], "animationWindow": "incremental",
        }]

    def test_saves_with_override_data(self, sample_df, tmp_path):
        widget = KeplerGl(data={"original": sample_df})
        override = pd.DataFrame({"x": [1, 2], "y": [3, 4]})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, data={"override": override})
        with open(out) as f:
            content = f.read()
        assert "override" in content
        assert "original" not in content

    def test_saves_pyarrow_table(self, tmp_path):
        """The reported map omitted a PyArrow table and still reported success."""
        pa = pytest.importorskip("pyarrow")
        table = pa.table({"lat": [37.8], "lng": [-122.4]})
        widget = KeplerGl(data={"cities": table})
        assert widget.get_state()["data"]["cities"]["format"] == "arrow"
        out = tmp_path / "arrow-map.html"
        widget.save_to_html(file_name=str(out))
        content = out.read_text()
        assert "cities" in content
        assert "-122.4" in content
        assert _exported_rows(content) == [["lat", "lng"], ["37.8", "-122.4"]]

    def test_saves_with_geodataframe(self, sample_gdf, tmp_path):
        widget = KeplerGl(data={"geo": sample_gdf})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "processGeojson" in content

    def test_saves_read_only(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, read_only=True)
        with open(out) as f:
            content = f.read()
        assert "readOnly: true" in content

    def test_default_filename(self, sample_df, tmp_path):
        original_cwd = os.getcwd()
        try:
            os.chdir(tmp_path)
            widget = KeplerGl(data={"d": sample_df})
            widget.save_to_html()
            assert os.path.exists("keplergl_map.html")
        finally:
            os.chdir(original_cwd)

    def test_print_message(self, sample_df, tmp_path, capsys):
        widget = KeplerGl(data={"d": sample_df})
        out = str(tmp_path / "test.html")
        widget.save_to_html(file_name=out)
        captured = capsys.readouterr()
        assert "Map saved to" in captured.out
        assert out in captured.out

    def test_html_is_utf8(self, tmp_path):
        df = pd.DataFrame({"city": ["São Paulo", "Zürich"], "lat": [-23.5, 47.4], "lng": [-46.6, 8.5]})
        widget = KeplerGl(data={"intl": df})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out, encoding="utf-8") as f:
            content = f.read()
        assert "São Paulo" in content
        assert "Zürich" in content

    def test_saves_geodataframe_with_datetime(self, tmp_path):
        """Regression: GeoDataFrame with datetime column should export to HTML."""
        gdf = gpd.GeoDataFrame(
            {
                "name": ["SF"],
                "timestamp": pd.to_datetime(["2024-01-15 10:30:00"]),
            },
            geometry=[Point(-122.4, 37.8)],
            crs="EPSG:4326",
        )
        widget = KeplerGl(data={"events": gdf})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out, encoding="utf-8") as f:
            content = f.read()
        assert "processGeojson" in content
        assert "2024" in content

    def test_saves_with_custom_json_encoder(self, sample_gdf, tmp_path):
        """json_encoder parameter is forwarded through save_to_html."""
        widget = KeplerGl(data={"geo": sample_gdf})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, json_encoder=repr)
        assert os.path.exists(out)

    def test_saves_with_light_theme(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, theme="light")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert '"light"' in content

    def test_saves_with_theme_override(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, theme="dark")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, theme="light")
        with open(out) as f:
            content = f.read()
        assert '"light"' in content

    def test_saves_with_widget_mapbox_token(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, mapbox_token="pk.widget_token")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "pk.widget_token" in content

    def test_saves_with_mapbox_token_override(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, mapbox_token="pk.widget_token")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, mapbox_token="pk.export_token")
        with open(out) as f:
            content = f.read()
        assert "pk.export_token" in content
        assert "pk.widget_token" not in content

    def test_empty_mapbox_token_clears_widget_token(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, mapbox_token="pk.widget_token")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, mapbox_token="")
        with open(out) as f:
            content = f.read()
        assert "pk.widget_token" not in content
        assert 'MAPBOX_TOKEN = ""' in content

    def test_saves_with_custom_app_name(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, app_name="My Map")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "<title>My Map embedded map</title>" in content
        assert '"My Map"' in content

    def test_saves_with_app_name_override(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, app_name="Original")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, app_name="Override")
        with open(out) as f:
            content = f.read()
        assert "<title>Override embedded map</title>" in content
        assert '"Override"' in content

    def test_center_map_default_true_in_save_to_html(self, sample_df, tmp_path):
        """Without a saved viewport, save_to_html still fits the map to the data."""
        widget = KeplerGl(data={"d": sample_df})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "centerMap: true" in content

    def test_saved_map_state_is_kept(self, sample_df, tmp_path):
        """Latitude, longitude, and zoom from the widget must survive HTML export."""
        config = {
            "version": "v1",
            "config": {"mapState": {"latitude": 45.0, "longitude": 9.0, "zoom": 8}},
        }
        widget = KeplerGl(data={"d": sample_df}, config=config)
        out = tmp_path / "map.html"
        widget.save_to_html(file_name=str(out))
        content = out.read_text()
        assert '"latitude": 45.0' in content
        assert '"longitude": 9.0' in content
        assert '"zoom": 8' in content
        assert "centerMap: false" in content

    def test_export_config_viewport_is_kept(self, sample_df, tmp_path):
        """The config written into the file decides whether to fit the data."""
        widget = KeplerGl(data={"d": sample_df})
        out = tmp_path / "map.html"
        widget.save_to_html(
            file_name=str(out),
            config={"mapState": {"latitude": 10, "longitude": 20, "zoom": 4}},
        )
        content = out.read_text()
        assert '"zoom": 4' in content
        assert "centerMap: false" in content

    def test_layer_config_without_viewport_still_fits_data(self, sample_df, tmp_path):
        config = {"version": "v1", "config": {"visState": {"layers": []}}}
        widget = KeplerGl(data={"d": sample_df}, config=config)
        out = tmp_path / "map.html"
        widget.save_to_html(file_name=str(out))
        assert "centerMap: true" in out.read_text()

    @pytest.mark.parametrize("state", [
        {}, {"pitch": 45}, {"isSplit": True}, {"zoom": 8}, {"latitude": 12},
        {"longitude": 15}, {"latitude": None, "longitude": 15},
        {"latitude": False, "longitude": 15}, {"latitude": 12, "longitude": "15"},
        {"latitude": float("nan"), "longitude": 15},
        {"latitude": 12, "longitude": 15, "zoom": None},
    ])
    def test_state_without_usable_center_still_fits_data(self, state, sample_df, tmp_path):
        widget = KeplerGl(
            data={"d": sample_df},
            config={"version": "v1", "config": {"mapState": state}},
        )
        out = tmp_path / "map.html"
        widget.save_to_html(file_name=out)
        assert "centerMap: true" in out.read_text()

    @pytest.mark.parametrize("config", [
        {"config": {"mapState": {"latitude": 0, "longitude": 0}}},
        {"version": "unknown", "config": {"mapState": {"latitude": 0, "longitude": 0}}},
        {"version": "v1", "config": {}, "mapState": {"latitude": 0, "longitude": 0}},
    ])
    def test_viewport_ignored_by_renderer_still_fits_data(self, config, sample_df, tmp_path):
        out = tmp_path / "map.html"
        KeplerGl(data={"d": sample_df}, config=config).save_to_html(file_name=out)
        assert "centerMap: true" in out.read_text()

    def test_legacy_center_without_zoom_is_kept(self, sample_df, tmp_path):
        config = {"version": "v0", "config": {"mapState": {"latitude": 0, "longitude": 0}}}
        out = tmp_path / "map.html"
        KeplerGl(data={"d": sample_df}, config=config).save_to_html(file_name=out)
        assert "centerMap: false" in out.read_text()

    @pytest.mark.parametrize("synced", [True, False])
    def test_only_independent_split_views_supply_a_center(self, synced, sample_df, tmp_path):
        state = {
            "isSplit": True, "isViewportSynced": synced,
            "splitMapViewports": [{"latitude": 0, "longitude": 0}, {"latitude": 40, "longitude": 10}],
        }
        config = {"version": "v1", "config": {"mapState": state}}
        out = tmp_path / "map.html"
        KeplerGl(data={"d": sample_df}, config=config).save_to_html(file_name=out)
        assert ("centerMap: true" if synced else "centerMap: false") in out.read_text()

    def test_center_map_true_replaces_saved_viewport(self, sample_df, tmp_path):
        config = {"version": "v1", "config": {"mapState": {"latitude": 0, "longitude": 0, "zoom": 8}}}
        widget = KeplerGl(data={"d": sample_df}, config=config)
        out = tmp_path / "map.html"
        widget.save_to_html(file_name=str(out), center_map=True)
        assert "centerMap: true" in out.read_text()

    def test_center_map_false_without_saved_viewport(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df})
        out = tmp_path / "map.html"
        widget.save_to_html(file_name=str(out), center_map=False)
        assert "centerMap: false" in out.read_text()

    def test_mapbox_token_inherited_from_widget(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, mapbox_token="pk.widget_token")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "pk.widget_token" in content

    def test_mapbox_token_override_in_save(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, mapbox_token="pk.widget_token")
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, mapbox_token="pk.override_token")
        with open(out) as f:
            content = f.read()
        assert "pk.override_token" in content
        assert "pk.widget_token" not in content

    def test_default_widget_export_fills_viewport(self, sample_df, tmp_path):
        """The notebook default of 400px must not shrink a full-page export."""
        widget = KeplerGl(data={"d": sample_df})
        assert widget.height == 400
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "#app {position: relative; height: 100vh;}" in content
        assert "#app {position: relative; height: 400px;}" not in content

    def test_explicit_widget_height_is_exported(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, height=800)
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "#app {position: relative; height: 800px;}" in content
        assert "100vh" not in content

    def test_explicit_default_height_is_exported(self, sample_df, tmp_path):
        """KeplerGl(height=400) is a chosen height, unlike omitting it."""
        widget = KeplerGl(data={"d": sample_df}, height=400)
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "#app {position: relative; height: 400px;}" in content
        assert "100vh" not in content

    def test_save_to_html_height_argument(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df})
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, height=650)
        with open(out) as f:
            content = f.read()
        assert "#app {position: relative; height: 650px;}" in content
        assert "100vh" not in content

    def test_save_to_html_height_overrides_widget(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, height=800)
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out, height=500)
        with open(out) as f:
            content = f.read()
        assert "#app {position: relative; height: 500px;}" in content
        assert "#app {position: relative; height: 800px;}" not in content

    @pytest.mark.parametrize("height", [720, 400])
    def test_height_assigned_after_init_is_exported(self, sample_df, tmp_path, height):
        widget = KeplerGl(data={"d": sample_df})
        widget.height = height
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert f"#app {{position: relative; height: {height}px;}}" in content
        assert "100vh" not in content

    def test_resetting_explicit_height_to_default_stays_fixed(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, height=800)
        widget.height = 400
        out = str(tmp_path / "map.html")
        widget.save_to_html(file_name=out)
        with open(out) as f:
            content = f.read()
        assert "#app {position: relative; height: 400px;}" in content
        assert "100vh" not in content

    def test_save_to_html_rejects_invalid_height(self, sample_df, tmp_path):
        widget = KeplerGl(data={"d": sample_df}, height=800)
        out = tmp_path / "map.html"
        with pytest.raises(ValueError):
            widget.save_to_html(file_name=str(out), height=0)
        assert not out.exists()

