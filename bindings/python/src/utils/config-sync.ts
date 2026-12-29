// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {ConfigReceivedMessage, KeplerGlConfig, WidgetModel} from '../types';

/**
 * Keeps the config of one widget model in step with Python. All views of the widget on a page
 * share it, and it lives as long as the model, so a page without a view still gets changes.
 *
 * `save_changes()` waits for Jupyter to confirm each update, and Jupyter never confirms one that
 * arrives while a cell is awaiting. Configs are sent as custom messages instead, which Python
 * confirms itself. Only one is sent at a time, so that a busy kernel gets no backlog.
 */
export class ConfigSync {
  private readonly clientId = Math.random().toString(36).slice(2);
  private sentCount = 0;
  /** The message that Python has not confirmed yet. */
  private unconfirmedId: string | null = null;
  /** The latest change, while it waits for that confirmation. */
  private waiting: KeplerGlConfig | null = null;

  constructor(private readonly model: WidgetModel) {
    model.on('msg:custom', this.onMessage);
    model.on('change:_browser_config', this.followBrowserConfig);
    // Colab gives each output its own page, whose `config` is the last one assigned in Python.
    this.followBrowserConfig();
  }

  dispose() {
    this.model.off('msg:custom', this.onMessage);
    this.model.off('change:_browser_config', this.followBrowserConfig);
  }

  /** Share a config that the user changed on the map with the other views and Python. */
  push(config: KeplerGlConfig) {
    this.model.set('config', config);
    if (this.unconfirmedId) {
      this.waiting = config;
    } else {
      this.send(config);
    }
  }

  private send(config: KeplerGlConfig) {
    this.unconfirmedId = `${this.clientId}-${++this.sentCount}`;
    this.model.send({
      type: 'config',
      id: this.unconfirmedId,
      config,
      // Python ignores a config that is based on an older one than it assigned last.
      revision: this.model.get('_config_revision')
    });
  }

  private onMessage = (message: unknown) => {
    const {type, id} = (message ?? {}) as Partial<ConfigReceivedMessage>;
    if (type !== 'config_received' || id !== this.unconfirmedId) return;
    const {waiting} = this;
    this.unconfirmedId = null;
    this.waiting = null;
    // Python may have assigned another config in the meantime.
    if (waiting && waiting === this.model.get('config')) {
      this.send(waiting);
    }
  };

  /** Take over a change that was made to the map on another page. */
  private followBrowserConfig = () => {
    const {config, revision} = this.model.get('_browser_config') ?? {};
    // A change from this page that is on its way wins, and so does a config assigned since.
    if (config && !this.unconfirmedId && revision === this.model.get('_config_revision')) {
      this.model.set('config', config);
    }
  };
}
