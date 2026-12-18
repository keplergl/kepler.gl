// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, ComponentType, createRef, ElementType} from 'react';
import {createSelector} from 'reselect';
import styled from 'styled-components';
import RangePlotFactory from './range-plot';
import Slider from './slider/slider';
import {Input} from './styled-components';
import RangeSliderSubAnimationPanelFactory from '../common/range-slider-timeline-panel';
import {
  observeDimensions,
  unobserveDimensions,
  roundValToStep,
  clamp,
  scaleSourceDomainToDestination
} from '@kepler.gl/utils';
import type {SliderScaleConfig} from '@kepler.gl/utils';
import {LineChart, Filter, Bins, KeplerLayer} from '@kepler.gl/types';
import {Datasets} from '@kepler.gl/table';
import {ActionHandler, setFilterPlot} from '@kepler.gl/actions';

interface SliderInputProps {
  $flush?: boolean;
  $inputSize?: string;
}
const noop = () => {
  return;
};
const SliderInput = styled(Input)<SliderInputProps>`
  width: ${props => props.theme.sliderInputWidth}px;
  margin-left: ${props => (props.$flush ? 0 : props.$inputSize === 'tiny' ? 12 : 18)}px;
  font-size: ${props => props.theme.sliderInputFontSize}; // 10px // 12px;
  padding: ${props => props.theme.sliderInputPadding}; // 4px 6px; // 6px 12px;
`;

interface SliderWrapperProps {
  $isRanged?: boolean;
  $showInput?: boolean;
}

const SliderWrapper = styled.div<SliderWrapperProps>`
  display: flex;
  position: relative;
  align-items: ${props => (!props.$isRanged && props.$showInput ? 'center' : 'flex-start')};
`;

const RangeInputWrapper = styled.div`
  margin-top: 12px;
  display: flex;
  justify-content: space-between;
`;

interface RangeSliderProps {
  range?: number[];
  value0: number;
  value1: number;
  onChange?: (val: number[], e?: Event | null) => void; // TODO
  setFilterPlot?: ActionHandler<typeof setFilterPlot>;
  bins?: Bins;
  isRanged?: boolean;
  isEnlarged?: boolean;
  showInput?: boolean;
  /** Disable the slider handles and number inputs. */
  disabled?: boolean;
  inputTheme?: string;
  inputSize?: string;
  inputIdPrefix?: string;
  step?: number;
  /** Commit typed values without snapping them to the slider step. */
  preserveInputPrecision?: boolean;
  sliderHandleWidth?: number;
  xAxis?: ElementType;
  subAnimations?: any[];
  timelineLabel?: string;

  timezone?: string | null;
  timeFormat?: string;
  isTime?: boolean;
  playbackControlWidth?: number;
  lineChart?: LineChart;
  marks?: number[];
  plotType?: {
    [key: string]: any;
  };
  plotValue?: number[];

  animationWindow?: string;
  filter?: Filter;
  datasets?: Datasets;
  layers?: readonly KeplerLayer[];

  invertTrendColor?: boolean;
  scaleConfig?: SliderScaleConfig | null;
}

const RANGE_SLIDER_TIMELINE_PANEL_STYLE = {marginLeft: '-32px'};

RangeSliderFactory.deps = [RangePlotFactory, RangeSliderSubAnimationPanelFactory];

export default function RangeSliderFactory(
  RangePlot: ReturnType<typeof RangePlotFactory>,
  RangeSliderSubAnimationPanel: ReturnType<typeof RangeSliderSubAnimationPanelFactory>
): ComponentType<RangeSliderProps> {
  class RangeSlider extends Component<RangeSliderProps> {
    static defaultProps = {
      isEnlarged: false,
      isRanged: true,
      showInput: true,
      sliderHandleWidth: 12,
      inputTheme: '',
      inputSize: 'small',
      onChange: noop
    };

    static getDerivedStateFromProps(props, state) {
      let update: {value1?: any; prevValue1?: any; value0?: any; prevValue0?: any} | null = null;
      const {value0, value1} = props;
      if (props.value0 !== state.prevValue0 && !isNaN(value0)) {
        update = {...(update || {}), value0, prevValue0: value0};
      }
      if (props.value1 !== state.prevValue1 && !isNaN(value1)) {
        update = {...(update || {}), value1, prevValue1: value1};
      }
      return update;
    }

    state = {
      value0: 0,
      value1: 1,
      prevValue0: 0,
      prevValue1: 1,
      width: 288
    };

    sliderContainer: HTMLDivElement | null = null;

    componentDidMount() {
      if (this.sliderContainer instanceof Element) {
        observeDimensions(this.sliderContainer, this._resize, 100);
      }
    }

    componentWillUnmount() {
      if (this.sliderContainer instanceof Element) {
        unobserveDimensions(this.sliderContainer);
      }
    }

    setSliderContainer: React.LegacyRef<HTMLDivElement> = element => {
      this.sliderContainer = element;
      this._resize();
    };
    inputValue0 = createRef<HTMLInputElement>();
    inputValue1 = createRef<HTMLInputElement>();
    value0Selector = props => props.value0;
    value1Selector = props => props.value1;
    filterValueSelector = createSelector(
      this.value0Selector,
      this.value1Selector,
      (value0, value1) => [value0, value1]
    );

    _isTimeFilter = () => {
      if (typeof this.props.isTime === 'boolean') {
        return this.props.isTime;
      }
      return typeof this.props.timeFormat === 'string';
    };

    _getDisplayRangeInfo = () => {
      const {range, bins, isRanged, filter} = this.props;
      if (!range) {
        return {displayRange: range, binStep: 0};
      }

      if (!bins) {
        return {displayRange: range, binStep: 0};
      }

      const groupKeys = Object.keys(bins).filter(k => bins[k]?.length > 0);
      if (groupKeys.length === 0) {
        return {displayRange: range, binStep: 0};
      }

      if (this._isTimeFilter()) {
        const fullDomain = filter?.domain || range;
        const displayRange = [...range];
        // Calendar bins can extend past the first/last timestamp. Include only
        // those actual edge bins, without adding empty intervals or undoing zoom.
        for (const key of groupKeys) {
          const group = bins[key];
          const first = group[0];
          const last = group[group.length - 1];
          if (
            range[0] === fullDomain[0] &&
            Number.isFinite(first.x0) &&
            Number.isFinite(first.x1) &&
            first.x1 > first.x0
          ) {
            displayRange[0] = Math.min(displayRange[0], first.x0);
          }
          if (
            range[1] === fullDomain[1] &&
            Number.isFinite(last.x0) &&
            Number.isFinite(last.x1) &&
            last.x1 > last.x0
          ) {
            displayRange[1] = Math.max(displayRange[1], last.x1);
          }
        }
        return {displayRange, binStep: 0};
      }

      if (!isRanged) {
        return {displayRange: range, binStep: 0};
      }

      const group = bins[groupKeys[0]];
      const idx = group.length > 1 ? 1 : 0;
      const binStep = group[idx].x1 - group[idx].x0;

      if (binStep <= 0) {
        return {displayRange: range, binStep: 0};
      }

      // Non-time range filters: pad by half a bin so edge bars aren't clipped
      const pad = binStep / 2;
      const displayRange = [range[0] - pad, range[1] + pad];
      return {displayRange, binStep: pad};
    };

    _getDisplayRange = () => {
      return this._getDisplayRangeInfo().displayRange;
    };

    _roundValToStep = val => {
      const {range, step} = this.props;
      if (!range || !step) return;
      return roundValToStep(range[0], step, val);
    };

    _setRangeVal1 = val => {
      const {value0, onChange = noop} = this.props;
      const dr = this._getDisplayRange();
      if (!dr) return;
      const val1 = Number(val);
      onChange([value0, clamp([value0, dr[1]], this._roundValToStep(val1))]);
      return true;
    };

    _setRangeVal0 = val => {
      const {value1, onChange = noop} = this.props;
      const dr = this._getDisplayRange();
      if (!dr) return;
      const val0 = Number(val);
      onChange([clamp([dr[0], value1], this._roundValToStep(val0)), value1]);
      return true;
    };

    _resize = () => {
      if (this.sliderContainer) {
        const width = this.sliderContainer.offsetWidth;
        if (width !== this.state.width) {
          this.setState({width});
        }
      }
    };

    _onChangeInput = (key, e) => {
      this.setState({[key]: e.target.value});
    };

    _renderInput(key) {
      const setRange = key === 'value0' ? this._setRangeVal0 : this._setRangeVal1;
      const ref = key === 'value0' ? this.inputValue0 : this.inputValue1;
      const update = (e: React.SyntheticEvent<HTMLInputElement>) => {
        if (this.props.preserveInputPrecision) {
          const {value0, value1, onChange = noop} = this.props;
          const range = this._getDisplayRange();
          const input = e.currentTarget.value;
          const value = input.trim() ? Number(input) : NaN;
          if (!range || !Number.isFinite(value)) {
            this.setState({[key]: this.props[key]});
            return;
          }
          const next =
            key === 'value0' ? clamp([range[0], value1], value) : clamp([value0, range[1]], value);
          this.setState({[key]: next});
          onChange(key === 'value0' ? [next, value1] : [value0, next]);
          return;
        }
        if (!setRange(e.currentTarget.value)) {
          this.setState({[key]: this.state[key]});
        }
      };

      const onChange = this._onChangeInput.bind(this, key);

      return (
        <SliderInput
          className="kg-range-slider__input"
          type="number"
          step={this.props.step}
          ref={ref}
          id={`${this.props.inputIdPrefix ?? 'slider-input'}-${key}`}
          key={key}
          value={this.state[key]}
          disabled={this.props.disabled}
          onChange={onChange}
          onKeyPress={e => {
            if (e.key === 'Enter') {
              if (!this.props.preserveInputPrecision) update(e);
              ref.current?.blur();
            }
          }}
          onBlur={update}
          $flush={key === 'value0'}
          $inputSize={this.props.inputSize}
          secondary={this.props.inputTheme === 'secondary'}
        />
      );
    }

    // eslint-disable-next-line complexity
    render() {
      const {
        isRanged,
        showInput,
        bins,
        lineChart,
        plotType,
        invertTrendColor,
        range,
        onChange = noop,
        sliderHandleWidth,
        step,
        timezone,
        timeFormat,
        isTime,
        playbackControlWidth,
        setFilterPlot,
        animationWindow,
        subAnimations: subAnimations,
        filter,
        datasets,
        layers,
        scaleConfig
      } = this.props;

      const {width} = this.state;
      const plotWidth = Math.max(width - Number(sliderHandleWidth), 0);
      const hasPlot = plotType?.type;

      const {displayRange} = this._getDisplayRangeInfo();

      const rawValue = this.props.plotValue || this.filterValueSelector(this.props);
      const value =
        displayRange && Array.isArray(rawValue)
          ? (rawValue.map(v => clamp([displayRange[0], displayRange[1]], v)) as typeof rawValue)
          : rawValue;
      const scaledValue =
        subAnimations?.length && range
          ? scaleSourceDomainToDestination(value as [number, number], range as [number, number])
          : [0, 0];
      const commonPadding = `${Number(sliderHandleWidth) / 2}px`;
      return (
        <div
          className="kg-range-slider"
          style={{width: '100%', padding: `0 ${commonPadding}`}}
          ref={this.setSliderContainer}
        >
          {Array.isArray(range) && range.every(Number.isFinite) && (
            <>
              {hasPlot ? (
                <RangePlot
                  bins={bins}
                  lineChart={lineChart}
                  plotType={plotType}
                  invertTrendColor={invertTrendColor}
                  isEnlarged={this.props.isEnlarged}
                  onBrush={(val0, val1) => onChange([val0, val1])}
                  marks={this.props.marks}
                  animationWindow={animationWindow}
                  filter={filter}
                  datasets={datasets}
                  layers={layers}
                  range={displayRange || range}
                  value={value}
                  width={plotWidth}
                  isRanged={isRanged}
                  step={step}
                  timezone={timezone}
                  timeFormat={timeFormat}
                  isTime={isTime}
                  playbackControlWidth={playbackControlWidth}
                  setFilterPlot={setFilterPlot}
                  style={{paddingLeft: commonPadding}}
                />
              ) : null}
              {subAnimations?.length ? (
                <RangeSliderSubAnimationPanel
                  subAnimations={subAnimations}
                  scaledValue={scaledValue}
                  style={RANGE_SLIDER_TIMELINE_PANEL_STYLE}
                />
              ) : null}
              <SliderWrapper
                className="kg-range-slider__slider"
                $isRanged={isRanged}
                $showInput={showInput}
              >
                {this.props.xAxis ? (
                  <div style={{height: '30px'}}>
                    <this.props.xAxis
                      width={plotWidth}
                      timezone={timezone}
                      domain={displayRange}
                      isEnlarged={this.props.isEnlarged}
                      isTime={isTime}
                    />
                  </div>
                ) : null}
                <Slider
                  marks={this.props.marks}
                  isRanged={isRanged}
                  minValue={(displayRange || range)[0]}
                  maxValue={(displayRange || range)[1]}
                  value0={this.props.value0}
                  value1={this.props.value1}
                  step={step}
                  sliderHandleWidth={sliderHandleWidth}
                  onSlider0Change={this._setRangeVal0}
                  onSlider1Change={this._setRangeVal1}
                  onSliderBarChange={(val0, val1) => {
                    onChange([val0, val1]);
                  }}
                  enableBarDrag
                  disabled={Boolean(this.props.disabled)}
                  scaleConfig={scaleConfig}
                />
                {!isRanged && showInput ? this._renderInput('value1') : null}
              </SliderWrapper>
              {isRanged && showInput ? (
                <RangeInputWrapper className="range-slider__input-group">
                  {this._renderInput('value0')}
                  {this._renderInput('value1')}
                </RangeInputWrapper>
              ) : null}
            </>
          )}
        </div>
      );
    }
  }

  return RangeSlider;
}
