# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Serializer tests."""

import base64
import json
import sys
from decimal import Decimal, Inexact, localcontext

import pyarrow as pa
import pytest
import pandas as pd
import geopandas as gpd
import shapely
from shapely import wkb
from shapely.geometry import GeometryCollection, LineString, Point, Polygon
from keplergl.serializers import serialize_dataset


def _arrow_column(result, name):
    table = pa.ipc.open_stream(base64.b64decode(result["data"])).read_all()
    return table.column(name)


class TestDataFrameSerialization:
    """Tests for DataFrame serialization (from DataFrame.ipynb)."""

    def test_serialize_dataframe(self, sample_df):
        result = serialize_dataset(sample_df, "test")
        assert result["id"] == "test"
        assert result["format"] == "df"
        assert "data" in result

    def test_serialize_dataframe_with_cities(self):
        """Test DataFrame with city data (from DataFrame.ipynb)."""
        df = pd.DataFrame({
            'City': ['Buenos Aires', 'Brasilia', 'Santiago', 'Bogota', 'Caracas'],
            'Country': ['Argentina', 'Brazil', 'Chile', 'Colombia', 'Venezuela'],
            'Latitude': [-34.58, -15.78, -33.45, 4.60, 10.48],
            'Longitude': [-58.66, -47.91, -70.66, -74.08, -66.86],
            'Time': ['2019-09-01 08:00', '2019-09-01 09:00', '2019-09-01 10:00',
                     '2019-09-01 11:00', '2019-09-01 12:00'],
        })
        result = serialize_dataset(df, "data_1")
        assert result["id"] == "data_1"
        assert result["format"] == "df"
        assert result["data"]["columns"] == ['City', 'Country', 'Latitude', 'Longitude', 'Time']
        assert len(result["data"]["data"]) == 5

    def test_serialize_dataframe_integer_column_names(self):
        """Default integer column labels become string field names.

        Regression for https://github.com/keplergl/kepler.gl/issues/4598.
        ``DataFrame.columns`` is a RangeIndex of ints. The JSON encoder sends
        those as numbers, and the widget crashes on ``field.name.toLowerCase``.
        """
        df = pd.DataFrame([[-122.4, 37.8]])
        result = serialize_dataset(df, "data")
        assert result["format"] == "df"
        assert result["data"]["columns"] == ["0", "1"]
        assert result["data"]["data"] == [[-122.4, 37.8]]
        assert json.loads(json.dumps(result))["data"]["columns"] == ["0", "1"]
        assert list(df.columns) == [0, 1]

    @pytest.mark.parametrize(
        "columns",
        [
            [0, 1],
            [1.5, True, None],
            pd.Index([10**400], dtype=object),
            [b"lat", b"lng"],
            pd.MultiIndex.from_tuples([(0, "lat"), (1, "lng")]),
            pd.MultiIndex.from_tuples([(1, None), (0, "lat")]),
            [pd.Timestamp("2017-02-01 00:00:00")],
        ],
    )
    def test_serialize_dataframe_column_names_match_arrow(self, columns):
        """JSON field names match the strings Arrow already sends."""
        df = pd.DataFrame([[0] * len(columns)], columns=columns)
        original = [col for col in df.columns]
        result = serialize_dataset(df, "data")
        arrow = serialize_dataset(df, "data", use_arrow=True)
        arrow_names = list(
            pa.ipc.open_stream(base64.b64decode(arrow["data"])).read_all().schema.names
        )
        assert result["data"]["columns"] == arrow_names
        assert all(isinstance(name, str) for name in arrow_names)
        assert json.loads(json.dumps(result))["data"]["columns"] == arrow_names
        assert [col for col in df.columns] == original

    @pytest.mark.parametrize("use_arrow", [False, True])
    @pytest.mark.parametrize("columns", [
        [0, "0"],
        [b"lat", "lat"],
        pd.MultiIndex.from_tuples([(0, "lat"), ("0", "lat")]),
    ])
    def test_rejects_colliding_column_names(self, columns, use_arrow):
        df = pd.DataFrame([[1, 2]], columns=columns)
        with pytest.raises(ValueError, match="Multiple column labels map to field name"):
            serialize_dataset(df, "data", use_arrow=use_arrow)

    def test_serialize_dataframe_with_hex_data(self):
        """Test DataFrame with H3 hex IDs and mixed types (from Load kepler.gl.ipynb)."""
        df = pd.DataFrame({
            'hex_id': ['89283082c2fffff', '8928308288fffff', '89283082c07ffff'],
            'value': [64, 73, 65],
            'is_true': [True, True, True],
            'float_value': [64.1, 73.1, 65.1],
            'empty': ['', '', ''],
            'time': ['11/1/17 11:00', '11/1/17 11:00', '11/1/17 11:00'],
        })
        result = serialize_dataset(df, "data_1")
        assert result["id"] == "data_1"
        assert result["format"] == "df"
        assert 'hex_id' in result["data"]["columns"]
        assert 'value' in result["data"]["columns"]
        assert 'is_true' in result["data"]["columns"]

    def test_serialize_dataframe_with_nan_filled(self):
        """Test DataFrame with NaN values filled with empty string."""
        df = pd.DataFrame({
            'col1': [1, 2, 3],
            'col2': ['a', None, 'c'],
        })
        df = df.fillna('')
        result = serialize_dataset(df, "test")
        assert result["format"] == "df"
        assert result["data"]["data"][1][1] == ''


class TestGeoDataFrameSerialization:
    """Tests for GeoDataFrame serialization (from GeoDataFrame.ipynb)."""

    def test_serialize_geodataframe(self, sample_gdf):
        result = serialize_dataset(sample_gdf, "test")
        assert result["id"] == "test"
        assert result["format"] == "geoarrow"
        assert "data" in result

    def test_serialize_geodataframe_mixed_attribute_values(self):
        """Mixed attribute values are stored as text instead of failing Arrow inference.

        ``pa.array`` takes a type from the first cells and then raises
        ``Could not convert 'two' with type str: tried to convert to int64``.
        A plain DataFrame sends the same cells as JSON. Uniform columns keep
        the inferred Arrow type. Regression for
        https://github.com/keplergl/kepler.gl/issues/4659.
        """
        import numpy as np

        frame = pd.DataFrame({"v": pd.Series([1, "two"], dtype=object)})
        gdf = gpd.GeoDataFrame(
            frame.copy(), geometry=[Point(0, 0), Point(1, 1)], crs=4326
        )
        assert serialize_dataset(frame, "frame")["format"] == "df"

        result = serialize_dataset(gdf, "gdf")
        assert result["format"] == "geoarrow"
        values = _arrow_column(result, "v")
        assert values.type == pa.string()
        assert values.to_pylist() == ["1", "two"]
        point = _arrow_column(result, "geometry")[0].as_py()
        assert point["x"] == 0
        assert point["y"] == 0
        assert gdf["v"].tolist() == [1, "two"]

        cases = [
            (["two", 1], ["two", "1"]),
            ([None, 1, "two", pd.NA], [None, "1", "two", None]),
            ([pa.scalar(None, type=pa.int64()), 1, "two"], [None, "1", "two"]),
            ([pd.Period("2024-01", freq="M"), 1, pd.NaT], ["2024-01", "1", None]),
            ([pd.Interval(0, 10), 1, pa.scalar(None)], ["(0, 10]", "1", None]),
            ([np.int64(1), "two"], ["1", "two"]),
            ([1.5, "two"], ["1.5", "two"]),
        ]
        for raw, texts in cases:
            mixed = gpd.GeoDataFrame(
                {"v": pd.Series(raw, dtype=object)},
                geometry=[Point(i, i) for i in range(len(raw))],
                crs=4326,
            )
            column = _arrow_column(serialize_dataset(mixed, "mixed"), "v")
            assert column.type == pa.string()
            assert column.to_pylist() == texts

        uniform = gpd.GeoDataFrame(
            {"v": pd.Series([1, 2], dtype=object)},
            geometry=[Point(0, 0), Point(1, 1)],
        )
        integers = _arrow_column(serialize_dataset(uniform, "ints"), "v")
        assert integers.type == pa.int64()
        assert integers.to_pylist() == [1, 2]

        unrecognized = gpd.GeoDataFrame(
            {"z": [1 + 2j, 3 + 4j]},
            geometry=[Point(0, 0), Point(1, 1)],
        )
        with pytest.raises(pa.ArrowNotImplementedError):
            serialize_dataset(unrecognized, "complex")

    def test_missing_values_do_not_make_an_unsupported_attribute_mixed(self):
        import numpy as np

        values = pd.Series([1j, np.timedelta64("NaT"), Decimal("NaN")], dtype=object)
        gdf = gpd.GeoDataFrame({"v": values}, geometry=[Point(0, 0)] * len(values))
        with pytest.raises(pa.ArrowInvalid):
            serialize_dataset(gdf, "complex")

    def test_serialize_geodataframe_integer_column_names(self):
        """Integer GeoDataFrame labels become Arrow field names.

        ``pa.table`` rejects an integer name (``expected bytes, int found``),
        so the widget dataset is never created.
        """
        gdf = gpd.GeoDataFrame({0: [Point(-122.4, 37.8)], 1: ["pier"]}).set_geometry(0)
        result = serialize_dataset(gdf, "data")
        assert result["format"] == "geoarrow"
        table = pa.ipc.open_stream(base64.b64decode(result["data"])).read_all()
        assert list(table.schema.names) == ["0", "1"]
        assert table.column("0")[0].as_py() == {"x": -122.4, "y": 37.8}
        assert table.column("1").to_pylist() == ["pier"]
        assert list(gdf.columns) == [0, 1]

    def test_rejects_attribute_colliding_with_geometry(self):
        gdf = gpd.GeoDataFrame({0: [Point(1, 2)], "0": ["pier"]}).set_geometry(0)
        with pytest.raises(ValueError, match="Multiple column labels map to field name '0'"):
            serialize_dataset(gdf, "data")

    def test_missing_column_labels_preserve_active_geometry(self):
        geom = float("nan")
        gdf = gpd.GeoDataFrame({geom: [Point(1, 2)], pd.NA: ["pier"]}).set_geometry(geom)
        result = serialize_dataset(gdf, "data")
        assert _arrow_column(result, "nan")[0].as_py() == {"x": 1, "y": 2}
        assert _arrow_column(result, "<NA>")[0].as_py() == "pier"

    def test_serialize_geodataframe_with_timestamp(self):
        """Test GeoDataFrame with pd.Timestamp column.

        Regression test for issue where GeoDataFrame containing Timestamp
        columns would fail during Arrow serialization.
        """
        df = pd.DataFrame({
            'City': ['Buenos Aires'],
            'Country': ['Argentina'],
            'Latitude': [-34.58],
            'Longitude': [-58.66],
            'Timestamp': pd.Timestamp(2002, 3, 3),
        })
        gdf = gpd.GeoDataFrame(
            df,
            geometry=gpd.points_from_xy(df.Longitude, df.Latitude),
        )
        result = serialize_dataset(gdf, "cities")
        assert result["id"] == "cities"
        assert result["format"] == "geoarrow"
        assert "data" in result

    def test_serialize_geodataframe_period_labels(self):
        """Period columns keep the labels pandas displays.

        Arrow stores a monthly period as its integer ordinal, so 2024-01 would
        reach the widget as 648. Missing periods stay null.
        Regression for https://github.com/keplergl/kepler.gl/issues/4658.
        """
        import pyarrow as pa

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
        result = serialize_dataset(gdf, "gdf")
        months = _arrow_column(result, "v")
        quarters = _arrow_column(result, "quarter")
        assert months.to_pylist() == ["2024-01", "2024-02", None]
        assert quarters.to_pylist() == ["2024Q1", None, "2024Q2"]
        assert pa.types.is_string(months.type) or pa.types.is_large_string(months.type)
        assert pa.types.is_string(quarters.type) or pa.types.is_large_string(quarters.type)

    def test_serialize_geodataframe_points_from_xy(self):
        """Test GeoDataFrame created with points_from_xy (from GeoDataFrame.ipynb)."""
        df = pd.DataFrame({
            'City': ['Buenos Aires', 'Brasilia', 'Santiago', 'Bogota', 'Caracas'],
            'Country': ['Argentina', 'Brazil', 'Chile', 'Colombia', 'Venezuela'],
            'Latitude': [-34.58, -15.78, -33.45, 4.60, 10.48],
            'Longitude': [-58.66, -47.91, -70.66, -74.08, -66.86],
        })
        gdf = gpd.GeoDataFrame(
            df,
            geometry=gpd.points_from_xy(df.Longitude, df.Latitude),
        )
        result = serialize_dataset(gdf, "cities")
        assert result["id"] == "cities"
        assert result["format"] == "geoarrow"
        assert "data" in result

    def test_serialize_geodataframe_with_polygons(self):
        """Test GeoDataFrame with Polygon geometries (like zipcode boundaries)."""
        gdf = gpd.GeoDataFrame({
            'ZIP_CODE': ['94107', '94105'],
            'geometry': [
                Polygon([(-122.40, 37.78), (-122.39, 37.78),
                         (-122.39, 37.77), (-122.40, 37.77)]),
                Polygon([(-122.39, 37.79), (-122.38, 37.79),
                         (-122.38, 37.78), (-122.39, 37.78)]),
            ],
        })
        result = serialize_dataset(gdf, "zipcode")
        assert result["id"] == "zipcode"
        assert result["format"] == "geoarrow"
        assert "data" in result

    def test_serialize_geodataframe_with_crs(self):
        """Test GeoDataFrame with explicit CRS."""
        gdf = gpd.GeoDataFrame(
            {"name": ["SF", "LA"]},
            geometry=[Point(-122.4194, 37.7749), Point(-118.2437, 34.0522)],
            crs="EPSG:4326",
        )
        result = serialize_dataset(gdf, "test")
        assert result["format"] == "geoarrow"
        assert "data" in result

    def test_serialize_projected_geodataframe_reprojects_to_lonlat(self):
        """Projected GeoDataFrames are sent as longitude and latitude.

        Regression test for https://github.com/keplergl/kepler.gl/issues/4566.
        The widget decoder does not transform GeoArrow coordinates, and HTML
        export already reprojects to EPSG:4326.
        """
        gdf = gpd.GeoDataFrame(
            {"id": [1]},
            geometry=[Point(-122.4, 37.8)],
            crs="EPSG:4326",
        ).to_crs(3857)
        projected_x = gdf.geometry.iloc[0].x

        result = serialize_dataset(gdf, "data")
        assert result["format"] == "geoarrow"
        # The caller's frame stays in the projected CRS.
        assert gdf.crs.to_epsg() == 3857
        assert gdf.geometry.iloc[0].x == projected_x

        point = _arrow_column(result, "geometry")[0].as_py()
        assert abs(point["x"] - (-122.4)) < 1e-6
        assert abs(point["y"] - 37.8) < 1e-6

    def test_serialize_projected_polygon_reprojects_to_lonlat(self):
        """Polygon rings in a projected CRS are reprojected, not copied through."""
        gdf = gpd.GeoDataFrame(
            {"name": ["A"]},
            geometry=[
                Polygon([(500000, 4649776), (500100, 4649776), (500100, 4649876), (500000, 4649776)]),
            ],
            crs="EPSG:32610",
        )
        result = serialize_dataset(gdf, "utm")
        rings = _arrow_column(result, "geometry")[0].as_py()
        x, y = rings[0][0]["x"], rings[0][0]["y"]
        assert -125 < x < -119
        assert 37 < y < 43

    @pytest.mark.skipif(
        not hasattr(shapely, "has_m") or shapely.geos_version < (3, 12),
        reason="Measured geometries require Shapely 2.1 and GEOS 3.12",
    )
    def test_reproject_measured_geometries(self):
        from shapely.geometry import GeometryCollection

        # EPSG:3857 X for one degree of longitude at the equator.
        x = 111319.49079327357
        line = shapely.from_wkt(f"LINESTRING M (0 0 42, {x} 0 43)")
        point = shapely.from_wkt(f"POINT ZM ({x} 0 123 456)")
        unknown_z = shapely.from_wkt(f"POINT ZM ({x} 0 NaN 789)")
        cases = [point, None, line, GeometryCollection([point]), Point(x, 0), unknown_z]
        frame = gpd.GeoDataFrame(geometry=cases, crs=3857, index=[1, 1, 0, 0, 0, 1])
        column = _arrow_column(serialize_dataset(frame, "mixed"), "geometry")
        result = shapely.from_wkb(column.to_pylist())

        assert list(result[0].coords[0]) == pytest.approx([1, 0, 123, 456])
        assert result[1] is None
        assert list(result[2].coords[0]) == pytest.approx([0, 0, 42])
        assert list(result[2].coords[1]) == pytest.approx([1, 0, 43])
        assert list(result[3].geoms[0].coords[0]) == pytest.approx([1, 0, 123, 456])
        assert list(result[4].coords[0]) == pytest.approx([1, 0])
        assert result[5].coords[0] == pytest.approx([1, 0, float("nan"), 789], nan_ok=True)
        assert frame.geometry.iloc[0].coords[0] == (x, 0, 123, 456)

    def test_serialize_projected_geodataframe_without_epsg_code(self):
        """A CRS with no EPSG code is still reprojected to longitude and latitude."""
        crs = "+proj=merc +lon_0=10 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"
        gdf = gpd.GeoDataFrame(
            {"id": [1]},
            geometry=[Point(-122.4, 37.8)],
            crs="EPSG:4326",
        ).to_crs(crs)
        assert gdf.crs.to_epsg() is None

        result = serialize_dataset(gdf, "data")
        point = _arrow_column(result, "geometry")[0].as_py()
        assert abs(point["x"] - (-122.4)) < 1e-6
        assert abs(point["y"] - 37.8) < 1e-6

    def test_serialize_geodataframe_4326_keeps_coordinates(self):
        """EPSG:4326 coordinates are encoded unchanged."""
        gdf = gpd.GeoDataFrame(
            {"name": ["SF"]},
            geometry=[Point(-122.4194, 37.7749)],
            crs="EPSG:4326",
        )
        result = serialize_dataset(gdf, "sf")
        point = _arrow_column(result, "geometry")[0].as_py()
        assert point["x"] == -122.4194
        assert point["y"] == 37.7749

    def test_serialize_geodataframe_without_crs_keeps_coordinates(self):
        """A GeoDataFrame with no CRS is not reprojected."""
        gdf = gpd.GeoDataFrame(
            {"name": ["A"]},
            geometry=[Point(-122.4, 37.8)],
        )
        assert gdf.crs is None
        result = serialize_dataset(gdf, "data")
        point = _arrow_column(result, "geometry")[0].as_py()
        assert point["x"] == -122.4
        assert point["y"] == 37.8

    def test_serialize_empty_geodataframe(self):
        """Test that an empty GeoDataFrame serializes without error."""
        gdf = gpd.GeoDataFrame(
            {"name": pd.Series([], dtype="str")},
            geometry=gpd.GeoSeries([], crs="EPSG:4326"),
        )
        result = serialize_dataset(gdf, "empty")
        assert result["id"] == "empty"
        assert result["format"] == "geoarrow"
        assert "data" in result

    def test_serialize_all_null_geometry_geodataframe(self):
        """Test that a GeoDataFrame with all-null geometries serializes without error."""
        gdf = gpd.GeoDataFrame(
            {"name": ["a", "b"]},
            geometry=[None, None],
        )
        result = serialize_dataset(gdf, "nulls")
        assert result["id"] == "nulls"
        assert result["format"] == "geoarrow"
        assert "data" in result

    def test_serialize_geodataframe_multiple_geometry_columns(self):
        """GeoDataFrame with multiple geometry columns must not raise.

        Regression test for the serialization error reported in
        https://github.com/keplergl/kepler.gl/issues/2283 — when a GeoDataFrame
        has more than one geometry-typed column, pa.array() would fail on the
        non-active geometry columns.  The active geometry column is encoded as
        GeoArrow; secondary ones are converted to WKT strings.
        """
        import base64
        import pyarrow as pa

        gdf = gpd.GeoDataFrame(
            {"name": ["SF", "LA"], "value": [1, 2]},
            geometry=[Point(-122.4194, 37.7749), Point(-118.2437, 34.0522)],
            crs="EPSG:4326",
        )
        # buffer() on a geographic CRS gives imprecise results — acceptable here
        # since we only care about serialization, not geometric accuracy.
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            gdf["buffer"] = gdf.geometry.buffer(0.01)

        result = serialize_dataset(gdf, "multi_geom")
        assert result["id"] == "multi_geom"
        assert result["format"] == "geoarrow"

        # Decode the Arrow table and verify all columns survived
        arrow_bytes = base64.b64decode(result["data"])
        table = pa.ipc.open_stream(arrow_bytes).read_all()
        assert "name" in table.column_names
        assert "value" in table.column_names
        assert "geometry" in table.column_names
        assert "buffer" in table.column_names
        assert table.num_rows == 2

        # The secondary geometry column must be WKT strings, not raw geometry objects
        buffer_col = table.column("buffer")
        assert pa.types.is_string(buffer_col.type) or pa.types.is_large_string(buffer_col.type), (
            f"Expected secondary geometry column to be WKT string, got {buffer_col.type}"
        )
        assert buffer_col[0].as_py().startswith("POLYGON")

    def test_serialize_geodataframe_non_default_active_geometry(self):
        """Active geometry column with non-default name is encoded as GeoArrow.

        When a GeoDataFrame has two geometry columns and the active one is
        not named 'geometry', the active column must still be GeoArrow-encoded
        and the other must be WKT.
        """
        import base64
        import pyarrow as pa

        gdf = gpd.GeoDataFrame(
            {"name": ["A", "B"]},
            geometry=[Point(0, 0), Point(1, 1)],
        )
        gdf["secondary"] = gdf.geometry.buffer(0.1)
        # Switch the active geometry to the buffered column
        gdf = gdf.set_geometry("secondary")

        result = serialize_dataset(gdf, "swapped")
        assert result["format"] == "geoarrow"

        arrow_bytes = base64.b64decode(result["data"])
        table = pa.ipc.open_stream(arrow_bytes).read_all()
        assert "geometry" in table.column_names
        assert "secondary" in table.column_names

        # Original (now non-active) column must be WKT
        orig_col = table.column("geometry")
        assert pa.types.is_string(orig_col.type) or pa.types.is_large_string(orig_col.type)

    def test_serialize_geodataframe_null_secondary_geometry(self):
        """A secondary geometry column that is all-null serializes as WKT nulls."""
        import base64
        import pyarrow as pa

        gdf = gpd.GeoDataFrame(
            {"name": ["A", "B"]},
            geometry=[Point(0, 0), Point(1, 1)],
        )
        gdf["empty_geom"] = gpd.GeoSeries([None, None])

        result = serialize_dataset(gdf, "null_secondary")
        assert result["format"] == "geoarrow"

        arrow_bytes = base64.b64decode(result["data"])
        table = pa.ipc.open_stream(arrow_bytes).read_all()
        assert "empty_geom" in table.column_names
        assert table.num_rows == 2

    def _geometry_wkb(self, gdf, name="data"):
        result = serialize_dataset(gdf, name)
        assert result["id"] == name
        assert result["format"] == "geoarrow"
        column = _arrow_column(result, gdf.geometry.name)
        assert column.type.extension_name == "geoarrow.wkb"
        return [wkb.loads(value) if value is not None else None for value in column.to_pylist()]

    def test_serialize_geodataframe_geometry_collection(self):
        """GeometryCollection columns serialize as GeoArrow WKB.

        geoarrow-c rejects the geoarrow.geometrycollection extension, so the
        column is stored as well-known binary, which the widget can decode.
        https://github.com/keplergl/kepler.gl/issues/4567
        """
        collection = GeometryCollection([Point(0, 0), LineString([(0, 0), (1, 1)])])
        gdf = gpd.GeoDataFrame({"id": [1]}, geometry=[collection], crs="EPSG:4326")
        assert self._geometry_wkb(gdf) == [collection]

    def test_serialize_geodataframe_geometry_collection_null_and_empty(self):
        """Null and empty collections stay in the column as WKB nulls and empty collections."""
        empty = GeometryCollection([])
        gdf = gpd.GeoDataFrame(geometry=[empty, None])
        assert self._geometry_wkb(gdf) == [empty, None]

    def test_serialize_geodataframe_nested_and_z_geometry_collection(self):
        """Nested collections and Z coordinates survive the WKB fallback."""
        nested = GeometryCollection([
            Point(1, 2),
            GeometryCollection([
                LineString([(3, 4), (5, 6)]),
                GeometryCollection([]),
            ]),
        ])
        with_z = GeometryCollection([
            Point(0, 0, 1),
            LineString([(0, 0, 1), (1, 1, 2)]),
        ])
        gdf = gpd.GeoDataFrame(geometry=[nested, with_z])
        assert self._geometry_wkb(gdf) == [nested, with_z]

    def test_serialize_geodataframe_mixed_geometry_collection(self):
        """A column mixing a collection with another geometry type is WKB too."""
        point = Point(1, 2)
        collection = GeometryCollection([Point(0, 0)])
        gdf = gpd.GeoDataFrame({"id": [1, 2]}, geometry=[point, collection])
        assert self._geometry_wkb(gdf) == [point, collection]

    def test_serialize_geodataframe_points_stay_native_geoarrow(self):
        """Point columns keep the native GeoArrow encoding."""
        gdf = gpd.GeoDataFrame(geometry=[Point(0, 0), Point(1, 1)])
        result = serialize_dataset(gdf, "points")
        assert _arrow_column(result, "geometry").type.extension_name == "geoarrow.point"

    def test_serialize_geodataframe_intervals_keep_closure(self):
        """Interval attributes keep the open and closed endpoints pandas displays.

        Arrow stores a pandas interval as a struct of ``left`` and ``right``.
        The widget loader reads that struct, so ``(0, 10]`` and ``[0, 10)``
        would arrive as the same object. Send the display label instead.
        Regression for https://github.com/keplergl/kepler.gl/issues/4657.
        """
        dates = pd.to_datetime(["2024-01-01", "2024-02-01", "2024-03-01"])
        gdf = gpd.GeoDataFrame({
            "cut": pd.Series(pd.cut([15, float("nan")], bins=[0, 10, 20])),
            "native": pd.Series(pd.arrays.IntervalArray([
                pd.Interval(0, 1, closed="left"),
                None,
            ])),
            "obj": pd.Series([
                pd.Interval(2, 3, closed="neither"),
                "keep",
            ], dtype=object),
            "closed": pd.Series([pd.Interval(0, 10, closed="both"), None], dtype=object),
            "month": pd.Series(pd.cut(pd.to_datetime(["2024-01-15", None]), dates)),
            "nested": pd.Series([[pd.Interval(0, 10), pd.NA], None], dtype=object),
        }, geometry=[Point(0, 0), Point(1, 1)], crs=4326)
        result = serialize_dataset(gdf, "gdf")

        assert result["format"] == "geoarrow"
        assert _arrow_column(result, "cut").to_pylist() == ["(10, 20]", None]
        assert _arrow_column(result, "native").to_pylist() == ["[0.0, 1.0)", None]
        assert _arrow_column(result, "obj").to_pylist() == ["(2, 3)", "keep"]
        assert _arrow_column(result, "closed").to_pylist() == ["[0, 10]", None]
        assert _arrow_column(result, "month").to_pylist() == [
            "(2024-01-01 00:00:00, 2024-02-01 00:00:00]",
            None,
        ]
        assert _arrow_column(result, "nested").to_pylist() == [["(0, 10]", None], None]
        for name in ("cut", "native", "obj", "closed", "month"):
            assert pa.types.is_string(_arrow_column(result, name).type)
        assert _arrow_column(result, "geometry")[0].as_py() == {"x": 0.0, "y": 0.0}

        empty = gpd.GeoDataFrame(
            {"range": pd.Series([], dtype="interval")},
            geometry=gpd.GeoSeries([], crs=4326),
        )
        column = _arrow_column(serialize_dataset(empty, "empty"), "range")
        assert column.to_pylist() == []
        assert pa.types.is_string(column.type)

    def test_nested_interval_preserves_sibling_arrow_types(self):
        when = pd.Timestamp("2024-01-01 12:34:56")
        amount = Decimal("123.45")
        rows = [
            {"bins": [pd.Interval(0, 10)], "when": when, "amount": amount},
            {"bins": [None], "when": when, "amount": amount},
        ]
        gdf = gpd.GeoDataFrame({"details": rows}, geometry=[Point(0, 0), Point(1, 1)])
        column = _arrow_column(serialize_dataset(gdf, "gdf"), "details")

        assert pa.types.is_timestamp(column.type.field("when").type)
        assert pa.types.is_decimal(column.type.field("amount").type)
        assert column.to_pylist() == [
            {"bins": ["(0, 10]"], "when": when, "amount": amount},
            {"bins": [None], "when": when, "amount": amount},
        ]


class TestGeoJSONSerialization:
    """Tests for GeoJSON serialization (from GeoJSON.ipynb)."""

    def test_serialize_geojson_dict(self):
        """Test GeoJSON as dict."""
        geojson = {"type": "FeatureCollection", "features": []}
        result = serialize_dataset(geojson, "test")
        assert result["format"] == "geojson"
        assert result["data"] == geojson

    def test_serialize_geojson_feature_collection(self):
        """Test GeoJSON FeatureCollection with features."""
        geojson = {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [-122.4, 37.8]},
                    "properties": {"name": "San Francisco"},
                },
                {
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [-118.2, 34.0]},
                    "properties": {"name": "Los Angeles"},
                },
            ],
        }
        result = serialize_dataset(geojson, "geojson")
        assert result["id"] == "geojson"
        assert result["format"] == "geojson"
        assert result["data"]["type"] == "FeatureCollection"
        assert len(result["data"]["features"]) == 2

    def test_serialize_geojson_string(self):
        """Test GeoJSON as string (from GeoJSON.ipynb - reading from file)."""
        geojson_str = json.dumps({
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [-122.4, 37.8]},
                    "properties": {"name": "Test"},
                },
            ],
        })
        result = serialize_dataset(geojson_str, "geojson")
        assert result["id"] == "geojson"
        assert result["format"] == "geojson"
        assert result["data"]["type"] == "FeatureCollection"

    def test_serialize_geojson_polygon(self):
        """Test GeoJSON with Polygon geometry."""
        geojson = {
            "type": "Feature",
            "geometry": {
                "type": "Polygon",
                "coordinates": [[
                    [-122.4, 37.8], [-122.3, 37.8],
                    [-122.3, 37.7], [-122.4, 37.7], [-122.4, 37.8],
                ]],
            },
            "properties": {"name": "Test Area"},
        }
        result = serialize_dataset(geojson, "polygon")
        assert result["format"] == "geojson"


class TestCSVSerialization:
    """Tests for CSV string serialization."""

    def test_serialize_csv(self):
        csv_data = "lat,lng\n37.7749,-122.4194"
        result = serialize_dataset(csv_data, "test")
        assert result["format"] == "csv"
        assert result["data"] == csv_data

    def test_serialize_csv_multirow(self):
        """Test CSV with multiple rows."""
        csv_data = "City,Latitude,Longitude\nSF,37.77,-122.42\nLA,34.05,-118.24"
        result = serialize_dataset(csv_data, "cities")
        assert result["id"] == "cities"
        assert result["format"] == "csv"
        assert result["data"] == csv_data


class TestArrowSerialization:
    """Tests for Arrow IPC serialization of DataFrames."""

    def test_serialize_dataframe_arrow(self, sample_df):
        """Test basic DataFrame Arrow serialization."""
        result = serialize_dataset(sample_df, "test", use_arrow=True)
        assert result["id"] == "test"
        assert result["format"] == "arrow"
        assert isinstance(result["data"], str)

    def test_serialize_dataframe_arrow_roundtrip(self, sample_df):
        """Test that Arrow-serialized data can be deserialized back."""
        import base64
        import pyarrow as pa

        result = serialize_dataset(sample_df, "test", use_arrow=True)
        arrow_bytes = base64.b64decode(result["data"])
        reader = pa.ipc.open_stream(arrow_bytes)
        table = reader.read_all()
        assert table.num_rows == len(sample_df)
        assert table.num_columns == len(sample_df.columns)
        assert set(table.column_names) == set(sample_df.columns)

    def test_serialize_dataframe_arrow_preserves_types(self):
        """Test that Arrow serialization preserves numeric types accurately."""
        import base64
        import pyarrow as pa

        df = pd.DataFrame({
            'int_col': [1, 2, 3],
            'float_col': [1.1, 2.2, 3.3],
            'str_col': ['a', 'b', 'c'],
            'bool_col': [True, False, True],
        })
        result = serialize_dataset(df, "typed", use_arrow=True)
        assert result["format"] == "arrow"

        arrow_bytes = base64.b64decode(result["data"])
        table = pa.ipc.open_stream(arrow_bytes).read_all()
        assert table.column('int_col').to_pylist() == [1, 2, 3]
        assert table.column('float_col').to_pylist() == pytest.approx([1.1, 2.2, 3.3])
        assert table.column('str_col').to_pylist() == ['a', 'b', 'c']
        assert table.column('bool_col').to_pylist() == [True, False, True]

    def test_serialize_dataframe_arrow_with_cities(self):
        """Test Arrow serialization with city data (parallel to JSON test)."""
        import base64
        import pyarrow as pa

        df = pd.DataFrame({
            'City': ['Buenos Aires', 'Brasilia', 'Santiago', 'Bogota', 'Caracas'],
            'Country': ['Argentina', 'Brazil', 'Chile', 'Colombia', 'Venezuela'],
            'Latitude': [-34.58, -15.78, -33.45, 4.60, 10.48],
            'Longitude': [-58.66, -47.91, -70.66, -74.08, -66.86],
        })
        result = serialize_dataset(df, "cities", use_arrow=True)
        assert result["format"] == "arrow"

        arrow_bytes = base64.b64decode(result["data"])
        table = pa.ipc.open_stream(arrow_bytes).read_all()
        assert table.num_rows == 5
        assert 'City' in table.column_names
        assert 'Latitude' in table.column_names
        assert table.column('City').to_pylist()[0] == 'Buenos Aires'

    def test_serialize_dataframe_arrow_empty(self):
        """Test Arrow serialization of empty DataFrame."""
        import base64
        import pyarrow as pa

        df = pd.DataFrame({'col1': pd.Series([], dtype='float64'), 'col2': pd.Series([], dtype='str')})
        result = serialize_dataset(df, "empty", use_arrow=True)
        assert result["format"] == "arrow"

        arrow_bytes = base64.b64decode(result["data"])
        table = pa.ipc.open_stream(arrow_bytes).read_all()
        assert table.num_rows == 0
        assert set(table.column_names) == {'col1', 'col2'}

    def test_serialize_dataframe_arrow_default_off(self, sample_df):
        """Test that use_arrow=False (default) still produces JSON format."""
        result = serialize_dataset(sample_df, "test", use_arrow=False)
        assert result["format"] == "df"
        assert "columns" in result["data"]
        assert "data" in result["data"]

    def test_serialize_geodataframe_ignores_use_arrow(self, sample_gdf):
        """Test that GeoDataFrame always uses geoarrow regardless of use_arrow flag."""
        result = serialize_dataset(sample_gdf, "test", use_arrow=True)
        assert result["format"] == "geoarrow"

    def test_serialize_pyarrow_table(self):
        """A PyArrow table is sent as base64 Arrow IPC, even when use_arrow is off."""
        import base64
        import pyarrow as pa

        table = pa.table({"id": [1, 2], "lat": [42.5, 43.0], "lng": [-83.0, -84.0]})
        for use_arrow in (True, False):
            result = serialize_dataset(table, "cities", use_arrow=use_arrow)
            assert result["id"] == "cities"
            assert result["format"] == "arrow"
            decoded = pa.ipc.open_stream(base64.b64decode(result["data"])).read_all()
            assert decoded.column("id").to_pylist() == [1, 2]
            assert decoded.column("lat").to_pylist() == pytest.approx([42.5, 43.0])
            assert decoded.column("lng").to_pylist() == pytest.approx([-83.0, -84.0])

    def test_serialize_pyarrow_table_empty(self):
        """An empty PyArrow table is still a valid Arrow payload."""
        import base64
        import pyarrow as pa

        table = pa.table({"id": pa.array([], type=pa.int64())})
        result = serialize_dataset(table, "empty", use_arrow=True)
        assert result["format"] == "arrow"
        decoded = pa.ipc.open_stream(base64.b64decode(result["data"])).read_all()
        assert decoded.num_rows == 0
        assert decoded.column_names == ["id"]

    @pytest.mark.parametrize(
        "wkt, extension_name, coordinates",
        [
            ("POINT (-83.026753 42.513481)", "geoarrow.point", [{"x": -83.026753, "y": 42.513481}]),
            (
                "LINESTRING (-83.0 42.5, -83.1 42.6)",
                "geoarrow.linestring",
                [[{"x": -83.0, "y": 42.5}, {"x": -83.1, "y": 42.6}]],
            ),
        ],
    )
    def test_serialize_pyarrow_geoarrow_table(self, wkt, extension_name, coordinates):
        """GeoArrow columns keep their extension metadata in the IPC payload."""
        import base64
        import pyarrow as pa
        import geoarrow.pyarrow as ga

        table = pa.Table.from_arrays(
            [pa.array([1], type=pa.int64()), ga.as_geoarrow([wkt])],
            ["id", "geometry"],
        )
        result = serialize_dataset(table, "test", use_arrow=True)
        assert result["id"] == "test"
        assert result["format"] == "geoarrow"

        ipc = base64.b64decode(result["data"])
        assert b"ARROW:extension:name" in ipc
        assert extension_name.encode("utf-8") in ipc
        decoded = pa.ipc.open_stream(ipc).read_all()
        assert decoded.column("id").to_pylist() == [1]
        assert decoded.schema.field("geometry").type.extension_name == extension_name
        assert decoded.column("geometry").to_pylist() == coordinates

    def test_serialize_pyarrow_geoarrow_metadata_without_extension_type(self):
        """Field metadata alone preserves a WKB point as GeoArrow."""
        import base64
        import pyarrow as pa

        geometry = pa.field(
            "geometry",
            pa.binary(),
            metadata={b"ARROW:extension:name": b"geoarrow.wkb"},
        )
        point_wkb = Point(1, 2).wkb
        table = pa.Table.from_arrays(
            [pa.array([point_wkb])],
            schema=pa.schema([geometry]),
        )
        result = serialize_dataset(table, "wkb", use_arrow=False)
        assert result["format"] == "geoarrow"
        decoded = pa.ipc.open_stream(base64.b64decode(result["data"])).read_all()
        assert decoded.column("geometry").cast(pa.binary()).to_pylist() == [point_wkb]

    def test_serialize_projected_geoarrow_table_reprojects_to_lonlat(self):
        """Projected GeoArrow tables are sent as longitude and latitude.

        Regression test for https://github.com/keplergl/kepler.gl/issues/4592.
        The widget decoder does not transform GeoArrow coordinates.
        """
        import geoarrow.pyarrow as ga

        series = gpd.GeoSeries([Point(-122.4, 37.8), None], crs=4326).to_crs(3857)
        native = ga.as_geoarrow(series)
        geometry = pa.chunked_array([native.slice(0, 1), native.slice(1, 1)])
        table = pa.table({
            "id": pa.array([1, 2], type=pa.int64()),
            "note": ["sf", None],
            "geometry": geometry,
        })
        projected = geometry.to_pylist()

        result = serialize_dataset(table, "projected")
        assert result["format"] == "geoarrow"
        assert table.column("geometry").to_pylist() == projected
        assert table.column("geometry").type.crs.to_json_dict()["id"]["code"] == 3857

        column = _arrow_column(result, "geometry")
        point = column[0].as_py()
        assert abs(point["x"] - (-122.4)) < 1e-6
        assert abs(point["y"] - 37.8) < 1e-6
        assert column[1].as_py() is None
        assert _arrow_column(result, "id").to_pylist() == [1, 2]
        assert _arrow_column(result, "note").to_pylist() == ["sf", None]
        assert "3857" not in repr(column.type.crs)

    def test_serialize_projected_geoarrow_polygon_and_custom_crs(self):
        """Projected polygons and CRS values without an EPSG code are reprojected."""
        import geoarrow.pyarrow as ga

        polygon = gpd.GeoSeries(
            [Polygon([(500000, 4649776), (500100, 4649776), (500100, 4649876), (500000, 4649776)])],
            crs=32610,
        )
        utm = serialize_dataset(pa.table({"geometry": ga.as_geoarrow(polygon)}), "utm")
        ring = _arrow_column(utm, "geometry")[0].as_py()[0]
        assert -125 < ring[0]["x"] < -119
        assert 37 < ring[0]["y"] < 43

        crs = "+proj=merc +lon_0=10 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"
        mercator = gpd.GeoSeries([Point(-122.4, 37.8)], crs=4326).to_crs(crs)
        assert mercator.crs.to_epsg() is None
        result = serialize_dataset(pa.table({"geometry": ga.as_geoarrow(mercator)}), "mercator")
        point = _arrow_column(result, "geometry")[0].as_py()
        assert abs(point["x"] - (-122.4)) < 1e-6
        assert abs(point["y"] - 37.8) < 1e-6

    def test_serialize_geoarrow_lonlat_tables_keep_coordinates(self):
        """EPSG:4326, OGC:CRS84, and an omitted CRS are not reprojected."""
        import geoarrow.pyarrow as ga

        geographic = ga.as_geoarrow(gpd.GeoSeries([Point(-122.4194, 37.7749)], crs=4326))
        result = serialize_dataset(pa.table({"geometry": geographic}), "sf")
        point = _arrow_column(result, "geometry")[0].as_py()
        assert point == {"x": -122.4194, "y": 37.7749}

        crs84 = ga.with_crs(ga.as_geoarrow(["POINT (-122.4 37.8)"]), ga.OGC_CRS84)
        result = serialize_dataset(pa.table({"geometry": crs84}), "crs84")
        assert _arrow_column(result, "geometry")[0].as_py() == {"x": -122.4, "y": 37.8}

        unspecified = ga.as_geoarrow(["POINT (-122.4 37.8)"])
        result = serialize_dataset(pa.table({"geometry": unspecified}), "plain")
        assert _arrow_column(result, "geometry")[0].as_py() == {"x": -122.4, "y": 37.8}

    def test_serialize_projected_geoarrow_wkb_metadata_reprojects(self):
        """Field metadata is enough to find and reproject a projected WKB column."""
        import geoarrow.pyarrow as ga

        series = gpd.GeoSeries([Point(-122.4, 37.8)], crs=4326).to_crs(3857)
        wkb_array = ga.as_wkb(series)
        field = pa.field(
            "geometry",
            wkb_array.storage.type,
            nullable=False,
            metadata={
                b"description": b"survey station",
                b"ARROW:extension:name": b"geoarrow.wkb",
                b"ARROW:extension:metadata": wkb_array.type.__arrow_ext_serialize__(),
            },
        )
        table = pa.Table.from_arrays([wkb_array.storage], schema=pa.schema([field]))
        result = serialize_dataset(table, "wkb")
        decoded = pa.ipc.open_stream(base64.b64decode(result["data"])).read_all()
        field = decoded.schema.field("geometry")
        assert field.metadata == {b"description": b"survey station"}
        assert not field.nullable
        point = shapely.from_wkb(decoded.column("geometry")[0].as_py())
        assert point.coords[0] == pytest.approx((-122.4, 37.8), abs=1e-6, rel=0)
        assert table.column("geometry").cast(pa.binary())[0].as_py() == wkb_array.storage[0].as_py()

    def test_serialize_projected_wkb_preserves_mixed_geometry_types(self):
        import geoarrow.pyarrow as ga

        shapes = ga.as_wkb(["POINT (111319.49079327357 0)", "MULTIPOINT ((0 0))", None])
        table = pa.table({"geometry": ga.with_crs(shapes, "EPSG:3857")})
        column = _arrow_column(serialize_dataset(table, "mixed"), "geometry")
        point, multi, missing = shapely.from_wkb(column.to_pylist())
        assert point.geom_type == "Point"
        assert point.coords[0] == pytest.approx((1, 0))
        assert multi.geom_type == "MultiPoint"
        assert multi.geoms[0].coords[0] == (0, 0)
        assert missing is None

    def test_serialize_projected_geoarrow_metadata_without_wkb_is_rejected(self):
        """Projected native GeoArrow storage without an extension type is rejected."""
        import geoarrow.pyarrow as ga

        series = gpd.GeoSeries([Point(-122.4, 37.8)], crs=4326).to_crs(3857)
        native = ga.as_geoarrow(series)
        field = pa.field(
            "geometry",
            native.storage.type,
            metadata={
                b"ARROW:extension:name": b"geoarrow.point",
                b"ARROW:extension:metadata": native.type.__arrow_ext_serialize__(),
            },
        )
        table = pa.Table.from_arrays([native.storage], schema=pa.schema([field]))
        with pytest.raises(ValueError, match="could not be reprojected"):
            serialize_dataset(table, "native")
        assert table.column("geometry").to_pylist() == native.storage.to_pylist()

    @pytest.mark.parametrize("metadata", [b'{"crs":', b"\xff", b"[]", b"null"])
    def test_serialize_malformed_geoarrow_metadata_is_rejected(self, metadata):
        field = pa.field("track", pa.binary(), metadata={
            b"ARROW:extension:name": b"geoarrow.wkb",
            b"ARROW:extension:metadata": metadata,
        })
        point = Point(111319, 0).wkb
        table = pa.Table.from_arrays([pa.array([point])], schema=pa.schema([field]))
        with pytest.raises(ValueError, match="Column 'track'.*metadata"):
            serialize_dataset(table, "bad")
        assert table.column("track").to_pylist() == [point]

    def test_serialize_unreadable_geoarrow_crs_is_rejected(self):
        """A GeoArrow CRS that pyproj cannot use fails before the table is sent."""
        import geoarrow.pyarrow as ga

        geometry = ga.with_crs(ga.as_geoarrow(["POINT (1 2)"]), "not-a-crs")
        table = pa.table({"geometry": geometry})
        with pytest.raises(ValueError, match="could not be reprojected"):
            serialize_dataset(table, "bad")
        assert table.column("geometry").to_pylist() == geometry.to_pylist()

    def test_serialize_empty_projected_geoarrow_table(self):
        """An empty projected column is reprojected instead of keeping the old CRS."""
        import geoarrow.pyarrow as ga

        projected = ga.as_geoarrow(gpd.GeoSeries([Point(0, 0)], crs=3857)).slice(0, 0)
        result = serialize_dataset(pa.table({"geometry": projected}), "empty")
        column = _arrow_column(result, "geometry")
        assert len(column) == 0
        crs = getattr(column.type, "crs", None)
        assert crs is None or "3857" not in repr(crs)

    def test_serialize_projected_geoarrow_geometry_collection(self):
        """A projected geometry collection stored as WKB is reprojected."""
        import geoarrow.pyarrow as ga

        easting = 111319.49079327357
        collection = GeometryCollection([
            Point(easting, 0),
            LineString([(0, 0), (easting, 0)]),
        ])
        geometry = ga.as_wkb(gpd.GeoSeries([collection, None], crs=3857))
        result = serialize_dataset(pa.table({"geometry": geometry}), "collections")
        column = _arrow_column(result, "geometry")
        decoded = shapely.from_wkb(column[0].as_py())
        assert decoded.geoms[0].x == pytest.approx(1)
        assert decoded.geoms[0].y == pytest.approx(0)
        start, end = decoded.geoms[1].coords
        assert start == pytest.approx((0, 0))
        assert end[0] == pytest.approx(1)
        assert end[1] == pytest.approx(0)
        assert column[1].as_py() is None

    def test_projected_measures_require_geos_support(self, monkeypatch):
        import geoarrow.pyarrow as ga

        table = pa.table({"track": ga.with_crs(ga.as_wkb(["POINT M (1 2 3)"]), "EPSG:3857")})
        monkeypatch.setattr(shapely, "geos_version", (3, 11, 0), raising=False)
        with pytest.raises(ValueError, match="Column 'track'.*Measured coordinates require"):
            serialize_dataset(table, "measured")

    @pytest.mark.skipif(
        not hasattr(shapely, "has_m") or shapely.geos_version < (3, 12),
        reason="Measured geometries require Shapely 2.1 and GEOS 3.12",
    )
    @pytest.mark.parametrize("layout, first, second", [
        ("M", (0, 0, 42), (1, 0, 43)),
        ("ZM", (0, 0, 8, 42), (1, 0, 9, 43)),
    ])
    def test_serialize_projected_geoarrow_measured_linestring(self, layout, first, second):
        import geoarrow.pyarrow as ga

        start = " ".join(map(str, first))
        end = " ".join(map(str, (111319.49079327357, *second[1:])))
        geometry = ga.with_crs(ga.as_geoarrow([f"LINESTRING {layout} ({start}, {end})"]), "EPSG:3857")
        column = _arrow_column(serialize_dataset(pa.table({"track": geometry}), "measured"), "track")
        line = shapely.from_wkb(ga.as_wkb(column)[0].as_py())
        assert line.has_m
        assert line.coords[0] == pytest.approx(first)
        assert line.coords[1] == pytest.approx(second)


class TestEdgeCases:
    """Tests for edge cases and error handling."""

    def test_serialize_unsupported_type(self):
        """Test that unsupported types raise ValueError."""
        with pytest.raises(ValueError, match="Unsupported data type"):
            serialize_dataset([1, 2, 3], "test")

    def test_serialize_empty_dataframe(self):
        """Test serializing empty DataFrame."""
        df = pd.DataFrame({'col1': [], 'col2': []})
        result = serialize_dataset(df, "empty")
        assert result["format"] == "df"
        assert result["data"]["columns"] == ['col1', 'col2']
        assert result["data"]["data"] == []

    def test_serialize_single_row_dataframe(self):
        """Test serializing single-row DataFrame."""
        df = pd.DataFrame({'lat': [37.77], 'lng': [-122.42]})
        result = serialize_dataset(df, "single")
        assert result["format"] == "df"
        assert len(result["data"]["data"]) == 1

    def test_serialize_dataframe_with_various_dtypes(self):
        """Test DataFrame with various data types."""
        df = pd.DataFrame({
            'int_col': [1, 2, 3],
            'float_col': [1.1, 2.2, 3.3],
            'str_col': ['a', 'b', 'c'],
            'bool_col': [True, False, True],
        })
        result = serialize_dataset(df, "mixed")
        assert result["format"] == "df"
        assert len(result["data"]["columns"]) == 4

    def test_serialize_dataframe_preserves_int64_beside_float(self):
        """Integer columns stay exact when another column is float.

        DataFrame.values promotes mixed numeric columns to float64 and rounds
        integers outside the 53-bit mantissa. Regression for
        https://github.com/keplergl/kepler.gl/issues/4565.
        """
        import json

        big = 9007199254740993  # 2**53 + 1
        negative = -big
        df = pd.DataFrame({
            'id': [big, negative, 7],
            'lat': [37.8, 37.9, 0.0],
        })
        result = serialize_dataset(df, "data")
        rows = result["data"]["data"]
        assert rows == [[big, 37.8], [negative, 37.9], [7, 0.0]]
        assert all(isinstance(row[0], int) for row in rows)

        missing = pd.DataFrame({
            'id': pd.Series([big, pd.NA], dtype='Int64'),
            'lat': [37.8, float('nan')],
        })
        missing_rows = serialize_dataset(missing, "missing")["data"]["data"]
        assert missing_rows == [[big, 37.8], [None, None]]

        encoded = json.dumps({"rows": rows, "missing": missing_rows}, allow_nan=False)
        assert str(big) in encoded
        assert "9007199254740992" not in encoded

    def test_serialize_nanosecond_durations(self):
        df = pd.DataFrame({'elapsed': pd.Series([17, pd.NaT], dtype='timedelta64[ns]')})
        rows = serialize_dataset(df, "durations")["data"]["data"]
        assert json.loads(json.dumps(rows, allow_nan=False)) == [[17], [None]]

    def test_serialize_timedelta_and_period_for_jupyter(self):
        """Durations and periods must survive Jupyter's message packer.

        Every resolution is an integer nanosecond count, including a one-day
        timedelta that pandas stores as microseconds. Periods use their label.
        A duration that cannot be expressed in nanoseconds keeps pandas' text.
        Regression for https://github.com/keplergl/kepler.gl/issues/4599.
        """
        import datetime

        import numpy as np
        from jupyter_client.session import json_packer

        one_day = 86_400_000_000_000
        frame = pd.DataFrame({
            'duration': pd.to_timedelta(['1 day']),
            'month': pd.period_range('2024-01', periods=1, freq='M'),
        })
        payload = serialize_dataset(frame, "data")
        assert payload["data"]["data"] == [[one_day, "2024-01"]]
        json_packer(payload)

        mixed = pd.DataFrame({
            'duration': pd.to_timedelta(['1 day', '-1 days +12:30:00.5', None]),
            'elapsed': pd.Series([17, pd.NaT, pd.Timedelta(0)], dtype='timedelta64[ns]'),
            'month': pd.Series([
                pd.Period('2024-01', freq='M'),
                pd.NaT,
                pd.Period('2024Q1', freq='Q-DEC'),
            ]),
            'lat': [1.5, float('nan'), 3.0],
        })
        rows = serialize_dataset(mixed, "mixed")["data"]["data"]
        assert rows == [
            [one_day, 17, "2024-01", 1.5],
            [-41_399_500_000_000, None, None, None],
            [None, 0, "2024Q1", 3.0],
        ]
        assert all(isinstance(row[0], (int, type(None))) for row in rows)
        json_packer({"rows": rows})

        objects = pd.DataFrame({
            'duration': pd.Series([
                datetime.timedelta(days=1), pd.Timedelta(nanoseconds=17), None,
                datetime.timedelta.max, np.timedelta64(2, 'M'), np.timedelta64(12, 'ps'),
            ], dtype=object),
        })
        object_rows = serialize_dataset(objects, "objects")["data"]["data"]
        assert object_rows == [
            [one_day], [17], [None], [str(datetime.timedelta.max)], ["2 months"], ["12 picoseconds"],
        ]
        json_packer({"rows": object_rows})

        huge = pd.Series([2**62], dtype="timedelta64[s]")
        huge_rows = serialize_dataset(pd.DataFrame({"duration": huge}), "huge")["data"]["data"]
        assert huge_rows == [["53375995583650 days 07:45:04"]]
        json_packer({"rows": huge_rows})

    @pytest.mark.parametrize("dtype", [None, "category", "duration[us][pyarrow]"])
    def test_serialize_duration_extension_columns(self, dtype):
        from jupyter_client.session import json_packer

        duration = pd.to_timedelta(["1 day", None])
        if dtype is not None:
            duration = pd.Series(duration, dtype=dtype)
        rows = serialize_dataset(pd.DataFrame({"duration": duration}), "data")["data"]["data"]
        assert rows == [[86_400_000_000_000], [None]]
        json_packer({"rows": rows})

    def test_serialize_interval_categories_for_jupyter(self):
        """Interval bins must survive Jupyter's message packer.

        ``pd.cut`` stores bins as ``pandas.Interval`` categories. The kernel
        rejects those objects while syncing the widget, so each bin is sent
        as the label pandas displays. Missing bins stay null.
        Regression for https://github.com/keplergl/kepler.gl/issues/4615.
        """
        from jupyter_client.session import json_packer

        cut = pd.DataFrame({
            "lat": [37.8],
            "range": pd.cut([5], bins=[0, 10]),
        })
        rows = serialize_dataset(cut, "data")["data"]["data"]
        assert rows == [[37.8, "(0, 10]"]]
        json_packer({"rows": rows})

        bins = pd.Series(pd.cut([15, float("nan")], bins=[0, 10, 20]))
        native = pd.Series(pd.arrays.IntervalArray([
            pd.Interval(0, 1, closed="left"),
            None,
        ]))
        objects = pd.Series([
            pd.Interval(2, 3, closed="neither"),
            "keep",
        ], dtype=object)
        mixed = pd.DataFrame({
            "cut": bins,
            "native": native,
            "obj": objects,
            "lat": [1.5, float("nan")],
        })
        mixed_rows = serialize_dataset(mixed, "mixed")["data"]["data"]
        assert mixed_rows == [
            ["(10, 20]", "[0.0, 1.0)", "(2, 3)", 1.5],
            [None, None, "keep", None],
        ]
        json_packer({"rows": mixed_rows})

        coded = pd.DataFrame({"bin": pd.cut([5, 15], bins=[0, 10, 20], labels=False)})
        assert serialize_dataset(coded, "codes")["data"]["data"] == [[0], [1]]

        empty = pd.DataFrame({"range": pd.Series([], dtype="interval")})
        assert serialize_dataset(empty, "empty")["data"]["data"] == []

    @pytest.mark.parametrize("unit,count,expected", [
        ("s", 2**62, "4611686018427387904 s"),
        ("ns", -(2**63), -(2**63)),
    ])
    def test_arrow_duration_extremes(self, unit, count, expected):
        from jupyter_client.session import json_packer

        dtype = pa.duration(unit)
        values = pa.array([count, None], type=dtype)
        duration = pd.Series(values, dtype=pd.ArrowDtype(dtype))
        payload = serialize_dataset(pd.DataFrame({"duration": duration}), "data")
        assert payload["data"]["data"] == [[expected], [None]]
        json_packer(payload)

    @pytest.mark.parametrize("dtype", ["Sparse[uint64]", "category"])
    def test_serialize_integer_extension_columns(self, dtype):
        big = 2**63 + 1
        ids = pd.Series([big, 0], dtype=dtype)
        df = pd.concat([ids, pd.Series([1.5, 2.5])], axis=1)
        df.columns = ['value', 'value']
        payload = serialize_dataset(df, "duplicates")["data"]
        assert json.loads(json.dumps(payload, allow_nan=False)) == {
            "columns": ["value", "value"],
            "data": [[big, 1.5], [0, 2.5]],
            "floatColumns": [1],
        }

    def test_serialize_geojson_string_is_detected(self):
        """A valid GeoJSON string should be routed to geojson format, not csv."""
        import json
        geojson_str = json.dumps({
            "type": "FeatureCollection",
            "features": [],
        })
        result = serialize_dataset(geojson_str, "geo")
        assert result["format"] == "geojson"
        assert result["data"]["type"] == "FeatureCollection"

    def test_serialize_geometry_only_geojson_string(self):
        """A geometry document is GeoJSON, not CSV."""
        import json
        geojson_str = json.dumps({"type": "Point", "coordinates": [1, 2]})
        result = serialize_dataset(geojson_str, "point")
        assert result["format"] == "geojson"
        assert result["data"]["type"] == "Point"

    def test_serialize_plain_csv_string_is_csv(self):
        """A plain CSV string should not be confused with GeoJSON."""
        csv = "lat,lng\n37.77,-122.42"
        result = serialize_dataset(csv, "csv")
        assert result["format"] == "csv"
        assert result["data"] == csv

    def test_serialize_dataframe_decimal_is_json_safe(self):
        """Decimal values must be JSON numbers so the notebook comm can sync them."""
        df = pd.DataFrame({
            'lat': [1.0, 2.0],
            'amount': [Decimal('12.5'), Decimal('12.0')],
            'label': ['a', None],
            'id': [Decimal('9007199254740993'), Decimal('1')],
        })
        result = serialize_dataset(df, "data")
        rows = result["data"]["data"]
        assert rows == [
            [1.0, 12.5, 'a', 9007199254740993],
            [2.0, 12, None, 1],
        ]
        assert isinstance(rows[0][1], float)
        assert isinstance(rows[1][1], int)
        assert isinstance(rows[0][3], int)
        encoded = json.dumps(result, allow_nan=False)
        assert '12.5' in encoded
        assert '9007199254740993' in encoded
        assert 'Decimal' not in encoded

    def test_serialize_dataframe_decimal_with_rounding_trapped(self):
        limit = Decimal.from_float(sys.float_info.max)
        df = pd.DataFrame({'amount': [Decimal('12.5'), limit.copy_negate(), Decimal('5e-324')]})
        with localcontext() as ctx:
            ctx.prec = 2
            ctx.traps[Inexact] = True
            rows = serialize_dataset(df, "data")["data"]["data"]
        assert rows == [[12.5], [-int(limit)], [5e-324]]

    def test_serialize_dataframe_decimal_extension_columns(self):
        values = [Decimal('12.5'), None, Decimal('3')]
        df = pd.DataFrame({
            'category': pd.Categorical(values),
            'arrow': pd.Series(values, dtype=pd.ArrowDtype(pa.decimal128(5, 1))),
        })
        rows = serialize_dataset(df, "data")["data"]["data"]
        assert json.loads(json.dumps(rows, allow_nan=False)) == [
            [12.5, 12.5], [None, None], [3, 3],
        ]

    def test_serialize_dataframe_decimal_nonfinite(self):
        df = pd.DataFrame({
            'amount': [
                Decimal('Infinity'), Decimal('-Infinity'), Decimal('NaN'),
                Decimal('sNaN'), None, Decimal('3'),
            ],
        })
        rows = serialize_dataset(df, "data")["data"]["data"]
        assert rows == [[None], [None], [None], [None], [None], [3]]
        assert isinstance(rows[-1][0], int)
        json.dumps({"rows": rows}, allow_nan=False)

    @pytest.mark.parametrize("value", ["1e10000", "-1e10000", "1e-10000", "-1e-10000"])
    def test_serialize_dataframe_decimal_out_of_range(self, value):
        df = pd.DataFrame({'amount': [Decimal(value)]})
        with pytest.raises(ValueError, match="Column 'amount'"):
            serialize_dataset(df, "data")

    def test_serialize_dataframe_with_nan(self):
        """NaN values in a DataFrame should not raise during serialization,
        and the row containing NaN should be preserved (not dropped)."""
        df = pd.DataFrame({'a': [1.0, float('nan'), 3.0]})
        result = serialize_dataset(df, "nan_test")
        assert result["format"] == "df"
        rows = result["data"]["data"]
        assert len(rows) == 3
        assert rows[0][0] == pytest.approx(1.0)
        assert rows[1][0] is None
        assert rows[2][0] == pytest.approx(3.0)

    @pytest.mark.parametrize("dtype", ["Float32", "float64[pyarrow]", "category", "Sparse[float64]"])
    def test_serialize_infinite_extension_floats(self, dtype):
        values = pd.Series([1.5, float("inf"), float("-inf"), None], dtype=dtype)
        rows = serialize_dataset(values.to_frame("value"), "data")["data"]["data"]
        assert json.loads(json.dumps(rows, allow_nan=False)) == [[1.5], [None], [None], [None]]

    def test_serialize_infinite_object_floats(self):
        import numpy as np

        values = pd.Series([
            float("inf"), np.float32("-inf"), "inf", "-inf",
            {"values": [1.5, float("inf"), "inf"]},
        ], dtype=object)
        rows = serialize_dataset(values.to_frame("value"), "data")["data"]["data"]
        assert json.loads(json.dumps(rows, allow_nan=False)) == [
            [None], [None], ["inf"], ["-inf"], [{"values": [1.5, None, "inf"]}],
        ]

    def test_serialize_nested_pandas_and_decimal_values(self):
        """Nested object cells use the same JSON forms as typed columns.

        Jupyter rejects Decimal, pandas missing values, and timedeltas while
        syncing the widget. A value nested in a list or object has to be
        converted first, and a decimal outside the JSON range fails here.
        Regression for https://github.com/keplergl/kepler.gl/issues/4616.
        """
        import datetime

        import numpy as np
        from jupyter_client.session import json_packer

        one_day = 86_400_000_000_000
        metadata = {
            "price": Decimal("12.34"),
            "count": Decimal("3"),
            "missing": pd.NA,
            "when": pd.NaT,
            "dates": [np.datetime64("NaT")],
            "prices": np.array([[Decimal("2.5"), pd.NA]], dtype=object),
            "duration_scalar": np.array(np.timedelta64(12, "ps")),
            "age": pd.Timedelta("1 day"),
            "elapsed": datetime.timedelta(seconds=2),
            "tiny": np.timedelta64(12, "ps"),
            "month": pd.Period("2024-01", freq="M"),
            "values": [Decimal("-0.5"), pd.NA, float("inf"), "inf", 1.5],
            "extra": {"limit": datetime.timedelta.max},
        }
        frame = pd.DataFrame({"lat": [37.8], "metadata": [metadata]})
        rows = serialize_dataset(frame, "data")["data"]["data"]
        assert rows == [[
            37.8,
            {
                "price": 12.34,
                "count": 3,
                "missing": None,
                "when": None,
                "dates": [None],
                "prices": [[2.5, None]],
                "duration_scalar": "12 picoseconds",
                "age": one_day,
                "elapsed": 2_000_000_000,
                "tiny": "12 picoseconds",
                "month": "2024-01",
                "values": [-0.5, None, None, "inf", 1.5],
                "extra": {"limit": str(datetime.timedelta.max)},
            },
        ]]
        assert isinstance(rows[0][1]["price"], float)
        assert isinstance(rows[0][1]["count"], int)
        assert isinstance(rows[0][1]["age"], int)
        json_packer({"rows": rows})

        for value in (
            {"price": Decimal("12.34")},
            {"value": pd.NA},
            {"age": pd.Timedelta("1 day")},
        ):
            packed = serialize_dataset(
                pd.DataFrame({"lat": [37.8], "metadata": [value]}), "data"
            )
            json_packer(packed)

        overflow = pd.DataFrame({"metadata": [{"price": Decimal("1e10000")}]})
        with pytest.raises(ValueError, match="Column 'metadata'"):
            serialize_dataset(overflow, "data")

    def test_serialize_time_of_day_for_jupyter(self):
        """Time-of-day cells must survive Jupyter's message packer.

        ``datetime.time`` is not JSON. A column of naive times is sent as the
        clock text the Arrow loader already uses, including microseconds and
        nulls, and is marked so mixed precision stays one time field. A zone
        or a mixed cell stays readable text instead of failing the sync.
        Regression for https://github.com/keplergl/kepler.gl/issues/4656.
        """
        import datetime

        from jupyter_client.session import json_packer

        zone = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
        frame = pd.DataFrame({
            "lat": [37.8, None, 37.7, 37.6],
            "time": [
                datetime.time(12, 34, 56),
                None,
                datetime.time(0, 0, 1, 4),
                datetime.time(0, 0),
            ],
        })
        payload = serialize_dataset(frame, "d")
        assert payload["data"]["data"] == [
            [37.8, "12:34:56"],
            [None, None],
            [37.7, "00:00:01.000004"],
            [37.6, "00:00:00"],
        ]
        assert payload["data"]["timeColumns"] == [1]
        json_packer(payload)

        clocks = pd.Series(
            [datetime.time(1, 2, 3), None, datetime.time(1, 2, 3)],
            dtype=pd.ArrowDtype(pa.time64("us")),
        )
        typed = pd.DataFrame({
            "clock": clocks,
            "category": pd.Series([datetime.time(23, 59, 59), None, datetime.time(23, 59, 59)], dtype="category"),
        })
        typed_payload = serialize_dataset(typed, "typed")
        assert typed_payload["data"]["data"] == [
            ["01:02:03", "23:59:59"],
            [None, None],
            ["01:02:03", "23:59:59"],
        ]
        assert typed_payload["data"]["timeColumns"] == [0, 1]
        json_packer(typed_payload)

        empty = pd.DataFrame({"clock": pd.Series([None, None], dtype=pd.ArrowDtype(pa.time32("ms")))})
        assert serialize_dataset(empty, "empty")["data"]["timeColumns"] == [0]
        empty_category = pd.DataFrame({
            "clock": pd.Categorical([None], categories=[datetime.time(12, 0)]),
        })
        assert serialize_dataset(empty_category, "empty")["data"] == {
            "columns": ["clock"], "data": [[None]], "timeColumns": [0],
        }
        blank = pd.DataFrame({"clock": pd.Series([], dtype=pd.ArrowDtype(pa.time64("us")))})
        assert serialize_dataset(blank, "blank")["data"] == {
            "columns": ["clock"],
            "data": [],
            "timeColumns": [0],
        }

        aware = pd.DataFrame({"time": [datetime.time(12, 34, 56, tzinfo=zone)]})
        aware_payload = serialize_dataset(aware, "aware")
        assert aware_payload["data"]["data"] == [["12:34:56+05:30"]]
        assert "timeColumns" not in aware_payload["data"]
        json_packer(aware_payload)

        mixed = pd.DataFrame({"time": [datetime.time(12, 34, 56), "noon"]})
        mixed_payload = serialize_dataset(mixed, "mixed")
        assert mixed_payload["data"]["data"] == [["12:34:56"], ["noon"]]
        assert "timeColumns" not in mixed_payload["data"]
        json_packer(mixed_payload)

        nested = pd.DataFrame({
            "lat": [37.8],
            "metadata": [{"at": datetime.time(12, 34, 56), "zoned": datetime.time(12, 34, 56, tzinfo=zone)}],
        })
        nested_rows = serialize_dataset(nested, "nested")["data"]["data"]
        assert nested_rows == [[37.8, {"at": "12:34:56", "zoned": "12:34:56+05:30"}]]
        json_packer({"rows": nested_rows})

    @pytest.mark.parametrize("time_type,count,clock", [
        (pa.time32("s"), 3661, "01:01:01"),
        (pa.time64("ns"), 1234, "00:00:00.000001"),
    ])
    def test_dictionary_encoded_arrow_clock(self, time_type, count, clock):
        from jupyter_client.session import json_packer

        encoded = pa.array([count, None, count], type=time_type).dictionary_encode()
        dtype = pd.ArrowDtype(encoded.type)
        frame = pd.DataFrame({"clock": pd.Series(encoded, dtype=dtype)})
        payload = serialize_dataset(frame, "d")
        assert payload["data"]["timeColumns"] == [0]
        assert payload["data"]["data"] == [[clock], [None], [clock]]
        json_packer(payload)
        assert frame["clock"].dtype == dtype

    def test_serialize_dataframe_datetime_without_offset(self):
        """Naive datetimes must be sent as plain ISO strings, since an offset
        added by the kernel's time zone would shift them in the map."""
        import json
        df = pd.DataFrame({
            't': pd.to_datetime(['2024-01-01 00:00:00.000', '2024-06-01 12:30:00.500']),
            'v': [1, 2],
        })
        result = serialize_dataset(df, "dt_test")
        rows = result["data"]["data"]
        assert rows[0] == ['2024-01-01T00:00:00.000000', 1]
        assert rows[1] == ['2024-06-01T12:30:00.500000', 2]
        json.dumps(result, allow_nan=False)

    def test_serialize_dataframe_datetime_only(self):
        """A DataFrame with only datetime columns should be sent as ISO strings."""
        df = pd.DataFrame({'t': pd.to_datetime(['2024-01-01 00:00:00'])})
        rows = serialize_dataset(df, "dt_only")["data"]["data"]
        assert rows == [['2024-01-01T00:00:00.000000']]

    def test_serialize_dataframe_datetime_with_nat(self):
        """NaT should be sent as null instead of failing in JSON serialization."""
        import json
        df = pd.DataFrame({
            't': pd.to_datetime(['2024-01-01 00:00:00', None]),
            'v': [1.0, float('nan')],
        })
        result = serialize_dataset(df, "nat_test")
        rows = result["data"]["data"]
        assert rows == [['2024-01-01T00:00:00.000000', 1.0], [None, None]]
        json.dumps(result, allow_nan=False)

    def test_serialize_dataframe_datetime_with_timezone(self):
        """Timezone-aware datetimes keep their UTC offset."""
        df = pd.DataFrame({
            't': pd.to_datetime(['2024-01-01 00:00:00']).tz_localize('Asia/Taipei'),
        })
        rows = serialize_dataset(df, "tz_test")["data"]["data"]
        assert rows == [['2024-01-01T00:00:00.000000+0800']]

    @pytest.mark.parametrize("tz, offset", [(None, ""), ("Asia/Taipei", "+0800")])
    def test_serialize_dataframe_datetime_arrow_dtype(self, tz, offset):
        """Arrow-backed timestamp columns are formatted like numpy ones, with
        NaT sent as null."""
        import json
        pa = pytest.importorskip("pyarrow")
        t = pd.to_datetime(['2024-01-01 00:00:00.000', '2024-06-01 12:30:00.500', None])
        if tz:
            t = t.tz_localize(tz)
        df = pd.DataFrame({'t': pd.Series(t).astype(pd.ArrowDtype(pa.timestamp('us', tz=tz)))})
        result = serialize_dataset(df, "arrow_dt_test")
        assert result["data"]["data"] == [
            ['2024-01-01T00:00:00.000000' + offset],
            ['2024-06-01T12:30:00.500000' + offset],
            [None],
        ]
        json.dumps(result, allow_nan=False)

    @pytest.mark.parametrize("tz, offset", [(None, ""), ("Asia/Taipei", "+0800")])
    def test_serialize_dataframe_categorical_datetime(self, tz, offset):
        """Categorical datetimes use the same ISO strings as a datetime Series.

        A categorical column would otherwise stay as Timestamp objects. Jupyter
        then reads a naive timestamp in the kernel's local time zone.
        """
        values = pd.to_datetime(["2024-01-01 00:00:00.000", "2024-01-01 00:00:00.000", None])
        if tz:
            values = values.tz_localize(tz)
        df = pd.DataFrame({"time": pd.Series(pd.Categorical(values))})
        result = serialize_dataset(df, "categorical_dt")
        assert result["data"]["data"] == [
            ["2024-01-01T00:00:00.000000" + offset],
            ["2024-01-01T00:00:00.000000" + offset],
            [None],
        ]
        json.dumps(result, allow_nan=False)

    def test_categorical_timestamps_keep_distinct_nanoseconds(self):
        values = pd.to_datetime([
            "2024-01-01T00:00:00.123456001Z",
            "2024-01-01T00:00:00.123456789Z",
        ])
        df = pd.DataFrame({"time": pd.Categorical(values)})
        rows = serialize_dataset(df, "data")["data"]["data"]
        assert [pd.Timestamp(row[0]) for row in rows] == list(values)

    def test_categorical_arrow_nanoseconds_reach_jupyter_as_timestamps(self):
        from jupyter_client.session import json_packer

        stamp = pd.Timestamp("2024-01-02T03:04:05.000000001")
        times = pd.Series([stamp, None, stamp], dtype=pd.ArrowDtype(pa.timestamp("ns")))
        df = pd.DataFrame({"time": pd.Categorical(times)})
        wire = json.loads(json_packer(serialize_dataset(df, "data")))
        assert wire["data"]["data"] == [
            ["2024-01-02T03:04:05.000000001"], [None], ["2024-01-02T03:04:05.000000001"],
        ]

    def test_categorical_timestamp_beyond_python_datetime_range(self):
        import numpy as np

        values = np.array(["10000-01-01", "NaT"], dtype="datetime64[s]")
        df = pd.DataFrame({"time": pd.Categorical(values)})
        rows = serialize_dataset(df, "data")["data"]["data"]
        assert rows == [["10000-01-01T00:00:00.000000"], [None]]

    @pytest.mark.parametrize("date_type", [pa.date32(), pa.date64()])
    def test_categorical_arrow_dates_stay_date_only(self, date_type):
        from datetime import date
        from jupyter_client.session import json_packer

        dates = pd.Series([date(2024, 1, 2), None], dtype=pd.ArrowDtype(date_type))
        df = pd.DataFrame({"day": pd.Categorical(dates)})
        wire = json.loads(json_packer(serialize_dataset(df, "data")))
        assert wire["data"]["data"] == [["2024-01-02"], [None]]

    def test_categorical_mixed_datetimes_keep_their_own_offsets(self):
        import numpy as np
        from jupyter_client.session import json_packer

        values = [
            pd.Timestamp("2024-01-01"), pd.Timestamp("2024-01-02T12:30:00+05:30"),
            np.datetime64("2024-01-03T12:30:00.000000001"), "unknown", None,
        ]
        df = pd.DataFrame({"time": pd.Categorical(values)})
        wire = json.loads(json_packer(serialize_dataset(df, "data")))
        assert wire["data"]["data"] == [
            ["2024-01-01T00:00:00.000000"], ["2024-01-02T12:30:00.000000+0530"],
            ["2024-01-03T12:30:00.000000001"], ["unknown"], [None],
        ]

    def test_serialize_dataframe_arrow_with_nan(self):
        """Arrow serialization of a DataFrame containing NaN should not raise,
        and NaN should round-trip as null in Arrow."""
        import base64
        import pyarrow as pa
        df = pd.DataFrame({'a': [1.0, float('nan'), 3.0]})
        result = serialize_dataset(df, "nan_arrow", use_arrow=True)
        assert result["format"] == "arrow"
        table = pa.ipc.open_stream(base64.b64decode(result["data"])).read_all()
        assert table.num_rows == 3
        values = table.column('a').to_pylist()
        assert values[0] == pytest.approx(1.0)
        assert values[1] is None  # NaN becomes null in Arrow
        assert values[2] == pytest.approx(3.0)

    def test_data_to_json_returns_all_datasets(self, sample_df, sample_gdf):
        """data_to_json should serialize every dataset in the dict."""
        from keplergl.serializers import data_to_json

        class FakeWidget:
            _use_arrow = False

        result = data_to_json({"tab": sample_df, "geo": sample_gdf}, FakeWidget())
        assert "tab" in result
        assert "geo" in result
        assert result["tab"]["format"] == "df"
        assert result["geo"]["format"] == "geoarrow"

    def test_data_to_json_use_arrow_is_per_dataset(self, sample_df):
        """A per-dataset override must not change how the other datasets are serialized."""
        from keplergl.serializers import data_to_json

        class FakeWidget:
            _use_arrow = True
            _dataset_use_arrow = {"second": False}

        second = pd.DataFrame({"v": [1, "two"]})
        result = data_to_json({"first": sample_df, "second": second}, FakeWidget())
        assert result["first"]["format"] == "arrow"
        assert result["second"]["format"] == "df"

    def test_data_from_json_passthrough(self, sample_df):
        """data_from_json is a passthrough — returned value equals input."""
        from keplergl.serializers import data_from_json
        payload = {"foo": {"id": "foo", "format": "csv", "data": "a,b\n1,2"}}
        assert data_from_json(payload, None) is payload
