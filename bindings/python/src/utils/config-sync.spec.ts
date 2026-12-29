// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {KeplerGlConfig, WidgetModel} from '../types';
import {ConfigSync} from './config-sync';

const configAt = (zoom: number): KeplerGlConfig => ({version: 'v1', config: {mapState: {zoom}}});

function setup(initialState: Record<string, unknown> = {}) {
  const state: Record<string, unknown> = {
    config: configAt(1),
    _config_revision: 0,
    _browser_config: {},
    ...initialState
  };
  const listeners: Record<string, (message?: unknown) => void> = {};
  const send = jest.fn();
  const model = {
    get: (key: string) => state[key],
    set: (key: string, value: unknown) => {
      state[key] = value;
    },
    on: (event: string, callback: (message?: unknown) => void) => {
      listeners[event] = callback;
    },
    off: jest.fn(),
    send
  };
  const sync = new ConfigSync(model as unknown as WidgetModel);
  const sent = () => send.mock.calls.map(([message]) => message);
  return {
    sync,
    state,
    sent,
    sentZooms: () => sent().map(({config}) => config.config.mapState.zoom),
    confirmLast: () =>
      listeners['msg:custom']({type: 'config_received', id: sent()[sent().length - 1].id}),
    changeOnAnotherPage: (config: KeplerGlConfig, revision = 0) => {
      state._browser_config = {id: 'another-page-1', config, revision};
      listeners['change:_browser_config']();
    }
  };
}

describe('config sync', () => {
  test('sends a change with the revision of the config it is based on', () => {
    const {sync, state, sent, confirmLast} = setup();
    sync.push(configAt(5));
    expect(state.config).toEqual(configAt(5));
    expect(sent()[0]).toMatchObject({type: 'config', config: configAt(5), revision: 0});
    confirmLast();

    state._config_revision = 1;
    sync.push(configAt(6));
    expect(sent()[1]).toMatchObject({config: configAt(6), revision: 1});
  });

  test('sends only the latest change once Python confirms the previous one', () => {
    const {sync, sentZooms, confirmLast} = setup();
    sync.push(configAt(5));
    sync.push(configAt(6));
    sync.push(configAt(7));
    expect(sentZooms()).toEqual([5]);
    confirmLast();
    expect(sentZooms()).toEqual([5, 7]);
    confirmLast();
    expect(sentZooms()).toEqual([5, 7]);
  });

  test('drops a waiting change when Python assigns a config', () => {
    const {sync, state, sentZooms, confirmLast} = setup();
    sync.push(configAt(5));
    sync.push(configAt(6));
    state.config = configAt(9);
    confirmLast();
    expect(sentZooms()).toEqual([5]);
    sync.push(configAt(10));
    expect(sentZooms()).toEqual([5, 10]);
  });

  test('follows a change made on another page', () => {
    const {state, sent, changeOnAnotherPage} = setup();
    changeOnAnotherPage(configAt(9));
    expect(state.config).toEqual(configAt(9));
    expect(sent()).toEqual([]);
  });

  test('ignores a change from another page that is older than the assigned config', () => {
    const {state, changeOnAnotherPage} = setup({_config_revision: 1});
    changeOnAnotherPage(configAt(9), 0);
    expect(state.config).toEqual(configAt(1));
  });

  test.each([
    ['the last change made on the map', 1, configAt(9)],
    ['a config that Python assigned after that change', 2, configAt(1)]
  ])('starts a new page from %s', (_description, assigned, expected) => {
    // Colab starts each output from the config that Python assigned last.
    const {state, sent} = setup({
      _config_revision: assigned,
      _browser_config: {id: 'another-page-1', config: configAt(9), revision: 1}
    });
    expect(state.config).toEqual(expected);
    expect(sent()).toEqual([]);
  });

  test('keeps its own unconfirmed and waiting changes over one from another page', () => {
    const {sync, state, sentZooms, confirmLast, changeOnAnotherPage} = setup();
    sync.push(configAt(5));
    sync.push(configAt(6));
    changeOnAnotherPage(configAt(9));
    expect(state.config).toEqual(configAt(6));
    confirmLast();
    expect(sentZooms()).toEqual([5, 6]);
  });
});
