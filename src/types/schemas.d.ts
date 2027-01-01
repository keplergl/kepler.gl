// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {RGBColor, Merge, RequireFrom} from './types';

import {
  Filter,
  InteractionConfig,
  AnimationConfig,
  CustomStyleType,
  SplitMap,
  Feature,
  MapLegendControlSettings
} from './reducers';

import {LayerTextLabel, LayerPropertyTransition} from './layers';
import {ChartConfig} from './charts';
import {DatasetAttribution} from './datasets';
import {CameraBookmark, CameraTour} from './camera';

type SavedFieldReference = {name: string; type: string};

export type SavedTextLabelField =
  | SavedFieldReference
  | {field: SavedFieldReference; format?: string | null}[]
  | null;

export type SavedFilter = {
  propertyTransitions?: Filter['propertyTransitions'];
  dataId: Filter['dataId'];
  id: Filter['id'];
  name: Filter['name'];
  endName?: Filter['endName'];
  type: Filter['type'];
  value: Filter['value'];
  // deprecated
  enlarged?: Filter['enlarged'];
  view?: Filter['view'];
  plotType: Filter['plotType'];
  yAxis: {
    name: string;
    type: string;
  } | null;
  speed: Filter['speed'];
  layerId: Filter['layerId'];
  syncedWithLayerTimeline: Filter['syncedWithLayerTimeline'];
  syncTimelineMode: Filter['syncTimelineMode'];
  /** Hide rows that match the filter instead of keeping them. */
  inverted?: boolean;
};
export type MinSavedFilter = RequireFrom<SavedFilter, 'dataId' | 'id' | 'name' | 'type' | 'value'>;
export type ParsedFilter = SavedFilter | MinSavedFilter;

export type SavedInteractionConfig = {
  tooltip: InteractionConfig['tooltip']['config'] & {
    enabled: boolean;
  };
  geocoder: {
    enabled: boolean;
    limitSearch?: boolean;
    color?: RGBColor;
    focusMode?: InteractionConfig['geocoder']['config']['focusMode'];
    showLocationInfo?: boolean;
  };
  brush: InteractionConfig['brush']['config'] & {
    enabled: boolean;
  };
  coordinate: {
    enabled: boolean;
  };
  annotation?: {
    enabled: boolean;
  };
  legend?: {
    enabled: boolean;
    hideInvisibleLayers?: boolean;
    highlightRanges?: boolean;
    fadeOtherLayers?: boolean;
  };
  zoomOpacity?: InteractionConfig['zoomOpacity']['config'] & {
    enabled: boolean;
  };
};

export type SavedScale = string;
export type SavedVisualChannels = {
  [key: string]: SavedField | SavedScale;
};

export type SavedLayer = {
  id: string;
  type: string;
  config: {
    dataId: string;
    label: string;
    color: RGBColor;
    highlightColor?: RGBColor;
    uniqueIdField?: string | null;
    columns: {
      [key: string]: string;
    };
    columnMode: string;
    isVisible: boolean;
    visConfig: Record<string, any>;
    hidden: boolean;
    isIncludedInLegend?: boolean;
    propertyTransitions?: Record<string, LayerPropertyTransition[]>;
    tooltipFields?: string[];
    textLabel: Merge<LayerTextLabel, {field: SavedTextLabelField}>[];
  };
  visualChannels: SavedVisualChannels;
};
export type MinSavedLayerConfig = RequireFrom<SavedLayer['config'], 'dataId' | 'columns'>;
export type MinSavedLayer = {
  id: string;
  type: string;
  config: MinSavedLayerConfig;
  visualChannels?: SavedVisualChannels;
};
export type ParsedLayer = SavedLayer | MinSavedLayer;

export type ParsedEffect = {
  id: string;
  type: string;
  isEnabled: boolean;
  parameters: Record<string, number | [number, number] | {value: number}>;
};

export type SavedEffect = ParsedEffect;

export type SavedAnimationConfig = {
  propertyTransitions?: AnimationConfig['propertyTransitions'];
  currentTime: AnimationConfig['currentTime'];
  speed: AnimationConfig['speed'];
  timeFormat?: AnimationConfig['timeFormat'];
  timezone?: AnimationConfig['timezone'];
};

export type SavedEditor = {
  features: Feature[];
  visible: boolean;
};

export type SavedVisState = {
  cameraTour?: CameraTour;
  additionalAttributions?: DatasetAttribution[];
  cameraBookmarks?: CameraBookmark[];
  filters: SavedFilter[];
  layers: SavedLayer[];
  effects: SavedEffect[];
  charts?: ChartConfig[];
  interactionConfig: SavedInteractionConfig;
  layerBlending: string;
  overlayBlending?: string;
  splitMaps: SplitMap[];
  animationConfig: SavedAnimationConfig;
  editor?: SavedEditor;
  layerOrder?: any[];
  groupBys?: any[];
  joins?: any[];
};

// Min saved config can be passed to addDataToMap
export type MinSavedVisStateV1 = {
  cameraTour?: CameraTour;
  additionalAttributions?: DatasetAttribution[];
  cameraBookmarks?: CameraBookmark[];
  filters?: MinSavedFilter[];
  layers?: MinSavedLayer[];
  effects?: SavedEffect[];
  charts?: ChartConfig[];
  interactionConfig?: Partial<SavedInteractionConfig>;
  layerBlending?: string;
  overlayBlending?: string;
  splitMaps?: SplitMap[];
  animationConfig?: SavedAnimationConfig;
  editor?: SavedEditor;
};

export type ParsedVisState = {
  cameraTour?: CameraTour | null;
  additionalAttributions?: DatasetAttribution[];
  cameraBookmarks?: CameraBookmark[];
  layers?: ParsedLayer[];
  effects?: ParsedEffect[];
  charts?: ChartConfig[];
  filters?: ParsedFilter[];
  interactionConfig?: Partial<SavedInteractionConfig>;
  layerBlending?: string;
  overlayBlending?: string;
  splitMaps?: SplitMap[];
  animationConfig?: Partial<SavedAnimationConfig>;
  layerOrder?: any[];
  groupBys?: any[];
  joins?: any[];
};

export type ParsedUiState = {
  mapControls?: {
    mapLegend?: {
      active?: boolean;
      settings?: {
        position?: {
          x: number;
          y: number;
          anchorX: 'left' | 'right';
          anchorY: 'top' | 'bottom';
        };
        contentHeight?: number;
      };
    };
    chart?: {
      active?: boolean;
    };
    mapInfo?: {
      active?: boolean;
      show?: boolean;
    };
    cameraBookmarks?: {
      show?: boolean;
      settings?: Partial<MapLegendControlSettings>;
    };
  };
  locale?: string;
  theme?: string;
};

export type SavedMapState = {
  bearing: number;
  dragRotate: boolean;
  latitude: number;
  longitude: number;
  pitch: number;
  zoom: number;
  isSplit: boolean;
};

export type SavedMapStateV1 = SavedMapState;
export type MinSavedMapStateV1 = Partial<SavedMapState>;
export type ParsedMapState = Partial<SavedMapState>;

export type SavedLayerGroups = {
  [key: string]: boolean;
};

export type SavedCustomMapStyle = {
  [key: string]: {
    accessToken?: string;
    custom?: CustomStyleType;
    icon: string;
    id: string;
    label: string;
    url: string;
  };
};

export type SavedMapStyle = {
  styleType: string;
  topLayerGroups: SavedLayerGroups;
  visibleLayerGroups: SavedLayerGroups;
  threeDBuildingColor: RGBColor;
  mapStyles: SavedCustomMapStyle;
};

export type SavedMapStyleV1 = SavedMapStyle;
export type MinSavedMapStyleV1 = Partial<SavedMapStyleV1>;

export type ParsedMapStyle = Partial<SavedMapStyleV1>;

/** Schema for v1 saved configuration */
export type SavedConfigV1 = {
  version: 'v1';
  config: {
    visState: SavedVisState;
    mapState: SavedMapState;
    mapStyle: SavedMapStyle;
  };
};

// supported by addDataToMap
export type MinSavedConfigV1 = {
  version: 'v1';
  config: {
    visState?: MinSavedVisStateV1;
    mapState?: MinSavedMapStateV1;
    mapStyle?: MinSavedMapStyleV1;
  };
};

/** Schema for a parsed configuration ("normalized" across versions) */
export type ParsedConfig = {
  visState?: ParsedVisState;
  mapState?: ParsedMapState;
  mapStyle?: ParsedMapStyle;
  uiState?: ParsedUiState;
};

export type SavedField = {
  name: string;
  type: string;
} | null;
export type ParsedField = {
  name: string;
  type: string;
  format: string;
  analyzerType: string;
};

export type SavedDatasetV1 = {
  version: 'v1';
  data: {
    id: string;
    label: string;
    color: RGBColor;
    allData: any[][];
    fields: SavedField[];
  };
};

export type ParsedDataset = {
  data: {
    fields: ParsedField[];
    rows: any[][];
  };
  info: {
    id?: string;
    label?: string;
    color?: RGBColor;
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

export type LoadedMap = {
  datasets?: ParsedDataset[] | null;
  config?: ParsedConfig | null;
  info?: {
    title?: string;
    description?: string;
  };
};
