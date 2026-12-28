// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {createRoot, Root} from 'react-dom/client';
import React from 'react';
import {Provider} from 'react-redux';
import {createStore, KEPLER_ID} from './store';
import {App} from './components/App';
import {configureWidgetTable} from './utils/widget-table';
import {processDataset} from './utils/data';
import {clearConfigSections, finishConfigMerge} from './utils/assign-config';
import type {ConfigReceivedMessage, DatasetPayload, WidgetModel} from './types';
import type {AddDataToMapPayload} from '@kepler.gl/types';
import {addDataToMap, removeDataset, wrapTo} from '@kepler.gl/actions';
import KeplerGlSchema from '@kepler.gl/schemas';

const DEBUG = false;
function debug(...args: unknown[]) {
  if (DEBUG) {
    console.log('[keplergl-widget]', ...args);
  }
}

function reportDataLoadError(error: unknown) {
  console.error('[keplergl-widget] Error syncing datasets:', error);
}

// Views on the same page share the widget model; other pages have a model of their own.
const PAGE_ID = Math.random().toString(36).slice(2);
let sentConfigs = 0;

export class KeplerGlWidget {
  private model: WidgetModel;
  private el: HTMLElement;
  private root: Root | null = null;
  private store: ReturnType<typeof createStore>;
  private registered = false;
  // Redux creates tables asynchronously. Apply Python replacements in order, after
  // the previous dispatch has finished creating the tables they may remove.
  private dataLoad = Promise.resolve();
  private unsubscribe?: () => void;
  private previousConfigHash = '';
  private mapUpdateCounter = 0;
  private isSyncingConfig = false;
  // The config message that Python has not confirmed yet, and whether a newer one waits for it.
  private unconfirmedConfigId: string | null = null;
  private configWaiting = false;
  private loadedDatasetHashes: Map<string, string> = new Map();
  private initialLoadVersion = 0;
  private initialLoadPending = true;

  constructor(model: WidgetModel, el: HTMLElement) {
    debug('KeplerGlWidget constructor');
    this.model = model;
    this.el = el;
    configureWidgetTable();
    this.store = createStore();
  }

  mount() {
    debug('mount() called');
    this.el.style.height = `${this.model.get('height')}px`;
    this.root = createRoot(this.el);
    this.unsubscribe = this.store.subscribe(() => {
      const instanceState = this.store.getState().keplerGl[KEPLER_ID];
      if (!instanceState) return;
      if (!this.registered) {
        this.registered = true;
        this.dataLoad = this.loadInitial().catch(reportDataLoadError);
      }
      this.syncConfigToPython(instanceState);
    });
    this.root.render(
      React.createElement(Provider, {
        store: this.store,
        children: React.createElement(App, {model: this.model})
      })
    );
  }

  unmount() {
    debug('unmount() called');
    this.unsubscribe?.();
    if (this.configWaiting) {
      this.sendConfig();
    }
    this.registered = false;
    this.root?.unmount();
    this.root = null;
  }

  onDataChange() {
    debug('onDataChange() called');
    if (!this.registered) return;
    // A startup batch can be replaced until it dispatches its datasets and config.
    // After dispatch, queue changes behind the load that is creating the tables.
    if (this.initialLoadPending) {
      this.dataLoad = this.loadInitial().catch(reportDataLoadError);
      return;
    }
    const data = this.model.get('data');
    this.dataLoad = this.dataLoad.then(() => this.loadData(data)).catch(reportDataLoadError);
  }

  onConfigChange() {
    // The initial commit reads the latest Python config after parsing.
    if (!this.registered || this.initialLoadPending) return;
    debug('onConfigChange() called');
    const config = this.model.get('config');
    const hash = JSON.stringify(config);
    // Avoid re-applying config that was just synced from the store
    if (hash === this.previousConfigHash) {
      debug('onConfigChange: config matches store, skipping');
      return;
    }
    this.configWaiting = false;
    this.loadConfig();
  }

  onMessage(message: unknown) {
    const {type, id, config} = (message ?? {}) as Partial<ConfigReceivedMessage>;
    if (type !== 'config_received' || !id) return;
    if (id === this.unconfirmedConfigId) {
      this.unconfirmedConfigId = null;
      if (this.configWaiting) {
        this.sendConfig();
      }
    } else if (config && !id.startsWith(PAGE_ID) && !this.unconfirmedConfigId) {
      // The map was changed on another page. A change of our own that is on its way wins.
      this.model.set('config', config);
    }
  }

  onHeightChange() {
    this.el.style.height = `${this.model.get('height')}px`;
  }

  private isInitialLoadCurrent(version: number): boolean {
    return this.registered && version === this.initialLoadVersion;
  }

  private async loadInitial() {
    const version = ++this.initialLoadVersion;
    const data = this.model.get('data');
    const datasets = await this.processAllDatasets(data, version);
    if (!this.isInitialLoadCurrent(version)) return;

    const config = this.model.get('config');
    this.initialLoadPending = false;
    if (datasets.length > 0 || (config && Object.keys(config).length > 0)) {
      const hasMapState = !!config?.config?.mapState;
      const payload: Record<string, unknown> = {
        datasets,
        options: {centerMap: !hasMapState, readOnly: false}
      };
      if (config && Object.keys(config).length > 0) {
        payload.config = config;
        this.previousConfigHash = JSON.stringify(config);
      }
      const action = addDataToMap(payload as AddDataToMapPayload);
      await this.dispatchDatasetLoad(
        action,
        datasets.map(({info}) => [info.id, JSON.stringify(data[info.id])])
      );
      debug('loadInitial: dispatched addDataToMap with datasets + config');
    }
  }

  private async loadData(data = this.model.get('data')) {
    if (!this.registered) return;
    debug('loadData() called, data keys:', Object.keys(data));

    const currentNames = new Set(Object.keys(data));

    for (const prevName of this.loadedDatasetHashes.keys()) {
      if (!currentNames.has(prevName)) {
        this.store.dispatch(wrapTo(KEPLER_ID, removeDataset(prevName)));
        this.loadedDatasetHashes.delete(prevName);
        debug(`Dataset '${prevName}' removed`);
      }
    }

    for (const [name, payload] of Object.entries(data)) {
      const hash = JSON.stringify(payload);
      if (this.loadedDatasetHashes.get(name) === hash) {
        continue;
      }
      debug(`Processing dataset '${name}'...`);
      try {
        const processed = await processDataset(payload as DatasetPayload);
        if (!this.registered) return;
        if (!processed) {
          debug(`Dataset '${name}' returned null, skipping`);
          continue;
        }
        const action = addDataToMap({
          datasets: {
            info: {id: name, label: name},
            data: processed
          },
          options: {centerMap: true, readOnly: false, keepExistingConfig: true}
        } as AddDataToMapPayload);
        await this.dispatchDatasetLoad(action, [[name, hash]]);
        debug(`Dataset '${name}' dispatched`);
      } catch (error) {
        console.error(`[keplergl-widget] Error processing dataset '${name}':`, error);
      }
    }
  }

  private async dispatchDatasetLoad(
    action: ReturnType<typeof addDataToMap>,
    hashes: Array<[name: string, hash: string]>
  ) {
    const tables = this.store.getState().keplerGl[KEPLER_ID]?.visState.datasets;
    // Snapshot the revision numbers because a successful update mutates the table in place.
    const candidates = hashes.map(([name, hash]) => ({
      name,
      hash,
      revision: tables?.[name]?.dataRevision
    }));
    await this.store.dispatch(wrapTo(KEPLER_ID, action));
    const loaded = this.store.getState().keplerGl[KEPLER_ID]?.visState.datasets;
    for (const {name, hash, revision} of candidates) {
      const table = loaded?.[name];
      if (table && table.dataRevision !== revision) {
        this.loadedDatasetHashes.set(name, hash);
      }
    }
  }

  private async processAllDatasets(
    data: Record<string, DatasetPayload>,
    version: number
  ): Promise<Array<{info: {id: string; label: string}; data: unknown}>> {
    const datasets: Array<{info: {id: string; label: string}; data: unknown}> = [];
    for (const [name, payload] of Object.entries(data)) {
      if (!this.isInitialLoadCurrent(version)) {
        return [];
      }
      debug(`Processing dataset '${name}'...`);
      try {
        const processed = await processDataset(payload as DatasetPayload);
        if (!processed) {
          debug(`Dataset '${name}' returned null, skipping`);
          continue;
        }
        datasets.push({
          info: {id: name, label: name},
          data: processed
        });
        debug(`Dataset '${name}' processed successfully`);
      } catch (error) {
        console.error(`[keplergl-widget] Error processing dataset '${name}':`, error);
      }
    }
    return datasets;
  }

  private loadConfig() {
    const config = this.model.get('config');
    debug('loadConfig() called, config:', config);
    if (config && Object.keys(config).length > 0) {
      // Merging appends to the map. Python assigns the config, so each section it contains
      // replaces the current one, and the sections it leaves out stay as they are.
      const saved = KeplerGlSchema.parseSavedConfig({
        version: config.version,
        config: config.config
      });
      const action = addDataToMap({
        datasets: [],
        config,
        options: {centerMap: false, keepExistingConfig: true}
      } as AddDataToMapPayload);
      this.isSyncingConfig = true;
      try {
        this.store.dispatch(wrapTo(KEPLER_ID, clearConfigSections({...saved?.visState})));
        this.store.dispatch(wrapTo(KEPLER_ID, action));
        this.store.dispatch(wrapTo(KEPLER_ID, finishConfigMerge()));
        this.previousConfigHash = JSON.stringify(config);
      } finally {
        this.isSyncingConfig = false;
      }
    }
  }

  private syncConfigToPython(instanceState: unknown) {
    if (this.isSyncingConfig) {
      return;
    }

    this.mapUpdateCounter++;
    // Skip early store updates during component initialization
    if (this.initialLoadPending || this.mapUpdateCounter <= 2) {
      return;
    }

    const configToSave = KeplerGlSchema.getConfigToSave(instanceState);
    const hash = JSON.stringify(configToSave);

    if (hash !== this.previousConfigHash) {
      debug('Config changed, syncing to Python');
      this.previousConfigHash = hash;
      this.model.set('config', configToSave);
      if (this.unconfirmedConfigId) {
        this.configWaiting = true;
      } else {
        this.sendConfig();
      }
    }
  }

  /**
   * Send the config as a custom message. `save_changes()` waits for Jupyter to confirm each
   * update, and Jupyter never confirms one that arrives while a cell is awaiting. Python confirms
   * these messages itself, and only one is sent at a time so that a busy kernel gets no backlog.
   */
  private sendConfig() {
    const id = `${PAGE_ID}-${++sentConfigs}`;
    this.unconfirmedConfigId = id;
    this.configWaiting = false;
    this.model.send({
      type: 'config',
      id,
      config: this.model.get('config'),
      // Python ignores a config that is based on an older one than it assigned last.
      revision: this.model.get('_config_revision')
    });
  }
}
