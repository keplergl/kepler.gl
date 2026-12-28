// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {injectComponents} from '@kepler.gl/components';
import {registerEntry} from '@kepler.gl/actions';
import * as widgetStore from '../store';
import {ConfigSync} from '../utils/config-sync';
import {KeplerGlWidget} from '../widget';
import type {WidgetModel} from '../types';
import {App} from './App';

// The widget installs its geometry codecs separately. These tests only load a DataFrame.
jest.mock('@math.gl/wkb', () => ({}), {virtual: true});
jest.mock('ol/format/GeoJSON.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKB.js', () => ({}), {virtual: true});
jest.mock('ol/format/WKT.js', () => ({}), {virtual: true});

jest.mock('@kepler.gl/styles', () => ({
  theme: {id: 'dark'},
  themeLT: {id: 'light'},
  themeBS: {id: 'base'}
}));

jest.mock('@kepler.gl/components', () => {
  const ReactActual = require('react');
  const KeplerGl = jest.fn((props: {width: number; height: number}) =>
    ReactActual.createElement('div', {
      'data-testid': 'kepler',
      'data-width': String(props.width),
      'data-height': String(props.height)
    })
  );
  return {
    injectComponents: () => KeplerGl
  };
});

const KeplerGl = injectComponents() as unknown as jest.Mock;

function createModel(height = 400): WidgetModel {
  return {
    get(key) {
      const values = {
        height,
        mapbox_token: 'pk.test',
        theme: '',
        app_name: 'kepler.gl'
      };
      return values[key as keyof typeof values];
    },
    on: jest.fn(),
    off: jest.fn()
  } as unknown as WidgetModel;
}

describe('notebook widget map width', () => {
  let containerWidth = 960;
  let widthSpy: jest.SpyInstance<number, []>;
  let observerCallback: ResizeObserverCallback | null = null;
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    containerWidth = 960;
    observerCallback = null;
    KeplerGl.mockClear();
    widthSpy = jest
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(() => containerWidth);
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback;
      }
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
    } as typeof ResizeObserver;
  });

  afterEach(() => {
    widthSpy.mockRestore();
    globalThis.ResizeObserver = originalResizeObserver;
  });

  function emitWidth(nextWidth: number) {
    act(() => {
      observerCallback?.(
        [{contentRect: {width: nextWidth}}] as unknown as ResizeObserverEntry[],
        {} as ResizeObserver
      );
    });
  }

  test('mounts Kepler with the container width and not the 800px default', () => {
    render(<App model={createModel()} />);

    expect(screen.getByTestId('kepler')).toHaveAttribute('data-width', '960');
    expect(KeplerGl.mock.calls.map(call => call[0].width)).toEqual([960]);
  });

  test('waits to mount Kepler until the container has a width', () => {
    containerWidth = 0;
    render(<App model={createModel()} />);

    expect(screen.queryByTestId('kepler')).not.toBeInTheDocument();
    expect(KeplerGl).not.toHaveBeenCalled();

    emitWidth(0);
    expect(KeplerGl).not.toHaveBeenCalled();

    emitWidth(720);
    expect(screen.getByTestId('kepler')).toHaveAttribute('data-width', '720');
    expect(KeplerGl.mock.calls.map(call => call[0].width)).toEqual([720]);
  });

  test('loads the dataset and saved view when a long-hidden cell becomes visible', async () => {
    jest.useFakeTimers();
    containerWidth = 0;
    const store = widgetStore.createStore();
    const storeSpy = jest.spyOn(widgetStore, 'createStore').mockReturnValue(store);
    KeplerGl.mockImplementationOnce(function RegisterMap() {
      React.useEffect(() => {
        store.dispatch(registerEntry({id: widgetStore.KEPLER_ID}));
      }, []);
      return null;
    });
    const values = {
      height: 400,
      data: {places: {id: 'places', format: 'df', data: {columns: ['name'], data: [['Kyiv']]}}},
      config: {version: 'v1', config: {mapState: {zoom: 11}}}
    };
    const model = {
      get: key => values[key],
      on: jest.fn(),
      off: jest.fn(),
      set: jest.fn(),
      save_changes: jest.fn(),
      send: jest.fn()
    } as unknown as WidgetModel;
    const widget = new KeplerGlWidget(model, document.createElement('div'), new ConfigSync(model));

    try {
      act(() => widget.mount());
      await act(async () => {
        jest.advanceTimersByTime(6000);
      });
      expect(store.getState().keplerGl[widgetStore.KEPLER_ID]).toBeUndefined();

      await act(async () => emitWidth(720));
      const {visState, mapState} = store.getState().keplerGl[widgetStore.KEPLER_ID];
      expect(visState.datasets.places.dataContainer.numRows()).toBe(1);
      expect(mapState.zoom).toBe(11);
    } finally {
      act(() => widget.unmount());
      storeSpy.mockRestore();
      jest.useRealTimers();
    }
  });

  test('updates the map width when the container is resized', () => {
    render(<App model={createModel(500)} />);

    expect(screen.getByTestId('kepler')).toHaveAttribute('data-height', '500');

    emitWidth(1100);
    expect(screen.getByTestId('kepler')).toHaveAttribute('data-width', '1100');

    emitWidth(0);
    expect(screen.getByTestId('kepler')).toHaveAttribute('data-width', '1100');
  });
});
