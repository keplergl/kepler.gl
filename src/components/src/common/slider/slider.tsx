// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, createRef, RefObject} from 'react';
import classnames from 'classnames';
import styled from 'styled-components';

import SliderHandle from './slider-handle';
import SliderBarHandle from './slider-bar-handle';
import MouseEventHandler from './mouse-event';
import {normalizeSliderValue, clamp, valueToPosition, positionToValue} from '@kepler.gl/utils';
import type {SliderScaleConfig} from '@kepler.gl/utils';

function noop() {
  return;
}

interface StyledRangeSliderProps {
  $vertical?: boolean;
}

const StyledRangeSlider = styled.div<StyledRangeSliderProps>`
  position: relative;
  background-color: ${props => props.theme.sliderBarBgd};
  ${props => `${props.$vertical ? 'width' : 'height'}: ${props.theme.sliderBarHeight}px`};
  ${props => `${props.$vertical ? 'height' : 'width'}: 100%`};
  cursor: pointer;

  // Make the thin track as easy to click as the handles.
  &::before {
    content: '';
    position: absolute;
    inset: ${props =>
      props.$vertical
        ? `0 -${(props.theme.sliderHandleHeight - props.theme.sliderBarHeight) / 2}px`
        : `-${(props.theme.sliderHandleHeight - props.theme.sliderBarHeight) / 2}px 0`};
  }
`;

export type StyleRangeSliderType = typeof StyledRangeSlider & HTMLDivElement;

interface SliderWrapperProps {
  $isRanged?: boolean;
  $vertical?: boolean;
}

const SliderWrapper = styled.div<SliderWrapperProps>`
  flex-grow: 1;
`;

type SliderProps = {
  title: string;
  isRanged: boolean;
  value0: number;
  value1: number;
  minValue: number;
  maxValue: number;
  sliderHandleWidth: number;
  onSlider0Change: (val: number) => any;
  onSlider1Change: (val: number) => any;
  onSliderBarChange: (val0: number, val1: number) => void;
  step: number;
  enableBarDrag: boolean;
  showTooltip: boolean;
  vertical: boolean;
  marks?: number[] | null;
  classSet?: {[key: string]: boolean};
  disabled: boolean;
  className?: string;
  style?: object;
  scaleConfig?: SliderScaleConfig | null;
};

export default class Slider extends Component<SliderProps> {
  static defaultProps = {
    title: '',
    isRanged: true,
    value0: 0,
    value1: 100,
    minValue: 0,
    maxValue: 100,
    step: 1,
    sliderHandleWidth: 12,
    enableBarDrag: false,
    onSlider0Change: noop,
    onSlider1Change: noop,
    onSliderBarChange: noop,
    disabled: false,
    vertical: false,
    showTooltip: false
  };

  private anchor = 0;
  private dragStartValues: [number, number] | null = null;

  public ref: RefObject<(typeof SliderWrapper & HTMLDivElement) | null> = createRef<
    (typeof SliderWrapper & HTMLDivElement) | null
  >();
  public track: RefObject<StyleRangeSliderType | null> = createRef<StyleRangeSliderType | null>();

  private trackEvent: MouseEventHandler;

  constructor(public props: SliderProps) {
    super(props);
    this.trackEvent = new MouseEventHandler({
      vertical: props.vertical,
      valueListener: noop,
      toggleMouseOver: noop,
      track: this.track,
      onClick: this.trackClickListener
    });
  }

  private setAnchor = (x: number) => {
    // used to calculate delta
    this.anchor = x;
    this.dragStartValues = [this.props.value0, this.props.value1];
  };

  private getBaseDistance() {
    if (!this.ref.current) {
      return 0;
    }
    return this.props.vertical ? this.ref.current.offsetHeight : this.ref.current.offsetWidth;
  }

  private getValueFromPixelOffset(pixelOffset: number): number {
    const {minValue, maxValue, scaleConfig} = this.props;
    const baseDistance = this.getBaseDistance();
    if (baseDistance === 0) return minValue;

    const position = pixelOffset / baseDistance;

    if (scaleConfig) {
      return positionToValue(position, minValue, maxValue, scaleConfig);
    }
    return minValue + position * (maxValue - minValue);
  }

  private getPositionFromValue(value: number): number {
    const {minValue, maxValue, scaleConfig} = this.props;
    if (scaleConfig) {
      return valueToPosition(value, minValue, maxValue, scaleConfig);
    }
    if (maxValue === minValue) return 0;
    return (value - minValue) / (maxValue - minValue);
  }

  private getDeltaVal(x: number) {
    const percent = x / this.getBaseDistance();
    const maxDelta = this.props.maxValue - this.props.minValue;
    return percent * maxDelta;
  }
  private getValue(baseV: number, offset: number) {
    // offset is the distance between slider handle and track left
    const rawValue = baseV + this.getDeltaVal(offset);

    return this.normalizeValue(rawValue);
  }

  private normalizeValue(val: number) {
    const {minValue, step, marks} = this.props;
    return normalizeSliderValue(val, minValue, step, marks);
  }

  slide0Listener = (x: number) => {
    const {value1, minValue, scaleConfig} = this.props;
    const val = scaleConfig
      ? this.normalizeValue(this.getValueFromPixelOffset(x))
      : this.getValue(minValue, x);
    this.props.onSlider0Change(clamp([minValue, value1], val));
  };

  slide1Listener = (x: number) => {
    const {minValue, maxValue, value0, scaleConfig} = this.props;
    const val = scaleConfig
      ? this.normalizeValue(this.getValueFromPixelOffset(x))
      : this.getValue(minValue, x);
    this.props.onSlider1Change(clamp([value0, maxValue], val));
  };

  sliderBarListener = (x: number) => {
    const {value0, value1, minValue, maxValue, scaleConfig} = this.props;

    if (scaleConfig) {
      const anchor = this.anchor;
      const baseDistance = this.getBaseDistance();

      // Convert current positions to pixel positions, apply delta, convert back
      const pos0Px = this.getPositionFromValue(value0) * baseDistance;
      const pos1Px = this.getPositionFromValue(value1) * baseDistance;
      const deltaPx = x - anchor;

      const newVal0Raw = this.normalizeValue(this.getValueFromPixelOffset(pos0Px + deltaPx));
      const newVal1Raw = this.normalizeValue(this.getValueFromPixelOffset(pos1Px + deltaPx));

      const val0 = clamp([minValue, maxValue - (newVal1Raw - newVal0Raw)], newVal0Raw);
      const val1 = clamp([val0 + (newVal1Raw - newVal0Raw), maxValue], newVal1Raw);

      this.props.onSliderBarChange(val0, val1);
      this.anchor = x;
    } else {
      // Controlled values can lag behind pointer events when the consumer throttles updates.
      // Measure the whole drag from its start so intermediate events cannot lose movement.
      const [start0, start1] = this.dragStartValues || [value0, value1];
      const length = start1 - start0;
      const val0 = clamp([minValue, maxValue - length], this.getValue(start0, x - this.anchor));
      const val1 = clamp([val0 + length, maxValue], this.getValue(start1, x - this.anchor));

      this.props.onSliderBarChange(val0, val1);
    }
  };

  trackClickListener = (x: number) => {
    const {disabled, isRanged, minValue, maxValue, value0, value1} = this.props;
    const baseDistance = this.getBaseDistance();
    if (disabled || baseDistance === 0 || minValue === maxValue) return;

    if (!isRanged) {
      this.slide1Listener(x);
      return;
    }

    const start = this.getPositionFromValue(value0) * baseDistance;
    const end = this.getPositionFromValue(value1) * baseDistance;
    // Move the handle on the clicked side, or the nearest one when clicking between them.
    // The end handle wins a tie, matching which handle is drawn on top.
    if (x < start || (x <= end && x - start < end - x)) {
      this.slide0Listener(x);
    } else {
      this.slide1Listener(x);
    }
  };

  // Presses on a handle or the bar are handled by those elements.
  private onTrackMouseDown = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) this.trackEvent.handleMouseDown(e);
  };

  private onTrackTouchStart = (e: React.TouchEvent) => {
    if (e.target === e.currentTarget) this.trackEvent.handleTouchStart(e);
  };

  calcHandleLeft0 = (w: number, l: number) => {
    return w === 0
      ? `calc(${l}% - ${this.props.sliderHandleWidth / 2}px)`
      : `calc(${l}% - ${this.props.sliderHandleWidth / 2}px)`;
  };

  calcHandleLeft1 = (w: number, l: number) => {
    return this.props.isRanged && w === 0
      ? `${l}%`
      : `calc(${l + w}% - ${this.props.sliderHandleWidth / 2}px)`;
  };

  render() {
    const {
      className,
      classSet,
      disabled,
      isRanged,
      minValue,
      value1,
      vertical,
      sliderHandleWidth,
      showTooltip,
      style
    } = this.props;
    const value0 = !isRanged && minValue > 0 ? minValue : this.props.value0;
    const v0Left = this.getPositionFromValue(value0) * 100;
    const v1Right = this.getPositionFromValue(value1) * 100;
    const width = v1Right - v0Left;

    return (
      <SliderWrapper
        className={classnames('kg-slider', {...classSet, disabled}, className)}
        ref={this.ref}
        $isRanged={isRanged}
        $vertical={vertical}
        style={style}
      >
        <StyledRangeSlider
          className="kg-range-slider"
          $vertical={vertical}
          ref={this.track}
          onMouseDown={this.onTrackMouseDown}
          onTouchStart={this.onTrackTouchStart}
        >
          <SliderHandle
            left={this.calcHandleLeft0(width, v0Left)}
            valueListener={this.slide0Listener}
            sliderHandleWidth={sliderHandleWidth}
            display={isRanged}
            vertical={vertical}
            showTooltip={showTooltip}
            track={this.track}
          />
          <SliderHandle
            left={this.calcHandleLeft1(width, v0Left)}
            valueListener={this.slide1Listener}
            sliderHandleWidth={sliderHandleWidth}
            vertical={vertical}
            value={value1}
            showTooltip={showTooltip}
            track={this.track}
          />
          <SliderBarHandle
            width={width}
            v0Left={v0Left}
            enableBarDrag={this.props.enableBarDrag}
            sliderBarListener={this.sliderBarListener}
            vertical={vertical}
            track={this.track}
            setAnchor={this.setAnchor}
            onClick={this.trackClickListener}
          />
        </StyledRangeSlider>
      </SliderWrapper>
    );
  }
}
