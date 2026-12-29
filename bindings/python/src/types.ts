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
}

/** Python's confirmation of a config that a view sent. */
export interface ConfigReceivedMessage {
  type: 'config_received';
  id: string;
  /** Left out when Python has assigned a newer config. */
  config?: KeplerGlConfig;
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
