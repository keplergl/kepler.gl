# kepler.gl Live Maps

Ask “Open a live map of stops.csv, color by visits, then switch to a heatmap.” The assistant starts a map in the browser and can continue editing it. Use the same machine for the agent and browser. Install Node 24 with npm 11 and make npx available to the client. The first run downloads the pinned official @kepler.gl/mcp package and its dependencies.

The bridge listens on a random loopback port. Allow the browser's local network prompt for kepler.gl if you want to connect. The map_open-browser tool opens the session URL and waits up to 25 seconds for the browser. It accepts no arguments and reuses a connected tab. If the browser needs approval, allow local network access for kepler.gl and ask the agent to check map_get-status again. If automatic opening fails, the local launcher URL works while that session is running. Closing a single-shot CLI session also stops the bridge. Keep the tab open and save any work you want to retain. The session URL after redirect contains a token and should stay private.

Selected files are transferred to the running web app. The browser loads remote code and map resources. Review the data before authorizing import. This plugin provides no hosted storage or private offline environment.

## Animation Storytelling

Try “Turn this map into a 12-second video. Zoom into the neighborhood,
fade between April and June, preview both seasons, then save bloom.webm.”

The [animation-storytelling skill](skills/animation-storytelling/SKILL.md)
uses the connected map’s native camera, property and data timelines. It
checks preview frames before recording. Keep the tab active during export.

On builds that expose H3 elevation controls, try “Shade my elevation grid
from the northwest in 2D, keeping my colors.” For a drawdown, specify the
elevation field in meters, start and end levels, and duration. Choose **Extruded** or **Surface** under **Height → Rendering mode** in 3D.
Hillshade and Water level also work in 2D. Water level uses the raw height
field on this layer. Changing height exaggeration leaves the exposed count
unchanged.
Supported video sizes and formats depend on the browser. Save a local copy
before closing the session. Ask separately for an editable project if needed.

## Install

Add the keplergl/kepler.gl marketplace once and install Live.

```sh
# Claude Code
claude plugin marketplace add keplergl/kepler.gl
claude plugin install kepler-gl-live@kepler-gl

# Codex
codex plugin marketplace add keplergl/kepler.gl
codex plugin add kepler-gl-live@kepler-gl
```

For downloadable HTML maps, install `kepler-gl@kepler-gl` from the same
marketplace. If you already have a WebMCP connection, use that tab directly.
