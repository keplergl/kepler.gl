// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import {generateHashId} from '@kepler.gl/common-utils';
import {
  centroidsDataset,
  defaultAggregationsForFields,
  defaultSuitabilityWeights,
  groupByDataset,
  isCentroidGeometryField,
  isTabularDatasetForOps,
  joinDatasets,
  spatialJoinDatasets,
  suggestSpatialGeo,
  suitabilityDataset,
  CentroidsOp,
  DEFAULT_SUITABILITY_SCORE_FIELD,
  GroupByOp,
  JoinOp,
  SuitabilityOp
} from '@kepler.gl/table';
import {ProtoDataset} from '@kepler.gl/types';
import {VisStateActions} from '@kepler.gl/actions';
import {VisState} from '@kepler.gl/schemas';

export type DerivedDatasetOpResult = {
  state: VisState;
  proto?: ProtoDataset;
};

function deactivateOps<T extends {isConfigActive?: boolean}>(ops: T[]): T[] {
  return ops.map(op => ({...op, isConfigActive: false}));
}

function randomTwoDigitSuffix(): string {
  return String(Math.floor(Math.random() * 100)).padStart(2, '0');
}

function defaultGroupByLabel(): string {
  return `group-by-${randomTwoDigitSuffix()}`;
}

function defaultJoinLabel(): string {
  return `join-dataset-${randomTwoDigitSuffix()}`;
}

function defaultSpatialJoinLabel(resultId: string): string {
  return `spatial-join-${resultId}`;
}

function defaultSuitabilityLabel(): string {
  return `suitability-${randomTwoDigitSuffix()}`;
}

function defaultCentroidsLabel(): string {
  return `centroids-${randomTwoDigitSuffix()}`;
}

export function addGroupByUpdater(
  state: VisState,
  action: VisStateActions.AddGroupByUpdaterAction
): VisState {
  const dataset = state.datasets[action.dataId];
  if (!isTabularDatasetForOps(dataset)) {
    return state;
  }
  const id = generateHashId(6);
  const resultId = generateHashId(6);
  const op: GroupByOp = {
    id,
    dataId: action.dataId,
    fieldName: null,
    aggregations: defaultAggregationsForFields(dataset.fields),
    resultId,
    resultLabel: defaultGroupByLabel(),
    isConfigActive: true,
    error: null
  };
  return {
    ...state,
    groupBys: [...deactivateOps(state.groupBys), op],
    joins: deactivateOps(state.joins),
    suitabilities: deactivateOps(state.suitabilities),
    centroids: deactivateOps(state.centroids)
  };
}

export function setGroupByConfigUpdater(
  state: VisState,
  action: VisStateActions.SetGroupByConfigUpdaterAction
): VisState {
  return {
    ...state,
    groupBys: state.groupBys.map(op =>
      op.id === action.id ? {...op, ...action.config, error: action.config.error ?? null} : op
    )
  };
}

export function executeGroupBy(
  state: VisState,
  action: VisStateActions.RunGroupByUpdaterAction
): DerivedDatasetOpResult {
  const op = state.groupBys.find(item => item.id === action.id);
  const dataset = op ? state.datasets[op.dataId] : undefined;
  if (!op || !dataset || !op.fieldName) {
    return {
      state: setGroupByConfigUpdater(state, {
        id: action.id,
        config: {error: 'Select a grouping field'}
      })
    };
  }

  try {
    const proto = groupByDataset(dataset, {
      fieldName: op.fieldName,
      aggregations: op.aggregations,
      label: op.resultLabel,
      resultId: op.resultId,
      operationId: op.id
    });
    return {
      state: {
        ...state,
        groupBys: state.groupBys.filter(item => item.id !== op.id)
      },
      proto
    };
  } catch (error) {
    return {
      state: setGroupByConfigUpdater(state, {
        id: action.id,
        config: {error: error instanceof Error ? error.message : String(error)}
      })
    };
  }
}

export function addJoinUpdater(
  state: VisState,
  action: VisStateActions.AddJoinUpdaterAction
): VisState {
  const dataset = state.datasets[action.dataId];
  if (!isTabularDatasetForOps(dataset)) {
    return state;
  }
  const implementation = action.implementation || 'simple';
  const id = generateHashId(6);
  const resultId = generateHashId(6);
  const op: JoinOp = {
    id,
    implementation,
    leftDataId: action.dataId,
    rightDataId: null,
    leftField: null,
    rightField: null,
    type: 'LEFT',
    aggregations: {},
    leftGeo: implementation === 'spatial' ? suggestSpatialGeo(dataset.fields) : null,
    rightGeo: null,
    predicate: implementation === 'spatial' ? 'intersects' : undefined,
    resultId,
    resultLabel:
      implementation === 'spatial' ? defaultSpatialJoinLabel(resultId) : defaultJoinLabel(),
    isConfigActive: true,
    error: null
  };
  return {
    ...state,
    joins: [...deactivateOps(state.joins), op],
    groupBys: deactivateOps(state.groupBys),
    suitabilities: deactivateOps(state.suitabilities),
    centroids: deactivateOps(state.centroids)
  };
}

export function setJoinConfigUpdater(
  state: VisState,
  action: VisStateActions.SetJoinConfigUpdaterAction
): VisState {
  return {
    ...state,
    joins: state.joins.map(op =>
      op.id === action.id ? {...op, ...action.config, error: action.config.error ?? null} : op
    )
  };
}

export function executeJoin(
  state: VisState,
  action: VisStateActions.RunJoinUpdaterAction
): DerivedDatasetOpResult {
  const op = state.joins.find(item => item.id === action.id && item.implementation !== 'spatial');
  const left = op ? state.datasets[op.leftDataId] : undefined;
  const right = op?.rightDataId ? state.datasets[op.rightDataId] : undefined;
  if (!op || !left || !right || !op.leftField || !op.rightField) {
    return {
      state: setJoinConfigUpdater(state, {
        id: action.id,
        config: {error: 'Select datasets and join keys'}
      })
    };
  }

  try {
    const proto = joinDatasets(left, right, {
      leftField: op.leftField,
      rightField: op.rightField,
      type: op.type,
      leftColumns: op.leftColumns,
      rightColumns: op.rightColumns,
      label: op.resultLabel,
      resultId: op.resultId,
      operationId: op.id
    });
    return {
      state: {
        ...state,
        joins: state.joins.filter(item => item.id !== op.id)
      },
      proto
    };
  } catch (error) {
    return {
      state: setJoinConfigUpdater(state, {
        id: action.id,
        config: {error: error instanceof Error ? error.message : String(error)}
      })
    };
  }
}

export function addSpatialJoinUpdater(
  state: VisState,
  action: VisStateActions.AddSpatialJoinUpdaterAction
): VisState {
  return addJoinUpdater(state, {dataId: action.dataId, implementation: 'spatial'});
}

export function setSpatialJoinConfigUpdater(
  state: VisState,
  action: VisStateActions.SetSpatialJoinConfigUpdaterAction
): VisState {
  return setJoinConfigUpdater(state, action);
}

export function executeSpatialJoin(
  state: VisState,
  action: VisStateActions.RunSpatialJoinUpdaterAction
): DerivedDatasetOpResult {
  const op = state.joins.find(item => item.id === action.id && item.implementation === 'spatial');
  const left = op ? state.datasets[op.leftDataId] : undefined;
  const right = op?.rightDataId ? state.datasets[op.rightDataId] : undefined;
  if (!op || !left || !right || !op.leftGeo || !op.rightGeo) {
    return {
      state: setJoinConfigUpdater(state, {
        id: action.id,
        config: {error: 'Select datasets and geometry fields'}
      })
    };
  }

  try {
    const proto = spatialJoinDatasets(left, right, {
      leftGeo: op.leftGeo,
      rightGeo: op.rightGeo,
      aggregations: op.aggregations,
      leftColumns: op.leftColumns,
      predicate: op.predicate || 'intersects',
      label: op.resultLabel,
      resultId: op.resultId,
      operationId: op.id
    });
    return {
      state: {
        ...state,
        joins: state.joins.filter(item => item.id !== op.id)
      },
      proto
    };
  } catch (error) {
    return {
      state: setJoinConfigUpdater(state, {
        id: action.id,
        config: {error: error instanceof Error ? error.message : String(error)}
      })
    };
  }
}

export function addSuitabilityUpdater(
  state: VisState,
  action: VisStateActions.AddSuitabilityUpdaterAction
): VisState {
  const dataset = state.datasets[action.dataId];
  if (!isTabularDatasetForOps(dataset)) {
    return state;
  }
  const op: SuitabilityOp = {
    id: generateHashId(6),
    dataId: action.dataId,
    weights: defaultSuitabilityWeights(dataset.fields),
    weightStandardization: 'normalize',
    dataStandardization: 'range',
    outputFieldName: DEFAULT_SUITABILITY_SCORE_FIELD,
    resultId: generateHashId(6),
    resultLabel: defaultSuitabilityLabel(),
    isConfigActive: true,
    error: null
  };
  return {
    ...state,
    suitabilities: [...deactivateOps(state.suitabilities), op],
    groupBys: deactivateOps(state.groupBys),
    joins: deactivateOps(state.joins),
    centroids: deactivateOps(state.centroids)
  };
}

export function setSuitabilityConfigUpdater(
  state: VisState,
  action: VisStateActions.SetSuitabilityConfigUpdaterAction
): VisState {
  return {
    ...state,
    suitabilities: state.suitabilities.map(op =>
      op.id === action.id ? {...op, ...action.config, error: action.config.error ?? null} : op
    )
  };
}

export function executeSuitability(
  state: VisState,
  action: VisStateActions.RunSuitabilityUpdaterAction
): DerivedDatasetOpResult {
  const op = state.suitabilities.find(item => item.id === action.id);
  const dataset = op ? state.datasets[op.dataId] : undefined;
  if (!op || !dataset || !Object.keys(op.weights).length) {
    return {
      state: setSuitabilityConfigUpdater(state, {
        id: action.id,
        config: {error: 'Select at least one field to score'}
      })
    };
  }

  try {
    const proto = suitabilityDataset(dataset, {
      weights: op.weights,
      weightStandardization: op.weightStandardization,
      dataStandardization: op.dataStandardization,
      outputFieldName: op.outputFieldName,
      columns: op.columns,
      label: op.resultLabel,
      resultId: op.resultId,
      operationId: op.id
    });
    return {
      state: {
        ...state,
        suitabilities: state.suitabilities.map(item =>
          item.id === op.id ? {...item, isConfigActive: false, error: null} : item
        )
      },
      proto
    };
  } catch (error) {
    return {
      state: setSuitabilityConfigUpdater(state, {
        id: action.id,
        config: {error: error instanceof Error ? error.message : String(error)}
      })
    };
  }
}

export function addCentroidsUpdater(
  state: VisState,
  action: VisStateActions.AddCentroidsUpdaterAction
): VisState {
  const dataset = state.datasets[action.dataId];
  if (!isTabularDatasetForOps(dataset)) {
    return state;
  }
  const op: CentroidsOp = {
    id: generateHashId(6),
    dataId: action.dataId,
    fieldName: dataset.fields.find(isCentroidGeometryField)?.name ?? null,
    resultId: generateHashId(6),
    resultLabel: defaultCentroidsLabel(),
    isConfigActive: true,
    error: null
  };
  return {
    ...state,
    centroids: [...deactivateOps(state.centroids), op],
    groupBys: deactivateOps(state.groupBys),
    joins: deactivateOps(state.joins),
    suitabilities: deactivateOps(state.suitabilities)
  };
}

export function setCentroidsConfigUpdater(
  state: VisState,
  action: VisStateActions.SetCentroidsConfigUpdaterAction
): VisState {
  return {
    ...state,
    centroids: state.centroids.map(op =>
      op.id === action.id ? {...op, ...action.config, error: action.config.error ?? null} : op
    )
  };
}

export function executeCentroids(
  state: VisState,
  action: VisStateActions.RunCentroidsUpdaterAction
): DerivedDatasetOpResult {
  const op = state.centroids.find(item => item.id === action.id);
  const dataset = op ? state.datasets[op.dataId] : undefined;
  if (!op || !dataset || !op.fieldName) {
    return {
      state: setCentroidsConfigUpdater(state, {
        id: action.id,
        config: {error: 'Select a geometry column'}
      })
    };
  }

  try {
    const proto = centroidsDataset(dataset, {
      fieldName: op.fieldName,
      columns: op.columns,
      label: op.resultLabel,
      resultId: op.resultId,
      operationId: op.id
    });
    return {
      state: {
        ...state,
        centroids: state.centroids.filter(item => item.id !== op.id)
      },
      proto
    };
  } catch (error) {
    return {
      state: setCentroidsConfigUpdater(state, {
        id: action.id,
        config: {error: error instanceof Error ? error.message : String(error)}
      })
    };
  }
}

export function removeDatasetOpUpdater(
  state: VisState,
  action: VisStateActions.RemoveDatasetOpUpdaterAction
): VisState {
  return {
    ...state,
    groupBys: state.groupBys.filter(op => op.id !== action.id),
    joins: state.joins.filter(op => op.id !== action.id),
    suitabilities: state.suitabilities.filter(op => op.id !== action.id),
    centroids: state.centroids.filter(op => op.id !== action.id)
  };
}

export function removeOpsForDatasets(state: VisState, dataIds: string[]): VisState {
  const ids = new Set(dataIds);
  return {
    ...state,
    groupBys: state.groupBys.filter(op => !ids.has(op.dataId) && !ids.has(op.resultId)),
    joins: state.joins.filter(
      op =>
        !ids.has(op.leftDataId) &&
        !(op.rightDataId && ids.has(op.rightDataId)) &&
        !ids.has(op.resultId)
    ),
    suitabilities: state.suitabilities.filter(op => !ids.has(op.dataId) && !ids.has(op.resultId)),
    centroids: state.centroids.filter(op => !ids.has(op.dataId) && !ids.has(op.resultId))
  };
}
