// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {injectComponents} from '@kepler.gl/components';
import type {WidgetModel} from '../types';
import {App} from './App';

jest.mock('../store', () => ({
  KEPLER_ID: 'jupyter_kepler'
}));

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
    on() {},
    off() {}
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
      observe() {}
      unobserve() {}
      disconnect() {}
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

  test('updates the map width when the container is resized', () => {
    render(<App model={createModel(500)} />);

    expect(screen.getByTestId('kepler')).toHaveAttribute('data-height', '500');

    emitWidth(1100);
    expect(screen.getByTestId('kepler')).toHaveAttribute('data-width', '1100');

    emitWidth(0);
    expect(screen.getByTestId('kepler')).toHaveAttribute('data-width', '1100');
  });
});
