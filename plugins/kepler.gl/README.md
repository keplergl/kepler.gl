# kepler.gl for AI assistants

Ask “Plot the stores in stops.csv, color them by visits and save an interactive HTML map.”
The default plugin creates an HTML file without starting a local server.
Use the optional **kepler.gl Live** plugin to open an editable map in a browser.

| Request | Skill | Requirements |
| --- | --- | --- |
| CSV points, heatmaps, hexagons, arcs and GeoJSON | [interactive-maps](skills/interactive-maps/SKILL.md) | Python 3.9+ standard library |
| Python scripts, DataFrames or custom layers | [keplergl-python](skills/keplergl-python/SKILL.md) | keplergl >= 0.4.0 |
| Edit a connected WebMCP or manually configured map | [kepler-gl-app](skills/kepler-gl-app/SKILL.md) | Existing map connection |
| Start a new editable map | live-map in kepler-gl-live | Node 24, npm 11 and a local browser |
| Direct an animated map or export a video | animation-storytelling in kepler-gl-live | Live and a browser with video export support |

To run the renderer yourself, from this plugin directory run
`python3 skills/interactive-maps/scripts/render.py point stops.csv stores.html --color-by visits`.
Choose a fresh output filename.

## Examples

- “Plot the stores in stops.csv, color them by visits and save an interactive HTML map.”
- “Where are the pickups in pickups.csv concentrated? Make a heatmap.”
- “Map districts.geojson and color each district by its rate.”
- “Write a Python script that loads trips.csv with pandas and animates the trips.”

Files need WGS84 longitude and latitude in decimal degrees. The plugin does not
geocode addresses or give directions.

## Data and network access

- The bundled renderer reads the file you name and writes one HTML file. It runs
  locally with the Python standard library and makes no network requests. The
  plugin has no server, account or analytics.
- The HTML file contains the entire input dataset, including fields outside the
  tooltip. Remove sensitive fields before sharing it.
- Opening the HTML file requires WebGL and internet access. The browser loads
  JavaScript, styles and fonts from `unpkg.com`, `esm.sh`, `ga.jspm.io` and
  `d1a3f4spazzrp4.cloudfront.net`, and map tiles from `basemaps.cartocdn.com` and
  its subdomains. These hosts receive ordinary web requests. Tile requests reveal
  the area being viewed. The dataset stays in the page.
- Choosing another basemap or adding remote layers in the map's side panel
  contacts those providers too, such as `api.mapbox.com` for Mapbox styles.
- Python scripts use the [keplergl](https://pypi.org/project/keplergl/) package,
  which you install from PyPI. Image export also needs Playwright and Chromium.
- Editing a connected map uses the tools of the map page you connected. If you ask
  for a new editable map and your assistant has a WebMCP browser, it can open
  https://kepler.gl/demo there. The plugin does not start a local server.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| The renderer reports a missing or invalid `lat` or `lng` field | Pass the column names with `--lat` and `--lng`, and check for out-of-range coordinates |
| The renderer reports that it could not convert a string to a number | Remove or fix rows with empty or non-numeric coordinates |
| The renderer reports that the output file exists | Choose a new filename. Existing files are never overwritten |
| The HTML page is blank | Check internet access, WebGL support and whether the hosts above are blocked |
| Points appear in the wrong place | Check that latitude and longitude are not swapped and that the data uses WGS84 |

## Support

Ask questions in [GitHub Discussions](https://github.com/keplergl/kepler.gl/discussions)
and report bugs in [GitHub Issues](https://github.com/keplergl/kepler.gl/issues).
Report security problems privately, as described in the
[security policy](https://github.com/keplergl/kepler.gl/security/policy).

## Install

The marketplace files live at the repository root: `.claude-plugin/marketplace.json`
for Claude Code and `.agents/plugins/marketplace.json` for Codex.

The marketplace ID remains `kepler-gl`. Existing users can update it and
keep their current plugin ID and Python and app skill names. If switching
from the preview marketplace, disable the old preview plugins first to avoid
duplicate skills and MCP connections. Install either plugin or both.

### Claude Code

```bash
claude plugin marketplace add keplergl/kepler.gl
claude plugin install kepler-gl@kepler-gl
# Optional editable browser sessions
claude plugin install kepler-gl-live@kepler-gl
```

### Codex

```bash
codex plugin marketplace add keplergl/kepler.gl
codex plugin add kepler-gl@kepler-gl
# Optional editable browser sessions
codex plugin add kepler-gl-live@kepler-gl
```

Or run `codex`, then `/plugins` to enable it interactively.

### Cursor

Cursor reads `.cursor-plugin/plugin.json`; skills under `skills/` are
auto-detected. Point Cursor at this plugin directory (or install it from a
marketplace that serves it).

### Plain skill folder

Clients without a plugin loader can take a single skill directly:

```bash
cp -R plugins/kepler.gl/skills/interactive-maps ~/.claude/skills/
cp -R plugins/kepler.gl/skills/keplergl-python ~/.claude/skills/
cp -R plugins/kepler.gl/skills/kepler-gl-app ~/.agents/skills/
```

## MCP server

`@kepler.gl/mcp` ships a stdio server, `kepler-mcp`. It holds the map tools,
listens on a loopback WebSocket, and prints a URL carrying a one-time token;
open that URL and the kepler.gl page connects back, after which tool calls
execute against the live map. That is how harnesses without WebMCP (Codex
Desktop, the Codex CLI, Claude Code) reach the map. Agents with a built-in
browser can instead use the page's WebMCP registration.

The base plugin has no MCP server. Live includes its own launcher and opens
https://kepler.gl/demo. Use the following manual configuration only when
connecting a local development build.

### Connect Codex to a local map

1. Use the repository's [Node version](../../README.md#env), then prepare and
   start the demo from the repository root. Skip bootstrap if the checkout is
   already prepared, and keep the app running in this terminal:

   ```bash
   yarn bootstrap
   yarn start
   ```

2. Add the following to `~/.codex/config.toml`. Replace
   `/absolute/path/to/kepler.gl` with your checkout's absolute path. If the demo
   runs on another port, update `--map-url` too:

   ```toml
   [mcp_servers.kepler]
   command = "node"
   cwd = "/absolute/path/to/kepler.gl"
   args = [
     "-r", "./babel-register.js",
     "./src/mcp/src/server/stdio.ts",
     "--map-url", "http://localhost:8080"
   ]
   env = { BABEL_ENV = "test" }
   startup_timeout_sec = 30
   ```

   This development launcher reads the workspace sources directly. `BABEL_ENV=test`
   selects the repository's Babel preset and source aliases; it does not run tests.
   Building only `@kepler.gl/mcp` leaves its workspace dependencies unbuilt, so
   running its compiled server alone can fail in a development checkout.

   Codex starts the bridge process. Other stdio MCP clients can use the same
   command, arguments, working directory, and environment. See the
   [Codex MCP documentation](https://developers.openai.com/codex/mcp/) for client
   configuration options.

3. Restart the server in Codex's MCP settings (or restart the Codex CLI), then
   open [http://127.0.0.1:8765/](http://127.0.0.1:8765/) in your browser. The bridge
   redirects to the demo with its connection token. Keep that map tab open.
   Reopen this link after restarting the bridge, which generates a new token.

4. Load a dataset in the map and ask Codex, for example: "Use the kepler MCP
   server to inspect the loaded datasets and layers," then "Make the points
   blue and increase their size."

If a tool reports that no map is connected, reopen the bridge link and check
that the demo is running at the configured `--map-url`. If port 8765 is already
in use, stop the other bridge process before restarting this one.

## Maintaining the plugins

Keep the four shared blocks in `keplergl-python` and `kepler-gl-app` identical.
The app skill wraps the command guide from `src/mcp/skill/kepler/SKILL.md` in
plugin-specific discovery metadata and a cross-surface appendix. Copy the guide
verbatim to the Live fallback in `plugins/kepler-gl-live/skills/live-map/references/map-management.md`
when the upstream guide changes. Keep each installed plugin self-contained.
The validator checks both copies, catalog paths, skills and client metadata.

Run from the repository root with the pinned Node version and Python 3.9+.

```sh
node scripts/validate-plugin-manifests.js
node --test test/plugins/bridge.test.cjs
python3 -m unittest discover -s test/plugins
python3 scripts/package-plugin.py dist/plugins
```

For a local marketplace test, pass the absolute repository path in place of
`keplergl/kepler.gl` in the marketplace commands above. Use fresh client profiles.
After installing both plugins, optionally run `python3 test/plugins/trigger.py codex html`
or `python3 test/plugins/trigger.py claude live`. For a trusted Claude checkout,
append `--claude-plugins plugins` to load both directories directly. This option
grants access to the renderer directory and preapproves skill reads, Python,
file inspection and, for the Live case, browser and layer operations. These checks use your signed-in
model account, consume usage and create a temporary directory. Allow the client
to read the plugin scripts and run Python. Live opens a browser and may require
local network approval. The test checks the skill call and resulting artifact.
The attached case uses an in-memory WebMCP tool fixture and requires an edit
followed by a readback without any browser launch. Live checks the requested
color field separately from what the final dataset context can confirm.
The Python case checks script structure without running the generated script.
See `test/plugins/prompts.json` for all unbranded prompts. The optional
`bloom`, `ridge` and `beacons` cases use the same runner. Install FFmpeg
(including ffprobe) and run one case at a time with the map tab active.

```bash
python3 test/plugins/trigger.py codex bloom
python3 test/plugins/trigger.py claude ridge --claude-plugins plugins
python3 test/plugins/trigger.py codex beacons
```

Each run opens a fresh map, imports a small embedded project, authors tracks,
previews two times and saves a three-second WebM. For these cases the trusted
Claude option also allows project import, timeline editing, previews, native
export, file copying and video inspection. The verifier checks the negotiated
session, track values, preview times, completed job and decoded video. The
ordinary plugin unit tests need neither model credentials nor a video encoder.

The fixtures are independent excerpts inspired by Igor Dykhta’s #30DayMapChallenge
[New York](https://www.linkedin.com/feed/update/urn:li:activity:7529267302601486336/),
[Hawai‘i](https://www.linkedin.com/feed/update/urn:li:activity:7529544197813526528/)
and [Ouessant](https://www.linkedin.com/feed/update/urn:li:activity:7529726678344998912/)
posts. They contain 48 locations from the [NYC 2015 Street Tree Census](https://data.cityofnewyork.us/d/uvpi-gqnh),
120 H3 cells sampled from [NOAA ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model),
and five lighthouse locations (© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
ODbL). The short beacon trial lights the five layers in sequence. The layer
opacity unit test checks repeated flashes and occultations over 24 seconds.

## Release

Keep each plugin's version identical across its own manifests. The workflow builds
client-specific ZIPs and a source ZIP. The base plugin includes Cursor support.
A `plugin-v<version>` tag selects only the base plugin. A `plugin-live-v<version>`
tag selects only Live. A version mismatch stops packaging. Check the intended
release locally with `python3 scripts/package-plugin.py dist/check --tag plugin-v0.2.1`.
Each build prints its ZIP paths under a separate tag directory such as
`dist/check/plugin-v0.2.1/`. Use only the files listed for this build.
