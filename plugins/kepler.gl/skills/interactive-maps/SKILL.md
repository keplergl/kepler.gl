---
name: interactive-maps
description: Create interactive geographic maps and downloadable HTML files from coordinates, CSV or GeoJSON. Use when the user wants to map locations, store visits, pickup heatmaps, regional rates, routes and GPS trips, including “把门店画在地图上” and “上车点集中在哪儿”. Route Python scripts and DataFrames to keplergl-python and editable browser sessions to live-map. Exclude diagrams and directions.
---

# Create a geographic map

For locations, density or regional data, deliver an interactive kepler.gl HTML map by default. For a connected native WebMCP page use kepler-gl-app. For a new editable browser map, use live-map if installed. Otherwise, in a native WebMCP browser, open https://kepler.gl/demo and continue with kepler-gl-app once the page has registered its map tools.

## Common maps

Inspect the header and a few rows. Identify the layer type, required fields and expected row count, then run the bundled renderer directly. It uses only the Python 3.9+ standard library. No pip, virtual environment, package probe, imports of keplergl, or hand-written HTML are needed. Resolve SCRIPT to the absolute [scripts/render.py](scripts/render.py) **in this skill folder**. Run one matching command from the data directory.

```sh
python3 "$SCRIPT" point locations.csv map.html --color-by sales
python3 "$SCRIPT" heatmap locations.csv density.html
python3 "$SCRIPT" hexagon locations.csv counts.html
python3 "$SCRIPT" geojson districts.geojson rates.html --color-by rate
```

Explicit flags override the corresponding recipe fields. Point, heatmap and hexagon presets default to lat and lng. Use --lat latitude --lng longitude for other column names. Use --color-by only for a numeric point or GeoJSON field. For routes, pass a JSON file as the first argument containing `{"version":1,"layer":"arc","columns":{"lat0":"from_lat","lng0":"from_lng","lat1":"to_lat","lng1":"to_lng"}}`. Use a new output filename.

If asked where locations cluster, generate the map first, then summarize concentrations from the data. Report any transformations or excluded rows. HTML embeds the data and needs network access for libraries and basemaps. Keep private output local. If generation fails, fix the input or explain the failure before switching engines.

## Custom maps

For a Python script, DataFrame, Parquet, multiple layers or other custom work, follow [keplergl-python](../keplergl-python/SKILL.md) and its layer references. Check untrusted strings for script delimiters before embedding them.

## Before your final message

Check the output exists, the embedded dataset has the expected count and every requested layer references the correct fields. Open it when possible and check rendering. Give the file link, show any omitted records or transformations, and distinguish a successful export from a verified browser rendering.
