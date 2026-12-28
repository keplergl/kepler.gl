// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useId, useRef} from 'react';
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
import {ItemSelector} from '../common/item-selector/item-selector';
import {ListItem, ListItemProps} from '../common/item-selector/dropdown-list';
import {StyledWarning} from './export-map-modal/components';

const CompactExportSection = styled(StyledExportSection)`
  margin: 12px 0;

  .item-selector {
    width: 250px;
    max-width: 100%;
    align-self: flex-start;
  }

  && .selection :focus {
    outline: 2px solid ${props => props.theme.textColorLT};
    outline-offset: 1px;
  }
`;

const FilterOptionCard = styled(StyledFilteredOption)`
  font-family: inherit;
  line-height: inherit;
`;

const selectorProps = {
  dismissOnTab: true,
  multiSelect: false,
  searchable: false,
  inputTheme: 'light',
  showArrow: true,
  getOptionValue: 'id'
};

// The selector compares displayOption to highlight a row. Match datasets by ID and render their label.
const DatasetListItem = (props: ListItemProps<{label: string}>) => (
  <ListItem {...props} displayOption={dataset => dataset.label} />
);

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
    const datasetId = useId();
    const dataTypeId = useId();
    const filterOptionsId = useId();
    const escapeFromDropdown = useRef(false);
    const unfilteredCard = useRef<HTMLButtonElement>(null);
    const filteredCard = useRef<HTMLButtonElement>(null);
    useEffect(() => {
      const toCPUFilter = selectedDataset || Object.keys(datasets);
      applyCPUFilter(toCPUFilter);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const onFilterKeyDown = (
      event: React.KeyboardEvent<HTMLButtonElement>,
      isFiltered: boolean
    ) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault();
        const otherCard = isFiltered ? unfilteredCard.current : filteredCard.current;
        otherCard?.focus();
        otherCard?.click();
      }
    };

    const allDatasets = intl.formatMessage({id: 'modal.exportData.allDatasets'});
    const datasetOptions = [
      {id: allDatasets, label: allDatasets},
      ...Object.entries(datasets).map(([id, dataset]) => ({
        id,
        label: dataset.label || id
      }))
    ];
    const datasetOption =
      datasetOptions.find(option => option.id === selectedDataset) ?? datasetOptions[0];
    const availableDataTypes = supportedDataTypes.filter(option => option.available);
    const dataTypeOption =
      supportedDataTypes.find(option => option.id === dataType) ?? availableDataTypes[0];
    const exportAllDatasets = selectedDataset ? !datasets[selectedDataset] : true;
    const showTiledDatasetWarning = Object.keys(datasets).some(datasetId => {
      return (
        (datasets[datasetId].type === DatasetType.VECTOR_TILE ||
          datasets[datasetId].type === DatasetType.RASTER_TILE ||
          datasets[datasetId].type === DatasetType.WMS_TILE ||
          datasets[datasetId].type === DatasetType.ARCGIS_IMAGE ||
          datasets[datasetId].type === DatasetType.TILE_3D ||
          datasets[datasetId].type === DatasetType.BITMAP ||
          datasets[datasetId].type === DatasetType.ZARR) &&
        (selectedDataset === datasetId || exportAllDatasets)
      );
    });

    return (
      <StyledModalContent
        className="export-data-modal"
        onKeyDownCapture={event => {
          // The portaled menu handles Escape on keydown. The export dialog closes on keyup.
          if (event.key === 'Escape') {
            escapeFromDropdown.current = !event.currentTarget.contains(event.target as Node);
          }
        }}
        onKeyUp={event => {
          if (event.key === 'Escape' && escapeFromDropdown.current) event.stopPropagation();
        }}
      >
        <div>
          <CompactExportSection>
            <div className="description">
              <div id={datasetId} className="title">
                <FormattedMessage id={'modal.exportData.datasetTitle'} />
              </div>
              <div className="subtitle">
                <FormattedMessage id={'modal.exportData.datasetSubtitle'} />
              </div>
            </div>
            <div className="selection" role="group" aria-labelledby={datasetId}>
              <ItemSelector
                {...selectorProps}
                intl={intl}
                selectedItems={datasetOption}
                options={datasetOptions}
                displayOption="id"
                DropDownLineItemRenderComponent={DatasetListItem}
                onChange={id => {
                  if (typeof id === 'string' && id !== datasetOption.id) {
                    applyCPUFilter(id);
                    onChangeExportSelectedDataset(id);
                  }
                }}
              />
            </div>
          </CompactExportSection>
          <CompactExportSection>
            <div className="description">
              <div id={dataTypeId} className="title">
                <FormattedMessage id={'modal.exportData.dataTypeTitle'} />
              </div>
              <div className="subtitle">
                <FormattedMessage id={'modal.exportData.dataTypeSubtitle'} />
              </div>
            </div>
            <div className="selection" role="group" aria-labelledby={dataTypeId}>
              <ItemSelector
                {...selectorProps}
                intl={intl}
                selectedItems={dataTypeOption}
                options={availableDataTypes}
                displayOption="label"
                disabled={!availableDataTypes.length}
                onChange={id => {
                  if (typeof id === 'string' && id !== dataTypeOption?.id)
                    onChangeExportDataType(id);
                }}
              />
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
                    as="button"
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-labelledby={`${optionId}-title`}
                    aria-describedby={`${optionId}-count`}
                    key={option}
                    ref={isFiltered ? filteredCard : unfilteredCard}
                    className={`${option}-option`}
                    selected={selected}
                    onClick={selected ? undefined : () => onChangeExportFiltered(isFiltered)}
                    onKeyDown={event => onFilterKeyDown(event, isFiltered)}
                  >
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
