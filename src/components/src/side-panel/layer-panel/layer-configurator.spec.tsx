// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import type {Geometry} from 'geojson';
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {ThemeProvider} from 'styled-components';
import {appInjector} from '@kepler.gl/components';
import {layerConfigChange, layerVisConfigChange} from '@kepler.gl/actions';
import {DatasetType, SCALE_TYPES} from '@kepler.gl/constants';
import {KeplerGlLayers, Layer} from '@kepler.gl/layers';
import {
  INITIAL_VIS_STATE,
  layerConfigChangeUpdater,
  layerVisConfigChangeUpdater,
  validateLayerWithData
} from '@kepler.gl/reducers';
import SchemaManager, {type VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import {theme} from '@kepler.gl/styles';
import type {LayerVisConfig} from '@kepler.gl/types';
import {
  getApplicationConfig,
  getBitmapBoundsFromMapState,
  initApplicationConfig
} from '@kepler.gl/utils';
import {IntlWrapper, renderWithTheme} from 'test/helpers/component-jest-utils';
import LayerConfiguratorFactory from './layer-configurator';
import ColorScaleSelectorFactory, {OnSelectFunc} from './color-scale-selector';
import {SetColorUIFunc} from './custom-palette';

const LayerConfigurator = appInjector.get(LayerConfiguratorFactory);
const ColorScaleSelector = appInjector.get(ColorScaleSelectorFactory);

beforeAll(() => {
  window.IntersectionObserver = class {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
    takeRecords() {
      return [];
    }
    root = null;
    rootMargin = '';
    thresholds = [];
  };
});

test('Tab moves between custom break inputs and commits the edited boundary', async () => {
  const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
  const fields = [{name: 'value', displayName: 'value', type: 'real', format: '', fieldIdx: 0}];
  await dataset.importData({data: {fields, rows: [[0], [5], [10]]}});
  const layer = new KeplerGlLayers.PointLayer({dataId: dataset.id});
  layer.updateLayerConfig({
    colorField: dataset.fields[0],
    colorDomain: [0, 10],
    colorScale: SCALE_TYPES.quantize
  });
  layer.updateLayerVisConfig({
    colorRange: {...layer.config.visConfig.colorRange, colors: ['#ff0000', '#0000ff']}
  });
  const onSelectScale = jest.fn();
  const options = [
    {label: 'Quantize', value: SCALE_TYPES.quantize},
    {label: 'Custom Breaks', value: SCALE_TYPES.custom}
  ];

  function ControlledScaleSelector() {
    const [, update] = React.useReducer(value => value + 1, 0);
    const {colorField, colorScale, colorDomain, visConfig, colorUI} = layer.config;
    const onSelect = React.useCallback<OnSelectFunc>((scale, range) => {
      onSelectScale(scale, range);
      layer.updateLayerConfig({colorScale: scale});
      if (range) {
        layer.updateLayerVisConfig({colorRange: range});
      }
      update();
    }, []);
    const setColorUI = React.useCallback<SetColorUIFunc>(config => {
      layer.updateLayerColorUI('colorRange', config);
      update();
    }, []);
    return (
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
    );
  }

  const user = userEvent.setup();
  const {container} = renderWithTheme(
    <IntlWrapper>
      <ControlledScaleSelector />
    </IntlWrapper>
  );
  fireEvent.click(screen.getByText('Quantize'));
  fireEvent.click(await screen.findByText('Custom Breaks'));

  const breakRows = container.querySelector('.custom-palette__sortable-container') as HTMLElement;
  const [firstBoundary, nextBoundary] = within(breakRows).getAllByRole('textbox');
  await user.click(firstBoundary);
  fireEvent.change(firstBoundary, {target: {value: '4'}});
  // Include the browser keyCode used by the parent typeahead.
  expect(fireEvent.keyDown(firstBoundary, {key: 'Tab', keyCode: 9})).toBe(true);
  await user.tab();
  expect(nextBoundary).toHaveFocus();
  expect(nextBoundary).toHaveValue('4');
  await user.tab({shift: true});
  expect(firstBoundary).toHaveFocus();
  expect(screen.getByRole('button', {name: 'Confirm'})).toBeVisible();
  onSelectScale.mockClear();
  await user.click(screen.getByRole('button', {name: 'Confirm'}));
  expect(onSelectScale).toHaveBeenCalledWith(SCALE_TYPES.custom, expect.anything());
  expect(onSelectScale).not.toHaveBeenCalledWith(SCALE_TYPES.quantize, expect.anything());
  expect(layer.config.colorScale).toBe(SCALE_TYPES.custom);
});

test('opts into layer tooltip fields and can restore dataset defaults', async () => {
  const {enableLayerTooltipFields} = getApplicationConfig();
  expect(enableLayerTooltipFields).toBe(true);
  const fields = ['lat', 'lng', 'value'].map((name, fieldIdx) => ({
    name,
    displayName: name,
    type: 'real',
    format: '',
    fieldIdx
  }));
  const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
  await dataset.importData({data: {fields, rows: [[40, -70, 1]]}});
  const layer = new KeplerGlLayers.PointLayer({dataId: dataset.id});
  layer.config.columns.lat = {value: 'lat', fieldIdx: 0};
  layer.config.columns.lng = {value: 'lng', fieldIdx: 1};
  const updateLayerConfig = jest.fn(config => layer.updateLayerConfig(config));
  const RenderLayer = () => {
    const [, setRevision] = React.useState(0);
    const onChange = (config: Parameters<typeof layer.updateLayerConfig>[0]) => {
      updateLayerConfig(config);
      setRevision(previous => previous + 1);
    };
    return (
      <IntlWrapper>
        <LayerConfigurator
          layer={layer}
          datasets={{[dataset.id]: dataset}}
          layerTypeOptions={[]}
          openModal={jest.fn()}
          updateLayerConfig={onChange}
          updateLayerType={jest.fn()}
          updateLayerVisConfig={jest.fn()}
          updateLayerVisualChannelConfig={jest.fn()}
          updateLayerColorUI={jest.fn()}
          updateLayerTextLabel={jest.fn()}
        />
      </IntlWrapper>
    );
  };

  const view = render(<RenderLayer />, {
    wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
  });
  const label = screen.getByText('Tooltip fields');
  fireEvent.click(label);
  const group = within(label.closest('.layer-config-group') as HTMLElement);
  const toggle = group.getByLabelText('Use layer-specific fields');
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(updateLayerConfig).toHaveBeenLastCalledWith({tooltipFields: []});

  fireEvent.click(group.getByText('Select a field'));
  fireEvent.click(screen.getByText('value'));
  expect(updateLayerConfig).toHaveBeenLastCalledWith({tooltipFields: ['value']});

  try {
    initApplicationConfig({enableLayerTooltipFields: false});
    view.rerender(<RenderLayer />);
    expect(screen.queryByText('Tooltip fields')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Use layer-specific fields')).not.toBeInTheDocument();
    expect(layer.config.tooltipFields).toEqual(['value']);

    initApplicationConfig({enableLayerTooltipFields: true});
    view.rerender(<RenderLayer />);
    fireEvent.click(screen.getByText('Tooltip fields'));
    expect(screen.getByLabelText('Use layer-specific fields')).toBeChecked();
  } finally {
    initApplicationConfig({enableLayerTooltipFields});
  }

  fireEvent.click(screen.getByLabelText('Use layer-specific fields'));
  expect(updateLayerConfig).toHaveBeenLastCalledWith({tooltipFields: undefined});
});

test('can change the data source without expanding the column settings', async () => {
  const fields = ['lat', 'lng'].map((name, fieldIdx) => ({
    name,
    displayName: name,
    type: 'real',
    format: '',
    fieldIdx
  }));
  const primary = new KeplerTable({
    info: {id: 'primary', label: 'Primary points'},
    color: [0, 0, 0]
  });
  const alternative = new KeplerTable({
    info: {id: 'alternative', label: 'Alternative points'},
    color: [0, 0, 0]
  });
  await Promise.all(
    [primary, alternative].map(dataset => dataset.importData({data: {fields, rows: [[40, -70]]}}))
  );
  const layer = new KeplerGlLayers.PointLayer({dataId: primary.id});
  layer.config.columns.lat = {value: 'lat', fieldIdx: 0};
  layer.config.columns.lng = {value: 'lng', fieldIdx: 1};
  const updateLayerConfig = jest.fn();
  renderWithTheme(
    <IntlWrapper>
      <LayerConfigurator
        layer={layer}
        datasets={{[primary.id]: primary, [alternative.id]: alternative}}
        layerTypeOptions={[]}
        openModal={jest.fn()}
        updateLayerConfig={updateLayerConfig}
        updateLayerType={jest.fn()}
        updateLayerVisConfig={jest.fn()}
        updateLayerVisualChannelConfig={jest.fn()}
        updateLayerColorUI={jest.fn()}
        updateLayerTextLabel={jest.fn()}
      />
    </IntlWrapper>
  );

  const source = screen.getByRole('button', {name: 'Primary points'});
  expect(source.closest('.layer-config-group')).toHaveClass('collapsed');
  // jsdom does not apply the styled collapse animation; verify the selector is outside it.
  expect(Boolean(source.closest('.layer-config-group__content__collapsible'))).toBe(false);
  fireEvent.keyDown(source, {key: 'Enter'});
  const alternativeOption = screen.queryByText('Alternative points');
  expect(Boolean(alternativeOption)).toBe(true);
  fireEvent.click(alternativeOption!);
  expect(updateLayerConfig).toHaveBeenCalledWith({dataId: alternative.id});
});

async function renderSwitchableDatasets(alternativeColumns: string[]) {
  const makeTable = async (id: string, label: string, names: string[]) => {
    const table = new KeplerTable({info: {id, label}, color: [0, 0, 0]});
    await table.importData({
      data: {
        fields: names.map((name, fieldIdx) => ({
          name,
          displayName: name,
          type: 'real',
          format: '',
          fieldIdx
        })),
        rows: [[40, -70]]
      }
    });
    return table;
  };
  const primary = await makeTable('primary', 'Primary points', ['lat', 'lng']);
  const alternative = await makeTable('alternative', 'Alternative points', alternativeColumns);
  const datasets = {[primary.id]: primary, [alternative.id]: alternative};
  const layer = new KeplerGlLayers.PointLayer({
    dataId: primary.id,
    columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
  });

  function Configurator() {
    const [state, setState] = React.useState<VisState>({
      ...INITIAL_VIS_STATE,
      datasets,
      layers: [layer]
    });
    return (
      <LayerConfigurator
        layer={state.layers[0]}
        datasets={datasets}
        layerTypeOptions={[]}
        openModal={jest.fn()}
        updateLayerConfig={config =>
          setState(current =>
            layerConfigChangeUpdater(current, layerConfigChange(current.layers[0], config))
          )
        }
        updateLayerType={jest.fn()}
        updateLayerVisConfig={jest.fn()}
        updateLayerVisualChannelConfig={jest.fn()}
        updateLayerColorUI={jest.fn()}
        updateLayerTextLabel={jest.fn()}
      />
    );
  }
  renderWithTheme(
    <IntlWrapper>
      <Configurator />
    </IntlWrapper>
  );
}

test('switching datasets expands Basic and marks missing required columns invalid', async () => {
  await renderSwitchableDatasets(['northing', 'easting']);
  const source = screen.getByRole('button', {name: 'Primary points'});
  expect(source.closest('.layer-config-group')).toHaveClass('collapsed');
  fireEvent.keyDown(source, {key: 'Enter'});
  fireEvent.click(screen.getByText('Alternative points'));

  const group = screen
    .getByRole('button', {name: 'Alternative points'})
    .closest<HTMLElement>('.layer-config-group')!;
  expect(group).not.toHaveClass('collapsed');
  expect(screen.getByRole('button', {name: 'Alternative points'})).toHaveFocus();
  const [latitude, longitude, altitude] = within(group).getAllByRole('button', {
    name: 'Select a field'
  });
  for (const field of [latitude, longitude]) {
    expect(field).toHaveAttribute('aria-invalid', 'true');
    const dropdown = field.querySelector<HTMLElement>('.item-selector__dropdown')!;
    expect(dropdown).toHaveStyle(`border: 1px solid ${theme.errorColor}`);
  }
  expect(altitude).not.toHaveAttribute('aria-invalid');

  fireEvent.click(latitude.querySelector('.item-selector__dropdown')!);
  fireEvent.click(screen.getByText('northing'));
  expect(latitude).not.toHaveAttribute('aria-invalid');
  fireEvent.click(longitude.querySelector('.item-selector__dropdown')!);
  fireEvent.click(screen.getByText('easting'));
  expect(longitude).not.toHaveAttribute('aria-invalid');
});

test.each([
  {state: 'expanded', expand: true},
  {state: 'collapsed', expand: false}
])('switching to matching columns keeps Basic $state and focuses the source', async ({expand}) => {
  await renderSwitchableDatasets(['lat', 'lng']);
  const source = screen.getByRole('button', {name: 'Primary points'});
  const group = source.closest<HTMLElement>('.layer-config-group')!;
  if (expand) fireEvent.click(within(group).getByText('Basic'));
  expect(group.classList.contains('collapsed')).toBe(!expand);

  fireEvent.keyDown(source, {key: 'Enter'});
  fireEvent.click(screen.getByText('Alternative points'));

  const next = screen.getByRole('button', {name: 'Alternative points'});
  expect(next).toHaveFocus();
  expect(next.closest('.layer-config-group')!.classList.contains('collapsed')).toBe(!expand);
});

test.each([
  {name: 'Arc', LayerClass: KeplerGlLayers.ArcLayer},
  {name: 'Line', LayerClass: KeplerGlLayers.LineLayer}
])(
  'expands $name endpoint opacity controls, edits them independently and preserves saved values',
  async ({LayerClass}) => {
    const fields = ['lat0', 'lng0', 'lat1', 'lng1'].map((name, fieldIdx) => ({
      name,
      displayName: name,
      type: 'real',
      format: '',
      fieldIdx
    }));
    const dataset = new KeplerTable({
      info: {id: 'endpoints', label: 'Endpoints'},
      color: [0, 0, 0]
    });
    await dataset.importData({data: {fields, rows: [[40, -70, 41, -71]]}});
    const layer = new LayerClass({id: 'endpoints', dataId: dataset.id});
    fields.forEach(({name, fieldIdx}) => {
      layer.config.columns[name] = {value: name, fieldIdx};
    });
    const updateLayerVisConfig = jest.fn(config => layer.updateLayerVisConfig(config));

    function ControlledConfigurator() {
      const [, update] = React.useReducer(value => value + 1, 0);
      return (
        <IntlWrapper>
          <LayerConfigurator
            layer={layer}
            datasets={{[dataset.id]: dataset}}
            layerTypeOptions={[]}
            openModal={jest.fn()}
            updateLayerConfig={jest.fn()}
            updateLayerType={jest.fn()}
            updateLayerVisConfig={config => {
              updateLayerVisConfig(config);
              update();
            }}
            updateLayerVisualChannelConfig={jest.fn()}
            updateLayerColorUI={jest.fn()}
            updateLayerTextLabel={jest.fn()}
          />
        </IntlWrapper>
      );
    }
    renderWithTheme(<ControlledConfigurator />);

    const inputFor = (label: string) =>
      within(screen.getByText(label).closest('.side-panel-section') as HTMLElement).getByRole(
        'spinbutton',
        {hidden: true}
      );
    const source = inputFor('Source Opacity');
    const target = inputFor('Target Opacity');
    const colorLabel = screen.getByText('Color');
    const colorGroup = colorLabel.closest('.layer-config-group');
    const collapsibleContent = source.closest('.layer-config-group__content__collapsible');
    expect(colorGroup).toHaveClass('collapsed');
    expect(source).not.toBeVisible();
    expect(target).not.toBeVisible();
    expect(collapsibleContent).not.toBeNull();
    expect(collapsibleContent?.closest('.layer-config-group')).toBe(colorGroup);
    expect(target.closest('.layer-config-group__content__collapsible')).toBe(collapsibleContent);
    const opacity = inputFor('Opacity');
    expect(opacity.closest('.layer-config-group__content__collapsible')).toBeNull();
    fireEvent.change(opacity, {target: {value: '0.00375'}});
    fireEvent.blur(opacity);
    expect(updateLayerVisConfig).toHaveBeenLastCalledWith({opacity: 0.00375});
    fireEvent.change(opacity, {target: {value: '1.005'}});
    fireEvent.blur(opacity);
    expect(updateLayerVisConfig).toHaveBeenLastCalledWith({opacity: 1});
    fireEvent.change(opacity, {target: {value: '2'}});
    fireEvent.blur(opacity);
    expect(opacity).toHaveValue(1);
    fireEvent.change(opacity, {target: {value: ''}});
    fireEvent.blur(opacity);
    expect(opacity).toHaveValue(1);
    const slider = opacity.closest('.kg-range-slider__slider')?.querySelector('.kg-slider');
    const handle = slider?.querySelectorAll('.kg-range-slider__handle')[1];
    expect(slider).not.toBeNull();
    expect(handle).toBeDefined();
    Object.defineProperty(slider, 'offsetWidth', {value: 1000});
    fireEvent.mouseDown(handle!, {clientX: 1000});
    fireEvent.mouseMove(document, {clientX: 234});
    fireEvent.mouseUp(document);
    expect(updateLayerVisConfig).toHaveBeenLastCalledWith({opacity: 0.23});
    updateLayerVisConfig.mockClear();

    fireEvent.click(colorLabel);
    expect(colorGroup).not.toHaveClass('collapsed');
    expect(source).toHaveValue(1);
    expect(target).toHaveValue(1);
    fireEvent.change(source, {target: {value: '0.20375'}});
    fireEvent.blur(source);
    fireEvent.change(target, {target: {value: '0'}});
    fireEvent.blur(target);
    expect(updateLayerVisConfig.mock.calls).toEqual([[{sourceOpacity: 0.2}], [{targetOpacity: 0}]]);

    fireEvent.click(colorLabel);
    expect(colorGroup).toHaveClass('collapsed');
    fireEvent.click(colorLabel);
    expect(colorGroup).not.toHaveClass('collapsed');
    expect(source).toHaveValue(0.2);
    expect(target).toHaveValue(0);

    const savedConfig = SchemaManager.getConfigToSave({
      visState: {layers: [layer], layerOrder: [layer.id]}
    });
    const [parsedLayer] = SchemaManager.parseSavedConfig(savedConfig)?.visState?.layers ?? [];
    const reopened = new LayerClass({id: 'endpoints', dataId: dataset.id});
    expect(reopened.copyLayerConfig(reopened.config, parsedLayer.config)).toMatchObject({
      visConfig: {sourceOpacity: 0.2, targetOpacity: 0}
    });
  }
);

const lineGeometry: Geometry = {
  type: 'LineString',
  coordinates: [
    [0, 0],
    [1, 1]
  ]
};
const polygonGeometry: Geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [0, 0]
    ]
  ]
};

async function renderGeojsonConfigurator(
  geometries: Geometry[],
  visConfig: Partial<LayerVisConfig> = {},
  config: Record<string, unknown> = {}
) {
  const dataset = new KeplerTable({
    info: {id: 'geometry', label: 'Geometry'},
    color: [0, 0, 0]
  });
  await dataset.importData({
    data: {
      fields: [{name: 'geometry', type: 'geojson', analyzerType: 'GEOMETRY'}],
      rows: geometries.map(geometry => [{type: 'Feature', properties: {}, geometry}])
    }
  });
  const layer = new KeplerGlLayers.GeojsonLayer({
    id: 'geometry',
    dataId: dataset.id,
    columns: {geojson: {value: 'geometry', fieldIdx: 0}}
  });
  layer.setInitialLayerConfig(dataset);
  layer.updateLayerConfig(config);
  layer.updateLayerVisConfig(visConfig);
  const updateLayerVisConfig = jest.fn(config => layer.updateLayerVisConfig(config));
  const Configurator = () => {
    const [, refresh] = React.useReducer(count => count + 1, 0);
    return (
      <LayerConfigurator
        layer={layer}
        datasets={{[dataset.id]: dataset}}
        layerTypeOptions={[]}
        openModal={jest.fn()}
        updateLayerConfig={jest.fn()}
        updateLayerType={jest.fn()}
        updateLayerVisConfig={config => {
          updateLayerVisConfig(config);
          refresh();
        }}
        updateLayerVisualChannelConfig={jest.fn()}
        updateLayerColorUI={(property, config) => {
          layer.updateLayerColorUI(property, config);
          refresh();
        }}
        updateLayerTextLabel={jest.fn()}
      />
    );
  };
  renderWithTheme(
    <IntlWrapper>
      <Configurator />
    </IntlWrapper>
  );
  return updateLayerVisConfig;
}

test('GeoJSON points can edit the hover outline width while ordinary outlines are off', async () => {
  const updateLayerVisConfig = await renderGeojsonConfigurator([
    {type: 'Point', coordinates: [0, 0]}
  ]);
  const colorGroup = screen.getByText('Stroke Color').closest('.layer-config-group') as HTMLElement;
  const outlines = within(colorGroup).getByRole('checkbox');
  const hoverGroup = screen.getByText('Interaction').closest('.layer-config-group') as HTMLElement;
  const allowHover = within(hoverGroup).getByRole('checkbox');
  const user = userEvent.setup();

  expect(outlines).not.toBeChecked();
  expect(allowHover).toBeChecked();
  await user.click(
    screen.getByRole('button', {name: /enter custom value for hover outline width/i})
  );
  const width = screen.getByRole('spinbutton', {name: 'Hover Outline Width'});
  fireEvent.change(width, {target: {value: '2'}});
  fireEvent.blur(width);
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({thickness: 2});
  expect(outlines).not.toBeChecked();

  fireEvent.click(allowHover);
  const widthGroup = screen.getByText('Stroke Width').closest('.layer-config-group') as HTMLElement;
  expect(width.closest('[inert]')).not.toBeNull();
  fireEvent.click(outlines);
  expect(width.closest('[inert]')).toBeNull();
  expect(width).toHaveValue(2);
  expect(within(widthGroup).getByRole('spinbutton')).toBe(width);
  fireEvent.click(outlines);
  fireEvent.click(allowHover);
  expect(screen.getByRole('spinbutton', {name: 'Hover Outline Width'})).toHaveValue(2);
});

test.each([{enable3d: true}, {elevationOffset: 10}])(
  'GeoJSON points disable width when the renderer omits the hover overlay: %j',
  async visConfig => {
    await renderGeojsonConfigurator([{type: 'Point', coordinates: [0, 0]}], {
      ...visConfig,
      allowHover: true,
      stroked: false
    });
    const editWidth = screen.getByLabelText(/enter custom value for stroke width/i);
    expect(editWidth.closest('[inert]')).not.toBeNull();
    expect(screen.queryByText('Hover Outline Width')).toBeNull();
  }
);

test('GeoJSON elevation offset by field can turn off Fixed elevation to use its scale and range', async () => {
  const update = await renderGeojsonConfigurator(
    [polygonGeometry],
    {},
    {
      elevationOffsetField: {name: 'offset', type: 'real'}
    }
  );
  const fixed = screen.getByLabelText('Fixed elevation');
  const editRange = screen.getByRole('button', {
    name: /enter custom value for elevation offset range/i
  });
  // Fixed elevation uses raw field values, so the range has no effect.
  expect(fixed).toBeChecked();
  expect(editRange).toBeDisabled();

  fireEvent.click(fixed);
  expect(update).toHaveBeenLastCalledWith({fixedElevation: false});
  expect(fixed).not.toBeChecked();
  expect(editRange).toBeEnabled();
});

test('GeoJSON elevation offset without a field hides Fixed elevation', async () => {
  await renderGeojsonConfigurator([polygonGeometry], {elevationOffset: 10});
  expect(screen.queryByLabelText('Fixed elevation')).toBeNull();
  expect(screen.queryByRole('button', {name: /elevation offset range/i})).toBeNull();
});

const offsetOutlineHint = 'Polygon outlines are hidden while elevation offset is set.';
const heightOutlineHint =
  'Polygon outlines are hidden while height is enabled. Use Show Wireframe to outline extruded polygons.';

test.each<
  [
    string,
    Geometry[],
    Partial<LayerVisConfig>,
    Record<string, unknown>,
    string | null,
    'locked' | 'switch off' | 'editable'
  ]
>([
  [
    'polygons with an offset value',
    [polygonGeometry],
    {elevationOffset: 10},
    {},
    offsetOutlineHint,
    'locked'
  ],
  [
    'polygons with an offset field',
    [polygonGeometry],
    {},
    {elevationOffsetField: {name: 'offset', type: 'real'}},
    offsetOutlineHint,
    'locked'
  ],
  [
    'polygons and lines with an offset',
    [polygonGeometry, lineGeometry],
    {elevationOffset: 10},
    {},
    offsetOutlineHint,
    'switch off'
  ],
  ['polygons with height', [polygonGeometry], {enable3d: true}, {}, heightOutlineHint, 'locked'],
  [
    'polygons with height and an offset',
    [polygonGeometry],
    {enable3d: true, elevationOffset: 10},
    {},
    heightOutlineHint,
    'locked'
  ],
  [
    'polygons and lines with height',
    [polygonGeometry, lineGeometry],
    {enable3d: true},
    {},
    heightOutlineHint,
    'switch off'
  ],
  // Height keeps point outlines, so the stroke controls stay editable for them.
  [
    'polygons and points with height',
    [polygonGeometry, {type: 'Point', coordinates: [1, 1]}],
    {enable3d: true},
    {},
    heightOutlineHint,
    'editable'
  ],
  // Without a fill, height and offset leave the polygons flat, so outlines draw.
  [
    'unfilled polygons with height',
    [polygonGeometry],
    {enable3d: true, filled: false},
    {},
    null,
    'editable'
  ],
  [
    'unfilled polygons with an offset',
    [polygonGeometry],
    {elevationOffset: 10, filled: false},
    {},
    null,
    'editable'
  ],
  [
    'unfilled polygons with a wireframe',
    [polygonGeometry],
    {enable3d: true, filled: false, wireframe: true},
    {},
    heightOutlineHint,
    'locked'
  ],
  ['flat polygons', [polygonGeometry], {elevationOffset: 0}, {}, null, 'editable'],
  ['lines with an offset', [lineGeometry], {elevationOffset: 10}, {}, null, 'editable']
])(
  'GeoJSON explains hidden polygon outlines: %s',
  async (_name, geometries, visConfig, config, expectedHint, strokeState) => {
    await renderGeojsonConfigurator(geometries, {stroked: true, ...visConfig}, config);
    for (const hintText of [offsetOutlineHint, heightOutlineHint]) {
      const hint = screen.queryByText(hintText);
      expect(Boolean(hint)).toBe(hintText === expectedHint);
      // The stroke groups may be disabled, so the hint must sit outside them to stay readable.
      expect(hint?.closest('.disabled') ?? null).toBeNull();
    }

    const colorGroup = screen.getByText('Stroke Color').closest('.layer-config-group');
    const widthGroup = screen.getByText('Stroke Width').closest('.layer-config-group');
    const locked = strokeState === 'locked';
    expect(colorGroup?.classList.contains('disabled')).toBe(locked);
    expect(widthGroup?.classList.contains('disabled')).toBe(locked);
    if (strokeState === 'switch off') {
      expect(
        within(colorGroup as HTMLElement).getByRole('checkbox', {name: 'Outline'})
      ).toBeDisabled();
    } else if (strokeState === 'editable') {
      for (const toggle of within(colorGroup as HTMLElement).queryAllByRole('checkbox')) {
        expect(toggle).toBeEnabled();
      }
    }
  }
);

const pointGeometry: Geometry = {type: 'Point', coordinates: [1, 1]};
const mixedCollection: Geometry = {
  type: 'GeometryCollection',
  geometries: [pointGeometry, lineGeometry, polygonGeometry]
};

test.each<[string, Geometry[], number]>([
  ['points and lines', [pointGeometry, lineGeometry], 0],
  ['a mixed collection', [mixedCollection], 0],
  ['an elevated mixed collection', [mixedCollection], 25]
])(
  'GeoJSON line color and width stay editable in %s with outlines off',
  async (_, geometries, offset) => {
    const update = await renderGeojsonConfigurator(geometries, {
      allowHover: false,
      stroked: false,
      elevationOffset: offset
    });
    const group = screen.getByText('Stroke Color').closest('.layer-config-group') as HTMLElement;
    const outlines = within(group).getByRole('checkbox', {name: 'Outline'});
    expect(outlines).not.toBeChecked();
    const user = userEvent.setup();
    if (offset) {
      expect(outlines).toBeDisabled();
    } else {
      await user.click(within(group).getByText('Outline'));
      expect(outlines).toBeChecked();
      await user.click(within(group).getByText('Outline'));
      expect(outlines).not.toBeChecked();
    }

    await user.click(group.querySelector('.color-selector__selector') as HTMLElement);
    await user.click(within(group).getByText('Color Picker'));
    fireEvent.change(within(group).getByLabelText(/hex/i), {target: {value: '123456'}});
    expect(update).toHaveBeenLastCalledWith({strokeColor: [18, 52, 86]});

    const widthControls = within(
      screen.getByText('Stroke Width').closest('.layer-config-group') as HTMLElement
    );
    await user.click(
      widthControls.getByRole('button', {name: /enter custom value for stroke width/i})
    );
    const width = widthControls.getByRole('spinbutton', {name: /stroke width/i});
    fireEvent.change(width, {target: {value: '3'}});
    fireEvent.blur(width);
    expect(update).toHaveBeenLastCalledWith({thickness: 3});
    expect(outlines).not.toBeChecked();
  }
);

test('GeoJSON line-only stroke color is editable with a saved stroked setting of false', async () => {
  const updateLayerVisConfig = await renderGeojsonConfigurator([lineGeometry], {stroked: false});
  const group = screen.getByText('Stroke Color').closest('.layer-config-group') as HTMLElement;
  expect(within(group).queryByRole('checkbox')).toBeNull();

  const user = userEvent.setup();
  await user.click(group.querySelector('.color-selector__selector') as HTMLElement);
  await user.click(within(group).getByText('Color Picker'));
  fireEvent.change(within(group).getByLabelText(/hex/i), {target: {value: '123456'}});
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({strokeColor: [18, 52, 86]});
});

test.each<[string, boolean, boolean, number]>([
  ['polygon only', false, true, 0],
  ['line only', true, false, 0],
  ['mixed with polygon outlines off', true, true, 0],
  ['mixed with polygon elevation offset', true, true, 25]
])('groups editable dash lengths for GeoJSON lines: %s', async (_name, line, area, offset) => {
  const updateLayerVisConfig = await renderGeojsonConfigurator(
    [...(line ? [lineGeometry] : []), ...(area ? [polygonGeometry] : [])],
    {stroked: Boolean(offset), elevationOffset: offset}
  );
  const dashGroup = screen.queryByText('Dashed strokes')?.closest('.layer-config-group');
  const toggle = dashGroup
    ? within(dashGroup as HTMLElement).getByRole<HTMLInputElement>('checkbox')
    : null;
  expect(Boolean(toggle)).toBe(line);
  expect(toggle?.checked).not.toBe(true);
  if (toggle) {
    const group = toggle.closest('.layer-config-group') as HTMLElement;
    const content = group.querySelector('.layer-config-group__content');
    expect(group).toHaveClass('collapsed');
    expect(content).toHaveClass('disabled');
    // Polygon stroke settings must not disable the line group's switch.
    expect(toggle.closest('.disabled')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(group).not.toHaveClass('collapsed');
    expect(content).not.toHaveClass('disabled');
    const inputFor = (label: string) =>
      within(
        within(group).getByText(label).closest('.side-panel-section') as HTMLElement
      ).getByRole('spinbutton');
    const dash = inputFor('Dash length');
    const gap = inputFor('Gap length');
    // JSDOM does not apply the collapse animation; verify both controls are inside it.
    const collapsibleContent = dash.closest('.layer-config-group__content__collapsible');
    expect(collapsibleContent).not.toBeNull();
    expect(collapsibleContent?.closest('.layer-config-group')).toBe(group);
    expect(gap.closest('.layer-config-group__content__collapsible')).toBe(collapsibleContent);
    expect(dash).toHaveValue(3);
    expect(gap).toHaveValue(2);
    fireEvent.change(dash, {target: {value: '6'}});
    fireEvent.blur(dash);
    fireEvent.change(gap, {target: {value: '1.5'}});
    fireEvent.blur(gap);
    expect(updateLayerVisConfig.mock.calls).toEqual([
      [{dashedLines: true}],
      [{dashLength: 6}],
      [{gapLength: 1.5}]
    ]);
    const label = within(group).getByText('Dashed strokes');
    fireEvent.click(label);
    expect(group).toHaveClass('collapsed');
    expect(toggle).toBeChecked();
    fireEvent.click(label);
    expect(group).not.toHaveClass('collapsed');
    expect(dash).toHaveValue(6);
    expect(gap).toHaveValue(1.5);
    expect(updateLayerVisConfig).toHaveBeenCalledTimes(3);
    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(content).toHaveClass('disabled');
    fireEvent.click(toggle);
    expect(dash).toHaveValue(6);
    expect(gap).toHaveValue(1.5);
  } else {
    expect(screen.queryByText('Dash length')).toBeNull();
    expect(screen.queryByText('Gap length')).toBeNull();
    expect(updateLayerVisConfig).not.toHaveBeenCalled();
  }
});

test.each<[string, Geometry[], boolean]>([
  ['polygon only', [polygonGeometry], true],
  ['mixed lines and polygons', [lineGeometry, polygonGeometry], true],
  ['line only', [lineGeometry], false]
])('offers a fill pattern for GeoJSON polygons: %s', async (_name, geometries, hasPolygons) => {
  const updateLayerVisConfig = await renderGeojsonConfigurator(geometries);
  const title = screen.queryByText('Fill pattern');
  expect(Boolean(title)).toBe(hasPolygons);
  if (!title) {
    expect(screen.queryByText('Pattern spacing')).toBeNull();
    return;
  }
  const group = title.closest('.layer-config-group') as HTMLElement;
  expect(within(group).getByText('Solid')).toBeInTheDocument();
  expect(within(group).queryByText('Pattern spacing')).toBeNull();

  fireEvent.click(within(group).getByText('Solid'));
  // Options carry readable titles, not "[object Object]".
  fireEvent.click(
    within(document.querySelector('.list-selector') as HTMLElement).getByTitle('Cross-hatch')
  );
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({fillPattern: 'crossHatch'});
  expect(within(group).getByText('Cross-hatch')).toBeInTheDocument();

  // Pattern settings sit in the group's collapsible content.
  fireEvent.click(title);
  expect(group).not.toHaveClass('collapsed');
  const spacing = within(
    within(group).getByText('Pattern spacing').closest('.side-panel-section') as HTMLElement
  ).getByRole('spinbutton');
  expect(spacing.closest('.layer-config-group__content__collapsible')).not.toBeNull();
  expect(spacing).toHaveValue(6);
  fireEvent.change(spacing, {target: {value: '10'}});
  fireEvent.blur(spacing);
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({fillPatternSpacing: 10});
  fireEvent.click(within(group).getByRole('checkbox', {name: 'Fill behind pattern'}));
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({fillPatternBackground: true});
});

test('disables the GeoJSON fill pattern when polygon fill is off', async () => {
  await renderGeojsonConfigurator([polygonGeometry], {filled: false, fillPattern: 'dots'});
  const group = screen.getByText('Fill pattern').closest('.layer-config-group') as HTMLElement;
  expect(group).toHaveClass('disabled');
  expect(within(group).getByText('Dots')).toBeInTheDocument();
  // The group only blocks the mouse, so each control must also refuse keyboard input.
  fireEvent.click(screen.getByText('Fill pattern'));
  const spinbuttons = within(group).getAllByRole('spinbutton');
  expect(spinbuttons).toHaveLength(3);
  spinbuttons.forEach(input => expect(input.closest('[inert]')).not.toBeNull());
  expect(within(group).getByRole('checkbox', {name: 'Fill behind pattern'})).toBeDisabled();

  const fillGroup = screen.getByText('Fill Color').closest('.layer-config-group') as HTMLElement;
  fireEvent.click(within(fillGroup).getByRole('checkbox'));
  expect(group).not.toHaveClass('disabled');
  spinbuttons.forEach(input => expect(input.closest('[inert]')).toBeNull());
  expect(within(group).getByRole('checkbox', {name: 'Fill behind pattern'})).toBeEnabled();
});

async function renderPatternByFieldConfigurator(
  rows: [string | null, number][],
  setup: (layer: Layer, dataset: KeplerTable) => void = () => undefined
) {
  const dataset = new KeplerTable({
    info: {id: 'zones', label: 'Zones'},
    color: [0, 0, 0]
  });
  await dataset.importData({
    data: {
      fields: [
        {name: 'geometry', type: 'geojson', analyzerType: 'GEOMETRY'},
        {name: 'kind', type: 'string'},
        {name: 'value', type: 'real'}
      ],
      rows: rows.map(([kind, value]) => [
        {type: 'Feature', properties: {}, geometry: polygonGeometry},
        kind,
        value
      ])
    }
  });
  const layer = new KeplerGlLayers.GeojsonLayer({
    id: 'zones',
    dataId: dataset.id,
    columns: {geojson: {value: 'geometry', fieldIdx: 0}}
  });
  layer.setInitialLayerConfig(dataset);
  setup(layer, dataset);
  layer.updateLayerVisualChannel(dataset, 'fillPattern');
  const updateLayerVisConfig = jest.fn();
  const updateLayerVisualChannelConfig = jest.fn();
  const Configurator = () => {
    const [, refresh] = React.useReducer(count => count + 1, 0);
    return (
      <LayerConfigurator
        layer={layer}
        datasets={{[dataset.id]: dataset}}
        layerTypeOptions={[]}
        openModal={jest.fn()}
        updateLayerConfig={jest.fn()}
        updateLayerType={jest.fn()}
        updateLayerVisConfig={config => {
          updateLayerVisConfig(config);
          layer.updateLayerVisConfig(config);
          refresh();
        }}
        updateLayerVisualChannelConfig={(config, channel, visConfig) => {
          updateLayerVisualChannelConfig(config, channel, visConfig);
          layer.updateLayerConfig(config);
          if (visConfig) layer.updateLayerVisConfig(visConfig);
          layer.updateLayerVisualChannel(dataset, channel);
          refresh();
        }}
        updateLayerColorUI={jest.fn()}
        updateLayerTextLabel={jest.fn()}
      />
    );
  };
  renderWithTheme(
    <IntlWrapper>
      <Configurator />
    </IntlWrapper>
  );
  const title = screen.getByText('Fill pattern');
  fireEvent.click(title);
  const group = title.closest('.layer-config-group') as HTMLElement;
  return {layer, dataset, group, updateLayerVisConfig, updateLayerVisualChannelConfig};
}

const pickPattern = (row: HTMLElement, current: string, next: string) => {
  fireEvent.click(within(row).getByText(current));
  fireEvent.click(within(document.querySelector('.list-selector') as HTMLElement).getByTitle(next));
};

test('Fill pattern offers a field to pick patterns from, even with a solid fill', async () => {
  const {layer, group, updateLayerVisualChannelConfig} = await renderPatternByFieldConfigurator([
    ['a', 1],
    ['b', 2]
  ]);
  expect(layer.config.visConfig.fillPattern).toBe('solid');
  expect(within(group).getByText('pattern based on')).toBeInTheDocument();
  // Without a field there is one layer-wide pattern and no per-value rows.
  expect(within(group).queryByText('Other values')).toBeNull();
  expect(updateLayerVisualChannelConfig).not.toHaveBeenCalled();
});

test('Fill pattern by a category lists patterns per value and saves edits as assignments', async () => {
  const {layer, group, updateLayerVisualChannelConfig} = await renderPatternByFieldConfigurator(
    [
      ['a', 1],
      ['b', 2],
      ['c', 3],
      [null, 4]
    ],
    (layer, dataset) =>
      layer.updateLayerConfig({
        fillPatternField: dataset.fields.find(field => field.name === 'kind')
      } as any)
  );
  // The layer-wide pattern becomes the pattern for values in no row.
  const otherRow = within(group)
    .getByText('Other values')
    .closest('.fill-pattern-by-value__row') as HTMLElement;
  expect(within(otherRow).getByText('Solid')).toBeInTheDocument();
  const rows = () =>
    Array.from(group.querySelectorAll('.fill-pattern-by-value__row')).slice(0, -1) as HTMLElement[];
  expect(rows().map(row => row.textContent)).toEqual([
    'Diagonal lines (/)a',
    'Diagonal lines (\\)b',
    'Cross-hatchc'
  ]);

  // Editing a row turns the automatic assignment into an explicit one.
  pickPattern(rows()[0], 'Diagonal lines (/)', 'Dots');
  expect(updateLayerVisualChannelConfig).toHaveBeenLastCalledWith(
    {fillPatternScale: SCALE_TYPES.customOrdinal},
    'fillPattern',
    {
      fillPatternRange: expect.objectContaining({
        patternMap: [
          [['a'], 'dots'],
          [['b'], 'backDiagonal'],
          [['c'], 'crossHatch']
        ]
      })
    }
  );
  expect(rows()[0].textContent).toBe('Dotsa');

  // Removing a row sends its values to "Other values"; adding one starts it empty.
  fireEvent.click(within(rows()[1]).getByRole('button', {name: 'Remove pattern'}));
  expect(layer.config.visConfig.fillPatternRange.patternMap).toEqual([
    [['a'], 'dots'],
    [['c'], 'crossHatch']
  ]);
  fireEvent.click(within(group).getByRole('button', {name: 'Add pattern'}));
  expect(layer.config.visConfig.fillPatternRange.patternMap).toEqual([
    [['a'], 'dots'],
    [['c'], 'crossHatch'],
    [[], 'diagonal']
  ]);
});

test('Fill pattern by a number lists a pattern per value range', async () => {
  const {layer, group, updateLayerVisConfig} = await renderPatternByFieldConfigurator(
    [
      ['a', 0],
      ['b', 4],
      ['c', 10]
    ],
    (layer, dataset) => {
      layer.updateLayerVisConfig({
        fillPatternRange: {patterns: ['horizontal', 'vertical'], patternMap: null}
      });
      layer.updateLayerConfig({
        fillPatternField: dataset.fields.find(field => field.name === 'value')
      } as any);
    }
  );
  expect(layer.config.fillPatternScale).toBe(SCALE_TYPES.quantize);
  const rows = Array.from(group.querySelectorAll('.fill-pattern-by-value__row')).slice(
    0,
    -1
  ) as HTMLElement[];
  expect(rows.map(row => row.textContent)).toEqual([
    'Horizontal lines0 – 5',
    'Vertical lines5 – 10'
  ]);
  pickPattern(rows[1], 'Vertical lines', 'Grid');
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({
    fillPatternRange: {patterns: ['horizontal', 'grid'], patternMap: null}
  });
});

test('Point opacity keeps its slider visible and reveals field settings from the three-dot control', async () => {
  const fields = ['lat', 'lng', 'alpha value', 'point name'].map((name, fieldIdx) => ({
    name,
    displayName: name,
    type: name === 'point name' ? 'string' : 'real',
    format: '',
    fieldIdx
  }));
  const dataset = new KeplerTable({
    info: {id: 'opacity-points', label: 'Opacity points'},
    color: [0, 0, 0]
  });
  await dataset.importData({data: {fields, rows: [[40, -70, 0.5, 'city']]}});
  const layer = new KeplerGlLayers.PointLayer({
    id: 'opacity-points-layer',
    dataId: dataset.id,
    columns: {lat: {value: 'lat', fieldIdx: 0}, lng: {value: 'lng', fieldIdx: 1}}
  });
  const updateLayerVisConfig = jest.fn(config => layer.updateLayerVisConfig(config));
  const RenderLayer = () => {
    const [, setRevision] = React.useState(0);
    return (
      <IntlWrapper>
        <LayerConfigurator
          layer={layer}
          datasets={{[dataset.id]: dataset}}
          layerTypeOptions={[]}
          openModal={jest.fn()}
          updateLayerConfig={jest.fn()}
          updateLayerType={jest.fn()}
          updateLayerVisConfig={config => {
            updateLayerVisConfig(config);
            setRevision(previous => previous + 1);
          }}
          updateLayerVisualChannelConfig={jest.fn()}
          updateLayerColorUI={jest.fn()}
          updateLayerTextLabel={jest.fn()}
        />
      </IntlWrapper>
    );
  };
  const view = render(<RenderLayer />, {
    wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
  });
  const field = screen.getByText('Opacity based on');
  const group = field.closest('.layer-config-group') as HTMLElement;
  const fillGroup = screen.getByText('Fill Color').closest('.layer-config-group');
  const opacityLabel = screen.getByText('Opacity');
  expect(opacityLabel.closest('.layer-config-group')).toBe(group);
  expect(group.parentElement?.closest('.layer-config-group')).toBe(fillGroup);
  expect(fillGroup).not.toHaveClass('collapsed');
  const opacityInput = within(group).getByRole('spinbutton');
  expect(opacityInput.closest('.layer-config-group')).toBe(group);
  expect(opacityInput).toBeVisible();
  expect(opacityInput.closest('.layer-config-group__content__collapsible')).toBeNull();
  const more = group.querySelector('.layer-config-group__action svg') as SVGElement;
  expect(more).not.toBeNull();
  expect(more.closest('.layer-config-group__header')).toBe(
    opacityLabel.closest('.layer-config-group__header')
  );
  const section = within(group);
  expect(group).toHaveClass('collapsed');
  const selector = section.getByText('Select a field');
  const content = selector.closest('.layer-config-group__content__collapsible');
  expect(content?.closest('.layer-config-group')).toBe(group);
  expect(field.closest('.layer-config-group__content__collapsible')).toBe(content);
  fireEvent.click(more);
  expect(group).not.toHaveClass('collapsed');
  expect(updateLayerVisConfig).not.toHaveBeenCalled();
  fireEvent.click(section.getByText('Select a field'));
  expect(screen.queryByText('point name')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('alpha value'));
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({
    fillOpacityField: 'alpha value',
    fillOpacityScale: 'linear',
    fillOpacityRange: [0, 1]
  });
  const rangeSection = within(screen.getByText('Opacity range (%)').parentElement as HTMLElement);
  const [minimum, maximum] = rangeSection.getAllByRole('spinbutton');
  fireEvent.change(minimum, {target: {value: '20'}});
  fireEvent.blur(minimum);
  fireEvent.change(maximum, {target: {value: '80'}});
  fireEvent.blur(maximum);
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({fillOpacityRange: [0.2, 0.8]});
  expect(minimum.closest('.layer-config-group__content__collapsible')).toBe(content);
  const updateCount = updateLayerVisConfig.mock.calls.length;
  fireEvent.click(more);
  expect(group).toHaveClass('collapsed');
  expect(opacityInput).toBeVisible();
  fireEvent.click(more);
  expect(group).not.toHaveClass('collapsed');
  expect(updateLayerVisConfig).toHaveBeenCalledTimes(updateCount);
  expect(section.getByText('alpha value')).toBeInTheDocument();
  expect(minimum).toHaveValue(20);
  expect(maximum).toHaveValue(80);
  const savedConfig = SchemaManager.getConfigToSave({
    visState: {layers: [layer], layerOrder: [layer.id]}
  });
  const [parsedLayer] = SchemaManager.parseSavedConfig(savedConfig)?.visState?.layers ?? [];
  const reopened = new KeplerGlLayers.PointLayer({dataId: dataset.id});
  expect(reopened.copyLayerConfig(reopened.config, parsedLayer.config)).toMatchObject({
    visConfig: {
      fillOpacityField: 'alpha value',
      fillOpacityScale: 'linear',
      fillOpacityRange: [0.2, 0.8]
    }
  });
  const scaleSection = within(screen.getByText('Opacity scale').parentElement as HTMLElement);
  expect(screen.getByText('Opacity scale').closest('.layer-config-group')).toBe(group);
  fireEvent.click(scaleSection.getByText('Linear'));
  fireEvent.click(screen.getByText('Raw (0–1)'));
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({fillOpacityScale: 'identity'});
  expect(screen.queryByText('Opacity range (%)')).not.toBeInTheDocument();
  fireEvent.click(scaleSection.getByText('Raw (0–1)'));
  fireEvent.click(screen.getByText('Linear'));
  expect(layer.config.visConfig.fillOpacityRange).toEqual([0.2, 0.8]);

  // A saved selection from before normalization has no scale or range keys.
  layer.updateLayerVisConfig({fillOpacityScale: undefined, fillOpacityRange: undefined});
  view.rerender(<RenderLayer />);
  expect(scaleSection.getByText('Raw (0–1)')).toBeInTheDocument();
  expect(screen.queryByText('Opacity range (%)')).not.toBeInTheDocument();
  layer.updateLayerVisConfig({filled: false});
  view.rerender(<RenderLayer />);
  expect(group).toHaveClass('disabled');
});

test('Point draw order selects a numeric field independently and survives a saved-map round trip', async () => {
  const dataset = new KeplerTable({info: {id: 'quakes'}, color: [0, 0, 0]});
  await dataset.importData({
    data: {
      fields: ['lat', 'lng', 'Magnitude', 'place'].map(name => ({
        name,
        type: name === 'place' ? 'string' : 'real'
      })),
      rows: [[10, 20, 4, 'city']]
    }
  });
  const layer = new KeplerGlLayers.PointLayer({dataId: dataset.id});
  layer.config.columns.lat = {value: 'lat', fieldIdx: 0};
  layer.config.columns.lng = {value: 'lng', fieldIdx: 1};
  const props = {
    layer,
    datasets: {[dataset.id]: dataset},
    layerTypeOptions: [],
    openModal: jest.fn(),
    updateLayerConfig: jest.fn(),
    updateLayerType: jest.fn(),
    updateLayerVisualChannelConfig: jest.fn(),
    updateLayerColorUI: jest.fn(),
    updateLayerTextLabel: jest.fn()
  };
  function Configurator() {
    const [, refresh] = React.useReducer(count => count + 1, 0);
    return (
      <LayerConfigurator
        {...props}
        updateLayerVisConfig={config => {
          layer.updateLayerVisConfig(config);
          refresh();
        }}
      />
    );
  }
  renderWithTheme(
    <IntlWrapper>
      <Configurator />
    </IntlWrapper>
  );
  const group = within(
    screen.getByText('Draw order').closest('.layer-config-group') as HTMLElement
  );
  const toggle = group.getByRole('checkbox');
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  fireEvent.click(group.getByText('Select a field'));
  expect(screen.queryByText('place')).toBeNull();
  fireEvent.click(screen.getByText('Magnitude'));
  expect(layer.config.visConfig).toMatchObject({
    drawOrderEnabled: true,
    drawOrderField: 'Magnitude'
  });
  const saved = SchemaManager.getConfigToSave({
    visState: {layers: [layer], layerOrder: [layer.id]}
  });
  const [parsed] = SchemaManager.parseSavedConfig(saved)?.visState?.layers ?? [];
  const reopened = new KeplerGlLayers.PointLayer({dataId: dataset.id});
  expect(reopened.copyLayerConfig(reopened.config, parsed.config)).toMatchObject({
    visConfig: {drawOrderEnabled: true, drawOrderField: 'Magnitude'}
  });
  fireEvent.click(toggle);
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(group.getByText('Magnitude')).toBeInTheDocument();
});

function renderColumnConfigurator(layer: Layer, dataset: KeplerTable) {
  const updateLayerVisConfig = jest.fn();
  const updateLayerConfig = jest.fn();
  const updateLayerTextLabel = jest.fn();
  const view = renderWithTheme(
    <IntlWrapper>
      <LayerConfigurator
        layer={layer}
        datasets={{[dataset.id]: dataset}}
        layerTypeOptions={[]}
        openModal={jest.fn()}
        updateLayerConfig={updateLayerConfig}
        updateLayerType={jest.fn()}
        updateLayerVisConfig={updateLayerVisConfig}
        updateLayerVisualChannelConfig={jest.fn()}
        updateLayerColorUI={jest.fn()}
        updateLayerTextLabel={updateLayerTextLabel}
      />
    </IntlWrapper>
  );
  return {view, updateLayerConfig, updateLayerTextLabel, updateLayerVisConfig};
}

test('trip shortest-path routing is off until enabled in the layer panel', async () => {
  const dataset = new KeplerTable({info: {id: 'trips', label: 'Trips'}, color: [0, 0, 0]});
  await dataset.importData({
    data: {
      fields: [{name: 'route', type: 'geojson', analyzerType: 'GEOMETRY'}],
      rows: [
        [
          {
            type: 'LineString',
            coordinates: [
              [100, 0, 0, 0],
              [-90, 0, 0, 60]
            ]
          }
        ]
      ]
    }
  });
  const layer = new KeplerGlLayers.TripLayer({
    id: 'trip',
    dataId: dataset.id,
    columns: {geojson: {value: 'route', fieldIdx: 0}}
  });
  layer.setInitialLayerConfig(dataset);
  const {updateLayerVisConfig} = renderColumnConfigurator(layer, dataset);
  const toggle = screen.getByLabelText('Use shortest path');
  const group = toggle.closest<HTMLElement>('.layer-config-group')!;
  fireEvent.click(group.querySelector<HTMLElement>('.layer-config-group__action svg')!);
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({useShortestPath: true});
});

test('label captions update only their own map when both maps use the same saved layer ID', async () => {
  const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
  const fields = [{name: 'city', displayName: 'City', type: 'string', format: '', fieldIdx: 0}];
  await dataset.importData({data: {fields, rows: [['Oakland']]}});

  function openMapEditor() {
    const layer = new KeplerGlLayers.PointLayer({id: 'saved-points', dataId: dataset.id});
    layer.updateLayerConfig({
      textLabel: [{...layer.config.textLabel[0], field: dataset.fields[0]}]
    });
    const {view, updateLayerTextLabel} = renderColumnConfigurator(layer, dataset);
    const labels = within(view.container);
    fireEvent.click(labels.getByRole('button', {name: 'Show label settings'}));
    fireEvent.click(labels.getByRole('button', {name: 'Effects'}));
    return {labels, updateLayerTextLabel};
  }

  const first = openMapEditor();
  const second = openMapEditor();
  fireEvent.click(second.labels.getByText('Hide overlapping labels'));
  fireEvent.click(second.labels.getByText('Background'));
  expect(second.updateLayerTextLabel.mock.calls).toEqual([
    ['all', 'collisionEnabled', true],
    [0, 'background', true]
  ]);
  expect(first.updateLayerTextLabel).not.toHaveBeenCalled();
});

test('lists a label with several fields as one entry that can be styled or replaced', async () => {
  const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
  const fields = ['name', 'city'].map((name, fieldIdx) => ({
    name,
    displayName: name === 'city' ? 'City' : name,
    type: 'string',
    format: '',
    fieldIdx
  }));
  await dataset.importData({data: {fields, rows: [['Pier', 'San Francisco']]}});
  const layer = new KeplerGlLayers.PointLayer({dataId: dataset.id});
  const [name, city] = dataset.fields;
  layer.updateLayerConfig({
    textLabel: [{...layer.config.textLabel[0], field: [{field: name}, {field: city}], size: 21}]
  });
  const {updateLayerTextLabel} = renderColumnConfigurator(layer, dataset);
  const labels = within(
    screen.getByText(/^labels$/i).closest('.layer-config-group') as HTMLElement
  );

  fireEvent.click(labels.getByRole('button', {name: 'Show label settings'}));
  expect(labels.getByText('name, City')).toBeInTheDocument();
  expect(labels.getByLabelText('Font size')).toHaveValue(21);

  fireEvent.click(labels.getByRole('button', {name: 'Change field for name, City'}));
  const picker = document.querySelector<HTMLElement>('.list-selector')!;
  fireEvent.click(within(picker).getByText('City'));
  expect(updateLayerTextLabel).toHaveBeenLastCalledWith(0, 'field', city);
  fireEvent.click(labels.getByRole('button', {name: 'Remove label for name, City'}));
  expect(updateLayerTextLabel).toHaveBeenLastCalledWith(0, 'field', null);
});

test('switches saved point labels by keyboard and lets the whole editor scroll with the sidebar', async () => {
  const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
  const fields = ['name', 'city', 'region', 'category'].map((name, fieldIdx) => ({
    name,
    displayName: name,
    type: 'string',
    format: '',
    fieldIdx
  }));
  await dataset.importData({data: {fields, rows: [['Pier', 'San Francisco', 'Bay Area', 'Stop']]}});
  const layer = new KeplerGlLayers.PointLayer({dataId: dataset.id});
  layer.updateLayerConfig({
    textLabel: [
      {...layer.config.textLabel[0], field: null},
      ...dataset.fields.map((field, index) => ({
        ...layer.config.textLabel[0],
        field,
        size: 10 + index
      }))
    ]
  });
  renderColumnConfigurator(layer, dataset);

  const group = screen.getByText(/^labels$/i).closest('.layer-config-group') as HTMLElement;
  const labels = within(group);
  const user = userEvent.setup();
  const toggle = labels.getByRole('button', {name: 'Show label settings', expanded: false});
  expect(labels.queryByLabelText('Font size')).not.toBeInTheDocument();
  toggle.focus();
  await user.keyboard('{Enter}');
  expect(labels.getByLabelText('Font size')).toHaveValue(10);
  const picker = labels.getByRole('button', {name: 'name'});
  picker.focus();
  await user.keyboard('{Enter}');
  // The Kepler typeahead reads the browser's keyCode for navigation.
  fireEvent.keyDown(document.activeElement!, {key: 'ArrowUp', keyCode: 38});
  fireEvent.keyDown(document.activeElement!, {key: 'Enter', keyCode: 13});
  expect(labels.getByRole('button', {name: 'category'})).toHaveFocus();
  const size = labels.getByLabelText('Font size');
  expect(size).toHaveValue(13);
  // No container between the editor and the layer group should clip or scroll the controls.
  for (let el = size.parentElement; el && group.contains(el); el = el.parentElement) {
    const {maxHeight, overflow, overflowY} = getComputedStyle(el);
    expect(maxHeight || 'none').toBe('none');
    expect(overflowY || overflow || 'visible').toBe('visible');
  }
  await user.keyboard('{Enter}{Escape}');
  expect(labels.getByRole('button', {name: 'category', expanded: false})).toHaveFocus();
  expect(size).toHaveValue(13);

  await user.tab();
  const edit = labels.getByRole('button', {name: 'Change field for category'});
  expect(edit).toHaveFocus();
  await user.keyboard('{Enter}{Escape}');
  expect(edit).toHaveFocus();
  expect(size).toHaveValue(13);
  await user.tab();
  expect(labels.getByRole('button', {name: 'Remove label for category'})).toHaveFocus();
  await user.tab({shift: true});
  expect(edit).toHaveFocus();
  await user.tab({shift: true});
  expect(labels.getByRole('button', {name: 'category'})).toHaveFocus();

  await user.click(labels.getByRole('button', {name: 'Placement'}));
  await user.click(toggle);
  expect(labels.queryByRole('button', {name: 'category'})).not.toBeInTheDocument();
  expect(labels.getByRole('button', {name: 'Add label'})).toBeEnabled();
  await user.click(labels.getByText(/^labels$/i));
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(labels.getByRole('button', {name: 'category'})).toBeInTheDocument();
  expect(labels.getByRole('button', {name: 'Placement', pressed: true})).toBeInTheDocument();
});

test.each([
  {columnMode: 'LAT_LNG', endpoint: 'source name', savedCount: null},
  {columnMode: 'H3', endpoint: 'source H3', savedCount: {value: 'route label', fieldIdx: 2}}
])(
  'Flow filters only the Count options in $columnMode mode',
  async ({columnMode, endpoint, savedCount}) => {
    const fields = [
      {name: 'weight', type: 'integer'},
      {name: 'fraction', type: 'real'},
      {name: 'route label', type: 'string'},
      {name: 'enabled', type: 'boolean'}
    ].map((field, fieldIdx) => ({...field, displayName: field.name, format: '', fieldIdx}));
    const dataset = new KeplerTable({info: {id: 'flows', label: 'Flows'}, color: [0, 0, 0]});
    await dataset.importData({data: {fields, rows: [[5, 0.5, 'A-B', true]]}});
    const layer = new KeplerGlLayers.FlowLayer({
      dataId: dataset.id,
      columnMode,
      columns: savedCount ? {count: savedCount} : undefined
    });
    const {view, updateLayerConfig} = renderColumnConfigurator(layer, dataset);
    const panel = view.container
      .querySelector('.layer-column-mode-panel input:checked')!
      .closest<HTMLElement>('.layer-column-mode-panel')!;
    const openPicker = (container: HTMLElement, selection = 'Select a field') => {
      fireEvent.click(within(container).getByText(selection));
      return within(document.querySelector<HTMLElement>('.list-selector')!);
    };

    expect(updateLayerConfig).not.toHaveBeenCalled();
    const countGroup = screen.getByText('count').closest<HTMLElement>('.layer-config-group')!;
    const options = openPicker(countGroup, savedCount?.value);
    expect(options.getByText('weight')).toBeInTheDocument();
    expect(options.queryByText('route label')).not.toBeInTheDocument();
    expect(options.queryByText('enabled')).not.toBeInTheDocument();
    fireEvent.click(options.getByText('fraction'));
    expect(updateLayerConfig).toHaveBeenCalledWith({
      columns: expect.objectContaining({
        count: expect.objectContaining({value: 'fraction', fieldIdx: 1})
      })
    });
    const endpointRow = within(panel)
      .getByText(endpoint, {exact: false})
      .closest<HTMLElement>('.layer-config__column__selector')!;
    expect(openPicker(endpointRow).getByText('route label')).toBeInTheDocument();
  }
);

test('Flow Count can be assigned after an endpoint-only column update', async () => {
  const fields = [
    {name: 'origin', type: 'string'},
    {name: 'destination', type: 'string'},
    {name: 'trips', type: 'integer'}
  ].map((field, fieldIdx) => ({...field, displayName: field.name, format: '', fieldIdx}));
  const dataset = new KeplerTable({info: {id: 'flows', label: 'Flows'}, color: [0, 0, 0]});
  await dataset.importData({data: {fields, rows: [['8928308280fffff', '8928308280bffff', 5]]}});
  const layer = new KeplerGlLayers.FlowLayer({dataId: dataset.id, columnMode: 'H3'});
  const endpoints = {
    sourceH3: {value: 'origin', fieldIdx: 0},
    targetH3: {value: 'destination', fieldIdx: 1}
  };
  const state = layerConfigChangeUpdater(
    {...INITIAL_VIS_STATE, datasets: {[dataset.id]: dataset}, layers: [layer]},
    layerConfigChange(layer, {columns: endpoints})
  );
  const {updateLayerConfig} = renderColumnConfigurator(state.layers[0], dataset);
  const count = screen.getByText('count').closest<HTMLElement>('.layer-config-group')!;
  expect(updateLayerConfig).not.toHaveBeenCalled();
  fireEvent.click(within(count).getByText('Select a field'));
  fireEvent.click(screen.getByText('trips'));
  expect(updateLayerConfig).toHaveBeenCalledWith({
    columns: expect.objectContaining({
      ...endpoints,
      count: expect.objectContaining({value: 'trips', fieldIdx: 2})
    })
  });
});

async function makeTripDataset() {
  const dataset = new KeplerTable({info: {id: 'trips', label: 'Trips'}, color: [0, 0, 0]});
  const fields = [
    'origin lat',
    'origin lng',
    'destination lat',
    'destination lng',
    'passengers'
  ].map((name, fieldIdx) => ({name, displayName: name, type: 'real', format: '', fieldIdx}));
  await dataset.importData({data: {fields, rows: [[40, -70, 41, -71, 5]]}});
  return dataset;
}

test.each([
  {
    LayerClass: KeplerGlLayers.FlowLayer,
    picker: 'count',
    column: 'count',
    position: ['lat0', 'lng0', 'lat1', 'lng1']
  },
  {
    LayerClass: KeplerGlLayers.ContourLayer,
    picker: 'Weight',
    column: 'value',
    position: ['lat', 'lng']
  }
])(
  'restores the $picker field selected in the configurator after saving',
  async ({LayerClass, picker, column, position}) => {
    const dataset = await makeTripDataset();
    const columns = Object.fromEntries(
      position.map((key, fieldIdx) => [key, {value: dataset.fields[fieldIdx].name, fieldIdx}])
    );
    const layer = new LayerClass({dataId: dataset.id, columns});
    const {view, updateLayerConfig} = renderColumnConfigurator(layer, dataset);
    updateLayerConfig.mockImplementation(config => layer.updateLayerConfig(config));
    const group = screen.getByText(picker).closest<HTMLElement>('.layer-config-group')!;
    fireEvent.keyDown(within(group).getByRole('button'), {key: 'Enter'});
    fireEvent.click(screen.getByText('passengers'));
    view.unmount();

    const saved = SchemaManager.getConfigToSave({
      visState: {layers: [layer], layerOrder: [layer.id]}
    });
    const [parsed] = SchemaManager.parseSavedConfig(saved)?.visState?.layers ?? [];
    const restored = validateLayerWithData(dataset, parsed, INITIAL_VIS_STATE.layerClasses, {
      throwOnError: true
    });
    expect(restored?.config.columns[column]).toMatchObject({value: 'passengers', fieldIdx: 4});
    renderColumnConfigurator(restored!, dataset);
    const reopenedGroup = screen.getByText(picker).closest<HTMLElement>('.layer-config-group')!;
    expect(within(reopenedGroup).getByText('passengers')).toBeInTheDocument();
  }
);

test('Icon help is a named button in each column mode', async () => {
  const dataset = await makeTripDataset();
  renderColumnConfigurator(new KeplerGlLayers.IconLayer({dataId: dataset.id}), dataset);
  expect(screen.getByRole('button', {name: 'How to: Point Columns'})).toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'How to: GeoJSON'})).toBeInTheDocument();
});

test('a custom layer can assign its own count column from the source panel', async () => {
  class CustomFlowLayer extends KeplerGlLayers.FlowLayer {
    get type() {
      return 'custom-flow';
    }
  }
  const dataset = await makeTripDataset();
  const layer = new CustomFlowLayer({dataId: dataset.id});
  const {view, updateLayerConfig} = renderColumnConfigurator(layer, dataset);
  const panel = view.container
    .querySelector('.layer-column-mode-panel input:checked')!
    .closest<HTMLElement>('.layer-column-mode-panel')!;
  const row = within(panel)
    .getByText('count')
    .closest<HTMLElement>('.layer-config__column__selector')!;
  fireEvent.click(within(row).getByText('Select a field'));
  fireEvent.click(screen.getByText('passengers'));
  expect(updateLayerConfig).toHaveBeenCalledWith({
    columns: expect.objectContaining({
      count: expect.objectContaining({value: 'passengers', fieldIdx: 4})
    })
  });
});

test('a saved text Count can be cleared when there are no numeric fields', async () => {
  const dataset = new KeplerTable({info: {id: 'flows', label: 'Flows'}, color: [0, 0, 0]});
  const fields = ['origin', 'destination'].map((name, fieldIdx) => ({
    name,
    displayName: name,
    type: 'string',
    format: '',
    fieldIdx
  }));
  await dataset.importData({data: {fields, rows: [['8928308280fffff', '8928308280bffff']]}});
  const endpoints = {
    sourceH3: {value: 'origin', fieldIdx: 0},
    targetH3: {value: 'destination', fieldIdx: 1}
  };
  const layer = new KeplerGlLayers.FlowLayer({
    dataId: dataset.id,
    columnMode: 'H3',
    columns: {...endpoints, count: endpoints.sourceH3}
  });
  const {updateLayerConfig} = renderColumnConfigurator(layer, dataset);
  const group = screen.getByText('count').closest<HTMLElement>('.layer-config-group')!;
  expect(within(group).getByText('origin')).toBeInTheDocument();
  expect(updateLayerConfig).not.toHaveBeenCalled();
  fireEvent.click(group.querySelector('.data-ex-icons-delete')!);
  expect(updateLayerConfig).toHaveBeenCalledWith({
    columns: expect.objectContaining({
      ...endpoints,
      count: expect.objectContaining({value: null, fieldIdx: -1})
    })
  });
});

test('bitmap controls rotate, refine and reset the active warp', () => {
  const dataset = new KeplerTable({info: {id: 'scan', label: 'Scan'}, color: [0, 0, 0]});
  const layer = new KeplerGlLayers.BitmapOverlayLayer({dataId: dataset.id});
  const other = new KeplerGlLayers.BitmapOverlayLayer({dataId: dataset.id});
  other.updateLayerVisConfig({editBounds: true});
  let state = {
    ...INITIAL_VIS_STATE,
    datasets: {[dataset.id]: dataset},
    layers: [layer, other] as Layer[]
  };
  function Controls() {
    const [, refresh] = React.useReducer(n => n + 1, 0);
    return (
      <IntlWrapper>
        <LayerConfigurator
          layer={layer}
          datasets={state.datasets}
          layerTypeOptions={[]}
          openModal={jest.fn()}
          updateLayerType={jest.fn()}
          updateLayerConfig={jest.fn()}
          updateLayerColorUI={jest.fn()}
          updateLayerTextLabel={jest.fn()}
          updateLayerVisualChannelConfig={jest.fn()}
          updateLayerVisConfig={config => {
            state = layerVisConfigChangeUpdater(state, layerVisConfigChange(layer, config));
            refresh();
          }}
        />
      </IntlWrapper>
    );
  }
  renderWithTheme(<Controls />);
  const angle = within(
    screen.getByText('Rotation').closest('.side-panel-section') as HTMLElement
  ).getByRole('spinbutton');
  fireEvent.change(angle, {target: {value: '-37.5'}});
  fireEvent.blur(angle);
  expect(layer.config.visConfig.rotation).toBe(-37.5);
  const modes = screen.getByRole('group', {name: 'Edit on map'});
  expect(within(modes).getByRole('button', {name: 'Off'})).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(within(modes).getByRole('button', {name: 'Warp'}));
  expect(within(modes).getByRole('button', {name: 'Warp'})).toHaveAttribute('aria-pressed', 'true');
  expect(other.config.visConfig.editBounds).toBe(false);
  fireEvent.click(screen.getByRole('button', {name: 'Refine to 5 × 5'}));
  expect(layer.config.visConfig.warpGrid.points).toHaveLength(25);
  fireEvent.click(screen.getByRole('button', {name: 'Reset warp'}));
  expect(layer.config.visConfig.warpGrid).toEqual({});
  expect(angle).toHaveValue(-37.5);
  fireEvent.click(within(modes).getByRole('button', {name: 'Align'}));
  expect(layer.config.visConfig).toMatchObject({alignMode: true, editWarp: false});
  expect(within(modes).getByRole('button', {name: 'Warp'})).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  expect(screen.queryByRole('button', {name: 'Reset warp'})).toBeNull();
  fireEvent.click(within(modes).getByRole('button', {name: 'Move'}));
  expect(layer.config.visConfig).toMatchObject({editBounds: true, alignMode: false});
  fireEvent.click(within(modes).getByRole('button', {name: 'Off'}));
  expect(layer.config.visConfig).toMatchObject({
    editBounds: false,
    alignMode: false,
    editWarp: false
  });
});

describe('bitmap image source edits', () => {
  const OLD_URL = 'https://example.com/old.png';

  type ImageMetadata = {imageUrl?: string; isDataUri?: boolean};

  function makeImageDataset(id: string, metadata: ImageMetadata) {
    const dataset = new KeplerTable({info: {id, label: id}, color: [0, 0, 0]});
    dataset.type = DatasetType.BITMAP;
    dataset.metadata = metadata as any;
    return dataset;
  }

  function renderImageSource(metadata: ImageMetadata, otherMetadata: ImageMetadata = {}) {
    const dataset = makeImageDataset('scan', metadata);
    const other = makeImageDataset('other scan', otherMetadata);
    const layer = new KeplerGlLayers.BitmapOverlayLayer({dataId: dataset.id});
    const updateLayerVisConfig = jest.fn();
    const Panel = () => {
      const [, refresh] = React.useReducer((revision: number) => revision + 1, 0);
      return (
        <IntlWrapper>
          <LayerConfigurator
            layer={layer}
            datasets={{[dataset.id]: dataset, [other.id]: other}}
            layerTypeOptions={[]}
            openModal={jest.fn()}
            updateLayerConfig={config => {
              layer.updateLayerConfig(config);
              refresh();
            }}
            updateLayerType={jest.fn()}
            updateLayerVisConfig={config => {
              updateLayerVisConfig(config);
              refresh();
            }}
            updateLayerVisualChannelConfig={jest.fn()}
            updateLayerColorUI={jest.fn()}
            updateLayerTextLabel={jest.fn()}
          />
        </IntlWrapper>
      );
    };
    const {container} = renderWithTheme(<Panel />);
    return {
      updateLayerVisConfig,
      urlInput: screen.getByPlaceholderText('Image URL (PNG, JPEG, etc.)'),
      fileInput: container.querySelector('input[type="file"]') as HTMLInputElement
    };
  }

  test('emptying the URL clears the image once editing ends', async () => {
    const user = userEvent.setup();
    const metadata = {imageUrl: OLD_URL, isDataUri: false};
    const {updateLayerVisConfig, urlInput} = renderImageSource(metadata);

    await user.clear(urlInput);
    expect(metadata.imageUrl).toBe(OLD_URL);
    await user.tab();
    expect(metadata).toEqual({imageUrl: '', isDataUri: false});
    expect(updateLayerVisConfig).toHaveBeenCalledTimes(1);

    // The field is already empty now, so leaving it again changes nothing.
    fireEvent.blur(urlInput);
    expect(updateLayerVisConfig).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['there is no image', {}],
    ['a local file is loaded', {imageUrl: 'data:image/png;base64,AAAA', isDataUri: true}]
  ])('leaving an empty URL changes nothing when %s', (_, initial) => {
    const metadata = {...initial};
    const {updateLayerVisConfig, urlInput} = renderImageSource(metadata);
    expect(urlInput).toHaveValue('');
    fireEvent.blur(urlInput);
    expect(metadata).toEqual(initial);
    expect(updateLayerVisConfig).not.toHaveBeenCalled();
  });

  test.each([
    ['has a URL', {imageUrl: OLD_URL, isDataUri: false}],
    ['has no image', {imageUrl: '', isDataUri: false}]
  ])('switching from a dataset that %s keeps the image of the next one', (_, initial) => {
    const metadata = {...initial};
    const nextUrl = 'https://example.com/next.png';
    const otherMetadata = {imageUrl: nextUrl, isDataUri: false};
    renderImageSource(metadata, otherMetadata);
    fireEvent.keyDown(screen.getByRole('button', {name: 'scan'}), {key: 'Enter'});
    fireEvent.click(screen.getByText('other scan'));

    const urlInput = screen.getByPlaceholderText('Image URL (PNG, JPEG, etc.)');
    expect(urlInput).toHaveValue(nextUrl);
    fireEvent.blur(urlInput);
    expect(otherMetadata.imageUrl).toBe(nextUrl);
    expect(metadata).toEqual(initial);
  });

  test('the same file can be selected again after clearing it', async () => {
    const user = userEvent.setup();
    const metadata: ImageMetadata = {};
    const {fileInput} = renderImageSource(metadata);
    const file = new File(['pixels'], 'scan.png', {type: 'image/png'});

    // Like a browser, upload() fires no change event if the input already holds this file.
    await user.upload(fileInput, file);
    await user.click(await screen.findByRole('button', {name: 'Clear image'}));
    expect(metadata).toEqual({imageUrl: '', isDataUri: false});

    await user.upload(fileInput, file);
    expect(await screen.findByRole('button', {name: 'Clear image'})).toBeInTheDocument();
    expect(metadata).toEqual({
      imageUrl: expect.stringMatching(/^data:image\/png;base64,/),
      isDataUri: true
    });
  });
});

describe('bitmap Fit to view', () => {
  const OriginalImage = window.Image;
  const mapState = {latitude: 37.75, longitude: -122.4, zoom: 10, width: 1024, height: 512};
  let imageSize: {width: number; height: number} | null;
  // When set, images wait here until the test finishes loading them.
  let deferred: {onload: (() => void) | null}[] | null;

  beforeEach(() => {
    imageSize = {width: 100, height: 100};
    deferred = null;
    // jsdom does not decode images; report the size, or an error, once src is set.
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_url: string) {
        if (deferred) {
          this.naturalWidth = 400;
          this.naturalHeight = 100;
          deferred.push(this);
        } else if (imageSize) {
          this.naturalWidth = imageSize.width;
          this.naturalHeight = imageSize.height;
          this.onload?.();
        } else {
          this.onerror?.();
        }
      }
    }
    window.Image = FakeImage as unknown as typeof Image;
  });

  afterEach(() => {
    window.Image = OriginalImage;
  });

  function renderBitmap(props: {imageUrl?: string; mapState?: Record<string, any>}) {
    const dataset = new KeplerTable({info: {id: 'scan', label: 'Scan'}, color: [0, 0, 0]});
    dataset.metadata = {imageUrl: props.imageUrl} as any;
    const layer = new KeplerGlLayers.BitmapOverlayLayer({dataId: dataset.id});
    const updateLayerVisConfig = jest.fn();
    const element = () => (
      <IntlWrapper>
        <LayerConfigurator
          layer={layer}
          datasets={{[dataset.id]: dataset}}
          layerTypeOptions={[]}
          openModal={jest.fn()}
          updateLayerType={jest.fn()}
          updateLayerConfig={jest.fn()}
          updateLayerColorUI={jest.fn()}
          updateLayerTextLabel={jest.fn()}
          updateLayerVisualChannelConfig={jest.fn()}
          updateLayerVisConfig={updateLayerVisConfig}
          mapState={props.mapState as any}
        />
      </IntlWrapper>
    );
    const {rerender} = render(element(), {
      wrapper: ({children}) => <ThemeProvider theme={theme}>{children}</ThemeProvider>
    });
    // The Image Source section replaces the image in the dataset metadata, then re-renders.
    const replaceImage = (imageUrl: string) => {
      dataset.metadata = {imageUrl} as any;
      rerender(element());
    };
    return Object.assign(updateLayerVisConfig, {replaceImage});
  }

  test('places the image in the current view at its aspect ratio', () => {
    const update = renderBitmap({imageUrl: 'https://example.com/scan.png', mapState});
    fireEvent.click(screen.getByRole('button', {name: 'Fit to view'}));
    const fitted = getBitmapBoundsFromMapState(mapState as any, {width: 100, height: 100});
    expect(fitted).not.toEqual(getBitmapBoundsFromMapState(mapState as any));
    const [west, south, east, north] = fitted as number[];
    expect(update).toHaveBeenCalledWith({
      boundsWest: west,
      boundsSouth: south,
      boundsEast: east,
      boundsNorth: north
    });
  });

  test('places the image in half the current view, centered', () => {
    const update = renderBitmap({imageUrl: 'https://example.com/scan.png', mapState});
    fireEvent.click(screen.getByRole('button', {name: 'Fit to half view'}));
    const [fullWest, , fullEast] = getBitmapBoundsFromMapState(mapState as any, {
      width: 100,
      height: 100
    }) as number[];
    const {boundsWest, boundsSouth, boundsEast, boundsNorth} = update.mock.calls[0][0];
    expect(boundsEast - boundsWest).toBeCloseTo((fullEast - fullWest) / 2, 6);
    expect((boundsEast + boundsWest) / 2).toBeCloseTo(mapState.longitude, 6);
    expect(boundsSouth).toBeLessThan(mapState.latitude);
    expect(boundsNorth).toBeGreaterThan(mapState.latitude);
  });

  test('places the image in half of the first viewport of an unsynced split map', () => {
    const viewport = {latitude: 40.7, longitude: -74, zoom: 9, width: 512, height: 512};
    const splitMapState = {
      ...mapState,
      isSplit: true,
      isViewportSynced: false,
      splitMapViewports: [viewport, {...viewport, longitude: 2.35, latitude: 48.85}]
    };
    const update = renderBitmap({
      imageUrl: 'https://example.com/scan.png',
      mapState: splitMapState
    });
    fireEvent.click(screen.getByRole('button', {name: 'Fit to half view'}));
    const [fullWest, , fullEast] = getBitmapBoundsFromMapState(splitMapState as any, {
      width: 100,
      height: 100
    }) as number[];
    const {boundsWest, boundsEast} = update.mock.calls[0][0];
    expect(boundsEast - boundsWest).toBeCloseTo((fullEast - fullWest) / 2, 6);
    expect((boundsEast + boundsWest) / 2).toBeCloseTo(viewport.longitude, 6);
  });

  test('ignores a fit still loading when the image is replaced', () => {
    deferred = [];
    const update = renderBitmap({imageUrl: 'https://example.com/slow.png', mapState});
    fireEvent.click(screen.getByRole('button', {name: 'Fit to view'}));
    expect(deferred).toHaveLength(1);
    update.replaceImage('https://example.com/other.png');
    deferred[0].onload?.();
    expect(update).not.toHaveBeenCalled();
  });

  test('fills the view when the image cannot be decoded', () => {
    imageSize = null;
    const update = renderBitmap({imageUrl: 'https://example.com/broken.png', mapState});
    fireEvent.click(screen.getByRole('button', {name: 'Fit to view'}));
    const [west, south, east, north] = getBitmapBoundsFromMapState(mapState as any) as number[];
    expect(update).toHaveBeenCalledWith({
      boundsWest: west,
      boundsSouth: south,
      boundsEast: east,
      boundsNorth: north
    });
  });

  test('is disabled without an image', () => {
    renderBitmap({mapState});
    expect(screen.getByRole('button', {name: 'Fit to view'})).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Fit to half view'})).toBeDisabled();
  });

  test('is disabled without a map view', () => {
    renderBitmap({imageUrl: 'https://example.com/scan.png'});
    expect(screen.getByRole('button', {name: 'Fit to view'})).toBeDisabled();
    expect(screen.getByRole('button', {name: 'Fit to half view'})).toBeDisabled();
  });

  test('keeps typed bounds collapsed until the Bounds group is opened', () => {
    const update = renderBitmap({imageUrl: 'https://example.com/scan.png', mapState});
    const boundsLabel = screen.getByText('Bounds');
    const group = boundsLabel.closest('.layer-config-group');
    const west = within(
      screen.getByText('West').closest('.side-panel-section') as HTMLElement
    ).getByRole('spinbutton', {hidden: true});
    expect(group).toHaveClass('collapsed');
    expect(west).not.toBeVisible();
    const collapsible = west.closest('.layer-config-group__content__collapsible');
    expect(collapsible?.closest('.layer-config-group')).toBe(group);
    expect(
      screen.getByLabelText('Show Bounds').closest('.layer-config-group__content__collapsible')
    ).toBeNull();

    fireEvent.click(boundsLabel);
    expect(group).not.toHaveClass('collapsed');
    expect(west).toBeVisible();
    fireEvent.change(west, {target: {value: '-122.5'}});
    fireEvent.blur(west);
    expect(update).toHaveBeenLastCalledWith({boundsWest: -122.5});
  });
});

test('Zarr layers keep hover off until Allow hover is switched on', () => {
  const layer = new KeplerGlLayers.ZarrLayer({dataId: 'zarr'});
  const updateLayerVisConfig = jest.fn(config => layer.updateLayerVisConfig(config));
  renderWithTheme(
    <IntlWrapper>
      <LayerConfigurator
        layer={layer}
        datasets={{}}
        layerTypeOptions={[]}
        openModal={jest.fn()}
        updateLayerConfig={jest.fn()}
        updateLayerType={jest.fn()}
        updateLayerVisConfig={updateLayerVisConfig}
        updateLayerVisualChannelConfig={jest.fn()}
        updateLayerColorUI={jest.fn()}
        updateLayerTextLabel={jest.fn()}
      />
    </IntlWrapper>
  );
  const group = screen.getByText('Interaction').closest('.layer-config-group') as HTMLElement;
  const allowHover = within(group).getByRole('checkbox');

  expect(allowHover).not.toBeChecked();
  fireEvent.click(allowHover);
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({allowHover: true});
});

test('ArcGIS layers can switch to a sublayer and back to the default view', () => {
  const defaultView = {name: '', title: 'Default view'};
  const states = {name: '2', title: 'States'};
  const table = new KeplerTable({
    info: {id: 'arcgis', type: 'arcgis-image', label: 'USA'},
    color: [0, 0, 0],
    metadata: {queryable: false, layers: [defaultView, states]}
  });
  const layer = new KeplerGlLayers.ArcGISImageLayer({dataId: 'arcgis'});
  const updateLayerVisConfig = jest.fn(config => layer.updateLayerVisConfig(config));
  const Panel = () => {
    const [, setRevision] = React.useState(0);
    return (
      <IntlWrapper>
        <LayerConfigurator
          layer={layer}
          datasets={{arcgis: table}}
          layerTypeOptions={[]}
          openModal={jest.fn()}
          updateLayerConfig={jest.fn()}
          updateLayerType={jest.fn()}
          updateLayerVisConfig={config => {
            updateLayerVisConfig(config);
            setRevision(revision => revision + 1);
          }}
          updateLayerVisualChannelConfig={jest.fn()}
          updateLayerColorUI={jest.fn()}
          updateLayerTextLabel={jest.fn()}
        />
      </IntlWrapper>
    );
  };
  renderWithTheme(<Panel />);
  // The service cannot be queried, so there is no hover switch to offer.
  expect(screen.queryByText('Interaction')).not.toBeInTheDocument();

  const pick = (current: string, next: string) => {
    const selector = screen.getByText(current).closest('.item-selector') as HTMLElement;
    fireEvent.keyDown(selector, {key: 'Enter'});
    fireEvent.click(screen.getByText(next));
  };
  pick('Default view', 'States');
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({arcgisLayer: states});
  pick('States', 'Default view');
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({arcgisLayer: defaultView});
});

test('H3 offset by field can switch to a scaled range with extrusion off', async () => {
  const table = new KeplerTable({info: {id: 'terrain', label: 'Terrain'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [
        {name: 'hex_id', type: 'h3', analyzerType: 'H3'},
        {name: 'elevation', type: 'integer', analyzerType: 'INT'}
      ],
      rows: [['8928308280fffff', 123]]
    }
  });
  const layer = new KeplerGlLayers.H3Layer({
    id: 'terrain',
    dataId: table.id,
    columns: {hex_id: {value: 'hex_id', fieldIdx: 0}}
  });

  layer.updateLayerConfig({elevationOffsetField: table.fields[1]});
  const {updateLayerVisConfig} = renderColumnConfigurator(layer, table);
  expect(layer.config.visConfig.enable3d).toBe(false);
  const fixed = screen.getByLabelText('Fixed elevation');
  expect(fixed).toBeChecked();
  fireEvent.click(fixed);
  expect(updateLayerVisConfig).toHaveBeenCalledWith({fixedElevation: false});
});

/** Render the configurator, apply visual changes to the layer and rerender like the app does. */
function renderLiveConfigurator(
  layer: Layer,
  dataset: KeplerTable,
  props: Partial<React.ComponentProps<typeof LayerConfigurator>> = {}
) {
  const updateLayerVisConfig = jest.fn(config => layer.updateLayerVisConfig(config));
  const updateLayerConfig = jest.fn(config => layer.updateLayerConfig(config));
  const updateLayerVisualChannelConfig = jest.fn();
  const Panel = () => {
    const [, refresh] = React.useReducer((revision: number) => revision + 1, 0);
    return (
      <IntlWrapper>
        <LayerConfigurator
          layer={layer}
          datasets={{[dataset.id]: dataset}}
          layerTypeOptions={[]}
          openModal={jest.fn()}
          updateLayerConfig={config => {
            updateLayerConfig(config);
            refresh();
          }}
          updateLayerType={jest.fn()}
          updateLayerVisConfig={config => {
            updateLayerVisConfig(config);
            refresh();
          }}
          updateLayerVisualChannelConfig={updateLayerVisualChannelConfig}
          updateLayerColorUI={jest.fn()}
          updateLayerTextLabel={jest.fn()}
          {...props}
        />
      </IntlWrapper>
    );
  };
  const container: HTMLElement = renderWithTheme(<Panel />).container;
  return {
    container,
    updateLayerConfig,
    updateLayerVisConfig,
    updateLayerVisualChannelConfig
  };
}

/** Open the selector showing `current` and return its options. */
function openSelector(current: string): HTMLElement[] {
  const selector = screen.getByText(current).closest('.item-selector') as HTMLElement;
  fireEvent.keyDown(selector, {key: 'Enter'});
  return Array.from(document.querySelectorAll<HTMLElement>('.list__item'));
}

function selectOption(current: string, next: string) {
  const option = openSelector(current).find(item => item.textContent === next);
  fireEvent.click(option as HTMLElement);
}

function makeMetadataTable(metadata: Record<string, any>) {
  const table = new KeplerTable({info: {id: 'source', label: 'Source'}, color: [0, 0, 0]});
  table.metadata = metadata as any;
  return table;
}

describe('bitmap image source', () => {
  const DROP_HINT = 'Drop image here or click to select';
  const LOADED_HINT = 'Local image loaded. Drop another to replace.';
  const png = (name = 'scan.png') => new File(['pixels'], name, {type: 'image/png'});

  function renderSource(metadata: Record<string, any> = {}) {
    const dataset = makeMetadataTable(metadata);
    const layer = new KeplerGlLayers.BitmapOverlayLayer({dataId: dataset.id});
    const result = renderLiveConfigurator(layer, dataset);
    return {
      ...result,
      metadata: dataset.metadata as {imageUrl?: string; isDataUri?: boolean},
      urlInput: screen.getByPlaceholderText('Image URL (PNG, JPEG, etc.)'),
      fileInput: result.container.querySelector('input[type="file"]') as HTMLInputElement
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('applies a typed URL once editing ends', () => {
    const {metadata, updateLayerVisConfig, urlInput} = renderSource({
      imageUrl: 'https://example.com/old.png'
    });
    expect(urlInput).toHaveValue('https://example.com/old.png');
    fireEvent.change(urlInput, {target: {value: 'https://example.com/new.png'}});
    expect(metadata.imageUrl).toBe('https://example.com/old.png');
    expect(updateLayerVisConfig).not.toHaveBeenCalled();

    fireEvent.blur(urlInput);
    expect(metadata).toMatchObject({imageUrl: 'https://example.com/new.png', isDataUri: false});
    // The layer has to be told, since only the dataset metadata changed.
    expect(updateLayerVisConfig).toHaveBeenCalledTimes(1);
  });

  test('loads a selected file, locks the URL and returns to it after clearing', async () => {
    const {metadata, updateLayerVisConfig, urlInput, fileInput} = renderSource({
      imageUrl: 'https://example.com/old.png'
    });
    expect(screen.queryByRole('button', {name: 'Clear image'})).not.toBeInTheDocument();
    fireEvent.change(fileInput, {target: {files: [png()]}});
    expect(await screen.findByText(LOADED_HINT)).toBeInTheDocument();
    expect(metadata).toEqual({
      imageUrl: expect.stringMatching(/^data:image\/png;base64,/),
      isDataUri: true
    });
    // The data URI itself is never shown.
    expect(urlInput).toHaveValue('');
    expect(urlInput).toBeDisabled();

    fireEvent.click(screen.getByRole('button', {name: 'Clear image'}));
    expect(metadata).toEqual({imageUrl: '', isDataUri: false});
    expect(updateLayerVisConfig).toHaveBeenCalledTimes(2);
    expect(screen.getByText(DROP_HINT)).toBeInTheDocument();
    expect(urlInput).toBeEnabled();
  });

  test('loads the first dropped file and ignores a drop without files', async () => {
    const {metadata} = renderSource();
    const zone = screen.getByText(DROP_HINT);
    expect(fireEvent.dragOver(zone)).toBe(false);
    fireEvent.dragLeave(zone);
    // Preventing the default keeps the browser from opening the dropped file.
    expect(fireEvent.drop(zone, {dataTransfer: {files: []}})).toBe(false);
    expect(metadata.imageUrl).toBeUndefined();

    const text = new File(['text'], 'notes.txt', {type: 'text/plain'});
    fireEvent.drop(zone, {dataTransfer: {files: [png(), text]}});
    await waitFor(() => expect(metadata.isDataUri).toBe(true));
    expect(screen.queryByText(/Unsupported format/)).not.toBeInTheDocument();
  });

  test('clicking the drop zone opens the file picker', () => {
    const {fileInput} = renderSource();
    const click = jest.spyOn(fileInput, 'click');
    fireEvent.click(screen.getByText(DROP_HINT));
    expect(click).toHaveBeenCalledTimes(1);
  });

  test('rejects unsupported and oversized files, then recovers', async () => {
    const {metadata, updateLayerVisConfig, urlInput, fileInput} = renderSource();
    const pdf = new File(['text'], 'scan.pdf', {type: 'application/pdf'});
    fireEvent.change(fileInput, {target: {files: [pdf]}});
    expect(screen.getByText(/Unsupported format/)).toBeInTheDocument();

    const large = png('large.png');
    Object.defineProperty(large, 'size', {value: 10 * 1024 * 1024 + 1});
    fireEvent.change(fileInput, {target: {files: [large]}});
    expect(screen.queryByText(/Unsupported format/)).not.toBeInTheDocument();
    expect(screen.getByText(/Image too large/)).toBeInTheDocument();
    expect(metadata.imageUrl).toBeUndefined();
    expect(updateLayerVisConfig).not.toHaveBeenCalled();

    fireEvent.change(urlInput, {target: {value: 'https://example.com'}});
    expect(screen.queryByText(/Image too large/)).not.toBeInTheDocument();

    const limit = png('limit.png');
    Object.defineProperty(limit, 'size', {value: 10 * 1024 * 1024});
    fireEvent.change(fileInput, {target: {files: [limit]}});
    await waitFor(() => expect(metadata.isDataUri).toBe(true));
  });

  test('reports a file that cannot be read and keeps the current image', () => {
    const {metadata, fileInput} = renderSource({imageUrl: 'https://example.com/old.png'});
    jest
      .spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>);
      });
    fireEvent.change(fileInput, {target: {files: [png()]}});
    expect(screen.getByText('Failed to read file.')).toBeInTheDocument();
    expect(metadata.imageUrl).toBe('https://example.com/old.png');
  });
});

test('bitmap alignment reports its progress and can start over', () => {
  const dataset = makeMetadataTable({imageUrl: 'https://example.com/scan.png'});
  const layer = new KeplerGlLayers.BitmapOverlayLayer({dataId: dataset.id});
  layer.updateLayerVisConfig({alignMode: true});
  const pair = {uv: [0, 0], geo: [0, 0]} as any;
  const reset = () => screen.queryByRole('button', {name: 'Reset Points'});

  const empty = renderLiveConfigurator(layer, dataset);
  expect(screen.getByText('recognizable point on the image')).toBeInTheDocument();
  expect(empty.container).toHaveTextContent('0 point pairs set');
  expect(reset()).not.toBeInTheDocument();
  cleanup();

  layer.alignControlPoints = [pair];
  layer.alignWaitingForMap = true;
  const waiting = renderLiveConfigurator(layer, dataset);
  expect(screen.getByText('same point on the map')).toBeInTheDocument();
  expect(waiting.container).toHaveTextContent('1 point pair set');
  expect(waiting.container).not.toHaveTextContent('bounds auto-updated');
  cleanup();

  layer.alignControlPoints = [pair, pair];
  const aligned = renderLiveConfigurator(layer, dataset);
  expect(aligned.container).toHaveTextContent('2 point pairs set — bounds auto-updated');
  fireEvent.click(reset() as HTMLElement);
  expect(aligned.container).toHaveTextContent('0 point pairs set');
  expect(screen.getByText('recognizable point on the image')).toBeInTheDocument();
  expect(reset()).not.toBeInTheDocument();
});

test('WMS layers switch to another service layer and keep their other settings', () => {
  const roads = {name: 'roads', title: 'Roads'};
  const rivers = {name: 'rivers', title: 'Rivers'};
  const dataset = makeMetadataTable({layers: [roads, rivers]});
  const layer = new KeplerGlLayers.WMSLayer({dataId: dataset.id});
  layer.updateLayerVisConfig({wmsLayer: roads, opacity: 0.3});
  const {updateLayerConfig} = renderLiveConfigurator(layer, dataset);
  selectOption('Roads', 'Rivers');
  expect(updateLayerConfig).toHaveBeenCalledTimes(1);
  expect(updateLayerConfig.mock.calls[0][0].visConfig).toMatchObject({
    wmsLayer: rivers,
    opacity: 0.3
  });
});

describe('Zarr variables and dimensions', () => {
  const time = {name: 'time', size: 2, kind: 'time', values: [0, 86400000]};
  const level = {name: 'level', size: 3, kind: 'vertical', values: [1000, 850, 500]};
  const member = {name: 'member', size: 2, kind: 'other'};
  const variable = (path: string, displayName: string) => ({
    path,
    displayName,
    nonSpatialDims: [time, level, member],
    timeDimension: time
  });
  const makeZarr = () => {
    const dataset = makeMetadataTable({
      variable: 'temp',
      variables: [variable('temp', 'Temperature'), variable('wind', 'Wind speed')]
    });
    return {dataset, layer: new KeplerGlLayers.ZarrLayer({dataId: dataset.id})};
  };

  test('changing the variable restarts playback at the first frame', () => {
    const {dataset, layer} = makeZarr();
    const {updateLayerVisConfig} = renderLiveConfigurator(layer, dataset);
    selectOption('Temperature', 'Wind speed');
    expect(updateLayerVisConfig).toHaveBeenLastCalledWith({zarrVariable: 'wind', zarrFrame: 0});
  });

  test('pins one dimension without moving the others', () => {
    const {dataset, layer} = makeZarr();
    layer.updateLayerVisConfig({dimensionIndexes: {member: 1}});
    const {container, updateLayerVisConfig} = renderLiveConfigurator(layer, dataset);
    // The animated time dimension is not offered for pinning.
    const pins = container.querySelectorAll<HTMLElement>('.zarr-dimension-selector');
    expect(Array.from(pins).map(pin => pin.textContent)).toEqual(['1000', '1']);
    fireEvent.keyDown(pins[0], {key: 'Enter'});
    const options = Array.from(document.querySelectorAll<HTMLElement>('.list__item'));
    expect(options.map(option => option.textContent)).toEqual(['1000', '850', '500']);
    fireEvent.click(options[2]);
    expect(updateLayerVisConfig).toHaveBeenLastCalledWith({
      dimensionIndexes: {member: 1, level: 2},
      zarrFrame: 0
    });
  });
});

test('a new 3D Tiles key is saved on the dataset', () => {
  const dataset = makeMetadataTable({tile3dAccessToken: 'example-old'});
  const layer = new KeplerGlLayers.Tile3DLayer({dataId: dataset.id});
  const onUpdateDatasetProps = jest.fn();
  renderLiveConfigurator(layer, dataset, {updateDatasetProps: onUpdateDatasetProps as any});
  const input = screen.getByRole('textbox', {name: 'Access Token'});
  expect(input).not.toHaveValue('example-old');
  fireEvent.focus(input);
  fireEvent.change(input, {target: {value: 'example-new'}});
  fireEvent.blur(input);
  expect(onUpdateDatasetProps).toHaveBeenCalledTimes(1);
  expect(onUpdateDatasetProps).toHaveBeenCalledWith(dataset.id, {
    metadata: {tile3dAccessToken: 'example-new'}
  });
});

test('3D model color is editable only after the custom color is enabled', async () => {
  const dataset = await makeTripDataset();
  const layer = new KeplerGlLayers.ScenegraphLayer({dataId: dataset.id});
  layer.updateLayerVisConfig({scenegraphColorEnabled: false});
  const {updateLayerVisConfig} = renderLiveConfigurator(layer, dataset);
  const group = screen.getByText('3D Model').closest('.layer-config-group') as HTMLElement;
  expect(group.querySelector('.color-selector')).toBeNull();
  fireEvent.click(screen.getByLabelText('Apply color'));
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({scenegraphColorEnabled: true});
  expect(group.querySelector('.color-selector')).not.toBeNull();
});

describe('3D models by field', () => {
  async function renderModelByField(modelCount = 0, fieldName = 'kind') {
    const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
    await dataset.importData({
      data: {
        fields: [
          {name: 'kind', type: 'string'},
          {name: 'height', type: 'real'},
          {name: 'parked', type: 'boolean'}
        ],
        rows: [
          ['bus', 1.5, true],
          ['tree', 2.5, false]
        ]
      }
    });
    const layer = new KeplerGlLayers.ScenegraphLayer({dataId: dataset.id});
    layer.updateLayerConfig({
      modelField: dataset.fields.find(({name}) => name === fieldName)
    } as any);
    layer.updateLayerVisualChannel(dataset, 'model');
    layer.updateMeta({modelCount});
    const result = renderLiveConfigurator(layer, dataset);
    const rows = () =>
      Array.from(result.container.querySelectorAll<HTMLElement>('.model-by-value__row'));
    const modelMap = () => layer.config.visConfig.modelRange.modelMap;
    return {...result, layer, rows, modelMap};
  }

  /** Add a value to a row through its value picker. */
  function addValue(row: HTMLElement, value: string) {
    fireEvent.click(within(row).getByText('Add Value'));
    // The picker opened last is on top.
    const option = Array.from(document.querySelectorAll('.list__item'))
      .filter(item => item.textContent === value)
      .pop();
    fireEvent.click(option as HTMLElement);
  }

  test('rows assign a model to values', async () => {
    const {rows, modelMap} = await renderModelByField();
    expect(screen.getByText('model based on')).toBeInTheDocument();
    expect(rows()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', {name: 'Add model'}));
    fireEvent.click(screen.getByRole('button', {name: 'Add model'}));
    expect(modelMap()).toEqual([
      {values: [], model: 'airplane'},
      {values: [], model: 'boeing777'}
    ]);

    addValue(rows()[0], 'bus');
    expect(modelMap()[0].values).toEqual(['bus']);
    // A value has one model, so assigning it again moves it.
    addValue(rows()[1], 'bus');
    expect(modelMap().map(({values}) => values)).toEqual([[], ['bus']]);

    fireEvent.click(within(rows()[0]).getByRole('button', {name: 'Remove model'}));
    expect(modelMap()).toEqual([{values: ['bus'], model: 'boeing777'}]);
  });

  test('rows show the boolean values they are assigned to', async () => {
    const {rows, modelMap} = await renderModelByField(0, 'parked');
    fireEvent.click(screen.getByRole('button', {name: 'Add model'}));
    fireEvent.click(screen.getByRole('button', {name: 'Add model'}));
    addValue(rows()[0], 'true');
    addValue(rows()[1], 'false');
    expect(modelMap().map(({values}) => values)).toEqual([[true], [false]]);
    expect(within(rows()[0]).getByText('true')).toBeInTheDocument();
    expect(within(rows()[1]).getByText('false')).toBeInTheDocument();
  });

  test('a gallery model can be resized for its values', async () => {
    const {rows, modelMap} = await renderModelByField();
    fireEvent.click(screen.getByRole('button', {name: 'Add model'}));
    const size = within(rows()[0]).getByLabelText('Model size multiplier');
    fireEvent.change(size, {target: {value: '0.5'}});
    fireEvent.blur(size);
    expect(modelMap()).toEqual([{values: [], model: 'airplane', scale: 0.5}]);
  });

  test('a custom model saves its URL and size once editing ends', async () => {
    const {rows, modelMap, updateLayerVisConfig} = await renderModelByField();
    fireEvent.click(screen.getByRole('button', {name: 'Add model'}));
    expect(within(rows()[0]).queryByLabelText('Custom 3D Model URL')).toBeNull();
    fireEvent.click(within(rows()[0]).getByText('Airplane'));
    fireEvent.click(
      within(document.querySelector('.list-selector') as HTMLElement).getByTitle('Custom')
    );

    const url = within(rows()[0]).getByLabelText('Custom 3D Model URL');
    updateLayerVisConfig.mockClear();
    fireEvent.change(url, {target: {value: 'https://example.com/tree.glb'}});
    expect(updateLayerVisConfig).not.toHaveBeenCalled();
    fireEvent.blur(url);
    const size = () => within(rows()[0]).getByLabelText('Model size multiplier');
    fireEvent.change(size(), {target: {value: '2.5'}});
    fireEvent.blur(size());
    const expected = [
      {values: [], model: 'custom', url: 'https://example.com/tree.glb', scale: 2.5}
    ];
    expect(modelMap()).toEqual(expected);

    // A size of zero would hide the model.
    fireEvent.change(size(), {target: {value: '0'}});
    fireEvent.blur(size());
    expect(size()).toHaveValue(2.5);
    expect(modelMap()).toEqual(expected);
  });

  test('warns when the field asks for more models than one layer draws', async () => {
    await renderModelByField(120);
    expect(screen.getByRole('status')).toHaveTextContent('120');
  });
});

test('arc arrows can change shape', async () => {
  const dataset = await makeTripDataset();
  const layer = new KeplerGlLayers.ArcLayer({dataId: dataset.id});
  layer.updateLayerVisConfig({targetArrowEnabled: true, targetArrowShape: 'chevron'});
  const {updateLayerVisConfig} = renderLiveConfigurator(layer, dataset);
  selectOption('Chevron', 'Stealth');
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({targetArrowShape: 'stealth'});
  expect(screen.getByText('Stealth')).toBeInTheDocument();
});

test('flow curviness is offered only while flows are curved', async () => {
  const dataset = await makeTripDataset();
  const layer = new KeplerGlLayers.FlowLayer({dataId: dataset.id});
  layer.updateLayerVisConfig({flowLinesRenderingMode: 'straight'});
  const {updateLayerVisConfig} = renderLiveConfigurator(layer, dataset);
  expect(screen.queryByText(/curviness/i)).not.toBeInTheDocument();
  selectOption('Straight', 'Curved');
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({flowLinesRenderingMode: 'curved'});
  expect(screen.getByText(/curviness/i)).toBeInTheDocument();
  selectOption('Curved', 'Animated');
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({
    flowLinesRenderingMode: 'animated-straight'
  });
  expect(screen.queryByText(/curviness/i)).not.toBeInTheDocument();
});

test('heatmap weight aggregation can be changed', async () => {
  const dataset = await makeTripDataset();
  const layer = new KeplerGlLayers.HeatmapLayer({dataId: dataset.id});
  layer.updateLayerVisConfig({aggregation: 'SUM'});
  const {updateLayerVisConfig} = renderLiveConfigurator(layer, dataset);
  selectOption('Sum', 'Mean');
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({aggregation: 'MEAN'});
});

test('grid color aggregation follows the field type and updates the color channel', async () => {
  const dataset = new KeplerTable({info: {id: 'points', label: 'Points'}, color: [0, 0, 0]});
  await dataset.importData({
    data: {
      fields: [
        {name: 'amount', type: 'real'},
        {name: 'city', type: 'string'}
      ].map((field, fieldIdx) => ({...field, displayName: field.name, format: '', fieldIdx})),
      rows: [[1.5, 'Oakland']]
    }
  });
  const layer = new KeplerGlLayers.GridLayer({dataId: dataset.id});
  layer.updateLayerConfig({colorField: dataset.fields[0]});
  layer.updateLayerVisConfig({colorAggregation: 'average'});
  const numeric = renderLiveConfigurator(layer, dataset);
  expect(screen.getByText('Aggregate amount by')).toBeInTheDocument();
  selectOption('Average', 'Maximum');
  expect(numeric.updateLayerVisualChannelConfig).toHaveBeenCalledWith(
    {visConfig: {...layer.config.visConfig, colorAggregation: 'maximum'}},
    'color'
  );
  cleanup();

  layer.updateLayerConfig({colorField: dataset.fields[1]});
  layer.updateLayerVisConfig({colorAggregation: 'mode'});
  renderLiveConfigurator(layer, dataset);
  const offered = openSelector('Mode').map(option => option.textContent);
  expect(offered).toContain('Count Unique');
  expect(offered).not.toContain('Average');
});

test('assigning a trip model angle field resets the manual angle and its inversion', async () => {
  const dataset = await makeTripDataset();
  const layer = new KeplerGlLayers.TripLayer({dataId: dataset.id, columnMode: 'table'});
  layer.updateLayerVisConfig({scenegraphEnabled: true, adjustRoll: 45, invertRoll: true});
  const {updateLayerVisConfig, updateLayerVisualChannelConfig} = renderLiveConfigurator(
    layer,
    dataset
  );
  const model = within(screen.getByText('3D Model').closest('.layer-config-group') as HTMLElement);
  const [roll] = model.getAllByText('Select a field');
  fireEvent.click(roll);
  fireEvent.click(screen.getByText('passengers'));
  expect(updateLayerVisualChannelConfig.mock.calls[0][0]).toEqual({
    rollField: expect.objectContaining({name: 'passengers'})
  });
  expect(updateLayerVisConfig).toHaveBeenLastCalledWith({adjustRoll: 0, invertRoll: false});
});

test('a layer without column modes opens its own help', async () => {
  const layerInfoModal = {id: 'exampleInfo', template: () => null, modalProps: {title: 'Help'}};
  class HelpLayer extends KeplerGlLayers.PointLayer {
    get supportedColumnModes() {
      return null as any;
    }
    get layerInfoModal() {
      return layerInfoModal as any;
    }
  }
  const dataset = await makeTripDataset();
  const openModal = jest.fn();
  renderLiveConfigurator(new HelpLayer({dataId: dataset.id}), dataset, {
    openModal: openModal as any
  });
  fireEvent.click(screen.getByRole('button', {name: 'How to'}));
  expect(openModal).toHaveBeenCalledWith(layerInfoModal);
});
