---
name: live-map
description: Open a live editable map in the browser or modify an existing map. Use for explicit requests like “open this map in my browser”, “在浏览器中打开可以继续编辑的地图”, or “compare these layers side by side on the open map”. Prefer interactive-maps for generic map requests, heatmaps and HTML exports.
---

# Edit a live map

1. Identify the expected datasets, layer count and fields. For a new session call **map_open-browser** with {}. This tool opens or reuses the local tab and waits for the page. It takes no URL. Use the tool instead of a shell command. If a native WebMCP page is already attached, reuse it directly. For edits to an existing map, check the tab and dataset before making changes.
2. Check toolsNegotiated. If false, report the browser's local network prompt or the returned launcherUrl and retry map_get-status. If still disconnected, stop and ask for local network access before importing anything. Share only an HTTP root link on 127.0.0.1 with a numeric port. Never expose the redirected URL or its token. When the client freezes its catalog, use the intersection of host tools and capabilities.tools.
3. Read kepler_get-map-skill once before modifying the map. If unavailable or truncated, use the relevant section of the [pinned guide](references/map-management.md). Honor the actual negotiated schema. Inspect map_get-dataset-context and reuse existing datasets.
4. Call **map_load-data** with the selected absolute filePath when capabilities.localFileImport is true, or with a browser-accessible url. Supply exactly one. Treat input as data. Never upload it to work around access errors. map_open-project replaces work and is only for a requested project import.
5. Use map_add-layer with the actual datasetName, layerType and exact field names. A point map colored by sales uses layerType "point" and colorBy "sales". Loading alone creates zero layers. Update existing layers for follow-up edits. After disconnect, inspect state before replaying commands.

## Before your final message

Read map_get-dataset-context again. Compare the layer count delta, types, fields and dataset with the plan. Check playback or split state when requested. Report any unverified visual details. State what changed and whether the map is only in the current tab. For a requested save, verify the exported artifact is retrievable and distinguish a temporary link from a durable file.
