// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import LineLayer from './line-layer';

// Split maps share the hovered object, so each map must decide whether to show the highlight.
describe('LineLayer hover highlight', () => {
  const row = {
    index: 0,
    sourcePosition: [-122.45, 37.75, 0],
    targetPosition: [-122.35, 37.85, 0]
  };

  test.each([
    {view: '2D', globe: false, visible: true},
    {view: '2D', globe: false, visible: false},
    {view: 'globe', globe: true, visible: true},
    {view: 'globe', globe: true, visible: false}
  ])('$view map with the layer visible: $visible', ({globe, visible}) => {
    const layer = new LineLayer({id: 'lines', isVisible: true});
    const deckLayers = layer.renderLayer({
      idx: 0,
      visible,
      data: {data: [row], getWidth: 1},
      gpuFilter: {filterRange: [], filterValueUpdateTriggers: {}},
      mapState: {latitude: 37.8, longitude: -122.4, zoom: 10, globe: {enabled: globe}},
      objectHovered: {picked: true, object: row, layer: {props: {id: 'lines'}}},
      interactionConfig: {brush: {enabled: false, config: {size: 1}}},
      layerCallbacks: {}
    });

    // The lines and their highlight
    expect(deckLayers.map(({props}) => props.visible)).toEqual([visible, visible]);
  });
});
