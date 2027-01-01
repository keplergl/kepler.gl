# QA guide for AI agents

A catalogue of what can be tested in the kepler.gl demo app, written for an AI agent driving a browser. Cases come in three levels:

| Level | Meaning | Section |
| --- | --- | --- |
| **Basic** (`B-`) | One feature on its own, with its settings varied | [Basic cases](#basic-cases) |
| **General** (`G-`) | A normal user workflow across two or three features | [General cases](#general-cases) |
| **Complex** (`C-`) | Several features that must work at the same time, such as video export of a split globe with effects and camera animation | [Complex cases](#complex-cases) |

Use this guide only when someone specifically asks you to launch the app and test it. It does not make browser testing part of ordinary code changes: there, [AGENTS.md](../AGENTS.md) applies and unit tests are the evidence.

## How to run a QA pass

1. **Agree the scope.** Pick a [suite](#suites), a section, or a list of case IDs. Do not run the whole catalogue unless asked.
2. **Prepare** the app and data with [Setup](#setup).
3. **Run each case** from a clean map (reload the page) unless the case says to continue from another one.
4. **Apply the [standard checks](#standard-checks)** to every case, as well as its own expected result.
5. **Report** with the [report format](#report-format).

Rules:

- Change one thing at a time, and look at the map after each change. "The control moved" is not a pass. The map must show the change.
- A case passes only if you saw the expected result. Mark anything you did not run or could not observe as `NOT RUN` or `BLOCKED`.
- Before filing a failure, reproduce it once from a clean page, then check [Known limits](#known-limits).
- After 4 failed attempts at the same step, record it and move on.
- Test only. Do not fix code during a QA pass unless asked.
- Never type real credentials or tokens, and never sign in to a cloud provider. Mark those cases `BLOCKED` unless the user has already signed in and asked for them.
- Exports download files. Confirm that downloads are fine before starting an export suite.

## Setup

### Start the app

From the repository root, with the Node and Yarn versions pinned in `package.json`:

```bash
yarn start
```

The demo runs at `http://localhost:8080`. Useful entry points:

| URL | Opens |
| --- | --- |
| `/` | Empty map with the Add Data dialog |
| `/demo/<sample id>` | A hosted sample map, for example `/demo/earthquakes` or `/demo/nyctrips` |
| `/demo/map?mapUrl=<url>` | A map or data file from a URL |
| `/?sample=contour` or `/?sample=contour-scattered` | Built-in contour data |

Samples need network access. Default MapLibre basemaps (DarkMatter, Positron, Voyager) need no token. Mapbox basemaps and Mapbox-hosted tiles do.

Record the browser, viewport size, device pixel ratio, WebGL renderer, and commit SHA. Use a viewport of at least 1440 × 900 and a browser with hardware WebGL2. Software rendering makes timing and visual results unreliable.

### See the state behind the pixels

Use a second source of truth whenever you can:

- **JSON editors** on layers, filters, effects, animation, and charts show the stored config.
- **Export Map → JSON** gives the complete saved state. Compare it before and after a round trip.
- **Data table** shows rows, field types, and filtered counts.
- **Map tools over MCP or WebMCP**, if connected: `map.get-dataset-context`, `map.get-layer-options`, `map.get-effects`, `map.render-preview`, and `map.export-video`. See the [MCP setup](../plugins/kepler.gl/README.md#mcp-server). These tools bypass the UI, so use them to set up and inspect. They do not replace a UI case.

### Wait for the map to be ready

The loading indicator stays in the DOM while hidden, so do not use its presence or the word "Loading" as a signal. The map is ready when the layer is listed in the panel, no new tile requests are in flight, and two screenshots taken about a second apart match. For animated content, pause it first.

### Test data

Small fixtures with known answers catch errors that a large sample hides. Paste them in **Add Data → Paste**, or save each as a file to test upload.

**F1 `points.csv`** creates a Point layer.

```csv
stop_no,name,latitude,longitude,category,value,observed_at
1,Civic Center,37.779,-122.419,A,10,2026-01-01T00:00:00Z
2,Ferry Building,37.795,-122.393,A,20,2026-01-01T01:00:00Z
3,Mission,37.760,-122.419,A,30,2026-01-01T02:00:00Z
4,Presidio,37.798,-122.466,B,40,2026-01-01T03:00:00Z
5,Sunset,37.755,-122.495,B,50,2026-01-01T04:00:00Z
6,Bayview,37.730,-122.389,B,60,2026-01-01T05:00:00Z
7,Twin Peaks,37.752,-122.447,C,70,2026-01-01T06:00:00Z
8,No Value,37.770,-122.440,C,,2026-01-01T07:00:00Z
```

| Question | Answer |
| --- | --- |
| Field types | `value` integer, `category` string, `observed_at` timestamp |
| Rows per category | A 3, B 3, C 2 |
| Sum of `value` | 280 in total; A 60, B 150, C 70 |
| Filter `value` 40–70 | 4 rows: 4, 5, 6, 7 |
| Filter `observed_at` 02:00–04:00 UTC | 3 rows: 3, 4, 5 |
| Inside F2 West / East / neither | 2 (4, 5) / 5 (1, 2, 3, 7, 8) / 1 (6) |

**F2 `zones.geojson`** creates a Polygon layer with two adjacent zones.

```json
{"type":"FeatureCollection","features":[
{"type":"Feature","properties":{"zone":"West","height":200,"score":1},"geometry":{"type":"Polygon","coordinates":[[[-122.51,37.74],[-122.45,37.74],[-122.45,37.81],[-122.51,37.81],[-122.51,37.74]]]}},
{"type":"Feature","properties":{"zone":"East","height":600,"score":2},"geometry":{"type":"Polygon","coordinates":[[[-122.45,37.74],[-122.38,37.74],[-122.38,37.81],[-122.45,37.81],[-122.45,37.74]]]}}]}
```

**F3 `od.csv`** creates two visible Point layers, plus Arc and Line layers that start hidden.

```csv
origin_lat,origin_lng,dest_lat,dest_lng,trips
37.779,-122.419,37.795,-122.393,100
37.760,-122.419,37.798,-122.466,50
37.755,-122.495,37.730,-122.389,10
```

**F4 `trips.geojson`** creates a Trip layer with two vehicles moving from 00:00 to 01:00 UTC on 2026-01-01.

```json
{"type":"FeatureCollection","features":[
{"type":"Feature","properties":{"vehicle":"v1"},"geometry":{"type":"LineString","coordinates":[[-122.419,37.779,0,1767225600],[-122.41,37.785,0,1767227400],[-122.393,37.795,0,1767229200]]}},
{"type":"Feature","properties":{"vehicle":"v2"},"geometry":{"type":"LineString","coordinates":[[-122.466,37.798,0,1767225600],[-122.44,37.77,0,1767227400],[-122.419,37.76,0,1767229200]]}}]}
```

For scale and global cases, use hosted samples: `earthquakes` and `nyctrips` (points and time), `world_flights` (globe), `ukcommute` (arcs), `sfcontour`, `nyc_census`, and `movement_pittsburgh` (GeoJSON), `mvt_population` (vector tiles), `lake_lucerne_raster` (raster tiles), `wms_conus_cref_qcd` (WMS). For H3, paste cell IDs such as `872830828ffffff, 87283082affffff`.

## Standard checks

Apply these to every case. A case fails if any of them fails.

| ID | Check |
| --- | --- |
| S1 | **Result is visible.** The map shows the change, in the right place, with the right color, size, and order. |
| S2 | **Nothing else changed.** Other layers, filters, the camera, and the basemap are as before. |
| S3 | **UI agrees with the map.** Control value, legend, tooltip, and config all describe what is drawn. |
| S4 | **No errors.** No new console errors, WebGL errors, error notifications, or "Try to enable the layer after an error" icon. |
| S5 | **It undoes.** Turning the setting off or restoring its value returns the original picture. |
| S6 | **It stays responsive.** Pan, zoom, and hover still work, and the page does not hang. |
| S7 | **It survives a save.** For persistent settings: export JSON, reload, load the file, and see the same map. Do this once per feature, not once per value. |

### Choosing setting combinations

Testing every combination is not practical. For each feature:

1. **Baseline:** defaults only.
2. **One at a time:** change each setting once. For sliders use the minimum, a middle value, and the maximum. For toggles use both states. For dropdowns use every option.
3. **Pairs that interact:** test the pairs named in the case. These are where bugs are most likely.
4. **One "everything on" run:** enable all compatible settings together, then turn them off one by one.
5. **Bad input:** empty column, null values, a single row, a constant column, and out-of-range typed values.

## Basic cases

### Load data

| ID | Do | Expect |
| --- | --- | --- |
| B-DATA-01 | Upload F1 as a file | Dataset listed with 8 rows; Point layer created; map moves to San Francisco |
| B-DATA-02 | Paste F1, then F2, then a list of H3 cell IDs | Each format is recognized and drawn; the preview label matches the format |
| B-DATA-03 | Upload each supported type you have a file for: CSV/TSV, JSON/GeoJSON, NDJSON, KML, GPX, TCX, Arrow/Feather, Parquet, Shapefile, Excel, FlatGeobuf, PMTiles | Correct row count, field types, and geometry |
| B-DATA-04 | Turn **Auto create layers** off, then upload F1 | Dataset added, no layer created |
| B-DATA-05 | Add several files at once by drag and drop | All datasets load, with distinct names and colors |
| B-DATA-06 | Load a remote file by URL; then a URL that returns 404 | First loads; second shows a clear error and leaves the map usable |
| B-DATA-07 | Load an empty file, a header-only CSV, malformed JSON, and an unsupported extension | Clear message each time; no blank screen and no partial dataset |
| B-DATA-08 | Open several sample maps from the gallery | Data, layers, filters, and camera load as saved |
| B-DATA-09 | **Tileset** tab: vector, raster, WMS, 3D Tiles, bitmap, Zarr | Metadata loads, layer draws, invalid URL gives an error |

### Datasets and data table

| ID | Do | Expect |
| --- | --- | --- |
| B-TBL-01 | Open the data table for F1 | 8 rows; correct types; the null in row 8 is empty, not `0` |
| B-TBL-02 | Sort ascending, descending, unsort; pin and unpin; copy; format a column | Each applies to the right column only |
| B-TBL-03 | Hide, rename, delete, and change the type of a column that a layer uses | Layers, filters, and tooltips update or report the missing field; no crash |
| B-TBL-04 | Create a filter from a column menu | Filter appears for that field |
| B-TBL-05 | Switch between all data and filtered data with a filter active | Row counts match the filter |
| B-TBL-06 | Rename, recolor, replace, and remove a dataset | Layers follow the change; the remove dialog states how many layers are affected |
| B-TBL-07 | Set a refresh interval on a remote dataset | Data updates without resetting layer settings or the camera |

### Layers: shared behavior

| ID | Do | Expect |
| --- | --- | --- |
| B-LYR-01 | Add a layer, choose a type, assign its columns | Draws once the required columns are set; incomplete layers show what is missing |
| B-LYR-02 | Rename, hide, show, duplicate, and remove | Each affects that layer only; a duplicate is independent of the original |
| B-LYR-03 | Drag to reorder; **Move to top of data layers** | Drawing order matches list order |
| B-LYR-04 | Create a layer group; collapse, hide, rename, and ungroup | Group visibility applies to members; ungrouping keeps the layers |
| B-LYR-05 | Switch a layer through every compatible type and back | No stale geometry; shared settings and columns are kept where they apply |
| B-LYR-06 | **Zoom to layer** | The camera frames the layer's data |
| B-LYR-07 | Layer blending: additive, normal, subtractive. Overlay blending: normal, dark base map, light base map | Visible difference where features overlap |
| B-LYR-08 | Toggle **View List** and **View by Dataset** | Same layers and state in both views |
| B-LYR-09 | Edit a layer in its JSON editor: valid change, invalid JSON, unknown property | Valid change applies; invalid input is rejected with a message |
| B-LYR-10 | Undo and redo (<kbd>Cmd</kbd>/<kbd>Ctrl</kbd>+<kbd>Z</kbd>, add <kbd>Shift</kbd> to redo) after changing name, color, stroke or target color, and opacity | Each step reverts in order; one slider drag is one step. Other edits are not tracked and must not be lost |

### Layers: Point, in full

Use this as the model for every other layer type. Data: F1.

| ID | Do | Expect |
| --- | --- | --- |
| B-PT-01 | Load F1 with defaults | 8 points at the right locations |
| B-PT-02 | Change fill color with a preset, the picker, and a custom hex value | Points and legend match |
| B-PT-03 | Color by `category` (ordinal) | 3 colors: 3 A, 3 B, 2 C; legend lists A, B, C |
| B-PT-04 | Color by `value` with each scale: quantile, quantize, Jenks, custom breaks, and others offered | Low to high runs in palette order; row 8 uses the no-value color and is not treated as `0`; legend breaks match |
| B-PT-05 | Change palette, number of steps, reversed, colorblind-safe, custom palette | Map and legend update together |
| B-PT-06 | Opacity 0, 0.5, 1; opacity based on a field | Fully hidden, translucent, solid; field mode varies per point |
| B-PT-07 | Radius minimum, middle, maximum; **Fixed Radius to meter** on and off, at two zooms | Fixed radius scales with the map; pixel radius does not |
| B-PT-08 | Radius by `value`, then change radius range | Larger value gives a larger point |
| B-PT-09 | Fill off + outline off, fill off + outline on, both on; stroke width; stroke color by field | Each combination draws exactly what is enabled |
| B-PT-10 | Labels on `name`: font size, color, outline, background, position, rotation field, **Hide overlapping labels**, second label | Labels sit beside the right points and respect every setting |
| B-PT-11 | Glow with extent and strength; Pulse and Ripple, continuous and **At event time** | Animation runs; event mode needs a timeline filter on the same timestamp field, and says so when missing |
| B-PT-12 | Draw order by `value` on overlapping points | Higher values are on top |
| B-PT-13 | Altitude column and Billboard, in 3D | Points are raised; billboard points face the camera |
| B-PT-14 | Allow hover off; highlight color; highlight neighbors | Hover behavior matches the toggles |
| B-PT-15 | Column modes: lat/lng, GeoJSON, GeoArrow where the data allows | Same points in the same places |

Pairs to test: color by field × outline; radius by field × fixed radius; labels × filter; glow × opacity; pulse × playback; altitude × 3D view.

### Layers: other types

For each type, run the B-PT pattern (defaults, color, size, opacity, labels where offered, bad input), then the specifics below.

| ID | Layer | Vary | Watch for |
| --- | --- | --- | --- |
| B-ARC-01 | Arc (F3) | Source and target color and opacity, width by `trips`, arrowheads, neighbors mode | Direction is right; the `trips` = 100 arc is widest |
| B-LINE-01 | Line (F3) | As Arc, plus altitude and elevation scale | Lines meet their endpoints |
| B-GRID-01 | Grid | Cell size, coverage, each aggregation, percentile filter, height | Counts across cells total 8 for F1; height matches the aggregation |
| B-HEX-01 | Hexbin | As Grid, plus **Start count heights at zero** | As Grid |
| B-POLY-01 | Polygon (F2) | Fill, stroke, dashes, fill patterns (by field too), height, wireframe, elevation offset, fixed and inverted height | East is 3 times as tall as West with fixed height; outline hides while height is on, as the UI hint says |
| B-CLUS-01 | Cluster | Radius in pixels and meters, minimum cluster size, color aggregation | Counts across clusters total the row count; clusters split as you zoom in |
| B-DON-01 | Donut | 1 to 6 numeric fields, colors, labels, center total, clustering | Shares and totals are right; zero totals and missing fields give a message |
| B-ICON-01 | Icon | Icon column, size, angle, unknown icon name | Known icons draw; unknown names do not break the layer |
| B-HEAT-01 | Heatmap | Radius, intensity, threshold, weight, aggregation, 3D surface, shading, contours | Smooth at every zoom; weighted differs from unweighted |
| B-CONT-01 | Contour (`/?sample=contour`) | Grid resolution, smoothing, levels, custom range, fill below, 3D surface | Levels nest correctly; the surface matches the contours |
| B-VOR-01 | Voronoi Mosaic | Bounds padding, fill, stroke | One cell per distinct site; each site is inside its cell |
| B-H3-01 | H3 | Fill, outline, coverage, height, elevation offset, hillshade | Cells tile without gaps at coverage 1 |
| B-CELL-01 | S2, A5, GeoHash | Fill, stroke, height, wireframe | Cells are at the right place and resolution; invalid IDs are skipped |
| B-3D-01 | 3D model | Each built-in model, URL, local file, scale, roll/pitch/yaw, color | Model loads and turns the right way; a bad URL gives an error |
| B-TRIP-01 | Trip (F4) | Trail length, fade, width, color by `vehicle`, 3D model, shortest path | Two vehicles start and end together; halfway they are at their middle vertex |
| B-FLOW-01 | Flow (F3) | Straight, curved, animated; clustering, adaptive scales, fade, totals, max top flows; H3 mode | Thicker flow for more trips; animated direction is right |
| B-FF-01 | Flow Field | U/V, speed and direction, elevation; trails, density, smoothing | Streamlines follow the field; "direction" means where the flow comes from |
| B-VT-01 | Vector tile | Color, stroke, radius, height by field, hide nulls, bounds | No seams or missing tiles; styling holds while zooming |
| B-RT-01 | Raster tile | Presets, single band, colormap, rescaling, gamma, contrast, saturation, terrain | Picture changes as expected; tiles stay aligned |
| B-WMS-01 | WMS | Service layer, opacity, transparent background, hover value | Image matches the map extent after each move |
| B-3DT-01 | 3D Tiles | Opacity, point size, bad token | Tiles sit on the ground; a token error is reported on the layer |
| B-BMP-01 | Bitmap | Move, resize, rotate, warp grid, reset, fit to view | Handles track the image; reset restores it |
| B-ZARR-01 | Zarr | Variable, dimensions, value range, colormap, timeline axis | Selected slice is drawn; the timeline steps through frames |

### Filters

| ID | Do | Expect |
| --- | --- | --- |
| B-FLT-01 | Range filter on `value`, 40–70, by slider and by typing | 4 rows remain; type reversed and out-of-range values too, which must be corrected or clamped |
| B-FLT-02 | Select and multi-select on `category` | A only leaves 3 rows; A and C leave 5 |
| B-FLT-03 | Time filter on `observed_at`, 02:00–04:00 UTC | 3 rows remain |
| B-FLT-04 | **Filter out** on each of the above | The complement of the matching rows is shown; note how the null row is treated |
| B-FLT-05 | Two filters together: `category` = B and `value` ≥ 50 | 2 rows (5, 6) |
| B-FLT-06 | Add 5 or more numeric filters on one dataset | Results stay correct past the limit of 4 GPU filters |
| B-FLT-07 | Disable, enable, and delete a filter | Rows return at once; no leftover state |
| B-FLT-08 | Float a categorical filter below the map, then close it | Selected values are kept |
| B-FLT-09 | Filter with no matching rows | Empty map without errors, including on Grid, Hexbin, Cluster, and Heatmap |

### Draw on map

| ID | Do | Expect |
| --- | --- | --- |
| B-DRAW-01 | Draw each tool: point, line, polygon, rectangle, circle, lasso | Shape is where it was drawn; length or radius label shows for line and circle |
| B-DRAW-02 | Select, move, reshape, delete; <kbd>Escape</kbd> while drawing | Edits apply to that shape; Escape returns to Select |
| B-DRAW-03 | Draw a rectangle or lasso over points | Applied as a filter as soon as it is finished |
| B-DRAW-04 | Draw a polygon or circle, then right-click → **Filter Layers** | Filters only the chosen layers |
| B-DRAW-05 | **Extract data**, **Copy Geometry**, **Copy all**, **Convert to Layer**, **Edit Properties** | New dataset or valid GeoJSON; edited properties become columns |

### Basemap and view

| ID | Do | Expect |
| --- | --- | --- |
| B-MAP-01 | Switch through every basemap, including **No Basemap** with a background color | Layers stay; no token-free style fails |
| B-MAP-02 | Toggle label, road, border, building, water, land, and 3D building; move groups above the data | Only that group changes |
| B-MAP-03 | Add a custom style: valid URL, invalid URL; then remove it | Valid style works; invalid one gives an error |
| B-MAP-04 | **View Mode**: Top, 3D, Globe, and back | Center is kept where possible; layers stay in place |
| B-MAP-05 | Globe settings: atmosphere, halo, day/night, sun azimuth, basemap, labels, borders, water, surface, background, stars | Each changes only its own part |
| B-MAP-06 | **Split mode**: Single, Dual, Swipe, and back | Correct panes; returning to Single keeps all layers |
| B-MAP-07 | Navigation control, scale, reset bearing and pitch, geocoder search | Scale is plausible; search moves to the place |

### Interactions and map controls

| ID | Do | Expect |
| --- | --- | --- |
| B-INT-01 | Tooltip: choose, order, and format fields; hover; click to pin; unpin | Values match the data table |
| B-INT-02 | Layer-specific tooltip fields on two layers from one dataset | Each layer shows its own fields |
| B-INT-03 | Brush: radius, and Both/Start/End on arcs | Only features in the brush are bright; enabling brush turns the tooltip off |
| B-INT-04 | Coordinates; right-click → **Copy coordinates**, **Location info** (needs Geocoder settings) | Copied values match the cursor position |
| B-INT-05 | Legend: open, choose layers, hide hidden layers, highlight selected range | Legend matches visible layers; highlight keeps matching features bright |
| B-INT-06 | Map info and additional attribution, with a link | Card shows the text; the link opens |
| B-INT-07 | Bookmarks: add, go to, update, rename, reorder, delete, floating panel | Camera returns to the saved center, zoom, bearing, and pitch |
| B-INT-08 | Fade on zoom: one controller, then zoom through all four handles | Opacity follows the graph; turning it off restores normal opacity |
| B-INT-09 | Locale and theme menus | All panels update; no missing text keys; layout holds in long languages and Arabic |

### Effects

Data: F2 with height, in 3D view.

| ID | Do | Expect |
| --- | --- | --- |
| B-FX-01 | Add each post-processing effect on its own: Ink, Brightness & Contrast, Hue & Saturation, Vibrance, Sepia, Dot Screen, Color Halftone, Noise, Blur (Triangle, Zoom, Tilt Shift), Edge work, Vignette, Magnify, Hexagonal Pixelate | Visible at a strong setting; some defaults are neutral, so raise the value before judging |
| B-FX-02 | Set each parameter to minimum, middle, maximum | Picture changes smoothly; no black or shifted frame |
| B-FX-03 | Light & Shadow: pick a time, current time, animation; timezone; shadow intensity and color | Shadows point away from the sun and move with time |
| B-FX-04 | Distance Fog: density, start, range, color | Far features fade more than near ones |
| B-FX-05 | Surface Fog: elevation, transition, density, water, animated elevation | Covers what is below its elevation and leaves tall features exposed |
| B-FX-06 | Hide, show, reorder, delete; edit as JSON | Order changes the result where it should; removing all restores the plain map |
| B-FX-07 | Try to add a second Light & Shadow, or both fog types | The app prevents it |

### Annotations and charts

| ID | Do | Expect |
| --- | --- | --- |
| B-ANN-01 | Add each type: Text, Point, Arrow, Circle, Ruler; switch between types | Anchored to the map while panning, zooming, and rotating |
| B-ANN-02 | Edit rich text, color, line width, placement; duplicate, hide, delete | Changes apply to that annotation only |
| B-ANN-03 | Right-click → **Measure Distance**: click points, drag freehand, <kbd>Enter</kbd> to finish, <kbd>Escape</kbd> to step back | Distance is plausible against the map scale |
| B-CHT-01 | Add each dataset chart: Big Number, Bar, Horizontal Bar, Line, Heatmap, Pivot Table | F1 bar chart of count by `category` reads 3, 3, 2; sum of `value` reads 280 |
| B-CHT-02 | Tooltip charts on a layer | The hovered feature's own data is charted |
| B-CHT-03 | Pin, caption, remove, and JSON editor | State is kept |

### Playback and animation

| ID | Do | Expect |
| --- | --- | --- |
| B-ANI-01 | Play a time filter in Moving Time Window, Incremental, and Step by Interval | Window slides, grows, or steps one bin |
| B-ANI-02 | Speed, loop, pause, reset, drag the window, zoom the timeline, change timezone | Playhead, labels, and map agree |
| B-ANI-03 | Play F4 | Both trips move; scrubbing lands on the right position |
| B-ANI-04 | Camera animation: three stops, hold and travel times, loop, go to, scrub | Camera passes each stop on time |
| B-ANI-05 | Animation editor: opacity and color block on a layer, a block on an effect and on an annotation | Values follow the blocks and hold between them; blocks on one property cannot overlap |

### Exports

| ID | Do | Expect |
| --- | --- | --- |
| B-EXP-01 | Image: each ratio, 1x and 2x, a preset size, a custom size, legend, charts, transparent background | PNG has the requested pixel size and matches the preview |
| B-EXP-02 | Custom image size limits: 0, 1.5, 8193, and more than 25 million pixels in total | Rejected with a specific message |
| B-EXP-03 | Data: CSV, GeoJSON, Parquet, Shapefile, GeoPackage, KML, KMZ; filtered and unfiltered | File opens; F1 has 8 rows unfiltered and the filtered count otherwise |
| B-EXP-04 | Map as JSON, then load it in a clean page | Same map |
| B-EXP-05 | Map as HTML, view only and editable | Opens standalone; view only hides the editing controls |
| B-EXP-06 | Video with defaults: single flat map, no effects, no camera motion | File plays; duration and size are as requested |

## General cases

Each case is a workflow. Continue in the same session through its steps.

| ID | Workflow | Expect |
| --- | --- | --- |
| G-01 | **Explore:** load F1 → color by `category` → radius by `value` → filter `value` 40–70 → tooltip → legend | 4 points; tooltip and legend agree with the filtered map |
| G-02 | **Two layers, one dataset:** duplicate the Point layer → restyle the copy → filter only the copy with a polygon | Original still shows all 8 points |
| G-03 | **Points in zones:** F1 + F2 → order polygons below points → hover both | Correct layer is picked; both tooltips are right |
| G-04 | **Aggregation follows filters:** Grid, Hexbin, Cluster, Heatmap, and a chart on F1 → filter `category` = A | Every one recalculates to 3 rows |
| G-05 | **Synced time filter:** one time filter across two datasets → play | Both layers advance together |
| G-06 | **Trip with time filter:** F4 + F1 → link the filter with the layer timeline → play, unlink, play | Linked clocks agree; unlinked clocks are independent |
| G-07 | **Start and end time:** time filter with an **End time** field | Features stay while the window overlaps their span; missing end counts as active |
| G-08 | **Charts and map:** chart with **Apply map filters** and **Cross-filter map** → click a bar → clear | Map and chart filter each other, and both clear |
| G-09 | **Dataset operations:** Group by `category`; join; spatial join of F2 with F1; suitability analysis | Groups 3, 3, 2; West matches 2 and East matches 5; sources are unchanged |
| G-10 | **Dual map:** different layers per pane → pan → **Unlock Viewport** → **Sync Zoom** → lock again | Layer visibility is per pane; cameras follow the switches |
| G-11 | **Swipe map:** different layers per side → drag the divider → hover and click on both sides | Clean edge at the divider; picking uses the correct side |
| G-12 | **Globe:** `world_flights` → rotate, zoom, pick, return to flat | No features drift; far-side features are not picked |
| G-13 | **3D scene:** F2 heights + 3D buildings + Light & Shadow | Shadows fall on the ground and on other features |
| G-14 | **Effects stack:** three post-processing effects + one fog → reorder → toggle | Order matters; no leftover effect after removal |
| G-15 | **Narrated map:** annotations + rulers + bookmarks + map info | Annotations stay anchored when going to each bookmark |
| G-16 | **Fade between scales:** two layers with opposite fade ranges → zoom through | One fades out as the other fades in |
| G-17 | **Sketch to analysis:** draw shapes → edit properties → convert to layer → style by property → export GeoJSON | Properties and geometry survive |
| G-18 | **Full save round trip:** a map with layers, groups, filters, effects, annotations, charts, bookmarks, camera stops, and split view → JSON → reload → load | S7 for every feature; bookmark and fade switches are checked separately from their saved content |
| G-19 | **HTML round trip** of the G-18 map | Same view without the dev server; needs network for scripts and tiles |
| G-20 | **Replace dataset** under styled, filtered layers: same columns, then missing columns; then a failed replacement | Bindings are kept, missing fields are reported, and a failure leaves the map as it was |
| G-21 | **Large data:** upload a file with 500,000+ rows → filter, color, play | The upload dialog warns about the size before loading; the page stays responsive |
| G-22 | **Antimeridian:** points and lines near ±180°, flat and globe | Bounds are sensible; lines take the expected way round |
| G-23 | **Small viewport and keyboard:** 375 px and 768 px wide; use panels, dialogs, sliders by keyboard | Controls are reachable; focus is visible; Escape closes dialogs |
| G-24 | **Network trouble:** go offline while tiles or samples load, then reconnect | Clear error; the app recovers |
| G-25 | **AI assistant and SQL panel**, when available and configured | Requested change appears on the map; otherwise `BLOCKED` |

## Complex cases

### Video export

Video export has three separate renderers, so passing in one view proves nothing about the others:

| Renderer | Used for |
| --- | --- |
| Flat | Single map in Top or 3D |
| Globe | Single map in Globe |
| Split | Dual and Swipe, flat or globe |

**Standard scene.** Build it once, save it as JSON, and reload it before each run:

- F2 with height, colored by `zone`; F1 colored by `category`; F4 trips
- A time filter on `observed_at`, enlarged at the bottom of the map or linked with the layer timeline
- One text annotation and one ruler
- Three camera stops with different zoom, bearing, and pitch
- In split views, F1 on the left only and F2 on the right only

For globe runs, keep this scene and add `world_flights` data so both near and global geometry are covered.

**Matrix.** Each row is one export. "Tour" is the **Camera Animation** preset, which appears when the map has an enabled camera tour. The rows cover each view with a camera preset, a tour, and effects without running every combination.

| ID | View | Effects | Camera | Data animation | Format and size |
| --- | --- | --- | --- | --- | --- |
| C-VID-01 | Single, 3D | None | Orbit (90º) | Off | WebM Native, 1280×720 |
| C-VID-02 | Single, 3D | Vignette + Hue & Saturation | Tour | Time filter | WebM Native, 1920×1080 |
| C-VID-03 | Single, 3D | Light & Shadow (animation) | None | Trip | WebM Video, 1280×720 |
| C-VID-04 | Single, 3D | Surface Fog, water + animated elevation | Tour | Trip + time filter | PNG Sequence, 960×540 |
| C-VID-05 | Single, 3D | Distance Fog + Blur (Tilt Shift) | Zoom Out | Off | GIF, 640×480 |
| C-VID-06 | Dual, locked | None | Orbit (180º) | Time filter | WebM Native, 1280×720 |
| C-VID-07 | Dual, locked | Light & Shadow + Vignette | Tour | Trip | WebM Video, 1920×1080 |
| C-VID-08 | Dual, unlocked, different centers and zooms | Sepia | Tour | Off | PNG Sequence, 1280×960 |
| C-VID-09 | Swipe, 0 → 100%, Linear | None | None | Off | WebM Native, 1280×720 |
| C-VID-10 | Swipe, 100 → 0%, Ease In-Out | Magnify + Noise | Tour | Time filter | WebM Native, 1920×1080 |
| C-VID-11 | Swipe, start = end = 50% | Surface Fog | Zoom In | Trip | JPEG Sequence, 960×540 |
| C-VID-12 | Globe | None | Orbit (360º) | Off | WebM Native, 1280×720 |
| C-VID-13 | Globe | Vignette + Brightness & Contrast | Tour across the antimeridian | Trip | WebM Video, 1920×1080 |
| C-VID-14 | Globe + Dual | Sepia | Tour | Time filter | WebM Native, 1280×720 |
| C-VID-15 | Globe + Swipe, 0 → 100% | Ink + Vignette | Tour | Trip + time filter | WebM Native, 1280×720 |
| C-VID-16 | Single, 3D, animation editor blocks on a layer, an effect, and an annotation | Animated effect | Tour | Time filter | WebM Native, 1280×720 |
| C-VID-17 | Single, 3D, one layer each with Heatmap 3D, Flow animated, and pulsing points | None | Tour | Time filter | WebM Native, 2560×1440 |

**Check every export:**

1. Preview matches the live map: center, zoom, pitch, bearing, layer order, colors, effects, and annotations.
2. Playing the preview shows the same motion as the live map. Stop works, and the preview can be replayed.
3. The file has the requested width, height, duration, and format. Use `ffprobe` when available. WebM Native runs at 30 fps, so a 5 s video has about 150 frames.
4. Extract frames at 0%, 25%, 50%, 75%, and 100%. They must be non-blank, distinct when something should move, and equal to the preview at the same time.
5. Camera, data time, swipe divider, and effects reach their end values together on the last frame, and none restarts early.
6. No missing basemap tiles, flicker, black frames, seams between panes, or shifted or doubled effects.
7. In split views, each pane shows only its own layers, and annotations respect **Map pane**.
8. After closing the dialog, the live map has the same camera, timeline, layers, and effects as before.

**Failure and recovery:**

| ID | Do | Expect |
| --- | --- | --- |
| C-VID-20 | Stop during rendering, then render again | Clean stop; second export is complete |
| C-VID-21 | Close the dialog during rendering, reopen | No stray download; dialog works |
| C-VID-22 | Change ratio, quality, and format repeatedly, then render | Framing stays centered; output uses the last settings |
| C-VID-23 | Duration 0.1 s, and a tour longer than 10 s | Both export in full; the slider extends to the tour length |
| C-VID-24 | Zero layers visible; **No Basemap** with a background color | Exports the basemap or the background color; does not hang |
| C-VID-25 | Export twice in a row without reloading, then switch view mode and export again | Same quality each time; no context loss or growing memory |
| C-VID-26 | A size the native encoder cannot handle | Falls back or reports it; no silent failure |

### Other feature combinations

| ID | Combination | Expect |
| --- | --- | --- |
| C-01 | Image export in Single, Dual, Swipe, and Globe, each with effects, legend, charts, and annotations, at 1x, 2x, and custom size | Matches the live map; effects do not change scale with resolution |
| C-02 | Dual unlocked + image export | Each pane keeps its own center and zoom |
| C-03 | Swipe + brush or tooltip + legend highlight + different layers per side | Interaction is correct on both sides of the divider |
| C-04 | Swipe + Light & Shadow + 3D buildings + playback | Shadows match in both panes at the divider |
| C-05 | Switch Top → 3D → Globe → Dual → Swipe → Single while playback runs with effects on | Playback continues; no lost layers, stale effects, or errors |
| C-06 | Camera tour + animation editor + synced time filter + trip, all playing | One consistent clock; pause and seek move everything |
| C-07 | Move the map by hand during a camera tour | Tour pauses; it resumes from a sensible position |
| C-08 | Fade on zoom + opacity animation + hidden layer group | Opacities multiply; hidden stays hidden |
| C-09 | Point pulse at event time + incremental playback + invert filter | Pulses fire only for visible events |
| C-10 | Polygon filter + time filter + range filter + select filter + cross-filter chart on Grid, H3, Trip, and Flow | Row counts agree across map, chart, and table |
| C-11 | Sketch filter in one pane of a Dual map, then globe | Filter result is the same in every view |
| C-12 | Heatmap, Contour, Raster terrain, Vector tile, 3D Tiles, and Bitmap together, with fog | Depth and layer order are right |
| C-13 | Annotation on a raised 3D surface + globe + swipe + export | Position is the same live and exported |
| C-14 | Dataset auto-refresh during playback, with a chart, filter, and open tooltip | Settings, playhead, and camera are kept |
| C-15 | Delete a dataset used by layers, a synced filter, a chart, a tooltip chart, an annotation readout, and an animation block | All references are cleaned up; the remaining map works |
| C-16 | Undo and redo while filters, playback, and JSON editors are in use | Only tracked layer edits revert; text fields keep their own undo |
| C-17 | Full scene (split, globe, effects, tour, filters, charts) → JSON → reload → video | Loaded map exports the same video as the original |
| C-18 | Load an older saved map, then edit, save, and reload it | Old config still opens; no settings lost |
| C-19 | 30-minute session: add and remove layers, effects, and views repeatedly, with exports | Memory levels off; no WebGL context loss |

## Known limits

Check these before filing a failure.

| Area | Expected behavior |
| --- | --- |
| Globe layers | Voronoi, S2, 3D Tiles, Flow Field, and Zarr are marked unsupported and show a message |
| Globe effects | Light & Shadow, Distance Fog, and Surface Fog do not render on the globe. They must do nothing there, without errors |
| Globe + split + effects + video | Documented as **limited support**. Still test it, and report visual problems as `KNOWN-LIMIT`. Report crashes, hangs, blank files, and damage to the live map as `FAILED` |
| Globe camera | Center latitude stops at ±85° |
| Tooltip and brush | Cannot be on together |
| Undo | Covers layer name, color, stroke and target color, and opacities only; 50 steps |
| Preview frame tool | `map.render-preview` rejects visible Zarr layers |
| Tiled data | Export Data is not available for tiled datasets |

Where the user guides and the code disagree, the code in the commit under test decides. Report a mismatch as `DOC-MISMATCH`, not as a product failure.

## Suites

| Suite | Cases | Use for |
| --- | --- | --- |
| **Smoke** | B-DATA-01, B-PT-01, B-PT-03, B-FLT-01, B-MAP-04, B-MAP-06, B-FX-03, B-EXP-04, B-EXP-06, G-01 | Any build |
| **Layers** | B-LYR, the changed layer's cases, G-02 to G-04, C-10, C-12 | Layer or color changes |
| **Filters and time** | B-FLT, B-ANI, G-05 to G-08, C-06, C-09, C-10 | Filter or timeline changes |
| **Views** | B-MAP, G-10 to G-12, G-22, C-03 to C-05, C-11 | Split, globe, or camera changes |
| **Effects** | B-FX, G-13, G-14, C-04, C-VID-02 to C-VID-05, C-VID-10, C-VID-13 | Effect or deck.gl changes |
| **Export** | B-EXP, G-18, G-19, C-01, C-02, C-17, all C-VID | Export changes |
| **Release** | Smoke, all General, C-VID-01 to C-VID-16, C-05, C-17, C-18 | Before a release |

## Report format

Start with a summary: commit, environment, suite, and counts for each status. Then one row per case:

| Case | Status | What was observed | Evidence |
| --- | --- | --- | --- |
| B-PT-03 | PASS | 3 colors, 3/3/2 points, legend A, B, C | `b-pt-03.png` |

| Status | Meaning |
| --- | --- |
| `PASS` | Expected result seen and standard checks hold |
| `FAILED` | Reproduced from a clean page |
| `KNOWN-LIMIT` | Matches a documented limit |
| `DOC-MISMATCH` | App works, documentation is wrong |
| `BLOCKED` | Needs a token, account, file, or hardware you do not have |
| `NOT RUN` | Skipped, with the reason |

For each `FAILED` case add:

- **Title:** what is wrong, in one sentence
- **Severity:** critical (crash, data loss, broken export), major (wrong result), minor (cosmetic)
- **Steps:** from a clean page, with exact values and the fixture or sample used
- **Expected and actual**
- **Smallest combination that fails:** for General and Complex cases, remove one feature at a time until it passes, and name the pair that causes it
- **Evidence:** screenshot or extracted frame, console errors, and exported JSON
