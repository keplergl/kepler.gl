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

import createWidget from './index';
import {KeplerGlWidget} from './widget';

const MODEL_EVENTS = ['change:data', 'change:config', 'change:height'] as const;

type ModelEvent = (typeof MODEL_EVENTS)[number] | 'msg:custom' | 'change:_browser_config';
type Listener = (message?: unknown) => void;

function createModel() {
  const listeners = new Map<ModelEvent, Set<Listener>>();
  const state: Record<string, unknown> = {_config_revision: 0, _browser_config: {}};

  return {
    state,
    get: (key: string) => state[key],
    set: jest.fn(),
    on(eventName: ModelEvent, callback: Listener) {
      const handlers = listeners.get(eventName) ?? new Set<Listener>();
      handlers.add(callback);
      listeners.set(eventName, handlers);
    },
    off(eventName: ModelEvent, callback: Listener) {
      listeners.get(eventName)?.delete(callback);
    },
    emit(eventName: ModelEvent, message?: unknown) {
      for (const callback of listeners.get(eventName) ?? []) {
        callback(message);
      }
    },
    listenerCount(eventName: ModelEvent) {
      return listeners.get(eventName)?.size ?? 0;
    }
  };
}

function initializeWidget(model: ReturnType<typeof createModel>) {
  const widget = createWidget();
  const dispose = widget.initialize({model: model as unknown as WidgetModel});
  return {widget, dispose};
}

function renderView(model: ReturnType<typeof createModel>, {widget} = initializeWidget(model)) {
  const cleanup = widget.render({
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

  test('keeps following other pages after its views are removed', () => {
    const model = createModel();
    const initialized = initializeWidget(model);
    renderView(model, initialized)();

    const config = {version: 'v1', config: {mapState: {zoom: 9}}};
    model.state._browser_config = {id: 'another-page-1', config, revision: 0};
    model.emit('change:_browser_config');
    expect(model.set).toHaveBeenCalledWith('config', config);

    initialized.dispose();
    expect(model.listenerCount('msg:custom')).toBe(0);
    expect(model.listenerCount('change:_browser_config')).toBe(0);
  });

  test('gives all views of a model the same config sync', () => {
    const model = createModel();
    const initialized = initializeWidget(model);
    (KeplerGlWidget as unknown as jest.Mock).mockClear();
    renderView(model, initialized);
    renderView(model, initialized);
    const [first, second] = (KeplerGlWidget as unknown as jest.Mock).mock.calls;
    expect(first[2]).toBeDefined();
    expect(second[2]).toBe(first[2]);
  });
});
