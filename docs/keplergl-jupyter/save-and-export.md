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

[save_widget_state]: https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/jupyter_save_state.png
