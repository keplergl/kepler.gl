// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {injectIntl, IntlProvider} from 'react-intl';
import {ThemeProvider} from 'styled-components';
import {KeplerGlLayers, Layer, LayerClasses} from '@kepler.gl/layers';
import {Layer as DeckLayer, WebMercatorViewport} from '@deck.gl/core';
import {_GlobeViewport as GlobeViewport} from '@deck.gl/core';
import {S2Layer} from '@deck.gl/geo-layers';
import {ScatterplotLayer} from '@deck.gl/layers';
import {cellToBoundary, hexToU64} from 'a5-js';
import * as arrow from 'apache-arrow';
import {messages} from '@kepler.gl/localization';
import {ChartConfig, createLayerChart, LayerChartType} from '@kepler.gl/charts';
import {
  getLayerHoverProp,
  getLayerHoverPropValue,
  INITIAL_VIS_STATE,
  LayerHoverProp,
  setFeaturesUpdater
} from '@kepler.gl/reducers';
import {FILTER_TYPES} from '@kepler.gl/constants';
import {arrowSchemaToFields} from '@kepler.gl/processors';
import {getApplicationConfig, getDefaultFilter, initApplicationConfig} from '@kepler.gl/utils';
import {KeplerTable} from '@kepler.gl/table';
import {theme} from '@kepler.gl/styles';
import {MVTLayer} from '../../../layers/src/vector-tile/mvt-layer';
import LayerHoverInfoFactory from './layer-hover-info';
import MapPopoverFactory, {getSelectedFeature, PinnedAnchor} from './map-popover';
import MapPopoverContentFactory from './map-popover-content';
import CoordinateInfoFactory from './coordinate-info';
import {RootContext} from '../context';
import {LayerHistoryMapRoot, withLayerEditHistory} from '../layer-history-shortcuts';

type PopoverContentProps = React.ComponentProps<
  Parameters<typeof MapPopoverFactory>[0]['WrappedComponent']
>;
// Read before any test changes it.
const DEFAULT_VALUE_EDITING = getApplicationConfig().enableValueEditing;
const LayerHoverInfo = LayerHoverInfoFactory();
const MapPopover = MapPopoverFactory(injectIntl((_props: PopoverContentProps) => null));
const PopoverWithContent = MapPopoverFactory(
  MapPopoverContentFactory(LayerHoverInfoFactory(), CoordinateInfoFactory())
);
const {dataContainer} = new KeplerTable({info: {id: 'points'}, color: [0, 0, 0]});
const ring = [
  [-122.4, 37.7],
  [-122.39, 37.71],
  [-122.39, 37.72],
  [-122.4, 37.73],
  [-122.41, 37.72],
  [-122.41, 37.71],
  [-122.4, 37.7]
];

function renderCellPopover(
  LayerClass: typeof KeplerGlLayers.HexagonLayer | typeof KeplerGlLayers.GridLayer,
  cellOutline: readonly (readonly number[])[] | undefined,
  frozen = true
) {
  const layer = new LayerClass({id: 'cell'});
  const hover: LayerHoverProp = {
    layer,
    data: layer.getHoverData({points: [], cellOutline}, dataContainer, []),
    fields: [],
    fieldsToShow: []
  };
  return renderPopover(hover, frozen);
}

function renderPopover(
  hover: LayerHoverProp | null,
  frozen = true,
  Popover = MapPopover,
  charts?: ChartConfig[]
) {
  const setSelectedFeature = jest.fn();
  const onSetFeatures = jest.fn();
  const onClose = jest.fn();
  const existingFeature = {
    id: 'previous',
    properties: {},
    geometry: {type: 'Point', coordinates: [-122.4, 37.7]}
  };
  const {unmount} = render(
    <ThemeProvider theme={theme}>
      <IntlProvider locale="en" messages={messages.en}>
        <Popover
          x={20}
          y={30}
          zoom={10}
          frozen={frozen}
          coordinate={false}
          layerHoverProp={hover}
          charts={charts}
          onClose={onClose}
          setSelectedFeature={setSelectedFeature}
          onSetFeatures={onSetFeatures}
          featureCollection={{type: 'FeatureCollection', features: [existingFeature]}}
        />
      </IntlProvider>
    </ThemeProvider>
  );

  return {existingFeature, onClose, onSetFeatures, setSelectedFeature, unmount};
}

describe('raster pixel chart', () => {
  const coordinate = [0, 0];
  function renderPixel(layer: Layer, frozen = true, title: string | null = 'Band values') {
    const data = layer.getHoverData({coordinate}, dataContainer);
    const charts =
      title === null ? [] : [createLayerChart(layer.id, LayerChartType.POINT_VALUES, {title})];
    return renderPopover(
      {layer, data, fields: [], fieldsToShow: []},
      frozen,
      PopoverWithContent,
      charts
    );
  }

  test('charts the picked pixel’s signed and zero band values only while pinned', async () => {
    const layer = new KeplerGlLayers.RasterTileLayer({dataId: 'raster'});
    layer.config.visConfig.allowHover = true;
    layer._identifyContext = {
      isPMTiles: false,
      bandCombination: 'single',
      loadAssetIds: ['red', 'nir']
    };
    const band = (values: number[]) => ({width: 2, height: 2, data: new Float32Array(values)});
    const mask = band([1, 1, 1, 1]);
    layer._loadedTiles = [
      {
        index: {x: 0, y: 0, z: 0},
        data: {images: {imageBands: [band([9, 8, 7, -2]), band([6, 5, 4, 0])], imageMask: mask}}
      }
    ];
    const unconfigured = renderPixel(layer, true, null);
    expect(screen.getByText('red')).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    unconfigured.unmount();

    const pinned = renderPixel(layer);
    const chart = within(await screen.findByRole('group', {name: 'Band values'}));
    expect(chart.getByLabelText('red: -2')).toBeInTheDocument();
    expect(chart.getByLabelText('nir: 0')).toBeInTheDocument();
    expect(chart.queryByText('Longitude')).not.toBeInTheDocument();
    pinned.unmount();

    const hover = renderPixel(layer, false);
    expect(screen.getByText('red')).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    hover.unmount();

    mask.data[3] = 0;
    renderPixel(layer);
    expect(screen.getByText('NoData')).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  test('labels an image pixel’s four display channels', async () => {
    const layer = new KeplerGlLayers.RasterTileLayer({dataId: 'pmtiles'});
    layer.config.visConfig.allowHover = true;
    layer._identifyContext = {isPMTiles: true, bandCombination: 'rgb'};
    layer._loadedTiles = [
      {
        index: {x: 0, y: 0, z: 0},
        data: {image: {width: 1, height: 1, data: new Uint8Array([0, 10, 90, 255])}}
      }
    ];
    renderPixel(layer, true, 'Pixel colors');
    const chart = within(await screen.findByRole('group', {name: 'Pixel colors'}));
    for (const label of ['R: 0', 'G: 10', 'B: 90', 'A: 255']) {
      expect(chart.getByLabelText(label)).toBeInTheDocument();
    }
  });
});

describe('pinned WMS readings', () => {
  test('charts a numeric GetFeatureInfo response only while pinned', async () => {
    const layer: Layer = new KeplerGlLayers.WMSLayer({dataId: 'wms'});
    layer.config.visConfig.allowHover = true;
    const data = layer.getHoverData(
      {
        wmsFeatureInfo: [
          {name: 'RED BAND', value: '255.0'},
          {name: 'GREEN BAND', value: '0'}
        ]
      },
      dataContainer,
      [],
      undefined,
      {index: 0}
    );
    const charts = [
      createLayerChart(layer.id, LayerChartType.POINT_VALUES, {title: 'Reported values'})
    ];
    const hover = renderPopover(
      {layer, data, fields: [], fieldsToShow: []},
      false,
      PopoverWithContent,
      charts
    );
    expect(screen.queryByRole('group', {name: 'Reported values'})).not.toBeInTheDocument();
    hover.unmount();
    renderPopover({layer, data, fields: [], fieldsToShow: []}, true, PopoverWithContent, charts);
    const chart = within(await screen.findByRole('group', {name: 'Reported values'}));
    expect(chart.getByLabelText('RED BAND: 255')).toBeInTheDocument();
    expect(chart.getByLabelText('GREEN BAND: 0')).toBeInTheDocument();
  });
});

describe('WMS display colors', () => {
  test('shows a picked image color as one swatch row instead of its channels', () => {
    const layer: Layer = new KeplerGlLayers.WMSLayer({dataId: 'wms'});
    layer.config.visConfig.allowHover = true;
    const data = layer.getHoverData(
      {
        wmsFeatureInfo: [
          {name: 'RED BAND', value: '255.0'},
          {name: 'GREEN BAND', value: '195.0'},
          {name: 'BLUE BAND', value: '0.0'},
          {name: 'ALPHA BAND', value: '255.0'}
        ]
      },
      dataContainer,
      [],
      undefined,
      {index: 0}
    );
    renderPopover({layer, data, fields: [], fieldsToShow: []}, true, PopoverWithContent);
    expect(screen.getByText('Color')).toBeInTheDocument();
    const value = screen.getByText('#FFC300').closest('td') as HTMLElement;
    // The swatch is decorative next to the hex text, so assistive tech skips it.
    const swatch = value.querySelector('[aria-hidden="true"]');
    expect(swatch).toBeInTheDocument();
    expect(swatch).toHaveStyle({backgroundColor: 'rgb(255, 195, 0)'});
    expect(screen.queryByText('RED BAND')).not.toBeInTheDocument();
    expect(screen.queryByText('ALPHA BAND')).not.toBeInTheDocument();
  });
});

describe('pinned Zarr time series', () => {
  const layer: Layer = new KeplerGlLayers.ZarrLayer({dataId: 'zarr'});
  const history = createLayerChart(layer.id, LayerChartType.POINT_TIME_SERIES, {
    title: 'Temperature history'
  });
  const profileChart = createLayerChart(layer.id, LayerChartType.VERTICAL_PROFILE, {
    title: 'Temperature profile'
  });
  const open = (
    read: (signal: AbortSignal) => Promise<Array<{x: number; y: number | null}>>,
    frozen = true,
    window = {count: 5, total: 5}
  ) =>
    renderPopover(
      {
        layer,
        fields: [],
        fieldsToShow: [],
        data: layer.getHoverData(
          {
            zarrTimeSeries: {
              variable: 'temperature',
              kind: 'time',
              dimension: 'time',
              fixedDimensions: ['depth = 5'],
              window,
              read
            }
          },
          dataContainer
        )
      },
      frozen,
      PopoverWithContent,
      [history]
    );

  test('loads on pin, displays the fixed dimension and leaves gaps in the time axis', async () => {
    const read = jest.fn().mockResolvedValue([
      {x: 0, y: 1},
      {x: 1000, y: 2},
      {x: 4000, y: 3},
      {x: 5000, y: null},
      {x: 10000, y: 0}
    ]);
    open(read, false).unmount();
    expect(read).not.toHaveBeenCalled();
    open(read);
    const chart = await screen.findByRole('group', {name: 'Temperature history'});
    expect(within(chart).getByText('temperature over time, depth = 5')).toBeInTheDocument();
    await waitFor(() => expect(chart.querySelector('svg polyline')).toBeInTheDocument());
    // The NoData sample splits the line: one three-point segment, then a lone dot.
    const lines = chart.querySelectorAll('svg polyline');
    expect(lines).toHaveLength(1);
    const xs = lines[0]
      .getAttribute('points')!
      .split(' ')
      .map(point => Number(point.split(',')[0]));
    expect(xs).toHaveLength(3);
    expect(xs[2] - xs[0]).toBeCloseTo(4 * (xs[1] - xs[0]));
    const dots = [...chart.querySelectorAll('circle.line-chart__point')].filter(
      dot => dot.getAttribute('r') !== '0'
    );
    expect(dots).toHaveLength(1);
    expect(within(chart).getByLabelText('1970-01-01 00:00:10 UTC: 0')).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
    expect(within(chart).queryByText(/time steps around/)).not.toBeInTheDocument();
  });

  test('pins a vertical profile next to the time series with its levels on x', async () => {
    renderPopover(
      {
        layer,
        fields: [],
        fieldsToShow: [],
        data: layer.getHoverData(
          {
            zarrTimeSeries: {
              variable: 'temperature',
              kind: 'time',
              dimension: 'time',
              fixedDimensions: ['depth = 5'],
              window: {count: 2, total: 2},
              read: async () => [
                {x: 0, y: 1},
                {x: 1000, y: 2}
              ]
            },
            zarrProfile: {
              variable: 'temperature',
              kind: 'profile',
              dimension: 'depth',
              units: 'm',
              fixedDimensions: ['time = 2020-01-01T00:00:00.000Z'],
              window: {count: 3, total: 3},
              read: async () => [
                {x: 0, y: 4},
                {x: 10, y: null},
                {x: 50, y: -1.5}
              ]
            }
          },
          dataContainer
        )
      },
      true,
      PopoverWithContent,
      [history, profileChart]
    );
    expect(await screen.findByRole('group', {name: 'Temperature history'})).toBeInTheDocument();
    const profile = await screen.findByRole('group', {name: 'Temperature profile'});
    expect(
      within(profile).getByText('temperature by depth, time = 2020-01-01T00:00:00.000Z')
    ).toBeInTheDocument();
    expect(await within(profile).findByText('depth (m)')).toBeInTheDocument();
    expect(within(profile).getByLabelText('depth 50 m: -1.5')).toBeInTheDocument();
    expect(within(profile).queryByLabelText(/depth 10 m/)).not.toBeInTheDocument();
  });

  test('says when a long axis is shown only around the current time', async () => {
    open(async () => [{x: 0, y: 1}], true, {count: 2048, total: 87600});
    const chart = await screen.findByRole('group', {name: 'Temperature history'});
    expect(
      within(chart).getByText('Showing 2,048 of 87,600 time steps around the current time.')
    ).toBeInTheDocument();
  });

  test('closing the pin cancels pending reads and late results cannot replace the next pin', async () => {
    let finish!: (points: {x: number; y: number}[]) => void;
    const read = jest.fn(
      (_signal: AbortSignal) =>
        new Promise<{x: number; y: number}[]>(resolve => {
          finish = resolve;
        })
    );
    const first = open(read);
    await waitFor(() => expect(read).toHaveBeenCalled());
    first.unmount();
    expect(read.mock.calls[0][0].aborted).toBe(true);
    open(async () => [{x: 0, y: null}]);
    expect(await screen.findByText('No data at this location.')).toBeInTheDocument();
    await act(async () => finish([{x: 0, y: 22}]));
    expect(screen.getByText('No data at this location.')).toBeInTheDocument();
  });
});

describe.each([
  {name: 'Hexbin', LayerClass: KeplerGlLayers.HexagonLayer, outline: ring},
  {
    name: 'Grid',
    LayerClass: KeplerGlLayers.GridLayer,
    outline: [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0]
    ]
  }
])('$name selection', ({LayerClass, outline}) => {
  test('selects the rendered cell outline as a polygon without removing existing geometry', () => {
    const {onSetFeatures, setSelectedFeature, onClose, existingFeature} = renderCellPopover(
      LayerClass,
      outline
    );
    fireEvent.click(screen.getByText('Select Geometry'));

    const feature = {
      id: expect.any(String),
      type: 'Feature',
      properties: {},
      geometry: {type: 'Polygon', coordinates: [outline]}
    };
    expect(setSelectedFeature).toHaveBeenCalledWith(feature, {
      mapIndex: 0,
      rightClick: true,
      position: {x: 20, y: 30}
    });
    expect(onSetFeatures).toHaveBeenCalledWith([existingFeature, feature]);
    expect(onClose).toHaveBeenCalled();
  });

  test.each([
    ['missing outline', undefined, true],
    ['empty outline', [], true],
    ['open outline', ring.slice(0, -1), true],
    ['nonfinite outline', [...ring.slice(0, -1), [NaN, 0]], true],
    ['collapsed cell', Array.from({length: 7}, () => ring[0]), true],
    ['unfrozen tooltip', ring, false]
  ] as const)('does not offer cell selection for %s', (_, cellOutline, frozen) => {
    renderCellPopover(LayerClass, cellOutline, frozen);
    expect(screen.queryByText('Select Geometry')).not.toBeInTheDocument();
  });
});

async function pickedHover(
  type: keyof typeof LayerClasses,
  object: any,
  {globe = false, fields = ['label'], withTooltipFields = true} = {}
) {
  const dataset = new KeplerTable({info: {id: 'picked'}, color: [0, 0, 0]});
  await dataset.importData({
    data: {
      fields: fields.map(name => ({name, type: 'string'})),
      rows: [fields.map(() => 'source row')]
    }
  });
  const layer: Layer = new LayerClasses[type]({id: 'picked-layer', dataId: dataset.id});
  let deckLayer: DeckLayer =
    type === 's2'
      ? new S2Layer({id: layer.id, ...{idx: 0}})
      : new ScatterplotLayer({id: layer.id, ...{idx: 0}});
  if (type === 'vectorTile') {
    const tileLayer = new MVTLayer({id: layer.id, ...{idx: 0}});
    Object.assign(tileLayer, {
      context: {
        viewport: new (globe ? GlobeViewport : WebMercatorViewport)({
          width: 800,
          height: 600,
          longitude: 0,
          latitude: 0,
          zoom: 2
        })
      },
      state: {binary: false}
    });
    const sourceLayer = new ScatterplotLayer({
      id: `${layer.id}-points`,
      ...{tile: {bbox: {west: 0, south: 0, east: 90, north: 66.51326044311186}}}
    });
    object = tileLayer.getPickingInfo({
      info: {
        object,
        layer: tileLayer,
        picked: true,
        index: 0,
        x: 20,
        y: 30,
        color: null,
        pixelRatio: 1
      },
      sourceLayer,
      mode: 'query'
    }).object;
    deckLayer = tileLayer;
  }
  const hover = getLayerHoverProp({
    animationConfig: INITIAL_VIS_STATE.animationConfig,
    interactionConfig: {
      ...INITIAL_VIS_STATE.interactionConfig,
      tooltip: {
        ...INITIAL_VIS_STATE.interactionConfig.tooltip,
        enabled: true,
        config: {
          ...INITIAL_VIS_STATE.interactionConfig.tooltip.config,
          fieldsToShow: withTooltipFields
            ? {[dataset.id]: fields.map(name => ({name, format: null}))}
            : {}
        }
      }
    },
    hoverInfo: {picked: true, index: 0, object, layer: deckLayer, x: 20, y: 30},
    layers: [layer],
    layersToRender: {[layer.id]: true},
    datasets: {[dataset.id]: dataset}
  });
  return {hover, layer, deckLayer};
}

test.each([false, true])(
  'renders a picked point when dataset tooltip fields are configured: %s',
  async withTooltipFields => {
    const {hover, layer} = await pickedHover('point', {index: 0}, {withTooltipFields});
    if (!hover) throw new Error('Expected hover information');
    layer.updateLayerConfig({label: 'Picked layer'});

    render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <LayerHoverInfo {...hover} />
        </IntlProvider>
      </ThemeProvider>
    );

    expect(screen.getByText('Picked layer')).toBeInTheDocument();
    if (withTooltipFields) {
      expect(screen.getByText('source row')).toBeInTheDocument();
    } else {
      expect(screen.queryByText('source row')).not.toBeInTheDocument();
    }
  }
);

const square = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
  [0, 0]
];
const a5Token = '9ca4cf8000000000';

test.each([
  ['voronoi', {index: 0, polygon: square}, square],
  [
    'a5',
    {index: 0, token: a5Token},
    cellToBoundary(hexToU64(a5Token), {closedRing: true, segments: 'auto'})
  ],
  [
    'geohash',
    {index: 0, token: 's'},
    [
      [45, 45],
      [45, 0],
      [0, 0],
      [0, 45],
      [45, 45]
    ]
  ]
] as const)(
  'selects the picked %s boundary and preserves source tooltip data',
  async (type, object, boundary) => {
    const {hover} = await pickedHover(type, object);
    expect(getLayerHoverPropValue(hover?.data, 0)).toBe('source row');
    const {onSetFeatures, setSelectedFeature, existingFeature} = renderPopover(hover);
    fireEvent.click(screen.getByText('Select Geometry'));
    const feature = setSelectedFeature.mock.calls[0][0];
    expect(feature.geometry).toEqual({type: 'Polygon', coordinates: [boundary]});
    expect(feature.id).toEqual(expect.any(String));
    expect(onSetFeatures).toHaveBeenCalledWith([existingFeature, feature]);
    expect(getSelectedFeature(hover)?.id).not.toBe(feature.id);
  }
);

test.each(['80858004', '04', '6c'])('selects the rendered S2 boundary for %s', async token => {
  const object = {index: 0, token};
  const {hover, deckLayer} = await pickedHover('s2', object);
  const {setSelectedFeature} = renderPopover(hover);
  fireEvent.click(screen.getByText('Select Geometry'));
  const geometry = setSelectedFeature.mock.calls[0][0].geometry;
  expect(geometry.type).toBe('Polygon');
  const boundary = geometry.coordinates[0];
  const getPolygon = (deckLayer as S2Layer).indexToBounds()?.getPolygon;
  if (typeof getPolygon !== 'function') throw new Error('Missing rendered S2 polygon');
  expect(boundary.flat()).toEqual(
    Array.from(getPolygon(object, {index: 0, data: [], target: []}) as Float64Array)
  );
  expect(boundary[0]).toEqual(boundary[boundary.length - 1]);
  expect(boundary.flat().every(Number.isFinite)).toBe(true);
});

describe.each([
  {name: 'flat', globe: false},
  {name: 'globe', globe: true}
])('vector tile selection on $name maps', ({globe}) => {
  test.each([
    {type: 'Point', coordinates: [12, 34]},
    {
      type: 'LineString',
      coordinates: [
        [12, 34],
        [13, 35]
      ]
    },
    {type: 'Polygon', coordinates: [square]},
    {type: 'MultiPolygon', coordinates: [[square]]}
  ])('selects and serializes the picked $type in geographic coordinates', async geometry => {
    const object = {id: 123, type: 'Feature', properties: {label: 'tile feature'}, geometry};
    const {hover} = await pickedHover('vectorTile', object, {globe});
    const {setSelectedFeature} = renderPopover(hover);
    fireEvent.click(screen.getByText('Select Geometry'));
    const selected = setSelectedFeature.mock.calls[0][0];
    expect(selected).toEqual({...object, id: expect.any(String)});
    expect(JSON.parse(JSON.stringify(selected.geometry))).toEqual(geometry);
    expect(object.id).toBe(123);
    expect(hover?.data).toEqual(['tile feature']);
  });
});

test.each(['existing-filter', 'missing-filter'])(
  'strips reserved source properties without changing filters or tooltip values (%s)',
  async filterId => {
    const properties = {
      label: 'tile feature',
      filterId,
      isClosed: true,
      bbox: [0, 0, 1, 1],
      isVisible: false,
      guideType: 'editHandle',
      editHandleType: 'existing',
      shape: 'Rectangle',
      renderType: 'guide',
      editProperties: {featureIndex: 0}
    };
    const object = {
      id: 123,
      type: 'Feature',
      properties,
      geometry: {type: 'Polygon', coordinates: [square]}
    };
    const original = JSON.parse(JSON.stringify(object));
    const {hover} = await pickedHover('vectorTile', object, {fields: ['label', 'filterId']});
    const {setSelectedFeature, onSetFeatures, existingFeature} = renderPopover(hover);
    fireEvent.click(screen.getByText('Select Geometry'));
    const selected = setSelectedFeature.mock.calls[0][0];
    const filter = {
      ...getDefaultFilter({id: 'existing-filter'}),
      type: FILTER_TYPES.polygon,
      value: {
        id: 'filter-shape',
        properties: {filterId: 'existing-filter'},
        geometry: {type: 'Polygon', coordinates: [ring]}
      }
    };
    const nextState = setFeaturesUpdater(
      {
        ...INITIAL_VIS_STATE,
        filters: [filter],
        editor: {
          ...INITIAL_VIS_STATE.editor,
          features: [existingFeature],
          selectedFeature: selected
        }
      },
      {features: onSetFeatures.mock.calls[0][0]}
    );
    expect(nextState.editor.features).toEqual([existingFeature, selected]);
    expect(nextState.filters).toEqual([filter]);
    expect(selected.properties).toEqual({label: 'tile feature'});
    expect(object).toEqual(original);
    expect(hover?.data).toEqual(['tile feature', filterId]);
  }
);

test.each([
  ['voronoi', {index: 0}],
  ['voronoi', {index: 0, polygon: []}],
  ['voronoi', {index: 0, polygon: square.slice(0, -1)}],
  [
    'voronoi',
    {
      index: 0,
      polygon: [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 0]
      ]
    }
  ],
  [
    'voronoi',
    {
      index: 0,
      polygon: [
        [0, 0],
        [1, Infinity],
        [1, 0],
        [0, 0]
      ]
    }
  ],
  ['a5', {index: 0}],
  ['a5', {index: 0, token: 'invalid'}],
  ['geohash', {index: 0}],
  ['geohash', {index: 0, token: 'invalid!'}],
  ['s2', {index: 0}],
  ['s2', {index: 0, token: 'invalid'}],
  ['vectorTile', {type: 'Feature', properties: {}, geometry: null}],
  ['vectorTile', {type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: []}}],
  ['point', {index: 0}]
] as const)('hides selection for unavailable %s geometry (%j)', async (type, object) => {
  const {hover} = await pickedHover(type, object);
  renderPopover(hover);
  expect(screen.queryByText('Select Geometry')).not.toBeInTheDocument();
  expect(getSelectedFeature(hover)).toBeNull();
});

test('keeps selection hidden for an unpinned tooltip with available geometry', async () => {
  const {hover} = await pickedHover('voronoi', {index: 0, polygon: square});
  renderPopover(hover, false);
  expect(screen.queryByText('Select Geometry')).not.toBeInTheDocument();
});

test.each(['hexagonId', 'geojson'] as const)('preserves existing %s selection', type => {
  const geometry = {type: 'Polygon', coordinates: [square]};
  const layer = new LayerClasses[type]({
    dataId: 'existing',
    columns: {[type === 'hexagonId' ? 'hex_id' : 'geojson']: {value: 'geometry', fieldIdx: 0}}
  });
  const hover: LayerHoverProp = {
    layer,
    data: [type === 'hexagonId' ? '8928308280fffff' : {type: 'Feature', properties: {}, geometry}],
    fields: [],
    fieldsToShow: []
  };
  const {setSelectedFeature} = renderPopover(hover);
  fireEvent.click(screen.getByText('Select Geometry'));
  const feature = setSelectedFeature.mock.calls[0][0];
  expect(feature.geometry.type).toBe('Polygon');
  expect(feature.geometry.coordinates[0].length).toBe(type === 'hexagonId' ? 7 : 5);
  const polygonMatcher = {type: 'Polygon', coordinates: expect.any(Array)};
  expect(feature.geometry).toEqual(type === 'geojson' ? geometry : polygonMatcher);
});

describe('pinned anchor', () => {
  const anchorDot = () => document.querySelector('.map-popover__anchor-dot');

  test.each([
    // placement, where the pinned point is relative to the leader box, the popover corner the line starts at
    ['right-start', {cx: '0', cy: '0'}, {x1: '20', y1: '20'}],
    ['right-end', {cx: '0', cy: '20'}, {x1: '20', y1: '0'}],
    ['left-start', {cx: '20', cy: '0'}, {x1: '0', y1: '20'}],
    ['left-end', {cx: '20', cy: '20'}, {x1: '0', y1: '0'}]
  ] as const)('links a %s popover from its nearest corner to the point', (placement, dot, line) => {
    render(
      <ThemeProvider theme={theme}>
        <PinnedAnchor placement={placement} />
      </ThemeProvider>
    );
    for (const [name, value] of Object.entries(dot)) {
      expect(anchorDot()).toHaveAttribute(name, value);
    }
    const leader = document.querySelector('.map-popover__anchor-line');
    for (const [name, value] of Object.entries(line)) {
      expect(leader).toHaveAttribute(name, value);
    }
    expect(leader).toHaveAttribute('x2', dot.cx);
    expect(leader).toHaveAttribute('y2', dot.cy);
  });

  test('marks the pinned point and follows the popover to the other side', async () => {
    renderPopover(null);
    await waitFor(() => expect(anchorDot()).toHaveAttribute('cx', '0'));
    fireEvent.click(document.querySelector('.popover-arrow-left')!);
    await waitFor(() => expect(anchorDot()).toHaveAttribute('cx', '20'));
  });

  test('is not drawn while the tooltip follows the cursor', () => {
    renderPopover(null, false);
    expect(document.querySelector('.map-popover__anchor')).not.toBeInTheDocument();
  });
});

describe('editing values in a pinned tooltip', () => {
  beforeEach(() => initApplicationConfig({enableValueEditing: true}));
  afterEach(() => initApplicationConfig({enableValueEditing: DEFAULT_VALUE_EDITING}));

  type Props = React.ComponentProps<typeof PopoverWithContent>;

  function setup({
    layer = new KeplerGlLayers.PointLayer({id: 'points', dataId: 'places'}) as Layer,
    type = '',
    data = {
      fields: [
        {name: 'height', type: 'integer'},
        {name: 'name', type: 'string'}
      ],
      rows: [
        [5, 'a'],
        [6, 'b']
      ]
    },
    props = {}
  }: {
    layer?: Layer;
    type?: string;
    data?: Parameters<KeplerTable['updateSchema']>[0];
    props?: Partial<Props>;
  } = {}) {
    const table = new KeplerTable({
      info: {id: 'places', type},
      color: [0, 0, 0]
    }).updateSchema(data);
    const onUpdateDatasetRows = jest.fn();
    const historyActions = {undoLayerEdit: jest.fn(), redoLayerEdit: jest.fn()};
    const Map = withLayerEditHistory(() => {
      const [root, setRoot] = React.useState<HTMLDivElement | null>(null);
      return (
        <LayerHistoryMapRoot
          className="kepler-gl"
          ref={setRoot}
          editable
          canUndo
          canRedo
          historyActions={
            historyActions as unknown as React.ComponentProps<
              typeof LayerHistoryMapRoot
            >['historyActions']
          }
        >
          <RootContext.Provider value={{current: root}}>
            {root ? popover : null}
          </RootContext.Provider>
        </LayerHistoryMapRoot>
      );
    });
    const popover = (
      <PopoverWithContent
        x={20}
        y={30}
        zoom={10}
        frozen
        coordinate={false}
        layerHoverProp={{
          layer,
          data: table.dataContainer.row(1),
          fields: table.fields,
          fieldsToShow: ['height', 'name'].map(name => ({name, format: null}))
        }}
        datasets={{places: table}}
        onClose={jest.fn()}
        setSelectedFeature={jest.fn()}
        onSetFeatures={jest.fn()}
        onUpdateDatasetRows={onUpdateDatasetRows}
        {...props}
      />
    );
    render(
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          <Map dispatch={jest.fn()} />
        </IntlProvider>
      </ThemeProvider>
    );
    return {onUpdateDatasetRows, historyActions};
  }
  const editButton = () => screen.queryByRole('button', {name: 'Edit values'});

  function startEditing(options?: Parameters<typeof setup>[0]) {
    const result = setup(options);
    fireEvent.click(editButton()!);
    return {...result, height: screen.getByRole('textbox', {name: 'height'})};
  }

  test('saves a changed value to the pinned row on Enter', () => {
    const {onUpdateDatasetRows, height} = startEditing();
    expect(height).toHaveValue('6');
    height.focus();
    fireEvent.change(height, {target: {value: '18'}});
    fireEvent.keyDown(height, {key: 'Enter'});
    expect(onUpdateDatasetRows.mock.calls).toEqual([['places', {index: 1, values: {height: 18}}]]);
  });

  test.each(['Enter', 'Escape'])('the undo shortcut works right after %s', key => {
    const {historyActions, height} = startEditing();
    height.focus();
    fireEvent.change(height, {target: {value: '18'}});
    fireEvent.keyDown(height, {key});
    fireEvent.keyDown(document.activeElement!, {key: 'z', metaKey: true});
    expect(historyActions.undoLayerEdit).toHaveBeenCalledTimes(1);
  });

  test('keeps an invalid value in the input and says why', () => {
    const {onUpdateDatasetRows, height} = startEditing();
    fireEvent.change(height, {target: {value: 'tall'}});
    fireEvent.blur(height);
    expect(height).toHaveValue('tall');
    expect(height).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent('integer');
    expect(onUpdateDatasetRows).not.toHaveBeenCalled();
  });

  test('keeps a value that the Arrow column cannot store', () => {
    const arrowTable = new arrow.Table({
      height: arrow.vectorFromArray([5, 6], new arrow.Int8())
    });
    const {onUpdateDatasetRows, height} = startEditing({
      data: {
        fields: arrowSchemaToFields(arrowTable),
        cols: [arrowTable.getChildAt(0)!],
        rows: [],
        arrowTable
      }
    });
    fireEvent.change(height, {target: {value: '128'}});
    fireEvent.blur(height);
    expect(height).toHaveValue('128');
    expect(height).toBeInvalid();
    expect(onUpdateDatasetRows).not.toHaveBeenCalled();

    fireEvent.change(height, {target: {value: '127'}});
    fireEvent.blur(height);
    expect(onUpdateDatasetRows.mock.calls).toEqual([['places', {index: 1, values: {height: 127}}]]);
  });

  test('Escape and an unchanged value save nothing', () => {
    const {onUpdateDatasetRows, height} = startEditing();
    height.focus();
    fireEvent.change(height, {target: {value: '18'}});
    fireEvent.keyDown(height, {key: 'Escape'});
    expect(height).toHaveValue('6');
    height.focus();
    fireEvent.blur(height);
    expect(onUpdateDatasetRows).not.toHaveBeenCalled();
  });

  test.each<[string, Parameters<typeof setup>[0]]>([
    ['the tooltip follows the cursor', {props: {frozen: false}}],
    ['the map is read-only', {props: {onUpdateDatasetRows: undefined}}],
    ['the dataset reloads from a URL', {type: 'externally-hosted'}],
    ['the layer is aggregated', {layer: new KeplerGlLayers.GridLayer({dataId: 'places'})}],
    [
      'a line is built from many rows',
      {layer: new KeplerGlLayers.GeojsonLayer({dataId: 'places', columnMode: 'table'})}
    ]
  ])('is not offered when %s', (_reason, options) => {
    setup(options);
    expect(editButton()).not.toBeInTheDocument();
  });

  test('is off unless the application turns it on', () => {
    initApplicationConfig({enableValueEditing: DEFAULT_VALUE_EDITING});
    setup();
    expect(editButton()).not.toBeInTheDocument();
  });
});
