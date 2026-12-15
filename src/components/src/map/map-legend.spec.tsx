// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {INITIAL_MAP_STATE, INITIAL_UI_STATE} from '@kepler.gl/reducers';
import {Layer, LayerClasses} from '@kepler.gl/layers';
import {Field, LayerOrder} from '@kepler.gl/types';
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
import {DraggableLegend} from './map-legend-panel';
import MapLegendFactory, {LayerLegendHeaderFactory} from './map-legend';

const LayerLegendHeader = LayerLegendHeaderFactory();
const MapLegend = MapLegendFactory(LayerLegendHeader, () => null);
const wrappers = ({children}: React.PropsWithChildren) => (
  <ThemeProvider theme={theme}>
    <IntlWrapper>{children}</IntlWrapper>
  </ThemeProvider>
);
const renderLegend = (component: React.ReactElement) => render(component, {wrapper: wrappers});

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

test.each([
  {anchorY: 'bottom', y: 30},
  {anchorY: 'top', y: 215}
] as const)('keeps a $anchorY-anchored legend within the resized map', ({anchorY, y}) => {
  const frameHeight = 58;
  const fullContentHeight = 480;
  const smallMapHeight = 285;
  const layers = Array.from(
    {length: 20},
    (_, i) =>
      new LayerClasses.point({
        id: String(i),
        dataId: 'points',
        label: 'Layer ' + (i + 1),
        isVisible: true,
        columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
      })
  );
  const mapControls = {
    ...INITIAL_UI_STATE.mapControls,
    mapLegend: {
      show: true,
      active: true,
      settings: {position: {anchorX: 'right' as const, anchorY, x: 10, y}, contentHeight: -1}
    }
  };
  const setMapControlSettings = jest.fn();
  const legend = (height: number) => (
    <DraggableLegend
      isSidePanelShown={false}
      mapControls={mapControls}
      mapState={{...INITIAL_MAP_STATE, width: 800, height}}
      setMapControlSettings={setMapControlSettings}
    >
      <MapControlPanel header="header.layerLegend">
        <MapLegend layers={layers} layerOrder={layers.map(item => item.id)} />
      </MapControlPanel>
    </DraggableLegend>
  );

  // JSDOM does not lay out the panel. Model its natural size and use the
  // production CSS to determine its rendered scroll area.
  const offsets = jest
    .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    .mockImplementation(function (this: HTMLElement) {
      if (this.matches('.map-control__panel-content')) {
        const maxHeight = parseFloat(getComputedStyle(this).maxHeight);
        return Math.min(fullContentHeight, Number.isNaN(maxHeight) ? Infinity : maxHeight);
      }
      if (this.matches('.draggable-legend')) {
        return (
          frameHeight + this.querySelector<HTMLElement>('.map-control__panel-content')!.offsetHeight
        );
      }
      return 0;
    });

  try {
    const {rerender} = renderLegend(legend(800));
    const header = screen.getByRole('button', {name: 'Move legend'});
    const panel = header.closest<HTMLElement>('.draggable-legend')!;
    const content = screen
      .getByText('Layer 20')
      .closest<HTMLElement>('.map-control__panel-content')!;
    expect(content.offsetHeight).toBe(fullContentHeight);

    rerender(legend(smallMapHeight));

    const top =
      anchorY === 'top'
        ? parseFloat(panel.style.top)
        : smallMapHeight - parseFloat(panel.style.bottom) - panel.offsetHeight;
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top + panel.offsetHeight).toBeLessThanOrEqual(smallMapHeight);
    expect(content).toHaveStyle({overflowY: 'auto'});
    expect(content.offsetHeight).toBeGreaterThan(0);
    expect(content.offsetHeight).toBeLessThan(fullContentHeight);
  } finally {
    offsets.mockRestore();
  }
});
