// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {WebMercatorViewport} from '@deck.gl/core';
import {DEFAULT_GLOBE_CONFIG} from '@kepler.gl/constants';
import {UIStateActions} from '@kepler.gl/actions';
import {INITIAL_MAP_STATE} from '@kepler.gl/reducers';
import {Layer, LayerClasses} from '@kepler.gl/layers';
import {Field, LayerOrder, MapLegendControlSettings} from '@kepler.gl/types';
import ColorLegendFactory, {
  LegendRowFactory,
  LegendColorDisplayFactory,
  LegendRowEditorFactory,
  ResetColorLabelFactory
} from '../common/color-legend';
import {LegendHighlightContext, useLegendHighlight} from './legend-highlight';
import {theme} from '@kepler.gl/styles';
import {ThemeProvider} from 'styled-components';
import {IntlWrapper} from 'test/helpers/component-jest-utils';

import MapControlPanelFactory from './map-control-panel';
import MapControlTooltipFactory from './map-control-tooltip';
import MapLegendPanelFactory, {DraggableLegend} from './map-legend-panel';
import MapLegendFactory, {
  LayerColorLegendFactory,
  LayerLegendContentFactory,
  LayerLegendHeaderFactory,
  LayerRadiusLegend,
  SingleColorLegendFactory
} from './map-legend';
import PanelHeaderActionFactory from '../side-panel/panel-header-action';

const LayerLegendHeader = LayerLegendHeaderFactory();
const MapLegend = MapLegendFactory(LayerLegendHeader, () => null);
const wrappers = ({children}: React.PropsWithChildren) => (
  <ThemeProvider theme={theme}>
    <IntlWrapper>{children}</IntlWrapper>
  </ThemeProvider>
);
const renderLegend = (component: React.ReactElement) => render(component, {wrapper: wrappers});

test.each([
  ['point', 'size', false, 'flat'],
  ['icon', 'size', false, 'flat'],
  ['geojson', 'radius', false, 'flat'],
  ['point', 'size', true, 'flat'],
  ['icon', 'size', true, 'flat'],
  ['point', 'size', false, 'globe'],
  ['point', 'size', false, 'host globe']
] as const)(
  '%s radius legend at 0° and 60° (%s, fixed=%s, view=%s)',
  (type, key, fixed, viewMode) => {
    const layer: Layer = new LayerClasses[type]({dataId: 'observations'});
    const channel = layer.getLegendVisualChannels()[key];
    layer.updateLayerConfig({
      [channel.field]: {name: 'quantity', type: 'real'},
      [channel.domain]: [0, 100],
      [channel.scale]: 'sqrt'
    });
    layer.updateLayerVisConfig({[channel.range]: [0, 100], fixedRadius: fixed});

    const camera = {
      ...INITIAL_MAP_STATE,
      zoom: 14,
      ...(viewMode === 'host globe' && {useMercatorSymbolSizing: false}),
      globe: {config: DEFAULT_GLOBE_CONFIG, enabled: viewMode === 'globe'}
    };
    const legend = (latitude: number) => (
      <LayerRadiusLegend
        layer={layer}
        visualChannel={channel}
        width={240}
        mapState={{...camera, latitude}}
      />
    );
    const view = renderLegend(legend(0));
    for (const latitude of [0, 60]) {
      view.rerender(legend(latitude));
      const circles = Array.from(view.container.querySelectorAll('svg circle'));
      const largest = Math.max(...circles.map(circle => Number(circle.getAttribute('r'))));
      const viewport = new WebMercatorViewport({
        ...camera,
        latitude: fixed || viewMode !== 'flat' ? latitude : 0
      });
      // The legend leaves one pixel of the outer radius for the circle's stroke.
      expect(largest + 1).toBeCloseTo(100 / viewport.metersPerPixel, 5);
    }
  }
);

test.each([
  ['point', 'size', 'pixels', () => 100],
  ['icon', 'size', 'pixels', () => 100],
  ['geojson', 'radius', 'pixels', () => 100],
  ['point', 'size', 'meters', viewport => 100 / viewport(60).metersPerPixel],
  ['point', 'size', 'common', viewport => 100 / viewport(0).metersPerPixel]
] as const)('%s radius legend by %s in %s', (type, key, sizeUnits, expected) => {
  const layer: Layer = new LayerClasses[type]({dataId: 'observations'});
  const channel = layer.getLegendVisualChannels()[key];
  layer.updateLayerConfig({
    [channel.field]: {name: 'quantity', type: 'real'},
    [channel.domain]: [0, 100],
    [channel.scale]: 'sqrt'
  });
  layer.updateLayerVisConfig({[channel.range]: [0, 100], sizeUnits});
  const camera = {...INITIAL_MAP_STATE, zoom: 15, latitude: 60};
  const {container} = renderLegend(
    <LayerRadiusLegend layer={layer} visualChannel={channel} width={240} mapState={camera} />
  );
  const circles = Array.from(container.querySelectorAll('svg circle'));
  const largest = Math.max(...circles.map(circle => Number(circle.getAttribute('r'))));
  const viewport = (latitude: number) => new WebMercatorViewport({...camera, latitude});
  // The legend leaves one pixel of the outer radius for the circle's stroke.
  expect(largest + 1).toBeCloseTo((expected as (v: typeof viewport) => number)(viewport), 5);
});

test.each([
  [
    'categories',
    {name: 'kind', type: 'string'},
    'customOrdinal',
    ['a', 'b', 'c'],
    {
      patterns: ['dots'],
      patternMap: [
        [['a', 'c'], 'dots'],
        [['b'], 'grid']
      ]
    },
    [
      ['dots', 'a, c'],
      ['grid', 'b'],
      ['horizontal', 'Other values']
    ]
  ],
  [
    'ranges',
    {name: 'value', type: 'real'},
    'quantize',
    [0, 10],
    {patterns: ['diagonal', 'vertical'], patternMap: null},
    [
      ['diagonal', '0 – 5'],
      ['vertical', '5 – 10'],
      ['horizontal', 'Other values']
    ]
  ]
])(
  'fill pattern legend lists a swatch per %s and one for other values',
  (_, field, scale, domain, range, expected) => {
    const layer: Layer = new LayerClasses.geojson({dataId: 'zones'});
    layer.updateLayerConfig({
      fillPatternField: field,
      fillPatternScale: scale,
      fillPatternDomain: domain
    } as any);
    layer.updateLayerVisConfig({
      filled: true,
      fillPattern: 'horizontal',
      fillPatternRange: range
    } as any);
    // Color and contour legends are not under test here.
    const LayerLegendContent = LayerLegendContentFactory(
      React.memo(() => null),
      () => null
    );
    const {container} = renderLegend(
      <LayerLegendContent
        layer={layer}
        containerW={240}
        actionIcons={{expanded: () => null, collapsed: () => null}}
      />
    );
    const rows = Array.from(container.querySelectorAll('.legend--pattern-row'));
    expect(
      rows.map(row => [
        row.querySelector('[data-pattern]')?.getAttribute('data-pattern'),
        row.textContent
      ])
    ).toEqual(expected);
    expect(screen.getByText(field.name)).toBeInTheDocument();

    // Without fill there is nothing to pattern.
    layer.updateLayerVisConfig({filled: false});
    const hidden = renderLegend(
      <LayerLegendContent
        layer={layer}
        containerW={240}
        actionIcons={{expanded: () => null, collapsed: () => null}}
      />
    );
    expect(hidden.container.querySelector('.legend--pattern-row')).toBeNull();
  }
);

const COLORS = ['#111111', '#222222', '#333333', '#444444'];

test.each([
  [
    'categories, with unpatterned values in the layer pattern',
    {name: 'kind', type: 'string'},
    {colorScale: 'ordinal', colorDomain: ['a', 'b', 'c', 'd']},
    COLORS,
    {fillPatternScale: 'customOrdinal', fillPatternDomain: ['a', 'b', 'c', 'd']},
    {
      patterns: ['dots'],
      patternMap: [
        [['a', 'c'], 'dots'],
        [['b'], 'grid']
      ]
    },
    ['dots', 'grid', 'dots', 'horizontal']
  ],
  [
    'color groups that share a pattern',
    {name: 'kind', type: 'string'},
    {
      colorScale: 'customOrdinal',
      colorDomain: ['a', 'b', 'c']
    },
    {
      colorMap: [
        [['a', 'b'], COLORS[0]],
        [['c'], COLORS[1]]
      ]
    },
    {fillPatternScale: 'customOrdinal', fillPatternDomain: ['a', 'b', 'c']},
    {
      patterns: ['dots'],
      patternMap: [
        [['a', 'b'], 'dots'],
        [['c'], 'grid']
      ]
    },
    ['dots', 'grid']
  ],
  [
    'ranges nested in pattern ranges',
    {name: 'value', type: 'real'},
    {colorScale: 'quantize', colorDomain: [0, 10]},
    COLORS,
    {fillPatternScale: 'quantize', fillPatternDomain: [0, 10]},
    {patterns: ['diagonal', 'vertical'], patternMap: null},
    ['diagonal', 'diagonal', 'vertical', 'vertical']
  ],
  [
    // Quantiles of [0, 5, 5, 5] give color classes [0, 3.75], [3.75, 5], [5, 5], [5, 5]
    // and pattern classes [0, 5], [5, 5]. A value of 5 takes the last class of each.
    'zero-width quantile classes, by the value they hold',
    {name: 'value', type: 'real'},
    {colorScale: 'quantile', colorDomain: [0, 5, 5, 5]},
    COLORS,
    {fillPatternScale: 'quantile', fillPatternDomain: [0, 5, 5, 5]},
    {patterns: ['diagonal', 'vertical'], patternMap: null},
    ['diagonal', 'diagonal', 'vertical', 'vertical']
  ]
] as const)(
  'one legend shows color and fill pattern by the same field: %s',
  (_, field, colorConfig, colors, patternConfig, patternRange, expected) => {
    const {container} = renderPatternedColorLegend({
      colorField: field,
      fillPatternField: field,
      colorConfig,
      colors,
      patternConfig,
      patternRange
    });
    // The pattern has no legend of its own, and the field is named once.
    expect(container.querySelector('.legend--pattern-row')).toBeNull();
    expect(screen.getAllByText(field.name)).toHaveLength(1);
    const swatches = Array.from(container.querySelectorAll('.legend-row-color'));
    expect(
      swatches.map(swatch => swatch.querySelector('[data-pattern]')?.getAttribute('data-pattern'))
    ).toEqual(expected);
  }
);

test('merged legend draws patterns in the class color, over a lighter fill when enabled', () => {
  const options = {
    colorField: {name: 'kind', type: 'string'},
    fillPatternField: {name: 'kind', type: 'string'},
    colorConfig: {colorScale: 'ordinal', colorDomain: ['a']},
    colors: ['#000000'],
    patternConfig: {fillPatternScale: 'ordinal', fillPatternDomain: ['a']},
    patternRange: {patterns: ['grid'], patternMap: null}
  };
  const swatch = (background: boolean) => {
    const {container, unmount} = renderPatternedColorLegend({...options, background});
    const row = container.querySelector('.legend-row-color') as HTMLElement;
    const result = {
      fill: row.style.backgroundColor,
      lines: row.querySelector('pattern line')?.getAttribute('stroke')
    };
    unmount();
    return result;
  };
  expect(swatch(false)).toEqual({fill: 'transparent', lines: '#000000'});
  // 60% of the way to white, as the layer draws the background on the map.
  expect(swatch(true)).toEqual({fill: 'rgb(153, 153, 153)', lines: '#000000'});
});

test.each([
  [
    'the fields differ',
    {name: 'value', type: 'real'},
    {name: 'other', type: 'real'},
    COLORS.slice(0, 2),
    [0, 10]
  ],
  [
    'a color range spans two patterns',
    {name: 'value', type: 'real'},
    {name: 'value', type: 'real'},
    COLORS.slice(0, 3),
    [0, 10]
  ],
  [
    'a color range spans two patterns, among large values',
    {name: 'value', type: 'real'},
    {name: 'value', type: 'real'},
    COLORS.slice(0, 3),
    [1e12, 1e12 + 300]
  ]
])(
  'color and fill pattern legends stay apart when %s',
  (_, colorField, patternField, colors, domain) => {
    const {container} = renderPatternedColorLegend({
      colorField,
      fillPatternField: patternField,
      colorConfig: {colorScale: 'quantize', colorDomain: domain},
      colors,
      patternConfig: {fillPatternScale: 'quantize', fillPatternDomain: domain},
      patternRange: {patterns: ['diagonal', 'vertical'], patternMap: null}
    });
    expect(
      Array.from(container.querySelectorAll('.legend--pattern-row [data-pattern]')).map(swatch =>
        swatch.getAttribute('data-pattern')
      )
    ).toEqual(['diagonal', 'vertical', 'horizontal']);
    expect(container.querySelectorAll('.legend-row-color')).toHaveLength(colors.length);
    expect(container.querySelector('.legend-row-color [data-pattern]')).toBeNull();
  }
);

function renderPatternedColorLegend({
  colorField,
  fillPatternField,
  colorConfig,
  colors,
  patternConfig,
  patternRange,
  background = false
}: {
  colorField: {name: string; type: string};
  fillPatternField: {name: string; type: string};
  colorConfig: Record<string, unknown>;
  colors: readonly string[] | {colorMap: unknown};
  patternConfig: Record<string, unknown>;
  patternRange: unknown;
  background?: boolean;
}) {
  const layer: Layer = new LayerClasses.geojson({dataId: 'zones'});
  layer.updateLayerConfig({colorField, fillPatternField, ...colorConfig, ...patternConfig} as any);
  const colorRange = Array.isArray(colors)
    ? {name: 'test', type: 'sequential', category: 'test', colors}
    : {
        name: 'test',
        type: 'custom',
        category: 'test',
        colors: (colors as any).colorMap.map(([, color]) => color),
        ...(colors as object)
      };
  layer.updateLayerVisConfig({
    filled: true,
    colorRange,
    fillPattern: 'horizontal',
    fillPatternRange: patternRange,
    fillPatternBackground: background
  } as any);
  const LegendRow = LegendRowFactory(
    LegendColorDisplayFactory(),
    LegendRowEditorFactory(),
    ResetColorLabelFactory()
  );
  const LayerColorLegend = LayerColorLegendFactory(
    ColorLegendFactory(LegendRow),
    SingleColorLegendFactory(LegendRow),
    PanelHeaderActionFactory()
  );
  const LayerLegendContent = LayerLegendContentFactory(LayerColorLegend, () => null);
  return renderLegend(
    <LayerLegendContent
      layer={layer}
      containerW={240}
      disableEdit
      actionIcons={{expanded: () => null, collapsed: () => null}}
    />
  );
}

const layer = {
  id: 'points',
  config: {label: 'Points', isVisible: true},
  isValidToSave: () => true
} as Layer;

const layerOrder = (isVisible: boolean): LayerOrder => [
  {
    id: 'outer',
    label: 'Outer',
    isVisible,
    isIncludedInLegend: true,
    layerOrder: [
      {
        id: 'inner',
        label: 'Inner',
        isVisible: true,
        isIncludedInLegend: true,
        layerOrder: [layer.id]
      }
    ]
  }
];

test('reflects a visible layer being moved into a hidden group without changing its setting', () => {
  const onToggleLayerVisibility = jest.fn();
  const legend = (order: LayerOrder) => (
    <MapLegend
      layers={[layer]}
      layerOrder={order}
      onToggleLayerVisibility={onToggleLayerVisibility}
    />
  );
  const view = renderLegend(legend([layer.id]));
  fireEvent.click(view.container.querySelector('.data-ex-icons-eyeseen') as SVGElement);
  expect(onToggleLayerVisibility).toHaveBeenCalledWith(layer);

  view.rerender(legend(layerOrder(false)));
  const hidden = screen.getByRole('button', {name: 'Show the layer group first', pressed: false});
  expect(hidden).toBeDisabled();
  fireEvent.click(hidden);
  expect(onToggleLayerVisibility).toHaveBeenCalledTimes(1);
  expect(layer.config.isVisible).toBe(true);
});

test('disables both split visibility controls while an ancestor is hidden', () => {
  const onMapToggleLayer = jest.fn();
  renderLegend(
    <MapLegend
      layers={[layer]}
      layerOrder={layerOrder(false)}
      isSplit
      splitMaps={[{layers: {[layer.id]: true}}, {layers: {[layer.id]: false}}]}
      onMapToggleLayer={onMapToggleLayer}
    />
  );

  const controls = screen.getAllByRole('button', {
    name: 'Show the layer group first',
    pressed: false
  });
  expect(controls).toHaveLength(2);
  controls.forEach(control => {
    expect(control).toBeDisabled();
    fireEvent.click(control);
  });
  expect(onMapToggleLayer).not.toHaveBeenCalled();
});

test.each([false, true])(
  'a visible-only legend includes a grouped layer only when its ancestors are visible (%s)',
  isVisible => {
    renderLegend(
      <MapLegend layers={[layer]} layerOrder={layerOrder(isVisible)} hideInvisibleLayers />
    );
    expect(Boolean(screen.queryByText('Points'))).toBe(isVisible);
  }
);

test('standalone ungrouped eyes toggle the layer or the selected split map without an IntlProvider', () => {
  const onToggleLayerVisibility = jest.fn();
  const onMapToggleLayer = jest.fn();
  const view = render(
    <LayerLegendHeader layer={layer} onToggleLayerVisibility={onToggleLayerVisibility} />
  );
  const clickEye = (icon: string) =>
    fireEvent.click(view.container.querySelector(icon) as SVGElement);
  expect(view.queryByRole('button')).toBeNull();
  clickEye('.data-ex-icons-eyeseen');
  expect(onToggleLayerVisibility).toHaveBeenCalledWith(layer);

  view.rerender(
    <LayerLegendHeader
      layer={layer}
      isSplit
      splitMaps={[{layers: {[layer.id]: false}}, {layers: {[layer.id]: true}}]}
      onMapToggleLayer={onMapToggleLayer}
    />
  );
  clickEye('.data-ex-icons-eyeunseen');
  clickEye('.data-ex-icons-eyeseen');
  expect(onMapToggleLayer.mock.calls).toEqual([
    [0, layer.id],
    [1, layer.id]
  ]);
});

test.each([false, true])('a read-only legend has no visibility eyes (split=%s)', isSplit => {
  const legend = (disableEdit: boolean) => (
    <MapLegend
      layers={[layer]}
      disableEdit={disableEdit}
      onToggleLayerVisibility={jest.fn()}
      isSplit={isSplit}
      splitMaps={isSplit ? [{layers: {[layer.id]: true}}, {layers: {[layer.id]: true}}] : []}
      onMapToggleLayer={jest.fn()}
    />
  );
  const view = renderLegend(legend(false));
  const eyes = () => view.container.querySelectorAll('.data-ex-icons-eyeseen');
  expect(eyes()).toHaveLength(isSplit ? 2 : 1);
  view.rerender(legend(true));
  expect(eyes()).toHaveLength(0);
  expect(screen.getByText('Points')).toBeInTheDocument();
});

test('a replacement layer header knows when the legend is read-only', () => {
  const HostLegend = MapLegendFactory(
    ({disableEdit}) => <span>{disableEdit ? 'viewer controls' : 'editor controls'}</span>,
    () => null
  );
  const view = renderLegend(<HostLegend layers={[layer]} />);
  expect(screen.getByText('editor controls')).toBeInTheDocument();
  view.rerender(<HostLegend layers={[layer]} disableEdit />);
  expect(screen.getByText('viewer controls')).toBeInTheDocument();
});

const ColorLegend = ColorLegendFactory(
  LegendRowFactory(LegendColorDisplayFactory(), LegendRowEditorFactory(), ResetColorLabelFactory())
);

const points = new LayerClasses.point({id: 'points', dataId: 'points'});

function rangeLegend(
  values: unknown[],
  props: Pick<
    React.ComponentProps<typeof ColorLegend>,
    'domain' | 'range' | 'scaleType' | 'fieldType'
  >
) {
  const field = {valueAccessor: ({index}) => values[index]} as Field;
  return function Legend({enabled = true}: {enabled?: boolean}) {
    const highlight = useLegendHighlight();
    const item = highlight.active;
    return (
      <LegendHighlightContext.Provider value={enabled ? highlight : undefined}>
        <ColorLegend
          {...props}
          layer={points}
          labelFormat={String}
          colorField={field}
          disableEdit
        />
        <output>
          {item
            ? values.filter((_, index) => item.getRowClass({index}) === item.classIndex).join(',')
            : 'clear'}
        </output>
      </LegendHighlightContext.Provider>
    );
  };
}

test('previews the actual range, pins on click, restores the pin on leave and clears on a second click or Escape', () => {
  const Legend = rangeLegend([4, 5, '4', null, NaN], {
    scaleType: 'quantize',
    fieldType: 'integer',
    domain: [0, 10],
    range: {colors: ['#ff0000', '#ff0000'], colorLegends: {'#ff0000': 'Low'}}
  });
  const view = renderLegend(<Legend enabled />);
  const low = screen.getByRole('button', {name: 'Low'});
  const high = screen.getByRole('button', {name: '5 to 10'});
  const current = () => screen.getByRole('status').textContent;
  const currentSwatch = () => screen.queryByRole('button', {current: true});
  fireEvent.mouseEnter(low);
  expect(current()).toBe('4');
  expect(currentSwatch()).toBe(low);
  fireEvent.click(low);
  fireEvent.mouseLeave(low);
  expect(low).toHaveAttribute('aria-pressed', 'true');
  fireEvent.mouseEnter(high);
  expect(current()).toBe('5');
  expect(currentSwatch()).toBe(high);
  expect(low).toHaveAttribute('aria-pressed', 'true');
  fireEvent.mouseLeave(high);
  expect(current()).toBe('4');
  expect(currentSwatch()).toBe(low);
  fireEvent.click(low);
  expect(current()).toBe('clear');
  expect(currentSwatch()).toBeNull();

  // Leaving a hovered row and blurring a focused swatch are independent.
  fireEvent.focus(high);
  fireEvent.mouseEnter(low);
  fireEvent.mouseLeave(low);
  expect(current()).toBe('5');
  expect(currentSwatch()).toBe(high);
  fireEvent.mouseEnter(low);
  fireEvent.blur(high);
  expect(current()).toBe('4');
  expect(currentSwatch()).toBe(low);
  fireEvent.focus(high);
  fireEvent.mouseLeave(low);
  expect(current()).toBe('5');
  fireEvent.click(high);
  fireEvent.keyDown(document, {key: 'Escape'});
  expect(current()).toBe('clear');
  expect(currentSwatch()).toBeNull();
  fireEvent.click(low);
  view.rerender(<Legend enabled={false} />);
  expect(current()).toBe('clear');
  expect(screen.queryByRole('button')).toBeNull();
});

test('ordinal categories match by value even when swatches share a color', () => {
  const Legend = rangeLegend(['A', 'B', 'other', null], {
    fieldType: 'string',
    scaleType: 'ordinal',
    domain: ['A', 'B'],
    range: {colors: ['#123456', '#123456']}
  });
  renderLegend(<Legend />);
  const a = screen.getByRole('button', {name: 'A'});
  const b = screen.getByRole('button', {name: 'B'});
  const matches = () => screen.getByRole('status').textContent;
  fireEvent.click(a);
  expect(matches()).toBe('A');
  fireEvent.mouseEnter(b);
  expect(matches()).toBe('B');
  fireEvent.mouseLeave(b);
  expect(matches()).toBe('A');
  fireEvent.click(a);
  expect(matches()).toBe('clear');
});

test('a renamed category group matches its members and label-only overrides stay passive', () => {
  const domain = ['a', 'b', 'c'];
  const range = {
    colors: ['#123456', '#abcdef'],
    colorMap: [
      [['a', 'c'], '#123456'],
      ['b', '#abcdef']
    ],
    colorLegends: {'#123456': 'Group', '#ffffff': 'Note'}
  } as NonNullable<React.ComponentProps<typeof ColorLegend>['range']>;
  const Legend = rangeLegend(domain, {
    fieldType: 'string',
    scaleType: 'customOrdinal',
    domain,
    range
  });
  renderLegend(<Legend />);
  fireEvent.click(screen.getByRole('button', {name: 'Group'}));
  expect(screen.getByRole('status').textContent).toBe('a,c');
  expect(screen.queryByRole('button', {name: 'Note'})).toBeNull();
});

const MapControlPanel = MapControlPanelFactory();

test('the legend button leaves Draw on Map on', () => {
  const MapLegendPanel: React.FC<any> = MapLegendPanelFactory(
    MapControlTooltipFactory(),
    MapControlPanel,
    MapLegend
  );
  const onToggleMapControl = jest.fn();
  const {container} = renderLegend(
    <MapLegendPanel
      layers={[]}
      mapControls={{
        mapLegend: {show: true, active: false},
        mapDraw: {show: true, active: true}
      }}
      onToggleMapControl={onToggleMapControl}
    />
  );
  fireEvent.click(container.querySelector('.show-legend') as Element);
  expect(onToggleMapControl.mock.calls).toEqual([['mapLegend']]);
});

describe('floating legend bounds', () => {
  const frameHeight = 58;
  const fullContentHeight = 480;
  const smallMapHeight = 285;
  const layers = Array.from(
    {length: 20},
    (_, i) =>
      new LayerClasses.point({
        id: String(i),
        dataId: 'points',
        label: `Layer ${i + 1}`,
        isVisible: true,
        columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
      })
  );

  // JSDOM has no layout. Supply the natural sizes and apply the component's CSS height cap.
  beforeEach(() => {
    jest
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (this.matches('.map-control__panel-content')) {
          return Math.min(fullContentHeight, parseFloat(getComputedStyle(this).maxHeight));
        }
        return this.matches('.draggable-legend')
          ? frameHeight +
              this.querySelector<HTMLElement>('.map-control__panel-content')!.offsetHeight
          : 0;
      });
  });
  afterEach(() => jest.restoreAllMocks());

  function setup(anchorY: 'top' | 'bottom', y: number) {
    function Legend({height}: {height: number}) {
      const [settings, setSettings] = React.useState<MapLegendControlSettings>({
        position: {anchorX: 'right', anchorY, x: 10, y},
        contentHeight: -1
      });
      return (
        <div className="kepler-gl">
          <DraggableLegend
            isSidePanelShown={false}
            mapControls={{mapLegend: {show: true, active: true, settings}}}
            mapState={{...INITIAL_MAP_STATE, width: 800, height}}
            setMapControlSettings={(id, patch) => {
              setSettings(previous => ({...previous, ...patch}));
              return UIStateActions.setMapControlSettings(id, patch);
            }}
          >
            <MapControlPanel header="header.layerLegend">
              <MapLegend layers={layers} layerOrder={layers.map(item => item.id)} />
            </MapControlPanel>
          </DraggableLegend>
        </div>
      );
    }

    const {rerender} = renderLegend(<Legend height={800} />);
    const header = screen.getByRole('button', {name: 'Move legend'});
    const panel = header.closest<HTMLElement>('.draggable-legend')!;
    const content = screen
      .getByText('Layer 20')
      .closest<HTMLElement>('.map-control__panel-content')!;
    expect(content.offsetHeight).toBe(fullContentHeight);
    rerender(<Legend height={smallMapHeight} />);
    const top = () =>
      panel.style.top
        ? parseFloat(panel.style.top)
        : smallMapHeight - parseFloat(panel.style.bottom) - panel.offsetHeight;
    return {header, panel, content, top};
  }

  test.each([
    {anchorY: 'bottom', y: 30},
    {anchorY: 'top', y: 215}
  ] as const)('keeps a $anchorY-anchored legend within the resized map', ({anchorY, y}) => {
    const {panel, content, top} = setup(anchorY, y);
    expect(top()).toBeGreaterThanOrEqual(0);
    expect(top() + panel.offsetHeight).toBeLessThanOrEqual(smallMapHeight);
    expect(content).toHaveStyle({overflowY: 'auto'});
    expect(content.offsetHeight).toBeGreaterThan(0);
    expect(content.offsetHeight).toBeLessThan(fullContentHeight);
  });

  test('picking up and dropping a capped legend preserves its size and header position', async () => {
    const {header, panel, top} = setup('top', 215);
    const bounds = {
      ...panel.getBoundingClientRect(),
      right: 800,
      width: 800,
      bottom: smallMapHeight,
      height: smallMapHeight
    };
    panel.closest<HTMLElement>('.kepler-gl')!.getBoundingClientRect = () => bounds;
    panel.getBoundingClientRect = () => ({
      ...bounds,
      top: top(),
      y: top(),
      bottom: top() + panel.offsetHeight,
      height: panel.offsetHeight
    });
    const before = {top: top(), height: panel.offsetHeight};
    header.focus();
    fireEvent.keyDown(header, {code: 'Space'});
    await waitFor(() => expect(header).toHaveAttribute('aria-pressed', 'true'));
    expect(panel.getBoundingClientRect()).toMatchObject(before);
    fireEvent.keyDown(document, {code: 'Space'});
    await waitFor(() => expect(header).not.toHaveAttribute('aria-pressed', 'true'));
    expect(panel.getBoundingClientRect()).toMatchObject(before);
  });
});
