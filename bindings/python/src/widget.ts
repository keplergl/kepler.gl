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
import type {ConfigSync} from './utils/config-sync';
import type {DatasetPayload, WidgetModel} from './types';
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
  private configSyncScheduled = false;
  // Datasets that the initial load is putting on the map.
  private initialDatasets: string[] = [];
  private loadedDatasetHashes: Map<string, string> = new Map();
  private initialLoadVersion = 0;
  private initialLoadPending = true;

  constructor(model: WidgetModel, el: HTMLElement, private readonly configSync: ConfigSync) {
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
      this.scheduleConfigSync();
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
    this.loadConfig();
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
      this.initialDatasets = datasets.map(({info}) => info.id);
      try {
        await this.dispatchDatasetLoad(
          action,
          datasets.map(({info}) => [info.id, JSON.stringify(data[info.id])])
        );
      } finally {
        // A dataset that failed to load must not hold back later changes.
        this.initialDatasets = [];
        this.scheduleConfigSync();
      }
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

  /**
   * Sync the config once the current store update is complete. Other views of the widget apply it
   * to their own stores right away, and kepler.gl queues the tasks of all stores on a page
   * together: updating a store inside another one's update would take over its pending tasks.
   */
  private scheduleConfigSync() {
    if (this.isSyncingConfig || this.configSyncScheduled) {
      return;
    }

    this.mapUpdateCounter++;
    // Skip early store updates during component initialization
    if (this.initialLoadPending || this.mapUpdateCounter <= 2) {
      return;
    }

    this.configSyncScheduled = true;
    Promise.resolve().then(() => {
      this.configSyncScheduled = false;
      this.syncConfigToPython();
    });
  }

  private syncConfigToPython() {
    const instanceState = this.store.getState().keplerGl[KEPLER_ID];
    if (!this.registered || !instanceState) return;
    // Until its datasets are on the map, a view has no layers to share.
    const {datasets} = instanceState.visState;
    if (this.initialDatasets.some(id => !datasets[id])) return;

    const configToSave = KeplerGlSchema.getConfigToSave(instanceState);
    const hash = JSON.stringify(configToSave);

    if (hash !== this.previousConfigHash) {
      debug('Config changed, syncing to Python');
      this.previousConfigHash = hash;
      this.configSync.push(configToSave);
    }
  }
}
