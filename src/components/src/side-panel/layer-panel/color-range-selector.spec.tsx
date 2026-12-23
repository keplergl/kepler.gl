// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useState} from 'react';
import {act, fireEvent, renderHook, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {DEFAULT_COLOR_RANGE, DEFAULT_COLOR_UI, KEPLER_COLOR_PALETTES} from '@kepler.gl/constants';
import {LayerClasses} from '@kepler.gl/layers';
import type {ColorRange, Field} from '@kepler.gl/types';
import {getCategoricalColorScale, initCustomPaletteByCustomScale} from '@kepler.gl/utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import {useLayerColorLegends} from '../../common/color-legend';
import ColorRangeSelectorFactory, {
  ColorPaletteItemProps,
  ColorRangeSelectorProps
} from './color-range-selector';
import CustomPaletteFactory, {
  CustomPaletteProps,
  CustomPaletteSaveButtonProps
} from './custom-palette';
import ColorSelectorFactory from './color-selector';
import {LayerColorRangeSelectorFactory} from './layer-color-selector';
import {KeplerTable} from '@kepler.gl/table';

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

test('reopens a named categorical palette without reassigning its groups or labels', () => {
  const range: ColorRange = {
    name: 'Named categories',
    type: 'customOrdinal',
    colors: ['#AA0000', '#00AA00'],
    colorMap: [
      [['a', 'c'], '#AA0000'],
      ['b', '#00AA00']
    ],
    colorLegends: {'#AA0000': 'Group 1'}
  };
  const reopened = initCustomPaletteByCustomScale({
    scale: 'customOrdinal',
    field: {name: 'category'} as Field,
    ordinalDomain: ['a', 'b', 'c'],
    range,
    colorBreaks: null
  });
  expect(reopened).toMatchObject(range);
});

test('reversing a reopened named palette keeps its name and groups', () => {
  const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
  const reopened = initCustomPaletteByCustomScale({
    scale: 'customOrdinal',
    field: {name: 'category'} as Field,
    ordinalDomain: ['a', 'b', 'c'],
    range: {
      name: 'Named categories',
      type: 'customOrdinal',
      category: 'Uber',
      colors: ['#AA0000', '#00AA00'],
      colorMap: [
        [['a', 'c'], '#AA0000'],
        ['b', '#00AA00']
      ]
    },
    colorBreaks: null
  });
  layer.updateLayerVisConfig({colorRange: reopened});
  layer.updateLayerColorUI('colorRange', {colorRangeConfig: {reversed: true}});
  expect(layer.config.visConfig.colorRange).toMatchObject({
    name: 'Named categories',
    colors: ['#00AA00', '#AA0000'],
    colorMap: [
      [['a', 'c'], '#00AA00'],
      ['b', '#AA0000']
    ]
  });
});

test.each([
  {case: 'rebuilds for unrelated categories', ordinalDomain: ['x', 'y'], reused: false},
  {case: 'keeps for partly matching categories', ordinalDomain: ['2', 'y'], reused: true},
  {case: 'keeps for numeric categories', ordinalDomain: [2, 3], reused: true},
  {case: 'keeps for an empty domain', ordinalDomain: [], reused: true}
])('named categorical mapping $case', ({ordinalDomain, reused}) => {
  const range: ColorRange = {
    name: 'Named categories',
    type: 'customOrdinal',
    colors: ['#AA0000', '#00AA00'],
    colorMap: [
      [['1', '2'], '#AA0000'],
      [null, '#00AA00']
    ]
  };
  const reopened = initCustomPaletteByCustomScale({
    scale: 'customOrdinal',
    field: {name: 'other'} as Field,
    ordinalDomain: ordinalDomain as string[],
    range,
    colorBreaks: null
  });
  if (reused) {
    expect(reopened.colorMap).toEqual(range.colorMap);
  } else {
    expect(reopened).toMatchObject({
      name: 'color.customPalette.customOrdinal.other',
      colorMap: [
        ['x', '#AA0000'],
        ['y', '#00AA00']
      ]
    });
  }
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

// JSDOM has no IntersectionObserver, which the category dropdown uses to load more options
const originalIntersectionObserver = window.IntersectionObserver;

beforeEach(() => {
  window.IntersectionObserver = class {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
  } as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  window.IntersectionObserver = originalIntersectionObserver;
});

test('assigns categories to a color in the layer color dropdown palette editor', async () => {
  const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
  const dataset = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]});
  layer.updateLayerConfig({colorScale: 'customOrdinal', colorDomain: ['a', 'b', 'c']});
  layer.updateLayerVisConfig({
    colorRange: {
      name: 'color.customPalette.customOrdinal.category',
      type: 'customOrdinal',
      colors: ['#AA0000', '#00BB00'],
      colorMap: [
        ['a', '#AA0000'],
        ['b', '#00BB00']
      ]
    }
  });
  layer.updateLayerColorUI('colorRange', {showDropdown: 0});
  const LayerPicker = LayerColorRangeSelectorFactory(
    ColorSelectorFactory(ColorRangeSelector, () => null)
  );
  function LayerPalette() {
    const [, setRevision] = useState(0);
    return (
      <LayerPicker
        layer={layer}
        dataset={dataset}
        setLayerVisualChannelConfig={jest.fn()}
        onChange={config => layer.updateLayerVisConfig(config)}
        setColorUI={(prop, patch) => {
          layer.updateLayerColorUI(prop, patch);
          setRevision(revision => revision + 1);
        }}
      />
    );
  }
  const user = userEvent.setup();
  renderWithTheme(
    <IntlWrapper>
      <LayerPalette />
    </IntlWrapper>
  );
  await user.click(screen.getByText('Custom Palette', {exact: true}));

  await user.click(screen.getByText('b', {exact: true}));
  await user.click(screen.getByRole('button', {name: 'Select the Rest'}));
  await user.click(screen.getByRole('button', {name: 'Add Step'}));
  expect(screen.getByText('Add Value', {exact: true})).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Confirm'}));

  const {colorRange} = layer.config.visConfig;
  expect(colorRange.colors).toHaveLength(3);
  const scale = getCategoricalColorScale(['a', 'b', 'c'], colorRange);
  expect(['a', 'b', 'c'].map(category => scale(category))).toEqual([
    [170, 0, 0],
    [0, 187, 0],
    [0, 187, 0]
  ]);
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

test('host palette groups render through an injected item with layer context', async () => {
  const palette = {...KEPLER_COLOR_PALETTES[0], name: 'Workspace palette'};
  const layer = new LayerClasses.point({id: 'points', dataId: 'points'});
  const dataset = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]});
  layer.updateLayerColorUI('colorRange', {showDropdown: 0});
  const applyRange = jest.fn();
  const updateChannel = jest.fn();
  const refresh = jest.fn();
  const itemContext = jest.fn();
  const Item = (props: ColorPaletteItemProps) => {
    if (props.colorPalette.name !== palette.name) return null;
    return (
      <button
        onClick={event => {
          itemContext(
            props.rangeProps,
            props.setLayerVisualChannelConfig,
            props.refreshAdditionalColorPaletteGroups
          );
          props.onSelect(props.colorPalette, event);
        }}
      >
        {props.colorPalette.name}
      </button>
    );
  };
  const GroupSelector = ColorRangeSelectorFactory(CustomPaletteFactory(), Item);
  function InjectedSelector(props: ColorRangeSelectorProps) {
    const [isGroupOpen, setOpen] = useState(false);
    return (
      <GroupSelector
        {...props}
        additionalColorPaletteGroups={[
          {
            id: 'workspace',
            title: 'Workspace palettes',
            colorPalettes: [palette],
            isGroupOpen,
            onToggleGroupOpen: () => setOpen(open => !open),
            secondaryTitleAction: <button>Manage</button>
          }
        ]}
        refreshAdditionalColorPaletteGroups={refresh}
      />
    );
  }
  const LayerPicker = LayerColorRangeSelectorFactory(
    ColorSelectorFactory(InjectedSelector, () => null)
  );
  renderWithTheme(
    <IntlWrapper>
      <LayerPicker
        {...{
          layer,
          dataset,
          setLayerVisualChannelConfig: updateChannel,
          onChange: applyRange,
          setColorUI: jest.fn()
        }}
      />
    </IntlWrapper>
  );
  const group = screen.getByRole('button', {name: 'Workspace palettes'});
  expect(group).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('button', {name: palette.name})).not.toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'Manage'})).toBeInTheDocument();
  await userEvent.click(group);
  expect(group).toHaveAttribute('aria-expanded', 'true');
  await userEvent.click(screen.getByRole('button', {name: palette.name}));
  expect(itemContext).toHaveBeenCalledWith(
    {layer, dataset, channel: expect.objectContaining({key: 'color', range: 'colorRange'})},
    updateChannel,
    refresh
  );
  expect(applyRange).toHaveBeenCalledWith({
    colorRange: expect.objectContaining({name: palette.name})
  });
  await userEvent.click(group);
  expect(screen.queryByRole('button', {name: palette.name})).not.toBeInTheDocument();
});

test('a host editor can add content and defer applying the range until its custom save completes', async () => {
  let finishSave!: () => void;
  const save = new Promise<void>(resolve => {
    finishSave = resolve;
  });
  const onSelect = jest.fn();
  const setUI = jest.fn();
  const refresh = jest.fn();
  const CustomPalette = CustomPaletteFactory();
  const customUI = {
    ...DEFAULT_COLOR_UI,
    customPalette: DEFAULT_COLOR_RANGE,
    colorRangeConfig: {...DEFAULT_COLOR_UI.colorRangeConfig, custom: true}
  };
  const SaveButton = ({onClick, disabled}: CustomPaletteSaveButtonProps) => (
    <button onClick={onClick} disabled={disabled}>
      Save and apply
    </button>
  );
  const editorContext = jest.fn();
  const Editor = (props: CustomPaletteProps) => (
    <CustomPalette
      {...props}
      SaveButton={SaveButton}
      onApply={async event => {
        editorContext(
          props.colorPaletteUI,
          props.selectedColorRange,
          props.refreshAdditionalColorPaletteGroups
        );
        await save;
        props.onApply(event);
      }}
    >
      <div>Workspace save settings</div>
    </CustomPalette>
  );
  const Selector = ColorRangeSelectorFactory(Editor);
  renderWithTheme(
    <IntlWrapper>
      <Selector
        {...{
          colorPaletteUI: customUI,
          selectedColorRange: DEFAULT_COLOR_RANGE,
          onSelectColorRange: onSelect,
          setColorPaletteUI: setUI,
          refreshAdditionalColorPaletteGroups: refresh
        }}
      />
    </IntlWrapper>
  );
  expect(screen.getByText('Workspace save settings')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', {name: 'Save and apply'}));
  expect(editorContext).toHaveBeenCalledWith(customUI, DEFAULT_COLOR_RANGE, refresh);
  expect(onSelect).not.toHaveBeenCalled();
  expect(setUI).not.toHaveBeenCalled();
  await act(async () => finishSave());
  expect(setUI).toHaveBeenCalledWith({showSketcher: false, colorRangeConfig: {custom: false}});
  expect(onSelect).toHaveBeenCalledWith(customUI.customPalette, expect.anything());
});
