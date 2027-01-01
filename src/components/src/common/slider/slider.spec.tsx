// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {fireEvent} from '@testing-library/react';
import {renderWithTheme} from 'test/helpers/component-jest-utils';
import Slider from './slider';

// The track measures 100px from x=0, so a click at clientX N lands on value N for a 0-100 range.
const TRACK_WIDTH = 100;

function renderSlider(props: Partial<React.ComponentProps<typeof Slider>> = {}) {
  const callbacks = {
    onSlider0Change: jest.fn(),
    onSlider1Change: jest.fn(),
    onSliderBarChange: jest.fn()
  };
  const {container} = renderWithTheme(
    <Slider minValue={0} maxValue={100} value0={20} value1={60} {...callbacks} {...props} />
  );
  const q = (selector: string) => container.querySelector(selector) as HTMLElement;
  return {
    ...callbacks,
    track: q('.kg-range-slider'),
    bar: q('.kg-range-slider__bar'),
    handles: container.querySelectorAll<HTMLElement>('.kg-range-slider__handle')
  };
}

function click(element: HTMLElement, clientX: number) {
  fireEvent.mouseDown(element, {clientX});
  fireEvent.mouseUp(document, {clientX});
}

describe('Slider track clicks', () => {
  beforeEach(() => {
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(TRACK_WIDTH);
  });

  afterEach(() => {
    fireEvent.mouseUp(document);
    fireEvent.touchEnd(document);
    jest.restoreAllMocks();
  });

  test('a single-value slider moves its value to the clicked spot on the track or bar', () => {
    const slider = renderSlider({isRanged: false, value0: 0, value1: 50, enableBarDrag: true});
    click(slider.track, 80);
    expect(slider.onSlider1Change).toHaveBeenLastCalledWith(80);
    click(slider.bar, 10);
    expect(slider.onSlider1Change).toHaveBeenLastCalledWith(10);
    expect(slider.onSlider0Change).not.toHaveBeenCalled();
    expect(slider.onSliderBarChange).not.toHaveBeenCalled();
  });

  test.each([true, false])(
    'a range slider moves the handle on the clicked side (enableBarDrag=%s)',
    enableBarDrag => {
      const slider = renderSlider({enableBarDrag});
      click(slider.track, 10);
      expect(slider.onSlider0Change).toHaveBeenLastCalledWith(10);
      click(slider.track, 85);
      expect(slider.onSlider1Change).toHaveBeenLastCalledWith(85);
      expect(slider.onSliderBarChange).not.toHaveBeenCalled();
    }
  );

  test.each([true, false])(
    'a click between the handles moves the nearest one, the end handle on a tie (enableBarDrag=%s)',
    enableBarDrag => {
      const slider = renderSlider({enableBarDrag});
      click(slider.bar, 30);
      expect(slider.onSlider0Change.mock.calls).toEqual([[30]]);
      click(slider.bar, 45);
      expect(slider.onSlider1Change.mock.calls).toEqual([[45]]);
      click(slider.bar, 40);
      expect(slider.onSlider1Change.mock.calls).toEqual([[45], [40]]);
      expect(slider.onSlider0Change).toHaveBeenCalledTimes(1);
      expect(slider.onSliderBarChange).not.toHaveBeenCalled();
    }
  );

  test('a click before overlapping handles still moves the start handle', () => {
    const slider = renderSlider({value0: 50, value1: 50});
    click(slider.track, 30);
    expect(slider.onSlider0Change).toHaveBeenLastCalledWith(30);
    click(slider.track, 70);
    expect(slider.onSlider1Change).toHaveBeenLastCalledWith(70);
  });

  test('clicked values snap to the step and follow a focus scale', () => {
    const stepped = renderSlider({step: 10, isRanged: false, value0: 0, value1: 50});
    click(stepped.track, 74);
    expect(stepped.onSlider1Change).toHaveBeenLastCalledWith(70);

    // The first 80% of the track covers 0-10, so 40% of it is the value 5.
    const scaled = renderSlider({
      isRanged: false,
      value0: 0,
      value1: 2,
      scaleConfig: {focusRange: [0, 10], focusWeight: 0.8}
    });
    click(scaled.track, 40);
    expect(scaled.onSlider1Change).toHaveBeenLastCalledWith(5);
  });

  test('dragging the bar does not also count as a click, and jitter does not drag it', () => {
    const slider = renderSlider({enableBarDrag: true});
    fireEvent.mouseDown(slider.bar, {clientX: 30});
    fireEvent.mouseMove(document, {clientX: 32});
    expect(slider.onSliderBarChange).not.toHaveBeenCalled();
    fireEvent.mouseMove(document, {clientX: 40});
    fireEvent.mouseUp(document, {clientX: 40});
    expect(slider.onSliderBarChange).toHaveBeenLastCalledWith(30, 70);
    expect(slider.onSlider0Change).not.toHaveBeenCalled();
    expect(slider.onSlider1Change).not.toHaveBeenCalled();

    slider.onSliderBarChange.mockClear();
    fireEvent.mouseDown(slider.bar, {clientX: 30});
    fireEvent.mouseMove(document, {clientX: 32});
    fireEvent.mouseUp(document, {clientX: 32});
    expect(slider.onSliderBarChange).not.toHaveBeenCalled();
    expect(slider.onSlider0Change).toHaveBeenLastCalledWith(30);
  });

  test('pressing a handle does not count as a track click', () => {
    const slider = renderSlider();
    click(slider.handles[0], 20);
    click(slider.handles[1], 60);
    expect(slider.onSlider0Change).not.toHaveBeenCalled();
    expect(slider.onSlider1Change).not.toHaveBeenCalled();

    fireEvent.mouseDown(slider.handles[1], {clientX: 60});
    fireEvent.mouseMove(document, {clientX: 90});
    fireEvent.mouseUp(document, {clientX: 90});
    expect(slider.onSlider1Change.mock.calls).toEqual([[90]]);
    expect(slider.onSlider0Change).not.toHaveBeenCalled();
  });

  test('a disabled slider ignores track clicks', () => {
    const slider = renderSlider({disabled: true, enableBarDrag: true});
    click(slider.track, 10);
    click(slider.bar, 30);
    expect(slider.onSlider0Change).not.toHaveBeenCalled();
    expect(slider.onSlider1Change).not.toHaveBeenCalled();
  });

  test('a tap on the track sets the value once and suppresses the emulated mouse click', () => {
    const slider = renderSlider({isRanged: false, value0: 0, value1: 50});
    fireEvent.touchStart(slider.track, {touches: [{clientX: 75}]});
    const end = new Event('touchend', {bubbles: true, cancelable: true});
    document.dispatchEvent(end);
    expect(end.defaultPrevented).toBe(true);
    expect(slider.onSlider1Change.mock.calls).toEqual([[75]]);
  });
});
