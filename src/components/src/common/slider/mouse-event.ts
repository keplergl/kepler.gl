// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import document from 'global/document';
import {
  RefObject,
  TouchEvent,
  TouchEventHandler,
  MouseEventHandler as ReactMouseEventHandler,
  MouseEvent
} from 'react';
import {StyleRangeSliderType} from './slider';

function nope() {
  return;
}

type MouseEventHandlerProps = {
  vertical: boolean;
  valueListener: (distance: number) => void;
  toggleMouseOver: () => void;
  track: RefObject<StyleRangeSliderType | null>;
  setAnchor?: null | ((distance: number) => void);
  // Called with the press position when the pointer is released without dragging.
  onClick?: null | ((distance: number) => void);
};

// Pointer travel, in pixels, that still counts as a click rather than a drag.
const CLICK_TOLERANCE = 3;

export default class MouseEventHandler {
  private vertical: boolean;
  private valueListener: (distance: number) => void;
  private toggleMouseOver: () => void;
  private track: RefObject<StyleRangeSliderType | null>;
  private setAnchor: null | ((distance: number) => void); // Set correct type
  private onClick: null | ((distance: number) => void);
  private pressPoint: [number, number] = [0, 0];
  private dragging = false;

  constructor({
    vertical = false,
    valueListener = nope,
    toggleMouseOver = nope,
    track,
    setAnchor = null,
    onClick = null
  }: MouseEventHandlerProps) {
    this.vertical = vertical;
    this.valueListener = valueListener;
    this.toggleMouseOver = toggleMouseOver;
    this.track = track;
    this.setAnchor = setAnchor;
    this.onClick = onClick;
  }

  handleMouseDown: ReactMouseEventHandler = (e: MouseEvent) => {
    // Leave right and middle clicks to the browser, e.g. for the context menu.
    // Synthetic events may omit the button, so treat a missing one as primary.
    if (e.button) return;
    // Stop the browser starting a text selection that can take over the drag.
    e.preventDefault();
    document.addEventListener('mouseup', this.mouseup);
    document.addEventListener('mousemove', this.mousemove);
    this.press(e.clientX, e.clientY);
  };

  private press(x: number, y: number) {
    this.pressPoint = [x, y];
    // Without a click callback every movement is a drag, as before.
    this.dragging = !this.onClick;
    if (this.setAnchor) {
      this.setAnchor(this.getDistanceToTrack(x, y));
    }
    this.toggleMouseOver();
  }

  private move(x: number, y: number) {
    if (!this.dragging) {
      // Ignore jitter so a click does not also nudge the value. Movement across the
      // slider counts too, so a swipe that scrolls the page is not a click.
      const [pressX, pressY] = this.pressPoint;
      if (Math.max(Math.abs(x - pressX), Math.abs(y - pressY)) <= CLICK_TOLERANCE) return;
      this.dragging = true;
    }
    this.valueListener(this.getDistanceToTrack(x, y));
  }

  // Returns true when the press ended as a click.
  private release() {
    this.toggleMouseOver();
    if (this.onClick && !this.dragging) {
      this.onClick(this.getDistanceToTrack(...this.pressPoint));
      return true;
    }
    return false;
  }

  private mouseup = () => {
    document.removeEventListener('mouseup', this.mouseup);
    document.removeEventListener('mousemove', this.mousemove);
    this.release();
  };

  private getDistanceToTrack(x: number, y: number) {
    if (!this.track.current) {
      return 0;
    }
    const trackRect = this.track.current.getBoundingClientRect();
    return this.vertical ? y - trackRect.bottom : x - trackRect.left;
  }

  private mousemove = (e: MouseEvent) => {
    e.preventDefault();
    this.move(e.clientX, e.clientY);
  };

  handleTouchStart: TouchEventHandler = (e: TouchEvent) => {
    document.addEventListener('touchend', this.touchend);
    document.addEventListener('touchmove', this.touchmove);
    document.addEventListener('touchcancel', this.touchcancel);
    this.press(e.touches[0].clientX, e.touches[0].clientY);
  };

  private touchmove = (e: TouchEvent) => {
    this.move(e.touches[0].clientX, e.touches[0].clientY);
  };

  private removeTouchListeners() {
    document.removeEventListener('touchend', this.touchend);
    document.removeEventListener('touchmove', this.touchmove);
    document.removeEventListener('touchcancel', this.touchcancel);
  }

  private touchend = (e: TouchEvent) => {
    this.removeTouchListeners();
    if (this.release()) {
      // The browser would otherwise replay the tap as mouse events and click again.
      e.preventDefault();
    }
  };

  // The browser took over the gesture (e.g. to scroll), so end it without a click.
  private touchcancel = () => {
    this.removeTouchListeners();
    this.toggleMouseOver();
  };
}
