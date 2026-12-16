# Kepler.gl MCP

Watch a street change color as trees bloom, uncover a volcanic slope as the water recedes, or light up five lighthouses one at a time.

Use the **Kepler.gl Live Maps** plugin in Codex or Claude Code to turn each scene into a three-second video. Through the Model Context Protocol (MCP), your assistant can open a map in your browser, edit its timeline, preview frames and export a video. You can direct the whole sequence in plain English.

![Wide views of New York street trees, the Hawaiian Islands and the lights around Ouessant](./images/kepler-gl-mcp.jpg)

*Three studies inspired by [Igor Dykhta’s #30DayMapChallenge videos](https://www.linkedin.com/in/igor-d-21674159/recent-activity/videos/). The panorama shows the full studies. The exercises use small extracts with a dark background. Each animation below shows a recording made with its starter file.*

## Set up Live Maps

Use a desktop browser and run your assistant on the same computer. Install Node.js 24 with npm 11 and make sure the assistant can run `npx`. Choose the commands for your client to install the Live Maps plugin from the Kepler.gl repository.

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

1. Create a working folder. Pick a lesson and save its linked JSON file there. If the browser displays text, use **Save As** and keep the exact filename. Each file contains the data and map styles. You will add the animation.
2. Start a new assistant session in that folder and paste the lesson prompt. The **Animation Storytelling** skill can open the browser for you. The first run downloads the local MCP bridge. If you already have an empty map connected through WebMCP, ask the assistant to use that tab.
3. If the browser asks, allow local network access for Kepler.gl and ask the assistant to check the connection again. Keep the map tab active while recording. Save your work and start with an empty map for each new project. Opening a project replaces the map contents.

The bridge sends the files you select to the running web app. Review any private data before importing it and keep the session URL private.

## Day 19 · New York in bloom

[Download bloom.json](https://raw.githubusercontent.com/keplergl/kepler.gl/291813d1b9dacbb8b59d5d751b8238eba5adc768/test/plugins/fixtures/bloom.json) · [Original challenge post](https://www.linkedin.com/feed/update/urn:li:activity:7529267302601486336/)

This extract from the [2015 NYC Street Tree Census](https://data.cityofnewyork.us/d/uvpi-gqnh) covers 23 Callery pears and 25 littleleaf lindens within 100 meters of a point on East 84th Street. The census records locations and species. To illustrate typical bloom months, change the **opacity** of two layers together. As April’s pears fade, June’s lindens appear.

```text
Open bloom.json in a new browser map. Make a 3-second animation
with two camera stops. Start at the saved neighborhood view and
zoom in over the first second to East 84th Street, centered at
longitude -73.96088, latitude 40.78006. Hold that view to the end.

From 1 to 2 seconds, fade april from opacity 1 to 0 and june
from 0 to 1. Use the map's native timeline. Preview at 0.5 and
2.5 seconds, then export a 640x480, 30 fps WebM. Save it as
bloom.webm in this folder and verify the saved file.
```

![Red pear trees fade out as green lindens appear along the street](./images/kepler-gl-mcp-bloom.gif)

**Check the result.** The red points should give way to green ones. Once the camera settles, the street stays in place. Pause halfway through the fade to see both groups.

**Try another cut.** Ask for a six-second version with a two-second pause on each season. Which trees share the same stretch of street?

## Day 20 · Beneath Hawaiʻi

[Download ridge.json](https://raw.githubusercontent.com/keplergl/kepler.gl/291813d1b9dacbb8b59d5d751b8238eba5adc768/test/plugins/fixtures/ridge.json) · [Original challenge post](https://www.linkedin.com/feed/update/urn:li:activity:7529544197813526528/)

The 120 H3 hexagons sample elevations from [NOAA ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model) near Hawaiʻi Island. Keep the camera still and lower the existing [Surface Fog](./effects.md#surface-fog) effect to reveal the relief. The changing water level is a visual simulation.

```text
Open ridge.json in a new browser map. Make a 3-second animation.
Use one camera stop at the saved view and hold it for all 3 seconds.
On the native timeline, lower the height of the existing water
surface fog effect from 5000 meters to 0 over the full shot.
Keep the H3 elevations unchanged.

Preview at 0.25 and 2.75 seconds. Export a 640x480, 30 fps WebM.
Save it as ridge.webm in this folder and verify the saved file.
```

![More of the hexagonal terrain emerges as the simulated water falls](./images/kepler-gl-mcp-ridge.gif)

**Check the result.** The patch of visible terrain grows while the camera holds still. Compare the exposed edge at the two preview times.

**Try another cut.** Reverse the height transition and save it as `rise.webm`. Watch which cells disappear first.

## Day 21 · The lights of Ouessant

[Download beacons.json](https://raw.githubusercontent.com/keplergl/kepler.gl/291813d1b9dacbb8b59d5d751b8238eba5adc768/test/plugins/fixtures/beacons.json) · [Original challenge post](https://www.linkedin.com/feed/update/urn:li:activity:7529726678344998912/)

Five point layers mark Créac’h, La Jument, Nividic, Le Stiff and Kéréon off the coast of Brittany. Give each light its own start time so the viewer can follow the sequence. The starter map contains just the lights.

```text
Open beacons.json in a new browser map. Make a 3-second animation.
Hold one camera stop at longitude -5.091, latitude 48.452, zoom
11.5 for the whole shot. Start with all five lights at opacity 0.

Use the native timeline to fade in creach, jument, nividic, stiff
and kereon to opacity 1 in that order. Start a new fade every
0.5 seconds from time zero. Each fade takes 0.3 seconds. Keep
each light on once it reaches full brightness.

Preview at 0.4 and 2.8 seconds. Export a 640x480, 30 fps WebM.
Save it as beacons.webm in this folder and verify the saved file.
```

![Five lights appear one by one and stay lit, ending with three white and two red lights](./images/kepler-gl-mcp-beacons.gif)

**Check the result.** Only Créac’h should be on at 0.4 seconds. By 2.8 seconds you should see three white lights and two red ones, all in the same frame.

**Try another cut.** Ask for a longer shot. Give Nividic a repeating sequence of short flashes by adding a fade down after each flash. Use the [French lighthouse record](https://www.dirm.nord-atlantique-manche-ouest.developpement-durable.gouv.fr/phare-de-nividic-a95.html) for inspiration. The timing here is illustrative and unsuitable for navigation.

## Save and adapt your map

Before closing the session, play the WebM from your working folder. A three-second clip at 30 fps should contain 90 frames. To keep editing, ask for a separate project file.

```text
Save the current map and its animation as a new JSON project.
Append -animated to the original filename before .json. Embed the
data, exclude stored credentials and leave the original untouched.
Check that the new file includes the animation tracks.
```

For your own map, ask the assistant to list the layers and effects first. Pick one thing to change, name the start and end values, and specify two preview times. For timestamped observations, see [Time playback](./h-playback.md).

### Troubleshooting

- **The assistant generates a static map.** Check that `kepler-gl-live` is enabled. Ask it to use Animation Storytelling and confirm the connected map supports timeline editing, preview and video export.
- **The fixed shot moves during export.** Ask the assistant to hold one camera stop for the entire clip, seek to time zero and compare the framing with the preview before recording.
- **The browser cannot encode the requested video.** Ask which sizes, frame rates and formats the browser supports. Choose one of those combinations in [Export Video](./k-save-and-export.md#export-video).
- **The assistant returns a temporary link.** Keep the session open and ask it to copy the video to your working folder. The bridge removes temporary files when the session ends.

### Map credits

The wide views use [CARTO](https://carto.com/attributions), [NYC borough boundaries](https://data.cityofnewyork.us/d/gthc-hcne) and [French commune boundaries](https://geo.api.gouv.fr/communes/29155?fields=nom,contour&format=geojson&geometry=contour). Roads, buildings and selected point locations © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
