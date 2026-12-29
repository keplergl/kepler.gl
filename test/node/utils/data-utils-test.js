// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import test from 'tape';

import {
  clamp,
  getRoundingDecimalFromStep,
  preciseRound,
  normalizeSliderValue,
  roundValToStep,
  snapToMarks,
  getFormatter,
  defaultFormatter,
  formatNumber,
  roundToFour,
  timeToUnixMilli,
  reverseFormatNumber
} from '@kepler.gl/utils';
import {processLayerBounds} from '@kepler.gl/reducers';
import {ALL_FIELD_TYPES} from '@kepler.gl/constants';

test('dataUtils -> timeToUnixMilli preserves explicit numeric ISO offsets', t => {
  const format = 'YYYY-M-DTH:m:s';
  const midnight = Date.UTC(2024, 0, 2);
  t.equal(timeToUnixMilli('2024-01-02T05:30:00.125+05:30', format), midnight + 125);
  t.equal(timeToUnixMilli('2024-01-01T20:30:00-0330', format), midnight);
  t.equal(timeToUnixMilli('2024-01-02 02:00:00+02:00', 'YYYY-M-D H:m:s'), midnight);
  // Postgres writes whole-hour offsets without minutes.
  t.equal(timeToUnixMilli('2024-01-01 16:00:00-08', 'YYYY-M-D H:m:s'), midnight);
  t.equal(timeToUnixMilli('2024-01-02 00:00:00.5+00', 'YYYY-M-D H:m:s'), midnight + 500);
  t.equal(timeToUnixMilli('2024-01-02T02:00+02:00', 'YYYY-MM-DD[T]HH:mm'), midnight);
  t.equal(timeToUnixMilli('2024-01-02T02:00:00.12+02:00', format), midnight + 120);
  t.ok(Number.isNaN(timeToUnixMilli('2024-01-02T24:01:00+02:00', format)));
  t.equal(timeToUnixMilli('2024-02-29T02:00:00+02:00', format), Date.UTC(2024, 1, 29));
  t.ok(Number.isNaN(timeToUnixMilli('2023-02-29T02:00:00+02:00', format)));

  t.equal(timeToUnixMilli('2024-01-02T00:00:00', format), midnight);
  t.equal(timeToUnixMilli('02/01/2024 02:00+02:00', 'DD/MM/YYYY HH:mmZ'), midnight);
  t.equal(timeToUnixMilli('2024-02-01T00:00:00+02:00', 'YYYY-DD-MMTHH:mm:ss'), midnight);
  t.equal(timeToUnixMilli(midnight, 'X'), midnight);
  t.equal(timeToUnixMilli(midnight / 1000, 'x'), midnight);
  t.equal(timeToUnixMilli(new Date(midnight), ''), midnight);
  t.end();
});

test('dataUtils -> clamp', t => {
  t.equal(clamp([0, 1], 2), 1, 'should clamp 2 to 1 for [0,1]');
  t.equal(clamp([0, 1], 0.5), 0.5, 'should not clamp 0.5 for [0,1]');
  t.equal(clamp([-1, 1], -2), -1, 'should clamp -2 to -1 for [-1,1]');
  t.equal(clamp([0, 10], 11), 10, 'should clamp 11 to 10 for [0,10]');
  t.equal(clamp([0, 0], 1), 0, 'should clamp 1 to 0 for [0,0]');
  t.end();
});

test('dataUtils -> preciseRound', t => {
  t.equal(preciseRound(1.234, 2), '1.23', 'should round 1.234 correctly');
  t.equal(preciseRound(13.234, 0), '13', 'should round 13.234 correctly');
  t.equal(preciseRound(13, 2), '13.00', 'should round 13 correctly');
  t.equal(preciseRound(1.437, 2), '1.44', 'should round 1.437 correctly');
  t.equal(preciseRound(0.09999999999999987, 8), '0.10000000', 'should round 0.10000000 correctly');
  t.equal(preciseRound(1.24, 1), '1.2', 'should round 1.24 down to 1.2');
  t.equal(preciseRound(0.44, 1), '0.4', 'should round 0.44 down to 0.4');
  t.equal(preciseRound(10.249, 1), '10.2', 'should round 10.249 down to 10.2');
  t.equal(preciseRound(1.004999, 2), '1.00', 'should round 1.004999 down to 1.00');
  t.equal(preciseRound(1.005, 2), '1.01', 'should round 1.005 up to 1.01');
  t.equal(preciseRound(1.25, 1), '1.3', 'should round 1.25 up to 1.3');
  t.equal(preciseRound(-1.25, 1), '-1.3', 'should round -1.25 away from zero');
  t.equal(preciseRound(-1.24, 1), '-1.2', 'should round -1.24 to -1.2');
  t.equal(preciseRound(1e-7, 8), '0.00000010', 'should round 1e-7 correctly');
  t.equal(preciseRound(2.5, 0), '3', 'should round 2.5 to 3');
  t.equal(preciseRound(-2.5, 0), '-2', 'should round -2.5 up to -2 like Math.round');
  t.equal(preciseRound(-0.5, 0), '0', 'should round -0.5 up to 0 like Math.round');
  t.equal(preciseRound(null, 1), '0.0', 'should treat null as 0');
  t.equal(preciseRound(undefined, 1), 'NaN', 'should return NaN for undefined');
  t.equal(preciseRound('1.24', 1), '1.2', 'should round a numeric string');
  t.end();
});

test('dataUtils -> roundToFour', t => {
  t.equal(roundToFour(1.2344), 1.2344, 'should round 1.2344 to 4 decimals correctly');
  t.equal(roundToFour(13.23445), 13.2345, 'should round 13.23445 to 4 decimals correctly');
  t.equal(roundToFour(13), 13, 'should round 13 to 4 decimals correctly');
  t.equal(roundToFour(1.437), 1.437, 'should round 1.437 to 4 decimals correctly');
  t.equal(
    roundToFour(0.09999999999999987),
    0.1,
    'should round 0.09999999999999987 to 4 decimals correctly'
  );
  t.equal(roundToFour(1e-7), 0, 'should round 1e-7 to 0');
  t.equal(roundToFour(-3.2e-7), 0, 'should round -3.2e-7 to 0');
  t.equal(roundToFour(0.00004567), 0, 'should round 0.00004567 to 0');
  t.equal(roundToFour(0.00005678), 0.0001, 'should round 0.00005678 to 0.0001');
  t.equal(roundToFour(1.5e21), 1.5e21, 'should keep 1.5e21');
  t.equal(roundToFour(-1.23456), -1.2346, 'should round -1.23456 to 4 decimals correctly');
  t.end();
});

test('dataUtils -> getRoundingDecimalFromStep', t => {
  t.equal(getRoundingDecimalFromStep(1), 0, 'decimal of step=int should be 0');
  t.equal(getRoundingDecimalFromStep(0.1), 1, 'decimal of step=0.1 should be 1');
  t.equal(getRoundingDecimalFromStep(0.01), 2, 'decimal of step=0.01 should be 2');
  t.equal(getRoundingDecimalFromStep(0.2), 1, 'decimal of step=0.2 should be 1');
  t.equal(getRoundingDecimalFromStep(0.001), 3, 'decimal of step=0.001 should be 3');
  t.equal(getRoundingDecimalFromStep(10), 0, 'decimal of step=10 should be 0');
  t.throws(
    () => getRoundingDecimalFromStep(NaN),
    /step is not a number/,
    'should throw when step is not a number'
  );
  t.equal(getRoundingDecimalFromStep(0.5), 1, 'decimal of step=0.5 should be 0');
  t.equal(getRoundingDecimalFromStep(1.5), 1, 'decimal of step=1.5 should be 1');
  t.equal(getRoundingDecimalFromStep(0.0000001), 7, 'decimal of step=1e-7 should be 7');
  t.equal(getRoundingDecimalFromStep(0.0000000000123), 13, 'decimal of step=1.23e-11 should be 13');
  t.end();
});

test('dataUtils -> getRoundingDecimalFromStep', t => {
  t.equal(roundValToStep(0, 0.1, 0.11), 0.1, 'should round 0.11 to 0.1');
  t.equal(roundValToStep(0, 0.1, 0.1), 0.1, 'should round 0.1 to 0.1');
  t.equal(roundValToStep(1, 0.1, 1.16), 1.2, 'should round 1.16 to 1.2');
  t.equal(roundValToStep(1, 1, 1.6), 2, 'should round 1.6 to 2');
  t.equal(roundValToStep(1, 1, 1.32), 1, 'should round 1.32 to 1');
  t.equal(roundValToStep(1, 0.01, 1.435), 1.44, 'should round 1.435 to 1.44');
  t.equal(roundValToStep(1, 0.001, 1.4357), 1.436, 'should round 1.4357 to 1.436');
  t.equal(roundValToStep(0, 0.2, 1.5), 1.6, 'should round 1.5 to 1.6');
  t.equal(roundValToStep(0, 0.5, 20.25), 20.5, 'should round 20.25 to 20.5');
  t.equal(roundValToStep(0.3, 0.3, 12.77), 12.9, 'should round 12.77 to 12.9');
  t.equal(roundValToStep(-13, 0.1, -10.77), -10.8, 'should round -10.77 to -10.8');
  t.equal(roundValToStep(-30, 1, -14.5), -14, 'should round -14.5 to -14');
  t.end();
});

test('dataUtils -> snapToMarks', t => {
  const marks = [0, 1, 3, 4.7, 5, 6.4, 10];
  t.equal(snapToMarks(0, marks), 0, 'should snap to nearest mark');
  t.equal(snapToMarks(-1, marks), 0, 'should snap to nearest mark');
  t.equal(snapToMarks(2.2, marks), 3, 'should snap to nearest mark');
  t.equal(snapToMarks(10, marks), 10, 'should snap to nearest mark');
  t.equal(snapToMarks(11, marks), 10, 'should snap to nearest mark');
  t.equal(snapToMarks(5, marks), 5, 'should snap to nearest mark');
  t.equal(snapToMarks(2, marks), 1, 'should snap to nearest mark');

  t.end();
});

test('dataUtils -> normalizeSliderValue', t => {
  t.equal(normalizeSliderValue(-1.1, 0, 1), -1, 'should normalize slider value based on step');
  t.equal(normalizeSliderValue(4.4, 0, 1), 4, 'should round Val To Step');
  t.equal(normalizeSliderValue(4.4, 0, 1, [1, 2, 3, 4.1, 5]), 4.1, 'should snap To Marks');
  t.equal(normalizeSliderValue(4.4, 0, undefined), 4.4, 'is step is not defined return value');
  t.equal(normalizeSliderValue(4.4, undefined, 1), 4.4, 'is minValue is not defined return value');

  t.end();
});

test('dataUtils -> defaultFormatter', t => {
  t.equal(defaultFormatter(1), '1', 'defaultFormatter should be correct');
  t.equal(defaultFormatter('a'), 'a', 'defaultFormatter should be correct');
  t.equal(defaultFormatter(undefined), '', 'defaultFormatter should be correct');
  t.equal(defaultFormatter(NaN), 'NaN', 'defaultFormatter should be correct');
  t.equal(defaultFormatter(null), '', 'defaultFormatter should be correct');

  t.end();
});

test('dataUtils -> getFormatter', t => {
  const TEST_CASES = [
    {
      input: [undefined],
      assert: formatter => {
        t.equal(formatter, defaultFormatter, 'should return defaultformatter');
      }
    },
    {
      input: ['.1s'],
      assert: [134, '100']
    },
    {
      input: ['~%'],
      assert: ['12.345', '12.35%']
    },
    {
      input: ['none exist'],
      assert: formatter => {
        t.equal(formatter, defaultFormatter, 'should return defaultformatter');
      }
    },
    {
      // custom format
      input: [
        'YYYY-MM-DD',
        {
          type: ALL_FIELD_TYPES.timestamp
        }
      ],
      assert: [1593724860289, '2020-07-02']
    },
    {
      // custom format
      input: [
        ',.2r',
        {
          type: ALL_FIELD_TYPES.integer
        }
      ],
      assert: [4223, '4,200']
    },
    {
      input: [
        ',.2r',
        {
          type: ALL_FIELD_TYPES.integer
        }
      ],
      assert: [4223n, '4,200']
    },
    {
      input: ['01'],
      assert: [true, '1']
    },
    {
      input: ['01'],
      assert: [false, '0']
    },
    {
      input: ['yn'],
      assert: [false, 'no']
    },
    {
      input: ['yn'],
      assert: [true, 'yes']
    },
    {
      input: ['L LT'],
      assert: ['2011-04-10 00:00', '04/10/2011 12:00 AM']
    },
    {
      input: ['L LT'],
      assert: [0, '01/01/1970 12:00 AM']
    },
    {
      input: ['L LT'],
      assert: [null, '']
    },
    {
      input: ['L LT'],
      assert: [undefined, '']
    },
    {
      input: ['L LT'],
      assert: ['', '']
    },
    {
      input: ['L'],
      assert: ['2011-04-10', '04/10/2011']
    },
    {
      input: ['L'],
      assert: [null, '']
    },
    {
      input: ['L LT', undefined, 'America/Los_Angeles'],
      assert: [0, '12/31/1969 4:00 PM']
    },
    {
      input: ['L LT', undefined, 'America/Los_Angeles'],
      assert: [null, '']
    },
    {
      input: ['L LT', undefined, 'America/Los_Angeles'],
      assert: [undefined, '']
    },
    {
      input: ['L LT', undefined, 'America/Los_Angeles'],
      assert: ['', '']
    },
    {
      input: ['L LT', undefined, 'America/Los_Angeles'],
      assert: [NaN, '']
    },
    {
      input: [
        'YYYY-MM-DD HH:mm',
        {
          type: ALL_FIELD_TYPES.timestamp
        },
        'America/Los_Angeles'
      ],
      assert: [0, '1969-12-31 16:00']
    }
  ];

  TEST_CASES.forEach(tc => {
    const formatter = getFormatter(...tc.input);
    if (typeof tc.assert === 'function') {
      tc.assert(formatter);
    } else {
      t.equal(formatter(tc.assert[0]), tc.assert[1], 'should return correct formatter');
    }
  });
  t.end();
});

test('dataUtils -> formatNumber', t => {
  const TEST_CASES = [
    {input: ['3.14'], output: '3.14', message: 'field type is not given'},
    {input: ['3.14123'], output: '3.141', message: 'field type is not given'},
    {input: ['3'], output: '3', message: 'field type is not given'},
    {input: ['331', 'integer'], output: '331', message: 'format integer'},
    {input: ['-33.1', 'integer'], output: '-33', message: 'format integer'},
    {input: ['1234', 'integer'], output: '1,234', message: 'format integer'},
    {input: ['123456', 'integer'], output: '123.5k', message: 'format integer'},
    {input: ['123456.2', 'real'], output: '123.5k', message: 'format real'},
    {input: ['123.23', 'real'], output: '123.2', message: 'format real'},
    {input: ['12.3', 'real'], output: '12.3', message: 'format real'},
    {input: ['12.345', 'real'], output: '12.35', message: 'format real'}
  ];

  TEST_CASES.forEach(tc => {
    const output = formatNumber(...tc.input);
    t.equal(output, tc.output, `formatNumber should be correct when ${tc.message}`);
  });

  t.end();
});

test('dataUtils -> validateBounds', t => {
  const TEST_CASES = [
    {
      input: [[10, -10, 20, -20]],
      output: [10, -10, 20, -20],
      message: 'should return the same bound for a single bound'
    },
    {
      input: [
        [10, -10, 20, -20],
        [15, -15, 25, -25]
      ],
      output: [10, -15, 25, -20],
      message: 'should return a combined bound for multiple bounds'
    },
    {
      input: [
        [10, -90, 20, -20],
        [10, -10, 90, -90]
      ],
      output: [10, -89.9, 90, -20],
      message: 'should handle latitude -90,90 correctly'
    },
    {
      input: [
        [-180, -90, 20, -20],
        [15, -190, 25, -25]
      ],
      output: [-180, -89.9, 25, -20],
      message: 'should handle extreme longitude values'
    }
  ];

  TEST_CASES.forEach(tc => {
    const output = processLayerBounds(tc.input);
    t.deepEqual(output, tc.output, tc.message);
  });

  t.end();
});

test('dataUtils -> reverseFormatNumber', t => {
  t.equal(reverseFormatNumber('1,234'), 1234, 'should remove thousands separators');
  t.equal(reverseFormatNumber('1.5k'), 1500, 'should parse k');
  t.equal(reverseFormatNumber('2.5M'), 2500000, 'should parse M');
  t.equal(reverseFormatNumber('12m'), 0.012, 'should parse m');
  t.equal(
    reverseFormatNumber('12µ'),
    12 * Math.pow(10, -6),
    'should parse µ (micro sign) as written by d3-format'
  );
  t.equal(reverseFormatNumber('12μ'), 12 * Math.pow(10, -6), 'should parse μ (Greek mu)');
  t.equal(reverseFormatNumber('1.001k'), 1001, 'should not add float noise to k');
  t.equal(reverseFormatNumber('1.005T'), 1005000000000, 'should not add float noise to T');
  t.equal(reverseFormatNumber('-4.123M'), -4123000, 'should parse negative values');
  t.equal(reverseFormatNumber('7.7µ'), 0.0000077, 'should not add float noise to µ');
  t.ok(Number.isNaN(reverseFormatNumber('NaN')), 'should keep NaN');
  // d3-format writes negative numbers with U+2212, e.g. a legend that uses a field's displayFormat
  t.equal(
    reverseFormatNumber('\u22121.5k'),
    -1500,
    'should parse the minus sign written by d3-format'
  );
  t.equal(
    reverseFormatNumber('\u22122,500.00'),
    -2500,
    'should parse d3 minus sign without a prefix'
  );
  t.equal(reverseFormatNumber('\u221212m'), -0.012, 'should parse d3 minus sign with m');
  t.end();
});
