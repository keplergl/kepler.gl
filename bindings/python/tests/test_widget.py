# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Widget tests."""

import inspect
from unittest.mock import Mock

import pytest
from keplergl import KeplerGl


def test_widget_creation():
    widget = KeplerGl()
    assert widget.height == 400
    assert widget.data == {}
    assert widget.config == {}


def test_widget_with_height():
    widget = KeplerGl(height=600)
    assert widget.height == 600


def test_widget_height_parameter_default_is_400():
    default = inspect.signature(KeplerGl.__init__).parameters["height"].default
    assert default == 400


def test_widget_with_dataframe(sample_df):
    widget = KeplerGl(data={"cities": sample_df})
    assert "cities" in widget.data


def test_widget_with_geodataframe(sample_gdf):
    widget = KeplerGl(data={"points": sample_gdf})
    assert "points" in widget.data


def test_add_data(sample_df):
    widget = KeplerGl()
    widget.add_data(sample_df, name="test")
    assert "test" in widget.data


def test_widget_with_config():
    config = {"version": "v1", "config": {"mapState": {"zoom": 10}}}
    widget = KeplerGl(config=config)
    assert widget.config == config


def _map_config(zoom):
    return {"version": "v1", "config": {"mapState": {"zoom": zoom}}}


def _send_from_browser(widget, config, revision=0):
    """Deliver a config the way the notebook front end sends it."""
    content = {"type": "config", "id": "page-1", "config": config, "revision": revision}
    widget._handle_msg({"content": {"data": {"method": "custom", "content": content}}, "buffers": []})


@pytest.fixture
def sent(monkeypatch):
    """Create a widget and collect the messages it sends to the browser."""
    widget = KeplerGl()
    send = Mock()
    monkeypatch.setattr(widget.comm, "send", send)
    return widget, lambda: [call.kwargs["data"] for call in send.call_args_list]


CONFIRMATION = {"method": "custom", "content": {"type": "config_received", "id": "page-1"}}


def test_browser_config_is_stored_and_confirmed(sent):
    widget, messages = sent
    _send_from_browser(widget, _map_config(5))
    assert widget.config == _map_config(5)
    shared, confirmation = messages()
    # `config` itself is not sent: that could undo a newer change in the browser.
    assert shared["state"] == {
        "_browser_config": {"id": "page-1", "config": _map_config(5), "revision": 0}
    }
    assert confirmation == CONFIRMATION


def test_older_browser_config_does_not_replace_assigned_config(sent):
    widget, messages = sent
    widget.config = _map_config(10)
    # Sent before the browser received the assignment, so it names the previous revision.
    _send_from_browser(widget, _map_config(6), revision=0)
    assert widget.config == _map_config(10)
    assert messages()[1:] == [CONFIRMATION]


def test_browser_config_after_assigned_config_is_stored(sent):
    widget, messages = sent
    widget.config = _map_config(10)
    # One message, so the browser never knows a revision without its config.
    (assigned,) = messages()
    assert assigned["state"]["config"] == _map_config(10)

    revision = assigned["state"]["_config_revision"]
    for zoom in (11, 12):
        _send_from_browser(widget, _map_config(zoom), revision)
        assert widget.config == _map_config(zoom)
        # A page that knows only the messages from Python can tell that this config is newer.
        shared = messages()[-2]["state"]["_browser_config"]
        assert (shared["config"], shared["revision"]) == (_map_config(zoom), revision)


def test_config_assigned_while_storing_a_browser_config_is_kept(sent):
    widget, messages = sent

    def limit_zoom(change):
        if change["new"]["config"]["mapState"]["zoom"] > 8:
            widget.config = _map_config(8)

    widget.observe(limit_zoom, names="config")
    _send_from_browser(widget, _map_config(9))
    assert widget.config == _map_config(8)
    assert messages()[-1] == CONFIRMATION
    assert widget._browser_config == {}
    # The browser had not received the limited config when it sent this one.
    _send_from_browser(widget, _map_config(7))
    assert widget.config == _map_config(8)


def test_widget_use_arrow_default():
    widget = KeplerGl()
    assert widget._use_arrow is False


def test_widget_use_arrow_enabled():
    widget = KeplerGl(use_arrow=True)
    assert widget._use_arrow is True


def test_widget_use_arrow_with_dataframe(sample_df):
    widget = KeplerGl(data={"test": sample_df}, use_arrow=True)
    assert "test" in widget.data
    assert widget._use_arrow is True


def test_add_data_use_arrow(sample_df):
    widget = KeplerGl()
    assert widget._use_arrow is False
    widget.add_data(sample_df, name="test", use_arrow=True)
    assert "test" in widget.data
    assert widget._use_arrow is False
    assert widget.get_state()["data"]["test"]["format"] == "arrow"


def test_add_data_use_arrow_none_preserves_widget_setting(sample_df):
    widget = KeplerGl(use_arrow=True)
    widget.add_data(sample_df, name="test")
    assert widget._use_arrow is True
    assert widget.get_state()["data"]["test"]["format"] == "arrow"


def test_add_data_use_arrow_does_not_change_existing_datasets():
    """An override for a new dataset must not reserialize datasets already on the map."""
    import pandas as pd

    widget = KeplerGl(data={"first": pd.DataFrame({"v": [1, "two"]})})
    assert widget.get_state()["data"]["first"]["format"] == "df"

    widget.add_data(pd.DataFrame({"v": [3]}), name="second", use_arrow=True)

    state = widget.get_state()["data"]
    assert state["first"]["format"] == "df"
    assert state["second"]["format"] == "arrow"
    assert widget._use_arrow is False


def test_add_data_use_arrow_false_keeps_existing_arrow_datasets(sample_df):
    import pandas as pd

    widget = KeplerGl(data={"first": sample_df}, use_arrow=True)
    widget.add_data(pd.DataFrame({"v": [1, "two"]}), name="second", use_arrow=False)

    state = widget.get_state()["data"]
    assert state["first"]["format"] == "arrow"
    assert state["second"]["format"] == "df"
    assert widget._use_arrow is True


def test_add_data_without_use_arrow_clears_previous_override(sample_df):
    import pandas as pd

    widget = KeplerGl()
    widget.add_data(sample_df, name="cities", use_arrow=True)
    widget.add_data(pd.DataFrame({"x": [1]}), name="cities")

    assert widget.get_state()["data"]["cities"]["format"] == "df"


@pytest.mark.parametrize("default, formats", [(False, ["arrow", "df"]), (True, ["df", "arrow"])])
def test_same_dataframe_sends_format_changes(sample_df, monkeypatch, default, formats):
    widget = KeplerGl(data={"cities": sample_df}, use_arrow=default)
    send = Mock()
    monkeypatch.setattr(widget.comm, "send", send)

    widget.add_data(sample_df, name="cities", use_arrow=not default)
    with widget.hold_sync():
        widget.add_data(sample_df, name="cities")
        assert send.call_count == 1

    assert [
        call.kwargs["data"]["state"]["data"]["cities"]["format"]
        for call in send.call_args_list
    ] == formats


def test_add_data_notifies_after_inplace_dataframe_edit(monkeypatch):
    """Re-adding a mutated DataFrame must sync the edited values."""
    import pandas as pd

    df = pd.DataFrame({"lat": [37.8], "lng": [-122.4]})
    widget = KeplerGl(data={"data": df})
    events = []
    widget.observe(lambda change: events.append(change["name"]), names="data")
    send = Mock()
    monkeypatch.setattr(widget.comm, "send", send)

    df.loc[0, "lat"] = 40.0
    widget.add_data(df, name="data")

    assert widget.data["data"]["lat"].tolist() == [40.0]
    assert events == ["data"]
    sent = send.call_args.kwargs["data"]["state"]["data"]["data"]
    assert sent["data"]["data"] == [[40.0, -122.4]]


def test_add_data_notifies_after_inplace_geojson_edit(monkeypatch):
    """A GeoJSON dict is stored by identity, so an in-place edit must notify."""
    geo = {
        "type": "FeatureCollection",
        "features": [{
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [1, 2]},
            "properties": {"name": "old"},
        }],
    }
    widget = KeplerGl(data={"places": geo})
    events = []
    widget.observe(lambda change: events.append(change["name"]), names="data")
    send = Mock()
    monkeypatch.setattr(widget.comm, "send", send)

    geo["features"][0]["properties"]["name"] = "new"
    widget.add_data(geo, name="places")

    assert widget.data["places"]["features"][0]["properties"]["name"] == "new"
    assert events == ["data"]
    send.assert_called_once()
    sent = send.call_args.kwargs["data"]["state"]["data"]["places"]
    assert sent["format"] == "geojson"
    assert sent["data"]["features"][0]["properties"]["name"] == "new"


def test_add_data_notifies_after_inplace_geodataframe_edit(sample_gdf, monkeypatch):
    """A GeoDataFrame is stored by identity too, so an in-place edit must notify."""
    import base64
    import pyarrow as pa

    widget = KeplerGl(data={"places": sample_gdf})
    events = []
    widget.observe(lambda change: events.append(change["name"]), names="data")
    send = Mock()
    monkeypatch.setattr(widget.comm, "send", send)

    sample_gdf.loc[0, "name"] = "Oakland"
    widget.add_data(sample_gdf, name="places")

    assert events == ["data"]
    send.assert_called_once()
    sent = send.call_args.kwargs["data"]["state"]["data"]["places"]
    assert sent["format"] == "geoarrow"
    table = pa.ipc.open_stream(base64.b64decode(sent["data"])).read_all()
    assert table["name"].to_pylist() == ["Oakland", "LA"]


def test_same_arrow_table_keeps_its_encoding_without_another_update(monkeypatch):
    import pyarrow as pa

    table = pa.table({"v": [3]})
    widget = KeplerGl(data={"cities": table})
    send = Mock()
    monkeypatch.setattr(widget.comm, "send", send)

    widget.add_data(table, name="cities", use_arrow=True)
    send.assert_not_called()


def test_removed_dataset_name_uses_widget_default_when_reused(sample_df):
    import pandas as pd

    widget = KeplerGl()
    widget.add_data(sample_df, name="keep", use_arrow=True)
    widget.add_data(sample_df, name="reuse", use_arrow=True)
    with widget.hold_trait_notifications():
        widget.data = {"keep": widget.data["keep"]}
        widget.data = {**widget.data, "reuse": pd.DataFrame({"v": [1, "two"]})}

    state = widget.get_state("data")["data"]
    assert state["keep"]["format"] == "arrow"
    assert state["reuse"]["format"] == "df"


def test_add_data_pyarrow_table():
    """add_data accepts a PyArrow table and the widget syncs it as Arrow IPC."""
    import base64
    import pyarrow as pa
    import geoarrow.pyarrow as ga
    from keplergl.serializers import data_to_json

    points = pa.Table.from_arrays(
        [pa.array([1], type=pa.int64()), ga.as_geoarrow(["POINT (-83.026753 42.513481)"])],
        ["id", "geometry"],
    )
    widget = KeplerGl()
    widget.add_data(data=points, name="test", use_arrow=True)
    widget.add_data(pa.table({"id": [2]}), name="other")
    assert widget.data["test"].num_rows == 1
    assert widget.data["other"].num_rows == 1

    payload = data_to_json(widget.data, widget)
    assert payload["test"]["format"] == "geoarrow"
    assert b"geoarrow.point" in base64.b64decode(payload["test"]["data"])
    assert payload["other"]["format"] == "arrow"


@pytest.fixture(scope="module")
def load_widget_datasets(tmp_path_factory):
    """Decode Python widget payloads and load them through the bundled map table loader."""
    import json
    import shutil
    import subprocess
    from pathlib import Path

    binding = Path(__file__).resolve().parents[1]
    if not (binding / "node_modules/esbuild/package.json").is_file() or not shutil.which("node"):
        pytest.skip("Widget integration test requires Node and the binding's npm dependencies")

    bundle = tmp_path_factory.mktemp("widget") / "load-datasets.cjs"
    subprocess.run(
        ["node", "-e", """
            require('esbuild').buildSync({
                entryPoints: ['tests/load-widget-datasets.js'],
                bundle: true, platform: 'node', outfile: process.argv[1]
            });
        """, str(bundle)],
        cwd=binding, check=True,
    )

    def load(*payloads):
        result = subprocess.run(
            ["node", str(bundle)], input=json.dumps(payloads), capture_output=True, text=True,
        )
        if result.returncode:
            raise RuntimeError(result.stderr)
        return json.loads(result.stdout)

    return load


def test_all_missing_float64_column_stays_real(load_widget_datasets):
    """A float64 column with no finite values stays real on the default widget path.

    The JSON loader samples values and has nothing to sample, so it reports a
    string. ``use_arrow=True`` already keeps the pandas dtype. A column that
    contains a fraction and missing entries is real on both paths.
    """
    import numpy as np
    import pandas as pd

    rows = pd.DataFrame({
        "focal_depth": pd.Series([np.nan, np.nan], dtype="float64"),
        "magnitude": [4.5, np.nan],
        "place": ["a", None],
    })
    empty = pd.DataFrame({
        "focal_depth": pd.Series(dtype="float64"),
        "place": pd.Series(dtype=object),
    })
    default = KeplerGl(data={"quakes": rows, "empty": empty})
    arrow = KeplerGl(data={"quakes": rows}, use_arrow=True)
    state = default.get_state("data")["data"]
    decoded, empty_decoded, arrow_decoded = load_widget_datasets(
        state["quakes"],
        state["empty"],
        arrow.get_state("data")["data"]["quakes"],
    )

    def kinds(table):
        return [(field["name"], field["type"], field["analyzerType"]) for field in table["fields"]]

    expected = [
        ("focal_depth", "real", "FLOAT"),
        ("magnitude", "real", "FLOAT"),
        ("place", "string", "STRING"),
    ]
    assert kinds(decoded) == expected
    assert decoded["rows"] == [[None, 4.5, "a"], [None, None, None]]
    assert kinds(arrow_decoded) == expected
    assert arrow_decoded["rows"] == decoded["rows"]
    assert kinds(empty_decoded) == [
        ("focal_depth", "real", "FLOAT"),
        ("place", "string", "STRING"),
    ]
    assert empty_decoded["rows"] == []


def test_whole_number_float64_column_stays_real(load_widget_datasets):
    """A nullable float64 column of whole numbers stays real on the default path.

    JSON numbers have no dtype, so sampling ``10.0`` reports an integer. Every
    populated ``FOCAL_DEPTH`` in the earthquake file is a whole number.
    ``use_arrow=True`` already keeps that column real. An integer column beside
    it stays an integer.
    """
    import numpy as np
    import pandas as pd

    rows = pd.DataFrame({
        "focal_depth": pd.Series([10.0, np.nan, 0.0], dtype="float64"),
        "year": [2150, 1906, 2024],
        "place": ["a", None, "b"],
    })
    default = KeplerGl(data={"quakes": rows})
    # Arrow Int64 cells are BigInts. Compare the float column without that field.
    arrow = KeplerGl(data={"quakes": rows.drop(columns="year")}, use_arrow=True)
    decoded, arrow_decoded = load_widget_datasets(
        default.get_state("data")["data"]["quakes"],
        arrow.get_state("data")["data"]["quakes"],
    )

    def kinds(table):
        return [(field["name"], field["type"], field["analyzerType"]) for field in table["fields"]]

    assert kinds(decoded) == [
        ("focal_depth", "real", "FLOAT"),
        ("year", "integer", "INT"),
        ("place", "string", "STRING"),
    ]
    assert decoded["rows"] == [[10.0, 2150, "a"], [None, 1906, None], [0.0, 2024, "b"]]
    assert kinds(arrow_decoded) == [
        ("focal_depth", "real", "FLOAT"),
        ("place", "string", "STRING"),
    ]
    assert arrow_decoded["rows"] == [[10.0, "a"], [None, None], [0.0, "b"]]


def test_missing_float_survives_h3_validation(load_widget_datasets):
    import pandas as pd

    cell = "8928308280fffff"
    df = pd.DataFrame({
        "depth": [float("inf"), float("-inf")],
        "mixed": ["a", cell],
        "hex": [cell, cell],
    })
    payload = KeplerGl(data={"data": df}).get_state("data")["data"]["data"]
    table, = load_widget_datasets(payload)
    assert [(f["type"], f["analyzerType"]) for f in table["fields"]] == [
        ("real", "FLOAT"), ("string", "STRING"), ("h3", "H3"),
    ]
    assert table["rows"] == [[None, "a", cell], [None, cell, cell]]


def test_padded_identifiers_reach_widget_as_text(load_widget_datasets):
    import pandas as pd
    from shapely.geometry import Point

    codes = ["001", "002", "012"]
    shapes = [Point(0, 0).wkb_hex, Point(1, 2).wkb_hex, None]
    frame = pd.DataFrame({"code": codes, "count": ["10", "11", "12"], "shape": shapes})
    payload = KeplerGl(data={"places": frame}).get_state("data")["data"]["places"]
    table, = load_widget_datasets(payload)
    assert [(f["name"], f["type"]) for f in table["fields"]] == [
        ("code", "string"), ("count", "integer"), ("shape", "geojson"),
    ]
    assert [row[0] for row in table["rows"]] == codes


def test_default_integer_columns_reach_widget_table(load_widget_datasets):
    import pandas as pd

    widget = KeplerGl(data={"points": pd.DataFrame([[-122.4, 37.8]])})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["points"])
    assert [field["name"] for field in decoded["fields"]] == ["0", "1"]
    assert decoded["rows"] == [[-122.4, 37.8]]


@pytest.mark.filterwarnings("error:Message serialization failed")
def test_infinite_floats_reach_widget_table_as_null(load_widget_datasets):
    import json

    import pandas as pd
    from jupyter_client.session import json_packer

    df = pd.DataFrame({"value": [1.2, float("inf"), float("-inf"), 3.4]})
    state = KeplerGl(data={"points": df}).get_state("data")["data"]
    payload = json.loads(json_packer(state))["points"]
    expected = [[1.2], [None], [None], [3.4]]
    assert payload["data"]["data"] == expected
    decoded, = load_widget_datasets(payload)
    assert decoded["fields"][0]["type"] == "real"
    assert decoded["rows"] == expected


def test_geoarrow_geometry_reaches_widget_decoder(load_widget_datasets):
    """Decode the widget's actual IPC payload, including nulls and per-field encodings."""
    import json

    import geoarrow.pyarrow as ga
    import pyarrow as pa

    point = ["POINT (1 2)", None]
    table = pa.table({
        "label": ["sample", "missing"],
        "wkb": ga.as_wkb(point),
        "wkt": ga.as_wkt(point),
        "closed_line": ga.as_geoarrow(["LINESTRING (0 0, 1 0, 1 1, 0 0)", None]),
        "multi": ga.as_geoarrow(["MULTIPOINT ((1 2), (3 4))", None]),
        "interleaved": ga.with_coord_type(ga.as_geoarrow(point), ga.CoordType.INTERLEAVED),
        "singleton_wkb": ga.as_wkb(["MULTIPOINT ((1 2))", None]),
    })
    widget = KeplerGl(data={"shapes": table})
    payload = widget.get_state("data")["data"]["shapes"]
    decoded, = load_widget_datasets(payload)
    assert [field["type"] for field in decoded["fields"]] == ["string"] + ["geojson"] * 6
    row, missing = decoded["rows"]
    assert missing == ["missing"] + [None] * 6
    assert row[0] == "sample"
    expected_point = {"type": "Point", "coordinates": [1, 2]}
    assert [json.loads(value) for value in row[1:]] == [
        expected_point,
        expected_point,
        {"type": "LineString", "coordinates": [[0, 0], [1, 0], [1, 1], [0, 0]]},
        {"type": "MultiPoint", "coordinates": [[1, 2], [3, 4]]},
        expected_point,
        {"type": "MultiPoint", "coordinates": [[1, 2]]},
    ]


@pytest.mark.parametrize(("crs", "x"), [(4326, 1), (3857, 111319.49079327357)])
def test_geometry_collections_reach_widget_decoder(load_widget_datasets, crs, x):
    import json
    import geopandas as gpd
    from shapely.geometry import GeometryCollection, LineString, Point

    # Both inputs describe one degree of longitude at the equator.
    simple = GeometryCollection([Point(x, 0), LineString([(0, 0), (x, 0)])])
    mixed = GeometryCollection([simple, Point(x, 0, 42)])
    frame = gpd.GeoDataFrame(geometry=[simple, mixed, GeometryCollection(), None], crs=crs)
    widget = KeplerGl(data={"shapes": frame})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["shapes"])

    assert decoded["fields"][0]["type"] == "geojson"
    simple_row, mixed_row, empty_row, missing_row = decoded["rows"]
    collection = json.loads(simple_row[0])
    assert collection["type"] == "GeometryCollection"
    point, line = collection["geometries"]
    assert point == {"type": "Point", "coordinates": pytest.approx([1, 0])}
    assert line["type"] == "LineString"
    assert line["coordinates"][0] == [0, 0]
    assert line["coordinates"][1] == pytest.approx([1, 0])
    assert json.loads(mixed_row[0]) == {
        "type": "GeometryCollection",
        "geometries": [collection, {"type": "Point", "coordinates": pytest.approx([1, 0, 42])}],
    }
    assert json.loads(empty_row[0]) == {"type": "GeometryCollection", "geometries": []}
    assert missing_row == [None]
    assert frame.geometry.iloc[1] == mixed


def test_projected_geoarrow_table_reaches_widget_in_lonlat(load_widget_datasets):
    """A projected GeoArrow table is loaded as longitude and latitude.

    Regression for https://github.com/keplergl/kepler.gl/issues/4592.
    """
    import json

    import geoarrow.pyarrow as ga
    import geopandas as gpd
    import pyarrow as pa
    from shapely.geometry import Point

    series = gpd.GeoSeries([Point(-122.4, 37.8), None], crs=4326).to_crs(3857)
    table = pa.table({"geometry": ga.as_geoarrow(series)})
    projected = table.column("geometry").to_pylist()
    widget = KeplerGl(data={"projected": table})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["projected"])

    assert decoded["fields"][0]["type"] == "geojson"
    point = json.loads(decoded["rows"][0][0])
    assert point["type"] == "Point"
    assert point["coordinates"] == pytest.approx([-122.4, 37.8])
    assert decoded["rows"][1] == [None]
    assert table.column("geometry").to_pylist() == projected


def test_empty_arrow_dataframe_keeps_schema(load_widget_datasets):
    """An empty Arrow DataFrame is added with its columns instead of being skipped."""
    import pandas as pd

    df = pd.DataFrame({
        "lat": pd.Series(dtype=float),
        "lng": pd.Series(dtype=float),
        "at": pd.Series(dtype="datetime64[ns]"),
    })
    widget = KeplerGl(data={"empty": df}, use_arrow=True)
    initial = widget.get_state("data")["data"]["empty"]
    widget.add_data(
        pd.DataFrame({"lat": [37.5], "lng": [-122.5], "at": [pd.Timestamp("2025-01-01")]}),
        name="empty",
    )
    decoded, populated = load_widget_datasets(initial, widget.get_state("data")["data"]["empty"])

    assert decoded["rows"] == []
    assert [(field["name"], field["type"], field["analyzerType"]) for field in decoded["fields"]] == [
        ("lat", "real", "FLOAT"),
        ("lng", "real", "FLOAT"),
        ("at", "timestamp", "DATETIME"),
    ]
    assert populated["rows"] == [[37.5, -122.5, 1735689600000]]
    assert [field["type"] for field in populated["fields"]] == ["real", "real", "timestamp"]


def test_arrow_decimal_keeps_scale_and_numeric_type(load_widget_datasets):
    """Arrow decimals keep their scale and load as numbers, not quoted unscaled text."""
    from decimal import Decimal

    import pandas as pd
    import pyarrow as pa

    frame = pd.DataFrame({"lat": [37.8], "price": [Decimal("12.34")]})
    table = pa.table({
        "price": pa.array(
            [Decimal("-0.50"), None, Decimal("0.04"), Decimal("-0.04"), Decimal("7.00")],
            type=pa.decimal128(10, 2),
        ),
        "hundreds": pa.array(
            [Decimal("120"), None, Decimal("-30"), Decimal("0"), Decimal("1200")],
            type=pa.decimal128(6, -1),
        ),
        "coded": pa.array(
            [Decimal("1.50"), Decimal("1.50"), None, Decimal("-2.50"), Decimal("1.50")],
            type=pa.decimal128(4, 2),
        ).dictionary_encode(),
    })
    widget = KeplerGl(data={"frame": frame}, use_arrow=True)
    widget.add_data(table, name="table")
    frame_decoded, table_decoded = load_widget_datasets(
        widget.get_state("data")["data"]["frame"],
        widget.get_state("data")["data"]["table"],
    )

    assert [(field["name"], field["type"], field["analyzerType"]) for field in frame_decoded["fields"]] == [
        ("lat", "real", "FLOAT"),
        ("price", "real", "FLOAT"),
    ]
    assert frame_decoded["rows"] == [[37.8, 12.34]]
    assert [(field["name"], field["type"], field["analyzerType"]) for field in table_decoded["fields"]] == [
        ("price", "real", "FLOAT"),
        ("hundreds", "real", "FLOAT"),
        ("coded", "real", "FLOAT"),
    ]
    assert table_decoded["rows"] == [
        [-0.5, 120, 1.5],
        [None, None, 1.5],
        [0.04, -30, None],
        [-0.04, 0, -2.5],
        [7, 1200, 1.5],
    ]


def test_dictionary_encoded_values_keep_their_field_types(load_widget_datasets):
    """Dictionary columns are classified from their values, not stored as text.

    The column stores indices. Integer, float, boolean, date, and timestamp
    values keep the same field type as an unencoded column, including repeated
    indices and nulls. Whole-number floats and all-null columns keep the Arrow
    type when H3 detection re-samples the table. An empty dictionary
    table keeps its schema. Dictionary text stays text.
    """
    import datetime

    import pyarrow as pa

    def coded(values, value_type):
        indices = pa.array([0, 1, 0, None], type=pa.int8())
        return pa.DictionaryArray.from_arrays(indices, pa.array(values, type=value_type))

    def empty(value_type):
        return pa.DictionaryArray.from_arrays(
            pa.array([], type=pa.int8()), pa.array([], type=value_type)
        )

    stamp = datetime.datetime(2024, 1, 2, 3, 4, 5)
    later = datetime.datetime(2024, 6, 7, 8, 9, 10)
    first_day = datetime.date(2024, 2, 1)
    next_day = datetime.date(2024, 3, 4)
    table = pa.table({
        "count": pa.array([10, 20, 10, None], type=pa.int32()),
        "count_coded": coded([10, 20], pa.int32()),
        "score": pa.array([1.5, 2.5, 1.5, None], type=pa.float64()),
        "score_coded": coded([1.5, 2.5], pa.float64()),
        "flag": pa.array([True, False, True, None], type=pa.bool_()),
        "flag_coded": coded([True, False], pa.bool_()),
        "when": pa.array([stamp, later, stamp, None], type=pa.timestamp("ms")),
        "when_coded": coded([stamp, later], pa.timestamp("ms")),
        "day": pa.array([first_day, next_day, first_day, None], type=pa.date32()),
        "day_coded": coded([first_day, next_day], pa.date32()),
        "label_coded": coded(["a", "b"], pa.string()),
        "identifier_coded": coded([1, 2**53 - 1], pa.int64()),
    })
    typed = pa.table({
        "hex": ["8928308280fffff"] * 4,
        "epoch": coded([0, 1000], pa.timestamp("ms")),
        "missing_when": pa.array([None] * 4, type=pa.timestamp("ms")).dictionary_encode(),
        "unsigned": coded([0, 2**53 - 1], pa.uint64()),
        "whole": coded([10.0, 0.0], pa.float64()),
        "missing_count": pa.array([None, None, None, None], type=pa.int32()).dictionary_encode(),
        "missing_score": pa.array([None, None, None, None], type=pa.float64()).dictionary_encode(),
        "missing_flag": pa.array([None, None, None, None], type=pa.bool_()).dictionary_encode(),
    })
    empty_table = pa.table({
        "count": empty(pa.int32()),
        "score": empty(pa.float64()),
        "flag": empty(pa.bool_()),
        "when": empty(pa.timestamp("ms")),
        "label": empty(pa.string()),
    })
    widget = KeplerGl(data={"sample": table, "typed": typed, "empty": empty_table})
    decoded, typed_decoded, empty_decoded = load_widget_datasets(
        widget.get_state("data")["data"]["sample"],
        widget.get_state("data")["data"]["typed"],
        widget.get_state("data")["data"]["empty"],
    )

    def kinds(fields):
        return [(field["name"], field["type"], field["analyzerType"]) for field in fields]

    assert kinds(decoded["fields"]) == [
        ("count", "integer", "INT"),
        ("count_coded", "integer", "INT"),
        ("score", "real", "FLOAT"),
        ("score_coded", "real", "FLOAT"),
        ("flag", "boolean", "BOOLEAN"),
        ("flag_coded", "boolean", "BOOLEAN"),
        ("when", "timestamp", "DATETIME"),
        ("when_coded", "timestamp", "DATETIME"),
        ("day", "timestamp", "DATETIME"),
        ("day_coded", "timestamp", "DATETIME"),
        ("label_coded", "string", "STRING"),
        ("identifier_coded", "integer", "INT"),
    ]
    assert decoded["rows"] == [
        [10, 10, 1.5, 1.5, True, True, 1704164645000, 1704164645000, 1706745600000, 1706745600000, "a", 1],
        [20, 20, 2.5, 2.5, False, False, 1717747750000, 1717747750000, 1709510400000, 1709510400000, "b", 9007199254740991],
        [10, 10, 1.5, 1.5, True, True, 1704164645000, 1704164645000, 1706745600000, 1706745600000, "a", 1],
        [None, None, None, None, None, None, None, None, None, None, None, None],
    ]
    for name in ("when", "day"):
        assert decoded["timestamps"][name] == decoded["timestamps"][f"{name}_coded"]
    assert decoded["timestamps"]["day"] == [1706745600000, 1709510400000, 1706745600000, None]
    assert kinds(typed_decoded["fields"]) == [
        ("hex", "h3", "H3"),
        ("epoch", "timestamp", "DATETIME"),
        ("missing_when", "timestamp", "DATETIME"),
        ("unsigned", "integer", "INT"),
        ("whole", "real", "FLOAT"),
        ("missing_count", "integer", "INT"),
        ("missing_score", "real", "FLOAT"),
        ("missing_flag", "boolean", "BOOLEAN"),
    ]
    assert typed_decoded["rows"] == [
        ["8928308280fffff", 0, None, 0, 10.0, None, None, None],
        ["8928308280fffff", 1000, None, 2**53 - 1, 0.0, None, None, None],
        ["8928308280fffff", 0, None, 0, 10.0, None, None, None],
        ["8928308280fffff", None, None, None, None, None, None, None],
    ]
    assert typed_decoded["timestamps"]["epoch"] == [0, 1000, 0, None]
    assert kinds(empty_decoded["fields"]) == [
        ("count", "integer", "INT"),
        ("score", "real", "FLOAT"),
        ("flag", "boolean", "BOOLEAN"),
        ("when", "timestamp", "DATETIME"),
        ("label", "string", "STRING"),
    ]
    assert empty_decoded["rows"] == []


def test_nested_dictionary_values_survive_widget_ipc(load_widget_datasets):
    import pyarrow as pa

    def batch(values):
        inner = pa.DictionaryArray.from_arrays(pa.array([1, None, 0]), pa.array(values, type=pa.int32()))
        return pa.DictionaryArray.from_arrays(pa.array([2, 0, 1, 2, None], type=pa.int8()), inner)

    column = pa.chunked_array([batch([42, 17]), batch([91, 63])])
    table = pa.table({"count": column})
    empty = pa.table({"count": pa.chunked_array([], type=column.type)})
    state = KeplerGl(data={"sample": table, "empty": empty}).get_state("data")["data"]
    decoded, empty_decoded = load_widget_datasets(state["sample"], state["empty"])

    assert decoded["fields"][0]["type"] == empty_decoded["fields"][0]["type"] == "integer"
    assert [row[0] for row in decoded["rows"]] == column.to_pylist()
    assert empty_decoded["rows"] == []


@pytest.mark.parametrize(("width", "precision"), [(32, 9), (64, 18), (128, 38), (256, 76)])
def test_arrow_decimal_storage_widths(load_widget_datasets, width, precision):
    from decimal import Decimal

    import pyarrow as pa

    decimal_type = getattr(pa, f"decimal{width}", None)
    if decimal_type is None:
        pytest.skip(f"This PyArrow version does not support decimal{width}")
    large = "9" * (precision - 2) + ".75"
    values = [Decimal("12.34"), Decimal("-12.34"), Decimal(large), Decimal("-" + large)]
    table = pa.table({"value": pa.array(values, type=decimal_type(precision, 2))})
    widget = KeplerGl(data={"table": table})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["table"])

    assert decoded["rows"] == [[float(value)] for value in values]


@pytest.mark.parametrize("scale", [-400, 400])
def test_arrow_decimal_rejects_overflow_and_underflow(load_widget_datasets, scale):
    import pyarrow as pa

    # Keep the stored coefficient at 1 while changing its power of ten.
    values = pa.array([1], type=pa.decimal128(1, 0)).view(pa.decimal128(1, scale))
    widget = KeplerGl(data={"table": pa.table({"amount": values})})
    with pytest.raises(RuntimeError, match="Column 'amount'.*outside the range"):
        load_widget_datasets(widget.get_state("data")["data"]["table"])


def test_arrow_backed_pandas_dates_keep_widget_time_ranges(load_widget_datasets):
    from datetime import date
    import pandas as pd
    import pyarrow as pa

    frame = pd.DataFrame({
        name: pd.Series([date(2024, 2, 1), None], dtype=pd.ArrowDtype(dtype))
        for name, dtype in [("day32", pa.date32()), ("day64", pa.date64())]
    })
    payload = KeplerGl(data={"events": frame}).get_state("data")["data"]["events"]
    table, = load_widget_datasets(payload)
    assert [field["type"] for field in table["fields"]] == ["timestamp", "timestamp"]
    assert table["timestamps"] == {"day32": [1706745600000, None], "day64": [1706745600000, None]}


def test_arrow_time_and_duration_keep_scaled_text(load_widget_datasets):
    """Arrow time and duration load as clock and duration text, not raw storage counts."""
    import datetime

    import pyarrow as pa

    def text(array):
        return [None if value is None else str(value) for value in array.to_pylist()]

    columns = {
        "lat": pa.array([37.8, None, 37.8, 37.8, 37.8]),
        "time_us": pa.array(
            [datetime.time(12, 34, 56), None, datetime.time(0, 0, 1, 4), datetime.time(23, 59, 59), datetime.time(0, 0)],
            type=pa.time64("us"),
        ),
        "time_s": pa.array(
            [datetime.time(0, 0, 1), datetime.time(23, 59, 59), None, datetime.time(0, 0), datetime.time(12, 0)],
            type=pa.time32("s"),
        ),
        "time_ms": pa.array(
            [
                datetime.time(12, 34, 56, 123000),
                None,
                datetime.time(0, 0),
                datetime.time(0, 0, 0, 1000),
                datetime.time(23, 59, 59, 999000),
            ],
            type=pa.time32("ms"),
        ),
        "time_ns": pa.array(
            [123, 12 * 3600 * 10**9 + 34 * 60 * 10**9 + 56 * 10**9 + 123456 * 1000, None, 0, 86399999999999],
            type=pa.time64("ns"),
        ),
        "duration_ms": pa.array(
            [
                datetime.timedelta(days=1),
                None,
                datetime.timedelta(milliseconds=-1),
                datetime.timedelta(0),
                datetime.timedelta(milliseconds=1),
            ],
            type=pa.duration("ms"),
        ),
        "duration_s": pa.array(
            [
                datetime.timedelta(hours=2, minutes=30),
                datetime.timedelta(seconds=-90),
                None,
                datetime.timedelta(0),
                datetime.timedelta(days=1),
            ],
            type=pa.duration("s"),
        ),
        "duration_us": pa.array(
            [
                datetime.timedelta(microseconds=1),
                None,
                datetime.timedelta(0),
                datetime.timedelta(microseconds=-1),
                datetime.timedelta(microseconds=1500),
            ],
            type=pa.duration("us"),
        ),
        "duration_ns": pa.array([-2**63, 1, 1500, -1500, 86400 * 10**9 + 1500], type=pa.duration("ns")),
        "coded_time": pa.array(
            [
                datetime.time(1, 2, 3),
                datetime.time(1, 2, 3),
                None,
                datetime.time(1, 2, 3),
                datetime.time(4, 5, 6),
            ],
            type=pa.time32("s"),
        ).dictionary_encode(),
        "coded_duration": pa.array(
            [
                datetime.timedelta(days=1),
                None,
                datetime.timedelta(days=1),
                datetime.timedelta(seconds=1),
                datetime.timedelta(0),
            ],
            type=pa.duration("ms"),
        ).dictionary_encode(),
    }
    wrapped = pa.array([86_400 * 10**6, -1, None], type=pa.time64("us"))
    empty = pa.table({
        "at": pa.array([], type=pa.time64("us")),
        "elapsed": pa.array([], type=pa.duration("ns")),
    })
    widget = KeplerGl(data={"clocks": pa.table(columns), "wrap": pa.table({"time": wrapped}), "empty": empty})
    clocks, wrap, empty_decoded = load_widget_datasets(
        widget.get_state("data")["data"]["clocks"],
        widget.get_state("data")["data"]["wrap"],
        widget.get_state("data")["data"]["empty"],
    )

    time_fields = {"time_us", "time_s", "time_ms", "time_ns", "coded_time"}
    assert [
        (field["name"], field["type"], field["analyzerType"], field["format"])
        for field in clocks["fields"]
    ] == [
        (
            name,
            "timestamp" if name in time_fields else "real" if name == "lat" else "string",
            "TIME" if name in time_fields else "FLOAT" if name == "lat" else "STRING",
            "HH:mm:ss.SSSS" if name in time_fields else "",
        )
        for name in columns
    ]
    expected_rows = []
    for index in range(len(columns["lat"])):
        row = []
        for name, array in columns.items():
            value = array.to_pylist()[index]
            row.append(value if name == "lat" or value is None else str(value))
        expected_rows.append(row)
    assert clocks["rows"] == expected_rows
    assert [(field["type"], field["analyzerType"], field["format"]) for field in wrap["fields"]] == [
        ("timestamp", "TIME", "HH:mm:ss.SSSS")
    ]
    assert wrap["rows"] == [[value] for value in text(wrapped)]
    assert empty_decoded["rows"] == []
    assert [(field["name"], field["type"], field["analyzerType"], field["format"]) for field in empty_decoded["fields"]] == [
        ("at", "timestamp", "TIME", "HH:mm:ss.SSSS"),
        ("elapsed", "string", "STRING", ""),
    ]


def test_default_widget_serializes_datetime_time(load_widget_datasets):
    """The default widget path loads time-of-day columns as clocks.

    ``datetime.time`` is not JSON, so Jupyter cannot sync the widget state.
    Naive times use the same clock text and field type as ``use_arrow=True``,
    including microseconds, nulls, and an all-null Arrow time column.
    Regression for https://github.com/keplergl/kepler.gl/issues/4656.
    """
    import datetime

    import pandas as pd
    import pyarrow as pa
    from jupyter_client.session import json_packer

    frame = pd.DataFrame({
        "lat": [37.8, None, 37.7, 0.0],
        "time": [
            datetime.time(12, 34, 56),
            None,
            datetime.time(12, 34, 56, 123000),
            datetime.time(0, 0),
        ],
    })
    widget = KeplerGl(data={"d": frame})
    json_packer(widget.get_state()["data"])
    arrow = KeplerGl(data={"d": frame}, use_arrow=True)
    empty = pd.DataFrame({
        "clock": pd.Series([None, None], dtype=pd.ArrowDtype(pa.time64("us"))),
        "lat": [1.0, 2.0],
    })
    decoded, arrow_decoded, empty_decoded = load_widget_datasets(
        widget.get_state("data")["data"]["d"],
        arrow.get_state("data")["data"]["d"],
        KeplerGl(data={"empty": empty}).get_state("data")["data"]["empty"],
    )

    def kinds(table):
        return [
            (field["name"], field["type"], field["analyzerType"], field["format"])
            for field in table["fields"]
        ]

    expected = [
        ("lat", "real", "FLOAT", ""),
        ("time", "timestamp", "TIME", "HH:mm:ss.SSSS"),
    ]
    assert kinds(decoded) == expected
    assert kinds(arrow_decoded) == expected
    assert decoded["rows"] == [
        [37.8, "12:34:56"],
        [None, None],
        [37.7, "12:34:56.123000"],
        [0.0, "00:00:00"],
    ]
    assert decoded["rows"] == arrow_decoded["rows"]
    noon, missing, fractional, midnight = decoded["timestamps"]["time"]
    assert missing is None
    assert fractional - noon == 123
    assert midnight != noon
    assert decoded["timestamps"] == arrow_decoded["timestamps"]
    assert kinds(empty_decoded) == [
        ("clock", "timestamp", "TIME", "HH:mm:ss.SSSS"),
        ("lat", "real", "FLOAT", ""),
    ]
    assert empty_decoded["rows"] == [[None, 1.0], [None, 2.0]]
    assert empty_decoded["timestamps"]["clock"] == [None, None]


def test_mixed_and_zoned_widget_clocks_remain_text(load_widget_datasets):
    import datetime

    import pandas as pd

    frame = pd.DataFrame({
        "mixed": [datetime.time(12), "noon"],
        "zoned": [datetime.time(12, tzinfo=datetime.timezone.utc), None],
    })
    widget = KeplerGl(data={"d": frame})
    table, = load_widget_datasets(widget.get_state("data")["data"]["d"])
    assert [field["type"] for field in table["fields"]] == ["string", "string"]
    assert table["rows"] == [["12:00:00", "12:00:00+00:00"], ["noon", None]]


def test_arrow_clock_accessor_keeps_milliseconds(load_widget_datasets):
    import pyarrow as pa

    # Whole seconds first, followed by a fraction in the same second.
    table = pa.table({"clock": pa.array([None, 1000000, 1123456], type=pa.time64("us"))})
    payload = KeplerGl(data={"times": table}).get_state("data")["data"]["times"]
    decoded, = load_widget_datasets(payload)
    missing, whole, fractional = decoded["timestamps"]["clock"]
    assert missing is None
    assert fractional - whole == 123


def test_all_null_arrow_clock_preserves_schema(load_widget_datasets):
    import pyarrow as pa

    table = pa.table({
        "clock": pa.array([None, None], type=pa.time32("ms")),
        "measure": pa.array([1, 2], type=pa.float64()),
    })
    payload = KeplerGl(data={"times": table}).get_state("data")["data"]["times"]
    decoded, = load_widget_datasets(payload)
    assert [field["type"] for field in decoded["fields"]] == ["timestamp", "real"]
    assert decoded["rows"] == [[None, 1], [None, 2]]


def test_arrow_temporal_types_survive_h3_inference(load_widget_datasets):
    import pyarrow as pa

    table = pa.table({
        "hex": ["8928308280fffff"],
        "clock": pa.array([None], type=pa.time64("us")),
        "elapsed": pa.array([60], type=pa.duration("s")),
    })
    payload = KeplerGl(data={"times": table}).get_state("data")["data"]["times"]
    decoded, = load_widget_datasets(payload)
    assert [field["type"] for field in decoded["fields"]] == ["h3", "timestamp", "string"]
    assert decoded["rows"] == [["8928308280fffff", None, "0:01:00"]]


def test_arrow_decimal_preserves_subnormal_and_zero(load_widget_datasets):
    import pyarrow as pa

    values = pa.array([5, 0], type=pa.decimal128(1, 0)).view(pa.decimal128(1, 324))
    widget = KeplerGl(data={"table": pa.table({"amount": values})})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["table"])
    assert decoded["rows"] == [[5e-324], [0]]


def test_arrow_list_and_struct_keep_nested_types(load_widget_datasets):
    """Arrow lists and structs load as array and object, matching JSON rows."""
    import geopandas as gpd
    import pandas as pd
    import pyarrow as pa
    from shapely.geometry import Point

    frame = pd.DataFrame({
        "lat": [37.8, None],
        "tags": [["food", "bar"], None],
        "metadata": [{"category": "food"}, None],
    })
    table = pa.table({
        "lat": pa.array([37.8, None], type=pa.float64()),
        "tags": pa.array([["food", "bar"], []], type=pa.list_(pa.string())),
        "metadata": pa.array([{"category": "food"}, None]),
        "large": pa.array([["a", None], None], type=pa.large_list(pa.string())),
        "fixed": pa.array([[1.0, 2.0], None], type=pa.list_(pa.float64(), 2)),
        "mapping": pa.array([[("k", "v")], None], type=pa.map_(pa.string(), pa.string())),
        "coded": pa.DictionaryArray.from_arrays(
            pa.array([0, None], type=pa.int32()),
            pa.array([["food"]], type=pa.list_(pa.string())),
        ),
    })
    geodata = gpd.GeoDataFrame(
        {"tags": [["food", "bar"]], "metadata": [{"category": "food"}]},
        geometry=[Point(-122.4, 37.8)],
        crs="EPSG:4326",
    )
    json_widget = KeplerGl(data={"rows": frame})
    arrow_widget = KeplerGl(data={"rows": frame}, use_arrow=True)
    arrow_widget.add_data(table, name="table")
    arrow_widget.add_data(geodata, name="places")
    datasets = arrow_widget.get_state("data")["data"]
    json_decoded, arrow_decoded, table_decoded, geo_decoded = load_widget_datasets(
        json_widget.get_state("data")["data"]["rows"],
        datasets["rows"],
        datasets["table"],
        datasets["places"],
    )

    nested_fields = [
        ("lat", "real", "FLOAT"),
        ("tags", "array", "ARRAY"),
        ("metadata", "object", "OBJECT"),
    ]
    nested_rows = [[37.8, ["food", "bar"], {"category": "food"}], [None, None, None]]
    assert [(field["name"], field["type"], field["analyzerType"]) for field in json_decoded["fields"]] == nested_fields
    assert [(field["name"], field["type"], field["analyzerType"]) for field in arrow_decoded["fields"]] == nested_fields
    assert json_decoded["rows"] == nested_rows
    assert arrow_decoded["rows"] == nested_rows
    assert [(field["name"], field["type"], field["analyzerType"]) for field in table_decoded["fields"]] == [
        ("lat", "real", "FLOAT"),
        ("tags", "array", "ARRAY"),
        ("metadata", "object", "OBJECT"),
        ("large", "array", "ARRAY"),
        ("fixed", "array", "ARRAY"),
        ("mapping", "object", "OBJECT"),
        ("coded", "array", "ARRAY"),
    ]
    assert table_decoded["rows"] == [
        [37.8, ["food", "bar"], {"category": "food"}, ["a", None], [1, 2], {"k": "v"}, ["food"]],
        [None, [], None, None, None, None, None],
    ]
    assert [(field["name"], field["type"], field["analyzerType"]) for field in geo_decoded["fields"]] == [
        ("tags", "array", "ARRAY"),
        ("metadata", "object", "OBJECT"),
        ("geometry", "geojson", "GEOMETRY"),
    ]
    assert geo_decoded["rows"] == [
        [["food", "bar"], {"category": "food"}, '{"type":"Point","coordinates":[-122.4,37.8]}']
    ]


def test_arrow_nested_numbers_reach_widget_table(load_widget_datasets):
    from decimal import Decimal

    import pyarrow as pa

    ids = [1, None, 2**63 - 1]
    table = pa.table({
        "items": [[{"__proto__": ids, "price": Decimal("-0.25")}]],
        "mapping": pa.array([[("counts", ids)]], type=pa.map_(pa.string(), pa.list_(pa.int64()))),
    })
    widget = KeplerGl(data={"table": table})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["table"])

    expected_ids = [1, None, str(2**63 - 1)]
    assert decoded["rows"] == [
        [[{"__proto__": expected_ids, "price": -0.25}], {"counts": expected_ids}]
    ]


@pytest.mark.parametrize("kind", ["map", "struct"])
def test_arrow_duplicate_object_keys_keep_last_value(load_widget_datasets, kind):
    import pyarrow as pa

    if kind == "map":
        values = pa.array([[("a", "first"), ("a", "second")]], type=pa.map_(pa.string(), pa.string()))
    else:
        values = pa.StructArray.from_arrays([pa.array(["first"]), pa.array(["second"])], names=["a", "a"])
    widget = KeplerGl(data={"table": pa.table({"attrs": values})})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["table"])
    assert decoded["rows"] == [[{"a": "second"}]]


def test_empty_geodataframe_keeps_schema(load_widget_datasets):
    """An empty GeoDataFrame keeps its attribute and geometry fields."""
    import geopandas as gpd
    import pandas as pd

    gdf = gpd.GeoDataFrame(
        {"name": pd.Series([], dtype="str")},
        geometry=gpd.GeoSeries([], crs="EPSG:4326"),
    )
    widget = KeplerGl(data={"empty": gdf})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["empty"])

    assert decoded["rows"] == []
    assert [(field["name"], field["type"], field["analyzerType"]) for field in decoded["fields"]] == [
        ("name", "string", "STRING"),
        ("geometry", "geojson", "GEOMETRY"),
    ]


def test_widget_default_mapbox_token():
    widget = KeplerGl()
    assert widget.mapbox_token == ""


def test_widget_mapbox_token_stored():
    widget = KeplerGl(mapbox_token="pk.abc123")
    assert widget.mapbox_token == "pk.abc123"


def test_widget_default_theme():
    widget = KeplerGl()
    assert widget.theme == ""


def test_widget_theme_stored():
    widget = KeplerGl(theme="light")
    assert widget.theme == "light"


def test_widget_default_app_name():
    widget = KeplerGl()
    assert widget.app_name == "kepler.gl"


def test_widget_app_name_stored():
    widget = KeplerGl(app_name="My Dashboard")
    assert widget.app_name == "My Dashboard"


def test_widget_show_docs_compat():
    """show_docs is a deprecated no-op; should not raise."""
    KeplerGl(show_docs=True)


def test_add_data_replaces_existing(sample_df):
    import pandas as pd
    widget = KeplerGl(data={"cities": sample_df})
    new_df = pd.DataFrame({"x": [99]})
    widget.add_data(new_df, name="cities")
    assert "cities" in widget.data
    # Serialized data should reflect the new single-column DataFrame, not the
    # original two-column one.
    from keplergl.serializers import serialize_dataset
    stored = serialize_dataset(widget.data["cities"], "cities")
    assert stored["data"]["columns"] == ["x"]


def test_init_with_multiple_datasets(sample_df, sample_gdf):
    widget = KeplerGl(data={"tab": sample_df, "geo": sample_gdf})
    assert "tab" in widget.data
    assert "geo" in widget.data


def test_widget_timedelta_and_period_state_is_json_serializable():
    """The synced widget state must survive Jupyter's message packer."""
    from jupyter_client.session import json_packer

    import pandas as pd

    one_day = pd.DataFrame({"duration": pd.to_timedelta(["1 day"])})
    state = KeplerGl(data={"data": one_day}).get_state()["data"]
    assert state["data"]["data"]["data"] == [[86_400_000_000_000]]
    json_packer(state)

    month = pd.DataFrame({"month": pd.period_range("2024-01", periods=1, freq="M")})
    state = KeplerGl(data={"data": month}).get_state()["data"]
    assert state["data"]["data"]["data"] == [["2024-01"]]
    json_packer(state)


def test_widget_interval_category_state_is_json_serializable():
    """pd.cut bins must survive Jupyter's message packer.

    Regression for https://github.com/keplergl/kepler.gl/issues/4615.
    """
    from jupyter_client.session import json_packer

    import pandas as pd

    df = pd.DataFrame({"lat": [37.8], "range": pd.cut([5], bins=[0, 10])})
    state = KeplerGl(data={"data": df}).get_state()["data"]
    assert state["data"]["data"]["data"] == [[37.8, "(0, 10]"]]
    json_packer(state)


def test_geodataframe_periods_reach_widget_as_labels(load_widget_datasets):
    """GeoDataFrame periods stay readable after the widget loads the dataset.

    The JavaScript loader was receiving monthly storage ordinals 648 and 649.
    Regression for https://github.com/keplergl/kepler.gl/issues/4658.
    """
    import geopandas as gpd
    import pandas as pd
    from shapely.geometry import Point

    gdf = gpd.GeoDataFrame(
        {
            "v": pd.Series([
                pd.Period("2024-01", freq="M"),
                pd.Period("2024-02", freq="M"),
                pd.NaT,
            ]),
            "quarter": pd.Series([
                pd.Period("2024Q1", freq="Q-DEC"),
                pd.NaT,
                pd.Period("2024Q2", freq="Q-DEC"),
            ], dtype="category"),
        },
        geometry=[Point(0, 0), Point(1, 1), Point(2, 2)],
        crs=4326,
    )
    decoded, = load_widget_datasets(KeplerGl(data={"gdf": gdf}).get_state("data")["data"]["gdf"])
    assert [(field["name"], field["type"]) for field in decoded["fields"]] == [
        ("v", "string"),
        ("quarter", "string"),
        ("geometry", "geojson"),
    ]
    assert [row[:2] for row in decoded["rows"]] == [
        ["2024-01", "2024Q1"],
        ["2024-02", None],
        [None, "2024Q2"],
    ]


def test_geodataframe_arrow_backed_and_mixed_frequency_periods(load_widget_datasets):
    import geopandas as gpd
    import pandas as pd
    import pyarrow as pa
    from shapely.geometry import Point

    quarter = pd.Period("1969Q4", freq="Q-MAR")
    quarters = pa.array(pd.Series([quarter, pd.NaT, quarter]))
    frame = gpd.GeoDataFrame(
        {
            "arrow_quarter": quarters.to_pandas(types_mapper=pd.ArrowDtype),
            "mixed": [pd.Period("2024-01", freq="M"), quarter, None],
        },
        geometry=[Point(0, 0), Point(1, 1), Point(2, 2)],
    )
    payload = KeplerGl(data={"gdf": frame}).get_state("data")["data"]["gdf"]
    decoded, = load_widget_datasets(payload)
    assert [field["type"] for field in decoded["fields"][:2]] == ["string", "string"]
    assert [row[:2] for row in decoded["rows"]] == [
        ["1969Q4", "2024-01"], [None, "1969Q4"], ["1969Q4", None],
    ]


def test_geodataframe_interval_labels_reach_widget(load_widget_datasets):
    """GeoDataFrame bins keep closure when the widget table loader reads them.

    Regression for https://github.com/keplergl/kepler.gl/issues/4657.
    """
    import geopandas as gpd
    import pandas as pd
    from shapely.geometry import Point

    gdf = gpd.GeoDataFrame(
        {
            "v": pd.cut([5, 15], bins=[0, 10, 20]),
            "closed": pd.Series([pd.Interval(0, 10, closed="both"), float("nan")], dtype=object),
        },
        geometry=[Point(0, 0), Point(1, 1)],
        crs=4326,
    )
    table, = load_widget_datasets(KeplerGl(data={"gdf": gdf}).get_state("data")["data"]["gdf"])
    assert [(field["name"], field["type"]) for field in table["fields"]] == [
        ("v", "string"),
        ("closed", "string"),
        ("geometry", "geojson"),
    ]
    assert table["rows"] == [
        ["(0, 10]", "[0, 10]", '{"type":"Point","coordinates":[0,0]}'],
        ["(10, 20]", None, '{"type":"Point","coordinates":[1,1]}'],
    ]


def test_interval_labels_reach_widget_as_string_fields(load_widget_datasets):
    import json

    import pandas as pd
    from jupyter_client.session import json_packer

    dates = pd.to_datetime(["2024-01-01", "2024-02-01"])
    df = pd.DataFrame({
        "month": pd.cut(pd.to_datetime(["2024-01-15", None]), dates),
        "closed": pd.Series([pd.Interval(0, 10, closed="both"), None], dtype=object),
        "count": [1, 2],
        "list": [[0, 10], None],
    })
    state = KeplerGl(data={"bins": df}).get_state("data")["data"]
    table, = load_widget_datasets(json.loads(json_packer(state))["bins"])
    assert [field["type"] for field in table["fields"]] == ["string", "string", "integer", "array"]
    assert table["rows"] == [
        [str(df.month.cat.categories[0]), "[0, 10]", 1, [0, 10]],
        [None, None, 2, None],
    ]


def test_widget_nested_pandas_and_decimal_state_is_json_serializable():
    """Nested Decimal, missing, and timedelta cells must survive widget sync."""
    from decimal import Decimal

    import pandas as pd
    from jupyter_client.session import json_packer

    one_day = 86_400_000_000_000
    cases = [
        ({"price": Decimal("12.34")}, {"price": 12.34}),
        ({"bins": [pd.Interval(0, 10), pd.NA]}, {"bins": ["(0, 10]", None]}),
        ({"value": pd.NA}, {"value": None}),
        ({"age": pd.Timedelta("1 day")}, {"age": one_day}),
    ]
    for value, expected in cases:
        frame = pd.DataFrame({"lat": [37.8], "metadata": [value]})
        state = KeplerGl(data={"data": frame}).get_state()["data"]
        assert state["data"]["data"]["data"] == [[37.8, expected]]
        json_packer(state)


@pytest.mark.filterwarnings("error:Message serialization failed")
def test_widget_packs_nested_numpy_float_arrays():
    import json
    import numpy as np
    import pandas as pd
    from jupyter_client.session import json_packer

    value = {
        "values": np.array([1.0, np.nan]),
        "matrix": np.array([[1.5, np.inf], [-np.inf, np.nan]], dtype=np.float32),
        "scalar": np.array(np.nan),
    }
    widget = KeplerGl(data={"d": pd.DataFrame({"metadata": [value]})})
    rows = json.loads(json_packer(widget.get_state("data")["data"]))["d"]["data"]["data"]
    assert rows == [[{"values": [1.0, None], "matrix": [[1.5, None], [None, None]], "scalar": None}]]
    assert np.isnan(value["values"][1])


@pytest.mark.parametrize("tz", ["UTC", "America/Los_Angeles"])
def test_widget_packs_nested_timestamps_without_kernel_timezone(tz, monkeypatch):
    import datetime
    import json
    import time
    import numpy as np
    import pandas as pd
    from jupyter_client.session import json_packer

    if not hasattr(time, "tzset"):
        pytest.skip("Changing the kernel timezone requires tzset")
    try:
        with monkeypatch.context() as patch:
            patch.setenv("TZ", tz)
            time.tzset()
            value = {"times": [
                pd.Timestamp("2024-01-01"), datetime.datetime(2024, 1, 1, 12),
                pd.Timestamp("2024-01-01T12:00:00.123456789+05:30"),
                np.datetime64("2024-01-01T12:00:00.000000001"), pd.NaT,
            ]}
            widget = KeplerGl(data={"d": pd.DataFrame({"metadata": [value]})})
            rows = json.loads(json_packer(widget.get_state("data")["data"]))["d"]["data"]["data"]
            assert rows == [[{"times": [
                "2024-01-01T00:00:00.000000", "2024-01-01T12:00:00.000000",
                "2024-01-01T12:00:00.123456789+0530", "2024-01-01T12:00:00.000000001", None,
            ]}]]
    finally:
        time.tzset()


def test_widget_packs_decimal_and_duration_list_columns():
    import json
    from decimal import Decimal

    import pandas as pd
    import pyarrow as pa
    from jupyter_client.session import json_packer

    frame = pd.DataFrame({
        "prices": pd.Series(
            [[Decimal("12.34"), None]], dtype=pd.ArrowDtype(pa.list_(pa.decimal128(5, 2)))
        ),
        "ages": pd.Series(
            [[pd.Timedelta(microseconds=42), None]], dtype=pd.ArrowDtype(pa.list_(pa.duration("us")))
        ),
    })
    state = KeplerGl(data={"data": frame}).get_state()["data"]
    rows = json.loads(json_packer(state))["data"]["data"]["data"]
    assert rows == [[[12.34, None], [42_000, None]]]


def test_widget_decimal_state_is_json_serializable():
    """The synced widget state must survive Jupyter's JSON encoder."""
    import json
    from decimal import Decimal

    import pandas as pd
    from jupyter_client.jsonutil import json_default

    widget = KeplerGl(data={"data": pd.DataFrame({
        "lat": [1.0],
        "amount": [Decimal("12.5")],
    })})
    state = widget.get_state()["data"]
    assert state["data"]["data"]["data"] == [[1.0, 12.5]]
    json.dumps(state, default=json_default, allow_nan=False)


def test_add_data_does_not_remove_existing(sample_df):
    import pandas as pd
    widget = KeplerGl(data={"first": sample_df})
    widget.add_data(pd.DataFrame({"x": [1]}), name="second")
    assert "first" in widget.data
    assert "second" in widget.data


@pytest.fixture(scope="module")
def load_widget_layer(tmp_path_factory):
    import json
    import shutil
    import subprocess
    from pathlib import Path

    binding = Path(__file__).resolve().parents[1]
    esbuild = binding / "node_modules/.bin/esbuild"
    if not esbuild.is_file() or not shutil.which("node"):
        pytest.skip("Widget layer integration requires Node and the binding's npm dependencies")

    bundle = tmp_path_factory.mktemp("widget-layer") / "layer.cjs"
    subprocess.run([esbuild, "tests/check-collection-layer.mjs", "--bundle", "--platform=node",
                    f"--outfile={bundle}"], cwd=binding, check=True)

    def load(data):
        widget = KeplerGl(data={"shapes": data})
        payload = widget.get_state("data")["data"]["shapes"]
        result = subprocess.run(["node", bundle], input=json.dumps(payload), text=True,
                                stdout=subprocess.PIPE, check=True)
        return json.loads(result.stdout)

    return load


def test_widget_layer_draws_nested_geojson_collections(load_widget_layer):
    point = {"type": "Point", "coordinates": [1, 2]}
    line = {"type": "LineString", "coordinates": [[3, 4], [5, 6]]}
    nested = {"type": "GeometryCollection", "geometries": [line]}
    geometry = {"type": "GeometryCollection", "geometries": [point, nested]}
    rendered = load_widget_layer({
        "type": "FeatureCollection",
        "features": [{"type": "Feature", "geometry": geometry, "properties": {}}],
    })
    assert rendered["types"] == {"point": True, "line": True}
    assert rendered["bounds"] == [1, 2, 5, 6]
    feature, = rendered["features"]
    assert feature["geometry"] == {"type": "GeometryCollection", "geometries": [point, line]}
    assert feature["properties"]["index"] == 0


def test_widget_layer_bounds_with_empty_point(load_widget_layer):
    import geopandas as gpd
    from shapely.geometry import Point

    frame = gpd.GeoDataFrame(
        {"name": ["empty", "valid"]}, geometry=[Point(), Point(1, 2)], crs=4326
    )
    rendered = load_widget_layer(frame)
    assert rendered["bounds"] == [1, 2, 1, 2]
    feature, = rendered["features"]
    assert feature["geometry"] == {"type": "Point", "coordinates": [1, 2]}
    assert feature["properties"]["index"] == 1
    assert load_widget_layer(frame.iloc[:1])["bounds"] is None


@pytest.fixture(scope="module")
def widget_initial_data_race(tmp_path_factory):
    """Bundle the widget and assert a data update during initialization is kept."""
    import shutil
    import subprocess
    from pathlib import Path

    binding = Path(__file__).resolve().parents[1]
    if not (binding / "node_modules/esbuild/package.json").is_file() or not shutil.which("node"):
        pytest.skip("Widget initialization test requires Node and the binding's npm dependencies")

    bundle = tmp_path_factory.mktemp("widget-race") / "race.cjs"
    subprocess.run(["node", "tests/bundle-widget-race.mjs", str(bundle)], cwd=binding, check=True)
    return bundle


def test_data_update_during_initialization_is_not_overwritten(widget_initial_data_race):
    import subprocess

    result = subprocess.run(
        ["node", str(widget_initial_data_race)],
        capture_output=True,
        text=True,
    )
    if result.returncode:
        raise AssertionError(result.stderr or result.stdout)


def test_widget_loads_next_to_other_luma_and_deck_versions(tmp_path):
    """A map from another keplergl version may still be on the page after an upgrade."""
    import shutil
    import subprocess
    from pathlib import Path

    binding = Path(__file__).resolve().parents[1]
    if not (binding / "node_modules/esbuild/package.json").is_file() or not shutil.which("node"):
        pytest.skip("Bundle test requires Node and the binding's npm dependencies")

    result = subprocess.run(
        ["node", "tests/check-page-globals.mjs", str(tmp_path / "page-globals.mjs")],
        cwd=binding,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr or result.stdout


def test_geoarrow_empty_points_keep_their_widget_rows(load_widget_datasets):
    import json

    import geoarrow.pyarrow as ga
    import pyarrow as pa

    points = ["POINT Z EMPTY", "POINT Z (0 0 3)"]
    table = pa.table({
        "name": ["empty", "origin"],
        "interleaved": ga.with_coord_type(ga.as_geoarrow(points), ga.CoordType.INTERLEAVED),
        "wkb": ga.as_wkb(points),
        "wkt": ga.as_wkt(points),
    })
    widget = KeplerGl(data={"points": table})
    decoded, = load_widget_datasets(widget.get_state("data")["data"]["points"])
    empty, valid = decoded["rows"]
    assert empty == ["empty", None, None, None]
    assert valid[0] == "origin"
    for value in valid[1:]:
        assert json.loads(value) == {"type": "Point", "coordinates": [0, 0, 3]}


def test_drawn_features_notebook_saves_and_restores_polygons(tmp_path, monkeypatch, capsys):
    import json
    from pathlib import Path

    notebook = Path(__file__).resolve().parents[1] / "notebooks" / "Drawn features.ipynb"
    cells = [
        "".join(cell["source"]) for cell in json.loads(notebook.read_text())["cells"]
        if cell["cell_type"] == "code"
    ]
    monkeypatch.chdir(tmp_path)
    displayed = []
    scope = {"display": displayed.append}
    exec(cells[0], scope)
    widget = scope["map_1"]

    def run_drawing_cells():
        for source in cells[1:]:
            exec(source, scope)

    run_drawing_cells()
    assert not scope["config_path"].exists()

    sketch = {
        "type": "Feature", "id": "sketch", "properties": {},
        "geometry": {"type": "Polygon", "coordinates": [[
            [-75, 40], [-73, 40], [-73, 41], [-75, 41], [-75, 40],
        ]]},
    }
    # San Francisco is on the western edge of the rectangle.
    rectangle = {
        "type": "Feature", "id": "rectangle", "properties": {"shape": "Rectangle", "filterId": "area"},
        "geometry": {"type": "Polygon", "coordinates": [[
            [-122.4194, 37], [-122, 37], [-122, 38], [-122.4194, 38], [-122.4194, 37],
        ]]},
    }
    point = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [0, 0]}}
    vis = {
        "editor": {"features": [point, sketch]},
        "layers": [{
            "id": "points", "type": "point",
            "config": {"dataId": "cities", "columns": {"lng": "lng", "lat": "lat"}},
        }],
        "filters": [
            {"type": "range", "value": [0, 5]},
            {
                "id": "area", "type": "polygon", "value": rectangle,
                "layerId": ["points"], "dataId": ["cities"], "name": [],
            },
        ],
    }
    config = {"version": "v1", "config": {"visState": vis}}
    widget.config = config
    run_drawing_cells()

    assert scope["polygons"] == [sketch, rectangle]
    output = capsys.readouterr().out
    assert "sketch (-75.0, 40.0, -73.0, 41.0) 1" in output
    assert "rectangle (-122.4194, 37.0, -122.0, 38.0) 1" in output
    assert scope["inside"]["city"].tolist() == ["San Francisco"]
    assert json.loads(scope["config_path"].read_text()) == config

    # Rerunning from a fresh widget should reload the previous drawing.
    displayed.clear()
    widget.config = {}
    run_drawing_cells()
    assert displayed[-1].config == config
    assert "cities" in displayed[-1].data
