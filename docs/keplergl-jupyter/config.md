# Save and Load Config

## `.config`

You can print your current map configuration at any time in the notebook.

```python
map_1.config
## {'config': {'mapState': {'bearing': 2.6192893401015205,
#   'dragRotate': True,
#   'isSplit': False,
#   'latitude': 37.76209132041332,
#   'longitude': -122.42590232651203,
```

When the map is final, you can copy this config and load it later to reproduce the same map. Follow the instruction to [match config with data](#match-config-with-data).

### Apply config to a map

1. Directly apply config to the map.

```python
config = {
    'version': 'v1',
    'config': {
        'mapState': {
            'latitude': 37.76209132041332,
            'longitude': -122.42590232651203,
            'zoom': 12.32053899007826
        },
        # ...other config options
    }
}
map_1.add_data(data=df, name='data_1')
map_1.config = config
```

On a map that is already displayed, each part of `visState` in the config, such as `layers` or `filters`, replaces the current one. An empty list removes everything in that part. Parts that the config leaves out stay as they are.

2. Load it when creating the map.

```python
map_1 = KeplerGl(height=400, data={'data_1': my_df}, config=config)
```

If you want to load the map next time with this saved config, the easiest way is to save it to a file and use the magic command **%run** to load it without cluttering up your notebook.

```python
# Save map_1 config to a file
with open('hex_config.py', 'w') as f:
   f.write('config = {}'.format(map_1.config))

# load the config
%run hex_config.py
```

## Match config with data

All layers, filters and tooltips are associated with a specific dataset. Therefore the `data` and `config` in the map have to be able to match each other. The `name` of the dataset is assigned to:

- `dataId` of `layer.config`,
- `dataId` of `filter`
- key in `interactionConfig.tooltip.fieldToShow`.

![Connect data and config][connect_data_config]

You can use the same config on another dataset with the same name and schema.

## Geometry column

A saved GeoJSON layer identifies its dataset with `config.dataId` and its geometry field with `config.columns.geojson`. When you load a GeoJSON file, kepler.gl puts the feature geometry in `_geojson`. When you load the same file with `geopandas.read_file()` and pass the GeoDataFrame to the widget, the field takes the frame's active geometry column name (usually `geometry`).

If the saved layer refers to a missing geometry field, kepler.gl drops that layer along with its `colorField` setting. Tooltips can still show the requested attributes because `fieldsToShow` matches fields on the dataset independently.

To reuse the config, edit the saved layer that should draw the frame's active geometry. In the example from [issue #2971](https://github.com/keplergl/kepler.gl/issues/2971), the layer ID and the key in `data={"data_1": gdf}` both happen to be `"data_1"`. Select the layer by its ID and use the dataset key as a string.

```python
layer = next(layer for layer in config["config"]["visState"]["layers"] if layer["id"] == "data_1")
layer["config"]["dataId"] = "data_1"
layer["config"]["columns"]["geojson"] = gdf.geometry.name
```

Use this config in the widget and with `save_to_html()`. For a GeoDataFrame with rows, the exporter writes GeoJSON and changes the active geometry field reference to `_geojson` in the embedded config. For a zero-row frame, it exports the original field names, so the layer still needs the frame's geometry column name.

The widget supports quantile coloring for a signed or unsigned 64-bit integer column when every non-null value is between `-(2**53 - 1)` and `2**53 - 1`, inclusive. If a value falls outside that range, the widget preserves the entire column as `BigInt`, and quantile coloring on that column remains unsupported.

## Drawn polygons and rectangles

The widget stores sketches in `map_1.config["config"]["visState"]["editor"]["features"]`. When a shape filters a layer, the polygon filter holds its GeoJSON feature in `value`. The rectangle tool applies a filter automatically. Keep a point layer visible when drawing a rectangle. A rectangle with no layer to filter is omitted from the saved config.

To print the bounds of each rectangle drawn on the visible layer, run this cell after drawing.

```python
from shapely.geometry import shape

vis = map_1.config.get("config", {}).get("visState", {})
for filt in vis.get("filters", []):
    if filt["type"] == "polygon":
        feature = filt["value"]
        if feature["properties"].get("shape") == "Rectangle":
            west, south, east, north = shape(feature["geometry"]).bounds
            print(west, south, east, north)
```

The [Drawn features notebook](https://github.com/keplergl/kepler.gl/blob/master/bindings/python/notebooks/Drawn%20features.ipynb) reads both sketches and filter polygons, lists the points inside or on each boundary, and saves the widget config to a JSON file. Reload it with the same dataset name to restore the drawing. Use `map_1.save_to_html(file_name="drawn-map.html", center_map=False)` to export the current map with its saved view.

[connect_data_config]: https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/jupyter_connect_data_w_config.png
