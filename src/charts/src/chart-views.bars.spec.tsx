// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {ThemeProvider} from 'styled-components';
import {theme} from '@kepler.gl/styles';
import {ChartRenderer} from './chart-views';
import {computeDatasetChart} from './compute';
import {ChartType} from './constants';

function renderBars(
  rows: {category: string; series?: string; value: number | null}[],
  {groupOthers = false, groupBySeries = false} = {}
) {
  const indexes = rows.map((_, index) => index);
  const x = {name: 'category', type: 'string'};
  const y = {name: 'value', type: 'real'};
  const series = {name: 'series', type: 'string'};
  const data = computeDatasetChart(
    {
      id: 'chart',
      title: '',
      type: ChartType.barChart,
      dataId: 'data',
      applyFilters: false,
      xAxis: {field: x, aggregation: 'uniqueBin'},
      yAxis: {field: y, aggregation: groupOthers ? 'average' : 'sum'},
      ...(groupBySeries ? {groupBy: {field: series, aggregation: 'uniqueBin' as const}} : {}),
      ...(groupOthers ? {groupOthers, numGroups: 1} : {}),
      display: {},
      chartDisplay: {}
    },
    {
      id: 'data',
      allIndexes: indexes,
      filteredIndex: indexes,
      fields: [x, y, series],
      getValue: (field, index) => rows[index][field]
    }
  );
  const onSelect = jest.fn();
  render(
    <ThemeProvider theme={theme}>
      <ChartRenderer data={data} onSelect={onSelect} />
    </ThemeProvider>
  );
  return onSelect;
}

function geometry(label: string | RegExp) {
  const bar = screen.getByRole('button', {name: label});
  const fill = bar.lastElementChild?.firstElementChild as HTMLDivElement;
  const {height, bottom} = getComputedStyle(fill);
  // The original flex-end alignment uses an implicit zero at the bottom.
  return [parseFloat(bottom) || 0, parseFloat(height)];
}

test('renders negative sums below the same zero that positive bars start from', () => {
  const onSelect = renderBars([
    {category: 'A', value: 10},
    {category: 'A', value: 30},
    {category: 'B', value: 20},
    {category: 'C', value: -5},
    {category: 'D', value: 0}
  ]);

  const [positiveBottom, positiveHeight] = geometry('A: 40');
  const [negativeBottom, negativeHeight] = geometry('C: -5');
  const [zeroBottom, zeroHeight] = geometry('D: 0');
  expect(negativeHeight).toBeGreaterThan(0);
  expect(negativeBottom).toBe(0);
  expect(positiveHeight).toBeCloseTo(8 * negativeHeight);
  expect(positiveBottom).toBeCloseTo(negativeBottom + negativeHeight);
  expect(zeroBottom).toBeCloseTo(positiveBottom);
  expect(zeroHeight).toBe(0);

  fireEvent.click(screen.getByRole('button', {name: 'C: -5'}));
  expect(onSelect).toHaveBeenCalledWith('C', {filterValue: ['C']});
});

test('preserves bar heights when the span between finite sums overflows', () => {
  renderBars([
    {category: 'A', value: 1e308},
    {category: 'B', value: -1e308},
    {category: 'C', value: 5e307}
  ]);

  expect(geometry(/^A:/)).toEqual([50, 50]);
  expect(geometry(/^B:/)).toEqual([0, 50]);
  expect(geometry(/^C:/)).toEqual([50, 25]);
});

test('renders all-negative bars downward from the top', () => {
  renderBars([
    {category: 'A', value: -5},
    {category: 'B', value: -10}
  ]);

  expect(geometry('A: -5')).toEqual([50, 50]);
  expect(geometry('B: -10')).toEqual([0, 100]);
});

test('keeps the existing vertical scale for positive-only fractional values', () => {
  renderBars([
    {category: 'A', value: 0.5},
    {category: 'B', value: 0.25}
  ]);

  expect(geometry('A: 0.5')).toEqual([0, 50]);
  expect(geometry('B: 0.25')).toEqual([0, 25]);
});

test('aggregates and selects the underlying rows of Other separately from a literal category', () => {
  const onSelect = renderBars(
    [
      {category: 'Other', value: 100},
      {category: 'B', value: 10},
      {category: 'B', value: null},
      {category: 'C', value: 20},
      {category: 'C', value: 20},
      {category: 'C', value: 20}
    ],
    {groupOthers: true}
  );
  fireEvent.click(screen.getByRole('button', {name: 'Other (grouped): 17.5'}));
  expect(onSelect).toHaveBeenLastCalledWith('Other (grouped)', {filterValue: ['C', 'B']});
  fireEvent.click(screen.getByRole('button', {name: 'Other: 100'}));
  expect(onSelect).toHaveBeenLastCalledWith('Other', {filterValue: ['Other']});
});

test('combines omitted categories within each series before summing series averages', () => {
  renderBars(
    [
      {category: 'A', series: 'X', value: 10},
      {category: 'A', series: 'Y', value: 20},
      {category: 'B', series: 'X', value: 8},
      {category: 'B', series: 'Y', value: 20},
      {category: 'C', series: 'X', value: 12}
    ],
    {groupOthers: true, groupBySeries: true}
  );

  expect(screen.getByRole('button', {name: 'A: 30'})).toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'Other: 30'})).toBeInTheDocument();
});
