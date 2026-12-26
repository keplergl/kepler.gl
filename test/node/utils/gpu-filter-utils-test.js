// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import {LayerManager} from '@deck.gl/core';
import {DataFilterExtension} from '@deck.gl/extensions';
import {ScatterplotLayer} from '@deck.gl/layers';
import {NullDevice} from '@luma.gl/test-utils';
import {
  resetFilterGpuMode,
  assignGpuChannel,
  assignGpuChannels,
  getDatasetFieldIndexForFilter,
  getGpuFilterProps
} from '@kepler.gl/table';
import {ANIMATION_WINDOW, FILTER_TYPES} from '@kepler.gl/constants';

test('gpuFilterUtils -> resetFilterGpuMode', t => {
  const testFilters = [
    {id: '1', dataId: ['smoothie'], gpu: true},
    {id: '2', dataId: ['smoothie'], gpu: true},
    {id: '3', dataId: ['smoothie'], gpu: false},
    {id: '4', dataId: ['smoothie'], gpu: true},
    {id: '5', dataId: ['smoothie'], gpu: true},
    {id: '6', dataId: ['smoothie'], gpu: true},
    {id: '7', dataId: ['milkshake'], gpu: true},
    {id: '8', dataId: ['milkshake'], gpu: false}
  ];

  const expectedFilters = [
    {id: '1', dataId: ['smoothie'], gpu: true},
    {id: '2', dataId: ['smoothie'], gpu: true},
    {id: '3', dataId: ['smoothie'], gpu: false},
    {id: '4', dataId: ['smoothie'], gpu: true},
    {id: '5', dataId: ['smoothie'], gpu: true},
    {id: '6', dataId: ['smoothie'], gpu: false},
    {id: '7', dataId: ['milkshake'], gpu: true},
    {id: '8', dataId: ['milkshake'], gpu: false}
  ];

  const result = resetFilterGpuMode(testFilters);
  t.deepEqual(result, expectedFilters, 'should reset gpu mode');

  t.end();
});

test('gpuFilterUtils -> assignGpuChannel', t => {
  const testCases = [
    {
      gpuFilter: {id: '3', dataId: ['a'], gpu: true},
      filters: [
        {id: '1', dataId: ['b'], gpu: true, gpuChannel: [0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [0]}
      ],
      result: {
        id: '3',
        dataId: ['a'],
        gpu: true,
        gpuChannel: [1]
      }
    },
    {
      gpuFilter: {id: '3', dataId: ['a'], gpu: true, gpuChannel: [1]},
      filters: [
        {id: '3', dataId: ['a'], gpu: true, gpuChannel: [1]},
        {id: '1', dataId: ['b'], gpu: true, gpuChannel: [0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [0]}
      ],
      result: {
        id: '3',
        dataId: ['a'],
        gpu: true,
        gpuChannel: [1]
      }
    },
    {
      gpuFilter: {id: '3', dataId: ['a'], gpu: true},
      filters: [
        {id: '1', dataId: ['b'], gpu: true, gpuChannel: [0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [1]}
      ],
      result: {id: '3', dataId: ['a'], gpu: true, gpuChannel: [0]}
    },
    {
      gpuFilter: {id: '5', dataId: ['a', 'b'], gpu: true},
      filters: [
        {id: '1', dataId: ['b'], gpu: true, gpuChannel: [0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [3]},
        {id: '3', dataId: ['a'], gpu: true, gpuChannel: [0]},
        {id: '4', dataId: ['a'], gpu: true, gpuChannel: [2]}
      ],
      result: {id: '5', dataId: ['a', 'b'], gpu: true, gpuChannel: [1, 1]}
    },
    {
      gpuFilter: {id: '5', dataId: ['a', 'b'], gpu: true, gpuChannel: [1]},
      filters: [
        {id: '1', dataId: ['b'], gpu: true, gpuChannel: [0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [3]},
        {id: '3', dataId: ['a', 'b'], gpu: true, gpuChannel: [0, 2]},
        {id: '4', dataId: ['a'], gpu: true, gpuChannel: [2]}
      ],
      result: {id: '5', dataId: ['a', 'b'], gpu: true, gpuChannel: [1, 1]}
    },
    {
      gpuFilter: {id: '6', dataId: ['a'], gpu: true},
      filters: [
        {id: '1', dataId: ['b'], gpu: true, gpuChannel: [0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [3]},
        {id: '3', dataId: ['a'], gpu: true, gpuChannel: [2]},
        {id: '4', dataId: ['a'], gpu: true, gpuChannel: [0]},
        {id: '5', dataId: ['a'], gpu: true, gpuChannel: [1]}
      ],
      result: {id: '6', dataId: ['a'], gpu: false}
    }
  ];

  testCases.forEach(tc => {
    t.deepEqual(
      assignGpuChannel(tc.gpuFilter, tc.filters),
      tc.result,
      'should assign correct channel'
    );
  });

  t.end();
});

test('gpuFilterUtils -> assignGpuChannel requires a free channel for every shared dataset', t => {
  const occupied = [0, 1, 2, 3].map(channel => ({
    id: `occupied-${channel}`,
    dataId: ['full'],
    gpu: true,
    gpuChannel: [channel]
  }));
  const cases = [
    {dataId: ['available', 'full'], gpuChannel: [0]},
    {dataId: ['full', 'available'], gpuChannel: []},
    {dataId: ['available', 'full'], gpuChannel: [0, 0]}
  ];

  cases.forEach(({dataId, gpuChannel}) => {
    const filter = {id: 'shared', dataId, gpu: true, gpuChannel};
    const originalChannels = gpuChannel.slice();
    const result = assignGpuChannel(filter, occupied);
    t.equal(result.gpu, false, 'falls back for a missing, sparse, or conflicting channel');
    t.deepEqual(filter.gpuChannel, originalChannels, 'preserves the input filter channels');
  });

  const available = assignGpuChannel(
    {id: 'shared', dataId: ['available', 'full'], gpu: true, gpuChannel: [0]},
    occupied.slice(0, 3)
  );
  t.equal(available.gpu, true, 'keeps GPU filtering when every dataset has room');
  t.deepEqual(available.gpuChannel, [0, 3], 'uses the remaining channel in the second dataset');
  t.end();
});

test('gpuFilterUtils -> assignGpuChannels', t => {
  const testCases = [
    {
      filters: [
        {id: '1', dataId: ['a'], gpu: true, gpuChannel: [1]},
        {id: '2', dataId: ['a'], gpu: true},
        {id: '3', dataId: ['b'], gpu: true},
        {id: '4', dataId: ['b'], gpu: false}
      ],
      result: [
        {id: '1', dataId: ['a'], gpu: true, gpuChannel: [1]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [0]},
        {id: '3', dataId: ['b'], gpu: true, gpuChannel: [0]},
        {id: '4', dataId: ['b'], gpu: false}
      ]
    },
    {
      filters: [
        {id: '1', dataId: ['a'], gpu: true, gpuChannel: [1]},
        {id: '2', dataId: ['b'], gpu: true, gpuChannel: [1]},
        {id: '3', dataId: ['a'], gpu: true, gpuChannel: [2]},
        {id: '4', dataId: ['b'], gpu: false},
        {id: '5', dataId: ['a'], gpu: true},
        {id: '6', dataId: ['b'], gpu: true},
        {id: '7', dataId: ['b'], gpu: true, gpuChannel: [0]}
      ],
      result: [
        {id: '1', dataId: ['a'], gpu: true, gpuChannel: [1]},
        {id: '2', dataId: ['b'], gpu: true, gpuChannel: [1]},
        {id: '3', dataId: ['a'], gpu: true, gpuChannel: [2]},
        {id: '4', dataId: ['b'], gpu: false},
        {id: '5', dataId: ['a'], gpu: true, gpuChannel: [0]},
        {id: '6', dataId: ['b'], gpu: true, gpuChannel: [2]},
        {id: '7', dataId: ['b'], gpu: true, gpuChannel: [0]}
      ]
    },
    {
      filters: [
        {id: '1', dataId: ['a', 'b'], gpu: true, gpuChannel: [1, 0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [1]},
        {id: '3', dataId: ['b', 'a'], gpu: true},
        {id: '4', dataId: ['b'], gpu: true}
      ],
      result: [
        {id: '1', dataId: ['a', 'b'], gpu: true, gpuChannel: [0, 0]},
        {id: '2', dataId: ['a'], gpu: true, gpuChannel: [1]},
        {id: '3', dataId: ['b', 'a'], gpu: true, gpuChannel: [1, 2]},
        {id: '4', dataId: ['b'], gpu: true, gpuChannel: [2]}
      ]
    }
  ];

  testCases.forEach(tc => {
    t.deepEqual(assignGpuChannels(tc.filters), tc.result, 'should assign correct channel');
  });
  t.end();
});

test('gpuFilterUtils -> getDatasetFieldIndexForFilter', t => {
  const dataId = 'test-this-id';

  let fieldIndex = getDatasetFieldIndexForFilter(dataId, {
    dataId: [dataId],
    fieldIdx: [3]
  });

  t.equal(fieldIndex, 3, 'FieldIndex should be 3');

  fieldIndex = getDatasetFieldIndexForFilter(dataId, {
    dataId: ['different-id', dataId],
    fieldIdx: [3, 5]
  });

  t.equal(fieldIndex, 5, 'FieldIndex should be 5');

  fieldIndex = getDatasetFieldIndexForFilter(dataId, {dataId: ['different-id']});
  t.equal(fieldIndex, -1, 'FieldIndex should be -1');

  t.end();
});

test('gpuFilterUtils -> assignGpuChannel interval time filter', t => {
  const assigned = assignGpuChannel(
    {
      id: '3',
      dataId: ['a'],
      gpu: true,
      type: FILTER_TYPES.timeRange,
      endName: ['end']
    },
    [{id: '2', dataId: ['a'], gpu: true, gpuChannel: [0]}]
  );

  t.deepEqual(
    assigned,
    {
      id: '3',
      dataId: ['a'],
      gpu: true,
      type: FILTER_TYPES.timeRange,
      endName: ['end'],
      gpuChannel: [1],
      gpuEndChannel: [2]
    },
    'should reserve two channels for start and end timestamps'
  );

  const noRoom = assignGpuChannel(
    {
      id: '6',
      dataId: ['a'],
      gpu: true,
      type: FILTER_TYPES.timeRange,
      endName: ['end']
    },
    [
      {id: '2', dataId: ['a'], gpu: true, gpuChannel: [0]},
      {id: '3', dataId: ['a'], gpu: true, gpuChannel: [1]},
      {id: '4', dataId: ['a'], gpu: true, gpuChannel: [2]}
    ]
  );

  t.deepEqual(
    noRoom,
    {
      id: '6',
      dataId: ['a'],
      gpu: false,
      type: FILTER_TYPES.timeRange,
      endName: ['end']
    },
    'should fall back to CPU when two channels are not available'
  );

  t.end();
});

test('gpuFilterUtils -> getGpuFilterProps unchanged for single-channel filters', t => {
  const filters = [
    {
      id: 'f1',
      gpu: true,
      type: FILTER_TYPES.timeRange,
      dataId: ['ds'],
      name: ['timestamp'],
      fieldIdx: [0],
      gpuChannel: [0],
      domain: [1000, 5000],
      value: [2000, 3000]
    },
    {
      id: 'f2',
      gpu: true,
      type: FILTER_TYPES.range,
      dataId: ['ds'],
      name: ['value'],
      fieldIdx: [1],
      gpuChannel: [2],
      domain: [0, 10],
      value: [2, 8]
    }
  ];
  const fields = [
    {name: 'timestamp', filterProps: {mappedValue: [1000, 2000]}, valueAccessor: d => d.timestamp},
    {name: 'value', valueAccessor: d => d.value}
  ];

  const gpu = getGpuFilterProps(filters, 'ds', fields);

  t.deepEqual(gpu.filterRange[0], [1000, 2000], 'timeRange channel stays [v0-domain0, v1-domain0]');
  t.deepEqual(gpu.filterRange[1], [0, 0], 'unused channel stays [0, 0]');
  t.deepEqual(gpu.filterRange[2], [2, 8], 'range channel stays [v0-domain0, v1-domain0]');
  t.equal(gpu.filterValueUpdateTriggers.gpuFilter_0.name, 'timestamp');
  t.equal(gpu.filterValueUpdateTriggers.gpuFilter_2.name, 'value');
  t.equal(gpu.filterValueUpdateTriggers.gpuFilter_1, null);
  t.equal(Object.prototype.hasOwnProperty.call(filters[0], 'gpuEndChannel'), false);

  const row = {index: 1, value: 6};
  const activeValues = gpu.filterValueAccessor(null)()(row);
  filters.forEach((filter, index) => {
    const channel = filter.gpuChannel[0];
    const disabledFilters = filters.map((f, i) => (i === index ? {...f, enabled: false} : f));
    const disabled = getGpuFilterProps(disabledFilters, 'ds', fields, gpu);
    t.deepEqual(
      disabled.filterRange,
      gpu.filterRange.map((range, i) => (i === channel ? [0, 0] : range)),
      `${filter.type}: disabling leaves the other filter range intact`
    );
    t.equal(disabled.filterValueUpdateTriggers[`gpuFilter_${channel}`], null);
    t.deepEqual(
      disabled.filterValueAccessor(null)()(row),
      activeValues.map((value, i) => (i === channel ? 0 : value)),
      `${filter.type}: the disabled channel passes every row`
    );

    const reenabled = getGpuFilterProps(
      disabledFilters.map((f, i) => (i === index ? {...f, enabled: true} : f)),
      'ds',
      fields,
      disabled
    );
    t.deepEqual(reenabled.filterRange, gpu.filterRange, `${filter.type}: restores saved ranges`);
    t.deepEqual(reenabled.filterValueUpdateTriggers, gpu.filterValueUpdateTriggers);
    t.deepEqual(reenabled.filterValueAccessor(null)()(row), activeValues);
  });

  t.end();
});

test('gpuFilterUtils -> exact ranges distinguish adjacent values at GPU precision', t => {
  for (const [type, values] of [
    [FILTER_TYPES.range, [0, 1000000, 1000000.01]],
    [FILTER_TYPES.range, [-1e20, 0, 1]],
    [FILTER_TYPES.range, [0, 2 ** -140, 2 ** -139]],
    [
      FILTER_TYPES.timeRange,
      [Date.UTC(2024, 0, 1), Date.UTC(2025, 0, 1), Date.UTC(2025, 0, 1) + 1000]
    ]
  ]) {
    const filter = {
      type,
      gpu: true,
      gpuChannel: [0],
      dataId: ['ds'],
      name: ['value'],
      fieldIdx: [0],
      domain: [values[0], values[2]]
    };
    const fields = [{valueAccessor: d => values[d.index]}];
    let previous;
    for (const selected of values.slice(1)) {
      const gpu = getGpuFilterProps(
        [{...filter, value: [selected, selected]}],
        'ds',
        fields,
        previous
      );
      const getValue = gpu.filterValueAccessor(null)();
      const [min, max] = gpu.filterRange[0].map(Math.fround);
      const visible = values.filter((_, index) => {
        const value = Math.fround(getValue({index})[0]);
        return value >= min && value <= max;
      });
      t.deepEqual(visible, [selected], `${type}: only the selected value passes the GPU range`);
      previous = gpu;
    }
  }
  t.end();
});

test('gpuFilterUtils -> point playback reuses the uploaded time filter buffer', t => {
  const start = Date.UTC(2025, 0, 1);
  const times = [Date.UTC(2024, 0, 1), start, start + 1000, start + 2000, null];
  const data = times.map((_, index) => ({index}));
  const fields = [
    {name: 'time', valueAccessor: d => times[d.index], filterProps: {mappedValue: times}}
  ];
  const filter = {
    type: FILTER_TYPES.timeRange,
    gpu: true,
    gpuChannel: [0],
    dataId: ['ds'],
    name: ['time'],
    fieldIdx: [0],
    domain: [times[0], times[3]]
  };
  const device = new NullDevice({});
  const manager = new LayerManager(device, {});
  const extension = new DataFilterExtension({filterSize: 4});
  let gpu;
  let buffer;
  let lastWrite;
  try {
    for (const index of [2, 3, 1, 2]) {
      gpu = getGpuFilterProps(
        [{...filter, value: [times[index], times[index]]}],
        'ds',
        fields,
        gpu
      );
      const layer = new ScatterplotLayer({
        id: 'playback',
        data,
        getPosition: [0, 0],
        extensions: [extension],
        getFilterValue: gpu.filterValueAccessor(null)(),
        filterRange: gpu.filterRange,
        updateTriggers: {getFilterValue: gpu.filterValueUpdateTriggers}
      });
      manager.setLayers([layer]);
      const attribute = layer.getAttributeManager().getAttributes().filterValues;
      const uploaded = attribute.getBuffer();
      if (buffer) {
        t.equal(uploaded, buffer, 'keeps the allocated buffer');
        t.equal(uploaded.updateTimestamp, lastWrite, 'advancing or scrubbing does not rewrite it');
      }
      buffer = uploaded;
      lastWrite = uploaded.updateTimestamp;
      const [min, max] = layer.props.filterRange[0];
      t.deepEqual(
        data.filter((_, i) => {
          const value = attribute.value[i * 4];
          return value >= min && value <= max;
        }),
        [data[index]],
        'the new bounds select just the requested row in the cached attribute'
      );
    }
  } finally {
    manager.finalize();
    device.destroy();
  }
  t.end();
});

// Rows that pass every GPU channel, compared as float32 like the shader does.
function getGpuVisibleRows(gpu, count) {
  const getValue = gpu.filterValueAccessor(null)();
  return Array.from({length: count}, (_, index) => index).filter(index =>
    getValue({index}).every((value, channel) => {
      const [min, max] = gpu.filterRange[channel].map(Math.fround);
      return Math.fround(value) >= min && Math.fround(value) <= max;
    })
  );
}

test('gpuFilterUtils -> Step by Interval excludes the start of the next time bin', t => {
  const HOUR = 60 * 60 * 1000;
  const start = Date.UTC(2024, 0, 1);
  const steps = (count, getStart) => Array.from({length: count + 1}, (_, i) => getStart(i));
  // name, bin edges, most uploads of the filter values allowed while stepping through all bins
  const cases = [
    ['hourly over two months', steps(1440, i => start + i * HOUR), 5],
    ['daily over two years', steps(730, i => start + i * 24 * HOUR), 5],
    ['monthly over ten years', steps(120, i => Date.UTC(2024, i, 1)), 20],
    ['yearly over fifty years', steps(50, i => Date.UTC(1990 + i, 0, 1)), 30],
    ['5-year over a century', steps(20, i => Date.UTC(1950 + 5 * i, 0, 1)), 20],
    // the first timestamp, and so the filter domain, is not aligned with the bins
    ['daily, unaligned domain', steps(400, i => start + i * 24 * HOUR), 5]
  ];

  for (const [name, edges, maxUploads] of cases) {
    // every bin has its first and last millisecond, plus a row without a time
    const times = edges.slice(0, -1).flatMap((edge, i) => [edge, edges[i + 1] - 1]);
    if (name.includes('unaligned')) times[0] += 12345678;
    times.push(null);
    const fields = [
      {name: 'time', valueAccessor: d => times[d.index], filterProps: {mappedValue: times}}
    ];
    const filter = {
      type: FILTER_TYPES.timeRange,
      animationWindow: ANIMATION_WINDOW.interval,
      gpu: true,
      gpuChannel: [0],
      dataId: ['ds'],
      name: ['time'],
      fieldIdx: [0],
      domain: [times[0], times[times.length - 2]]
    };

    let gpu;
    let uploads = 0;
    const wrong = [];
    edges.slice(0, -1).forEach((edge, i) => {
      const previous = gpu?.filterValueUpdateTriggers.gpuFilter_0;
      gpu = getGpuFilterProps([{...filter, value: [edge, edges[i + 1] - 1]}], 'ds', fields, gpu);
      uploads += gpu.filterValueUpdateTriggers.gpuFilter_0 === previous ? 0 : 1;
      const visible = getGpuVisibleRows(gpu, times.length);
      if (visible.join() !== [2 * i, 2 * i + 1].join()) wrong.push([i, visible]);
    });

    t.deepEqual(wrong, [], `${name}: each interval shows only its own rows`);
    t.ok(uploads <= maxUploads, `${name}: reuses the uploaded filter values (${uploads} uploads)`);
  }
  t.end();
});

test('gpuFilterUtils -> Step by Interval keeps interval edges exact for end times', t => {
  const DAY = 24 * 60 * 60 * 1000;
  const start = Date.UTC(2024, 0, 1);
  const day = n => start + n * DAY;
  // the selected bin is day 300
  const rows = [
    {start: day(0), end: day(300) - 1}, // ends just before the bin
    {start: day(0), end: day(300)},
    {start: day(300), end: day(301) - 1},
    {start: day(301) - 1, end: day(400)},
    {start: day(301), end: day(400)}, // starts with the next bin
    {start: day(299), end: null} // still active
  ];
  const fields = ['start', 'end'].map(name => ({
    name,
    valueAccessor: d => rows[d.index][name],
    filterProps: {mappedValue: rows.map(row => row[name])}
  }));
  const gpu = getGpuFilterProps(
    [
      {
        type: FILTER_TYPES.timeRange,
        animationWindow: ANIMATION_WINDOW.interval,
        gpu: true,
        gpuChannel: [0],
        gpuEndChannel: [1],
        dataId: ['ds'],
        name: ['start'],
        endName: ['end'],
        fieldIdx: [0],
        endFieldIdx: [1],
        domain: [day(0), day(400)],
        value: [day(300), day(301) - 1]
      }
    ],
    'ds',
    fields
  );
  t.deepEqual(getGpuVisibleRows(gpu, rows.length), [1, 2, 3, 5], 'shows the overlapping rows');
  t.end();
});

test('gpuFilterUtils -> open-ended intervals survive a longer timeline', t => {
  const filter = {
    id: 'f1',
    gpu: true,
    type: FILTER_TYPES.timeRange,
    dataId: ['ds'],
    name: ['start'],
    endName: ['end'],
    fieldIdx: [0],
    endFieldIdx: [1],
    gpuChannel: [0],
    gpuEndChannel: [1],
    domain: [1000, 5000],
    value: [2000, 3000]
  };
  const fields = [
    {name: 'start', filterProps: {mappedValue: [1000, 2000]}, valueAccessor: d => d.start},
    {name: 'end', filterProps: {mappedValue: [3000, null]}, valueAccessor: d => d.end}
  ];
  const visibleRows = (values, ranges) =>
    values.map(row => row.every((value, i) => value >= ranges[i][0] && value <= ranges[i][1]));

  const initial = getGpuFilterProps([filter], 'ds', fields);
  const accessor = initial.filterValueAccessor(null)();
  // deck.gl uploads these once and keeps them until an update trigger changes.
  const uploaded = [accessor({index: 0}), accessor({index: 1})];

  const extended = getGpuFilterProps(
    [{...filter, domain: [1000, 9000], value: [8000, 9000]}],
    'ds',
    fields,
    initial
  );
  t.equal(
    extended.filterValueUpdateTriggers.gpuFilter_1,
    initial.filterValueUpdateTriggers.gpuFilter_1,
    'a later domain end keeps the uploaded attribute'
  );
  t.deepEqual(
    visibleRows(uploaded, extended.filterRange),
    [false, true],
    'only the open-ended row is visible after the old domain end'
  );

  const pastDomain = getGpuFilterProps([{...filter, value: [8000, 9000]}], 'ds', fields, initial);
  t.deepEqual(
    visibleRows(uploaded, pastDomain.filterRange),
    [false, true],
    'an open-ended row stays visible when the layer timeline moves past the filter domain'
  );

  t.end();
});

test('gpuFilterUtils -> getGpuFilterProps interval overlap ranges', t => {
  const filters = [
    {
      id: 'f1',
      gpu: true,
      type: FILTER_TYPES.timeRange,
      dataId: ['ds'],
      name: ['start'],
      endName: ['end'],
      fieldIdx: [0],
      endFieldIdx: [1],
      gpuChannel: [0],
      gpuEndChannel: [1],
      domain: [1000, 5000],
      value: [2000, 3000]
    }
  ];
  const fields = [
    {name: 'start', filterProps: {mappedValue: [1000, 2000]}, valueAccessor: d => d.start},
    {name: 'end', filterProps: {mappedValue: [3000, 4000]}, valueAccessor: d => d.end}
  ];

  const gpu = getGpuFilterProps(filters, 'ds', fields);

  t.deepEqual(gpu.filterRange[0], [0, 2000], 'start channel should be [0, windowEnd - domain0]');
  t.equal(gpu.filterRange[1][0], 1000, 'end channel should start at windowStart - domain0');
  t.ok(gpu.filterRange[1][1] >= 4000, 'end channel should keep every end in the domain');
  t.equal(
    gpu.filterValueUpdateTriggers.gpuFilter_0.name,
    'start',
    'start trigger uses start field'
  );
  t.equal(gpu.filterValueUpdateTriggers.gpuFilter_1.name, 'end', 'end trigger uses end field');

  const disabled = getGpuFilterProps([{...filters[0], enabled: false}], 'ds', fields, gpu);
  t.deepEqual(
    disabled.filterRange,
    [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0]
    ],
    'disabling an interval neutralizes both start and end ranges'
  );
  t.equal(disabled.filterValueUpdateTriggers.gpuFilter_0, null);
  t.equal(disabled.filterValueUpdateTriggers.gpuFilter_1, null);
  const row = {index: 1};
  t.deepEqual(disabled.filterValueAccessor(null)()(row), [0, 0, 0, 0]);

  const reenabled = getGpuFilterProps([{...filters[0], enabled: true}], 'ds', fields, disabled);
  t.deepEqual(reenabled.filterRange, gpu.filterRange, 're-enabling restores the interval window');
  t.deepEqual(reenabled.filterValueUpdateTriggers, gpu.filterValueUpdateTriggers);
  t.deepEqual(
    reenabled.filterValueAccessor(null)()(row),
    [1000, 3000, 0, 0],
    're-enabling restores both timestamp accessors'
  );

  t.end();
});
