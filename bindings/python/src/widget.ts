// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {createRoot, Root} from 'react-dom/client';
import React from 'react';
import {Provider} from 'react-redux';
import {createStore, KEPLER_ID} from './store';
import {App} from './components/App';
import {processDataset} from './utils/data';
import type {WidgetModel, DatasetPayload, KeplerGlConfig} from './types';
import type {AddDataToMapPayload} from '@kepler.gl/types';
import {addDataToMap, wrapTo} from '@kepler.gl/actions';
import KeplerGlSchema from '@kepler.gl/schemas';

const DEBUG = false;
function debug(...args: unknown[]) {
  if (DEBUG) {
    console.log('[keplergl-widget]', ...args);
  }
}

export class KeplerGlWidget {
  private model: WidgetModel;
  private el: HTMLElement;
  private root: Root | null = null;
  private store: ReturnType<typeof createStore>;
  private registered = false;
  private unsubscribe?: () => void;
  private previousConfigHash = '';
  private mapUpdateCounter = 0;
  private isSyncingConfig = false;
  private loadedDatasetHashes: Map<string, string> = new Map();
  // Parsing yields, so an older load can finish after a newer one and replace it.
  private datasetLoadVersion = 0;
  private initialConfigDelivered = false;

  constructor(model: WidgetModel, el: HTMLElement) {
    debug('KeplerGlWidget constructor');
    this.model = model;
    this.el = el;
    this.store = createStore();
  }

  mount() {
    debug('mount() called');
    this.el.style.height = `${this.model.get('height')}px`;
    this.root = createRoot(this.el);
    this.unsubscribe = this.store.subscribe(() => {
      const state = this.store.getState() as {keplerGl: Record<string, unknown>};
      const instanceState = state.keplerGl[KEPLER_ID];
      if (!instanceState) return;
      if (!this.registered) {
        this.registered = true;
        void this.loadInitial();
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
    this.registered = false;
    this.root?.unmount();
    this.root = null;
  }

  onDataChange() {
    debug('onDataChange() called');
    if (this.registered) void this.loadData();
  }

  onConfigChange() {
    if (!this.registered) return;
    debug('onConfigChange() called');
    const config = this.model.get('config');
    const hash = JSON.stringify(config);
    // Avoid re-applying config that was just synced from the store
    if (hash === this.previousConfigHash) {
      debug('onConfigChange: config matches store, skipping');
      return;
    }
    this.loadConfig();
  }

  onHeightChange() {
    this.el.style.height = `${this.model.get('height')}px`;
  }

  private startDatasetLoad(): number {
    this.datasetLoadVersion += 1;
    return this.datasetLoadVersion;
  }

  private isDatasetLoadCurrent(version: number): boolean {
    return this.registered && version === this.datasetLoadVersion;
  }

  /**
   * The initial map config stays with whichever load actually commits data.
   * A superseded initialization must not apply it, and a later update must not
   * apply it again.
   */
  private takePendingInitialConfig(): KeplerGlConfig | undefined {
    if (this.initialConfigDelivered) {
      return undefined;
    }
    this.initialConfigDelivered = true;
    const config = this.model.get('config');
    if (!config || Object.keys(config).length === 0) {
      return undefined;
    }
    const hash = JSON.stringify(config);
    if (hash === this.previousConfigHash) {
      return undefined;
    }
    this.previousConfigHash = hash;
    return config;
  }

  private async loadInitial() {
    const version = this.startDatasetLoad();
    const data = this.model.get('data');
    const config = this.model.get('config');
    debug(
      'loadInitial() called, data keys:',
      Object.keys(data),
      'has config:',
      !!(config && Object.keys(config).length)
    );

    const datasets = await this.processAllDatasets(data, version);
    if (!this.isDatasetLoadCurrent(version)) return;
    this.initialConfigDelivered = true;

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
      this.store.dispatch(wrapTo(KEPLER_ID, action));
      for (const [name, dataPayload] of Object.entries(data)) {
        this.loadedDatasetHashes.set(name, JSON.stringify(dataPayload));
      }
      debug('loadInitial: dispatched addDataToMap with datasets + config');
    }
  }

  private async loadData() {
    const version = this.startDatasetLoad();
    const data = this.model.get('data');
    debug('loadData() called, data keys:', Object.keys(data));
    if (!this.isDatasetLoadCurrent(version)) return;

    const currentNames = new Set(Object.keys(data));

    for (const prevName of this.loadedDatasetHashes.keys()) {
      if (!currentNames.has(prevName)) {
        this.loadedDatasetHashes.delete(prevName);
        debug(`Dataset '${prevName}' removed`);
      }
    }

    for (const [name, payload] of Object.entries(data)) {
      if (!this.isDatasetLoadCurrent(version)) return;
      const hash = JSON.stringify(payload);
      if (this.loadedDatasetHashes.get(name) === hash) {
        continue;
      }
      debug(`Processing dataset '${name}'...`);
      try {
        const processed = await processDataset(payload as DatasetPayload);
        if (!this.isDatasetLoadCurrent(version)) return;
        if (!processed) {
          debug(`Dataset '${name}' returned null, skipping`);
          continue;
        }
        const pendingConfig = this.takePendingInitialConfig();
        const hasMapState = !!pendingConfig?.config?.mapState;
        const action = addDataToMap({
          datasets: {
            info: {id: name, label: name},
            data: processed
          },
          ...(pendingConfig ? {config: pendingConfig} : {}),
          options: {
            centerMap: pendingConfig ? !hasMapState : true,
            readOnly: false,
            // The first commit replaces the empty map, same as loadInitial.
            // Later updates only replace the dataset.
            keepExistingConfig: !pendingConfig
          }
        } as AddDataToMapPayload);
        this.store.dispatch(wrapTo(KEPLER_ID, action));
        this.loadedDatasetHashes.set(name, hash);
        debug(`Dataset '${name}' dispatched`);
      } catch (error) {
        console.error(`[keplergl-widget] Error processing dataset '${name}':`, error);
      }
    }

    if (!this.isDatasetLoadCurrent(version)) return;
    const pendingConfig = this.takePendingInitialConfig();
    if (pendingConfig) {
      const action = addDataToMap({
        datasets: [],
        config: pendingConfig,
        options: {centerMap: false, keepExistingConfig: true}
      } as AddDataToMapPayload);
      this.store.dispatch(wrapTo(KEPLER_ID, action));
    }
  }

  private async processAllDatasets(
    data: Record<string, DatasetPayload>,
    version?: number
  ): Promise<Array<{info: {id: string; label: string}; data: unknown}>> {
    const datasets: Array<{info: {id: string; label: string}; data: unknown}> = [];
    for (const [name, payload] of Object.entries(data)) {
      if (version !== undefined && !this.isDatasetLoadCurrent(version)) {
        return [];
      }
      debug(`Processing dataset '${name}'...`);
      try {
        const processed = await processDataset(payload as DatasetPayload);
        if (version !== undefined && !this.isDatasetLoadCurrent(version)) {
          return [];
        }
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
      this.initialConfigDelivered = true;
      this.isSyncingConfig = true;
      const action = addDataToMap({
        datasets: [],
        config,
        options: {centerMap: false, keepExistingConfig: true}
      } as AddDataToMapPayload);
      this.store.dispatch(wrapTo(KEPLER_ID, action));
      this.previousConfigHash = JSON.stringify(config);
      this.isSyncingConfig = false;
    }
  }

  private syncConfigToPython(instanceState: unknown) {
    if (this.isSyncingConfig) {
      return;
    }

    this.mapUpdateCounter++;
    // Skip early store updates during component initialization
    if (this.mapUpdateCounter <= 2) {
      return;
    }

    const configToSave = KeplerGlSchema.getConfigToSave(instanceState);
    const hash = JSON.stringify(configToSave);

    if (hash !== this.previousConfigHash) {
      debug('Config changed, syncing to Python');
      this.previousConfigHash = hash;
      this.model.set('config', configToSave);
      this.model.save_changes();
    }
  }
}
