# Kepler.gl MCP

## Beneath Hawaiʻi

What connects the Hawaiian Islands below the Pacific? Lower a simulated waterline by 5,000 m in 20 seconds. A pale line marks today’s approximate coast as the volcanic slopes join into a ridge. This simulated waterline illustrates the shape of the seabed.

**Original map and visual concept by Igor Dykhta.** See his [Day 20 · Hexagons — Beneath the Hawaiian Islands](https://www.linkedin.com/feed/update/urn:li:activity:7529544197813526528/) post for the #30DayMapChallenge. This tutorial recreates the idea with NOAA elevation samples and Kepler.gl.

![A simulated drawdown reveals the Hawaiian Ridge beneath a fixed coastline](./images/kepler-gl-mcp.jpg)

[Download the editable map, data and walkthrough](./assets/beneath-hawaii.zip)

- **Watch the finished map.** Open `reference/hawaii.json` in an empty Kepler.gl map and play the camera tour.
- **Build the animation.** Copy `reference/starter.json` to the folder containing `commands.json` and skip to step 3. The starter contains both datasets, the color scale, a flat H3 layer, a coastline and a numeric filter. It has no animation or annotations.
- **Rebuild the data.** Start at step 1. The preparation script creates the same starter from the NOAA tile.

**Version check.** Use a build with H3 elevation offset, experimental hillshade, numeric range animation, filter-bound annotation readouts and MCP font selection. The app needs the changes in [#4803](https://github.com/keplergl/kepler.gl/pull/4803). A plugin can only use features exposed by its connected app.

## 1. Get the elevation grid

Open [NOAA ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model). Under **GeoTiff Format**, choose **15 Arc-Second Resolution** and then **Ice surface elevation geotiff**. In the [tile directory](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/), download [ETOPO_2022_v1_15s_N30W165_surface.tif](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/ETOPO_2022_v1_15s_N30W165_surface.tif). Keep its name and place it next to `prepare.py`.

You can also download the same file from a terminal.

```sh
curl -fLO https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/ETOPO_2022_v1_15s_N30W165_surface.tif
```

**Check the tile.** The file is about 21 MiB. `N30W165` identifies its northwest corner at 30° N, 165° W. It covers 15–30° N and 165–150° W, including Hawaiʻi. The 3,600 × 3,600 pixels store elevation in meters. Negative values describe the seafloor. The source ID and geoid tiles contain different quantities.

## 2. Turn pixels into H3 cells

Review `prepare.py` and use Python 3.11. These commands create an isolated environment on macOS or Linux.

```sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python prepare.py
```

In Windows PowerShell, use `py -3.11 -m venv .venv` and `.\.venv\Scripts\Activate.ps1` for the first two commands.

The script checks the tile’s SHA-256 checksum and reads its geographic bounds and pixel spacing. It computes elevation in three steps.

1. Select [H3 cells](https://h3geo.org/docs/api/regions/) at resolution 7 whose centers fall within 18.05–22.70° N and 160.95–154.25° W. The Python H3 API takes latitude first.
2. Find each cell’s center in the raster. Interpolate between the four nearest pixel centers and round to whole meters. Each hexagon represents one center sample.
3. Keep elevations of −5,000 m and above. Write the H3 ID, center coordinates and signed elevation to `ridge.csv`.

The core calculation in `prepare.py` converts geographic coordinates into raster positions. The half-pixel offset accounts for the difference between the tile corner and the first pixel center. Row numbers increase toward the south.

```python
rows = row0 + (north - lat) / dy - 0.5
cols = col0 + (lng - west) / dx - 0.5
meters = map_coordinates(z, [rows, cols], order=1, mode="constant", cval=np.nan)
```

Keep `template.json` beside the script. It supplies the styles, the column bindings and the initial range filter. Run the script in a fresh folder to avoid overwriting any output.

| Output | Contents |
| --- | --- |
| `ridge.csv` | 50,981 H3 cells with signed elevations from −5,000 to 4,080 m |
| `coast.csv` | 1,154 shared edges between sampled land and seabed cells |
| `starter.json` | Both tables embedded in an editable map |

The first data row in `ridge.csv` demonstrates the difference between elevation and drawing height.

```csv
hex_id,lat,lng,elevation_m,display_m
874641688ffffff,22.696245,-159.953536,-4648,3520
```

## 3. Start with a flat H3 map

Install Node.js 24 with npm 11 on the same computer as your browser. Choose the commands for your client. The Live Maps plugin uses the Model Context Protocol (MCP) to communicate with the browser map.

**Codex**

```sh
codex plugin marketplace add keplergl/kepler.gl
codex plugin add kepler-gl-live@kepler-gl
```

**Claude Code**

```sh
claude plugin marketplace add keplergl/kepler.gl
claude plugin install kepler-gl-live@kepler-gl
```

Start the client in the extracted folder. Keep the map tab active and the same chat open through step 7. The five prompts are also in `prompts.md`. Each entry of `commands.json` pairs a map tool with its exact input. The numbering starts at 1. These inputs use the IDs in the starter project.

```text
Use Kepler.gl Live Maps in a fresh map. Open starter.json in this folder
with map_open-project. If local file import is unavailable, let me load
it in the app and then inspect the open map. Keep this session for all steps.
Confirm the ridge and coast tables, the Hawaiian Ridge H3 layer, the line
layer and an enabled range filter with ID drawdown on elevation_m.
Inspect map_get-layer-options and map_property-transitions discovery.
Confirm that display_m can drive elevation offset, elevation_m can drive
hillshade, and the filter offers rangeMin. Stop if any binding is missing.
```

The starter’s 15 color classes use signed elevation. Deep blues show offshore samples, greens show shallower slopes, and ochres mark the peaks. The filter initially includes elevations from 0 through 4,080 m. You should see 2,783 cells.

## 4. Shade the ridge and trace the coast

```text
Read commands.json as data. Run entry 1 (one-based) using the indicated
map tool and input. Check the returned settings and read them back.
Keep the scale, colors, coastline and no_map background from the starter.
Verify that the H3 layer uses display_m for fixed elevation offset,
elevation_m for hillshade and no height extrusion.
```

The H3 layer draws each cell at `display_m = (elevation_m + 5000) × 10`. This lifts the deepest sample to zero and exaggerates relief tenfold. A fixed elevation offset uses those drawing coordinates directly. With extrusion off you see cell tops without walls. A sea-level cell sits at a drawing height of 50,000 m.

Hillshade uses `elevation_m` and neighbors at the same resolution to estimate slope. The example uses an azimuth of 305° and intensity 1.1. Leave scene lighting off. This experimental setting is available through MCP or the API.

For each nonnegative cell, `prepare.py` traces the boundary shared with each sampled negative neighbor. It skips missing neighbors at the edge of the study area. A separate Line layer draws those edges at 50,000 m. Keeping them in a separate table prevents the ridge filter from changing the coastline.

![The opening frame with the island callouts added in step 6](./images/kepler-gl-mcp-islands.jpg)

## 5. Animate the water and camera

```text
Run entries 2–4 of commands.json in order. Confirm the three camera stops
and the drawdown filter's single rangeMin block, easing from 0 to -5000
between 1450 and 17000 ms. Leave the upper bound at 4080. Use the actual
filter ID for the target. Inspect an existing block before retrying.
```

The camera moves from Islands to Slopes and back to a wide view of the Ridge. The filter starts moving 1.45 seconds into the tour and stops at 17 seconds. At every frame the visible cells have `elevation_m >= rangeMin`. The lower bound is a physical elevation in meters. The drawing height and hillshade never enter the filter calculation.

To inspect the track, call `map_property-transitions` with `{"action":"get","target":{"type":"filter","id":"drawdown"}}`. If you created your own filter, discover its ID first.

![At the midpoint the filter exposes 10,426 cells at −2,500 m](./images/kepler-gl-mcp-slopes.jpg)

## 6. Add live captions and label the islands

```text
Run entries 5–31 of commands.json in order. Add the captions, points and
opacity transitions with the supplied IDs. Check the three timed notes
and the two fades on site5. Confirm 15 viewport captions and six geographic
callouts. Verify Georgia on both title lines and the water level, with
Arial for the supporting text. The sea caption should read rangeMin from
drawdown, cells should count filtered rows from ridge and progress should
use 20000 ms. Preserve the credit to Igor Dykhta. Avoid duplicate IDs.
```

In **Annotations**, set the sea-level caption’s content to **Filter bound** and select the lower bound of `elevation_m`. The readout is `{"type":"range","filterId":"drawdown","property":"rangeMin","format":"integer","suffix":" m"}`. The exposed count uses `{"type":"count","dataId":"ridge","format":"integer","suffix":" exposed hexagons"}`. It includes every passing row in the ridge dataset, even outside the camera view.

The island labels use longitude first and a display height of 50,000 m. Watch Kamaʻehuakanaloa fade in during the approach and out during the return. Select each annotation to change its text, style or binding.

## 7. Preview, save and export

```text
Render native 1280 × 720 previews with cameraTimeMs set to 0, 9225,
18000 and back to 0. Check 2783, 10426, 50981 and 2783 visible cells.
Save hawaii.json with embedded data and includeCredentials false.
Export the 20000 ms tour as hawaii.webm, format webm-native, 1280 × 720,
30 fps, cameraAnimation and dataAnimation true. Poll the job through
completion and save the file while the map remains connected.
Verify 600 decoded frames with ffprobe if available.
```

![Native Kepler.gl export with a changing lower bound and exposed cell count](./images/kepler-gl-mcp-ridge.gif)

**Check the framing.** The examples used a 1,380 × 855 browser viewport. Keep the same browser size and side panel layout while previewing and recording. Kepler.gl fits the live viewport to the export. After reopening the project, verify that both Kauaʻi and Hawaiʻi fit in the opening and closing shots. If the right edge cuts off Hawaiʻi, reduce all three zoom values by the same amount and preview again.

**Check the result.** Compare the native previews at the same elapsed times. The GIF is a compact preview. The exported WebM keeps 30 frames per second.

| Elapsed time | Water level | Exposed cells | Look for |
| --- | ---: | ---: | --- |
| 0 s | 0 m | 2,783 | Separate islands and a pale shoreline |
| 9.225 s | −2,500 m | 10,426 | Wider slopes and a changing exposure count |
| 18 s | −5,000 m | 50,981 | The ridge and the original coast together |

**Check the midpoint in the preview.** Use `cameraTimeMs: 9225` to verify the exact count of 10,426. At 30 fps, 9.225 seconds falls between two video frames. A nearby frame in the exported WebM can show a slightly different water level and count.

Save the `hawaii.json` download while the bridge is connected. If your browser shows the JSON as text, use **Save As**. Keep your own export separate from `reference/hawaii.json`. To verify the WebM with FFmpeg, run the following command.

```sh
ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=width,height,r_frame_rate,nb_read_frames hawaii.webm
```

Expect `1280`, `720`, `30/1` and `600`. Keep the browser tab active until export finishes. If rendering stalls, close unused map tabs, bring this map to the front and confirm the existing job has stopped before starting another one. See [Export Video](./k-save-and-export.md#export-video) for other sizes and formats.

## Optional film layout

![Finished video frame with the film title, elevation key, island labels and credits](./images/kepler-gl-mcp-film.jpg)

The native export above keeps the title, sea level, count, progress and callouts editable in Kepler.gl. For the earlier film layout, the download includes a separate finishing script. It draws a dark ocean gradient, a two-line title, an elevation key with a moving marker, short captions, credits and a scale bar over a fresh native render. The bar shows approximate horizontal scale at the camera center. The thin line near the footer tracks the fraction of the 5,000 m drawdown.

The sample client reads `reference/frames.json`. Each frame supplies elapsed time, camera position, filter bounds, the exposed count and formatted readouts. Change `installArtwork` in `finish.cjs` to design a different title, legend or animation. The artwork runs in a separate local Chrome instance. Kepler.gl receives no client code.

Use the supplied reference project and original timing for this pass. Install Node.js 24, Chrome, FFmpeg with libx264 and ffprobe. Use Georgia and Arial to match the screenshots. Set `CHROME_PATH` to the browser executable if Chrome is installed in a custom location. In the extracted folder, run these commands.

```sh
node finish.cjs --prepare
npm install --no-save --ignore-scripts puppeteer-core@24.42.0
```

Open the resulting `clean.json` in a fresh map. It keeps the geographic callouts and uses black behind the terrain so the script can add the ocean. Export with the same settings as step 7, saving this second video as `clean.webm` beside `finish.cjs`. Run the following command.

```sh
node finish.cjs
```

The script writes `ocean.png` and `Beneath-Hawaii.mp4` and checks the decoded frame count. Move both outputs aside before rendering again. Font availability and video compression can change the appearance.

**Save your work.** Reopen `hawaii.json` to edit the map and its native annotations. To reproduce the film, also keep `finish.cjs`, `clean.webm` and the `reference` folder together. Client artwork lives in the script. Saving a Kepler.gl project or exporting HTML does not embed it. If you edit the camera or data, update both the map video and the frame data before rendering again.

**For developers.** The included frame data comes from a local sampler for this single-filter project. It uses Kepler.gl’s camera, animation and readout functions and checks each count against the unrounded filter range. There is no public MCP command for this complete timeline yet. To regenerate `reference/frames.json`, run the following command from a checkout of #4803 with dependencies installed. Substitute the path to the extracted script.

```sh
NODE_ENV=test node -r ./babel-register.js -r @loaders.gl/polyfills /path/to/sample-frames.cjs
```

## Try a different ending in the editable project

In the animation editor change the final value of `rangeMin` to −2,500 m. At 18 seconds the count should now show 10,426 cells. Leave all three camera stops unchanged to compare the two endings.
