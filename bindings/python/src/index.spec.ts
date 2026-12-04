// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {WidgetModel} from './types';

jest.mock('./styles.css', () => ({}), {virtual: true});

const widgets: Array<{
  mount: jest.Mock;
  unmount: jest.Mock;
  onDataChange: jest.Mock;
  onConfigChange: jest.Mock;
  onHeightChange: jest.Mock;
}> = [];

jest.mock('./widget', () => ({
  KeplerGlWidget: jest.fn().mockImplementation(() => {
    const widget = {
      mount: jest.fn(),
      unmount: jest.fn(),
      onDataChange: jest.fn(),
      onConfigChange: jest.fn(),
      onHeightChange: jest.fn()
    };
    widgets.push(widget);
    return widget;
  })
}));

import widgetView from './index';

const MODEL_EVENTS = ['change:data', 'change:config', 'change:height'] as const;

type ModelEvent = (typeof MODEL_EVENTS)[number];

function createModel() {
  const listeners = new Map<ModelEvent, Set<() => void>>();

  return {
    on(eventName: ModelEvent, callback: () => void) {
      const handlers = listeners.get(eventName) ?? new Set<() => void>();
      handlers.add(callback);
      listeners.set(eventName, handlers);
    },
    off(eventName: ModelEvent, callback: () => void) {
      listeners.get(eventName)?.delete(callback);
    },
    emit(eventName: ModelEvent) {
      for (const callback of listeners.get(eventName) ?? []) {
        callback();
      }
    },
    listenerCount(eventName: ModelEvent) {
      return listeners.get(eventName)?.size ?? 0;
    }
  };
}

function renderView(model: ReturnType<typeof createModel>) {
  const cleanup = widgetView.render({
    model: model as unknown as WidgetModel,
    el: document.createElement('div')
  });
  if (typeof cleanup !== 'function') {
    throw new Error('widget render did not return a cleanup function');
  }
  return cleanup;
}

describe('jupyter widget view listeners', () => {
  beforeEach(() => {
    widgets.length = 0;
  });

  test('removes model change handlers when the view unmounts', () => {
    const model = createModel();

    const cleanup = renderView(model);
    expect(widgets).toHaveLength(1);
    expect(widgets[0].mount).toHaveBeenCalledTimes(1);
    for (const eventName of MODEL_EVENTS) {
      expect(model.listenerCount(eventName)).toBe(1);
    }

    cleanup();
    expect(widgets[0].unmount).toHaveBeenCalledTimes(1);
    for (const eventName of MODEL_EVENTS) {
      expect(model.listenerCount(eventName)).toBe(0);
    }

    const secondCleanup = renderView(model);
    for (const eventName of MODEL_EVENTS) {
      expect(model.listenerCount(eventName)).toBe(1);
    }
    secondCleanup();
    expect(widgets[1].unmount).toHaveBeenCalledTimes(1);
    for (const eventName of MODEL_EVENTS) {
      expect(model.listenerCount(eventName)).toBe(0);
    }
  });

  test.each([
    ['change:data', 'onDataChange'],
    ['change:config', 'onConfigChange'],
    ['change:height', 'onHeightChange']
  ] as const)('forwards %s only to mounted views of the same model', (eventName, handler) => {
    const model = createModel();
    const cleanupFirst = renderView(model);
    const cleanupSecond = renderView(model);
    const [first, second] = widgets;

    model.emit(eventName);
    expect(first[handler]).toHaveBeenCalledTimes(1);
    expect(second[handler]).toHaveBeenCalledTimes(1);

    cleanupFirst();
    model.emit(eventName);
    expect(first[handler]).toHaveBeenCalledTimes(1);
    expect(second[handler]).toHaveBeenCalledTimes(2);

    cleanupSecond();
    model.emit(eventName);
    expect(second[handler]).toHaveBeenCalledTimes(2);
  });
});
