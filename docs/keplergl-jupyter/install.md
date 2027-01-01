# Installation

## Prerequisites

- Python >= 3.9
- JupyterLab >= 4.0 or Notebook >= 7.0

## Install with pip

```bash
$ pip install keplergl
```

The widget is built on [anywidget](https://anywidget.dev/) and works out of the box in modern Jupyter environments — no extra `nbextension` or `labextension` install steps are needed.

## Map images

`save_to_image()` writes a PNG from a notebook or a plain Python script. It needs Playwright's Chromium in addition to the widget:

```bash
$ pip install 'keplergl[image]'
$ python -m playwright install chromium
```

## Upgrading

```bash
$ pip install --upgrade keplergl
```

Restart the kernel afterwards so that Python loads the new version. There is no need to refresh the page. Maps and configs saved with v0.4 still open in v0.5.

### Changes from v0.4 to v0.5

- **Smaller symbols away from the equator.** Points, icons and clusters now draw the same radius at every latitude, where v0.4 drew them larger away from the equator. The difference is about 22% in San Francisco. Increase the layer's radius to get the old size back.
- **Colored layers.** A layer that the map creates for you uses a numeric column for its color when the data has a suitable one. Layers in a saved config keep their colors.
- **One layer for icon data.** Data with an icon column gets an icon layer without a second point layer on top of the same coordinates.
- **Assigned configs replace.** On a displayed map, `map_1.config = config` replaces each part of `visState` that the config contains, such as `layers` or `filters`. See [Save and Load Config](config.md).
- **`use_arrow` applies to one dataset.** `add_data(..., use_arrow=True)` no longer changes how the map's other datasets are sent. Use `KeplerGl(use_arrow=True)` for all of them.
- **`save_to_html()` keeps your view and height.** The file opens at the saved view instead of fitting the data, and uses the widget height if you set one. Pass `center_map=True` to fit the data. See [Save and Export Map](save-and-export.md).
- **Larger notebooks.** The widget is bigger, so a notebook saved with its widget state grows by about 7 MB.

### New in v0.5

- [`save_to_json()`](save-and-export.md) saves the data and config in one file that kepler.gl can open.
- [`save_to_image()`](save-and-export.md) saves the map as a PNG.
- [`geodataframe_to_trip_geojson()`](data-formats.md) turns timestamped points into trips.
