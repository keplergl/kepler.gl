# Playback

Follow these steps to create a playback video of an event:
1. Add a filter based on a timestamp field. For GeoJSON, see the [example below](#geojson-playback-example).

2. The playback window will appear on the bottom of the map. The bars are distribution graphs of all data points by time. Select the desired rolling time window:

![select filters](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/h-playback-1.png "select filters")

3. Press play to start the video. Click on the speed value and select/input your desired value _1x_, _2x_, _4x_ on the top right to change the playback speed.

![change speed](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/h-playback-2.gif "select filters")

4. Choose custom y axis. You can click __Select Y Axis__ to change the default distribution graph to a timeseries of the selected column. An example use of this function is to show a distance vs. time graph of a given trip.

![custom y axis](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/h-playback-3.png "select filters")

## GeoJSON playback example

Put one timestamp value in each feature's `properties`, not an array of times. If a location has several observations, create one feature per observation and repeat the location's geometry as needed.

Save this example as `playback.geojson` and upload it with **Add Data**:

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": {"type": "Point", "coordinates": [-122.42, 37.77]},
      "properties": {"observed_at": "2026-01-01T12:00:00Z"}
    },
    {
      "type": "Feature",
      "geometry": {"type": "Point", "coordinates": [-122.39, 37.79]},
      "properties": {"observed_at": "2026-01-01T14:00:00Z"}
    }
  ]
}
```

Open **Filters**, click **Add Filter**, and choose `observed_at` from the uploaded dataset. Narrow the moving time window so it is shorter than the two-hour gap, then press **Play**. Each point is visible only while its timestamp falls inside the window. The `Z` in each timestamp denotes UTC.

## Animation window modes

Use the animation window control on the playback bar to choose how the time range moves during playback:

- **Moving Time Window** (default): a fixed-length window slides forward. Features appear while their time falls inside the window, then disappear when the window moves past them.
- **Incremental Time Window**: the window start stays fixed and only the end advances. Features accumulate once their timestamp is reached and stay visible until the animation loops or resets (then the window shrinks again and accumulation starts over). Use this when you have a single timestamp field and want cumulative playback (similar to “accumulate” in other GIS tools).
- **Step by Interval**: the window is one histogram bin wide and jumps to the next bin on each frame. Dragging the histogram selects a single bin; the brush stays locked to that bin while this mode is on. Wheel-resizing the time window is turned off so the selection cannot stretch across bins.

## Start and end time (duration)

By default, playback uses a single timestamp field: a feature is visible only while that instant falls inside the current time window (see [Animation window modes](#animation-window-modes) above).

To keep features visible for a whole time span (service coverage, deployments, availability windows), add a time filter on the **start** timestamp, then optionally choose an **End time** field in the filter panel. A feature stays on the map while the playback window overlaps `[start, end]`. Rows with a missing end time are treated as still active. The timeline histogram counts a feature in every bin that overlaps its start–end range.

When one time filter is synced across several datasets, each dataset has its own **End time** field. A dataset without an End time keeps using its single timestamp. Adding a dataset that has a timestamp field with the same name as the first dataset's End time selects that field automatically.

**Incremental Time Window** and **End time** solve different problems: use Incremental when each feature is a single instant and you want them to accumulate; use End time when each feature has its own start–end duration.

## Zoom & precision controls

The enlarged timeline now lets you stay focused on the portion that matters:

- Use the mouse wheel to resize the window under the cursor, and pinch (or hold <kbd>Ctrl</kbd> on Windows/Linux or <kbd>⌘</kbd> on macOS while scrolling) to zoom the full timeline.
- A lightweight "Showing" bar appears whenever the full range is narrowed—click **Reset** to return to the original domain.
- Hold <kbd>Ctrl</kbd> (Windows/Linux) or <kbd>⌘</kbd> (macOS) and press the arrow keys to pan left/right, with <kbd>Shift</kbd> for bigger steps.


## Animation editor

Click the **Animation** clock icon in the map's right toolbar to open the floating editor. Its time axis measures seconds from animation start. Dataset playback keeps its own filters, bins, grouping, and controls.

Choose **Add action**, select a layer, annotation, or effect, then select a supported property. Double-click a block to edit its start and end times, values, and easing. Drag its body to move it in time, or drag an edge to change that endpoint. The panel stays compact while settings open in a popup.

Layers support opacity and additional properties depending on their type and configuration. Supported fixed-color properties offer **Start color** and **End color** pickers in the block settings. A color controlled by a data field keeps its data-driven styling. Annotations support opacity. Add multiple blocks to the same property to build a sequence: the end value stays in effect between blocks and after the last one. Blocks on the same property cannot overlap.

The editor's playback controls coordinate these tracks with an enabled camera tour. Camera stops remain editable in the camera settings. Fade-on-zoom continues to apply alongside opacity animation.

[Back to table of contents](README.md)
