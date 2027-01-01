// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import styled from 'styled-components';
import DatasetLabel from '../common/dataset-label';
import {FormattedMessage} from '@kepler.gl/localization';
import {Layer} from '@kepler.gl/layers';
import {FILTER_TYPES} from '@kepler.gl/constants';
import type {Datasets, KeplerTable} from '@kepler.gl/table';
import type {Filter} from '@kepler.gl/types';
import {mergeFilterDomain} from '@kepler.gl/utils';

const StyledMsg = styled.div`
  margin-top: 24px;
`;

export interface DeleteDatasetModalProps {
  dataset: KeplerTable;
  layers: Layer[];
  filters?: Filter[];
  datasets?: Datasets;
}

function resetsDisjointSyncedRange(filter: Filter, deletedId: string, datasets: Datasets) {
  if (filter.type !== FILTER_TYPES.range || filter.enabled === false || !filter.value) {
    return false;
  }

  const removedIndex = filter.dataId.indexOf(deletedId);
  if (removedIndex === -1 || filter.dataId.length < 2) {
    return false;
  }

  const dataId = filter.dataId.filter((_, index) => index !== removedIndex);
  if (!dataId.every(id => datasets[id])) {
    return false;
  }

  // Use the same domain merge as the reducer when it detaches a synced member.
  const name = filter.name.filter((_, index) => index !== removedIndex);
  const domain = mergeFilterDomain({...filter, dataId, name}, datasets)?.domain;
  return Boolean(domain && (filter.value[1] < domain[0] || filter.value[0] > domain[1]));
}

export const DeleteDatasetModal: React.FC<DeleteDatasetModalProps> = ({
  dataset,
  layers = [],
  filters = [],
  datasets = {}
}) => {
  // retrieve only layers related to the current dataset
  const currDatasetLayers = layers.filter(layer => layer.config.dataId === (dataset && dataset.id));

  const warnRangeReset = filters.some(filter =>
    resetsDisjointSyncedRange(filter, dataset.id, datasets)
  );

  return (
    <div className="delete-dataset-modal">
      <DatasetLabel dataset={dataset} />
      <StyledMsg className="delete-dataset-msg">
        <FormattedMessage
          id={'modal.deleteData.warning'}
          values={{length: currDatasetLayers.length}}
        />
      </StyledMsg>
      {warnRangeReset && (
        <StyledMsg>
          <FormattedMessage id="modal.deleteData.syncedRangeReset" />
        </StyledMsg>
      )}
    </div>
  );
};

const DeleteDatasetModalFactory = () => DeleteDatasetModal;
export default DeleteDatasetModalFactory;
