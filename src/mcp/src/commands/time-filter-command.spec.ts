// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {getAddTimeFilterCommand} from './time-filter-command';
import {ActionTypes, addFilter, setFilter, setFilterPlot} from '@kepler.gl/actions';
import KeplerTable from '@kepler.gl/table';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';
import {INITIAL_VIS_STATE, visStateReducer} from '@kepler.gl/reducers';

async function makeTimestampTable(type: string = ALL_FIELD_TYPES.timestamp) {
  const table = new KeplerTable({color: [255, 0, 0]} as any);
  await table.importData({
    data: {
      rows: [
        [37.77, -122.42, '2024-01-01T00:00:00'],
        [37.78, -122.45, '2024-01-02T00:00:00'],
        [37.74, -122.44, '2024-01-03T00:00:00']
      ],
      fields: [
        {name: 'lat', type: ALL_FIELD_TYPES.real},
        {name: 'lng', type: ALL_FIELD_TYPES.real},
        {name: 'ts', type}
      ]
    } as any
  });
  return table;
}

// 2024-01-01 .. 2024-01-03 (three daily timestamps → auto-detected '1-day')
const DOMAIN = [1704067200000, 1704326400000];
const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;

/**
 * Mock KeplerContext whose dispatch simulates just enough of the kepler filter
 * reducer for the command's poll loops to succeed: ADD_FILTER creates a filter
 * entry (with id + domain + timeBins), SET_FILTER mutates it in place.
 */
function makeCtx(table: KeplerTable, opts: {existingFilter?: boolean} = {}) {
  const filters: any[] = [];
  const dispatched: any[] = [];
  const visState = {datasets: {[table.id as string]: table}, filters};
  // kepler stores timeBins keyed by dataId, then by interval: {[dataId]: {[interval]: bins[]}}
  const timeBins = {[table.id as string]: {'1-day': [{x0: DOMAIN[0], x1: DOMAIN[0] + DAY}]}};

  if (opts.existingFilter) {
    filters.push({
      id: 'existing_filter',
      dataId: [table.id],
      name: ['ts'],
      domain: DOMAIN,
      plotType: {interval: '1-day'},
      timeBins
    });
  }

  const ctx = {
    getVisState: () => visState,
    dispatch: (action: any) => {
      dispatched.push(action);
      if (action.type === ActionTypes.ADD_FILTER) {
        filters.push({
          id: `filter_${filters.length + 1}`,
          dataId: [action.dataId],
          name: [],
          domain: DOMAIN,
          plotType: {interval: '1-day'},
          timeBins
        });
      } else if (action.type === ActionTypes.SET_FILTER) {
        const f = filters[action.idx];
        if (f) f[action.prop] = action.value;
      } else if (action.type === ActionTypes.SET_FILTER_PLOT) {
        const f = filters[action.idx];
        if (f) f.plotType = {...f.plotType, ...action.newProp.plotType};
      }
    },
    getValuesFromDataset: () => [],
    getMapBoundary: () => null,
    getMapboxToken: () => undefined,
    getDatasetContext: () => ''
  };
  return {ctx, getDispatched: () => dispatched};
}

function makeEvenTable(count: number, stepMs: number) {
  const table = new KeplerTable({info: {id: 'events'}, color: [1, 2, 3]} as any);
  table.updateSchema({
    fields: [{name: 'ts', type: 'timestamp', analyzerType: 'TIME', format: 'X'}],
    rows: Array.from({length: count}, (_, i) => [DOMAIN[0] + i * stepMs])
  } as any);
  return table;
}

/** Vector tile datasets have a timestamp domain but no rows. */
function makeTileTable(spanMs: number) {
  const domain = [DOMAIN[0], DOMAIN[0] + spanMs];
  const table = new KeplerTable({
    info: {id: 'events'},
    color: [1, 2, 3],
    disableDataOperation: true
  } as any);
  table.updateSchema({
    fields: [
      {
        name: 'ts',
        type: 'timestamp',
        analyzerType: 'TIME',
        format: 'X',
        filterProps: {
          domain,
          value: domain,
          type: 'timeRange',
          view: 'enlarged',
          fieldType: 'timestamp',
          gpu: true
        }
      }
    ],
    rows: []
  } as any);
  return table;
}

/** KeplerContext backed by the real visState reducer. */
function makeReducerCtx(table: KeplerTable) {
  let state: any = {...INITIAL_VIS_STATE, datasets: {events: table}};
  const ctx = {
    getVisState: () => state,
    dispatch: (action: any) => {
      state = visStateReducer(state, action);
    }
  };
  return {ctx, getFilter: () => state.filters[0]};
}

type CommandResult = {success: boolean; error?: string; data?: Record<string, unknown>};

describe('map.add-time-filter', () => {
  it('creates a new filter on a timestamp column and animates it', async () => {
    const table = await makeTimestampTable();
    const {ctx, getDispatched} = makeCtx(table);

    const cmd = getAddTimeFilterCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      dateTimeColumn: 'ts'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const types = getDispatched().map((a: any) => a.type);
    expect(types).toContain(ActionTypes.ADD_FILTER);
    expect(types).toContain(ActionTypes.SET_FILTER);
    expect(types).toContain(ActionTypes.SET_FILTER_ANIMATION_WINDOW);
    expect(types).toContain(ActionTypes.SET_FILTER_ANIMATION_TIME);
    // interval auto-detected from the 1-day gap between the three timestamps
    expect((result.data as any).interval).toBe('1-day');
  });

  it('reuses an existing filter on the same column instead of adding a new one', async () => {
    const table = await makeTimestampTable();
    const {ctx, getDispatched} = makeCtx(table, {existingFilter: true});

    const cmd = getAddTimeFilterCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      dateTimeColumn: 'ts'
    })) as CommandResult;

    expect(result.success).toBe(true);
    const types = getDispatched().map((a: any) => a.type);
    expect(types).not.toContain(ActionTypes.ADD_FILTER);
    expect(types).toContain(ActionTypes.SET_FILTER_ANIMATION_WINDOW);
    expect(types).toContain(ActionTypes.SET_FILTER_ANIMATION_TIME);
  });

  it('applies an explicit interval that differs from the default one', async () => {
    const {ctx, getFilter} = makeReducerCtx(makeEvenTable(7, HOUR));

    const result = (await getAddTimeFilterCommand(ctx as any).execute({} as any, {
      datasetName: 'events',
      dateTimeColumn: 'ts',
      interval: '1-minute'
    })) as CommandResult;

    expect(result.success).toBe(true);
    expect(result.data?.interval).toBe('1-minute');
    const filter = getFilter();
    expect(filter.plotType).toMatchObject({
      interval: '1-minute',
      type: 'histogram',
      aggregation: 'average'
    });
    expect(filter.timeBins.events['1-minute']).toHaveLength(7);
    // the animation window covers the first one-minute bin
    expect(filter.value).toEqual([DOMAIN[0], DOMAIN[0] + MINUTE]);
  });

  it('applies the detected interval and keeps other plot settings of an existing filter', async () => {
    const {ctx, getFilter} = makeReducerCtx(makeEvenTable(7, HOUR));
    ctx.dispatch(addFilter('events'));
    ctx.dispatch(setFilter(0, 'name', 'ts'));
    ctx.dispatch(setFilterPlot(0, {plotType: {interval: '1-minute', aggregation: 'sum'}}));

    const result = (await getAddTimeFilterCommand(ctx as any).execute({} as any, {
      datasetName: 'events',
      dateTimeColumn: 'ts'
    })) as CommandResult;

    expect(result.data?.interval).toBe('1-hour');
    expect(getFilter().plotType).toMatchObject({interval: '1-hour', aggregation: 'sum'});
  });

  it('detects the interval of a new filter from its timestamps', async () => {
    const {ctx, getFilter} = makeReducerCtx(makeEvenTable(365, DAY));

    const result = (await getAddTimeFilterCommand(ctx as any).execute({} as any, {
      datasetName: 'events',
      dateTimeColumn: 'ts'
    })) as CommandResult;

    expect(result.data?.interval).toBe('1-day');
    expect(getFilter().plotType.interval).toBe('1-day');
    expect(getFilter().timeBins.events['1-day']).toHaveLength(365);
  });

  it('keeps the default interval when a tile dataset has no timestamps to read', async () => {
    const setup = makeReducerCtx(makeTileTable(365 * DAY));
    setup.ctx.dispatch(addFilter('events'));
    setup.ctx.dispatch(setFilter(0, 'name', 'ts'));
    const defaultInterval = setup.getFilter().plotType.interval;
    expect(defaultInterval).not.toBe('1-year');

    const {ctx, getFilter} = makeReducerCtx(makeTileTable(365 * DAY));
    jest.useFakeTimers();
    try {
      const pending = getAddTimeFilterCommand(ctx as any).execute({} as any, {
        datasetName: 'events',
        dateTimeColumn: 'ts'
      });
      await jest.runAllTimersAsync();
      const result = (await pending) as CommandResult;

      expect(result.data?.interval).toBe(defaultInterval);
      expect(getFilter().plotType.interval).toBe(defaultInterval);
    } finally {
      jest.useRealTimers();
    }
  });

  it('reports the effective interval when the requested one creates too many bins', async () => {
    const {ctx, getFilter} = makeReducerCtx(makeEvenTable(7, HOUR));

    const result = (await getAddTimeFilterCommand(ctx as any).execute({} as any, {
      datasetName: 'events',
      dateTimeColumn: 'ts',
      interval: '1-second'
    })) as CommandResult;

    const filter = getFilter();
    const effective = filter.plotType.interval;
    expect(effective).not.toBe('1-second');
    expect(result.data?.interval).toBe(effective);
    expect(result.data?.details).toContain(`interval: ${effective}`);
    const [firstBin] = filter.timeBins.events[effective];
    expect(filter.value).toEqual([firstBin.x0, firstBin.x1]);
  });

  it('sizes the window to one coarsened interval when no bins are available', async () => {
    const {ctx, getFilter} = makeReducerCtx(makeEvenTable(7, HOUR));
    const withoutBins = {
      ...ctx,
      getVisState: () => {
        const state = ctx.getVisState();
        return {...state, filters: state.filters.map((f: any) => ({...f, timeBins: undefined}))};
      }
    };

    jest.useFakeTimers();
    try {
      const pending = getAddTimeFilterCommand(withoutBins as any).execute({} as any, {
        datasetName: 'events',
        dateTimeColumn: 'ts',
        interval: '1-second'
      });
      await jest.runAllTimersAsync();
      const result = (await pending) as CommandResult;

      expect(result.data?.interval).toBe('5-minute');
      expect(getFilter().value).toEqual([DOMAIN[0], DOMAIN[0] + 5 * MINUTE]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects an invalid interval at runtime (bridge path skips zod)', async () => {
    const table = await makeTimestampTable();
    const {ctx} = makeCtx(table);

    const cmd = getAddTimeFilterCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      dateTimeColumn: 'ts',
      interval: '2-day'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Invalid interval/);
  });

  it('rejects an inherited-property interval like "toString" (own-property check)', async () => {
    const table = await makeTimestampTable();
    const {ctx} = makeCtx(table);

    const cmd = getAddTimeFilterCommand(ctx as any);
    // `"toString" in INTERVAL_MILLIS` is true (inherited from Object.prototype),
    // so the guard must use an own-property check to reject it.
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      dateTimeColumn: 'ts',
      interval: 'toString'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Invalid interval/);
  });

  it('rejects a non-timestamp column', async () => {
    const table = await makeTimestampTable();
    const {ctx} = makeCtx(table);

    const cmd = getAddTimeFilterCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: table.label,
      dateTimeColumn: 'lat'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not a timestamp/);
  });

  it('rejects a date-only column without altering the map', async () => {
    const table = await makeTimestampTable(ALL_FIELD_TYPES.date);
    const {ctx, getDispatched} = makeCtx(table);

    const result = (await getAddTimeFilterCommand(ctx as any).execute({} as any, {
      datasetName: table.label,
      dateTimeColumn: 'ts',
      interval: '1-day'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/of type "date", not a timestamp/);
    expect(getDispatched()).toEqual([]);
  });

  it('fails fast when the dataset is unknown', async () => {
    const table = await makeTimestampTable();
    const {ctx} = makeCtx(table);

    const cmd = getAddTimeFilterCommand(ctx as any);
    const result = (await cmd.execute({} as any, {
      datasetName: 'nope',
      dateTimeColumn: 'ts'
    })) as CommandResult;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/);
  });
});
