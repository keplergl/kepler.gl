// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {cleanup, render, screen} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {theme} from '@kepler.gl/styles';
import {ChartRenderer} from './chart-views';
import {ChartBin} from './types';

const DAY = 86400000;

function bin(key: string, value: number, extra: Partial<ChartBin> = {}): ChartBin {
  return {key, value, count: 1, color: '#1F71C5', ...extra};
}

function renderLine(bins: ChartBin[], timeAxis?: boolean) {
  const {container} = render(
    <ThemeProvider theme={theme}>
      <ChartRenderer data={{kind: 'line', bins, timeAxis}} />
    </ThemeProvider>
  );
  const lines = [...container.querySelectorAll('polyline')].map(line =>
    line
      .getAttribute('points')!
      .split(' ')
      .map(point => Number(point.split(',')[0]))
  );
  return {container, lines};
}

describe('LineChartView', () => {
  test('spaces unpositioned bins evenly by order', () => {
    const {lines} = renderLine([bin('a', 1), bin('b', 3), bin('c', 2)]);
    expect(lines).toHaveLength(1);
    expect(lines[0][2] - lines[0][1]).toBeCloseTo(lines[0][1] - lines[0][0]);
  });

  test('spaces positioned bins by position so skipped periods keep their width', () => {
    const {lines} = renderLine([
      bin('Jan 1', 1, {position: 0}),
      bin('Jan 2', 3, {position: DAY}),
      bin('Jan 6', 2, {position: 5 * DAY})
    ]);
    expect(lines[0][2] - lines[0][1]).toBeCloseTo(4 * (lines[0][1] - lines[0][0]));
  });

  test('breaks the line at missing bins and marks isolated values', () => {
    const {container, lines} = renderLine([
      bin('a', 1, {position: 0}),
      bin('b', 2, {position: 1}),
      bin('c', 0, {position: 2, isMissing: true}),
      bin('d', -4, {position: 3}),
      bin('e', 0, {position: 4, isMissing: true})
    ]);
    expect(lines.map(line => line.length)).toEqual([2]);
    expect(screen.queryByLabelText('c: 0')).not.toBeInTheDocument();
    const dots = [...container.querySelectorAll('circle.line-chart__point')].filter(
      dot => dot.getAttribute('r') !== '0'
    );
    expect(dots).toHaveLength(1);
    expect(screen.getByLabelText('d: -4')).toBeInTheDocument();
  });

  test('labels an unevenly spaced numeric axis with evenly spaced values', () => {
    // Ocean levels are dense near the surface: nearest-bin labels at 500 and
    // 1000 m would sit on top of each other.
    const depths = [0.5, 5, 15, 30, 60, 120, 250, 500, 1000, 2000];
    const {container} = renderLine(
      depths.map((depth, i) => bin(`depth ${depth} m`, -i, {position: depth}))
    );
    const ticks = [...container.querySelectorAll('text[text-anchor="middle"]')].map(text => [
      Number(text.getAttribute('x')),
      text.textContent
    ]);
    expect(ticks.map(([, label]) => label)).toEqual(['0.5', '667', '1,334', '2,000']);
    const xs = ticks.map(([x]) => x as number);
    expect(xs[2] - xs[1]).toBeCloseTo(xs[1] - xs[0]);
    expect(screen.getByLabelText('depth 500 m: -7')).toBeInTheDocument();
  });

  test.each([
    [
      [1000.1, 1000.2, 1000.3],
      ['1,000.1', '1,000.2', '1,000.3']
    ],
    [
      [10000, 10050, 10100],
      ['10,000', '10,050', '10,100']
    ]
  ])('keeps closely spaced numeric ticks %j distinct', (levels, expected) => {
    const {container} = renderLine(
      levels.map((level, i) => bin(`level ${level}`, i, {position: level}))
    );
    const labels = [...container.querySelectorAll('text[text-anchor="middle"]')].map(
      text => text.textContent
    );
    expect(labels).toEqual(expected);
  });

  test('labels a time axis with UTC dates at evenly spaced instants', () => {
    renderLine(
      [
        bin('first', 1, {position: Date.UTC(2020, 0, 1)}),
        bin('second', 2, {position: Date.UTC(2020, 0, 2)}),
        bin('last', 3, {position: Date.UTC(2020, 0, 31)})
      ],
      true
    );
    expect(screen.getByText('2020-01-01')).toBeInTheDocument();
    expect(screen.getByText('2020-01-16')).toBeInTheDocument();
    expect(screen.getByText('2020-01-31')).toBeInTheDocument();
  });

  test('labels sub-minute time axes with seconds and sub-second ones with milliseconds', () => {
    renderLine(
      [0, 2500, 5000, 7500, 10000].map(ms => bin(`t${ms}`, ms, {position: ms})),
      true
    );
    for (const label of ['00:00:00', '00:00:03', '00:00:06', '00:00:10']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    cleanup();

    renderLine(
      [0, 250, 500, 750].map(ms => bin(`t${ms}`, ms, {position: ms})),
      true
    );
    for (const label of ['00:00:00.000', '00:00:00.250', '00:00:00.500', '00:00:00.750']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  test('draws a single valid value as a dot instead of an empty state', () => {
    const {container} = renderLine([bin('only', 5, {position: Date.UTC(2020, 0, 1, 6)})], true);
    expect(screen.queryByText('Need at least two points for a line chart.')).toBeNull();
    expect(screen.getByLabelText('only: 5')).toBeInTheDocument();
    const dot = container.querySelector('circle.line-chart__point')!;
    expect(dot.getAttribute('r')).not.toBe('0');
    expect(screen.getByText('01-01 06:00')).toBeInTheDocument();
  });

  test('shows an empty state when every value is missing', () => {
    renderLine([bin('a', 0, {isMissing: true}), bin('b', 0, {isMissing: true})]);
    expect(screen.getByText('Need at least two points for a line chart.')).toBeInTheDocument();
  });
});
