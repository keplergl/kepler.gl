// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {Int64, Uint64, Table, vectorFromArray} from 'apache-arrow';
import {AnnotationKind} from '@kepler.gl/constants';
import {Annotation, Filter} from '@kepler.gl/types';
import {copyTable, KeplerTable} from '@kepler.gl/table';
import {getAnnotationReadoutValues} from './annotation-readout';

const caption = {
  id: 'caption',
  kind: AnnotationKind.TEXT,
  isVisible: true,
  viewport: {anchor: 'top-left', margin: [24, 24]},
  readout: {type: 'time'}
} as Annotation;

test('follows the active data filter window before the layer time, in UTC, preserving epoch zero', () => {
  const filters = [
    {id: 'other', enabled: true, type: 'timeRange', value: [0, 86400000]},
    {id: 'active', enabled: true, type: 'timeRange', isAnimating: true, value: [-1000, 0]}
  ] as Filter[];
  expect(
    getAnnotationReadoutValues([caption], {filters, animationConfig: {currentTime: 12345}})
  ).toEqual({caption: '1970-01-01'});
  expect(
    getAnnotationReadoutValues([{...caption, readout: {type: 'time', format: 'HH:mm:ss'}}], {
      filters: [{...filters[1], value: [0, 60000]}]
    })
  ).toEqual({caption: '00:01:00'});
  expect(
    getAnnotationReadoutValues([caption], {
      filters: [{...filters[0], enabled: false}],
      animationConfig: {currentTime: 2 * 86400000}
    })
  ).toEqual({caption: '1970-01-03'});
});

test('missing or invalid time is an em dash; static annotations need no readout', () => {
  for (const currentTime of [undefined, null, NaN, Infinity, 9e15]) {
    expect(getAnnotationReadoutValues([caption], {animationConfig: {currentTime}})).toEqual({
      caption: '—'
    });
  }
  expect(getAnnotationReadoutValues([{...caption, readout: undefined}])).toEqual({});
});

test('geographic annotations resolve the same readout while hidden ruler text skips it', () => {
  const options = {animationConfig: {currentTime: 0}};
  const point = {...caption, kind: AnnotationKind.POINT, viewport: undefined} as Annotation;
  const ruler = {
    ...caption,
    kind: AnnotationKind.RULER,
    viewport: undefined,
    showCustomText: false
  } as Annotation;
  expect(getAnnotationReadoutValues([point], options)).toEqual({caption: '1970-01-01'});
  expect(getAnnotationReadoutValues([ruler], options)).toEqual({});
  expect(
    getAnnotationReadoutValues([{...ruler, showCustomText: true} as Annotation], options)
  ).toEqual({caption: '1970-01-01'});
});

test('uses the synchronized start edge when the data timeline follows a filter window start', () => {
  expect(
    getAnnotationReadoutValues([caption], {
      filters: [
        {
          type: 'timeRange',
          value: [0, 86400000],
          syncedWithLayerTimeline: true,
          syncTimelineMode: 0
        } as Filter
      ]
    })
  ).toEqual({caption: '1970-01-01'});
});

test('treats inherited object names as literal annotation and dataset identifiers', () => {
  const values = getAnnotationReadoutValues([{...caption, id: '__proto__'}], {
    animationConfig: {currentTime: 0}
  });
  expect(values.__proto__).toBe('1970-01-01');
  for (const dataId of ['__proto__', 'constructor']) {
    expect(getAnnotationReadoutValues([{...caption, readout: {type: 'count', dataId}}])).toEqual({
      caption: '—'
    });
  }
});

test('counts GPU-filtered records as the timeline advances without mutating dataset state', async () => {
  const table = new KeplerTable({info: {id: 'counts'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [{name: 'time', type: 'integer', analyzerType: 'INT'}],
      rows: [[0], [1], [2]]
    }
  });
  const annotation = {...caption, readout: {type: 'count' as const, dataId: table.id}};
  const filter = {
    id: 'time',
    dataId: [table.id],
    name: ['time'],
    fieldIdx: [0],
    type: 'range',
    domain: [0, 2],
    value: [0, 1],
    enabled: true,
    gpu: true,
    gpuChannel: [0]
  } as Filter;
  const filters = [filter];
  table.filterTable(filters, []);
  const originalIndex = table.filteredIdxCPU;
  const originalRecord = table.filterRecordCPU;
  const context = {datasets: {[table.id]: table}, filters};
  expect(table.filteredIndex).toEqual([0, 1, 2]);
  expect(getAnnotationReadoutValues([annotation], context)).toEqual({caption: '2'});
  expect(
    getAnnotationReadoutValues([annotation], {...context, filters: [{...filter, value: [2, 2]}]})
  ).toEqual({caption: '1'});
  expect(
    getAnnotationReadoutValues([annotation], {...context, filters: [{...filter, value: [3, 4]}]})
  ).toEqual({caption: '0'});
  expect(table.filteredIdxCPU).toBe(originalIndex);
  expect(table.filterRecordCPU).toBe(originalRecord);
  expect(getAnnotationReadoutValues([annotation])).toEqual({caption: '—'});
  expect(getAnnotationReadoutValues([annotation], {...context, filters: []})).toEqual({
    caption: '3'
  });
});

test('counts only dataset filters and reuses counts across unrelated timeline changes', async () => {
  const table = new KeplerTable({info: {id: 'counts'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [{name: 'time', type: 'integer', analyzerType: 'INT'}],
      rows: [[0], [1], [2]]
    }
  });
  const annotation = {...caption, readout: {type: 'count' as const, dataId: table.id}};
  const filter = {
    id: 'other-time',
    dataId: ['other-dataset'],
    name: ['time'],
    fieldIdx: [0],
    type: 'range',
    domain: [0, 2],
    value: [0, 1],
    enabled: true,
    gpu: true,
    gpuChannel: [0]
  } as Filter;
  const context = {datasets: {[table.id]: table}, filters: [filter]};
  const filterCPU = jest.spyOn(KeplerTable.prototype, 'filterTableCPU');
  try {
    const callout = {
      ...annotation,
      id: 'callout',
      kind: AnnotationKind.POINT,
      viewport: undefined
    } as Annotation;
    expect(getAnnotationReadoutValues([annotation, callout], context)).toEqual({
      caption: '3',
      callout: '3'
    });
    expect(
      getAnnotationReadoutValues([annotation], {...context, filters: [{...filter, value: [2, 2]}]})
    ).toEqual({caption: '3'});
    expect(filterCPU).toHaveBeenCalledTimes(1);
    const ownFilter = {...filter, id: 'own-time', dataId: [table.id]};
    expect(
      getAnnotationReadoutValues([annotation], {...context, filters: [ownFilter, filter]})
    ).toEqual({caption: '2'});
    expect(
      getAnnotationReadoutValues([annotation], {
        ...context,
        filters: [ownFilter, {...filter, value: [2, 2]}]
      })
    ).toEqual({caption: '2'});
    expect(filterCPU).toHaveBeenCalledTimes(2);
    expect(table.filteredIdxCPU).toBeUndefined();
  } finally {
    filterCPU.mockRestore();
  }
});

test('counts every row of a dataset with no field picked in a synced filter', async () => {
  const table = new KeplerTable({info: {id: 'second'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [{name: 'time', type: 'integer', analyzerType: 'INT'}],
      rows: [[0], [1], [2]]
    }
  });
  const annotation = {...caption, readout: {type: 'count' as const, dataId: table.id}};
  const filter = {
    id: 'synced',
    dataId: ['first', table.id],
    name: ['time'],
    fieldIdx: [0],
    type: 'range',
    domain: [0, 2],
    value: [0, 1],
    enabled: true,
    gpu: true,
    gpuChannel: [0]
  } as Filter;
  const context = {datasets: {[table.id]: table}, filters: [filter]};
  expect(getAnnotationReadoutValues([annotation], context)).toEqual({caption: '3'});
  const picked = {
    ...filter,
    name: ['time', 'time'],
    fieldIdx: [0, 0],
    gpuChannel: [0, 0]
  } as Filter;
  expect(getAnnotationReadoutValues([annotation], {...context, filters: [picked]})).toEqual({
    caption: '2'
  });
});

test('hidden captions skip CPU counts and use the latest timeline when shown again', async () => {
  const table = new KeplerTable({info: {id: 'counts'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [{name: 'time', type: 'integer', analyzerType: 'INT'}],
      rows: [[0], [1], [2]]
    }
  });
  const annotation = {...caption, readout: {type: 'count' as const, dataId: table.id}};
  const filter = {
    id: 'time',
    dataId: [table.id],
    name: ['time'],
    fieldIdx: [0],
    type: 'range',
    domain: [0, 2],
    value: [0, 1],
    enabled: true,
    gpu: true,
    gpuChannel: [0]
  } as Filter;
  const context = {datasets: {[table.id]: table}, filters: [filter]};
  const filterCPU = jest.spyOn(KeplerTable.prototype, 'filterTableCPU');
  try {
    expect(getAnnotationReadoutValues([{...annotation, isVisible: false}], context)).toEqual({});
    expect(filterCPU).not.toHaveBeenCalled();
    expect(getAnnotationReadoutValues([annotation], context)).toEqual({caption: '2'});
    expect(filterCPU).toHaveBeenCalledTimes(1);
    const nextContext = {...context, filters: [{...filter, value: [2, 2]}]};
    expect(getAnnotationReadoutValues([{...annotation, isVisible: false}], nextContext)).toEqual(
      {}
    );
    expect(filterCPU).toHaveBeenCalledTimes(1);
    expect(getAnnotationReadoutValues([annotation], nextContext)).toEqual({caption: '1'});
    expect(filterCPU).toHaveBeenCalledTimes(2);
  } finally {
    filterCPU.mockRestore();
  }
});

test('an animated caption uses the presentation frame for visibility and the data clock for its content', () => {
  const hidden = {
    ...caption,
    isVisible: false,
    propertyTransitions: {
      isVisible: [
        {
          id: 'show',
          startTimeMs: 1000,
          endTimeMs: 1000,
          startValue: 0,
          endValue: 1,
          easing: 'linear' as const
        }
      ]
    }
  };
  const context = {animationConfig: {currentTime: 86400000}};
  expect(getAnnotationReadoutValues([hidden], context, 999)).toEqual({});
  expect(getAnnotationReadoutValues([hidden], context, 1000)).toEqual({caption: '1970-01-02'});
  expect(getAnnotationReadoutValues([hidden], context)).toEqual({});
});

test('aggregates finite values, respects scope and seeks threshold readouts without mutating the layer', async () => {
  const table = new KeplerTable({info: {id: 'data'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [{name: 'n', type: 'integer', analyzerType: 'INT'}],
      rows: [[-1], [0], [3], [null]]
    }
  });
  const filter = {
    id: 'r',
    dataId: ['data'],
    name: ['n'],
    fieldIdx: [0],
    type: 'range',
    domain: [-1, 3],
    value: [0, 3],
    enabled: true,
    gpu: true,
    gpuChannel: [0]
  } as Filter;
  const layer = {
    id: 'cells',
    config: {
      dataId: 'data',
      isVisible: true,
      visConfig: {level: 0},
      propertyTransitions: {
        level: [
          {
            id: 'rise',
            startTimeMs: 0,
            endTimeMs: 1000,
            startValue: 0,
            endValue: 3,
            easing: 'linear'
          }
        ]
      }
    },
    animatableProps: [{name: 'level', range: [-1, 3], step: 1}],
    getPresentationMetrics: () => [
      {id: 'above', label: 'Above', property: 'level', thresholdField: 'n'},
      {id: 'level', label: 'Level', property: 'level', unit: 'm'}
    ]
  } as any;
  const ctx = {datasets: {data: table}, layers: [layer], filters: [filter]};
  const resolve = (readout: Annotation['readout'], t = 0) =>
    getAnnotationReadoutValues([{...caption, readout}], ctx, t).caption;
  const sum = {type: 'aggregate', dataId: 'data', field: 'n', operation: 'sum'} as const;
  expect(resolve(sum)).toBe('3');
  expect(resolve({...sum, scope: 'all', format: 'usd'})).toBe('$2.00');
  expect(resolve({...sum, operation: 'average'})).toBe('1.5');
  expect(resolve({...sum, operation: 'min'})).toBe('0');
  expect(resolve({...sum, operation: 'max'})).toBe('3');
  expect(resolve({...sum, field: 'missing'})).toBe('—');
  const metric = {type: 'layer', layerId: 'cells', metric: 'above'} as const;
  expect([0, 1000, 0].map(t => resolve(metric, t))).toEqual(['2', '1', '2']);
  expect(resolve({...metric, metric: 'level'}, 1000)).toBe('3 m');
  expect(resolve({...metric, layerId: 'gone'})).toBe('—');
  expect(layer.config.visConfig.level).toBe(0);
});

test('progress follows the export clock on reverse seeks and clamps after the end', () => {
  const item = {...caption, readout: {type: 'progress' as const, durationMs: 20000}};
  expect(
    [0, 10000, 24000, 5000].map(t => getAnnotationReadoutValues([item], {}, t).caption)
  ).toEqual(['0%', '50%', '100%', '25%']);
});

test('all-scope summaries reuse normalized values across projected table wrappers', async () => {
  const table = new KeplerTable({info: {id: 'data'}, color: [0, 0, 0]});
  await table.importData({
    data: {fields: [{name: 'n', type: 'integer', analyzerType: 'INT'}], rows: [[1], [2], [null]]}
  });
  const read = jest.fn(({index}) => [10, 20, null][index]);
  table.fields[0].valueAccessor = read;
  const item = {
    ...caption,
    readout: {
      type: 'aggregate',
      dataId: 'data',
      field: 'n',
      operation: 'sum',
      scope: 'all'
    } as const
  };
  const sum = () =>
    getAnnotationReadoutValues([item], {datasets: {data: copyTable(table)}}).caption;
  expect(sum()).toBe('30');
  expect(sum()).toBe('30');
  expect(read).toHaveBeenCalledTimes(3);
  table.fields[0] = {...table.fields[0], valueAccessor: () => 4};
  expect(sum()).toBe('12');
});

test('range bounds and filtered counts follow forward and reverse export frames', async () => {
  const table = new KeplerTable({info: {id: 'data'}, color: [0, 0, 0]});
  await table.importData({
    data: {
      fields: [{name: 'n', type: 'integer', analyzerType: 'INT'}],
      rows: [[-5000], [-1200], [0], [4000]]
    }
  });
  const filter = {
    id: 'depth',
    type: 'range',
    dataId: ['data'],
    name: ['n'],
    fieldIdx: [0],
    enabled: true,
    gpu: false,
    domain: [-5000, 4000],
    value: [0, 4000],
    propertyTransitions: {
      rangeMin: [
        {
          id: 'draw',
          startTimeMs: 0,
          endTimeMs: 1000,
          startValue: 0,
          endValue: -5000,
          easing: 'linear'
        }
      ]
    }
  } as unknown as Filter;
  table.filterTable([filter], []);
  const items = [
    {
      ...caption,
      id: 'min',
      readout: {type: 'range', filterId: 'depth', property: 'rangeMin'} as const
    },
    {
      ...caption,
      id: 'max',
      readout: {type: 'range', filterId: 'depth', property: 'rangeMax'} as const
    },
    {...caption, id: 'count', readout: {type: 'count', dataId: 'data'} as const}
  ];
  const at = (time: number, filters = [filter]) =>
    getAnnotationReadoutValues(items, {datasets: {data: table}, filters}, time);
  expect(at(500)).toEqual({min: '-2,500', max: '4,000', count: '3'});
  expect(at(1000)).toEqual({min: '-5,000', max: '4,000', count: '4'});
  expect(at(0)).toEqual({min: '0', max: '4,000', count: '2'});
  const styled = items.map(item => ({
    ...item,
    readout: {
      ...item.readout,
      format: 'integer' as const,
      suffix: item.id === 'count' ? ' cells' : ' m'
    }
  }));
  expect(
    getAnnotationReadoutValues(styled, {datasets: {data: table}, filters: [filter]}, 500.02)
  ).toEqual({min: '−2,500 m', max: '4,000 m', count: '3 cells'});
  expect(getAnnotationReadoutValues(styled, {datasets: {data: table}, filters: []}, 0).min).toBe(
    '—'
  );
  expect(at(0, []).min).toBe('—');
  expect(at(0, [{...filter, enabled: false}]).max).toBe('—');
  expect(filter.value).toEqual([0, 4000]);
});

test('CPU time windows follow export and seek without changing editor rows', async () => {
  const table = new KeplerTable({info: {id: 'data'}, color: [0, 0, 0]});
  await table.importData({
    data: {fields: [{name: 'n', type: 'integer', analyzerType: 'INT'}], rows: [[0], [1000], [2000]]}
  });
  const filter = {
    id: 't',
    type: 'timeRange',
    dataId: ['data'],
    name: ['n'],
    fieldIdx: [0],
    enabled: true,
    gpu: false,
    domain: [0, 2000],
    value: [0, 1000],
    propertyTransitions: {
      dataTime: [
        {
          id: 't1',
          startTimeMs: 0,
          endTimeMs: 1000,
          startValue: 1000,
          endValue: 2000,
          easing: 'linear'
        }
      ]
    }
  } as unknown as Filter;
  table.filterTable([filter], []);
  const item = {
    ...caption,
    readout: {type: 'aggregate', dataId: 'data', field: 'n', operation: 'sum'} as const
  };
  expect(
    [0, 1000, 0].map(
      t =>
        getAnnotationReadoutValues([item], {datasets: {data: table}, filters: [filter]}, t).caption
    )
  ).toEqual(['1,000', '3,000', '1,000']);
  expect(table.filteredIndex).toEqual([0, 1]);
});
test('layer thresholds use individual polygon rows while the dataset count uses their union', async () => {
  const table = new KeplerTable({info: {id: 'data'}, color: [0, 0, 0]});
  await table.importData({
    data: {fields: [{name: 'n', type: 'integer', analyzerType: 'INT'}], rows: [[1], [2], [3]]}
  });
  const layers = ['a', 'b'].map(
    id =>
      ({
        id,
        config: {dataId: 'data', visConfig: {level: 0}},
        getPresentationMetrics: () => [{id: 'above', property: 'level', thresholdField: 'n'}]
      } as any)
  );
  const items = layers.map(({id}) => ({
    ...caption,
    id,
    readout: {type: 'layer', layerId: id, metric: 'above'} as const
  }));
  const filter = jest
    .spyOn(KeplerTable.prototype, 'filterTable')
    .mockImplementation(function (this: KeplerTable) {
      this.filteredIndexByLayer = {a: [0], b: [1, 2]};
      return this;
    });
  try {
    expect(
      getAnnotationReadoutValues(
        [...items, {...caption, readout: {type: 'count', dataId: 'data'}}],
        {datasets: {data: table}, layers, filters: [{type: 'polygon', dataId: ['data']} as Filter]}
      )
    ).toEqual({a: '1', b: '2', caption: '3'});
    expect(filter).toHaveBeenCalledTimes(1);
    expect(table.filteredIndexByLayer).toEqual({});
  } finally {
    filter.mockRestore();
  }
});

test.each([new Int64(), new Uint64()])('uses Arrow %s numeric values and skips nulls', type => {
  const n = vectorFromArray([10n, 20n, null], type);
  const data = new KeplerTable({info: {id: 'data'}, color: [0, 0, 0]}).updateSchema({
    fields: [{name: 'n', type: 'integer'}],
    rows: [],
    cols: [n],
    arrowTable: new Table({n})
  });
  expect(data.dataContainer.valueAt(0, 0)).toBe(10n);
  const item = {
    ...caption,
    readout: {type: 'aggregate', dataId: 'data', field: 'n', operation: 'average'} as const
  };
  expect(getAnnotationReadoutValues([item], {datasets: {data}}).caption).toBe('15');
});
