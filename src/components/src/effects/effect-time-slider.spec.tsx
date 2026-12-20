// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent, screen} from '@testing-library/react';
import {renderWithTheme} from 'test/helpers/component-jest-utils';

import {Moon, Sun, Sunrise, Sunset} from '../common/icons';
import EffectTimeSliderFactory, {
  EffectTimeSliderConfig,
  UIBlock,
  getUIBlocks
} from './effect-time-slider';

function makeConfig(overrides: Partial<EffectTimeSliderConfig> = {}): EffectTimeSliderConfig {
  return {
    dawn: 0.2,
    sunrise: 0.25,
    sunset: 0.75,
    dusk: 0.8,
    sunriseTime: '6:00',
    sunsetTime: '18:00',
    ...overrides
  };
}

function spans(blocks: UIBlock[]) {
  return blocks.map(({type, start, end}) => [type, start, end]);
}

function expectSpans(blocks: UIBlock[], expected: [string, number, number][]) {
  expect(blocks.map(block => block.type)).toEqual(expected.map(([type]) => type));
  spans(blocks).forEach(([, start, end], i) => {
    expect(start).toBeCloseTo(expected[i][1]);
    expect(end).toBeCloseTo(expected[i][2]);
  });
}

function bottomIconBlocks(blocks: UIBlock[]) {
  return blocks.filter(block => block.BottomRowIcon);
}

describe('getUIBlocks', () => {
  test('splits night across midnight and covers the whole day in order', () => {
    const blocks = getUIBlocks(makeConfig());

    expectSpans(blocks, [
      ['night', 0, 0.2],
      ['sunrise', 0.2, 0.25],
      ['day', 0.25, 0.75],
      ['sunset', 0.75, 0.8],
      ['night', 0.8, 1]
    ]);
    const totalWidth = blocks.reduce((sum, block) => sum + block.width, 0);
    expect(totalWidth).toBeCloseTo(100);
  });

  test('labels sunrise and sunset below their blocks and adds day and night icons', () => {
    const blocks = getUIBlocks(makeConfig());
    const [night, sunrise, day, sunset] = blocks;

    expect(day.TopRowIcon).toBe(Sun);
    expect(night.TopRowIcon).toBe(Moon);
    expect(sunrise.BottomRowIcon).toBe(Sunrise);
    expect(sunrise.text).toBe('6:00');
    expect(sunrise.center).toBeCloseTo(22.5);
    expect(sunset.BottomRowIcon).toBe(Sunset);
    expect(sunset.text).toBe('18:00');
    expect(sunset.center).toBeCloseTo(77.5);
  });

  test('handles a day whose phases wrap past midnight', () => {
    // A timezone offset can push sunrise and later phases past midnight.
    const blocks = getUIBlocks(makeConfig({dawn: 0.95, sunrise: 0.02, sunset: 0.5, dusk: 0.55}));

    expectSpans(blocks, [
      ['sunrise', 0, 0.02],
      ['day', 0.02, 0.5],
      ['sunset', 0.5, 0.55],
      ['night', 0.55, 0.95],
      ['sunrise', 0.95, 1]
    ]);
  });

  test('labels only the larger piece of a split sunrise, whichever comes first', () => {
    const smallerFirst = getUIBlocks(makeConfig({dawn: 0.97, sunrise: 0.01}));
    const smallerFirstIcons = bottomIconBlocks(smallerFirst).filter(b => b.type === 'sunrise');
    expect(smallerFirstIcons).toHaveLength(1);
    expect(smallerFirstIcons[0].start).toBeCloseTo(0.97);

    const largerFirst = getUIBlocks(makeConfig({dawn: 0.99, sunrise: 0.04}));
    const largerFirstIcons = bottomIconBlocks(largerFirst).filter(b => b.type === 'sunrise');
    expect(largerFirstIcons).toHaveLength(1);
    expect(largerFirstIcons[0].start).toBeCloseTo(0);
  });

  test('keeps bottom labels away from the slider edges', () => {
    const early = getUIBlocks(makeConfig({dawn: 0, sunrise: 0.04}));
    expect(early.find(b => b.type === 'sunrise')?.center).toBe(10);

    const late = getUIBlocks(makeConfig({sunset: 0.96, dusk: 1}));
    expect(late.find(b => b.type === 'sunset')?.center).toBe(90);
  });

  test('omits the sun icon when the day is too short to fit it', () => {
    const blocks = getUIBlocks(makeConfig({dawn: 0.45, sunrise: 0.48, sunset: 0.52, dusk: 0.55}));

    expect(blocks.find(b => b.type === 'day')?.TopRowIcon).toBeUndefined();
    expect(blocks.filter(b => b.type === 'night').every(b => b.TopRowIcon === Moon)).toBe(true);
  });

  test('omits a bottom label for a twilight phase with no duration', () => {
    const blocks = getUIBlocks(makeConfig({dawn: 0.25, sunrise: 0.25}));

    expect(bottomIconBlocks(blocks).map(b => b.type)).toEqual(['sunset']);
  });
});

describe('EffectTimeSlider', () => {
  const MockRangeSlider = ({value1, range, step, isRanged, onChange}) => (
    <div
      data-testid="range-slider"
      data-value={value1}
      data-range={JSON.stringify(range)}
      data-step={step}
      data-ranged={String(isRanged)}
    >
      <button onClick={() => onChange([0, 0.6])}>Move</button>
    </div>
  );
  const EffectTimeSlider = EffectTimeSliderFactory(MockRangeSlider as any);

  test('drives a single-value slider over the normalized day', () => {
    const onChange = jest.fn();
    renderWithTheme(<EffectTimeSlider value={0.4} onChange={onChange} config={makeConfig()} />);

    const slider = screen.getByTestId('range-slider');
    expect(slider.getAttribute('data-value')).toBe('0.4');
    expect(slider.getAttribute('data-range')).toBe('[0,1]');
    expect(slider.getAttribute('data-ranged')).toBe('false');

    fireEvent.click(screen.getByText('Move'));
    expect(onChange).toHaveBeenCalledWith([0, 0.6]);
  });

  test('shows each sunrise and sunset time once, even when a phase wraps past midnight', () => {
    renderWithTheme(
      <EffectTimeSlider
        value={0}
        onChange={jest.fn()}
        config={makeConfig({dawn: 0.97, sunrise: 0.01, sunriseTime: '23:17'})}
      />
    );

    expect(screen.getAllByText('23:17')).toHaveLength(1);
    expect(screen.getAllByText('18:00')).toHaveLength(1);
  });
});
