// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useEffect, useId, useRef, useState} from 'react';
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

  .dropdown-selection {
    position: relative;
    min-height: 36px;
  }

  /* Keep the same focus ring on the selects and cards over the shared resets. */
  && .selection :focus {
    outline: 2px solid ${props => props.theme.textColorLT};
    outline-offset: 1px;
  }

  .selection select[size] {
    position: absolute;
    z-index: 1;
    height: auto;
    padding: 0;
    background-image: none;
  }
`;

const FilterOptionCard = styled(StyledFilteredOption)`
  font-family: inherit;
  line-height: inherit;
`;

function ExportDropdown({
  value,
  onValueChange,
  children,
  ...props
}: Pick<React.ComponentProps<'select'>, 'id' | 'className' | 'children'> & {
  value?: string;
  onValueChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<{initial: string; value: string} | null>(null);
  const openOnClick = useRef(false);

  const openPicker = (select: HTMLSelectElement) => {
    if (!select.options.length) return;
    if (typeof select.showPicker === 'function') {
      try {
        select.showPicker();
        return;
      } catch (error) {
        // Embedded maps can be denied permission to open the native picker.
        if (!(error instanceof DOMException)) throw error;
      }
    }
    setDraft({initial: select.value, value: select.value});
  };

  const confirm = (select: HTMLSelectElement) => {
    const option = select.selectedOptions[0];
    if (option && !option.disabled && option.value !== draft?.initial) {
      onValueChange(option.value);
    }
    setDraft(null);
  };

  return (
    <select
      {...props}
      value={draft?.value ?? value ?? ''}
      size={draft ? Math.max(2, Math.min(8, React.Children.count(children))) : undefined}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          const select = event.currentTarget;
          if (globalThis.CSS?.supports?.('selector(:open)') && select.matches(':open')) return;
          event.preventDefault();
          if (event.repeat) return;
          if (draft) {
            confirm(select);
          } else {
            openPicker(select);
          }
        } else if (draft && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyUp={event => {
        if (draft && event.key === 'Escape') {
          // The enclosing modal also listens for Escape on keyup.
          event.stopPropagation();
          setDraft(null);
        }
      }}
      onChange={event => {
        const nextValue = event.currentTarget.value;
        if (draft) {
          setDraft({...draft, value: nextValue});
        } else {
          onValueChange(nextValue);
        }
      }}
      onMouseDown={event => {
        if (!draft && event.button === 0) {
          // Defer the browser's mousedown activation to the shared click/Enter path.
          event.preventDefault();
          event.currentTarget.focus();
          openOnClick.current = true;
        }
      }}
      onClick={event => {
        if (openOnClick.current) {
          openOnClick.current = false;
          event.preventDefault();
          openPicker(event.currentTarget);
        } else if (draft && !(event.target instanceof HTMLOptionElement && event.target.disabled)) {
          confirm(event.currentTarget);
        }
      }}
      onBlur={() => {
        openOnClick.current = false;
        setDraft(null);
      }}
    >
      {children}
    </select>
  );
}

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
    const unfilteredCard = useRef<HTMLButtonElement>(null);
    const filteredCard = useRef<HTMLButtonElement>(null);
    useEffect(() => {
      const toCPUFilter = selectedDataset || Object.keys(datasets);
      applyCPUFilter(toCPUFilter);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const onSelectDataset = (value: string) => {
      applyCPUFilter(value);
      onChangeExportSelectedDataset(value);
    };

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
              <label htmlFor={datasetId} className="title">
                <FormattedMessage id={'modal.exportData.datasetTitle'} />
              </label>
              <div className="subtitle">
                <FormattedMessage id={'modal.exportData.datasetSubtitle'} />
              </div>
            </div>
            <div className="selection dropdown-selection">
              <ExportDropdown
                id={datasetId}
                value={selectedDataset}
                onValueChange={onSelectDataset}
              >
                {[intl.formatMessage({id: 'modal.exportData.allDatasets'})]
                  .concat(Object.keys(datasets))
                  .map(d => (
                    <option key={d} value={d}>
                      {(datasets[d] && datasets[d].label) || d}
                    </option>
                  ))}
              </ExportDropdown>
            </div>
          </CompactExportSection>
          <CompactExportSection>
            <div className="description">
              <label htmlFor={dataTypeId} className="title">
                <FormattedMessage id={'modal.exportData.dataTypeTitle'} />
              </label>
              <div className="subtitle">
                <FormattedMessage id={'modal.exportData.dataTypeSubtitle'} />
              </div>
            </div>
            <div className="selection dropdown-selection">
              <ExportDropdown
                id={dataTypeId}
                className="data-type-select"
                value={dataType}
                onValueChange={onChangeExportDataType}
              >
                {supportedDataTypes.map(op => (
                  <option key={op.id} value={op.id} disabled={!op.available}>
                    {op.label}
                  </option>
                ))}
              </ExportDropdown>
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
