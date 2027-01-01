// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {_TerrainExtension as TerrainExtension} from '@deck.gl/extensions';
import {PathLayer} from '@deck.gl/layers';
import {LayerClasses, RasterTileLayer, Tile3DLayer} from '@kepler.gl/layers';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';

import {computeDeckLayers} from './layer-utils';

const LineLayer = LayerClasses.line;
const TILE_DATA = {tile3dUrl: 'https://example.com/tileset.json'};

function setup({projectOnTiles = true, tilesVisible = true} = {}) {
  const tiles = new Tile3DLayer({id: 'tiles', dataId: 'tiles', isVisible: tilesVisible});
  const line: any = new LineLayer({id: 'line', dataId: 'line', isVisible: true});
  line.updateLayerVisConfig({projectOnTiles});
  line.shouldRenderLayer = () => line.config.isVisible;
  line.renderLayer = () => [new PathLayer({id: 'line', data: []})];
  return {tiles, line};
}

function render(
  {tiles, line},
  {
    mapState = {},
    splitMaps = [] as any[],
    mapIndex = 0,
    layerOrder = ['line', 'tiles'] as any[],
    surfaceData = TILE_DATA as any
  } = {}
) {
  const deckLayers: any[] = computeDeckLayers(
    {
      visState: {
        datasets: {},
        effects: [],
        layers: [tiles, line],
        layerOrder,
        layerData: [surfaceData, {}],
        interactionConfig: {},
        animationConfig: {},
        filters: [],
        splitMaps
      },
      mapState: {zoom: 15, ...mapState}
    },
    {mapIndex} as any
  );
  const lineDeck = deckLayers.find(layer => layer.id.startsWith('line'));
  return {
    projected: lineDeck?.props.extensions.some(e => e instanceof TerrainExtension),
    operation: deckLayers.find(layer => layer.id.startsWith('tiles'))?.props.operation,
    drawOrder: deckLayers.map(layer => layer.id.split('-')[0])
  };
}

describe('projecting layers onto 3D tiles', () => {
  const {enableTileProjection} = getApplicationConfig();
  beforeEach(() => initApplicationConfig({enableTileProjection: true}));
  afterAll(() => initApplicationConfig({enableTileProjection}));

  test('projects a layer that opted in and uses the tiles as the surface', () => {
    expect(render(setup())).toMatchObject({projected: true, operation: 'terrain+draw'});
  });

  test('draws projected layers over the tiles wherever they are in the layer list', () => {
    expect(render(setup(), {layerOrder: ['tiles', 'line']}).drawOrder).toEqual(['tiles', 'line']);
    expect(render(setup(), {layerOrder: ['line', 'tiles']}).drawOrder).toEqual(['tiles', 'line']);
    // Flat layers keep the order from the layer list.
    const flat = setup({projectOnTiles: false});
    expect(render(flat, {layerOrder: ['tiles', 'line']}).drawOrder).toEqual(['line', 'tiles']);
  });

  test('leaves tiles as a plain layer when nothing is projected', () => {
    expect(render(setup({projectOnTiles: false}))).toMatchObject({
      projected: false,
      operation: 'draw'
    });
  });

  test('ignores the saved setting while the feature is disabled', () => {
    initApplicationConfig({enableTileProjection: false});
    expect(render(setup())).toMatchObject({projected: false, operation: 'draw'});
    expect(new LineLayer({id: 'a', dataId: 'a'}).config.visConfig).not.toHaveProperty(
      'projectOnTiles'
    );
  });

  // deck.gl hides a draped layer that has no surface, so each case must fall back to flat.
  test('keeps the layer visible and flat without a usable surface', () => {
    expect(render(setup({tilesVisible: false})).projected).toBe(false);

    const failed = setup();
    failed.tiles.tilesetLoadError = 'token';
    expect(render(failed).projected).toBe(false);

    expect(render(setup(), {mapState: {globe: {enabled: true}}}).projected).toBe(false);
  });

  test('stays flat when a hidden group contains the only surface or projected layer', () => {
    const group = (id, isVisible) => ({id: 'g', label: 'g', isVisible, layerOrder: [id]});
    expect(render(setup(), {layerOrder: ['line', group('tiles', true)]}).projected).toBe(true);
    expect(render(setup(), {layerOrder: ['line', group('tiles', false)]}).projected).toBe(false);
    // The hidden projected layer is not drawn, so the tiles need not become a surface.
    const deckLayers = render(setup(), {layerOrder: [group('line', false), 'tiles']});
    expect(deckLayers).toMatchObject({projected: undefined, operation: 'draw'});
  });

  test('decides per map in split view', () => {
    const splitMaps = [{layers: {tiles: true, line: true}}, {layers: {tiles: false, line: true}}];
    expect(render(setup(), {splitMaps, mapIndex: 0}).projected).toBe(true);
    expect(render(setup(), {splitMaps, mapIndex: 1}).projected).toBe(false);
  });
});

describe('projecting layers onto raster tiles with elevation', () => {
  const {enableTileProjection} = getApplicationConfig();
  beforeEach(() => initApplicationConfig({enableTileProjection: true}));
  afterAll(() => initApplicationConfig({enableTileProjection}));

  const ELEVATION = {url: 'https://example.com/{z}/{x}/{y}.webp', encoding: 'terrarium'};

  function renderRaster({metadata = {}, visConfig = {}, mapState = {}} = {}) {
    const {line} = setup();
    const tiles: any = new RasterTileLayer({id: 'tiles', dataId: 'tiles', isVisible: true});
    tiles.updateLayerVisConfig(visConfig);
    return render(
      {tiles, line},
      {
        mapState: {zoom: 12, dragRotate: true, ...mapState},
        surfaceData: {
          tileSource: {mimeType: 'image/png'},
          dataset: {
            metadata: {
              pmtilesType: 'raster',
              minZoom: 0,
              maxZoom: 15,
              rasterElevationSource: ELEVATION,
              ...metadata
            }
          }
        }
      }
    );
  }

  test('uses elevated raster tiles as the surface', () => {
    expect(renderRaster()).toMatchObject({
      projected: true,
      operation: 'terrain+draw',
      drawOrder: ['tiles', 'line']
    });
  });

  test.each([
    ['there is no elevation source', {metadata: {rasterElevationSource: null}}],
    ['3D terrain is turned off', {visConfig: {enableTerrain: false}}],
    ['the map is in top view', {mapState: {dragRotate: false}}],
    ['the map is zoomed out past the elevation tiles', {mapState: {zoom: 7}}],
    ['the raster has no tiles detailed enough for elevation', {metadata: {maxZoom: 8}}],
    ['the raster has no tiles at this zoom', {metadata: {minZoom: 14}}]
  ])('keeps the layer flat when %s', (_, options) => {
    expect(renderRaster(options)).toMatchObject({projected: false, operation: 'draw'});
  });

  test('uses terrain in top view when the raster layer draws it there', () => {
    expect(
      renderRaster({visConfig: {enableTerrainTopView: true}, mapState: {dragRotate: false}})
        .projected
    ).toBe(true);
  });
});
