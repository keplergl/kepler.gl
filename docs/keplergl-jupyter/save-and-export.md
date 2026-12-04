# Save and Export Map

When you click in the map and change settings, config is saved to widget state. Closing the notebook and reopening it will reload the current map. However, you need to manually select `Widgets > Save Notebook Widget State` before shutting down the kernel to make sure it will be reloaded.

![Save Widget State][save_widget_state]

## `.save_to_html()`

Export the map to a standalone HTML file.

### Parameters

- **`file_name`**: _optional_ The HTML file name, default is `keplergl_map.html`.
- **`data`**: _optional_ A data dictionary `{"name": data}`. Defaults to the widget's data. Saved layers and filters look up their datasets by name. When exporting one dataset with a config that references exactly one dataset ID, a name mismatch triggers a warning and the file uses the config's ID. In a multi-dataset export or config, a missing ID triggers a warning and the file keeps the supplied names.
- **`config`**: _optional_ Map config dictionary. Defaults to the widget's current config.
- **`read_only`**: _optional_ If `True`, hide side panel to disable map customization.
- **`center_map`**: _optional_ By default, the export keeps the saved view when the config supplies both latitude and longitude. With only zoom, one coordinate, or settings such as pitch, it fits the map to the data. Pass `True` to force a fit or `False` to keep the configured view.
- **`mapbox_token`**: _optional_ Mapbox access token. Required for Mapbox basemap styles (e.g. "Dark", "Muted Light"). Leave empty for free MapLibre styles.
- **`json_encoder`**: _optional_ Fallback function passed as `default` when JSON-serializing GeoDataFrame data. Defaults to `str` so that `datetime` and other non-native JSON types are converted automatically. Pass `None` to disable (will raise on non-serializable types).
- **`app_name`**: _optional_ Application name shown in the side panel header and used as HTML `<title>`. If `None`, uses the value set at widget creation (default `"kepler.gl"`).
- **`theme`**: _optional_ UI theme for the kepler.gl component (`"light"`, `"dark"`, `"base"`, or `""`). If `None`, uses the value set at widget creation.
- **`height`**: _optional_ Exported map height in pixels. If omitted, uses the widget height when one was set (`KeplerGl(height=...)` or a later `map.height = ...`). Otherwise the HTML page fills the browser viewport. Pass an integer to override the widget height for this file.

### Examples

```python
# this will save current map
map_1.save_to_html(file_name='first_map.html')

# this will save map with provided data and config
# Use the dataset name referenced by the saved layers and filters.
map_1.save_to_html(data={'data_1': df}, config=config, file_name='first_map.html')

# this will save map with the interaction panel disabled
map_1.save_to_html(file_name='first_map.html', read_only=True)

# this will save map with a custom theme and app name
map_1.save_to_html(file_name='first_map.html', theme='light', app_name='My Map App')

# the widget is 800px tall, and the HTML file uses that height
map_1 = KeplerGl(height=800, data={'data_1': df})
map_1.save_to_html(file_name='first_map.html')

# this HTML file is 600px tall even if the widget used a different height
map_1.save_to_html(file_name='first_map.html', height=600)
```

## `.save_to_json()`

Export the datasets and the map config together as one Kepler JSON file. kepler.gl imports that file (Load Map, or `processKeplerglJSON`) and restores the datasets, the layers and filters bound to them, and the saved camera.

The kepler.gl importer infers field types again when a timestamp column contains only nulls in a nonempty dataset. This can also change other field types, including text IDs such as `001`. To preserve those types with current importers, omit the empty timestamp column from the export or supply a valid timestamp if one is available.

### Parameters

- **`file_name`**: _optional_ The JSON file name, default is `keplergl_map.json`.
- **`data`**: _optional_ A data dictionary `{"name": data}`. Defaults to the widget's data. The same dataset-id rules as `.save_to_html()` apply.
- **`config`**: _optional_ Map config dictionary. Defaults to the widget's current config. `mapState` is the camera the imported map uses.
- **`json_encoder`**: _optional_ Fallback for values JSON cannot encode, such as `datetime` on a GeoDataFrame. Defaults to `str`. Pass `None` to raise on those values.
- **`app_name`**: _optional_ Name stored in the file's `info` block. If `None`, uses the value set at widget creation.

### Examples

```python
# this saves the current map for kepler.gl to import
map_1.save_to_json(file_name='first_map.json')

# the dataset name should be the dataId used by the saved layers
map_1.save_to_json(data={'data_1': df}, config=config, file_name='first_map.json')
```

## `.save_to_image()`

Save a PNG of the map from a Jupyter notebook or a plain Python script. The call does not need a displayed widget. It renders the same data and config as `save_to_html()` in headless Chromium, then runs kepler.gl's Export Image action. The PNG is the map (and, optionally, its legend or charts), not a screenshot of the notebook UI.

Install the browser extra once:

```bash
pip install 'keplergl[image]'
python -m playwright install chromium
```

The capture loads kepler.gl and basemap tiles from the network. Mapbox styles need a Mapbox token. Leave the token empty for free MapLibre styles.

### Parameters

- **`file_name`**: _optional_ PNG path. Defaults to `keplergl_map.png`. Pass `None` to return the bytes without writing a file.
- **`width`**: _optional_ Image width in pixels. Defaults to `1280`. This is the PNG size, not the notebook widget height. Each edge must be from 1 to 8192, and `width * height` cannot exceed 25,000,000.
- **`height`**: _optional_ Image height in pixels. Defaults to `720`.
- **`legend`**: _optional_ If `True`, draw the map legend on the image. Defaults to `False`.
- **`charts`**: _optional_ If `True`, draw charts on the image. Defaults to `False`.
- **`transparent_background`**: _optional_ If `True`, omit the basemap and keep a transparent PNG background. Defaults to `False`.
- **`data`**, **`config`**, **`center_map`**, **`mapbox_token`**, **`json_encoder`**, **`app_name`**, **`theme`**: Same as `save_to_html()`. A script that never displayed the widget uses the config you pass in. With no saved latitude and longitude, the map is fit to the data.
- **`timeout`**: _optional_ Seconds to wait for the map to render after kepler.gl loads. Defaults to `90`.

The method returns the PNG bytes and, unless `file_name` is `None`, writes them to that path.

### Examples

```python
# from a script or a notebook; no widget has to be on screen
map_1.save_to_image(file_name='first_map.png')

# a fixed size for a report, with the legend
png = map_1.save_to_image(file_name='report.png', width=1600, height=900, legend=True)

# bytes only, for a PDF or another file you assemble yourself
png = map_1.save_to_image(file_name=None, width=1280, height=720)
```

[save_widget_state]: https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/jupyter_save_state.png
