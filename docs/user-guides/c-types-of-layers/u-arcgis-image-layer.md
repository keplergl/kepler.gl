# ArcGIS Image Layer

Use the ArcGIS Image Layer to show maps and imagery rendered by a public ArcGIS `MapServer` or `ImageServer`. The service draws a new image each time you move the map.

1. Open Add Data → Tilesets.
2. Select ArcGIS.
3. Enter the service URL. It ends in `MapServer` or `ImageServer`. Add a sublayer number, such as `MapServer/2`, to start with that sublayer.
4. Click Add. A new ArcGIS Image layer appears in the Layers panel.
5. In the layer settings, choose a map sublayer or, for image services, a raster function. Default view shows the service as its publisher configured it. Cached map services only have the default view.

Turn on Allow hover to click the map and see the attributes or pixel values at that point. Map services must have the `Query` capability for this.

Example services:

- https://sampleserver6.arcgisonline.com/arcgis/rest/services/USA/MapServer
- https://landsat2.arcgis.com/arcgis/rest/services/Landsat8_Views/ImageServer

Limits:

- Only public services are supported. Access tokens in the URL are ignored and are not saved with the map.
- `FeatureServer`, `VectorTileServer` and services that only serve cached tiles are not supported. Add a `SceneServer` as a [3D tileset](./p-3d-tile-layer.md).
- Service legends and time settings are not shown.

The layer is enabled by default. To hide it from Add Data and the layer type pickers, set `enableArcGISLayer` to `false` before creating the kepler.gl store:

```js
import {initApplicationConfig} from '@kepler.gl/utils';

initApplicationConfig({enableArcGISLayer: false});
```

Existing ArcGIS layers in saved maps still render.

[Back to layer overview](./README.md)
