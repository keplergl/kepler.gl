// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';
import {
  findFieldsToShow,
  getTooltipDisplayValue,
  getTooltipDisplayDeltaValue,
  TOOLTIP_MINUS_SIGN
} from '@kepler.gl/reducers';
import {DEFAULT_TOOLTIP_FIELDS, COMPARE_TYPES} from '@kepler.gl/constants';
import {StateWTooltipFormat, testGeoJsonDataId} from 'test/helpers/mock-state';

const fields = [
  {
    name: 'lat'
  },
  {
    name: '_lat'
  },
  {
    name: 'se.longitude'
  },
  {
    name: 'p longitude'
  },
  {
    name: 'hex_id'
  },
  {
    name: 'all_points',
    type: 'geojson'
  },
  {
    name: 'a'
  },
  {
    name: 'b'
  },
  {
    name: 'c'
  },
  {
    name: 'd'
  },
  {
    name: 'e'
  },
  {
    name: 'f'
  }
];

test('interactionUtil -> findFieldsToShow', t => {
  const dataId = 'random_stuff';

  const someFields = [
    ...DEFAULT_TOOLTIP_FIELDS.slice(0, 2).map(d => ({name: d})),
    ...[
      {
        name: 'random'
      },
      {
        name: 'something_else'
      }
    ]
  ];

  const expectedFields = [
    {
      name: 'random',
      format: null
    },
    {
      name: 'something_else',
      format: null
    }
  ];

  t.deepEqual(
    findFieldsToShow({fields: someFields, id: dataId}),
    {random_stuff: expectedFields},
    'should find 2 default trip layers'
  );

  t.end();
});

test('interactionUtil -> autoFindTooltipFields', t => {
  const expectedFields = {
    test: [
      {
        name: 'hex_id',
        format: null
      },
      {
        name: 'a',
        format: null
      },
      {
        name: 'b',
        format: null
      }
    ]
  };

  t.deepEqual(
    findFieldsToShow({fields, id: 'test', maxDefaultTooltips: 3}),
    expectedFields,
    'should filter out all default geometry fields and return first 3'
  );

  t.end();
});

test('interactionUtil -> autoFindTooltipFields -> datetime default format', t => {
  const dateTimeFields = [
    {name: 'lat'},
    {name: 'DateTime', type: 'timestamp'},
    {name: 'event_date', type: 'date'},
    {name: 'uid', type: 'integer'}
  ];

  t.deepEqual(
    findFieldsToShow({fields: dateTimeFields, id: 'test', maxDefaultTooltips: 5}),
    {
      test: [
        {name: 'DateTime', format: 'L LTS'},
        {name: 'event_date', format: 'L'},
        {name: 'uid', format: null}
      ]
    },
    'should default timestamp and date tooltip fields to a human-readable format'
  );

  t.end();
});

test('interactionUtil -> getTooltipDisplayDeltaValue', t => {
  const tooltipConfig = StateWTooltipFormat.visState.interactionConfig.tooltip.config;
  const dataset = StateWTooltipFormat.visState.datasets[testGeoJsonDataId];
  const testFieldIdx = dataset.fields.findIndex(f => f.name === 'TRIPS');
  const item = tooltipConfig.fieldsToShow[testGeoJsonDataId].find(fs => fs.name === 'TRIPS');

  const TEST_CASES = [
    {
      input: {
        primaryValue: dataset.dataContainer.row(0).valueAt(testFieldIdx),
        // field.displayFormat has been used to replace tooltipConfig.format
        field: {...dataset.fields[testFieldIdx], displayFormat: item.format},
        compareType: COMPARE_TYPES.ABSOLUTE,
        value: dataset.dataContainer.row(1).valueAt(testFieldIdx),
        item
      },
      output: `${TOOLTIP_MINUS_SIGN}7.000`,
      message: 'should display absolute delta value'
    },
    {
      input: {
        primaryValue: dataset.dataContainer.row(0).valueAt(testFieldIdx),
        field: {...dataset.fields[testFieldIdx], displayFormat: item.format},
        compareType: COMPARE_TYPES.RELATIVE,
        value: dataset.dataContainer.row(1).valueAt(testFieldIdx),
        item
      },
      output: `${TOOLTIP_MINUS_SIGN}63.64%`,
      message: 'should display relative delta value'
    },
    {
      input: {
        primaryValue: dataset.dataContainer.row(3).valueAt(testFieldIdx),
        field: {...dataset.fields[testFieldIdx], displayFormat: item.format},
        compareType: COMPARE_TYPES.ABSOLUTE,
        value: dataset.dataContainer.row(1).valueAt(testFieldIdx),
        item
      },
      output: TOOLTIP_MINUS_SIGN,
      message: 'should display - when primary is null'
    },
    {
      input: {
        primaryValue: dataset.dataContainer.row(0).valueAt(testFieldIdx),
        field: {...dataset.fields[testFieldIdx], displayFormat: item.format},
        compareType: COMPARE_TYPES.ABSOLUTE,
        value: dataset.dataContainer.row(3).valueAt(testFieldIdx),
        item
      },
      output: TOOLTIP_MINUS_SIGN,
      message: 'should display - when data is null'
    },
    {
      input: {
        primaryValue: dataset.dataContainer.row(4).valueAt(testFieldIdx),
        field: {...dataset.fields[testFieldIdx], displayFormat: item.format},
        compareType: COMPARE_TYPES.ABSOLUTE,
        value: dataset.dataContainer.row(3).valueAt(testFieldIdx),
        item
      },
      output: TOOLTIP_MINUS_SIGN,
      message: 'should display - when both are null'
    }
  ];

  TEST_CASES.forEach(tc => {
    t.equal(getTooltipDisplayDeltaValue(tc.input), tc.output, tc.message);
  });

  t.end();
});

test('interactionUtil -> getTooltipDisplayDeltaValue -> zero and invalid comparisons', t => {
  ['integer', 'real'].forEach(type => {
    const field = {name: 'value', type};

    [0, -0].forEach(primaryValue => {
      [10, -10, 0].forEach(value => {
        t.equal(
          getTooltipDisplayDeltaValue({
            field,
            primaryValue,
            value,
            compareType: COMPARE_TYPES.RELATIVE
          }),
          TOOLTIP_MINUS_SIGN,
          `${type}: relative comparison of ${value} against zero is unavailable`
        );
      });
    });

    const validCases = [
      {primaryValue: 0, value: 10, compareType: COMPARE_TYPES.ABSOLUTE, output: '+10'},
      {
        primaryValue: 0,
        value: -10,
        compareType: COMPARE_TYPES.ABSOLUTE,
        output: `${TOOLTIP_MINUS_SIGN}10`
      },
      {primaryValue: 0, value: 0, compareType: COMPARE_TYPES.ABSOLUTE, output: '+0'},
      {primaryValue: 0, value: 10, compareType: undefined, output: '+10'},
      {
        primaryValue: 10,
        value: 0,
        compareType: COMPARE_TYPES.RELATIVE,
        output: `${TOOLTIP_MINUS_SIGN}100.00%`
      },
      {
        primaryValue: -10,
        value: 0,
        compareType: COMPARE_TYPES.RELATIVE,
        output: `${TOOLTIP_MINUS_SIGN}100.00%`
      },
      {
        primaryValue: -10,
        value: -5,
        compareType: COMPARE_TYPES.RELATIVE,
        output: `${TOOLTIP_MINUS_SIGN}50.00%`
      },
      {primaryValue: -10, value: -20, compareType: COMPARE_TYPES.RELATIVE, output: '+100.00%'},
      {primaryValue: 10, value: 15, compareType: COMPARE_TYPES.RELATIVE, output: '+50.00%'},
      {primaryValue: 10, value: 10, compareType: COMPARE_TYPES.RELATIVE, output: '+0.00%'}
    ];
    validCases.forEach(({output, ...input}) => {
      t.equal(
        getTooltipDisplayDeltaValue({field, ...input}),
        output,
        `${type}: preserves ${input.compareType || 'default'} comparison of ${
          input.value
        } against ${input.primaryValue}`
      );
    });

    [null, undefined, NaN, Infinity, -Infinity, '0'].forEach(invalid => {
      [COMPARE_TYPES.RELATIVE, COMPARE_TYPES.ABSOLUTE].forEach(compareType => {
        t.equal(
          getTooltipDisplayDeltaValue({field, primaryValue: invalid, value: 10, compareType}),
          TOOLTIP_MINUS_SIGN,
          `${type}: ${compareType} comparison with invalid baseline ${invalid} is unavailable`
        );
        t.equal(
          getTooltipDisplayDeltaValue({field, primaryValue: 10, value: invalid, compareType}),
          TOOLTIP_MINUS_SIGN,
          `${type}: ${compareType} comparison with invalid value ${invalid} is unavailable`
        );
      });
    });

    t.equal(
      getTooltipDisplayDeltaValue({
        field: {...field, displayFormat: '.2f'},
        primaryValue: 0,
        value: 10,
        compareType: COMPARE_TYPES.ABSOLUTE
      }),
      '+10.00',
      `${type}: absolute comparison against zero preserves the field display format`
    );
  });

  t.equal(
    getTooltipDisplayDeltaValue({
      field: {name: 'value', type: 'string'},
      primaryValue: 0,
      value: 10,
      compareType: COMPARE_TYPES.RELATIVE
    }),
    null,
    'nonnumeric fields still have no comparison'
  );

  t.end();
});

test('interactionUtil -> getTooltipDisplayValue', t => {
  const tooltipConfig = StateWTooltipFormat.visState.interactionConfig.tooltip.config;
  const dataset = StateWTooltipFormat.visState.datasets[testGeoJsonDataId];
  const items = tooltipConfig.fieldsToShow[testGeoJsonDataId];

  const TEST_CASES = [
    {
      input: items[0], // OBJECTID
      output: ['1', '2', '3', '4', '5'],
      message: `should display correct tooltip value for ${items[0].name}`
    },
    {
      input: items[3], // ID
      output: ['11.000', '4.000', '20.000', '', ''],
      message: `should display correct tooltip value for ${items[3].name}`
    },
    {
      input: {name: 'OBJ', format: null}, // ID
      output: ['{"id":1}', '{"id":2}', '{"id":3}', '{"id":4}', '{"id":5}'],
      message: 'should display correct tooltip value for OBJ'
    }
  ];

  TEST_CASES.forEach(tc => {
    // field.displayFormat has been used to replace tooltipConfig.format
    const field = {
      ...dataset.fields.find(f => f.name === tc.input.name),
      displayFormat: tc.input.format
    };
    const fieldIdx = dataset.fields.findIndex(f => f.name === tc.input.name);

    t.deepEqual(
      dataset.dataContainer.map(data =>
        getTooltipDisplayValue({
          field,
          value: data.valueAt(fieldIdx),
          item: tc.input
        })
      ),
      tc.output,
      tc.message
    );
  });

  t.equal(
    getTooltipDisplayValue({
      item: {name: 'timestamp', format: 'YYYY-MM-DD HH:mm'},
      field: {name: 'timestamp', type: 'timestamp'},
      value: 0,
      timezone: 'America/Los_Angeles'
    }),
    '1969-12-31 16:00',
    'should format tooltip dates in the configured timezone'
  );
  t.end();
});

test('interactionUtil -> getTooltipDisplayValue formats unformatted epoch milliseconds', t => {
  const field = {name: 'timestamp', type: 'timestamp'};
  const display = (value, overrides = {}) =>
    getTooltipDisplayValue({item: {name: 'timestamp'}, field, value, ...overrides});

  t.equal(display(0), '1970-01-01T00:00:00.000Z', 'preserves and formats Unix epoch zero');
  t.equal(display(1234), '1970-01-01T00:00:01.234Z', 'preserves millisecond precision');
  t.equal(
    display(0, {timezone: 'America/Los_Angeles'}),
    '1969-12-31T16:00:00.000-08:00',
    'formats the fallback in the configured timezone'
  );
  t.equal(
    display(0, {item: {name: 'timestamp', format: 'YYYY-MM-DD'}}),
    '1970-01-01',
    'preserves the explicitly configured tooltip format'
  );
  t.equal(
    display(0, {field: {...field, displayFormat: 'HH:mm'}}),
    '00:00',
    'preserves the field display format'
  );
  t.equal(
    display(1767261600, {field: {...field, format: 'x'}}),
    '2026-01-01T10:00:00.000Z',
    'converts epoch seconds to milliseconds'
  );
  t.equal(
    display(1767261600000, {field: {...field, format: 'X'}}),
    '2026-01-01T10:00:00.000Z',
    'keeps epoch milliseconds unscaled'
  );
  t.equal(display(null), '', 'leaves null values empty');
  t.end();
});
