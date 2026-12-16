# kepler.gl Live Maps

Ask “Open a live map of stops.csv, color by visits, then switch to a heatmap.” The assistant starts a map in the browser and can continue editing it. Use the same machine for the agent and browser. Install Node 24 with npm 11 and make npx available to the client. The first run downloads the pinned official @kepler.gl/mcp package and its dependencies.

The bridge listens on a random loopback port. Allow the browser's local network prompt for kepler.gl if you want to connect. The map_open-browser tool opens the session URL and waits up to 25 seconds for the browser. It accepts no arguments and reuses a connected tab. If the browser needs approval, allow local network access for kepler.gl and ask the agent to check map_get-status again. If automatic opening fails, the local launcher URL works while that session is running. Closing a single-shot CLI session also stops the bridge. Keep the tab open and save any work you want to retain. The session URL after redirect contains a token and should stay private.

Selected files are transferred to the running web app. The browser loads remote code and map resources. Review the data before authorizing import. This plugin provides no hosted storage or private offline environment.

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
