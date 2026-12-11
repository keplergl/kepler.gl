# Layer animations

The experimental Animation editor button and floating panel are enabled by default. Hide them through application configuration:

```ts
import {initApplicationConfig} from '@kepler.gl/utils';

initApplicationConfig({enableAnimationEditor: false});
```

This flag only controls access to the editor; it does not disable playback or change saved animations.

Floating widgets (legend, bookmarks/camera animation, and Animation editor) snap to each other, the visible side panel, and right-side map buttons by default. Disable all snapping before mounting Kepler:

```ts
initApplicationConfig({enableFloatingWidgetSnapping: false});
```

While dragging, nearby edges align within an 8px tolerance, with an 8px gap beside widgets and controls (or the existing map margin when larger). When resizing from the top or bottom, the dragged edge can align with the top or bottom of a nearby floating widget. The opposite edge stays fixed and minimum/maximum height limits still apply. Moving farther releases the snap. Targets are limited to the same Kepler instance. Widgets remain independently movable and saved position formats are unchanged.

The Animation editor uses elapsed time independently of dataset time filters. Layer classes declare supported numeric, RGB color and toggle properties through `animatableProps`. The base layer exposes opacity; subclasses can extend this list with properties their renderer supports.

```ts
import type {LayerAnimatableProp} from '@kepler.gl/types';

get animatableProps(): readonly LayerAnimatableProp[] {
  return [
    ...super.animatableProps,
    {name: 'radius', label: 'Radius', range: [0, 100], step: 0.1},
    {name: 'color', label: 'Fill color', type: 'color'}
  ];
}
```

Only expose a property when the current renderer supports it. For example, a layer may omit a fixed radius or color when a data field controls that channel. Numeric descriptors retain their range and step; color descriptors use `type: 'color'` and show start/end color pickers. A color descriptor named `color` targets `config.color`; other supported properties target `config.visConfig`.

Use **Add action → Add camera stop from current view** to start a tour or append the primary map view. For layer, annotation and effect properties, **Add action** places a block at the playhead, uses the next free interval if occupied, and shortens it to fit before the next block. Disabled effects keep editable rows. **Zoom in** centers on the playhead; scroll horizontally to inspect another part of the timeline. **Fit** restores the full range. Enable **Snap** to align dragged edges or whole blocks to another track’s boundaries.

## Built-in layer properties

All layers support opacity. Additional properties appear when their corresponding feature is enabled:

| Layers | Additional transitions |
| --- | --- |
| Point | Fill switch, fill/stroke colors, radius, stroke width, glow extent/strength, pulse speed/expansion |
| Arc / Line | Source/target colors, stroke width, target arrow size; Line also supports elevation scale |
| Grid / Hexbin | Coverage and 3D elevation scale |
| Polygon (GeoJSON) | Fill/stroke colors, radius, stroke width/opacity, elevation scale and offset |
| H3 | Fill/stroke colors, stroke width/opacity, coverage and 3D elevation scale |
| S2 / A5 / Geohash | Fill/stroke colors, stroke width and 3D elevation scale |
| Icon / Donut | Radius; Icon also supports color |
| Heatmap | Radius, intensity, threshold, surface height and surface contour step |
| Contour | Fill and 3D surface switches, fill/outline colors, fill opacity, outline width and 3D elevation multiplier |
| Voronoi | Fill/stroke colors and stroke width |
| Flow | Line thickness, curved-line curviness and fade amount |
| Flow field | Trail color/width/length, elevation multiplier, model size/roll/pitch/yaw and model color |
| Trip | Trail color/width/length, model size/roll/pitch/yaw and model color |
| 3D model | Model size, X/Y/Z rotation and model color |
| Vector tile | Fill/stroke colors, radius, stroke width/opacity and 3D elevation scale |
| Raster tile (continuous STAC imagery) | Gamma contrast, sigmoidal contrast/bias and saturation, according to the rescaling mode |
| 3D tiles / Bitmap | Point size/color for 3D tile point clouds; elevation offset for bitmaps |

Fixed-color controls are omitted when a data field or palette controls that color. Model controls require models to be enabled, and extrusion controls require 3D rendering. Native property ranges and units match the layer configurator. Disabling a feature retains its saved transitions but makes them inactive until it is enabled again.

Cluster, WMS and Zarr layers currently offer opacity only. Settings that change data generation or loading (such as contour resolution/levels, clustering, flow-field seeding, raster tile sources and Zarr slices), palettes and numeric ranges are not exposed as scalar transitions. Zarr slices retain their separate axis animation controls.

## Data time

Under **Add action → Data time**, choose **Shared trip time** or a time-range filter, then choose **Data time**. Each block maps an elapsed interval on the editor timeline to two data timestamps. The endpoint fields use the target’s timezone and accept fractional seconds. Reversing the timestamps plays data time backwards. Between blocks, the clock holds its last timestamp.

Every trip uses the shared clock. Each filter track moves only its selected filter, using that filter’s point, incremental, interval, or fixed-width window. Preview and video export evaluate the same blocks. Stopping the editor restores the saved map time and filter windows.

## Visibility

Choose a layer, layer group, or annotation under **Add action → Visibility** to show or hide it at the playhead. A visibility switch takes effect on its exact frame during preview and export. Stopping returns to the saved visibility. A hidden group masks every child, including nested groups. Showing it reveals children according to their individual visibility at that time. Opacity continues to control fades independently.

## Instant switches

In the Animation editor, choose **Add action**, a Point or Contour layer, and **Fill** or **3D surface** (Contour only). Set the switch time and whether the property should be on after it. Double-click the track to add another switch. Switches take effect at their specified time, hold until the next switch, and never change the layer's saved style. Playback and export include at least one second after the last switch.

## Saved transitions

Store blocks in `layer.config.propertyTransitions` or `annotation.propertyTransitions`, keyed by property name. Annotations currently support `opacity`; layers expose their supported properties through `animatableProps`:

```json
{
  "propertyTransitions": {
    "radius": [
      {
        "id": "grow",
        "startTimeMs": 2000,
        "endTimeMs": 5000,
        "startValue": 10,
        "endValue": 30,
        "easing": "easeInOut"
      }
    ]
  }
}
```

- Times are nonnegative milliseconds from animation start. The editor displays seconds.
- Numeric values must be finite and within the property's declared range. Color values are RGB triples such as `[255, 128, 0]`, with finite channels from 0 to 255. Both endpoints and every block on a property must use the same value type. Easing supports `linear` and `easeInOut`.
- Each property supports multiple blocks with unique IDs. Blocks on the same property cannot overlap; different properties can animate concurrently.
- Playback holds the first start value before the first block, interpolates during a block, and holds its end value until the next block and after the final block. Equal start and end times create an instantaneous change.
- A `type: 'toggle'` property uses the same instantaneous block format: start and end time must match, with 0 for Off and 1 for On. The first block's start value sets the state before the first switch. Switches on the same property must have different times.
- Numeric properties use native `visConfig` units. Opacity uses a multiplier from 0 to 1, combined with configured opacity and fade-on-zoom.
- Color channels interpolate independently in RGB using the selected easing. Alpha stays controlled by opacity. Existing data-field colors and GeoJSON feature colors retain precedence over fixed-color animation.

Playback applies temporary render values without changing authored colors or `visConfig`. Unsupported saved properties remain preserved but inactive. Removing a property from `animatableProps` also makes its track inactive.

For custom rendering, `getLayerAnimatedConfig(layer, timeMs)` from `@kepler.gl/utils` returns the frame's `{color?, visConfig?}` overrides. `getLayerAnimatedVisConfig` returns only the `visConfig` portion. Both return empty objects outside playback; opacity remains available separately through `getLayerAnimationOpacityFactor`.

## Custom renderers

During coordinated playback or export, `renderLayer` reads the current animation values through `this.config`. The renderer temporarily substitutes a shallow configuration copy with the animated color and `visConfig` overrides, then restores the authored configuration in `finally`, before returning or reporting a rendering error. The original layer instance remains the receiver, so private fields, caches, and redraw callbacks work normally. Static rendering uses the authored configuration directly.

Capture the configuration or individual values when creating accessors that execute after `renderLayer` returns. This keeps each frame's values available after restoration, subsequent frames, or another map renders:

```ts
renderLayer(opts) {
  const {config} = this;
  return [
    new MyDeckLayer({
      ...this.getDefaultDeckLayerProps(opts),
      radiusScale: config.visConfig.radius,
      getFillColor: () => config.color
    })
  ];
}
```

Treat the render configuration as read-only. Deferred accessors should read their captured values rather than looking up `this.config` later, when it contains the authored settings again. Callbacks that edit saved settings run outside the synchronous rendering scope. Subclasses can delegate to `super.renderLayer(opts)` normally.

## Effects

Effects use `effect.animation[parameterName]` as an array of blocks, even for a single block. Every block requires a unique `id`, explicit `startValue` and `endValue`, `easing`, and `startTimeMs` and `endTimeMs` in elapsed milliseconds. Each block keeps its authored timing regardless of playback or export duration. Earlier experimental formats (single objects, implicit start values, untimed blocks, and fog-height animation flags) are not supported; configure explicit blocks in the Animation editor.

## Camera timing in the Animation editor

The camera row shows numbered arrivals and a continuous sequence of **Hold** and **Move** segments. Click a stop marker to seek to its saved camera view. Double-click a segment for its duration and calculated start/end times; **Edit camera stop** opens that stop in the route editor. The popup can switch between the stop's hold and outgoing move, including zero-duration segments.

Drag a segment's right edge to change its duration. Later camera segments shift together without gaps; layer, annotation, and effect times stay fixed. The drag previews locally and saves on release. Escape or pointer cancellation discards it. Arrow keys on the end handle adjust by 0.1 seconds (Shift: 1 second). Use **Zoom out** for more drag space, or enter a longer duration in the popup. Extend the first hold to delay movement.

Zero holds pass through a stop; zero moves are instant cuts. The final stop has only a hold. Timing edits pause coordinated playback at the current frame, clamped if the animation becomes shorter. Camera positions and stop order remain editable in the route editor. These controls use the existing `holdDurationMs` and `travelDurationMs` fields without changing the saved tour format.

## Authoring through MCP

`map.property-transitions` discovers and edits the same timed blocks as the Animation editor. The stdio MCP bridge exposes it as `map_property-transitions`.

Call `{"action": "discover"}` to list eligible layer, annotation, and effect targets and their supported properties. Pass `target: {"type": "layer" | "annotation" | "effect", "id": "<existing id>"}` to restrict discovery. Use the returned property names, value types, and ranges; eligibility can change with a layer's configuration. This command animates existing effects; it does not create or configure their static settings.

Call `action: "get"` with a target to inspect its saved tracks, including preserved inactive properties. Add `property` to inspect one track. To add a block, supply a unique ID and all timing/value fields:

```json
{
  "action": "add",
  "target": {"type": "annotation", "id": "lava-label"},
  "property": "opacity",
  "block": {
    "id": "reveal-label",
    "startTimeMs": 2000,
    "endTimeMs": 5000,
    "startValue": 0,
    "endValue": 1,
    "easing": "easeInOut"
  }
}
```

Update a block by its stable ID; only supplied fields change:

```json
{
  "action": "update",
  "target": {"type": "annotation", "id": "lava-label"},
  "property": "opacity",
  "blockId": "reveal-label",
  "changes": {"endTimeMs": 6000, "easing": "linear"}
}
```

Use `action: "remove"` with the same target, property, and `blockId` to remove that block. Edits pause playback and preserve other blocks, other property tracks, and camera stops. IDs are unique within a property track and cannot be changed by an update.

Effect properties also support numeric vectors matching the descriptor's default value length. Effect endpoints clamp to the native parameter bounds; layer and annotation endpoints must be within their declared range. Mutation results return the resulting tracks, including any clamped values.

Timing uses nonnegative elapsed milliseconds, independently of dataset time. The command uses the native property validation and overlap rules described above; invalid requests leave the map unchanged. Preview, saved projects, and native video export consume these native tracks without an MCP-specific playback format. Camera stops and playback remain available through `map.camera-tour`; producing a video still requires the host's export workflow.
