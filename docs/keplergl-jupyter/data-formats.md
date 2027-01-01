# Data Formats

kepler.gl supports **CSV**, **GeoJSON**, Pandas **DataFrame**, GeoPandas **GeoDataFrame**, or a PyArrow **Table**.

## CSV

You can create a `CSV` string by reading from a CSV file.

```python
with open('csv-data.csv', 'r') as f:
    csvData = f.read()
# csvData = "hex_id,value\n89283082c2fffff,64\n8928308288fffff,73\n89283082c07ffff,65\n89283082817ffff,74\n89283082c3bffff,66\n8..."
map_1.add_data(data=csvData, name='data_2')
```

## GeoJSON

According to [GeoJSON Specification (RFC 7946)][geojson]: GeoJSON is a format for encoding a variety of geographic data structures. A GeoJSON object may represent a region of space (a `Geometry`), a spatially bounded entity (a Feature), or a list of Features (a `FeatureCollection`). GeoJSON supports the following geometry types: `Point`, `LineString`, `Polygon`, `MultiPoint`, `MultiLineString`, `MultiPolygon`, and `GeometryCollection`. Features in GeoJSON contain a Geometry object and additional properties, and a FeatureCollection contains a list of Features.

kepler.gl supports all the GeoJSON types above except `GeometryCollection`. You can pass in either a single [`Feature`][features] or a [`FeatureCollection`][feature_collection]. You can format the `GeoJSON` either as a `string` or a `dict` type.

```python
feature = {
    "type": "Feature",
    "properties": {"name": "Coors Field"},
    "geometry": {"type": "Point", "coordinates": [-104.99404, 39.75621]}
}

featureCollection = {
    "type": "FeatureCollection",
    "features": [{
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [102.0, 0.5]},
        "properties": {"prop0": "value0"}
    }]
}

map_1.add_data(data=feature, name="feature")
map_1.add_data(data=featureCollection, name="feature_collection")
```

Geometries (Polygons, LineStrings) can be embedded into CSV or DataFrame with a [`GeoJSON`][geojson] JSON string. Use the `geometry` property of a [`Feature`][features], which includes `type` and `coordinates`.

```python
# GeoJson Feature geometry
geometryString = {
    'type': 'Polygon',
    'coordinates': [[[-74.158491,40.835947],[-74.148473,40.834522],[-74.142598,40.833128],[-74.151923,40.832074],[-74.158491,40.835947]]]
}

# create json string
import json
json_str = json.dumps(geometryString)

# create data frame
import pandas as pd
df_with_geometry = pd.DataFrame({
    'id': [1],
    'geometry_string': [json_str]
})

# add to map
map_1.add_data(df_with_geometry, "df_with_geometry")
```

## DataFrame

kepler.gl accepts [pandas.DataFrame][data_frame].

```python
df = pd.DataFrame(
    {'City': ['Buenos Aires', 'Brasilia', 'Santiago', 'Bogota', 'Caracas'],
     'Latitude': [-34.58, -15.78, -33.45, 4.60, 10.48],
     'Longitude': [-58.66, -47.91, -70.66, -74.08, -66.86]})

map_1.add_data(data=df, name='cities')
```

## GeoDataFrame

kepler.gl accepts [geopandas.GeoDataFrame][geo_data_frame]. In the live Jupyter widget, GeoDataFrames are serialized via [GeoArrow](https://geoarrow.org/) which preserves geometry types and coordinate reference systems as-is (no reprojection). When exporting to HTML with `.save_to_html()`, GeoDataFrames are reprojected to latitude/longitude (EPSG:4326) if the active `geometry` column uses a different CRS.

The widget keeps the name of the active geometry column (usually `geometry`). If you reuse a layer saved from a GeoJSON file, update its geometry field reference to match the frame. See [Geometry column](config.md#geometry-column).

```python
import geopandas as gpd

url = 'http://eric.clst.org/assets/wiki/uploads/Stuff/gz_2010_us_040_00_500k.json'
country_gdf = gpd.read_file(url)
map_1.add_data(data=country_gdf, name="state")
```

![US state][geodataframe_map]

### GeoDataFrame with datetime columns

GeoDataFrames that contain `datetime` columns (or other non-JSON-native types) are supported out of the box. In the live widget, GeoArrow serialization preserves Arrow timestamp types natively. During HTML export (`.save_to_html()`), the default `json_encoder=str` fallback converts these values to strings automatically, so no manual pre-processing is needed in either case.

```python
import geopandas as gpd
from shapely.geometry import Point
import pandas as pd

gdf = gpd.GeoDataFrame({
    'name': ['A', 'B'],
    'timestamp': pd.to_datetime(['2024-01-01', '2024-06-15']),
    'geometry': [Point(-73.99, 40.73), Point(-118.24, 34.05)]
})

map_1.add_data(data=gdf, name='events')
```

### Trip GeoJSON from points

A trip is a GeoJSON `LineString` whose positions are `[longitude, latitude, altitude, timestamp]`. Shapely stores positions on a geometry, so a point GeoDataFrame has to be grouped into trips and sorted by time before it can animate. `geodataframe_to_trip_geojson` assigns that list directly to `coordinates`.

```python
import geopandas as gpd
from shapely.geometry import Point
from keplergl import KeplerGl, geodataframe_to_trip_geojson

points = gpd.GeoDataFrame(
    {
        "vendor": ["A", "A", "A"],
        # Stored out of time order. The trip is sorted before it is returned.
        "timestamp": [1564184409, 1564184363, 1564184396],
    },
    geometry=[
        Point(-74.20998, 40.81746),
        Point(-74.20986, 40.81773),
        Point(-74.20987, 40.81765),
    ],
    crs="EPSG:4326",
)

trips = geodataframe_to_trip_geojson(points, timestamp="timestamp", group_by="vendor")
map_1 = KeplerGl(data={"trips": trips})
```

`trips` has one feature. Its coordinates are:

```python
[
    [-74.20986, 40.81773, 0, 1564184363],
    [-74.20987, 40.81765, 0, 1564184396],
    [-74.20998, 40.81746, 0, 1564184409],
]
```

Loading this FeatureCollection creates a Trips layer. Use the same time unit throughout the dataset. `timestamp` can name a column or index containing Unix seconds, whole Unix milliseconds, or datetimes. Integers, floats, decimals, `datetime` values, pandas timestamps, and NumPy `datetime64` scalars are accepted, including an object column of those scalars. The helper interprets naive datetimes and `datetime64` as UTC and respects explicit timezone offsets. It sorts the points before rounding fractional seconds to the millisecond precision used by the animation.

`altitude` defaults to `0` and can name a numeric column. With no `group_by`, every point belongs to the same trip.

### Empty or all-null geometries

GeoDataFrames with empty or all-null geometry columns are handled gracefully. The widget will not raise an error when adding such data.

```python
gdf_empty = gpd.GeoDataFrame({
    'id': [1, 2],
    'geometry': [None, None]
})

map_1.add_data(data=gdf_empty, name='empty_geom')
```

## PyArrow Table

The Jupyter widget accepts a [pyarrow.Table][pyarrow_table]. The widget sends the table as Arrow IPC regardless of `use_arrow`. It reads each geometry column using its GeoArrow extension name. It supports WKB, WKT, and native Point, LineString, Polygon, and their multipart types.

```python
import geoarrow.pyarrow as ga
import pyarrow as pa

table = pa.Table.from_arrays(
    [pa.array([1], type=pa.int64()), ga.as_geoarrow(["POINT (-83.026753 42.513481)"])],
    ["id", "geometry"],
)
map_1.add_data(data=table, name="test", use_arrow=True)
```

`.save_to_html()` embeds a PyArrow table as rows or GeoJSON. `.save_to_json()` writes the table's rows into the Kepler JSON file.

## WKT

You can embed geometries (Polygon, LineStrings etc) into CSV or DataFrame using [`WKT`][wkt].

```python
# WKT
wkt_str = 'POLYGON ((-74.158491 40.835947, -74.130031 40.819962, -74.148818 40.830916, -74.151923 40.832074, -74.158491 40.835947))'

df_w_wkt = pd.DataFrame({
    'id': [1],
    'wkt_string': [wkt_str]
})

map_1.add_data(df_w_wkt, "df_w_wkt")
```

[geodataframe_map]: https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/jupyter_geodataframe.png
[wkt]: https://dev.mysql.com/doc/refman/5.7/en/gis-data-formats.html#gis-wkt-format
[geojson]: https://tools.ietf.org/html/rfc7946
[feature_collection]: https://tools.ietf.org/html/rfc7946#section-3.3
[features]: https://tools.ietf.org/html/rfc7946#section-3.2
[data_frame]: https://pandas.pydata.org/pandas-docs/stable/reference/api/pandas.DataFrame.html
[geo_data_frame]: https://geopandas.readthedocs.io/en/latest/data_structures.html#geodataframe
[pyarrow_table]: https://arrow.apache.org/docs/python/generated/pyarrow.Table.html
