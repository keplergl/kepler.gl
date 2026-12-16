// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {fireEvent, renderHook, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {DEFAULT_COLOR_RANGE, DEFAULT_COLOR_UI} from '@kepler.gl/constants';
import {LayerClasses} from '@kepler.gl/layers';
import type {ColorRange, Field} from '@kepler.gl/types';
import {getCategoricalColorScale, initCustomPaletteByCustomScale} from '@kepler.gl/utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import {useLayerColorLegends} from '../../common/color-legend';
import ColorRangeSelectorFactory from './color-range-selector';
import CustomPaletteFactory from './custom-palette';

const ColorRangeSelector = ColorRangeSelectorFactory(CustomPaletteFactory());

const spectrum = [
  '#000064',
  '#0000A5',
  '#0000E6',
  '#0021FF',
  '#0057FF',
  '#008CFF',
  '#00C2FF',
  '#00F8FF',
  '#2EFFD0',
  '#64FF9A',
  '#9AFF78',
  '#D0FF2E',
  '#FFF800',
  '#FFC200',
  '#FF8C00',
  '#FF5700',
  '#FF2100',
  '#E60000',
  '#A50000',
  '#640000'
];

function getSpectrumSwatch(container: HTMLElement) {
  return Array.from(container.querySelectorAll('.color-palette-outer')).find(swatch => {
    const colors = Array.from(swatch.querySelectorAll<HTMLElement>('.color-range-palette__block'));
    return (
      colors.length === 20 &&
      colors[0].style.backgroundColor === 'rgb(0, 0, 100)' &&
      colors[19].style.backgroundColor === 'rgb(100, 0, 0)'
    );
  });
}

test.each([
  {reversed: false, colorBlindSafe: false, expected: spectrum},
  {reversed: true, colorBlindSafe: false, expected: [...spectrum].reverse()},
  {reversed: false, colorBlindSafe: true, expected: null}
])(
  'offers the spectrum in the color picker: reversed=$reversed, colorBlindSafe=$colorBlindSafe',
  ({reversed, colorBlindSafe, expected}) => {
    const onSelectColorRange = jest.fn();
    const {container} = renderWithTheme(
      <ColorRangeSelector
        colorPaletteUI={{
          ...DEFAULT_COLOR_UI,
          colorRangeConfig: {
            ...DEFAULT_COLOR_UI.colorRangeConfig,
            type: 'diverging',
            steps: 20,
            reversed,
            colorBlindSafe
          }
        }}
        selectedColorRange={DEFAULT_COLOR_RANGE}
        onSelectColorRange={onSelectColorRange}
        setColorPaletteUI={jest.fn()}
      />
    );
    const swatch = getSpectrumSwatch(container);
    if (!expected) {
      expect(swatch).toBeUndefined();
    } else {
      expect(swatch).toBeDefined();
      fireEvent.click(swatch!);
      expect(onSelectColorRange.mock.lastCall[0].colors).toEqual(expected);
    }
  }
);

test.each([
  ['Custom Palette', 'custom'],
  ['Reversed', 'reversed'],
  ['Colorblind Safe', 'colorBlindSafe']
])('clicking the %s label toggles the switch in the same picker', async (label, key) => {
  const user = userEvent.setup();
  const firstChange = jest.fn();
  const secondChange = jest.fn();
  renderWithTheme(
    <IntlWrapper>
      <section aria-label="First palette">
        <ColorRangeSelector
          colorPaletteUI={DEFAULT_COLOR_UI}
          selectedColorRange={DEFAULT_COLOR_RANGE}
          onSelectColorRange={jest.fn()}
          setColorPaletteUI={firstChange}
        />
      </section>
      <section aria-label="Second palette">
        <ColorRangeSelector
          colorPaletteUI={DEFAULT_COLOR_UI}
          selectedColorRange={DEFAULT_COLOR_RANGE}
          onSelectColorRange={jest.fn()}
          setColorPaletteUI={secondChange}
        />
      </section>
    </IntlWrapper>
  );

  const secondPicker = within(screen.getByRole('region', {name: 'Second palette'}));
  await user.click(secondPicker.getByText(label, {exact: true}));
  expect(secondChange).toHaveBeenCalledWith({colorRangeConfig: {[key]: true}});
  expect(firstChange).not.toHaveBeenCalled();
  expect(secondPicker.getByRole('checkbox', {name: label})).toBeEnabled();
});

function renderLayerPalette(layer: InstanceType<typeof LayerClasses.point>) {
  function LayerPalette() {
    const [colorPaletteUI, setColorPaletteUI] = useState(layer.config.colorUI.colorRange);
    return (
      <ColorRangeSelector
        colorPaletteUI={colorPaletteUI}
        selectedColorRange={layer.config.visConfig.colorRange}
        setColorPaletteUI={patch => {
          layer.updateLayerColorUI('colorRange', patch);
          setColorPaletteUI(layer.config.colorUI.colorRange);
        }}
        onSelectColorRange={colorRange => layer.updateLayerVisConfig({colorRange})}
      />
    );
  }

  return renderWithTheme(
    <IntlWrapper>
      <LayerPalette />
    </IntlWrapper>
  );
}

test('pastes a palette into the editor and confirms it on a layer', async () => {
  const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
  const originalRange = layer.config.visConfig.colorRange;
  const user = userEvent.setup();
  renderLayerPalette(layer);
  await user.click(screen.getByText('Custom Palette', {exact: true}));

  const input = screen.getByRole('textbox', {name: 'Hex colors'});
  await user.click(input);
  await user.clear(input);
  await user.paste('#112233, aabbcc, #ff9900, #123abc, #445566, #778899');
  expect(layer.config.visConfig.colorRange).toBe(originalRange);
  await user.click(screen.getByRole('button', {name: 'Confirm'}));
  expect(layer.config.visConfig.colorRange.colors).toEqual([
    '#112233',
    '#AABBCC',
    '#FF9900',
    '#123ABC',
    '#445566',
    '#778899'
  ]);
});

test('recolors a grouped categorical palette from the layer color picker', async () => {
  const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
  const categories = ['a', 'b', 'c'];
  const field: Field = {
    name: 'category',
    displayName: 'category',
    type: 'string',
    fieldIdx: 0,
    format: '',
    valueAccessor: ({index}) => categories[index]
  };
  const originalRange: ColorRange = {
    type: 'customOrdinal',
    name: 'color.customPalette.customOrdinal.category',
    colors: ['#AA0000', '#00AA00', '#0000AA'],
    colorMap: [
      [['a', 'c'], '#AA0000'],
      [['b'], '#00AA00'],
      [null, '#0000AA']
    ]
  };
  layer.updateLayerConfig({
    colorScale: 'customOrdinal',
    colorDomain: categories,
    colorField: field
  });
  layer.updateLayerVisConfig({colorRange: originalRange});
  const user = userEvent.setup();
  renderLayerPalette(layer);
  await user.click(screen.getByText('Custom Palette', {exact: true}));

  const input = screen.getByRole('textbox', {name: 'Hex colors'});
  fireEvent.change(input, {target: {value: '#112233, #445566'}});
  expect(screen.getByRole('alert')).toHaveTextContent('Enter 3 colors');
  expect(screen.getByRole('button', {name: 'Confirm'})).toBeDisabled();
  expect(layer.config.visConfig.colorRange).toBe(originalRange);

  fireEvent.change(input, {target: {value: '#112233, #445566, #778899'}});
  await user.click(screen.getByRole('button', {name: 'Confirm'}));
  const {colorRange} = layer.config.visConfig;
  expect(colorRange).toMatchObject({
    type: 'customOrdinal',
    colors: ['#112233', '#445566', '#778899'],
    colorMap: [
      [['a', 'c'], '#112233'],
      [['b'], '#445566'],
      [null, '#778899']
    ]
  });
  const scale = getCategoricalColorScale(categories, colorRange);
  expect(categories.map(category => scale(category))).toEqual([
    [17, 34, 51],
    [68, 85, 102],
    [17, 34, 51]
  ]);
  const reopenedBreaks = initCustomPaletteByCustomScale({
    scale: 'customOrdinal',
    field,
    ordinalDomain: categories,
    range: colorRange,
    colorBreaks: null
  });
  expect(reopenedBreaks.colorMap).toEqual(colorRange.colorMap);
});

function openCategoricalPalette() {
  const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
  const categories = ['a', 'b', 'c'];
  const colors = ['#aa0000', '#00bb00', '#0000cc'];
  const colorRange: ColorRange = {
    name: 'color.customPalette.customOrdinal.category',
    type: 'customOrdinal',
    colors,
    colorMap: categories.map((category, index) => [category, colors[index]]),
    colorLegends: {'#aa0000': 'First'}
  };
  layer.updateLayerConfig({colorScale: 'customOrdinal', colorDomain: categories});
  layer.updateLayerVisConfig({colorRange});
  const {container} = renderLayerPalette(layer);
  fireEvent.click(screen.getByText('Custom Palette', {exact: true}));
  return {layer, categories, container};
}

test('deleting the second repeated swatch keeps the first category and its label', () => {
  const {layer, container} = openCategoricalPalette();
  fireEvent.change(screen.getByRole('textbox', {name: 'Hex colors'}), {
    target: {value: '#FF0000, #FF0000, #0000FF'}
  });
  fireEvent.click(container.querySelectorAll('.trashbin')[1]);
  fireEvent.click(screen.getByRole('button', {name: 'Confirm'}));

  expect(layer.config.visConfig.colorRange).toMatchObject({
    colors: ['#FF0000', '#0000FF'],
    colorMap: [
      ['a', '#FF0000'],
      ['c', '#0000FF']
    ],
    colorLegends: {'#FF0000': 'First'}
  });
});

test('editing another swatch keeps a lowercase categorical label on its legend row', () => {
  const {layer, categories, container} = openCategoricalPalette();
  const swatch = container.querySelector<HTMLInputElement>('#input-layer-label-1')!;
  fireEvent.change(swatch, {target: {value: '#123456'}});
  fireEvent.blur(swatch);
  fireEvent.click(screen.getByRole('button', {name: 'Confirm'}));

  const {result} = renderHook(() =>
    useLayerColorLegends(
      layer,
      'customOrdinal',
      categories,
      layer.config.visConfig.colorRange,
      false,
      'string',
      undefined,
      undefined
    )
  );
  expect(result.current.map(row => row.label)).toEqual(['First', 'b', 'c']);
});

test.each(['bulk input', 'individual swatches'])(
  'keeps both band labels through a two-step color swap in %s',
  async control => {
    const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
    const originalRange: ColorRange = {
      type: 'custom',
      colors: ['#AA0000', '#00AA00'],
      colorLegends: {'#AA0000': 'Low', '#00AA00': 'High'}
    };
    layer.updateLayerVisConfig({colorRange: originalRange});
    const user = userEvent.setup();
    const {container} = renderLayerPalette(layer);
    await user.click(screen.getByText('Custom Palette', {exact: true}));
    const confirm = screen.getByRole('button', {name: 'Confirm'});
    const edit = (index: number, bulkValue: string, swatchValue: string) => {
      if (control === 'bulk input') {
        fireEvent.change(screen.getByRole('textbox', {name: 'Hex colors'}), {
          target: {value: bulkValue}
        });
      } else {
        const swatch = container.querySelector<HTMLInputElement>(`#input-layer-label-${index}`)!;
        fireEvent.change(swatch, {target: {value: swatchValue}});
        fireEvent.blur(swatch);
      }
    };

    edit(0, '#00AA00, #00aa00', '#00AA00');
    expect(screen.getByRole('alert')).toHaveTextContent('distinct colors');
    expect(confirm).toBeDisabled();
    expect(layer.config.visConfig.colorRange).toBe(originalRange);

    edit(1, '#00AA00, #AA0000', '#AA0000');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(confirm);
    expect(layer.config.visConfig.colorRange).toMatchObject({
      colors: ['#00AA00', '#AA0000'],
      colorLegends: {'#00AA00': 'Low', '#AA0000': 'High'}
    });
  }
);
