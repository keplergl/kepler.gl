# What's New?

This page shows features that have landed to kepler.gl in major versions. For a complete list of changes to kepler.gl including each minor version, please [visit the full change log](../CHANGELOG.md).

## 3.3

_In alpha, published as `3.3.0-alpha` versions. Some apps need code changes when upgrading from 3.2, see the [Upgrade Guide](upgrade-guide-v3.3.md)._

### Globe View and Swipe Compare

- **Globe view:** switch from the flat map to a 3D globe with optional stars and a choice of basemaps. See [Globe View](./user-guides/m-map-settings.md#globe-view) for supported layers and limits.
- **Swipe compare:** put two sets of layers on one map and drag the divider between them. It joins the existing side-by-side [split maps](./user-guides/m-map-settings.md#split-maps).
- **Map controls:** zoom and compass buttons, a scale bar, an animated change between 2D and 3D, an optional higher pitch, and a map context menu that copies coordinates and looks up a location.

### New Layers

- **[Flow](./user-guides/c-types-of-layers/q-flow-layer.md)** (experimental) groups and draws movement between places, such as commutes or trade routes.
- **[3D Tile](./user-guides/c-types-of-layers/p-3d-tile-layer.md)** (experimental) shows photogrammetry, buildings and terrain from OGC 3D Tiles, Google Photorealistic 3D Tiles, Cesium Ion and ArcGIS I3S.
- **[Zarr](./user-guides/c-types-of-layers/s-zarr-layer.md)** (experimental) shows weather and climate grids from remote Zarr stores.
- **[Contour](./user-guides/c-types-of-layers/contour.md)** (experimental) draws smooth regions and outlines from points, flat or as a 3D surface.
- **[Voronoi Mosaic](./user-guides/c-types-of-layers/t-voronoi.md)** gives each point the area closest to it.
- **[ArcGIS Image](./user-guides/c-types-of-layers/u-arcgis-image-layer.md)** shows maps and imagery from public ArcGIS services.
- **[A5](./user-guides/c-types-of-layers/q-a5.md)** and **[GeoHash](./user-guides/c-types-of-layers/r-geohash.md)** draw cells from their ids.
- **Bitmap** places a PNG or JPEG on the map, with rotation and an editable warp grid.
- **Donut** groups nearby points into charts that show the share of each category.
- **Flow Field** (experimental) animates vector data such as wind and currents.

### Layer Improvements

- Layers can be organized into groups that share visibility and legend settings.
- The [heatmap](./user-guides/c-types-of-layers/i-heatmap.md) now renders with deck.gl and can show density as a 3D surface.
- Point layers have pulse, ripple and glow effects. Polygons can use fill patterns, and GeoJSON lines can be dashed.
- Aggregation layers and heatmaps accept GeoJSON, and GeoJSON layers can have text labels.
- 3D layers can use a model from a gallery or a custom file, and pick a different model for each point from a field.
- The [raster tile layer](./user-guides/c-types-of-layers/n-raster-tile-layer.md) can build terrain from elevation tiles without a mesh server. Local PMTiles files can be uploaded directly.
- Numeric colors have a new Jenks natural breaks scale.

### Annotations and Drawing

- [Annotations](./user-guides/annotations.md) add text, points, arrows, circles and elevation callouts to the map.
- [Rulers](./user-guides/annotations.md#create-a-ruler) measure ground distance over one or more segments.
- [Draw on Map](./user-guides/draw-on-map.md) adds points, lines, circles and a freehand lasso. Use a shape to filter layers, extract the data inside it, or turn it into a new layer.

### More Ways to Add and Prepare Data

- **File formats:** Shapefile, Excel, FlatGeobuf, KML, GPX, TCX and GeoJSONL, along with zip archives and GeoParquet files with native geometry encodings. See [supported file formats](./user-guides/b-kepler-gl-workflow/a-add-data-to-the-map.md#supported-file-formats).
- **Remote data:** load a file from a URL, then reload it by hand or on a schedule.
- **[Dataset operations](./user-guides/dataset-operations.md):** group by, join, spatial join, suitability analysis and polygon centroids, each creating a new dataset.
- **Data table:** view column statistics, rename, delete or filter a column, and change its type.
- **[Calculated columns](./user-guides/sql-data-explorer.md#calculated-columns):** add a column from a SQL expression when DuckDB is enabled.
- **[Value editing](./user-guides/g-interactions.md#edit-values):** correct a value from a pinned tooltip. The original file is not changed.

### Interactions, Filters and Charts

- Undo and redo for layer, filter and base map edits.
- [Saved camera views](./user-guides/g-interactions.md#bookmarks), [legend highlighting](./user-guides/g-interactions.md#legend-highlighting) and [layers that fade with zoom](./user-guides/g-interactions.md#fade-on-zoom).
- A charts panel, and [charts in feature tooltips](./user-guides/g-interactions.md#charts-in-feature-tooltips).
- Filters can exclude the selected values and apply to several datasets at once.
- The [timeline](./user-guides/h-playback.md) has zoom and precision controls, an end time, and time zone and 12/24-hour settings.

### Animation and Export

- **Camera tours and timeline:** move the camera between stops, and animate layers, annotations and effects along with it in the experimental [animation editor](./user-guides/h-playback.md#animation-editor).
- **[Video export](./user-guides/k-save-and-export.md#export-video)** is back. It records filters, camera tours, effects, and split and swipe views, at up to 4K.
- **Images** can have a transparent background, custom dimensions and their own camera.
- **Data** can be exported as GeoJSON, GeoParquet, Shapefile, GeoPackage, KML and KMZ.
- **Maps** can be published as a web page to Hugging Face from [kepler.gl](https://kepler.gl), and exported with custom branding.

### New Effects

- [Distance Fog](./user-guides/effects.md#distance-fog) fades the map with distance from the camera.
- [Surface Fog](./user-guides/effects.md#surface-fog) fills low ground with fog, or with animated water.

### AI, Python and Integrations

- [Kepler.gl MCP](./user-guides/kepler-gl-mcp.md) (experimental) lets AI assistants build, edit and export maps in an open kepler.gl page.
- The Python package can save a map as an [image or JSON](../bindings/python/README.md) from a script.
- A [Docker image](../docker/README.md) runs the demo app, and the demo app can save maps to Google Drive.
- A separate [SQLRooms demo](../examples/demo-app-sqlrooms/README.md) (experimental) combines kepler.gl with a SQL workspace.
- kepler.gl is now available in Arabic, and the other bundled translations are complete.

### React 19 and Node.js 20

kepler.gl 3.3 moves to React 19 and needs Node.js 20 or later for development. `react-palm` is no longer used, which changes how the store is set up. See the [Upgrade Guide](upgrade-guide-v3.3.md#breaking-changes--react-palm-removed) before upgrading.

### deck.gl 9 / luma.gl 9 Rendering Stack

kepler.gl 3.3 upgrades the entire rendering stack from **deck.gl 8 / luma.gl 8** to **deck.gl 9.2 / luma.gl 9.2**. This is a major internal change that modernizes how WebGL resources, shaders, and rendering parameters are handled. Blending is now declarative via WebGPU-style string constants, all custom shaders target GLSL 300 es with Uniform Buffer Objects (UBOs), and the GPU initialization callback uses luma.gl's device-agnostic `Device` abstraction instead of a raw `WebGLRenderingContext`.

Most users will not need to change application code, but library consumers who extend layers or interact with the WebGL context directly should review the [Upgrade Guide](upgrade-guide-v3.3.md).

### Editor Layer Migration

The editor layer (`EditableGeoJsonLayer` for draw/edit modes) has been migrated from the deprecated `@nebula.gl/layers` package to `@deck.gl-community/editable-layers`. The API remains the same.

### TypeScript 5.6

TypeScript has been upgraded from 4.7.2 to 5.6.3.

### More Bug Fixes and Improvements

- Fix blending for subtractive mode.
- Restore shadow effect uniform shadow during nighttime.
- Fix raster tile layer shaders (UBO migration, pipeline validation patch).
- Fix aggregation layer highlight outlines and infinite config changes.
- Fix H3, GeoJSON, line, and arc layer issues after the deck.gl 9 upgrade.
- Disable mouse-move and hover console logging by default.
- Internal improvements to aggregation layers.

For the complete list of commits, see the [full change log](../CHANGELOG.md).

## 3.2

_Released August 21st, 2025_

### Raster Tile Layer

The new [Raster Tile layer](/docs/user-guides/c-types-of-layers/n-raster-tile-layer.md) enables visualization of satellite and aerial imagery from raster PMTiles and Cloud-Optimized GeoTIFFs (via STAC). Use it to bring large imagery datasets into kepler.gl without dedicated tile infrastructure for raster PMTiles, or connect through a compatible raster tile server for COGs and elevation.

### WMS Layer

The new WMS layer adds support for rendering imagery and map tiles from OGC Web Map Service endpoints, allowing you to integrate enterprise or public WMS sources directly in kepler.gl.

### AI Assistant

- Generate idea buttons from the LLM to speed up workflows.
- More reliable local model connectivity (fix for Ollama connection issues).
- Configuration migrated to TypeScript for better npm consumption.

### More Bug Fixes and Improvements

- Fit-to-bounds: fix initial basemap and deck projections mismatch.
- Aggregation layers: fixes for custom color scales.
- Vector tiles: regression fixes for field extraction and setup flow.
- Image export: fixes when effects are enabled.
- Loading indicator: behavior and visibility improvements.
- DuckDB: fix importing files with spaces in column names.

For the complete list of commits, see the [full change log](../CHANGELOG.md).

## 3.1.1

_Released March 10th, 2025_

### DuckDB

The DuckDB integration has been updated in response to feedback and requests, speeding up workflows for projects with local data. Notable changes include:

- Users can now drag and drop files directly in kepler.gl to create a DuckDB table.
- The schema panel now always updates when running a query.
- Improved handling of DuckDB column types.

![DuckDB Drag and Drop](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/images/kepler-gl-duckdb-drag-drop.gif)

### Vector Tiles

The Vector Tile layer has received a number of optimizations, bug fixes, and quality-of-life improvements. Notable changes include:

- For older tilesets without fields in the metadata file, kepler.gl now attempts to retrieve fields from the tile data.
- Automatically center the map to the tileset bounds.
- Fix for UI freezes during initial Tileset setup.

### More Bug Fixes

A number of bug fixes have been deployed in response to community feedback. The most notable bug fixes are listed below, but you can view a full list of changes [in the full change log](../CHANGELOG.md).

- Fix for geocoder coordinates, allowing users to enter coordinates directly.
- Fix for icon layers at higher zoom levels—icons now remain the same size.
- Fix for a broken section of the Icon Layer UI.
- Ensure the RangeBrush updates when the slider range changes.
- Transform binary buffers to hex WKB when saving to JSON/HTML maps.
- Improved logic for changing layer types.
- Support arrow text labels from non-string vector sources.
- Export GeoArrow columns to CSV as GeoJSON.
- Restore support for string WKB data; save binary WKB as hex WKB.
- AI Assistant now sends messages to 127.0.0.1 instead of a remote Ollama URL.
- Fix for disappearing heatmaps when rendering black or duplicate colors.
- Fix for point column suggestions not working.
- Fix for crashes in GeoJSON and Trip layers when no data is present.
- Fix for the "Save Map" action when using the FSQ provider (overwrite logic).
- FSQ storage provider now prompts for login instead of auto-login after logout.

## 3.1

_Released January 29th, 2025_

### Vector Tiles

The new [Vector Tile layer](/docs/user-guides/c-types-of-layers/vector.md) allows the map to dynamically retrieve data based on the user's viewport and zoom level. This initial release supports both Mapbox Vector Tiles and PMTiles.

By leveraging the efficiency of vector tiles, users can visualize complex, large-scale datasets without compromising performance, making it easier to explore and analyze geospatial data.

![Vector layer](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/images/kepler-vector.gif)

### DuckDB Support & SQL Explorer

Leverage DuckDB directly within kepler.gl for your geospatial projects with big data. Write and execute SQL queries to perform custom analyses, visualizing the results on your map.

DuckDB enables in-browser data processing, allowing you to work with large datasets without the need for external infrastructure.

![SQL Data Explorer](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/images/kepler-duck-db.png)

### AI Assistant

Kepler’s AI assistant can edit the map, including filters, base map customization, and a variety of layer configurations. Accessible via text chat, voice chat, and screenshot. The assistant can also produce SQL from natural language, which can be passed to DuckDB.

![AI Assistant](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/images/kepler-ai-assistant.png)

### Base Map Updates: MapLibre + Mapbox

Mapbox and MapLibre base maps are now simultaneously supported.

### Color Scale Improvements

Custom color scale is now supported in categorical/ordinal fields, aggregate layers, and other layer components. In addition, custom breaks are now supported within the color scales.

### Value Formatting

Formatting for numeric values (e.g. 10,000 can be formatted 10k, $10,000.00, etc; .42 can be formatted as 42%).

### Animation Improvements

Includes various updates to the user interface for animation (for both time filters and the trip layer). You may also sync the layers (such as the trip layer) with filters, and conversely sync filters with the layer.

### Legend Improvements

The legend is now both movable and resizable, supports the editing of legend values, and offers a scale for radius scaling.

### Various Layer Improvements

A number of improvements to layers, including:

- Zoom to layer button lets users center their viewport on the layer’s data
- Point layer now supports geojson
- Arc layer supports creation from h3
- A vast number of other layer improvements

This release also includes a wide range of bug fixes and performance improvements, which can be viewed in the [full change log.](../CHANGELOG.md)
