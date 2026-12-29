# Types of Layers

## Single Feature Layers

Single feature layers render 1 feature

## Point

![Point layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image34.png 'Point layer')

Point layers draw points for a given event or object based on its location - latitude and longitude.

## Voronoi Mosaic

[Voronoi Mosaic](t-voronoi.md) creates irregular nearest-site cells around point locations.
Color cells by an attribute to compare stores, stations, sensors, and facilities. Cell
boundaries follow the point distribution; they do not represent travel-time catchments.

## Particle Emitter

[Particle Emitter](v-emitter.md) draws an animated effect at each point, such as a volcano, wildfire,
waterfall, thunderstorm, tornado, or polar lights. Its height and intensity can follow data attributes.

## Arc

![Arc layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/c-arc-layer.png 'Arc layer')

Arc layers draw an arc between two points. They’re useful for visualizing the distance between two points as well as comparing distances in 3D. Note that arc layers don’t show routes between points, but simply the distance between the two points. The tallest arc represents the greatest distance.

To draw arcs, your dataset must contain the latitude and longitude of two different points for each arc.

Layer Attributes: Color/ Color Based On, Opacity, Stroke Width/ Stroke Based On, High Precision Rendering

## Line

![Line layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/c-line-layer.png 'Line layer')

Line layers are the 2D version of arc layers. Both draw a line between two points to represent distance, but in a line layer, the drawing lies flat on the map.

Layer Attributes: Color, Stroke, High Precision Rendering

## Hexbin

![Hexbin layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/c-hexbin-layer.png 'Hexbin layer')

Hexbin aggregates points into hexagons. The counts can be represented through color and/or height.

Layer Attributes: Color/ Color Based On, Filter by Count Percentile, Opacity, Hexagon Radius (km), Coverage (Radius), Enable Height, Elevation Scale/ Height Based On, High Precision Rendering

## Heatmap

![Heatmap layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/c-heat-map.png 'Heatmap layer')

Heatmap is a graphical representation of data in which data values are represented as colors.

Layer Attributes: Color, Opacity, Radius, Weight

## Cluster

![Cluster layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/c-cluster-layer.png 'Cluster layer')

Cluster layers visualize aggregated data based on a geospatial radius.

Layer Attributes: Color, Cluster Size

## Icon

![Icon layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image33.png 'Icon layer')

Icon layers are a type of point layer. They allow you to differentiate between points by assigning icons to points based on a field. For example, you might use icons to differentiate between types of venues and points of interest.

Layer Attributes: Color, Radius, Label, High Precision Rendering

To see the icon menu, create a new icon layer and click how to draw an icon layer:

![How to Draw Icon Layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image38.png 'How to Draw Icon Layer')

## Grid

![Grid layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image21.png 'Grid layer')
![3D Grid layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/c-grid-layer.png '3D Grid layer')

Grids layers are similar to heatmaps. They show the density of points. They provide visual discrepancy in a map where multiple heatmap-style layers are present.

Layer Attributes: Color, Radius, Height, High Precision Rendering

## GeoJSON

![GeoJSON layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image20.png 'GeoJSON layer')
![Polygon geoJSON layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image7.png 'Polygon geoJSON layer')

GeoJSON layers can display either paths, polygons or points. For example, a path GeoJSON layer can display data like trip routes. A polygon GeoJSON layer is essentially a [choropleth](https://en.wikipedia.org/wiki/Choropleth_map) layer and works best for rendering geofences. To add a GeoJSON layer, your dataset must contain geometry data.

## H3

![H3 layer - contour](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/c-h3-layer.png 'H3 layer')

H3 layers visualize spatial data using [H3 Hexagonal Hierarchical Spatial Index](https://www.uber.com/blog/h3/).

To use H3 layer, you need a `hex_id` in your dataset, which can be generated using [h3-js](https://github.com/uber/h3-js) from latitude, longitude and resolution.

## S2 Layer

![S2 Layer](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/l-s2.png 'S2 layer')

To use S2 layer, you need to assign a column containing S2 tokens.

## A5 Layer

To use A5 layer, you need to assign a column containing [A5](https://a5geo.org) cell identifiers. Kepler.gl auto-detects columns named `a5`, `a5_token`, or `a5_id`.

The A5 layer is optional and disabled by default. Enable it with `enableA5Layer: true` in the application configuration.

## GeoHash Layer

To use GeoHash layer, you need to assign a column containing [Geohash](https://en.wikipedia.org/wiki/Geohash) cell identifiers. Kepler.gl auto-detects columns named `geohash`, `geo_hash`, or `geohash_id`.

The GeoHash layer is optional and enabled by default. Disable it with `enableGeohashLayer: false` in the application configuration.

## Vector Tile Layer

![Vector Tile layer](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/documentation/layer-types/vector-tile.png 'Vector Tile Layer')

Vector Tile Layer makes it possible to visualize very large datasets through MVTs (Mapbox Vector Tiles). To optimize performance, the layer only loads and renders tiles containing features that are visible within the current viewport.

Supported URL templates:

- MVT (https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/{z}/{x}/{y}.mvt?access_token=your-mapbox-acceess-token)
- pmtiles (https://your-cdn/filename.pmtiles)

For step-by-step instructions, see [Vector Tile Layer — How to add](./m-vector-tile-layer.md).

## Raster Tile Layer (experimental)

![Raster Tile layer](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/documentation/layer-types/raster-tile.png 'Raster Tile Layer')

Raster layers are used to show satellite and aerial imagery. They allow you to work interactively directly with massive, image collections stored in .pmtiles (in raster format) or Cloud Optimized GeoTIFF format.

Supported URL templates:

- Users can reference remote **.pmtiles files in raster format** for raster layers by supplying a direct link to the file.

- **Cloud-Optimized GeoTIFFs (COG)** can also be used in raster layers by providing standardized Spatio-Temporal Asset Catalog (STAC) metadata.

  - The metadata file must be a valid _STAC Item_ or _STAC Collection_, version 1.0.0 or higher.
  - Raster data referenced in STAC assets should be Cloud-Optimized GeoTIFFs and need to be publicly accessible via HTTPS.
  - STAC item and collections _must have Electro-Optical and Raster extensions_, and at least one asset must have both eo:bands and raster:bands information. common_name must be provided in eo:bands and data_type must be provided in raster:bands.
  - To use COGs with STAC metadata, you must run your own raster tile server (e.g., TiTiler). Example implementation: [kepler-raster-server](https://github.com/igorDykhta/kepler-raster-server).

  Examples of raster .pmtiles:

  - Swiss historical - https://public-bucket-for-tests.s3.us-east-1.amazonaws.com/historic-swis-18xx.pmtiles

  Examples of supported STAC Items:

  - Bangladesh rivers — https://4sq-studio-public.s3.us-west-2.amazonaws.com/sdk/examples/sample-data/raster/planet-skysat-opendata.json
  - Antarctica ice — https://4sq-studio-public.s3.us-west-2.amazonaws.com/sdk/examples/sample-data/raster/sentinel-2-l2a.json
  - Kiribati island — https://4sq-studio-public.s3.us-west-2.amazonaws.com/sdk/examples/sample-data/raster/stac-example.json

  Examples of supported STAC Collections:

  - sentinel-2-l1c — https://earth-search.aws.element84.com/v1/collections/sentinel-2-l1c
  - modis-09A1-061 — https://planetarycomputer.microsoft.com/api/stac/v1/collections/modis-09A1-061
  - landsat-c2-l1 — https://planetarycomputer.microsoft.com/api/stac/v1/collections/landsat-c2-l1

For step-by-step instructions, see [Raster Tile Layer — How to add](./n-raster-tile-layer.md).

## Zarr Layer (experimental)

Zarr layers display raster slices from remote climate and weather datasets. Select a variable and use numeric, categorical, or time coordinates as a timeline axis.

Zarr is enabled by default, including in the demo app. Set `enableZarrLayer: false` in the application configuration to hide it from Add Data and the layer type pickers. Existing saved Zarr layers can still render.

For setup, timeline controls, and save/load behavior, see [Zarr Layer](./s-zarr-layer.md).

## WMS Layer (experimental)

![WMS layer](https://4sq-studio-public.s3.us-west-2.amazonaws.com/statics/keplergl/documentation/layer-types/wms.png 'WMS Layer')

- Web Map Service (WMS) layers render raster tiles from OGC WMS servers.
- This feature is experimental and disabled by default. To try it, enable `enableWMSLayer: true` in the application configuration.
- When enabled, add a WMS service via the Tilesets modal by providing the service URL and selecting a named layer. Feature info on click is supported for queryable layers.

Examples of supported WMS Tiles:

- https://ows.terrestris.de/osm/service
- https://opengeo.ncep.noaa.gov/geoserver/conus/conus_cref_qcd/ows
- https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi
- https://geo.stadt-muenster.de/mapserv/starkregen_serv

For step-by-step instructions, see [WMS Layer — How to add](./o-wms-layer.md).

## ArcGIS Image Layer

ArcGIS Image layers show maps and imagery rendered by public ArcGIS `MapServer` and `ImageServer` services. See [ArcGIS Image Layer](./u-arcgis-image-layer.md).

## Flow Layer (experimental)

Flow layers visualize movement between locations as aggregated origin-destination flows. They are useful for displaying migration patterns, commute data, trade routes, and any dataset that represents movement between geographic points.

The layer automatically clusters nearby locations at different zoom levels, draws flow lines proportional to magnitude, and renders location totals as circles. It supports two column modes: **Lat/Lng** (source/target coordinates) and **H3** (source/target H3 hexagonal indices). An optional count column controls flow magnitude.

- This feature is experimental and currently enabled by default via `enableFlowLayer: true` in the application configuration.

Layer Attributes: Color Range, Opacity, Animation, Curved Lines, Adaptive Scales, Fade, Fade Amount, Clustering, Location Totals, Max Top Flows, Dark Base Map

For detailed instructions, see [Flow Layer](./q-flow-layer.md).

## 3D Tile Layer (experimental)

3D Tile layers render photogrammetry meshes, buildings, terrain and other 3D content served as OGC 3D Tiles or I3S tilesets. The layer streams and renders tiles based on the current viewport and camera position, loading detail on demand.

Supported providers:

- OGC 3D Tiles 1.0 / 1.1 (any `tileset.json` endpoint)
- Google Photorealistic 3D Tiles (requires a Google Maps API key)
- Cesium Ion (requires a Cesium Ion access token)
- ArcGIS I3S scene services

Example ArcGIS I3S tileset:

- San Francisco Buildings — https://tiles.arcgis.com/tiles/z2tnIkrLQ2BRzr6P/arcgis/rest/services/SanFrancisco_Bldgs/SceneServer/layers/0

Example Cesium Ion tilesets (require access token):

- Washington DC mesh — https://assets.ion.cesium.com/57588/tileset.json
- Melbourne point cloud — https://assets.ion.cesium.com/43978/tileset.json
- Mount St. Helens — https://assets.cesium.com/33301/tileset.json

Example generic OGC 3D Tiles:

- Royal Exhibition Building (point cloud) — https://raw.githubusercontent.com/visgl/deck.gl-data/master/3d-tiles/RoyalExhibitionBuilding/tileset.json

For step-by-step instructions, see [3D Tile Layer — How to add](./p-3d-tile-layer.md).

[Back to table of contents](../README.md)
