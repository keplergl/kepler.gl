// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useId} from 'react';
import styled from 'styled-components';
import {injectIntl, IntlShape} from 'react-intl';

import {DatasetType, EXPORT_DATA_TYPE_OPTIONS} from '@kepler.gl/constants';
import {FormattedMessage} from '@kepler.gl/localization';
import {Datasets} from '@kepler.gl/table';

import {
  StyledExportSection,
  StyledFilteredOption,
  StyledModalContent,
  CheckMark
} from '../common/styled-components';
import {StyledWarning} from './export-map-modal/components';

const CompactExportSection = styled(StyledExportSection)`
  margin: 12px 0;
`;

const FilterOptionCard = styled(StyledFilteredOption)`
  &:focus-within {
    outline: 2px solid ${props => props.theme.textColorLT};
    outline-offset: 1px;
  }
`;

const FilterOptionInput = styled.input.attrs({type: 'radio'})`
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  margin: 0;
`;

const getDataRowCount = (
  datasets: Datasets,
  selectedDataset: string | undefined,
  filtered: boolean,
  intl: IntlShape
) => {
  if (selectedDataset === undefined) {
    return;
  }
  const selectedData = datasets[selectedDataset];
  if (!selectedData) {
    return intl.formatMessage(
      {id: 'modal.exportData.fileCount'},
      {fileCount: Object.keys(datasets).length}
    );
  }
  const {dataContainer, filteredIdxCPU} = selectedData;

  if (filtered && !filteredIdxCPU) {
    return '-';
  }

  const rowCount = filtered ? filteredIdxCPU?.length : dataContainer.numRows();

  return intl.formatMessage(
    {id: 'modal.exportData.rowCount'},
    {rowCount: rowCount?.toLocaleString()}
  );
};

export interface ExportDataModalProps {
  datasets: Datasets;
  selectedDataset?: string;
  dataType: string;
  filtered: boolean;
  // callbacks
  applyCPUFilter: (filter: string | string[]) => void;
  onChangeExportSelectedDataset: (dataset: string) => void;
  onChangeExportDataType: (type: string) => void;
  onChangeExportFiltered: (isFiltered: boolean) => void;
  intl: IntlShape;
  supportedDataTypes?: {
    id: string;
    label: string;
    available: boolean;
  }[];
}

const ExportDataModalFactory = () => {
  const ExportDataModal = ({
    supportedDataTypes = EXPORT_DATA_TYPE_OPTIONS,
    datasets,
    selectedDataset,
    dataType,
    filtered,
    onChangeExportDataType,
    onChangeExportFiltered,
    applyCPUFilter,
    onChangeExportSelectedDataset,
    intl
  }: ExportDataModalProps) => {
    const filterOptionsId = useId();
    useEffect(() => {
      const toCPUFilter = selectedDataset || Object.keys(datasets);
      applyCPUFilter(toCPUFilter);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const onSelectDataset: React.ChangeEventHandler<HTMLSelectElement> = ({target: {value}}) => {
      applyCPUFilter(value);
      onChangeExportSelectedDataset(value);
    };

    const onSelectDataType: React.ChangeEventHandler<HTMLSelectElement> = ({target: {value}}) => {
      onChangeExportDataType(value);
    };

    const exportAllDatasets = selectedDataset ? !datasets[selectedDataset] : true;
    const showTiledDatasetWarning = Object.keys(datasets).some(datasetId => {
      return (
        (datasets[datasetId].type === DatasetType.VECTOR_TILE ||
          datasets[datasetId].type === DatasetType.RASTER_TILE ||
          datasets[datasetId].type === DatasetType.WMS_TILE ||
          datasets[datasetId].type === DatasetType.TILE_3D ||
          datasets[datasetId].type === DatasetType.BITMAP ||
          datasets[datasetId].type === DatasetType.ZARR) &&
        (selectedDataset === datasetId || exportAllDatasets)
      );
    });

    return (
      <StyledModalContent className="export-data-modal">
        <div>
          <CompactExportSection>
            <div className="description">
              <div className="title">
                <FormattedMessage id={'modal.exportData.datasetTitle'} />
              </div>
              <div className="subtitle">
                <FormattedMessage id={'modal.exportData.datasetSubtitle'} />
              </div>
            </div>
            <div className="selection">
              <select value={selectedDataset} onChange={onSelectDataset}>
                {[intl.formatMessage({id: 'modal.exportData.allDatasets'})]
                  .concat(Object.keys(datasets))
                  .map(d => (
                    <option key={d} value={d}>
                      {(datasets[d] && datasets[d].label) || d}
                    </option>
                  ))}
              </select>
            </div>
          </CompactExportSection>
          <CompactExportSection>
            <div className="description">
              <div className="title">
                <FormattedMessage id={'modal.exportData.dataTypeTitle'} />
              </div>
              <div className="subtitle">
                <FormattedMessage id={'modal.exportData.dataTypeSubtitle'} />
              </div>
            </div>
            <div className="selection">
              <select className="data-type-select" value={dataType} onChange={onSelectDataType}>
                {supportedDataTypes.map(op => (
                  <option key={op.id} value={op.id} disabled={!op.available}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>
          </CompactExportSection>
          <CompactExportSection>
            <div className="description">
              <div id={filterOptionsId} className="title">
                <FormattedMessage id={'modal.exportData.filterDataTitle'} />
              </div>
              <div className="subtitle">
                <FormattedMessage id={'modal.exportData.filterDataSubtitle'} />
              </div>
            </div>
            <div className="selection" role="radiogroup" aria-labelledby={filterOptionsId}>
              {[false, true].map(isFiltered => {
                const option = isFiltered ? 'filtered' : 'unfiltered';
                const optionId = `${filterOptionsId}-${option}`;
                const selected = Boolean(filtered) === isFiltered;
                return (
                  <FilterOptionCard
                    as="label"
                    key={option}
                    className={`${option}-option`}
                    selected={selected}
                  >
                    <FilterOptionInput
                      name={filterOptionsId}
                      checked={selected}
                      onChange={() => onChangeExportFiltered(isFiltered)}
                      aria-labelledby={`${optionId}-title`}
                      aria-describedby={`${optionId}-count`}
                    />
                    <span id={`${optionId}-title`} className="filter-option-title">
                      <FormattedMessage id={`modal.exportData.${option}Data`} />
                    </span>
                    <span id={`${optionId}-count`} className="filter-option-subtitle">
                      {getDataRowCount(datasets, selectedDataset, isFiltered, intl)}
                    </span>
                    {selected && <CheckMark aria-hidden="true" />}
                  </FilterOptionCard>
                );
              })}
            </div>
          </CompactExportSection>
          {showTiledDatasetWarning ? (
            <div className="title">
              <StyledWarning>
                <FormattedMessage id={'modal.exportData.tiledDatasetWarning'} />
              </StyledWarning>
            </div>
          ) : null}
        </div>
      </StyledModalContent>
    );
  };

  return injectIntl(ExportDataModal);
};

export default ExportDataModalFactory;
