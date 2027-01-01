// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {HTMLAttributes, PropsWithChildren} from 'react';
import {MapStyle} from '@kepler.gl/reducers';
import {Layer, LayerClassesType} from '@kepler.gl/layers';
import {
  Annotation,
  DatasetAttribution,
  CameraBookmark,
  CameraTour,
  Filter,
  InteractionConfig,
  MapState,
  UiState,
  LayerOrder
} from '@kepler.gl/types';

import {
  MapStyleActions,
  VisStateActions,
  MapStateActions,
  UIStateActions
} from '@kepler.gl/actions';
import {CentroidsOp, Datasets, GroupByOp, JoinOp, SuitabilityOp} from '@kepler.gl/table';

export type BaseComponentProps = PropsWithChildren<HTMLAttributes<unknown>>;

export type SidePanelItem = {
  id: string;
  label: string;
  iconComponent: React.ComponentType<any>;
  component?: React.ComponentType<any>;
};

export type SidePanelProps = {
  appName: string;
  appWebsite: string;
  filters: Filter[];
  interactionConfig: InteractionConfig;
  layerBlending: string;
  overlayBlending?: string;
  layers: Layer[];
  annotations?: Annotation[];
  additionalAttributions?: DatasetAttribution[];
  cameraBookmarks?: CameraBookmark[];
  cameraTour?: CameraTour | null;
  layerClasses: LayerClassesType;
  layerOrder: LayerOrder;
  mapStyle: MapStyle;
  mapState?: MapState;
  mapInfo: {title?: string; description?: string};
  width: number;
  datasets: Datasets;
  groupBys?: GroupByOp[];
  suitabilities?: SuitabilityOp[];
  centroids?: CentroidsOp[];
  joins?: JoinOp[];
  uiStateActions: typeof UIStateActions;
  visStateActions: typeof VisStateActions;
  mapStateActions: typeof MapStateActions;
  mapStyleActions: typeof MapStyleActions;
  uiState: UiState;
  availableProviders: {[k: string]: {hasShare?: boolean; hasStorage?: boolean}};
  mapSaved?: string | null;
  panels?: SidePanelItem[];
  onSaveMap?: () => void;
  version: string;
};
