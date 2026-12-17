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
  private pressPos = 0;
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
    // Stop the browser starting a text selection that can take over the drag.
    e.preventDefault();
    document.addEventListener('mouseup', this.mouseup);
    document.addEventListener('mousemove', this.mousemove);
    this.press(this.getMousePos(e));
  };

  private press(pos: number) {
    this.pressPos = pos;
    // Without a click callback every movement is a drag, as before.
    this.dragging = !this.onClick;
    if (this.setAnchor) {
      this.setAnchor(this.getDistanceToTrack(pos));
    }
    this.toggleMouseOver();
  }

  private move(pos: number) {
    if (!this.dragging) {
      // Ignore jitter so a click does not also nudge the value.
      if (Math.abs(pos - this.pressPos) <= CLICK_TOLERANCE) return;
      this.dragging = true;
    }
    this.valueListener(this.getDistanceToTrack(pos));
  }

  // Returns true when the press ended as a click.
  private release() {
    this.toggleMouseOver();
    if (this.onClick && !this.dragging) {
      this.onClick(this.getDistanceToTrack(this.pressPos));
      return true;
    }
    return false;
  }

  private getMousePos(e: MouseEvent) {
    return this.vertical ? e.clientY : e.clientX;
  }

  private getTouchPosition(e: TouchEvent) {
    return this.vertical ? e.touches[0].clientY : e.touches[0].clientX;
  }

  private mouseup = () => {
    document.removeEventListener('mouseup', this.mouseup);
    document.removeEventListener('mousemove', this.mousemove);
    this.release();
  };

  private getDistanceToTrack(pos: number) {
    if (!this.track.current) {
      return 0;
    }
    const trackRect = this.track.current.getBoundingClientRect();
    return pos - (this.vertical ? trackRect.bottom : trackRect.left);
  }

  private mousemove = (e: MouseEvent) => {
    e.preventDefault();
    this.move(this.getMousePos(e));
  };

  handleTouchStart: TouchEventHandler = (e: TouchEvent) => {
    document.addEventListener('touchend', this.touchend);
    document.addEventListener('touchmove', this.touchmove);
    this.press(this.getTouchPosition(e));
  };

  private touchmove = (e: TouchEvent) => {
    this.move(this.getTouchPosition(e));
  };

  private touchend = (e: TouchEvent) => {
    document.removeEventListener('touchend', this.touchend);
    document.removeEventListener('touchmove', this.touchmove);
    if (this.release()) {
      // The browser would otherwise replay the tap as mouse events and click again.
      e.preventDefault();
    }
  };
}
