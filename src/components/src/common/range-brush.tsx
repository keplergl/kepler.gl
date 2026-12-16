// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, createRef} from 'react';
import styled, {withTheme} from 'styled-components';
import {select, Selection} from 'd3-selection';
import {BrushBehavior, brushX} from 'd3-brush';
import {normalizeSliderValue} from '@kepler.gl/utils';

interface StyledGProps {
  $isRanged?: boolean;
}

const StyledG = styled.g<StyledGProps>`
  .selection {
    stroke: none;
    fill: ${props => (props.$isRanged ? props.theme.rangeBrushBgd : props.theme.BLUE2)};
    fill-opacity: ${props => (props.$isRanged ? 0.3 : 1)};
  }
  .handle {
    fill: ${props => props.theme.BLUE2};
    fill-opacity: 0.3;
  }
`;

function moveRight(startSel, selection) {
  const [startSel0] = startSel;
  const [sel0] = selection;

  return Boolean(startSel0 === sel0);
}
// style brush resize handle
// https://github.com/crossfilter/crossfilter/blob/gh-pages/index.html#L466
const getHandlePath = (props: RangeBrushProps) => {
  return function brushResizePath(d) {
    const e = Number(d.type === 'e');
    const x = e ? 1 : -1;
    const h = 39;
    const w = 4.5;
    const y = (props.height - h) / 2;
    return `M${0.5 * x},${y}c${2.5 * x},0,${w * x},2,${w * x},${w}v${h - w * 2}c0,2.5,${
      -2 * x
    },${w},${-w * x},${w}V${y}z`;
  };
};

export type OnBrush = (val0: number, val1: number) => void;

export interface RangeBrushProps {
  isRanged?: boolean;
  theme?: any;
  range: number[];
  value: number[];
  onBrushStart: () => void;
  onBrushEnd: () => void;
  width: number;
  height: number;
  onBrush: OnBrush;
  step?: number;
  marks?: number[];
  onMouseoverHandle: () => void;
  onMouseoutHandle: () => void;
}

function RangeBrushFactory(): React.ComponentType<RangeBrushProps> {
  class RangeBrush extends Component<RangeBrushProps> {
    static defaultProps = {
      isRanged: true
    };

    rootContainer = createRef<SVGGElement>();

    brushing = false;
    moving = false;

    root = this.rootContainer.current ? select(this.rootContainer.current) : undefined;
    brush: BrushBehavior<any> | undefined;
    _startSel: number[] | undefined;
    _lastSel: number[] | undefined;
    _resizeAnchor: number | undefined;

    handle: Selection<SVGPathElement, {type: string}, SVGGElement | null, unknown> | undefined;

    componentDidMount() {
      // We want the React app to respond to brush state and vice-versa
      // but d3-brush fires the same events for both user-initiated brushing
      // and programmatic brushing (brush.move). We need these flags to
      // distinguish between the uses.
      //
      // We don't use state because that would trigger another `componentDidUpdate`
      const {theme, isRanged, onMouseoverHandle, onMouseoutHandle} = this.props;

      this.root = this.rootContainer.current ? select(this.rootContainer.current) : undefined;
      this.brush = brushX()
        .extent((): [[number, number], [number, number]] => [
          [0, 0],
          [this.props.width, this.props.height]
        ])
        .handleSize(3)
        .on('start', event => {
          if (typeof this.props.onBrushStart === 'function') this.props.onBrushStart();
          this._startSel = event.selection;
          // D3 also reports "handle" mode when drawing a new overlay selection.
          const target = event.sourceEvent?.metaKey ? null : event.sourceEvent?.target;
          const handle = target ? select<SVGElement, {type: string}>(target).datum()?.type : null;
          const [start, end] = this.props.value;
          this._resizeAnchor = handle === 'e' ? start : handle === 'w' ? end : undefined;
        })
        .on('brush', event => {
          if (this.moving) {
            return;
          }
          if (event.selection) {
            this._lastSel = event.selection;
            this.brushing = true;
            this._brushed(event);
          }
        })
        .on('end', event => {
          if (!event.selection) {
            if (this.brushing) {
              // handle null selection
              this._click(this._lastSel, event.mode);
            } else if (this._startSel) {
              // handle click
              this._click(this._startSel, event.mode);
            }
          }

          if (typeof this.props.onBrushEnd === 'function') this.props.onBrushEnd();

          this.brushing = false;
          this.moving = false;
          this._resizeAnchor = undefined;
        });

      this.root?.call(this.brush);
      const brushResizePath = getHandlePath(this.props);
      this.handle = this.root
        ?.selectAll('.handle--custom')
        .data([{type: 'w'}, {type: 'e'}])
        .enter()
        .append('path')
        .attr('class', 'handle--custom')
        .attr('display', isRanged ? null : 'none')
        .attr('fill', theme ? theme.sliderHandleColor : '#D3D8E0')
        .attr('cursor', 'ew-resize')
        .attr('d', brushResizePath)
        .on('mouseover', () => {
          if (onMouseoverHandle) onMouseoverHandle();
        })
        .on('mouseout', () => {
          if (onMouseoutHandle) onMouseoutHandle();
        });

      const {
        value: [val0, val1]
      } = this.props;
      this.moving = true;
      this._move(val0, val1);
    }

    componentDidUpdate(prevProps) {
      const {
        value: [val0, val1],
        width,
        height
      } = this.props;
      const [prevVal0, prevVal1] = prevProps.value;

      if (
        prevProps.width !== width ||
        prevProps.height !== height ||
        prevProps.range[0] !== this.props.range[0] ||
        prevProps.range[1] !== this.props.range[1]
      ) {
        // dimension change should not trigger this._brushed
        this.moving = true;
        if (this.brush) this.root?.call(this.brush);
        this.handle?.attr('d', getHandlePath(this.props));
        this._move(val0, val1);
      }

      if (!this.brushing && !this.moving) {
        if (prevVal0 !== val0 || prevVal1 !== val1) {
          this.moving = true;
          this._move(val0, val1);
        }
      }

      if (!this.props.isRanged && this.handle) {
        this.handle.attr('display', 'none');
      }
    }

    _click(selection, mode?: string) {
      // fake brush
      this.brushing = true;
      this._brushed({sourceEvent: {}, selection, mode});
    }

    _move(val0 = 0, val1 = 0) {
      const {
        range: [min, max],
        width,
        isRanged
      } = this.props;

      if (width && max - min && this.brush && this.handle) {
        const scale = (x: number) => ((x - min) * width) / (max - min);
        if (!isRanged) {
          // only draw a 1 pixel line
          if (this.root) this.brush.move(this.root, [scale(val0), scale(val0) + 1]);
        } else {
          if (this.root) this.brush.move(this.root, [scale(val0), scale(val1)]);

          this.handle
            .attr('display', null)
            .attr('transform', (d, i) => `translate(${[i === 0 ? scale(val0) : scale(val1), 0]})`);
        }
      }
    }

    _brushed = (evt: {sourceEvent: any; selection: number[]; mode?: string}) => {
      // Ignore brush events which don't have an underlying sourceEvent
      if (!evt.sourceEvent) return;
      const [sel0, sel1] = evt.selection;
      const right = moveRight(this._startSel, evt.selection);

      const {
        range: [min, max],
        step = 0,
        width,
        marks,
        isRanged
      } = this.props;
      const invert = (x: number) => (x * (max - min)) / width + min;
      const anchor = isRanged && evt.mode === 'handle' ? this._resizeAnchor : undefined;
      // Match the anchored endpoint on either side because D3 can flip the handles.
      const anchorPosition =
        anchor === undefined ? undefined : ((anchor - min) * width) / (max - min);
      const fixedStart = sel0 === anchorPosition ? anchor : undefined;
      const fixedEnd = sel1 === anchorPosition ? anchor : undefined;

      const start = invert(sel0);
      // Include the first record even when the domain minimum is not a snap point.
      let d0 = fixedStart ?? (start === min ? min : normalizeSliderValue(start, min, step, marks));
      let d1 = fixedEnd ?? normalizeSliderValue(invert(sel1), min, step, marks);
      // Snapping can move the active edge past the stationary edge.
      if (fixedStart !== undefined) d1 = Math.max(d0, d1);
      else if (fixedEnd !== undefined) d0 = Math.min(d0, d1);

      if (isRanged) this._move(d0, d1);
      else this._move(...(right ? [d1, d1] : [d0, d0]));

      if (isRanged) this._onBrush(d0, d1);
      else this._onBrush(right ? d1 : d0);
    };

    _onBrush(val0 = 0, val1 = 0) {
      const {
        isRanged,
        value: [currentVal0, currentVal1]
      } = this.props;

      if (currentVal0 === val0 && currentVal1 === val1) {
        return;
      }

      if (isRanged) {
        this.props.onBrush(val0, val1);
      } else {
        this.props.onBrush(val0, val0);
      }
    }

    render() {
      const {isRanged} = this.props;
      return (
        <StyledG className="kg-range-slider__brush" $isRanged={isRanged} ref={this.rootContainer} />
      );
    }
  }
  return withTheme(RangeBrush);
}

export default RangeBrushFactory;
