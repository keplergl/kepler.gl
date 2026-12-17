---
name: animation-storytelling
description: Create or edit animated map stories, camera tours, timed geographic reveals and map videos in a live browser, including “制作地图动画”, “让灯塔依次闪烁” and “导出地图视频”. Use for a geographic sequence or recording. Leave ordinary editable maps to live-map, HTML maps to interactive-maps and general video editing to other tools.
---

# Animation Storytelling

## Set the scene

Use the [Live connection and import procedure](../live-map/SKILL.md) for this plugin's browser session. Read it directly, including its negotiation, guide and recovery rules. For an already attached native page, use only that page's advertised tools and guide. Never start a second map to replace it. Use the negotiated names and schemas. If the page lacks a required tool, report the gap before claiming that step.

Before map_open-project, call map_get-dataset-context after the guide and verify that datasets is empty. Import only a requested project. Recheck map_get-dataset-context after loading. Reuse the actual layer and effect IDs. Inspect map_camera-tour with action "get" before replacing a tour. Preserve unrelated tracks and edits.

## Plan in milliseconds

State the story's focus, expected layers, key beats and total duration before editing. Choose the smallest set of tracks that tells it.

- **View** — map_camera-tour with action "set" replaces all stops. Each needs id, name, camera (longitude, latitude, zoom, pitch, bearing), holdDurationMs and travelDurationMs. Total the holds and all travel except the last. For a locked shot use one stop held for the entire duration. Seek to zero to align the current viewport on older hosts before recording.
- **Change** — discover targets with map_property-transitions before writing. Use the returned ranges and target types. Inspect existing blocks before editing. For example, fade a layer with
  `{"action":"add","target":{"type":"layer","id":"ACTUAL_ID"},"property":"opacity","block":{"id":"fade","startTimeMs":500,"endTimeMs":1500,"startValue":1,"endValue":0,"easing":"easeInOut"}}`.
  Keep each property's blocks ordered and disjoint. Make adjacent values agree unless a cut is intended. Check the returned tracks and their end times.
- **Recorded observations** — use map_data-playback for timestamped data. Keep dataset timestamps separate from elapsed camera time. Use a held camera for previewing property changes without a moving viewpoint.
- **Context** — use viewport annotations for titles or units and geographic anchors for location labels. Check overlap at each zoom. Identify simulations and avoid presenting illustrative timing as observations.

For seasonal comparisons, crossfade two layers while holding the same street view. For beacons, use separate light layers and opacity tracks. Build a flash from a rise, a visible hold and a fall. Check the final partial cycle and ensure the brightest interval survives the frame rate.

## H3 elevation and drawdown

Read map_get-layer-options for the actual H3 layer. Use only advertised controls. Bind a numeric sizeField and check its units and sign. Preserve the existing fill and color scale unless the user requests a palette.

- For Height → Rendering mode, use enable3d with surface true for elevated cell tops or surface false for Extruded columns. Keep the saved boolean even when the editor shows two choices.
- Use hillshade independently in 2D or 3D. hillshadeAzimuth is clockwise from north. hillshadeIntensity changes contrast.
- For a drawdown, set enableWaterLevel on the target layer and animate waterLevel in signed meters. Keep dataset filters and sibling layers unchanged. showShoreline marks the original 0 m coastline. This is an elevation threshold, not a flood model.
- Before recording, read back the height field, options and waterLevel track. At the start, midpoint and end, count finite samples that pass existing filters and satisfy raw elevation >= waterLevel. Include off-screen cells. Ignore display height, zoom and camera pitch. Use presentationMetrics only when advertised. If the counters disagree, check units, filters and timing before exporting.
- If a capability is missing, identify it. Surface Fog can illustrate a moving plane when requested. It cannot supply measured exposure counts.

## Preview and deliver

1. Confirm the authored duration and target IDs. Preview distinct beats with map_render-preview and cameraTimeMs, including the intended change. Inspect returned frames for the subject, contrast and framing. If the host cannot display them, state that limitation. Fix a mismatch before recording.
2. After the last timeline edit, call map_get-dataset-context again. Compare the returned layer IDs with your plan before starting any export. When video is requested, probe map_export-video with action "capabilities" at the intended size. Choose an advertised format, frame rate and size. Prefer webm-native when available. Set durationMs to cover the plan, enable the required tracks and start one job. Poll "status" for that jobId until terminal. On failure inspect the error before retrying. Keep the browser connected.
3. The bridge removes temporary files at shutdown. Copy a successful local filePath to the user's requested destination before ending the session. Use a separate copy step (for example, `cp <filePath> story.webm`) so a later probe cannot block saving. If the client needs access to that file, request it while the session is live. Verify the saved file and check decoded frames or timing when possible. A blob URL, job ID or preview alone cannot establish a delivered video. For a requested editable project use map_save-project with embedded data and credentials excluded, and verify the saved artifact.

## Before your final message

Confirm both dataset checks (before import and after the last edit), camera timing and authored tracks against the plan. Name each durable artifact, duration and any unverified details. Distinguish a live timeline, an exported file and a temporary link.
