# kepler.gl for Jupyter

[![PyPI version](https://img.shields.io/pypi/v/keplergl.svg)](https://pypi.org/project/keplergl/)
[![PyPI prerelease](https://img.shields.io/pypi/v/keplergl.svg?include_prereleases&label=prerelease)](https://pypi.org/project/keplergl/#history)

This is the [kepler.gl](http://kepler.gl) Jupyter widget, an advanced geospatial visualization tool for rendering large-scale interactive maps in Jupyter Notebook and JupyterLab.



## Installation

```shell
pip install keplergl
```

### Prerequisites
- Python >= 3.9
- JupyterLab >= 4.0 or Notebook >= 7.0

## Quick Start

```python
from keplergl import KeplerGl

# Create a map
map = KeplerGl(height=400)

# Add data
map.add_data(data=df, name='my_data')

# Display the map
map
```

## Features

- **Multiple data formats**: Load CSV, GeoJSON, Pandas DataFrame, GeoPandas GeoDataFrame, and PyArrow Table
- **GeoArrow support**: Use `use_arrow=True` for faster data loading and rendering with large datasets
- **GeoDataFrame datetime support**: GeoDataFrames with `datetime` columns are serialized automatically — no manual conversion needed
- **Empty geometry handling**: GeoDataFrames with empty or all-null geometry columns are handled gracefully
- **Trip GeoJSON**: `geodataframe_to_trip_geojson()` groups point rows by trip, sorts them by time, and builds LineStrings whose coordinates are `[longitude, latitude, altitude, timestamp]`
- **Theme customization**: Set the UI theme to `"light"`, `"dark"`, or `"base"` via the `theme` parameter
- **App name customization**: Set a custom application name with `app_name` — displayed in the side panel header and used as the HTML `<title>` when exporting
- **HTML export**: Export maps to standalone HTML files with `save_to_html()`, supporting custom themes, app names, and a configurable JSON encoder for non-native types
- **Kepler JSON export**: Export datasets and config together with `save_to_json()` so kepler.gl can import the map, including layer bindings and the saved camera
- **Image export**: `save_to_image()` writes a PNG from a notebook or a plain Python script. It re-renders the map in headless Chromium and does not require a displayed widget. Install it with `pip install 'keplergl[image]'` and `python -m playwright install chromium`

## Documentation

For full documentation, visit [https://docs.kepler.gl/docs/keplergl-jupyter](https://docs.kepler.gl/docs/keplergl-jupyter).

## AI Assistant Skill Setup

If you use AI coding assistants, add your project skill/instructions file in this directory:

- **Claude Code**: `CLAUDE.md`
- **Codex-compatible tools**:
  - `AGENTS.md` for workspace-wide instructions
  - `.agents/skills/<skill-name>/SKILL.md` for reusable Codex skills

You can keep `CLAUDE.md` and `AGENTS.md` content aligned so both tools use the same project guidance.

For Codex skills, a minimal structure is:

```text
.agents/skills/keplergl-python/
├── SKILL.md
├── assets/
│   ├── keplergl-icon-small.svg
│   └── keplergl-icon-large.png
└── agents/
    └── openai.yaml
```

You can source icon assets from existing repository art, for example:

- `website/src/static/favicon.png`

And reference them in `.agents/skills/<skill-name>/agents/openai.yaml`:

```yaml
interface:
  icon_small: "../assets/keplergl-icon-small.svg"
  icon_large: "../assets/keplergl-icon-large.png"
```

## License

MIT
