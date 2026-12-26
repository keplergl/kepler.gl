// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {appInjector} from '@kepler.gl/components';
import {DEFAULT_COLOR_UI, KEPLER_COLOR_PALETTES, SCALE_TYPES} from '@kepler.gl/constants';
import {KeplerGlLayers} from '@kepler.gl/layers';
import {KeplerTable} from '@kepler.gl/table';
import {ColorRange, Field} from '@kepler.gl/types';
import {
  colorMapToColorBreaks,
  colorMapToCategoricalColorBreaks,
  updateColorRangeBySelectedPalette
} from '@kepler.gl/utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import ColumnStatsChartFactory from '../../common/column-stats-chart';
import ColorBreaksPanelFactory from './color-breaks-panel';
import ColorScaleSelectorFactory, {OnSelectFunc} from './color-scale-selector';
import CustomPaletteFactory, {SetColorUIFunc} from './custom-palette';

const ColorBreaksPanel = ColorBreaksPanelFactory(CustomPaletteFactory(), () => null);
const colors = ['#AA0000', '#00AA00'];
const categoricalRange: ColorRange = {
  name: 'Named categories',
  type: SCALE_TYPES.customOrdinal,
  colors,
  colorMap: [
    [['a', 'c'], colors[0]],
    ['b', colors[1]]
  ]
};
const numericRange: ColorRange = {
  name: 'Named thresholds',
  type: SCALE_TYPES.custom,
  colors,
  colorMap: [
    [5, colors[0]],
    [null, colors[1]]
  ]
};

test.each([
  {
    range: categoricalRange,
    colorBreaks: colorMapToCategoricalColorBreaks(categoricalRange.colorMap),
    label: '2 selected'
  },
  {range: numericRange, colorBreaks: colorMapToColorBreaks(numericRange.colorMap), label: 'Less'}
])('shows and reopens $range.name without histogram bins', ({range, colorBreaks, label}) => {
  const setColorUI = jest.fn();
  const props = {
    range,
    colorBreaks,
    dataset: undefined,
    colorField: {name: 'value', type: 'string'} as Field,
    isCustomBreaks: true,
    allBins: [],
    filteredBins: [],
    isFiltered: false,
    histogramDomain: [],
    ordinalDomain: ['a', 'b', 'c'],
    colorUIConfig: DEFAULT_COLOR_UI,
    setColorUI,
    onScaleChange: jest.fn(),
    onApply: jest.fn(),
    onCancel: jest.fn()
  };
  renderWithTheme(
    <IntlWrapper>
      <ColorBreaksPanel {...props} />
    </IntlWrapper>
  );
  expect(screen.getByText(label)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: 'Edit'}));
  expect(setColorUI).toHaveBeenCalledWith({
    colorRangeConfig: {customBreaks: true},
    customPalette: expect.objectContaining(range)
  });
});

test.each([
  {range: numericRange, label: 'Less'},
  {range: categoricalRange, label: '2 selected'}
])('previews $range.name without histogram inputs or edits', ({range, label}) => {
  const dataset = new KeplerTable({info: {id: 'values', label: 'Values'}, color: [0, 0, 0]});
  const onScaleChange = jest.fn();
  const setColorUI = jest.fn();
  renderWithTheme(
    <IntlWrapper>
      <ColorBreaksPanel
        readOnly
        isCustomBreaks
        colorBreaks={null}
        colorUIConfig={{
          ...DEFAULT_COLOR_UI,
          customPalette: {...categoricalRange, name: 'Unsaved draft'},
          colorRangeConfig: {...DEFAULT_COLOR_UI.colorRangeConfig, customBreaks: true}
        }}
        range={range}
        dataset={dataset}
        colorField={{name: 'value', type: 'string'} as Field}
        ordinalDomain={['a', 'b', 'c']}
        onScaleChange={onScaleChange}
        setColorUI={setColorUI}
        onApply={jest.fn()}
        onCancel={jest.fn()}
      />
    </IntlWrapper>
  );

  expect(screen.getByText(label)).toBeInTheDocument();
  expect(screen.queryByRole('button', {name: 'Confirm'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name: 'Edit'})).not.toBeInTheDocument();
  expect(onScaleChange).not.toHaveBeenCalled();
  expect(setColorUI).not.toHaveBeenCalled();
});

test('read-only numeric breaks keep their histogram and omit drag handles', () => {
  const Preview = ColorBreaksPanelFactory(
    CustomPaletteFactory(),
    ColumnStatsChartFactory(() => <div aria-label="Histogram" role="img" />)
  );
  const dataset = new KeplerTable({info: {id: 'values', label: 'Values'}, color: [0, 0, 0]});
  const {container} = renderWithTheme(
    <IntlWrapper>
      <Preview
        readOnly
        isCustomBreaks
        colorBreaks={colorMapToColorBreaks(numericRange.colorMap)}
        colorUIConfig={DEFAULT_COLOR_UI}
        range={numericRange}
        dataset={dataset}
        colorField={{name: 'value', type: 'real'} as Field}
        histogramDomain={[0, 10]}
        allBins={[
          {x0: 0, x1: 5, count: 2, indexes: [0, 1]},
          {x0: 5, x1: 10, count: 4, indexes: [2, 3, 4, 5]}
        ]}
        ordinalDomain={[]}
        onScaleChange={jest.fn()}
        setColorUI={jest.fn()}
        onApply={jest.fn()}
        onCancel={jest.fn()}
      />
    </IntlWrapper>
  );

  expect(screen.getByRole('img', {name: 'Histogram'})).toBeInTheDocument();
  expect(container.querySelector('[draggable="true"]')).toBeNull();
});

test.each([
  {
    fieldType: 'string',
    rows: [['a'], ['b']],
    domain: ['a', 'b'],
    baseScale: SCALE_TYPES.ordinal,
    customScale: SCALE_TYPES.customOrdinal
  },
  {
    fieldType: 'real',
    rows: [[0], [10]],
    domain: [0, 10],
    baseScale: SCALE_TYPES.quantize,
    customScale: SCALE_TYPES.custom
  }
])(
  'keeps $customScale breaks editable after recoloring them with a preset',
  async ({fieldType, rows, domain, baseScale, customScale}) => {
    window.IntersectionObserver = jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn()
    })) as any;
    const ColorScaleSelector = appInjector.get(ColorScaleSelectorFactory);
    const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
    const fields = [
      {name: 'value', displayName: 'value', type: fieldType, format: '', fieldIdx: 0}
    ];
    await dataset.importData({data: {fields, rows}});
    const layer = new KeplerGlLayers.PointLayer({dataId: dataset.id});
    layer.updateLayerConfig({
      colorField: dataset.fields[0],
      colorDomain: domain as any,
      colorScale: baseScale
    });
    layer.updateLayerVisConfig({colorRange: {...layer.config.visConfig.colorRange, colors}});
    const options = [
      {label: 'Base scale', value: baseScale},
      {label: 'Custom scale', value: customScale}
    ];
    const preset = KEPLER_COLOR_PALETTES.find(p => p.type === 'diverging');

    function ControlledScaleSelector() {
      const [, update] = React.useReducer(value => value + 1, 0);
      const {colorField, colorScale, colorDomain, visConfig, colorUI} = layer.config;
      const onSelect = React.useCallback<OnSelectFunc>((scale, range) => {
        layer.updateLayerConfig({colorScale: scale});
        if (range) layer.updateLayerVisConfig({colorRange: range});
        update();
      }, []);
      const setColorUI = React.useCallback<SetColorUIFunc>(config => {
        layer.updateLayerColorUI('colorRange', config);
        update();
      }, []);
      const recolor = () => {
        const colorRange = updateColorRangeBySelectedPalette(visConfig.colorRange, preset, {
          reversed: false,
          steps: visConfig.colorRange.colors.length
        });
        // A label left over from an earlier draft must not reach the edited range.
        layer.updateLayerColorUI('colorRange', {
          customPalette: {colorLegends: {[colorRange.colors[0]]: 'Stale'}}
        });
        layer.updateLayerVisConfig({colorRange});
        update();
      };
      return (
        <>
          <button onClick={recolor}>Recolor</button>
          <ColorScaleSelector
            layer={layer}
            channelKey="color"
            field={colorField}
            dataset={dataset}
            scaleType={colorScale}
            domain={colorDomain}
            range={visConfig.colorRange}
            colorUIConfig={colorUI.colorRange}
            options={options}
            selectedItems={options.filter(option => option.value === colorScale)}
            multiSelect={false}
            searchable={false}
            displayOption="label"
            getOptionValue="value"
            onSelect={onSelect}
            setColorUI={setColorUI}
          />
        </>
      );
    }

    const {container} = renderWithTheme(
      <IntlWrapper>
        <ControlledScaleSelector />
      </IntlWrapper>
    );
    const openDropdown = () =>
      fireEvent.click(container.querySelector('.dropdown-select') as HTMLElement);
    openDropdown();
    fireEvent.click(await screen.findByText('Custom scale'));
    fireEvent.click(await screen.findByRole('button', {name: 'Confirm'}));
    fireEvent.click(screen.getByText('Recolor'));
    const {colors: recolored, colorMap} = layer.config.visConfig.colorRange;

    if (!screen.queryByRole('button', {name: 'Edit'})) openDropdown();
    fireEvent.click(await screen.findByRole('button', {name: 'Edit'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Confirm'}));

    expect(layer.config.colorScale).toBe(customScale);
    expect(layer.config.visConfig.colorRange).toMatchObject({
      type: customScale,
      category: 'Custom',
      colors: recolored,
      colorMap
    });
    expect(layer.config.visConfig.colorRange.colorLegends).toBeUndefined();
  }
);
