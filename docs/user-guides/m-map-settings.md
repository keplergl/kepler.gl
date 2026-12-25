# Map Settings

<!-- TOC -->
  - [Split Maps](#split-maps)
  - [View Maps in 3D](#view-maps-in-3d)
  - [Globe View](#globe-view)
  - [Display Legend](#display-legend)
  - [Full Screen](#full-screen)
<!-- /TOC -->


![Map Settings](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/m-map-settings-0.png "Split Maps")

## Split Maps

You can display a side-by-side comparison of the same map area with different layers with the Split Map functionality.

![Split Maps](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image36.png "Split Maps")

1. Enable this by clicking the Split Map icon in the top right corner of your map:

![Split Maps Icon](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/m-map-settings-split.png "Split Maps Icon")

2. Toggle the layers visible in each map with the layer icon in the top right corner of each map.

![Split Maps Icon](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/m-map-settings-layer.png "Split Maps Icon")

![Toggle Layers](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image35.png "Toggle Layers")

3. Zoom in and out on each map and the other will automatically mimic.


## View Maps in 3D
View your map in 3D by clicking the 3D icon in the top right corner of your map

![View Maps in 3D](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/m-map-settings-3d.png "View Maps in 3D")

- __drag__:  pan
- __cmd + drag__ (mac) or __ctrl + drag__ (win): rotate

![Map in 3D](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/f-map-styles-7.png "Map in 3D")


## Globe View

Switch from the flat (web-mercator) map to a 3D globe projection to view your
data wrapped onto a sphere. Toggle Globe view from the map view mode control in
the top right corner of the map.

- __drag__: rotate the globe
- __scroll / pinch__: zoom in and out

Globe view is well suited to global-scale datasets and flows, and to
presentation-style maps. It is built on deck.gl's globe projection and is still
evolving, so a number of layers and interactions behave differently than in the
flat map.

### Enabling globe view

The globe view option is enabled by default. Application developers can hide the
globe entry in the map view mode control (leaving only Top/3D) by setting
`enableGlobeView: false` in the application configuration:

```js
import KeplerGl from '@kepler.gl/components';
import {initApplicationConfig} from '@kepler.gl/utils';

initApplicationConfig({enableGlobeView: false});
```

Switching between Globe and either Top or 3D animates the projection with any
data layer type, including GeoJSON, arcs, and bitmap imagery. Custom deck.gl
layers can participate as well. Visible annotations, active drawing tools,
custom deck views, and exports use the immediate switch. The same applies when
the app supplies a basemap `viewState` or `style.opacity` through
`topMapContainerProps` or `bottomMapContainerProps`, or the browser requests reduced motion.

Switching between Top and 3D tilts and rotates the camera smoothly instead of
jumping. Loading a map config that also moves the camera, custom deck views,
exports, and reduced motion use the immediate switch.

To disable both animations, set `initApplicationConfig({enableViewTransitions: false})`.

### Camera and zoom constraints

To keep the basemap and interactions coherent, globe view applies a few
constraints that do not exist in the flat map:

- __Zoom range is limited__ to zoom `2`–`16`. You can pull the globe further
  back than the flat map so the whole planet fits on screen. Zooming in stops at
  `16` because the globe projection loses precision beyond that, and layers
  start to jitter and drift.
- __The camera can't be centered on the poles.__ The center latitude is
  constrained to about ±85°, the edge of the basemap tiles, so you can't stare
  straight down at a pole.
- __Reset bearing/pitch__ recenters the view toward the equator.

### Supported layers

The following layers render correctly in globe view:

- Point
- Arc
- Line
- Grid
- Hexbin (Hexagon)
- H3 (Hexagon ID)
- Cluster
- Icon
- GeoJSON / Polygon
- 3D / Point (elevation)
- Trip
- Vector Tile
- Raster Tile
- Heatmap (see caveat below)
- Donut
- Contour
- Flow

> **Heatmap in globe view.** The heatmap layer is supported in globe view, but
> works differently than on the flat map. Because a heatmap cannot be draped
> directly onto the sphere, the density is computed offscreen for the current
> data/view bounds and projected back onto the globe. As a result the effective
> radius adapts with zoom, and very large `Radius` values or extreme zoom levels
> can look different than on the flat map.

### Unsupported layers

These layers are hidden or disabled in globe view because their geometry does
not project onto the sphere correctly:

- __S2__
- __3D Tiles__ (Tile3D)
- __Voronoi Mosaic__
- __Flow Field__
- __Zarr__

If a layer is unsupported, kepler.gl will indicate that it is not available in
globe view and keep it hidden until you return to the flat map.

### Globe appearance settings

When globe view is enabled, the __Base map__ side panel shows a set of
globe-specific appearance controls (in addition to the usual base map style
picker). Each row has a visibility toggle, and some rows add a color swatch or a
slider:

- __Atmosphere__ — the glowing halo rendered around the globe. Turning it off
  also hides its sub-settings:
  - __Huge Halo__ — adds a large uniform glow around the globe on top of the
    realistic atmosphere halo (view-independent, thick soft aura). Enabled by
    default.
    - __Halo Radius__ — multiplier for how far the glow extends beyond the globe
      (`1` = baseline thickness; default is `3.5`).
    - __Halo Opacity__ — opacity of the huge halo (0–1; default is `0.2`).
  - __Day/Night (terminator)__ — shades the night side of the globe. The slider
    controls the shading opacity.
  - __Sun azimuth__ — direction of the sun used for the day/night shading. The
    slider sets the angle (0–360°).
- __Base map__ — the reference basemap draped on the sphere. Turning it off also
  hides its sub-layers:
  - __Labels__ — place/road labels, with a color picker.
  - __Admin borders__ — administrative boundary lines, with a color picker.
  - __Water__ — water fill, with a color picker.
- __Surface__ — the color of the globe's land surface.
- __Background__ — the color of the empty space rendered around the globe. This
  color is also used as the background in image and video export.
- __Stars__ — a starfield behind the globe. Enabled by default.

### Known issues and limitations

- __Panning/zoom drift at high zoom.__ Near the zoom cap the camera may drift
  while interacting.
- __Zoom-to-cursor behaves differently for zoom-in vs zoom-out.__ Zooming in
  keeps the point under the cursor fixed. Zooming out does not anchor to the
  cursor (exact anchoring is unstable near the globe's edge and tends to drift
  toward the poles); instead it zooms out while gently recentering toward the
  cursor location.
- __Arcs and lines on the far side.__ Depending on depth handling, geometry on
  the back of the globe may be partially visible through the sphere.
- __Basemap differences.__ Mapbox and MapLibre basemaps can look different in
  globe mode; some basemap styles are better tuned for the sphere than others.

> **Combining globe with swipe, video export, and effects:** Globe view,
> [swipe/split comparison](#split-maps), [video export](./k-save-and-export.md#export-video),
> and post-processing [effects](./effects.md) each work on their own, but their
> combinations (for example globe + swipe + video recording with effects active
> at the same time) have **limited support** and may not render or export
> exactly as expected. When you hit an issue, try disabling one of the features
> (e.g. turn off effects, exit swipe mode, or switch back to the flat map)
> before recording. Support for these combinations is expected to improve as
> globe support matures.

These limitations stem from the underlying deck.gl globe projection and are
expected to improve as that support matures.


## Display Legend
Display a legend for visible layers on the map.

![Display Legend](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/m-map-settings-legend.png "Display Legend")

![Sample Legend](https://d1a3f4spazzrp4.cloudfront.net/kepler.gl/documentation/image14.png "Sample Legend")

## Full Screen
Click the full screen button at the top of the side panel to fill the screen with kepler.gl. Click it again or press __Esc__ to exit.

The button is shown by default. Application developers can hide it by setting
`enableFullscreenControl: false` in the application configuration before mounting kepler.gl:

```js
import {initApplicationConfig} from '@kepler.gl/utils';

initApplicationConfig({enableFullscreenControl: false});
```

- Only the kepler.gl UI is shown in full screen. Panels that your application renders outside of kepler.gl are hidden until the user exits.
- The button is part of the side panel, so it is not available in read-only maps.
- The button does not appear when the browser does not allow full screen. If kepler.gl is in an iframe, add `allow="fullscreen"` to the iframe.

[Back to table of contents](README.md)
