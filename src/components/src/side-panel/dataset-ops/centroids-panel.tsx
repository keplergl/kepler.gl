// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React from 'react';
import {FormattedMessage} from '@kepler.gl/localization';
import {
  CentroidsOp,
  Datasets,
  getCentroidsColumns,
  isCentroidGeometryField
} from '@kepler.gl/table';
import {VisStateActions, ActionHandler} from '@kepler.gl/actions';

import FieldSelectorFactory from '../../common/field-selector';
import {PanelLabel, SidePanelSection} from '../../common/styled-components';
import {Centroids} from '../../common/icons';
import DatasetOpPanel, {
  CollapsibleSection,
  DatasetOpHelp,
  DatasetOpsAggRow,
  DatasetOpsFieldName,
  DatasetOpsFieldRow,
  DatasetOpsSection,
  ResultNameInput,
  ScrollableColumnList,
  fieldNameFromSelector
} from './dataset-op-panel';

CentroidsPanelFactory.deps = [FieldSelectorFactory];

function CentroidsPanelFactory(FieldSelector: ReturnType<typeof FieldSelectorFactory>) {
  const CentroidsPanel: React.FC<{
    op: CentroidsOp;
    datasets: Datasets;
    setCentroidsConfig: ActionHandler<typeof VisStateActions.setCentroidsConfig>;
    runCentroids: ActionHandler<typeof VisStateActions.runCentroids>;
    removeDatasetOp: ActionHandler<typeof VisStateActions.removeDatasetOp>;
  }> = ({op, datasets, setCentroidsConfig, runCentroids, removeDatasetOp}) => {
    const dataset = datasets[op.dataId];
    if (!dataset) {
      return null;
    }

    const fieldNames = dataset.fields.map(field => field.name);
    const selectedColumns = new Set(getCentroidsColumns(dataset.fields, op));
    const allColumnsSelected = fieldNames.every(name => selectedColumns.has(name));

    return (
      <DatasetOpPanel
        titleId="datasetOps.centroids"
        titleIcon={<Centroids height="20px" />}
        descriptionId="datasetOps.centroidsHelp"
        error={op.error}
        onClose={() => removeDatasetOp(op.id)}
        onRun={() => runCentroids(op.id)}
        canRun={Boolean(op.fieldName)}
      >
        <DatasetOpsSection sectionColor={dataset.color}>
          <SidePanelSection>
            <PanelLabel>
              <FormattedMessage id="datasetOps.geometryColumn" />
            </PanelLabel>
            <DatasetOpsFieldRow>
              <FieldSelector
                fields={dataset.fields.filter(isCentroidGeometryField)}
                value={op.fieldName}
                onSelect={value =>
                  setCentroidsConfig(op.id, {fieldName: fieldNameFromSelector(value)})
                }
                erasable={false}
              />
              <DatasetOpHelp helpId="datasetOps.centroidsGeometryHelp" />
            </DatasetOpsFieldRow>
          </SidePanelSection>
          <CollapsibleSection
            titleId="datasetOps.columnsToInclude"
            selectAll={allColumnsSelected}
            onToggleSelectAll={() =>
              setCentroidsConfig(op.id, {columns: allColumnsSelected ? [] : fieldNames})
            }
          >
            <ScrollableColumnList>
              {dataset.fields.map(field => {
                const checked = selectedColumns.has(field.name);
                return (
                  <DatasetOpsAggRow key={field.name}>
                    <input
                      type="checkbox"
                      aria-label={field.displayName || field.name}
                      checked={checked}
                      onChange={() =>
                        setCentroidsConfig(op.id, {
                          columns: fieldNames.filter(name =>
                            name === field.name ? !checked : selectedColumns.has(name)
                          )
                        })
                      }
                    />
                    <DatasetOpsFieldName>{field.displayName || field.name}</DatasetOpsFieldName>
                  </DatasetOpsAggRow>
                );
              })}
            </ScrollableColumnList>
          </CollapsibleSection>
        </DatasetOpsSection>
        <ResultNameInput
          value={op.resultLabel}
          onChange={resultLabel => setCentroidsConfig(op.id, {resultLabel})}
        />
      </DatasetOpPanel>
    );
  };

  return CentroidsPanel;
}

export default CentroidsPanelFactory;
