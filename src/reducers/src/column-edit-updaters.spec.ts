// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {
  AGGREGATION_TYPES,
  ALL_FIELD_TYPES,
  ANIMATION_WINDOW,
  AnnotationKind,
  FILTER_TYPES,
  PLOT_TYPES,
  SORT_ORDER
} from '@kepler.gl/constants';
import {VisStateActions} from '@kepler.gl/actions';
import {KeplerTable} from '@kepler.gl/table';
import SchemaManager, {VisState} from '@kepler.gl/schemas';
import {processArrowBatches} from '@kepler.gl/processors';
import {
  exportMapToHTML,
  exportToJsonString,
  getMapJSON,
  ArrowDataContainer
} from '@kepler.gl/utils';
import * as arrow from 'apache-arrow';
import {drainTasksForTesting, errorTaskInTest, succeedTaskInTest} from '@kepler.gl/tasks';
import type {
  LayerTextLabelEntry,
  PolygonFilter,
  RangeFilter,
  TimeRangeFilter
} from '@kepler.gl/types';

import visStateReducer from './vis-state';
import {getLayerHoverProp} from './layer-utils';
import {validateLayerWithData} from './vis-state-merger';
import {INITIAL_VIS_STATE} from './vis-state-updaters';

const reduceVisState = visStateReducer as (state: VisState, action: unknown) => VisState;

function arrowCities() {
  const source = new arrow.Table({
    lat: arrow.vectorFromArray([37, null], new arrow.Float64()),
    lng: arrow.vectorFromArray([-122, -123], new arrow.Float64()),
    population: arrow.vectorFromArray([1000, null], new arrow.Int32())
  });
  const data = processArrowBatches(source.batches);
  if (!data) throw new Error('Expected Arrow data');
  return reduceVisState(
    withTables(makeTable('cities', data)),
    VisStateActions.addLayer({
      id: 'cities-layer',
      type: 'point',
      config: {
        dataId: 'cities',
        columns: {lat: 'lat', lng: 'lng'},
        colorField: {name: 'population', type: ALL_FIELD_TYPES.integer}
      }
    })
  );
}

describe('Arrow column order through edits and saved maps', () => {
  test.each(['0', '2020', '4294967294', '00', '02020', '-1', '1.0', '1e3', '4294967295'])(
    'rename to %s preserves descriptor/vector order',
    name => {
      const initial = arrowCities();
      const original = initial.datasets.cities.dataContainer as ArrowDataContainer;
      const next = reduceVisState(
        initial,
        VisStateActions.renameTableColumn('cities', 'population', name)
      );
      const table = next.datasets.cities;
      const dc = table.dataContainer as ArrowDataContainer;
      expect(table.fields.map(f => f.name)).toEqual(['lat', 'lng', name]);
      expect(dc.getTable().schema.fields.map(f => f.name)).toEqual(['lat', 'lng', name]);
      expect(dc.flattenData()).toEqual([
        [37, -122, 1000],
        [null, -123, null]
      ]);
      expect(table.fields.map(f => f.valueAccessor({index: 0}))).toEqual([37, -122, 1000]);
      table.fields.forEach((_, i) => {
        expect(dc.getColumn(i).data[0].values.buffer).toBe(
          original.getColumn(i).data[0].values.buffer
        );
      });
      expect(initial.datasets.cities.fields[2].name).toBe('population');
      expect(original.getTable().schema.fields[2].name).toBe('population');
      expect(original.rowAsArray(0)).toEqual([37, -122, 1000]);
      const layer = next.layers[0];
      expect(layer.getPositionAccessor(dc)({index: 0})).toEqual([-122, 37, 0]);
      layer.formatLayerData(next.datasets);
      expect(Array.from((layer as any).geoArrowVector.get(0))).toEqual([-122, 37, 0]);
      expect(layer.config.colorField?.name).toBe(name);
    }
  );

  test('JSON, HTML and native IPC reload retain the renamed values and positions', () => {
    const next = reduceVisState(
      arrowCities(),
      VisStateActions.renameTableColumn('cities', 'population', '2020')
    );
    const saved = getMapJSON(
      {visState: next, mapState: {}, mapStyle: {}, uiState: {}},
      {hasData: true}
    );
    const json = JSON.parse(exportToJsonString(saved));
    const html = exportMapToHTML({...saved, mode: 'READ'});
    const datasetsMatch = html.match(/const datasets = (.+);/);
    const configMatch = html.match(/const config = (.+);/);
    if (!datasetsMatch || !configMatch) throw new Error('Expected embedded map data');
    const htmlData = JSON.parse(datasetsMatch[1]);
    const htmlConfig = JSON.parse(configMatch[1]);
    for (const document of [json, {datasets: htmlData, config: htmlConfig}]) {
      const loaded = SchemaManager.load(document);
      const dataset = loaded.datasets?.[0];
      if (!dataset) throw new Error('Expected reloaded dataset');
      const table = makeTable('cities', dataset.data);
      expect(table.fields.map(f => f.name)).toEqual(['lat', 'lng', '2020']);
      expect(table.dataContainer.rowAsArray(0)).toEqual([37, -122, 1000]);
      expect(next.layers[0].getPositionAccessor(table.dataContainer)({index: 0})).toEqual([
        -122, 37, 0
      ]);
    }
    const dc = next.datasets.cities.dataContainer as ArrowDataContainer;
    const ipc = arrow.tableFromIPC(arrow.tableToIPC(dc.getTable()));
    const processed = processArrowBatches(ipc.batches);
    if (!processed) throw new Error('Expected IPC data');
    const restored = makeTable('cities', processed);
    expect(restored.dataContainer.rowAsArray(0)).toEqual([37, -122, 1000]);
    expect(ipc.schema.fields.map(f => f.name)).toEqual(['lat', 'lng', '2020']);
    expect(ipc.getChild('2020')?.get(0)).toBe(1000);
  });
});

function makeTable(id: string, data: Parameters<KeplerTable['updateSchema']>[0]) {
  const table = new KeplerTable({
    info: {id, label: id, type: 'local'},
    color: [0, 0, 0]
  });
  return table.updateSchema(data);
}

function withTables(...tables: KeplerTable[]): VisState {
  return {
    ...INITIAL_VIS_STATE,
    datasets: Object.fromEntries(tables.map(table => [table.id, table]))
  };
}

function withFilter(state: VisState, dataId: string, column: string): VisState {
  return reduceVisState(state, VisStateActions.createOrUpdateFilter(undefined, dataId, column));
}

function withSyncedFilter(primary: KeplerTable, secondary: KeplerTable, column: string): VisState {
  return reduceVisState(
    withFilter(withTables(primary, secondary), primary.id, column),
    VisStateActions.setFilter(0, ['dataId', 'name'], [secondary.id, column], 1)
  );
}

function changeType(state: VisState, dataId: string, column: string, type: string): VisState {
  return reduceVisState(state, VisStateActions.changeTableColumnType(dataId, column, type));
}

function makeCities(id = 'cities') {
  const table = new KeplerTable({
    info: {id, label: id, type: 'local'},
    color: [0, 0, 0]
  });
  table.updateSchema({
    fields: [
      {name: 'lat', type: ALL_FIELD_TYPES.real},
      {name: 'lng', type: ALL_FIELD_TYPES.real},
      {name: 'region', type: ALL_FIELD_TYPES.string},
      {name: 'pop', type: ALL_FIELD_TYPES.integer}
    ],
    rows: [
      [37.7, -122.4, 'west', 10],
      [40.7, -74.0, 'east', 40]
    ]
  });
  return table;
}

function withCities(): VisState {
  const cities = makeCities();
  let state: VisState = {
    ...INITIAL_VIS_STATE,
    datasets: {cities},
    interactionConfig: {
      ...INITIAL_VIS_STATE.interactionConfig,
      tooltip: {
        ...INITIAL_VIS_STATE.interactionConfig.tooltip,
        config: {
          ...INITIAL_VIS_STATE.interactionConfig.tooltip.config,
          fieldsToShow: {
            cities: [{name: 'region', format: null}]
          }
        }
      }
    }
  };

  state = reduceVisState(
    state,
    VisStateActions.addLayer({
      id: 'cities-layer',
      type: 'point',
      config: {
        dataId: 'cities',
        label: 'cities',
        color: [255, 0, 0],
        columns: {lat: 'lat', lng: 'lng'},
        colorField: {name: 'region', type: 'string'},
        textLabel: [{field: {name: 'region', type: 'string'}}]
      }
    })
  );
  state = reduceVisState(
    state,
    VisStateActions.createOrUpdateFilter(undefined, 'cities', 'region')
  );
  state = reduceVisState(
    state,
    VisStateActions.addChart({
      id: 'region-chart',
      title: 'Regions',
      type: 'barChart',
      dataId: 'cities',
      applyFilters: true,
      display: {},
      chartDisplay: {},
      xAxis: {field: {name: 'region', type: 'string'}, aggregation: null, title: 'region'},
      yAxis: {field: {name: 'pop', type: 'integer'}, aggregation: 'sum', title: 'Population'},
      crossFilter: {
        enabled: false,
        filterId: 'region-chart-filter',
        fieldNames: {xAxis: 'region'},
        value: {}
      }
    })
  );
  return state;
}

function withPointLayers(...dataIds: string[]): VisState {
  return dataIds.reduce(
    (state, dataId) =>
      reduceVisState(
        state,
        VisStateActions.addLayer({
          id: `${dataId}-points`,
          type: 'point',
          config: {dataId, columns: {lat: 'lat', lng: 'lng'}}
        })
      ),
    withTables(...dataIds.map(id => makeCities(id)))
  );
}

function pickPoint(state: VisState, idx: number, id = state.layers[idx].id) {
  return {
    picked: true,
    index: 0,
    object: {index: 0},
    coordinate: [-122.4, 37.7],
    x: 0,
    y: 0,
    layer: {id, props: {id, idx}}
  };
}

function refreshReorderedRows(state: VisState, dataId: string): VisState {
  const {fields, dataContainer} = state.datasets[dataId];
  const rows = [1, 0].map(index => dataContainer.rowAsArray(index));
  return reduceVisState(
    state,
    VisStateActions.refreshDatasetSuccess(dataId, {notModified: false, data: {fields, rows}})
  );
}

describe('column edits', () => {
  beforeEach(() => {
    drainTasksForTesting();
  });

  test('renaming a timestamp preserves the bound layer age styling', () => {
    const cities = makeTable('cities', {
      fields: [
        {name: 'lat', type: 'real'},
        {name: 'lng', type: 'real'},
        {name: 'observed', type: 'timestamp', format: 'YYYY-MM-DDTHH:mm:ssZ'}
      ],
      rows: [[37, -122, '2024-01-01T00:00:00Z']]
    });
    const stops = [
      {ageMs: 0, opacity: 1},
      {ageMs: 1000, opacity: 0}
    ];
    let state = reduceVisState(
      withTables(cities),
      VisStateActions.addLayer({
        id: 'aged',
        type: 'point',
        config: {
          dataId: 'cities',
          columns: {lat: 'lat', lng: 'lng'},
          visConfig: {ageStyle: {timeField: 'observed', stops}}
        }
      })
    );
    expect(state.layers[0].config.visConfig.ageStyle).toEqual({timeField: 'observed', stops});
    state = reduceVisState(state, VisStateActions.renameTableColumn('cities', 'observed', 'time'));
    expect(state.layers[0].config.visConfig.ageStyle).toEqual({timeField: 'time', stops});
  });

  test('renaming an aggregate field preserves formatting and unrelated annotations', () => {
    const data = {
      fields: [
        {name: 'height', type: 'real'},
        {name: 'area', type: 'real'}
      ],
      rows: [[10, 20]]
    };
    let state = withTables(makeTable('cities', data), makeTable('other', data));
    const readout = {
      type: 'aggregate',
      dataId: 'cities',
      field: 'height',
      operation: 'average',
      scope: 'all',
      format: 'number'
    } as const;
    for (const binding of [{...readout, dataId: 'other'}, {...readout, field: 'area'}, readout]) {
      state = reduceVisState(
        state,
        VisStateActions.addAnnotation({
          kind: AnnotationKind.TEXT,
          anchorPoint: [0, 0],
          readout: binding
        })
      );
    }
    const [original, differentField, differentTable] = state.annotations;
    const next = reduceVisState(
      state,
      VisStateActions.renameTableColumn('cities', 'height', 'altitude')
    );
    expect(next.annotations[0].readout).toEqual({...readout, field: 'altitude'});
    expect(original.readout).toEqual(readout);
    expect(next.annotations[1]).toBe(differentField);
    expect(next.annotations[2]).toBe(differentTable);
    const saved = SchemaManager.getConfigToSave({
      visState: next,
      mapState: {},
      mapStyle: {},
      uiState: {}
    });
    expect(SchemaManager.parseSavedConfig(saved)?.visState).toHaveProperty(
      'annotations.0.readout',
      {
        ...readout,
        field: 'altitude'
      }
    );
  });

  test('renaming a measurement column preserves an annotation capture and targets only its dataset', () => {
    const data = {fields: [{name: 'height', type: 'real'}], rows: [[10]]};
    let state = withTables(makeTable('cities', data), makeTable('other', data));
    for (const dataId of ['other', 'cities']) {
      state = reduceVisState(
        state,
        VisStateActions.addAnnotation({
          kind: AnnotationKind.POINT,
          anchorPoint: [1, 2, 3],
          readout: {type: 'aggregate', dataId, field: 'height', operation: 'max'},
          elevation: {
            source: 'measurement',
            field: {dataId, name: 'height'},
            value: 10,
            unit: 'm',
            datum: 'MSL',
            reference: null,
            display: 'altitude',
            outputUnit: 'm',
            precision: 0,
            guide: 'none',
            marker: 'none'
          }
        })
      );
    }
    const [measured, other] = state.annotations;
    expect(measured).toMatchObject({
      elevation: {value: 10, field: {dataId: 'cities', name: 'height'}}
    });
    state = reduceVisState(
      state,
      VisStateActions.renameTableColumn('cities', 'height', 'altitude')
    );
    expect(state.annotations[0]).toMatchObject({
      anchorPoint: [1, 2, 3],
      readout: {type: 'aggregate', dataId: 'cities', field: 'altitude', operation: 'max'},
      elevation: {value: 10, field: {dataId: 'cities', name: 'altitude'}}
    });
    expect(state.annotations[1]).toBe(other);
  });

  test('rename changes the field identity stored in layers, filters, and saved maps', () => {
    let state = withCities();
    state.datasets.cities.hiddenColumns = ['region', 'pop'];
    expect(state.layers).toHaveLength(1);
    expect(state.filters[0].name).toEqual(['region']);

    state = reduceVisState(state, VisStateActions.renameTableColumn('cities', 'region', 'area'));

    const region = state.datasets.cities.fields.find(field => field.name === 'area');
    expect(region?.name).toBe('area');
    expect(region?.id).toBe('area');
    expect(region?.displayName).toBe('area');
    expect(state.datasets.cities.fields.map(field => field.name)).toEqual([
      'lat',
      'lng',
      'area',
      'pop'
    ]);
    expect(state.datasets.cities.dataContainer.rowAsArray(0)[2]).toBe('west');

    const layer = state.layers[0];
    expect(layer.config.columns.lat.value).toBe('lat');
    expect(layer.config.columns.lng.value).toBe('lng');
    expect(layer.config.colorField?.name).toBe('area');
    expect(layer.config.textLabel[0].field).toMatchObject({name: 'area'});
    expect(state.filters[0].name).toEqual(['area']);
    expect(state.charts[0].xAxis?.field?.name).toBe('area');
    expect(state.charts[0].yAxis?.field?.name).toBe('pop');
    expect(state.charts[0].crossFilter?.fieldNames).toEqual({xAxis: 'area'});
    expect(state.interactionConfig.tooltip.config.fieldsToShow.cities[0].name).toBe('area');
    expect(state.datasets.cities.hiddenColumns).toEqual(['area', 'pop']);

    const saved = SchemaManager.save({
      visState: state,
      mapState: {},
      mapStyle: {},
      uiState: {}
    });
    const savedVisState = saved.config.config.visState;
    expect(savedVisState.layers?.[0].visualChannels?.colorField).toEqual({
      name: 'area',
      type: 'string'
    });
    expect(savedVisState.layers?.[0].config.columns.lat).toBe('lat');
    expect(savedVisState.layers?.[0].config.textLabel?.[0].field).toMatchObject({name: 'area'});
    expect(JSON.stringify(savedVisState.filters)).toContain('area');
    expect(JSON.stringify(savedVisState.filters)).not.toContain('region');
    expect(savedVisState.charts?.[0].xAxis?.field?.name).toBe('area');
  });

  test('a label with several fields follows column edits', () => {
    let state = withCities();
    const [, , region, pop] = state.datasets.cities.fields;
    const labelField = () => state.layers[0].config.textLabel[0].field;
    state = reduceVisState(
      state,
      VisStateActions.layerTextLabelChange(state.layers[0], 0, 'field', [
        {field: region},
        {field: pop}
      ])
    );

    state = reduceVisState(state, VisStateActions.renameTableColumn('cities', 'region', 'area'));
    expect(labelField()).toMatchObject([{field: {name: 'area'}}, {field: {name: 'pop'}}]);

    state = reduceVisState(state, VisStateActions.setColumnDisplayFormat('cities', {pop: '.1f'}));
    expect(labelField()).toMatchObject([
      {field: {name: 'area'}},
      {field: {name: 'pop', displayFormat: '.1f'}}
    ]);
    expect(state.layerData[0].textLabels[0].getText({index: 0})).toMatch(/^area.*\npop +\d+\.0$/);

    // A refresh that would silently drop one of the fields is refused.
    const {fields} = state.datasets.cities;
    state = reduceVisState(
      state,
      VisStateActions.refreshDatasetSuccess('cities', {
        notModified: false,
        data: {fields: fields.filter(field => field.name !== 'pop'), rows: [[39, -122, 'west']]}
      })
    );
    expect(state.datasets.cities.metadata?.refreshError).toContain('pop');

    state = reduceVisState(state, VisStateActions.deleteTableColumn('cities', 'pop'));
    expect(labelField()).toMatchObject({name: 'area'});
  });

  test('retyping a column drops the format it had in a grouped label', () => {
    const table = makeTable('events', {
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'start', type: ALL_FIELD_TYPES.timestamp, format: 'x'}
      ],
      rows: [[37.7, -122.4, 1577836800000]]
    });
    let state = reduceVisState(
      withTables(table),
      VisStateActions.addLayer({
        id: 'events-layer',
        type: 'point',
        config: {
          dataId: 'events',
          columns: {lat: 'lat', lng: 'lng'},
          isVisible: true,
          textLabel: [
            {
              field: [
                {field: {name: 'lat', type: 'real'}, format: '.1f'},
                {field: {name: 'start', type: 'timestamp'}, format: 'YYYY'}
              ]
            }
          ]
        }
      })
    );
    expect(state.layers[0].config.textLabel[0].field).toMatchObject([
      {format: '.1f'},
      {format: 'YYYY'}
    ]);

    state = changeType(state, 'events', 'start', ALL_FIELD_TYPES.integer);

    const [layer] = state.layers;
    expect(layer.config.isVisible).toBe(true);
    const [lat, start] = layer.config.textLabel[0].field as LayerTextLabelEntry[];
    expect(lat.format).toBe('.1f');
    expect(start.field.type).toBe(ALL_FIELD_TYPES.integer);
    expect(start.format).toBeUndefined();
    expect(state.layerData[0].textLabels[0].getText({index: 0})).toMatch(
      /^lat +37\.7\nstart 1577836800000$/
    );
  });

  test('choosing label fields keeps a grouped label only while all its fields are chosen', () => {
    const state = withCities();
    const [lat, , region, pop] = state.datasets.cities.fields;
    const group = [{field: region}, {field: pop}];
    const grouped = reduceVisState(
      state,
      VisStateActions.layerTextLabelChange(state.layers[0], 0, 'field', group)
    );
    const choose = (chosen: unknown[]) =>
      reduceVisState(
        grouped,
        VisStateActions.layerTextLabelChange(grouped.layers[0], 'all', 'fields', chosen)
      ).layers[0].config.textLabel.map(label => label.field);

    expect(choose([region, pop, lat])).toEqual([group, lat]);
    expect(choose([region])).toEqual([region]);
  });

  test('delete drops references and refuses the last column', () => {
    let state = withCities();
    state.datasets.cities.hiddenColumns = ['region', 'pop'];
    state = reduceVisState(state, VisStateActions.deleteTableColumn('cities', 'pop'));

    expect(state.datasets.cities.fields.map(field => field.name)).toEqual(['lat', 'lng', 'region']);
    expect(state.layers).toHaveLength(1);
    expect(state.filters).toHaveLength(1);
    expect(state.charts[0].yAxis?.field).toBeNull();
    expect(state.datasets.cities.hiddenColumns).toEqual(['region']);

    state = reduceVisState(state, VisStateActions.deleteTableColumn('cities', 'lat'));
    expect(state.layers).toHaveLength(0);
    expect(state.datasets.cities.fields.map(field => field.name)).toEqual(['lng', 'region']);

    const only = new KeplerTable({
      info: {id: 'only', label: 'only', type: 'local'},
      color: [0, 0, 0]
    });
    only.updateSchema({
      fields: [{name: 'region', type: ALL_FIELD_TYPES.string}],
      rows: [['west']]
    });
    const single: VisState = {...INITIAL_VIS_STATE, datasets: {only}};
    const kept = reduceVisState(single, VisStateActions.deleteTableColumn('only', 'region'));
    expect(kept.datasets.only.fields.map(field => field.name)).toEqual(['region']);
  });

  test('deleting an unrelated column preserves an inverted numeric histogram', () => {
    const table = makeTable('data', {
      fields: [
        {name: 'unused', type: ALL_FIELD_TYPES.string},
        {name: 'value', type: ALL_FIELD_TYPES.integer},
        {name: 'category', type: ALL_FIELD_TYPES.string}
      ],
      rows: [
        ['x', 1, 'A'],
        ['x', 2, 'B'],
        ['x', 3, 'A']
      ]
    });
    let state = withFilter(withTables(table), 'data', 'category');
    state = reduceVisState(state, VisStateActions.setFilter(0, 'value', ['A']));
    state = withFilter(state, 'data', 'value');
    state = reduceVisState(state, VisStateActions.setFilter(1, 'value', [2, 2]));
    state = reduceVisState(state, VisStateActions.setFilter(1, 'inverted', true));
    const histogramCount = () =>
      (state.filters[1] as RangeFilter).bins?.data?.reduce((sum, bin) => sum + bin.count, 0);
    expect(histogramCount()).toBe(2);

    state = reduceVisState(state, VisStateActions.deleteTableColumn('data', 'unused'));

    expect(histogramCount()).toBe(2);
    expect(state.datasets.data.filteredIndex).toEqual([0, 2]);
    expect(state.datasets.data.fields.map(field => field.type)).toEqual([
      ALL_FIELD_TYPES.integer,
      ALL_FIELD_TYPES.string
    ]);
  });

  test('type change converts values and reconciles incompatible references', () => {
    let state = withCities();
    state = reduceVisState(
      state,
      VisStateActions.addLayer({
        id: 'cities-heatmap',
        type: 'heatmap',
        config: {
          dataId: 'cities',
          label: 'cities heatmap',
          color: [255, 0, 0],
          columns: {lat: 'lat', lng: 'lng'},
          weightField: {name: 'pop', type: 'integer'},
          textLabel: [{field: {name: 'pop', type: 'integer'}}]
        }
      })
    );
    state = changeType(state, 'cities', 'pop', ALL_FIELD_TYPES.string);

    const pop = state.datasets.cities.fields.find(field => field.name === 'pop');
    expect(pop).toMatchObject({type: ALL_FIELD_TYPES.string, analyzerType: 'STRING', format: ''});
    expect(state.datasets.cities.dataContainer.rowAsArray(0)[3]).toBe('10');
    expect(state.layers).toHaveLength(2);
    expect(
      (state.layers.find(layer => layer.id === 'cities-heatmap')?.config as {weightField?: unknown})
        .weightField
    ).toBeNull();
    expect(
      state.layers.find(layer => layer.id === 'cities-heatmap')?.config.textLabel[0].field
    ).toMatchObject({name: 'pop', type: 'string'});
    expect(state.charts[0].yAxis?.field).toEqual({name: 'pop', type: 'string'});
  });

  test('changing a filtered integer to string resets the incompatible range and warns', () => {
    const table = makeTable('values', {
      fields: [{name: 'value', type: ALL_FIELD_TYPES.integer}],
      rows: [[10], [15], [20], [30]]
    });
    let state = withFilter(withTables(table), 'values', 'value');
    state = reduceVisState(state, VisStateActions.setFilter(0, 'value', [10, 20]));
    drainTasksForTesting();
    state = changeType(state, 'values', 'value', ALL_FIELD_TYPES.string);

    expect(state.filters[0]).toMatchObject({type: FILTER_TYPES.multiSelect, value: []});
    expect(state.datasets.values.filteredIndex).toEqual([0, 1, 2, 3]);
    expect(state.datasets.values.dataContainer.rowAsArray(1)).toEqual(['15']);
    const [task] = drainTasksForTesting();
    expect(succeedTaskInTest(task, undefined).payload).toMatchObject({
      type: 'warning',
      message: expect.stringContaining('reset its numeric range filter')
    });

    state = reduceVisState(state, VisStateActions.setFilter(0, 'value', ['15']));
    expect(state.datasets.values.filteredIndex).toEqual([1]);
  });

  test.each(['barChart', 'heatmapChart'] as const)(
    'converting a selected %s axis to text clears its selection and owned filters',
    type => {
      const table = makeCities();
      const heatmap = type === 'heatmapChart';
      const filterId = 'selection';
      const xId = heatmap ? `${filterId}-x` : filterId;
      let state = withTables(table);
      state = reduceVisState(
        state,
        VisStateActions.addChart({
          ...withCities().charts[0],
          type,
          xAxis: {field: {name: 'pop', type: 'integer'}, aggregation: 'uniqueBin'},
          yAxis: {field: {name: 'region', type: 'string'}, aggregation: 'uniqueBin'},
          crossFilter: {
            enabled: true,
            filterId,
            fieldNames: heatmap ? {x: 'pop', y: 'region'} : {x: 'pop'},
            value: heatmap ? {x: '10|west', y: 'west'} : {x: '10'}
          }
        })
      );
      state = reduceVisState(
        state,
        VisStateActions.createOrUpdateFilter(xId, 'cities', 'pop', [10, 10])
      );
      if (heatmap) {
        state = reduceVisState(
          state,
          VisStateActions.createOrUpdateFilter(`${filterId}-y`, 'cities', 'region', ['west'])
        );
      }
      state = reduceVisState(
        state,
        VisStateActions.createOrUpdateFilter('manual', 'cities', 'region', ['west', 'east'])
      );

      state = changeType(state, 'cities', 'pop', ALL_FIELD_TYPES.string);
      expect(state.charts[0].crossFilter).toMatchObject({enabled: true, filterId, value: {}});
      expect(state.charts[0].crossFilter?.value).toEqual({});
      expect(state.filters.map(filter => filter.id)).toEqual(['manual']);
      expect(state.datasets.cities.filteredIndex).toEqual([0, 1]);

      state = reduceVisState(
        state,
        VisStateActions.createOrUpdateFilter(xId, 'cities', 'pop', ['10'])
      );
      expect(state.datasets.cities.filteredIndex).toEqual([0]);
    }
  );

  test('type change preserves polygon filters targeting the dataset', () => {
    let state = withCities();
    const polygonFilter: PolygonFilter = {
      id: 'polygon-filter',
      dataId: ['cities'],
      enabled: true,
      fixedDomain: true,
      view: 'side',
      isAnimating: false,
      speed: 1,
      name: [],
      type: FILTER_TYPES.polygon,
      fieldIdx: [],
      domain: null,
      value: {
        type: 'Feature',
        id: 'polygon-selection',
        properties: {filterId: 'polygon-filter'},
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-123, 37],
              [-122, 37],
              [-122, 38],
              [-123, 37]
            ]
          ]
        }
      },
      plotType: {type: PLOT_TYPES.histogram},
      yAxis: null,
      layerId: ['cities-layer'],
      gpu: false
    };

    state = {...state, filters: [...state.filters, polygonFilter]};
    state = changeType(state, 'cities', 'pop', ALL_FIELD_TYPES.string);

    expect(state.filters.find(filter => filter.id === polygonFilter.id)).toBe(polygonFilter);

    state = reduceVisState(state, VisStateActions.deleteTableColumn('cities', 'lat'));

    expect(state.layers).toHaveLength(0);
    expect(state.filters.find(filter => filter.id === polygonFilter.id)).toBeUndefined();
    expect(state.datasets.cities.filterRecord?.gpu).not.toContainEqual(
      expect.objectContaining({id: polygonFilter.id})
    );
    expect(state.datasets.cities.filterRecord?.cpu).not.toContainEqual(
      expect.objectContaining({id: polygonFilter.id})
    );
  });

  test('type change preserves an existing sort on another column', () => {
    let state = withCities();
    state = reduceVisState(
      state,
      VisStateActions.sortTableColumn('cities', 'region', SORT_ORDER.ASCENDING)
    );
    expect(state.datasets.cities.sortColumn).toEqual({region: SORT_ORDER.ASCENDING});
    expect(state.datasets.cities.sortOrder).toEqual([1, 0]);

    state = changeType(state, 'cities', 'pop', ALL_FIELD_TYPES.string);

    expect(state.datasets.cities.sortColumn).toEqual({region: SORT_ORDER.ASCENDING});
    expect(state.datasets.cities.sortOrder).toEqual([1, 0]);
  });

  test('type change clears timeline state when a time filter becomes non-time', () => {
    const events = makeTable('events', {
      fields: [
        {name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'DATETIME'},
        {name: 'amount', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        ['2024-01-01T00:00:00Z', 10],
        ['2024-01-02T00:00:00Z', 20]
      ]
    });
    let state = withFilter(withTables(events), 'events', 'start');
    state = {
      ...state,
      filters: [
        {
          ...(state.filters[0] as TimeRangeFilter),
          syncedWithLayerTimeline: true,
          syncTimelineMode: 1 as const,
          isAnimating: true,
          animationWindow: ANIMATION_WINDOW.interval,
          timeBins: {events: {day: []}},
          lineChart: {
            series: {lines: [], markers: []},
            title: '',
            fieldType: 'real',
            allTime: {title: '', value: undefined},
            yDomain: [0, 1],
            xDomain: [0, 1],
            aggregation: 'sum',
            interval: 'day',
            yAxis: 'amount'
          },
          timezone: 'UTC',
          invertTrendColor: true,
          showTimeDisplay: true,
          yAxis: state.datasets.events.fields[1],
          plotType: {type: PLOT_TYPES.lineChart, interval: 'day', aggregation: 'sum'}
        }
      ]
    };

    state = changeType(state, 'events', 'start', ALL_FIELD_TYPES.string);

    const filter = state.filters[0];
    expect(filter.type).toBe('multiSelect');
    expect(filter).not.toHaveProperty('syncedWithLayerTimeline');
    expect(filter).not.toHaveProperty('syncTimelineMode');
    expect(filter).not.toHaveProperty('timeBins');
    expect(filter).not.toHaveProperty('lineChart');
    expect(filter).not.toHaveProperty('timezone');
    expect(filter).not.toHaveProperty('invertTrendColor');
    expect(filter).not.toHaveProperty('showTimeDisplay');
    expect(filter).toMatchObject({
      fixedDomain: false,
      isAnimating: false,
      animationWindow: ANIMATION_WINDOW.free,
      yAxis: null,
      plotType: {type: PLOT_TYPES.histogram}
    });
  });

  test('type change detaches an incompatible synced filter member and refilters its dataset', () => {
    const primary = makeTable('primary', {
      fields: [{name: 'value', type: ALL_FIELD_TYPES.integer}],
      rows: [[1], [2]]
    });
    const secondary = makeTable('secondary', {
      fields: [{name: 'value', type: ALL_FIELD_TYPES.integer}],
      rows: [[1], [3]]
    });

    let state = withSyncedFilter(primary, secondary, 'value');
    expect(state.filters[0].dataId).toEqual(['primary', 'secondary']);
    expect(state.datasets.secondary.filterRecord?.gpu).toHaveLength(1);

    state = changeType(state, 'secondary', 'value', ALL_FIELD_TYPES.string);

    expect(state.filters[0].dataId).toEqual(['primary']);
    expect(state.filters[0].name).toEqual(['value']);
    expect(state.filters[0].type).toBe('range');
    expect(state.datasets.secondary.filterRecord).toMatchObject({
      dynamicDomain: [],
      fixedDomain: [],
      cpu: [],
      gpu: []
    });
  });

  test('changing a synced secondary dataset does not reconcile the primary plot axis', () => {
    const makeEvents = (id: string) =>
      makeTable(id, {
        fields: [
          {name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
          {name: 'amount', type: ALL_FIELD_TYPES.integer}
        ],
        rows: [
          [1_700_000_000, 10],
          [1_700_000_020, 20]
        ]
      });
    const primary = makeEvents('primary');
    const secondary = makeEvents('secondary');
    let state = withSyncedFilter(primary, secondary, 'start');
    state = reduceVisState(
      state,
      VisStateActions.setFilterPlot(0, {yAxis: state.datasets.primary.fields[1]})
    );

    state = changeType(state, 'secondary', 'amount', ALL_FIELD_TYPES.string);

    expect(state.filters[0].dataId).toEqual(['primary', 'secondary']);
    expect(state.filters[0].yAxis).toMatchObject({name: 'amount', type: 'integer'});
    expect(state.filters[0].plotType.type).toBe('lineChart');
  });

  test('detaching a synced primary dataset rebuilds the plot for the new primary', () => {
    const primary = makeTable('primary', {
      fields: [
        {name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
        {name: 'amount', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [1_700_000_000, 10],
        [1_700_000_020, 20]
      ]
    });
    const secondary = makeTable('secondary', {
      fields: [{name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'}],
      rows: [[1_700_000_040], [1_700_000_060]]
    });
    let state = withSyncedFilter(primary, secondary, 'start');
    state = reduceVisState(
      state,
      VisStateActions.setFilterPlot(0, {yAxis: state.datasets.primary.fields[1]})
    );
    expect(state.filters[0].lineChart).toBeDefined();

    state = changeType(state, 'primary', 'start', ALL_FIELD_TYPES.string);

    expect(state.filters[0].dataId).toEqual(['secondary']);
    expect(state.filters[0].name).toEqual(['start']);
    expect(state.filters[0].type).toBe('timeRange');
    expect(state.filters[0].yAxis).toBeNull();
    expect(state.filters[0].plotType.type).toBe('histogram');
    expect(state.filters[0].lineChart).toBeUndefined();
  });

  test('grouped timeline series survive a rename and rebuild when group values collapse', () => {
    const events = makeTable('events', {
      fields: [
        {name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
        {name: 'group', type: ALL_FIELD_TYPES.string},
        {name: 'amount', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [1_700_000_000, '01', 10],
        [1_700_000_020, '1', 20]
      ]
    });
    let state = withFilter(withTables(events), 'events', 'start');
    state = reduceVisState(
      state,
      VisStateActions.setFilterPlot(0, {yAxis: state.datasets.events.fields[2]})
    );
    state = reduceVisState(
      state,
      VisStateActions.setFilterPlot(0, {
        plotType: {groupBy: {fieldName: 'group', numGroups: 'ALL', groupOthers: false}}
      })
    );
    const seriesBefore = state.filters[0].lineChart?.series as {names?: string[]};
    expect(new Set(seriesBefore.names)).toEqual(new Set(['01', '1']));

    state = reduceVisState(state, VisStateActions.renameTableColumn('events', 'group', 'category'));
    expect(state.filters[0].lineChart?.series).toEqual(seriesBefore);
    expect(state.filters[0].plotType.groupBy.fieldName).toBe('category');
    expect(state.datasets.events.fields[1].type).toBe(ALL_FIELD_TYPES.string);

    state = changeType(state, 'events', 'category', ALL_FIELD_TYPES.integer);

    const namesAfter = (state.filters[0].lineChart?.series as {names?: string[]}).names;
    expect(new Set(namesAfter)).toEqual(new Set(['1']));
  });

  test('type change clears an interval end field that is no longer a timestamp', () => {
    const events = makeTable('events', {
      fields: [
        {name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
        {name: 'end', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
        {name: 'value', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [1_700_000_000, 1_700_086_400, 10],
        [1_700_000_020, 1_700_172_800, 20]
      ]
    });
    let state = withTables(events);
    state = reduceVisState(
      state,
      VisStateActions.addChart({
        id: 'events-chart',
        title: 'Events',
        type: 'barChart',
        dataId: 'events',
        applyFilters: true,
        display: {},
        chartDisplay: {},
        xAxis: {
          field: {name: 'end', type: 'timestamp'},
          aggregation: 'timeBin',
          interval: 'day',
          title: 'end'
        },
        yAxis: {field: {name: 'value', type: 'integer'}, aggregation: 'sum', title: 'value'}
      })
    );
    state = withFilter(state, 'events', 'start');
    state = reduceVisState(state, VisStateActions.setFilter(0, 'endName', 'end', 0));
    state = reduceVisState(
      state,
      VisStateActions.setFilterPlot(0, {yAxis: state.datasets.events.fields[2]})
    );
    expect(state.filters[0].endName).toEqual(['end']);
    expect(state.filters[0].yAxis?.name).toBe('value');

    state = changeType(state, 'events', 'value', ALL_FIELD_TYPES.string);
    expect(state.filters[0].yAxis).toBeNull();
    expect(state.filters[0].plotType.type).toBe('histogram');
    expect(state.filters[0].endName).toEqual(['end']);
    expect(state.charts[0].yAxis).toMatchObject({
      field: {name: 'value', type: 'string'},
      aggregation: 'sum'
    });
    let timeFilter = state.filters[0] as TimeRangeFilter;
    const interval = timeFilter.plotType.interval;
    const intervalBins = timeFilter.timeBins?.events?.[interval];
    expect(intervalBins?.reduce((sum, bin) => sum + bin.count, 0)).toBeGreaterThan(2);

    state = changeType(state, 'events', 'end', ALL_FIELD_TYPES.string);
    expect(state.filters[0].type).toBe('timeRange');
    expect(state.filters[0].endName).toBeUndefined();
    expect(state.filters[0].endFieldIdx).toBeUndefined();
    timeFilter = state.filters[0] as TimeRangeFilter;
    const bins = timeFilter.timeBins?.events?.[interval];
    expect(bins?.reduce((sum, bin) => sum + bin.count, 0)).toBe(2);
    expect(state.charts[0].xAxis).toMatchObject({
      field: {name: 'end', type: 'string'},
      aggregation: 'uniqueBin'
    });
    expect(state.charts[0].xAxis?.interval).toBeUndefined();
  });

  test('invalid type change is atomic and schedules a precise error', () => {
    const state = withCities();
    const next = changeType(state, 'cities', 'region', ALL_FIELD_TYPES.integer);

    expect(next.datasets.cities).toBe(state.datasets.cities);
    expect(next.datasets.cities.fields.find(field => field.name === 'region')?.type).toBe(
      ALL_FIELD_TYPES.string
    );
    expect(next.datasets.cities.dataContainer.rowAsArray(0)[2]).toBe('west');

    const tasks = drainTasksForTesting();
    expect(tasks).toHaveLength(1);
    const notification = succeedTaskInTest(tasks[0], undefined);
    expect(notification.payload.message).toContain(
      'Cannot change “region” to integer: row 1 value “west” is not a safe integer'
    );
    expect(notification.payload.message).toContain('No values were changed.');
  });

  test('late column statistics cannot overwrite a changed column', () => {
    let state = withCities();
    state = reduceVisState(state, VisStateActions.loadColumnStats('cities', 'pop'));
    const requestRevision = state.datasets.cities.dataRevision;
    const [task] = drainTasksForTesting();
    const result = {type: 'numeric', mean: 25};
    const staleSuccess = succeedTaskInTest(task, {
      result,
      filterProps: {type: FILTER_TYPES.range}
    });
    expect(staleSuccess).toMatchObject({
      fieldType: ALL_FIELD_TYPES.integer
    });

    state = changeType(state, 'cities', 'pop', ALL_FIELD_TYPES.string);
    expect(state.datasets.cities.dataRevision).toBe(requestRevision + 1);
    const changedState = state;

    state = reduceVisState(state, staleSuccess);

    expect(state).toBe(changedState);
    const changedField = state.datasets.cities.fields.find(field => field.name === 'pop');
    expect(changedField).toMatchObject({type: ALL_FIELD_TYPES.string});
    expect(changedField).not.toHaveProperty('isLoadingStats');
    expect(
      state.datasets.cities.fields.find(field => field.name === 'pop')?.filterProps?.columnStats
    ).not.toBe(result);
  });

  test('a transient missing refresh field cannot clear the active filter or layer color', () => {
    let state = withCities();
    state = reduceVisState(state, VisStateActions.setFilter(0, 'value', ['west']));
    const filter = state.filters[0];
    const layer = state.layers.find(candidate => candidate.config.colorField?.name === 'region');
    expect(layer).toBeDefined();
    const fields = state.datasets.cities.fields;
    state = reduceVisState(
      state,
      VisStateActions.refreshDatasetSuccess('cities', {
        notModified: false,
        etag: 'invalid-snapshot',
        data: {
          fields: fields.filter(field => field.name !== 'region'),
          rows: [[39, -122, 7]]
        }
      })
    );

    expect(state.filters[0]).toBe(filter);
    expect(state.layers).toContain(layer);
    expect(state.datasets.cities.fields.map(field => field.name)).toContain('region');
    expect(state.datasets.cities.dataContainer.rowAsArray(0)[2]).toBe('west');
    expect(state.datasets.cities.metadata).toMatchObject({
      refreshStatus: 'error',
      refreshError: expect.stringContaining('region')
    });
    expect(state.datasets.cities.metadata?.etag).not.toBe('invalid-snapshot');

    state = reduceVisState(
      state,
      VisStateActions.refreshDatasetSuccess('cities', {
        notModified: false,
        etag: 'valid-snapshot',
        data: {
          fields,
          rows: [
            [39, -122, 'west', 7],
            [40, -121, 'east', 12]
          ]
        }
      })
    );

    expect(state.filters[0].value).toEqual(['west']);
    expect(state.layers).toContain(layer);
    expect(state.datasets.cities.filteredIndex).toEqual([0]);
    expect(state.datasets.cities.metadata).toMatchObject({
      refreshStatus: 'idle',
      etag: 'valid-snapshot'
    });
    expect(state.datasets.cities.metadata?.refreshError).toBeUndefined();
  });

  test('refresh discards picks from the replaced dataset only when its rows change', () => {
    let state = withCities();
    const picked = pickPoint(state, 0);
    state = {...state, clicked: picked, hoverInfo: picked};
    state = reduceVisState(
      state,
      VisStateActions.refreshDatasetSuccess('cities', {data: null, notModified: true})
    );
    expect(state.clicked).toBe(picked);
    expect(state.hoverInfo).toBe(picked);
    const expectedFirstRow = state.datasets.cities.dataContainer.rowAsArray(1);
    state = refreshReorderedRows(state, 'cities');
    expect(state.datasets.cities.dataContainer.rowAsArray(0)).toEqual(expectedFirstRow);
    expect(state.clicked).toBeNull();
    expect(state.hoverInfo).toMatchObject({picked: false, object: null, layer: null, index: -1});
  });

  test('refreshing the hovered dataset keeps the other pin on the active map', () => {
    let state = withPointLayers('cities', 'stations');
    const pinned = pickPoint(state, 0);
    const hovered = pickPoint(state, 1);
    state = reduceVisState(state, VisStateActions.onLayerClick(pinned));
    state = reduceVisState(state, VisStateActions.onLayerHover(hovered, 1));

    state = refreshReorderedRows(state, 'stations');

    expect(state.clicked).toBe(pinned);
    expect(state.hoverInfo).toMatchObject({
      mapIndex: 1,
      coordinate: hovered.coordinate,
      picked: false,
      object: null,
      layer: null,
      index: -1
    });
  });

  test.each(['cities-points', 'custom-deck-pass'])(
    'a pin from %s follows its layer after removal and closes only on its own refresh',
    deckId => {
      let state = withPointLayers('first', 'cities', 'stations');
      const pinned = pickPoint(state, 1, deckId);
      state = reduceVisState(state, VisStateActions.onLayerClick(pinned));
      state = reduceVisState(state, VisStateActions.removeLayer('first-points'));

      state = refreshReorderedRows(state, 'stations');
      const tooltip = getLayerHoverProp({
        ...state,
        hoverInfo: state.clicked,
        layersToRender: {'cities-points': true, 'stations-points': true}
      });
      expect(tooltip?.layer.config.dataId).toBe('cities');
      expect(tooltip?.data).toEqual(state.datasets.cities.dataContainer.row(0));

      state = refreshReorderedRows(state, 'cities');
      expect(state.clicked).toBeNull();
    }
  );

  test('a rain-fill contour pick belongs to rain even when a second layer is named rain-fill', () => {
    let state = withTables(makeCities('observations'), makeCities('forecast'));
    for (const [id, dataId] of [
      ['rain', 'observations'],
      ['rain-fill', 'forecast']
    ]) {
      state = reduceVisState(
        state,
        VisStateActions.addLayer({
          id,
          type: 'contour',
          config: {dataId, columns: {lat: 'lat', lng: 'lng', value: 'pop'}}
        })
      );
    }
    const object = {properties: {below: false, threshold: 10, rank: 0}};
    const [fill] = state.layers[0].renderLayer({
      idx: 0,
      visible: true,
      data: {data: [object]},
      mapState: {zoom: 10}
    });
    expect(fill.id).toBe('rain-fill');
    const pick = {picked: true, index: 0, x: 0, y: 0, object, layer: fill};
    state = reduceVisState(state, VisStateActions.onLayerClick(pick));
    // Custom renderers can supply just the deck.gl ID and Kepler layer index.
    const customFill = {id: fill.id, props: {idx: 0, id: fill.id}};
    state = reduceVisState(state, VisStateActions.onLayerHover({...pick, layer: customFill}, 0));

    state = refreshReorderedRows(state, 'forecast');
    for (const hoverInfo of [state.clicked, state.hoverInfo]) {
      const tooltip = getLayerHoverProp({
        ...state,
        hoverInfo,
        layersToRender: {rain: true, 'rain-fill': true}
      });
      expect(tooltip?.layer.id).toBe('rain');
    }
    state = reduceVisState(state, VisStateActions.removeLayer('rain-fill'));
    expect(state.clicked?.picked).toBe(true);
    expect(state.hoverInfo?.picked).toBe(true);

    state = refreshReorderedRows(state, 'observations');
    expect(state.clicked).toBeNull();
    expect(state.hoverInfo).toMatchObject({picked: false, mapIndex: 0});
  });

  test.each(['fillOpacityField', 'drawOrderField'])(
    'refresh keeps a field used only for %s',
    key => {
      let state = withCities();
      state = reduceVisState(
        state,
        VisStateActions.layerVisConfigChange(state.layers[0], {
          [key]: 'pop',
          ...(key === 'drawOrderField' ? {drawOrderEnabled: true} : {})
        })
      );
      const layer = state.layers[0];
      const fields = state.datasets.cities.fields;
      const refresh = (data: Parameters<typeof VisStateActions.refreshDatasetSuccess>[1]['data']) =>
        VisStateActions.refreshDatasetSuccess('cities', {notModified: false, data});

      state = reduceVisState(
        state,
        refresh({fields: fields.slice(0, 3), rows: [[39, -122, 'east']]})
      );
      expect(state.datasets.cities.metadata?.refreshError).toContain('pop');
      expect(state.layers[0]).toBe(layer);
      state = reduceVisState(state, refresh({fields, rows: [[39, -122, 'east', 12]]}));
      expect(state.layers[0].config.visConfig[key]).toBe('pop');
      expect(state.datasets.cities.dataContainer.rowAsArray(0)[3]).toBe(12);
    }
  );

  test.each(['amount', 'group'])('refresh keeps the timeline plot binding to %s', missing => {
    const events = makeTable('events', {
      fields: [
        {name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
        {name: 'group', type: ALL_FIELD_TYPES.string},
        {name: 'amount', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [
        [1700000000, 'west', 10],
        [1700000020, 'east', 20]
      ]
    });
    let state = withFilter(withTables(events), 'events', 'start');
    state = reduceVisState(state, VisStateActions.setFilterPlot(0, {yAxis: events.fields[2]}));
    state = reduceVisState(
      state,
      VisStateActions.setFilterPlot(0, {
        plotType: {groupBy: {fieldName: 'group', numGroups: 'ALL', groupOthers: false}}
      })
    );
    const filter = state.filters[0];
    state = reduceVisState(
      state,
      VisStateActions.refreshDatasetSuccess('events', {
        notModified: false,
        data: {fields: events.fields.filter(field => field.name !== missing), rows: []}
      })
    );
    expect(state.datasets.events.metadata?.refreshError).toContain(missing);
    expect(state.filters[0]).toBe(filter);
  });

  describe('a time filter with an end column and a line chart', () => {
    const at = (minute: number) => 1700000000 + minute * 60;
    const fields = [
      {name: 'start', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
      {name: 'end', type: ALL_FIELD_TYPES.timestamp, analyzerType: 'TIME', format: 'x'},
      {name: 'amount', type: ALL_FIELD_TYPES.integer}
    ];
    const refresh = VisStateActions.refreshDatasetSuccess('events', {
      notModified: false,
      data: {
        fields,
        rows: [
          [at(0), at(60), 10],
          [at(20), at(25), 20]
        ]
      }
    } as any);

    // The plot shows the average of the events that overlap each 20-minute bin.
    test.each([
      ['a refresh', refresh, [0], [10, 15]],
      ['an append', VisStateActions.addToDataset('events', [at(5), at(8), 9]), [1], [2, 5]],
      [
        'an upsert',
        VisStateActions.addToDataset('events', [at(0), at(60), 10], {upsertBy: 'start'}),
        [0, 1],
        [6, 10]
      ],
      ['a removal', VisStateActions.removeFromDataset('events', 0), [0], [2, 2]]
    ])('uses the current rows after %s', (_name, action, passed, plotted) => {
      const events = makeTable('events', {
        fields,
        rows: [
          [at(0), at(10), 1],
          [at(20), at(60), 2]
        ]
      });
      let state = withFilter(withTables(events), 'events', 'start');
      state = reduceVisState(state, VisStateActions.setFilter(0, 'endName', 'end', 0));
      state = reduceVisState(state, VisStateActions.setFilterPlot(0, {yAxis: events.fields[2]}));
      const window = [at(30) * 1000, at(40) * 1000];
      state = reduceVisState(state, VisStateActions.setFilter(0, 'value', window));
      state = reduceVisState(state, VisStateActions.addFilter('events'));
      const [, unconfigured] = state.filters;
      const read = () => {
        const {datasets, filters, layers} = state;
        return {
          passed: datasets.events.filterTableCPU(filters, layers).filteredIdxCPU,
          plotted: (filters[0] as any).lineChart.yDomain
        };
      };
      expect(read()).toEqual({passed: [1], plotted: [1, 2]});

      state = reduceVisState(state, action);

      expect(state.filters[0].value).toEqual(window);
      expect(state.filters[1]).toBe(unconfigured);
      expect(read()).toEqual({passed, plotted});
    });
  });

  test.each(['refresh', 'append'])('pending statistics complete after a normal %s', update => {
    let state = withCities();
    const types = state.datasets.cities.fields.map(field => field.type);
    state = reduceVisState(state, VisStateActions.loadColumnStats('cities', 'pop'));
    const [task] = drainTasksForTesting();
    state = reduceVisState(state, VisStateActions.pinTableColumn('cities', 'region'));
    const row = [41, -75, 'north', 50];
    state = reduceVisState(
      state,
      update === 'refresh'
        ? VisStateActions.refreshDatasetSuccess('cities', {
            notModified: false,
            data: {fields: state.datasets.cities.fields, rows: [row]}
          })
        : VisStateActions.addToDataset('cities', [row])
    );

    const result = {type: 'numeric', mean: 25};
    const successState = reduceVisState(
      state,
      succeedTaskInTest(task, {result, filterProps: {type: FILTER_TYPES.range}})
    );
    const logError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const errorState = reduceVisState(state, errorTaskInTest(task, new Error('stats failed')));
    logError.mockRestore();

    expect(state.datasets.cities.fields.map(field => field.type)).toEqual(types);
    expect(successState.datasets.cities.fields[3]).toMatchObject({
      isLoadingStats: false,
      filterProps: {columnStats: result}
    });
    expect(errorState.datasets.cities.fields[3].isLoadingStats).toBe(false);
    expect(state.datasets.cities.dataContainer.rowAsArray(update === 'refresh' ? 0 : 2)).toEqual(
      row
    );
  });

  test('duplicate rename and non-tabular datasets are ignored', () => {
    const state = withCities();
    const duplicate = reduceVisState(
      state,
      VisStateActions.renameTableColumn('cities', 'region', 'pop')
    );
    expect(duplicate).toBe(state);

    const tiles = new KeplerTable({
      info: {id: 'tiles', label: 'tiles', type: 'vector-tile'},
      color: [0, 0, 0]
    });
    tiles.updateSchema({
      fields: [
        {name: 'region', type: ALL_FIELD_TYPES.string},
        {name: 'pop', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [['west', 1]]
    });
    const tiled: VisState = {...INITIAL_VIS_STATE, datasets: {tiles}};
    const unchanged = reduceVisState(
      tiled,
      VisStateActions.renameTableColumn('tiles', 'region', 'area')
    );
    expect(unchanged).toBe(tiled);
    expect(reduceVisState(tiled, VisStateActions.deleteTableColumn('tiles', 'pop'))).toBe(tiled);
    expect(changeType(tiled, 'tiles', 'pop', ALL_FIELD_TYPES.string)).toBe(tiled);
  });

  test('externally hosted datasets ignore rename and delete', () => {
    const remote = new KeplerTable({
      info: {id: 'remote', label: 'remote', type: 'externally-hosted'},
      color: [0, 0, 0]
    });
    remote.updateSchema({
      fields: [
        {name: 'region', type: ALL_FIELD_TYPES.string, displayName: 'Region'},
        {name: 'pop', type: ALL_FIELD_TYPES.integer}
      ],
      rows: [['west', 1]]
    });
    const state: VisState = {...INITIAL_VIS_STATE, datasets: {remote}};

    expect(
      reduceVisState(state, VisStateActions.renameTableColumn('remote', 'region', 'area'))
    ).toBe(state);
    expect(reduceVisState(state, VisStateActions.deleteTableColumn('remote', 'pop'))).toBe(state);
    expect(changeType(state, 'remote', 'pop', ALL_FIELD_TYPES.string)).toBe(state);
    expect(state.datasets.remote.fields[0].displayName).toBe('Region');
  });
});

test('same-dataset cell comparisons aggregate missing tooltip fields without showing them on pin', () => {
  const state = withCities();
  const pin = new state.layerClasses.hexagon({id: 'pinned', dataId: 'cities'});
  const hover = new state.layerClasses.hexagon({id: 'hovered', dataId: 'cities'});
  pin.updateLayerConfig({tooltipFields: ['lat']});
  hover.updateLayerConfig({tooltipFields: ['pop']});
  pin.updateLayerVisConfig({colorAggregation: AGGREGATION_TYPES.sum});
  hover.updateLayerVisConfig({colorAggregation: AGGREGATION_TYPES.sum});
  const getCell = (
    idx: number,
    indexes: number[],
    comparisonLayer?: ReturnType<typeof getLayerHoverProp>
  ) =>
    getLayerHoverProp({
      ...state,
      layers: [pin, hover],
      layersToRender: {pinned: true, hovered: true},
      hoverInfo: {
        picked: true,
        object: {points: indexes.map(index => ({index}))},
        layer: {props: {idx}}
      } as unknown as VisState['hoverInfo'],
      comparisonLayer
    });

  const compare = getCell(1, [1]);
  expect(compare?.data).toHaveProperty('aggregatedData.pop.value', 40);
  expect(getCell(0, [0])?.data).not.toHaveProperty('aggregatedData.pop');

  const pinned = getCell(0, [0], compare);
  expect(pinned?.fieldsToShow.map(field => field.name)).toEqual(['lat']);
  expect(pinned?.data).toHaveProperty('aggregatedData.pop.value', 10);

  pin.updateLayerVisConfig({colorAggregation: AGGREGATION_TYPES.average});
  expect(getCell(0, [0], compare)?.data).not.toHaveProperty('aggregatedData.pop');
});

test('layer tooltip fields are ordered, survive reload and follow column edits', () => {
  let state = withCities();
  const [first] = state.layers;
  const layerData = state.layerData[0];
  const save = () =>
    SchemaManager.getConfigToSave({visState: state, mapState: {}, mapStyle: {}, uiState: {}});
  expect(save().config.visState.layers?.[0].config).not.toHaveProperty('tooltipFields');
  state = reduceVisState(
    state,
    VisStateActions.layerConfigChange(first, {tooltipFields: ['pop', 'region']})
  );
  expect(state.layerData[0]).toBe(layerData);
  const second = new state.layerClasses.point({id: 'another', dataId: 'cities'});
  second.updateLayerConfig({columns: state.layers[0].config.columns});
  state = {
    ...state,
    layers: [...state.layers, second],
    layerOrder: [...state.layerOrder, second.id]
  };

  const hoverFields = (index: number) =>
    getLayerHoverProp({
      ...state,
      layersToRender: {[state.layers[index].id]: true},
      hoverInfo: {
        picked: true,
        object: {index: 0},
        layer: {props: {idx: index}}
      } as unknown as VisState['hoverInfo']
    })?.fieldsToShow.map(field => field.name);

  expect(hoverFields(0)).toEqual(['pop', 'region']);
  expect(hoverFields(1)).toEqual(['region']);
  state = reduceVisState(state, VisStateActions.renameTableColumn('cities', 'region', 'area'));
  expect(hoverFields(0)).toEqual(['pop', 'area']);
  state = reduceVisState(state, VisStateActions.deleteTableColumn('cities', 'pop'));
  expect(hoverFields(0)).toEqual(['area']);

  state = reduceVisState(
    state,
    VisStateActions.layerConfigChange(state.layers[1], {tooltipFields: []})
  );
  expect(hoverFields(1)).toEqual([]);
  const parsed = SchemaManager.parseSavedConfig(save());
  const restored = parsed?.visState?.layers?.map(
    layer =>
      validateLayerWithData(state.datasets.cities, layer, state.layerClasses)?.config.tooltipFields
  );
  expect(restored).toEqual([['area'], []]);

  const other = makeCities('other');
  state = {...state, datasets: {...state.datasets, other}};
  state = reduceVisState(
    state,
    VisStateActions.layerConfigChange(state.layers[0], {dataId: 'other'})
  );
  expect(state.layers[0].config.tooltipFields).toBeUndefined();
});
