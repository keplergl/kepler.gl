# Kepler.gl MCP

## Beneath Hawaiʻi

What connects the Hawaiian Islands below the Pacific? Follow a simulated 5,000 m drop in sea level over 20 seconds. The pale line marks today’s approximate coast. As the water falls, watch the underwater slopes join into a ridge.

![The exposed Hawaiian Ridge with hillshading, present-day coastline and live water-level and exposure readouts](./images/kepler-gl-mcp.jpg)

[Download the tutorial files](./assets/beneath-hawaii.zip)

Unzip the files and open a terminal in the folder containing `prepare.py`. You can take any of three paths.

- **Start from NOAA data.** Follow steps 1 and 2 to sample the elevation grid.
- **Start with the prepared cells.** Copy `reference/ridge.csv` next to `prepare.py` and go to step 3.
- **Inspect the finished project.** Open `reference/hawaii.json` in an empty Kepler.gl map that supports the three H3 elevation controls. Play the timeline and inspect the layer’s water level track. This one project includes all the data.

**Version check.** The Live Maps plugin connects to a running Kepler.gl app. That app must expose H3 surface geometry, hillshade and water levels and support layer and progress readouts in Annotations. Check that **Annotations → Presentation** is available. Until the required versions are released, use a development build with the features in steps 3 and 6.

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

The script checks the tile’s SHA-256 checksum and reads its geographic bounds and pixel spacing. Then it performs three steps.

1. Select [H3 cells](https://h3geo.org/docs/api/regions/) at resolution 7 whose centers fall within 18.05–22.70° N and 160.95–154.25° W. The Python H3 API takes latitude first.
2. Find each cell’s center in the raster. Interpolate between the four nearest pixel centers and round to whole meters. Each hexagon represents one center sample.
3. Keep elevations of −5,000 m and above. Write the H3 ID, center coordinates and signed elevation to `ridge.csv`.

The core calculation in `prepare.py` converts geographic coordinates into raster positions. The half-pixel offset accounts for the difference between the tile corner and the first pixel center. Row numbers increase toward the south.

```python
rows = row0 + (north - lat) / dy - 0.5
cols = col0 + (lng - west) / dx - 0.5
meters = map_coordinates(z, [rows, cols], order=1, mode="constant", cval=np.nan)
```

The script creates a new file. Use a fresh working folder for a repeat run.

**Check the CSV.** Expect 50,981 unique cells, including 2,783 at or above sea level. The elevations range from −5,000 to 4,080 m. Keep `hex_id` as text so the map can read the cell geometry.

```csv
hex_id,lat,lng,elevation_m
874641688ffffff,22.696245,-159.953536,-4648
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

Start an interactive session in this folder. Keep the same chat and map tab open through step 7. Allow local network access for Kepler.gl if your browser asks. The plugin transfers the selected file to the connected map. Keep the session URL private.

Send the five English prompts in order. You can also copy all five from `prompts.md` for one uninterrupted run.

```text
Use Kepler.gl Live Maps and Animation Storytelling to build a 20-second
editable map in one fresh browser session. Work only from ridge.csv in this
folder, using the plugin's native tools. Load it as ridge and create one flat
H3 layer called Hawaiian Ridge with hex_id for geometry and elevation_m for
color. On map_add-layer, use colorBy "elevation_m", omit colorType and
supply this numeric colorMap of upper breaks. Use null for the last class.
[
  {"value": -4750, "color": "#0F334C"},
  {"value": -4250, "color": "#123F58"},
  {"value": -3750, "color": "#144C64"},
  {"value": -3250, "color": "#195D73"},
  {"value": -2750, "color": "#1C6E81"},
  {"value": -2250, "color": "#29818D"},
  {"value": -1750, "color": "#369398"},
  {"value": -1250, "color": "#5DAAA5"},
  {"value": -750, "color": "#83C1B2"},
  {"value": -250, "color": "#9ACBB0"},
  {"value": 0, "color": "#B0D4A9"},
  {"value": 625, "color": "#739B57"},
  {"value": 1875, "color": "#BFB16D"},
  {"value": 3125, "color": "#CE8550"},
  {"value": null, "color": "#FAE2B5"}
]
Set opacity and coverage to 1, outline off, basemap no_map. Confirm 50,981
rows and one H3 layer. Inspect map_get-layer-options for surface, hillshade,
enableWaterLevel, waterLevel, showShoreline and the numeric sizeField choice
elevation_m. Stop if the connected app lacks these controls.
```

**Check the map.** Look for one [H3 layer](./c-types-of-layers/j-h3.md) with 50,981 cells. The hexagons get their geometry from `hex_id`. The colors come from `elevation_m`. No bathymetric basemap is involved.

The last ocean band ends at 0 m. Land starts at 0 m. These breaks belong to this example. Change the palette under **Color** without changing the elevation measurements.

Check that `settings.sizeField.options` includes `elevation_m` and the connected app advertises the controls above. An older demo can still show a flat H3 map. Installing the plugin alone cannot upgrade its renderer.

## 4. Shade the ridge and trace the coast

```text
On the same layer, pass these options to map_set-layer-options. Keep the
signed values and the original colorMap. Read back sizeField, surface,
hillshade, enableWaterLevel and waterLevel with map_get-layer-options.
Keep map effects off. Leave titles and counters for the annotation step.
{
  "sizeField": "elevation_m",
  "waterLevel": 0,
  "enable3d": true,
  "sizeRange": [
    0,
    908
  ],
  "elevationScale": 100,
  "fixedHeight": false,
  "enableElevationZoomFactor": false,
  "opacity": 1,
  "coverage": 1,
  "outline": false,
  "surface": true,
  "hillshade": true,
  "hillshadeIntensity": 1.1,
  "hillshadeAzimuth": 305,
  "enableWaterLevel": true,
  "showShoreline": true
}
```

**Check the waterline.** At 0 m, 2,783 cells reach the surface. The pale outline follows shared H3 edges where a nonnegative sample meets a negative one. It stays at the original coastline throughout the animation. Gaps around the edge of the sampled area have no elevation. The renderer leaves those edges unmarked.

![The opening frame with island callouts added in step 6 and 2,783 exposed cells](./images/kepler-gl-mcp-islands.jpg)

### What gives the seabed its shape?

The three controls share a numeric height field. They work independently. To see what each contributes, pause playback and try these changes on the H3 layer.

| Control | What to try | What changes |
| --- | --- | --- |
| **Height → Rendering mode** | With 3D on, switch from **Surface** to **Extruded** and back | Extruded draws columns with side walls. Surface draws just the hexagonal tops at their scaled heights. The plugin saves this choice as `surface` (`true` for Surface). |
| **Elevation → Hillshade** | Turn 3D off and rotate the light from 305° to 125° | Opposite slopes brighten. Hillshade uses nearby cells, keeps the chosen color scale and works in a flat view. |
| **Elevation → Water level** | Turn the switch off | The entire ridge appears, including cells below sea level. Turn the switch back on to animate the threshold. |

With 3D off, choose the height field under **Elevation**. With 3D on, choose it under **Height**. Use **Present-day shoreline** to keep a reference line at 0 m. Restore the settings in step 4 before continuing.

**Try one cell.** Pause in 2D and set Water level to −5,000 m. Hover over a cell below −2,500 m, then raise the level to −2,500 m. Its fill, any layer text label and its tooltip should disappear together. A cell exactly at −2,500 m stays visible. Return to 0 m and restore 3D Surface before adding the camera tour.

Water level applies to this layer alone. Another layer using the same dataset keeps its own settings. Dataset filters apply first. Missing elevations stay hidden. Low points can disappear even when a ridge separates them from the ocean, so use this view to explore elevation rather than to predict flooding.

**Why leave Effects off?** Light and Shadow uses the sun and ambient light to illuminate 3D objects. Hillshade infers slopes from the grid itself. Applying both can give conflicting light directions.

Keep two height scales in mind.

- **Measured elevation** controls the water level, label and count. A cell appears when its elevation is at least the current water level. Zero is present-day sea level.
- **Display height** makes the slopes easier to see. The linear range maps −5,000…4,080 m to 0…908. Multiplying by 100 gives `(elevation_m + 5000) × 10` in display meters. The 10× exaggeration affects the geometry only. Disabling zoom scaling keeps that relationship stable.

This is a threshold visualization of sampled elevations. It does not model water flow or ocean connectivity.

## 5. Animate the water and camera

```text
Inspect the current tour and set these three camera stops in order. Use the
camera tour's seek action to align the map to time zero.
[
  {"id": "Islands", "name": "Islands", "camera": {"longitude": -158.97, "latitude": 20.29, "zoom": 6.76, "pitch": 19, "bearing": 0}, "holdDurationMs": 2000, "travelDurationMs": 5000},
  {"id": "Slopes", "name": "Slopes", "camera": {"longitude": -157.66, "latitude": 19.99, "zoom": 7.31, "pitch": 19, "bearing": 0}, "holdDurationMs": 1000, "travelDurationMs": 7000},
  {"id": "Ridge", "name": "Ridge", "camera": {"longitude": -158.97, "latitude": 20.29, "zoom": 6.76, "pitch": 19, "bearing": 0}, "holdDurationMs": 5000, "travelDurationMs": 0}
]
Discover the layer properties. Add exactly one waterLevel block on the H3
layer with its actual ID, using the block below.
{"id":"drawdown","startTimeMs":1450,"endTimeMs":17000,"startValue":0,"endValue":-5000,"easing":"easeInOut"}
```

**Check the track.** In the layer timeline, look for one `waterLevel` block. It starts at 1.45 seconds, ends at 17 seconds and uses `easeInOut`. The renderer shows cells where `elevation_m >= waterLevel`. At 9.225 seconds the water level reaches −2,500 m. The unfiltered sample has 10,426 exposed cells at that point, regardless of the height multiplier. The counters you will add in step 6 read the same animated property and filtered elevations. The count covers the whole filtered dataset, including cells outside the current camera frame.

**If the agent gets a missing target error**, have it read the water track with `map_property-transitions` using `{"action":"get","target":{"type":"layer","id":"ACTUAL_LAYER_ID"}}`. Substitute the layer ID returned by the map. Read a callout fade separately using its annotation ID and `"type":"annotation"`.

The tour starts wide, moves in between 2 and 7 seconds and returns between 8 and 15 seconds. The final hold gives the viewer time to see the exposed ridge.

![Halfway through the drawdown, 10,426 cells are exposed at −2,500 m](./images/kepler-gl-mcp-slopes.jpg)

## 6. Build a presentation and label the islands

Screen captions keep a fixed position as the camera moves. Geographic callouts move with the islands. Both are editable in **Annotations** and use the existing timeline.

To explore the controls manually, choose **Annotations → Presentation → Editorial** on a separate map. Select a caption, choose **Layer value** under **Content**, then pick the terrain layer’s **Water level** or **Exposed cells**. For another dataset, choose **Statistic** and a numeric field. **Filtered** follows the map filters and **All** includes every record. **Progress** shows elapsed time as a percentage of the duration you enter.

The prompt below creates the exact captions directly. Skip the template on your working map to avoid duplicates.

```text
Inspect map_get-layer-options again. Confirm presentationMetrics lists
waterLevel and exposedCells. Use map_add-annotation for seven kind text
captions. Use the actual layer ID for both layer readouts. Give each caption
a viewport with the anchor and margin below. Omit anchorPoint. Use bold text,
textColor #F7F3E5 and labelBackground { "color": "#081420", "opacity": 0.82,
"padding": 8 }. Each row gives id, label, anchor, [x,y], fontSize and any readout.

day, DAY 20 — HEXAGONS, top-left, [28,24], 14
title, Beneath Hawaiʻi, top-left, [28,78], 30
tag, #30DayMapChallenge, top-right, [28,24], 14
sea, Sea level, top-left, [28,166], 21, { "type": "layer", "layerId": "<actual id>", "metric": "waterLevel" }
cells, Exposed hexagons, top-left, [28,268], 18, { "type": "layer", "layerId": "<actual id>", "metric": "exposedCells" }
credit, NOAA ETOPO 2022 · Study after Igor Dykhta, bottom-left, [28,24], 13
progress, Progress, bottom-right, [28,24], 14, { "type": "progress", "durationMs": 20000 }

Add six geographic point annotations. Use bold 15 px ivory text (#F7F3E5),
lineColor #FFEAB9 and lineWidth 1. Each row gives id, label, anchorPoint
[longitude, latitude, display altitude in meters], armLength, angle, textSide
and textVerticalPosition.
site0, Kauaʻi, [-159.54,22.08,50000], 40, -135, left, above
site1, Oʻahu, [-157.95,21.47,50000], 52, -60, right, above
site2, Molokaʻi, [-157.02,21.15,50000], 64, -65, right, above
site3, Maui, [-156.35,20.84,50000], 45, -51, right, above
site4, Hawaiʻi, [-155.54,19.61,50000], 57, -48, right, above
site5, Kamaʻehuakanaloa, [-155.27,18.92,0], 58, 145, left, below
Animate only site5's opacity with two native easeInOut blocks, 0 to 1 from
3000 to 5000 ms and 1 to 0 from 10000 to 13000 ms.
```

**Check the callouts.** Five labels mark the islands. The sixth identifies Kamaʻehuakanaloa during the close view and fades out before the wide return. Geographic anchors use longitude first. The five island labels use the 50,000 m display height of the original shoreline. This value is a drawing coordinate. The water level readout still shows 0 m there. Confirm that the map contains seven fixed captions and six geographic callouts.

## 7. Preview, save and export

```text
Render native 1280 × 720 previews at 0, 9225 and 18000 ms. Verify the water
levels 0, −2,500 and −5,000 m and the counts 2,783, 10,426 and 50,981. Check
the tour, tracks and dataset again. Save the editable project with data
embedded and credentials excluded. Return its temporary download for
hawaii.json without pasting the file into chat. Export the full 20000 ms with
camera and property animation enabled as webm-native at 1280 × 720 and 30 fps.
Poll until complete and copy the exported file to hawaii.webm in this folder
before disconnecting. Check for 600 frames with ffprobe.
```

![Native Kepler.gl drawdown from the islands to the exposed ridge, with two live terrain readouts](./images/kepler-gl-mcp-ridge.gif)

**Check the saved map.** Open the JSON in another compatible map. Select **Annotations** to edit the title and counters. Revisit 0, 9.225 and 18 seconds, then seek back to 0. If an exported HTML file opens without terrain or counters, check the viewer version. Use the original project JSON on a compatible build.

**Check the framing.** Keep the same browser size and side panel layout while previewing and recording. Kepler.gl fits the live viewport to the export. After reopening the project, verify that both Kauaʻi and Hawaiʻi fit in the opening and closing shots. If the right edge cuts off Hawaiʻi, reduce all three zoom values by the same amount and preview again. For example, in a narrower map pane we used `6.56`, `7.11` and `6.56`. Keep the coordinates, timing, pitch and bearing unchanged.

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

## Try a different ending

Keep the camera and change only the last value of the `waterLevel` block to −2,500 m. At 18 seconds the counter should now show 10,426 cells. Compare the exposed area with the previous ending.

*Elevation data from [NOAA National Centers for Environmental Information, ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model). Inspired by [Igor Dykhta’s Day 20 map](https://www.linkedin.com/feed/update/urn:li:activity:7529544197813526528/).*
