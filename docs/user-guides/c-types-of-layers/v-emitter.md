# Particle Emitter

Particle Emitter draws an animated effect at every point, such as an erupting volcano, wildfire
smoke, or a fountain. It is an illustration driven by your data, **not a physical dispersion
model**.

## Create an emitter

1. Load a table with numeric latitude and longitude columns.
2. Add a layer, or change a Point layer's type, and choose **Particle Emitter**.
3. Select the latitude and longitude columns. An optional altitude column, in meters, sets the
   height of the source.
4. Choose an **Effect**.
5. Tilt the map to see it from the side.

## Settings

- **Effect** sets what is drawn:

  | Effect        | Parts                    |
  | ------------- | ------------------------ |
  | Volcano       | Ash and lava             |
  | Wildfire      | Smoke, flames and embers |
  | Factory Stack | Smoke                    |
  | Geyser        | Steam and water          |
  | Fountain      | Water                    |
  | Waterfall     | Mist and water           |
  | Rain Cloud    | Cloud and rain           |
  | Thunderstorm  | Cloud, rain, lightning   |
  | Lightning     | Lightning                |
  | Polar Lights  | Lights                   |
  | Tornado       | Funnel and debris        |
  | Dust Storm    | Dust                     |

  Effects with two switches let you turn each part off. The color changes with the effect until you
  choose your own. Lava, flames, rain, debris and the lightning of a thunderstorm have fixed colors,
  and polar lights always turn purple at the top.
- **Height (m)** is the height of the effect above its source. Everything else scales with it.
  Switching the effect keeps the height, so lower it for a fountain.
  When zoomed out to a country or the globe, realistic heights are only a few pixels tall, so
  exaggerate them.
- Waterfalls, clouds, polar lights and dust storms have settings of their own, see below.
- **Intensity** is the share of particles that are emitted. For lightning, it is how often it
  strikes.
- **Height Based On** and **Intensity Based On** scale these values by an attribute of each row.
  Rows without a value emit nothing.
- **Particles Per Source** trades detail for speed. Layers with many rows share a fixed budget of
  particles, so each source gets fewer of them.
- **Direction (From)** is where the wind comes from, in degrees clockwise from north, and
  **Strength** is how far the plume drifts as a multiple of its height. They apply to the
  whole layer. Lava is not affected.

## Waterfalls

Place each point at the **foot** of the falls: the height is the drop above it, and the altitude
column is the altitude of the foot.

- **Width (m)** is the width of the falls, and **Facing** the direction they look towards, in
  degrees clockwise from north. 180 faces south.
- **Width column** and **Facing column** read these from your data. Values are used as they are,
  in meters and degrees. Rows without a value use the setting for the whole layer.

The falls are straight. Draw curved or stepped falls as several points. The layer does not draw a
cliff, so waterfalls look best together with 3D terrain, such as a 3D Tiles layer.

## Rain clouds

- **Height (m)** is the height of the cloud base. Rain falls from there to the point.
- **Diameter (m)** is the width of the cloud and its rain, and **Diameter column** reads it from
  your data, in meters.
- **Intensity Based On** makes the rain heavier and the cloud denser, for example by rainfall.
  Rows with a value of zero stay dry and show no cloud.
- **Wind** slants the rain.

Tilt the map: from straight above, the clouds hide the rain. For continuous coverage such as radar
data, use a Heatmap or raster layer instead.

## Lightning and thunderstorms

- **Lightning** is a bolt on its own that strikes the point itself, for example to show recorded
  strikes. **Height (m)** is where it starts.
- **Thunderstorm** is a rain cloud whose lightning strikes random places below it and lights the
  cloud up. It has the settings of a rain cloud. Switch **Rain** off for dry lightning.
- **Intensity** sets how often lightning strikes, at most once in three seconds for each point.
  Rows with a value of zero have none.

Lightning flashes. Many points together can flash several times a second, which can affect people
with photosensitive epilepsy, so lower the intensity for maps that others will watch.

## Polar lights

- **Height (m)** is the lower edge of the lights. They reach to about two and a half times that
  height.
- **Width (m)** is the length of the curtains, which run across the **Facing** direction. Both can
  come from columns, as for waterfalls.
- **Intensity** sets the brightness. Rows with a value of zero show no lights.

They glow, so they look best on a dark map.

## Tornadoes and dust storms

- A **Tornado** reaches from the point up to its height. The wind bends the funnel.
- A **Dust Storm** is a wall of dust. **Width (m)** is its length and **Facing** the direction it
  rolls towards. Both can come from columns. The wall does not travel by itself.

## On the globe

All effects work in the globe view, and the planet hides the ones on its far side. The sliders end at
100 km, but you can type larger values: a thunderstorm with a height of 4,500,000 m and a diameter of
5,000,000 m rains on the Earth from orbit.

While the globe's **Day/Night** shading is visible, emitters are drawn above all other layers, so that
the shading does not darken them. The shading fades out as you zoom in, and the order of the layers
applies again.

## Overlapping emitters

Within a layer, emitters nearer to the camera cover those behind them, and the order follows the map
as you rotate it. Emitters in different layers are drawn in the order of the layers instead.

## Filters and speed

Filters, including drawn polygons, remove the emitters of the rows they exclude. The map redraws
continuously while the layer is visible, which uses more power than a static layer.

## Application configuration

The layer is enabled by default. Applications embedding kepler.gl can hide it from layer type
pickers with:

```js
import {initApplicationConfig} from '@kepler.gl/utils';

initApplicationConfig({enableEmitterLayer: false});
```

Existing Particle Emitter layers in saved maps remain available for rendering and configuration.

[Back to layers](README.md)
