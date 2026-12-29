// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import omit from 'es-toolkit/compat/omit';
import {console as Console} from 'global/window';

import {
  ALL_FIELD_TYPES,
  DatasetType,
  GEOCODER_DATASET_NAME,
  GEOCODER_LAYER_ID,
  LAYER_TYPES
} from '@kepler.gl/constants';
import {Datasets} from '@kepler.gl/table';
import datasetSchema from './dataset-schema';
import mapStyleSchema from './map-style-schema';
import mapStateSchema from './map-state-schema';
import {SavedDatasetV1, ParsedDataset} from './dataset-schema';
import {visStateSchema} from './vis-state-schema';
import uiStateSchema from './ui-state-schema';

import {CURRENT_VERSION, VERSIONS} from './versions';
import {isPlainObject, optionalMapInfo} from '@kepler.gl/utils';

import {MapInfo, SavedVisState, SavedMapStyle, ParsedConfig, BaseMapStyle} from '@kepler.gl/types';

export type SavedMapState = {
  bearing: number;
  dragRotate: boolean;
  latitude: number;
  longitude: number;
  pitch: number;
  zoom: number;
  isSplit: boolean;
  isViewportSynced?: true;
  isZoomLocked?: false;
  splitMapViewports?: [];
  mapViewMode?: string;
  globe?: {
    enabled: boolean;
    config: {
      atmosphere: boolean;
      hugeHalo?: boolean;
      hugeHaloRadius?: number;
      hugeHaloOpacity?: number;
      azimuth: boolean;
      azimuthAngle: number;
      terminator: boolean;
      terminatorOpacity: number;
      basemap: boolean;
      labels: boolean;
      labelsColor: [number, number, number];
      adminLines: boolean;
      adminLinesColor: [number, number, number];
      water: boolean;
      waterColor: [number, number, number];
      surface: boolean;
      surfaceColor: [number, number, number];
      backgroundColor: [number, number, number];
      stars?: boolean;
    };
  };
};

export type SavedLayerGroups = {
  [key: string]: boolean;
};

export type SavedCustomMapStyle = {
  [key: string]: {
    accessToken?: string;
    custom: BaseMapStyle['custom'];
    icon: string;
    id: string;
    label: string;
    url: string;
  };
};

/** Schema for v1 saved configuration */
export type SavedConfigV1 = {
  version: 'v1';
  config: {
    visState: SavedVisState;
    mapState: SavedMapState;
    mapStyle: SavedMapStyle;
  };
};

export type SavedMap = {
  datasets: SavedDatasetV1[];
  config: SavedConfigV1;
  info: {
    app: string;
    created_at: string;
    title?: string;
    description?: string;
    source?: string;
    appName?: string;
    appWebsite?: string;
    appIcon?: string;
    appNameColor?: string;
  };
};

/**
 * The geocoder shows its search result as a hidden layer with a hidden dataset. They belong to the
 * search, not to the map: a reopened map has no search to clear them with.
 */
function omitGeocoderPin(config: SavedConfigV1): SavedConfigV1 {
  const visState = config.config.visState;
  if (!visState) {
    return config;
  }
  const {layers, layerOrder, splitMaps, interactionConfig} = visState;
  const tooltip = interactionConfig?.tooltip;
  return {
    ...config,
    config: {
      ...config.config,
      visState: {
        ...visState,
        ...(layers ? {layers: layers.filter(({id}) => id !== GEOCODER_LAYER_ID)} : {}),
        ...(layerOrder ? {layerOrder: layerOrder.filter(id => id !== GEOCODER_LAYER_ID)} : {}),
        ...(splitMaps
          ? {
              splitMaps: splitMaps.map(splitMap => ({
                ...splitMap,
                layers: omit(splitMap.layers, GEOCODER_LAYER_ID)
              }))
            }
          : {}),
        ...(tooltip?.fieldsToShow
          ? {
              interactionConfig: {
                ...interactionConfig,
                tooltip: {
                  ...tooltip,
                  fieldsToShow: omit(tooltip.fieldsToShow, GEOCODER_DATASET_NAME)
                }
              }
            }
          : {})
      }
    }
  };
}

// The dataset schema flattens embedded Arrow tables to rows and saves their
// geometry as GeoJSON. Point layers must use the matching row geometry mode.
function saveEmbeddedPointLayerColumns(
  config: SavedConfigV1,
  datasets: SavedDatasetV1[]
): SavedConfigV1 {
  const visState = config.config.visState;
  if (
    !visState?.layers?.some(
      layer => layer.type === LAYER_TYPES.point && layer.config.columnMode === 'geoarrow'
    )
  ) {
    return config;
  }
  const byId = new Map(datasets.map(({data}) => [data.id, data]));
  const layers = visState.layers.map(layer => {
    const {dataId, columnMode, columns} = layer.config;
    if (layer.type !== LAYER_TYPES.point || columnMode !== 'geoarrow' || !columns?.geoarrow) {
      return layer;
    }
    const dataset = byId.get(dataId);
    if (
      !dataset ||
      (dataset.type === DatasetType.EXTERNALLY_HOSTED && dataset.metadata?.source) ||
      !dataset.fields.some(
        field => field.name === columns.geoarrow && field.type === ALL_FIELD_TYPES.geojson
      )
    ) {
      return layer;
    }
    const {geoarrow, ...otherColumns} = columns;
    return {
      ...layer,
      config: {
        ...layer.config,
        columnMode: 'geojson',
        columns: {...otherColumns, geojson: geoarrow}
      }
    };
  });
  return {...config, config: {...config.config, visState: {...visState, layers}}};
}

export type LoadedMap = {
  datasets?: ParsedDataset[] | null;
  config?: ParsedConfig | null;
  info?: {title?: string; description?: string};
};

export const reducerSchema: {
  [key: string]:
    | typeof mapStateSchema
    | typeof visStateSchema
    | typeof mapStyleSchema
    | typeof uiStateSchema;
} = {
  visState: visStateSchema,
  mapState: mapStateSchema,
  mapStyle: mapStyleSchema,
  uiState: uiStateSchema
};

export interface ComposedReducerSchema {
  save(state: any): any;
  load(config: SavedMap): SavedMap;
}

export type KeplerGLSchemaProps = {
  reducers?: typeof reducerSchema;
  datasets?: typeof datasetSchema;
  validVersions?: typeof VERSIONS;
  version?: 'v1';
  composedReducerSchema?: ComposedReducerSchema;
};

export class KeplerGLSchema {
  _validVersions: typeof VERSIONS;
  _version: 'v1';
  _reducerSchemas: typeof reducerSchema;
  _datasetSchema: typeof datasetSchema;
  _datasetLastSaved: SavedDatasetV1[] | null;
  _savedDataset: SavedDatasetV1[] | null;
  _composedReducerSchema: ComposedReducerSchema | null;

  constructor({
    reducers = reducerSchema,
    datasets = datasetSchema,
    validVersions = VERSIONS,
    version = CURRENT_VERSION,
    composedReducerSchema
  }: KeplerGLSchemaProps = {}) {
    this._validVersions = validVersions;
    this._version = version;
    this._reducerSchemas = reducers;
    this._datasetSchema = datasets;
    this._composedReducerSchema = composedReducerSchema || null;

    this._datasetLastSaved = null;
    this._savedDataset = null;
  }

  /**
   * stateToSave = {
   *   datasets: [
   *     {
   *       version: 'v0',
   *       data: {id, label, color, allData, fields}
   *     },
   *     {
   *       version: 'v0',
   *       data: {id, label, color, allData, fields}
   *     }
   *   ],
   *   config: {
   *     version: 'v0',
   *     config: {}
   *   },
   *   info: {
   *     app: 'kepler.gl',
   *     create_at: 'Mon May 28 2018 21:04:46 GMT-0700 (PDT)'
   *   }
   * }
   *
   * Get config and data of current map to save
   * @param state
   * @returns app state to save
   */
  save(state: any): SavedMap {
    const datasets = this.getDatasetToSave(state);
    return {
      datasets,
      config: saveEmbeddedPointLayerColumns(this.getConfigToSave(state), datasets),
      info: {
        app: 'kepler.gl',
        created_at: new Date().toString(),
        ...this.getMapInfo(state)
      }
    };
  }

  getMapInfo(state: any): MapInfo {
    return optionalMapInfo(state.visState?.mapInfo) || {};
  }
  /**
   *  Load saved map, argument can be (datasets, config) or ({datasets, config})
   * @param savedDatasets
   * @param savedConfig
   */
  load(
    ...args:
      | [
          savedDatasets: SavedMap | SavedMap['datasets'] | any,
          savedConfig: SavedMap['config'] | any
        ]
      | [{datasets: SavedMap['datasets'] | any; config: SavedMap['config'] | any}]
  ): LoadedMap {
    // if pass dataset and config in as a single object
    if (
      args.length === 1 &&
      isPlainObject(args[0]) &&
      (Array.isArray(args[0].datasets) || isPlainObject(args[0].config))
    ) {
      return this.load(args[0].datasets, args[0].config);
    }

    return {
      ...(Array.isArray(args[0]) ? {datasets: this.parseSavedData(args[0])} : {}),
      ...(args[1] ? {config: this.parseSavedConfig(args[1])} : {})
    };
  }

  /**
   * Get data to save
   * @param state - app state
   * @returns - dataset to save
   */
  getDatasetToSave(state: any): SavedDatasetV1[] {
    const dataChangedSinceLastSave = this.hasDataChanged(state);
    if (!dataChangedSinceLastSave) {
      // @ts-expect-error
      return this._savedDataset;
    }

    const {visState} = state;

    const datasets = Object.values(visState.datasets as Datasets)
      .filter(({id}) => id !== GEOCODER_DATASET_NAME)
      .map(ds => ({
        version: this._version,
        data: this._datasetSchema[this._version].save(ds)
      }));

    // keep a copy of formatted datasets to save
    this._datasetLastSaved = visState.datasets;
    this._savedDataset = datasets;

    return datasets;
  }

  /**
   * Get App config to save
   * @param state - app state
   * @param options
   * @param options.keepGeocoderPin - keep the layer of the current geocoder search result, for
   * serializing a live map instead of saving it
   * @returns - config to save
   */
  getConfigToSave(state: any, options: {keepGeocoderPin?: boolean} = {}): SavedConfigV1 {
    const toSave =
      typeof this._composedReducerSchema?.save === 'function'
        ? this._composedReducerSchema.save(state)
        : state;
    const config = Object.keys(this._reducerSchemas).reduce(
      (accu, key) => ({
        ...accu,
        ...(toSave[key] ? this._reducerSchemas[key][this._version].save(toSave[key]) : {})
      }),
      {}
    );

    const saved: SavedConfigV1 = {
      version: this._version,
      // @ts-expect-error
      config
    };
    return options.keepGeocoderPin ? saved : omitGeocoderPin(saved);
  }

  /**
   * Parse saved data
   * @param datasets
   * @returns - dataset to pass to addDataToMap
   */
  parseSavedData(datasets: any): ParsedDataset[] | null {
    return datasets.reduce((accu, ds) => {
      const validVersion = this.validateVersion(ds.version);
      if (!validVersion) {
        return accu;
      }
      accu.push(this._datasetSchema[validVersion].load(ds.data));
      return accu;
    }, []);
  }

  /**
   * Parse saved App config
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  parseSavedConfig({version, config}, state = {}): ParsedConfig | null {
    const validVersion = this.validateVersion(version);
    if (!validVersion) {
      return null;
    }

    const toLoad =
      typeof this._composedReducerSchema?.load === 'function'
        ? this._composedReducerSchema.load(config)
        : config;

    return Object.keys(toLoad).reduce(
      (accu, key) => ({
        ...accu,
        ...(key in this._reducerSchemas
          ? this._reducerSchemas[key][validVersion].load(toLoad[key])
          : {})
      }),
      {}
    );
  }

  /**
   * Validate version
   * @param version
   * @returns validVersion
   */
  validateVersion(version: any): string | null {
    if (!version) {
      Console.error('There is no version number associated with this saved map');
      return null;
    }

    if (!this._validVersions[version]) {
      Console.error(`${version} is not a valid version`);
      return null;
    }

    return version;
  }

  /**
   * Check if data has changed since last save
   * @param state
   * @returns - whether data has changed or not
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  hasDataChanged(state: any): boolean {
    return true;
  }
}

const KeplerGLSchemaManager = new KeplerGLSchema();

export default KeplerGLSchemaManager;
