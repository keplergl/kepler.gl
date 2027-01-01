// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import type {AnyModel} from '@anywidget/types';

export interface KeplerGlWidgetModel {
  data: Record<string, DatasetPayload>;
  config: KeplerGlConfig;
  height: number;
  mapbox_token: string;
  theme: string;
  app_name: string;
  /** Number of configs assigned in Python. */
  _config_revision: number;
  /** The last config that Python received from a browser. Empty until there is one. */
  _browser_config: Partial<BrowserConfig>;
}

/** A config that a page sent to Python. */
export interface BrowserConfig {
  /** The message that brought it. */
  id: string;
  config: KeplerGlConfig;
  /** The number of configs that Python had assigned when it was stored. */
  revision: number;
}

/** Python's confirmation of a config that a page sent. */
export interface ConfigReceivedMessage {
  type: 'config_received';
  id: string;
}

export interface DatasetPayload {
  id: string;
  data: unknown;
  format: 'csv' | 'json' | 'df' | 'arrow' | 'geojson' | 'geoarrow';
}

export interface KeplerGlConfig {
  version?: string;
  config?: {
    visState?: Record<string, unknown>;
    mapState?: Record<string, unknown>;
    mapStyle?: Record<string, unknown>;
  };
}

export type WidgetModel = AnyModel<KeplerGlWidgetModel>;
