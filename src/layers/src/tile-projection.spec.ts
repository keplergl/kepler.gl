// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {WebMercatorViewport} from '@deck.gl/core';
import {_TerrainExtension as TerrainExtension, DataFilterExtension} from '@deck.gl/extensions';
import {GeoJsonLayer, PathLayer, ScatterplotLayer} from '@deck.gl/layers';
import {Matrix4} from '@math.gl/core';

import {LayerClasses} from './index';
import {hasSurfaceInView} from './stable-height-map';
import {getTileSurfaceBounds, projectDeckLayersOnTiles, withoutStaleDrape} from './tile-projection';

jest.mock('./stable-height-map', () => ({
  stabilizeHeightMap: jest.fn(),
  hasSurfaceInView: jest.fn()
}));

const terrainCount = extensions => extensions.filter(e => e instanceof TerrainExtension).length;

describe('projectDeckLayersOnTiles', () => {
  test('adds the terrain extension under a new layer id and keeps other extensions', () => {
    const filter = new DataFilterExtension({filterSize: 1});
    const source = new PathLayer({id: 'route', data: [], extensions: [filter]});
    const [projected, empty] = projectDeckLayersOnTiles([source, null]);

    expect(empty).toBeNull();
    // deck.gl never initializes an extension added to a live layer.
    expect(projected.id).not.toBe(source.id);
    expect(projected.id.startsWith(source.id)).toBe(true);
    expect(projected.props.extensions[0]).toBe(filter);
    expect(terrainCount(projected.props.extensions)).toBe(1);
    expect(terrainCount(source.props.extensions)).toBe(0);
  });

  test('reaches sublayers that override extensions, and leaves the others inheriting', () => {
    const source = new GeoJsonLayer({
      id: 'geo',
      data: [],
      _subLayerProps: {linestrings: {extensions: []}, points: {lineOpacity: 1}}
    } as any);
    const {_subLayerProps} = projectDeckLayersOnTiles(source).props;

    expect(terrainCount(_subLayerProps.linestrings.extensions)).toBe(1);
    expect(_subLayerProps.points).toEqual({lineOpacity: 1});
  });

  // A changed prop on a draped layer redraws the texture of every tile.
  test('rerendering a primitive layer with new sublayer props changes nothing', () => {
    const render = () =>
      projectDeckLayersOnTiles(
        new PathLayer({id: 'route', data: [], _subLayerProps: {arrow: {type: PathLayer}}} as any)
      ).props._subLayerProps;
    expect(render()).toBe(render());
  });

  // Kepler sums the counts of sublayers by the ids they have when drawn flat.
  test('reports filtered counts under the ids of the flat layers', () => {
    const onFilteredItemsChange = jest.fn();
    const {id, props} = projectDeckLayersOnTiles(
      new GeoJsonLayer({id: 'geo', data: [], onFilteredItemsChange} as any)
    );
    props.onFilteredItemsChange({id: `${id}-polygons-fill`, count: 3});
    expect(onFilteredItemsChange).toHaveBeenCalledWith({id: 'geo-polygons-fill', count: 3});
  });

  // deck.gl offsets later layers toward the camera, which hides points from picking.
  test('does not offset depth by layer order', () => {
    const {getPolygonOffset} = projectDeckLayersOnTiles(
      new ScatterplotLayer({id: 'points', data: []})
    ).props;
    expect(getPolygonOffset({layerIndex: 7})).toEqual([0, 0]);
  });
});

describe('hovering a projected layer', () => {
  test.each(['point', 'line', 'geojson'])('matches the %s layer that owns it', type => {
    const layer = new LayerClasses[type]({id: 'a', dataId: 'a'});
    const {props} = projectDeckLayersOnTiles(new ScatterplotLayer({id: 'a', data: []}));
    const object = {index: 0};
    expect(layer.hasHoveredObject({picked: true, layer: {props}, object})).toBe(object);

    const other = new LayerClasses[type]({id: 'b', dataId: 'b'});
    expect(other.isLayerHovered({picked: true, layer: {props}, object})).toBe(false);
  });
});

describe('draped layers outside the surface', () => {
  // Runs the extensions' draw step the way deck.gl does for one pass.
  function draw({
    terrainDrawMode = 'drape',
    skip = true,
    surface = {inView: true} as {inView?: boolean}
  }) {
    (hasSurfaceInView as jest.Mock).mockReturnValue(surface.inView);
    const layer = projectDeckLayersOnTiles(new PathLayer({id: 'route', data: []}));
    layer.state = {terrainDrawMode};
    layer.context = {deck: {}, viewport: {scale: 1}};
    const applied: any = {};
    layer.setShaderModuleProps = props => Object.assign(applied, props);
    const shaderModuleProps = {terrain: {heightMap: 'map', terrainSkipRender: skip}};
    layer.props.extensions.forEach(e => e.draw.call(layer, {shaderModuleProps}, e));
    return applied;
  }

  test('are drawn flat on the screen, cut out by the height map of the surface', () => {
    expect(draw({})).toEqual({
      flatOutside: {enabled: 1},
      terrain: {heightMap: 'map', terrainSkipRender: false, useTerrainHeightMap: true}
    });
  });

  test('are drawn whole when no surface is in view', () => {
    expect(draw({surface: {inView: false}}).terrain).toMatchObject({
      terrainSkipRender: false,
      useTerrainHeightMap: false
    });
  });

  test.each([
    ['into the surface textures', {skip: false}],
    ['when lifted instead of draped', {terrainDrawMode: 'offset', skip: false}],
    ['when the surface cannot be known', {surface: {}}]
  ])('are left to deck.gl %s', (_, options) => {
    expect(draw(options)).toEqual({flatOutside: {enabled: 0}});
  });
});

describe('withoutStaleDrape', () => {
  test('clears draped shapes from tiles only once they stop being a surface', () => {
    const props = {terrain: {terrainCover: {}, isPicking: false}, layer: {opacity: 1}};
    expect(withoutStaleDrape('terrain+draw', props)).toBe(props);
    expect(withoutStaleDrape('draw', props)).toEqual({
      terrain: {terrainCover: null, isPicking: false},
      layer: {opacity: 1}
    });
    expect(withoutStaleDrape('draw', undefined)).toBeUndefined();
  });
});

describe('getTileSurfaceBounds', () => {
  const origin = [14.42, 50.09, 200];
  const box = [
    [14.41, 50.085, 180],
    [14.425, 50.092, 260]
  ];

  test('covers the whole tile after deck.gl projects it through a rotated model matrix', () => {
    const props = {
      tile: {boundingBox: box, content: {}},
      coordinateOrigin: origin,
      modelMatrix: new Matrix4().rotateX(Math.PI / 2).rotateY(0.7)
    };
    const bounds = getTileSurfaceBounds(props) as [number[], number[]];
    const layer = new ScatterplotLayer({
      id: 'tile',
      coordinateSystem: 'meter-offsets',
      coordinateOrigin: origin,
      modelMatrix: props.modelMatrix
    } as any);
    const viewport = new WebMercatorViewport({width: 1, height: 1, zoom: 0});
    layer.internalState = {viewport} as any;

    bounds.forEach((corner, i) => {
      const actual = layer.projectPosition(corner, {viewport, autoOffset: false} as any);
      const [lng, lat] = viewport.unprojectPosition(actual);
      expect(lng).toBeCloseTo(box[i][0], 4);
      expect(lat).toBeCloseTo(box[i][1], 4);
    });
    // A new identity would make deck.gl redraw the height map every frame.
    expect(getTileSurfaceBounds(props)).toBe(bounds);
  });

  test.each([
    ['missing content', {tile: {boundingBox: box}}],
    [
      'a coarse tile',
      {
        tile: {
          content: {},
          boundingBox: [
            [-90, 0, 0],
            [0, 80, 0]
          ]
        }
      }
    ],
    [
      'non-finite corners',
      {
        tile: {
          content: {},
          boundingBox: [
            [NaN, 0, 0],
            [1, 1, 0]
          ]
        }
      }
    ],
    [
      'a throwing bounding box',
      {
        tile: {
          content: {},
          get boundingBox() {
            throw new Error('bad volume');
          }
        }
      }
    ]
  ])('returns null for %s', (_, props) => {
    expect(getTileSurfaceBounds({coordinateOrigin: origin, ...props})).toBeNull();
  });
});
