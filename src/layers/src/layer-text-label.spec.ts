// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Int32, Int64, Table, Utf8, vectorFromArray} from 'apache-arrow';
import {DataFilterExtension} from '@deck.gl/extensions';
import {LayerManager} from '@deck.gl/core';
import {NullDevice} from '@luma.gl/test-utils';
import KeplerTable from '@kepler.gl/table';
import type {LayerTextLabel} from '@kepler.gl/types';
import {getApplicationConfig, initApplicationConfig} from '@kepler.gl/utils';
import {ALL_FIELD_TYPES, DEFAULT_TEXT_LABEL} from '@kepler.gl/constants';
import {
  EnhancedMultiIconLayer,
  EnhancedTextBackgroundLayer,
  KeplerGlobeView
} from '@kepler.gl/deckgl-layers';
import PointLayer from './point-layer/point-layer';
import IconLayer from './icon-layer/icon-layer';
import GeoJsonLayer from './geojson-layer/geojson-layer';
import HexagonIdLayer from './h3-hexagon-layer/h3-hexagon-layer';
import {equatorialUnitsPerMeter, getSymbolRadiusProps} from './symbol-radius';
import {
  formatTextLabelData,
  getSingleTextLabelValue,
  getTextOffsetByRadius,
  LABEL_FEATURE_GAP,
  textLabelDeckLayerId
} from './layer-text-label';

describe('textLabelDeckLayerId', () => {
  const pointCount = {field: {name: 'pointCount'}};

  test('keeps the single-label id used by collision sublayers', () => {
    expect(textLabelDeckLayerId('jaca149', [pointCount], 0, true)).toBe(
      'jaca149-label-pointCount-collision'
    );
    expect(textLabelDeckLayerId('jaca149', [pointCount], 0, false)).toBe(
      'jaca149-label-pointCount'
    );
  });

  test('suffixes the index when the same field is labeled twice', () => {
    const labels = [pointCount, pointCount];
    expect(textLabelDeckLayerId('jaca149', labels, 0, true)).toBe(
      'jaca149-label-pointCount-0-collision'
    );
    expect(textLabelDeckLayerId('jaca149', labels, 1, true)).toBe(
      'jaca149-label-pointCount-1-collision'
    );
  });
});

async function makeTable() {
  const table = new KeplerTable({color: [255, 0, 0]} as any);
  await table.importData({
    data: {
      rows: [
        [37.77, -122.42, '2021-01-01 03:12:00', 3.5],
        [37.78, -122.41, null, 1.25],
        [37.79, -122.4, '1970-01-01 00:00:00', 2.5]
      ],
      fields: [
        {name: 'latitude', type: ALL_FIELD_TYPES.real},
        {name: 'longitude', type: ALL_FIELD_TYPES.real},
        {name: 'time', type: ALL_FIELD_TYPES.timestamp, format: 'YYYY-M-D H:m:s'},
        {name: 'value', type: ALL_FIELD_TYPES.real}
      ]
    } as any
  });
  return table;
}

function getTextLabels(table: KeplerTable, field) {
  return formatTextLabelData({
    textLabel: [{field}],
    oldLayerData: null,
    data: [{index: 0}, {index: 1}, {index: 2}],
    dataContainer: table.dataContainer
  });
}

const findField = (table: KeplerTable, name: string) => table.fields.find(f => f.name === name);

describe('formatTextLabelData', () => {
  test('shows timestamp labels as a date time instead of unix milliseconds', async () => {
    const table = await makeTable();
    const [{getText}] = getTextLabels(table, findField(table, 'time'));

    expect(getText({index: 0})).toBe('01/01/2021 3:12:00 AM');
    expect(getText({index: 1})).toBe('');
    expect(getText({index: 2})).toBe('01/01/1970 12:00:00 AM');
  });

  test('uses the display format of a timestamp field', async () => {
    const table = await makeTable();
    const field = {...findField(table, 'time'), displayFormat: 'YYYY-MM-DD HH:mm'};
    const [{getText, characterSet}] = getTextLabels(table, field);

    expect(getText({index: 0})).toBe('2021-01-01 03:12');
    expect(characterSet).toEqual(expect.arrayContaining(['2', '0', '1', '-', ' ', '3', ':']));
  });

  test.each([
    ['.2f', '3.50', '1.25'],
    ['.0%', '350%', '125%']
  ])('uses the %s display format of a number field', async (displayFormat, first, second) => {
    const table = await makeTable();
    const field = {...findField(table, 'value'), displayFormat};
    const [{getText, characterSet}] = getTextLabels(table, field);

    expect(getText({index: 0})).toBe(first);
    expect(getText({index: 1})).toBe(second);
    expect(characterSet).toEqual(expect.arrayContaining([...first]));
  });

  test.each([
    ['date', 'MM/DD/YYYY', '01/31/2021'],
    ['timestamp', 'YYYY-MM-DD HH:mm', '2021-01-31 00:00'],
    ['date', undefined, '2021-01-31']
  ])('labels an Arrow %s column stored as text with format %s', (type, displayFormat, expected) => {
    const column = vectorFromArray(['2021-01-31', '2020-12-05'], new Utf8());
    const arrowTable = new Table({day: column});
    const table = new KeplerTable({color: [0, 0, 0]}).updateSchema({
      fields: [{name: 'day', type, format: 'YYYY-M-D', displayFormat}],
      rows: [],
      cols: [column],
      arrowTable
    } as any);
    const [{getText, characterSet}] = formatTextLabelData({
      textLabel: [{field: table.fields[0]}],
      oldLayerData: null,
      data: arrowTable,
      dataContainer: table.dataContainer
    });

    expect(getText.get(0)).toBe(expected);
    // Every drawn character needs a glyph in the font atlas.
    expect(characterSet).toEqual(expect.arrayContaining([...getText.get(0), ...getText.get(1)]));
  });

  test('keeps the raw value for labels of other field types', async () => {
    const table = await makeTable();
    const [{getText}] = getTextLabels(table, findField(table, 'value'));

    expect(getText({index: 0})).toBe('3.5');
    expect(getText({index: 1})).toBe('1.25');
  });
});

describe('labels that show several fields', () => {
  test('list each title and value, using the display format of the field first', async () => {
    const table = await makeTable();
    const entries = [
      {field: {...findField(table, 'time')!, displayFormat: 'YYYY-MM-DD'}, format: 'YYYY'},
      {field: {...findField(table, 'value')!, displayName: 'Speed'}, format: '.2f'}
    ];
    const [{getText, characterSet}] = getTextLabels(table, entries);

    expect(getText({index: 0})).toBe('time  2021-01-01\nSpeed       3.50');
    // A missing value keeps its line.
    expect(getText({index: 1})).toBe('time      \nSpeed 1.25');
    expect(characterSet).toEqual(expect.arrayContaining(['S', '-', '\n', '5']));
  });

  test('show only the value when a single field is left', async () => {
    const table = await makeTable();
    const [{getText}] = getTextLabels(table, [{field: findField(table, 'value'), format: '.2f'}]);

    expect(getText({index: 0})).toBe('3.50');
  });

  test('show the plain value when a format does not fit the column', async () => {
    const table = await makeTable();
    const [time, value] = [findField(table, 'time')!, findField(table, 'value')!];
    const [{getText}] = getTextLabels(table, [
      {field: time, format: 'YYYY'},
      {field: value, format: 'YYYY-MM-DD'}
    ]);

    expect(getText({index: 0})).toBe('time  2021\nvalue  3.5');
  });

  test('are not drawn without fields', async () => {
    expect(getTextLabels(await makeTable(), [])).toEqual([{getText: null, characterSet: []}]);
  });

  test('do not reuse the text column of the first field in Arrow tables', () => {
    const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema(
      labelSnapshot(['A', 'B'], true)
    );
    const [latitude, , label] = dataset.fields;
    const layer = makeLabelLayer(dataset, [{field: label}, {field: latitude, format: '.1f'}]);
    const data: any = layer.formatLayerData({[dataset.id]: dataset}, null);

    expect(data.textLabels[0].getText.get(0).split('\n')).toEqual([
      expect.stringMatching(/^label +A$/),
      expect.stringMatching(/^latitude +\d+\.\d$/)
    ]);
  });

  test('are rebuilt when the format of any of their fields changes', async () => {
    const table = await makeTable();
    const [time, value] = [findField(table, 'time')!, findField(table, 'value')!];
    const layer = new PointLayer({
      id: 'point',
      dataId: table.id,
      columns: {lat: {value: 'latitude', fieldIdx: 0}, lng: {value: 'longitude', fieldIdx: 1}}
    });
    const render = (displayFormat: string, oldData) => {
      layer.updateLayerConfig({
        textLabel: [
          {
            ...DEFAULT_TEXT_LABEL,
            field: [{field: time}, {field: {...value, displayFormat}}]
          }
        ]
      });
      const data = layer.formatLayerData({[table.id]: table}, oldData);
      return {data, props: renderedTextLabel(layer, data).props};
    };
    const before = render('.1f', null);
    const after = render('.3f', before.data);

    expect(before.props.getText({index: 0})).toContain('3.5');
    expect(after.props.getText({index: 0})).toContain('3.500');
    expect(after.props.updateTriggers.getText).not.toEqual(before.props.updateTriggers.getText);
  });

  test('get their own deck.gl layer ids', () => {
    const [a, b, c] = ['a', 'b', 'c'].map(name => ({field: {name}}));
    const labels = [{field: [a, b]}, {field: [a, c]}, a, {field: [a, b]}];
    const ids = labels.map((_, index) => textLabelDeckLayerId('layer', labels, index, false));

    expect(new Set(ids).size).toBe(4);
  });
});

describe('getSingleTextLabelValue', () => {
  test('formats a timestamp read from a materialized row', async () => {
    const table = await makeTable();
    const field = findField(table, 'time');
    const row = table.dataContainer.rowAsArray(0);

    expect(getSingleTextLabelValue({field, format: ''}, row)).toBe('01/01/2021 3:12:00 AM');
  });
});

describe('renderTextLabelLayer', () => {
  test.each([false, true])(
    'disables inherited globe face culling for glyphs and backgrounds (collision=%s)',
    async collisionEnabled => {
      const table = await makeTable();
      const layer = new PointLayer({id: 'point', dataId: table.id});
      layer.updateLayerConfig({
        textLabel: [
          {...DEFAULT_TEXT_LABEL, field: table.fields[3], background: true, collisionEnabled}
        ]
      });
      const view = new KeplerGlobeView();

      for (const globeEnabled of [false, true]) {
        const [text] = layer.renderTextLabelLayer(
          {getPixelOffset: () => [0, 0], updateTriggers: {}, sharedProps: {}},
          {
            data: {data: [], textLabels: [{getText: () => 'label', characterSet: ['l']}]},
            mapState: {globe: {enabled: globeEnabled}},
            visible: true
          }
        );
        for (const id of ['characters', 'background']) {
          // Use deck.gl's real sublayer inheritance before merging the view's
          // parameters, as LayersPass does for each rendered primitive layer.
          const props = (text as any).getSubLayerProps({id});
          const parameters = {
            ...(globeEnabled ? view.props.parameters : {}),
            ...props.parameters
          };
          if (globeEnabled) {
            expect(parameters.cullMode).toBe('none');
            expect(parameters).toMatchObject({
              depthCompare: 'less-equal',
              depthWriteEnabled: false
            });
            // Disabling GPU face culling must retain the far-side shader guard.
            expect(props.type).toBe(
              id === 'characters' ? EnhancedMultiIconLayer : EnhancedTextBackgroundLayer
            );
          } else {
            expect(parameters.cullMode).toBe(id === 'background' ? 'none' : undefined);
            expect(parameters).toMatchObject({
              depthCompare: 'always',
              depthWriteEnabled: false
            });
            expect(props.type).toBeUndefined();
          }
        }
      }
    }
  );

  test('includes the display format in the deck.gl text update trigger', async () => {
    const table = await makeTable();
    const field = {...findField(table, 'time')!, displayFormat: 'YYYY'};
    const layer = new PointLayer({id: 'point', dataId: 'data'});
    layer.updateLayerConfig({
      textLabel: [{...DEFAULT_TEXT_LABEL, field}]
    });

    const [textLayer] = layer.renderTextLabelLayer(
      {
        getPixelOffset: () => [0, 0],
        updateTriggers: {},
        sharedProps: {}
      },
      {
        data: {
          data: [],
          textLabels: [{getText: () => '', characterSet: []}]
        },
        mapState: {},
        visible: true
      }
    );

    expect(textLayer.props.updateTriggers.getText).toEqual({
      field: 'time',
      displayFormat: 'YYYY'
    });
  });
});

describe('rows passed to the text layer', () => {
  type Row = {index: number; value: unknown};
  const SIZE = 20000;
  const HIDDEN = [-1, -1];
  // The listed values, followed by rows outside every range used below.
  const rowsOf = (values: unknown[], size = SIZE): Row[] =>
    Array.from({length: size}, (_, index) => ({index, value: values[index] ?? HIDDEN}));

  // One layer instance, as in a live map, where results are reused between renders.
  function setup(rows: any) {
    const layer = new PointLayer({id: 'point', dataId: 'data'});
    const field = {name: 'label', type: ALL_FIELD_TYPES.string} as any;
    layer.updateLayerConfig({textLabel: [{...DEFAULT_TEXT_LABEL, field}]});
    const data = {
      data: rows,
      textLabels: [{getText: () => 'label', characterSet: ['l']}],
      getFilterValue: (row: Row) => row.value
    };
    const render = (filterRange?: number[][]) =>
      layer.renderTextLabelLayer(
        {getPixelOffset: () => [0, 0], updateTriggers: {}, sharedProps: {filterRange}},
        {data, mapState: {}, visible: true}
      )[0].props.data;
    return {data, render};
  }

  test('contain only the rows inside every filter range, bounds included', () => {
    const rows = rowsOf([
      [9, 5],
      [10, 5],
      [20, 5],
      [21, 5],
      [15, 0],
      [15, 9]
    ]);
    const range = [
      [10, 20],
      [5, 5]
    ];
    expect(setup(rows).render(range)).toEqual([rows[1], rows[2]]);
  });

  test('compare values as 32-bit floats, like the GPU filter', () => {
    const rows = rowsOf([[0.1], [0.2]]);
    // 0.1 is below this minimum as a double, and equal to it as a 32-bit float.
    expect(setup(rows).render([[0.1 + 1e-12, 0.15]])).toEqual([rows[0]]);
  });

  test('treat values that are not finite as 0, like the GPU filter', () => {
    const rows = rowsOf([[NaN], [Infinity], [5]]);
    const {render} = setup(rows);
    expect(render([[0, 1]])).toEqual([rows[0], rows[1]]);
    expect(render([[5, 6]])).toEqual([rows[2]]);
  });

  test('keep values that vary within a row for the GPU to filter', () => {
    const rows = rowsOf([[[1, 2, 3]], [50]]);
    expect(setup(rows).render([[0, 10]])).toEqual([rows[0]]);
  });

  test('stay whole for small tables, wide filter windows and missing filters', () => {
    const small = rowsOf([[1]], 1000);
    expect(setup(small).render([[1, 1]])).toBe(small);

    const rows = rowsOf(Array.from({length: SIZE / 2}, () => [1]));
    const {render} = setup(rows);
    expect(render([[1, 1]])).toBe(rows);
    expect(render(undefined)).toBe(rows);
  });

  test('stay whole when a small share of a very large table is still many rows', () => {
    // 6% of the rows, which is within the share limit.
    const rows = rowsOf(
      Array.from({length: 6000}, () => [1]),
      100000
    );
    expect(setup(rows).render([[1, 1]])).toBe(rows);
  });

  test('do not alternate between a subset and the whole table near the limit', () => {
    // Windows holding 9%, 11% and 4% of the rows.
    const shares = [0.09, 0.11, 0.04];
    const rows = rowsOf(
      shares.flatMap((share, window) => Array.from({length: SIZE * share}, () => [window]))
    );
    const {render} = setup(rows);
    const count = (window: number) => render([[window, window]]).length;
    expect(count(0)).toBe(SIZE * 0.09);
    expect(count(1)).toBe(SIZE);
    expect(count(0)).toBe(SIZE);
    expect(count(2)).toBe(SIZE * 0.04);
    expect(count(0)).toBe(SIZE * 0.09);
  });

  test('keep the same array until the range, rows or filter accessor change', () => {
    const {data, render} = setup(rowsOf([[1], [2], [3]]));
    const first = render([[1, 1]]);
    // A new array makes deck.gl lay out every label again.
    expect(render([[1, 1]])).toBe(first);
    expect(render([[2, 2]])).toEqual([data.data[1]]);

    data.getFilterValue = row => [row.index];
    expect(render([[2, 2]])).toEqual([data.data[2]]);
    data.data = rowsOf([]);
    expect(render([[2, 2]])[0]).toBe(data.data[2]);
  });

  test('stay stable through real filter updates, which recreate the filter accessor', async () => {
    const table = new KeplerTable({color: [255, 0, 0]} as any);
    await table.importData({
      data: {
        rows: Array.from({length: SIZE}, (_, i) => [37, -122, i]),
        fields: ['lat', 'lng', 'value'].map(name => ({name, type: ALL_FIELD_TYPES.real}))
      } as any
    });
    const layer = new PointLayer({id: 'point', dataId: table.id});
    layer.updateLayerConfig({
      columns: {
        ...layer.config.columns,
        lat: {value: 'lat', fieldIdx: 0},
        lng: {value: 'lng', fieldIdx: 1}
      },
      textLabel: [{...DEFAULT_TEXT_LABEL, field: table.fields[2]}]
    } as any);

    let data: any = null;
    let valuesRead = 0;
    const update = (max: number, domain = [0, SIZE]) => {
      const filter = {
        id: 'filter',
        dataId: [table.id],
        name: ['value'],
        fieldIdx: [2],
        type: 'range',
        domain,
        value: [0, max],
        gpu: true,
        gpuChannel: [0],
        enabled: true
      };
      table.filterTable([filter as any], [layer]);
      data = layer.formatLayerData({[table.id]: table}, data);
      const readValue = data.getFilterValue;
      data.getFilterValue = row => {
        valuesRead++;
        return readValue(row);
      };
      return layer.renderTextLabelLayer(
        {
          getPixelOffset: () => [0, 0],
          updateTriggers: {getFilterValue: table.gpuFilter.filterValueUpdateTriggers},
          sharedProps: {filterRange: table.gpuFilter.filterRange}
        },
        {data, mapState: {}, visible: true}
      )[0].props.data;
    };

    const subset = update(SIZE * 0.09);
    expect(subset).toHaveLength(SIZE * 0.09 + 1);
    // The same rows pass, as after a color change.
    expect(update(SIZE * 0.09)).toBe(subset);
    expect(update(SIZE * 0.11)).toBe(data.data);
    expect(update(SIZE * 0.09)).toBe(data.data);
    expect(update(SIZE * 0.04)).toHaveLength(SIZE * 0.04 + 1);
    // Reading every row on each step makes playback of a large table slow.
    expect(valuesRead).toBe(SIZE);
    // Values are offsets from the start of the domain, so they have to be read again.
    expect(update(SIZE * 0.04, [-10, SIZE])).toHaveLength(SIZE * 0.04 + 1);
    expect(valuesRead).toBe(SIZE * 2);
  });

  test('are not selected when no label is active', () => {
    const getFilterValue = jest.fn(() => [1]);
    const layer = new PointLayer({id: 'point', dataId: 'data'});
    const labels = layer.renderTextLabelLayer(
      {getPixelOffset: () => [0, 0], updateTriggers: {}, sharedProps: {filterRange: [[1, 1]]}},
      {
        data: {data: rowsOf([]), textLabels: [{getText: null, characterSet: []}], getFilterValue},
        mapState: {},
        visible: true
      }
    );
    expect(labels).toEqual([]);
    expect(getFilterValue).not.toHaveBeenCalled();
  });

  test('leave Arrow tables whole', () => {
    const table = new Table({value: vectorFromArray(Array.from({length: SIZE}, (_, i) => i))});
    expect(setup(table).render([[1, 1]])).toBe(table);
  });
});

function labelSnapshot(labels: string[], useArrow: boolean) {
  const fields = [
    {name: 'latitude', type: ALL_FIELD_TYPES.real},
    {name: 'longitude', type: ALL_FIELD_TYPES.real},
    {name: 'label', type: ALL_FIELD_TYPES.string}
  ];
  const rows = labels.map((label, index) => [37 + index, -122, label]);
  if (!useArrow) return {fields, rows};
  const latitude = vectorFromArray(labels.map((_, index) => 37 + index));
  const longitude = vectorFromArray(labels.map(() => -122));
  const label = vectorFromArray(labels);
  return {
    fields,
    rows: [],
    cols: [latitude, longitude, label],
    arrowTable: new Table({latitude, longitude, label})
  };
}

function makeLabelLayer(table: KeplerTable, field: LayerTextLabel['field'] = table.fields[2]) {
  const layer = new PointLayer({
    id: 'labels',
    dataId: table.id,
    columns: {
      lat: {value: 'latitude', fieldIdx: 0},
      lng: {value: 'longitude', fieldIdx: 1}
    }
  });
  layer.updateLayerConfig({textLabel: [{...DEFAULT_TEXT_LABEL, field}]});
  return layer;
}

function renderedTextLabel(layer: PointLayer, data, getPosition = undefined) {
  return layer.renderTextLabelLayer(
    {getPosition, getPixelOffset: () => [0, 0], updateTriggers: {}, sharedProps: {}},
    {data, mapState: {}, visible: true}
  )[0];
}

test.each([
  {alignment: 'top', angle: 0, single: [-16, -4], multiline: [-148, -4]},
  {alignment: 'center', angle: 0, single: [-6, 6], multiline: [-72, 72]},
  {alignment: 'bottom', angle: 0, single: [4, 16], multiline: [4, 148]},
  {alignment: 'top', angle: 60, single: [-19, -7], multiline: [-85, -7]},
  {alignment: 'top', angle: 90, single: [-19, -13], multiline: [-19, -13]},
  {alignment: 'bottom', angle: -90, single: [13, 19], multiline: [13, 19]},
  {alignment: 'top', angle: 180, single: [-28, -16], multiline: [-160, -16]},
  {alignment: 'center', anchor: 'end', angle: 90, single: [-26, -14], multiline: [-158, -14]},
  {alignment: 'center', anchor: 'start', angle: -90, single: [14, 26], multiline: [14, 158]},
  {alignment: 'top', anchor: 'end', angle: 90, single: [-20, -8], multiline: [-152, -8]},
  {alignment: 'bottom', anchor: 'start', angle: 90, single: [8, 20], multiline: [8, 152]},
  {alignment: 'top', anchor: 'start', angle: 90, single: [20, 32], multiline: [20, 164]}
])(
  'places point labels at $alignment (angle $angle)',
  ({alignment, anchor, angle, single, multiline}) => {
    const snapshot = labelSnapshot(['A', 'ABCDEFGHIJKL'.split('').join('\n')], false);
    if (angle) {
      snapshot.fields.push({name: 'heading', type: ALL_FIELD_TYPES.real});
      snapshot.rows.forEach(row => row.push(angle));
    }
    const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema(snapshot);
    const layer = makeLabelLayer(dataset);
    layer.updateLayerVisConfig({radius: 0});
    Object.assign(layer.config.textLabel[0], {
      alignment,
      angleField: angle ? 'heading' : null,
      anchor: anchor ?? 'middle',
      size: 18,
      background: true
    });
    const [, labels] = layer.renderLayer({
      data: layer.formatLayerData({[dataset.id]: dataset}, null),
      dataset,
      gpuFilter: dataset.gpuFilter,
      layerCallbacks: {},
      idx: 0,
      visible: true,
      interactionConfig: {brush: {enabled: false, config: {size: 1}}},
      mapState: {latitude: 37, longitude: -122, zoom: 8}
    });

    // Fixed glyph metrics let deck.gl lay out the text without a canvas.
    labels.state = {
      getText: labels.props.getText,
      fontAtlasManager: {
        props: {fontSize: 64},
        atlas: {baselineOffset: 0},
        mapping: Object.fromEntries(
          labels.props.characterSet.map(char => [char, {advance: 32, anchorX: 16, height: 64}])
        )
      }
    };
    const [background] = labels.renderLayers();
    const {getBoundingRect, getPixelOffset, getAngle, getSize, sizeScale, fontSize} =
      background.props;
    const bounds = datum => {
      const [left, top, width, height] = getBoundingRect(datum);
      const [dx, dy] =
        typeof getPixelOffset === 'function' ? getPixelOffset(datum) : getPixelOffset;
      const scale = (getSize * sizeScale) / fontSize;
      const radians =
        ((typeof getAngle === 'function' ? getAngle(datum) : getAngle) * Math.PI) / 180;
      // deck.gl rotates the rectangle about its anchor, then applies the screen-space offset.
      const corners = [left, left + width].flatMap(x =>
        [top, top + height].map(y =>
          anchor
            ? dx + scale * (x * Math.cos(radians) + y * Math.sin(radians))
            : dy + scale * (y * Math.cos(radians) - x * Math.sin(radians))
        )
      );
      const extent = [Math.min(...corners), Math.max(...corners)];
      return angle ? extent.map(Math.round) : extent;
    };
    expect(bounds({index: 0})).toEqual(single);
    expect(bounds({index: 1})).toEqual(multiline);
  }
);

describe('top and bottom label placement', () => {
  const mapState = {latitude: 37, longitude: -122, zoom: 8};
  const interactionConfig = {tooltip: {enabled: false}, brush: {enabled: false, config: {size: 1}}};
  const labelConfig = (size: number, alignment: string, anchor = 'middle') => ({
    alignment,
    anchor,
    size,
    background: true
  });

  // Vertical screen extent [top, bottom] of a single-line label. Down is positive.
  function labelExtent(labels, datum: {index: number}) {
    labels.state = {
      getText: labels.props.getText,
      fontAtlasManager: {
        props: {fontSize: 64},
        atlas: {baselineOffset: 0},
        mapping: Object.fromEntries(
          labels.props.characterSet.map(char => [char, {advance: 32, anchorX: 16, height: 64}])
        )
      }
    };
    const [background] = labels.renderLayers();
    const {getBoundingRect, getPixelOffset, getSize, sizeScale, fontSize} = background.props;
    const [, top, , height] = getBoundingRect(datum);
    const [, dy] = typeof getPixelOffset === 'function' ? getPixelOffset(datum) : getPixelOffset;
    const scale = (getSize * sizeScale) / fontSize;
    return [dy + scale * top, dy + scale * (top + height)];
  }

  function pointLabel(size: number, alignment: string) {
    const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema(labelSnapshot(['A'], false));
    const layer = makeLabelLayer(dataset);
    layer.updateLayerVisConfig({radius: 0});
    Object.assign(layer.config.textLabel[0], labelConfig(size, alignment));
    const [, labels] = layer.renderLayer({
      data: layer.formatLayerData({[dataset.id]: dataset}, null),
      gpuFilter: dataset.gpuFilter,
      layerCallbacks: {},
      idx: 0,
      visible: true,
      interactionConfig,
      mapState
    });
    return labelExtent(labels, {index: 0});
  }

  // Row 0 is a point feature, row 1 a polygon labeled at its centroid.
  function renderGeojsonLabels(size: number, alignment: string, radius: number, anchor = 'middle') {
    const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'geometry', type: ALL_FIELD_TYPES.geojson},
        {name: 'label', type: ALL_FIELD_TYPES.string}
      ],
      rows: [
        [{type: 'Point', coordinates: [-122, 37]}, 'A'],
        [
          {
            type: 'Polygon',
            coordinates: [
              [
                [-122, 37],
                [-121, 37],
                [-121, 38],
                [-122, 37]
              ]
            ]
          },
          'A'
        ]
      ]
    });
    const layer = new GeoJsonLayer({
      id: 'shapes',
      dataId: dataset.id,
      columns: {geojson: {value: 'geometry', fieldIdx: 0}}
    });
    layer.updateLayerConfig({
      textLabel: [
        {...DEFAULT_TEXT_LABEL, field: dataset.fields[1], ...labelConfig(size, alignment, anchor)}
      ]
    });
    layer.updateLayerVisConfig({radius});
    const deckLayers = layer.renderLayer({
      data: layer.formatLayerData({[dataset.id]: dataset}, null),
      gpuFilter: dataset.gpuFilter,
      visible: true,
      interactionConfig,
      mapState
    });
    return deckLayers.find(deckLayer => deckLayer.id.startsWith('shapes-label-'));
  }

  function geojsonLabels(size: number, alignment: string, radius: number) {
    const labels = renderGeojsonLabels(size, alignment, radius);
    return {point: labelExtent(labels, {index: 0}), polygon: labelExtent(labels, {index: 1})};
  }

  // The GeoJSON panel stores `bottom` for "above" and `top` for "below".
  test.each([18, 36])(
    'Point and GeoJSON labels sit the same gap from the anchor (size %i)',
    size => {
      const height = (size * 2) / 3;
      const above = [-LABEL_FEATURE_GAP - height, -LABEL_FEATURE_GAP];
      const below = [LABEL_FEATURE_GAP, LABEL_FEATURE_GAP + height];
      expect(pointLabel(size, 'top')).toEqual(above);
      expect(pointLabel(size, 'bottom')).toEqual(below);
      expect(geojsonLabels(size, 'bottom', 0)).toEqual({point: above, polygon: above});
      expect(geojsonLabels(size, 'top', 0)).toEqual({point: below, polygon: below});
    }
  );

  test('GeoJSON labels clear the point radius but not polygon centroids', () => {
    const above = geojsonLabels(18, 'bottom', 20);
    const below = geojsonLabels(18, 'top', 20);
    const pointRadius = -above.point[1] - LABEL_FEATURE_GAP;
    expect(pointRadius).toBeGreaterThan(1);
    expect(-geojsonLabels(18, 'bottom', 40).point[1] - LABEL_FEATURE_GAP).toBeCloseTo(
      2 * pointRadius
    );
    // Top and bottom labels mirror each other around the point and never overlap it.
    expect(below.point[0]).toBeCloseTo(pointRadius + LABEL_FEATURE_GAP);
    expect(above.polygon[1]).toBe(-LABEL_FEATURE_GAP);
    expect(below.polygon[0]).toBe(LABEL_FEATURE_GAP);
    // A larger font grows the label outward without moving its inner edge.
    expect(geojsonLabels(36, 'bottom', 20).point[1]).toBeCloseTo(above.point[1]);
  });

  test.each(['start', 'end'])('GeoJSON %s labels keep their horizontal centroid anchor', anchor => {
    for (const alignment of ['center', 'bottom', 'top']) {
      const {getPixelOffset} = renderGeojsonLabels(18, alignment, 20, anchor).props;
      for (const index of [0, 1]) {
        const offset =
          typeof getPixelOffset === 'function' ? getPixelOffset({index}) : getPixelOffset;
        expect(offset[0]).toBe(0);
        if (alignment === 'center') expect(offset).toEqual([0, 0]);
      }
    }
  });
});

describe.each([
  [
    'IconLayer',
    () => {
      const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema({
        fields: [
          {name: 'latitude', type: ALL_FIELD_TYPES.real},
          {name: 'longitude', type: ALL_FIELD_TYPES.real},
          {name: 'icon', type: ALL_FIELD_TYPES.string},
          {name: 'label', type: ALL_FIELD_TYPES.string}
        ],
        rows: [
          [37, -122, 'car', 'A'],
          [38, -122, 'car', 'B\nC']
        ]
      });
      const layer = new IconLayer({
        dataId: dataset.id,
        columns: {
          lat: {value: 'latitude', fieldIdx: 0},
          lng: {value: 'longitude', fieldIdx: 1},
          icon: {value: 'icon', fieldIdx: 2}
        }
      });
      return {dataset, layer};
    }
  ],
  [
    'HexagonIdLayer',
    () => {
      const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema({
        fields: [
          {name: 'hex_id', type: ALL_FIELD_TYPES.h3},
          {name: 'label', type: ALL_FIELD_TYPES.string}
        ],
        rows: [
          ['8928308280fffff', 'A'],
          ['8928308280bffff', 'B\nC']
        ]
      });
      const layer = new HexagonIdLayer({
        dataId: dataset.id,
        columns: {hex_id: {value: 'hex_id', fieldIdx: 0}}
      });
      return {dataset, layer};
    }
  ]
] as const)('%s multi-line labels', (_, makeLayer) => {
  test.each([
    ['top', -1],
    ['bottom', 1]
  ] as const)('grow away from the feature when placed at %s', (alignment, direction) => {
    const {dataset, layer} = makeLayer();
    const field = dataset.fields.find(f => f.name === 'label') ?? null;
    layer.updateLayerConfig({
      textLabel: [{...DEFAULT_TEXT_LABEL, field, alignment, anchor: 'middle', size: 18}]
    });
    const data = layer.formatLayerData({[dataset.id]: dataset}, null);
    const [label] = layer.renderTextLabelLayer(
      {getPixelOffset: () => [0, direction * 16], updateTriggers: {}, sharedProps: {}},
      {data, mapState: {}, visible: true}
    );
    // The second label has one extra 12px line, which must not overlap the feature.
    expect(label.props.getPixelOffset({index: 0})).toEqual([0, direction * 16]);
    expect(label.props.getPixelOffset({index: 1})).toEqual([0, direction * 28]);
  });
});

test('multiline Arrow labels keep per-point offsets and skip empty lines', () => {
  const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema(
    labelSnapshot(['A', 'B\n\nC\n'], true)
  );
  const layer = makeLabelLayer(dataset);
  layer.config.textLabel[0].alignment = 'top';
  const data = layer.formatLayerData({[dataset.id]: dataset}, null);
  const [labels] = layer.renderTextLabelLayer(
    {
      getPixelOffset:
        () =>
        ({index}) =>
          [20 + index, -38 - index],
      updateTriggers: {},
      sharedProps: {}
    },
    {data, mapState: {}, visible: true}
  );
  expect(() => labels.validateProps()).not.toThrow();
  expect(labels.props.getPixelOffset({index: 0})).toEqual([20, -38]);
  expect(labels.props.getPixelOffset({index: 1})).toEqual([21, -51]);
});

test.each([false, true])(
  'reuses point label measurements on pan and zoom (Arrow: %s)',
  useArrow => {
    const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema(
      labelSnapshot(['A', 'B', 'C\nD'], useArrow)
    );
    dataset.filteredIndex = [1, 2];
    const layer = makeLabelLayer(dataset);
    layer.config.textLabel[0].alignment = 'top';
    const data = layer.formatLayerData({[dataset.id]: dataset}, null);
    const render = (latitude, zoom) =>
      layer.renderTextLabelLayer(
        {getPixelOffset: () => [0, -38], updateTriggers: {}, sharedProps: {}},
        {data, mapState: {latitude, zoom}, visible: true}
      )[0].props;
    const initial = render(37, 8);
    const read = useArrow
      ? jest.spyOn(initial.getText, 'get')
      : jest.spyOn(dataset.fields[2], 'valueAccessor');
    try {
      const moved = render(40, 10);
      expect(moved.updateTriggers.getPixelOffset).toEqual(initial.updateTriggers.getPixelOffset);
      expect(moved.getPixelOffset({index: 1})).toEqual([0, -38]);
      expect(moved.getPixelOffset({index: 2})).toEqual([0, -50]);
      expect(read).not.toHaveBeenCalled();
    } finally {
      read.mockRestore();
    }
  }
);

test('A pinned Point range reuses Arrow glyph positions, even with a label background', () => {
  const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema(
    labelSnapshot(['A', 'BC'], true)
  );
  const host = makeLabelLayer(dataset);
  host.config.textLabel[0].background = true;
  const data = host.formatLayerData({[dataset.id]: dataset}, null);
  const device = new NullDevice({});
  const manager = new LayerManager(device, {});
  const getRowClass = ({index}) => index;
  let positions: Float64Array;
  const render = (getRadius?: (row: {index: number}) => number) => {
    const [, labels] = host.renderLayerWithLegend({
      idx: 0,
      visible: true,
      data: getRadius ? {...data, getRadius} : data,
      dataset,
      gpuFilter: dataset.gpuFilter,
      layerCallbacks: {},
      mapState: {latitude: 0, longitude: 0, zoom: 8},
      interactionConfig: {brush: {enabled: false, config: {size: 1}}},
      legendHighlight: {layerId: host.id, classIndex: 0, getRowClass}
    });
    // Inspect the real glyph data before TextLayer needs a font atlas.
    const renderLabels = labels.renderLayers.bind(labels);
    labels.renderLayers = () => {
      positions = renderLabels()[0].props.data.attributes.getPosition.value;
      return [];
    };
    manager.setLayers([labels]);
    return {positions, offset: labels.props.getPixelOffset};
  };
  try {
    host.config.textLabel[0].anchor = 'start';
    const initial = render();
    expect(initial.positions.length).toBeGreaterThan(0);
    expect(render().positions).toBe(initial.positions);
    host.config.textLabel[0].anchor = 'end';
    expect(render().offset[0]).toBe(-initial.offset[0]);

    const radius = ({index}) => index + 1;
    const sized = render(radius);
    expect(render(radius).positions).toBe(sized.positions);
    expect(render(() => 2).offset({index: 0})).not.toEqual(sized.offset({index: 0}));
  } finally {
    manager.finalize();
    device.destroy();
  }
});

describe.each([false, true])('text label data refresh (Arrow: %s)', useArrow => {
  const readLabel = (rendered, index = 0) =>
    useArrow ? rendered.props.getText.get(index) : rendered.props.getText({index});

  test('legend focus dims point fills and hides labels of nonmatching rows', () => {
    const dataset = new KeplerTable({color: [0, 0, 0]}).updateSchema(
      labelSnapshot(['A', 'B'], useArrow)
    );
    const layer = makeLabelLayer(dataset);
    layer.updateLayerConfig({color: [20, 40, 60]});
    const data = layer.formatLayerData({[dataset.id]: dataset}, null);
    const [points, labels] = layer.renderLayerWithLegend({
      data,
      dataset,
      gpuFilter: dataset.gpuFilter,
      layerCallbacks: {},
      idx: 0,
      visible: true,
      interactionConfig: {brush: {enabled: false, config: {size: 1}}},
      mapState: {latitude: 0, longitude: 0, zoom: 8, width: 800, height: 600},
      legendHighlight: {layerId: layer.id, classIndex: 1, getRowClass: ({index}) => index}
    });
    expect(points.props.getFillColor({index: 0})).toEqual([20, 40, 60, 38]);
    expect(points.props.getFillColor({index: 1})).toEqual([20, 40, 60]);
    expect(labels.props.getSize({index: 0})).toBe(0);
    expect(labels.props.getBackgroundColor({index: 0})[3]).toBe(0);
    expect(labels.props.getSize({index: 1})).toBeGreaterThan(0);
  });

  test('updates same-container and same-row-count replacement labels and glyphs', async () => {
    const table = new KeplerTable({color: [0, 0, 0]}).updateSchema(labelSnapshot(['A'], useArrow));
    const layer = makeLabelLayer(table);
    const container = table.dataContainer;
    let data = layer.formatLayerData({[table.id]: table}, null);
    expect(readLabel(renderedTextLabel(layer, data))).toBe('A');

    await table.update(labelSnapshot(['B'], useArrow));
    expect(table.dataContainer).toBe(container);
    data = layer.formatLayerData({[table.id]: table}, data);
    expect(readLabel(renderedTextLabel(layer, data))).toBe('B');
    expect(renderedTextLabel(layer, data).props.characterSet).toEqual(['B']);

    table.updateSchema(labelSnapshot(['C'], useArrow));
    expect(table.dataContainer).not.toBe(container);
    layer.updateLayerConfig({textLabel: [{...DEFAULT_TEXT_LABEL, field: table.fields[2]}]});
    data = layer.formatLayerData({[table.id]: table}, data);
    expect(readLabel(renderedTextLabel(layer, data))).toBe('C');
    expect(renderedTextLabel(layer, data).props.characterSet).toEqual(['C']);
  });

  test.each([false, true])(
    'refreshes glyphs as filters narrow, empty, and clear (per-layer: %s)',
    perLayer => {
      const table = new KeplerTable({color: [0, 0, 0]}).updateSchema(
        labelSnapshot(['A', 'Ω'], useArrow)
      );
      const layer = makeLabelLayer(table);
      let data;
      for (const [indices, glyphs] of [
        [[0], ['A']],
        [[1], ['Ω']],
        [[], []],
        [
          [0, 1],
          ['A', 'Ω']
        ]
      ] as [number[], string[]][]) {
        if (perLayer) {
          table.filteredIndexByLayer = indices.length === 2 ? {} : {[layer.id]: indices};
        } else {
          table.filteredIndex = indices;
        }
        data = layer.formatLayerData({[table.id]: table}, data);
        expect(renderedTextLabel(layer, data).props.characterSet).toEqual(glyphs);
        if (useArrow) {
          expect(data.getFiltered({index: 0})).toBe(indices.includes(0) ? 1 : 0);
          expect(data.getFiltered({index: 1})).toBe(indices.includes(1) ? 1 : 0);
        } else {
          expect(data.data.map(row => row.index)).toEqual(indices);
        }
      }
      expect(readLabel(renderedTextLabel(layer, data), 1)).toBe('Ω');
    }
  );

  test('reuses text and glyph caches without rescanning on unrelated styling', () => {
    const table = new KeplerTable({color: [0, 0, 0]}).updateSchema(
      labelSnapshot(['A', 'Ω'], useArrow)
    );
    const layer = makeLabelLayer(table);
    const data = layer.formatLayerData({[table.id]: table}, null);
    const valueAccessor = jest.spyOn(table.fields[2], 'valueAccessor');
    layer.updateLayerVisConfig({opacity: 0.25});
    layer.updateLayerConfig({textLabel: [{...layer.config.textLabel[0], color: [0, 255, 0]}]});
    const unchanged = layer.formatLayerData({[table.id]: table}, data);
    const previous = renderedTextLabel(layer, data).props;
    const next = renderedTextLabel(layer, unchanged).props;
    expect(next.getText).toBe(previous.getText);
    expect(next.characterSet).toBe(previous.characterSet);
    expect(valueAccessor).not.toHaveBeenCalled();
    valueAccessor.mockRestore();
  });
});

test('changing timestamp display format rebuilds rendered labels without changing data', async () => {
  const table = await makeTable();
  const field = {...table.fields[2], displayFormat: 'YYYY'};
  const layer = makeLabelLayer(table, field);
  const data = layer.formatLayerData({[table.id]: table}, null);
  expect(renderedTextLabel(layer, data).props.getText({index: 0})).toBe('2021');
  layer.updateLayerConfig({
    textLabel: [{...DEFAULT_TEXT_LABEL, field: {...field, displayFormat: 'YYYY/MM'}}]
  });
  const updated = layer.formatLayerData({[table.id]: table}, data);
  expect(renderedTextLabel(layer, updated).props.data).toBe(
    renderedTextLabel(layer, data).props.data
  );
  expect(renderedTextLabel(layer, updated).props.getText({index: 0})).toBe('2021/01');
  expect(renderedTextLabel(layer, updated).props.characterSet).toContain('/');
});

test('collision labels preserve shared extensions without mutating another layer', async () => {
  const table = await makeTable();
  const field = table.fields[2];
  const layer = new PointLayer({id: 'point', dataId: table.id});
  layer.updateLayerConfig({
    textLabel: [{...DEFAULT_TEXT_LABEL, field, collisionEnabled: true}]
  });
  const extension = new DataFilterExtension();
  const extensions = Object.freeze([extension]);
  const [text] = layer.renderTextLabelLayer(
    {getPixelOffset: () => [0, 0], updateTriggers: {}, sharedProps: {extensions}},
    {
      data: {data: [], textLabels: [{getText: () => 'label', characterSet: ['l']}]},
      mapState: {},
      visible: true
    }
  );
  expect(extensions).toEqual([extension]);
  expect(text.props.extensions).toHaveLength(2);
  expect(text.props.extensions[0]).toBe(extension);
  expect(text.props.extensions[1].constructor.extensionName).toBe('CollisionFilterExtension');
});

describe.each([false, true])('point label rotation (Arrow: %s)', useArrow => {
  let priorMaxArrowBatches: number;
  beforeEach(() => {
    priorMaxArrowBatches = getApplicationConfig().maxArrowBatches;
    initApplicationConfig({maxArrowBatches: 2});
  });
  afterEach(() => initApplicationConfig({maxArrowBatches: priorMaxArrowBatches}));

  test('resolves angle fields per row and restores the default when cleared', () => {
    const base = labelSnapshot(['A', 'BC', 'D'], useArrow);
    const heading = vectorFromArray([12.5, -450, null]);
    const other = vectorFromArray([70, 30, 10], new Int32());
    const large = vectorFromArray([70n, 9007199254740993n, null], new Int64());
    const fields = [
      ...base.fields,
      {name: 'heading', type: ALL_FIELD_TYPES.real},
      {name: 'other', type: ALL_FIELD_TYPES.integer},
      {name: 'large', type: ALL_FIELD_TYPES.integer}
    ];
    const arrowTable = base.cols
      ? new Table<Record<string, any>>({
          ...Object.fromEntries(base.fields.map((field, index) => [field.name, base.cols![index]])),
          heading,
          other,
          large
        })
      : undefined;
    const chunks = arrowTable?.slice(0, 1).concat(arrowTable.slice(1));
    const table = new KeplerTable({color: [0, 0, 0]}).updateSchema(
      chunks
        ? {
            ...base,
            fields,
            cols: fields.map(field => chunks.getChild(field.name)),
            arrowTable: chunks
          }
        : {
            ...base,
            fields,
            rows: base.rows.map((row, index) => [
              ...row,
              heading.get(index),
              other.get(index),
              large.get(index)
            ])
          }
    );
    const layer = makeLabelLayer(table);
    const render = (angleField: string | null, oldData: object | null = null) => {
      layer.updateLayerConfig({textLabel: [{...layer.config.textLabel[0], angleField}]});
      const data = layer.formatLayerData({[table.id]: table}, oldData);
      const text = renderedTextLabel(
        layer,
        data,
        useArrow ? (layer as any).geoArrowVector : undefined
      );
      return {text, data};
    };

    const first = render('heading');
    const read = text => [0, 1, 2].map(index => text.props.getAngle({index}));
    expect(read(first.text)).toEqual([12.5, -90, 0]);
    const readBatches = text => {
      const batches = text.renderLayers();
      expect(batches).toHaveLength(2);
      return batches.flatMap(batch =>
        Array.from({length: batch.props.data.length}, (_, index) =>
          batch.props.getAngle(null, {index, data: batch.props.data})
        )
      );
    };
    if (useArrow) expect(readBatches(first.text)).toEqual([12.5, -90, 0]);

    const second = render('other', first.data);
    expect(read(second.text)).toEqual([70, 30, 10]);
    if (useArrow) expect(readBatches(second.text)).toEqual([70, 30, 10]);
    expect(second.text.props.updateTriggers.getAngle).not.toEqual(
      first.text.props.updateTriggers.getAngle
    );

    const last = render('large', second.data);
    expect(read(last.text)).toEqual([70, 33, 0]);
    if (useArrow) expect(readBatches(last.text)).toEqual([70, 33, 0]);

    const cleared = render(null, last.data);
    expect(cleared.text.props.getAngle).toBe(0);
    expect(cleared.text.props.updateTriggers.getAngle).toBeNull();
    expect(render('missing', cleared.data).text.props.getAngle).toBe(0);
    expect(render('label', cleared.data).text.props.getAngle).toBe(0);
  });
});

describe('latitude-stable point and icon sizing', () => {
  test.each([PointLayer, IconLayer])(
    '%p uses common radius on the flat map and metric radius on the globe',
    Layer => {
      const layer = new Layer({dataId: 'data'});
      const render = (enabled: boolean) =>
        layer.renderLayer({
          data: {data: [], getRadius: 1, textLabels: []},
          gpuFilter: {},
          mapState: {zoom: 14, latitude: 60, globe: {enabled}},
          interactionConfig: {brush: {config: {size: 0}}},
          visible: true
        })[0].props;
      expect(render(false).radiusUnits).toBe('common');
      expect(render(true).radiusUnits).toBe('meters');
    }
  );

  test('matches the equatorial size and keeps label offsets stable across latitudes', () => {
    const equator = {zoom: 14, latitude: 0, longitude: 0, globe: {enabled: false}};
    const north = {...equator, latitude: 60};
    const {radiusScale, radiusUnits} = getSymbolRadiusProps(2, false, equator);
    const label = {...DEFAULT_TEXT_LABEL, anchor: 'start'};
    const oldOffset = getTextOffsetByRadius(2, 20, equator)(label);
    const flatOffset = (mapState: typeof equator) =>
      getTextOffsetByRadius(radiusScale, 20, mapState, undefined, radiusUnits)(label);
    expect(radiusUnits).toBe('common');
    expect(flatOffset(equator)).toEqual(oldOffset);
    expect(flatOffset(north)).toEqual(oldOffset);
    expect(getTextOffsetByRadius(2, 20, north)(label)[0]).toBeGreaterThan(oldOffset[0]);
    expect(flatOffset({...north, zoom: 15})[0]).toBeGreaterThan(oldOffset[0]);
  });

  test.each([
    [true, false],
    [false, true]
  ])('preserves metric radius when fixed=%s or globe=%s', (fixed, globe) => {
    expect(getSymbolRadiusProps(3, fixed, {globe: {enabled: globe}})).toEqual({
      radiusScale: 3,
      radiusUnits: 'meters'
    });
  });
});

describe('explicit point and icon size units', () => {
  const north = {zoom: 6, latitude: 60, longitude: 0, globe: {enabled: false}};
  const render = (layer, mapState) =>
    layer.renderLayer({
      data: {data: [], getRadius: 1, textLabels: []},
      gpuFilter: {},
      mapState,
      interactionConfig: {brush: {config: {size: 0}}},
      visible: true
    })[0].props;

  describe.each([PointLayer, IconLayer])('%p', Layer => {
    test.each([
      ['pixels', false, 'pixels', 25],
      ['pixels', true, 'pixels', 25],
      ['meters', false, 'meters', 25],
      ['meters', true, 'meters', 25],
      ['common', false, 'common', 25 * equatorialUnitsPerMeter],
      ['common', true, 'meters', 25]
    ])('%s with globe=%s', (sizeUnits, globe, radiusUnits, radiusScale) => {
      const layer = new Layer({dataId: 'data'});
      layer.updateLayerVisConfig({radius: 25, sizeUnits});
      for (const zoom of [6, 17]) {
        const props = render(layer, {...north, zoom, globe: {enabled: globe}});
        expect(props.radiusUnits).toBe(radiusUnits);
        expect(props.radiusScale).toBeCloseTo(radiusScale, 10);
        // Explicit sizes are drawn as requested, without the default 500 px limit.
        expect(props.radiusMaxPixels ?? Infinity).toBeGreaterThan(500);
      }
    });

    test('takes the size from the field range instead of the radius', () => {
      const layer = new Layer({dataId: 'data'});
      layer.updateLayerConfig({sizeField: {name: 'size', type: 'real'} as any});
      layer.updateLayerVisConfig({radius: 25, sizeUnits: 'pixels'});
      expect(render(layer, north).radiusScale).toBe(1);
    });

    test('scales only pixel sizes with an image export', () => {
      const layer = new Layer({dataId: 'data'});
      const exported = {...north, zoom: north.zoom + 1, zoomOffset: 1};
      layer.updateLayerVisConfig({radius: 25, sizeUnits: 'pixels'});
      expect(render(layer, exported).radiusScale).toBe(50);
      layer.updateLayerVisConfig({sizeUnits: 'meters'});
      expect(render(layer, exported).radiusScale).toBe(25);
    });

    test('keeps the default sizing for auto, missing and unknown units', () => {
      const layer = new Layer({dataId: 'data'});
      expect(layer.config.visConfig.sizeUnits).toBe('auto');
      const {radiusUnits, radiusScale, radiusMaxPixels} = render(layer, north);
      expect([radiusUnits, radiusMaxPixels]).toEqual(['common', 500]);
      for (const sizeUnits of [undefined, 'feet']) {
        layer.updateLayerVisConfig({sizeUnits});
        expect(render(layer, north)).toMatchObject({radiusUnits, radiusScale, radiusMaxPixels});
      }
    });
  });

  test('offsets labels by the pixel radius at every zoom', () => {
    const label = {...DEFAULT_TEXT_LABEL, anchor: 'start'};
    const offset = (radius: number, zoom: number) =>
      getTextOffsetByRadius(1, radius, {...north, zoom}, undefined, 'pixels')(label)[0];
    expect(offset(30, 6) - offset(0, 6)).toBe(30);
    expect(offset(30, 12)).toBe(offset(30, 6));
  });
});
