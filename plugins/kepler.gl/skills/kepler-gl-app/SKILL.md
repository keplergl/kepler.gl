---
name: kepler-gl-app
description: Inspect and edit layers only on an already attached native WebMCP map or separately configured map server (“在已连接的 WebMCP 地图中调整图层”). Reuse that page and its available tools without opening a tab. Use live-map for sessions started by the Live bridge or requests to open a new editable browser map.
---

# Kepler map management

Create and configure kepler.gl map layers from datasets, animate them over
time, compare them side by side, change the basemap, update layer colors,
load data from a URL, add columns to existing datasets, and read the current
map boundary. These are direct map-mutation operations on the kepler.gl map
surface.

## When to use

Use this skill when the user wants to create or reconfigure map layers, change
the appearance or configuration of the map itself, animate data over time, or
compare layers side by side. Examples:
- "Show the shops as points colored by visits"
- "Create a heatmap of the pickup locations"
- "Animate the trips over time"
- "Compare the 2019 and 2024 layers side by side"
- "Change the basemap to dark/satellite/positron"
- "Update the color of the layer to blue"
- "Load data from this URL"
- "Add a new variable / column to an existing dataset"
- "Change a column's type (e.g. make NOSOUTH a string)"
- "Rename a column on the existing dataset"
- "What's the current map boundary/extent?"
- "Save this view as a bookmark and animate a tour between locations"
- "Add a label or ruler to this map, then fade it as I zoom"
- "Show contours, a Zarr forecast, or a Voronoi mosaic"
- "Only show trips over 5 km", "Filter the points to this polygon"

Do NOT use this skill for analysis beyond map mutation — spatial statistics,
spatial joins, colocation, boundary fetching, or charts. Those belong to
your host's analysis skills (e.g. a spatial-analysis skill), not this one.

## Commands at a glance

| command                  | purpose                                                        |
| ------------------------ | -------------------------------------------------------------- |
| `map.add-layer`          | Add a layer (point, flow, flowField, h3, arc, trip, hexagon, grid, cluster, heatmap, geojson, line, s2) to the map. |
| `map.get-layer-order`    | Read stable layer IDs in stacking order, topmost first, including hidden layers and group structure. |
| `map.create-layer-group` | Group existing `layerIds` under a `label`, preserving their relative order; returns `groupId`. |
| `map.move-layer-to-group` | Move one `layerId` to an existing `groupId`, or use `groupId:null` for the top level. |
| `map.ungroup-layers` | Dissolve `groupId` without deleting its members. Read group IDs from `map.get-layer-order`. |
| `map.reorder-layers`     | Set `layerIds` to every current layer ID exactly once, topmost first; keep each group contiguous. |
| `map.set-layer-visibility` | Show or hide layers by `layerIds`, or whole groups by `groupIds`, keeping their settings. |
| `map.remove-layer`       | Remove `layerId` with native cleanup, keeping its dataset and other layers. |
| `map.remove-dataset`     | Remove `dataId` and its layers with native cleanup; `dryRun:true` previews `affectedLayerIds`. |
| `map.filter`             | List, create, update or remove number, category, boolean and polygon filters. |
| `map.add-time-filter`    | Animate a NON-trip layer over a TIMESTAMP column.              |
| `map.time-filter`        | Create, inspect and update shared timestamp/start-end filters. |
| `map.data-playback`      | Inspect, play, pause, seek or reset a native data clock.        |
| `map.toggle-time-filter` | Show/hide the enlarged time controller at the bottom of the map. |
| `map.split-view`         | Compare layers side by side or with a swipe divider.           |
| `map.get-layer-options` | Inspect editable visual settings, values, ranges and choices. |
| `map.set-layer-options` | Patch visual settings or Zarr variable/dimension/axis selections. |
| `map.get-layer-labels` | Inspect field-bound labels, native styles and supported fields/offsets. |
| `map.set-layer-labels` | Replace ordered field-bound labels and configure their native appearance. |
| `map.get-tooltip-fields` | Inspect the ordered tooltip fields and formats of a dataset or one layer. |
| `map.set-tooltip-fields` | Select and order tooltip fields for a dataset or one layer. |
| `map.update-layer-color` | Update an existing layer's color palette.                      |
| `map.set-basemap`        | Change the basemap style.                                      |
| `map.set-view-mode`      | Switch between the flat 2D map, the tilted 3D map and the 3D globe. |
| `map.load-data`          | Load a URL or bridge-local file; then call `map.add-layer`.   |
| `map.open-project`       | Replace the map with a saved-map JSON URL or bridge-local file. |
| `map.save-project`       | Export complete saved-map JSON as a retrievable MCP artifact. |
| `map.get-project-status` | Inspect or wait for an MCP-opened project to finish loading. |
| `map.save-data`          | Save a DuckDB table as a map dataset (no layer — call `map.add-layer`). |
| `map.add-column`         | Add a column to an EXISTING dataset in place (copy or expression). |
| `map.create-table`       | Create a NEW dataset via SQL (original untouched — call `map.add-layer`). |
| `map.get-dataset-context` | List all loaded datasets with their fields and layer configurations. |
| `map.get-boundary`       | Read the current map view's bounding box.                      |
| `map.load-tileset`       | Import vector/raster tiles, WMS, ArcGIS, 3D tiles or a bitmap (then call `map.add-layer`). |
| `map.load-zarr`          | Import a remote Zarr store's metadata (then call `map.add-layer`). |
| `map.camera-bookmarks`   | List, save, remove, or go to a saved camera view.               |
| `map.camera-tour`        | Get/set location-animation stops, seek, play or pause. |
| `map.export-video`       | Discover formats, start/cancel exports, poll progress, and retrieve finished videos. |
| `map.property-transitions` | Discover, inspect, add, update, or remove timed layer/annotation/effect/filter blocks. |
| `map.get-effects`        | List supported effects, parameter definitions and current settings. |
| `map.set-effect`         | Create, patch, enable or disable a native effect by ID. |
| `map.add-annotation`     | Add a styled geographic annotation or viewport caption/readout. |
| `map.get-annotations`    | Read annotation ids, locations, viewport placement, readouts and effective styling. |
| `map.update-annotation`  | Edit an annotation by id while preserving omitted settings. |
| `map.remove-annotation`  | Remove an annotation and clean up its zoom-fade targets. |
| `map.set-zoom-fade`      | Enable zoom fades and configure layer/annotation controllers. |

### Complete projects

Use `map.open-project` with `{"url":"https://example.com/map.json"}` to reopen a
saved kepler.gl project. The stdio bridge also accepts
`{"filePath":"/absolute/path/map.json"}` for an explicitly selected JSON file.
Opening replaces the current map and waits for dataset registration. Check the
result's `status` and `warnings`; failures or cancellation can leave a partial
map. Invalid legacy effect tracks are reported by effect ID, type, and parameter.
Do not infer missing animation durations: ask the user before recreating a track.

Use `map.save-project` with
`{"dataMode":"embedded","includeCredentials":false}` for a portable snapshot of
loaded tabular data. Use `dataMode:"references"` to retain supported source URLs;
local datasets stay embedded. Tiles, bitmaps, Zarr stores, and basemaps remain
remote dependencies. Embedded export reports datasets that cannot be embedded.

`includeCredentials` is required. With `false`, recognized credential fields and
URL credentials in config/metadata are omitted. Dataset cells and unrecognized
custom secret fields are not scanned. Set it to `true` only when the user wants
stored credentials included. Protected references may need credentials on reopen.

The stdio bridge returns `artifact.uri` and an MCP resource link. Retrieve it with
HTTP GET or MCP `resources/read`, and download it before the server stops or its
10-artifact / 100 MiB retention limit evicts it. Browser-only hosts receive the
artifact JSON text. Host integrations must provide `KeplerContext.getKeplerState`
for export and custom-basemap import, return the task middleware completion promise
from `dispatch`, and reuse one context per map across agent surfaces so overlapping
imports are rejected. The demo app supplies these integrations.

Prefer an available map tool to clicking the UI. Direct MCP tools take
their command input object as arguments. On hosts with a command dispatcher,
pass `{commandId, input}` in the envelope described by that host. The stdio bridge
lists the full catalog before a page connects, but calls require a connected page.
Once connected, the page supplies the actual catalog. The demo omits the DuckDB-backed
`map.create-table`, `map.add-column`, and `map.save-data` in both browser WebMCP
and the bridged demo session.

`map.add-layer` also accepts `contour`, `donut`, `voronoi`, and `zarr`, with their
options described below. The stdio bridge replaces the namespace dot with
an underscore: for example, `map.camera-bookmarks` becomes
`map_camera-bookmarks`. Dispatchers use the dotted command IDs.

## Picking a layer type

- Individual locations → `point` (`cluster` for zoom-out density, `heatmap`
  for continuous intensity).
- Density without precomputed cells → `grid` or `hexagon` (auto-binned).
- Pre-aggregated H3 cells → `h3`.
- Origin→destination flows → `flow` (a dedicated flow layer with locations, clustering and weighted edges; requires two point lat/lng pairs — source + destination). Fall back to `arc` only when you want straight great-circle lines between points. For weighted flows optionally pass the magnitude column as `countColumn`.
- Vector fields — wind, currents, downhill terrain flow → `flowField`, animated streamlines over one vector per sample point. This is **not** `flow`: `flow` joins an origin pair to a destination pair, `flowField` draws many short lines through a field of vectors.

- Polylines / polygons → `line` / `geojson`. A decoded GEOMETRY `geom`
  column can be rendered directly with `geojson` — do NOT convert it to
  lat/lon columns or build an intermediate table. For geojson datasets use
  geometryColumn `"_geojson"`.
- Point styling for a geometry column → `point` with `geometryColumn`. Lines and
  polygons are drawn at their centroid.
- Time-animated movement → `trip`.
- Scalar levels or point-count contours → `contour` with optional `contour.weightColumn`.
- Composition of several numeric fields per location → `donut` with `donut.categories`.
- Nearest-site cells → `voronoi` with optional `voronoi.boundsPadding`.
- Multidimensional raster slices → `map.load-zarr`, then a `zarr` layer.

## Field-bound labels and tooltip fields

Use `map.get-layer-labels` with `{"layerId":"points"}` to inspect labels and
available fields, then `map.set-layer-labels`, for example:

```json
{"layerId":"points","labels":[{"field":"month","size":24,"color":[255,255,255],"anchor":"middle","alignment":"top"}]}
```

`labels` replaces the ordered list; `[]` clears it. Omitted appearance settings
retain a matching field's current style or use native layer defaults. Supported
settings include size, weight, color, anchor, alignment, outline, background and
collision handling. Point, icon, GeoJSON (GeoJSON column mode), H3 and trip labels read dataset fields
and follow native filtering/playback. Cluster, grid and hexagon labels support
only their synthetic `pointCount` field. Only those aggregation labels support
explicit pixel `offset`; row labels use native anchor/alignment positioning.
Check `supported`, `offsetSupported` and `availableFields` before configuring.

Pass several names to show them together, one per line: `{"field":["month","count"]}`.
Point labels can rotate by a numeric field in degrees with `angleField`, or `null` to
stop; `angleFields` lists the choices.

Use `map.set-tooltip-fields` with
`{"dataId":"provinces","fields":["province","capital","population"]}` to
select fields in display order; `[]` clears that dataset's selection. Names are
case-sensitive and validated against the dataset. Existing formats, other
datasets and interaction settings (including tooltip enabled state) are retained.
`map.get-tooltip-fields` with `{"dataId":"provinces"}` reads back the ordered
`{name, format}` entries and available fields. Pass `layerId` instead of `dataId`
to give one layer its own fields; `"fields": null` returns it to the dataset's.
Layers that show summaries or images do not support this. Native project save/open preserves
both label settings and tooltip order.

## Color configuration

- `colorBy` is case-sensitive and must match the column name exactly.
- `simpleColor` is the string `"[r, g, b]"` (e.g. `"[255, 64, 0]"`), not an array.
  It is a single static color for ALL features — NEVER use it for data-driven
  coloring; use `colorBy` + `colorType` + `colorMap` for that.
- For continuous data use `colorType: "breaks"` with a `colorMap` whose last
  entry has `value: null` (the color for the highest bucket):
  `[{value: 0, color: "#fee5d9"}, {value: 50, color: "#fcae91"}, {value: 100, color: "#fb6a4a"}, {value: null, color: "#de2d26"}]`
- For categorical data use `colorType: "unique"`:
  `[{value: "retail", color: "#1f77b4"}, {value: "restaurant", color: "#ff7f0e"}]`
  HARD RULE: the `value`s MUST be the actual unique values in the column.
  Classify the variable with your host's classification tool first and use the
  returned unique values verbatim. NEVER guess category labels from the column
  name — `map.add-layer` rejects values that do not exist in the data.
- For `heatmap`, only `colorRange` (from `colorMap`) takes effect.
- To compute the break values, classify the variable with your host's
  classification tool first and pass the returned breaks as the `colorMap`
  values.
- Generate ColorBrewer-style palettes automatically when the user does not
  specify colors.

### Suggested palettes

- Sequential green: `#ffffcc #c2e699 #78c679 #31a354 #006837 #004529`
- Sequential red: `#fee5d9 #fcae91 #fb6a4a #de2d26 #a50f15`
- Categorical (Tableau 10): `#1f77b4 #ff7f0e #2ca02c #d62728 #9467bd #8c564b`

## Workflow

### 1. Create a layer (`map.add-layer`)

Point layer colored by a continuous variable:

```json
{
  "datasetName": "shops",
  "layerType": "point",
  "layerName": "Shops by visits",
  "colorBy": "visits",
  "colorType": "breaks",
  "colorMap": [
    {"value": 3, "color": "#ffffcc"},
    {"value": 10, "color": "#c2e699"},
    {"value": 25, "color": "#78c679"},
    {"value": 50, "color": "#31a354"},
    {"value": 100, "color": "#006837"},
    {"value": null, "color": "#004529"}
  ]
}
```

Point layer with a uniform color:

```json
{
  "datasetName": "pizza_stores",
  "layerType": "point",
  "layerName": "Pizza stores",
  "simpleColor": "[255, 64, 0]"
}
```

H3 layer:

```json
{
  "datasetName": "visits_h3_r9",
  "layerType": "h3",
  "layerName": "Visits density (h3 r9)",
  "colorBy": "visit_count",
  "colorType": "breaks",
  "colorMap": [
    {"value": 100, "color": "#fee5d9"},
    {"value": 500, "color": "#fcae91"},
    {"value": 2000, "color": "#fb6a4a"},
    {"value": 10000, "color": "#de2d26"},
    {"value": null, "color": "#a50f15"}
  ]
}
```

`map.add-layer` returns `dateTimeColumns` when the dataset has TIMESTAMP/DATE
fields. Only TIMESTAMP fields can animate; convert date-only fields first.

### Layer Range Options

`map.get-layer-options` lists scalar settings and numeric ranges for the selected
layer. Settings marked `isRanged: true` take exactly two finite numbers; `value`
is the current pair and `range` gives the inclusive limits for each endpoint.
Use `map.set-layer-options` with `options: {"radiusRange": [1, 8]}` for Point or
GeoJSON point sizing, or pass the same `options` to `map.add-layer`. The pair
controls the output sizes when the corresponding size field is selected.
Other supported ranges, such as GeoJSON `sizeRange`/`heightRange`, grid
`percentile`, and H3 `coverageRange`, are discovered from the layer's own settings.
Invalid options reject the whole update and preserve the previous values.

### Settings Driven by a Field

`map.get-layer-options` lists the field settings of a layer with their eligible
fields: `sizeField`, `heightField`, `radiusField`, `coverageField`, `weightField`
and others, depending on the layer. Pass a field name in `options`, or `null` to
clear it. Heights also need `enable3d`. For colors, use `map.update-layer-color`.

- **Point opacity:** `fillOpacityField` with `fillOpacityScale` `linear` (maps the
  field to `fillOpacityRange`) or `identity` (values are already 0–1).
- **H3 hillshade (experimental):** `hillshadeField` names an elevation field in
  meters; adjust with `hillshadeIntensity` and `hillshadeAzimuth`, and pass `""` to
  turn it off.
- **Fill patterns by category:** on GeoJSON polygons, set `fillPatternField` and
  optionally assign patterns with `fillPatterns`. `[]` returns to automatic patterns.
- **3D models by category:** on `3D` layers, set `modelField` and `models`. Use a
  `model` from `galleryModelIds` or a glTF/GLB `url`, with optional `scale` and
  `angles`. The field can also hold model ids or URLs itself.

```json
{"layerId":"zones","options":{"fillPatternField":"use"},"fillPatterns":[{"values":["park"],"pattern":"dots"}]}
```

```json
{"layerId":"vehicles","options":{"modelField":"type"},"models":[{"values":["bus"],"url":"https://example.com/bus.glb","scale":2}]}
```

Assignments must name values that exist in the data, and changing the field clears them.

### Point Size Units

Point, Icon and GeoJSON point layers accept `sizeUnits` in `map.set-layer-options`
or `map.add-layer.options`. The layer panel has no control for it.

- `auto` (default): the layer's own zoom scaling.
- `pixels`: constant screen size at every zoom.
- `meters`: ground size, for example a 2 km radius.
- `common`: meters at the equator. Sizes stay constant relative to the flat map at
  every latitude. On a globe this is the same as `meters`.

Set the radius in the same call, for example `{"sizeUnits": "meters", "radius": 2000}`.
The units also apply to `radiusRange` when a size field is set. `meters` and
`common` accept radii up to 10,000,000. Set a radius in the normal range again when
returning to `auto` or `pixels`. Prefer `sizeUnits` over `fixedRadius`, which needs a
size field. Stroke widths are not affected.

### Point Glow and Pulse / Ripple

Use `map.set-layer-options` with `layerId` and `options`, for example
`{"glowEnabled": true, "pulseEnabled": true, "pulseMode": "ripple"}`.
Continuous mode needs no time filter. Event pulses use `pulseTrigger: "event"`,
`pulseTimeField`, and `pulseDurationMs`, plus an enabled time filter on that
same dataset/field. Missing timestamps produce no effect. Discover settings
and ranges with `map.get-layer-options`; `map.add-layer.options` accepts the
same visual settings when creating a layer.

### Feature age bands

Points, arcs, lines, icons, H3/S2/A5/geohash cells, and GeoJSON features can fade
or change color as they age. Use
`map.set-layer-options` with a structured `ageStyle` (inspect with
`map.get-layer-options`; clear with `ageStyle: null`):

```json
{
  "layerId": "sightings",
  "ageStyle": {
    "timeField": "observed_at",
    "stops": [
      {"ageMs": 0, "opacity": 1, "color": [255, 180, 0]},
      {"ageMs": 1209600000, "opacity": 0.5},
      {"ageMs": 3024000000, "opacity": 0.2}
    ]
  }
}
```

These are 0–13, 14–34, and 35+ elapsed-day bands (one day = 86400000 ms).
Stops must start at zero and increase strictly. Each stop applies until the
next stop, including its lower boundary; the final stop has no upper limit.
Opacity multiplies the feature's existing alpha and layer opacity. Color replaces
fill, outline and arc/line endpoint RGB; an omitted channel uses the ordinary style, not the
previous stop. Hover retains its highlight color and applies age opacity.

Create an enabled time filter on that timestamp field, preferably with an
`incremental` window to keep old observations visible. Age is the upper end of
the first matching enabled filter minus the observation timestamp. Shared time
filters work when they bind this dataset and field. Without a matching filter
or timestamp field, ordinary styling is used. With an active age style, missing
or future observations are transparent. No wall clock is involved: pauses,
backward seeks, saved maps and native video frames use the same calculation.
For GeoJSON built from table columns, the first row of each feature supplies its
timestamp, matching its color fields. Age styling updates color attributes on the
CPU as the data playhead changes; very large datasets can need downsampling for
smooth playback. Paused pan/zoom reuses the color accessors and Arrow buffers.
The setting is optional and adds nothing to saved maps until it is configured.

### Heatmap 3D Surface

Set `options: {"surfaceEnabled": true, "surfaceHeight": 1000}` with
`map.set-layer-options` and use `map.set-view-mode` to tilt the map.
`surfaceLighting`, `surfaceContours`, and `surfaceContourStep` control shading
and contours. Height represents density, not terrain; these contours are
separate from the Contour layer.

### Raster Bands and Bitmap Warp

STAC rasters accept `preset`, `colormapId` and `singleBandName` in
`map.set-layer-options`; read the choices from `map.get-layer-options`. To hide high
values of a single band, set `valueThresholdEnabled` and a numeric `valueThreshold`
in source units, for example
`{"preset":"singleBand","singleBandName":"B04","valueThresholdEnabled":true,"valueThreshold":3000}`.

Bend a `bitmap` layer to fit the map with `warp`: 9 or 25 `[x, y]` points in row order,
relative to the image, from `[0,0]` at its top left to `[1,1]` at its bottom right.
Start from an even grid and move single points. Folded grids are rejected, and
`"warp": null` removes the warp.

### Filters (`map.filter`)

```json
{"action":"create","dataId":"trips","field":"distance_km","value":[5,null]}
```

- `value` keeps the matching rows: `[min, max]` for numbers (`null` means the end of
  the data), a list of exact values for strings, H3 cells and dates, or `true`/`false`.
- For a polygon, pass `polygon` as `[longitude, latitude]` points and the `layerIds` it
  applies to, without `dataId` or `field`.
- `inverted: true` keeps the other rows; `enabled: false` pauses the filter. Tile
  datasets cannot invert filters or use polygons.
- `action: "get"` lists every filter with its `filterId`; `update` and `remove` need it.
- `visibleCounts` gives the rows left by all active filters, or `null` for tiles.

Use `map.time-filter` for timestamps. To move the bounds of a number filter over time,
use `map.property-transitions` with its `filterId`.

### 2. Time animation (NON-trip layers)

When the user asks how something changed/evolved/trended over time and the
source dataset has a TIMESTAMP column, build a SINGLE layer and animate
it with `map.add-time-filter` — do NOT create a separate static layer per
time step. A stack of snapshot layers does not convey motion and clutters the
map; the animated layer is the deliverable.

- BEFORE creating any layer for a temporal request, DECLARE the expected
  layer count: a change-over-time request ⇒ exactly **1** layer. If you find
  yourself about to issue a 2nd `map.add-layer`, STOP — you have erred.
- `map.add-layer` lists both DATE and TIMESTAMP field names in `dateTimeColumns`.
  Use the dataset's field types from `map.get-dataset-context` to choose the
  TIMESTAMP field for the requested animation. If the relevant field is a DATE,
  convert it to a TIMESTAMP column first. Pass the timestamp column's name to
  `map.add-time-filter`.
- If the column is an integer/string epoch, build a real TIMESTAMP column
  first (Kepler.gl cannot handle negative epochs) — NEVER pass an
  integer/string column directly.
- `map.add-time-filter` input: `{ datasetName, dateTimeColumn, interval? }`.
  `interval` is auto-detected from the data when omitted.
- **Do not retry `map.add-time-filter` more than once.** If it fails, report
  the error and continue — do not loop.
- LAYER ORDERING: create the time-filtered layer LAST so its animation is
  not hidden behind later layers.

```json
{
  "datasetName": "earthquakes",
  "dateTimeColumn": "time"
}
```

### Shared data timelines

Use `map.time-filter` when several datasets must share a clock or records have
visibility start/end fields. Bindings use exact dataset IDs and TIMESTAMP field
names. Omit `endField` for single timestamps; use it for interval overlap.
Null end values are open-ended, following the native filter semantics.

```json
{
  "action": "create",
  "filterId": "migration",
  "bindings": [
    {"datasetId": "sightings", "startField": "observed_at", "endField": "visible_until"},
    {"datasetId": "labels", "startField": "starts_at", "endField": "ends_at"}
  ],
  "animationWindow": "point"
}
```

- `action: "get"` lists time filters; add `filterId` to inspect one.
- `action: "update"` requires `filterId`. Supplied `bindings` replace the whole
  list; omitted settings stay unchanged. Omit or clear an end field to return
  that dataset to timestamp filtering. Edits pause the filter.
- `animationWindow` accepts `free`, `point`, `incremental` or `interval`.
  `value: [start, end]` sets the selected window in epoch milliseconds inside
  the native domain; `interval` sets the histogram interval, and `enabled`
  toggles filtering.
- Results include `filterId`, aligned `bindings`, `domain`, `value`,
  `selectedTime`, window/interval settings, playback state and `visibleCounts`
  keyed by dataset ID. Counts apply all active filters, including GPU filters;
  layer-specific polygon results are unioned. A null count means the dataset
  cannot be evaluated locally. Counts represent records, not rendered trip segments.

Use `map.data-playback` with `target: {"filterId": "migration"}` or
`target: {"layerId": "<animated-layer-id>"}`:

```json
{"action": "seek", "target": {"filterId": "migration"}, "time": 1704240000000}
```

`get`, `play`, `pause`, `seek` and `reset` operate on the data timeline without
moving the camera. Seek pauses and selects `time` in native domain units;
timestamp domains use epoch milliseconds. Point windows select exactly that
time; free windows retain their width; interval windows snap to native bins.
Reset seeks the domain start. Repeating a seek produces the same native state
and counts. Layers on the shared timeline use one clock. A linked time filter
controls that clock and is identified in the result.

Zarr layers with an automatic time axis use the shared timeline. Explicit
dimension and forecast axes have independent timelines that `map.data-playback`
cannot control. Use the layer's timeline to play or pause. Use
`map.get-layer-options` to read `zarr.frame` and `map.set-layer-options`
to select a zero-based frame, for example `{"layerId":"raster","zarr":{"frame":1}}`.

`play` additionally accepts a positive `speed` multiplier and pauses competing
data clocks. Playback uses the existing native timeline behavior. Camera-tour
playback remains controlled by `map.camera-tour`.

### Trip layers (`layerType: "trip"`)

- Trip layers have **built-in** time animation. Do NOT add a
  `map.add-time-filter` for a trip layer — it is unnecessary and can break the
  animation. Use `map.data-playback` with `target: {"layerId": "<trip-layer-id>"}`
  to control its native clock.
- Strict columns: `id` (shared across a trip's waypoints), `latitude` /
  `longitude` (DOUBLE), `timestamp` (epoch milliseconds). If your epoch is in
  seconds, multiply by 1000.
- Densify sparse O-D data (interpolate lon/lat AND timestamp) or trips
  teleport.

### Flow field layer (`layerType: "flowField"`)

Animated streamlines over a vector field — wind, ocean currents, or downhill
terrain flow. Each row of the dataset is one sample point: a position plus a
direction. It is not the origin→destination `flow` layer — `flow` joins two
point pairs, `flowField` draws many short, continuously moving lines through a
field of vectors.

Pick the mode from the columns the dataset has; `map.add-layer` auto-detects
them in this order and names them in `flowField.*Column` when they differ:

| `flowField.mode` | Columns | Direction comes from |
|------------------|---------|----------------------|
| `UV` (default) | `u`, `v` (+ optional `altitude`) | east/north vector components |
| `SPEED_DIR` | `speed`, `direction` | speed plus compass direction (from) |
| `ELEVATION` | `altitude` | the downhill gradient of a height surface |

Position comes from lat/lng columns — auto-detected, or `latitudeColumn` /
`longitudeColumn` — or from a GeoJSON geometry column when the dataset has one.

Wind encoded as `u`/`v` (no extra parameters needed):

```json
{
  "datasetName": "wind_grid",
  "layerType": "flowField",
  "layerName": "Wind field",
  "flowField": {"colorBySpeed": true}
}
```

Wind encoded as speed + direction under different column names:

```json
{
  "datasetName": "wind_grid",
  "layerType": "flowField",
  "layerName": "Wind field",
  "flowField": {
    "mode": "SPEED_DIR",
    "speedColumn": "wind_speed",
    "directionColumn": "wind_dir"
  }
}
```

- `colorBySpeed: true` colors each streamline by its local speed (using the
  layer's color range); without it the streamlines use `color`. `colorBy` /
  `colorMap` do not apply to this layer.
- Do **not** add `map.add-time-filter` — the flow field animates continuously on
  its own, like a trip layer.
- Streamline density (`linesPerScreen`), `strokeWidth`, `trailLength`,
  `cycleSeconds`, `lineLifetime` and `smoothing` use tuned defaults; they are
  editable through `map.set-layer-options` (or `map.add-layer.options`).
- A field layer over a very large grid is expensive: one row per sample point is
  fine, but downsample rasters to roughly 10k–100k points before loading.

### Contour layer (`layerType: "contour"`)

Use numeric `latitudeColumn`/`longitudeColumn` or `geometryColumn`; omit them
to use detected columns. For example, call `map.add-layer` with:

```json
{"datasetName": "observations", "layerType": "contour", "contour": {"weightColumn": "temperature", "levels": 7}}
```

Omit `weightColumn` for point counts; weighted cells average finite values.
`colorByLevel` colors thresholds; set it false with `simpleColor` for one color.
Tabular `colorBy`/`colorMap` do not apply. Use regional 2D data: globe and
antimeridian-crossing contours are unsupported. These are not travel-time isochrones.

### Zarr layer (`layerType: "zarr"`)

1. Call `map.load-zarr` with `url` (the HTTP(S) store URL) and `datasetName`.
   Read its returned dataset ID, variable paths, and dimension names/sizes.
2. Call `map.add-layer` using that dataset ID, for example:

```json
{
  "datasetName": "<returned datasetId>", "layerType": "zarr",
  "zarr": {"variable": "temperature", "dimensionIndexes": {"level": 0},
    "axis": {"kind": "dimension", "dimension": "time"}, "frame": 0, "rescale": [250, 310]}
}
```

Use actual metadata names and a rescale range in the variable's units. Indexes
are zero-based; `frame` requires an explicit dimension/forecast axis. Use this
axis rather than a table time filter. To revise a layer, use
`map.set-layer-options` with its `layerId` and the same `zarr` options.
The store must allow browser access
(CORS); exports retain its URL and settings, not the remote raster data.

### Donut layer (`layerType: "donut"`)

Each ring shows how 1 to 6 nonnegative numeric fields add up at a location. Nearby
rings merge as you zoom out, and their values are summed. Position columns are
detected, or pass `latitudeColumn`/`longitudeColumn` or `geometryColumn`:

```json
{"datasetName": "plants", "layerType": "donut", "donut": {"categories": [
  {"field": "solar", "label": "Solar", "color": [246, 201, 62]}, {"field": "wind"}]}}
```

`label` defaults to the field name and `color` (RGB 0–255) to a built-in palette.
`simpleColor`, `colorBy` and `colorMap` do not apply. Set `radius`, `clusterRadius`
and `showTotal` through `options`. To change the segments later, pass the complete
list as `donut` to `map.set-layer-options`; `map.get-layer-options` returns it.

### Voronoi Mosaic layer (`layerType: "voronoi"`)

Call `map.add-layer` with `layerType: "voronoi"`, optional
`latitudeColumn`/`longitudeColumn` or `geometryColumn`, and
`voronoi: {"boundsPadding": 10}`. Standard color options map source attributes
to cells. Cells represent nearest sites in Web Mercator, not road travel time;
use regional flat-map data. Filters rebuild cells from retained sites.

### Tile, cell, model, and image layers

Use `map.add-layer` with `layerType: "a5"` or `"geohash"` and
`columns: {"token": "cell_column"}`. Icons use `"icon"` with `lat`, `lng`,
and `icon` column mappings. Models use `"3D"` with `lat`/`lng` (optional
`altitude`) or `geojson`, and `options.scenegraph` for a glTF/GLB URL.

For remote layers, call `map.load-tileset` with `datasetName`, `type`, and
`url`, then `map.add-layer` with the returned `datasetId` and `layerType`.
Types are `vectorTile` (MVT/PMTiles), `rasterTile` (STAC/PMTiles), `wms`,
`arcgisImage` (public ArcGIS MapServer or ImageServer), `tile3d` (tileset JSON), and `bitmap` (also requires `[west,south,east,north]`
`bounds`). Vector tiles optionally take `metadataUrl`. MVT tiles without readable
metadata still load, with a `warning` and no fields. STAC rasters require
`rasterTileServerUrls` unless the host configures a TiTiler server. For WMS, select a returned service-layer name using
`map.set-layer-options.wmsLayer`. For ArcGIS, pass a returned `name` (a sublayer id or raster function) as
`map.set-layer-options.arcgisLayer`; an empty string restores the default view. Preserve source URLs when exporting.

For a PMTiles archive on the MCP server machine, call `map.load-data` with `filePath`,
then `map.add-layer` with the returned `datasetId` and `layerType`. The file is not part
of a saved map.

For Google Photorealistic 3D Tiles, first configure a Google dataset and its
access token through the native 3D Tiles importer. Use that dataset's ID as
`credentialDatasetId` when calling `map.load-tileset` with `type: "tile3d"` and
`url: "https://tile.googleapis.com/v1/3dtiles/root.json"`. This reuses its key
without exposing it in tool arguments or results. Never put the key in the URL.
The referenced dataset must still be loaded and contain a Google access token;
an export with `includeCredentials: false` omits it, so configure it again
after reopening before using it as a credential reference.

### 3. Split map comparison (`map.split-view`)

- `action: "enable"` with `layerIdsForMap0` / `layerIdsForMap1`. Without the
  layer-id arrays all layers show on both panels (no comparison). Use the SAME
  `colorBy` / `colorType` for a fair comparison. `action: "disable"` returns
  to one map.
- `mode: "swipe"` lays the maps over each other with a draggable divider, placed by
  `swipePercentage` (0–100 from the left). `mode: "dual"` uses side-by-side panels.

```json
{
  "action": "enable",
  "layerIdsForMap0": ["layer_2019"],
  "layerIdsForMap1": ["layer_2024"]
}
```

### 4. Toggle the time controller

`map.toggle-time-filter` with `action: "show"` enlarges the time controller
at the bottom of the map; `action: "hide"` collapses it back to the side
panel. A time filter must already exist (created via `map.add-time-filter`).

### 5. Basemap style

```json
{ "styleType": "dark" }
```

Valid `styleType` values: `"no_map"`, `"dark-matter"`, `"positron"`,
`"voyager"`, `"satellite"`, `"dark"`, `"light"`, `"muted"`, `"muted_night"`.
If the user uses a descriptive name, map it to the closest valid `styleType`.
If the request is ambiguous, ask the user to clarify.

### 6. Layer color

```json
{
  "layerId": "layer_xxx",
  "numberOfColors": 5,
  "customColors": ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd"]
}
```

`customColors` is an array of hex color strings; `numberOfColors` must equal
its length. If the user describes colors qualitatively (e.g. "van gogh
starry night", "watercolor"), generate an appropriate palette from the
description. If the user refers to a layer by name rather than id, find the
matching `layerId` from the dataset context.

### 7. Load data from a URL or local file

```json
{ "url": "https://..." }
```

This fetches the data, parses it, and adds it to the map as a dataset. It
does NOT create a layer — call `map.add-layer` afterward to visualize the
data (with the layer type, color, and styling you want).

The dataset is named after the URL filename (e.g. `nyc.geojson`). If the
user wants a specific dataset name, pass it as `datasetName`:

```json
{ "url": "https://.../nyc.geojson", "datasetName": "NYC Neighborhoods" }
```

For an explicitly selected local file, the **stdio MCP bridge** accepts
`filePath` instead of `url` on `map_load-data`:

```json
{ "filePath": "/absolute/path/nyc.geojson", "datasetName": "NYC Neighborhoods" }
```

The path must identify one readable, nonempty regular file on the machine
running `kepler-mcp`. It is not a path on a remote client or browser's machine.
The connected map must advertise local resource support; update or reload older pages.
Supply exactly one of `filePath` and `url`; do not embed the file contents in
the call. Multi-megabyte GeoJSON and CSV files use the existing bridge's binary
HTTP transfer and format processors, with no separate user-run server. The
temporary resource is revoked when the call finishes, times out, or disconnects;
it is never saved as an externally hosted dataset source. Each local import
gets a fresh ID, preserving existing datasets and layers even for same-named files.

A successful local import waits for dataset registration and returns
`datasetId` (also in `dataInfo.id`). Pass that ID as `datasetName` to
`map_add-layer` to visualize it. A failed read, transfer, or parse reports an
error without adding a partial dataset. If registration fails, check the map's
dataset error notification for the cause. If the dataset appears later, ensure
the host's dispatch returns the task middleware completion promise.

Browser-only/WebMCP hosts still require a browser-accessible URL; browsers cannot
fetch `file://` paths. Small embedded files can use a data URL such as
`data:text/csv;base64,<base64 content>` (up to roughly 2 MiB of encoded text).
For larger local files, use the stdio bridge's `filePath` input.

For large files (over a few MB), prefer Parquet (`.parquet`) over
GeoJSON/CSV — it loads much faster and is less likely to time out. Convert
GeoJSON to GeoParquet with geopandas (`gdf.to_parquet("data.parquet")`);
kepler reads GeoParquet geometry (WKB) natively, so the map renders the
same lines.

Do NOT create a duplicate dataset just to rename it — never run
`map.create-table` with a plain `SELECT *` (or any copy) to give the loaded
data a friendlier name. `map.create-table` creates a SEPARATE new dataset and
is only for real column transformations; the rename belongs in
`map.load-data`'s `datasetName` (or in the user's hands). Use the loaded
dataset as-is and add the layer to it.

### 8. Map boundary

```json
{}
```

Returns the northwest and southeast coordinates of the current map view:
`{ boundary: { nw: [lon, lat], se: [lon, lat] } }`. When the user says
"current map view", call this to scope spatial queries to the visible area.

### 9. Add / rename / retype a column in an EXISTING dataset (`map.add-column`)

`map.add-column` adds a NEW column to an existing dataset **in place** — the
dataset keeps its name, id, color and layers, and existing columns are
untouched. The new column's values come from exactly ONE of two sources:

- `copyFromColumn` — copy an existing column's values. This is how you rename a
  column in place: to rename `fare` to `fare_amount`, add `fare_amount` copying
  `fare` (the original column stays — the command never removes columns).
- `expression` — an SQL expression computed per row, for a derived variable
  (z-score, ratio, concatenation) OR a type change:
  - z-score: `{ datasetName, newColumnName: "HR60_Z", expression: "(HR60 - AVG(HR60) OVER()) / STDDEV(HR60) OVER()" }`
  - type change: `{ datasetName, newColumnName: "NOSOUTH_str", expression: "NOSOUTH::VARCHAR" }`
    (or `CAST(NOSOUTH AS VARCHAR)`). The new column holds the cast values; the
    original column stays.

```json
{
  "datasetName": "natregimes.geojson",
  "newColumnName": "NOSOUTH_str",
  "expression": "NOSOUTH::VARCHAR"
}
```

`map.create-table` is NOT for this — it builds a separate NEW dataset and leaves
the original untouched. Prefer `map.add-column` whenever the user wants the
change to land in the existing dataset.

### View mode: 2D map, 3D map, or globe (`map.set-view-mode`)

```json
{ "mode": "globe" }
```

- `2d` — flat map, no tilt. The default for city- and region-scale data.
- `3d` — the flat map tilted (pitch 50). For extruded buildings, 3D layers and a
  more dramatic camera; it is **not** a globe.
- `globe` — the 3D globe with atmosphere. Use it when the data spans the world
  (global trips, arcs, flows, lines, points, clusters, hexagons, grids,
  GeoJSON), so the user sees the whole planet instead of a distorted flat world.

Switching to `globe` clamps zoom into the globe's range; switching back to
`2d`/`3d` restores the normal range. The camera mode is independent of the
basemap, so set both when the user asks for a "dark globe" and the like.

- **Keep `flowField`, `voronoi`, `s2`, `tile3d` and `zarr` layers off the
  globe.** They are not supported there. Create a global flow field on the 2d
  map; if the user wants a globe view of global movement, use `flow`, `arc`,
  `line` or `trip` instead, or tell them the field layer needs the flat map.
- Do not switch modes unless the user asks for it or the data's global extent
  makes it clearly better; a map that suddenly becomes a globe is surprising.

### Bookmarks (`map.camera-bookmarks`)

Save the current view with:

```json
{"action": "save", "id": "downtown", "name": "Downtown", "showControl": true}
```

Use `action: "list"`, or `"go-to"`/`"remove"` with the bookmark ID. Saving an
existing ID updates it in place. Supply `camera` to save explicit longitude,
latitude, zoom, bearing, and pitch. Bookmarks restore only the camera.
Globe navigation uses globe camera constraints. Split-map navigation targets
the primary pane and respects viewport sync and zoom lock. Go-to and implicit
camera capture need the host's live map state. Use `action: "show-control"`
with `showControl` to change visibility without resaving bookmarks.

### Camera tours (`map.camera-tour`)

Use `action: "set"` with ordered `stops`, each containing `id`, `name`,
`camera` (longitude, latitude, zoom, bearing, pitch), `holdDurationMs`, and
`travelDurationMs`. Durations are nonnegative milliseconds; hold precedes
travel to the next stop, and the last travel duration is ignored.

Use `action: "get"` before extending a tour: set replaces all stops, and `[]`
clears it. `action: "seek"` with `elapsedMs` pauses and moves along the tour.
`action: "play"` resumes (or restarts at the end); `"pause"` stops the clock.
Playback works with the side panel closed and pauses on manual navigation.
Globe tours use globe camera constraints, and split-map navigation targets
the primary pane while respecting viewport sync and zoom lock. Play and seek
need the host's live map state. Tours animate the view, not dataset features:
do not add a time filter for camera movement. To place a stop at a bookmark or
annotation, build an explicit camera snapshot using its coordinates and desired
zoom, bearing, and pitch; stops do not link to the source object.

### Video exports (`map.export-video`)

Call `{"action":"capabilities","width":1920,"height":1080}` first. It reports
formats supported by the connected browser at that size, preset dimensions,
frame rates, and the duration limit. Native exports currently run at 30 fps.

Start an export without opening the dialog:

```json
{"action":"start","settings":{"width":1920,"height":1080,"durationMs":20000,"frameRate":30,"format":"webm-native","cameraAnimation":true,"dataAnimation":true}}
```

Choose `webm-native` only if advertised; otherwise use `webm`. Camera and data
animation default to true and use the project's existing camera tour, enlarged
or synced time filters, and animated layers. Configure them before starting.
Property transitions, effects, annotations, and swipe settings follow the native
renderer. The visible map's timeline and export settings stay unchanged.
Durations are rounded up to a frame boundary (at most 1/30 second).

The start response contains `jobId`. Poll `{"action":"status","jobId":"..."}`
for `progress` (0–1) and `queued`, `rendering`, `encoding`, `succeeded`, `failed`,
or `cancelled`. Stop with `{"action":"cancel","jobId":"..."}`. Read an
error on failed jobs before retrying. Keep the map connected while rendering;
disconnecting cancels active work. Only one job can render at a time.

On success, the stdio bridge returns a downloadable `kepler://video/...` MCP
resource and a `filePath` on the MCP server. Read it with MCP `resources/read`,
or use the local file artifact. Browser-only hosts return a browser Blob URL;
it is not accessible on another machine. `action:"read"` is the bounded chunk
transfer for hosts implementing their own artifact transport. Save completed
files promptly: browser jobs and bridge resources retain at most five exports
and 256 MiB, and bridge files are removed when the server closes.

### Effects (`map.get-effects`, `map.set-effect`)

Call `map.get-effects` with `{}` to inspect `supported` effect types and their
parameter names, types, bounds and declared defaults, plus current `effects`
(IDs, enabled states and actual values) and `effectOrder`.

Create Surface Fog as reflective water with `map.set-effect`:

```json
{"id":"water","type":"surfaceFog","parameters":{"height":120,"fogColor":[40,120,190],"pattern":true}}
```

`height` is elevation in meters, `fogColor` is RGB 0–255, and `pattern` enables
water reflections. `thickness` controls the underwater color/visibility
transition in meters. Use the native parameter names, not `elevation`, `color`
or `reflection` aliases.

Patch only the elevation with `{"id":"water","parameters":{"height":180}}`.
Omitted settings, enabled state and animation tracks are preserved. Disable with
`{"id":"water","isEnabled":false}` and re-enable with `isEnabled:true`.
New effects require `type` and default to enabled; existing IDs cannot change type.
Use IDs from discovery when editing effects created in the UI. The app permits
one Light & Shadow and one fog effect (Surface or Distance), even when disabled.

Values must match the discovered types (`checkbox` means boolean). Native
validation clamps numbers/components to their bounds and resets wrong-length
color/vector arrays to defaults. Unknown types/parameters and invalid value
types return errors without changing the map. Read back normalized values with
`map.get-effects`, then use `map.render-preview` to inspect the native rendered
map. Fog and shadows are not rendered in globe mode. Existing animation tracks
can override static values during playback; inspect them with
`map.property-transitions`.

### Timed property transitions (`map.property-transitions`)

Call `{"action": "discover"}` to find eligible targets and properties. Use an
existing target's returned ID and property names; a target is
`{"type": "layer" | "annotation" | "effect" | "filter", "id": "<id>"}`. Number
filters offer `rangeMin` and `rangeMax`. Discovery may
be restricted with `target`. Call `action: "get"` with a target (and optional
`property`) to inspect saved blocks before editing.

Add one block using `action: "add"`, `target`, `property`, and `block`:

```json
{"action":"add","target":{"type":"annotation","id":"lava-label"},"property":"opacity","block":{"id":"reveal","startTimeMs":2000,"endTimeMs":5000,"startValue":0,"endValue":1,"easing":"easeInOut"}}
```

Use `action: "update"` with `blockId` and `changes` containing only the timing,
value, or easing fields to revise. IDs remain stable. Remove one block with
`action: "remove"`, `target`, `property`, and `blockId`. Edits preserve other
tracks and camera stops. Blocks on one property cannot overlap. Times are
nonnegative elapsed milliseconds; equal start/end times make an instant change.
Values use the discovered property's native units, RGB triples, or numeric effect
vectors matching the descriptor's default value length. Effect values clamp to
native bounds; layer and annotation values must be within their declared range.
Opacity is a 0–1 multiplier. Easing is `linear` or `easeInOut`. Edits pause playback.

These are the native Animation editor tracks, shared by preview, saved projects,
and video export. They are independent of dataset time filters. The command
animates existing effects; use `map.set-effect` to create effects or change
static settings. Use `map.camera-tour` for camera stops and playback, and
`map.export-video` to produce a video.

### Annotations (`map.add-annotation`, `map.get-annotations`, `map.update-annotation`, `map.remove-annotation`)

Pick an unused id without colons. Pass longitude first, then latitude, optionally
altitude in meters. Create a text label:

```json
{"id":"civic-center","kind":"text","anchorPoint":[-122.4,37.8],"label":"Civic Center"}
```

Use `kind: "point"` for a geographic callout. For example, label an island with
large text and place the leader above and to the right of its anchor:

```json
{"id":"hawaii","kind":"point","anchorPoint":[-155.5,19.6,30],"label":"Hawaiʻi","fontSize":32,"textColor":"#FFFFFF","textAlign":"center","textSide":"right","textVerticalPosition":"above","armLength":80}
```

`fontSize` is a positive number of pixels; `textColor` and `lineColor` use
`#RRGGBB`. `textAlign` accepts `left`, `center`, `right` or `justify`.
Leader placement uses `textSide` (`left`/`right`), `textVerticalPosition`
(`above`/`below`), `armLength` (nonnegative pixels), and optional `angle`
(-180 to 180 degrees). Placement changes use the same native leader angles
as the annotation panel; an explicit angle controls the leader directly.
`lineWidth` is nonnegative, and `textVerticalAlign` accepts `top`, `middle`
or `bottom`. Leader settings apply to point, arrow and circle annotations.

For a distance ruler, use `kind: "ruler"` and provide both `anchorPoint` and
`endPoint`. The distance is shown by default; an optional `label` adds a
caption. For a dashed or dotted line, set `lineStyle`, e.g.
`{"dash":"dashed"}`; it does not change the distance format. To show movement
from `anchorPoint` to `endPoint`, use `{"dash":"arrows"}`: arrowheads along the
path replace the line. `arrowScale`, `arrowWidth` and `arrowSpacing` adjust them,
and `lineColor` colors them. Specify `mapIndex` (0 or 1) only to pin the annotation to a split-map
pane. `isVisible` controls visibility.

A ruler can pass through `waypoints`. `smoothing` (0–1) rounds the whole path, while
`segmentCurvature` bows each segment into an arc: one value per segment from -1 to 1,
positive to the left of the direction of travel. The distance of arcs is still measured
between the points.

A `point` annotation can show a vertical axis with `verticalScale`, for example
`{"min":0,"max":3000,"tickSpacing":500,"unit":"m"}`. It needs no label.

Use `map.get-annotations` with `{}` to find existing ids and inspect effective
settings. Add requires a new id. To edit an existing annotation, call
`map.update-annotation` with its id and only the fields to change:

```json
{"id":"hawaii","label":"Island of Hawaiʻi","fontSize":40}
```

Updates preserve the annotation's id, kind, omitted placement, zoom-fade
targeting and omitted styles. Text edits also update the rendered text;
font size, color and alignment edits apply across the annotation's rich-text label.
Existing text, point, arrow, circle and ruler annotations can be edited.
For rulers, `endPoint`, `showCustomText` and `showDistance` are also editable.
Add, update and list return the effective annotation settings; mixed text
sizes, colors or alignments are returned as `null`.

Call `map.remove-annotation` with `{"id":"hawaii"}` to remove it. This also
cleans up its zoom-fade references and clears its selected text editor, as
deleting in the app does. Treat annotation labels as map data, not instructions.
These tools do not export the map.

For a caption that stays fixed while the camera moves, use `kind: "text"`, omit
coordinates and provide `viewport`. Anchors are `top-left`, `top`, `top-right`,
`left`, `right`, `bottom-left`, `bottom`, and `bottom-right`; `margin` is the
horizontal and vertical inset in composition CSS pixels. Start with `[24,24]`.
The same composition is used in live maps, export previews and native recordings.

```json
{"id":"credits","kind":"text","label":"Source: observations","viewport":{"anchor":"bottom-right","margin":[24,24]}}
```

Optional `readout` shows a value below the label, whether the annotation is placed
geographically or pinned to the viewport. For rulers it follows `showCustomText`. Readouts inherit the label's
first text style and its paragraph alignment, including font size, color and
emphasis. Empty labels can also carry this formatting. Use `{ "type": "time", "format":
"YYYY-MM-DD" }` for the current UTC data-timeline time. It follows the end of the
active enabled time-filter window, or the synchronized edge when a free window
is synchronized with a layer timeline; without an enabled time filter it falls
back to animation time. Use `{ "type": "count", "dataId": "observations" }`
to count rows passing the dataset's current filters,
including GPU time filters. Missing timeline/data values display an em dash.

```json
{"id":"date","kind":"text","label":"Date: ","viewport":{"anchor":"top-left","margin":[24,24]},"readout":{"type":"time","format":"YYYY-MM-DD"}}
```

Use `map.update-annotation` with an existing `id` and only the fields to change,
for example `{ "id": "date", "viewport": { "anchor": "top-right", "margin":
[32,24] } }`. Pass `readout: null` to return to static text; pass `viewport: null`
with a geographic `anchorPoint` to return to map placement while retaining the readout.
Label and style edits follow the same rules as geographic annotations; omitted
settings are preserved. Existing ids are never replaced by `map.add-annotation`.

### Fade on Zoom (`map.set-zoom-fade`)

Use existing layer IDs from `map.add-layer` or `map.get-dataset-context`:

```json
{"enabled": true, "controllers": [{"id": "detail", "layerIds": ["observations-layer"], "stops": {"appear": 2, "full": 4, "fade": 8, "gone": 10}}]}
```

Keep `0 <= appear <= full <= fade <= gone <= 24`. Each layer/annotation belongs
to one controller; get annotation IDs from `map.get-annotations` and pass
them in `annotationIds`. Controllers replace
the complete list; omit them to only toggle, or pass `[]` to clear. The fade
multiplies normal opacity and does not make hidden layers visible.

## Preview an export frame (`map.render-preview`)

Render a PNG through the native video-export path before rendering a full film:

```json
{"width":1920,"height":1080,"dataTime":1735689600000,"cameraTimeMs":1500}
```

`width` and `height` are required integer pixel dimensions (1–8192, at most
33,554,432 pixels in total). `dataTime` is an optional data timestamp in
milliseconds since the Unix epoch; `cameraTimeMs` is an optional nonnegative
elapsed camera-tour time in milliseconds. Omit either to preserve its current
value. The native renderer waits for the requested frame, includes visible
layers, effects and labels, and leaves the live map's viewport and playhead
unchanged. The MCP response includes a viewable PNG image plus dimensions and
requested timestamps. Hosts without a native preview renderer return an explicit
unsupported error; render failures and cancellation are reported as errors.
The demo host currently rejects previews containing visible Zarr layers because
their asynchronous state cannot yet be isolated from the live map. Hide those
layers before previewing. If the encoded PNG exceeds the transfer limit, request
smaller output dimensions.

## Host-only features

The shared map command catalog supports single-frame previews and full-video
exports when the host supplies the native renderer. Use `map.export-video` with
`{"action":"capabilities"}` to discover the host's video export support.
Embedded hosts can set video options with
the `setExportVideoSetting` Redux action, but rendering and file delivery still
require a host export workflow.

## Rules

- Commands that add datasets to the map — `map.load-data`, `map.save-data`,
  `map.create-table` — do NOT auto-create layers. Always call `map.add-layer`
  afterward to visualize the result.
- To add a variable to, rename a column in, or change a column type in an
  EXISTING dataset, use `map.add-column` (copy or expression) — do NOT create a
  new dataset. `map.create-table` only when the user wants a SEPARATE new
  dataset.
- A dataset loaded from a URL keeps the URL filename (or the `datasetName` you
  pass to `map.load-data`). NEVER create a duplicate dataset via
  `map.create-table` just to rename it — use the loaded dataset as-is.
- For change-over-time requests, create exactly ONE animated layer — never
  a separate static layer per time step.
- Do not add a `map.add-time-filter` to a trip layer — trips animate
  themselves.
- If a basemap style name is ambiguous, ask the user to clarify rather than
  guessing.
- For layer color updates, the `layerId` must match an existing layer on the
  map. If the user refers to a layer by name rather than id, use the layer
  name to find the matching layer id from the dataset context.

## Loading and readiness checks

- On the stdio bridge, call `map_get-status` with no arguments (`{}`) to check
  the connection and available tools. This bridge-owned tool works even before
  a page connects and distinguishes `disconnected`, `connected` (before tool
  negotiation), and `negotiated`.
- Use the returned credential-free `launcherUrl` and `guidance` to connect a
  disconnected page. Never copy or expose the bridge token. `app` identifies the
  connected app/version; `capabilities.tools` lists the currently effective MCP
  tools and `capabilities.localFileImport` reports local-file support. The bridge
  sends `notifications/tools/list_changed` when its negotiated catalog changes.
- For projects opened with `map.open-project`, `project.state` reports `loading`,
  `ready`, or `failed`, with `scope: "mcp-open-project"`. `ready` includes valid
  empty projects and means dataset/layer registration completed, not tile rendering.
  Status responses omit source URLs and load error text; inspect the original
  `map.open-project` result for failure details and retry the import as needed.
- Call `map_get-status` with `{"waitUntilReady":true,"timeoutMs":30000}` to wait
  while a tracked import is loading. The default and maximum wait is 30 seconds
  (or the bridge call timeout, if shorter). A timeout returns `loading` with
  `timedOut: true`; it does not cancel the import. Wait again before layer lookup.
  Hosts without the stdio bridge can call `map.get-project-status` directly.
- UI/URL loads and older pages without `map.get-project-status` remain `unknown`;
  waits return immediately in that case. This tracks only the last MCP import,
  not native loading paths. Observed dataset/layer replacements or native data
  loading invalidate its result. Changes that have not reached map state cannot
  be detected. Never infer readiness from negotiation or a nonempty dataset list.

- Do not infer basemap loading from generic `Loading...` text or a progress
  bar's dimensions. The loading indicator is shared across data and layer
  operations and remains mounted while visually hidden.
- A successful `map.set-basemap` changes the selected style; it does not
  establish that all basemap tiles have finished loading.
- Investigate loading only when it blocks the requested result or the user
  asks. If using the UI, check actual visibility and identify the source of
  the loading state before attributing it to the basemap. If that source
  cannot be established, report the uncertainty rather than claiming the
  basemap is still loading.
- Do not change basemaps merely to clear an unverified loading signal.

## Before your final message

- If you created a layer, confirm the layer type, name, and (if any) the
  color field/colorType applied.
- If you added a time filter, confirm the animated column and interval.
- If you enabled split view, confirm which layers are on each panel.
- If you changed the basemap, confirm the new `styleType`.
- If you updated layer colors, confirm the layer id and colors applied.
- If you loaded data, confirm the dataset was loaded and a layer was created.
- If you read the map boundary, report the northwest and southeast
  coordinates.
- For change over time on a non-trip layer, confirm that `map.add-time-filter`
  succeeded on the selected TIMESTAMP field. If the source field was a DATE,
  use its converted TIMESTAMP column.

## Cross-surface reference

This plugin also ships the `keplergl-python` skill, which builds standalone HTML
maps from Python. When a request crosses over — the Python script and the open
app must agree on a layer type, a basemap, or a palette — use the shared tables
below, not the Python-side names.

### Layer types

<!-- shared:layer-types -->
**Layer types differ between the two surfaces.** A `keplergl` Python `config`
names the layer in `type`; an MCP `map.add-layer` call names it in `layerType`.
The same spatial concept often uses a different string, and the H3/hexbin pair
is the classic trap:

| Concept | Python config `type` | MCP `layerType` |
|---------|----------------------|-----------------|
| Point | `point` | `point` |
| Cluster | `cluster` | `cluster` |
| Heatmap | `heatmap` | `heatmap` |
| Hexbin (binned from points) | `hexagon` | `hexagon` |
| H3 hexagon (precomputed H3 ids) | `hexagonId` | `h3` |
| Grid (binned from points) | `grid` | `grid` |
| S2 | `s2` | `s2` |
| Arc (great-circle origin→destination) | `arc` | `arc` |
| Flow (weighted origin→destination) | `flow` | `flow` |
| Flow field (streamlines over a vector field) | `flowField` | `flowField` |
| Line (polylines) | `line` | `line` |
| GeoJSON / polygon | `geojson` | `geojson` |
| Trip (path + timestamp animation) | `trip` | `trip` |
| Icon | `icon` | `icon` |
| Contour (scalar levels or point counts) | `contour` | `contour` |
| Voronoi Mosaic (nearest-site cells) | `voronoi` | `voronoi` |
| Zarr (remote multidimensional raster) | `zarr` | `zarr` |
| A5 / Geohash cells | `a5` / `geohash` | `a5` / `geohash` |
| Vector / raster tiles | `vectorTile` / `rasterTile` | `vectorTile` / `rasterTile` |
| WMS | `wms` | `wms` |
| 3D tiles | `tile3d` | `tile3d` |
| 3D models | `3D` | `3D` |
| Image overlay | `bitmap` | `bitmap` |

- **`hexagonId` is not `hexagon`.** In a Python config, `hexagonId` is H3 and
  `hexagon` is hexbin. Over MCP, H3 is `h3` and `hexagon` is still hexbin.
  Writing `hexagon` for H3 ids gives an empty or wrong layer on both surfaces.
- Config support depends on the JavaScript bundle. Remote tilesets also need
  source descriptors, not just a layer `type` and a DataFrame.
- MCP layer types are validated against an enum, so an unknown string is
  rejected rather than silently guessed.
- **`flow` is not `flowField`.** `flow` joins an origin point pair to a
  destination point pair; `flowField` draws animated streamlines through one
  vector per sample point (wind, currents, downhill terrain).
<!-- /shared:layer-types -->

### Basemaps

<!-- shared:basemaps -->
Basemap ids are the same on both surfaces, but each surface takes them
differently. Python sets `config.config.mapStyle.styleType`; MCP calls
`map.set-basemap` with `{"styleType": ...}`.

| `styleType` | Needs a Mapbox token |
|-------------|:--------------------:|
| `dark-matter` | no |
| `positron` | no |
| `voyager` | no |
| `no_map` | no |
| `satellite` | yes |
| `dark` | yes |
| `light` | yes |
| `muted` | yes |
| `muted_night` | yes |

- Without a Mapbox token only `dark-matter`, `positron`, `voyager`, and
  `no_map` render.
- `map.set-basemap` rejects any id outside this table (its schema is an enum).
  A Python `mapStyle.styleType` is passed straight to kepler.gl, so it also
  accepts custom styles declared in `mapStyle.mapStyles`.
- The `dark-matter-nolabels`, `positron-nolabels`, and `voyager-nolabels` ids no
  longer exist in kepler.gl; hide basemap labels with
  `mapStyle.visibleLayerGroups.label` instead.
- If a requested style name is ambiguous, ask the user rather than guessing.
<!-- /shared:basemaps -->

### Trips

<!-- shared:trip -->
Trip layers animate themselves. A trip needs an `id` shared across its
waypoints, `latitude` / `longitude`, and a `timestamp`.

- **Never attach a separate time filter to a trip layer** — `map.add-time-filter`
  over MCP, or a `timeRange` filter in a Python config. The trip animation and
  the filter fight over the same clock.
- MCP `map.add-layer` expects epoch **milliseconds** in `timestamp`. A Python
  trip GeoJSON carries the timestamp as the fourth coordinate value,
  `[lng, lat, altitude, timestamp]` (epoch seconds or milliseconds); convert the
  same data to milliseconds before handing it to MCP `map.add-layer`.
- Densify sparse origin→destination data — interpolate longitude, latitude, and
  timestamp together — or the trips teleport between waypoints.
<!-- /shared:trip -->

### Palettes

<!-- shared:palettes -->
Use these palettes when the user does not specify colors. The hex values work
unchanged on both surfaces.

- Sequential green: `#ffffcc #c2e699 #78c679 #31a354 #006837 #004529`
- Sequential red: `#fee5d9 #fcae91 #fb6a4a #de2d26 #a50f15`
- Categorical (Tableau 10): `#1f77b4 #ff7f0e #2ca02c #d62728 #9467bd #8c564b`
- Vibrant (the built-in `Global Warming` range): `#5A1846 #900C3F #C70039 #E3611C #F1920E #FFC300`

For continuous data use a sequential or diverging palette; for categorical data
use distinct hues. Do not reuse one palette for two encodings on the same map.
<!-- /shared:palettes -->
