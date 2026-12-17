// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import MouseEventHandler from './mouse-event';

function touchEvent(type, clientX, clientY) {
  const event = new Event(type, {bubbles: true, cancelable: true});
  Object.defineProperty(event, 'touches', {value: [{clientX, clientY}]});
  return event;
}

function createHandler(vertical = false, withAnchor = true, onClick = null) {
  const element = document.createElement('div');
  element.getBoundingClientRect = () => ({left: 100, bottom: 300});
  const track = {current: element};
  const valueListener = jest.fn();
  const toggleMouseOver = jest.fn();
  const setAnchor = jest.fn();
  const handler = new MouseEventHandler({
    vertical,
    track,
    valueListener,
    toggleMouseOver,
    setAnchor: withAnchor ? setAnchor : null,
    onClick
  });
  return {handler, track, valueListener, toggleMouseOver, setAnchor};
}

describe('slider drag events', () => {
  afterEach(() => {
    // End any active drag even if an assertion failed, keeping document listeners isolated.
    document.dispatchEvent(new MouseEvent('mouseup'));
    document.dispatchEvent(new Event('touchend'));
  });

  test('prevents selection from starting and keeps dragging over surrounding text', () => {
    const drag = createHandler();
    const down = new MouseEvent('mousedown', {clientX: 130, cancelable: true});
    drag.handler.handleMouseDown(down);
    expect(down.defaultPrevented).toBe(true);
    const outside = document.createElement('p');
    outside.textContent = 'Surrounding text';
    document.body.appendChild(outside);
    try {
      const move = new MouseEvent('mousemove', {clientX: 350, bubbles: true, cancelable: true});
      outside.dispatchEvent(move);
      expect(move.defaultPrevented).toBe(true);
      expect(drag.valueListener).toHaveBeenLastCalledWith(250);
      outside.dispatchEvent(new MouseEvent('mouseup', {bubbles: true}));
      outside.dispatchEvent(new MouseEvent('mousemove', {clientX: 400, bubbles: true}));
      expect(drag.valueListener).toHaveBeenCalledTimes(1);
    } finally {
      outside.remove();
    }
  });

  test.each([
    {vertical: false, anchor: 30, distance: 80},
    {vertical: true, anchor: -60, distance: -100}
  ])(
    'mouse drag reports track-relative distances (vertical=$vertical)',
    ({vertical, anchor, distance}) => {
      const drag = createHandler(vertical);
      drag.handler.handleMouseDown(new MouseEvent('mousedown', {clientX: 130, clientY: 240}));
      expect(drag.setAnchor).toHaveBeenCalledWith(anchor);
      expect(drag.toggleMouseOver).toHaveBeenCalledTimes(1);
      expect(drag.valueListener).not.toHaveBeenCalled();

      const move = new MouseEvent('mousemove', {clientX: 180, clientY: 200, cancelable: true});
      document.dispatchEvent(move);
      expect(move.defaultPrevented).toBe(true);
      expect(drag.valueListener).toHaveBeenCalledWith(distance);

      document.dispatchEvent(new MouseEvent('mouseup'));
      document.dispatchEvent(new MouseEvent('mousemove', {clientX: 250, clientY: 100}));
      document.dispatchEvent(new MouseEvent('mouseup'));
      expect(drag.valueListener).toHaveBeenCalledTimes(1);
      expect(drag.toggleMouseOver).toHaveBeenCalledTimes(2);
    }
  );

  test.each([
    {vertical: false, anchor: 30, distance: 80},
    {vertical: true, anchor: -60, distance: -100}
  ])(
    'touch drag reports track-relative distances (vertical=$vertical)',
    ({vertical, anchor, distance}) => {
      const drag = createHandler(vertical);
      drag.handler.handleTouchStart(touchEvent('touchstart', 130, 240));
      expect(drag.setAnchor).toHaveBeenCalledWith(anchor);
      expect(drag.toggleMouseOver).toHaveBeenCalledTimes(1);
      expect(drag.valueListener).not.toHaveBeenCalled();

      document.dispatchEvent(touchEvent('touchmove', 180, 200));
      expect(drag.valueListener).toHaveBeenCalledWith(distance);
      document.dispatchEvent(new Event('touchend'));
      document.dispatchEvent(touchEvent('touchmove', 250, 100));
      document.dispatchEvent(new Event('touchend'));
      expect(drag.valueListener).toHaveBeenCalledTimes(1);
      expect(drag.toggleMouseOver).toHaveBeenCalledTimes(2);
    }
  );

  test('handle drags work without an anchor callback and can be restarted', () => {
    const drag = createHandler(false, false);
    drag.handler.handleMouseDown(new MouseEvent('mousedown'));
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: 150}));
    document.dispatchEvent(new MouseEvent('mouseup'));
    drag.handler.handleMouseDown(new MouseEvent('mousedown'));
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: 170}));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(drag.setAnchor).not.toHaveBeenCalled();
    expect(drag.valueListener.mock.calls).toEqual([[50], [70]]);
    expect(drag.toggleMouseOver).toHaveBeenCalledTimes(4);
  });

  test('reads the current track position and tolerates a cleared track during drag', () => {
    const drag = createHandler();
    drag.handler.handleMouseDown(new MouseEvent('mousedown', {clientX: 150}));
    drag.track.current.getBoundingClientRect = () => ({left: 120, bottom: 320});
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: 150}));
    drag.track.current = null;
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: 150}));
    expect(drag.valueListener.mock.calls).toEqual([[30], [0]]);
  });

  test('reports a press released within the click tolerance as a click, not a drag', () => {
    const onClick = jest.fn();
    const press = createHandler(false, true, onClick);
    press.handler.handleMouseDown(new MouseEvent('mousedown', {clientX: 130}));
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: 133}));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(press.valueListener).not.toHaveBeenCalled();
    expect(onClick.mock.calls).toEqual([[30]]);

    press.handler.handleMouseDown(new MouseEvent('mousedown', {clientX: 130}));
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: 134}));
    document.dispatchEvent(new MouseEvent('mousemove', {clientX: 132}));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(press.valueListener.mock.calls).toEqual([[34], [32]]);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(press.toggleMouseOver).toHaveBeenCalledTimes(4);
  });

  test('a touch tap is a click that suppresses emulated mouse events, a touch drag is not', () => {
    const onClick = jest.fn();
    const press = createHandler(false, false, onClick);
    press.handler.handleTouchStart(touchEvent('touchstart', 150, 0));
    const tapEnd = new Event('touchend', {cancelable: true});
    document.dispatchEvent(tapEnd);
    expect(tapEnd.defaultPrevented).toBe(true);
    expect(onClick.mock.calls).toEqual([[50]]);

    press.handler.handleTouchStart(touchEvent('touchstart', 150, 0));
    document.dispatchEvent(touchEvent('touchmove', 170, 0));
    const dragEnd = new Event('touchend', {cancelable: true});
    document.dispatchEvent(dragEnd);
    expect(dragEnd.defaultPrevented).toBe(false);
    expect(press.valueListener.mock.calls).toEqual([[70]]);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('ignores right and middle mouse presses', () => {
    const onClick = jest.fn();
    const press = createHandler(false, true, onClick);
    [1, 2].forEach(button => {
      const down = new MouseEvent('mousedown', {button, clientX: 130, cancelable: true});
      press.handler.handleMouseDown(down);
      expect(down.defaultPrevented).toBe(false);
      document.dispatchEvent(new MouseEvent('mousemove', {clientX: 160}));
      document.dispatchEvent(new MouseEvent('mouseup'));
    });
    expect(onClick).not.toHaveBeenCalled();
    expect(press.valueListener).not.toHaveBeenCalled();
    expect(press.setAnchor).not.toHaveBeenCalled();
    expect(press.toggleMouseOver).not.toHaveBeenCalled();
  });

  test('a swipe across the slider is not a click', () => {
    const onClick = jest.fn();
    const press = createHandler(false, false, onClick);
    press.handler.handleTouchStart(touchEvent('touchstart', 150, 0));
    document.dispatchEvent(touchEvent('touchmove', 150, 100));
    const end = new Event('touchend', {cancelable: true});
    document.dispatchEvent(end);
    expect(onClick).not.toHaveBeenCalled();
    expect(end.defaultPrevented).toBe(false);
  });

  test('a canceled touch ends the gesture without a click', () => {
    const onClick = jest.fn();
    const press = createHandler(false, false, onClick);
    press.handler.handleTouchStart(touchEvent('touchstart', 150, 0));
    document.dispatchEvent(new Event('touchcancel'));
    expect(press.toggleMouseOver).toHaveBeenCalledTimes(2);

    document.dispatchEvent(touchEvent('touchmove', 180, 0));
    document.dispatchEvent(new Event('touchend', {cancelable: true}));
    expect(onClick).not.toHaveBeenCalled();
    expect(press.valueListener).not.toHaveBeenCalled();
    expect(press.toggleMouseOver).toHaveBeenCalledTimes(2);
  });
});
