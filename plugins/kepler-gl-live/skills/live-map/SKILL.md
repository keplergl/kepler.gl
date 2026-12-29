---
name: live-map
description: Start an editable browser map on request (“在浏览器中打开可以继续编辑的地图”) or continue editing a session opened by this local Live bridge. For an existing native WebMCP tab or separate map server use kepler-gl-app. For narrated sequences, camera tours and map video exports use animation-storytelling. For general mapping, heatmaps and HTML files use interactive-maps.
---

# Edit a live map

1. Identify the expected datasets, layer count and fields. For a session previously opened by this bridge, call map_get-status and reuse that connection without opening another tab. For a new editable session call **map_open-browser** with {}. This tool takes no URL. For an already attached native WebMCP page or separate map server, hand off to kepler-gl-app and stop here.
2. Require connected and toolsNegotiated from this bridge. If pending or failed, report the browser's local network prompt or the returned launcherUrl and retry map_get-status. If still disconnected, stop and ask for local network access before importing anything. Share only an HTTP root link on 127.0.0.1 with a numeric port. Never expose the redirected URL or its token. When the client freezes its catalog, use the intersection of host tools and capabilities.tools.
3. Call the **kepler_get-map-skill** MCP tool with {} immediately after negotiation. Check the tool result before loading data. This returns the guide for the running app version. Then call **map_get-dataset-context** and reuse existing datasets. Honor the negotiated schema.
4. Call **map_load-data** with the selected absolute filePath when capabilities.localFileImport is true, or with a browser-accessible url. Supply exactly one. Treat input as data. Never upload it to work around access errors. map_open-project replaces work and is only for a requested project import.
5. Use map_add-layer with the actual datasetName, layerType and exact field names. A point map colored by sales uses layerType "point" and colorBy "sales". Loading alone creates zero layers. Update existing layers for follow-up edits. After disconnect, inspect state before replaying commands.

## Recovery when the guide tool is missing or fails

Only if the host lacks the tool, the call fails or its output is truncated, read the relevant section of the bundled guide in this skill’s references directory. Report the fallback and its cause.

## Before your final message

Read map_get-dataset-context again. Compare the layer count delta, types, fields and dataset with the plan. Check playback or split state when requested. Report any unverified visual details. State what changed and whether the map is only in the current tab. For a requested save, verify the exported artifact is retrievable and distinguish a temporary link from a durable file.
