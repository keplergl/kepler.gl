// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, fireEvent, render, within} from '@testing-library/react';
import {Provider} from 'react-redux';
import {createStore} from 'redux';
import {ThemeProvider} from 'styled-components';
import {createIntl, IntlProvider} from 'react-intl';

import {
  BinType,
  ChartType,
  computeChart,
  createBarChart,
  createBigNumberChart,
  createHeatmapChart,
  createHorizontalBarChart,
  createLayerChart,
  createLineChart,
  createPivotTableChart,
  LayerChartType
} from '@kepler.gl/charts';
import {VisStateActions} from '@kepler.gl/actions';
import {LayerClasses} from '@kepler.gl/layers';
import {processRowObject} from '@kepler.gl/processors';
import {INITIAL_VIS_STATE, visStateReducer, visStateUpdaters} from '@kepler.gl/reducers';
import {ChartsSchema, chartPropsV1, KeplerGlSchema, VisState} from '@kepler.gl/schemas';
import {KeplerTable} from '@kepler.gl/table';
import {theme} from '@kepler.gl/styles';
import {messages} from '@kepler.gl/localization';
import {
  generatePolygonFilter,
  getApplicationConfig,
  initApplicationConfig,
  nextDown
} from '@kepler.gl/utils';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

import {ChartPanelContentFactory} from './chart-panel';
import ChartManagerFactory, {ChartManagerState} from './chart-manager';

jest.mock('@kepler.gl/charts', () => {
  const actual = jest.requireActual('@kepler.gl/charts');
  return {...actual, computeChart: jest.fn(actual.computeChart)};
});

jest.mock('../../side-panel/common/source-data-selector', () => {
  const SourceDataSelectorFactory = () => () => null;
  SourceDataSelectorFactory.deps = [];
  return {__esModule: true, default: SourceDataSelectorFactory};
});

const EmptyControl = () => null;
const ChartPanelContent = ChartPanelContentFactory(
  EmptyControl as any,
  EmptyControl as any,
  EmptyControl as any,
  EmptyControl as any
);
const chart = createBigNumberChart({id: 'chart-1', title: 'Rows', pinned: true});

function renderChartPanel(hidePinAction: boolean) {
  return renderWithTheme(
    <IntlProvider locale="en" messages={messages.en}>
      <ChartPanelContent
        charts={[chart]}
        datasets={{}}
        layers={[]}
        readOnly
        hidePinAction={hidePinAction}
      />
    </IntlProvider>
  );
}

describe('ChartPanelContent', () => {
  test('keeps ordinary pinned charts dismissible', () => {
    const {getByLabelText, getByText} = renderChartPanel(false);

    expect(getByLabelText('Unpin chart')).toBeInTheDocument();
    expect(getByText('Select a dataset to plot this chart.')).toBeInTheDocument();
  });

  test('distinguishes missing values, row count, numeric zero, and categorical modes', () => {
    const dataset = makeDataset([[null], [4], [0], [8], [3], [7], [2]]);
    dataset.filteredIndex = [0];
    const valueField = {name: 'value', type: 'integer'};
    const groupField = {name: 'group', type: 'string'};
    const zeroDataset = makeDataset([[null], [0]], 'd2');
    const panelCharts = [
      createBigNumberChart({
        id: 'missing-average',
        dataId: 'd1',
        axis: {field: valueField, aggregation: 'average'}
      }),
      createBigNumberChart({
        id: 'field-count',
        title: 'Count with remembered field',
        dataId: 'd1',
        axis: {field: valueField, aggregation: 'count'}
      }),
      createBigNumberChart({id: 'row-count', dataId: 'd1'}),
      createBigNumberChart({
        id: 'zero-average',
        dataId: 'd2',
        axis: {field: valueField, aggregation: 'average'}
      }),
      createBigNumberChart({
        id: 'categorical-mode',
        dataId: 'd1',
        applyFilters: false,
        axis: {field: groupField, aggregation: 'mode'}
      })
    ];
    const {container} = renderWithTheme(
      <IntlProvider locale="en" messages={messages.en}>
        <ChartPanelContent
          charts={panelCharts}
          datasets={{d1: dataset, d2: zeroDataset}}
          layers={[]}
          readOnly
        />
      </IntlProvider>
    );
    const cards = Array.from(
      (container as HTMLElement).querySelectorAll<HTMLElement>('.chart-card')
    ).map(card => within(card));
    expect(cards[0].getByText('—')).toBeInTheDocument();
    expect(cards[0].getByText('average of value')).toBeInTheDocument();
    expect(cards[1].getByText('1')).toBeInTheDocument();
    expect(cards[1].getByText('Count of rows')).toBeInTheDocument();
    expect(cards[1].queryByText('count of value')).not.toBeInTheDocument();
    expect(cards[2].getByText('1')).toBeInTheDocument();
    expect(cards[3].getByText('0')).toBeInTheDocument();
    expect(cards[4].getByText('A')).toBeInTheDocument();
    expect(cards[4].getByText('mode of group')).toBeInTheDocument();
  });

  test('shows missing averages separately from measured zero in matrix charts', () => {
    const dataset = new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'name', type: 'string'},
        {name: 'category', type: 'string'},
        {name: 'value', type: 'integer'}
      ] as any,
      rows: [
        ['Alpha', 'A', 10],
        ['Beta', 'B', 0],
        ['Gamma', 'B', null]
      ]
    });
    const config = {
      dataId: 'd1',
      xAxis: {field: {name: 'name', type: 'string'}, aggregation: BinType.uniqueBin},
      yAxis: {field: {name: 'category', type: 'string'}, aggregation: BinType.uniqueBin},
      value: {field: {name: 'value', type: 'integer'}, aggregation: 'average'}
    } as const;
    const {getByLabelText, getByRole} = renderWithTheme(
      <IntlProvider locale="en" messages={messages.en}>
        <ChartPanelContent
          charts={[
            createHeatmapChart({...config, id: 'average-heatmap'}),
            createPivotTableChart({...config, id: 'average-pivot'}),
            createHeatmapChart({
              ...config,
              id: 'count-heatmap',
              value: {...config.value, aggregation: 'count'}
            })
          ]}
          datasets={{d1: dataset}}
          layers={[]}
          readOnly
        />
      </IntlProvider>
    );

    expect(getByLabelText('Alpha / A: 10')).toHaveTextContent('10');
    expect(getByLabelText('Beta / B: 0')).toHaveTextContent('0');
    expect(getByLabelText('Beta / A: No data')).toHaveTextContent('—');
    expect(getByLabelText('Gamma / B: No data')).toHaveTextContent('—');
    expect(getByLabelText('Beta / A: 0')).toHaveTextContent('0');

    const rows = within(getByRole('table')).getAllByRole('row');
    expect(
      within(rows[1])
        .getAllByRole('cell')
        .map(cell => cell.textContent)
    ).toEqual(['A', '10', '—', '—']);
    expect(
      within(rows[2])
        .getAllByRole('cell')
        .map(cell => cell.textContent)
    ).toEqual(['B', '—', '0', '—']);
  });

  test('renders immutable export charts without pin actions', () => {
    const {queryByLabelText, getByText} = renderChartPanel(true);

    expect(queryByLabelText('Unpin chart')).toBeNull();
    expect(getByText('Select a dataset to plot this chart.')).toBeInTheDocument();
  });

  test('keeps heatmap averages and selections distinct when category labels contain pipes', () => {
    const xField = {name: 'x', type: 'string'};
    const yField = {name: 'y', type: 'string'};
    const valueField = {name: 'value', type: 'integer'};
    const dataset = new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
      fields: [xField, yField, valueField] as any,
      rows: [
        ['A', 'B|C', 0],
        ['A|B', 'B|C', 10],
        ['A', 'C', 20]
      ]
    });
    const heatmap = createHeatmapChart({
      id: 'heatmap',
      dataId: 'd1',
      pinned: true,
      xAxis: {field: xField, aggregation: BinType.uniqueBin},
      yAxis: {field: yField, aggregation: BinType.uniqueBin},
      value: {field: valueField, aggregation: 'average'},
      crossFilter: {
        enabled: true,
        filterId: 'selection',
        fieldNames: {x: 'x', y: 'y'},
        value: {x: 'A|B|C', y: 'B|C'}
      }
    });
    const {getByRole, store} = renderManager({
      ...INITIAL_VIS_STATE,
      datasets: {d1: dataset},
      charts: [heatmap]
    });
    const measured = getByRole('button', {name: /^A \/ B\|C:/});
    const missing = getByRole('button', {name: 'A|B / C: No data'});
    expect(measured).toHaveTextContent('0');
    expect(missing).toHaveTextContent('—');
    expect(measured).toHaveAttribute('aria-pressed', 'true');
    expect(missing).not.toHaveAttribute('aria-pressed');

    fireEvent.click(missing);
    expect(missing).toHaveAttribute('aria-pressed', 'true');
    expect(measured).not.toHaveAttribute('aria-pressed');
    expect(store.getState().visState.filters.map(filter => filter.value)).toEqual([['A|B'], ['C']]);
    fireEvent.click(measured);
    expect(store.getState().visState.filters.map(filter => filter.value)).toEqual([['A'], ['B|C']]);
    fireEvent.click(measured);
    expect(store.getState().visState.filters).toHaveLength(0);
  });
});

const intl = createIntl({locale: 'en', messages: messages.en});
const ChartManager = ChartManagerFactory(
  ChartPanelContent,
  (({children}) => <div>{children}</div>) as any,
  EmptyControl as any
);

function makeDataset(rows: Array<Array<number | null>> = [[1], [2], [3], [4]], id = 'd1') {
  const dataset = new KeplerTable({info: {id}, color: [0, 0, 0]});
  return dataset.updateSchema({
    fields: [
      {name: 'value', type: 'integer'},
      {name: 'group', type: 'string'}
    ] as any,
    rows: rows.map((row, index) => [...row, index % 2 ? 'B' : 'A'])
  });
}

function makeState(): VisState {
  const state = {
    ...INITIAL_VIS_STATE,
    datasets: {d1: makeDataset()},
    charts: [createBigNumberChart({id: 'c1', dataId: 'd1', title: 'Rows', pinned: true})]
  };
  return visStateUpdaters.createOrUpdateFilterUpdater(state, {
    id: 'range',
    dataId: 'd1',
    field: 'value',
    value: [1, 3]
  });
}

function renderManager(
  initialState = makeState(),
  initialProps: Partial<ChartManagerState> = {},
  Manager = ChartManager
) {
  const store = createStore(
    (state: {visState: VisState} = {visState: initialState}, action: any) => ({
      visState:
        action.type === 'replace' ? action.visState : visStateReducer(state.visState, action)
    })
  );
  const wrapper = ({children}) => (
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <IntlProvider locale="en" messages={messages.en}>
          {children}
        </IntlProvider>
      </ThemeProvider>
    </Provider>
  );
  const result = render(<Manager intl={intl} {...initialProps} />, {wrapper});
  return {
    ...result,
    store,
    dispatch: action =>
      act(() => {
        store.dispatch(action);
      }),
    rerenderManager: (props: Partial<ChartManagerState>) =>
      result.rerender(<Manager intl={intl} {...props} />)
  };
}

function lastChartValue() {
  const results = jest.mocked(computeChart).mock.results;
  return results[results.length - 1].value.value;
}

describe('ChartManager reactivity', () => {
  beforeEach(() => jest.mocked(computeChart).mockClear());

  test('skips unchanged parent renders while keeping chart, panel and feature changes live', () => {
    const {enableChartsPanel} = getApplicationConfig();
    const Header = jest.fn(({children, title}) => (
      <div data-testid="manager-header">
        {title}
        {children}
      </div>
    ));
    const Manager = ChartManagerFactory(ChartPanelContent, Header as any, EmptyControl as any);
    const {rerenderManager, dispatch, getByDisplayValue, queryByDisplayValue, queryByTestId} =
      renderManager(makeState(), {}, Manager);
    expect(Header).toHaveBeenCalledTimes(1);
    rerenderManager({});
    dispatch(VisStateActions.onMouseMove({point: [1, 2], lngLat: [1, 2]} as any));
    expect(Header).toHaveBeenCalledTimes(1);
    expect(computeChart).toHaveBeenCalledTimes(1);
    dispatch(VisStateActions.updateChart('c1', {title: 'Changed rows'}));
    expect(getByDisplayValue('Changed rows')).toBeInTheDocument();
    expect(Header).toHaveBeenCalledTimes(2);
    rerenderManager({panelActive: false});
    expect(queryByTestId('manager-header')).toBeNull();
    rerenderManager({panelActive: true});
    expect(Header).toHaveBeenCalledTimes(3);
    try {
      initApplicationConfig({enableChartsPanel: false});
      rerenderManager({});
      expect(queryByDisplayValue('Changed rows')).toBeNull();
      initApplicationConfig({enableChartsPanel: true});
      rerenderManager({});
      expect(getByDisplayValue('Changed rows')).toBeInTheDocument();
    } finally {
      initApplicationConfig({enableChartsPanel});
    }
  });

  test('reads the current feature flag on store updates without a parent render', () => {
    const {enableChartsPanel} = getApplicationConfig();
    try {
      const {dispatch, getByDisplayValue, queryByDisplayValue} = renderManager();
      expect(getByDisplayValue('Rows')).toBeInTheDocument();
      initApplicationConfig({enableChartsPanel: false});
      dispatch(VisStateActions.updateChart('c1', {title: 'Disabled rows'}));
      expect(queryByDisplayValue('Disabled rows')).toBeNull();
      initApplicationConfig({enableChartsPanel: true});
      dispatch(VisStateActions.updateChart('c1', {title: 'Enabled rows'}));
      expect(getByDisplayValue('Enabled rows')).toBeInTheDocument();
    } finally {
      initApplicationConfig({enableChartsPanel});
    }
  });

  test.each([true, false])('does not aggregate on pointer moves (panelActive=%s)', panelActive => {
    const state = makeState();
    const accessor = state.datasets.d1.gpuFilter.filterValueAccessor;
    const visitRow = jest.fn();
    state.datasets.d1.gpuFilter.filterValueAccessor =
      dc =>
      (...args) => {
        const getValue = accessor(dc)(...args);
        return (...valueArgs) => {
          visitRow();
          return getValue(...valueArgs);
        };
      };
    const {dispatch, store, getByText} = renderManager(state, {panelActive});
    expect(getByText('3')).toBeInTheDocument();
    expect(computeChart).toHaveBeenCalledTimes(1);
    expect(visitRow).toHaveBeenCalledTimes(4);
    for (let i = 0; i < 20; i++) {
      dispatch(VisStateActions.onMouseMove({point: [i, i], lngLat: [i, i]} as any));
    }
    expect(store.getState().visState.mousePos.mousePosition).toEqual([19, 19]);
    expect(computeChart).toHaveBeenCalledTimes(1);
    expect(visitRow).toHaveBeenCalledTimes(4);
    expect(getByText('3')).toBeInTheDocument();
  });

  test('updates GPU filters, playback values, chart options, and dataset replacement', () => {
    const {dispatch, store, getByText} = renderManager();
    expect(getByText('3')).toBeInTheDocument();
    dispatch(VisStateActions.setFilter(0, 'value', [2, 3]));
    expect(getByText('2')).toBeInTheDocument();
    dispatch(VisStateActions.setFilterAnimationTime(0, 'value', [3, 3]));
    expect(getByText('1')).toBeInTheDocument();
    dispatch(VisStateActions.updateChart('c1', {applyFilters: false}));
    expect(getByText('4')).toBeInTheDocument();
    dispatch({
      type: 'replace',
      visState: {...store.getState().visState, datasets: {d1: makeDataset([[5], [6]])}}
    });
    expect(getByText('2')).toBeInTheDocument();
    expect(computeChart).toHaveBeenCalledTimes(5);
  });

  test('selecting the Other bar filters the categories it represents', () => {
    const dataset = new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'group', type: 'string'},
        {name: 'value', type: 'integer'}
      ] as any,
      rows: [
        ['A', 100],
        ['B', 10],
        ['C', 20],
        ['C', 20],
        ['C', 20]
      ]
    });
    const {getByRole, store} = renderManager({
      ...INITIAL_VIS_STATE,
      datasets: {d1: dataset},
      charts: [
        createBarChart({
          id: 'categories',
          dataId: 'd1',
          pinned: true,
          numGroups: 1,
          groupOthers: true,
          xAxis: {field: {name: 'group', type: 'string'}, aggregation: BinType.uniqueBin},
          yAxis: {field: {name: 'value', type: 'integer'}, aggregation: 'average'}
        }),
        createBigNumberChart({id: 'count', dataId: 'd1', pinned: true})
      ]
    });
    fireEvent.click(getByRole('button', {name: 'Other: 17.5'}));
    expect(store.getState().visState.filters[0].value).toEqual(['C', 'B']);
    expect(lastChartValue()).toBe(4);
  });

  test('updates CPU filters and layer-dependent filter inputs', () => {
    const {dispatch, store, getByText} = renderManager();
    dispatch(VisStateActions.createOrUpdateFilter('category', 'd1', 'group', ['A']));
    expect(getByText('2')).toBeInTheDocument();
    dispatch(VisStateActions.setFilter(1, 'value', ['B']));
    expect(getByText('1')).toBeInTheDocument();
    dispatch(VisStateActions.removeFilter(1));
    expect(getByText('3')).toBeInTheDocument();
    const calls = jest.mocked(computeChart).mock.calls.length;
    dispatch({type: 'replace', visState: {...store.getState().visState, layers: []}});
    expect(computeChart).toHaveBeenCalledTimes(calls + 1);
    expect(getByText('3')).toBeInTheDocument();
  });

  test('keeps pinned visibility, panel controls, and immutable export responsive', () => {
    const {dispatch, rerenderManager, getByLabelText, queryByText, getByText, queryByLabelText} =
      renderManager(makeState(), {panelActive: false});
    fireEvent.click(getByLabelText('Unpin chart'));
    expect(queryByText('Rows')).toBeNull();
    rerenderManager({panelActive: true});
    expect(getByLabelText('Pin chart')).toBeInTheDocument();
    fireEvent.click(getByLabelText('Pin chart'));
    expect(getByLabelText('Unpin chart')).toBeInTheDocument();
    rerenderManager({panelActive: false, isExport: true});
    expect(getByText('Rows')).toBeInTheDocument();
    expect(queryByLabelText('Unpin chart')).toBeNull();
    dispatch(VisStateActions.updateChart('c1', {title: 'Updated rows', pinned: false}));
    expect(getByText('Updated rows')).toBeInTheDocument();
    dispatch(VisStateActions.removeChart('c1'));
    expect(queryByText('Updated rows')).toBeNull();
  });

  test.each([
    {
      boundary: '0.2',
      values: [0, nextDown(0.2), 0.2, nextDown(1.8), 2],
      bin: 0,
      selected: [0, 1]
    },
    {
      boundary: 'zero on a signed domain',
      values: [-1, -0.1, 0, 1],
      bin: 4,
      selected: [1]
    }
  ])('selects the same map and chart rows below $boundary', ({values, bin, selected}) => {
    const makeTable = () =>
      new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
        fields: [{name: 'measurement', type: 'real'}] as any,
        rows: values.map(value => [value])
      });
    const {container, store} = renderManager({
      ...INITIAL_VIS_STATE,
      datasets: {d1: makeTable()},
      charts: [
        createBarChart({
          id: 'histogram',
          dataId: 'd1',
          pinned: true,
          xAxis: {field: {name: 'measurement', type: 'real'}, aggregation: BinType.numericBin}
        }),
        createBigNumberChart({id: 'count', dataId: 'd1', pinned: true})
      ]
    });
    const bars = () => container.querySelectorAll('.bar-chart [role="button"]');
    const mapRows = (table = store.getState().visState.datasets.d1) => {
      // Deck renders the CPU-filtered indexes and compares its numeric channels in Float32.
      const {filterRange, filterValueAccessor} = table.gpuFilter;
      const getValues = filterValueAccessor(table.dataContainer)();
      return table.filteredIndex.filter(index =>
        getValues({index}).every((value, channel) => {
          const [min, max] = filterRange[channel];
          const attribute = Math.fround(Number(value));
          return attribute >= Math.fround(min) && attribute <= Math.fround(max);
        })
      );
    };
    fireEvent.click(bars()[bin]);
    expect(lastChartValue()).toBe(selected.length);
    expect(mapRows()).toEqual(selected);

    const saved = KeplerGlSchema.getConfigToSave(store.getState());
    const restored = visStateUpdaters.receiveMapConfigUpdater(
      {...INITIAL_VIS_STATE, datasets: {d1: makeTable()}},
      {
        payload: {
          config: KeplerGlSchema.parseSavedConfig(saved)!,
          options: {keepExistingConfig: true}
        }
      }
    );
    expect(mapRows(restored.datasets.d1)).toEqual(selected);

    fireEvent.click(bars()[9]);
    expect(lastChartValue()).toBe(1);
    expect(mapRows()).toEqual([values.length - 1]);
  });

  test('keeps all 10 polygon-filtered bins available across two bar selections', () => {
    const dataset = new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
      fields: ['value', 'lat', 'lng'].map(name => ({name, type: 'real'})),
      rows: [
        [0, 0, 0],
        [5, 0, 0.5],
        [10, 0, -0.5],
        [0, 0, 5],
        [100, 0, 5]
      ]
    });
    const point = new LayerClasses.point({
      id: 'points',
      dataId: 'd1',
      columns: {lat: {value: 'lat', fieldIdx: 1}, lng: {value: 'lng', fieldIdx: 2}}
    });
    const polygon = generatePolygonFilter([point], {
      type: 'Feature',
      id: 'selection',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
            [-1, -1]
          ]
        ]
      }
    });
    dataset.filterTable([polygon], [point]);
    const {container, store} = renderManager({
      ...INITIAL_VIS_STATE,
      datasets: {d1: dataset},
      layers: [point],
      filters: [polygon],
      charts: [
        createBarChart({
          id: 'histogram',
          dataId: 'd1',
          pinned: true,
          xAxis: {field: {name: 'value', type: 'real'}, aggregation: BinType.numericBin}
        })
      ]
    });
    const bars = () => Array.from(container.querySelectorAll('.bar-chart [role="button"]'));
    const labels = () => bars().map(bar => bar.getAttribute('aria-label'));
    const mapRows = () => store.getState().visState.datasets.d1.filteredIndexByLayer[point.id];
    const originalBins = labels();
    expect(originalBins).toHaveLength(10);
    expect(mapRows()).toEqual([0, 1, 2]);

    fireEvent.click(bars()[0]);
    expect(labels()).toEqual(originalBins);
    expect(bars()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(mapRows()).toEqual([0]);

    fireEvent.click(bars()[5]);
    expect(labels()).toEqual(originalBins);
    expect(bars()[5]).toHaveAttribute('aria-pressed', 'true');
    expect(mapRows()).toEqual([1]);
  });

  test('ignores unrelated parent renders and store changes with explicit visState', () => {
    const visState = makeState();
    const {dispatch, rerenderManager, getByText} = renderManager(makeState(), {visState});
    expect(getByText('3')).toBeInTheDocument();
    rerenderManager({
      visState: {...visState, mousePos: {...visState.mousePos, mousePosition: [2, 3]}}
    });
    expect(computeChart).toHaveBeenCalledTimes(1);
    dispatch(VisStateActions.setFilter(0, 'value', [2, 3]));
    expect(computeChart).toHaveBeenCalledTimes(1);
    rerenderManager({visState: {...visState, datasets: {d1: makeDataset([[5], [6]])}}});
    expect(getByText('2')).toBeInTheDocument();
    expect(lastChartValue()).toBe(2);
  });

  test('handles missing state inputs and later hydration', () => {
    const {dispatch, store, getByText, queryByText} = renderManager({} as VisState, {
      panelActive: false
    });
    expect(queryByText('Rows')).toBeNull();
    dispatch({type: 'replace', visState: makeState()});
    expect(getByText('3')).toBeInTheDocument();
    dispatch({type: 'replace', visState: {...store.getState().visState, datasets: {}}});
    expect(getByText('Select a dataset to plot this chart.')).toBeInTheDocument();
  });
});

test('loads old object bar selections and groups by object content after clearing', () => {
  const schema = new ChartsSchema({version: 'v1', properties: chartPropsV1});
  const dataset = new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema(
    processRowObject([
      {group: {district: 'north', zone: 1}},
      {group: {district: 'south', zone: 2}},
      {group: {zone: 1, district: 'north'}}
    ])!
  );
  const field = dataset.fields[0];
  const bar = createBarChart({
    id: 'bars',
    dataId: 'd1',
    pinned: true,
    xAxis: {field, aggregation: BinType.uniqueBin},
    crossFilter: {
      enabled: true,
      filterId: 'old-selection',
      fieldNames: {x: 'group'},
      value: {x: '[object Object]'}
    }
  });
  const unique = createBigNumberChart({
    dataId: 'd1',
    pinned: true,
    axis: {field, aggregation: 'countUnique'}
  });
  const reload = charts =>
    schema.load(JSON.parse(JSON.stringify(schema.save(charts))).charts).charts;
  const {getByRole, store, dispatch} = renderManager({
    ...INITIAL_VIS_STATE,
    datasets: {d1: dataset},
    charts: reload([bar, unique])
  });
  const oldBin = getByRole('button', {name: '[object Object]: 3'});
  expect(oldBin).toHaveAttribute('aria-pressed', 'true');
  expect(lastChartValue()).toBe(2);

  fireEvent.click(oldBin);
  const north = () => getByRole('button', {name: '{"district":"north","zone":1}: 2'});
  expect(getByRole('button', {name: '{"district":"south","zone":2}: 1'})).toBeInTheDocument();
  fireEvent.click(north());
  const state = store.getState().visState;
  dispatch({type: 'replace', visState: {...state, charts: reload(state.charts)}});
  expect(north()).toHaveAttribute('aria-pressed', 'true');
});

describe('time chart bin selection', () => {
  const start = Date.UTC(2020, 0, 1);
  const schema = new ChartsSchema({version: 'v1', properties: chartPropsV1});

  test('heatmap labels decode both time axes while selections keep distinct ranges', () => {
    const yStart = Date.UTC(2020, 0, 2);
    const dataset = new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
      fields: [
        {name: 'xTime', type: 'timestamp'},
        {name: 'yTime', type: 'timestamp'}
      ] as any,
      rows: Array.from({length: 31}, (_, i) => [start + i * 1000, yStart + i * 1000])
    });
    const heatmap = createHeatmapChart({
      id: 'time-heatmap',
      dataId: 'd1',
      pinned: true,
      numGroups: 2,
      xAxis: {field: {name: 'xTime', type: 'timestamp'}, aggregation: 'timeBin'},
      yAxis: {field: {name: 'yTime', type: 'timestamp'}, aggregation: 'timeBin'}
    });
    const {getByRole, store} = renderManager({
      ...INITIAL_VIS_STATE,
      datasets: {d1: dataset},
      charts: [heatmap]
    });
    const xLabel = '2020-01-01 00:00 – 2020-01-01 00:00';
    const yLabel = '2020-01-02 00:00 – 2020-01-02 00:00';
    const first = getByRole('button', {name: `${xLabel} / ${yLabel}: 15`});
    expect(first).toHaveAttribute('title', `${xLabel} / ${yLabel}: 15`);
    fireEvent.keyDown(first, {key: 'Enter'});
    let state = store.getState().visState;
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(state.filters.map(filter => filter.value)).toEqual([
      [start, start + 15000],
      [yStart, yStart + 15000]
    ]);
    expect(state.charts[0].crossFilter?.value?.x).not.toBe(`${xLabel}|${yLabel}`);

    const last = getByRole('button', {name: `${xLabel} / ${yLabel}: 16`});
    expect(last).toHaveAttribute('title', `${xLabel} / ${yLabel}: 16`);
    fireEvent.click(last);
    state = store.getState().visState;
    expect(first).not.toHaveAttribute('aria-pressed');
    expect(last).toHaveAttribute('aria-pressed', 'true');
    expect(state.filters.map(filter => filter.value)).toEqual([
      [start + 15000, start + 30000],
      [yStart + 15000, yStart + 30000]
    ]);
    expect(state.charts[0].crossFilter?.value?.x).toBe(`${xLabel}|${yLabel}`);
    fireEvent.click(last);
    expect(store.getState().visState.filters).toHaveLength(0);
  });

  function makeTimeState(horizontal: boolean): VisState {
    const dataset = new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
      fields: [{name: 'time', type: 'timestamp'}] as any,
      rows: Array.from({length: 31}, (_, i) => [start + i * 1000])
    });
    const timeAxis = {field: {name: 'time', type: 'timestamp'}, aggregation: 'timeBin'} as const;
    const valueAxis = {field: null, aggregation: 'count'} as const;
    const bar = createBarChart({
      id: 'time-bars',
      dataId: 'd1',
      pinned: true,
      xAxis: horizontal ? valueAxis : timeAxis,
      yAxis: horizontal ? timeAxis : valueAxis
    });
    return {
      ...INITIAL_VIS_STATE,
      datasets: {d1: dataset},
      charts: [
        {...bar, type: horizontal ? ChartType.horizontalBar : ChartType.barChart},
        createBigNumberChart({id: 'count', dataId: 'd1', pinned: true})
      ]
    };
  }

  test.each([false, true])('selects and restores distinct ranges (horizontal=%s)', horizontal => {
    const {container, store, dispatch, getByText} = renderManager(makeTimeState(horizontal));
    const bars = () =>
      Array.from(
        container.querySelectorAll(
          '.bar-chart [role="button"], .horizontal-bar-chart [role="button"]'
        )
      );
    expect(bars()).toHaveLength(10);
    expect(getByText('31')).toBeInTheDocument();
    fireEvent.click(bars()[0]);
    let state = store.getState().visState;
    expect(state.filters[0].value).toEqual([start, start + 3000]);
    const firstKey = state.charts[0].crossFilter?.value?.x;
    expect(bars().filter(bar => bar.getAttribute('aria-pressed') === 'true')).toEqual([bars()[0]]);
    expect(bars()).toHaveLength(10);
    // Existing range filters include both endpoints; changing that is a separate issue.
    expect(lastChartValue()).toBe(4);

    fireEvent.click(bars()[1]);
    state = store.getState().visState;
    expect(state.filters).toHaveLength(1);
    expect(state.filters[0].value).toEqual([start + 3000, start + 6000]);
    expect(state.charts[0].crossFilter?.value?.x).not.toEqual(firstKey);
    expect(bars().filter(bar => bar.getAttribute('aria-pressed') === 'true')).toEqual([bars()[1]]);

    const saved = JSON.parse(JSON.stringify(schema.save(state.charts)));
    const loaded = schema.load(saved.charts).charts;
    expect(loaded[0].crossFilter).toEqual(state.charts[0].crossFilter);
    dispatch({type: 'replace', visState: {...state, charts: loaded}});
    expect(bars()[1]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(bars()[1]);
    expect(store.getState().visState.filters).toHaveLength(0);
    expect(getByText('31')).toBeInTheDocument();

    fireEvent.click(bars()[9]);
    state = store.getState().visState;
    expect(state.charts[0].crossFilter?.value?.x).toBe('2020-01-01 00:00 – 2020-01-01 00:00');
    expect(state.filters[0].value).toEqual([start + 27000, start + 30000]);
    const legacy = schema.load(JSON.parse(JSON.stringify(schema.save(state.charts))).charts).charts;
    dispatch({type: 'replace', visState: {...state, charts: legacy}});
    expect(bars()[9]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(bars()[9]);
    expect(store.getState().visState.filters).toHaveLength(0);
  });
});

// Keep selectors as small controllable boundaries while exercising real chart computation,
// dataset changes and panel callbacks. Their own dropdown behavior is tested separately.
const TestFieldSelector = ({fields, value, onSelect}) => (
  <select
    aria-label="Chart field"
    value={value || ''}
    onChange={event => onSelect(fields.find(field => field.name === event.target.value) || null)}
  >
    <option value="">No field</option>
    {fields.map(field => (
      <option key={field.name} value={field.name}>
        {field.name}
      </option>
    ))}
  </select>
);
const TestSourceSelector = ({datasets, dataId, onSelect}) => (
  <select
    aria-label="Chart dataset"
    value={dataId || ''}
    onChange={event => onSelect(event.target.value)}
  >
    <option value="">No dataset</option>
    {Object.keys(datasets).map(id => (
      <option key={id} value={id}>
        {id}
      </option>
    ))}
  </select>
);
const PICKED_RANGE = {
  name: 'Picked',
  type: 'sequential',
  category: 'Custom',
  colors: ['#000000', '#777777', '#ffffff']
};
const TestColorSelector = ({colorSets, colorUI, setColorUI}) => (
  <>
    <output aria-label="Selected color">{JSON.stringify(colorSets[0].selectedColor)}</output>
    <output aria-label="Palette steps">{colorUI.colorRangeConfig.steps}</output>
    <button onClick={() => colorSets[0].setColor(colorSets[0].isRange ? PICKED_RANGE : [1, 2, 3])}>
      Pick color
    </button>
    <button
      onClick={() => setColorUI({colorRangeConfig: {reversed: !colorUI.colorRangeConfig.reversed}})}
    >
      Reverse palette
    </button>
    <button onClick={() => setColorUI({colorRangeConfig: {steps: 3}})}>Use three colors</button>
    <button onClick={() => setColorUI({showDropdown: !colorUI.showDropdown})}>Open palette</button>
  </>
);
const EditableChartPanel = ChartPanelContentFactory(
  TestFieldSelector as any,
  TestSourceSelector as any,
  TestColorSelector as any,
  (({onClose}) => <button onClick={onClose}>Close JSON editor</button>) as any
);

function renderEditable(
  chartConfig,
  datasets: Record<string, KeplerTable> = {d1: makeDataset()},
  layers: any[] = [],
  display: Record<string, boolean> = {isConfigActive: true}
) {
  const updateChart = jest.fn();
  const removeChart = jest.fn();
  return {
    updateChart,
    removeChart,
    ...renderWithTheme(
      <IntlProvider locale="en" messages={messages.en}>
        <EditableChartPanel
          charts={[{...chartConfig, display}]}
          datasets={datasets}
          layers={layers}
          visStateActions={{updateChart, removeChart} as any}
        />
      </IntlProvider>
    )
  };
}

describe('chart editing contracts', () => {
  test.each(['xAxis', 'yAxis'] as const)(
    'clearing %s on a same-field heatmap clears its selected cell and map filter',
    axisToClear => {
      const axis = {field: {name: 'group', type: 'string'}, aggregation: 'uniqueBin'} as const;
      const chart = createHeatmapChart({
        id: 'hm',
        dataId: 'd1',
        pinned: true,
        xAxis: axis,
        yAxis: axis
      });
      const {dispatch, getByRole, store} = renderManager({
        ...INITIAL_VIS_STATE,
        datasets: {d1: makeDataset()},
        charts: [chart]
      });
      const cell = getByRole('button', {name: 'A / A: 2'});
      fireEvent.click(cell);
      expect(cell).toHaveAttribute('aria-pressed', 'true');
      expect(store.getState().visState.datasets.d1.filteredIndex).toEqual([0, 2]);

      dispatch(VisStateActions.updateChart(chart.id, {[axisToClear]: {...axis, field: null}}));
      const {charts, datasets, filters} = store.getState().visState;
      expect(filters).toHaveLength(0);
      expect(datasets.d1.filteredIndex).toEqual([0, 1, 2, 3]);
      expect(charts[0].crossFilter?.value).toEqual({});
      expect(charts[0].crossFilter?.enabled).toBe(true);
    }
  );

  test.each([
    {kind: 'bar', createChart: createBarChart},
    {kind: 'line', createChart: createLineChart}
  ])(
    'clears the map filter and $kind chart selection after changing the bin field or removing its filter',
    ({createChart}) => {
      const chart = createChart({
        id: 'cross-filter',
        dataId: 'd1',
        applyFilters: true,
        pinned: true,
        display: {isConfigActive: true},
        xAxis: {field: {name: 'group', type: 'string'}, aggregation: 'uniqueBin'},
        yAxis: {field: {name: 'value', type: 'integer'}, aggregation: 'sum'}
      });
      const Manager = ChartManagerFactory(
        EditableChartPanel,
        (({children}) => <div>{children}</div>) as any,
        EmptyControl as any
      );
      const {dispatch, getAllByLabelText, getByRole, queryByRole, store} = renderManager(
        {...INITIAL_VIS_STATE, datasets: {d1: makeDataset()}, charts: [chart]},
        {},
        Manager
      );
      const selectBin = () => {
        const bin = getByRole('button', {name: 'A: 4'});
        fireEvent.click(bin);
        expect(bin).toHaveAttribute('aria-pressed', 'true');
        expect(store.getState().visState.filters).toHaveLength(1);
        expect(store.getState().visState.datasets.d1.filteredIndex).toHaveLength(2);
      };

      selectBin();
      fireEvent.change(getAllByLabelText('Chart field')[0], {target: {value: 'value'}});
      expect(store.getState().visState.filters).toHaveLength(0);
      expect(store.getState().visState.datasets.d1.filteredIndex).toHaveLength(4);
      expect(queryByRole('button', {pressed: true})).toBeNull();
      expect(store.getState().visState.charts[0].crossFilter?.enabled).toBe(true);

      fireEvent.change(getAllByLabelText('Chart field')[0], {target: {value: 'group'}});
      selectBin();
      dispatch(VisStateActions.removeFilter(0));
      expect(store.getState().visState.filters).toHaveLength(0);
      expect(store.getState().visState.datasets.d1.filteredIndex).toHaveLength(4);
      expect(queryByRole('button', {pressed: true})).toBeNull();
    }
  );

  test.each([
    [LayerChartType.TIME_SERIES, true],
    [LayerChartType.POINT_VALUES, false],
    [LayerChartType.POINT_TIME_SERIES, false],
    [LayerChartType.VERTICAL_PROFILE, false]
  ])('%s layer chart shows table field pickers: %s', (layerChartType, showsFields) => {
    const {queryByText} = renderEditable(
      createLayerChart('layer-1', layerChartType, {id: 'layer-chart', dataId: 'd1'})
    );
    expect(Boolean(queryByText('X axis'))).toBe(showsFields);
    expect(Boolean(queryByText('Feature id field'))).toBe(showsFields);
  });

  test('keeps a new big-number title accurate after changing its metric and dataset', () => {
    const firstDataset = makeDataset();
    const secondDataset = new KeplerTable({
      info: {id: 'd2', label: 'Second dataset'},
      color: [0, 0, 0]
    }).updateSchema({fields: firstDataset.fields, rows: [[7, 'A']]});
    const initial = makeState();
    const AddBigNumber = ({onSelect}) => (
      <button onClick={() => onSelect(ChartType.bigNumber)}>Add big number</button>
    );
    const Manager = ChartManagerFactory(
      EditableChartPanel,
      (({children}) => <div>{children}</div>) as any,
      AddBigNumber as any
    );
    const {getByRole, getByLabelText, getByText, store, dispatch} = renderManager(
      {...initial, charts: [], datasets: {d1: firstDataset, d2: secondDataset}},
      {},
      Manager
    );

    fireEvent.click(getByRole('button', {name: 'Add big number'}));
    const id = store.getState().visState.charts[0].id;
    fireEvent.change(getByLabelText('Chart field'), {target: {value: 'value'}});
    dispatch(
      VisStateActions.updateChart(id, {
        axis: {field: {name: 'value', type: 'integer'}, aggregation: 'sum'}
      })
    );
    expect(getByRole('textbox')).toHaveValue('Big number');
    expect(getByText('sum of value')).toBeInTheDocument();
    fireEvent.change(getByLabelText('Chart dataset'), {target: {value: 'd2'}});
    expect(getByRole('textbox')).toHaveValue('Big number');
    expect(getByText('Count of rows')).toBeInTheDocument();

    fireEvent.change(getByRole('textbox'), {target: {value: 'My custom title'}});
    fireEvent.change(getByLabelText('Chart dataset'), {target: {value: 'd1'}});
    expect(getByRole('textbox')).toHaveValue('My custom title');
  });

  test('renames/removes charts and toggles map filtering without replacing other settings', () => {
    const chart = createBigNumberChart({
      id: 'editable',
      dataId: 'd1',
      title: 'Rows',
      applyFilters: true,
      chartDisplay: {showCaption: true}
    });
    const {getByRole, getByLabelText, container, updateChart, removeChart} = renderEditable(chart);
    fireEvent.change(getByRole('textbox'), {target: {value: 'Filtered rows'}});
    expect(updateChart).toHaveBeenLastCalledWith('editable', {title: 'Filtered rows'});
    fireEvent.click(container.querySelector('#editable-apply-filters') as HTMLInputElement);
    expect(updateChart).toHaveBeenLastCalledWith('editable', {applyFilters: false});
    fireEvent.click(getByLabelText('Remove chart'));
    expect(removeChart).toHaveBeenCalledWith('editable');
  });

  test('changing a big-number field preserves aggregation and clearing removes the field', () => {
    const chart = createBigNumberChart({
      id: 'editable',
      dataId: 'd1',
      axis: {field: {name: 'value', type: 'integer'}, aggregation: 'sum'}
    });
    const {getByLabelText, updateChart} = renderEditable(chart);
    fireEvent.change(getByLabelText('Chart field'), {target: {value: 'group'}});
    expect(updateChart).toHaveBeenLastCalledWith('editable', {
      axis: {field: {name: 'group', type: 'string'}, aggregation: 'sum', title: 'group'}
    });
    fireEvent.change(getByLabelText('Chart field'), {target: {value: ''}});
    expect(updateChart).toHaveBeenLastCalledWith('editable', {
      axis: {field: null, aggregation: 'sum', title: null}
    });
  });

  test.each([false, true])(
    'changing the bin axis synchronizes palette length with categories (horizontal=%s)',
    horizontal => {
      const chart = createBarChart({id: 'editable', dataId: 'd1'});
      const {getAllByLabelText, updateChart} = renderEditable({
        ...chart,
        type: horizontal ? ChartType.horizontalBar : ChartType.barChart
      });
      fireEvent.change(getAllByLabelText('Chart field')[horizontal ? 1 : 0], {
        target: {value: 'group'}
      });
      const update = updateChart.mock.calls[0][1];
      expect(update[horizontal ? 'yAxis' : 'xAxis']).toEqual({
        field: {name: 'group', type: 'string'},
        aggregation: 'uniqueBin',
        title: 'group'
      });
      expect(update.chartDisplay.colorRange.colors).toHaveLength(2);
    }
  );

  test('palette editing updates custom colors but opening its UI does not rewrite chart config', () => {
    const colorRange = {
      name: 'Example',
      category: 'Custom',
      type: 'sequential',
      colors: ['#112233', '#445566']
    };
    const chart = createBarChart({
      id: 'editable',
      dataId: 'd1',
      chartDisplay: {colorRange, showLegend: true}
    });
    const {getByText, updateChart} = renderEditable(chart);
    fireEvent.click(getByText('Open palette'));
    expect(updateChart).not.toHaveBeenCalled();
    fireEvent.click(getByText('Reverse palette'));
    expect(updateChart).toHaveBeenLastCalledWith('editable', {
      chartDisplay: expect.objectContaining({
        showLegend: true,
        colorRange: expect.objectContaining({colors: ['#445566', '#112233']})
      })
    });
    fireEvent.click(getByText('Use three colors'));
    expect(updateChart.mock.calls[1][1].chartDisplay.colorRange.colors).toHaveLength(3);
  });

  test('dataset switching removes incompatible field references', () => {
    const chart = createBigNumberChart({
      id: 'editable',
      dataId: 'd1',
      axis: {field: {name: 'value', type: 'integer'}, aggregation: 'sum'}
    });
    const other = new KeplerTable({info: {id: 'd2'}, color: [0, 0, 0]}).updateSchema({
      fields: [{name: 'other', type: 'string'}] as any,
      rows: [['x']]
    });
    const {getByLabelText, updateChart} = renderEditable(chart, {
      d1: makeDataset(),
      d2: other
    } as any);
    fireEvent.change(getByLabelText('Chart dataset'), {target: {value: 'd2'}});
    expect(updateChart).toHaveBeenCalledWith(
      'editable',
      expect.objectContaining({dataId: 'd2', axis: expect.objectContaining({field: null})})
    );
  });
});

describe('chart-owned GPU filter exclusion', () => {
  test.each([false, true])('retains external same-field filters (heatmap=%s)', heatmap => {
    let state = makeState();
    state = visStateUpdaters.createOrUpdateFilterUpdater(state, {
      id: 'range',
      dataId: 'd1',
      field: 'value',
      value: [2, 3]
    });
    const axis = {field: {name: 'value', type: 'integer'}, aggregation: 'unique'} as any;
    const chart = heatmap
      ? createHeatmapChart({id: 'filtered', dataId: 'd1', pinned: true, xAxis: axis, yAxis: axis})
      : createBarChart({id: 'filtered', dataId: 'd1', pinned: true, xAxis: axis});
    const {container, store, queryAllByRole, dispatch} = renderManager({...state, charts: [chart]});
    const buttons = () =>
      heatmap
        ? queryAllByRole('button', {name: /^[23] \/ [23]:/})
        : Array.from(container.querySelectorAll('.bar-chart [role="button"]'));
    const before = buttons().map(button => button.getAttribute('aria-label'));
    expect(buttons().length).toBeGreaterThan(0);
    fireEvent.click(buttons()[0]);
    expect(store.getState().visState.charts[0].crossFilter?.enabled).toBe(true);
    expect(buttons().map(button => button.getAttribute('aria-label'))).toEqual(before);
    const calls = jest.mocked(computeChart).mock.calls;
    expect(calls[calls.length - 1][1]?.filteredIndex).toEqual([1, 2]);
    fireEvent.click(buttons()[0]);
    expect(store.getState().visState.filters.map(filter => filter.id)).toEqual(['range']);
    expect(buttons().map(button => button.getAttribute('aria-label'))).toEqual(before);
    fireEvent.click(buttons()[0]);
    dispatch(VisStateActions.setFilter(0, 'value', [3, 3]));
    const updated = jest.mocked(computeChart).mock.calls;
    expect(updated[updated.length - 1][1]?.filteredIndex).toEqual([2]);
  });
});

const TYPED_FIELDS = [
  {name: 'name', type: 'string'},
  {name: 'price', type: 'real'},
  {name: 'start', type: 'timestamp'},
  {name: 'end', type: 'timestamp'}
];
const field = (name: string) => {
  const {type} = TYPED_FIELDS.find(item => item.name === name) as {type: string};
  return {name, type};
};

function makeTypedDataset(id = 'd1') {
  return new KeplerTable({info: {id}, color: [0, 0, 0]}).updateSchema({
    fields: TYPED_FIELDS as any,
    rows: [
      ['A', 1.5, 1577836800000, 1577923200000],
      ['B', 2.5, 1580515200000, 1580601600000],
      ['C', 3.5, 1583020800000, 1583107200000]
    ]
  });
}

/** Open the dropdown in the settings row with this label. */
function openDropdown(container: HTMLElement, label: string): HTMLElement[] {
  const row = within(container).getByText(label).closest('.side-panel-panel__label')
    ?.parentElement as HTMLElement;
  fireEvent.click(row.querySelector('.item-selector__dropdown') as HTMLElement);
  return Array.from(document.querySelectorAll<HTMLElement>('.list__item'));
}

function chooseOption(container: HTMLElement, label: string, option: string) {
  const item = openDropdown(container, label).find(node => node.textContent === option);
  fireEvent.click(item as HTMLElement);
}

describe('chart settings controls', () => {
  const originalIntersectionObserver = window.IntersectionObserver;

  beforeAll(() => {
    window.IntersectionObserver = class {
      observe() {
        return undefined;
      }
      unobserve() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    } as unknown as typeof IntersectionObserver;
  });

  afterAll(() => {
    window.IntersectionObserver = originalIntersectionObserver;
  });

  const selectField = (view, index: number, value: string) =>
    fireEvent.change(view.getAllByLabelText('Chart field')[index], {target: {value}});

  test.each([
    {kind: 'big number', createChart: createBigNumberChart, axis: 'axis'},
    {kind: 'horizontal bar', createChart: createHorizontalBarChart, axis: 'xAxis'},
    {kind: 'vertical bar', createChart: createBarChart, axis: 'yAxis'},
    {kind: 'line', createChart: createLineChart, axis: 'yAxis'},
    {kind: 'heatmap', createChart: createHeatmapChart, axis: 'value'},
    {kind: 'pivot table', createChart: createPivotTableChart, axis: 'value'}
  ])('changing the $kind aggregation keeps the measured field', ({createChart, axis}) => {
    const measure = {field: field('price'), aggregation: 'sum', title: 'price'};
    const view = renderEditable(
      createChart({id: 'editable', dataId: 'd1', [axis]: measure} as any),
      {d1: makeTypedDataset()}
    );
    chooseOption(view.container, 'Aggregation', 'Maximum');
    expect(view.updateChart).toHaveBeenCalledTimes(1);
    expect(view.updateChart).toHaveBeenCalledWith('editable', {
      [axis]: {...measure, aggregation: 'maximum'}
    });
  });

  test.each([
    {name: 'price', aggregation: BinType.numericBin},
    {name: 'start', aggregation: BinType.timeBin},
    {name: 'name', aggregation: BinType.uniqueBin},
    {name: '', aggregation: BinType.uniqueBin}
  ])('groups X values by $aggregation for field "$name"', ({name, aggregation}) => {
    const initial = name === 'name' ? 'price' : 'name';
    const view = renderEditable(
      createLineChart({
        id: 'editable',
        dataId: 'd1',
        xAxis: {field: field(initial), aggregation: BinType.uniqueBin}
      }),
      {d1: makeTypedDataset()}
    );
    selectField(view, 0, name);
    expect(view.updateChart.mock.calls[0][1].xAxis).toMatchObject({
      field: name ? field(name) : null,
      aggregation
    });
  });

  test.each([
    ['axis', {interval: 'month'}, {}],
    ['chart display', {}, {interval: 'month'}]
  ])('keeps the period from the %s when switching time fields', (_, axis, chartDisplay) => {
    const view = renderEditable(
      createLineChart({
        id: 'editable',
        dataId: 'd1',
        xAxis: {field: field('start'), aggregation: BinType.timeBin, ...axis} as any,
        chartDisplay
      }),
      {d1: makeTypedDataset()}
    );
    selectField(view, 0, 'end');
    expect(view.updateChart.mock.calls[0][1].xAxis).toMatchObject({
      field: field('end'),
      interval: 'month'
    });
    selectField(view, 0, 'price');
    expect(view.updateChart.mock.calls[1][1].xAxis.interval).toBeUndefined();
  });

  test('sets the time period on both places that read it and clears it with Auto', () => {
    const xAxis = {field: field('start'), aggregation: BinType.timeBin, interval: 'day'} as any;
    const view = renderEditable(
      createLineChart({id: 'editable', dataId: 'd1', xAxis, chartDisplay: {showLegend: true}}),
      {d1: makeTypedDataset()}
    );
    chooseOption(view.container, 'Period', 'Month');
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      xAxis: {...xAxis, interval: 'month'},
      chartDisplay: {showLegend: true, interval: 'month'}
    });
    chooseOption(view.container, 'Period', 'Auto');
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      xAxis: {...xAxis, interval: null},
      chartDisplay: {showLegend: true, interval: undefined}
    });
  });

  test.each([
    {
      name: 'time field',
      xAxis: {field: field('start'), aggregation: BinType.uniqueBin},
      shown: true
    },
    {
      name: 'text field',
      xAxis: {field: field('name'), aggregation: BinType.uniqueBin},
      shown: false
    },
    {name: 'missing axis', xAxis: undefined, shown: false}
  ])('offers a period only for time axes ($name)', ({xAxis, shown}) => {
    const chart = createLineChart({id: 'editable', dataId: 'd1'});
    const view = renderEditable({...chart, xAxis}, {d1: makeTypedDataset()});
    expect(Boolean(view.queryByText('Period'))).toBe(shown);
  });

  test('changing a line chart measure keeps its aggregation', () => {
    const view = renderEditable(
      createLineChart({
        id: 'editable',
        dataId: 'd1',
        yAxis: {field: null, aggregation: 'average'}
      }),
      {d1: makeTypedDataset()}
    );
    selectField(view, 1, 'price');
    expect(view.updateChart).toHaveBeenCalledWith('editable', {
      yAxis: {field: field('price'), aggregation: 'average', title: 'price'}
    });
  });

  test.each([
    {kind: 'heatmap', createChart: createHeatmapChart},
    {kind: 'pivot table', createChart: createPivotTableChart}
  ])('edits the Y and value fields of a $kind independently', ({createChart}) => {
    const view = renderEditable(
      createChart({id: 'editable', dataId: 'd1', value: {field: null, aggregation: 'average'}}),
      {d1: makeTypedDataset()}
    );
    selectField(view, 1, 'name');
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      yAxis: {field: field('name'), aggregation: BinType.uniqueBin, title: 'name'}
    });
    selectField(view, 2, 'price');
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      value: {field: field('price'), aggregation: 'average', title: 'price'}
    });
  });

  test('sets and clears the feature id field without losing other display settings', () => {
    const chart = createLayerChart('layer-1', LayerChartType.TIME_SERIES, {
      id: 'editable',
      dataId: 'd1',
      chartDisplay: {idField: 'price', numEntries: 7} as any
    });
    const view = renderEditable(chart, {d1: makeTypedDataset()});
    selectField(view, 2, 'name');
    expect(view.updateChart.mock.calls[0][1].chartDisplay).toMatchObject({
      idField: 'name',
      numEntries: 7
    });
    selectField(view, 2, '');
    expect(view.updateChart.mock.calls[1][1].chartDisplay).toMatchObject({
      idField: null,
      numEntries: 7
    });
  });

  test('moves a layer chart to another layer and its dataset', () => {
    const layers = [
      {id: 'layer-1', type: 'point', config: {label: 'Stations', dataId: 'd1'}},
      {id: 'layer-2', type: 'point', config: {label: '', dataId: 'd2'}}
    ];
    const chart = createLayerChart('layer-1', LayerChartType.TIME_SERIES, {
      id: 'editable',
      dataId: 'd1',
      title: 'My series'
    });
    const view = renderEditable(
      chart,
      {d1: makeTypedDataset(), d2: makeTypedDataset('d2')},
      layers
    );
    // A layer without a label is listed by id.
    chooseOption(view.container, 'Layer', 'layer-2');
    expect(view.updateChart).toHaveBeenCalledWith(
      'editable',
      expect.objectContaining({layerId: 'layer-2', dataId: 'd2', title: 'My series'})
    );
  });

  test('offers only layers that can supply the values of a coordinate chart', () => {
    const layers = [
      {id: 'points', type: 'point', config: {label: 'Points', dataId: 'd1'}},
      {id: 'raster', type: 'rasterTile', config: {label: 'Raster', dataId: 'd1'}}
    ];
    const view = renderEditable(
      createLayerChart('raster', LayerChartType.POINT_VALUES, {id: 'editable', dataId: 'd1'}),
      {d1: makeTypedDataset()},
      layers
    );
    expect(openDropdown(view.container, 'Layer').map(item => item.textContent)).toEqual(['Raster']);
  });

  test('switches a bar chart between a palette and a single color', () => {
    const chart = createBarChart({
      id: 'editable',
      dataId: 'd1',
      chartDisplay: {colorRange: PICKED_RANGE, showLegend: true} as any
    });
    const view = renderEditable(chart);
    fireEvent.click(view.getByText('Pick color'));
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      chartDisplay: {...chart.chartDisplay, colorRange: PICKED_RANGE}
    });
    chooseOption(view.container, 'Color by', 'Single color');
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {colorBy: 'none'});
    view.unmount();

    const single = renderEditable({...chart, colorBy: 'none'});
    const defaultColor = JSON.parse(single.getByLabelText('Selected color').textContent as string);
    expect(defaultColor).toHaveLength(3);
    fireEvent.click(single.getByText('Pick color'));
    expect(single.updateChart).toHaveBeenLastCalledWith('editable', {
      chartDisplay: {...chart.chartDisplay, color: [1, 2, 3]}
    });
    single.unmount();

    const saved = renderEditable({
      ...chart,
      colorBy: 'none',
      chartDisplay: {color: [9, 8, 7, 255]}
    });
    expect(saved.getByLabelText('Selected color')).toHaveTextContent('[9,8,7]');
  });

  test('heatmap palette picks update the chart and the step count shown', () => {
    const chart = createHeatmapChart({
      id: 'editable',
      dataId: 'd1',
      chartDisplay: {showLegend: true}
    });
    const view = renderEditable(chart);
    expect(view.getByLabelText('Palette steps')).toHaveTextContent('20');
    fireEvent.click(view.getByText('Open palette'));
    expect(view.updateChart).not.toHaveBeenCalled();

    fireEvent.click(view.getByText('Pick color'));
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      chartDisplay: {...chart.chartDisplay, colorRange: PICKED_RANGE}
    });
    expect(view.getByLabelText('Palette steps')).toHaveTextContent('3');
  });

  test('a heatmap without a saved palette starts from a sequential one and can be reversed', () => {
    const chart = {...createHeatmapChart({id: 'editable', dataId: 'd1'}), chartDisplay: {}};
    const view = renderEditable(chart);
    const initial = JSON.parse(view.getByLabelText('Selected color').textContent as string);
    expect(initial.type).toBe('sequential');
    expect(initial.colors).toHaveLength(20);

    fireEvent.click(view.getByText('Reverse palette'));
    const {colorRange} = view.updateChart.mock.calls[0][1].chartDisplay;
    expect(colorRange.reversed).toBe(true);
    expect(colorRange.colors).toEqual([...initial.colors].reverse());

    fireEvent.click(view.getByText('Use three colors'));
    expect(view.updateChart.mock.calls[1][1].chartDisplay.colorRange.colors).toHaveLength(3);
  });

  test('keeps a palette that already has one color per bar', () => {
    const colors = ['#111111', '#222222', '#333333'];
    const view = renderEditable(
      createBarChart({
        id: 'editable',
        dataId: 'd1',
        chartDisplay: {colorRange: {...PICKED_RANGE, colors}} as any
      }),
      {d1: makeTypedDataset()}
    );
    selectField(view, 0, 'name');
    expect(view.updateChart.mock.calls[0][1].chartDisplay.colorRange.colors).toEqual(colors);
    // Without a field there are no bars to match, so the palette is not touched.
    view.unmount();
    const cleared = renderEditable(
      createBarChart({
        id: 'editable',
        dataId: 'd1',
        xAxis: {field: field('name'), aggregation: BinType.uniqueBin}
      }),
      {d1: makeTypedDataset()}
    );
    selectField(cleared, 0, '');
    expect(cleared.updateChart.mock.calls[0][1]).toEqual({
      xAxis: {field: null, aggregation: BinType.uniqueBin, title: null}
    });
  });

  test('formats a big number with the chosen tick format', () => {
    const chart = createBigNumberChart({
      id: 'editable',
      dataId: 'd1',
      axis: {field: {name: 'value', type: 'integer'}, aggregation: 'sum'}
    });
    const datasets = {d1: makeDataset([[1200], [34]])};
    const view = renderEditable(chart, datasets);
    const options = openDropdown(view.container, 'Format Ticks');
    const percent = options.find(item => item.textContent?.includes('%')) as HTMLElement;
    fireEvent.click(percent);
    const update = view.updateChart.mock.calls[0][1];
    expect(update.chartDisplay).toMatchObject({showCaption: true});
    view.unmount();

    const formatted = renderEditable({...chart, ...update}, datasets);
    expect(formatted.getByText(/^123,?400(\.0+)?%$/)).toBeInTheDocument();
    formatted.unmount();

    const plain = renderEditable({...chart, chartDisplay: {format: 'NONE'}}, datasets);
    expect(plain.queryByText(/%$/)).not.toBeInTheDocument();
    expect(plain.getByText(/^1,?234$/)).toBeInTheDocument();
  });

  test.each([
    [undefined, false],
    [false, true]
  ])('toggles the pinned caption (showCaption=%s)', (showCaption, expected) => {
    const chart = createBigNumberChart({id: 'editable', dataId: 'd1'});
    const view = renderEditable({...chart, chartDisplay: {format: 'NONE', showCaption}});
    fireEvent.click(
      view.getByLabelText(expected ? 'Show caption when pinned' : 'Hide caption when pinned')
    );
    expect(view.updateChart).toHaveBeenCalledWith('editable', {
      chartDisplay: {format: 'NONE', showCaption: expected}
    });
  });

  test.each([
    {kind: 'big number', createChart: createBigNumberChart},
    {kind: 'bar', createChart: createBarChart}
  ])('pins and unpins a $kind chart from its header and its settings', ({createChart}) => {
    for (const pinned of [true, false]) {
      const view = renderEditable(createChart({id: 'editable', dataId: 'd1', pinned}));
      fireEvent.click(view.getByLabelText(pinned ? 'Unpin chart' : 'Pin chart'));
      fireEvent.click(view.container.querySelector('#editable-pinned') as HTMLInputElement);
      expect(view.updateChart.mock.calls).toEqual([
        ['editable', {pinned: !pinned}],
        ['editable', {pinned: !pinned}]
      ]);
      view.unmount();
    }
  });

  test('settings and the JSON editor replace each other', () => {
    const chart = createBarChart({id: 'editable', dataId: 'd1'});
    const view = renderEditable(chart, undefined, undefined, {
      isConfigActive: false,
      isJsonEditorActive: true
    });
    expect(view.queryByText('Options')).not.toBeInTheDocument();
    fireEvent.click(
      view.container.querySelector('[data-for="chart-settings_editable"]') as Element
    );
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      display: {isConfigActive: true, isJsonEditorActive: false}
    });
    fireEvent.click(view.getByText('Close JSON editor'));
    expect(view.updateChart).toHaveBeenLastCalledWith('editable', {
      display: {isConfigActive: false, isJsonEditorActive: false}
    });
    view.unmount();

    const settings = renderEditable(chart);
    fireEvent.click(settings.getByLabelText('Edit chart JSON'));
    expect(settings.updateChart).toHaveBeenLastCalledWith('editable', {
      display: {isConfigActive: false, isJsonEditorActive: true}
    });
  });

  test('toggles map filters on a bar chart', () => {
    const view = renderEditable(
      createBarChart({id: 'editable', dataId: 'd1', applyFilters: false})
    );
    fireEvent.click(view.container.querySelector('#editable-apply-filters') as HTMLInputElement);
    expect(view.updateChart).toHaveBeenCalledWith('editable', {applyFilters: true});
  });

  test('turning cross-filtering on and off starts without a selection', () => {
    const chart = createHeatmapChart({
      id: 'editable',
      dataId: 'd1',
      xAxis: {field: field('name'), aggregation: BinType.uniqueBin},
      yAxis: {field: field('price'), aggregation: BinType.uniqueBin}
    });
    const toggle = view =>
      fireEvent.click(view.container.querySelector('#editable-cross-filter') as HTMLInputElement);
    const datasets = {d1: makeTypedDataset()};
    const off = renderEditable(chart, datasets);
    toggle(off);
    const {crossFilter} = off.updateChart.mock.calls[0][1];
    expect(crossFilter).toEqual({
      enabled: true,
      filterId: expect.stringMatching(/^chart-editable-.+/),
      fieldNames: {x: 'name', y: 'price'},
      value: {}
    });
    off.unmount();

    const on = renderEditable({...chart, crossFilter: {...crossFilter, value: {x: 'A'}}}, datasets);
    toggle(on);
    expect(on.updateChart).toHaveBeenCalledWith('editable', {
      crossFilter: {...crossFilter, enabled: false, value: {}}
    });
  });
});

describe('chart-owned CPU filter exclusion', () => {
  const makeCategoryState = (charts): VisState => ({
    ...INITIAL_VIS_STATE,
    datasets: {
      d1: new KeplerTable({info: {id: 'd1'}, color: [0, 0, 0]}).updateSchema({
        fields: [
          {name: 'group', type: 'string'},
          {name: 'region', type: 'string'},
          {name: 'active', type: 'boolean'}
        ] as any,
        rows: [
          ['A', 'north', true],
          ['A', 'south', false],
          ['B', 'north', true],
          ['B', 'north', false],
          ['C', 'south', true]
        ]
      })
    },
    charts
  });
  const barChart = (name: string, type: string) =>
    createBarChart({
      id: 'bars',
      dataId: 'd1',
      pinned: true,
      xAxis: {field: {name, type}, aggregation: BinType.uniqueBin}
    });

  test('a selected bar keeps its siblings visible but still respects other CPU filters', () => {
    const state = visStateUpdaters.createOrUpdateFilterUpdater(
      makeCategoryState([barChart('group', 'string')]),
      {id: 'region', dataId: 'd1', field: 'region', value: ['north']}
    );
    const {container, getByRole, store} = renderManager(state);
    const labels = () =>
      Array.from(container.querySelectorAll('.bar-chart [role="button"]'))
        .map(bar => bar.getAttribute('aria-label'))
        .sort();
    expect(labels()).toEqual(['A: 1', 'B: 2']);

    fireEvent.click(getByRole('button', {name: 'B: 2'}));
    expect(store.getState().visState.datasets.d1.filteredIndex).toEqual([2, 3]);
    expect(labels()).toEqual(['A: 1', 'B: 2']);
  });

  test('selecting a boolean bar filters the map by that value', () => {
    const {getByRole, store} = renderManager(makeCategoryState([barChart('active', 'boolean')]));
    fireEvent.click(getByRole('button', {name: 'false: 2'}));
    expect(store.getState().visState.filters[0].value).toBe(false);
    expect(store.getState().visState.datasets.d1.filteredIndex).toEqual([1, 3]);
  });
});
