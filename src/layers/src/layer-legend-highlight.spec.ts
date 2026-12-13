// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Layer, LayerManager} from '@deck.gl/core';
import {NullDevice} from '@luma.gl/test-utils';
import {GeoJsonLayer, ScatterplotLayer, TextLayer} from '@deck.gl/layers';
import {FilterArrowExtension} from '@kepler.gl/deckgl-layers';
import {GeoArrowScatterplotLayer, GeoArrowTextLayer} from '@kepler.gl/deckgl-arrow-layers';
import {LEGEND_FADE_FACTOR} from '@kepler.gl/constants';
import type KeplerTable from '@kepler.gl/table';
import * as arrow from 'apache-arrow';
import {applyLegendDimming} from './layer-legend-highlight';

const dataset = {dataContainer: {}, dataRevision: 0} as KeplerTable;
const interactionConfig = {
  legend: {
    id: 'legend' as const,
    label: 'legend',
    enabled: true,
    config: {highlightRanges: true, hideInvisibleLayers: false}
  }
};
const getRow = row => row;
const getFeatureRow = feature => feature.properties;

test.each(['Point', 'GeoJSON'])(
  '%s switches and clears ranges without revisiting feature colors',
  kind => {
    const getFillColor = jest.fn((): [number, number, number, number] => [10, 20, 30, 100]);
    const getLineColor = jest.fn((): [number, number, number, number] => [40, 50, 60, 200]);
    const colors = {getFillColor, getLineColor};
    const rows = [0, 1, 2, 3].map(index => ({index}));
    const point = kind === 'Point';
    const source: Layer = point
      ? new ScatterplotLayer({id: 'points', data: rows, getPosition: [0, 0], ...colors})
      : new GeoJsonLayer({
          id: 'polygons',
          extensions: [new FilterArrowExtension()],
          ...{getFiltered: feature => Number(feature.properties.index !== 2)},
          data: rows.map(properties => ({
            type: 'Feature' as const,
            properties,
            geometry: {
              type: 'Polygon' as const,
              coordinates: [
                [
                  [0, 0],
                  [0, 1],
                  [1, 1],
                  [0, 0]
                ]
              ]
            }
          })),
          ...colors
        });
    const classify = jest.fn(({index}) => (index === 3 ? -1 : index));
    const device = new NullDevice({});
    const manager = new LayerManager(device, {});
    manager.setProps({
      onError: error => {
        throw error;
      }
    });
    const render = (selected?: number, revision = 0, enabled = true, fadeForLegend = false) => {
      const [layer] = applyLegendDimming(
        [source.clone({})],
        {
          legendHighlight:
            selected === undefined
              ? undefined
              : {layerId: source.id, classIndex: selected, getRowClass: classify},
          dataset: {...dataset, dataRevision: revision} as KeplerTable,
          interactionConfig: enabled ? interactionConfig : undefined,
          fadeForLegend
        },
        point ? getRow : getFeatureRow
      );
      manager.setLayers([layer]);
      const primitives = manager.getLayers().filter(l => !l.isComposite);
      if (enabled) {
        for (const primitive of primitives) {
          for (const model of primitive.getModels()) {
            expect(model.shaderInputs.getUniformValues().dimming).toEqual({
              mode: selected !== undefined ? 2 : fadeForLegend ? 1 : 0,
              selectedGroup: selected ?? -1,
              factor: LEGEND_FADE_FACTOR
            });
          }
        }
      }
      return primitives;
    };
    try {
      render(undefined, 0, false);
      render();
      expect(getFillColor).toHaveBeenCalled();
      getFillColor.mockClear();
      getLineColor.mockClear();
      render(undefined, 0, true, true);
      expect(classify).not.toHaveBeenCalled();
      const primitives = render(0);
      expect(classify).toHaveBeenCalled();
      for (const layer of primitives) {
        const attributes = layer.getAttributeManager()!.getAttributes();
        const classes = (point ? attributes.dimmingGroup : attributes.filtered).value!;
        // The packed path keeps zero filtered and one visible but unclassified.
        expect(Array.from(classes)).toEqual(
          expect.arrayContaining(point ? [0, 1, 2, -1] : [2, 3, 0, 1])
        );
      }
      classify.mockClear();
      render(1);
      render(undefined, 0, true, true);
      render();
      render(0);
      expect(classify).not.toHaveBeenCalled();
      expect(getFillColor).not.toHaveBeenCalled();
      expect(getLineColor).not.toHaveBeenCalled();
      classify.mockImplementation(({index}) => 2 - index);
      const [refreshed] = render(1, 1);
      const attributes = refreshed.getAttributeManager()!.getAttributes();
      expect(Array.from((point ? attributes.dimmingGroup : attributes.filtered).value!)).toContain(
        point ? 2 : 4
      );
      expect(getFillColor).not.toHaveBeenCalled();
    } finally {
      manager.finalize();
      device.destroy();
    }
  }
);

test.each([false, true])('a pinned GeoArrow range reuses all batches (multipoint %s)', multi => {
  const point = new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()));
  const geometry = multi
    ? arrow.vectorFromArray(
        [
          [
            [0, 0],
            [1, 1]
          ],
          [[2, 2]]
        ],
        new arrow.List(new arrow.Field('points', point))
      )
    : arrow.vectorFromArray(
        [
          [0, 0],
          [2, 2]
        ],
        point
      );
  const batch = new arrow.Table({geometry});
  const table = batch.concat(batch);
  const getFillColor = jest.fn((): [number, number, number] => [10, 20, 30]);
  const getRadius = jest.fn(() => 2);
  const getRowClass = jest.fn(({index}) => index);
  const source = new GeoArrowScatterplotLayer({id: 'arrow', data: table, getFillColor, getRadius});
  table.schema.fields[0].metadata.set(
    'ARROW:extension:name',
    multi ? 'geoarrow.multipoint' : 'geoarrow.point'
  );
  const device = new NullDevice({});
  const manager = new LayerManager(device, {});
  manager.setProps({
    onError: error => {
      throw error;
    }
  });
  const draw = (classIndex: number, opacity = 1, classify = getRowClass) => {
    const [layer] = applyLegendDimming(
      [source.clone({opacity})],
      {legendHighlight: {layerId: source.id, classIndex, getRowClass: classify}, dataset},
      getRow
    );
    manager.setLayers([layer]);
    return layer.getSubLayers();
  };
  try {
    const first = draw(1);
    const data = first.map(layer => layer.props.data);
    expect(data).toHaveLength(2);
    const expected = multi
      ? [
          [0, 0, 1],
          [2, 2, 3]
        ]
      : [
          [0, 1],
          [2, 3]
        ];
    first.forEach((layer, i) => {
      const attribute = layer.getAttributeManager()!.getAttributes().dimmingGroup;
      expect(Array.from(attribute.value!).slice(0, expected[i].length)).toEqual(expected[i]);
    });
    expect(getFillColor).toHaveBeenCalled();
    expect(getRadius).toHaveBeenCalled();
    getRowClass.mockClear();
    getFillColor.mockClear();
    getRadius.mockClear();
    for (const layers of [draw(1, 0.5), draw(2)]) {
      layers.forEach((layer, i) => expect(layer.props.data).toBe(data[i]));
    }
    expect(getRowClass).not.toHaveBeenCalled();
    const otherField = jest.fn(({index}) => 3 - index);
    draw(0, 1, otherField).forEach((layer, i) => expect(layer.props.data).toBe(data[i]));
    expect(otherField).toHaveBeenCalled();
    expect(getFillColor).not.toHaveBeenCalled();
    expect(getRadius).not.toHaveBeenCalled();
  } finally {
    manager.finalize();
    device.destroy();
  }
});

test('GeoArrow labels reuse glyph data across dimming modes and refresh it for new text or positions', () => {
  // Inspect the binary input of the real TextLayer before it needs a font atlas.
  let glyphs: any;
  class InspectText extends GeoArrowTextLayer {
    static layerName = 'InspectText';
    renderLayers() {
      const [child] = super.renderLayers() as TextLayer[];
      glyphs = child.props.data;
      return [];
    }
  }
  const xy = new arrow.FixedSizeList(2, new arrow.Field('xy', new arrow.Float64()));
  const positions = arrow.vectorFromArray(
    [
      [0, 0],
      [1, 1]
    ],
    xy
  );
  const text = arrow.vectorFromArray(['A', 'BC'], new arrow.Utf8());
  const table = new arrow.Table({geometry: positions, labels: text});
  const source = new InspectText({
    id: 'labels',
    data: table,
    getText: text,
    getPosition: positions
  });
  const device = new NullDevice({});
  const manager = new LayerManager(device, {});
  manager.setProps({
    onError: error => {
      throw error;
    }
  });
  const classify = ({index}) => index;
  const draw = (group?: number, fadeForLegend = false, labels = text, coordinates = positions) => {
    manager.setLayers(
      applyLegendDimming(
        [source.clone({getText: labels, getPosition: coordinates})],
        {
          dataset,
          interactionConfig,
          fadeForLegend,
          legendHighlight:
            group === undefined
              ? undefined
              : {layerId: 'points', classIndex: group, getRowClass: classify}
        },
        getRow
      )
    );
    return glyphs;
  };
  try {
    const initial = draw(0);
    expect(Array.from(initial.attributes.getPosition.value)).toEqual([0, 0, 1, 1, 1, 1]);
    expect(draw(1)).toBe(initial);
    expect(draw(undefined, true)).toBe(initial);
    expect(draw()).toBe(initial);
    const nextText = arrow.vectorFromArray(['AB', 'C'], new arrow.Utf8());
    expect(Array.from(draw(1, false, nextText).attributes.getPosition.value)).toEqual([
      0, 0, 0, 0, 1, 1
    ]);
    const nextPositions = arrow.vectorFromArray(
      [
        [2, 3],
        [4, 5]
      ],
      xy
    );
    expect(
      Array.from(draw(1, false, nextText, nextPositions).attributes.getPosition.value)
    ).toEqual([2, 3, 2, 3, 4, 5]);
  } finally {
    manager.finalize();
    device.destroy();
  }
});
