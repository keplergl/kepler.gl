# Raster Tile Layer — How to add (experimental)

To add a local `.pmtiles` archive, drop it into **Add Data → Upload**. Kepler.gl reads the archive to select the vector or raster layer. After reopening a saved map, upload the same file again to reconnect its layer.

Use Raster Tile layer to visualize satellite/aerial imagery from raster pmtiles or COGs via STAC metadata.

1. Open Add Data → Tilesets.
2. Select Raster Tile tileset type.
3. Paste URL to the tileset:
   - pmtiles (raster format): provide a direct HTTPS URL to a .pmtiles file containing raster imagery. Raster pmtiles don't require dedicated raster tile servers. For 3D terrain, see [Elevation](#elevation).
   - COG: provide a direct HTTPS URL to a Cloud Optimized GeoTIFF (`.tif` / `.tiff`, or an extensionless endpoint such as NextGIS Web `/cog`). The public [TiTiler](https://titiler.xyz) service is used automatically for metadata and tile serving. TiTiler doesn't provide elevation; use DEM tiles instead, see [Elevation](#elevation).
   - STAC Item/Collection (COGs): provide a HTTPS URL to a STAC Item or Collection. Both STAC 1.0.x (with EO + Raster extensions) and STAC 1.1.0+ (with core `bands`) are supported. For this option you need to provide a [compatible raster tile server](https://github.com/igorDykhta/kepler-raster-server).
4. Click Add.
5. Style band selection and opacity as needed in Layers panel.

Important notes for COGs via STAC:

- **STAC 1.0.x:** The STAC Item/Collection must include EO and Raster extensions with `eo:bands` and `raster:bands`.
- **STAC 1.1.0+:** Items using the core `bands` field (where band metadata lives directly on each asset instead of separate `eo:bands`/`raster:bands` extensions) are also supported. Each band object should include `data_type` and optionally `eo:common_name` and `statistics`.
- Both formats can coexist within a single STAC item (some assets using legacy extensions, others using core `bands`).
- COG assets must be publicly accessible over HTTPS.
- You must run your own raster tile server (e.g., TiTiler). Example implementation that supports collections and elevations: [kepler-raster-server](https://github.com/igorDykhta/kepler-raster-server).

# Loading standalone COG files

You can load a Cloud Optimized GeoTIFF directly by pasting its URL into the "Tileset metadata URL" field. kepler.gl detects COGs from:

- a `.tif`, `.tiff`, or related GeoTIFF file extension
- a path that ends with `/cog` (for example NextGIS Web COG resources)
- the response `Content-Type` (or TIFF magic bytes) when the URL has no recognizable extension, via a HEAD request and a small ranged GET fallback

When a COG URL is detected, kepler.gl automatically fetches STAC metadata from the public [TiTiler](https://titiler.xyz) service (`/cog/stac` endpoint) and sets `https://titiler.xyz` as the raster tile server.

- **No self-hosted server required** — the public TiTiler instance handles both metadata and tile serving.
- The public TiTiler service doesn't provide elevation. Configure DEM tiles to use 3D terrain, see [Elevation](#elevation).
- The COG file must be publicly accessible over HTTPS. Extensionless URLs that are not a `/cog` path also need CORS so kepler.gl can read `Content-Type`.
- If the "Raster tile servers" field is empty when you paste a COG URL, it will be auto-filled with `https://titiler.xyz`.

# Animate a single-band value cutoff

In **Single Band** mode, turn on **Maximum band value** and enter a cutoff in the units stored in the raster. The layer stays unchanged until you enter a value. For example, if the band contains tide arrival levels in metres, a cutoff of `1.8` shows cells at or below 1.8 m. The existing NoData mask still applies. Use a COG or a STAC raster that serves numeric band tiles, not a pre-colored PMTiles or bitmap source. The comparison uses Float32 precision, so it cannot distinguish all adjacent integer values above 16,777,216.

In **Create Animation**, add a **Maximum band value** property track for the raster layer and enter the starting and ending levels. The animation changes which cells are visible without changing the color scale or requesting new tiles for each threshold.

# Elevation

Raster tiles can be draped over 3D terrain when the map is in 3D view, starting from zoom level 9. Elevation comes either from DEM tiles or from a raster tile server.

## DEM tiles

Kepler.gl can build terrain in the browser from DEM image tiles, for STAC, COG and raster PMTiles sources. No raster tile server with elevation support is needed. Applications that embed kepler.gl enable it with `rasterElevationSource`:

```js
import {initApplicationConfig, MAPTERHORN_ELEVATION_SOURCE} from '@kepler.gl/utils';

initApplicationConfig({rasterElevationSource: MAPTERHORN_ELEVATION_SOURCE});
```

Raster PMTiles with terrain, a historic map of Lake Lucerne:

![Historic map of Lake Lucerne from raster PMTiles, draped over 3D mountains](../images/raster-terrain-pmtiles.jpg)

STAC Item with terrain, a Sentinel-2 image of Mount Rainier. The imagery comes from a raster tile server without elevation support, and the heights come from the DEM tiles:

![Sentinel-2 image of Mount Rainier from a STAC Item, draped over 3D terrain](../images/raster-terrain-stac.jpg)

`MAPTERHORN_ELEVATION_SOURCE` uses the public [Mapterhorn](https://mapterhorn.com) tiles, which need no API key. The option is off by default, because the tile host can see which areas are viewed. Mapterhorn publishes no usage limits or availability guarantees, so consider hosting your own tiles for production.

To use another source:

```js
initApplicationConfig({
  rasterElevationSource: {
    // tile URL template, or a URL of a raster .pmtiles archive
    url: 'https://example.com/dem/{z}/{x}/{y}.png',
    encoding: 'mapbox', // 'terrarium' by default
    minZoom: 0,
    maxZoom: 14,
    attribution: {title: 'Example DEM', url: 'https://example.com'}
  }
});
```

- Supported encodings are Terrarium and Mapbox Terrain-RGB.
- Terrain from DEM tiles isn't available in globe view. Raster tiles stay flat there.
- Where the source has no tile at the current zoom level, the closest available parent tile is used.
- Tiles must be served with CORS headers.
- The source is saved with tilesets added by URL. Don't put private access tokens in it.
- When a DEM source is set, it's used instead of elevation from raster tile servers.

## Raster tile servers

Without a DEM source, provide one or more compatible raster tile servers when adding the tileset. Enter them in the "Raster tile servers" field of the Add Tileset form.

- For STAC Items/Collections: compatible raster tile servers are required.
- For raster .pmtiles: raster tile servers are optional for imagery, but required if you plan to use elevation without a DEM source.
- The server must expose COGs as XYZ tiles and support elevation/DEM tiles. Example implementation: [kepler-raster-server](https://github.com/igorDykhta/kepler-raster-server) (TiTiler-based).

Example Raster .pmtiles:

- Swiss historical - https://public-bucket-for-tests.s3.us-east-1.amazonaws.com/historic-swis-18xx.pmtiles

Example STAC Items:

- Bangladesh rivers — https://4sq-studio-public.s3.us-west-2.amazonaws.com/sdk/examples/sample-data/raster/planet-skysat-opendata.json
- Antarctica ice — https://4sq-studio-public.s3.us-west-2.amazonaws.com/sdk/examples/sample-data/raster/sentinel-2-l2a.json
- Kiribati island — https://4sq-studio-public.s3.us-west-2.amazonaws.com/sdk/examples/sample-data/raster/stac-example.json

Example STAC Collections:

- sentinel-2-l1c — https://earth-search.aws.element84.com/v1/collections/sentinel-2-l1c
- modis-09A1-061 — https://planetarycomputer.microsoft.com/api/stac/v1/collections/modis-09A1-061
- landsat-c2-l1 — https://planetarycomputer.microsoft.com/api/stac/v1/collections/landsat-c2-l1

[Back to layer overview](./README.md)
